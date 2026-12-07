-- Phase 75: the employee can withdraw a liquidation they filed by mistake, before the custodian starts on it.
--
-- Until now a submitted liquidation could only come back through the custodian (Flag) or an administrator. Now the
-- person who filed it (the employee, or the custodian who filed it for them) can withdraw it from the app, with a
-- reason. It goes back to a draft with its lines and pictures, ready to fix and submit again.
--
-- It is safe for the custodian:
--  * Only while it waits for review and nobody has touched it: no receipt review saved, no review decision, nothing
--    prepared for or written to the Google Sheet, no cash return or reimbursement recorded.
--  * The row is locked the same way the review locks it, so a withdrawal and a custodian's save never cross. A
--    custodian who had the page open is told it changed (the receipt review revision moves on).
--  * Not when the person asked for another budget after filing it: filing it is what let that request through
--    (phase 74), so taking it back would leave them over the limit.
--  * The reviewers are told, with the reason, and the status change is in the audit log.
-- Telegram keeps its own ten-minute Undo; there is no withdrawal on Telegram.

alter table public.liquidations
  add column withdrawn_at timestamptz,
  add column withdrawn_by uuid references public.profiles(id) on delete set null,
  add column withdraw_note text check (withdraw_note is null or (char_length(withdraw_note) <= 300 and withdraw_note !~ '[\x01-\x1f\x7f<>]'));

-- Why the signed-in person cannot withdraw this liquidation now, or null when they can.
create function public.liquidation_withdraw_blocker(p_id uuid) returns text
language plpgsql stable security definer set search_path = public as $$
declare l public.liquidations; filed_at timestamptz;
begin
  select * into l from public.liquidations where id = p_id;
  if not found then return 'That liquidation was not found.'; end if;
  -- filed_by is empty when the employee filed it themselves: coalesce so that never lets anyone else through
  if not coalesce(l.owner_id = auth.uid() or (l.filed_by = auth.uid() and public.can_access_fund(l.fund_id)), false) then
    return 'Only the person who filed this liquidation can withdraw it.';
  end if;
  if l.status <> 'submitted' then return 'Only a liquidation waiting for review can be withdrawn.'; end if;
  if l.reviewed_by is not null or l.receipt_reviewed_by is not null
     or exists (select 1 from public.liquidation_receipt_lines where liquidation_id = l.id)
     or exists (select 1 from public.sheet_previews where liquidation_id = l.id)
     or exists (select 1 from public.sheet_jobs where liquidation_id = l.id)
     or exists (select 1 from public.grokbot_operations where liquidation_id = l.id)
     or exists (select 1 from public.cash_settlements where liquidation_id = l.id) then
    return 'The custodian has already started reviewing it, so it can no longer be withdrawn. Ask them to flag it if something needs fixing.';
  end if;
  select max(created_at) into filed_at from public.liquidation_revisions where liquidation_id = l.id;
  if exists (select 1 from public.budget_requests r where r.requester_id = l.owner_id
             and r.created_at >= coalesce(filed_at, l.updated_at) and r.status not in ('rejected', 'cancelled')
             and r.id is distinct from (select budget_request_id from public.vouchers where id = l.voucher_id)) then
    return 'A budget request was made after this liquidation was filed, so it can no longer be withdrawn. Ask the custodian to flag it if something needs fixing.';
  end if;
  return null;
end $$;
revoke all on function public.liquidation_withdraw_blocker(uuid) from public, anon;
grant execute on function public.liquidation_withdraw_blocker(uuid) to authenticated;

create function public.withdraw_liquidation(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare reason text := btrim(coalesce(p_reason, '')); blocked text;
begin
  perform public.require_role(array['admin','custodian','approver','accounting','requester']::public.user_role[]);
  if char_length(reason) < 5 then raise exception 'Write why you are withdrawing it (at least 5 characters)'; end if;
  if char_length(reason) > 300 or reason ~ '[\x01-\x1f\x7f<>]' then raise exception 'Keep the reason under 300 characters, without < or >'; end if;
  -- the same lock order as the custodian's review: the voucher, then the liquidation
  perform 1 from public.vouchers where id = (select voucher_id from public.liquidations where id = p_id) for update;
  perform 1 from public.liquidations where id = p_id for update;
  blocked := public.liquidation_withdraw_blocker(p_id);
  if blocked is not null then raise exception '%', blocked; end if;
  update public.liquidations
  set status = 'draft', receipt_review_revision = receipt_review_revision + 1,
      withdrawn_at = now(), withdrawn_by = auth.uid(), withdraw_note = reason
  where id = p_id;
end $$;
revoke all on function public.withdraw_liquidation(uuid, text) from public, anon;
grant execute on function public.withdraw_liquidation(uuid, text) to authenticated;

-- Submitting again clears the withdrawal note: it belongs to the draft it explains.
create function public.clear_liquidation_withdrawal() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status = 'submitted' and old.status is distinct from 'submitted' then
    new.withdrawn_at := null; new.withdrawn_by := null; new.withdraw_note := null;
  end if;
  return new;
end $$;
create trigger liquidations_clear_withdrawal before update of status on public.liquidations
  for each row execute function public.clear_liquidation_withdrawal();

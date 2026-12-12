-- Phase 78: an administrator corrects the amount of a request after it was approved or its cash was released.
--
-- A requester who typed the wrong amount could only be corrected while the request still waited for review. Once it
-- was approved, its voucher made and the cash released, the amount sat in four places (the request, the voucher, its
-- one line and the liquidation's "amount received") and changing it meant editing the database by hand.
-- Now an administrator does it from the request page, after typing their own password again, with a written reason.
-- The four figures change together, the old amount is kept on the request, and it is logged in admin_corrections.
--
--  * Nothing is allowed once the liquidation was approved (it is in the Google Sheet) or money has moved on: a cash
--    return or reimbursement was recorded, or the voucher is part of a replenishment. The administrator sends the
--    liquidation back first (phase 68), then corrects the amount.
--  * A voucher with more than one line is not split by guesswork; it is refused.
--  * The fund balance follows by itself: it is computed from the voucher amounts.
--
-- The functions can only be called by the server (service role) after it has checked the administrator's password.

alter table public.admin_corrections drop constraint admin_corrections_action_check;
alter table public.admin_corrections add constraint admin_corrections_action_check
  check (action in ('liquidation_reopened', 'liquidation_deleted', 'request_amount_corrected'));
alter table public.admin_corrections drop constraint admin_corrections_target_type_check;
alter table public.admin_corrections add constraint admin_corrections_target_type_check
  check (target_type in ('liquidation', 'request'));

-- A liquidated voucher keeps its advance, except during this correction (a server-only function sets the flag for
-- its own transaction; a signed-in user can never reach it). The void rule is the one phase 44 left.
create or replace function public.guard_liquidated_voucher() returns trigger
language plpgsql set search_path=public as $$
begin
  if new.status='void' and old.status is distinct from 'void' and old.released_at is not null and not exists(select 1 from public.advance_cancellations c where c.voucher_id=old.id) then raise exception 'Released cash cannot be voided; settle it through liquidation'; end if;
  if exists(select 1 from public.liquidations where voucher_id=old.id) and
    (new.amount is distinct from old.amount or new.fund_id is distinct from old.fund_id or new.budget_request_id is distinct from old.budget_request_id or new.prepared_by is distinct from old.prepared_by)
    and not (new.amount is distinct from old.amount
             and new.fund_id is not distinct from old.fund_id and new.budget_request_id is not distinct from old.budget_request_id
             and new.prepared_by is not distinct from old.prepared_by
             and current_user not in ('anon','authenticated')
             and coalesce(current_setting('pcf.admin_amount_correction', true), '') = 'on')
    then raise exception 'A liquidated voucher cannot change its advance or owner'; end if;
  return new;
end $$;

-- What stops the amount of a request from being corrected (empty when nothing does).
create function public.request_amount_blockers(p_id uuid) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare r public.budget_requests; v public.vouchers; l public.liquidations; lines int; out text[] := '{}';
begin
  select * into r from public.budget_requests where id = p_id;
  if not found then return array['That request was not found.']; end if;
  if r.status in ('rejected', 'cancelled') then
    return array[format('The request was %s. There is no amount to correct.', r.status)];
  end if;
  select * into v from public.vouchers where budget_request_id = r.id and status <> 'void' order by created_at desc limit 1;
  if v.id is null then return out; end if;
  select * into l from public.liquidations where voucher_id = v.id;
  if l.id is not null and l.status = 'approved' then
    out := array_append(out, 'Its liquidation was already approved. Send the liquidation back first (Administrator correction on the liquidation page), then correct the amount.'::text);
  end if;
  if l.id is not null and (l.reimbursement_approved_at is not null or exists (select 1 from public.cash_settlements where liquidation_id = l.id)) then
    out := array_append(out, 'A cash return or reimbursement was already recorded for it. That money movement has to be sorted out first.'::text);
  end if;
  if v.replenishment_id is not null or exists (select 1 from public.replenishment_items where voucher_id = v.id) then
    out := array_append(out, 'Its voucher is already part of a replenishment. Take it out of the replenishment first.'::text);
  end if;
  select count(*) into lines from public.voucher_items where voucher_id = v.id;
  if lines > 1 then
    out := array_append(out, format('Its voucher %s has %s lines. Correct it by hand; the app does not split the amount between them.', v.pcv_number, lines));
  end if;
  return out;
end $$;
revoke execute on function public.request_amount_blockers(uuid) from public, anon, authenticated;
grant execute on function public.request_amount_blockers(uuid) to service_role;

create function public.admin_preview_request_amount(p_actor uuid, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare r public.budget_requests; v public.vouchers; l public.liquidations;
begin
  if not exists (select 1 from public.profiles where id = p_actor and is_active and role = 'admin') then
    raise exception 'Only an administrator can do this';
  end if;
  select * into r from public.budget_requests where id = p_id;
  if not found then raise exception 'That request was not found.'; end if;
  select * into v from public.vouchers where budget_request_id = r.id and status <> 'void' order by created_at desc limit 1;
  if v.id is not null then select * into l from public.liquidations where voucher_id = v.id; end if;
  return jsonb_build_object(
    'request_no', r.request_no, 'owner', r.requester_name, 'status', r.status, 'amount', r.amount,
    'pcv', v.pcv_number, 'released', v.released_at is not null,
    'liquidation_status', l.status, 'spent', l.total_spent,
    'blockers', to_jsonb(public.request_amount_blockers(p_id))
  );
end $$;
revoke execute on function public.admin_preview_request_amount(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_preview_request_amount(uuid, uuid) to service_role;

create function public.admin_correct_request_amount(p_actor uuid, p_id uuid, p_amount numeric, p_reason text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a record; r public.budget_requests; v public.vouchers; l public.liquidations; blockers text[];
  reason text := btrim(coalesce(p_reason, '')); v_amount numeric(12,2) := round(p_amount, 2);
begin
  select full_name, role into a from public.profiles where id = p_actor and is_active;
  if not found or a.role <> 'admin' then raise exception 'Only an administrator can do this'; end if;
  if char_length(reason) < 5 then raise exception 'Write the reason (at least 5 characters)'; end if;
  if v_amount is null or v_amount <= 0 then raise exception 'Enter an amount greater than zero'; end if;

  select * into r from public.budget_requests where id = p_id for update;
  if not found then raise exception 'That request was not found.'; end if;
  select * into v from public.vouchers where budget_request_id = r.id and status <> 'void' order by created_at desc limit 1 for update;
  if v.id is not null then select * into l from public.liquidations where voucher_id = v.id for update; end if;
  blockers := public.request_amount_blockers(p_id);
  if cardinality(blockers) > 0 then raise exception '%', blockers[1]; end if;
  if v_amount = r.amount and (v.id is null or v_amount = v.amount) then raise exception 'The amount is already %', v_amount; end if;

  perform set_config('pcf.admin_amount_correction', 'on', true);
  -- the request first: the voucher may never be more than its request
  update public.budget_requests set
    amount = v_amount,
    original_amount = coalesce(r.original_amount, r.amount),
    original_purpose = coalesce(r.original_purpose, r.purpose),
    original_fund_name = coalesce(r.original_fund_name, r.fund_name),
    edited_by = p_actor, edited_at = now(), edit_note = reason
  where id = r.id;
  if v.id is not null then
    update public.voucher_items set amount = v_amount where voucher_id = v.id;
    update public.vouchers set amount = v_amount where id = v.id;
  end if;
  if l.id is not null then
    update public.liquidations set amount_received = v_amount where id = l.id;
  end if;
  perform set_config('pcf.admin_amount_correction', 'off', true);

  insert into public.admin_corrections(actor_id, actor_name, action, target_type, target_id, label, reason, details)
  values (p_actor, a.full_name, 'request_amount_corrected', 'request', r.id, r.request_no, reason,
          jsonb_build_object('amount_before', r.amount, 'amount_after', v_amount, 'status', r.status, 'owner', r.requester_name,
                             'voucher', v.pcv_number, 'voucher_amount_before', v.amount, 'liquidation_status', l.status));
  return jsonb_build_object('request_no', r.request_no, 'pcv', v.pcv_number, 'before', r.amount, 'after', v_amount);
end $$;
revoke execute on function public.admin_correct_request_amount(uuid, uuid, numeric, text) from public, anon, authenticated;
grant execute on function public.admin_correct_request_amount(uuid, uuid, numeric, text) to service_role;

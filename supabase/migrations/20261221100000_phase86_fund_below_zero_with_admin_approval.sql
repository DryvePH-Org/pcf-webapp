-- Phase 86: a fund may go below zero when an administrator approves it.
--
-- Until now a voucher release, or a reimbursement at liquidation, that was bigger than the fund's cash on hand
-- stopped with "Insufficient cash". Now, in every fund:
-- * the custodian asks an administrator (request_fund_overdraw); the administrators are told in the app;
-- * an administrator approves or declines it (decide_fund_overdraw), from Approvals;
-- * once approved, the release or the reimbursement goes through and the fund's cash on hand goes negative;
-- * an administrator who releases or pays it themselves needs no separate approval: it is still recorded.
-- Each approval covers one voucher or one liquidation, up to its amount, and is used once.

create table public.overdraw_approvals (
  id uuid primary key default gen_random_uuid(),
  fund_id uuid not null references public.funds(id),
  kind text not null check (kind in ('release', 'reimbursement')),
  voucher_id uuid references public.vouchers(id) on delete cascade,
  liquidation_id uuid references public.liquidations(id) on delete cascade,
  amount numeric(12,2) not null check (amount > 0),
  cash_on_hand numeric(12,2) not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'declined', 'used')),
  requested_by uuid not null references public.profiles(id),
  requested_at timestamptz not null default now(),
  decided_by uuid references public.profiles(id),
  decided_at timestamptz,
  decision_note text check (decision_note is null or length(decision_note) <= 500),
  used_at timestamptz,
  check ((kind = 'release' and voucher_id is not null and liquidation_id is null)
      or (kind = 'reimbursement' and liquidation_id is not null and voucher_id is null))
);
-- At most one open ask (waiting or approved, not yet used) per voucher and per liquidation.
create unique index overdraw_one_open_voucher on public.overdraw_approvals (voucher_id)
  where status in ('pending', 'approved') and voucher_id is not null;
create unique index overdraw_one_open_liquidation on public.overdraw_approvals (liquidation_id)
  where status in ('pending', 'approved') and liquidation_id is not null;
create index overdraw_pending on public.overdraw_approvals (requested_at) where status = 'pending';

alter table public.overdraw_approvals enable row level security;
revoke all on public.overdraw_approvals from anon, authenticated;
grant select on public.overdraw_approvals to authenticated;
grant all on public.overdraw_approvals to service_role;
create policy overdraw_approvals_read on public.overdraw_approvals for select to authenticated
  using (requested_by = auth.uid() or public.can_access_fund(fund_id));
create trigger overdraw_approvals_audit after insert or update or delete on public.overdraw_approvals
  for each row execute function public.log_audit();

create function public.overdraw_peso(p numeric) returns text
language sql immutable set search_path = public as $$
  select '₱' || to_char(p, 'FM999,999,999,990.00');
$$;

-- What the voucher or liquidation needs now, and its fund (the row locks keep the numbers still).
create function public.overdraw_need(p_kind text, p_ref uuid, out fund_id uuid, out amount numeric)
language plpgsql security definer set search_path = public as $$
declare v public.vouchers%rowtype; l public.liquidations%rowtype;
begin
  if p_kind = 'release' then
    select * into v from public.vouchers where id = p_ref for update;
    if not found then raise exception 'Voucher not found'; end if;
    if v.released_at is not null or v.status not in ('draft', 'approved') then
      raise exception 'This voucher is not waiting for its cash';
    end if;
    fund_id := v.fund_id; amount := v.amount;
  elsif p_kind = 'reimbursement' then
    select * into l from public.liquidations where id = p_ref for update;
    if not found then raise exception 'Liquidation not found'; end if;
    if l.status <> 'approved' or exists (select 1 from public.cash_settlements where liquidation_id = l.id) then
      raise exception 'This liquidation is not waiting for a reimbursement';
    end if;
    if l.total_spent <= l.amount_received then raise exception 'No reimbursement is due on this liquidation'; end if;
    fund_id := l.fund_id; amount := l.total_spent - l.amount_received;
  else
    raise exception 'Unknown kind of payment';
  end if;
end $$;
revoke execute on function public.overdraw_need(text, uuid) from public, anon, authenticated;

-- Called by release_voucher and record_liquidation_settlement when the cash is short.
-- Uses an approval that covers the amount; an administrator's own payment is recorded and goes through;
-- anyone else is stopped with the hint 'overdraw_needed' so the app can offer to ask an administrator.
create function public.use_fund_overdraw(p_kind text, p_ref uuid, p_fund uuid, p_amount numeric, p_cash numeric)
returns void language plpgsql security definer set search_path = public as $$
declare a public.overdraw_approvals%rowtype;
begin
  select * into a from public.overdraw_approvals
  where kind = p_kind and coalesce(voucher_id, liquidation_id) = p_ref and status in ('pending', 'approved')
  for update;

  if found and a.status = 'approved' and a.amount >= p_amount then
    update public.overdraw_approvals set status = 'used', used_at = now() where id = a.id;
    return;
  end if;

  if public.app_role() = 'admin' then
    if found then
      update public.overdraw_approvals
      set status = 'used', amount = p_amount, cash_on_hand = p_cash, decided_by = auth.uid(), decided_at = now(),
          used_at = now(), decision_note = coalesce(decision_note, 'Paid by an administrator')
      where id = a.id;
    else
      insert into public.overdraw_approvals (fund_id, kind, voucher_id, liquidation_id, amount, cash_on_hand, status,
        requested_by, decided_by, decided_at, used_at, decision_note)
      values (p_fund, p_kind, case when p_kind = 'release' then p_ref end, case when p_kind = 'reimbursement' then p_ref end,
        p_amount, p_cash, 'used', auth.uid(), auth.uid(), now(), now(), 'Paid by an administrator');
    end if;
    return;
  end if;

  raise exception using errcode = 'P0001', hint = 'overdraw_needed',
    message = format('Not enough cash in this fund: %s on hand, %s needed. %s',
      public.overdraw_peso(p_cash), public.overdraw_peso(p_amount),
      case when found and a.status = 'pending' then 'An administrator has been asked to approve taking the fund below zero.'
           else 'An administrator must approve taking the fund below zero.' end);
end $$;
revoke execute on function public.use_fund_overdraw(text, uuid, uuid, numeric, numeric) from public, anon, authenticated;

-- A custodian (or the approver) asks the administrators to let this payment take the fund below zero.
-- Returns the ask and whether it is new or changed (then the app tells the administrators).
create function public.request_fund_overdraw(p_kind text, p_ref uuid)
returns table (id uuid, status text, is_new boolean)
language plpgsql security definer set search_path = public as $$
declare need record; cash numeric; a public.overdraw_approvals%rowtype;
begin
  perform public.require_role(array['custodian', 'approver', 'admin']::public.user_role[]);
  select * into need from public.overdraw_need(p_kind, p_ref);
  perform public.require_fund_access(need.fund_id);
  perform 1 from public.funds f where f.id = need.fund_id for update;
  select b.expected_cash into cash from public.fund_balance_v b where b.fund_id = need.fund_id;
  if cash is null then raise exception 'Fund balance not found'; end if;
  if need.amount <= cash then raise exception 'The fund has enough cash for this. No approval is needed'; end if;

  select * into a from public.overdraw_approvals o
  where o.kind = p_kind and coalesce(o.voucher_id, o.liquidation_id) = p_ref and o.status in ('pending', 'approved')
  for update;

  if found and a.status = 'approved' and a.amount >= need.amount then
    return query select a.id, a.status, false;
  elsif found and a.status = 'pending' and a.amount = need.amount then
    update public.overdraw_approvals o set cash_on_hand = cash where o.id = a.id;
    return query select a.id, a.status, false;
  elsif found then
    -- The amount grew (or changed) after the ask: it goes back to the administrators.
    update public.overdraw_approvals o
    set status = 'pending', amount = need.amount, cash_on_hand = cash, requested_by = auth.uid(), requested_at = now(),
        decided_by = null, decided_at = null, decision_note = null
    where o.id = a.id;
    return query select a.id, 'pending'::text, true;
  else
    insert into public.overdraw_approvals (fund_id, kind, voucher_id, liquidation_id, amount, cash_on_hand, requested_by)
    values (need.fund_id, p_kind, case when p_kind = 'release' then p_ref end, case when p_kind = 'reimbursement' then p_ref end,
      need.amount, cash, auth.uid())
    returning overdraw_approvals.id into a.id;
    return query select a.id, 'pending'::text, true;
  end if;
end $$;
revoke execute on function public.request_fund_overdraw(text, uuid) from public, anon;
grant execute on function public.request_fund_overdraw(text, uuid) to authenticated, service_role;

-- An administrator approves or declines an ask that is waiting.
create function public.decide_fund_overdraw(p_id uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare a public.overdraw_approvals%rowtype;
begin
  perform public.require_role(array['admin']::public.user_role[]);
  select * into a from public.overdraw_approvals where id = p_id for update;
  if not found then raise exception 'Request not found'; end if;
  if a.status <> 'pending' then raise exception 'This request has already been decided'; end if;
  if p_approve is null then raise exception 'Choose approve or decline'; end if;
  if not p_approve and nullif(btrim(coalesce(p_note, '')), '') is null then
    raise exception 'Write why you decline it, so the custodian knows';
  end if;
  update public.overdraw_approvals
  set status = case when p_approve then 'approved' else 'declined' end,
      decided_by = auth.uid(), decided_at = now(), decision_note = nullif(btrim(coalesce(p_note, '')), '')
  where id = p_id;
end $$;
revoke execute on function public.decide_fund_overdraw(uuid, boolean, text) from public, anon;
grant execute on function public.decide_fund_overdraw(uuid, boolean, text) to authenticated, service_role;

-- The two cash checks now allow an approved shortfall.
do $$
declare def text; fixed text;
begin
  select pg_get_functiondef('public.release_voucher(uuid)'::regprocedure) into def;
  fixed := replace(def,
    'raise exception ''Insufficient cash on hand: % available, % required'', v_expected, v_voucher.amount;',
    'perform public.use_fund_overdraw(''release'', p_id, v_voucher.fund_id, v_voucher.amount, v_expected);');
  if fixed = def then raise exception 'Release cash check was not found'; end if;
  execute fixed;

  select pg_get_functiondef('public.record_liquidation_settlement(uuid,numeric,text)'::regprocedure) into def;
  fixed := replace(def,
    'if cash < -diff then raise exception ''Insufficient cash for reimbursement''; end if;',
    'if cash < -diff then perform public.use_fund_overdraw(''reimbursement'', l.id, f.id, -diff, cash); end if;');
  if fixed = def then raise exception 'Reimbursement cash check was not found'; end if;
  execute fixed;
end $$;

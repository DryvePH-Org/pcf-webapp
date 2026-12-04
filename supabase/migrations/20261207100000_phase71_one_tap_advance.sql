-- Phase 71: a cash advance in one tap, and the approver at the end.
--
--  * Only an amount above the fund's per-transaction limit waits for the approver. Everything else is approved and
--    released by the custodian in one tap, and the approver reviews it at the end (in the app and on Telegram).
--    The approval limit no longer holds back a request or a voucher; it still applies to extra reimbursements.
--  * A request above the per-transaction limit is no longer refused: it goes to the approver.
--  * The custodian can correct a submitted request (amount, purpose, fund) before approving it. The requester is
--    told, and the original values are kept.
--  * "Approve and release cash" reviews the request, makes its voucher (numbered by the fund) and releases the cash
--    in one transaction, under the same rules as doing the three steps one by one.
--  * The approver can decide a large request, and approve or flag a finished advance, from Telegram.
--  * Items already in progress move to the new rule and are listed once for the administrators.

-- --------------------------------------------------------------- the rule: only above the per-transaction limit
create or replace function public.request_needs_approver(p_fund uuid, p_amount numeric) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select p_amount > f.per_txn_limit from public.funds f where f.id = p_fund), false);
$$;

create or replace function public.requires_pre_approval(p_fund_id uuid, p_amount numeric) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select p_amount > f.per_txn_limit from public.funds f where f.id = p_fund_id), false);
$$;

-- A request above the per-transaction limit is allowed now; the approver clears it.
do $$
declare def text; fixed text;
begin
  select pg_get_functiondef('public.create_budget_request(uuid,text,numeric,text)'::regprocedure) into def;
  fixed := replace(def,
    E' if p_amount > (select per_txn_limit from public.funds where id=p_fund_id) then raise exception ''This fund allows at most % for one request'',(select per_txn_limit from public.funds where id=p_fund_id); end if;\n', '');
  if fixed = def then raise exception 'The per-transaction refusal in create_budget_request was not found'; end if;
  execute fixed;
end $$;

-- --------------------------------------------------------------- the custodian corrects a request
alter table public.budget_requests
  add column edited_by uuid references public.profiles(id),
  add column edited_at timestamptz,
  add column edit_note text check (char_length(edit_note) <= 300 and edit_note !~ '[\x01-\x1f\x7f<>]'),
  add column original_amount numeric(12,2),
  add column original_purpose text,
  add column original_fund_name text;

create function public.edit_budget_request(p_id uuid, p_amount numeric, p_purpose text, p_fund uuid, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
declare r public.budget_requests%rowtype; v_role public.user_role; v_self boolean; v_fund_name text;
begin
  v_role := public.require_role(array['custodian','approver','admin']::public.user_role[]);
  select * into r from public.budget_requests where id = p_id for update;
  if not found then raise exception 'Request not found'; end if;
  if r.status <> 'submitted' then raise exception 'Only a request that is still waiting for review can be changed'; end if;
  -- the same people who may review it may correct it
  v_self := r.requester_id = auth.uid();
  if v_self and not public.self_approval_allowed(r.fund_id, r.requester_id) then
    raise exception 'You cannot change your own request. Cancel it and ask again instead';
  end if;
  perform public.require_fund_access(r.fund_id);
  if not v_self and v_role = 'approver' and not public.approver_acts_in(r.fund_id) then
    raise exception 'You are not an approver of this fund';
  end if;
  if not v_self and v_role = 'custodian' and public.request_needs_fund_approver(r.fund_id, r.requester_id) then
    raise exception 'This is a custodian''s own request. The fund''s assigned approver reviews it';
  end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter an amount greater than zero'; end if;
  if nullif(btrim(p_purpose), '') is null then raise exception 'Write what the budget is for'; end if;
  if p_fund is distinct from r.fund_id then
    perform public.require_fund_access(p_fund);
  end if;
  select name into v_fund_name from public.funds where id = coalesce(p_fund, r.fund_id);
  if v_fund_name is null then raise exception 'Fund not found'; end if;
  if p_amount = r.amount and btrim(p_purpose) = r.purpose and coalesce(p_fund, r.fund_id) = r.fund_id then return; end if;
  update public.budget_requests set
    amount = round(p_amount, 2),
    purpose = btrim(p_purpose),
    fund_id = coalesce(p_fund, r.fund_id),
    fund_name = v_fund_name,
    original_amount = coalesce(r.original_amount, r.amount),
    original_purpose = coalesce(r.original_purpose, r.purpose),
    original_fund_name = coalesce(r.original_fund_name, r.fund_name),
    edited_by = auth.uid(), edited_at = now(), edit_note = nullif(btrim(p_note), '')
  where id = p_id;
end $$;
revoke execute on function public.edit_budget_request(uuid, numeric, text, uuid, text) from public, anon;
grant execute on function public.edit_budget_request(uuid, numeric, text, uuid, text) to authenticated, service_role;

-- --------------------------------------------------------------- approve and release in one tap
-- Returns the voucher, or null when the request went on to the approver (above the per-transaction limit).
create function public.approve_and_release_request(p_id uuid, p_note text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare r public.budget_requests%rowtype; v_id uuid; v_today date := (now() at time zone 'Asia/Manila')::date;
begin
  select * into r from public.budget_requests where id = p_id;
  if not found then raise exception 'Request not found'; end if;
  if r.status = 'submitted' then
    perform public.review_budget_request(p_id, true, p_note);
    select * into r from public.budget_requests where id = p_id;
  end if;
  if r.status = 'awaiting_approver' then return null; end if;
  if r.status <> 'approved' then raise exception 'This request cannot be released now'; end if;
  v_id := public.save_workflow_voucher(null, r.fund_id, r.id, r.requester_name, v_today,
    jsonb_build_array(jsonb_build_object('particulars', left(r.purpose, 300), 'amount', r.amount)), 'none', null);
  perform public.release_voucher(v_id);
  return v_id;
end $$;
revoke execute on function public.approve_and_release_request(uuid, text) from public, anon;
grant execute on function public.approve_and_release_request(uuid, text) to authenticated, service_role;

-- --------------------------------------------------------------- Telegram: the approver's buttons
alter table public.telegram_pending_reasons drop constraint telegram_pending_reasons_kind_check;
alter table public.telegram_pending_reasons add constraint telegram_pending_reasons_kind_check
  check (kind in ('replenishment', 'request', 'voucher'));

-- A large request: approve or reject, as the linked approver, with the website's rules.
create function public.telegram_decide_request(p_user uuid, p_id uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from public.profiles pr where pr.id = p_user and pr.is_active;
  if not found then raise exception 'That account is not active'; end if;
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform public.approve_request_as_approver(p_id, p_approve, p_note);
end $$;
revoke execute on function public.telegram_decide_request(uuid, uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.telegram_decide_request(uuid, uuid, boolean, text) to service_role;

-- A finished advance: approve or flag the released voucher, as the linked approver, with the website's rules.
create function public.telegram_review_voucher(p_user uuid, p_id uuid, p_approve boolean, p_reason text default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from public.profiles pr where pr.id = p_user and pr.is_active;
  if not found then raise exception 'That account is not active'; end if;
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  if p_approve then perform public.approve_voucher(p_id);
  else perform public.reject_voucher(p_id, p_reason);
  end if;
end $$;
revoke execute on function public.telegram_review_voucher(uuid, uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.telegram_review_voucher(uuid, uuid, boolean, text) to service_role;

-- --------------------------------------------------------------- jobs that run once a day
create table public.scheduled_runs (
  job text not null check (char_length(job) between 1 and 60),
  run_on date not null,
  ran_at timestamptz not null default now(),
  primary key (job, run_on)
);
alter table public.scheduled_runs enable row level security;
revoke all on public.scheduled_runs from public, anon, authenticated;
grant select, insert on public.scheduled_runs to service_role;

-- --------------------------------------------------------------- switch-over
create table public.switchover_moves (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('request', 'voucher')),
  target_id uuid not null,
  label text not null,
  amount numeric(12,2) not null,
  from_status text not null,
  to_status text not null,
  moved_at timestamptz not null default now()
);
alter table public.switchover_moves enable row level security;
revoke all on public.switchover_moves from public, anon, authenticated;
grant select on public.switchover_moves to authenticated, service_role;
create policy switchover_moves_admin on public.switchover_moves for select to authenticated using (public.app_role() = 'admin');

-- Requests waiting for the approver at or below the limit go back to the custodian, approved, for one-tap release.
with moved as (
  update public.budget_requests r set status = 'approved'
  where r.status = 'awaiting_approver' and not public.request_needs_approver(r.fund_id, r.amount)
  returning r.id, r.request_no, r.amount
)
insert into public.switchover_moves(kind, target_id, label, amount, from_status, to_status)
select 'request', id, request_no, amount, 'awaiting_approver', 'approved' from moved;

-- Vouchers waiting for approval before release that no longer need it go back to the custodian as a draft.
with moved as (
  update public.vouchers v set status = 'draft', submitted_at = null
  where v.status = 'submitted' and not public.voucher_needs_pre_approval(v.id)
  returning v.id, v.pcv_number, v.amount
)
insert into public.switchover_moves(kind, target_id, label, amount, from_status, to_status)
select 'voucher', id, pcv_number, amount, 'submitted', 'draft' from moved;

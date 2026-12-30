-- Phase 89: a custodian can also be the approver of a fund they hold.
-- Some custodians are part of management, so the approver's steps of their fund are theirs. An administrator turns
-- it on for one person in one fund. In that fund the person approves requests over the limit, vouchers, extra
-- reimbursements and the replenishment, their own included, and every approval of their own item is in the audit log.
-- What does not change:
--   * Accounting still reviews every replenishment first and records the cash handover, so a person who works in
--     Accounting cannot be given this;
--   * going below zero still needs an administrator (phase 86);
--   * other funds, other custodians and approvers keep their rules.

-- On the assignment itself, so it ends when the person no longer holds the fund.
alter table public.fund_custodians add column is_approver boolean not null default false;

-- ------------------------------------------------------------------ helpers
-- True when this person holds the fund and is its approver too.
create function public.custodian_approves_fund(p_fund uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.fund_custodians fc join public.profiles p on p.id = fc.custodian_id
    where fc.fund_id = p_fund and fc.custodian_id = p_user and fc.is_approver and p.role = 'custodian' and p.is_active
  );
$$;
revoke execute on function public.custodian_approves_fund(uuid, uuid) from public, anon;
grant execute on function public.custodian_approves_fund(uuid, uuid) to authenticated, service_role;

-- An administrator turns it on or off (audited).
create function public.set_custodian_approver(p_fund_id uuid, p_custodian_id uuid, p_allowed boolean) returns void
language plpgsql security definer set search_path = public as $$
declare before boolean; person public.profiles%rowtype;
begin
  perform public.require_role(array['admin']::public.user_role[]);
  if p_allowed is null then raise exception 'Choose on or off'; end if;
  select * into person from public.profiles where id = p_custodian_id for share;
  select is_approver into before from public.fund_custodians
    where fund_id = p_fund_id and custodian_id = p_custodian_id for update;
  if not found then raise exception 'This person is not a custodian of this fund'; end if;
  if p_allowed and person.role = 'accounting' then
    raise exception 'A person in Accounting reviews the replenishments, so they cannot be the approver of a fund too';
  end if;
  if p_allowed and (person.role <> 'custodian' or not person.is_active) then
    raise exception 'Only an active custodian can be the approver of a fund they hold';
  end if;
  if before = p_allowed then return; end if;
  update public.fund_custodians set is_approver = p_allowed where fund_id = p_fund_id and custodian_id = p_custodian_id;
  insert into public.audit_log(entity_type, entity_id, action, actor_id, old_data, new_data)
    values ('funds', p_fund_id, 'update', auth.uid(),
      jsonb_build_object('custodian_approver', case when before then person.full_name end),
      jsonb_build_object('custodian_approver', case when p_allowed then person.full_name end));
end $$;
revoke execute on function public.set_custodian_approver(uuid, uuid, boolean) from public, anon;
grant execute on function public.set_custodian_approver(uuid, uuid, boolean) to authenticated, service_role;

-- ------------------------------------------------------- the shared rules
-- Their own request, cash release, liquidation and settlement: as where the fund allows self-approval.
create or replace function public.self_approval_allowed(p_fund uuid, p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select (coalesce((select f.custodian_self_approval from public.funds f where f.id = p_fund), false)
      and public.is_fund_custodian_user(p_fund, p_user))
    or public.custodian_approves_fund(p_fund, p_user);
$$;

-- The fund has its approver, so approvers of other funds do not step in.
create or replace function public.fund_has_approver(p_fund uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.fund_approvers fa
    join public.profiles p on p.id = fa.approver_id
    where fa.fund_id = p_fund and p.is_active and p.role = 'approver'
  ) or exists (
    select 1 from public.fund_custodians fc where fc.fund_id = p_fund and public.custodian_approves_fund(p_fund, fc.custodian_id)
  );
$$;

create or replace function public.approver_acts_in(p_fund uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((public.app_role() = 'approver' and (
    exists (select 1 from public.fund_approvers where fund_id = p_fund and approver_id = auth.uid())
    or not public.fund_has_approver(p_fund)
  )) or public.custodian_approves_fund(p_fund, auth.uid()), false);
$$;

-- Another custodian's own request goes to the fund's approver, unless the signed-in custodian is that approver.
create or replace function public.request_needs_fund_approver(p_fund uuid, p_requester uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_fund_custodian_user(p_fund, p_requester) and public.fund_has_approver(p_fund)
     and not public.self_approval_allowed(p_fund, p_requester)
     and not coalesce(public.custodian_approves_fund(p_fund, auth.uid()), false);
$$;

-- For the request form: the names of who approves in each fund.
create or replace function public.list_fund_review_routes()
returns table(fund_id uuid, approver_names text[], i_am_custodian boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_role(array['admin','custodian','approver','accounting','requester']::public.user_role[]);
  return query
    select f.id,
      coalesce((select array_agg(p.full_name order by p.full_name) from public.profiles p
        where (p.is_active and p.role = 'approver'
            and exists (select 1 from public.fund_approvers fa where fa.fund_id = f.id and fa.approver_id = p.id))
          or public.custodian_approves_fund(f.id, p.id)), '{}'::text[]),
      public.is_fund_custodian_user(f.id, auth.uid())
    from public.funds f where f.is_active;
end $$;

-- ----------------------------------------------------- the approver's steps
-- Each step below was open to the roles approver and admin. A custodian passes only as the approver of that fund.
do $$
declare def text; fixed text; signature text;
begin
  foreach signature in array array['public.approve_voucher(uuid)', 'public.return_voucher(uuid,text)', 'public.reject_voucher(uuid,text)',
    'public.approve_liquidation_reimbursement(uuid)', 'public.approve_replenishment(uuid,boolean,text)', 'public.approve_request_as_approver(uuid,boolean,text)'] loop
    def := pg_get_functiondef(signature::regprocedure);
    fixed := regexp_replace(def, 'array\[''approver'', ?''admin''\]', 'array[''approver'',''admin'',''custodian'']');
    if fixed = def then raise exception 'phase89: the role check was not found in %', signature; end if;
    def := fixed;
    fixed := regexp_replace(def, 'if (public\.app_role\(\)|v_role) = ''approver'' and not public\.approver_acts_in', 'if public.app_role() <> ''admin'' and not public.approver_acts_in');
    if fixed = def then raise exception 'phase89: the fund check was not found in %', signature; end if;
    execute fixed;
  end loop;

  -- A voucher they prepared.
  def := pg_get_functiondef('public.approve_voucher(uuid)'::regprocedure);
  fixed := replace(def, 'if v_voucher.prepared_by = auth.uid() then
    raise exception ''You cannot approve a voucher you prepared'';
  end if;',
    'if v_voucher.prepared_by = auth.uid() then
    if not public.custodian_approves_fund(v_voucher.fund_id, auth.uid()) then
      raise exception ''You cannot approve a voucher you prepared'';
    end if;
    perform public.audit_self_approval(''vouchers'', v_voucher.id, jsonb_build_object(
      ''step'', ''voucher_approved'', ''amount'', v_voucher.amount, ''fund_id'', v_voucher.fund_id));
  end if;');
  if fixed = def then raise exception 'phase89: the preparer check was not found in approve_voucher'; end if;
  execute fixed;
  def := pg_get_functiondef('public.return_voucher(uuid,text)'::regprocedure);
  fixed := replace(def, 'if v_voucher.prepared_by = auth.uid() then',
    'if v_voucher.prepared_by = auth.uid() and not public.custodian_approves_fund(v_voucher.fund_id, auth.uid()) then');
  if fixed = def then raise exception 'phase89: the preparer check was not found in return_voucher'; end if;
  execute fixed;

  -- The first review of a request: in this fund their approval is the approver's.
  def := pg_get_functiondef('public.review_budget_request(uuid,boolean,text)'::regprocedure);
  fixed := replace(def, 'v_self := r.requester_id = auth.uid();',
    'v_self := r.requester_id = auth.uid();
  if v_role = ''custodian'' and public.custodian_approves_fund(r.fund_id, auth.uid()) then v_role := ''approver''; end if;');
  if fixed = def then raise exception 'phase89: the owner check was not found in review_budget_request'; end if;
  execute fixed;

  -- The approver's step on a large request, also one they asked for or reviewed before this was turned on.
  def := pg_get_functiondef('public.approve_request_as_approver(uuid,boolean,text)'::regprocedure);
  fixed := replace(def, 'if auth.uid() in (r.requester_id, r.reviewed_by) then
    raise exception ''An independent approver must approve this request: not the person who asked for it or the custodian who reviewed it'';
  end if;',
    'if auth.uid() in (r.requester_id, r.reviewed_by) and not public.custodian_approves_fund(r.fund_id, auth.uid()) then
    raise exception ''An independent approver must approve this request: not the person who asked for it or the custodian who reviewed it'';
  end if;');
  if fixed = def then raise exception 'phase89: the independence check was not found in approve_request_as_approver'; end if;
  def := fixed;
  fixed := replace(def, 'approver_note = nullif(btrim(p_note), '''')
  where id = p_id;',
    'approver_note = nullif(btrim(p_note), '''')
  where id = p_id;
  if auth.uid() in (r.requester_id, r.reviewed_by) then
    perform public.audit_self_approval(''budget_requests'', r.id, jsonb_build_object(
      ''step'', ''approver_step'', ''decision'', case when p_approve then ''approved'' else ''rejected'' end, ''amount'', r.amount, ''fund_id'', r.fund_id));
  end if;');
  if fixed = def then raise exception 'phase89: the decision was not found in approve_request_as_approver'; end if;
  execute fixed;

  -- The extra reimbursement, also one paid to them or that they filed for the employee.
  def := pg_get_functiondef('public.approve_liquidation_reimbursement(uuid)'::regprocedure);
  fixed := replace(def, 'if auth.uid() = l.owner_id then raise exception',
    'if auth.uid() = l.owner_id and not public.custodian_approves_fund(l.fund_id, auth.uid()) then raise exception');
  if fixed = def then raise exception 'phase89: the owner check was not found in approve_liquidation_reimbursement'; end if;
  def := fixed;
  fixed := replace(def, 'reimbursement_approved_at=now() where id=p_id;',
    'reimbursement_approved_at=now() where id=p_id;
  if auth.uid() in (l.owner_id, l.filed_by) then
    perform public.audit_self_approval(''liquidations'', l.id, jsonb_build_object(
      ''step'', ''reimbursement_approved'', ''amount'', l.total_spent - l.amount_received, ''fund_id'', l.fund_id));
  end if;');
  if fixed = def then raise exception 'phase89: the approval was not found in approve_liquidation_reimbursement'; end if;
  execute fixed;
  def := pg_get_functiondef('public.guard_liquidation_filer()'::regprocedure);
  fixed := replace(def, 'and new.reimbursement_approved_by = new.filed_by then',
    'and new.reimbursement_approved_by = new.filed_by
       and not public.custodian_approves_fund(new.fund_id, new.filed_by) then');
  if fixed = def then raise exception 'phase89: the reimbursement check was not found in guard_liquidation_filer'; end if;
  execute fixed;

  -- The replenishment they prepared. Whoever reviewed it for Accounting can still never approve it.
  def := pg_get_functiondef('public.approve_replenishment(uuid,boolean,text)'::regprocedure);
  fixed := replace(def, 'if auth.uid() in (r.requested_by,r.reviewed_by) then raise exception ''An independent approver must approve this replenishment''; end if;',
    'if auth.uid() = r.reviewed_by or (auth.uid() = r.requested_by and not public.custodian_approves_fund(r.fund_id, auth.uid())) then raise exception ''An independent approver must approve this replenishment''; end if;');
  if fixed = def then raise exception 'phase89: the independence check was not found in approve_replenishment'; end if;
  def := fixed;
  fixed := replace(def, 'if not p_approve then update public.vouchers set replenishment_id=null where replenishment_id=p_id; end if;',
    'if not p_approve then update public.vouchers set replenishment_id=null where replenishment_id=p_id; end if;
 if auth.uid() = r.requested_by then
  perform public.audit_self_approval(''replenishments'', r.id, jsonb_build_object(
   ''step'', ''replenishment_approved'', ''decision'', case when p_approve then ''approved'' else ''rejected'' end, ''amount'', r.total, ''fund_id'', r.fund_id));
 end if;');
  if fixed = def then raise exception 'phase89: the decision was not found in approve_replenishment'; end if;
  execute fixed;

  -- Large requests found without an approver: tell this approver too.
  def := pg_get_functiondef('public.resync_request_approvals(uuid)'::regprocedure);
  fixed := replace(def, 'and fa.approver_id is distinct from moved.reviewed_by;',
    'and fa.approver_id is distinct from moved.reviewed_by;
    targets := targets || array(select fc.custodian_id from public.fund_custodians fc
      where fc.fund_id = moved.fund_id and public.custodian_approves_fund(moved.fund_id, fc.custodian_id));');
  if fixed = def then raise exception 'phase89: the approver list was not found in resync_request_approvals'; end if;
  execute fixed;
end $$;

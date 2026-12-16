-- Phase 84: no more replenishment drafts. A prepared replenishment goes straight to Accounting, and late vouchers
-- join the request that is still waiting for Accounting instead of starting a second one.
--
-- DRYVE's custodian prepared a request up to D-0074, then prepared another for the late D-0075 to D-0078. That made a
-- second draft with only those four vouchers. Now:
--
--  * create_replenishment submits the request at once (status 'submitted').
--  * While the fund has a request Accounting has not reviewed yet (draft or submitted), create_replenishment adds the
--    chosen vouchers to it and raises its total, and returns its id, instead of making a new request.
--  * remove_replenishment_vouchers no longer sends a submitted request back to draft.
--  * Requests already open are joined per fund (into the oldest one), and the drafts left are submitted.

-- ------------------------------------------------------------------ prepare = submit; late vouchers join the open request
drop function public.create_replenishment(uuid, uuid[]);
create function public.create_replenishment(p_fund_id uuid, p_voucher_ids uuid[] default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare ids uuid[]; rid uuid; num bigint; yr int := extract(year from now() at time zone 'Asia/Manila'); not_ready text;
  open_r public.replenishments;
begin
  perform public.require_role(array['custodian','admin']::public.user_role[]);
  perform public.require_fund_access(p_fund_id);
  perform 1 from public.funds where id = p_fund_id and is_active for update;
  if not found then raise exception 'Fund not found or inactive'; end if;
  if p_voucher_ids is null then
    select array_agg(id) into ids from (select v.id from public.vouchers v
      where v.fund_id = p_fund_id and v.id in (select voucher_id from public.replenishment_eligibility_v where eligible)
      order by v.voucher_date, v.created_at, v.id limit 100 for update) q;
    if ids is null then raise exception 'No approved, settled liquidations are available to replenish'; end if;
  else
    if cardinality(p_voucher_ids) = 0 then raise exception 'Choose at least one voucher'; end if;
    select string_agg(coalesce(v.pcv_number, 'an unknown voucher'), ', ') into not_ready
      from (select distinct unnest(p_voucher_ids) as id) x left join public.vouchers v on v.id = x.id
      where not exists (select 1 from public.replenishment_eligibility_v e where e.voucher_id = x.id and e.eligible and e.fund_id = p_fund_id);
    if not_ready is not null then raise exception 'Not ready for this replenishment: %', not_ready; end if;
    select array_agg(id) into ids from (select v.id from public.vouchers v
      where v.id = any(p_voucher_ids) order by v.id for update) q;
  end if;

  -- the request of this fund that Accounting has not reviewed yet takes the late vouchers
  select * into open_r from public.replenishments where fund_id = p_fund_id and status in ('draft', 'submitted')
    order by created_at, request_no limit 1 for update;
  if found then
    if open_r.requested_by <> auth.uid() and public.app_role() <> 'admin' then
      raise exception '% is still waiting for Accounting. Only its preparer can add vouchers to it', open_r.request_no;
    end if;
    rid := open_r.id;
  end if;
  if (select count(*) from public.replenishment_items where replenishment_id = rid) + cardinality(ids) > 100 then
    raise exception 'A replenishment holds at most 100 vouchers';
  end if;

  if rid is null then
    num := nextval('public.replenishment_no_seq');
    insert into public.replenishments(fund_id, request_no, status, total, requested_by)
      values (p_fund_id, format('REP-%s-%s', yr, lpad(num::text, 4, '0')), 'draft', 0, auth.uid()) returning id into rid;
  end if;
  perform 1 from public.vouchers where replenishment_id = rid order by id for update;
  insert into public.replenishment_items(replenishment_id, voucher_id, liquidation_id, fund_id, amount)
    select rid, v.id, l.id, v.fund_id, l.total_spent from public.vouchers v join public.liquidations l on l.voucher_id = v.id where v.id = any(ids);
  update public.vouchers set replenishment_id = rid where id = any(ids);
  update public.replenishments set total = (select sum(amount) from public.replenishment_items where replenishment_id = rid)
    where id = rid;
  perform public.validate_replenishment(rid);
  -- no draft step: Accounting sees it now
  update public.replenishments set status = 'submitted' where id = rid and status <> 'submitted';
  return rid;
end $$;
revoke execute on function public.create_replenishment(uuid, uuid[]) from public, anon;
grant execute on function public.create_replenishment(uuid, uuid[]) to authenticated, service_role;

-- A request is already submitted when it is prepared, so submitting it again does nothing. A draft left from before
-- this change is still submitted as before.
create or replace function public.submit_replenishment(p_id uuid) returns void
language plpgsql security definer set search_path=public as $$
declare r public.replenishments%rowtype;
begin
  perform public.require_role(array['custodian','admin']::public.user_role[]);
  perform 1 from public.funds where id=(select fund_id from public.replenishments where id=p_id) for update;
  select * into r from public.replenishments where id=p_id for update;
  if not found or r.status not in ('draft','submitted') then raise exception 'Only draft replenishments can be submitted'; end if;
  perform public.require_fund_access(r.fund_id);
  if r.requested_by<>auth.uid() and public.app_role()<>'admin' then raise exception 'Only the preparer can submit this replenishment'; end if;
  if r.status='submitted' then return; end if;
  perform 1 from public.vouchers where replenishment_id=p_id order by id for update;
  perform public.validate_replenishment(p_id);
  update public.replenishments set status='submitted' where id=p_id;
end $$;

-- ------------------------------------------------------------------ taking vouchers out keeps the request with Accounting
create or replace function public.remove_replenishment_vouchers(p_id uuid, p_voucher_ids uuid[]) returns numeric
language plpgsql security definer set search_path = public as $$
declare r public.replenishments; new_total numeric;
begin
  perform public.require_role(array['custodian','admin']::public.user_role[]);
  perform 1 from public.funds where id = (select fund_id from public.replenishments where id = p_id) for update;
  select * into r from public.replenishments where id = p_id for update;
  if not found then raise exception 'Replenishment not found'; end if;
  perform public.require_fund_access(r.fund_id);
  if r.status not in ('draft', 'submitted') then
    raise exception 'Only a replenishment Accounting has not reviewed yet can be changed. Once Accounting has approved it, Accounting sends it back and you prepare it again';
  end if;
  if r.requested_by <> auth.uid() and public.app_role() <> 'admin' then raise exception 'Only the preparer can change this replenishment'; end if;
  if p_voucher_ids is null or cardinality(p_voucher_ids) = 0 then raise exception 'Choose the vouchers to take out'; end if;
  if exists (select 1 from unnest(p_voucher_ids) x(id)
      where not exists (select 1 from public.replenishment_items i where i.replenishment_id = p_id and i.voucher_id = x.id)) then
    raise exception 'A chosen voucher is not in this replenishment';
  end if;
  if not exists (select 1 from public.replenishment_items i where i.replenishment_id = p_id and i.voucher_id <> all(p_voucher_ids)) then
    raise exception 'Keep at least one voucher. To drop the whole request, ask Accounting to reject it';
  end if;
  perform 1 from public.vouchers where replenishment_id = p_id order by id for update;
  delete from public.replenishment_items where replenishment_id = p_id and voucher_id = any(p_voucher_ids);
  update public.vouchers set replenishment_id = null where id = any(p_voucher_ids) and replenishment_id = p_id;
  select sum(amount) into new_total from public.replenishment_items where replenishment_id = p_id;
  -- Accounting has not reviewed it yet, so it stays with Accounting with the new total
  update public.replenishments set total = new_total where id = p_id;
  return new_total;
end $$;

-- ------------------------------------------------------------------ requests already open
-- Each fund keeps one open request: the oldest one takes the vouchers of the later ones, which are closed as rejected
-- with a note naming the request they joined. Then the drafts left are submitted.
do $$
declare f record; keep public.replenishments; extra public.replenishments; d record;
begin
  for f in select fund_id from public.replenishments where status in ('draft', 'submitted')
      group by fund_id having count(*) > 1 loop
    select * into keep from public.replenishments where fund_id = f.fund_id and status in ('draft', 'submitted')
      order by created_at, request_no limit 1 for update;
    for extra in select * from public.replenishments where fund_id = f.fund_id and status in ('draft', 'submitted')
        and id <> keep.id order by created_at, request_no for update loop
      update public.replenishment_items set replenishment_id = keep.id where replenishment_id = extra.id;
      update public.vouchers set replenishment_id = keep.id where replenishment_id = extra.id;
      update public.replenishments set status = 'rejected', total = 0,
        review_note = format('Joined %s: no drafts any more, one open request per fund', keep.request_no)
        where id = extra.id;
    end loop;
    update public.replenishments set total = (select sum(amount) from public.replenishment_items where replenishment_id = keep.id)
      where id = keep.id;
  end loop;
  for d in select id, request_no from public.replenishments where status = 'draft' loop
    begin
      perform public.validate_replenishment(d.id);
      update public.replenishments set status = 'submitted' where id = d.id;
    exception when others then
      raise notice '% stays a draft: %', d.request_no, sqlerrm;
    end;
  end loop;
end $$;

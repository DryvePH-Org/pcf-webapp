-- Phase 82: a replenishment holds the vouchers the custodian chooses, and its green marker sits right after its last line.
--
-- REP-2026-0019 (Buying #15) went wrong in two ways. Accounting released ₱29,715.50 early for B-0062 to B-0085, but the
-- request was prepared later and took every finished liquidation at that moment, so it came out as ₱32,879.50 (B-0074,
-- B-0077 and B-0086 too). Then Grokbot wrote the marker under the last filled line, below B-0087 and B-0089, which are
-- not part of it. Now:
--
--  * create_replenishment takes the vouchers to include (all ready ones when none are named, as before), and
--    replenishment_candidates lists the ready ones so the custodian can choose.
--  * remove_replenishment_vouchers takes vouchers out of a draft or submitted request; a submitted one goes back to
--    draft and is submitted again. The vouchers taken out wait for the next replenishment.
--  * When Accounting sends back an approved request whose marker is already on the sheet, its marker number is kept for
--    the request that replaces it (sheet_workbooks.marker_redo). Grokbot then moves that marker and changes its amount
--    instead of adding a second one, so the numbers on the sheet stay #14, #15, #16.
--  * The marker job names the vouchers it covers (covered_vouchers); the routine puts the marker directly under the last
--    of their lines, wherever newer lines already are.
--  * Accounting may record a handover day before the request was prepared (the cash came first), with a note.

-- ------------------------------------------------------------------ choose the vouchers
create function public.replenishment_candidates(p_fund_id uuid)
returns table(voucher_id uuid, pcv_number text, payee text, voucher_date date, total_spent numeric)
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_role(array['custodian','admin']::public.user_role[]);
  perform public.require_fund_access(p_fund_id);
  return query select v.id, v.pcv_number, v.payee, v.voucher_date, l.total_spent
    from public.vouchers v join public.liquidations l on l.voucher_id = v.id
    where v.fund_id = p_fund_id and v.id in (select e.voucher_id from public.replenishment_eligibility_v e where e.eligible)
    order by v.voucher_date, v.created_at, v.id limit 100;
end $$;
revoke execute on function public.replenishment_candidates(uuid) from public, anon;
grant execute on function public.replenishment_candidates(uuid) to authenticated, service_role;

drop function public.create_replenishment(uuid);
create function public.create_replenishment(p_fund_id uuid, p_voucher_ids uuid[] default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare ids uuid[]; total numeric; rid uuid; num bigint; yr int := extract(year from now() at time zone 'Asia/Manila'); not_ready text;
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
    if cardinality(p_voucher_ids) > 100 then raise exception 'A replenishment holds at most 100 vouchers'; end if;
    select string_agg(coalesce(v.pcv_number, 'an unknown voucher'), ', ') into not_ready
      from (select distinct unnest(p_voucher_ids) as id) x left join public.vouchers v on v.id = x.id
      where not exists (select 1 from public.replenishment_eligibility_v e where e.voucher_id = x.id and e.eligible and e.fund_id = p_fund_id);
    if not_ready is not null then raise exception 'Not ready for this replenishment: %', not_ready; end if;
    select array_agg(id) into ids from (select v.id from public.vouchers v
      where v.id = any(p_voucher_ids) order by v.id for update) q;
  end if;
  select sum(total_spent) into total from public.liquidations where voucher_id = any(ids);
  num := nextval('public.replenishment_no_seq');
  insert into public.replenishments(fund_id, request_no, status, total, requested_by)
    values (p_fund_id, format('REP-%s-%s', yr, lpad(num::text, 4, '0')), 'draft', total, auth.uid()) returning id into rid;
  insert into public.replenishment_items(replenishment_id, voucher_id, liquidation_id, fund_id, amount)
    select rid, v.id, l.id, v.fund_id, l.total_spent from public.vouchers v join public.liquidations l on l.voucher_id = v.id where v.id = any(ids);
  update public.vouchers set replenishment_id = rid where id = any(ids);
  return rid;
end $$;
revoke execute on function public.create_replenishment(uuid, uuid[]) from public, anon;
grant execute on function public.create_replenishment(uuid, uuid[]) to authenticated, service_role;

-- ------------------------------------------------------------------ take vouchers out before approval
create function public.remove_replenishment_vouchers(p_id uuid, p_voucher_ids uuid[]) returns numeric
language plpgsql security definer set search_path = public as $$
declare r public.replenishments; new_total numeric;
begin
  perform public.require_role(array['custodian','admin']::public.user_role[]);
  perform 1 from public.funds where id = (select fund_id from public.replenishments where id = p_id) for update;
  select * into r from public.replenishments where id = p_id for update;
  if not found then raise exception 'Replenishment not found'; end if;
  perform public.require_fund_access(r.fund_id);
  if r.status not in ('draft', 'submitted') then
    raise exception 'Only a draft or submitted replenishment can be changed. Once Accounting has approved it, Accounting sends it back and you prepare it again';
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
  -- a submitted request goes back to draft, so Accounting reviews the new total
  update public.replenishments set total = new_total, status = 'draft' where id = p_id;
  return new_total;
end $$;
revoke execute on function public.remove_replenishment_vouchers(uuid, uuid[]) from public, anon;
grant execute on function public.remove_replenishment_vouchers(uuid, uuid[]) to authenticated, service_role;

create trigger replenishment_items_audit_delete after delete on public.replenishment_items
  for each row execute function public.log_audit();

-- ------------------------------------------------------------------ keep the marker number of a request sent back
alter table public.replenishments add column marker_number int check (marker_number > 0);
update public.replenishments r set marker_number = (o.payload->>'replenishment_number')::int
  from public.grokbot_operations o where o.replenishment_id = r.id and o.kind = 'replenishment_approved';

-- The marker of an approved request that Accounting sent back: the next approved request of the workbook takes its
-- number, and Grokbot moves it (written = true) or writes it fresh (the first job never wrote it).
alter table public.sheet_workbooks add column marker_redo jsonb
  check (marker_redo is null or (jsonb_typeof(marker_redo) = 'object' and (marker_redo->>'replenishment_number')::int > 0));

create function public.hold_marker_of_returned_replenishment() returns trigger
language plpgsql security definer set search_path = public as $$
declare o public.grokbot_operations; book text; held jsonb;
begin
  select * into o from public.grokbot_operations where replenishment_id = new.id and kind = 'replenishment_approved'
    order by created_at desc limit 1;
  if not found then return new; end if;
  if o.status in ('queued', 'running') then
    raise exception 'Grokbot is writing this replenishment''s marker now. Wait until it finishes, then send it back';
  end if;
  select id, marker_redo into book, held from public.sheet_workbooks where spreadsheet_id = o.spreadsheet_id for update;
  if book is null then return new; end if;
  if held is not null then
    raise exception 'Marker #% of % is already waiting for its replacement. Approve that replacement first',
      held->>'replenishment_number', held->>'request_no';
  end if;
  update public.sheet_workbooks set marker_redo = jsonb_build_object(
    'replenishment_number', (o.payload->>'replenishment_number')::int,
    'approved_amount', o.payload->>'approved_amount',
    'written', o.status = 'completed',
    'replenishment_id', new.id,
    'request_no', new.request_no) where id = book;
  return new;
end $$;
revoke all on function public.hold_marker_of_returned_replenishment() from public, anon, authenticated;

create trigger replenishment_returned_marker before update of status on public.replenishments
  for each row when (old.status = 'approved' and new.status = 'rejected')
  execute function public.hold_marker_of_returned_replenishment();

-- A stopped marker job of a request that was sent back is never sent again: its replacement writes the marker.
create function public.refuse_marker_of_returned_replenishment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from public.replenishments where id = new.replenishment_id and status = 'rejected') then
    raise exception 'This replenishment was sent back. The request that replaces it writes its marker';
  end if;
  return new;
end $$;
revoke all on function public.refuse_marker_of_returned_replenishment() from public, anon, authenticated;

create trigger grokbot_marker_of_returned_replenishment before update of status on public.grokbot_operations
  for each row when (new.kind = 'replenishment_approved' and new.status = 'queued' and old.status is distinct from 'queued')
  execute function public.refuse_marker_of_returned_replenishment();

-- ------------------------------------------------------------------ the marker job
create or replace function public.queue_grokbot_replenishment(p_id uuid, p_operation uuid, p_hash text, p_book text default 'buying') returns uuid
language plpgsql security definer set search_path=public as $$
declare r public.replenishments; existing uuid; previous_number int; marker int; redo jsonb; custodian text; t record; covered jsonb; payload jsonb;
begin
 select * into t from public.grokbot_targets() where book = p_book;
 if not found then raise exception 'Grokbot is not configured for this workbook'; end if;
 perform pg_advisory_xact_lock(hashtextextended('grokbot-' || p_book || '-replenishment', 0));
 select id into existing from grokbot_operations where replenishment_id=p_id;
 if existing is not null then return existing; end if;
 select * into r from replenishments where id=p_id for share;
 if not found or r.status not in ('approved','closed') or r.reviewed_by is null or r.reviewed_at is null or r.approver_id is null or r.approver_approved_at is null or r.reviewed_by=r.approver_id then
  raise exception 'Accounting and an independent Approver must approve first';
 end if;
 perform 1 from sheet_workbooks where id=p_book and enabled and fund_id=r.fund_id
  and spreadsheet_id=t.spreadsheet_id and active_sheet_id=t.sheet_id for share;
 if not found then raise exception 'Assign a custodian and this fund to the % workbook first', initcap(p_book); end if;
 -- the marker names the custodian of the workbook, which is not always the person who prepared the replenishment
 select p.full_name into custodian from sheet_workbooks w join profiles p on p.id = w.custodian_id where w.id = p_book;
 if custodian is null then select full_name into custodian from profiles where id=r.requested_by; end if;
 select replenishment_sequence, marker_redo into previous_number, redo from sheet_workbooks where id=p_book for update;
 if redo is not null then
  -- the replacement of a request Accounting sent back takes its marker number
  marker := (redo->>'replenishment_number')::int;
  if marker <> previous_number then
   raise exception 'Marker #% waiting for its replacement is not the latest marker (#%) of the % workbook', marker, previous_number, initcap(p_book);
  end if;
  update sheet_workbooks set marker_redo=null where id=p_book;
 else
  marker := previous_number+1;
  update sheet_workbooks set replenishment_sequence=marker where id=p_book;
 end if;
 update replenishments set marker_number=marker where id=p_id;
 select jsonb_agg(v.pcv_number order by v.pcv_number) into covered
  from replenishment_items i join vouchers v on v.id=i.voucher_id where i.replenishment_id=p_id;
 payload := jsonb_build_object('protocol_version','pcf.grokbot.v1','operation_id',p_operation,'event','pcf.replenishment.approved',
   'target',jsonb_build_object('spreadsheet_id',t.spreadsheet_id,'sheet_id',t.sheet_id,'sheet_title',t.sheet_title),
   'replenishment_id',p_id,'replenishment_number',marker,'expected_previous_replenishment_number',marker-1,
   'approved_amount',r.total::text,'accounting_approved_at',to_char(r.reviewed_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
   'approver_approved_at',to_char(r.approver_approved_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
   'accounting_id',r.reviewed_by,'approver_id',r.approver_id,'custodian_name',custodian,
   'approval_date',(r.approver_approved_at at time zone 'Asia/Manila')::date::text,
   'covered_vouchers',coalesce(covered,'[]'::jsonb));
 if redo is not null and (redo->>'written')::boolean then
  payload := payload || jsonb_build_object('replaces_marker',
   jsonb_build_object('replenishment_number',marker,'approved_amount',redo->>'approved_amount'));
 end if;
 insert into grokbot_operations(id,kind,spreadsheet_id,sheet_id,callback_hash,replenishment_id,expires_at,payload)
 values(p_operation,'replenishment_approved',t.spreadsheet_id,t.sheet_id,p_hash,p_id,now()+interval '2 hours',payload);
 return p_operation;
end $$;

-- ------------------------------------------------------------------ handover before the request
create or replace function public.close_replenishment_with_handover(p_id uuid, p_on date, p_amount numeric, p_note text)
returns void language plpgsql security definer set search_path = public as $$
declare r public.replenishments; today date := (now() at time zone 'Asia/Manila')::date; note text := nullif(btrim(coalesce(p_note, '')), '');
  prepared date;
begin
  perform public.require_role(array['accounting', 'admin']::public.user_role[]);
  select * into r from public.replenishments where id = p_id for update;
  if not found then raise exception 'Replenishment not found'; end if;
  if p_on is null then raise exception 'Enter the day the cash was handed over'; end if;
  if p_on > today then raise exception 'The handover day cannot be in the future'; end if;
  prepared := (r.created_at at time zone 'Asia/Manila')::date;
  -- Accounting sometimes releases the cash before the custodian prepares the request in the app.
  if p_on < prepared - 90 then
    raise exception 'The handover day cannot be more than 90 days before this replenishment was prepared';
  end if;
  if p_on < prepared and note is null then
    raise exception 'The handover day is before this replenishment was prepared (%). Explain in the note why the cash came first',
      to_char(prepared, 'Mon FMDD, YYYY');
  end if;
  if p_amount is null or p_amount <= 0 or p_amount <> round(p_amount, 2) or p_amount > 9999999999.99 then
    raise exception 'Enter the amount handed over, greater than zero with at most two decimals';
  end if;
  if abs(p_amount - r.total) >= 0.01 and note is null then
    raise exception 'The amount handed over (%) is different from the approved amount (%). Explain the difference in the note',
      to_char(p_amount, 'FM999,999,990.00'), to_char(r.total, 'FM999,999,990.00');
  end if;
  update public.replenishments set handed_over_on = p_on, handed_over_amount = p_amount, handover_note = note where id = p_id;
  -- the same closing as before (approver approved, vouchers closed, who and when recorded)
  perform public.close_replenishment(p_id);
end $$;

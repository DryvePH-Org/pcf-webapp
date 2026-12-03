-- Phase 69: a replenishment's marker is written to the fund's workbook, whoever prepared the replenishment.
--
-- The marker job insisted that the person who prepared the replenishment was the custodian assigned to the workbook.
-- When an administrator prepared it (REP-2026-0017 of the Buying fund), the job was refused with "Assign this
-- custodian and fund to the Buying workbook first", no marker reached the sheet, and the app and the sheet drifted
-- apart by the whole replenishment. Now the workbook is the one enabled for the fund (the preparer's own first, if the
-- fund has more than one) and the marker names the workbook's custodian.

create or replace function public.queue_grokbot_replenishment(p_id uuid, p_operation uuid, p_hash text, p_book text default 'buying') returns uuid
language plpgsql security definer set search_path=public as $$
declare r public.replenishments; existing uuid; previous_number int; custodian text; t record;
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
 select replenishment_sequence into previous_number from sheet_workbooks where id=p_book for update;
 update sheet_workbooks set replenishment_sequence=previous_number+1 where id=p_book;
 insert into grokbot_operations(id,kind,spreadsheet_id,sheet_id,callback_hash,replenishment_id,expires_at,payload)
 values(p_operation,'replenishment_approved',t.spreadsheet_id,t.sheet_id,p_hash,p_id,now()+interval '2 hours',
  jsonb_build_object('protocol_version','pcf.grokbot.v1','operation_id',p_operation,'event','pcf.replenishment.approved',
   'target',jsonb_build_object('spreadsheet_id',t.spreadsheet_id,'sheet_id',t.sheet_id,'sheet_title',t.sheet_title),
   'replenishment_id',p_id,'replenishment_number',previous_number+1,'expected_previous_replenishment_number',previous_number,
   'approved_amount',r.total::text,'accounting_approved_at',to_char(r.reviewed_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
   'approver_approved_at',to_char(r.approver_approved_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
   'accounting_id',r.reviewed_by,'approver_id',r.approver_id,'custodian_name',custodian,
   'approval_date',(r.approver_approved_at at time zone 'Asia/Manila')::date::text));
 return p_operation;
end $$;

-- The rollover is tied to the fund's workbook too (the preparer's own first, then any enabled one for the fund).
create or replace function public.enqueue_sheet_rollover() returns trigger
language plpgsql security definer set search_path = public as $$
declare book text;
begin
 if new.status='approved' and old.status<>'approved' and (select f.sheet_ledger from public.funds f where f.id=new.fund_id) then
  select id into book from public.sheet_workbooks where fund_id=new.fund_id and enabled
   order by (custodian_id = new.requested_by) desc, name limit 1;
  insert into public.sheet_rollovers(replenishment_id,book_id,operation_id)
  values(new.id,book,'replenishment_'||replace(new.id::text,'-','')) on conflict(replenishment_id) do nothing;
 end if;
 return new;
end $$;

-- A rollover that was left without a workbook (nobody could be matched) gets the fund's workbook now.
update public.sheet_rollovers sr
set book_id = (
  select w.id from public.sheet_workbooks w join public.replenishments r on r.fund_id = w.fund_id
  where r.id = sr.replenishment_id and w.enabled
  order by (w.custodian_id = r.requested_by) desc, w.name limit 1)
where sr.book_id is null and sr.status = 'pending';

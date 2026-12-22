-- Phase 88: every new replenishment opens its own Google Sheet tab.
--
-- Until now each fund wrote in one continuous tab, and a replenishment was a green "REPLENISHMENT #N" row inside it.
-- Custodians and Accounting want one tab per replenishment, as staff did by hand before: tab #N starts with the balance
-- forwarded from tab #N-1, then the "REPLENISHMENT #N" cash in, then its own expenses. Now:
--
--  * grokbot_tabs lists every ledger tab the app knows, per workbook. One of them is the current tab. It replaces the
--    fixed list of tab IDs; the spreadsheets themselves stay fixed (src/lib/grokbot/targets.ts).
--  * The replenishment job names the tab to open (new_tab), the vouchers it refills (covered_vouchers) and the tabs their
--    lines are in (covered_tabs). Lines already written stay where they are: a later replenishment can refill lines of
--    earlier tabs.
--  * When Grokbot reports the tab, record_grokbot_result registers it, makes it the current tab of the workbook and
--    points the liquidation jobs that are not written yet at it, all in one transaction.
--  * A request sent back after its tab was opened reuses that tab (adjusts_tab): no third tab. A marker written inside a
--    continuous tab before this update is still moved the phase 82 way (replaces_marker).
--  * One tab is opened at a time per workbook: the next replenishment waits until the tab before it is there.

-- ------------------------------------------------------------------ the tabs of each workbook
create table public.grokbot_tabs (
  spreadsheet_id text not null,
  sheet_id int not null check (sheet_id >= 0),
  book text not null references public.sheet_workbooks(id),
  sheet_title text not null check (char_length(sheet_title) between 1 and 100),
  -- the replenishment that opened the tab; empty for the continuous tabs used before this phase
  replenishment_number int check (replenishment_number > 0),
  replenishment_id uuid references public.replenishments(id) on delete set null,
  previous_sheet_id int,
  is_current boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (spreadsheet_id, sheet_id),
  foreign key (spreadsheet_id, previous_sheet_id) references public.grokbot_tabs(spreadsheet_id, sheet_id)
);
create unique index grokbot_tabs_one_current on public.grokbot_tabs(book) where is_current;
create unique index grokbot_tabs_one_per_number on public.grokbot_tabs(book, replenishment_number) where replenishment_number is not null;
create index grokbot_tabs_replenishment on public.grokbot_tabs(replenishment_id) where replenishment_id is not null;

alter table public.grokbot_tabs enable row level security;
revoke all on public.grokbot_tabs from public, anon, authenticated;
grant select on public.grokbot_tabs to authenticated;
grant select, insert, update, delete on public.grokbot_tabs to service_role;
-- whoever may see the workbook may see its tabs (the inner select follows the workbook's own policy)
create policy grokbot_tabs_read on public.grokbot_tabs for select to authenticated
  using (exists (select 1 from public.sheet_workbooks w where w.id = book));

insert into public.grokbot_tabs(book, spreadsheet_id, sheet_id, sheet_title, is_current)
  select t.book, t.spreadsheet_id, t.sheet_id, t.sheet_title, true from public.grokbot_targets() t;

-- ------------------------------------------------------------------ destinations come from the table
-- A job may name any tab the app knows (a finished job keeps the tab it wrote to), never an unknown one.
alter table public.grokbot_operations drop constraint grokbot_operations_destination_check;
alter table public.grokbot_operations add constraint grokbot_operations_destination_fkey
  foreign key (spreadsheet_id, sheet_id) references public.grokbot_tabs(spreadsheet_id, sheet_id);
create index grokbot_operations_destination on public.grokbot_operations(spreadsheet_id, sheet_id);

create or replace function public.grokbot_targets() returns table(book text, spreadsheet_id text, sheet_id int, sheet_title text)
language sql stable security definer set search_path = public as $$
  select t.book, t.spreadsheet_id, t.sheet_id, t.sheet_title from public.grokbot_tabs t where t.is_current;
$$;
create or replace function public.grokbot_destination_ok(p_spreadsheet text, p_sheet int) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.grokbot_tabs t where t.spreadsheet_id = p_spreadsheet and t.sheet_id = p_sheet);
$$;

-- The month keeps the names apart from the old "PCF REPLENISHMENT #1" tabs staff made by hand.
create function public.replenishment_tab_title(p_book text, p_number int, p_on date) returns text
language sql stable set search_path = public as $$
  select case when p_book in ('dryve', 'selling') then 'REPLENISHMENT#' else 'PCF REPLENISHMENT #' end
    || p_number || ' - ' || to_char(p_on, 'FMMONTH YYYY');
$$;
revoke execute on function public.replenishment_tab_title(text, int, date) from public, anon, authenticated;

-- ------------------------------------------------------------------ assignment guard
create or replace function public.guard_grokbot_assignment() returns trigger language plpgsql set search_path=public as $$
declare t record;
begin
 select * into t from public.grokbot_targets() where book = new.id;
 if found and new.enabled and (new.spreadsheet_id<>t.spreadsheet_id or new.active_sheet_id is distinct from t.sheet_id) then
  raise exception '% uses its current Grokbot worksheet (%)', initcap(new.id), t.sheet_title;
 end if;
 -- Following the fund's current tab is not a change of assignment: that is how a new replenishment tab is opened.
 if ((new.custodian_id,new.fund_id,new.enabled) is distinct from (old.custodian_id,old.fund_id,old.enabled)
     or (new.active_sheet_id is distinct from old.active_sheet_id and new.active_sheet_id is distinct from t.sheet_id))
 and exists(select 1 from grokbot_operations where status in ('queued','running') and kind in ('liquidation_approved','replenishment_approved')
            and spreadsheet_id=old.spreadsheet_id) then
  raise exception 'Complete pending Grokbot deliveries before changing assignments';
 end if;
 return new;
end $$;

-- ------------------------------------------------------------------ the replenishment job
-- p_new_tab: the app that knows tabs asks for one. The app version before it does not name the argument and keeps getting a
-- green marker job, so people can go on approving between this migration and the app's own update.
drop function public.queue_grokbot_replenishment(uuid, uuid, text, text);
create function public.queue_grokbot_replenishment(p_id uuid, p_operation uuid, p_hash text, p_book text default 'buying', p_new_tab boolean default false) returns uuid
language plpgsql security definer set search_path=public as $$
declare r public.replenishments; existing uuid; previous_number int; marker int; redo jsonb; custodian text; t record;
 covered jsonb; tabs jsonb; payload jsonb; opened public.grokbot_tabs; closed_tab public.grokbot_tabs; posted date; unfinished text; amount_there text;
begin
 perform pg_advisory_xact_lock(hashtextextended('grokbot-' || p_book || '-replenishment', 0));
 select * into t from public.grokbot_targets() where book = p_book;
 if not found then raise exception 'Grokbot is not configured for this workbook'; end if;
 select id into existing from grokbot_operations where replenishment_id=p_id;
 if existing is not null then return existing; end if;
 select * into r from replenishments where id=p_id for share;
 if not found or r.status not in ('approved','closed') or r.reviewed_by is null or r.reviewed_at is null or r.approver_id is null or r.approver_approved_at is null or r.reviewed_by=r.approver_id then
  raise exception 'Accounting and an independent Approver must approve first';
 end if;
 perform 1 from sheet_workbooks where id=p_book and enabled and fund_id=r.fund_id
  and spreadsheet_id=t.spreadsheet_id and active_sheet_id=t.sheet_id for share;
 if not found then raise exception 'Assign a custodian and this fund to the % workbook first', initcap(p_book); end if;
 -- the next tab is a copy of the one before it, so that one has to be there first
 select x.request_no into unfinished from grokbot_operations o join replenishments x on x.id=o.replenishment_id
  where o.spreadsheet_id=t.spreadsheet_id and o.kind='replenishment_approved' and o.status<>'completed'
   and x.status in ('approved','closed') and (o.payload ? 'new_tab' or o.payload ? 'adjusts_tab')
  order by o.created_at limit 1;
 if unfinished is not null then
  raise exception 'Waiting for the Google Sheet tab of % to be finished first. This one follows by itself', unfinished;
 end if;
 -- the tab names the custodian of the workbook, which is not always the person who prepared the replenishment
 select p.full_name into custodian from sheet_workbooks w join profiles p on p.id = w.custodian_id where w.id = p_book;
 if custodian is null then select full_name into custodian from profiles where id=r.requested_by; end if;
 select replenishment_sequence, marker_redo into previous_number, redo from sheet_workbooks where id=p_book for update;
 if redo is not null then
  -- the replacement of a request Accounting sent back takes its number
  marker := (redo->>'replenishment_number')::int;
  if marker <> previous_number then
   raise exception 'Marker #% waiting for its replacement is not the latest marker (#%) of the % workbook', marker, previous_number, initcap(p_book);
  end if;
  -- The tab that number already opened, whether or not a later job for it stopped halfway. The cash on it is that of the
  -- last request whose job finished, which is the one the tab belongs to.
  select * into opened from grokbot_tabs where book=p_book and is_current and replenishment_number=marker and previous_sheet_id is not null;
  if found then
   if not p_new_tab then raise exception 'This replenishment already has its own sheet tab. The app has to be updated first'; end if;
   select * into closed_tab from grokbot_tabs where spreadsheet_id=opened.spreadsheet_id and sheet_id=opened.previous_sheet_id;
   select o.payload->>'approved_amount' into amount_there from grokbot_operations o
    where o.replenishment_id=opened.replenishment_id and o.kind='replenishment_approved';
  end if;
  update sheet_workbooks set marker_redo=null where id=p_book;
 else
  marker := previous_number+1;
  update sheet_workbooks set replenishment_sequence=marker where id=p_book;
 end if;
 update replenishments set marker_number=marker where id=p_id;
 select jsonb_agg(v.pcv_number order by v.pcv_number) into covered
  from replenishment_items i join vouchers v on v.id=i.voucher_id where i.replenishment_id=p_id;
 posted := (r.approver_approved_at at time zone 'Asia/Manila')::date;
 payload := jsonb_build_object('protocol_version','pcf.grokbot.v1','operation_id',p_operation,'event','pcf.replenishment.approved',
   'target',jsonb_build_object('spreadsheet_id',t.spreadsheet_id,'sheet_id',t.sheet_id,'sheet_title',t.sheet_title),
   'replenishment_id',p_id,'replenishment_number',marker,'expected_previous_replenishment_number',marker-1,
   'approved_amount',r.total::text,'accounting_approved_at',to_char(r.reviewed_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
   'approver_approved_at',to_char(r.approver_approved_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
   'accounting_id',r.reviewed_by,'approver_id',r.approver_id,'custodian_name',custodian,
   'approval_date',posted::text,
   'covered_vouchers',coalesce(covered,'[]'::jsonb));
 if redo is not null and (redo->>'written')::boolean and opened.sheet_id is null then
  -- a green marker inside a continuous tab, from before each replenishment had its own tab
  payload := payload || jsonb_build_object('replaces_marker',
   jsonb_build_object('replenishment_number',marker,'approved_amount',redo->>'approved_amount'));
 elsif p_new_tab then
  -- Lines stay in the tab they were written in, so the refilled ones can stand in the tab in use and in tabs before it.
  select jsonb_agg(jsonb_build_object('sheet_id',x.sheet_id,'sheet_title',x.sheet_title) order by x.created_at,x.is_current,x.sheet_id) into tabs
   from grokbot_tabs x where x.spreadsheet_id=t.spreadsheet_id and (x.sheet_id=t.sheet_id or x.sheet_id in (
    select o.sheet_id from grokbot_operations o join liquidations l on l.id=o.liquidation_id
     join replenishment_items i on i.voucher_id=l.voucher_id
     where i.replenishment_id=p_id and o.kind='liquidation_approved' and o.status='completed' and o.spreadsheet_id=t.spreadsheet_id));
  payload := payload || jsonb_build_object('covered_tabs',tabs);
  if opened.sheet_id is not null then
   payload := payload || jsonb_build_object('adjusts_tab',jsonb_build_object(
    'previous_sheet_id',closed_tab.sheet_id,'previous_sheet_title',closed_tab.sheet_title,'approved_amount',amount_there));
  else
   payload := payload || jsonb_build_object('new_tab',jsonb_build_object('sheet_title',replenishment_tab_title(p_book,marker,posted)));
  end if;
 end if;
 insert into grokbot_operations(id,kind,spreadsheet_id,sheet_id,callback_hash,replenishment_id,expires_at,payload)
 values(p_operation,'replenishment_approved',t.spreadsheet_id,t.sheet_id,p_hash,p_id,now()+interval '2 hours',payload);
 return p_operation;
end $$;

revoke all on function public.queue_grokbot_replenishment(uuid, uuid, text, text, boolean) from public, anon, authenticated;
grant execute on function public.queue_grokbot_replenishment(uuid, uuid, text, text, boolean) to service_role;

-- ------------------------------------------------------------------ the tab Grokbot opened (or changed)
create function public.follow_replenishment_tab(p_operation public.grokbot_operations, p_report jsonb) returns public.grokbot_tabs
language plpgsql security definer set search_path=public as $$
declare source public.grokbot_tabs; tab public.grokbot_tabs; new_id int;
begin
 select * into source from grokbot_tabs where spreadsheet_id=p_operation.spreadsheet_id and sheet_id=p_operation.sheet_id for update;
 if not source.is_current then raise exception 'The worksheet % is no longer the current tab', source.sheet_title; end if;
 perform 1 from sheet_workbooks where id=source.book for update;

 if p_operation.payload ? 'adjusts_tab' then
  -- the same tab under the request that replaces the one sent back; only its cash changed
  update grokbot_tabs set replenishment_id=p_operation.replenishment_id
   where spreadsheet_id=source.spreadsheet_id and sheet_id=source.sheet_id returning * into tab;
 else
  new_id := (p_report->'new_tab'->>'sheet_id')::int;
  if new_id is null or p_report->'new_tab'->>'sheet_title' is distinct from p_operation.payload->'new_tab'->>'sheet_title' then
   raise exception 'The report does not name the new tab';
  end if;
  if exists (select 1 from grokbot_tabs where spreadsheet_id=source.spreadsheet_id and sheet_id=new_id) then
   raise exception 'The reported tab is already used by an earlier replenishment';
  end if;
  update grokbot_tabs set is_current=false where spreadsheet_id=source.spreadsheet_id and sheet_id=source.sheet_id;
  insert into grokbot_tabs(spreadsheet_id,sheet_id,book,sheet_title,replenishment_number,replenishment_id,previous_sheet_id,is_current)
   values(source.spreadsheet_id,new_id,source.book,p_operation.payload->'new_tab'->>'sheet_title',
    (p_operation.payload->>'replenishment_number')::int,p_operation.replenishment_id,source.sheet_id,true) returning * into tab;
 end if;

 -- Jobs that wrote nothing yet go to the open tab. One that ran and stopped halfway finishes in the tab it started in,
 -- where the lines it may have written are.
 update grokbot_operations o set sheet_id=tab.sheet_id,
   payload=o.payload || jsonb_build_object('target',jsonb_build_object('spreadsheet_id',tab.spreadsheet_id,'sheet_id',tab.sheet_id,'sheet_title',tab.sheet_title))
  where o.kind='liquidation_approved' and (o.status='blocked' or (o.status in ('queued','failed') and o.report is null))
   and o.spreadsheet_id=tab.spreadsheet_id and o.sheet_id=source.sheet_id and o.sheet_id<>tab.sheet_id;
 -- a read of the old tab that has not started is of no use now; the app asks for a new one
 update grokbot_operations set status='failed',error='The fund moved to a new replenishment tab.',updated_at=now()
  where kind='workbook_refresh' and status='queued' and spreadsheet_id=tab.spreadsheet_id;

 -- The workbook follows the tab. The new tab starts with the old tab's expense tags and the balance Grokbot verified, until
 -- it is read. A new config_version makes approvals prepared for the old tab be prepared again.
 if tab.sheet_id<>source.sheet_id then
  update sheet_workbooks w set active_sheet_id=tab.sheet_id, config_version=config_version+1,
   refresh_until=null, refresh_token=null,
   catalog=coalesce((select jsonb_agg(e) from jsonb_array_elements(w.catalog) e where (e->>'sheetId')::int<>tab.sheet_id),'[]')
    || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('sheetId',tab.sheet_id,'title',tab.sheet_title,
     'gridProperties',(select e->'gridProperties' from jsonb_array_elements(w.catalog) e where (e->>'sheetId')::int=source.sheet_id limit 1),
     'expenseTags',(select e->'expenseTags' from jsonb_array_elements(w.catalog) e where (e->>'sheetId')::int=source.sheet_id limit 1),
     'replenishmentNumber',tab.replenishment_number))
     || jsonb_build_object('ledger',jsonb_build_object(
      'opening_balance',(p_report->>'opening_balance')::numeric,'inflows',(p_report->>'in_amount')::numeric,
      'outflows',0,'ledger_balance',(p_report->>'after_balance')::numeric,
      'cash_on_hand',null,'unliquidated',null,'expense_rows',0,
      'balance_cell',null,'cash_cell',null,'formula_errors',0,'balanced',null)))
   where w.id=source.book;
 end if;
 return tab;
end $$;
revoke all on function public.follow_replenishment_tab(public.grokbot_operations, jsonb) from public, anon, authenticated;

create or replace function public.record_grokbot_result(p_id uuid, p_runner uuid, p_status text, p_report jsonb, p_error text) returns void
language plpgsql security definer set search_path=public as $$
declare operation public.grokbot_operations; tab public.grokbot_tabs;
begin
 select * into operation from grokbot_operations where id=p_id for update;
 if not found then raise exception 'Operation missing'; end if;
 if operation.status in ('completed','blocked','failed') then return; end if;
 if operation.runner_id is distinct from p_runner then raise exception 'Runner ownership changed'; end if;
 if p_status not in ('running','completed','blocked','failed') then raise exception 'Invalid status'; end if;
 select * into tab from grokbot_tabs where spreadsheet_id=operation.spreadsheet_id and sheet_id=operation.sheet_id;
 if p_status='completed' and operation.kind='replenishment_approved'
    and (operation.payload ? 'new_tab' or operation.payload ? 'adjusts_tab') then
  tab := public.follow_replenishment_tab(operation,p_report);
 end if;
 update grokbot_operations set status=p_status,report=p_report,error=p_error,updated_at=now() where id=p_id;
 if operation.liquidation_id is not null then
  update sheet_jobs set status=case when p_status='completed' then 'synced' else 'pending' end,
   report=p_report,error=p_error,updated_at=now() where liquidation_id=operation.liquidation_id;
 end if;
 if operation.replenishment_id is not null then
  update sheet_rollovers set status=case when p_status='completed' then 'synced' else 'pending' end,
   target_sheet_id=tab.sheet_id,target_name=tab.sheet_title,report=p_report,error=p_error
   where replenishment_id=operation.replenishment_id;
 end if;
end $$;

-- ------------------------------------------------------------------ saved snapshots
create or replace function public.apply_grokbot_book_snapshot(p_book text, p_rows jsonb, p_tab jsonb, p_token uuid) returns void
language plpgsql security definer set search_path=public as $$
declare t public.grokbot_tabs;
begin
 select * into t from public.grokbot_tabs where book = p_book and is_current;
 if not found then raise exception 'Grokbot is not configured for this workbook'; end if;
 perform 1 from sheet_workbooks where id=p_book and refresh_token=p_token for update;
 if not found then raise exception 'Refresh lease changed'; end if;
 if jsonb_typeof(p_rows)<>'array' or jsonb_array_length(p_rows)>1000 or (p_tab->>'sheetId')::int<>t.sheet_id then raise exception 'Invalid snapshot'; end if;
 delete from sheet_expenses where book_id=p_book and sheet_id=t.sheet_id;
 insert into sheet_expenses select p_book,t.sheet_id,r.source_row,t.sheet_title,r.expense_date,
 coalesce(r.voucher,''),coalesce(r.category,''),r.particulars,coalesce(r.person,''),coalesce(r.supplier,''),coalesce(r.plate,''),coalesce(r.receipt_number,''),coalesce(r.company,''),r.amount
 from jsonb_to_recordset(p_rows) r(source_row int,expense_date date,voucher text,category text,particulars text,person text,supplier text,plate text,receipt_number text,company text,amount numeric);
 update sheet_workbooks set catalog=coalesce((select jsonb_agg(tab) from jsonb_array_elements(catalog) tab where (tab->>'sheetId')::int<>t.sheet_id),'[]')||jsonb_build_array(p_tab),
 replenishment_sequence=greatest(replenishment_sequence,coalesce((p_tab->>'replenishmentNumber')::int,0)),
 last_synced_at=now(),refresh_until=null,sync_error=null where id=p_book;
end $$;

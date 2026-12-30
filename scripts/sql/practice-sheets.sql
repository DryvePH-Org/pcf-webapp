-- Made-up Google Sheet copies for the practice database (never the live one), so the sheet balances can be seen.
--   on:   psql -v turn=on  < scripts/sql/practice-sheets.sql
--   off:  psql -v turn=off < scripts/sql/practice-sheets.sql   (before the browser tests: they expect untouched workbooks)
\set ON_ERROR_STOP 1
select :'turn' = 'on' as turn_on \gset
begin;
create schema if not exists practice;
create table if not exists practice.workbooks as select * from public.sheet_workbooks;
-- always back to how they were first
update public.grokbot_operations set status = 'failed' where id::text like 'aaaa%';
delete from public.grokbot_operations where id::text like 'aaaa%';
delete from public.sheet_rollovers where id::text like 'aaaa%';
delete from public.sheet_jobs where id::text like 'aaaa%';
delete from public.sheet_previews where id::text like 'aaaa%';
update public.sheet_workbooks b set enabled = o.enabled, last_synced_at = o.last_synced_at, sync_error = o.sync_error, catalog = o.catalog, custodian_id = null, fund_id = null
from practice.workbooks o where o.id = b.id;
delete from public.sheet_expenses where company = 'Sample Company A' and particulars like 'Sample %';
delete from public.sheet_edit_log where voucher like 'P-%';
\if :turn_on
create function pg_temp.ledger(book text, balance numeric, cash numeric, out_of numeric, balanced boolean) returns jsonb language sql as $$
  select jsonb_agg(case when (tab->>'sheetId')::bigint = b.active_sheet_id then tab || jsonb_build_object('ledger', jsonb_build_object('opening_balance', 50000, 'inflows', 0, 'outflows', 50000 - balance,
    'ledger_balance', balance, 'cash_on_hand', cash, 'unliquidated', out_of, 'expense_rows', 6, 'balance_cell', 'H20', 'cash_cell', 'H21', 'formula_errors', 0, 'balanced', balanced)) else tab end)
  from public.sheet_workbooks b, jsonb_array_elements(b.catalog::jsonb) tab where b.id = book $$;
update public.sheet_workbooks set enabled = true, custodian_id = (select id from public.profiles where id::text = 'aaaa0001-0000-4000-8000-000000000002'),
  fund_id = case id when 'buying' then 'aaaa0002-0000-4000-8000-000000000001' when 'operations' then 'aaaa0002-0000-4000-8000-000000000002' when 'selling' then 'aaaa0002-0000-4000-8000-000000000003' end::uuid,
  last_synced_at = now() - case id when 'dryve' then interval '4 days' else interval '3 hours' end,
  catalog = case id when 'buying' then pg_temp.ledger(id, 31250, 26250, 5000, true) when 'selling' then pg_temp.ledger(id, 18400.5, 18400.5, 0, true) when 'dryve' then pg_temp.ledger(id, 9120, 6120, 3000, true) else pg_temp.ledger(id, 22000, 19000, 3000, false) end
where id in ('buying', 'selling', 'dryve', 'operations');
insert into public.sheet_expenses (book_id, sheet_id, source_row, sheet_name, expense_date, voucher, category, particulars, person, supplier, plate, receipt_number, company, amount, tin)
select b.id, b.active_sheet_id, 10 + k, coalesce((select tab->>'title' from jsonb_array_elements(b.catalog::jsonb) tab where (tab->>'sheetId')::bigint = b.active_sheet_id), 'Sheet'), current_date - k * 9, 'B-' || lpad((k * 3)::text, 4, '0'),
  (array['CE - FUEL', 'NCE - MEALS', 'CE - PARTS'])[1 + k % 3], 'Sample ' || (array['fuel for the errand', 'lunch of the team', 'spare parts'])[1 + k % 3], 'Ana Sample', 'Sample Hardware', '', 'OR-' || (500 + k), 'Sample Company A', 700 + k * 130, ''
from public.sheet_workbooks b, generate_series(1, 6) k where b.id in ('buying', 'selling', 'dryve', 'operations');
insert into public.sheet_edit_log (book_id, voucher, kind, summary, app_value, sheet_value, sheet_row, applied) values
  ('buying', 'P-024', 'tag_changed', 'Voucher P-024, row 79: the tag was changed in the sheet from "NCE - MEALS" to "NCE - REPRESENTATION". The app now matches.', 'NCE - MEALS', 'NCE - REPRESENTATION', 79, true),
  ('buying', 'P-022', 'amount_differs', 'Voucher P-022, row 74: the sheet shows 465.00, and the app has no line of that voucher with this amount. Check whether it was edited or typed twice.', '', '465', 74, false);
-- the sheet queue: two stopped, one being written, three waiting, the rest written
insert into public.grokbot_operations (id, kind, status, spreadsheet_id, sheet_id, callback_hash, payload, liquidation_id, error, runner_id, attempts, created_at, started_at, not_before, updated_at, expires_at)
select ('aaaa0007-0000-4000-8000-' || lpad(k.n::text, 12, '0'))::uuid, 'liquidation_approved', k.status, b.spreadsheet_id, b.active_sheet_id, repeat('a', 64), '{}', l.id, k.error, case when k.status = 'running' then gen_random_uuid() end,
  k.attempts, now() - k.age, case when k.status <> 'queued' then now() - k.age end, case when k.attempts = 1 and k.status = 'queued' then now() + interval '8 minutes' end,
  case when k.status = 'running' then now() else now() - k.age + interval '4 minutes' end, now() + interval '1 day'
from (values
  (1, 'failed', 'The Grokbot did not start this job after three tries. Use the retry button to send it again.', 3, interval '5 hours'),
  (2, 'blocked', 'Rows 74 to 76 of the sheet were changed while the bot was writing. Check the sheet, then use Retry.', 1, interval '7 hours'),
  (3, 'running', null, 1, interval '6 minutes'),
  (4, 'queued', null, 0, interval '5 minutes'),
  (5, 'queued', 'The Grokbot did not start this job. It will be tried again in about 10 minutes.', 1, interval '4 minutes'),
  (6, 'queued', null, 0, interval '3 minutes')
) k(n, status, error, attempts, age) join public.liquidations l on l.id::text = 'aaaa0006-0000-4000-8000-' || lpad((100 + k.n)::text, 12, '0') join public.sheet_workbooks b on b.fund_id = l.fund_id;
insert into public.grokbot_operations (id, kind, status, spreadsheet_id, sheet_id, callback_hash, payload, liquidation_id, attempts, created_at, started_at, updated_at, expires_at)
select ('aaaa0007-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, 'liquidation_approved', 'completed', b.spreadsheet_id, b.active_sheet_id, repeat('a', 64), '{}', l.id, 1, now() - n * interval '9 hours', now() - n * interval '9 hours', now() - n * interval '9 hours' + interval '4 minutes', now() + interval '1 day'
from generate_series(7, 24) n join public.liquidations l on l.id::text = 'aaaa0006-0000-4000-8000-' || lpad((100 + n)::text, 12, '0') join public.sheet_workbooks b on b.fund_id = l.fund_id;
-- one approved replenishment whose green marker is written, with the bot's report
insert into public.grokbot_operations (id, kind, status, spreadsheet_id, sheet_id, callback_hash, payload, replenishment_id, attempts, created_at, started_at, updated_at, expires_at, report)
select 'aaaa0007-0000-4000-8000-000000000099', 'replenishment_approved', 'completed', spreadsheet_id, active_sheet_id, repeat('a', 64), '{}', 'aaaa0005-0000-4000-8000-000000000003', 1, now() - interval '30 hours', now() - interval '30 hours', now() - interval '29 hours', now() + interval '1 day',
  '{"verified": true, "rows_written": 1, "ranges": ["B79:O79"], "before_balance": "27750.00", "after_balance": "31250.00", "replenishment_number": 16}'
from public.sheet_workbooks where id = 'selling';
insert into public.sheet_rollovers (id, replenishment_id, book_id, operation_id, status, target_sheet_id, target_name)
select 'aaaa0008-0000-4000-8000-000000000001', 'aaaa0005-0000-4000-8000-000000000003', id, 'aaaa0007-0000-4000-8000-000000000099', 'synced', active_sheet_id, 'REPLENISHMENT#15 - DECEMBER 2026' from public.sheet_workbooks where id = 'selling';
-- what the bot did is also on the liquidation's own page: one stopped (101), one written (108)
insert into public.sheet_previews (id, liquidation_id, reviewer_id, revision, book_id, config_version, sheet_id, sheet_name, operation_id, requests, google_token, summary)
select ('aaaa0009-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid, l.id, 'aaaa0001-0000-4000-8000-000000000002', 1, b.id, b.config_version, b.active_sheet_id, t.sheet_title, 'aaaa0007-0000-4000-8000-' || lpad(n::text, 12, '0'), '[]', '',
  jsonb_build_object('workbook', b.name, 'worksheet', t.sheet_title, 'url', 'https://docs.google.com/spreadsheets/d/' || b.spreadsheet_id || '/edit#gid=' || b.active_sheet_id,
    'expenses', (select jsonb_agg(jsonb_build_object('particulars', i.particulars, 'amount', i.amount, 'category', 'CE - PARTS')) from public.liquidation_items i where i.liquidation_id = l.id))
from (values (1), (8)) k(n) join public.liquidations l on l.id::text = 'aaaa0006-0000-4000-8000-' || lpad((100 + n)::text, 12, '0') join public.sheet_workbooks b on b.fund_id = l.fund_id join public.grokbot_tabs t on t.book = b.id and t.is_current;
insert into public.sheet_jobs (id, liquidation_id, preview_id, book_id, operation_id, status)
select ('aaaa000a-0000-4000-8000-' || right(id::text, 12))::uuid, liquidation_id, id, book_id, operation_id, case when id::text like '%8' then 'synced' else 'pending' end from public.sheet_previews where id::text like 'aaaa0009%';
update public.grokbot_operations set report = '{"verified": true, "rows_written": 2, "ranges": ["B71:O72"], "before_balance": "33120.00", "after_balance": "31250.00", "audit_rows": "A11:V13", "warnings": ["Row 73 was empty and was left as it is."]}' where id::text = 'aaaa0007-0000-4000-8000-000000000008';
\else
drop schema practice cascade;
\endif
commit;

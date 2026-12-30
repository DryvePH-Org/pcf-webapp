-- Made-up people and money for the PRACTICE copy on this computer only (scripts/practice.mjs runs it). Every row has an
-- id that starts with aaaa, so running it again replaces only these rows. Never run this on the live database.
begin;
set local session_replication_role = replica;

-- made-up sheet jobs (practice-sheets.sql); a running one may not be removed, so stop it first
update grokbot_operations set status = 'failed' where id::text like 'aaaa%';
delete from grokbot_operations where id::text like 'aaaa%';
delete from sheet_rollovers where id::text like 'aaaa%';
delete from sheet_jobs where id::text like 'aaaa%';
delete from sheet_previews where id::text like 'aaaa%';
update sheet_workbooks set custodian_id = null, fund_id = null, enabled = false where custodian_id::text like 'aaaa%';
delete from overdraw_approvals where fund_id::text like 'aaaa%';
delete from voucher_items where voucher_id::text like 'aaaa%';
delete from liquidation_items where liquidation_id::text like 'aaaa%';
delete from replenishment_items where replenishment_id::text like 'aaaa%';
delete from liquidations where id::text like 'aaaa%' or voucher_id::text like 'aaaa%';
delete from vouchers where id::text like 'aaaa%';
delete from budget_requests where id::text like 'aaaa%';
delete from replenishments where id::text like 'aaaa%';
delete from audit_log where entity_id::text like 'aaaa%' or actor_id::text like 'aaaa%';
delete from notifications where user_id::text like 'aaaa%';
delete from notification_log where recipient_email like '%@practice.local';
delete from telegram_links where profile_id::text like 'aaaa%';
delete from categories where id::text like 'aaaa%';
delete from fund_custodians where fund_id::text like 'aaaa%';
delete from fund_approvers where fund_id::text like 'aaaa%';
delete from funds where id::text like 'aaaa%';
delete from profiles where id::text like 'aaaa%';
delete from auth.identities where user_id::text like 'aaaa%';
delete from auth.users where id::text like 'aaaa%';

create function pg_temp.u(kind text, n int) returns uuid language sql immutable as
  $$ select ('aaaa' || kind || '-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid $$;

create temp table people(n int, email text, name text, role text) on commit drop;
insert into people values
  (1, 'admin', 'Alex Admin', 'admin'), (2, 'custodian', 'Chris Custodian', 'custodian'), (3, 'approver', 'April Approver', 'approver'),
  (4, 'accounting', 'Ace Accounting', 'accounting'), (5, 'requester', 'Rey Requester', 'requester'), (6, 'fresh', 'Nina New', 'requester'),
  (7, 'ana', 'Ana Sample', 'requester'), (8, 'ben', 'Ben Sample', 'requester'), (9, 'carla', 'Carla Sample', 'requester'),
  (10, 'dina', 'Dina Custodian', 'custodian'), (11, 'oscar', 'Oscar Former', 'requester');

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, email_change, email_change_token_new, recovery_token)
select '00000000-0000-0000-0000-000000000000', pg_temp.u('0001', n), 'authenticated', 'authenticated', email || '@practice.local',
  extensions.crypt('Phase1-Dev-Passw0rd', extensions.gen_salt('bf', 6)), now(), '{"provider":"email","providers":["email"]}', jsonb_build_object('full_name', name), now(), now(), '', '', '', ''
from people;
insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select pg_temp.u('0001', n)::text, pg_temp.u('0001', n), jsonb_build_object('sub', pg_temp.u('0001', n), 'email', email || '@practice.local', 'email_verified', true), 'email', now(), now(), now() from people;
insert into profiles (id, full_name, role, is_active, language) select pg_temp.u('0001', n), name, role::user_role, n <> 11, 'en' from people;
-- accounts left behind by old load tests: kept, but out of the way
update profiles set is_active = false where full_name like 'Burst %' and is_active;
insert into telegram_links (profile_id, chat_id, username, linked_at) values (pg_temp.u('0001', 5), 990005, 'rey_sample', now() - interval '12 days'), (pg_temp.u('0001', 7), 990007, null, now() - interval '3 days');

insert into funds (id, code, name, amount, per_txn_limit, low_balance_pct, is_active) values
  (pg_temp.u('0002', 1), 'OFC', 'Office', 50000, 5000, 25, true), (pg_temp.u('0002', 2), 'RPR', 'Repairs', 30000, 3000, 25, true), (pg_temp.u('0002', 3), 'FLD', 'Field Work', 9000, 2000, 25, true);
insert into fund_custodians (fund_id, custodian_id) select pg_temp.u('0002', n), pg_temp.u('0001', 2) from generate_series(1, 3) n;
-- the Office fund has its approver, and its custodian may not approve their own requests; Repairs is the other way around
insert into fund_approvers (fund_id, approver_id) values (pg_temp.u('0002', 1), pg_temp.u('0001', 3));
update funds set custodian_self_approval = true where id = pg_temp.u('0002', 2);

insert into replenishments (id, fund_id, request_no, status, total, requested_by, created_at, reviewed_by, reviewed_at, approver_due_at) values
  (pg_temp.u('0005', 1), pg_temp.u('0002', 1), 'REP-PRACTICE-1', 'submitted', 9200, pg_temp.u('0001', 2), now() - interval '5 hours', null, null, null),
  (pg_temp.u('0005', 2), pg_temp.u('0002', 2), 'REP-PRACTICE-2', 'accounting_approved', 6400, pg_temp.u('0001', 2), now() - interval '20 hours', pg_temp.u('0001', 4), now() - interval '4 hours', now() + interval '20 hours'),
  (pg_temp.u('0005', 3), pg_temp.u('0002', 3), 'REP-PRACTICE-3', 'approved', 3500, pg_temp.u('0001', 2), now() - interval '40 hours', pg_temp.u('0001', 4), now() - interval '30 hours', null);

update replenishments set approver_id = pg_temp.u('0001', 3), approver_approved_at = now() - interval '26 hours' where id = pg_temp.u('0005', 3);

-- one line for each advance: who, fund, amount, hours since the cash went out (null = not yet), voucher and liquidation status, spent, replenishment
create temp table adv(n int, who int, fund int, amount numeric, hours numeric, v text, l text, spent numeric, rep int, what text) on commit drop;
insert into adv values
  (1, 5, 1, 2500, 31, 'released', null, 0, null, 'Printer ink and bond paper for the front office'),
  (2, 7, 1, 1800, 75, 'released', null, 0, null, 'Courier and delivery of documents'),
  (3, 8, 2, 2900, 120, 'released', 'draft', 900, null, 'Brake pads and shop supplies'),
  (4, 9, 3, 1500, 52, 'released', 'flagged', 1400, null, 'Site visit: fare, toll, and meals for three people'),
  (5, 7, 2, 2200, 20, 'released', 'submitted', 2050, null, 'Paint and sandpaper'),
  (6, 8, 1, 3000, 26, 'released', 'submitted', 3000, null, 'Snacks and water for the team meeting'),
  (7, 9, 1, 2000, 60, 'released', 'approved', 1740, null, 'Cleaning materials'),
  (8, 7, 3, 1200, 70, 'released', 'approved', 1380, null, 'Fuel and parking for the field team'),
  (9, 8, 1, 4600, 200, 'released', 'approved', 4600, 1, 'Office chairs repair'),
  (10, 9, 1, 4600, 220, 'released', 'approved', 4600, 1, 'Water dispenser and refills'),
  (11, 7, 2, 2800, 240, 'released', 'approved', 2800, 2, 'Battery replacement'),
  (12, 8, 2, 3600, 260, 'released', 'approved', 3600, 2, 'Tire repair and vulcanizing'),
  (13, 9, 3, 3500, 280, 'released', 'approved', 3500, 3, 'Field supplies for the week'),
  (14, 7, 2, 2700, 150, 'released', 'approved', 2700, null, 'Engine oil and filters'),
  (15, 7, 1, 850, null, 'draft', null, 0, null, 'Notary fees'),
  (16, 8, 2, 7800, null, 'submitted', null, 0, null, 'Compressor part, above the limit'),
  (17, 9, 3, 900, 30, 'rejected', 'approved', 900, null, 'Parking receipts unclear');
-- older, closed ones so the months have a history
insert into adv select 100 + i, 7 + i % 3, 1 + i % 3, 900 + (i * 737) % 4100, 24 * (32 + i * 4), 'closed', 'approved', 900 + (i * 737) % 4100, null, 'Older sample purchase ' || i from generate_series(1, 36) i;

insert into budget_requests (id, request_no, requester_id, requester_name, fund_id, fund_name, amount, purpose, status, created_at, updated_at)
select pg_temp.u('0003', a.n), 'BR-' || upper(md5('r' || a.n)::uuid::text), pg_temp.u('0001', a.who), p.name, pg_temp.u('0002', a.fund), f.name, a.amount, a.what, 'voucher_created', now() - make_interval(hours => coalesce(a.hours, 2)::int + 3), now() - make_interval(hours => coalesce(a.hours, 2)::int)
from adv a join people p on p.n = a.who join funds f on f.id = pg_temp.u('0002', a.fund);
insert into budget_requests (id, request_no, requester_id, requester_name, fund_id, fund_name, amount, purpose, status, created_at, reviewed_by, reviewer_name, reviewed_at)
select pg_temp.u('0003', 900 + x.n), 'BR-' || upper(md5(x.n::text)::uuid::text), pg_temp.u('0001', x.who), p.name, pg_temp.u('0002', x.fund), f.name, x.amount, x.what, x.status, now() - make_interval(hours => x.n * 2),
  case when x.status = 'awaiting_approver' then pg_temp.u('0001', 2) end, case when x.status = 'awaiting_approver' then 'Chris Custodian' end, case when x.status = 'awaiting_approver' then now() end
from (values (1, 5, 3, 1200, 'Fare and meals for the site visit on Friday', 'submitted'), (2, 7, 1, 650, 'Envelopes and stamps', 'submitted'), (3, 8, 2, 2400, 'Welding of the side gate', 'submitted'),
  (4, 9, 2, 8500, 'Aircon compressor repair for the service area', 'awaiting_approver'), (5, 7, 1, 12000, 'Office signage and installation', 'awaiting_approver')) x(n, who, fund, amount, what, status)
join people p on p.n = x.who join funds f on f.id = pg_temp.u('0002', x.fund);

insert into vouchers (id, fund_id, pcv_number, voucher_date, payee, particulars, amount, category_id, status, prepared_by, approved_by, approved_at, released_at, reject_reason, replenishment_id, submitted_at, budget_request_id, flow_version, created_at, updated_at)
select pg_temp.u('0004', a.n), pg_temp.u('0002', a.fund), 'P-' || lpad(a.n::text, 3, '0'), ((now() - make_interval(hours => coalesce(a.hours, 0)::int)) at time zone 'Asia/Manila')::date, p.name, a.what, a.amount,
  (select id from categories order by name limit 1 offset a.n % 5), a.v::voucher_status, pg_temp.u('0001', 2), null, null, now() - make_interval(hours => a.hours::int), case when a.v = 'rejected' then 'The parking receipts cannot be read' end,
  case when a.rep is not null then pg_temp.u('0005', a.rep) end, case when a.v = 'submitted' then now() - interval '2 hours' end, pg_temp.u('0003', a.n), 2, now() - make_interval(hours => coalesce(a.hours, 2)::int + 1), now() - make_interval(hours => coalesce(a.hours, 2)::int)
from adv a join people p on p.n = a.who;
insert into liquidations (id, voucher_id, fund_id, owner_id, pcv_number, fund_name, employee_name, department, amount_received, total_spent, status, revision, reviewed_by, reviewer_name, reviewed_at, review_note, created_at, updated_at)
select pg_temp.u('0006', a.n), pg_temp.u('0004', a.n), pg_temp.u('0002', a.fund), pg_temp.u('0001', a.who), 'P-' || lpad(a.n::text, 3, '0'), f.name, p.name, 'Operations', a.amount, a.spent, a.l, case when a.l = 'draft' then 0 else 1 end,
  case when a.l in ('approved', 'flagged') then pg_temp.u('0001', 2) end, case when a.l in ('approved', 'flagged') then 'Chris Custodian' end, case when a.l in ('approved', 'flagged') then now() - interval '10 hours' end,
  case when a.l = 'flagged' then 'Please add the toll receipt' end, now() - interval '20 hours', now() - interval '9 hours'
from adv a join people p on p.n = a.who join funds f on f.id = pg_temp.u('0002', a.fund) where a.l is not null;
insert into voucher_items (voucher_id, position, particulars, amount, category_id) select v.id, 1, v.particulars, v.amount, v.category_id from vouchers v where v.id::text like 'aaaa%';
-- two lines for each liquidation, so the detail pages and the printed forms have something to show
insert into liquidation_items (liquidation_id, position, particulars, amount, category_id, no_receipt_reason)
select pg_temp.u('0006', a.n), k, case k when 1 then a.what else 'Fare for the errand' end, case k when 1 then a.spent - 100 else 100 end, (select id from categories order by name limit 1 offset (a.n + k) % 5), 'Sample line, no receipt'
from adv a, generate_series(1, 2) k where a.l is not null and a.spent > 100;
-- the receipt details the Accounting page shows; every seventh line has something missing
update liquidation_items i set sheet_details = jsonb_build_object(
    'expense_date', case when (a.n * 2 + i.position) % 23 = 0 then '' else to_char(now() - make_interval(hours => a.hours::int - 6), 'YYYY-MM-DD') end,
    'sheet_category', case when i.position = 2 then 'NCE - TRANSPORTATION' else (array['CE - FUEL', 'NCE - OFFICE SUPPLIES', 'CE - PARTS', 'NCE - MEALS', 'CE - PARKING AND TOLL', 'NCE - REPRESENTATION'])[1 + a.n % 6] end,
    'supplier', case when i.position = 2 then '' else (array['Sample Hardware', 'Practice Fuel Station', 'Corner Office Supply', 'Sample Auto Parts'])[1 + a.n % 4] end,
    'plate', case when a.n % 3 = 0 then 'SMP ' || (100 + a.n) else '' end,
    'receipt_number', case when i.position = 2 or a.n % 7 = 0 then '' else 'OR-' || (10000 + a.n * 37) end,
    'company', case when a.n % 2 = 0 then 'Sample Company A' else 'Sample Company B' end,
    'tin', case when i.position = 1 then '000-000-' || lpad(a.n::text, 3, '0') || '-000' else '' end,
    'address', case when i.position = 1 then 'Sample Street, Sample City' else '' end)
from adv a where i.liquidation_id = pg_temp.u('0006', a.n) and a.l = 'approved';
insert into replenishment_items (replenishment_id, voucher_id, liquidation_id, fund_id, amount) select pg_temp.u('0005', rep), pg_temp.u('0004', n), pg_temp.u('0006', n), pg_temp.u('0002', fund), spent from adv where rep is not null;

-- practice notifications: what the bell and its page show, for the custodian, the requester and the administrator
delete from notifications where user_id::text like 'aaaa%';
insert into notifications (user_id, event, title, body, link_path, tone, created_at, read_at)
select pg_temp.u('0001', w.who), 'practice', x.title, x.body, '/advances', x.tone, now() - make_interval(hours => x.h), case when x.seen then now() - make_interval(hours => x.h - 1) end
from (values ('Budget request needs your review', 'Rey Requester · Field Work · ₱1,200.00', 'action', 2, false), ('Liquidation needs your review', 'Ben Sample · Repairs', 'action', 4, false), ('Your liquidation is overdue', 'P-001 · Office · file it today', 'alert', 7, false),
  ('Your cash was released', 'P-002 · Office · ₱2,500.00', 'success', 26, true), ('Field Work is running low', '19% is left in the box', 'info', 28, true), ('Replenishment approved', 'REP-PRACTICE-3 · ₱3,500.00', 'success', 52, true)) x(title, body, tone, h, seen)
cross join (values (1), (2), (5)) w(who);

-- Settings: a category nobody uses any more, and the log of emails
insert into categories (id, name, is_active) values (pg_temp.u('0009', 1), 'Old Supplies', false);
insert into notification_log (event, recipient_id, recipient_email, subject, status, error, created_at)
select x.event, pg_temp.u('0001', x.who), p.email || '@practice.local', x.subject, x.status, x.error, now() - make_interval(hours => x.h)
from (values (3, 2, 'budget.submitted', 'New budget request from Carla Sample', 'sent', null, 1), (3, 3, 'budget.needs_approver', 'A request above the limit needs you: P8,500', 'sent', null, 2),
  (3, 8, 'liquidation.flagged', 'Please correct your liquidation P-004', 'failed', '550 5.1.1 The email account does not exist', 5), (3, 4, 'replenishment.submitted', 'Replenishment REP-PRACTICE-1 is waiting for review', 'sent', null, 6),
  (3, 7, 'voucher.released_to_requester', 'Your cash was released: P-002', 'skipped', 'Turned off by the recipient', 26), (3, 2, 'fund.low_balance', 'Field Work is running low', 'sent', null, 27),
  (3, 9, 'budget.reviewed', 'Your request was approved', 'sent', null, 30), (3, 3, 'digest.daily', 'Your petty cash summary', 'skipped', 'Daily email limit reached; the in-app notification was still delivered', 50), (3, 5, 'user.welcome', 'Welcome to Petty Cash', 'sent', null, 75)) x(k, who, event, subject, status, error, h)
join people p on p.n = x.who;

-- clearing the old made-up records is written down too: only the practice's own lines are taken out again
delete from audit_log where actor_id is null and action = 'delete' and (old_data->>'fund_id' like 'aaaa%' or old_data->>'voucher_id' like 'aaaa%' or old_data->>'liquidation_id' like 'aaaa%');
-- the Audit trail: what people did in the last days, with the rows as the app keeps them (one press saves all its rows at one moment)
insert into audit_log (actor_id, action, entity_type, entity_id, old_data, new_data, created_at)
select * from (
  select pg_temp.u('0001', a.who), 'insert', 'budget_requests', r.id, null::jsonb, to_jsonb(r) || '{"status": "submitted"}', r.created_at from adv a join budget_requests r on r.id = pg_temp.u('0003', a.n)
  union all select pg_temp.u('0001', 2), 'status_change', 'budget_requests', r.id, to_jsonb(r) || '{"status": "submitted"}', to_jsonb(r), vou.released_at from adv a join budget_requests r on r.id = pg_temp.u('0003', a.n) join vouchers vou on vou.id = pg_temp.u('0004', a.n) where vou.released_at is not null
  union all select pg_temp.u('0001', 2), 'insert', 'vouchers', vou.id, null, to_jsonb(vou) || '{"status": "draft", "released_at": null}', vou.released_at from adv a join vouchers vou on vou.id = pg_temp.u('0004', a.n) where vou.released_at is not null
  union all select pg_temp.u('0001', 2), 'status_change', 'vouchers', vou.id, to_jsonb(vou) || '{"status": "draft", "released_at": null}', to_jsonb(vou) || '{"status": "released"}', vou.released_at from adv a join vouchers vou on vou.id = pg_temp.u('0004', a.n) where vou.released_at is not null
  union all select pg_temp.u('0001', a.who), 'status_change', 'liquidations', liq.id, to_jsonb(liq) || '{"status": "draft"}', to_jsonb(liq) || '{"status": "submitted", "reviewed_by": null, "reviewer_name": null, "reviewed_at": null}', vou.released_at + interval '9 hours' from adv a join liquidations liq on liq.id = pg_temp.u('0006', a.n) join vouchers vou on vou.id = liq.voucher_id where a.l in ('submitted', 'approved', 'flagged') and vou.released_at + interval '9 hours' < now()
  union all select pg_temp.u('0001', 2), 'status_change', 'liquidations', liq.id, to_jsonb(liq) || '{"status": "submitted", "reviewed_by": null, "reviewer_name": null}', to_jsonb(liq), vou.released_at + interval '14 hours' from adv a join liquidations liq on liq.id = pg_temp.u('0006', a.n) join vouchers vou on vou.id = liq.voucher_id where a.l in ('approved', 'flagged') and vou.released_at + interval '14 hours' < now()
  union all select pg_temp.u('0001', case p.status when 'submitted' then 2 when 'accounting_approved' then 4 else 3 end), 'status_change', 'replenishments', p.id, to_jsonb(p) || jsonb_build_object('status', case p.status when 'submitted' then 'draft' when 'accounting_approved' then 'submitted' else 'accounting_approved' end), to_jsonb(p), coalesce(p.reviewed_at, p.created_at) from replenishments p where p.id::text like 'aaaa%'
  union all select pg_temp.u('0001', 1), 'update', 'funds', f.id, to_jsonb(f) || '{"per_txn_limit": 2500}', to_jsonb(f), now() - interval '27 hours' from funds f where f.id = pg_temp.u('0002', 2)
  union all select pg_temp.u('0001', 1), 'update', 'funds', f.id, '{"custodian_self_approval": false}', '{"custodian_self_approval": true}', now() - interval '26 hours' from funds f where f.id = pg_temp.u('0002', 2)
  union all select pg_temp.u('0001', 4), 'update', 'funds', f.id, null, jsonb_build_object('fund_id', f.id, 'custodian_id', pg_temp.u('0001', 2)), now() - interval '50 hours' from funds f where f.id::text like 'aaaa%'
  union all select pg_temp.u('0001', 1), 'update', 'profiles', pg_temp.u('0001', 8), null, '{"password": "reset by an administrator"}', now() - interval '45 minutes'
  union all select pg_temp.u('0001', 1), 'user_removed', 'profiles', pg_temp.u('0001', 99), '{"full_name": "Sample Mistake", "role": "requester", "email": "mistake@practice.local"}', null, now() - interval '51 hours'
  union all select pg_temp.u('0001', 2), 'self_approval', 'budget_requests', pg_temp.u('0003', 14), null, jsonb_build_object('step', 'request_review', 'fund_id', pg_temp.u('0002', 2), 'amount', 2700), now() - interval '25 hours'
  union all select pg_temp.u('0001', 1), 'status_change', 'vouchers', vou.id, to_jsonb(vou) || '{"status": "draft"}', to_jsonb(vou) || '{"status": "void", "void_reason": "Made twice"}', now() - interval '4 hours' from vouchers vou where vou.id = pg_temp.u('0004', 15)
) log(actor_id, action, entity_type, entity_id, old_data, new_data, created_at) where created_at > now() - interval '40 days';
-- one payment that is bigger than the cash in its fund: an administrator decides
insert into overdraw_approvals (fund_id, kind, liquidation_id, amount, cash_on_hand, requested_by, requested_at)
values (pg_temp.u('0002', 3), 'reimbursement', pg_temp.u('0006', 8), 180, 95, pg_temp.u('0001', 2), now() - interval '3 hours');

commit;
select name, fund_amount, expected_cash, released_vouchers_total, advances_pending_liquidation, returns_due, reimbursements_due, is_low from fund_balance_v order by name;

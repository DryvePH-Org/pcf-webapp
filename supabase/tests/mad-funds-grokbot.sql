-- Phase 77: the MAD PCF Docs, Admin & Bank and Selling sheets, one Grokbot each. All fixtures roll back.
-- Run only against an isolated database.
begin;
insert into auth.users(id,email) values
('97700000-0000-4000-8000-000000000001','custodian@mf.invalid');
insert into profiles(id,full_name,role) values
('97700000-0000-4000-8000-000000000001','Docs Custodian','custodian');

do $$
declare docs_sid text; docs_gid int; admin_sid text; admin_gid int; sell_sid text; sell_gid int;
 op1 uuid:=gen_random_uuid(); op2 uuid:=gen_random_uuid(); op3 uuid:=gen_random_uuid(); claimed uuid; tok uuid;
 fid uuid; v_code text;
begin
 select spreadsheet_id,sheet_id into docs_sid,docs_gid from grokbot_targets() where book='docs';
 select spreadsheet_id,sheet_id into admin_sid,admin_gid from grokbot_targets() where book='admin_bank';
 select spreadsheet_id,sheet_id into sell_sid,sell_gid from grokbot_targets() where book='selling';
 assert docs_sid is not null and admin_sid is not null and sell_sid is not null,'the three sheets are allowed';
 assert (select count(*) from grokbot_targets())=6,'six allowed sheets';

 -- Docs and Admin & Bank share a tab ID (one template, copied); the pair keeps them apart.
 assert docs_gid=admin_gid,'the two copies share the tab ID';
 assert grokbot_destination_ok(docs_sid,docs_gid) and grokbot_destination_ok(admin_sid,admin_gid),'both tabs are allowed';
 assert not grokbot_destination_ok(docs_sid,sell_gid),'a mixed-up pair is refused';
 assert not grokbot_destination_ok(sell_sid,docs_gid),'another mixed-up pair is refused';

 -- The workbooks point at their sheets, wait for an assignment, and continue the markers already on the sheets.
 assert (select spreadsheet_id from sheet_workbooks where id='docs')=docs_sid,'docs points at its sheet';
 assert (select spreadsheet_id from sheet_workbooks where id='admin_bank')=admin_sid,'admin & bank points at its sheet';
 assert (select spreadsheet_id from sheet_workbooks where id='selling')=sell_sid,'selling points at the new sheet';
 assert (select active_sheet_id from sheet_workbooks where id='selling')=sell_gid,'selling writes to the December tab';
 assert (select bool_and(not enabled) from sheet_workbooks where id in ('docs','admin_bank','selling')),'disabled until assigned';
 assert (select replenishment_sequence from sheet_workbooks where id='docs')=3,'docs: next marker is #4';
 assert (select replenishment_sequence from sheet_workbooks where id='admin_bank')=1,'admin & bank: next marker is #2';
 assert (select replenishment_sequence from sheet_workbooks where id='selling')=15,'selling: next marker is #16';
 assert (select jsonb_array_length(catalog->0->'expenseTags') from sheet_workbooks where id='docs')=12,'12 docs tags';
 assert (select jsonb_array_length(catalog->0->'expenseTags') from sheet_workbooks where id='admin_bank')=38,'38 admin & bank tags';
 assert (select jsonb_array_length(catalog->0->'expenseTags') from sheet_workbooks where id='selling')=37,'37 selling tags';

 -- Jobs for the three sheets are accepted (the destination check passes) and wait their turn, one at a time.
 insert into grokbot_operations(id,kind,spreadsheet_id,sheet_id,callback_hash,payload,expires_at,created_at) values
   (op1,'integration_test',docs_sid,docs_gid,repeat('a',64),'{}',now()+interval '2 hours',now()-interval '3 minutes'),
   (op2,'integration_test',admin_sid,admin_gid,repeat('b',64),'{}',now()+interval '2 hours',now()-interval '2 minutes'),
   (op3,'integration_test',sell_sid,sell_gid,repeat('c',64),'{}',now()+interval '2 hours',now()-interval '1 minute');
 select id into claimed from claim_grokbot_dispatch();
 assert claimed=op1,'the oldest job runs first';
 assert not exists(select 1 from claim_grokbot_dispatch()),'one job at a time across every sheet';

 -- A refresh never lowers the counter: the Selling tab has no funded marker label of its own yet.
 tok:=claim_sheet_refresh('selling');
 assert tok is not null,'a refresh lease is granted';
 perform apply_grokbot_book_snapshot('selling','[]'::jsonb,
   jsonb_build_object('sheetId',sell_gid,'title','REPLENISHMENT#15 - DECEMBER 2026','replenishmentNumber',0,'expenseTags',jsonb_build_array('NCE - MEALS')),tok);
 assert (select replenishment_sequence from sheet_workbooks where id='selling')=15,'the counter stays at 15';

 -- Fund letters: a new fund under one of these names gets DOC, ADM or SEL.
 insert into funds(name,amount,per_txn_limit,approval_threshold) values('MAD PCF - Docs',70000,50000,30000) returning id,funds.code into fid,v_code;
 assert v_code='DOC','a Docs fund gets DOC';
 insert into funds(name,amount,per_txn_limit,approval_threshold) values('MAD PCF - Admin & Bank',30000,20000,10000) returning funds.code into v_code;
 assert v_code='ADM','an Admin & Bank fund gets ADM';
 insert into funds(name,amount,per_txn_limit,approval_threshold) values('MAD PCF - Selling',50000,30000,20000) returning funds.code into v_code;
 assert v_code='SEL','a Selling fund gets SEL';
 insert into funds(name,amount,per_txn_limit,approval_threshold) values('Docs Two',1000,500,300) returning funds.code into v_code;
 assert v_code<>'DOC','letters already taken fall back to initials';
 assert next_pcv_number(fid)='DOC-0001','the first Docs voucher is DOC-0001';
end $$;
rollback;

-- Phase 88: every replenishment opens its own Google Sheet tab; lines already written stay in their tab, and a request
-- sent back reuses the tab it opened. Fixtures roll back. Run only against an isolated database.
begin;
insert into auth.users(id,email) values
('98800000-0000-4000-8000-000000000001','custodian@tab.invalid'),
('98800000-0000-4000-8000-000000000002','requester@tab.invalid'),
('98800000-0000-4000-8000-000000000003','accounting@tab.invalid'),
('98800000-0000-4000-8000-000000000004','admin@tab.invalid'),
('98800000-0000-4000-8000-000000000005','approver@tab.invalid');
insert into profiles(id,full_name,role) values
('98800000-0000-4000-8000-000000000001','Tab Custodian','custodian'),
('98800000-0000-4000-8000-000000000002','Requester','requester'),
('98800000-0000-4000-8000-000000000003','Accounting','accounting'),
('98800000-0000-4000-8000-000000000004','Admin','admin'),
('98800000-0000-4000-8000-000000000005','Approver','approver');

do $$
declare c constant uuid:='98800000-0000-4000-8000-000000000001'; r constant uuid:='98800000-0000-4000-8000-000000000002';
 acc constant uuid:='98800000-0000-4000-8000-000000000003'; apr constant uuid:='98800000-0000-4000-8000-000000000005';
 bot constant uuid:='98800000-0000-4000-8000-0000000000aa';
 f uuid:=gen_random_uuid(); req uuid; v uuid; vs uuid[]:='{}'; ls uuid[]:='{}'; nos text[]:='{}'; ops uuid[]:='{}'; liq uuid; filing date; rev int;
 amt numeric; i int; sid text; gid int; seq int; job jsonb; msg text; title text; tok uuid; cfg int; res jsonb;
 m1 uuid:=gen_random_uuid(); m2 uuid:=gen_random_uuid(); m3 uuid:=gen_random_uuid(); m4 uuid:=gen_random_uuid(); m5 uuid:=gen_random_uuid();
 o1 uuid:=gen_random_uuid(); o2 uuid:=gen_random_uuid(); o3 uuid:=gen_random_uuid(); o4 uuid:=gen_random_uuid(); o5 uuid:=gen_random_uuid();
begin
 insert into funds(id,name,amount,per_txn_limit,approval_threshold,sheet_ledger) values(f,'Tab fund',100000,50000,9000,false);
 insert into fund_custodians(fund_id,custodian_id) values(f,c);
 perform set_config('request.jwt.claim.sub','98800000-0000-4000-8000-000000000004',true);
 perform set_fund_expense_tags(f,array['Meals']);
 -- four finished liquidations: 700, 300, 200 and 100
 foreach amt in array array[700,300,200,100]::numeric[] loop
  perform set_config('request.jwt.claim.sub',r::text,true);
  req:=create_budget_request(f,'Requester',amt,'Supplies');
  perform set_config('request.jwt.claim.sub',c::text,true);
  perform review_budget_request(req,true,null);
  v:=save_workflow_voucher(null,f,req,'Requester',current_date,jsonb_build_array(jsonb_build_object('particulars','Supplies','amount',amt)),'none',null);
  perform release_voucher(v);
  perform set_config('request.jwt.claim.sub',r::text,true);
  liq:=create_liquidation(v);
  select filing_date into filing from liquidations where id=liq;
  perform save_liquidation(liq,'Ops',filing,jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'particulars','Supplies','amount',amt,'no_receipt_reason','No receipt')),null);
  perform submit_liquidation(liq);
  perform set_config('request.jwt.claim.sub',c::text,true);
  select receipt_review_revision into rev from liquidations where id=liq;
  perform save_custodian_receipts(liq,rev,jsonb_build_array(jsonb_build_object('particulars','Supplies','amount',amt,'supplier','Shop','tin','111','tag','Meals','expense_date',filing,'plate','N/A','receipt_number','OR-1','physical_checked',true,'receipt_path','')));
  perform approve_liquidation_without_sheet(liq);
  vs:=vs||v; ls:=ls||liq; nos:=nos||(select pcv_number from vouchers where id=v); ops:=ops||gen_random_uuid();
 end loop;
 perform set_config('request.jwt.claim.sub','',true);
 -- the fund now writes in the Buying workbook: three liquidations are on its tab, the fourth stopped halfway
 -- (a fixture shortcut: a real fund keeps the ledger it started with)
 set local session_replication_role=replica;
 update funds set sheet_ledger=true where id=f;
 set local session_replication_role=origin;
 update sheet_workbooks set enabled=true,custodian_id=c,fund_id=f where id='buying';
 select spreadsheet_id,sheet_id into sid,gid from grokbot_targets() where book='buying';
 for i in 1..4 loop
  insert into grokbot_operations(id,kind,status,spreadsheet_id,sheet_id,callback_hash,liquidation_id,expires_at,payload)
   values(ops[i],'liquidation_approved',case when i=4 then 'blocked' else 'completed' end,sid,gid,repeat('a',64),ls[i],now()+interval '2 hours',
    jsonb_build_object('event','pcf.liquidation.approved','target',jsonb_build_object('spreadsheet_id',sid,'sheet_id',gid,'sheet_title','old')));
 end loop;
 insert into sheet_expenses(book_id,sheet_id,source_row,sheet_name,expense_date,voucher,particulars,amount) values
  ('buying',gid,8,'old',current_date,nos[1],'SUPPLIES',700),('buying',gid,9,'old',current_date,nos[2],'SUPPLIES',300),('buying',gid,10,'old',current_date,nos[3],'SUPPLIES',200);

 -- an unknown tab is never a destination
 begin insert into grokbot_operations(id,kind,spreadsheet_id,sheet_id,callback_hash,payload,expires_at) values(gen_random_uuid(),'integration_test',sid,5,repeat('a',64),'{}',now()); msg:=null;
 exception when foreign_key_violation then msg:='refused'; end;
 assert msg='refused','a tab the app does not know is refused';

 -- 1. Replenishment A refills the first two vouchers. Its job opens a tab; the other vouchers are not named.
 select replenishment_sequence into seq from sheet_workbooks where id='buying';
 insert into replenishments(id,fund_id,request_no,status,total,requested_by) values(m1,f,'RPL-TAB-1','draft',1000,c);
 insert into replenishment_items(replenishment_id,voucher_id,fund_id,amount) values(m1,vs[1],f,700),(m1,vs[2],f,300);
 update vouchers set replenishment_id=m1 where id in (vs[1],vs[2]);
 update replenishments set status='approved',reviewed_by=acc,reviewed_at=now(),approver_id=apr,approver_approved_at='2026-12-31 17:00+00' where id=m1;
 -- First: The app version before tabs asks without the last argument and still gets a job it understands.
 begin
  perform queue_grokbot_replenishment(p_id=>m1,p_operation=>o1,p_hash=>repeat('b',64),p_book=>'buying');
  select payload into job from grokbot_operations where id=o1;
  assert job->'covered_vouchers'=to_jsonb(array[nos[1],nos[2]]) and not (job ?| array['new_tab','adjusts_tab','covered_tabs','replaces_marker']),'the old app gets a marker job: '||job::text;
  raise exception 'undo';
 exception when others then if sqlerrm<>'undo' then raise; end if; end;
 perform queue_grokbot_replenishment(m1,o1,repeat('b',64),'buying',true);
 select payload into job from grokbot_operations where id=o1;
 title:=job->'new_tab'->>'sheet_title';
 assert title=format('PCF REPLENISHMENT #%s - JANUARY 2027',seq+1),'named by number and Manila month, found '||coalesce(title,'null');
 assert (job->'target'->>'sheet_id')::int=gid,'it starts from the tab in use now';
 assert job->'covered_vouchers'=to_jsonb(array[nos[1],nos[2]]),'the refilled vouchers are named';
 assert jsonb_array_length(job->'covered_tabs')=1 and (job->'covered_tabs'->0->>'sheet_id')::int=gid,'their lines are in the tab in use, found '||(job->'covered_tabs')::text;
 assert not job ? 'carried_vouchers','nothing moves';
 assert not job ? 'replaces_marker' and not job ? 'adjusts_tab','and nothing is replaced';

 -- 2. The next replenishment waits for that tab, and a report without the tab is not accepted.
 insert into replenishments(id,fund_id,request_no,status,total,requested_by) values(m2,f,'RPL-TAB-2','draft',200,c);
 insert into replenishment_items(replenishment_id,voucher_id,fund_id,amount) values(m2,vs[3],f,200);
 update vouchers set replenishment_id=m2 where id=vs[3];
 update replenishments set status='approved',reviewed_by=acc,reviewed_at=now(),approver_id=apr,approver_approved_at=now() where id=m2;
 begin perform queue_grokbot_replenishment(m2,o2,repeat('c',64),'buying',true); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg like 'Waiting for the Google Sheet tab of RPL-TAB-1%','one tab at a time: '||coalesce(msg,'(accepted)');
 assert (select replenishment_sequence from sheet_workbooks where id='buying')=seq+1,'the refused job took no number';
 update grokbot_operations set status='running',runner_id=bot where id=o1;
 begin perform record_grokbot_result(o1,bot,'completed','{}'::jsonb,''); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg like '%does not name the new tab%','the tab must be reported: '||coalesce(msg,'(accepted)');
 begin perform record_grokbot_result(o1,bot,'completed',jsonb_build_object('new_tab',jsonb_build_object('sheet_id',gid,'sheet_title',title)),''); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg like '%already used%','and it must be a new one: '||coalesce(msg,'(accepted)');

 -- 3. Completed: the workbook and the job not written yet follow the new tab; written lines stay.
 -- The third liquidation is made to look like one that ran and stopped halfway: it finishes where it started.
 update grokbot_operations set status='failed',report='{"ranges":["B10:O10"]}' where id=ops[3];
 select config_version into cfg from sheet_workbooks where id='buying';
 perform record_grokbot_result(o1,bot,'completed',jsonb_build_object('new_tab',jsonb_build_object('sheet_id',8800001,'sheet_title',title),
  'opening_balance','98800.00','in_amount','1000.00','after_balance','99800.00'),'');
 assert (select active_sheet_id from sheet_workbooks where id='buying')=8800001,'the workbook uses the new tab';
 assert (select sheet_id from grokbot_targets() where book='buying')=8800001,'so does every new job';
 assert (select count(*) from grokbot_targets())=6,'still one current tab per workbook';
 assert grokbot_destination_ok(sid,gid),'the old tab stays known';
 assert (select config_version from sheet_workbooks where id='buying')=cfg+1,'approvals prepared for the old tab are prepared again';
 assert (select status||target_sheet_id||target_name from sheet_rollovers where replenishment_id=m1)='synced8800001'||title,'the rollover names the new tab';
 assert (select array_agg(sheet_id order by array_position(ops,id)) from grokbot_operations where id=any(ops))=array[gid,gid,gid,8800001],'written lines stay, only the unwritten job goes to the new tab';
 assert (select (payload->'target'->>'sheet_id')::int from grokbot_operations where id=ops[4])=8800001,'the stopped job will be written in the new tab';
 assert (select payload->'target'->>'sheet_title' from grokbot_operations where id=ops[4])=title,'under its title';
 assert (select (e->'ledger'->>'ledger_balance')::numeric from sheet_workbooks w,jsonb_array_elements(w.catalog) e where w.id='buying' and (e->>'sheetId')::int=8800001)=99800,'its balance is known before it is read';
 assert (select e->'expenseTags' from sheet_workbooks w,jsonb_array_elements(w.catalog) e where w.id='buying' and (e->>'sheetId')::int=8800001)
      = (select e->'expenseTags' from sheet_workbooks w,jsonb_array_elements(w.catalog) e where w.id='buying' and (e->>'sheetId')::int=gid),'and it has the expense tags';

 update grokbot_operations set status='completed' where id=ops[3];

 -- 4. Reading the new tab keeps the saved lines of the tab before it, and those are not called missing.
 tok:=claim_sheet_refresh('buying');
 begin perform apply_grokbot_book_snapshot('buying','[]'::jsonb,jsonb_build_object('sheetId',gid),tok); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg like '%Invalid snapshot%','a late read of the old tab is refused: '||coalesce(msg,'(accepted)');
 perform apply_grokbot_book_snapshot('buying','[]'::jsonb,
  jsonb_build_object('sheetId',8800001,'title',title,'replenishmentNumber',seq+1,'expenseTags',jsonb_build_array('Meals')),tok);
 assert (select sum(amount) from sheet_expenses where book_id='buying')=1200,'700 + 300 + 200, each once';
 res:=apply_sheet_edits('buying','[]'::jsonb);
 assert not exists(select 1 from sheet_edit_log where book_id='buying' and kind='missing_in_sheet' and voucher in (nos[1],nos[2],nos[3]) and resolved_at is null),'no voucher is called missing: '||res::text;

 -- 5. Accounting sends A back. Its replacement refills only the first voucher and reuses the same tab.
 delete from replenishment_items where replenishment_id=m2; update vouchers set replenishment_id=null where id=vs[3];
 perform set_config('request.jwt.claim.sub',acc::text,true);
 perform review_replenishment(m1,false,'The cash covered only one voucher');
 perform set_config('request.jwt.claim.sub','',true);
 insert into replenishments(id,fund_id,request_no,status,total,requested_by) values(m3,f,'RPL-TAB-3','draft',900,c);
 insert into replenishment_items(replenishment_id,voucher_id,fund_id,amount) values(m3,vs[1],f,700),(m3,vs[3],f,200);
 update vouchers set replenishment_id=m3 where id in (vs[1],vs[3]);
 update replenishments set status='approved',reviewed_by=acc,reviewed_at=now(),approver_id=apr,approver_approved_at=now() where id=m3;
 perform queue_grokbot_replenishment(m3,o3,repeat('d',64),'buying',true);
 select payload into job from grokbot_operations where id=o3;
 assert not job ? 'new_tab' and not job ? 'replaces_marker','no third tab and no green marker';
 assert (job->>'replenishment_number')::int=seq+1 and (job->'target'->>'sheet_id')::int=8800001,'the same number on the same tab';
 assert (job->'adjusts_tab'->>'previous_sheet_id')::int=gid and (job->'adjusts_tab'->>'approved_amount')::numeric=1000,'it names the tab before it and the cash it replaces: '||(job->'adjusts_tab')::text;
 assert (select array_agg((x->>'sheet_id')::int) from jsonb_array_elements(job->'covered_tabs') x) @> array[gid,8800001],'its lines can be in both tabs, found '||(job->'covered_tabs')::text;
 update grokbot_operations set status='running',runner_id=bot where id=o3;
 perform record_grokbot_result(o3,bot,'completed','{}'::jsonb,'');
 assert (select active_sheet_id from sheet_workbooks where id='buying')=8800001,'the tab stays';
 assert (select replenishment_id from grokbot_tabs where spreadsheet_id=sid and sheet_id=8800001)=m3,'it belongs to the replacement now';
 assert (select array_agg(sheet_id order by array_position(ops,id)) from grokbot_operations where id=any(ops))=array[gid,gid,gid,8800001],'the lines stay where they are';
 assert (select sum(amount) from sheet_expenses where book_id='buying')=1200,'nothing is lost or counted twice';

 -- 6. The next one opens the next tab from this one, and a job that never finished keeps its number for its replacement.
 update replenishments set status='rejected' where id=m2;
 insert into replenishments(id,fund_id,request_no,status,total,requested_by) values(m4,f,'RPL-TAB-4','draft',300,c);
 insert into replenishment_items(replenishment_id,voucher_id,fund_id,amount) values(m4,vs[2],f,300);
 update vouchers set replenishment_id=m4 where id=vs[2];
 update replenishments set status='approved',reviewed_by=acc,reviewed_at=now(),approver_id=apr,approver_approved_at=now() where id=m4;
 perform queue_grokbot_replenishment(m4,o4,repeat('e',64),'buying',true);
 select payload into job from grokbot_operations where id=o4;
 assert (job->>'replenishment_number')::int=seq+2 and job->'new_tab'->>'sheet_title' like format('PCF REPLENISHMENT #%s - %%',seq+2),'the numbers continue';
 assert (job->'target'->>'sheet_id')::int=8800001,'copied from the tab before it';
 assert job->'covered_vouchers'=to_jsonb(array[nos[2]]) and (select array_agg((x->>'sheet_id')::int) from jsonb_array_elements(job->'covered_tabs') x) @> array[gid],'it refills a line of an older tab, and names that tab: '||(job->'covered_tabs')::text;
 update grokbot_operations set status='blocked' where id=o4;
 perform set_config('request.jwt.claim.sub',acc::text,true);
 perform review_replenishment(m4,false,'Prepare it again');
 perform set_config('request.jwt.claim.sub','',true);
 insert into replenishments(id,fund_id,request_no,status,total,requested_by) values(m5,f,'RPL-TAB-5','draft',300,c);
 insert into replenishment_items(replenishment_id,voucher_id,fund_id,amount) values(m5,vs[2],f,300);
 update vouchers set replenishment_id=m5 where id=vs[2];
 update replenishments set status='approved',reviewed_by=acc,reviewed_at=now(),approver_id=apr,approver_approved_at=now() where id=m5;
 perform queue_grokbot_replenishment(m5,o5,repeat('f',64),'buying',true);
 select payload into job from grokbot_operations where id=o5;
 assert (job->>'replenishment_number')::int=seq+2 and job ? 'new_tab' and not job ? 'adjusts_tab','the number is used again, and the tab is opened';

 -- 7. The workbook cannot be pointed at another tab by hand.
 begin update sheet_workbooks set active_sheet_id=gid where id='buying'; msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg like '%uses its current Grokbot worksheet%','only the current tab: '||coalesce(msg,'(accepted)');
end $$;
rollback;

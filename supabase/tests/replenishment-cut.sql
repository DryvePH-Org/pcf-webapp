-- Phase 82: the custodian chooses the vouchers of a replenishment, takes vouchers out before approval, a handover may
-- come before the request, and a request sent back after its marker was written keeps that marker number. Fixtures roll back.
begin;
insert into auth.users(id,email) values
('98200000-0000-4000-8000-000000000001','custodian@cut.invalid'),
('98200000-0000-4000-8000-000000000002','requester@cut.invalid'),
('98200000-0000-4000-8000-000000000003','accounting@cut.invalid'),
('98200000-0000-4000-8000-000000000004','admin@cut.invalid'),
('98200000-0000-4000-8000-000000000005','approver@cut.invalid');
insert into profiles(id,full_name,role) values
('98200000-0000-4000-8000-000000000001','Cut Custodian','custodian'),
('98200000-0000-4000-8000-000000000002','Requester','requester'),
('98200000-0000-4000-8000-000000000003','Accounting','accounting'),
('98200000-0000-4000-8000-000000000004','Admin','admin'),
('98200000-0000-4000-8000-000000000005','Approver','approver');

do $$
declare c constant uuid:='98200000-0000-4000-8000-000000000001'; r constant uuid:='98200000-0000-4000-8000-000000000002';
 acc constant uuid:='98200000-0000-4000-8000-000000000003'; adm constant uuid:='98200000-0000-4000-8000-000000000004';
 apr constant uuid:='98200000-0000-4000-8000-000000000005';
 dbf uuid:=gen_random_uuid(); req uuid; v uuid; vs uuid[]:='{}'; liq uuid; filing date; rev int; rep uuid; rep2 uuid; msg text;
 lines jsonb; amt numeric; today date:=(now() at time zone 'Asia/Manila')::date; n int;
 sheet_fund uuid:=gen_random_uuid(); m1 uuid:=gen_random_uuid(); m2 uuid:=gen_random_uuid(); m3 uuid:=gen_random_uuid();
 op1 uuid:=gen_random_uuid(); op2 uuid:=gen_random_uuid(); op3 uuid:=gen_random_uuid(); seq int; job jsonb; redo jsonb;
begin
 insert into funds(id,name,amount,per_txn_limit,approval_threshold,sheet_ledger) values(dbf,'Cut fund',100000,50000,9000,false);
 insert into fund_custodians(fund_id,custodian_id) values(dbf,c);
 perform set_config('request.jwt.claim.sub',adm::text,true);
 perform set_fund_expense_tags(dbf,array['Meals']);

 -- three finished, settled liquidations: 700, 300 and 200
 foreach amt in array array[700,300,200]::numeric[] loop
  perform set_config('request.jwt.claim.sub',r::text,true);
  req:=create_budget_request(dbf,'Requester',amt,'Supplies');
  perform set_config('request.jwt.claim.sub',c::text,true);
  perform review_budget_request(req,true,null);
  v:=save_workflow_voucher(null,dbf,req,'Requester',current_date,jsonb_build_array(jsonb_build_object('particulars','Supplies','amount',amt)),'none',null);
  perform release_voucher(v);
  perform set_config('request.jwt.claim.sub',r::text,true);
  liq:=create_liquidation(v);
  select filing_date into filing from liquidations where id=liq;
  perform save_liquidation(liq,'Ops',filing,jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'particulars','Supplies','amount',amt,'no_receipt_reason','No receipt')),null);
  perform submit_liquidation(liq);
  perform set_config('request.jwt.claim.sub',c::text,true);
  select receipt_review_revision into rev from liquidations where id=liq;
  lines:=jsonb_build_array(jsonb_build_object('particulars','Supplies','amount',amt,'supplier','Shop','tin','111','tag','Meals','expense_date',filing,'plate','N/A','receipt_number','OR-1','physical_checked',true,'receipt_path',''));
  perform save_custodian_receipts(liq,rev,lines);
  perform approve_liquidation_without_sheet(liq);
  vs:=vs||v;
 end loop;

 -- 1. The custodian sees the ready vouchers and chooses where the request ends.
 perform set_config('request.jwt.claim.sub',c::text,true);
 assert (select count(*) from replenishment_candidates(dbf))=3,'three vouchers are ready';
 rep:=create_replenishment(dbf,array[vs[1],vs[2]]);
 assert (select total from replenishments where id=rep)=1000,'the request holds only the chosen vouchers';
 assert (select replenishment_id from vouchers where id=vs[3]) is null,'the unchosen voucher waits for the next one';
 assert (select count(*) from replenishment_candidates(dbf))=1,'only the unchosen voucher is still ready';
 begin perform create_replenishment(dbf,array[vs[1]]); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg like 'Not ready for this replenishment:%','a voucher already in a request is refused: '||coalesce(msg,'(accepted)');
 begin perform create_replenishment(dbf,'{}'::uuid[]); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg like '%at least one voucher%','an empty choice is refused';

 -- 2. Vouchers come out of a submitted request, which goes back to draft.
 perform submit_replenishment(rep);
 perform set_config('request.jwt.claim.sub',r::text,true);
 begin perform remove_replenishment_vouchers(rep,array[vs[2]]); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg is not null,'a requester cannot change a replenishment';
 perform set_config('request.jwt.claim.sub',c::text,true);
 assert remove_replenishment_vouchers(rep,array[vs[2]])=700,'the total follows the vouchers left';
 assert (select status::text from replenishments where id=rep)='draft','a submitted request goes back to draft';
 assert (select replenishment_id from vouchers where id=vs[2]) is null,'the voucher taken out is free again';
 assert not exists(select 1 from replenishment_items where replenishment_id=rep and voucher_id=vs[2]),'its line is gone';
 assert exists(select 1 from audit_log where entity_type='replenishment_items' and action='delete'),'the removal is in the audit log';
 begin perform remove_replenishment_vouchers(rep,array[vs[1]]); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg like '%Keep at least one voucher%','the last voucher cannot be taken out: '||coalesce(msg,'(accepted)');
 begin perform remove_replenishment_vouchers(rep,array[vs[3]]); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg like '%not in this replenishment%','a voucher of another request cannot be taken out';

 -- 3. Approved: no more changes; the cash may have come before the request (with a note).
 perform submit_replenishment(rep);
 perform set_config('request.jwt.claim.sub',acc::text,true);
 perform review_replenishment(rep,true,null);
 perform set_config('request.jwt.claim.sub',adm::text,true);
 perform approve_replenishment(rep,true,null);
 perform set_config('request.jwt.claim.sub',c::text,true);
 begin perform remove_replenishment_vouchers(rep,array[vs[1]]); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg like 'Only a draft or submitted replenishment can be changed%','an approved request is not changed: '||coalesce(msg,'(accepted)');
 perform set_config('request.jwt.claim.sub',acc::text,true);
 begin perform close_replenishment_with_handover(rep,today-5,700,null); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg like '%before this replenishment was prepared%','an earlier day needs a note: '||coalesce(msg,'(accepted)');
 begin perform close_replenishment_with_handover(rep,today-100,700,'early'); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg like '%more than 90 days%','not months earlier: '||coalesce(msg,'(accepted)');
 perform close_replenishment_with_handover(rep,today-5,700,'Accounting released the cash before the request was made');
 assert (select status::text||handed_over_on::text from replenishments where id=rep)='closed'||(today-5)::text,'closed on the real day';

 -- 4. A request sent back after its marker was written keeps the marker number for its replacement.
 insert into funds(id,name,amount,per_txn_limit,approval_threshold,sheet_ledger) values(sheet_fund,'Cut sheet fund',40000,50000,9000,true);
 update sheet_workbooks set enabled=true,custodian_id=c,fund_id=sheet_fund where id='buying';
 select replenishment_sequence into seq from sheet_workbooks where id='buying';
 insert into replenishments(id,fund_id,request_no,status,total,requested_by) values(m1,sheet_fund,'RPL-CUT-1','draft',1000,c);
 insert into replenishment_items(replenishment_id,voucher_id,fund_id,amount) values(m1,vs[2],sheet_fund,300),(m1,vs[3],sheet_fund,200);
 update vouchers set replenishment_id=m1 where id in (vs[2],vs[3]);
 update replenishments set status='approved',reviewed_by=acc,reviewed_at=now(),approver_id=apr,approver_approved_at=now() where id=m1;
 perform queue_grokbot_replenishment(m1,op1,repeat('a',64),'buying');
 select payload into job from grokbot_operations where id=op1;
 assert (job->>'replenishment_number')::int=seq+1,'a new marker takes the next number';
 assert job->'covered_vouchers'=(select jsonb_agg(pcv_number order by pcv_number) from vouchers where id in (vs[2],vs[3])),'the job names the vouchers it covers';
 assert not job ? 'replaces_marker','a new marker replaces nothing';
 assert (select marker_number from replenishments where id=m1)=seq+1,'the request keeps its marker number';

 -- while Grokbot is writing it, it cannot be sent back
 perform set_config('request.jwt.claim.sub',acc::text,true);
 begin perform review_replenishment(m1,false,'Wrong vouchers'); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg like '%writing this replenishment%','not sent back while the marker is being written: '||coalesce(msg,'(accepted)');
 update grokbot_operations set status='completed' where id=op1;
 perform review_replenishment(m1,false,'The cash covered only one voucher');
 select marker_redo into redo from sheet_workbooks where id='buying';
 assert (redo->>'replenishment_number')::int=seq+1 and (redo->>'written')::boolean and (redo->>'approved_amount')::numeric=1000,'the marker waits for its replacement';
 assert (select count(*) from vouchers where replenishment_id=m1)=0,'its vouchers are free again';
 begin update grokbot_operations set status='queued' where id=op1; msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg like '%was sent back%','the old marker job is never sent again';

 -- the replacement takes the same number and moves the marker
 insert into replenishments(id,fund_id,request_no,status,total,requested_by) values(m2,sheet_fund,'RPL-CUT-2','draft',300,c);
 insert into replenishment_items(replenishment_id,voucher_id,fund_id,amount) values(m2,vs[2],sheet_fund,300);
 update vouchers set replenishment_id=m2 where id=vs[2];
 update replenishments set status='approved',reviewed_by=acc,reviewed_at=now(),approver_id=apr,approver_approved_at=now() where id=m2;
 perform queue_grokbot_replenishment(m2,op2,repeat('b',64),'buying');
 select payload into job from grokbot_operations where id=op2;
 assert (job->>'replenishment_number')::int=seq+1 and (job->>'expected_previous_replenishment_number')::int=seq,'the replacement keeps the number';
 assert (job->'replaces_marker'->>'replenishment_number')::int=seq+1 and (job->'replaces_marker'->>'approved_amount')::numeric=1000,'and moves the old marker';
 assert (select replenishment_sequence from sheet_workbooks where id='buying')=seq+1,'the counter did not move';
 assert (select marker_redo from sheet_workbooks where id='buying') is null,'nothing is waiting any more';

 -- the next one continues the sequence again
 update grokbot_operations set status='completed' where id=op2;
 insert into replenishments(id,fund_id,request_no,status,total,requested_by) values(m3,sheet_fund,'RPL-CUT-3','draft',200,c);
 insert into replenishment_items(replenishment_id,voucher_id,fund_id,amount) values(m3,vs[3],sheet_fund,200);
 update replenishments set status='approved',reviewed_by=acc,reviewed_at=now(),approver_id=apr,approver_approved_at=now() where id=m3;
 perform queue_grokbot_replenishment(m3,op3,repeat('c',64),'buying');
 select payload into job from grokbot_operations where id=op3;
 assert (job->>'replenishment_number')::int=seq+2 and not job ? 'replaces_marker','then the numbers continue';
end $$;
rollback;

-- Phase 84: a prepared replenishment goes straight to Accounting, and late vouchers join the request Accounting has not
-- reviewed yet instead of making a second one. Fixtures roll back.
begin;
insert into auth.users(id,email) values
('98400000-0000-4000-8000-000000000001','custodian@join.invalid'),
('98400000-0000-4000-8000-000000000002','requester@join.invalid'),
('98400000-0000-4000-8000-000000000003','accounting@join.invalid'),
('98400000-0000-4000-8000-000000000004','admin@join.invalid'),
('98400000-0000-4000-8000-000000000005','approver@join.invalid');
insert into profiles(id,full_name,role) values
('98400000-0000-4000-8000-000000000001','Cut Custodian','custodian'),
('98400000-0000-4000-8000-000000000002','Requester','requester'),
('98400000-0000-4000-8000-000000000003','Accounting','accounting'),
('98400000-0000-4000-8000-000000000004','Admin','admin'),
('98400000-0000-4000-8000-000000000005','Approver','approver');

do $$
declare c constant uuid:='98400000-0000-4000-8000-000000000001'; r constant uuid:='98400000-0000-4000-8000-000000000002';
 acc constant uuid:='98400000-0000-4000-8000-000000000003'; adm constant uuid:='98400000-0000-4000-8000-000000000004';
 apr constant uuid:='98400000-0000-4000-8000-000000000005';
 dbf uuid:=gen_random_uuid(); req uuid; v uuid; vs uuid[]:='{}'; liq uuid; filing date; rev int; rep uuid; rep2 uuid; msg text;
 lines jsonb; amt numeric; today date:=(now() at time zone 'Asia/Manila')::date; n int;
 sheet_fund uuid:=gen_random_uuid(); m1 uuid:=gen_random_uuid(); m2 uuid:=gen_random_uuid(); m3 uuid:=gen_random_uuid();
 op1 uuid:=gen_random_uuid(); op2 uuid:=gen_random_uuid(); op3 uuid:=gen_random_uuid(); seq int; job jsonb; redo jsonb;
begin
 insert into funds(id,name,amount,per_txn_limit,approval_threshold,sheet_ledger) values(dbf,'Join fund',100000,50000,9000,false);
 insert into fund_custodians(fund_id,custodian_id) values(dbf,c);
 perform set_config('request.jwt.claim.sub',adm::text,true);
 perform set_fund_expense_tags(dbf,array['Meals']);

 -- four finished, settled liquidations: 700, 300, 200 and 100
 foreach amt in array array[700,300,200,100]::numeric[] loop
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

 -- 1. Prepared means sent to Accounting.
 perform set_config('request.jwt.claim.sub',c::text,true);
 rep:=create_replenishment(dbf,array[vs[1]]);
 assert (select status::text from replenishments where id=rep)='submitted','no draft: Accounting sees it at once';
 perform submit_replenishment(rep);
 assert (select status::text from replenishments where id=rep)='submitted','submitting again changes nothing';

 -- 2. A late voucher joins the request Accounting has not reviewed yet.
 rep2:=create_replenishment(dbf,array[vs[2],vs[3]]);
 assert rep2=rep,'the late vouchers join the open request';
 assert (select count(*) from replenishments where fund_id=dbf)=1,'no second request';
 assert (select total from replenishments where id=rep)=1200,'the total takes the late vouchers';
 assert (select count(*) from replenishment_items where replenishment_id=rep)=3,'three lines';
 assert (select replenishment_id from vouchers where id=vs[3])=rep,'the voucher points to the request';
 perform set_config('request.jwt.claim.sub',r::text,true);
 begin perform create_replenishment(dbf,array[vs[4]]); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg is not null,'a requester cannot prepare a replenishment';

 -- 3. Once Accounting has reviewed it, the next voucher makes a new request.
 perform set_config('request.jwt.claim.sub',acc::text,true);
 perform review_replenishment(rep,true,null);
 perform set_config('request.jwt.claim.sub',c::text,true);
 rep2:=create_replenishment(dbf,array[vs[4]]);
 assert rep2<>rep,'a reviewed request takes no more vouchers';
 assert (select status::text||total::text from replenishments where id=rep2)='submitted100.00','the new request is with Accounting';
 assert (select total from replenishments where id=rep)=1200,'the reviewed request is unchanged';
end $$;
rollback;

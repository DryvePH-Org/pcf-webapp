-- Phase 78: an administrator corrects the amount of a request after its cash was released. Fixtures roll back.
begin;
insert into auth.users(id,email) values
('98400000-0000-4000-8000-000000000001','custodian@ca.invalid'),
('98400000-0000-4000-8000-000000000002','admin@ca.invalid'),
('98400000-0000-4000-8000-000000000003','requester@ca.invalid');
insert into profiles(id,full_name,role) values
('98400000-0000-4000-8000-000000000001','Custodian','custodian'),
('98400000-0000-4000-8000-000000000002','Administrator','admin'),
('98400000-0000-4000-8000-000000000003','Requester','requester');

do $$
declare c constant uuid:='98400000-0000-4000-8000-000000000001'; adm constant uuid:='98400000-0000-4000-8000-000000000002';
 r constant uuid:='98400000-0000-4000-8000-000000000003';
 dbf uuid:=gen_random_uuid(); req uuid; v uuid; liq uuid; filing date; rev int; res jsonb; refused boolean;
begin
 insert into funds(id,name,amount,per_txn_limit,approval_threshold,sheet_ledger,custodian_self_approval) values(dbf,'Correction fund',100000,50000,3000,false,true);
 insert into fund_custodians(fund_id,custodian_id) values(dbf,c);
 perform set_config('request.jwt.claim.sub',r::text,true);
 req:=create_budget_request(dbf,'Requester',384,'Fuel');
 perform set_config('request.jwt.claim.sub',c::text,true);
 perform review_budget_request(req,true,null);
 v:=save_workflow_voucher(null,dbf,req,'Requester',current_date,'[{"particulars":"Fuel","amount":384}]','none',null);
 perform release_voucher(v);
 perform set_config('request.jwt.claim.sub',r::text,true);
 liq:=create_liquidation(v);
 select filing_date into filing from liquidations where id=liq;
 perform save_liquidation(liq,'Ops',filing,jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'particulars','Fuel','amount',348,'no_receipt_reason','No receipt')),null);

 -- a signed-in user still cannot change a liquidated voucher's amount
 perform set_config('request.jwt.claim.sub',c::text,true);
 refused:=false; begin update vouchers set amount=348 where id=v; exception when others then refused:=true; end;
 assert refused or (select amount from vouchers where id=v)=384,'the voucher guard still holds outside the correction';
 perform set_config('request.jwt.claim.sub','',true);

 -- only an administrator, with a reason and a real amount
 refused:=false; begin perform admin_correct_request_amount(c,req,348,'Typed 384 instead of 348'); exception when others then refused:=true; end;
 assert refused,'a custodian cannot do it';
 refused:=false; begin perform admin_correct_request_amount(adm,req,348,'no'); exception when others then refused:=true; end;
 assert refused,'a reason is required';
 refused:=false; begin perform admin_correct_request_amount(adm,req,0,'Typed 384 instead of 348'); exception when others then refused:=true; end;
 assert refused,'the amount must be above zero';

 res:=admin_preview_request_amount(adm,req);
 assert (res->>'released')::boolean and res->>'liquidation_status'='draft' and jsonb_array_length(res->'blockers')=0,'the preview sees the released voucher and draft liquidation: '||res::text;

 -- the four figures change together and the old amount is kept
 res:=admin_correct_request_amount(adm,req,348,'Typed 384 instead of 348');
 assert (res->>'before')::numeric=384 and (res->>'after')::numeric=348,'it reports the change: '||res::text;
 assert (select amount=348 and original_amount=384 and edited_by=adm and edit_note='Typed 384 instead of 348' from budget_requests where id=req),'the request has the new amount and keeps the old';
 assert (select amount from vouchers where id=v)=348,'the voucher follows';
 assert (select bool_and(amount=348) from voucher_items where voucher_id=v),'its line follows';
 assert (select amount_received from liquidations where id=liq)=348,'the liquidation amount received follows';
 assert exists(select 1 from admin_corrections where target_id=req and action='request_amount_corrected' and actor_id=adm and (details->>'amount_before')::numeric=384),'it is logged';
 refused:=false; begin perform admin_correct_request_amount(adm,req,348,'Same amount again'); exception when others then refused:=true; end;
 assert refused,'the same amount again is refused';

 -- the requester submits, the liquidation is approved: now it must be sent back first
 perform set_config('request.jwt.claim.sub',r::text,true);
 perform submit_liquidation(liq);
 perform set_config('request.jwt.claim.sub',c::text,true);
 select receipt_review_revision into rev from liquidations where id=liq;
 perform save_custodian_receipts(liq,rev,jsonb_build_array(
   jsonb_build_object('particulars','Fuel','amount',348,'supplier','Station','tin','111','tag','NCE - FUEL','expense_date',filing,'plate','N/A','receipt_number','OR-1','physical_checked',true,'receipt_path','')));
 perform approve_liquidation_without_sheet(liq);
 perform set_config('request.jwt.claim.sub','',true);
 refused:=false; begin perform admin_correct_request_amount(adm,req,350,'Another correction'); exception when others then refused:=true; end;
 assert refused,'an approved liquidation blocks it';
 assert jsonb_array_length(admin_preview_request_amount(adm,req)->'blockers')=1,'and the preview says so';
 raise notice 'admin-correct-request-amount: all checks passed';
end $$;
rollback;

-- Phase 86: a release or a reimbursement bigger than the fund's cash waits for an administrator,
-- then takes the fund below zero. All fixtures roll back.
begin;
insert into auth.users(id,email) values
('98600000-0000-4000-8000-000000000001','custodian@bz.invalid'),
('98600000-0000-4000-8000-000000000002','requester@bz.invalid'),
('98600000-0000-4000-8000-000000000003','admin@bz.invalid'),
('98600000-0000-4000-8000-000000000004','second@bz.invalid');
insert into profiles(id,full_name,role) values
('98600000-0000-4000-8000-000000000001','Custodian','custodian'),
('98600000-0000-4000-8000-000000000002','Requester','requester'),
('98600000-0000-4000-8000-000000000003','Admin','admin'),
('98600000-0000-4000-8000-000000000004','Second Requester','requester');

do $$
declare c constant uuid:='98600000-0000-4000-8000-000000000001'; r constant uuid:='98600000-0000-4000-8000-000000000002';
 adm constant uuid:='98600000-0000-4000-8000-000000000003'; r2 constant uuid:='98600000-0000-4000-8000-000000000004';
 f uuid:=gen_random_uuid(); req uuid; v1 uuid; v2 uuid; v3 uuid; liq uuid; ask record; refused boolean; hint text; msg text; cash numeric;
begin
 insert into funds(id,name,amount,per_txn_limit,approval_threshold) values(f,'Small fund',5000,50000,30000);
 insert into fund_custodians(fund_id,custodian_id) values(f,c);

 -- 4,000 of 5,000 goes out as usual.
 perform set_config('request.jwt.claim.sub',r::text,true);
 req:=create_budget_request(f,'Requester',4000,'Supplies');
 perform set_config('request.jwt.claim.sub',c::text,true);
 perform review_budget_request(req,true,null);
 v1:=save_workflow_voucher(null,f,req,'Requester',current_date,'[{"particulars":"Supplies","amount":4000}]','none',null);
 perform release_voucher(v1);

 -- A 3,000 request is still accepted and approved: only the cash check stops it, with a hint for the app.
 perform set_config('request.jwt.claim.sub',r::text,true);
 req:=create_budget_request(f,'Requester',3000,'More supplies');
 perform set_config('request.jwt.claim.sub',c::text,true);
 perform review_budget_request(req,true,null);
 v2:=save_workflow_voucher(null,f,req,'Requester',current_date,'[{"particulars":"More","amount":3000}]','none',null);
 hint:=null;
 begin perform release_voucher(v2); exception when others then get stacked diagnostics hint=pg_exception_hint, msg=message_text; end;
 assert hint='overdraw_needed','a short release asks for an administrator';
 assert msg like 'Not enough cash in this fund: ₱1,000.00 on hand, ₱3,000.00 needed%','the message says how short it is';

 -- The custodian asks; asking again does not ask twice.
 select * into ask from request_fund_overdraw('release',v2);
 assert ask.status='pending' and ask.is_new,'the ask waits for an administrator';
 assert (select is_new from request_fund_overdraw('release',v2))=false,'asking twice is the same ask';
 assert (select count(*) from overdraw_approvals where voucher_id=v2)=1,'one ask per voucher';
 refused:=false; begin perform release_voucher(v2); exception when others then refused:=true; end;
 assert refused,'still no release while it waits';

 -- Only an administrator decides, and a decline needs a reason.
 refused:=false; begin perform decide_fund_overdraw(ask.id,true,null); exception when others then refused:=true; end;
 assert refused,'a custodian cannot approve it';
 perform set_config('request.jwt.claim.sub',adm::text,true);
 refused:=false; begin perform decide_fund_overdraw(ask.id,false,' '); exception when others then refused:=true; end;
 assert refused,'a decline needs a reason';
 perform decide_fund_overdraw(ask.id,true,null);
 refused:=false; begin perform decide_fund_overdraw(ask.id,false,'Changed my mind'); exception when others then refused:=true; end;
 assert refused,'it is decided once';

 -- Approved: the custodian releases it and the fund goes below zero; the approval is used up.
 perform set_config('request.jwt.claim.sub',c::text,true);
 perform release_voucher(v2);
 select expected_cash into cash from fund_balance_v where fund_id=f;
 assert cash=-2000,'the fund is 2,000 below zero';
 assert (select status='used' and used_at is not null and decided_by=adm from overdraw_approvals where id=ask.id),'the approval is used';

 -- An administrator's own release needs no separate ask, and is still recorded.
 perform set_config('request.jwt.claim.sub',r2::text,true);
 req:=create_budget_request(f,'Second Requester',500,'Small thing');
 perform set_config('request.jwt.claim.sub',adm::text,true);
 perform review_budget_request(req,true,null);
 v3:=save_workflow_voucher(null,f,req,'Second Requester',current_date,'[{"particulars":"Small","amount":500}]','none',null);
 perform release_voucher(v3);
 assert (select status='used' and requested_by=adm and cash_on_hand=-2000 from overdraw_approvals where voucher_id=v3),'the administrator''s release is recorded';

 -- A reimbursement bigger than the cash waits the same way.
 perform set_config('request.jwt.claim.sub',r::text,true);
 liq:=create_liquidation(v1);
 update liquidations set status='approved',total_spent=5000,reviewed_by=c,reviewer_name='Custodian',reviewed_at=now() where id=liq;
 perform set_config('request.jwt.claim.sub',c::text,true);
 hint:=null;
 begin perform record_liquidation_settlement(liq,1000,null); exception when others then get stacked diagnostics hint=pg_exception_hint; end;
 assert hint='overdraw_needed','a short reimbursement asks for an administrator';
 select * into ask from request_fund_overdraw('reimbursement',liq);
 assert ask.is_new and (select amount=1000 and fund_id=f from overdraw_approvals where id=ask.id),'the ask is for the 1,000 due';
 perform set_config('request.jwt.claim.sub',adm::text,true);
 perform decide_fund_overdraw(ask.id,false,'Wait for the replenishment');
 perform set_config('request.jwt.claim.sub',c::text,true);
 refused:=false; begin perform record_liquidation_settlement(liq,1000,null); exception when others then refused:=true; end;
 assert refused,'a declined ask pays nothing';
 select * into ask from request_fund_overdraw('reimbursement',liq);
 assert ask.is_new,'the custodian may ask again';
 perform set_config('request.jwt.claim.sub',adm::text,true);
 perform decide_fund_overdraw(ask.id,true,null);
 perform set_config('request.jwt.claim.sub',c::text,true);
 perform record_liquidation_settlement(liq,1000,null);
 select expected_cash into cash from fund_balance_v where fund_id=f;
 assert cash=-3500,'the reimbursement takes it further below zero';

 -- No ask when the cash is there.
 refused:=false; begin perform request_fund_overdraw('release',v1); exception when others then refused:=true; end;
 assert refused,'a released voucher has nothing to ask';
 raise notice 'fund-below-zero: all checks passed';
end $$;
rollback;

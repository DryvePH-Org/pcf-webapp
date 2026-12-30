-- Phase 89: a custodian who is also the approver of a fund they hold. Fixtures roll back.
begin;
insert into auth.users(id,email) values
('89000000-0000-4000-8000-000000000001','custodian@ca.invalid'),
('89000000-0000-4000-8000-000000000002','second@ca.invalid'),
('89000000-0000-4000-8000-000000000003','requester@ca.invalid'),
('89000000-0000-4000-8000-000000000004','accounting@ca.invalid'),
('89000000-0000-4000-8000-000000000005','approver@ca.invalid'),
('89000000-0000-4000-8000-000000000006','admin@ca.invalid');
insert into profiles(id,full_name,role) values
('89000000-0000-4000-8000-000000000001','Managing Custodian','custodian'),
('89000000-0000-4000-8000-000000000002','Second Custodian','custodian'),
('89000000-0000-4000-8000-000000000003','Requester','requester'),
('89000000-0000-4000-8000-000000000004','Accounting','accounting'),
('89000000-0000-4000-8000-000000000005','Approver','approver'),
('89000000-0000-4000-8000-000000000006','Admin','admin');

create function pg_temp.act(p uuid) returns void language sql as $$ select set_config('request.jwt.claim.sub',p::text,true) $$;
-- The message a statement is refused with, or null when it goes through.
create function pg_temp.refusal(p_sql text) returns text language plpgsql as $$
begin execute p_sql; return null; exception when others then return sqlerrm; end $$;
-- A liquidation, from the filing to the custodian's approval.
create function pg_temp.liquidate(p_voucher uuid, p_owner uuid, p_reviewer uuid, p_spent numeric) returns uuid language plpgsql as $$
declare liq uuid; filing date; rev int;
begin
 perform pg_temp.act(p_owner);
 liq:=create_liquidation(p_voucher);
 select filing_date into filing from liquidations where id=liq;
 perform save_liquidation(liq,'Ops',filing,jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'particulars','Parts','amount',p_spent,'no_receipt_reason','No receipt')),null);
 perform submit_liquidation(liq);
 perform pg_temp.act(p_reviewer);
 select receipt_review_revision into rev from liquidations where id=liq;
 perform save_custodian_receipts(liq,rev,jsonb_build_array(jsonb_build_object('particulars','Parts','amount',p_spent,'supplier','Shop','tin','111','tag','Parts','expense_date',filing,'plate','N/A','receipt_number','OR-1','physical_checked',true,'receipt_path','')));
 perform approve_liquidation_without_sheet(liq);
 return liq;
end $$;

do $$
declare c constant uuid:='89000000-0000-4000-8000-000000000001'; c2 constant uuid:='89000000-0000-4000-8000-000000000002';
 r constant uuid:='89000000-0000-4000-8000-000000000003'; acc constant uuid:='89000000-0000-4000-8000-000000000004';
 apr constant uuid:='89000000-0000-4000-8000-000000000005'; adm constant uuid:='89000000-0000-4000-8000-000000000006';
 parts uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); req uuid; waiting uuid; v uuid; liq uuid; rep uuid; msg text;
begin
 insert into funds(id,name,amount,per_txn_limit,approval_threshold,sheet_ledger) values(parts,'Parts fund',100000,5000,5000,false),(other,'Other fund',100000,5000,5000,false);
 insert into fund_custodians(fund_id,custodian_id) values(parts,c),(parts,c2),(other,c);
 insert into fund_expense_tags(fund_id,tag,position) values(parts,'Parts',1),(other,'Parts',1);

 -- Before: a large request stops at an approver, and the custodian cannot take that step.
 perform pg_temp.act(r);
 waiting:=create_budget_request(parts,'Requester',6000,'Asked before');
 perform pg_temp.act(c);
 perform review_budget_request(waiting,true,null);
 assert (select status from budget_requests where id=waiting)='awaiting_approver','a large request waits for the approver';
 msg:=pg_temp.refusal(format('select approve_request_as_approver(%L,true,null)',waiting));
 assert msg like '%not an approver of this fund%','a custodian without the setting is refused: '||coalesce(msg,'(accepted)');
 msg:=pg_temp.refusal(format('select set_custodian_approver(%L,%L,true)',parts,c));
 assert msg is not null,'a custodian cannot give it to themself';

 -- Only an administrator, only for a custodian who holds the fund, never for Accounting.
 perform pg_temp.act(acc);
 assert pg_temp.refusal(format('select set_custodian_approver(%L,%L,true)',parts,c)) is not null,'Accounting cannot give it';
 perform pg_temp.act(adm);
 msg:=pg_temp.refusal(format('select set_custodian_approver(%L,%L,true)',other,c2));
 assert msg like '%not a custodian of this fund%','only for someone who holds the fund: '||coalesce(msg,'(accepted)');
 update profiles set also_custodian=true where id=acc;
 insert into fund_custodians(fund_id,custodian_id) values(other,acc);
 msg:=pg_temp.refusal(format('select set_custodian_approver(%L,%L,true)',other,acc));
 assert msg like '%Accounting%','never for a person in Accounting: '||coalesce(msg,'(accepted)');
 delete from fund_custodians where custodian_id=acc;
 update profiles set also_custodian=false where id=acc;
 perform set_custodian_approver(parts,c,true);
 perform set_custodian_approver(parts,c,true);
 assert (select count(*) from audit_log where entity_id=parts and new_data->>'custodian_approver'='Managing Custodian')=1,'turning it on is audited once';

 -- It holds for this person in this fund.
 assert custodian_approves_fund(parts,c) and not custodian_approves_fund(parts,c2) and not custodian_approves_fund(other,c),'one person, one fund';
 perform pg_temp.act(apr);
 assert not approver_acts_in(parts) and approver_acts_in(other),'the fund now has its approver; other funds are unchanged';
 perform pg_temp.act(r);
 assert (select approver_names from list_fund_review_routes() where fund_id=parts)=array['Managing Custodian'],'the request form names them';

 -- The request that was already waiting, though they reviewed it as the custodian.
 perform pg_temp.act(c);
 perform approve_request_as_approver(waiting,true,null);
 assert (select status='approved' and approver_id=c from budget_requests where id=waiting),'the waiting request is approved';

 -- A new large request takes one approval.
 perform pg_temp.act(r);
 perform cancel_budget_request(waiting);
 req:=create_budget_request(parts,'Requester',7000,'Engine parts');
 perform pg_temp.act(c);
 v:=approve_and_release_request(req,null);
 assert v is not null and (select released_at is not null from vouchers where id=v),'one approval releases a large request';
 -- It is spent above what was given: the reimbursement needs the approver, who is this custodian.
 liq:=pg_temp.liquidate(v,r,c,7500);
 assert pg_temp.refusal(format('select record_liquidation_settlement(%L,500,null)',liq)) like '%approver approval%','the approver step is still a step';
 perform approve_liquidation_reimbursement(liq);
 perform record_liquidation_settlement(liq,500,null);

 -- Their own large request, from asking to the extra reimbursement.
 req:=create_budget_request(parts,'Managing Custodian',8000,'Own parts');
 v:=approve_and_release_request(req,null);
 liq:=pg_temp.liquidate(v,c,c,8200);
 perform approve_liquidation_reimbursement(liq);
 perform record_liquidation_settlement(liq,200,null);
 assert exists(select 1 from audit_log where action='self_approval' and entity_id=req and new_data->>'step'='request_review'),'own request audited';
 assert exists(select 1 from audit_log where action='self_approval' and entity_id=liq and new_data->>'step'='reimbursement_approved'),'own reimbursement audited';

 -- A large voucher they prepared without a request (the limit was higher when it was made).
 update funds set per_txn_limit=50000 where id=parts;
 v:=save_workflow_voucher(null,parts,null,'Supplier',current_date,'[{"particulars":"Tires","amount":9000}]','none',null);
 update funds set per_txn_limit=5000 where id=parts;
 perform submit_voucher(v);
 perform approve_voucher(v);
 assert (select status='approved' and approved_by=c from vouchers where id=v),'they approve a voucher they prepared';
 assert exists(select 1 from audit_log where action='self_approval' and entity_id=v and new_data->>'step'='voucher_approved'),'own voucher audited';
 perform release_voucher(v);

 -- The other custodian's own request goes to them, not back to its owner.
 perform pg_temp.act(c2);
 req:=create_budget_request(parts,'Second Custodian',500,'Second custodian asks');
 assert pg_temp.refusal(format('select review_budget_request(%L,true,null)',req)) is not null,'the second custodian cannot approve their own';
 perform pg_temp.act(c);
 perform review_budget_request(req,true,null);
 assert (select status from budget_requests where id=req)='approved','the fund''s approver approves it';

 -- The replenishment: Accounting first, then the custodian who prepared it, then Accounting hands over the cash.
 rep:=create_replenishment(parts);
 assert (select status from replenishments where id=rep)='submitted','it goes to Accounting';
 msg:=pg_temp.refusal(format('select approve_replenishment(%L,true,null)',rep));
 assert msg like '%Accounting must review%','not before Accounting: '||coalesce(msg,'(accepted)');
 assert pg_temp.refusal(format('select review_replenishment(%L,true,null)',rep)) is not null,'they cannot do the Accounting review';
 perform pg_temp.act(acc);
 perform review_replenishment(rep,true,null);
 perform pg_temp.act(c2);
 assert pg_temp.refusal(format('select approve_replenishment(%L,true,null)',rep)) like '%not an approver of this fund%','another custodian of the fund cannot approve it';
 -- from Telegram, with the same rules
 perform telegram_decide_replenishment(c,rep,true,null);
 assert (select status='approved' and approver_id=c from replenishments where id=rep),'the custodian approves the replenishment they prepared';
 assert exists(select 1 from audit_log where action='self_approval' and entity_id=rep and new_data->>'step'='replenishment_approved'),'own replenishment audited';
 perform pg_temp.act(c);
 assert pg_temp.refusal(format('select close_replenishment(%L)',rep)) is not null,'they cannot record the cash handover';
 perform pg_temp.act(acc);
 perform close_replenishment(rep);
 assert (select status from replenishments where id=rep)='closed','Accounting records the handover';

 -- The other fund keeps the old rules for the same person.
 perform pg_temp.act(r);
 req:=create_budget_request(other,'Requester',6000,'Other fund');
 perform pg_temp.act(c);
 perform review_budget_request(req,true,null);
 assert (select status from budget_requests where id=req)='awaiting_approver','a large request of the other fund still waits';
 assert pg_temp.refusal(format('select approve_request_as_approver(%L,true,null)',req)) like '%not an approver of this fund%','and is not theirs';

 -- It ends when it is turned off, when they are taken off the fund and when their role changes.
 perform pg_temp.act(adm);
 perform set_custodian_approver(parts,c,false);
 assert not custodian_approves_fund(parts,c) and not self_approval_allowed(parts,c),'turned off';
 perform set_custodian_approver(parts,c,true);
 perform set_fund_custodians(parts,array[c,c2]);
 assert custodian_approves_fund(parts,c),'saving the same custodians keeps it';
 perform set_fund_custodians(parts,array[c2]);
 perform set_fund_custodians(parts,array[c,c2]);
 assert not custodian_approves_fund(parts,c),'it does not come back with the fund';
end $$;
rollback;

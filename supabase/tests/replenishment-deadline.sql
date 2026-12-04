-- Phase 70: the approver's 24-hour deadline and the Telegram decision. Fixtures roll back.
begin;
insert into auth.users(id,email) values
('97000000-0000-4000-8000-000000000001','custodian@rd.invalid'),
('97000000-0000-4000-8000-000000000002','requester@rd.invalid'),
('97000000-0000-4000-8000-000000000003','accounting@rd.invalid'),
('97000000-0000-4000-8000-000000000004','approver@rd.invalid'),
('97000000-0000-4000-8000-000000000005','other-approver@rd.invalid');
insert into profiles(id,full_name,role) values
('97000000-0000-4000-8000-000000000001','Custodian','custodian'),
('97000000-0000-4000-8000-000000000002','Requester','requester'),
('97000000-0000-4000-8000-000000000003','Accounting','accounting'),
('97000000-0000-4000-8000-000000000004','Approver','approver'),
('97000000-0000-4000-8000-000000000005','Other approver','approver');

do $$
declare c constant uuid:='97000000-0000-4000-8000-000000000001'; r constant uuid:='97000000-0000-4000-8000-000000000002';
 acc constant uuid:='97000000-0000-4000-8000-000000000003'; apr constant uuid:='97000000-0000-4000-8000-000000000004';
 other constant uuid:='97000000-0000-4000-8000-000000000005';
 dbf uuid:=gen_random_uuid(); elsewhere uuid:=gen_random_uuid(); req uuid; v uuid; liq uuid; filing date; rev int; rep uuid; msg text; lines jsonb;
begin
 insert into funds(id,name,amount,per_txn_limit,approval_threshold,sheet_ledger) values(dbf,'Deadline fund',100000,50000,9000,false);
 insert into funds(id,name,amount,per_txn_limit,approval_threshold,sheet_ledger) values(elsewhere,'Other fund',100000,50000,9000,false);
 insert into fund_custodians(fund_id,custodian_id) values(dbf,c);
 insert into fund_approvers(fund_id,approver_id) values(dbf,apr),(elsewhere,other);
 insert into fund_expense_tags(fund_id,tag,position) values(dbf,'Meals',1);
 perform set_config('request.jwt.claim.sub',r::text,true);
 req:=create_budget_request(dbf,'Requester',700,'Supplies');
 perform set_config('request.jwt.claim.sub',c::text,true);
 perform review_budget_request(req,true,null);
 v:=save_workflow_voucher(null,dbf,req,'Requester',current_date,'[{"particulars":"Supplies","amount":700}]','none',null);
 perform release_voucher(v);
 perform set_config('request.jwt.claim.sub',r::text,true);
 liq:=create_liquidation(v);
 select filing_date into filing from liquidations where id=liq;
 perform save_liquidation(liq,'Ops',filing,jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'particulars','Supplies','amount',700,'no_receipt_reason','No receipt')),null);
 perform submit_liquidation(liq);
 perform set_config('request.jwt.claim.sub',c::text,true);
 select receipt_review_revision into rev from liquidations where id=liq;
 lines:=jsonb_build_array(jsonb_build_object('particulars','Supplies','amount',700,'supplier','Shop','tin','111','tag','Meals','expense_date',filing,'plate','N/A','receipt_number','OR-1','physical_checked',true,'receipt_path',''));
 perform save_custodian_receipts(liq,rev,lines);
 perform approve_liquidation_without_sheet(liq);
 rep:=create_replenishment(dbf);
 perform submit_replenishment(rep);
 assert (select approver_due_at is null from replenishments where id=rep),'no deadline before Accounting approves';

 perform set_config('request.jwt.claim.sub',acc::text,true);
 perform review_replenishment(rep,true,null);
 assert (select approver_due_at between now()+interval '23 hours 59 minutes' and now()+interval '24 hours 1 minute' from replenishments where id=rep),
  'Accounting approval starts the 24 hours';

 -- the Telegram path follows the website's rules: not the requester, not another fund's approver, a reason to reject
 begin perform telegram_decide_replenishment(c,rep,true,null); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg is not null,'the custodian who prepared it cannot approve it';
 begin perform telegram_decide_replenishment(other,rep,true,null); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg like '%not an approver of this fund%','another fund''s approver cannot approve: '||coalesce(msg,'(accepted)');
 begin perform telegram_decide_replenishment(apr,rep,false,'  '); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg like '%reason%','a rejection needs a reason: '||coalesce(msg,'(accepted)');
 update profiles set is_active=false where id=apr;
 begin perform telegram_decide_replenishment(apr,rep,true,null); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg like '%not active%','an inactive account cannot approve';
 update profiles set is_active=true where id=apr;
 assert (select status::text from replenishments where id=rep)='accounting_approved','refusals changed nothing';

 perform telegram_decide_replenishment(apr,rep,true,null);
 assert (select status::text='approved' and approver_id=apr and approver_approved_at is not null from replenishments where id=rep),
  'the approver approved it from Telegram';
 begin perform telegram_decide_replenishment(apr,rep,true,null); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg is not null,'a second tap does nothing';
 raise notice 'replenishment-deadline: all checks passed';
end $$;

-- people signed in to the website cannot call it or read the reminder log
do $$ begin
 assert not has_function_privilege('authenticated','public.telegram_decide_replenishment(uuid,uuid,boolean,text)','execute'),'only the server may decide for a Telegram user';
 assert not has_table_privilege('authenticated','public.replenishment_nudges','select'),'the reminder log is private';
 assert not has_table_privilege('authenticated','public.telegram_pending_reasons','select'),'pending reasons are private';
end $$;
rollback;

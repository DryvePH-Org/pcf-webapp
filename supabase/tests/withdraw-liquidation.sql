-- Phase 75: the person who filed a liquidation withdraws it before the custodian starts. Fixtures roll back.
begin;
insert into auth.users(id,email) values
('98200000-0000-4000-8000-000000000001','custodian@wl.invalid'),
('98200000-0000-4000-8000-000000000002','other@wl.invalid'),
('98200000-0000-4000-8000-000000000003','requester@wl.invalid');
insert into profiles(id,full_name,role) values
('98200000-0000-4000-8000-000000000001','Custodian','custodian'),
('98200000-0000-4000-8000-000000000002','Other Requester','requester'),
('98200000-0000-4000-8000-000000000003','Requester','requester');

do $$
declare c constant uuid:='98200000-0000-4000-8000-000000000001'; other constant uuid:='98200000-0000-4000-8000-000000000002';
 r constant uuid:='98200000-0000-4000-8000-000000000003';
 f uuid:=gen_random_uuid(); req uuid; second uuid; v uuid; liq uuid; filing date; rev int; refused boolean;
begin
 insert into funds(id,name,amount,per_txn_limit,approval_threshold,sheet_ledger) values(f,'Withdraw fund',100000,50000,3000,false);
 insert into fund_custodians(fund_id,custodian_id) values(f,c);
 perform set_config('request.jwt.claim.sub',r::text,true);
 req:=create_budget_request(f,'Requester',2000,'Supplies');
 perform set_config('request.jwt.claim.sub',c::text,true);
 perform review_budget_request(req,true,null);
 v:=save_workflow_voucher(null,f,req,'Requester',current_date,'[{"particulars":"Supplies","amount":2000}]','none',null);
 perform release_voucher(v);
 perform set_config('request.jwt.claim.sub',r::text,true);
 liq:=create_liquidation(v);
 select filing_date into filing from liquidations where id=liq;
 perform save_liquidation(liq,'Ops',filing,jsonb_build_array(jsonb_build_object('id',gen_random_uuid(),'particulars','Supplies','amount',2000,'no_receipt_reason','No receipt')),null);

 -- only a liquidation waiting for review
 assert liquidation_withdraw_blocker(liq) like 'Only a liquidation waiting for review%','a draft cannot be withdrawn';
 perform submit_liquidation(liq);
 assert liquidation_withdraw_blocker(liq) is null,'the owner can withdraw it while nobody has touched it';

 -- only the person who filed it, with a reason
 perform set_config('request.jwt.claim.sub',other::text,true);
 refused:=false; begin perform withdraw_liquidation(liq,'Wrong receipt attached'); exception when others then refused:=true; end;
 assert refused,'someone else cannot withdraw it';
 perform set_config('request.jwt.claim.sub',c::text,true);
 refused:=false; begin perform withdraw_liquidation(liq,'Wrong receipt attached'); exception when others then refused:=true; end;
 assert refused,'the custodian cannot withdraw it: they flag it';
 perform set_config('request.jwt.claim.sub',r::text,true);
 refused:=false; begin perform withdraw_liquidation(liq,'no'); exception when others then refused:=true; end;
 assert refused,'a reason is required';

 -- withdrawn: a draft again, with its lines, the reason kept, and a custodian page that was open is out of date
 select receipt_review_revision into rev from liquidations where id=liq;
 perform withdraw_liquidation(liq,'Wrong receipt attached');
 assert (select status='draft' and withdraw_note='Wrong receipt attached' and withdrawn_by=r and receipt_review_revision=rev+1 from liquidations where id=liq),'back to a draft with the reason';
 assert (select count(*)=1 from liquidation_items where liquidation_id=liq),'the expenses stay';
 assert exists(select 1 from audit_log where entity_type='liquidations' and entity_id=liq and action='status_change' and actor_id=r and new_data->>'status'='draft'),'the audit log has it';
 perform set_config('request.jwt.claim.sub',c::text,true);
 refused:=false; begin perform save_custodian_receipts(liq,rev,'[]'::jsonb); exception when others then refused:=true; end;
 assert refused,'a custodian save from a page opened before the withdrawal is refused';
 refused:=false; begin perform review_liquidation(liq,false,'Fix it'); exception when others then refused:=true; end;
 assert refused,'a withdrawn liquidation cannot be reviewed';

 -- it is outstanding again, and submitting again clears the note
 perform set_config('request.jwt.claim.sub',r::text,true);
 assert exists(select 1 from my_outstanding_liquidations() where liquidation_id=liq),'the advance is to liquidate again';
 perform submit_liquidation(liq);
 assert (select status='submitted' and withdraw_note is null and withdrawn_at is null from liquidations where id=liq),'submitting again clears the withdrawal';

 -- once the custodian has saved a receipt review, it is theirs
 perform set_config('request.jwt.claim.sub',c::text,true);
 select receipt_review_revision into rev from liquidations where id=liq;
 perform save_custodian_receipts(liq,rev,jsonb_build_array(
   jsonb_build_object('particulars','Supplies','amount',1000,'supplier','Shop','tin','111','tag','NCE - MEALS','expense_date',filing,'plate','N/A','receipt_number','OR-1','physical_checked',true,'receipt_path','')));
 perform set_config('request.jwt.claim.sub',r::text,true);
 assert liquidation_withdraw_blocker(liq) like 'The custodian has already started%','a saved receipt review blocks it';
 refused:=false; begin perform withdraw_liquidation(liq,'Wrong receipt attached'); exception when others then refused:=true; end;
 assert refused,'and the withdrawal is refused';

 -- a request made after filing keeps it filed: taking it back would put the person over the limit
 -- (a saved review also marks it reviewed, phase 81: undo both to test the next rule)
 delete from liquidation_receipt_lines where liquidation_id=liq;
 update liquidations set receipt_reviewed_by=null where id=liq;
 assert liquidation_withdraw_blocker(liq) is null,'clear again';
 second:=create_budget_request(f,'Requester',500,'Next errand');
 assert liquidation_withdraw_blocker(liq) like 'A budget request was made after%','a later request blocks it';
 perform cancel_budget_request(second);
 assert liquidation_withdraw_blocker(liq) is null,'a cancelled request does not';

 -- after a review decision, no
 perform set_config('request.jwt.claim.sub',c::text,true);
 perform review_liquidation(liq,false,'Fix it');
 perform set_config('request.jwt.claim.sub',r::text,true);
 assert liquidation_withdraw_blocker(liq) is not null,'a flagged liquidation is not withdrawn: it is already back with the owner';
 raise notice 'withdraw-liquidation: all checks passed';
end $$;
rollback;

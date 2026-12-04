-- Phase 71: approve and release in one tap, the approver only above the per-transaction limit, the custodian's
-- correction of a request, and the approver's Telegram decisions. Fixtures roll back.
begin;
insert into auth.users(id,email) values
('97100000-0000-4000-8000-000000000001','custodian@ota.invalid'),
('97100000-0000-4000-8000-000000000002','requester@ota.invalid'),
('97100000-0000-4000-8000-000000000003','approver@ota.invalid'),
('97100000-0000-4000-8000-000000000004','requester2@ota.invalid');
insert into profiles(id,full_name,role) values
('97100000-0000-4000-8000-000000000001','Custodian','custodian'),
('97100000-0000-4000-8000-000000000002','Requester','requester'),
('97100000-0000-4000-8000-000000000003','Approver','approver'),
('97100000-0000-4000-8000-000000000004','Second requester','requester');

do $$
declare c constant uuid:='97100000-0000-4000-8000-000000000001'; r constant uuid:='97100000-0000-4000-8000-000000000002';
 apr constant uuid:='97100000-0000-4000-8000-000000000003'; r2 constant uuid:='97100000-0000-4000-8000-000000000004';
 f uuid:=gen_random_uuid(); other uuid:=gen_random_uuid(); small uuid; big uuid; v uuid; v2 uuid; msg text;
begin
 -- approval limit 500, per-transaction limit 1,000
 insert into funds(id,name,amount,per_txn_limit,approval_threshold,sheet_ledger) values(f,'One Tap Fund',100000,1000,500,false);
 insert into funds(id,name,amount,per_txn_limit,approval_threshold,sheet_ledger) values(other,'Other Tap Fund',100000,1000,500,false);
 insert into fund_custodians(fund_id,custodian_id) values(f,c),(other,c);
 insert into fund_approvers(fund_id,approver_id) values(f,apr);

 -- above the approval limit but within the per-transaction limit: one tap, no approver
 perform set_config('request.jwt.claim.sub',r::text,true);
 small:=create_budget_request(f,'Requester',800,'Gasoline');
 perform set_config('request.jwt.claim.sub',c::text,true);
 v:=approve_and_release_request(small,null);
 assert v is not null,'the voucher was made';
 assert (select status from budget_requests where id=small)='voucher_created','the request turned into its voucher';
 assert (select status::text='released' and released_at is not null and amount=800 and budget_request_id=small and pcv_number like (select code from funds where id=f)||'-%'
         from vouchers where id=v),'the cash is released under the fund''s own number';

 -- above the per-transaction limit: allowed now, and it goes to the approver
 -- (another requester: the first one has an advance still to liquidate)
 perform set_config('request.jwt.claim.sub',r2::text,true);
 big:=create_budget_request(f,'Second requester',1500,'Tires');
 begin perform edit_budget_request(big,1400,'Tires',f,null); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg is not null,'a requester cannot correct requests: '||coalesce(msg,'(accepted)');

 perform set_config('request.jwt.claim.sub',c::text,true);
 perform edit_budget_request(big,1600,'Two tires',f,'Price went up');
 assert (select amount=1600 and purpose='Two tires' and original_amount=1500 and original_purpose='Tires' and edited_by=c and edit_note='Price went up'
         from budget_requests where id=big),'the correction and the original are both kept';
 perform edit_budget_request(big,1600,'Two tires',other,null);
 assert (select fund_id=other and fund_name='Other Tap Fund' and original_fund_name='One Tap Fund' and original_amount=1500 from budget_requests where id=big),
  'moving it to another fund changes the fund name and keeps the first original';
 perform edit_budget_request(big,1600,'Two tires',f,null);

 assert approve_and_release_request(big,null) is null,'above the limit nothing is released yet';
 assert (select status from budget_requests where id=big)='awaiting_approver','it waits for the approver';
 begin perform edit_budget_request(big,10,'x',f,null); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg like '%still waiting for review%','a request past review cannot be corrected';

 -- the approver decides from Telegram
 begin perform telegram_decide_request(c,big,true,null); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg is not null,'the custodian cannot be the approver';
 perform telegram_decide_request(apr,big,true,null);
 assert (select status='approved' and approver_id=apr from budget_requests where id=big),'the approver approved it';
 perform set_config('request.jwt.claim.sub',c::text,true);
 v2:=approve_and_release_request(big,null);
 assert (select status::text='released' and amount=1600 from vouchers where id=v2),'then one tap releases it, above the per-transaction limit';

 -- the approver's review at the end, from Telegram
 begin perform telegram_review_voucher(apr,v,false,'  '); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg is not null,'a flag needs a reason';
 perform telegram_review_voucher(apr,v,true,null);
 assert (select status::text from vouchers where id=v)='approved','the approver approved the finished advance';
 perform telegram_review_voucher(apr,v2,false,'Receipt does not match');
 assert (select status::text='rejected' and reject_reason='Receipt does not match' from vouchers where id=v2),'the approver flagged the other';
 raise notice 'one-tap-advance: all checks passed';
end $$;

do $$ begin
 assert not has_function_privilege('authenticated','public.telegram_decide_request(uuid,uuid,boolean,text)','execute'),'only the server decides for a Telegram user';
 assert not has_function_privilege('authenticated','public.telegram_review_voucher(uuid,uuid,boolean,text)','execute'),'only the server reviews for a Telegram user';
 assert not has_table_privilege('authenticated','public.scheduled_runs','select'),'the run log is private';
end $$;
rollback;

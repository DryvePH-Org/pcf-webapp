-- Phase 73: Undo a Telegram liquidation within ten minutes, before anyone reviewed it. Fixtures roll back.
begin;
insert into auth.users(id,email) values
('97300000-0000-4000-8000-000000000001','employee@ta.invalid'),
('97300000-0000-4000-8000-000000000002','custodian@ta.invalid'),
('97300000-0000-4000-8000-000000000003','other@ta.invalid');
insert into profiles(id,full_name,role) values
('97300000-0000-4000-8000-000000000001','Auto Employee','requester'),
('97300000-0000-4000-8000-000000000002','Auto Custodian','custodian'),
('97300000-0000-4000-8000-000000000003','Someone Else','requester');

do $$
declare e constant uuid:='97300000-0000-4000-8000-000000000001'; c constant uuid:='97300000-0000-4000-8000-000000000002';
 other constant uuid:='97300000-0000-4000-8000-000000000003';
 f uuid:=gen_random_uuid(); req uuid; v uuid; liq uuid; line uuid:=gen_random_uuid(); d uuid; msg text;
begin
 insert into funds(id,name,amount,per_txn_limit,approval_threshold,sheet_ledger) values(f,'Auto fund',100000,50000,30000,false);
 insert into fund_custodians(fund_id,custodian_id) values(f,c);
 req:=telegram_create_budget_request(e,f,600,'Supplies');
 perform set_config('request.jwt.claim.sub',c::text,true);
 v:=approve_and_release_request(req,null);
 liq:=telegram_create_liquidation(e,v);
 insert into storage.objects(bucket_id,name) values('liquidation-receipts',liq||'/'||line||'/a.jpg');
 perform telegram_save_liquidation(e,liq,'Ops',jsonb_build_array(jsonb_build_object('id',line,'particulars','Gas','amount',450,'receipt_path',liq||'/'||line||'/a.jpg','no_receipt_reason','')));
 perform telegram_submit_liquidation(e,liq);
 insert into telegram_liq_drafts(chat_id,profile_id,voucher_id,liquidation_id,department,status,filed_at)
 values(555,e,v,liq,'Ops','submitted',now()) returning id into d;

 -- only the person who filed it
 begin perform telegram_undo_liquidation(other,liq); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg is not null,'someone else cannot undo it';

 -- not after ten minutes
 update telegram_liq_drafts set filed_at=now()-interval '11 minutes' where id=d;
 begin perform telegram_undo_liquidation(e,liq); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg like '%10 minuto%','not after ten minutes: '||coalesce(msg,'(accepted)');

 -- not once the custodian started the review
 update telegram_liq_drafts set filed_at=now() where id=d;
 update liquidations set receipt_reviewed_by=c where id=liq;
 begin perform telegram_undo_liquidation(e,liq); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg like '%custodian%','not once the custodian reviews it: '||coalesce(msg,'(accepted)');
 update liquidations set receipt_reviewed_by=null where id=liq;

 -- not while another liquidation is open in the same chat
 insert into telegram_liq_drafts(chat_id,profile_id,status) values(555,e,'choosing');
 begin perform telegram_undo_liquidation(e,liq); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg like '%iba kang liquidation%','not over another open one: '||coalesce(msg,'(accepted)');
 delete from telegram_liq_drafts where chat_id=555 and status='choosing';

 perform telegram_undo_liquidation(e,liq);
 assert (select status from liquidations where id=liq)='draft','the liquidation is a draft again';
 assert (select status='draft' and filed_at is null and auto_asked_at is not null from telegram_liq_drafts where id=d),
  'the chat has it again, and it does not file itself until a new photo';
 begin perform telegram_undo_liquidation(e,liq); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg is not null,'undo works once';
 raise notice 'telegram-auto-liquidation: all checks passed';
end $$;

do $$ begin
 assert not has_function_privilege('authenticated','public.telegram_undo_liquidation(uuid,uuid)','execute'),'only the server undoes for a Telegram user';
 assert not has_table_privilege('authenticated','public.telegram_liq_groups','select'),'album captions are private';
end $$;
rollback;

-- Phase 87: the app's default language, each person's own language, Quick or Normal per draft, and the receipt date
-- kept on a line. Fixtures roll back.
begin;
insert into auth.users(id,email) values
('98600000-0000-4000-8000-000000000001','admin@lang.invalid'),
('98600000-0000-4000-8000-000000000002','custodian@lang.invalid'),
('98600000-0000-4000-8000-000000000003','requester@lang.invalid'),
('98600000-0000-4000-8000-000000000004','other@lang.invalid');
insert into profiles(id,full_name,role) values
('98600000-0000-4000-8000-000000000001','Admin','admin'),
('98600000-0000-4000-8000-000000000002','Custodian','custodian'),
('98600000-0000-4000-8000-000000000003','Requester','requester'),
('98600000-0000-4000-8000-000000000004','Other','requester');

do $$
declare a constant uuid:='98600000-0000-4000-8000-000000000001'; c constant uuid:='98600000-0000-4000-8000-000000000002';
 r constant uuid:='98600000-0000-4000-8000-000000000003'; o constant uuid:='98600000-0000-4000-8000-000000000004';
 fund uuid:=gen_random_uuid(); req uuid; v uuid; liq uuid; filing date; line uuid:=gen_random_uuid(); items jsonb; msg text;
begin
 -- The default is English until an admin changes it; only an admin can.
 assert (select default_language from app_settings)='en','English by default';
 perform set_config('request.jwt.claim.sub',r::text,true);
 begin perform set_default_language('tl'); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg is not null,'a requester cannot change the default';
 perform set_config('request.jwt.claim.sub',a::text,true);
 perform set_default_language('tl');
 assert (select default_language from app_settings)='tl','the admin changed the default';
 begin perform set_default_language('fr'); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg like '%English or Tagalog%','only English or Tagalog: '||coalesce(msg,'(accepted)');

 -- Each person picks their own; nobody else's changes; null goes back to the default.
 perform set_config('request.jwt.claim.sub',r::text,true);
 assert (select language from profiles where id=r) is null,'a person follows the default until they choose';
 perform set_my_language('en');
 assert (select language from profiles where id=r)='en','saved for the person';
 assert (select language from profiles where id=o) is null,'nobody else changes';
 perform set_my_language(null);
 assert (select language from profiles where id=r) is null,'back to the default';
 begin perform set_my_language('xx'); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg is not null,'an unknown language is refused';
 perform set_config('request.jwt.claim.sub','',true);
 begin perform set_my_language('en'); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg is not null,'signed in only';

 -- A draft starts in the Normal form; its requester can switch it, and the pick is remembered for them.
 insert into funds(id,name,amount,per_txn_limit,approval_threshold) values(fund,'Language fund',100000,50000,3000);
 insert into fund_custodians(fund_id,custodian_id) values(fund,c);
 perform set_config('request.jwt.claim.sub',r::text,true);
 req:=create_budget_request(fund,'Requester',2000,'Supplies');
 perform set_config('request.jwt.claim.sub',c::text,true);
 perform review_budget_request(req,true,null);
 v:=save_workflow_voucher(null,fund,req,'Requester',current_date,'[{"particulars":"Supplies","amount":2000}]','none',null);
 perform release_voucher(v);
 perform set_config('request.jwt.claim.sub',r::text,true);
 liq:=create_liquidation(v);
 assert (select entry_mode from liquidations where id=liq)='normal','a new draft opens in the Normal form';
 perform set_liquidation_entry_mode(liq,'quick');
 assert (select entry_mode from liquidations where id=liq)='quick','switched to Quick';
 assert (select liquidation_mode from profiles where id=r)='quick','the pick is remembered';
 begin perform set_liquidation_entry_mode(liq,'fast'); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg like '%Quick or Normal%','only Quick or Normal: '||coalesce(msg,'(accepted)');
 perform set_config('request.jwt.claim.sub',o::text,true);
 begin perform set_liquidation_entry_mode(liq,'normal'); msg:=null; exception when others then msg:=sqlerrm; end;
 assert msg is not null,'someone else cannot switch it';
 assert (select entry_mode from liquidations where id=liq)='quick','unchanged by them';

 -- The receipt date read from a photo is kept next to the plate; anything that is not a date is dropped.
 perform set_config('request.jwt.claim.sub',r::text,true);
 select filing_date into filing from liquidations where id=liq;
 insert into storage.objects(bucket_id,name) values('liquidation-receipts', liq||'/'||line||'/main.jpg');
 items:=jsonb_build_array(jsonb_build_object('id',line,'particulars','Diesel','amount',1450,'receipt_path',liq||'/'||line||'/main.jpg',
   'sheet_details',jsonb_build_object('plate','NBC 1234','expense_date','2026-12-15')));
 perform save_liquidation(liq,'Operations',filing,items,null);
 assert (select sheet_details->>'expense_date' from liquidation_items where id=line)='2026-12-15','the receipt date is kept';
 assert (select sheet_details->>'plate' from liquidation_items where id=line)='NBC 1234','the plate is kept as before';
 items:=jsonb_build_array(jsonb_build_object('id',line,'particulars','Diesel','amount',1450,'receipt_path',liq||'/'||line||'/main.jpg',
   'sheet_details',jsonb_build_object('plate','','expense_date','next week','supplier','Hidden')));
 perform save_liquidation(liq,'Operations',filing,items,null);
 assert (select sheet_details ? 'expense_date' from liquidation_items where id=line)=false,'a date that is not a date is dropped';
 assert (select sheet_details ? 'supplier' from liquidation_items where id=line)=false,'the requester still cannot set the supplier';

 -- Submitting still works the same way.
 perform submit_liquidation(liq);
 assert (select status from liquidations where id=liq)='submitted','submitted';
 raise notice 'language-and-quick: all checks passed';
end $$;
rollback;

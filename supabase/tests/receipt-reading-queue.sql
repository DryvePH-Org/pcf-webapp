-- Phase 72: submitting a liquidation queues its photos once; the reader claims them one at a time; a supplier's
-- confirmed TIN is remembered. Fixtures roll back.
begin;
insert into auth.users(id,email) values
('97200000-0000-4000-8000-000000000001','custodian@rq.invalid'),
('97200000-0000-4000-8000-000000000002','requester@rq.invalid');
insert into profiles(id,full_name,role) values
('97200000-0000-4000-8000-000000000001','Custodian','custodian'),
('97200000-0000-4000-8000-000000000002','Requester','requester');

do $$
declare c constant uuid:='97200000-0000-4000-8000-000000000001'; r constant uuid:='97200000-0000-4000-8000-000000000002';
 f uuid:=gen_random_uuid(); req uuid; v uuid; liq uuid; filing date; rev int; i1 uuid:=gen_random_uuid(); i2 uuid:=gen_random_uuid(); i3 uuid:=gen_random_uuid();
 picked public.receipt_reads; n int; lines jsonb;
begin
 insert into funds(id,name,amount,per_txn_limit,approval_threshold,sheet_ledger) values(f,'Queue fund',100000,50000,9000,false);
 insert into fund_custodians(fund_id,custodian_id) values(f,c);
 insert into fund_expense_tags(fund_id,tag,position) values(f,'Meals',1),(f,'Fuel',2);
 perform set_config('request.jwt.claim.sub',r::text,true);
 req:=create_budget_request(f,'Requester',900,'Trip');
 perform set_config('request.jwt.claim.sub',c::text,true);
 v:=approve_and_release_request(req,null);
 perform set_config('request.jwt.claim.sub',r::text,true);
 liq:=create_liquidation(v);
 select filing_date into filing from liquidations where id=liq;
 insert into storage.objects(bucket_id,name) values('liquidation-receipts',liq||'/'||i1||'/a.jpg'),('liquidation-receipts',liq||'/'||i2||'/b.pdf');
 perform save_liquidation(liq,'Ops',filing,jsonb_build_array(
   jsonb_build_object('id',i1,'particulars','Lunch','amount',400,'receipt_path',liq||'/'||i1||'/a.jpg'),
   jsonb_build_object('id',i2,'particulars','Gas','amount',300,'receipt_path',liq||'/'||i2||'/b.pdf'),
   jsonb_build_object('id',i3,'particulars','Tip','amount',200,'no_receipt_reason','No receipt')),null);
 assert not exists(select 1 from receipt_reads where liquidation_id=liq),'nothing is read before it is submitted';
 perform submit_liquidation(liq);
 select count(*) into n from receipt_reads where liquidation_id=liq;
 assert n=1,'only the photo is queued, not the PDF or the line without a receipt: '||n;
 assert (select item_id=i1 and fund_id=f and status='pending' from receipt_reads where liquidation_id=liq),'queued for its expense and fund';

 -- one at a time
 select * into picked from claim_receipt_read();
 assert picked.item_id=i1 and picked.status='reading' and picked.attempts=1,'the reader took it';
 select * into picked from claim_receipt_read();
 assert picked.id is null,'nothing else to read meanwhile';
 update receipt_reads set status='done', result='{"suggestion":{"supplier":"Jollibee"}}' where liquidation_id=liq;

 -- sent back and submitted again: the same photo is not read twice
 perform set_config('request.jwt.claim.sub',c::text,true);
 perform review_liquidation(liq,false,'Fix the tip');
 perform set_config('request.jwt.claim.sub',r::text,true);
 perform submit_liquidation(liq);
 select count(*) into n from receipt_reads where liquidation_id=liq;
 assert n=1,'a photo is read once: '||n;

 -- a read that stopped halfway is picked up again after five minutes
 update receipt_reads set status='reading', started_at=now()-interval '6 minutes' where liquidation_id=liq;
 select * into picked from claim_receipt_read();
 assert picked.item_id=i1 and picked.attempts=2,'a stalled read is taken again';

 assert receipt_read_tags(f)=array['Meals','Fuel'],'the fund''s own tags';

 -- the supplier the custodian confirmed is remembered for the fund
 perform set_config('request.jwt.claim.sub',c::text,true);
 select receipt_review_revision into rev from liquidations where id=liq;
 lines:=jsonb_build_array(
  jsonb_build_object('particulars','Lunch','amount',400,'supplier','Golden Arches Dev. Corp.','tin','000-121-242-00000','tag','Meals','expense_date',filing,'plate','N/A','receipt_number','1','physical_checked',true,'receipt_path',liq||'/'||i1||'/a.jpg'),
  jsonb_build_object('particulars','Gas','amount',300,'supplier','N/A','tin','N/A','tag','Fuel','expense_date',filing,'plate','N/A','receipt_number','N/A','physical_checked',true,'receipt_path',''),
  jsonb_build_object('particulars','Tip','amount',200,'supplier','N/A','tin','N/A','tag','Meals','expense_date',filing,'plate','N/A','receipt_number','N/A','physical_checked',true,'receipt_path',''));
 perform save_custodian_receipts(liq,rev,lines);
 assert not exists(select 1 from supplier_memory(f)),'nothing is remembered before the liquidation is approved';
 perform approve_liquidation_without_sheet(liq);
 assert (select tin='000-121-242-00000' and tag='Meals' from supplier_memory(f) where supplier_key=supplier_key('GOLDEN ARCHES DEV CORP')),
  'the confirmed TIN and tag are found by the supplier''s name, whatever its punctuation';
 assert (select count(*) from supplier_memory(f))=1,'N/A suppliers are not remembered';
 raise notice 'receipt-reading-queue: all checks passed';
end $$;

do $$ begin
 assert not has_table_privilege('authenticated','public.receipt_reads','select'),'the queue is the server''s';
 assert not has_function_privilege('authenticated','public.claim_receipt_read()','execute'),'only the server claims';
 assert not has_function_privilege('authenticated','public.supplier_memory(uuid)','execute'),'only the server reads the memory';
end $$;
rollback;

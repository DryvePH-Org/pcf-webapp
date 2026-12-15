-- Phase 80: an accounting person who is also a custodian. Fixtures roll back.
begin;
create function pg_temp.check_true(p_ok boolean, p_message text) returns void language plpgsql as $$
begin if p_ok is not true then raise exception 'TEST FAILED: %', p_message; end if; end $$;
create function pg_temp.expect_error(p_sql text, p_pattern text) returns void language plpgsql as $$
begin
  begin execute p_sql;
  exception when others then
    if sqlerrm ~* p_pattern then return; end if;
    raise exception 'Unexpected error: % (expected %)', sqlerrm, p_pattern;
  end;
  raise exception 'TEST FAILED: expected error matching %', p_pattern;
end $$;

insert into auth.users(id, email) values
('98600000-0000-4000-8000-000000000001','both-admin@test.invalid'),
('98600000-0000-4000-8000-000000000002','both-accounting@test.invalid'),
('98600000-0000-4000-8000-000000000003','both-other-accounting@test.invalid'),
('98600000-0000-4000-8000-000000000004','both-custodian@test.invalid');
insert into public.profiles(id,full_name,role) values
('98600000-0000-4000-8000-000000000001','Both Admin','admin'),
('98600000-0000-4000-8000-000000000002','Both Accounting','accounting'),
('98600000-0000-4000-8000-000000000003','Other Accounting','accounting'),
('98600000-0000-4000-8000-000000000004','Both Custodian','custodian');
insert into public.funds(id,name,amount,per_txn_limit,approval_threshold) values
('98600000-0000-4000-8000-000000000010','Held by accounting',10000,5000,3000),
('98600000-0000-4000-8000-000000000011','Not held by accounting',10000,5000,3000);

set local role authenticated;

-- Administrator: an accounting person needs "also a custodian" before holding a fund.
select set_config('request.jwt.claim.sub','98600000-0000-4000-8000-000000000001',true);
select pg_temp.expect_error($q$select public.assign_custodian_funds('98600000-0000-4000-8000-000000000002',array['98600000-0000-4000-8000-000000000010']::uuid[])$q$,'active custodian');
update public.profiles set also_custodian=true where id='98600000-0000-4000-8000-000000000002';
select public.assign_custodian_funds('98600000-0000-4000-8000-000000000002',array['98600000-0000-4000-8000-000000000010']::uuid[]);
select pg_temp.check_true((select count(*)=1 from public.fund_custodians where custodian_id='98600000-0000-4000-8000-000000000002'),'accounting who is also a custodian holds the fund');
select public.set_fund_custodians('98600000-0000-4000-8000-000000000010',array['98600000-0000-4000-8000-000000000002','98600000-0000-4000-8000-000000000004']::uuid[]);
select pg_temp.check_true((select count(*)=2 from public.fund_custodians where fund_id='98600000-0000-4000-8000-000000000010'),'the fund page can list them with other custodians');
select pg_temp.check_true(public.is_fund_custodian_user('98600000-0000-4000-8000-000000000010','98600000-0000-4000-8000-000000000002'),'counts as the fund''s custodian for review routing');
update public.profiles set also_custodian=true where id='98600000-0000-4000-8000-000000000004';
select pg_temp.check_true((select not also_custodian from public.profiles where id='98600000-0000-4000-8000-000000000004'),'only accounting can have the second role');

-- The accounting person cannot give themselves the second role, nor keep it without an administrator.
select set_config('request.jwt.claim.sub','98600000-0000-4000-8000-000000000003',true);
select pg_temp.expect_error($q$update public.profiles set also_custodian=true where id='98600000-0000-4000-8000-000000000003'$q$,'only admins');
select pg_temp.expect_error($q$select public.set_working_role(true)$q$,'also a custodian');
select pg_temp.check_true(public.app_role()='accounting','plain accounting stays accounting');

-- Switching roles.
select set_config('request.jwt.claim.sub','98600000-0000-4000-8000-000000000002',true);
select pg_temp.check_true(public.app_role()='accounting','starts working as accounting');
select pg_temp.check_true(public.can_access_fund('98600000-0000-4000-8000-000000000011'),'accounting sees every fund');
select public.set_working_role(true);
select pg_temp.check_true(public.app_role()='custodian','works as custodian after switching');
select pg_temp.check_true(public.can_access_fund('98600000-0000-4000-8000-000000000010'),'as custodian: the held fund');
select pg_temp.check_true(not public.can_access_fund('98600000-0000-4000-8000-000000000011'),'as custodian: not other funds');
select pg_temp.expect_error($q$select public.set_fund_custodians('98600000-0000-4000-8000-000000000011',array['98600000-0000-4000-8000-000000000002']::uuid[])$q$,'authorized');
select public.set_working_role(false);
select pg_temp.check_true(public.app_role()='accounting','back to accounting');

-- The second role ends only once the funds are reassigned.
select public.set_working_role(true);
select set_config('request.jwt.claim.sub','98600000-0000-4000-8000-000000000001',true);
select pg_temp.expect_error($q$update public.profiles set also_custodian=false where id='98600000-0000-4000-8000-000000000002'$q$,'still holds funds');
select pg_temp.expect_error($q$update public.profiles set role='approver' where id='98600000-0000-4000-8000-000000000002'$q$,'still holds funds');
select public.assign_custodian_funds('98600000-0000-4000-8000-000000000002','{}'::uuid[]);
update public.profiles set also_custodian=false where id='98600000-0000-4000-8000-000000000002';
select pg_temp.check_true((select not acting_as_custodian from public.profiles where id='98600000-0000-4000-8000-000000000002'),'turning it off ends the custodian work');
select set_config('request.jwt.claim.sub','98600000-0000-4000-8000-000000000002',true);
select pg_temp.check_true(public.app_role()='accounting','works as accounting again');

select 'PASS: accounting also custodian' as result;
rollback;

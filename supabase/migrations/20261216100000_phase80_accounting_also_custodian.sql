-- Phase 80: an accounting person can also hold funds as a custodian.
-- An administrator turns "also a custodian" on for an accounting user. That person can then be
-- assigned funds, and switches between Accounting and Custodian from their menu. app_role() returns
-- the role they are working in, so every existing check keeps its rules for that role. Their own
-- replenishment still goes to another accountant (phase 31), and their own requests and liquidations
-- follow the custodian rules of the fund (another custodian, the fund's approver or self-approval)
-- whichever role they are working in.

alter table public.profiles
  add column also_custodian boolean not null default false,
  add column acting_as_custodian boolean not null default false;
alter table public.profiles
  add constraint profiles_also_custodian_check check (not also_custodian or role = 'accounting'),
  add constraint profiles_acting_as_custodian_check check (not acting_as_custodian or also_custodian);

-- The second role ends with the accounting role, and only while no fund is held. Runs before
-- profiles_protect_columns (alphabetical), which still decides who may change these columns.
create function public.profile_custodian_too() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.role <> 'accounting' then new.also_custodian := false; end if;
  if not new.also_custodian then new.acting_as_custodian := false; end if;
  if tg_op = 'UPDATE' and old.also_custodian and not new.also_custodian and new.role <> 'custodian'
     and exists (select 1 from public.fund_custodians where custodian_id = new.id) then
    raise exception 'This person still holds funds as a custodian. Reassign those funds first.';
  end if;
  return new;
end $$;
create trigger profiles_custodian_too before insert or update on public.profiles
  for each row execute function public.profile_custodian_too();

create or replace function public.protect_profile_columns() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('anon', 'authenticated')
     and public.app_role() is distinct from 'admin' then
    if new.role is distinct from old.role
       or new.also_custodian is distinct from old.also_custodian
       or new.is_active is distinct from old.is_active
       or new.id is distinct from old.id
       or new.created_at is distinct from old.created_at then
      raise exception 'Only admins can change a role or active status';
    end if;
  end if;

  return new;
end $$;

-- The role the signed-in person is working in.
create or replace function public.app_role() returns public.user_role
language sql stable security definer set search_path = public as $$
  select case when role = 'accounting' and also_custodian and acting_as_custodian
    then 'custodian'::public.user_role else role end
  from public.profiles where id = auth.uid() and is_active
$$;

-- An accounting person who is also a custodian switches the role they work in.
create function public.set_working_role(p_custodian boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  update public.profiles set acting_as_custodian = coalesce(p_custodian, false)
  where id = auth.uid() and is_active and role = 'accounting' and also_custodian;
  if not found then raise exception 'Only an accounting person who is also a custodian can switch roles'; end if;
end $$;
revoke execute on function public.set_working_role(boolean) from public, anon;
grant execute on function public.set_working_role(boolean) to authenticated, service_role;

-- Everywhere a person must be a custodian (to hold a fund, to own a workbook, to count as the fund's
-- custodian for review routing), an accounting person who is also a custodian counts too.
do $$
declare fn regprocedure; def text; fixed text;
begin
  foreach fn in array array[
    'public.is_fund_custodian_user(uuid,uuid)',
    'public.list_request_funds()',
    'public.create_budget_request_before_deadlines(uuid,text,numeric,text)',
    'public.set_fund_custodians(uuid,uuid[])',
    'public.assign_custodian_funds(uuid,uuid[])',
    'public.configure_sheet_workbook(text,uuid,uuid,int,boolean)'
  ]::regprocedure[] loop
    def := pg_get_functiondef(fn);
    fixed := replace(def, 'p.role = ''custodian''', '(p.role = ''custodian'' or (p.role = ''accounting'' and p.also_custodian))');
    fixed := replace(fixed, 'role=''custodian''', '(role=''custodian'' or (role=''accounting'' and also_custodian))');
    if fixed = def then raise exception 'phase80: % has no custodian check to widen', fn; end if;
    execute fixed;
  end loop;
end $$;

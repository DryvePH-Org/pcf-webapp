-- Phase 87: English/Tagalog, Quick Liquidation, and a pause switch for receipt reading.
--
-- * app_settings holds the app-wide default language (English unless an admin changes it).
-- * profiles.language is a person's own choice; null follows the default.
-- * profiles.liquidation_mode remembers Quick or Normal, so the chooser can mark the last pick.
-- * liquidations.entry_mode keeps which form a draft was started in.
-- * save_liquidation keeps the receipt date (sheet_details.expense_date) that Quick reads from each photo.
-- * reader_health pauses receipt reading for everyone after repeated failures (server only).

create table public.app_settings (
  id boolean primary key default true check (id),
  default_language text not null default 'en' check (default_language in ('en', 'tl')),
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id)
);
insert into public.app_settings (id) values (true);
alter table public.app_settings enable row level security;
create policy app_settings_read on public.app_settings for select to anon, authenticated using (true);
revoke insert, update, delete on public.app_settings from anon, authenticated;

create function public.set_default_language(p_language text) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.require_role(array['admin']::public.user_role[]);
  if p_language is null or p_language not in ('en', 'tl') then raise exception 'Choose English or Tagalog'; end if;
  update public.app_settings set default_language = p_language, updated_at = now(), updated_by = auth.uid() where id;
end $$;
revoke execute on function public.set_default_language(text) from public, anon;
grant execute on function public.set_default_language(text) to authenticated, service_role;

alter table public.profiles add column language text check (language in ('en', 'tl'));
alter table public.profiles add column liquidation_mode text check (liquidation_mode in ('quick', 'normal'));

-- A person picks their own language; null goes back to the app's default.
create function public.set_my_language(p_language text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sign in first'; end if;
  if p_language is not null and p_language not in ('en', 'tl') then raise exception 'Choose English or Tagalog'; end if;
  update public.profiles set language = p_language where id = auth.uid();
end $$;
revoke execute on function public.set_my_language(text) from public, anon;
grant execute on function public.set_my_language(text) to authenticated, service_role;

alter table public.liquidations add column entry_mode text not null default 'normal' check (entry_mode in ('quick', 'normal'));

-- Which form a draft is filled in. Only someone who may edit it can switch, and the pick is remembered for them.
create function public.set_liquidation_entry_mode(p_id uuid, p_mode text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_mode is null or p_mode not in ('quick', 'normal') then raise exception 'Choose Quick or Normal'; end if;
  if not public.can_edit_liquidation(p_id) then raise exception 'Only the requester can edit a draft or flagged liquidation'; end if;
  update public.liquidations set entry_mode = p_mode where id = p_id;
  update public.profiles set liquidation_mode = p_mode where id = auth.uid();
end $$;
revoke execute on function public.set_liquidation_entry_mode(uuid, text) from public, anon;
grant execute on function public.set_liquidation_entry_mode(uuid, text) to authenticated, service_role;

-- Same as phase 33, but a valid receipt date is kept next to the plate.
create or replace function public.save_liquidation(p_id uuid,p_department text,p_filing_date date,p_items jsonb,p_unspent_reason text default null)
returns void language plpgsql security definer set search_path=public as $$
declare l public.liquidations; items jsonb; category uuid;
begin
 perform 1 from public.vouchers where id=(select voucher_id from public.liquidations where id=p_id) for update;
 select * into l from public.liquidations where id=p_id for update;
 if not found or not public.can_edit_liquidation(p_id) then raise exception 'Only the requester can edit a draft or flagged liquidation'; end if;
 if p_filing_date is distinct from l.filing_date then raise exception 'The filing date is fixed when liquidation is created'; end if;
 category:=public.pending_expense_category();
 select coalesce(jsonb_agg(x||jsonb_build_object('category_id',category,'no_receipt_reason',case when nullif(btrim(x->>'receipt_path'),'') is null then coalesce(nullif(btrim(x->>'no_receipt_reason'),''),'No receipt provided') else '' end,
   'sheet_details',jsonb_build_object('plate',coalesce(x->'sheet_details'->>'plate',''))
     ||case when coalesce(x->'sheet_details'->>'expense_date','') ~ '^\d{4}-\d{2}-\d{2}$' then jsonb_build_object('expense_date',x->'sheet_details'->>'expense_date') else '{}'::jsonb end)),'[]')
   into items from jsonb_array_elements(p_items) x;
 perform public.save_liquidation_legacy(p_id,p_department,l.filing_date,items,p_unspent_reason);
 delete from public.liquidation_receipt_lines where liquidation_id=p_id;
 update public.liquidations set receipt_reviewed_by=null,receipt_review_revision=receipt_review_revision+1 where id=p_id;
end $$;

create table public.reader_health (
  id boolean primary key default true check (id),
  failures int not null default 0,
  down_until timestamptz,
  last_error text,
  alerted_at timestamptz,
  updated_at timestamptz not null default now()
);
insert into public.reader_health (id) values (true);
alter table public.reader_health enable row level security;
revoke all on public.reader_health from anon, authenticated;
grant select, update on public.reader_health to service_role;

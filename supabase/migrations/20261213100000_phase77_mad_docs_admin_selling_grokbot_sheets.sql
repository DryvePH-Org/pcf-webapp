-- Phase 77: three more Grokbot sheets, one bot each: MAD PCF - DOCS, MAD PCF - ADMIN & BANK and MAD PCF - SELLING.
--
-- One bot per spreadsheet. The database allows operations only for the listed sheets (keep this list in step with
-- src/lib/grokbot/targets.ts). DOCS and ADMIN & BANK are copies of one template, so their ledger tabs share the
-- numeric ID 178942171; a destination is always the pair (spreadsheet, tab), so they never mix.
-- The workbooks stay disabled until an administrator assigns each one's custodian and fund.
-- Each replenishment counter starts at the greatest funded marker already on the sheet:
--   DOCS          PCF REPLENISHMENT #3 (row 41)            -> the next marker is #4
--   ADMIN & BANK  PCF REPLENISHMENT #1 (row 45)            -> the next marker is #2
--   SELLING       the tab itself is REPLENISHMENT#15       -> the next marker is #16

alter table public.sheet_workbooks drop constraint sheet_workbooks_id_check;
alter table public.sheet_workbooks add constraint sheet_workbooks_id_check
  check (id in ('operations','buying','selling','lmr','dryve','docs','admin_bank'));

create or replace function public.grokbot_targets() returns table(book text, spreadsheet_id text, sheet_id int, sheet_title text)
language sql immutable as $$
  select * from (values
    ('buying'::text,     '1LJCbzcYSUQ0qiB5s_XA4-QkuecXSB-1P45nISZxsrEk'::text, 1042918180::int, 'PCF REPLENISHMENT - BUYING (NOV-DEC 2026)'::text),
    ('dryve'::text,      '1N705j5lSHGXgjqgdj8vPSe3HbgNA1QXRd9RWzTPcCBQ'::text, 1251133408::int, 'DRYVE PCF - NOV TO DEC 2026'::text),
    ('operations'::text, '1uG_1IEvMSnKl2WcQFbRA0mCWs6vudCCPlVVDifkjiak'::text, 180635821::int,  'PCF REPLENISHMENT #1 (NEW)'::text),
    ('docs'::text,       '187vEl_ooBUpCFX1cS-Mv71e8fxw2iX_yoQRWwn4tDhs'::text, 178942171::int,  'PCF REPLENISHMENT #1'::text),
    ('admin_bank'::text, '1TLF8ww0Fq91KbZOMvVyVfpc1ZpOStFmVDejZxMKARWo'::text, 178942171::int,  'PCF REPLENISHMENT #1'::text),
    ('selling'::text,    '1z1T0-G2bQeB6guIiJbkPQiOGw78-LFxDzplBMcCiqQ4'::text, 1264318836::int, 'REPLENISHMENT#15 - DECEMBER 2026'::text)
  ) t(book, spreadsheet_id, sheet_id, sheet_title);
$$;

-- anything left from the sheet the old "selling" workbook pointed at is of no use now
delete from public.sheet_expenses where book_id = 'selling';

insert into public.sheet_workbooks(id, name, spreadsheet_id) values
  ('docs', 'MAD Docs', '187vEl_ooBUpCFX1cS-Mv71e8fxw2iX_yoQRWwn4tDhs'),
  ('admin_bank', 'MAD Admin & Bank', '1TLF8ww0Fq91KbZOMvVyVfpc1ZpOStFmVDejZxMKARWo'),
  ('selling', 'MAD Selling', '1z1T0-G2bQeB6guIiJbkPQiOGw78-LFxDzplBMcCiqQ4')
on conflict (id) do nothing;

update public.sheet_workbooks set
 name = 'MAD Docs',
 spreadsheet_id = '187vEl_ooBUpCFX1cS-Mv71e8fxw2iX_yoQRWwn4tDhs',
 active_sheet_id = 178942171,
 enabled = false, custodian_id = null, fund_id = null,
 catalog = jsonb_build_array(jsonb_build_object('sheetId', 178942171, 'title', 'PCF REPLENISHMENT #1',
  'gridProperties', jsonb_build_object('rowCount', 95, 'columnCount', 20),
  'expenseTags', jsonb_build_array(
   'CE - OTHERS', 'CE - SHIPPING', 'CE - REGISTRATION', 'CE - TRANSFER',
   'CE - PARKING AND TOLL', 'CE - NOTARIAL EXPENSE', 'NCE - TRANSPORTATION', 'NCE - DELIVERY/COURIER',
   'NCE - FACILITATION (SOP) / VERIFICATION', 'NCE - TAXES AND LICENSES', 'NCE - LICENSES AND PERMIT', 'NCE - MEALS'))),
 replenishment_sequence = 3,
 config_version = config_version + 1, last_synced_at = null, refresh_until = null, refresh_token = null, sync_error = null
where id = 'docs';

update public.sheet_workbooks set
 name = 'MAD Admin & Bank',
 spreadsheet_id = '1TLF8ww0Fq91KbZOMvVyVfpc1ZpOStFmVDejZxMKARWo',
 active_sheet_id = 178942171,
 enabled = false, custodian_id = null, fund_id = null,
 catalog = jsonb_build_array(jsonb_build_object('sheetId', 178942171, 'title', 'PCF REPLENISHMENT #1',
  'gridProperties', jsonb_build_object('rowCount', 96, 'columnCount', 20),
  'expenseTags', jsonb_build_array(
   'CE - TIRES', 'CE - PAINT', 'CE - BODY WORK', 'CE - FUEL', 'CE - BATTERY', 'CE - AC',
   'CE - UPHOLSTERY', 'CE - PMS', 'CE - PARTS', 'CE - MECHANICAL', 'CE - OTHERS', 'CE - SHIPPING',
   'CE - REGISTRATION', 'CE - TRANSFER', 'CE - PARKING AND TOLL', 'CE - NOTARIAL EXPENSE',
   'CE - TRANSFER EXPENSE', 'CE - RENEWAL EXPENSE',
   'NCE - DETAILING SUPPLIES', 'NCE - TRANSPORTATION', 'NCE - DELIVERY/COURIER',
   'NCE - FACILITATION (SOP) / VERIFICATION', 'NCE - TAXES AND LICENSES', 'NCE - LICENSES AND PERMIT',
   'NCE - MEALS', 'NCE - REPRESENTATION', 'NCE - CLEANING SUPPLIES', 'NCE - ADMIN & OFFICE SUPPLIES',
   'NCE - DRINKING WATER SUPPLIES', 'NCE - ASSOCIATION DUES', 'NCE - MARKETING EXPENSE', 'NCE - MEDICAL EXPENSE',
   'NCE - BANKING FEE / GCASH FEE', 'NCE - COMMUNICATION', 'NCE - REPAIR AND MAINTENANCE',
   'NCE - LEASEHOLD IMPROVEMENTS', 'NCE - ENTERTAINMENT EXPENSE', 'NCE - OTHER SALARIES / BONUSES'))),
 replenishment_sequence = 1,
 config_version = config_version + 1, last_synced_at = null, refresh_until = null, refresh_token = null, sync_error = null
where id = 'admin_bank';

update public.sheet_workbooks set
 name = 'MAD Selling',
 spreadsheet_id = '1z1T0-G2bQeB6guIiJbkPQiOGw78-LFxDzplBMcCiqQ4',
 active_sheet_id = 1264318836,
 enabled = false, custodian_id = null, fund_id = null,
 catalog = jsonb_build_array(jsonb_build_object('sheetId', 1264318836, 'title', 'REPLENISHMENT#15 - DECEMBER 2026',
  'gridProperties', jsonb_build_object('rowCount', 101, 'columnCount', 19),
  'expenseTags', jsonb_build_array(
   'CE - TIRES', 'CE - PAINT', 'CE - BODY WORK', 'CE - FUEL', 'CE - BATTERY', 'CE - AC',
   'CE - UPHOLSTERY', 'CE - PMS', 'CE - PARTS', 'CE - MECHANICAL', 'CE - OTHERS', 'CE - SHIPPING',
   'CE - REGISTRATION', 'CE - TRANSFER', 'CE - PARKING AND TOLL', 'CE - NOTARIAL EXPENSE',
   'CE - TRANSFER EXPENSE', 'CE - RENEWAL EXPENSE',
   'NCE - DETAILING SUPPLIES', 'NCE - TRANSPORTATION', 'NCE - DELIVERY/COURIER',
   'NCE - FACILITATION (SOP) / VERIFICATION', 'NCE - TAXES AND LICENSES', 'NCE - LICENSES AND PERMIT',
   'NCE - MEALS', 'NCE - REPRESENTATION', 'NCE - CLEANING SUPPLIES', 'NCE - ADMIN & OFFICE SUPPLIES',
   'NCE - DRINKING WATER SUPPLIES', 'NCE - ASSOCIATION DUES', 'NCE - MARKETING EXPENSE',
   'NCE - BANKING FEE / GCASH FEE', 'NCE - COMMUNICATION', 'NCE - REPAIR AND MAINTENANCE',
   'NCE - LEASEHOLD IMPROVEMENTS', 'NCE - ENTERTAINMENT EXPENSE', 'NCE - OTHER SALARIES / BONUSES'))),
 replenishment_sequence = 15,
 config_version = config_version + 1, last_synced_at = null, refresh_until = null, refresh_token = null, sync_error = null
where id = 'selling';

-- --------------------------------------------------------------- fund letters
-- The voucher numbers of these funds are DOC-0001, ADM-0001 and SEL-0001 (the sheets and the paper forms carry them).
-- A fund made later under one of these names gets its letters too; an existing fund is renamed only while it has
-- no voucher, so a number already printed never changes.
create function public.known_fund_code(p_name text) returns text
language sql immutable set search_path = public as $$
  select case
    when p_name ~* '\mdocs?\M' then 'DOC'
    when p_name ~* '\madmin\M' and p_name ~* '\mbank\M' then 'ADM'
    when p_name ~* '\mselling\M' then 'SEL'
  end;
$$;
revoke execute on function public.known_fund_code(text) from public, anon, authenticated;

create or replace function public.fund_code_default() returns trigger
language plpgsql security definer set search_path = public as $$
declare known text := public.known_fund_code(new.name);
begin
  if new.code is null and known is not null and not exists (select 1 from public.funds where code = known and id <> new.id) then
    new.code := known;
  end if;
  if new.code is null then
    new.code := public.derive_fund_code(new.name, new.id);
  end if;
  return new;
end $$;

do $$
declare f record; known text;
begin
  for f in select id, name, code from public.funds order by created_at, id loop
    known := public.known_fund_code(f.name);
    if known is not null and f.code <> known
       and not exists (select 1 from public.vouchers v where v.fund_id = f.id)
       and not exists (select 1 from public.funds x where x.code = known) then
      update public.funds set code = known where id = f.id;
    end if;
  end loop;
end $$;

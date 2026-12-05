-- Phase 72: receipts are read by themselves, once, in the background.
--
-- When a liquidation is submitted (website or Telegram), the first photo of each expense goes into a queue. The app
-- reads the queue one photo at a time, paced under the reading service's limits, and keeps the answer. The custodian
-- opens the review already filled in (marked "read from photo") and only checks it. Nothing here blocks a submission:
-- if a photo cannot be read, the custodian types it, as before.
--
--  * Each photo is read once (the photo path is unique). Receipts already in the app before this change are never
--    read again; only photos submitted from now on.
--  * Extra pictures of the same receipt are not read; they are for the custodian's eyes.
--  * supplier_memory: a supplier's TIN and tag as a custodian last confirmed them, so a TIN the reader misreads is
--    replaced by the one the team already checked.

create table public.receipt_reads (
  id bigint generated always as identity primary key,
  liquidation_id uuid not null references public.liquidations(id) on delete cascade,
  item_id uuid not null,
  fund_id uuid not null references public.funds(id),
  receipt_path text not null unique,
  status text not null default 'pending' check (status in ('pending', 'reading', 'done', 'failed')),
  attempts int not null default 0,
  not_before timestamptz not null default now(),
  started_at timestamptz,
  read_at timestamptz,
  model text,
  result jsonb,
  error text check (char_length(error) <= 300),
  created_at timestamptz not null default now()
);
create index receipt_reads_due on public.receipt_reads(not_before) where status = 'pending';
create index receipt_reads_liquidation on public.receipt_reads(liquidation_id);
alter table public.receipt_reads enable row level security;
revoke all on public.receipt_reads from public, anon, authenticated;
grant select, insert, update, delete on public.receipt_reads to service_role;
grant usage on sequence public.receipt_reads_id_seq to service_role;

-- Submitting a liquidation queues its photos (the first photo of each expense; only pictures the reader can open).
create function public.queue_receipt_reads() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'submitted' and old.status is distinct from 'submitted' then
    insert into public.receipt_reads(liquidation_id, item_id, fund_id, receipt_path)
    select new.id, i.id, new.fund_id, i.receipt_path
    from public.liquidation_items i
    where i.liquidation_id = new.id and i.receipt_path ~* '\.(jpe?g|png|webp)$'
    on conflict (receipt_path) do nothing;
  end if;
  return new;
end $$;
create trigger liquidations_queue_receipt_reads after update of status on public.liquidations
  for each row execute function public.queue_receipt_reads();

-- The next photo to read, one at a time. A read that stopped halfway (the server restarted) is picked up again.
create function public.claim_receipt_read() returns setof public.receipt_reads
language plpgsql security definer set search_path = public as $$
declare picked public.receipt_reads;
begin
  perform pg_advisory_xact_lock(hashtextextended('receipt-reads', 0));
  update public.receipt_reads set status = 'pending' where status = 'reading' and started_at < now() - interval '5 minutes';
  select * into picked from public.receipt_reads
  where status = 'pending' and not_before <= now()
  order by not_before, id limit 1 for update skip locked;
  if not found then return; end if;
  update public.receipt_reads set status = 'reading', attempts = attempts + 1, started_at = now()
  where id = picked.id returning * into picked;
  return next picked;
end $$;
revoke execute on function public.claim_receipt_read() from public, anon, authenticated;
grant execute on function public.claim_receipt_read() to service_role;

-- The tags the reader may choose from for a fund: the fund's own list (database-only funds) or its workbook's tags.
create function public.receipt_read_tags(p_fund uuid) returns text[]
language plpgsql stable security definer set search_path = public as $$
declare workbook public.sheet_workbooks;
begin
  if exists (select 1 from public.funds f where f.id = p_fund and not f.sheet_ledger) then
    return coalesce((select array_agg(t.tag order by t.position) from public.fund_expense_tags t where t.fund_id = p_fund), '{}');
  end if;
  select * into workbook from public.sheet_workbooks where fund_id = p_fund order by enabled desc, id limit 1;
  if not found then return '{}'; end if;
  return array(
    select distinct btrim(tag) from (
      select value as tag from jsonb_array_elements(workbook.catalog) tabs(tab)
      cross join lateral jsonb_array_elements_text(coalesce(tab->'expenseTags', '[]'))
      where (tab->>'sheetId')::int = workbook.active_sheet_id
      union all
      select category from public.sheet_expenses where book_id = workbook.id
    ) known where btrim(tag) <> '' order by btrim(tag)
  );
end $$;
revoke execute on function public.receipt_read_tags(uuid) from public, anon, authenticated;
grant execute on function public.receipt_read_tags(uuid) to service_role;

-- A supplier's TIN and tag as a custodian last confirmed them in this fund (approved liquidations only).
-- The key ignores case, spaces and punctuation, so "Golden Arches Development Corp." and "GOLDEN ARCHES DEVELOPMENT
-- CORP" are the same supplier.
create function public.supplier_key(p_supplier text) returns text
language sql immutable set search_path = public as $$
  select upper(regexp_replace(coalesce(p_supplier, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

create function public.supplier_memory(p_fund uuid) returns table(supplier_key text, supplier text, tin text, tag text)
language sql stable security definer set search_path = public as $$
  select distinct on (public.supplier_key(r.supplier)) public.supplier_key(r.supplier), r.supplier, r.tin, r.tag
  from public.liquidation_receipt_lines r
  join public.liquidations l on l.id = r.liquidation_id and l.status = 'approved' and l.fund_id = p_fund
  where public.supplier_key(r.supplier) not in ('', 'NA') and length(regexp_replace(r.tin, '\D', '', 'g')) >= 9
  order by public.supplier_key(r.supplier), l.reviewed_at desc nulls last;
$$;
revoke execute on function public.supplier_memory(uuid) from public, anon, authenticated;
grant execute on function public.supplier_memory(uuid) to service_role;

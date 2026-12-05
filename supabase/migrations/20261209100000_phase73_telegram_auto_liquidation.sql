-- Phase 73: a Telegram liquidation files itself.
--
-- The person sends all their receipt photos (one by one or as an album) with a few words, for example
-- "gas 450, hose 300, bolt 120" under an album of three photos. Two minutes after the last photo, when every receipt
-- has words and an amount, the bot files the liquidation by itself and sends one summary with an Undo button that
-- works for ten minutes. Nothing changes about the checks: it is filed by the same functions as the Submit button.

alter table public.telegram_liq_drafts
  add column last_photo_at timestamptz,
  -- when the bot asked, once, for what was missing instead of filing (it does not ask again on its own)
  add column auto_asked_at timestamptz,
  -- when it was filed, by itself or with Submit; Undo works for ten minutes after this
  add column filed_at timestamptz;
create index telegram_liq_drafts_due on public.telegram_liq_drafts(last_photo_at)
  where status = 'draft' and auto_asked_at is null and filed_at is null;

alter table public.telegram_liq_lines
  add column media_group_id text check (media_group_id is null or char_length(media_group_id) <= 64),
  add column message_id bigint;

-- An album: its photos arrive one by one, and its caption sits on one of them. The first photo to arrive makes the
-- row (so the bot says "received" once per album); the caption is kept here and shared out over the photos in order.
create table public.telegram_liq_groups (
  draft_id uuid not null references public.telegram_liq_drafts(id) on delete cascade,
  media_group_id text not null check (char_length(media_group_id) <= 64),
  caption text not null default '' check (char_length(caption) <= 1000),
  caption_message_id bigint,
  primary key (draft_id, media_group_id)
);
alter table public.telegram_liq_groups enable row level security;
revoke all on public.telegram_liq_groups from public, anon, authenticated;
grant all on public.telegram_liq_groups to service_role;

-- Undo, within ten minutes of filing, before anyone reviewed it: the liquidation goes back to a draft and the chat
-- picks it up again, with its receipts, so the person can fix it and file again.
create function public.telegram_undo_liquidation(p_user uuid, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare d public.telegram_liq_drafts; l public.liquidations;
begin
  perform public.telegram_act_as(p_user);
  select * into d from public.telegram_liq_drafts
  where liquidation_id = p_id and profile_id = p_user and status = 'submitted' order by filed_at desc nulls last limit 1 for update;
  if not found then raise exception 'Hindi na ito ma-undo.'; end if;
  if d.filed_at is null or d.filed_at < now() - interval '10 minutes' then
    raise exception 'Lampas na sa 10 minuto. Hilingin sa custodian na ibalik ito sa iyo kung may aayusin.';
  end if;
  select * into l from public.liquidations where id = p_id for update;
  if not found or l.status <> 'submitted' or l.reviewed_by is not null or l.receipt_reviewed_by is not null then
    raise exception 'Sinusuri na ito ng custodian, kaya hindi na ma-undo.';
  end if;
  if exists (select 1 from public.telegram_liq_drafts o where o.chat_id = d.chat_id and o.id <> d.id
             and o.status in ('choosing', 'draft', 'editing_particulars', 'editing_amount', 'editing_department', 'adding_photo', 'splitting')) then
    raise exception 'May iba kang liquidation na ginagawa. Tapusin o i-/cancel muna iyon.';
  end if;
  update public.liquidations set status = 'draft' where id = p_id;
  -- back in the chat, waiting for the person (it does not file itself again until they add a photo)
  update public.telegram_liq_drafts set status = 'draft', filed_at = null, auto_asked_at = now(), updated_at = now() where id = d.id;
end $$;
revoke execute on function public.telegram_undo_liquidation(uuid, uuid) from public, anon, authenticated;
grant execute on function public.telegram_undo_liquidation(uuid, uuid) to service_role;

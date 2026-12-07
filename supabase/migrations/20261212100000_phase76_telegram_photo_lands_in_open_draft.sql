-- Phase 76: a receipt photo sent in the Telegram chat is only kept in a draft that is still open.
--
-- B-0074 was filed through the bot with one receipt out of three. The three photos arrived together and each found
-- no draft yet; the first opened one, the other two failed on the chat's one-open-draft rule and were never kept (had
-- the timing differed, each would have cancelled the draft before it and been saved where nobody looks). The bot now
-- joins the open draft instead (src/lib/telegram/liquidation-store.ts). This makes the database refuse what is left:
-- a photo saved into a draft that was cancelled or filed while the photo was on its way is refused, so the bot tells
-- the person instead of keeping it where nobody will ever see it.

create function public.telegram_liq_lines_open_draft() returns trigger
language plpgsql set search_path = public as $$
begin
  -- the share lock holds the draft open until this photo is saved, so Submit or Cancel waits for it
  perform 1 from public.telegram_liq_drafts d
  where d.id = new.draft_id
    and d.status in ('choosing', 'draft', 'editing_particulars', 'editing_amount', 'editing_department', 'adding_photo', 'splitting')
  for share;
  if not found then
    raise exception 'telegram_liq_draft_closed';
  end if;
  return new;
end $$;
revoke execute on function public.telegram_liq_lines_open_draft() from public, anon, authenticated;

create trigger telegram_liq_lines_open_draft before insert on public.telegram_liq_lines
for each row execute function public.telegram_liq_lines_open_draft();

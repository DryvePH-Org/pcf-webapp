-- Phase 70: the approver has 24 hours to approve a replenishment, and can do it from Telegram.
--
-- When Accounting approves, the replenishment gets a deadline 24 hours later. Once it passes, the app reminds the
-- approver every hour (not at night) and, 48 hours after Accounting's approval, tells the administrators once. The
-- reminders are sent by the app; this migration keeps the deadline, a log of what was sent, and the Telegram path.

-- The deadline, set when Accounting approves. Replenishments already waiting for the approver start their 24 hours now.
alter table public.replenishments add column approver_due_at timestamptz;

create function public.replenishment_set_approver_due() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status = 'accounting_approved' and old.status is distinct from 'accounting_approved' then
    new.approver_due_at := now() + interval '24 hours';
  end if;
  return new;
end $$;
create trigger replenishments_approver_due before update of status on public.replenishments
  for each row execute function public.replenishment_set_approver_due();

update public.replenishments set approver_due_at = now() + interval '24 hours'
  where status = 'accounting_approved' and approver_due_at is null;

-- What was sent, so a reminder goes out at most once an hour and the administrators are told only once.
create table public.replenishment_nudges (
  id bigint generated always as identity primary key,
  replenishment_id uuid not null references public.replenishments(id) on delete cascade,
  kind text not null check (kind in ('approver', 'admin')),
  sent_at timestamptz not null default now()
);
create index replenishment_nudges_lookup on public.replenishment_nudges(replenishment_id, kind, sent_at desc);
alter table public.replenishment_nudges enable row level security;
revoke all on public.replenishment_nudges from public, anon, authenticated;
grant select, insert on public.replenishment_nudges to service_role;
grant usage on sequence public.replenishment_nudges_id_seq to service_role;

-- After Reject on Telegram the bot waits for the reason; this remembers what the next message answers.
create table public.telegram_pending_reasons (
  chat_id bigint primary key,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null check (kind in ('replenishment')),
  target uuid not null,
  created_at timestamptz not null default now()
);
alter table public.telegram_pending_reasons enable row level security;
revoke all on public.telegram_pending_reasons from public, anon, authenticated;
grant select, insert, update, delete on public.telegram_pending_reasons to service_role;

-- The approver's decision, made as the linked person. This calls the same function the website calls, so every
-- rule applies: the right fund, an independent approver, Accounting first, a reason to reject.
create function public.telegram_decide_replenishment(p_user uuid, p_id uuid, p_approve boolean, p_note text default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  perform 1 from public.profiles pr where pr.id = p_user and pr.is_active;
  if not found then raise exception 'That account is not active'; end if;
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform public.approve_replenishment(p_id, p_approve, p_note);
end $$;
revoke execute on function public.telegram_decide_replenishment(uuid, uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.telegram_decide_replenishment(uuid, uuid, boolean, text) to service_role;

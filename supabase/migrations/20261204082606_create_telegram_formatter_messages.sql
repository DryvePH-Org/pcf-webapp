create table if not exists public.telegram_formatter_messages (
  id bigint generated always as identity primary key,
  chat_id bigint not null,
  message_id bigint not null,
  update_id bigint,
  is_edit boolean not null default false,
  from_id bigint,
  from_name text,
  from_username text,
  is_bot boolean not null default false,
  text text,
  photo_file_id text,
  document_file_id text,
  document_file_name text,
  media_group_id text,
  reply_to_message_id bigint,
  msg_date timestamptz,
  received_at timestamptz not null default now(),
  raw jsonb not null,
  unique (chat_id, message_id)
);
create index if not exists telegram_formatter_messages_chat_recv_idx on public.telegram_formatter_messages (chat_id, received_at desc);
alter table public.telegram_formatter_messages enable row level security;
revoke all on public.telegram_formatter_messages from anon, authenticated;

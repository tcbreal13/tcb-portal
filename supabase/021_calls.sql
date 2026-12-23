-- 021: Phone calls answered by the receptionist service (Abby). Each message or transcript is emailed to calls@tcbbuilder.com.
-- Builder-only from end to end: no client, architect, consultant or vendor can read any of it, even when a call is matched to their job.

create table if not exists calls (
  id uuid primary key default gen_random_uuid(),
  resend_id text unique,
  received_at timestamptz not null default now(),
  from_addr text not null default '',
  subject text not null default '',
  body text not null default '',                 -- the message and transcript as received
  attachments text[] not null default '{}',      -- file names only; the files stay in Resend
  status text not null default 'new' check (status in ('new', 'read', 'failed')), -- failed = Claude couldn't read it
  same_call_as uuid references calls (id) on delete cascade,                      -- a second email about a call already listed
  caller_name text not null default '',
  caller_phone text not null default '',
  caller_email text not null default '',
  company text not null default '',
  project_id uuid references projects (id) on delete set null,
  summary text not null default ''
);
create index if not exists calls_received_idx on calls (received_at desc);

-- What each call leaves Tim to do. Open until ticked off.
create table if not exists call_items (
  id uuid primary key default gen_random_uuid(),
  call_id uuid not null references calls (id) on delete cascade,
  kind text not null check (kind in ('callback', 'todo')),
  title text not null check (length(title) between 1 and 300),
  urgent boolean not null default false,
  due_date date,
  done boolean not null default false,
  done_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists call_items_open_idx on call_items (done, created_at);
create index if not exists call_items_call_idx on call_items (call_id);

-- One row per daily summary sent, so a repeated run never sends it twice.
create table if not exists call_digests (
  digest_date date primary key,
  sent_at timestamptz not null default now()
);

alter table calls enable row level security;
alter table call_items enable row level security;
alter table call_digests enable row level security;

drop policy if exists "calls: builder" on calls;
create policy "calls: builder" on calls for all using (is_builder()) with check (is_builder());
drop policy if exists "call_items: builder" on call_items;
create policy "call_items: builder" on call_items for all using (is_builder()) with check (is_builder());
drop policy if exists "call_digests: builder" on call_digests;
create policy "call_digests: builder" on call_digests for all using (is_builder()) with check (is_builder());

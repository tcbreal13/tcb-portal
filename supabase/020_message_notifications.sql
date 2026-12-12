-- 020: Message notifications, suggested replies and reply to-dos.
-- When someone other than TCB posts on a job thread, the portal emails the builder, has Claude draft a reply to
-- review, and puts "Reply to ..." on the builder's to-do list. Drafts are builder-only: clients never see them.

create table if not exists message_drafts (
  message_id uuid primary key references messages (id) on delete cascade,
  project_id uuid not null references projects (id) on delete cascade,
  body text not null default '',          -- Claude's suggested reply ('' if drafting failed)
  note text,                              -- anything to check before sending
  state text not null default 'pending' check (state in ('pending', 'sent', 'dismissed', 'superseded')),
  todo_id uuid references todos (id) on delete set null,
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists message_drafts_project_idx on message_drafts (project_id, state, created_at desc);

alter table message_drafts enable row level security;
drop policy if exists "message_drafts: builder" on message_drafts;
create policy "message_drafts: builder" on message_drafts for all using (is_builder()) with check (is_builder());

-- Private to-dos: only TCB sees them (used for "reply to this message" reminders, on any job).
alter table todos add column if not exists private boolean not null default false;
drop policy if exists "todos: read" on todos;
create policy "todos: read" on todos for select using (can_see(project_id, 'predev') and (not private or is_builder()));

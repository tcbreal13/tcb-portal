-- 022: Meeting notes per job, shown under Daily logs. Filled from Pocket recording summaries.
-- Administrator (builder) only from end to end: recordings are candid, so no client, architect, consultant or vendor can read them.

create table if not exists meeting_notes (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects (id) on delete cascade,
  meeting_date date not null,
  meeting_time text not null default '',          -- as recorded, e.g. "11:02 AM"
  duration text not null default '',              -- e.g. "40m"
  title text not null check (length(title) between 1 and 300),
  summary text not null default '',               -- light markdown: "## " headings, "- " bullets, **bold**
  action_items jsonb not null default '[]',       -- [{ "title": "...", "who": "Assigned to ..." }]
  source text not null default 'pocket',
  source_id text unique,                          -- Pocket recording id, so a repeated sweep never files a note twice
  source_url text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists meeting_notes_project_idx on meeting_notes (project_id, meeting_date desc);

alter table meeting_notes enable row level security;
drop policy if exists "meeting_notes: builder" on meeting_notes;
create policy "meeting_notes: builder" on meeting_notes for all using (is_builder()) with check (is_builder());

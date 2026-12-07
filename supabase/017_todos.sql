-- 017: To-do lists for pre-development jobs. One list per person on the job (TCB, client, architect, consultants).
-- Everyone who can see Pre-development sees every list. Tim adds and edits items; each person ticks off their own.

create table if not exists todos (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects (id) on delete cascade,
  assignee_id uuid not null references profiles (id) on delete cascade,
  title text not null check (length(title) between 1 and 300),
  due_date date,
  done boolean not null default false,
  done_at timestamptz,
  done_by uuid references profiles (id) on delete set null,
  created_by uuid references profiles (id) on delete set null,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists todos_project_idx on todos (project_id, assignee_id, done, due_date);

alter table todos enable row level security;
drop policy if exists "todos: read" on todos;
create policy "todos: read" on todos for select using (can_see(project_id, 'predev'));
drop policy if exists "todos: builder write" on todos;
create policy "todos: builder write" on todos for all using (is_builder()) with check (is_builder());

-- A person may only tick (or un-tick) their own items; nothing else about the item changes.
create or replace function set_todo_done(t uuid, d boolean)
returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update todos set done = d, done_at = case when d then now() end, done_by = case when d then auth.uid() end
   where id = t and (is_builder() or assignee_id = auth.uid());
  get diagnostics n = row_count;
  return n > 0;
end $$;

-- Who is on this job, for the list headings: TCB (builders) plus every member. Only for people who can see Pre-development.
create or replace function project_people(p uuid)
returns table (user_id uuid, full_name text, member_role text)
language sql stable security definer set search_path = public as $$
  select pr.id, pr.full_name, 'builder'::text from profiles pr where pr.role = 'builder' and can_see(p, 'predev')
  union all
  select pr.id, pr.full_name, m.member_role from project_members m join profiles pr on pr.id = m.user_id
   where m.project_id = p and pr.role <> 'builder' and can_see(p, 'predev');
$$;
revoke all on function set_todo_done(uuid, boolean) from public, anon;
revoke all on function project_people(uuid) from public, anon;
grant execute on function set_todo_done(uuid, boolean) to authenticated;
grant execute on function project_people(uuid) to authenticated;

-- Email tracking: when the request went out, and the last reminder (sent every 3 days until the item is ticked off).
alter table todos add column if not exists notified_at timestamptz;
alter table todos add column if not exists last_reminded_at timestamptz;
alter table todos add column if not exists reminder_count int not null default 0;

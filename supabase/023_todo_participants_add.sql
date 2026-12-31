-- 023: Everyone on a pre-development job can add to-do items, not only Tim.
-- A participant may add an item to any list on a job they can see (their own, TCB's, or another participant's),
-- and may remove an item they added themselves while it is still open. Private items stay TCB-only.

drop policy if exists "todos: member add" on todos;
create policy "todos: member add" on todos for insert
  with check (
    can_see(project_id, 'predev')
    and created_by = auth.uid()
    and not private
    and not done
    and exists (select 1 from project_people(project_id) pp where pp.user_id = assignee_id)
  );

drop policy if exists "todos: creator remove" on todos;
create policy "todos: creator remove" on todos for delete
  using (can_see(project_id, 'predev') and created_by = auth.uid() and not done and not private);

-- 018: Priority on to-dos (high / medium / low). Lists sort high first; the emails show it.
alter table todos add column if not exists priority text not null default 'medium';
alter table todos drop constraint if exists todos_priority_check;
alter table todos add constraint todos_priority_check check (priority in ('high', 'medium', 'low'));

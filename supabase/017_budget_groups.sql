-- Separate budgets within one job (e.g. "Phase 1 – Exterior", "Phase 2 – Interior").
-- Budget lines and pay applications that share a budget_group are shown as their own
-- schedule of values and billing sections, each with its own totals.
-- Blank = the job has a single budget, as before.
alter table budget_lines add column if not exists budget_group text not null default '';
alter table pay_apps add column if not exists budget_group text not null default '';

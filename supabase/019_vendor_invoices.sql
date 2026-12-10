-- 019: Vendor invoices on pre-development jobs.
-- Consultants, architects and vendors submit each invoice against the job it belongs to; TCB pays from what is submitted here.
-- A vendor sees only their own invoices. Clients never see them. Tim reviews, approves, marks paid or sends back.

-- New member tier: vendor (no client sections by default; Invoices and Messages only).
alter table project_members drop constraint if exists project_members_role_check;
alter table project_members add constraint project_members_role_check check (member_role in ('client', 'architect', 'consultant', 'vendor'));
alter table invite_jobs drop constraint if exists invite_jobs_member_role_check;
alter table invite_jobs add constraint invite_jobs_member_role_check check (member_role in ('client', 'architect', 'consultant', 'vendor'));

-- May the signed-in person submit an invoice on this job? Non-client members of a pre-development job.
create or replace function can_invoice(p uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from project_members m join projects pr on pr.id = m.project_id
     where m.project_id = p and m.user_id = auth.uid()
       and m.member_role in ('architect', 'consultant', 'vendor')
       and 'Pre-Development' = any(pr.project_types)
  );
$$;
revoke all on function can_invoice(uuid) from public, anon;
grant execute on function can_invoice(uuid) to authenticated;

create table if not exists vendor_invoices (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references projects (id) on delete cascade,
  vendor_id uuid references profiles (id) on delete set null,   -- null when Tim logs an invoice that arrived by email
  vendor_name text not null default '',                         -- company / payee as it should read on the cheque
  invoice_number text not null check (length(invoice_number) between 1 and 60),
  invoice_date date not null default current_date,
  amount numeric(12,2) not null check (amount > 0),
  description text not null default '',
  storage_path text,                                            -- vendor-invoices bucket; null only for invoices Tim logs without a file
  file_name text not null default '',
  status text not null default 'submitted' check (status in ('submitted', 'approved', 'paid', 'returned')),
  status_note text not null default '',                         -- why it was sent back, or a note to the vendor
  paid_date date,
  paid_note text not null default '',                           -- cheque no., Zelle, wire…
  reviewed_by uuid references profiles (id) on delete set null,
  reviewed_at timestamptz,
  submitted_by uuid references profiles (id) on delete set null,
  submitted_at timestamptz not null default now()
);
create index if not exists vendor_invoices_project_idx on vendor_invoices (project_id, status, submitted_at desc);
-- The same invoice number can't be submitted twice by the same vendor on the same job.
create unique index if not exists vendor_invoices_no_dupes
  on vendor_invoices (project_id, coalesce(vendor_id::text, lower(vendor_name)), lower(invoice_number));

alter table vendor_invoices enable row level security;

drop policy if exists "vendor_invoices: read own" on vendor_invoices;
create policy "vendor_invoices: read own" on vendor_invoices for select using (is_builder() or vendor_id = auth.uid());
drop policy if exists "vendor_invoices: builder write" on vendor_invoices;
create policy "vendor_invoices: builder write" on vendor_invoices for all using (is_builder()) with check (is_builder());
-- A vendor may only add their own invoice, as "submitted", on a job they may invoice. They can't edit it afterwards.
drop policy if exists "vendor_invoices: vendor submit" on vendor_invoices;
create policy "vendor_invoices: vendor submit" on vendor_invoices for insert
  with check (vendor_id = auth.uid() and submitted_by = auth.uid() and status = 'submitted'
              and paid_date is null and reviewed_by is null and can_invoice(project_id));
-- …and may withdraw it only while it is still waiting for review.
drop policy if exists "vendor_invoices: vendor withdraw" on vendor_invoices;
create policy "vendor_invoices: vendor withdraw" on vendor_invoices for delete
  using (vendor_id = auth.uid() and status = 'submitted');

-- Files: private bucket, paths are "<project_id>/<user_id>/<file>" (Tim's own uploads go under "<project_id>/builder/").
insert into storage.buckets (id, name, public, file_size_limit)
values ('vendor-invoices', 'vendor-invoices', false, 52428800)
on conflict (id) do nothing;

drop policy if exists "storage: vendor invoices builder" on storage.objects;
create policy "storage: vendor invoices builder" on storage.objects for all
  using (bucket_id = 'vendor-invoices' and is_builder())
  with check (bucket_id = 'vendor-invoices' and is_builder());
drop policy if exists "storage: vendor invoices read own" on storage.objects;
create policy "storage: vendor invoices read own" on storage.objects for select
  using (bucket_id = 'vendor-invoices' and (storage.foldername(name))[2] = auth.uid()::text);
drop policy if exists "storage: vendor invoices upload own" on storage.objects;
create policy "storage: vendor invoices upload own" on storage.objects for insert
  with check (bucket_id = 'vendor-invoices' and (storage.foldername(name))[2] = auth.uid()::text
              and can_invoice((storage.foldername(name))[1]::uuid));
drop policy if exists "storage: vendor invoices remove own" on storage.objects;
create policy "storage: vendor invoices remove own" on storage.objects for delete
  using (bucket_id = 'vendor-invoices' and (storage.foldername(name))[2] = auth.uid()::text and owner = auth.uid());

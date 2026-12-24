-- Leaks an owner has set aside, with why. Deleting the row brings the leak back.
create table dismissals (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  finding_key text not null check (length(finding_key) between 1 and 200),
  reason text not null check (reason in ('handled', 'wrong', 'not_worth_it')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  unique (business_id, finding_key)
);
alter table dismissals enable row level security;
create policy dismissals_read on dismissals for select to authenticated using (is_member(business_id));
create policy dismissals_insert on dismissals for insert to authenticated with check (is_member(business_id));
create policy dismissals_delete on dismissals for delete to authenticated using (is_member(business_id));
revoke all on dismissals from anon, authenticated;
grant select, insert, delete on dismissals to authenticated;

-- How to reach a supplier, so "order more" can come with a phone number and an email to send.
alter table suppliers add column order_email text check (order_email is null or length(order_email) <= 254);
alter table suppliers add column order_phone text check (order_phone is null or length(order_phone) <= 40);

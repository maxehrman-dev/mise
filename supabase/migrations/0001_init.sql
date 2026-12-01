-- Mise schema. Money is bigint cents. Time is timestamptz (UTC).
-- Every business-owned table has business_id and row-level security.


create table businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 200),
  timezone text not null,
  data_complete_through timestamptz,
  settings jsonb not null default '{}'::jsonb,
  is_sample boolean not null default false,
  created_at timestamptz not null default now()
);

create table memberships (
  business_id uuid not null references businesses(id) on delete cascade,
  user_id uuid not null,
  role text not null default 'owner' check (role in ('owner', 'manager')),
  created_at timestamptz not null default now(),
  primary key (business_id, user_id)
);
create index memberships_user on memberships(user_id);

-- Membership check used by every policy. Security definer so it can read
-- memberships without recursing through memberships' own policy.
create or replace function is_member(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from memberships m where m.business_id = b and m.user_id = auth.uid())
$$;

create table locations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  source text not null,
  external_id text not null,
  name text not null,
  unique (business_id, source, external_id)
);

create table connections (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  provider text not null check (provider in ('square', 'invoices_csv')),
  status text not null check (status in ('connected', 'revoked', 'error', 'disconnected')),
  external_merchant_id text,
  scopes text[] not null default '{}',
  last_synced_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (business_id, provider)
);

-- Encrypted OAuth tokens. RLS on, no policies, no grants: signed-in users can never read this.
create table connection_secrets (
  connection_id uuid primary key references connections(id) on delete cascade,
  business_id uuid not null references businesses(id) on delete cascade,
  access_token_enc text not null,
  refresh_token_enc text,
  expires_at timestamptz,
  updated_at timestamptz not null default now()
);

create table sync_runs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  connection_id uuid references connections(id) on delete set null,
  provider text not null,
  status text not null check (status in ('running', 'succeeded', 'partial', 'failed', 'cancelled')),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  watermark timestamptz,
  counts jsonb not null default '{}'::jsonb,
  error text
);
create index sync_runs_business on sync_runs(business_id, started_at desc);

create table catalog_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  source text not null,
  external_id text not null,
  name text not null,
  category text not null default 'Other',
  current_price_cents bigint check (current_price_cents >= 0),
  variation_ids text[] not null default '{}', -- Square line items point at variations
  is_deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (business_id, source, external_id)
);

create table customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  source text not null,
  external_id text not null,
  display_name text not null default '',
  phone_e164 text check (phone_e164 is null or phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  sms_consent text not null default 'none' check (sms_consent in ('granted', 'none', 'revoked')),
  sms_consent_at timestamptz,
  sms_consent_source text,
  created_at timestamptz not null default now(),
  unique (business_id, source, external_id),
  check (sms_consent <> 'granted' or (sms_consent_at is not null and sms_consent_source is not null))
);
create index customers_phone on customers(business_id, phone_e164);

create table orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  location_id uuid not null references locations(id) on delete cascade,
  source text not null,
  external_id text not null,
  state text not null check (state in ('completed', 'canceled')),
  closed_at timestamptz not null,
  customer_id uuid references customers(id) on delete set null,
  tax_cents bigint not null default 0,
  tip_cents bigint not null default 0,
  sync_run_id uuid,
  unique (business_id, source, external_id)
);
create index orders_business_time on orders(business_id, closed_at);
create index orders_customer on orders(business_id, customer_id, closed_at);

create table order_line_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  order_id uuid not null references orders(id) on delete cascade,
  external_uid text not null,
  catalog_item_id uuid references catalog_items(id) on delete set null,
  name_at_sale text not null,
  category_at_sale text not null default 'Other',
  quantity integer not null check (quantity > 0),
  base_price_cents bigint not null check (base_price_cents >= 0),
  gross_cents bigint not null check (gross_cents >= 0),
  discount_cents bigint not null default 0 check (discount_cents >= 0),
  discount_name text,
  net_cents bigint not null,
  unique (order_id, external_uid),
  check (net_cents = gross_cents - discount_cents)
);
create index line_items_business on order_line_items(business_id, catalog_item_id);

create table refunds (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  order_id uuid not null references orders(id) on delete cascade,
  line_item_id uuid references order_line_items(id) on delete cascade,
  source text not null,
  external_id text not null,
  quantity integer not null default 0 check (quantity >= 0),
  amount_cents bigint not null check (amount_cents > 0),
  refunded_at timestamptz not null,
  unique (business_id, source, external_id)
);

create table team_members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  source text not null,
  external_id text not null,
  display_name text not null,
  unique (business_id, source, external_id)
);

create table shifts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  location_id uuid not null references locations(id) on delete cascade,
  team_member_id uuid not null references team_members(id) on delete cascade,
  source text not null,
  external_id text not null,
  start_at timestamptz not null,
  end_at timestamptz not null,
  hourly_wage_cents bigint not null check (hourly_wage_cents >= 0),
  unique (business_id, source, external_id),
  check (end_at > start_at)
);
create index shifts_business_time on shifts(business_id, start_at);

create table suppliers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now()
);
create unique index suppliers_name on suppliers(business_id, lower(name));

create table invoice_uploads (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  supplier_id uuid references suppliers(id) on delete set null,
  file_name text not null,
  file_sha256 text not null,
  row_count integer not null,
  column_map jsonb not null,
  uploaded_by uuid,
  created_at timestamptz not null default now(),
  unique (business_id, file_sha256)
);

create table invoice_lines (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  upload_id uuid references invoice_uploads(id) on delete cascade,
  supplier_id uuid not null references suppliers(id) on delete cascade,
  invoice_number text not null,
  invoice_date date not null,
  supplier_sku text not null,
  description text not null,
  quantity_milli bigint not null check (quantity_milli > 0),
  unit text not null,
  pack_count integer not null default 1 check (pack_count > 0),
  pack_size_milli bigint not null default 1000 check (pack_size_milli > 0),
  pack_unit text not null default 'each',
  line_total_cents bigint not null check (line_total_cents >= 0),
  fingerprint text not null,
  unique (business_id, fingerprint)
);
create index invoice_lines_sku on invoice_lines(business_id, supplier_id, supplier_sku, invoice_date);

create table ingredient_mappings (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  supplier_id uuid not null references suppliers(id) on delete cascade,
  supplier_sku text not null,
  kind text not null check (kind in ('ingredient', 'finished_good', 'not_menu')),
  catalog_item_id uuid references catalog_items(id) on delete cascade,
  usage_milli bigint,
  usage_unit text,
  perishable boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now(),
  check (kind = 'not_menu' or catalog_item_id is not null),
  check (kind <> 'ingredient' or (usage_milli > 0 and usage_unit is not null))
);
create unique index ingredient_mappings_unique on ingredient_mappings(business_id, supplier_id, supplier_sku, coalesce(catalog_item_id, '00000000-0000-0000-0000-000000000000'::uuid));

create table actions (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  kind text not null check (kind in ('winback', 'end_promo', 'schedule_change', 'price_change', 'order_change')),
  finding_key text not null,
  finding_snapshot jsonb not null,
  status text not null check (status in ('approved', 'sent', 'cancelled')),
  payload jsonb not null default '{}'::jsonb,
  approved_by uuid not null,
  approved_at timestamptz not null,
  created_at timestamptz not null default now()
);
-- One open action per finding: a double tap on "Approve fix" is a no-op.
create unique index actions_one_open on actions(business_id, finding_key) where status <> 'cancelled';

create table action_messages (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  action_id uuid not null references actions(id) on delete cascade,
  customer_id uuid not null references customers(id) on delete cascade,
  body text,
  status text not null check (status in ('stubbed', 'queued', 'sent', 'failed', 'skipped')),
  skip_reason text,
  provider_id text,
  scheduled_for timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (action_id, customer_id)
);

create table recoveries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  action_id uuid not null references actions(id) on delete cascade,
  customer_id uuid not null references customers(id) on delete cascade,
  order_id uuid not null references orders(id) on delete cascade,
  amount_cents bigint not null check (amount_cents >= 0),
  visited_at timestamptz not null,
  attributed_at timestamptz not null default now(),
  unique (order_id)
);

create table explanations (
  business_id uuid not null references businesses(id) on delete cascade,
  finding_hash text not null,
  text text not null,
  source text not null check (source in ('ai', 'template')),
  model text,
  created_at timestamptz not null default now(),
  primary key (business_id, finding_hash)
);

create table rate_limits (
  key text not null,
  window_start timestamptz not null,
  count integer not null default 0,
  primary key (key, window_start)
);

create table audit_log (
  id bigint generated always as identity primary key,
  business_id uuid not null references businesses(id) on delete cascade,
  actor_kind text not null check (actor_kind in ('user', 'system')),
  actor_id uuid,
  event text not null,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_log_business on audit_log(business_id, created_at desc);

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------
alter table businesses enable row level security;
alter table memberships enable row level security;
alter table locations enable row level security;
alter table connections enable row level security;
alter table connection_secrets enable row level security;
alter table sync_runs enable row level security;
alter table catalog_items enable row level security;
alter table customers enable row level security;
alter table orders enable row level security;
alter table order_line_items enable row level security;
alter table refunds enable row level security;
alter table team_members enable row level security;
alter table shifts enable row level security;
alter table suppliers enable row level security;
alter table invoice_uploads enable row level security;
alter table invoice_lines enable row level security;
alter table ingredient_mappings enable row level security;
alter table actions enable row level security;
alter table action_messages enable row level security;
alter table recoveries enable row level security;
alter table explanations enable row level security;
alter table rate_limits enable row level security;
alter table audit_log enable row level security;

create policy businesses_read on businesses for select to authenticated using (is_member(id));
create policy memberships_read on memberships for select to authenticated using (user_id = auth.uid());

-- Read-only to members (written by sync, seed and server jobs).
do $$
declare t text;
begin
  foreach t in array array['locations','connections','sync_runs','catalog_items','orders','order_line_items',
                           'refunds','team_members','shifts','recoveries','explanations','action_messages']
  loop
    execute format('create policy %I on %I for select to authenticated using (is_member(business_id))', t || '_read', t);
  end loop;
end $$;

-- Members can read and write their own business's rows.
do $$
declare t text;
begin
  foreach t in array array['customers','suppliers','invoice_uploads','invoice_lines','ingredient_mappings','actions']
  loop
    execute format('create policy %I on %I for select to authenticated using (is_member(business_id))', t || '_read', t);
    execute format('create policy %I on %I for insert to authenticated with check (is_member(business_id))', t || '_insert', t);
    execute format('create policy %I on %I for update to authenticated using (is_member(business_id)) with check (is_member(business_id))', t || '_update', t);
  end loop;
end $$;
create policy ingredient_mappings_delete on ingredient_mappings for delete to authenticated using (is_member(business_id));
create policy action_messages_insert on action_messages for insert to authenticated with check (is_member(business_id));
create policy action_messages_update on action_messages for update to authenticated using (is_member(business_id)) with check (is_member(business_id));
create policy explanations_insert on explanations for insert to authenticated with check (is_member(business_id));

-- Audit log: append-only. No update or delete policy exists.
create policy audit_log_read on audit_log for select to authenticated using (is_member(business_id));
create policy audit_log_insert on audit_log for insert to authenticated with check (is_member(business_id) and actor_id = auth.uid());

-- connection_secrets and rate_limits: no policies. Only the server's system role touches them.

-- Supabase grants anon and authenticated every privilege on new tables by default,
-- including TRUNCATE (which ignores RLS). Start from nothing, then grant what is needed.
revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
grant usage on schema public to authenticated;
grant select on businesses, memberships, locations, connections, sync_runs, catalog_items, orders,
  order_line_items, refunds, team_members, shifts, recoveries, explanations, action_messages to authenticated;
grant select, insert, update on customers, suppliers, invoice_uploads, invoice_lines, ingredient_mappings,
  actions, action_messages to authenticated;
grant delete on ingredient_mappings to authenticated;
grant insert on explanations to authenticated;
grant select, insert on audit_log to authenticated;
grant execute on function is_member(uuid) to authenticated;
revoke all on connection_secrets, rate_limits from anon, authenticated;

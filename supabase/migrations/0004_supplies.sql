-- Supplies on hand and the deliveries that refill them. Works for any small
-- business: milk and cups for a café, fabric and thread for a tailor.
-- Quantities are stored in thousandths of the supply's unit (2.5 gal = 2500).

create table supplies (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  name text not null check (length(name) between 1 and 80),
  unit text not null check (length(unit) between 1 and 20),
  supplier_id uuid references suppliers(id) on delete set null,
  archived boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index supplies_name on supplies(business_id, lower(name));

create table supply_counts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  supply_id uuid not null references supplies(id) on delete cascade,
  counted_at timestamptz not null,
  on_hand_milli bigint not null check (on_hand_milli >= 0),
  counted_by uuid,
  created_at timestamptz not null default now()
);
create index supply_counts_supply on supply_counts(business_id, supply_id, counted_at);

create table deliveries (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  supplier_id uuid not null references suppliers(id) on delete cascade,
  expected_on date not null,
  arrival_window text check (arrival_window is null or length(arrival_window) <= 40),
  status text not null default 'expected' check (status in ('expected', 'received', 'missed')),
  received_at timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  check ((status = 'received') = (received_at is not null))
);
create index deliveries_business on deliveries(business_id, expected_on);

create table delivery_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  delivery_id uuid not null references deliveries(id) on delete cascade,
  supply_id uuid not null references supplies(id) on delete cascade,
  quantity_milli bigint not null check (quantity_milli > 0),
  received_milli bigint check (received_milli is null or received_milli >= 0)
);
create index delivery_items_delivery on delivery_items(business_id, delivery_id);

alter table supplies enable row level security;
alter table supply_counts enable row level security;
alter table deliveries enable row level security;
alter table delivery_items enable row level security;
do $$
declare t text;
begin
  foreach t in array array['supplies', 'supply_counts', 'deliveries', 'delivery_items'] loop
    execute format('create policy %I on %I for select to authenticated using (is_member(business_id))', t || '_read', t);
    execute format('create policy %I on %I for insert to authenticated with check (is_member(business_id))', t || '_insert', t);
    execute format('create policy %I on %I for update to authenticated using (is_member(business_id)) with check (is_member(business_id))', t || '_update', t);
  end loop;
end $$;

revoke all on supplies, supply_counts, deliveries, delivery_items from anon, authenticated;
grant select, insert, update on supplies, supply_counts, deliveries, delivery_items to authenticated;

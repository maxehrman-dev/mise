-- Signals the forecast uses beyond sales: weather and the things the owner plans.

create table weather_days (
  business_id uuid not null references businesses(id) on delete cascade,
  date date not null,
  kind text not null check (kind in ('actual', 'forecast')),
  precip_tenths_mm integer not null check (precip_tenths_mm >= 0), -- 25 = 2.5 mm
  temp_max_tenths_c integer not null,
  temp_min_tenths_c integer not null,
  source text not null, -- 'open-meteo' or 'sample'
  fetched_at timestamptz not null default now(),
  primary key (business_id, date, kind)
);

-- Owner-entered: promotions, collabs, product launches, local events, school breaks, closures.
create table planned_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  kind text not null check (kind in ('promo', 'collab', 'product_launch', 'event', 'school_break', 'closed')),
  title text not null check (length(title) between 1 and 120),
  starts_on date not null,
  ends_on date not null,
  note text check (note is null or length(note) <= 500),
  created_by uuid,
  created_at timestamptz not null default now(),
  check (ends_on >= starts_on)
);
create index planned_events_business on planned_events(business_id, starts_on);

alter table weather_days enable row level security;
alter table planned_events enable row level security;
create policy weather_days_read on weather_days for select to authenticated using (is_member(business_id));
create policy planned_events_read on planned_events for select to authenticated using (is_member(business_id));
create policy planned_events_insert on planned_events for insert to authenticated with check (is_member(business_id));
create policy planned_events_update on planned_events for update to authenticated using (is_member(business_id)) with check (is_member(business_id));
create policy planned_events_delete on planned_events for delete to authenticated using (is_member(business_id));

revoke all on weather_days, planned_events from anon, authenticated;
grant select on weather_days to authenticated;
grant select, insert, update, delete on planned_events to authenticated;

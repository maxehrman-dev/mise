-- Drops and collectibles. Any business can mark drop days (a card release, a
-- sneaker drop, a game night); collectibles shops also track sealed products,
-- one-of-a-kind singles, and the market prices both trade at.
-- Money is in cents. Market prices come from sold listings; the source is kept.

alter table planned_events drop constraint planned_events_kind_check;
alter table planned_events add constraint planned_events_kind_check
  check (kind in ('promo', 'collab', 'product_launch', 'event', 'school_break', 'closed', 'drop'));

-- People and things whose market prices move: players for a card shop.
create table market_subjects (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  key text not null check (length(key) between 1 and 60),
  name text not null check (length(name) between 1 and 80),
  sport text check (sport is null or length(sport) <= 30),
  team text check (team is null or length(team) <= 40),
  detail text check (detail is null or length(detail) <= 120),
  unique (business_id, key)
);

-- News that explains a move: "4 touchdowns against Detroit", "Torn ACL".
create table market_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  subject_key text not null,
  on_date date not null,
  title text not null check (length(title) between 1 and 160)
);
create index market_events_subject on market_events(business_id, subject_key, on_date);

-- Market price over time for a subject (a player's reference card) or a sealed product.
create table market_prices (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  subject_kind text not null check (subject_kind in ('player', 'product')),
  subject_key text not null,
  on_date date not null,
  price_cents integer not null check (price_cents >= 0),
  sales integer not null default 0 check (sales >= 0),
  source text not null check (length(source) between 1 and 60),
  unique (business_id, subject_kind, subject_key, on_date)
);

-- Sealed products: one row per release and format (a hobby box, a blaster).
create table products (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  key text not null check (length(key) between 1 and 60),
  name text not null check (length(name) between 1 and 120),
  sport text check (sport is null or length(sport) <= 30),
  maker text check (maker is null or length(maker) <= 60),
  format text not null check (format in ('hobby', 'blaster', 'mega', 'pack', 'case')),
  tier text not null check (tier in ('premium', 'mid', 'base')),
  release_on date not null,
  headliner_key text,
  boxes_per_case integer not null check (boxes_per_case > 0),
  box_cost_cents integer not null check (box_cost_cents >= 0),
  list_price_cents integer check (list_price_cents is null or list_price_cents >= 0),
  offered_cases integer not null default 0 check (offered_cases >= 0),
  taken_cases integer check (taken_cases is null or taken_cases >= 0),
  preorders integer not null default 0 check (preorders >= 0),
  catalog_item_id uuid references catalog_items(id) on delete set null,
  supplier_id uuid references suppliers(id) on delete set null,
  unique (business_id, key)
);
create index products_release on products(business_id, release_on);

-- Boxes in and out other than sales: received from the distributor, opened for a break, returned.
create table sealed_moves (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  product_id uuid not null references products(id) on delete cascade,
  moved_on date not null,
  kind text not null check (kind in ('received', 'broken', 'returned', 'adjusted')),
  boxes integer not null,
  note text check (note is null or length(note) <= 200)
);
create index sealed_moves_product on sealed_moves(business_id, product_id, moved_on);

-- One-of-a-kind singles: raw or graded cards, each with its own cost and tag.
create table inventory_items (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  title text not null check (length(title) between 1 and 160),
  subject_key text,
  set_name text check (set_name is null or length(set_name) <= 80),
  grade text not null default 'Raw' check (length(grade) between 1 and 20),
  value_multiple numeric(8, 3) not null default 1 check (value_multiple > 0),
  acquired_on date not null,
  acquired_via text not null default 'pack' check (acquired_via in ('pack', 'buy', 'trade', 'break', 'grading')),
  cost_cents integer not null check (cost_cents >= 0),
  list_price_cents integer not null check (list_price_cents >= 0),
  priced_on date not null,
  sold_line_id uuid references order_line_items(id) on delete set null,
  sold_on date,
  sold_cents integer check (sold_cents is null or sold_cents >= 0),
  check ((sold_on is null) = (sold_cents is null))
);
create index inventory_items_business on inventory_items(business_id, sold_on);
create index inventory_items_subject on inventory_items(business_id, subject_key);

alter table market_subjects enable row level security;
alter table market_events enable row level security;
alter table market_prices enable row level security;
alter table products enable row level security;
alter table sealed_moves enable row level security;
alter table inventory_items enable row level security;
do $$
declare t text;
begin
  foreach t in array array['market_subjects', 'market_events', 'market_prices', 'products', 'sealed_moves', 'inventory_items'] loop
    execute format('create policy %I on %I for select to authenticated using (is_member(business_id))', t || '_read', t);
    execute format('create policy %I on %I for insert to authenticated with check (is_member(business_id))', t || '_insert', t);
    execute format('create policy %I on %I for update to authenticated using (is_member(business_id)) with check (is_member(business_id))', t || '_update', t);
  end loop;
end $$;

revoke all on market_subjects, market_events, market_prices, products, sealed_moves, inventory_items from anon, authenticated;
grant select on market_subjects, market_events, market_prices to authenticated;
grant select, insert, update on products, sealed_moves, inventory_items to authenticated;

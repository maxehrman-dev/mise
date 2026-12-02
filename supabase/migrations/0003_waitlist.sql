-- Early access requests from the public homepage. Written only by the server
-- (system role); no client role can read or write it.
create table waitlist (
  id uuid primary key default gen_random_uuid(),
  email text not null check (length(email) between 3 and 254),
  pos text check (pos is null or pos in ('square', 'toast', 'clover', 'other')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index waitlist_email on waitlist(lower(email));

alter table waitlist enable row level security;
revoke all on waitlist from anon, authenticated;

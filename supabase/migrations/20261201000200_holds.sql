create table motel.requests (
 id uuid primary key default gen_random_uuid(), name text not null, state text not null
);
create table motel.holds (
 id uuid primary key default gen_random_uuid(), request_id uuid not null references motel.requests,
 room_id uuid not null references motel.rooms, expires_at timestamptz not null,
 state text not null check(state in ('active','converted','expired','released')),
 unique(id,room_id)
);
create unique index active_hold on motel.holds(room_id) where state='active';
alter table motel.requests enable row level security;
alter table motel.holds enable row level security;

create extension if not exists btree_gist with schema extensions;
create schema motel;
revoke all on schema motel from public, anon, authenticated;
set search_path = motel, extensions, pg_catalog;

create table profiles (
 id uuid primary key references auth.users, role text not null check(role in ('owner','tenant')),
 enabled boolean not null default true
);
create table rooms (
 id uuid primary key default gen_random_uuid(), code text unique, zone text,
 room_kind text not null default 'regular', route_order int unique,
 condition text not null default 'ready' check(condition in ('ready','maintenance','inactive')),
 list_price bigint check(list_price>=0),
 check((room_kind='waiting' and route_order is null) or
 (room_kind='regular' and code is not null and route_order is not null and route_order>0))
);
create unique index single_waiting on rooms(room_kind) where room_kind='waiting';
create table meters (
 id uuid primary key default gen_random_uuid(), room_id uuid not null references rooms,
 kind text not null check(kind in ('electricity','water')),
 installed_at timestamptz not null, retired_at timestamptz check(retired_at>installed_at),
 exclude using gist(room_id with =, kind with =, tstzrange(installed_at,retired_at,'[)') with &&)
);
alter table profiles enable row level security;
alter table rooms enable row level security;
alter table meters enable row level security;
reset search_path;

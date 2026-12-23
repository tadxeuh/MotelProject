set search_path = motel, extensions, pg_catalog;
create table people (
 id uuid primary key default gen_random_uuid(), display_name text not null check(length(trim(display_name)) between 1 and 120)
);
create table leases (
 id uuid primary key default gen_random_uuid(), room_id uuid not null references rooms,
 starts_at timestamptz not null, ends_at timestamptz check(ends_at>starts_at),
 status text not null check(status in ('draft','active','closed','cancelled')),
 hold_id uuid unique, foreign key(hold_id,room_id) references holds(id,room_id),
 bill_day int not null check(bill_day between 1 and 31),
 first_billing_month date not null check(extract(day from first_billing_month)=1),
 rent_covered_until date not null, deposit_expected bigint not null check(deposit_expected>=0),
 exclude using gist(room_id with =, tstzrange(starts_at,ends_at,'[)') with &&)
 where(status in ('active','closed'))
);
create table lease_members (
 id uuid primary key default gen_random_uuid(), lease_id uuid not null references leases,
 person_id uuid not null references people, is_primary boolean not null,
 joined_at timestamptz not null, left_at timestamptz check(left_at>joined_at),
 unique(lease_id,person_id,joined_at)
);
create unique index one_primary on lease_members(lease_id) where is_primary and left_at is null;
create function check_primary() returns trigger language plpgsql security definer set search_path='' as $$
declare ids uuid[];
begin
 if tg_table_name='leases' then ids:=array[new.id];
 else ids:=array[old.lease_id,new.lease_id]; end if;
 if exists(select from motel.leases l where l.id=any(ids) and l.status='active'
   and not exists(select from motel.lease_members m where m.lease_id=l.id and m.is_primary and m.left_at is null))
 then raise exception 'primary_required'; end if;
 return null;
end $$;
create constraint trigger require_primary after insert or update on leases
 deferrable initially deferred for each row execute function check_primary();
create constraint trigger preserve_primary after delete or update on lease_members
 deferrable initially deferred for each row execute function check_primary();
create table lease_access (
 id uuid primary key default gen_random_uuid(), member_id uuid not null references lease_members,
 user_id uuid not null references profiles, granted_at timestamptz not null default now(), revoked_at timestamptz
);
create unique index current_access on lease_access(user_id,member_id) where revoked_at is null;
create table lease_rates (
 id uuid primary key default gen_random_uuid(), lease_id uuid not null references leases,
 valid_from date not null, valid_to date check(valid_to>valid_from),
 rent bigint not null check(rent>=0), electric_price bigint not null check(electric_price>=0),
 water_price bigint not null check(water_price>=0), internet_unit_price bigint not null check(internet_unit_price>=0),
 internet_lines int not null check(internet_lines>=0), fixed_fee bigint not null check(fixed_fee>=0),
 unique(id,lease_id),
 exclude using gist(lease_id with =, daterange(valid_from,valid_to,'[)') with &&)
);
alter table people enable row level security;
alter table leases enable row level security;
alter table lease_members enable row level security;
alter table lease_access enable row level security;
alter table lease_rates enable row level security;
reset search_path;

set search_path=motel,pg_catalog;
create table opening_balances (
 id uuid primary key default gen_random_uuid(), lease_id uuid unique not null references leases,
 as_of_date date not null, amount_signed bigint not null, source_ref text not null unique,
 verified_at timestamptz not null, basis jsonb
);
create table deposits (
 id uuid primary key default gen_random_uuid(), lease_id uuid not null references leases,
 kind text not null check(kind in ('opening','receipt','refund','offset','retain')), amount bigint not null check(amount>0), occurred_at timestamptz not null,
 receipt_group_ref uuid, reason text
);
create table payments (
 id uuid primary key default gen_random_uuid(), lease_id uuid not null references leases,
 amount bigint not null check(amount>0), kind text not null check(kind in ('receipt','refund','credit_apply','reversal')),
 method text not null check(method in ('cash','bank','deposit_offset')),
 received_at timestamptz not null, provider text, external_ref text, receipt_group_ref uuid,
 deposit_id uuid unique references deposits, reverses_id uuid unique references payments,
 unique(provider,external_ref)
);
create table allocations (
 id uuid primary key default gen_random_uuid(), payment_id uuid not null references payments,
 period_id uuid references periods, invoice_id uuid, opening_id uuid references opening_balances,
 amount bigint not null check(amount>0), applied_at timestamptz not null default now(),
 foreign key(period_id,invoice_id) references invoices(period_id,id) match full,
 check((period_id is null)<>(opening_id is null))
);
create index allocations_source on allocations(payment_id);
create function validate_allocation() returns trigger language plpgsql set search_path='' as $$
declare pay motel.payments;
begin
 select * into strict pay from motel.payments where id=new.payment_id for update;
 if new.opening_id is not null then
  if not exists(select from motel.opening_balances where id=new.opening_id and lease_id=pay.lease_id)
  then raise exception 'invalid_opening'; end if;
 elsif not exists(select from motel.periods p join motel.invoices i on i.period_id=p.id
   where p.id=new.period_id and i.id=new.invoice_id and i.state='issued' and p.lease_id=pay.lease_id)
 then raise exception 'invalid_invoice'; end if;
 if new.amount+(select coalesce(sum(amount),0) from motel.allocations
 where payment_id=pay.id and id<>new.id)>pay.amount then raise exception 'overallocated'; end if;
 return new;
end $$;
create trigger allocation_source before insert or update on allocations for each row execute function validate_allocation();
alter table opening_balances enable row level security;
alter table deposits enable row level security;
alter table payments enable row level security;
alter table allocations enable row level security;
reset search_path;

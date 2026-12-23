set search_path=motel,extensions,pg_catalog;
create table periods (
 id uuid primary key default gen_random_uuid(), lease_id uuid not null references leases,
 billing_month date not null check(extract(day from billing_month)=1),
 kind text not null check(kind in ('move_in','regular')), scheduled_on date not null,
 rate_id uuid not null, foreign key(rate_id,lease_id) references lease_rates(id,lease_id),
 state text not null check(state in ('open','issued')),
 rent_from date, rent_to date,
 check((rent_from is null and rent_to is null) or (rent_from is not null and rent_to is not null and rent_to>rent_from)),
 unique(lease_id,billing_month,kind),
 exclude using gist(lease_id with =, daterange(rent_from,rent_to,'[)') with &&)
 where(rent_from is not null)
);
create unique index single_move_in on periods(lease_id) where kind='move_in';
create function validate_period() returns trigger language plpgsql set search_path='' as $$
begin
 if not exists(select from motel.lease_rates r where r.id=new.rate_id and r.lease_id=new.lease_id
 and daterange(r.valid_from,r.valid_to,'[)') @> new.scheduled_on)
 then raise exception 'invalid_rate'; end if;
 return new;
end $$;
create trigger period_rate before insert or update on periods for each row execute function validate_period();
-- Handover is the first segment of move_in. Its start_actual is the baseline
-- for the next real reading, including zero. It has no measured consumption.
create table readings (
 id uuid primary key default gen_random_uuid(), period_id uuid not null references periods,
 meter_id uuid not null references meters, segment_no int not null check(segment_no>=0),
 previous_actual_reading_id uuid references readings, start_actual numeric(14,3) check(start_actual>=0),
 end_actual numeric(14,3), actual_at timestamptz, source text not null check(source in ('actual','estimate','import_anchor','handover')),
 check(source<>'handover' or (segment_no=1 and start_actual is not null and end_actual is null
  and actual_at is not null and previous_actual_reading_id is null)),
 recorded_by uuid not null references profiles,
 unique(period_id,meter_id,segment_no)
);
create function validate_meter() returns trigger language plpgsql set search_path='' as $$
begin
 if not exists(select from motel.periods p join motel.leases l on p.lease_id=l.id
 join motel.meters m on m.room_id=l.room_id where p.id=new.period_id and m.id=new.meter_id
 and (new.source<>'estimate' or m.kind='water')
 and (new.source<>'handover' or p.kind='move_in')
 and tstzrange(m.installed_at,m.retired_at,'[)') @> new.actual_at)
 then raise exception 'invalid_meter'; end if;
 return new;
end $$;
create trigger reading_meter before insert or update on readings for each row execute function validate_meter();
create table invoices (
 id uuid primary key default gen_random_uuid(), period_id uuid not null references periods,
 revision int not null check(revision>0), number text not null unique, state text not null check(state in ('issued','superseded','void')),
 issued_at timestamptz not null, received_at timestamptz, receipt_source text, due_on date,
 charge_total bigint not null, prior_balance_snapshot bigint not null default 0,
 paid_snapshot bigint not null, template_version text not null, replaces_id uuid unique references invoices,
 reason text, unique(period_id,revision), unique(period_id,id)
);
create unique index issued_invoice on invoices(period_id) where state='issued';
create table invoice_lines (
 invoice_id uuid references invoices, seq int, kind text not null, label text not null,
 quantity numeric not null, unit_price bigint not null, amount bigint not null,
 reading_id uuid references readings, basis_snapshot jsonb, primary key(invoice_id,seq)
);
alter table periods enable row level security;
alter table readings enable row level security;
alter table invoices enable row level security;
alter table invoice_lines enable row level security;
reset search_path;

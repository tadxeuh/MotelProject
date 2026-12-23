create table motel.command_keys (
 actor_id uuid references motel.profiles, action text, request_key uuid,
 payload_fingerprint bytea not null, result_ref jsonb, primary key(actor_id,action,request_key)
);
create table motel.audit_events (
 id uuid primary key default gen_random_uuid(), actor_id uuid references motel.profiles,
 action text not null, entity_type text not null, entity_id uuid not null,
 request_key uuid not null, occurred_at timestamptz not null default now()
);
alter table motel.command_keys enable row level security;
alter table motel.audit_events enable row level security;

-- JWT validity alone does not prove the session still exists.
create function motel.active_role() returns text stable language sql security definer set search_path='' as $$
 select p.role from motel.profiles p join auth.sessions s on s.user_id=p.id
 where p.id=auth.uid() and p.enabled and s.id=(auth.jwt()->>'session_id')::uuid
 and (s.not_after is null or s.not_after>now())
$$;
create function motel.require_owner() returns uuid language plpgsql set search_path='' as $$
begin
 if motel.active_role() is distinct from 'owner' then raise insufficient_privilege; end if;
 return auth.uid();
end $$;

create function motel.can_read(pid uuid) returns boolean stable language sql security definer set search_path='' as $$
 select case motel.active_role() when 'owner' then true when 'tenant' then exists(
 select from motel.periods p join motel.leases l on l.id=p.lease_id
 join motel.lease_members m on m.lease_id=l.id join motel.lease_access a on a.member_id=m.id
 where p.id=pid and l.status='active' and l.starts_at<=now() and (l.ends_at is null or l.ends_at>now())
 and m.joined_at<=now() and (m.left_at is null or m.left_at>now())
 and a.user_id=auth.uid() and a.granted_at<=now() and a.revoked_at is null)
 else false end
$$;
revoke all on all tables in schema motel from public,anon,authenticated;
grant usage on schema motel to authenticated;
grant select(id,period_id,charge_total,state) on motel.invoices to authenticated;
create policy invoice_scope on motel.invoices for select to authenticated
 using(state='issued' and motel.can_read(period_id));

-- All command RPCs run at READ COMMITTED. A conflicting INSERT waits for
-- the first transaction, then the next statement sees its committed result.
create function motel.claim(op text,k uuid,payload jsonb) returns jsonb language plpgsql set search_path='' as $$
declare actor uuid:=motel.require_owner(); fp bytea:=sha256(convert_to(payload::text,'UTF8')); old_cmd motel.command_keys;
begin
 insert into motel.command_keys(actor_id,action,request_key,payload_fingerprint)
 values(actor,op,k,fp) on conflict do nothing;
 if found then return null; end if;
 select * into strict old_cmd from motel.command_keys where actor_id=actor and action=op and request_key=k;
 perform motel.require_owner();
 if old_cmd.payload_fingerprint<>fp then raise exception 'request_conflict'; end if;
 return old_cmd.result_ref;
end $$;
create function motel.finish(op text,k uuid,entity text,ref uuid,result jsonb) returns jsonb language plpgsql set search_path='' as $$
begin
 update motel.command_keys set result_ref=result where actor_id=auth.uid() and action=op and request_key=k;
 insert into motel.audit_events(actor_id,action,entity_type,entity_id,request_key)
 values(auth.uid(),op,entity,ref,k);
 return result;
end $$;
create function motel.scheduled(month_start date,bill_day int) returns date
 language sql immutable strict set search_path='' as $$ select month_start+(bill_day-1) $$;

create function motel.add_member(lid uuid,person_name text,primary_member boolean,joined timestamptz)
 returns uuid language plpgsql set search_path='' as $$
declare pid uuid; mid uuid;
begin
 insert into motel.people(display_name) values(trim(person_name)) returning id into pid;
 insert into motel.lease_members(lease_id,person_id,is_primary,joined_at)
 values(lid,pid,primary_member,joined) returning id into mid;
 return mid;
end $$;

create function public.open_lease(k uuid,p jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 prior jsonb:=motel.claim('open_lease',k,p);
 rid uuid:=(p->>'room')::uuid; hid uuid:=(p->>'hold')::uuid;
 started timestamptz:=(p->>'started')::timestamptz;
 local_day date:=(started at time zone 'Asia/Ho_Chi_Minh')::date;
 first_month date:=(date_trunc('month',local_day)+interval '1 month')::date;
 bill int:=extract(day from local_day);
 first_due date:=motel.scheduled(first_month,bill);
 receipt_method text:=coalesce(p->>'method','cash');
 rent bigint:=(p->>'rent')::bigint; deposit bigint:=(p->>'deposit')::bigint;
 lid uuid; rate uuid; pid uuid; inv uuid; pay uuid; grp uuid:=gen_random_uuid();
 held motel.holds; meter motel.meters; person text; value numeric;
begin
 if prior is not null then return prior; end if;
 perform from motel.rooms where id=rid and room_kind='regular' and condition='ready' for update;
 if not found or started>now() or exists(select from motel.leases where room_id=rid and status='active')
 then raise exception 'room_unavailable'; end if;
 select * into held from motel.holds where room_id=rid and state='active' and expires_at>clock_timestamp() for update;
 if held.id is distinct from hid or held.expires_at<=clock_timestamp() then raise exception 'hold_conflict'; end if;
 if hid is not null then
  update motel.holds set state='converted' where id=hid;
  update motel.requests set state='converted' where id=held.request_id;
 end if;
 if p->'confirmed' is distinct from 'true'::jsonb or not isfinite(started)
    or receipt_method not in ('cash','bank') or deposit<0 or rent<0 or jsonb_typeof(p->'primary') is distinct from 'string' then raise exception 'invalid_payment'; end if;
 insert into motel.leases(room_id,starts_at,status,hold_id,bill_day,first_billing_month,rent_covered_until,deposit_expected)
 values(rid,started,'active',hid,bill,first_month,first_due,deposit) returning id into lid;
 perform motel.add_member(lid,p->>'primary',true,started);
 for person in select jsonb_array_elements_text(p->'others') loop
  perform motel.add_member(lid,person,false,started);
 end loop;
 insert into motel.lease_rates(lease_id,valid_from,rent,electric_price,water_price,internet_unit_price,internet_lines,fixed_fee)
 values(lid,local_day,rent,(p->>'electricPrice')::bigint,(p->>'waterPrice')::bigint,
 (p->>'internetPrice')::bigint,(p->>'lines')::int,(p->>'fixed')::bigint) returning id into rate;
 insert into motel.periods(lease_id,billing_month,kind,scheduled_on,rate_id,state,rent_from,rent_to)
 values(lid,date_trunc('month',local_day),'move_in',local_day,rate,'issued',local_day,first_due) returning id into pid;
 for meter in select * from motel.meters where room_id=rid and tstzrange(installed_at,retired_at,'[)') @> started
 order by id for share loop
  value:=(p->>meter.kind)::numeric;
  if value is null or value='NaN'::numeric or value<>round(value,3) then raise exception 'invalid_reading'; end if;
  insert into motel.readings(period_id,meter_id,segment_no,start_actual,actual_at,source,recorded_by)
  values(pid,meter.id,1,value,started,'handover',auth.uid());
 end loop;
 if (select count(*) from motel.readings where period_id=pid)<>2 then raise exception 'meters_required'; end if;
 insert into motel.invoices(period_id,revision,number,state,issued_at,charge_total,paid_snapshot,template_version)
 values(pid,1,'MI-'||pid,'issued',now(),rent,rent,'move_in') returning id into inv;
 insert into motel.invoice_lines(invoice_id,seq,kind,label,quantity,unit_price,amount)
 values(inv,1,'rent','Tiền phòng tháng đầu',1,rent,rent);
 if deposit>0 then
  insert into motel.deposits(lease_id,kind,amount,occurred_at,receipt_group_ref) values(lid,'receipt',deposit,now(),grp);
 end if;
 if rent>0 then
  insert into motel.payments(lease_id,amount,kind,method,received_at,receipt_group_ref)
  values(lid,rent,'receipt',receipt_method,now(),grp) returning id into pay;
  insert into motel.allocations(payment_id,period_id,invoice_id,amount) values(pay,pid,inv,rent);
 end if;
 return motel.finish('open_lease',k,'lease',lid,jsonb_build_object('lease',lid,'period',pid,'invoice',inv,
 'first',first_due,'deposit',deposit,'rent',rent,'total',rent+deposit));
end $$;

create function public.update_lease_members(k uuid,lid uuid,person_name text,member uuid default null)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare prior jsonb:=motel.claim('members',k,jsonb_build_array(lid,person_name,member)); mid uuid:=member;
begin
 if prior is not null then return prior; end if;
 perform from motel.leases where id=lid and status='active' for update;
 if not found then raise exception 'lease_closed'; end if;
 if member is null then mid:=motel.add_member(lid,person_name,false,now());
 else
  update motel.people set display_name=trim(person_name) where id in
   (select person_id from motel.lease_members where id=member and lease_id=lid and left_at is null);
  if not found then raise exception 'invalid_member'; end if;
 end if;
 return motel.finish('members',k,'member',mid,jsonb_build_object('member',mid));
end $$;

-- Derive from the nominal month even when the previous date overflowed.
create function motel.schedule(lid uuid,as_of date)
 returns table(month_start date,due date,previous_due date,first_cycle boolean)
 language sql stable set search_path='' as $$
 select m::date,motel.scheduled(m::date,l.bill_day),
 motel.scheduled((m-interval '1 month')::date,l.bill_day),
 motel.scheduled(m::date,l.bill_day)=motel.scheduled(
 (date_trunc('month',l.starts_at at time zone 'Asia/Ho_Chi_Minh')+interval '1 month')::date,l.bill_day)
 from motel.leases l cross join lateral generate_series(l.first_billing_month::timestamp,
 as_of::timestamp,interval '1 month') m
 where l.id=lid and l.status='active' and motel.scheduled(m::date,l.bill_day)<=as_of
$$;

create function public.ensure_period(k uuid,lid uuid,billing_month date)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare prior jsonb:=motel.claim('ensure',k,jsonb_build_array(lid,billing_month));
 cycle record; rate uuid; pid uuid; result jsonb:='[]'; today date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
 if prior is not null then return prior; end if;
 if billing_month is null or extract(day from billing_month)<>1 then raise exception 'invalid_month'; end if;
 perform from motel.leases where id=lid and status='active' and starts_at<=now() for share;
 if not found then raise exception 'lease_closed'; end if;
 for cycle in select * from motel.schedule(lid,today) where month_start<=billing_month order by month_start loop
  select id into pid from motel.periods p where p.lease_id=lid and p.kind='regular' and p.billing_month=cycle.month_start;
  if not found then
   select id into rate from motel.lease_rates where lease_id=lid and daterange(valid_from,valid_to,'[)') @> cycle.due;
   if rate is null then raise exception 'rate_required'; end if;
   if not cycle.first_cycle and exists(select from motel.leases where id=lid and rent_covered_until>cycle.previous_due)
   then raise exception 'rent_already_covered'; end if;
   insert into motel.periods(lease_id,billing_month,kind,scheduled_on,rate_id,state,rent_from,rent_to)
   values(lid,cycle.month_start,'regular',cycle.due,rate,'open',
    case when not cycle.first_cycle then cycle.previous_due end,
    case when not cycle.first_cycle then cycle.due end)
   on conflict on constraint periods_lease_id_billing_month_kind_key do nothing returning id into pid;
   if not found then
    select id into strict pid from motel.periods p where p.lease_id=lid and p.kind='regular' and p.billing_month=cycle.month_start;
   end if;
  end if;
  result:=result||jsonb_build_array(pid);
 end loop;
 return motel.finish('ensure',k,'lease',lid,result);
end $$;

-- Shared seed defaults. Room rent comes from the room catalog.
create function motel.move_in_defaults() returns jsonb language sql immutable set search_path='' as $$
 select jsonb_build_object('deposit',2500000,'electricPrice',4000,'waterPrice',25000,
 'internetPrice',100000,'lines',1,'fixed',0)
$$;

-- An absent command is closed atomically. If a prior write is in flight this
-- waits for it, then returns its result. Delayed requests cannot reuse a closed key.
create function public.reconcile_mt02_command(op text,k uuid) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare actor uuid:=motel.require_owner(); saved jsonb;
begin
 if op is null or op not in ('open_lease','members','ensure') then raise exception 'invalid_command'; end if;
 insert into motel.command_keys(actor_id,action,request_key,payload_fingerprint)
 values(actor,op,k,''::bytea) on conflict do nothing;
 perform motel.require_owner();
 select result_ref into saved from motel.command_keys where actor_id=actor and action=op and request_key=k;
 return jsonb_build_object('committed',saved is not null,'result',saved);
end $$;

create function public.get_room_overview() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
 perform motel.require_owner();
 return (select jsonb_agg(jsonb_build_object(
 'id',r.id,'code',r.code,'zone',r.zone,'rent',r.list_price,'defaults',motel.move_in_defaults(),'kind',r.room_kind,'condition',r.condition,'hold',h.id,
 'lease',l.id,'first',l.rent_covered_until,
 'members',(select jsonb_agg(jsonb_build_object('id',m.id,'name',p.display_name,'primary',m.is_primary) order by m.is_primary desc,m.joined_at)
 from motel.lease_members m join motel.people p on p.id=m.person_id where m.lease_id=l.id and m.left_at is null),
 'next',(select min(s.due) from motel.schedule(l.id,today) s where not exists(
 select from motel.periods p where p.lease_id=l.id and p.billing_month=s.month_start and p.kind='regular' and p.state='issued')),
 'month',date_trunc('month',today)::date
 ) order by r.route_order nulls last) from motel.rooms r left join motel.leases l on l.room_id=r.id and l.status='active'
 left join motel.holds h on h.room_id=r.id and h.state='active' and h.expires_at>now()
);
end $$;

revoke execute on all functions in schema motel from public,anon,authenticated;
grant execute on function motel.can_read(uuid) to authenticated;
revoke all on function public.open_lease, public.update_lease_members, public.ensure_period, public.get_room_overview from public,anon,authenticated;
grant execute on function public.open_lease, public.update_lease_members, public.ensure_period, public.get_room_overview to authenticated;

revoke all on function public.reconcile_mt02_command(text,uuid) from public,anon,authenticated;
grant execute on function public.reconcile_mt02_command(text,uuid) to authenticated;

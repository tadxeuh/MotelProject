-- Final partial cycle is a separate invoice. It never changes an issued regular bill.
alter table motel.periods drop constraint periods_kind_check;
alter table motel.periods add constraint periods_kind_check
 check(kind in ('move_in','regular','checkout'));
create unique index one_checkout_per_lease on motel.periods(lease_id) where kind='checkout';
alter table motel.deposits add column payout_method text check(payout_method in ('cash','bank')),
 add column payout_ref text;
create unique index deposit_payout_ref on motel.deposits(payout_ref) where payout_ref is not null;
create table motel.checkout_events (
 lease_id uuid primary key references motel.leases,
 invoice_id uuid not null references motel.invoices,
 ended_at timestamptz not null,
 mode text not null check(mode in ('collect_full','allow_debt')),
 debt_at_close bigint not null check(debt_at_close>=0),
 reason text,
 condition text not null check(condition in ('ready','maintenance')),
 early_approved boolean not null,
 actor_id uuid not null references motel.profiles
);
alter table motel.checkout_events enable row level security;

create function motel.deposit_available(lid uuid) returns bigint
 language sql stable set search_path='' as $$
 select coalesce(sum(case when kind in ('opening','receipt') then amount else -amount end),0)::bigint
 from motel.deposits where lease_id=lid
$$;

create function public.get_checkout_context(lid uuid) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare l motel.leases; inv motel.invoices; latest jsonb; today date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
 perform motel.require_owner();
 select * into strict l from motel.leases where id=lid;
 select i.* into inv from motel.invoices i join motel.periods p on p.id=i.period_id
  where p.lease_id=lid and p.kind='checkout' and i.state='issued';
 select coalesce(jsonb_object_agg(m.kind,jsonb_build_object('value',
  case when r.source in ('handover','import_anchor') then r.start_actual else r.end_actual end,
  'reading',r.id)), '{}'::jsonb) into latest
 from motel.meters m left join lateral (
  select rd.* from motel.readings rd join motel.periods pr on pr.id=rd.period_id
  where rd.meter_id=m.id and pr.lease_id=lid and rd.source in ('actual','handover','import_anchor')
   and (pr.state='issued' or pr.kind='move_in')
  order by rd.actual_at desc,rd.id desc limit 1
 ) r on true
 where m.room_id=l.room_id and tstzrange(m.installed_at,m.retired_at,'[)') @> now();
 return jsonb_build_object('lease',lid,'active',l.status='active','room',l.room_id,
  'started',l.starts_at,'today',today,'meters',latest,'deposit',motel.deposit_available(lid),
  'balance',motel.lease_balance(lid),'invoice',inv.id,
  'snapshot',inv.billing_snapshot,
  'targets',(select coalesce(jsonb_agg(to_jsonb(t) || jsonb_build_object('month',p.billing_month)
   order by p.billing_month nulls first),'[]'::jsonb)
   from motel.balance_targets(lid) t left join motel.periods p on p.id=t.id),
  'handover',(select to_jsonb(e) from motel.checkout_events e where e.lease_id=lid));
end $$;

create function public.open_checkout(k uuid,lid uuid,p jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare prior jsonb:=motel.claim('open_checkout',k,jsonb_build_array(lid,p)); l motel.leases;
 today date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date; rate motel.lease_rates;
 checkout_pid uuid; invoice_id uuid:=gen_random_uuid(); snapshot jsonb; lines jsonb:='[]'::jsonb;
 meter_kind text; meter motel.meters; anchor motel.readings; end_value numeric; start_value numeric;
 reading_id uuid; qty numeric; price bigint; amount bigint; total bigint; cleaning bigint; prior_balance bigint;
 estimates numeric; differing boolean; estimate_lines jsonb; why text:=nullif(trim(p->>'reason'),'');
begin
 if prior is not null then return prior; end if;
 select * into strict l from motel.leases where id=lid for update;
 perform from motel.rooms where id=l.room_id for update;
 if l.status<>'active' or l.starts_at>=now() or
  exists(select from motel.periods where lease_id=lid and kind='checkout') then raise exception 'checkout_unavailable'; end if;
 if exists(select from motel.schedule(lid,today) s left join motel.periods pr
  on pr.lease_id=lid and pr.billing_month=s.month_start and pr.kind='regular'
  where pr.state is distinct from 'issued') then raise exception 'pending_regular'; end if;
 if p is null or jsonb_typeof(p)<>'object' or
  p->>'electricity' is null or p->>'water' is null or p->>'cleaning' is null or
  (p->>'electricity') !~ '^[0-9]{1,11}$' or (p->>'water') !~ '^[0-9]{1,11}$' or
  (p->>'cleaning') !~ '^[0-9]{1,12}$' then raise exception 'invalid_checkout'; end if;
 cleaning:=(p->>'cleaning')::bigint;
 if why is not null and length(why)>300 then raise exception 'invalid_checkout'; end if;
 if cleaning>0 and why is null then raise exception 'cleaning_reason_required'; end if;
 select * into rate from motel.lease_rates where lease_id=lid
  and daterange(valid_from,valid_to,'[)') @> today;
 if rate.id is null then raise exception 'rate_required'; end if;
 insert into motel.periods(lease_id,billing_month,kind,scheduled_on,rate_id,state)
 values(lid,date_trunc('month',today)::date,'checkout',today,rate.id,'open') returning id into checkout_pid;
 foreach meter_kind in array array['electricity','water'] loop
  select * into meter from motel.meters where room_id=l.room_id and motel.meters.kind=meter_kind
   and tstzrange(installed_at,retired_at,'[)') @> now();
  if meter.id is null then raise exception 'meters_required'; end if;
  select rd.* into anchor from motel.readings rd join motel.periods pr on pr.id=rd.period_id
   where rd.meter_id=meter.id and pr.lease_id=lid and rd.source in ('actual','handover','import_anchor')
    and (pr.state='issued' or pr.kind='move_in')
   order by rd.actual_at desc,rd.id desc limit 1;
  if anchor.id is null then raise exception 'reconcile_baseline'; end if;
  start_value:=case when anchor.source in ('handover','import_anchor') then anchor.start_actual else anchor.end_actual end;
  end_value:=(p->>meter_kind)::numeric;
  if end_value<start_value then raise exception 'reading_decreased'; end if;
  insert into motel.readings(period_id,meter_id,segment_no,source,start_actual,end_actual,
   previous_actual_reading_id,actual_at,recorded_by)
  values(checkout_pid,meter.id,1,'actual',start_value,end_value,anchor.id,now(),auth.uid()) returning id into reading_id;
  qty:=end_value-start_value;
  price:=case when meter_kind='water' then rate.water_price else rate.electric_price end;
  amount:=round(qty*price)::bigint;
  lines:=lines||jsonb_build_array(jsonb_build_object('kind',meter_kind,'label',
   case when meter_kind='water' then 'Nước thực kỳ cuối' else 'Điện kỳ cuối' end,
   'quantity',qty,'unit_price',price,'amount',amount,'reading_id',reading_id,
   'start',start_value,'end',end_value,'source','actual','unit',
   case when meter_kind='water' then 'm³' else 'kWh' end));
  if meter_kind='water' then
   if exists(select from motel.water_settlements where anchor_reading_id=anchor.id and meter_id=meter.id)
   then raise exception 'anchor_already_settled'; end if;
   select coalesce(sum(line.quantity),0),coalesce(bool_or(line.unit_price<>price),false),
    coalesce(jsonb_agg(jsonb_build_object('invoice',i.id,'line',line.seq,'quantity',line.quantity)),'[]'::jsonb)
   into estimates,differing,estimate_lines
   from motel.invoice_lines line join motel.invoices i on i.id=line.invoice_id
   join motel.periods ip on ip.id=i.period_id
   where ip.lease_id=lid and i.state='issued' and line.kind='water_estimate'
    and line.basis_snapshot->>'anchor_reading_id'=anchor.id::text
    and line.basis_snapshot->>'meter_id'=meter.id::text;
   if differing then raise exception 'reconciliation_rate_review'; end if;
   if estimates>0 then
    lines:=lines||jsonb_build_array(jsonb_build_object('kind','water_estimate_offset',
     'label','Trừ nước đã tạm tính','quantity',estimates,'unit_price',price,
     'amount',-round(estimates*price)::bigint,'reading_id',null,
     'start',null,'end',null,'source','offset','unit','m³',
     'basis',jsonb_build_object('effective_estimates',estimate_lines)));
   end if;
  end if;
 end loop;
 if cleaning>0 then lines:=lines||jsonb_build_array(jsonb_build_object(
  'kind','cleaning','label','Phí vệ sinh','quantity',1,'unit_price',cleaning,
  'amount',cleaning,'reading_id',null,'start',null,'end',null,
  'unit','khoản','reason',why)); end if;
 select coalesce(sum((x->>'amount')::bigint),0) into total from jsonb_array_elements(lines) x;
 if total<0 then raise exception 'reconciliation_credit_exceeds_invoice'; end if;
 prior_balance:=motel.lease_balance(lid);
 snapshot:=motel.billing_projection(checkout_pid,lines,today)||motel.billing_identity(lid)||
  jsonb_build_object('identity',motel.billing_identity(lid),'month',date_trunc('month',today)::date,
  'scheduled',today,'number','BL-'||invoice_id,'revision',1,'base_lines',lines,
  'overrides',jsonb_build_object('reason',coalesce(why,''),'checkout',true),
  'checkout',true,'rent_from',null,'rent_to',null,
  'prior',prior_balance,'payable',greatest(0,prior_balance+total),
  'payable_words',motel.vnd_words(greatest(0,prior_balance+total)));
 insert into motel.invoices(id,period_id,revision,number,state,issued_at,charge_total,
  prior_balance_snapshot,paid_snapshot,template_version,billing_snapshot,reason)
 values(invoice_id,checkout_pid,1,'BL-'||invoice_id,'issued',now(),total,
  (snapshot->>'prior')::bigint,0,'billing-v1',snapshot,why);
 insert into motel.invoice_lines(invoice_id,seq,kind,label,quantity,unit_price,amount,reading_id,basis_snapshot)
 select invoice_id,n,x->>'kind',x->>'label',(x->>'quantity')::numeric,
  (x->>'unit_price')::bigint,(x->>'amount')::bigint,(x->>'reading_id')::uuid,x-'reading_id'
 from jsonb_array_elements(lines) with ordinality t(x,n);
 insert into motel.water_settlements(anchor_reading_id,meter_id,actual_reading_id,invoice_id,estimated_qty)
 select r.previous_actual_reading_id,r.meter_id,r.id,invoice_id,estimates
 from motel.readings r join motel.meters m on m.id=r.meter_id
 where r.period_id=checkout_pid and m.kind='water';
 update motel.periods set state='issued' where id=checkout_pid;
 perform motel.finish('open_checkout',k,'invoice',invoice_id,
  jsonb_build_object('invoice',invoice_id,'period',checkout_pid,'total',total));
 update motel.audit_events set reason=why where actor_id=auth.uid()
  and action='open_checkout' and request_key=k;
 return jsonb_build_object('invoice',invoice_id,'period',checkout_pid,'total',total);
end $$;

create function public.settle_deposit(k uuid,lid uuid,p jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare prior jsonb:=motel.claim('settle_deposit',k,jsonb_build_array(lid,p));
 available bigint; offset_total bigint:=0; refund bigint:=0; item jsonb; amount bigint;
 target record; deposit_id uuid; payment_id uuid; method text; why text:=nullif(trim(p->>'reason'),'');
begin
 if prior is not null then return prior; end if;
 perform motel.recent_owner();
 perform from motel.leases where id=lid and status='active' for update;
 if not found then raise exception 'lease_closed'; end if;
 if not exists(select from motel.periods where lease_id=lid and kind='checkout' and state='issued')
 then raise exception 'checkout_required'; end if;
 if p is null or jsonb_typeof(p)<>'object' or jsonb_typeof(coalesce(p->'allocations','[]'::jsonb))<>'array'
  or p->>'refund' is null or (p->>'refund') !~ '^[0-9]{1,12}$' then raise exception 'invalid_deposit'; end if;
 refund:=(p->>'refund')::bigint;
 available:=motel.deposit_available(lid);
 for item in select value from jsonb_array_elements(coalesce(p->'allocations','[]')) order by value->>'id' loop
  if (item->>'amount') !~ '^[1-9][0-9]{0,11}$' then raise exception 'invalid_allocation'; end if;
  amount:=(item->>'amount')::bigint;
  select * into target from motel.balance_targets(lid) where id=(item->>'id')::uuid;
  if not found or amount>target.balance or
   (not target.opening and (item->>'invoice')::uuid is distinct from target.invoice)
  then raise exception 'invalid_allocation'; end if;
  offset_total:=offset_total+amount;
 end loop;
 if offset_total+refund>available or offset_total+refund=0 then raise exception 'deposit_unavailable'; end if;
 if refund>0 and motel.lease_balance(lid)>offset_total
 then raise exception 'refund_with_debt_review'; end if;
 if refund>0 then
  if p->'refund_confirmed' is distinct from 'true'::jsonb then raise exception 'refund_not_confirmed'; end if;
  method:=p->>'method';
  if method is null or method not in ('cash','bank') or (method='bank' and nullif(trim(p->>'reference'),'') is null)
  then raise exception 'invalid_refund_method'; end if;
 end if;
 if offset_total>0 then
  insert into motel.deposits(lease_id,kind,amount,occurred_at,reason)
   values(lid,'offset',offset_total,now(),why) returning id into deposit_id;
  insert into motel.payments(lease_id,amount,kind,method,received_at,deposit_id)
   values(lid,offset_total,'receipt','deposit_offset',now(),deposit_id) returning id into payment_id;
  for item in select value from jsonb_array_elements(coalesce(p->'allocations','[]')) order by value->>'id' loop
   select * into target from motel.balance_targets(lid) where id=(item->>'id')::uuid;
   amount:=(item->>'amount')::bigint;
   if amount>target.balance or (not target.opening and (item->>'invoice')::uuid is distinct from target.invoice)
   then raise exception 'invalid_allocation'; end if;
   insert into motel.allocations(payment_id,period_id,invoice_id,opening_id,amount)
   values(payment_id,case when not target.opening then target.id end,target.invoice,
    case when target.opening then target.id end,amount);
  end loop;
 end if;
 if refund>0 then
  insert into motel.deposits(lease_id,kind,amount,occurred_at,reason,payout_method,payout_ref)
  values(lid,'refund',refund,now(),why,method,
   case when method='bank' then trim(p->>'reference') end);
 end if;
 perform motel.finish('settle_deposit',k,'lease',lid,jsonb_build_object(
  'offset',offset_total,'refund',refund,'deposit',motel.deposit_available(lid)));
 update motel.audit_events set reason=coalesce(why,'Bù/hoàn cọc đã xác nhận')
  where actor_id=auth.uid() and action='settle_deposit' and request_key=k;
 return jsonb_build_object('offset',offset_total,'refund',refund,'deposit',motel.deposit_available(lid));
end $$;

create function public.complete_handover(k uuid,lid uuid,mode text,reason text,
 room_condition text,early_approved boolean)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare prior jsonb:=motel.claim('complete_handover',k,jsonb_build_array(lid,mode,reason,room_condition,early_approved));
 l motel.leases; invoice_id uuid; balance bigint; debt_reason text:=nullif(trim(reason),''); ended timestamptz;
begin
 if prior is not null then return prior; end if;
 perform motel.recent_owner();
 select * into strict l from motel.leases where id=lid for update;
 perform from motel.rooms where id=l.room_id for update;
 if l.status<>'active' or mode not in ('collect_full','allow_debt') or
  room_condition not in ('ready','maintenance') then raise exception 'invalid_handover'; end if;
 select i.id,i.issued_at into invoice_id,ended from motel.invoices i join motel.periods p on p.id=i.period_id
 where p.lease_id=lid and p.kind='checkout' and i.state='issued';
 if invoice_id is null or (select count(*) from motel.readings r join motel.meters m on m.id=r.meter_id
  join motel.periods p on p.id=r.period_id where p.lease_id=lid and p.kind='checkout'
   and r.source='actual' and m.kind in ('electricity','water'))<>2
 then raise exception 'checkout_required'; end if;
 if ended<l.starts_at+interval '6 months' and early_approved is distinct from true
 then raise exception 'early_checkout_approval_required'; end if;
 if motel.deposit_available(lid)<>0 then raise exception 'deposit_unsettled'; end if;
 balance:=motel.lease_balance(lid);
 if balance<0 then raise exception 'credit_unresolved'; end if;
 if balance>0 and (mode='collect_full' or debt_reason is null or length(debt_reason)>300)
 then raise exception 'debt_unresolved'; end if;
 if mode='allow_debt' and balance=0 then raise exception 'no_debt'; end if;
 insert into motel.checkout_events(lease_id,invoice_id,ended_at,mode,debt_at_close,reason,condition,early_approved,actor_id)
 values(lid,invoice_id,ended,mode,balance,debt_reason,room_condition,coalesce(early_approved,false),auth.uid());
 update motel.leases set status='closed',ends_at=ended where id=lid;
 update motel.lease_access set revoked_at=ended where member_id in
  (select id from motel.lease_members where lease_id=lid) and revoked_at is null;
 update motel.rooms set condition=room_condition where id=l.room_id;
 perform motel.finish('complete_handover',k,'lease',lid,jsonb_build_object('lease',lid,'debt',balance));
 update motel.audit_events set reason=mode||':'||coalesce(debt_reason,'')
 where actor_id=auth.uid() and action='complete_handover' and request_key=k;
 return jsonb_build_object('lease',lid,'debt',balance);
end $$;

create or replace function public.reconcile_mt02_command(op text,k uuid) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare actor uuid:=motel.require_owner(); saved jsonb;
begin
 if op is null or op not in ('open_lease','members','ensure','reading','draft_charges','issue',
  'received','receipt','credit','refund','reverse','revise','water_estimate',
  'confirm_water_estimate','replace_meter','revise_water_estimate',
  'open_checkout','settle_deposit','complete_handover') then raise exception 'invalid_command'; end if;
 insert into motel.command_keys(actor_id,action,request_key,payload_fingerprint)
 values(actor,op,k,''::bytea) on conflict do nothing;
 perform motel.require_owner();
 select result_ref into saved from motel.command_keys where actor_id=actor and action=op and request_key=k;
 return jsonb_build_object('committed',saved is not null,'result',saved);
end $$;

revoke execute on function motel.deposit_available(uuid) from public,anon,authenticated;
revoke all on function public.get_checkout_context(uuid),public.open_checkout(uuid,uuid,jsonb),
 public.settle_deposit(uuid,uuid,jsonb),public.complete_handover(uuid,uuid,text,text,text,boolean)
 from public,anon,authenticated;
grant execute on function public.get_checkout_context(uuid),public.open_checkout(uuid,uuid,jsonb),
 public.settle_deposit(uuid,uuid,jsonb),public.complete_handover(uuid,uuid,text,text,text,boolean)
 to authenticated;

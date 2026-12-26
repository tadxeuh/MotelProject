-- The estimate is a draft reading; only its immutable invoice line is billed.
alter table motel.readings add column estimated_qty numeric(14,3), add column basis jsonb;
alter table motel.readings add constraint estimate_shape check (
 (source='estimate' and estimated_qty is not null and estimated_qty>=0
  and end_actual is null and basis is not null and basis ? 'anchor_reading_id'
  and basis ? 'meter_id') or
 (source<>'estimate' and estimated_qty is null)
);

create table motel.water_settlements (
 anchor_reading_id uuid not null references motel.readings,
 meter_id uuid not null references motel.meters,
 actual_reading_id uuid not null unique references motel.readings,
 invoice_id uuid not null references motel.invoices,
 estimated_qty numeric(14,3) not null check(estimated_qty>=0),
 created_at timestamptz not null default now(),
 primary key(anchor_reading_id,meter_id)
);
alter table motel.water_settlements enable row level security;

create or replace function motel.reading_baseline(pid uuid, meter_kind text) returns jsonb
 language plpgsql stable set search_path='' as $$
declare p motel.periods; l motel.leases; m motel.meters; anchor motel.readings;
begin
 select * into strict p from motel.periods where id=pid and kind='regular';
 select * into strict l from motel.leases where id=p.lease_id;
 if exists(select from motel.periods earlier where earlier.lease_id=p.lease_id
  and earlier.kind='regular' and earlier.billing_month<p.billing_month and earlier.state<>'issued')
 then return null; end if;
 select r.* into anchor from motel.readings r join motel.meters anchor_meter on anchor_meter.id=r.meter_id
 where r.period_id=pid and r.source='import_anchor' and anchor_meter.kind=meter_kind
 order by r.actual_at desc limit 1;
 if anchor.id is not null then
  return jsonb_build_object('meter',anchor.meter_id,'reading',anchor.id,'value',anchor.start_actual);
 end if;
 -- Resolve the segment for the nominal measurement, never the meter active now.
 select * into m from motel.meters where room_id=l.room_id and kind=meter_kind
 and tstzrange(installed_at,retired_at,'[)') @>
 (p.scheduled_on::timestamp at time zone 'Asia/Ho_Chi_Minh');
 if m.id is null then return null; end if;
 select r.* into anchor from motel.readings r join motel.periods pr on pr.id=r.period_id
 where pr.lease_id=l.id and r.meter_id=m.id
 and ((pr.kind='regular' and pr.billing_month<p.billing_month and pr.state='issued'
    and r.source in ('actual','import_anchor')) or
  (pr.kind='move_in' and r.source='handover' and pr.billing_month<=p.billing_month))
 order by pr.billing_month desc,case when r.source='actual' then 1 else 0 end desc,
 r.actual_at desc,r.id desc limit 1;
 if anchor.id is null then return null; end if;
 return jsonb_build_object('meter',m.id,'reading',anchor.id,
 'value',case when anchor.source in ('handover','import_anchor') then anchor.start_actual else anchor.end_actual end);
end $$;

-- Extend the existing ambiguous-outcome reconciliation to the new commands.
create or replace function public.reconcile_mt02_command(op text,k uuid) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare actor uuid:=motel.require_owner(); saved jsonb;
begin
 if op is null or op not in ('open_lease','members','ensure','reading','draft_charges','issue',
  'received','receipt','credit','refund','reverse','revise','water_estimate',
  'confirm_water_estimate','replace_meter','revise_water_estimate') then raise exception 'invalid_command'; end if;
 insert into motel.command_keys(actor_id,action,request_key,payload_fingerprint)
 values(actor,op,k,''::bytea) on conflict do nothing;
 perform motel.require_owner();
 select result_ref into saved from motel.command_keys
 where actor_id=actor and action=op and request_key=k;
 return jsonb_build_object('committed',saved is not null,'result',saved);
end $$;

-- One replacement per kind and period in the basic T33 workflow.
create function public.replace_meter(k uuid,pid uuid,v int,meter_kind text,
 old_final numeric,new_initial numeric,replaced_at timestamptz)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare prior jsonb:=motel.claim('replace_meter',k,jsonb_build_array(pid,v,meter_kind,old_final,new_initial,replaced_at));
 p motel.periods; l motel.leases; old_meter motel.meters; baseline jsonb; new_meter uuid;
begin
 if prior is not null then return prior; end if;
 if v is null or meter_kind not in ('electricity','water') or old_final is null or new_initial is null
 or old_final<>trunc(old_final) or new_initial<>trunc(new_initial) or new_initial<0 or
 replaced_at is null or replaced_at>now() then raise exception 'invalid_replacement'; end if;
 p:=motel.lock_billing(pid,v);
 select * into strict l from motel.leases where id=p.lease_id;
 if p.scheduled_on>(replaced_at at time zone 'Asia/Ho_Chi_Minh')::date
 or exists(select from motel.readings r join motel.meters m on m.id=r.meter_id
  where r.period_id=pid and m.kind=meter_kind and r.source in ('actual','import_anchor'))
 or exists(select from motel.periods downstream where downstream.lease_id=p.lease_id
  and downstream.kind='regular' and downstream.billing_month>p.billing_month and downstream.state='issued')
 then raise exception 'replacement_review'; end if;
 baseline:=motel.reading_baseline(pid,meter_kind);
 if baseline is null or old_final<(baseline->>'value')::numeric then raise exception 'reconcile_baseline'; end if;
 select * into old_meter from motel.meters where id=(baseline->>'meter')::uuid
 and tstzrange(installed_at,retired_at,'[)') @> (replaced_at-interval '1 microsecond') for update;
 if old_meter.id is null or old_meter.room_id<>l.room_id then raise exception 'replacement_review'; end if;
 insert into motel.readings(period_id,meter_id,segment_no,source,start_actual,end_actual,
  previous_actual_reading_id,actual_at,recorded_by)
 values(pid,old_meter.id,1,'actual',(baseline->>'value')::numeric,old_final,
  (baseline->>'reading')::uuid,replaced_at-interval '1 microsecond',auth.uid());
 update motel.meters set retired_at=replaced_at where id=old_meter.id;
 insert into motel.meters(room_id,kind,installed_at)
 values(l.room_id,meter_kind,replaced_at) returning id into new_meter;
 insert into motel.readings(period_id,meter_id,segment_no,source,start_actual,actual_at,recorded_by)
 values(pid,new_meter,2,'import_anchor',new_initial,replaced_at,auth.uid());
 update motel.periods set draft_version=v+1 where id=pid;
 return motel.finish('replace_meter',k,'period',pid,jsonb_build_object('version',v+1,'meter',new_meter));
end $$;
revoke all on function public.replace_meter(uuid,uuid,int,text,numeric,numeric,timestamptz)
 from public,anon,authenticated;
grant execute on function public.replace_meter(uuid,uuid,int,text,numeric,numeric,timestamptz)
 to authenticated;

create function public.save_water_estimate(k uuid,pid uuid,v int,requested numeric,reason text default null)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare prior jsonb:=motel.claim('water_estimate',k,jsonb_build_array(pid,v,requested,reason));
 p motel.periods; baseline jsonb; qty numeric; historical numeric; count_history int; source_periods jsonb;
begin
 if prior is not null then return prior; end if;
 if v is null then raise exception 'stale_draft'; end if;
 p:=motel.lock_billing(pid,v);
 if p.scheduled_on>(now() at time zone 'Asia/Ho_Chi_Minh')::date then raise exception 'not_due'; end if;
 baseline:=motel.reading_baseline(pid,'water');
 if baseline is null then raise exception 'reconcile_baseline'; end if;
 if exists(select from motel.readings rd where rd.period_id=pid and rd.meter_id=(baseline->>'meter')::uuid
  and rd.source='actual') then raise exception 'actual_already_recorded'; end if;
 if exists(select from motel.periods downstream where downstream.lease_id=p.lease_id
  and downstream.kind='regular' and downstream.billing_month>p.billing_month
  and downstream.state='issued') then raise exception 'historical_downstream_review'; end if;
 select count(*),round(avg(quantity)),coalesce(jsonb_agg(jsonb_build_object('period',history.period_id,
  'quantity',history.quantity) order by history.billing_month),'[]'::jsonb)
 into count_history,historical,source_periods from (
  select pr.id period_id,pr.billing_month,r.end_actual-r.start_actual quantity
  from motel.readings r join motel.periods pr on pr.id=r.period_id
  join motel.readings previous on previous.id=r.previous_actual_reading_id
  join motel.periods previous_period on previous_period.id=previous.period_id
  where pr.lease_id=p.lease_id and pr.kind='regular' and pr.state='issued'
   and pr.billing_month<p.billing_month
   and r.meter_id=(baseline->>'meter')::uuid and r.source='actual'
   and previous_period.billing_month=(pr.billing_month-interval '1 month')::date
  order by pr.billing_month desc limit 3
 ) history;
 if count_history>0 then
  qty:=historical;
  if requested is not null and requested<>qty then raise exception 'estimate_mismatch'; end if;
 else
  if requested is null or requested<0 or requested<>trunc(requested) or
   nullif(trim(reason),'') is null or length(reason)>300 then raise exception 'estimate_reason_required'; end if;
  qty:=requested;
 end if;
 insert into motel.readings(period_id,meter_id,segment_no,source,start_actual,end_actual,
  previous_actual_reading_id,actual_at,recorded_by,estimated_qty,basis)
 values(pid,(baseline->>'meter')::uuid,1,'estimate',(baseline->>'value')::numeric,null,
  (baseline->>'reading')::uuid,now(),auth.uid(),qty,
  jsonb_build_object('anchor_reading_id',baseline->>'reading','meter_id',baseline->>'meter',
   'anchor_value',baseline->'value','history',source_periods,'method',
   case when count_history=0 then 'manual' else 'mean_round_half_up' end,'reason',reason))
 on conflict(period_id,meter_id,segment_no) do update set estimated_qty=excluded.estimated_qty,
  basis=excluded.basis,recorded_by=excluded.recorded_by,actual_at=excluded.actual_at
  where motel.readings.source='estimate';
 if not found then raise exception 'actual_already_recorded'; end if;
 update motel.periods set draft_version=v+1 where id=pid;
 return motel.finish('water_estimate',k,'period',pid,jsonb_build_object('version',v+1,'quantity',qty));
end $$;
revoke all on function public.save_water_estimate(uuid,uuid,int,numeric,text) from public,anon,authenticated;
grant execute on function public.save_water_estimate(uuid,uuid,int,numeric,text) to authenticated;

create function public.confirm_water_estimate(k uuid,pid uuid,v int) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare prior jsonb:=motel.claim('confirm_water_estimate',k,jsonb_build_array(pid,v)); p motel.periods;
begin
 if prior is not null then return prior; end if;
 p:=motel.lock_billing(pid,v);
 update motel.readings r set basis=r.basis||jsonb_build_object('confirmed',true,'confirmed_by',auth.uid(),
  'confirmed_at',now()) where r.period_id=pid and r.source='estimate';
 if not found then raise exception 'estimate_required'; end if;
 update motel.periods set draft_version=v+1 where id=pid;
 return motel.finish('confirm_water_estimate',k,'period',pid,jsonb_build_object('version',v+1));
end $$;
revoke all on function public.confirm_water_estimate(uuid,uuid,int) from public,anon,authenticated;
grant execute on function public.confirm_water_estimate(uuid,uuid,int) to authenticated;

-- An actual reading may replace a draft estimate in the same period.
create or replace function public.save_reading(k uuid,pid uuid,v int,kind text,reading numeric) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare prior jsonb:=motel.claim('reading',k,jsonb_build_array(pid,v,kind,reading)); p motel.periods; baseline jsonb;
begin
 if prior is not null then return prior; end if;
 if v is null or kind is null or kind not in ('electricity','water') or reading is null or reading<>trunc(reading)
 or reading<0 or reading>99999999999 then raise exception 'invalid_reading'; end if;
 p:=motel.lock_billing(pid,v);
 if p.scheduled_on>(now() at time zone 'Asia/Ho_Chi_Minh')::date then raise exception 'not_due'; end if;
 baseline:=motel.reading_baseline(pid,kind);
 if baseline is null then raise exception 'reconcile_baseline'; end if;
 if reading<(baseline->>'value')::numeric then raise exception 'reading_decreased'; end if;
 if exists(select from motel.periods downstream where downstream.lease_id=p.lease_id
  and downstream.kind='regular' and downstream.billing_month>p.billing_month
  and downstream.state='issued') then raise exception 'historical_downstream_review'; end if;
 insert into motel.readings(period_id,meter_id,segment_no,source,start_actual,end_actual,
 previous_actual_reading_id,actual_at,recorded_by)
 values(pid,(baseline->>'meter')::uuid,
  case when exists(select from motel.readings anchor where anchor.id=(baseline->>'reading')::uuid
   and anchor.period_id=pid and anchor.source='import_anchor') then 3 else 1 end,
  'actual',(baseline->>'value')::numeric,
 reading,(baseline->>'reading')::uuid,now(),auth.uid())
 on conflict(period_id,meter_id,segment_no) do update set source='actual',estimated_qty=null,basis=null,
 end_actual=excluded.end_actual,actual_at=excluded.actual_at,start_actual=excluded.start_actual,
 previous_actual_reading_id=excluded.previous_actual_reading_id,recorded_by=excluded.recorded_by;
 perform motel.charges(pid,p.draft_charges);
 update motel.periods set draft_version=v+1 where id=pid;
 return motel.finish('reading',k,'period',pid,jsonb_build_object('version',v+1));
end $$;

-- The invoice's effective immutable line is the only billed-estimate source.
create or replace function motel.base_charges(pid uuid) returns jsonb language plpgsql stable set search_path='' as $$
declare p motel.periods; rate motel.lease_rates; charges jsonb; rent bigint;
 water motel.readings; estimate numeric; estimate_lines jsonb; differing_price boolean;
begin
 select * into strict p from motel.periods where id=pid;
 select * into strict rate from motel.lease_rates where id=p.rate_id;
 rent:=case when p.rent_from is null then 0 else rate.rent end;
 select jsonb_agg(jsonb_build_object('kind',kind,'label',label,'quantity',qty,'unit_price',price,
  'amount',amount,'reading_id',reading,'start',old_value,'end',new_value,'source',source,
  'anchor_reading_id',anchor,'meter_id',meter,'basis',basis,
  'unit',case when kind='electricity' then 'kWh' when kind like 'water%' then 'm³'
  when kind='rent' then 'tháng' when kind='internet' then 'đường truyền' else 'khoản' end)
  order by seq) into charges from (
 select 1 seq,'rent' kind,'Tiền phòng' label,1::numeric qty,rent price,rent amount,
 null::uuid reading,null::numeric old_value,null::numeric new_value,null::text source,
 null::text anchor,null::text meter,null::jsonb basis
 union all
 select case m.kind when 'electricity' then 2 else 3 end,
 case when r.source='estimate' then 'water_estimate' else m.kind end,
 case when r.source='estimate' then 'Nước tạm tính'
      when m.kind='electricity' then 'Điện' else 'Nước thực' end,
 case when r.source='estimate' then r.estimated_qty else r.end_actual-r.start_actual end,
 case when m.kind='electricity' then rate.electric_price else rate.water_price end,
 round((case when r.source='estimate' then r.estimated_qty else r.end_actual-r.start_actual end)*
  (case when m.kind='electricity' then rate.electric_price else rate.water_price end))::bigint,
 r.id,r.start_actual,r.end_actual,r.source,r.previous_actual_reading_id::text,r.meter_id::text,r.basis
 from motel.readings r join motel.meters m on m.id=r.meter_id
 where r.period_id=pid and r.source in ('actual','estimate')
 union all
 select 4,'internet','Internet',rate.internet_lines::numeric,rate.internet_unit_price,
 rate.internet_lines*rate.internet_unit_price,null,null,null,null,null,null,null
 union all
 select 5,'fixed','Phí cố định',1::numeric,rate.fixed_fee,rate.fixed_fee,
 null,null,null,null,null,null,null
 ) lines;
 for water in select rd.* from motel.readings rd join motel.meters m on m.id=rd.meter_id
  where rd.period_id=pid and rd.source='actual' and m.kind='water'
  order by rd.segment_no loop
  select coalesce(sum(line.quantity),0),coalesce(jsonb_agg(jsonb_build_object(
   'invoice',inv.id,'revision',inv.revision,'line',line.seq,'quantity',line.quantity)),'[]'::jsonb),
   coalesce(bool_or(line.unit_price<>rate.water_price),false)
   into estimate,estimate_lines,differing_price
  from motel.invoice_lines line join motel.invoices inv on inv.id=line.invoice_id
  where inv.state='issued' and line.kind='water_estimate'
   and line.basis_snapshot->>'anchor_reading_id'=water.previous_actual_reading_id::text
   and line.basis_snapshot->>'meter_id'=water.meter_id::text;
  if estimate>0 then
   if differing_price or (select sum((x->>'amount')::bigint) from jsonb_array_elements(charges) x)
      <round(estimate*rate.water_price)::bigint then
    charges:=charges||jsonb_build_array(jsonb_build_object(
     'kind','water_review','label',case when differing_price then 'Nước tạm khác giá · cần duyệt'
      else 'Giảm nước vượt tổng phiếu · cần duyệt' end,
     'quantity',estimate,'unit_price',0,'amount',0,'reading_id',null,
     'start',null,'end',null,'source','review','unit','m³',
     'anchor_reading_id',water.previous_actual_reading_id,'meter_id',water.meter_id,
     'basis',jsonb_build_object('effective_estimates',estimate_lines,
      'review_reason',case when differing_price then 'rate_change' else 'negative_total' end)));
   else
    charges:=charges||jsonb_build_array(jsonb_build_object(
     'kind','water_estimate_offset','label','Trừ nước đã tạm tính',
     'quantity',estimate,'unit_price',rate.water_price,'amount',-round(estimate*rate.water_price)::bigint,
     'reading_id',null,'start',null,'end',null,'source','offset','unit','m³',
     'anchor_reading_id',water.previous_actual_reading_id,'meter_id',water.meter_id,
     'basis',jsonb_build_object('effective_estimates',estimate_lines)));
   end if;
  end if;
 end loop;
 return charges;
end $$;

create or replace function public.issue_invoice(k uuid,pid uuid,v int) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare prior jsonb:=motel.claim('issue',k,jsonb_build_array(pid,v)); p motel.periods; lines jsonb; i uuid;
begin
 if prior is not null then return prior; end if;
 if v is null then raise exception 'stale_draft'; end if;
 p:=motel.lock_billing(pid,v);
 if p.scheduled_on>(now() at time zone 'Asia/Ho_Chi_Minh')::date then raise exception 'not_due'; end if;
 lines:=motel.charges(pid,p.draft_charges);
 if exists(select from jsonb_array_elements(lines) x where x->>'kind'='water_review'
  and x->'basis'->>'review_reason'='rate_change') then raise exception 'reconciliation_rate_review'; end if;
 if exists(select from jsonb_array_elements(lines) x where x->>'kind'='water_review')
 then raise exception 'reconciliation_credit_exceeds_invoice'; end if;
 if (select count(distinct case when x->>'kind'='water_estimate' then 'water' else x->>'kind' end)
  from jsonb_array_elements(lines) x
  where x->>'kind' in ('electricity','water','water_estimate'))<>2 then raise exception 'missing_readings'; end if;
 if exists(select from motel.readings r where r.period_id=pid and r.source='estimate'
  and r.basis->>'confirmed' is distinct from 'true') then raise exception 'estimate_confirmation_required'; end if;
 if exists(select from motel.readings r join motel.readings anchor on anchor.id=r.previous_actual_reading_id
  where r.period_id=pid and r.source in ('actual','estimate') and
  (r.meter_id is distinct from anchor.meter_id or
   r.start_actual is distinct from coalesce(anchor.end_actual,anchor.start_actual)))
 then raise exception 'reconcile_baseline'; end if;
 if exists(select from motel.readings r join motel.meters m on m.id=r.meter_id
  join motel.water_settlements settled on settled.anchor_reading_id=r.previous_actual_reading_id
   and settled.meter_id=r.meter_id
  where r.period_id=pid and r.source='actual' and m.kind='water')
 then raise exception 'anchor_already_settled'; end if;
 i:=motel.freeze_invoice(pid,lines,p.draft_charges,null,false);
 insert into motel.water_settlements(anchor_reading_id,meter_id,actual_reading_id,invoice_id,estimated_qty)
 select r.previous_actual_reading_id,r.meter_id,r.id,i,
  coalesce((select sum((x->>'quantity')::numeric) from jsonb_array_elements(lines) x
    where x->>'kind'='water_estimate_offset'),0)
 from motel.readings r join motel.meters m on m.id=r.meter_id
 where r.period_id=pid and r.source='actual' and m.kind='water';
 update motel.periods set state='issued' where id=pid;
 return motel.finish('issue',k,'invoice',i,jsonb_build_object('invoice',i));
end $$;

create or replace function public.revise_invoice(k uuid,iid uuid,overrides jsonb,keep_due boolean default true)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare prior jsonb:=motel.claim('revise',k,jsonb_build_array(iid,overrides,keep_due));
 old motel.invoices; p motel.periods; lines jsonb; i uuid;
begin
 if prior is not null then return prior; end if;
 perform motel.recent_owner();
 p:=motel.lock_billing((select period_id from motel.invoices where id=iid));
 select * into strict old from motel.invoices where id=iid and state='issued' for update;
 if exists(select from motel.invoice_lines line join motel.water_settlements s
   on s.anchor_reading_id=(line.basis_snapshot->>'anchor_reading_id')::uuid
   and s.meter_id=(line.basis_snapshot->>'meter_id')::uuid
   where line.invoice_id=iid and line.kind='water_estimate')
 then raise exception 'settled_estimate_revision_review'; end if;
 if nullif(trim(overrides->>'reason'),'') is null or length(overrides->>'reason')>300
 then raise exception 'reason_required'; end if;
 lines:=motel.adjust_charges(old.billing_snapshot->'base_lines',overrides,p.rent_from is null);
 update motel.invoices set state='superseded' where id=iid;
 i:=motel.freeze_invoice(p.id,lines,overrides,old,keep_due);
 if motel.available_credit(p.lease_id)<0 then raise exception 'credit_unavailable'; end if;
 perform motel.finish('revise',k,'invoice',i,jsonb_build_object('invoice',i));
 update motel.audit_events set reason=overrides->>'reason'
 where actor_id=auth.uid() and action='revise' and request_key=k;
 return jsonb_build_object('invoice',i);
end $$;

create function public.revise_water_estimate(k uuid,iid uuid,quantity numeric,reason text)
 returns jsonb language plpgsql security definer set search_path='' as $$
declare prior jsonb:=motel.claim('revise_water_estimate',k,jsonb_build_array(iid,quantity,reason));
 old motel.invoices; p motel.periods; base jsonb; lines jsonb; item jsonb;
 old_line motel.invoice_lines; i uuid; water_rate bigint;
begin
 if prior is not null then return prior; end if;
 perform motel.recent_owner();
 if quantity is null or quantity<0 or quantity<>trunc(quantity) or quantity>99999999999
 or nullif(trim(reason),'') is null or length(reason)>300 then raise exception 'invalid_estimate_revision'; end if;
 p:=motel.lock_billing((select period_id from motel.invoices where id=iid));
 select * into strict old from motel.invoices where id=iid and state='issued' for update;
 select * into old_line from motel.invoice_lines
 where invoice_id=iid and kind='water_estimate' for update;
 if old_line.invoice_id is null then raise exception 'estimate_required'; end if;
 if exists(select from motel.water_settlements s
  where s.anchor_reading_id=(old_line.basis_snapshot->>'anchor_reading_id')::uuid
   and s.meter_id=(old_line.basis_snapshot->>'meter_id')::uuid)
 then raise exception 'settled_estimate_revision_review'; end if;
 water_rate:=old_line.unit_price;
 select jsonb_agg(case when x->>'kind'='water_estimate' then
   jsonb_set(jsonb_set(x,'{quantity}',to_jsonb(quantity)),
    '{amount}',to_jsonb(round(quantity*water_rate)::bigint))
   else x end order by ordinality) into base
 from jsonb_array_elements(old.billing_snapshot->'base_lines') with ordinality t(x,ordinality);
 if base is null then raise exception 'invalid_estimate_revision'; end if;
 lines:=motel.adjust_charges(base,old.billing_snapshot->'overrides'||jsonb_build_object('reason',reason),
  p.rent_from is null);
 update motel.readings set estimated_qty=quantity,
  basis=basis||jsonb_build_object('revision_reason',reason,'revised_at',now(),
   'revised_by',auth.uid()) where id=old_line.reading_id and source='estimate';
 if not found then raise exception 'estimate_required'; end if;
 update motel.invoices set state='superseded' where id=iid;
 i:=motel.freeze_invoice(p.id,lines,old.billing_snapshot->'overrides'||jsonb_build_object('reason',reason),old,true);
 update motel.invoices set billing_snapshot=jsonb_set(billing_snapshot,'{base_lines}',base)
 where id=i;
 if motel.available_credit(p.lease_id)<0 then raise exception 'credit_unavailable'; end if;
 perform motel.finish('revise_water_estimate',k,'invoice',i,jsonb_build_object('invoice',i));
 update motel.audit_events set reason=$4 where actor_id=auth.uid()
  and action='revise_water_estimate' and request_key=k;
 return jsonb_build_object('invoice',i);
end $$;
revoke all on function public.revise_water_estimate(uuid,uuid,numeric,text)
 from public,anon,authenticated;
grant execute on function public.revise_water_estimate(uuid,uuid,numeric,text) to authenticated;

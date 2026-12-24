alter table motel.periods add column draft_version integer not null default 0 check(draft_version>=0),
 add column draft_charges jsonb not null default '{}';
alter table motel.invoices add column billing_snapshot jsonb;
alter table motel.audit_events add column reason text;
-- Preserve any earlier fractional measurements. The check applies to new writes.
alter table motel.readings add constraint regular_actual_reading check (
 source <> 'actual' or (end_actual is not null and end_actual=trunc(end_actual) and end_actual>=0 and
 start_actual is not null and end_actual>=start_actual and previous_actual_reading_id is not null)
) not valid;
create function motel.check_invoice_line() returns trigger language plpgsql set search_path='' as $$
begin
 if new.reading_id is not null and not exists(
 select from motel.readings r join motel.invoices i on i.period_id=r.period_id
 where r.id=new.reading_id and i.id=new.invoice_id) then raise exception 'reading_period_mismatch'; end if;
 return new;
end $$;
create trigger line_period before insert or update on motel.invoice_lines for each row execute function motel.check_invoice_line();

create function motel.lock_billing(pid uuid, draft integer default null) returns motel.periods
 language plpgsql set search_path='' as $$
declare row motel.periods;
begin
 perform from motel.leases l join motel.periods p on p.lease_id=l.id where p.id=pid for update of l;
 select * into strict row from motel.periods where id=pid and kind='regular' for update;
 if draft is not null and (row.draft_version<>draft or row.state<>'open') then raise exception 'stale_draft'; end if;
 return row;
end $$;

create function motel.reading_baseline(pid uuid, meter_kind text) returns jsonb
 language plpgsql stable set search_path='' as $$
declare p motel.periods; l motel.leases; m motel.meters; anchor motel.readings; prev_month date;
begin
 select * into strict p from motel.periods where id=pid and kind='regular';
 select * into strict l from motel.leases where id=p.lease_id;
 prev_month:=(p.billing_month-interval '1 month')::date;
 select * into m from motel.meters where room_id=l.room_id and kind=meter_kind
 and tstzrange(installed_at,retired_at,'[)') @> now();
 select r.* into anchor from motel.readings r join motel.periods pr on pr.id=r.period_id
 where pr.lease_id=l.id and r.meter_id=m.id and
 ((p.billing_month=l.first_billing_month and pr.kind='move_in' and r.source='handover') or
 (pr.billing_month=prev_month and pr.kind='regular' and pr.state='issued' and pr.rate_id=p.rate_id and r.source='actual'))
 order by r.segment_no desc limit 1;
 if anchor.id is null then return null; end if;
 return jsonb_build_object('meter',m.id,'reading',anchor.id,
 'value',case when anchor.source='handover' then anchor.start_actual else anchor.end_actual end);
end $$;

create function motel.base_charges(pid uuid) returns jsonb language plpgsql stable set search_path='' as $$
declare p motel.periods; rate motel.lease_rates; charges jsonb; rent bigint;
begin
 select * into strict p from motel.periods where id=pid;
 select * into strict rate from motel.lease_rates where id=p.rate_id;
 rent:=case when p.rent_from is null then 0 else rate.rent end;
 select jsonb_agg(jsonb_build_object('kind',kind,'label',label,'quantity',qty,'unit_price',price,
  'amount',round(qty*price)::bigint,'reading_id',reading,'start',old_value,'end',new_value,
  'source',(select source from motel.readings where id=reading),
  'unit',case kind when 'electricity' then 'kWh' when 'water' then 'm³' when 'rent' then 'tháng'
  when 'internet' then 'đường truyền' else 'khoản' end) order by seq) into charges
 from (
 select 1 seq,'rent' kind,'Tiền phòng' label,1::numeric qty,rent price,null::uuid reading,null::numeric old_value,null::numeric new_value
 union all select case m.kind when 'electricity' then 2 else 3 end, m.kind,
 case m.kind when 'electricity' then 'Điện' else 'Nước' end,r.end_actual-r.start_actual,
 case m.kind when 'electricity' then rate.electric_price else rate.water_price end,r.id,r.start_actual,r.end_actual
 from motel.readings r join motel.meters m on m.id=r.meter_id where r.period_id=pid and r.source='actual'
 union all select 4,'internet','Internet',rate.internet_lines,rate.internet_unit_price,null,null,null
 union all select 5,'fixed','Phí cố định',1,rate.fixed_fee,null,null,null
 ) lines;
 return charges;
end $$;

-- Keep adjustments as separate lines so the original measured quantity and rate stay visible.
create function motel.adjust_charges(base jsonb, overrides jsonb, first_cycle boolean)
 returns jsonb language plpgsql immutable set search_path='' as $$
declare result jsonb:=base; item record; amount bigint; original bigint;
begin
 if overrides is null or jsonb_typeof(overrides)<>'object'
 or overrides-'rent'-'reason'-'ack'-'electricity'-'water'-'internet'-'fixed'-'other'-'discount'<>'{}'::jsonb
 then raise exception 'invalid_override'; end if;
 if overrides-'reason'-'ack'<>'{}'::jsonb
 and (nullif(trim(overrides->>'reason'),'') is null or length(overrides->>'reason')>300)
 then raise exception 'reason_required'; end if;
 for item in select * from (values
 ('rent','Tiền phòng'),('electricity','Điều chỉnh điện'),('water','Điều chỉnh nước'),
 ('internet','Điều chỉnh Internet'),('fixed','Điều chỉnh phí cố định'),
 ('other','Phí khác'),('discount','Giảm trừ')) as fields(kind,label)
 where overrides ? fields.kind loop
  if jsonb_typeof(overrides->item.kind)<>'number' or (overrides->>item.kind) !~ '^-?[0-9]{1,12}$'
  then raise exception 'invalid_override'; end if;
  amount:=(overrides->>item.kind)::bigint;
  if item.kind='rent' then
   if amount<0 then raise exception 'invalid_override'; end if;
   if first_cycle and amount>0 and overrides->'ack' is distinct from 'true'::jsonb then raise exception 'duplicate_rent_warning'; end if;
   result:=jsonb_set(jsonb_set(result,'{0,amount}',to_jsonb(amount)),'{0,unit_price}',to_jsonb(amount));
  elsif amount<>0 then
   if item.kind in ('other','discount') then
    if amount<0 then raise exception 'invalid_override'; end if;
    if item.kind='discount' then amount:=-amount; end if;
   else
    select (line->>'amount')::bigint into original from jsonb_array_elements(base) line where line->>'kind'=item.kind;
    if original is null or original+amount<0 then raise exception 'invalid_override'; end if;
   end if;
   result:=result||jsonb_build_array(jsonb_build_object('kind','adjust_'||item.kind,'label',item.label,
    'quantity',1,'unit','khoản','unit_price',amount,'amount',amount,'start',null,'end',null,'reason',overrides->>'reason'));
  end if;
 end loop;
 if (select sum((line->>'amount')::bigint) from jsonb_array_elements(result) line)<0 then raise exception 'invalid_override'; end if;
 return result;
end $$;

create function motel.charges(pid uuid, overrides jsonb) returns jsonb language sql stable set search_path='' as $$
 select motel.adjust_charges(motel.base_charges(pid),overrides,rent_from is null) from motel.periods where id=pid
$$;

-- Dư chuyển sang chỉ gồm các đích quá khứ. Dư có được hiển thị riêng
-- trong công nợ hiện tại và chỉ sử dụng qua lệnh phân bổ do chủ chọn.
-- VND totals are calculated in the projection. Exports only render these words.
create function motel.vnd_words(amount bigint) returns text
 language plpgsql immutable strict set search_path='' as $$
declare
 digits text[]:=array['không','một','hai','ba','bốn','năm','sáu','bảy','tám','chín'];
 scales text[]:=array['','nghìn','triệu','tỷ','nghìn tỷ','triệu tỷ','tỷ tỷ'];
 result text:=''; chunk text; n bigint:=amount; hundreds int; tens int; units int; g int:=1;
begin
 if n=0 then return 'Không đồng'; end if;
 if n<0 then raise exception 'invalid_amount'; end if;
 while n>0 loop
  hundreds:=n/100%10; tens:=n/10%10; units:=n%10; n:=n/1000;
  if hundreds+tens+units>0 then
   chunk:='';
   if hundreds>0 or n>0 then chunk:=digits[hundreds+1]||' trăm '; end if;
   if tens>1 then chunk:=chunk||digits[tens+1]||' mươi ';
   elsif tens=1 then chunk:=chunk||'mười ';
   elsif units>0 and chunk<>'' then chunk:=chunk||'lẻ '; end if;
   if units>0 then
    chunk:=chunk||case when units=1 and tens>1 then 'mốt'
                     when units=5 and tens>0 then 'lăm' else digits[units+1] end;
   end if;
   result:=trim(trim(chunk)||' '||scales[g])||case when result='' then '' else ' '||result end;
  end if;
  g:=g+1;
 end loop;
 return upper(left(result,1))||substr(result,2)||' đồng';
end $$;

create function motel.billing_identity(lid uuid) returns jsonb
 language sql stable set search_path='' as $$
 select jsonb_build_object('property','SheetProjMotel','room',r.code,
 'tenant',person.display_name,'contract_on',(l.starts_at at time zone 'Asia/Ho_Chi_Minh')::date)
 from motel.leases l join motel.rooms r on r.id=l.room_id
 left join lateral (select p.display_name from motel.lease_members m join motel.people p on p.id=m.person_id
 where m.lease_id=l.id and m.is_primary and m.left_at is null limit 1) person on true
 where l.id=lid
$$;

create function motel.billing_projection(pid uuid, lines jsonb, issued_on date) returns jsonb
 language plpgsql stable set search_path='' as $$
declare p motel.periods; total bigint; prior bigint; opening bigint; paid bigint;
begin
 select * into strict p from motel.periods where id=pid;
 select coalesce(sum((x->>'amount')::bigint),0) into total from jsonb_array_elements(lines) x;
 select coalesce(sum(greatest(t.balance,0)),0) into prior
 from motel.balance_targets(p.lease_id) t join motel.periods previous on previous.id=t.id
 where (previous.billing_month<p.billing_month or
 (previous.billing_month=p.billing_month and previous.kind='move_in')) and previous.id<>pid;
 select coalesce(sum(t.balance),0) into opening from motel.balance_targets(p.lease_id) t
 join motel.opening_balances o on t.opening and t.id=o.id where o.as_of_date<=p.scheduled_on;
 select coalesce(sum(case when pay.kind='reversal' then -a.amount else a.amount end),0) into paid
 from motel.allocations a join motel.payments pay on pay.id=a.payment_id where a.period_id=pid;
 prior:=prior+greatest(opening,0);
 return jsonb_build_object('total',total,'prior',prior,'opening',opening,'paid',paid,
 'payable',greatest(0,prior+total-paid),'payable_words',motel.vnd_words(greatest(0,prior+total-paid)),'issued_on',coalesce(issued_on,(now() at time zone 'Asia/Ho_Chi_Minh')::date),'lines',lines);
end $$;

create function public.get_billing_context(lid uuid) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 perform motel.require_owner();
 return coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'month',p.billing_month,'scheduled',p.scheduled_on,
 'version',p.draft_version,'override',p.draft_charges,'invoice',i.id,'state',p.state,
 'electricity',motel.reading_baseline(p.id,'electricity')->'value','water',motel.reading_baseline(p.id,'water')->'value',
 'lines',draft.lines,'projection',motel.billing_projection(p.id,draft.lines,null)||motel.billing_identity(p.lease_id)) order by p.billing_month)
 from motel.periods p left join motel.invoices i on i.period_id=p.id and i.state='issued'
 cross join lateral (select motel.charges(p.id,p.draft_charges) lines) draft
 where p.lease_id=lid and p.kind='regular'),'[]');
end $$;

create function public.save_reading(k uuid,pid uuid,v int,kind text,reading numeric) returns jsonb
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
 insert into motel.readings(period_id,meter_id,segment_no,source,start_actual,end_actual,previous_actual_reading_id,actual_at,recorded_by)
 values(pid,(baseline->>'meter')::uuid,1,'actual',(baseline->>'value')::numeric,reading,(baseline->>'reading')::uuid,now(),auth.uid())
 on conflict(period_id,meter_id,segment_no) do update set end_actual=excluded.end_actual,actual_at=excluded.actual_at,
 start_actual=excluded.start_actual,previous_actual_reading_id=excluded.previous_actual_reading_id,recorded_by=excluded.recorded_by;
 perform motel.charges(pid,p.draft_charges);
 update motel.periods set draft_version=v+1 where id=pid;
 return motel.finish('reading',k,'period',pid,jsonb_build_object('version',v+1));
end $$;

create function public.save_draft_charges(k uuid,pid uuid,v int,overrides jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare prior jsonb:=motel.claim('draft_charges',k,jsonb_build_array(pid,v,overrides));
begin
 if prior is not null then return prior; end if;
 if v is null then raise exception 'stale_draft'; end if;
 perform motel.lock_billing(pid,v);
 perform motel.charges(pid,overrides);
 update motel.periods set draft_version=v+1,draft_charges=overrides where id=pid;
 perform motel.finish('draft_charges',k,'period',pid,jsonb_build_object('version',v+1));
 update motel.audit_events set reason=overrides->>'reason' where actor_id=auth.uid() and action='draft_charges' and request_key=k;
 return jsonb_build_object('version',v+1);
end $$;

create function motel.freeze_invoice(pid uuid, lines jsonb, overrides jsonb, old motel.invoices, keep_due boolean)
 returns uuid language plpgsql set search_path='' as $$
declare p motel.periods; i uuid:=gen_random_uuid(); rev int:=coalesce(old.revision,0)+1; total bigint; snap jsonb; before_balance bigint; paid bigint;
begin
 select * into strict p from motel.periods where id=pid;
 snap:=motel.billing_projection(pid,lines,(now() at time zone 'Asia/Ho_Chi_Minh')::date) ||
 coalesce(old.billing_snapshot->'identity',motel.billing_identity(p.lease_id)) ||
 jsonb_build_object('identity',coalesce(old.billing_snapshot->'identity',motel.billing_identity(p.lease_id)),
 'month',p.billing_month,'scheduled',p.scheduled_on,'rent_from',p.rent_from,'rent_to',p.rent_to,
 'number','BL-'||i,'revision',rev,
 'base_lines',coalesce(old.billing_snapshot->'base_lines',motel.base_charges(pid)),
 'overrides',overrides);
 total:=(snap->>'total')::bigint; before_balance:=(snap->>'prior')::bigint; paid:=(snap->>'paid')::bigint;
 insert into motel.invoices(id,period_id,revision,number,state,issued_at,received_at,receipt_source,due_on,
 charge_total,prior_balance_snapshot,paid_snapshot,template_version,replaces_id,reason,billing_snapshot)
 values(i,pid,rev,snap->>'number','issued',now(),case when keep_due then old.received_at end,
 case when keep_due then old.receipt_source end,case when keep_due then old.due_on end,total,before_balance,paid,'billing-v1',old.id,overrides->>'reason',snap);
 insert into motel.invoice_lines(invoice_id,seq,kind,label,quantity,unit_price,amount,reading_id,basis_snapshot)
 select i,n,x->>'kind',x->>'label',(x->>'quantity')::numeric,(x->>'unit_price')::bigint,(x->>'amount')::bigint,
 (x->>'reading_id')::uuid,x-'reading_id' from jsonb_array_elements(lines) with ordinality t(x,n);
 return i;
end $$;

create function public.issue_invoice(k uuid,pid uuid,v int) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare prior jsonb:=motel.claim('issue',k,jsonb_build_array(pid,v)); p motel.periods; lines jsonb; i uuid;
begin
 if prior is not null then return prior; end if;
 if v is null then raise exception 'stale_draft'; end if;
 p:=motel.lock_billing(pid,v);
 if p.scheduled_on>(now() at time zone 'Asia/Ho_Chi_Minh')::date then raise exception 'not_due'; end if;
 lines:=motel.charges(pid,p.draft_charges);
 if (select count(*) from jsonb_array_elements(lines) x where x->>'kind' in ('electricity','water'))<>2 then raise exception 'missing_readings'; end if;
 if exists(select from motel.readings r join motel.meters m on m.id=r.meter_id where r.period_id=pid
 and (motel.reading_baseline(pid,m.kind)->>'reading')::uuid is distinct from r.previous_actual_reading_id)
 then raise exception 'reconcile_baseline'; end if;
 i:=motel.freeze_invoice(pid,lines,p.draft_charges,null,false);
 update motel.periods set state='issued' where id=pid;
 return motel.finish('issue',k,'invoice',i,jsonb_build_object('invoice',i));
end $$;

create function public.mark_received(k uuid,iid uuid,received timestamptz) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare prior jsonb:=motel.claim('received',k,jsonb_build_array(iid,received)); i motel.invoices;
begin
 if prior is not null then return prior; end if;
 perform motel.lock_billing((select period_id from motel.invoices where id=iid));
 select * into strict i from motel.invoices where id=iid and state='issued' for update;
 if received is null or not isfinite(received)
 or (received at time zone 'Asia/Ho_Chi_Minh')::date < (i.issued_at at time zone 'Asia/Ho_Chi_Minh')::date
 or (received at time zone 'Asia/Ho_Chi_Minh')::date > (now() at time zone 'Asia/Ho_Chi_Minh')::date
 then raise exception 'invalid_received'; end if;
 if i.received_at is null then
  update motel.invoices set received_at=received,receipt_source='manual',
   due_on=(received at time zone 'Asia/Ho_Chi_Minh')::date+7 where id=iid returning * into i;
 end if;
 return motel.finish('received',k,'invoice',iid,jsonb_build_object('due',i.due_on));
end $$;

revoke execute on all functions in schema motel from public,anon,authenticated;
grant execute on function motel.can_read(uuid) to authenticated;
revoke all on function public.get_billing_context,public.save_reading,public.save_draft_charges,public.issue_invoice,public.mark_received from public,anon,authenticated;
grant execute on function public.get_billing_context,public.save_reading,public.save_draft_charges,public.issue_invoice,public.mark_received to authenticated;

create function motel.last_meter_actual(mid uuid, as_of timestamptz)
 returns table(value numeric, actual_at timestamptz) language sql stable set search_path='' as $$
 select coalesce(r.end_actual,r.start_actual),r.actual_at
 from motel.readings r where r.meter_id=mid and r.source in ('actual','handover','import_anchor')
 and r.actual_at<=as_of and coalesce(r.end_actual,r.start_actual) is not null
 order by r.actual_at desc,r.id desc limit 1
$$;
revoke execute on function motel.last_meter_actual(uuid,timestamptz) from public,anon,authenticated;

create function motel.check_new_handover() returns trigger language plpgsql set search_path='' as $$
declare last_value numeric;
begin
 if new.source='handover' and (tg_op='INSERT' or new.start_actual is distinct from old.start_actual) then
  if new.start_actual<>trunc(new.start_actual) then raise exception 'integer_reading_required'; end if;
  -- open_lease already holds this room row before inserting the handover.
  perform from motel.rooms where id=(select room_id from motel.meters where id=new.meter_id) for update;
  select value into last_value from motel.last_meter_actual(new.meter_id,new.actual_at);
  if new.start_actual<trunc(last_value) then raise exception 'handover_decreased'; end if;
 end if;
 return new;
end $$;
create trigger handover_integer before insert or update on motel.readings
 for each row execute function motel.check_new_handover();
revoke execute on function motel.check_new_handover() from public,anon,authenticated;

create function public.get_handover_context(rid uuid, started timestamptz) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
begin
 perform motel.require_owner();
 return coalesce((select jsonb_object_agg(m.kind,jsonb_build_object('value',anchor.value,'at',anchor.actual_at))
 from motel.meters m cross join lateral motel.last_meter_actual(m.id,started) anchor where m.room_id=rid and tstzrange(m.installed_at,m.retired_at,'[)') @> started),'{}');
end $$;
revoke all on function public.get_handover_context from public,anon,authenticated;
grant execute on function public.get_handover_context to authenticated;

create function motel.room_billing_work(lid uuid, today date)
 returns table(due date, ready boolean) language sql stable set search_path='' as $$
 select s.due,(select count(distinct m.kind)=2 from motel.readings rd
 join motel.meters m on m.id=rd.meter_id where rd.period_id=p.id and rd.source='actual')
 from motel.schedule(lid,today) s left join motel.periods p
 on p.lease_id=lid and p.billing_month=s.month_start and p.kind='regular'
 where p.state is distinct from 'issued'
$$;
revoke execute on function motel.room_billing_work(uuid,date) from public,anon,authenticated;
create or replace function public.get_room_overview() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
 perform motel.require_owner();
 return (select jsonb_agg(jsonb_build_object(
 'id',r.id,'code',r.code,'zone',r.zone,'rent',r.list_price,'defaults',motel.move_in_defaults(),'kind',r.room_kind,'condition',r.condition,'hold',h.id,
 'lease',l.id,'first',l.rent_covered_until,
 'members',(select jsonb_agg(jsonb_build_object('id',m.id,'name',p.display_name,'primary',m.is_primary) order by m.is_primary desc,m.joined_at)
 from motel.lease_members m join motel.people p on p.id=m.person_id where m.lease_id=l.id and m.left_at is null),
 'next',(select min(due) from motel.room_billing_work(l.id,today) where not ready),
 'ready',(select min(due) from motel.room_billing_work(l.id,today) where ready),
 'month',date_trunc('month',today)::date
 ) order by r.route_order nulls last) from motel.rooms r left join motel.leases l on l.room_id=r.id and l.status='active'
 left join motel.holds h on h.room_id=r.id and h.state='active' and h.expires_at>now()
);
end $$;

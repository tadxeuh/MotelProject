-- Order old meter before replacement meter in immutable invoice lines.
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
  order by seq, meter_installed, segment, reading) into charges from (
 select 1 seq,'rent' kind,'Tiền phòng' label,1::numeric qty,rent price,rent amount,
 null::uuid reading,null::numeric old_value,null::numeric new_value,null::text source,
 null::text anchor,null::text meter,null::jsonb basis,
 null::timestamptz meter_installed,null::int segment
 union all
 select case m.kind when 'electricity' then 2 else 3 end,
 case when r.source='estimate' then 'water_estimate' else m.kind end,
 case when r.source='estimate' then 'Nước tạm tính'
      when m.kind='electricity' then 'Điện' else 'Nước thực' end,
 case when r.source='estimate' then r.estimated_qty else r.end_actual-r.start_actual end,
 case when m.kind='electricity' then rate.electric_price else rate.water_price end,
 round((case when r.source='estimate' then r.estimated_qty else r.end_actual-r.start_actual end)*
  (case when m.kind='electricity' then rate.electric_price else rate.water_price end))::bigint,
 r.id,r.start_actual,r.end_actual,r.source,r.previous_actual_reading_id::text,r.meter_id::text,r.basis,m.installed_at,r.segment_no
 from motel.readings r join motel.meters m on m.id=r.meter_id
 where r.period_id=pid and r.source in ('actual','estimate')
 union all
 select 4,'internet','Internet',rate.internet_lines::numeric,rate.internet_unit_price,
 rate.internet_lines*rate.internet_unit_price,null,null,null,null,null,null,null,null,null
 union all
 select 5,'fixed','Phí cố định',1::numeric,rate.fixed_fee,rate.fixed_fee,
 null,null,null,null,null,null,null,null,null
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

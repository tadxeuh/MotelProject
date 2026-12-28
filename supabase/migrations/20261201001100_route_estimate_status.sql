-- Route readiness after estimate metadata is available.
-- A missing period is eligible but never created by this query.
create or replace function public.get_reading_route() returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
 perform motel.require_owner();
 return coalesce((
  select jsonb_agg(jsonb_build_object(
   'room',r.id,'code',r.code,'zone',r.zone,'routeOrder',r.route_order,
   'lease',l.id,'month',work.month_start,'due',work.due,'period',p.id,
   'version',p.draft_version,'invoice',i.id,
   'electricity',case when electric.id is null then 'missing' else 'actual' end,
   'water',case when water.id is null then 'missing'
     when water.source='estimate' and water.basis->>'confirmed'='true' then 'estimate_confirmed'
     when water.source='estimate' then 'estimate_draft' else 'actual' end,
   'visit',case when electric.id is null and water.id is null then 'not_visited'
     when electric.id is null or water.id is null then 'in_progress' else 'visited' end,
   'readiness',case when electric.id is not null and water.source='estimate'
     and water.basis->>'confirmed'='true' then 'ready_with_estimate'
     when electric.id is not null and water.source='actual' then 'ready_actual'
     else 'not_ready' end
  ) order by r.route_order)
  from motel.rooms r
  join motel.leases l on l.room_id=r.id and l.status='active'
  join lateral (
    select s.month_start,s.due from motel.schedule(l.id,today) s
    left join motel.periods existing on existing.lease_id=l.id
      and existing.kind='regular' and existing.billing_month=s.month_start
    where existing.id is null or existing.state<>'issued'
    order by s.month_start limit 1
  ) work on true
  left join motel.periods p on p.lease_id=l.id and p.kind='regular'
   and p.billing_month=work.month_start
  left join motel.invoices i on i.period_id=p.id and i.state='issued'
  left join lateral (
   select rd.id from motel.readings rd join motel.meters m on m.id=rd.meter_id
   where rd.period_id=p.id and rd.source='actual' and m.kind='electricity' limit 1
  ) electric on true
  left join lateral (
   select rd.id,rd.source,rd.basis from motel.readings rd join motel.meters m on m.id=rd.meter_id
   where rd.period_id=p.id and rd.source in ('actual','estimate') and m.kind='water' limit 1
  ) water on true
  where r.room_kind='regular'
 ),'[]'::jsonb);
end $$;
revoke all on function public.get_reading_route() from public,anon,authenticated;
grant execute on function public.get_reading_route() to authenticated;

-- Align the existing room overview with confirmed provisional readiness.
create or replace function motel.room_billing_work(lid uuid, today date)
 returns table(due date, ready boolean) language sql stable set search_path='' as $$
 select s.due,
  exists(select from motel.readings rd join motel.meters m on m.id=rd.meter_id
   where rd.period_id=p.id and m.kind='electricity' and rd.source='actual')
  and exists(select from motel.readings rd join motel.meters m on m.id=rd.meter_id
   where rd.period_id=p.id and m.kind='water' and
    (rd.source='actual' or (rd.source='estimate' and rd.basis->>'confirmed'='true')))
 from motel.schedule(lid,today) s left join motel.periods p
  on p.lease_id=lid and p.billing_month=s.month_start and p.kind='regular'
 where p.state is distinct from 'issued'
$$;

-- Historical reports use actual issue/receipt dates (Vietnam time), not the
-- nominal billing_month. Cutoff is exclusive; revisions replace prior versions.
create function motel.month_report_snapshot(cutoff date)
 returns table(lease_id uuid, opening bigint, billed bigint, cash_net bigint,
  deposit_offset bigint, balance bigint, target_due bigint, overdue bigint,
  deposit_received bigint, deposit_refunded bigint, deposit_held bigint)
 language sql stable set search_path='' as $$
 with boundary as (select cutoff::timestamp at time zone 'Asia/Ho_Chi_Minh' as at),
 effective as (
  select distinct on (i.period_id) i.period_id,p.lease_id,i.charge_total,i.due_on,i.received_at
  from motel.invoices i join motel.periods p on p.id=i.period_id cross join boundary b
  where i.issued_at<b.at and i.state in ('issued','superseded')
  order by i.period_id,i.revision desc
 ), original_opening as (
  select o.id,o.lease_id,o.amount_signed from motel.opening_balances o where o.as_of_date<cutoff
 ), cash_events as (
  select p.lease_id,p.id,p.kind,p.method,
   case p.kind when 'receipt' then p.amount when 'refund' then -p.amount
    when 'reversal' then case original.kind when 'receipt' then -p.amount when 'refund' then p.amount else 0 end
    else 0 end as net
  from motel.payments p left join motel.payments original on original.id=p.reverses_id
  cross join boundary b where p.received_at<b.at
 ), allocated as (
  select coalesce(a.period_id,a.opening_id) id,
   sum(case when e.kind='reversal' then -a.amount else a.amount end) amount
  from motel.allocations a join cash_events e on e.id=a.payment_id cross join boundary b
  where a.applied_at<b.at group by 1
 ), targets as (
  select e.lease_id,e.charge_total-coalesce(a.amount,0) as remaining,
   case when e.received_at < b.at then e.due_on end as due_on
  from effective e left join allocated a on a.id=e.period_id cross join boundary b
  union all
  select o.lease_id,o.amount_signed-coalesce(a.amount,0),null::date
  from original_opening o left join allocated a on a.id=o.id
 ), open_totals as (select o.lease_id,sum(o.amount_signed) amount from original_opening o group by 1),
 charge_totals as (select e.lease_id,sum(e.charge_total) amount from effective e group by 1),
 pay_totals as (select e.lease_id,sum(e.net) filter(where e.method<>'deposit_offset') cash,
  sum(e.net) filter(where e.method='deposit_offset') offset_total from cash_events e group by 1),
 due_totals as (select t.lease_id,sum(greatest(t.remaining,0)) amount,
  sum(greatest(t.remaining,0)) filter(where t.due_on<cutoff-1) late from targets t group by 1),
 deposit_totals as (select d.lease_id, sum(d.amount) filter(where d.kind='receipt') received,
  sum(d.amount) filter(where d.kind='refund') refunded,
  sum(case when d.kind in ('opening','receipt') then d.amount else -d.amount end) held
  from motel.deposits d cross join boundary b where d.occurred_at<b.at group by 1)
 select l.id,coalesce(o.amount,0)::bigint,coalesce(c.amount,0)::bigint,coalesce(p.cash,0)::bigint,
  coalesce(p.offset_total,0)::bigint,
  (coalesce(o.amount,0)+coalesce(c.amount,0)-coalesce(p.cash,0)-coalesce(p.offset_total,0))::bigint,
  coalesce(d.amount,0)::bigint,coalesce(d.late,0)::bigint,
  coalesce(dt.received,0)::bigint,coalesce(dt.refunded,0)::bigint,coalesce(dt.held,0)::bigint
 from motel.leases l left join open_totals o on o.lease_id=l.id
 left join charge_totals c on c.lease_id=l.id left join pay_totals p on p.lease_id=l.id
 left join due_totals d on d.lease_id=l.id left join deposit_totals dt on dt.lease_id=l.id where l.status in ('active','closed');
$$;
revoke all on function motel.month_report_snapshot(date) from public,anon,authenticated;

create function public.get_owner_month_report(report_month date) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare today date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date; cutoff date;
begin
 perform motel.require_owner();
 if report_month is null or not isfinite(report_month) or extract(day from report_month)<>1
  or report_month>today then raise exception 'invalid_report_month'; end if;
 cutoff:=least((report_month+interval '1 month')::date,today+1);
 return (with start_rows as (select * from motel.month_report_snapshot(report_month)),
 end_rows as (select * from motel.month_report_snapshot(cutoff)),
 report_rows as (
  select e.lease_id,r.code,motel.billing_identity(e.lease_id)->>'tenant' tenant,
   s.balance as opening_balance,e.opening-s.opening as imported_opening,
   e.billed-s.billed as charges,e.cash_net-s.cash_net as cash_received,
   e.deposit_offset-s.deposit_offset as deposit_applied,e.balance as closing_balance,
   greatest(e.balance,0) as net_due,greatest(-e.balance,0) as net_credit,e.target_due,e.overdue,
   e.deposit_received-s.deposit_received as deposit_received,e.deposit_refunded-s.deposit_refunded as deposit_refunded,e.deposit_held
  from end_rows e join start_rows s using(lease_id)
  join motel.leases l on l.id=e.lease_id join motel.rooms r on r.id=l.room_id
 ), totals as (
  select coalesce(sum(opening_balance),0) opening_balance,coalesce(sum(imported_opening),0) imported_opening,
   coalesce(sum(charges),0) charges,coalesce(sum(cash_received),0) cash_received,
   coalesce(sum(deposit_applied),0) deposit_applied,coalesce(sum(closing_balance),0) closing_balance,
   coalesce(sum(net_due),0) net_due,coalesce(sum(net_credit),0) net_credit,
   coalesce(sum(target_due),0) target_due,coalesce(sum(overdue),0) overdue,
   coalesce(sum(deposit_received),0) deposit_received,coalesce(sum(deposit_refunded),0) deposit_refunded,
   coalesce(sum(deposit_held),0) deposit_held from report_rows
 ) select jsonb_build_object('month',report_month,'cutoff',cutoff-1,
  'summary',(select to_jsonb(t) from totals t),
  'rows',coalesce((select jsonb_agg(to_jsonb(r) order by r.code,r.lease_id) from report_rows r
   where r.opening_balance<>0 or r.imported_opening<>0 or r.charges<>0 or r.cash_received<>0
    or r.deposit_applied<>0 or r.closing_balance<>0 or r.target_due<>0
    or r.deposit_received<>0 or r.deposit_refunded<>0 or r.deposit_held<>0),'[]'::jsonb)));
end $$;
revoke all on function public.get_owner_month_report(date) from public,anon,authenticated;
grant execute on function public.get_owner_month_report(date) to authenticated;

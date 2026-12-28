-- Owner-only current receivables. All amounts derive from the existing finance
-- functions, so a closed lease remains independent of the next tenant.
create function public.get_owner_receivables() returns jsonb
 language plpgsql stable security definer set search_path='' as $$
begin
 perform motel.require_owner();
 return (with balances as (
  select l.id,l.status,l.starts_at,l.ends_at,r.code,
   motel.billing_identity(l.id)->>'tenant' as tenant,
   motel.lease_balance(l.id) as balance,
   motel.available_credit(l.id) as credit,
   coalesce((select sum(greatest(t.balance,0)) from motel.balance_targets(l.id) t),0)::bigint as allocated_due,
   coalesce((select sum(greatest(t.balance,0)) from motel.balance_targets(l.id) t
    where t.due < (now() at time zone 'Asia/Ho_Chi_Minh')::date),0)::bigint as overdue
  from motel.leases l join motel.rooms r on r.id=l.room_id
  where l.status in ('active','closed')
 ), summary as (
  select coalesce(sum(greatest(balance,0)),0) as net_due,
   coalesce(sum(greatest(-balance,0)),0) as net_credit,
   coalesce(sum(allocated_due),0) as allocated_due,
   coalesce(sum(credit),0) as credit_to_allocate,
   coalesce(sum(overdue),0) as overdue
  from balances
 ) select jsonb_build_object('summary',(select to_jsonb(s) from summary s),
   'closed',coalesce((select jsonb_agg(to_jsonb(b)||jsonb_build_object('targets',
     (select coalesce(jsonb_agg(to_jsonb(t)||jsonb_build_object('month',p.billing_month,'kind',p.kind)
       order by p.billing_month nulls first,t.id),'[]'::jsonb)
      from motel.balance_targets(b.id) t left join motel.periods p on p.id=t.id where t.balance>0))
      order by b.ends_at desc,b.id) from balances b
    where b.status='closed' and (b.allocated_due>0 or b.balance<>0 or b.credit>0)),'[]'::jsonb)));
end $$;
revoke all on function public.get_owner_receivables() from public,anon,authenticated;
grant execute on function public.get_owner_receivables() to authenticated;

-- The same receipt transaction, with an additional closed-lease guard and a
-- net-debt limit under the lease lock. Retrying an already committed key
-- returns its original receipt even if the balance is now zero.
create function public.collect_closed_debt(k uuid,lid uuid,p jsonb) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare prior jsonb:=motel.claim('collect_closed_debt',k,jsonb_build_array(lid,p));
 amount bigint; applied bigint; result jsonb;
begin
 if prior is not null then return prior; end if;
 perform from motel.leases where id=lid and status='closed' for update;
 if not found then raise exception 'closed_lease_required'; end if;
 if p->>'amount' is null or (p->>'amount') !~ '^[0-9]{1,12}$' then raise exception 'invalid_amount'; end if;
 amount:=(p->>'amount')::bigint;
 if amount<=0 or amount>motel.lease_balance(lid) then raise exception 'closed_debt_exceeded'; end if;
 select coalesce(sum((a->>'amount')::bigint),0) into applied from jsonb_array_elements(p->'allocations') a;
 if applied<>amount then raise exception 'invalid_allocation'; end if;
 result:=motel.finance('receipt',k,lid,p);
 return motel.finish('collect_closed_debt',k,'payment',(result->>'payment')::uuid,result);
end $$;
revoke all on function public.collect_closed_debt(uuid,uuid,jsonb) from public,anon,authenticated;
grant execute on function public.collect_closed_debt(uuid,uuid,jsonb) to authenticated;

create or replace function public.reconcile_mt02_command(op text,k uuid) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare actor uuid:=motel.require_owner(); saved jsonb;
begin
 if op is null or op not in ('open_lease','members','ensure','reading','draft_charges','issue',
  'received','receipt','credit','refund','reverse','revise','water_estimate',
  'confirm_water_estimate','replace_meter','revise_water_estimate',
  'open_checkout','settle_deposit','complete_handover','collect_closed_debt') then raise exception 'invalid_command'; end if;
 insert into motel.command_keys(actor_id,action,request_key,payload_fingerprint)
 values(actor,op,k,''::bytea) on conflict do nothing;
 perform motel.require_owner();
 select result_ref into saved from motel.command_keys where actor_id=actor and action=op and request_key=k;
 return jsonb_build_object('committed',saved is not null,'result',saved);
end $$;

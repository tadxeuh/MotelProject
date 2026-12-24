-- Allocation signs follow the transaction being reversed, while cash flow
-- excludes internal credit applications.
create function motel.balance_targets(lid uuid) returns table(id uuid, invoice uuid, opening boolean, due date, balance bigint)
 language sql stable set search_path='' as $$
 with targets as (
 select p.id,i.id invoice,false opening,i.due_on due,i.charge_total amount
 from motel.periods p join motel.invoices i on i.period_id=p.id and i.state='issued' where p.lease_id=lid
 union all select o.id,null,true,null,o.amount_signed from motel.opening_balances o where o.lease_id=lid
 ), allocated as (
 select coalesce(a.period_id,a.opening_id) id,sum(case when p.kind='reversal' then -a.amount else a.amount end) amount
 from motel.allocations a join motel.payments p on p.id=a.payment_id where p.lease_id=lid group by 1
 )
 select t.id,t.invoice,t.opening,t.due,(t.amount-coalesce(a.amount,0))::bigint
 from targets t left join allocated a on a.id=t.id
$$;
create function motel.lease_balance(lid uuid) returns bigint language sql stable set search_path='' as $$
 select (coalesce((select sum(i.charge_total) from motel.invoices i join motel.periods p on p.id=i.period_id
 where p.lease_id=lid and i.state='issued'),0)
 + coalesce((select amount_signed from motel.opening_balances where lease_id=lid),0)
 - coalesce((select sum(case p.kind when 'receipt' then p.amount when 'refund' then -p.amount
 when 'reversal' then case original.kind when 'receipt' then -p.amount when 'refund' then p.amount else 0 end
 else 0 end) from motel.payments p left join motel.payments original on original.id=p.reverses_id
 where p.lease_id=lid),0))::bigint
$$;
create function motel.available_credit(lid uuid) returns bigint language sql stable set search_path='' as $$
 select (coalesce(sum(greatest(balance,0)),0)-motel.lease_balance(lid))::bigint from motel.balance_targets(lid)
$$;

create function motel.recent_owner() returns void language plpgsql set search_path='' as $$
begin
 perform motel.require_owner();
 if not exists(select from auth.sessions where id=(auth.jwt()->>'session_id')::uuid
 and user_id=auth.uid() and created_at>clock_timestamp()-interval '5 minutes') then raise exception 'reauth_required'; end if;
end $$;

create or replace function motel.validate_allocation() returns trigger language plpgsql set search_path='' as $$
declare pay motel.payments;
begin
 select * into strict pay from motel.payments where id=new.payment_id for update;
 if pay.kind='reversal' then
  if not exists(select from motel.allocations a join motel.payments original on original.id=a.payment_id
  where a.payment_id=pay.reverses_id and original.lease_id=pay.lease_id
  and (a.period_id,a.invoice_id,a.opening_id,a.amount) is not distinct from (new.period_id,new.invoice_id,new.opening_id,new.amount))
  then raise exception 'invalid_reversal_allocation'; end if;
 elsif new.opening_id is not null then
  if not exists(select from motel.opening_balances where id=new.opening_id and lease_id=pay.lease_id)
  then raise exception 'invalid_opening'; end if;
 elsif not exists(select from motel.periods p join motel.invoices i on i.period_id=p.id
 where p.id=new.period_id and i.id=new.invoice_id and i.state='issued' and p.lease_id=pay.lease_id)
 then raise exception 'invalid_invoice'; end if;
 if new.amount+(select coalesce(sum(amount),0) from motel.allocations
 where payment_id=pay.id and id<>new.id)>pay.amount then raise exception 'overallocated'; end if;
 return new;
end $$;

create function motel.finance(op text,k uuid,lid uuid,p jsonb) returns jsonb language plpgsql set search_path='' as $$
declare prior jsonb:=motel.claim(op,k,jsonb_build_array(lid,p)); total bigint; method text; payment uuid;
 orig motel.payments; target record; a jsonb; alloc bigint; allocated bigint:=0; why text:=nullif(trim(p->>'reason'),'');
begin
 if prior is not null then return prior; end if;
 if op in ('refund','reverse','credit') then perform motel.recent_owner(); end if;
 perform from motel.leases where id=lid for update;
 if not found then raise exception 'invalid_lease'; end if;
 if op='reverse' then
  select * into strict orig from motel.payments where id=(p->>'payment')::uuid and lease_id=lid
  and kind in ('receipt','refund','credit_apply') and deposit_id is null for update;
  total:=orig.amount; method:=orig.method;
 else
  if (p->>'amount') is null or (p->>'amount') !~ '^[0-9]{1,12}$' then raise exception 'invalid_amount'; end if;
  total:=(p->>'amount')::bigint;
  method:=case when op='credit' then 'cash' else p->>'method' end;
  if total<=0 or method is null or method not in ('cash','bank') then raise exception 'invalid_amount'; end if;
  if op in ('refund','credit') and total>motel.available_credit(lid) then raise exception 'credit_unavailable'; end if;
 end if;
 if op in ('refund','reverse','credit') and (why is null or length(why)>300) then raise exception 'reason_required'; end if;
 if method='bank' and op in ('receipt','refund') and nullif(trim(p->>'reference'),'') is null then raise exception 'bank_reference_required'; end if;
 insert into motel.payments(lease_id,amount,kind,method,received_at,provider,external_ref,reverses_id)
 values(lid,total,case op when 'reverse' then 'reversal' when 'credit' then 'credit_apply' else op end,method,now(),
 case when method='bank' and op in ('receipt','refund') then 'manual' end,
 case when method='bank' and op in ('receipt','refund') then trim(p->>'reference') end,orig.id)
 returning id into payment;
 if op='reverse' then
  insert into motel.allocations(payment_id,period_id,invoice_id,opening_id,amount)
  select payment,period_id,invoice_id,opening_id,amount from motel.allocations where payment_id=orig.id;
 elsif op in ('receipt','credit') then
  for a in select value from jsonb_array_elements(coalesce(p->'allocations','[]')) order by value->>'id' loop
   if a->>'amount' is null or (a->>'amount') !~ '^[0-9]{1,12}$' then raise exception 'invalid_allocation'; end if;
   alloc:=(a->>'amount')::bigint;
   select * into strict target from motel.balance_targets(lid) where id=(a->>'id')::uuid;
   if alloc<=0 or alloc>target.balance or allocated+alloc>total then raise exception 'invalid_allocation'; end if;
   if not target.opening and (a->>'invoice')::uuid is distinct from target.invoice then raise exception 'stale_invoice'; end if;
   insert into motel.allocations(payment_id,period_id,invoice_id,opening_id,amount) values(payment,
   case when not target.opening then target.id end,target.invoice,case when target.opening then target.id end,alloc);
   allocated:=allocated+alloc;
  end loop;
  if op='credit' and allocated<>total then raise exception 'credit_allocation_required'; end if;
 end if;
 if motel.available_credit(lid)<0 then raise exception 'credit_unavailable'; end if;
 perform motel.finish(op,k,'payment',payment,jsonb_build_object('payment',payment));
 update motel.audit_events set reason=why where actor_id=auth.uid() and action=op and request_key=k;
 return jsonb_build_object('payment',payment);
end $$;

create function public.record_payment(k uuid,lid uuid,p jsonb) returns jsonb language sql security definer set search_path='' as $$
 select motel.finance('receipt',k,lid,p)
$$;
create function public.apply_credit(k uuid,lid uuid,p jsonb) returns jsonb language sql security definer set search_path='' as $$
 select motel.finance('credit',k,lid,p)
$$;
create function public.refund_credit(k uuid,lid uuid,p jsonb) returns jsonb language sql security definer set search_path='' as $$
 select motel.finance('refund',k,lid,p)
$$;
create function public.reverse_payment(k uuid,lid uuid,p jsonb) returns jsonb language sql security definer set search_path='' as $$
 select motel.finance('reverse',k,lid,p)
$$;

create function public.revise_invoice(k uuid,iid uuid,overrides jsonb,keep_due boolean default true) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare prior jsonb:=motel.claim('revise',k,jsonb_build_array(iid,overrides,keep_due)); old motel.invoices; p motel.periods;
 lines jsonb; rent_line jsonb; i uuid;
begin
 if prior is not null then return prior; end if;
 perform motel.recent_owner();
 p:=motel.lock_billing((select period_id from motel.invoices where id=iid));
 select * into strict old from motel.invoices where id=iid and state='issued' for update;
 if nullif(trim(overrides->>'reason'),'') is null or length(overrides->>'reason')>300 or not (overrides ? 'rent')
 then raise exception 'reason_required'; end if;
 rent_line:=motel.charges(p.id,overrides)->0;
 lines:=jsonb_set(old.billing_snapshot->'lines','{0}',rent_line);
 update motel.invoices set state='superseded' where id=iid;
 i:=motel.freeze_invoice(p.id,lines,overrides,old,keep_due);
 if motel.available_credit(p.lease_id)<0 then raise exception 'credit_unavailable'; end if;
 perform motel.finish('revise',k,'invoice',i,jsonb_build_object('invoice',i));
 update motel.audit_events set reason=overrides->>'reason' where actor_id=auth.uid() and action='revise' and request_key=k;
 return jsonb_build_object('invoice',i);
end $$;

create function public.get_invoice_detail(iid uuid) returns jsonb
 language plpgsql stable security definer set search_path='' as $$
declare i motel.invoices; lid uuid; current_balance bigint;
begin
 perform motel.require_owner();
 select * into strict i from motel.invoices where id=iid and billing_snapshot is not null;
 select lease_id into strict lid from motel.periods where id=i.period_id;
 select balance into current_balance from motel.balance_targets(lid) where id=i.period_id;
 return jsonb_build_object('snapshot',i.billing_snapshot,'state',i.state,'period',i.period_id,
 'received',i.received_at,'due',i.due_on,'balance',current_balance,
 'overdue',i.state='issued' and i.due_on is not null and i.due_on<(now() at time zone 'Asia/Ho_Chi_Minh')::date and current_balance>0,
 'leaseBalance',motel.lease_balance(lid),'credit',motel.available_credit(lid),
 'targets',(select jsonb_agg(to_jsonb(t) || jsonb_build_object('month',p.billing_month) order by p.billing_month nulls first)
 from motel.balance_targets(lid) t left join motel.periods p on p.id=t.id),
 'revisions',(select jsonb_agg(jsonb_build_object('id',v.id,'revision',v.revision) order by v.revision desc)
 from motel.invoices v where v.period_id=i.period_id),
 'payments',(select jsonb_agg(jsonb_build_object('id',id,'amount',amount,'kind',kind,'method',method,'at',received_at,
 'reversed',exists(select from motel.payments rev where rev.reverses_id=pay.id),
 'reversible',deposit_id is null and kind<>'reversal') order by received_at desc,id)
 from motel.payments pay where pay.lease_id=lid));
end $$;

revoke execute on all functions in schema motel from public,anon,authenticated;
grant execute on function motel.can_read(uuid) to authenticated;
revoke all on function public.record_payment, public.apply_credit, public.refund_credit, public.reverse_payment,
 public.revise_invoice, public.get_invoice_detail from public,anon,authenticated;
grant execute on function public.record_payment, public.apply_credit, public.refund_credit, public.reverse_payment,
 public.revise_invoice, public.get_invoice_detail to authenticated;

create or replace function public.reconcile_mt02_command(op text,k uuid) returns jsonb
 language plpgsql security definer set search_path='' as $$
declare actor uuid:=motel.require_owner(); saved jsonb;
begin
 if op is null or op not in ('open_lease','members','ensure','reading','draft_charges','issue','received','receipt','credit','refund','reverse','revise') then raise exception 'invalid_command'; end if;
 insert into motel.command_keys(actor_id,action,request_key,payload_fingerprint)
 values(actor,op,k,''::bytea) on conflict do nothing;
 perform motel.require_owner();
 select result_ref into saved from motel.command_keys where actor_id=actor and action=op and request_key=k;
 return jsonb_build_object('committed',saved is not null,'result',saved);
end $$;

-- A single owner-only read for the group review screen. Invoice issue stays
-- one transaction per room through the existing issue_invoice RPC.
create function public.get_group_billing_context() returns jsonb
 language plpgsql stable security definer set search_path='' as $$
begin
 perform motel.require_owner();
 return coalesce((
  select jsonb_agg(jsonb_build_object(
   'room',r.id,'code',r.code,'lease',l.id,
   'periods',public.get_billing_context(l.id)) order by r.route_order)
  from motel.rooms r join motel.leases l on l.room_id=r.id and l.status='active'
  where r.room_kind='regular'
 ),'[]'::jsonb);
end $$;
revoke all on function public.get_group_billing_context() from public,anon,authenticated;
grant execute on function public.get_group_billing_context() to authenticated;

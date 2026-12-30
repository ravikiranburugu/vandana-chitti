-- Apply once after 20261228062433_staff_only_logins.sql.
-- Extend the existing command gateway; preserve the financial command engine.
begin;
create or replace function public.admin_command(action text,payload jsonb,request_id uuid)
returns void language plpgsql security definer set search_path='' as $$
declare
  target uuid;
  previous public.requests;
  old_member public.members;
  next_name text;
  next_phone text;
begin
  if not private.can_manage() then raise exception 'Business management access required'; end if;
  if action is distinct from 'update_member' then
    perform private.business_command(action,payload,request_id);
    return;
  end if;
  if request_id is null then raise exception 'Request identifier is required'; end if;
  perform pg_advisory_xact_lock(104729);
  select * into previous from public.requests r where r.id=request_id;
  if found then
    if previous.actor=auth.uid() and previous.action=admin_command.action and previous.payload=admin_command.payload then return; end if;
    raise exception 'Request identifier already used';
  end if;
  if jsonb_typeof(payload) is distinct from 'object' then raise exception 'Enter member details'; end if;
  target := (payload->>'member_id')::uuid;
  next_name := trim(payload->>'name');
  next_phone := trim(coalesce(payload->>'phone',''));
  if next_name is null or length(next_name) not between 1 and 120 then raise exception 'Enter a member name between 1 and 120 characters'; end if;
  if length(next_phone)>30 then raise exception 'Phone number must be at most 30 characters'; end if;
  select * into old_member from public.members where id=target for update;
  if not found then raise exception 'Member not found'; end if;
  update public.members set name=next_name,phone=next_phone where id=target;
  insert into public.requests(id,actor,action,payload)
    values(request_id,auth.uid(),admin_command.action,admin_command.payload);
  insert into public.audit(actor,action,details) values(auth.uid(),'member.update',
    jsonb_build_object('member_id',target,
      'before',jsonb_build_object('name',old_member.name,'phone',old_member.phone),
      'after',jsonb_build_object('name',next_name,'phone',next_phone)));
end $$;
revoke all on function public.admin_command(text,jsonb,uuid) from public,anon;
grant execute on function public.admin_command(text,jsonb,uuid) to authenticated;
commit;

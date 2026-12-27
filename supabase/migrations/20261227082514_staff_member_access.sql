-- Additive migration. Apply AFTER 001_chitti.sql, once, as one transaction.
begin;
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create table public.app_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check(role in ('staff','member')),
  member_id uuid unique references public.members(id),
  name text not null check(length(trim(name)) between 1 and 120),
  identifier text not null unique check(length(identifier) between 3 and 254),
  active boolean not null default true,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  check ((role='member' and member_id is not null and identifier ~ '^\+[1-9][0-9]{7,14}$') or (role='staff' and member_id is null and identifier like '%@%'))
);
alter table public.app_accounts enable row level security;
revoke all on public.app_accounts from public, anon, authenticated;
grant select on public.app_accounts to authenticated;
grant all on public.app_accounts to service_role;

create function private.is_admin() returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.admins where user_id=auth.uid());
$$;
create function private.can_manage() returns boolean language sql stable security definer set search_path='' as $$
  select private.is_admin() or exists(select 1 from public.app_accounts where user_id=auth.uid() and role='staff' and active);
$$;
create function private.member_id() returns uuid language sql stable security definer set search_path='' as $$
  select member_id from public.app_accounts where user_id=auth.uid() and role='member' and active;
$$;
create function private.member_group(gid uuid) returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.seats s join public.groups g on g.id=s.group_id where s.member_id=private.member_id() and s.group_id=gid and g.status in ('active','completed'));
$$;
revoke all on function private.is_admin(),private.can_manage(),private.member_id(),private.member_group(uuid) from public, anon, authenticated;
grant execute on function private.is_admin(),private.can_manage(),private.member_id(),private.member_group(uuid) to authenticated;

create policy account_read on public.app_accounts for select to authenticated using(private.is_admin() or user_id=auth.uid());
do $$ declare t text; begin
 foreach t in array array['groups','members','seats','months','lifts','entries','audit'] loop
   execute format('drop policy admin_read on public.%I',t);
 end loop;
end $$;
create policy group_access on public.groups for select to authenticated using(private.can_manage() or private.member_group(id));
create policy member_access on public.members for select to authenticated using(private.can_manage() or id=private.member_id());
create policy seat_access on public.seats for select to authenticated using(private.can_manage() or (member_id=private.member_id() and private.member_group(group_id)));
create policy month_access on public.months for select to authenticated using(private.can_manage() or private.member_group(group_id));
create policy lift_access on public.lifts for select to authenticated using(private.can_manage() or (private.member_group(group_id) and exists(select 1 from public.seats s where s.id=seat_id and s.member_id=private.member_id())));
create policy entry_access on public.entries for select to authenticated using(private.can_manage() or (kind in ('collection','payout') and private.member_group(group_id) and exists(select 1 from public.seats s where s.id=seat_id and s.member_id=private.member_id())));
create policy audit_access on public.audit for select to authenticated using(private.can_manage() and (action not like 'account.%' or private.is_admin()));

create function public.current_access() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare a public.app_accounts;
begin
 if private.is_admin() then return jsonb_build_object('role','admin','member_id',null); end if;
 select * into a from public.app_accounts where user_id=auth.uid() and active;
 if not found then raise exception 'This account has no active application access. Contact the administrator.'; end if;
 return jsonb_build_object('role',a.role,'member_id',a.member_id);
end $$;
revoke all on function public.current_access() from public, anon;
grant execute on function public.current_access() to authenticated;

-- Relocate the existing financial engine to a non-exposed schema and preserve its rules.
alter function public.admin_command(text,jsonb,uuid) rename to business_command;
alter function public.business_command(text,jsonb,uuid) set schema private;
do $$ declare definition text; guard text := 'not exists(select 1 from public.admins where user_id=auth.uid())'; begin
 definition:=pg_get_functiondef('private.business_command(text,jsonb,uuid)'::regprocedure);
 if position(guard in definition)=0 then raise exception 'Unexpected financial command definition; migration aborted'; end if;
 definition:=replace(definition,guard,'not private.can_manage()');
 -- The old function qualified its parameters using its original name.
 definition:=replace(definition,'admin_command.action','business_command.action');
 definition:=replace(definition,'admin_command.payload','business_command.payload');
 execute definition;
end $$;
revoke all on function private.business_command(text,jsonb,uuid) from public,anon,authenticated;
create function public.admin_command(action text,payload jsonb,request_id uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not private.can_manage() then raise exception 'Business management access required'; end if;
 perform private.business_command(action,payload,request_id);
end $$;
revoke all on function public.admin_command(text,jsonb,uuid) from public,anon;
grant execute on function public.admin_command(text,jsonb,uuid) to authenticated;

-- Invoker security means table RLS applies to BOTH direct API reads and this snapshot.
create or replace function public.read_state() returns jsonb language plpgsql security invoker set search_path='' as $$
begin
 perform public.current_access();
 return jsonb_build_object(
 'groups',(select coalesce(jsonb_agg(t order by t.start,t.name),'[]') from public.groups t),
 'members',(select coalesce(jsonb_agg(t order by t.name),'[]') from public.members t),
 'seats',(select coalesce(jsonb_agg(t order by t.number),'[]') from public.seats t),
 'months',(select coalesce(jsonb_agg(t order by t.number),'[]') from public.months t),
 'lifts',(select coalesce(jsonb_agg(t),'[]') from public.lifts t),
 'entries',(select coalesce(jsonb_agg(t order by t.created_at),'[]') from public.entries t),
 'audit',(select coalesce(jsonb_agg(t order by t.created_at desc),'[]') from public.audit t));
end $$;
revoke all on function public.read_state() from public,anon;
grant execute on function public.read_state() to authenticated;

-- Only the server-side service role may link an Auth user to an application role.
create function public.register_account(actor uuid,target uuid,account_role text,member uuid,display_name text,login_identifier text) returns void language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.admins where user_id=actor) then raise exception 'Administrator access required'; end if;
 if exists(select 1 from public.admins where user_id=target) then raise exception 'Existing administrators cannot be relinked'; end if;
 perform pg_advisory_xact_lock(104729);
 insert into public.app_accounts(user_id,role,member_id,name,identifier,created_by) values(target,account_role,member,display_name,login_identifier,actor);
 if account_role='member' then update public.members set phone=login_identifier where id=member; end if;
 insert into public.audit(actor,action,details) values(actor,'account.create',jsonb_build_object('user_id',target,'role',account_role,'member_id',member));
end $$;
revoke all on function public.register_account(uuid,uuid,text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.register_account(uuid,uuid,text,uuid,text,text) to service_role;

create function public.set_account_active(target uuid,enabled boolean) returns void language plpgsql security definer set search_path='' as $$
begin
 if not private.is_admin() then raise exception 'Administrator access required'; end if;
 if enabled is null then raise exception 'Access status is required'; end if;
 update public.app_accounts set active=enabled where user_id=target;
 if not found then raise exception 'Managed account not found'; end if;
 insert into public.audit(actor,action,details) values(auth.uid(),'account.access',jsonb_build_object('user_id',target,'active',enabled));
end $$;
create function public.record_account_reset(target uuid) returns void language plpgsql security definer set search_path='' as $$
begin
 if not private.is_admin() or not exists(select 1 from public.app_accounts where user_id=target) then raise exception 'Administrator access to managed account required'; end if;
 insert into public.audit(actor,action,details) values(auth.uid(),'account.password_reset',jsonb_build_object('user_id',target));
end $$;
revoke all on function public.set_account_active(uuid,boolean),public.record_account_reset(uuid) from public,anon;
grant execute on function public.set_account_active(uuid,boolean),public.record_account_reset(uuid) to authenticated;
commit;

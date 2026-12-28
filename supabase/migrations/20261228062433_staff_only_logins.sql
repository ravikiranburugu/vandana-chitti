-- Apply once AFTER 20261227182127_member_email_login.sql.
-- Members remain business records. Preserve all Auth identities and history.
begin;

update public.app_accounts set active=false where role='member';
alter table public.app_accounts add constraint staff_only_active_accounts
  check (role='staff' or (role='member' and not active));

-- Remove member access even for clients carrying an existing valid Auth token.
create or replace function private.member_id() returns uuid
language sql stable security definer set search_path='' as $$ select null::uuid; $$;
create or replace function private.member_group(gid uuid) returns boolean
language sql stable security definer set search_path='' as $$ select false; $$;

do $$ declare t text; p text; begin
  for t,p in select * from (values
    ('groups','group_access'), ('members','member_access'),
    ('seats','seat_access'), ('months','month_access'),
    ('lifts','lift_access'), ('entries','entry_access')
  ) as policies(table_name,policy_name) loop
    execute format('drop policy %I on public.%I',p,t);
    execute format('create policy %I on public.%I for select to authenticated using (private.can_manage())',p,t);
  end loop;
end $$;
drop policy account_read on public.app_accounts;
create policy account_read on public.app_accounts for select to authenticated
  using(private.is_admin() or (user_id=auth.uid() and role='staff' and active));

create or replace function public.current_access() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if private.is_admin() then return jsonb_build_object('role','admin','member_id',null); end if;
  if exists(select 1 from public.app_accounts where user_id=auth.uid() and role='staff' and active)
    then return jsonb_build_object('role','staff','member_id',null); end if;
  raise exception 'Only administrators and active staff can access this application.';
end $$;

create or replace function public.register_account(actor uuid,target uuid,account_role text,member uuid,display_name text,login_identifier text)
returns void language plpgsql security definer set search_path='' as $$
declare normalized_email text:=lower(trim(login_identifier));
begin
  if not exists(select 1 from public.admins where user_id=actor) then raise exception 'Administrator access required'; end if;
  if account_role is distinct from 'staff' or member is not null then raise exception 'Only staff logins can be created'; end if;
  if exists(select 1 from public.admins where user_id=target) then raise exception 'Existing administrators cannot be relinked'; end if;
  if normalized_email is null or normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'A valid login email is required'; end if;
  if not exists(select 1 from auth.users where id=target and lower(auth.users.email)=normalized_email and email_confirmed_at is not null) then raise exception 'Auth account must have this confirmed email'; end if;
  perform pg_advisory_xact_lock(104729);
  insert into public.app_accounts(user_id,role,member_id,name,identifier,created_by,login_type)
    values(target,'staff',null,display_name,normalized_email,actor,'email');
  insert into public.audit(actor,action,details) values(actor,'account.create',jsonb_build_object('user_id',target,'role','staff'));
end $$;

create or replace function public.set_account_active(target uuid,enabled boolean) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not private.is_admin() then raise exception 'Administrator access required'; end if;
  if enabled is null then raise exception 'Access status is required'; end if;
  update public.app_accounts set active=enabled where user_id=target and role='staff';
  if not found then raise exception 'Staff account not found'; end if;
  insert into public.audit(actor,action,details) values(auth.uid(),'account.access',jsonb_build_object('user_id',target,'active',enabled));
end $$;
create or replace function public.record_account_reset(target uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
  if not private.is_admin() or not exists(select 1 from public.app_accounts where user_id=target and role='staff') then raise exception 'Administrator access to staff account required'; end if;
  insert into public.audit(actor,action,details) values(auth.uid(),'account.password_reset',jsonb_build_object('user_id',target));
end $$;

-- Keep an explicit denial for older deployed code; never revive member accounts.
create or replace function public.convert_member_email(actor uuid,target uuid,login_email text) returns void
language plpgsql security definer set search_path='' as $$
begin raise exception 'Member logins are not supported'; end $$;
revoke all on function public.convert_member_email(uuid,uuid,text) from public,anon,authenticated,service_role;

revoke all on function public.current_access(),public.set_account_active(uuid,boolean),public.record_account_reset(uuid) from public,anon;
grant execute on function public.current_access(),public.set_account_active(uuid,boolean),public.record_account_reset(uuid) to authenticated;
revoke all on function public.register_account(uuid,uuid,text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.register_account(uuid,uuid,text,uuid,text,text) to service_role;
revoke all on function private.member_id(),private.member_group(uuid) from public,anon,authenticated;

commit;

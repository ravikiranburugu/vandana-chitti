-- Apply once AFTER 20261227082514_staff_member_access.sql. Do not rerun old migrations.
begin;
alter table public.app_accounts add column login_type text not null default 'email' check(login_type in ('email','legacy_phone'));
-- Preserve existing phone accounts until an admin supplies their actual email.
update public.app_accounts set login_type='legacy_phone' where role='member' and identifier ~ '^\+[1-9][0-9]{7,14}$';
alter table public.app_accounts drop constraint app_accounts_check;
update public.app_accounts set identifier=lower(trim(identifier)) where login_type='email';
alter table public.app_accounts add constraint account_member_role_check check((role='member' and member_id is not null) or (role='staff' and member_id is null));
alter table public.app_accounts add constraint account_login_identifier_check check(
 (login_type='email' and identifier=lower(trim(identifier)) and identifier ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$')
 or (login_type='legacy_phone' and role='member' and identifier ~ '^\+[1-9][0-9]{7,14}$')
);
create unique index account_email_unique on public.app_accounts(lower(identifier)) where login_type='email';

create or replace function public.register_account(actor uuid,target uuid,account_role text,member uuid,display_name text,login_identifier text) returns void language plpgsql security definer set search_path='' as $$
declare normalized_email text:=lower(trim(login_identifier));
begin
 if not exists(select 1 from public.admins where user_id=actor) then raise exception 'Administrator access required'; end if;
 if exists(select 1 from public.admins where user_id=target) then raise exception 'Existing administrators cannot be relinked'; end if;
 if normalized_email is null or normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'A valid login email is required'; end if;
 if not exists(select 1 from auth.users where id=target and lower(auth.users.email)=normalized_email and email_confirmed_at is not null) then raise exception 'Auth account must have this confirmed email'; end if;
 perform pg_advisory_xact_lock(104729);
 insert into public.app_accounts(user_id,role,member_id,name,identifier,created_by,login_type) values(target,account_role,member,display_name,normalized_email,actor,'email');
 -- A login email is not a phone contact. Preserve public.members.phone.
 insert into public.audit(actor,action,details) values(actor,'account.create',jsonb_build_object('user_id',target,'role',account_role,'member_id',member));
end $$;
revoke all on function public.register_account(uuid,uuid,text,uuid,text,text) from public,anon,authenticated;
grant execute on function public.register_account(uuid,uuid,text,uuid,text,text) to service_role;

create function public.convert_member_email(actor uuid,target uuid,login_email text) returns void language plpgsql security definer set search_path='' as $$
declare normalized_email text:=lower(trim(login_email)); a public.app_accounts;
begin
 if not exists(select 1 from public.admins where user_id=actor) then raise exception 'Administrator access required'; end if;
 if normalized_email is null or normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then raise exception 'A valid login email is required'; end if;
 perform pg_advisory_xact_lock(104729);
 select * into a from public.app_accounts where user_id=target for update;
 if not found or a.role<>'member' then raise exception 'Member account not found'; end if;
 if not exists(select 1 from auth.users where id=target and lower(auth.users.email)=normalized_email and email_confirmed_at is not null) then raise exception 'Update and confirm the Auth email first'; end if;
 if a.login_type='email' then
   if a.identifier=normalized_email then return; end if;
   raise exception 'This member already has an email login';
 end if;
 update public.app_accounts set identifier=normalized_email,login_type='email' where user_id=target;
 insert into public.audit(actor,action,details) values(actor,'account.email_conversion',jsonb_build_object('user_id',target,'member_id',a.member_id));
end $$;
revoke all on function public.convert_member_email(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.convert_member_email(uuid,uuid,text) to service_role;
commit;

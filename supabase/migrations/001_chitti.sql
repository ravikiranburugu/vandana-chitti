-- Apply once in a new Supabase project. All amounts are integer paise.
create table public.admins (user_id uuid primary key references auth.users(id));
alter table public.admins enable row level security;
create policy own_admin on public.admins for select to authenticated using (user_id = auth.uid());

create table public.groups (
 id uuid primary key default gen_random_uuid(), name text not null check (length(trim(name)) between 1 and 120),
 value bigint not null check (value in (10000000,20000000,50000000)),
 count integer not null check (count in (10,20,30)), start date not null check (extract(day from start)=1),
 before bigint not null check (before between 1 and 1000000000), after bigint not null check (after between 1 and 1000000000 and after>=before),
 status text not null default 'draft' check (status in ('draft','active','completed'))
);
create table public.members (id uuid primary key default gen_random_uuid(), name text not null check(length(trim(name)) between 1 and 120), phone text not null default '' check(length(phone)<=30));
create table public.seats (id uuid primary key default gen_random_uuid(), group_id uuid not null references public.groups, member_id uuid not null references public.members, number integer not null check(number between 1 and 30), unique(group_id,number) deferrable initially deferred, unique(id,group_id));
create table public.months (id uuid primary key default gen_random_uuid(), group_id uuid not null references public.groups, number integer not null check(number between 1 and 30), month date not null, payout bigint not null check(payout between 1 and 1000000000), unique(group_id,number), unique(id,group_id));
create table public.lifts (id uuid primary key default gen_random_uuid(), group_id uuid not null references public.groups, month_id uuid not null unique, seat_id uuid not null unique, foreign key(month_id,group_id) references public.months(id,group_id), foreign key(seat_id,group_id) references public.seats(id,group_id));
create table public.entries (
 id uuid primary key default gen_random_uuid(), group_id uuid not null references public.groups,
 month_id uuid, seat_id uuid, kind text not null check(kind in ('collection','payout','expense','funding')),
 amount bigint not null check(amount<>0 and abs(amount)<=1000000000), date date not null,
 method text not null check(method in ('Cash','UPI','Bank')), reference text not null default '' check(length(reference)<=200),
 note text not null default '' check(length(note)<=500), reverses uuid unique references public.entries,
 created_at timestamptz not null default now(),
 foreign key(month_id,group_id) references public.months(id,group_id), foreign key(seat_id,group_id) references public.seats(id,group_id),
 check ((kind in ('collection','payout') and month_id is not null and seat_id is not null) or (kind in ('expense','funding') and month_id is null and seat_id is null)),
 check ((reverses is null and amount>0) or (reverses is not null and amount<0))
);
create index entries_group on public.entries(group_id);
create index entries_dues on public.entries(seat_id,month_id);
create index seats_member on public.seats(member_id);
create table public.audit (id uuid primary key default gen_random_uuid(), actor uuid not null, action text not null, details jsonb not null, created_at timestamptz not null default now());
create table public.requests (id uuid primary key, actor uuid not null, action text not null, payload jsonb not null, created_at timestamptz not null default now());

-- No direct client writes. Approved admins read; transactional RPCs perform validated writes.
do $$ declare t text; begin
 foreach t in array array['groups','members','seats','months','lifts','entries','audit','requests'] loop
 execute format('alter table public.%I enable row level security',t);
 execute format('revoke all on public.%I from anon, authenticated',t);
 if t <> 'requests' then
 execute format('grant select on public.%I to authenticated',t);
 execute format('create policy admin_read on public.%I for select to authenticated using (exists(select 1 from public.admins where user_id=auth.uid()))',t);
 end if;
 end loop;
end $$;
revoke all on public.admins from anon, authenticated;
grant select on public.admins to authenticated;

create function public.read_state() returns jsonb language plpgsql security definer set search_path='' as $$
begin
 if not exists(select 1 from public.admins where user_id=auth.uid()) then raise exception 'Administrator access required'; end if;
 return jsonb_build_object(
 'groups',(select coalesce(jsonb_agg(t order by t.start,t.name),'[]') from public.groups t),
 'members',(select coalesce(jsonb_agg(t order by t.name),'[]') from public.members t),
 'seats',(select coalesce(jsonb_agg(t order by t.number),'[]') from public.seats t),
 'months',(select coalesce(jsonb_agg(t order by t.number),'[]') from public.months t),
 'lifts',(select coalesce(jsonb_agg(t),'[]') from public.lifts t),
 'entries',(select coalesce(jsonb_agg(t order by t.created_at),'[]') from public.entries t),
 'audit',(select coalesce(jsonb_agg(t order by t.created_at desc),'[]') from public.audit t));
end $$;

create function public.admin_command(action text, payload jsonb, request_id uuid) returns void language plpgsql security definer set search_path='' as $$
declare
 gid uuid; mid uuid; sid uuid; g public.groups; m public.months; s public.seats; old public.entries;
 existing public.requests; amounts jsonb; i integer; lifted_number integer; expected bigint; received bigint; amt bigint;
begin
 if not exists(select 1 from public.admins where user_id=auth.uid()) then raise exception 'Administrator access required'; end if;
 -- Serializes commands, including competing lifts and retry tokens. Small admin workload.
 perform pg_advisory_xact_lock(104729);
 select * into existing from public.requests where id=request_id;
 if found then
   if existing.actor=auth.uid() and existing.action=admin_command.action and existing.payload=admin_command.payload then return; end if;
   raise exception 'Request identifier already used';
 end if;
 if action='member' then
   insert into public.members(name,phone) values(trim(payload->>'name'),coalesce(trim(payload->>'phone'),''));
 elsif action='group' then
   amounts:=payload->'payouts';
   if jsonb_array_length(amounts)<>(payload->>'count')::integer then raise exception 'Enter one payout per month'; end if;
   insert into public.groups(name,value,count,start,before,after) values(trim(payload->>'name'),(payload->>'value')::bigint,(payload->>'count')::integer,(payload->>'start')::date,(payload->>'before')::bigint,(payload->>'after')::bigint) returning * into g;
   for i in 1..g.count loop
     insert into public.months(group_id,number,month,payout) values(g.id,i,(g.start+make_interval(months=>i-1))::date,(amounts->>(i-1))::bigint);
   end loop;
 else
   gid:=(payload->>'group_id')::uuid;
   select * into g from public.groups where id=gid for update;
   if not found then raise exception 'Group not found'; end if;
   if action='seat' then
     if g.status<>'draft' then raise exception 'Membership is locked after activation'; end if;
     i:=(select coalesce(max(number),0)+1 from public.seats where group_id=gid);
     if i>g.count then raise exception 'All seats are filled'; end if;
     insert into public.seats(group_id,member_id,number) values(gid,(payload->>'member_id')::uuid,i);
   elsif action='remove_seat' then
     if g.status<>'draft' then raise exception 'Membership is locked after activation'; end if;
     sid:=(payload->>'seat_id')::uuid;
     select * into s from public.seats where id=sid and group_id=gid;
     if not found then raise exception 'Seat not found'; end if;
     delete from public.seats where id=sid;
     update public.seats set number=number-1 where group_id=gid and number>s.number;
   elsif action='activate' then
     if g.status<>'draft' or (select count(*) from public.seats where group_id=gid)<>g.count then raise exception 'Fill all seats before activation'; end if;
     update public.groups set status='active' where id=gid;
   elsif action='schedule' then
     mid:=(payload->>'month_id')::uuid;
     if g.status='completed' or exists(select 1 from public.lifts where month_id=mid) or exists(select 1 from public.entries where month_id=mid) then raise exception 'This month is locked by a lift or transaction'; end if;
     update public.months set payout=(payload->>'payout')::bigint where id=mid and group_id=gid;
     if not found then raise exception 'Month not found'; end if;
   elsif action='lift' then
     if g.status<>'active' then raise exception 'Activate the group first'; end if;
     mid:=(payload->>'month_id')::uuid; sid:=(payload->>'seat_id')::uuid;
     select * into m from public.months where id=mid and group_id=gid;
     if not found then raise exception 'Month not found'; end if;
     if exists(select 1 from public.months prev where prev.group_id=gid and prev.number<m.number and not exists(select 1 from public.lifts l where l.month_id=prev.id)) then raise exception 'Choose recipients in month order'; end if;
     insert into public.lifts(group_id,month_id,seat_id) values(gid,mid,sid);
   elsif action='entry' then
     if g.status<>'active' then raise exception 'Transactions require an active group'; end if;
     amt:=(payload->>'amount')::bigint;
     if amt<=0 then raise exception 'Enter a positive amount'; end if;
     if (payload->>'date')::date > (now() at time zone 'Asia/Kolkata')::date then raise exception 'Actual transactions cannot be future dated'; end if;
     mid:=nullif(payload->>'month_id','')::uuid; sid:=nullif(payload->>'seat_id','')::uuid;
     if payload->>'kind' in ('collection','payout') then
       select * into m from public.months where id=mid and group_id=gid;
       if not found then raise exception 'Month not found'; end if;
       select * into s from public.seats where id=sid and group_id=gid;
       if not found then raise exception 'Seat not found'; end if;
       if payload->>'kind'='collection' then
         select mm.number into lifted_number from public.lifts l join public.months mm on mm.id=l.month_id where l.seat_id=sid;
         expected:=case when lifted_number<=m.number then g.after else g.before end;
         select coalesce(sum(amount),0) into received from public.entries where seat_id=sid and month_id=mid and kind='collection';
         if received+amt>expected then raise exception 'Collection exceeds this seat/month due'; end if;
       else
         if not exists(select 1 from public.lifts where seat_id=sid and month_id=mid) then raise exception 'Select this seat as recipient first'; end if;
         select coalesce(sum(amount),0) into received from public.entries where month_id=mid and kind='payout';
         if received+amt>m.payout then raise exception 'Payout exceeds scheduled amount'; end if;
       end if;
     end if;
     insert into public.entries(group_id,month_id,seat_id,kind,amount,date,method,reference,note) values(gid,mid,sid,payload->>'kind',amt,(payload->>'date')::date,payload->>'method',coalesce(payload->>'reference',''),coalesce(payload->>'note',''));
   elsif action='reverse' then
     if g.status<>'active' then raise exception 'Reversals require an active group'; end if;
     if length(trim(coalesce(payload->>'note','')))=0 then raise exception 'A correction reason is required'; end if;
     select * into old from public.entries where id=(payload->>'entry_id')::uuid and group_id=gid and reverses is null;
     if not found then raise exception 'Original transaction not found'; end if;
     -- Do not undo collections that were already used for a closed group (status guard above).
     insert into public.entries(group_id,month_id,seat_id,kind,amount,date,method,reference,note,reverses) values(gid,old.month_id,old.seat_id,old.kind,-old.amount,(now() at time zone 'Asia/Kolkata')::date,old.method,old.reference,trim(payload->>'note'),old.id);
   elsif action='complete' then
     if g.status<>'active' or (select count(*) from public.lifts where group_id=gid)<>g.count then raise exception 'Every seat must lift before completion'; end if;
     if exists(select 1 from public.months mm where mm.group_id=gid and mm.payout<>(select coalesce(sum(amount),0) from public.entries where month_id=mm.id and kind='payout')) then raise exception 'Settle all payouts before completion'; end if;
     if exists(select 1 from public.seats ss cross join public.months mm where ss.group_id=gid and mm.group_id=gid and
       (case when (select lm.number from public.lifts ll join public.months lm on lm.id=ll.month_id where ll.seat_id=ss.id)<=mm.number then g.after else g.before end)
       <> (select coalesce(sum(amount),0) from public.entries where seat_id=ss.id and month_id=mm.id and kind='collection')) then raise exception 'Settle all member dues before completion'; end if;
     update public.groups set status='completed' where id=gid;
   else raise exception 'Unknown action';
   end if;
 end if;
 insert into public.requests(id,actor,action,payload) values(request_id,auth.uid(),action,payload);
 insert into public.audit(actor,action,details) values(auth.uid(),action,payload);
end $$;
revoke all on function public.admin_command(text,jsonb,uuid) from public,anon;
grant execute on function public.admin_command(text,jsonb,uuid) to authenticated;
revoke all on function public.read_state() from public,anon;
grant execute on function public.read_state() to authenticated;

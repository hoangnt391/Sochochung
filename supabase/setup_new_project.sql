-- SỔ CHỢ CHUNG: INITIAL DATABASE SETUP (new Supabase project only)
-- Run the entire file ONCE inside your Supabase project's SQL Editor.
-- This is the exact concatenation of migrations 001-004, in dependency order.
-- Do not run against an unrelated/existing database.
-- This transaction rolls back all setup if any migration fails.
BEGIN;

-- ============== 202612310001_core.sql ==============
-- Sổ Chợ Chung: transactional, server-enforced multi-user backend.
-- Apply to a new Supabase project's SQL editor or via Supabase CLI migrations.
-- All amounts are positive INTEGER VND; signed balances may be negative.
create extension if not exists pgcrypto;
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default 'Thành viên' check (char_length(display_name) between 1 and 80),
  discoverable boolean not null default false,
  created_at timestamptz not null default now()
);
create or replace function public.create_profile() returns trigger language plpgsql security definer set search_path='' as $$
begin
 insert into public.profiles(id,display_name)
 values(new.id,coalesce(nullif(left(trim(new.raw_user_meta_data->>'display_name'),80),''),'Thành viên'))
 on conflict (id) do nothing;
 return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.create_profile();
insert into public.profiles(id,display_name)
select id,coalesce(nullif(left(trim(raw_user_meta_data->>'display_name'),80),''),'Thành viên') from auth.users
on conflict do nothing;

create table if not exists public.friend_requests(
 id uuid primary key default gen_random_uuid(),
 sender_id uuid not null references public.profiles(id),
 receiver_id uuid not null references public.profiles(id),
 status text not null default 'pending' check(status in ('pending','accepted','rejected')),
 created_at timestamptz not null default now(),
 decided_at timestamptz,
 check(sender_id<>receiver_id)
);
create unique index if not exists friend_request_one_pending
 on public.friend_requests(least(sender_id,receiver_id), greatest(sender_id,receiver_id)) where status='pending';
create table if not exists public.friendships(
 user_low uuid not null references public.profiles(id),
 user_high uuid not null references public.profiles(id),
 created_at timestamptz not null default now(),
 primary key(user_low,user_high), check(user_low<user_high)
);
create table if not exists public.groups(
 id uuid primary key default gen_random_uuid(),
 name text not null check(char_length(trim(name)) between 1 and 100),
 owner_id uuid not null references public.profiles(id),
 created_at timestamptz not null default now()
);
create table if not exists public.group_members(
 group_id uuid not null references public.groups(id) on delete cascade,
 user_id uuid not null references public.profiles(id),
 joined_at timestamptz not null default now(),
 primary key(group_id,user_id)
);
create table if not exists public.group_invites(
 id uuid primary key default gen_random_uuid(),
 group_id uuid not null references public.groups(id) on delete cascade,
 invited_by uuid not null references public.profiles(id),
 recipient_id uuid not null references public.profiles(id),
 status text not null default 'pending' check(status in ('pending','accepted','rejected')),
 created_at timestamptz not null default now(),
 decided_at timestamptz
);
create unique index if not exists group_invite_one_pending
 on public.group_invites(group_id,recipient_id) where status='pending';
create table if not exists public.group_period_closures(
 group_id uuid not null references public.groups(id) on delete cascade,
 month_start date not null,
 closed_by uuid not null references public.profiles(id),
 closed_at timestamptz not null default now(),
 primary key(group_id,month_start)
);
create table if not exists public.bills (
 id uuid primary key default gen_random_uuid(),
 group_id uuid not null references public.groups(id) on delete cascade,
 payer_id uuid not null references public.profiles(id),
 shop text not null default '',
 note text not null default '',
 purchased_at date not null,
 total_vnd bigint not null check(total_vnd>0 and total_vnd<9000000000000000),
 receipt_path text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 deleted_at timestamptz
);
create index if not exists bills_group_date on public.bills(group_id,purchased_at);
create table if not exists public.bill_items(
 id uuid primary key default gen_random_uuid(),
 bill_id uuid not null references public.bills(id) on delete cascade,
 name text not null check(length(trim(name)) between 1 and 200),
 quantity integer not null check(quantity>0),
 unit_price_vnd bigint not null check(unit_price_vnd>=0)
);
create table if not exists public.bill_shares(
 bill_id uuid not null references public.bills(id) on delete cascade,
 user_id uuid not null references public.profiles(id),
 amount_vnd bigint not null check(amount_vnd>=0),
 primary key(bill_id,user_id)
);
create table if not exists public.payments(
 id uuid primary key default gen_random_uuid(),
 group_id uuid not null references public.groups(id) on delete cascade,
 sender_id uuid not null references public.profiles(id),
 receiver_id uuid not null references public.profiles(id),
 amount_vnd bigint not null check(amount_vnd>0),
 confirmed_vnd bigint not null default 0 check(confirmed_vnd>=0),
 method text not null check(method in ('bank','cash')),
 status text not null default 'pending' check(status in ('pending','confirmed','rejected')),
 proof_path text,
 created_at timestamptz not null default now(),
 decided_at timestamptz,
 check(sender_id<>receiver_id),
 check(confirmed_vnd<=amount_vnd),
 check((status='pending' and confirmed_vnd=0 and decided_at is null)
    or (status='rejected' and confirmed_vnd=0 and decided_at is not null)
    or (status='confirmed' and confirmed_vnd>0 and decided_at is not null))
);
create index if not exists payments_group_status on public.payments(group_id,status);
create table if not exists public.bank_qrs(
 user_id uuid primary key references public.profiles(id) on delete cascade,
 bank_name text not null default '',
 holder_name text not null default '',
 qr_path text not null check (char_length(qr_path)<255),
 updated_at timestamptz not null default now()
);
create table if not exists public.audit_events (
 id bigint generated always as identity primary key,
 group_id uuid not null references public.groups(id) on delete cascade,
 actor_id uuid not null references public.profiles(id),
 event_type text not null,
 record_id uuid not null,
 old_value jsonb,
 new_value jsonb,
 at timestamptz not null default now()
);

-- SECURITY DEFINER helpers avoid RLS recursion. Every call receives an authenticated UID.
create or replace function public.is_member(g uuid,u uuid default auth.uid())
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.group_members where group_id=g and user_id=u)
$$;
create or replace function public.is_owner(g uuid,u uuid default auth.uid())
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.groups where id=g and owner_id=u)
$$;
create or replace function public.are_friends(a uuid,b uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.friendships where user_low=least(a,b) and user_high=greatest(a,b))
$$;
create or replace function public.share_group(a uuid,b uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.group_members x join public.group_members y on x.group_id=y.group_id
 where x.user_id=a and y.user_id=b)
$$;
create or replace function public.can_read_qr(recipient uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid()=recipient or public.share_group(auth.uid(),recipient)
$$;
-- Contact search is *exact*, only verified and opted-in contacts, no email/number disclosed.
create or replace function public.find_user_by_contact(p_contact text)
returns table(user_id uuid, display_name text)
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or char_length(p_contact) < 6 or char_length(p_contact)>254 then return;end if;
 return query
 select p.id,p.display_name from auth.users u join public.profiles p on p.id=u.id
 where p.discoverable=true and p.id<>auth.uid()
 and ((u.email_confirmed_at is not null and lower(u.email)=lower(trim(p_contact)))
      or (u.phone_confirmed_at is not null and u.phone=regexp_replace(p_contact,'[ ()-]','','g')))
 limit 1;
end $$;
create or replace function public.request_friend(p_recipient uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 if auth.uid() is null or auth.uid()=p_recipient then raise exception 'Không thể gửi lời mời';end if;
 if not exists(select 1 from public.profiles where id=p_recipient and discoverable=true)
    or public.are_friends(auth.uid(),p_recipient) then raise exception 'Tài khoản không thể nhận lời mời';end if;
 insert into public.friend_requests(sender_id,receiver_id) values(auth.uid(),p_recipient)
 returning id into v_id; return v_id;
end $$;
create or replace function public.respond_friend(p_request uuid,p_accept boolean)
returns void language plpgsql security definer set search_path='' as $$
declare r public.friend_requests%rowtype;
begin
 select * into r from public.friend_requests where id=p_request for update;
 if not found or r.receiver_id<>auth.uid() or r.status<>'pending' then raise exception 'Lời mời không hợp lệ';end if;
 update public.friend_requests set status=case when p_accept then 'accepted' else 'rejected' end,decided_at=now() where id=r.id;
 if p_accept then
  insert into public.friendships(user_low,user_high) values(least(r.sender_id,r.receiver_id),greatest(r.sender_id,r.receiver_id))
  on conflict do nothing;
 end if;
end $$;
create or replace function public.create_group(p_name text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 if auth.uid() is null or char_length(trim(p_name)) not between 1 and 100 then raise exception 'Tên nhóm không hợp lệ';end if;
 insert into public.groups(name,owner_id) values(trim(p_name),auth.uid()) returning id into v_id;
 insert into public.group_members(group_id,user_id) values(v_id,auth.uid());
 return v_id;
end $$;
create or replace function public.invite_group_member(p_group uuid,p_friend uuid)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 if not public.is_owner(p_group) or not public.are_friends(auth.uid(),p_friend) then raise exception 'Chỉ trưởng nhóm được mời bạn bè';end if;
 if exists(select 1 from public.group_members where group_id=p_group and user_id=p_friend) then raise exception 'Bạn bè đã ở trong nhóm';end if;
 insert into public.group_invites(group_id,invited_by,recipient_id) values(p_group,auth.uid(),p_friend) returning id into v_id;
 return v_id;
end $$;
create or replace function public.respond_group_invite(p_invite uuid,p_accept boolean)
returns void language plpgsql security definer set search_path='' as $$
declare r public.group_invites%rowtype;
begin
 select * into r from public.group_invites where id=p_invite for update;
 if not found or r.recipient_id<>auth.uid() or r.status<>'pending' then raise exception 'Lời mời nhóm không hợp lệ';end if;
 update public.group_invites set status=case when p_accept then 'accepted' else 'rejected' end,decided_at=now() where id=p_invite;
 if p_accept then insert into public.group_members(group_id,user_id) values(r.group_id,r.recipient_id) on conflict do nothing;end if;
end $$;

-- Balances across ALL days/months: advanced minus shares plus sent minus received (confirmed only).
create or replace function public.group_balances(p_group uuid)
returns table(user_id uuid,balance_vnd bigint)
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_member(p_group) then raise exception 'Bạn không thuộc nhóm';end if;
 return query
 with advances as (
  select b.payer_id uid,sum(b.total_vnd)::bigint amount
  from public.bills b where b.group_id=p_group and b.deleted_at is null group by b.payer_id
 ), costs as (
  select bs.user_id uid,sum(bs.amount_vnd)::bigint amount
  from public.bill_shares bs join public.bills b on b.id=bs.bill_id
  where b.group_id=p_group and b.deleted_at is null group by bs.user_id
 ), sent as (
  select p.sender_id uid,sum(p.confirmed_vnd)::bigint amount
  from public.payments p where p.group_id=p_group and p.status='confirmed' group by p.sender_id
 ), received as (
  select p.receiver_id uid,sum(p.confirmed_vnd)::bigint amount
  from public.payments p where p.group_id=p_group and p.status='confirmed' group by p.receiver_id
 )
 select m.user_id,
  (coalesce(a.amount,0)-coalesce(c.amount,0)+coalesce(s.amount,0)-coalesce(r.amount,0))::bigint
 from public.group_members m
 left join advances a on a.uid=m.user_id
 left join costs c on c.uid=m.user_id
 left join sent s on s.uid=m.user_id
 left join received r on r.uid=m.user_id
 where m.group_id=p_group order by m.user_id;
end $$;

-- Item edits, shares and bill row are applied in ONE database transaction.
create or replace function public.save_bill(
 p_group uuid, p_items jsonb, p_participants uuid[],p_shop text,p_note text,
 p_date date,p_bill uuid default null,p_receipt text default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare b public.bills%rowtype;v_id uuid;v_total bigint:=0;v_i jsonb;v_name text;
 v_qty int;v_price bigint;v_count int;v_idx int:=0;v_person uuid;v_old jsonb;v_items jsonb:='[]';
begin
 if not public.is_member(p_group) then raise exception 'Không thuộc nhóm';end if;
 if p_date is null or p_date>current_date+1 or p_date<date '2000-01-01' then raise exception 'Ngày bill không hợp lệ';end if;
 if exists(select 1 from public.group_period_closures
   where group_id=p_group and month_start=date_trunc('month',p_date)::date)
 then raise exception 'Tháng đã chốt không nhận bill mới';end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 100 then raise exception 'Cần 1-100 món';end if;
 v_count=coalesce(array_length(p_participants,1),0);
 if v_count<1 or v_count>100 or
    (select count(distinct x) from unnest(p_participants) x)<>v_count or
    exists(select 1 from unnest(p_participants) x where not exists
      (select 1 from public.group_members gm where gm.group_id=p_group and gm.user_id=x))
 then raise exception 'Người chia tiền không hợp lệ';end if;
 if p_receipt is not null and left(p_receipt,length(p_group::text||'/'||auth.uid()::text||'/'))<>(p_group::text||'/'||auth.uid()::text||'/')
 then raise exception 'Ảnh hóa đơn không thuộc người gửi';end if;
 for v_i in select value from jsonb_array_elements(p_items) loop
  v_name=trim(v_i->>'name');
  if v_name is null or length(v_name) not between 1 and 200
   or (v_i->>'qty') !~ '^[0-9]{1,6}$'
   or (v_i->>'price') !~ '^[0-9]{1,15}$'
  then raise exception 'Dòng hóa đơn không hợp lệ';end if;
  v_qty=(v_i->>'qty')::int;v_price=(v_i->>'price')::bigint;
  if v_qty<1 or v_price<0 or v_price>9000000000000000/greatest(v_qty,1) then raise exception 'Tiền vượt giới hạn';end if;
  v_total=v_total+v_qty*v_price;
  if v_total>9000000000000000 then raise exception 'Tổng vượt giới hạn';end if;
  v_items=v_items||jsonb_build_array(jsonb_build_object('name',v_name,'qty',v_qty,'price',v_price));
 end loop;
 if v_total<=0 then raise exception 'Bill phải có tiền';end if;
 -- Shared group-level lock blocks concurrent financial edits and confirmations.
 perform pg_advisory_xact_lock(hashtextextended(p_group::text,0));
 if p_bill is null then
  insert into public.bills(group_id,payer_id,shop,note,purchased_at,total_vnd,receipt_path)
  values(p_group,auth.uid(),left(coalesce(p_shop,''),200),left(coalesce(p_note,''),1000),p_date,v_total,p_receipt)
  returning id into v_id;
  v_old=null;
 else
  if not public.is_owner(p_group) then raise exception 'Chỉ trưởng nhóm được sửa bill';end if;
  select * into b from public.bills where id=p_bill and group_id=p_group and deleted_at is null for update;
  if not found then raise exception 'Bill không tồn tại';end if;
  if exists(select 1 from public.group_period_closures where group_id=p_group
       and month_start in (date_trunc('month',b.purchased_at)::date,date_trunc('month',p_date)::date))
  then raise exception 'Kỳ đã chốt không thể sửa';end if;
  v_old=to_jsonb(b);v_id=b.id;
  update public.bills set shop=left(coalesce(p_shop,''),200),note=left(coalesce(p_note,''),1000),
    purchased_at=p_date,total_vnd=v_total,updated_at=now(),
    receipt_path=coalesce(p_receipt,b.receipt_path) where id=v_id;
  delete from public.bill_items where bill_id=v_id;
  delete from public.bill_shares where bill_id=v_id;
 end if;
 for v_i in select value from jsonb_array_elements(v_items) loop
  insert into public.bill_items(bill_id,name,quantity,unit_price_vnd)
  values(v_id,v_i->>'name',(v_i->>'qty')::int,(v_i->>'price')::bigint);
 end loop;
 for v_person in select x from unnest(p_participants) x order by x loop
  v_idx=v_idx+1;
  insert into public.bill_shares(bill_id,user_id,amount_vnd)
  values(v_id,v_person,(v_total/v_count)+case when v_idx<=v_total%v_count then 1 else 0 end);
 end loop;
 insert into public.audit_events(group_id,actor_id,event_type,record_id,old_value,new_value)
 values(p_group,auth.uid(),case when p_bill is null then 'bill_created' else 'bill_edited' end,
  v_id,v_old,jsonb_build_object('total_vnd',v_total,'items',v_items,'participants',p_participants));
 return v_id;
end $$;
create or replace function public.remove_bill(p_bill uuid)
returns void language plpgsql security definer set search_path='' as $$
declare b public.bills%rowtype;
begin
 select * into b from public.bills where id=p_bill and deleted_at is null for update;
 if not found or not public.is_owner(b.group_id) then raise exception 'Chỉ trưởng nhóm được xóa bill';end if;
 if exists(select 1 from public.group_period_closures where group_id=b.group_id and month_start=date_trunc('month',b.purchased_at)::date)
 then raise exception 'Kỳ đã chốt không thể xóa';end if;
 perform pg_advisory_xact_lock(hashtextextended(b.group_id::text,0));
 update public.bills set deleted_at=now() where id=p_bill;
 insert into public.audit_events(group_id,actor_id,event_type,record_id,old_value)
 values(b.group_id,auth.uid(),'bill_deleted',p_bill,to_jsonb(b));
end $$;
create or replace function public.close_group_month(p_group uuid,p_month date)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.is_owner(p_group) then raise exception 'Chỉ trưởng nhóm được chốt kỳ';end if;
 if p_month<>date_trunc('month',p_month)::date or p_month>date_trunc('month',now())::date
 then raise exception 'Tháng chốt không hợp lệ';end if;
 insert into public.group_period_closures(group_id,month_start,closed_by) values(p_group,p_month,auth.uid());
end $$;

create or replace function public.report_payment(p_group uuid,p_recipient uuid,p_amount bigint,p_method text,p_proof text default null)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_sender bigint;v_recipient bigint;v_id uuid;v_pending bigint;
begin
 if not public.is_member(p_group) or not exists(select 1 from public.group_members where group_id=p_group and user_id=p_recipient) or auth.uid()=p_recipient
 then raise exception 'Người trả/nhận không hợp lệ';end if;
 if p_amount is null or p_amount<=0 or p_method not in ('cash','bank') then raise exception 'Thanh toán không hợp lệ';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_group::text,0));
 select balance_vnd into v_sender from public.group_balances(p_group) where user_id=auth.uid();
 select balance_vnd into v_recipient from public.group_balances(p_group) where user_id=p_recipient;
 select coalesce(sum(amount_vnd),0) into v_pending from public.payments
 where group_id=p_group and sender_id=auth.uid() and status='pending';
 if v_sender>=0 or v_recipient<=0 or p_amount>least(-v_sender-v_pending,v_recipient)
 then raise exception 'Số tiền vượt công nợ còn lại';end if;
 insert into public.payments(group_id,sender_id,receiver_id,amount_vnd,method,proof_path)
 values(p_group,auth.uid(),p_recipient,p_amount,p_method,p_proof) returning id into v_id;
 insert into public.audit_events(group_id,actor_id,event_type,record_id,new_value)
 values(p_group,auth.uid(),'payment_reported',v_id,jsonb_build_object('amount',p_amount,'receiver',p_recipient));
 return v_id;
end $$;
create or replace function public.decide_payment(p_payment uuid,p_received bigint)
returns void language plpgsql security definer set search_path='' as $$
declare p public.payments%rowtype;v_sender bigint;v_recipient bigint;
begin
 select * into p from public.payments where id=p_payment for update;
 if not found or p.receiver_id<>auth.uid() or p.status<>'pending'
 then raise exception 'Chỉ bên nhận được xác nhận giao dịch đang chờ';end if;
 if p_received is null or p_received<0 or p_received>p.amount_vnd then raise exception 'Số thực nhận không hợp lệ';end if;
 perform pg_advisory_xact_lock(hashtextextended(p.group_id::text,0));
 if p_received>0 then
  select balance_vnd into v_sender from public.group_balances(p.group_id) where user_id=p.sender_id;
  select balance_vnd into v_recipient from public.group_balances(p.group_id) where user_id=p.receiver_id;
  if p_received>least(-v_sender,v_recipient) then raise exception 'Số tiền đã nhận vượt công nợ';end if;
 end if;
 update public.payments set status=case when p_received>0 then 'confirmed' else 'rejected' end,
  confirmed_vnd=p_received,decided_at=now() where id=p_payment;
 insert into public.audit_events(group_id,actor_id,event_type,record_id,old_value,new_value)
 values(p.group_id,auth.uid(),'payment_decided',p_payment,to_jsonb(p),jsonb_build_object('confirmed',p_received));
end $$;

-- Clients can read authorized records, but all financial writes go through above RPCs.
alter table public.profiles enable row level security;
alter table public.friend_requests enable row level security;
alter table public.friendships enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_invites enable row level security;
alter table public.group_period_closures enable row level security;
alter table public.bills enable row level security;
alter table public.bill_items enable row level security;
alter table public.bill_shares enable row level security;
alter table public.payments enable row level security;
alter table public.bank_qrs enable row level security;
alter table public.audit_events enable row level security;
create policy profiles_select on public.profiles for select to authenticated using(
 id=auth.uid() or public.share_group(auth.uid(),id) or public.are_friends(auth.uid(),id));
create policy profiles_update on public.profiles for update to authenticated using(id=auth.uid()) with check(id=auth.uid());
create policy friends_select on public.friend_requests for select to authenticated
 using(sender_id=auth.uid() or receiver_id=auth.uid());
create policy friendships_select on public.friendships for select to authenticated
 using(user_low=auth.uid() or user_high=auth.uid());
create policy groups_select on public.groups for select to authenticated using(public.is_member(id));
create policy group_members_select on public.group_members for select to authenticated using(public.is_member(group_id));
create policy invites_select on public.group_invites for select to authenticated
 using(recipient_id=auth.uid() or public.is_owner(group_id));
create policy closures_select on public.group_period_closures for select to authenticated using(public.is_member(group_id));
create policy bills_select on public.bills for select to authenticated using(public.is_member(group_id));
create policy bill_items_select on public.bill_items for select to authenticated
 using(exists(select 1 from public.bills b where b.id=bill_id and public.is_member(b.group_id)));
create policy bill_shares_select on public.bill_shares for select to authenticated
 using(exists(select 1 from public.bills b where b.id=bill_id and public.is_member(b.group_id)));
create policy payments_select on public.payments for select to authenticated using(public.is_member(group_id));
create policy qrs_select on public.bank_qrs for select to authenticated using(public.can_read_qr(user_id));
create policy qrs_insert on public.bank_qrs for insert to authenticated with check(user_id=auth.uid() and qr_path like auth.uid()::text||'/%');
create policy qrs_update on public.bank_qrs for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid() and qr_path like auth.uid()::text||'/%');
create policy audit_select on public.audit_events for select to authenticated using(public.is_member(group_id));

-- Private Storage, scoped by path. No publicly readable QR or receipts.
insert into storage.buckets(id,name,public) values('bank-qr','bank-qr',false),('receipts','receipts',false) on conflict(id) do nothing;
create policy bank_qr_read on storage.objects for select to authenticated
 using(bucket_id='bank-qr' and public.can_read_qr(split_part(name,'/',1)::uuid));
create policy bank_qr_insert on storage.objects for insert to authenticated
 with check(bucket_id='bank-qr' and split_part(name,'/',1)=auth.uid()::text);
create policy bank_qr_update on storage.objects for update to authenticated
 using(bucket_id='bank-qr' and split_part(name,'/',1)=auth.uid()::text)
 with check(bucket_id='bank-qr' and split_part(name,'/',1)=auth.uid()::text);
create policy receipt_read on storage.objects for select to authenticated
 using(bucket_id='receipts' and public.is_member(split_part(name,'/',1)::uuid));
create policy receipt_insert on storage.objects for insert to authenticated
 with check(bucket_id='receipts' and split_part(name,'/',2)=auth.uid()::text
 and public.is_member(split_part(name,'/',1)::uuid));

-- Explicitly grant API access while never giving authenticated users raw financial table writes.
grant usage on schema public to authenticated;
grant select on public.profiles,public.friend_requests,public.friendships,public.groups,public.group_members,
 public.group_invites,public.group_period_closures,public.bills,public.bill_items,public.bill_shares,
 public.payments,public.bank_qrs,public.audit_events to authenticated;
grant update(display_name,discoverable) on public.profiles to authenticated;
grant insert(user_id,bank_name,holder_name,qr_path),update(bank_name,holder_name,qr_path,updated_at) on public.bank_qrs to authenticated;
revoke all on function public.create_profile() from public;
revoke all on function public.is_member(uuid,uuid),public.is_owner(uuid,uuid),
 public.are_friends(uuid,uuid),public.share_group(uuid,uuid),public.can_read_qr(uuid) from public;
grant execute on function public.is_member(uuid,uuid),public.is_owner(uuid,uuid),
 public.are_friends(uuid,uuid),public.share_group(uuid,uuid),public.can_read_qr(uuid) to authenticated;
revoke all on function public.find_user_by_contact(text),public.request_friend(uuid),public.respond_friend(uuid,boolean),
 public.create_group(text),public.invite_group_member(uuid,uuid),public.respond_group_invite(uuid,boolean),
 public.group_balances(uuid),public.save_bill(uuid,jsonb,uuid[],text,text,date,uuid,text),
 public.remove_bill(uuid),public.close_group_month(uuid,date),public.report_payment(uuid,uuid,bigint,text,text),
 public.decide_payment(uuid,bigint) from public;
grant execute on function public.find_user_by_contact(text),public.request_friend(uuid),public.respond_friend(uuid,boolean),
 public.create_group(text),public.invite_group_member(uuid,uuid),public.respond_group_invite(uuid,boolean),
 public.group_balances(uuid),public.save_bill(uuid,jsonb,uuid[],text,text,date,uuid,text),
 public.remove_bill(uuid),public.close_group_month(uuid,date),public.report_payment(uuid,uuid,bigint,text,text),
 public.decide_payment(uuid,bigint) to authenticated;

-- ============== 202612310002_realtime.sql ==============
-- Extend RLS for showing an incoming friend's display name without revealing email/phone.
drop policy if exists profiles_select on public.profiles;
create policy profiles_select on public.profiles for select to authenticated using(
 id=auth.uid() or public.share_group(auth.uid(),id) or public.are_friends(auth.uid(),id)
 or exists(select 1 from public.friend_requests r where r.sender_id=profiles.id and r.receiver_id=auth.uid() and r.status='pending')
);
-- No direct financial table writes allowed: use authenticated RPC with server checks.
-- Publish realtime notifications on financial/membership state; RLS continues to protect rows.
do $$
declare t text;
begin
 if exists(select 1 from pg_publication where pubname='supabase_realtime') then
  foreach t in array array['bills','payments','group_members','group_invites','friend_requests'] loop
   if not exists(select 1 from pg_publication_tables
     where pubname='supabase_realtime' and schemaname='public' and tablename=t) then
    execute format('alter publication supabase_realtime add table public.%I',t);
   end if;
  end loop;
 end if;
end $$;

-- ============== 202612310003_privacy.sql ==============
-- Restrict public helper functions: authenticated callers cannot probe unrelated users.
create or replace function public.is_member(g uuid,u uuid default auth.uid())
returns boolean language sql stable security definer set search_path='' as $$
 select u=auth.uid() and exists(select 1 from public.group_members where group_id=g and user_id=u)
$$;
create or replace function public.is_owner(g uuid,u uuid default auth.uid())
returns boolean language sql stable security definer set search_path='' as $$
 select u=auth.uid() and exists(select 1 from public.groups where id=g and owner_id=u)
$$;
create or replace function public.are_friends(a uuid,b uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select (a=auth.uid() or b=auth.uid())
 and exists(select 1 from public.friendships where user_low=least(a,b) and user_high=greatest(a,b))
$$;
create or replace function public.share_group(a uuid,b uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select (a=auth.uid() or b=auth.uid()) and exists(
  select 1 from public.group_members x join public.group_members y on x.group_id=y.group_id
  where x.user_id=a and y.user_id=b)
$$;

-- ============== 202612310004_payment_proof.sql ==============
-- Release hardening: enforce valid upload paths and block unauthorized direct writes.
-- Run after 202612310003_privacy.sql.
create or replace function public.report_payment(
 p_group uuid,p_recipient uuid,p_amount bigint,p_method text,p_proof text default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare v_sender bigint;v_recipient bigint;v_id uuid;v_pending bigint;
begin
 if not public.is_member(p_group)
 or not exists(select 1 from public.group_members where group_id=p_group and user_id=p_recipient)
 or auth.uid()=p_recipient then
  raise exception 'Người trả/nhận không hợp lệ';
 end if;
 if p_amount is null or p_amount<=0 or p_amount>9000000000000000
 or p_method not in ('cash','bank') then
  raise exception 'Thanh toán không hợp lệ';
 end if;
 if p_proof is not null and (
   length(p_proof)>350
   or left(p_proof,length(p_group::text||'/'||auth.uid()::text||'/'))<>(p_group::text||'/'||auth.uid()::text||'/')
   or not exists(select 1 from storage.objects where bucket_id='receipts' and name=p_proof)
 ) then raise exception 'Minh chứng chuyển khoản không hợp lệ';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_group::text,0));
 select balance_vnd into v_sender from public.group_balances(p_group) where user_id=auth.uid();
 select balance_vnd into v_recipient from public.group_balances(p_group) where user_id=p_recipient;
 select coalesce(sum(amount_vnd),0) into v_pending from public.payments
 where group_id=p_group and sender_id=auth.uid() and status='pending';
 if v_sender>=0 or v_recipient<=0 or p_amount>least(-v_sender-v_pending,v_recipient)
 then raise exception 'Số tiền vượt công nợ còn lại';end if;
 insert into public.payments(group_id,sender_id,receiver_id,amount_vnd,method,proof_path)
 values(p_group,auth.uid(),p_recipient,p_amount,p_method,p_proof) returning id into v_id;
 insert into public.audit_events(group_id,actor_id,event_type,record_id,new_value)
 values(p_group,auth.uid(),'payment_reported',v_id,jsonb_build_object('amount',p_amount,'receiver',p_recipient,'proof',p_proof));
 return v_id;
end $$;
-- No unauthenticated access to payment RPC.
revoke all on function public.report_payment(uuid,uuid,bigint,text,text) from public;
grant execute on function public.report_payment(uuid,uuid,bigint,text,text) to authenticated;

COMMIT;

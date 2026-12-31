-- SỔ CHỢ CHUNG — SQL TỔNG HỢP 001–006
-- Dùng trên đúng Supabase project của Sổ Chợ Chung.
-- Giữ nguyên dữ liệu hiện có; nếu đã có 005 thì không tái nhập dữ liệu cũ.
-- Chạy toàn bộ một lần trong SQL Editor. Không reset database.
begin;
do $scc_install$
begin
 if to_regclass('public.solo_groups') is null then
  if to_regclass('public.solo_members') is not null or to_regclass('public.solo_bills') is not null
    or to_regclass('public.solo_payments') is not null then
   raise exception 'Phát hiện schema solo chưa đầy đủ. Dừng để bảo vệ dữ liệu.';
  end if;
  if to_regclass('public.groups') is null then
   if to_regclass('public.profiles') is not null or to_regclass('public.bills') is not null then
    raise exception 'Phát hiện schema cũ chưa đầy đủ. Dừng để bảo vệ dữ liệu.';
   end if;
  execute $scc_m001$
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

$scc_m001$;
  execute $scc_m002$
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

$scc_m002$;
  execute $scc_m003$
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

$scc_m003$;
  execute $scc_m004$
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

$scc_m004$;

  end if;
  execute $scc_m005$
-- Sổ Chợ Chung: one-account ledger, named people without auth accounts.
-- Existing multi-account tables are preserved; compatible legacy data is copied once.

create table if not exists public.solo_groups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null check(length(btrim(name)) between 1 and 100),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists solo_groups_owner_idx on public.solo_groups(owner_id) where deleted_at is null;

create table if not exists public.solo_members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.solo_groups(id) on delete cascade,
  name text not null check(length(btrim(name)) between 1 and 100),
  created_at timestamptz not null default now()
);
create index if not exists solo_members_group_idx on public.solo_members(group_id);

create table if not exists public.solo_bills (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.solo_groups(id) on delete cascade,
  payer_id uuid not null references public.solo_members(id),
  purchased_at date not null,
  shop text not null default '',
  note text not null default '',
  total_vnd bigint not null check(total_vnd>0 and total_vnd<=9000000000000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists solo_bills_group_date_idx
 on public.solo_bills(group_id,purchased_at desc,id) where deleted_at is null;

create table if not exists public.solo_bill_items (
  id uuid primary key default gen_random_uuid(),
  bill_id uuid not null references public.solo_bills(id) on delete cascade,
  name text not null check(length(btrim(name)) between 1 and 200),
  quantity integer not null check(quantity between 1 and 1000000),
  unit_price_vnd bigint not null check(unit_price_vnd >= 0)
);
create index if not exists solo_bill_items_bill_idx on public.solo_bill_items(bill_id);

create table if not exists public.solo_bill_shares (
  bill_id uuid not null references public.solo_bills(id) on delete cascade,
  member_id uuid not null references public.solo_members(id),
  amount_vnd bigint not null check(amount_vnd>=0),
  primary key (bill_id,member_id)
);
create index if not exists solo_bill_shares_member_idx on public.solo_bill_shares(member_id);

create table if not exists public.solo_payments (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.solo_groups(id) on delete cascade,
  sender_id uuid not null references public.solo_members(id),
  receiver_id uuid not null references public.solo_members(id),
  amount_vnd bigint not null check(amount_vnd > 0),
  paid_on date not null,
  method text not null default 'cash' check(method in ('cash','bank')),
  note text not null default '',
  created_at timestamptz not null default now(),
  check(sender_id<>receiver_id)
);
create index if not exists solo_payments_group_date_idx on public.solo_payments(group_id,paid_on desc);

create table if not exists public.solo_periods (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.solo_groups(id) on delete cascade,
  start_date date not null,
  end_date date not null,
  closed_at timestamptz not null default now(),
  check(start_date<=end_date),
  unique(group_id,start_date,end_date)
);
create index if not exists solo_periods_group_end_idx on public.solo_periods(group_id,end_date desc);

-- Keep existing groups/bills accessible to their previous owner without mutating legacy records.
-- Group+profile gets a stable distinct UUID even if a person belonged to multiple groups.
insert into public.solo_groups(id,owner_id,name,created_at)
 select g.id,g.owner_id,g.name,g.created_at from public.groups g
 on conflict(id) do nothing;
insert into public.solo_members(id,group_id,name,created_at)
 select md5(m.group_id::text||':'||m.user_id::text)::uuid,m.group_id,p.display_name,m.joined_at
 from public.group_members m
 join public.profiles p on p.id=m.user_id
 join public.solo_groups sg on sg.id=m.group_id
 on conflict(id) do nothing;
insert into public.solo_bills(id,group_id,payer_id,purchased_at,shop,note,total_vnd,created_at,updated_at)
 select b.id,b.group_id,md5(b.group_id::text||':'||b.payer_id::text)::uuid,
 b.purchased_at,b.shop,b.note,b.total_vnd,b.created_at,b.updated_at
 from public.bills b join public.solo_groups g on g.id=b.group_id
 where b.deleted_at is null
 on conflict(id) do nothing;
insert into public.solo_bill_items(id,bill_id,name,quantity,unit_price_vnd)
 select i.id,i.bill_id,i.name,i.quantity,i.unit_price_vnd
 from public.bill_items i join public.solo_bills b on b.id=i.bill_id
 on conflict(id) do nothing;
insert into public.solo_bill_shares(bill_id,member_id,amount_vnd)
 select s.bill_id,md5(b.group_id::text||':'||s.user_id::text)::uuid,s.amount_vnd
 from public.bill_shares s join public.solo_bills b on b.id=s.bill_id
 on conflict(bill_id,member_id) do nothing;
insert into public.solo_payments(id,group_id,sender_id,receiver_id,amount_vnd,paid_on,method,note,created_at)
 select p.id,p.group_id,
 md5(p.group_id::text||':'||p.sender_id::text)::uuid,
 md5(p.group_id::text||':'||p.receiver_id::text)::uuid,
 p.confirmed_vnd,coalesce(p.decided_at,p.created_at)::date,p.method,'Đã xác nhận từ phiên bản trước',p.created_at
 from public.payments p join public.solo_groups g on g.id=p.group_id
 where p.status='confirmed' and p.confirmed_vnd>0
 on conflict(id) do nothing;

-- All client writes go through checked owner-only RPCs, never raw INSERT/UPDATE/DELETE.
create or replace function public.solo_is_owner(g uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists (
  select 1 from public.solo_groups
  where id=g and owner_id=auth.uid() and deleted_at is null
 )
$$;
create or replace function public.solo_member_in_group(g uuid,m uuid)
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.solo_members where id=m and group_id=g)
$$;
create or replace function public.solo_assert_open_date(g uuid,d date)
returns void language plpgsql stable security definer set search_path='' as $$
begin
 if d is null then raise exception 'Ngày không hợp lệ';end if;
 if exists(select 1 from public.solo_periods where group_id=g and end_date>=d)
 then raise exception 'Ngày thuộc kỳ đã chốt hoặc trước kỳ đã chốt. Không thể sửa lịch sử'; end if;
end $$;

create or replace function public.solo_create_group(p_name text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 if auth.uid() is null then raise exception 'Cần đăng nhập để quản lý sổ';end if;
 if length(btrim(coalesce(p_name,''))) not between 1 and 100 then raise exception 'Tên nhóm từ 1 đến 100 ký tự';end if;
 insert into public.solo_groups(owner_id,name) values(auth.uid(),btrim(p_name)) returning id into v_id;
 return v_id;
end $$;
create or replace function public.solo_delete_group(p_group uuid)
returns void language plpgsql security definer set search_path='' as $$
begin
 if not public.solo_is_owner(p_group) then raise exception 'Không có quyền xóa nhóm';end if;
 update public.solo_groups set deleted_at=now() where id=p_group;
end $$;
create or replace function public.solo_add_member(p_group uuid,p_name text)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;
begin
 if not public.solo_is_owner(p_group) then raise exception 'Không có quyền thêm thành viên';end if;
 if length(btrim(coalesce(p_name,''))) not between 1 and 100 then raise exception 'Tên thành viên từ 1 đến 100 ký tự';end if;
 if exists(select 1 from public.solo_members where group_id=p_group and lower(name)=lower(btrim(p_name)))
 then raise exception 'Tên thành viên đã tồn tại trong nhóm';end if;
 insert into public.solo_members(group_id,name) values(p_group,btrim(p_name)) returning id into v_id;
 return v_id;
end $$;
create or replace function public.solo_rename_member(p_member uuid,p_name text)
returns void language plpgsql security definer set search_path='' as $$
declare g uuid;
begin
 select group_id into g from public.solo_members where id=p_member;
 if not public.solo_is_owner(g) then raise exception 'Không có quyền sửa thành viên';end if;
 if length(btrim(coalesce(p_name,''))) not between 1 and 100 then raise exception 'Tên không hợp lệ';end if;
 if exists(select 1 from public.solo_members where group_id=g and id<>p_member and lower(name)=lower(btrim(p_name)))
 then raise exception 'Tên thành viên đã tồn tại';end if;
 update public.solo_members set name=btrim(p_name) where id=p_member;
end $$;

-- Owner may record a bill with any member paying, split among chosen named members.
create or replace function public.solo_save_bill(
 p_group uuid,p_payer uuid,p_items jsonb,p_participants uuid[],
 p_date date,p_shop text default '',p_note text default '',p_bill uuid default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare v_id uuid;v_total bigint:=0;v_item jsonb;v_count int;v_qty int;v_price bigint;v_name text;v_person uuid;v_idx int:=0;v_old_date date;
begin
 if not public.solo_is_owner(p_group) then raise exception 'Không có quyền sửa hóa đơn';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_group::text,0));
 perform public.solo_assert_open_date(p_group,p_date);
 if not public.solo_member_in_group(p_group,p_payer) then raise exception 'Người ứng tiền không thuộc nhóm';end if;
 if p_participants is null or cardinality(p_participants) not between 1 and 100
 or cardinality(p_participants)<>(select count(distinct x) from unnest(p_participants) x)
 or exists(select 1 from unnest(p_participants) x where not public.solo_member_in_group(p_group,x))
 then raise exception 'Danh sách người chia không hợp lệ';end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 100
 then raise exception 'Cần từ 1 đến 100 món';end if;
 for v_item in select value from jsonb_array_elements(p_items) loop
  v_name=btrim(v_item->>'name');
  if v_name is null or length(v_name) not between 1 and 200
   or coalesce(v_item->>'qty','') !~ '^[0-9]{1,6}$'
   or coalesce(v_item->>'price','') !~ '^[0-9]{1,15}$'
  then raise exception 'Dòng hóa đơn không hợp lệ';end if;
  v_qty=(v_item->>'qty')::integer;v_price=(v_item->>'price')::bigint;
  if v_qty<1 or v_price<0 or v_price>9000000000000000/greatest(v_qty,1)
  then raise exception 'Giá tiền không hợp lệ';end if;
  v_total=v_total+(v_qty::bigint*v_price);
  if v_total>9000000000000000 then raise exception 'Hóa đơn vượt giới hạn';end if;
 end loop;
 if v_total<=0 then raise exception 'Tổng tiền cần lớn hơn 0';end if;
 if p_bill is null then
  insert into public.solo_bills(group_id,payer_id,purchased_at,shop,note,total_vnd)
  values(p_group,p_payer,p_date,left(coalesce(p_shop,''),200),left(coalesce(p_note,''),1000),v_total)
  returning id into v_id;
 else
  select purchased_at into v_old_date from public.solo_bills where id=p_bill and group_id=p_group and deleted_at is null for update;
  if not found then raise exception 'Hóa đơn không tồn tại';end if;
  perform public.solo_assert_open_date(p_group,v_old_date);
  update public.solo_bills set payer_id=p_payer,purchased_at=p_date,
  shop=left(coalesce(p_shop,''),200),note=left(coalesce(p_note,''),1000),
  total_vnd=v_total,updated_at=now() where id=p_bill;
  delete from public.solo_bill_items where bill_id=p_bill;
  delete from public.solo_bill_shares where bill_id=p_bill;
  v_id=p_bill;
 end if;
 for v_item in select value from jsonb_array_elements(p_items) loop
  insert into public.solo_bill_items(bill_id,name,quantity,unit_price_vnd)
  values(v_id,btrim(v_item->>'name'),(v_item->>'qty')::integer,(v_item->>'price')::bigint);
 end loop;
 v_count=cardinality(p_participants);
 foreach v_person in array p_participants loop
  v_idx=v_idx+1;
  insert into public.solo_bill_shares(bill_id,member_id,amount_vnd)
  values(v_id,v_person,v_total/v_count+case when v_idx<=v_total%v_count then 1 else 0 end);
 end loop;
 return v_id;
end $$;
create or replace function public.solo_remove_bill(p_bill uuid)
returns void language plpgsql security definer set search_path='' as $$
declare b public.solo_bills%rowtype;
begin
 select * into b from public.solo_bills where id=p_bill and deleted_at is null for update;
 if not found or not public.solo_is_owner(b.group_id) then raise exception 'Không có quyền xóa hóa đơn';end if;
 perform pg_advisory_xact_lock(hashtextextended(b.group_id::text,0));
 perform public.solo_assert_open_date(b.group_id,b.purchased_at);
 update public.solo_bills set deleted_at=now() where id=p_bill;
end $$;

-- Debit negative = owes money; credit positive = should receive money.
-- Payments preserve partial balances; no monthly reset.
create or replace function public.solo_balances(p_group uuid,p_as_of date default null)
returns table(member_id uuid,balance_vnd bigint) language plpgsql stable security definer set search_path='' as $$
begin
 if not public.solo_is_owner(p_group) then raise exception 'Không có quyền xem công nợ';end if;
 return query
 with adv as(
  select b.payer_id id,sum(b.total_vnd)::bigint val from public.solo_bills b
  where b.group_id=p_group and b.deleted_at is null and (p_as_of is null or b.purchased_at<=p_as_of)
  group by b.payer_id
 ), costs as(
  select s.member_id id,sum(s.amount_vnd)::bigint val from public.solo_bill_shares s
  join public.solo_bills b on b.id=s.bill_id
  where b.group_id=p_group and b.deleted_at is null and (p_as_of is null or b.purchased_at<=p_as_of)
  group by s.member_id
 ), sent as(
  select p.sender_id id,sum(p.amount_vnd)::bigint val from public.solo_payments p
  where p.group_id=p_group and (p_as_of is null or p.paid_on<=p_as_of) group by p.sender_id
 ), received as(
  select p.receiver_id id,sum(p.amount_vnd)::bigint val from public.solo_payments p
  where p.group_id=p_group and (p_as_of is null or p.paid_on<=p_as_of) group by p.receiver_id
 )
 select m.id,
 (coalesce(adv.val,0)-coalesce(costs.val,0)+coalesce(sent.val,0)-coalesce(received.val,0))::bigint
 from public.solo_members m
 left join adv on adv.id=m.id left join costs on costs.id=m.id
 left join sent on sent.id=m.id left join received on received.id=m.id
 where m.group_id=p_group order by m.name;
end $$;
create or replace function public.solo_record_payment(
 p_group uuid,p_sender uuid,p_receiver uuid,p_amount bigint,
 p_date date,p_method text default 'cash',p_note text default ''
) returns uuid language plpgsql security definer set search_path='' as $$
declare v_sender bigint;v_receiver bigint;v_id uuid;
begin
 if not public.solo_is_owner(p_group) then raise exception 'Không có quyền ghi thanh toán';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_group::text,0));
 perform public.solo_assert_open_date(p_group,p_date);
 if p_sender is null or p_receiver is null or p_sender=p_receiver
 or not public.solo_member_in_group(p_group,p_sender) or not public.solo_member_in_group(p_group,p_receiver)
 then raise exception 'Chọn người trả và người nhận khác nhau trong nhóm';end if;
 if p_amount is null or p_amount<=0 or p_method not in ('cash','bank')
 then raise exception 'Số tiền hoặc hình thức thanh toán không hợp lệ';end if;
 select balance_vnd into v_sender from public.solo_balances(p_group,null) where member_id=p_sender;
 select balance_vnd into v_receiver from public.solo_balances(p_group,null) where member_id=p_receiver;
 if coalesce(v_sender,0)>=0 or coalesce(v_receiver,0)<=0
 or p_amount>least(-v_sender,v_receiver)
 then raise exception 'Thanh toán vượt số tiền đang nợ hoặc chọn sai người nhận';end if;
 insert into public.solo_payments(group_id,sender_id,receiver_id,amount_vnd,paid_on,method,note)
 values(p_group,p_sender,p_receiver,p_amount,p_date,p_method,left(coalesce(p_note,''),500)) returning id into v_id;
 return v_id;
end $$;
create or replace function public.solo_close_period(p_group uuid,p_start date,p_end date)
returns uuid language plpgsql security definer set search_path='' as $$
declare v_last date;v_id uuid;
begin
 if not public.solo_is_owner(p_group) then raise exception 'Không có quyền chốt kỳ';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_group::text,0));
 if p_start is null or p_end is null or p_start>p_end
 then raise exception 'Chọn khoảng ngày bắt đầu/kết thúc hợp lệ';end if;
 select max(end_date) into v_last from public.solo_periods where group_id=p_group;
 if v_last is not null and p_start<=v_last
 then raise exception 'Kỳ chốt mới phải bắt đầu sau kỳ chốt trước';end if;
 insert into public.solo_periods(group_id,start_date,end_date)
 values(p_group,p_start,p_end) returning id into v_id;
 return v_id;
end $$;

-- RLS is enforced for all owner ledger relations (no raw writes for authenticated).
do $$
declare t text;
begin
 foreach t in array array['solo_groups','solo_members','solo_bills','solo_bill_items','solo_bill_shares','solo_payments','solo_periods'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public,anon,authenticated',t);
  execute format('grant select on public.%I to authenticated',t);
 end loop;
end $$;
create policy solo_groups_select on public.solo_groups for select to authenticated
 using(owner_id=auth.uid() and deleted_at is null);
create policy solo_members_select on public.solo_members for select to authenticated
 using(public.solo_is_owner(group_id));
create policy solo_bills_select on public.solo_bills for select to authenticated
 using(public.solo_is_owner(group_id));
create policy solo_bill_items_select on public.solo_bill_items for select to authenticated
 using(exists(select 1 from public.solo_bills b where b.id=bill_id and public.solo_is_owner(b.group_id)));
create policy solo_bill_shares_select on public.solo_bill_shares for select to authenticated
 using(exists(select 1 from public.solo_bills b where b.id=bill_id and public.solo_is_owner(b.group_id)));
create policy solo_payments_select on public.solo_payments for select to authenticated
 using(public.solo_is_owner(group_id));
create policy solo_periods_select on public.solo_periods for select to authenticated
 using(public.solo_is_owner(group_id));
do $$
declare f record;
begin
 for f in select p.oid::regprocedure signature
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname like 'solo_%' loop
  execute format('revoke all on function %s from public,anon',f.signature);
  execute format('grant execute on function %s to authenticated',f.signature);
 end loop;
end $$;

$scc_m005$;

 end if;
 -- On an existing project, require all 005 tables and key functions; never repeat legacy imports.
 if to_regclass('public.solo_members') is null or to_regclass('public.solo_bills') is null
 or to_regclass('public.solo_bill_items') is null or to_regclass('public.solo_bill_shares') is null
 or to_regclass('public.solo_payments') is null or to_regclass('public.solo_periods') is null
 or to_regprocedure('public.solo_is_owner(uuid)') is null
 or to_regprocedure('public.solo_member_in_group(uuid,uuid)') is null
 or to_regprocedure('public.solo_balances(uuid,date)') is null
 or to_regprocedure('public.solo_record_payment(uuid,uuid,uuid,bigint,date,text,text)') is null
 then raise exception 'Cơ sở dữ liệu 005 chưa đầy đủ; dừng để bảo vệ dữ liệu.'; end if;
end $scc_install$;
-- 006: Bank accounts and payment bills. Safe additive upgrade after 005.

create table if not exists public.solo_bank_accounts (
 id uuid primary key default gen_random_uuid(),
 member_id uuid not null references public.solo_members(id) on delete cascade,
 bank_bin text not null check(bank_bin ~ '^[0-9]{6}$'),
 bank_name text not null check(length(btrim(bank_name)) between 1 and 100),
 account_number text not null check(account_number ~ '^[0-9]{4,30}$'),
 account_name text not null check(length(btrim(account_name)) between 1 and 150),
 is_default boolean not null default false,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(member_id,bank_bin,account_number)
);
create index if not exists solo_bank_member_idx on public.solo_bank_accounts(member_id);
create unique index if not exists solo_bank_default_idx on public.solo_bank_accounts(member_id) where is_default;

create table if not exists public.solo_payment_bills (
 id uuid primary key default gen_random_uuid(),
 group_id uuid not null references public.solo_groups(id) on delete cascade,
 sender_id uuid not null references public.solo_members(id),
 receiver_id uuid not null references public.solo_members(id),
 bank_account_id uuid references public.solo_bank_accounts(id) on delete set null,
 payment_id uuid unique references public.solo_payments(id),
 debt_before_vnd bigint not null check(debt_before_vnd>0),
 amount_vnd bigint not null check(amount_vnd>0),
 payment_mode text not null check(payment_mode in ('full','partial')),
 method text not null default 'bank' check(method in ('bank','cash')),
 status text not null default 'pending' check(status in ('pending','confirmed','cancelled')),
 bank_bin text,bank_name text,account_number text,account_name text,
 transfer_content text not null default '',
 note text not null default '',
 created_at timestamptz not null default now(),
 confirmed_at timestamptz,
 check(sender_id<>receiver_id),
 check(amount_vnd<=debt_before_vnd),
 check(payment_mode<>'full' or amount_vnd=debt_before_vnd),
 check(status<>'confirmed' or (payment_id is not null and confirmed_at is not null))
);
create index if not exists solo_payment_bills_group_idx on public.solo_payment_bills(group_id,created_at desc);
create index if not exists solo_payment_bills_status_idx on public.solo_payment_bills(group_id,status);
create unique index if not exists solo_payment_bills_pending_pair_idx
 on public.solo_payment_bills(group_id,sender_id,receiver_id) where status='pending';

alter table public.solo_bank_accounts enable row level security;
alter table public.solo_payment_bills enable row level security;
revoke all on public.solo_bank_accounts,public.solo_payment_bills from public,anon,authenticated;
grant select on public.solo_bank_accounts,public.solo_payment_bills to authenticated;
drop policy if exists solo_bank_owner_read on public.solo_bank_accounts;
create policy solo_bank_owner_read on public.solo_bank_accounts for select to authenticated
 using(exists(select 1 from public.solo_members m where m.id=member_id and public.solo_is_owner(m.group_id)));
drop policy if exists solo_payment_bill_owner_read on public.solo_payment_bills;
create policy solo_payment_bill_owner_read on public.solo_payment_bills for select to authenticated
 using(public.solo_is_owner(group_id));

-- Save account, maintaining one default for each member. Retain any payment bill's account snapshot.
create or replace function public.solo_save_bank_account(
 p_member uuid,p_bank_bin text,p_bank_name text,p_account_number text,p_account_name text,
 p_default boolean default false,p_account uuid default null
) returns uuid language plpgsql security definer set search_path='' as $$
declare g uuid; v_id uuid; v_default boolean;
begin
 select group_id into g from public.solo_members where id=p_member;
 if not public.solo_is_owner(g) then raise exception 'Không có quyền quản lý tài khoản'; end if;
 perform pg_advisory_xact_lock(hashtextextended(g::text,0));
 if p_bank_bin is null or btrim(p_bank_bin) !~ '^[0-9]{6}$'
 or p_account_number is null or btrim(p_account_number) !~ '^[0-9]{4,30}$'
 or length(btrim(coalesce(p_bank_name,''))) not between 1 and 100
 or length(btrim(coalesce(p_account_name,''))) not between 1 and 150
 then raise exception 'Thông tin ngân hàng không hợp lệ'; end if;
 if p_account is not null and not exists(
  select 1 from public.solo_bank_accounts where id=p_account and member_id=p_member
 ) then raise exception 'Không tìm thấy tài khoản của thành viên'; end if;
 v_default:=coalesce(p_default,false) or not exists(
  select 1 from public.solo_bank_accounts where member_id=p_member and is_default and id is distinct from p_account
 );
 if v_default then update public.solo_bank_accounts set is_default=false,updated_at=now()
  where member_id=p_member and is_default and id is distinct from p_account; end if;
 if p_account is null then
  insert into public.solo_bank_accounts(member_id,bank_bin,bank_name,account_number,account_name,is_default)
  values(p_member,btrim(p_bank_bin),btrim(p_bank_name),btrim(p_account_number),btrim(p_account_name),v_default)
  returning id into v_id;
 else
  update public.solo_bank_accounts set bank_bin=btrim(p_bank_bin),bank_name=btrim(p_bank_name),
   account_number=btrim(p_account_number),account_name=btrim(p_account_name),is_default=v_default,updated_at=now()
  where id=p_account and member_id=p_member returning id into v_id;
 end if;
 return v_id;
end $$;

create or replace function public.solo_delete_bank_account(p_account uuid)
returns void language plpgsql security definer set search_path='' as $$
declare g uuid; m uuid;
begin
 select sm.group_id,sm.id into g,m from public.solo_bank_accounts a
 join public.solo_members sm on sm.id=a.member_id where a.id=p_account;
 if not public.solo_is_owner(g) then raise exception 'Không có quyền xóa tài khoản'; end if;
 perform pg_advisory_xact_lock(hashtextextended(g::text,0));
 delete from public.solo_bank_accounts where id=p_account and member_id=m;
 if not exists(select 1 from public.solo_bank_accounts where member_id=m and is_default) then
  update public.solo_bank_accounts set is_default=true,updated_at=now()
  where id=(select id from public.solo_bank_accounts where member_id=m order by created_at,id limit 1);
 end if;
end $$;

-- Client generates p_bill once and reuses it when retrying. Creating a QR never records a payment.
-- Full means min(sender's outstanding debt, selected receiver's outstanding credit).
create or replace function public.solo_create_payment_bill(
 p_bill uuid,p_group uuid,p_sender uuid,p_receiver uuid,p_mode text,
 p_amount bigint default null,p_method text default 'bank',
 p_bank_account uuid default null,p_note text default ''
) returns uuid language plpgsql security definer set search_path='' as $$
declare v_sender bigint; v_receiver bigint; v_max bigint; v_amount bigint;
 a public.solo_bank_accounts%rowtype; old_bill public.solo_payment_bills%rowtype;
begin
 if not public.solo_is_owner(p_group) then raise exception 'Không có quyền tạo phiếu'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_group::text,0));
 if p_bill is null or p_sender is null or p_receiver is null or p_sender=p_receiver
 or not public.solo_member_in_group(p_group,p_sender) or not public.solo_member_in_group(p_group,p_receiver)
 or p_mode is null or p_mode not in ('full','partial')
 or p_method is null or p_method not in ('cash','bank')
 or (p_method='cash' and p_bank_account is not null)
 then raise exception 'Thông tin thanh toán không hợp lệ'; end if;
 select * into old_bill from public.solo_payment_bills where id=p_bill;
 if found then
  if old_bill.group_id<>p_group or old_bill.sender_id<>p_sender or old_bill.receiver_id<>p_receiver
   or old_bill.payment_mode<>p_mode or old_bill.method<>p_method
   or (p_mode='partial' and old_bill.amount_vnd is distinct from p_amount)
   or old_bill.bank_account_id is distinct from p_bank_account
   or old_bill.note<>left(coalesce(p_note,''),500)
  then raise exception 'Mã phiếu đã được sử dụng'; end if;
  return old_bill.id;
 end if;
 select balance_vnd into v_sender from public.solo_balances(p_group,null) where member_id=p_sender;
 select balance_vnd into v_receiver from public.solo_balances(p_group,null) where member_id=p_receiver;
 if coalesce(v_sender,0)>=0 or coalesce(v_receiver,0)<=0 then raise exception 'Không có công nợ phù hợp'; end if;
 v_max:=least(-v_sender,v_receiver);
 v_amount:=case when p_mode='full' then v_max else p_amount end;
 if v_amount is null or v_amount<=0 or v_amount>v_max then raise exception 'Số tiền vượt công nợ cần trả hoặc không hợp lệ'; end if;
 if p_method='bank' then
  select * into a from public.solo_bank_accounts where id=p_bank_account and member_id=p_receiver;
  if not found then raise exception 'Chọn tài khoản ngân hàng của người nhận'; end if;
 end if;
 if exists(select 1 from public.solo_payment_bills where group_id=p_group and sender_id=p_sender
  and receiver_id=p_receiver and status='pending') then raise exception 'Cặp này đã có phiếu chờ thanh toán. Hãy mở phiếu cũ hoặc hủy trước khi lập mới'; end if;
 insert into public.solo_payment_bills(id,group_id,sender_id,receiver_id,bank_account_id,debt_before_vnd,
 amount_vnd,payment_mode,method,bank_bin,bank_name,account_number,account_name,transfer_content,note)
 values(p_bill,p_group,p_sender,p_receiver,a.id,v_max,v_amount,p_mode,p_method,a.bank_bin,a.bank_name,
 a.account_number,a.account_name,'SCC '||upper(replace(p_bill::text,'-','')),left(coalesce(p_note,''),500));
 return p_bill;
end $$;

-- Confirm only AFTER money is actually received. Existing 005 RPC validates current balances and closed period.
-- One transaction and same group lock protect retries/concurrent confirmation of a single bill.
create or replace function public.solo_confirm_payment_bill(p_bill uuid,p_paid_on date)
returns uuid language plpgsql security definer set search_path='' as $$
declare b public.solo_payment_bills%rowtype; g uuid; v_payment uuid;
begin
 select group_id into g from public.solo_payment_bills where id=p_bill;
 if not public.solo_is_owner(g) then raise exception 'Không có quyền xác nhận phiếu'; end if;
 perform pg_advisory_xact_lock(hashtextextended(g::text,0));
 select * into b from public.solo_payment_bills where id=p_bill for update;
 if b.status='confirmed' then return b.payment_id; end if;
 if b.status<>'pending' then raise exception 'Phiếu đã hủy'; end if;
 if p_paid_on is null or p_paid_on>(now() at time zone 'Asia/Ho_Chi_Minh')::date
 then raise exception 'Ngày nhận tiền không hợp lệ'; end if;
 v_payment:=public.solo_record_payment(b.group_id,b.sender_id,b.receiver_id,b.amount_vnd,p_paid_on,
 b.method,left(b.transfer_content||' '||b.note,500));
 update public.solo_payment_bills set status='confirmed',payment_id=v_payment,confirmed_at=now() where id=p_bill;
 return v_payment;
end $$;

create or replace function public.solo_cancel_payment_bill(p_bill uuid)
returns void language plpgsql security definer set search_path='' as $$
declare g uuid; v_status text;
begin
 select group_id into g from public.solo_payment_bills where id=p_bill;
 if not public.solo_is_owner(g) then raise exception 'Không có quyền hủy phiếu'; end if;
 perform pg_advisory_xact_lock(hashtextextended(g::text,0));
 select status into v_status from public.solo_payment_bills where id=p_bill for update;
 if v_status='confirmed' then raise exception 'Không thể hủy phiếu đã xác nhận'; end if;
 update public.solo_payment_bills set status='cancelled' where id=p_bill and status='pending';
end $$;

revoke all on function public.solo_save_bank_account(uuid,text,text,text,text,boolean,uuid),
 public.solo_delete_bank_account(uuid),
 public.solo_create_payment_bill(uuid,uuid,uuid,uuid,text,bigint,text,uuid,text),
 public.solo_confirm_payment_bill(uuid,date),public.solo_cancel_payment_bill(uuid)
 from public,anon,authenticated;
grant execute on function public.solo_save_bank_account(uuid,text,text,text,text,boolean,uuid),
 public.solo_delete_bank_account(uuid),
 public.solo_create_payment_bill(uuid,uuid,uuid,uuid,text,bigint,text,uuid,text),
 public.solo_confirm_payment_bill(uuid,date),public.solo_cancel_payment_bill(uuid)
 to authenticated;

notify pgrst,'reload schema';

commit;

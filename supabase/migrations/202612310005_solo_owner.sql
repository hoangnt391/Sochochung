-- Sổ Chợ Chung: one-account ledger, named people without auth accounts.
-- Existing multi-account tables are preserved; compatible legacy data is copied once.
begin;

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
commit;

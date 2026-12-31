-- 006: Bank accounts and payment bills. Safe additive upgrade after 005.
begin;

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

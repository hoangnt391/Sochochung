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

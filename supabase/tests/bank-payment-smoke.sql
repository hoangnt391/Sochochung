\set ON_ERROR_STOP on
begin;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',true);
set local role authenticated;
do $$
declare g uuid; payer uuid; receiver uuid; a uuid; second_account uuid; b uuid:=gen_random_uuid();
 full_bill uuid:=gen_random_uuid(); cancelled_bill uuid:=gen_random_uuid(); actual uuid; d date:=(now() at time zone 'Asia/Ho_Chi_Minh')::date;
 v bigint;
begin
 g:=public.solo_create_group('Test 006');
 payer:=public.solo_add_member(g,'Người trả');
 receiver:=public.solo_add_member(g,'Người nhận');
 perform public.solo_save_bill(g,receiver,'[{"name":"Rau","qty":1,"price":100000}]'::jsonb,array[payer],d);
 a:=public.solo_save_bank_account(receiver,'970436','Test bank','00123456789','TEST RECEIVER');
 second_account:=public.solo_save_bank_account(receiver,'970422','Other test bank','00987654321','TEST RECEIVER',true);
 if (select count(*) from public.solo_bank_accounts where member_id=receiver and is_default)<>1
 or not exists(select 1 from public.solo_bank_accounts where id=second_account and is_default)
 then raise exception 'Default account selection failed'; end if;
 perform public.solo_create_payment_bill(b,g,payer,receiver,'partial',30000,'bank',a);
 perform public.solo_create_payment_bill(b,g,payer,receiver,'partial',30000,'bank',a);
 select balance_vnd into v from public.solo_balances(g,null) where member_id=payer;
 if v<>-100000 then raise exception 'Pending bill altered debt'; end if;
 actual:=public.solo_confirm_payment_bill(b,d);
 if public.solo_confirm_payment_bill(b,d)<>actual then raise exception 'Confirmation not idempotent'; end if;
 select balance_vnd into v from public.solo_balances(g,null) where member_id=payer;
 if v<>-70000 then raise exception 'Incorrect remaining debt after partial confirmation: %',v; end if;
 perform public.solo_create_payment_bill(cancelled_bill,g,payer,receiver,'full',null,'cash');
 perform public.solo_cancel_payment_bill(cancelled_bill);
 begin
  perform public.solo_confirm_payment_bill(cancelled_bill,d);
  raise exception 'test_cancelled_should_fail';
 exception when others then if sqlerrm='test_cancelled_should_fail' then raise; end if;
 end;
 perform public.solo_create_payment_bill(full_bill,g,payer,receiver,'full',null,'bank',second_account);
 if (select amount_vnd from public.solo_payment_bills where id=full_bill)<>70000 then raise exception 'Full amount wrong'; end if;
 perform public.solo_confirm_payment_bill(full_bill,d);
 select balance_vnd into v from public.solo_balances(g,null) where member_id=payer;
 if v<>0 then raise exception 'Full payment did not clear debt'; end if;
 perform public.solo_delete_bank_account(a);
 if (select account_number from public.solo_payment_bills where id=b)<>'00123456789'
 then raise exception 'Payment snapshot lost'; end if;
 perform set_config('scc.test.group',g::text,true);
 perform set_config('scc.test.bill',b::text,true);
 perform set_config('scc.test.account',second_account::text,true);
end $$;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',true);
do $$ begin
 if exists(select 1 from public.solo_payment_bills where group_id=current_setting('scc.test.group')::uuid)
 or exists(select 1 from public.solo_bank_accounts where id=current_setting('scc.test.account')::uuid)
 then raise exception 'RLS exposed bank/payment data'; end if;
 begin
  perform public.solo_confirm_payment_bill(current_setting('scc.test.bill')::uuid,current_date);
  raise exception 'test_other_owner_should_fail';
 exception when others then if sqlerrm='test_other_owner_should_fail' then raise; end if;
 end;
end $$;
reset role;
rollback;
select 'Bank accounts, partial/full, cancellation, confirmation retry and RLS passed' as result;

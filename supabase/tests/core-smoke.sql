\set ON_ERROR_STOP on
-- Test a real multi-user database: friend request -> group -> bill -> partial payment.
do $$begin
  if (select count(*) from public.profiles) <> 3 then raise exception 'Profile migration did not backfill users';end if;
end$$;
-- A starts group. RLS is active as authenticated with a signed in user id.
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
set role authenticated;
select set_config('app.group',public.create_group('Nhà chung')::text,false);
-- Simulate another user querying private groups: should see nothing.
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
set role authenticated;
do $$begin
 if (select count(*) from public.groups)>0 then raise exception 'RLS exposed group to nonmember';end if;
end$$;
update public.profiles set discoverable=true where id=auth.uid();
reset role;
-- Request friendship and accept it.
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
set role authenticated;
do $$declare v uuid; begin
 select user_id into v from public.find_user_by_contact('binh@example.com');
 if v <> '00000000-0000-4000-8000-000000000002'::uuid then raise exception 'Verified contact lookup failed';end if;
 perform public.request_friend(v);
end $$;
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
set role authenticated;
select public.respond_friend(id,true) from public.friend_requests where receiver_id=auth.uid();
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
set role authenticated;
select public.invite_group_member(current_setting('app.group')::uuid,'00000000-0000-4000-8000-000000000002');
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
set role authenticated;
select public.respond_group_invite(id,true) from public.group_invites where recipient_id=auth.uid() and status='pending';
reset role;
-- A buys 100001 for B; A is NOT among participants.
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
set role authenticated;
select set_config('app.bill',public.save_bill(
 current_setting('app.group')::uuid,
 '[{"name":"Trứng","qty":1,"price":35000},{"name":"Thịt","qty":1,"price":65001}]'::jsonb,
 array['00000000-0000-4000-8000-000000000002'::uuid],
 'Chợ sáng','Mua hộ',current_date
)::text,false);
do $$declare v bigint; begin
 select balance_vnd into v from public.group_balances(current_setting('app.group')::uuid)
 where user_id=auth.uid();
 if v<>100001 then raise exception 'Wrong cumulative advance %',v;end if;
end$$;
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
set role authenticated;
do $$begin
 perform public.save_bill(
 current_setting('app.group')::uuid,'[{"name":"Fake","qty":1,"price":1}]'::jsonb,
 array[auth.uid()],'Fake','',current_date,current_setting('app.bill')::uuid);
 raise exception 'Non-leader changed another bill!';
exception when others then
 if sqlerrm='Non-leader changed another bill!' then raise;end if;
end$$;
select set_config('app.payment',public.report_payment(
 current_setting('app.group')::uuid,'00000000-0000-4000-8000-000000000001',70000,'bank'
)::text,false);
do $$declare v bigint; begin
 select balance_vnd into v from public.group_balances(current_setting('app.group')::uuid)
 where user_id=auth.uid();
 if v<>-100001 then raise exception 'Pending payment incorrectly changed debt %',v;end if;
end$$;
reset role;
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
set role authenticated;
select public.decide_payment(current_setting('app.payment')::uuid,50000);
do $$declare v bigint; begin
 select balance_vnd into v from public.group_balances(current_setting('app.group')::uuid)
 where user_id=auth.uid();
 if v<>50001 then raise exception 'Partial settlement mismatch %',v;end if;
end$$;
do $$begin
 perform public.decide_payment(current_setting('app.payment')::uuid,50000);
 raise exception 'Duplicate confirmation succeeded!';
exception when others then
 if sqlerrm='Duplicate confirmation succeeded!' then raise;end if;
end$$;
select public.close_group_month(current_setting('app.group')::uuid,date_trunc('month',current_date)::date);
do $$begin
 perform public.remove_bill(current_setting('app.bill')::uuid);
 raise exception 'Closed month deletion succeeded!';
exception when others then
 if sqlerrm='Closed month deletion succeeded!' then raise;end if;
end$$;
reset role;
select 'DB/RLS/finance smoke: all assertions passed' as result;

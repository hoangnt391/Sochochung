\set ON_ERROR_STOP on
-- One signed-in owner manages human names with no auth accounts.
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000001',false);
set role authenticated;
select set_config('solo.test.group',public.solo_create_group('Nhóm không tài khoản')::text,false);
select set_config('solo.test.mom',public.solo_add_member(current_setting('solo.test.group')::uuid,'Mẹ')::text,false);
select set_config('solo.test.child',public.solo_add_member(current_setting('solo.test.group')::uuid,'Con')::text,false);
select set_config('solo.test.bill',public.solo_save_bill(
 current_setting('solo.test.group')::uuid,
 current_setting('solo.test.mom')::uuid,
 '[{"name":"Trứng","qty":1,"price":35000},{"name":"Thịt","qty":1,"price":65001}]'::jsonb,
 array[current_setting('solo.test.mom')::uuid,current_setting('solo.test.child')::uuid],
 '2026-12-10'::date,'Chợ sáng','Đơn 100001'
)::text,false);
do $$declare v bigint;begin
 select balance_vnd into v from public.solo_balances(current_setting('solo.test.group')::uuid)
 where member_id=current_setting('solo.test.child')::uuid;
 if v<>-50000 then raise exception 'Chia dư sai, con phải nợ 50000: %',v;end if;
end$$;
select public.solo_record_payment(current_setting('solo.test.group')::uuid,
 current_setting('solo.test.child')::uuid,current_setting('solo.test.mom')::uuid,30000,
 '2026-12-14'::date,'bank','Trả một phần');
do $$declare v bigint;begin
 select balance_vnd into v from public.solo_balances(current_setting('solo.test.group')::uuid,'2026-12-15')
 where member_id=current_setting('solo.test.child')::uuid;
 if v<>-20000 then raise exception 'Trừ nợ một phần sai: %',v;end if;
end$$;
select public.solo_close_period(current_setting('solo.test.group')::uuid,'2026-12-01','2026-12-15');
-- Cannot mutate bills or historical payments before a closed period's end.
do $$begin
 perform public.solo_remove_bill(current_setting('solo.test.bill')::uuid);
 raise exception 'Đã xóa hóa đơn trong kỳ chốt';
exception when others then
 if sqlerrm='Đã xóa hóa đơn trong kỳ chốt' then raise;end if;
end$$;
do $$begin
 perform public.solo_record_payment(current_setting('solo.test.group')::uuid,
 current_setting('solo.test.child')::uuid,current_setting('solo.test.mom')::uuid,1000,
 '2026-12-14','cash','');
 raise exception 'Đã ghi nợ ngược kỳ chốt';
exception when others then
 if sqlerrm='Đã ghi nợ ngược kỳ chốt' then raise;end if;
end$$;
select public.solo_save_bill(
 current_setting('solo.test.group')::uuid,current_setting('solo.test.mom')::uuid,
 '[{"name":"Rau","qty":1,"price":20000}]'::jsonb,
 array[current_setting('solo.test.child')::uuid],
 '2026-12-20','Chợ chiều','Kỳ tiếp theo'
);
do $$declare v bigint;begin
 select balance_vnd into v from public.solo_balances(current_setting('solo.test.group')::uuid)
 where member_id=current_setting('solo.test.child')::uuid;
 if v<>-40000 then raise exception 'Nợ không cộng dồn sang kỳ sau: %',v;end if;
end$$;
select public.solo_record_payment(current_setting('solo.test.group')::uuid,
 current_setting('solo.test.child')::uuid,current_setting('solo.test.mom')::uuid,10000,
 '2026-12-22','cash','');
do $$declare v bigint;begin
 select balance_vnd into v from public.solo_balances(current_setting('solo.test.group')::uuid)
 where member_id=current_setting('solo.test.child')::uuid;
 if v<>-30000 then raise exception 'Nợ sau kỳ sau phải còn 30000: %',v;end if;
end$$;
reset role;
-- Other authenticated user must not see or change the owner's ledger.
select set_config('request.jwt.claim.sub','00000000-0000-4000-8000-000000000002',false);
set role authenticated;
do $$begin
 if exists(select 1 from public.solo_groups where id=current_setting('solo.test.group')::uuid)
 then raise exception 'RLS exposed owner group';end if;
 if exists(select 1 from public.solo_members where group_id=current_setting('solo.test.group')::uuid)
 then raise exception 'RLS exposed named members';end if;
end$$;
do $$begin
 perform public.solo_add_member(current_setting('solo.test.group')::uuid,'Người lạ');
 raise exception 'Another account added a member';
exception when others then
 if sqlerrm='Another account added a member' then raise;end if;
end$$;
reset role;
select 'Solo owner/RLS/flexible dates/carry-over: all assertions passed' as result;

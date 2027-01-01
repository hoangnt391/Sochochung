-- Provision the verified owner separately in scc_access.owner_account. No automatic email-based elevation.
create schema scc_access;
revoke all on schema scc_access from public, anon, authenticated;
create table scc_access.owner_account(uid uuid primary key references auth.users(id) on delete cascade);
create table scc_access.denied(kind text, target uuid, updated timestamptz default now(), primary key(kind,target));
create table scc_access.clients(sid uuid primary key, uid uuid not null references auth.users(id) on delete cascade, browser uuid, agent text, seen timestamptz not null);
insert into scc_access.clients select id,user_id,null,left(user_agent,240),updated_at from auth.sessions;
create function public.scc_allowed() returns boolean language sql stable security definer set search_path='' as $$
 select not exists(select from scc_access.denied d where
 (d.kind='account' and d.target=auth.uid()) or
 (d.kind='session' and d.target=(auth.jwt()->>'session_id')::uuid) or
 (d.kind='browser' and d.target=(select browser from scc_access.clients where sid=(auth.jwt()->>'session_id')::uuid)))
$$;
create function public.scc_guard() returns void language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is not null and not public.scc_allowed() then raise exception 'SCC_BLOCKED' using errcode='42501'; end if;
end $$;
create function public.scc_checkin(device uuid) returns boolean language plpgsql security definer set search_path='' as $$
declare u uuid:=auth.uid(); s uuid:=(auth.jwt()->>'session_id')::uuid;
begin
 perform public.scc_guard();
 if not exists(select from auth.sessions where id=s and user_id=u) then raise exception 'SCC_SESSION_EXPIRED'; end if;
 if exists(select from scc_access.denied where kind='browser' and target=device) then raise exception 'SCC_BLOCKED'; end if;
 insert into scc_access.clients as c select s,u,device,left(user_agent,240),now() from auth.sessions where id=s
 on conflict(sid) do update set seen=now(),browser=coalesce(c.browser,excluded.browser)
 where c.seen<now()-interval '90 seconds' or c.browser is null;
 return exists(select from scc_access.owner_account where uid=u);
end $$;
create function public.scc_admin(kind_arg text default null, target_arg uuid default null, block_arg boolean default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare me uuid:=auth.uid(); sid_now uuid:=(auth.jwt()->>'session_id')::uuid;
begin
 perform public.scc_guard();
 if not exists(select from scc_access.owner_account where uid=me) then raise exception 'Admin only' using errcode='42501'; end if;
 if kind_arg is not null then
  if block_arg is null or target_arg is null or not (
   (kind_arg='account' and target_arg<>me and exists(select from auth.users where id=target_arg))
   or (kind_arg='session' and target_arg<>sid_now and exists(select from scc_access.clients where sid=target_arg))
   or (kind_arg='browser' and exists(select from scc_access.clients where browser=target_arg)
       and not exists(select from scc_access.clients where sid=sid_now and browser=target_arg))
   ) then raise exception 'Invalid action'; end if;
  if block_arg then insert into scc_access.denied(kind,target) values(kind_arg,target_arg) on conflict do nothing;
  else delete from scc_access.denied where kind=kind_arg and target=target_arg; end if;
 end if;
 return jsonb_build_object('users',(select jsonb_agg(jsonb_build_object('id',u.id,'email',u.email,'self',u.id=me,
 'blocked',exists(select from scc_access.denied where kind='account' and target=u.id),
 'devices',(select jsonb_agg(jsonb_build_object('id',c.sid,'browser',c.browser,'agent',c.agent,'seen',c.seen,
 'current',c.sid=sid_now,'blocked',exists(select from scc_access.denied where kind='session' and target=c.sid),
 'locked',exists(select from scc_access.denied where kind='browser' and target=c.browser)) order by c.seen desc)
 from scc_access.clients c where c.uid=u.id and (exists(select from auth.sessions where id=c.sid) or exists(select from scc_access.denied where target in(c.sid,c.browser)))))
 order by u.created_at) from auth.users u where u.deleted_at is null));
end $$;
revoke execute on function public.scc_admin(text,uuid,boolean),public.scc_checkin(uuid) from public,anon;
grant execute on function public.scc_admin(text,uuid,boolean),public.scc_checkin(uuid) to authenticated;
notify pgrst,'reload schema';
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

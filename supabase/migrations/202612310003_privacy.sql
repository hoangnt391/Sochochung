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

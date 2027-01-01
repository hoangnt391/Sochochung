-- Only for GitHub Actions local Postgres; Supabase already provides auth/storage.
create role authenticated nologin;
create role anon nologin;
create schema auth;create schema storage;
create table auth.users(
 id uuid primary key,
 email text,
 email_confirmed_at timestamptz,
 phone text,
 phone_confirmed_at timestamptz,
 raw_user_meta_data jsonb default '{}'::jsonb
);
create function auth.uid() returns uuid language sql stable as $$
 select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
$$;
grant usage on schema auth to authenticated;
grant execute on function auth.uid() to authenticated;
create table storage.buckets(id text primary key,name text not null,public boolean not null default false);
create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text not null,name text not null);
grant usage on schema storage to authenticated;
grant select,insert,update on storage.objects to authenticated;
alter table storage.objects enable row level security;
insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
 ('00000000-0000-4000-8000-000000000001','an@example.com',now(),'{"display_name":"An"}'),
 ('00000000-0000-4000-8000-000000000002','binh@example.com',now(),'{"display_name":"Bình"}'),
 ('00000000-0000-4000-8000-000000000003','chi@example.com',now(),'{"display_name":"Chi"}');

-- Supabase Auth fields used by the browser access panel.
alter table auth.users add column deleted_at timestamptz;
create table auth.sessions(
 id uuid primary key, user_id uuid references auth.users(id),
 user_agent text, updated_at timestamptz default now()
);
create function auth.jwt() returns jsonb language sql stable as $$
 select coalesce(nullif(current_setting('request.jwt.claims',true),'')::jsonb,'{}'::jsonb)
$$;

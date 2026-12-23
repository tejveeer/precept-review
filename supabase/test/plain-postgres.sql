-- The parts of Supabase that the migrations rely on, for running tests on ordinary Postgres.
create schema auth;
create table auth.users (
  id uuid primary key, email text unique, email_confirmed_at timestamptz, raw_user_meta_data jsonb,
  created_at timestamptz, last_sign_in_at timestamptz
);
create table auth.identities (
  provider_id text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  identity_data jsonb not null,
  provider text not null
);
create function auth.uid() returns uuid language sql stable as $$
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;
do $$ begin
  create role anon nologin;
  create role authenticated nologin;
exception when duplicate_object then null;
end $$;
grant usage on schema public, auth to anon, authenticated;
-- Supabase opens new tables and functions by default, so the migrations must close them.
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant all on functions to anon, authenticated;

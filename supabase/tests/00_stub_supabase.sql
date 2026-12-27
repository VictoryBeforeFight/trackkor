-- 로컬 테스트 전용 — 운영 Supabase가 기본 제공하는 것(auth 스키마, auth.uid()/auth.jwt(),
-- anon/authenticated 역할, RLS가 참조하는 세션 설정)을 아주 좁게 흉내만 냅니다.
-- 실제 Supabase 프로젝트에는 이 파일을 적용하지 마세요 — 이미 다 있습니다.

create schema if not exists auth;

create table auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  is_anonymous boolean not null default false,
  created_at timestamptz not null default now()
);

-- 실제 Supabase의 auth.uid(): 세션에 설정된 JWT의 sub 클레임.
create or replace function auth.uid() returns uuid
language sql stable
as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;

-- 실제로는 request.jwt.claims(JSON 전체)를 읽지만, 테스트에서는 is_anonymous 하나만 필요해서
-- request.jwt.claim.is_anonymous 세션변수 하나로 jsonb를 구성합니다.
create or replace function auth.jwt() returns jsonb
language sql stable
as $$
  select jsonb_build_object(
    'sub', current_setting('request.jwt.claim.sub', true),
    'is_anonymous', coalesce(current_setting('request.jwt.claim.is_anonymous', true), 'false')::boolean
  );
$$;

create or replace function auth.role() returns text
language sql stable
as $$
  select coalesce(current_setting('request.jwt.claim.role', true), 'anon');
$$;

-- PostgREST처럼 "anon"/"authenticated" 두 역할을 둡니다. 로그인 없음 테스트는 이 역할로 SET ROLE.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
  -- 실제 서버에서 RLS를 평가하는 세션은 보통 'authenticator'가 SET ROLE로 전환합니다.
  if not exists (select 1 from pg_roles where rolname = 'authenticator') then
    create role authenticator login password 'test' in role anon, authenticated;
  end if;
end $$;

grant usage on schema public, auth to anon, authenticated;
grant all on schema public to postgres;

-- 운영 스키마에서 crews/crew_members가 참조하는 최소한의 profiles (+ 그 자리표시용 courses/records는
-- 크루 테스트에는 필요 없어서 생략합니다).
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nickname text not null unique,
  created_at timestamptz not null default now(),
  constraint profiles_nickname_check check (char_length(nickname) >= 2 and char_length(nickname) <= 12)
);
alter table public.profiles enable row level security;
create policy profiles_read on public.profiles for select using (true);
create policy profiles_insert on public.profiles for insert with check (auth.uid() = id);
create policy profiles_update on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);
grant select, insert, update on public.profiles to authenticated;
grant select on public.profiles to anon;

-- 테스트 헬퍼: 가짜 로그인 사용자를 만들고, 그 사람인 척 세션을 맞춥니다.
create or replace function test_make_user(p_email text, p_nickname text, p_anonymous boolean default false)
returns uuid
language plpgsql
security definer
as $$
declare v_id uuid;
begin
  insert into auth.users (email, is_anonymous) values (p_email, p_anonymous) returning id into v_id;
  insert into public.profiles (id, nickname) values (v_id, p_nickname);
  return v_id;
end;
$$;

create or replace function test_act_as(p_user_id uuid, p_anonymous boolean default false)
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claim.sub', p_user_id::text, false);
  perform set_config('request.jwt.claim.role', 'authenticated', false);
  perform set_config('request.jwt.claim.is_anonymous', p_anonymous::text, false);
end;
$$;

create or replace function test_act_as_anon()
returns void
language plpgsql
as $$
begin
  perform set_config('request.jwt.claim.sub', '', false);
  perform set_config('request.jwt.claim.role', 'anon', false);
  perform set_config('request.jwt.claim.is_anonymous', 'false', false);
end;
$$;

grant execute on function test_make_user(text, text, boolean) to anon, authenticated;
grant execute on function test_act_as(uuid, boolean) to anon, authenticated;
grant execute on function test_act_as_anon() to anon, authenticated;

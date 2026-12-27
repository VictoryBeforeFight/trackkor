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

-- 운영 DB는 public 스키마에 새로 만들어지는 함수에 anon/authenticated 실행권한을 기본으로
-- 줍니다(pg_default_acl에서 확인됨). 이 줄이 없으면 "모든 함수를 revoke한 뒤 필요한 역할에만
-- grant" 같은 검증이 로컬에서는 의미가 없어집니다 — 마이그레이션의 revoke가 실제로 뭔가를
-- 막는지 테스트하려면 이 기본값부터 운영과 똑같이 맞춰야 합니다.
alter default privileges in schema public grant execute on functions to anon, authenticated;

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

-- records: 크루와는 무관하지만, 9절의 "익명 사용자는 랭킹에 못 올린다" restrictive 정책이
-- 실제 운영 테이블과 같은 이름/정책 구조에 더해지는지 로컬에서 확인하려고 최소한만 흉내냅니다.
-- 실제 컬럼(course_id, normalized_s 등)은 이 테스트에 필요 없어 생략합니다.
create table public.records (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  distance_m numeric not null default 5000,
  duration_s int not null default 1500,
  created_at timestamptz not null default now()
);
alter table public.records enable row level security;
create policy records_read on public.records for select using (true);
create policy records_insert on public.records for insert with check (auth.uid() = user_id);
create policy records_update on public.records for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update on public.records to authenticated;
grant select on public.records to anon;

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

-- profiles 행 없이 auth.users만 만듭니다 — "아직 닉네임을 정하지 않은 신규(익명 포함)
-- 사용자"를 흉내낼 때 씁니다. crew_create/crew_join이 그 자리에서 프로필을 만드는지
-- 확인하려면 이 헬퍼로 시작해야 합니다.
create or replace function test_make_authuser(p_email text, p_anonymous boolean default false)
returns uuid
language plpgsql
security definer
as $$
declare v_id uuid;
begin
  insert into auth.users (email, is_anonymous) values (p_email, p_anonymous) returning id into v_id;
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
grant execute on function test_make_authuser(text, boolean) to anon, authenticated;
grant execute on function test_act_as(uuid, boolean) to anon, authenticated;
grant execute on function test_act_as_anon() to anon, authenticated;

-- 테스트 전용 단언 헬퍼 — security definer가 아닙니다(일부러): 호출한 역할 그대로
-- EXECUTE가 돌아야 RLS/권한이 실제로 평가됩니다. 기대와 다르면 예외를 던져서
-- ON_ERROR_STOP과 함께 스크립트 전체가 비정상 종료(exit 1)하게 만듭니다.
create or replace function test_expect_error(p_label text, p_expected text, p_sql text)
returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm = p_expected then
      raise notice 'PASS - %: 기대한 대로 "%" 에러', p_label, p_expected;
      return;
    else
      raise exception 'FAIL - %: 기대한 에러 "%", 실제 에러 "%"', p_label, p_expected, sqlerrm;
    end if;
  end;
  raise exception 'FAIL - %: 에러가 나야 하는데 성공함(기대했던 에러: "%")', p_label, p_expected;
end;
$$;

create or replace function test_expect_ok(p_label text, p_sql text)
returns void language plpgsql as $$
begin
  execute p_sql;
  raise notice 'PASS - %: 성공함', p_label;
exception when others then
  raise exception 'FAIL - %: 성공해야 하는데 에러 "%"', p_label, sqlerrm;
end;
$$;

create or replace function test_expect_value(p_label text, p_expected text, p_actual text)
returns void language plpgsql as $$
begin
  if p_expected is distinct from p_actual then
    raise exception 'FAIL - %: 기대값 "%", 실제값 "%"', p_label, p_expected, p_actual;
  end if;
  raise notice 'PASS - %: %', p_label, p_actual;
end;
$$;

grant execute on function test_expect_error(text, text, text) to anon, authenticated;
grant execute on function test_expect_ok(text, text) to anon, authenticated;
grant execute on function test_expect_value(text, text, text) to anon, authenticated;

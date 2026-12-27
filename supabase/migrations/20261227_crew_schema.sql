-- 크루 기능 — 스키마 + RLS + 서버 함수 (v3: 동료 2차 검수 반영)
--
-- 적용 범위: 이 파일은 아직 운영 Supabase(rjotjnmdlhsiqrvkzgkr)에 적용되지 않았습니다.
-- supabase/tests/README.md의 절차로 로컬 Postgres에서만 검증하세요.
--
-- v1(9248c37) 대비 바뀐 것 — 동료 검수 대응:
-- 1) 익명 사용자 차단을 뺐습니다. 기획은 "메일 로그인 없이 닉네임만 정하고 참여"라 크루
--    생성/참여 모두 익명 사용자가 할 수 있어야 합니다. 익명 로그인 자체를 켜는 건 여전히
--    사용자 승인 후입니다.
-- 2) 대신 코스 랭킹(records)에 익명 사용자가 못 올리게 막았습니다 — 아래 9절.
-- 3) crews.created_by 컬럼을 아예 없앴습니다(쓰는 곳이 없고, 함수 반환값으로 user id가
--    새는 경로였습니다 — 컬럼 권한은 함수 리턴값엔 적용되지 않습니다).
-- 4) 크루 화면이 필요로 하는 걸 한 번에 주는 crew_get() 하나로 읽기를 통합했습니다.
--    crews/crew_members는 SELECT 권한도, 읽기 정책도 없습니다 — RLS는 켜져 있지만
--    정책이 하나도 없어서 테이블 소유자 외엔 아무도 직접 못 읽습니다.
-- 5) tier_resting(bool) 대신 tier_until(date, "이 날짜까지는 티어가 유효함" = src/lib/
--    tier.ts의 computeTier가 쓰는 lastDate + 55)을 저장합니다. 쉬는 중인지는 매번
--    "tier_until < 오늘(한국 시간)"로 계산합니다(tier_until이 과거면 쉬는 중) — 앱을
--    안 열어도 서버가 알아서 판단합니다. 이 판정은 crew_tier_is_resting() 함수 하나로
--    모아서 crew_set_tier/crew_get이 같은 기준을 씁니다.
-- 6) 이번 달 승급을 보여주기 위한 tier_month/tier_baseline을 추가했습니다.
-- 7) crew_create(이름, 닉네임)으로 바뀌어서 프로필이 없는 사람도 크루를 만들 수 있습니다.
-- 8) 모든 함수의 EXECUTE 권한을 명시적으로 revoke한 뒤 필요한 역할에만 grant합니다 —
--    운영 DB가 새 함수에 anon/authenticated 실행권한을 기본으로 주기 때문입니다
--    (pg_default_acl). search_path는 ''로 고정하고 모든 참조에 스키마를 붙였습니다.
-- 9) 리더 순서를 now() 대신 clock_timestamp()로 기록하고, 정렬을 crew_members_ordered()
--    함수 하나로 모았습니다 — now()는 트랜잭션 시작 시각이라 잠금 대기가 길었던 사람의
--    기록 시각이 실제보다 앞서는 것처럼 보일 수 있었습니다.
--
-- v2(f35038b) 대비 바뀐 것 — 동료의 두 번째 검수(이번엔 로컬 실행 없이 코드만 읽고 확인) 대응:
-- A) "쉬는 중" 판정이 거꾸로였습니다. tier_until은 "이 날짜까지 티어가 유효함"인데, 기존
--    코드는 tier_until >= 오늘일 때 쉬는 중으로 계산해서 실제론 반대였습니다(활동 중인
--    사람이 전부 쉬는 중으로 나오고 승급도 사라지는 버그). tier_until < 오늘일 때 쉬는
--    중인 게 맞고, crew_tier_is_resting() 함수 하나로 모아 crew_set_tier/crew_get이
--    같은 기준을 쓰게 했습니다.
-- B) crew_set_tier(crew_id, null, ...)으로 티어를 지울 수 있게 했습니다(기록을 전부
--    지우면 앱의 티어도 없어지므로). tier_name이 있는데 tier_until이 없으면
--    tier_until_required로 거부합니다(날짜 없이는 영원히 "안 쉬는" 상태가 되어버림).
-- C) crew_create의 동시 생성 처리에서 "column reference id is ambiguous" 에러가 나던
--    버그를 고쳤습니다 — returns table(id,...)의 출력 변수 id와 삭제 대상 컬럼 id가
--    겹쳐서 생긴 문제였고, 뒤이은 raise가 어차피 전체를 롤백하므로 그 delete 자체를
--    없앴습니다.
-- D) kst_today/kst_month/crew_tier_rank/text_has_control_or_invisible/
--    crew_members_ordered에도 search_path=''를 붙였습니다(8번 항목에서 빠뜨렸던 것).
-- E) crew_ensure_profile이 본인의 동시 호출로 생기는 profiles 기본키 충돌까지
--    nickname_taken으로 잘못 보고하던 걸 고쳤습니다 — 본인 프로필이 이미 있으면 그냥
--    통과시킵니다.

-- ============================================================
-- 0. 작은 헬퍼들
-- ============================================================

create or replace function public.kst_today() returns date
language sql stable set search_path = ''
as $$ select (now() at time zone 'Asia/Seoul')::date $$;

create or replace function public.kst_month() returns text
language sql stable set search_path = ''
as $$ select to_char(now() at time zone 'Asia/Seoul', 'YYYY-MM') $$;

revoke all on function public.kst_today() from public, anon, authenticated;
revoke all on function public.kst_month() from public, anon, authenticated;

-- 쉬는 중인지 판정을 한 곳에 모읍니다 — tier_until은 "이 날짜까지는 티어가 유효함"이라,
-- 그 날짜가 지났으면(오늘보다 이전이면) 쉬는 중입니다. crew_set_tier(이전 상태 확인)와
-- crew_get(응답에 보여줄 값) 둘 다 이 함수만 씁니다.
create or replace function public.crew_tier_is_resting(p_tier_until date) returns boolean
language sql stable set search_path = ''
as $$
  select p_tier_until is not null and p_tier_until < public.kst_today();
$$;
revoke all on function public.crew_tier_is_resting(date) from public, anon, authenticated;

-- src/lib/tier.ts의 GRADES와 반드시 같은 순서로 유지해야 합니다. tier_name/tier_baseline
-- CHECK 제약과 "승급인지" 비교(순위 더 높은지)에 둘 다 씁니다 — 19개 이름을 여러 곳에
-- 중복해서 적지 않으려고 함수 하나로 모았습니다.
create or replace function public.crew_tier_rank(p text) returns int
language sql immutable set search_path = ''
as $$
  select array_position(array[
    '브론즈 3','브론즈 2','브론즈 1',
    '실버 3','실버 2','실버 1',
    '골드 3','골드 2','골드 1',
    '플래티넘 3','플래티넘 2','플래티넘 1',
    '다이아 3','다이아 2','다이아 1',
    '마스터 3','마스터 2','마스터 1',
    '챌린저'
  ], p);
$$;
revoke all on function public.crew_tier_rank(text) from public, anon, authenticated;

-- 제어문자 + 자주 쓰이는 보이지 않는 유니코드 문자(폭 없는 공백 등)를 가진 문자열인지.
-- 크루 이름 검증에만 씁니다. 닉네임은 별도로 한글·영문·숫자만 허용하는 규칙을 씁니다.
create or replace function public.text_has_control_or_invisible(p text) returns boolean
language sql immutable set search_path = ''
as $$
  select p ~ '[[:cntrl:]]'
    or position(chr(8203) in p) > 0  -- zero-width space
    or position(chr(8204) in p) > 0  -- zero-width non-joiner
    or position(chr(8205) in p) > 0  -- zero-width joiner
    or position(chr(8206) in p) > 0  -- left-to-right mark
    or position(chr(8207) in p) > 0  -- right-to-left mark
    or position(chr(65279) in p) > 0 -- BOM / zero-width no-break space
    or position(chr(8288) in p) > 0; -- word joiner
$$;
revoke all on function public.text_has_control_or_invisible(text) from public, anon, authenticated;

-- ============================================================
-- 1. 테이블
-- ============================================================

create table public.crews (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_token uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  constraint crews_name_len check (char_length(name) >= 2 and char_length(name) <= 16),
  constraint crews_name_trimmed check (name = btrim(name)),
  constraint crews_name_no_bad_chars check (not public.text_has_control_or_invisible(name))
);
create unique index crews_invite_token_key on public.crews(invite_token);

comment on table public.crews is '크루. invite_token은 uuid(122비트 무작위) — 추측·목록훑기로 못 찾음. 이름/인원 미리보기는 crew_preview()로만, 전체 조회는 crew_get()으로만 노출. created_by 컬럼은 없음(쓰는 곳이 없었고, 함수 반환값으로 user id가 새는 경로였음).';

create table public.crew_members (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default clock_timestamp(),
  tier_name text,
  tier_until date,
  tier_month text,
  tier_baseline text,
  constraint crew_members_tier_name_check check (tier_name is null or public.crew_tier_rank(tier_name) is not null),
  constraint crew_members_tier_baseline_check check (tier_baseline is null or public.crew_tier_rank(tier_baseline) is not null),
  -- 정상값의 최댓값은 lastDate + 55(src/lib/tier.ts의 computeTier 기준)이고, 오늘+56은
  -- 그 위에 폰 시간대 차이를 위한 하루 여유분입니다. crew_set_tier 쪽 검증도 동일.
  constraint crew_members_tier_until_future_limit check (tier_until is null or tier_until <= public.kst_today() + 56)
);
-- 한 사람은 크루 하나(전역) — 크루별이 아니라 user_id 자체에 유니크.
create unique index crew_members_user_id_key on public.crew_members(user_id);
-- 리더/다음 리더 계산(joined_at, id 순) 전용 인덱스.
create index crew_members_crew_order_idx on public.crew_members(crew_id, joined_at, id);

comment on column public.crew_members.id is '크루 안에서만 쓰는 식별자. 크루원끼리 서로를 가리킬 때(내보내기 대상 지정 등) 이 id만 쓰고 user_id는 절대 내려주지 않음.';
comment on column public.crew_members.tier_name is 'src/lib/tier.ts의 GRADES 이름과 반드시 일치해야 함(crew_tier_rank로 검증). 각자 폰에서 계산한 값을 본인이 직접 보고하는 값이라 — 값 자체를 속이는 것은 서버가 막을 수 없음(한계는 supabase/docs/crew-server.md 참고).';
comment on column public.crew_members.tier_until is '"이 날짜까지는 티어가 유효함"(src/lib/tier.ts의 computeTier가 쓰는 lastDate + 55). tier_until < 오늘(한국 시간)이면 쉬는 중으로 계산(crew_tier_is_resting). 응답(crew_get)에는 이 날짜 자체를 내려주지 않고 파생된 쉬는중 여부만 줌.';
comment on column public.crew_members.tier_month is 'crew_set_tier가 마지막으로 호출된 때의 한국 시간 기준 년-월(YYYY-MM). 이번 달 승급 판정에만 씀.';
comment on column public.crew_members.tier_baseline is '이번 달 승급을 계산하는 기준 티어. crew_set_tier의 규칙대로 월이 바뀔 때만 갱신됨.';

alter table public.crews enable row level security;
alter table public.crew_members enable row level security;
-- 읽기 정책을 하나도 두지 않습니다 — RLS는 켜져 있고 정책이 없으니 테이블 소유자(함수들이
-- security definer로 실행될 때) 외엔 아무도 직접 못 읽습니다. 화면에 필요한 건
-- crew_get()/crew_preview()를 통해서만 나갑니다.
revoke all on public.crews from public, anon, authenticated;
revoke all on public.crew_members from public, anon, authenticated;

-- ============================================================
-- 2. 리더/순서 — 함수 하나로 모음 (now() 대신 clock_timestamp()로 기록한 joined_at을
--    joined_at, id 순으로 정렬. "크루장"은 이 순서의 첫 번째.)
-- ============================================================

create or replace function public.crew_members_ordered(p_crew_id uuid)
returns setof public.crew_members
language sql stable set search_path = ''
as $$
  select * from public.crew_members
  where crew_id = p_crew_id
  order by joined_at asc, id asc;
$$;
revoke all on function public.crew_members_ordered(uuid) from public, anon, authenticated;

-- ============================================================
-- 3. 닉네임 — profiles는 건드리지 않음. 새로 만드는 닉네임만 한글·영문·숫자 2~12자로
--    확인. 이미 프로필이 있으면 그대로 쓰고 바꾸지 않음(화면에서 수정 불가로 보여줌).
-- ============================================================

create or replace function public.crew_ensure_profile(p_nickname text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_nick text := btrim(p_nickname);
begin
  if exists (select 1 from public.profiles where id = auth.uid()) then
    return; -- 이미 프로필 있음 — 그대로 둠
  end if;
  if v_nick is null or char_length(v_nick) < 2 or char_length(v_nick) > 12 then
    raise exception 'nickname_invalid';
  end if;
  if v_nick !~ '^[가-힣a-zA-Z0-9]+$' then
    raise exception 'nickname_invalid';
  end if;
  begin
    insert into public.profiles (id, nickname) values (auth.uid(), v_nick);
  exception when unique_violation then
    -- 본인이 동시에 두 번 불러서 이 사이에 자기 프로필이 이미 생긴 경우일 수 있음
    -- (그러면 profiles.id 기본키 충돌 — 닉네임이 겹친 게 아니라 통과시켜야 함).
    -- 그게 아니면 진짜 다른 사람의 닉네임과 겹친 것.
    if exists (select 1 from public.profiles where id = auth.uid()) then
      return;
    end if;
    raise exception 'nickname_taken';
  end;
end;
$$;
revoke all on function public.crew_ensure_profile(text) from public, anon, authenticated;

-- ============================================================
-- 4. 크루 전체에서 0명이 되면 삭제 — 트리거로 통일(leave/kick/계정삭제 모두 동일 경로)
-- ============================================================

create or replace function public.crew_members_cleanup() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_remaining int;
begin
  perform 1 from public.crews where id = old.crew_id for update;
  if not found then
    return old; -- 크루가 이미 없음(동시에 삭제됨) — 더 할 일 없음
  end if;
  select count(*) into v_remaining from public.crew_members where crew_id = old.crew_id;
  if v_remaining = 0 then
    delete from public.crews where id = old.crew_id;
  end if;
  return old;
end;
$$;
revoke all on function public.crew_members_cleanup() from public, anon, authenticated;

create trigger crew_members_after_delete
  after delete on public.crew_members
  for each row
  execute function public.crew_members_cleanup();

-- ============================================================
-- 5. 참여 전 미리보기 — 이름 + 인원수만. 로그인 전에도 호출 가능(anon 허용).
-- ============================================================

create or replace function public.crew_preview(p_invite_token uuid)
returns table(name text, member_count bigint)
language sql security definer set search_path = '' stable
as $$
  select c.name, count(m.id)
  from public.crews c
  left join public.crew_members m on m.crew_id = c.id
  where c.invite_token = p_invite_token
  group by c.name;
$$;
revoke all on function public.crew_preview(uuid) from public, anon, authenticated;
grant execute on function public.crew_preview(uuid) to anon, authenticated;

-- ============================================================
-- 6. 변경 함수 — 전부 security definer, search_path 고정, 호출자 자신 확인은 auth.uid()로.
--    익명 사용자도 authenticated 역할이라 여기엔 익명 차단이 없습니다(기획대로 "닉네임만
--    정하고 참여"가 되어야 함) — 대신 9절에서 코스 랭킹만 막습니다.
-- ============================================================

create or replace function public.crew_create(p_name text, p_nickname text)
returns table(id uuid, name text, invite_token uuid)
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := btrim(p_name);
  v_crew public.crews;
begin
  if auth.uid() is null then
    raise exception 'auth_required';
  end if;
  if v_name is null or char_length(v_name) < 2 or char_length(v_name) > 16 then
    raise exception 'crew_name_length';
  end if;
  if public.text_has_control_or_invisible(v_name) then
    raise exception 'crew_name_invalid';
  end if;
  if exists (select 1 from public.crew_members where user_id = auth.uid()) then
    raise exception 'already_in_crew';
  end if;

  perform public.crew_ensure_profile(p_nickname);

  insert into public.crews (name) values (v_name) returning * into v_crew;
  begin
    insert into public.crew_members (crew_id, user_id, joined_at)
      values (v_crew.id, auth.uid(), clock_timestamp());
  exception when unique_violation then
    -- 거의 동시에 다른 크루에 참여/생성한 경우 — 아래 raise가 이 함수를 전체 실패시켜서
    -- 방금 만든 crews 행도 함께 롤백됨. 따로 delete할 필요 없음(returns table(id,...)의
    -- 출력 변수 id와 테이블 컬럼 id가 겹쳐 "column reference id is ambiguous"가 났었음).
    raise exception 'already_in_crew';
  end;
  return query select v_crew.id, v_crew.name, v_crew.invite_token;
end;
$$;
revoke all on function public.crew_create(text, text) from public, anon, authenticated;
grant execute on function public.crew_create(text, text) to authenticated;

create or replace function public.crew_rename(p_crew_id uuid, p_name text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_name text := btrim(p_name);
  v_leader uuid;
begin
  if auth.uid() is null then
    raise exception 'auth_required';
  end if;
  if v_name is null or char_length(v_name) < 2 or char_length(v_name) > 16 then
    raise exception 'crew_name_length';
  end if;
  if public.text_has_control_or_invisible(v_name) then
    raise exception 'crew_name_invalid';
  end if;
  perform 1 from public.crews where id = p_crew_id for update;
  if not found then
    raise exception 'crew_not_found';
  end if;
  select user_id into v_leader from public.crew_members_ordered(p_crew_id) limit 1;
  if v_leader is distinct from auth.uid() then
    raise exception 'leader_only';
  end if;
  update public.crews set name = v_name where id = p_crew_id;
end;
$$;
revoke all on function public.crew_rename(uuid, text) from public, anon, authenticated;
grant execute on function public.crew_rename(uuid, text) to authenticated;

create or replace function public.crew_regenerate_invite(p_crew_id uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_leader uuid;
  v_token uuid := gen_random_uuid();
begin
  if auth.uid() is null then
    raise exception 'auth_required';
  end if;
  perform 1 from public.crews where id = p_crew_id for update;
  if not found then
    raise exception 'crew_not_found';
  end if;
  select user_id into v_leader from public.crew_members_ordered(p_crew_id) limit 1;
  if v_leader is distinct from auth.uid() then
    raise exception 'leader_only';
  end if;
  update public.crews set invite_token = v_token where id = p_crew_id;
  return v_token;
end;
$$;
revoke all on function public.crew_regenerate_invite(uuid) from public, anon, authenticated;
grant execute on function public.crew_regenerate_invite(uuid) to authenticated;

create or replace function public.crew_join(p_invite_token uuid, p_nickname text)
returns table(id uuid, name text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_crew_id uuid;
  v_count int;
begin
  if auth.uid() is null then
    raise exception 'auth_required';
  end if;
  if exists (select 1 from public.crew_members where user_id = auth.uid()) then
    raise exception 'already_in_crew';
  end if;

  select c.id into v_crew_id from public.crews c where c.invite_token = p_invite_token for update;
  if not found then
    raise exception 'invite_invalid';
  end if;

  select count(*) into v_count from public.crew_members where crew_id = v_crew_id;
  if v_count >= 50 then
    raise exception 'crew_full';
  end if;

  perform public.crew_ensure_profile(p_nickname);

  begin
    insert into public.crew_members (crew_id, user_id, joined_at)
      values (v_crew_id, auth.uid(), clock_timestamp());
  exception when unique_violation then
    raise exception 'already_in_crew';
  end;

  return query select c.id, c.name from public.crews c where c.id = v_crew_id;
end;
$$;
revoke all on function public.crew_join(uuid, text) from public, anon, authenticated;
grant execute on function public.crew_join(uuid, text) to authenticated;

-- 티어 자체가 진짜인지는 서버가 검증할 수 없음(클라이언트가 자기 폰에서 계산해 보고하는
-- 값) — 19개 이름 중 하나인지만 CHECK 제약으로 막음. 한계는 docs/crew-server.md 참고.
create or replace function public.crew_set_tier(p_crew_id uuid, p_tier_name text, p_tier_until date) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_old record;
  v_now_month text := public.kst_month();
  v_was_resting boolean;
  v_new_baseline text;
begin
  if auth.uid() is null then
    raise exception 'auth_required';
  end if;

  select tier_name, tier_until, tier_month, tier_baseline
    into v_old
    from public.crew_members
    where crew_id = p_crew_id and user_id = auth.uid()
    for update;
  if not found then
    raise exception 'not_a_member';
  end if;

  if p_tier_name is null then
    -- 기록을 전부 지워서 앱에 티어가 없어진 경우 — 크루 쪽도 비움.
    update public.crew_members
      set tier_name = null, tier_until = null, tier_month = null, tier_baseline = null
      where crew_id = p_crew_id and user_id = auth.uid();
    return;
  end if;
  if p_tier_until is null then
    -- 날짜가 없으면 "영원히 쉬지 않음"이 되어 버려서 반드시 받아야 함.
    raise exception 'tier_until_required';
  end if;
  if p_tier_until > public.kst_today() + 56 then
    raise exception 'tier_until_too_far';
  end if;

  v_was_resting := public.crew_tier_is_resting(v_old.tier_until);

  if v_old.tier_name is null or v_was_resting then
    -- 티어가 처음 생겼거나, 쉬다가 돌아온 경우 → 기준 = 새 티어(승급 아님)
    v_new_baseline := p_tier_name;
  elsif v_old.tier_month is distinct from v_now_month then
    -- 달이 바뀌었고(쉬지 않아서) 지난 티어가 아직 끝나지 않았던 경우 → 기준 = 지난 티어
    v_new_baseline := v_old.tier_name;
  else
    -- 같은 달 안 → 기준을 그대로 둠(이번 달 두 번째 이상 승급도 월초 기준으로 비교됨)
    v_new_baseline := v_old.tier_baseline;
  end if;

  update public.crew_members
    set tier_name = p_tier_name,
        tier_until = p_tier_until,
        tier_month = v_now_month,
        tier_baseline = v_new_baseline
    where crew_id = p_crew_id and user_id = auth.uid();
end;
$$;
revoke all on function public.crew_set_tier(uuid, text, date) from public, anon, authenticated;
grant execute on function public.crew_set_tier(uuid, text, date) to authenticated;

create or replace function public.crew_kick(p_crew_id uuid, p_member_id uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_leader uuid;
  v_target_user uuid;
  v_token uuid := gen_random_uuid();
begin
  if auth.uid() is null then
    raise exception 'auth_required';
  end if;
  perform 1 from public.crews where id = p_crew_id for update;
  if not found then
    raise exception 'crew_not_found';
  end if;
  select user_id into v_leader from public.crew_members_ordered(p_crew_id) limit 1;
  if v_leader is distinct from auth.uid() then
    raise exception 'leader_only';
  end if;

  select user_id into v_target_user from public.crew_members
    where crew_id = p_crew_id and id = p_member_id;
  if not found then
    raise exception 'not_a_member';
  end if;
  if v_target_user = auth.uid() then
    raise exception 'cannot_kick_self';
  end if;

  delete from public.crew_members where crew_id = p_crew_id and id = p_member_id;
  update public.crews set invite_token = v_token where id = p_crew_id;
  return v_token;
end;
$$;
revoke all on function public.crew_kick(uuid, uuid) from public, anon, authenticated;
grant execute on function public.crew_kick(uuid, uuid) to authenticated;

create or replace function public.crew_leave(p_crew_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'auth_required';
  end if;
  perform 1 from public.crews where id = p_crew_id for update;
  if not found then
    raise exception 'crew_not_found';
  end if;
  delete from public.crew_members where crew_id = p_crew_id and user_id = auth.uid();
  if not found then
    raise exception 'not_a_member';
  end if;
  -- 크루가 0명이 됐는지, 됐으면 지우는지는 crew_members_after_delete 트리거가 처리.
end;
$$;
revoke all on function public.crew_leave(uuid) from public, anon, authenticated;
grant execute on function public.crew_leave(uuid) to authenticated;

create or replace function public.crew_delete(p_crew_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_leader uuid;
begin
  if auth.uid() is null then
    raise exception 'auth_required';
  end if;
  perform 1 from public.crews where id = p_crew_id for update;
  if not found then
    raise exception 'crew_not_found';
  end if;
  select user_id into v_leader from public.crew_members_ordered(p_crew_id) limit 1;
  if v_leader is distinct from auth.uid() then
    raise exception 'leader_only';
  end if;
  delete from public.crews where id = p_crew_id; -- cascade로 crew_members도 지워짐
end;
$$;
revoke all on function public.crew_delete(uuid) from public, anon, authenticated;
grant execute on function public.crew_delete(uuid) to authenticated;

-- ============================================================
-- 7. 화면이 필요로 하는 걸 한 번에 — crews/crew_members를 직접 읽을 길이 없으니
--    이 함수 하나가 유일한 읽기 경로입니다. user_id/email/joined_at/tier_until은
--    어디에도 내려주지 않습니다.
-- ============================================================

create or replace function public.crew_get() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_crew_id uuid;
  v_result jsonb;
begin
  if auth.uid() is null then
    raise exception 'auth_required';
  end if;

  select crew_id into v_crew_id from public.crew_members where user_id = auth.uid();
  if v_crew_id is null then
    return null;
  end if;

  select jsonb_build_object(
    'id', c.id,
    'name', c.name,
    'invite_token', c.invite_token,
    'next_leader_member_id', (select id from public.crew_members_ordered(c.id) offset 1 limit 1),
    'members', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', m.id,
        'nickname', p.nickname,
        'tier_name', m.tier_name,
        'resting', public.crew_tier_is_resting(m.tier_until),
        'promoted_from', case
          when m.tier_month = public.kst_month()
            and not public.crew_tier_is_resting(m.tier_until)
            and m.tier_name is not null and m.tier_baseline is not null
            and public.crew_tier_rank(m.tier_name) > public.crew_tier_rank(m.tier_baseline)
          then m.tier_baseline
          else null
        end,
        'is_me', m.user_id = auth.uid(),
        'is_leader', m.id = (select id from public.crew_members_ordered(c.id) limit 1)
      ) order by m.joined_at, m.id), '[]'::jsonb)
      from public.crew_members m
      join public.profiles p on p.id = m.user_id
      where m.crew_id = c.id
    )
  ) into v_result
  from public.crews c
  where c.id = v_crew_id;

  return v_result;
end;
$$;
revoke all on function public.crew_get() from public, anon, authenticated;
grant execute on function public.crew_get() to authenticated;

-- ============================================================
-- 8. 코스 랭킹에는 익명 사용자가 못 올리게 막음 — 크루는 익명 사용자도 되지만(1절),
--    랭킹은 "신원이 있는" 사용자만. RESTRICTIVE 정책은 기존 PERMISSIVE 정책
--    (records_insert/records_update)과 AND로 묶여서 추가 제약으로만 작동 — 메일 로그인
--    사용자의 기존 동작은 전혀 바뀌지 않음.
-- ============================================================

create policy records_block_anonymous_insert on public.records
  as restrictive
  for insert
  with check (not coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false));

create policy records_block_anonymous_update on public.records
  as restrictive
  for update
  using (not coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false))
  with check (not coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false));

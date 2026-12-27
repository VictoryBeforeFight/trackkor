-- 크루 기능 — 스키마 + RLS + 서버 함수
--
-- 적용 범위: 이 파일은 아직 운영 Supabase(rjotjnmdlhsiqrvkzgkr)에 적용되지 않았습니다.
-- supabase/tests/README.md의 절차로 로컬 Postgres에서만 검증하세요.
-- 적용 전 체크리스트는 supabase/docs/crew-server.md를 먼저 읽으세요.
--
-- 설계 원칙
-- 1) 클라이언트는 crews/crew_members 테이블에 직접 쓰지 않습니다. 모든 변경은
--    이 파일의 security definer 함수(crew_*)를 통해서만 일어납니다.
-- 2) "크루장"은 별도 컬럼이 아니라 "그 크루에서 가장 먼저 들어온(= joined_at이 가장
--    이른) 멤버"로 매번 계산합니다. 저장된 리더십 상태가 없으므로 "넘겨주는" 단계
--    자체가 없고, 따라서 그 단계가 일부만 실행되고 멈추는 종류의 버그가 생길 수 없습니다.
-- 3) 크루가 0명이 되면 자동으로 삭제되는 불변식은 트리거(crew_members_after_delete)
--    하나로 통일합니다 — 크루원이 직접 나가거나, 크루장이 내보내거나, 계정 삭제로
--    cascade가 걸리거나, 어떤 경로로 멤버 행이 없어지든 항상 같은 트리거가 수습합니다.
-- 4) 모든 변경 함수는 "크루 행에 for update 잠금"을 가장 먼저 겁니다. 같은 크루를
--    겨냥한 동시 요청(예: 동시 참여, 동시 나가기)을 한 번에 하나씩 순서대로 처리되게
--    강제해서, 숫자 상한(50명)이나 "크루장 없음" 같은 불변식이 겹친 순서에 따라
--    깨지는 것을 막습니다.
-- 5) user_id(진짜 로그인 식별자)는 어떤 SELECT 결과에도 나가지 않습니다. 크루원끼리
--    서로를 가리킬 때는 crew_members.id(크루 가입 건마다 생기는 별도 uuid)만 씁니다.

-- ============================================================
-- 1. 테이블
-- ============================================================

create table public.crews (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_token uuid not null default gen_random_uuid(),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint crews_name_len check (char_length(name) >= 2 and char_length(name) <= 16),
  constraint crews_name_trimmed check (name = btrim(name))
);
create unique index crews_invite_token_key on public.crews(invite_token);

comment on table public.crews is '크루. invite_token은 uuid(122비트 무작위) — 추측·목록훑기로 못 찾음. 이름/인원 미리보기는 crew_preview()로만 노출.';
comment on column public.crews.created_by is '만든 사람 기록용(감사 목적). "지금 크루장"이 아님 — 크루장은 crew_members.joined_at로 매번 계산. on delete set null이라 만든 사람이 나중에 계정을 지워도(profiles가 cascade로 없어져도) 이 컬럼만 null이 될 뿐 크루 자체는 영향받지 않음 — not null로 뒀다가 계정 삭제 시 "crews_created_by_fkey" 제약 위반으로 삭제 자체가 막히는 버그가 있었음(로컬 테스트로 확인).';

create table public.crew_members (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  joined_at timestamptz not null default now(),
  tier_name text,
  tier_resting boolean not null default false,
  constraint crew_members_tier_name_check check (
    tier_name is null or tier_name = any (array[
      '브론즈 3','브론즈 2','브론즈 1',
      '실버 3','실버 2','실버 1',
      '골드 3','골드 2','골드 1',
      '플래티넘 3','플래티넘 2','플래티넘 1',
      '다이아 3','다이아 2','다이아 1',
      '마스터 3','마스터 2','마스터 1',
      '챌린저'
    ])
  )
);
-- 한 사람은 크루 하나(전역) — 크루별이 아니라 user_id 자체에 유니크.
create unique index crew_members_user_id_key on public.crew_members(user_id);
create index crew_members_crew_id_idx on public.crew_members(crew_id);

comment on column public.crew_members.id is '크루 안에서만 쓰는 식별자. 크루원끼리 서로를 가리킬 때(내보내기 대상 지정 등) 이 id만 쓰고 user_id는 절대 내려주지 않음.';
comment on column public.crew_members.tier_name is 'src/lib/tier.ts의 GRADES 이름과 반드시 일치해야 함(체크 제약). 각자 폰에서 계산한 값을 본인이 직접 보고하는 값이라 — 값 자체를 속이는 것은 서버가 막을 수 없음(한계는 crew-server.md 참고).';

alter table public.crews enable row level security;
alter table public.crew_members enable row level security;

-- ============================================================
-- 2. RLS — 읽기는 "그 크루의 멤버인 사람"만. 쓰기 정책은 두지 않음(함수로만 변경).
-- ============================================================

-- crew_members_read_fellow를 crew_members 테이블 자신을 되묻는 서브쿼리로 바로 쓰면
-- ("이 크루의 멤버 목록에서 나를 찾는다" 정책이 그 "멤버 목록"을 다시 같은 정책으로 읽으려 들어
-- 무한 재귀(infinite recursion detected in policy)가 납니다. security definer 함수로 감싸면
-- 그 함수 안에서의 조회는 테이블 소유자 권한으로 실행되어 RLS를 다시 타지 않습니다 — Supabase가
-- 공식적으로 권하는 "자기 참조 정책" 우회법입니다.
create or replace function public.is_crew_member(p_crew_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.crew_members m
    where m.crew_id = p_crew_id and m.user_id = auth.uid()
  );
$$;

create policy crews_read_members on public.crews
  for select
  using (public.is_crew_member(crews.id));

create policy crew_members_read_fellow on public.crew_members
  for select
  using (public.is_crew_member(crew_members.crew_id));

grant execute on function public.is_crew_member(uuid) to authenticated;

-- 클라이언트에는 SELECT만 주고, INSERT/UPDATE/DELETE는 테이블 권한 자체를 주지 않습니다.
-- (모든 변경은 아래 security definer 함수를 통해서만 가능 — 함수는 테이블 소유자 권한으로 실행되어
--  이 권한 제한과 무관하게 동작합니다.)
--
-- 반드시 컬럼을 하나씩 지정해서 grant해야 합니다. "grant select on 테이블 to ..." 처럼 테이블
-- 전체를 먼저 주고 나중에 컬럼 단위로 좁히는 건 안 됩니다 — Postgres의 GRANT는 더해지기만 하고
-- 줄어들지 않아서, 테이블 전체 권한을 준 다음에 컬럼 단위 grant를 추가해도 전체 권한이 그대로
-- 남아 사실상 아무것도 막지 못합니다(실제로 이 실수로 user_id가 그대로 새어 나가는 걸
-- supabase/tests/01_permission_tests.sql로 잡았습니다).
revoke all on public.crews from authenticated, anon;
revoke all on public.crew_members from authenticated, anon;

-- crews.created_by는 "만든 사람" 기록용 user_id라 크루원에게도 보여주지 않습니다(검수 기준 3:
-- user-id는 어떤 응답에도 넣지 않음). name/invite_token/created_at만 노출합니다.
grant select (id, name, invite_token, created_at) on public.crews to authenticated;

-- user_id 컬럼은 애초에 grant하지 않습니다 — crew_members를 select해도 user_id는 못 읽습니다.
-- (크루원 서로에게 user_id를 노출하지 않기 위함. 함수 내부에서는 security definer라 그대로 접근 가능.)
grant select (id, crew_id, joined_at, tier_name, tier_resting) on public.crew_members to authenticated;

-- ============================================================
-- 3. 크루 전체에서 0명이 되면 삭제 — 트리거로 통일(leave/kick/계정삭제 모두 동일 경로)
-- ============================================================

create or replace function public.crew_members_cleanup()
returns trigger
language plpgsql
security definer
set search_path = public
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

create trigger crew_members_after_delete
  after delete on public.crew_members
  for each row
  execute function public.crew_members_cleanup();

comment on function public.crew_members_cleanup() is
  '멤버 행이 없어지는 모든 경로(크루 나가기, 내보내기, auth.users 삭제로 인한 cascade)에서 공통으로 실행됨. 크루 행을 for update로 잠가 동시 삭제 경쟁을 막음.';

-- ============================================================
-- 4. 참여 전 미리보기 — 이름 + 인원수만. 로그인 전에도 호출 가능(anon 허용).
-- ============================================================

create or replace function public.crew_preview(p_invite_token uuid)
returns table(name text, member_count bigint)
language sql
security definer
set search_path = public
stable
as $$
  select c.name, count(m.id)
  from public.crews c
  left join public.crew_members m on m.crew_id = c.id
  where c.invite_token = p_invite_token
  group by c.name;
$$;

grant execute on function public.crew_preview(uuid) to anon, authenticated;

-- ============================================================
-- 5. 변경 함수 — 전부 security definer, search_path 고정, 호출자 자신 확인은 auth.uid()로.
-- ============================================================

create or replace function public.crew_create(p_name text)
returns public.crews
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := btrim(p_name);
  v_crew public.crews;
begin
  if auth.uid() is null then
    raise exception 'auth_required';
  end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'anonymous_not_allowed';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 16 then
    raise exception 'crew_name_length';
  end if;
  if exists (select 1 from public.crew_members where user_id = auth.uid()) then
    raise exception 'already_in_crew';
  end if;

  insert into public.crews (name, created_by) values (v_name, auth.uid())
  returning * into v_crew;
  begin
    insert into public.crew_members (crew_id, user_id) values (v_crew.id, auth.uid());
  exception when unique_violation then
    -- 거의 동시에 다른 크루에 참여한 경우 — 방금 만든 크루는 치움
    delete from public.crews where id = v_crew.id;
    raise exception 'already_in_crew';
  end;
  return v_crew;
end;
$$;

create or replace function public.crew_rename(p_crew_id uuid, p_name text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := btrim(p_name);
  v_leader uuid;
begin
  if auth.uid() is null then
    raise exception 'auth_required';
  end if;
  if char_length(v_name) < 2 or char_length(v_name) > 16 then
    raise exception 'crew_name_length';
  end if;
  perform 1 from public.crews where id = p_crew_id for update;
  if not found then
    raise exception 'crew_not_found';
  end if;
  select user_id into v_leader from public.crew_members
    where crew_id = p_crew_id order by joined_at asc limit 1;
  if v_leader is distinct from auth.uid() then
    raise exception 'leader_only';
  end if;
  update public.crews set name = v_name where id = p_crew_id;
end;
$$;

create or replace function public.crew_regenerate_invite(p_crew_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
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
  select user_id into v_leader from public.crew_members
    where crew_id = p_crew_id order by joined_at asc limit 1;
  if v_leader is distinct from auth.uid() then
    raise exception 'leader_only';
  end if;
  update public.crews set invite_token = v_token where id = p_crew_id;
  return v_token;
end;
$$;

create or replace function public.crew_join(p_invite_token uuid, p_nickname text)
returns public.crews
language plpgsql
security definer
set search_path = public
as $$
declare
  v_crew public.crews;
  v_nick text := btrim(p_nickname);
  v_count int;
begin
  if auth.uid() is null then
    raise exception 'auth_required';
  end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'anonymous_not_allowed';
  end if;
  if exists (select 1 from public.crew_members where user_id = auth.uid()) then
    raise exception 'already_in_crew';
  end if;

  select * into v_crew from public.crews where invite_token = p_invite_token for update;
  if not found then
    raise exception 'invite_invalid';
  end if;

  select count(*) into v_count from public.crew_members where crew_id = v_crew.id;
  if v_count >= 50 then
    raise exception 'crew_full';
  end if;

  -- 이미 프로필(닉네임)이 있으면 그대로 두고, 없을 때만 새로 만듭니다.
  -- (초대 화면은 기존 닉네임을 미리 채워서 보여주고, 보통 그 값 그대로 다시 보냅니다.)
  insert into public.profiles (id, nickname) values (auth.uid(), v_nick)
  on conflict (id) do nothing;

  begin
    insert into public.crew_members (crew_id, user_id) values (v_crew.id, auth.uid());
  exception when unique_violation then
    raise exception 'already_in_crew';
  end;
  return v_crew;
end;
$$;

create or replace function public.crew_set_tier(p_crew_id uuid, p_tier_name text, p_resting boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'auth_required';
  end if;
  update public.crew_members
    set tier_name = p_tier_name, tier_resting = p_resting
    where crew_id = p_crew_id and user_id = auth.uid();
  if not found then
    raise exception 'not_a_member';
  end if;
end;
$$;

comment on function public.crew_set_tier(uuid, text, boolean) is
  '본인 행만 바꿀 수 있음(where ... and user_id = auth.uid()). tier_name은 체크 제약으로 정해진 19개 이름만 받지만, 그 값 자체가 진짜인지는 검증할 수 없음 — 클라이언트가 자기 폰에서 계산해 보고하는 값이기 때문(한계는 crew-server.md 참고).';

create or replace function public.crew_kick(p_crew_id uuid, p_member_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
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
  select user_id into v_leader from public.crew_members
    where crew_id = p_crew_id order by joined_at asc limit 1;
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

create or replace function public.crew_leave(p_crew_id uuid)
returns void
language plpgsql
security definer
set search_path = public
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

create or replace function public.crew_delete(p_crew_id uuid)
returns void
language plpgsql
security definer
set search_path = public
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
  select user_id into v_leader from public.crew_members
    where crew_id = p_crew_id order by joined_at asc limit 1;
  if v_leader is distinct from auth.uid() then
    raise exception 'leader_only';
  end if;
  delete from public.crews where id = p_crew_id; -- cascade로 crew_members도 지워짐
end;
$$;

grant execute on function public.crew_create(text) to authenticated;
grant execute on function public.crew_rename(uuid, text) to authenticated;
grant execute on function public.crew_regenerate_invite(uuid) to authenticated;
grant execute on function public.crew_join(uuid, text) to authenticated;
grant execute on function public.crew_set_tier(uuid, text, boolean) to authenticated;
grant execute on function public.crew_kick(uuid, uuid) to authenticated;
grant execute on function public.crew_leave(uuid) to authenticated;
grant execute on function public.crew_delete(uuid) to authenticated;

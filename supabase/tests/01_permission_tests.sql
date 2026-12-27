-- 크루 권한 테스트 — 검수 기준 1~7, 11, 13 (동시성 8~10, 12는 02_concurrency_tests.sh)
-- 로컬 테스트 DB(crewtest)에서만 실행하세요. 00_stub_supabase.sql + 마이그레이션을 먼저 적용해야 합니다.
-- 가짜 이메일(example.invalid)만 쓰고, 실제 사람 정보는 전혀 들어있지 않습니다.
-- 일부 단계는 "일부러" 에러를 내서 막히는지 확인하는 것이라 ON_ERROR_STOP을 켜지 않습니다.
-- 대신 각 \echo 라벨 옆에 어떤 결과가 나와야 정상인지 적어 뒀으니, 실행 후 전체 출력을
-- 처음부터 끝까지 눈으로 맞춰 보세요(라벨에 "일부러"라고 안 적힌 줄의 ERROR만 진짜 문제입니다).
\pset format aligned

-- 세 사람: A가 크루를 만들고, B가 초대로 들어오고, C는 아무 크루에도 없음.
select test_make_user('a@example.invalid', '러너A') as a_id \gset
select test_make_user('b@example.invalid', '러너B') as b_id \gset
select test_make_user('c@example.invalid', '러너C') as c_id \gset

set role authenticated;
select test_act_as(:'a_id'::uuid);
-- 주의: (crew_create(...)).* 처럼 필드 선택으로 풀면 출력 컬럼 수만큼 함수가 다시 호출되는
-- PostgreSQL의 알려진 함정이 있습니다(부수효과가 있는 함수라 crew_members에 두 번 꽂히려다
-- already_in_crew로 막힘). FROM 절에 함수를 두면 정확히 한 번만 평가됩니다.
select * from crew_create('테스트크루') \gset crew_
\echo '--- [기준 5/7] crew_create 후 A가 리더(유일한 멤버)인지'
select count(*) as members from crew_members where crew_id = :'crew_id'::uuid;

select test_act_as(:'b_id'::uuid);
select invite_token from crews where id = :'crew_id'::uuid; -- RLS가 막아 0행이어야 정상(B는 아직 비멤버)

\echo '--- [기준 2] 초대 코드는 uuid(122비트) — crew_preview로 이름+인원만 노출'
reset role;
select invite_token as token from crews where id = :'crew_id'::uuid \gset
set role authenticated;
select test_act_as(:'b_id'::uuid);
select * from crew_preview(:'token'::uuid); -- 이름 + 인원만 — user_id/점수 없음

select * from crew_join(:'token'::uuid, '러너B');

\echo '--- [기준 1] 비멤버 C는 crews/crew_members를 못 읽음(RLS) — 0행이어야 정상'
select test_act_as(:'c_id'::uuid);
select count(*) as crews_visible_to_c from crews where id = :'crew_id'::uuid;
select count(*) as members_visible_to_c from crew_members where crew_id = :'crew_id'::uuid;

\echo '--- [기준 1] 비로그인(anon)도 crews/crew_members를 못 읽음'
set role anon;
select test_act_as_anon();
select count(*) as crews_visible_to_anon from crews where id = :'crew_id'::uuid;
select count(*) as members_visible_to_anon from crew_members where crew_id = :'crew_id'::uuid;

\echo '--- [기준 3] 크루원 B가 보는 crew_members 컬럼 — user_id는 애초에 select 권한이 없어 에러가 나야 정상'
set role authenticated;
select test_act_as(:'b_id'::uuid);
select id, crew_id, joined_at, tier_name, tier_resting from crew_members where crew_id = :'crew_id'::uuid order by joined_at;
\echo '(아래 두 줄은 일부러 내는 에러입니다 — user_id/created_by 컬럼 select 권한이 없다는 걸 확인하는 것)'
select user_id from crew_members where crew_id = :'crew_id'::uuid limit 1;
select created_by from crews where id = :'crew_id'::uuid limit 1;

\echo '--- [기준 6/5] 크루원(B, 리더 아님)이 이름 바꾸기 시도 — leader_only로 막혀야 정상'
select crew_rename(:'crew_id'::uuid, '바뀐이름');

\echo '--- [기준 6] 본인 티어는 본인만 — B가 자기 티어 설정'
select crew_set_tier(:'crew_id'::uuid, '골드 2', false);
-- 확인은 user_id로 필터링해야 하는데 그 컬럼 자체에 select 권한이 없어 superuser로 잠깐 내려가 봅니다.
reset role;
select id, tier_name, tier_resting from crew_members where crew_id = :'crew_id'::uuid and user_id = :'b_id'::uuid;
set role authenticated;
select test_act_as(:'b_id'::uuid);

\echo '--- [기준 6] 정해지지 않은 티어 이름은 거부되어야 정상'
select crew_set_tier(:'crew_id'::uuid, '다이아몬드999', false);

\echo '--- [기준 6] 테이블에 직접 UPDATE 시도 — authenticated에게 UPDATE grant가 없어 에러여야 정상'
update crew_members set tier_name = '챌린저' where crew_id = :'crew_id'::uuid and user_id = :'b_id'::uuid;

\echo '--- [기준 5] 리더 A가 이름 바꾸기 — 성공해야 정상'
select test_act_as(:'a_id'::uuid);
select crew_rename(:'crew_id'::uuid, '바뀐이름');
select name from crews where id = :'crew_id'::uuid;

\echo '--- [기준 5/11] 리더 A가 B를 내보냄 — 초대코드도 같이 바뀌어야 정상'
-- 실제 클라이언트라면 B의 user_id를 몰라도 로스터 목록에서 crew_members.id(크루 전용 식별자)로
-- 이미 B를 가리킬 수 있습니다. 여기서는 그 id를 확인하려고 잠깐 superuser로 내려갑니다.
reset role;
select id as b_member_id from crew_members where crew_id = :'crew_id'::uuid and user_id = :'b_id'::uuid \gset
set role authenticated;
select test_act_as(:'a_id'::uuid);
select crew_kick(:'crew_id'::uuid, :'b_member_id'::uuid);
reset role;
select invite_token as new_token from crews where id = :'crew_id'::uuid \gset
set role authenticated;

\echo '--- [기준 4] 방금 내보내진 B는 더 이상 못 읽음(바로)'
select test_act_as(:'b_id'::uuid);
select count(*) as crews_visible_to_kicked_b from crews where id = :'crew_id'::uuid;

\echo '--- [기준 11] 옛 코드(:token)로는 참여도 미리보기도 안 되어야 정상(결과 없음)'
select * from crew_preview(:'token'::uuid);
select crew_join(:'token'::uuid, '러너B-재시도');

\echo '--- [기준 11] 새 코드(:new_token)로는 미리보기가 다시 됨'
select * from crew_preview(:'new_token'::uuid);

\echo '--- [기준 13] 닉네임 유니크 — 기존 profiles.nickname 제약과 동일(2~12자, 전역 유일)'
-- B는 이미 profiles 행이 있어서(on conflict do nothing) 여기선 닉네임 인자가 무시됩니다 —
-- 진짜 중복 검사는 "아직 profiles가 없는 사람"이 처음 참여할 때만 실제로 탑니다.
select crew_join(:'new_token'::uuid, '러너A'); -- A의 닉네임과 중복 시도(B는 이미 프로필 있어 무시됨, 정상)

reset role;
insert into auth.users (id, email) values (gen_random_uuid(), 'd@example.invalid') returning id as d_id \gset
set role authenticated;
select test_act_as(:'d_id'::uuid);
\echo '(아래 한 줄은 일부러 내는 에러입니다 — profiles가 아직 없는 새 사용자가 기존 닉네임으로 처음 참여를 시도하는 진짜 중복 검사)'
select crew_join(:'new_token'::uuid, '러너A');

\echo '--- 정리: A가 혼자 남은 크루에서 나가면 크루 자체가 삭제되어야 정상'
select test_act_as(:'a_id'::uuid);
select crew_leave(:'crew_id'::uuid);
reset role;
select count(*) as crew_row_left from crews where id = :'crew_id'::uuid;

\echo '=== 끝 — 위에서 "일부러 내는 에러"라고 적지 않은 ERROR가 있으면 잘못된 것입니다 ==='

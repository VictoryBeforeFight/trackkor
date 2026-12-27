-- 크루 권한 테스트 (v2) — 동료 검수 9건 + 설정값 반영한 전면 재작성.
-- 이제 "눈으로 맞춰보기"가 아니라, 기대와 다르면 즉시 에러로 멈춥니다.
-- 반드시 `psql ... -v ON_ERROR_STOP=1`로 실행하세요 — README 참고.
-- test_expect_error/test_expect_ok/test_expect_value(00_stub_supabase.sql)가 기대와 다르면
-- 예외를 던지고, ON_ERROR_STOP과 함께 psql이 비정상 종료(exit != 0)합니다.
\pset format aligned
\set ON_ERROR_STOP on

-- ============================================================
-- 사람들: A(메일, 크루장이 될 예정) B(메일) C(메일, 무소속) X·Y(익명) E(메일, 랭킹용)
-- ============================================================
select test_make_user('a@example.invalid', '러너A') as a_id \gset
select test_make_user('b@example.invalid', '러너B') as b_id \gset
select test_make_user('c@example.invalid', '러너C') as c_id \gset
select test_make_user('e@example.invalid', '러너E') as e_id \gset
select test_make_authuser('x@example.invalid', true) as x_id \gset
select test_make_authuser('y@example.invalid', true) as y_id \gset

-- ============================================================
-- 1. 익명 사용자도 크루를 만들고 참여할 수 있어야 함(검수 1) — 닉네임 없는 상태에서 시작.
-- ============================================================
set role authenticated;
select test_act_as(:'x_id'::uuid, true);
select * from crew_create('익명크루', '익명러너X') \gset crew_
\echo '--- [검수1] 익명 사용자가 크루 생성 성공 ---'
reset role;
select test_expect_value('익명 생성 후 멤버수', '1',
  (select count(*)::text from crew_members where crew_id = :'crew_id'::uuid));
select invite_token as x_token from crews where id = :'crew_id'::uuid \gset
set role authenticated;
select test_act_as(:'y_id'::uuid, true);
select test_expect_ok('익명 사용자가 초대로 참여',
  format('select crew_join(%L::uuid, %L)', :'x_token', '익명러너Y'));

-- ============================================================
-- 2. 코스 랭킹은 익명 사용자가 못 올림(검수 2) — 메일 사용자는 그대로 됨.
-- ============================================================
\echo '--- [검수2] 익명 사용자의 랭킹 기록 insert는 막혀야 함 ---'
-- 지금 활성 세션은 Y(익명, 방금 크루에 참여함). 본인 user_id로 insert해야 permissive
-- 정책(auth.uid() = user_id)은 통과하고 restrictive 정책(익명 차단)만 걸리는지 정확히 확인됨.
select test_expect_error('익명 랭킹 insert 차단',
  'new row violates row-level security policy "records_block_anonymous_insert" for table "records"',
  format('insert into records (user_id) values (%L::uuid)', :'y_id'));

select test_act_as(:'e_id'::uuid, false);
select test_expect_ok('메일 사용자 랭킹 insert는 그대로 됨',
  format('insert into records (user_id) values (%L::uuid)', :'e_id'));

reset role;
select id as e_record_id from records where user_id = :'e_id'::uuid \gset
set role authenticated;
select test_act_as(:'e_id'::uuid, false);
select test_expect_ok('메일 사용자 랭킹 update도 그대로 됨',
  format('update records set distance_m = 10000 where id = %L::uuid', :'e_record_id'));

-- ============================================================
-- 3. 메인 시나리오: A가 만들고 B가 참여(둘 다 메일) — 아래 권한/크루 로직 테스트의 기반.
-- ============================================================
select test_act_as(:'a_id'::uuid, false);
select * from crew_create('테스트크루', '러너A') \gset crew_

reset role;
select invite_token as token from crews where id = :'crew_id'::uuid \gset
set role authenticated;

\echo '--- [검수4] crews/crew_members는 authenticated에게 직접 select 권한이 전혀 없어야 함 ---'
select test_act_as(:'b_id'::uuid, false);
select test_expect_error('crews 직접 select 차단', 'permission denied for table crews',
  format('select * from crews where id = %L::uuid', :'crew_id'));
select test_expect_error('crew_members 직접 select 차단', 'permission denied for table crew_members',
  format('select * from crew_members where crew_id = %L::uuid', :'crew_id'));

\echo '--- [검수4] crew_preview는 이름+인원만 ---'
select test_expect_ok('비멤버도 crew_preview 호출 가능',
  format('select * from crew_preview(%L::uuid)', :'token'));

select * from crew_join(:'token'::uuid, '러너B');

-- ============================================================
-- 4. anon 역할은 crew_preview만 가능하고 나머지는 전부 거부되어야 함(검수 8).
-- ============================================================
\echo '--- [검수8] anon 역할 — crew_preview만 되고 나머지 전부 permission denied ---'
set role anon;
select test_expect_ok('anon도 crew_preview 호출 가능',
  format('select * from crew_preview(%L::uuid)', :'token'));
select test_expect_error('anon의 crew_create 거부', 'permission denied for function crew_create',
  $sql$ select crew_create('x','x') $sql$);
select test_expect_error('anon의 crew_join 거부', 'permission denied for function crew_join',
  format('select crew_join(%L::uuid, %L)', :'token', 'x'));
select test_expect_error('anon의 crew_get 거부', 'permission denied for function crew_get',
  $sql$ select crew_get() $sql$);
select test_expect_error('anon의 crew_rename 거부', 'permission denied for function crew_rename',
  format('select crew_rename(%L::uuid, %L)', :'crew_id', 'x'));
select test_expect_error('anon의 crew_regenerate_invite 거부', 'permission denied for function crew_regenerate_invite',
  format('select crew_regenerate_invite(%L::uuid)', :'crew_id'));
select test_expect_error('anon의 crew_set_tier 거부', 'permission denied for function crew_set_tier',
  format('select crew_set_tier(%L::uuid, %L, null)', :'crew_id', '브론즈 3'));
select test_expect_error('anon의 crew_kick 거부', 'permission denied for function crew_kick',
  format('select crew_kick(%L::uuid, gen_random_uuid())', :'crew_id'));
select test_expect_error('anon의 crew_leave 거부', 'permission denied for function crew_leave',
  format('select crew_leave(%L::uuid)', :'crew_id'));
select test_expect_error('anon의 crew_delete 거부', 'permission denied for function crew_delete',
  format('select crew_delete(%L::uuid)', :'crew_id'));

-- ============================================================
-- 5. crew_get()이 필요한 걸 다 주고, 금지된 필드(user_id/email/joined_at/tier_until)는
--    어디에도 없어야 함(검수 4/9의 핵심 확인).
-- ============================================================
set role authenticated;
select test_act_as(:'a_id'::uuid, false);
select crew_get() as a_crew \gset
\echo '--- [검수4/9] crew_get() 응답에 금지된 필드가 없어야 함 ---'
select test_expect_value('crew_get에서 A가 리더', 'true',
  (select (m->>'is_leader') from jsonb_array_elements(:'a_crew'::jsonb->'members') m where (m->>'is_me')::boolean));
-- 금지어 검색 대신 키 목록 자체를 정확히 비교 — email처럼 새로 추가될 수 있는 필드까지
-- 전부 잡아냄(문자열 훑기는 "이 네 단어만 없으면 됨"이라 그 외 필드가 섞여도 못 잡음).
select test_expect_value('crew_get 최상위 키가 이 5개뿐', 'id,invite_token,members,name,next_leader_member_id',
  (select string_agg(k, ',' order by k) from jsonb_object_keys(:'a_crew'::jsonb) k));
select test_expect_value('crew_get 멤버 키가 이 7개뿐(email 포함 그 외 전혀 없음)',
  'id,is_leader,is_me,nickname,promoted_from,resting,tier_name',
  (select string_agg(k, ',' order by k) from jsonb_object_keys(:'a_crew'::jsonb->'members'->0) k));
reset role;
select id::text as b_member_id_expect from crew_members where crew_id = :'crew_id'::uuid and user_id = :'b_id'::uuid \gset
set role authenticated;
select test_act_as(:'a_id'::uuid, false);
select test_expect_value('crew_get의 next_leader_member_id = B', :'b_member_id_expect',
  (:'a_crew'::jsonb->>'next_leader_member_id'));

-- ============================================================
-- 6. 리더가 아닌 사람의 변경 시도는 전부 leader_only로 막혀야 함.
-- ============================================================
select test_act_as(:'b_id'::uuid, false);
\echo '--- [검수5/6] 리더 아닌 B의 시도들 — 전부 leader_only ---'
select test_expect_error('비리더 rename 거부', 'leader_only',
  format('select crew_rename(%L::uuid, %L)', :'crew_id', '바뀐이름'));
select test_expect_error('비리더 regenerate_invite 거부', 'leader_only',
  format('select crew_regenerate_invite(%L::uuid)', :'crew_id'));
select test_expect_error('비리더 delete 거부', 'leader_only',
  format('select crew_delete(%L::uuid)', :'crew_id'));
reset role;
select id as b_member_id from crew_members where crew_id = :'crew_id'::uuid and user_id = :'b_id'::uuid \gset
set role authenticated;
select test_act_as(:'b_id'::uuid, false);
select test_expect_error('비리더 kick 거부', 'leader_only',
  format('select crew_kick(%L::uuid, %L::uuid)', :'crew_id', :'b_member_id'));

-- ============================================================
-- 7. 본인 티어는 본인만 — 날짜 필수(없으면 tier_until_required), null로 비우기 가능,
--    잘못된 티어 이름 거부, 직접 UPDATE 거부, 56일 경계, 쉬는 중 경계(어제/오늘/내일).
-- ============================================================
\echo '--- [검수6] 본인 티어 설정/검증 ---'
reset role;
select (now() at time zone 'Asia/Seoul')::date as kst_today \gset
set role authenticated;
select test_act_as(:'b_id'::uuid, false);
select test_expect_error('티어 이름만 있고 날짜 없으면 거부', 'tier_until_required',
  format('select crew_set_tier(%L::uuid, %L, null)', :'crew_id', '골드 2'));
select test_expect_ok('B가 본인 티어 설정(미래 날짜)',
  format('select crew_set_tier(%L::uuid, %L, %L::date)', :'crew_id', '골드 2', (:'kst_today'::date + 10)::text));
select test_expect_error('존재하지 않는 티어 이름 거부',
  'new row for relation "crew_members" violates check constraint "crew_members_tier_name_check"',
  format('select crew_set_tier(%L::uuid, %L, %L::date)', :'crew_id', '다이아몬드999', (:'kst_today'::date + 10)::text));
select test_expect_error('직접 UPDATE는 애초에 권한 없음', 'permission denied for table crew_members',
  format('update crew_members set tier_name = %L where crew_id = %L::uuid', '챌린저', :'crew_id'));

select test_expect_ok('오늘+56일은 허용',
  format('select crew_set_tier(%L::uuid, %L, %L::date)', :'crew_id', '골드 2', (:'kst_today'::date + 56)::text));
select test_expect_error('오늘+57일은 거부', 'tier_until_too_far',
  format('select crew_set_tier(%L::uuid, %L, %L::date)', :'crew_id', '골드 2', (:'kst_today'::date + 57)::text));

\echo '--- [재검수1] 쉬는 중 경계: 어제=쉬는 중, 오늘=아님, 내일=아님 ---'
select test_expect_ok('과거 날짜(어제)도 그대로 설정 가능',
  format('select crew_set_tier(%L::uuid, %L, %L::date)', :'crew_id', '골드 2', (:'kst_today'::date - 1)::text));
select test_expect_value('tier_until=어제 → 쉬는 중', 'true',
  (select m->>'resting' from jsonb_array_elements(crew_get()->'members') m where (m->>'is_me')::boolean));
select crew_set_tier(:'crew_id'::uuid, '골드 2', :'kst_today'::date);
select test_expect_value('tier_until=오늘 → 쉬는 중 아님', 'false',
  (select m->>'resting' from jsonb_array_elements(crew_get()->'members') m where (m->>'is_me')::boolean));
select crew_set_tier(:'crew_id'::uuid, '골드 2', (:'kst_today'::date + 1));
select test_expect_value('tier_until=내일 → 쉬는 중 아님', 'false',
  (select m->>'resting' from jsonb_array_elements(crew_get()->'members') m where (m->>'is_me')::boolean));

\echo '--- [재검수2] 티어를 null로 비우기(기록 전부 삭제 시나리오) ---'
select test_expect_ok('티어를 null로 비우기',
  format('select crew_set_tier(%L::uuid, null, null)', :'crew_id'));
reset role;
select test_expect_value('비운 뒤 tier_name이 실제로 null', '',
  coalesce((select tier_name from crew_members where crew_id = :'crew_id'::uuid and user_id = :'b_id'::uuid), ''));
set role authenticated;
select test_act_as(:'b_id'::uuid, false);
select test_expect_ok('비운 뒤 다시 설정 가능',
  format('select crew_set_tier(%L::uuid, %L, %L::date)', :'crew_id', '골드 2', (:'kst_today'::date + 10)::text));

-- ============================================================
-- 8. 이번 달 승급 추적: 처음 설정(승급 아님) → 같은 달 두 번 승급(월초 기준 유지) →
--    과거 날짜로 쉬는 중이 됨(승급 아님) → 복귀(승급 아님) → 달이 바뀐 뒤 승급(기준=지난달 티어).
-- ============================================================
\echo '--- [검수6] 승급 추적 로직 ---'
select test_act_as(:'e_id'::uuid, false);
select id as promo_crew_id from crew_create('승급크루', '승급테스트') \gset
select crew_set_tier(:'promo_crew_id'::uuid, '브론즈 3', (:'kst_today'::date + 10));
select test_expect_value('첫 설정은 승급 아님', '',
  coalesce((select m->>'promoted_from' from jsonb_array_elements(crew_get()->'members') m where (m->>'is_me')::boolean), ''));

select crew_set_tier(:'promo_crew_id'::uuid, '브론즈 1', (:'kst_today'::date + 10));
select test_expect_value('같은 달 승급 → 기준은 월초 티어(브론즈3)', '브론즈 3',
  (select m->>'promoted_from' from jsonb_array_elements(crew_get()->'members') m where (m->>'is_me')::boolean));

-- 과거 날짜 = 기록이 끊겨서 쉬는 중이 된 상태를 흉내냄.
select crew_set_tier(:'promo_crew_id'::uuid, '브론즈 1', (:'kst_today'::date - 1));
select test_expect_value('쉬는 중(tier_until이 과거)', 'true',
  (select m->>'resting' from jsonb_array_elements(crew_get()->'members') m where (m->>'is_me')::boolean));
select test_expect_value('쉬는 중일 땐 승급 아님', '',
  coalesce((select m->>'promoted_from' from jsonb_array_elements(crew_get()->'members') m where (m->>'is_me')::boolean), ''));

select crew_set_tier(:'promo_crew_id'::uuid, '실버 2', (:'kst_today'::date + 10));
select test_expect_value('복귀 후 새 티어 보고는 승급 아님', '',
  coalesce((select m->>'promoted_from' from jsonb_array_elements(crew_get()->'members') m where (m->>'is_me')::boolean), ''));
select test_expect_value('복귀 후 쉬는 중 아님', 'false',
  (select m->>'resting' from jsonb_array_elements(crew_get()->'members') m where (m->>'is_me')::boolean));

reset role;
update crew_members set tier_month = '2000-01' where crew_id = :'promo_crew_id'::uuid and user_id = :'e_id'::uuid;
set role authenticated;
select test_act_as(:'e_id'::uuid, false);
select crew_set_tier(:'promo_crew_id'::uuid, '실버 1', (:'kst_today'::date + 10));
select test_expect_value('달이 바뀌면 기준=지난달 티어(실버2)', '실버 2',
  (select m->>'promoted_from' from jsonb_array_elements(crew_get()->'members') m where (m->>'is_me')::boolean));

select test_expect_ok('승급크루에서도 티어를 null로 비울 수 있음',
  format('select crew_set_tier(%L::uuid, null, null)', :'promo_crew_id'));
select test_expect_error('비운 뒤라도 날짜 없이 티어만 설정하면 거부', 'tier_until_required',
  format('select crew_set_tier(%L::uuid, %L, null)', :'promo_crew_id', '골드 1'));

-- ============================================================
-- 9. 닉네임: 처음 참여하는 사람만 검증(길이·문자), 겹치면 nickname_taken, 규칙 위반은
--    nickname_invalid. 이미 프로필 있는 사람은 그대로 유지.
-- ============================================================
\echo '--- [기존 설정값] 닉네임 규칙 ---'
reset role;
insert into auth.users (id, email) values (gen_random_uuid(), 'f@example.invalid') returning id as f_id \gset
set role authenticated;
select test_act_as(:'f_id'::uuid, false);
select test_expect_error('규칙 위반 닉네임(1자)', 'nickname_invalid',
  format('select crew_join(%L::uuid, %L)', :'token', '가'));
select test_expect_error('규칙 위반 닉네임(특수문자)', 'nickname_invalid',
  format('select crew_join(%L::uuid, %L)', :'token', '러너!!'));
select test_expect_error('겹치는 닉네임', 'nickname_taken',
  format('select crew_join(%L::uuid, %L)', :'token', '러너A'));
select test_expect_ok('규칙 통과 + 안 겹치는 닉네임',
  format('select crew_join(%L::uuid, %L)', :'token', '새러너F'));

reset role;
insert into auth.users (id, email) values (gen_random_uuid(), 'g@example.invalid') returning id as g_id \gset
set role authenticated;
select test_act_as(:'g_id'::uuid, false);
select test_expect_ok('처음 참여하는 G, 규칙 통과하는 새 닉네임',
  format('select crew_join(%L::uuid, %L)', :'token', '새러너G'));

\echo '--- [재검수3] 이미 프로필 있는 사람이 다른 닉네임으로 참여해도 기존 닉네임 유지 ---'
select test_act_as(:'c_id'::uuid, false);
select test_expect_ok('프로필 있는 C가 전혀 다른 닉네임으로 참여 시도(닉네임 인자는 무시됨)',
  format('select crew_join(%L::uuid, %L)', :'token', '전혀다른이름'));
reset role;
select test_expect_value('참여해도 기존 닉네임(러너C) 그대로', '러너C',
  (select nickname from profiles where id = :'c_id'::uuid));
set role authenticated;
select test_act_as(:'c_id'::uuid, false);
select test_expect_ok('C는 테스트 끝났으니 다시 나가기(이후 멤버수 계산에 안 섞이게)',
  format('select crew_leave(%L::uuid)', :'crew_id'));

-- ============================================================
-- 10. 크루 이름: 길이, 제어/보이지 않는 문자 거부.
-- ============================================================
\echo '--- [검수8] 크루 이름 유효성 ---'
select test_act_as(:'c_id'::uuid, false);
select test_expect_error('1글자 크루 이름 거부', 'crew_name_length',
  $sql$ select crew_create('가', '러너C') $sql$);
select test_expect_error('제어문자 포함 크루 이름 거부', 'crew_name_invalid',
  format('select crew_create(%L, %L)', chr(9) || '크루', '러너C'));
select test_expect_error('폭없는공백 포함 크루 이름 거부', 'crew_name_invalid',
  format('select crew_create(%L, %L)', '크루' || chr(8203), '러너C'));

-- ============================================================
-- 10b. 리더 성공 경로(이름 변경/초대코드 재발급/삭제)와, 다른 크루 리더가 남의 크루를
--      바꾸려 하면 leader_only여야 함(재검수 보강) — 던지는 크루로 확인.
-- ============================================================
\echo '--- [재검수4] 리더 성공 경로 + 다른 크루 리더는 leader_only ---'
select test_act_as(:'c_id'::uuid, false);
select id as throwaway_crew_id from crew_create('던지는크루', '러너C') \gset
select test_expect_ok('리더가 자기 크루 이름 바꾸기 성공',
  format('select crew_rename(%L::uuid, %L)', :'throwaway_crew_id', '바뀐던지는크루'));
select test_expect_ok('리더가 자기 크루 초대코드 재발급 성공',
  format('select crew_regenerate_invite(%L::uuid)', :'throwaway_crew_id'));

-- A는 다른 크루(crew_id)의 리더지 이 던지는 크루의 멤버조차 아님 — leader_only로 막혀야 함.
select test_act_as(:'a_id'::uuid, false);
select test_expect_error('다른 크루 리더(A)가 이 크루 이름 바꾸려 하면 leader_only', 'leader_only',
  format('select crew_rename(%L::uuid, %L)', :'throwaway_crew_id', 'A맘대로'));
select test_expect_error('다른 크루 리더(A)가 이 크루 초대코드 재발급하려 하면 leader_only', 'leader_only',
  format('select crew_regenerate_invite(%L::uuid)', :'throwaway_crew_id'));
select test_expect_error('다른 크루 리더(A)가 이 크루 삭제하려 하면 leader_only', 'leader_only',
  format('select crew_delete(%L::uuid)', :'throwaway_crew_id'));

select test_act_as(:'c_id'::uuid, false);
select test_expect_ok('리더가 자기 크루 삭제 성공',
  format('select crew_delete(%L::uuid)', :'throwaway_crew_id'));
reset role;
select test_expect_value('삭제 후 크루 행 자체가 없음', '0',
  (select count(*)::text from crews where id = :'throwaway_crew_id'::uuid));
set role authenticated;

-- ============================================================
-- 11. 내보내기: 초대코드가 같이 바뀌고, 내보내진 사람은 바로 못 읽고, 옛 코드로 재참여도 거부됨.
-- ============================================================
\echo '--- [검수5/11] 리더 A가 B를 내보냄 — 초대코드도 바뀜 ---'
select test_act_as(:'a_id'::uuid, false);
select crew_kick(:'crew_id'::uuid, :'b_member_id'::uuid) as new_token \gset
select test_act_as(:'b_id'::uuid, false);
select test_expect_value('내보내진 B의 crew_get은 null(크루 없음)', '', coalesce(crew_get()::text, ''));
select test_expect_value('옛 초대코드 preview는 0행', '0',
  (select count(*)::text from crew_preview(:'token'::uuid)));
select test_expect_value('새 초대코드 preview는 1행', '1',
  (select count(*)::text from crew_preview(:'new_token'::uuid)));
select test_expect_error('내보내진 B가 옛 초대코드로 재참여 시도 → invite_invalid', 'invite_invalid',
  format('select crew_join(%L::uuid, %L)', :'token', '다시러너B'));

-- ============================================================
-- 12. 리더가 crew_leave로 나가면 다음 사람에게 자동 승계. 마지막 멤버가 나가면 삭제.
-- ============================================================
\echo '--- [재검수5] 리더 A가 crew_leave로 나가면 F가 새 리더가 되어야 함 ---'
select test_act_as(:'a_id'::uuid, false);
select test_expect_ok('리더 A 나가기', format('select crew_leave(%L::uuid)', :'crew_id'));
select test_act_as(:'f_id'::uuid, false);
select test_expect_value('A가 나간 뒤 F가 새 리더', 'true',
  (select (m->>'is_leader') from jsonb_array_elements(crew_get()->'members') m where (m->>'is_me')::boolean));

\echo '--- 남은 사람도 모두 나가면 크루가 삭제되어야 함 ---'
select test_act_as(:'g_id'::uuid, false);
select test_expect_ok('G 나가기', format('select crew_leave(%L::uuid)', :'crew_id'));
select test_act_as(:'f_id'::uuid, false);
select test_expect_ok('마지막 멤버(리더) F 나가기', format('select crew_leave(%L::uuid)', :'crew_id'));
reset role;
select test_expect_value('F 나간 뒤 크루 자동 삭제(트리거)', '0',
  (select count(*)::text from crews where id = :'crew_id'::uuid));
set role authenticated;

\echo '=== 모두 통과 ==='

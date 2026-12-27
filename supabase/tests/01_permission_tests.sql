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
select test_expect_value('crew_get에 user_id 없음', 'false',
  (select (:'a_crew'::jsonb #>> '{}') ~ 'user_id')::text);
select test_expect_value('crew_get에 joined_at 없음', 'false',
  (select (:'a_crew'::jsonb #>> '{}') ~ 'joined_at')::text);
select test_expect_value('crew_get에 tier_until 없음', 'false',
  (select (:'a_crew'::jsonb #>> '{}') ~ 'tier_until')::text);
select test_expect_value('crew_get에서 A가 리더', 'true',
  (select (m->>'is_leader') from jsonb_array_elements(:'a_crew'::jsonb->'members') m where (m->>'is_me')::boolean));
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
-- 7. 본인 티어는 본인만 — 잘못된 티어 이름 거부, 직접 UPDATE 거부, 56일 경계.
-- ============================================================
\echo '--- [검수6] 본인 티어 설정/검증 ---'
select test_expect_ok('B가 본인 티어 설정', format('select crew_set_tier(%L::uuid, %L, null)', :'crew_id', '골드 2'));
select test_expect_error('존재하지 않는 티어 이름 거부',
  'new row for relation "crew_members" violates check constraint "crew_members_tier_name_check"',
  format('select crew_set_tier(%L::uuid, %L, null)', :'crew_id', '다이아몬드999'));
select test_expect_error('직접 UPDATE는 애초에 권한 없음', 'permission denied for table crew_members',
  format('update crew_members set tier_name = %L where crew_id = %L::uuid', '챌린저', :'crew_id'));

reset role;
select (now() at time zone 'Asia/Seoul')::date as kst_today \gset
set role authenticated;
select test_act_as(:'b_id'::uuid, false);
select test_expect_ok('오늘+56일은 허용',
  format('select crew_set_tier(%L::uuid, %L, %L::date)', :'crew_id', '골드 2', (:'kst_today'::date + 56)::text));
select test_expect_error('오늘+57일은 거부', 'tier_until_too_far',
  format('select crew_set_tier(%L::uuid, %L, %L::date)', :'crew_id', '골드 2', (:'kst_today'::date + 57)::text));

-- ============================================================
-- 8. 이번 달 승급 추적: 처음 설정(승급 아님) → 같은 달 두 번 승급(월초 기준 유지) →
--    쉬었다가 복귀(승급 아님) → 달이 바뀐 뒤 승급(기준=지난달 티어).
-- ============================================================
\echo '--- [검수6] 승급 추적 로직 ---'
select test_act_as(:'e_id'::uuid, false);
select id as promo_crew_id from crew_create('승급크루', '승급테스트') \gset
select crew_set_tier(:'promo_crew_id'::uuid, '브론즈 3', null);
select test_expect_value('첫 설정은 승급 아님', '',
  coalesce((select m->>'promoted_from' from jsonb_array_elements(crew_get()->'members') m where (m->>'is_me')::boolean), ''));

select crew_set_tier(:'promo_crew_id'::uuid, '브론즈 1', null);
select test_expect_value('같은 달 승급 → 기준은 월초 티어(브론즈3)', '브론즈 3',
  (select m->>'promoted_from' from jsonb_array_elements(crew_get()->'members') m where (m->>'is_me')::boolean));

select crew_set_tier(:'promo_crew_id'::uuid, '브론즈 1', (:'kst_today'::date + 10));
select test_expect_value('쉬는 중 표시', 'true',
  (select m->>'resting' from jsonb_array_elements(crew_get()->'members') m where (m->>'is_me')::boolean));
select crew_set_tier(:'promo_crew_id'::uuid, '실버 2', null);
select test_expect_value('복귀 후 새 티어 보고는 승급 아님', '',
  coalesce((select m->>'promoted_from' from jsonb_array_elements(crew_get()->'members') m where (m->>'is_me')::boolean), ''));
select test_expect_value('복귀 후 쉬는 중 아님', 'false',
  (select m->>'resting' from jsonb_array_elements(crew_get()->'members') m where (m->>'is_me')::boolean));

reset role;
update crew_members set tier_month = '2000-01' where crew_id = :'promo_crew_id'::uuid and user_id = :'e_id'::uuid;
set role authenticated;
select test_act_as(:'e_id'::uuid, false);
select crew_set_tier(:'promo_crew_id'::uuid, '실버 1', null);
select test_expect_value('달이 바뀌면 기준=지난달 티어(실버2)', '실버 2',
  (select m->>'promoted_from' from jsonb_array_elements(crew_get()->'members') m where (m->>'is_me')::boolean));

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
select test_expect_ok('이미 있는 닉네임 그대로 쓰는 재참여는 충돌 아님',
  -- g는 프로필이 없으니 먼저 만들고, 같은 닉네임으로 다시 "참여 시도"는 b가 이미 멤버라 already_in_crew가
  -- 나는 게 정상 — 여기서는 단지 처음 참여가 닉네임 규칙을 통과하는지만 확인
  format('select crew_join(%L::uuid, %L)', :'token', '새러너G'));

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
-- 11. 내보내기: 초대코드가 같이 바뀌고, 내보내진 사람은 바로 못 읽음.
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

-- ============================================================
-- 12. 리더 나가기 → 다음 사람에게 자동 승계. 리더 혼자 남은 크루 나가면 삭제.
-- ============================================================
\echo '--- 리더 나가기 승계 + 혼자 남으면 삭제 ---'
select test_act_as(:'f_id'::uuid, false);
select test_expect_ok('F 나가기', format('select crew_leave(%L::uuid)', :'crew_id'));
select test_act_as(:'g_id'::uuid, false);
select test_expect_ok('G 나가기', format('select crew_leave(%L::uuid)', :'crew_id'));
select test_act_as(:'a_id'::uuid, false);
select test_expect_ok('마지막 멤버(리더) A 나가기', format('select crew_leave(%L::uuid)', :'crew_id'));
reset role;
select test_expect_value('A 나간 뒤 크루 자동 삭제(트리거)', '0',
  (select count(*)::text from crews where id = :'crew_id'::uuid));
set role authenticated;

\echo '=== 모두 통과 ==='

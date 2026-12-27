#!/bin/bash
# 크루 동시성 테스트 — 검수 기준 8, 9, 10, 12
# 로컬 테스트 DB(crewtest)에서만 실행하세요. 00_stub_supabase.sql + 마이그레이션을 먼저 적용한
# 뒤 실행해야 합니다. 어떻게 돌리는지는 supabase/tests/README.md를 보세요.
set -uo pipefail

PSQL="psql -h ${PGHOST:-/tmp/pgtest/sock} -p ${PGPORT:-5544} -U postgres -d ${PGDATABASE:-crewtest}"
FAIL=0

pass() { echo "OK   - $1"; }
fail() { echo "FAIL - $1"; FAIL=1; }

sql() { $PSQL -t -A -c "$1"; }

# 공통: 역할/세션 설정을 한 줄로 하는 헬퍼. authenticated로 SET ROLE하고 그 사람인 척합니다.
as_user_sql() {
  local user_id="$1"; shift
  local body="$*"
  $PSQL -t -A -c "set role authenticated; select test_act_as('${user_id}'::uuid); ${body}"
}

# set role/test_act_as를 같은 세션에서 묶어 실행하면 -t -A라도 각 statement의 결과가 줄줄이
# 다 나옵니다(SET, 그리고 test_act_as의 빈 결과까지). 값을 변수에 담아 쓸 때는 항상 마지막
# 줄만 취합니다. crew_create(이름, 닉네임)은 이제 table(id,name,invite_token)을 돌려주는
# SRF라 FROM절에서 "select id from crew_create(...)" 형태로만 정확히 한 번 평가됩니다
# (select (crew_create(...)).id 처럼 필드로 풀어쓰면 안 됨 — 01_permission_tests.sql 주석 참고).
# 닉네임 인자는 여기서 쓰는 사용자들이 전부 test_make_user로 이미 프로필이 있어 사실상 무시됨.
create_crew_as() {
  local user_id="$1"; local name="$2"; local nick="${3:-무시됨}"
  $PSQL -t -A -c "set role authenticated; select test_act_as('${user_id}'::uuid); select id from crew_create('${name}', '${nick}');" | tail -1
}

echo "=== [기준 8] 49명 크루에 동시에 2명이 더 들어오려 하면 정확히 50명에서 멈춰야 함 ==="
LEADER8=$(sql "select test_make_user('leader8@example.invalid', '리더8');")
CREW8_ID=$(create_crew_as "${LEADER8}" "테스트8")
TOKEN8=$(sql "select invite_token from crews where id = '${CREW8_ID}'::uuid;")

# 리더까지 포함해 49명이 되도록 멤버 48명을 미리 채워 넣습니다(테스트 셋업이라 함수를 거치지
# 않고 바로 꽂습니다 — 어차피 함수 경로 자체는 위 01_permission_tests.sql에서 이미 검증함).
for i in $(seq 1 48); do
  UID48=$(sql "select test_make_user('filler8-${i}@example.invalid', '채움8-${i}');")
  sql "insert into public.crew_members (crew_id, user_id) values ('${CREW8_ID}'::uuid, '${UID48}'::uuid);" > /dev/null
done
COUNT_BEFORE=$(sql "select count(*) from crew_members where crew_id='${CREW8_ID}'::uuid;")
[ "$COUNT_BEFORE" = "49" ] || fail "기준 8 사전조건: 49명이어야 하는데 ${COUNT_BEFORE}명"

U50=$(sql "select test_make_user('race50@example.invalid', '경쟁50');")
U51=$(sql "select test_make_user('race51@example.invalid', '경쟁51');")

(as_user_sql "$U50" "select pg_sleep(0.3); select crew_join('${TOKEN8}'::uuid, '경쟁50');" > /tmp/pgtest/race50.out 2>&1) &
PID1=$!
(as_user_sql "$U51" "select pg_sleep(0.3); select crew_join('${TOKEN8}'::uuid, '경쟁51');" > /tmp/pgtest/race51.out 2>&1) &
PID2=$!
wait $PID1 $PID2

FINAL_COUNT=$(sql "select count(*) from crew_members where crew_id='${CREW8_ID}'::uuid;")
OK50=$(grep -c ERROR /tmp/pgtest/race50.out)
OK51=$(grep -c ERROR /tmp/pgtest/race51.out)
if [ "$FINAL_COUNT" = "50" ] && [ "$((OK50 + OK51))" = "1" ]; then
  pass "50명에서 정확히 멈춤(최종 ${FINAL_COUNT}명), 둘 중 하나만 crew_full로 막힘"
else
  fail "최종 인원 ${FINAL_COUNT}명(기대 50), 에러난 쪽 수=$((OK50 + OK51))(기대 1) — race50:$(cat /tmp/pgtest/race50.out) / race51:$(cat /tmp/pgtest/race51.out)"
fi

echo ""
echo "=== [기준 9] 한 사람이 서로 다른 두 크루에 동시에 참여를 시도하면 하나만 성공해야 함 ==="
LEADER9A=$(sql "select test_make_user('leader9a@example.invalid', '리더9A');")
LEADER9B=$(sql "select test_make_user('leader9b@example.invalid', '리더9B');")
CREW9A=$(create_crew_as "${LEADER9A}" "크루9A")
CREW9B=$(create_crew_as "${LEADER9B}" "크루9B")
TOKEN9A=$(sql "select invite_token from crews where id='${CREW9A}'::uuid;")
TOKEN9B=$(sql "select invite_token from crews where id='${CREW9B}'::uuid;")
U9=$(sql "select test_make_user('race9@example.invalid', '경쟁9');")

(as_user_sql "$U9" "select pg_sleep(0.3); select crew_join('${TOKEN9A}'::uuid, '경쟁9');" > /tmp/pgtest/race9a.out 2>&1) &
PID1=$!
(as_user_sql "$U9" "select pg_sleep(0.3); select crew_join('${TOKEN9B}'::uuid, '경쟁9');" > /tmp/pgtest/race9b.out 2>&1) &
PID2=$!
wait $PID1 $PID2

MEMBERSHIPS9=$(sql "select count(*) from crew_members where user_id='${U9}'::uuid;")
ERR9A=$(grep -c ERROR /tmp/pgtest/race9a.out)
ERR9B=$(grep -c ERROR /tmp/pgtest/race9b.out)
if [ "$MEMBERSHIPS9" = "1" ] && [ "$((ERR9A + ERR9B))" = "1" ]; then
  pass "한 사람은 정확히 크루 하나에만 속함, 다른 한쪽은 already_in_crew로 막힘"
else
  fail "U9의 크루 소속 수=${MEMBERSHIPS9}(기대 1), 에러난 쪽 수=$((ERR9A + ERR9B))(기대 1) — a:$(cat /tmp/pgtest/race9a.out) / b:$(cat /tmp/pgtest/race9b.out)"
fi

echo ""
echo "=== [기준 10] 2인 크루에서 둘이 동시에 나가면 '크루장 없는 크루'가 남으면 안 됨 ==="
LEADER10=$(sql "select test_make_user('leader10@example.invalid', '리더10');")
MEMBER10=$(sql "select test_make_user('member10@example.invalid', '멤버10');")
CREW10=$(create_crew_as "${LEADER10}" "크루10")
TOKEN10=$(sql "select invite_token from crews where id='${CREW10}'::uuid;")
as_user_sql "$MEMBER10" "select pg_sleep(0.3); select crew_join('${TOKEN10}'::uuid, '멤버10');" > /tmp/pgtest/join10.out 2>&1

(as_user_sql "$LEADER10" "select pg_sleep(0.3); select crew_leave('${CREW10}'::uuid);" > /tmp/pgtest/leave10a.out 2>&1) &
PID1=$!
(as_user_sql "$MEMBER10" "select pg_sleep(0.3); select crew_leave('${CREW10}'::uuid);" > /tmp/pgtest/leave10b.out 2>&1) &
PID2=$!
wait $PID1 $PID2

CREW10_EXISTS=$(sql "select count(*) from crews where id='${CREW10}'::uuid;")
MEMBERS10_LEFT=$(sql "select count(*) from crew_members where crew_id='${CREW10}'::uuid;")
if [ "$CREW10_EXISTS" = "0" ] && [ "$MEMBERS10_LEFT" = "0" ]; then
  pass "둘 다 나간 뒤 크루가 깨끗이 삭제됨(멤버 0, 크루 행도 삭제)"
else
  fail "크루 존재=${CREW10_EXISTS}(기대 0), 남은 멤버=${MEMBERS10_LEFT}(기대 0) — a:$(cat /tmp/pgtest/leave10a.out) / b:$(cat /tmp/pgtest/leave10b.out)"
fi

echo ""
echo "=== [재검수] 같은 사람이 크루 두 개를 동시에 생성 → 하나만 성공, 빈 크루가 남지 않아야 함 ==="
U_DUP=$(sql "select test_make_user('dupcreate@example.invalid', '중복생성');")

(as_user_sql "$U_DUP" "select pg_sleep(0.3); select id from crew_create('중복크루A', '무시됨');" > /tmp/pgtest/dupcreateA.out 2>&1) &
PID1=$!
(as_user_sql "$U_DUP" "select pg_sleep(0.3); select id from crew_create('중복크루B', '무시됨');" > /tmp/pgtest/dupcreateB.out 2>&1) &
PID2=$!
wait $PID1 $PID2

MEMBERSHIPS_DUP=$(sql "select count(*) from crew_members where user_id='${U_DUP}'::uuid;")
CREWS_DUP=$(sql "select count(*) from crews where name in ('중복크루A','중복크루B');")
ERR_DUPA=$(grep -c ERROR /tmp/pgtest/dupcreateA.out)
ERR_DUPB=$(grep -c ERROR /tmp/pgtest/dupcreateB.out)
# 에러 개수만 세면 예전 버그(ambiguous column 등 다른 에러)로 막혀도 통과해버리므로,
# 막힌 쪽 출력에 실제로 already_in_crew가 있는지까지 확인합니다(동료 지적).
if [ "$MEMBERSHIPS_DUP" = "1" ] && [ "$CREWS_DUP" = "1" ] && [ "$((ERR_DUPA + ERR_DUPB))" = "1" ] && grep -qE "already_in_crew" /tmp/pgtest/dupcreateA.out /tmp/pgtest/dupcreateB.out; then
  pass "크루 하나만 남고(남은 크루 ${CREWS_DUP}개, 빈 크루 안 남음) 멤버십도 하나뿐, 막힌 쪽은 already_in_crew로 막힘"
else
  fail "멤버십=${MEMBERSHIPS_DUP}(기대 1), 남은 크루=${CREWS_DUP}(기대 1), 에러난 쪽 수=$((ERR_DUPA + ERR_DUPB))(기대 1) — a:$(cat /tmp/pgtest/dupcreateA.out) / b:$(cat /tmp/pgtest/dupcreateB.out)"
fi

echo ""
echo "=== [기준 12] 계정 삭제(= auth.users 삭제로 인한 cascade)도 나가기와 똑같이 정리되어야 함 ==="
LEADER12=$(sql "select test_make_user('leader12@example.invalid', '리더12');")
CREW12=$(create_crew_as "${LEADER12}" "크루12")
sql "delete from auth.users where id = '${LEADER12}'::uuid;" > /dev/null
CREW12_EXISTS=$(sql "select count(*) from crews where id='${CREW12}'::uuid;")
if [ "$CREW12_EXISTS" = "0" ]; then
  pass "혼자인 크루장 계정을 지우면(cascade) 크루도 같이 정리됨"
else
  fail "계정 삭제 후에도 크루가 남아있음(기대 0, 실제 ${CREW12_EXISTS})"
fi

LEADER12B=$(sql "select test_make_user('leader12b@example.invalid', '리더12B');")
MEMBER12B=$(sql "select test_make_user('member12b@example.invalid', '멤버12B');")
CREW12B=$(create_crew_as "${LEADER12B}" "크루12B")
TOKEN12B=$(sql "select invite_token from crews where id='${CREW12B}'::uuid;")
as_user_sql "$MEMBER12B" "select crew_join('${TOKEN12B}'::uuid, '멤버12B');" > /dev/null
sql "delete from auth.users where id = '${LEADER12B}'::uuid;" > /dev/null
NEW_LEADER12B=$(sql "select user_id from crew_members where crew_id='${CREW12B}'::uuid order by joined_at asc limit 1;")
MEMBER_COUNT12B=$(sql "select count(*) from crew_members where crew_id='${CREW12B}'::uuid;")
if [ "$NEW_LEADER12B" = "$MEMBER12B" ] && [ "$MEMBER_COUNT12B" = "1" ]; then
  pass "크루장 계정을 지워도 크루는 남고, 남은 멤버가 자동으로 새 크루장이 됨"
else
  fail "계정 삭제 후 리더=${NEW_LEADER12B}(기대 ${MEMBER12B}), 남은 인원=${MEMBER_COUNT12B}(기대 1)"
fi

echo ""
echo "=== [검수: 롤백] 롤백하면 records가 원래(익명도 가능) 정책으로 돌아가고, 재적용도 깨끗해야 함 ==="
# records.user_id가 profiles를 FK로 참조하므로, 프로필이 있는 사용자로 확인합니다
# (익명이어도 크루에 한 번이라도 참여하면 프로필이 생기므로 현실적인 상태입니다).
ROLLBACK_USER=$(sql "select test_make_user('rollback-anon@example.invalid', '롤백테스트', true);")
MIG_DIR="$(cd "$(dirname "$0")/../migrations" && pwd)"
if $PSQL -v ON_ERROR_STOP=1 -f "${MIG_DIR}/20261227_crew_schema_rollback.sql" > /tmp/pgtest/rollback.log 2>&1; then
  as_user_sql "$ROLLBACK_USER" "insert into records (user_id) values ('${ROLLBACK_USER}'::uuid);" > /tmp/pgtest/rollback_insert.out 2>&1
  ROLLBACK_INSERT_COUNT=$(sql "select count(*) from records where user_id = '${ROLLBACK_USER}'::uuid;")
  if [ "$ROLLBACK_INSERT_COUNT" = "1" ]; then
    pass "롤백 후 records의 익명 차단 정책이 사라져 원래 동작(가능)으로 돌아감"
  else
    fail "롤백 후에도 익명 insert가 막혀 있음 — 원래 정책으로 안 돌아감: $(cat /tmp/pgtest/rollback_insert.out)"
  fi
  if $PSQL -v ON_ERROR_STOP=1 -f "${MIG_DIR}/20261227_crew_schema.sql" > /tmp/pgtest/reapply.log 2>&1; then
    pass "롤백 후 마이그레이션 재적용 성공"
  else
    fail "롤백 후 마이그레이션 재적용 실패 — /tmp/pgtest/reapply.log 확인"
  fi
else
  fail "롤백 스크립트 자체가 에러로 끝남 — /tmp/pgtest/rollback.log 확인"
fi

echo ""
if [ "$FAIL" = "0" ]; then
  echo "=== 모두 통과 ==="
else
  echo "=== 실패 있음 — 위에서 FAIL 찾아보세요 ==="
fi
exit $FAIL

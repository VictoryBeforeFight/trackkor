# 크루 서버 테스트 — 로컬 전용

운영 Supabase에는 손대지 않습니다. 로컬 Postgres 16에만 적용해서 돌립니다.

## 0. 로컬 Postgres가 없다면

```bash
mkdir -p /tmp/pgtest
chown postgres:postgres /tmp/pgtest
su postgres -c "/usr/lib/postgresql/16/bin/initdb -D /tmp/pgtest/data"
su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /tmp/pgtest/data -o '-p 5544 -k /tmp/pgtest/sock -c listen_addresses='\'''\''' -l /tmp/pgtest/pg.log -w start"
```

(이미 떠 있다면 생략. `psql -h /tmp/pgtest/sock -p 5544 -U postgres -c 'select 1;'`로 확인.)

## 1. 테스트 DB 만들고 스키마 적용

```bash
psql -h /tmp/pgtest/sock -p 5544 -U postgres -c "drop database if exists crewtest; create database crewtest;"
psql -h /tmp/pgtest/sock -p 5544 -U postgres -d crewtest -v ON_ERROR_STOP=1 -f supabase/tests/00_stub_supabase.sql
psql -h /tmp/pgtest/sock -p 5544 -U postgres -d crewtest -v ON_ERROR_STOP=1 -f supabase/migrations/20261227_crew_schema.sql
```

## 2. 권한/RLS 테스트

```bash
psql -h /tmp/pgtest/sock -p 5544 -U postgres -d crewtest -v ON_ERROR_STOP=1 -f supabase/tests/01_permission_tests.sql
```

(v2부터) 눈으로 맞춰보는 스크립트가 아닙니다 — 기대와 실제가 다르면 그 자리에서 예외를
던지고, `ON_ERROR_STOP=1`과 함께 psql이 비정상 종료(exit code ≠ 0)합니다. 마지막 줄이
`=== 모두 통과 ===`이고 종료 코드가 0이면 정상입니다.

## 3. 동시성 테스트 (+ 롤백/재적용 검증 포함)

```bash
PGHOST=/tmp/pgtest/sock PGPORT=5544 PGDATABASE=crewtest bash supabase/tests/02_concurrency_tests.sh
```

마지막 줄이 `=== 모두 통과 ===`이고 종료 코드가 0인지 확인하세요(`echo $?`). `FAIL`이
나오면 그 줄 위에 무엇이 기대와 달랐는지 같이 출력됩니다. 이 스크립트는 끝에서 롤백을
실제로 실행해 `records`가 원래 정책(익명도 가능)으로 돌아가는지 확인한 뒤, 마이그레이션을
다시 적용해 재적용이 깨끗한지까지 확인합니다 — 그래서 이 스크립트를 실행하고 나면 DB에는
마이그레이션이 다시 적용된 상태로 남습니다.

## 4. 되돌리기만 단독으로 확인하고 싶을 때(선택)

```bash
psql -h /tmp/pgtest/sock -p 5544 -U postgres -d crewtest -v ON_ERROR_STOP=1 -f supabase/migrations/20261227_crew_schema_rollback.sql
```

설계 배경과 각 검수 기준 대응 내용은 `supabase/docs/crew-server.md`에 정리했습니다.

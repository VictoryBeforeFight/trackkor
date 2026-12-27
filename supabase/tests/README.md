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
psql -h /tmp/pgtest/sock -p 5544 -U postgres -d crewtest -f supabase/tests/01_permission_tests.sql
```

일부 줄은 **일부러** 에러를 냅니다(막히는지 확인하는 것). 각 `\echo` 라벨을 보고, "일부러
낸다"고 적히지 않은 줄에서 난 `ERROR`만 진짜 문제입니다. 끝까지 읽어서 확인하세요.

## 3. 동시성 테스트

```bash
PGHOST=/tmp/pgtest/sock PGPORT=5544 PGDATABASE=crewtest bash supabase/tests/02_concurrency_tests.sh
```

마지막 줄이 `=== 모두 통과 ===`인지 확인하세요. `FAIL`이 나오면 그 줄 위에 무엇이
기대와 달랐는지 같이 출력됩니다.

## 4. 되돌리기 확인(선택)

```bash
psql -h /tmp/pgtest/sock -p 5544 -U postgres -d crewtest -v ON_ERROR_STOP=1 -f supabase/migrations/20261227_crew_schema_rollback.sql
```

설계 배경과 각 검수 기준 대응 내용은 `supabase/docs/crew-server.md`에 정리했습니다.

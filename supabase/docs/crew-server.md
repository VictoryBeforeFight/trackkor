# 크루 서버 설계 — 검수 기준 15건 대응 정리

범위: `supabase/migrations/20261227_crew_schema.sql`(적용) /
`20261227_crew_schema_rollback.sql`(되돌리기) / `supabase/tests/`(로컬 전용 테스트).
**운영 Supabase(rjotjnmdlhsiqrvkzgkr)에는 아직 아무것도 적용하지 않았습니다.** 이 문서의
SQL은 전부 로컬 Postgres 16(`supabase/tests/00_stub_supabase.sql`로 auth 스키마·역할을
흉내낸 임시 DB)에서만 돌려서 확인했습니다. 운영 적용, 익명 로그인 켜기, main 머지는
사용자가 직접 승인하기 전까지 하지 않습니다.

## 1. 테이블 설계

```
crews(id, name, invite_token, created_by, created_at)
crew_members(id, crew_id, user_id, joined_at, tier_name, tier_resting)
```

- **리더는 컬럼이 아니라 매번 계산**: `crew_members`에서 `crew_id`가 같은 행 중
  `joined_at`이 가장 이른 사람이 리더입니다. 리더를 "넘겨주는" 별도 단계가 아예 없어서,
  그 단계가 일부만 실행되고 멈추는 버그 자체가 생길 수 없습니다. 리더가 나가면 다음으로
  일찍 들어온 사람이 자동으로 리더가 됩니다.
- **한 사람은 크루 하나**: `crew_members.user_id`에 전역(크루별이 아니라) 유니크 인덱스를
  걸어서, 애플리케이션 코드가 아니라 데이터베이스 수준에서 강제합니다.
- **크루가 0명이 되면 자동 삭제**: `crew_members`에 AFTER DELETE 트리거
  하나(`crew_members_cleanup`)로 통일했습니다. 나가기, 내보내기, 계정 삭제로 인한
  cascade — 멤버 행이 없어지는 경로가 뭐든 간에 전부 이 트리거 하나를 거칩니다.
- **`crews.created_by`는 `on delete set null`**: 처음엔 `not null`로 뒀다가, 로컬
  테스트에서 "크루장 혼자인 크루에서 그 계정을 삭제하면 `crews_created_by_fkey` 제약
  위반으로 삭제 자체가 막히는" 버그를 실제로 재현해서 잡았습니다. created_by는 감사
  목적일 뿐 리더십 로직에 쓰이지 않으므로, 만든 사람이 나중에 탈퇴해도 null로만 바뀌고
  크루 자체(와 남은 멤버)는 전혀 영향받지 않게 고쳤습니다.
- **동시성은 "크루 행을 먼저 잠근다" 한 가지 패턴으로 처리**: 크루를 바꾸는 모든 함수(및
  정리 트리거)가 제일 먼저 `perform 1 from crews where id = ... for update;`를 실행해서,
  같은 크루를 겨냥한 동시 요청을 한 번에 하나씩 순서대로 처리되게 만듭니다. 50명 상한,
  "크루장 없는 크루가 남으면 안 됨" 같은 불변식이 이 패턴 하나로 전부 보장됩니다.
  로컬에서 실제로 동시 요청을 쏴서 확인했습니다(`supabase/tests/02_concurrency_tests.sh`):
  49명 크루에 2명이 동시에 들어오려 하면 정확히 50명에서 멈추고, 한 사람이 서로 다른
  두 크루에 동시에 참여를 시도하면 하나만 성공하고, 2인 크루에서 둘이 동시에 나가면
  크루가 깨끗이 삭제되고, 리더 계정을 지워도 크루는 남아 다음 사람이 리더가 됩니다.

## 2. 볼 수 있는 것 — RLS와 컬럼 권한

- `crews`/`crew_members` 모두 RLS를 켜고, 읽기 정책은 "그 크루의 멤버인 사람만"입니다.
  비멤버와 비로그인 둘 다 0행(또는 권한 자체가 없어 에러)만 받습니다 — 로컬 테스트로 확인.
- 멤버십 여부 체크를 정책 안에서 `crew_members`를 바로 되묻는 서브쿼리로 썼더니
  **무한 재귀(infinite recursion detected in policy)** 에러가 났습니다(그 정책이 참조하는
  "크루 멤버 목록"이 같은 정책으로 다시 걸러지면서 자기 자신을 계속 다시 묻는 구조라서).
  `is_crew_member()`라는 security definer 함수로 감싸서 해결했습니다 — Supabase가 자기
  참조 RLS 정책에 공식적으로 권하는 우회법입니다.
- **user_id는 응답에 넣지 않습니다**: `crew_members`에 대한 select 권한을 컬럼 단위로만
  줘서(`id, crew_id, joined_at, tier_name, tier_resting`), `user_id` 컬럼은 클라이언트가
  아예 조회할 수 없습니다(조회 시도하면 "permission denied"). `crews.created_by`도 같은
  이유로 컬럼 목록에서 뺐습니다(이것도 user-id라서).
  - ⚠️ 한 가지 실제로 잡은 실수: 처음엔 테이블 전체에 `grant select`를 준 다음 컬럼 단위로
    또 grant를 줬는데, Postgres의 GRANT는 더해지기만 하고 줄어들지 않아서 테이블 전체
    권한이 그대로 남아 user_id가 새어 나갔습니다. 반드시 테이블 전체 grant 없이 컬럼
    단위로만 줘야 합니다. (로컬 권한 테스트로 이 실수를 실제로 잡았습니다.)
  - **클라이언트 구현 시 참고**: PostgREST(Supabase가 REST로 쓰는 것)는 `select=*`를
    기본으로 쓰는데, `*`가 권한 없는 컬럼을 포함하면 전체 쿼리가 에러가 납니다. 크루
    로스터를 가져올 때는 `select=id,crew_id,joined_at,tier_name,tier_resting`처럼 컬럼을
    명시해야 합니다.
- 초대 코드(`invite_token`)는 `uuid`(122비트 무작위)라 추측이나 목록 훑기로 못 찾습니다.
  참여 전 미리보기는 `crew_preview(token)` 함수로만 하고, 이름과 인원수만 돌려줍니다
  (`anon`에게도 그 함수의 실행 권한만 줬지, crews 테이블 자체는 못 읽습니다).

## 3. 바꿀 수 있는 것 — 함수로만, 리더만

- `crews`/`crew_members`에 INSERT/UPDATE/DELETE 권한을 아예 주지 않았습니다. 모든 변경은
  `crew_create`/`crew_rename`/`crew_regenerate_invite`/`crew_join`/`crew_kick`/
  `crew_leave`/`crew_delete`/`crew_set_tier` 함수를 통해서만 가능합니다(로컬 테스트로
  직접 UPDATE를 시도해서 막히는 것까지 확인).
- 각 함수는 모두 `security definer`에 `set search_path = public`을 고정했고, "누구인지"는
  전부 함수 안에서 `auth.uid()`로 스스로 확인합니다(클라이언트가 보낸 어떤 id도 "나"를
  증명하는 데 쓰지 않습니다).
- 이름 바꾸기/초대코드 재발급/내보내기/삭제는 리더만 — 클라이언트가 아니라 함수 안에서
  `select user_id from crew_members where crew_id=X order by joined_at asc limit 1`로
  직접 계산해서 비교합니다. 리더가 아닌 멤버가 시도하면 `leader_only`로 막힙니다
  (로컬 테스트로 확인).

### 본인 티어(검수 기준 6) — 한계를 그대로 문서화

- `crew_set_tier(crew_id, tier_name, resting)`은 `where ... and user_id = auth.uid()`라서
  본인 행만 바꿀 수 있고, `tier_name`은 `src/lib/tier.ts`의 `GRADES`(19개) 그대로 CHECK
  제약으로 막아놨습니다. 정해지지 않은 이름은 DB가 거부합니다.
- **하지만 이 티어 값이 진짜인지는 서버가 검증할 수 없습니다.** TRACK의 티어는 전적으로
  클라이언트(각자 폰의 localStorage 기록)에서 계산되고, 서버에는 러닝 기록 자체가
  전혀 동기화되지 않습니다(CLAUDE.md 기준으로 "로그인 없음, localStorage 저장"). 그래서
  `crew_set_tier`는 "19개 이름 중 하나인지"만 확인할 뿐, 그 사람이 실제로 그 티어인지는
  확인할 방법이 없습니다 — 누구나 자기 티어를 "챌린저"라고 보고해도 서버는 못 막습니다.
  이건 **의도적으로 받아들인 한계**입니다. 이걸 막으려면 실제 러닝 기록을 서버로
  동기화해야 하는데, 그건 범위가 전혀 다른 일(서버 기록 보관/동의 기반 동기화, 즉
  Item D)이라 이번 작업에 포함하지 않았습니다. "자기 티어를 한 줄 스스로 보고"하는
  것과 "러닝 기록 자체를 서버로 올리는 것"은 완전히 다른 범위이고, 이번 크루 기능은
  전자만 합니다 — 이 경계를 분명히 해 두는 게 중요하다고 판단해 여기 명시합니다.

## 4. 한 번에 처리되고 겹쳐도 맞는 것 — 동시성(검수 기준 8~10, 12)

`supabase/tests/02_concurrency_tests.sh`로 실제 동시 요청을 쏴서 확인한 결과:

| 기준 | 시나리오 | 결과 |
|---|---|---|
| 8 | 49명 크루에 신규 2명이 동시에 참여 | 정확히 50명에서 멈춤, 1명만 `crew_full` |
| 9 | 한 사람이 서로 다른 두 크루에 동시 참여 | 한 크루에만 성공, 다른 쪽은 `already_in_crew` |
| 10 | 2인 크루에서 둘이 동시에 나가기 | 크루 행까지 깨끗이 삭제(고아 크루 없음) |
| 10(보강) | 내보내기 + 초대코드 재발급 | `crew_kick` 안에서 한 트랜잭션으로 원자적 처리 |
| 11 | 내보내진 뒤 옛 초대코드 | 미리보기 0행, 참여 시도 `invite_invalid` |
| 12 | 혼자인 리더 계정 삭제(cascade) | 크루도 같이 정리됨 |
| 12 | 멤버 있는 리더 계정 삭제(cascade) | 크루는 남고 다음 멤버가 리더가 됨 |

모두 "크루 행을 먼저 잠근다"는 단일 패턴에서 자연히 보장되는 것들이라, 테스트는 이
설계가 실제로 그렇게 동작하는지 확인하는 용도입니다.

## 5. 닉네임(검수 기준 13) — 기존 규칙과의 관계, 그리고 열린 질문

크루 닉네임은 별도 컬럼이 아니라 **그대로 `profiles.nickname`**입니다. `crew_join`은
`insert into profiles ... on conflict (id) do nothing`으로 처리해서, 이미 프로필(닉네임)이
있는 사람은 그 값을 그대로 쓰고 절대 덮어쓰지 않습니다. 처음 가입하는 사람만 새
닉네임을 받는데, 이때 기존 `profiles_nickname_key` 유니크 제약을 그대로 타서 전역
중복이 막힙니다(로컬 테스트로 실제 충돌을 내서 확인).

**열린 질문 (임의로 정하지 않고 여기 적어둡니다):** 운영 DB를 읽기 전용으로 확인해보니
`profiles.nickname`에는 길이(2~12자) CHECK만 있고, 클라이언트 에러 메시지가 암시하는
"한글·영문·숫자"라는 글자종류 제한은 **DB에는 없습니다** — 지금은 클라이언트 쪽에서만
걸러지는 걸로 보입니다. 크루 기능은 이 기존 규칙을 그대로 따르기만 할 뿐 새로 건드리지
않았지만, 이 간극 자체는 크루 닉네임에도 그대로 적용되니 알고는 있어야 할 것 같습니다 —
DB에도 글자종류 체크를 추가할지는 기존 `profiles` 테이블 전체에 영향을 주는 결정이라
여기서 임의로 정하지 않았습니다.

## 6. 익명 계정(검수 기준 14~15) — 공식 문서 기준 정리

Supabase 공식 문서를 찾아 확인한 내용입니다(링크는 맨 아래).

- **계정 연결 시 병합은 자동이 아닙니다.** 익명 사용자가 나중에 이메일을 연결(link)할 때,
  그 이메일이 아직 아무 계정에도 없으면 같은 사용자 id로 그대로 "승격"되어 크루 소속이
  유지됩니다. 하지만 그 이메일이 **이미 다른(기존) 영구 계정에 쓰이고 있으면 충돌
  에러**가 나고, Supabase는 데이터를 자동으로 합쳐주지 않습니다 — 앱이 직접 그 충돌을
  잡아서 "기존 계정으로 로그인시키는" 등의 처리를 해야 합니다. 이 경우 **익명 계정 쪽의
  크루 소속은 자동으로 기존 계정에 넘어가지 않습니다.** 이걸 어떻게 처리할지(예: 넘겨줄지,
  포기시킬지, 둘 다 있으면 에러로 막을지)는 제품 판단이 필요한 부분이라 임의로 정하지
  않았습니다 — 다만 앞서 5번(`crew_create`/`crew_join`에 `is_anonymous` 체크)으로 익명
  사용자는 애초에 크루를 만들거나 참여할 수 없게 막아놔서, 적어도 "익명 상태에서 크루에
  들어간 다음 연결 충돌이 나는" 경우 자체는 지금 설계로는 발생하지 않습니다. 이 가드는
  익명 로그인이 꺼져 있는 지금은 그냥 죽은 코드지만, 나중에 켤 경우를 대비해 미리
  넣어뒀습니다.
- **악용 방지는 기본적으로 IP당 시간당 속도 제한(기본 30회/시간, 대시보드에서 조정
  가능)이 있고**, 공식 가이드는 추가로 눈에 안 보이는 캡차(예: Cloudflare Turnstile)를
  권장합니다. 익명 사용자도 실제 DB 행을 차지하는 "진짜" 계정이라는 점을 공식 문서가
  명시적으로 경고합니다.
- **자동 정리 기능은 없습니다.** 공식 가이드는 "30일 지난 익명 계정을 지우는" SQL
  예시만 제공할 뿐, 이걸 직접 주기적으로 돌리는 건(예: `pg_cron` 스케줄) 직접 설정해야
  합니다. 이건 운영 DB에 스케줄 작업을 추가하는 일이라 **비용/운영 변경이 필요한
  항목으로 따로 표시**합니다 — 사용자 승인 없이 진행하지 않습니다.
- 참고 링크:
  - https://supabase.com/docs/guides/auth/auth-anonymous
  - https://supabase.com/docs/guides/auth/rate-limits
  - https://supabase.com/docs/guides/troubleshooting/security-of-anonymous-sign-ins-iOrGCL
  - https://supabase.com/docs/guides/auth/auth-anonymous/convert
  - https://supabase.com/docs/guides/auth/auth-anonymous/access-control

## 7. 아직 하지 않은 것 (사용자 승인 전까지)

- 운영 Supabase(`rjotjnmdlhsiqrvkzgkr`)에 이 마이그레이션 적용
- 익명 로그인 켜기
- `main` 브랜치 머지 / 프로덕션 배포
- 계정 연결·충돌 시 크루 소속을 어떻게 병합할지 결정
- `profiles.nickname`에 글자종류 CHECK를 DB에도 추가할지 결정
- 익명 계정 자동 정리(스케줄 작업) 설정

## 8. 돌려보는 법

```bash
# 로컬 Postgres 16(소켓: /tmp/pgtest/sock, 포트 5544)이 떠 있다고 가정
psql -h /tmp/pgtest/sock -p 5544 -U postgres -c "drop database if exists crewtest; create database crewtest;"
psql -h /tmp/pgtest/sock -p 5544 -U postgres -d crewtest -v ON_ERROR_STOP=1 -f supabase/tests/00_stub_supabase.sql
psql -h /tmp/pgtest/sock -p 5544 -U postgres -d crewtest -v ON_ERROR_STOP=1 -f supabase/migrations/20261227_crew_schema.sql

# 권한/RLS 테스트 — 출력을 처음부터 끝까지 읽고 "일부러" 라벨 없는 ERROR가 없는지 확인
psql -h /tmp/pgtest/sock -p 5544 -U postgres -d crewtest -f supabase/tests/01_permission_tests.sql

# 동시성 테스트 — 마지막 줄이 "모두 통과"인지 확인
PGHOST=/tmp/pgtest/sock PGPORT=5544 PGDATABASE=crewtest bash supabase/tests/02_concurrency_tests.sh

# 되돌리기 확인
psql -h /tmp/pgtest/sock -p 5544 -U postgres -d crewtest -v ON_ERROR_STOP=1 -f supabase/migrations/20261227_crew_schema_rollback.sql
```

자세한 설명은 각 SQL 파일의 주석에 있습니다.

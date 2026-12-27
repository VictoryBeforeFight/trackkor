# 크루 서버 설계 (v3) — 동료 2차 검수 반영 정리

범위: `supabase/migrations/20261227_crew_schema.sql`(적용) /
`20261227_crew_schema_rollback.sql`(되돌리기) / `supabase/tests/`(로컬 전용 테스트).
**운영 Supabase(rjotjnmdlhsiqrvkzgkr)에는 아직 아무것도 적용하지 않았습니다.** 이 문서의
SQL은 전부 로컬 Postgres 16(`supabase/tests/00_stub_supabase.sql`로 auth 스키마·역할·
기본 권한 동작을 흉내낸 임시 DB)에서만 돌려서 확인했습니다. 운영 적용, 익명 로그인 켜기,
main 머지는 사용자가 직접 승인하기 전까지 하지 않습니다.

v1(커밋 `9248c37`)을 동료가 실제 운영 DB의 정책·기본 권한과 맞춰본 뒤 9건의 "꼭 고칠 것"을
지적해서, v2(커밋 `f35038b`)에서 전부 반영했습니다. 동료가 v2를 코드만 읽고(로컬 실행 없이)
다시 검수해서 "쉬는 중" 판정이 거꾸로였던 것 등을 추가로 지적했고, 이번 v3에서 그걸 반영했습니다
— 4·1절과 7절에 바뀐 내용을 적었습니다.

## 1. 테이블 설계

```
crews(id, name, invite_token, created_at)
crew_members(id, crew_id, user_id, joined_at, tier_name, tier_until, tier_month, tier_baseline)
```

- **`created_by` 컬럼을 아예 없앴습니다(v1 대비 변경).** v1은 감사용으로 가지고 있었는데,
  쓰는 곳이 실제로 없었고 — 더 중요하게는 **컬럼 단위 GRANT가 함수의 반환값에는 적용되지
  않는다**는 걸 놓쳤습니다. `crew_create`/`crew_join`이 `returns public.crews`로 행 전체를
  돌려주면, `created_by`에 select 권한을 안 줬어도 그 함수의 리턴값에는 그대로 담겨서
  나갑니다 — 컬럼 grant로 막았다고 생각했던 user-id가 사실은 새고 있었던 것입니다. 지금은
  컬럼 자체를 없애고, 두 함수 모두 `returns table(...)`로 꼭 필요한 필드만 돌려줍니다.
- **리더는 컬럼이 아니라 매번 계산**: `crew_members`에서 `crew_id`가 같은 행 중
  `(joined_at, id)` 순으로 가장 앞선 사람이 리더입니다. 리더를 "넘겨주는" 별도 단계가
  아예 없어서, 그 단계가 일부만 실행되고 멈추는 버그 자체가 생길 수 없습니다. 이 정렬
  로직은 `crew_members_ordered(crew_id)` 함수 하나로 모아뒀고(동료 제안), 리더/다음 리더
  계산이 전부 이 함수 하나를 거칩니다 — 정렬 기준이 여러 함수에 따로 적혀서 어긋나는
  일이 없게 했습니다.
- **`joined_at`은 `clock_timestamp()`로 기록(v1 대비 변경)**: v1은 컬럼 기본값이 암묵적으로
  `now()`였는데, `now()`는 트랜잭션 "시작" 시각이라, 행 잠금을 오래 기다린 트랜잭션이
  실제로는 나중에 들어왔는데도 더 이른 시각으로 기록될 수 있는 버그였습니다(동료 지적).
  `clock_timestamp()`는 잠금을 실제로 얻은 뒤의 진짜 시각이라 이 문제가 없습니다.
- **한 사람은 크루 하나**: `crew_members.user_id`에 전역(크루별이 아니라) 유니크 인덱스를
  걸어서, 애플리케이션 코드가 아니라 데이터베이스 수준에서 강제합니다.
- **크루가 0명이 되면 자동 삭제**: `crew_members`에 AFTER DELETE 트리거
  하나(`crew_members_cleanup`)로 통일했습니다. 나가기, 내보내기, 계정 삭제로 인한
  cascade — 멤버 행이 없어지는 경로가 뭐든 간에 전부 이 트리거 하나를 거칩니다.
- **동시성은 "크루 행을 먼저 잠근다" 한 가지 패턴으로 처리**: 크루를 바꾸는 모든 함수(및
  정리 트리거)가 제일 먼저 `perform 1 from crews where id = ... for update;`를 실행해서,
  같은 크루를 겨냥한 동시 요청을 한 번에 하나씩 순서대로 처리되게 만듭니다. 50명 상한,
  "크루장 없는 크루가 남으면 안 됨" 같은 불변식이 이 패턴 하나로 전부 보장됩니다.
  `supabase/tests/02_concurrency_tests.sh`로 실제 동시 요청을 쏴서 확인했습니다(결과표는
  4절).

## 2. 읽기 — v1의 "멤버만 읽기 가능" RLS를 아예 없앰(v1 대비 가장 큰 변경)

v1은 `crews`/`crew_members`에 "그 크루 멤버만 읽을 수 있는" RLS 정책을 뒀습니다. 동료가
지적한 핵심은: **읽기 정책이 있는 한, 클라이언트가 그 테이블에 직접 select 쿼리를 보낼 수
있다는 뜻이고, 그러면 컬럼 grant 실수나 정책 허점이 생길 여지가 계속 남는다**는 것입니다.
v2는 그 여지 자체를 없앴습니다:

- `crews`/`crew_members` 둘 다 RLS는 켜져 있지만 **읽기 정책이 하나도 없습니다.** RLS가
  켜진 테이블에 정책이 0개면 테이블 소유자 외에는 아무도 못 읽습니다 — `authenticated`에게
  select 권한도 아예 주지 않았으니, 직접 쿼리는 애초에 "permission denied for table"로
  막힙니다(로컬 테스트로 확인).
- 화면에 필요한 건 전부 **`crew_get()`** 하나로 나갑니다. 이 함수는 `security definer`라
  테이블 소유자 권한으로 실행되어 RLS/grant와 무관하게 필요한 걸 읽고, 꼭 필요한 모양으로만
  jsonb를 만들어 돌려줍니다:
  - 크루: `{id, name, invite_token}`
  - 각 멤버: `{id(크루 안 식별자), nickname, tier_name, resting(파생 불리언), promoted_from(이번 달
    승급 전 티어, 없으면 null), is_me, is_leader}`
  - `next_leader_member_id`: 지금 리더가 나가면 누가 리더가 되는지(크루 안 식별자) — 나가기
    확인창에 그 사람 닉네임을 보여주는 용도
  - `user_id`/`email`/`joined_at`/`tier_until`(원본 날짜)은 **절대 포함하지 않습니다** —
    로컬 테스트가 응답의 최상위 키 목록과 멤버 키 목록을 각각 기대값과 정확히 일치하는지
    비교해서 확인합니다(문자열 훑기는 "이 단어만 없으면 됨"이라 다른 필드가 섞여도 못
    잡는 문제가 있어서, v3에서 키 목록 전체 비교로 바꿨습니다 — 동료 지적).
  - 크루가 없으면 (빈 객체가 아니라) `null`을 돌려줍니다.
- 참여 전 미리보기는 그대로 `crew_preview(token)` — 이름과 인원수만, `anon`도 호출 가능.

**클라이언트 구현 시 참고**: v1 문서에 있던 "PostgREST select= 컬럼 명시" 조언은 v2에서는
해당 없음 — 테이블을 직접 select할 일 자체가 없고, 전부 RPC(`crew_get`/`crew_preview`
등)로 받습니다.

## 3. 바꿀 수 있는 것 — 함수로만, 리더만, 그리고 함수 권한 자체도 하드닝(v1 대비 변경)

- `crews`/`crew_members`에 INSERT/UPDATE/DELETE 권한을 아예 주지 않았습니다. 모든 변경은
  `crew_create`/`crew_rename`/`crew_regenerate_invite`/`crew_join`/`crew_kick`/
  `crew_leave`/`crew_delete`/`crew_set_tier` 함수를 통해서만 가능합니다.
- **함수 권한을 명시적으로 revoke한 뒤 필요한 역할에만 grant(v1에서 빠졌던 부분)**: 동료가
  운영 DB의 `pg_default_acl`을 확인해보니, **Supabase는 새로 만든 함수에 `anon`과
  `authenticated` 둘 다에게 실행 권한을 기본으로 줍니다.** v1은 `grant execute ... to
  authenticated`만 적었지 `anon`을 먼저 revoke하지 않아서, 사실상 모든 크루 함수를 `anon`도
  호출할 수 있는 상태였습니다. v2는 모든 함수에 대해 `revoke all ... from public, anon,
  authenticated`를 먼저 걸고, 그 다음에 필요한 역할에만 다시 grant합니다. `anon`에게는
  `crew_preview` 하나만 남겨뒀습니다. 이 기본 권한 동작은 로컬 stub
  (`00_stub_supabase.sql`)에도 `alter default privileges ... grant execute on functions to
  anon, authenticated;`로 똑같이 재현해뒀습니다 — 안 그러면 로컬에서는 이 revoke가 아무것도
  막지 않는 것처럼 보여서 수정이 제대로 됐는지 확인이 안 됩니다.
- **`search_path`를 `public`에서 빈 문자열로(`''`)**: 함수 안의 모든 테이블/함수 참조를
  `public.crews`, `public.crew_members`, `public.profiles`, `auth.uid()`처럼 전부 스키마를
  붙여 썼습니다 — `search_path`가 비어 있으면 스키마를 안 적은 이름은 해석되지 않으니,
  검색 경로 조작으로 다른 객체를 가리키게 만드는 공격 표면이 원천적으로 없습니다. **모든
  함수**에 적용했습니다 — `kst_today`/`kst_month`/`crew_tier_rank`/
  `text_has_control_or_invisible`/`crew_members_ordered`처럼 작은 헬퍼 함수들도 포함(v2에서
  이 5개를 빠뜨렸던 걸 동료가 지적해서 v3에서 추가).
- **동시 생성/참여가 겹치는 틈새 버그 두 건을 v3에서 고쳤습니다.** `crew_create`는
  `returns table(id, ...)`라 출력 변수 `id`와 테이블 컬럼 `id`가 이름이 겹치는데, 유니크
  충돌 처리 안에서 `delete from crews where id = ...`처럼 안 바꾼 컬럼명을 그대로 썼다가
  "column reference id is ambiguous" 에러가 나면서 원래 내려줘야 할 `already_in_crew`가
  안 나가는 버그가 있었습니다. 뒤이은 `raise exception`이 함수 전체(그리고 그 안의 crews
  insert까지)를 어차피 롤백시키므로, 이 delete 자체를 없애서 고쳤습니다.
  `crew_ensure_profile`도 같은 사람이 동시에 두 번 부르면 `profiles` 기본키 충돌까지
  `nickname_taken`으로 잘못 보고했는데, 유니크 충돌이 나면 본인 프로필이 이미 있는지
  다시 확인해서 있으면 그냥 통과시키도록 고쳤습니다.
- 각 함수는 모두 `security definer`이고, "누구인지"는 전부 함수 안에서 `auth.uid()`로 스스로
  확인합니다(클라이언트가 보낸 어떤 id도 "나"를 증명하는 데 쓰지 않습니다).
- 이름 바꾸기/초대코드 재발급/내보내기/삭제는 리더만 — `crew_members_ordered()`로 계산한
  순서의 첫 번째와 비교합니다. 리더가 아닌 멤버가 시도하면 `leader_only`로 막힙니다.

### 익명 사용자 — v1에서 완전히 뒤집힘

v1은 `crew_create`/`crew_join`에 `is_anonymous` 체크를 넣어 익명 사용자를 막았습니다. 이건
**제품 요구사항을 잘못 이해한 것**이었습니다 — 실제 기획은 "메일 로그인 없이 닉네임만
정하고 참여"이고, 이건 크루장이 되는 것도 포함합니다. v2는 이 가드를 없앴습니다. 대신
**코스 랭킹(코스별 최고 기록)에는 익명 사용자가 못 올리게** 막았습니다 — 아래 6절.

### 닉네임 — 크루 함수로 새로 만드는 것만 검증(동료 답변 반영)

- `profiles` 테이블 자체는 건드리지 않습니다. **이미 프로필(닉네임)이 있는 사람은 그 값을
  그대로 쓰고, 크루 함수가 절대 덮어쓰지 않습니다.**
- 프로필이 아직 없는 사람(새 유저, 익명 포함)이 크루를 만들거나 참여할 때만, 새 닉네임을
  한글·영문·숫자 2~12자로 검증합니다. 규칙 위반은 `nickname_invalid`, 전역 중복(기존
  `profiles_nickname_key`)은 `nickname_taken`으로 **서로 다른 에러 코드**를 던집니다(동료
  요구사항 — 화면에서 다른 문구를 보여줘야 하므로).
- 크루 이름은 별개로 제어문자·보이지 않는 유니코드(폭 없는 공백 등)를 거부합니다
  (`text_has_control_or_invisible`).

### 본인 티어(검수 기준 6) — 한계를 그대로 문서화

- `crew_set_tier(crew_id, tier_name, tier_until)`은 `where ... and user_id = auth.uid()`라서
  본인 행만 바꿀 수 있고, `tier_name`은 `src/lib/tier.ts`의 `GRADES`(19개) 그대로
  `crew_tier_rank()`로 검증합니다. 정해지지 않은 이름은 DB가 거부합니다.
- **이 티어 값이 진짜인지는 서버가 검증할 수 없습니다.** TRACK의 티어는 전적으로
  클라이언트(각자 폰의 localStorage 기록)에서 계산되고, 서버에는 러닝 기록 자체가 전혀
  동기화되지 않습니다. `crew_set_tier`는 "19개 이름 중 하나인지"만 확인할 뿐, 실제로 그
  티어인지는 확인할 방법이 없습니다 — **의도적으로 받아들인 한계**입니다. 이걸 막으려면
  실제 러닝 기록을 서버로 동기화해야 하는데, 그건 범위가 전혀 다른 일(Item D: 서버 기록
  보관/동의 기반 동기화)이라 이번 작업에 포함하지 않았습니다.

## 4. tier_until / 이번 달 승급 추적(v1에 없던 기능)

- `tier_resting`(불리언) 대신 **`tier_until`(date, "이 날짜까지는 티어가 유효함")**을
  저장합니다. 이 값은 `src/lib/tier.ts`의 `computeTier`가 쓰는 `lastDate`(점수로 치는
  기록 중 가장 최근 날짜) + 55일입니다. 쉬는 중인지는 매 읽기마다
  **"tier_until < 오늘(한국 시간)"**로 계산 — **v2에서는 이 부등호가 거꾸로(`>=`)였는데,
  동료의 2차 검수에서 발견됐습니다.** 거꾸로일 때는 활동 중인 사람이 전부 쉬는 중으로
  나오고 이번 달 승급도 전부 사라지는 버그였습니다. 이 판정은 `crew_tier_is_resting(date)`
  함수 하나로 모아서 `crew_set_tier`(이전 상태 확인)와 `crew_get()`(응답에 보여줄 값)이
  반드시 같은 기준을 쓰게 했습니다. `tier_until`은 오늘부터 56일 이내만 허용
  (`crew_members_tier_until_future_limit` + `crew_set_tier` 안의 재확인) — 정상값의
  최댓값은 오늘+55이고, +56까지 더 열어둔 하루는 폰 시간대 차이를 위한 여유분입니다.
  원본 날짜 자체는 `crew_get()` 응답에 안 나가고 파생된 `resting` 불리언만 나갑니다.
- **티어를 비울 수 있습니다**: `crew_set_tier(crew_id, null, null)`을 부르면 `tier_name`/
  `tier_until`/`tier_month`/`tier_baseline`을 전부 null로 지웁니다 — 앱에서 기록을 전부
  지워서 티어 자체가 없어진 경우를 위한 것입니다(v3에서 추가 — v2는 이 경로가 없어서
  기록을 지워도 크루에는 옛 티어가 계속 남는 버그가 있었습니다). `tier_name`이 있는데
  `tier_until`이 없으면 `tier_until_required`로 거부합니다 — 날짜 없이 티어만 있으면
  "영원히 안 쉬는" 상태가 되어버리기 때문입니다.
- **이번 달 승급**은 `tier_month`(마지막으로 `crew_set_tier`가 불린 한국 시간 기준 년-월)와
  `tier_baseline`(승급 비교 기준 티어)으로 추적합니다. `crew_set_tier` 안의 규칙:
  1. 티어가 처음 생겼거나, 쉬다가 돌아온 경우 → 기준 = 방금 보고한 새 티어(승급 아님)
  2. 달이 바뀌었고(쉬지 않아서) 지난 티어가 아직 끝나지 않았던 경우 → 기준 = 지난 티어
  3. 같은 달 안 → 기준을 그대로 둠(이번 달 두 번째 이상 승급도 월초 기준으로 비교됨)
  `crew_get()`은 "저장된 달 == 이번 달, 쉬지 않음, 지금 티어 순위 > 기준 티어 순위"일
  때만 `promoted_from`에 기준 티어를 채웁니다. 로컬 테스트(`01_permission_tests.sql`)가
  처음 설정/같은 달 두 번 승급/과거 날짜로 쉬는 중이 됨(승급 아님)/복귀/달 바뀐 뒤 승급의
  경로와, 쉬는 중 경계(어제=쉬는 중, 오늘=아님, 내일=아님) 3가지, 티어 비우기까지 전부
  확인합니다.

## 5. 한 번에 처리되고 겹쳐도 맞는 것 — 동시성(검수 기준 8~10, 12)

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

같은 스크립트 끝에서 **롤백 → `records` 원래 정책 복원 확인 → 마이그레이션 재적용**까지
실행해, 되돌리기가 실제로 깨끗한지도 확인합니다.

## 6. 코스 랭킹은 익명 사용자가 못 올림(v1에 없던, 동료 검수 핵심 항목)

익명 사용자는 크루를 만들고 참여할 수 있지만(3절), **코스 랭킹(`public.records`)에는 못
올립니다.** 익명 사용자도 Postgres 역할은 `authenticated`이고 JWT에 `is_anonymous: true`
클레임만 붙기 때문에, 기존 `records_insert`/`records_update` 정책(`auth.uid() = user_id`
확인)만으로는 익명 사용자를 막지 못합니다. 그래서 **RESTRICTIVE 정책**을 추가로 얹었습니다:

```sql
create policy records_block_anonymous_insert on public.records
  as restrictive for insert
  with check (not coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false));
-- update도 동일
```

RESTRICTIVE 정책은 기존 PERMISSIVE 정책과 AND로 묶여서 **추가 제약으로만** 작동합니다 —
메일로 로그인한 기존 사용자의 동작은 전혀 바뀌지 않고(로컬 테스트로 확인), 익명 사용자의
insert/update만 추가로 막힙니다. 롤백 파일에도 이 두 정책을 제거하는 구문을 넣어서, 되돌릴
때 `records`가 원래 상태로 완전히 복원되는지까지 확인했습니다.

## 7. 익명 계정 — 공식 문서 기준 정리 (동료 질문에 대한 답변 포함)

Supabase 공식 문서를 찾아 확인한 내용입니다(링크는 맨 아래).

- **계정 연결 시 병합은 자동이 아닙니다.** 익명 사용자가 나중에 이메일을 연결(link)할 때,
  그 이메일이 아직 아무 계정에도 없으면 같은 사용자 id로 그대로 "승격"되어 크루 소속이
  유지됩니다. 하지만 그 이메일이 **이미 다른(기존) 영구 계정에 쓰이고 있으면 충돌
  에러**가 나고, Supabase는 데이터를 자동으로 합쳐주지 않습니다.
  - **동료가 확정한 처리 방식(3단계 화면 작업)**: 메일 없이 들어온 사람이 이미 계정이
    있는 메일로 로그인하려 하면, 로그인 전에 "이 메일로 로그인하면 지금 크루에서 나가게
    돼요"를 보여주고, 로그인 성공 후 **옛(곧 버려질) 익명 세션으로 `crew_leave`를
    호출**해서 크루에서 내보냅니다. 즉 자동 병합 대신 "명시적으로 포기 후 기존 계정으로
    전환"하는 흐름입니다. 이건 화면/클라이언트 흐름이라 이번 서버 작업 범위가 아니고,
    서버 쪽엔 이미 `crew_leave`가 있어서 추가 작업이 필요 없습니다.
  - **REST API로 "이미 계정이 있다"는 걸 미리 알 수 있는지**: 동료가 공식 문서
    (`supabase.com/docs/guides/auth/auth-anonymous/convert`)를 직접 열어 확인했습니다
    (v2까지는 이 세션의 네트워크 제약으로 직접 못 열어서 코드 이름만 교차 확인한
    상태였는데, v3에서 확정됨):
    - 이미 다른 계정이 쓰는 메일로 연결을 시도하면 `updateUser({ email })`이 **422**와
      `email_exists`를 돌려줍니다.
    - 메일 확인(email confirmation)이 켜져 있으면, 확인 링크를 누르기 전까지는 계속
      익명 상태입니다(연결이 아직 끝난 게 아님).
    - 연결에 성공한 뒤에도, **새 세션을 받기 전까지는 토큰에 `is_anonymous: true`가
      그대로 남아 있습니다.** 그래서 3단계(화면 작업)에서 연결이 끝나면 세션을 명시적으로
      갱신(refresh)해야 하고, 그렇게 하지 않으면 여전히 "익명"으로 취급돼서 코스 랭킹에
      기록을 올릴 수 없습니다(6절의 `records` 차단 정책 때문).
    - 사전에 "존재 여부"를 조용히 알려주는 별도 엔드포인트는 없습니다(연결을 실제로
      시도했을 때만 422/`email_exists`로 충돌 여부를 알 수 있습니다) — 그래서 동료가
      확정한 화면 순서("이 메일로 로그인할까요?" 확인 → 로그인 시도 → 성공하면 옛(곧
      버려질) 익명 세션의 토큰을 따로 들고 있다가 그걸로 `crew_leave` 호출)가 이 전제와
      맞는 흐름입니다. 기존 계정으로 로그인하면 활성 세션 자체가 바뀌므로, "나가기"를
      부를 땐 로그인 직전에 따로 보관해둔 옛 토큰을 써야 합니다.
- **익명 사용자도 Postgres 역할은 `authenticated`이고, JWT에 `is_anonymous: true`
  클레임만 붙습니다.** 그래서 "authenticated에게만 실행 권한"을 준 함수는 익명 사용자도
  그대로 호출할 수 있습니다 — 익명을 걸러야 하는 곳(이번 작업에서는 `records`만)은 반드시
  `is_anonymous` 클레임을 직접 확인해야 합니다.
- **악용 방지는 기본적으로 IP당 시간당 속도 제한(기본 30회/시간, 대시보드에서 조정
  가능)이 있습니다.** 크루원 여러 명이 같은 와이파이(예: 러닝 모임 현장)에서 한꺼번에
  익명으로 참여하면 이 제한에 걸릴 수 있는 실제 위험이 있습니다 — 429 에러가 났을 때
  사용자에게 보여줄 문구는 3단계(화면 작업)에서 정할 몫이고, 여기서는 이 제한이 존재한다는
  사실만 기록해 둡니다.
- **자동 정리 기능은 없습니다.** 공식 가이드의 "30일 지난 익명 계정을 지우는" SQL 예시는
  **생성일만 보고 지우기 때문에 TRACK에는 그대로 쓰면 안 됩니다** — 크루에 계속 속해서
  쓰고 있는 익명 리더/멤버까지 지워버릴 수 있습니다. 이번 릴리스에서는 **익명 계정 자동
  정리를 구현하지 않습니다.** 나중에 구현한다면 최소한 "지금 크루에 속해 있는 사람은
  제외"하는 조건이 반드시 필요합니다.
- 참고 링크:
  - https://supabase.com/docs/guides/auth/auth-anonymous
  - https://supabase.com/docs/guides/auth/rate-limits
  - https://supabase.com/docs/guides/troubleshooting/security-of-anonymous-sign-ins-iOrGCL
  - https://supabase.com/docs/guides/auth/auth-anonymous/convert
  - https://supabase.com/docs/guides/auth/auth-anonymous/access-control

## 8. 아직 하지 않은 것 (사용자 승인 전까지)

- 운영 Supabase(`rjotjnmdlhsiqrvkzgkr`)에 이 마이그레이션 적용
- 익명 로그인 켜기
- `main` 브랜치 머지 / 프로덕션 배포
- 익명→메일 계정 연결 충돌 시 "로그인 전 확인창 + 로그인 후 crew_leave" 흐름의 실제
  화면/클라이언트 구현(3단계)
- 익명 계정 자동 정리(스케줄 작업) 설정
- `profiles.nickname`에 글자종류 CHECK를 DB에도 추가할지 결정(기존 테이블 전체에 영향을
  주는 결정이라 이번 범위에서 임의로 정하지 않음 — 크루에서 새로 만드는 닉네임만 2절처럼
  서버에서 따로 검증함)

## 9. 돌려보는 법

```bash
# 로컬 Postgres 16(소켓: /tmp/pgtest/sock, 포트 5544)이 떠 있다고 가정
psql -h /tmp/pgtest/sock -p 5544 -U postgres -c "drop database if exists crewtest; create database crewtest;"
psql -h /tmp/pgtest/sock -p 5544 -U postgres -d crewtest -v ON_ERROR_STOP=1 -f supabase/tests/00_stub_supabase.sql
psql -h /tmp/pgtest/sock -p 5544 -U postgres -d crewtest -v ON_ERROR_STOP=1 -f supabase/migrations/20261227_crew_schema.sql

# 권한/RLS 테스트 — 기대와 다르면 즉시 비정상 종료(exit != 0)
psql -h /tmp/pgtest/sock -p 5544 -U postgres -d crewtest -v ON_ERROR_STOP=1 -f supabase/tests/01_permission_tests.sql

# 동시성 + 롤백/재적용 테스트 — 마지막 줄이 "모두 통과"이고 종료 코드 0인지 확인
PGHOST=/tmp/pgtest/sock PGPORT=5544 PGDATABASE=crewtest bash supabase/tests/02_concurrency_tests.sh
```

자세한 설명은 각 SQL 파일의 주석에 있습니다.

/** 크루 기능 — 서버 연결 코드. 화면은 crewClient.ts(실제/가짜를 한 곳에서 고름)를 통해
 * 이 모듈을 씁니다 — 여기 있는 함수는 "실제 서버를 이렇게 부른다"는 구현이고, 화면이
 * 직접 import하지 않습니다. supabase/docs/crew-server.md의 설계를 그대로 따릅니다. */
import { addD, iso, parseD } from "./date";
import { computeTier, type Gender, type Run } from "./tier";
import type { AuthState, EmailLinkSent } from "./storage";
import {
  SB_KEY, ensureToken, forceRefreshToken, getUserIsAnonymous, jwtClaims, sbHead, sbJson, sbUrl, setSession,
  type EnsureTokenReason, type EnsureTokenResult,
} from "./supabase";

/* ============================================================
 * 0. 크루 기능 스위치 — 기본 꺼짐.
 * ============================================================
 * 운영 Supabase(rjotjnmdlhsiqrvkzgkr)에는 크루 함수도 익명 로그인도 아직 없습니다.
 * 꺼져 있으면(기본값) 랭킹 탭은 지금 모습 그대로고, 이 파일의 함수는 어디서도 호출되면
 * 안 됩니다 — 호출하는 쪽(화면/AppContext)이 이 플래그를 먼저 확인해야 합니다.
 * localStorage의 "track_crew_on"을 "1"로 두면 켜집니다(배포 코드 수정 없이 검수/시험용으로
 * 켜고 끌 수 있어야 해서 상수가 아니라 호출할 때마다 확인하는 함수로 둡니다). */
export const CREW_FEATURE_KEY = "track_crew_on";
export function isCrewFeatureOn(): boolean {
  try {
    return localStorage.getItem(CREW_FEATURE_KEY) === "1";
  } catch {
    return false;
  }
}

/** 운영 킬스위치 — 운영 Supabase(rjotjnmdlhsiqrvkzgkr)에 크루 함수도 익명 로그인도 아직
 * 없으므로, 사용자가 운영 적용을 승인하기 전까지는 반드시 false로 둡니다. track_crew_on을
 * 켜서 화면을 검수하더라도 이 값이 false면 crewClient.ts가 항상 가짜 서버만 쓰게 해서,
 * 스위치를 잘못 켜고 배포해도 운영으로 요청이 나가지 않습니다.
 * import.meta.env.MODE는 주소나 localStorage로 바꿀 수 없는, vite 빌드 때 정해지는 값이라
 * 배포되는 코드에 런타임 스위치를 넣지 않고도 "실제 서버 코드(crew.ts)를 fetch만 가짜로
 * 막고 시험하는" e2e 전용 빌드를 따로 만들 수 있습니다(D3 재검수 "시험" 요청 —
 * npm run build:e2e-real, playwright.e2e-real.config.ts). 일반 빌드/개발/유닛테스트는
 * 전부 "e2e-real"이 아니므로 늘 false입니다. */
export const CREW_SERVER_READY = import.meta.env.MODE === "e2e-real";

/** 주소에 ?crewDemo=<시나리오>가 있으면 그 값을 돌려줍니다 — track_crew_on이 켜져 있을
 * 때만 동작합니다(꺼져 있으면 아무나 주소만으로 가짜 크루 화면을 열 수 있으면 안 되므로).
 * 켜져 있으면, 실제 서버 대신 crewFake.ts의 같은 이름 시나리오를 그 화면에 바로 띄우는 데
 * crewClient.ts가 씁니다(검수용으로 가짜 서버의 각 상태를 주소만으로 바로 열어보기 위함). */
export function getCrewDemoScenario(): string | null {
  if (!isCrewFeatureOn()) return null;
  try {
    if (typeof location === "undefined") return null;
    return new URLSearchParams(location.search).get("crewDemo");
  } catch {
    return null;
  }
}

/** 주소의 ?crewFault=offline|rate_limited|server|slow|offline_after_first — 연결 문제를
 * 가짜 서버에서 흉내내기 위한 설정. 역시 track_crew_on이 켜져 있을 때만 동작합니다.
 * offline_after_first는 "처음 한 번은 받고 그다음부터 끊김" — "마지막으로 받은 크루 정보"
 * 띠(받아 둔 데이터 + 지금은 오프라인)를 검수용으로 재현하기 위한 값입니다. */
export const CREW_DEMO_FAULTS = [
  "offline", "rate_limited", "server", "slow", "offline_after_first",
  "join_rate_limited", "join_server", "report_server",
  // D3(메일 연결) 전용 — linkEmailToAnonymous에서만 쓰입니다(report_server와 같은 방식의
  // 전용값). "이미 쓰는 메일"은 공용 offline/rate_limited/server로는 흉내낼 수 없어 새로
  // 추가했고, "옛 크루 나가기 실패"는 crew_leave 자체가 아니라 그 재로그인 정리 단계에서만
  // 읽는 값이라 crewFake.ts의 다른 호출에는 영향이 없습니다.
  "email_exists", "relink_leave_fail",
] as const;
export type CrewDemoFault = (typeof CREW_DEMO_FAULTS)[number] | null;
export function getCrewDemoFault(): CrewDemoFault {
  if (!isCrewFeatureOn()) return null;
  try {
    if (typeof location === "undefined") return null;
    const v = new URLSearchParams(location.search).get("crewFault");
    return (CREW_DEMO_FAULTS as readonly string[]).includes(v || "") ? (v as CrewDemoFault) : null;
  } catch {
    return null;
  }
}

/** 주소의 ?crewNick=<닉네임> — "이미 닉네임을 정한 사람"으로 크루 화면을 열어보기 위한
 * 값입니다(검수 피드백: 주소만으로 그 상태를 열 수 있어야 함). crewClient.ensureCrewDemoReady가
 * 이 값을 읽어 AppContext가 A.nick에 반영하게 합니다(가짜 세션이라 저장소에는 안 남음). */
export function getCrewDemoNick(): string | null {
  if (!isCrewFeatureOn()) return null;
  try {
    if (typeof location === "undefined") return null;
    return new URLSearchParams(location.search).get("crewNick");
  } catch {
    return null;
  }
}

/** 주소의 ?crewLinkConfirmed=1 — "메일의 링크를 이미 눌렀다"를 가짜 서버에서 흉내내는
 * 값(D3). 가짜 세션의 강제 새로고침(crewFakeForceRefresh)이 이 값을 볼 때만 is_anonymous를
 * false로 바꿔 돌려줍니다 — 없으면(기본값) "아직 안 눌렀다"로 계속 익명을 유지합니다. */
export function getCrewLinkConfirmed(): boolean {
  if (!isCrewFeatureOn()) return false;
  try {
    if (typeof location === "undefined") return false;
    return new URLSearchParams(location.search).get("crewLinkConfirmed") === "1";
  } catch {
    return false;
  }
}

/** 서버와 똑같이 센 글자 수 — 코드포인트 기준(이모지 등 surrogate pair를 1자로 셈). JS의
 * .length는 그런 문자를 2자로 세서 서버(postgres char_length, 코드포인트 기준)와 어긋납니다.
 * 크루 이름 글자 수 제한(2~16자)과 화면의 "n/16" 표시 둘 다 이 함수로 세야 합니다. */
export function codePointLength(s: string): number {
  return [...s].length;
}

/** 크루 이름 글자 수·금지 문자 검사 — 서버(crewRename/crewCreate RPC)가 던지는 에러와
 * 같은 규칙을 화면에서 입력하는 동안 바로 보여주기 위해 둡니다. 가짜 서버(crewFake.ts)도
 * 같은 함수를 씁니다 — 규칙이 둘로 갈라지지 않게. */
export function crewNameError(name: string): "crew_name_length" | "crew_name_invalid" | null {
  const v = name.trim();
  const len = codePointLength(v);
  if (len < 2 || len > 16) return "crew_name_length";
  if (/[\x00-\x1f\x7f]/.test(v) || /[\u200b-\u200f\u2060\ufeff]/.test(v)) return "crew_name_invalid";
  return null;
}
/** 닉네임 규칙 검사 — crewNameError와 같은 이유로 공유. */
export function crewNicknameError(nick: string): "nickname_invalid" | null {
  return /^[가-힣a-zA-Z0-9]{2,12}$/.test(nick) ? null : "nickname_invalid";
}

/* ============================================================
 * 1. 에러 코드 — 서버가 raise exception으로 던지는 코드 이름 그대로.
 * ============================================================ */
export const CREW_ERROR_CODES = [
  "auth_required",
  "already_in_crew",
  "invite_invalid",
  "crew_full",
  "nickname_invalid",
  "nickname_taken",
  "crew_name_length",
  "crew_name_invalid",
  "leader_only",
  "not_a_member",
  "crew_not_found",
  "tier_until_required",
  "tier_until_too_far",
  "cannot_kick_self",
] as const;
export type KnownCrewErrorCode = (typeof CREW_ERROR_CODES)[number];
/** 서버(SQL) 에러가 아니라 "연결 자체가 문제"인 경우 — 끊겼거나(offline), 너무 자주 불러서
 * 막혔거나(rate_limited), 서버가 일시적으로 탈이 났을 때(server). 이 셋은 로그인이 풀린 게
 * 아니므로 auth_required와 분명히 구분합니다(SPEC 8의 인터넷 끊김 띠는 offline일 때만). */
export const CREW_TRANSPORT_CODES = ["offline", "rate_limited", "server"] as const;
export type CrewTransportCode = (typeof CREW_TRANSPORT_CODES)[number];
export type CrewErrorCode = KnownCrewErrorCode | CrewTransportCode | "unknown";

/** PostgREST가 `raise exception 'code'`를 그대로 message에 담아 돌려주므로(sbJson이 그
 * message로 Error를 던짐), 알려진 코드 중 하나와 정확히 같을 때만 그 코드로 인식합니다.
 * 네트워크 에러 등 다른 모든 실패는 "unknown"으로 — 화면에서 "잠시 후 다시 시도해 주세요"류의
 * 일반 문구로 처리합니다(영어 코드를 그대로 보여주면 안 되므로). */
export function crewErrorCode(err: unknown): CrewErrorCode {
  const m = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  if ((CREW_ERROR_CODES as readonly string[]).includes(m)) return m as CrewErrorCode;
  if ((CREW_TRANSPORT_CODES as readonly string[]).includes(m)) return m as CrewErrorCode;
  return "unknown";
}

function ensureTokenReasonToCrewError(reason: EnsureTokenReason | undefined): string {
  if (reason === "offline") return "offline";
  if (reason === "rate_limited") return "rate_limited";
  if (reason === "server") return "server";
  return "auth_required"; // "invalid" | "no_session" — 둘 다 "다시 로그인 필요".
}

/* ============================================================
 * 2. RPC 호출
 * ============================================================ */
/** 실제 RPC 응답(상태코드)을 에러 종류로 분류 — 429/5xx는 세션 문제가 아니라 연결 문제라
 * 반드시 auth_required와 구분해야 합니다. fetch 자체가 실패하면(네트워크 끊김) offline. */
function crewHandleResponse(res: Response): Promise<any> {
  if (res.status === 429) return Promise.reject(new Error("rate_limited"));
  if (res.status >= 500) return Promise.reject(new Error("server"));
  return sbJson(res);
}
function crewFetch(url: string, init: RequestInit): Promise<any> {
  return fetch(url, init).then(crewHandleResponse, () => Promise.reject(new Error("offline")));
}

function crewRpc<T>(fn: string, A: AuthState, params: Record<string, unknown>): Promise<T> {
  return ensureToken(A).then(({ ok, A: a2, reason }) => {
    if (!ok) return Promise.reject(new Error(ensureTokenReasonToCrewError(reason)));
    return crewFetch(sbUrl("/rest/v1/rpc/" + fn), {
      method: "POST",
      headers: sbHead(a2, true),
      body: JSON.stringify(params),
    });
  });
}

/** crew_preview만 토큰 없이(anon 역할) 부릅니다 — 참여 전 미리보기용. */
function crewRpcAnon<T>(fn: string, params: Record<string, unknown>): Promise<T> {
  return crewFetch(sbUrl("/rest/v1/rpc/" + fn), {
    method: "POST",
    headers: { apikey: SB_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
}

export interface CrewPreview {
  name: string;
  member_count: number;
}
/** 참여 전 미리보기 — 이름과 인원수만. 토큰이 틀렸으면(존재하지 않으면) null(서버는 0행을
 * 돌려줄 뿐 에러를 내지 않습니다 — "틀린 링크" 문구는 화면 쪽에서 null로 판단해서 보여줍니다). */
export function crewPreview(inviteToken: string): Promise<CrewPreview | null> {
  return crewRpcAnon<CrewPreview[]>("crew_preview", { p_invite_token: inviteToken }).then(
    (rows) => (rows && rows[0]) || null,
  );
}

export interface CrewMember {
  id: string;
  nickname: string;
  tier_name: string | null;
  resting: boolean;
  promoted_from: string | null;
  is_me: boolean;
  is_leader: boolean;
}
export interface CrewState {
  id: string;
  name: string;
  invite_token: string;
  next_leader_member_id: string | null;
  members: CrewMember[];
}
/** 화면이 필요로 하는 걸 전부 담은 유일한 읽기 경로. 크루가 없으면 null. */
export function crewGet(A: AuthState): Promise<CrewState | null> {
  return crewRpc<CrewState | null>("crew_get", A, {});
}

export interface CrewSummary {
  id: string;
  name: string;
  invite_token: string;
}
export function crewCreate(A: AuthState, name: string, nickname: string): Promise<CrewSummary> {
  return crewRpc<CrewSummary[]>("crew_create", A, { p_name: name.trim(), p_nickname: nickname }).then(
    (rows) => rows[0],
  );
}
export interface CrewJoinResult {
  id: string;
  name: string;
}
export function crewJoin(A: AuthState, inviteToken: string, nickname: string): Promise<CrewJoinResult> {
  return crewRpc<CrewJoinResult[]>("crew_join", A, {
    p_invite_token: inviteToken,
    p_nickname: nickname,
  }).then((rows) => rows[0]);
}
export function crewRename(A: AuthState, crewId: string, name: string): Promise<void> {
  return crewRpc<null>("crew_rename", A, { p_crew_id: crewId, p_name: name.trim() }).then(() => undefined);
}
/** 새 초대코드(uuid)를 돌려줍니다 — 옛 코드는 그 즉시 못 씀. */
export function crewRegenerateInvite(A: AuthState, crewId: string): Promise<string> {
  return crewRpc<string>("crew_regenerate_invite", A, { p_crew_id: crewId });
}
/** 티어 보고. 둘 다 null이면 비웁니다(기록을 전부 지운 경우). tierName이 있으면 tierUntil은
 * 반드시 같이 있어야 합니다(tierReportPayload가 그 모양으로 만들어 줍니다). */
export function crewSetTier(
  A: AuthState,
  crewId: string,
  tierName: string | null,
  tierUntil: string | null,
): Promise<void> {
  return crewRpc<null>("crew_set_tier", A, {
    p_crew_id: crewId,
    p_tier_name: tierName,
    p_tier_until: tierUntil,
  }).then(() => undefined);
}
/** 내보낸 뒤의 새 초대코드(uuid)를 돌려줍니다. */
export function crewKick(A: AuthState, crewId: string, memberId: string): Promise<string> {
  return crewRpc<string>("crew_kick", A, { p_crew_id: crewId, p_member_id: memberId });
}
export function crewLeave(A: AuthState, crewId: string): Promise<void> {
  return crewRpc<null>("crew_leave", A, { p_crew_id: crewId }).then(() => undefined);
}
export function crewDelete(A: AuthState, crewId: string): Promise<void> {
  return crewRpc<null>("crew_delete", A, { p_crew_id: crewId }).then(() => undefined);
}

/* ============================================================
 * 3. 익명 로그인 — 메일 없이 초대받아 들어온 사람용. "메일로 로그인"이 아니므로,
 * 코스 랭킹 화면 등에서는 로그아웃 상태처럼 보여야 합니다(screenStates.isLoggedOutForRanking).
 * ============================================================ */
/** 토큰의 is_anonymous 클레임으로 판단 — 세션이 실제 서버/가짜 서버 어느 쪽에서 왔든
 * 똑같이 동작합니다(가짜 세션도 같은 모양의 토큰을 만들어 둠, crewFake.ts 참고). */
export function isAnonymousSession(A: AuthState): boolean {
  if (!A.token) return false;
  return !!jwtClaims(A.token)?.is_anonymous;
}
export type SignInAnonymouslyResult =
  | { ok: true; A: AuthState }
  | { ok: false; reason: "offline" | "rate_limited" | "server" };
/** POST /auth/v1/signup를 빈 본문으로 부르면 Supabase가 익명 계정을 만듭니다(익명 로그인이
 * 켜져 있을 때만 — CREW_SERVER_READY가 true가 되기 전까지는 crewClient.ts가 이 함수를 아예
 * 부르지 않으므로, 운영에 아직 없어도 안전합니다). */
export async function signInAnonymously(): Promise<SignInAnonymouslyResult> {
  let res: Response;
  try {
    res = await fetch(sbUrl("/auth/v1/signup"), {
      method: "POST",
      headers: { apikey: SB_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({}),
    });
  } catch {
    return { ok: false, reason: "offline" };
  }
  if (res.status === 429) return { ok: false, reason: "rate_limited" };
  if (!res.ok) return { ok: false, reason: "server" };
  const j = await res.json().catch(() => null);
  if (!j || !j.access_token) return { ok: false, reason: "server" };
  return { ok: true, A: setSession({}, j) };
}

/** 메일 연결 결과 — signInAnonymously와 같은 non-throwing 모양(인증 자체의 상태 전환이라
 * crewRpc류의 "던지는" 관례 대신). email_exists는 이미 다른 계정이 쓰는 메일일 때만(422의
 * error_code/code가 정확히 그 값일 때만 — D3 재검수 3번). invalid_email은 주소 자체가
 * 틀렸을 때(validation_failed/email_address_invalid). */
export type LinkEmailResult =
  | { ok: true; A: AuthState }
  | { ok: false; reason: "email_exists" | "invalid_email" | "offline" | "rate_limited" | "server" | "auth_required" };

function ensureTokenReasonToLinkError(
  reason: EnsureTokenReason | undefined,
): "offline" | "rate_limited" | "server" | "auth_required" {
  if (reason === "offline") return "offline";
  if (reason === "rate_limited") return "rate_limited";
  if (reason === "server") return "server";
  return "auth_required";
}

/** GoTrue가 PUT /auth/v1/user에 422(또는 400)로 답할 때, 그 응답의 error_code(없으면 code)를
 * 보고 "이미 쓰는 메일"인지 "주소 자체가 틀림"인지 가립니다 — 둘 다 422로 올 수 있어서 상태
 * 코드만으로는 구분이 안 됩니다(D3 재검수 3번: validation_failed도 "이미 쓰는 메일" 확인
 * 창으로 잘못 뜨던 문제). 알 수 없는 코드는 "이미 쓰는 메일" 확인 창을 섣불리 띄우지 않도록
 * server(일반 오류 문구)로 둡니다. */
type LinkEmailErrorReason = Exclude<LinkEmailResult, { ok: true }>["reason"];
function classifyLinkEmailError(status: number, body: any): LinkEmailErrorReason {
  const code = (body && (body.error_code || body.code)) || "";
  if (status === 429) return "rate_limited";
  if (status === 422 || status === 400) {
    if (code === "email_exists") return "email_exists";
    if (code === "validation_failed" || code === "email_address_invalid") return "invalid_email";
    return "server";
  }
  return "server";
}

/** PUT /auth/v1/user { email } — 익명 세션에 메일을 "연결"합니다. 메일의 링크를 누르기
 * 전까지는 여전히 익명 세션입니다(이 호출은 메일을 보낼 뿐, 로그인 전환이 아님 — SPEC D3).
 * redirect_to를 sendMagicLink와 같은 모양으로 넣어야 메일의 링크가 이 앱으로 돌아옵니다
 * (D3 재검수 7번 — 코드로만 확인된 누락, redirect_to가 없으면 GoTrue 기본값/오류 페이지로
 * 갈 수 있음). */
export function linkEmailToAnonymous(A: AuthState, email: string): Promise<LinkEmailResult> {
  return ensureToken(A).then(({ ok, A: a2, reason }) => {
    if (!ok) return { ok: false, reason: ensureTokenReasonToLinkError(reason) };
    const back = location.origin + location.pathname;
    return fetch(sbUrl("/auth/v1/user?redirect_to=" + encodeURIComponent(back)), {
      method: "PUT",
      headers: sbHead(a2, true),
      body: JSON.stringify({ email }),
    }).then(
      (res): Promise<LinkEmailResult> | LinkEmailResult => {
        if (res.ok) return { ok: true, A: a2 };
        return res.json().catch(() => null).then((j) => ({ ok: false, reason: classifyLinkEmailError(res.status, j) }));
      },
      (): LinkEmailResult => ({ ok: false, reason: "offline" }),
    );
  });
}

/** 메일 연결(링크)을 보낸 지 24시간이 지나지 않았는지 — 이 안에서만 앱으로 돌아올 때마다
 * 서버에 확인합니다(D3 재검수 2번: 메일을 보낸 적이 없어도 돌아올 때마다 갱신 토큰을 쓰던
 * 문제). uid가 다르면(다른 계정) 그 표시는 이 사람 것이 아니므로 무시합니다. */
export function emailLinkSentRecently(sent: EmailLinkSent | null, uid: string, now: number): boolean {
  return !!sent && sent.uid === uid && now - sent.sentAt < 24 * 3600 * 1000;
}

export type CheckEmailLinkResult = { ok: true; A: AuthState; confirmed: boolean } | { ok: false };
/** 앱으로 돌아왔을 때(visibilitychange) "메일의 링크를 눌렀는지" 확인하는 실제 구현(D3
 * 재검수 2번, 재재검수 1번) — 갱신 토큰을 바로 쓰지 않고, 먼저 GET /auth/v1/user로 서버가
 * 보는 지금의 is_anonymous를 묻습니다. 아직 익명이면(아직 안 눌렀음) 갱신 없이 조용히
 * 끝냅니다 — 여기서 갱신까지 하면 "앱으로 돌아올 때마다" 매번 갱신 토큰을 소모하게 됩니다.
 * 이미 아니게 됐으면(눌렀음) 그때만 한 번 갱신해서, 화면이 쓸 새 access token(갱신된
 * is_anonymous 클레임)을 받아 둡니다.
 * GET 전에 ensureToken을 먼저 불러, 액세스 토큰이 실제로 만료됐을 때는(예: 1시간 넘게 앱을
 * 안 떠난 경우) 그 김에 한 번 갱신해 둡니다 — 안 그러면 만료된 토큰으로 GET을 불러 401만
 * 받고, 더 해 볼 수 있는 게 없어서 "아직 안 눌렀음"으로 잘못 봅니다. 그 갱신 결과가 이미
 * 익명이 아니면(갱신된 refresh 토큰 자체가 새 계정 걸로 바뀌어 있던 경우) GET 없이 바로
 * 연결 완료로 봅니다. ensureToken이 "아직 안 가까움"으로 보고 넘어갔는데도(시계 오차 등)
 * GET이 401을 주면, 그때 한 번만 강제로 더 갱신해서 그 새 토큰으로 판단합니다(GET을 한 번
 * 더 부르지 않음 — 그러면 또 401을 받을 수 있는 똑같은 토큰으로 묻는 셈이라 의미가 없음).
 * GET 실패가 401이 아니면(5xx, 네트워크 끊김 등) 갱신하지 않고 그냥 "아직 모름"으로 조용히
 * 끝냅니다(D3 재재검수) — 안 그러면 서버가 잠깐 아플 때마다, 또는 인터넷이 없을 때마다
 * 앱으로 돌아올 때 갱신 토큰을 쓰게 돼, 토큰이 한 번만 쓰이는 Supabase 세션이 끊길 수
 * 있습니다. */
export async function checkEmailLinkConfirmed(A: AuthState): Promise<CheckEmailLinkResult> {
  const ensured: EnsureTokenResult = await ensureToken(A);
  if (!ensured.ok) return { ok: false };
  if (!isAnonymousSession(ensured.A)) return { ok: true, A: ensured.A, confirmed: true };
  const r = await getUserIsAnonymous(ensured.A);
  if (!r.ok) {
    if (r.status !== 401) return { ok: true, A: ensured.A, confirmed: false };
    const ref: EnsureTokenResult = await forceRefreshToken(ensured.A);
    if (!ref.ok) return { ok: false };
    return { ok: true, A: ref.A, confirmed: !isAnonymousSession(ref.A) };
  }
  if (!r.isAnonymous) {
    const ref: EnsureTokenResult = await forceRefreshToken(ensured.A);
    if (!ref.ok) return { ok: false };
    return { ok: true, A: ref.A, confirmed: true };
  }
  return { ok: true, A: ensured.A, confirmed: false };
}

/** 재로그인(기존 계정으로) 뒤, 옛 익명 세션으로 crew_leave를 부를지 — uid가 실제로 바뀌었고
 * (메일의 링크를 눌러 새 로그인이 끝났다는 뜻) 지금 세션이 더는 익명이 아닐 때만입니다.
 * 아직 같은 uid면(링크를 안 눌렀으면) 섣불리 옛 크루에서 내보내면 안 됩니다. */
export function shouldCleanupOldAnonCrew(
  pendingOldUid: string | undefined,
  currentUid: string | undefined,
  currentIsAnonymous: boolean,
): boolean {
  return !!pendingOldUid && !!currentUid && currentUid !== pendingOldUid && !currentIsAnonymous;
}

/** 쌓아 둔 옛 세션이 사실 "자기 자신"일 때(같은 uid가 메일 연결을 마쳐 더는 익명이 아니게
 * 된 경우) — 나갈 대상이 아니라 그대로 둬야 하므로, 이때는 쌓아 둔 값을 지우기만 하고
 * crew_leave는 부르지 않습니다(D3 재검수 6번: 전엔 이 경우를 안 다뤄서 나중에 다른 계정으로
 * 로그인했을 때 엉뚱하게 그 계정이 나가게 될 수 있었음). */
export function shouldClearSelfConfirmedPendingLeave(
  pendingOldUid: string | undefined,
  currentUid: string | undefined,
  currentIsAnonymous: boolean,
): boolean {
  return !!pendingOldUid && !!currentUid && !currentIsAnonymous && currentUid === pendingOldUid;
}

/** 쌓아 둔 옛 크루 나가기를 지금 자리에 둘지(retry) 지울지(clear) — 인터넷 끊김/429/5xx는
 * 연결 문제일 뿐이라 다음 실행 때 다시 시도하고, 그 외(성공, 이미 멤버가 아님, 크루 없음,
 * 세션 만료)는 더 할 일이 없어 지웁니다(D3 재검수 5번). crew_get/crew_leave 둘 다 같은
 * 코드 체계(CrewErrorCode)를 쓰므로 이 함수 하나로 both 단계를 판단합니다. */
export function pendingAnonCleanupOutcome(code: "success" | CrewErrorCode): "retry" | "clear" {
  if (code === "offline" || code === "rate_limited" || code === "server") return "retry";
  return "clear";
}

/** 쌓아 둔 옛 크루 나가기를 얼마나 오래 재시도할지 — firstAttemptAt부터 7일이 지나면
 * 더는 시도하지 않고 지웁니다(D3 재검수 5번, 영영 안 지워지는 일을 막는 안전장치). */
export function isPendingAnonLeaveExpired(firstAttemptAt: number, now: number): boolean {
  return now - firstAttemptAt > 7 * 24 * 3600 * 1000;
}

/** 크루 화면의 "메일을 연결해 두세요" 상자를 보여줄지(SPEC v1.4 §6) — 익명 사용자이고,
 * "나중에"로 숨긴 기간(14일)이 아직 안 지났으면 숨깁니다. 메일이 연결된 사람(익명이 아닌
 * 사람)에게는 애초에 안 보여야 하고, "다음 할 일" 상자가 떠 있으면 그게 우선이라 이 둘의
 * 조율은 호출하는 쪽(CrewScreen)이 맡습니다. */
export function emailLinkBoxVisible(isAnonymous: boolean, snoozedUntil: string | undefined, today: string): boolean {
  if (!isAnonymous) return false;
  return !snoozedUntil || today >= snoozedUntil;
}

/* ============================================================
 * 4. 티어 보고 — computeTier → crew_set_tier로 보낼 값 계산 + 다시 보낼지 판단.
 * ============================================================ */
export interface TierReportPayload {
  tier_name: string | null;
  tier_until: string | null;
}
/** computeTier의 grade 이름과 "lastDate + 55일"을 crew_set_tier로 보낼 모양으로 만듭니다.
 * 티어가 없으면 둘 다 null(크루 서버의 "티어 비우기"와 그대로 대응). */
export function tierReportPayload(
  runs: Run[],
  tierGender: Gender | "" | undefined,
  tierBirthYear: number | undefined,
): TierReportPayload {
  const t = computeTier(runs, tierGender, tierBirthYear);
  if (!t) return { tier_name: null, tier_until: null };
  return { tier_name: t.grade.name, tier_until: iso(addD(parseD(t.lastDate), 55)) };
}

export interface TierReportState {
  /** 어느 크루에 보낸 보고인지 — 크루를 나가고 다른 크루에 들어가면 이전 기록이 같은
   * 값이어도 새 크루엔 아직 전달되지 않았으므로 반드시 다시 보내야 합니다. */
  crew_id: string;
  tier_name: string | null;
  tier_until: string | null;
  /** 마지막으로 보낸 때의 한국 시간 기준 "YYYY-MM"(date.ts의 kstMonth) — 값이 같아도 달이
   * 바뀌면 한 번은 다시 보내야 크루 서버의 이번 달 승급 계산이 어긋나지 않습니다. */
  reportedMonth: string;
}
/** 지난번 보고 상태와 비교해 다시 보내야 하는지. 크루에 막 들어갔을 때·다른 크루로
 * 옮겼을 때(prev 없음/crew_id 다름), 값이 달라졌을 때, 또는 같은 값이라도 보고한 달이
 * 바뀌었을 때(currentMonth는 kstMonth()로 구한 값을 넘겨주세요) true. */
export function shouldReportTier(
  prev: TierReportState | undefined,
  next: TierReportPayload,
  crewId: string,
  currentMonth: string,
): boolean {
  if (!prev || prev.crew_id !== crewId) return true;
  if (prev.tier_name !== next.tier_name || prev.tier_until !== next.tier_until) return true;
  if (prev.reportedMonth !== currentMonth) return true;
  return false;
}

/** 실패한 보고 시도 — 성공과 달리 uid는 여기 안 넣습니다(호출하는 쪽이 메모리에만 두고
 * uid가 바뀌면 그냥 버리므로). crew_id/tier_name/tier_until/reportedMonth가 전부 같은
 * 시도는 "같은 실패"로 보고 다시 보내지 않습니다(D1 재검수 피드백: 서버가 계속 아프면
 * 모든 사용자가 계속 두드리는 문제). */
export interface TierReportAttempt {
  crew_id: string;
  tier_name: string | null;
  tier_until: string | null;
  reportedMonth: string;
}
function sameAttempt(a: TierReportAttempt | undefined, next: TierReportPayload, crewId: string, month: string): boolean {
  return !!a && a.crew_id === crewId && a.tier_name === next.tier_name
    && a.tier_until === next.tier_until && a.reportedMonth === month;
}

/** 보고를 실제로 보낼지 최종 결정하는 순수 함수(D1 재검수 피드백) — AppContext의 effect가
 * 뭘 하든 이 함수 하나로 좁혀서, "같은 보고가 반복된다" 같은 버그를 표 테스트로 잡습니다.
 * - prev: 지난번 "성공"한 보고(uid별로 저장된 값).
 * - lastFailed: 지난번 "실패"한 시도(메모리에만 둠, 앱을 새로 열거나 재연결하면 비워짐).
 * - serverTierName: 서버가 지금 보여주는 내 tier_name. 바로 전 성공 응답보다 나중에 받은
 *   값이라고 확신할 수 있을 때만 넘기고, 확신할 수 없으면(성공 응답 직후 아직 다시 받기
 *   전처럼) undefined를 넘겨서 "모름"으로 취급하게 하세요 — 아니면 옛 값과 비교해서
 *   "성공했는데 다시 보냄" 버그가 납니다.
 * - storageReadFailed: 기록 저장소를 못 읽었으면(깨진 JSON 등) 무조건 false. */
export function decideTierReport(args: {
  prev: TierReportState | undefined;
  lastFailed: TierReportAttempt | undefined;
  next: TierReportPayload;
  crewId: string;
  currentMonth: string;
  serverTierName: string | null | undefined;
  storageReadFailed: boolean;
}): boolean {
  const { prev, lastFailed, next, crewId, currentMonth, serverTierName, storageReadFailed } = args;
  if (storageReadFailed) return false;
  if (sameAttempt(lastFailed, next, crewId, currentMonth)) return false;
  const byPrev = shouldReportTier(prev, next, crewId, currentMonth);
  const byServerMismatch = serverTierName !== undefined && serverTierName !== next.tier_name;
  if (!byPrev && !byServerMismatch) return false;
  if (next.tier_name === null) {
    if (!prev) return false; // 이 기기에서 보고한 적 없으면(새 기기 등) 비우는 보고는 안 보냄
    if (serverTierName === null) return false; // 서버에 이미 없으면 보낼 필요 없음
  }
  return true;
}

/** ?crewReport=1 주소 값 자체가 켜져 있는지만 봅니다 — 실제 서버에서는 이 값과 상관없이
 * 항상 보고해야 하므로(검수 피드백 1번), 이 함수를 직접 쓰지 말고 crewClient.ts의
 * shouldAttemptTierReport()를 쓰세요. 이 값은 가짜(검수용) 서버에서만 필요합니다 — 기본은
 * 꺼둬서 검수용 가짜 시나리오의 티어 값이 실제 보고 로직 때문에 덮이지 않게 합니다.
 * track_crew_on이 꺼져 있으면(크루 기능 자체가 없음) 항상 false. */
export function isTierReportOn(): boolean {
  if (!isCrewFeatureOn()) return false;
  try {
    if (typeof location === "undefined") return false;
    return new URLSearchParams(location.search).get("crewReport") === "1";
  } catch {
    return false;
  }
}

/** 마지막으로 보고에 성공한 상태 — uid별로 하나만 저장합니다(성공했을 때만 씀). 로그인한
 * 사람이 바뀌면 이전 uid로 저장된 값은 그냥 안 읽히고(아래 load가 uid를 비교), 다음 보고
 * 때 그 값으로 덮어써집니다 — 가짜 상태가 새 사람에게 영향을 주는 일은 없습니다. */
export const CREW_REPORT_KEY = "track_crew_report_v1";
interface StoredTierReport {
  uid: string;
  state: TierReportState;
}
export function loadTierReportState(uid: string): TierReportState | undefined {
  try {
    const raw = localStorage.getItem(CREW_REPORT_KEY);
    if (!raw) return undefined;
    const parsed: StoredTierReport = JSON.parse(raw);
    return parsed.uid === uid ? parsed.state : undefined;
  } catch {
    return undefined;
  }
}
export function saveTierReportState(uid: string, state: TierReportState): void {
  try {
    localStorage.setItem(CREW_REPORT_KEY, JSON.stringify({ uid, state }));
  } catch {
    /* ignore */
  }
}
/** 크루에서 나가거나(not_a_member/crew_not_found) 쓰지 않을 때 지웁니다. */
export function clearTierReportState(): void {
  try {
    localStorage.removeItem(CREW_REPORT_KEY);
  } catch {
    /* ignore */
  }
}

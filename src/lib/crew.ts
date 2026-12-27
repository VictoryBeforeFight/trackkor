/** 크루 기능 — 서버 연결 코드(3단계 A묶음). 화면(B~D묶음)은 이 모듈만 통해 크루 서버를
 * 부릅니다. supabase/docs/crew-server.md의 설계를 그대로 따릅니다. */
import { addD, iso, parseD } from "./date";
import { computeTier, type Gender, type Run } from "./tier";
import type { AuthState } from "./storage";
import { SB_KEY, ensureToken, sbHead, sbJson, sbUrl } from "./supabase";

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

/** 주소에 ?crewDemo=<시나리오>가 있으면 그 값을 돌려줍니다 — 화면이 생기는 B묶음부터, 이
 * 값이 있으면 실제 서버 대신 crewFake.ts의 같은 이름 시나리오를 그 화면에 바로 띄우는 데
 * 씁니다(검수용으로 가짜 서버의 각 상태를 주소만으로 바로 열어보기 위함). */
export function getCrewDemoScenario(): string | null {
  try {
    if (typeof location === "undefined") return null;
    return new URLSearchParams(location.search).get("crewDemo");
  } catch {
    return null;
  }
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
export type CrewErrorCode = KnownCrewErrorCode | "unknown";

/** PostgREST가 `raise exception 'code'`를 그대로 message에 담아 돌려주므로(sbJson이 그
 * message로 Error를 던짐), 알려진 코드 중 하나와 정확히 같을 때만 그 코드로 인식합니다.
 * 네트워크 에러 등 다른 모든 실패는 "unknown"으로 — 화면에서 "잠시 후 다시 시도해 주세요"류의
 * 일반 문구로 처리합니다(영어 코드를 그대로 보여주면 안 되므로). */
export function crewErrorCode(err: unknown): CrewErrorCode {
  const m = err instanceof Error ? err.message : typeof err === "string" ? err : "";
  return (CREW_ERROR_CODES as readonly string[]).includes(m) ? (m as CrewErrorCode) : "unknown";
}

/* ============================================================
 * 2. RPC 호출
 * ============================================================ */
function crewRpc<T>(fn: string, A: AuthState, params: Record<string, unknown>): Promise<T> {
  return ensureToken(A).then(({ ok, A: a2 }) => {
    if (!ok) return Promise.reject(new Error("auth_required"));
    return fetch(sbUrl("/rest/v1/rpc/" + fn), {
      method: "POST",
      headers: sbHead(a2, true),
      body: JSON.stringify(params),
    }).then(sbJson);
  });
}

/** crew_preview만 토큰 없이(anon 역할) 부릅니다 — 참여 전 미리보기용. */
function crewRpcAnon<T>(fn: string, params: Record<string, unknown>): Promise<T> {
  return fetch(sbUrl("/rest/v1/rpc/" + fn), {
    method: "POST",
    headers: { apikey: SB_KEY, "Content-Type": "application/json" },
    body: JSON.stringify(params),
  }).then(sbJson);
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
  return crewRpc<CrewSummary[]>("crew_create", A, { p_name: name, p_nickname: nickname }).then(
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
  return crewRpc<null>("crew_rename", A, { p_crew_id: crewId, p_name: name }).then(() => undefined);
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
 * 3. 티어 보고 — computeTier → crew_set_tier로 보낼 값 계산 + 다시 보낼지 판단.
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
  tier_name: string | null;
  tier_until: string | null;
  /** 마지막으로 보낸 때의 한국 시간 기준 "YYYY-MM" — 값이 같아도 달이 바뀌면 한 번은
   * 다시 보내야 크루 서버의 이번 달 승급 계산이 어긋나지 않습니다. */
  reportedMonth: string;
}
/** 지난번 보고 상태와 비교해 다시 보내야 하는지. 크루에 막 들어갔을 때(prev 없음), 값이
 * 달라졌을 때, 또는 같은 값이라도 보고한 달이 바뀌었을 때 true. */
export function shouldReportTier(
  prev: TierReportState | undefined,
  next: TierReportPayload,
  currentMonth: string,
): boolean {
  if (!prev) return true;
  if (prev.tier_name !== next.tier_name || prev.tier_until !== next.tier_until) return true;
  if (prev.reportedMonth !== currentMonth) return true;
  return false;
}

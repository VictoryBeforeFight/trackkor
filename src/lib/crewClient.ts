/** 화면은 실제 크루 서버인지 가짜(검수용)인지 몰라도 되게, 이 모듈 하나만 부릅니다.
 * 실제/가짜 중 어느 쪽을 쓸지는 crewBackendMode() 한 곳에서만 정합니다 — 화면이나 개별
 * 함수마다 흩어져서 판단하면 스위치 하나를 깜빡했을 때 운영으로 요청이 샐 수 있어서입니다
 * (A묶음 검수 3번 피드백). track_crew_on이 꺼져 있거나 CREW_SERVER_READY가 false면
 * (지금은 항상 false) 무조건 가짜 서버를 씁니다 — 실제 서버로는 어떤 경우에도 안 나갑니다. */
import type { AuthState } from "./storage";
import type { EnsureTokenResult } from "./supabase";
import {
  forceRefreshToken as realForceRefreshToken,
  sendMagicLink as realSendMagicLink,
  sendMagicLinkErrMessage,
} from "./supabase";
import {
  CREW_ERROR_CODES,
  CREW_FEATURE_KEY,
  CREW_SERVER_READY,
  CREW_TRANSPORT_CODES,
  checkEmailLinkConfirmed as realCheckEmailLinkConfirmed,
  codePointLength,
  crewCreate as realCrewCreate,
  crewDelete as realCrewDelete,
  crewErrorCode,
  crewGet as realCrewGet,
  crewJoin as realCrewJoin,
  crewKick as realCrewKick,
  crewLeave as realCrewLeave,
  crewNameError,
  crewNicknameError,
  crewPreview as realCrewPreview,
  crewRegenerateInvite as realCrewRegenerateInvite,
  crewRename as realCrewRename,
  crewSetTier as realCrewSetTier,
  clearTierReportState,
  decideTierReport,
  emailLinkBoxVisible,
  emailLinkSentRecently,
  getCrewDemoFault,
  getCrewDemoNick,
  getCrewDemoScenario,
  isAnonymousSession,
  isCrewFeatureOn,
  isPendingAnonLeaveExpired,
  isTierReportOn,
  linkEmailToAnonymous as realLinkEmailToAnonymous,
  loadTierReportState,
  pendingAnonCleanupOutcome,
  saveTierReportState,
  shouldCleanupOldAnonCrew,
  shouldClearSelfConfirmedPendingLeave,
  shouldReportTier,
  signInAnonymously as realSignInAnonymously,
  tierReportPayload,
  type CheckEmailLinkResult,
  type CrewDemoFault,
  type CrewErrorCode,
  type CrewJoinResult,
  type CrewMember,
  type CrewPreview,
  type CrewState,
  type CrewSummary,
  type CrewTransportCode,
  type KnownCrewErrorCode,
  type LinkEmailResult,
  type SignInAnonymouslyResult,
  type TierReportAttempt,
  type TierReportPayload,
  type TierReportState,
} from "./crew";
import {
  CREW_DEMO_SCENARIOS,
  crewFakeCheckEmailLinkConfirmed,
  crewFakeCreate,
  crewFakeDelete,
  crewFakeForceRefresh,
  crewFakeGet,
  crewFakeJoin,
  crewFakeKick,
  crewFakeLeave,
  crewFakeLinkEmailToAnonymous,
  crewFakePreview,
  crewFakeRegenerateInvite,
  crewFakeRename,
  crewFakeSendMagicLink,
  crewFakeSetTier,
  crewFakeSignInAnonymously,
  resetCrewFake,
  setCrewFakeFault,
  type CrewDemoScenario,
} from "./crewFake";

export type CrewBackendMode = "off" | "demo" | "real";
/** 유일한 분기점. off: 기능 스위치가 꺼짐(화면 자체가 안 떠야 함). demo: 스위치는 켜졌지만
 * CREW_SERVER_READY가 아직 false(지금은 항상 이 값). real: 둘 다 준비됨(사용자 승인 전까지
 * 오지 않음). */
export function crewBackendMode(): CrewBackendMode {
  if (!isCrewFeatureOn()) return "off";
  if (!CREW_SERVER_READY) return "demo";
  return "real";
}
function useReal(): boolean {
  return crewBackendMode() === "real";
}

/** 실제로 티어를 보고해도 되는지 — 실제 서버(crewBackendMode()==="real")에서는 항상 true,
 * 그 전(off/demo)에는 ?crewReport=1일 때만(검수용 가짜 시나리오 값을 덮지 않기 위해서).
 * mode를 인자로 받는 건 crewBackendMode()가 CREW_SERVER_READY라는 상수에 묶여 있어 테스트에서
 * "real"을 직접 흉내낼 수 없기 때문입니다(검수 피드백 1번). */
export function shouldAttemptTierReport(mode: CrewBackendMode = crewBackendMode()): boolean {
  return mode === "real" || isTierReportOn();
}

/** 가짜(검수용) 익명 세션인지 — 실제 서버가 준비되기 전(crewBackendMode가 "real"이 아닐
 * 때)의 익명 세션은 전부 crewFake.ts가 만든 테스트용입니다. 이건 진짜 로그인 저장 자리
 * (track_auth_v1)에 저장하면 안 됩니다 — 저장하면 새로고침 때 loadMe/ensureToken이 그
 * 가짜 토큰으로 운영 서버에 요청을 보내고, 검수하는 사람의 진짜 로그인도 지워집니다
 * (검수 피드백). AppContext가 saveAuth 직전에 이 값을 확인해서 건너뜁니다 — 새로고침하면
 * 사라지는 게 맞는 동작입니다(실제 서버가 준비된 뒤의 진짜 익명 계정은 crewBackendMode()가
 * "real"이라 이 함수가 false를 돌려주고, 평소대로 저장됩니다). */
export function isDemoAuthState(A: AuthState): boolean {
  return crewBackendMode() !== "real" && isAnonymousSession(A);
}

let demoInited = false;
// ?crewNick=<값> — "이미 닉네임을 정한 사람" 상태를 주소만으로 열어볼 수 있어야 한다는
// 검수 피드백. A.nick에 직접 써 넣지 않습니다 — 넣으면 (a) 부팅 체인 마지막의
// merged = {...prev, nick: a4.nick}이 그 값을 지워 버리고, (b) 메일 로그인 상태에서 이
// 값을 쓰면 isDemoAuthState가 익명 세션만 걸러내므로 다음 saveAuth 때 가짜 닉네임이
// track_auth_v1에 그대로 저장돼 버립니다(둘 다 검수 피드백). 그래서 따로 들고 있다가
// crewNickOf()로만 노출합니다 — 크루 쪽 코드는 전부 A.nick 대신 이걸 써야 합니다.
let demoNick: string | null = null;
/** demo 모드에서 ?crewDemo=/?crewFault=/?crewNick=을 가짜 서버에 반영 — AppContext 부팅
 * 때 한 번 부르면 됨. real 모드면 아무것도 안 함(demoNick도 null로 비움). */
export function ensureCrewDemoReady(): void {
  if (useReal()) { demoNick = null; return; }
  const scenario = getCrewDemoScenario() as CrewDemoScenario | null;
  if (scenario) {
    resetCrewFake(scenario);
  } else if (!demoInited) {
    resetCrewFake("none");
  }
  demoInited = true;
  setCrewFakeFault(getCrewDemoFault());
  demoNick = getCrewDemoNick();
}
/** 크루 쪽에서 "지금 내 닉네임"을 볼 때 쓰는 단일 지점 — ?crewNick= 가짜 닉네임이 있으면
 * 그걸 먼저 보고, 없으면 진짜 A.nick을 봅니다. 화면도 A.nick을 직접 보지 말고 이 함수를
 * 써야 "이미 닉네임 있는 사람" 데모가 실제로 그렇게 보입니다(검수 피드백). */
export function crewNickOf(A: AuthState): string | undefined {
  return demoNick ?? A.nick ?? undefined;
}
// 가짜 서버로 넘길 때만 A.nick 자리에 crewNickOf를 섞어 넣습니다 — 진짜 A 객체 자체는
// 절대 안 건드립니다(그래서 저장될 일도 없음). 실제 서버 모드에서는 demoNick이 항상
// null이라 이 함수를 거쳐도 원래 A와 같습니다.
function withDemoNick(A: AuthState): AuthState {
  return useReal() ? A : { ...A, nick: crewNickOf(A) ?? null };
}

export function crewPreview(inviteToken: string): Promise<CrewPreview | null> {
  return useReal() ? realCrewPreview(inviteToken) : crewFakePreview(inviteToken);
}
export function crewGet(A: AuthState): Promise<CrewState | null> {
  return useReal() ? realCrewGet(A) : crewFakeGet(A);
}
export function crewCreate(A: AuthState, name: string, nickname: string): Promise<CrewSummary> {
  return useReal() ? realCrewCreate(A, name, nickname) : crewFakeCreate(withDemoNick(A), name, nickname);
}
export function crewJoin(A: AuthState, inviteToken: string, nickname: string): Promise<CrewJoinResult> {
  return useReal() ? realCrewJoin(A, inviteToken, nickname) : crewFakeJoin(withDemoNick(A), inviteToken, nickname);
}
export function crewRename(A: AuthState, crewId: string, name: string): Promise<void> {
  return useReal() ? realCrewRename(A, crewId, name) : crewFakeRename(A, crewId, name);
}
export function crewRegenerateInvite(A: AuthState, crewId: string): Promise<string> {
  return useReal() ? realCrewRegenerateInvite(A, crewId) : crewFakeRegenerateInvite(A, crewId);
}
export function crewSetTier(
  A: AuthState,
  crewId: string,
  tierName: string | null,
  tierUntil: string | null,
): Promise<void> {
  return useReal() ? realCrewSetTier(A, crewId, tierName, tierUntil) : crewFakeSetTier(A, crewId, tierName, tierUntil);
}
export function crewKick(A: AuthState, crewId: string, memberId: string): Promise<string> {
  return useReal() ? realCrewKick(A, crewId, memberId) : crewFakeKick(A, crewId, memberId);
}
export function crewLeave(A: AuthState, crewId: string): Promise<void> {
  return useReal() ? realCrewLeave(A, crewId) : crewFakeLeave(A, crewId);
}
export function crewDelete(A: AuthState, crewId: string): Promise<void> {
  return useReal() ? realCrewDelete(A, crewId) : crewFakeDelete(A, crewId);
}
export function signInAnonymously(): Promise<SignInAnonymouslyResult> {
  return useReal() ? realSignInAnonymously() : crewFakeSignInAnonymously();
}
export function linkEmailToAnonymous(A: AuthState, email: string): Promise<LinkEmailResult> {
  return useReal() ? realLinkEmailToAnonymous(A, email) : crewFakeLinkEmailToAnonymous(A, email);
}
/** 앱으로 돌아왔을 때(visibilitychange) "메일의 링크를 눌렀는지" 확인하려고 강제로 세션을
 * 새로 받습니다. 갱신 토큰은 한 번만 쓸 수 있어서, 실제 모드에서는 반드시 supabase.ts의
 * ensureToken 중복방지 캐시를 거치는 forceRefreshToken을 그대로 씁니다(직접 새 fetch를
 * 만들면 동시에 두 번 갱신될 수 있음). */
export function forceRefreshSession(A: AuthState): Promise<EnsureTokenResult> {
  return useReal() ? realForceRefreshToken(A) : crewFakeForceRefresh(A);
}
/** 앱으로 돌아왔을 때(visibilitychange) "메일의 링크를 눌렀는지" 확인 — real 모드는 GET으로
 * 먼저 묻고 바뀌었을 때만 한 번 갱신하는 쪽(크루.checkEmailLinkConfirmed)을 씁니다(D3 재검수
 * 2번. forceRefreshSession은 이제 이 용도로 직접 쓰지 않습니다 — 매번 갱신 토큰을 쓰므로). */
export function checkEmailLinkConfirmed(A: AuthState): Promise<CheckEmailLinkResult> {
  return useReal() ? realCheckEmailLinkConfirmed(A) : crewFakeCheckEmailLinkConfirmed(A);
}
/** "이미 쓰는 메일 → 로그인할까요?" 확인 뒤 기존 계정으로 보내는 로그인 메일 — real
 * sendMagicLink는 운영 Supabase를 그대로 쓰고(코스 랭킹 로그인과 같은 길), demo/off에서는
 * 가짜로 대신해 실제 메일 전송망을 타지 않습니다. */
export function sendLoginMail(email: string): Promise<void> {
  if (!useReal()) return crewFakeSendMagicLink(email);
  return realSendMagicLink(email).then((r) => {
    if (!r.ok) throw new Error(sendMagicLinkErrMessage(r.reason));
  });
}
/** 크루를 만들거나 참여하려면 세션(토큰)이 있어야 합니다 — 이미 있으면(메일이든 익명이든)
 * 그대로 쓰고, 아예 없을 때만 새로 익명 로그인합니다. 호출부가 성공 시 그 A를 mutateA로
 * 반영해야 합니다(이 함수 자체는 React 상태를 모름). */
export function ensureCrewAuth(A: AuthState): Promise<SignInAnonymouslyResult> {
  if (A.token) return Promise.resolve({ ok: true, A });
  return signInAnonymously();
}

/* 화면이 crew.ts/crewFake.ts를 직접 import하지 않도록, 백엔드와 무관한 것들도 여기서 다시
 * 내보냅니다(이름·값은 그대로 — "실제를 이렇게 부른다"는 crew.ts 쪽 설계를 그대로 따름). */
export {
  CREW_DEMO_SCENARIOS,
  CREW_ERROR_CODES,
  CREW_FEATURE_KEY,
  CREW_SERVER_READY,
  CREW_TRANSPORT_CODES,
  clearTierReportState,
  codePointLength,
  crewErrorCode,
  crewNameError,
  crewNicknameError,
  decideTierReport,
  emailLinkBoxVisible,
  emailLinkSentRecently,
  getCrewDemoFault,
  isAnonymousSession,
  isCrewFeatureOn,
  isPendingAnonLeaveExpired,
  isTierReportOn,
  loadTierReportState,
  pendingAnonCleanupOutcome,
  saveTierReportState,
  shouldCleanupOldAnonCrew,
  shouldClearSelfConfirmedPendingLeave,
  shouldReportTier,
  tierReportPayload,
};
export type {
  CheckEmailLinkResult,
  CrewDemoFault,
  CrewDemoScenario,
  CrewErrorCode,
  CrewJoinResult,
  CrewMember,
  CrewPreview,
  CrewState,
  CrewSummary,
  CrewTransportCode,
  KnownCrewErrorCode,
  LinkEmailResult,
  SignInAnonymouslyResult,
  TierReportAttempt,
  TierReportPayload,
  TierReportState,
};

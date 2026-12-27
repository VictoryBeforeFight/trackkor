/** 화면은 실제 크루 서버인지 가짜(검수용)인지 몰라도 되게, 이 모듈 하나만 부릅니다.
 * 실제/가짜 중 어느 쪽을 쓸지는 crewBackendMode() 한 곳에서만 정합니다 — 화면이나 개별
 * 함수마다 흩어져서 판단하면 스위치 하나를 깜빡했을 때 운영으로 요청이 샐 수 있어서입니다
 * (A묶음 검수 3번 피드백). track_crew_on이 꺼져 있거나 CREW_SERVER_READY가 false면
 * (지금은 항상 false) 무조건 가짜 서버를 씁니다 — 실제 서버로는 어떤 경우에도 안 나갑니다. */
import type { AuthState } from "./storage";
import {
  CREW_ERROR_CODES,
  CREW_FEATURE_KEY,
  CREW_SERVER_READY,
  CREW_TRANSPORT_CODES,
  codePointLength,
  crewCreate as realCrewCreate,
  crewDelete as realCrewDelete,
  crewErrorCode,
  crewGet as realCrewGet,
  crewJoin as realCrewJoin,
  crewKick as realCrewKick,
  crewLeave as realCrewLeave,
  crewPreview as realCrewPreview,
  crewRegenerateInvite as realCrewRegenerateInvite,
  crewRename as realCrewRename,
  crewSetTier as realCrewSetTier,
  getCrewDemoFault,
  getCrewDemoScenario,
  isAnonymousSession,
  isCrewFeatureOn,
  shouldReportTier,
  signInAnonymously as realSignInAnonymously,
  tierReportPayload,
  type CrewDemoFault,
  type CrewErrorCode,
  type CrewJoinResult,
  type CrewMember,
  type CrewPreview,
  type CrewState,
  type CrewSummary,
  type CrewTransportCode,
  type KnownCrewErrorCode,
  type SignInAnonymouslyResult,
  type TierReportPayload,
  type TierReportState,
} from "./crew";
import {
  CREW_DEMO_SCENARIOS,
  crewFakeCreate,
  crewFakeDelete,
  crewFakeGet,
  crewFakeJoin,
  crewFakeKick,
  crewFakeLeave,
  crewFakePreview,
  crewFakeRegenerateInvite,
  crewFakeRename,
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

let demoInited = false;
/** demo 모드에서 ?crewDemo=/?crewFault=를 가짜 서버에 반영 — AppContext 부팅 때 한 번 부르면
 * 됨. real 모드면 아무것도 안 함. */
export function ensureCrewDemoReady(): void {
  if (useReal()) return;
  const scenario = getCrewDemoScenario() as CrewDemoScenario | null;
  if (scenario) {
    resetCrewFake(scenario);
  } else if (!demoInited) {
    resetCrewFake("none");
  }
  demoInited = true;
  setCrewFakeFault(getCrewDemoFault());
}

export function crewPreview(inviteToken: string): Promise<CrewPreview | null> {
  return useReal() ? realCrewPreview(inviteToken) : crewFakePreview(inviteToken);
}
export function crewGet(A: AuthState): Promise<CrewState | null> {
  return useReal() ? realCrewGet(A) : crewFakeGet(A);
}
export function crewCreate(A: AuthState, name: string, nickname: string): Promise<CrewSummary> {
  return useReal() ? realCrewCreate(A, name, nickname) : crewFakeCreate(A, name, nickname);
}
export function crewJoin(A: AuthState, inviteToken: string, nickname: string): Promise<CrewJoinResult> {
  return useReal() ? realCrewJoin(A, inviteToken, nickname) : crewFakeJoin(A, inviteToken, nickname);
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

/* 화면이 crew.ts/crewFake.ts를 직접 import하지 않도록, 백엔드와 무관한 것들도 여기서 다시
 * 내보냅니다(이름·값은 그대로 — "실제를 이렇게 부른다"는 crew.ts 쪽 설계를 그대로 따름). */
export {
  CREW_DEMO_SCENARIOS,
  CREW_ERROR_CODES,
  CREW_FEATURE_KEY,
  CREW_SERVER_READY,
  CREW_TRANSPORT_CODES,
  codePointLength,
  crewErrorCode,
  isAnonymousSession,
  isCrewFeatureOn,
  shouldReportTier,
  tierReportPayload,
};
export type {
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
  SignInAnonymouslyResult,
  TierReportPayload,
  TierReportState,
};

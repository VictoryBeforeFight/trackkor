/** 크루 가짜 서버 — 운영 Supabase에 크루 함수가 없는 동안, 화면 검수와 테스트는 전부 이
 * 모듈로 합니다(crewClient.ts가 CREW_SERVER_READY가 true가 되기 전까지 자동으로 이쪽을
 * 씀). 실제 crew_get()이 주는 모양(CrewState)과 정확히 같은 키만 가진 객체를 돌려줍니다 —
 * user_id/email/joined_at/tier_until 원본 날짜는 여기도 없습니다.
 *
 * crew.ts의 함수들과 이름·시그니처(첫 인자 AuthState)를 맞춰서, crewClient.ts가 실제
 * 서버와 가짜 서버 중 어느 쪽이든 똑같이 호출합니다. 단, 가짜 서버는 "로그인한 나"라는
 * 세션 하나만 흉내내므로 leader_only/not_a_member처럼 "누가 요청했는지"로 갈리는 서버 쪽
 * 권한 검사는 하지 않습니다(그 검사 자체는 이미 01_permission_tests.sql로 확인됨) — 이름
 * 길이·문자 규칙·닉네임 규칙·정원처럼 "값 자체"로 정해지는 검증만 똑같이 흉내냅니다.
 *
 * "내 크루"(myStore)와 "초대장 속 남의 크루"(otherStore)를 따로 들고 있습니다 — 그래야
 * "이미 다른 크루에 있는데 다른 초대 링크를 여는" 경우처럼, 내 크루와 초대받은 크루가
 * 서로 다른 상황을 흉내낼 수 있습니다. 가입에 성공하면 otherStore가 myStore가 됩니다. */
import type { AuthState } from "./storage";
import type { EnsureTokenResult } from "./supabase";
import {
  crewNameError, crewNicknameError, getCrewLinkConfirmed, isAnonymousSession,
  type CheckEmailLinkResult, type CrewErrorCode, type CrewMember, type CrewPreview, type CrewState, type LinkEmailResult,
} from "./crew";

/* ---------- 상태 ---------- */
interface FakeStore {
  id: string;
  name: string;
  invite_token: string;
  members: CrewMember[]; // 배열 순서 = 들어온 순서(joined_at 대신). [0]이 항상 리더.
}
let myStore: FakeStore | null = null;
let otherStore: FakeStore | null = null;
let seq = 0;
function newId(prefix: string): string {
  seq += 1;
  return `${prefix}-${seq}`;
}
/** 초대 토큰은 실제 서버의 invite_token(uuid 컬럼)과 같은 모양으로 — 검수 피드백: 화면이
 * "uuid 모양이 아니면 아예 묻지 않고 쓸 수 없는 링크로 보낸다"는 검사를 하므로, 가짜 서버가
 * "token-1004" 같은 모양을 주면 그 화면 자체가 깨져 보입니다. */
function newInviteToken(): string {
  seq += 1;
  return `00000000-0000-4000-8000-${seq.toString(16).padStart(12, "0")}`;
}
function fakeError(code: CrewErrorCode): Promise<never> {
  return Promise.reject(new Error(code));
}
// 이름·닉네임 규칙은 crew.ts의 crewNameError/crewNicknameError와 같은 함수를 씁니다 —
// 화면의 실시간 검사와 가짜 서버의 검사가 서로 다른 규칙으로 갈라지면 안 되므로.
const nameOk = crewNameError;
const nicknameOk = crewNicknameError;
/** 전역에서 이미 다른 사람이 쓰고 있는 걸로 치는 닉네임 — 실제 서버의 profiles.nickname
 * UNIQUE 제약(크루 안에서만이 아니라 전체에서 유일해야 함)을 흉내냅니다. 만들기·참여 둘
 * 다에서 이 값을 쓰면 nickname_taken이 남 — 검수 피드백: crewFakeCreate에서는 이 에러가
 * 날 수 없었던 문제를 고치려고, 항상 재현 가능한 고정값으로 둡니다. */
export const CREW_FAKE_TAKEN_NICKNAME = "이미씀2";
function hasMe(): boolean {
  return !!myStore && myStore.members.some((m) => m.is_me);
}
function storeByToken(token: string): FakeStore | null {
  if (otherStore && otherStore.invite_token === token) return otherStore;
  if (myStore && myStore.invite_token === token) return myStore;
  return null;
}
function toState(store: FakeStore | null): CrewState | null {
  if (!store) return null;
  return {
    id: store.id,
    name: store.name,
    invite_token: store.invite_token,
    next_leader_member_id: store.members[1] ? store.members[1].id : null,
    members: store.members.map((m) => ({ ...m })),
  };
}

/* ---------- 연결 문제 흉내(?crewFault=offline|rate_limited|server|slow|offline_after_first|
 * join_rate_limited|join_server) — 뒤의 두 개는 미리보기(crewFakePreview)는 그대로 성공하고
 * 만들기·참여(crewFakeCreate/crewFakeJoin)만 그 코드로 실패하게 합니다(검수 피드백: "미리보기는
 * 성공하고 만들기·참여만 실패하는 상태"를 주소만으로 열어볼 수 있어야 함). */
export type CrewFakeFault =
  | "offline" | "rate_limited" | "server" | "slow" | "offline_after_first"
  | "join_rate_limited" | "join_server" | "report_server"
  | "email_exists" | "relink_leave_fail" | null;
let fault: CrewFakeFault = null;
// offline_after_first("처음 한 번은 받고 그다음부터 끊김")를 세려고 fault를 설정한 뒤로 몇 번
// 불렸는지 셉니다 — "마지막으로 받은 크루 정보" 띠(받아 둔 데이터는 있는데 지금은 오프라인)를
// 검수용으로 재현하기 위함(검수 피드백).
let callsSinceFaultSet = 0;
export function setCrewFakeFault(f: CrewFakeFault): void {
  fault = f;
  callsSinceFaultSet = 0;
}
export function getCrewFakeFault(): CrewFakeFault {
  return fault;
}
async function withFault<T>(run: () => Promise<T>): Promise<T> {
  callsSinceFaultSet += 1;
  if (fault === "slow") await new Promise((r) => setTimeout(r, 3000));
  if (fault === "offline") throw new Error("offline");
  if (fault === "rate_limited") throw new Error("rate_limited");
  if (fault === "server") throw new Error("server");
  if (fault === "offline_after_first" && callsSinceFaultSet > 1) throw new Error("offline");
  return run();
}

/* ---------- 시나리오 ---------- */
export const CREW_DEMO_SCENARIOS = [
  "none", // 크루 없음(2번 화면)
  "solo-no-tier", // 혼자인 크루장, 티어 없음(6번 화면 "다음 할 일" + "혼자" 상자)
  "solo-with-tier", // 혼자인 크루장, 티어 있음
  "normal", // 여러 명, 활동중/쉬는중/티어없음 섞임, 나는 크루장 아님(크루원 메뉴 확인용)
  "promoted-many", // 이번 달 승급 6명(5줄+더보기 확인용)
  "crowded", // 24명(처음 20명+더보기 확인용)
  "full", // 내 크루가 50명으로 꽉 참(6번 화면 "초대하기 → 꽉 찼다는 알림" 확인용)
  "all-resting", // 티어 있는 사람이 전부 쉬는 중 — 카드를 못 만드는 경우
  "invite-preview", // 초대받은 화면 — 나는 아직 없는 남의 크루 하나만
  "invite-full", // 남의 크루가 이미 50명 꽉 참(나는 그 크루에 없음) — crew_full 확인용
  "invite-already-in-crew", // 나는 이미 다른 크루에 있는데, 또 다른 크루의 초대 링크를 염
] as const;
export type CrewDemoScenario = (typeof CREW_DEMO_SCENARIOS)[number];

function member(
  idSuffix: string,
  nickname: string,
  opts: Partial<Omit<CrewMember, "id" | "nickname">> = {},
): CrewMember {
  return {
    id: `m-${idSuffix}`,
    nickname,
    tier_name: null,
    resting: false,
    promoted_from: null,
    is_me: false,
    is_leader: false,
    ...opts,
  };
}

function buildScenario(scenario: CrewDemoScenario): { my: FakeStore | null; other: FakeStore | null } {
  const inviteA = "11111111-1111-4111-8111-111111111111";
  const inviteB = "22222222-2222-4222-8222-222222222222";
  switch (scenario) {
    case "none":
      return { my: null, other: null };
    case "solo-no-tier":
      return {
        my: {
          id: "crew-solo", name: "새벽런크루", invite_token: inviteA,
          members: [member("me", "러너1", { is_me: true, is_leader: true })],
        },
        other: null,
      };
    case "solo-with-tier":
      return {
        my: {
          id: "crew-solo2", name: "한강러너스", invite_token: inviteA,
          members: [member("me", "러너1", { is_me: true, is_leader: true, tier_name: "골드 2" })],
        },
        other: null,
      };
    case "normal":
      return {
        my: {
          id: "crew-normal", name: "불금러닝", invite_token: inviteA,
          members: [
            member("leader", "지은", { is_leader: true, tier_name: "다이아 1" }),
            member("me", "나는러너", { is_me: true, tier_name: "골드 2", promoted_from: "골드 3" }),
            member("c", "현우", { tier_name: "실버 3" }),
            member("d", "민지", { tier_name: "브론즈 2", resting: true }),
            member("e", "서준", { tier_name: null }),
          ],
        },
        other: null,
      };
    case "promoted-many": {
      const names = ["도윤", "하은", "지호", "수아", "예준", "서윤"];
      const tiers = ["골드 1", "실버 2", "플래티넘 3", "브론즈 1", "다이아 3", "골드 3"];
      const from = ["골드 3", "실버 3", "골드 1", "브론즈 2", "플래티넘 1", "실버 1"];
      return {
        my: {
          id: "crew-promo", name: "승급의밤", invite_token: inviteA,
          members: [
            member("me", "나는러너", { is_me: true, is_leader: true, tier_name: "챌린저", promoted_from: "마스터 1" }),
            ...names.map((n, i) => member(`p${i}`, n, { tier_name: tiers[i], promoted_from: from[i] })),
          ],
        },
        other: null,
      };
    }
    case "crowded": {
      const tierPool = ["골드 2", "실버 1", "브론즈 3", null, null];
      const members: CrewMember[] = [member("me", "나는러너", { is_me: true, is_leader: true, tier_name: "골드 1" })];
      for (let i = 0; i < 23; i++) {
        members.push(member(`c${i}`, `러너${i + 1}`, { tier_name: tierPool[i % tierPool.length] }));
      }
      return { my: { id: "crew-crowd", name: "거대한크루", invite_token: inviteA, members }, other: null };
    }
    case "full": {
      const members: CrewMember[] = [member("me", "나는러너", { is_me: true, is_leader: true, tier_name: "골드 1" })];
      for (let i = 0; i < 49; i++) members.push(member(`f${i}`, `러너${i + 1}`, { tier_name: "실버 2" }));
      return { my: { id: "crew-full", name: "꽉찬크루", invite_token: inviteA, members }, other: null };
    }
    case "all-resting":
      return {
        my: {
          id: "crew-resting", name: "쉬는크루", invite_token: inviteA,
          members: [
            member("me", "나는러너", { is_me: true, is_leader: true, tier_name: "골드 1", resting: true }),
            member("b", "지은", { tier_name: "실버 2", resting: true }),
            member("c", "현우", { tier_name: null }),
          ],
        },
        other: null,
      };
    case "invite-preview":
      return {
        my: null,
        other: {
          id: "crew-invite", name: "초대테스트크루", invite_token: inviteA,
          members: [
            member("leader", "초대한사람", { is_leader: true, tier_name: "플래티넘 2" }),
            member("b", "먼저온사람", { tier_name: "실버 1" }),
          ],
        },
      };
    case "invite-full": {
      const members: CrewMember[] = [];
      for (let i = 0; i < 50; i++) members.push(member(`g${i}`, `러너${i + 1}`, { tier_name: "실버 2" }));
      members[0].is_leader = true;
      return { my: null, other: { id: "crew-invitefull", name: "남의꽉찬크루", invite_token: inviteA, members } };
    }
    case "invite-already-in-crew":
      return {
        my: {
          id: "crew-mine", name: "지금크루", invite_token: inviteA,
          members: [member("me", "나는러너", { is_me: true, is_leader: true, tier_name: "골드 1" })],
        },
        other: {
          id: "crew-other", name: "다른크루", invite_token: inviteB,
          members: [member("leader2", "초대한사람", { is_leader: true, tier_name: "실버 1" })],
        },
      };
  }
}
export function resetCrewFake(scenario: CrewDemoScenario): void {
  const built = buildScenario(scenario);
  myStore = built.my;
  otherStore = built.other;
  fault = null;
  callsSinceFaultSet = 0;
  seq = 1000; // 시나리오 고정 id와 새로 만드는 id가 안 겹치게.
}
/** 지금 "내 크루" 상태를 직접 들여다봄 — 테스트/디버그용. */
export function peekCrewFake(): CrewState | null {
  return toState(myStore);
}
/** "초대장 속 남의 크루"(아직 안 들어간 크루) 상태를 들여다봄 — 테스트/디버그용. */
export function peekCrewFakeOther(): CrewState | null {
  return toState(otherStore);
}

/* ---------- crew.ts와 같은 함수들 ---------- */
export function crewFakePreview(inviteToken: string): Promise<CrewPreview | null> {
  return withFault(() => {
    const target = storeByToken(inviteToken);
    if (!target) return Promise.resolve(null);
    return Promise.resolve({ name: target.name, member_count: target.members.length });
  });
}
export function crewFakeGet(_A: AuthState): Promise<CrewState | null> {
  // 내가 그 크루의 멤버가 아니면(나가거나 내보내진 뒤) null — 실제 서버와 같은 동작(검수 피드백:
  // crewFakeLeave가 "나"를 멤버에서 뺀 뒤에도 myStore 자체는 남아 있어서, 나간 사람 화면에
  // 계속 그 크루가 보였음).
  return withFault(() => Promise.resolve(hasMe() ? toState(myStore) : null));
}
export function crewFakeCreate(
  A: AuthState,
  name: string,
  nickname: string,
): Promise<{ id: string; name: string; invite_token: string }> {
  return withFault(() => {
    if (fault === "join_rate_limited") return fakeError("rate_limited");
    if (fault === "join_server") return fakeError("server");
    if (hasMe()) return fakeError("already_in_crew");
    const bad = nameOk(name);
    if (bad) return fakeError(bad as any);
    // 실제 서버처럼, 이미 닉네임을 정한 사람이 보낸 nickname은 무시하고 기존 닉네임을 씀.
    const nick = A.nick || nickname;
    if (!A.nick) {
      const nickBad = nicknameOk(nick);
      if (nickBad) return fakeError(nickBad as any);
      if (nick === CREW_FAKE_TAKEN_NICKNAME) return fakeError("nickname_taken");
    }
    const id = newId("crew");
    const invite_token = newInviteToken();
    myStore = { id, name: name.trim(), invite_token, members: [member("me", nick, { is_me: true, is_leader: true })] };
    return Promise.resolve({ id, name: myStore.name, invite_token });
  });
}
/** otherStore(또는 내 크루의 옛 링크) 등 어떤 토큰이든 실제로 가입을 시도합니다. */
export function crewFakeJoin(A: AuthState, inviteToken: string, nickname: string): Promise<{ id: string; name: string }> {
  return withFault(() => {
    if (fault === "join_rate_limited") return fakeError("rate_limited");
    if (fault === "join_server") return fakeError("server");
    if (hasMe()) return fakeError("already_in_crew");
    const target = storeByToken(inviteToken);
    if (!target) return fakeError("invite_invalid");
    if (target.members.length >= 50) return fakeError("crew_full");
    const nick = A.nick || nickname;
    if (!A.nick) {
      const nickBad = nicknameOk(nick);
      if (nickBad) return fakeError(nickBad as any);
      if (nick === CREW_FAKE_TAKEN_NICKNAME) return fakeError("nickname_taken");
    }
    if (target.members.some((m) => m.nickname === nick)) return fakeError("nickname_taken");
    target.members.push(member(newId("member"), nick, { is_me: true }));
    myStore = target;
    if (target === otherStore) otherStore = null;
    return Promise.resolve({ id: target.id, name: target.name });
  });
}
export function crewFakeRename(_A: AuthState, _crewId: string, name: string): Promise<void> {
  return withFault(() => {
    if (!myStore) return fakeError("crew_not_found");
    const bad = nameOk(name);
    if (bad) return fakeError(bad as any);
    myStore.name = name.trim();
    return Promise.resolve();
  });
}
export function crewFakeRegenerateInvite(_A: AuthState, _crewId: string): Promise<string> {
  return withFault(() => {
    if (!myStore) return fakeError("crew_not_found");
    myStore.invite_token = newInviteToken();
    return Promise.resolve(myStore.invite_token);
  });
}
export function crewFakeSetTier(
  _A: AuthState,
  _crewId: string,
  tierName: string | null,
  tierUntil: string | null,
): Promise<void> {
  // 티어 보고가 실제로 몇 번 불렸는지 — "서버가 계속 아파도 반복해서 두드리지 않는지"를
  // e2e에서 셀 수 있게 window에 둡니다(AddForm.tsx의 __CAPTURE_STALL_MS__와 같은 패턴).
  if (typeof window !== "undefined") {
    (window as any).__CREW_FAKE_SET_TIER_CALLS__ = ((window as any).__CREW_FAKE_SET_TIER_CALLS__ || 0) + 1;
  }
  // report_server — 티어 보고(crewSetTier)만 계속 실패하고 조회(crewGet) 등 나머지는
  // 정상입니다. "서버가 보고만 아플 때 보고가 계속 반복되지 않는지"를 다른 동작(조회
  // 실패로 인한 오프라인 띠 등)과 섞이지 않게 따로 확인하기 위한 고장입니다
  // (D1 재검수 피드백).
  if (fault === "report_server") return withFault(() => fakeError("server"));
  return withFault(() => {
    const me = myStore?.members.find((m) => m.is_me);
    if (!me) return fakeError("not_a_member");
    if (tierName === null) {
      me.tier_name = null;
      me.resting = false;
      me.promoted_from = null;
      return Promise.resolve();
    }
    if (!tierUntil) return fakeError("tier_until_required");
    const limit = new Date();
    limit.setDate(limit.getDate() + 56);
    if (new Date(tierUntil) > limit) return fakeError("tier_until_too_far");
    me.tier_name = tierName;
    me.resting = new Date(tierUntil) < new Date(new Date().toDateString());
    return Promise.resolve();
  });
}
export function crewFakeKick(_A: AuthState, _crewId: string, memberId: string): Promise<string> {
  return withFault(() => {
    if (!myStore) return fakeError("not_a_member");
    const idx = myStore.members.findIndex((m) => m.id === memberId);
    if (idx < 0) return fakeError("not_a_member");
    if (myStore.members[idx].is_me) return fakeError("cannot_kick_self");
    myStore.members.splice(idx, 1);
    myStore.invite_token = newInviteToken();
    return Promise.resolve(myStore.invite_token);
  });
}
export function crewFakeLeave(_A: AuthState, _crewId: string): Promise<void> {
  return withFault(() => {
    if (!hasMe()) return fakeError("not_a_member");
    const remaining = myStore!.members.filter((m) => !m.is_me);
    if (remaining.length === 0) {
      myStore = null;
    } else {
      remaining[0].is_leader = true;
      myStore!.members = remaining;
    }
    return Promise.resolve();
  });
}
export function crewFakeDelete(_A: AuthState, _crewId: string): Promise<void> {
  return withFault(() => {
    if (!hasMe()) return fakeError("crew_not_found");
    myStore = null;
    return Promise.resolve();
  });
}

/* ---------- 익명 로그인 가짜 ---------- */
function fakeJwt(payload: object): string {
  const seg = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${seg({ alg: "none" })}.${seg(payload)}.sig`;
}
export type CrewFakeSignInResult = { ok: true; A: AuthState } | { ok: false; reason: "offline" | "rate_limited" | "server" };
export async function crewFakeSignInAnonymously(): Promise<CrewFakeSignInResult> {
  callsSinceFaultSet += 1;
  if (fault === "slow") await new Promise((r) => setTimeout(r, 3000));
  if (fault === "offline") return { ok: false, reason: "offline" };
  if (fault === "rate_limited") return { ok: false, reason: "rate_limited" };
  if (fault === "server") return { ok: false, reason: "server" };
  if (fault === "offline_after_first" && callsSinceFaultSet > 1) return { ok: false, reason: "offline" };
  const uid = newId("anon");
  return { ok: true, A: { token: fakeJwt({ sub: uid, is_anonymous: true }), refresh: newId("refresh"), exp: Date.now() + 3600000, uid } };
}

/* ---------- 메일 연결(D3) 가짜 ---------- */
/** email_exists는 전용 고장값(이 함수만 읽음) — 나머지(offline/rate_limited/server/slow)는
 * withFault가 공용으로 던지는 걸 그대로 LinkEmailResult 모양으로 바꿔 줍니다. */
export function crewFakeLinkEmailToAnonymous(A: AuthState, _email: string): Promise<LinkEmailResult> {
  return withFault((): Promise<LinkEmailResult> => {
    if (fault === "email_exists") return Promise.resolve({ ok: false, reason: "email_exists" });
    return Promise.resolve({ ok: true, A });
  }).catch((e: Error): LinkEmailResult => ({ ok: false, reason: e.message as "offline" | "rate_limited" | "server" }));
}
/** "이미 쓰는 메일 → 로그인할까요?" 확인 뒤 기존 계정으로 보내는 로그인 메일 — 실제
 * sendMagicLink(supabase.ts)는 운영 서버를 그대로 쓰므로, 크루 데모 중에는 이 가짜로
 * 대신해 e2e가 실제 메일 전송망을 타지 않게 합니다. */
export function crewFakeSendMagicLink(_email: string): Promise<void> {
  return withFault(() => Promise.resolve());
}
/** ensureToken({...A, exp:0})(supabase.ts의 forceRefreshToken)의 가짜 버전 — 주소의
 * ?crewLinkConfirmed=1이 있을 때만 "메일의 링크를 눌렀다"로 보고 is_anonymous를 false로
 * 바꿔 돌려줍니다. 없으면(기본값) 계속 익명 — "아직 기다리는 중"을 흉내냅니다. */
export function crewFakeForceRefresh(A: AuthState): Promise<EnsureTokenResult> {
  if (getCrewLinkConfirmed() && A.uid) {
    return Promise.resolve({ ok: true, A: { ...A, token: fakeJwt({ sub: A.uid, is_anonymous: false }) } });
  }
  return Promise.resolve({ ok: true, A });
}
/** checkEmailLinkConfirmed(crew.ts)의 가짜 버전 — crewFakeForceRefresh를 그대로 감싸서
 * 같은 모양({ok, A, confirmed})으로 돌려줍니다. 가짜 서버에는 실제로 쓰는 갱신 토큰이
 * 없으니 GET 확인 단계를 따로 흉내낼 필요가 없습니다. */
export function crewFakeCheckEmailLinkConfirmed(A: AuthState): Promise<CheckEmailLinkResult> {
  return crewFakeForceRefresh(A).then((r) => (r.ok ? { ok: true, A: r.A, confirmed: !isAnonymousSession(r.A) } : { ok: false }));
}

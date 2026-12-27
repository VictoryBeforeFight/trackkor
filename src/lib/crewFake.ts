/** 크루 가짜 서버(3단계 A묶음) — 운영 Supabase에 크루 함수가 없는 동안, 화면 검수와 테스트는
 * 전부 이 모듈로 합니다. 실제 crew_get()이 주는 모양(CrewState)과 정확히 같은 키만 가진
 * 객체를 돌려줍니다 — user_id/email/joined_at/tier_until 원본 날짜는 여기도 없습니다.
 *
 * crew.ts의 함수들과 이름·시그니처(첫 인자 AuthState)를 맞춰서, 화면 쪽 호출 코드가 실제
 * 서버와 가짜 서버 중 어느 쪽을 쓰든 똑같이 짤 수 있게 했습니다. 단, 가짜 서버는 "로그인한
 * 나"라는 세션 하나만 흉내내므로 leader_only/not_a_member처럼 "누가 요청했는지"로 갈리는
 * 서버 쪽 권한 검사는 하지 않습니다(그 검사 자체는 이미 01_permission_tests.sql로 확인됨) —
 * 이름 길이·문자 규칙·닉네임 규칙·정원처럼 "값 자체"로 정해지는 검증만 똑같이 흉내냅니다.
 */
import type { AuthState } from "./storage";
import { CREW_ERROR_CODES, type CrewMember, type CrewPreview, type CrewState } from "./crew";

/* ---------- 상태 ---------- */
interface FakeStore {
  id: string;
  name: string;
  invite_token: string;
  members: CrewMember[]; // 배열 순서 = 들어온 순서(joined_at 대신). [0]이 항상 리더.
}
let store: FakeStore | null = null;
let seq = 0;
function newId(prefix: string): string {
  seq += 1;
  return `${prefix}-${seq}`;
}
function fakeError(code: (typeof CREW_ERROR_CODES)[number]): Promise<never> {
  return Promise.reject(new Error(code));
}
function nameOk(name: string): string | null {
  const v = name.trim();
  if (v.length < 2 || v.length > 16) return "crew_name_length";
  if (/[\x00-\x1f\x7f]/.test(v) || /[\u200b-\u200f\u2060\ufeff]/.test(v)) return "crew_name_invalid";
  return null;
}
function nicknameOk(nick: string): string | null {
  if (!/^[가-힣a-zA-Z0-9]{2,12}$/.test(nick)) return "nickname_invalid";
  return null;
}
function hasMe(): boolean {
  return !!store && store.members.some((m) => m.is_me);
}
function toState(): CrewState | null {
  if (!store) return null;
  return {
    id: store.id,
    name: store.name,
    invite_token: store.invite_token,
    next_leader_member_id: store.members[1] ? store.members[1].id : null,
    members: store.members.map((m) => ({ ...m })),
  };
}

/* ---------- 시나리오 ---------- */
export const CREW_DEMO_SCENARIOS = [
  "none", // 크루 없음(2번 화면)
  "solo-no-tier", // 혼자인 크루장, 티어 없음(6번 화면 "다음 할 일" + "혼자" 상자)
  "solo-with-tier", // 혼자인 크루장, 티어 있음
  "normal", // 여러 명, 활동중/쉬는중/티어없음 섞임
  "promoted-many", // 이번 달 승급 6명(5줄+더보기 확인용)
  "crowded", // 24명(처음 20명+더보기 확인용)
  "full", // 50명 꽉 참
  "invite-preview", // 참여 전 미리보기/초대받은 화면용 — "나"는 아직 없는 남의 크루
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

function buildScenario(scenario: CrewDemoScenario): FakeStore | null {
  const invite_token = "11111111-1111-4111-8111-111111111111";
  switch (scenario) {
    case "none":
      return null;
    case "solo-no-tier":
      return {
        id: "crew-solo", name: "새벽런크루", invite_token,
        members: [member("me", "러너1", { is_me: true, is_leader: true })],
      };
    case "solo-with-tier":
      return {
        id: "crew-solo2", name: "한강러너스", invite_token,
        members: [
          member("me", "러너1", { is_me: true, is_leader: true, tier_name: "골드 2" }),
        ],
      };
    case "normal":
      return {
        id: "crew-normal", name: "불금러닝", invite_token,
        members: [
          member("leader", "지은", { is_leader: true, tier_name: "다이아 1" }),
          member("me", "나는러너", { is_me: true, tier_name: "골드 2", promoted_from: "골드 3" }),
          member("c", "현우", { tier_name: "실버 3" }),
          member("d", "민지", { tier_name: "브론즈 2", resting: true }),
          member("e", "서준", { tier_name: null }),
        ],
      };
    case "promoted-many": {
      const names = ["도윤", "하은", "지호", "수아", "예준", "서윤"];
      const tiers = ["골드 1", "실버 2", "플래티넘 3", "브론즈 1", "다이아 3", "골드 3"];
      const from = ["골드 3", "실버 3", "골드 1", "브론즈 2", "플래티넘 1", "실버 1"];
      return {
        id: "crew-promo", name: "승급의밤", invite_token,
        members: [
          member("me", "나는러너", { is_me: true, is_leader: true, tier_name: "챌린저", promoted_from: "마스터 1" }),
          ...names.map((n, i) => member(`p${i}`, n, { tier_name: tiers[i], promoted_from: from[i] })),
        ],
      };
    }
    case "crowded": {
      const tierPool = ["골드 2", "실버 1", "브론즈 3", null, null];
      const members: CrewMember[] = [member("me", "나는러너", { is_me: true, is_leader: true, tier_name: "골드 1" })];
      for (let i = 0; i < 23; i++) {
        members.push(member(`c${i}`, `러너${i + 1}`, { tier_name: tierPool[i % tierPool.length] }));
      }
      return { id: "crew-crowd", name: "거대한크루", invite_token, members };
    }
    case "full": {
      const members: CrewMember[] = [member("me", "나는러너", { is_me: true, is_leader: true, tier_name: "골드 1" })];
      for (let i = 0; i < 49; i++) members.push(member(`f${i}`, `러너${i + 1}`, { tier_name: "실버 2" }));
      return { id: "crew-full", name: "꽉찬크루", invite_token, members };
    }
    case "invite-preview":
      return {
        id: "crew-invite", name: "초대테스트크루", invite_token,
        members: [
          member("leader", "초대한사람", { is_leader: true, tier_name: "플래티넘 2" }),
          member("b", "먼저온사람", { tier_name: "실버 1" }),
        ],
      };
  }
}
export function resetCrewFake(scenario: CrewDemoScenario): void {
  store = buildScenario(scenario);
  seq = 1000; // 시나리오 고정 id와 새로 만드는 id가 안 겹치게.
}
/** 지금 열려 있는 시나리오가 없으면("none"이 아니라 애초에 reset 안 함) 그대로 둠 — 테스트에서
 * 상태를 직접 들여다볼 때 씀. */
export function peekCrewFake(): CrewState | null {
  return toState();
}

/* ---------- crew.ts와 같은 함수들 ---------- */
export function crewFakePreview(inviteToken: string): Promise<CrewPreview | null> {
  if (!store || store.invite_token !== inviteToken) return Promise.resolve(null);
  return Promise.resolve({ name: store.name, member_count: store.members.length });
}
export function crewFakeGet(_A: AuthState): Promise<CrewState | null> {
  return Promise.resolve(toState());
}
export function crewFakeCreate(
  _A: AuthState,
  name: string,
  nickname: string,
): Promise<{ id: string; name: string; invite_token: string }> {
  if (hasMe()) return fakeError("already_in_crew");
  const bad = nameOk(name);
  if (bad) return fakeError(bad as any);
  if (nicknameOk(nickname)) return fakeError("nickname_invalid");
  const id = newId("crew");
  const invite_token = newId("token");
  store = { id, name: name.trim(), invite_token, members: [member("me", nickname, { is_me: true, is_leader: true })] };
  return Promise.resolve({ id, name: store.name, invite_token });
}
/** "invite-preview" 같은, 아직 "나"는 없는 시나리오에 join하면 실제로 멤버로 들어갑니다.
 * "나"가 이미 있는 시나리오(solo/normal 등)에 join을 부르면 already_in_crew. */
export function crewFakeJoin(
  _A: AuthState,
  inviteToken: string,
  nickname: string,
): Promise<{ id: string; name: string }> {
  if (hasMe()) return fakeError("already_in_crew");
  if (!store || store.invite_token !== inviteToken) return fakeError("invite_invalid");
  if (store.members.length >= 50) return fakeError("crew_full");
  if (nicknameOk(nickname)) return fakeError("nickname_invalid");
  store.members.push(member(newId("member"), nickname, { is_me: true }));
  return Promise.resolve({ id: store.id, name: store.name });
}
export function crewFakeRename(_A: AuthState, _crewId: string, name: string): Promise<void> {
  if (!store) return fakeError("crew_not_found");
  const bad = nameOk(name);
  if (bad) return fakeError(bad as any);
  store.name = name.trim();
  return Promise.resolve();
}
export function crewFakeRegenerateInvite(_A: AuthState, _crewId: string): Promise<string> {
  if (!store) return fakeError("crew_not_found");
  store.invite_token = newId("token");
  return Promise.resolve(store.invite_token);
}
export function crewFakeSetTier(
  _A: AuthState,
  _crewId: string,
  tierName: string | null,
  tierUntil: string | null,
): Promise<void> {
  if (!store) return fakeError("not_a_member");
  const me = store.members.find((m) => m.is_me);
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
}
export function crewFakeKick(_A: AuthState, _crewId: string, memberId: string): Promise<string> {
  if (!store) return fakeError("not_a_member");
  const idx = store.members.findIndex((m) => m.id === memberId);
  if (idx < 0) return fakeError("not_a_member");
  if (store.members[idx].is_me) return fakeError("cannot_kick_self");
  store.members.splice(idx, 1);
  store.invite_token = newId("token");
  return Promise.resolve(store.invite_token);
}
export function crewFakeLeave(_A: AuthState, _crewId: string): Promise<void> {
  if (!hasMe()) return fakeError("not_a_member");
  const remaining = store!.members.filter((m) => !m.is_me);
  if (remaining.length === 0) {
    store = null;
  } else {
    remaining[0].is_leader = true;
    store!.members = remaining;
  }
  return Promise.resolve();
}
export function crewFakeDelete(_A: AuthState, _crewId: string): Promise<void> {
  if (!hasMe()) return fakeError("crew_not_found");
  store = null;
  return Promise.resolve();
}

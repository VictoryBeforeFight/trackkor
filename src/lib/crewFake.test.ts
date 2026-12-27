import { afterEach, describe, expect, it } from "vitest";
import {
  CREW_DEMO_SCENARIOS,
  CREW_FAKE_TAKEN_NICKNAME,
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
  getCrewFakeFault,
  peekCrewFake,
  peekCrewFakeOther,
  resetCrewFake,
  setCrewFakeFault,
} from "./crewFake";
import { isAnonymousSession } from "./crew";

const A = {} as any; // 가짜 서버는 AuthState를 안 씀 — 시그니처만 맞춤.
// 초대/참여 전 화면(아직 "나"는 없는 남의 크루)만 가진 시나리오 — crewFakeGet(내 크루)은 null.
const INVITE_ONLY_SCENARIOS = new Set(["invite-preview", "invite-full"]);

// 실제 crew_get()이 주는 키와 정확히 같아야 함(supabase/migrations의 crew_get 참고).
const CREW_TOP_KEYS = ["id", "invite_token", "members", "name", "next_leader_member_id"];
const MEMBER_KEYS = ["id", "is_leader", "is_me", "nickname", "promoted_from", "resting", "tier_name"];

describe("crewFake — 모든 시나리오가 실제 crew_get()과 같은 키만 가짐", () => {
  for (const scenario of CREW_DEMO_SCENARIOS) {
    it(`${scenario}`, async () => {
      resetCrewFake(scenario);
      // invite-only 시나리오는 "내 크루"가 없는 게 맞음 — 대신 초대장 속 크루(otherStore)를 봄.
      const state = INVITE_ONLY_SCENARIOS.has(scenario) ? peekCrewFakeOther() : await crewFakeGet(A);
      if (scenario === "none") {
        expect(state).toBeNull();
        return;
      }
      expect(state).not.toBeNull();
      expect(Object.keys(state!).sort()).toEqual(CREW_TOP_KEYS);
      for (const m of state!.members) {
        expect(Object.keys(m).sort()).toEqual(MEMBER_KEYS);
      }
    });
  }
});

describe("crewFake — 시나리오별 기본 내용", () => {
  it("none: 크루 없음", async () => {
    resetCrewFake("none");
    expect(await crewFakeGet(A)).toBeNull();
  });
  it("solo-no-tier: 나 혼자, 리더, 티어 없음", async () => {
    resetCrewFake("solo-no-tier");
    const s = await crewFakeGet(A);
    expect(s!.members).toHaveLength(1);
    expect(s!.members[0].is_me).toBe(true);
    expect(s!.members[0].is_leader).toBe(true);
    expect(s!.members[0].tier_name).toBeNull();
    expect(s!.next_leader_member_id).toBeNull();
  });
  it("promoted-many: 승급한 사람 5명 넘음(더보기 확인용)", async () => {
    resetCrewFake("promoted-many");
    const s = await crewFakeGet(A);
    const promoted = s!.members.filter((m) => m.promoted_from);
    expect(promoted.length).toBeGreaterThan(5);
  });
  it("crowded: 20명 넘음(더보기 확인용)", async () => {
    resetCrewFake("crowded");
    const s = await crewFakeGet(A);
    expect(s!.members.length).toBeGreaterThan(20);
  });
  it("full: 정확히 50명", async () => {
    resetCrewFake("full");
    const s = await crewFakeGet(A);
    expect(s!.members).toHaveLength(50);
  });
  it("invite-preview: 아직 '나'가 없음(참여 전 상태) — crewFakeGet(내 크루)는 null", async () => {
    resetCrewFake("invite-preview");
    expect(await crewFakeGet(A)).toBeNull();
    const other = peekCrewFakeOther();
    expect(other!.members.some((m) => m.is_me)).toBe(false);
  });
  it("invite-already-in-crew: 내 크루와 초대받은(남의) 크루가 다름", async () => {
    resetCrewFake("invite-already-in-crew");
    const mine = await crewFakeGet(A);
    const other = peekCrewFakeOther();
    expect(mine!.name).toBe("지금크루");
    expect(other!.name).toBe("다른크루");
  });
  it("all-resting: 티어 있는 사람이 전부 쉬는 중", async () => {
    resetCrewFake("all-resting");
    const s = await crewFakeGet(A);
    const withTier = s!.members.filter((m) => m.tier_name);
    expect(withTier.length).toBeGreaterThan(0);
    expect(withTier.every((m) => m.resting)).toBe(true);
  });
});

describe("crewFake — crewFakePreview", () => {
  it("초대코드가 맞으면 이름+인원", async () => {
    resetCrewFake("invite-preview");
    const s = peekCrewFakeOther();
    const p = await crewFakePreview(s!.invite_token);
    expect(p).toEqual({ name: s!.name, member_count: s!.members.length });
  });
  it("틀린 코드는 null(에러 아님)", async () => {
    resetCrewFake("invite-preview");
    expect(await crewFakePreview("없는코드")).toBeNull();
  });
  it("크루 자체가 없으면 null", async () => {
    resetCrewFake("none");
    expect(await crewFakePreview("아무코드")).toBeNull();
  });
});

describe("crewFake — crewFakeCreate", () => {
  it("크루 없을 때 성공", async () => {
    resetCrewFake("none");
    const r = await crewFakeCreate(A, "새크루", "러너");
    expect(r.name).toBe("새크루");
    const s = await crewFakeGet(A);
    expect(s!.members[0].nickname).toBe("러너");
    expect(s!.members[0].is_leader).toBe(true);
  });
  it("이미 크루 있으면 already_in_crew", async () => {
    resetCrewFake("solo-no-tier");
    await expect(crewFakeCreate(A, "새크루", "러너")).rejects.toThrow("already_in_crew");
  });
  it("1글자 이름은 crew_name_length", async () => {
    resetCrewFake("none");
    await expect(crewFakeCreate(A, "가", "러너")).rejects.toThrow("crew_name_length");
  });
  it("닉네임 규칙 위반은 nickname_invalid", async () => {
    resetCrewFake("none");
    await expect(crewFakeCreate(A, "새크루", "a")).rejects.toThrow("nickname_invalid");
  });
});

describe("crewFake — crewFakeJoin", () => {
  it("참여 전 크루에 참여하면 멤버로 들어가고, 내 크루가 됨", async () => {
    resetCrewFake("invite-preview");
    const before = peekCrewFakeOther();
    const r = await crewFakeJoin(A, before!.invite_token, "새사람");
    expect(r.name).toBe(before!.name);
    const after = await crewFakeGet(A);
    expect(after!.members.find((m) => m.is_me)!.nickname).toBe("새사람");
    expect(after!.members).toHaveLength(before!.members.length + 1);
    expect(peekCrewFakeOther()).toBeNull(); // 들어갔으니 더는 "남의 크루"가 아님
  });
  it("이미 닉네임이 있는 사람이 보낸 닉네임은 무시하고 기존 닉네임을 씀(실제 서버와 같게)", async () => {
    resetCrewFake("invite-preview");
    const before = peekCrewFakeOther();
    const r = await crewFakeJoin({ nick: "기존닉" } as any, before!.invite_token, "무시될값");
    expect(r.name).toBe(before!.name);
    const after = await crewFakeGet(A);
    expect(after!.members.find((m) => m.is_me)!.nickname).toBe("기존닉");
  });
  it("이미 크루 있으면 already_in_crew", async () => {
    resetCrewFake("solo-no-tier");
    await expect(crewFakeJoin(A, "아무코드", "새사람")).rejects.toThrow("already_in_crew");
  });
  it("틀린 초대코드는 invite_invalid", async () => {
    resetCrewFake("invite-preview");
    await expect(crewFakeJoin(A, "틀린코드", "새사람")).rejects.toThrow("invite_invalid");
  });
  it("남의 크루가 이미 50명 꽉 찼으면 crew_full(나는 그 크루에 없는데도)", async () => {
    resetCrewFake("invite-full");
    const other = peekCrewFakeOther()!;
    expect(other.members).toHaveLength(50);
    await expect(crewFakeJoin(A, other.invite_token, "새사람")).rejects.toThrow("crew_full");
  });
  it("이미 있는 닉네임으로 참여하면 nickname_taken", async () => {
    resetCrewFake("invite-preview");
    const other = peekCrewFakeOther()!;
    const taken = other.members[0].nickname;
    await expect(crewFakeJoin(A, other.invite_token, taken)).rejects.toThrow("nickname_taken");
  });
  it("다른 크루에 이미 있으면, 초대받은 크루가 꽉 차지 않았어도 already_in_crew", async () => {
    resetCrewFake("invite-already-in-crew");
    const other = peekCrewFakeOther()!;
    await expect(crewFakeJoin(A, other.invite_token, "새사람")).rejects.toThrow("already_in_crew");
  });
});

describe("crewFake — 이미 닉네임 있는 사람이 만들 때도 보낸 닉네임을 무시", () => {
  it("crewFakeCreate", async () => {
    resetCrewFake("none");
    const r = await crewFakeCreate({ nick: "기존닉" } as any, "새크루", "무시될값");
    expect(r.name).toBe("새크루");
    const s = peekCrewFake();
    expect(s!.members[0].nickname).toBe("기존닉");
  });
});

describe("crewFake — 연결 문제 흉내(?crewFault=)", () => {
  afterEach(() => setCrewFakeFault(null));
  it("offline이면 어떤 호출이든 offline로 거절", async () => {
    resetCrewFake("solo-no-tier");
    setCrewFakeFault("offline");
    await expect(crewFakeGet(A)).rejects.toThrow("offline");
  });
  it("rate_limited이면 rate_limited로 거절", async () => {
    resetCrewFake("solo-no-tier");
    setCrewFakeFault("rate_limited");
    await expect(crewFakeGet(A)).rejects.toThrow("rate_limited");
  });
  it("resetCrewFake는 이전 시나리오의 fault를 지움", async () => {
    setCrewFakeFault("offline");
    resetCrewFake("solo-no-tier");
    expect(getCrewFakeFault()).toBeNull();
    await expect(crewFakeGet(A)).resolves.not.toBeNull();
  });
});

describe("crewFakeSignInAnonymously", () => {
  afterEach(() => setCrewFakeFault(null));
  it("성공하면 익명 세션을 돌려줌", async () => {
    const r = await crewFakeSignInAnonymously();
    expect(r.ok).toBe(true);
    if (r.ok) expect(isAnonymousSession(r.A)).toBe(true);
  });
  it("offline이면 reject가 아니라 {ok:false,reason:offline}로 응답(실제 signInAnonymously와 같은 모양)", async () => {
    setCrewFakeFault("offline");
    const r = await crewFakeSignInAnonymously();
    expect(r).toEqual({ ok: false, reason: "offline" });
  });
});

describe("crewFake — crewFakeSetTier", () => {
  it("이름+날짜로 설정", async () => {
    resetCrewFake("solo-no-tier");
    await crewFakeSetTier(A, "c", "골드 2", "2027-02-01");
    const s = await crewFakeGet(A);
    expect(s!.members[0].tier_name).toBe("골드 2");
  });
  it("이름만 있고 날짜 없으면 tier_until_required", async () => {
    resetCrewFake("solo-no-tier");
    await expect(crewFakeSetTier(A, "c", "골드 2", null)).rejects.toThrow("tier_until_required");
  });
  it("null,null이면 비움", async () => {
    resetCrewFake("solo-with-tier");
    await crewFakeSetTier(A, "c", null, null);
    const s = await crewFakeGet(A);
    expect(s!.members[0].tier_name).toBeNull();
  });
});

describe("crewFake — crewFakeKick/crewFakeLeave/crewFakeDelete", () => {
  it("kick하면 멤버가 빠지고 초대코드가 바뀜", async () => {
    resetCrewFake("normal");
    const before = await crewFakeGet(A);
    const target = before!.members.find((m) => !m.is_me && !m.is_leader)!;
    const newToken = await crewFakeKick(A, "c", target.id);
    const after = await crewFakeGet(A);
    expect(after!.members.find((m) => m.id === target.id)).toBeUndefined();
    expect(after!.invite_token).toBe(newToken);
    expect(after!.invite_token).not.toBe(before!.invite_token);
  });
  it("leave하면 나만 빠지고, 남으면 다음 사람이 리더", async () => {
    resetCrewFake("normal");
    await crewFakeLeave(A, "c");
    // 나간 사람 기준으로는 이제 이 크루의 멤버가 아니라서 crewFakeGet이 null을 줍니다(검수
    // 피드백) — 남은 멤버 쪽 상태는 peekCrewFake로 내부를 직접 들여다봅니다.
    expect(await crewFakeGet(A)).toBeNull();
    const after = peekCrewFake();
    expect(after!.members.some((m) => m.is_me)).toBe(false);
    expect(after!.members[0].is_leader).toBe(true);
  });
  it("혼자일 때 leave하면 크루가 사라짐", async () => {
    resetCrewFake("solo-no-tier");
    await crewFakeLeave(A, "c");
    expect(await crewFakeGet(A)).toBeNull();
  });
  it("delete하면 크루가 사라짐", async () => {
    resetCrewFake("normal");
    await crewFakeDelete(A, "c");
    expect(await crewFakeGet(A)).toBeNull();
  });
  it("rename/regenerate_invite 성공 경로", async () => {
    resetCrewFake("solo-no-tier");
    await crewFakeRename(A, "c", "바뀐이름");
    expect((await crewFakeGet(A))!.name).toBe("바뀐이름");
    const before = await crewFakeGet(A);
    const t = await crewFakeRegenerateInvite(A, "c");
    expect(t).not.toBe(before!.invite_token);
  });
});

describe("crewFake — nickname_taken은 고정 닉네임으로 만들기·참여 둘 다에서 재현 가능(검수 피드백 7번)", () => {
  it("crewFakeCreate에서도 nickname_taken이 남", async () => {
    resetCrewFake("none");
    await expect(crewFakeCreate(A, "새크루", CREW_FAKE_TAKEN_NICKNAME)).rejects.toThrow("nickname_taken");
  });
  it("crewFakeJoin에서도 같은 값으로 nickname_taken이 남", async () => {
    resetCrewFake("invite-preview");
    const other = peekCrewFakeOther()!;
    await expect(crewFakeJoin(A, other.invite_token, CREW_FAKE_TAKEN_NICKNAME)).rejects.toThrow("nickname_taken");
  });
});

describe("crewFake — fault 보강(검수 피드백 7번: server, offline_after_first)", () => {
  afterEach(() => setCrewFakeFault(null));
  it("server 오류를 흉내낼 수 있음", async () => {
    resetCrewFake("solo-no-tier");
    setCrewFakeFault("server");
    await expect(crewFakeGet(A)).rejects.toThrow("server");
  });
  it("offline_after_first — 처음 한 번은 평소대로 받고, 그다음부터는 offline", async () => {
    resetCrewFake("solo-no-tier");
    setCrewFakeFault("offline_after_first");
    const first = await crewFakeGet(A); // 첫 호출은 성공 — "마지막으로 받은 크루 정보"가 생김
    expect(first).not.toBeNull();
    await expect(crewFakeGet(A)).rejects.toThrow("offline"); // 그다음부터는 끊김
    await expect(crewFakeGet(A)).rejects.toThrow("offline");
  });
  it("resetCrewFake는 offline_after_first 카운트도 같이 초기화함", async () => {
    resetCrewFake("solo-no-tier");
    setCrewFakeFault("offline_after_first");
    await crewFakeGet(A); // 1번째
    resetCrewFake("solo-no-tier"); // 시나리오를 다시 열면 "처음"부터 다시 셈
    setCrewFakeFault("offline_after_first");
    await expect(crewFakeGet(A)).resolves.not.toBeNull(); // 다시 1번째라 성공
  });
  it("crewFakeSignInAnonymously도 server/offline_after_first를 따름", async () => {
    setCrewFakeFault("server");
    expect(await crewFakeSignInAnonymously()).toEqual({ ok: false, reason: "server" });
    setCrewFakeFault("offline_after_first");
    const r1 = await crewFakeSignInAnonymously();
    expect(r1.ok).toBe(true);
    const r2 = await crewFakeSignInAnonymously();
    expect(r2).toEqual({ ok: false, reason: "offline" });
  });
});

describe("crewFake — report_server(D1 재검수 피드백: 보고만 실패)", () => {
  afterEach(() => setCrewFakeFault(null));
  it("crewFakeSetTier만 server로 실패하고, crewFakeGet은 평소대로 성공", async () => {
    resetCrewFake("solo-no-tier");
    setCrewFakeFault("report_server");
    await expect(crewFakeSetTier(A, "crew-solo", "골드 2", "2027-01-01")).rejects.toThrow("server");
    await expect(crewFakeGet(A)).resolves.not.toBeNull();
  });
});

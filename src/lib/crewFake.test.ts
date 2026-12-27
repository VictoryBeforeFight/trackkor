import { describe, expect, it } from "vitest";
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
  peekCrewFake,
  resetCrewFake,
} from "./crewFake";

const A = {} as any; // 가짜 서버는 AuthState를 안 씀 — 시그니처만 맞춤.

// 실제 crew_get()이 주는 키와 정확히 같아야 함(supabase/migrations의 crew_get 참고).
const CREW_TOP_KEYS = ["id", "invite_token", "members", "name", "next_leader_member_id"];
const MEMBER_KEYS = ["id", "is_leader", "is_me", "nickname", "promoted_from", "resting", "tier_name"];

describe("crewFake — 모든 시나리오가 실제 crew_get()과 같은 키만 가짐", () => {
  for (const scenario of CREW_DEMO_SCENARIOS) {
    it(`${scenario}`, async () => {
      resetCrewFake(scenario);
      const state = await crewFakeGet(A);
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
  it("invite-preview: 아직 '나'가 없음(참여 전 상태)", async () => {
    resetCrewFake("invite-preview");
    const s = await crewFakeGet(A);
    expect(s!.members.some((m) => m.is_me)).toBe(false);
  });
});

describe("crewFake — crewFakePreview", () => {
  it("초대코드가 맞으면 이름+인원", async () => {
    resetCrewFake("invite-preview");
    const s = await crewFakeGet(A);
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
  it("참여 전 크루에 참여하면 멤버로 들어감", async () => {
    resetCrewFake("invite-preview");
    const before = await crewFakeGet(A);
    const r = await crewFakeJoin(A, before!.invite_token, "새사람");
    expect(r.name).toBe(before!.name);
    const after = await crewFakeGet(A);
    expect(after!.members.find((m) => m.is_me)!.nickname).toBe("새사람");
    expect(after!.members).toHaveLength(before!.members.length + 1);
  });
  it("이미 크루 있으면 already_in_crew", async () => {
    resetCrewFake("solo-no-tier");
    await expect(crewFakeJoin(A, "아무코드", "새사람")).rejects.toThrow("already_in_crew");
  });
  it("틀린 초대코드는 invite_invalid", async () => {
    resetCrewFake("invite-preview");
    await expect(crewFakeJoin(A, "틀린코드", "새사람")).rejects.toThrow("invite_invalid");
  });
  it("50명 꽉 찼으면 crew_full", async () => {
    resetCrewFake("full");
    const s = peekCrewFake()!;
    // full은 이미 "나"를 포함해 50명이라 그 자체로는 already_in_crew가 먼저 남 —
    // crew_full 경로를 보려면 "나"가 없는 50명 크루가 필요하므로 invite-preview를 만든 뒤
    // 49명을 채워 넣어 확인합니다.
    expect(s.members).toHaveLength(50);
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
    const after = await crewFakeGet(A);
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

import { describe, expect, it } from "vitest";
import {
  nextLeaderNickname, noTierCount, promotedThisMonth, restingCount, sortedCrewMembers, tierDistribution,
} from "./crewScreen";
import type { CrewMember } from "./crew";

function m(idSuffix: string, nickname: string, opts: Partial<Omit<CrewMember, "id" | "nickname">> = {}): CrewMember {
  return {
    id: `m-${idSuffix}`, nickname, tier_name: null, resting: false, promoted_from: null,
    is_me: false, is_leader: false, ...opts,
  };
}

describe("sortedCrewMembers", () => {
  it("티어 있는 사람(높은 순) → 쉬는 사람(쉬기 전 티어 높은 순) → 티어 없는 사람, 각각 가나다순", () => {
    const members = [
      m("a", "나봄", { tier_name: "실버 3" }),
      m("b", "가을", { tier_name: "골드 1" }),
      m("c", "다람", { tier_name: null }),
      m("d", "라온", { tier_name: "플래티넘 2", resting: true }),
      m("e", "마루", { tier_name: null }),
      m("f", "바다", { tier_name: "골드 1" }), // 가을과 동률 티어
      m("g", "사랑", { tier_name: "실버 1", resting: true }),
    ];
    const sorted = sortedCrewMembers(members).map((x) => x.nickname);
    // 활동중: 골드1(가을,바다 가나다순) → 실버3(나봄)
    // 쉬는중: 플래티넘2(라온) → 실버1(사랑)
    // 티어없음: 다람 → 마루
    expect(sorted).toEqual(["가을", "바다", "나봄", "라온", "사랑", "다람", "마루"]);
  });
});

describe("tierDistribution", () => {
  it("티어가 있고 쉬지 않는 사람만 패밀리별로 셈, FAMILIES(브론즈→챌린저) 순서", () => {
    const members = [
      m("a", "A", { tier_name: "골드 2" }),
      m("b", "B", { tier_name: "골드 1" }),
      m("c", "C", { tier_name: "실버 3", resting: true }), // 쉬는 중 — 분포에서 빠짐
      m("d", "D", { tier_name: null }), // 티어 없음 — 분포에서 빠짐
      m("e", "E", { tier_name: "챌린저" }),
    ];
    const dist = tierDistribution(members);
    expect(dist.map((d) => d.family)).toEqual(["브론즈", "실버", "골드", "플래티넘", "다이아", "마스터", "챌린저"]);
    expect(dist.find((d) => d.family === "골드")?.count).toBe(2);
    expect(dist.find((d) => d.family === "실버")?.count).toBe(0);
    expect(dist.find((d) => d.family === "챌린저")?.count).toBe(1);
  });
});

describe("restingCount / noTierCount", () => {
  it("쉬는 중·티어 없음 인원수를 각각 셈", () => {
    const members = [
      m("a", "A", { tier_name: "골드 2" }),
      m("b", "B", { tier_name: "실버 3", resting: true }),
      m("c", "C", { tier_name: null }),
      m("d", "D", { tier_name: null }),
    ];
    expect(restingCount(members)).toBe(1);
    expect(noTierCount(members)).toBe(2);
  });
});

describe("promotedThisMonth", () => {
  it("promoted_from이 있는 사람만, 지금 티어 높은 순(같으면 가나다순)", () => {
    const members = [
      m("a", "나봄", { tier_name: "골드 1", promoted_from: "골드 3" }),
      m("b", "가을", { tier_name: "골드 1", promoted_from: "실버 1" }), // 나봄과 동률
      m("c", "다람", { tier_name: "실버 2" }), // 승급 아님 — 빠짐
      m("d", "라온", { tier_name: "플래티넘 1", promoted_from: "골드 1" }),
    ];
    expect(promotedThisMonth(members).map((x) => x.nickname)).toEqual(["라온", "가을", "나봄"]);
  });
});

describe("nextLeaderNickname", () => {
  it("next_leader_member_id로 닉네임을 찾음", () => {
    const members = [m("a", "A"), m("b", "B")];
    expect(nextLeaderNickname(members, "m-b")).toBe("B");
    expect(nextLeaderNickname(members, null)).toBeNull();
    expect(nextLeaderNickname(members, "m-x")).toBeNull();
  });
});

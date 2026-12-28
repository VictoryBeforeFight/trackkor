import { describe, expect, it } from "vitest";
import { eul, eun, eyo, ro } from "./tier";

// 티어 이름 끝(1·3단계는 일/삼이라 받침 있음, 2단계는 이라 받침 없음, 챌린저는 숫자가
// 없고 "저"로 끝나 받침 없음)에 맞춘 조사 4종 — 1차 공개 재검수에서 "골드 1예요"처럼
// 틀리게 나온 문제(Tier.tsx가 eyo를 안 쓰고 "예요"를 직접 붙였던 자리)를 막기 위한 시험.
describe("eyo — ~이에요/예요", () => {
  it("1단계(일, 받침 있음)는 이에요", () => expect(eyo("골드 1")).toBe("이에요"));
  it("3단계(삼, 받침 있음)는 이에요", () => expect(eyo("플래티넘 3")).toBe("이에요"));
  it("2단계(이, 받침 없음)는 예요", () => expect(eyo("브론즈 2")).toBe("예요"));
  it("챌린저(저, 받침 없음, 숫자 없음)는 예요", () => expect(eyo("챌린저")).toBe("예요"));
});

describe("eun — ~은/는", () => {
  it("1·3단계는 은", () => { expect(eun("실버 1")).toBe("은"); expect(eun("다이아 3")).toBe("은"); });
  it("2단계·챌린저는 는", () => { expect(eun("마스터 2")).toBe("는"); expect(eun("챌린저")).toBe("는"); });
});

describe("eul — ~을/를", () => {
  it("1·3단계는 을", () => { expect(eul("골드 1")).toBe("을"); expect(eul("브론즈 3")).toBe("을"); });
  it("2단계·챌린저는 를", () => { expect(eul("실버 2")).toBe("를"); expect(eul("챌린저")).toBe("를"); });
});

describe("ro — ~로/으로", () => {
  it("3단계만 으로", () => expect(ro("골드 3")).toBe("으로"));
  it("1·2단계·챌린저는 로", () => { expect(ro("골드 1")).toBe("로"); expect(ro("골드 2")).toBe("로"); expect(ro("챌린저")).toBe("로"); });
});

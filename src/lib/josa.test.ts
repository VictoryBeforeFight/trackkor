import { describe, expect, it } from "vitest";
import { withEulReul, withEunNeun } from "./josa";

describe("withEunNeun", () => {
  it("받침 있는 한글(검수 피드백 예시: 금요일)엔 은", () => {
    expect(withEunNeun("금요일")).toBe("금요일은");
  });
  it("받침 없는 한글(검수 피드백 예시: 새벽런크루)엔 는", () => {
    expect(withEunNeun("새벽런크루")).toBe("새벽런크루는");
  });
  it("받침 있는 크루 이름", () => {
    expect(withEunNeun("남의꽉찬크루")).toBe("남의꽉찬크루는"); // "루" 받침 없음
    expect(withEunNeun("불금러닝")).toBe("불금러닝은"); // "닝" 받침 있음(ㅇ)
  });
  it("숫자로 끝나면 한국어 발음 받침을 따름", () => {
    expect(withEunNeun("팀1")).toBe("팀1은"); // 일 — 받침 있음
    expect(withEunNeun("팀2")).toBe("팀2는"); // 이 — 받침 없음
    expect(withEunNeun("팀3")).toBe("팀3은"); // 삼 — 받침 있음
    expect(withEunNeun("팀4")).toBe("팀4는"); // 사 — 받침 없음
  });
  it("한글도 숫자도 아닌 글자는 받침 없는 쪽으로", () => {
    expect(withEunNeun("TEAM")).toBe("TEAM는");
  });
  it("앞뒤 공백은 지우고 봄", () => {
    expect(withEunNeun("  금요일  ")).toBe("금요일은");
  });
});

describe("withEulReul", () => {
  it("받침 있는 한글엔 을", () => {
    expect(withEulReul("불금러닝")).toBe("불금러닝을");
  });
  it("받침 없는 한글엔 를", () => {
    expect(withEulReul("새벽런크루")).toBe("새벽런크루를");
  });
  it("숫자로 끝나면 한국어 발음 받침을 따름", () => {
    expect(withEulReul("팀1")).toBe("팀1을");
    expect(withEulReul("팀2")).toBe("팀2를");
  });
});

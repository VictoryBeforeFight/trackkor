import { describe, it, expect } from "vitest";
import { decideCaptureStart, shouldLockOnEdit } from "./fields";

describe("decideCaptureStart", () => {
  it("아무것도 안 잠겼으면 전부 되돌린다", () => {
    const d = decideCaptureStart(new Set());
    expect(d.resetKeys.sort()).toEqual(["date", "dist", "hr"]);
    expect(d.preservedKeys).toEqual([]);
  });
  it("잠긴 칸만 그대로 두고 나머지는 되돌린다", () => {
    const d = decideCaptureStart(new Set(["dist"]));
    expect(d.resetKeys.sort()).toEqual(["date", "hr"]);
    expect(d.preservedKeys).toEqual(["dist"]);
  });
});

describe("shouldLockOnEdit — 재검수에서 바뀐 규칙", () => {
  it("캡처가 한 번도 안 건드린 칸을 사용자가 고치면 잠긴다", () => {
    expect(shouldLockOnEdit("dist", new Set())).toBe(true);
  });
  it("캡처가 채운 적 있는 칸을 사용자가 고쳐도 잠기지 않는다(다음 캡처가 다시 채움)", () => {
    // 나이키 사진으로 거리가 채워진 뒤 사용자가 10.52→10.6으로 고친 경우 — 잠기면 안 됨
    expect(shouldLockOnEdit("dist", new Set(["dist"]))).toBe(false);
  });
  it("다른 칸이 캡처됐어도, 이 칸이 캡처된 적 없으면 잠긴다", () => {
    expect(shouldLockOnEdit("hr", new Set(["dist"]))).toBe(true);
  });
});

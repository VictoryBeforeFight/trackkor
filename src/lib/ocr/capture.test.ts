import { describe, it, expect } from "vitest";
import { clampProgress } from "./capture";

describe("clampProgress — 진행률이 뒤로 가지 않게", () => {
  it("더 큰 값이면 그대로 올라간다", () => {
    expect(clampProgress(0.35, 0.55)).toBe(0.55);
  });
  it("더 작은 값이 오면 기존 최댓값을 유지한다(0→18→0→35 같은 역전 방지)", () => {
    expect(clampProgress(0.55, 0.2)).toBe(0.55);
  });
  it("같은 값이면 그대로다", () => {
    expect(clampProgress(0.8, 0.8)).toBe(0.8);
  });
});

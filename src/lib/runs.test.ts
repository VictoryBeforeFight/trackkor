import { describe, it, expect } from "vitest";
import { isValidRunInput } from "./runs";

describe("isValidRunInput", () => {
  it("정상 기록은 통과", () => {
    expect(isValidRunInput(5, 1500, "2026-09-08")).toBe(true);
  });
  it("날짜가 이상하면 거른다", () => {
    expect(isValidRunInput(5, 1500, "abc")).toBe(false);
  });
  it("거리가 0 이하면 거른다", () => {
    expect(isValidRunInput(-5, 1500, "2026-09-08")).toBe(false);
    expect(isValidRunInput(0, 1500, "2026-09-08")).toBe(false);
  });
  it("시간이 0 이하면 거른다", () => {
    expect(isValidRunInput(5, 0, "2026-09-08")).toBe(false);
  });
  it("2:00/km보다 빠르면(말이 안 되면) 거른다", () => {
    expect(isValidRunInput(5, 1, "2026-09-08")).toBe(false); // 5km을 1초
  });
});

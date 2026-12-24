import { describe, it, expect } from "vitest";
import { isValidRunInput, isPB, bestByDistance } from "./runs";
import type { Run } from "./tier";

function run(id: string, km: number, sec: number, course = "탄천", date = "2026-01-01"): Run {
  return { id, date, course, km, sec, hr: "", note: "" };
}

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

describe("isPB", () => {
  it("코스가 없으면 BEST가 아니다", () => {
    const r = run("1", 5, 1500, "");
    expect(isPB(r, [r])).toBe(false);
  });
  it("같은 코스 기록이 1개뿐이면 BEST가 아니다", () => {
    const r = run("1", 5, 1500);
    expect(isPB(r, [r])).toBe(false);
  });
  it("가장 빠른 기록만 BEST", () => {
    const a = run("1", 5, 1500, "탄천", "2026-01-01"); // 5:00/km
    const b = run("2", 5, 1600, "탄천", "2026-01-02"); // 5:20/km
    const runs = [a, b];
    expect(isPB(a, runs)).toBe(true);
    expect(isPB(b, runs)).toBe(false);
  });
  it("페이스가 같으면(동률) 가장 먼저 세운 기록 하나만 BEST", () => {
    const a = run("1", 5, 1500, "탄천", "2026-01-01");
    const b = run("2", 5, 1500, "탄천", "2026-01-05"); // 동일 페이스, 나중 날짜
    const runs = [a, b];
    expect(isPB(a, runs)).toBe(true);
    expect(isPB(b, runs)).toBe(false);
  });
});

describe("bestByDistance", () => {
  it("구간에 기록이 없으면 null", () => {
    const result = bestByDistance([]);
    expect(result).toEqual([null, null, null]);
  });
  it("5km/10km/하프 구간에서 가장 빠른 기록을 그 거리로 환산한다", () => {
    const runs = [
      run("1", 5, 1500, "탄천", "2026-01-01"), // 5:00/km → 5km 환산 1500초
      run("2", 9.9, 2871, "탄천", "2026-01-02"), // 1km당 290초 → 10km 환산 2900초
      run("3", 21.5, 6450, "탄천", "2026-01-03"), // 1km당 300초 → 하프(21.1km) 환산 6333초
    ];
    const [km5, km10, half] = bestByDistance(runs);
    expect(km5?.estSec).toBe(1500);
    expect(km5?.run.id).toBe("1");
    expect(km10?.estSec).toBe(2900);
    expect(half?.estSec).toBe(Math.round(300 * 21.1));
  });
  it("구간 경계는 min 포함·max 미포함", () => {
    const runs = [run("1", 9.8, 2000, "탄천")]; // 10km 구간의 min 경계
    const [km5] = bestByDistance(runs);
    expect(km5).toBeNull(); // 5km 구간(4.9~9.8)에는 안 들어감
  });
});

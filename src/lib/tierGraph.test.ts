import { describe, it, expect } from "vitest";
import { addD, iso, parseD } from "./date";
import { computeTier, tierGraphData, tierScoreOf, type Run } from "./tier";

function run(id: string, date: string, km: number, sec: number): Run {
  return { id, date, course: "", km, sec, hr: "", note: "" };
}

describe("tierGraphData", () => {
  it("기록이 하나뿐이면 null(그래프 대신 안내 문구)", () => {
    const runs = [run("a", "2026-12-01", 5, 1500)];
    expect(tierGraphData(runs, "m", 1995, "2026-12-20")).toBeNull();
  });

  it("프로필(성별·출생년)이 없으면 null", () => {
    const runs = [run("a", "2026-12-01", 5, 1500), run("b", "2026-12-10", 5, 1400)];
    expect(tierGraphData(runs, "", undefined, "2026-12-20")).toBeNull();
  });

  it("6개월(182일) 밖의 기록은 창에서 빠짐", () => {
    const runs = [
      run("old", "2025-01-01", 5, 1500),
      run("a", "2026-12-01", 5, 1500),
      run("b", "2026-12-10", 5, 1400),
    ];
    const g = tierGraphData(runs, "m", 1995, "2026-12-20");
    expect(g).not.toBeNull();
    expect(g!.dots.map((d) => d.date)).toEqual(["2026-12-01", "2026-12-10"]);
  });

  it("1) 오늘(쉬는 중이 아닐 때)의 선 값은 computeTier() 점수와 항상 같음", () => {
    // 검수에서 재현된 값: 10km 45:00 → 10km 55:00, 기준일 2026-12-25
    const cases: [string, number, number][] = [
      ["2026-10-10", 10, 45 * 60],
      ["2026-11-20", 10, 55 * 60],
    ];
    const runs = cases.map(([d, km, sec], i) => run("r" + i, d, km, sec));
    const g = tierGraphData(runs, "m", 1992, "2026-12-25")!;
    const t = computeTier(runs, "m", 1992)!;
    expect(g.current).not.toBeNull();
    expect(t.resting).toBe(false);
    expect(g.current).toBe(t.score);
  });

  it("1-b) 여러 날짜 조합에서도 선의 오늘 값은 computeTier와 일치", () => {
    const runs = [
      run("a", "2026-08-01", 5, 1500),
      run("b", "2026-09-15", 5, 1450),
      run("c", "2026-11-01", 5, 1600),
      run("d", "2026-12-20", 5, 1400),
    ];
    const today = "2026-12-24";
    const g = tierGraphData(runs, "m", 1990, today)!;
    const t = computeTier(runs, "m", 1990)!;
    if (!t.resting) expect(g.current).toBe(t.score);
  });

  it("2) 56일 창 밖으로 기록이 빠지면 그 경계일에 수직으로(계단) 꺾임", () => {
    const d1 = "2026-09-01"; // 높은 점수(빠른 기록)
    const d2 = "2026-09-20"; // 더 낮은 점수지만 d1보다 56일 창에서 나중까지 남음
    const runs = [run("fast", d1, 5, 1300), run("slow", d2, 5, 1600)];
    const exitDate = iso(addD(parseD(d1), 56));
    const g = tierGraphData(runs, "m", 1995, "2026-12-01")!;
    const seg = g.segments.find((s) => s.some((p) => p.date === exitDate));
    expect(seg).toBeDefined();
    const corner = seg!.find((p) => p.date === exitDate)!;
    const slowScore = tierScoreOf(runs[1], "m", 1995)!.score;
    expect(corner.score).toBe(slowScore);
  });

  it("3) 56일 안에 기록이 없는 구간은 선이 끊기고, 오늘이 그 구간이면 current는 null(쉬는 중)", () => {
    const runs = [run("a", "2026-06-25", 5, 1500), run("b", "2026-07-25", 5, 1450)];
    const today = "2026-12-20";
    const g = tierGraphData(runs, "m", 1995, today)!;
    expect(g.current).toBeNull();
    for (const seg of g.segments) {
      expect(seg.some((p) => p.date === today)).toBe(false);
    }
  });

  it("1) 쉬는 구간으로 들어갈 때 선이 사라지지 않고, 기록일부터 56일(이탈일)까지 평평하게 이어짐", () => {
    // 검수에서 재현된 값: 기준일 2026-12-25, 2026-07-10 10km 45:00 / 2026-10-20 10km 55:00
    const runs = [run("a", "2026-07-10", 10, 45 * 60), run("b", "2026-10-20", 10, 55 * 60)];
    const g = tierGraphData(runs, "m", 1992, "2026-12-25")!;
    expect(g.current).toBeNull(); // 오늘은 둘 다 56일 밖 — 쉬는 중
    expect(g.segments.length).toBe(2);
    for (const seg of g.segments) {
      expect(seg.length).toBeGreaterThanOrEqual(2); // 평평한 선(시작점+이탈일)
      const start = parseD(seg[0].date), end = parseD(seg[seg.length - 1].date);
      const days = Math.round((end.getTime() - start.getTime()) / 86400000);
      expect(days).toBe(56);
      expect(seg[seg.length - 1].score).toBe(seg[0].score); // 평평함
    }
  });

  it("start/best가 segments·dots에서 올바르게 뽑힘", () => {
    const runs = [run("a", "2026-12-01", 5, 1600), run("b", "2026-12-10", 5, 1400)];
    const g = tierGraphData(runs, "m", 1995, "2026-12-20")!;
    expect(g.start).toBe(g.segments[0][0].score);
    expect(g.best).toBe(Math.max(...g.dots.map((d) => d.score)));
  });
});

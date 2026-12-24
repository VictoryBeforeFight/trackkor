import { describe, it, expect } from "vitest";
import { tierGraphData, type Run } from "./tier";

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

  it("선은 그 날짜 기준 최근 56일 최고 점수 — 창 밖 과거 기록은 끌어오지 않음", () => {
    // 1월 기록(아주 높은 점수)은 12월 라인 계산의 56일 창 밖이라 끌어오면 안 됨
    const runs = [
      run("jan", "2026-01-01", 5, 1000),
      run("a", "2026-12-01", 5, 1600), // 낮은 점수
      run("b", "2026-12-10", 5, 1500), // 더 높은 점수
    ];
    const g = tierGraphData(runs, "m", 1995, "2026-12-20")!;
    expect(g.line.length).toBe(2);
    // b가 a보다 56일 안에서 더 높은 점수이므로, a 시점 라인은 a 자신의 점수와 같아야 함
    expect(g.line[0].score).toBe(g.dots[0].score);
    // b 시점 라인은 a·b 중 최고(더 높은 쪽인 b)
    expect(g.line[1].score).toBeGreaterThanOrEqual(g.line[0].score);
  });

  it("start/current/best가 line·dots에서 올바르게 뽑힘", () => {
    const runs = [run("a", "2026-12-01", 5, 1600), run("b", "2026-12-10", 5, 1400)];
    const g = tierGraphData(runs, "m", 1995, "2026-12-20")!;
    expect(g.start).toBe(g.line[0].score);
    expect(g.current).toBe(g.line[g.line.length - 1].score);
    expect(g.best).toBe(Math.max(...g.dots.map((d) => d.score)));
  });
});

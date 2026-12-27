import { describe, it, expect } from "vitest";
import type { Run } from "./tier";
import {
  allSeasonsWithRuns, currentSeasonView, pastSeasonsWithRuns, previousSeasonKey, seasonDateRange, seasonDay, seasonFinaleDue,
  seasonIGa, seasonKeyOf, seasonKeyStr, seasonLabel, seasonMonthRange, seasonProgress, seasonRange,
} from "./season";

/* tierScoreOf는 실제 시계로 "오늘보다 뒤" 기록을 거릅니다(점수 계산은 바꾸지 않으므로 그대로 둠) —
   그래서 아래 allSeasonsWithRuns/seasonFinaleDue 테스트의 기록 날짜는 전부 샌드박스의 실제
   오늘(2026-12-27)보다 앞선 값만 씁니다. 날짜 계산 자체(seasonKeyOf 등)는 실제 기록을 만들지
   않으니 그 제약이 없어 2027년 값을 그대로 씁니다. */
function run(id: string, date: string, km = 5, sec = 1500): Run {
  return { id, date, course: "", km, sec, hr: "", note: "" };
}

describe("seasonKeyOf / 분기 경계", () => {
  it("1~3월은 시즌 1, 4~6월은 시즌 2, 7~9월은 시즌 3, 10~12월은 시즌 4", () => {
    expect(seasonKeyOf("2027-01-01")).toEqual({ year: 2027, num: 1 });
    expect(seasonKeyOf("2027-03-31")).toEqual({ year: 2027, num: 1 });
    expect(seasonKeyOf("2027-04-01")).toEqual({ year: 2027, num: 2 });
    expect(seasonKeyOf("2027-06-30")).toEqual({ year: 2027, num: 2 });
    expect(seasonKeyOf("2027-07-01")).toEqual({ year: 2027, num: 3 });
    expect(seasonKeyOf("2027-09-30")).toEqual({ year: 2027, num: 3 });
    expect(seasonKeyOf("2027-10-01")).toEqual({ year: 2027, num: 4 });
    expect(seasonKeyOf("2027-12-31")).toEqual({ year: 2027, num: 4 });
  });

  it("시즌 첫날·마지막 날 — 경계 바로 안팎의 기록이 서로 다른 시즌으로 들어감", () => {
    expect(seasonKeyStr(seasonKeyOf("2027-06-30"))).toBe("2027-2");
    expect(seasonKeyStr(seasonKeyOf("2027-07-01"))).toBe("2027-3");
  });

  it("연도 넘김: 12월 31일과 다음 해 1월 1일은 다른 시즌", () => {
    expect(seasonKeyStr(seasonKeyOf("2026-12-31"))).toBe("2026-4");
    expect(seasonKeyStr(seasonKeyOf("2027-01-01"))).toBe("2027-1");
  });

  it("라벨과 날짜 범위", () => {
    const k = seasonKeyOf("2027-02-15");
    expect(seasonLabel(k)).toBe("2027 시즌 1");
    expect(seasonRange(k)).toEqual({ from: "2027-01-01", to: "2027-03-31" });
    const k4 = seasonKeyOf("2027-11-01");
    expect(seasonRange(k4)).toEqual({ from: "2027-10-01", to: "2027-12-31" });
  });
});

describe("allSeasonsWithRuns", () => {
  it("성별·출생 연도가 없으면 빈 배열", () => {
    const runs = [run("a", "2026-02-01")];
    expect(allSeasonsWithRuns(runs, "", undefined, "2026-02-02")).toEqual([]);
    expect(allSeasonsWithRuns(runs, "m", undefined, "2026-02-02")).toEqual([]);
  });

  it("기록이 없는 시즌은 목록에서 빠짐(시즌을 건너뛰어도 목록에 빈 칸으로 안 남음)", () => {
    const runs = [run("a", "2026-01-15"), run("b", "2026-07-15")]; // 시즌 2는 기록 없음
    const seasons = allSeasonsWithRuns(runs, "m", 1995, "2026-08-01");
    expect(seasons.map((s) => s.key)).toEqual(["2026-1", "2026-3"]);
  });

  it("미래 날짜(기준일보다 뒤) 기록은 빠짐", () => {
    const runs = [run("a", "2026-01-15"), run("later", "2026-07-01")];
    const seasons = allSeasonsWithRuns(runs, "m", 1995, "2026-02-01");
    expect(seasons.map((s) => s.key)).toEqual(["2026-1"]);
  });

  it("나중에 넣은 기록이 지난 시즌에 바로 반영됨(저장된 값이 아니라 매번 재계산)", () => {
    const base = [run("a", "2026-01-10", 5, 1500)];
    const before = allSeasonsWithRuns(base, "m", 1995, "2026-05-01");
    const withLate = [...base, run("late", "2026-01-20", 5, 1300)]; // 더 빠른(더 높은 점수) 기록을 1월에 추가
    const after = allSeasonsWithRuns(withLate, "m", 1995, "2026-05-01");
    expect(after[0].score).toBeGreaterThan(before[0].score);
  });

  it("시즌이 끝났는지(ended)는 기준일이 그 시즌 마지막 날보다 뒤일 때만", () => {
    const runs = [run("a", "2026-02-01")];
    expect(allSeasonsWithRuns(runs, "m", 1995, "2026-03-31")[0].ended).toBe(false); // 마지막 날 당일
    expect(allSeasonsWithRuns(runs, "m", 1995, "2026-04-01")[0].ended).toBe(true); // 다음 날
  });

  it("빈 기록이면 빈 배열", () => {
    expect(allSeasonsWithRuns([], "m", 1995, "2026-02-01")).toEqual([]);
  });
});

describe("seasonFinaleDue — 마무리 화면 대상 판정", () => {
  it("끝난 시즌이 없으면 null", () => {
    const runs = [run("a", "2026-02-01")];
    const seasons = allSeasonsWithRuns(runs, "m", 1995, "2026-02-15");
    expect(seasonFinaleDue(seasons, "2026-1")).toBeNull();
  });

  it("이미 확인한 시즌(seasonSeen)이면 null, 새로 끝난 시즌이면 그 시즌 반환", () => {
    const runs = [run("a", "2026-01-10"), run("b", "2026-04-10")];
    const seasons = allSeasonsWithRuns(runs, "m", 1995, "2026-07-05");
    expect(seasonFinaleDue(seasons, "2026-2")).toBeNull(); // 이미 봄
    expect(seasonFinaleDue(seasons, "2026-1")).not.toBeNull();
    expect(seasonFinaleDue(seasons, "2026-1")!.key).toBe("2026-2");
  });

  it("여러 시즌이 지났으면 가장 최근 시즌만 반환", () => {
    const runs = [run("a", "2025-01-10"), run("b", "2025-07-10"), run("c", "2026-01-10")];
    const seasons = allSeasonsWithRuns(runs, "m", 1995, "2026-04-05");
    const due = seasonFinaleDue(seasons, undefined);
    expect(due!.key).toBe("2026-1"); // 2025-1, 2025-3도 끝났지만 가장 최근 것만
  });

  it("이 기능이 처음 들어간 날 — seasonSeen을 그날의 '바로 전 시즌'으로 두면 옛 시즌 마무리가 안 뜸", () => {
    const runs = [run("a", "2025-01-10"), run("b", "2025-07-10")]; // 옛 시즌들
    const seasons = allSeasonsWithRuns(runs, "m", 1995, "2026-01-05");
    const migratedSeen = previousSeasonKey("2026-01-05"); // "지금 시즌"이 아니라 그 바로 전 시즌
    expect(seasonFinaleDue(seasons, seasonKeyStr(migratedSeen))).toBeNull();
  });

  it("마이그레이션 기본값을 '지금 시즌'으로 두면 그 시즌이 끝나도 마무리가 영영 안 뜸(검수에서 발견한 버그) — '바로 전 시즌'이면 정상적으로 뜸", () => {
    const oldRuns = [run("a", "2025-01-10"), run("b", "2025-07-10")];
    // 2026-01-05에 이 기능을 처음 켰을 때 진행 중이던 시즌(2026-1)에 나중에 기록을 넣음
    const runsWithCurrentSeason = [...oldRuns, run("c", "2026-02-01")];
    const laterAsOf = "2026-04-05"; // 2026-1이 끝난 뒤

    const buggyDefault = seasonKeyStr(seasonKeyOf("2026-01-05")); // 옛 버그: "지금 시즌"을 기본값으로 씀
    const fixedDefault = seasonKeyStr(previousSeasonKey("2026-01-05")); // 수정: "바로 전 시즌"

    const seasons = allSeasonsWithRuns(runsWithCurrentSeason, "m", 1995, laterAsOf);
    expect(seasonFinaleDue(seasons, buggyDefault)).toBeNull(); // 버그 재현: 영영 안 뜸
    expect(seasonFinaleDue(seasons, fixedDefault)?.key).toBe("2026-1"); // 수정 후: 정상적으로 뜸
  });
});

describe("조사·기간 표시", () => {
  it("seasonIGa — 끝 숫자가 1·3이면 이, 2·4면 가", () => {
    expect(seasonIGa("2027 시즌 1")).toBe("이");
    expect(seasonIGa("2027 시즌 2")).toBe("가");
    expect(seasonIGa("2027 시즌 3")).toBe("이");
    expect(seasonIGa("2027 시즌 4")).toBe("가");
  });
  it("seasonMonthRange / seasonDateRange / seasonDay", () => {
    expect(seasonMonthRange({ year: 2027, num: 3 })).toBe("7월 ~ 9월");
    expect(seasonDateRange({ from: "2027-01-01", to: "2027-03-31" })).toBe("1월 1일 ~ 3월 31일");
    expect(seasonDay("2027-01-01")).toBe("1월 1일");
    expect(seasonDay("2027-03-31")).toBe("3월 31일");
  });
});

describe("seasonProgress — 지난 날 막대", () => {
  it("1월 1일~3월 31일(90일) 기준 첫날·중간·마지막 날", () => {
    const range = { from: "2027-01-01", to: "2027-03-31" };
    expect(seasonProgress(range, "2027-01-01")).toEqual({ total: 90, passed: 1, daysLeft: 89 });
    expect(seasonProgress(range, "2027-03-31")).toEqual({ total: 90, passed: 90, daysLeft: 0 }); // 마지막 날 — "오늘 끝나요"
  });
});

describe("currentSeasonView — 이번 시즌 칸", () => {
  it("프로필이 없으면 null(칸을 숨김)", () => {
    expect(currentSeasonView([run("a", "2026-02-01")], "", undefined, "2026-02-15")).toBeNull();
  });

  it("이번 시즌에 기록이 없으면 grade/score가 null이어도 기간·진행률은 있음", () => {
    const v = currentSeasonView([run("a", "2025-07-01")], "m", 1995, "2026-02-15"); // 지난 시즌 기록만
    expect(v).not.toBeNull();
    expect(v!.label).toBe("2026 시즌 1");
    expect(v!.grade).toBeNull();
    expect(v!.score).toBeNull();
    expect(v!.total).toBe(90);
  });

  it("이번 시즌 기록 중 최고 점수의 등급을 돌려줌(다른 시즌 기록은 안 섞임)", () => {
    const runs = [
      run("a", "2025-07-01", 10, 2800), // 지난 시즌 — 안 섞여야 함
      run("b", "2026-02-01", 5, 1500),
      run("c", "2026-02-10", 5, 1300), // 이번 시즌 중 더 빠름 → 최고 점수
    ];
    const v = currentSeasonView(runs, "m", 1995, "2026-02-15")!;
    expect(v.grade).not.toBeNull();
    expect(v.score).toBeGreaterThan(0);
  });
});

describe("pastSeasonsWithRuns — 지난 시즌 목록", () => {
  it("이번 시즌은 빼고, 기록 없는 시즌은 건너뛰고, 최근 것부터", () => {
    const runs = [run("a", "2025-01-10"), run("b", "2025-07-10"), run("c", "2026-02-01")]; // 2026-1은 이번 시즌
    const past = pastSeasonsWithRuns(runs, "m", 1995, "2026-02-15");
    expect(past.map((s) => s.key)).toEqual(["2025-3", "2025-1"]); // 2025-2는 기록 없어 빠짐, 2026-1은 이번 시즌이라 빠짐
  });

  it("지난 시즌 기록이 없으면 빈 배열", () => {
    expect(pastSeasonsWithRuns([run("a", "2026-02-01")], "m", 1995, "2026-02-15")).toEqual([]);
  });
});

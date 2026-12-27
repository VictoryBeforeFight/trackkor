import { describe, it, expect } from "vitest";
import { decideTierViewState, decideRankBanner, isLoggedOutForRanking } from "./screenStates";
import type { Run } from "./tier";

function run(km: number, date: string, sec = km * 300): Run {
  return { id: "r" + date, date, course: "", km, sec, hr: "", note: "" };
}

const TODAY = new Date().toISOString().slice(0, 10);

describe("decideTierViewState", () => {
  it("성별·출생연도가 없으면 no-profile", () => {
    expect(decideTierViewState("", undefined, [])).toBe("no-profile");
    expect(decideTierViewState("m", undefined, [])).toBe("no-profile");
  });
  it("프로필은 있는데 5km 이상 기록이 없으면 no-record", () => {
    expect(decideTierViewState("m", 1996, [])).toBe("no-record");
    expect(decideTierViewState("m", 1996, [run(3, TODAY)])).toBe("no-record");
  });
  it("최근 56일 안에 5km 이상 기록이 있으면 normal", () => {
    expect(decideTierViewState("m", 1996, [run(5, TODAY)])).toBe("normal");
  });
  it("과거엔 5km 이상 기록이 있었는데 최근 56일엔 없으면 resting", () => {
    const old = new Date();
    old.setDate(old.getDate() - 100);
    expect(decideTierViewState("m", 1996, [run(5, old.toISOString().slice(0, 10))])).toBe("resting");
  });
});

describe("decideRankBanner", () => {
  it("온라인이고 에러도 없으면 안 보여줌", () => {
    expect(decideRankBanner(true, false, true)).toBe("none");
  });
  it("오프라인이고 전에 받아 둔 목록이 있으면 캐시 보여줌", () => {
    expect(decideRankBanner(false, false, true)).toBe("offline-with-cache");
  });
  it("오프라인이고 받아 둔 목록도 없으면 빈 상태용 안내", () => {
    expect(decideRankBanner(false, false, false)).toBe("offline-empty");
  });
  it("온라인이어도 마지막 조회가 실패했으면(boardError) 빈 목록으로 보여주지 않는다", () => {
    expect(decideRankBanner(true, true, false)).toBe("offline-empty");
    expect(decideRankBanner(true, true, true)).toBe("offline-with-cache");
  });
});

describe("isLoggedOutForRanking — 익명 로그인은 코스 랭킹 화면에선 로그아웃처럼", () => {
  it("토큰이 없으면 로그아웃", () => {
    expect(isLoggedOutForRanking(undefined, false)).toBe(true);
  });
  it("메일로 로그인(토큰 있고 익명 아님)이면 로그인 상태", () => {
    expect(isLoggedOutForRanking("tok", false)).toBe(false);
  });
  it("토큰이 있어도 익명 세션이면 로그아웃처럼 보임", () => {
    expect(isLoggedOutForRanking("tok", true)).toBe(true);
  });
});

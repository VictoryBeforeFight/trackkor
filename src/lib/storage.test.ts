import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { KEY, didLoadStorageFail, loadStorage, seed } from "./storage";
import { allSeasonsWithRuns, seasonFinaleDue } from "./season";

// 이 프로젝트의 유닛 테스트는 jsdom 없이(node 환경) 돌아가서, localStorage를 쓰는 테스트만
// 최소한의 가짜 구현을 직접 둡니다.
function fakeLocalStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => { m.set(k, v); },
    clear: () => m.clear(),
  };
}
(globalThis as any).localStorage = fakeLocalStorage();

describe("didLoadStorageFail — 못 읽은 것과 '처음부터 없음'을 구분(D1 재검수 피드백 5번)", () => {
  beforeEach(() => localStorage.clear());

  it("저장한 적 없으면(raw가 null) 실패가 아님", () => {
    loadStorage();
    expect(didLoadStorageFail()).toBe(false);
  });
  it("깨진 JSON이면 실패로 표시", () => {
    localStorage.setItem(KEY, "{이건 json이 아님");
    loadStorage();
    expect(didLoadStorageFail()).toBe(true);
  });
  it("읽기 자체가 던지면(저장소가 막힘) 실패로 표시", () => {
    const real = (globalThis as any).localStorage.getItem;
    (globalThis as any).localStorage.getItem = () => { throw new Error("막힘"); };
    loadStorage();
    expect(didLoadStorageFail()).toBe(true);
    (globalThis as any).localStorage.getItem = real;
  });
  it("실패 뒤 정상적으로 다시 읽으면 꺼짐", () => {
    localStorage.setItem(KEY, "{이건 json이 아님");
    loadStorage();
    expect(didLoadStorageFail()).toBe(true);
    localStorage.setItem(KEY, JSON.stringify(seed()));
    loadStorage();
    expect(didLoadStorageFail()).toBe(false);
  });
});

describe("loadStorage — goalSet 과거 호환", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("goalSet이 아예 없고 goal이 기본값(25)이 아니면 goalSet을 true로 본다", () => {
    const s = { ...seed(), goal: 40 };
    delete (s as any).goalSet;
    localStorage.setItem(KEY, JSON.stringify(s));
    expect(loadStorage().goalSet).toBe(true);
  });

  it("goalSet이 없고 goal도 기본값(25)이면 goalSet을 true로 보지 않는다", () => {
    const s = { ...seed(), goal: 25 };
    delete (s as any).goalSet;
    localStorage.setItem(KEY, JSON.stringify(s));
    expect(loadStorage().goalSet).toBeFalsy();
  });

  it("goalSet이 이미 true면 그대로 둔다", () => {
    const s = { ...seed(), goal: 25, goalSet: true };
    localStorage.setItem(KEY, JSON.stringify(s));
    expect(loadStorage().goalSet).toBe(true);
  });
});

describe("loadStorage — seasonSeen 마이그레이션", () => {
  beforeEach(() => {
    localStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("seasonSeen이 없으면 '지금 시즌'이 아니라 그 바로 전 시즌으로 채움", () => {
    vi.setSystemTime(new Date(2027, 1, 10)); // 2027-02-10 — 시즌 2027-1
    expect(loadStorage().seasonSeen).toBe("2026-4");
  });

  it("채운 값을 그 자리에서 저장해서, 나중에 다시 불러와도 처음 계산한 기준을 그대로 씀(다시 계산 안 됨)", () => {
    vi.setSystemTime(new Date(2027, 2, 20)); // 2027-03-20 — 아직 2027-1 안
    expect(loadStorage().seasonSeen).toBe("2026-4");

    vi.setSystemTime(new Date(2027, 3, 2)); // 2027-04-02 — 2027-2로 넘어간 뒤
    // 이 시점 기준으로 다시 계산하면 "바로 전 시즌"이 2027-1이 돼 버려서 2027-1 마무리를
    // 영영 못 보게 되므로, 저장된 2026-4가 그대로 읽혀야 합니다.
    expect(loadStorage().seasonSeen).toBe("2026-4");
  });

  it("검수 재현: 2027-02-10에 처음 열고 그날 기록을 넣은 뒤 2027-04-01에 다시 열면 2027-1 마무리 대상이 됨", () => {
    vi.setSystemTime(new Date(2027, 1, 10)); // 2027-02-10
    const s1 = loadStorage();
    expect(s1.seasonSeen).toBe("2026-4");
    s1.tierGender = "m";
    s1.tierBirthYear = 1995;
    s1.runs = [{ id: "1", date: "2027-02-10", course: "", km: 5, sec: 1500, hr: "", note: "" }];
    localStorage.setItem(KEY, JSON.stringify(s1));

    vi.setSystemTime(new Date(2027, 3, 1)); // 2027-04-01
    const s2 = loadStorage();
    expect(s2.seasonSeen).toBe("2026-4"); // 다시 계산되지 않고 그대로 유지
    const seasons = allSeasonsWithRuns(s2.runs, s2.tierGender, s2.tierBirthYear, "2027-04-01");
    expect(seasonFinaleDue(seasons, s2.seasonSeen)?.key).toBe("2027-1");
  });
});

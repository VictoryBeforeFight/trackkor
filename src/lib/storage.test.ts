import { describe, it, expect, beforeEach } from "vitest";
import { KEY, loadStorage, seed } from "./storage";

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

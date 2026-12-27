import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CREW_FEATURE_KEY,
  CREW_SERVER_READY,
  crewBackendMode,
  crewGet,
  ensureCrewDemoReady,
  signInAnonymously,
} from "./crewClient";
import { peekCrewFake, resetCrewFake } from "./crewFake";

function fakeLocalStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
  };
}

describe("crewBackendMode — 실제/가짜를 고르는 단 하나의 분기점", () => {
  const realLS = (globalThis as any).localStorage;
  beforeEach(() => {
    (globalThis as any).localStorage = fakeLocalStorage();
  });
  afterEach(() => {
    (globalThis as any).localStorage = realLS;
  });
  it("기능 스위치가 꺼져 있으면 off", () => {
    expect(crewBackendMode()).toBe("off");
  });
  it("스위치는 켜졌지만 CREW_SERVER_READY가 false면 demo(지금은 늘 이 경우)", () => {
    localStorage.setItem(CREW_FEATURE_KEY, "1");
    expect(CREW_SERVER_READY).toBe(false);
    expect(crewBackendMode()).toBe("demo");
  });
});

describe("크루 요청이 실제 서버로 나가지 않음(검수 3번 테스트 요청)", () => {
  const realLS = (globalThis as any).localStorage;
  const realLocation = (globalThis as any).location;
  beforeEach(() => {
    (globalThis as any).localStorage = fakeLocalStorage();
    resetCrewFake("none");
  });
  afterEach(() => {
    (globalThis as any).localStorage = realLS;
    (globalThis as any).location = realLocation;
    vi.unstubAllGlobals();
  });
  it("스위치 꺼짐 → crewGet을 불러도 fetch(실제 네트워크)는 한 번도 안 탐", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await crewGet({ token: "tok", exp: Date.now() + 999999 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("스위치 켜짐 + CREW_SERVER_READY=false → crewGet/signInAnonymously 전부 fetch 안 탐(가짜로만 응답)", async () => {
    localStorage.setItem(CREW_FEATURE_KEY, "1");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await crewGet({ token: "tok", exp: Date.now() + 999999 });
    await signInAnonymously();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("ensureCrewDemoReady", () => {
  const realLS = (globalThis as any).localStorage;
  const realLocation = (globalThis as any).location;
  beforeEach(() => {
    (globalThis as any).localStorage = fakeLocalStorage();
    localStorage.setItem(CREW_FEATURE_KEY, "1");
  });
  afterEach(() => {
    (globalThis as any).localStorage = realLS;
    (globalThis as any).location = realLocation;
  });
  it("?crewDemo=값이 있으면 가짜 서버를 그 시나리오로 맞춤", () => {
    (globalThis as any).location = { search: "?crewDemo=solo-no-tier" };
    ensureCrewDemoReady();
    const s = peekCrewFake();
    expect(s?.members[0].is_leader).toBe(true);
  });
});

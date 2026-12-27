import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CREW_FEATURE_KEY,
  CREW_SERVER_READY,
  crewBackendMode,
  crewCreate,
  crewGet,
  crewNickOf,
  ensureCrewDemoReady,
  isDemoAuthState,
  shouldAttemptTierReport,
  signInAnonymously,
} from "./crewClient";
import { peekCrewFake, resetCrewFake } from "./crewFake";
import { ensureToken, loadMe } from "./supabase";
import type { AuthState } from "./storage";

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
  it("?crewNick=값이 있으면 crewNickOf가 A.nick 대신 그 값을 돌려줌(검수 피드백 7번 — 주소만으로 '이미 닉네임 있는 사람' 열기)", () => {
    (globalThis as any).location = { search: "?crewDemo=invite-preview&crewNick=기존닉" };
    ensureCrewDemoReady();
    expect(crewNickOf({})).toBe("기존닉");
    expect(crewNickOf({ nick: "진짜닉" })).toBe("기존닉"); // 가짜 값이 진짜 A.nick보다 우선
  });
  it("?crewNick=이 없으면 crewNickOf는 A.nick을 그대로 돌려줌", () => {
    (globalThis as any).location = { search: "?crewDemo=invite-preview" };
    ensureCrewDemoReady();
    expect(crewNickOf({ nick: "진짜닉" })).toBe("진짜닉");
    expect(crewNickOf({})).toBeUndefined();
  });
  it("A.nick에는 직접 쓰지 않음 — 가짜 닉네임이 진짜 로그인 저장 자리로 샐 수 없음(검수 피드백)", () => {
    (globalThis as any).location = { search: "?crewDemo=invite-preview&crewNick=기존닉" };
    const before: AuthState = { token: "mail-tok", nick: null };
    ensureCrewDemoReady();
    expect(before.nick).toBeNull(); // ensureCrewDemoReady가 기존 AuthState 객체를 건드리지 않음
  });
  it("crewCreate 등 가짜 서버로 가는 요청에는 ?crewNick= 값이 A.nick 대신 들어가지만, 원본 A는 그대로", async () => {
    (globalThis as any).location = { search: "?crewDemo=none&crewNick=기존닉" };
    resetCrewFake("none");
    ensureCrewDemoReady();
    const A: AuthState = { token: "tok", nick: null };
    const r = await crewCreate(A, "새크루", "입력창에쓴닉"); // nickname 인자는 A.nick이 있으면 무시됨
    expect(r.name).toBe("새크루");
    const got = peekCrewFake();
    expect(got?.members[0].nickname).toBe("기존닉"); // 입력창 값이 아니라 crewNick 값으로 생성됨
    expect(A.nick).toBeNull(); // 원본 A 객체는 안 바뀜 — saveAuth로 새어나갈 값이 없음
  });
});

function fakeJwt(payload: object): string {
  const seg = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${seg({ alg: "none" })}.${seg(payload)}.sig`;
}

describe("isDemoAuthState — 가짜 익명 세션은 저장하면 안 된다는 판단(검수 피드백 5번)", () => {
  const realLS = (globalThis as any).localStorage;
  beforeEach(() => {
    (globalThis as any).localStorage = fakeLocalStorage();
  });
  afterEach(() => {
    (globalThis as any).localStorage = realLS;
  });
  it("demo 모드(CREW_SERVER_READY=false)의 익명 세션은 true", () => {
    localStorage.setItem(CREW_FEATURE_KEY, "1");
    expect(crewBackendMode()).toBe("demo");
    const A = { token: fakeJwt({ sub: "anon-1", is_anonymous: true }), uid: "anon-1" };
    expect(isDemoAuthState(A)).toBe(true);
  });
  it("익명이 아니면(메일 로그인 등) false", () => {
    localStorage.setItem(CREW_FEATURE_KEY, "1");
    const A = { token: fakeJwt({ sub: "mail-user-1" }), uid: "mail-user-1" };
    expect(isDemoAuthState(A)).toBe(false);
  });

  it("가짜 익명 세션은 저장소에 안 남아서, 다음에 ensureToken/loadMe가 그 세션으로 운영 서버에 요청을 0건 보냄(검수 피드백 5번 테스트 요청)", async () => {
    localStorage.setItem(CREW_FEATURE_KEY, "1");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const r = await signInAnonymously();
    expect(r.ok).toBe(true);
    const fakeA = (r as any).A;
    expect(isDemoAuthState(fakeA)).toBe(true);
    // AppContext의 saveAuthUnlessDemo가 하는 일을 그대로 재현: demo면 저장을 건너뜀.
    if (!isDemoAuthState(fakeA)) localStorage.setItem("track_auth_v1", JSON.stringify(fakeA));
    expect(localStorage.getItem("track_auth_v1")).toBeNull();
    // 저장이 안 됐으니, 새로고침 뒤 loadAuth는 빈 상태를 돌려주고 — 그 상태로
    // ensureToken/loadMe를 불러도 fetch는 한 번도 안 탐(토큰/uid가 없어서 아예 안 나감).
    const reloaded = JSON.parse(localStorage.getItem("track_auth_v1") || "{}");
    await ensureToken(reloaded);
    await loadMe(reloaded);
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe("shouldAttemptTierReport — 실제 서버에서는 주소 값과 상관없이 늘 켜짐(D1 재검수 피드백 1번)", () => {
  const realLS = (globalThis as any).localStorage;
  beforeEach(() => {
    (globalThis as any).localStorage = fakeLocalStorage();
  });
  afterEach(() => {
    (globalThis as any).localStorage = realLS;
  });

  it("real이면 ?crewReport 없어도 true", () => {
    localStorage.setItem(CREW_FEATURE_KEY, "1");
    expect(shouldAttemptTierReport("real")).toBe(true);
  });
  it("demo면 ?crewReport=1 없이는 false", () => {
    localStorage.setItem(CREW_FEATURE_KEY, "1");
    expect(shouldAttemptTierReport("demo")).toBe(false);
  });
  it("off면(크루 기능 자체가 꺼짐) false", () => {
    expect(shouldAttemptTierReport("off")).toBe(false);
  });
});

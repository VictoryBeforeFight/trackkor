import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CREW_FEATURE_KEY,
  CREW_SERVER_READY,
  clearTierReportState,
  codePointLength,
  crewCreate,
  crewErrorCode,
  crewGet,
  crewPreview,
  crewRename,
  getCrewDemoFault,
  getCrewDemoNick,
  getCrewDemoScenario,
  isAnonymousSession,
  isCrewFeatureOn,
  isTierReportOn,
  loadTierReportState,
  saveTierReportState,
  shouldReportTier,
  signInAnonymously,
  tierReportPayload,
} from "./crew";
import type { Run } from "./tier";

function fakeLocalStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      m.set(k, v);
    },
    removeItem: (k: string) => {
      m.delete(k);
    },
    clear: () => m.clear(),
  };
}
(globalThis as any).localStorage = fakeLocalStorage();

describe("isCrewFeatureOn — 기본 꺼짐", () => {
  beforeEach(() => localStorage.clear());
  it("아무것도 안 하면 꺼짐", () => {
    expect(isCrewFeatureOn()).toBe(false);
  });
  it("track_crew_on=1이면 켜짐", () => {
    localStorage.setItem(CREW_FEATURE_KEY, "1");
    expect(isCrewFeatureOn()).toBe(true);
  });
  it("1이 아닌 값은 꺼짐으로 취급", () => {
    localStorage.setItem(CREW_FEATURE_KEY, "true");
    expect(isCrewFeatureOn()).toBe(false);
  });
});

describe("getCrewDemoScenario", () => {
  const realLocation = (globalThis as any).location;
  beforeEach(() => localStorage.setItem(CREW_FEATURE_KEY, "1"));
  afterEach(() => {
    (globalThis as any).location = realLocation;
    localStorage.clear();
  });
  it("location이 없으면 null", () => {
    delete (globalThis as any).location;
    expect(getCrewDemoScenario()).toBeNull();
  });
  it("track_crew_on이 꺼져 있으면 주소에 있어도 null(누구나 주소만으로 못 열게)", () => {
    localStorage.clear();
    (globalThis as any).location = { search: "?crewDemo=normal" };
    expect(getCrewDemoScenario()).toBeNull();
  });
  it("?crewDemo=값을 그대로 돌려줌", () => {
    (globalThis as any).location = { search: "?crewDemo=normal" };
    expect(getCrewDemoScenario()).toBe("normal");
  });
  it("없으면 null", () => {
    (globalThis as any).location = { search: "" };
    expect(getCrewDemoScenario()).toBeNull();
  });
});

describe("crewErrorCode", () => {
  it("알려진 코드는 그대로", () => {
    expect(crewErrorCode(new Error("leader_only"))).toBe("leader_only");
    expect(crewErrorCode(new Error("already_in_crew"))).toBe("already_in_crew");
  });
  it("모르는 메시지는 unknown — 영어 코드가 아닌 걸 화면에 그대로 보여주면 안 되므로", () => {
    expect(crewErrorCode(new Error("fetch failed"))).toBe("unknown");
    expect(crewErrorCode(new Error(""))).toBe("unknown");
    expect(crewErrorCode("문자열 에러")).toBe("unknown");
  });
});

function run(date: string, km = 5, sec = 1500): Run {
  return { id: date, date, course: "c", km, sec, hr: "", note: "" };
}

describe("tierReportPayload", () => {
  it("티어 프로필 없으면 둘 다 null", () => {
    expect(tierReportPayload([run("2026-12-20")], "", undefined)).toEqual({
      tier_name: null,
      tier_until: null,
    });
  });
  it("기록 없으면 둘 다 null", () => {
    expect(tierReportPayload([], "m", 1990)).toEqual({ tier_name: null, tier_until: null });
  });
  it("티어 있으면 grade.name과 lastDate+55일", () => {
    const p = tierReportPayload([run("2026-12-20")], "m", 1990);
    expect(p.tier_name).not.toBeNull();
    expect(p.tier_until).toBe("2027-02-13"); // 2026-12-20 + 55일
  });
});

describe("shouldReportTier", () => {
  const crewId = "crew-1";
  const sameMonthPrev = { crew_id: crewId, tier_name: "골드 2", tier_until: "2027-01-01", reportedMonth: "2026-12" };
  it("이전 보고 상태가 없으면 true(크루에 막 들어간 경우)", () => {
    expect(shouldReportTier(undefined, { tier_name: "골드 2", tier_until: "2027-01-01" }, crewId, "2026-12")).toBe(true);
  });
  it("값이 같고 달도 같고 크루도 같으면 false", () => {
    expect(
      shouldReportTier(sameMonthPrev, { tier_name: "골드 2", tier_until: "2027-01-01" }, crewId, "2026-12"),
    ).toBe(false);
  });
  it("티어 이름이 바뀌면 true", () => {
    expect(
      shouldReportTier(sameMonthPrev, { tier_name: "골드 1", tier_until: "2027-01-01" }, crewId, "2026-12"),
    ).toBe(true);
  });
  it("tier_until만 바뀌어도 true(기록이 갱신된 경우)", () => {
    expect(
      shouldReportTier(sameMonthPrev, { tier_name: "골드 2", tier_until: "2027-01-02" }, crewId, "2026-12"),
    ).toBe(true);
  });
  it("값이 같아도 보고한 달이 바뀌면 true", () => {
    expect(
      shouldReportTier(sameMonthPrev, { tier_name: "골드 2", tier_until: "2027-01-01" }, crewId, "2027-01"),
    ).toBe(true);
  });
  it("값·달이 같아도 크루가 바뀌면 true(크루를 나가고 다른 크루에 들어간 경우)", () => {
    expect(
      shouldReportTier(sameMonthPrev, { tier_name: "골드 2", tier_until: "2027-01-01" }, "crew-2", "2026-12"),
    ).toBe(true);
  });
  it("티어가 없어졌을 때(null,null)도 비교해서 판단", () => {
    const prevNull = { crew_id: crewId, tier_name: null, tier_until: null, reportedMonth: "2026-12" };
    expect(shouldReportTier(prevNull, { tier_name: null, tier_until: null }, crewId, "2026-12")).toBe(false);
    expect(shouldReportTier(sameMonthPrev, { tier_name: null, tier_until: null }, crewId, "2026-12")).toBe(true);
  });
});

describe("isTierReportOn", () => {
  const realLocation = (globalThis as any).location;
  afterEach(() => {
    (globalThis as any).location = realLocation;
    localStorage.clear();
  });
  it("기본은 꺼짐(크루 기능이 켜져 있고 주소에 있어도)", () => {
    (globalThis as any).location = { search: "?crewReport=1" };
    expect(isTierReportOn()).toBe(false);
  });
  it("크루 기능이 켜져 있어도 ?crewReport=1이 없으면 꺼짐", () => {
    localStorage.setItem(CREW_FEATURE_KEY, "1");
    (globalThis as any).location = { search: "" };
    expect(isTierReportOn()).toBe(false);
  });
  it("크루 기능이 켜져 있고 ?crewReport=1이면 켜짐", () => {
    localStorage.setItem(CREW_FEATURE_KEY, "1");
    (globalThis as any).location = { search: "?crewReport=1" };
    expect(isTierReportOn()).toBe(true);
  });
});

describe("티어 보고 상태 저장(uid별)", () => {
  afterEach(() => localStorage.clear());
  it("저장한 적 없으면 undefined", () => {
    expect(loadTierReportState("u1")).toBeUndefined();
  });
  it("저장한 걸 같은 uid로 읽으면 그대로", () => {
    const state = { crew_id: "c1", tier_name: "골드 2", tier_until: "2027-01-01", reportedMonth: "2026-12" };
    saveTierReportState("u1", state);
    expect(loadTierReportState("u1")).toEqual(state);
  });
  it("다른 uid로 읽으면 undefined(계정이 바뀐 것)", () => {
    saveTierReportState("u1", { crew_id: "c1", tier_name: "골드 2", tier_until: "2027-01-01", reportedMonth: "2026-12" });
    expect(loadTierReportState("u2")).toBeUndefined();
  });
  it("지우면 undefined(크루를 나간 경우)", () => {
    saveTierReportState("u1", { crew_id: "c1", tier_name: "골드 2", tier_until: "2027-01-01", reportedMonth: "2026-12" });
    clearTierReportState();
    expect(loadTierReportState("u1")).toBeUndefined();
  });
});

describe("RPC 호출 — fetch에 보내는 모양", () => {
  const A = { token: "tok", refresh: "r", exp: Date.now() + 999999, uid: "u1" };
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: true, status: 200, json: () => Promise.resolve(null) }),
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  it("crewGet은 crew_get RPC를 토큰과 함께 호출", async () => {
    await crewGet(A);
    const [url, opts] = (fetch as any).mock.calls[0];
    expect(url).toMatch(/\/rest\/v1\/rpc\/crew_get$/);
    expect(opts.method).toBe("POST");
    expect(opts.headers.Authorization).toBe("Bearer tok");
    expect(JSON.parse(opts.body)).toEqual({});
  });
  it("crewPreview는 토큰 없이(anon) 호출 — Authorization 헤더가 없어야 함", async () => {
    (fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => Promise.resolve([{ name: "크루", member_count: 3 }]),
    });
    const r = await crewPreview("tok-123");
    const [url, opts] = (fetch as any).mock.calls[0];
    expect(url).toMatch(/\/rest\/v1\/rpc\/crew_preview$/);
    expect(opts.headers.Authorization).toBeUndefined();
    expect(JSON.parse(opts.body)).toEqual({ p_invite_token: "tok-123" });
    expect(r).toEqual({ name: "크루", member_count: 3 });
  });
  it("crewGet은 토큰이 없으면(세션 없음) 네트워크를 타지 않고 auth_required", async () => {
    await expect(crewGet({})).rejects.toThrow("auth_required");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("crewCreate/crewRename은 이름 앞뒤 공백을 떼고 보냄", async () => {
    (fetch as any).mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: () => Promise.resolve([{ id: "c1", name: "크루이름", invite_token: "t1" }]),
    });
    await crewCreate(A, "  크루이름  ", "러너");
    expect(JSON.parse((fetch as any).mock.calls[0][1].body).p_name).toBe("크루이름");
    (fetch as any).mockClear();
    await crewRename(A, "c1", "  새이름  ");
    expect(JSON.parse((fetch as any).mock.calls[0][1].body).p_name).toBe("새이름");
  });
  it("429/5xx/네트워크 끊김은 auth_required가 아니라 각각의 연결 에러로 구분됨", async () => {
    (fetch as any).mockResolvedValueOnce({ ok: false, status: 429, json: () => Promise.resolve(null) });
    await expect(crewGet(A)).rejects.toThrow("rate_limited");
    (fetch as any).mockResolvedValueOnce({ ok: false, status: 503, json: () => Promise.resolve(null) });
    await expect(crewGet(A)).rejects.toThrow("server");
    (fetch as any).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await expect(crewGet(A)).rejects.toThrow("offline");
  });
  it("crewErrorCode가 연결 에러 3종을 전부 알아봄(unknown이 아님)", () => {
    expect(crewErrorCode(new Error("offline"))).toBe("offline");
    expect(crewErrorCode(new Error("rate_limited"))).toBe("rate_limited");
    expect(crewErrorCode(new Error("server"))).toBe("server");
  });
});

describe("CREW_SERVER_READY — 운영 킬스위치", () => {
  it("사용자가 운영 적용을 승인하기 전까지는 반드시 false", () => {
    expect(CREW_SERVER_READY).toBe(false);
  });
});

describe("codePointLength — 서버(char_length)와 같은 글자 수", () => {
  it("일반 글자는 JS length와 같음", () => {
    expect(codePointLength("불금러닝")).toBe(4);
  });
  it("이모지(surrogate pair)는 1자로 셈 — JS length는 2로 세서 서버와 어긋났던 부분", () => {
    expect(codePointLength("러닝🏃")).toBe(3);
    expect("러닝🏃".length).toBe(4); // JS 기본 length는 2자로 셈(비교용)
  });
});

describe("getCrewDemoFault", () => {
  const realLocation = (globalThis as any).location;
  beforeEach(() => localStorage.setItem(CREW_FEATURE_KEY, "1"));
  afterEach(() => {
    (globalThis as any).location = realLocation;
    localStorage.clear();
  });
  it("track_crew_on 꺼져 있으면 null", () => {
    localStorage.clear();
    (globalThis as any).location = { search: "?crewFault=offline" };
    expect(getCrewDemoFault()).toBeNull();
  });
  it("알려진 값만 인식", () => {
    (globalThis as any).location = { search: "?crewFault=offline" };
    expect(getCrewDemoFault()).toBe("offline");
    (globalThis as any).location = { search: "?crewFault=rate_limited" };
    expect(getCrewDemoFault()).toBe("rate_limited");
    (globalThis as any).location = { search: "?crewFault=slow" };
    expect(getCrewDemoFault()).toBe("slow");
    (globalThis as any).location = { search: "?crewFault=garbage" };
    expect(getCrewDemoFault()).toBeNull();
    (globalThis as any).location = { search: "" };
    expect(getCrewDemoFault()).toBeNull();
  });
  it("server/offline_after_first도 인식(검수 피드백 7번)", () => {
    (globalThis as any).location = { search: "?crewFault=server" };
    expect(getCrewDemoFault()).toBe("server");
    (globalThis as any).location = { search: "?crewFault=offline_after_first" };
    expect(getCrewDemoFault()).toBe("offline_after_first");
  });
});

describe("getCrewDemoNick", () => {
  const realLocation = (globalThis as any).location;
  beforeEach(() => localStorage.setItem(CREW_FEATURE_KEY, "1"));
  afterEach(() => {
    (globalThis as any).location = realLocation;
    localStorage.clear();
  });
  it("track_crew_on 꺼져 있으면 null", () => {
    localStorage.clear();
    (globalThis as any).location = { search: "?crewNick=기존닉" };
    expect(getCrewDemoNick()).toBeNull();
  });
  it("값을 그대로 돌려줌, 없으면 null", () => {
    (globalThis as any).location = { search: "?crewNick=기존닉" };
    expect(getCrewDemoNick()).toBe("기존닉");
    (globalThis as any).location = { search: "" };
    expect(getCrewDemoNick()).toBeNull();
  });
});

function fakeJwt(payload: object): string {
  const seg = (o: object) =>
    btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${seg({ alg: "none" })}.${seg(payload)}.sig`;
}

describe("isAnonymousSession", () => {
  it("토큰 없으면 false", () => {
    expect(isAnonymousSession({})).toBe(false);
  });
  it("is_anonymous 클레임이 있으면 true", () => {
    expect(isAnonymousSession({ token: fakeJwt({ sub: "u1", is_anonymous: true }) })).toBe(true);
  });
  it("메일 로그인(is_anonymous 없음)은 false", () => {
    expect(isAnonymousSession({ token: fakeJwt({ sub: "u1" }) })).toBe(false);
  });
});

describe("signInAnonymously", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("성공하면 세션을 돌려줌", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ access_token: fakeJwt({ sub: "anon1", is_anonymous: true }), expires_in: 3600 }),
      }),
    );
    const r = await signInAnonymously();
    expect(r.ok).toBe(true);
    if (r.ok) expect(isAnonymousSession(r.A)).toBe(true);
  });
  it("429는 rate_limited", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 429 }));
    const r = await signInAnonymously();
    expect(r).toEqual({ ok: false, reason: "rate_limited" });
  });
  it("네트워크 끊김은 offline", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const r = await signInAnonymously();
    expect(r).toEqual({ ok: false, reason: "offline" });
  });
});

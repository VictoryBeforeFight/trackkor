import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CREW_FEATURE_KEY,
  CREW_SERVER_READY,
  checkEmailLinkConfirmed,
  clearTierReportState,
  codePointLength,
  crewCreate,
  crewErrorCode,
  crewGet,
  crewPreview,
  crewRename,
  decideTierReport,
  emailLinkBoxVisible,
  emailLinkSentRecently,
  getCrewDemoFault,
  getCrewDemoNick,
  getCrewDemoScenario,
  isAnonymousSession,
  isCrewFeatureOn,
  isPendingAnonLeaveExpired,
  isTierReportOn,
  linkEmailToAnonymous,
  loadTierReportState,
  pendingAnonCleanupOutcome,
  saveTierReportState,
  shouldCleanupOldAnonCrew,
  shouldClearSelfConfirmedPendingLeave,
  shouldReportTier,
  signInAnonymously,
  tierReportPayload,
  type TierReportAttempt,
  type TierReportState,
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

describe("decideTierReport — 실제로 보낼지 최종 결정(D1 재검수 피드백: 반복 보고 버그)", () => {
  const crewId = "crew-1";
  const month = "2026-12";
  const next = { tier_name: "골드 2", tier_until: "2027-01-01" };
  const prevSame: TierReportState = { crew_id: crewId, tier_name: "골드 2", tier_until: "2027-01-01", reportedMonth: month };
  const base = {
    prev: undefined as TierReportState | undefined,
    lastFailed: undefined as TierReportAttempt | undefined,
    next,
    crewId,
    currentMonth: month,
    serverTierName: undefined as string | null | undefined,
    storageReadFailed: false,
  };

  it("성공 뒤 서버 값이 옛 값(모름)이면 다시 안 보냄 — 바로 이 버그가 났던 경우", () => {
    // prev가 이미 next와 일치(막 성공) + serverTierName은 "모름"(undefined, 아직 안
    // 믿을 수 있는 crew_get 응답을 못 받음) → 다시 보내면 안 됨.
    expect(decideTierReport({ ...base, prev: prevSame, serverTierName: undefined })).toBe(false);
  });
  it("성공 뒤 신선한 crew_get으로 서버 값이 확인되면(같음) 안 보냄", () => {
    expect(decideTierReport({ ...base, prev: prevSame, serverTierName: "골드 2" })).toBe(false);
  });
  it("prev는 같아 보여도 신선한 서버 값이 다르면(기기가 바뀌는 등) 다시 보냄", () => {
    expect(decideTierReport({ ...base, prev: prevSame, serverTierName: "실버 1" })).toBe(true);
  });
  it("실패 뒤 같은 값이면 다시 안 보냄(서버가 계속 아파도 계속 두드리지 않음)", () => {
    const lastFailed: TierReportAttempt = { crew_id: crewId, tier_name: next.tier_name, tier_until: next.tier_until, reportedMonth: month };
    expect(decideTierReport({ ...base, lastFailed })).toBe(false);
  });
  it("실패 뒤 다른 값이면(기록이 바뀜) 다시 보냄", () => {
    const lastFailed: TierReportAttempt = { crew_id: crewId, tier_name: "실버 1", tier_until: "2027-01-01", reportedMonth: month };
    expect(decideTierReport({ ...base, lastFailed })).toBe(true);
  });
  it("재연결(lastFailed가 비워짐)이면 같은 값이어도 다시 보냄", () => {
    expect(decideTierReport({ ...base, lastFailed: undefined })).toBe(true);
  });
  it("재가입(crew_get이 null이었다가 다시 생겨 prev가 비워짐)이면 같은 크루·같은 값이어도 다시 보냄", () => {
    expect(decideTierReport({ ...base, prev: undefined, lastFailed: undefined })).toBe(true);
  });
  it("새 기기의 빈 기록(prev 없음, tier_name=null)은 비우는 보고를 보내지 않음", () => {
    expect(decideTierReport({ ...base, prev: undefined, next: { tier_name: null, tier_until: null } })).toBe(false);
  });
  it("이 기기에서 보고한 적 있고(prev 있음) 서버에 이미 티어가 없으면(신선) 비우는 보고를 또 보내지 않음", () => {
    const prevHadTier: TierReportState = { crew_id: crewId, tier_name: "골드 2", tier_until: "2027-01-01", reportedMonth: month };
    expect(decideTierReport({ ...base, prev: prevHadTier, next: { tier_name: null, tier_until: null }, serverTierName: null })).toBe(false);
  });
  it("이 기기에서 보고한 적 있고 서버 값을 모르면(undefined), 비워서라도 보냄", () => {
    const prevHadTier: TierReportState = { crew_id: crewId, tier_name: "골드 2", tier_until: "2027-01-01", reportedMonth: month };
    expect(decideTierReport({ ...base, prev: prevHadTier, next: { tier_name: null, tier_until: null }, serverTierName: undefined })).toBe(true);
  });
  it("저장소를 못 읽었으면(storageReadFailed) 뭐든 안 보냄", () => {
    expect(decideTierReport({ ...base, storageReadFailed: true })).toBe(false);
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

describe("linkEmailToAnonymous(D3, 재검수) — PUT /auth/v1/user", () => {
  const A = { token: "tok", refresh: "r", exp: Date.now() + 999999, uid: "u1" };
  const realLocation = (globalThis as any).location;
  beforeEach(() => {
    (globalThis as any).location = { origin: "https://trackkor.vercel.app", pathname: "/", search: "" };
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    (globalThis as any).location = realLocation;
  });
  function okRes() {
    return { ok: true, status: 200, json: () => Promise.resolve({}) };
  }
  function errRes(status: number, body: any = {}) {
    return { ok: false, status, json: () => Promise.resolve(body) };
  }
  it("성공하면 ok(세션은 그대로 — 링크를 눌러야 바뀜), redirect_to를 넣음", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(okRes()));
    const r = await linkEmailToAnonymous(A, "a@b.com");
    expect(r).toEqual({ ok: true, A });
    const [url, opts] = (fetch as any).mock.calls[0];
    expect(url).toMatch(/\/auth\/v1\/user\?redirect_to=https%3A%2F%2Ftrackkor\.vercel\.app%2F$/);
    expect(opts.method).toBe("PUT");
    expect(opts.headers.Authorization).toBe("Bearer tok");
    expect(JSON.parse(opts.body)).toEqual({ email: "a@b.com" });
  });
  it("422 + error_code:email_exists는 email_exists", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(errRes(422, { error_code: "email_exists" })));
    expect(await linkEmailToAnonymous(A, "a@b.com")).toEqual({ ok: false, reason: "email_exists" });
  });
  it("422 + code:email_exists(error_code 없음)도 email_exists", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(errRes(422, { code: "email_exists" })));
    expect(await linkEmailToAnonymous(A, "a@b.com")).toEqual({ ok: false, reason: "email_exists" });
  });
  it("422 + validation_failed은 invalid_email(이미 쓰는 메일이 아님 — 재검수 3번)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(errRes(422, { error_code: "validation_failed" })));
    expect(await linkEmailToAnonymous(A, "a@b.com")).toEqual({ ok: false, reason: "invalid_email" });
  });
  it("400 + email_address_invalid도 invalid_email", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(errRes(400, { error_code: "email_address_invalid" })));
    expect(await linkEmailToAnonymous(A, "a@b.com")).toEqual({ ok: false, reason: "invalid_email" });
  });
  it("422인데 알 수 없는 코드면 server(이미 쓰는 메일로 섣불리 판단하지 않음)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(errRes(422, { error_code: "something_else" })));
    expect(await linkEmailToAnonymous(A, "a@b.com")).toEqual({ ok: false, reason: "server" });
  });
  it("429는 rate_limited", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(errRes(429)));
    expect(await linkEmailToAnonymous(A, "a@b.com")).toEqual({ ok: false, reason: "rate_limited" });
  });
  it("5xx는 server", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(errRes(503)));
    expect(await linkEmailToAnonymous(A, "a@b.com")).toEqual({ ok: false, reason: "server" });
  });
  it("네트워크 끊김은 offline", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    expect(await linkEmailToAnonymous(A, "a@b.com")).toEqual({ ok: false, reason: "offline" });
  });
  it("세션이 없으면 네트워크를 타지 않고 auth_required", async () => {
    vi.stubGlobal("fetch", vi.fn());
    expect(await linkEmailToAnonymous({}, "a@b.com")).toEqual({ ok: false, reason: "auth_required" });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("emailLinkSentRecently(D3 재검수 2번)", () => {
  it("보낸 적 없으면 false", () => {
    expect(emailLinkSentRecently(null, "u1", Date.now())).toBe(false);
  });
  it("같은 uid, 24시간 안이면 true", () => {
    const now = Date.now();
    expect(emailLinkSentRecently({ uid: "u1", sentAt: now - 1000 }, "u1", now)).toBe(true);
  });
  it("24시간이 지나면 false", () => {
    const now = Date.now();
    expect(emailLinkSentRecently({ uid: "u1", sentAt: now - 24 * 3600 * 1000 - 1 }, "u1", now)).toBe(false);
  });
  it("다른 uid면 false", () => {
    const now = Date.now();
    expect(emailLinkSentRecently({ uid: "u2", sentAt: now }, "u1", now)).toBe(false);
  });
});

describe("checkEmailLinkConfirmed(D3 재검수 2번, 재재검수 1·2번) — GET으로 먼저 확인, 바뀌었을 때만 갱신", () => {
  // 매 테스트 refresh 토큰을 다르게 둡니다 — ensureToken/forceRefreshToken의 모듈 전역
  // consumedRefresh 캐시가 테스트 파일 전체에서 공유되므로, 강제 갱신을 부르는 테스트가
  // 같은 refresh 문자열을 재사용하면 다음 테스트가 이전 결과를 캐시로 받아버립니다.
  afterEach(() => vi.unstubAllGlobals());
  it("아직 익명이면 갱신 없이 confirmed:false", async () => {
    const A = { token: fakeJwt({ sub: "u1", is_anonymous: true }), refresh: "r-a", exp: Date.now() + 999999, uid: "u1" };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: () => Promise.resolve({ is_anonymous: true }) }));
    const r = await checkEmailLinkConfirmed(A);
    expect(r).toEqual({ ok: true, A, confirmed: false });
    expect(fetch).toHaveBeenCalledTimes(1); // ensureToken은 만료 전이라 네트워크를 안 타고, GET만 — 갱신(토큰 소모) 없음
  });
  it("is_anonymous가 false면 한 번 갱신해서 confirmed:true", async () => {
    const A = { token: fakeJwt({ sub: "u1", is_anonymous: true }), refresh: "r-b", exp: Date.now() + 999999, uid: "u1" };
    const newToken = fakeJwt({ sub: "u1", is_anonymous: false });
    vi.stubGlobal(
      "fetch",
      vi.fn()
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ is_anonymous: false }) })
        .mockResolvedValueOnce({ ok: true, status: 200, json: () => Promise.resolve({ access_token: newToken, refresh_token: "r-b-2", expires_in: 3600 }) }),
    );
    const r = await checkEmailLinkConfirmed(A);
    expect(r.ok && r.confirmed).toBe(true);
    if (r.ok) expect(r.A.token).toBe(newToken);
    expect(fetch).toHaveBeenCalledTimes(2); // GET + 갱신 한 번
  });
  it("GET이 네트워크 오류로 실패하면(401이 아님) 갱신하지 않고 confirmed:false(재재검수 2번)", async () => {
    const A = { token: fakeJwt({ sub: "u1", is_anonymous: true }), refresh: "r-c", exp: Date.now() + 999999, uid: "u1" };
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    expect(await checkEmailLinkConfirmed(A)).toEqual({ ok: true, A, confirmed: false });
    expect(fetch).toHaveBeenCalledTimes(1); // GET 1번뿐 — 서버가 아플 때마다 갱신 토큰을 쓰면 안 됨
  });
  it("GET이 500이어도(401이 아님) 갱신하지 않고 confirmed:false(재재검수 2번)", async () => {
    const A = { token: fakeJwt({ sub: "u1", is_anonymous: true }), refresh: "r-c2", exp: Date.now() + 999999, uid: "u1" };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 500 }));
    expect(await checkEmailLinkConfirmed(A)).toEqual({ ok: true, A, confirmed: false });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it("GET이 401이면 그때만 한 번 더 강제 갱신해 보고, 그마저 실패하면 ok:false(재재검수 1번)", async () => {
    const A = { token: fakeJwt({ sub: "u1", is_anonymous: true }), refresh: "r-c3", exp: Date.now() + 999999, uid: "u1" };
    vi.stubGlobal(
      "fetch",
      vi.fn()
        .mockResolvedValueOnce({ ok: false, status: 401 })
        .mockRejectedValueOnce(new TypeError("Failed to fetch")),
    );
    expect(await checkEmailLinkConfirmed(A)).toEqual({ ok: false });
    expect(fetch).toHaveBeenCalledTimes(2); // GET(401) 1번 + 그걸 보고 시도한 강제 갱신 1번
  });
  it("GET이 401이고 강제 갱신 결과가 이미 익명이 아니면 confirmed:true(재재검수 1번)", async () => {
    const A = { token: fakeJwt({ sub: "u1", is_anonymous: true }), refresh: "r-c4", exp: Date.now() + 999999, uid: "u1" };
    const newToken = fakeJwt({ sub: "u1", is_anonymous: false });
    vi.stubGlobal(
      "fetch",
      vi.fn()
        .mockResolvedValueOnce({ ok: false, status: 401 })
        .mockResolvedValueOnce({ ok: true, status: 200, json: () => Promise.resolve({ access_token: newToken, refresh_token: "r-c4-2", expires_in: 3600 }) }),
    );
    const r = await checkEmailLinkConfirmed(A);
    expect(r).toEqual({ ok: true, A: expect.objectContaining({ token: newToken }), confirmed: true });
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("액세스 토큰이 만료됐으면 GET 전에 먼저 갱신하고, 그 결과가 이미 익명이 아니면 GET 없이 confirmed:true(재재검수 1번)", async () => {
    const A = { token: "tok", refresh: "r-d", exp: Date.now() - 1000, uid: "u1" };
    const newToken = fakeJwt({ sub: "u1", is_anonymous: false });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce({
        ok: true, status: 200,
        json: () => Promise.resolve({ access_token: newToken, refresh_token: "r-d-2", expires_in: 3600 }),
      }),
    );
    const r = await checkEmailLinkConfirmed(A);
    expect(r).toEqual({ ok: true, A: expect.objectContaining({ token: newToken }), confirmed: true });
    expect(fetch).toHaveBeenCalledTimes(1); // ensureToken의 갱신 1번뿐 — GET은 안 부름
  });
  it("액세스 토큰이 만료됐고 갱신 결과도 아직 익명이면, 그 새 토큰으로 GET까지 이어감(재재검수 1번)", async () => {
    const A = { token: "tok", refresh: "r-e", exp: Date.now() - 1000, uid: "u1" };
    const refreshedToken = fakeJwt({ sub: "u1", is_anonymous: true });
    vi.stubGlobal(
      "fetch",
      vi.fn()
        .mockResolvedValueOnce({
          ok: true, status: 200,
          json: () => Promise.resolve({ access_token: refreshedToken, refresh_token: "r-e-2", expires_in: 3600 }),
        })
        .mockResolvedValueOnce({ ok: true, json: () => Promise.resolve({ is_anonymous: true }) }),
    );
    const r = await checkEmailLinkConfirmed(A);
    expect(r).toEqual({ ok: true, A: expect.objectContaining({ token: refreshedToken }), confirmed: false });
    expect(fetch).toHaveBeenCalledTimes(2); // ensureToken의 갱신 1번 + 그 새 토큰으로 GET 1번
    const [, getOpts] = (fetch as any).mock.calls[1];
    expect(getOpts.headers.Authorization).toBe(`Bearer ${refreshedToken}`); // 갱신된(새) 토큰으로 물음
  });
});

describe("shouldCleanupOldAnonCrew(D3) — 재로그인 뒤 옛 익명 세션으로 crew_leave를 부를지", () => {
  it("uid가 바뀌었고 더는 익명이 아니면 true", () => {
    expect(shouldCleanupOldAnonCrew("anon-1", "mail-2", false)).toBe(true);
  });
  it("아직 같은 uid면(링크를 안 눌렀으면) false", () => {
    expect(shouldCleanupOldAnonCrew("anon-1", "anon-1", true)).toBe(false);
  });
  it("uid가 바뀌었어도 지금 세션이 또 익명이면(드문 경우) false", () => {
    expect(shouldCleanupOldAnonCrew("anon-1", "anon-2", true)).toBe(false);
  });
  it("쌓아 둔 옛 세션이 없으면 false", () => {
    expect(shouldCleanupOldAnonCrew(undefined, "mail-2", false)).toBe(false);
  });
  it("지금 세션 uid를 모르면(로그인 전) false", () => {
    expect(shouldCleanupOldAnonCrew("anon-1", undefined, false)).toBe(false);
  });
});

describe("shouldClearSelfConfirmedPendingLeave(D3 재검수 6번) — 자기 자신이 메일을 연결해 끝낸 경우", () => {
  it("쌓아 둔 옛 uid가 지금의(더는 익명이 아닌) uid와 같으면 true", () => {
    expect(shouldClearSelfConfirmedPendingLeave("u1", "u1", false)).toBe(true);
  });
  it("아직 익명이면(자기 자신이라도 아직 확정 아님) false", () => {
    expect(shouldClearSelfConfirmedPendingLeave("u1", "u1", true)).toBe(false);
  });
  it("uid가 다르면(진짜 재로그인) false — shouldCleanupOldAnonCrew가 맡음", () => {
    expect(shouldClearSelfConfirmedPendingLeave("u1", "u2", false)).toBe(false);
  });
  it("쌓아 둔 게 없으면 false", () => {
    expect(shouldClearSelfConfirmedPendingLeave(undefined, "u1", false)).toBe(false);
  });
});

describe("pendingAnonCleanupOutcome(D3 재검수 5번) — 옛 크루 나가기 정리를 재시도할지 지울지", () => {
  it("offline/rate_limited/server는 retry", () => {
    expect(pendingAnonCleanupOutcome("offline")).toBe("retry");
    expect(pendingAnonCleanupOutcome("rate_limited")).toBe("retry");
    expect(pendingAnonCleanupOutcome("server")).toBe("retry");
  });
  it("success/not_a_member/crew_not_found/auth_required는 clear", () => {
    expect(pendingAnonCleanupOutcome("success")).toBe("clear");
    expect(pendingAnonCleanupOutcome("not_a_member")).toBe("clear");
    expect(pendingAnonCleanupOutcome("crew_not_found")).toBe("clear");
    expect(pendingAnonCleanupOutcome("auth_required")).toBe("clear");
  });
});

describe("isPendingAnonLeaveExpired(D3 재검수 5번) — 7일 재시도 한도", () => {
  it("7일 전이면 false", () => {
    const now = Date.now();
    expect(isPendingAnonLeaveExpired(now - 6 * 24 * 3600 * 1000, now)).toBe(false);
  });
  it("7일이 지나면 true", () => {
    const now = Date.now();
    expect(isPendingAnonLeaveExpired(now - 7 * 24 * 3600 * 1000 - 1, now)).toBe(true);
  });
});

describe("emailLinkBoxVisible(D3) — 크루 화면의 '메일을 연결해 두세요' 상자", () => {
  it("익명이 아니면(메일 연결됨) 항상 숨김", () => {
    expect(emailLinkBoxVisible(false, undefined, "2027-01-01")).toBe(false);
  });
  it("익명이고 숨긴 적 없으면 보임", () => {
    expect(emailLinkBoxVisible(true, undefined, "2027-01-01")).toBe(true);
  });
  it("'나중에' 기간(14일)이 아직 안 지났으면 숨김", () => {
    expect(emailLinkBoxVisible(true, "2027-01-15", "2027-01-01")).toBe(false);
  });
  it("'나중에' 기간이 지났으면 다시 보임", () => {
    expect(emailLinkBoxVisible(true, "2027-01-01", "2027-01-15")).toBe(true);
  });
  it("기간이 정확히 끝나는 날은 다시 보임(경계값)", () => {
    expect(emailLinkBoxVisible(true, "2027-01-15", "2027-01-15")).toBe(true);
  });
});

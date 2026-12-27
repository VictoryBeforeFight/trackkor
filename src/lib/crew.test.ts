import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CREW_FEATURE_KEY,
  crewErrorCode,
  crewGet,
  crewPreview,
  getCrewDemoScenario,
  isCrewFeatureOn,
  shouldReportTier,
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
  afterEach(() => {
    (globalThis as any).location = realLocation;
  });
  it("location이 없으면 null", () => {
    delete (globalThis as any).location;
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
  const sameMonthPrev = { tier_name: "골드 2", tier_until: "2027-01-01", reportedMonth: "2026-12" };
  it("이전 보고 상태가 없으면 true(크루에 막 들어간 경우)", () => {
    expect(shouldReportTier(undefined, { tier_name: "골드 2", tier_until: "2027-01-01" }, "2026-12")).toBe(true);
  });
  it("값이 같고 달도 같으면 false", () => {
    expect(
      shouldReportTier(sameMonthPrev, { tier_name: "골드 2", tier_until: "2027-01-01" }, "2026-12"),
    ).toBe(false);
  });
  it("티어 이름이 바뀌면 true", () => {
    expect(
      shouldReportTier(sameMonthPrev, { tier_name: "골드 1", tier_until: "2027-01-01" }, "2026-12"),
    ).toBe(true);
  });
  it("tier_until만 바뀌어도 true(기록이 갱신된 경우)", () => {
    expect(
      shouldReportTier(sameMonthPrev, { tier_name: "골드 2", tier_until: "2027-01-02" }, "2026-12"),
    ).toBe(true);
  });
  it("값이 같아도 보고한 달이 바뀌면 true", () => {
    expect(
      shouldReportTier(sameMonthPrev, { tier_name: "골드 2", tier_until: "2027-01-01" }, "2027-01"),
    ).toBe(true);
  });
  it("티어가 없어졌을 때(null,null)도 비교해서 판단", () => {
    const prevNull = { tier_name: null, tier_until: null, reportedMonth: "2026-12" };
    expect(shouldReportTier(prevNull, { tier_name: null, tier_until: null }, "2026-12")).toBe(false);
    expect(shouldReportTier(sameMonthPrev, { tier_name: null, tier_until: null }, "2026-12")).toBe(true);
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
});

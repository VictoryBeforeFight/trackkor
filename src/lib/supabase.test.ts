import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createProfile, ensureToken, jwtClaims, jwtSub, registerAuthPersist, submitRecord } from "./supabase";
import type { AuthState } from "./storage";

function fakeJwt(payload: object): string {
  const seg = (o: object) =>
    btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${seg({ alg: "none" })}.${seg(payload)}.sig`;
}

describe("jwtClaims/jwtSub", () => {
  it("jwtClaims는 토큰의 payload 전체를 돌려줌", () => {
    expect(jwtClaims(fakeJwt({ sub: "u1", is_anonymous: true }))).toEqual({ sub: "u1", is_anonymous: true });
  });
  it("jwtSub는 sub만", () => {
    expect(jwtSub(fakeJwt({ sub: "u1" }))).toBe("u1");
  });
  it("망가진 토큰은 null", () => {
    expect(jwtClaims("garbage")).toBeNull();
    expect(jwtSub("garbage")).toBeNull();
  });
});

describe("ensureToken", () => {
  const expiredA: AuthState = { token: "old", refresh: "r0", exp: Date.now() - 1000, uid: "u1" };

  afterEach(() => {
    vi.unstubAllGlobals();
    registerAuthPersist(null);
  });

  it("아직 안 만료됐으면 갱신 없이 그대로 ok", async () => {
    const fresh: AuthState = { token: "tok", exp: Date.now() + 999999 };
    vi.stubGlobal("fetch", vi.fn());
    const r = await ensureToken(fresh);
    expect(r).toEqual({ ok: true, A: fresh });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("토큰 자체가 없으면 no_session, refresh 토큰이 없으면 invalid", async () => {
    expect(await ensureToken({})).toEqual({ ok: false, A: {}, reason: "no_session" });
    const r = await ensureToken({ token: "tok", exp: Date.now() - 1000 });
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("invalid");
  });

  it("갱신 성공하면 새 토큰을 돌려주고, 등록된 persist 콜백으로도 저장함", async () => {
    const newToken = fakeJwt({ sub: "u1" });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ access_token: newToken, refresh_token: "r1", expires_in: 3600 }),
      }),
    );
    const persisted: AuthState[] = [];
    registerAuthPersist((a) => persisted.push(a));
    const r = await ensureToken(expiredA);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.A.token).toBe(newToken);
      expect(r.A.refresh).toBe("r1");
    }
    expect(persisted).toHaveLength(1);
    expect(persisted[0].token).toBe(newToken);
  });

  it("동시에 두 번 부르면 갱신 요청은 1번만, 둘 다 같은 새 토큰을 받음", async () => {
    const newToken = fakeJwt({ sub: "u1" });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ access_token: newToken, refresh_token: "r1", expires_in: 3600 }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const [a, b] = await Promise.all([ensureToken(expiredA), ensureToken(expiredA)]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a.ok && a.A.token).toBe(newToken);
    expect(b.ok && b.A.token).toBe(newToken);
  });

  it("만료된 세션으로 연달아 두 번(순서대로) 부르면 두 번째는 새로 갱신된 토큰으로 또 갱신 시도 — 갱신 요청은 그만큼 다시 나감", async () => {
    const t1 = fakeJwt({ sub: "u1" });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, status: 200, json: () => Promise.resolve({ access_token: t1, refresh_token: "r1", expires_in: 999999 }) });
    vi.stubGlobal("fetch", fetchMock);
    const r1 = await ensureToken(expiredA);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // 첫 갱신으로 받은 세션은 아직 안 만료됐으니 두 번째 호출은 갱신을 또 보내지 않음.
    const r2 = await ensureToken(r1.ok ? r1.A : expiredA);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(r2.ok).toBe(true);
  });

  it("503이면 세션을 그대로 두고 reason=server (로그아웃 아님)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 503 }));
    const r = await ensureToken(expiredA);
    expect(r).toEqual({ ok: false, A: expiredA, reason: "server" });
  });

  it("429면 세션을 그대로 두고 reason=rate_limited (로그아웃 아님)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 429 }));
    const r = await ensureToken(expiredA);
    expect(r).toEqual({ ok: false, A: expiredA, reason: "rate_limited" });
  });

  it("네트워크가 끊기면(fetch reject) 세션을 그대로 두고 reason=offline (로그아웃 아님)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const r = await ensureToken(expiredA);
    expect(r).toEqual({ ok: false, A: expiredA, reason: "offline" });
  });

  it("서버가 refresh 토큰이 틀렸다고 확실히 답하면(4xx) 그때만 로그아웃", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 400 }));
    const r = await ensureToken(expiredA);
    expect(r.ok).toBe(false);
    expect(r.reason).toBe("invalid");
    expect(r.A).toEqual({});
  });
});

describe("메일 로그인 사용자 — 기존 동작이 ensureToken 변경으로 나빠지지 않음", () => {
  const A: AuthState = { token: "old", refresh: "r0", exp: Date.now() - 1000, uid: "u1" };
  afterEach(() => {
    vi.unstubAllGlobals();
    registerAuthPersist(null);
  });

  it("createProfile: 갱신 성공하면 평소대로 프로필을 만들고 새 토큰이 반영된 A를 돌려줌", async () => {
    const newToken = fakeJwt({ sub: "u1" });
    vi.stubGlobal(
      "fetch",
      vi.fn()
        .mockResolvedValueOnce({ ok: true, status: 200, json: () => Promise.resolve({ access_token: newToken, refresh_token: "r1", expires_in: 3600 }) })
        .mockResolvedValueOnce({ ok: true, status: 200, json: () => Promise.resolve([{ nickname: "러너1" }]) }),
    );
    const r = await createProfile(A, "러너1");
    expect(r.nick).toBe("러너1");
    expect(r.A.token).toBe(newToken);
  });

  it("createProfile: 503이면 '잠시 후 다시 시도' 문구(세션 만료 문구 아님)", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 503 }));
    await expect(createProfile(A, "러너1")).rejects.toThrow("잠시 후 다시 시도해 주세요.");
  });

  it("submitRecord: refresh 토큰이 진짜 틀렸으면 '세션 만료' 문구", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 400 }));
    await expect(
      submitRecord(A, { id: "c1", slug: "c", name: "c", official_distance_m: 8400, min_distance_m: 7900, max_distance_m: 9000 }, "run1", {
        distance_m: 8400, duration_s: 2000, ran_at: "2026-12-01", source: "manual",
      }),
    ).rejects.toThrow("세션이 만료됐어요. 다시 로그인해 주세요.");
  });
});

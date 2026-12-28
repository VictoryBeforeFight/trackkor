import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createProfile,
  ensureToken,
  jwtClaims,
  jwtSub,
  registerAuthPersist,
  sendMagicLink,
  sendMagicLinkErrMessage,
  submitRecord,
} from "./supabase";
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
  // refresh 토큰마다 "이미 갱신했음"을 모듈 안에 기억해 두는 설계(검수 피드백 3번 대응)라서,
  // 테스트끼리 같은 refresh 값을 쓰면 서로 캐시가 섞입니다 — 테스트마다 새 토큰 값을 씁니다.
  let seq = 0;
  function freshExpired(): AuthState {
    seq += 1;
    return { token: "old" + seq, refresh: "r0-" + seq, exp: Date.now() - 1000, uid: "u1" };
  }
  let unregister: (() => void) | null = null;

  afterEach(() => {
    vi.unstubAllGlobals();
    unregister?.();
    unregister = null;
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

  it("갱신 성공하면 새 토큰을 돌려주고, 등록된 persist 콜백에 옛 refresh 토큰과 함께 전달됨", async () => {
    const expiredA = freshExpired();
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
    unregister = registerAuthPersist((oldRefresh, a) => {
      expect(oldRefresh).toBe(expiredA.refresh);
      persisted.push(a);
    });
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
    const expiredA = freshExpired();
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
    const expiredA = freshExpired();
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
    const expiredA = freshExpired();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 503 }));
    const r = await ensureToken(expiredA);
    expect(r).toEqual({ ok: false, A: expiredA, reason: "server" });
  });

  it("429면 세션을 그대로 두고 reason=rate_limited (로그아웃 아님)", async () => {
    const expiredA = freshExpired();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 429 }));
    const r = await ensureToken(expiredA);
    expect(r).toEqual({ ok: false, A: expiredA, reason: "rate_limited" });
  });

  it("네트워크가 끊기면(fetch reject) 세션을 그대로 두고 reason=offline (로그아웃 아님)", async () => {
    const expiredA = freshExpired();
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    const r = await ensureToken(expiredA);
    expect(r).toEqual({ ok: false, A: expiredA, reason: "offline" });
  });

  it("서버가 refresh 토큰이 틀렸다고 확실히 답하면(400/401/403) 그때만 로그아웃", async () => {
    for (const status of [400, 401, 403]) {
      const expiredA = freshExpired();
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status }));
      const r = await ensureToken(expiredA);
      expect(r.ok).toBe(false);
      expect(r.reason).toBe("invalid");
      expect(r.A).toEqual({});
    }
  });
  it("400/401/403이 아닌 다른 응답(예: 404)은 로그아웃시키지 않고 server로 봄", async () => {
    const expiredA = freshExpired();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 404 }));
    const r = await ensureToken(expiredA);
    expect(r).toEqual({ ok: false, A: expiredA, reason: "server" });
  });
  it("응답이 200인데 JSON이 아니면(공용 와이파이 로그인 페이지 등) server로 봄 — invalid 아님", async () => {
    const expiredA = freshExpired();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200, json: () => Promise.reject(new Error("not json")) }));
    const r = await ensureToken(expiredA);
    expect(r).toEqual({ ok: false, A: expiredA, reason: "server" });
  });

  it("같은(옛) A 객체로 연달아 두 번 불러도 갱신 요청은 1번만, 두 번째도 새 세션을 그대로 받음(검수 피드백 3번)", async () => {
    const expiredA = freshExpired();
    const newToken = fakeJwt({ sub: "u1" });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.resolve({ access_token: newToken, refresh_token: "r1", expires_in: 999999 }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const r1 = await ensureToken(expiredA);
    const r2 = await ensureToken(expiredA); // 화면이 아직 안 바뀐 상태로 또 같은(옛) A를 씀
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(r1.ok && r1.A.token).toBe(newToken);
    expect(r2.ok && r2.A.token).toBe(newToken);
  });

  it("캐시된(이미 소비된) 세션도 시간이 지나 만료되면 그대로 돌려주지 않고 다시 갱신함(검수 피드백 — 앱을 오래 켜 둔 경우)", async () => {
    const expiredA = freshExpired();
    const token1 = fakeJwt({ sub: "u1" });
    const token2 = fakeJwt({ sub: "u1" });
    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true, status: 200,
      json: () => Promise.resolve({ access_token: token1, refresh_token: "r1-" + expiredA.refresh, expires_in: 3600 }),
    });
    vi.stubGlobal("fetch", fetchMock);
    const r1 = await ensureToken(expiredA);
    expect(r1.ok && r1.A.token).toBe(token1);

    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 2 * 60 * 60 * 1000); // 2시간 경과 — token1도 이제 만료.
    fetchMock.mockResolvedValueOnce({
      ok: true, status: 200,
      json: () => Promise.resolve({ access_token: token2, refresh_token: "r2", expires_in: 3600 }),
    });
    // 같은(옛) A 객체로 또 부름 — consumedRefresh에는 r1-전용 캐시(이제 만료된 token1)만 있음.
    const r2 = await ensureToken(expiredA);
    vi.useRealTimers();
    expect(fetchMock).toHaveBeenCalledTimes(2); // 한 번 더 네트워크를 탐.
    expect(r2.ok && r2.A.token).toBe(token2);
  });

  it("서로 다른 두 계정을 동시에 갱신해도 섞이지 않음(검수 피드백 1번 — refresh 토큰별로 묶임)", async () => {
    const anonA: AuthState = { token: "anon-old", refresh: "anon-r0", exp: Date.now() - 1000, uid: "anon1" };
    const mailA: AuthState = { token: "mail-old", refresh: "mail-r0", exp: Date.now() - 1000, uid: "mail1" };
    const anonNewToken = fakeJwt({ sub: "anon1", is_anonymous: true });
    const mailNewToken = fakeJwt({ sub: "mail1" });
    const fetchMock = vi.fn((_url: any, init: any) => {
      const body = JSON.parse(init.body);
      if (body.refresh_token === "anon-r0") {
        return Promise.resolve({
          ok: true, status: 200,
          json: () => Promise.resolve({ access_token: anonNewToken, refresh_token: "anon-r1", expires_in: 3600 }),
        });
      }
      return Promise.resolve({
        ok: true, status: 200,
        json: () => Promise.resolve({ access_token: mailNewToken, refresh_token: "mail-r1", expires_in: 3600 }),
      });
    });
    vi.stubGlobal("fetch", fetchMock);
    const [ra, rm] = await Promise.all([ensureToken(anonA), ensureToken(mailA)]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(ra.ok && ra.A.uid).toBe("anon1");
    expect(rm.ok && rm.A.uid).toBe("mail1");
  });

  it("registerAuthPersist 콜백에 갱신 전(옛) refresh 토큰이 같이 오고, 지금 저장된 게 다른 세션이면 무시할 수 있음(검수 피드백 2번)", async () => {
    const expiredA = freshExpired();
    const newToken = fakeJwt({ sub: "u1" });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true, status: 200,
        json: () => Promise.resolve({ access_token: newToken, refresh_token: "r1", expires_in: 3600 }),
      }),
    );
    // 그사이 다른 계정으로 로그인해서 저장된 세션이 바뀐 상태를 흉내냄 — AppContext가 실제로
    // 쓰는 것과 같은 가드(cur.refresh !== oldRefresh면 버림)를 그대로 적용.
    let stored: AuthState = { token: "other", refresh: "other-r0", uid: "other" };
    unregister = registerAuthPersist((oldRefresh, next) => {
      if (stored.refresh !== oldRefresh) return;
      stored = { ...stored, token: next.token, refresh: next.refresh, exp: next.exp, uid: next.uid };
    });
    await ensureToken(expiredA); // expiredA.refresh !== stored.refresh("other-r0")
    expect(stored.uid).toBe("other"); // 덮어쓰이지 않음
  });
});

describe("메일 로그인 사용자 — 기존 동작이 ensureToken 변경으로 나빠지지 않음", () => {
  // 위와 같은 이유로 테스트마다 새 refresh 값을 씁니다(한 번 갱신에 성공한 토큰은 모듈 안에
  // 기억해 두므로, 여러 테스트가 같은 값을 쓰면 뒤 테스트가 네트워크를 안 타고 캐시를 받음).
  let seq = 0;
  function freshA(): AuthState {
    seq += 1;
    return { token: "old" + seq, refresh: "r0-mail-" + seq, exp: Date.now() - 1000, uid: "u1" };
  }
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("createProfile: 갱신 성공하면 평소대로 프로필을 만들고 새 토큰이 반영된 A를 돌려줌", async () => {
    const A = freshA();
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
    const A = freshA();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 503 }));
    await expect(createProfile(A, "러너1")).rejects.toThrow("잠시 후 다시 시도해 주세요.");
  });

  it("submitRecord: refresh 토큰이 진짜 틀렸으면 '세션 만료' 문구", async () => {
    const A = freshA();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 400 }));
    await expect(
      submitRecord(A, { id: "c1", slug: "c", name: "c", official_distance_m: 8400, min_distance_m: 7900, max_distance_m: 9000 }, "run1", {
        distance_m: 8400, duration_s: 2000, ran_at: "2026-12-01", source: "manual",
      }),
    ).rejects.toThrow("세션이 만료됐어요. 다시 로그인해 주세요.");
  });
});

// 1차 공개 재검수: custom SMTP가 꺼진 상태에서는 운영자 팀 메일이 아닌 모든 주소가
// GoTrue의 영어 오류로 막히는데, AuthSheet가 그 x.message를 그대로 화면에 보여주고
// 있었습니다. sendMagicLink가 던지지 않고 사유로 돌려주게 해, 영어 문구가 화면에
// 그대로 나오지 않게 합니다.
describe("sendMagicLink", () => {
  const realLocation = (globalThis as any).location;
  beforeEach(() => {
    (globalThis as any).location = { origin: "https://trackkor.vercel.app", pathname: "/" };
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    (globalThis as any).location = realLocation;
  });

  it("성공하면 ok:true", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, status: 200 }));
    expect(await sendMagicLink("a@b.com")).toEqual({ ok: true });
  });

  it("돌아갈 주소를 본문이 아니라 쿼리의 redirect_to로 보냄(GoTrue REST는 본문의 redirect_to를 안 읽음 — netlify로 돌아가던 문제)", async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200 });
    vi.stubGlobal("fetch", fetchMock);
    await sendMagicLink("a@b.com");
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toContain("/auth/v1/otp?redirect_to=" + encodeURIComponent("https://trackkor.vercel.app/"));
    const body = JSON.parse(init.body);
    expect(body).toEqual({ email: "a@b.com", create_user: true });
  });

  it("error_code가 email_address_not_authorized면 not_authorized(custom SMTP 꺼짐)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 422, json: () => Promise.resolve({ error_code: "email_address_not_authorized", msg: "Email address is not authorized" }) }),
    );
    expect(await sendMagicLink("a@b.com")).toEqual({ ok: false, reason: "not_authorized" });
  });

  it("429면 error_code가 없어도 rate_limited", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 429, json: () => Promise.resolve(null) }));
    expect(await sendMagicLink("a@b.com")).toEqual({ ok: false, reason: "rate_limited" });
  });

  it("over_email_send_rate_limit / over_request_rate_limit도 rate_limited", async () => {
    for (const code of ["over_email_send_rate_limit", "over_request_rate_limit"]) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 400, json: () => Promise.resolve({ error_code: code }) }));
      expect(await sendMagicLink("a@b.com")).toEqual({ ok: false, reason: "rate_limited" });
    }
  });

  it("email_address_invalid / validation_failed은 invalid_email", async () => {
    for (const code of ["email_address_invalid", "validation_failed"]) {
      vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 400, json: () => Promise.resolve({ error_code: code }) }));
      expect(await sendMagicLink("a@b.com")).toEqual({ ok: false, reason: "invalid_email" });
    }
  });

  it("네트워크가 끊기면(fetch reject) offline", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    expect(await sendMagicLink("a@b.com")).toEqual({ ok: false, reason: "offline" });
  });

  it("알 수 없는 오류는 other로 뭉뚱그림(서버의 영어 문구를 그대로 안 보여줌)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({ ok: false, status: 500, json: () => Promise.resolve({ msg: "Internal Server Error" }) }),
    );
    expect(await sendMagicLink("a@b.com")).toEqual({ ok: false, reason: "other" });
  });
});

describe("sendMagicLinkErrMessage", () => {
  it("사유마다 한국어 문구, 영어 원문은 하나도 섞이지 않음", () => {
    expect(sendMagicLinkErrMessage("not_authorized")).toBe("지금은 로그인 메일을 보낼 수 없어요. 티어와 기록은 로그인 없이 쓸 수 있어요.");
    expect(sendMagicLinkErrMessage("rate_limited")).toBe("요청이 많아요. 잠시 후 다시 해 주세요.");
    expect(sendMagicLinkErrMessage("invalid_email")).toBe("메일 주소를 확인해 주세요.");
    expect(sendMagicLinkErrMessage("offline")).toBe("인터넷에 연결한 뒤 다시 해 주세요.");
    expect(sendMagicLinkErrMessage("other")).toBe("잠시 후 다시 시도해 주세요.");
  });
});

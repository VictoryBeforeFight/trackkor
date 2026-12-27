import type { AuthState } from "./storage";
import { merge } from "./storage";

export const SB_URL = "https://rjotjnmdlhsiqrvkzgkr.supabase.co";
export const SB_KEY = "sb_publishable_PQuAXVxsgcRk7hK6dsY2iQ_QFTY3Kc2";
export const SB_ON = !!(SB_URL && SB_KEY);

export const DEFAULT_COURSE_SLUG = "yeouido-goguma";

export const SOURCES: [string, string][] = [
  ["nrc", "나이키 런 클럽"], ["strava", "스트라바"], ["garmin", "가민"],
  ["apple", "애플 워치"], ["samsung", "삼성 헬스"], ["runday", "런데이"],
  ["other", "다른 앱"], ["manual", "직접 측정"],
];

export interface Course {
  id: string;
  slug: string;
  name: string;
  official_distance_m: number;
  min_distance_m: number;
  max_distance_m: number;
  start_point?: string;
}
export interface BoardRow {
  id: string;
  nickname: string;
  normalized_s: number;
  distance_m: number;
  duration_s: number;
  ran_at: string;
}

export function sbUrl(p: string): string {
  return SB_URL.replace(/\/+$/, "") + p;
}
export function sbHead(A: AuthState, useToken?: boolean): Record<string, string> {
  const h: Record<string, string> = { apikey: SB_KEY, "Content-Type": "application/json" };
  if (useToken && A.token) h.Authorization = "Bearer " + A.token;
  return h;
}
export function sbErr(j: any): string {
  const m = (j && (j.message || j.error_description || j.msg)) || "";
  if (/records_local_run_uniq/.test(m)) return "이미 랭킹에 올린 기록이에요.";
  if (/profiles_nickname_key/.test(m)) return "이미 쓰고 있는 닉네임이에요.";
  if (/profiles_nickname_check/.test(m)) return "닉네임은 한글·영문·숫자 2~12자로 해주세요.";
  if (/row-level security/i.test(m)) return "권한이 없어요. 다시 로그인해 주세요.";
  return m || "잠시 후 다시 시도해 주세요.";
}
export function sbJson(res: Response): Promise<any> {
  if (res.ok) return res.status === 204 ? Promise.resolve(null) : res.json().catch(() => null);
  return res
    .json()
    .catch(() => null)
    .then((j) => {
      throw new Error(sbErr(j));
    });
}
export function sbGet(path: string, A: AuthState, useToken?: boolean): Promise<any> {
  return fetch(sbUrl(path), { headers: sbHead(A, useToken) }).then(sbJson);
}

export function jwtClaims(t: string): any | null {
  try {
    let b = t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    while (b.length % 4) b += "=";
    return JSON.parse(atob(b));
  } catch {
    return null;
  }
}
export function jwtSub(t: string): string | null {
  return jwtClaims(t)?.sub ?? null;
}
export function setSession(A: AuthState, j: any): AuthState {
  const next: AuthState = { ...A };
  next.token = j.access_token;
  if (j.refresh_token) next.refresh = j.refresh_token;
  next.exp = Date.now() + (j.expires_in || 3600) * 1000;
  next.uid = (j.user && j.user.id) || jwtSub(j.access_token) || undefined;
  return next;
}
export function signOut(): AuthState {
  return {};
}

/** 갱신된 세션(새 access/refresh 토큰)이 나올 때마다 한 번 불립니다 — AppContext가 부팅 때
 * 등록해서, ensureToken이 백그라운드에서 갱신한 토큰도 화면 상태/저장소에 바로 반영되게 합니다.
 * 이게 없으면(갱신 호출부가 반환값을 따로 챙기지 않으면) Supabase의 refresh 토큰은 한 번만
 * 쓸 수 있어서, 새 토큰을 저장 안 한 채 다음 요청이 옛 토큰으로 다시 갱신을 시도하다 세션
 * 전체가 끝납니다(특히 되돌릴 계정이 없는 익명 로그인에서 치명적). */
let authPersist: ((a: AuthState) => void) | null = null;
export function registerAuthPersist(fn: ((a: AuthState) => void) | null): void {
  authPersist = fn;
}

export type EnsureTokenReason = "no_session" | "invalid" | "offline" | "rate_limited" | "server";
export interface EnsureTokenResult {
  ok: boolean;
  A: AuthState;
  reason?: EnsureTokenReason;
}
// 동시에 여러 곳(예: crewGet + submitRecord)에서 부르면 갱신은 한 번만 보내고 그 결과를
// 같이 씁니다 — refresh 토큰은 한 번만 쓸 수 있어서, 따로따로 보내면 뒤에 보낸 쪽이 실패해요.
let refreshing: Promise<EnsureTokenResult> | null = null;
async function refreshToken(A: AuthState): Promise<EnsureTokenResult> {
  let res: Response;
  try {
    res = await fetch(sbUrl("/auth/v1/token?grant_type=refresh_token"), {
      method: "POST",
      headers: { apikey: SB_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: A.refresh }),
    });
  } catch {
    // 네트워크 자체가 끊긴 경우 — 서버가 뭐라고 답했는지 모르니 세션은 그대로 두고
    // "인터넷 끊김"으로만 봅니다. 여기서 로그아웃시키면 안 됩니다.
    return { ok: false, A, reason: "offline" };
  }
  if (res.status === 429) return { ok: false, A, reason: "rate_limited" };
  if (res.status >= 500) return { ok: false, A, reason: "server" };
  // refresh 토큰 자체가 틀렸다고(invalid_grant 등, 보통 4xx) 서버가 확실히 답했을 때만 로그아웃.
  if (!res.ok) return { ok: false, A: signOut(), reason: "invalid" };
  const j = await res.json().catch(() => null);
  if (!j || !j.access_token) return { ok: false, A: signOut(), reason: "invalid" };
  const next = setSession(A, j);
  authPersist?.(next);
  return { ok: true, A: next };
}
export function ensureToken(A: AuthState): Promise<EnsureTokenResult> {
  if (!A.token) return Promise.resolve({ ok: false, A, reason: "no_session" });
  if (A.exp && Date.now() < A.exp - 60000) return Promise.resolve({ ok: true, A });
  if (!A.refresh) return Promise.resolve({ ok: false, A: signOut(), reason: "invalid" });
  if (refreshing) return refreshing;
  refreshing = refreshToken(A).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

/* --- 매직링크 해시 처리 ---
   매직링크는 #access_token=... 으로 돌아옵니다.
   해시 라우터가 모르는 경로로 보고 홈으로 떨어뜨리면 토큰이
   소비되지 않고 주소창에 남습니다. 라우팅 전에 가로챕니다. */
export function consumeHash(A: AuthState): { A: AuthState; shouldLoadMe: boolean } {
  const h = location.hash || "";
  if (h.indexOf("access_token=") < 0) {
    if (h.indexOf("error=") >= 0) {
      const eq = new URLSearchParams(h.replace(/^#/, ""));
      const msg = eq.get("error_description") || "로그인 링크가 만료됐어요.";
      history.replaceState(null, "", location.pathname + location.search + "#best");
      return { A: { ...A, flash: msg }, shouldLoadMe: false };
    }
    return { A, shouldLoadMe: false };
  }
  const q = new URLSearchParams(h.replace(/^#/, ""));
  const nextA = setSession(A, {
    access_token: q.get("access_token"),
    refresh_token: q.get("refresh_token"),
    expires_in: +(q.get("expires_in") || 3600) || 3600,
  });
  history.replaceState(null, "", location.pathname + location.search + "#best");
  return { A: nextA, shouldLoadMe: true };
}

export function loadMe(A: AuthState): Promise<AuthState> {
  if (!A.uid) return Promise.resolve(A);
  return sbGet("/rest/v1/profiles?select=nickname&id=eq." + A.uid, A, true)
    .then((rows) => ({ ...A, nick: (rows && rows[0] && rows[0].nickname) || null }))
    .catch(() => A);
}
export function loadCourses(): Promise<Course[]> {
  if (!SB_ON) return Promise.resolve([]);
  return sbGet("/rest/v1/courses?select=*&is_active=eq.true&order=name.asc", {})
    .then((rows) => rows || [])
    .catch(() => []);
}
export function loadCourse(slug: string): Promise<Course | null> {
  if (!SB_ON) return Promise.resolve(null);
  return sbGet("/rest/v1/courses?select=*&slug=eq." + slug, {})
    .then((rows) => (rows && rows[0]) || null)
    .catch(() => null);
}
export function loadBoard(courseSlug: string): Promise<BoardRow[]> {
  return sbGet(
    "/rest/v1/course_rankings?select=id,nickname,normalized_s,distance_m,duration_s,ran_at" +
      "&course_slug=eq." + courseSlug + "&order=normalized_s.asc&limit=200",
    {}
  ).then((rows) => rows || []);
}
function ensureTokenErr(reason: EnsureTokenReason | undefined): Error {
  return new Error(
    reason === "invalid" || reason === "no_session" ? "세션이 만료됐어요. 다시 로그인해 주세요." : "잠시 후 다시 시도해 주세요."
  );
}
export function createProfile(A: AuthState, nick: string): Promise<{ A: AuthState; nick: string }> {
  return ensureToken(A).then(({ ok, A: a2, reason }) => {
    if (!ok) throw ensureTokenErr(reason);
    return fetch(sbUrl("/rest/v1/profiles"), {
      method: "POST",
      headers: merge(sbHead(a2, true), { Prefer: "return=representation" }),
      body: JSON.stringify({ id: a2.uid, nickname: nick }),
    })
      .then(sbJson)
      .then((rows) => {
        const n = (rows && rows[0] && rows[0].nickname) || nick;
        return { A: { ...a2, nick: n }, nick: n };
      });
  });
}
export function sendMagicLink(email: string): Promise<any> {
  const back = location.origin + location.pathname;
  return fetch(sbUrl("/auth/v1/otp"), {
    method: "POST",
    headers: { apikey: SB_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      email,
      create_user: true,
      options: { email_redirect_to: back },
      email_redirect_to: back,
    }),
  }).then(sbJson);
}

export interface SubmitPayload {
  distance_m: number;
  duration_s: number;
  ran_at: string;
  source: string;
  was_edited?: boolean;
}
export function submitRecord(A: AuthState, course: Course, runId: string, f: SubmitPayload): Promise<any> {
  return ensureToken(A).then(({ ok, A: a2, reason }) => {
    if (!ok) throw ensureTokenErr(reason);
    return fetch(sbUrl("/rest/v1/records"), {
      method: "POST",
      headers: merge(sbHead(a2, true), { Prefer: "return=representation" }),
      body: JSON.stringify({
        user_id: a2.uid,
        course_id: course.id,
        distance_m: f.distance_m,
        duration_s: f.duration_s,
        course_distance_m: course.official_distance_m, // 서버 트리거가 다시 덮어씀
        ran_at: f.ran_at,
        source: f.source,
        local_run_id: runId,
        was_edited: f.was_edited || false,
      }),
    }).then(sbJson);
  });
}
export function cLo(CO: Course | null): number {
  return CO ? CO.min_distance_m : 7900;
}
export function cHi(CO: Course | null): number {
  return CO ? CO.max_distance_m : 9000;
}
export function eligible(run: { km: number }, CO: Course | null): boolean {
  if (!CO) return false;
  const m = Math.round(run.km * 1000);
  return m >= CO.min_distance_m && m <= CO.max_distance_m;
}
export function eligibleRuns(
  runs: { id: string; km: number }[],
  CO: Course | null,
  courseSlug: string,
  submitted: Record<string, Record<string, boolean>>
): { id: string; km: number }[] {
  return runs.filter((r) => {
    const m = Math.round(r.km * 1000);
    return m >= cLo(CO) && m <= cHi(CO) && !(submitted[r.id] && submitted[r.id][courseSlug]);
  });
}
export function normalized(distance_m: number, duration_s: number, officialDistanceM?: number): number {
  const od = officialDistanceM || 8400;
  return Math.round((duration_s * od) / distance_m);
}
export const TIERS: [string, string][] = [
  ["all", "전체"], ["adv", "고수 · 5'00\"/km 이하"], ["mid", "중급 · 5'00~6'00/km"], ["beg", "초보 · 6'00/km 이상"],
];
export function paceTier(normalized_s: number, officialKm: number): string {
  const ps = normalized_s / officialKm;
  if (ps < 300) return "adv";
  if (ps < 360) return "mid";
  return "beg";
}

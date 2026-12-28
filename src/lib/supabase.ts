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
/** GET /auth/v1/user — 지금 쥔 access token을 소비하지 않고(= 갱신 없이) 서버가 보는 지금의
 * is_anonymous를 그대로 받습니다(D3 재검수 2번). 로컬 JWT 클레임은 한 번 발급된 뒤로는
 * 안 바뀌므로, "메일의 링크를 다른 탭/브라우저에서 눌렀는지"를 확인하려면 매번 갱신 토큰을
 * 쓰는 대신 이 엔드포인트로 서버의 지금 상태를 물어야 합니다. 토큰이 만료돼 401이 와도
 * 그냥 "모름"으로 보고 끝냅니다 — 여기서 로그아웃시키거나 갱신하지 않습니다.
 * 실패하면 status도 돌려줍니다(D3 재재검수 — 호출하는 쪽이 "토큰이 진짜 만료"(401)와
 * "서버가 아프거나 인터넷이 끊김"(5xx/network)을 구분해서, 후자로는 갱신 토큰을 쓰지
 * 않게 하기 위함입니다). */
export function getUserIsAnonymous(
  A: AuthState,
): Promise<{ ok: true; isAnonymous: boolean } | { ok: false; status: number | "network" }> {
  if (!A.token) return Promise.resolve({ ok: false, status: "network" });
  return fetch(sbUrl("/auth/v1/user"), { headers: sbHead(A, true) })
    .then((res) => {
      if (!res.ok) return { ok: false as const, status: res.status };
      return res.json().catch(() => null).then((j) =>
        j ? { ok: true as const, isAnonymous: !!j.is_anonymous } : { ok: false as const, status: res.status },
      );
    })
    .catch((): { ok: false; status: "network" } => ({ ok: false, status: "network" }));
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

/** 갱신된 세션(새 access/refresh 토큰)이 나올 때마다, "갱신을 요청했던 옛 refresh 토큰"과
 * 함께 불립니다 — AppContext가 부팅 때 등록해서, ensureToken이 백그라운드에서 갱신한
 * 토큰도 화면 상태/저장소에 바로 반영되게 합니다. 이게 없으면(갱신 호출부가 반환값을 따로
 * 챙기지 않으면) Supabase의 refresh 토큰은 한 번만 쓸 수 있어서, 새 토큰을 저장 안 한 채
 * 다음 요청이 옛 토큰으로 다시 갱신을 시도하다 세션 전체가 끝납니다(특히 되돌릴 계정이 없는
 * 익명 로그인에서 치명적).
 *
 * 옛 refresh 토큰을 같이 넘기는 이유: 등록한 쪽(AppContext)이 "지금 저장된 세션이 정말 이
 * 갱신을 보낸 그 세션인지"를 직접 비교해서, 다르면 버리게 하기 위해서입니다 — 안 그러면
 * (검수 피드백) 갱신을 기다리는 동안 로그아웃했거나 다른 계정으로 로그인했을 때 그 결과가
 * 지금 로그인을 덮어씁니다. 리스너를 여러 개 등록할 수 있는 것도 같은 이유 — 나중에
 * "로그아웃하지 않고 보관해 둔 옛 세션"(예: 메일 로그인 직전의 익명 세션)이 생기면, 그
 * 보관 자리를 갱신하는 리스너를 따로 등록해서 "지금 로그인" 자리와 서로 덮어쓰지 않게
 * 할 수 있습니다. */
export type AuthPersistListener = (oldRefresh: string, next: AuthState) => void;
const authPersistListeners = new Set<AuthPersistListener>();
/** 등록 해제 함수를 돌려줍니다 — React effect의 cleanup으로 그대로 쓰면 됩니다. */
export function registerAuthPersist(fn: AuthPersistListener): () => void {
  authPersistListeners.add(fn);
  return () => {
    authPersistListeners.delete(fn);
  };
}
function notifyAuthPersist(oldRefresh: string, next: AuthState): void {
  authPersistListeners.forEach((fn) => fn(oldRefresh, next));
}

export type EnsureTokenReason = "no_session" | "invalid" | "offline" | "rate_limited" | "server";
export interface EnsureTokenResult {
  ok: boolean;
  A: AuthState;
  reason?: EnsureTokenReason;
}
// 동시에 여러 곳(예: crewGet + submitRecord)에서 "같은 계정"을 갱신하면 그 계정 몫의 갱신은
// 한 번만 보내고 결과를 같이 씁니다 — refresh 토큰은 한 번만 쓸 수 있어서, 따로따로 보내면
// 뒤에 보낸 쪽이 실패해요. refresh 토큰별로 묶어서, 서로 다른 계정(예: 익명 세션과 메일
// 세션)을 동시에 갱신해도 섞이지 않게 합니다(검수 피드백: 예전엔 변수 하나라 섞였음).
const refreshing = new Map<string, Promise<EnsureTokenResult>>();
// 한 번 갱신해서 이미 새 세션을 받은 refresh 토큰은 여기 남겨 둡니다 — 화면이 아직 다시
// 그려지기 전이라 "같은(옛) A 객체"로 또 ensureToken을 부르는 경우(검수 피드백: crew_create
// → crew_set_tier → crew_get처럼 연달아 부르는 경우), 이미 죽은 옛 토큰으로 또 갱신을
// 시도하지 않고 이미 받아 둔 새 세션을 그대로 돌려줍니다.
const consumedRefresh = new Map<string, EnsureTokenResult>();
async function refreshToken(A: AuthState): Promise<EnsureTokenResult> {
  const oldRefresh = A.refresh!;
  let res: Response;
  try {
    res = await fetch(sbUrl("/auth/v1/token?grant_type=refresh_token"), {
      method: "POST",
      headers: { apikey: SB_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: oldRefresh }),
    });
  } catch {
    // 네트워크 자체가 끊긴 경우 — 서버가 뭐라고 답했는지 모르니 세션은 그대로 두고
    // "인터넷 끊김"으로만 봅니다. 여기서 로그아웃시키면 안 됩니다.
    return { ok: false, A, reason: "offline" };
  }
  if (res.status === 429) return { ok: false, A, reason: "rate_limited" };
  // refresh 토큰 자체가 틀렸다고 서버가 확실히 답했을 때만(400/401/403) 로그아웃. 그 외
  // 응답(5xx, 그 밖의 알 수 없는 상태코드)은 전부 "서버 쪽 일시적 문제"로 보고 세션을 그대로
  // 둡니다 — 세션이 끝난 걸로 보는 범위를 좁히라는 검수 피드백.
  if (res.status === 400 || res.status === 401 || res.status === 403) {
    return { ok: false, A: signOut(), reason: "invalid" };
  }
  if (!res.ok) return { ok: false, A, reason: "server" };
  const j = await res.json().catch(() => null);
  // 200인데 JSON이 아니거나 access_token이 없는 경우(공용 와이파이 로그인 페이지 등) —
  // 로그아웃이 아니라 "서버 쪽 일시적 문제"로 봅니다.
  if (!j || !j.access_token) return { ok: false, A, reason: "server" };
  const next = setSession(A, j);
  const result: EnsureTokenResult = { ok: true, A: next };
  consumedRefresh.set(oldRefresh, result);
  notifyAuthPersist(oldRefresh, next);
  return result;
}
export function ensureToken(A: AuthState): Promise<EnsureTokenResult> {
  if (!A.token) return Promise.resolve({ ok: false, A, reason: "no_session" });
  if (A.exp && Date.now() < A.exp - 60000) return Promise.resolve({ ok: true, A });
  if (!A.refresh) return Promise.resolve({ ok: false, A: signOut(), reason: "invalid" });
  const already = consumedRefresh.get(A.refresh);
  if (already) {
    // 캐시된 결과 자체가 오래전에 받은 거라 이미 만료됐을 수 있습니다(앱을 오래 켜 둔 경우 —
    // 검수 피드백). 그대로 돌려주지 말고 그 세션으로 ensureToken을 이어가서, 필요하면 그
    // 세션의 (새) refresh 토큰으로 한 번 더 갱신하게 합니다.
    if (!already.ok) return Promise.resolve(already);
    return ensureToken(already.A);
  }
  const inflight = refreshing.get(A.refresh);
  if (inflight) return inflight;
  const key = A.refresh;
  const p = refreshToken(A).finally(() => {
    refreshing.delete(key);
  });
  refreshing.set(key, p);
  return p;
}

/** ensureToken의 "만료 임박 아니면 그대로" 단축 경로를 건너뛰고 강제로 갱신을 시도합니다
 * (D3) — 익명 사용자가 메일 연결 링크를 눌렀는지, 앱으로 돌아왔을 때(visibilitychange)
 * 확인하려면 "지금 쥔 토큰이 아직 유효한가"가 아니라 "서버가 새로 주는 토큰의 is_anonymous가
 * 바뀌었는가"를 봐야 해서입니다. exp만 0으로 바꿔 보내고, 실제 갱신/중복 방지는 ensureToken의
 * refreshing/consumedRefresh 캐시를 그대로 거치므로 동시에 두 번 갱신되지 않습니다. */
export function forceRefreshToken(A: AuthState): Promise<EnsureTokenResult> {
  return ensureToken({ ...A, exp: 0 });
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
/** 로그인/연결 메일 보내기 결과 — 실패는 던지지 않고 사유로 돌려줍니다(sbErr은 서버의
 * message를 그대로 보여줄 때가 있어 랭킹·닉네임과 달리 로그인 메일에는 못 씀 — 1차 공개
 * 재검수: custom SMTP가 꺼져 있으면 운영자 팀 주소가 아닌 모든 메일이 영어 오류로 막힘). */
export type SendMagicLinkResult =
  | { ok: true }
  | { ok: false; reason: "not_authorized" | "rate_limited" | "invalid_email" | "offline" | "other" };

/** GoTrue의 error_code(없으면 code)와 HTTP 상태로 사유를 가립니다. 429는 코드가 없어도
 * rate_limited로 봅니다. */
function classifySendMagicLinkError(status: number, body: any): Exclude<SendMagicLinkResult, { ok: true }>["reason"] {
  const code = (body && (body.error_code || body.code)) || "";
  if (status === 429 || code === "over_email_send_rate_limit" || code === "over_request_rate_limit") return "rate_limited";
  if (code === "email_address_not_authorized") return "not_authorized";
  if (code === "email_address_invalid" || code === "validation_failed") return "invalid_email";
  return "other";
}

/** sendMagicLink 실패 사유를 한국어로. other(알 수 없는 영어 오류 포함)는 서버 문구를
 * 절대 그대로 보여주지 않고 뭉뚱그립니다. */
export function sendMagicLinkErrMessage(reason: Exclude<SendMagicLinkResult, { ok: true }>["reason"]): string {
  if (reason === "not_authorized") return "지금은 로그인 메일을 보낼 수 없어요. 티어와 기록은 로그인 없이 쓸 수 있어요.";
  if (reason === "rate_limited") return "요청이 많아요. 잠시 후 다시 해 주세요.";
  if (reason === "invalid_email") return "메일 주소를 확인해 주세요.";
  if (reason === "offline") return "인터넷에 연결한 뒤 다시 해 주세요.";
  return "잠시 후 다시 시도해 주세요.";
}

/** 돌아갈 주소는 요청 본문이 아니라 쿼리의 redirect_to로 보내야 합니다 — GoTrue의 REST
 * 주소(/auth/v1/otp)는 본문의 email_redirect_to/options.email_redirect_to를 읽지 않고
 * 쿼리만 읽어서, 본문에만 넣으면 Supabase 프로젝트의 Site URL로 돌아갑니다(linkEmailToAnonymous와
 * 같은 모양 — crew.ts). */
export function sendMagicLink(email: string): Promise<SendMagicLinkResult> {
  const back = location.origin + location.pathname;
  return fetch(sbUrl("/auth/v1/otp?redirect_to=" + encodeURIComponent(back)), {
    method: "POST",
    headers: { apikey: SB_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, create_user: true }),
  }).then(
    (res): Promise<SendMagicLinkResult> | SendMagicLinkResult => {
      if (res.ok) return { ok: true };
      return res
        .json()
        .catch(() => null)
        .then((j) => ({ ok: false, reason: classifySendMagicLinkError(res.status, j) }));
    },
    (): SendMagicLinkResult => ({ ok: false, reason: "offline" }),
  );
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

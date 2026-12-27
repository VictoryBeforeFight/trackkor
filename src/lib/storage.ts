import { todayISO } from "./date";
import { previousSeasonKey, seasonKeyStr } from "./season";
import type { Run } from "./tier";

export const KEY = "track_mvp_v1";
export const AKEY = "track_auth_v1";
/** "이미 쓰는 메일로 로그인"을 누른 직후, 아직 메일의 링크는 안 눌렀을 때 옛(익명) uid만
 * 잠깐 적어 두는 가벼운 표시(D3 재검수). 실제 세션 전환(consumeHash)이 다른 탭에서 일어날 수
 * 있어, "이 전환이 그 재로그인 때문인지"를 그 탭이 판단하려면 이 표시가 필요합니다 — 옛
 * 세션 전체는 여기 담지 않습니다(세션이 바뀌기 직전에 저장소에 있는 걸 그대로 쓰는 게 가장
 * 신선하므로, 그 캡처는 PENDING_LEAVE_KEY 쪽에서 합니다). */
export const PENDING_RELOGIN_KEY = "track_pending_relogin_v1";
/** 익명 사용자가 "이미 쓰는 메일"로 로그인하기 전의 옛(익명) 세션 + (아직 모르면 나중에
 * 채우는) 크루 id를 담아 두는 키(D3 재검수). 메일의 링크는 다른 탭/창에서 열릴 수 있어
 * 메모리로는 못 들고 가고, 로그인 뒤 uid가 바뀐 걸 보고 옛 세션으로 crew_leave를 한 번
 * 부르기 위해 저장소를 거칩니다. 인터넷 끊김/429/5xx로 실패하면 최대 7일(firstAttemptAt
 * 기준) 동안 앱을 열 때마다 다시 시도합니다. */
export const PENDING_LEAVE_KEY = "track_pending_anon_leave_v1";
/** 익명 사용자가 메일 연결(연결하기, 재로그인 아님)을 보낸 시각 + uid(D3 재검수) — 앱으로
 * 돌아올 때마다 서버에 확인하면 아무 메일도 안 보냈는데도 매번 갱신 토큰을 쓰게 되므로, 이
 * 표시가 있고 24시간이 지나지 않았을 때만 확인합니다. */
export const EMAIL_LINK_SENT_KEY = "track_email_link_sent_v1";

export interface Race {
  id: string;
  name: string;
  date: string;
  dist: string;
  place: string;
}

export interface AppStorage {
  seeded: boolean;
  name: string;
  goal: number;
  /** 사용자가 목표를 직접 바꾼 적 있는지 — goal은 기본값(25)이 항상 들어 있어서,
   * "아직 안 정했음"과 "25로 정했음"을 구분하려면 이 플래그가 필요합니다. */
  goalSet?: boolean;
  submitted: Record<string, Record<string, boolean>>;
  runs: Run[];
  races: Race[];
  course?: string;
  bestTab?: string;
  bestTier?: string;
  tierGender?: "m" | "f" | "";
  tierBirthYear?: number;
  tierResultSeen?: boolean;
  /** 마무리 화면을 확인한 가장 최근 시즌 key("2027-1") — 이 값이 없으면(이 기능이 막 생겼을 때)
   * 옛 시즌 마무리가 갑자기 뜨지 않도록 loadStorage에서 "지금 시즌"으로 채워 둡니다. */
  seasonSeen?: string;
  /** 크루 화면의 "메일을 연결해 두세요" 상자에서 "나중에"를 누른 날짜 + 14일(ISO) — 이
   * 날짜가 지나기 전까지는 상자를 다시 보여주지 않습니다(D3, SPEC v1.4 §6). */
  emailBoxSnoozedUntil?: string;
}

export interface AuthState {
  token?: string;
  refresh?: string;
  exp?: number;
  uid?: string;
  nick?: string | null;
  pending?: string;
  flash?: string;
}

export function seed(): AppStorage {
  return { seeded: false, name: "러너", goal: 25, submitted: {}, runs: [], races: [] };
}

export function merge<T extends object>(a: T, b: Partial<T>): T {
  for (const k in b) {
    if (Object.prototype.hasOwnProperty.call(b, k)) (a as any)[k] = (b as any)[k];
  }
  return a;
}

let loadFailedOnce = false;
// 저장 읽기가 실패했는지(막힌 브라우저·깨진 JSON 등) — 기록이 없는 것처럼 보여도 실제로
// 없는 것과 "못 읽은 것"은 달라서(검수 피드백: 크루 티어 보고가 못 읽은 걸 빈 기록으로 착각하면
// 안 됨), 빈 배열로 조용히 넘기기 전에 구분해 둡니다. 처음 읽을 때 한 번만 결정됩니다.
export function didLoadStorageFail(): boolean {
  return loadFailedOnce;
}

export function loadStorage(): AppStorage {
  let r: AppStorage | null = null;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) r = JSON.parse(raw);
    loadFailedOnce = false;
  } catch {
    loadFailedOnce = true;
  }
  let S = r || seed();
  if (!S.submitted) S.submitted = {};
  // goalSet이 생기기 전에 이미 목표를 25가 아닌 값으로 바꿔 둔 사용자는, 그 값 자체가
  // "직접 정했다"는 증거이므로 goalSet을 뒤늦게 true로 봐 줍니다.
  if (!S.goalSet && S.goal !== 25) S.goalSet = true;
  /* 이전 버전에서 예시 기록만 들어 있던 브라우저를 비웁니다.
     기록을 하나라도 직접 추가했으면 seeded가 false라 영향 없습니다. */
  if (S.seeded) {
    S = merge(seed(), { name: S.name, goal: S.goal, goalSet: S.goalSet });
    saveStorage(S);
  }
  // 이 기능이 생기기 전부터 쓰던(또는 예전 내보내기를 불러온) 사용자는 "지금 시즌의 바로 전
  // 시즌"을 확인한 것으로 쳐서, 더 옛 시즌의 마무리 화면은 갑자기 뜨지 않으면서도 지금 진행 중인
  // 시즌이 끝났을 때는 마무리가 뜨게 합니다("지금 시즌"을 기본값으로 쓰면 그 시즌 마무리를
  // 영영 못 보는 버그가 생김). 다음에 또 새로 계산되지 않도록 그 자리에서 저장해 둡니다.
  if (!S.seasonSeen) {
    S.seasonSeen = seasonKeyStr(previousSeasonKey(todayISO()));
    saveStorage(S);
  }
  return S;
}

let saveFailedOnce = false;
export function saveStorage(S: AppStorage): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(S));
    saveFailedOnce = false;
    return true;
  } catch {
    saveFailedOnce = true;
    return false;
  }
}
export function didSaveFailOnce(): boolean {
  return saveFailedOnce;
}

let authLoadFailedOnce = false;
// track_auth_v1 읽기가 실패했는지(저장이 막힌 브라우저·시크릿 모드의 일부 설정 등) — 이때는
// localStorage.getItem이 던지거나(일부 브라우저는 조용히 null) 값 자체를 믿을 수 없어서,
// "로그인 안 함"(빈 객체)과 구분해 둡니다(D3 재검수). 읽을 때마다 다시 판단됩니다.
export function didLoadAuthFail(): boolean {
  return authLoadFailedOnce;
}
export function loadAuth(): AuthState {
  try {
    const raw = localStorage.getItem(AKEY);
    authLoadFailedOnce = false;
    if (raw) return JSON.parse(raw);
  } catch {
    authLoadFailedOnce = true;
  }
  return {};
}
let authSaveFailedOnce = false;
// 이번 실행(페이지를 새로 열 때까지) 중 저장이 한 번이라도 실패했는지 — 실패했었다면, 지금은
// 운 좋게 한 번 더 시도해서 될 수도 있지만 "저장소가 메모리보다 못 믿을 수 있다"는 사실은
// 그대로입니다(D3 재검수: 저장이 막힌 브라우저에서 로그인이 풀리던 문제 — 쓰기도 실패하는
// 브라우저에서 저장소와 비교하면, 저장소의 옛 값(또는 빈 값)이 방금 한 로그인을 이기게 됨).
export function didSaveAuthFail(): boolean {
  return authSaveFailedOnce;
}
export function saveAuth(A: AuthState): void {
  try {
    localStorage.setItem(AKEY, JSON.stringify(A));
    authSaveFailedOnce = false;
  } catch {
    authSaveFailedOnce = true;
  }
}
/** saveAuth인데, 쓰기 직전에 저장소를 다시 읽어 그 사이(다른 탭의 로그인 등) refresh 토큰이
 * 바뀌지 않았을 때만 씁니다(D3 재검수 1번) — 안 그러면 백그라운드 갱신(예: 메일 연결 확인차
 * 강제로 다시 받은 세션)이, 그 사이 다른 탭에서 이미 끝낸 새 로그인을 덮어씁니다. 바뀌었으면
 * 쓰지 않고 저장소의 지금 값을 그대로 돌려줘서, 부르는 쪽이 메모리를 그 값으로 맞추게 합니다.
 * 저장소 읽기/쓰기가 못 미더우면(D3 재검수 2차) 비교 자체를 건너뛰고 메모리의 세션(next)을
 * 그대로 씁니다 — 안 그러면 저장이 막힌 브라우저에서 로그인한 직후 돌아왔을 때, 못 쓴 저장소의
 * 옛(빈) 값과 비교해서 방금 한 로그인이 풀립니다. */
export function saveAuthIfUnchanged(expectedRefresh: string | undefined, next: AuthState): AuthState {
  if (didLoadAuthFail() || didSaveAuthFail()) {
    saveAuth(next); // 되면 쓰고, 안 돼도 메모리는 next를 그대로 씀
    return next;
  }
  const cur = loadAuth();
  if (cur.refresh !== expectedRefresh) return cur;
  saveAuth(next);
  return next;
}

export interface PendingRelogin {
  oldUid: string;
}
export function savePendingRelogin(p: PendingRelogin): void {
  try {
    localStorage.setItem(PENDING_RELOGIN_KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}
export function loadPendingRelogin(): PendingRelogin | null {
  try {
    const raw = localStorage.getItem(PENDING_RELOGIN_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* ignore */
  }
  return null;
}
export function clearPendingRelogin(): void {
  try {
    localStorage.removeItem(PENDING_RELOGIN_KEY);
  } catch {
    /* ignore */
  }
}

export interface PendingAnonLeave {
  oldUid: string;
  oldToken: string;
  oldRefresh: string;
  oldExp: number;
  /** 아직 모르면 비움 — 재시도 때 crew_get으로 한 번 채우고 다시 저장해 둡니다. */
  crewId?: string;
  /** 처음 이 값을 쌓은 시각(ms) — 여기서부터 7일이 지나면 더 재시도하지 않고 지웁니다. */
  firstAttemptAt: number;
}

export function savePendingAnonLeave(p: PendingAnonLeave): void {
  try {
    localStorage.setItem(PENDING_LEAVE_KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}

export function loadPendingAnonLeave(): PendingAnonLeave | null {
  try {
    const raw = localStorage.getItem(PENDING_LEAVE_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* ignore */
  }
  return null;
}

export function clearPendingAnonLeave(): void {
  try {
    localStorage.removeItem(PENDING_LEAVE_KEY);
  } catch {
    /* ignore */
  }
}

export interface EmailLinkSent {
  uid: string;
  sentAt: number;
}
export function saveEmailLinkSent(uid: string): void {
  try {
    localStorage.setItem(EMAIL_LINK_SENT_KEY, JSON.stringify({ uid, sentAt: Date.now() }));
  } catch {
    /* ignore */
  }
}
export function loadEmailLinkSent(): EmailLinkSent | null {
  try {
    const raw = localStorage.getItem(EMAIL_LINK_SENT_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* ignore */
  }
  return null;
}
export function clearEmailLinkSent(): void {
  try {
    localStorage.removeItem(EMAIL_LINK_SENT_KEY);
  } catch {
    /* ignore */
  }
}

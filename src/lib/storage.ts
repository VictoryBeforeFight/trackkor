import { todayISO } from "./date";
import { previousSeasonKey, seasonKeyStr } from "./season";
import type { Run } from "./tier";

export const KEY = "track_mvp_v1";
export const AKEY = "track_auth_v1";
/** 익명 사용자가 "이미 쓰는 메일"로 로그인하기 전의 옛(익명) 세션 + 크루 id를 잠깐 담아 두는
 * 키(D3). 메일의 링크는 다른 탭/창에서 열릴 수 있어 메모리로는 못 들고 가고, 로그인 뒤 uid가
 * 바뀐 걸 보고 옛 세션으로 crew_leave를 한 번 부르기 위해 저장소를 거칩니다. */
export const PENDING_LEAVE_KEY = "track_pending_anon_leave_v1";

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

export function loadAuth(): AuthState {
  try {
    const raw = localStorage.getItem(AKEY);
    if (raw) return JSON.parse(raw);
  } catch {
    /* ignore */
  }
  return {};
}
export function saveAuth(A: AuthState): void {
  try {
    localStorage.setItem(AKEY, JSON.stringify(A));
  } catch {
    /* ignore */
  }
}

export interface PendingAnonLeave {
  oldUid: string;
  oldToken: string;
  oldRefresh: string;
  oldExp: number;
  crewId: string;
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

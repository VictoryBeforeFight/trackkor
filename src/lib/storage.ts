import type { Run } from "./tier";

export const KEY = "track_mvp_v1";
export const AKEY = "track_auth_v1";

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
  submitted: Record<string, Record<string, boolean>>;
  runs: Run[];
  races: Race[];
  course?: string;
  bestMode?: "mine" | "rank";
  bestTab?: string;
  bestTier?: string;
  tierGender?: "m" | "f" | "";
  tierBirthYear?: number;
  tierResultSeen?: boolean;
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

export function loadStorage(): AppStorage {
  let r: AppStorage | null = null;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) r = JSON.parse(raw);
  } catch {
    /* ignore */
  }
  let S = r || seed();
  if (!S.submitted) S.submitted = {};
  /* 이전 버전에서 예시 기록만 들어 있던 브라우저를 비웁니다.
     기록을 하나라도 직접 추가했으면 seeded가 false라 영향 없습니다. */
  if (S.seeded) {
    S = merge(seed(), { name: S.name, goal: S.goal });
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

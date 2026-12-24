import type { Run } from "./tier";
import { paceSec } from "./pace";
import { isValidISODate } from "./date";

export interface DistanceBest {
  label: string;
  km: number;
  estSec: number;
  run: Run;
}

const DISTANCE_BUCKETS = [
  { label: "5km", km: 5, min: 4.9, max: 9.8 },
  { label: "10km", km: 10, min: 9.8, max: 20 },
  { label: "하프", km: 21.1, min: 21, max: 22 },
];

/** 코스 구분 없이, 5km/10km/하프 구간별 가장 빠른 페이스를 그 거리로 환산한 "예상 기록".
 * 기록된 거리가 기준 거리와 똑같지 않을 수 있어서(예: 4.95km) 페이스×기준거리로 다시 계산합니다. */
export function bestByDistance(runs: Run[]): (DistanceBest | null)[] {
  return DISTANCE_BUCKETS.map(({ label, km, min, max }) => {
    const inBucket = runs.filter((r) => r.km >= min && r.km < max);
    if (!inBucket.length) return null;
    const best = inBucket.reduce((a, b) => (paceSec(b) < paceSec(a) ? b : a));
    return { label, km, estSec: Math.round(paceSec(best) * km), run: best };
  });
}

/** 직접 입력(AddForm)과 같은 기준 — 불러오기·서버 병합도 이걸로 걸러야 "abc" 날짜,
 * -5km, 2:00/km보다 빠른 말도 안 되는 기록이 그대로 들어가지 않습니다. */
export function isValidRunInput(km: number, sec: number, date: string): boolean {
  return (
    typeof km === "number" && km > 0 &&
    typeof sec === "number" && sec > 0 &&
    sec / km >= 120 &&
    isValidISODate(date)
  );
}

export function sorted(runs: Run[]): Run[] {
  return runs.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

export function isPB(r: Run, runs: Run[]): boolean {
  if (!r.course) return false;
  const same = runs.filter((x) => x.course === r.course && Math.abs(x.km - r.km) <= 0.3);
  if (same.length < 2) return false;
  // 페이스가 같으면(동률) 가장 먼저 세운 기록 하나만 BEST — 같은 페이스 여러 개가
  // 전부 BEST로 뜨던 버그 수정.
  const best = same.reduce((a, b) => {
    const pa = paceSec(a), pb = paceSec(b);
    if (pa !== pb) return pa < pb ? a : b;
    return a.date <= b.date ? a : b;
  });
  return best.id === r.id;
}

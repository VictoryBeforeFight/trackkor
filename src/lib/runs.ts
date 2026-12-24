import type { Run } from "./tier";
import { paceSec } from "./pace";
import { isValidISODate } from "./date";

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
  return same.every((x) => paceSec(r) <= paceSec(x));
}

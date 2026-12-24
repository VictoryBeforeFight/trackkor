import type { Run } from "./tier";
import { paceSec } from "./pace";

export function sorted(runs: Run[]): Run[] {
  return runs.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

export function isPB(r: Run, runs: Run[]): boolean {
  if (!r.course) return false;
  const same = runs.filter((x) => x.course === r.course && Math.abs(x.km - r.km) <= 0.3);
  if (same.length < 2) return false;
  return same.every((x) => paceSec(r) <= paceSec(x));
}

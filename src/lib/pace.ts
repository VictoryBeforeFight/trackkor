import { p2 } from "./date";

export interface RunLike {
  km: number;
  sec: number;
}

export function fmtTime(sec: number): string {
  sec = Math.round(sec);
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h > 0 ? h + ":" + p2(m) + ":" + p2(s) : m + ":" + p2(s);
}

export function paceSec(run: RunLike): number {
  return run.km > 0 ? run.sec / run.km : 0;
}

export function fmtPace(ps: number): string {
  if (!ps || !isFinite(ps)) return "-";
  let m = Math.floor(ps / 60);
  let s = Math.round(ps % 60);
  if (s === 60) {
    m++;
    s = 0;
  }
  return m + ":" + p2(s);
}

export function diffWord(sec: number): string {
  const a = Math.abs(Math.round(sec));
  if (a >= 60) return (Math.floor(a / 60) + "분 " + (a % 60 ? p2(a % 60) + "초" : "")).trim();
  return a + "초";
}

export function sumKm(list: RunLike[]): number {
  return list.reduce((a, r) => a + r.km, 0);
}

export function avgPace(list: RunLike[]): number {
  const k = sumKm(list);
  if (!k) return 0;
  return list.reduce((a, r) => a + r.sec, 0) / k;
}

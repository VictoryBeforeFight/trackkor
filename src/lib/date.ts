export function addD(dt: Date, n: number): Date {
  const x = new Date(dt);
  x.setDate(x.getDate() + n);
  return x;
}
export function p2(n: number): string {
  return (n < 10 ? "0" : "") + n;
}
export function iso(dt: Date): string {
  return dt.getFullYear() + "-" + p2(dt.getMonth() + 1) + "-" + p2(dt.getDate());
}
export function parseD(s: string): Date {
  const a = String(s).split("-");
  return new Date(+a[0], +a[1] - 1, +a[2]);
}
export function todayISO(): string {
  return iso(new Date());
}
/** "YYYY-MM-DD" 형식이고, 실제로 있는 날짜인지(13월·32일 같은 건 거름) 확인합니다. */
export function isValidISODate(s: string): boolean {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = parseD(s);
  return !isNaN(d.getTime()) && iso(d) === s;
}
export function weekStart(dt: Date): Date {
  // Monday
  const x = new Date(dt);
  x.setHours(0, 0, 0, 0);
  const w = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - w);
  return x;
}
export function inRange(dateStr: string, from: Date, to: Date): boolean {
  const d = parseD(dateStr);
  return d >= from && d <= to;
}
export const DOW = ["일", "월", "화", "수", "목", "금", "토"];

/** 그 날짜로부터 지금까지 지난 주 수(내림) — "마지막 기록이 N주 전이에요" 같은 문구용. */
export function weeksSince(dateStr: string, from: Date = new Date()): number {
  const days = Math.floor((from.getTime() - parseD(dateStr).getTime()) / 86400000);
  return Math.max(0, Math.floor(days / 7));
}

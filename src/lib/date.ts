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

export function monthStart(dt: Date): Date {
  return new Date(dt.getFullYear(), dt.getMonth(), 1);
}
export function monthEnd(dt: Date): Date {
  return new Date(dt.getFullYear(), dt.getMonth() + 1, 0);
}
export function yearStart(dt: Date): Date {
  return new Date(dt.getFullYear(), 0, 1);
}
export function yearEnd(dt: Date): Date {
  return new Date(dt.getFullYear(), 11, 31);
}
/** dt가 속한 달을 0부터 세는 "달 인덱스"(연*12+월) — 두 달 사이 개월 수 계산용. */
export function monthIndex(dt: Date): number {
  return dt.getFullYear() * 12 + dt.getMonth();
}
export function monthsBetween(from: Date, to: Date): number {
  return monthIndex(to) - monthIndex(from);
}

/** 그 날짜로부터 지금까지 지난 주 수(내림) — "마지막 기록이 N주 전이에요" 같은 문구용. */
export function weeksSince(dateStr: string, from: Date = new Date()): number {
  const days = Math.floor((from.getTime() - parseD(dateStr).getTime()) / 86400000);
  return Math.max(0, Math.floor(days / 7));
}

/** 폰의 로컬 시간대가 무엇이든 한국 시간(UTC+9, 서머타임 없음) 기준 "YYYY-MM"을 돌려줍니다.
 * d.getTime()은 로컬 시간대와 무관하게 항상 UTC epoch이므로, 여기에 9시간을 더한 뒤
 * UTC 필드로 읽으면 "한국 시간으로 쳤을 때의 달력 날짜"가 됩니다. */
export function kstMonth(d: Date = new Date()): string {
  const k = new Date(d.getTime() + 9 * 3600000);
  return k.getUTCFullYear() + "-" + p2(k.getUTCMonth() + 1);
}

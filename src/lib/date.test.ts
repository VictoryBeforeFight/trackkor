import { describe, it, expect } from "vitest";
import { addD, iso, isValidISODate, kstMonth, p2, parseD, todayISO, weekStart, weeksSince, inRange, DOW, monthStart, monthEnd, yearStart, yearEnd, monthsBetween } from "./date";

describe("date.ts", () => {
  it("p2는 10 미만만 0을 붙인다", () => {
    expect(p2(3)).toBe("03");
    expect(p2(13)).toBe("13");
  });
  it("iso/parseD는 서로 역함수", () => {
    const d = new Date(2026, 8, 8); // 2026-09-08
    expect(iso(d)).toBe("2026-09-08");
    const back = parseD("2026-09-08");
    expect(back.getFullYear()).toBe(2026);
    expect(back.getMonth()).toBe(8);
    expect(back.getDate()).toBe(8);
  });
  it("addD는 날짜를 n일 이동한다", () => {
    const d = parseD("2026-01-01");
    expect(iso(addD(d, 31))).toBe("2026-02-01");
    expect(iso(addD(d, -1))).toBe("2025-12-31");
  });
  it("weekStart는 월요일로 맞춘다", () => {
    // 2026-12-24는 목요일
    const thu = parseD("2026-12-24");
    expect(iso(weekStart(thu))).toBe("2026-12-21");
  });
  it("todayISO는 YYYY-MM-DD 형식", () => {
    expect(todayISO()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it("inRange는 경계 포함", () => {
    const from = parseD("2026-01-01");
    const to = parseD("2026-01-31");
    expect(inRange("2026-01-01", from, to)).toBe(true);
    expect(inRange("2026-01-31", from, to)).toBe(true);
    expect(inRange("2026-02-01", from, to)).toBe(false);
  });
  it("DOW는 일~토 7개", () => {
    expect(DOW.length).toBe(7);
    expect(DOW[0]).toBe("일");
  });
  it("isValidISODate는 실제 날짜만 통과시킨다", () => {
    expect(isValidISODate("2026-09-08")).toBe(true);
    expect(isValidISODate("abc")).toBe(false);
    expect(isValidISODate("2026-13-45")).toBe(false);
    expect(isValidISODate("2026-2-5")).toBe(false); // 자리수 안 맞음
    expect(isValidISODate("")).toBe(false);
  });
  it("weeksSince는 지난 주 수를 내림으로 돌려준다", () => {
    const from = parseD("2026-03-01");
    expect(weeksSince("2026-02-15", from)).toBe(2); // 14일 전 = 정확히 2주
    expect(weeksSince("2026-02-20", from)).toBe(1); // 9일 전 = 1주 남짓
    expect(weeksSince("2026-03-01", from)).toBe(0);
  });
  it("monthStart/monthEnd는 그 달의 1일과 마지막 날", () => {
    const d = parseD("2026-02-14");
    expect(iso(monthStart(d))).toBe("2026-02-01");
    expect(iso(monthEnd(d))).toBe("2026-02-28"); // 2026은 평년
  });
  it("yearStart/yearEnd는 그 해의 1/1과 12/31", () => {
    const d = parseD("2026-07-04");
    expect(iso(yearStart(d))).toBe("2026-01-01");
    expect(iso(yearEnd(d))).toBe("2026-12-31");
  });
  it("monthsBetween은 두 날짜 사이 개월 수(해를 넘겨도)", () => {
    expect(monthsBetween(parseD("2026-01-15"), parseD("2026-04-01"))).toBe(3);
    expect(monthsBetween(parseD("2025-11-01"), parseD("2026-02-01"))).toBe(3);
    expect(monthsBetween(parseD("2026-05-01"), parseD("2026-05-20"))).toBe(0);
  });
  it("kstMonth는 폰의 로컬 시간대와 무관하게 한국 시간(UTC+9) 기준 달을 돌려줌", () => {
    // UTC 12/31 23:59 = KST 12/31 08:59(평소 때) — 아직 12월
    expect(kstMonth(new Date("2026-12-31T14:59:00Z"))).toBe("2026-12");
    // UTC 12/31 15:30 = KST 1/1 00:30 — 자정을 넘겨 1월로 (UTC 기준으로는 아직 12/31인데도)
    expect(kstMonth(new Date("2026-12-31T15:30:00Z"))).toBe("2027-01");
    // 월초 경계도 — UTC 1/31 15:00 = KST 2/1 00:00
    expect(kstMonth(new Date("2026-01-31T15:00:00Z"))).toBe("2026-02");
    expect(kstMonth(new Date("2026-01-31T14:59:00Z"))).toBe("2026-01");
  });
});

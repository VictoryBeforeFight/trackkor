import { describe, it, expect } from "vitest";
import { fmtTime, paceSec, fmtPace, diffWord, sumKm, avgPace } from "./pace";

describe("pace.ts", () => {
  it("fmtTime: 1시간 미만은 m:ss, 이상은 h:mm:ss", () => {
    expect(fmtTime(65)).toBe("1:05");
    expect(fmtTime(3661)).toBe("1:01:01");
    expect(fmtTime(0)).toBe("0:00");
  });
  it("paceSec: km당 초", () => {
    expect(paceSec({ km: 10, sec: 3000 })).toBe(300);
    expect(paceSec({ km: 0, sec: 100 })).toBe(0);
  });
  it("fmtPace: 60초 올림 보정 포함", () => {
    expect(fmtPace(300)).toBe("5:00");
    expect(fmtPace(0)).toBe("-");
    expect(fmtPace(NaN)).toBe("-");
    expect(fmtPace(59.6)).toBe("1:00"); // round(59.6)=60 -> carry
  });
  it("diffWord", () => {
    expect(diffWord(5)).toBe("5초");
    expect(diffWord(65)).toBe("1분 05초");
    expect(diffWord(-120)).toBe("2분");
  });
  it("sumKm/avgPace", () => {
    const list = [{ km: 5, sec: 1500 }, { km: 5, sec: 1800 }];
    expect(sumKm(list)).toBe(10);
    expect(avgPace(list)).toBe(330);
    expect(avgPace([])).toBe(0);
  });
});

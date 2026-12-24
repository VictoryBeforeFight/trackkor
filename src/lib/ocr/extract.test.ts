import { describe, expect, it } from "vitest";
import {
  extractDate,
  extractDistanceCandidates,
  extractHeartRate,
  extractQuotePaceCandidates,
  extractTimeCandidates,
  resolveDistanceAndTime,
  type HeartRateInput,
} from "./extract";
import type { OcrWord } from "./types";

describe("extractDistanceCandidates", () => {
  it("핀포인트 소수 둘째 자리 거리만 잡는다", () => {
    expect(extractDistanceCandidates("10.52 / 5'20\" 56:05 796")).toEqual([10.52]);
  });
  it("콤마도 거리로 인식한다", () => {
    expect(extractDistanceCandidates("3,06KM")).toEqual([3.06]);
  });
  it("콜론 뒤에 바로 붙은 숫자는 거리로 잡지 않는다(왼쪽 경계)", () => {
    expect(extractDistanceCandidates("12:34.56")).toEqual([]);
  });
});

describe("extractTimeCandidates", () => {
  it("H:MM:SS와 M:SS를 모두 초로 바꾼다", () => {
    expect(extractTimeCandidates("0:22:51 10:45 17:52")).toEqual([1371, 645, 1072]);
  });
  it("중복은 하나만 남긴다", () => {
    expect(extractTimeCandidates("10:45 10:45")).toEqual([645]);
  });
});

describe("extractQuotePaceCandidates", () => {
  it("따옴표 페이스를 초로 바꾼다", () => {
    expect(extractQuotePaceCandidates("7'27\"")).toEqual([447]);
  });
  it("둥근 따옴표도 인식한다", () => {
    expect(extractQuotePaceCandidates("5\u201920\u201d")).toEqual([320]);
  });
});

describe("extractDate", () => {
  it("미래 날짜는 거부한다", () => {
    expect(extractDate("2099년 1월 1일", "2026-12-24")).toBeNull();
  });
  it("실제 없는 날짜(2월 30일)는 거부한다", () => {
    expect(extractDate("2026년 2월 30일", "2026-12-24")).toBeNull();
  });
  it("점으로 구분된 날짜도 읽는다", () => {
    expect(extractDate("2026. 6. 20. - 20:11", "2026-12-24")).toBe("2026-06-20");
  });
  it("날짜가 없으면 null", () => {
    expect(extractDate("평균 심박수 164BPM", "2026-12-24")).toBeNull();
  });
});

describe("resolveDistanceAndTime — 스펙 시험 3건", () => {
  it("애플형: 0:22:51 3.06KM / 7'27\" / 10:45 / 17:52 ~ 18:15 → 3.06, 1371초", () => {
    const r = resolveDistanceAndTime("0:22:51 3.06KM / 7'27\" / 10:45 / 17:52 ~ 18:15");
    expect(r).toEqual({ km: 3.06, sec: 1371 });
  });
  it("나이키형: 10.52 / 5'20\" 56:05 796 / 33 m 182 172 / 10:43 / 20:11 → 10.52, 3365초", () => {
    const r = resolveDistanceAndTime("10.52 / 5'20\" 56:05 796 / 33 m 182 172 / 10:43 / 20:11");
    expect(r).toEqual({ km: 10.52, sec: 3365 });
  });
  it("콜론 페이스(따옴표 없음): 10.02 km / 53:27 / 5:20 /km / 10:43 → 10.02, 3207초", () => {
    const r = resolveDistanceAndTime("10.02 km / 53:27 / 5:20 /km / 10:43");
    expect(r).toEqual({ km: 10.02, sec: 3207 });
  });
  it("검산 불일치면 null", () => {
    const r = resolveDistanceAndTime("10.52 / 7'27\" / 10:45 / 17:52");
    expect(r).toBeNull();
  });
  it("거리 후보가 없으면 null", () => {
    expect(resolveDistanceAndTime("7'27\" 10:45")).toBeNull();
  });
  it("조합이 여러 개면 null(거리 두 개 다 맞물릴 때)", () => {
    // 3.06과 10.52 둘 다 7'27"(447초) 페이스와 그럴듯하게 맞아떨어지는 시간이 하나씩 있으면 모호해짐
    const r = resolveDistanceAndTime("3.06 / 10.52 / 7'27\" / 1371 / 4701");
    // 1371/3.06≈447.9(일치), 4701/10.52≈446.9(일치) → 두 조합 모두 성립 → null
    expect(r).toBeNull();
  });
});

function word(text: string, x0: number, y0: number, x1: number, y1: number): OcrWord {
  return { text, x0, y0, x1, y1 };
}

describe("extractHeartRate", () => {
  it("애플형: 라벨 아래에 숫자 — 164", () => {
    const primaryKorWords = [word("평균심박수", 100, 300, 300, 330)];
    const numberWords = [word("164BPM", 105, 340, 180, 370)];
    const input: HeartRateInput = { numberWords, primaryKorWords, imageWidth: 1000 };
    expect(extractHeartRate(input)).toBe(164);
  });

  it("나이키형: 라벨 위에 숫자, 옆 칸 케이던스는 제외 — 182", () => {
    const primaryKorWords = [word("평균", 490, 230, 540, 255), word("심박수", 495, 260, 560, 285)];
    const numberWords = [word("182", 500, 200, 540, 225), word("172", 650, 200, 690, 225)];
    const input: HeartRateInput = { numberWords, primaryKorWords, imageWidth: 1000 };
    expect(extractHeartRate(input)).toBe(182);
  });

  it("나이키 실측값: 중심 거리로는 놓치던 182를 상자 사이 간격으로 잡는다(172는 왼쪽 끝 차이로 제외)", () => {
    // 기획 세션이 실제 캡처에서 잰 비율 좌표. 라벨 x0 0.373, y 1.240~1.274.
    // 182는 라벨보다 위에 있고 라벨 위로 간격 0.070, x0 차이 0.001.
    // 172는 같은 행(y는 182와 같음)인데 x0 차이가 0.321이라 제외돼야 함.
    const primaryKorWords = [word("심박수", 373, 1240, 440, 1274)];
    const numberWords = [
      word("182", 374, 1150, 410, 1170),
      word("172", 694, 1150, 730, 1170),
    ];
    const input: HeartRateInput = { numberWords, primaryKorWords, imageWidth: 1000 };
    expect(extractHeartRate(input)).toBe(182);
  });

  it("심박 라벨이 없으면 null", () => {
    const input: HeartRateInput = {
      numberWords: [word("164BPM", 105, 340, 180, 370)],
      primaryKorWords: [word("오늘의 러닝", 100, 100, 300, 130)],
      imageWidth: 1000,
    };
    expect(extractHeartRate(input)).toBeNull();
  });

  it("최대 심박은 제외한다", () => {
    const input: HeartRateInput = {
      numberWords: [word("190BPM", 105, 340, 180, 370)],
      primaryKorWords: [word("최대심박수", 100, 300, 300, 330)],
      imageWidth: 1000,
    };
    expect(extractHeartRate(input)).toBeNull();
  });

  it("후보 숫자가 여러 개면(모호) null", () => {
    const input: HeartRateInput = {
      numberWords: [word("164BPM", 105, 340, 180, 370), word("160", 108, 345, 150, 368)],
      primaryKorWords: [word("평균심박수", 100, 300, 300, 330)],
      imageWidth: 1000,
    };
    expect(extractHeartRate(input)).toBeNull();
  });

  it("원본 이미지에 라벨이 없으면 고대비 이미지(이미지 B)에서 찾는다", () => {
    // 이미지 A(폭 1179)엔 라벨이 없고, 이미지 B(폭 1768, 원본 높이의 8%를 잘라낸 것)에만 라벨이 있는 경우
    const aspectRatio = 1600 / 1179; // 이미지 A의 height/width 예시값
    const yOffsetFraction = 0.08 * aspectRatio;
    const input: HeartRateInput = {
      numberWords: [word("164BPM", 124, 402, 212, 437)], // 이미지 A 기준 좌표(위 애플형과 비례 유지)
      primaryKorWords: [],
      imageWidth: 1179,
      fallbackKorWords: [word("평균심박수", 149, (0.315 - yOffsetFraction) * 1768, 449, (0.315 - yOffsetFraction) * 1768 + 45)],
      fallbackImageWidth: 1768,
      fallbackYOffsetFraction: yOffsetFraction,
    };
    expect(extractHeartRate(input)).toBe(164);
  });
});

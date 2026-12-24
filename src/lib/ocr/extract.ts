import type { OcrWord } from "./types";

/* 뒤보기(lookbehind, (?<!...))는 iOS 16.4 미만에서 문법 오류로 스크립트 전체가 멈출 수 있어
   쓰지 않습니다. "왼쪽이 숫자/콜론이 아니어야 한다"는 조건은 정규식 매치 뒤에 직접 왼쪽 글자를
   검사하는 방식으로 같은 효과를 냅니다. */
function matchesExcludingLeftBoundary(text: string, corePattern: string): RegExpExecArray[] {
  const re = new RegExp(corePattern, "g");
  const out: RegExpExecArray[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const prev = m.index > 0 ? text[m.index - 1] : "";
    if (!/[\d:]/.test(prev)) out.push(m);
  }
  return out;
}

/** 거리(km) 후보 — 예: "10.52", "3,06" */
export function extractDistanceCandidates(engText: string): number[] {
  const matches = matchesExcludingLeftBoundary(engText, "(\\d{1,2}[.,]\\d{2})(?!\\d)");
  const seen = new Set<number>();
  const out: number[] = [];
  for (const m of matches) {
    const km = parseFloat(m[1].replace(",", "."));
    if (!seen.has(km)) { seen.add(km); out.push(km); }
  }
  return out;
}

/** 콜론 시간 후보(초) — "H:MM:SS" 또는 "M:SS". 휴대폰 시계·시작 시각 같은 가짜도 섞여 들어옵니다. */
export function extractTimeCandidates(engText: string): number[] {
  const matches = matchesExcludingLeftBoundary(engText, "(?:(\\d{1,2}):)?([0-5]?\\d):([0-5]\\d)(?![\\d:])");
  const seen = new Set<number>();
  const out: number[] = [];
  for (const m of matches) {
    const h = m[1] ? parseInt(m[1], 10) : 0;
    const mi = parseInt(m[2], 10);
    const s = parseInt(m[3], 10);
    const sec = h * 3600 + mi * 60 + s;
    if (!seen.has(sec)) { seen.add(sec); out.push(sec); }
  }
  return out;
}

/** 따옴표 페이스 후보(초/km) — 예: 7'27" */
export function extractQuotePaceCandidates(engText: string): number[] {
  const re = /(\d{1,2})\s*['\u2019]\s*([0-5]\d)\s*["\u201d'\u2019]/g;
  const seen = new Set<number>();
  const out: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(engText))) {
    const sec = parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
    if (!seen.has(sec)) { seen.add(sec); out.push(sec); }
  }
  return out;
}

/** 날짜 — 실제 있는 날짜이고 미래가 아닐 때만 "YYYY-MM-DD"를 돌려줍니다. */
export function extractDate(korText: string, todayISODate: string): string | null {
  const re = /(20\d\d)\s*[년.\-/]\s*(\d{1,2})\s*[월.\-/]\s*(\d{1,2})(?!\d)/;
  const m = re.exec(korText);
  if (!m) return null;
  const y = parseInt(m[1], 10), mo = parseInt(m[2], 10), d = parseInt(m[3], 10);
  if (mo < 1 || mo > 12) return null;
  const daysInMonth = new Date(y, mo, 0).getDate();
  if (d < 1 || d > daysInMonth) return null;
  const iso = y + "-" + String(mo).padStart(2, "0") + "-" + String(d).padStart(2, "0");
  if (iso > todayISODate) return null;
  return iso;
}

export interface DistanceTime {
  km: number;
  sec: number;
}

/** 거리·시간·페이스(또는 따옴표 페이스가 없을 때만 콜론값)를 교차검산해서 유일한 조합일 때만 확정합니다. */
export function resolveDistanceAndTime(engText: string): DistanceTime | null {
  const distances = extractDistanceCandidates(engText);
  const times = extractTimeCandidates(engText);
  const quotePaces = extractQuotePaceCandidates(engText);

  const paces: { value: number; sameAsTimeValue?: number }[] = quotePaces.length
    ? quotePaces.map((v) => ({ value: v }))
    : times.filter((t) => t >= 120 && t <= 900).map((v) => ({ value: v, sameAsTimeValue: v }));

  const matched = new Map<string, DistanceTime>();
  for (const km of distances) {
    for (const sec of times) {
      for (const p of paces) {
        if (p.sameAsTimeValue !== undefined && p.sameAsTimeValue === sec) continue; // 시간과 페이스가 같은 값이면 제외
        const expected = sec / km;
        if (Math.abs(expected - p.value) <= 3) {
          matched.set(km.toFixed(2) + "|" + sec, { km, sec });
        }
      }
    }
  }
  if (matched.size !== 1) return null;
  return [...matched.values()][0];
}

const HR_NUMBER_RE = /^(\d{2,3})(?:BPM)?$/i;

function heartRateNumberCandidates(words: OcrWord[]): OcrWord[] {
  return words.filter((w) => {
    const m = HR_NUMBER_RE.exec(w.text.trim());
    if (!m) return false;
    const v = parseInt(m[1], 10);
    return v >= 60 && v <= 230;
  });
}

interface LabelPos {
  x0: number;
  y0: number;
  y1: number;
}

function yCenter(w: OcrWord, imgWidth: number, yOffsetFraction: number): number {
  return (w.y0 + w.y1) / 2 / imgWidth + yOffsetFraction;
}
function yTop(w: OcrWord, imgWidth: number, yOffsetFraction: number): number {
  return w.y0 / imgWidth + yOffsetFraction;
}
function yBottom(w: OcrWord, imgWidth: number, yOffsetFraction: number): number {
  return w.y1 / imgWidth + yOffsetFraction;
}

/* "심박"이 든 단어를 찾고, "최대"/"최고"가 붙은 건(같은 단어이든 바로 옆 단어이든) 제외합니다.
   "평균"이 세로 0.06·가로 0.2 이내에 있으면 묶어서 왼쪽 끝을 맞춥니다(한 줄/두 줄 레이아웃 모두 대응). */
function findLabelInWords(words: OcrWord[], imgWidth: number, yOffsetFraction: number): LabelPos | null {
  for (const w of words) {
    if (!w.text.includes("심박")) continue;
    if (w.text.includes("최대") || w.text.includes("최고")) continue;
    const wx = w.x0 / imgWidth;
    const wy = yCenter(w, imgWidth, yOffsetFraction);
    const nearMax = words.some((o) => {
      if (o === w || !(o.text.includes("최대") || o.text.includes("최고"))) return false;
      return Math.abs(yCenter(o, imgWidth, yOffsetFraction) - wy) < 0.06 && Math.abs(o.x0 / imgWidth - wx) < 0.2;
    });
    if (nearMax) continue;
    let x0 = wx;
    for (const o of words) {
      if (o === w || !o.text.includes("평균")) continue;
      const oy = yCenter(o, imgWidth, yOffsetFraction);
      const ox = o.x0 / imgWidth;
      if (Math.abs(oy - wy) < 0.06 && Math.abs(ox - wx) < 0.2) x0 = Math.min(x0, ox);
    }
    return { x0, y0: yTop(w, imgWidth, yOffsetFraction), y1: yBottom(w, imgWidth, yOffsetFraction) };
  }
  return null;
}

export interface HeartRateInput {
  /** 숫자 이미지(이미지 A)의 eng 결과 — 이미지 A의 kor 결과(primaryKorWords)와 같은 이미지·폭을 씁니다 */
  numberWords: OcrWord[];
  primaryKorWords: OcrWord[];
  imageWidth: number;
  /** 이미지 A에 라벨이 없을 때만 쓰는, 날짜 복구용 고대비 이미지(이미지 B)의 kor 결과 */
  fallbackKorWords?: OcrWord[];
  fallbackImageWidth?: number;
  /** 이미지 B가 원본에서 잘라낸 높이 비율(0.08) × 이미지 A의 종횡비(height/width) */
  fallbackYOffsetFraction?: number;
}

/** 평균 심박(bpm) — 후보가 정확히 하나일 때만 채웁니다(나이키는 옆 열에 케이던스가 있어 "가장 가까운 숫자"로는 오판 가능). */
export function extractHeartRate(input: HeartRateInput): number | null {
  let label = findLabelInWords(input.primaryKorWords, input.imageWidth, 0);
  if (!label && input.fallbackKorWords && input.fallbackImageWidth) {
    label = findLabelInWords(input.fallbackKorWords, input.fallbackImageWidth, input.fallbackYOffsetFraction || 0);
  }
  if (!label) return null;

  const candidates = heartRateNumberCandidates(input.numberWords).map((w) => ({
    value: parseInt(HR_NUMBER_RE.exec(w.text.trim())![1], 10),
    x0: w.x0 / input.imageWidth,
    y0: yTop(w, input.imageWidth, 0),
    y1: yBottom(w, input.imageWidth, 0),
  }));
  // 세로는 중심 거리 대신, 라벨 상자와 숫자 상자 사이의 빈 간격(겹치면 0 이하)을 봅니다 —
  // 나이키처럼 숫자가 라벨보다 위에 있고 상자가 길면 중심 거리만으로는 떨어져 보일 수 있어서.
  const matched = candidates.filter((c) => {
    if (Math.abs(c.x0 - label!.x0) >= 0.04) return false;
    const gap = Math.max(c.y0 - label!.y1, label!.y0 - c.y1);
    return gap < 0.09;
  });
  return matched.length === 1 ? matched[0].value : null;
}

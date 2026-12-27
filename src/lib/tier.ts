import { addD, inRange, iso, parseD, todayISO } from "./date";

export interface Run {
  id: string;
  date: string;
  course: string;
  km: number;
  sec: number;
  hr: number | "";
  note: string;
}

export type Gender = "m" | "f";

/* 나이 계수 출처: Alan Jones Age-Grade-Tables 2025, 첫 번째 시트, 18~99세 5km/10km. */
export const AGE_FACTOR: Record<Gender, Record<5 | 10, number[]>> = {
  m: {
    5: [0.9995,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,0.9999,0.9988,0.9965,0.993,0.9883,0.9824,0.9755,0.9685,0.9615,0.9545,0.9475,0.9405,0.9335,0.9265,0.9195,0.9125,0.9055,0.8985,0.8915,0.8845,0.8775,0.8705,0.8635,0.8565,0.8495,0.8425,0.8355,0.8285,0.8215,0.8145,0.8075,0.8005,0.7935,0.7865,0.7795,0.7725,0.7655,0.7585,0.7514,0.7436,0.7353,0.7264,0.7169,0.7068,0.696,0.6847,0.6728,0.6603,0.6472,0.6334,0.6191,0.6042,0.5887,0.5726,0.5558,0.5385,0.5206,0.5021,0.483,0.4632,0.4429,0.422,0.4005,0.3784,0.3556,0.3323,0.3084,0.2839,0.2588,0.233],
    10: [0.9818,0.9903,0.9968,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,0.9996,0.9985,0.9967,0.9942,0.9909,0.9869,0.9822,0.9767,0.9705,0.9636,0.9561,0.9486,0.9411,0.9336,0.9261,0.9186,0.9111,0.9036,0.8961,0.8886,0.8811,0.8736,0.8661,0.8586,0.8511,0.8436,0.8361,0.8286,0.8211,0.8136,0.8061,0.7986,0.7911,0.7836,0.7761,0.7686,0.7611,0.7536,0.7461,0.7386,0.7308,0.7223,0.7131,0.7033,0.6928,0.6816,0.6697,0.6572,0.644,0.6301,0.6156,0.6004,0.5845,0.568,0.5508,0.5329,0.5143,0.4951,0.4752,0.4546,0.4334,0.4115,0.3889,0.3657,0.3418,0.3172,0.2919,0.266,0.2394],
  },
  f: {
    5: [0.9953,1.0,1.0,1.0,1.0,1.0,1.0,1.0,1.0,0.9997,0.999,0.9977,0.9959,0.9936,0.9908,0.9875,0.9836,0.9793,0.9744,0.9691,0.9632,0.9568,0.9499,0.9425,0.9346,0.9262,0.9172,0.9078,0.898,0.8883,0.8786,0.8689,0.8592,0.8495,0.8398,0.8301,0.8204,0.8107,0.8009,0.7912,0.7815,0.7718,0.7621,0.7524,0.7427,0.733,0.7233,0.7136,0.7038,0.6941,0.6844,0.6747,0.665,0.6553,0.6456,0.6359,0.6262,0.6165,0.6067,0.597,0.5868,0.5758,0.564,0.5515,0.5382,0.5242,0.5094,0.4938,0.4775,0.4604,0.4426,0.424,0.4046,0.3845,0.3636,0.3419,0.3195,0.2964,0.2725,0.2478,0.2223,0.1961],
    10: [0.982,0.992,0.998,1.0,1.0,1.0,1.0,1.0,1.0,1.0,0.9998,0.9991,0.998,0.9964,0.9944,0.992,0.9891,0.9857,0.9819,0.9777,0.973,0.9679,0.9623,0.9563,0.9499,0.9429,0.9356,0.9278,0.9195,0.9109,0.9017,0.8921,0.8822,0.8723,0.8623,0.8524,0.8425,0.8325,0.8226,0.8126,0.8027,0.7928,0.7828,0.7729,0.7629,0.753,0.7431,0.7331,0.7232,0.7132,0.7033,0.6934,0.6834,0.6735,0.6635,0.6536,0.6437,0.6337,0.6234,0.6123,0.6005,0.5879,0.5745,0.5604,0.5455,0.5299,0.5135,0.4963,0.4784,0.4597,0.4403,0.4201,0.3991,0.3774,0.3549,0.3317,0.3077,0.2829,0.2574,0.2311,0.2041,0.1763],
  },
};
export const EVENT_STD: Record<Gender, Record<5 | 10, number>> = {
  m: { 5: 769, 10: 1584 },
  f: { 5: 834, 10: 1726 },
};

export const GRADES: [number, string][] = [
  [0, "브론즈 3"], [333, "브론즈 2"], [366, "브론즈 1"],
  [400, "실버 3"], [433, "실버 2"], [466, "실버 1"],
  [500, "골드 3"], [533, "골드 2"], [566, "골드 1"],
  [600, "플래티넘 3"], [633, "플래티넘 2"], [666, "플래티넘 1"],
  [700, "다이아 3"], [733, "다이아 2"], [766, "다이아 1"],
  [800, "마스터 3"], [833, "마스터 2"], [866, "마스터 1"],
  [900, "챌린저"],
];
export const FAMILIES = ["브론즈", "실버", "골드", "플래티넘", "다이아", "마스터", "챌린저"];
export const FAMILY_MIN: Record<string, number> = {
  브론즈: 0, 실버: 400, 골드: 500, 플래티넘: 600, 다이아: 700, 마스터: 800, 챌린저: 900,
};
/* 메달 디자인 시안 (기획 확정): 배경 그라디언트 a(중심)→b(가장자리), on은 그 위 글자색, ui는 앱 UI 강조색 */
export const TIER_ART: Record<string, { id: string; a: string; b: string; on: string; ui: string }> = {
  브론즈: { id: "bronze", a: "#AE6043", b: "#6E3B2A", on: "#FFFFFF", ui: "#D9A48E" },
  실버: { id: "silver", a: "#F3F5F7", b: "#AEB7C1", on: "#14161A", ui: "#D3D9DF" },
  골드: { id: "gold", a: "#FBDD78", b: "#DBA61E", on: "#14161A", ui: "#F0C23A" },
  플래티넘: { id: "platinum", a: "#26817C", b: "#07504F", on: "#FFFFFF", ui: "#8FDDD6" },
  다이아: { id: "diamond", a: "#DCE8FF", b: "#7FA4F2", on: "#14161A", ui: "#8FAEFF" },
  마스터: { id: "master", a: "#C02A50", b: "#4E0519", on: "#FFFFFF", ui: "#FF8CA5" },
  챌린저: { id: "challenger", a: "#2A3014", b: "#08090B", on: "#C6FF00", ui: "#C6FF00" },
};

export function tierImg(tier: string, step: number, size?: string): string {
  return "m/" + TIER_ART[tier].id + "-" + (tier === "챌린저" ? 1 : step) + (size ? "-" + size : "") + ".webp";
}
export function tierStep(name: string): number {
  const parts = name.split(" ");
  return parts[1] ? parseInt(parts[1], 10) : 1;
}
/* "골드 3로"가 아니라 "골드 3으로" — 3단계만 받침 있는 숫자라 으로가 붙습니다 */
export function ro(name: string): string {
  return /3$/.test(name) ? "으로" : "로";
}
/* 처음 공개될 때 "~이에요"/"~예요" — 1·3단계(일/삼, 받침 있음)는 이에요, 2단계(이)와 챌린저(저)는 예요 */
export function eyo(name: string): string {
  return /1$/.test(name) || /3$/.test(name) ? "이에요" : "예요";
}
/* 끝 숫자에 맞춘 은/는, 을/를 — 1·3단계(일/삼, 받침 있음)는 은/을, 2단계(이)와 챌린저(저)는 는/를 */
export function eun(name: string): string {
  return /1$/.test(name) || /3$/.test(name) ? "은" : "는";
}
export function eul(name: string): string {
  return /1$/.test(name) || /3$/.test(name) ? "을" : "를";
}
export function ageFactor(gender: Gender, evt: 5 | 10, age: number): number {
  age = Math.max(18, Math.min(99, Math.round(age)));
  return AGE_FACTOR[gender][evt][age - 18];
}
export interface GradeInfo {
  name: string;
  min: number;
  next: [number, string] | null;
  family: string;
}
export function gradeInfo(score: number): GradeInfo {
  let cur = GRADES[0];
  let next: [number, string] | null = null;
  for (let i = 0; i < GRADES.length; i++) {
    if (score >= GRADES[i][0]) {
      cur = GRADES[i];
      next = GRADES[i + 1] || null;
    } else break;
  }
  return { name: cur[1], min: cur[0], next, family: cur[1].split(" ")[0] };
}
export function gradeRank(name: string): number {
  for (let i = 0; i < GRADES.length; i++) if (GRADES[i][1] === name) return i;
  return -1;
}
export function hasTierProfile(tierGender?: Gender | "", tierBirthYear?: number): boolean {
  return !!(tierGender && tierBirthYear);
}
export function hasUsableRun(runs: Run[]): boolean {
  return runs.some((r) => r.km >= 4.9);
}
export interface TierScore {
  score: number;
  evt: 5 | 10;
  baseline: number;
  run: Run;
}
export function tierScoreOf(r: Run, gender: Gender, birthYear: number): TierScore | null {
  if (!(r.km >= 4.9)) return null;
  if (r.date > todayISO()) return null;
  const evt: 5 | 10 = r.km < 9.8 ? 5 : 10;
  const normSec = (r.sec / r.km) * evt;
  if (!(normSec > 0)) return null;
  const age = parseD(r.date).getFullYear() - birthYear;
  const coef = ageFactor(gender, evt, age);
  const baseline = EVENT_STD[gender][evt] / coef;
  const score = Math.floor((1000 * baseline) / normSec);
  if (score > 1000) return null;
  return { score, evt, baseline, run: r };
}
export interface ComputedTier {
  score: number;
  grade: GradeInfo;
  run: Run;
  evt: 5 | 10;
  baseline: number;
  resting: boolean;
  lastDate: string; // 점수로 치는 기록 중 가장 최근 날짜 — run.date(이 티어를 만든 기록)와는 다를 수 있음
}
export function computeTier(runs: Run[], tierGender?: Gender | "", tierBirthYear?: number): ComputedTier | null {
  if (!hasTierProfile(tierGender, tierBirthYear)) return null;
  const gender = tierGender as Gender;
  const birthYear = tierBirthYear as number;
  const scored = runs.map((r) => tierScoreOf(r, gender, birthYear)).filter((x): x is TierScore => !!x);
  if (!scored.length) return null;
  scored.sort((a, b) => (a.run.date < b.run.date ? 1 : a.run.date > b.run.date ? -1 : 0));
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  let resting = false;
  let win = scored.filter((x) => inRange(x.run.date, addD(today, -55), today));
  if (!win.length) {
    resting = true;
    const lastDate = parseD(scored[0].run.date);
    win = scored.filter((x) => inRange(x.run.date, addD(lastDate, -55), lastDate));
  }
  win.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.run.date < b.run.date ? 1 : -1));
  const best = win[0];
  return {
    score: best.score, grade: gradeInfo(best.score), run: best.run, evt: best.evt, baseline: best.baseline,
    resting, lastDate: scored[0].run.date,
  };
}
/* 지금까지 한 번이라도 찍어본 가장 높은 티어 — 56일 기간 제한 없이 전체 기록에서 계산.
   메달장은 이 값을 기준으로 채우고, 56일 창 밖으로 밀려나 현재 티어가 내려가도 줄어들지 않습니다. */
export interface MedalSlot {
  family: string;
  reached: boolean;
  step: number;
  sub: string;
}
/* "지금 티어" 라벨은 최고 기록 칸이 아니라 지금(56일 창) 티어 칸에만 붙습니다 — 휴식 중이면 아무 칸에도 안 붙습니다. */
export function medalShelf(runs: Run[], tierGender?: Gender | "", tierBirthYear?: number): MedalSlot[] {
  const best = bestEverTier(runs, tierGender, tierBirthYear);
  const bestIdx = best ? FAMILIES.indexOf(best.family) : -1;
  const bestStep = best ? tierStep(best.name) : 1;
  const cur = computeTier(runs, tierGender, tierBirthYear);
  const curIdx = cur && !cur.resting ? FAMILIES.indexOf(cur.grade.family) : -1;
  return FAMILIES.map((f, i) => {
    const reached = i <= bestIdx;
    const step = i === bestIdx ? bestStep : 1;
    const sub = i > bestIdx ? (f === "브론즈" ? "첫 5km" : `${FAMILY_MIN[f]}점부터`) : i === curIdx ? "지금 티어" : "받음";
    return { family: f, reached, step, sub };
  });
}
export function bestEverTier(runs: Run[], tierGender?: Gender | "", tierBirthYear?: number): GradeInfo | null {
  if (!hasTierProfile(tierGender, tierBirthYear)) return null;
  const gender = tierGender as Gender;
  const birthYear = tierBirthYear as number;
  const scored = runs.map((r) => tierScoreOf(r, gender, birthYear)).filter((x): x is TierScore => !!x);
  if (!scored.length) return null;
  const best = scored.reduce((a, b) => (b.score > a.score ? b : a));
  return gradeInfo(best.score);
}

export interface TierGraphDot {
  date: string;
  score: number;
  run: Run; // 캡션(날짜·거리·시간·점수) 표시용
}
export interface TierGraphLinePoint {
  date: string;
  score: number;
}
export interface TierGraphData {
  dots: TierGraphDot[]; // 점 — 각 기록 자체의 점수
  // 선 — 그날 기준 최근 56일 최고 점수를 계단식(값이 바뀐 날 수직으로 꺾임)으로 이은 구간들.
  // 56일 안에 기록이 없는 구간(쉬는 중)에서는 구간이 끊깁니다.
  segments: TierGraphLinePoint[][];
  since: string; // x축 시작(오늘로부터 6개월 전)
  today: string; // x축 끝
  start: number | null;
  current: number | null; // null이면 오늘 기준 쉬는 중(최근 56일 안에 기록 없음)
  best: number;
}
const GRAPH_DAYS = 182; // 6개월
const GRAPH_WINDOW = 55; // 56일(당일 포함) 최고 점수
/* 6개월 그래프용 데이터. 기록(점수가 있는 기록)이 2개 미만이면 null — 그래프 대신 안내 문구를 보여주세요.
   current는 오늘 기준 최근 56일 최고 점수로, 쉬는 중이 아니라면 computeTier().score와 항상 같습니다. */
export function tierGraphData(
  runs: Run[], tierGender?: Gender | "", tierBirthYear?: number, todayStr = todayISO()
): TierGraphData | null {
  if (!hasTierProfile(tierGender, tierBirthYear)) return null;
  const gender = tierGender as Gender;
  const birthYear = tierBirthYear as number;
  const scored = runs.map((r) => tierScoreOf(r, gender, birthYear)).filter((x): x is TierScore => !!x);
  if (scored.length < 2) return null;
  const today = parseD(todayStr);
  const since = addD(today, -GRAPH_DAYS);
  const sinceISO = iso(since);
  const dots = scored
    .filter((x) => inRange(x.run.date, since, today))
    .map((x) => ({ date: x.run.date, score: x.score, run: x.run }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  if (dots.length < 2) return null;

  function rollingBest(dateStr: string): number | null {
    const d = parseD(dateStr);
    const from = addD(d, -GRAPH_WINDOW);
    let best: number | null = null;
    for (const x of scored) {
      if (inRange(x.run.date, from, d) && (best === null || x.score > best)) best = x.score;
    }
    return best;
  }

  // 값이 바뀔 수 있는 날: 기록이 생긴 날, 그 기록이 56일 창을 벗어나는 날(기록일+56), 그리고 오늘
  const eventSet = new Set<string>([sinceISO, todayStr]);
  for (const x of scored) {
    if (x.run.date >= sinceISO && x.run.date <= todayStr) eventSet.add(x.run.date);
    const exitDate = iso(addD(parseD(x.run.date), GRAPH_WINDOW + 1));
    if (exitDate >= sinceISO && exitDate <= todayStr) eventSet.add(exitDate);
  }
  const eventDates = Array.from(eventSet).sort();

  const segments: TierGraphLinePoint[][] = [];
  let cur: TierGraphLinePoint[] = [];
  let lastScore: number | null = null;
  for (const date of eventDates) {
    const score = rollingBest(date);
    if (score === null) {
      // 쉬는 구간으로 들어가는 날: 직전 점수가 끝나는 지점(이탈일)까지 평평한 선으로 채움
      if (cur.length) {
        if (lastScore !== null) cur.push({ date, score: lastScore });
        segments.push(cur);
      }
      cur = [];
      lastScore = null;
      continue;
    }
    // 값이 바뀐 날만 corner로 남겨 계단 모양을 만듦. 오늘은 선이 끝까지 닿도록 값이 그대로여도 넣음.
    if (cur.length === 0 || score !== lastScore || date === todayStr) {
      cur.push({ date, score });
      lastScore = score;
    }
  }
  if (cur.length) segments.push(cur);

  const current = rollingBest(todayStr);
  const start = segments.length ? segments[0][0].score : null;

  return {
    dots,
    segments,
    since: sinceISO,
    today: todayStr,
    start,
    current,
    best: dots.reduce((m, d) => Math.max(m, d.score), 0),
  };
}

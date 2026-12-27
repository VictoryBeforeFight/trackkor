import { parseD } from "./date";
import { gradeInfo, hasTierProfile, tierScoreOf, type Gender, type GradeInfo, type Run } from "./tier";

export interface SeasonKey {
  year: number;
  num: 1 | 2 | 3 | 4; // 1~3월, 4~6월, 7~9월, 10~12월
}
export interface Season extends SeasonKey {
  key: string; // "2027-1" — 정렬·비교용
  label: string; // "2027 시즌 1"
  from: string; // ISO, 분기 첫날
  to: string; // ISO, 분기 마지막날
  score: number; // 그 기간 tierScoreOf 최고 점수
  grade: GradeInfo;
  ended: boolean; // asOf가 to보다 뒤인지(그 시즌이 끝났는지)
}

export function seasonKeyOf(dateStr: string): SeasonKey {
  const d = parseD(dateStr);
  const num = (Math.floor(d.getMonth() / 3) + 1) as 1 | 2 | 3 | 4;
  return { year: d.getFullYear(), num };
}
export function seasonKeyStr(k: SeasonKey): string {
  return `${k.year}-${k.num}`;
}
export function seasonLabel(k: SeasonKey): string {
  return `${k.year} 시즌 ${k.num}`;
}
export function seasonOrd(k: SeasonKey): number {
  return k.year * 4 + k.num;
}
export function seasonRange(k: SeasonKey): { from: string; to: string } {
  const startMonth = (k.num - 1) * 3;
  const from = new Date(k.year, startMonth, 1);
  const to = new Date(k.year, startMonth + 3, 0); // 다음 달 0일 = 이번 분기 마지막 달의 마지막 날
  return { from: isoOf(from), to: isoOf(to) };
}
function isoOf(d: Date): string {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
export function currentSeasonKey(todayStr: string): SeasonKey {
  return seasonKeyOf(todayStr);
}
/* 지금 시즌의 바로 전 시즌 — seasonSeen 마이그레이션 기본값으로 씁니다. "지금 시즌"을 기본값으로
   쓰면 지금 진행 중인 시즌을 이미 본 것으로 쳐서, 그 시즌이 끝나도 마무리 화면이 영영 안 뜨는
   버그가 생깁니다(검수에서 발견). */
export function previousSeasonKey(todayStr: string): SeasonKey {
  const cur = currentSeasonKey(todayStr);
  let num = cur.num - 1, year = cur.year;
  if (num < 1) { num = 4; year -= 1; }
  return { year, num: num as 1 | 2 | 3 | 4 };
}

/* 기록이 하나라도 있는 시즌만, 오래된 순으로. 점수 계산(tierScoreOf)은 그대로 두고
   매번 runs에서 다시 계산하는 순수 함수라 결과를 저장하지 않습니다. 미래 날짜(asOf보다
   뒤)는 빼서, 테스트에서 실제 시계와 상관없이 기준 날짜(asOf)로 재현할 수 있게 합니다. */
export function allSeasonsWithRuns(
  runs: Run[], tierGender: Gender | "" | undefined, tierBirthYear: number | undefined, asOf: string
): Season[] {
  if (!hasTierProfile(tierGender, tierBirthYear)) return [];
  const gender = tierGender as Gender;
  const birthYear = tierBirthYear as number;
  const scored = runs
    .map((r) => tierScoreOf(r, gender, birthYear))
    .filter((x): x is NonNullable<typeof x> => !!x && x.run.date <= asOf);

  const byKey = new Map<string, { k: SeasonKey; best: number }>();
  for (const x of scored) {
    const k = seasonKeyOf(x.run.date);
    const key = seasonKeyStr(k);
    const cur = byKey.get(key);
    if (!cur || x.score > cur.best) byKey.set(key, { k, best: x.score });
  }

  const seasons: Season[] = Array.from(byKey.values()).map(({ k, best }) => {
    const { from, to } = seasonRange(k);
    return { ...k, key: seasonKeyStr(k), label: seasonLabel(k), from, to, score: best, grade: gradeInfo(best), ended: to < asOf };
  });
  seasons.sort((a, b) => seasonOrd(a) - seasonOrd(b));
  return seasons;
}

/* 지금(asOf) 기준으로 가장 최근에 끝난, 기록이 있는 시즌 하나 — 마무리 화면 대상.
   끝났다는 건 asOf가 그 시즌의 마지막 날(to)보다 뒤라는 뜻(마지막 날 당일은 아직 진행 중). */
export function lastEndedSeasonWithRuns(seasons: Season[]): Season | null {
  const ended = seasons.filter((s) => s.ended);
  if (!ended.length) return null;
  return ended[ended.length - 1]; // seasons가 이미 오래된 순 정렬이라 마지막이 가장 최근
}

/* seasonSeen(마지막으로 마무리 화면을 확인한 시즌 key)보다 뒤에 끝난 시즌이 있으면 그 시즌을 반환.
   없으면(이미 다 봤거나, 끝난 시즌이 없으면) null. */
export function seasonFinaleDue(seasons: Season[], seasonSeen: string | undefined): Season | null {
  const last = lastEndedSeasonWithRuns(seasons);
  if (!last) return null;
  if (!seasonSeen) return last; // 마이그레이션 기본값이 항상 있어 실제로는 거의 없는 경로
  const [sy, sn] = seasonSeen.split("-").map(Number);
  return seasonOrd(last) > sy * 4 + sn ? last : null;
}

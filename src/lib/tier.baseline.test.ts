/**
 * d512ec8(React 전환 전 커밋)의 티어 계산 로직을 그대로 추출해 실행하고,
 * 새 tier.ts가 같은 입력에 같은 출력(점수·등급·휴식중 여부·역대 최고 티어)을 내는지 비교합니다.
 * 손으로 고른 몇 개 예시가 아니라, 무작위로 생성한 수백 개 기록 묶음으로 비교합니다.
 *
 * 비교 대상 원본은 git show로 그때그때 꺼내지 않고 __fixtures__/tier-baseline-d512ec8.js로
 * 저장소에 그대로 박아 둡니다 — 얕은 clone(그래프 전체를 안 가져오는 clone)에서는
 * git show d512ec8:index.html이 실패하기 때문입니다.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { computeTier, bestEverTier, tierScoreOf, type Run, type Gender } from "./tier";

interface OldApi {
  tierScoreOf: (r: Run, gender: Gender, birthYear: number) => unknown;
  computeTier: () => unknown;
  bestEverTier: () => unknown;
}

const FIXTURE_PATH = fileURLToPath(new URL("./__fixtures__/tier-baseline-d512ec8.js", import.meta.url));

function loadOldApi(S: { runs: Run[]; tierGender?: Gender | ""; tierBirthYear?: number }): OldApi {
  const src = readFileSync(FIXTURE_PATH, "utf8");
  const wrapped = `(function(S){\n${src}\nreturn {tierScoreOf, computeTier, bestEverTier};\n})`;
  const script = new vm.Script(wrapped, { filename: "baseline-d512ec8.js" });
  const factory = script.runInNewContext({}) as (s: unknown) => OldApi;
  return factory(S);
}

function mkRun(id: string, date: string, km: number, sec: number): Run {
  return { id, date, course: "", km, sec, hr: "", note: "" };
}

function seededRandom(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe("tier.ts는 d512ec8의 원래 계산과 일치한다", () => {
  const rand = seededRandom(20261224);
  const genders: Gender[] = ["m", "f"];

  for (let trial = 0; trial < 40; trial++) {
    it(`무작위 기록 묶음 #${trial}이 옛 코드와 같은 결과를 낸다`, () => {
      const gender = genders[trial % 2];
      const birthYear = 1930 + Math.floor(rand() * 70); // 18~99세 범위 포함
      const runCount = 1 + Math.floor(rand() * 8);
      const runs: Run[] = [];
      for (let i = 0; i < runCount; i++) {
        const daysAgo = Math.floor(rand() * 400);
        const d = new Date();
        d.setDate(d.getDate() - daysAgo);
        const date = d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
        const km = Math.round((3 + rand() * 20) * 100) / 100; // 일부는 4.9km 미만이라 제외되는 경우도 섞임
        const paceSecPerKm = 180 + rand() * 300; // 3:00~8:00/km
        const sec = Math.round(km * paceSecPerKm);
        runs.push(mkRun("r" + i, date, km, sec));
      }

      const S = { runs, tierGender: gender, tierBirthYear: birthYear };
      const old = loadOldApi(S);

      // 1) 기록별 점수
      for (const r of runs) {
        const oldScore = old.tierScoreOf(r, gender, birthYear);
        const newScore = tierScoreOf(r, gender, birthYear);
        expect(newScore).toEqual(oldScore);
      }

      // 2) 현재 티어(56일 창, 휴식 여부 포함)
      const oldComputed = old.computeTier() as { score: number; grade: { name: string }; resting: boolean } | null;
      const newComputed = computeTier(runs, gender, birthYear);
      if (oldComputed === null) {
        expect(newComputed).toBeNull();
      } else {
        expect(newComputed).not.toBeNull();
        expect(newComputed!.score).toBe(oldComputed.score);
        expect(newComputed!.grade.name).toBe(oldComputed.grade.name);
        expect(newComputed!.resting).toBe(oldComputed.resting);
      }

      // 3) 역대 최고 티어
      const oldBest = old.bestEverTier() as { name: string } | null;
      const newBest = bestEverTier(runs, gender, birthYear);
      if (oldBest === null) {
        expect(newBest).toBeNull();
      } else {
        expect(newBest).not.toBeNull();
        expect(newBest!.name).toBe(oldBest.name);
      }
    });
  }

  it("프로필이 없으면 둘 다 null", () => {
    const runs = [mkRun("a", "2026-01-01", 10, 3000)];
    expect(computeTier(runs, "", undefined)).toBeNull();
    expect(bestEverTier(runs, "", undefined)).toBeNull();
  });
});

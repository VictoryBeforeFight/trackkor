import { useEffect, useMemo, useRef, useState } from "react";
import { iso, parseD } from "../lib/date";
import { fmtTime } from "../lib/pace";
import { FAMILIES, FAMILY_MIN, TIER_ART, tierGraphData, type Gender, type GradeInfo, type Run } from "../lib/tier";

const H = 190;
const PAD_L = 52;
const PAD_R = 8;
const PAD_T = 10;
const PAD_B = 22; // 아래 월 이름 자리
const DEFAULT_W = 320; // 실제 폭을 재기 전 첫 렌더용

/* 1일이 since~today 안에 드는 달만(부분 달은 건너뜀) */
function monthTicks(sinceISO: string, todayISO_: string): { date: string; label: string }[] {
  const since = parseD(sinceISO), today = parseD(todayISO_);
  const ticks: { date: string; label: string }[] = [];
  let y = since.getFullYear(), m = since.getMonth();
  if (since.getDate() !== 1) { m++; if (m > 11) { m = 0; y++; } }
  while (true) {
    const first = new Date(y, m, 1);
    if (first > today) break;
    ticks.push({ date: iso(first), label: m + 1 + "월" });
    m++;
    if (m > 11) { m = 0; y++; }
  }
  return ticks;
}
function thinTicks(
  ticks: { date: string; label: string }[], xOf: (d: string) => number, minGap: number
): { date: string; label: string }[] {
  for (let stride = 1; stride < ticks.length; stride++) {
    const kept = ticks.filter((_, i) => i % stride === 0);
    let ok = true;
    for (let i = 1; i < kept.length; i++) {
      if (xOf(kept[i].date) - xOf(kept[i - 1].date) < minGap) { ok = false; break; }
    }
    if (ok) return kept;
  }
  return ticks.length ? [ticks[0]] : [];
}
function stepPath(points: { date: string; score: number }[], xOf: (d: string) => number, yOf: (s: number) => number): string {
  if (!points.length) return "";
  let d = "M" + xOf(points[0].date) + " " + yOf(points[0].score);
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1], p = points[i];
    d += " L" + xOf(p.date) + " " + yOf(prev.score);
    d += " L" + xOf(p.date) + " " + yOf(p.score);
  }
  return d;
}

export default function TierGraph({
  runs, tierGender, tierBirthYear, grade,
}: {
  runs: Run[];
  tierGender?: Gender | "";
  tierBirthYear?: number;
  grade: GradeInfo;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(DEFAULT_W);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width;
      if (width) setW(width);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const g = tierGraphData(runs, tierGender, tierBirthYear);
  const dots = useMemo(() => g?.dots ?? [], [g]);
  const lastDotDate = dots[dots.length - 1]?.date;
  const [selIdx, setSelIdx] = useState(dots.length ? dots.length - 1 : 0);
  useEffect(() => { setSelIdx(dots.length ? dots.length - 1 : 0); }, [lastDotDate, dots.length]);

  if (!g) return <p className="hint">기록이 두 개 이상이면 그래프가 보여요</p>;

  const since = parseD(g.since).getTime();
  const today = parseD(g.today).getTime();
  const xOf = (dateStr: string) => {
    const t = parseD(dateStr).getTime();
    const span = Math.max(1, today - since);
    return PAD_L + ((t - since) / span) * (w - PAD_L - PAD_R);
  };

  const scores = [...g.dots.map((d) => d.score), ...g.segments.flat().map((d) => d.score)];
  let lo = Math.min(...scores), hi = Math.max(...scores);
  const pad = Math.max(10, (hi - lo) * 0.15);
  lo -= pad; hi += pad;

  // 지금 티어의 시작 점수와 다음 티어의 시작 점수는 항상 세로 범위에 들어가게(챌린저는 시작 점수만)
  const famIdx = FAMILIES.indexOf(grade.family);
  const curMin = FAMILY_MIN[grade.family];
  const nextMin = famIdx >= 0 && famIdx < FAMILIES.length - 1 ? FAMILY_MIN[FAMILIES[famIdx + 1]] : null;
  lo = Math.min(lo, curMin);
  hi = Math.max(hi, nextMin ?? curMin);
  if (hi - lo < 40) { const mid = (hi + lo) / 2; lo = mid - 20; hi = mid + 20; }

  const yOf = (score: number) => PAD_T + (1 - (score - lo) / (hi - lo)) * (H - PAD_T - PAD_B);

  const boundaries = FAMILIES
    .map((f) => ({ name: f, min: FAMILY_MIN[f] }))
    .filter((b) => b.min >= lo && b.min <= hi);

  const ticksAll = monthTicks(g.since, g.today);
  const ticks = thinTicks(ticksAll, xOf, 30);

  const restingNow = g.current === null;
  const summary = restingNow
    ? `최근 6개월 점수 그래프. 시작 ${g.start}점, 지금 쉬는 중, 최고 ${g.best}점.`
    : `최근 6개월 점수 그래프. 시작 ${g.start}점, 지금 ${g.current}점, 최고 ${g.best}점.`;

  function pickNearest(clientX: number, rect: DOMRect) {
    const x = clientX - rect.left; // svg 폭(w)과 rect 폭이 1:1이라 scale 보정이 필요 없음
    let bestI = 0, bestD = Infinity;
    dots.forEach((d, i) => {
      const dx = Math.abs(xOf(d.date) - x);
      if (dx < bestD) { bestD = dx; bestI = i; }
    });
    setSelIdx(bestI);
  }

  const sel = dots[Math.min(selIdx, dots.length - 1)];
  const dd = parseD(sel.date);
  const caption = `${dd.getMonth() + 1}.${dd.getDate()} · ${sel.run.km.toFixed(2)}km · ${fmtTime(sel.run.sec)} · ${sel.score}점`;
  const lineColor = `var(--tier-line-${TIER_ART[grade.family].id})`;

  return (
    <div className="tiergraph" ref={wrapRef}>
      <svg
        viewBox={`0 0 ${w} ${H}`} width={w} height={H} role="img" aria-label={summary}
        tabIndex={0} style={{ cursor: "pointer", touchAction: "manipulation" }}
        onPointerDown={(e) => pickNearest(e.clientX, e.currentTarget.getBoundingClientRect())}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") { setSelIdx((i) => Math.max(0, i - 1)); e.preventDefault(); }
          else if (e.key === "ArrowRight") { setSelIdx((i) => Math.min(dots.length - 1, i + 1)); e.preventDefault(); }
        }}
      >
        {boundaries.map((b) => {
          const y = yOf(b.min);
          return (
            <g key={b.name}>
              <line x1={PAD_L} x2={w - PAD_R} y1={y} y2={y} stroke="var(--line)" strokeWidth={1} />
              <text x={0} y={y + 4} fontSize={13} fill="var(--faint)">{b.name}</text>
            </g>
          );
        })}
        {ticks.map((t) => (
          <text key={t.date} x={xOf(t.date)} y={H - 6} fontSize={13} fill="var(--faint)" textAnchor="middle">
            {t.label}
          </text>
        ))}
        {g.segments.map((seg, i) => (
          <path key={i} d={stepPath(seg, xOf, yOf)} fill="none" stroke={lineColor} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
        ))}
        {dots.map((d, i) => (
          <circle key={i} cx={xOf(d.date)} cy={yOf(d.score)} r={i === selIdx ? 6 : 4} fill="var(--fg)" />
        ))}
      </svg>
      <p className="tiergraph-cap" aria-live="polite">{caption}</p>
    </div>
  );
}

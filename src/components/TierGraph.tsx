import { parseD } from "../lib/date";
import { FAMILIES, FAMILY_MIN, tierGraphData, type Gender, type Run } from "../lib/tier";

const W = 320;
const H = 190;
const PAD_L = 34;
const PAD_R = 8;
const PAD_T = 10;
const PAD_B = 8;

export default function TierGraph({
  runs, tierGender, tierBirthYear, lineColor,
}: {
  runs: Run[];
  tierGender?: Gender | "";
  tierBirthYear?: number;
  lineColor: string;
}) {
  const g = tierGraphData(runs, tierGender, tierBirthYear);
  if (!g) return <p className="hint">기록이 두 개 이상이면 그래프가 보여요</p>;

  const since = parseD(g.since).getTime();
  const today = parseD(g.today).getTime();
  const xOf = (dateStr: string) => {
    const t = parseD(dateStr).getTime();
    const span = Math.max(1, today - since);
    return PAD_L + ((t - since) / span) * (W - PAD_L - PAD_R);
  };

  const scores = [...g.dots.map((d) => d.score), ...g.line.map((d) => d.score)];
  let lo = Math.min(...scores), hi = Math.max(...scores);
  const pad = Math.max(10, (hi - lo) * 0.15);
  lo -= pad; hi += pad;
  if (hi - lo < 40) { const mid = (hi + lo) / 2; lo = mid - 20; hi = mid + 20; }
  const yOf = (score: number) => PAD_T + (1 - (score - lo) / (hi - lo)) * (H - PAD_T - PAD_B);

  const boundaries = FAMILIES
    .map((f) => ({ name: f, min: FAMILY_MIN[f] }))
    .filter((b) => b.min > lo && b.min < hi);

  const linePath = g.line.map((p, i) => (i === 0 ? "M" : "L") + xOf(p.date) + " " + yOf(p.score)).join(" ");

  return (
    <>
      <svg
        viewBox={`0 0 ${W} ${H}`} width="100%" height={H} role="img"
        aria-label={`최근 6개월 점수 그래프. 시작 ${g.start}점, 지금 ${g.current}점, 최고 ${g.best}점.`}
      >
        {boundaries.map((b) => {
          const y = yOf(b.min);
          return (
            <g key={b.name}>
              <line x1={PAD_L} x2={W - PAD_R} y1={y} y2={y} stroke="var(--line)" strokeWidth={1} />
              <text x={0} y={y + 4} fontSize={13} fill="var(--faint)">{b.name}</text>
            </g>
          );
        })}
        <path d={linePath} fill="none" stroke={lineColor} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" />
        {g.dots.map((d, i) => (
          <circle key={i} cx={xOf(d.date)} cy={yOf(d.score)} r={4} fill="var(--fg)" />
        ))}
      </svg>
    </>
  );
}

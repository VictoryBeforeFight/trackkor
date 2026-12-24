import type { ReactNode } from "react";
import { addD, DOW, inRange, parseD } from "../lib/date";
import { avgPace, diffWord, fmtPace, fmtTime, paceSec } from "../lib/pace";
import { gradeInfo, hasTierProfile, tierScoreOf } from "../lib/tier";
import { eligible, SB_ON } from "../lib/supabase";
import { useApp } from "../state/AppContext";
import Sheet from "../components/Sheet";

export default function DetailSheet({ id }: { id: string }) {
  const { S, CO, coName, courseSlug, closeSheet, openSheet, startSubmit } = useApp();
  const r = S.runs.find((x) => x.id === id);
  if (!r) { closeSheet(); return null; }
  const d = parseD(r.date);
  const same = S.runs
    .filter((x) => x.id !== r.id && x.course === r.course && x.date < r.date)
    .sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  const tips: ReactNode[] = [];
  if (same) {
    const diff = paceSec(same) - paceSec(r);
    tips.push(
      Math.abs(diff) < 3
        ? "같은 코스 직전 러닝과 페이스가 거의 같아요."
        : <>같은 코스 직전보다 <b className="num">{diffWord(diff)}</b> {diff > 0 ? "빨라요" : "느려요"}.</>
    );
  }
  const thirty = S.runs.filter((x) => inRange(x.date, addD(new Date(), -30), new Date()));
  const ap = avgPace(thirty);
  if (ap && thirty.length > 1) {
    const g = ap - paceSec(r);
    tips.push(<>최근 30일 평균 페이스({fmtPace(ap)}/km)보다 <b className="num">{diffWord(g)}</b> {g > 0 ? "빨랐어요" : "느렸어요"}.</>);
  }
  if (r.hr) tips.push(`평균 심박 ${r.hr}bpm으로 달렸어요.`);
  if (!tips.length) tips.push("같은 코스를 한 번 더 달리면 기록이 줄었는지 비교해 드릴게요.");

  let tierLine: ReactNode = null;
  if (hasTierProfile(S.tierGender, S.tierBirthYear)) {
    const ts = tierScoreOf(r, S.tierGender as "m" | "f", S.tierBirthYear as number);
    if (ts) {
      const gi = gradeInfo(ts.score);
      tierLine = <div className="tip flat">이 기록은 {gi.name} 수준이에요 · {ts.score}점</div>;
    }
  }

  let rank: ReactNode = null;
  if (S.submitted[r.id] && S.submitted[r.id][courseSlug()]) {
    rank = <div className="tip flat">이 기록은 {coName()} 랭킹에 올렸어요.</div>;
  } else if (SB_ON && eligible(r, CO)) {
    rank = (
      <>
        <div style={{ height: 16 }} />
        <button className="btn" type="button" onClick={() => startSubmit(r.id)}>
          {coName()} 랭킹에 올리기
        </button>
      </>
    );
  }

  return (
    <Sheet>
      <h2>{r.course || "러닝"}</h2>
      <p className="meta">{r.date} ({DOW[d.getDay()]})</p>
      <div className="card">
        <div className="stats">
          <div className="stat"><b>{r.km.toFixed(2)}</b><span>거리 km</span></div>
          <div className="stat"><b>{fmtTime(r.sec)}</b><span>시간</span></div>
          <div className="stat"><b>{fmtPace(paceSec(r))}</b><span>페이스 /km</span></div>
          {r.hr && <div className="stat"><b>{r.hr}</b><span>심박 bpm</span></div>}
        </div>
      </div>
      {tierLine}
      {tips.map((t, i) => <div className="tip" key={i}>{t}</div>)}
      {r.note && <div className="tip flat">{r.note}</div>}
      {rank}
      <div style={{ height: 16 }} />
      <button className="btn ghost sm" type="button" onClick={() => openSheet({ type: "add", run: r })}>수정하기</button>
    </Sheet>
  );
}

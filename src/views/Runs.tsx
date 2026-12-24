import { parseD } from "../lib/date";
import { diffWord, fmtPace, paceSec, sumKm } from "../lib/pace";
import { sorted } from "../lib/runs";
import { useApp } from "../state/AppContext";
import RunRow from "../components/RunRow";
import SeedBanner from "../components/SeedBanner";

function MyBestByCourse() {
  const { S, mutateS } = useApp();
  const courses: Record<string, typeof S.runs> = {};
  S.runs.forEach((r) => {
    const c = r.course || "기타";
    (courses[c] = courses[c] || []).push(r);
  });
  const names = Object.keys(courses).sort((a, b) => courses[b].length - courses[a].length);
  if (!names.length) return null;
  const cur = S.bestTab && courses[S.bestTab] ? S.bestTab : names[0];
  const list = courses[cur].slice().sort((a, b) => paceSec(a) - paceSec(b));
  const best = list[0];
  const worst = list[list.length - 1];
  return (
    <>
      <p className="hint" style={{ marginBottom: 8 }}>코스별 내 최고 기록</p>
      <div className="seg">
        {names.map((n) => (
          <button key={n} type="button" aria-pressed={n === cur} onClick={() => mutateS((s) => { s.bestTab = n; })}>{n}</button>
        ))}
      </div>
      <ul className="rank">
        {list.map((r, i) => {
          const d = parseD(r.date);
          return (
            <li key={r.id} className={i === 0 ? "best" : undefined}>
              <b className="n">{i + 1}</b>
              <span className="nm">{r.km.toFixed(2)}km<span className="dt">{d.getMonth() + 1}.{d.getDate()}</span></span>
              <span className="tm">{fmtPace(paceSec(r))}/km</span>
            </li>
          );
        })}
      </ul>
      {list.length > 1 && (
        <div className="tip">가장 빠른 날과 가장 느린 날의 페이스 차이는 <b className="num">{diffWord(paceSec(worst) - paceSec(best))}</b>예요.</div>
      )}
      <div style={{ height: 16 }} />
    </>
  );
}

export default function Runs() {
  const { S, openSheet } = useApp();
  const all = sorted(S.runs);
  return (
    <>
      <SeedBanner />
      <h1 className="view">기록</h1>
      <p className="sub">총 {all.length}개 · {sumKm(all).toFixed(1)}km</p>
      <div className="row2" style={{ marginBottom: 14 }}>
        <button className="btn sm" type="button" onClick={() => openSheet({ type: "add" })}>{all.length ? "기록 추가" : "첫 기록 넣기"}</button>
        <button className="btn sm ghost" type="button" onClick={() => openSheet({ type: "data" })}>{all.length ? "내보내기·불러오기" : "파일에서 불러오기"}</button>
      </div>
      {all.length ? (
        <>
          <MyBestByCourse />
          <div className="runs">{all.map((r) => <RunRow key={r.id} r={r} />)}</div>
        </>
      ) : (
        <div className="empty"><b>아직 기록이 없어요</b>운동 앱 화면을 캡처하거나 직접 넣어 보세요.</div>
      )}
    </>
  );
}

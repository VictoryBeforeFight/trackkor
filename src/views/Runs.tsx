import { sumKm } from "../lib/pace";
import { sorted } from "../lib/runs";
import { useApp } from "../state/AppContext";
import RunRow from "../components/RunRow";
import SeedBanner from "../components/SeedBanner";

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
        <div className="runs">{all.map((r) => <RunRow key={r.id} r={r} />)}</div>
      ) : (
        <div className="empty"><b>아직 기록이 없어요</b>운동 앱 화면을 캡처하거나 직접 넣어 보세요.</div>
      )}
    </>
  );
}

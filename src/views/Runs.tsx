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
        <button className="btn sm" type="button" onClick={() => openSheet({ type: "add" })}>기록 추가</button>
        <button className="btn sm ghost" type="button" onClick={() => openSheet({ type: "data" })}>내보내기·불러오기</button>
      </div>
      {all.length ? (
        <div className="runs">{all.map((r) => <RunRow key={r.id} r={r} />)}</div>
      ) : (
        <div className="empty"><b>기록이 비어 있어요</b>날짜, 코스, 거리, 시간만 넣으면 돼요.</div>
      )}
    </>
  );
}

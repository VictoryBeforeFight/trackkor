import { fmtTime } from "../lib/pace";
import type { BoardRow } from "../lib/supabase";
import { useApp } from "../state/AppContext";
import Sheet from "../components/Sheet";

export default function ResultSheet({ rec }: { rec: BoardRow }) {
  const { BOARD, coName, closeSheet } = useApp();
  const rows = BOARD || [];
  const idx = rows.findIndex((x) => x.id === rec.id);
  const head = idx >= 0 ? (
    <div className="pct"><b>상위 {Math.max(1, Math.round(((idx + 1) / rows.length) * 100))}%</b><span>전체 {rows.length}명 중 {idx + 1}위</span></div>
  ) : (
    <div className="pct"><b>{fmtTime(rec.normalized_s)}</b><span>환산 기록</span></div>
  );
  return (
    <Sheet>
      <h2>올라갔어요</h2>
      <p className="meta">{coName()} · 환산 {fmtTime(rec.normalized_s)} (실측 {(rec.distance_m / 1000).toFixed(2)}km {fmtTime(rec.duration_s)})</p>
      {head}
      <button className="btn ghost sm" type="button" onClick={() => closeSheet()}>랭킹 보기</button>
    </Sheet>
  );
}

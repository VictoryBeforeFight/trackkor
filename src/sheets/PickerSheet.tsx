import { DOW, parseD } from "../lib/date";
import { fmtTime } from "../lib/pace";
import { cHi, cLo, eligibleRuns, normalized } from "../lib/supabase";
import { sorted } from "../lib/runs";
import { useApp } from "../state/AppContext";
import Sheet from "../components/Sheet";

export default function PickerSheet() {
  const { S, CO, courseSlug, coName, coKm, closeSheet, openSheet } = useApp();
  const lo = (cLo(CO) / 1000).toFixed(1);
  const hi = (cHi(CO) / 1000).toFixed(1);
  const list = eligibleRuns(sorted(S.runs), CO, courseSlug(), S.submitted) as typeof S.runs;

  if (!list.length) {
    return (
      <Sheet>
        <h2>올릴 기록 고르기</h2>
        <p className="meta">{coName()}은 {lo}~{hi}km 기록만 올릴 수 있어요.</p>
        <div className="empty"><b>올릴 수 있는 기록이 없어요</b>한 바퀴({coKm().toFixed(1)}km쯤) 뛴 기록을 먼저 추가해 주세요. 이미 올린 기록은 여기 안 보여요.</div>
        <div style={{ height: 14 }} />
        <button className="btn" type="button" onClick={() => { closeSheet(); openSheet({ type: "add" }); }}>기록 추가하기</button>
      </Sheet>
    );
  }

  return (
    <Sheet>
      <h2>올릴 기록 고르기</h2>
      <p className="meta">{lo}~{hi}km 기록만 보여요 · 환산 기록으로 줄을 세워요</p>
      <div className="runs">
        {list.map((r) => {
          const d = parseD(r.date);
          return (
            <button key={r.id} className="run" type="button" onClick={() => openSheet({ type: "submit", id: r.id })}>
              <span className="d"><b>{d.getMonth() + 1}.{d.getDate()}</b><span>{DOW[d.getDay()]}</span></span>
              <span className="m"><b>{r.course || "러닝"}</b><span>{fmtTime(r.sec)} · 환산 {fmtTime(normalized(Math.round(r.km * 1000), r.sec, CO?.official_distance_m))}</span></span>
              <span className="k"><b>{r.km.toFixed(2)}</b><span>km</span></span>
            </button>
          );
        })}
      </div>
    </Sheet>
  );
}

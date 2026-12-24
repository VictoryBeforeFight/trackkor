import { DOW, parseD } from "../lib/date";
import { fmtPace, fmtTime, paceSec } from "../lib/pace";
import { isPB } from "../lib/runs";
import type { Run } from "../lib/tier";
import { useApp } from "../state/AppContext";

export default function RunRow({ r }: { r: Run }) {
  const { S, openSheet } = useApp();
  const d = parseD(r.date);
  const pb = isPB(r, S.runs);
  const submitted = !!S.submitted[r.id];
  return (
    <button className="run" type="button" onClick={() => openSheet({ type: "detail", id: r.id })}>
      <span className="d"><b>{d.getMonth() + 1}.{d.getDate()}</b><span>{DOW[d.getDay()]}</span></span>
      <span className="m">
        <b>
          {r.course || "러닝"}
          {pb && <span className="pb">BEST</span>}
          {submitted && <span className="up">랭킹</span>}
        </b>
        <span>{fmtTime(r.sec)} · {fmtPace(paceSec(r))}/km</span>
      </span>
      <span className="k"><b>{r.km.toFixed(2)}</b><span>km</span></span>
    </button>
  );
}

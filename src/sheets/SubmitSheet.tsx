import { useEffect, useRef, useState } from "react";
import { todayISO } from "../lib/date";
import { fmtTime } from "../lib/pace";
import { cHi, cLo, normalized, SOURCES, submitRecord } from "../lib/supabase";
import { useApp } from "../state/AppContext";
import Sheet from "../components/Sheet";

export default function SubmitSheet({ id }: { id: string }) {
  const { S, A, CO, courseSlug, coName, coKm, mutateS, closeSheet, openSheet, afterRank } = useApp();
  const r = S.runs.find((x) => x.id === id);
  const sKm = useRef<HTMLInputElement>(null);
  const sM = useRef<HTMLInputElement>(null);
  const sS = useRef<HTMLInputElement>(null);
  const sDate = useRef<HTMLInputElement>(null);
  const sSrc = useRef<HTMLSelectElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [prev, setPrev] = useState(() =>
    r ? `${coKm().toFixed(1)}km 환산 기록 ${fmtTime(normalized(Math.round(r.km * 1000), r.sec, CO?.official_distance_m))} · 실측 ${r.km.toFixed(2)}km ${fmtTime(r.sec)}` : ""
  );

  useEffect(() => {
    if (!r) closeSheet();
  }, [r, closeSheet]);

  if (!r) return null;

  const m0 = Math.floor(r.sec / 60);
  const s0 = r.sec % 60;

  function previewNorm() {
    const km = parseFloat(sKm.current?.value || "");
    const sec = (+(sM.current?.value || 0) || 0) * 60 + (+(sS.current?.value || 0) || 0);
    if (!(km > 0) || !(sec > 0)) { setPrev(`${coKm().toFixed(1)}km 환산 기록이 여기 표시돼요.`); return; }
    const n = normalized(Math.round(km * 1000), sec, CO?.official_distance_m);
    setPrev(`${coKm().toFixed(1)}km 환산 기록 ${fmtTime(n)} · 실측 ${km.toFixed(2)}km ${fmtTime(sec)}`);
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!r) return;
    setErr(null);
    const km = parseFloat(sKm.current!.value);
    const sec = (+(sM.current?.value || 0) || 0) * 60 + (+(sS.current?.value || 0) || 0);
    const dateV = sDate.current!.value;
    if (!(km > 0)) { setErr("거리를 입력해 주세요."); return; }
    if (!(sec > 0)) { setErr("완주 시간을 입력해 주세요."); return; }
    const dm = Math.round(km * 1000);
    if (dm < cLo(CO) || dm > cHi(CO)) {
      setErr(`${coName()}은 ${(cLo(CO) / 1000).toFixed(1)}~${(cHi(CO) / 1000).toFixed(1)}km 기록만 올릴 수 있어요. 한 바퀴를 다 도셨나요?`);
      return;
    }
    if (dateV > todayISO()) { setErr("아직 오지 않은 날짜예요."); return; }
    if (normalized(dm, sec, CO?.official_distance_m) < 1500) { setErr("기록을 다시 확인해 주세요."); return; }

    setSending(true);
    const edited = dm !== Math.round(r.km * 1000) || sec !== r.sec || dateV !== r.date;
    const runId = r.id;
    submitRecord(A, CO!, runId, { distance_m: dm, duration_s: sec, ran_at: dateV, source: sSrc.current!.value, was_edited: edited })
      .then((rows) => {
        mutateS((s) => {
          s.submitted[runId] = s.submitted[runId] || {};
          s.submitted[runId][courseSlug()] = true;
          s.bestMode = "rank";
        });
        const rec = (rows && rows[0]) || null;
        afterRank();
        if (rec) openSheet({ type: "result", rec });
        else closeSheet();
      })
      .catch((x: Error) => {
        setErr(x.message);
        setSending(false);
      });
  }

  return (
    <Sheet>
      <h2>{coName()} 랭킹에 올리기</h2>
      <p className="meta">{coName()} · 공식 {coKm().toFixed(1)}km · {(CO && CO.start_point) || ""}</p>
      <form onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="sKm">실제로 뛴 거리 (km)</label>
          <input ref={sKm} id="sKm" type="number" step="0.01" inputMode="decimal" defaultValue={r.km.toFixed(2)} required onChange={previewNorm} />
          <p className="hint">{(cLo(CO) / 1000).toFixed(1)}~{(cHi(CO) / 1000).toFixed(1)}km까지 올릴 수 있어요</p>
        </div>
        <div className="field">
          <label htmlFor="sM">완주 시간</label>
          <div className="trio">
            <input ref={sM} id="sM" type="number" min={0} max={179} inputMode="numeric" defaultValue={m0} aria-label="분" onChange={previewNorm} /><em>분</em>
            <input ref={sS} id="sS" type="number" min={0} max={59} inputMode="numeric" defaultValue={s0} aria-label="초" onChange={previewNorm} /><em>초</em>
          </div>
        </div>
        <div className="field">
          <label htmlFor="sDate">뛴 날짜</label>
          <input ref={sDate} id="sDate" type="date" defaultValue={r.date} required />
        </div>
        <div className="field">
          <label htmlFor="sSrc">기록을 어디서 재셨어요?</label>
          <select ref={sSrc} id="sSrc" defaultValue={SOURCES[0][0]}>
            {SOURCES.map(([v, label]) => <option value={v} key={v}>{label}</option>)}
          </select>
        </div>
        <div className="tip flat" id="sPrev">{prev}</div>
        <div style={{ height: 14 }} />
        <p className="err" hidden={!err}>{err}</p>
        <button className="btn" type="submit" disabled={sending}>{sending ? "올리는 중…" : "올리기"}</button>
      </form>
    </Sheet>
  );
}

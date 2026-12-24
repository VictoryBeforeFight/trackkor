import { useRef, useState } from "react";
import { todayISO } from "../lib/date";
import { uid, useApp } from "../state/AppContext";
import { computeTier, type Run } from "../lib/tier";
import Sheet from "../components/Sheet";

export default function AddForm({ run }: { run?: Run }) {
  const { S, COURSES, mutateS, closeSheet, maybeShowTierUp } = useApp();
  const r = run || ({} as Partial<Run>);
  const sec0 = r.sec || 0;
  const h0 = Math.floor(sec0 / 3600);
  const m0 = Math.floor((sec0 % 3600) / 60);
  const s0 = sec0 % 60;

  const fDate = useRef<HTMLInputElement>(null);
  const fCourse = useRef<HTMLInputElement>(null);
  const fKm = useRef<HTMLInputElement>(null);
  const fH = useRef<HTMLInputElement>(null);
  const fM = useRef<HTMLInputElement>(null);
  const fS = useRef<HTMLInputElement>(null);
  const fHr = useRef<HTMLInputElement>(null);
  const fNote = useRef<HTMLTextAreaElement>(null);
  const [err, setErr] = useState<string | null>(null);

  const courseNames = Array.from(new Set(S.runs.filter((x) => x.course).map((x) => x.course)));

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const km = parseFloat(fKm.current!.value);
    const sec = (+fH.current!.value! || 0) * 3600 + (+fM.current!.value! || 0) * 60 + (+fS.current!.value! || 0);
    if (!(km > 0)) { setErr("거리를 입력해 주세요."); return; }
    if (!(sec > 0)) { setErr("시간을 입력해 주세요."); return; }
    const ps = sec / km;
    if (ps < 120) { setErr("페이스가 2:00/km보다 빨라요. 거리나 시간을 확인해 주세요."); return; }
    setErr(null);
    const obj: Run = {
      id: r.id || uid(),
      date: fDate.current!.value || todayISO(),
      course: fCourse.current!.value.trim(),
      km: Math.round(km * 100) / 100,
      sec,
      hr: (+fHr.current!.value! || "") as number | "",
      note: fNote.current!.value.trim(),
    };
    const beforeTier = computeTier(S.runs, S.tierGender, S.tierBirthYear);
    mutateS((s) => {
      if (r.id) s.runs = s.runs.map((x) => (x.id === r.id ? obj : x));
      else {
        s.runs.push(obj);
        s.seeded = false;
      }
    });
    closeSheet();
    maybeShowTierUp(beforeTier);
  }

  return (
    <Sheet>
      <h2>{r.id ? "기록 수정" : "기록 추가"}</h2>
      <p className="meta">거리와 시간만 넣으면 페이스는 자동으로 계산해요.</p>
      {r.id && S.submitted[r.id] && (
        <>
          <div className="tip bad">랭킹에 올린 기록이에요. 여기서 고쳐도 랭킹 기록은 바뀌지 않아요.</div>
          <div style={{ height: 12 }} />
        </>
      )}
      <form onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="fDate">날짜</label>
          <input ref={fDate} id="fDate" type="date" defaultValue={r.date || todayISO()} required />
        </div>
        <div className="field">
          <label htmlFor="fCourse">코스</label>
          <input ref={fCourse} id="fCourse" list="courseList" placeholder="예: 탄천, 한강" defaultValue={r.course || ""} />
          <datalist id="courseList">
            {courseNames.map((c) => <option value={c} key={c} />)}
            <option value="한강" /><option value="탄천" /><option value="올림픽공원" /><option value="트레드밀" />
            {(COURSES || []).map((c) => <option value={c.name} key={c.id} />)}
          </datalist>
        </div>
        <div className="field">
          <label htmlFor="fKm">거리 (km)</label>
          <input ref={fKm} id="fKm" type="number" step="0.01" min="0.1" max="300" inputMode="decimal" defaultValue={r.km || ""} required />
        </div>
        <div className="field">
          <label htmlFor="fH">시간</label>
          <div className="trio">
            <input ref={fH} id="fH" type="number" min="0" max="23" inputMode="numeric" defaultValue={h0} aria-label="시" /><em>시</em>
            <input ref={fM} id="fM" type="number" min="0" max="59" inputMode="numeric" defaultValue={m0} aria-label="분" /><em>분</em>
            <input ref={fS} id="fS" type="number" min="0" max="59" inputMode="numeric" defaultValue={s0} aria-label="초" /><em>초</em>
          </div>
        </div>
        <div className="field">
          <label htmlFor="fHr">평균 심박 (선택)</label>
          <input ref={fHr} id="fHr" type="number" min="60" max="230" inputMode="numeric" defaultValue={r.hr || ""} />
        </div>
        <div className="field">
          <label htmlFor="fNote">메모 (선택)</label>
          <textarea ref={fNote} id="fNote" defaultValue={r.note || ""} />
        </div>
        <p className="err" hidden={!err}>{err}</p>
        <button className="btn" type="submit">저장</button>
        {r.id && (
          <>
            <div style={{ height: 8 }} />
            <button
              className="btn ghost sm" type="button"
              onClick={() => { mutateS((s) => { s.runs = s.runs.filter((x) => x.id !== r.id); }); closeSheet(); }}
            >이 기록 삭제</button>
          </>
        )}
      </form>
    </Sheet>
  );
}

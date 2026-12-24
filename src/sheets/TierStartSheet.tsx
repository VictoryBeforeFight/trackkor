import { useRef, useState } from "react";
import { todayISO } from "../lib/date";
import { computeTier, hasUsableRun, type Gender } from "../lib/tier";
import { uid, useApp } from "../state/AppContext";
import Sheet from "../components/Sheet";

export default function TierStartSheet() {
  const { S, mutateS, closeSheet, maybeShowTierUp } = useApp();
  const needRun = !hasUsableRun(S.runs);
  const [sex, setSex] = useState<Gender | "">(S.tierGender || "");
  const year = useRef<HTMLInputElement>(null);
  const tsKm = useRef<HTMLInputElement>(null);
  const tsH = useRef<HTMLInputElement>(null);
  const tsM = useRef<HTMLInputElement>(null);
  const tsS = useRef<HTMLInputElement>(null);
  const tsDate = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState<string | null>(null);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const nowY = new Date().getFullYear();
    const yearV = +(year.current?.value || "");
    if (sex !== "m" && sex !== "f") { setErr("성별을 선택해 주세요."); return; }
    if (!(yearV >= nowY - 99 && yearV <= nowY - 18)) { setErr("18세부터 99세까지 측정할 수 있어요."); return; }

    let newRun = null as null | { id: string; date: string; course: string; km: number; sec: number; hr: ""; note: "" };
    if (needRun) {
      const tKm = parseFloat(tsKm.current?.value || "");
      const tSec = (+(tsH.current?.value || 0) || 0) * 3600 + (+(tsM.current?.value || 0) || 0) * 60 + (+(tsS.current?.value || 0) || 0);
      if (!(tKm >= 4.9)) { setErr("5km 이상 기록을 넣어 주세요."); return; }
      if (!(tSec > 0)) { setErr("시간을 입력해 주세요."); return; }
      if (tSec / tKm < 120) { setErr("페이스가 2:00/km보다 빨라요. 거리나 시간을 확인해 주세요."); return; }
      const tDate = tsDate.current?.value || todayISO();
      if (tDate > todayISO()) { setErr("아직 오지 않은 날짜예요."); return; }
      newRun = { id: uid(), date: tDate, course: "", km: Math.round(tKm * 100) / 100, sec: tSec, hr: "", note: "" };
    }
    setErr(null);
    const beforeTier = computeTier(S.runs, S.tierGender, S.tierBirthYear);
    mutateS((s) => {
      s.tierGender = sex;
      s.tierBirthYear = yearV;
      if (newRun) {
        s.runs.push(newRun);
        s.seeded = false;
      }
    });
    closeSheet();
    maybeShowTierUp(beforeTier);
  }

  return (
    <Sheet>
      <h2>티어 확인하기</h2>
      <p className="meta">많이 뛴 거 말고, 진짜 실력은 몇 티어?</p>
      <form onSubmit={onSubmit}>
        <div className="field">
          <label>성별</label>
          <div className="row2">
            <button type="button" className={"btn sm" + (sex === "m" ? "" : " ghost")} onClick={() => setSex("m")}>남성</button>
            <button type="button" className={"btn sm" + (sex === "f" ? "" : " ghost")} onClick={() => setSex("f")}>여성</button>
          </div>
        </div>
        <div className="field">
          <label htmlFor="tsYear">출생 연도</label>
          <input ref={year} id="tsYear" type="number" inputMode="numeric" placeholder="1996" defaultValue={S.tierBirthYear || ""} />
        </div>
        <p className="hint">성별과 출생 연도는 이 브라우저에만 저장돼요.</p>
        {needRun && (
          <>
            <div className="field">
              <label htmlFor="tsKm">거리 (km)</label>
              <input ref={tsKm} id="tsKm" type="number" step="0.01" min={4.9} inputMode="decimal" placeholder="5.00" />
            </div>
            <div className="field">
              <label>시간</label>
              <div className="trio">
                <input ref={tsH} id="tsH" type="number" min={0} max={23} inputMode="numeric" defaultValue={0} aria-label="시" /><em>시</em>
                <input ref={tsM} id="tsM" type="number" min={0} max={59} inputMode="numeric" aria-label="분" /><em>분</em>
                <input ref={tsS} id="tsS" type="number" min={0} max={59} inputMode="numeric" defaultValue={0} aria-label="초" /><em>초</em>
              </div>
            </div>
            <div className="field">
              <label htmlFor="tsDate">날짜</label>
              <input ref={tsDate} id="tsDate" type="date" defaultValue={todayISO()} />
            </div>
          </>
        )}
        <p className="err" hidden={!err}>{err}</p>
        <button className="btn" type="submit">내 티어 보기</button>
      </form>
    </Sheet>
  );
}

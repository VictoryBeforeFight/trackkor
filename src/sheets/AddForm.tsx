import { useEffect, useRef, useState } from "react";
import { todayISO } from "../lib/date";
import { uid, useApp } from "../state/AppContext";
import { computeTier, type Run } from "../lib/tier";
import Sheet from "../components/Sheet";
import { CaptureCancelled, startCapture, type CaptureHandle } from "../lib/ocr/capture";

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
  const fileInput = useRef<HTMLInputElement>(null);
  const captureHandle = useRef<CaptureHandle | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [captureWarn, setCaptureWarn] = useState<string | null>(null);
  const [captureTip, setCaptureTip] = useState<string | null>(null);
  const [dateUncertain, setDateUncertain] = useState(false);

  // 시트를 닫거나(새 캡처를 시작하거나) 컴포넌트가 사라지면, 늦게 끝나는 캡처 결과가
  // 이미 닫힌/다른 폼을 채우지 않도록 취소합니다.
  useEffect(() => () => { captureHandle.current?.cancel(); }, []);

  async function onCaptureFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    captureHandle.current?.cancel();
    const handle = startCapture(file);
    captureHandle.current = handle;
    setCapturing(true);
    setCaptureWarn(null);
    setCaptureTip(null);
    try {
      const result = await handle.promise;
      if (captureHandle.current !== handle) return;
      if (result.date) {
        fDate.current!.value = result.date;
        setDateUncertain(false);
      } else {
        fDate.current!.value = "";
        setDateUncertain(true);
      }
      if (!result.distanceTimeAmbiguous) {
        fKm.current!.value = String(result.km);
        const sec = result.sec || 0;
        fH.current!.value = String(Math.floor(sec / 3600));
        fM.current!.value = String(Math.floor((sec % 3600) / 60));
        fS.current!.value = String(sec % 60);
      }
      if (result.heartRate) fHr.current!.value = String(result.heartRate);

      const missing: string[] = [];
      if (!result.date) missing.push("날짜");
      if (result.distanceTimeAmbiguous) missing.push("거리·시간");
      setCaptureWarn(missing.length ? `${missing.join(", ")}을(를) 못 읽었어요. 확인해서 입력해 주세요.` : null);
      setCaptureTip(
        !result.distanceTimeAmbiguous && result.km != null && result.km < 4.9
          ? "4.9km 미만이라 러닝 티어 집계에는 안 들어가요."
          : null,
      );
    } catch (e) {
      if (e instanceof CaptureCancelled) return;
      setCaptureWarn("사진을 읽는 중 문제가 생겼어요. 숫자·날짜가 잘 보이는 사진으로 다시 시도해 주세요.");
    } finally {
      if (captureHandle.current === handle) {
        captureHandle.current = null;
        setCapturing(false);
      }
    }
  }

  const courseNames = Array.from(new Set(S.runs.filter((x) => x.course).map((x) => x.course)));

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const km = parseFloat(fKm.current!.value);
    const sec = (+fH.current!.value! || 0) * 3600 + (+fM.current!.value! || 0) * 60 + (+fS.current!.value! || 0);
    if (!(km > 0)) { setErr("거리를 입력해 주세요."); return; }
    if (!(sec > 0)) { setErr("시간을 입력해 주세요."); return; }
    const ps = sec / km;
    if (ps < 120) { setErr("페이스가 2:00/km보다 빨라요. 거리나 시간을 확인해 주세요."); return; }
    if (dateUncertain && !fDate.current!.value) {
      if (!window.confirm("날짜를 못 읽었어요. 오늘 날짜로 저장할까요?")) return;
    }
    const km2 = Math.round(km * 100) / 100;
    const savedDate = fDate.current!.value || todayISO();
    const dup = S.runs.some((x) => x.id !== r.id && x.date === savedDate && x.km === km2 && x.sec === sec);
    if (dup && !window.confirm("같은 날짜·거리·시간의 기록이 이미 있어요. 그래도 저장할까요?")) return;
    setErr(null);
    const obj: Run = {
      id: r.id || uid(),
      date: savedDate,
      course: fCourse.current!.value.trim(),
      km: km2,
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
        {!r.id && (
          <div className="field">
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              capture="environment"
              hidden
              onChange={onCaptureFile}
            />
            <button
              className="btn ghost sm" type="button"
              disabled={capturing}
              onClick={() => fileInput.current?.click()}
            >{capturing ? "사진 읽는 중…" : "캡처로 채우기"}</button>
            <p className="meta">운동 앱 결과 화면 사진에서 날짜·거리·시간·평균 심박을 읽어서 채워요. 사진은 이 기기 안에서만 분석하고 어디로도 보내지 않아요. 예상 값이니 저장 전에 한 번 확인해 주세요.</p>
            {captureWarn && <p className="err">{captureWarn}</p>}
            {captureTip && <p className="meta">{captureTip}</p>}
          </div>
        )}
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

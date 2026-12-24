import { useEffect, useRef, useState } from "react";
import { todayISO } from "../lib/date";
import { uid, useApp } from "../state/AppContext";
import { computeTier, type Run } from "../lib/tier";
import Sheet from "../components/Sheet";
import { CaptureCancelled, CaptureToolUnavailable, startCapture, type CaptureHandle } from "../lib/ocr/capture";
import { decideCaptureStart, FIELD_LABEL, shouldLockOnEdit, type FieldKey } from "../lib/ocr/fields";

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
  // everCapturedRef: 캡처가 한 번이라도 채운 적 있는 칸(date/dist/hr) — 그 뒤로 사용자가
  // 값을 고쳐도 계속 "캡처 소유"로 남아서, 다음 사진을 읽을 때 다시 새로 채워집니다.
  // lockedRef: 캡처가 그 칸을 건드리기 전에 사용자가 먼저 직접 쓴 칸 — 이 칸만 캡처가
  // 앞으로도 절대 건드리지 않습니다.
  const everCapturedRef = useRef<Set<FieldKey>>(new Set());
  const lockedRef = useRef<Set<FieldKey>>(new Set());
  const [err, setErr] = useState<string | null>(null);
  const [capturing, setCapturing] = useState(false);
  const [captureProgress, setCaptureProgress] = useState(0);
  const [captureWarn, setCaptureWarn] = useState<string | null>(null);
  const [captureTip, setCaptureTip] = useState<string | null>(null);
  const [capturePreserved, setCapturePreserved] = useState<string | null>(null);
  const [capturedKeys, setCapturedKeys] = useState<Set<string>>(new Set());
  const [missingKeys, setMissingKeys] = useState<Set<string>>(new Set());

  function dropKey(set: Set<string>, key: string): Set<string> {
    if (!set.has(key)) return set;
    const n = new Set(set);
    n.delete(key);
    return n;
  }

  // 캡처가 아직 안 건드린 칸을 사용자가 지금 고치면(그때만) 앞으로 캡처가 다시 안 건드리게
  // 잠급니다. 이미 캡처가 채운 적 있는 칸을 고치는 건 잠그지 않습니다 — 다음 사진에서 다시
  // 채워질 칸이라서요. 어느 쪽이든, 지금 직접 고쳤으니 캡처 관련 안내(노란 테두리/확인 문구)는 지웁니다.
  function onFieldEdited(key: FieldKey) {
    if (shouldLockOnEdit(key, everCapturedRef.current)) lockedRef.current.add(key);
    setCapturedKeys((s) => dropKey(s, key));
    setMissingKeys((s) => dropKey(s, key));
  }

  // 시트를 닫거나(새 캡처를 시작하거나) 컴포넌트가 사라지면, 늦게 끝나는 캡처 결과가
  // 이미 닫힌/다른 폼을 채우지 않도록 취소합니다.
  useEffect(() => () => { captureHandle.current?.cancel(); }, []);

  async function onCaptureFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    captureHandle.current?.cancel();

    // 캡처 소유 칸(everCapturedRef)은, 사용자가 고쳤어도 새 캡처를 시작하는 지금 원래
    // 값으로 되돌립니다. 이번 캡처가 못 읽으면 앞 사진 값이 섞여 남지 않도록. 캡처가
    // 아직 한 번도 안 건드린 채 사용자가 먼저 직접 쓴 칸(lockedRef)만 그대로 둡니다.
    const { resetKeys, preservedKeys } = decideCaptureStart(lockedRef.current);
    if (resetKeys.includes("date")) fDate.current!.value = todayISO();
    if (resetKeys.includes("dist")) {
      fKm.current!.value = "";
      fH.current!.value = "0"; fM.current!.value = "0"; fS.current!.value = "0";
    }
    if (resetKeys.includes("hr")) fHr.current!.value = "";
    setCapturedKeys(new Set());
    setMissingKeys(new Set());
    setCapturePreserved(
      preservedKeys.length ? `직접 쓴 값은 그대로 뒀어요: ${preservedKeys.map((k) => FIELD_LABEL[k]).join(", ")}` : null,
    );

    // 자동 테스트 전용 — 30초를 그대로 기다리지 않고 멈춤 감지를 짧게 바꿔서 확인합니다.
    // 실제 사용자 환경에는 이 값이 없어서 항상 기본 30초를 씁니다.
    const testStallMs = (window as any).__CAPTURE_STALL_MS__ as number | undefined;
    const handle = startCapture(file, (p) => setCaptureProgress(p), testStallMs);
    captureHandle.current = handle;
    setCapturing(true);
    setCaptureProgress(0);
    setCaptureWarn(null);
    setCaptureTip(null);
    try {
      const result = await handle.promise;
      if (captureHandle.current !== handle) return;

      const missing: string[] = [];
      const missingKeysNow = new Set<string>();
      const capturedKeysNow = new Set<string>();

      if (!lockedRef.current.has("date")) {
        if (result.date) {
          fDate.current!.value = result.date;
          everCapturedRef.current.add("date");
          capturedKeysNow.add("date");
        } else {
          fDate.current!.value = "";
          missing.push("날짜");
          missingKeysNow.add("date");
        }
      }

      if (!lockedRef.current.has("dist")) {
        if (!result.distanceTimeAmbiguous) {
          fKm.current!.value = String(result.km);
          const sec = result.sec || 0;
          fH.current!.value = String(Math.floor(sec / 3600));
          fM.current!.value = String(Math.floor((sec % 3600) / 60));
          fS.current!.value = String(sec % 60);
          everCapturedRef.current.add("dist");
          capturedKeysNow.add("dist");
        } else {
          missing.push("거리·시간");
          missingKeysNow.add("dist");
        }
      }

      if (!lockedRef.current.has("hr") && result.heartRate) {
        fHr.current!.value = String(result.heartRate);
        everCapturedRef.current.add("hr");
        capturedKeysNow.add("hr");
      }

      setCapturedKeys(capturedKeysNow);
      setMissingKeys(missingKeysNow);
      setCaptureWarn(missing.length ? `${missing.join(", ")} 칸을 못 읽었어요. 다시 확인해서 입력해 주세요.` : null);
      setCaptureTip(
        !result.distanceTimeAmbiguous && result.km != null && result.km < 4.9
          ? "4.9km 미만이라 러닝 티어 집계에는 안 들어가요."
          : null,
      );
    } catch (e) {
      if (e instanceof CaptureCancelled) return;
      if (e instanceof CaptureToolUnavailable) {
        setCaptureWarn("읽기 도구를 받지 못했어요. 인터넷 연결을 확인하거나 직접 입력해 주세요.");
      } else {
        setCaptureWarn("사진을 읽는 중 문제가 생겼어요. 숫자·날짜가 잘 보이는 사진으로 다시 시도해 주세요.");
      }
    } finally {
      if (captureHandle.current === handle) {
        captureHandle.current = null;
        setCapturing(false);
      }
    }
  }

  function cancelCapture() {
    captureHandle.current?.cancel();
    captureHandle.current = null;
    setCapturing(false);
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
    if (!fDate.current!.value) { setErr("날짜를 입력해 주세요. 캡처로 못 읽었으면 직접 골라 주세요."); return; }
    const km2 = Math.round(km * 100) / 100;
    const savedDate = fDate.current!.value;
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
              hidden
              onChange={onCaptureFile}
            />
            <button
              className="btn ghost sm" type="button"
              disabled={capturing}
              onClick={() => fileInput.current?.click()}
            >{capturing ? "사진 읽는 중…" : "캡처로 채우기"}</button>
            {capturing && (
              <p className="meta">
                {Math.round(captureProgress * 100)}%
                {" · "}
                <button type="button" className="btn ghost sm" onClick={cancelCapture} style={{ padding: "2px 10px" }}>취소</button>
              </p>
            )}
            <p className="meta">운동 앱 결과 화면 사진에서 날짜·거리·시간·평균 심박을 읽어서 채워요. 사진은 이 기기 안에서만 분석하고 어디로도 보내지 않아요. 처음 쓸 때는 읽기 도구(약 6MB)를 한 번 받아요. 예상 값이니 저장 전에 한 번 확인해 주세요.</p>
            {capturePreserved && <p className="meta">{capturePreserved}</p>}
            {captureWarn && <p className="err">{captureWarn}</p>}
            {captureTip && <p className="meta">{captureTip}</p>}
          </div>
        )}
        <div className={missingKeys.has("date") ? "field cap-missing" : "field"}>
          <label htmlFor="fDate">날짜</label>
          <input ref={fDate} id="fDate" type="date" defaultValue={r.date || todayISO()} onInput={() => onFieldEdited("date")} />
          {capturedKeys.has("date") && <p className="hint ok">캡처로 채운 값이에요. 맞는지 확인해 주세요.</p>}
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
        <div className={missingKeys.has("dist") ? "field cap-missing" : "field"}>
          <label htmlFor="fKm">거리 (km)</label>
          <input ref={fKm} id="fKm" type="number" step="0.01" min="0.1" max="300" inputMode="decimal" defaultValue={r.km || ""} required onInput={() => onFieldEdited("dist")} />
        </div>
        <div className={missingKeys.has("dist") ? "field cap-missing" : "field"}>
          <label htmlFor="fH">시간</label>
          <div className="trio">
            <input ref={fH} id="fH" type="number" min="0" max="23" inputMode="numeric" defaultValue={h0} aria-label="시" onInput={() => onFieldEdited("dist")} /><em>시</em>
            <input ref={fM} id="fM" type="number" min="0" max="59" inputMode="numeric" defaultValue={m0} aria-label="분" onInput={() => onFieldEdited("dist")} /><em>분</em>
            <input ref={fS} id="fS" type="number" min="0" max="59" inputMode="numeric" defaultValue={s0} aria-label="초" onInput={() => onFieldEdited("dist")} /><em>초</em>
          </div>
          {capturedKeys.has("dist") && <p className="hint ok">캡처로 채운 값이에요. 맞는지 확인해 주세요.</p>}
        </div>
        <div className="field">
          <label htmlFor="fHr">평균 심박 (선택)</label>
          <input ref={fHr} id="fHr" type="number" min="60" max="230" inputMode="numeric" defaultValue={r.hr || ""} onInput={() => onFieldEdited("hr")} />
          {capturedKeys.has("hr") && <p className="hint ok">캡처로 채운 값이에요. 맞는지 확인해 주세요.</p>}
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

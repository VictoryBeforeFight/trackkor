import { useRef, useState } from "react";
import { uid, useApp } from "../state/AppContext";
import type { Race } from "../lib/storage";
import type { Run } from "../lib/tier";
import { isValidISODate } from "../lib/date";
import { isValidRunInput } from "../lib/runs";
import Sheet from "../components/Sheet";

export default function DataSheet() {
  const { S, mutateS } = useApp();
  const dOut = JSON.stringify({
    runs: S.runs, races: S.races,
    // goal은 사용자가 실제로 정한 적 있을 때만 내보냅니다 — 안 그러면 "한 번도 안 정함"과
    // "기본값 25로 정함"을 불러오는 쪽에서 구분할 수 없습니다.
    ...(S.goalSet ? { goal: S.goal } : {}),
    tierGender: S.tierGender, tierBirthYear: S.tierBirthYear,
  });
  const dIn = useRef<HTMLTextAreaElement>(null);
  const outRef = useRef<HTMLTextAreaElement>(null);
  const [copyLabel, setCopyLabel] = useState("복사하기");
  const [err, setErr] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);

  function copyData() {
    try {
      navigator.clipboard.writeText(dOut).then(
        () => setCopyLabel("복사됐어요"),
        () => { outRef.current?.select(); setCopyLabel("직접 복사해 주세요"); }
      );
    } catch {
      outRef.current?.select();
      setCopyLabel("직접 복사해 주세요");
    }
  }

  function importData() {
    const raw = (dIn.current?.value || "").trim();
    try {
      const o = JSON.parse(raw);
      if (!o || !Array.isArray(o.runs)) throw 0;

      // mutateS의 setS 업데이터는 당장 이 자리에서 안 끝날 수 있어서(React가 다음 렌더로
      // 미룸), 그 안에서 센 added/skipped를 바로 아래서 읽으면 0으로 보일 수 있습니다 —
      // 그래서 중복 판정과 개수 계산을 먼저 다 끝내고, mutateS에는 결과만 넘깁니다.
      let dup = 0;
      let invalid = 0;
      const runKey = (date: string, course: string, km: number, sec: number) => `${date}|${course}|${km}|${sec}`;
      const seenRuns = new Set(S.runs.map((r) => runKey(r.date, r.course, r.km, r.sec)));
      const newRuns: Run[] = [];
      o.runs.forEach((x: any) => {
        const km = +x.km;
        const sec = +x.sec;
        // 직접 입력(AddForm)과 같은 기준으로 걸러요 — "abc" 날짜, -5km, 2:00/km보다
        // 빠른 말도 안 되는 값이 그대로 들어가지 않게.
        if (!isValidRunInput(km, sec, x.date)) { invalid++; return; }
        const course = x.course || "";
        const key = runKey(x.date, course, km, sec);
        if (seenRuns.has(key)) { dup++; return; }
        seenRuns.add(key);
        newRuns.push({ id: uid(), date: x.date, course, km, sec, hr: x.hr || "", note: x.note || "" });
      });

      const raceKey = (name: string, date: string) => `${name}|${date}`;
      const seenRaces = new Set(S.races.map((r) => raceKey(r.name, r.date)));
      const newRaces: Race[] = [];
      if (Array.isArray(o.races)) {
        o.races.forEach((x: any) => {
          if (!x.name || !isValidISODate(x.date)) { invalid++; return; }
          const key = raceKey(x.name, x.date);
          if (seenRaces.has(key)) { dup++; return; }
          seenRaces.add(key);
          newRaces.push({ id: uid(), name: x.name, date: x.date, dist: x.dist || "", place: x.place || "" });
        });
      }

      mutateS((s) => {
        s.runs.push(...newRuns);
        s.races.push(...newRaces);
        // 이미 정한 적 있으면 불러온 값으로 덮어쓰지 않고, 아직 한 번도 안 정했을 때만 채움
        if (!s.goalSet && typeof o.goal === "number" && o.goal > 0) { s.goal = o.goal; s.goalSet = true; }
        if (!s.tierGender && (o.tierGender === "m" || o.tierGender === "f")) s.tierGender = o.tierGender;
        if (!s.tierBirthYear && typeof o.tierBirthYear === "number" && o.tierBirthYear > 0) s.tierBirthYear = o.tierBirthYear;
        s.seeded = false;
      });

      setErr(null);
      const parts = [`새 기록 ${newRuns.length + newRaces.length}개를 가져왔어요`];
      if (dup) parts.push(`중복 ${dup}개`);
      if (invalid) parts.push(`형식이 이상해서 뺀 ${invalid}개`);
      setResult(parts.join(", ") + ".");
      dIn.current!.value = "";
    } catch {
      setResult(null);
      setErr("형식을 읽지 못했어요. 복사한 내용을 그대로 붙여넣어 주세요.");
    }
  }

  return (
    <Sheet>
      <h2>내 기록 가져가기</h2>
      <p className="meta">기록은 이 브라우저에만 있어요. 다른 기기로 옮기려면 복사해서 붙여넣으면 돼요.</p>
      <div className="field">
        <label htmlFor="dOut">내 기록 (JSON)</label>
        <textarea ref={outRef} id="dOut" readOnly style={{ minHeight: 110, fontSize: 16 }} value={dOut} />
      </div>
      <button className="btn sm ghost" type="button" onClick={copyData}>{copyLabel}</button>
      <div style={{ height: 18 }} />
      <div className="field">
        <label htmlFor="dIn">붙여넣어 불러오기</label>
        <textarea ref={dIn} id="dIn" placeholder="여기에 붙여넣으세요" style={{ minHeight: 90, fontSize: 16 }} />
      </div>
      <p className="err" hidden={!err}>{err}</p>
      {result && <div className="tip">{result}</div>}
      <button className="btn sm" type="button" onClick={importData}>불러오기 (기존 기록에 더하기)</button>
    </Sheet>
  );
}

import { useRef, useState } from "react";
import { uid, useApp } from "../state/AppContext";
import type { Race } from "../lib/storage";
import type { Run } from "../lib/tier";
import Sheet from "../components/Sheet";

export default function DataSheet() {
  const { S, mutateS } = useApp();
  const dOut = JSON.stringify({
    runs: S.runs, races: S.races,
    goal: S.goal, tierGender: S.tierGender, tierBirthYear: S.tierBirthYear,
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
      let skipped = 0;
      const runKey = (date: string, course: string, km: number, sec: number) => `${date}|${course}|${km}|${sec}`;
      const seenRuns = new Set(S.runs.map((r) => runKey(r.date, r.course, r.km, r.sec)));
      const newRuns: Run[] = [];
      o.runs.forEach((x: any) => {
        if (typeof x.km === "number" && typeof x.sec === "number" && x.date) {
          const course = x.course || "";
          const km = +x.km;
          const sec = +x.sec;
          const key = runKey(x.date, course, km, sec);
          if (seenRuns.has(key)) { skipped++; return; }
          seenRuns.add(key);
          newRuns.push({ id: uid(), date: x.date, course, km, sec, hr: x.hr || "", note: x.note || "" });
        }
      });

      const raceKey = (name: string, date: string) => `${name}|${date}`;
      const seenRaces = new Set(S.races.map((r) => raceKey(r.name, r.date)));
      const newRaces: Race[] = [];
      if (Array.isArray(o.races)) {
        o.races.forEach((x: any) => {
          if (x.name && x.date) {
            const key = raceKey(x.name, x.date);
            if (seenRaces.has(key)) { skipped++; return; }
            seenRaces.add(key);
            newRaces.push({ id: uid(), name: x.name, date: x.date, dist: x.dist || "", place: x.place || "" });
          }
        });
      }

      mutateS((s) => {
        s.runs.push(...newRuns);
        s.races.push(...newRaces);
        // 이미 값이 있으면 불러온 값으로 덮어쓰지 않고, 비어 있을 때만 채움
        if (!s.goal && typeof o.goal === "number" && o.goal > 0) s.goal = o.goal;
        if (!s.tierGender && (o.tierGender === "m" || o.tierGender === "f")) s.tierGender = o.tierGender;
        if (!s.tierBirthYear && typeof o.tierBirthYear === "number" && o.tierBirthYear > 0) s.tierBirthYear = o.tierBirthYear;
        s.seeded = false;
      });

      setErr(null);
      setResult(`새 기록 ${newRuns.length + newRaces.length}개를 가져왔어요, 건너뜀 ${skipped}개.`);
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

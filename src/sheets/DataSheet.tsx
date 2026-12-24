import { useRef, useState } from "react";
import { uid, useApp } from "../state/AppContext";
import Sheet from "../components/Sheet";

export default function DataSheet() {
  const { S, mutateS, closeSheet } = useApp();
  const dOut = JSON.stringify({ runs: S.runs, races: S.races });
  const dIn = useRef<HTMLTextAreaElement>(null);
  const outRef = useRef<HTMLTextAreaElement>(null);
  const [copyLabel, setCopyLabel] = useState("복사하기");
  const [err, setErr] = useState<string | null>(null);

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
      mutateS((s) => {
        o.runs.forEach((x: any) => {
          if (typeof x.km === "number" && typeof x.sec === "number" && x.date) {
            s.runs.push({ id: uid(), date: x.date, course: x.course || "", km: +x.km, sec: +x.sec, hr: x.hr || "", note: x.note || "" });
          }
        });
        if (Array.isArray(o.races)) {
          o.races.forEach((x: any) => {
            if (x.name && x.date) s.races.push({ id: uid(), name: x.name, date: x.date, dist: x.dist || "", place: x.place || "" });
          });
        }
        s.seeded = false;
      });
      closeSheet();
    } catch {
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
      <button className="btn sm" type="button" onClick={importData}>불러오기 (기존 기록에 더하기)</button>
    </Sheet>
  );
}

import { useRef, useState } from "react";
import { codePointLength, crewErrorCode, crewNameError, crewRename, type CrewErrorCode, type CrewState } from "../lib/crewClient";
import { crewErrorMessage } from "../lib/crewMessages";
import { useApp } from "../state/AppContext";
import Sheet from "../components/Sheet";

function capCodePoints(v: string, max: number): string {
  return [...v].slice(0, max).join("");
}

/** SPEC v1.4 §7 — "이름 바꾸기"(만들기의 이름 입력과 같은 시트, 제목만 다름). */
export default function CrewRenameSheet({ crew }: { crew: CrewState }) {
  const { A, closeSheet, showToast } = useApp();
  const [name, setName] = useState(crew.name);
  const [composing, setComposing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errCode, setErrCode] = useState<CrewErrorCode | null>(null);
  const submittingRef = useRef(false);

  const nameLen = codePointLength(name.trim());
  const nameErr = !composing && name.length > 0 ? crewNameError(name) : null;
  const serverNameErr = errCode === "crew_name_length" || errCode === "crew_name_invalid" ? errCode : null;
  const canSubmit = !submitting && !serverNameErr && crewNameError(name) === null;

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setErrCode(null);
    crewRename(A, crew.id, name)
      .then(() => {
        closeSheet();
      })
      .catch((e: unknown) => {
        const code = crewErrorCode(e);
        if (code === "leader_only" || code === "crew_not_found") {
          closeSheet();
          showToast(crewErrorMessage(code));
          return;
        }
        setErrCode(code);
      })
      .finally(() => {
        submittingRef.current = false;
        setSubmitting(false);
      });
  }

  return (
    <Sheet>
      <h2>크루 이름 바꾸기</h2>
      <form onSubmit={onSubmit}>
        <div className="field crew">
          <label htmlFor="rName">크루 이름 <span className={"cnt" + (nameLen > 16 ? " bad" : "")}>{nameLen}/16</span></label>
          <input
            id="rName"
            className={nameErr || serverNameErr ? "bad" : ""}
            value={name}
            onCompositionStart={() => setComposing(true)}
            onCompositionEnd={(e) => {
              setComposing(false);
              setName(capCodePoints((e.target as HTMLInputElement).value, 16));
            }}
            onChange={(e) => {
              const v = e.target.value;
              setName(composing ? v : capCodePoints(v, 16));
              setErrCode(null);
            }}
            placeholder="예: 새벽런크루"
          />
          {(nameErr || serverNameErr) && (
            <p className="msg">{crewErrorMessage((serverNameErr || nameErr) as CrewErrorCode)}</p>
          )}
        </div>
        {errCode && !serverNameErr && <p className="crewerr">{crewErrorMessage(errCode)}</p>}
        <button className="btn crewbtn" type="submit" aria-disabled={!canSubmit} disabled={!canSubmit}>
          {submitting ? "저장하는 중…" : "저장"}
        </button>
      </form>
    </Sheet>
  );
}

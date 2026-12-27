import { useRef, useState } from "react";
import {
  codePointLength,
  crewCreate,
  crewErrorCode,
  crewNameError,
  crewNickOf,
  crewNicknameError,
  ensureCrewAuth,
  type CrewErrorCode,
} from "../lib/crewClient";
import { crewInviteUrl } from "../lib/crewLink";
import { crewErrorMessage } from "../lib/crewMessages";
import { useApp } from "../state/AppContext";
import Sheet from "../components/Sheet";
import { LinkGlyph } from "../components/crewIcons";

function capCodePoints(v: string, max: number): string {
  return [...v].slice(0, max).join("");
}

/** SPEC v1.4 §3 — 크루 만들기 시트. 만들기 전(form)과 만든 뒤(done) 두 상태를 한 시트 안에서 보여줍니다.
 * 한글 조합 중(composition)에는 글자를 자르거나 에러를 보여주지 않습니다(조합 중 잘림·깜빡임 금지 —
 * 닉네임 규칙 공통 사항) — onCompositionEnd에서만 16/12자 제한을 적용합니다. */
export default function CrewCreateSheet() {
  const { A, mutateA, closeSheet } = useApp();
  const existingNick = crewNickOf(A);

  const [name, setName] = useState("");
  const [nick, setNick] = useState("");
  const [composingName, setComposingName] = useState(false);
  const [composingNick, setComposingNick] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errCode, setErrCode] = useState<CrewErrorCode | null>(null);
  const [done, setDone] = useState<{ name: string; inviteUrl: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const submittingRef = useRef(false);

  const nameLen = codePointLength(name.trim());
  const nameErr = !composingName && name.length > 0 ? crewNameError(name) : null;
  const nickErr = !existingNick && !composingNick && nick.length > 0 ? crewNicknameError(nick) : null;
  const serverNameErr = errCode === "crew_name_length" || errCode === "crew_name_invalid" ? errCode : null;
  const serverNickErr = errCode === "nickname_invalid" || errCode === "nickname_taken" ? errCode : null;

  const canSubmit =
    !submitting &&
    !serverNameErr &&
    !serverNickErr &&
    crewNameError(name) === null &&
    (!!existingNick || crewNicknameError(nick) === null);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    // state(submitting)만으로는 아주 빠르게 두 번 누르면(다시 그려지기 전) 두 번 나갈 수
    // 있어서(검수 피드백), ref로 한 번 더 막습니다 — 초대 화면(CrewInvite.doJoin)과 같은 방식.
    if (!canSubmit || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setErrCode(null);
    ensureCrewAuth(A)
      .then((r) => {
        if (!r.ok) return Promise.reject(new Error(r.reason));
        if (r.A !== A) mutateA(() => r.A);
        return crewCreate(r.A, name, existingNick || nick);
      })
      .then((summary) => {
        if (!existingNick) mutateA((cur) => ({ ...cur, nick: nick.trim() }));
        setDone({ name: summary.name, inviteUrl: crewInviteUrl(summary.invite_token) });
      })
      .catch((e: unknown) => {
        setErrCode(crewErrorCode(e));
      })
      .finally(() => {
        submittingRef.current = false;
        setSubmitting(false);
      });
  }

  function copyLink() {
    navigator.clipboard?.writeText(done!.inviteUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }
  function shareLink() {
    if (navigator.share) {
      navigator.share({ title: "TRACK 크루 초대", url: done!.inviteUrl }).catch(() => {});
    } else {
      copyLink();
    }
  }

  if (done) {
    return (
      <Sheet>
        <h2>크루를 만들었어요</h2>
        <p className="meta">{done.name}에 같이 달리는 사람을 초대해 보세요.</p>
        <div className="crewdone">
          <div className="box">
            <LinkGlyph />
            <span>{done.inviteUrl}</span>
          </div>
          <p className="hint">링크를 받은 사람은 닉네임만 넣으면 들어와요.</p>
          <div className="row">
            <button className="btn" type="button" onClick={shareLink}>초대 링크 보내기</button>
            <button className="btn ghost" type="button" onClick={copyLink}><LinkGlyph />{copied ? "복사했어요" : "링크 복사"}</button>
            <button className="later" type="button" onClick={closeSheet}>나중에</button>
          </div>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet>
      <h2>크루 만들기</h2>
      <form onSubmit={onSubmit}>
        <div className="field crew">
          <label htmlFor="cName">크루 이름 <span className={"cnt" + (nameLen > 16 ? " bad" : "")}>{nameLen}/16</span></label>
          <input
            id="cName"
            className={nameErr || serverNameErr ? "bad" : ""}
            value={name}
            onCompositionStart={() => setComposingName(true)}
            onCompositionEnd={(e) => {
              setComposingName(false);
              setName(capCodePoints((e.target as HTMLInputElement).value, 16));
            }}
            onChange={(e) => {
              const v = e.target.value;
              setName(composingName ? v : capCodePoints(v, 16));
              setErrCode(null);
            }}
            placeholder="예: 새벽런크루"
          />
          {(nameErr || serverNameErr) && (
            <p className="msg">{crewErrorMessage((serverNameErr || nameErr) as CrewErrorCode)}</p>
          )}
          <p className="hint">크루원에게 이 이름이 보여요. 나중에 바꿀 수 있어요.</p>
        </div>

        {!existingNick && (
          <div className="field crew">
            <label htmlFor="cNick">닉네임 <span className={"cnt" + (nickErr || serverNickErr ? " bad" : "")}>{codePointLength(nick)}/12</span></label>
            <input
              id="cNick"
              className={nickErr || serverNickErr ? "bad" : ""}
              value={nick}
              onCompositionStart={() => setComposingNick(true)}
              onCompositionEnd={(e) => {
                setComposingNick(false);
                setNick(capCodePoints((e.target as HTMLInputElement).value, 12));
              }}
              onChange={(e) => {
                const v = e.target.value;
                setNick(composingNick ? v : capCodePoints(v, 12));
                setErrCode(null);
              }}
              placeholder="예: 여의도불꽃"
            />
            {(nickErr || serverNickErr) && (
              <p className="msg">{crewErrorMessage((serverNickErr || nickErr) as CrewErrorCode)}</p>
            )}
            <p className="hint">크루원에게 보이는 이름이에요.</p>
          </div>
        )}

        {errCode && !serverNameErr && !serverNickErr && (
          <p className="crewerr">{crewErrorMessage(errCode)}</p>
        )}

        <button className="btn crewbtn" type="submit" aria-disabled={!canSubmit} disabled={!canSubmit}>
          {submitting ? "만드는 중…" : "만들기"}
        </button>
      </form>
    </Sheet>
  );
}

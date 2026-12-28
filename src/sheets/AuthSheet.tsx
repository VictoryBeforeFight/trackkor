import { useRef, useState } from "react";
import { sendMagicLink, sendMagicLinkErrMessage } from "../lib/supabase";
import { saveEmailLinkSent } from "../lib/storage";
import { isAnonymousSession, linkEmailToAnonymous, sendLoginMail, type LinkEmailResult } from "../lib/crewClient";
import Sheet from "../components/Sheet";
import { useApp } from "../state/AppContext";

/** 익명 사용자에게 보여줄 메일 연결 실패 사유 — crewErrorMessage(crewMessages.ts)는 크루
 * 만들기·참여 화면용 코드 집합이라 email_exists/invalid_email/auth_required를 모르므로
 * 따로 둡니다. */
function linkErrMessage(reason: Exclude<LinkEmailResult, { ok: true }>["reason"]): string {
  if (reason === "offline") return "인터넷에 연결한 뒤 다시 해 주세요.";
  if (reason === "rate_limited") return "요청이 너무 많아요. 잠시 후 다시 해 주세요.";
  if (reason === "invalid_email") return "메일 주소를 확인해 주세요.";
  if (reason === "auth_required") return "다시 로그인해 주세요.";
  return "잠시 후 다시 시도해 주세요.";
}

export default function AuthSheet() {
  const { A, crewLoad, openSheet, closeSheet } = useApp();
  const anon = isAnonymousSession(A);
  const email = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [btnLabel, setBtnLabel] = useState(anon ? "연결 메일 받기" : "로그인 링크 받기");

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setOk(null);
    setSending(true);
    setBtnLabel("보내는 중…");
    const addr = email.current!.value.trim();

    if (!anon) {
      sendMagicLink(addr).then((r) => {
        if (r.ok) {
          setOk("메일을 보냈어요. 링크를 누르면 여기로 돌아와요.");
          setBtnLabel("메일 확인해 주세요");
          return;
        }
        setErr(sendMagicLinkErrMessage(r.reason));
        setSending(false);
        setBtnLabel("다시 보내기");
      });
      return;
    }

    // 익명 사용자 — "연결"일 뿐, 메일의 링크를 누르기 전까지는 여전히 익명입니다(SPEC D3).
    linkEmailToAnonymous(A, addr).then((r) => {
      if (r.ok) {
        if (A.uid) saveEmailLinkSent(A.uid);
        setOk("메일을 보냈어요. 메일의 링크를 누른 뒤 여기로 돌아와 주세요.");
        setBtnLabel("메일 확인해 주세요");
        return;
      }
      if (r.reason === "email_exists") {
        // 이미 다른 계정이 쓰는 메일 — 크루가 있는지 "확실히 알 때"만(불러오는 중이거나
        // 조회 자체가 실패했으면 모르는 것이지 없는 게 아님 — D3 재검수 4번) 확인 창을
        // 건너뛰고 바로 로그인 메일을 보냅니다. 그 외(크루가 있음/모름)에는 전부 "로그인하면
        // 나가게 된다"를 알리는 확인 창을 거칩니다(크루 없이도 뜰 수 있음).
        const confirmedNoCrew = crewLoad.k === "ok" && !crewLoad.crew;
        if (!confirmedNoCrew) {
          const crew = crewLoad.k === "ok" ? (crewLoad.crew ?? undefined) : undefined;
          closeSheet();
          openSheet({ type: "crewConfirm", crew, action: "loginAsEmail", email: addr });
          return;
        }
        sendLoginMail(addr).then(
          () => {
            setOk("메일을 보냈어요. 메일의 링크를 누른 뒤 여기로 돌아와 주세요.");
            setBtnLabel("메일 확인해 주세요");
          },
          (x: Error) => {
            setErr(x.message);
            setSending(false);
            setBtnLabel("다시 보내기");
          },
        );
        return;
      }
      setErr(linkErrMessage(r.reason));
      setSending(false);
      setBtnLabel("다시 보내기");
    });
  }

  return (
    <Sheet>
      <h2>{anon ? "메일 연결하기" : "로그인"}</h2>
      <p className="meta">
        {anon
          ? "메일을 연결하면 휴대폰을 바꿔도 크루가 그대로 있어요. 비밀번호는 없어요."
          : "메일로 받은 링크를 누르면 바로 들어와요. 비밀번호는 없어요."}
      </p>
      <form onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="aEmail">이메일</label>
          <input ref={email} id="aEmail" type="email" inputMode="email" autoComplete="email" required placeholder="you@example.com" />
        </div>
        <p className="err" hidden={!err}>{err}</p>
        <p className="ok" hidden={!ok}>{ok}</p>
        <button className="btn" type="submit" disabled={sending}>{btnLabel}</button>
      </form>
      <p className="hint" style={{ marginTop: 10 }}>
        {anon ? "메일을 연결하면" : "로그인하면"} <a href="privacy.html" target="_blank" rel="noopener">개인정보처리방침</a>과{" "}
        <a href="terms.html" target="_blank" rel="noopener">이용약관</a>에 동의하는 것으로 간주돼요.
      </p>
    </Sheet>
  );
}

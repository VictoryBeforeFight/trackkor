import { useRef, useState } from "react";
import { sendMagicLink } from "../lib/supabase";
import Sheet from "../components/Sheet";

export default function AuthSheet() {
  const email = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [btnLabel, setBtnLabel] = useState("로그인 링크 받기");

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setOk(null);
    setSending(true);
    setBtnLabel("보내는 중…");
    sendMagicLink(email.current!.value.trim())
      .then(() => {
        setOk("메일을 보냈어요. 링크를 누르면 여기로 돌아와요.");
        setBtnLabel("메일 확인해 주세요");
      })
      .catch((x: Error) => {
        setErr(x.message);
        setSending(false);
        setBtnLabel("다시 보내기");
      });
  }

  return (
    <Sheet>
      <h2>로그인</h2>
      <p className="meta">메일로 받은 링크를 누르면 바로 들어와요. 비밀번호는 없어요.</p>
      <form onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="aEmail">이메일</label>
          <input ref={email} id="aEmail" type="email" inputMode="email" autoComplete="email" required placeholder="you@example.com" />
          <p className="hint">사전예약 때 쓴 메일을 넣으면 혜택이 그대로 이어져요.</p>
        </div>
        <p className="err" hidden={!err}>{err}</p>
        <p className="ok" hidden={!ok}>{ok}</p>
        <button className="btn" type="submit" disabled={sending}>{btnLabel}</button>
      </form>
      <p className="hint" style={{ marginTop: 10 }}>
        로그인하면 <a href="privacy.html" target="_blank" rel="noopener">개인정보처리방침</a>과{" "}
        <a href="terms.html" target="_blank" rel="noopener">이용약관</a>에 동의하는 것으로 간주돼요.
      </p>
    </Sheet>
  );
}

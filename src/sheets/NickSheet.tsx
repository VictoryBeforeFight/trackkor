import { useRef, useState } from "react";
import { createProfile } from "../lib/supabase";
import { useApp } from "../state/AppContext";
import Sheet from "../components/Sheet";

export default function NickSheet() {
  const { S, A, mutateA, closeSheet, openSheet } = useApp();
  const nick = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setSaving(true);
    createProfile(A, nick.current!.value.trim())
      .then(({ A: a2, nick: n }) => {
        const pending = a2.pending;
        if (pending) {
          const { pending: _p, ...rest } = a2;
          mutateA(() => rest);
          openSheet({ type: "submit", id: pending });
        } else {
          mutateA(() => a2);
          closeSheet();
        }
      })
      .catch((x: Error) => {
        setErr(x.message);
        setSaving(false);
      });
  }

  return (
    <Sheet>
      <h2>닉네임 정하기</h2>
      <p className="meta">랭킹 보드에 이 이름으로 보여요. 나중에 바꿀 수 있어요.</p>
      <form onSubmit={onSubmit}>
        <div className="field">
          <label htmlFor="nNick">닉네임</label>
          <input ref={nick} id="nNick" required maxLength={12} placeholder="예: 여의도불꽃" defaultValue={S.name && S.name !== "러너" ? S.name : ""} />
          <p className="hint">한글·영문·숫자 2~12자 · 랭킹에 공개됩니다</p>
        </div>
        <p className="err" hidden={!err}>{err}</p>
        <button className="btn" type="submit" disabled={saving}>{saving ? "저장 중…" : "저장"}</button>
      </form>
    </Sheet>
  );
}

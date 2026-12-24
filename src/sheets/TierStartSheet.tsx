import { useRef, useState } from "react";
import { computeTier, type Gender } from "../lib/tier";
import { useApp } from "../state/AppContext";
import Sheet from "../components/Sheet";

export default function TierStartSheet() {
  const { S, mutateS, closeSheet, maybeShowTierUp } = useApp();
  const [sex, setSex] = useState<Gender | "">(S.tierGender || "");
  const year = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState<string | null>(null);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const nowY = new Date().getFullYear();
    const yearV = +(year.current?.value || "");
    if (sex !== "m" && sex !== "f") { setErr("성별을 선택해 주세요."); return; }
    if (!(yearV >= nowY - 99 && yearV <= nowY - 18)) { setErr("18세부터 99세까지 측정할 수 있어요."); return; }

    setErr(null);
    const beforeTier = computeTier(S.runs, S.tierGender, S.tierBirthYear);
    mutateS((s) => {
      s.tierGender = sex;
      s.tierBirthYear = yearV;
    });
    closeSheet();
    location.hash = "tier";
    maybeShowTierUp(beforeTier);
  }

  return (
    <Sheet>
      <h2>티어 확인하기</h2>
      <p className="meta">많이 뛴 거 말고, 진짜 실력은 몇 티어?</p>
      <form onSubmit={onSubmit}>
        <div className="field">
          <label>성별</label>
          <div className="row2">
            <button type="button" className={"btn sm" + (sex === "m" ? "" : " ghost")} onClick={() => setSex("m")}>남성</button>
            <button type="button" className={"btn sm" + (sex === "f" ? "" : " ghost")} onClick={() => setSex("f")}>여성</button>
          </div>
        </div>
        <div className="field">
          <label htmlFor="tsYear">출생 연도</label>
          <input ref={year} id="tsYear" type="number" inputMode="numeric" placeholder="1996" defaultValue={S.tierBirthYear || ""} />
        </div>
        <p className="hint">성별과 출생 연도는 이 브라우저에만 저장돼요.</p>
        <p className="err" hidden={!err}>{err}</p>
        <button className="btn" type="submit">저장하고 티어 보기</button>
      </form>
    </Sheet>
  );
}

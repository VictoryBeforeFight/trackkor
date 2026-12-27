import { useState } from "react";
import { parseCrewInviteInput } from "../lib/crewLink";
import { tierImg } from "../lib/tier";
import { useApp } from "../state/AppContext";

/** SPEC v1.4 §2 — 크루가 없을 때. 메달 3개(실버·골드·플래티넘, 가운데를 위로) +
 * "크루 만들기" + 초대 링크 붙여넣기 칸. */
export default function CrewEmpty() {
  const { openSheet } = useApp();
  const [raw, setRaw] = useState("");

  const trimmed = raw.trim();
  const token = trimmed ? parseCrewInviteInput(trimmed) : null;
  const state: "empty" | "valid" | "invalid" = !trimmed ? "empty" : token ? "valid" : "invalid";

  function go() {
    if (!token) return;
    location.hash = "crew/" + token;
  }

  return (
    <div className="crewempty">
      <div className="medalpodium">
        <img src={tierImg("실버", 1, "s")} alt="" width={76} height={76} />
        <img src={tierImg("골드", 1, "s")} alt="" width={76} height={76} />
        <img src={tierImg("플래티넘", 1, "s")} alt="" width={76} height={76} />
      </div>
      <h2>아직 크루가 없어요</h2>
      <p>같이 달리는 사람들과 서로의 티어를 모아 봐요.</p>
      <button className="btn" type="button" onClick={() => openSheet({ type: "crewCreate" })}>크루 만들기</button>

      <div className="crewpaste">
        <p className="t">초대 링크를 받았나요?</p>
        <p className="d">받은 링크를 여기에 붙여 넣어도 들어갈 수 있어요.</p>
        <input
          className={state === "invalid" ? "bad" : state === "valid" ? "good" : ""}
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          placeholder="링크 붙여 넣기"
          aria-label="초대 링크"
          inputMode="url"
        />
        {state === "invalid" && <p className="msg bad">TRACK 초대 링크가 아니에요.</p>}
        <button className="btn crewsm" type="button" disabled={state !== "valid"} onClick={go}>
          링크로 들어가기
        </button>
      </div>
    </div>
  );
}

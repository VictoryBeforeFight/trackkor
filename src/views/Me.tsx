import { todayISO } from "../lib/date";
import { useApp } from "../state/AppContext";
import { UserIcon } from "../components/Icons";

export default function Me() {
  const { A, S, mutateS, openSheet } = useApp();
  const loggedIn = !!(A.token && A.nick);
  const races = S.races.filter((r) => r.date >= todayISO());

  function onAuthRow() {
    if (!A.token) { openSheet({ type: "auth" }); return; }
    if (!A.nick) { openSheet({ type: "nick" }); return; }
    openSheet({ type: "profile" });
  }

  return (
    <>
      <h1 className="view">내 정보</h1>
      <p className="sub">대회 일정, 목표, 로그인, 기록 보관을 여기서 관리해요</p>
      <div className="list">
        <a className="r" href="#race">
          <span className="avatar"><UserIcon /></span>
          <span>
            <b>대회 일정</b>
            <span>{races.length ? races[0].name + (races.length > 1 ? ` 외 ${races.length - 1}개` : "") : "등록한 대회가 없어요"}</span>
          </span>
          <span className="tc-chev">&rsaquo;</span>
        </a>
        <div className="r">
          <span>
            <b>주간 목표</b>
            <span>이번 주에 달릴 거리</span>
          </span>
          <span style={{ display: "flex", flexDirection: "row", alignItems: "center", gap: 6, flex: "none", whiteSpace: "nowrap" }}>
            <input
              type="number" min={1} max={300} step={1} defaultValue={S.goal || 25} className="numinput"
              onChange={(e) => {
                const v = +e.target.value;
                if (v > 0 && v <= 300) mutateS((s) => { s.goal = v; s.goalSet = true; });
              }}
            />km
          </span>
        </div>
        <button className="r" type="button" onClick={() => { openSheet({ type: "tierStart" }); }}>
          <span>
            <b>티어 정보</b>
            <span>{S.tierGender ? (S.tierGender === "m" ? "남성" : "여성") + (S.tierBirthYear ? `, ${S.tierBirthYear}년생` : "") : "설정 안 함"}</span>
          </span>
          <span className="tc-chev">&rsaquo;</span>
        </button>
        <button className="r" type="button" onClick={onAuthRow}>
          <span>
            <b>로그인과 기록 보관</b>
            <span>{loggedIn ? `${A.nick}님으로 로그인됨` : "로그인하면 랭킹에 기록을 올릴 수 있어요"}</span>
          </span>
          <span className="tc-chev">&rsaquo;</span>
        </button>
        <button className="r" type="button" onClick={() => openSheet({ type: "data" })}>
          <span>
            <b>내보내기와 불러오기</b>
            <span>기록을 파일로 저장하거나 불러와요</span>
          </span>
          <span className="tc-chev">&rsaquo;</span>
        </button>
      </div>
    </>
  );
}

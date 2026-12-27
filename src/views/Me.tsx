import { todayISO } from "../lib/date";
import { isAnonymousSession } from "../lib/crewClient";
import { isLoggedOut } from "../lib/screenStates";
import { useApp } from "../state/AppContext";

export default function Me() {
  const { A, S, mutateS, openSheet } = useApp();
  const loggedOut = isLoggedOut(A.token, isAnonymousSession(A));
  const loggedIn = !loggedOut && !!A.nick;
  const races = S.races.filter((r) => r.date >= todayISO());

  function onAuthRow() {
    // 세션 자체가 없으면 보통 로그인 시트. 익명(크루용 임시 계정)은 "로그인 안 한 상태"로
    // 보이지만(isLoggedOut), 실제로는 세션이 있으므로 프로필 창을 엽니다 — 프로필 창이
    // 익명일 때는 로그아웃 없이 "메일 연결하기"만 보여줍니다(D3, 익명 세션으로 로그아웃하면
    // 크루로 돌아갈 방법이 없어서).
    if (!A.token) { openSheet({ type: "auth" }); return; }
    if (isAnonymousSession(A)) { openSheet({ type: "profile" }); return; }
    if (!A.nick) { openSheet({ type: "nick" }); return; }
    openSheet({ type: "profile" });
  }

  return (
    <>
      <h1 className="view">내 정보</h1>
      <p className="sub">대회 일정, 목표, 로그인, 기록 보관을 여기서 관리해요</p>
      <div className="list">
        <a className="r" href="#race">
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

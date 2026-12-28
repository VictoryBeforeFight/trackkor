import { isAnonymousSession } from "../lib/crewClient";
import { useApp } from "../state/AppContext";
import Sheet from "../components/Sheet";

/** 익명 사용자(크루용 임시 계정)에게는 로그아웃을 두지 않습니다(D3) — 로그아웃하면 크루로
 * 돌아갈 방법이 없어지기 때문입니다. 대신 "메일 연결하기"로 보냅니다. */
export default function ProfileSheet() {
  const { A, closeSheet, crewLoad, openSheet, signOut } = useApp();
  const anon = isAnonymousSession(A);

  if (anon) {
    // 크루가 "확실히 있을 때"만 그 제목을 씁니다 — 조회가 아직 안 끝났거나 실패했거나
    // 애초에 크루가 없을 때 "크루에 참여 중"이라고 하면 안 됩니다(D3 재검수 9번).
    const inCrew = crewLoad.k === "ok" && !!crewLoad.crew;
    return (
      <Sheet>
        <h2>{inCrew ? "크루에 참여 중" : "메일 연결하기"}</h2>
        <p className="meta">메일을 연결하면 휴대폰을 바꿔도 크루가 그대로 있어요.</p>
        <button className="btn" type="button" onClick={() => openSheet({ type: "auth" })}>메일 연결하기</button>
        <p className="hint" style={{ marginTop: 14, textAlign: "center" }}>
          <a href="privacy.html" target="_blank" rel="noopener">개인정보처리방침</a> ·{" "}
          <a href="terms.html" target="_blank" rel="noopener">이용약관</a>
        </p>
      </Sheet>
    );
  }

  return (
    <Sheet>
      <h2>{A.nick}님</h2>
      <p className="meta">코스 랭킹에 {A.nick} 이름으로 참여 중이에요.</p>
      <button
        className="btn" type="button"
        onClick={() => { closeSheet(); location.hash = "#best"; }}
      >내 랭킹 보기</button>
      <div style={{ height: 10 }} />
      <button className="btn ghost sm" type="button" onClick={() => signOut()}>로그아웃</button>
      <p className="hint" style={{ marginTop: 14, textAlign: "center" }}>
        <a href="privacy.html" target="_blank" rel="noopener">개인정보처리방침</a> ·{" "}
        <a href="terms.html" target="_blank" rel="noopener">이용약관</a>
      </p>
    </Sheet>
  );
}

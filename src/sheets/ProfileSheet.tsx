import { useApp } from "../state/AppContext";
import Sheet from "../components/Sheet";

export default function ProfileSheet() {
  const { A, mutateS, closeSheet, signOut } = useApp();
  return (
    <Sheet>
      <h2>{A.nick}님</h2>
      <p className="meta">코스 랭킹에 {A.nick}(으)로 참여 중이에요.</p>
      <button
        className="btn" type="button"
        onClick={() => { mutateS((s) => { s.bestMode = "rank"; }); closeSheet(); location.hash = "#best"; }}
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

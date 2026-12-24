import { useApp } from "../state/AppContext";
import Sheet from "../components/Sheet";

export default function PhotoUnreadableSheet() {
  const { closeSheet } = useApp();
  return (
    <Sheet>
      <h2>사진을 열 수 없어요</h2>
      <p style={{ color: "var(--muted)", marginBottom: 16 }}>이 사진은 열 수 없어요. JPG나 PNG로 골라 주세요.</p>
      <button className="btn ghost sm" type="button" onClick={() => closeSheet()}>닫기</button>
    </Sheet>
  );
}

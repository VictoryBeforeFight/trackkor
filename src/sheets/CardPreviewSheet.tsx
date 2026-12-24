import { shareOrSaveBlob } from "../lib/shareCard";
import { useApp } from "../state/AppContext";
import Sheet from "../components/Sheet";

export default function CardPreviewSheet({ canvas }: { canvas: HTMLCanvasElement }) {
  const { closeSheet } = useApp();
  return (
    <Sheet>
      <h2>카드 미리보기</h2>
      <img
        src={canvas.toDataURL("image/png")} alt=""
        style={{ display: "block", maxHeight: "50vh", maxWidth: "100%", margin: "0 auto 16px", borderRadius: 14, objectFit: "contain" }}
      />
      <button className="btn" type="button" onClick={() => shareOrSaveBlob(canvas, true)}>공유하기</button>
      <div style={{ height: 8 }} />
      <button className="btn ghost sm" type="button" onClick={() => closeSheet()}>닫기</button>
    </Sheet>
  );
}

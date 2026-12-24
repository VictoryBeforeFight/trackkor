import { fmtTime } from "../lib/pace";
import { cHi, cLo } from "../lib/supabase";
import { useApp } from "../state/AppContext";
import Sheet from "../components/Sheet";

export default function NormSheet() {
  const { CO, coKm, closeSheet } = useApp();
  const km = coKm();
  const exKm = +(km + 0.05).toFixed(2);
  const exSec = Math.round(exKm * 300);
  const normSec = Math.round((exSec * km) / exKm);
  return (
    <Sheet>
      <h2>왜 환산하나요?</h2>
      <p className="meta">공정하게 줄을 세우기 위한 보정이에요.</p>
      <div className="tip">
        같은 둘레길을 돌아도 GPS에 찍히는 거리는 {(cLo(CO) / 1000).toFixed(1)}km에서 {(cHi(CO) / 1000).toFixed(1)}km까지 흩어져요.
        출발 지점이 몇십 미터 다르고, 안쪽·바깥쪽 라인을 타고, 신호에 걸려 기록이 끊기기 때문이에요.
      </div>
      <div className="tip">
        실측 시간을 그대로 줄 세우면 짧게 돈 사람이 자동으로 유리해져요.
        그래서 모든 기록을 {km.toFixed(1)}km 기준으로 환산해서 비교해요.
      </div>
      <div className="tip flat">
        <b className="num">환산 기록 = 실제 시간 × {km.toFixed(1)} ÷ 실제 거리</b><br />
        예) {exKm}km를 {fmtTime(exSec)}에 완주 → 환산 {fmtTime(normSec)}
      </div>
      <div style={{ height: 16 }} />
      <button className="btn ghost sm" type="button" onClick={() => closeSheet()}>알겠어요</button>
    </Sheet>
  );
}

import { TIER_ART, tierImg, tierStep } from "../lib/tier";
import { useApp } from "../state/AppContext";
import type { Season } from "../lib/season";

/* 시즌 마무리 화면 — 디자이너 시안이 나오기 전까지 쓰는 기본 화면(시안 아님, 실제 동작) */
export default function SeasonFinaleOverlay({ season }: { season: Season }) {
  const { closeSeasonFinale } = useApp();
  const art = TIER_ART[season.grade.family];
  return (
    <div className="promo-scrim season-finale" role="dialog" aria-modal="true" style={{ background: art.b }}>
      <button className="promo-x" type="button" aria-label="닫기" style={{ color: art.on }} onClick={closeSeasonFinale}>&times;</button>
      <div className="promo-stage">
        <img className="season-finale-medal" src={tierImg(season.grade.family, tierStep(season.grade.name))} alt="" />
      </div>
      <div className="promo-reveal" style={{ opacity: 1, transform: "none", pointerEvents: "auto" }}>
        <div className="promo-text">
          <h2 style={{ color: art.on }}>{season.label} 마무리</h2>
          <p className="promo-score" style={{ color: art.on }}>최고 {season.grade.name} · {season.score}점</p>
        </div>
        <div className="promo-actions">
          <button className="btn sm" type="button" onClick={closeSeasonFinale}>확인했어요</button>
        </div>
      </div>
    </div>
  );
}

import { useEffect, useRef } from "react";
import { TIER_ART, computeTier, tierImg, tierStep } from "../lib/tier";
import { currentSeasonView, seasonDateRange, type Season } from "../lib/season";
import { loadImg, playTierUp, shareSeasonColorCard } from "../lib/shareCard";
import { todayISO } from "../lib/date";
import { trackTier } from "../lib/analytics";
import { useApp } from "../state/AppContext";

/* 시즌 마무리 화면 — 승급 연출(PromoteOverlay)과 같은 메달 회전·색 번짐을 그대로 쓰되,
   끝에는 단색이 아니라 그 시즌 최고 등급의 그라디언트(a→b)로 남습니다. */
export default function SeasonFinaleOverlay({ season }: { season: Season }) {
  const { S, closeSeasonFinale } = useApp();
  const art = TIER_ART[season.grade.family];
  const cvRef = useRef<HTMLCanvasElement>(null);
  const floodRef = useRef<HTMLDivElement>(null);
  const revealRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const cv = cvRef.current!, flood = floodRef.current!, reveal = revealRef.current!;
    const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const family = season.grade.family, step = tierStep(season.grade.name);

    let started = false, closed = false;
    let still: HTMLImageElement | null = null;
    let turn: HTMLImageElement | null | false = null;
    let stop: (() => void) | null = null;
    const timers: ReturnType<typeof setTimeout>[] = [];

    function drawStill() {
      const ctx = cv.getContext("2d")!;
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.drawImage(still!, 0, 0, cv.width, cv.height);
    }
    function applyGradient() {
      if (!closed) flood.parentElement!.style.background = `linear-gradient(160deg, ${art.a}, ${art.b})`;
    }
    function start() {
      if (started || closed || !still) return;
      started = true;
      timers.forEach((id) => clearTimeout(id));
      stop = playTierUp(cv, flood, reveal, turn || null, still, family, reduced);
      // playTierUp이 3.6초 뒤 단색(art.b)으로 끝내는데, 시즌 마무리는 그라디언트로 남깁니다.
      if (reduced) applyGradient(); else timers.push(setTimeout(applyGradient, 3650));
    }
    loadImg(tierImg(family, step)).then((im) => {
      if (closed || !im) return;
      still = im;
      if (started) { drawStill(); return; }
      if (reduced || turn === false || turn) { start(); return; }
      drawStill();
      cv.style.transform = "scale(.7)";
      cv.style.filter = "brightness(.08)";
      timers.push(setTimeout(start, 1500));
    });
    if (!reduced) {
      loadImg(tierImg(family, step, "turn")).then((im) => {
        if (!im) { turn = false; start(); return; }
        const decoded = (im as any).decode ? (im as any).decode().catch(() => {}) : Promise.resolve();
        decoded.then(() => { if (!started) { turn = im; start(); } });
      });
    }
    timers.push(
      setTimeout(() => {
        if (started || closed || still) return;
        started = true;
        flood.style.display = "none";
        applyGradient();
        reveal.style.opacity = "1";
        reveal.style.transform = "none";
        reveal.style.pointerEvents = "";
      }, 3000)
    );

    return () => {
      closed = true;
      timers.forEach((id) => clearTimeout(id));
      if (stop) stop();
    };
  }, [season.grade.family, season.grade.name, art.a, art.b]);

  const cur = computeTier(S.runs, S.tierGender, S.tierBirthYear);
  const newSeason = currentSeasonView(S.runs, S.tierGender, S.tierBirthYear, todayISO());
  const boxCopy = cur?.resting
    ? "5km 한 번이면 티어가 돌아와요"
    : newSeason?.grade
    ? `${newSeason.label}도 벌써 시작했어요. 계속 이어가요`
    : `${newSeason ? newSeason.label : "새 시즌"}, 같이 뛰어요`;

  function makeCard() {
    trackTier("share");
    shareSeasonColorCard(
      season.label, seasonDateRange(season), season.grade.name, season.score, season.grade.family, tierStep(season.grade.name)
    );
  }

  return (
    <div className="promo-scrim season-finale" role="dialog" aria-modal="true">
      <div className="promo-flood" ref={floodRef} />
      <button className="promo-x" type="button" aria-label="닫기" style={{ color: art.on }} onClick={closeSeasonFinale}>&times;</button>
      <div className="promo-stage">
        <canvas className="promo-medal" ref={cvRef} width={840} height={840} aria-hidden="true" />
      </div>
      <div className="promo-reveal" ref={revealRef}>
        <div className="promo-text">
          <h2 style={{ color: art.on }}>{season.label} 마무리</h2>
          <p className="promo-score" style={{ color: art.on }}>최고 {season.grade.name} · {season.score}점</p>
          <p className="season-finale-box" style={{ color: art.on }}>{boxCopy}</p>
        </div>
        <div className="promo-actions">
          <button className="btn sm" type="button" onClick={makeCard}>시즌 카드 만들기</button>
          <button className="btn ghost sm" type="button" onClick={closeSeasonFinale}>닫기</button>
        </div>
      </div>
    </div>
  );
}

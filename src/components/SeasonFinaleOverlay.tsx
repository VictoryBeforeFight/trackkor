import { useEffect, useRef } from "react";
import { TIER_ART, computeTier, eul, eun, ro, tierImg, tierStep } from "../lib/tier";
import { currentSeasonView, seasonDateRange, seasonDay, seasonIGa, seasonLabelNbsp, type Season } from "../lib/season";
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
      // playTierUp이 회전이 끝나는 바로 그 프레임에 단색(art.b)으로 바꾸는데, 시즌 마무리는
      // 그라디언트로 남겨야 해서 onDone으로 같은 순간에 덮어씁니다. 느린 기기라 회전이 늦게
      // 끝나도 고정 시간(setTimeout)이 아니라 실제 끝나는 시점에 맞춰져서, 배경이 먼저
      // 바뀌었다가 단색으로 되돌아가는 일이 없습니다.
      stop = playTierUp(cv, flood, reveal, turn || null, still, family, reduced, applyGradient);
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
  const newLabel = newSeason ? newSeason.label : "새 시즌";
  let boxLine1: string, boxLine2: string;
  if (cur?.resting) {
    boxLine1 = `지금 티어 ${cur.grade.name}${eun(cur.grade.name)} 쉬는 중이에요`;
    boxLine2 = `5km 한\u00A0번이면 티어가 돌아오고, ${seasonLabelNbsp(newLabel)} 메달도 생겨요.`;
  } else {
    boxLine1 = cur ? `지금 티어 ${cur.grade.name}${eun(cur.grade.name)} 그대로예요` : `${seasonLabelNbsp(newLabel)}${seasonIGa(newLabel)} 시작됐어요`;
    boxLine2 = newSeason?.grade
      ? `${seasonLabelNbsp(newLabel)}${eun(newLabel)} ${seasonDay(newSeason.from)}에 시작했어요.`
      : `${seasonLabelNbsp(newLabel)}${eun(newLabel)} ${newSeason ? seasonDay(newSeason.from) : ""}에 시작했어요. 5km 한\u00A0번이면 새 시즌 메달이 생겨요.`;
  }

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
      <div className="promo-body">
        <div className="promo-stage">
          <canvas className="promo-medal" ref={cvRef} width={840} height={840} aria-hidden="true" />
        </div>
        <div className="promo-reveal" ref={revealRef}>
          <div className="promo-text">
            <h2 className="season-finale-title" style={{ color: art.on }}>
              {seasonLabelNbsp(season.label)}{eul(season.label)}<br />{season.grade.name}{ro(season.grade.name)} 마쳤어요
            </h2>
            <p className="season-finale-sub" style={{ color: art.on }}>
              {seasonDay(season.from)}부터 {seasonDay(season.to)}까지 가장 높았던 티어예요.
            </p>
            <div className="season-finale-box" style={{ background: `color-mix(in srgb, ${art.b} 45%, transparent)`, color: art.on }}>
              <p>{boxLine1}</p>
              <p>{boxLine2}</p>
            </div>
          </div>
          <div className="promo-actions">
            <button className="season-finale-cta" type="button" style={{ background: art.on, color: art.b }} onClick={makeCard}>시즌 카드 만들기</button>
            <button className="season-finale-close" type="button" style={{ color: art.on }} onClick={closeSeasonFinale}>닫기</button>
            <p className="season-finale-foot" style={{ color: art.on }}>기록은 그대로 남아요. 파일 보관은 내 정보의 내보내기에서 할 수 있어요.</p>
          </div>
        </div>
      </div>
    </div>
  );
}

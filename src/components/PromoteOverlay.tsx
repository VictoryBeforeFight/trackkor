import { useEffect, useRef } from "react";
import { TIER_ART, eyo, ro, tierImg, tierStep, type GradeInfo } from "../lib/tier";
import { loadImg, playTierUp, shareTierColorCard } from "../lib/shareCard";
import { trackTier } from "../lib/analytics";
import { useApp } from "../state/AppContext";

/* 전체화면 승급/첫 공개 연출 — 사라진 tierUpSheet를 대신합니다 */
export default function PromoteOverlay({ grade, score, isFirst }: { grade: GradeInfo; score: number; isFirst: boolean }) {
  const { closePromote } = useApp();
  const art = TIER_ART[grade.family];
  const cvRef = useRef<HTMLCanvasElement>(null);
  const floodRef = useRef<HTMLDivElement>(null);
  const revealRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const cv = cvRef.current!, flood = floodRef.current!, reveal = revealRef.current!;
    const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const family = grade.family, step = tierStep(grade.name);

    /* turn(회전 스프라이트)과 still(정지 메달)을 따로 기다립니다 — 둘을 묶어서 기다리면 still이 먼저 와도
       turn이 늦을 때 메달 자리가 통째로 비게 됩니다. still만 와도 연출을 시작할 수 있고, turn은
       still 도착 후 1.5초만 더 기다렸다가 없으면 포기합니다(이후엔 playTierUp이 still을 CSS로 돌립니다).
       still조차 3초 안에 안 오면 이름·버튼부터 보여주고, 메달은 오는 대로 그립니다. */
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
    function start() {
      if (started || closed || !still) return;
      started = true;
      timers.forEach((id) => clearTimeout(id));
      stop = playTierUp(cv, flood, reveal, turn || null, still, family, reduced);
    }
    loadImg(tierImg(family, step)).then((im) => {
      if (closed || !im) return;
      still = im;
      if (started) { drawStill(); return; } // 이름/버튼부터 보여준 뒤 뒤늦게 도착 - 애니메이션 없이 그려만 둠
      if (reduced || turn === false || turn) { start(); return; } // 움직임 줄이기거나 turn 결과가 이미 나와 있으면 바로 시작
      drawStill();
      cv.style.transform = "scale(.7)";
      cv.style.filter = "brightness(.08)";
      timers.push(setTimeout(start, 1500)); // turn을 1.5초만 더 기다림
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
        if (started || closed || still) return; // still조차 3초 안에 안 옴 - 이름/버튼부터 노출
        started = true;
        flood.style.display = "none";
        flood.parentElement!.style.background = TIER_ART[family].b;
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
  }, [grade.family, grade.name]);

  return (
    <div className="promo-scrim" role="dialog" aria-modal="true">
      <div className="promo-flood" ref={floodRef} />
      <button className="promo-x" type="button" aria-label="닫기" style={{ color: art.on }} onClick={() => closePromote()}>&times;</button>
      <div className="promo-body">
        <div className="promo-stage">
          <canvas className="promo-medal" ref={cvRef} width={840} height={840} aria-hidden="true" />
        </div>
        <div className="promo-reveal" ref={revealRef}>
          <div className="promo-text">
            <h2 style={{ color: art.on }}>{grade.name}{isFirst ? eyo(grade.name) + "!" : ro(grade.name) + " 올라갔어요!"}</h2>
            <p className="promo-score" style={{ color: art.on }}>{score}점</p>
          </div>
          <div className="promo-actions">
            <button
              className="btn sm" type="button"
              onClick={() => { trackTier("share"); shareTierColorCard(grade.name, score, grade.family, tierStep(grade.name)); }}
            >카드 공유하기</button>
            <button className="btn ghost sm" type="button" onClick={() => closePromote()}>닫기</button>
          </div>
        </div>
      </div>
    </div>
  );
}

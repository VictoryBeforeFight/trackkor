import { useEffect, useRef } from "react";
import { tierImg } from "../lib/tier";

/* 티어 상세 시트의 회전 메달 — -spin 스프라이트(5x5, 25프레임)를 이 화면을 열 때만 불러옵니다.
   포인터를 좌우로 움직이면 따라 돌고, 손을 떼면 정면 프레임(12)으로 돌아옵니다. */
export default function TierMedalCanvas(
  { family, step, grayscale }: { family: string; step: number; grayscale?: boolean },
) {
  const cvRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cvNode = cvRef.current;
    if (!cvNode) return;
    const cv: HTMLCanvasElement = cvNode;
    const ctx = cv.getContext("2d")!;
    const REST = 12;
    let cur = REST;
    let tgt = REST;
    let raf: number | null = null;
    const img = new Image();
    const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    function drawFrame(idx: number) {
      if (!img.complete || !img.naturalWidth) return;
      const cols = 5;
      const fw = img.naturalWidth / cols;
      const fh = img.naturalHeight / cols;
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.drawImage(img, col * fw, row * fh, fw, fh, 0, 0, cv.width, cv.height);
    }
    img.onload = () => drawFrame(REST);
    img.src = tierImg(family, step, "spin");
    if (reduced) return;

    function loop() {
      cur += (tgt - cur) * 0.18;
      drawFrame(Math.round(((Math.round(cur) % 25) + 25) % 25));
      if (Math.abs(tgt - cur) > 0.05) {
        raf = requestAnimationFrame(loop);
      } else {
        cur = tgt;
        raf = null;
      }
    }
    function wake() { if (!raf) loop(); }
    function onMove(e: PointerEvent) {
      const b = cv.getBoundingClientRect();
      const rel = (e.clientX - b.left) / b.width;
      tgt = REST - (rel - 0.5) * 24;
      wake();
    }
    function onLeave() { tgt = REST; wake(); }
    cv.addEventListener("pointermove", onMove);
    cv.addEventListener("pointerleave", onLeave);
    loop();
    return () => {
      if (raf) cancelAnimationFrame(raf);
      cv.removeEventListener("pointermove", onMove);
      cv.removeEventListener("pointerleave", onLeave);
    };
  }, [family, step]);

  return (
    <div className="tier-medal-wrap">
      <canvas
        ref={cvRef} id="tierMedalCv" width={520} height={520} aria-hidden="true"
        style={grayscale ? { filter: "grayscale(1)" } : undefined}
      />
    </div>
  );
}

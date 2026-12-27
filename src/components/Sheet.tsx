import { useEffect, useState, type ReactNode } from "react";
import { useApp } from "../state/AppContext";

export function lockScroll() {
  if (document.body.classList.contains("scroll-locked")) return;
  const y = window.scrollY || window.pageYOffset || 0;
  document.body.style.top = "-" + y + "px";
  document.body.classList.add("scroll-locked");
  document.body.dataset.scrollY = String(y);
}
export function unlockScroll() {
  if (!document.body.classList.contains("scroll-locked")) return;
  const y = +(document.body.dataset.scrollY || 0);
  document.body.classList.remove("scroll-locked");
  document.body.style.top = "";
  // 레이아웃을 동기적으로 확정시켜(reflow) 바로 아래 scrollTo가 0으로 잘리지 않게 합니다.
  // eslint-disable-next-line @typescript-eslint/no-unused-expressions
  document.body.offsetHeight;
  window.scrollTo(0, y);
}

export default function Sheet({ children }: { children: ReactNode }) {
  const { closeSheet } = useApp();
  const [kbOffset, setKbOffset] = useState(0);
  const [vvHeight, setVvHeight] = useState<number | null>(null);

  useEffect(() => {
    lockScroll();
    return () => unlockScroll();
  }, []);

  // 키보드가 올라오면(SPEC §3) 시트가 키보드 바로 위에 붙고 "만들기"가 늘 보여야 합니다 —
  // 고정 레이아웃(100dvh 기준)은 소프트 키보드가 올라와도 따라가지 않아서, visualViewport의
  // height/offsetTop으로 키보드 높이를 직접 재서 시트를 그만큼 끌어올립니다. visualViewport가
  // 없는 환경(검수 피드백에서도 "없으면 지금 방식 유지"로 확인됨)에서는 기존 방식(88dvh+스크롤)
  // 그대로입니다. 실제 아이폰에서의 확인은 출시 전 별도로 합니다.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    function onResize() {
      const kb = Math.max(0, window.innerHeight - vv!.height - vv!.offsetTop);
      const open = kb > 60;
      setKbOffset(open ? kb : 0);
      setVvHeight(open ? vv!.height : null);
    }
    vv.addEventListener("resize", onResize);
    vv.addEventListener("scroll", onResize);
    onResize();
    return () => {
      vv.removeEventListener("resize", onResize);
      vv.removeEventListener("scroll", onResize);
    };
  }, []);

  return (
    <div
      className="scrim"
      onClick={(e) => { if (e.target === e.currentTarget) closeSheet(); }}
    >
      <div
        className="sheetwrap"
        style={kbOffset ? { transform: `translateY(-${kbOffset}px)` } : undefined}
      >
        <div
          className={"sheet" + (kbOffset ? " kb" : "")}
          role="dialog" aria-modal="true"
          style={vvHeight ? { maxHeight: `${vvHeight - 24}px` } : undefined}
        >
          <button className="sheet-x" type="button" aria-label="닫기" onClick={() => closeSheet()}>&times;</button>
          {children}
        </div>
      </div>
    </div>
  );
}

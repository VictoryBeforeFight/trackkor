import { useEffect, type ReactNode } from "react";
import { useApp } from "../state/AppContext";

function lockScroll() {
  if (document.body.classList.contains("scroll-locked")) return;
  const y = window.scrollY || window.pageYOffset || 0;
  document.body.style.top = "-" + y + "px";
  document.body.classList.add("scroll-locked");
  document.body.dataset.scrollY = String(y);
}
function unlockScroll() {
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
  useEffect(() => {
    lockScroll();
    return () => unlockScroll();
  }, []);
  return (
    <div
      className="scrim"
      onClick={(e) => { if (e.target === e.currentTarget) closeSheet(); }}
    >
      <div className="sheetwrap">
        <div className="sheet" role="dialog" aria-modal="true">
          <button className="sheet-x" type="button" aria-label="닫기" onClick={() => closeSheet()}>&times;</button>
          {children}
        </div>
      </div>
    </div>
  );
}

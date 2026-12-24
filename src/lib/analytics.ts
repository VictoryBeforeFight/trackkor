declare global {
  interface Window {
    va?: (...args: unknown[]) => void;
  }
}

/* 무료 요금제에는 Vercel Web Analytics의 커스텀 이벤트가 없어서, 가상 페이지뷰로 셉니다. */
export function trackTier(name: string): void {
  try {
    if (window.va) window.va("pageview", { route: "/event/tier-" + name, path: "/event/tier-" + name });
  } catch {
    /* ignore */
  }
}

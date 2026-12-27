/** 크루 화면 여러 곳에서 쓰는 작은 선 아이콘들(18px) — 검수 피드백: ✓/✕ 글자 대신 아이콘,
 * 링크 상자·"링크 복사" 버튼에 링크 아이콘. 색은 currentColor라 쓰는 곳의 글자색을 따릅니다. */
export function LinkGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M9.5 14.5l5-5M8 9l-1.5 1.5a3.5 3.5 0 0 0 5 5L13 14M16 15l1.5-1.5a3.5 3.5 0 0 0-5-5L11 10" />
    </svg>
  );
}
export function CheckGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 12l5 5L20 6" />
    </svg>
  );
}
export function XGlyph() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
      <path d="M5 5l14 14M19 5L5 19" />
    </svg>
  );
}

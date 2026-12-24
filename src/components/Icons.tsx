export function TabIcon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: d }} />
  );
}
export const TAB_ICONS: Record<string, string> = {
  home: '<path d="M3 11l9-8 9 8v10h-6v-6H9v6H3z"/>',
  runs: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  best: '<path d="M5 21V10M12 21V4M19 21V14"/>',
  race: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
};
export function UserIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c0-4 4-6 8-6s8 2 8 6" />
    </svg>
  );
}

export function TabIcon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" dangerouslySetInnerHTML={{ __html: d }} />
  );
}
export const TAB_ICONS: Record<string, string> = {
  home: '<path d="M3 11l9-8 9 8v10h-6v-6H9v6H3z"/>',
  runs: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  best: '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1 5 3.5 5M17 6h3c0 3-1 5-3.5 5M12 14v3M8 20h8"/>',
  tier: '<circle cx="12" cy="14" r="6"/><path d="M8.5 9 6 3M15.5 9 18 3M12 11.5v5"/>',
  race: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
};
export function UserIcon() {
  return (
    <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="8" r="4" />
      <path d="M4 20c0-4 4-6 8-6s8 2 8 6" />
    </svg>
  );
}
export function CheckIcon({ size = 20 }: { size?: number }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 12.5l5 5L20 6" />
    </svg>
  );
}
export function PhoneIllus() {
  return (
    <svg viewBox="0 0 48 64" width="48" height="64" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="4" y="2" width="40" height="60" rx="8" />
      <path d="M13 40l7-10 6 6 9-15" />
      <circle cx="24" cy="54" r="1.6" fill="currentColor" stroke="none" />
    </svg>
  );
}

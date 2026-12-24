export function LaneT({ size = 19 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 100 100" width={size} height={size} aria-hidden="true"
      fill="none" stroke="currentColor" strokeWidth="13"
    >
      <path d="M8 18H92M8 37H19Q41 37 41 59V92M92 37H81Q59 37 59 59V92" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="logo" role="img" aria-label="TRACK">
      <LaneT />
      RACK
    </span>
  );
}

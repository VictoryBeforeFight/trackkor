/* F1에서 받은 새 색 값들 — 아직 어떤 화면도 이 값을 쓰지 않습니다(화면 쪽 라이트모드 전환은
   F2/E에서 진행). 여기 모아 두고, 실제로 쓸 때(라이트 모드 배경·E의 티어 그래프) 가져다 씁니다. */

/** 기본 표면·텍스트 토큰. 다크는 기존 styles.css :root 값 그대로이고, 라이트는 새로 받은 값. */
export const BASE_TOKENS = {
  light: { bg: "#FFFFFF", surface: "#F2F4F5", surface2: "#E4E7EA", fg: "#14161A", muted: "#5B626B", line: "#E2E5E8" },
  dark: { bg: "#101216", surface: "#1B1F24", surface2: "#272C33", fg: "#F4F5F2", muted: "#A2A9B2", line: "#2B3037" },
} as const;

/** 티어 배경(TIER_ART)의 라이트 모드 보정 — 글자가 잘 안 보이던 두 패밀리만. 나머지는 기존 값 그대로 씀. */
export const TIER_BG_LIGHT_FIX: Partial<Record<string, string>> = {
  bronze: "#AE6043",
  platinum: "#26817C",
};

/** E(티어 그래프)의 라이트 화면 선 색 — 다크 화면은 기존 TIER_ART[family].ui 값을 그대로 씀. */
export const TIER_GRAPH_LINE_LIGHT: Record<string, string> = {
  bronze: "#CB8264",
  silver: "#8896A6",
  gold: "#B98D0E",
  platinum: "#3BA39A",
  diamond: "#6690FF",
  master: "#F06688",
  challenger: "#7CA000",
};

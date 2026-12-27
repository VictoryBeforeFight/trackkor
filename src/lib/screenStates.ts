/** 화면마다 "지금 어떤 상태를 보여줄지"를 정하는 순수 함수들. 뷰 컴포넌트는 이 결과만
 * 보고 분기하고, 판단 자체는 여기서 테스트합니다. */
import { computeTier, hasTierProfile, type Gender, type Run } from "./tier";

export type TierViewState = "no-profile" | "no-record" | "resting" | "normal";

/** 티어 탭(그리고 홈 티어 카드)에서 어떤 화면을 보일지. */
export function decideTierViewState(
  tierGender: Gender | "" | undefined,
  tierBirthYear: number | undefined,
  runs: Run[],
): TierViewState {
  if (!hasTierProfile(tierGender, tierBirthYear)) return "no-profile";
  const t = computeTier(runs, tierGender, tierBirthYear);
  if (!t) return "no-record";
  if (t.resting) return "resting";
  return "normal";
}

/** 익명 로그인은 "메일로 로그인"이 아니라 크루에 들어가려고만 임시로 받은 계정이라, 코스
 * 랭킹 화면(내 기록 올리기 CTA·설정의 계정 표시)에서는 그냥 로그아웃 상태처럼 보여야 합니다. */
export function isLoggedOutForRanking(token: string | undefined, isAnonymous: boolean): boolean {
  return !token || isAnonymous;
}

export type RankBannerState = "none" | "offline-with-cache" | "offline-empty";

/** 랭킹 탭 위 오프라인 띠 — 네트워크 자체가 끊겼거나(online=false) 마지막 조회가
 * 실패했을 때(boardError) 보여줍니다. 불러오지 못한 걸 "빈 목록"으로 보여주면 안 되므로,
 * 이전에 받아 둔 목록(hasCachedBoard)이 있는지로 문구를 나눕니다. */
export function decideRankBanner(online: boolean, boardError: boolean, hasCachedBoard: boolean): RankBannerState {
  if (online && !boardError) return "none";
  return hasCachedBoard ? "offline-with-cache" : "offline-empty";
}

/** 크루 화면(SPEC v1.4 §6) 순수 로직 — 정렬·분포·승급 목록. CrewScreen.tsx이 이 함수들로만
 * 데이터를 가공해서, 정렬·집계 규칙을 화면 코드 없이 따로 테스트할 수 있게 둡니다. */
import { FAMILIES, gradeRank } from "./tier";
import type { CrewMember } from "./crew";

function byNickname(a: CrewMember, b: CrewMember): number {
  return a.nickname.localeCompare(b.nickname, "ko");
}
function byTierRankDesc(a: CrewMember, b: CrewMember): number {
  return gradeRank(b.tier_name || "") - gradeRank(a.tier_name || "");
}

/** 크루원 목록 정렬 — 티어 있는 사람(높은 티어부터, 같으면 가나다순) → 쉬는 사람(쉬기 전
 * 티어가 높은 순, 같으면 가나다순) → 티어 없는 사람(가나다순). */
export function sortedCrewMembers(members: CrewMember[]): CrewMember[] {
  const active = members.filter((m) => m.tier_name && !m.resting);
  const resting = members.filter((m) => m.tier_name && m.resting);
  const none = members.filter((m) => !m.tier_name);
  active.sort((a, b) => byTierRankDesc(a, b) || byNickname(a, b));
  resting.sort((a, b) => byTierRankDesc(a, b) || byNickname(a, b));
  none.sort(byNickname);
  return [...active, ...resting, ...none];
}

export interface TierDistSlot {
  family: string;
  count: number;
}
/** 티어 분포 — 티어가 있고 쉬지 않는 사람만 셉니다(SPEC). FAMILIES 순서(브론즈→챌린저, 4+3
 * 두 줄로 쓰려고 기존 메달장과 같은 순서를 씁니다). */
export function tierDistribution(members: CrewMember[]): TierDistSlot[] {
  const counts: Record<string, number> = {};
  for (const f of FAMILIES) counts[f] = 0;
  for (const m of members) {
    if (!m.tier_name || m.resting) continue;
    const family = m.tier_name.split(" ")[0];
    if (family in counts) counts[family] += 1;
  }
  return FAMILIES.map((family) => ({ family, count: counts[family] }));
}
export function restingCount(members: CrewMember[]): number {
  return members.filter((m) => m.tier_name && m.resting).length;
}
export function noTierCount(members: CrewMember[]): number {
  return members.filter((m) => !m.tier_name).length;
}

/** 이번 달 승급 — promoted_from이 있는 사람만, 지금 티어가 높은 순(같으면 닉네임 가나다순). */
export function promotedThisMonth(members: CrewMember[]): CrewMember[] {
  return members
    .filter((m) => m.promoted_from)
    .sort((a, b) => byTierRankDesc(a, b) || byNickname(a, b));
}

/** next_leader_member_id로 다음 크루장이 될 사람의 닉네임을 찾습니다(나가기 확인 문구용). */
export function nextLeaderNickname(members: CrewMember[], nextLeaderMemberId: string | null): string | null {
  if (!nextLeaderMemberId) return null;
  return members.find((m) => m.id === nextLeaderMemberId)?.nickname ?? null;
}

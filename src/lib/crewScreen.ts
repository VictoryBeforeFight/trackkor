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

/** 크루 카드(SPEC §9)에 필요한 수치를 미리 뽑아 둡니다 — 카드를 그리는 쪽(shareCard.ts)이
 * 집계 규칙을 몰라도 되게. dist는 챌린저→브론즈(카드는 화면의 tierDistribution과 반대 순서). */
export interface CrewCardData {
  crewName: string;
  total: number;
  counted: number; // 티어가 있고 쉬지 않아서 막대에 들어간 사람 수(막대 합)
  resting: number;
  noTier: number;
  dist: TierDistSlot[];
}
export function crewCardData(crewName: string, members: CrewMember[]): CrewCardData {
  const dist = [...tierDistribution(members)].reverse();
  const counted = dist.reduce((sum, d) => sum + d.count, 0);
  return { crewName, total: members.length, counted, resting: restingCount(members), noTier: noTierCount(members), dist };
}

/** 셀 수 있는 티어가 있는 사람이 한 명도 없으면 카드를 만들지 않습니다(SPEC §9). */
export function crewCardAvailable(data: CrewCardData): boolean {
  return data.counted > 0;
}

export function crewCardBigLine(data: CrewCardData): string {
  return data.counted < data.total
    ? `크루원 ${data.total}명 중 ${data.counted}명의 티어`
    : `크루원 ${data.total}명의 티어`;
}

export function crewCardSmallLine(data: CrewCardData): string | null {
  const parts: string[] = [];
  if (data.resting > 0) parts.push(`쉬는 중 ${data.resting}명`);
  if (data.noTier > 0) parts.push(`티어 없음 ${data.noTier}명`);
  if (parts.length === 0) return null;
  return `${parts.join(", ")}은 빼고 셌어요.`;
}

/** 티어 막대 폭(최대 360px) — 가장 많은 티어가 꽉 차고, 1명 이상이면 최소 4%(SPEC §9). */
export function crewCardBarWidth(count: number, maxCount: number): number {
  if (count <= 0 || maxCount <= 0) return 0;
  return Math.max(360 * 0.04, (count / maxCount) * 360);
}

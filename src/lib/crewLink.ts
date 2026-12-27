/** 크루 초대 링크 — 만들기(주소 조립)와 붙여넣기(토큰 뽑기) 양쪽에서 씁니다. 해시 라우팅과
 * 맞춰 "#crew/<invite_token>" 모양을 씁니다(다른 탭처럼 location.hash만으로 열림). */
export function crewInviteUrl(inviteToken: string): string {
  return `${location.origin}${location.pathname}#crew/${inviteToken}`;
}

/** 화면2의 "붙여넣는 칸" 판정 — 전체 주소를 붙여넣어도, #crew/<토큰>만 붙여넣어도, 토큰만
 * 쳐 넣어도 인식합니다. 못 알아보면 null("TRACK 초대 링크가 아니에요"로 이어짐). */
export function parseCrewInviteInput(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  const m = v.match(/#?crew\/([A-Za-z0-9_-]+)/);
  if (m) return m[1];
  // 주소나 #도 없이 토큰만 붙여넣은 경우 — uuid 모양일 때만 인정(아무 글자나 토큰으로 치면
  // 오타도 "맞는 링크"로 보여서 혼란스러움).
  if (/^[0-9a-fA-F-]{8,}$/.test(v)) return v;
  return null;
}

/** hash(예: "crew/11111111-...")에서 토큰만 뽑습니다. App.tsx의 라우팅에서 씁니다. */
export function crewTokenFromHash(hash: string): string | null {
  const m = hash.match(/^crew\/(.+)$/);
  return m ? m[1] : null;
}

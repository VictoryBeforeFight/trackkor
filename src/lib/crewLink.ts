/** 크루 초대 링크 — 만들기(주소 조립)와 붙여넣기(토큰 뽑기) 양쪽에서 씁니다. 해시 라우팅과
 * 맞춰 "#crew/<invite_token>" 모양을 씁니다(다른 탭처럼 location.hash만으로 열림). */
export function crewInviteUrl(inviteToken: string): string {
  return `${location.origin}${location.pathname}#crew/${inviteToken}`;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** invite_token이 uuid 모양인지만 봅니다 — 실제 서버의 p_invite_token은 uuid 컬럼이라, 이
 * 모양이 아니면 서버에 물어볼 것도 없이 "쓸 수 없는 링크"로 보냅니다(검수 피드백). */
export function isCrewInviteToken(s: string): boolean {
  return UUID_RE.test(s);
}

/** 문장 속에 섞여 있어도(카카오톡으로 문구와 함께 공유한 링크 등) "crew/<uuid>" 모양을
 * 찾습니다. 토큰 부분이 uuid가 아니면(오타·다른 글·전화번호 등) 못 찾은 것으로 봅니다. */
function findInviteToken(v: string): string | null {
  const m = v.match(/crew\/([0-9a-f-]{36})/i);
  return m && isCrewInviteToken(m[1]) ? m[1] : null;
}

/** 화면2의 "붙여넣는 칸" 판정 — 전체 주소를 붙여넣어도, #crew/<토큰>만 붙여넣어도, 토큰만
 * 쳐 넣어도 인식합니다. 주소가 있으면(http/https) 이 앱 자신의 주소일 때만 인정합니다 —
 * 다른 서비스 주소에 우연히 "crew/<무엇>"이 있어도 받아주면 안 되므로(검수 피드백).
 * 주소 없이 토큰(또는 "crew/<토큰>")만 붙여넣은 경우는 도메인을 알 수 없으니 그대로 받습니다.
 * 못 알아보면 null("TRACK 초대 링크가 아니에요"로 이어짐). */
export function parseCrewInviteInput(raw: string): string | null {
  const v = raw.trim();
  if (!v) return null;
  const urlRe = /https?:\/\/([^/\s]+)([^\s]*)/gi;
  const urls = [...v.matchAll(urlRe)];
  if (urls.length > 0) {
    // 주소가 둘 이상 섞여 있어도(예: 안내 문구에 다른 사이트 링크가 같이 있는 경우) 전부
    // 보고, 이 앱 자신의 주소인 것을 찾습니다(첫 주소만 보던 버그 — 검수 피드백). 대문자
    // 도메인도 같은 것으로 봅니다.
    for (const m of urls) {
      const host = m[1].replace(/:\d+$/, "").toLowerCase();
      if (typeof location !== "undefined" && host === location.hostname.toLowerCase()) {
        return findInviteToken(m[2]) ?? findInviteToken(v);
      }
    }
    return null; // 주소가 있었는데 전부 이 서비스 주소가 아님
  }
  const found = findInviteToken(v);
  if (found) return found;
  return isCrewInviteToken(v) ? v : null;
}

/** hash(예: "crew/11111111-...")에서 토큰 부분만 뽑아 App.tsx의 라우팅에 씁니다. 여기서는
 * "crew/" 뒤에 뭐가 와도(uuid가 아니어도, "?utm=1" 같은 꼬리가 붙어도) 일단 뽑기만 합니다 —
 * uuid인지는 CrewInvite.tsx가 화면을 그리면서 확인해서 "쓸 수 없는 링크"로 보냅니다. 여기서
 * null로 돌리면 "#crew/..." 주소가 랭킹/홈 등 엉뚱한 화면으로 떨어지게 되므로(검수 피드백),
 * "crew/" 다음에 뭔가 있기만 하면 그 라우팅은 CrewInvite로 보냅니다. */
export function crewTokenFromHash(hash: string): string | null {
  const m = hash.match(/^crew\/(.+)$/);
  if (!m) return null;
  const token = m[1].split("?")[0].split("#")[0];
  return token || null;
}

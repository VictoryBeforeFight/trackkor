/** 한글 "은/는" 조사 — 크루 이름처럼 미리 알 수 없는 말 뒤에 붙일 때 씁니다. 마지막 글자가
 * 한글 음절(가~힣)이면 받침 유무로 정확히 고릅니다. 한글이 아닌 마지막 글자(숫자·영문 등)는
 * 흔한 발음 기준의 규칙을 둡니다 — 숫자는 한국어로 읽을 때의 받침(0·1·3·6·7·8은 받침 있음)을
 * 따르고, 그 밖의(영문·기호·이모지 등) 알 수 없는 글자는 받침 없는 쪽("는")으로 봅니다.
 * 크루 이름은 거의 전부 한글이라 이 경우는 드물지만, 검수 피드백으로 규칙을 정해 테스트로
 * 남겨 둡니다. */
const BATCHIM_DIGITS = new Set(["0", "1", "3", "6", "7", "8"]);

function hasBatchim(lastChar: string): boolean {
  const code = lastChar.charCodeAt(0);
  if (code >= 0xac00 && code <= 0xd7a3) {
    return (code - 0xac00) % 28 !== 0;
  }
  if (lastChar >= "0" && lastChar <= "9") {
    return BATCHIM_DIGITS.has(lastChar);
  }
  return false;
}

/** word 뒤에 받침 유무에 맞는 은/는을 붙여 돌려줍니다("새벽런크루" → "새벽런크루는"). */
export function withEunNeun(word: string): string {
  const trimmed = word.trim();
  if (!trimmed) return trimmed;
  return trimmed + (hasBatchim(trimmed.slice(-1)) ? "은" : "는");
}
/** word 뒤에 받침 유무에 맞는 을/를을 붙여 돌려줍니다("한강러너스" → "한강러너스를") — 크루
 * 삭제·내보내기 확인 창 문구(SPEC v1.4 C묶음)에 씁니다. */
export function withEulReul(word: string): string {
  const trimmed = word.trim();
  if (!trimmed) return trimmed;
  return trimmed + (hasBatchim(trimmed.slice(-1)) ? "을" : "를");
}

/** 초대받은 사람 화면(4번)에서 쓰는 환경 감지 — 둘 다 순수 함수라 UA 문자열만 넣어 보면
 * 테스트할 수 있습니다(실제 navigator.userAgent는 호출하는 쪽에서 넣음). */

/** 카카오톡·인스타그램 등 인앱 브라우저(웹뷰) 안에서 열렸는지 — 이런 환경에서는 크루에
 * 들어갈 수 없어서(5번 화면으로 대신 안내) 네트워크 요청 자체를 시도하지 않습니다. */
export function isInAppBrowser(ua: string): boolean {
  return /KAKAOTALK|Instagram|FBAN|FBAV|FB_IAB|NAVER\(inapp|Line\//i.test(ua);
}

/** 아이폰 사파리(홈 화면 앱도 아니고, 크롬·다른 브라우저도 아닌)에서 열렸는지 — 홈 화면에
 * 추가해 둔 TRACK을 쓰는 사람에게 "링크를 복사해 앱에 붙여 넣어 주세요" 안내를 보여주기
 * 위한 조건입니다(4번 화면). standalone은 iOS의 "홈 화면에 추가" 여부입니다. */
export function isIOSSafariNotStandalone(ua: string, standalone: boolean): boolean {
  if (standalone) return false;
  if (!/iPad|iPhone|iPod/.test(ua)) return false;
  if (isInAppBrowser(ua)) return false;
  // iOS의 다른 브라우저(크롬·파이어폭스·엣지·오페라)는 WebKit을 쓰지만 UA에 이 토큰들이 들어감.
  if (/CriOS|FxiOS|EdgiOS|OPiOS|OPT\//i.test(ua)) return false;
  return /Safari/i.test(ua);
}

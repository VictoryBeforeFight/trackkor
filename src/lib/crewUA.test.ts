import { describe, expect, it } from "vitest";
import { isInAppBrowser, isIOSSafariNotStandalone } from "./crewUA";

const IOS_SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";
const IOS_CHROME = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/118.0 Mobile/15E148 Safari/604.1";
const ANDROID_CHROME = "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/118.0 Mobile Safari/537.36";
const KAKAO = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KAKAOTALK 10.5.0";
const INSTAGRAM = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 302.0";

describe("isInAppBrowser", () => {
  it("카카오톡·인스타그램 웹뷰면 true", () => {
    expect(isInAppBrowser(KAKAO)).toBe(true);
    expect(isInAppBrowser(INSTAGRAM)).toBe(true);
  });
  it("일반 사파리·크롬이면 false", () => {
    expect(isInAppBrowser(IOS_SAFARI)).toBe(false);
    expect(isInAppBrowser(ANDROID_CHROME)).toBe(false);
  });
});

describe("isIOSSafariNotStandalone", () => {
  it("아이폰 사파리(홈 화면 앱 아님)면 true", () => {
    expect(isIOSSafariNotStandalone(IOS_SAFARI, false)).toBe(true);
  });
  it("홈 화면에 추가된 상태(standalone)면 false", () => {
    expect(isIOSSafariNotStandalone(IOS_SAFARI, true)).toBe(false);
  });
  it("아이폰이라도 크롬(CriOS)이면 false", () => {
    expect(isIOSSafariNotStandalone(IOS_CHROME, false)).toBe(false);
  });
  it("안드로이드면 false", () => {
    expect(isIOSSafariNotStandalone(ANDROID_CHROME, false)).toBe(false);
  });
  it("인앱 브라우저면 false(5번 화면이 대신 뜸)", () => {
    expect(isIOSSafariNotStandalone(KAKAO, false)).toBe(false);
  });
});

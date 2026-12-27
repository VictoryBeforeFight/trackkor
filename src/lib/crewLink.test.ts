import { describe, expect, it } from "vitest";
import { crewInviteUrl, crewTokenFromHash, isCrewInviteToken, parseCrewInviteInput } from "./crewLink";

const TOKEN_A = "11111111-1111-4111-8111-111111111111";
// vitest 설정엔 environment: "jsdom"이 없어서(lib 테스트는 node 환경) location이 전역에
// 없습니다 — 파일 맨 위에서 한 번만 채워 둡니다(각 it 안에서 따로 채우면 나중에 실행되는
// it이 hostname 없는 객체로 덮어써서 parseCrewInviteInput의 도메인 검사가 깨집니다).
(globalThis as any).location = { origin: "https://trackkor.vercel.app", pathname: "/", hostname: "trackkor.vercel.app" };

describe("crewInviteUrl", () => {
  it("현재 주소 + #crew/<토큰> 모양으로 조립", () => {
    expect(crewInviteUrl(TOKEN_A)).toBe(`https://trackkor.vercel.app/#crew/${TOKEN_A}`);
  });
});

describe("isCrewInviteToken", () => {
  it("uuid 모양만 참", () => {
    expect(isCrewInviteToken(TOKEN_A)).toBe(true);
    expect(isCrewInviteToken("abc-123")).toBe(false);
    expect(isCrewInviteToken("01012345678")).toBe(false);
    expect(isCrewInviteToken("token-1004")).toBe(false);
  });
});

describe("parseCrewInviteInput", () => {
  it("우리 앱 전체 주소를 붙여넣으면 토큰을 뽑음", () => {
    expect(parseCrewInviteInput(`https://trackkor.vercel.app/#crew/${TOKEN_A}`)).toBe(TOKEN_A);
  });
  it("#crew/<토큰>만 붙여넣어도 인식", () => {
    expect(parseCrewInviteInput(`#crew/${TOKEN_A}`)).toBe(TOKEN_A);
  });
  it("crew/<토큰>(# 없이)도 인식", () => {
    expect(parseCrewInviteInput(`crew/${TOKEN_A}`)).toBe(TOKEN_A);
  });
  it("토큰만(uuid 모양) 쳐 넣어도 인식", () => {
    expect(parseCrewInviteInput(TOKEN_A)).toBe(TOKEN_A);
  });
  it("카카오톡 등에서 문구와 함께 복사한 글 속의 링크도 읽음", () => {
    expect(parseCrewInviteInput(`같이 달려요! https://trackkor.vercel.app/#crew/${TOKEN_A} 꼭 와요`)).toBe(TOKEN_A);
    expect(parseCrewInviteInput(`오늘 crew/${TOKEN_A} 모임`)).toBe(TOKEN_A);
  });
  it("빈 칸은 null", () => {
    expect(parseCrewInviteInput("")).toBeNull();
    expect(parseCrewInviteInput("   ")).toBeNull();
  });
  it("앞뒤 공백은 지우고 봄", () => {
    expect(parseCrewInviteInput(`  #crew/${TOKEN_A}  `)).toBe(TOKEN_A);
  });
  it("다른 서비스 주소는 거부(우리 도메인이 아니면 crew/<뭐든>이 있어도 안 받음)", () => {
    expect(parseCrewInviteInput("https://example.com/crew/abc")).toBeNull();
  });
  it("주소가 둘 이상이면 전부 보고 우리 도메인을 찾음(첫 주소만 보던 버그 — 검수 피드백)", () => {
    expect(
      parseCrewInviteInput(`자세한 건 https://example.com/안내 참고하고, 참여는 https://trackkor.vercel.app/#crew/${TOKEN_A} 여기로`),
    ).toBe(TOKEN_A);
    // 둘 다 다른 도메인이면 그대로 거부
    expect(parseCrewInviteInput("https://example.com/a https://other.com/b")).toBeNull();
  });
  it("도메인의 대문자도 같은 것으로 봄", () => {
    expect(parseCrewInviteInput(`https://TRACKKOR.VERCEL.APP/#crew/${TOKEN_A}`)).toBe(TOKEN_A);
  });
  it("토큰이 uuid 모양이 아니면 거부", () => {
    expect(parseCrewInviteInput("#crew/abc-123")).toBeNull();
    expect(parseCrewInviteInput("crew/abc-123")).toBeNull();
    expect(parseCrewInviteInput("abc-123")).toBeNull();
  });
  it("문장 속 'crew/'는 토큰처럼 안 보이면 거부", () => {
    expect(parseCrewInviteInput("오늘 crew/run 모임")).toBeNull();
  });
  it("전화번호나 일반 글은 거부", () => {
    expect(parseCrewInviteInput("01012345678")).toBeNull();
    expect(parseCrewInviteInput("아무말이나 쓴 글")).toBeNull();
  });
});

describe("crewTokenFromHash", () => {
  it("crew/<토큰> 모양의 hash에서 토큰을 뽑음(라우팅용 — uuid인지는 여기서 안 따짐)", () => {
    expect(crewTokenFromHash(`crew/${TOKEN_A}`)).toBe(TOKEN_A);
    expect(crewTokenFromHash("crew/abc-123")).toBe("abc-123");
  });
  it("꼬리에 ?나 #이 붙으면 떼고 뽑음", () => {
    expect(crewTokenFromHash(`crew/${TOKEN_A}?utm=1`)).toBe(TOKEN_A);
    expect(crewTokenFromHash(`crew/${TOKEN_A}#x`)).toBe(TOKEN_A);
  });
  it("그 외 hash는 null", () => {
    expect(crewTokenFromHash("best")).toBeNull();
    expect(crewTokenFromHash("crew")).toBeNull();
    expect(crewTokenFromHash("crew/")).toBeNull();
  });
});

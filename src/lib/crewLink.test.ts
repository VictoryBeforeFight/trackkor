import { describe, expect, it } from "vitest";
import { crewInviteUrl, crewTokenFromHash, parseCrewInviteInput } from "./crewLink";

describe("crewInviteUrl", () => {
  it("현재 주소 + #crew/<토큰> 모양으로 조립", () => {
    (globalThis as any).location = { origin: "https://trackkor.vercel.app", pathname: "/" };
    expect(crewInviteUrl("abc-123")).toBe("https://trackkor.vercel.app/#crew/abc-123");
  });
});

describe("parseCrewInviteInput", () => {
  it("전체 주소를 붙여넣어도 토큰을 뽑음", () => {
    expect(parseCrewInviteInput("https://trackkor.vercel.app/#crew/11111111-1111-4111-8111-111111111111"))
      .toBe("11111111-1111-4111-8111-111111111111");
  });
  it("#crew/<토큰>만 붙여넣어도 인식", () => {
    expect(parseCrewInviteInput("#crew/abc-123")).toBe("abc-123");
  });
  it("crew/<토큰>(# 없이)도 인식", () => {
    expect(parseCrewInviteInput("crew/abc-123")).toBe("abc-123");
  });
  it("토큰만(uuid 모양) 쳐 넣어도 인식", () => {
    expect(parseCrewInviteInput("11111111-1111-4111-8111-111111111111")).toBe("11111111-1111-4111-8111-111111111111");
  });
  it("빈 칸은 null", () => {
    expect(parseCrewInviteInput("")).toBeNull();
    expect(parseCrewInviteInput("   ")).toBeNull();
  });
  it("앞뒤 공백은 지우고 봄", () => {
    expect(parseCrewInviteInput("  #crew/abc-123  ")).toBe("abc-123");
  });
  it("알아볼 수 없는 글자는 null(TRACK 초대 링크가 아님)", () => {
    expect(parseCrewInviteInput("아무말이나 쓴 글")).toBeNull();
    expect(parseCrewInviteInput("https://example.com/other")).toBeNull();
  });
});

describe("crewTokenFromHash", () => {
  it("crew/<토큰> 모양의 hash에서 토큰을 뽑음", () => {
    expect(crewTokenFromHash("crew/abc-123")).toBe("abc-123");
  });
  it("그 외 hash는 null", () => {
    expect(crewTokenFromHash("best")).toBeNull();
    expect(crewTokenFromHash("crew")).toBeNull();
  });
});

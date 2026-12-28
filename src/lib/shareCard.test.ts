import { afterEach, describe, expect, it, vi } from "vitest";

// shareCard.ts는 모듈 맨 위에서 로고를 new Path2D(...)로 한 번 만들어 둡니다 — jsdom 없는
// node 환경에서는 import 시점에 Path2D가 없어 바로 터지므로, import보다 먼저 실행되는
// vi.hoisted로 최소한의 가짜를 심어 둡니다(shareOrSaveBlob 자체는 Path2D를 안 씀).
vi.hoisted(() => {
  (globalThis as any).Path2D = class {};
});
import { shareOrSaveBlob } from "./shareCard";

// 1차 공개 재검수: 카톡 등으로 카드를 공유하면 이미지·글만 가고 앱 링크는 안 갔습니다.
// url 항목은 파일과 같이 넘기면 앱에 따라 하나만 받거나 공유 목록에서 빠질 수 있어서
// 안 쓰고, text 끝에 링크를 붙이는 쪽으로 보냅니다. 캔버스/File은 실제 jsdom 없이
// Node의 전역 File/Blob과 cv.toBlob만 흉내 낸 가짜 캔버스로 검증합니다.
function fakeCanvas(): HTMLCanvasElement {
  return { toBlob: (cb: (b: Blob | null) => void) => cb(new Blob(["x"], { type: "image/png" })) } as unknown as HTMLCanvasElement;
}

describe("shareOrSaveBlob — 공유 text에 앱 링크를 붙임", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function stubShareable() {
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { canShare: () => true, share });
    return share;
  }

  it("기본 문구(티어 카드) 끝에 줄바꿈과 앱 주소가 붙고, url 항목은 없고, files는 그대로", async () => {
    const share = stubShareable();
    shareOrSaveBlob(fakeCanvas(), true);
    await Promise.resolve();
    await Promise.resolve();
    expect(share).toHaveBeenCalledTimes(1);
    const arg = share.mock.calls[0][0];
    expect(arg.text).toBe("많이 뛴 거 말고, 진짜 실력은 몇 티어?\n내 티어 보기 https://trackkor.vercel.app/#tier");
    expect(arg.text.endsWith("https://trackkor.vercel.app/#tier")).toBe(true);
    expect(arg.url).toBeUndefined();
    expect(arg.files).toHaveLength(1);
    expect(arg.files[0]).toBeInstanceOf(File);
    expect(arg.title).toBe("TRACK 티어");
  });

  it("시즌 카드 문구에도 같은 줄바꿈·주소가 끝에 붙음", async () => {
    const share = stubShareable();
    shareOrSaveBlob(fakeCanvas(), true, "track-season.png", "TRACK 시즌 카드", "2026 윈터 플래티넘 1 1800점");
    await Promise.resolve();
    await Promise.resolve();
    const arg = share.mock.calls[0][0];
    expect(arg.text).toBe("2026 윈터 플래티넘 1 1800점\n내 티어 보기 https://trackkor.vercel.app/#tier");
    expect(arg.url).toBeUndefined();
  });
});

/* D2(크루 카드, SPEC v1.4 §9) 회귀 확인 테스트. `npm run test:e2e`로 돌립니다. */
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("1) 셀 수 있는 티어가 없으면(all-resting) 알림만 뜨고 카드는 안 만들어짐", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("track_crew_on", "1"));
  await page.goto("/?crewDemo=all-resting#best");
  await page.locator(".crewtoggle button", { hasText: "크루" }).click();
  await page.waitForSelector(".crewscreen");
  await page.locator("button", { hasText: "크루 카드 만들기" }).click();
  await expect(page.locator(".toast", { hasText: "티어가 있는 크루원이 생기면 만들 수 있어요." })).toBeVisible();
});

test("2) 셀 수 있는 티어가 있으면(normal) track-crew.png가 바로 다운로드됨", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("track_crew_on", "1"));
  await page.goto("/?crewDemo=normal#best");
  await page.locator(".crewtoggle button", { hasText: "크루" }).click();
  await page.waitForSelector(".crewscreen");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("button", { hasText: "크루 카드 만들기" }).click(),
  ]);
  expect(download.suggestedFilename()).toBe("track-crew.png");
});

test("3) [필수] 사파리처럼 canvas filter가 없어도(무시돼도) 0명 티어 메달이 무채색으로 나옴(D2 재검수 피드백 1번)", async ({ page }, testInfo) => {
  // 사파리 구버전은 ctx.filter를 읽기/쓰기 모두 조용히 무시합니다 — drawCrewCard가 filter를
  // 아예 안 쓰므로(source-in 합성 방식) 이 패치가 있어도 결과가 같아야 합니다.
  await page.addInitScript(() => {
    Object.defineProperty(CanvasRenderingContext2D.prototype, "filter", {
      get() { return "none"; },
      set() { /* 무시 */ },
    });
  });
  await page.addInitScript(() => localStorage.setItem("track_crew_on", "1"));
  await page.goto("/?crewDemo=normal#best");
  await page.locator(".crewtoggle button", { hasText: "크루" }).click();
  await page.waitForSelector(".crewscreen");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator("button", { hasText: "크루 카드 만들기" }).click(),
  ]);
  const path = testInfo.outputPath("card.png");
  await download.saveAs(path);
  const b64 = readFileSync(path).toString("base64");
  // "normal" 시나리오는 챌린저가 0명(첫 줄, 614~730) — 그 메달 자리를 읽어, 불투명한
  // 픽셀 중 채도 있는(색 있는) 픽셀이 하나도 없는지 확인합니다.
  const result = await page.evaluate((dataUrl) => {
    return new Promise<{ sampled: number; colorful: number }>((resolve) => {
      const img = new Image();
      img.onload = () => {
        const cv = document.createElement("canvas");
        cv.width = img.width;
        cv.height = img.height;
        const ctx = cv.getContext("2d")!;
        ctx.drawImage(img, 0, 0);
        const box = ctx.getImageData(72, 614, 116, 116).data;
        let sampled = 0, colorful = 0;
        for (let i = 0; i < box.length; i += 4) {
          if (box[i + 3] < 40) continue;
          sampled++;
          const r = box[i], g = box[i + 1], b = box[i + 2];
          if (Math.max(r, g, b) - Math.min(r, g, b) > 6) colorful++;
        }
        resolve({ sampled, colorful });
      };
      img.src = "data:image/png;base64," + dataUrl;
    });
  }, b64);
  expect(result.sampled).toBeGreaterThan(50);
  expect(result.colorful).toBe(0);
});

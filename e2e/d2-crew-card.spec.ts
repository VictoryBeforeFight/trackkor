/* D2(크루 카드, SPEC v1.4 §9) 회귀 확인 테스트. `npm run test:e2e`로 돌립니다. */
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

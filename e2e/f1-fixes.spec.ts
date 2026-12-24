import { test, expect } from "@playwright/test";

test("1) 티어 정보가 없을 때 시트를 열고 ×를 누르면 닫히고, 다른 탭으로 갈 수 있다", async ({ page }) => {
  await page.goto("/#tier");
  await page.waitForTimeout(300);

  // 티어 탭 자체는 시트가 아니라 일반 화면이어야 함 — "티어 정보 넣기" 버튼이 보임
  await expect(page.locator("button", { hasText: "티어 정보 넣기" })).toBeVisible();

  // 버튼을 누르면 시트가 열림
  await page.locator("button", { hasText: "티어 정보 넣기" }).click();
  await expect(page.locator(".sheet-x")).toBeVisible();

  // ×를 누르면 시트가 닫힘
  await page.locator(".sheet-x").click();
  await expect(page.locator(".sheet-x")).toHaveCount(0);

  // 다른 탭으로 이동할 수 있음(시트에 가려지지 않음)
  await page.locator('a[href="#home"]').click();
  await page.waitForTimeout(300);
  await expect(page).toHaveURL(/#home$/);
  await expect(page.locator(".homesec-h h2", { hasText: "최근 기록" })).toBeVisible();
});

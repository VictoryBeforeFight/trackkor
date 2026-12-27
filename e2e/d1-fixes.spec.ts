/* 기획 세션이 D1(ee9614e) 검수에서 찾은 버그들의 회귀 확인 테스트.
   `npm run test:e2e`로 돌립니다. */
import { expect, test } from "@playwright/test";

test("1) [필수] + 버튼을 누르면 시트가 바로 열림(useMemo 의존성 누락 회귀)", async ({ page }) => {
  await page.goto("/#home");
  await page.locator("button.plus").click();
  await expect(page.locator(".sheetwrap")).toBeVisible({ timeout: 1000 });
});

test("2) 크루 조회가 느려도, 그 사이에 사람이 직접 고른 탭을 자동으로 바꾸지 않음(피드백 8번)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("track_crew_on", "1"));
  await page.goto("/?crewDemo=none&crewFault=slow#best");
  await page.locator(".crewtoggle button", { hasText: "크루" }).click();
  await expect(page.locator(".empty", { hasText: "불러오는 중" })).toBeVisible();
  // crewFake.ts의 slow 고장은 3초 — 그 뒤에도 "크루" 탭에 그대로 있어야 함(코스로 안 튕김).
  await page.waitForTimeout(3300);
  await expect(page.locator(".crewtoggle button[aria-selected=true]")).toHaveText("크루");
});

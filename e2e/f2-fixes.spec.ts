import { test, expect } from "@playwright/test";

test("1) 홈·티어 히어로 영역이 화면 왼쪽 끝부터 오른쪽 끝까지 꽉 참", async ({ page }) => {
  await page.setViewportSize({ width: 400, height: 844 });

  await page.goto("/#home");
  await page.waitForTimeout(300);
  let box = await page.locator(".herobleed").first().boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBe(0);
  expect(Math.round(box!.x + box!.width)).toBe(400);

  await page.goto("/#tier");
  await page.waitForTimeout(300);
  box = await page.locator(".herobleed").first().boundingBox();
  expect(box).not.toBeNull();
  expect(box!.x).toBe(0);
  expect(Math.round(box!.x + box!.width)).toBe(400);
});

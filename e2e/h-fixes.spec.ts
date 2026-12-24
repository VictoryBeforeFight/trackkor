/* 기획 세션이 32dbb3f 검수에서 찾은 작은 수정 4건 중 자동으로 돌릴 수 있는 것.
   `npm run test:e2e`로 돌립니다. */
import { expect, test } from "@playwright/test";

const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

test("1) 캡처 확인 화면에서 닫기(×)와 '다른 사진 고르기'가 겹치지 않음", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/#runs");
  await page.locator("button", { hasText: /기록 추가|첫 기록 넣기/ }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "test.png", mimeType: "image/png",
    buffer: Buffer.from(TINY_PNG_BASE64, "base64"),
  });

  const retryBtn = page.locator("button", { hasText: "다른 사진 고르기" });
  await expect(retryBtn).toBeVisible({ timeout: 20000 });
  const xBtn = page.locator(".sheet-x");
  const [xBox, retryBox] = await Promise.all([xBtn.boundingBox(), retryBtn.boundingBox()]);
  expect(xBox && retryBox).toBeTruthy();
  const overlap =
    xBox!.x < retryBox!.x + retryBox!.width &&
    xBox!.x + xBox!.width > retryBox!.x &&
    xBox!.y < retryBox!.y + retryBox!.height &&
    xBox!.y + xBox!.height > retryBox!.y;
  expect(overlap).toBe(false);
});

test("2) 밝은 모드에서는 메달장의 못 받은 메달 필터에 invert가 없음", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/#tier");
  const off = page.locator(".medal-slot.off img").first();
  await expect(off).toBeVisible();
  const filter = await off.evaluate((el) => getComputedStyle(el).filter);
  expect(filter).not.toContain("invert");
});

test("3) 대회 삭제는 바로 지워지지 않고, 되돌리기로 복구됨", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("track_mvp_v1", JSON.stringify({
      seeded: false, name: "러너", goal: 25, submitted: {}, runs: [],
      races: [{ id: "r1", name: "서울마라톤", date: "2027-03-15", dist: "풀코스", place: "광화문" }],
    }));
  });
  await page.goto("/#race");
  await expect(page.getByText("서울마라톤")).toBeVisible();

  await page.locator(".xbtn").click();
  await expect(page.getByText("삭제했어요")).toBeVisible();
  await expect(page.getByText("서울마라톤")).toBeVisible(); // 삭제된 줄에도 이름은 보임

  await page.locator("button", { hasText: "되돌리기" }).click();
  await expect(page.getByText("삭제했어요")).toHaveCount(0);
  await expect(page.locator(".rr").filter({ hasText: "서울마라톤" })).toBeVisible();
});

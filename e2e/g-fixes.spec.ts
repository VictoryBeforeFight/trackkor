/* 기획 세션이 d01f7f6 검수에서 찾은 버그 중 자동으로 돌릴 수 있는 것.
   `npm run test:e2e`로 돌립니다. */
import { expect, test } from "@playwright/test";

const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

for (const width of [360, 390]) {
  test(`1) 거리/시간 칸 숫자가 ${width}px 폭에서도 안 잘림`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/#runs");
    await page.locator("button", { hasText: /기록 추가|첫 기록 넣기/ }).click();
    await page.locator("button", { hasText: "직접 입력" }).click();

    await page.locator("#fH").fill("1");
    await page.locator("#fM").fill("52");
    await page.locator("#fS").fill("30");

    for (const id of ["#fKm", "#fH", "#fM", "#fS"]) {
      const overflow = await page.locator(id).evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(overflow, `${id} overflow at ${width}px`).toBeLessThanOrEqual(0);
    }
  });
}

test("2) 캡처 확인 화면에서 '다른 사진 고르기'로 다시 고를 수 있음", async ({ page }) => {
  await page.goto("/#runs");
  await page.locator("button", { hasText: /기록 추가|첫 기록 넣기/ }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "test.png", mimeType: "image/png",
    buffer: Buffer.from(TINY_PNG_BASE64, "base64"),
  });

  const retryBtn = page.locator("button", { hasText: "다른 사진 고르기" });
  await expect(retryBtn).toBeVisible({ timeout: 20000 });
});

test("3) 아무것도 못 읽었으면 '직접 입력해 주세요'만 보여줌(읽은 값 확인 문구 안 씀)", async ({ page }) => {
  await page.goto("/#runs");
  await page.locator("button", { hasText: /기록 추가|첫 기록 넣기/ }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "test.png", mimeType: "image/png",
    buffer: Buffer.from(TINY_PNG_BASE64, "base64"),
  });

  await expect(page.getByText("직접 입력해 주세요")).toBeVisible({ timeout: 20000 });
  await expect(page.getByText("이 기록이 맞나요?")).toHaveCount(0);
  await expect(page.getByText("캡처에서 읽은 값이에요")).toHaveCount(0);
});

test("4) 읽기 도구를 못 받았을 때도 '직접 입력해 주세요'로 안내", async ({ page, context }) => {
  await page.addInitScript(() => { indexedDB.deleteDatabase("keyval-store"); });
  await context.route("**/@tesseract.js-data/**", (route) => route.abort());

  await page.goto("/#runs");
  await page.evaluate(() => { (window as any).__CAPTURE_STALL_MS__ = 400; });
  await page.locator("button", { hasText: /기록 추가|첫 기록 넣기/ }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "test.png", mimeType: "image/png",
    buffer: Buffer.from(TINY_PNG_BASE64, "base64"),
  });

  await expect(page.getByRole("heading", { name: "직접 입력해 주세요" })).toBeVisible({ timeout: 6000 });
});

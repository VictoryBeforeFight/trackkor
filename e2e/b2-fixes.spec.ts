/* 기획 세션이 ac8bc18(B-fixes) 재검수에서 찾은 버그 중 자동으로 돌릴 수 있는 것.
   나머지(캡처 간 값 섞임 규칙, 불러오기 검증, 목표 복원)는 유닛 테스트(runs.test.ts,
   date.test.ts)로 다룹니다. `npm run test:e2e`로 돌립니다. */
import { expect, test } from "@playwright/test";

// 1x1 PNG — 내용은 중요하지 않습니다(언어 파일 네트워크 자체를 막아서, 사진을 실제로
// 읽는 단계까지 가지 않는 테스트라서요).
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

test("[필수] 읽기 도구(언어 파일)를 못 받으면(네트워크 막힘) 멈추지 않고 안내가 뜬다", async ({ page, context }) => {
  // tesseract.js가 쓰는 IndexedDB 캐시(keyval-store)를 지워서, 전에 다른 테스트가 받아둔
  // 언어 파일이 있어도 이번엔 반드시 네트워크를 다시 타게 합니다.
  await page.addInitScript(() => {
    indexedDB.deleteDatabase("keyval-store");
  });

  // 언어 파일 요청은 페이지가 아니라 tesseract.js의 Web Worker 안에서 일어나서,
  // page.route()로는 안 잡히고 context.route()라야 잡힙니다(직접 확인함).
  await context.route("**/@tesseract.js-data/**", (route) => route.abort());

  await page.goto("/#runs");
  // 30초를 그대로 기다리면 테스트가 느려지니, 멈춤 감지 기준을 짧게 바꿔서 테스트합니다.
  // (실제 사용자에게는 이 전역 변수가 없어서 항상 기본 30초를 씁니다.)
  await page.evaluate(() => { (window as any).__CAPTURE_STALL_MS__ = 400; });

  await page.locator("button", { hasText: /기록 추가|첫 기록 넣기/ }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "test.png", mimeType: "image/png",
    buffer: Buffer.from(TINY_PNG_BASE64, "base64"),
  });

  await expect(page.getByText("읽기 도구를 받지 못했어요")).toBeVisible({ timeout: 6000 });
  await expect(page.getByText("사진을 읽는 중 문제가 생겼어요")).toHaveCount(0);
});

test("캡처가 못 읽은 칸을 직접 채우면 노란 테두리와 안내가 사라진다", async ({ page }) => {
  await page.goto("/#runs");
  await page.locator("button", { hasText: /기록 추가|첫 기록 넣기/ }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "test.png", mimeType: "image/png",
    buffer: Buffer.from(TINY_PNG_BASE64, "base64"),
  });

  // 1x1 사진이라 날짜·거리·시간을 못 읽습니다 — 실제 OCR이 끝날 때까지 기다립니다
  // (엔진 파일을 처음 받는 경우 수 초 걸릴 수 있어요).
  await expect(page.getByText("칸을 못 읽었어요")).toBeVisible({ timeout: 20000 });
  const dateField = page.locator("#fDate").locator("..");
  await expect(dateField).toHaveClass(/cap-missing/);

  await page.locator("#fDate").fill("2026-12-01");
  await expect(dateField).not.toHaveClass(/cap-missing/);
  await expect(page.getByText("칸을 못 읽었어요")).toHaveText(/거리·시간/); // 날짜는 빠지고 거리·시간만 남음
});

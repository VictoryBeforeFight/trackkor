/* 기획 세션이 B(캡처) cd889fe 검수에서 찾은 버그 중 자동으로 돌릴 수 있는 2건의 회귀 확인 테스트.
   `npm run test:e2e`로 돌립니다. 나머지(캡처 간 값 섞임, 읽기 도구 타임아웃)는 실제 OCR이
   필요하거나(수 초~수십 초) 네트워크를 30초간 막아야 해서 이 자동 묶음에는 안 넣었습니다 —
   extract.ts 쪽은 extract.test.ts의 유닛 테스트로, 나머지는 수동 Playwright 스모크로 확인했습니다. */
import { expect, test } from "@playwright/test";

test("1) [필수] 캡처 input에 capture 속성이 없어서 사진첩에서 고를 수 있음", async ({ page }) => {
  await page.goto("/#runs");
  await page.locator("button", { hasText: /기록 추가|첫 기록 넣기/ }).click();
  await page.waitForTimeout(300);
  const hasCapture = await page.evaluate(() => {
    const input = document.querySelector('input[type="file"]');
    return input?.hasAttribute("capture") ?? null;
  });
  expect(hasCapture).toBe(false);
});

test("2) [필수] 매직링크로 로그인 복귀하면 대기 중이던 랭킹 제출 시트가 열림", async ({ page }) => {
  await page.route("**/rest/v1/courses*", (route) =>
    route.fulfill({
      json: [{ id: "c1", slug: "yeouido-goguma", name: "여의도 고구마런", official_distance_m: 8400, min_distance_m: 8000, max_distance_m: 9000 }],
    }),
  );
  await page.route("**/rest/v1/profiles*", (route) => route.fulfill({ json: [{ nickname: "러너" }] }));

  const payload = Buffer.from(JSON.stringify({ sub: "u1" })).toString("base64url");
  const fakeJwt = `h.${payload}.s`;

  await page.addInitScript(() => {
    localStorage.setItem("track_auth_v1", JSON.stringify({ pending: "run_abc" }));
    localStorage.setItem(
      "track_mvp_v1",
      JSON.stringify({
        seeded: false, name: "러너", goal: 25, submitted: {},
        runs: [{ id: "run_abc", date: "2026-12-01", course: "탄천", km: 10, sec: 3000, hr: "", note: "" }],
        races: [],
      }),
    );
  });

  await page.goto(`/#access_token=${fakeJwt}&refresh_token=rt1&expires_in=3600`);
  await expect(page.locator("#sSrc")).toBeVisible({ timeout: 8000 });
});

test("2-b) 저장된 세션으로 복귀해도(해시 없이) 대기 중이던 제출 시트가 열림", async ({ page }) => {
  await page.route("**/rest/v1/courses*", (route) =>
    route.fulfill({
      json: [{ id: "c1", slug: "yeouido-goguma", name: "여의도 고구마런", official_distance_m: 8400, min_distance_m: 8000, max_distance_m: 9000 }],
    }),
  );
  await page.route("**/rest/v1/profiles*", (route) => route.fulfill({ json: [{ nickname: "러너" }] }));

  const payload = Buffer.from(JSON.stringify({ sub: "u1" })).toString("base64url");
  const fakeJwt = `h.${payload}.s`;

  await page.addInitScript((jwt: string) => {
    localStorage.setItem(
      "track_auth_v1",
      JSON.stringify({ pending: "run_abc", token: jwt, refresh: "rt1", exp: Date.now() + 3600000, uid: "u1" }),
    );
    localStorage.setItem(
      "track_mvp_v1",
      JSON.stringify({
        seeded: false, name: "러너", goal: 25, submitted: {},
        runs: [{ id: "run_abc", date: "2026-12-01", course: "탄천", km: 10, sec: 3000, hr: "", note: "" }],
        races: [],
      }),
    );
  }, fakeJwt);

  await page.goto("/#best");
  await expect(page.locator("#sSrc")).toBeVisible({ timeout: 8000 });
});

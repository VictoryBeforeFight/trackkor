/* 기획 세션이 D1(ee9614e, 28b1284) 검수에서 찾은 버그들의 회귀 확인 테스트.
   `npm run test:e2e`로 돌립니다. */
import { expect, test } from "@playwright/test";

// 보고가 실제로 필요하게(화면에 보이는 "골드 2"와 다른 값을 계산하도록) 시드하는 기록.
// 이 값이 "브론즈 3"으로 계산된다는 건 d1_debug 스크립트로 이미 확인된 조합입니다.
function seedTierReportInputs() {
  const S = {
    seeded: false, name: "러너", goal: 25, goalSet: true, submitted: {},
    runs: [{ id: "r1", date: "2026-12-20", course: "c", km: 5, sec: 2400, hr: "", note: "" }],
    races: [], tierGender: "m", tierBirthYear: 1990,
    tierResultSeen: true, seasonSeen: "2026-4",
  };
  localStorage.setItem("track_mvp_v1", JSON.stringify(S));
  localStorage.setItem("track_crew_on", "1");
  localStorage.setItem(
    "track_auth_v1",
    JSON.stringify({ token: "fake.jwt.token", refresh: "r1", exp: Date.now() + 3600000, uid: "demo-uid-1" }),
  );
}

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

test("3) 서버가 보고만 계속 실패해도(report_server), 같은 값은 10초 동안 한 번만 보냄", async ({ page }) => {
  await page.addInitScript(seedTierReportInputs);
  await page.goto("/?crewDemo=normal&crewReport=1&crewFault=report_server#best");
  await page.locator(".crewtoggle button", { hasText: "크루" }).click();
  await page.waitForTimeout(10000);
  const calls = await page.evaluate(() => (window as any).__CREW_FAKE_SET_TIER_CALLS__ || 0);
  expect(calls).toBe(1);
});

test("4) 다시 받기가 느려도(slow), 성공한 보고가 한 번 더 나가지 않음", async ({ page }) => {
  await page.addInitScript(seedTierReportInputs);
  await page.goto("/?crewDemo=normal&crewReport=1&crewFault=slow#best");
  await page.locator(".crewtoggle button", { hasText: "크루" }).click();
  // 조회(3초) → 보고 디바운스(0.6초) → 보고(3초) → 성공 뒤 다시 받기(3초)가 이어져서
  // 전부 끝나는 데 10초 가까이 걸립니다. 그 뒤로도 한 번만 보냈어야 함.
  await page.waitForTimeout(11000);
  const calls = await page.evaluate(() => (window as any).__CREW_FAKE_SET_TIER_CALLS__ || 0);
  expect(calls).toBe(1);
});

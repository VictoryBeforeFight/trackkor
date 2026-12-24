/* 기록 목록(기록 탭 "달린 기록")에 티어 점수 표시. `npm run test:e2e`로 돌립니다. */
import { expect, test } from "@playwright/test";

test("기록 목록: 점수 계산 대상이면 'N점', 빠지는 기록(5km 미만)은 시간이 그대로 보임", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("track_mvp_v1", JSON.stringify({
      seeded: false, name: "러너", goal: 25, submitted: {},
      runs: [
        { id: "1", date: "2026-12-19", course: "탄천", km: 5.03, sec: 1610, hr: "", note: "" },
        { id: "2", date: "2026-12-15", course: "한강", km: 2.0, sec: 600, hr: "", note: "" },
      ],
      races: [], tierGender: "m", tierBirthYear: 1992,
    }));
  });
  await page.goto("/#runs");
  await page.getByRole("button", { name: "전체" }).click();

  const rows = page.locator(".run");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText("점");
  await expect(rows.nth(0)).not.toContainText("10:00");
  await expect(rows.nth(1)).toContainText("10:00");
  await expect(rows.nth(1)).not.toContainText("점");
});

test("기록 목록: 티어 프로필이 없으면 점수 대신 시간이 보임", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("track_mvp_v1", JSON.stringify({
      seeded: false, name: "러너", goal: 25, submitted: {},
      runs: [{ id: "1", date: "2026-12-19", course: "탄천", km: 5.03, sec: 1610, hr: "", note: "" }],
      races: [], tierGender: "", tierBirthYear: undefined,
    }));
  });
  await page.goto("/#runs");
  await page.getByRole("button", { name: "전체" }).click();
  await expect(page.locator(".run").first()).toContainText("26:50");
});

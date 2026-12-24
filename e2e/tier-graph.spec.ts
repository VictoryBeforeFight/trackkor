/* E: 티어 탭 6개월 점수 그래프. `npm run test:e2e`로 돌립니다. */
import { expect, test } from "@playwright/test";

function daysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}

test("기록이 2개 미만이면 그래프 대신 안내 문구", async ({ page }) => {
  await page.addInitScript((today) => {
    localStorage.setItem("track_mvp_v1", JSON.stringify({
      seeded: false, name: "러너", goal: 25, submitted: {},
      runs: [{ id: "1", date: today, course: "탄천", km: 5, sec: 1500, hr: "", note: "" }],
      races: [], tierGender: "m", tierBirthYear: 1995,
    }));
  }, daysAgo(5));
  await page.goto("/#tier");
  await expect(page.getByText("기록이 두 개 이상이면 그래프가 보여요")).toBeVisible();
  await expect(page.locator("svg[aria-label*='6개월 점수']")).toHaveCount(0);
});

test("기록이 2개 이상이면 그래프가 보이고, 점·선 개수가 맞음", async ({ page }) => {
  await page.addInitScript((data) => {
    localStorage.setItem("track_mvp_v1", JSON.stringify({
      seeded: false, name: "러너", goal: 25, submitted: {},
      runs: [
        { id: "1", date: data.d1, course: "탄천", km: 5, sec: 1600, hr: "", note: "" },
        { id: "2", date: data.d2, course: "한강", km: 5, sec: 1450, hr: "", note: "" },
      ],
      races: [], tierGender: "m", tierBirthYear: 1995,
    }));
  }, { d1: daysAgo(60), d2: daysAgo(5) });
  await page.goto("/#tier");

  const svg = page.locator("svg[aria-label*='6개월 점수']");
  await expect(svg).toBeVisible();
  await expect(svg.locator("circle")).toHaveCount(2);
  await expect(svg.locator("path")).toHaveCount(1);
  const label = await svg.getAttribute("aria-label");
  expect(label).toMatch(/시작 \d+점, 지금 \d+점, 최고 \d+점/);
});

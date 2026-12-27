/* 시즌 마무리 화면. `npm run test:e2e`로 돌립니다. */
import { expect, test } from "@playwright/test";

function iso(d: Date): string {
  return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
}
function seasonNumOf(d: Date): number {
  return Math.floor(d.getMonth() / 3) + 1;
}
/* 실제 "오늘"이 속한 시즌의 바로 전 시즌(이미 끝났음이 보장됨)의 중간쯤 날짜 */
function prevSeasonMidISO(): string {
  const now = new Date();
  let num = seasonNumOf(now) - 1, year = now.getFullYear();
  if (num < 1) { num = 4; year -= 1; }
  return iso(new Date(year, (num - 1) * 3 + 1, 15));
}
function prevSeasonKey(): string {
  const now = new Date();
  let num = seasonNumOf(now) - 1, year = now.getFullYear();
  if (num < 1) { num = 4; year -= 1; }
  return `${year}-${num}`;
}
/* 전전 시즌(prev보다 하나 더 전) key — seasonSeen을 여기로 두면 prev 시즌 마무리가 "새로 끝난" 것으로 잡힘 */
function twoSeasonsAgoKey(): string {
  const now = new Date();
  let num = seasonNumOf(now) - 2, year = now.getFullYear();
  while (num < 1) { num += 4; year -= 1; }
  return `${year}-${num}`;
}

const seasonLabel = (key: string) => {
  const [y, n] = key.split("-");
  return `${y} 시즌 ${n} 마무리`;
};

test("끝난 시즌 기록이 있고 아직 안 봤으면 마무리 화면이 뜸", async ({ page }) => {
  await page.addInitScript((data) => {
    localStorage.setItem("track_mvp_v1", JSON.stringify({
      seeded: false, name: "러너", goal: 25, submitted: {},
      runs: [{ id: "1", date: data.date, course: "", km: 5, sec: 1500, hr: "", note: "" }],
      races: [], tierGender: "m", tierBirthYear: 1995, seasonSeen: data.seen,
    }));
  }, { date: prevSeasonMidISO(), seen: twoSeasonsAgoKey() });
  await page.goto("/#tier");
  await expect(page.getByText(seasonLabel(prevSeasonKey()))).toBeVisible();
  await expect(page.getByRole("button", { name: "확인했어요" })).toBeVisible();
});

test("이미 확인한 시즌이면 마무리 화면이 안 뜸", async ({ page }) => {
  await page.addInitScript((data) => {
    localStorage.setItem("track_mvp_v1", JSON.stringify({
      seeded: false, name: "러너", goal: 25, submitted: {},
      runs: [{ id: "1", date: data.date, course: "", km: 5, sec: 1500, hr: "", note: "" }],
      races: [], tierGender: "m", tierBirthYear: 1995, seasonSeen: data.seen,
    }));
  }, { date: prevSeasonMidISO(), seen: prevSeasonKey() });
  await page.goto("/#tier");
  await expect(page.locator(".season-finale")).toHaveCount(0);
});

test("확인 후 새로고침해도 다시 안 뜸(저장소에 확인 표시)", async ({ page }) => {
  // addInitScript는 새로고침마다 다시 실행되므로, 이미 저장된 값이 있으면(앱이 확인 표시를
  // 써 둔 뒤라면) 건드리지 않게 가드를 둬서, 새로고침 뒤 "실제로 저장된" 값을 확인합니다.
  await page.addInitScript((data) => {
    if (!localStorage.getItem("track_mvp_v1")) {
      localStorage.setItem("track_mvp_v1", JSON.stringify({
        seeded: false, name: "러너", goal: 25, submitted: {},
        runs: [{ id: "1", date: data.date, course: "", km: 5, sec: 1500, hr: "", note: "" }],
        races: [], tierGender: "m", tierBirthYear: 1995, seasonSeen: data.seen,
      }));
    }
  }, { date: prevSeasonMidISO(), seen: twoSeasonsAgoKey() });
  await page.goto("/#tier");
  await expect(page.locator(".season-finale")).toBeVisible();
  await page.getByRole("button", { name: "확인했어요" }).click();
  await expect(page.locator(".season-finale")).toHaveCount(0);
  await page.reload();
  await expect(page.locator(".season-finale")).toHaveCount(0);
});

test("이 기능이 막 생긴 사용자(seasonSeen 없음)는 옛 시즌 마무리가 안 뜸 — 로드 시 '바로 전 시즌'으로 채워짐", async ({ page }) => {
  await page.addInitScript((data) => {
    localStorage.setItem("track_mvp_v1", JSON.stringify({
      seeded: false, name: "러너", goal: 25, submitted: {},
      runs: [{ id: "1", date: data.date, course: "", km: 5, sec: 1500, hr: "", note: "" }],
      races: [], tierGender: "m", tierBirthYear: 1995,
      // seasonSeen을 아예 안 넣음 — loadStorage 마이그레이션이 채워야 함
    }));
  }, { date: prevSeasonMidISO() });
  await page.goto("/#tier");
  await expect(page.locator(".season-finale")).toHaveCount(0);
});

test("티어 탭이 아니라 홈으로 앱을 열어도 마무리 화면이 뜸", async ({ page }) => {
  await page.addInitScript((data) => {
    localStorage.setItem("track_mvp_v1", JSON.stringify({
      seeded: false, name: "러너", goal: 25, submitted: {},
      runs: [{ id: "1", date: data.date, course: "", km: 5, sec: 1500, hr: "", note: "" }],
      races: [], tierGender: "m", tierBirthYear: 1995, seasonSeen: data.seen,
    }));
  }, { date: prevSeasonMidISO(), seen: twoSeasonsAgoKey() });
  await page.goto("/#home");
  await expect(page.locator(".season-finale")).toBeVisible();
});

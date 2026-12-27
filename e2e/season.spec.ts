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
  return `${y} 시즌 ${n}`;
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
  await expect(page.locator(".season-finale-title")).toContainText(seasonLabel(prevSeasonKey()));
  await expect(page.locator(".season-finale-close")).toBeVisible();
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
  await page.locator(".season-finale-close").click();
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

/* 검수 재현: 부팅 체인에서 setSheet를 부른 직후 같은 틱에 마무리를 확인하면, 그때는 아직
   다시 그려지기 전이라 옛(sheet=null) 판단을 쓰게 돼서 제출 시트와 마무리가 동시에 뜨는 버그가
   있었음. pending이 있으면 제출 시트가 열리는 동안은 마무리를 건너뛰고, 시트를 닫은 뒤에만 떠야 함. */
test("pending이 있는 채로 열면 올리기 시트만 보이고, 닫으면 마무리 화면이 나온다", async ({ page }) => {
  await page.addInitScript((data) => {
    localStorage.setItem("track_auth_v1", JSON.stringify({
      token: "tok1", refresh: "rt1", exp: Date.now() + 3600000, uid: "u1", nick: "러너", pending: "1",
    }));
    localStorage.setItem("track_mvp_v1", JSON.stringify({
      seeded: false, name: "러너", goal: 25, submitted: {},
      runs: [{ id: "1", date: data.date, course: "", km: 5, sec: 1500, hr: "", note: "" }],
      races: [], tierGender: "m", tierBirthYear: 1995, seasonSeen: data.seen,
    }));
  }, { date: prevSeasonMidISO(), seen: twoSeasonsAgoKey() });
  await page.goto("/#home");
  await expect(page.locator(".sheet").getByRole("heading", { name: "랭킹에 올리기" })).toBeVisible();
  await expect(page.locator(".season-finale")).toHaveCount(0);
  // role="dialog"가 동시에 둘이면 안 됨(검수에서 지적한 버그의 직접적인 증상)
  await expect(page.locator('[role="dialog"]')).toHaveCount(1);
  await page.locator(".sheet-x").click();
  await expect(page.locator(".sheet")).toHaveCount(0);
  await expect(page.locator(".season-finale")).toBeVisible();
});

/* pending도 매직링크도 없으면 서버 응답(코스 정보 등)을 기다리지 않고 바로 확인해야 함 —
   네트워크가 느려도 마무리 화면이 체인이 끝날 때까지 늦게 뜨면 안 됨. */
test("서버 응답이 늦어도 #home에서 마무리 화면이 바로 나온다(pending 없음)", async ({ page }) => {
  await page.route("**/rest/v1/courses**", async (route) => {
    await new Promise((r) => setTimeout(r, 4000));
    await route.fulfill({ status: 200, contentType: "application/json", body: "[]" });
  });
  await page.addInitScript((data) => {
    localStorage.setItem("track_mvp_v1", JSON.stringify({
      seeded: false, name: "러너", goal: 25, submitted: {},
      runs: [{ id: "1", date: data.date, course: "", km: 5, sec: 1500, hr: "", note: "" }],
      races: [], tierGender: "m", tierBirthYear: 1995, seasonSeen: data.seen,
    }));
  }, { date: prevSeasonMidISO(), seen: twoSeasonsAgoKey() });
  await page.goto("/#home");
  await expect(page.locator(".season-finale")).toBeVisible({ timeout: 2000 }); // 4초짜리 지연보다 한참 전에 떠야 함
});

test("이번 시즌에 기록이 없어도 이번 시즌 칸이 보이고, 안심 문구가 있음", async ({ page }) => {
  await page.addInitScript((data) => {
    localStorage.setItem("track_mvp_v1", JSON.stringify({
      seeded: false, name: "러너", goal: 25, submitted: {},
      // 점수로 쓸 기록은 있지만(메인 화면 진입 조건) 이번 시즌 것은 아님 — 옛 시즌 기록만
      runs: [{ id: "1", date: "2025-01-10", course: "", km: 5, sec: 1500, hr: "", note: "" }],
      races: [], tierGender: "m", tierBirthYear: 1995, seasonSeen: data.seen,
    }));
  }, { seen: prevSeasonKey() });
  await page.goto("/#tier");
  await expect(page.locator(".season-card")).toBeVisible();
  await expect(page.locator(".season-card")).toContainText("5km 한 번이면 시즌 메달이 생겨요");
  // 유일한 기록이 2025-01-10이라 지금 티어도 쉬는 중 — 안심 문구가 쉬는 중 버전으로 나옴
  await expect(page.locator(".season-card-reassure")).toHaveText("쉬는 중이어도 티어는 지워지지 않아요. 5km 한 번이면 돌아와요.");
});

test("지난 시즌 목록에서 누르면 그 시즌의 색 카드가 바로 다운로드됨", async ({ page }) => {
  await page.addInitScript((data) => {
    localStorage.setItem("track_mvp_v1", JSON.stringify({
      seeded: false, name: "러너", goal: 25, submitted: {},
      runs: [{ id: "1", date: data.date, course: "", km: 5, sec: 1500, hr: "", note: "" }],
      races: [], tierGender: "m", tierBirthYear: 1995, seasonSeen: data.seen,
    }));
  }, { date: prevSeasonMidISO(), seen: prevSeasonKey() }); // 이미 확인한 시즌이라 마무리 화면과 안 겹침
  await page.goto("/#tier");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator(".season-row").first().click(),
  ]);
  expect(download.suggestedFilename()).toBe("track-season.png");
});

test("이번 시즌 칸이 인증 카드 만들기 버튼보다 위에 있음", async ({ page }) => {
  await page.addInitScript((seen) => {
    localStorage.setItem("track_mvp_v1", JSON.stringify({
      seeded: false, name: "러너", goal: 25, submitted: {},
      runs: [{ id: "1", date: "2025-01-10", course: "", km: 5, sec: 1500, hr: "", note: "" }],
      races: [], tierGender: "m", tierBirthYear: 1995, seasonSeen: seen,
    }));
  }, prevSeasonKey());
  await page.goto("/#tier");
  const cardBox = await page.locator(".season-card").boundingBox();
  const btnBox = await page.locator(".btn.cardbtn").boundingBox();
  expect(cardBox).not.toBeNull();
  expect(btnBox).not.toBeNull();
  expect(cardBox!.y).toBeLessThan(btnBox!.y);
});

test("320×568에서 마무리 화면의 맨 아래 문구와 닫기 버튼까지 닿을 수 있음(쉬는 중)", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.addInitScript((data) => {
    localStorage.setItem("track_mvp_v1", JSON.stringify({
      seeded: false, name: "러너", goal: 25, submitted: {},
      // 유일한 기록이 전전 시즌이라 지금 티어도 쉬는 중 — 상자 문구가 가장 길어지는 경우
      runs: [{ id: "1", date: data.date, course: "", km: 5, sec: 1500, hr: "", note: "" }],
      races: [], tierGender: "m", tierBirthYear: 1995, seasonSeen: data.seen,
    }));
  }, { date: prevSeasonMidISO(), seen: twoSeasonsAgoKey() });
  await page.goto("/#tier");
  await expect(page.locator(".season-finale-close")).toBeVisible({ timeout: 2000 });
  await page.locator(".season-finale-foot").scrollIntoViewIfNeeded();
  await expect(page.locator(".season-finale-foot")).toBeInViewport();
  await page.locator(".season-finale-close").scrollIntoViewIfNeeded();
  await expect(page.locator(".season-finale-close")).toBeInViewport();
});

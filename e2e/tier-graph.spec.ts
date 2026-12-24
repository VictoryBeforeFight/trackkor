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

test("1) 그래프의 '지금 N점'이 위쪽 '예상 N점'과 같음", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("track_mvp_v1", JSON.stringify({
      seeded: false, name: "러너", goal: 25, submitted: {},
      runs: [
        { id: "1", date: "2026-10-10", course: "탄천", km: 10, sec: 45 * 60, hr: "", note: "" },
        { id: "2", date: "2026-11-20", course: "한강", km: 10, sec: 55 * 60, hr: "", note: "" },
      ],
      races: [], tierGender: "m", tierBirthYear: 1992,
    }));
  });
  await page.clock.setFixedTime(new Date("2026-12-25T09:00:00"));
  await page.goto("/#tier");

  const topScoreText = await page.locator(".hero-score").innerText();
  const topScore = topScoreText.match(/\d+/)![0];
  const label = await page.locator("svg[aria-label*='6개월 점수']").getAttribute("aria-label");
  expect(label).toContain(`지금 ${topScore}점`);
});

test("3) 56일 넘게 쉬면 그래프 설명이 '지금 쉬는 중'", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("track_mvp_v1", JSON.stringify({
      seeded: false, name: "러너", goal: 25, submitted: {},
      runs: [
        { id: "1", date: "2026-06-25", course: "탄천", km: 5, sec: 1500, hr: "", note: "" },
        { id: "2", date: "2026-07-25", course: "한강", km: 5, sec: 1450, hr: "", note: "" },
      ],
      races: [], tierGender: "m", tierBirthYear: 1995,
    }));
  });
  await page.clock.setFixedTime(new Date("2026-12-20T09:00:00"));
  await page.goto("/#tier");
  const label = await page.locator("svg[aria-label*='6개월 점수']").getAttribute("aria-label");
  expect(label).toContain("지금 쉬는 중");
});

test("6) 점을 누르면 아래 캡션이 그 기록으로 바뀌고, 키보드 화살표로도 고를 수 있음", async ({ page }) => {
  await page.addInitScript((data) => {
    localStorage.setItem("track_mvp_v1", JSON.stringify({
      seeded: false, name: "러너", goal: 25, submitted: {},
      runs: [
        { id: "1", date: data.d1, course: "탄천", km: 5.03, sec: 1610, hr: "", note: "" },
        { id: "2", date: data.d2, course: "한강", km: 5, sec: 1450, hr: "", note: "" },
      ],
      races: [], tierGender: "m", tierBirthYear: 1995,
    }));
  }, { d1: daysAgo(40), d2: daysAgo(5) });
  await page.goto("/#tier");

  const svg = page.locator("svg[aria-label*='6개월 점수']");
  const cap = page.locator(".tiergraph-cap");
  const firstCaption = await cap.innerText();
  expect(firstCaption).toMatch(/km/);

  const firstDot = svg.locator("circle").first();
  await firstDot.scrollIntoViewIfNeeded();
  await firstDot.click({ force: true });
  await expect(cap).not.toHaveText(firstCaption);

  await svg.focus();
  await page.keyboard.press("ArrowRight");
  await expect(cap).toHaveText(firstCaption);
});

test("1) 쉬는 구간으로 들어갈 때 선이 사라지지 않고 평평하게 이어짐", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("track_mvp_v1", JSON.stringify({
      seeded: false, name: "러너", goal: 25, submitted: {},
      runs: [
        { id: "1", date: "2026-07-10", course: "탄천", km: 10, sec: 45 * 60, hr: "", note: "" },
        { id: "2", date: "2026-10-20", course: "한강", km: 10, sec: 55 * 60, hr: "", note: "" },
      ],
      races: [], tierGender: "m", tierBirthYear: 1992,
    }));
  });
  await page.clock.setFixedTime(new Date("2026-12-25T09:00:00"));
  await page.goto("/#tier");
  const svg = page.locator("svg[aria-label*='6개월 점수']");
  const paths = svg.locator("path");
  await expect(paths).toHaveCount(2);
  for (const d of await paths.all()) {
    const dAttr = (await d.getAttribute("d"))!;
    const xs = [...dAttr.matchAll(/[ML]([\d.]+) /g)].map((m) => +m[1]);
    expect(Math.max(...xs) - Math.min(...xs)).toBeGreaterThan(10); // 점 하나가 아니라 폭이 있는 선 — 사라지지 않음
  }
});

for (const width of [390, 430]) {
  test(`2) ${width}px에서 점 8개를 하나씩 누르면 누른 점이 그대로 골라짐`, async ({ page }) => {
    await page.setViewportSize({ width, height: 1000 });
    await page.addInitScript((dates) => {
      localStorage.setItem("track_mvp_v1", JSON.stringify({
        seeded: false, name: "러너", goal: 25, submitted: {},
        runs: dates.map((d: string, i: number) => ({
          id: String(i), date: d, course: "탄천", km: 5, sec: 1500 + i * 5, hr: "", note: "",
        })),
        races: [], tierGender: "m", tierBirthYear: 1995,
      }));
    }, Array.from({ length: 8 }, (_, i) => daysAgo(170 - i * 20)));
    await page.goto("/#tier");

    const svg = page.locator("svg[aria-label*='6개월 점수']");
    const cap = page.locator(".tiergraph-cap");
    const dots = svg.locator("circle");
    await expect(dots).toHaveCount(8);
    for (let i = 0; i < 8; i++) {
      const dot = dots.nth(i);
      await dot.scrollIntoViewIfNeeded();
      await dot.click({ force: true });
      const r = await dot.getAttribute("r");
      expect(r).toBe("6"); // 누른 점 자신이 선택(반지름 6)됨
      await expect(cap).not.toHaveText(""); // 캡션도 갱신됨
    }
  });
}

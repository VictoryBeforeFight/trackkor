/* D3(메일 연결, SPEC v1.4) 회귀 확인 테스트. `npm run test:e2e`로 돌립니다.
 *
 * 가짜 서버에서 주소 값으로 볼 수 있는 6가지 상태(기획 재검수 요청 — 이름):
 *   1) 메일 보냄      — 기본값(고장 없음)으로 "연결 메일 받기"를 누르면 그대로 성공.
 *   2) 연결 완료      — ?crewLinkConfirmed=1 (앱으로 돌아왔을 때 is_anonymous가 false로 바뀜)
 *   3) 이미 쓰는 메일  — ?crewFault=email_exists
 *   4) 요청이 너무 많음 — ?crewFault=rate_limited (기존 공용 고장값 재사용)
 *   5) 인터넷 끊김    — ?crewFault=offline (기존 공용 고장값 재사용)
 *   6) 옛 크루 나가기 실패 — ?crewFault=relink_leave_fail
 */
import { expect, test } from "@playwright/test";

// 익명(크루용 임시 계정) 세션을 track_auth_v1에 직접 심습니다 — crewFake.ts의 fakeJwt와
// 같은 모양(점 3개, 가운데가 base64url JSON)이어야 isAnonymousSession이 알아봅니다.
function seedAnonAuth(uid = "anon-e2e-1") {
  localStorage.setItem("track_crew_on", "1");
  localStorage.setItem(
    "track_auth_v1",
    JSON.stringify({
      token: `h.${btoa(JSON.stringify({ sub: uid, is_anonymous: true })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")}.s`,
      refresh: "r-" + uid,
      exp: Date.now() + 3600000,
      uid,
    }),
  );
}

async function openCrewTab(page: import("@playwright/test").Page) {
  await page.locator(".crewtoggle button", { hasText: "크루" }).click();
  await page.waitForSelector(".crewscreen");
}

test("1) 메일 보냄 — 익명 사용자가 크루 화면의 '메일 연결해 두세요' 상자에서 바로 성공", async ({ page }) => {
  await page.addInitScript(seedAnonAuth, "anon-1");
  await page.goto("/?crewDemo=solo-with-tier#best");
  await openCrewTab(page);
  await expect(page.locator(".crewtodo .t", { hasText: "메일을 연결해 두세요" })).toBeVisible();
  await page.locator(".crewtodo button", { hasText: "메일 연결하기" }).click();
  await expect(page.locator(".sheetwrap h2", { hasText: "메일 연결하기" })).toBeVisible();
  await page.fill("#aEmail", "me@example.com");
  await page.locator("button[type=submit]").click();
  await expect(page.locator(".ok")).toContainText("메일을 보냈어요");
});

test("2) 연결 완료 — 앱으로 돌아오면(visibilitychange) 메일을 연결했다는 알림이 뜸", async ({ page }) => {
  await page.addInitScript(seedAnonAuth, "anon-2");
  // D3 재검수 2번: 메일을 보낸 적이 있다는 표시(24시간 안)가 있어야만 확인합니다.
  await page.addInitScript(() => {
    localStorage.setItem("track_email_link_sent_v1", JSON.stringify({ uid: "anon-2", sentAt: Date.now() }));
  });
  await page.goto("/?crewDemo=solo-with-tier&crewLinkConfirmed=1#best");
  await openCrewTab(page);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.locator(".toast")).toContainText("메일을 연결했어요");
  // 더는 익명이 아니므로 상자가 사라짐.
  await expect(page.locator(".crewtodo", { hasText: "메일을 연결해 두세요" })).toHaveCount(0);
});

test("2-1) 아직 링크를 안 눌렀으면(crewLinkConfirmed 없음) 조용히 넘어감(알림 없음)", async ({ page }) => {
  await page.addInitScript(seedAnonAuth, "anon-2b");
  await page.goto("/?crewDemo=solo-with-tier#best");
  await openCrewTab(page);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForTimeout(300);
  await expect(page.locator(".toast")).toHaveCount(0);
  await expect(page.locator(".crewtodo", { hasText: "메일을 연결해 두세요" })).toBeVisible();
});

test("3) 이미 쓰는 메일 + 크루 있음 — '이 메일로 로그인할까요?' 확인 창이 뜨고, 로그인하면 메일을 보냄", async ({ page }) => {
  await page.addInitScript(seedAnonAuth, "anon-3");
  await page.goto("/?crewDemo=solo-with-tier&crewFault=email_exists#best");
  await openCrewTab(page);
  await page.locator(".crewtodo button", { hasText: "메일 연결하기" }).click();
  await page.fill("#aEmail", "taken@example.com");
  await page.locator("button[type=submit]").click();
  await expect(page.locator(".confirm h3", { hasText: "이 메일로 로그인할까요?" })).toBeVisible();
  await page.locator(".confirm button", { hasText: "로그인" }).click();
  await expect(page.locator(".toast")).toContainText("메일을 보냈어요");
  // D3 재검수 5번: 보내는 시점엔 옛 uid 표시만 남기고(가벼운 "로그인 예정" 표시), 세션 전체는
  // 아직 담지 않습니다 — 실제 캡처는 메일의 링크를 눌러 세션이 바뀌는 그 순간(consumeHash)에.
  const relogin = await page.evaluate(() => localStorage.getItem("track_pending_relogin_v1"));
  expect(relogin).not.toBeNull();
  expect(JSON.parse(relogin!).oldUid).toBe("anon-3");
  const pending = await page.evaluate(() => localStorage.getItem("track_pending_anon_leave_v1"));
  expect(pending).toBeNull();
});

test("4) 이미 쓰는 메일 + 크루 없음 — 확인 창 없이 바로 로그인 메일을 보냄", async ({ page }) => {
  await page.addInitScript(seedAnonAuth, "anon-4");
  // crewDemo=none(크루 없음)이면 호출하는 쪽(AuthSheet)이 crewLoad.crew를 null로 보고 바로
  // 로그인 메일을 보내야 합니다(확인 창을 거치지 않음) — 메일 연결은 내 정보 탭에서 엽니다.
  await page.goto("/?crewDemo=none&crewFault=email_exists#me");
  await page.locator("button", { hasText: "로그인과 기록 보관" }).click();
  // D3 재검수 9번: 크루가 없으니(crewDemo=none) 제목도 "메일 연결하기"여야 함.
  await expect(page.locator(".sheetwrap h2", { hasText: "메일 연결하기" })).toBeVisible();
  await page.locator("button", { hasText: "메일 연결하기" }).click();
  await page.fill("#aEmail", "taken@example.com");
  await page.locator("button[type=submit]").click();
  await expect(page.locator(".confirm")).toHaveCount(0);
  await expect(page.locator(".ok")).toContainText("메일을 보냈어요");
});

test("5) 요청이 너무 많음 / 인터넷 끊김 — 각각의 안내 문구가 뜸", async ({ page }) => {
  // crewFault는 페이지 전체에 걸리는 값이라(크루 조회도 같이 실패), 크루 조회 성공을
  // 필요로 하지 않는 내 정보 → 프로필 → 메일 연결하기 경로로 엽니다.
  await page.addInitScript(seedAnonAuth, "anon-5a");
  await page.goto("/?crewDemo=solo-with-tier&crewFault=rate_limited#me");
  await page.locator("button", { hasText: "로그인과 기록 보관" }).click();
  await page.locator("button", { hasText: "메일 연결하기" }).click();
  await page.fill("#aEmail", "me@example.com");
  await page.locator("button[type=submit]").click();
  await expect(page.locator(".err")).toContainText("너무 많");

  await page.addInitScript(seedAnonAuth, "anon-5b");
  await page.goto("/?crewDemo=solo-with-tier&crewFault=offline#me");
  await page.locator("button", { hasText: "로그인과 기록 보관" }).click();
  await page.locator("button", { hasText: "메일 연결하기" }).click();
  await page.fill("#aEmail", "me@example.com");
  await page.locator("button[type=submit]").click();
  await expect(page.locator(".err")).toContainText("인터넷");
});

test("6) 옛 크루 나가기 실패 — 새 로그인은 그대로 유지되고, 쌓아 둔 값은 남아 다음에 다시 시도함(D3 재검수 5번)", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("track_crew_on", "1");
    localStorage.setItem(
      "track_pending_anon_leave_v1",
      JSON.stringify({ oldUid: "anon-old", oldToken: "t", oldRefresh: "r", oldExp: Date.now() + 1000, crewId: "c1", firstAttemptAt: Date.now() }),
    );
    localStorage.setItem(
      "track_auth_v1",
      JSON.stringify({ token: "fake.jwt.token", refresh: "r-new", exp: Date.now() + 3600000, uid: "mail-uid-1" }),
    );
  });
  await page.goto("/?crewDemo=normal&crewFault=relink_leave_fail#me");
  await page.waitForTimeout(300);
  // 재검수 5번: 실패(서버 오류류)는 인터넷 끊김/429/5xx와 같은 취급 — 지우지 않고 남겨서
  // 다음 실행 때(최대 7일) 다시 시도합니다.
  const pending = await page.evaluate(() => localStorage.getItem("track_pending_anon_leave_v1"));
  expect(pending).not.toBeNull();
  const auth = await page.evaluate(() => JSON.parse(localStorage.getItem("track_auth_v1") || "{}"));
  expect(auth.uid).toBe("mail-uid-1"); // 새 로그인은 그대로 유지됨
});

test("크루 화면의 '메일을 연결해 두세요' 상자 — '나중에'를 누르면 14일 동안 숨음", async ({ page }) => {
  await page.addInitScript(seedAnonAuth, "anon-later");
  await page.goto("/?crewDemo=solo-with-tier#best");
  await openCrewTab(page);
  await expect(page.locator(".crewtodo", { hasText: "메일을 연결해 두세요" })).toBeVisible();
  await page.locator(".crewtodo .later", { hasText: "나중에" }).click();
  await expect(page.locator(".crewtodo", { hasText: "메일을 연결해 두세요" })).toHaveCount(0);
  await page.reload();
  await openCrewTab(page);
  await expect(page.locator(".crewtodo", { hasText: "메일을 연결해 두세요" })).toHaveCount(0);
});

for (const width of [320, 390]) {
  test(`'나중에' 버튼이 ${width}px에서도 상자 밖으로 밀려 잘리지 않음(D3 재검수 8번)`, async ({ page }) => {
    // click()은 스크롤해서 눌러 버려 가로 넘침을 못 잡으므로, 스크롤 없이 지금 뷰포트 안의
    // 실제 위치(boundingBox)를 직접 봅니다.
    await page.setViewportSize({ width, height: 800 });
    await page.addInitScript(seedAnonAuth, `anon-later-${width}`);
    await page.goto("/?crewDemo=solo-with-tier#best");
    await openCrewTab(page);
    const later = page.locator(".crewtodo .later", { hasText: "나중에" });
    await expect(later).toBeVisible();
    const box = await later.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x + box!.width).toBeLessThanOrEqual(width);
    expect(box!.x).toBeGreaterThanOrEqual(0);
  });
}

test("프로필 창(익명) — 로그아웃 버튼이 없고 '메일 연결하기'만 있음", async ({ page }) => {
  await page.addInitScript(seedAnonAuth, "anon-profile");
  await page.goto("/?crewDemo=solo-with-tier#me");
  await page.locator("button", { hasText: "로그인과 기록 보관" }).click();
  await expect(page.locator(".sheetwrap h2", { hasText: "크루에 참여 중" })).toBeVisible();
  await expect(page.locator(".sheetwrap button", { hasText: "로그아웃" })).toHaveCount(0);
  await expect(page.locator(".sheetwrap button", { hasText: "메일 연결하기" })).toBeVisible();
});

test("7) [필수] 새 기기(로컬 기록 없음) + 메일이 이미 연결된 세션 — 크루와 티어가 그대로 보임", async ({ page }) => {
  // "새 기기"를 흉내: track_mvp_v1을 아예 심지 않고(로컬 기록 전혀 없음), 메일 연결이 끝난
  // (익명이 아닌) 세션만 둡니다. 크루 데이터는 서버(가짜 서버)에서 오므로 로컬 기록과 무관하게
  // 그대로 보여야 합니다.
  await page.addInitScript(() => {
    localStorage.setItem("track_crew_on", "1");
    localStorage.setItem(
      "track_auth_v1",
      JSON.stringify({ token: "fake.jwt.token", refresh: "r-newdevice", exp: Date.now() + 3600000, uid: "mail-uid-2" }),
    );
  });
  await page.goto("/?crewDemo=normal#best");
  const s = await page.evaluate(() => JSON.parse(localStorage.getItem("track_mvp_v1") || "{}"));
  expect(s.runs).toEqual([]); // 로컬 기록은 처음 켤 때 생기는 빈 상태뿐, 넣은 기록은 없음
  await openCrewTab(page);
  await expect(page.locator(".crewhead h2")).toHaveText("불금러닝");
  await expect(page.locator(".tierdist")).toBeVisible();
  await expect(page.locator(".crewsection .h", { hasText: "크루원" })).toBeVisible();
});

test("7-1) 새 기기 + crewReport=1 — 기록이 없어도 내 티어를 지우거나 보고하지 않음", async ({ page }) => {
  // 티어 보고 로직이 실제로 돌아가게(crewReport=1) 켜 놓고도, 로컬 기록이 아예 없는 새
  // 기기에서 보고가 0번이어야 합니다 — shouldAttemptTierReport가 꺼져 있을 때(다른
  // 테스트들의 기본값)는 이 경로 자체가 안 돌아 이 문제를 못 잡았습니다.
  // 보고는 디바운스(600ms) 뒤에 나가므로 300ms만 기다리면 아직 안 나간 것과 "원래 안
  // 나감"을 구분 못 합니다(재재검수 3번) — 크루 화면이 뜬 뒤 2초를 기다려 세어 봅니다.
  await page.addInitScript(() => {
    localStorage.setItem("track_crew_on", "1");
    localStorage.setItem(
      "track_auth_v1",
      JSON.stringify({ token: "fake.jwt.token", refresh: "r-newdevice2", exp: Date.now() + 3600000, uid: "mail-uid-3" }),
    );
  });
  await page.goto("/?crewDemo=normal&crewReport=1#best");
  await openCrewTab(page);
  await expect(page.locator(".crewhead h2")).toHaveText("불금러닝");
  await page.waitForTimeout(2000);
  const calls = await page.evaluate(() => (window as any).__CREW_FAKE_SET_TIER_CALLS__ || 0);
  expect(calls).toBe(0);
});

test("7-2) 기록이 있는 기기 + crewReport=1 — 같은 조건에서 보고가 1번은 나감(7-1이 살아있는 시험인지 확인)", async ({ page }) => {
  // 7-1과 똑같은 대기/측정 방식으로, "기록이 있으면 1번은 나간다"는 걸 확인해 둬야 7-1의
  // 0이 "로직이 안 도는 것"이 아니라 "기록이 없어서 0인 것"이라고 믿을 수 있습니다.
  await page.addInitScript(() => {
    localStorage.setItem(
      "track_mvp_v1",
      JSON.stringify({
        seeded: false, name: "러너", goal: 25, goalSet: true, submitted: {},
        runs: [{ id: "r1", date: "2026-12-20", course: "c", km: 5, sec: 2400, hr: "", note: "" }],
        races: [], tierGender: "m", tierBirthYear: 1990, tierResultSeen: true, seasonSeen: "2026-4",
      }),
    );
    localStorage.setItem("track_crew_on", "1");
    localStorage.setItem(
      "track_auth_v1",
      JSON.stringify({ token: "fake.jwt.token", refresh: "r-newdevice3", exp: Date.now() + 3600000, uid: "mail-uid-4" }),
    );
  });
  await page.goto("/?crewDemo=normal&crewReport=1#best");
  await openCrewTab(page);
  await expect(page.locator(".crewhead h2")).toHaveText("불금러닝");
  await page.waitForTimeout(2000);
  const calls = await page.evaluate(() => (window as any).__CREW_FAKE_SET_TIER_CALLS__ || 0);
  expect(calls).toBe(1);
});

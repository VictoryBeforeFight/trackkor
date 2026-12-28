/* D3(메일 연결) 재검수 — crew.ts/supabase.ts의 real 구현(가짜 서버가 아님)을 fetch만
 * 가짜로 막고 시험합니다. `npm run test:e2e-real`로 돌립니다(playwright.e2e-real.config.ts,
 * vite --mode e2e-real로 CREW_SERVER_READY만 이 빌드에서 true — src/lib/crew.ts 참고).
 * 운영 Supabase(rjotjnmdlhsiqrvkzgkr)로는 어떤 요청도 실제로 나가면 안 되므로, 모든 요청을
 * page.route로 가로막고(installGuard) 각 시험이 필요한 경로만 따로 답합니다 — 못 막은
 * 요청은 500으로 답해 조용히 운영으로 새 나가지 않게 합니다.
 *
 * 1~6번은 기획 재검수, 7~8번은 재재검수(아래 번호와 그대로 대응):
 *   1) 새 로그인이 옛 익명 세션에 덮임 — 같은 컨텍스트의 탭 두 개
 *   2) 돌아올 때마다 갱신 토큰을 씀 — GET으로 먼저 확인, 바뀌었을 때만 한 번 갱신
 *   3) 422를 전부 "이미 쓰는 메일"로 봄 — error_code로 구분
 *   4) 크루 정보를 못 받았을 때 확인 없이 전송 — 크루 "확실히 없음"일 때만 건너뜀
 *   5) 옛 크루 나가기에 쓰는 세션이 낡음 — consumeHash 때의 신선한 세션 + crew_get으로 크루 id
 *   6) 나가기 정보가 안 지워짐 — 자기 자신이 메일 연결을 마치면 지움
 *   7) 재재검수 1번: 액세스 토큰이 만료된 채 돌아와도(GET이 401) 메일 연결을 못 알아채던 문제
 *      — GET 전에 ensureToken으로 먼저 만료를 확인
 *   8) 재재검수 2번: 로그아웃 직후, 로그아웃 전에 이미 보낸(늦게 돌아온) 크루 조회가 이전
 *      사람의 크루로 화면을 덮어쓰던 문제 — reloadCrew의 "세션 없음" 조기 종료에서도
 *      요청 세대 번호를 올림
 * 재재검수 2번 중 "저장이 막힌 브라우저에서 로그인이 풀림" 쪽은 storage.test.ts에서
 * 단위 테스트로 직접 검증합니다(이유는 이 파일 2번째 재재검수 관련 테스트가 있던 자리의
 * git 이력 참고).
 */
import { expect, test, type Page } from "@playwright/test";

const SB_HOST = "https://rjotjnmdlhsiqrvkzgkr.supabase.co";

function b64url(s: string): string {
  return Buffer.from(s, "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fakeJwt(payload: object): string {
  return `h.${b64url(JSON.stringify(payload))}.s`;
}

/** 모든 요청을 가로막습니다 — 못 막은 경로는 500으로 답해, 실수로 운영 Supabase로 새
 * 나가는 요청이 조용히 성공한 것처럼 보이지 않게 합니다. 이후 등록하는 route가 더
 * 구체적인 경로를 먼저 받습니다(플레이라이트는 나중에 등록한 쪽을 먼저 봄). */
async function installGuard(page: Page) {
  await page.route(`${SB_HOST}/**`, (route) =>
    route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ message: "unmocked: " + route.request().url() }) }),
  );
}

async function seed(page: Page, auth: Record<string, unknown>) {
  await page.addInitScript((a) => {
    localStorage.setItem("track_crew_on", "1");
    localStorage.setItem("track_auth_v1", JSON.stringify(a));
  }, auth);
}

function farExp() {
  return Date.now() + 999999 * 1000;
}

function mockCrewGetNone(page: Page) {
  return page.route(`${SB_HOST}/rest/v1/rpc/crew_get`, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: "null" }),
  );
}
function mockCrewGetCrew(page: Page, crewId: string, members: unknown[] = []) {
  return page.route(`${SB_HOST}/rest/v1/rpc/crew_get`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ id: crewId, name: "테스트크루", invite_token: "inv-1", next_leader_member_id: null, members }),
    }),
  );
}
function mockOtpOk(page: Page) {
  // sendMagicLink가 redirect_to를 쿼리로 보내므로(1차 공개 재검수 — netlify로 돌아가던 문제),
  // 쿼리 없는 경로만 잡던 패턴을 ?*로 넓힘.
  return page.route(`${SB_HOST}/auth/v1/otp?*`, (route) => route.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
}
async function openCrewTab(page: Page) {
  await page.locator(".crewtoggle button", { hasText: "크루" }).click();
  await page.waitForSelector(".crewscreen");
}

test("1) [필수] 새 로그인이 다른 탭에서 열려도, 이 탭이 들고 있던 옛 익명 세션으로 덮어쓰지 않음", async ({ browser }) => {
  const context = await browser.newContext();
  const page1 = await context.newPage();
  await installGuard(page1);
  await seed(page1, { token: fakeJwt({ sub: "anon-1", is_anonymous: true }), refresh: "r-anon-1", exp: farExp(), uid: "anon-1" });
  // 메일을 보낸 적이 있다는 표시가 있어도(그래서 checkEmailLinkConfirmed가 동작할 조건이라도)
  // 저장소를 먼저 읽는 쪽이 먼저 걸려 GET조차 안 나가야 합니다.
  await page1.addInitScript(() => {
    localStorage.setItem("track_email_link_sent_v1", JSON.stringify({ uid: "anon-1", sentAt: Date.now() }));
  });
  let userGetCalls = 0;
  await page1.route(`${SB_HOST}/auth/v1/user`, (route) => {
    userGetCalls++;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ is_anonymous: true }) });
  });
  await mockCrewGetNone(page1);
  await page1.goto("/?#best");
  await page1.waitForSelector(".tabs");

  // 메일의 링크는 보통 새 탭에서 열립니다 — 같은 컨텍스트(저장소 공유)의 새 페이지로 흉내.
  const page2 = await context.newPage();
  await installGuard(page2);
  await mockCrewGetNone(page2);
  const mailToken = fakeJwt({ sub: "mail-9", is_anonymous: false });
  await page2.goto(`/#access_token=${mailToken}&refresh_token=newref&expires_in=3600`);
  await page2.waitForSelector(".tabs");
  await expect.poll(async () => JSON.parse((await page1.evaluate(() => localStorage.getItem("track_auth_v1"))) || "{}").uid).toBe("mail-9");

  // 원래 탭(page1)으로 "돌아와서" visibilitychange가 떠도, 이미 저장소가 mail-9로 바뀐 걸
  // 알아채고 더는 건드리지 않아야 합니다(GET조차 다시 안 나감).
  await page1.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page1.waitForTimeout(300);
  const finalAuth = JSON.parse((await page1.evaluate(() => localStorage.getItem("track_auth_v1"))) || "{}");
  expect(finalAuth.uid).toBe("mail-9"); // anon-1로 되돌아가지 않음
  expect(userGetCalls).toBe(0); // 저장소가 먼저 걸려서 네트워크조차 안 탐

  await context.close();
});

test("2) [필수] 앱으로 돌아올 때마다 갱신 토큰을 쓰지 않음 — GET으로 먼저 확인, 바뀌었을 때만 한 번 갱신", async ({ page }) => {
  await installGuard(page);
  await seed(page, { token: fakeJwt({ sub: "anon-2", is_anonymous: true }), refresh: "r-anon-2", exp: farExp(), uid: "anon-2" });
  await page.addInitScript(() => {
    localStorage.setItem("track_email_link_sent_v1", JSON.stringify({ uid: "anon-2", sentAt: Date.now() }));
  });
  await mockCrewGetNone(page);
  let getCalls = 0;
  let refreshCalls = 0;
  let confirmed = false;
  await page.route(`${SB_HOST}/auth/v1/user`, (route) => {
    getCalls++;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ is_anonymous: !confirmed }) });
  });
  const newToken = fakeJwt({ sub: "anon-2", is_anonymous: false });
  await page.route(`${SB_HOST}/auth/v1/token*`, (route) => {
    refreshCalls++;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ access_token: newToken, refresh_token: "r-anon-2-new", expires_in: 3600 }),
    });
  });
  await page.goto("/?#best");
  await page.waitForSelector(".tabs");

  // 아직 안 눌렀을 때 3번 돌아와도 GET만 3번, 갱신은 0번.
  for (let i = 0; i < 3; i++) {
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.waitForTimeout(150);
  }
  expect(getCalls).toBe(3);
  expect(refreshCalls).toBe(0);

  // 이제 눌렀다고 치고(is_anonymous:false) 4번째 돌아옴 — 이때 딱 한 번만 갱신.
  confirmed = true;
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForTimeout(150);
  expect(refreshCalls).toBe(1);

  // 그 뒤로 또 돌아와도(이미 익명이 아니므로) GET도 갱신도 더는 안 나감.
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForTimeout(150);
  expect(getCalls).toBe(4);
  expect(refreshCalls).toBe(1);
});

test("3) 422여도 error_code가 email_exists가 아니면 '이미 쓰는 메일'로 보지 않음", async ({ page }) => {
  await installGuard(page);
  await seed(page, { token: fakeJwt({ sub: "anon-3", is_anonymous: true }), refresh: "r-anon-3", exp: farExp(), uid: "anon-3" });
  await mockCrewGetNone(page);
  await page.route(`${SB_HOST}/auth/v1/user?*`, (route) =>
    route.fulfill({ status: 422, contentType: "application/json", body: JSON.stringify({ error_code: "validation_failed" }) }),
  );
  await page.goto("/?#me");
  await page.locator("button", { hasText: "로그인과 기록 보관" }).click();
  await page.locator("button", { hasText: "메일 연결하기" }).click();
  await page.fill("#aEmail", "bad@address");
  await page.locator("button[type=submit]").click();
  await expect(page.locator(".err")).toContainText("메일 주소를 확인해 주세요");
  await expect(page.locator(".confirm")).toHaveCount(0); // "이미 쓰는 메일" 확인 창이 뜨면 안 됨
});

test("4) 크루 조회가 실패/대기 중이면 확인 없이 바로 보내지 않고, 확인 창을 띄움", async ({ page }) => {
  await installGuard(page);
  await seed(page, { token: fakeJwt({ sub: "anon-4", is_anonymous: true }), refresh: "r-anon-4", exp: farExp(), uid: "anon-4" });
  // crew_get이 500 — "크루 없음"이 아니라 "모름"입니다.
  await page.route(`${SB_HOST}/rest/v1/rpc/crew_get`, (route) =>
    route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ message: "boom" }) }),
  );
  await page.route(`${SB_HOST}/auth/v1/user?*`, (route) =>
    route.fulfill({ status: 422, contentType: "application/json", body: JSON.stringify({ error_code: "email_exists" }) }),
  );
  await mockOtpOk(page);
  await page.goto("/?#me");
  await page.locator("button", { hasText: "로그인과 기록 보관" }).click();
  await page.locator("button", { hasText: "메일 연결하기" }).click();
  await page.fill("#aEmail", "taken@example.com");
  await page.locator("button[type=submit]").click();
  // 크루를 몰라도(불러오는 중/오류) 확인 창이 떠야 합니다.
  await expect(page.locator(".confirm h3", { hasText: "이 메일로 로그인할까요?" })).toBeVisible();
});

test("5) 옛 크루 나가기 — 보낸 뒤 로그인 전에 세션이 갱신돼도, 세션이 바뀌는 순간의 신선한 세션으로 나감", async ({ page }) => {
  await installGuard(page);
  const oldUid = "anon-5";
  await seed(page, { token: fakeJwt({ sub: oldUid, is_anonymous: true }), refresh: "r-anon-5-v1", exp: farExp(), uid: oldUid });
  const crewId = "crew-5";
  await mockCrewGetCrew(page, crewId, [{ id: "m1", nickname: "나", tier_name: null, resting: false, promoted_from: null, is_me: true, is_leader: true }]);
  await page.route(`${SB_HOST}/auth/v1/user?*`, (route) =>
    route.fulfill({ status: 422, contentType: "application/json", body: JSON.stringify({ error_code: "email_exists" }) }),
  );
  await mockOtpOk(page);
  await page.goto("/?#me");
  await page.locator("button", { hasText: "로그인과 기록 보관" }).click();
  await page.locator("button", { hasText: "메일 연결하기" }).click();
  await page.fill("#aEmail", "taken@example.com");
  await page.locator("button[type=submit]").click();
  await expect(page.locator(".confirm h3", { hasText: "이 메일로 로그인할까요?" })).toBeVisible();
  await page.locator(".confirm button", { hasText: "로그인" }).click();
  await expect(page.locator(".toast")).toContainText("메일을 보냈어요");
  const relogin = JSON.parse((await page.evaluate(() => localStorage.getItem("track_pending_relogin_v1"))) || "null");
  expect(relogin?.oldUid).toBe(oldUid);

  // 보낸 뒤(로그인 전) 평소 사용으로 익명 세션이(토큰까지) 갱신됐다고 침 — 메일을 보낸 그
  // 순간에(CrewConfirmSheet) 캡처한 옛 값이 아니라, 세션이 바뀌기 "직전"(consumeHash) 값
  // 으로 나가야 합니다(재검수 5번). 토큰에 v:2를 넣어 "메일을 보낼 때의 토큰"과 구분합니다.
  const rotatedToken = fakeJwt({ sub: oldUid, is_anonymous: true, v: 2 });
  // page.evaluate로 바로 쓰면, 다음 줄의 goto가 새 문서를 열면서 seed()가 addInitScript로
  // 심어 둔 "옛(로테이션 전) 세션" 스크립트가 다시 돌아 덮어써 버립니다 — addInitScript를
  // 하나 더 등록해(실행 순서상 나중에 돈) 다음 이동부터는 이 값이 이기게 합니다.
  await page.addInitScript(
    (args) => {
      localStorage.setItem("track_auth_v1", JSON.stringify({ token: args.token, refresh: args.refresh, exp: Date.now() + 999999000, uid: args.uid }));
    },
    { token: rotatedToken, refresh: "r-anon-5-ROTATED", uid: oldUid },
  );

  let leaveAuthHeader: string | null = null;
  await page.route(`${SB_HOST}/rest/v1/rpc/crew_leave`, async (route) => {
    leaveAuthHeader = await route.request().headerValue("authorization");
    return route.fulfill({ status: 200, contentType: "application/json", body: "null" });
  });

  // 메일의 링크를 누름 — 새 계정(mail-9)의 세션으로 바뀌는 순간.
  const mailToken = fakeJwt({ sub: "mail-9", is_anonymous: false });
  await page.goto(`/#access_token=${mailToken}&refresh_token=mailref&expires_in=3600`);
  await page.waitForSelector(".tabs");
  await expect.poll(() => leaveAuthHeader).not.toBeNull();
  expect(leaveAuthHeader).toBe("Bearer " + rotatedToken); // 메일을 보낼 때가 아니라 로테이션된(최신) 세션으로 나감

  await expect.poll(async () => await page.evaluate(() => localStorage.getItem("track_pending_anon_leave_v1"))).toBeNull();
});

test("6) 자기 자신이 메일을 연결해 끝내면, 남아 있던 나가기 표시를 지우고 나가지 않음", async ({ page }) => {
  await installGuard(page);
  const uid = "anon-6";
  await seed(page, { token: fakeJwt({ sub: uid, is_anonymous: true }), refresh: "r-anon-6", exp: farExp(), uid });
  await page.addInitScript(
    (args) => {
      localStorage.setItem(
        "track_pending_anon_leave_v1",
        JSON.stringify({ oldUid: args.uid, oldToken: "stale.tok", oldRefresh: "stale-r", oldExp: Date.now() + 1000, crewId: "crew-6", firstAttemptAt: Date.now() }),
      );
      localStorage.setItem("track_email_link_sent_v1", JSON.stringify({ uid: args.uid, sentAt: Date.now() }));
    },
    { uid },
  );
  await mockCrewGetNone(page);
  let leaveCalls = 0;
  await page.route(`${SB_HOST}/rest/v1/rpc/crew_leave`, (route) => {
    leaveCalls++;
    return route.fulfill({ status: 200, contentType: "application/json", body: "null" });
  });
  await page.route(`${SB_HOST}/auth/v1/user`, (route) =>
    route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ is_anonymous: false }) }),
  );
  const confirmedToken = fakeJwt({ sub: uid, is_anonymous: false });
  await page.route(`${SB_HOST}/auth/v1/token*`, (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ access_token: confirmedToken, refresh_token: "r-anon-6-new", expires_in: 3600 }),
    }),
  );
  await page.goto("/?#best");
  await page.waitForSelector(".tabs");
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect.poll(async () => JSON.parse((await page.evaluate(() => localStorage.getItem("track_auth_v1"))) || "{}").uid).toBe(uid);
  await page.waitForTimeout(300);
  expect(leaveCalls).toBe(0); // 자기 자신이므로 나가면 안 됨
  const pending = await page.evaluate(() => localStorage.getItem("track_pending_anon_leave_v1"));
  expect(pending).toBeNull(); // 남아 있던 표시는 지워짐
});

test("7) [필수] 오래 떠나 있다 돌아와도(토큰 만료) 메일 연결을 알아챔 — GET 전에 ensureToken으로 먼저 확인(재재검수 1번)", async ({ page }) => {
  // 재검수 때는 GET /auth/v1/user를 바로 불렀는데, 액세스 토큰이 실제로 만료된 채(1시간 넘게
  // 앱을 떠나 있던 경우) 부르면 401만 받고 더 해 볼 게 없어 "아직 안 눌렀음"으로 잘못
  // 봤습니다. 이제는 GET 전에 ensureToken을 먼저 불러, 만료됐을 때는 그 김에 한 번
  // 갱신합니다 — 그 갱신 결과가 이미 익명이 아니면(떠나 있는 동안 링크를 눌렀다는 뜻) GET
  // 없이 바로 연결 완료로 봅니다.
  // 시계를 진짜로 2시간 돌립니다(page.clock) — 페이지를 열 때는 토큰이 아직 안 만료된
  // 채로 둬서(크루 화면이 뜨며 처음 한 번 불리는 crewGet이 미리 갱신해 버리면, 뒤에서 보는
  // visibilitychange의 ensureToken-우선 경로를 못 가려냄), 돌아왔을 때만 "그 사이 1시간
  // 넘게 지났다"를 흉내 냅니다.
  await installGuard(page);
  const now = Date.now();
  await page.clock.install({ time: now });
  await seed(page, {
    token: fakeJwt({ sub: "anon-7", is_anonymous: true }),
    refresh: "r-anon-7",
    exp: now + 3600000, // 처음엔 안 만료 — 크루 화면이 뜰 때 미리 갱신되지 않게
    uid: "anon-7",
  });
  await page.addInitScript((sentAt) => {
    localStorage.setItem("track_email_link_sent_v1", JSON.stringify({ uid: "anon-7", sentAt }));
  }, now - 2 * 3600 * 1000);
  await mockCrewGetNone(page);
  let getCalls = 0;
  await page.route(`${SB_HOST}/auth/v1/user`, (route) => {
    getCalls++;
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ is_anonymous: true }) });
  });
  let refreshCalls = 0;
  const confirmedToken = fakeJwt({ sub: "anon-7", is_anonymous: false });
  await page.route(`${SB_HOST}/auth/v1/token*`, (route) => {
    refreshCalls++;
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ access_token: confirmedToken, refresh_token: "r-anon-7-new", expires_in: 3600 }),
    });
  });
  await page.goto("/?#best");
  await page.waitForSelector(".tabs");
  expect(refreshCalls).toBe(0); // 아직 안 만료라 크루 조회가 미리 갱신하지 않음
  await page.clock.fastForward("02:00:00"); // 앱을 2시간 떠나 있다 돌아온 상황
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.locator(".toast")).toContainText("메일을 연결했어요");
  expect(refreshCalls).toBe(1);
  expect(getCalls).toBe(0); // ensureToken의 갱신 결과로 바로 판단 — GET을 따로 더 부르지 않음
});

test("8) 로그아웃 직후, 늦게 돌아온(이미 보낸) 크루 조회가 이전 사람의 크루를 다시 보여주지 않음(재재검수 2번)", async ({ page }) => {
  // reloadCrew가 "세션 없음"으로 조기 종료할 때 요청 세대 번호(crewReqRef)를 안 올리면,
  // 로그아웃 직전에 이미 보낸 crew_get이 로그아웃 뒤에 늦게 돌아와서 그 결과("에이크루")로
  // "크루 없음" 상태를 덮어써 버립니다. crew_get 응답을 일부러 늦춰서 그 경합을 재현합니다.
  await installGuard(page);
  await seed(page, {
    token: fakeJwt({ sub: "u-a", is_anonymous: false }),
    refresh: "r-a-1",
    exp: farExp(),
    uid: "u-a",
    nick: "에이",
  });
  let crewGetCalls = 0;
  await page.route(`${SB_HOST}/rest/v1/rpc/crew_get`, async (route) => {
    crewGetCalls++;
    await new Promise((r) => setTimeout(r, 3000)); // 로그아웃이 끝난 뒤에야 돌아오게 일부러 늦춤
    return route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ id: "crew-a", name: "에이크루", invite_token: "inv-a", next_leader_member_id: null, members: [] }),
    });
  });
  await page.goto("/?#best");
  await page.waitForSelector(".tabs"); // 크루 탭을 보지 않아도 마운트 때 자동으로 조회가 뜸(D1) — 아직 안 끝난 채로 둠
  // 해시만 바꿔 같은 페이지(React 상태가 그대로) 안에서 "내 정보"로 이동 — 새로고침하면
  // 안에 떠 있던(아직 안 끝난) 크루 조회 자체가 끊겨서 이 경합을 재현할 수 없습니다.
  await page.evaluate(() => { location.hash = "#me"; });
  await page.locator(".r", { hasText: "로그인과 기록 보관" }).click();
  await page.waitForSelector(".sheetwrap");
  await page.locator("button", { hasText: "로그아웃" }).click(); // 로그아웃 — A가 비면서 reloadCrew(undefined) 재호출(아직 처음 조회는 안 끝남)
  await page.locator(".sheet-x").click();
  await page.waitForSelector(".sheetwrap", { state: "detached" });
  await page.waitForTimeout(3500); // 늦은(처음) crew_get 응답이 돌아올 시간을 줌
  expect(crewGetCalls).toBe(1); // 로그아웃 뒤에는 세션이 없어 새로 조회를 보내지 않음
  await page.evaluate(() => { location.hash = "#best"; });
  await page.locator(".crewtoggle button", { hasText: "크루" }).click();
  await page.waitForSelector(".crewempty"); // 로그아웃 상태라 크루 없음 화면이 그대로 맞음
  await expect(page.locator(".crewempty")).not.toContainText("에이크루"); // 늦게 온 응답이 덮어쓰지 않음
});

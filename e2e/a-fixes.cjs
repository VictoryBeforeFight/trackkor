/* 기획 세션이 A(React 포팅) 검수에서 찾은 버그 6건의 회귀 확인 스크립트.
   자동 테스트 스위트(vitest)에는 안 넣었습니다 — 실제 서버 끄기·오프라인·스크롤처럼
   브라우저 동작에 깊이 의존해서 jsdom으로는 못 믿을 만큼 흉내내기 어렵고, 프로젝트에
   playwright를 의존성으로 추가하지도 않았습니다(이 샌드박스엔 전역 설치돼 있지만
   저장소 devDependencies엔 없음). 그래서 사람이 필요할 때 수동으로 돌리는 스크립트로
   남겨 둡니다.

   실행 방법:
     npm run build
     node e2e/a-fixes.cjs
   (미리보기 서버는 이 스크립트가 알아서 켜고 끕니다 — 5196 포트를 씁니다.)

   모두 "OK"가 나와야 합니다. 하나라도 FAIL이면 그 번호의 수정이 깨진 것입니다.
   .cjs인 이유: 이 저장소는 "type":"module"이라 .js는 ESM으로 해석되는데, ESM의 import는
   NODE_PATH 등 전역 설치 경로를 보지 않아서(require는 봄) 이 샌드박스에 전역 설치된
   playwright를 못 찾습니다. require를 쓰려고 일부러 .cjs로 뒀습니다. */
const { chromium } = require("playwright");
const { spawn, execSync } = require("node:child_process");
const path = require("node:path");

const ROOT = path.dirname(__dirname);
const PORT = 5196;
const BASE = `http://localhost:${PORT}`;

function fail(label) {
  console.error("FAIL:", label);
  process.exitCode = 1;
}
function ok(label) {
  console.log("OK:", label);
}

function killPort() {
  // npx → node → vite로 이어지는 자식 프로세스까지 포트 기준으로 통째로 정리합니다.
  // (Node의 자식 프로세스 트리 신호 전달이 npx 경유라 자꾸 손자 프로세스가 남아서,
  // 깔끔하게 끝내려고 포트로 찾아 죽이는 방식을 씁니다.)
  try {
    execSync(`fuser -k ${PORT}/tcp`, { stdio: "ignore" });
  } catch {}
}

async function waitForPortFree(ms) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    const stillUp = await fetch(BASE + "/").then(() => true).catch(() => false);
    if (!stillUp) return;
    await new Promise((r) => setTimeout(r, 150));
  }
}

async function withServer(fn) {
  killPort();
  await waitForPortFree(3000);
  const server = spawn("npx", ["vite", "preview", "--port", String(PORT)], { cwd: ROOT });
  server.stderr.on("data", (d) => process.stdout.write("[server] " + d));
  await new Promise((r) => setTimeout(r, 2000));
  try {
    await fn(server);
  } finally {
    killPort();
    await waitForPortFree(5000);
  }
}

async function checkOfflineAfterUpdate() {
  // 1) [필수] 설치 후 서버가 죽어도(진짜 네트워크 끊김) 흰 화면이 아니어야 함
  await withServer(async (server) => {
    const browser = await chromium.launch();
    const page = await browser.newPage();
    await page.goto(BASE + "/");
    await page.waitForFunction(() => navigator.serviceWorker.ready.then((r) => !!r.active), { timeout: 15000 });
    await page.waitForTimeout(1500); // install 중 index.html+assets 캐시 완료 대기

    // fuser -k 대신 스폰한 프로세스를 직접 죽입니다 — fuser로 죽이면 그 밑의 vite 서버가
    // 소켓을 깔끔하게 닫지 못하는 경우가 있어(자산 요청이 캐시로 안 넘어가고 그냥 실패),
    // 진짜 서버가 죽는 상황을 더 가깝게 흉내내려면 이 방식이 맞습니다.
    server.kill("SIGKILL");
    await waitForPortFree(5000);

    await page.reload({ waitUntil: "load", timeout: 15000 }).catch(() => {});
    // sw.js의 openIndex()는 네트워크가 2.5초 안에 안 끝나면 캐시로 넘어가므로, 그보다 넉넉히 기다립니다.
    await page.waitForTimeout(4000);
    const rootLen = await page.evaluate(() => document.getElementById("root")?.innerHTML.length || 0);
    rootLen > 100 ? ok("1) 서버 끈 뒤 재방문해도 흰 화면 아님") : fail("1) 서버 끈 뒤 재방문 — 흰 화면");
    await browser.close();
  });
}

async function checkTabScrollAndSheetInteraction() {
  await withServer(async () => {
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 393, height: 300 } });

    // 2) 탭을 바꾸면 스크롤이 맨 위로
    await page.goto(BASE + "/#runs");
    await page.waitForTimeout(400);
    await page.evaluate(() => window.scrollTo(0, 300));
    await page.waitForTimeout(100);
    const before = await page.evaluate(() => window.scrollY);
    await page.click('a[href="#best"]');
    await page.waitForTimeout(300);
    const after = await page.evaluate(() => window.scrollY);
    before > 0 && after === 0 ? ok("2) 탭 전환 시 스크롤 맨 위로") : fail(`2) 탭 전환 스크롤 (before=${before} after=${after})`);

    // 2b) 홈 "기록 추가하기"로 시트가 열려도(해시도 #runs로 바뀜) 닫을 때 스크롤 잠금/복원 자체는 안 깨짐
    await page.goto(BASE + "/#home");
    await page.waitForTimeout(400);
    const addBtn = await page.$('a[href="#runs"]:has-text("추가")');
    await addBtn.click();
    await page.waitForTimeout(300);
    const lockedDuringSheet = await page.evaluate(() => document.body.classList.contains("scroll-locked"));
    await page.click(".sheet-x");
    await page.waitForTimeout(300);
    const unlockedAfterClose = await page.evaluate(() => !document.body.classList.contains("scroll-locked"));
    lockedDuringSheet && unlockedAfterClose
      ? ok("2b) 추가 시트 스크롤 잠금/해제가 탭 전환 스크롤 리셋과 안 부딪힘")
      : fail(`2b) 시트 스크롤 잠금 상태 이상 (locked=${lockedDuringSheet} unlockedAfter=${unlockedAfterClose})`);

    await browser.close();
  });
}

async function checkMagicLinkHashSyncAndFlash() {
  await withServer(async () => {
    const browser = await chromium.launch();
    const page = await browser.newPage();

    // 3) 만료된 로그인 링크(#error=...)로 들어오면 #best로 맞춰지고 베스트 탭에 불이 들어옴
    await page.goto(BASE + "/#error=access_denied&error_description=Link+expired");
    await page.waitForTimeout(1200);
    const hash = await page.evaluate(() => location.hash);
    const bestActive = await page.getAttribute('a[href="#best"]', "aria-current");
    hash === "#best" && bestActive === "page"
      ? ok("3) 매직링크 복귀 후 해시/탭이 #best로 맞춰짐")
      : fail(`3) 매직링크 복귀 (hash=${hash} bestActive=${bestActive})`);

    // 4) 오류 안내(flash)가 바로 사라지지 않고, 다른 화면을 다녀오면 사라짐
    const flashNow = await page.evaluate(() => document.querySelector(".tip.bad")?.textContent || null);
    await page.waitForTimeout(600);
    const flashStill = await page.evaluate(() => document.querySelector(".tip.bad")?.textContent || null);
    flashNow && flashNow === flashStill ? ok("4) 오류 안내가 바로 지워지지 않음") : fail(`4) 오류 안내 유지 (now=${flashNow} after=${flashStill})`);

    await page.click('a[href="#runs"]');
    await page.waitForTimeout(300);
    await page.click('a[href="#best"]');
    await page.waitForTimeout(300);
    const flashGone = await page.evaluate(() => document.querySelector(".tip.bad")?.textContent || null);
    flashGone === null ? ok("4) 다른 화면을 다녀오면 오류 안내가 사라짐(되살아나지 않음)") : fail(`4) 오류 안내가 되살아남: ${flashGone}`);

    await browser.close();
  });
}

async function checkUnknownHashTab() {
  await withServer(async () => {
    const browser = await chromium.launch();
    const page = await browser.newPage();
    await page.goto(BASE + "/#bogus-hash");
    await page.waitForTimeout(300);
    const homeActive = await page.getAttribute('a[href="#home"]', "aria-current");
    homeActive === "page" ? ok("5) 모르는 해시로 들어오면 홈 탭에 불이 들어옴") : fail(`5) 모르는 해시 탭 상태: ${homeActive}`);
    await browser.close();
  });
}

async function checkCourseSelectSpacing() {
  await withServer(async () => {
    const browser = await chromium.launch();
    const page = await browser.newPage({ viewport: { width: 393, height: 844 } });
    await page.goto(BASE + "/#best");
    await page.waitForTimeout(500);
    await page.click('button:has-text("코스 랭킹")').catch(() => {});
    await page.waitForTimeout(1500);
    const gap = await page.evaluate(() => {
      const sel = document.querySelector("#courseSelect");
      if (!sel) return null;
      const next = sel.closest(".field")?.nextElementSibling;
      return next ? next.getBoundingClientRect().height : null;
    });
    gap === 12 ? ok("6) 코스 선택 아래 12px 간격") : fail(`6) 코스 선택 아래 간격: ${gap}`);
    await browser.close();
  });
}

(async () => {
  await checkOfflineAfterUpdate();
  await checkTabScrollAndSheetInteraction();
  await checkMagicLinkHashSyncAndFlash();
  await checkUnknownHashTab();
  await checkCourseSelectSpacing();

  if (process.exitCode) {
    console.error("\n하나 이상 실패했습니다.");
  } else {
    console.log("\n모두 통과.");
  }
})();

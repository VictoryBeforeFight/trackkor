/* 기획 세션이 A(React 포팅) 검수에서 찾은 버그 6건의 회귀 확인 테스트.
   `npm run test:e2e`로 돌립니다(vitest 단위 테스트와 별개, Vercel 빌드에는 안 들어감).
   playwright.config.ts의 webServer가 `vite preview`를 5196 포트로 띄우고 끕니다.
   1번(오프라인)만 예외 — 서버를 실제로 죽여야 해서, 공용 서버에 영향 안 주게
   별도 포트(5197)에 자기만의 미리보기 서버를 띄웠다 죽입니다. */
import { execSync, spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const SOLO_PORT = 5197;
const SOLO_BASE = `http://localhost:${SOLO_PORT}`;

function killPort(port: number) {
  try {
    execSync(`fuser -k ${port}/tcp`, { stdio: "ignore" });
  } catch {
    // 이미 안 쓰는 포트
  }
}

async function waitForPortFree(base: string, ms: number) {
  const deadline = Date.now() + ms;
  while (Date.now() < deadline) {
    const stillUp = await fetch(base + "/").then(() => true).catch(() => false);
    if (!stillUp) return;
    await new Promise((r) => setTimeout(r, 150));
  }
}

function spawnPreview(port: number): ChildProcess {
  // webServer가 5196에 이미 떠 있는 채로 이 포트에 따로 띄우는 거라, vite의 "같은 프로젝트에
  // 미리보기 두 개" 잠금을 --bypass-lock으로 건너뜁니다.
  const server = spawn(
    "npx",
    ["vite", "preview", "--port", String(port), "--strictPort", "--bypass-lock"],
    { cwd: ROOT },
  );
  server.stderr?.on("data", (d) => process.stdout.write(`[server:${port}] ${d}`));
  return server;
}

test("1) [필수] 업데이트 후 서버가 죽어도(진짜 네트워크 끊김) 흰 화면이 아님", async ({ browser }) => {
  killPort(SOLO_PORT);
  await waitForPortFree(SOLO_BASE, 3000);
  const server = spawnPreview(SOLO_PORT);
  await new Promise((r) => setTimeout(r, 2000));

  try {
    const page = await browser.newPage();
    await page.goto(SOLO_BASE + "/");
    await page.waitForFunction(() => navigator.serviceWorker.ready.then((r) => !!r.active), { timeout: 15000 });
    await page.waitForTimeout(1500); // install 중 index.html+assets 캐시 완료 대기

    // fuser -k 대신 스폰한 프로세스를 직접 죽입니다 — fuser로 죽이면 그 밑의 vite 서버가
    // 소켓을 깔끔하게 닫지 못해 자산 요청이 캐시로 안 넘어가고 그냥 실패하는 경우가 있어서,
    // 진짜 서버가 죽는 상황을 더 가깝게 흉내내려면 이 방식이 맞습니다.
    server.kill("SIGKILL");
    await waitForPortFree(SOLO_BASE, 5000);

    await page.reload({ waitUntil: "load", timeout: 15000 }).catch(() => {});
    // sw.js의 openIndex()는 네트워크가 2.5초 안에 안 끝나면 캐시로 넘어가므로, 그보다 넉넉히 기다립니다.
    await page.waitForTimeout(4000);
    const rootLen = await page.evaluate(() => document.getElementById("root")?.innerHTML.length || 0);
    expect(rootLen).toBeGreaterThan(100);
    await page.close();
  } finally {
    killPort(SOLO_PORT);
    await waitForPortFree(SOLO_BASE, 5000);
  }
});

test("2) 탭 전환 시 스크롤이 맨 위로, 추가 시트의 스크롤 잠금/복원과는 안 부딪힘", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 300 });

  await page.goto("/#runs");
  await page.waitForTimeout(400);
  await page.evaluate(() => window.scrollTo(0, 300));
  await page.waitForTimeout(100);
  const before = await page.evaluate(() => window.scrollY);
  await page.click('a[href="#best"]');
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => window.scrollY);
  expect(before).toBeGreaterThan(0);
  expect(after).toBe(0);

  // 2b) 홈 "기록 추가하기"로 시트가 열려도(해시도 #runs로 바뀜) 닫을 때 스크롤 잠금/복원 자체는 안 깨짐
  await page.goto("/#home");
  await page.waitForTimeout(400);
  await page.locator('a[href="#runs"]:has-text("추가")').click();
  await page.waitForTimeout(300);
  const lockedDuringSheet = await page.evaluate(() => document.body.classList.contains("scroll-locked"));
  await page.click(".sheet-x");
  await page.waitForTimeout(300);
  const unlockedAfterClose = await page.evaluate(() => !document.body.classList.contains("scroll-locked"));
  expect(lockedDuringSheet).toBe(true);
  expect(unlockedAfterClose).toBe(true);
});

test("3) 만료된 로그인 링크로 들어오면 해시/탭이 #best로 맞춰짐", async ({ page }) => {
  await page.goto("/#error=access_denied&error_description=Link+expired");
  await page.waitForTimeout(1200);
  await expect(page).toHaveURL(/#best$/);
  await expect(page.locator('a[href="#best"]')).toHaveAttribute("aria-current", "page");
});

test("4) 로그인 오류 안내가 바로 사라지지 않고, 다른 화면을 다녀오면 사라짐(되살아나지 않음)", async ({ page }) => {
  await page.goto("/#error=access_denied&error_description=Link+expired");
  await page.waitForTimeout(1200);

  const flashNow = await page.locator(".tip.bad").textContent().catch(() => null);
  expect(flashNow).toBeTruthy();
  await page.waitForTimeout(600);
  await expect(page.locator(".tip.bad")).toHaveText(flashNow!);

  await page.click('a[href="#runs"]');
  await page.waitForTimeout(300);
  await page.click('a[href="#best"]');
  await page.waitForTimeout(300);
  await expect(page.locator(".tip.bad")).toHaveCount(0);
});

test("5) 모르는 해시로 들어오면 홈 탭에 불이 들어옴", async ({ page }) => {
  await page.goto("/#bogus-hash");
  await page.waitForTimeout(300);
  await expect(page.locator('a[href="#home"]')).toHaveAttribute("aria-current", "page");
});

test("6) 코스 랭킹에서 코스 선택 아래 12px 간격이 있음", async ({ page }) => {
  await page.setViewportSize({ width: 393, height: 844 });
  await page.goto("/#best");
  await page.waitForTimeout(500);
  await page.locator('button:has-text("코스 랭킹")').click().catch(() => {});
  await page.waitForTimeout(1500);
  const gap = await page.evaluate(() => {
    const sel = document.querySelector("#courseSelect");
    const next = sel?.closest(".field")?.nextElementSibling as HTMLElement | null;
    return next ? next.getBoundingClientRect().height : null;
  });
  expect(gap).toBe(12);
});

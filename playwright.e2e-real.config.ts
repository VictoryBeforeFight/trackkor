import { defineConfig } from "@playwright/test";

/** D3 재검수 "시험" 요청 — crew.ts의 real 구현(가짜가 아님)을 fetch만 가짜로 막고
 * 시험하는 전용 설정입니다. CREW_SERVER_READY는 vite의 e2e-real 모드에서만 true가
 * 되고(src/lib/crew.ts), 배포되는 코드(npm run build)에는 영향이 없습니다. */
const PORT = 5199;

export default defineConfig({
  testDir: "./e2e-real",
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  timeout: 30_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    launchOptions: {
      executablePath: "/opt/pw-browsers/chromium",
      args: ["--no-sandbox"],
    },
  },
  webServer: {
    command: `npm run build:e2e-real && npm run preview:e2e-real -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});

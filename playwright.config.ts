import { defineConfig } from "@playwright/test";

const PORT = 5196;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  reporter: [["list"]],
  timeout: 30_000,
  use: {
    baseURL: `http://localhost:${PORT}`,
    // 샌드박스에 미리 설치된 Chromium을 그대로 씁니다 — @playwright/test 버전을 거기 맞춰
    // 뒀지만, 혹시 달라지더라도 새로 내려받지 않도록 실행 파일을 직접 가리킵니다.
    launchOptions: {
      executablePath: "/opt/pw-browsers/chromium",
      args: ["--no-sandbox"],
    },
  },
  webServer: {
    command: `npm run preview -- --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    timeout: 20_000,
  },
});

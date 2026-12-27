import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    // e2e/*.spec.ts·e2e-real/*.spec.ts는 Playwright용(npm run test:e2e/test:e2e-real) —
    // vitest가 같이 주워서 돌리면 깨짐
    exclude: ["**/node_modules/**", "**/dist/**", "**/dist-e2e-real/**", "e2e/**", "e2e-real/**"],
  },
  build: {
    outDir: "dist",
    assetsDir: "assets",
    rollupOptions: {
      output: {
        // 단일 번들: 코드 분할 없음 — sw.js가 /assets/의 해시 파일을
        // 캐시 우선으로 다루는데, 지연 로딩되는 청크가 있으면
        // 업그레이드 중간에 옛 청크를 못 찾는 경우가 생길 수 있음
        manualChunks: undefined,
      },
    },
  },
});

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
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

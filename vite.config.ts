import { fileURLToPath, URL } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    port: 5173,
    watch: {
      // 本地偶尔会生成调试截图与浏览器 profile，别让它们触发整页刷新
      ignored: ["**/.gen/**", "**/.browser-*/**", "**/shots/**"],
    },
  },
});
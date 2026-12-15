/**
 * 静态托管（GitHub Pages / Cloudflare Pages 等）上的 SPA 兜底：
 * 所有路由都由 React Router 接管，刷新 /month/3 这类深链接时要能拿回 index.html。
 * 思路是在 dist/ 里放一份 index.html 的副本 404.html。
 */
import { copyFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const dist = resolve(import.meta.dirname, "..", "dist");
const index = resolve(dist, "index.html");
const notFound = resolve(dist, "404.html");

if (!existsSync(index)) {
  console.error("dist/index.html 不存在，先跑 vite build");
  process.exit(1);
}

copyFileSync(index, notFound);
console.log("dist/404.html 已生成（SPA 深链接兜底）");
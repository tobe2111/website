// 광고 화면 스크린샷 — /ads · /ads/demo · /super/ads 를 PC(1366) · 휴대폰(390)으로 찍어 확인.
//   NODE_PATH=$(npm root -g) node --experimental-sqlite scripts/ads-shots.mjs <저장 폴더> [only]   (only = 로그인 화면 빼고)
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import worker from "../src/index.js";
import { makeEnv } from "../test/shim.js";
import * as D from "../src/db.js";
import { hashPassword } from "../src/crypto.js";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = process.argv[2];
const env = makeEnv();
const su = await hashPassword("x1234567");
await D.createUser(env.DB, { email: "s@e.kr", passwordHash: su.hash, salt: su.salt, name: "s", role: "SUPERADMIN", associationId: null });
const types = { ".css": "text/css", ".js": "text/javascript", ".png": "image/png", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2" };
const srv = http.createServer(async (req, res) => {
  const p = decodeURIComponent(req.url.split("?")[0]);
  const f = path.join(ROOT, "public", p);
  if (p !== "/" && f.startsWith(path.join(ROOT, "public")) && fs.existsSync(f) && fs.statSync(f).isFile()) {
    res.writeHead(200, { "content-type": types[path.extname(f)] || "application/octet-stream" }); return res.end(fs.readFileSync(f));
  }
  const body = ["GET", "HEAD"].includes(req.method) ? undefined : await new Promise((r) => { const c = []; req.on("data", (d) => c.push(d)); req.on("end", () => r(Buffer.concat(c))); });
  const r = await worker.fetch(new Request("http://localhost:8799" + req.url, { method: req.method, headers: req.headers, body }), env, { waitUntil() {} });
  const h = {}; r.headers.forEach((v, k) => { if (k !== "set-cookie") h[k] = v; });
  const sc = r.headers.getSetCookie?.() || []; if (sc.length) h["set-cookie"] = sc;
  res.writeHead(r.status, h); res.end(Buffer.from(await r.arrayBuffer()));
});
await new Promise((r) => srv.listen(8799, r));
const { chromium } = (await import("node:module")).createRequire(import.meta.url)("playwright");
const b = await chromium.launch();
async function shot(page, url, name) { await page.goto("http://localhost:8799" + url, { waitUntil: "networkidle" }).catch(() => {}); await page.waitForTimeout(400); await page.screenshot({ path: path.join(OUT, name), fullPage: true }); }
for (const [w, tag] of [[1366, "pc"], [390, "mo"]]) {
  const ctx = await b.newContext({ viewport: { width: w, height: 900 } });
  const page = await ctx.newPage();
  await shot(page, "/ads", `ads-${tag}.png`);
  await shot(page, "/ads/demo", `demo-${tag}.png`);
  if (process.argv[3] === "only") { await ctx.close(); continue; }
  await page.goto("http://localhost:8799/login");
  await page.fill('input[name="email"]', "s@e.kr"); await page.fill('input[name="password"]', "x1234567");
  await Promise.all([page.waitForNavigation().catch(() => {}), page.click('button[type="submit"]')]);
  await shot(page, "/super/ads", `console-${tag}.png`);
  await ctx.close();
}
await b.close(); srv.close();
console.log("done");

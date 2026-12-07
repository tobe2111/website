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
// 예시 고객 몇 곳 — 콘솔 목록과 고객 대시보드를 채워 보기 위해 (예시 리포트 데이터 재사용)
const A = await import("../src/ads.js");
const { DEMO_REPORT } = await import("../src/adsDemo.js");
await A.syncClients(env.DB, [{ id: "9001", name: "예시 생활용품점" }, { id: "9002", name: "예시 치과의원" }, { id: "9003", name: "예시 카페" }]);
await A.saveReport(env.DB, "9001", { ...DEMO_REPORT, generatedAt: new Date().toISOString() }, "");
const demoToken = (await A.getClient(env.DB, "9001")).token;
async function loginCookie() {
  const g = await worker.fetch(new Request("http://localhost:8799/login"), env);
  const seed = (g.headers.getSetCookie?.() || []).find((c) => c.startsWith("sc_csrf_seed="))?.split(";")[0] || "";
  const tk = (/name="_csrf" value="([^"]+)"/.exec(await g.text()) || [])[1];
  const lr = await worker.fetch(new Request("http://localhost:8799/login", { method: "POST", headers: { cookie: seed, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ _csrf: tk, email: "s@e.kr", password: "x1234567" }).toString() }), env);
  return [seed, ...(lr.headers.getSetCookie?.() || []).map((c) => c.split(";")[0])].filter(Boolean)
    .map((c) => { const i = c.indexOf("="); return { name: c.slice(0, i), value: c.slice(i + 1), domain: "localhost", path: "/" }; });
}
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
  await shot(page, "/ads/tool", `tool-${tag}.png`);
  await shot(page, "/ads/guide/tracking", `guide-${tag}.png`);
  await shot(page, `/ads/r/${demoToken}`, `client-${tag}.png`);
  await shot(page, `/ads/r/${demoToken}/setup`, `setup-${tag}.png`);
  if (process.argv[3] === "only") { await ctx.close(); continue; }
  await ctx.addCookies(await loginCookie());
  await shot(page, "/super/ads", `console-${tag}.png`);
  await ctx.close();
}
await b.close(); srv.close();
console.log("done");

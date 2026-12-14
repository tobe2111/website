// 광고 화면 스크린샷, /ads · /ads/demo · /super/ads 를 PC(1366) · 휴대폰(390)으로 찍어 확인.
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
// 예시 고객 몇 곳, 콘솔 목록과 고객 대시보드를 채워 보기 위해 (예시 리포트 데이터 재사용)
const A = await import("../src/ads.js");
const { DEMO_REPORT } = await import("../src/adsDemo.js");
await A.syncClients(env.DB, [{ id: "9001", name: "예시 생활용품점" }, { id: "9002", name: "예시 치과의원" }, { id: "9003", name: "예시 카페" }]);
await A.saveReport(env.DB, "9001", { ...DEMO_REPORT, generatedAt: new Date().toISOString() }, "");
const demoToken = (await A.getClient(env.DB, "9001")).token;
{ // 예시 월말 보고서 (2026-11)
  const daily = Array.from({ length: 30 }, (_, i) => { const cost = 12000 + ((i * 37) % 9) * 900; return { date: `2026-11-${String(i + 1).padStart(2, "0")}`, cost, profit: Math.round(cost * (((i * 13) % 7) - 2.5) / 5) }; });
  const M = { kind: "monthly", month: "2026-11", period: { since: "2026-11-01", until: "2026-11-30", days: 30 }, settings: { margin: 30 }, mode: "profit",
    totals: { cost: 421500, sales: 1300000, clk: 903, conv: 41, profit: -31500, roas: 3.08 }, prevMonth: { month: "2026-10", cost: 455000, sales: 1180000, clk: 870, conv: 36, profit: -78000 },
    daily, summary: ["광고비는 전달보다 7% 줄었고, 실제 이익은 4만 6천 원 좋아졌습니다.", "'텀블러' 키워드가 여전히 가장 큰 손해입니다, 끄면 한 달 약 21만 원이 남습니다."],
    campaigns: [{ name: "파워링크_일반", cost: 280000, clk: 610, realRoas: 2.6, profit: -62000, verdict: "감액" }, { name: "브랜드", cost: 91500, clk: 240, realRoas: 6.1, profit: 75000, verdict: "증액" }, { name: "쇼핑검색", cost: 50000, clk: 53, realRoas: 1.2, profit: -44500, verdict: "중단 검토" }],
    items: [{ name: "유어팀 텀블러", campaign: "브랜드", cost: 61000, verdict: "증액", action: "입찰가 +20% 올리기" }, { name: "텀블러", campaign: "파워링크_일반", cost: 200000, verdict: "중단 검토", action: "광고 끄기" }, { name: "보온병 추천", campaign: "파워링크_일반", cost: 48000, verdict: "감액", action: "입찰가 −20% 낮추기" }] };
  await D.run(env.DB, "INSERT INTO ads_monthly (customer_id, month, json, updated_at) VALUES (?,?,?,datetime('now'))", "9001", "2026-11", JSON.stringify(M));
}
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
  await shot(page, `/ads/r/${demoToken}/m/2026-11`, `month-${tag}.png`);
  if (process.argv[3] === "only") { await ctx.close(); continue; }
  await ctx.addCookies(await loginCookie());
  await shot(page, "/super/ads", `console-${tag}.png`);
  if (process.env.PROBE_LINE && tag === "mo") console.log(JSON.stringify(await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll("body *")) {
      const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
      if (r.top > 40 && r.top < 80 && r.height <= 3 && r.width > 200) out.push({ tag: el.tagName, cls: el.className, h: r.height, top: r.top });
      for (const side of ["Top", "Bottom"]) { const w = parseFloat(cs["border" + side + "Width"]); if (w > 0 && r.width > 300) { const y = side === "Top" ? r.top : r.bottom; if (y > 50 && y < 75) out.push({ tag: el.tagName, cls: String(el.className), side, y, color: cs["border" + side + "Color"] }); } }
      for (const pe of ["::before", "::after"]) { const ps = getComputedStyle(el, pe); if (ps.content !== "none" && ps.position === "absolute" && parseFloat(ps.height) <= 3) out.push({ tag: el.tagName, cls: String(el.className), pe, top: ps.top, h: ps.height, bg: ps.backgroundColor }); }
    }
    const nv = document.querySelector("nav.main-nav"), c = getComputedStyle(nv); out.push({ ov: c.overflow, mh: c.maxHeight, pad: c.padding, h: c.height, bb: c.borderBottom, vis: c.visibility }); const no = nv.querySelector(".nav-out"); if (no) { const r = no.getBoundingClientRect(); out.push({ noTop: r.top, noH: r.height, noW: r.width }); } return out.slice(0, 20);
  })));
  await ctx.close();
}
await b.close(); srv.close();
console.log("done");

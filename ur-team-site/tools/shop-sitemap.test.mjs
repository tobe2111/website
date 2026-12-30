// 쇼핑몰 사이트맵의 '마지막으로 바뀐 날': 내용이 바뀐 페이지만 날짜가 새로 찍히는지.   실행: node --test ur-team-site/tools/shop-sitemap.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "w-"));
copyFileSync(new URL("../static/_worker.js", import.meta.url), join(dir, "w.mjs"));
const worker = (await import(join(dir, "w.mjs"))).default, A = "https://shop.ur-team.com/a/", B = "https://shop.ur-team.com/b/";
const xml = `<urlset><url><loc>${A}</loc></url><url><loc>${B}</loc></url></urlset>`;
function shop(hash, lm) {
  const m = new Map(lm ? [["shop:lm", JSON.stringify(lm)]] : []), puts = [];
  const kv = { async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { puts.push(k); m.set(k, v); } };
  const ASSETS = { async fetch(r) { const p = new URL(r.url).pathname; return p === "/shop/sitemap.xml" ? new Response(xml) : p === "/shop/hash.json" && hash ? new Response(JSON.stringify(hash)) : new Response("", { status: 404 }); } };
  return { m, puts, get: async (p = "/sitemap.xml") => (await worker.fetch(new Request("https://shop.ur-team.com" + p), { ADMIN: kv, ASSETS }, { waitUntil() {}, passThroughOnException() {} })).text() };
}
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
test("내용이 그대로면 날짜도 그대로, 바뀐 페이지만 오늘", async () => {
  const s = shop({ [A]: "1", [B]: "2" }, { [A]: ["1", "2026-01-05"], [B]: ["9", "2026-01-05"] }), t = await s.get();
  assert.ok(t.includes(`<loc>${A}</loc><lastmod>2026-01-05</lastmod>`)); assert.ok(t.includes(`<loc>${B}</loc><lastmod>${today}</lastmod>`));
  await s.get(); assert.equal(s.puts.filter((k) => k === "shop:lm").length, 1);
});
test("지문 파일이 없어도 목록은 나간다", async () => assert.equal(await shop(null).get(), xml));
test("robots.txt 가 날짜 붙은 목록을 가리킨다", async () => assert.match(await shop(null).get("/robots.txt"), /^Sitemap: https:\/\/shop\.ur-team\.com\/sitemap\.xml$/m));

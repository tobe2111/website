// 메타: 새 상담 신청 알림 · 고객사 광고 계정 · 상품 목록 광고
// 실행: node --experimental-sqlite --test cloudflare/test/metaassets.test.js
import { test, before, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import * as M from "../src/metaAds.js";
import * as A from "../src/metaAssets.js";
import { forgetStoredKeys } from "../src/keys.js";
import { hashPassword } from "../src/crypto.js";

const BASE = "https://console.test", SECRET = "a".repeat(32), PAGE_TOKEN = "EAAP" + "p".repeat(60);
let env, jar, real, calls, on;
const f = (p, init = {}) => worker.fetch(new Request(BASE + p, { redirect: "manual", ...init }), env, { waitUntil() {}, passThroughOnException() {} });
const jarOf = (r) => (r.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
const csrfIn = (h) => (/name="_csrf" value="([^"]+)"/.exec(h) || [])[1];
const get = async (p) => (await f(p, { headers: { cookie: jar } })).text();
async function post(path, body) {
  const page = await get("/super/meta");
  return f(path, { method: "POST", headers: { cookie: jar, origin: BASE, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ _csrf: csrfIn(page) || "x", ...body }) });
}
const loc = (r) => decodeURIComponent((r.headers.get("location") || "").replace(/\+/g, " "));
const hook = async (obj, { sig } = {}) => {
  const raw = JSON.stringify(obj);
  return f("/hooks/meta", { method: "POST", headers: { "content-type": "application/json", "x-hub-signature-256": sig || `sha256=${await M.hmacHex(SECRET, raw)}` }, body: raw });
};
const lead = (id, page = "555000111") => ({ object: "page", entry: [{ id: page, time: 1, changes: [{ field: "leadgen", value: { leadgen_id: id, page_id: page, form_id: "777000222", created_time: 1798500000 } }] }] });

before(async () => {
  env = makeEnv();
  const pw = await hashPassword("pass1234");
  await D.createUser(env.DB, { email: "super@p.kr", passwordHash: pw.hash, salt: pw.salt, name: "운영자", role: "SUPERADMIN", associationId: null });
  const g = await f("/login"), seed = jarOf(g);
  const r = await f("/login", { method: "POST", headers: { cookie: seed, origin: BASE, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ _csrf: csrfIn(await g.text()), email: "super@p.kr", password: "pass1234" }) });
  jar = [seed, jarOf(r)].filter(Boolean).join("; ");
  await M.saveAccount(env.DB, M.normalizeAccount((k) => ({ account_id: "1234567", name: "가게", margin: "", vat: "1", managed: "1" })[k]).value);
});
beforeEach(() => {
  env.META_ACCESS_TOKEN = "EAAB" + "x".repeat(60); env.META_APP_SECRET = SECRET;
  forgetStoredKeys(env.DB);
  real = globalThis.fetch; calls = []; on = { fields: [], hook: null, deny: "" };
  const sets = [{ id: "880001", name: "All shoes", product_count: 2 }];
  globalThis.fetch = async (u, init = {}) => {
    const s = String(u);
    if (s.startsWith("https://api.github.com/")) { calls.push({ method: "POST", path: s.split("/workflows/")[1], tok: "" }); return new Response(null, { status: 204 }); }
    if (!s.startsWith("https://graph.facebook.com/")) return real(u, init);
    const path = s.replace(/^https:\/\/graph\.facebook\.com\/v[\d.]+\//, "").split("?")[0], method = init.method || "GET";
    const tok = String(init.headers.authorization).slice(7), body = method === "GET" ? {} : Object.fromEntries(new URLSearchParams(init.body));
    calls.push({ method, path, tok, body });
    if (on.deny && path.includes(on.deny)) return Response.json({ error: { code: 200, message: "Missing Permission" } }, { status: 403 });
    if (path === "debug_token") return Response.json({ data: { app_id: "990099009", expires_at: 0 } });
    if (path === "me/accounts") return Response.json({ data: [{ id: "555000111", name: "Test Page", access_token: PAGE_TOKEN }] });
    if (path === "990099009/subscriptions") { if (method === "POST") { on.hook = body; return Response.json({ success: true }); } return Response.json({ data: on.hook ? [{ object: "page", active: true, callback_url: on.hook.callback_url, fields: [{ name: "leadgen" }] }] : [] }); }
    if (path === "555000111/subscribed_apps") {
      if (method === "POST") on.fields = body.subscribed_fields.split(","); if (method === "DELETE") on.fields = [];
      return Response.json(method === "GET" ? { data: on.fields.length ? [{ id: "990099009", name: "app", subscribed_fields: on.fields }] : [] } : { success: true });
    }
    if (path === "me/businesses") return Response.json({ data: [{ id: "660001", name: "Our Agency" }] });
    if (path === "660001/client_ad_accounts") return Response.json({ data: [{ account_id: "7770001", name: "Client Shop", account_status: 1, currency: "KRW" }] });
    if (path === "660001/owned_ad_accounts") return Response.json({ data: [{ account_id: "1234567", name: "Our own", account_status: 1, currency: "KRW" }] });
    if (path === "660001/client_product_catalogs") return Response.json({ data: [{ id: "440001", name: "Client Catalog", product_count: 2 }] });
    if (path === "660001/owned_product_catalogs") return Response.json({ data: [] });
    if (path === "440001/products") return Response.json({ data: [{ id: "330001", name: "Blue shoe", retailer_id: "sku-1", price: "10,000 KRW", availability: "in stock" }] });
    if (path === "440001/product_sets") { if (method === "POST") { sets.push({ id: "880002", name: body.name, product_count: 1 }); return Response.json({ id: "880002" }); } return Response.json({ data: sets }); }
    if (path === "act_1234567/campaigns" && method === "POST") return Response.json({ id: "120200077" });
    return Response.json({ error: { code: 100, message: "no" } }, { status: 400 });
  };
});
afterEach(() => { globalThis.fetch = real; delete env.META_ACCESS_TOKEN; delete env.META_APP_SECRET; delete env.GITHUB_ACTIONS_TOKEN; });

test("알림: 웹훅 연결 → 페이지 켜기 → 끄기. 페이지 토큰과 시크릿은 화면에 없다", async () => {
  let page = await get("/super/meta/alerts");
  assert.match(page, /Connect webhook/); assert.match(page, /Turn on alerts/);
  assert.match(loc(await post("/super/meta/alerts/connect", {})), /Webhook connected/);
  assert.equal(on.hook.callback_url, `${BASE}/hooks/meta`); assert.equal(on.hook.fields, "leadgen");
  assert.equal(calls.find((c) => c.method === "POST" && c.path.endsWith("/subscriptions")).tok, `990099009|${SECRET}`);
  on.fields = ["feed"];
  assert.match(loc(await post("/super/meta/alerts/page", { page: "555000111", on: "1" })), /Alerts are on for "Test Page"/);
  assert.deepEqual(on.fields, ["feed", "leadgen"], "이미 받던 다른 알림은 그대로");
  assert.equal(calls.filter((c) => c.path.endsWith("subscribed_apps")).every((c) => c.tok === PAGE_TOKEN), true);
  page = await get("/super/meta/alerts");
  assert.match(page, /Turn off/); assert.match(page, /badge-ok">Ready/);
  assert.ok(!page.includes(PAGE_TOKEN) && !page.includes(SECRET) && !page.includes(on.hook.verify_token));
  await post("/super/meta/alerts/page", { page: "555000111", on: "0" });
  assert.deepEqual(on.fields, ["feed"]);
  assert.match(loc(await post("/super/meta/alerts/page", { page: "999999999", on: "1" })), /err=1/);
});

test("알림: 메타의 주소 확인은 맞는 값일 때만 통과", async () => {
  const v = await A.verifyToken(SECRET);
  const q = (t) => `/hooks/meta?hub.mode=subscribe&hub.verify_token=${t}&hub.challenge=12345`;
  const ok = await f(q(v)); assert.equal(ok.status, 200); assert.equal(await ok.text(), "12345");
  assert.equal((await f(q("wrong"))).status, 403);
  assert.equal((await f(q(v).replace("12345", "<script>"))).status, 403);
  delete env.META_APP_SECRET;
  assert.equal((await f(q(v))).status, 503, "시크릿이 없으면 아무것도 받지 않음");
});

test("알림: 서명이 맞는 소식만 받고, 같은 신청은 한 번만 메일로. 신청자 정보는 어디에도 없다", async () => {
  env.GITHUB_ACTIONS_TOKEN = "ghp_" + "x".repeat(30);
  await D.run(env.DB, "DELETE FROM ads_outbox");
  await D.setSetting(env.DB, A.PAGE_NAMES_KEY, JSON.stringify({ 555000111: "Test Page" }));
  assert.equal((await hook(lead("999000333"), { sig: "sha256=" + "0".repeat(64) })).status, 403);
  assert.equal((await D.all(env.DB, "SELECT * FROM meta_lead_events")).length, 0);
  assert.equal((await hook(lead("999000333"))).status, 200);
  assert.equal((await hook(lead("999000333"))).status, 200);
  const box = await D.all(env.DB, "SELECT * FROM ads_outbox");
  assert.equal(box.length, 1); assert.equal(box[0].kind, "lead");
  assert.match(box[0].subject, /Test Page 새 신청 1건/); assert.match(box[0].html, /super\/meta\/leads\?page=555000111&(amp;)?form=777000222/);
  assert.equal(calls.filter((c) => c.path === "naver-ads-mail.yml/dispatches").length, 1, "메일 내보내기를 바로 시작");
  const ev = await D.all(env.DB, "SELECT * FROM meta_lead_events");
  assert.equal(ev.length, 1); assert.equal(ev[0].alerted, 1);
  assert.deepEqual(Object.keys(ev[0]).sort(), ["alerted", "created_at", "form_id", "leadgen_id", "page_id", "received_at"]);
  assert.match(await get("/super/meta/alerts"), /Lead ID 999000333/);
  assert.equal((await hook({ object: "page", entry: [{ id: "1", changes: [{ field: "feed", value: {} }] }] })).status, 200);
  assert.equal((await hook({ object: "page", entry: [null, { changes: [null, { field: "leadgen", value: { leadgen_id: "x'", page_id: "1" } }] }] })).status, 200);
  assert.equal((await D.all(env.DB, "SELECT * FROM meta_lead_events")).length, 1);
});

test("고객사 계정: 넘겨받은 계정이 보이고, 하루 한 번 읽어 메타 첫 화면에도 나타난다 (메타에는 읽기만)", async () => {
  const page = await get("/super/meta/clients");
  assert.match(page, /Our Agency/); assert.match(page, /Client Shop/); assert.match(page, /Shared by client/);
  assert.equal(calls.every((c) => c.method === "GET"), true);
  assert.match(await get("/super/meta"), /Client Shop[\s\S]{0,300}고객사가 넘겨줌/);
  const day = Date.parse("2027-01-05T22:00:00Z");                       // 한국 1월 6일 07시
  assert.deepEqual(await A.syncBusiness(env, day), { accounts: 2 });
  assert.deepEqual(await A.syncBusiness(env, day + 60e3), { skipped: "done" });
  assert.deepEqual(await A.syncBusiness(env, day - 3 * 3600e3), { skipped: "early" });
  on.deny = "me/businesses";
  assert.match(await get("/super/meta/clients"), /does not have the business_management permission/);
  assert.equal((await A.syncBusiness(env, day + 86400e3)).skipped, "error");
  assert.match(await get("/super/meta"), /Client Shop/, "못 읽은 날은 지난 목록을 그대로");
});

test("상품 목록: 상품과 묶음을 보고, 묶음을 만들고, 꺼진 캠페인을 만든다", async () => {
  const page = await get("/super/meta/catalog");
  assert.match(page, /Client Catalog/); assert.match(page, /Blue shoe/); assert.match(page, /All shoes/);
  assert.match(loc(await post("/super/meta/catalog/sets", { catalog: "440001", name: "Blue only", field: "name", word: "blue" })), /Created product set "Blue only"/);
  assert.deepEqual(calls.find((c) => c.method === "POST" && c.path === "440001/product_sets").body.filter, '{"name":{"i_contains":"blue"}}');
  assert.match(await get("/super/meta/catalog?catalog=440001&new=880002"), /Blue only<\/b> <span class="badge badge-ok">New/);
  assert.match(loc(await post("/super/meta/catalog/campaigns", { catalog: "440001", name: "Shoes", account: "" })), /err=1/);
  const r = loc(await post("/super/meta/catalog/campaigns", { catalog: "440001", name: "Shoes", account: "1234567" }));
  assert.match(r, /Created paused campaign "Shoes"/);
  const b = calls.find((c) => c.method === "POST" && c.path === "act_1234567/campaigns").body;
  assert.equal(b.status, "PAUSED"); assert.equal(b.promoted_object, '{"product_catalog_id":"440001"}');
  assert.match(await get("/super/meta/catalog?catalog=440001&camp=120200077"), /Shoes<\/b> · Campaign ID 120200077/);
  const before = calls.length;
  assert.match(loc(await post("/super/meta/catalog/sets", { catalog: "999999", name: "x", field: "name", word: "y" })), /err=1/);
  assert.equal(calls.slice(before).some((c) => c.path === "999999/product_sets"), false, "우리에게 없는 상품 목록에는 쓰지 않음");
  assert.ok(A.setDraft((k) => ({ catalog: "440001", name: "a", field: "price", word: "1" })[k]).error);
  on.deny = "product_catalogs";
  assert.match(await get("/super/meta/catalog"), /does not have the catalog_management permission/);
});

test("세 화면은 운영사만 볼 수 있다", async () => {
  for (const p of ["alerts", "clients", "catalog"]) { const r = await f(`/super/meta/${p}`); assert.equal(r.status, 303); assert.match(r.headers.get("location"), /\/login/); }
});

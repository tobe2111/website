// 운영사 콘솔 → 메타 광고 (/super/meta): 계정 추가 → 리포트(적용 목록) 올리기 → 미리보기 → 적용 → 되돌리기
// 실행: node --experimental-sqlite --test cloudflare/test/metapage.test.js
import { test, before } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import * as A from "../src/ads.js";
import * as M from "../src/metaAds.js";
import { hashPassword } from "../src/crypto.js";

const BASE = "http://localhost";
let env, jar, token;
const f = (p, init = {}) => worker.fetch(new Request(BASE + p, { redirect: "manual", ...init }), env, { waitUntil() {}, passThroughOnException() {} });
const jarOf = (r) => (r.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
const csrfIn = (h) => (/name="_csrf" value="([^"]+)"/.exec(h) || [])[1];
async function post(path, body) {
  const page = await (await f("/super/meta", { headers: { cookie: jar } })).text();
  return f(path, { method: "POST", headers: { cookie: jar, origin: BASE, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ _csrf: csrfIn(page) || "x", ...body }) });
}
const put = (id, rep) => f(`/ads/api/meta/reports/${id}`, { method: "PUT", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(rep) });
const msgOf = (r) => decodeURIComponent((r.headers.get("location") || "").replace(/\+/g, " "));
const REPORT = () => ({
  channel: "meta", generatedAt: new Date().toISOString(), mode: "profit", account: { id: "act_1234567", name: "가게" },
  period: { since: "2026-11-15", until: "2026-12-12", days: 28 }, totals: { cost: 500000, sales: 2000000, realRoas: 4, metaRoas: 5, profit: 100000 },
  adsets: [{ name: "관심사_2030", campaign: "판매", cost: 200000, realRoas: 5, profit: 80000, verdict: "증액", note: "잘 팔림" }],
  insights: [{ title: "보기만 한 구매가 많음", detail: "메타 화면보다 낮게 잡았습니다" }], comment: ["- 요약"], alerts: [],
  plan: [
    { kind: "budget", level: "adset", id: "23850001", name: "관심사_2030", campaign: "판매", why: "하루 예산 +20%", before: { daily_budget: 10000 }, after: { daily_budget: 12000 }, skip: null },
    { kind: "pause", level: "ad", id: "23850002", name: "소재B", campaign: "판매", why: "계속 손해", before: { status: "ACTIVE" }, after: { status: "PAUSED" }, skip: null },
    { kind: "budget", level: "adset", id: "23850003", name: "CBO세트", campaign: "판매", why: "", before: null, after: null, skip: "캠페인 예산(CBO)이라 바꿀 수 없음" },
  ],
});

before(async () => {
  env = makeEnv();
  const pw = await hashPassword("pass1234");
  await D.createUser(env.DB, { email: "super@p.kr", passwordHash: pw.hash, salt: pw.salt, name: "운영자", role: "SUPERADMIN", associationId: null });
  const g = await f("/login"); const seed = jarOf(g);
  const r = await f("/login", { method: "POST", headers: { cookie: seed, origin: BASE, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ _csrf: csrfIn(await g.text()), email: "super@p.kr", password: "pass1234" }) });
  jar = [seed, jarOf(r)].filter(Boolean).join("; ");
  token = await A.issueSyncToken(env.DB);
});

test("메타 화면: 로그인 · 계정 추가 · 리포트 검사 · 자동 실행용 계정 목록", async () => {
  assert.notEqual((await f("/super/meta")).status, 200);
  const empty = await (await f("/super/meta", { headers: { cookie: jar } })).text();
  assert.match(empty, /메타 계정 추가/);
  assert.match(empty, /토큰 없음/);
  assert.match(msgOf(await post("/super/meta/account", { account_id: "abc" })), /err=1/);
  assert.doesNotMatch(msgOf(await post("/super/meta/account", { account_id: "act_1234567", name: "가게", margin: "40", managed: "1", vat: "1" })), /err=1/);
  const api = await (await f("/ads/api/meta/accounts", { headers: { authorization: `Bearer ${token}` } })).json();
  assert.deepEqual(api.accounts, [{ accountId: "1234567", name: "가게", managed: true, settings: { margin: 40, organic: 0, minClicks: 30, vat: true, leadValue: 0, basis: "click" } }]);
  assert.equal((await f("/ads/api/meta/accounts")).status, 401);
  assert.equal((await put("9999999", REPORT())).status, 404);
  assert.equal((await put("1234567", { ...REPORT(), channel: "google" })).status, 400);
  const big = REPORT(); big.plan[0].after = { daily_budget: 20000 };
  assert.equal((await put("1234567", big)).status, 400, "20% 넘게 올리는 줄은 받지 않음");
  const ok = await (await put("1234567", REPORT())).json();
  assert.deepEqual(ok, { ok: true, plan: 2 });
  const page = await (await f("/super/meta", { headers: { cookie: jar } })).text();
  assert.match(page, /적용하면 바뀔 것/);
  assert.match(page, /10,000원 → <b>12,000원/);
  assert.match(page, /이번에 건너뛴 것 1건/);
  assert.match(page, /CBO/);
  assert.ok(!/—/.test(page.replace(/<script[\s\S]*?<\/script>/g, "")));
  const ch = await (await f("/super/channels", { headers: { cookie: jar } })).text();
  assert.match(ch, /\/super\/meta#m-1234567/);
  assert.match(ch, /제안 2건/);
  const gads = await (await f("/super/gads", { headers: { cookie: jar } })).text();
  assert.match(gads, /href="\/super\/meta"/);
});

test("미리보기 → 적용 → 다시 못 누름 → 그 사이 바뀌면 멈춤 → 되돌리기", async () => {
  // 토큰이 없으면 멈춤
  assert.match(msgOf(await post("/super/meta/1234567/apply", { id: "budget:23850001", preview: "1" })), /토큰/);
  env.META_ACCESS_TOKEN = "EAAB" + "x".repeat(60);
  env.META_APP_SECRET = "0123456789abcdef0123456789abcdef";
  const real = globalThis.fetch;
  const calls = [];
  let liveBudget = "10000", liveStatus = "ACTIVE";
  globalThis.fetch = async (u, init = {}) => {
    const s = String(u);
    if (!s.startsWith("https://graph.facebook.com/")) return real(u, init);
    const url = new URL(s);
    calls.push({ method: init.method, path: url.pathname, query: url.searchParams, auth: (init.headers || {}).authorization, body: init.body ? new URLSearchParams(init.body) : null });
    if (init.method === "GET") return new Response(JSON.stringify({ id: url.pathname.split("/").pop(), status: liveStatus, effective_status: liveStatus, daily_budget: liveBudget }), { status: 200 });
    return new Response(JSON.stringify({ success: true }), { status: 200 });
  };
  try {
    const pv = await post("/super/meta/1234567/apply", { id: "budget:23850001", preview: "1" });
    assert.equal(pv.status, 200);
    const pvHtml = await pv.text();
    assert.match(pvHtml, /광고세트 (?:'|&#39;)관심사_2030(?:'|&#39;) 하루 예산: 10,000원 → 12,000원/);
    assert.match(pvHtml, /name="expected" value="12000"/);
    assert.equal(calls.filter((c) => c.method === "POST").length, 0, "미리보기는 바꾸지 않음");
    assert.match(calls[0].query.get("appsecret_proof"), /^[0-9a-f]{64}$/);
    assert.equal(calls[0].query.get("access_token"), null, "토큰은 주소에 싣지 않음");
    assert.equal(calls[0].auth, `Bearer ${env.META_ACCESS_TOKEN}`);
    assert.match(msgOf(await post("/super/meta/1234567/apply", { id: "budget:23850001", expected: "11000" })), /다시 미리보기/);
    const ap = await post("/super/meta/1234567/apply", { id: "budget:23850001", expected: "12000" });
    assert.match(msgOf(ap), /반영했습니다/);
    const w = calls.filter((c) => c.method === "POST");
    assert.equal(w.length, 1);
    assert.equal(w[0].path, "/v26.0/23850001");
    assert.equal(w[0].body.get("daily_budget"), "12000");
    assert.match(msgOf(await post("/super/meta/1234567/apply", { id: "budget:23850001", preview: "1" })), /이미 반영/);
    const page = await (await f("/super/meta", { headers: { cookie: jar } })).text();
    assert.match(page, /반영함/);
    assert.match(page, /바꾼 기록/);
    // 소재 끄기: 메타 값이 그 사이 바뀌었으면(이미 꺼짐) 멈춤
    liveStatus = "PAUSED";
    assert.match(msgOf(await post("/super/meta/1234567/apply", { id: "pause:23850002", preview: "1" })), /켜져 있지 않습니다/);
    liveStatus = "ACTIVE";
    // 되돌리기: 메타 값이 우리가 바꾼 그대로일 때만
    const row = await D.first(env.DB, "SELECT id FROM meta_actions WHERE account_id='1234567'");
    liveBudget = "15000";
    assert.match(msgOf(await post(`/super/meta/1234567/undo/${row.id}`, {})), /다른 손으로/);
    liveBudget = "12000";
    assert.match(msgOf(await post(`/super/meta/1234567/undo/${row.id}`, {})), /되돌림/);
    assert.equal(calls.filter((c) => c.method === "POST").pop().body.get("daily_budget"), "10000");
    assert.match(msgOf(await post(`/super/meta/1234567/undo/${row.id}`, {})), /이미 되돌렸/);
    // 리포트의 '전' 값과 메타의 지금 값이 다르면 멈춤
    await put("1234567", REPORT());
    liveBudget = "9000";
    assert.match(msgOf(await post("/super/meta/1234567/apply", { id: "budget:23850001", preview: "1" })), /그 사이 메타의 하루 예산이 바뀌었습니다/);
    // 가상 리포트는 반영하지 않음
    await put("1234567", { ...REPORT(), account: { name: "가상", demo: true } });
    assert.match(msgOf(await post("/super/meta/1234567/apply", { id: "budget:23850001", preview: "1" })), /가상/);
    // 토큰 만료 안내
    globalThis.fetch = async () => new Response(JSON.stringify({ error: { code: 190, message: "expired" } }), { status: 400 });
    await put("1234567", REPORT());
    assert.match(msgOf(await post("/super/meta/1234567/apply", { id: "budget:23850001", preview: "1" })), /만료/);
  } finally { globalThis.fetch = real; delete env.META_ACCESS_TOKEN; delete env.META_APP_SECRET; }
  assert.match(msgOf(await post("/super/meta/account/1234567/delete", {})), /뺐습니다/);
  assert.equal(await M.getReport(env.DB, "1234567"), null);
});

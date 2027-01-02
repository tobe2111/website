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
  assert.match(empty, /class="is-next"><span class="ads-prep-n"[^>]*>1<\/span>\s*<div><b>메타 토큰 넣기/, "토큰이 없으면 첫 할 일");
  assert.match(msgOf(await post("/super/meta/account", { account_id: "abc" })), /err=1/);
  assert.doesNotMatch(msgOf(await post("/super/meta/account", { account_id: "act_1234567", name: "가게", margin: "40", managed: "1", vat: "1" })), /err=1/);
  const api = await (await f("/ads/api/meta/accounts", { headers: { authorization: `Bearer ${token}` } })).json();
  assert.deepEqual(api.accounts, [{ accountId: "1234567", name: "가게", managed: true, month: "", monthNext: [], ideasAt: "", startAt: "", reportAt: "", settings: { margin: 40, marginConfirmed: true, organic: 0, minClicks: 30, vat: true, leadValue: 0, basis: "click" } }]);
  assert.equal((await f("/ads/api/meta/accounts")).status, 401);
  assert.equal((await put("9999999", REPORT())).status, 404);
  assert.equal((await put("1234567", { ...REPORT(), channel: "google" })).status, 400);
  const big = REPORT(); big.plan[0].after = { daily_budget: 20000 };
  assert.equal((await put("1234567", big)).status, 400, "20% 넘게 올리는 줄은 받지 않음");
  const ok = await (await put("1234567", REPORT())).json();
  assert.deepEqual(ok, { ok: true, plan: 2, alertMailed: false });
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
  // 여러 줄 한 번에: 고른 것 미리보기 → 확인 화면 → 모두 적용
  {
    const page = await (await f("/super/meta", { headers: { cookie: jar } })).text();
    assert.match(page, /고른 것 한 번에 미리보기/);
    assert.match(page, /남은 2건 전부 미리보기/);
    assert.match(page, /name="ids" value="pause:23850002" form="mb-1234567"/);
    assert.match(msgOf(await post("/super/meta/1234567/apply", { bulk: "1", preview: "1" })), /먼저 골라/);
    env.META_ACCESS_TOKEN = "EAAB" + "x".repeat(60);
    const real = globalThis.fetch; const writes = [];
    globalThis.fetch = async (u, init = {}) => {
      const url = new URL(String(u));
      if (init.method === "GET") return new Response(JSON.stringify({ id: url.pathname.split("/").pop(), status: "ACTIVE", effective_status: "ACTIVE", daily_budget: "10000" }), { status: 200 });
      writes.push([url.pathname, new URLSearchParams(init.body)]);
      return new Response(JSON.stringify({ success: true }), { status: 200 });
    };
    try {
      await put("1234567", REPORT());
      const pv = await post("/super/meta/1234567/apply", { bulk: "1", preview: "1", all: "1" });
      assert.equal(pv.status, 200);
      const h = await pv.text();
      assert.match(h, /2건 모두 적용/);
      assert.match(h, /name="e:budget:23850001" value="12000"/);
      assert.match(h, /name="e:pause:23850002" value="PAUSED"/);
      assert.equal(writes.length, 0, "미리보기는 바꾸지 않음");
      const body = new URLSearchParams({ bulk: "1" });
      body.append("ids", "budget:23850001"); body.append("e:budget:23850001", "12000");
      body.append("ids", "pause:23850002"); body.append("e:pause:23850002", "WRONG");
      const pg = await (await f("/super/meta", { headers: { cookie: jar } })).text();
      body.append("_csrf", csrfIn(pg));
      const ap = await f("/super/meta/1234567/apply", { method: "POST", headers: { cookie: jar, origin: BASE, "content-type": "application/x-www-form-urlencoded" }, body });
      assert.match(msgOf(ap), /1건 반영했습니다\. 1건은 멈춤: 미리보기와 값이 달라졌습니다/);
      assert.equal(writes.length, 1);
    } finally { globalThis.fetch = real; delete env.META_ACCESS_TOKEN; }
  }
  assert.match(msgOf(await post("/super/meta/account/1234567/delete", {})), /뺐습니다/);
  assert.equal(await M.getReport(env.DB, "1234567"), null);
});

test("적용 효과: 자동 실행이 반영 기록을 읽고, 잰 결과를 올리면 화면에 판정 + 나빠진 것은 되돌리기", async () => {
  assert.doesNotMatch(msgOf(await post("/super/meta/account", { account_id: "act_7654321", name: "효과가게", margin: "40", managed: "1" })), /err=1/);
  const now = new Date(Date.now() - 10 * 86400000).toISOString();
  const ins = (obj, kind, b, a, undone = "") => D.run(env.DB, `INSERT INTO meta_actions (account_id, proposal_id, obj_id, level, kind, name, before_v, after_v, by_name, done_at, undone_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    "7654321", `${kind}:${obj}`, obj, "adset", kind, `세트${obj}`, b, a, "운영자", now, undone);
  await ins("23850011", "budget", "10000", "12000");
  await ins("23850012", "pause", "ACTIVE", "PAUSED");
  await ins("23850013", "budget", "10000", "11000", new Date().toISOString());
  assert.equal((await f("/ads/api/meta/actions/7654321")).status, 401);
  const api = await (await f("/ads/api/meta/actions/7654321", { headers: { authorization: `Bearer ${token}` } })).json();
  assert.equal(api.actions.length, 2, "되돌린 것은 빼고 줌");
  const b = api.actions.find((x) => x.kind === "budget");
  assert.equal(b.objId, "23850011");
  assert.equal(b.before, 10000);
  assert.equal(b.after, 12000);
  assert.equal(api.actions.find((x) => x.kind === "pause").after, "PAUSED");

  assert.equal((await put("7654321", { ...REPORT(), effects: "x" })).status, 400);
  const rep = { ...REPORT(), plan: [], effects: [
    { actionId: b.id, kind: "budget", level: "adset", name: "세트23850011", from: 10000, to: 12000, doneAt: now, days: 9,
      before: { cost: 90000, sales: 400000, clk: 300 }, after: { cost: 108000, sales: 380000, clk: 320 }, gain: -26000, verdict: "나빠짐" },
    { actionId: api.actions.find((x) => x.kind === "pause").id, kind: "pause", level: "adset", name: "세트23850012", from: "ACTIVE", to: "PAUSED", doneAt: now, days: 9,
      before: { cost: 50000, sales: 0, clk: 100 }, after: { cost: 0, sales: 0, clk: 0 }, gain: 50000, verdict: "좋아짐" },
  ], effectsSummary: { measured: 2, better: 1, worse: 1, profitGain: 24000 } };
  assert.equal((await put("7654321", rep)).status, 200);
  const page = await (await f("/super/meta", { headers: { cookie: jar } })).text();
  assert.match(page, /적용 효과/);
  assert.match(page, /변경 2건 중 좋아짐 1건 · 나빠짐 1건 · 실제 이익 \+24,000원/);
  assert.match(page, /세트23850011/);
  assert.match(page, /-26,000원/);
  assert.match(page, new RegExp(`/super/meta/7654321/undo/${b.id}"[^>]*data-confirm="나빠진`), "나빠진 변경 옆에 되돌리기");
  assert.ok(!/—/.test(page.replace(/<script[\s\S]*?<\/script>/g, "")));
  assert.match(msgOf(await post("/super/meta/account/7654321/delete", {})), /뺐습니다/);
});

test("메타 접근 권한이 풀린 계정: 끊긴 날 한 번 알리고 할 일에 남기며, 모르겠으면 끊겼다고 하지 않는다", async () => {
  const { makeEnv: mk } = await import("./shim.js"), { ensureSchema: es } = await import("../src/schema.js"), { linkTodo } = await import("../src/adsFound.js"), P = await import("../src/metaPages.js");
  const e = { ...mk(), META_ACCESS_TOKEN: "EAAB" + "x".repeat(60) }, db = e.DB; await es(db);
  for (const [id, name] of [["7000001", "끊긴<b>"], ["7000002", "멀쩡"]]) await M.saveAccount(db, M.normalizeAccount((k) => ({ account_id: id, name, margin: "30", managed: "1" })[k]).value);
  await db.prepare("UPDATE meta_accounts SET created_at='2026-01-01 00:00:00'").run();
  const J = (d, s = 200) => new Response(JSON.stringify(d), { status: s });
  let mode = "cut";
  const fetchImpl = async (u) => { u = String(u);
    if (u.includes("/me/permissions")) return J({ data: [{ permission: mode === "noperm" ? "email" : "ads_read", status: "granted" }] });
    if (u.includes("act_7000001") && mode !== "ok") return mode === "limit" ? J({ error: { code: 17, message: "limit" } }, 400) : J({ error: { code: 100, error_subcode: 33, message: "x" } }, 400);
    return J({ id: "1", data: [] }); };
  const send = async () => ({ sent: true }), day = (n) => Date.parse(`2026-12-${n}T01:00:00Z`), run = async (n) => (await M.watchMeta(e, day(n), send, { fetchImpl })).problems.join("|");
  mode = "noperm"; assert.doesNotMatch(await run(10), /권한이 풀린/, "토큰에 권한이 없으면 고객 탓으로 돌리지 않음");
  mode = "limit"; assert.match(await run(11), /안 올라온 계정 2곳/); assert.deepEqual(await M.metaCuts(db), {});
  mode = "cut"; const p = await run(12); assert.match(p, /권한이 풀린 곳 1곳: 끊긴/); assert.match(p, /안 올라온 계정 1곳: 멀쩡/);
  const p2 = await run(13); assert.doesNotMatch(p2, /끊긴/, "이튿날 또 알리지 않음");
  mode = "limit"; await run(14); assert.equal(Object.keys(await M.metaCuts(db)).length, 1, "모르는 날은 그대로 둠");
  const todo = (await linkTodo(db, day(15))).join(""); assert.match(todo, /풀린 광고주 1곳.*끊긴&lt;b&gt;<\/a> \(3일째\)/);
  const page = await (await P.superMeta({ db, env: e, user: { name: "운영" }, csrf: "c", query: new URLSearchParams() })).text(); assert.equal(page.split("메타 접근 권한이 풀려").length, 2);
  mode = "ok"; await M.checkConnection(e, db, { fetchImpl }, day(15)); assert.deepEqual(await linkTodo(db, day(15)), []);
  assert.match(P.cutAsk("꽃집"), /pf\.kakao\.com\/_AITdn\/chat/); assert.doesNotMatch(P.cutAsk("꽃집"), /\u2014/);
});

test("메타 아침 분석 지킴이: 09:30 전엔 쉼 · 하루 한 번 · 토큰 끊김과 리포트 안 온 계정 · 화면 맨 위", async () => {
  const { getSetting, setSetting } = await import("../src/db.js");
  assert.doesNotMatch(msgOf(await post("/super/meta/account", { account_id: "act_7654321", name: "지킴가게", margin: "30", managed: "1" })), /err=1/);
  await env.DB.prepare("UPDATE meta_accounts SET created_at='2026-01-01 00:00:00'").run();
  await setSetting(env.DB, M.META_WATCH_KEY, "");
  const day = "2026-12-15";
  assert.equal((await M.watchMeta(env, Date.parse(`${day}T00:10:00Z`))).skipped, "early");
  const mails = []; const send = async (m) => { mails.push(m); return { sent: true }; };
  // 토큰 없음 + 리포트 없음
  const r = await M.watchMeta(env, Date.parse(`${day}T01:00:00Z`), send);
  assert.equal(r.problems.length, 2);
  assert.match(r.problems[0], /토큰이 없어/);
  assert.match(r.problems[1], /안 올라온 계정 1곳: 지킴가게/);
  assert.match(mails[0].subject, /메타 광고/);
  assert.equal((await M.watchMeta(env, Date.parse(`${day}T03:00:00Z`), send)).skipped, "done");
  // 화면은 '최근 2일 안의 점검'만 보여 줌. 위 날짜는 고정이라, 그대로 두면 12-17 부터 이 확인이 늘 실패함(시간이 지나면 깨지는 테스트)
  const w = JSON.parse(await getSetting(env.DB, M.META_WATCH_KEY));
  await setSetting(env.DB, M.META_WATCH_KEY, JSON.stringify({ ...w, at: new Date().toISOString() }));
  const page = await (await f("/super/meta", { headers: { cookie: jar } })).text();
  assert.match(page, /확인이 필요합니다/);
  // 다음 날: 토큰이 만료됐으면 끊김으로, 리포트가 왔으면 그 줄은 없음
  const env2 = { ...env, META_ACCESS_TOKEN: "EAAB" + "x".repeat(60) };
  await M.saveReport(env.DB, "7654321", { ...REPORT(), generatedAt: "2026-12-16T00:00:00Z" });
  const expired = async () => new Response(JSON.stringify({ error: { code: 190, message: "expired" } }), { status: 400 });
  const r2 = await M.watchMeta(env2, Date.parse("2026-12-16T01:00:00Z"), send, { fetchImpl: expired });
  assert.equal(r2.problems.length, 1);
  assert.match(r2.problems[0], /끊겼습니다: 메타 토큰이 만료/);
  const okf = async () => new Response(JSON.stringify({ id: "1" }), { status: 200 });
  await M.saveReport(env.DB, "7654321", { ...REPORT(), generatedAt: "2026-12-17T00:00:00Z" });
  const n = mails.length;
  const r3 = await M.watchMeta(env2, Date.parse("2026-12-17T01:00:00Z"), send, { fetchImpl: okf });
  assert.equal(r3.problems.length, 0);
  assert.equal(mails.length, n, "문제 없으면 메일 없음");
  assert.ok(JSON.parse(await getSetting(env.DB, M.META_WATCH_KEY)).problems.length === 0);
});

test("광고주 주간 요약 메일: 이메일 넣은 계정만 · 월요일 10시 뒤 한 번 · 미리보기", async () => {
  const { setSetting } = await import("../src/db.js");
  assert.doesNotMatch(msgOf(await post("/super/meta/account", { account_id: "act_5550001", name: "주간가게", margin: "30", managed: "1", report_email: "Owner@Example.com" })), /err=1/);
  const a = await M.getAccount(env.DB, "5550001");
  assert.equal(a.report_email, "owner@example.com");
  // 이메일 칸이 없는 저장(예: 다른 화면)은 값을 지우지 않음, 잘못된 값은 비움
  assert.equal(M.normalizeAccount((k) => ({ account_id: "act_5550001" })[k], a).value.reportEmail, "owner@example.com");
  assert.equal(M.normalizeAccount((k) => ({ account_id: "act_5550001", report_email: "nope" })[k], a).value.reportEmail, "");
  const mon = Date.parse("2026-12-14T01:30:00Z");                     // 월 10:30 KST
  await M.saveReport(env.DB, "5550001", { ...REPORT(), generatedAt: "2026-12-14T00:00:00Z", effects: [{ verdict: "좋아짐" }], effectsSummary: { measured: 1, better: 1, profitGain: 54000 } });
  await env.DB.prepare("INSERT INTO meta_actions (account_id, proposal_id, obj_id, level, kind, name, before_v, after_v, by_name, done_at) VALUES ('5550001','x','1','adset','budget','관심사_2030','10000','12000','운영','2026-12-12T00:00:00Z')").run();
  const mails = []; const send = async (m) => { mails.push(m); return { sent: true }; };
  assert.equal((await M.sendWeeklyDigests(env, Date.parse("2026-12-14T00:30:00Z"), send)).skipped, "not-monday-morning");
  assert.equal((await M.sendWeeklyDigests(env, Date.parse("2026-12-15T01:30:00Z"), send)).skipped, "not-monday-morning");
  await setSetting(env.DB, "meta_weekly:5550001", "");
  assert.equal((await M.sendWeeklyDigests(env, mon, send)).sent, 1);
  assert.equal(mails[0].to, "owner@example.com");
  assert.match(mails[0].subject, /주간가게\] 메타 광고 주간 요약/);
  assert.match(mails[0].html, /하루 예산 · 관심사_2030/);
  assert.match(mails[0].html, /10,000원 → 12,000원/);
  assert.match(mails[0].html, /1건이 좋아졌습니다/);
  assert.match(mails[0].html, /54,000원/);
  assert.doesNotMatch(mails[0].html, /마진/);
  assert.ok(!/—/.test(mails[0].html));
  assert.equal((await M.sendWeeklyDigests(env, mon + 3600000, send)).sent, 0, "같은 주는 한 번만");
  // 메일 설정이 없어도 실행 키가 있으면 보낼 편지함으로 (주간 요약 · 급한 신호), 같은 것을 두 번 넣지 않음
  const envQ = { DB: env.DB, GITHUB_ACTIONS_TOKEN: "ghp_x" }, box = async () => (await env.DB.prepare("SELECT customer_id, kind, to_addr FROM ads_outbox").all()).results;
  await setSetting(env.DB, "meta_weekly:5550001", "");
  assert.equal((await M.sendWeeklyDigests({ DB: env.DB }, mon)).skipped, "no-email");
  assert.equal((await M.sendWeeklyDigests(envQ, mon)).sent, 1); assert.equal((await M.sendWeeklyDigests(envQ, mon)).sent, 0);
  const al = { ...REPORT(), alerts: [{ type: "t", level: "높음", date: "2026-12-14", title: "광고 멈춤", detail: "x" }] };
  assert.equal(await M.sendAlertMail({ DB: env.DB }, env.DB, a, al), false);
  assert.equal(await M.sendAlertMail(envQ, env.DB, a, al), true); assert.equal(await M.sendAlertMail(envQ, env.DB, a, al), false);
  assert.deepEqual((await box()).map((b) => [b.customer_id, b.kind, b.to_addr]), [["메타 5550001", "weekly", "owner@example.com"], ["메타 5550001", "alert", "owner@example.com"]]);
  await env.DB.prepare("DELETE FROM ads_outbox").run();
  const pv = await f("/super/meta/5550001/weekly", { headers: { cookie: jar } });
  assert.equal(pv.status, 200);
  assert.match(await pv.text(), /받는 곳: owner@example.com/);
  assert.notEqual((await f("/super/meta/5550001/weekly")).status, 200);
});

test("이상 신호 메일: 주간 요약 받는 광고주에게 '높음' 신호만 · 같은 신호는 한 번", async () => {
  const a = await M.getAccount(env.DB, "5550001");
  const mails = []; const send = async (m) => { mails.push(m); return { sent: true }; };
  const rep = { ...REPORT(), alerts: [{ type: "spike", level: "높음", date: "2026-12-14", title: "어제 광고비가 평소의 3배", detail: "어제 90,000원 · 평소 30,000원" },
    { type: "x", level: "주의", date: "2026-12-14", title: "참고", detail: "" }] };
  assert.equal(await M.sendAlertMail(env, env.DB, a, rep, send), true);
  assert.equal(mails[0].to, "owner@example.com");
  assert.match(mails[0].subject, /메타 광고 확인 필요: 어제 광고비가 평소의 3배/);
  assert.doesNotMatch(mails[0].html, /참고/);
  assert.equal(await M.sendAlertMail(env, env.DB, a, rep, send), false, "같은 신호는 다시 안 보냄");
  assert.equal(await M.sendAlertMail(env, env.DB, a, { ...REPORT(), alerts: [{ type: "x", level: "주의" }] }, send), false);
  assert.equal(await M.sendAlertMail(env, env.DB, { ...a, report_email: "" }, { ...rep, alerts: [{ ...rep.alerts[0], date: "2026-12-15" }] }, send), false);
  assert.equal(await M.sendAlertMail(env, env.DB, a, { ...rep, account: { demo: true }, alerts: [{ ...rep.alerts[0], date: "2026-12-16" }] }, send), false);
  assert.equal(mails.length, 1);
});

test("토큰으로 볼 수 있는 계정 불러오기: 읽기만 · 이미 등록 표시 · 골라서 추가", async () => {
  assert.match(msgOf(await f("/super/meta/discover", { headers: { cookie: jar } })), /토큰이 없습니다/);
  env.META_ACCESS_TOKEN = "EAAB" + "x".repeat(60);
  const real = globalThis.fetch; const seen = [];
  globalThis.fetch = async (u, init = {}) => {
    seen.push([init.method, new URL(String(u)).pathname]);
    return new Response(JSON.stringify({ data: [
      { id: "act_5550001", account_id: "5550001", name: "주간가게", account_status: 1, currency: "KRW" },
      { id: "act_8880001", account_id: "8880001", name: "새가게<b>", account_status: 3, currency: "KRW" }], paging: {} }), { status: 200 });
  };
  try {
    const r = await f("/super/meta/discover", { headers: { cookie: jar } });
    assert.equal(r.status, 200);
    const h = await r.text();
    assert.match(h, /토큰으로 볼 수 있는 광고 계정/);
    assert.match(h, /이미 등록/);
    assert.match(h, /결제 문제/);
    assert.match(h, /name="account_id" value="8880001"/);
    assert.match(h, /새가게&lt;b&gt;/);
    assert.doesNotMatch(h, /name="account_id" value="5550001"/);
    assert.deepEqual(seen.map((x) => x[0]), ["GET"], "읽기만");
    assert.match(seen[0][1], /\/me\/adaccounts$/);
    globalThis.fetch = async () => new Response(JSON.stringify({ error: { code: 190, message: "expired" } }), { status: 400 });
    assert.match(msgOf(await f("/super/meta/discover", { headers: { cookie: jar } })), /만료/);
  } finally { globalThis.fetch = real; delete env.META_ACCESS_TOKEN; }
  assert.notEqual((await f("/super/meta/discover")).status, 200);
});

test("메타 연결 확인: 토큰 · 권한 · 계정 접근을 읽기만 해서 한 줄씩", async () => {
  const none = await (await f("/super/meta/check", { headers: { cookie: jar } })).text();
  assert.match(none, /메타 토큰이 없습니다/);
  env.META_ACCESS_TOKEN = "EAAB" + "x".repeat(60);
  const real = globalThis.fetch; const seen = [];
  let perms = [{ permission: "ads_management", status: "granted" }];
  globalThis.fetch = async (u, init = {}) => {
    const path = new URL(String(u)).pathname; seen.push([init.method, path]);
    if (path.endsWith("/me")) return new Response(JSON.stringify({ id: "1", name: "시스템 사용자" }), { status: 200 });
    if (path.endsWith("/me/permissions")) return new Response(JSON.stringify({ data: perms }), { status: 200 });
    if (path.endsWith("/act_5550001")) return new Response(JSON.stringify({ name: "주간가게", account_status: 3 }), { status: 200 });
    return new Response(JSON.stringify({ error: { code: 100, message: "no" } }), { status: 400 });
  };
  try {
    const h = await (await f("/super/meta/check", { headers: { cookie: jar } })).text();
    assert.match(h, /토큰 정상 \(시스템 사용자\)/);
    assert.match(h, /광고 관리 권한\(ads_management\) 있음/);
    assert.match(h, /앱 시크릿/);
    assert.match(h, /결제 문제/);
    assert.match(h, /확인 필요/);
    assert.ok(seen.every((x) => x[0] === "GET" || x[1].endsWith("/debug_token")), "읽기만 (만료일 묻기는 토큰이 주소에 남지 않게 본문으로)");
    perms = [{ permission: "ads_read", status: "granted" }, { permission: "ads_management", status: "declined" }];
    const h2 = await (await f("/super/meta/check", { headers: { cookie: jar } })).text();
    assert.match(h2, /광고 읽기 권한만/);
    globalThis.fetch = async () => new Response(JSON.stringify({ error: { code: 190, message: "expired" } }), { status: 400 });
    assert.match(await (await f("/super/meta/check", { headers: { cookie: jar } })).text(), /만료/);
    assert.match(await (await f("/super/meta", { headers: { cookie: jar } })).text(), /href="\/super\/meta\/check"/);
  } finally { globalThis.fetch = real; delete env.META_ACCESS_TOKEN; }
  assert.notEqual((await f("/super/meta/check")).status, 200);
});

test("운영사 첫 화면 할 일에 광고 승인 대기가 함께 뜬다", async () => {
  await M.saveReport(env.DB, "5550001", { ...REPORT(), generatedAt: new Date().toISOString() });
  const h = await (await f("/super", { headers: { cookie: jar } })).text();
  // 가장 급한 일이면 큰 칸('승인을 기다리는 제안이 N건'), 아니면 '다음 할 일' 줄에 뜬다
  const pend = (html) => (/<b>(\d+)<\/b><span>광고 승인 대기 제안<\/span>/.exec(html) || /승인을 기다리는 제안이 (\d+)건/.exec(html) || [])[1];
  assert.ok(Number(pend(h)) > 0, "첫 화면에 승인 대기가 보여야");
  // 10분 동안은 센 값을 다시 쓰고, '모든 매체 한눈에' 를 열면 새로 센다
  const { setSetting } = await import("../src/db.js");
  await setSetting(env.DB, "ads_todo_cache", JSON.stringify({ at: Date.now(), counts: [0, 0, 77, 0] }));
  assert.equal(pend(await (await f("/super", { headers: { cookie: jar } })).text()), "77");
  await f("/super/channels", { headers: { cookie: jar } });
  assert.notEqual(pend(await (await f("/super", { headers: { cookie: jar } })).text()), "77");
  await setSetting(env.DB, "ads_todo_cache", JSON.stringify({ at: Date.now() - 11 * 60000, counts: [0, 0, 77, 0] }));
  assert.notEqual(pend(await (await f("/super", { headers: { cookie: jar } })).text()), "77", "10분 지나면 새로 셈");
});

test("찾은 광고 계정: 자동 실행이 알려 준 목록에서 골라 추가 · 마진 빈칸은 '모름'이라 이익을 말하지 않음", async () => {
  const send = (body, t = token) => f("/ads/api/meta/found", { method: "PUT", headers: { authorization: `Bearer ${t}`, "content-type": "application/json" }, body: JSON.stringify(body) });
  assert.equal((await send({ accounts: [] }, "x")).status, 401);
  assert.equal((await send({})).status, 400);
  const list = [{ id: "act_6660001", name: "찾은가게<b>", status: 1, currency: "KRW" }, { id: "6660002", name: "닫힌가게", status: 101 }, { id: "abc", name: "이상", status: 1 }];
  assert.equal((await (await send({ accounts: list })).json()).saved, 2);
  const page = async () => (await f("/super/meta", { headers: { cookie: jar } })).text();
  const h = await page();
  assert.match(h, /아직 추가하지 않은 광고 계정/);
  assert.match(h, /찾은가게&lt;b&gt;/);
  assert.doesNotMatch(h, /닫힌가게/);
  assert.match(msgOf(await post("/super/meta/found", { id: "6660009" })), /err=1/, "목록에 없는 번호는 받지 않음");
  assert.match(msgOf(await post("/super/meta/found", { id: "6660001", margin_6660001: "" })), /1곳을 추가/);
  const a = await M.getAccount(env.DB, "6660001");
  assert.deepEqual([a.margin, a.margin_confirmed, a.vat, a.managed, a.min_clicks], [30, 0, 1, 1, 30]);
  assert.equal(M.settingsOut(a).marginConfirmed, false);
  assert.doesNotMatch(await page(), /id="meta-found"/);
  assert.equal((await put("6660001", { ...REPORT(), marginHeld: 3 })).status, 200);
  const block = (await page()).split('id="m-6660001"')[1].split("</section>")[0];
  assert.match(block, /마진 확인 전/);
  assert.match(block, /미뤄 둔 판단이 3건/);
  assert.doesNotMatch(block, /100,000원|80,000원/, "이익 금액을 말하지 않음");
  assert.doesNotMatch((await M.weeklyMail(env.DB, a, REPORT())).html, /광고로 남은 돈/);
  await post("/super/meta/account", { account_id: "6660001", name: "찾은가게", margin: "45", vat: "1", managed: "1" });
  assert.equal((await M.getAccount(env.DB, "6660001")).margin_confirmed, 1);
  await M.deleteAccount(env.DB, "6660001");
});

test("자동 운영: 기본 꺼짐 · 켜면 손해부터 줄이고, 줄인 금액 안에서만 올리고, 안전 기준에 걸리면 남김", async () => {
  const db = env.DB, ID = "8880001", keys = { META_ACCESS_TOKEN: "EAAB" + "x".repeat(60), IGNORE_HOLIDAY_TODAY: "1" };
  const { AUTOPILOT_PAUSE_KEY } = A;
  const form = { account_id: ID, name: "자동가게", margin: "40", managed: "1", vat: "1" };
  await post("/super/meta/account", form);
  const acct = () => M.getAccount(db, ID);
  const bud = (id, name, b, c) => ({ kind: "budget", level: "adset", id, name, why: "", before: { daily_budget: b }, after: { daily_budget: c }, skip: null });
  const off = (id, name, level = "adset") => ({ kind: "pause", level, id, name, why: "", before: { status: "ACTIVE" }, after: { status: "PAUSED" }, skip: null });
  let n = 0;
  const rep = (plan, more = {}) => ({ ...REPORT(), generatedAt: new Date(Date.now() - ++n * 1000).toISOString(), plan, ...more });
  let writes = [], budgets = {}, active = ["70001", "70002", "70009"];
  let fetchImpl = async (u, init = {}) => {
    const url = new URL(String(u)), last = url.pathname.split("/").pop();
    if (init.method === "GET") {
      if (last === "adsets" || last === "ads") return new Response(JSON.stringify({ data: active.map((id) => ({ id })) }));
      if (url.searchParams.get("fields") === "adset_id") return new Response(JSON.stringify({ adset_id: "70001" }));
      return new Response(JSON.stringify({ id: last, status: "ACTIVE", effective_status: "ACTIVE", daily_budget: String(budgets[last] || 0) }));
    }
    writes.push([last, Object.fromEntries(new URLSearchParams(init.body))]);
    return new Response(JSON.stringify({ success: true }));
  };
  const go = async (r, today) => { writes = []; return M.autoApply(today ? { ...keys, IGNORE_HOLIDAY_TODAY: "" } : keys, db, await acct(), r, { fetchImpl, today }); };
  const reset = async () => { await db.prepare("DELETE FROM meta_actions WHERE account_id=?").bind(ID).run(); await db.prepare("DELETE FROM settings WHERE key=?").bind(M.poolKey(ID)).run(); };
  budgets = { 70001: 10000, 70002: 20000, 70003: 30000 };
  const plan = [bud("70002", "잘됨", 20000, 24000), bud("70003", "잘됨2", 30000, 36000), off("70001", "손해")];
  // 기본 꺼짐
  assert.equal(await go(rep(plan)), null);
  assert.equal(writes.length, 0);
  // 켠 첫 주: 줄이기만
  await post("/super/meta/account", { ...form, auto_level: "2" });
  assert.equal(Number((await acct()).auto_level), 2);
  let r = await go(rep(plan));
  assert.deepEqual(writes, [["70001", { status: "PAUSED" }]]);
  assert.match(r.held[0].why, /첫 주/);
  assert.equal((await D.first(db, "SELECT by_name FROM meta_actions WHERE account_id=?", ID)).by_name, M.AUTO_BY);
  // 저장을 다시 해도 켠 날은 그대로 (첫 주가 다시 시작되지 않음)
  await db.prepare("UPDATE meta_accounts SET auto_on_at='2026-01-01T00:00:00.000Z' WHERE account_id=?").bind(ID).run();
  await post("/super/meta/account", { ...form, auto_level: "2" });
  assert.equal((await acct()).auto_on_at, "2026-01-01T00:00:00.000Z");
  // 끈 광고세트의 하루 10,000원 안에서만 올림: 4,000 + 6,000 까지
  await reset();
  r = await go(rep([...plan, bud("70004", "잘됨3", 5000, 6000)]));
  assert.deepEqual(writes, [["70001", { status: "PAUSED" }], ["70002", { daily_budget: "24000" }], ["70003", { daily_budget: "36000" }]]);
  assert.match(r.held[0].why, /자동으로 줄인 금액보다/);
  // 설 앞뒤는 통째로 쉬고, 그 뒤 4주는 끄기만 쉼 (줄이기는 계속)
  await reset();
  r = await go(rep(plan), "2027-02-07"); assert.match(r.stop, /설날 앞뒤라/); assert.equal(writes.length, 0);
  r = await go(rep([off("70001", "손해"), bud("70003", "덜됨", 30000, 24000)]), "2027-02-20");
  assert.equal(r.stop, ""); assert.deepEqual(writes, [["70003", { daily_budget: "24000" }]]); assert.match(r.held[0].why, /설날 뒤 4주/);
  // 사람이 메타에서 직접 바꾼 광고는 7일 동안 건드리지 않음
  await reset();
  const plain = fetchImpl; fetchImpl = async (u, i) => (/activities/.test(String(u)) ? Response.json({ data: [{ event_type: "update_ad_set_target_spec", event_time: new Date(Date.now() - 2 * 86400000).toISOString().replace(/\.\d+Z/, "+0000"), extra_data: "{}", object_id: "70001", object_name: "손해" }] }) : plain(u, i));
  r = await go(rep(plan)); assert.deepEqual(writes, []); assert.match(r.held[0].why, /사람이 직접 바꾼 지 7일/); fetchImpl = plain;
  // 이번 달 예산을 넘길 속도면 늘리지 않음 (줄이기 · 끄기는 계속). 저장 화면에 없던 칸은 그대로 둠
  await reset();
  await post("/super/meta/account", { ...form, auto_level: "2", month_budget: "1,000,000" }); await post("/super/meta/account", { ...form, auto_level: "2" });
  const P = await import("../src/metaPace.js"); assert.equal(await P.getBudget(db, ID), 1000000);
  await P.savePace(db, ID, { month: new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 7), state: "fast" }, "KRW", Date.now());
  r = await go(rep(plan)); assert.deepEqual(writes, [["70001", { status: "PAUSED" }]]); assert.match(r.held[0].why, /이번 달 예산을 넘길/);
  await post("/super/meta/account", { ...form, auto_level: "2", month_budget: "" }); assert.equal(await P.getPace(db, ID), null);
  await reset();
  await go(rep(plan));
  // 같은 대상은 7일 안에 다시 안 건드림, 사람이 되돌린 것도 안 건드림
  r = await go(rep([bud("70003", "잘됨2", 30000, 24000)]));
  assert.match(r.held[0].why, /7일이 안 됨/);
  await db.prepare("UPDATE meta_actions SET undone_at=? WHERE obj_id='70003'").bind(new Date().toISOString()).run();
  r = await go(rep([bud("70003", "잘됨2", 30000, 24000)]));
  assert.match(r.held[0].why, /되돌린/);
  assert.equal(writes.length, 0);
  // 마지막 하나는 끄지 않음 · 끄기는 하루 2건 · 전체 하루 5건
  await reset();
  active = ["70001"];
  r = await go(rep([off("70001", "하나뿐")]));
  assert.match(r.held[0].why, /통째로 멈춤/);
  active = ["70001", "70002", "70009"];
  await go(rep(["1", "2", "3"].map((k) => off(`7100${k}`, k, "ad"))));
  assert.equal(writes.length, 2);
  await reset();
  budgets = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((k) => [`7200${k}`, 10000]));
  const downs = () => rep(Object.keys(budgets).map((id) => bud(id, id, 10000, 8000)));
  await go(downs());
  assert.equal(writes.length, 5);
  await go(downs());
  assert.equal(writes.length, 0, "같은 날 다시 분석해도 하루 5건을 넘지 않음");
  // 통째로 쉬는 경우
  await reset();
  for (const [more, why] of [[{ mode: "efficiency" }, /이익으로/], [{ tracking: { suspect: true } }, /추적/], [{ alerts: [{ level: "높음", title: "급증" }] }, /이상 신호/],
    [{ leads: { valueSource: "implied" } }, /상담 1건/]]) {
    r = await go(rep(plan, more));
    assert.match(r.stop, why); assert.equal(writes.length, 0);
  }
  await D.setSetting(db, AUTOPILOT_PAUSE_KEY, "1");
  assert.match((await go(rep(plan))).stop, /전체 멈춤/);
  await D.setSetting(db, AUTOPILOT_PAUSE_KEY, "0");
  await post("/super/meta/account", { ...form, margin: "", auto_level: "2" });
  assert.match((await go(rep(plan))).stop, /마진율/);
  // 아침 분석이 리포트를 올리면 바로 돌고, 화면에 결과가 보임
  await post("/super/meta/account", { ...form, auto_level: "1" });
  env.META_ACCESS_TOKEN = keys.META_ACCESS_TOKEN;
  const real = globalThis.fetch; globalThis.fetch = fetchImpl;
  try {
    budgets = { 70001: 10000, 70002: 20000 }; writes = [];
    const res = await (await put(ID, rep([off("70001", "손해"), bud("70002", "잘됨", 20000, 24000)]))).json();
    assert.deepEqual(res.auto, { done: 1, held: 1, stopped: false });
    assert.deepEqual(writes, [["70001", { status: "PAUSED" }]]);
  } finally { globalThis.fetch = real; delete env.META_ACCESS_TOKEN; }
  const page = await (await f("/super/meta", { headers: { cookie: jar } })).text();
  assert.match(page, /자동 운영 <span class="badge badge-ok">손해 줄이기만/);
  assert.match(page, /남겨 둔 것 1건/);
  assert.match((await M.weeklyMail(db, await acct(), REPORT())).html, /안전 기준 안에서 자동으로/);
  await post(`/super/meta/account/${ID}/delete`, {});
  assert.equal(await M.autoState(db, ID), null);
});

test("전문가 진단 · 월간 보고서: 올리기 → 콘솔 → 인쇄 화면, 마진율을 모르면 이익은 없음", async () => {
  const ID = "8880002", { db } = { db: env.DB };
  const form = { account_id: ID, name: "보고서가게", margin: "40", min_clicks: "30", vat: "1", managed: "1", basis: "click", organic: "0", lead_value: "0", memo: "" };
  await post("/super/meta/account", form);
  const todo = { type: "quality", title: "경쟁 광고보다 약한 소재: <b>소재A</b>", why: "등급이 낮습니다", how: "첫 장면을 바꿔 보세요" };
  const place = [{ name: "인스타그램 릴스", cost: 300000, share: 0.6, clk: 500, results: 20, cpr: 15000 }];
  assert.equal((await put(ID, { ...REPORT(), diagnosis: { kind: "sale", todo: [todo], place, people: [], placeNote: "인스타그램 릴스에서 60%가 나왔습니다." } })).status, 200);
  const month = { channel: "meta", month: "2026-11", mode: "profit", kind: "sale", period: { since: "2026-11-01", until: "2026-11-30", days: 30 }, settings: { marginConfirmed: true },
    totals: { cost: 300000, clk: 900, sales: 1200000, buyCost: 300000, conv: 24, realRoas: 4, profit: 180000, leads: 0 }, prevMonth: { month: "2026-10", days: 31, cost: 310000, clk: 930, sales: 1240000, realRoas: 4, profit: 100000 },
    daily: [{ date: "2026-11-01", cost: 10000, sales: 40000, profit: 6000 }], good: [{ name: "후기 영상", adgroup: "세트", cost: 200000, clk: 600, sales: 1000000, realRoas: 5 }], weak: [],
    place, people: [], summary: ["한 달 동안 잘 됐습니다."], next: [todo], generatedAt: new Date().toISOString() };
  const putM = (id, ym, v) => f(`/ads/api/meta/reports/${id}/monthly/${ym}`, { method: "PUT", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(v) });
  assert.equal((await putM(ID, "2026-13", month)).status, 400);
  assert.equal((await putM(ID, "2026-10", month)).status, 400, "달이 서로 다르면 받지 않음");
  assert.equal((await putM("9999999", "2026-11", month)).status, 404);
  assert.equal((await f(`/ads/api/meta/reports/${ID}/monthly/2026-11`, { method: "PUT", body: "{}" })).status, 401);
  assert.equal((await putM(ID, "2026-11", month)).status, 200);
  const have = async () => (await (await f("/ads/api/meta/accounts", { headers: { authorization: `Bearer ${token}` } })).json()).accounts.find((a) => a.accountId === ID).month;
  assert.equal(await have(), "2026-11");
  const con = await (await f("/super/meta", { headers: { cookie: jar } })).text();
  assert.match(con, /전문가 진단/); assert.match(con, /인스타그램 릴스에서 60%/); assert.match(con, new RegExp(`/super/meta/${ID}/month/2026-11`));
  assert.doesNotMatch(con, /<b>소재A<\/b>/, "소재 이름의 태그는 그대로 나가지 않음");
  await D.run(db, "INSERT INTO meta_actions (account_id, kind, level, name, before_v, after_v, done_at) VALUES (?,?,?,?,?,?,?)", ID, "budget", "adset", "11월세트", "10000", "12000", "2026-11-10T01:00:00.000Z");
  await D.run(db, "INSERT INTO meta_actions (account_id, kind, level, name, before_v, after_v, done_at) VALUES (?,?,?,?,?,?,?)", ID, "budget", "adset", "12월세트", "10000", "12000", "2026-11-30T16:00:00.000Z");
  const get = () => f(`/super/meta/${ID}/month/2026-11`, { headers: { cookie: jar } });
  let page = await (await get()).text();
  assert.match(page, /2026년 11월 메타 광고 결산/); assert.match(page, /남은 돈/); assert.match(page, /180,000원/); assert.match(page, /후기 영상/);
  assert.match(page, /11월세트/); assert.doesNotMatch(page, /12월세트/, "한국 시각으로 다음 달에 바꾼 것은 빠짐");
  assert.doesNotMatch(page, /마진율?\s*40|40%/);
  assert.match(page, /지난달과 같음/, "하루 평균 광고비가 같으면 일수가 달라도 같음");
  assert.notEqual((await f(`/super/meta/${ID}/month/2026-11`)).status, 200, "로그인 없이는 못 봄");
  await D.run(db, "UPDATE meta_monthly SET updated_at='2026-12-01 00:00:00' WHERE account_id=?", ID);
  await post("/super/meta/account", { ...form, margin: "" });
  assert.equal(await have(), "", "설정을 고치면 다음 아침 다시 만들게");
  page = await (await get()).text();
  assert.doesNotMatch(page, /남은 돈|180,000원/, "마진율을 모르면 이익을 말하지 않음");
  assert.match(msgOf(await f(`/super/meta/${ID}/month/2026-09`, { headers: { cookie: jar } })), /아직 없습니다/);
  await post(`/super/meta/account/${ID}/delete`, {});
  assert.equal(await M.getMonth(db, ID, "2026-11"), null);
});

test("광고 쉬는 계정: 고장 알림 · 다시 깨우기에서 빠지고, 화면에 쉬는 중으로 보임", async () => {
  const { getSetting, setSetting } = await import("../src/db.js"), { kickAds, mediaRunState, mediaRunKey } = await import("../src/adsKick.js");
  const db = env.DB, ID = "8880003", auth = { authorization: `Bearer ${token}`, "content-type": "application/json" };
  const idle = (id, h = auth) => f(`/ads/api/meta/reports/${id}/idle`, { method: "PUT", headers: h, body: "{}" });
  await D.run(db, "UPDATE meta_accounts SET managed=0");
  await D.run(db, "DELETE FROM meta_reports");                                    // 앞 시험이 방금 올린 리포트
  await post("/super/meta/account", { account_id: ID, name: "쉬는가게", margin: "", vat: "1", managed: "1" });
  await D.run(db, "UPDATE meta_accounts SET created_at='2026-01-01 00:00:00' WHERE account_id=?", ID);
  assert.equal((await idle(ID, {})).status, 401);
  assert.equal((await idle("9999999")).status, 404);
  const env2 = { ...env, META_ACCESS_TOKEN: "EAAB" + "x".repeat(60) };
  const fx = (exp) => async (u, init) => { const p = new URL(String(u)); assert.doesNotMatch(p.search, /EAAB/, "토큰은 주소에 넣지 않음");
    return new Response(JSON.stringify(p.pathname.endsWith("/debug_token") ? { data: { expires_at: exp } } : { id: "1" }), { status: 200 }); };
  const mails = [], send = async (m) => { mails.push(m); return { sent: true }; };
  const now = Date.parse("2026-12-20T01:00:00Z");
  const watch = async (exp, at = now) => { await setSetting(db, M.META_WATCH_KEY, ""); return (await M.watchMeta(env2, at, send, { fetchImpl: fx(exp) })).problems; };
  assert.match((await watch(0))[0], /안 올라온 계정 1곳: 쉬는가게/);
  await M.saveIdle(db, ID, now - 2 * 3600e3);
  assert.deepEqual(await watch(0), [], "쉬는 계정은 고장이 아님");
  assert.equal((await watch(0, now + 48 * 3600e3)).length, 1, "하루 넘게 소식이 없으면 다시 알림");
  // 만료 예고: 7일 안이면 알리고, 넉넉하면 조용히
  assert.match((await watch(now / 1000 + 3 * 86400 + 60))[0], /3일 뒤\(12-23 10:01\) 끝납니다/);
  assert.deepEqual(await watch(now / 1000 + 50 * 86400), []);
  assert.match(M.expiryWarning({ at: now + 90 * 60e3 }, now), /1시간 뒤/);
  // 방금 확인됨 → 화면 · 자동 실행 목록 · 다시 깨우기
  await setSetting(db, mediaRunKey("meta"), JSON.stringify({ at: new Date(Date.now() - 60e3).toISOString() }));
  assert.equal((await idle(ID)).status, 200);
  assert.equal((await mediaRunState(db, "meta")).state, "idle");
  const page = await (await f("/super/meta", { headers: { cookie: jar } })).text();
  const block = page.split(`id="m-${ID}"`)[1].split("</section>")[0];
  assert.match(block, /광고 쉬는 중/); assert.match(block, /고장이 아니며/); assert.doesNotMatch(block, /아직 리포트가 없습니다/);
  const acc = (await (await f("/ads/api/meta/accounts", { headers: auth })).json()).accounts.find((a) => a.accountId === ID);
  assert.match(acc.reportAt, /^20\d\d-/, "예비 실행이 오늘 또 보지 않게");
  const kicked = async (at) => { const hit = []; await setSetting(db, "ads_kick_state", "");
    await kickAds({ ...env, GITHUB_ACTIONS_TOKEN: "t".repeat(40) }, at, async (u) => { hit.push(String(u)); return new Response(null, { status: 204 }); }); return hit.some((u) => u.includes("meta-ads.yml")); };
  await M.saveIdle(db, ID, Date.parse("2026-12-20T22:55:00Z"));                      // 12-21 07:55 KST
  assert.equal(await kicked(Date.parse("2026-12-20T23:30:00Z")), false, "오늘 봤으면 다시 깨우지 않음");
  assert.equal(await kicked(Date.parse("2026-12-21T23:30:00Z")), true, "다음 날은 다시 봄");
  // 광고를 다시 시작해 리포트가 오면 쉬는 표시는 사라짐
  assert.equal((await put(ID, REPORT())).status, 200);
  assert.equal(await getSetting(db, M.idleKey(ID)) || "", "");
  // 찾은 계정: 광고 중인 곳을 먼저, 표시와 함께
  await M.saveFound(db, [{ id: "6670001", name: "조용한가게", status: 1, active: false }, { id: "6670002", name: "바쁜가게", status: 1, active: true }, { id: "6670003", name: "모르는가게", status: 1 }]);
  const h = (await (await f("/super/meta", { headers: { cookie: jar } })).text()).split('id="meta-found"')[1].split("</section>")[0];
  assert.ok(h.indexOf("바쁜가게") < h.indexOf("조용한가게"));
  assert.match(h, /바쁜가게<\/b> <span class="badge badge-ok">광고 중/); assert.match(h, /조용한가게<\/b> <span class="badge badge-muted">최근 28일 광고 없음/);
  await M.saveFound(db, []);
});

test("성과 올리기: 새 소재 문구는 일주일 이어 보이고, 쉬는 계정에는 다시 시작 계획", async () => {
  const db = env.DB, ID = "8880004", auth = { authorization: `Bearer ${token}`, "content-type": "application/json" };
  await post("/super/meta/account", { account_id: ID, name: "다시가게", margin: "", vat: "1", managed: "1" });
  const page = async () => (await (await f("/super/meta", { headers: { cookie: jar } })).text()).split(`id="m-${ID}"`)[1].split("</section>")[0];
  const acc = async () => (await (await f("/ads/api/meta/accounts", { headers: auth })).json()).accounts.find((a) => a.accountId === ID);
  const ideas = { at: "2026-12-28T00:00:00Z", why: "예비 소재입니다.", from: ["영상 가"], ideas: [{ angle: "장면", headline: "편한 셔츠 <i>", body: "첫 줄\n둘째 줄", scene: "셔츠를 턴다" }] };
  // 쉬는 계정: 계획을 받아 보여 주고, 다음 날 계획 없이 와도 이어 보임
  const idle = (body) => f(`/ads/api/meta/reports/${ID}/idle`, { method: "PUT", headers: auth, body: JSON.stringify(body) });
  const start = { at: "2026-12-28T00:00:00Z", kind: "sale", checks: [{ ok: false, title: "픽셀이 없습니다", how: "먼저 다세요." }], best: [{ name: "후기 <b>", adset: "세트", cost: 500000, results: 25, cpr: 20000 }], budget: { cpr: 20000, perDay: 143000 }, ideas };
  assert.equal((await idle({ start })).status, 200);
  assert.equal((await idle({})).status, 200);
  assert.equal((await acc()).startAt, start.at);
  let h = await page();
  assert.match(h, /다시 시작 계획/); assert.match(h, /픽셀이 없습니다/); assert.match(h, /143,000원/); assert.match(h, /약속하지는 않습니다/);
  assert.match(h, /후기 &lt;b&gt;/); assert.match(h, /편한 셔츠 &lt;i&gt;/);
  assert.match(h, new RegExp(`/super/meta/${ID}/campaigns\\?headline=`));
  // 광고를 시작하면 리포트로 바뀌고, keep 이면 지난 문구를 이어 보관
  assert.equal((await put(ID, { ...REPORT(), ideas })).status, 200);
  assert.equal((await put(ID, { ...REPORT(), ideas: { keep: true } })).status, 200);
  assert.equal((await acc()).ideasAt, ideas.at);
  h = await page();
  assert.match(h, /새 소재 문구/); assert.doesNotMatch(h, /다시 시작 계획/);
  await post(`/super/meta/account/${ID}/delete`, {});
  assert.equal(await M.getStart(db, ID), null);
  await post("/super/meta/account", { account_id: ID, name: "새가게", margin: "", vat: "1", managed: "1" });
  await put(ID, { ...REPORT(), ideas: { keep: true } });
  assert.doesNotMatch(await page(), /새 소재 문구/, "지난 것이 없으면 칸도 없음");
  await M.deleteAccount(db, ID);
});

test("전문가 진단: 누른 뒤 단계 · 새 소재 성적표", async () => {
  const { diagnosisBlock } = await import("../src/metaPages.js");
  const h = diagnosisBlock({ diagnosis: { todo: [], funnel: [{ name: "광고 누름", n: 1000, rate: null }, { name: "페이지 도착", n: 780, rate: 0.78 }],
    trials: [{ name: "새 영상 <b>", adset: "세트", days: 9, cost: 200000, word: "구매", results: 0, cpr: null, otherCpr: 11000, state: "wait", note: "아직 이릅니다." }, { name: "이상", state: "??" }] } });
  assert.match(h, /누른 뒤 어디까지 갔나/); assert.match(h, /78%/); assert.match(h, /새 영상 &lt;b&gt;/); assert.match(h, /더 보기/); assert.match(h, /11,000원/);
  assert.doesNotMatch(h, /이상|undefined|NaN/);
  assert.equal(diagnosisBlock({ diagnosis: { todo: [], funnel: [], trials: [] } }), "");
});

test("자동 관리 준비: 무엇이 남았는지 계정마다 보이고, 켰는데 권한이 없으면 아침에 알림", async () => {
  const { setSetting } = await import("../src/db.js");
  const live = { mode: "profit", generatedAt: "2026-12-29T00:00:00Z" };
  const on = { account_id: "1", managed: 1, margin_confirmed: 1, auto_level: 2 };
  const all = M.autoReady(on, { report: live, write: { ok: true } });
  assert.ok(all.every((s) => s.ok === true)); assert.equal(all.length, 5);
  const off = M.autoReady({ ...on, margin_confirmed: 0, auto_level: 0 }, { idle: "2026-12-29 00:00:00", write: { ok: false } });
  assert.deepEqual(off.map((s) => s.ok), [false, false, false, null, false]);
  assert.match(off.map((s) => s.how).join(" "), /ads_management/);
  assert.equal(M.autoReady(on, { report: live })[1].ok, null, "확인하지 않은 권한은 없다고 하지 않음");
  assert.equal(M.autoReady(on, { report: { ...live, account: { demo: true } }, write: { ok: true } })[0].ok, false, "연습용 자료는 분석으로 치지 않음");
  assert.match(M.autoReady(on, { report: { ...live, leads: { valueSource: "avg" } }, write: { ok: true } }).map((s) => s.title).join(" "), /상담 1건 가치가 없습니다/);
  assert.match(M.autoReady(on, { report: live, write: { ok: true }, paused: true }).at(-1).title, /전체 멈춤/);
  const { readyBlock } = await import("../src/metaPages.js");
  assert.match(readyBlock(on, all), /모두 됨/); assert.doesNotMatch(readyBlock(on, all), / open>/);
  assert.match(readyBlock(on, M.autoReady(on, { report: live, write: { ok: false } })), / open>.*5개 중 4개/s);
  assert.equal(readyBlock({ ...on, managed: 0 }, all), "");

  const db = env.DB, ID = "8880005";
  await post("/super/meta/account", { account_id: ID, name: "준비가게", margin: "30", vat: "1", managed: "1", auto_level: "1" });
  let perms = [{ permission: "ads_read", status: "granted" }];
  const fetchImpl = async (u) => {
    const path = new URL(String(u)).pathname;
    if (path.endsWith("/me/permissions")) return perms ? new Response(JSON.stringify({ data: perms }), { status: 200 }) : new Response(JSON.stringify({ error: { code: 100, message: "no" } }), { status: 400 });
    return new Response(JSON.stringify({ id: "1", data: {} }), { status: 200 });
  };
  const env2 = Object.assign(Object.create(env), { META_ACCESS_TOKEN: "EAAB" + "x".repeat(60) });
  const watch = async (d) => { await setSetting(db, M.META_WATCH_KEY, ""); return (await M.watchMeta(env2, Date.parse(`${d}T01:00:00Z`), async () => ({ sent: true }), { fetchImpl })).problems.join(" "); };
  assert.match(await watch("2026-12-20"), /광고를 바꿀 권한\(ads_management\)이 없습니다/);
  assert.equal((await M.writeState(db)).ok, false);
  const page = await (await f("/super/meta", { headers: { cookie: jar } })).text();
  assert.match(page.split(`id="m-${ID}"`)[1].split("</section>")[0], /자동 관리 준비.*광고를 바꿀 권한이 없습니다/s);
  perms = null;
  assert.doesNotMatch(await watch("2026-12-21"), /ads_management/);
  assert.equal((await M.writeState(db)).ok, false, "못 읽은 날은 지난 결과를 그대로");
  perms = [{ permission: "ads_management", status: "granted" }];
  assert.doesNotMatch(await watch("2026-12-22"), /ads_management/);
  assert.equal((await M.writeState(db)).ok, true);
  await M.deleteAccount(db, ID);
});

test("다시 시작 계획: 메타에 그대로 넣는 설정표, 예산은 부가세를 뺀 금액", async () => {
  const { setupRows, startBlock } = await import("../src/metaPages.js");
  const s = { kind: "sale", checks: [{ ok: false, title: "픽셀이 없습니다", how: "" }], best: [{ name: "후기 <b>", cost: 1, results: 9, cpr: 11000 }], budget: { cpr: 11000, perDay: 77000 } };
  const of = (a, v) => Object.fromEntries(setupRows(a, v).map((r) => [r[0], r[1]]));
  assert.equal(of({ vat: 1 }, s)["하루 예산"], "약 70,000원");
  assert.equal(of({ vat: 0 }, s)["하루 예산"], "약 77,000원");
  assert.equal(of({ vat: 1 }, s)["캠페인 목표"], "판매");
  const lead = of({ vat: 1 }, { kind: "lead", best: [], budget: null });
  assert.equal(lead["캠페인 목표"], "잠재 고객"); assert.equal(lead["소재"], "서로 다른 것 3개"); assert.doesNotMatch(lead["하루 예산"], /원$|NaN/);
  const h = startBlock({ account_id: "1", vat: 1 }, s);
  assert.match(h, /77,000원 \(부가세 포함\)/);
  assert.match(h, /그것부터 고친 뒤/); assert.match(h, /후기 &lt;b&gt;/); assert.match(h, /data-copy="utm_source=\{\{site_source_name\}\}&amp;/); assert.doesNotMatch(h, /undefined|NaN/);
  assert.doesNotMatch(startBlock({ account_id: "1", vat: 1 }, { ...s, checks: [{ ok: true, title: "정상" }] }), /그것부터/);
});

test("캠페인 예산: 캠페인에 걸린 예산도 반영 · 되돌리기, 캠페인 끄기는 거절", async () => {
  const db = env.DB, ID = "8880777", keys = { META_ACCESS_TOKEN: "EAAB" + "x".repeat(60), IGNORE_HOLIDAY_TODAY: "1" };
  await post("/super/meta/account", { account_id: ID, name: "캠페인가게", margin: "40", managed: "1", vat: "1", auto_level: "1" });
  const camp = { kind: "budget", level: "campaign", id: "60001", name: "어드밴티지", why: "캠페인 하루 예산 -20%", before: { daily_budget: 50000 }, after: { daily_budget: 40000 }, skip: null };
  const ok = M.checkReport({ ...REPORT(), plan: [camp] });
  assert.ok(ok.value);
  assert.match(M.checkReport({ ...REPORT(), plan: [{ ...camp, kind: "pause", before: { status: "ACTIVE" }, after: { status: "PAUSED" } }] }).error, /캠페인은 끄지/);
  assert.match(M.checkReport({ ...REPORT(), plan: [{ ...camp, after: { daily_budget: 30000 } }] }).error, /20%/);
  let budget = 50000; const writes = [];
  const fetchImpl = async (u, init = {}) => {
    if (init.method === "GET") return Response.json({ id: "60001", status: "ACTIVE", effective_status: "ACTIVE", daily_budget: String(budget) });
    const b = Object.fromEntries(new URLSearchParams(init.body)); writes.push(b); budget = Number(b.daily_budget); return Response.json({ success: true });
  };
  const report = { ...REPORT(), generatedAt: new Date().toISOString(), plan: [camp] };
  const r = await M.autoApply(keys, db, await M.getAccount(db, ID), report, { fetchImpl });
  assert.match(r.done[0], /^캠페인 '어드밴티지' 하루 예산/);
  assert.equal(writes[0].daily_budget, "40000");
  const act = (await M.listActions(db, ID))[0];
  assert.equal(act.level, "campaign");
  assert.match((await M.undoAction(keys, db, await M.getAccount(db, ID), act.id, "운영", { fetchImpl })).label, /캠페인 '어드밴티지' 되돌림/);
  assert.equal(budget, 50000);
});

test("자동 운영: 스스로 늘린 예산이 손해면 되돌리고, 줄인 것 · 사람이 한 것은 남김", async () => {
  const db = env.DB, ID = "8880888", keys = { META_ACCESS_TOKEN: "EAAB" + "x".repeat(60), IGNORE_HOLIDAY_TODAY: "1" };
  await post("/super/meta/account", { account_id: ID, name: "되돌림가게", margin: "40", managed: "1", vat: "1", auto_level: "1" });
  const ago = (d) => new Date(Date.now() - d * 86400000).toISOString();
  const add = async (obj, b, a, by = M.AUTO_BY, days = 10, kind = "budget") => {
    await D.run(db, "INSERT INTO meta_actions (account_id, proposal_id, obj_id, level, kind, name, before_v, after_v, by_name, done_at) VALUES (?,?,?,?,?,?,?,?,?,?)", ID, `${obj}${days}`, obj, "adset", kind, `세트${obj}`, String(b), String(a), by, ago(days));
    return (await D.first(db, "SELECT MAX(id) AS id FROM meta_actions")).id;
  };
  const bad = (id, days = 9, verdict = "나빠짐") => ({ actionId: id, kind: "budget", verdict, days });
  const budgets = { 90001: 12000, 90002: 8000, 90003: 12000, 90004: 12000, 90005: 14400 }; let writes = [];
  const fetchImpl = async (u, init = {}) => {
    const id = new URL(String(u)).pathname.split("/").pop();
    if (init.method === "GET") return Response.json({ id, status: "ACTIVE", effective_status: "ACTIVE", daily_budget: String(budgets[id]) });
    const v = Object.fromEntries(new URLSearchParams(init.body)); writes.push([id, v]); budgets[id] = Number(v.daily_budget); return Response.json({ success: true });
  };
  let n = 0;
  const go = async (effects, plan = []) => { writes = []; return M.autoApply(keys, db, await M.getAccount(db, ID), { ...REPORT(), generatedAt: new Date(Date.now() - ++n * 1000).toISOString(), plan, effects }, { fetchImpl }); };
  const up = await add("90001", 10000, 12000), down = await add("90002", 10000, 8000), human = await add("90003", 10000, 12000, "운영자"), good = await add("90004", 10000, 12000);
  const old = await add("90005", 10000, 12000, M.AUTO_BY, 20); await add("90005", 12000, 14400, M.AUTO_BY, 9);
  let r = await go([bad(up), bad(down), bad(human), bad(good, 9, "좋아짐"), bad(old)]);
  assert.deepEqual(writes, [["90001", { daily_budget: "10000" }]], "스스로 늘린 것만, 뒤에 또 바꾼 것은 그대로");
  assert.match(r.done[0], /되돌림: 늘린 뒤 9일 동안 이익이 줄어 12,000원 → 10,000원/);
  assert.equal(r.held.length, 1); assert.match(r.held[0].why, /줄인 뒤/);
  assert.equal((await go([bad(up)])).done.length, 0, "두 번 되돌리지 않음");
  // 되돌린 직후에는 쉬고, 7일이 지나면 줄이기는 다시 할 수 있지만 늘리기는 막음
  const bud = (a) => ({ kind: "budget", level: "adset", id: "90001", name: "세트", why: "", before: { daily_budget: 10000 }, after: { daily_budget: a }, skip: null });
  assert.match((await go([], [bud(8000)])).held[0].why, /되돌린 지/);
  await D.run(db, "UPDATE meta_actions SET undone_at=? WHERE id=?", ago(8), up);
  await D.run(db, "UPDATE meta_accounts SET auto_level=2, auto_on_at='2026-01-01T00:00:00.000Z' WHERE account_id=?", ID);
  assert.match((await go([], [bud(12000)])).held[0].why, /다시 늘리지 않음/);
  assert.equal((await go([], [bud(8000)])).done.length, 1);
});

test("운영사 아침 메일: 자동 운영이 바꾼 것 · 거절된 광고를 알리고, 같은 일로 매일 보내지 않음", async () => {
  const db = env.DB, ID = "8880999", env2 = { ...env, META_ACCESS_TOKEN: "EAAB" + "x".repeat(60) };
  await D.run(db, "UPDATE meta_accounts SET managed=0");
  await post("/super/meta/account", { account_id: ID, name: "소식가게 <b>", margin: "40", managed: "1", auto_level: "1" });
  await D.setSetting(db, M.META_WATCH_KEY, "");
  const mails = [], send = async (m) => { mails.push(m); return { sent: true }; };
  const fetchImpl = async (u) => Response.json(String(u).includes("permissions") ? { data: [{ permission: "ads_management", status: "granted" }] } : { id: "1" });
  const day = async (d, todo, state) => {
    await M.saveReport(db, ID, { ...REPORT(), generatedAt: `${d}T00:00:00Z`, diagnosis: { todo } });
    await D.setSetting(db, M.autoKey(ID), JSON.stringify({ at: `${d}T00:00:00Z`, done: [], held: [], stop: "", ...state }));
    mails.length = 0; await M.watchMeta(env2, Date.parse(`${d}T01:00:00Z`), send, { fetchImpl }); return mails[0];
  };
  const act = (d, by, name) => D.run(db, "INSERT INTO meta_actions (account_id, obj_id, level, kind, name, before_v, after_v, by_name, done_at) VALUES (?,?,?,?,?,?,?,?,?)", ID, name, "campaign", "budget", name, "50000", "40000", by, `${d}T00:00:00.000Z`);
  assert.equal(await day("2027-01-11", [{ type: "goal", title: "다른 할 일", how: "" }]), undefined, "알릴 것이 없으면 조용히");
  const bad = [{ type: "health", title: "메타가 거절한 광고 1개", why: "", how: "고쳐서 다시 올리세요." }];
  await act("2027-01-12", M.AUTO_BY, "자동캠페인"); await act("2027-01-12", "운영자", "사람캠페인");
  const prev = await D.getSetting(db, M.META_WATCH_KEY);
  await M.saveReport(db, ID, { ...REPORT(), generatedAt: "2027-01-12T00:00:00Z", diagnosis: { todo: bad } });
  await M.watchMeta(env2, Date.parse("2027-01-12T01:00:00Z"), async () => ({ sent: false }), { fetchImpl });
  const failed = JSON.parse(await D.getSetting(db, M.META_WATCH_KEY));
  assert.deepEqual([failed.seen, failed.newsAt], [[], JSON.parse(prev).newsAt], "메일이 실패하면 다음 날 다시 알림");
  await D.setSetting(db, M.META_WATCH_KEY, JSON.stringify({ ...failed, date: "" }));
  let m = await day("2027-01-12", bad, { held: [{ name: "하나뿐", why: "이것까지 끄면 광고가 통째로 멈춤, 사람이 확인" }, { name: "보통", why: "바꾼 지 7일이 안 됨" }] });
  assert.equal(m.subject, "[메타 광고] 자동 운영이 1건 바꿨습니다 · 확인할 일 2건");
  assert.match(m.html, /캠페인 &#39;자동캠페인&#39; 하루 예산 50,000원 → 40,000원/);
  assert.match(m.html, /거절한 광고 1개\. 고쳐서/); assert.match(m.html, /통째로 멈춤/); assert.match(m.html, /소식가게 &lt;b&gt;/);
  assert.doesNotMatch(m.html, /사람캠페인|7일이 안 됨|undefined|—/);
  assert.equal(await day("2027-01-13", bad), undefined, "이미 알린 일만 남았으면 다시 보내지 않음");
  m = await day("2027-01-14", bad, { stop: "구매 추적 고장이 의심됨" });
  assert.equal(m.subject, "[메타 광고] 확인할 일 2건"); assert.match(m.html, /자동 운영이 쉬었습니다/);
  assert.equal(JSON.parse(await D.getSetting(db, M.META_WATCH_KEY)).problems.length, 0, "콘솔 맨 위 고장 표시와는 따로");
});

test("광고비와 계약 잇기: 광고 번호로 소재마다 세고, 상담 1건 가치를 셈하고, 계약으로 자동 운영을 한 번 더 거름", async () => {
  const C = await import("../src/metaContracts.js");
  const db = env.DB, ID = "8881111", keys = { META_ACCESS_TOKEN: "EAAB" + "x".repeat(60), IGNORE_HOLIDAY_TODAY: "1" };
  const org = await D.createAssociation(db, { slug: "moip", name: "모집가게", kind: "franchise" }), shop = await D.createAssociation(db, { slug: "sangin", name: "상인회", kind: "merchant" });
  const kst = (d) => new Date(Date.now() + 9 * 3600000 - d * 86400000).toISOString().slice(0, 10);
  const lead = async (n, over, status = "contacted", days = 20, aid = org.id) => {
    for (let i = 0; i < n; i++) {
      const l = await D.createLead(db, { associationId: aid, name: "가", utmSource: "ig", utmMedium: "paid_social", ...over });
      await D.run(db, "UPDATE leads SET status=?, created_at=datetime('now', ?) WHERE id=?", status, `-${days} days`, l.id);
    }
  };
  const ad = (id, name, set, cost) => ({ id, name, level: "ad", campaign: "모집", campaignId: "500", adgroupId: set, cost });
  const rep = { ...REPORT(), period: { since: kst(28), until: kst(1), days: 28 }, totals: { cost: 900000 }, plan: [],
    ads: [ad("10001", "같은이름", "601", 300000), ad("10002", "같은이름", "602", 300000), ad("10003", "하나뿐", "603", 300000), { ...ad("10004", "쇼핑", "701", 990000), campaign: "판매", campaignId: "700" }] };
  await lead(27, { utmAdId: "10001", utmCampaign: "모집", utmContent: "예전이름" });
  await lead(2, { utmAdId: "10002" }, "contract"); await lead(1, { utmAdId: "10002" }, "contract", 60);
  await lead(1, { utmCampaign: "모집", utmContent: "하나뿐" }, "contract"); await lead(3, { utmCampaign: "모집", utmContent: "같은이름" });
  await lead(5, { utmMedium: "cpc", utmSource: "naver" }); await lead(4, { utmAdId: "10001" }, "contract", 20, shop.id); await lead(1, { utmAdId: "10001" }, "contract", 120);
  const form = { account_id: ID, name: "잇기가게", margin: "50", managed: "1", vat: "1", auto_level: "2", contract_value: "1000000" };
  await post("/super/meta/account", { ...form, lead_org: String(org.id) });
  let a = await M.getAccount(db, ID);
  assert.deepEqual([a.lead_org, a.contract_value], [org.id, 1000000]);
  const st = await C.contractStats(db, a, rep), by = Object.fromEntries(st.ads.map((x) => [x.id, [x.n, x.contract, x.contract28]]));
  assert.deepEqual(by, { 10001: [27, 0, 0], 10002: [3, 3, 2], 10003: [1, 1, 1] }, "번호가 먼저, 이름은 하나뿐일 때만");
  assert.equal(st.other.n, 3, "이름이 겹치면 어느 소재인지 말하지 않음"); assert.deepEqual([st.total.n, st.total.cost], [34, 900000], "판매 광고비는 섞지 않음");
  assert.equal(st.leadValue, 117600, "34건 중 4건 × 100만 원, 100원 단위");
  assert.equal(await C.contractStats(db, { ...a, lead_org: shop.id }, rep), null, "모집 홈페이지만");
  assert.equal(await C.contractStats(db, a, { ...rep, account: { demo: true } }), null);
  // 거르기: 계약 나온 것은 못 끄고, 신청만 오는 것은 못 늘림. 계약으로 남은 돈이 광고비보다 적으면 끌 수 있음
  const off = (level, id) => ({ kind: "pause", level, id });
  assert.match(C.contractHold(st, off("ad", "10002"), false), /사람이 확인/); assert.match(C.contractHold(st, off("adset", "602"), false), /사람이 확인/);
  assert.equal(C.contractHold(st, off("ad", "10001"), false), ""); assert.match(C.contractHold(st, { kind: "budget", level: "adset", id: "601" }, true), /계약이 없어/);
  assert.equal(C.contractHold(st, { kind: "budget", level: "campaign", id: "500" }, true), "");
  assert.equal(C.contractHold({ ...st, perContract: 1000 }, off("ad", "10002"), false), "");
  const writes = [], budgets = { 601: 10000, 602: 20000, 603: 20000 };
  const fetchImpl = async (u, init = {}) => {
    const id = new URL(String(u)).pathname.split("/").pop();
    if (init.method === "GET") return Response.json({ id, status: "ACTIVE", effective_status: "ACTIVE", daily_budget: String(budgets[id]) });
    writes.push(id); return Response.json({ success: true });
  };
  await D.run(db, "UPDATE meta_accounts SET auto_on_at='2026-01-01T00:00:00.000Z' WHERE account_id=?", ID); a = await M.getAccount(db, ID);
  const bud = (id, b, c) => ({ kind: "budget", level: "adset", id, name: `세트${id}`, why: "", before: { daily_budget: b }, after: { daily_budget: c }, skip: null });
  const full = { ...rep, generatedAt: new Date().toISOString(), plan: [bud("601", 10000, 12000), bud("602", 20000, 16000), bud("604", 20000, 16000)] };
  budgets[604] = 20000;
  const r = await M.autoApply(keys, db, a, full, { fetchImpl });
  assert.deepEqual(writes, ["604"]); assert.deepEqual(r.held.map((h) => h.name).sort(), ["세트601", "세트602"]);
  // 화면
  await M.saveReport(db, ID, full);
  let h = await (await f("/super/meta", { headers: { cookie: jar } })).text(); h = h.slice(h.indexOf(`id="m-${ID}"`));
  assert.match(h, /계약까지 본 성적/); assert.match(h, /117,600원/); assert.match(h, /90일 안에 계약이 나온 광고라/); assert.match(h, /계약 없음, 점검/);
  assert.doesNotMatch(h.slice(0, h.indexOf("</section>")), /undefined|NaN|—/);
  await post(`/super/meta/${ID}/leadvalue`, {});
  assert.equal((await M.getAccount(db, ID)).lead_value, 117600);
  h = await (await f("/super/meta", { headers: { cookie: jar } })).text(); assert.doesNotMatch(h, /이 값으로 판단하기/);
  await post("/super/meta/account", { ...form, lead_value: "117600" });
  assert.equal((await M.getAccount(db, ID)).lead_org, org.id, "칸이 없는 화면에서 저장해도 연결이 풀리지 않음");
  await D.deleteAssociationDeep(db, org.id);
  assert.equal((await M.getAccount(db, ID)).lead_org, 0);
});

test("계약 소식: 연락을 기다리는 신청 · 계약 없는 소재를 아침 메일에, 계약 수를 주간 요약과 월간 결산에", async () => {
  const C = await import("../src/metaContracts.js"), db = env.DB, ID = "8882222";
  const org = await D.createAssociation(db, { slug: "sosik", name: "소식모집", kind: "franchise" });
  const lead = async (n, id, status, at) => { for (let i = 0; i < n; i++) { const l = await D.createLead(db, { associationId: org.id, name: "홍비밀", phone: "01099998888", utmMedium: "paid_social", utmAdId: id }); await D.run(db, "UPDATE leads SET status=?, created_at=datetime('now', ?) WHERE id=?", status, at, l.id); } };
  await post("/super/meta/account", { account_id: ID, name: "소식계정", margin: "50", managed: "1" });
  const kst = (d) => new Date(Date.now() + 9 * 3600000 - d * 86400000).toISOString().slice(0, 10);
  const ad = (id, name, cost) => ({ id, name, level: "ad", campaign: "모집", campaignId: "5", adgroupId: "6", cost, isLead: true });
  const rep = { ...REPORT(), generatedAt: new Date().toISOString(), diagnosis: null, plan: [], period: { since: kst(28), until: kst(0), days: 28 }, ads: [ad("20001", "빈소재 <b>", 300000), ad("20002", "좋은소재", 300000)] };
  await M.saveReport(db, ID, rep);
  let a = await M.getAccount(db, ID);
  assert.doesNotMatch((await M.weeklyMail(db, a, rep)).html, /계약/, "잇지 않은 계정은 그대로");
  await D.run(db, "UPDATE meta_accounts SET lead_org=? WHERE account_id=?", org.id, ID); a = await M.getAccount(db, ID);
  await lead(20, "20001", "contacted", "-5 days"); await lead(2, "20002", "contract", "-5 days"); await lead(1, "20002", "new", "-1 hours");
  let t = (await M.watchNews(db, [a], Date.now())).todo;
  assert.equal(t.length, 1, "방금 온 신청은 재촉하지 않음"); assert.match(t[0], /소식계정: 소재 '빈소재 <b>' 신청은 충분히/);
  await lead(3, "20002", "new", "-3 days");
  t = (await M.watchNews(db, [a], Date.now())).todo; assert.equal(t.length, 2); assert.match(t[0], /이틀 넘게 연락 전/); assert.doesNotMatch(t[0], /\d건/);
  const w = (await M.weeklyMail(db, a, rep)).html;
  assert.match(w, /26건/); assert.match(w, /계약 1건에 든 광고비/); assert.match(w, /300,000원/); assert.match(w, /기다리는 신청이 3건/); assert.doesNotMatch(w, /홍비밀|9999|undefined|NaN|—/);
  const ym = "2026-11"; await lead(4, "20001", "contacted", "-9 days"); await D.run(db, "UPDATE leads SET created_at='2026-11-10 03:00:00' WHERE association_id=? AND status='contract'", org.id);
  await D.run(db, "UPDATE leads SET created_at='2026-10-31 15:30:00' WHERE id=(SELECT MAX(id) FROM leads WHERE association_id=?)", org.id);
  await M.saveMonth(db, ID, ym, { channel: "meta", month: ym, mode: "profit", period: { since: "2026-11-01", until: "2026-11-30", days: 30 }, totals: { cost: 900000, leads: 40, cpl: 10000 }, settings: {} });
  assert.deepEqual((await M.getMonth(db, ID, ym)).deals, { n: 3, contract: 2 }, "한국 시각으로 그 달");
  const h = await (await f(`/super/meta/${ID}/month/${ym}`, { headers: { cookie: jar } })).text();
  assert.match(h, /이 달 신청 중 지금까지 계약/); assert.match(h, /200,000원/);
  assert.equal(await C.monthDeals(db, { lead_org: 0 }, ym), null); assert.equal(await C.monthDeals(db, a, "2026-01"), null);
});

test("광고 링크 점검: 없는 페이지 · 광고 번호 빠진 광고를 찾고, 막힌 사이트는 고장이라 하지 않음", async () => {
  const L = await import("../src/metaLinks.js"), db = env.DB, ID = "8883333", keys = { ...env, META_ACCESS_TOKEN: "EAAB" + "x".repeat(60), PUBLIC_ORIGIN: "https://home.test" };
  await D.createAssociation(db, { slug: "linkorg", name: "링크모집", kind: "franchise" }); await D.createAssociation(db, { slug: "linkshop", name: "링크상인회", kind: "merchant" });
  await post("/super/meta/account", { account_id: ID, name: "링크계정", margin: "50", managed: "1" });
  const a = await M.getAccount(db, ID), one = (link, url_tags) => ({ url_tags, object_story_spec: { link_data: { link } } });
  const data = [["1", "정상", one("https://home.test/t/linkorg", L.URL_PARAMS)], ["2", "번호없음", one("https://home.test/t/linkorg", "utm_source=ig")],
    ["3", "없는조직", one("https://home.test/t/nope", L.URL_PARAMS)], ["4", "없는사본", one("https://home.test/t/linkorg/l/zz", L.URL_PARAMS)], ["5", "상인회", one("https://home.test/t/linkshop")],
    ["6", "품절<b>", { object_story_spec: { video_data: { call_to_action: { value: { link: "https://shop.example/gone?x=1" } } } } }], ["7", "막힘", one("https://shop.example/blocked")],
    ["8", "내부", one("https://192.168.0.1/gone")], ["9", "메타안", one("https://fb.me/abc")], ["10", "주소에붙임", one("https://home.test/t/linkorg?ad_id={{ad.id}}")],
    ["11", "여러장", { asset_feed_spec: { link_urls: [{ website_url: "https://shop.example/ok" }, { website_url: "https://shop.example/gone?x=1" }] } }]].map(([id, name, creative]) => ({ id, name, creative }));
  const hit = [], graphCalls = [];
  const opts = { fetchImpl: async (u, i) => { graphCalls.push([i.method, String(u)]); return Response.json(!/\/ads\?/.test(String(u)) ? { id: "1" } : /after=N2/.test(String(u)) ? { data: data.slice(6) } : { data: data.slice(0, 6), paging: { next: "x", cursors: { after: "N2" } } }); },
    pageFetch: async (u) => { hit.push(u); return new Response("", { status: /gone/.test(u) ? 404 : /blocked/.test(u) ? 403 : 200 }); } };
  const st = await L.checkLinks(keys, db, a, opts);
  assert.deepEqual(st.bad.map((x) => [x.name, x.type]), [["없는조직", "dead"], ["없는사본", "dead"], ["품절<b>", "dead"], ["여러장", "dead"], ["번호없음", "tag"]]);
  assert.deepEqual([st.ads, st.linked], [11, 10]); assert.equal(hit.filter((u) => /gone/.test(u)).length, 2, "같은 주소는 한 벌만, 두 번 확인");
  assert.ok(!hit.some((u) => /192|home\.test/.test(u)), "내부 주소 · 우리 서버는 부르지 않음"); assert.ok(graphCalls.every(([m]) => m === "GET"), "읽기만");
  await M.saveReport(db, ID, { ...REPORT(), diagnosis: null });
  const t = (await M.watchNews(db, [a], Date.now())).todo;
  assert.equal(t.length, 5); assert.match(t[0], /링크계정: 광고 '없는조직'/); assert.equal(L.linkTodos(st, Date.now() + 3 * 86400000).length, 0, "오래된 결과로 알리지 않음");
  const { linksBlock } = await import("../src/metaPages.js"), h = linksBlock(a, st, "c");
  assert.match(h, /확인할 광고 5개/); assert.match(h, /품절&lt;b&gt;/); assert.doesNotMatch(h, /undefined|—/); assert.match(linksBlock(a, null, "c"), /아직 안 함/);
  await M.deleteAccount(db, ID); assert.equal(await L.linksState(db, ID), null);
});

test("소재 성적표: 모양 비교 · 영상이 놓치는 곳 · 이름은 글자로만", async () => {
  const { diagnosisBlock, creativeTable } = await import("../src/metaPages.js");
  const c = { kind: "lead", best: { name: "영상" }, peers: true, formats: [{ name: "영상", ads: 2, cost: 200000, results: 20, cpr: 10000 }, { name: "사진", ads: 1, cost: 50000, results: 0, cpr: null }],
    videos: [{ name: "<b>첫영상", adset: "묶음", state: "hook", label: "첫 장면이 약함", note: "첫 장면만 바꿔 보세요.", hook: 0.1, hold: 0.3, ctr: 0.012 }] };
  const h = diagnosisBlock({ diagnosis: { todo: [], creative: c } });
  assert.match(h, /소재 성적표/); assert.match(h, /영상 <span class="badge badge-ok">잘됨/); assert.match(h, /&lt;b&gt;첫영상/); assert.doesNotMatch(h, /<b>첫영상/);
  assert.match(h, /첫 장면이 약함/); assert.match(h, /10\.0%/); assert.match(h, /1건 비용/);
  assert.match(creativeTable({ ...c, kind: "sale", peers: false, formats: [{ name: "사진", ads: 1, cost: 1, results: 2, roas: 2.5 }] }), /2\.50배[\s\S]*3개가 안 돼/);
  assert.equal(creativeTable(null), ""); assert.equal(creativeTable({ formats: [], videos: [] }), "");
});

test("구글 · 메타 분석 실패: 계정마다 까닭과 할 일을 알리고, 새 리포트가 오면 지운다 (12-31)", async () => {
  const { makeEnv: mk } = await import("./shim.js"), { ensureSchema: es } = await import("../src/schema.js"), F = await import("../src/mediaFail.js"), G = await import("../src/googleAds.js"), { linkTodo } = await import("../src/adsFound.js");
  const e = mk(), db = e.DB, day = 864e5, now = Date.now(); await es(db); await D.createUser(db, { email: "op@example.com", name: "운영", role: "SUPERADMIN", passwordHash: "x", salt: "x", associationId: null }); const auth = { authorization: `Bearer ${await A.issueSyncToken(db)}`, "content-type": "application/json" };
  const put = async (p, b, method = "PUT") => (await worker.fetch(new Request(`http://localhost/ads/api/${p}`, { method, headers: auth, ...(method === "PUT" ? { body: JSON.stringify(b) } : {}) }), e, { waitUntil() {}, passThroughOnException() {} })).status;
  await D.run(db, "INSERT INTO gads_accounts (customer_id, name, managed) VALUES ('1000000001','구글<b>가게',1)"); await D.run(db, "INSERT INTO meta_accounts (account_id, name, managed) VALUES ('20000001','메타가게',1)");
  assert.equal(await put("gads/reports/1000000001/fail", { why: "off", code: "CUSTOMER_NOT_ENABLED" }), 200); assert.equal(await put("meta/reports/20000001/fail", { why: "<b>", code: "<i>Key Error" }), 200);
  assert.equal(await put("gads/reports/1999999999/fail", { why: "off" }), 404); assert.equal(await put("meta/reports/20000001/fail", null, "GET"), 405);
  let f = await F.mediaFails(db); assert.deepEqual([f.g1000000001.why, f.m20000001.why, f.m20000001.code], ["off", "other", "iKeyError"]);
  assert.match(F.mediaFailNote("g", f.g1000000001), /결제 설정/); assert.match(F.mediaFailNote("m", f.m20000001), /iKeyError.*Claude/); assert.equal(F.mediaFailNote("m", undefined), "");
  let todo = (await linkTodo(db)).join("|"); assert.match(todo, /안 되는 계정 1곳.*#g-1000000001">구글&lt;b&gt;가게/); assert.doesNotMatch(todo, /메타가게/, "저절로 풀릴 수 있는 첫날은 조용히");
  await F.saveMediaFail(db, "m20000001", { why: "busy" }, now + day); f = await F.mediaFails(db, now + day); assert.equal(f.m20000001.days, 1); assert.match((await linkTodo(db, now + day)).join("|"), /메타가게<\/a> \(1일째\)/);
  const lines = F.failLines([{ k: "g1", name: "가" }, { k: "g2", name: "나" }, { k: "m3", name: "다" }], { g1: { why: "key", days: 0 }, g2: { why: "key", days: 0 } });
  assert.equal(lines.length, 2); assert.match(lines[0], /2곳: 가, 나\. .*권한이 없/); assert.match(lines[1], /다\. 분석이 시작되지/); assert.doesNotMatch(lines.join(), /GitHub|\u2014/);
  assert.equal(await put("meta/reports/20000001/idle", {}), 200); assert.deepEqual(Object.keys(await F.mediaFails(db, now + day)), ["g1000000001"], "쉬는 계정으로 확인되면 지움");
  assert.deepEqual(await F.mediaFails(db, now + 3 * day), {}, "소식이 끊기면 내림"); assert.ok(G.watchGads);
});

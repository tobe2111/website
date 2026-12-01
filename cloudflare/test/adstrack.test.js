// 문의 추적 — 고객 홈페이지 코드 · 신호 받기 · 키워드별 문의 요약 · 우리 랜딩페이지 자동 탑재
// 실행: node --experimental-sqlite --test cloudflare/test/adstrack.test.js
import { test, before } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import worker from "../src/index.js";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import * as A from "../src/ads.js";
import * as T from "../src/adsTrack.js";
import { hashPassword } from "../src/crypto.js";

const BASE = "http://localhost";
let env, superJar, syncToken, key;
const f = (p, init = {}) => worker.fetch(new Request(BASE + p, { redirect: "manual", ...init }), env, { waitUntil() {}, passThroughOnException() {} });
const jarOf = (r) => (r.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
const csrfIn = (h) => (/name="_csrf" value="([^"]+)"/.exec(h) || [])[1];
async function login(email) {
  const g = await f("/login"); const seed = jarOf(g);
  const r = await f("/login", { method: "POST", headers: { cookie: seed, origin: BASE, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ _csrf: csrfIn(await g.text()), email, password: "pass1234" }) });
  return [seed, jarOf(r)].filter(Boolean).join("; ");
}
async function postForm(path, body) {
  const page = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
  return f(path, { method: "POST", headers: { cookie: superJar, origin: BASE, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ _csrf: csrfIn(page) || "x", ...body }) });
}
const beacon = (b, ip = "1.2.3.4") => f("/ct/e", { method: "POST", headers: { "content-type": "text/plain", "cf-connecting-ip": ip }, body: JSON.stringify(b) });

before(async () => {
  env = makeEnv();
  const pw = await hashPassword("pass1234");
  await D.createUser(env.DB, { email: "super@p.kr", passwordHash: pw.hash, salt: pw.salt, name: "운영자", role: "SUPERADMIN", associationId: null });
  await D.createAssociation(env.DB, { slug: "land", name: "랜딩" });
  superJar = await login("super@p.kr");
  syncToken = await A.issueSyncToken(env.DB);
  await A.syncClients(env.DB, [{ id: "555", name: "만화카페" }]);
});

test("운영사가 추적 코드를 만들면 콘솔에 코드 한 줄이 보이고 열쇠가 저장된다", async () => {
  const r = await postForm("/super/ads/client/555/track", { lead_value: "30000", done: "https://x.kr/thanks?a=1, order/complete", org: "" });
  assert.equal(r.status, 303);
  const c = await A.getClient(env.DB, "555");
  assert.match(c.track_key, T.TRACK_KEY_RE);
  assert.equal(c.lead_value, 30000);
  assert.equal(c.track_done, "/thanks\n/order/complete");
  key = c.track_key;
  const page = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
  assert.ok(page.includes(`/ct/${key}.js`));
  assert.match(page, /설치 신호 없음/);
  assert.equal(A.clientOut(c).track, true);
  assert.equal(A.clientOut(c).leadValue, 30000);
  assert.ok(!("trackKey" in A.clientOut(c)));
});

test("스크립트는 열쇠가 맞을 때만 내려가고, 쿠키를 심지 않는다", async () => {
  const r = await f(`/ct/${key}.js`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-type"), /javascript/);
  assert.equal(r.headers.get("access-control-allow-origin"), "*");
  assert.equal((r.headers.getSetCookie?.() || []).length, 0);
  const js = await r.text();
  assert.ok(js.includes(key) && js.includes("/thanks"));
  assert.equal((await f("/ct/ctnotarealkey0000.js")).status, 404);
});

test("광고 방문 뒤의 전화 · 신청은 그 키워드 덕분으로 센다 (어느 키워드인지는 서버 기록으로)", async () => {
  const vid = "abc123xyz";
  assert.equal((await beacon({ k: key, v: vid, t: "visit", a: { s: "ad", kid: "nkw-1", gid: "grp-9", kw: "신촌 만화카페", q: "신촌만화카페 추천" } })).status, 204);
  // 브라우저가 다른 키워드를 우겨도 서버는 방문 기록을 믿음
  await beacon({ k: key, v: vid, t: "call", a: { s: "ad", kid: "nkw-FAKE" } });
  await beacon({ k: key, v: vid, t: "call" });   // 같은 날 같은 사람의 같은 행동은 한 번
  await beacon({ k: key, v: vid, t: "form" });
  await beacon({ k: key, v: "other999", t: "kakao" });   // 광고로 온 기록이 없는 손님 → 기타
  await beacon({ k: key, v: "naver777", t: "visit", a: { s: "naver" } });
  await beacon({ k: key, v: "naver777", t: "buy", val: 45000 });
  await beacon({ k: "ctwrongkey12345", v: vid, t: "call" });   // 틀린 열쇠 — 똑같이 204, 기록 없음
  const day = A.kstToday();
  const s = await T.leadSummary(env.DB, "555", day, day);
  assert.equal(s.total.adVisits, 1);
  assert.equal(s.total.adLeads, 2);
  assert.equal(s.total.otherLeads, 1);
  assert.equal(s.total.naverLeads, 1);
  assert.equal(s.total.leads, 4);
  assert.equal(s.total.value, 45000);
  const kw = s.keywords.find((k) => k.id === "nkw-1");
  assert.deepEqual([kw.visits, kw.leads, kw.adgroupId, kw.name], [1, 2, "grp-9", "신촌 만화카페"]);
  assert.ok(!s.keywords.some((k) => k.id === "nkw-FAKE"));
  assert.deepEqual(s.queries[0], { q: "신촌만화카페 추천", visits: 1, leads: 2 });
  assert.ok(s.lastSeen);
});

test("이상한 신호는 조용히 버리고, 한 주소의 신호는 하루 상한까지만", async () => {
  for (const bad of ["not json", JSON.stringify({ k: key, v: "x", t: "call" }), JSON.stringify({ k: key, v: "abc123xyz", t: "hack" }), "x".repeat(3000)])
    assert.equal((await f("/ct/e", { method: "POST", body: bad })).status, 204);
  const day = A.kstToday();
  await D.run(env.DB, "INSERT INTO ads_limits (k, day, n) VALUES (?,?,?) ON CONFLICT(k) DO UPDATE SET n=excluded.n, day=excluded.day", "ct:9.9.9.9", day, T.IP_DAILY_MAX);
  const r = await T.collect(env.DB, { k: key, v: "flood0001", t: "visit", a: { s: "ad", kid: "nkw-2" } }, "9.9.9.9");
  assert.equal(r.why, "quota");
});

test("자동 실행은 연동 키로 키워드별 문의 요약을 받는다", async () => {
  const day = A.kstToday();
  const r = await f(`/ads/api/leads/555?since=${day}&until=${day}`, { headers: { authorization: `Bearer ${syncToken}` } });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.installed, true);
  assert.equal(j.leadValue, 30000);
  assert.equal(j.total.adLeads, 2);
  assert.equal((await f(`/ads/api/leads/555?since=${day}&until=${day}`)).status, 401);
  assert.equal((await f(`/ads/api/leads/555?since=x&until=${day}`, { headers: { authorization: `Bearer ${syncToken}` } })).status, 400);
});

test("고객 홈페이지에서 코드가 하는 일 — 광고 꼬리표를 읽고, 전화 · 신청서를 알아봄 (개인정보는 안 보냄)", async () => {
  const sent = [];
  const listeners = {};
  const store = {};
  const sandbox = {
    location: { search: "?n_media=27758&n_query=%EC%8B%A0%EC%B4%8C&n_keyword_id=nkw-7&n_ad_group=grp-3&n_keyword=%EB%A7%8C%ED%99%94", pathname: "/order/complete/1" },
    document: { referrer: "", addEventListener: (t, fn) => { listeners[t] = fn; } },
    navigator: { sendBeacon: (u, blob) => { sent.push({ u, blob }); return true; } },
    Blob: class { constructor(parts) { this.text = parts.join(""); } },
    localStorage: { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); } },
    Date, Math, JSON, RegExp, Number, String, decodeURIComponent, setTimeout,
  };
  sandbox.window = sandbox;
  vm.runInNewContext(T.trackerJs(key, "https://ex.kr", ["/order/complete"]), sandbox);
  const msgs = () => sent.map((x) => JSON.parse(x.blob.text));
  assert.equal(sent[0].u, "https://ex.kr/ct/e");
  assert.deepEqual(msgs()[0].a, { s: "ad", kid: "nkw-7", gid: "grp-3", kw: "만화", q: "신촌" });
  assert.equal(msgs()[1].t, "done");                     // 완료 페이지
  const link = { tagName: "A", getAttribute: () => "tel:01012345678", parentNode: null };
  listeners.click({ target: { tagName: "SPAN", parentNode: link } });
  assert.equal(msgs().at(-1).t, "call");
  assert.ok(!JSON.stringify(msgs()).includes("01012345678"));   // 번호는 안 보냄
  const form = { tagName: "FORM", getAttribute: () => "", id: "", className: "", querySelector: () => null, querySelectorAll: () => [1, 2, 3] };
  listeners.submit({ target: form });
  assert.equal(msgs().at(-1).t, "form");
  const search = { ...form, querySelectorAll: () => [1] };   // 칸 하나짜리(검색창)는 신청서가 아님
  const n = sent.length;
  listeners.submit({ target: search });
  assert.equal(sent.length, n);
  sandbox.ytct("buy", 39000);
  assert.deepEqual([msgs().at(-1).t, msgs().at(-1).val], ["buy", 39000]);
});

test("우리가 만든 랜딩페이지에 연결하면 그 홈페이지에 코드가 자동으로 붙는다 (관리 화면은 제외)", async () => {
  const before = await (await f("/t/land")).text();
  assert.ok(!before.includes("/ct/"));
  const r = await postForm("/super/ads/client/555/track", { org: "land" });
  assert.equal(r.status, 303);
  const after = await (await f("/t/land")).text();
  assert.ok(after.includes(`<script src="/ct/${key}.js" async></script>`));
  const bad = await postForm("/super/ads/client/555/track", { org: "nope-org" });
  assert.match(decodeURIComponent(bad.headers.get("location") || ""), /찾지 못했습니다/);
});

test("문의 수로만 판단하는 계정은 자동 운영이 광고를 끄지 않는다 · 콘솔 준비 단계는 우리 코드로도 통과", async () => {
  assert.equal(A.stopPlan({ mode: "leads", items: [{ id: "nkw-1", verdict: "중단 검토", cost: 1000 }] }).plan.length, 0);
  const c = await A.getClient(env.DB, "555");
  assert.equal(A.readinessOf(c).steps.find((s) => s.key === "track").ok, true);
  assert.ok(!A.risksOf({ ...c, last_mode: "efficiency" }).some((r) => r.key === "notrack"));
});

test("추적을 끄면 열쇠가 사라지고 스크립트도 더는 안 내려간다", async () => {
  await postForm("/super/ads/client/555/track", { op: "off" });
  assert.equal((await A.getClient(env.DB, "555")).track_key, "");
  assert.equal((await f(`/ct/${key}.js`)).status, 404);
  assert.ok(!(await (await f("/t/land")).text()).includes("/ct/"));
});

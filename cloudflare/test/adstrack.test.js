// 문의 추적, 고객 홈페이지 코드 · 신호 받기 · 키워드별 문의 요약 · 우리 랜딩페이지 자동 탑재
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
  await beacon({ k: "ctwrongkey12345", v: vid, t: "call" });   // 틀린 열쇠, 똑같이 204, 기록 없음
  const day = A.kstToday();
  const s = await T.leadSummary(env.DB, "555", day, day);
  assert.equal(s.total.adVisits, 1);
  assert.equal(s.total.adLeads, 1);       // 전화 → 신청서: 같은 손님의 하루 문의는 한 건
  assert.equal(s.total.otherLeads, 1);
  assert.equal(s.total.naverLeads, 1);
  assert.equal(s.total.leads, 3);
  assert.equal(s.total.value, 45000);
  const kw = s.keywords.find((k) => k.id === "nkw-1");
  assert.deepEqual([kw.visits, kw.leads, kw.adgroupId, kw.name], [1, 1, "grp-9", "신촌 만화카페"]);
  assert.ok(!s.keywords.some((k) => k.id === "nkw-FAKE"));
  assert.deepEqual(s.queries[0], { q: "신촌만화카페 추천", adgroupId: "grp-9", visits: 1, leads: 1 });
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
  assert.equal(j.total.adLeads, 1);
  assert.equal((await f(`/ads/api/leads/555?since=${day}&until=${day}`)).status, 401);
  assert.equal((await f(`/ads/api/leads/555?since=x&until=${day}`, { headers: { authorization: `Bearer ${syncToken}` } })).status, 400);
});

test("고객 홈페이지에서 코드가 하는 일, 광고 꼬리표를 읽고, 전화 · 신청서를 알아봄 (개인정보는 안 보냄)", async () => {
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
  assert.deepEqual(msgs()[0].a, { s: "ad", kid: "nkw-7", gid: "grp-3", kw: "만화", q: "신촌", dv: "p" });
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

// ── 계약 표시 · 문의 가치 · 주간 성적표 · 누락 경보 · 새 문의 알림
test("사장님이 문의에 '계약됨(금액)'을 표시하면 자동 실행이 받는 요약에 계약 기록이 실린다", async () => {
  await A.syncClients(env.DB, [{ id: "777", name: "법률사무소" }]);
  await postForm("/super/ads/client/777/track", { lead_value: "0", lead_alert_set: "1", lead_alert: "1" });
  const c = await A.getClient(env.DB, "777");
  assert.equal(c.lead_alert, 1);
  const k = c.track_key;
  for (const [vid, kid] of [["w1aaaaaa", "nkw-a"], ["w2aaaaaa", "nkw-a"], ["w3aaaaaa", "nkw-b"]]) {
    await T.collect(env.DB, { k, v: vid, t: "visit", a: { s: "ad", kid, gid: "grp-1", kw: kid, q: "이혼 변호사" } }, "5.5.5." + vid.length);
    await T.collect(env.DB, { k, v: vid, t: "form" }, "5.5.5." + vid.length);
  }
  const list = await T.leadList(env.DB, "777");
  assert.equal(list.length, 3);
  // 고객 링크로 표시 (같은 사이트에서 보낸 폼 + CSRF)
  const page = await (await f(`/ads/r/${c.token}`)).text();
  assert.match(page, /"leadTracking":true/);
  const csrf = (/"csrf":"([^"]+)"/.exec(page) || [])[1];
  const jar = ""; // 고객 링크는 로그인 없이, CSRF 씨앗 쿠키만
  const g = await f(`/ads/r/${c.token}`); const seed = (g.headers.getSetCookie?.() || []).map((x) => x.split(";")[0]).join("; ");
  const token = (/"csrf":"([^"]+)"/.exec(await g.text()) || [])[1] || csrf;
  const mark = (id, outcome, amount = "") => f(`/ads/r/${c.token}/leads/${id}`, { method: "POST", headers: { cookie: seed || jar, origin: BASE, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ _csrf: token, outcome, amount }) });
  const wonRow = list.find((l) => l.kw === "nkw-b");
  const r = await mark(wonRow.id, "won", "3,000,000원");
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true, outcome: "won", won: 3000000 });
  await mark(list.find((l) => l.kw === "nkw-a").id, "lost");
  assert.equal((await mark("999999", "won")).status, 400);
  const day = A.kstToday();
  // 최근 2주 문의는 아직 계약이 안 끝났을 수 있어 빼고 셈
  assert.equal((await T.winsSummary(env.DB, "777", day)).leads, 0);
  const old = new Date(Date.parse(day + "T00:00:00Z") - 20 * 86400000).toISOString().slice(0, 10);
  await D.run(env.DB, "UPDATE ads_track SET day=? WHERE customer_id='777'", old);
  const w = await T.winsSummary(env.DB, "777", day);
  await D.run(env.DB, "UPDATE ads_track SET day=? WHERE customer_id='777'", day);
  assert.deepEqual([w.leads, w.won, w.value, w.marked, w.priced], [3, 1, 3000000, 2, 1]);
  assert.deepEqual(w.keywords["nkw-b"], { leads: 1, marked: 1, won: 1, priced: 1, value: 3000000 });
  const api = await (await f(`/ads/api/leads/777?since=${day}&until=${day}`, { headers: { authorization: `Bearer ${syncToken}` } })).json();
  assert.equal(api.total.adLeads, 3);
  assert.equal(api.queries[0].adgroupId, "grp-1");
  // 표시를 하나도 안 한 계정은 '계약 0' 이 아니라 '모름'
  assert.equal((await T.winsSummary(env.DB, "555", day)).leads, 0);
});

test("주간 성적표, 주마다 광고비 · 광고 문의 · 문의당 비용 · 계약", async () => {
  const day = A.kstToday();
  await D.run(env.DB, "INSERT INTO ads_history (customer_id, date, cost, profit) VALUES ('777', ?, 90000, 0)", day);
  const lastWeek = new Date(Date.parse(day + "T00:00:00Z") - 7 * 86400000).toISOString().slice(0, 10);
  await D.run(env.DB, "INSERT INTO ads_history (customer_id, date, cost, profit) VALUES ('777', ?, 50000, 0)", lastWeek);
  const rows = await T.weeklyScore(env.DB, "777");
  assert.equal(rows.length, 8);
  const cur = rows.at(-1);
  assert.equal(cur.partial, true);
  assert.deepEqual([cur.cost, cur.adLeads, cur.cpl, cur.won, cur.wonValue], [90000, 3, 30000, 1, 3000000]);
  assert.equal(rows.at(-2).cost, 50000);
  assert.ok(rows[0].week < rows.at(-1).week);
  const page = await (await f(`/ads/r/${(await A.getClient(env.DB, "777")).token}`)).text();
  assert.match(page, /"weekly":\[/);
});

test("새 문의가 오면 사장님 메일로 바로 알림 (켠 고객만 · 처음 한 번만)", async () => {
  const sent = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (u, init) => { if (String(u).includes("resend")) { sent.push(JSON.parse(init.body)); return new Response("{}", { status: 200 }); } return realFetch(u, init); };
  try {
    await D.run(env.DB, "UPDATE ads_clients SET email='ceo@law.kr' WHERE customer_id='777'");
    const k = (await A.getClient(env.DB, "777")).track_key;
    const mailEnv = { RESEND_API_KEY: "re_x", MAIL_FROM: "a@b.kr" };
    await T.collect(env.DB, { k, v: "w4aaaaaa", t: "visit", a: { s: "ad", kid: "nkw-c", kw: "상속 변호사", q: "상속 변호사 비용" } }, "6.6.6.6");
    await T.collect(env.DB, { k, v: "w4aaaaaa", t: "call" }, "6.6.6.6", Date.now(), { env: mailEnv, origin: "https://ex.kr" });
    await T.collect(env.DB, { k, v: "w4aaaaaa", t: "call" }, "6.6.6.6", Date.now(), { env: mailEnv, origin: "https://ex.kr" });   // 같은 행동 두 번 → 메일 한 번
    assert.equal(sent.length, 1);
    assert.deepEqual(sent[0].to, ["ceo@law.kr"]);
    assert.match(sent[0].subject, /전화 버튼/);
    assert.match(sent[0].html, /상속 변호사/);
    // 광고로 온 게 아닌 문의 · 알림 끈 고객은 안 보냄
    await T.collect(env.DB, { k, v: "nonad0001", t: "form" }, "6.6.6.6", Date.now(), { env: mailEnv });
    await D.run(env.DB, "UPDATE ads_clients SET lead_alert=0 WHERE customer_id='777'");
    await T.collect(env.DB, { k, v: "w4aaaaaa", t: "form" }, "6.6.6.6", Date.now(), { env: mailEnv });
    assert.equal(sent.length, 1);
  } finally { globalThis.fetch = realFetch; }
});

test("리포트 누락 경보, 12:30 이 지나도 오늘 받아야 할 고객이 못 받았으면 운영사에게 하루 한 번", async () => {
  const { watchReports, MISSING_KEY } = await import("../src/adsKick.js");
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, frequency='daily', sent_on='', last_at='' WHERE 1");
  await D.run(env.DB, "UPDATE ads_clients SET last_at='2026-11-30T00:00:00Z' WHERE customer_id IN ('555','777')");   // 리포트를 받아 본 고객만 셈
  const noon = Date.parse(A.kstToday() + "T03:40:00Z");   // 12:40 KST
  assert.equal((await watchReports(env, Date.parse(A.kstToday() + "T02:00:00Z"))).skipped, "early");
  const mails = [];
  const r = await watchReports(env, noon, async (m) => { mails.push(m); return { sent: true }; });
  assert.equal(r.missing, 2);
  assert.match(r.cause, /한 번도 오지 않았습니다/);
  assert.equal(mails.length, 1);
  assert.match(mails[0].subject, /2곳/);
  assert.equal((await watchReports(env, noon + 600000, async () => ({ sent: true }))).skipped, "done");
  const page = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
  assert.match(page, /오늘 리포트 누락/);
  // 메일 설정이 없는 실제 사이트: 실행 키가 있으면 보낼 편지함으로, 둘 다 없으면 보냈다고 하지 않음
  await D.setSetting(env.DB, MISSING_KEY, "");
  assert.equal((await watchReports({ DB: env.DB }, noon)).mailed, 0);
  await D.setSetting(env.DB, MISSING_KEY, "");
  assert.equal((await watchReports({ DB: env.DB, GITHUB_ACTIONS_TOKEN: "ghp_x" }, noon)).mailed, 1);
  const box = await D.all(env.DB, "SELECT kind, subject, html FROM ads_outbox");
  assert.equal(box.length, 1); assert.equal(box[0].kind, "ops"); assert.match(box[0].subject, /2곳/);
  await D.run(env.DB, "DELETE FROM ads_outbox");
  // 다 받은 날은 조용
  await D.setSetting(env.DB, MISSING_KEY, "");
  await D.run(env.DB, "UPDATE ads_clients SET sent_on=? WHERE enabled=1", A.kstToday());
  const ok = await watchReports(env, noon, async () => { throw new Error("보내면 안 됨"); });
  assert.equal(ok.missing, 0);
});

test("시간대 · 기기별 문의, 계약 표시 안 한 문의 수가 자동 실행 요약에 실린다 · 월간 보고서에 문의 성과", async () => {
  await A.syncClients(env.DB, [{ id: "888", name: "치과" }]);
  await postForm("/super/ads/client/888/track", { lead_value: "0" });
  const c = await A.getClient(env.DB, "888");
  const k = c.track_key;
  const at = (h) => Date.parse(A.kstToday() + "T00:00:00Z") + (h - 9) * 3600000 + 60000;   // KST h 시
  await T.collect(env.DB, { k, v: "dv1aaaaa", t: "visit", a: { s: "ad", kid: "nkw-1", dv: "m" } }, "7.7.7.1", at(10));
  await T.collect(env.DB, { k, v: "dv1aaaaa", t: "call" }, "7.7.7.1", at(10));
  await T.collect(env.DB, { k, v: "dv2aaaaa", t: "visit", a: { s: "ad", kid: "nkw-1", dv: "p" } }, "7.7.7.2", at(21));
  await T.collect(env.DB, { k, v: "dv2aaaaa", t: "form" }, "7.7.7.2", at(21));
  const day = A.kstToday();
  const s = await T.leadSummary(env.DB, "888", day, day);
  assert.equal(s.byHour.length, 24);
  assert.equal(s.byHour[10], 1);
  assert.equal(s.byHour[21], 1);
  assert.deepEqual(s.byDevice, { m: { visits: 1, leads: 1 }, p: { visits: 1, leads: 1 } });
  assert.equal(s.unmarked, 2);
  // 월간 보고서 화면, 그 달 광고 문의 · 문의당 비용
  const ym = day.slice(0, 7);
  await D.run(env.DB, "INSERT INTO ads_monthly (customer_id, month, json) VALUES ('888', ?, ?)", ym,
    JSON.stringify({ month: ym, mode: "leads", totals: { cost: 50000, clk: 100 }, client: { name: "치과" }, period: { since: ym + "-01", until: day }, settings: { margin: 25 } }));
  const page = await (await f(`/ads/r/${c.token}/m/${ym}`)).text();
  assert.match(page, /광고로 온 문의/);
  assert.match(page, /25,000원/);    // 50,000원 ÷ 2건
  assert.doesNotMatch(page, /광고로 실제 남은 돈/);
});

test("검토 반영, 가짜 문의 막기 · 같은 날 광고 방문이 출처 · 다른 주소에서 온 같은 날 문의는 키워드에 안 붙임", async () => {
  await A.syncClients(env.DB, [{ id: "999", name: "학원" }]);
  await postForm("/super/ads/client/999/track", { lead_value: "0" });
  const k = (await A.getClient(env.DB, "999")).track_key;
  const day = A.kstToday();
  // 자연 검색으로 먼저 왔다가 광고로 다시 오면 광고가 출처
  await T.collect(env.DB, { k, v: "re1aaaaa", t: "visit", a: { s: "naver" } }, "8.8.8.1");
  await T.collect(env.DB, { k, v: "re1aaaaa", t: "visit", a: { s: "ad", kid: "nkw-9", kw: "수학학원" } }, "8.8.8.1");
  await T.collect(env.DB, { k, v: "re1aaaaa", t: "form" }, "8.8.8.1");
  await T.collect(env.DB, { k, v: "re1aaaaa", t: "done" }, "8.8.8.1");            // 신청 → 완료 페이지: 한 건
  // 남이 열쇠와 방문 번호를 알아도 다른 주소에서 보낸 같은 날 문의는 키워드에 안 붙음
  await T.collect(env.DB, { k, v: "re2aaaaa", t: "visit", a: { s: "ad", kid: "nkw-9" } }, "8.8.8.2");
  await T.collect(env.DB, { k, v: "re2aaaaa", t: "call" }, "9.9.9.99");
  // 한 주소에서 하루 문의 3건까지
  for (let i = 0; i < 6; i++) {
    await T.collect(env.DB, { k, v: "fl" + i + "aaaaa", t: "visit", a: { s: "ad", kid: "nkw-junk" } }, "2001:db8:1:1::" + i);   // IPv6 끝자리만 바꿔도 같은 주소
    await T.collect(env.DB, { k, v: "fl" + i + "aaaaa", t: "buy", val: 99000000 }, "2001:db8:1:1::" + i);
  }
  const s = await T.leadSummary(env.DB, "999", day, day);
  const kw = Object.fromEntries(s.keywords.map((x) => [x.id, x]));
  assert.equal(kw["nkw-9"].leads, 1);
  assert.equal(kw["nkw-9"].visits, 2);
  assert.equal(kw["nkw-junk"].leads, 3);
  assert.equal(s.total.otherLeads, 1);
  assert.equal(T.ipKey("2001:db8:1:1:aaaa::1"), "2001:db8:1:1");
});

test("ads. 로 시작하는 주소(ads.ur-team.com)의 첫 화면은 광고 리포트 소개로", async () => {
  const r = await worker.fetch(new Request("https://ads.ur-team.com/", { redirect: "manual" }), env, { waitUntil() {}, passThroughOnException() {} });
  assert.equal(r.status, 302);
  assert.equal(r.headers.get("location"), "/ads");
  const other = await f("/");
  assert.notEqual(other.headers.get("location"), "/ads");
});

test("추적 코드는 이 서비스에 바로 닿는 주소(workers.dev)로, 회사 사이트를 거치는 주소로 콘솔을 열어도", async () => {
  await worker.fetch(new Request("https://website.example.workers.dev/ads"), env, { waitUntil() {}, passThroughOnException() {} });
  assert.equal(await T.trackOrigin(env.DB, "x"), "https://website.example.workers.dev");
  // 다른 워커(회사 사이트)를 거쳐 온 workers.dev 요청은 기억하지 않음
  await T.rememberDirect(env.DB, new URL("https://other.example.workers.dev/"), new Request("https://other.example.workers.dev/", { headers: { "cf-worker": "ur-team.com" } }));
  assert.equal(await T.trackOrigin(env.DB, "x"), "https://website.example.workers.dev");
  await postForm("/super/ads/client/999/track", { lead_value: "0" });
  const page = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
  assert.match(page, /https:\/\/website\.example\.workers\.dev\/ct\//);
});

test("예시 리포트는 로그인 없이 열리고 저장 단추가 없다", async () => {
  const r = await f("/ads/demo");
  assert.equal(r.status, 200);
  const h = await r.text();
  assert.match(h, /"demo":true/);
  assert.match(h, /"base":""/);
  assert.match(h, /예시 생활용품점/);
});

test("사장님이 고객 링크의 설정 화면에서 추적 코드를 직접 받고, 문의 가치 · 새 문의 메일을 정한다", async () => {
  await A.syncClients(env.DB, [{ id: "1212", name: "꽃집" }]);
  const c = await A.getClient(env.DB, "1212");
  const g = await f(`/ads/r/${c.token}/setup`);
  const seed = (g.headers.getSetCookie?.() || []).map((x) => x.split(";")[0]).join("; ");
  const h = await g.text();
  assert.match(h, /추적 코드 받기/);
  const csrf = (/name="_csrf" value="([^"]+)"/.exec(h) || [])[1];
  const post = (body) => f(`/ads/r/${c.token}/track`, { method: "POST", headers: { cookie: seed, origin: BASE, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ _csrf: csrf, ...body }) });
  assert.equal((await post({ lead_value: "1" })).status, 303);            // 코드 없이 저장 → 안내만
  assert.equal((await A.getClient(env.DB, "1212")).lead_value, 0);
  await post({ op: "create" });
  const key = (await A.getClient(env.DB, "1212")).track_key;
  assert.match(key, T.TRACK_KEY_RE);
  const page = await (await f(`/ads/r/${c.token}/setup`)).text();
  assert.ok(page.includes(`/ct/${key}.js`));
  assert.match(page, /ads-console\.js/);
  await post({ lead_value: "50,000", done: "/thanks", lead_alert: "1" });
  const after = await A.getClient(env.DB, "1212");
  assert.deepEqual([after.lead_value, after.track_done, after.lead_alert], [50000, "/thanks", 1]);
  await post({ op: "create" });                                          // 두 번 눌러도 열쇠는 그대로
  assert.equal((await A.getClient(env.DB, "1212")).track_key, key);
});

test("빠른 시작, 여러 고객의 받을 메일 · 마진 · 발송을 한 번에 (메일 없는 곳은 켜지 않음)", async () => {
  await A.syncClients(env.DB, [{ id: "3001", name: "큰가게" }, { id: "3002", name: "작은가게" }]);
  for (const [id, cost] of [["3001", 900000], ["3002", 100000]])
    await D.run(env.DB, "UPDATE ads_clients SET enabled=0, last_at='2026-11-30T00:00:00Z', last_cost=?, email='' WHERE customer_id=?", cost, id);
  const page = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
  assert.match(page, /빠른 시작/);
  assert.ok(page.indexOf("큰가게") < page.indexOf("작은가게"));
  const r = await postForm("/super/ads/quick-start", { id: "3001", email_3001: "big@shop.kr", margin_3001: "35", on_3001: "1", confirmed: "1" });
  assert.equal(r.status, 303);
  const big = await A.getClient(env.DB, "3001");
  assert.deepEqual([big.enabled, big.email, big.margin, big.margin_confirmed], [1, "big@shop.kr", 35, 1]);
  assert.ok(big.started_at);
  const r2 = await postForm("/super/ads/quick-start", { id: "3002", email_3002: "", margin_3002: "20", on_3002: "1" });
  assert.match(decodeURIComponent(r2.headers.get("location") || ""), /받을 메일이 없어 켜지 않은 곳: 작은가게/);
  const small = await A.getClient(env.DB, "3002");
  assert.deepEqual([small.enabled, small.margin, small.margin_confirmed], [0, 20, 0]);
});

test("반복 클릭 의심, 같은 주소에서 하루 광고 방문 3번 이상 · 그날 문의 0", async () => {
  await A.syncClients(env.DB, [{ id: "4040", name: "치킨집" }]);
  await postForm("/super/ads/client/4040/track", { lead_value: "0" });
  const k = (await A.getClient(env.DB, "4040")).track_key;
  for (let i = 0; i < 4; i++) await T.collect(env.DB, { k, v: "bot" + i + "aaaaa", t: "visit", a: { s: "ad", kid: "nkw-1" } }, "66.66.66.66");
  for (let i = 0; i < 3; i++) await T.collect(env.DB, { k, v: "real" + i + "aaaa", t: "visit", a: { s: "ad", kid: "nkw-1" } }, "77.77.77.77");
  await T.collect(env.DB, { k, v: "real0aaaa", t: "call" }, "77.77.77.77");      // 이 주소는 문의를 했으니 의심 아님
  const day = A.kstToday();
  const s = await T.leadSummary(env.DB, "4040", day, day);
  assert.deepEqual([s.repeat.visits, s.repeat.sources, s.repeat.days], [4, 1, [day]]);
});

test("검토 반영, 빠른 시작 '확인함'은 손댄 줄만 · 미리보기 주소는 기억 안 함 · 고객이 문의 가치를 바꾸면 자동 운영 쉼", async () => {
  await A.syncClients(env.DB, [{ id: "5001", name: "가" }, { id: "5002", name: "나" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=0, margin=25, margin_confirmed=0, last_at='2026-11-30T00:00:00Z' WHERE customer_id IN ('5001','5002')");
  await postForm("/super/ads/quick-start", { id: "5001", email_5001: "a@a.kr", margin_5001: "25", on_5001: "1", confirmed: "1",
    email_5002: "", margin_5002: "25" });
  const res = await postForm("/super/ads/quick-start", { id: "5002", email_5002: "", margin_5002: "25", confirmed: "1" });
  assert.equal(res.status, 303);
  assert.equal((await A.getClient(env.DB, "5001")).margin_confirmed, 1);
  assert.equal((await A.getClient(env.DB, "5002")).margin_confirmed, 0);        // 켜지도 고치지도 않은 줄

  const before = await T.trackOrigin(env.DB, "x");
  await T.rememberDirect(env.DB, new URL("https://1a2b3c4d-website.example.workers.dev/"), new Request("https://1a2b3c4d-website.example.workers.dev/"));
  assert.equal(await T.trackOrigin(env.DB, "x"), before);

  const c = await A.getClient(env.DB, "1212");
  await D.run(env.DB, "UPDATE ads_clients SET margin_confirmed=1 WHERE customer_id='1212'");
  const g = await f(`/ads/r/${c.token}/setup`);
  const seed = (g.headers.getSetCookie?.() || []).map((x) => x.split(";")[0]).join("; ");
  const csrf = (/name="_csrf" value="([^"]+)"/.exec(await g.text()) || [])[1];
  const r = await f(`/ads/r/${c.token}/track`, { method: "POST", headers: { cookie: seed, origin: BASE, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ _csrf: csrf, lead_value: "5000", done: "/thanks", lead_alert: "1" }) });
  assert.match(decodeURIComponent(r.headers.get("location") || ""), /자동 운영은 쉽니다/);
  assert.equal((await A.getClient(env.DB, "1212")).margin_confirmed, 0);
});

test("운영 콘솔 '오늘 손볼 곳', 고객마다 가장 급한 한 가지", async () => {
  await A.syncClients(env.DB, [{ id: "6001", name: "손볼가게" }]);
  const rep = { generatedAt: "2026-12-01T07:00", totals: { cost: 500000 }, mode: "profit", alerts: [],
    items: [{ id: "nkw-1", name: "비싼키워드", verdict: "중단 검토", cost: 300000 }, { id: "nkw-2", name: "좋은키워드", verdict: "증액", cost: 100000, profit: 90000 }] };
  await A.saveReport(env.DB, "6001", rep, JSON.stringify(rep));
  const page = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
  assert.match(page, /오늘 손볼 곳/);
  assert.match(page, /&#39;비싼키워드&#39; 광고 끄기 검토/);
});

test("운영 콘솔: 실행 계획표 합계를 '할 일 효과'로 보이고, 자동 운영이 꺼진 고객은 '켜지 않아 놓치는 돈'에 모인다", async () => {
  const rep = { generatedAt: new Date().toISOString(), totals: { cost: 1000 },
    plan: [{ id: "neg", title: "제외", saveDay: 1000, firstSeen: "2026-11-01" }, { id: "up:k", title: "올림", gainDay: 500, clicksDay: 3 }] };
  await A.saveReport(env.DB, "555", rep, JSON.stringify(rep));
  const c = await A.getClient(env.DB, "555");
  assert.deepEqual([c.last_plan, c.last_plan_n], [45000, 2]);          // (1,000 + 500) × 30
  const page = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
  assert.match(page, /켜지 않아 놓치는 돈, 한 달 약 45,000원/);
  assert.match(page, /data-plan="45000"/);
  assert.match(page, /할 일 2개/);
});

test("전수 점검: 방문 신호도 고객당 하루 상한 · 주소 지문은 날짜 · 비밀값이 섞여 날마다 다름", async () => {
  let k = (await A.getClient(env.DB, "555")).track_key;
  if (!T.TRACK_KEY_RE.test(k || "")) { k = T.newTrackKey(); await D.run(env.DB, "UPDATE ads_clients SET track_key=? WHERE customer_id='555'", k); }
  const before = await D.first(env.DB, "SELECT COUNT(*) AS n FROM ads_track WHERE customer_id='555' AND type='visit'");
  await D.run(env.DB, "INSERT INTO ads_limits (k, day, n) VALUES (?, ?, ?) ON CONFLICT(k) DO UPDATE SET day=excluded.day, n=excluded.n",
    "ctv:555", new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10), T.CLIENT_VISITS_PER_DAY);
  const r = await T.collect(env.DB, { k, v: "capvisitor1", t: "visit", a: { s: "ad", kid: "nkw-1" } }, "9.9.9.9", Date.now(), { env });
  assert.equal(r.why, "quota");
  const after = await D.first(env.DB, "SELECT COUNT(*) AS n FROM ads_track WHERE customer_id='555' AND type='visit'");
  assert.equal(after.n, before.n);
  await D.run(env.DB, "DELETE FROM ads_limits WHERE k='ctv:555'");
  const day1 = Date.parse("2026-12-01T03:00:00Z"), day2 = Date.parse("2026-12-02T03:00:00Z");
  await T.collect(env.DB, { k, v: "hashvisitor1", t: "visit", a: { s: "ad", kid: "nkw-1" } }, "8.8.4.4", day1, { env });
  await T.collect(env.DB, { k, v: "hashvisitor2", t: "visit", a: { s: "ad", kid: "nkw-1" } }, "8.8.4.4", day2, { env });
  const rows = await D.all(env.DB, "SELECT iph FROM ads_track WHERE vid IN ('hashvisitor1','hashvisitor2') ORDER BY day");
  assert.equal(rows.length, 2);
  assert.notEqual(rows[0].iph, rows[1].iph);
});

test("이 고객만 지금 분석: 요청에 고객 번호가 실려 자동 실행이 그 고객만 돌림", async () => {
  const r = await postForm("/super/ads/run", { mode: "test", only: "555" });
  assert.equal(r.status, 303);
  const req = JSON.parse(await D.getSetting(env.DB, A.RUN_REQ_KEY));
  assert.equal(req.only, "555");
  const api = await (await f("/ads/api/run-request", { headers: { authorization: `Bearer ${syncToken}` } })).json();
  assert.equal(api.request.only, "555");
  const bad = await postForm("/super/ads/run", { mode: "test", only: "55; rm" });
  assert.equal(bad.status, 303);
  assert.equal(JSON.parse(await D.getSetting(env.DB, A.RUN_REQ_KEY)).only, undefined);     // 숫자가 아니면 버림 → 전체 실행
});

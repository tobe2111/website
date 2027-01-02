// 운영사 콘솔 → 구글 광고 (/super/gads): 계정 추가 → 리포트가 오면 제안 표 → 미리보기 (가상 리포트는 적용 안 됨)
// 실행: node --experimental-sqlite --test cloudflare/test/gadspage.test.js
import { test, before } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import * as A from "../src/ads.js";
import { hashPassword } from "../src/crypto.js";

const BASE = "http://localhost";
let env, jar, token;
const f = (p, init = {}) => worker.fetch(new Request(BASE + p, { redirect: "manual", ...init }), env, { waitUntil() {}, passThroughOnException() {} });
const jarOf = (r) => (r.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
const csrfIn = (h) => (/name="_csrf" value="([^"]+)"/.exec(h) || [])[1];
async function post(path, body) {
  const page = await (await f("/super/gads", { headers: { cookie: jar } })).text();
  return f(path, { method: "POST", headers: { cookie: jar, origin: BASE, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ _csrf: csrfIn(page) || "x", ...body }) });
}
const demoReport = {
  channel: "google", generatedAt: new Date().toISOString(), mode: "profit", account: { id: "123-456-7890", name: "가상", demo: true },
  period: { since: "2026-11-15", until: "2026-12-12", days: 28 }, breakEvenRoas: 2.857,
  totals: { cost: 1000000, sales: 4000000, realRoas: 4, profit: 400000 },
  campaigns: [{ name: "검색_일반", channelKo: "검색", biddingKo: "수동 입찰", cost: 500000, realRoas: 1.7, profit: -10000, verdict: "감액" }],
  insights: [{ title: "돈만 쓰는 검색어 1개", detail: "중고 텀블러" }], comment: ["- 요약 한 줄"],
  proposals: [{ id: "neg:102|중고 텀블러", op: "negative", label: "제외 키워드 등록", unit: "text", name: "중고 텀블러<b>",
    campaign: "검색_일반", target: { campaignId: "102", text: "중고 텀블러", match: "EXACT" }, before: "", after: "[중고 텀블러]", reason: "구매 0건" }],
};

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

test("로그인 안 하면 못 본다 · 운영사는 빈 화면에서 계정 추가 안내를 본다", async () => {
  assert.notEqual((await f("/super/gads")).status, 200);
  const page = await (await f("/super/gads", { headers: { cookie: jar } })).text();
  assert.match(page, /구글 계정 추가/);
  assert.match(page, /준비 0\/4/);
  assert.match(page, /class="is-next"><span class="ads-prep-n"[^>]*>1<\/span>\s*<div><b>구글 열쇠 넣기/, "열쇠가 없으면 첫 할 일");
  assert.match(page, /\/js\/gads\.js/);
  assert.ok(!/—/.test(page.replace(/<script[\s\S]*?<\/script>/g, "")), "화면에 긴 줄표를 쓰지 않는다");
});

test("계정 추가 → 리포트 올리기 → 제안 표 · 미리보기 (가상이라 적용은 거절)", async () => {
  assert.match((await post("/super/gads/account", { customer_id: "12345", name: "x" })).headers.get("location"), /err=1/);
  const add = await post("/super/gads/account", { customer_id: "123-456-7890", name: "가상몰", margin: "35" });
  assert.match(add.headers.get("location"), /msg=/);
  assert.doesNotMatch(add.headers.get("location"), /err=1/);
  const put = await f("/ads/api/gads/reports/1234567890", { method: "PUT", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(demoReport) });
  assert.equal(put.status, 200);
  const page = await (await f("/super/gads", { headers: { cookie: jar } })).text();
  assert.match(page, /승인 대기 제안/);
  assert.match(page, /data-gads-preview/);
  assert.match(page, /가상 데이터/);
  assert.ok(page.includes("중고 텀블러&lt;b&gt;"), "제안 이름은 이스케이프");
  const pv = await (await post("/super/gads/1234567890/apply", { proposal_id: "neg:102|중고 텀블러", preview: "1" })).json();
  assert.equal(pv.ok, true);
  assert.equal(pv.demo, true);
  const ap = await post("/super/gads/1234567890/apply", { proposal_id: "neg:102|중고 텀블러", expected: pv.expected });
  assert.equal(ap.status, 400);
  assert.match((await ap.json()).error, /가상/);
  // 다른 사이트에서 보낸 요청은 막음
  const page2 = await (await f("/super/gads", { headers: { cookie: jar } })).text();
  const cross = await f("/super/gads/1234567890/apply", { method: "POST", headers: { cookie: jar, origin: "https://evil.example", "sec-fetch-site": "cross-site", "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ _csrf: csrfIn(page2), proposal_id: "x", preview: "1" }) });
  assert.notEqual(cross.status, 200);
  // 설정 저장 · 빼기
  assert.doesNotMatch((await post("/super/gads/account/1234567890", { name: "새이름", margin: "40", managed: "1" })).headers.get("location"), /err=1/);
  const acc = await (await f("/ads/api/gads/accounts", { headers: { authorization: `Bearer ${token}` } })).json();
  assert.equal(acc.accounts[0].name, "새이름");
  assert.equal(acc.accounts[0].settings.margin, 40);
  await post("/super/gads/account/1234567890/delete", {});
  assert.equal((await (await f("/ads/api/gads/accounts", { headers: { authorization: `Bearer ${token}` } })).json()).accounts.length, 0);
});

test("연결 확인 버튼 · 열쇠가 없으면 그렇게 알려 줌 · 아침 점검에서 문제가 났으면 맨 위에 경고", async () => {
  const page = await (await f("/super/gads", { headers: { cookie: jar } })).text();
  assert.match(page, /data-gads-check/);
  assert.match(page, /id="gads-add"/);
  const r = await (await post("/super/gads/check", {})).json();
  assert.equal(r.ok, false);
  assert.match(r.steps[0].text, /열쇠가 없습니다/);
  const cross = await f("/super/gads/check", { method: "POST", headers: { cookie: jar, origin: "https://evil.example", "sec-fetch-site": "cross-site", "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ _csrf: csrfIn(page) }) });
  assert.notEqual(cross.status, 200);
  const G = await import("../src/googleAds.js");
  await D.setSetting(env.DB, G.GADS_WATCH_KEY, JSON.stringify({ date: "x", at: new Date().toISOString(), problems: ["구글 연결이 끊겼습니다: 시험<b>"] }));
  const warn = await (await f("/super/gads", { headers: { cookie: jar } })).text();
  assert.match(warn, /확인이 필요합니다/);
  assert.ok(warn.includes("시험&lt;b&gt;"));
  assert.ok(!/—/.test(warn.replace(/<script[\s\S]*?<\/script>/g, "")));
});

test("계정 추가는 열쇠가 없으면 초대 없이 저장만 하고 알려 줌 · 연결 초대 버튼 경로", async () => {
  const add = await post("/super/gads/account", { customer_id: "222-333-4444", name: "초대몰", margin: "30" });
  const loc = decodeURIComponent(add.headers.get("location"));
  assert.doesNotMatch(loc, /err=1/);
  assert.match(loc, /연결 초대는 보내지 못했습니다/);
  const inv = decodeURIComponent((await post("/super/gads/account/2223334444/invite", {})).headers.get("location"));
  assert.match(inv, /err=1/);
  assert.match(inv, /열쇠/);
  assert.match(decodeURIComponent((await post("/super/gads/account/9999999999/invite", {})).headers.get("location")), /없는 계정/);
  const page = await (await f("/super/gads", { headers: { cookie: jar } })).text();
  assert.match(page, /계정 추가 · 연결 초대/);
  assert.ok(!/—/.test(page.replace(/<script[\s\S]*?<\/script>/g, "")));
  await post("/super/gads/account/2223334444/delete", {});
});

test("적용 효과 표 · 바꾼 기록 API(연동 키로만)", async () => {
  await post("/super/gads/account", { customer_id: "222-333-4444", name: "효과몰", margin: "30" });
  const rep = { ...demoReport, account: { id: "222-333-4444", name: "효과몰" },
    effects: [{ actionId: 1, op: "bid_down", label: "입찰가 낮춤", name: "텀블러<i>", from: "700", to: "560", doneAt: "2026-12-01T01:00:00Z", days: 14,
      before: { cost: 182000, sales: 210000, profit: -119000 }, after: { cost: 121000, sales: 205000, profit: -59500 }, verdict: "좋아짐" },
    { actionId: 2, op: "negative", label: "제외 키워드 등록", name: "중고", from: "", to: "[중고]", doneAt: "2026-12-01T01:00:00Z", days: 14,
      before: { cost: 41000, sales: 0, profit: -41000 }, after: { cost: 0, sales: 0, profit: 0 }, verdict: "좋아짐" }],
    effectsSummary: { measured: 2, better: 2, worse: 0, profitGain: 59500, negSaved: 41000 } };
  const put = await f("/ads/api/gads/reports/2223334444", { method: "PUT", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(rep) });
  assert.equal(put.status, 200);
  const page = await (await f("/super/gads", { headers: { cookie: jar } })).text();
  assert.match(page, /적용 효과/);
  assert.match(page, /좋아짐 2건/);
  assert.match(page, /\+59,500원/);
  assert.match(page, /아낀 광고비 41,000원/);
  assert.ok(page.includes("텀블러&lt;i&gt;"));
  assert.equal((await f("/ads/api/gads/actions/2223334444")).status, 401);
  const acts = await (await f("/ads/api/gads/actions/2223334444", { headers: { authorization: `Bearer ${token}` } })).json();
  assert.deepEqual(acts.actions, []);
  assert.equal((await f("/ads/api/gads/actions/9998887777", { headers: { authorization: `Bearer ${token}` } })).status, 404);
});

test("주간 요약 메일: 설정 칸에 받을 이메일 · 미리보기는 운영사만 보고 보내지 않는다", async () => {
  await post("/super/gads/account", { customer_id: "123-456-7890", name: "가상몰", margin: "35" });
  assert.equal((await f("/super/gads/1234567890/weekly", { headers: { cookie: jar } })).status, 303);   // 리포트 전엔 안내만
  await f("/ads/api/gads/reports/1234567890", { method: "PUT", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(demoReport) });
  const page = await (await f("/super/gads", { headers: { cookie: jar } })).text();
  assert.match(page, /name="report_email"/);
  assert.match(page, /\/super\/gads\/1234567890\/weekly/);
  assert.equal((await f("/super/gads/1234567890/weekly")).status >= 300, true);       // 로그인 안 하면 못 봄
  const pv = await f("/super/gads/1234567890/weekly", { headers: { cookie: jar } });
  assert.equal(pv.status, 200);
  const h = await pv.text();
  assert.match(h, /구글 광고 주간 요약/);
  assert.match(h, /받을 이메일을 아직 넣지 않아/);
  assert.ok(!/—/.test(h));
  await post("/super/gads/account/1234567890/delete", {});
});

test("나빠진 변경 옆에는 바로 되돌리기 (아직 반영된 것만)", async () => {
  const { effectsBlock } = await import("../src/gadsPages.js");
  const now = new Date().toISOString();
  const report = { effects: [
    { actionId: 7, op: "bid_up", name: "a", from: "500", to: "600", doneAt: now, days: 7, before: {}, after: {}, verdict: "나빠짐" },
    { actionId: 8, op: "bid_up", name: "b", from: "500", to: "600", doneAt: now, days: 7, before: {}, after: {}, verdict: "나빠짐" },
    { actionId: 9, op: "bid_down", name: "c", from: "600", to: "500", doneAt: now, days: 7, before: {}, after: {}, verdict: "좋아짐" }] };
  const actions = [{ id: 7, status: "applied", done_at: now }, { id: 8, status: "undone", done_at: now }, { id: 9, status: "applied", done_at: now }];
  const h = effectsBlock(report, { cid: "1234567890", csrf: "tok", actions });
  assert.equal((h.match(/\/undo\//g) || []).length, 1);
  assert.match(h, /\/super\/gads\/1234567890\/undo\/7"/);
  assert.match(effectsBlock({ ...report, effects: report.effects.map((e) => ({ ...e, days: 9, halted: 5 })) }), /앞뒤 9일씩 · 쉰 5일 빼고/);
  assert.equal((effectsBlock(report).match(/\/undo\//g) || []).length, 0);
});

test("적용 효과: 시장 보정한 이익 차이와 '계정 전체 매출 +N%' 안내", async () => {
  const { effectsBlock } = await import("../src/gadsPages.js");
  const now = new Date().toISOString();
  const h = effectsBlock({ effects: [
    { actionId: 1, op: "budget_up", name: "a", from: "10000", to: "12000", doneAt: now, days: 14,
      before: { cost: 50000, sales: 100000, profit: -10000 }, after: { cost: 50000, sales: 140000, profit: 6000 },
      gain: -4440, market: { used: true, sales: 1.511, cost: 1.1, clk: 1 }, verdict: "비슷" }] });
  assert.match(h, /−4,440/);
  assert.match(h, /계정 전체 매출 \+51% 만큼 빼고 봄/);
});

test("구글 리포트 이상 신호: 맨 위에 경고, 늘리는 제안을 쉰 건수 · 글자는 이스케이프", async () => {
  const { alertsBlock } = await import("../src/gadsPages.js");
  assert.equal(alertsBlock({}), "");
  assert.equal(alertsBlock({ alerts: [] }), "");
  const h = alertsBlock({ heldGrow: 3, alerts: [{ type: "spike", level: "높음", title: "어제 광고비가 평소의 3.0배", detail: "<b>확인</b>" }] });
  assert.match(h, /ads-alerts/);
  assert.match(h, /평소의 3\.0배/);
  assert.match(h, /늘리는 제안 3건/);
  assert.doesNotMatch(h, /<b>확인<\/b>/);
  assert.doesNotMatch(h, /—/);
});

test("처음 세팅안 블록: 키워드 · 문구 · [구글에 만들기], 연습용 · 홈페이지 없음 · 이미 만듦은 버튼 대신 안내", async () => {
  const { setupBlock } = await import("../src/gadsPages.js");
  const a = { customer_id: "1234567890" };
  const plan = { url: "https://ex.com", budget: 50000, estDaily: 42000, keywordCount: 1, note: "어림값입니다.",
    groups: [{ name: "지역 <키워드>", estDaily: 30000, headlines: ["강남 치과", "치과", "치과 상담"], descriptions: ["설명 하나", "설명 둘"], keywords: [{ keyword: "강남 치과", bid: 2200 }] }] };
  assert.equal(setupBlock(a, {}, "t"), "");
  const h = setupBlock(a, { setupPlan: plan }, "tok");
  assert.match(h, /처음 세팅안/);
  assert.match(h, /강남 치과/);
  assert.match(h, /2,200원/);
  assert.match(h, /지역 &lt;키워드&gt;/);
  assert.match(h, /\/super\/gads\/1234567890\/setup/);
  assert.match(h, /꺼진 상태/);
  assert.doesNotMatch(h, /—/);
  assert.doesNotMatch(setupBlock(a, { setupPlan: plan, account: { demo: true } }, "t"), /\/setup"/);
  assert.match(setupBlock(a, { setupPlan: { ...plan, url: "" } }, "t"), /홈페이지 주소가 없어/);
  assert.match(setupBlock(a, { setupPlan: plan }, "t", true), /이미|만들었습니다/);
  assert.match(setupBlock(a, { setupPlan: { groups: [], note: "찾지 못했습니다" } }, "t"), /찾지 못했습니다/);
});

test("처음 세팅안 화면: 요청 칸 저장 · 세팅안 표 · 만든 기록에 켜기 · 지우기 · 만들기 요청(가상이라 거절)", async () => {
  await post("/super/gads/account", { customer_id: "222-333-4444", name: "새치과", margin: "35" });
  assert.doesNotMatch((await post("/super/gads/account/2223334444", { name: "새치과", margin: "35", setup_business: "치과", setup_region: "강남", setup_url: "https://ex.com" }))
    .headers.get("location"), /err=1/);
  const plan = { url: "https://ex.com", budget: 50000, estDaily: 42000, keywordCount: 1, note: "",
    groups: [{ name: "지역 키워드", estDaily: 30000, headlines: ["강남 치과", "치과", "치과 상담"], descriptions: ["설명 하나", "설명 둘"], keywords: [{ keyword: "강남 치과", bid: 2200 }] }] };
  const rep = { ...demoReport, account: { id: "222-333-4444", name: "새치과", demo: true }, proposals: [], setupPlan: plan };
  assert.equal((await f("/ads/api/gads/reports/2223334444", { method: "PUT", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(rep) })).status, 200);
  await env.DB.prepare("INSERT INTO gads_actions (customer_id, proposal_id, item_key, op, name, target, before_v, after_v, resource, status, by_name, done_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)")
    .bind("2223334444", "setup:old", "setup:x", "setup", "치과 검색 (세팅안)", JSON.stringify({ groups: 1, keywords: 1 }), "", "PAUSED", "customers/2223334444/campaigns/88", "applied", "운영자", new Date().toISOString()).run();
  const page = await (await f("/super/gads", { headers: { cookie: jar } })).text();
  assert.match(page, /처음 세팅안/);
  assert.match(page, /name="setup_business" value="치과"/);
  assert.match(page, /강남 치과/);
  assert.match(page, /처음 세팅 만듦/);
  assert.match(page, /\/super\/gads\/2223334444\/setup\/\d+\/enable/);
  assert.match(page, /광고그룹 1개 · 키워드 1개 · 꺼짐/);
  assert.ok(!/—/.test(page.replace(/<script[\s\S]*?<\/script>/g, "")));
  const r = await post("/super/gads/2223334444/setup", {});
  assert.match(decodeURIComponent(r.headers.get("location")), /연습용/);
  await env.DB.prepare("DELETE FROM gads_actions WHERE customer_id='2223334444'").run();
});

test("구매 추적 점검표: 계정을 고르면 리포트의 구매 전환 상태 + 홈페이지 태그를 함께 본다", async () => {
  assert.notEqual((await f("/super/track")).status, 200);
  const empty = await (await f("/super/track", { headers: { cookie: jar } })).text();
  assert.match(empty, /점검<\/button>/);
  assert.match(empty, /주소를 넣거나/);
  await post("/super/gads/account", { customer_id: "123-456-7890", name: "가상몰", margin: "35" });
  const rep = { ...demoReport, conversionSetup: { status: "silent", purchase: 1, recent: 0, title: "구매 전환은 있는데 최근 30일 동안 한 건도 잡히지 않았습니다", actions: [] } };
  await f("/ads/api/gads/reports/1234567890", { method: "PUT", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(rep) });
  const real = globalThis.fetch;
  const seen = [];
  globalThis.fetch = async (u, init) => {
    const s = String(u && u.url ? u.url : u);
    if (s.startsWith("https://shop.example.com")) { seen.push(s); return new Response("<html><script src='https://www.googletagmanager.com/gtag/js?id=AW-555'></script>AW-5550001<script src='https://www.googletagmanager.com/gtm.js?id=GTM-AB12CD'></script></html>", { status: 200 }); }
    if (s.startsWith("https://www.googletagmanager.com/gtm.js")) { seen.push(s); return new Response('var data={"x":"fbq(\\"init\\",\\"112233445566\\")"}', { status: 200 }); }
    return real(u, init);
  };
  try {
    const page = await (await f("/super/track?url=shop.example.com&gads=1234567890", { headers: { cookie: jar } })).text();
    assert.deepEqual(seen, ["https://shop.example.com/", "https://www.googletagmanager.com/gtm.js?id=GTM-AB12CD"]);
    assert.match(page, /GTM-AB12CD 안쪽까지 읽음/);
    assert.match(page, /112233445566 \(태그 관리자 안\)/);
    assert.match(page, /AW-5550001/);
    assert.match(page, /최근 30일 동안 한 건도/);
    assert.match(page, /고칠 것 \d+개/);
    assert.match(page, /메타 픽셀/);
    assert.ok(!/—/.test(page.replace(/<script[\s\S]*?<\/script>/g, "")));
    // 주소를 안 넣어도 리포트의 '광고를 누르면 열리는 주소'를 읽는다. 칸에는 값으로 넣지 않아 다음 고객에게 섞이지 않는다
    seen.length = 0;
    await f("/ads/api/gads/reports/1234567890", { method: "PUT", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ ...rep, landing: [{ url: "javascript:x" }, { url: "https://shop.example.com/land?a=1", cost: 5 }] }) });
    const autoPage = await (await f("/super/track?gads=1234567890", { headers: { cookie: jar } })).text();
    assert.equal(seen[0], "https://shop.example.com/land?a=1");
    assert.match(autoPage, /자동으로 가져왔습니다/);
    assert.match(autoPage, /고객에게 보낼 문구 복사/);
    assert.match(autoPage, /name="url" value="" placeholder="https:\/\/shop\.example\.com\/land/);
    const bad = await (await f("/super/track?url=https://192.168.0.1/", { headers: { cookie: jar } })).text();
    assert.match(bad, /내부망/);
  } finally { globalThis.fetch = real; }
  const gads = await (await f("/super/gads", { headers: { cookie: jar } })).text();
  assert.match(gads, /\/super\/track\?gads=1234567890/);
  await post("/super/gads/account/1234567890/delete", {});
});

test("[지금 분석]: 열쇠와 분석할 계정이 있을 때만 보이고, 누르면 분석을 시작한다", async () => {
  const keep = { ...env }, old = globalThis.fetch, sent = [];
  Object.assign(env, { GOOGLE_ADS_CLIENT_ID: "a", GOOGLE_ADS_CLIENT_SECRET: "b", GOOGLE_ADS_REFRESH_TOKEN: "c", GITHUB_ACTIONS_TOKEN: "github_pat_" + "a".repeat(40) });
  globalThis.fetch = async (u) => { if (String(u).includes("/dispatches")) { sent.push(String(u)); return new Response(null, { status: 204 }); } return new Response("{}", { status: 400 }); };
  try {
    await env.DB.prepare("INSERT OR IGNORE INTO gads_accounts (customer_id, name, managed) VALUES ('5554443333','지금가게',1)").run();
    assert.match(await (await f("/super/gads", { headers: { cookie: jar } })).text(), /action="\/super\/gads\/run"/);
    const r = await post("/super/gads/run", {});
    assert.equal(r.status, 303);
    assert.match(decodeURIComponent(r.headers.get("location")), /분석을 시작했습니다/);
    assert.match(sent[0], /google-ads\.yml/);
    const h = await (await f("/super/gads", { headers: { cookie: jar } })).text();
    assert.match(h, /분석하는 중입니다/);
    assert.match(h, /disabled>지금 분석/);
  } finally { globalThis.fetch = old; for (const k of Object.keys(env)) if (!(k in keep)) delete env[k]; }
});

test("멈춘 구글 · 메타 광고: 고객에게 물어볼 문구 복사 (새 리포트일 때만 · 카카오 링크 · 매체가 알려 준 까닭만)", async () => {
  const { alertsBlock, stopAsk } = await import("../src/gadsPages.js");
  const al = { type: "stopped", level: "높음", title: "광고가 10일째 나가지 않고 있습니다", detail: "d", days: 10, why: "캠페인 종료일이 지남" };
  const t = stopAsk("google", "가게", al);
  assert.match(t, /가게 담당자님, 구글 광고가 10일째 나가지 않고 있습니다/);
  assert.match(t, /까닭은 '캠페인 종료일이 지남'/);
  assert.match(t, /https:\/\/pf\.kakao\.com\/_AITdn\/chat/);
  assert.match(stopAsk("meta", "", { days: 1 }), /메타\(인스타그램 · 페이스북\) 광고가 어제 나가지 않았습니다/);
  const at = (h) => ({ generatedAt: new Date(Date.now() - h * 3600e3).toISOString(), alerts: [al] });
  assert.match(alertsBlock(at(1), "google", "<가게>"), /data-copy="[^"]*&lt;가게&gt; 담당자님/);
  assert.doesNotMatch(alertsBlock(at(72), "google", "가게"), /data-copy/);
  assert.doesNotMatch(alertsBlock({ ...at(1), account: { demo: true } }, "google", "가게"), /data-copy/);
});

test("지금 할 일: 순서대로 보이고, 할 일에 나온 진단은 아래에서 다시 말하지 않는다", async () => {
  const { todoBlock, todoAsk } = await import("../src/gadsPages.js");
  const plan = [{ id: "tag", title: "홈페이지에 구글 태그 달기", why: "클릭 <b>5,000번", how: "코드를 붙입니다", covers: ["tag_silent"] }, { id: "ended", title: "캠페인 종료일 늘리기", why: "3월 15일에 끝남", how: "설정" }];
  const h = todoBlock({ plan }, "가상몰");
  assert.ok(h.indexOf("구글 태그 달기") < h.indexOf("종료일 늘리기"));
  assert.match(h, /2가지/); assert.match(h, /&lt;b&gt;5,000번/); assert.match(h, /data-copy=/);
  assert.match(todoAsk("가상몰", plan), /1\. 홈페이지에 구글 태그 달기[\s\S]*2\. 캠페인 종료일 늘리기[\s\S]*pf\.kakao\.com\/_AITdn\/chat/);
  assert.equal(todoBlock({}), ""); assert.doesNotMatch(todoBlock({ plan, account: { demo: true } }), /data-copy/);
  await post("/super/gads/account", { customer_id: "123-456-7890", name: "가상몰" });
  await f("/ads/api/gads/reports/1234567890", { method: "PUT", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ ...demoReport, plan, insights: [{ type: "tag_silent", title: "태그가 작동하지 않는 것 같습니다" }, { type: "places", title: "광고가 나간 곳" }] }) });
  const page = await (await f("/super/gads", { headers: { cookie: jar } })).text();
  assert.match(page, /지금 할 일/); assert.match(page, /광고가 나간 곳/); assert.doesNotMatch(page, /태그가 작동하지 않는 것 같습니다/);
  const m = await (await import("../src/googleAds.js")).weeklyMail(env.DB, { customer_id: "1234567890", name: "가상몰" }, { ...demoReport, plan });
  assert.match(m.html, /먼저 하시면 좋은 일[\s\S]*구글 태그 달기/);
});

test("구글 월간 보고서: 올리기 → 콘솔 단추 → 인쇄 화면, 마진율을 모르면 이익은 없음", async () => {
  const ID = "5550001111", db = env.DB, G = await import("../src/googleAds.js");
  await post("/super/gads/account", { customer_id: ID, name: "보고서가게", margin: "40", managed: "1" });
  const m = { channel: "google", month: "2026-11", mode: "profit", basis: "purchase", period: { since: "2026-11-01", until: "2026-11-30", days: 30 }, settings: { marginConfirmed: true, vat: true },
    totals: { cost: 300000, clk: 900, conv: 24.4, sales: 1200000, roas: 4, cpa: 12295, other: 7, profit: 180000 },
    prevMonth: { month: "2026-10", days: 31, basis: "purchase", cost: 310000, clk: 930, conv: 20, sales: 1000000, cpa: 15500, profit: -5000 },
    daily: [{ date: "2026-11-01", cost: 10000 }], good: [{ name: "<b>텀블러</b>", adgroup: "그룹", cost: 100000, clk: 300, conv: 12, sales: 700000 }],
    weak: [{ name: "아쉬운말", adgroup: "그룹", cost: 90000, clk: 200, conv: 0.5, sales: 0 }], words: [{ term: "보온 텀블러", clk: 20, conv: 3 }],
    next: [{ title: "태그 달기", why: "까닭", how: "방법" }], summary: ["한 달 동안 잘 됐습니다."] };
  const putM = (id, ym, v, t = token) => f(`/ads/api/gads/reports/${id}/monthly/${ym}`, { method: "PUT", headers: { authorization: `Bearer ${t}`, "content-type": "application/json" }, body: JSON.stringify(v) });
  assert.equal((await putM(ID, "2026-13", m)).status, 400);
  assert.equal((await putM(ID, "2026-10", m)).status, 400, "달이 서로 다르면 받지 않음");
  assert.equal((await putM(ID, "2026-11", { ...m, channel: "meta" })).status, 400);
  assert.equal((await putM("9999999999", "2026-11", m)).status, 404);
  assert.equal((await putM(ID, "2026-11", m, "틀림".length + "x")).status, 401);
  const have = async () => (await (await f("/ads/api/gads/accounts", { headers: { authorization: `Bearer ${token}` } })).json()).accounts.find((a) => a.customerId === "555-000-1111").month;
  assert.equal(await have(), "");
  assert.equal((await putM(ID, "2026-11", m)).status, 200);
  assert.equal(await have(), "2026-11");
  // 여러 달이면 가장 새 달의 할 일을 알림 (8일에 다시 맞출 때 그대로 두게)
  await G.saveMonth(db, ID, "2026-10", { next: [{ title: "지난 할 일" }] });
  const acc = (await (await f("/ads/api/gads/accounts", { headers: { authorization: `Bearer ${token}` } })).json()).accounts.find((a) => a.customerId === "555-000-1111");
  assert.equal(acc.month, "2026-11"); assert.deepEqual(acc.monthNext, m.next || []);
  await D.run(db, "DELETE FROM gads_monthly WHERE month='2026-10'");
  assert.match(await (await f("/super/gads", { headers: { cookie: jar } })).text(), new RegExp(`/super/gads/${ID}/month/2026-11`));
  const act = (name, at, status = "applied") => D.run(db, "INSERT INTO gads_actions (customer_id, proposal_id, op, name, before_v, after_v, by_name, status, done_at) VALUES (?,?,?,?,?,?,?,?,?)", ID, name, "budget_up", name, "10000", "12000", "운영", status, at);
  await act("11월캠페인", "2026-11-10T01:00:00.000Z"); await act("12월캠페인", "2026-11-30T16:00:00.000Z"); await act("되돌린것", "2026-11-11T01:00:00.000Z", "undone");
  await D.run(db, "INSERT INTO gads_actions (customer_id, proposal_id, op, name, before_v, after_v, by_name, status, done_at) VALUES (?,?,?,?,?,?,?,?,?)", ID, "n", "negative", "중고", "", "[중고 텀블러]", "운영", "applied", "2026-11-12T01:00:00.000Z");
  const get = async () => (await f(`/super/gads/${ID}/month/2026-11`, { headers: { cookie: jar } })).text();
  let page = await get();
  for (const re of [/2026년 11월 구글 광고 결산/, /부가세 포함/, /180,000원/, /24건/, /다른 전환이 7건/, /&lt;b&gt;텀블러/, /아쉬운말/, /보온 텀블러/, /11월캠페인/, /중고 텀블러(&#39;|') 검색에는/, /태그 달기/]) assert.match(page, re);
  assert.doesNotMatch(page, /12월캠페인|되돌린것|<b>텀블러/, "다음 달에 바꾼 것 · 되돌린 것은 빠짐");
  assert.doesNotMatch(page, /마진율?\s*40|40%|\u2014/);
  await G.saveMonth(db, ID, "2026-11", { ...m, settledOn: "2026-12-08" });
  assert.match(await get(), /12월 8일에 숫자를 다시 맞췄습니다/); assert.doesNotMatch(await get(), /바뀔 수 있습니다/);
  await G.saveMonth(db, ID, "2026-11", m);
  assert.match(page, /지난달과 같음/, "하루 평균이 같으면 일수가 달라도 같음");
  assert.notEqual((await f(`/super/gads/${ID}/month/2026-11`)).status, 200, "로그인 없이는 못 봄");
  await D.run(db, "UPDATE gads_accounts SET margin_confirmed=0 WHERE customer_id=?", ID);
  page = await get();
  assert.doesNotMatch(page, /남은 돈|180,000원|아쉬운말/, "마진율을 모르면 이익을 말하지 않음");
  assert.match(decodeURIComponent((await f(`/super/gads/${ID}/month/2026-09`, { headers: { cookie: jar } })).headers.get("location")), /아직 없습니다|아직\+없습니다/);
  await post(`/super/gads/account/${ID}/delete`, {});
  assert.equal(await G.getMonth(db, ID, "2026-11"), null);
});

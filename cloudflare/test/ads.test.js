// 네이버 광고 리포트, 자동 실행 연동 API · 운영사 콘솔 · 고객사 대시보드 · 브라우저 엑셀 읽기
// 실행: node --experimental-sqlite --test cloudflare/test/*.test.js
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import zlib from "node:zlib";
import worker from "../src/index.js";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import * as A from "../src/ads.js";
import { safeJson } from "../src/adsPages.js";
import { hashPassword, sha256Hex } from "../src/crypto.js";
import { makeZip } from "../src/zip.js";

const BASE = "http://localhost";
let env, superJar, adminJar, syncToken;
const f = (p, init = {}) => worker.fetch(new Request(BASE + p, { redirect: "manual", ...init }), env, { waitUntil() {}, passThroughOnException() {} });
const jarOf = (r) => (r.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
const csrfIn = (h) => (/name="_csrf" value="([^"]+)"/.exec(h) || [])[1];
async function login(email) {
  const g = await f("/login"); const seed = jarOf(g);
  const r = await f("/login", { method: "POST", headers: { cookie: seed, origin: BASE, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ _csrf: csrfIn(await g.text()), email, password: "pass1234" }) });
  return [seed, jarOf(r)].filter(Boolean).join("; ");
}
async function postForm(path, jar, body) {
  const page = await (await f("/super/ads", { headers: { cookie: jar } })).text();
  return f(path, { method: "POST", headers: { cookie: jar, origin: BASE, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ _csrf: csrfIn(page) || "x", ...body }) });
}
const api = (method, path, body, token = syncToken) => f(path, { method,
  headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), "content-type": "application/json" },
  body: body == null ? undefined : typeof body === "string" ? body : JSON.stringify(body) });

before(async () => {
  env = makeEnv();
  const pw = await hashPassword("pass1234");
  await D.createUser(env.DB, { email: "super@p.kr", passwordHash: pw.hash, salt: pw.salt, name: "운영자", role: "SUPERADMIN", associationId: null });
  const a = await D.createAssociation(env.DB, { slug: "shop", name: "상인회" });
  await D.createUser(env.DB, { email: "ad@shop.kr", passwordHash: pw.hash, salt: pw.salt, name: "관리자", role: "ADMIN", associationId: a.id });
  superJar = await login("super@p.kr");
  adminJar = await login("ad@shop.kr");
});

// ── 연동 키
test("연동 키가 없거나 틀리면 401 JSON", async () => {
  const none = await api("POST", "/ads/api/clients/sync", { clients: [] }, "");
  assert.equal(none.status, 401);
  assert.match(none.headers.get("content-type"), /json/);
  assert.ok((await none.json()).error);
  // 키를 아직 발급하지 않았으면 어떤 값을 넣어도 401
  assert.equal((await api("POST", "/ads/api/clients/sync", { clients: [] }, "a".repeat(30))).status, 401);
});

test("운영사가 콘솔에서 연동 키를 발급하면 원문은 그 화면에 한 번만, 저장은 지문만", async () => {
  const before = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
  assert.match(before, /준비 \d\/4/, "빨간 상자 대신 준비 순서");
  assert.match(before, /class="is-next"><span class="ads-prep-n"[^>]*>1<\/span>\s*<div><b>연동 키 발급/, "다음 할 일이 첫 줄");
  assert.doesNotMatch(before, /네이버 광고 키가 하나도 없습니다/);
  const r = await postForm("/super/ads/sync-token", superJar, {});
  assert.equal(r.status, 200);
  const h = await r.text();
  syncToken = (/<pre class="code-block" data-select-all>([^<]+)<\/pre>/.exec(h) || [])[1];
  assert.ok(syncToken && syncToken.length >= 24, "발급 화면에 키가 보여야 한다");
  assert.match(h, /DASHBOARD_TOKEN/);
  assert.match(h, /DASHBOARD_URL/);
  assert.equal(await D.getSetting(env.DB, A.SYNC_HASH_KEY), await sha256Hex(syncToken));
  const rows = (await env.DB.prepare("SELECT value FROM settings").all()).results.map((x) => x.value);
  assert.ok(!rows.includes(syncToken), "원문이 DB 에 남으면 안 된다");
  const again = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
  assert.ok(!again.includes(syncToken), "다시 열면 원문이 보이면 안 된다");
  assert.match(again, /<b>연동 키 발급<\/b> <span class="ads-muted ads-small">끝남/, "발급하면 그 줄이 끝남으로");
  assert.equal((await api("POST", "/ads/api/clients/sync", { clients: [] }, syncToken.slice(0, -1) + (syncToken.endsWith("x") ? "y" : "x"))).status, 401);
});

test("콘솔 · 발급은 운영사만", async () => {
  const anon = await f("/super/ads");
  assert.notEqual(anon.status, 200);
  assert.equal((await f("/super/ads", { headers: { cookie: adminJar } })).status, 403);
  const p = await (await f("/account", { headers: { cookie: adminJar } })).text();
  const r = await f("/super/ads/sync-token", { method: "POST", headers: { cookie: adminJar, origin: BASE, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ _csrf: csrfIn(p) || "" }) });
  assert.equal(r.status, 403);
});

// ── 고객 목록 반영
test("sync: 새 고객은 기본값 · 발송 꺼짐 · 무작위 링크로 생기고, 다시 보내도 설정은 지켜진다", async () => {
  const r = await api("POST", "/ads/api/clients/sync", { clients: [{ id: "1001", name: "가나다 상회", loginId: "gnd" }, { id: "1002", loginId: "only-login" }, { id: "abc" }] });
  assert.equal(r.status, 200);
  const j = await r.json();
  assert.equal(j.added, 2);
  const c = j.clients["1001"];
  assert.deepEqual({ name: c.name, naverName: c.naverName, loginId: c.loginId, margin: c.margin, organic: c.organic, minClicks: c.minClicks, vat: c.vat, enabled: c.enabled, email: c.email },
    { name: "가나다 상회", naverName: "가나다 상회", loginId: "gnd", margin: 25, organic: 0, minClicks: 30, vat: false, enabled: false, email: "" });
  assert.match(c.token, /^[A-Za-z0-9_-]{16,}$/);
  assert.equal(j.clients["1002"].name, "only-login");
  assert.ok(!j.clients.abc, "숫자가 아닌 번호는 버린다");

  // 운영사가 설정을 바꾼 뒤
  const s = A.normalizeSettings({ name: "가나다(우리 이름)", email: "a@b.kr", margin: "40", organic: "10", min_clicks: "50", vat: "1", enabled: "1", memo: "m" }, await A.getClient(env.DB, "1001"));
  await A.updateClientSettings(env.DB, "1001", s);
  const r2 = await (await api("POST", "/ads/api/clients/sync", { clients: [{ id: "1001", name: "가나다 상회(새 이름)", loginId: "gnd2" }] })).json();
  assert.equal(r2.added, 0);
  const c2 = r2.clients["1001"];
  assert.equal(c2.naverName, "가나다 상회(새 이름)");
  assert.equal(c2.loginId, "gnd2");
  assert.equal(c2.name, "가나다(우리 이름)");
  assert.deepEqual([c2.margin, c2.organic, c2.minClicks, c2.vat, c2.enabled, c2.email, c2.token], [40, 10, 50, true, true, "a@b.kr", c.token]);
  assert.ok(await D.getSetting(env.DB, A.SYNC_LAST_KEY), "마지막 자동 실행 시각을 남긴다");
});

test("sync: 광고주 수백 곳도 한 번에 (여러 줄씩 묶어 넣는다)", async () => {
  const list = Array.from({ length: 230 }, (_, i) => ({ id: String(5000 + i), name: `광고주${i}` }));
  const j = await (await api("POST", "/ads/api/clients/sync", { clients: list })).json();
  assert.equal(j.added, 230);
  assert.equal(Object.keys(j.clients).filter((k) => k >= "5000" && k < "5230").length, 230);
});

// ── 리포트
const REPORT = {
  client: { id: "1001", name: "가나다" }, generatedAt: new Date().toISOString(),   // 적용은 3일 넘은 리포트를 거부하므로 늘 '지금'
  period: { since: "2026-11-16", until: "2026-11-29", days: 14 },
  totals: { cost: 123456, sales: 400000, profit: -2345, clk: 321, imp: 9999, roas: 3.2, realRoas: 3 },
  byVerdict: { "증액": { count: 1, cost: 1000, profit: 10 } },
  items: [{ name: "</script><script>alert(1)</script>", campaign: "c\u2028d", cost: 1, clk: 1, verdict: "감액", action: "낮추기" }],
  daily: [{ date: "2026-11-28", cost: 1, sales: 2, clk: 3, profit: -1, conv: 0 }],
  alerts: [{ level: "높음", title: "광고비 급증", detail: "어제" }, { level: "주의", title: "t" }],
};
test("PUT 리포트: 저장하고 그 고객의 최근 숫자를 고친다", async () => {
  const r = await api("PUT", "/ads/api/reports/1001", REPORT);
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true });
  const c = await A.getClient(env.DB, "1001");
  assert.deepEqual([c.last_at, c.last_cost, c.last_profit, c.last_sales, c.last_alerts], [REPORT.generatedAt, 123456, -2345, 400000, 2]);
  assert.equal((await A.getReport(env.DB, "1001")).totals.cost, 123456);
  const sync = await (await api("POST", "/ads/api/clients/sync", { clients: [] })).json();
  assert.deepEqual(sync.clients["1001"].last, { at: REPORT.generatedAt, cost: 123456, profit: -2345, sales: 400000, alerts: 2 });
});

test("PUT 리포트: 형식 · 크기 · 없는 고객 · 방법을 거른다", async () => {
  assert.equal((await api("PUT", "/ads/api/reports/1001", "{not json")).status, 400);
  assert.equal((await api("PUT", "/ads/api/reports/1001", "[1,2]")).status, 400);
  assert.equal((await api("PUT", "/ads/api/reports/9999999", REPORT)).status, 404);
  assert.equal((await api("PUT", "/ads/api/reports/1001", JSON.stringify({ x: "a".repeat(A.REPORT_MAX_BYTES) }))).status, 413);
  assert.equal((await api("GET", "/ads/api/reports/1001")).status, 405);
  assert.equal((await api("PUT", "/ads/api/reports/1001", REPORT, "")).status, 401);
  assert.equal((await api("GET", "/ads/api/nope")).status, 404);
});

// ── 운영사 설정
test("설정 값 검사: 범위를 넘으면 끝값으로, 숫자가 아니면 원래 값, 틀린 메일은 뺀다", () => {
  const prev = { customer_id: "1", name: "a", naver_name: "네이버이름", margin: 30, organic: 5, min_clicks: 40 };
  const hi = A.normalizeSettings({ margin: "150", organic: "95", min_clicks: "9999999", name: "  ", email: "ok@a.kr, bad, x@y.co" }, prev);
  assert.deepEqual([hi.margin, hi.organic, hi.minClicks, hi.name, hi.email, hi.badEmails], [100, 90, 100000, "네이버이름", "ok@a.kr, x@y.co", ["bad"]]);
  const lo = A.normalizeSettings({ margin: "0", organic: "-3", min_clicks: "0.2" }, prev);
  assert.deepEqual([lo.margin, lo.organic, lo.minClicks, lo.vat, lo.enabled], [1, 0, 1, false, false]);
  const nan = A.normalizeSettings({ margin: "abc", organic: "", min_clicks: "2.6" }, prev);
  assert.deepEqual([nan.margin, nan.organic, nan.minClicks], [30, 5, 3]);
});

test("콘솔에서 고객 설정 저장 (CSRF 폼), 서버가 다시 잘라 낸다", async () => {
  const r = await postForm("/super/ads/client/1002", superJar, { name: "<b>새이름</b>", email: "boss@shop.kr", margin: "500", organic: "20", min_clicks: "-5", enabled: "1", memo: "메모" });
  assert.equal(r.status, 303);
  const c = await A.getClient(env.DB, "1002");
  assert.deepEqual([c.name, c.email, c.margin, c.organic, c.min_clicks, c.enabled, c.vat], ["<b>새이름</b>", "boss@shop.kr", 100, 20, 1, 1, 0]);
  const h = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
  assert.ok(h.includes("&lt;b&gt;새이름&lt;/b&gt;") && !h.includes("<b>새이름</b>"), "이름을 그대로 HTML 로 내보내면 안 된다");
  assert.match(h, /이상 신호가 2건 있습니다/);
  // CSRF 없이 보내면 막힌다
  const bad = await f("/super/ads/client/1002", { method: "POST", headers: { cookie: superJar, "content-type": "application/x-www-form-urlencoded" }, body: "margin=10" });
  assert.equal(bad.status, 403);
});

test("콘솔: 자동 운영 중인데 꺼진 확장 운영 · 잠긴 제외 키워드를 안내", async () => {
  await env.DB.prepare("UPDATE ads_clients SET autopilot=1, autopilot_plus=0, managed=1 WHERE customer_id='1002'").run();
  const c = await A.getClient(env.DB, "1002");
  assert.ok(A.isManaged(c) && c.autopilot);
  let h = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
  assert.match(h, /id="autopilot-todo"/);
  assert.match(h, /확장 운영이 꺼진 고객 1곳/);
  assert.match(h, /제외 키워드 자동 등록 확인 전/);
  await env.DB.prepare("UPDATE ads_clients SET autopilot_plus=1 WHERE customer_id='1002'").run();
  await D.setSetting(env.DB, A.VERIFIED_KEYS.neg, new Date().toISOString());
  h = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
  assert.doesNotMatch(h, /id="autopilot-todo"/);
  await env.DB.prepare("UPDATE ads_clients SET autopilot=0, autopilot_plus=0 WHERE customer_id='1002'").run();
  await env.DB.prepare("DELETE FROM settings WHERE key=?").bind(A.VERIFIED_KEYS.neg).run();
});

test("새 링크: 예전 링크는 바로 막힌다", async () => {
  const old = (await A.getClient(env.DB, "1001")).token;
  assert.equal((await f(`/ads/r/${old}`)).status, 200);
  const r = await postForm("/super/ads/client/1001/rotate", superJar, {});
  assert.equal(r.status, 303);
  const now = (await A.getClient(env.DB, "1001")).token;
  assert.notEqual(now, old);
  assert.equal((await f(`/ads/r/${old}`)).status, 404);
  assert.equal((await f(`/ads/r/${now}`)).status, 200);
});

// ── 고객사 대시보드
test("대시보드: 모르는 링크는 404, 리포트 전이면 안내, 검색엔진 · 캐시 · 리퍼러 차단", async () => {
  const nf = await f("/ads/r/AAAAAAAAAAAAAAAAAAAAAAAA");
  assert.equal(nf.status, 404);
  assert.equal((await f("/ads/r/short")).status, 404);
  const c = await A.getClient(env.DB, "1002");
  const r = await f(`/ads/r/${c.token}`);
  assert.equal(r.status, 200);
  const body = await r.text();
  // 처음 연 사장님: 시작 3단계 · 설정 단추 · 예시 보기, 아직 키가 없으니 '기다리는 중' 자동 확인은 안 켬
  assert.match(body, /시작 순서/);
  assert.match(body, /설정 시작하기/);
  assert.match(body, /href="\/ads\/demo"/);
  assert.match(body, /"pending":false/);
  assert.doesNotMatch(body, /—/);
  assert.equal(r.headers.get("referrer-policy"), "no-referrer");
  assert.equal(r.headers.get("cache-control"), "no-store");
  assert.match(r.headers.get("x-robots-tag"), /noindex/);
});

test("대시보드: 처음 몇 번 여는 고객에게만 '읽는 순서' 안내를 켠다 (운영사 미리보기는 안 셈)", async () => {
  await A.syncClients(env.DB, [{ id: "1903", name: "처음상회" }]);
  await env.DB.prepare("INSERT INTO ads_reports (customer_id, json, updated_at) VALUES ('1903', ?, ?)").bind(JSON.stringify({ generatedAt: "2026-12-01T23:10", totals: {} }), new Date().toISOString()).run();
  const c = await A.getClient(env.DB, "1903");
  const seen = [];
  for (let i = 0; i < 4; i++) seen.push(/"firstVisit":true/.test(await (await f(`/ads/r/${c.token}`)).text()));
  assert.deepEqual(seen, [true, true, true, false]);
});

test("대시보드: 키를 넣고 첫 리포트를 기다리는 중이면 '만드는 중' · 저장 안내 한 줄이 보인다", async () => {
  await A.syncClients(env.DB, [{ id: "1902", name: "기다림상회" }]);
  await env.DB.prepare("UPDATE ads_clients SET naver_creds='sealed', margin_confirmed=1 WHERE customer_id='1902'").run();
  const c = await A.getClient(env.DB, "1902");
  const body = await (await f(`/ads/r/${c.token}?msg=${encodeURIComponent("저장했습니다.")}`)).text();
  assert.match(body, /첫 리포트를 만들고 있습니다/);
  assert.match(body, /"pending":true/);
  assert.match(body, /flash-ok[^>]*>저장했습니다\./);
  assert.equal((body.match(/is-done/g) || []).length, 2, "마진 · 키 두 단계는 완료로");
});

test("대시보드: 리포트 JSON 을 데이터 블록에 안전하게 싣는다 (</script> 로 끊기지 않는다)", async () => {
  const c = await A.getClient(env.DB, "1001");
  const h = await (await f(`/ads/r/${c.token}`)).text();
  const m = /<script type="application\/json" id="adsData">([\s\S]*?)<\/script>/.exec(h);
  assert.ok(m, "데이터 블록이 있어야 한다");
  assert.ok(!h.includes("</script><script>alert(1)"), "리포트 글자가 HTML 로 새면 안 된다");
  const data = JSON.parse(m[1]);
  assert.equal(data.report.items[0].name, REPORT.items[0].name);
  assert.equal(data.report.items[0].campaign, "c\u2028d");
  assert.ok(!m[1].includes("\u2028"));
  assert.match(h, /\/js\/ads-report\.js/);
  assert.ok(!/<script>(?!<\/script>)/.test(h.replace(/<script type="application\/(json|ld\+json)"[\s\S]*?<\/script>/g, "")), "실행되는 인라인 스크립트가 없어야 한다(CSP)");
  // 전역 CSP 는 그대로, 바깥 스크립트 도메인을 열지 않는다
  const csp = (await f(`/ads/r/${c.token}`)).headers.get("content-security-policy");
  assert.ok(!/script-src[^;]*cdn\.jsdelivr/.test(csp));
});

test("safeJson: <, >, &, U+2028/2029 를 이스케이프해도 같은 값으로 읽힌다", () => {
  const v = { a: "</script><!--", b: "\u2028\u2029", c: "&amp;" };
  const s = safeJson(v);
  assert.ok(!/[<>&\u2028\u2029]/.test(s));
  assert.deepEqual(JSON.parse(s), v);
  assert.equal(safeJson(undefined), "null");
});

// ── 공개 화면
test("소개 · 무료 도구: 로그인 없이 열리고, 파일을 받는 폼이 없다", async () => {
  const l = await f("/ads");
  assert.equal(l.status, 200);
  const lh = await l.text();
  assert.match(lh, /자동 운영은 동의하신 경우에만 켭니다/);          // 자동 운영이 생긴 뒤의 정직한 안내 (예전: 자동으로 바꾸지 않음)
  assert.match(lh, /한 번에 30% 이내/);
  assert.match(lh, /href="\/ads\/tool"/);
  const t = await f("/ads/tool");
  assert.equal(t.status, 200);
  const th = await t.text();
  const actions = [...th.matchAll(/<form[^>]*action="([^"]*)"/gi)].map((m) => m[1]).filter((x) => x !== "/logout");
  assert.deepEqual(actions, ["/ads/lead"], "서버로 보내는 폼은 상담 신청 하나뿐이다");
  assert.ok(!/<form[^>]*>[\s\S]*?type="file"[\s\S]*?<\/form>/.test(th), "파일 칸은 어떤 폼 안에도 없다");
  assert.ok(!/cdn\.tailwindcss|chart\.umd|xlsx\.full|cdn\.jsdelivr\.net\/npm/.test(th), "바깥 CDN 스크립트를 싣지 않는다");
  for (const js of ["ads-xlsx.js", "ads-chart.js", "ads-tool.js"]) assert.ok(th.includes(`/js/${js}`));
});

test("고객사(테넌트) 주소에서는 광고 리포트 화면을 열지 않는다", async () => {
  assert.equal((await f("/t/shop/ads")).status, 404);
  assert.equal((await f("/t/shop/ads/tool")).status, 404);
});

// ── 브라우저 엑셀 읽기 (public/js/ads-xlsx.js 를 그대로 돌린다)
const ctx = vm.createContext({ TextDecoder, TextEncoder, Uint8Array, Uint16Array, Promise, Response, Blob, DecompressionStream, String, Number, Math, Object, Array, RegExp, Error, isFinite, parseInt, Date });
vm.runInContext(readFileSync(new URL("../public/js/ads-xlsx.js", import.meta.url), "utf8"), ctx);
const X = ctx.AdsXlsx;

test("내장 inflate 가 zlib 와 같은 결과를 낸다 (옛 브라우저용 대체 경로)", () => {
  const samples = [
    Buffer.from("가나다라 ".repeat(2000)),
    Buffer.from(Array.from({ length: 20000 }, (_, i) => (i * 7919) % 251)),
    Buffer.from("짧은"),
    Buffer.alloc(0),
  ];
  for (const s of samples) {
    for (const level of [0, 1, 9]) {
      const z = zlib.deflateRawSync(s, { level });
      assert.deepEqual(Buffer.from(X.inflateRaw(new Uint8Array(z))), s, `level ${level}, ${s.length}바이트`);
    }
  }
});

const sheetXml = `<?xml version="1.0"?><worksheet><sheetData>
<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="D1" t="inlineStr"><is><t>메모</t></is></c></row>
<row r="3"><c r="A3"><v>46000</v></c><c r="B3"><v>1234.5</v></c><c r="D3" t="str"><v>a&amp;b</v></c></row>
</sheetData></worksheet>`;
const xlsxFiles = (sheetPath = "worksheets/sheet1.xml") => [
  { name: "xl/workbook.xml", data: `<workbook><sheets><sheet name="보고서" sheetId="1" r:id="rId1"/></sheets></workbook>` },
  { name: "xl/_rels/workbook.xml.rels", data: `<Relationships><Relationship Id="rId1" Type="x" Target="${sheetPath}"/></Relationships>` },
  { name: "xl/sharedStrings.xml", data: `<sst><si><t>날짜</t></si><si><r><t>광고</t></r><r><t>비</t></r><rPh><t>읽는법</t></rPh></si></sst>` },
  { name: "xl/worksheets/sheet1.xml", data: sheetXml },
];

test("xlsx: 공유 문자열 · 빈 칸 · 빈 줄 · 날짜 숫자 · 엔티티를 읽는다", async () => {
  const zip = await makeZip(xlsxFiles());
  const sheets = await X.read(zip, "r.xlsx");
  assert.equal(sheets.length, 1);
  assert.equal(sheets[0].name, "보고서");
  const rows = JSON.parse(JSON.stringify(sheets[0].rows));
  assert.deepEqual(rows[0], ["날짜", "광고비", "", "메모"]);
  assert.deepEqual(rows[1], []);
  assert.deepEqual(rows[2], [46000, 1234.5, "", "a&b"]);
  assert.equal(X.serialToDate(46000), "2025-12-09");
  // 절대 경로 Target 도 읽는다
  const abs = await X.read(await makeZip(xlsxFiles("/xl/worksheets/sheet1.xml")), "r.xlsx");
  assert.equal(abs[0].rows[0][0], "날짜");
});

test("CSV · 옛 엑셀 형식 안내", async () => {
  const rows = X.parseCsv('캠페인,"광고비, 원",메모\r\n"가""나",1000,"줄\n바꿈"\n');
  assert.deepEqual(JSON.parse(JSON.stringify(rows)), [["캠페인", "광고비, 원", "메모"], ['가"나', "1000", "줄\n바꿈"]]);
  const tsv = X.parseCsv("a\tb\n1\t2");
  assert.deepEqual(JSON.parse(JSON.stringify(tsv)), [["a", "b"], ["1", "2"]]);
  const viaRead = await X.read(new TextEncoder().encode("﻿노출수,클릭수\n10,2"), "n.csv");
  assert.equal(viaRead[0].rows[0][0], "노출수");
  await assert.rejects(() => X.read(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0]), "old.xls"), /\.xls/);
});

// ── 쿠팡 (운영사가 올린 보고서 → 브라우저에서 계산한 결과만 저장)
vm.runInContext(readFileSync(new URL("../public/js/ads-analyze.js", import.meta.url), "utf8"), ctx);
const AN = ctx.AdsAnalyze;
const coupangSheet = () => {
  const head = ["날짜", "캠페인명", "광고집행 상품명", "키워드", "노출수", "클릭수", "광고비", "직접 전환매출액(14일)", "총 전환매출액(14일)"];
  const rows = [head];
  for (let i = 0; i < 40; i++) rows.push([20261101 + (i % 10), `캠페인${i % 2}`, i % 3 ? `상품${i % 3}` : "<img src=x onerror=alert(1)>", `키워드${i % 5}`, 1000, 30 + i, 5000 + i * 100, (i % 4) * 9000, (i % 4) * 15000 + 3000]);
  rows.push(["합계", "", "", "", 0, 0, 999999, 0, 0]);
  return [{ name: "s", rows }];
};
const S = { margin: 25, organic: 0, minClicks: 30, vat: true, basis: "dSales14", unitMargins: {} };

test("쿠팡 계산: 결과 JSON 모양 · 합계 줄 제외 · 부가세 · 상위 300 · 기간", () => {
  const parsed = AN.parse(coupangSheet(), "coupang");
  assert.equal(parsed.rows.length, 40, "합계 줄은 빠진다");
  const r = JSON.parse(JSON.stringify(AN.coupangReport(parsed, S, "a.xlsx")));
  const rawCost = parsed.rows.reduce((a, x) => a + x.cost, 0);
  assert.equal(r.totals.cost, Math.round(rawCost * 1.1));
  assert.deepEqual(r.period, { since: "2026-11-01", until: "2026-11-10" });
  assert.equal(r.settings.basis, "dSales14");
  assert.ok(r.campaigns.length === 2 && r.products.length === 3 && r.keywords.length === 10);
  assert.ok(r.keywords.every((k) => k.verdict && k.action));
  assert.equal(r.breakEvenRoas, 4);
  assert.ok(Array.isArray(r.summary) && r.summary[0].startsWith("■ 기간 광고비"));
  assert.equal(Object.values(r.byVerdict).reduce((a, v) => a + v.cost, 0) > 0, true);
  // 직접 전환 열이 없으면 표시 매출 기준으로 떨어진다
  const sh = coupangSheet(); sh[0].rows = sh[0].rows.map((x) => x.slice(0, 7).concat(x.slice(8)));
  assert.equal(AN.coupangReport(AN.parse(sh, "coupang"), S, "b.xlsx").settings.basis, "tSales14");
  assert.throws(() => AN.parse([{ name: "s", rows: [["아무", "열"], [1, 2]] }], "coupang"), /필요한 열/);
});

test("쿠팡 올리기: 운영사만 · 형식 · 크기를 거르고, 저장하면 목록과 대시보드에 보인다", async () => {
  const report = JSON.parse(JSON.stringify(AN.coupangReport(AN.parse(coupangSheet(), "coupang"), S, "쿠팡</script>.xlsx")));
  report.uploadedAt = "1999-01-01T00:00:00Z";
  const page = await (await f("/account", { headers: { cookie: adminJar } })).text();
  const denied = await f("/super/ads/client/1002/coupang", { method: "POST", headers: { cookie: adminJar, origin: BASE, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ _csrf: csrfIn(page) || "", report: JSON.stringify(report) }) });
  assert.equal(denied.status, 403);
  for (const bad of ["", "{nope", "[1]", JSON.stringify({ fileName: "x" }), JSON.stringify({ totals: {}, keywords: "x" }), JSON.stringify({ totals: {}, pad: "a".repeat(A.COUPANG_MAX_BYTES) })]) {
    const r = await postForm("/super/ads/client/1002/coupang", superJar, { report: bad });
    assert.equal(r.status, 303);
    assert.match(r.headers.get("location"), /err=1/);
  }
  assert.equal(await A.getCoupang(env.DB, "1002"), null);
  const ok = await postForm("/super/ads/client/1002/coupang", superJar, { report: JSON.stringify(report) });
  assert.doesNotMatch(ok.headers.get("location"), /err=1/);
  const saved = await A.getCoupang(env.DB, "1002");
  assert.equal(saved.totals.cost, report.totals.cost);
  assert.notEqual(saved.uploadedAt, "1999-01-01T00:00:00Z", "올린 시각은 서버 시계로");
  const c = await A.getClient(env.DB, "1002");
  assert.equal(c.coupang_cost, report.totals.cost);
  assert.equal(c.coupang_profit, report.totals.profit);
  const list = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
  assert.match(list, /쿠팡 지우기/);
  assert.match(list, /data-ads-coupang-file/);
  assert.ok(!/<input[^>]*type="file"[^>]*name=/.test(list), "파일 칸에 name 이 있으면 원본 파일이 서버로 간다");
  // 네이버 리포트가 없어도 쿠팡만으로 대시보드가 열린다 · 글자는 데이터 블록 안에서 이스케이프
  const h = await (await f(`/ads/r/${c.token}`)).text();
  assert.doesNotMatch(h, /아직 리포트가 준비되지 않았습니다/);
  const m = /<script type="application\/json" id="adsData">([\s\S]*?)<\/script>/.exec(h);
  const data = JSON.parse(m[1]);
  assert.equal(data.coupang.fileName, "쿠팡</script>.xlsx");
  assert.equal(data.report, null);
  assert.ok(!h.includes("<img src=x onerror"));
  // 지우기
  const del = await postForm("/super/ads/client/1002/coupang/delete", superJar, {});
  assert.equal(del.status, 303);
  assert.equal(await A.getCoupang(env.DB, "1002"), null);
  assert.equal((await A.getClient(env.DB, "1002")).coupang_at, "");
});

// ── 발송 주기
test("발송 주기: 정해진 값만 저장되고 sync 응답에 실린다", async () => {
  const r = await postForm("/super/ads/client/1001", superJar, { name: "가나다", margin: "30", organic: "0", min_clicks: "30", frequency: "weekly", enabled: "1" });
  assert.equal(r.status, 303);
  assert.equal((await A.getClient(env.DB, "1001")).frequency, "weekly");
  await postForm("/super/ads/client/1001", superJar, { name: "가나다", frequency: "hourly<script>" });
  assert.equal((await A.getClient(env.DB, "1001")).frequency, "weekly", "모르는 값이면 원래 값을 지킨다");
  const j = await (await api("POST", "/ads/api/clients/sync", { clients: [] })).json();
  assert.equal(j.clients["1001"].frequency, "weekly");
  assert.equal(j.clients["1002"].frequency, "daily");
  const h = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
  assert.match(h, /급한 이상 신호는 주기와 상관없이/);
});

// ── 조치함 (추천 실행 기록)
const tokenOf = async (id) => (await A.getClient(env.DB, id)).token;
async function clientPost(path, fields, { cookie = "", origin = BASE } = {}) {
  const g = await f(path.replace(/\/(actions|coupang|ask|margin).*$/, ""), { headers: cookie ? { cookie } : {} });
  const seed = cookie || jarOf(g);
  const csrf = JSON.parse(/<script type="application\/json" id="adsData">([\s\S]*?)<\/script>/.exec(await g.text())[1]).csrf;
  return f(path, { method: "POST", headers: { cookie: seed, ...(origin ? { origin } : {}), "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ _csrf: csrf, ...fields }) });
}
test("조치함: 고객이 링크로 표시 · 조치 전 숫자를 남기고 · 효과는 한 기간이 지나야 잰다", async () => {
  const base = `/ads/r/${await tokenOf("1001")}`;
  const rep = { ...REPORT, period: { since: "2026-11-16", until: "2026-11-29", days: 14 },
    items: [{ id: "kw1", name: "키워드<1>", campaign: "캠1", level: "keyword", cost: 14000, clk: 70, sales: 28000, profit: -7000, verdict: "중단 검토", action: "끄기" },
      { id: "kw2", name: "키워드2", campaign: "캠1", cost: 2800, clk: 10, sales: 0, profit: -2800, verdict: "감액", action: "낮추기" }] };
  await api("PUT", "/ads/api/reports/1001", rep);
  assert.equal((await clientPost(`${base}/actions`, { platform: "naver", item_id: "nope", action: "광고 끔" })).status, 400);
  assert.equal((await clientPost(`${base}/actions`, { platform: "naver", item_id: "kw1", action: "아무거나" })).status, 400);
  assert.equal((await clientPost(`${base}/actions`, { platform: "naver", item_id: "kw1", action: "광고 끔" }, { origin: "https://evil.example" })).status, 403);
  const ok = await clientPost(`${base}/actions`, { platform: "naver", item_id: "kw1", action: "광고 끔", memo: "<b>껐음</b>" });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).ok, true);
  const [a] = await A.listActions(env.DB, "1001");
  assert.equal(a.by_who, "client");
  const before = JSON.parse(a.before_json);
  assert.deepEqual([before.cost, before.days, before.perDay.cost, before.perDay.profit], [14000, 14, 1000, -500]);
  // 아직 조치 뒤 한 기간이 안 찼다 → 측정 중
  let e = A.actionEffect(a, rep, null, A.kstToday());
  assert.equal(e.measuring, true);
  assert.ok(e.daysLeft >= 1);
  // 조치 뒤 기간으로 된 리포트: 그 키워드가 빠졌다(껐다) → 광고비 0
  const done = String(a.done_at).slice(0, 10);
  const plus = (d, k) => new Date(Date.parse(d + "T00:00:00Z") + k * 86400000).toISOString().slice(0, 10);
  const later = { ...rep, period: { since: plus(done, 1), until: plus(done, 14), days: 14 }, items: [rep.items[1]] };
  e = A.actionEffect(a, later, null, plus(done, 20));
  assert.equal(e.measuring, false);
  assert.equal(e.gone, true);
  // 조치 뒤 20일이 지났어도 아낀 돈은 리포트 한 기간(14일)까지만 셈, 끝없이 커지지 않게
  assert.deepEqual([e.after.cost, e.saved, e.profitChange], [0, 14000, 7000]);
  // 대시보드 데이터: 기록 · 지울 수 있음 · 메모는 이스케이프된 데이터로
  const h = await (await f(base)).text();
  const data = JSON.parse(/<script type="application\/json" id="adsData">([\s\S]*?)<\/script>/.exec(h)[1]);
  assert.equal(data.actions.length, 1);
  assert.equal(data.actions[0].memo, "<b>껐음</b>");
  assert.equal(data.actions[0].canDelete, true);
  assert.ok(!h.includes("<b>껐음</b>"));
  assert.deepEqual(data.actionKinds, A.ACTIONS);
});

test("조치함: 고객은 하루 상한 · 24시간 지난 기록은 못 지우고, 운영사는 지운다", async () => {
  const base = `/ads/r/${await tokenOf("1001")}`;
  const [a] = await A.listActions(env.DB, "1001");
  await env.DB.prepare("UPDATE ads_actions SET done_at=? WHERE id=?").bind(new Date(Date.now() - 2 * 86400000).toISOString(), a.id).run();
  assert.equal((await clientPost(`${base}/actions/${a.id}/delete`, {})).status, 403);
  // 운영사(로그인)는 같은 화면에서 지운다
  assert.equal((await clientPost(`${base}/actions/${a.id}/delete`, {}, { cookie: superJar })).status, 200);
  assert.equal((await A.listActions(env.DB, "1001")).length, 0);
  // 하루 상한
  for (let i = 0; i < A.CLIENT_MARKS_PER_DAY; i++)
    await env.DB.prepare("INSERT INTO ads_actions (customer_id, action, done_at, by_who) VALUES ('1001','기타',?, 'client')").bind(new Date().toISOString()).run();
  assert.equal((await clientPost(`${base}/actions`, { platform: "naver", item_id: "kw2", action: "기타" })).status, 429);
  // 운영사 표시는 상한을 받지 않고 '담당자' 로 남는다
  const op = await clientPost(`${base}/actions`, { platform: "naver", item_id: "kw2", action: "입찰가 낮춤" }, { cookie: superJar });
  assert.equal(op.status, 200);
  assert.equal((await A.listActions(env.DB, "1001"))[0].by_who, "operator");
  await env.DB.prepare("DELETE FROM ads_actions WHERE customer_id='1001'").run();
  // 남의 링크로는 안 된다
  assert.equal((await clientPost(`/ads/r/${"Z".repeat(24)}/actions`, { platform: "naver", item_id: "kw2", action: "기타" }).catch(() => ({ status: 404 }))).status, 404);
});

// ── 월말 보고서
const MONTHLY = { kind: "monthly", month: "2026-10", period: { since: "2026-10-01", until: "2026-10-31", days: 31 }, settings: { margin: 25 },
  totals: { cost: 310000, sales: 900000, clk: 1000, conv: 20, profit: 15000, roas: 2.9 }, prevMonth: { month: "2026-09", cost: 250000, sales: 1000000, clk: 1000, conv: 25, profit: -5000 },
  daily: [{ date: "2026-10-01", cost: 10000, profit: 500 }, { date: "2026-10-02", cost: 9000, profit: -200 }],
  campaigns: [{ name: "캠</td><script>x()</script>", cost: 1, clk: 1, realRoas: 1, profit: 1, verdict: "유지" }],
  items: [{ name: "증액키워드", campaign: "c", cost: 5, verdict: "증액", action: "올리기" }], summary: ["한 줄"] };
test("월간 보고서 API: 달 형식 · 고객 · 인증 · 저장", async () => {
  assert.equal((await api("PUT", "/ads/api/reports/1001/monthly/2026-13", MONTHLY)).status, 400);
  assert.equal((await api("PUT", "/ads/api/reports/1001/monthly/202610", MONTHLY)).status, 400);
  assert.equal((await api("PUT", "/ads/api/reports/9999/monthly/2026-10", MONTHLY)).status, 404);
  assert.equal((await api("PUT", "/ads/api/reports/1001/monthly/2026-10", MONTHLY, "")).status, 401);
  assert.equal((await api("PUT", "/ads/api/reports/1001/monthly/2026-10", "{x")).status, 400);
  assert.equal((await api("PUT", "/ads/api/reports/1001/monthly/2026-10", MONTHLY)).status, 200);
  assert.equal((await api("PUT", "/ads/api/reports/1001/monthly/2026-09", { ...MONTHLY, month: "2026-09" })).status, 200);
  assert.deepEqual(await A.listMonths(env.DB, "1001"), ["2026-10", "2026-09"]);
});

test("월간 보고서 화면: 인쇄용 · 지난달 대비 · 이스케이프 · 목록에 링크", async () => {
  const tok = await tokenOf("1001");
  const r = await f(`/ads/r/${tok}/m/2026-10`);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("referrer-policy"), "no-referrer");
  const h = await r.text();
  assert.match(h, /2026년 10월 네이버 광고 결산/);
  assert.match(h, /▲ 24%/, "광고비 310,000 vs 250,000");
  assert.match(h, /data-print/);
  assert.match(h, /<svg viewBox/);
  assert.match(h, /증액키워드/);
  assert.ok(!h.includes("<script>x()</script>"));
  assert.match(h, /ads-print\.js/);
  assert.equal((await f(`/ads/r/${tok}/m/2026-08`)).status, 404);
  assert.equal((await f(`/ads/r/${tok}/m/bad`)).status, 404);
  assert.equal((await f(`/ads/r/${"Q".repeat(24)}/m/2026-10`)).status, 404);
  // 전환 추적 없는 계정은 이익을 보이지 않는다
  await api("PUT", "/ads/api/reports/1001/monthly/2026-08", { ...MONTHLY, mode: "efficiency" });
  const eh = await (await f(`/ads/r/${tok}/m/2026-08`)).text();
  assert.match(eh, /전환 추적/);
  assert.doesNotMatch(eh, /광고로 실제 남은 돈/);
  const dash = JSON.parse(/<script type="application\/json" id="adsData">([\s\S]*?)<\/script>/.exec(await (await f(`/ads/r/${tok}`)).text())[1]);
  assert.deepEqual(dash.months, ["2026-10", "2026-09", "2026-08"]);
  const con = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
  assert.match(con, /2026-10 월간 보고서/);
});

// ── 고객 필드 · 현황판 · 이탈 위험
test("고객 필드: 휴대폰 · 알림톡 · 메타 · 구글 · 담당자, 형식 검사 후 sync 응답에", async () => {
  await postForm("/super/ads/client/1002", superJar, { name: "n", phone: "010-1234-5678", alimtalk: "1", meta_account_id: "act_123456789", google_customer_id: "1234567890", manager: "김대리" });
  let c = await A.getClient(env.DB, "1002");
  assert.deepEqual([c.phone, c.alimtalk, c.meta_account_id, c.google_customer_id, c.manager], ["01012345678", 1, "act_123456789", "123-456-7890", "김대리"]);
  const bad = await postForm("/super/ads/client/1002", superJar, { name: "n", phone: "12", alimtalk: "1", meta_account_id: "act_x;drop", google_customer_id: "12-34", manager: "김대리" });
  assert.match(decodeURIComponent(bad.headers.get("location")), /휴대폰 번호 · 메타 광고 계정 ID · 구글 광고 고객 ID 형식이 맞지 않아/);
  c = await A.getClient(env.DB, "1002");
  assert.deepEqual([c.phone, c.meta_account_id, c.google_customer_id], ["01012345678", "act_123456789", "123-456-7890"], "틀린 값은 저장하지 않는다");
  const j = await (await api("POST", "/ads/api/clients/sync", { clients: [] })).json();
  const o = j.clients["1002"];
  assert.deepEqual([o.phone, o.alimtalk, o.metaAccountId, o.googleCustomerId], ["01012345678", true, "act_123456789", "123-456-7890"]);
  // 비우면 지워진다
  await postForm("/super/ads/client/1002", superJar, { name: "n", phone: "", meta_account_id: "", google_customer_id: "", manager: "" });
  c = await A.getClient(env.DB, "1002");
  assert.deepEqual([c.phone, c.alimtalk, c.meta_account_id, c.google_customer_id], ["", 0, "", ""]);
});

test("리포트를 받을 때 날짜별 광고비를 쌓고(같은 날은 덮어씀), 점검 메모는 운영사에게만", async () => {
  const daily = [{ date: "2026-11-01", cost: 100, profit: 1 }, { date: "2026-11-02", cost: 200, profit: 2 }, { date: "bad", cost: 9 }];
  await api("PUT", "/ads/api/reports/1001", { ...REPORT, daily, diagnostics: ["토큰 만료 <임박>", "전환 0"], mode: "efficiency" });
  await api("PUT", "/ads/api/reports/1001", { ...REPORT, daily: [{ date: "2026-11-02", cost: 250, profit: 3 }], diagnostics: ["점검 <메모>"] });
  const rows = (await env.DB.prepare("SELECT date, cost FROM ads_history WHERE customer_id='1001' AND date < '2026-11-10' ORDER BY date").all()).results;
  assert.deepEqual(rows.map((r) => [r.date, r.cost]), [["2026-11-01", 100], ["2026-11-02", 250]]);
  const c = await A.getClient(env.DB, "1001");
  assert.equal(c.last_mode, "profit");
  assert.deepEqual(JSON.parse(c.last_diag), ["점검 <메모>"]);
  const dash = await (await f(`/ads/r/${c.token}`)).text();
  assert.doesNotMatch(dash, /점검/, "고객 화면에는 점검 메모가 없다");
  const con = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
  assert.match(con, /점검 &lt;메모&gt;/);
  assert.match(con, /현황판/);
});

test("카톡 미리보기: 그림과 설명이 있고, 같은 말이 겹치지 않고, 숫자는 새지 않음", async () => {
  const c = await A.getClient(env.DB, "1001"), h = await (await f(`/ads/r/${c.token}`)).text(), og = (k) => (h.match(new RegExp(`og:${k}" content="([^"]*)"`)) || [])[1] || "";
  assert.match(og("image"), /^https?:\/\/[^/]+\/img\/ads-og\.png/);
  assert.match(og("description"), /로그인 없이/); assert.doesNotMatch(og("description") + og("title"), /\d+원/);
  assert.equal(og("title").split("광고 리포트").length, 2);
  assert.match(h, /noindex/);
});

test("대시보드 조회 수: 고객이 열면 세고, 운영사가 미리 보면 세지 않는다", async () => {
  const c0 = await A.getClient(env.DB, "1001");
  await f(`/ads/r/${c0.token}`);
  await f(`/ads/r/${c0.token}`, { headers: { cookie: superJar } });
  const c1 = await A.getClient(env.DB, "1001");
  assert.equal(c1.view_count, c0.view_count + 1);
  assert.ok(c1.last_view_at);
});

test("위험 표시: 오래된 리포트 · 손해 · 이상 신호 · 추적 없음 · 이탈 위험", () => {
  const now = Date.parse("2026-11-30T00:00:00Z");
  const old = new Date(now - 40 * 86400000).toISOString();
  const c = { enabled: 1, email: "", added_at: old, last_view_at: "", last_at: new Date(now - 3 * 86400000).toISOString(), last_mode: "profit", margin_confirmed: 1, last_profit: -1, last_alerts: 2 };
  const r = A.risksOf(c, { recent: 100, prev: 1000, first: "2026-10-01" }, now, "2026-11-30");
  assert.deepEqual(r.map((x) => x.key), ["stale", "loss", "alerts", "churn"]);
  assert.equal(r.find((x) => x.key === "churn").why.length, 3);
  assert.deepEqual(A.risksOf({ ...c, last_mode: "efficiency", last_alerts: 0, email: "a@b.kr", last_view_at: new Date(now).toISOString(), last_at: new Date(now).toISOString() }, null, now, "2026-11-30").map((x) => x.key), ["notrack"]);
  assert.ok(A.riskScore(r) > 10);
});

// ── 무료 진단 → 상담 신청
test("상담 신청: 동의 · 연락처가 있어야 하고, 운영사 영업 파이프라인에 요약 숫자와 함께 들어간다", async () => {
  const page = await f("/ads/tool");
  const seed = jarOf(page), h = await page.text(), tk = csrfIn(h);
  assert.match(h, /action="\/ads\/lead"/);
  assert.ok(!/<form[^>]*>[\s\S]*?type="file"[\s\S]*?<\/form>/.test(h), "파일 칸은 어떤 폼 안에도 없다");
  const send = (body) => f("/ads/lead", { method: "POST", headers: { cookie: seed, origin: BASE, "content-type": "application/x-www-form-urlencoded", "cf-connecting-ip": "198.51.100.7" },
    body: new URLSearchParams({ _csrf: tk, ...body }) });
  const base = { name: "홍길동", company: "길동상회<b>", phone: "010-2222-3333", d_platform: "coupang", d_cost: "524700", d_reported: "1530000", d_fake: "47", d_profit: "-322200", d_loss: "524700" };
  assert.match((await send(base)).headers.get("location"), /err=1/, "동의 없이는 안 된다");
  assert.match((await send({ ...base, agree: "1", phone: "123" })).headers.get("location"), /err=1/, "연락처가 없으면 안 된다");
  const ok = await send({ ...base, agree: "1" });
  assert.doesNotMatch(ok.headers.get("location"), /err=1/);
  const app = await env.DB.prepare("SELECT * FROM applications WHERE source='ads' ORDER BY id DESC").first();
  assert.equal(app.assoc_name, "길동상회<b>");
  assert.equal(app.contact_phone, "010-2222-3333");
  assert.match(app.message, /쿠팡 · 광고비 524,700원/);
  assert.match(app.message, /허수 47%/);
  const sup = await (await f("/super", { headers: { cookie: superJar } })).text();
  assert.match(sup, /광고 진단/);
  assert.ok(!sup.includes(`/super/application/${app.id}/approve`), "광고 진단 상담에는 홈페이지 발급 단추가 없다");
  assert.ok(sup.includes("길동상회&lt;b&gt;"));
});

// ── 알림톡
test("알림톡 API: 연동 키 · 켜짐 · 템플릿 · 버튼 주소를 보고, 갖춰지면 알리고로 보낸다", async () => {
  const c = await A.getClient(env.DB, "1001");
  const body = { kind: "daily", title: "어제 광고 요약", lines: ["광고비 1만원", "이익 2천원"], link: `${BASE}/ads/r/${c.token}` };
  assert.equal((await api("POST", "/ads/api/notify/1001", body, "")).status, 401);
  assert.deepEqual(await (await api("POST", "/ads/api/notify/1001", body)).json(), { ok: false, reason: "not_enabled" });
  await env.DB.prepare("UPDATE ads_clients SET alimtalk=1, phone='01099998888' WHERE customer_id='1001'").run();
  assert.equal((await (await api("POST", "/ads/api/notify/1001", body)).json()).reason, "template_not_configured");
  assert.equal((await (await api("POST", "/ads/api/notify/1001", { ...body, link: "https://evil.example/x" })).json()).reason, "bad_link");
  assert.equal((await (await api("POST", "/ads/api/notify/1001", { ...body, kind: "spam" })).json()).reason, "bad_kind");
  const r = await postForm("/super/ads/alimtalk", superJar, { template: "TPL_ADS_01", daily_max: "2" });
  assert.equal(r.status, 303);
  // 알리고 키가 없으면 보내지 않는다
  assert.equal((await (await api("POST", "/ads/api/notify/1001", body)).json()).reason, "notify_not_configured");
  const env0 = env;
  env = { ...env0, ALIGO_API_KEY: "k", ALIGO_USER_ID: "u", ALIGO_SENDER_KEY: "s", ALIGO_SENDER: "0212345678" };
  const orig = globalThis.fetch, sent = [];
  globalThis.fetch = async (u, init) => { sent.push({ u: String(u), body: init && init.body }); return { ok: true, status: 200, json: async () => String(u).includes("token") ? { code: 0, token: "T" } : { code: 0, info: { mid: 1 } } }; };
  try {
    const j = await (await api("POST", "/ads/api/notify/1001", { ...body, lines: ["1", "2", "3", "4", "5", "6"] })).json();
    assert.equal(j.ok, true);
    const msg = sent.map((x) => String(x.body instanceof URLSearchParams ? x.body.toString() : x.body)).join(" ");
    assert.match(decodeURIComponent(msg.replace(/\+/g, " ")), /\[유어팀 광고 리포트\]\n어제 광고 요약\n\n1\n2\n3\n4\n5/);
    assert.ok(!decodeURIComponent(msg).includes("\n6"), "다섯 줄까지만");
    await api("POST", "/ads/api/notify/1001", body);
    assert.equal((await (await api("POST", "/ads/api/notify/1001", body)).json()).reason, "daily_limit");
  } finally { globalThis.fetch = orig; env = env0; }
});

// ── 고객이 직접 쿠팡 올리기
test("고객 쿠팡 올리기: 링크 · 같은 사이트 · 형식 · 하루 10번", async () => {
  const base = `/ads/r/${await tokenOf("1002")}`;
  const report = JSON.stringify(AN.coupangReport(AN.parse(coupangSheet(), "coupang"), S, "c.xlsx"));
  assert.equal((await clientPost(`${base}/coupang`, { report }, { origin: "https://evil.example" })).status, 403);
  assert.equal((await clientPost(`${base}/coupang`, { report: "{bad" })).status, 400);
  assert.equal((await clientPost(`${base}/coupang`, { report })).status, 200);
  assert.equal((await A.getCoupang(env.DB, "1002")).fileName, "c.xlsx");
  for (let i = 1; i < 10; i++) assert.equal((await clientPost(`${base}/coupang`, { report })).status, 200);
  assert.equal((await clientPost(`${base}/coupang`, { report })).status, 429);
});

// ── AI 질문
test("AI 질문: 열쇠가 없으면 칸도 없고 404, 있으면 리포트를 붙여 묻고 글자로만 돌려준다", async () => {
  const tok = await tokenOf("1001"), base = `/ads/r/${tok}`;
  const data0 = JSON.parse(/<script type="application\/json" id="adsData">([\s\S]*?)<\/script>/.exec(await (await f(base)).text())[1]);
  assert.equal(data0.canAsk, false);
  assert.equal((await clientPost(`${base}/ask`, { question: "왜?" })).status, 404);
  const env0 = env;
  env = { ...env0, ANTHROPIC_API_KEY: "sk-ant-test-0000000000000000000000" };
  const orig = globalThis.fetch;
  let seen = null, reply = { stop_reason: "end_turn", content: [{ type: "thinking", thinking: "" }, { type: "text", text: "<b>키워드2</b> 를 줄이세요." }] };
  globalThis.fetch = async (u, init) => { seen = { u: String(u), h: init.headers, b: JSON.parse(init.body) }; return { ok: true, status: 200, json: async () => reply }; };
  try {
    const data1 = JSON.parse(/<script type="application\/json" id="adsData">([\s\S]*?)<\/script>/.exec(await (await f(base)).text())[1]);
    assert.equal(data1.canAsk, true);
    assert.equal((await clientPost(`${base}/ask`, { question: "" })).status, 400);
    assert.equal((await clientPost(`${base}/ask`, { question: "가".repeat(301) })).status, 400);
    const r = await clientPost(`${base}/ask`, { question: "어떤 키워드를 줄일까요?" });
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { answer: "<b>키워드2</b> 를 줄이세요." });
    assert.equal(seen.u, "https://api.anthropic.com/v1/messages");
    assert.equal(seen.h["anthropic-version"], "2023-06-01");
    assert.equal(seen.h["x-api-key"], "sk-ant-test-0000000000000000000000");
    assert.equal(seen.b.fallbacks, "default");
    assert.deepEqual(seen.b.output_config, { effort: "low" });
    assert.match(seen.b.messages[0].content, /질문: 어떤 키워드를 줄일까요\?$/);
    assert.match(seen.b.messages[0].content, /"naver"/);
    assert.ok(!seen.b.messages[0].content.includes("diagnostics"));
    reply = { stop_reason: "refusal", content: [] };
    assert.match((await (await clientPost(`${base}/ask`, { question: "다른 얘기" })).json()).error, /답을 드릴 수 없습니다/);
    for (let i = 0; i < 20; i++) await clientPost(`${base}/ask`, { question: "또" });
    assert.equal((await clientPost(`${base}/ask`, { question: "또" })).status, 429);
  } finally { globalThis.fetch = orig; env = env0; }
});

// ── 승인형 적용 (네이버 API 는 가짜로 가로챈다, 실제 네트워크 없음)
import { createHmac } from "node:crypto";
import { signNaver, levelOf } from "../src/naverAds.js";
test("입찰가 제안: ±30% · 70원 · 10원 단위 · 최고 입찰가 · 방향", () => {
  assert.deepEqual(A.proposeBid(1000, { dir: -1 }), { after: 800, note: "" });
  assert.deepEqual(A.proposeBid(1000, { dir: 1, step: 0.25 }), { after: 1250, note: "" });
  assert.equal(A.proposeBid(1000, { dir: 1, suggested: 1500 }).after, 1300, "±30% 로 묶는다");
  assert.match(A.proposeBid(1000, { dir: 1, suggested: 1500 }).note, /30%/);
  assert.equal(A.proposeBid(1000, { dir: -1, suggested: 900 }).after, 900);
  assert.equal(A.proposeBid(90, { dir: -1 }).after, 70);
  assert.match(A.proposeBid(70, { dir: -1 }).error, /최저/);
  assert.equal(A.proposeBid(1000, { dir: 1, maxBid: 1100 }).after, 1100);
  assert.match(A.proposeBid(1000, { dir: 1, maxBid: 900 }).error, /한도/);
  assert.match(A.proposeBid(1000, { dir: -1, suggested: 1200 }).error, /방향/);
  assert.equal(levelOf("nkw-1"), "keyword"); assert.equal(levelOf("grp-1"), "adgroup"); assert.equal(levelOf("nad-1"), "ad"); assert.equal(levelOf("x"), "");
});

test("네이버 서명: base64(HMAC-SHA256(비밀키, '시각.방법.경로'))", async () => {
  const want = createHmac("sha256", "sec").update("1700000000000.PUT./ncc/keywords").digest("base64");
  assert.equal(await signNaver("sec", "1700000000000", "PUT", "/ncc/keywords"), want);
});

function naverMock(store, { failPut = 0, failNeg = 400 } = {}) {
  const calls = [];
  const fn = async (u, init) => {
    const url = new URL(String(u)), path = url.pathname, m = init.method;
    calls.push({ m, path, query: url.search, h: init.headers, body: init.body ? JSON.parse(init.body) : undefined });
    const j = (status, data) => ({ ok: status < 300, status, json: async () => data });
    if (m === "GET") { const o = store[path.split("/").pop()]; return o ? j(200, { ...o }) : j(404, { code: 1018, title: "not found" }); }
    if (m === "PUT") {
      if (failPut) return j(failPut, { code: 3505, title: "입찰가 오류" });
      const objs = Array.isArray(calls.at(-1).body) ? calls.at(-1).body : [calls.at(-1).body];
      for (const o of objs) store[o.nccKeywordId || o.nccAdgroupId || o.nccAdId] = o;
      return j(200, calls.at(-1).body);
    }
    if (m === "POST") return failNeg ? j(failNeg, { code: 1, title: "unknown" }) : j(200, []);
    return j(405, {});
  };
  return { calls, fn };
}
test("승인형 적용: 미리보기 → 확인 값 그대로 적용 → 기록 · 7일 잠금 · 되돌리기", async () => {
  const rep = { ...REPORT, settings: { margin: 25, step: 0.2 }, period: { since: "2026-11-16", until: "2026-11-29", days: 14 },
    items: [{ id: "nkw-a1", name: "키워드A", campaign: "캠", level: "keyword", cost: 14000, clk: 50, sales: 10000, profit: -11500, verdict: "감액", action: "입찰가 1000원 → 800원", suggestedBid: 800 },
      { id: "nkw-g1", name: "그룹키워드", campaign: "캠", level: "keyword", cost: 1000, clk: 50, profit: 3000, verdict: "증액", suggestedBid: 0 },
      { id: "grp-z9", name: "광고그룹Z", campaign: "캠", level: "adgroup", cost: 5000, clk: 60, profit: -5000, verdict: "중단 검토" }],
    negativeKeywords: [{ term: "무료", campaign: "캠", adgroup: "g", adgroupId: "grp-z9", cost: 3000, clk: 20, reason: "전환 0" }] };
  await api("PUT", "/ads/api/reports/1001", rep);
  const store = {
    "nkw-a1": { nccKeywordId: "nkw-a1", nccAdgroupId: "grp-z9", keyword: "키워드A", bidAmt: 1000, useGroupBidAmt: false, userLock: false },
    "nkw-g1": { nccKeywordId: "nkw-g1", nccAdgroupId: "grp-z9", keyword: "그룹키워드", bidAmt: 70, useGroupBidAmt: true, userLock: false },
    "grp-z9": { nccAdgroupId: "grp-z9", name: "광고그룹Z", bidAmt: 500, userLock: false },
  };
  const c = await A.getClient(env.DB, "1001");
  const keyless = await A.applyAction(env, env.DB, c, { itemId: "nkw-a1", op: "bid_down", preview: true }, rep);
  assert.match(keyless.error, /열쇠/);
  const env2 = { ...env, NAVER_ADS_API_KEY: "key-0000-1111", NAVER_ADS_SECRET: "secret-xyz", NAVER_ADS_CUSTOMER_ID: "999" };
  const mock = naverMock(store);
  const o = { fetchImpl: mock.fn };
  // 미리보기는 네이버 값을 읽기만 한다
  const pv = await A.applyAction(env2, env.DB, c, { itemId: "nkw-a1", op: "bid_down", preview: true }, rep, o);
  assert.deepEqual([pv.preview, pv.before, pv.after], [true, 1000, 800]);
  assert.ok(mock.calls.every((x) => x.m === "GET"));
  const g = mock.calls[0];
  assert.equal(g.path, "/ncc/keywords/nkw-a1");
  assert.equal(g.h["X-Customer"], "1001");
  assert.equal(g.h["X-API-KEY"], "key-0000-1111");
  assert.equal(g.h["X-Signature"], createHmac("sha256", "secret-xyz").update(`${g.h["X-Timestamp"]}.GET./ncc/keywords/nkw-a1`).digest("base64"));
  // 그 사이 값이 바뀐 척, 화면이 본 값과 다르면 멈춘다
  assert.match((await A.applyAction(env2, env.DB, c, { itemId: "nkw-a1", op: "bid_down", expected: "750" }, rep, o)).error, /바뀌었습니다/);
  const ok = await A.applyAction(env2, env.DB, c, { itemId: "nkw-a1", op: "bid_down", expected: "800" }, rep, o);
  assert.equal(ok.ok, true);
  const put = mock.calls.find((x) => x.m === "PUT");
  assert.equal(put.path, "/ncc/keywords");
  assert.equal(put.query, "?fields=bidAmt");
  assert.ok(Array.isArray(put.body) && put.body[0].bidAmt === 800 && put.body[0].useGroupBidAmt === 0 && put.body[0].keyword === "키워드A", "GET 으로 받은 객체 전체를 배열로");
  assert.equal(put.h["X-Signature"], createHmac("sha256", "secret-xyz").update(`${put.h["X-Timestamp"]}.PUT./ncc/keywords`).digest("base64"), "서명 경로에 쿼리를 넣지 않는다");
  const [a] = await A.listActions(env.DB, "1001");
  assert.deepEqual([a.applied, a.op, a.action, a.by_who], [1, "bid_down", "입찰가 낮춤", "operator"]);
  assert.deepEqual(JSON.parse(a.apply_json), { level: "keyword", field: "bidAmt", objId: "nkw-a1", groupBid: false, beforeValue: 1000, afterValue: 800, status: 200 });
  // 7일 잠금 (시뮬레이션: 주 1회가 가장 나음)
  assert.match((await A.applyAction(env2, env.DB, c, { itemId: "nkw-a1", op: "bid_down", preview: true }, rep, o)).error, /7일/);
  // 그룹 입찰가를 쓰는 키워드는 그룹 입찰가(500)에서 계산하고, 이 키워드만 개별 입찰가로 바꾼다
  const gp = await A.applyAction(env2, env.DB, c, { itemId: "nkw-g1", op: "bid_up", preview: true }, rep, o);
  assert.deepEqual([gp.before, gp.after], [500, 600]);
  assert.match(gp.label, /그룹 입찰가 대신/);
  // 광고그룹 끄기: /ncc/adgroups/{id}?fields=userLock 에 객체 그대로, userLock=1
  const pv2 = await A.applyAction(env2, env.DB, c, { itemId: "grp-z9", op: "off", preview: true }, rep, o);
  assert.equal((await A.applyAction(env2, env.DB, c, { itemId: "grp-z9", op: "off", expected: String(pv2.after) }, rep, o)).ok, true);
  const put2 = mock.calls.filter((x) => x.m === "PUT").at(-1);
  assert.deepEqual([put2.path, put2.query, put2.body.userLock, Array.isArray(put2.body)], ["/ncc/adgroups/grp-z9", "?fields=userLock", 1, false]);
  // 최신 리포트에 없는 항목 · 모르는 종류
  assert.match((await A.applyAction(env2, env.DB, c, { itemId: "nkw-none", op: "off", preview: true }, rep, o)).error, /리포트에 없는/);
  // 제외 키워드: 거절되면 직접 등록 안내 + 목록
  const neg = await A.applyAction(env2, env.DB, c, { itemId: "neg:grp-z9|무료", op: "negative", expected: "무료" }, rep, o);
  assert.match(neg.error, /직접 등록/);
  assert.deepEqual(neg.manual, ["무료"]);
  // 네이버 거절은 쉬운 말로
  const bad = naverMock({ ...store, "nkw-x": { nccKeywordId: "nkw-x", bidAmt: 1000 } }, { failPut: 400 });
  const rep2 = { ...rep, items: [...rep.items, { id: "nkw-x", name: "x", campaign: "c", verdict: "감액", cost: 1, clk: 1 }] };
  const p3 = await A.applyAction(env2, env.DB, c, { itemId: "nkw-x", op: "bid_down", preview: true }, rep2, { fetchImpl: bad.fn });
  assert.match((await A.applyAction(env2, env.DB, c, { itemId: "nkw-x", op: "bid_down", expected: String(p3.after) }, rep2, { fetchImpl: bad.fn })).error, /네이버가 요청을 거절했습니다: 입찰가 오류.*3505/);
  // 되돌리기: 이전 입찰가로 · 두 번은 안 된다
  const u = await A.undoAction(env2, env.DB, c, a.id, o);
  assert.equal(u.ok, true);
  assert.equal(store["nkw-a1"].bidAmt, 1000);
  assert.equal(store["nkw-a1"].useGroupBidAmt, 0);
  assert.match((await A.undoAction(env2, env.DB, c, a.id, o)).error, /이미 되돌렸/);
  const off = (await A.listActions(env.DB, "1001")).find((x) => x.op === "off");
  assert.equal((await A.undoAction(env2, env.DB, c, off.id, o)).ok, true);
  assert.equal(store["grp-z9"].userLock, 0);
  await env.DB.prepare("DELETE FROM ads_actions WHERE customer_id='1001'").run();
});

test("승인형 적용 주소는 운영사만 · 열쇠가 있을 때만 대시보드에 단추", async () => {
  const anon = await f("/super/ads/client/1001/apply", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", origin: BASE }, body: "op=off" });
  assert.notEqual(anon.status, 200);
  const tok = await tokenOf("1001");
  const d = (h) => JSON.parse(/<script type="application\/json" id="adsData">([\s\S]*?)<\/script>/.exec(h)[1]);
  assert.equal(d(await (await f(`/ads/r/${tok}`, { headers: { cookie: superJar } })).text()).apply, "", "열쇠가 없으면 단추 없음");
  const env0 = env;
  env = { ...env0, NAVER_ADS_API_KEY: "key-0000-1111", NAVER_ADS_SECRET: "secret-xyz" };
  try {
    assert.equal(d(await (await f(`/ads/r/${tok}`, { headers: { cookie: superJar } })).text()).apply, "/super/ads/client/1001/apply");
    assert.equal(d(await (await f(`/ads/r/${tok}`)).text()).apply, "", "고객에게는 단추가 없다");
    const r = await postForm("/super/ads/client/1001/apply", superJar, { item_id: "nkw-none", op: "off", preview: "1" });
    assert.equal(r.status, 400);
    assert.match((await r.json()).error, /리포트에 없는/);
  } finally { env = env0; }
});

// ── 전환 추적 점검 · 서비스 전 vs 지금 · 서비스 시작일
test("전환 추적 점검: 운영사 콘솔에 페이지 표, 고객 데이터에는 그대로 · 글자 이스케이프", async () => {
  const tracking = { status: "missing", summary: "공통 스크립트 없음", pages: [{ url: "https://shop.example/<x>", ok: false, wcs: false, conversion: false, https: true, status: 200, ms: 320, mobile: true, notes: ["wcslog.js 없음"] }] };
  await api("PUT", "/ads/api/reports/1001", { ...REPORT, tracking, baseline: { since: "2026-09-01", until: "2026-09-30", days: 30, perDay: { cost: 10000, sales: 30000, clk: 50, profit: -500 } }, recentPerDay: { cost: 8000, sales: 33000, clk: 55, profit: 250 } });
  const c = await A.getClient(env.DB, "1001");
  assert.equal(JSON.parse(c.last_tracking).status, "missing");
  const con = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
  assert.match(con, /전환 추적 점검/);
  assert.match(con, /추적 없음/);
  assert.ok(con.includes("https://shop.example/&lt;x&gt;"));
  const data = JSON.parse(/<script type="application\/json" id="adsData">([\s\S]*?)<\/script>/.exec(await (await f(`/ads/r/${c.token}`)).text())[1]);
  assert.equal(data.report.tracking.status, "missing");
  assert.equal(data.report.baseline.perDay.cost, 10000);
  assert.equal(typeof data.appliedSaved, "number");
});

test("서비스 시작일: 처음 발송을 켤 때 오늘로 · 운영사가 고칠 수 있고 · sync 응답에", async () => {
  await env.DB.prepare("UPDATE ads_clients SET started_at='', enabled=0 WHERE customer_id='1002'").run();
  await postForm("/super/ads/client/1002", superJar, { name: "n", enabled: "1" });
  assert.equal((await A.getClient(env.DB, "1002")).started_at, A.kstToday());
  await postForm("/super/ads/client/1002", superJar, { name: "n", enabled: "1", started_at: "2026-10-01" });
  assert.equal((await A.getClient(env.DB, "1002")).started_at, "2026-10-01");
  await postForm("/super/ads/client/1002", superJar, { name: "n", started_at: "2026-13-45" });
  assert.equal((await A.getClient(env.DB, "1002")).started_at, "2026-10-01", "틀린 날짜면 그대로");
  const j = await (await api("POST", "/ads/api/clients/sync", { clients: [] })).json();
  assert.equal(j.clients["1002"].startedAt, "2026-10-01");
  assert.equal(j.clients["1002"].tuning, null);
});

test("월간 보고서: 다음 달에 먼저 할 일은 그 보고서 것, 없으면 바로 지난달만 지금 목록으로", async () => {
  const { nextTodos, lastMonthKst, settleLine } = await import("../src/adsPages.js");
  assert.equal(lastMonthKst(Date.parse("2026-12-31T15:30:00Z")), "2026-12", "한국 시각으로 1월 1일이면 12월");
  assert.equal(nextTodos([], true), "");
  // 한 달 결산에는 하루하루 바뀌는 충전 잔액을 적지 않는다
  assert.equal(nextTodos([{ id: "money:bizmoney", title: "비즈머니 충전, 잔액 2,000원", why: "내일쯤" }, { title: "비즈머니 충전, 잔액 9원" }], false), "");
  const plan = [{ title: "광고 <b>충전</b>하기", why: "이틀치 남음", how: "manual" }, { title: "입찰가 낮추기", effect: "한 달 약 1만원 절약", how: "auto" }];
  assert.match(nextTodos(plan, true), /&lt;b&gt;충전[\s\S]*담당자와 상의[\s\S]*한 달 약 1만원 절약 · 자동 운영이 알아서/);
  assert.doesNotMatch(nextTodos(plan, false), /자동 운영이/);
  const url = async (ym) => (await f(`/ads/r/${await tokenOf("1001")}/m/${ym}`)).text();
  await api("PUT", "/ads/api/reports/1001/monthly/2025-02", { ...MONTHLY, month: "2025-02", next: plan });
  assert.match(await url("2025-02"), /다음 달에 먼저 할 일/);
  // 8일에 숫자만 다시 맞춰도 1일에 보낸 할 일은 그대로, 언제 맞췄는지 적힘
  await api("PUT", "/ads/api/reports/1001/monthly/2025-02", { ...MONTHLY, month: "2025-02", next: [{ title: "바뀐 할 일" }], settledOn: "2025-03-08" });
  const again = await A.getMonthly(env.DB, "1001", "2025-02");
  assert.deepEqual(again.next, plan); assert.match(settleLine(again), /3월 8일에 숫자를 다시/);
  assert.match(settleLine({ settleOn: "2027-01-08" }), /1월 8일에 숫자를 한 번 더/); assert.equal(settleLine({}), "");
  await api("PUT", "/ads/api/reports/1001/monthly/2025-01", { ...MONTHLY, month: "2025-01" });
  assert.doesNotMatch(await url("2025-01"), /다음 달에 먼저 할 일/, "오래된 달에 지금 할 일이 붙지 않음");
});

test("월간 보고서: 서비스 전 vs 이번 달 하루 평균", async () => {
  await api("PUT", "/ads/api/reports/1001/monthly/2026-11", { ...MONTHLY, month: "2026-11", period: { since: "2026-11-01", until: "2026-11-30", days: 30 }, totals: { cost: 240000, clk: 1500, sales: 900000, profit: 30000 },
    baseline: { since: "2026-09-01", until: "2026-09-30", perDay: { cost: 10000, clk: 40, sales: 30000, profit: -500 } } });
  const h = await (await f(`/ads/r/${await tokenOf("1001")}/m/2026-11`)).text();
  assert.match(h, /서비스 전 vs 이번 달/);
  assert.match(h, /▼ 20%/, "광고비 하루 8,000 vs 10,000");
});

// ── 기준값 자동 조정
test("조치 목록 API: 연동 키 · since 형식 · 조치 전후 하루 평균", async () => {
  assert.equal((await api("GET", "/ads/api/actions", null, "")).status, 401);
  assert.equal((await api("GET", "/ads/api/actions?since=2026/11/01")).status, 400);
  await env.DB.prepare(`INSERT INTO ads_actions (customer_id, platform, item_id, item_name, action, done_at, before_json, op, applied)
    VALUES ('1001','naver','kw1','키워드','광고 끔','2026-11-02T00:00:00Z',?, '', 0)`).bind(JSON.stringify({ days: 14, perDay: { cost: 1000, profit: -500, sales: 100 } })).run();
  await env.DB.prepare(`INSERT INTO ads_actions (customer_id, platform, item_id, action, done_at, before_json, op, applied, undone_at)
    VALUES ('1001','naver','kw9','입찰가 낮춤','2026-11-02T00:00:00Z','{}','bid_down',1,'2026-11-03')`).run();
  const j = await (await api("GET", "/ads/api/actions?since=2026-11-01")).json();
  const a = j.actions.find((x) => x.itemId === "kw1");
  assert.deepEqual([a.customerId, a.action, a.applied, a.before.costPerDay, a.before.profitPerDay], ["1001", "off", false, 1000, -500]);
  assert.ok(a.after === null || typeof a.after.costPerDay === "number");
  assert.ok(!j.actions.some((x) => x.itemId === "kw9"), "되돌린 조치는 빼고 보낸다");
  await env.DB.prepare("DELETE FROM ads_actions WHERE customer_id='1001'").run();
});

test("기준값 조정 API: 범위 검사 · 저장 · sync 응답 · 콘솔 표시 · 기본값으로", async () => {
  assert.equal((await api("PUT", "/ads/api/clients/1001/tuning", { upRatio: 5, downRatio: 0.8, step: 0.2 })).status, 400);
  assert.equal((await api("PUT", "/ads/api/clients/1001/tuning", { upRatio: 1.2, downRatio: 1.2, step: 0.2 })).status, 400);
  assert.equal((await api("PUT", "/ads/api/clients/1001/tuning", { upRatio: 1.2, downRatio: 0.8, step: 0.5 })).status, 400);
  assert.equal((await api("PUT", "/ads/api/clients/9999/tuning", { upRatio: 1.2, downRatio: 0.8, step: 0.25 })).status, 404);
  const ok = await api("PUT", "/ads/api/clients/1001/tuning", { upRatio: 1.2, downRatio: 0.8, step: 0.25, basis: { n: 12, successRate: 0.6 } });
  assert.equal(ok.status, 200);
  const j = await (await api("POST", "/ads/api/clients/sync", { clients: [] })).json();
  assert.deepEqual([j.clients["1001"].tuning.upRatio, j.clients["1001"].tuning.step, j.clients["1001"].tuning.basis.n], [1.2, 0.25, 12]);
  const con = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
  assert.match(con, /자동 조정된 기준: 증액 1\.2배 · 감액 0\.8배 · 조정폭 25% \(조치 12건 기준\)/);
  await postForm("/super/ads/client/1001/tuning/reset", superJar, {});
  assert.equal((await A.getClient(env.DB, "1001")).tuning, "");
});

// ── 인정할 전환 · 반품률 · 상품별 마진율 · 실험 켜기
test("고객 설정: 인정할 전환 · 반품·취소율 · 실험, 검사 후 sync 응답에", async () => {
  await postForm("/super/ads/client/1002", superJar, { name: "n", conv_basis: "purchase_direct", refund_rate: "12.5", experiment: "1" });
  let j = (await (await api("POST", "/ads/api/clients/sync", { clients: [] })).json()).clients["1002"];
  assert.deepEqual([j.convBasis, j.refundRate, j.experiment], ["purchase_direct", 12.5, true]);
  await postForm("/super/ads/client/1002", superJar, { name: "n", conv_basis: "bogus", refund_rate: "95" });
  j = (await (await api("POST", "/ads/api/clients/sync", { clients: [] })).json()).clients["1002"];
  assert.deepEqual([j.convBasis, j.refundRate, j.experiment], ["purchase_direct", 80, false], "모르는 값은 그대로, 80% 위는 80");
  await postForm("/super/ads/client/1002", superJar, { name: "n", refund_rate: "" });
  j = (await (await api("POST", "/ads/api/clients/sync", { clients: [] })).json()).clients["1002"];
  assert.equal(j.refundRate, null, "비우면 자동(null)");
  assert.equal(j.convBasis, "purchase_direct");
});

test("상품별 마진율: 마진 계산기 CSV(BOM · 따옴표) · 한 줄 추가/빼기 · 범위 · 500개 상한", async () => {
  const csv = '﻿"상품명","판매가","마진율(%)"\r\n"사과, 5kg",30000,"25.5"\r\n배,20000,150\r\n"<b>귤</b>",10000,12\r\n';
  const r1 = await postForm("/super/ads/client/1002/margins", superJar, { op: "csv", csv });
  assert.match(decodeURIComponent(r1.headers.get("location")), /2개를 읽었습니다 \(마진율이 1~100 이 아닌 1줄은 뺐습니다\)/);
  let m = (await (await api("POST", "/ads/api/clients/sync", { clients: [] })).json()).clients["1002"].productMargins;
  assert.deepEqual(m, { "사과, 5kg": 25.5, "<b>귤</b>": 12 });
  await postForm("/super/ads/client/1002/margins", superJar, { op: "add", name: "  배  ", margin: "30" });
  await postForm("/super/ads/client/1002/margins", superJar, { op: "remove", name: "사과, 5kg" });
  m = A.parseMargins((await A.getClient(env.DB, "1002")).product_margins);
  assert.deepEqual(m, { "<b>귤</b>": 12, "배": 30 });
  assert.match((await postForm("/super/ads/client/1002/margins", superJar, { op: "csv", csv: "a,b\n1,2" })).headers.get("location"), /err=1/);
  assert.match((await postForm("/super/ads/client/1002/margins", superJar, { op: "add", name: "x", margin: "0" })).headers.get("location"), /err=1/);
  const big = "상품명,마진율(%)\n" + Array.from({ length: 501 }, (_, i) => `상품${i},20`).join("\n");
  assert.match(decodeURIComponent((await postForm("/super/ads/client/1002/margins", superJar, { op: "csv", csv: big })).headers.get("location")), /500개까지/);
  const h = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
  assert.ok(h.includes("&lt;b&gt;귤&lt;/b&gt;") && !h.includes("<b>귤</b>"));
  assert.match(h, /상품별 마진율 <span class="badge badge-ok">2개/);
  await postForm("/super/ads/client/1002/margins", superJar, { op: "clear" });
  assert.equal((await A.getClient(env.DB, "1002")).product_margins, "");
});

test("월간 보고서: 매출을 못 세는 계정은 캠페인 판단을, 마진율을 안 받은 계정은 이익 금액을 보이지 않음", async () => {
  const c = await A.getClient(env.DB, "1001");
  const url = `/ads/r/${await tokenOf("1001")}/m/2026-07`;
  const base = { ...REPORT, kind: "monthly", month: "2026-07", period: { since: "2026-07-01", until: "2026-07-31", days: 31 },
    totals: { cost: 100000, clk: 200, sales: 270000, profit: -32500, roas: 2.7 }, summary: ["요약"], daily: [{ date: "2026-07-01", cost: 100000, profit: -32500 }],
    campaigns: [{ id: "cmp-a", name: "지어낸캠페인", cost: 100000, clk: 200, sales: 270000, realRoas: 2.7, profit: -32500, verdict: "중단 검토" }],
    items: [{ id: "k1", name: "지어낸키워드", campaign: "지어낸캠페인", cost: 100000, clk: 200, sales: 270000, profit: -32500, verdict: "감액", action: "입찰가 −20% 낮추기" }] };
  const show = async (m) => { await D.run(env.DB, "DELETE FROM ads_monthly WHERE customer_id=? AND month='2026-07'", c.customer_id);
    await D.run(env.DB, "INSERT INTO ads_monthly (customer_id, month, json, updated_at) VALUES (?,?,?,?)", c.customer_id, "2026-07", JSON.stringify(m), "2026-08-01T00:00:00Z");
    return (await f(url)).text(); };
  // 추적 없음
  const e = await show({ ...base, mode: "efficiency", prevMonth: { month: "2026-06", days: 30, cost: 0, clk: 0, sales: 0 } });
  assert.ok(e.includes("지어낸캠페인"));
  assert.doesNotMatch(e, /중단 검토|판단<\/th>/);
  assert.match(e, /세지 않음/);
  assert.match(e, /입찰가를 낮출 키워드/);
  assert.doesNotMatch(e, /견준 변화입니다/, "견줄 숫자가 없으면 화살표 설명도 없음");
  // 쉰 달: 빈 그래프를 그리지 않음
  assert.doesNotMatch(await show({ ...base, mode: "efficiency", daily: [{ date: "2026-07-01", cost: 0 }] }), /일별 광고비/);
  // 마진율 입력 전
  const n = await show({ ...base, mode: "profit", settings: { margin: 25, marginConfirmed: false }, prevMonth: { month: "2026-06", days: 30, cost: 100000, clk: 200, sales: 270000, profit: 1 } });
  assert.doesNotMatch(n, /실제 이익|남은 돈<|32,500|마진 25%/);
  assert.match(n, /마진율 입력 전/);
  assert.match(n, /2\.7배/);
  assert.match(n, /270,000원<\/b><span class="ads-kpi-s"><span class="ads-delta-down">▼ 3%/, "매출도 하루 평균으로 견줌");
  // 마진율 확인됨: 그대로 이익을 보임
  assert.match(await show({ ...base, mode: "profit", settings: { margin: 25, marginConfirmed: true } }), /광고로 실제 남은 돈/);
  await D.run(env.DB, "DELETE FROM ads_monthly WHERE customer_id=? AND month='2026-07'", c.customer_id);
});

test("할 일 표가 빠진 리포트: 콘솔에 모아 보이고 단추 하나로 그 고객들만 다시 분석", async () => {
  const con = async () => (await f("/super/ads", { headers: { cookie: superJar } })).text();
  const { plan: _p, ...none } = REPORT;
  await api("PUT", "/ads/api/reports/1001", { ...none, totals: { ...REPORT.totals, cost: 100000 } });
  assert.ok((await A.noPlanIds(env.DB)).includes("1001"));
  assert.match(await con(), /id="ads-noplan"[\s\S]*?name="only" value="[\d,]*1001/);
  await postForm("/super/ads/run", superJar, { mode: "test", only: "1001,1002,1003,1004,1005,1006,1007" });
  assert.equal(JSON.parse(await D.getSetting(env.DB, A.RUN_REQ_KEY)).only.split(",").length, 7);
  assert.match(await con(), /다시 분석을 요청했습니다/);
  // 할 일이 정말 없는 날(빈 표)은 알리지 않음
  await api("PUT", "/ads/api/reports/1001", { ...none, totals: { ...REPORT.totals, cost: 100000 }, plan: [] });
  assert.ok(!(await A.noPlanIds(env.DB)).includes("1001"));
});

test("추천 적중률: 운영사 콘솔 · 월간 보고서에 (숫자 검사 · 이스케이프)", async () => {
  const backtest = { stopPrecision: 0.82, upPrecision: 1.7, summary: "끄기 추천 11건 중 9건 <맞음>", windows: [{ verdict: "1주 전", outcome: "손해 줄어듦", stop: { n: 11, correct: 9 }, up: { n: 4, correct: 3 } }] };
  await api("PUT", "/ads/api/reports/1001", { ...REPORT, backtest });
  const b = JSON.parse((await A.getClient(env.DB, "1001")).last_backtest);
  assert.deepEqual([b.stopPrecision, b.upPrecision], [0.82, null], "0~1 밖의 비율은 버린다");
  const con = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
  assert.match(con, /추천 적중률 \(지난 4주 검증\): 끄기 추천 적중 82% · 증액 추천 적중 -/);
  assert.ok(con.includes("&lt;맞음&gt;"));
  assert.match(con, /9\/11/);
  const mh = await (await f(`/ads/r/${await tokenOf("1001")}/m/2026-11`)).text();
  assert.match(mh, /추천 적중률 \(지난 4주 검증\)/);
});

test("적용 확장: 새 키워드 등록(되돌리면 끔) · 진 문구 끄기 · 하루 예산 +20%(증액 · 유지만) · 대조군은 손대지 않음", async () => {
  const rep = { ...REPORT, settings: { margin: 25, step: 0.2 }, period: { since: "2026-11-16", until: "2026-11-29", days: 14 },
    items: [{ id: "nkw-c1", name: "대조군키워드", campaign: "캠", verdict: "감액", experiment: "control", cost: 100, clk: 50 }],
    positiveKeywords: [{ term: "새 검색어", campaign: "캠", adgroup: "g", adgroupId: "grp-p1", clk: 30, cost: 9000, ctr: 0.03 }, { term: "그룹없음", clk: 1 }],
    adTests: [{ adgroup: "g", campaign: "캠", winner: "A", loserAdId: "nad-l1", loser: "B", winnerCtr: 0.04, loserCtr: 0.01 }],
    budgetLimited: [{ campaignId: "cmp-b1", campaign: "캠B", budget: 30000, spent: 30000, verdict: "증액" }, { campaignId: "cmp-b2", campaign: "캠C", budget: 10000, verdict: "감액" }] };
  await api("PUT", "/ads/api/reports/1001", rep);
  const store = { "nad-l1": { nccAdId: "nad-l1", userLock: false }, "cmp-b1": { nccCampaignId: "cmp-b1", name: "캠B", dailyBudget: 30000, useDailyBudget: true }, "cmp-b2": { nccCampaignId: "cmp-b2", dailyBudget: 10000 } };
  const calls = [];
  const fetchImpl = async (u, init) => {
    const url = new URL(String(u)), m = init.method, body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ m, path: url.pathname, query: url.search, body, h: init.headers });
    const j = (st, d) => ({ ok: st < 300, status: st, json: async () => d });
    if (m === "POST" && url.pathname === "/ncc/keywords") { const k = { nccKeywordId: "nkw-new1", nccAdgroupId: url.searchParams.get("nccAdgroupId"), keyword: body[0].keyword, userLock: false }; store[k.nccKeywordId] = k; return j(200, [k]); }
    if (m === "GET") { const o = store[url.pathname.split("/").pop()]; return o ? j(200, { ...o }) : j(404, {}); }
    if (m === "PUT") { const o = Array.isArray(body) ? body[0] : body; store[o.nccKeywordId || o.nccAdId || o.nccCampaignId] = o; return j(200, body); }
    return j(400, {});
  };
  const o = { fetchImpl };
  const env2 = { ...env, NAVER_ADS_API_KEY: "key-0000-1111", NAVER_ADS_SECRET: "secret-xyz" };
  const c = await A.getClient(env.DB, "1001");
  const go = async (itemId, op) => {
    const p = await A.applyAction(env2, env.DB, c, { itemId, op, preview: true }, rep, o);
    if (!p.preview) return p;
    return A.applyAction(env2, env.DB, c, { itemId, op, expected: String(p.after) }, rep, o);
  };
  // 대조군
  assert.match((await go("nkw-c1", "bid_down")).error, /대조군/);
  // 새 키워드
  assert.equal((await go("pos:grp-p1|새 검색어", "add_keyword")).ok, true);
  const post = calls.find((x) => x.m === "POST");
  assert.deepEqual([post.path, post.query, post.body], ["/ncc/keywords", "?nccAdgroupId=grp-p1", [{ keyword: "새 검색어" }]]);
  assert.equal(post.h["X-Signature"], createHmac("sha256", "secret-xyz").update(`${post.h["X-Timestamp"]}.POST./ncc/keywords`).digest("base64"));
  assert.match((await go("pos:|그룹없음", "add_keyword")).error, /직접 등록/);
  // 3위 예상 입찰가가 그룹 기본값보다 싸면 그 값으로 시작, 비싸면 그룹 기본값 그대로
  rep.positiveKeywords.push({ term: "싼말", campaign: "캠", adgroup: "g", adgroupId: "grp-p1", bid: 420 }, { term: "비싼말", campaign: "캠", adgroup: "g", adgroupId: "grp-p1", bid: 5000 });
  store["grp-p1"] = { nccAdgroupId: "grp-p1", bidAmt: 900 };
  assert.equal((await go("pos:grp-p1|싼말", "add_keyword")).ok, true);
  assert.deepEqual(calls.filter((x) => x.m === "POST").at(-1).body, [{ keyword: "싼말", bidAmt: 420, useGroupBidAmt: false }]);
  assert.equal((await go("pos:grp-p1|비싼말", "add_keyword")).ok, true);
  assert.deepEqual(calls.filter((x) => x.m === "POST").at(-1).body, [{ keyword: "비싼말" }]);
  assert.deepEqual([A.newKeywordBid(425, 900), A.newKeywordBid(30, 900), A.newKeywordBid(0, 900), A.newKeywordBid(0, 900, 500), A.newKeywordBid(800, 900, 500), A.newKeywordBid(420, 0)], [420, 70, 0, 500, 500, 0]);
  // 진 문구 끄기
  assert.equal((await go("nad-l1", "off")).ok, true);
  const putAd = calls.filter((x) => x.m === "PUT").at(-1);
  assert.deepEqual([putAd.path, putAd.query, putAd.body.userLock], ["/ncc/ads/nad-l1", "?fields=userLock", 1]);
  // 예산
  const pb = await A.applyAction(env2, env.DB, c, { itemId: "cmp-b1", op: "budget_up", preview: true }, rep, o);
  assert.deepEqual([pb.before, pb.after], [30000, 36000]);
  assert.equal((await A.applyAction(env2, env.DB, c, { itemId: "cmp-b1", op: "budget_up", expected: "36000" }, rep, o)).ok, true);
  const putB = calls.filter((x) => x.m === "PUT").at(-1);
  assert.deepEqual([putB.path, putB.query, putB.body.dailyBudget, putB.body.name], ["/ncc/campaigns/cmp-b1", "?fields=budget", 36000, "캠B"]);
  assert.match((await go("cmp-b2", "budget_up")).error, /증액/);
  assert.match((await go("cmp-b1", "bid_down")).error, /7일|예산 올리기만/);
  // 기록 · 되돌리기
  const acts = await A.listActions(env.DB, "1001");
  const add = acts.find((x) => x.op === "add_keyword" && JSON.parse(x.apply_json).afterValue === "새 검색어"), bud = acts.find((x) => x.op === "budget_up");
  assert.equal(JSON.parse(add.apply_json).objId, "nkw-new1");
  assert.equal((await A.undoAction(env2, env.DB, c, add.id, o)).ok, true);
  assert.equal(store["nkw-new1"].userLock, 1, "새로 만든 키워드는 되돌리면 꺼진다");
  const putK = calls.filter((x) => x.m === "PUT").at(-1);
  assert.deepEqual([putK.path, putK.query, Array.isArray(putK.body)], ["/ncc/keywords", "?fields=userLock", true]);
  assert.equal((await A.undoAction(env2, env.DB, c, bud.id, o)).ok, true);
  assert.equal(store["cmp-b1"].dailyBudget, 30000);
  // 예산 변경이 거절되면 직접 바꾸는 안내
  await env.DB.prepare("DELETE FROM ads_actions WHERE customer_id='1001'").run();
  const failing = async (u, init) => (init.method === "PUT" ? { ok: false, status: 400, json: async () => ({ code: 1, title: "bad field" }) } : fetchImpl(u, init));
  const p2 = await A.applyAction(env2, env.DB, c, { itemId: "cmp-b1", op: "budget_up", preview: true }, rep, { fetchImpl: failing });
  assert.match((await A.applyAction(env2, env.DB, c, { itemId: "cmp-b1", op: "budget_up", expected: String(p2.after) }, rep, { fetchImpl: failing })).error, /직접 변경/);
  await env.DB.prepare("DELETE FROM ads_actions WHERE customer_id='1001'").run();
});

test("효과 검증 실험: 처음 리포트에서 기준을 찍고, 한 기간 뒤 이중차분 · 다시 시작", async () => {
  await env.DB.prepare("DELETE FROM ads_experiments").run();
  const today = A.kstToday(), plus = (k) => new Date(Date.parse(today + "T00:00:00Z") + k * 86400000).toISOString().slice(0, 10);
  const first = { ...REPORT, experiment: { test: 1, control: 1, note: "절반만 추천대로" }, period: { since: plus(-13), until: today, days: 14 },
    items: [{ id: "nkw-t1", name: "실험", experiment: "test", profit: -1400, cost: 2800, sales: 5600 }, { id: "nkw-k1", name: "대조", experiment: "control", profit: -1400, cost: 2800, sales: 5600 }, { id: "nkw-x", name: "밖", profit: 0 }] };
  await api("PUT", "/ads/api/reports/1001", first);
  let e = await A.getExperiment(env.DB, "1001");
  assert.deepEqual([e.startedAt, e.nTest, e.nControl, e.result], [today, 1, 1, null]);
  // 아직 한 기간이 안 찼다
  await api("PUT", "/ads/api/reports/1001", first);
  e = await A.getExperiment(env.DB, "1001");
  assert.equal(e.result.measuring, true);
  assert.match(A.experimentLine(e), /효과 검증 실험 중/);
  // 시작 다음 날부터의 기간: 실험군 하루 -100 → +50, 대조군은 사라짐(0) → (150) − (100) = 50
  await api("PUT", "/ads/api/reports/1001", { ...first, period: { since: plus(1), until: plus(14), days: 14 }, items: [{ id: "nkw-t1", experiment: "test", profit: 700, cost: 1400, sales: 8400 }] });
  e = await A.getExperiment(env.DB, "1001");
  assert.deepEqual([e.result.measuring, e.result.diff, e.status], [false, 50, "measured"]);
  assert.equal(A.experimentLine(e), "실험 결과: 추천을 따른 쪽이 항목 하나당 하루 평균 50원 더 남음 (1개 vs 1개)");
  const data = JSON.parse(/<script type="application\/json" id="adsData">([\s\S]*?)<\/script>/.exec(await (await f(`/ads/r/${await tokenOf("1001")}`)).text())[1]);
  assert.match(data.experiment, /50원 더 남음/);
  const con = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
  assert.match(con, /실험 다시 시작/);
  await postForm("/super/ads/client/1001/experiment/reset", superJar, {});
  assert.equal(await A.getExperiment(env.DB, "1001"), null);
});

// ---------- 보안·정확성 검토에서 나온 문제들 (다시 생기지 않게) ----------
test("적용 안전장치: 최고 입찰가가 ±30%·최저 입찰가를 우회하지 못함", () => {
  assert.match(A.proposeBid(1000, { dir: -1, maxBid: 500 }).error, /30%/);          // −50% 가 될 뻔
  assert.match(A.proposeBid(200, { dir: -1, maxBid: 70 }).error, /30%/);
  assert.equal(A.proposeBid(1000, { dir: -1, maxBid: 900 }).after, 800);            // 한도 안이면 그대로
  assert.equal(A.proposeBid(1000, { dir: 1, maxBid: 1100 }).after, 1100);
});

test("적용 안전장치: 되돌리기는 그 사이 바뀐 값·더 최근 적용을 덮어쓰지 않음, 판정·리포트 나이·부모 대조군 확인", async () => {
  const rep = { ...REPORT, generatedAt: new Date().toISOString(), settings: { margin: 25, step: 0.2 },
    items: [{ id: "nkw-u1", name: "U1", campaign: "캠", campaignId: "cmp-u", adgroupId: "grp-u", level: "keyword", cost: 1000, clk: 50, profit: -500, verdict: "감액" },
      { id: "nkw-u2", name: "U2", campaign: "캠", campaignId: "cmp-u", adgroupId: "grp-u", level: "keyword", cost: 1000, clk: 50, profit: 900, verdict: "증액" },
      { id: "nkw-c9", name: "C9", campaign: "캠", campaignId: "cmp-x", adgroupId: "grp-x", level: "keyword", cost: 1000, clk: 50, profit: -500, verdict: "감액", experiment: "control" },
      { id: "grp-x", name: "그룹X", campaign: "캠", campaignId: "cmp-x", level: "adgroup", cost: 1000, clk: 50, profit: -500, verdict: "감액" },
      { id: "cmp-x", name: "캠X", campaign: "캠X", level: "campaign", cost: 1000, clk: 50, profit: 500, verdict: "증액" }],
    positiveKeywords: [{ term: "새말", adgroupId: "grp-x", campaign: "캠", clk: 9, cost: 100 }] };
  await api("PUT", "/ads/api/reports/1001", rep);
  const store = { "nkw-u1": { nccKeywordId: "nkw-u1", nccAdgroupId: "grp-u", bidAmt: 1000, useGroupBidAmt: false, userLock: false },
    "nkw-u2": { nccKeywordId: "nkw-u2", nccAdgroupId: "grp-u", bidAmt: 1000, useGroupBidAmt: false, userLock: false },
    "grp-x": { nccAdgroupId: "grp-x", bidAmt: 500, userLock: false }, "cmp-x": { nccCampaignId: "cmp-x", dailyBudget: 10000 } };
  const env2 = { ...env, NAVER_ADS_API_KEY: "key-0000-1111", NAVER_ADS_SECRET: "secret-xyz", NAVER_ADS_CUSTOMER_ID: "999" };
  const mock = naverMock(store), o = { fetchImpl: mock.fn };
  const c = await A.getClient(env.DB, "1001");
  const go = async (itemId, op, r = rep) => {
    const p = await A.applyAction(env2, env.DB, c, { itemId, op, preview: true }, r, o);
    return p.preview ? A.applyAction(env2, env.DB, c, { itemId, op, expected: String(p.after) }, r, o) : p;
  };
  // 판정과 맞지 않는 적용은 서버가 거부 (손해 중 키워드 입찰가 올리기)
  assert.match((await go("nkw-u1", "bid_up")).error, /판단이/);
  // 부모(광고그룹·캠페인) 아래 대조군이 있으면 그룹 입찰가·예산·키워드 추가 거부
  assert.match((await go("grp-x", "bid_down")).error, /대조군/);
  assert.match((await go("cmp-x", "budget_up")).error, /대조군/);
  assert.match((await go("pos:grp-x|새말", "add_keyword")).error, /대조군/);
  // 오래된 리포트로는 적용 안 함
  const old = { ...rep, generatedAt: new Date(Date.now() - 5 * 86400000).toISOString() };
  assert.match((await A.applyAction(env2, env.DB, c, { itemId: "nkw-u2", op: "bid_up", expected: "1200" }, old, o)).error, /오래돼/);
  // 적용 → 사람이 광고시스템에서 값을 바꿈 → 되돌리기는 덮어쓰지 않음
  assert.equal((await go("nkw-u1", "bid_down")).ok, true);
  store["nkw-u1"].bidAmt = 950;
  const [a1] = (await A.listActions(env.DB, "1001")).filter((x) => x.item_id === "nkw-u1");
  assert.match((await A.undoAction(env2, env.DB, c, a1.id, o)).error, /달라 되돌리지 않습니다/);
  assert.equal(store["nkw-u1"].bidAmt, 950);
  // 값이 그대로면 되돌림
  store["nkw-u1"].bidAmt = 800;
  assert.equal((await A.undoAction(env2, env.DB, c, a1.id, o)).ok, true);
  assert.equal(store["nkw-u1"].bidAmt, 1000);
  // 더 최근 적용이 있으면 옛 적용은 되돌리지 않음
  assert.equal((await go("nkw-u2", "bid_up")).ok, true);
  await env.DB.prepare("UPDATE ads_actions SET done_at=? WHERE item_id='nkw-u2'").bind(new Date(Date.now() - 8 * 86400000).toISOString()).run();
  store["nkw-u2"] = { ...store["nkw-u2"] };
  const newer = (await go("nkw-u2", "bid_up"));
  assert.equal(newer.ok, true);
  const olds = (await A.listActions(env.DB, "1001")).filter((x) => x.item_id === "nkw-u2").sort((x, y) => x.id - y.id);
  assert.match((await A.undoAction(env2, env.DB, c, olds[0].id, o)).error, /더 최근에 적용/);
});

test("동시에 두 번 눌러도 한 번만 적용 · 하루 한도는 동시에 눌러도 넘지 않음", async () => {
  const rep = { ...REPORT, generatedAt: new Date().toISOString(), settings: { step: 0.2 },
    items: [{ id: "nkw-r1", name: "R1", campaign: "캠", level: "keyword", cost: 1000, clk: 50, profit: -500, verdict: "감액" }] };
  await api("PUT", "/ads/api/reports/1001", rep);
  const store = { "nkw-r1": { nccKeywordId: "nkw-r1", nccAdgroupId: "grp-r", bidAmt: 1000, useGroupBidAmt: false } };
  const mock = naverMock(store);
  const slow = async (u, init) => { await new Promise((r) => setTimeout(r, 20)); return mock.fn(u, init); };
  const env2 = { ...env, NAVER_ADS_API_KEY: "key-0000-1111", NAVER_ADS_SECRET: "secret-xyz", NAVER_ADS_CUSTOMER_ID: "999" };
  const c = await A.getClient(env.DB, "1001");
  const both = await Promise.all([1, 2].map(() => A.applyAction(env2, env.DB, c, { itemId: "nkw-r1", op: "bid_down", expected: "800" }, rep, { fetchImpl: slow })));
  assert.equal(both.filter((r) => r.ok).length, 1);
  assert.equal(mock.calls.filter((x) => x.m === "PUT").length, 1);
  const results = await Promise.all(Array.from({ length: 30 }, () => A.takeQuota(env.DB, "test:race", 5, "2026-12-01")));
  assert.equal(results.filter(Boolean).length, 5);
});

test("되돌린 적용은 '아낀 광고비' 합계에서 빠짐 · AI 질문에 보내는 양은 상한", () => {
  const eff = { measuring: false, saved: 1000 };
  assert.equal(A.totalSaved([{ effect: eff }, { effect: eff, undone_at: "2026-11-30" }]), 1000);
  const huge = { ...REPORT, summary: ["가".repeat(300000)] };
  return import("../src/adsAi.js").then((ai) => assert.ok(ai.compactContext(huge, { totals: {}, summary: ["x".repeat(500000)] }, null).length <= ai.CONTEXT_MAX_CHARS));
});

test("광고 계정 전용 네이버 키: 콘솔에서 저장(잠금) → 화면엔 안 보이고, 연동 키로만 꺼냄", async () => {
  await api("POST", "/ads/api/clients/sync", { clients: [{ id: "8801", name: "키저장" }] });
  const save = await postForm("/super/ads/client/8801", superJar, { name: "키저장", enabled: "1", margin: "25",
    naver_api_key: "acct-key-abcdef", naver_secret: "acct-secret-123456" });
  assert.equal(save.status, 303);
  const row = await D.first(env.DB, "SELECT naver_creds FROM ads_clients WHERE customer_id='8801'");
  assert.ok(row.naver_creds.startsWith("v2.") && !row.naver_creds.includes("acct-key"));
  const page = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
  assert.ok(!page.includes("acct-key-abcdef") && !page.includes("acct-secret-123456"));
  assert.match(page, /저장됨/);
  assert.equal((await api("GET", "/ads/api/credentials", null, "")).status, 401);
  const got = await (await api("GET", "/ads/api/credentials")).json();
  assert.deepEqual(got.accounts.find((a) => a.customerId === "8801"), { customerId: "8801", name: "키저장", apiKey: "acct-key-abcdef", secret: "acct-secret-123456" });
  // 한 칸만 채우면 바꾸지 않음
  const bad = await postForm("/super/ads/client/8801", superJar, { name: "키저장", enabled: "1", margin: "25", naver_api_key: "only-one-key" });
  assert.equal(bad.status, 303);
  assert.equal((await D.first(env.DB, "SELECT naver_creds FROM ads_clients WHERE customer_id='8801'")).naver_creds, row.naver_creds);
});

test("고객이 자기 링크로 설정: 마진 · 목표 · 자동 운영 동의 · 네이버 키(저장 전 네이버에 확인)", async () => {
  await api("POST", "/ads/api/clients/sync", { clients: [{ id: "8802", name: "직접설정" }] });
  const c = await A.getClient(env.DB, "8802");
  const url = `/ads/r/${c.token}/setup`;
  const page = await f(url);
  assert.equal(page.status, 200);
  const h = await page.text();
  assert.match(h, /순마진율/);
  assert.match(h, /id="mode"><h2 class="ads-h3">운영 방식/, "아침 메일의 '자동 운영 켜기' 링크(#mode)가 이 칸으로 바로 온다");
  const csrf = csrfIn(h);
  const post = (body, cookie = "") => f(url, { method: "POST", headers: { origin: BASE, "content-type": "application/x-www-form-urlencoded", ...(cookie ? { cookie } : {}) },
    body: new URLSearchParams({ _csrf: csrf || "x", ...body }) });
  const jar = jarOf(page);
  let r = await post({ margin: "0" }, jar);
  assert.match(decodeURIComponent(r.headers.get("location") || ""), /1~90/);
  r = await post({ margin: "30", goal: "growth", autopilot: "1" }, jar);
  let row = await A.getClient(env.DB, "8802");
  assert.equal(row.margin, 30); assert.equal(row.goal, "growth"); assert.equal(row.autopilot, 1); assert.equal(row.naver_creds, ""); assert.equal(row.margin_confirmed, 1);   // 고객이 직접 넣은 마진 = 확인됨
  assert.match(String(row.autopilot_on_at), /^\d{4}-\d{2}-\d{2}$/);   // 자동 운영 켠 날 기록 (2주 추천만의 시작)
  // 네이버가 키를 거절하면 저장하지 않음
  const realFetch = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({ ok: false, status: 401, json: async () => ({ code: 1018, title: "auth" }) });
    r = await post({ margin: "30", naver_api_key: "wrong-key-123", naver_secret: "wrong-secret-123" }, jar);
    assert.match(decodeURIComponent(r.headers.get("location") || ""), /거절했습니다|받지 않았습니다/);
    assert.equal((await A.getClient(env.DB, "8802")).naver_creds, "");
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => [] });
    r = await post({ margin: "30", naver_api_key: "good-key-123", naver_secret: "good-secret-123" }, jar);
    row = await A.getClient(env.DB, "8802");
    assert.ok(row.naver_creds.startsWith("v2."));
  } finally { globalThis.fetch = realFetch; }
  // 다른 사이트에서 보낸 요청은 거절
  const evil = await f(url, { method: "POST", headers: { origin: "https://evil.example", "content-type": "application/x-www-form-urlencoded", cookie: jar },
    body: new URLSearchParams({ _csrf: csrf || "x", margin: "80" }) });
  assert.notEqual((await A.getClient(env.DB, "8802")).margin, 80);
  assert.ok(evil.status >= 300);
});

test("아침 메일의 '자동 운영 켜기'로 와서 켠 고객만 따로 센다 (운영사 콘솔 · 최근 30일)", async () => {
  await api("POST", "/ads/api/clients/sync", { clients: [{ id: "8811", name: "메일로켬" }, { id: "8812", name: "화면에서켬" }] });
  const cnt = async () => Number((/아침 메일의 '자동 운영 켜기'로 고객이 직접 켠 곳: 최근 30일 <b>(\d+)곳/.exec(
    await (await f("/super/ads", { headers: { cookie: superJar } })).text()) || [])[1] ?? -1);
  const before = (await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action='자동운영켬_아침메일'").first()).n;
  const msgs = [];
  const save = async (id, q, body) => {
    const c = await A.getClient(env.DB, id);
    const url = `/ads/r/${c.token}/setup`;
    const page = await f(url + q);
    const h = await page.text();
    const from = /name="from" value="mail"/.test(h);
    const r = await f(url, { method: "POST", headers: { origin: BASE, "content-type": "application/x-www-form-urlencoded", cookie: jarOf(page) },
      body: new URLSearchParams({ _csrf: csrfIn(h) || "x", margin: "30", ...(from ? { from: "mail" } : {}), ...body }) });
    msgs.push(decodeURIComponent(r.headers.get("location") || ""));
    return from;
  };
  assert.equal(await save("8811", "?from=mail", { auto_level: "basic" }), true, "메일 링크로 열면 표시가 폼에 실린다");
  assert.equal(await save("8812", "", { auto_level: "basic" }), false);
  assert.equal(await cnt(), before + 1, "메일로 온 한 곳만");
  await save("8811", "?from=mail", { auto_level: "full" });   // 이미 켜져 있던 고객이 바꾼 것은 다시 세지 않음
  assert.equal(await cnt(), before + 1);
  // 켠 순간 · 끈 순간에는 이제 무엇이 일어나는지 알려 준다
  assert.match(msgs[0], /자동 운영을 켰습니다\. 다만 네이버 광고 키가 아직 없어/, "키가 없으면 '내일부터 합니다'라고 하지 않는다");
  assert.match(msgs[2], /저장했습니다/);   // 켜진 채로 방식만 바꾼 것
  await save("8811", "", { auto_level: "report" });
  assert.match(msgs[3], /자동 운영을 껐습니다/);
  // 키가 있으면 언제 시작하고 처음엔 무엇만 하는지 · 전체 멈춤이면 멈춤이라고 · 고객에게 없는 되돌리기 단추를 약속하지 않음
  await env.DB.prepare("UPDATE ads_clients SET naver_creds='v2.x' WHERE customer_id='8811'").run();
  await save("8811", "", { auto_level: "basic" });
  assert.match(msgs[4], /다음 아침 분석부터 시작하고, 처음 1주.*담당자에게/);
  assert.doesNotMatch(msgs[4], /버튼 하나로/);
  await save("8811", "", { auto_level: "report" });
  await D.setSetting(env.DB, A.AUTOPILOT_PAUSE_KEY, "1");
  try { await save("8811", "", { auto_level: "basic" }); assert.match(msgs[6], /잠시 멈춰 둔 상태/); }
  finally { await D.setSetting(env.DB, A.AUTOPILOT_PAUSE_KEY, "0"); }
});

test("쿠팡 목표 광고수익률: 손익분기 × 부가세 ÷ 실제 매출 비율 × 여유 10%", () => {
  const head = ["날짜", "캠페인명", "광고집행 상품명", "키워드", "노출수", "클릭수", "광고비", "직접 전환매출액(14일)", "총 전환매출액(14일)"];
  const rows = [head];
  // 캠페인 A: 화면 ROAS 600%, 실제(직접)는 절반 / 마진 20% → 목표 = 5 × 1.1 ÷ 0.5 × 1.1 = 12.1
  for (let d = 1; d <= 10; d++) rows.push([20261100 + d, "A", "상품", "kw", 1000, 40, 10000, 30000, 60000]);
  const r = AN.coupangReport(AN.parse([{ name: "s", rows }], "coupang"), { ...S, margin: 20 }, "t.xlsx");
  const a = r.targetRoas.find((x) => x.campaign === "A");
  assert.equal(a.targetRoas, 12.1);
  assert.equal(a.screenRoas, 6);
  assert.equal(a.below, true);
  assert.equal(a.realShare, 0.5);
});

test("고객별 '오늘 보냄' 기록: 연동 키로만 남기고, 고객 설정과 함께 자동 실행에 돌려줌", async () => {
  await api("POST", "/ads/api/clients/sync", { clients: [{ id: "8899", name: "보냄기록" }] });
  assert.equal((await api("PUT", "/ads/api/clients/8899/sent", { date: "2026-11-30" }, "")).status, 401);
  assert.equal((await api("PUT", "/ads/api/clients/8899/sent", { date: "어제" })).status, 400);
  assert.equal((await api("PUT", "/ads/api/clients/8899/sent", { date: "2026-11-30" })).status, 200);
  const got = await (await api("POST", "/ads/api/clients/sync", { clients: [{ id: "8899", name: "보냄기록" }] })).json();
  assert.equal(got.clients["8899"].sentOn, "2026-11-30");
});

// ── 고객 직접 추가 (네이버 '관리 중인 광고주' 목록에 안 뜨는 계정)
test("운영사가 고객을 직접 추가: 번호만 · 키 확인 후 저장 · 틀린 키는 추가하지 않음 · 운영사만", async () => {
  const page = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
  assert.match(page, /action="\/super\/ads\/client-add"/);

  const bad = await postForm("/super/ads/client-add", superJar, { customer_id: "abc" });
  assert.match(decodeURIComponent(bad.headers.get("location") || ""), /숫자로/);

  const r = await postForm("/super/ads/client-add", superJar, { customer_id: "778-899", name: "원목몰" });
  assert.equal(r.status, 303);
  let c = await A.getClient(env.DB, "778899");
  assert.equal(c.name, "원목몰");
  assert.equal(c.enabled, 0);                              // 새 고객은 발송 꺼짐
  assert.ok(c.token);                                      // 고객 링크가 생김
  assert.equal(c.naver_creds || "", "");

  const orig = globalThis.fetch;
  try {
    globalThis.fetch = async () => ({ ok: false, status: 401, json: async () => ({ code: 1018, title: "인증 실패" }), text: async () => "" });
    const no = await postForm("/super/ads/client-add", superJar, { customer_id: "990011", naver_api_key: "k".repeat(20), naver_secret: "s".repeat(20) });
    assert.match(decodeURIComponent(no.headers.get("location") || ""), /주인.*대행사.*아직 추가하지 않았습니다/);
    assert.equal(await A.getClient(env.DB, "990011"), null);
    // 이미 있는 번호: 누구로 있는지 알려 주고, 사람이 붙인 이름은 바꾸지 않음. 네이버 아이디 그대로인 이름만 바꿈
    const say = async (o) => decodeURIComponent((await postForm("/super/ads/client-add", superJar, o)).headers.get("location") || "").replace(/\+/g, " ");
    assert.match(await say({ customer_id: "778899", name: "다른가게" }), /이미 '원목몰'.*이름은 그대로.*AI 관리/);
    assert.equal((await A.getClient(env.DB, "778899")).name, "원목몰");
    await A.syncClients(env.DB, [{ id: "778800", name: "shopid01", loginId: "shopid01" }]);
    assert.match(await say({ customer_id: "778800", name: "새가게" }), /이미 'shopid01'.*바꿨습니다/);
    assert.equal((await A.getClient(env.DB, "778800")).name, "새가게");
    // 넣은 키는 거절돼도 대행사 키로 열리는 계정이면: 키 없이 추가하고 그렇게 알려 줌
    const keep = [env.NAVER_ADS_API_KEY, env.NAVER_ADS_SECRET];
    env.NAVER_ADS_API_KEY = "agency-key"; env.NAVER_ADS_SECRET = "agency-secret";
    try {
      globalThis.fetch = async (u, init) => { const good = String(init && init.headers && init.headers["X-API-KEY"]) === "agency-key";
        return { ok: good, status: good ? 200 : 403, json: async () => (good ? [] : {}), text: async () => "" }; };
      const via = await postForm("/super/ads/client-add", superJar, { customer_id: "990022", naver_api_key: "k".repeat(20), naver_secret: "s".repeat(20) });
      assert.match(decodeURIComponent(via.headers.get("location") || ""), /연결로 이미 열리는/);
      assert.equal((await A.getClient(env.DB, "990022")).naver_creds || "", "");
      globalThis.fetch = async () => ({ ok: false, status: 403, json: async () => ({}), text: async () => "" });
      const none = await postForm("/super/ads/client-add", superJar, { customer_id: "990033", naver_api_key: "k".repeat(20), naver_secret: "s".repeat(20) });
      assert.match(decodeURIComponent(none.headers.get("location") || ""), /아직 연결돼 있지 않습니다/);
      assert.equal(await A.getClient(env.DB, "990033"), null);
    } finally { [env.NAVER_ADS_API_KEY, env.NAVER_ADS_SECRET] = keep; for (const k of ["NAVER_ADS_API_KEY", "NAVER_ADS_SECRET"]) if (env[k] === undefined) delete env[k]; }

    const seen = [];
    globalThis.fetch = async (u, init) => { seen.push({ u: String(u), h: init && init.headers }); return { ok: true, status: 200, json: async () => [], text: async () => "[]" }; };
    const ok = await postForm("/super/ads/client-add", superJar, { customer_id: "990011", name: "가구몰", naver_api_key: "k".repeat(20), naver_secret: "s".repeat(20) });
    assert.equal(ok.status, 303);
    assert.ok(seen.some((x) => x.u.includes("/ncc/campaigns")));
    c = await A.getClient(env.DB, "990011");
    assert.ok(c.naver_creds && !c.naver_creds.includes("k".repeat(20)));   // 잠가서 저장
  } finally { globalThis.fetch = orig; }

  const denied = await f("/super/ads/client-add", { method: "POST", headers: { cookie: adminJar, origin: BASE, "content-type": "application/x-www-form-urlencoded" }, body: "customer_id=123456" });
  assert.notEqual(denied.status, 303);
  assert.equal(await A.getClient(env.DB, "123456"), null);
});

test("분석용 데이터 내려받기: 운영사만 · 고객 이름 · 아이디 · 메일 · 링크 · 키는 빠지고 별칭으로", async () => {
  await A.syncClients(env.DB, [{ id: "990011", name: "가구몰" }]);
  await D.run(env.DB, "UPDATE ads_clients SET name='비밀가구', email='boss@secret.kr', naver_creds='SEALED' WHERE customer_id='990011'");
  await D.run(env.DB, "INSERT OR REPLACE INTO ads_reports (customer_id, json) VALUES ('990011', ?)", JSON.stringify({ client: "비밀가구", placeNames: ["몰래카페"], siteName: "숨은래빗", note: "몰래카페 강남 숨은래빗", id: "990011", totals: { cost: 1234, sales: 99001100 } }));
  const c = await A.getClient(env.DB, "990011");
  const r = await f("/super/ads/export", { headers: { cookie: superJar } });
  assert.equal(r.status, 200);
  assert.match(r.headers.get("content-disposition") || "", /attachment/);
  const text = await r.text();
  for (const secret of ["비밀가구", "몰래카페", "숨은래빗", "boss@secret.kr", '"990011"', "SEALED", c.token]) assert.ok(!text.includes(secret), secret);
  const data = JSON.parse(text);
  const row = data.clients.find((x) => x.report?.data?.totals?.cost === 1234);
  assert.ok(row);
  assert.equal(row.report.data.totals.sales, 99001100);       // 금액 속 숫자는 건드리지 않음
  assert.equal(row.report.data.id, row.alias);
  assert.match(row.report.data.client, /^고객\d+$/);
  assert.notEqual((await f("/super/ads/export", { headers: { cookie: adminJar } })).status, 200);
});

test("고객 추가 칸: 단계 안내 · 브라우저 저장 로그인 자동 채움 막기", async () => {
  const page = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
  assert.match(page, /도구 → API 사용 관리/);
  const form = page.slice(page.indexOf('action="/super/ads/client-add"'), page.indexOf("</form>", page.indexOf('action="/super/ads/client-add"')));
  assert.equal((form.match(/autocomplete="new-password"/g) || []).length, 2);
  assert.doesNotMatch(form, /type="password"[^>]*autocomplete="off"/);
});

test("연결 점검: 발송을 켜기 전이어도 키를 넣은 고객은 '네이버 키 없음'이 아니라 그 계정을 바로 확인", async () => {
  const env2 = { ...env, NAVER_ADS_API_KEY: "", NAVER_ADS_SECRET: "", NAVER_ADS_CUSTOMER_ID: "" };
  const db = makeEnv().DB;
  await A.syncClients(db, [{ id: "3300", name: "키만넣음" }]);
  const { sealCreds } = await import("../src/naverAds.js");
  await D.run(db, "UPDATE ads_clients SET naver_creds=?, enabled=0 WHERE customer_id='3300'", await sealCreds(env2, { apiKey: "k".repeat(20), secret: "s".repeat(20) }, "3300"));
  const r = await A.connectionCheck(env2, db, { fetchImpl: async () => ({ ok: true, status: 200, json: async () => [{ status: "ELIGIBLE" }], text: async () => "" }) });
  const labels = r.rows.map((x) => `${x.s} ${x.label} ${x.msg}`);
  assert.ok(!labels.some((l) => /^fail 네이버 키/.test(l)), labels.join("\n"));
  assert.ok(labels.some((l) => /^ok 키만넣음 광고 계정 \(발송 꺼짐\) 캠페인 1개/.test(l)), labels.join("\n"));
  assert.ok(!labels.some((l) => /^warn AI 관리 켜진 고객/.test(l)));      // 발송을 안 켜도 AI 관리는 기본 켜짐, 매일 분석함
});

test("분석용 데이터: 숫자 이름 · 짧은 이름 · 숫자형 고객번호 · 사이트 주소도 안전하게 (금액 · 키워드는 그대로)", async () => {
  await A.syncClients(env.DB, [{ id: "345", name: "345" }]);        // 이름 없이 추가 → 이름도 번호
  await D.run(env.DB, "UPDATE ads_clients SET phone='01012345678' WHERE customer_id='345'");
  await D.run(env.DB, "INSERT OR REPLACE INTO ads_history (customer_id, date, cost, profit) VALUES ('345','2026-11-30',13450,3450)");
  await D.run(env.DB, "INSERT OR REPLACE INTO ads_reports (customer_id, json) VALUES ('345', ?)",
    JSON.stringify({ customerId: 345, note: "고객번호 345 점검", items: [{ name: "원목가구", cost: 3451 }], tracking: { pages: [{ url: "https://myshop.kr/p", status: "ok" }] } }));
  await A.syncClients(env.DB, [{ id: "4600", name: "가구" }]);
  await D.run(env.DB, "INSERT OR REPLACE INTO ads_reports (customer_id, json) VALUES ('4600', ?)", JSON.stringify({ items: [{ name: "원목가구" }] }));
  const r = await f("/super/ads/export", { headers: { cookie: superJar } });
  assert.equal(r.status, 200);
  const data = JSON.parse(await r.text());
  const c = data.clients.find((x) => x.history.some((h) => h.cost === 13450));
  assert.ok(c, "금액 13450 이 그대로");
  assert.equal(c.history[0].profit, 3450);
  assert.equal(c.report.data.customerId, c.alias);                 // 숫자형 고객번호도 가림
  assert.equal(c.report.data.note, `고객번호 ${c.alias} 점검`);
  assert.equal(c.report.data.items[0].cost, 3451);
  assert.equal(c.report.data.tracking.pages[0].url, undefined);     // 고객 사이트 주소는 빠짐
  assert.equal(c.report.data.tracking.pages[0].status, "ok");
  const g = data.clients.find((x) => x.report && x.report.data.items && x.report.data.items[0].name === "원목가구" && x !== c);
  assert.ok(g, "짧은 이름 '가구'가 키워드 '원목가구'를 망가뜨리지 않음");
  assert.ok(!JSON.stringify(data).includes("01012345678"));
});

test("콘솔 '지금 실행': 운영사가 요청 → 자동 실행이 연동 키로 가져가고 시작 표시 · 실제 실행(send)은 확인 칸을 체크해야", async () => {
  const bad = await postForm("/super/ads/run", superJar, { mode: "send" });
  assert.match(decodeURIComponent(bad.headers.get("location") || ""), /체크해야/);
  assert.notEqual(((await (await api("GET", "/ads/api/run-request")).json()).request || {}).mode, "send");   // 확인 없이는 실제 실행 요청을 안 남김
  await postForm("/super/ads/run", superJar, { mode: "send", confirm: "1" });
  assert.equal((await (await api("GET", "/ads/api/run-request")).json()).request.mode, "send");
  const r = await postForm("/super/ads/run", superJar, { mode: "test", learn: "1" });
  assert.equal(r.status, 303);
  let j = await (await api("GET", "/ads/api/run-request")).json();
  assert.equal(j.request.mode, "test"); assert.equal(j.request.learn, true); assert.ok(j.request.at);
  assert.equal((await api("GET", "/ads/api/run-request", null, "")).status, 401);
  await api("POST", "/ads/api/run-request", { at: "다른 요청" });               // 다른 요청이면 찍지 않음
  assert.ok((await (await api("GET", "/ads/api/run-request")).json()).request);
  await api("POST", "/ads/api/run-request", { at: j.request.at });
  j = await (await api("GET", "/ads/api/run-request")).json();
  assert.equal(j.request, null);                                    // 한 번 시작하면 다시 안 줌
  await postForm("/super/ads/run", superJar, { mode: "check", learn: "1" });
  j = await (await api("GET", "/ads/api/run-request")).json();
  assert.equal(j.request.mode, "check"); assert.equal(j.request.learn, false);   // 학습은 시험 실행에만
  const denied = await f("/super/ads/run", { method: "POST", headers: { cookie: adminJar, origin: BASE, "content-type": "application/x-www-form-urlencoded" }, body: "mode=test" });
  assert.notEqual(denied.status, 303);
});

test("자동 실행 깨우기: 키가 있으면 '지금 실행' · 아침 리포트(안 돌았을 때만) · 매시 이상 감지를 이 사이트가 시작", async () => {
  const { kickAds, KICK_KEY } = await import("../src/adsKick.js");
  const db = makeEnv().DB;
  const calls = [];
  const fx = async (u, init) => { calls.push({ u: String(u), b: JSON.parse(init.body), auth: init.headers.authorization }); return { ok: true, status: 204 }; };
  const at = (kstIso) => Date.parse(kstIso + "+09:00");
  // 키 없으면 아무것도 안 함
  assert.equal((await kickAds({ DB: db }, at("2026-12-02T08:10:00"), fx)).skipped, "no-token");
  const env2 = { DB: db, GITHUB_ACTIONS_TOKEN: "github_pat_" + "a".repeat(40) };
  // 08:10, 오늘 실행이 안 다녀감 → 매일 리포트 시작 (send)
  let r = await kickAds(env2, at("2026-12-02T08:10:00"), fx);
  assert.deepEqual(r.done, ["daily"]);
  assert.match(calls[0].u, /tobe2111\/revate\/actions\/workflows\/naver-ads-report\.yml\/dispatches$/);
  assert.deepEqual(calls[0].b, { ref: "main", inputs: { mode: "send" } });
  assert.match(calls[0].auth, /^Bearer github_pat_/);
  // 10분 뒤엔 또 시작하지 않음 (1시간 간격, 최대 2번)
  r = await kickAds(env2, at("2026-12-02T08:20:00"), fx);
  assert.deepEqual(r.done, []);
  // 자동 실행이 다녀갔으면 다시 시작하지 않음
  await D.setSetting(db, A.SYNC_LAST_KEY, new Date(at("2026-12-02T08:30:00")).toISOString());
  r = await kickAds(env2, at("2026-12-02T08:45:00"), fx);
  assert.deepEqual(r.done, []);
  // 09:12 → 이상 감지 한 번, 같은 시간엔 다시 안 함
  r = await kickAds(env2, at("2026-12-02T09:12:00"), fx);
  assert.deepEqual(r.done, ["watch"]);
  assert.match(calls.at(-1).u, /naver-ads-watch\.yml/);
  assert.deepEqual((await kickAds(env2, at("2026-12-02T09:17:00"), fx)).done, []);
  // '지금 실행' 요청은 바로 시작 + 시작 표시
  await D.setSetting(db, A.RUN_REQ_KEY, JSON.stringify({ mode: "test", learn: true, at: new Date(at("2026-12-02T09:20:00")).toISOString() }));
  r = await kickAds(env2, at("2026-12-02T09:21:00"), fx);
  assert.deepEqual(r.done, ["run:test"]);
  assert.deepEqual(calls.at(-1).b.inputs, { mode: "test", learn: "true" });
  assert.ok(JSON.parse(await D.getSetting(db, A.RUN_REQ_KEY)).startedAt);
  // 8시 실행이 안 왔으면 오후에도 따라잡음 · 23시 반이 지나면 그날은 시작하지 않음
  const db2 = makeEnv().DB;
  assert.deepEqual((await kickAds({ DB: db2, GITHUB_ACTIONS_TOKEN: env2.GITHUB_ACTIONS_TOKEN }, at("2026-12-02T13:15:00"), fx)).done, ["daily", "watch"]);
  const db2b = makeEnv().DB;
  assert.deepEqual((await kickAds({ DB: db2b, GITHUB_ACTIONS_TOKEN: env2.GITHUB_ACTIONS_TOKEN }, at("2026-12-02T23:45:00"), fx)).done, ["watch"]);
  // GitHub 가 거절하면 기록
  const deny = async () => ({ ok: false, status: 403 });
  await kickAds({ DB: db2, GITHUB_ACTIONS_TOKEN: env2.GITHUB_ACTIONS_TOKEN }, at("2026-12-02T14:15:00"), deny);
  assert.equal(JSON.parse(await D.getSetting(db2, KICK_KEY)).lastError.status, 403);
});

test("구글 · 메타 아침 분석도 이 사이트가 제시간에 시작 (오늘 리포트가 안 온 계정이 있을 때만, 하루 두 번까지)", async () => {
  const { kickAds } = await import("../src/adsKick.js");
  const db = makeEnv().DB, env2 = { DB: db, GITHUB_ACTIONS_TOKEN: "github_pat_" + "a".repeat(40) }, calls = [];
  const fx = async (u, init) => { calls.push([String(u).split("/").at(-2), JSON.parse(init.body).inputs]); return { ok: true, status: 204 }; };
  const go = async (t) => (await kickAds(env2, Date.parse(`2026-12-25T${t}:00+09:00`), fx)).done.filter((x) => x === "google" || x === "meta");
  assert.deepEqual(await go("07:45"), []);                                   // 등록된 계정이 없으면 안 함
  await db.prepare("INSERT INTO gads_accounts (customer_id, managed) VALUES ('1234567890',1),('1111111111',0)").run();
  await db.prepare("INSERT INTO meta_accounts (account_id, managed) VALUES ('7654321',1)").run();
  await db.prepare("INSERT INTO gads_reports (customer_id, json, updated_at) VALUES ('1234567890','{}','2026-12-24 03:00:00')").run();     // 어제 낮 것
  assert.deepEqual(await go("07:35"), []);
  assert.deepEqual(await go("07:45"), ["google"]);
  assert.deepEqual(calls.at(-1), ["google-ads.yml", { mode: "sync" }]);
  assert.deepEqual(await go("07:50"), ["meta"]);
  assert.deepEqual(await go("08:55"), []);                                   // 받아 줬으면 90분은 기다림
  await db.prepare("UPDATE gads_reports SET updated_at='2026-12-24 22:45:00'").run();      // 한국 25일 07:45 에 도착
  assert.deepEqual(await go("09:25"), ["meta"]);                             // 안 온 쪽만 한 번 더
  assert.deepEqual(await go("15:00"), []);
});

test("구글 · 메타 [지금 분석]: 한 번 누르면 10분 쉼 · 도는 중 → 새 리포트 옴 · 실패하면 바로 다시", async () => {
  const { runMedia, mediaRunState } = await import("../src/adsKick.js");
  const db = makeEnv().DB, env2 = { DB: db, GITHUB_ACTIONS_TOKEN: "github_pat_" + "a".repeat(40) }, calls = [];
  const fx = (status) => async (u) => { calls.push(String(u).split("/").at(-2)); return { ok: status === 204, status }; };
  const t0 = Date.parse("2026-12-25T05:00:00Z"), min = 60e3;
  assert.match((await runMedia({ DB: db }, "google", "", t0, fx(204))).text, /실행 키가 없어/);
  assert.match((await runMedia(env2, "google", "", t0, fx(500))).text, /시작하지 못했습니다/);
  assert.equal((await mediaRunState(db, "google", t0)).state, "");
  assert.ok((await runMedia(env2, "google", "운영자", t0, fx(204))).ok);
  assert.match((await runMedia(env2, "google", "", t0 + 3 * min, fx(204))).text, /7분 뒤/);
  assert.deepEqual(calls, ["google-ads.yml", "google-ads.yml"]);
  assert.ok((await runMedia(env2, "meta", "", t0, fx(204))).ok);                  // 매체마다 따로
  assert.equal((await mediaRunState(db, "google", t0 + 2 * min)).state, "running");
  assert.equal((await mediaRunState(db, "google", t0 + 25 * min)).state, "late");
  await db.prepare("INSERT INTO gads_reports (customer_id, json, updated_at) VALUES ('1','{}','2026-12-25 05:02:00')").run();
  assert.equal((await mediaRunState(db, "google", t0 + 3 * min)).state, "done");
  assert.ok((await runMedia(env2, "google", "", t0 + 11 * min, fx(204))).ok);
});

test("받아 준 아침 실행이 90분 지나도 한 번도 오지 않으면(시작하자마자 죽음) 한 번 더 시작", async () => {
  const { kickAds } = await import("../src/adsKick.js");
  const db = makeEnv().DB;
  const calls = [];
  const fx = async (u, init) => { calls.push(JSON.parse(init.body)); return { ok: true, status: 204 }; };
  const at = (kstIso) => Date.parse(kstIso + "+09:00");
  const env2 = { DB: db, GITHUB_ACTIONS_TOKEN: "github_pat_" + "a".repeat(40) };
  assert.ok((await kickAds(env2, at("2026-12-15T08:00:00"), fx)).done.includes("daily"));
  assert.ok(!(await kickAds(env2, at("2026-12-15T09:10:00"), fx)).done.includes("daily"));   // 70분: 줄이 밀린 것일 수 있어 기다림
  assert.ok((await kickAds(env2, at("2026-12-15T09:31:00"), fx)).done.includes("daily"));    // 91분: 한 번 더
  assert.ok(!(await kickAds(env2, at("2026-12-15T11:31:00"), fx)).done.includes("daily"));   // 최대 2번
  // 실행이 다녀갔으면 다시 시작하지 않음
  const db2 = makeEnv().DB;
  const env3 = { DB: db2, GITHUB_ACTIONS_TOKEN: env2.GITHUB_ACTIONS_TOKEN };
  await kickAds(env3, at("2026-12-15T08:00:00"), fx);
  await D.setSetting(db2, A.SEND_LAST_KEY, new Date(at("2026-12-15T08:05:00")).toISOString());
  assert.ok(!(await kickAds(env3, at("2026-12-15T09:40:00"), fx)).done.includes("daily"));
});

test("아침 실행 뒤 리포트를 못 받은 고객만 한 번 다시 돌림 (1시간 뒤 · 하루 한 번)", async () => {
  const { kickAds } = await import("../src/adsKick.js");
  const db = makeEnv().DB;
  const calls = [];
  const fx = async (u, init) => { calls.push({ u: String(u), b: JSON.parse(init.body) }); return { ok: true, status: 204 }; };
  const at = (kstIso) => Date.parse(kstIso + "+09:00");
  const env2 = { DB: db, GITHUB_ACTIONS_TOKEN: "github_pat_" + "a".repeat(40) };
  await A.syncClients(db, [{ id: "91001", name: "받음" }, { id: "91002", name: "실패" }, { id: "91003", name: "새 고객" }]);
  await D.run(db, "UPDATE ads_clients SET managed=1, last_at='2026-12-13T23:10:00Z', sent_on='2026-12-14' WHERE customer_id='91001'");
  await D.run(db, "UPDATE ads_clients SET managed=1, last_at='2026-12-13T23:10:00Z', sent_on='2026-12-13' WHERE customer_id='91002'");
  await D.run(db, "UPDATE ads_clients SET managed=1, last_at='' WHERE customer_id='91003'");      // 리포트를 받은 적 없는 고객은 빼고
  await D.setSetting(db, A.SEND_LAST_KEY, new Date(at("2026-12-14T08:00:00")).toISOString());
  assert.deepEqual((await kickAds(env2, at("2026-12-14T08:40:00"), fx)).done, []);           // 아직 실행 중일 수 있음
  // 1시간이 지나도 묶음이 다 끝났다는 소식이 없으면 기다림 (12-20: 느린 날 아직 돌던 고객을 다시 줄 세움)
  await D.setSetting(db, A.RUN_SUMMARY_KEY, JSON.stringify({ date: "2026-12-14", shards: 2, parts: { 1: { ok: 1 } } }));
  assert.deepEqual((await kickAds(env2, at("2026-12-14T09:05:00"), fx)).done, []);
  await D.setSetting(db, A.RUN_SUMMARY_KEY, JSON.stringify({ date: "2026-12-14", shards: 2, parts: { 0: { ok: 1 }, 1: { ok: 1 } } }));
  const r = await kickAds(env2, at("2026-12-14T09:06:00"), fx);
  assert.ok(r.done.includes("retry:1"), JSON.stringify(r));
  const call = calls.find((c) => c.b.inputs.only);
  assert.deepEqual(call.b.inputs, { mode: "send", only: "91002" });
  // 하루 한 번만 (같은 오류면 또 실패하므로)
  assert.ok(!(await kickAds(env2, at("2026-12-14T10:30:00"), fx)).done.some((x) => String(x).startsWith("retry")));
});

test("묶음 끝 소식이 끝내 안 와도(3시간에 끊김) 200분 뒤에는 못 받은 고객을 다시 돌림", async () => {
  const { kickAds } = await import("../src/adsKick.js");
  const db = makeEnv().DB;
  const fx = async () => ({ ok: true, status: 204 });
  const at = (kstIso) => Date.parse(kstIso + "+09:00");
  const env2 = { DB: db, GITHUB_ACTIONS_TOKEN: "github_pat_" + "a".repeat(40) };
  await A.syncClients(db, [{ id: "92001", name: "실패" }]);
  await D.run(db, "UPDATE ads_clients SET managed=1, last_at='2026-12-13T23:10:00Z', sent_on='2026-12-13' WHERE customer_id='92001'");
  await D.setSetting(db, A.SEND_LAST_KEY, new Date(at("2026-12-14T08:00:00")).toISOString());
  await D.setSetting(db, A.RUN_SUMMARY_KEY, JSON.stringify({ date: "2026-12-14", shards: 4, parts: { 1: {}, 2: {}, 3: {} } }));
  assert.ok(!(await kickAds(env2, at("2026-12-14T11:10:00"), fx)).done.some((x) => String(x).startsWith("retry")));
  assert.ok((await kickAds(env2, at("2026-12-14T11:21:00"), fx)).done.includes("retry:1"));
});

test("시험용 한 번에 켜기: 꺼진 고객 모두 발송 켜고, 빈 메일만 운영사 메일로 (있는 메일은 그대로)", async () => {
  await A.syncClients(env.DB, [{ id: "77001", name: "가" }, { id: "77002", name: "나" }]);
  await D.run(env.DB, "UPDATE ads_clients SET email='boss@x.kr' WHERE customer_id='77002'");
  const bad = await postForm("/super/ads/bulk-enable", superJar, { email: "nope" });
  assert.match(decodeURIComponent(bad.headers.get("location") || ""), /올바르게/);
  const r = await postForm("/super/ads/bulk-enable", superJar, { email: "Me@Ur.kr" });
  assert.equal(r.status, 303);
  const a1 = await A.getClient(env.DB, "77001"), a2 = await A.getClient(env.DB, "77002");
  assert.equal(a1.enabled, 1); assert.equal(a1.email, "me@ur.kr");
  assert.equal(a2.enabled, 0); assert.equal(a2.email, "boss@x.kr");   // 고객 메일이 있으면 켜지 않음 (실제 고객에게 나가므로)
  const denied = await f("/super/ads/bulk-enable", { method: "POST", headers: { cookie: adminJar, origin: BASE, "content-type": "application/x-www-form-urlencoded" }, body: "email=a@b.kr" });
  assert.notEqual(denied.status, 303);
});

test("연동 API credentials: 기본은 'AI 관리' 켠 고객 키(메일 발송이 꺼져도), ?all=1(시험 실행)은 키를 넣은 모든 고객", async () => {
  const { sealCreds } = await import("../src/naverAds.js");
  await A.syncClients(env.DB, [{ id: "88001", name: "꺼짐" }, { id: "88002", name: "발송만 꺼짐" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=0, managed=0, naver_creds=? WHERE customer_id='88001'", await sealCreds(env, { apiKey: "k".repeat(20), secret: "s".repeat(20) }, "88001"));
  await D.run(env.DB, "UPDATE ads_clients SET enabled=0, naver_creds=? WHERE customer_id='88002'", await sealCreds(env, { apiKey: "q".repeat(20), secret: "s".repeat(20) }, "88002"));
  assert.equal(Number((await A.getClient(env.DB, "88002")).managed), 1);       // 새 고객은 기본 'AI 관리' 켜짐
  const base = await (await api("GET", "/ads/api/credentials")).json();
  assert.ok(!base.accounts.some((a) => a.customerId === "88001"));
  assert.ok(base.accounts.some((a) => a.customerId === "88002"));               // 메일 발송이 꺼져도 매일 아침 분석 · 관리
  // 콘솔의 'AI 관리' 단추로 켜고 끔
  // 이름이 로그인 아이디뿐이면, 플레이스에서 읽은 가게 이름으로 바꾸는 버튼
  await env.DB.prepare("UPDATE ads_clients SET name='abc0512' WHERE customer_id='88002'").run();
  await env.DB.prepare("INSERT INTO ads_reports (customer_id, json, updated_at) VALUES ('88002', ?, datetime('now')) ON CONFLICT(customer_id) DO UPDATE SET json=excluded.json, updated_at=excluded.updated_at").bind(JSON.stringify({ placeNames: ["가나<b>카페"] })).run();
  const askName = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
  assert.match(askName, /client\/88002\/name[\s\S]{0,200}가나&lt;b&gt;카페/);
  await postForm("/super/ads/client/88002/name", superJar, { name: "가나카페" });
  assert.equal((await A.getClient(env.DB, "88002")).name, "가나카페");
  assert.doesNotMatch(await (await f("/super/ads", { headers: { cookie: superJar } })).text(), /client\/88002\/name/, "이름이 있으면 버튼 없음");
  await postForm("/super/ads/client/88002/managed", superJar, { on: "0" });
  assert.equal(Number((await A.getClient(env.DB, "88002")).managed), 0);
  assert.ok(!(await (await api("GET", "/ads/api/credentials")).json()).accounts.some((a) => a.customerId === "88002"));
  await postForm("/super/ads/client/88002/managed", superJar, { on: "1" });
  assert.equal(Number((await A.getClient(env.DB, "88002")).managed), 1);
  await postForm("/super/ads/client/88002/managed", superJar, { on: "1" });          // 같은 값이면 그대로 (뒤집지 않음)
  assert.equal(Number((await A.getClient(env.DB, "88002")).managed), 1);
  const all = await (await api("GET", "/ads/api/credentials?all=1")).json();
  assert.ok(all.accounts.some((a) => a.customerId === "88001" && a.apiKey === "k".repeat(20)));
});

test("세팅안 요청: 업종 · 지역 저장 → 자동 실행 sync 응답에 setupBrief · 업종 없으면 거절 · 지우기", async () => {
  await A.syncClients(env.DB, [{ id: "66001", name: "만화" }]);
  const bad = await postForm("/super/ads/client/66001/brief", superJar, { business: "" });
  assert.match(decodeURIComponent(bad.headers.get("location") || ""), /업종을 적어/);
  await postForm("/super/ads/client/66001/brief", superJar, { business: "만화카페", region: "이대 신촌", url: "javascript:x", budget: "30000" });
  const j = await (await api("POST", "/ads/api/clients/sync", { clients: [] })).json();
  const b = j.clients["66001"].setupBrief;
  assert.equal(b.business, "만화카페");
  assert.equal(b.region, "이대 신촌");
  assert.equal(b.budget, 30000);
  assert.equal(b.url, undefined);                      // http(s) 가 아닌 주소는 받지 않음
  await postForm("/super/ads/client/66001/brief", superJar, { business: "x", clear: "1" });
  assert.equal((await A.getClient(env.DB, "66001")).setup_brief, "");
});

test("전환 추적 설치 안내: 로그인 없이 열리는 업체용 안내 (세 가지 유형)", async () => {
  const r = await f("/ads/guide/tracking");
  assert.equal(r.status, 200);
  const h = await r.text();
  for (const w of ["스마트스토어", "공통 스크립트", "전화번호 확장소재"]) assert.ok(h.includes(w), w);
});

test("연동 API credentials: 열쇠 칸의 네이버 검색 키가 있으면 데이터랩용으로 함께 (없으면 없음)", async () => {
  let j = await (await api("GET", "/ads/api/credentials")).json();
  assert.equal(j.datalab, undefined);
  await D.setSetting(env.DB, "key_NAVER_SEARCH_ID", "abcdEFGH1234");
  await D.setSetting(env.DB, "key_NAVER_SEARCH_SECRET", "secretXYZ9");
  const { forgetStoredKeys } = await import("../src/keys.js");
  forgetStoredKeys(env.DB);
  j = await (await api("GET", "/ads/api/credentials")).json();
  assert.deepEqual(j.datalab, { clientId: "abcdEFGH1234", clientSecret: "secretXYZ9" });
  // 새 방식(NAVER API HUB) 열쇠가 둘 다 있으면 그쪽이 먼저, 하나만 있으면 예전 열쇠 그대로
  await D.setSetting(env.DB, "key_NAVER_HUB_ID", "hubID12345");
  forgetStoredKeys(env.DB);
  j = await (await api("GET", "/ads/api/credentials")).json();
  assert.deepEqual(j.datalab, { clientId: "abcdEFGH1234", clientSecret: "secretXYZ9" });
  await D.setSetting(env.DB, "key_NAVER_HUB_SECRET", "hubSECRET678");
  forgetStoredKeys(env.DB);
  j = await (await api("GET", "/ads/api/credentials")).json();
  assert.deepEqual(j.datalab, { clientId: "hubID12345", clientSecret: "hubSECRET678", hub: true });
  await D.setSetting(env.DB, "key_NAVER_HUB_ID", "");
  await D.setSetting(env.DB, "key_NAVER_HUB_SECRET", "");
  await D.setSetting(env.DB, "key_NAVER_SEARCH_ID", "");
  forgetStoredKeys(env.DB);
});

test("처음 발송을 켜면 서비스 시작일이 오늘로 (비어 있을 때만, 효과 증명의 기준)", async () => {
  await A.syncClients(env.DB, [{ id: "55001", name: "시작일" }]);
  await D.run(env.DB, "UPDATE ads_clients SET started_at='' WHERE customer_id='55001'");
  await postForm("/super/ads/client/55001", superJar, { name: "시작일", margin: "30", enabled: "1" });
  const c = await A.getClient(env.DB, "55001");
  assert.match(c.started_at, /^\d{4}-\d{2}-\d{2}$/);
  await D.run(env.DB, "UPDATE ads_clients SET started_at='2026-01-01' WHERE customer_id='55001'");
  await postForm("/super/ads/client/55001", superJar, { name: "시작일", margin: "30", enabled: "1" });
  assert.equal((await A.getClient(env.DB, "55001")).started_at, "2026-01-01");   // 이미 있으면 그대로
});

test("자동 실행 깨우기: 시험 실행이 아침에 다녀가도 실제 발송은 시작 · GitHub 가 받아 주면 다시 안 보냄 · 연결 실패해도 5분마다 반복 안 함", async () => {
  const { kickAds } = await import("../src/adsKick.js");
  const db = makeEnv().DB;
  const env2 = { DB: db, GITHUB_ACTIONS_TOKEN: "github_pat_" + "a".repeat(40) };
  const at = (kstIso) => Date.parse(kstIso + "+09:00");
  await D.setSetting(db, A.SYNC_LAST_KEY, new Date(at("2026-12-03T07:06:00")).toISOString());   // 시험 실행이 다녀감
  const calls = [];
  const ok = async (u, init) => { calls.push(JSON.parse(init.body).inputs.mode); return { ok: true, status: 204 }; };
  assert.deepEqual((await kickAds(env2, at("2026-12-03T08:10:00"), ok)).done, ["daily"]);
  assert.deepEqual((await kickAds(env2, at("2026-12-03T08:45:00"), ok)).done, []);      // 받아 줬으면 다시 안 보냄
  const db2 = makeEnv().DB;
  let n = 0;
  const boom = async () => { n++; throw new Error("reset"); };
  for (const t of ["08:00", "08:05", "08:10", "09:00", "09:05"]) await kickAds({ ...env2, DB: db2 }, at(`2026-12-03T${t}:00`), boom);
  assert.equal(n, 2);                                                                    // 최대 2번 (1시간 간격)
  // 실제 발송 실행이 다녀가면 그날은 안 보냄
  const db3 = makeEnv().DB;
  await D.setSetting(db3, A.SEND_LAST_KEY, new Date(at("2026-12-03T07:52:00")).toISOString());
  assert.deepEqual((await kickAds({ ...env2, DB: db3 }, at("2026-12-03T08:10:00"), ok)).done, []);
});

test("목표 ROAS: 고객 설정에 저장되고 자동 실행 sync 응답에 실린다 (범위 밖은 잘림)", async () => {
  await A.syncClients(env.DB, [{ id: "44001", name: "목표" }]);
  await postForm("/super/ads/client/44001", superJar, { name: "목표", margin: "30", target_roas: "500" });
  let j = await (await api("POST", "/ads/api/clients/sync", { clients: [] })).json();
  assert.equal(j.clients["44001"].targetRoas, 500);
  await postForm("/super/ads/client/44001", superJar, { name: "목표", margin: "30", target_roas: "999999" });
  j = await (await api("POST", "/ads/api/clients/sync", { clients: [] })).json();
  assert.equal(j.clients["44001"].targetRoas, 5000);
});

test("네이버에서 관리 권한을 새로 받은 업체는 연동 즉시 그 업체만 시험 분석을 요청", async () => {
  await A.syncClients(env.DB, [{ id: "770001", name: "기존" }]);
  await D.setSetting(env.DB, A.RUN_REQ_KEY, "");
  const out = await A.syncClients(env.DB, [{ id: "770001", name: "기존" }, { id: "770002", name: "새업체" }]);
  assert.deepEqual(out.addedIds, ["770002"]);
  await A.requestNewClients(env.DB, out.addedIds);
  let req = JSON.parse(await D.getSetting(env.DB, A.RUN_REQ_KEY));
  assert.equal(req.mode, "test");
  assert.equal(req.only, "770002");
  await A.requestNewClients(env.DB, ["770003"]);              // 기다리는 일부 요청에는 덧붙임
  req = JSON.parse(await D.getSetting(env.DB, A.RUN_REQ_KEY));
  assert.equal(req.only, "770002,770003");
  await A.requestRun(env.DB, { mode: "check" });               // 전체 실행이 기다리면 그대로
  await A.requestNewClients(env.DB, ["770004"]);
  req = JSON.parse(await D.getSetting(env.DB, A.RUN_REQ_KEY));
  assert.equal(req.mode, "check"); assert.equal(req.only, undefined);
  await D.setSetting(env.DB, A.RUN_REQ_KEY, "");
});

test("대행사 키의 주인 계정: 형식에 맞는 값만 남김", () => {
  assert.deepEqual(A.cleanAgency({ loginId: "agency1", customerId: "99", keys: ["managerLoginId", "x y"] }), { loginId: "agency1", customerId: "99", keys: ["managerLoginId"] });
  assert.equal(A.cleanAgency({ loginId: "<script>", customerId: "" }), null);
  assert.equal(A.cleanAgency(null), null);
});

test("리포트 화면에서 마진율 넣기: 고객이 넣으면 확인 처리 · 그 고객만 다시 계산 요청 · 범위 · 다른 사이트 거절", async () => {
  await A.syncClients(env.DB, [{ id: "880001", name: "마진고객" }]);
  await D.run(env.DB, "UPDATE ads_clients SET margin=25, margin_confirmed=0 WHERE customer_id='880001'");
  await D.setSetting(env.DB, A.RUN_REQ_KEY, "");
  const base = `/ads/r/${await tokenOf("880001")}`;
  assert.equal((await clientPost(`${base}/margin`, { margin: "35" }, { origin: "https://evil.example" })).status, 403);
  assert.equal((await clientPost(`${base}/margin`, { margin: "0" })).status, 400);
  const r = await clientPost(`${base}/margin`, { margin: "35%" });
  assert.equal(r.status, 200);
  const c = await A.getClient(env.DB, "880001");
  assert.equal(Number(c.margin), 35); assert.equal(Number(c.margin_confirmed), 1);
  const req = JSON.parse(await D.getSetting(env.DB, A.RUN_REQ_KEY));
  assert.equal(req.only, "880001"); assert.equal(req.mode, "test");
  await D.setSetting(env.DB, A.RUN_REQ_KEY, "");
});

test("쇼핑 상품 입찰가: adAttr 안의 입찰가를 바꾸고 · 되돌리면 원래 값과 '그룹 입찰가 따름'까지 복구 · 문구 광고는 끄기만", async () => {
  await A.syncClients(env.DB, [{ id: "660001", name: "쇼핑몰" }]);
  const rep = { ...REPORT, period: { since: "2026-11-16", until: "2026-11-29", days: 14 }, settings: { step: 0.2 }, items: [],
    shoppingProducts: [{ id: "nad-s1", name: "큰상품", campaign: "쇼핑", cost: 900000, clk: 300, sales: 900000, verdict: "감액" },
      { id: "nad-s2", name: "그룹따름", campaign: "쇼핑", cost: 500000, clk: 200, sales: 3000000, verdict: "증액" },
      { id: "nad-t1", name: "문구", campaign: "파워링크", cost: 50000, clk: 20, sales: 0, verdict: "감액" }] };
  await api("PUT", "/ads/api/reports/660001", rep);
  assert.deepEqual(A.weeklyPlan(rep).map((p) => [p.itemId, p.op]), [["nad-s1", "bid_down"], ["nad-s2", "bid_up"], ["nad-t1", "bid_down"]]);
  const store = { "nad-s1": { nccAdId: "nad-s1", nccAdgroupId: "grp-s", adAttr: { bidAmt: 1000, useGroupBidAmt: false } },
    "nad-s2": { nccAdId: "nad-s2", nccAdgroupId: "grp-s", adAttr: { bidAmt: 70, useGroupBidAmt: true } },
    "grp-s": { nccAdgroupId: "grp-s", bidAmt: 500 }, "nad-t1": { nccAdId: "nad-t1", ad: { headline: "x" } } };
  const calls = [];
  const fetchImpl = async (u, init) => {
    const url = new URL(String(u)), m = init.method, body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ m, path: url.pathname, query: url.search, body });
    const j = (st, d) => ({ ok: st < 300, status: st, json: async () => d });
    if (m === "GET") { const o = store[url.pathname.split("/").pop()]; return o ? j(200, JSON.parse(JSON.stringify(o))) : j(404, {}); }
    if (m === "PUT") { store[body.nccAdId || body.nccAdgroupId] = body; return j(200, body); }
    return j(400, {});
  };
  const o = { fetchImpl };
  const env2 = { ...env, NAVER_ADS_API_KEY: "key-0000-1111", NAVER_ADS_SECRET: "secret-xyz" };
  const c = await A.getClient(env.DB, "660001");
  const go = async (itemId, op) => {
    const p = await A.applyAction(env2, env.DB, c, { itemId, op, preview: true }, rep, o);
    if (!p.preview) return p;
    return A.applyAction(env2, env.DB, c, { itemId, op, expected: String(p.after) }, rep, o);
  };
  assert.equal((await go("nad-s1", "bid_down")).ok, true);
  let put = calls.filter((x) => x.m === "PUT").at(-1);
  assert.deepEqual([put.path, put.query, put.body.adAttr.bidAmt, put.body.adAttr.useGroupBidAmt], ["/ncc/ads/nad-s1", "?fields=adAttr", 800, false]);
  assert.equal((await go("nad-s2", "bid_up")).ok, true);               // 그룹 입찰가(500)를 따르던 상품 → 이 상품만 600
  put = calls.filter((x) => x.m === "PUT").at(-1);
  assert.deepEqual([put.body.adAttr.bidAmt, put.body.adAttr.useGroupBidAmt], [600, false]);
  assert.match((await go("nad-t1", "bid_down")).error, /문구 광고/);
  const acts = await D.all(env.DB, "SELECT * FROM ads_actions WHERE customer_id='660001' AND item_id='nad-s2' ORDER BY id DESC");
  assert.equal((await A.undoAction(env2, env.DB, c, acts[0].id, o)).ok, true);
  assert.deepEqual([store["nad-s2"].adAttr.bidAmt, store["nad-s2"].adAttr.useGroupBidAmt], [500, true]);
});

test("리포트 화면에서 마진율과 함께 '자동 운영도 켜기', 고객 본인만 켤 수 있음", async () => {
  await A.syncClients(env.DB, [{ id: "880002", name: "자동고객" }]);
  await D.run(env.DB, "UPDATE ads_clients SET margin=25, margin_confirmed=0, autopilot=0 WHERE customer_id='880002'");
  const base = `/ads/r/${await tokenOf("880002")}`;
  const r = await clientPost(`${base}/margin`, { margin: "40", autopilot: "1" });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).turnedOn, true, "지금 켰다는 것을 화면이 알 수 있게");
  assert.equal((await (await clientPost(`${base}/margin`, { margin: "41", autopilot: "1" })).json()).turnedOn, false, "이미 켜져 있으면 아님");
  const c = await A.getClient(env.DB, "880002");
  assert.equal(Number(c.autopilot), 1); assert.equal(Number(c.margin_confirmed), 1); assert.ok(c.autopilot_on_at);
  await D.setSetting(env.DB, A.RUN_REQ_KEY, "");
});

test("손해 캠페인 하루 예산 줄이기: 판단이 손해일 때만 · 한 번에 최대 30% · 되돌리기 가능", async () => {
  await A.syncClients(env.DB, [{ id: "660002", name: "예산고객" }]);
  const rep = { ...REPORT, period: { since: "2026-11-16", until: "2026-11-29", days: 14 }, settings: { step: 0.2 }, items: [],
    campaigns: [{ id: "cmp-l1", name: "손해캠", cost: 700000, clk: 300, sales: 100000, verdict: "중단 검토" }, { id: "cmp-g1", name: "잘됨", cost: 70000, clk: 30, sales: 900000, verdict: "증액" }] };
  await api("PUT", "/ads/api/reports/660002", rep);
  const store = { "cmp-l1": { nccCampaignId: "cmp-l1", dailyBudget: 50000 }, "cmp-g1": { nccCampaignId: "cmp-g1", dailyBudget: 10000 } };
  const fetchImpl = async (u, init) => {
    const url = new URL(String(u)), m = init.method, body = init.body ? JSON.parse(init.body) : undefined;
    const j = (st, d) => ({ ok: st < 300, status: st, json: async () => d });
    if (m === "GET") { const o = store[url.pathname.split("/").pop()]; return o ? j(200, { ...o }) : j(404, {}); }
    if (m === "PUT") { store[body.nccCampaignId] = body; return j(200, body); }
    return j(400, {});
  };
  const o = { fetchImpl }, env2 = { ...env, NAVER_ADS_API_KEY: "key-0000-1111", NAVER_ADS_SECRET: "secret-xyz" };
  const c = await A.getClient(env.DB, "660002");
  const p = await A.applyAction(env2, env.DB, c, { itemId: "cmp-l1", op: "budget_down", preview: true }, rep, o);
  assert.deepEqual([p.before, p.after], [50000, 40000]);
  assert.equal((await A.applyAction(env2, env.DB, c, { itemId: "cmp-l1", op: "budget_down", expected: "40000" }, rep, o)).ok, true);
  assert.equal(store["cmp-l1"].dailyBudget, 40000);
  assert.match((await A.applyAction(env2, env.DB, c, { itemId: "cmp-g1", op: "budget_down", preview: true }, rep, o)).error, /증액/);
  const act = await D.first(env.DB, "SELECT id FROM ads_actions WHERE customer_id='660002' AND item_id='cmp-l1'");
  assert.equal((await A.undoAction(env2, env.DB, c, act.id, o)).ok, true);
  assert.equal(store["cmp-l1"].dailyBudget, 50000);
  assert.equal(A.estimateSpendDelta("budget_down", 0, 50000, 40000), -10000);
});

test("홍보문구 등록: 리포트 초안을 그 광고그룹에 · 이미 있으면 안 함 · 되돌리면 끔", async () => {
  await A.syncClients(env.DB, [{ id: "660003", name: "확장고객" }]);
  const rep = { ...REPORT, period: { since: "2026-11-16", until: "2026-11-29", days: 14 }, items: [],
    extensionIdeas: [{ adgroup: "그룹A", adgroupId: "grp-a1", promo: ["당일 출고", "무료 시안"], sublinks: [] },
      { adgroup: "그룹B", adgroupId: "grp-b1", promo: ["전국 설치"], sublinks: [] }] };
  await api("PUT", "/ads/api/reports/660003", rep);
  const web = (id) => ({ nccAdgroupId: id, adgroupType: "WEB_SITE", pcChannelId: "bsn-1", mobileChannelId: "bsn-2" });
  const exts = { "grp-b1": [{ type: "DESCRIPTION", nccAdExtensionId: "ext-old" }] };
  const store = { "grp-a1": web("grp-a1"), "grp-b1": web("grp-b1") };
  const calls = [];
  const fetchImpl = async (u, init) => {
    const url = new URL(String(u)), m = init.method, body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ m, path: url.pathname, query: url.search, body });
    const j = (st, d) => ({ ok: st < 300, status: st, json: async () => d });
    if (m === "GET" && url.pathname === "/ncc/ad-extensions") return j(200, exts[url.searchParams.get("ownerId")] || []);
    if (m === "POST" && url.pathname === "/ncc/ad-extensions") { const e = { ...body, nccAdExtensionId: "ext-new1", userLock: false }; store["ext-new1"] = e; return j(200, e); }
    if (m === "GET") { const o = store[url.pathname.split("/").pop()]; return o ? j(200, { ...o }) : j(404, {}); }
    if (m === "PUT") { store[body.nccAdExtensionId] = body; return j(200, body); }
    return j(400, {});
  };
  const o = { fetchImpl }, env2 = { ...env, NAVER_ADS_API_KEY: "key-0000-1111", NAVER_ADS_SECRET: "secret-xyz" };
  const c = await A.getClient(env.DB, "660003");
  const p = await A.applyAction(env2, env.DB, c, { itemId: "ext:grp-a1", op: "add_ext", preview: true }, rep, o);
  assert.match(p.label, /당일 출고/);
  assert.equal((await A.applyAction(env2, env.DB, c, { itemId: "ext:grp-a1", op: "add_ext", expected: String(p.after) }, rep, o)).ok, true);
  const post = calls.find((x) => x.m === "POST");
  assert.deepEqual(post.body, { customerId: 660003, ownerId: "grp-a1", type: "DESCRIPTION", pcChannelId: "bsn-1", mobileChannelId: "bsn-2", userLock: false, adExtension: { description: "당일 출고" } });
  assert.match((await A.applyAction(env2, env.DB, c, { itemId: "ext:grp-b1", op: "add_ext", preview: true }, rep, o)).error, /이미 홍보문구/);
  const act = await D.first(env.DB, "SELECT id FROM ads_actions WHERE customer_id='660003' AND op='add_ext'");
  assert.equal((await A.undoAction(env2, env.DB, c, act.id, o)).ok, true);
  assert.equal(store["ext-new1"].userLock, 1);
});

test("운영 방식 3단계: 리포트에서 '전부 자동' 켜기 = 자동 운영 + 확장 운영", async () => {
  await A.syncClients(env.DB, [{ id: "880003", name: "전부자동" }]);
  await D.run(env.DB, "UPDATE ads_clients SET margin=30, margin_confirmed=1, autopilot=0, autopilot_plus=0 WHERE customer_id='880003'");
  const base = `/ads/r/${await tokenOf("880003")}`;
  assert.equal((await clientPost(`${base}/margin`, { margin: "30", autopilot: "full" })).status, 200);
  const c = await A.getClient(env.DB, "880003");
  assert.equal(Number(c.autopilot), 1); assert.equal(Number(c.autopilot_plus), 1);
  await D.setSetting(env.DB, A.RUN_REQ_KEY, "");
});

test("시작 안내 문구: 없는 것만 순서대로 · 설정 화면 링크", async () => {
  const { startGuide } = await import("../src/adsPages.js");
  const t = startGuide({ name: "가나", naver_creds: "", margin_confirmed: 0 }, "https://ads.example/ads/r/tok");
  assert.match(t, /\/ads\/r\/tok\/setup/); assert.match(t, /SA API 사용 관리/); assert.match(t, /순마진율/); assert.match(t, /운영 방식/);
  const t2 = startGuide({ name: "가나", naver_creds: "x", margin_confirmed: 1 }, "https://ads.example/ads/r/tok");
  assert.doesNotMatch(t2, /SA API/); assert.doesNotMatch(t2, /순마진율/);
});

test("부탁 문구: 리포트가 나오는 고객에겐 리포트부터, 빈 것만 · 보낸 기록과 안 열어 본 고객", async () => {
  const { startGuide, askedLine } = await import("../src/adsPages.js");
  const at = new Date().toISOString(), L = "https://ads.example/ads/r/tok", base = { name: "가나", naver_creds: "", last_at: at, last_mode: "efficiency", email: "", mail_stop: "" };
  const t = startGuide(base, L);
  assert.match(t, /리포트 보기: https:\/\/ads\.example\/ads\/r\/tok\n/); assert.match(t, /두 가지만/); assert.match(t, /받을 메일/); assert.match(t, /몰라요/); assert.match(t, /코드 한 줄/);
  assert.doesNotMatch(t, /SA API|시작하려면|첫 리포트|—/);
  assert.deepEqual(A.clientTodo({ ...base, margin_unknown: 1, email: "a@b.kr", track_seen: at }), []);
  assert.deepEqual(A.clientTodo({ ...base, margin_confirmed: 1, mail_stop: "client:2026-12-01", track_seen: at }), [], "메일을 끈 고객에게 메일을 또 부탁하지 않음");
  assert.doesNotMatch(startGuide({ ...base, margin_confirmed: 1, email: "a@b.kr" }, L), /\/setup/);
  const now = Date.parse("2026-12-20T00:00:00Z");
  assert.equal(askedLine({}, now).again, false);
  assert.equal(askedLine({ asked_at: "2026-12-16T00:00:00Z" }, now).again, true);
  assert.equal(askedLine({ asked_at: "2026-12-19T00:00:00Z" }, now).again, false);
  assert.match(askedLine({ asked_at: "2026-12-16T00:00:00Z", last_view_at: "2026-12-17T00:00:00Z" }, now).text, /고객이 열어 봄/);
  assert.match(askedLine({ asked_at: "2026-12-16T00:00:00Z", last_view_at: "2026-12-10T00:00:00Z" }, now).text, /다시 부탁/);
});

test("작동 점검 저장: 마지막 묶음까지 끝나야 그날 기록이 남음 (12-25)", async () => {
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const saved = async () => JSON.parse((await D.getSetting(env.DB, A.PULSE_HIST_KEY)) || "{}")[today];
  await api("PUT", "/ads/api/run-summary", { date: today, shard: 0, shards: 2, targets: 1, ok: 1 });
  assert.equal(await saved(), undefined);
  assert.equal((await api("PUT", "/ads/api/run-summary", { date: today, shard: 1, shards: 2, targets: 1, ok: 1 })).status, 200);
  assert.ok(Array.isArray((await saved()).items));
});

test("아침 실행 결과: 묶음마다 알려 준 수를 모아 콘솔 한 줄, 0곳 · 실패 · 결과 없음은 빨갛게", async () => {
  const { runSummaryLine } = await import("../src/adsPages.js");
  const at = (iso) => Date.parse(iso + "+09:00");
  assert.equal((await api("PUT", "/ads/api/run-summary", { date: "x" })).status, 400);
  await api("PUT", "/ads/api/run-summary", { date: "2026-12-06", shard: 0, shards: 2, targets: 5, ok: 5, failed: 0, auto: 2 });
  await api("PUT", "/ads/api/run-summary", { date: "2026-12-06", shard: 1, shards: 2, targets: 4, ok: 3, failed: 1, auto: 1 });
  const r = JSON.parse(await D.getSetting(env.DB, A.RUN_SUMMARY_KEY));
  const line = runSummaryLine(r, at("2026-12-06T09:00:00"));
  assert.match(line, /분석 <b>8곳<\/b> · 실패 <b>1곳<\/b> · 자동 운영이 손본 고객 <b>3곳<\/b>/);
  assert.match(line, /flash-err/);                                                  // 실패가 있으면 빨갛게
  assert.match(runSummaryLine({ date: "2026-12-07", shards: 4, total: 0, parts: { 0: { targets: 0 } } }, at("2026-12-07T08:40:00")), /분석한 고객 0곳/);
  assert.match(runSummaryLine(null, at("2026-12-07T10:00:00")), /아직 없습니다/);
  assert.equal(runSummaryLine(null, at("2026-12-07T08:10:00")), "");
  // 다음 날 들어오면 새로 시작
  await api("PUT", "/ads/api/run-summary", { date: "2026-12-07", shard: 0, shards: 1, targets: 2, ok: 2 });
  assert.deepEqual(Object.keys(JSON.parse(await D.getSetting(env.DB, A.RUN_SUMMARY_KEY)).parts), ["0"]);
});

test("분석하지 못한 고객: 까닭 · 며칠째를 콘솔에 보이고, 새 리포트가 오면 사라진다", async () => {
  const F = await import("../src/adsFail.js"), db = makeEnv().DB, now = Date.parse("2026-12-20T00:00:00Z"), day = 864e5; await (await import("../src/schema.js")).ensureSchema(db);
  const add = (id, name, last, managed = 1) => D.run(db, "INSERT INTO ads_clients (customer_id, name, added_at, token, last_at, managed) VALUES (?,?,'2026-11-01',?,?,?)", id, name, `t${id}`, last, managed);
  await add("1", "끊긴<b>", "2026-12-17T08:10+09:00"); await add("2", "바쁨", "2026-12-19T08:10+09:00"); await add("3", "안맡음", "", 0); await add("4", "메일만실패", "2026-12-20T08:50+09:00");
  const list = async (t = now) => F.failList(db, await A.listClients(db), t), all = (t) => F.saveFails(db, [{ id: "1", why: "key" }, { id: "2", why: "busy" }, { id: "3", why: "key" }, { id: "4", why: "other" }, { id: "9", why: "key" }, { id: "x" }, null], t);
  await F.saveFails(db, [{ id: "1", why: "key" }], now - day); await all(now);
  const l = (await list()).sort((a, b) => a.c.customer_id - b.c.customer_id); assert.deepEqual(l.map((x) => [x.c.customer_id, x.why, x.days]), [["1", "key", 1], ["2", "busy", 0]]);
  const p = F.failPanel(l, {}, "c"); assert.match(p, /끊긴&lt;b&gt;<\/b> \(1일째\)/); assert.equal(p.split("data-copy").length, 2); assert.match(p, /관리 권한을 끊은/);
  const t = F.failTodo(l); assert.match(t, /1곳/); assert.doesNotMatch(t, /바쁨/); assert.equal(F.failTodo([]), ""); assert.equal(F.failPanel([], {}, "c"), "");
  assert.match(F.failAsk({ name: "꽃집" }), /관리 권한[^]*pf\.kakao\.com\/_AITdn\/chat/); assert.match(F.failAsk({ name: "꽃집", naver_creds: "x" }), /API 열쇠/); assert.doesNotMatch(F.failAsk({ name: "꽃집" }), /\u2014/);
  assert.deepEqual(await list(now + 2 * day), [], "그 뒤 소식이 없으면 내림");
  await D.run(db, "UPDATE ads_clients SET last_at='2026-12-20T09:30+09:00' WHERE customer_id='1'"); assert.deepEqual((await list()).map((x) => x.c.customer_id), ["2"]);
  // 실행 결과와 함께 들어온다
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10), one = (await A.listClients(env.DB))[0].customer_id;
  await D.run(env.DB, "UPDATE ads_clients SET last_at='' WHERE customer_id=?", one); assert.equal((await api("PUT", "/ads/api/run-summary", { date: today, shard: 0, shards: 9, targets: 1, fails: [{ id: one, why: "key" }] })).status, 200);
  assert.equal(JSON.parse(await D.getSetting(env.DB, `ads_fail:${one}`)).why, "key");
});

test("지켜보기 일찍 끝내기: 목록에 넣은 고객만 새 문구 · 새 키워드가 2주를 기다리지 않음", async () => {
  const db = makeEnv().DB;
  await A.syncClients(db, [{ id: "79001", name: "다른업체" }, { id: "79002", name: "스타라이트" }]);
  await D.run(db, "UPDATE ads_clients SET autopilot=1 WHERE customer_id IN ('79001','79002')");
  await D.setSetting(db, A.WARM_EARLY_KEY, JSON.stringify(["79002"]));
  const out = (await A.syncClients(db, [{ id: "79001", name: "다른업체" }])).clients;   // 메일을 만드는 아침 실행도 알게
  assert.equal(out["79002"].autopilotWarmEarly, true); assert.equal(out["79001"].autopilotWarmEarly, false);
  // 지켜보기 중인 다른 업체는 새 문구를 쉬고, 스타라이트는 그 단계를 지남
  await D.run(db, "UPDATE ads_clients SET autopilot_plus=1, margin_unknown=1, margin_confirmed=1, autopilot_on_at=? WHERE customer_id IN ('79001','79002')", A.kstToday ? A.kstToday() : new Date().toISOString().slice(0, 10));
  const rep = { ...REPORT, mode: "efficiency", generatedAt: new Date().toISOString(), items: [] };
  for (const id of ["79001", "79002"]) await A.saveReport(db, id, rep, JSON.stringify(rep));
  const env2 = { DB: db, NAVER_ADS_API_KEY: "k", NAVER_ADS_SECRET: "s", IGNORE_HOLIDAY_TODAY: "1" };
  const other = await A.autopilotRun(env2, db, await A.getClient(db, "79001"), "copy", { fetchImpl: async () => ({ ok: true, status: 200, json: async () => [] }) });
  const tm = await A.autopilotRun(env2, db, await A.getClient(db, "79002"), "copy", { fetchImpl: async () => ({ ok: true, status: 200, json: async () => [] }) });
  assert.match(String(other.skipped || ""), /손해 줄이기만/);
  assert.doesNotMatch(String(tm.skipped || ""), /손해 줄이기만/);
});

test("그림자 운영: 자동 운영 꺼진 고객은 '했을 조치'만 기록(7일에 한 번) → 28일 뒤 다음 성과로 채점 · 켠 고객은 기록 안 함", async () => {
  const db = makeEnv().DB;
  await A.syncClients(db, [{ id: "78001", name: "그림자" }, { id: "78002", name: "실제운영" }]);
  await D.run(db, "UPDATE ads_clients SET autopilot=1 WHERE customer_id='78002'");
  const rep = (items) => ({ generatedAt: new Date().toISOString(), mode: "profit", alerts: [], totals: { cost: 100000 }, period: { days: 28 }, items });
  const r1 = rep([
    { id: "nkw-loss", name: "손해", verdict: "중단 검토", cost: 30000, clk: 100, profit: -30000, bid: 500, suggestedBid: 0 },
    { id: "nkw-good", name: "좋음", verdict: "증액", cost: 50000, clk: 300, profit: 40000, bid: 500, suggestedBid: 600 },
    { id: "nkw-pricey", name: "비쌈", verdict: "감액", cost: 20000, clk: 50, profit: 1000, bid: 900, suggestedBid: 700 },
    { id: "nkw-keep", name: "유지", verdict: "유지", cost: 1000, clk: 10, profit: 500, bid: 300, suggestedBid: 300 }]);
  let r = await A.shadowRun(db, "78001", r1, "2026-12-06");
  assert.equal(r.recorded, 3);
  assert.equal((await A.shadowRun(db, "78001", r1, "2026-12-08")).recorded, 0);                // 7일 안엔 다시 기록 안 함
  assert.equal((await A.shadowRun(db, "78002", r1, "2026-12-06")).recorded, 0);                // 자동 운영 켠 고객은 실제 조치로
  // 28일 뒤: 손해 키워드는 계속 손해(맞음 · 아꼈을 손해 25,000) · 올리려던 키워드는 이익(맞음) · 낮추려던 키워드는 이익이 커짐(틀림)
  const r2 = rep([
    { id: "nkw-loss", name: "손해", verdict: "중단 검토", cost: 25000, clk: 80, profit: -25000, bid: 500 },
    { id: "nkw-good", name: "좋음", verdict: "유지", cost: 50000, clk: 300, profit: 30000, bid: 500 },
    { id: "nkw-pricey", name: "비쌈", verdict: "증액", cost: 20000, clk: 50, profit: 9000, bid: 900 }]);
  r = await A.shadowRun(db, "78001", r2, "2027-01-03");
  assert.equal(r.scored, 3);
  const s = (await A.shadowSummary(db)).by.get("78001");
  assert.equal(s.judged, 3); assert.equal(s.ok, 2); assert.equal(s.value, 25000);
  assert.match(A.shadowLine(s), /3개 중 67% 맞음 · 켰다면 아꼈을 손해 약 25,000원/);
  // 문의로 판단하는 계정은 기록하지 않음 · 매출을 모르는(효율) 계정은 12-24부터 기록 (감액 · 증액 판정만)
  assert.equal((await A.shadowRun(db, "78001", { ...r1, mode: "leads" }, "2027-01-20")).recorded, 0);
  assert.equal((await A.shadowRun(db, "78001", { ...r1, mode: "efficiency" }, "2027-01-20")).recorded, 2);
});

test("그림자 채점: 사람이 그사이 바꾼 키워드 · 4주 안에 이미 채점한 키워드 · 너무 늦은 기록은 채점하지 않음 (01-02)", async () => {
  const db = makeEnv().DB;
  await A.syncClients(db, ["1", "2", "3", "4"].map((k) => ({ id: "7830" + k, name: "가상" + k })));
  const o = { id: "nkw-9", name: "z", verdict: "유지", cost: 50000, clk: 100, imp: 5000, bid: 500 };
  const eff = (cost, bid) => ({ mode: "efficiency", items: [{ id: "nkw-1", name: "a", verdict: "감액", cost, clk: 20, imp: 900, bid }, o] });
  const day = (n) => new Date(Date.UTC(2026, 11, 6) + n * 864e5).toISOString().slice(0, 10);
  const ops = async (id) => { const x = (await A.shadowSummary(db)).by.get(id).ops.eff_down; return [x.judged, x.ok]; };
  // 입찰가를 말대로 낮춰 싸짐: '틀림'이 아니라 채점 안 함
  await A.shadowRun(db, "78301", eff(40000, 2000), day(0)); await A.shadowRun(db, "78301", eff(9000, 450), day(28));
  assert.deepEqual(await ops("78301"), [0, 0]);
  // 입찰가는 그대로인데 화면에서 조치를 누른 기록이 있음
  await A.shadowRun(db, "78302", eff(40000, 2000), day(0));
  await D.run(db, "INSERT INTO ads_actions (customer_id, item_id, action, done_at) VALUES ('78302','nkw-1','기타',?)", day(5) + "T01:00:00.000Z");
  await A.shadowRun(db, "78302", eff(9000, 2000), day(28));
  assert.deepEqual(await ops("78302"), [0, 0]);
  // 매일 돌아 매주 기록돼도 4주에 한 번만 채점 (8주 뒤 두 번)
  for (let i = 0; i <= 56; i++) await A.shadowRun(db, "78303", eff(40000, 2000), day(i));
  assert.deepEqual(await ops("78303"), [2, 2]);
  // 리포트가 오래 멈췄다 돌아오면 '바로 다음 4주'가 아님: 채점하지 않고 닫음
  await A.shadowRun(db, "78304", eff(40000, 2000), day(0));
  assert.equal((await A.shadowRun(db, "78304", eff(40000, 2000), day(60))).scored, 1);
  assert.deepEqual(await ops("78304"), [0, 0]);
});

test("GitHub 실행 키: 응답 머리의 만료일을 기억 → 2주 안이면 · 거절되면 경고 · 운영사 메일은 하루 한 번", async () => {
  const { kickAds, tokenWarning, watchToken, KICK_KEY } = await import("../src/adsKick.js");
  const db = makeEnv().DB;
  const at = (iso) => Date.parse(iso + "+09:00");
  const env2 = { DB: db, GITHUB_ACTIONS_TOKEN: "github_pat_" + "a".repeat(40) };
  const fx = async () => ({ ok: true, status: 204, headers: new Headers({ "github-authentication-token-expiration": "2026-12-15 00:00:00 UTC" }) });
  await kickAds(env2, at("2026-12-06T08:10:00"), fx);
  const st = JSON.parse(await D.getSetting(db, KICK_KEY));
  assert.equal(st.tokenExp.slice(0, 10), "2026-12-15");
  assert.match(tokenWarning(st, at("2026-12-06T09:00:00")), /9일 뒤/);
  assert.equal(tokenWarning({ tokenExp: "2027-06-01T00:00:00.000Z" }, at("2026-12-06T09:00:00")), "");
  assert.match(tokenWarning({ tokenBad: "x" }), /거절/);
  await D.createUser(db, { email: "ops@u.kr", passwordHash: "x", salt: "y", name: "운영", role: "SUPERADMIN", associationId: null });
  const sent = [];
  const send = async (m) => { sent.push(m); return { sent: true }; };
  assert.equal((await watchToken({ DB: db }, at("2026-12-06T09:00:00"), send)).mailed, 1);
  assert.equal((await watchToken({ DB: db }, at("2026-12-06T15:00:00"), send)).skipped, "done");   // 같은 날 두 번 안 보냄
  assert.match(sent[0].subject, /GitHub 실행 키/);
});

test("광고비 늘리기 전 준비: 전환 추적 없음 · 업체명 겹침(키워드 미지정) · 하루 상한 없음이면 늘리는 조치만 보류", () => {
  assert.deepEqual(A.increasePrereq({ brand_terms: "" }, { mode: "profit" }, 50000), []);
  assert.deepEqual(A.increasePrereq({ brand_terms: "" }, { mode: "efficiency" }, 50000), []);   // 효율 모드는 막지 않음, 줄인 만큼만 (spendGuard)
  assert.match(A.increasePrereq({ brand_terms: "" }, { mode: "profit", brandAmbiguous: true }, 50000).join(), /업체명/);
  assert.deepEqual(A.increasePrereq({ brand_terms: "스타라이트간판" }, { mode: "profit", brandAmbiguous: true }, 50000), []);
  assert.match(A.increasePrereq({}, { mode: "profit" }, 0).join(), /하루 광고비 상한/);
});

test("이익 브레이크: 자동 운영 뒤 최근 7일 이익이 그 전 2주의 60% 아래로 · 한 주 3만원 넘게 줄면 새 조치를 쉼", async () => {
  const db = makeEnv().DB;
  await A.syncClients(db, [{ id: "79001", name: "이익브레이크" }]);
  const c = await A.getClient(db, "79001");
  const day = (i) => new Date(Date.parse("2026-12-06T00:00:00Z") - i * 86400000).toISOString().slice(0, 10);
  for (let i = 0; i < 23; i++) await D.run(db, "INSERT INTO ads_history (customer_id, date, cost, profit) VALUES (?,?,?,?)", "79001", day(i), 10000, i < 9 ? 3000 : 10000);
  assert.equal(await A.autoBrake(db, c), "");                                  // 자동 운영 조치가 없으면 안 섬
  await D.run(db, "INSERT INTO ads_actions (customer_id, item_id, done_at, by_who, op, applied) VALUES ('79001','nkw-1',?, 'auto','bid_up',1)", new Date().toISOString());
  assert.match(await A.autoBrake(db, c), /이익 브레이크/);
  await D.run(db, "UPDATE ads_history SET profit=9000 WHERE customer_id='79001'");
  assert.equal(await A.autoBrake(db, c), "");                                  // 비슷하면 안 섬
});

test("시장 달력: 성수기 앞 · 수요 느는 날 앞엔 늘리는 한도 ×1.5 (비수기에 좁히지는 않음, 시뮬레이션에서 손해)", () => {
  assert.equal(A.seasonFactor({}).mul, 1);
  assert.equal(A.seasonFactor({ season: { next14: 0.35, events: [] } }).mul, 1.5);
  assert.equal(A.seasonFactor({ season: { next14: -0.3, events: [] } }).mul, 1);
  assert.equal(A.seasonFactor({ demand: { next4: 0.25 } }).mul, 1.5);                       // 데이터랩 예측만 있을 때
  const ev = { season: { next14: 0, events: [{ name: "크리스마스", date: "2026-12-25", lift: 0.6 }] } };
  assert.equal(A.seasonFactor(ev, "2026-12-22").mul, 1.5);
  assert.match(A.seasonFactor(ev, "2026-12-22").why, /크리스마스/);
  assert.equal(A.seasonFactor(ev, "2026-12-15").mul, 1);                                      // 아직 먼 날
  assert.equal(A.seasonFactor({ season: { next14: 0.3, events: [{ name: "추석", date: "2026-09-25", lift: -0.5 }] } }, "2026-09-23").mul, 1.5);
});

test("AI 관리 성적표: 켠 날 앞뒤 같은 길이 하루 이익 비교 · 같은 기간 다른 업체 변화(가운데 값)로 계절 보정", async () => {
  const db = makeEnv().DB;
  await A.syncClients(db, [{ id: "80001", name: "AI" }, { id: "80002", name: "p1" }, { id: "80003", name: "p2" }, { id: "80004", name: "p3" }]);
  await D.run(db, "UPDATE ads_clients SET autopilot=1, autopilot_on_at='2026-11-01' WHERE customer_id='80001'");
  // 매출이 잡히는 계정(이익으로 채점), 매출 0 계정은 아래 '매출을 모르는 계정' 시험
  const put = async (cid, from, n, profit) => { for (let i = 0; i < n; i++) await D.run(db, "INSERT INTO ads_history (customer_id, date, cost, profit, sales) VALUES (?,?,?,?,?)", cid, new Date(Date.parse(from + "T00:00:00Z") + i * 86400000).toISOString().slice(0, 10), 10000, profit, 40000); };
  await put("80001", "2026-10-04", 28, 1000); await put("80001", "2026-11-01", 28, 1500);       // +50%
  for (const p of ["80002", "80003", "80004"]) { await put(p, "2026-10-04", 28, 1000); await put(p, "2026-11-01", 28, 1100); } // +10% (계절)
  const s = await A.aiScorecard(db, await A.getClient(db, "80001"), "2026-12-05");
  assert.equal(s.days, 28);
  assert.ok(Math.abs(s.change - 0.5) < 1e-9); assert.ok(Math.abs(s.peer - 0.1) < 1e-9); assert.ok(Math.abs(s.adjusted - 0.4) < 1e-9);
  assert.match(A.scorecardLine(s), /계절 보정 후 AI 몫 \+40%/);
  assert.equal((await A.aiScorecard(db, { ...(await A.getClient(db, "80001")), autopilot_on_at: "2026-12-01" }, "2026-12-05")).pending, true);
});

test("업체 간 학습: 그림자 채점 20개 이상이면 자주 틀리는 판단은 엄격하게 · 끄기가 자주 틀리면 근거 충분한 키워드만 끔", async () => {
  const db = makeEnv().DB;
  assert.deepEqual((await A.shadowLearning(db)).upAdj, 0);                 // 채점 전엔 그대로
  for (let i = 0; i < 25; i++) {
    await D.run(db, "INSERT INTO ads_shadow (customer_id, day, item_id, op, result, scored_at) VALUES ('1','2026-11-01',?, 'bid_up', ?, '2026-12-01')", `k${i}`, i < 10 ? "right" : "wrong");
    await D.run(db, "INSERT INTO ads_shadow (customer_id, day, item_id, op, result, scored_at) VALUES ('1','2026-11-01',?, 'off', ?, '2026-12-01')", `o${i}`, i < 12 ? "right" : "wrong");
  }
  const l = await A.shadowLearning(db);
  assert.equal(l.upAdj, 0.1); assert.equal(l.stopStrict, true); assert.equal(l.downAdj, 0);
  const rep = { mode: "profit", items: [{ id: "nkw-a", name: "약한근거", verdict: "중단 검토", cost: 1000, clk: 40, profit: -1000 },
    { id: "nkw-b", name: "강한근거", verdict: "중단 검토", cost: 1000, clk: 150, profit: -1000 }, { id: "nkw-c", name: "x", verdict: "유지", cost: 9000, clk: 500, profit: 9000 }] };
  assert.deepEqual(A.stopPlan(rep, null, false, true).plan.map((p) => p.itemId), ["nkw-b"]);
  assert.equal(A.stopPlan(rep, null, false, false).plan.length, 2);
});

test("심의 업종: 병원 · 건기식 · 대출 등은 AI 새 문구 · 새 키워드 자동 등록 안 함, 운영사가 켜고 끌 수 있음", async () => {
  assert.match(A.regulatedOf({ name: "강남연세치과" }), /의료/);
  assert.match(A.regulatedOf({ name: "가게" }, { items: [{ name: "햇살론 대출" }] }), /금융/);
  assert.equal(A.regulatedOf({ name: "스타라이트간판" }, { items: [{ name: "간판 제작" }] }), "");
  assert.equal(A.regulatedOf({ name: "자동차정비", regulated: 0 }, { items: [{ name: "보험처리" }] }), "");     // 운영사가 '아님'
  assert.match(A.regulatedOf({ name: "스타라이트", regulated: 1 }), /심의 업종/);
  const db = env.DB;
  await A.syncClients(db, [{ id: "81001", name: "의원" }]);
  await postForm("/super/ads/client/81001/regulated", superJar, { v: "0" });
  assert.equal(Number((await A.getClient(db, "81001")).regulated), 0);
});

test("AI 관리 고객 수: 아침 실행이 묶음 수를 정할 때 (연동 키로만 · 수만)", async () => {
  const j = await (await api("GET", "/ads/api/managed-count")).json();
  assert.ok(Number.isInteger(j.n) && j.n >= 0);
  assert.equal((await api("GET", "/ads/api/managed-count", null, "")).status, 401);
});

test("전환 추적 없는 계정(효율 모드): 늘리는 조치는 이번 주 줄인 만큼만 · 줄이기 먼저", async () => {
  const db = makeEnv().DB;
  await A.syncClients(db, [{ id: "82001", name: "효율" }]);
  const c = await A.getClient(db, "82001");
  const rep = { mode: "efficiency", period: { days: 28 }, totals: { cost: 280000 }, items: [
    { id: "nkw-up", name: "효율좋음", verdict: "증액", cost: 28000, clk: 100, bid: 500 },
    { id: "nkw-dn", name: "비쌈", verdict: "감액", cost: 140000, clk: 50, bid: 1000 }] };
  const g = await A.spendGuard(db, c, rep);
  assert.equal(g.check("nkw-up", "bid_up", { before: 500, after: 600 }).ok, false);      // 아직 줄인 게 없으면 못 늘림
  const dn = g.check("nkw-dn", "bid_down", { before: 1000, after: 800 }); assert.equal(dn.ok, true); g.commit(dn.d);   // 하루 −1,000
  const up = g.check("nkw-up", "bid_up", { before: 500, after: 550 });                    // 하루 +500 (최소 어림) → 줄인 범위 안
  assert.equal(up.ok, true, JSON.stringify(up));
  assert.equal(A.weeklyPlan(rep)[0].itemId, "nkw-dn");                                   // 줄이기를 먼저 해야 늘릴 여유가 생김
});

test("밤사이 이상 감지: 새벽에도 매시 시작 · 아침 분석이 도는 8시대만 쉼", async () => {
  const { kickAds } = await import("../src/adsKick.js");
  const db = makeEnv().DB;
  const fx = async () => ({ ok: true, status: 204 });
  const at = (kstIso) => Date.parse(kstIso + "+09:00");
  const env2 = { DB: db, GITHUB_ACTIONS_TOKEN: "github_pat_" + "a".repeat(40) };
  assert.ok((await kickAds(env2, at("2026-12-02T02:15:00"), fx)).done.includes("watch"));
  assert.ok(!(await kickAds(env2, at("2026-12-02T02:40:00"), fx)).done.includes("watch"));     // 같은 시간엔 한 번
  assert.ok(!(await kickAds(env2, at("2026-12-02T08:30:00"), fx)).done.includes("watch"));     // 8시대는 쉼
  assert.ok((await kickAds(env2, at("2026-12-02T23:15:00"), fx)).done.includes("watch"));
});

test("세팅안 → 네이버에 만들기: 비즈채널 · 캠페인(꺼짐) · 광고그룹 · 키워드 · 문구, 중간 실패면 캠페인째 지움, 되돌리면 캠페인 지움", async () => {
  const draft = { brief: { business: "만화카페", region: "신촌", url: "https://www.comic.example/home", budget: 30000 }, keywordCount: 3, estDaily: 9000, note: "",
    groups: [
      { name: "신촌 지역", headline: "", description: "", keywords: [{ keyword: "신촌만화카페", bid: 430 }, { keyword: "신촌만화방", bid: null }] },
      { name: "일반", headline: "만화카페 안내", description: "편하게 쉬어 가는 만화카페입니다.", keywords: [{ keyword: "만화카페", bid: 1200 }] }] };
  const rep = { ...REPORT, generatedAt: new Date().toISOString(), setupDraft: draft };
  const env2 = { ...env, NAVER_ADS_API_KEY: "key-0000-1111", NAVER_ADS_SECRET: "secret-xyz" };
  const c = await A.getClient(env.DB, "1001");
  const mk = (failAt = "") => {
    const calls = [];
    let n = 0;
    const fn = async (u, init) => {
      const url = new URL(String(u)), m = init.method, body = init.body ? JSON.parse(init.body) : undefined;
      calls.push({ m, path: url.pathname, query: url.search, body });
      const j = (st, d) => ({ ok: st < 300, status: st, json: async () => d });
      if (m === "GET" && url.pathname === "/ncc/channels") return j(200, [
        { nccBusinessChannelId: "bsn-other", channelTp: "SITE", channelKey: "https://other.example", name: "다른곳", inspectStatus: "APPROVED" },
        { nccBusinessChannelId: "bsn-1", channelTp: "SITE", channelKey: "https://comic.example", name: "만화", inspectStatus: "APPROVED" },
        { nccBusinessChannelId: "bsn-ph", channelTp: "PHONE", channelKey: "0212345678" }]);
      if (m === "POST" && url.pathname === "/ncc/campaigns") return j(200, { nccCampaignId: "cmp-new1", ...body });
      if (m === "POST" && url.pathname === "/ncc/adgroups") { n += 1; return failAt === "adgroup" && n === 2 ? j(400, { title: "그룹 오류" }) : j(200, { nccAdgroupId: `grp-new${n}`, ...body }); }
      if (m === "POST" && url.pathname === "/ncc/keywords") return j(200, body.map((k, i) => ({ nccKeywordId: `nkw-n${i}`, ...k })));
      if (m === "POST" && url.pathname === "/ncc/ads") return failAt === "ad" ? j(400, { title: "검수 불가 문구" }) : j(200, { nccAdId: "nad-n1", ...body });
      if (m === "DELETE") return j(200, {});
      return j(404, {});
    };
    return { calls, o: { fetchImpl: fn } };
  };
  const go = async (o) => {
    const p = await A.applyAction(env2, env.DB, c, { itemId: A.SETUP_ITEM, op: "setup_create", preview: true }, rep, o);
    if (!p.preview) return p;
    return A.applyAction(env2, env.DB, c, { itemId: A.SETUP_ITEM, op: "setup_create", expected: String(p.after) }, rep, o);
  };
  // 문구가 비면 업종 · 지역으로 채움 (제목 15자 · 설명 45자)
  assert.deepEqual(A.setupCopy({ headline: "", description: "" }, draft.brief), { headline: "신촌 만화카페", description: "신촌 만화카페, 홈페이지에서 자세한 안내를 확인하세요." });
  assert.equal([...A.setupCopy({ headline: "가".repeat(20) }, draft.brief).headline].length, 15);
  assert.match(A.checkSetupDraft({ groups: [] }).error, /세팅안이 없습니다/);
  // 중간 실패: 두 번째 광고그룹이 거절되면 캠페인을 지우고 기록을 남기지 않음
  const bad = mk("adgroup");
  const r1 = await go(bad.o);
  assert.match(r1.error, /그룹 오류.*만들던 캠페인은 지웠습니다/);
  assert.ok(bad.calls.some((x) => x.m === "DELETE" && x.path === "/ncc/campaigns/cmp-new1"));
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM ads_actions WHERE customer_id='1001' AND op='setup_create'").first()).n, 0);
  // 지우기까지 실패: '지웠습니다'라고 하지 않고 기록을 남겨 되돌리기로 지움, 지우면 바로 다시 만들 수 있음
  const rows = async () => (await env.DB.prepare("SELECT id, undone_at, apply_json FROM ads_actions WHERE customer_id='1001' AND op='setup_create'").all()).results;
  const wrap = (b, hit) => ({ fetchImpl: async (u, i) => (await hit(new URL(String(u)).pathname, i)) || b.o.fetchImpl(u, i) });
  const J = (st, d) => ({ ok: st < 300, status: st, json: async () => d });
  const r2 = await go(wrap(mk("adgroup"), (p, i) => i.method === "DELETE" && J(500, {})));
  assert.match(r2.error, /남아 있을 수 있습니다/); assert.doesNotMatch(r2.error, /지웠습니다/);
  let left = await rows();
  assert.equal(left.length, 1); assert.equal(JSON.parse(left[0].apply_json).objId, "cmp-new1");
  assert.match((await go(mk().o)).error, /최근 7일/);
  assert.equal((await A.undoAction(env2, env.DB, c, left[0].id, mk().o)).ok, true);
  assert.equal((await rows()).length, 0);
  // 캠페인 만들기 응답이 끊김: 이름으로 찾아 꺼진 것만 지움, 목록도 못 읽으면 기록을 남겨 나중에 지움
  for (const list of ["있음", "없음", "켜짐", "못읽음"]) {
    let nm = "", dead = list === "못읽음"; const b = mk();
    const o = wrap(b, (p, i) => {
      if (p !== "/ncc/campaigns") return null;
      if (i.method === "POST") { nm = JSON.parse(i.body).name; return J(502, {}); }
      return dead ? J(500, {}) : J(200, list === "없음" ? [] : [{ nccCampaignId: "cmp-man", name: "사람 것", userLock: true }, { nccCampaignId: "cmp-lost", name: nm, userLock: list !== "켜짐" }]);
    });
    const e = (await go(o)).error, dels = () => b.calls.filter((x) => x.m === "DELETE").map((x) => x.path);
    left = await rows();
    if (list === "못읽음") {
      assert.match(e, /남아 있을 수 있습니다/); assert.equal(left.length, 1);
      assert.match((await A.undoAction(env2, env.DB, c, left[0].id, o)).error, /목록을 읽지 못/);
      dead = false;
      assert.equal((await A.undoAction(env2, env.DB, c, left[0].id, o)).ok, true);
    }
    assert.equal((await rows()).length, 0, list);
    assert.deepEqual(dels(), list === "있음" || list === "못읽음" ? ["/ncc/campaigns/cmp-lost"] : [], list);
  }
  // 정상
  const ok = mk();
  const pv = await A.applyAction(env2, env.DB, c, { itemId: A.SETUP_ITEM, op: "setup_create", preview: true }, rep, ok.o);
  assert.match(pv.label, /꺼진 상태로.*광고그룹 2개 · 키워드 3개.*만화.*하루 예산 30,000원/);
  const r = await A.applyAction(env2, env.DB, c, { itemId: A.SETUP_ITEM, op: "setup_create", expected: String(pv.after) }, rep, ok.o);
  assert.equal(r.ok, true);
  const camp = ok.calls.find((x) => x.m === "POST" && x.path === "/ncc/campaigns");
  assert.equal(camp.body.userLock, true);
  assert.equal(camp.body.campaignTp, "WEB_SITE");
  assert.equal(camp.body.dailyBudget, 30000);
  const ag = ok.calls.filter((x) => x.m === "POST" && x.path === "/ncc/adgroups");
  assert.equal(ag.length, 2);
  assert.equal(ag[0].body.pcChannelId, "bsn-1");                 // 세팅안 홈페이지와 같은 주소의 비즈채널
  assert.equal(ag[0].body.bidAmt, 250);                         // (430 + 70) / 2
  const kw = ok.calls.filter((x) => x.m === "POST" && x.path === "/ncc/keywords");
  assert.deepEqual(kw[0].body, [{ keyword: "신촌만화카페", bidAmt: 430, useGroupBidAmt: false }, { keyword: "신촌만화방", bidAmt: 70, useGroupBidAmt: false }]);
  const ads = ok.calls.filter((x) => x.m === "POST" && x.path === "/ncc/ads");
  assert.equal(ads[0].body.type, "TEXT_45");
  assert.equal(ads[0].body.ad.headline, "신촌 만화카페");
  assert.equal(ads[1].body.ad.headline, "만화카페 안내");
  assert.equal(ads[0].body.ad.pc.final, "https://comic.example");
  // 7일 안에 다시 누르면 막힘
  assert.match((await go(mk().o)).error, /최근 7일/);
  // 되돌리기 = 캠페인 지움
  const row = await env.DB.prepare("SELECT id FROM ads_actions WHERE customer_id='1001' AND op='setup_create'").first();
  const un = mk();
  assert.equal((await A.undoAction(env2, env.DB, c, row.id, un.o)).ok, true);
  assert.ok(un.calls.some((x) => x.m === "DELETE" && x.path === "/ncc/campaigns/cmp-new1"));
  await env.DB.prepare("DELETE FROM ads_actions WHERE customer_id='1001' AND op='setup_create'").run();
});

test("매출을 모르는 계정: 성적표는 이익 대신 광고비 · 클릭 · 전환, 전환이 확실히 줄면 경고 · 전환 브레이크", async () => {
  const db = makeEnv().DB;
  await A.syncClients(db, [{ id: "81001", name: "효율" }]);
  await D.run(db, "UPDATE ads_clients SET autopilot=1, autopilot_on_at='2026-11-01' WHERE customer_id='81001'");
  const put = async (from, n, cost, clk, conv) => { for (let i = 0; i < n; i++) await D.run(db, "INSERT INTO ads_history (customer_id, date, cost, profit, clk, conv, sales) VALUES (?,?,?,?,?,?,0)", "81001", new Date(Date.parse(from + "T00:00:00Z") + i * 86400000).toISOString().slice(0, 10), cost, -cost, clk, conv); };
  await put("2026-10-04", 28, 10000, 50, 1); await put("2026-11-01", 28, 6000, 30, 0.3);        // 광고비 40% 줄었는데 '이익'은 좋아 보이는 계정
  const s = await A.aiScorecard(db, await A.getClient(db, "81001"), "2026-12-05");
  assert.equal(s.basis, "activity");
  assert.equal(s.warn, true);                                                                    // 전환 28 → 8.4 건
  const line = A.scorecardLine(s);
  assert.match(line, /이익으로는 채점하지 않음/); assert.match(line, /클릭 50 → 30/); assert.match(line, /전환이 우연이 아닌 만큼 줄었음/);
  assert.doesNotMatch(line, /하루 이익/);
  assert.equal(A.convDropped(28, 25), false);   // 조금 준 것은 아님
  assert.equal(A.convDropped(6, 0), false);     // 앞 기간 전환이 너무 적으면 판단 안 함
  assert.equal(A.convDropped(40, 10), true);
});

test("전환 브레이크: 매출을 모르는 계정에서 최근 7일 전환이 그 전 2주 주 평균보다 확실히 줄면 새 조치를 쉼", async () => {
  const db = makeEnv().DB;
  await A.syncClients(db, [{ id: "81002", name: "효율2" }]);
  const c = await A.getClient(db, "81002");
  const day = (i) => new Date(Date.parse("2026-12-06T00:00:00Z") - i * 86400000).toISOString().slice(0, 10);
  for (let i = 0; i < 23; i++) await D.run(db, "INSERT INTO ads_history (customer_id, date, cost, profit, clk, conv, sales) VALUES (?,?,?,?,?,?,0)", "81002", day(i), 10000, -10000, 40, i < 9 ? 0.3 : 2);
  await D.run(db, "INSERT INTO ads_actions (customer_id, item_id, done_at, by_who, op, applied) VALUES ('81002','nkw-1',?, 'auto','bid_down',1)", new Date().toISOString());
  assert.match(await A.autoBrake(db, c), /전환 브레이크/);
  await D.run(db, "UPDATE ads_history SET conv=2 WHERE customer_id='81002'");
  assert.equal(await A.autoBrake(db, c), "");
});

test("효과 검증 실험: 매출을 모르는 계정은 이익 대신 광고비 · 클릭 · 전환 차이로 (덜 쓴 쪽이 늘 '더 남음'이 되지 않게)", () => {
  const snap = { startedAt: "2026-11-01", test: { a: { profit: -200, cost: 200, clk: 4, conv: 0.2, sales: 0 } }, control: { b: { profit: -200, cost: 200, clk: 4, conv: 0.2, sales: 0 } } };
  const r = A.experimentResult(snap, { period: { since: "2026-11-02", until: "2026-11-15", days: 14 },
    items: [{ id: "a", experiment: "test", profit: -1400, cost: 1400, clk: 28, conv: 0.7 }, { id: "b", experiment: "control", profit: -2800, cost: 2800, clk: 56, conv: 2.8 }] });
  assert.equal(r.basis, "activity");
  assert.equal(r.diff, null);
  assert.equal(r.costDiff, -100); assert.equal(r.clkDiff, -2); assert.equal(r.convDiff, -0.15);
  const line = A.experimentLine({ result: r });
  assert.match(line, /이익으로는 견주지 않음/); assert.match(line, /광고비 -100원/); assert.match(line, /전환 -0.15/);
  assert.doesNotMatch(line, /더 남음/);
});

test("AI 관리 성적표: 비교 고객이 늘어도 DB 질문 수는 그대로 (고객마다 차례로 묻지 않음)", async () => {
  const count = async (nPeers) => {
    const db = makeEnv().DB;
    const ids = Array.from({ length: nPeers }, (_, i) => ({ id: String(90100 + i), name: "p" + i }));
    await A.syncClients(db, [{ id: "90001", name: "AI" }, ...ids]);
    await D.run(db, "UPDATE ads_clients SET autopilot=1, autopilot_on_at='2026-11-01' WHERE customer_id='90001'");
    const put = async (cid, from, n, profit) => { for (let i = 0; i < n; i++) await D.run(db, "INSERT INTO ads_history (customer_id, date, cost, profit, sales) VALUES (?,?,?,?,?)", cid, new Date(Date.parse(from + "T00:00:00Z") + i * 86400000).toISOString().slice(0, 10), 10000, profit, 40000); };
    for (const cid of ["90001", ...ids.map((x) => x.id)]) { await put(cid, "2026-10-04", 28, 1000); await put(cid, "2026-11-01", 28, cid === "90001" ? 1500 : 1100); }
    const c = await A.getClient(db, "90001");
    let n = 0; const orig = db.prepare.bind(db); db.prepare = (sql) => { n++; return orig(sql); };
    const s = await A.aiScorecard(db, c, "2026-12-05");
    db.prepare = orig;
    assert.ok(Math.abs(s.peer - 0.1) < 1e-9);
    assert.equal(s.peers, nPeers);
    return n;
  };
  assert.equal(await count(3), await count(12));
});

test("엔진 리허설용 읽기 전용 API: 고객 설정 읽기 · 자동 운영이 무엇을 쉬겠나 판정 (조건 어긋남 표시)", async () => {
  await A.syncClients(env.DB, [{ id: "83001", name: "리허설" }]);
  await D.run(env.DB, "UPDATE ads_clients SET autopilot=1, margin_unknown=1, margin_confirmed=0, baseline=? WHERE customer_id='83001'", JSON.stringify({ mode: "efficiency", roas: 0, cpc: 300 }));
  const cr = await api("GET", "/ads/api/configs");
  assert.equal(cr.status, 200);
  assert.ok((await cr.json()).clients["83001"]);
  assert.equal((await api("POST", "/ads/api/configs", {})).status, 405);
  // 엔진이 '이익'으로 냈는데 기준선 ROAS 가 없음 → 자동 운영이 쉼 = 조건 어긋남
  const bad = await (await api("POST", "/ads/api/gate-preview", { customerId: "83001", report: { mode: "profit", settings: { baselineRoas: 0, marginConfirmed: false } } })).json();
  assert.equal(bad.contractBreak, true);
  assert.equal(bad.tasks.negatives, "");                     // 마진이 필요 없는 일은 그대로
  const ok = await (await api("POST", "/ads/api/gate-preview", { customerId: "83001", report: { mode: "efficiency", settings: {} } })).json();
  assert.equal(ok.contractBreak, false);
  assert.equal(ok.tasks.bids, "");
  assert.equal((await api("POST", "/ads/api/gate-preview", { customerId: "nope", report: {} })).status, 404);
});

test("아침 메일: 고객이 설정에서 받을 메일을 직접 적으면 발송이 켜짐 · 이미 적힌 주소는 링크로 못 바꿈", async () => {
  await A.syncClients(env.DB, [{ id: "84101", name: "메일고객" }]);
  await D.run(env.DB, "UPDATE ads_clients SET managed=1, email='', enabled=0 WHERE customer_id='84101'");
  const url = `/ads/r/${await tokenOf("84101")}/setup`;
  const save = async (body) => {
    const page = await f(url), h = await page.text();
    const r = await f(url, { method: "POST", headers: { origin: BASE, "content-type": "application/x-www-form-urlencoded", cookie: jarOf(page) },
      body: new URLSearchParams({ _csrf: csrfIn(h) || "x", margin: "30", auto_level: "report", ...body }) });
    return { h, msg: decodeURIComponent(r.headers.get("location") || "") };
  };
  let r = await save({ mail_to: "" });
  assert.match(r.h, /name="mail_to"/); assert.doesNotMatch(r.msg, /아침 메일/);
  assert.equal((await A.getClient(env.DB, "84101")).enabled, 0, "비워 두면 그대로");
  for (const bad of ["없는메일", "a@b.kr,c@d.kr", "<x>@b.kr"]) assert.match((await save({ mail_to: bad })).msg, /주소를 다시 확인/);
  assert.equal((await A.getClient(env.DB, "84101")).email, "");
  r = await save({ mail_to: " Boss@Shop.kr " });
  assert.match(r.msg, /아침 메일은 bo\*\*@shop\.kr 로 다음 아침 분석부터/);
  let c = await A.getClient(env.DB, "84101"); assert.deepEqual([c.email, c.enabled], ["boss@shop.kr", 1]);
  r = await save({ mail_to: "thief@x.kr" });
  assert.match(r.h, /받는 중/); assert.doesNotMatch(r.h, /name="mail_to"|boss@shop\.kr/, "주소는 가려서만 보여 줌");
  c = await A.getClient(env.DB, "84101"); assert.equal(c.email, "boss@shop.kr", "링크로는 못 바꿈");
  await D.run(env.DB, "UPDATE ads_clients SET enabled=0 WHERE customer_id='84101'");
  await save({ mail_to: "thief@x.kr" });
  c = await A.getClient(env.DB, "84101"); assert.deepEqual([c.email, c.enabled], ["boss@shop.kr", 0], "운영사가 끈 발송은 고객 링크로 못 켬");
});
test("메일 그만 받기: 여는 것만으로는 안 꺼짐 · 스스로 끈 것만 다시 켬 · 잘못 온 메일은 운영사만 · 여러 주소면 한 곳만", async () => {
  await A.syncClients(env.DB, [{ id: "84201", name: "그만고객" }]);
  const set = (q) => D.run(env.DB, `UPDATE ads_clients SET ${q} WHERE customer_id='84201'`);
  const cl = () => A.getClient(env.DB, "84201");
  await set("managed=1, email='boss@shop.kr', enabled=1, lead_alert=1, last_at='2026-12-01', last_cost=1000");
  const base = `/ads/r/${await tokenOf("84201")}`;
  const post = async (path, body, origin = BASE) => {
    const page = await f(base + path), h = await page.text();
    const r = await f(base + path, { method: "POST", headers: { origin, "content-type": "application/x-www-form-urlencoded", cookie: jarOf(page) }, body: new URLSearchParams({ _csrf: csrfIn(h) || "x", ...body }) });
    return { h, msg: decodeURIComponent(r.headers.get("location") || "") };
  };
  const badges = async () => A.risksOf(await cl(), null).map((r) => r.key);
  const g = await (await f(base + "/mail")).text();
  assert.match(g, /bo\*\*@shop\.kr/); assert.doesNotMatch(g, /boss@shop/); assert.equal((await cl()).enabled, 1, "열기만 하면 그대로");
  await post("/mail", { leads: "1" }, "https://evil.example"); assert.equal((await cl()).enabled, 1);
  // 아침 메일만 끔 · 문의 알림은 그대로 · 설정에서 다시 켬
  assert.match((await post("/mail", {})).msg, /새 문의 알림 메일은 그대로/);
  let c = await cl(); assert.deepEqual([c.enabled, c.lead_alert, A.mailStopOf(c)], [0, 1, "client"]); assert.ok((await badges()).includes("mailstop"));
  assert.doesNotMatch(await (await f("/super/ads", { headers: { cookie: superJar } })).text(), /name="email_84201"/, "빠른 시작이 다시 켜자고 권하지 않음");
  const s = await post("/setup", { margin: "30", auto_level: "report", mail_on: "1" });
  assert.match(s.h, /아침 메일 다시 받기/); assert.match(s.msg, /아침 메일은 bo\*\*@shop\.kr 로/);
  c = await cl(); assert.deepEqual([c.enabled, c.mail_stop], [1, ""]);
  // 잘못 온 메일: 문의 알림까지 끄고, 고객 링크로는 다시 못 켬
  await post("/mail", { wrong: "1" });
  c = await cl(); assert.deepEqual([c.enabled, c.lead_alert, A.mailStopOf(c)], [0, 0, "wrong"]); assert.ok((await badges()).includes("mailwrong"));
  await post("/setup", { margin: "30", auto_level: "report", mail_on: "1" }); assert.equal((await cl()).enabled, 0);
  // 운영사가 끈 발송도 고객 링크로 못 켬
  await set("mail_stop=''"); await post("/setup", { margin: "30", auto_level: "report", mail_on: "1" }); assert.equal((await cl()).enabled, 0);
  // 운영사가 주소를 고치거나 다시 켜면 표시가 지워짐
  await set("mail_stop='wrong:2026-12-01'"); c = await cl();
  await A.updateClientSettings(env.DB, "84201", { ...A.normalizeSettings({ ...c, email: "right@shop.kr", enabled: "" }, c) });
  c = await cl(); assert.deepEqual([c.email, c.mail_stop], ["right@shop.kr", ""]);
  // 여러 주소: 고른 한 곳만 빠지고 나머지는 계속 받음
  await set("email='a1@x.kr, b22@x.kr', enabled=1");
  assert.match((await post("/mail", { who: "1:다른값" })).msg, /주소를 골라/);
  await post("/mail", { who: "1:b2*@x.kr" });
  c = await cl(); assert.deepEqual([c.email, c.enabled], ["a1@x.kr", 1]);
});
test("확인 메일: 주소를 처음 적으면 한 통 · 리포트로 가는 주소는 안 들어감 · 전용 링크로 끌 수 있음 · 실패하면 사실대로", async () => {
  await A.syncClients(env.DB, [{ id: "84301", name: "확인<b>고객" }]);
  const reset = () => D.run(env.DB, "UPDATE ads_clients SET managed=1, email='', enabled=0, mail_stop='' WHERE customer_id='84301'");
  await reset();
  const token = await tokenOf("84301"), url = `/ads/r/${token}/setup`, env0 = env, realFetch = globalThis.fetch, sent = [];
  let status = 200;
  globalThis.fetch = async (u, init) => { if (String(u).includes("resend")) { sent.push(JSON.parse(init.body)); return new Response("{}", { status }); } return realFetch(u, init); };
  const post = async (path, body) => {
    const page = await f(path), h = await page.text();
    const r = await f(path, { method: "POST", headers: { origin: BASE, "content-type": "application/x-www-form-urlencoded", cookie: jarOf(page) }, body: new URLSearchParams({ _csrf: csrfIn(h) || "x", ...body }) });
    return { h, msg: decodeURIComponent(r.headers.get("location") || "") };
  };
  const save = (mail) => post(url, { margin: "30", auto_level: "report", mail_to: mail });
  try {
    assert.doesNotMatch((await save("a@shop.kr")).msg, /확인 메일/, "메일 발송 설정이 없으면 보냈다고 하지 않음"); assert.equal(sent.length, 0);
    env = { ...env0, RESEND_API_KEY: "re_x", MAIL_FROM: "a@b.kr" };
    await reset();
    assert.match((await save("boss@shop.kr")).msg, /방금 확인 메일을 보냈으니/);
    assert.equal(sent.length, 1); assert.deepEqual(sent[0].to, ["boss@shop.kr"]);
    assert.ok(!sent[0].html.includes(token) && !/ads\/r\//.test(sent[0].html), "리포트 주소가 새면 안 됨"); assert.match(sent[0].html, /확인&lt;b&gt;고객/);
    assert.doesNotMatch(sent[0].html, /이 메일을 무시하세요/);
    await save("other@shop.kr"); assert.equal(sent.length, 1, "이미 적힌 뒤에는 또 보내지 않음");
    const stop = new URL(/href="([^"]+\/ads\/mail\/[^"]+)"/.exec(sent[0].html)[1]).pathname;
    const bad = stop.slice(0, -1) + (stop.endsWith("0") ? "1" : "0");
    assert.equal((await f(bad)).status, 404);
    const r = await post(stop, { wrong: "1" });
    assert.ok(!r.h.includes(token), "그만 받기 전용 화면에도 리포트 주소가 없음"); assert.match(r.msg, /^\/ads\/mail\//);
    assert.ok(!(await (await f(stop)).text()).includes(token));
    assert.equal(A.mailStopOf(await A.getClient(env.DB, "84301")), "wrong");
    // 메일 설정이 없고 GitHub 실행 키만 있으면(실제 사이트) 보낼 편지함으로: 가져가고 · 보내면 지우고 · 실패하면 다시 · 거절이면 기록
    const O = await import("../src/adsOutbox.js"), K = await import("../src/adsKick.js"), n0 = sent.length;
    const box = async () => (await env.DB.prepare("SELECT * FROM ads_outbox").all()).results;
    env = { ...env0, GITHUB_ACTIONS_TOKEN: "ghp_x" };
    await reset();
    assert.match((await save("boss@shop.kr")).msg, /확인 메일이 10분 안에 가니/); assert.equal(sent.length, n0); assert.equal((await box()).length, 1);
    const calls = [], fx = async (u, o) => { calls.push(String(u)); return new Response(null, { status: 204 }); };
    await K.kickAds(env, Date.now(), fx); assert.equal(calls.filter((u) => u.includes("naver-ads-mail.yml")).length, 1);
    await K.kickAds(env, Date.now(), fx); assert.equal(calls.filter((u) => u.includes("naver-ads-mail.yml")).length, 1, "바로 또 깨우지 않음");
    assert.equal((await f("/ads/api/outbox/claim", { method: "POST" })).status, 401);
    const key = await A.issueSyncToken(env.DB), api = async (p, b) => (await f("/ads/api/outbox/" + p, { method: "POST", headers: { authorization: "Bearer " + key, "content-type": "application/json" }, body: JSON.stringify(b || {}) })).json();
    let got = (await api("claim")).mails; assert.deepEqual(got.map((m) => m.to), ["boss@shop.kr"]); assert.ok(!got[0].html.includes(token));
    assert.equal((await api("claim")).mails.length, 0, "같은 메일을 두 번 내주지 않음");
    await api("done", { id: got[0].id, ok: false }); got = (await api("claim")).mails; assert.equal(got.length, 1, "잠깐 실패는 다시");
    await api("done", { id: got[0].id, ok: true }); assert.equal((await box()).length, 0, "보내면 주소 · 내용을 남기지 않음");
    await reset(); await save("no@shop.kr"); got = (await api("claim")).mails; await api("done", { id: got[0].id, ok: false, final: true });
    assert.equal((await box()).length, 0); assert.ok((await env.DB.prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action='광고메일실패'").first()).n >= 1);
    await reset(); await save("boss@shop.kr"); await post(`/ads/r/${token}/mail`, { wrong: "1" }); assert.equal((await box()).length, 0, "그만 받기를 누르면 아직 안 나간 것도 거둠");
    await reset(); await save("boss@shop.kr"); assert.equal(await O.outboxWaiting(env.DB, Date.now() + 25 * 3600e3), 0); assert.equal((await box()).length, 0, "하루 지난 것은 치움");
    env = { ...env0, RESEND_API_KEY: "re_x", MAIL_FROM: "a@b.kr" };
    status = 500; await reset();
    assert.match((await save("boss@shop.kr")).msg, /확인 메일을 보내지 못했습니다/);
  } finally { env = env0; globalThis.fetch = realFetch; }
});
test("고객이 직접 되돌리기: 자동 운영이 바꾼 것만 · 가장 최근 것만 · 광고비 한도 안에서 · 네이버 값이 실제로 돌아감", async () => {
  await A.syncClients(env.DB, [{ id: "84001", name: "되돌림고객" }, { id: "84002", name: "남의가게" }]);
  await D.run(env.DB, "UPDATE ads_clients SET managed=1, autopilot=1 WHERE customer_id IN ('84001','84002')");
  const rep = { generatedAt: new Date().toISOString(), mode: "profit", totals: { cost: 280000 }, settings: {}, period: { since: "2026-11-01", until: "2026-11-28", days: 28 }, items: [] };
  await A.saveReport(env.DB, "84001", rep, JSON.stringify(rep));                       // 계정 하루 1만원 · 주간 +15% = 1,500원
  const ids = {};
  const add = async (k, { item = "nkw-" + k, op = "bid_down", by = "auto", cost = 1000, ap = {}, cid = "84001", days = 10 } = {}) => {
    const r = await env.DB.prepare(`INSERT INTO ads_actions (customer_id, platform, item_id, item_name, action, done_at, before_json, by_who, op, applied, apply_json)
      VALUES (?,'naver',?,?,?,?,?,?,?,1,?) RETURNING id`).bind(cid, item, k, A.APPLY_OPS[op] || op, new Date(Date.now() - days * 86400000).toISOString(),
      JSON.stringify(cost == null ? {} : { perDay: { cost } }), by, op, JSON.stringify({ level: "keyword", field: "bidAmt", beforeValue: 1000, afterValue: 800, ...ap })).first();
    ids[k] = r.id;
  };
  await add("old", { item: "nkw-same", days: 20 }); await add("new", { item: "nkw-same", ap: { beforeValue: 800, afterValue: 700 } });
  await add("up", { op: "bid_up", ap: { beforeValue: 500, afterValue: 600 } });
  await add("big", { op: "off", cost: 5000, ap: { field: "userLock", beforeValue: 0, afterValue: 1 } });
  await add("human", { by: "operator" }); await add("shift", { op: "budget_down", ap: { tag: "shift" } }); await add("runaway", { ap: { tag: "runaway" } });
  await add("unknown", { op: "off", cost: null }); await add("neg", { op: "negative" }); await add("other", { cid: "84002" });
  const store = { "nkw-same": { nccKeywordId: "nkw-same", bidAmt: 700 }, "nkw-up": { nccKeywordId: "nkw-up", bidAmt: 600 }, "nkw-big": { nccKeywordId: "nkw-big", userLock: true }, "nkw-human": { nccKeywordId: "nkw-human", bidAmt: 800 } };
  const mock = naverMock(store), realFetch = globalThis.fetch, env0 = env;
  env = { ...env0, NAVER_ADS_API_KEY: "key-0000-1111", NAVER_ADS_SECRET: "secret-xyz" };
  globalThis.fetch = mock.fn;
  const base = `/ads/r/${await tokenOf("84001")}`;
  const undo = async (k, o) => { const r = await clientPost(`${base}/actions/${ids[k]}/undo`, {}, o); return { status: r.status, ...(await r.json().catch(() => ({}))) }; };
  const shown = async (cookie) => JSON.parse(/<script type="application\/json" id="adsData">([\s\S]*?)<\/script>/.exec(await (await f(base, { headers: cookie ? { cookie } : {} })).text())[1])
    .actions.filter((a) => a.clientUndo).map((a) => a.itemName).sort();
  try {
    assert.deepEqual(await shown(), ["big", "new", "up"], "단추는 되돌릴 수 있는 것에만");
    assert.deepEqual(await shown(superJar), [], "운영사는 원래 쓰던 되돌리기");
    assert.equal((await undo("up", { origin: "https://evil.example" })).status, 403);
    for (const k of ["human", "shift", "runaway", "unknown", "neg", "other", "old"]) assert.equal((await undo(k)).status, 400, k);
    assert.equal(mock.calls.filter((c) => c.m === "PUT").length, 0, "거절한 것은 네이버를 바꾸지 않는다");
    const big = await undo("big");
    assert.equal(big.status, 400); assert.match(big.error, /하루 광고비가 약 5,000원 늘어.*한도.*담당자/);
    assert.equal(store["nkw-big"].userLock, true);
    const ok = await undo("new");
    assert.equal(ok.status, 200, ok.error); assert.equal(store["nkw-same"].bidAmt, 800); assert.equal(ok.restDays, 28);
    assert.equal((await undo("new")).status, 400, "두 번은 안 됨");
    assert.equal((await undo("up")).status, 200); assert.equal(store["nkw-up"].bidAmt, 500);
    assert.equal(Number((await D.first(env.DB, "SELECT COUNT(*) AS n FROM audit_log WHERE action='광고고객되돌림'")).n), 2);
    // 운영사 콘솔: 되돌린 것 2건 · 한도에 막혀 연락을 기다리는 것 1건, 담당자가 되돌리면 요청은 빠짐
    let log = (await A.clientUndoLog(env.DB)).filter((x) => x.customerId === "84001");
    assert.deepEqual(log.map((x) => [x.name, x.ask]).sort(), [["big", true], ["new", false], ["up", false]]); assert.equal(log[0].name, "big", "연락 필요가 맨 위");
    const con = await (await f("/super/ads", { headers: { cookie: superJar } })).text();
    assert.match(con, /id="client-undo"[\s\S]*연락 필요 1건[\s\S]*되돌림 2건/); assert.match(con, /되돌리기 요청 1/);
    const op = await A.undoAction(env, env.DB, await A.getClient(env.DB, "84001"), ids.big);
    assert.equal(op.ok, true, op.error);
    log = (await A.clientUndoLog(env.DB)).filter((x) => x.customerId === "84001");
    assert.deepEqual(log.map((x) => x.name).sort(), ["new", "up"], "담당자가 한 것은 고객이 되돌린 것으로 세지 않음");
    await D.setSetting(env.DB, A.AUTOPILOT_PAUSE_KEY, "1");
    assert.match((await undo("old")).error, /멈춰 둔/);
  } finally { await D.setSetting(env.DB, A.AUTOPILOT_PAUSE_KEY, "0"); globalThis.fetch = realFetch; env = env0; }
  // 한꺼번에 눌러도 한 번에 하나만
  const c = await A.getClient(env.DB, "84001"), e2 = { ...env, NAVER_ADS_API_KEY: "k", NAVER_ADS_SECRET: "s" };
  store["nkw-same"].bidAmt = 800;
  await D.run(env.DB, "DELETE FROM ads_actions WHERE id=?", ids.big);      // 담당자가 되돌린 하루 5천원이 이번 주 증가 한도를 다 써서, 빼고 봄
  const rs = await Promise.all([1, 2, 3].map(() => A.clientUndo(e2, env.DB, c, ids.old, { fetchImpl: mock.fn })));
  assert.equal(rs.filter((r) => r.ok).length, 1); assert.equal(store["nkw-same"].bidAmt, 1000);
  assert.ok(A.risksOf({}, null, Date.now(), undefined, 0, { ask: 0, done: 3 }).some((r) => r.key === "cundo"));
  assert.equal(A.risksOf({}, null, Date.now(), undefined, 0, { ask: 0, done: 2 }).length, 0);
});

test("성적표: 평소 오르내리는 폭의 2.5배를 넘을 때만 좋아졌다 · 나빠졌다고 말함 (12-24)", async () => {
  const db = makeEnv().DB, day = (i) => new Date(Date.parse("2026-11-01T00:00:00Z") + i * 86400000).toISOString().slice(0, 10);
  const score = async (id, after, weekly) => {
    await A.syncClients(db, [{ id, name: "S" + id }]);
    await D.run(db, "UPDATE ads_clients SET autopilot=1, autopilot_on_at='2026-11-01' WHERE customer_id=?", id);
    for (let i = -28; i < 28; i++) await D.run(db, "INSERT INTO ads_history (customer_id, date, cost, profit, sales) VALUES (?,?,?,?,?)", id, day(i), 1000, i < 0 ? 1000 : after, 4000);   // 매출 1원의 이익 0.5원
    await D.run(db, "INSERT INTO ads_reports (customer_id, json, updated_at) VALUES (?,?,datetime('now')) ON CONFLICT(customer_id) DO UPDATE SET json=excluded.json", id, JSON.stringify({ weeklyPast: weekly }));
    return A.aiScorecard(db, await A.getClient(db, id), "2026-12-05");
  };
  const weeks = (amp) => Array.from({ length: 24 }, (_, i) => [7000, 70, 3, 28000 + (Math.floor(i / 4) % 2 ? amp : -amp)]);
  const calm = await score("82101", 1500, weeks(500)), wild = await score("82102", 1500, weeks(20000)), bad = await score("82103", 200, weeks(500)), none = await score("82104", 1500, weeks(500).slice(0, 5));
  assert.deepEqual([calm.verdict, wild.verdict, bad.verdict, none.verdict], ["up", "usual", "down", ""]);
  assert.match(A.scorecardLine(calm), /이익이 확실히 늘었음/);
  assert.match(A.scorecardLine(wild), /아직 좋아졌다 · 나빠졌다고 말할 수 없음/);
  assert.match(A.scorecardLine(none), /결론은 보류/);
});

test("이익 브레이크 안내: 평소 오르내리던 폭 안이면 '급히 볼 일은 아님', 크거나 모르면 '원인을 확인' (12-24)", async () => {
  const db = makeEnv().DB, day = (i) => new Date(Date.now() - (i + 1) * 86400000).toISOString().slice(0, 10);
  const brake = async (id, weekly) => {
    await A.syncClients(db, [{ id, name: "B" + id }]);
    for (let i = 0; i < 23; i++) await D.run(db, "INSERT INTO ads_history (customer_id, date, cost, profit, sales) VALUES (?,?,?,?,?)", id, day(i), 10000, i < 9 ? 3000 : 10000, i < 9 ? 26000 : 40000);
    await D.run(db, "INSERT INTO ads_actions (customer_id, item_id, done_at, by_who, op, applied) VALUES (?,'nkw-1',?, 'auto','bid_up',1)", id, new Date().toISOString());
    if (weekly) await D.run(db, "INSERT INTO ads_reports (customer_id, json, updated_at) VALUES (?,?,datetime('now'))", id, JSON.stringify({ weeklyPast: weekly }));
    return A.autoBrake(db, await A.getClient(db, id));
  };
  const weeks = (amp) => Array.from({ length: 20 }, (_, i) => [70000, 70, 9, 280000 + (i % 2 ? amp : -amp)]);
  const wild = await brake("82201", weeks(150000)), calm = await brake("82202", weeks(1000)), none = await brake("82203", null);
  for (const b of [wild, calm, none]) assert.match(b, /^이익 브레이크/);        // 쉬는 것은 셋 다 같음
  assert.match(wild, /급히 볼 일은 아님/); assert.match(calm, /원인을 확인해 주세요/); assert.match(none, /원인을 확인해 주세요/);
});

test("업체 간 학습: 매출을 모르는 계정의 판단도 기록 → 4주 뒤 채점 → 자주 틀리면 조심하는 쪽으로만 반영 (12-24)", async () => {
  const db = makeEnv().DB;
  await A.syncClients(db, [{ id: "82301", name: "E" }]);
  await D.run(db, "UPDATE ads_clients SET managed=1, autopilot=0 WHERE customer_id='82301'");
  const it = (id, verdict, cost, clk, imp = 1000) => ({ id, name: id, verdict, cost, clk, imp });
  const rep = (a, b) => ({ mode: "efficiency", items: [it("nkw-1", "감액", a, 20), it("nkw-2", "감액", b, 20), it("nkw-3", "유지", 50000, 100), it("grp-1", "감액", 9, 9)] });
  assert.equal((await A.shadowRun(db, "82301", rep(40000, 40000), "2026-11-01")).recorded, 2);      // 키워드만
  assert.equal((await A.shadowRun(db, "82301", { mode: "profit", items: [] }, "2026-12-05")).scored, 0);   // 기준이 바뀌면 채점 안 함
  assert.equal((await A.shadowRun(db, "82301", { ...rep(40000, 8000), items: rep(40000, 8000).items.map((x) => ({ ...x, verdict: "유지" })) }, "2026-12-05")).scored, 2);
  const { all } = await A.shadowSummary(db);
  assert.deepEqual([all.ops.eff_down.judged, all.ops.eff_down.ok], [2, 1]);          // 1번은 계속 비쌈, 2번은 싸짐
  assert.match(A.learningLine(all), /비싼 클릭 줄이기 채점 2\/20개/);
  // 1위 자리값 · 입찰가 한 칸(bidOnly)은 기록하지 않고, 표시가 없던 때의 기록도 비싸다던 것이 아니면 채점하지 않음 (12-30)
  assert.deepEqual(A.shadowPlan({ mode: "efficiency", items: [{ ...it("nkw-1", "감액", 1, 20), bidOnly: true }, { ...it("nkw-2", "증액", 1, 20), bidOnly: true }, it("nkw-3", "감액", 1, 20)] }, { customer_id: "82301" }).map((x) => x.itemId), ["nkw-3"]);
  const now = it("nkw-1", "유지", 11000, 20), others = [now, it("nkw-3", "유지", 50000, 100, 5000)], was = (cost) => ({ cost, clk: 20 });
  assert.equal(A.shadowScoreEff("eff_down", now, others, was(11000)).result, "gone");      // 처음부터 평균보다 10%만 비쌌음
  assert.equal(A.shadowScoreEff("eff_down", now, others, was(20000)).result, "wrong");     // 두 배 비싸다더니 4주 뒤엔 보통
  assert.equal(A.shadowScoreEff("eff_up", now, others, was(20000)).result, "gone");
  assert.equal(A.shadowScoreEff("eff_down", now, others).result, "wrong");                 // 기록에 값이 없으면 전처럼
  assert.equal((await A.shadowLearning(db)).effDownStrict, false);                    // 20개 전에는 반영 안 함
  for (let i = 0; i < 20; i++) await D.run(db, "INSERT INTO ads_shadow (customer_id, day, item_id, name, op, before_json, result, scored_at) VALUES ('82301','2026-11-02',?,'x','eff_down','{}','wrong','2026-12-05')", "nkw-9" + i);
  assert.equal((await A.shadowLearning(db)).effDownStrict, true);
});

test("고객 삭제: 기록까지 지우고, 대행사 목록에 있어도 저절로 안 돌아오고, 직접 추가하면 돌아옴 · 자동 운영 중이거나 이름이 틀리면 안 지움", async () => {
  const env = makeEnv(), db = env.DB;
  await A.syncClients(db, [{ id: "661001", name: "가나상점" }, { id: "661002", name: "다라상점" }]);
  const del = async (id, f = {}) => decodeURIComponent((await A.superAdsDelete({ db, env, params: { id }, form: new URLSearchParams(f), user: { id: null, name: "운영자" } })).headers.get("location")).replace(/\+/g, " ");
  await db.prepare("UPDATE ads_clients SET autopilot=1, last_at='2026-12-01T00:00:00Z' WHERE customer_id='661001'").run();
  assert.match(await del("661001", { confirm_name: "가나상점" }), /먼저 자동 운영을 끄고/);
  await db.prepare("UPDATE ads_clients SET autopilot=0 WHERE customer_id='661001'").run();
  await db.prepare("INSERT INTO ads_history (customer_id, date) VALUES ('661001','2026-12-01'),('661002','2026-12-01')").run();
  assert.match(await del("661001", { confirm_name: "다라상점" }), /아직 삭제하지 않았습니다/);
  assert.ok(await A.getClient(db, "661001"));
  assert.match(await del("661001", { confirm_name: "가나상점" }), /삭제했습니다/);
  assert.equal(await A.getClient(db, "661001"), null);
  const left = (await db.prepare("SELECT customer_id FROM ads_history").all()).results;
  assert.deepEqual(left.map((r) => r.customer_id), ["661002"], "다른 고객 기록은 그대로");
  const out = await A.syncClients(db, [{ id: "661001", name: "가나상점" }, { id: "661002", name: "다라상점" }]);
  assert.equal(out.added, 0);
  assert.equal(await A.getClient(db, "661001"), null, "저절로 돌아오지 않음");
  await A.syncClients(db, [{ id: "661001", name: "가나상점" }], { byHand: true });
  assert.ok(await A.getClient(db, "661001"));
  await A.syncClients(db, [{ id: "661001", name: "가나상점" }]);
  assert.match(await del("661002"), /삭제했습니다/, "분석 전 고객은 이름 없이");
});

test("리포트 목록에 빈 줄이 섞여 와도 빼고 저장 (고객 화면이 '불러오는 중'에서 멈추지 않게), 숫자 목록의 빈 값은 그대로", async () => {
  const { dropHoles } = await import("../src/util.js");
  const r = { campaigns: [null, { name: "가" }, null], rankTable: [{ rows: [{ r: 1 }, null] }], spark: [1, null, 3], empty: [null], gone: null };
  assert.equal(dropHoles(r), 3);
  assert.deepEqual(r, { campaigns: [{ name: "가" }], rankTable: [{ rows: [{ r: 1 }] }], spark: [1, null, 3], empty: [null], gone: null });
  const env = makeEnv();
  await A.syncClients(env.DB, [{ id: "1", name: "지어낸 가게" }]);
  const bad = { generatedAt: new Date().toISOString(), totals: {}, items: [null, { id: "nkw-1", name: "나" }] };
  await A.saveReport(env.DB, "1", bad, JSON.stringify(bad));
  assert.equal((await A.getReport(env.DB, "1")).items.length, 1);
});

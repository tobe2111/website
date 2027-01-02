// 지난달 보고서 모아 보기 (monthBox.js)
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import { ensureSchema } from "../src/schema.js";
import * as D from "../src/db.js";
import * as A from "../src/ads.js";
import * as G from "../src/googleAds.js";
import * as M from "../src/metaAds.js";
import { monthRows, monthBox, monthText, superMonthSent } from "../src/monthBox.js";

let db;
const now = Date.parse("2026-12-31T22:00:00Z");      // 한국 1월 1일 오전 7시
const O = "https://ads.example.test";
before(async () => {
  const env = makeEnv(); db = env.DB; await ensureSchema(db);
  await D.run(db, "INSERT INTO ads_clients (customer_id, name, added_at, token, google_customer_id) VALUES ('111', '가게<b>A', '2026-12-01', 'tokA', '123-456-7890')");
  await D.run(db, "INSERT INTO ads_clients (customer_id, name, added_at, token) VALUES ('222', '가게B', '2026-12-01', 'tokB')");
  for (const id of ["1234567890", "2223334444"]) { await G.saveAccount(db, id, G.normalizeAccount((k) => ({ name: `구글${id[0]}` })[k])); await G.saveMonth(db, id, "2026-12", {}); }
  await D.run(db, "INSERT INTO meta_accounts (account_id, name) VALUES ('777777', '메타만')");
  await M.saveMonth(db, "777777", "2026-12", {});
  await D.run(db, "INSERT INTO ads_monthly (customer_id, month, json) VALUES ('111','2026-12','{}'), ('222','2026-11','{}')");
});
const rowsNow = async () => monthRows(db, await A.listClients(db), now);

test("지난달 보고서가 있는 고객만, 묶은 구글은 한 줄로", async () => {
  const { ym, rows } = await rowsNow();
  assert.equal(ym, "2026-12");
  assert.deepEqual(rows.map((r) => r.key).sort(), ["g2223334444", "m777777", "n111"]);
  const a = rows.find((r) => r.key === "n111");
  assert.equal(a.naver, true); assert.equal(a.google, "1234567890");
});

test("보낼 글: 네이버는 주소, 구글 · 메타는 PDF 안내, 카카오 채팅은 늘", async () => {
  const { ym, rows } = await rowsNow(), t = (k) => monthText(rows.find((r) => r.key === k), ym, O);
  assert.match(t("n111"), /12월 광고 결산/); assert.match(t("n111"), /https:\/\/ads\.example\.test\/ads\/r\/tokA\/m\/2026-12/); assert.match(t("n111"), /구글: https:\/\/ads\.example\.test\/ads\/r\/tokA\/m\/2026-12\/google/); assert.doesNotMatch(t("n111"), /PDF/); assert.match(t("m777777"), /PDF/);
  assert.doesNotMatch(t("m777777"), /ads\/r\//); assert.match(t("m777777"), /메타\(인스타그램/);
  for (const k of ["n111", "m777777", "g2223334444"]) { assert.match(t(k), /pf\.kakao\.com\/_AITdn\/chat/); assert.doesNotMatch(t(k), /\u2014|\/super\//); }
  assert.doesNotMatch(monthText({ ...rows[0], google: "", meta: "" }, ym, O), /PDF/);
});

test("보냄 표시 → 아래로 내려가고, 취소하면 돌아옴", async () => {
  const send = (f) => superMonthSent({ db, form: new URLSearchParams(f) });
  assert.match((await send({ ym: "2026-13", key: "n111" })).headers.get("location"), /err=1/);
  assert.match((await send({ ym: "2026-12", key: "__proto__" })).headers.get("location"), /err=1/);
  assert.doesNotMatch((await send({ ym: "2026-12", key: "n111" })).headers.get("location"), /err=1/);
  let m = await rowsNow();
  assert.equal(m.rows.at(-1).key, "n111"); assert.match(m.rows.at(-1).sent, /^\d{4}-\d\d-\d\d$/);
  const box = monthBox(m, O, "c", now);
  assert.match(box, /2곳 남음/); assert.match(box, / open>/); assert.match(box, /보냄 취소/); assert.match(box, /8일 아침에/); assert.doesNotMatch(box, /<b>A/);
  assert.doesNotMatch(monthBox(m, O, "c", now + 20 * 86400000), / open>/, "월 중순부터는 접어 둠");
  await send({ ym: "2026-12", key: "n111", undo: "1" });
  m = await rowsNow();
  assert.ok(m.rows.every((r) => !r.sent));
  assert.equal(monthBox({ ym: "2026-12", rows: [] }, O, "c", now), "");
});

test("고객이 자기 주소로 구글 · 메타 결산을 연다: 묶인 계정만, 운영사 길 · 계정 이름 없이", async () => {
  const worker = (await import("../src/index.js")).default, env = { ...makeEnv(), DB: db };
  const f = (p) => worker.fetch(new Request("http://localhost" + p, { redirect: "manual" }), env, { waitUntil() {}, passThroughOnException() {} });
  await D.createUser(db, { email: "s@example.test", passwordHash: "x", salt: "x", name: "운영", role: "SUPERADMIN", associationId: null });      // 운영자가 없으면 첫 설정 화면으로 넘김
  const T = "A".repeat(24), U = "B".repeat(24);
  await D.run(db, "UPDATE ads_clients SET token=?, meta_account_id='act_777777' WHERE customer_id='111'", T);
  await D.run(db, "UPDATE ads_clients SET token=? WHERE customer_id='222'", U);
  const base = { month: "2026-12", mode: "profit", basis: "purchase", period: { since: "2026-12-01", until: "2026-12-31", days: 31 }, settings: { marginConfirmed: false },
    totals: { cost: 310000, clk: 900, conv: 20, sales: 900000 }, summary: ["지어낸 요약"], next: [], daily: [] };
  await G.saveMonth(db, "1234567890", "2026-12", base); await M.saveMonth(db, "777777", "2026-12", { ...base, channel: "meta" });
  for (const [k, re] of [["google", /2026년 12월 구글 광고 결산/], ["meta", /2026년 12월 메타 광고 결산/]]) {
    const r = await f(`/ads/r/${T}/m/2026-12/${k}`), h = await r.text();
    assert.equal(r.status, 200, r.headers.get("location") || ""); assert.match(h, re); assert.match(h, /310,000원/); assert.match(h, /가게&lt;b&gt;A 님/);
    assert.doesNotMatch(h, /\/super\/|운영사|묶어 두면|구글1|메타만/); assert.match(h, /noindex/); assert.match(r.headers.get("cache-control"), /no-store/);
    assert.equal((await f(`/ads/r/${U}/m/2026-12/${k}`)).status, 404, "묶이지 않은 고객은 못 봄");
    assert.equal((await f(`/ads/r/${"Q".repeat(24)}/m/2026-12/${k}`)).status, 404);
  }
  for (const p of ["2026-11/google", "2026-13/google", "2026-12/naver", "2026-12/__proto__"]) assert.equal((await f(`/ads/r/${T}/m/${p}`)).status, 404);
  await D.run(db, "UPDATE ads_monthly SET json=? WHERE customer_id='111'", JSON.stringify({ ...base, items: [], campaigns: [] }));
  const n = await (await f(`/ads/r/${T}/m/2026-12`)).text();
  const g = await (await f(`/ads/r/${T}/m/2026-12/google`)).text();
  assert.match(g, new RegExp(`/m/2026-12">네이버 광고`)); assert.match(g, /2026-12\/meta">메타 광고/); assert.doesNotMatch(g, />구글 광고<\/a>/);
  // 대시보드 맨 위: 새 달은 세 매체, 지난달(메타만 있는 달도)은 펼쳐서
  await M.saveMonth(db, "777777", "2026-11", base);
  const d = await (await f(`/ads/r/${T}`)).text(), bar = d.slice(d.indexOf("ads-monthbar"), d.indexOf("</section>", d.indexOf("ads-monthbar")));
  assert.match(bar, /12월 결산 보고서/); for (const k of ["2026-12\"", "2026-12/google\"", "2026-12/meta\"", "2026-11/meta\""]) assert.ok(bar.includes(`/m/${k}`), k);
  assert.match(bar, /지난 보고서 1개월/); assert.ok(!bar.includes("/m/2026-11\""));
  const u = await (await f(`/ads/r/${U}`)).text();
  assert.match(u, /11월 결산 보고서/); assert.doesNotMatch(u, /m\/2026-1\d\/(google|meta)/, "묶지 않은 매체는 없음");
  assert.match(n, new RegExp(`/ads/r/${T}/m/2026-12/google`)); assert.match(n, new RegExp(`/ads/r/${T}/m/2026-12/meta`));
});

test("구글 · 메타만 하는 고객: 주소를 만들면 결산과 지금 성과가 열리고, 없애면 닫힌다", async () => {
  const worker = (await import("../src/index.js")).default, S = await import("../src/mediaShare.js"), env = { ...makeEnv(), DB: db };
  const f = (p) => worker.fetch(new Request("http://localhost" + p, { redirect: "manual" }), env, { waitUntil() {}, passThroughOnException() {} });
  const post = new Request("http://localhost/super/channels/share", { method: "POST", headers: { origin: "http://localhost" } });
  const set = (o, request = post) => S.superShare({ db, request, url: new URL("http://localhost/super/channels/share"), form: new URLSearchParams(o) }), id = "2223334444", tok = async () => (await S.shareTokens(db)).get(`g${id}`);
  for (const key of ["g999", "n111", "__proto__", ""]) assert.match((await set({ key })).headers.get("location"), /err=1/);
  assert.equal(await tok(), undefined);
  await set({ key: `g${id}` }); const t = await tok(); await set({ key: `g${id}` }); assert.equal(await tok(), t, "두 번 눌러도 주소는 그대로"); assert.match(t, A.TOKEN_RE);
  const base = { month: "2026-12", mode: "profit", basis: "purchase", period: { since: "2026-12-01", until: "2026-12-31", days: 31 }, settings: { marginConfirmed: false }, totals: { cost: 420000, clk: 70, conv: 2, sales: 500000 }, summary: [], next: [], daily: [] };
  await G.saveMonth(db, id, "2026-12", base);
  const made = new Date(Date.now() - 36e5).toISOString(), md = new Date(Date.parse(made) + 9 * 36e5);      // 방금 만든 리포트 (날짜를 박아 두면 사흘 뒤 '오래된 숫자'가 되어 시험이 깨짐)
  await D.run(db, "INSERT INTO gads_reports (customer_id, json, updated_at) VALUES (?,?,?)", id, JSON.stringify({ generatedAt: made, mode: "profit", period: { days: 28 }, totals: { cost: 380000, clk: 61, conv: 2, sales: 450000, profit: -123456 }, alerts: [{ type: "stopped" }] }), made);
  const m = await f(`/ads/v/${t}/m/2026-12`), mh = await m.text(), hr = await f(`/ads/v/${t}`), h = await hr.text();
  assert.equal(m.status, 200); assert.match(mh, /420,000원/); assert.match(mh, new RegExp(`href="/ads/v/${t}"`));
  assert.equal(hr.status, 200); assert.match(h, /380,000원/); assert.match(h, new RegExp(`${md.getUTCMonth() + 1}월 ${md.getUTCDate()}일에 정리한`)); assert.match(h, /광고가 나가지 않고/); assert.match(h, new RegExp(`/ads/v/${t}/m/2026-12"`));
  assert.doesNotMatch(h, /123,456/, "마진율을 모르면 남은 돈을 말하지 않음");
  for (const [r, b] of [[m, mh], [hr, h]]) { assert.doesNotMatch(b, /\/super\/|운영사|\u2014/); assert.match(b, /noindex/); assert.match(r.headers.get("cache-control"), /no-store/); assert.equal(r.headers.get("referrer-policy"), "no-referrer"); }
  await D.setSetting(db, "ads_rest", JSON.stringify({ [`g${id}`]: new Date().toISOString().slice(0, 10) }));
  assert.doesNotMatch(await (await f(`/ads/v/${t}`)).text(), /나가지 않고/, "일부러 쉬는 고객"); await D.setSetting(db, "ads_rest", "{}");
  for (const p of [`${t}/m/2026-10`, `${t}/m/2026-13`, "Z".repeat(24), "constructor".repeat(2)]) assert.equal((await f(`/ads/v/${p}`)).status, 404, p);
  assert.equal((await f(`/ads/r/${t}`)).status, 404, "네이버 고객 화면으로는 못 엶");
  const v = await rowsNow(), row = v.rows.find((r) => r.key === `g${id}`), text = monthText(row, v.ym, O), box = monthBox(v, O, "c", now);
  assert.match(text, new RegExp(`${O}/ads/v/${t}/m/2026-12`)); assert.match(text, /pf\.kakao\.com\/_AITdn\/chat/); assert.doesNotMatch(text, /PDF|\u2014/); assert.match(box, /주소 없애기/);
  // 계정 화면: 문구 복사 · 열어 본 횟수(미리보기는 안 셈) · 묶인 계정은 네이버 고객 주소
  const line = async (k) => S.shareLine(await S.shareState(db), { customer_id: k.slice(1), name: "가게<b>" }, O, "c", "gads");
  const before = Number(((await S.shareState(db)).seen[`g${id}`] || {}).n) || 0;
  await worker.fetch(new Request(`http://localhost/ads/v/${t}`, { headers: { "user-agent": "facebookexternalhit/1.1" } }), env, { waitUntil() {}, passThroughOnException() {} });
  assert.equal((await S.shareState(db)).seen[`g${id}`].n, before);
  await worker.fetch(new Request(`http://localhost/ads/v/${t}`, { headers: { "user-agent": "Mozilla/5.0 KAKAOTALK 10.1" } }), env, { waitUntil() {}, passThroughOnException() {} });
  const l = await line(`g${id}`);
  assert.match(l, new RegExp(`고객이 ${before + 1}번 열어 봄`)); assert.match(l, new RegExp(`${O}/ads/v/${t}`)); assert.match(l, /pf\.kakao\.com/); assert.doesNotMatch(l, /<b>"|\u2014/);
  assert.match(await line("g1234567890"), /묶인 네이버 고객/); assert.match(await line("g555"), /고객 주소 만들기/); assert.match(await line("g555"), /name="to" value="gads"/);
  assert.match((await set({ key: `g${id}`, to: "gads" })).headers.get("location"), new RegExp(`^/super/gads.*#g-${id}$`));
  assert.match((await set({ key: `g${id}`, off: "1" }, new Request("http://localhost/x", { method: "POST", headers: { origin: "https://evil.test" } }))).headers.get("location"), /err=1/);
  assert.equal((await f(`/ads/v/${t}`)).status, 200, "다른 사이트에서 온 요청은 못 없앰");
  await set({ key: `g${id}`, off: "1" }); assert.equal((await S.shareState(db)).seen[`g${id}`], undefined); assert.equal((await f(`/ads/v/${t}`)).status, 404); assert.match(monthBox(await rowsNow(), O, "c", now), /고객 주소 만들기/);
});

test("고객에게 보일 이름: 콘솔 이름의 '계정 B' 꼬리는 안 보이고, 정한 이름이 화면 · 메일 · 문구에 쓰인다", async () => {
  const S = await import("../src/mediaShare.js"), id = "2223334444", key = `g${id}`, url = new URL("http://localhost/x");
  const request = new Request(url, { method: "POST", headers: { origin: "http://localhost" } }), post = (h, o, r = request) => S[h]({ db, request: r, url, form: new URLSearchParams(o) });
  await D.run(db, "UPDATE gads_accounts SET name='콘솔이름 계정 B' WHERE customer_id=?", id);
  await post("superShare", { key }); const t = (await S.shareTokens(db)).get(key);
  const home = async () => (await S.mediaHome({ db, env: {}, url, request, params: { token: t } })).text(), mail = async () => (await G.weeklyMail(db, await G.getAccount(db, id), { totals: {} })).html;
  assert.match(await home(), /콘솔이름 님/); assert.doesNotMatch(await home(), /계정 B/); assert.doesNotMatch(await mail(), /계정 B/);
  assert.match((await post("superPubName", { key, name: "x" }, new Request(url, { method: "POST", headers: { origin: "https://evil.test" } }))).headers.get("location"), /err=1/);
  assert.match((await post("superPubName", { key: "g999", name: "x" })).headers.get("location"), /err=1/);
  await post("superPubName", { key, name: "  우리  꽃집<b> ", to: "gads" });
  const row = (await rowsNow()).rows.find((r) => r.key === key);
  assert.match(await home(), /우리 꽃집&lt;b&gt; 님/); assert.match(await mail(), /우리 꽃집&lt;b&gt; 구글/); assert.match(monthText(row, "2026-12", O), /우리 꽃집<b> 사장님/); assert.equal(row.name, "콘솔이름 계정 B", "콘솔에서는 그대로");
  await D.run(db, "INSERT INTO ads_clients (customer_id, name, added_at, token, google_customer_id) VALUES ('444','묶은가게','2026-12-01',?,?)", "D".repeat(24), id);
  const P = await import("../src/adsPages.js"), linked = await (await P.adsMonthlyMedia({ db, env: {}, url, request, params: { token: "D".repeat(24), ym: "2026-12", ch: "google" } })).text();
  assert.match(linked, /묶은가게 님/); assert.doesNotMatch(linked, /우리 꽃집/, "묶인 고객은 네이버 고객 이름으로");
  await D.run(db, "DELETE FROM ads_clients WHERE customer_id='444'");
  await post("superPubName", { key, name: "" }); assert.match(await home(), /콘솔이름 님/);
});

test("광고비를 썼는데 결산이 없는 고객은 드러나고, 분석 쪽에 다시 만들라고 알린다", async () => {
  const e = makeEnv(), d = e.DB; await ensureSchema(d);
  const add = async (id, name, added, day, cost) => { await D.run(d, "INSERT INTO ads_clients (customer_id, name, added_at, token, enabled, managed) VALUES (?,?,?,?,0,1)", id, name, added, `tok${id}`); await D.run(d, "INSERT INTO ads_history (customer_id, date, cost) VALUES (?,?,?)", id, day, cost); };
  await add("1", "빠진<b>가게", "2026-11-01", "2026-12-20", 5000); await add("2", "쉰가게", "2026-11-01", "2026-12-20", 0); await add("3", "새가게", "2027-01-02T01:00:00Z", "2026-12-20", 5000); await add("4", "된가게", "2026-11-01", "2026-12-20", 5000);
  await D.run(d, "INSERT INTO ads_monthly (customer_id, month, json) VALUES ('4','2026-12',?)", JSON.stringify({ totals: { cost: 5000 } }));
  for (const [id, cost] of [["1111111111", 900], ["2222222222", 0]]) { await G.saveAccount(d, id, G.normalizeAccount((k) => ({ name: `구글${id[0]}`, managed: "1" })[k])); await D.run(d, "UPDATE gads_accounts SET managed=1, created_at='2026-11-01 00:00:00' WHERE customer_id=?", id);
    await D.run(d, "INSERT INTO gads_reports (customer_id, json, updated_at) VALUES (?,?,'x')", id, JSON.stringify({ daily: [{ date: "2026-12-30", cost }] })); }
  await add("5", "안맡은가게", "2026-11-01", "2026-12-20", 5000); await D.run(d, "UPDATE ads_clients SET managed=0 WHERE customer_id='5'");      // 메일을 끈 고객(enabled=0)은 넣고, 관리하지 않는 고객은 뺌
  const at = (s) => Date.parse(s), rowsAt = async (t) => monthRows(d, await A.listClients(d), t), day2 = at("2027-01-02T03:00:00Z");
  const r = await rowsAt(day2); assert.deepEqual(r.missing, [{ name: "빠진<b>가게", k: "naver" }, { name: "구글1", k: "google" }]);
  assert.deepEqual((await rowsAt(at("2026-12-31T23:30:00Z"))).missing, [], "1일 오전에는 아직 만드는 중");
  const h = monthBox(r, O, "c", day2); assert.match(h, /만들어지지 않은 고객 2곳/); assert.match(h, /빠진&lt;b&gt;가게 \(네이버\), 구글1 \(구글\)/); assert.match(h, /저절로 다시/); assert.match(h, / open>/);
  assert.match(monthBox({ ...r, rows: [] }, O, "c", at("2027-01-20T03:00:00Z")), /기간\(7일\)이 지났습니다/);
  assert.deepEqual([...(await A.missingMonth(d, day2)).ids], ["1"]);
  // 분석 쪽에 가는 설정 (지금 시각 기준이라 지난달로 다시 심음)
  const ym = new Date(Date.UTC(new Date(Date.now() + 9 * 3600e3).getUTCFullYear(), new Date(Date.now() + 9 * 3600e3).getUTCMonth(), 0)).toISOString().slice(0, 7);
  await D.run(d, "DELETE FROM ads_monthly"); await D.run(d, "UPDATE ads_history SET date=?", `${ym}-20`); await D.run(d, "UPDATE ads_clients SET added_at='2026-01-01'");
  await D.run(d, "INSERT INTO ads_monthly (customer_id, month, json) VALUES ('4',?,'{}')", ym);
  await D.createUser(d, { email: "s2@example.test", passwordHash: "x", salt: "x", name: "운영", role: "SUPERADMIN", associationId: null });
  const worker = (await import("../src/index.js")).default, key = await A.issueSyncToken(d);
  const c = (await (await worker.fetch(new Request("http://localhost/ads/api/configs", { headers: { authorization: `Bearer ${key}` } }), e, { waitUntil() {}, passThroughOnException() {} })).json()).clients;
  assert.equal(c["1"].noMonth, ym); assert.equal(c["2"].noMonth, undefined); assert.equal(c["4"].noMonth, undefined);
});

test("고객 화면: 날짜별 광고비 · 바꿔 드린 것(되돌린 것 · 오래된 것은 빼고) · 구글이 센 문의", async () => {
  const S = await import("../src/mediaShare.js"), e = makeEnv(), d = e.DB, url = new URL("http://localhost/x"); await ensureSchema(d);
  const request = new Request(url, { method: "POST", headers: { origin: "http://localhost" } }), iso = (n) => new Date(Date.now() - n * 864e5).toISOString();
  await G.saveAccount(d, "2223334444", G.normalizeAccount((k) => ({ name: "꽃집" })[k])); await D.run(d, "INSERT INTO meta_accounts (account_id, name) VALUES ('777777', '옷집')");
  const open = async (key) => { await S.superShare({ db: d, request, url, form: new URLSearchParams({ key }) }); const r = await S.mediaHome({ db: d, env: {}, url, request, params: { token: (await S.shareTokens(d)).get(key) } }); assert.equal(r.status, 200); return r.text(); };
  assert.doesNotMatch(await open("g2223334444"), /바꿔 드린 것|날짜별/, "리포트가 없으면 빈 칸을 보이지 않음");
  const act = (name, status, at) => D.run(d, "INSERT INTO gads_actions (customer_id, proposal_id, item_key, op, name, target, before_v, after_v, resource, status, by_name, done_at) VALUES ('2223334444',?,'k','negative',?,'{}','','공짜','r',?,'x',?)", name, name, status, at);
  await act("캠페인<b>1", "applied", iso(2)); await act("되돌린것", "undone", iso(2)); await act("오래된것", "applied", iso(60));
  await D.run(d, "INSERT INTO gads_reports (customer_id, json, updated_at) VALUES ('2223334444',?,'x')", JSON.stringify({ generatedAt: iso(0), mode: "efficiency", totals: { cost: 5000, clk: 9 }, daily: [{ date: "2026-12-20", cost: 5000 }], effects: [{}, {}, {}], effectsSummary: { better: 2 } }));
  const g = await open("g2223334444");
  assert.match(g, /날짜별 광고비/); assert.match(g, /바꿔 드린 것 1건/); assert.match(g, /캠페인&lt;b&gt;1/); assert.match(g, /공짜&#39; 검색에는 안 나가게 함/); assert.doesNotMatch(g, /되돌린것|오래된것|\/super\/|\u2014/); assert.match(g, /3건을[^<]*<b>2건이 좋아졌습니다/);
  await D.run(d, "INSERT INTO meta_reports (account_id, json, updated_at) VALUES ('777777',?,'x')", JSON.stringify({ generatedAt: iso(0), mode: "profit", totals: { cost: 5000, clk: 9 }, daily: [] }));
  const m = await open("m777777"); assert.match(m, /이 기간에는 바꾼 것이 없습니다/); assert.doesNotMatch(m, /날짜별/);
});

test("고객 화면: 분석이 이틀 넘게 안 왔으면 언제 숫자인지와 까닭을 적고, 매일 바뀐다거나 지금 멈췄다고 하지 않는다", async () => {
  const S = await import("../src/mediaShare.js"), M = await import("../src/metaAds.js"), P = await import("../src/adsPages.js"), { staleNote } = await import("../src/util.js"), d = makeEnv().DB, url = new URL("http://localhost/x"); await ensureSchema(d);
  const now = Date.parse("2027-01-02T03:00:00Z"), at = (s) => ({ generatedAt: s });
  assert.equal(staleNote(at("2026-12-31T04:00:00Z"), "", now), ""); assert.equal(staleNote(null), ""); assert.equal(staleNote({}), ""); assert.match(staleNote(at("2026-12-30T22:50:00Z"), "", now), /2026년 12월 31일에 정리한/);
  const request = new Request(url, { method: "POST", headers: { origin: "http://localhost" } }), ago = (n) => new Date(Date.now() - n * 864e5).toISOString();
  await D.run(d, "INSERT INTO meta_accounts (account_id, name, managed) VALUES ('777777', '옷집', 1)"); await S.superShare({ db: d, request, url, form: new URLSearchParams({ key: "m777777" }) });
  const t = (await S.shareTokens(d)).get("m777777"), put = (n) => D.run(d, "INSERT OR REPLACE INTO meta_reports (account_id, json, updated_at) VALUES ('777777',?,'x')", JSON.stringify({ generatedAt: ago(n), mode: "profit", totals: { cost: 5000, clk: 9 }, alerts: [{ type: "stopped" }], daily: [] }));
  const open = async () => (await S.mediaHome({ db: d, env: {}, url, request, params: { token: t } })).text();
  await put(0); let h = await open(); assert.match(h, /매일 아침 새로 바뀝니다\./); assert.match(h, /flash-err">지금 광고가 나가지/); assert.doesNotMatch(h, /flash-warn/);
  await put(5); h = await open(); assert.match(h, /flash-warn">아래는 .*일에 정리한 숫자입니다\. 새 숫자가 아직/); assert.doesNotMatch(h, /매일 아침 새로 바뀝니다\.|지금 광고가 나가지|최근 28일 성과/);
  await M.saveIdle(d, "777777"); assert.match(await open(), /나간 광고가 없어/);
  await M.saveCuts(d, { 777777: { at: ago(1) } }); assert.match(await open(), /연결이 풀려/);
  await D.run(d, "UPDATE meta_accounts SET managed=0"); assert.match(await open(), /분석을 쉬고 있어/);
  // 네이버 고객 화면도 같게
  await D.run(d, "INSERT INTO ads_clients (customer_id, name, added_at, token, enabled, managed) VALUES ('8','가게','2026-11-01',?,1,1)", "E".repeat(24));
  const nav = async (n) => { await D.run(d, "INSERT OR REPLACE INTO ads_reports (customer_id, json, updated_at) VALUES ('8',?,'x')", JSON.stringify({ generatedAt: ago(n), mode: "efficiency", totals: { cost: 5000, clk: 9 }, daily: [], items: [] })); return (await P.adsDashboard({ db: d, env: {}, url, request, query: new URLSearchParams(), params: { token: "E".repeat(24) } })).text(); };
  assert.doesNotMatch(await nav(0), /flash-warn/); assert.match(await nav(4), /flash-warn">아래는/); await D.run(d, "UPDATE ads_clients SET managed=0"); assert.match(await nav(4), /분석을 쉬고 있어/);
});

test("네이버에 묶인 구글 · 메타: 네이버 리포트에서 지금 성과로 가고, 이름은 고객 이름 · 묶지 않거나 맡지 않으면 닫힌다", async () => {
  const e = makeEnv(), d = e.DB, worker = (await import("../src/index.js")).default, T = "linkedtokenlinkedtoken1"; await ensureSchema(d);
  await D.createUser(d, { email: "s3@example.test", passwordHash: "x", salt: "x", name: "운영", role: "SUPERADMIN", associationId: null });
  await D.run(d, "INSERT INTO ads_clients (customer_id, name, added_at, token, enabled, google_customer_id, meta_account_id) VALUES ('9','묶인가게','2026-11-01',?,1,'333-444-5555','act_888888')", T);
  await G.saveAccount(d, "3334445555", G.normalizeAccount((k) => ({ name: "내부계정이름" })[k])); await D.run(d, "UPDATE gads_accounts SET managed=1");
  await D.run(d, "INSERT INTO meta_accounts (account_id, name, managed) VALUES ('888888','메타내부',1)");
  const f = async (p) => { const r = await worker.fetch(new Request(`http://localhost${p}`), e, { waitUntil() {}, passThroughOnException() {} }); return [r.status, await r.text()]; };
  const put = (demo) => D.run(d, "INSERT OR REPLACE INTO gads_reports (customer_id, json, updated_at) VALUES ('3334445555',?,'x')", JSON.stringify({ generatedAt: new Date().toISOString(), mode: "efficiency", account: { demo }, totals: { cost: 5000, clk: 9 }, daily: [] }));
  assert.equal((await f(`/ads/r/${T}/google`))[0], 404, "리포트가 없으면 닫힘"); assert.doesNotMatch((await f(`/ads/r/${T}`))[1], /함께 맡기신/);
  await put(true); assert.equal((await f(`/ads/r/${T}/google`))[0], 404, "보기용 가짜 리포트는 고객에게 안 보임");
  const S = await import("../src/mediaShare.js"); assert.equal((await S.shareState(d)).report.size, 0);
  await put(false); await G.saveMonth(d, "3334445555", "2026-11", { month: "2026-11", totals: { cost: 1000 } });
  assert.match(S.shareLine(await S.shareState(d), { customer_id: "3334445555", name: "x" }, O, "c", "gads"), new RegExp(`/ads/r/${T}/google"`)); assert.match(S.shareLine(await S.shareState(d), { account_id: "888888", name: "x" }, O, "c", "meta"), new RegExp(`/ads/r/${T}"`));
  const home = (await f(`/ads/r/${T}`))[1]; assert.match(home, /함께 맡기신 광고의 지금 성과/); assert.ok(home.includes(`/ads/r/${T}/google"`)); assert.ok(!home.includes(`/ads/r/${T}/meta"`));
  const [s, g] = await f(`/ads/r/${T}/google`); assert.equal(s, 200); assert.match(g, /묶인가게 님 구글 광고 리포트/); assert.doesNotMatch(g, /내부계정이름|\/super\//); assert.ok(g.includes(`/ads/r/${T}/m/2026-11/google"`)); assert.ok(g.includes(`href="/ads/r/${T}"`));
  assert.equal((await f(`/ads/r/${T}/m/2026-11/google`))[0], 200); assert.equal((await f(`/ads/r/${T}/meta`))[0], 404); assert.equal((await f("/ads/r/wrongtokenwrongtoken12/google"))[0], 404);
  await D.run(d, "UPDATE gads_accounts SET managed=0"); assert.equal((await f(`/ads/r/${T}/google`))[0], 404, "맡지 않는 계정");
  await D.run(d, "UPDATE gads_accounts SET managed=1"); await D.run(d, "UPDATE ads_clients SET google_customer_id=''"); assert.equal((await f(`/ads/r/${T}/google`))[0], 404, "묶음을 풀면 닫힘");
});

test("연휴 전에 쉬는지 묻기: 3주 전부터 · 답을 적으면 쉬는 기간으로 이어지고, 구글 · 메타도 끌 때와 켤 때를 알린다", async () => {
  const H = await import("../src/holidayAsk.js"), R = await import("../src/adsRest.js"), d = makeEnv().DB; await ensureSchema(d);
  const at = (s) => Date.parse(`${s}:00+09:00`), daily = (c, end) => Array.from({ length: 14 }, (_, i) => [new Date(Date.parse(end) - (13 - i) * 864e5).toISOString().slice(0, 10), c]);
  const rows = (end, g = 5000) => [{ name: "쉬는<b>분식", client: "55", naver: { cost: 1, daily: daily(10000, end) }, google: { cost: 1, ai: true, link: "/super/gads#g-1", daily: daily(g, end) } },
    { name: "메타만", naver: null, google: null, meta: { ai: true, link: "/m", daily: daily(3000, end) }, unlinked: { kind: "meta", id: "777777", pub: "메타가게" } },
    { name: "쉬는중", client: "56", naver: { resting: "n56", daily: daily(9000, end) } }, { name: "안씀", client: "57", naver: { daily: daily(0, end) } }];
  assert.equal(await H.holidayRows(d, rows("2027-01-14"), at("2027-01-15T10:00")), null);
  assert.equal(await H.holidayRows(d, rows("2027-02-09"), at("2027-02-10T10:00")), null);
  let x = await H.holidayRows(d, rows("2027-01-15"), at("2027-01-16T00:10"));
  assert.deepEqual(x.rows.map((r) => [r.key, Math.round(r.day)]), [["n55", 15000], ["m777777", 3000]]);
  let h = H.holidayBox(x, "c");
  assert.match(h, /설 연휴에 쉬는지 물어보기/); assert.match(h, /답 안 받은 곳 2곳/); assert.match(h, /연휴 4일 동안 약 60,000원/); assert.ok(!h.includes("쉬는<b>"));
  const t = H.holidayText(x.rows[1], x.h);
  assert.match(t, /메타가게 사장님, 곧 설 연휴입니다 \(2월 6일 토요일부터 2월 9일 화요일까지\)/); assert.match(t, /2월 10일 아침 9시에 다시/); assert.match(t, /pf\.kakao\.com/); assert.doesNotMatch(h + t, /\u2014/);
  for (const k of ["n55", "m777777"]) await R.setRestPlan(d, k, { from: "2027-02-06", to: "2027-02-10T08:30" }, at("2027-01-16T10:00"));
  x = await H.holidayRows(d, rows("2027-01-15"), at("2027-01-16T10:00")); h = H.holidayBox(x, "c");
  assert.match(h, /모두 답 받음/); assert.match(h, /2월 6일부터 쉬고 2월 10일 08:30에 다시 켜기/);
  const todo = async (end, when, g) => (await H.mediaPlanTodo(d, rows(end, g), at(when))).map((s) => s.replace(/<[^>]+>/g, ""));
  assert.deepEqual(await todo("2027-02-03", "2027-02-04T10:00"), []);
  const off = await todo("2027-02-04", "2027-02-05T10:00"); assert.equal(off.length, 2); assert.match(off[0], /쉬는<b>분식|구글 광고: 오늘 밤 12시 전에/); assert.doesNotMatch(off.join(""), /네이버/);
  assert.deepEqual(await todo("2027-02-05", "2027-02-06T10:00"), [], "전날까지 나간 것은 정상");
  assert.match((await todo("2027-02-06", "2027-02-07T10:00"))[0], /쉬기로 한 날인데/);
  const on = await todo("2027-02-05", "2027-02-10T09:00"); assert.match(on[1], /메타 광고: 광고를 다시 켜기로 한 때가 지났습니다.*캠페인만 켜 주세요\./);
  assert.deepEqual(await todo("2027-02-10", "2027-02-11T09:00"), [], "다시 나가면 사라짐");
});

test("연휴 묻기 단추: 물어봄 · 그대로 · 쉬는 날짜 · 지우기, 없는 고객과 엉뚱한 날짜는 받지 않는다", async (t) => {
  const { superHoliday } = await import("../src/holidayAsk.js"), R = await import("../src/adsRest.js"), d = makeEnv().DB; await ensureSchema(d);
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-01-20T03:00:00Z") });
  await D.run(d, "INSERT INTO ads_clients (customer_id, name, added_at, token) VALUES ('55','분식','2026-12-01','tok')");
  const go = async (o) => decodeURIComponent((await superHoliday({ db: d, form: new URLSearchParams(o) })).headers.get("location")).replace(/\+/g, " ");
  const note = async () => JSON.parse((await D.getSetting(d, "ads_holiday:2027-02-06")) || "{}");
  assert.match(await go({ key: "n99", op: "open" }), /찾지 못했습니다/); assert.match(await go({ key: "n55", op: "x" }), /알 수 없습니다/);
  await go({ key: "n55", op: "sent" }); assert.deepEqual(await note(), { n55: { sent: "2027-01-20" } });
  await go({ key: "n55", op: "open" }); assert.equal((await note()).n55.open, 1);
  assert.match(await go({ key: "n55", op: "rest", from: "2027-03-01", to: "2027-03-02", time: "08:30" }), /겹치지 않는/);
  assert.match(await go({ key: "n55", op: "rest", from: "2027-02-06", to: "2027-02-10", time: "08:30" }), /저장했습니다/);
  assert.equal((await note()).n55.open, undefined); assert.equal((await R.restPlans(d)).n55.to, "2027-02-10T08:30");
  await go({ key: "n55", op: "undo" }); assert.deepEqual(await R.restPlans(d), {}); assert.equal((await note()).n55.sent, "2027-01-20");
});

test("고객이 리포트 주소에서 연휴 답하기: 답이 콘솔에 적히고, 운영사가 정한 기간 · 오늘부터 · 한 달 넘는 쉼은 바꾸지 못한다", async (t) => {
  const H = await import("../src/holidayAsk.js"), R = await import("../src/adsRest.js"), d = makeEnv().DB, T = "holidaytokenholidaytok1"; await ensureSchema(d);
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-01-20T03:00:00Z") });
  await D.run(d, "INSERT INTO ads_clients (customer_id, name, added_at, token) VALUES ('55','분식','2026-12-01',?)", T);
  const rep = { daily: [{ date: "2027-01-19", cost: 5000 }] }, url = new URL("https://app.example.test/"), c = await A.getClientByToken(d, T);
  const go = async (o, token = T) => { const r = await H.adsClientHoliday({ db: d, url, params: { token }, form: new URLSearchParams(o), env: {} }); return r.status === 404 ? "404" : decodeURIComponent(r.headers.get("location")).replace(/\+/g, " "); };
  const view = () => H.clientHoliday(d, c, rep, "c"), rows = [{ name: "분식", client: "55", naver: { cost: 5000, daily: [["2027-01-19", 5000]] } }], box = async () => H.holidayBox(await H.holidayRows(d, rows), "c", "https://o.test");
  assert.equal(await H.clientHoliday(d, c, { daily: [] }, "c"), "", "광고비가 안 나가는 고객에게는 묻지 않음");
  assert.match(await view(), /설 연휴에 광고를 어떻게 할까요/); assert.match(await box(), new RegExp(`https://o.test/ads/r/${T}#holiday`)); assert.equal((await H.holidayAsks(d, rows)).get("n55"), "설");
  assert.equal(await go({ op: "open" }, "wrongtokenwrongtoken123"), "404"); assert.match(await go({ op: "zz" }), /답을 골라/);
  assert.match(await go({ op: "open" }), /그대로 켜 두겠습니다/); assert.match(await view(), /연휴에도 광고를 그대로 켜 둡니다/); assert.match(await box(), /고객이 직접 답함.*그대로 켜 둠/); assert.equal((await H.holidayAsks(d, rows)).size, 0);
  const rest = (from, to) => go({ op: "rest", from, to, time: "08:30" });
  assert.match(await rest("2027-01-20", "2027-02-10"), /오늘부터/); assert.match(await rest("2027-01-21", "2027-03-10"), /한 달이 넘게/); assert.match(await rest("2027-01-21", "2027-01-25"), /겹치지 않는/);
  assert.match(await rest("2027-02-06", "2027-02-10"), /2월 6일부터 쉬고/); assert.equal((await R.restPlans(d)).n55.from, "2027-02-06"); assert.match(await view(), /답 바꾸기/); assert.match(await box(), /고객이 직접 답함/);
  await go({ op: "open" }); assert.deepEqual(await R.restPlans(d), {}, "고객이 답을 바꾸면 지움");
  await R.setRestPlan(d, "n55", { from: "2027-02-01", to: "2027-02-20T08:30" }); await D.setSetting(d, "ads_holiday:2027-02-06", "{}");
  assert.match(await rest("2027-02-06", "2027-02-10"), /담당자가 정해 둔/); assert.match(await go({ op: "open" }), /담당자가 정해 둔/); assert.equal((await R.restPlans(d)).n55.from, "2027-02-01"); assert.doesNotMatch(await view(), /답 바꾸기/);
  const { rowState } = await import("../src/channelsPage.js");
  assert.deepEqual(rowState({ cost: 1, askHoliday: "설" }), ["ok", "설 연휴에 쉬는지 물어봐 주세요"]); assert.equal(rowState({ cost: 1, askHoliday: "설", stale: true })[0], "warn");
});

test("남은 돈의 변화: 손해인데 좋아진 것처럼 % 로 말하지 않는다", async () => {
  const { profitDelta: d } = await import("../src/adsPages.js"), t = (a, b) => d(a, b).replace(/<[^>]+>/g, "");
  assert.equal(t(120, 100), "▲ 20%"); assert.equal(t(80, 100), "▼ 20%"); assert.equal(t(100, 0), "");
  assert.equal(t(-97, -100), "지난달과 비슷한 손해"); assert.equal(t(-50, -100), "지난달보다 손해 줄어듦"); assert.equal(t(-150, -100), "지난달보다 손해 늘어남");
  assert.equal(t(50, -100), "지난달은 손해"); assert.equal(t(-50, 100), "지난달은 이익");
});

test("광고를 쉰 달(0원)의 결산은 보낼 목록 · 고객 화면에 없고, 뺀 고객 이름만 적는다", async () => {
  await D.run(db, "INSERT INTO ads_clients (customer_id, name, added_at, token) VALUES ('333', '쉰<i>가게', '2026-12-01', 'tokC')");
  await D.run(db, "INSERT INTO ads_monthly (customer_id, month, json) VALUES ('333','2026-12',?), ('333','2026-11',?)", JSON.stringify({ totals: { cost: 0 } }), JSON.stringify({ totals: { cost: 5000 } }));
  assert.deepEqual(await A.listMonths(db, "333"), ["2026-11"]);
  assert.deepEqual((await A.monthsByClient(db))["333"], ["2026-11"]);
  const m = await rowsNow();
  assert.ok(!m.rows.some((r) => r.key === "n333")); assert.deepEqual(m.rested, ["쉰<i>가게"]);
  const h = monthBox(m, O, "c", now);
  assert.match(h, /12월에 광고비가 없어 뺀 고객 1곳: 쉰&lt;i&gt;가게/);
});

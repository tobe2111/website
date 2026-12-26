// 연락할 네이버 고객: 고객 한 명에게 할 말을 카톡 한 통으로 (src/contactPlan.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import { ensureSchema } from "../src/schema.js";
import { callName } from "../src/util.js";
import { asksOf, contactText, contactList, contactPanel } from "../src/contactPlan.js";
import { superChannels } from "../src/channelsPage.js";
import { startGuide, balanceAsk, reviewAsk, stoppedAsk } from "../src/adsPages.js";

const KAKAO = /https:\/\/pf\.kakao\.com\/_AITdn\/chat/, L = "https://app.ur-team.com/ads/r/tok";
const own = JSON.stringify({ status: "missing", pages: [{ url: "https://shop.example.com", status: 200 }] });
const place = JSON.stringify({ status: "platform", pages: [{ url: "https://map.naver.com/p/entry/place/1", status: 200 }] });
const base = { customer_id: "1", name: "가게", last_at: "2026-12-24", last_mode: "efficiency", last_cost: 1000, last_sales: 0 };
const keys = (a) => a.map((x) => x.k);

test("고객마다 지금 할 말만 고른다", () => {
  assert.deepEqual(keys(asksOf({ ...base, last_tracking: own })), ["추적 코드"]);
  // 매출이 안 잡히는 고객에게는 마진율을 먼저 묻지 않는다
  assert.deepEqual(keys(asksOf({ ...base, last_mode: "profit", last_sales: 5000 })), ["마진율"]);
  assert.deepEqual(asksOf({ ...base, last_mode: "profit", last_sales: 5000, margin_confirmed: 1 }), []);
  assert.deepEqual(asksOf({ ...base, last_mode: "profit", last_sales: 5000, margin_unknown: 1 }), []);
  // 광고비가 없는 곳에는 부탁하지 않는다. 멈춘 곳은 광고비가 0이어도 연락한다
  assert.deepEqual(asksOf({ ...base, last_cost: 0, last_tracking: own }), []);
  assert.deepEqual(keys(asksOf({ ...base, last_cost: 0 }, { win: { stopped: 12 } })), ["광고 12일째 멈춤"]);
});
test("멈춤과 충전은 겹쳐 말하지 않는다", () => {
  const bal = { type: "balance", bizmoney: 611, daysLeft: 0 };
  const a = asksOf(base, { win: { stopped: 5 }, urgent: { balance: bal, stopped: { cause: "balance" } } });
  assert.deepEqual(keys(a), ["광고 5일째 멈춤"]); assert.match(a[0].text, /충전하시면/);
  assert.deepEqual(keys(asksOf(base, { urgent: { balance: { ...bal, stoppedDays: 2 } } })), ["광고 2일째 멈춤"]);
  assert.match(asksOf(base, { urgent: { balance: { ...bal, bizmoney: 84507, daysLeft: 0.4 } } })[0].text, /84,507원 남아 오늘 안에/);
  assert.match(asksOf(base, { urgent: { balance: { ...bal, daysLeft: 2.2 } } })[0].text, /2~3일 안에/);
});
test("전화 건수: 안 물은 달만, 지난달이 남았으면 지난달부터", () => {
  const c = { ...base, last_tracking: place }, cur = { month: "2027-01", through: "2027-01-05", done: false, saved: null }, prev = { month: "2026-12", through: "2026-12-31", done: true, saved: null };
  assert.match(asksOf(c, { months: { open: [cur, prev] } })[0].text, /^12월 한 달 전화/);
  assert.match(asksOf(c, { months: { open: [cur] } })[0].text, /^1월 1일부터 5일까지 전화/);
  assert.deepEqual(asksOf(c, { months: { open: [cur, { ...prev, saved: { n: 3 } }] } }), []);
  assert.deepEqual(asksOf(c, { months: { open: [] } }), []);
});
test("문구: 여럿이면 번호, 하나면 바로, 셋까지만. 카카오 링크는 언제나", () => {
  const one = contactText({ name: "가게" }, [{ k: "a", text: "하나" }], L), many = contactText({ name: "가게" }, ["ㄱ", "ㄴ", "ㄷ", "ㄹ"].map((t) => ({ k: t, text: t })), L);
  assert.match(one, /가게 사장님, 하나\n/); assert.doesNotMatch(one, /1\)/);
  assert.match(many, /3가지만/); assert.match(many, /3\) ㄷ/); assert.doesNotMatch(many, /ㄹ/);
  assert.doesNotMatch(contactText({}, [{ k: "a", text: "하나" }]), /리포트 보기|undefined/);
  const all = [one, many, startGuide(base, L), startGuide({ name: "새 가게" }, L), balanceAsk(base, { bizmoney: 1, daysLeft: 1, avgCost: 1 }, L), balanceAsk(base, { bizmoney: 1, stoppedDays: 2, avgCost: 1 }, L), reviewAsk(base, L), stoppedAsk(base, 4, L)];
  for (const t of all) { assert.match(t, KAKAO); assert.ok(!t.includes("\u2014")); }
});
test("모든 매체 한눈에: 급한 곳이 위, 이름은 안전하게, 복사하면 때를 적는다", async () => {
  const e = makeEnv(); await ensureSchema(e.DB);
  const add = async (id, name, cost, tr, alerts = []) => {
    await D.run(e.DB, "INSERT INTO ads_clients (customer_id,name,added_at,token,last_at,last_mode,last_cost,last_tracking) VALUES (?,?,'2026-12-01',?,?,'efficiency',?,?)", id, name, "tok" + id, new Date().toISOString(), cost, tr);
    await D.run(e.DB, "INSERT INTO ads_reports (customer_id,json,updated_at) VALUES (?,?,?)", id, JSON.stringify({ generatedAt: new Date().toISOString(), mode: "efficiency", totals: { cost, sales: 0 }, alerts }), new Date().toISOString());
  };
  await add("1", "큰 가게<i>", 900000, own);
  await add("2", "급한 가게", 1000, own, [{ type: "balance", daysLeft: 0.3, bizmoney: 500, avgCost: 2000 }]);
  const rows = await contactList(e.DB, await D.all(e.DB, "SELECT * FROM ads_clients"));
  assert.deepEqual(rows.map((r) => r.c.customer_id), ["2", "1"]);
  assert.deepEqual(keys(rows[0].asks), ["충전금 오늘 바닥", "추적 코드"]);
  const page = await (await superChannels({ db: e.DB, env: e, url: new URL("https://app.ur-team.com/super/channels"), user: { name: "운영", role: "SUPERADMIN" }, csrf: "tk", query: new URLSearchParams() })).text();
  assert.match(page, /연락할 고객 <span[^>]*>2곳/);
  assert.match(page, /data-asked="2" data-csrf="tk" data-copy="\[유어팀 광고 리포트\] 급한 가게 사장님, 2가지만/);
  assert.match(page, /https:\/\/app\.ur-team\.com\/ads\/r\/tok2/);
  assert.match(page, /ads-console\.js/);
  assert.ok(!page.includes("큰 가게<i>"));
  assert.equal(contactPanel([], "", ""), "");
});

test("구글 · 메타 고객도: 멈춤 · 성과 확인, 문의가 잡히면 묻지 않는다", async () => {
  const G = await import("../src/googleAds.js"), { channelRows } = await import("../src/channelsPage.js"), { mediaAsks } = await import("../src/contactPlan.js");
  const e = makeEnv(); await ensureSchema(e.DB);
  const rep = (x = {}) => ({ generatedAt: new Date().toISOString(), mode: "efficiency", totals: { cost: 1585738, sales: 0 }, proposals: [], alerts: [], ...x });
  await G.saveAccount(e.DB, "3334445555", G.normalizeAccount((k) => ({ name: "멈춘집" })[k]));
  await G.saveReport(e.DB, "3334445555", rep({ alerts: [{ type: "stopped", days: 10, why: "예산 종료" }] }));
  await G.saveAccount(e.DB, "4445556666", G.normalizeAccount((k) => ({ name: "문의집" })[k]));
  await G.saveReport(e.DB, "4445556666", rep({ conversionSetup: { purchase: 0, actions: [{ on: true, kind: "문의", recent: 7 }] } }));
  const chan = await channelRows(e.DB), rows = await contactList(e.DB, [], Date.now(), chan);
  assert.deepEqual(rows.map((r) => [r.c.name, keys(r.asks)]), [["멈춘집", ["구글 광고 10일째 멈춤", "구글 성과 확인"]]]);
  const h = contactPanel(rows, "https://app.ur-team.com", "c");
  assert.match(h, /멈춘집 담당자님, 2가지만/); assert.match(h, /까닭은 &#39;예산 종료&#39;|까닭은 '예산 종료'/); assert.match(h, /#g-3334445555/);
  assert.doesNotMatch(h, /data-asked|리포트 보기/);
  assert.deepEqual(mediaAsks("google", { ai: true, cost: 3000, tracked: false }), []);      // 광고비가 적으면 없는 것이 이상하지 않다
  assert.deepEqual(mediaAsks("google", { cost: 900000, tracked: false }), []);
});
test("답장 숫자를 그 자리에서: 마진율은 묶인 매체에도, 따로 확인한 값은 그대로", async () => {
  const { superContactAnswer } = await import("../src/contactPlan.js"), G = await import("../src/googleAds.js"), M = await import("../src/metaAds.js");
  const e = makeEnv(); await ensureSchema(e.DB);
  await D.run(e.DB, "INSERT INTO ads_clients (customer_id,name,added_at,token,google_customer_id,meta_account_id,margin_unknown) VALUES ('1','가게','2026-12-01','t','333-444-5555','act_7778889990',1)");
  await G.saveAccount(e.DB, "3334445555", G.normalizeAccount((k) => ({ name: "g" })[k]));
  await M.saveAccount(e.DB, M.normalizeAccount((k) => ({ account_id: "7778889990", name: "m", margin: "50" })[k]).value);
  const url = new URL("https://app.ur-team.com/super/channels/answer");
  const post = async (o, h = {}) => decodeURIComponent((await superContactAnswer({ db: e.DB, env: e, url, user: { id: 1, name: "운영" }, form: new URLSearchParams(o), request: new Request(url, { headers: h }) })).headers.get("location"));
  assert.match(await post({ kind: "naver", client: "1", margin: "35" }, { "sec-fetch-site": "cross-site" }), /다른 사이트/);
  for (const bad of ["", "0", "95", "많이", "3500"]) assert.match(await post({ kind: "naver", client: "1", margin: bad }), /1~90/);
  assert.match(await post({ kind: "naver", client: "9", margin: "35" }), /찾지 못/);
  assert.match(await post({ kind: "x", client: "1", margin: "35" }), /찾지 못/);
  const ok = await post({ kind: "naver", client: "1", margin: "35.5%" });
  assert.match(ok, /35\.5%로 저장했습니다 \(네이버 · 구글\)/); assert.match(ok, /#contact$/);
  const c = await D.first(e.DB, "SELECT * FROM ads_clients"), g = await D.first(e.DB, "SELECT * FROM gads_accounts"), m = await D.first(e.DB, "SELECT * FROM meta_accounts");
  assert.deepEqual([c.margin, c.margin_confirmed, c.margin_unknown], [35.5, 1, 0]); assert.deepEqual([g.margin, g.margin_confirmed], [35.5, 1]); assert.equal(m.margin, 50);
  assert.match(await post({ kind: "meta", account: "7778889990", margin: "20" }), /\(메타\)/);
  assert.equal((await D.first(e.DB, "SELECT margin FROM meta_accounts")).margin, 20);
  assert.equal((await D.first(e.DB, "SELECT margin FROM ads_clients")).margin, 35.5);
  // 전화 건수
  const k = new Date(Date.now() + 9 * 3600000), a = Date.UTC(k.getUTCFullYear(), k.getUTCMonth() - 1, 1), b = Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), 1), ym = new Date(a).toISOString().slice(0, 7);
  for (let d = a; d < b; d += 86400000) await D.run(e.DB, "INSERT INTO ads_history (customer_id, date, cost) VALUES ('1', ?, 1000)", new Date(d).toISOString().slice(0, 10));
  assert.match(await post({ kind: "naver", client: "1", month: ym, calls: "" }), /숫자로/);
  assert.match(await post({ kind: "naver", client: "1", month: ym, calls: "12건" }), /전화 · 예약 12건/);
  assert.equal((await D.first(e.DB, "SELECT n FROM ads_calls")).n, 12);
});

test("부르는 말: 로그인 아이디나 '계정 B'로 부르지 않는다", () => {
  assert.equal(callName("가나사인2"), "가나사인2 사장님");
  for (const n of ["abc0512", "xy123012", "gnshop", "", null, undefined, "계정 B"]) assert.equal(callName(n), "사장님");
  assert.equal(callName("가나학원 계정 B", "담당자님"), "가나학원 담당자님");
  assert.equal(callName("ABC Studio"), "ABC Studio 사장님");
  assert.match(stoppedAsk({ name: "abc0512" }, 4, L), /^\[유어팀 광고 리포트\] 사장님, /);
});
test("구글 태그가 조용하면 태그부터 묻고, 마진율을 모른다고 한 고객은 다시 묻지 않는다", async () => {
  const G = await import("../src/googleAds.js"), { channelRows, todoItems } = await import("../src/channelsPage.js"), { fetchSite } = await import("../src/trackCheck.js");
  const e = makeEnv(); await ensureSchema(e.DB); const at = new Date().toISOString();
  await G.saveAccount(e.DB, "3334445555", G.normalizeAccount((k) => ({ name: "g" })[k]));
  await G.saveReport(e.DB, "3334445555", { generatedAt: at, mode: "efficiency", totals: { cost: 1487053, sales: 0, clk: 20063 }, proposals: [], alerts: [], insights: [{ type: "tag_silent" }] });
  await D.run(e.DB, "INSERT INTO ads_clients (customer_id,name,added_at,token,last_at,last_mode,last_cost,last_sales,margin_unknown) VALUES ('1','모름집','2026-12-01','t',?,'efficiency',5000,9000,1)", at);
  await D.run(e.DB, "INSERT INTO ads_reports (customer_id,json) VALUES ('1',?)", JSON.stringify({ generatedAt: at, mode: "efficiency", totals: { cost: 5000, sales: 9000 } }));
  const chan = await channelRows(e.DB), rows = await contactList(e.DB, await D.all(e.DB, "SELECT * FROM ads_clients"), Date.now(), chan);
  assert.deepEqual(rows.map((r) => keys(r.asks)), [["구글 태그 확인"]]); assert.match(rows[0].asks[0].text, /20,063번/);
  assert.doesNotMatch(todoItems(chan).join(" "), /마진율을 물어볼/);
  const r = await fetchSite("https://shop.example.com", { fetchImpl: async () => new Response("", { status: 526 }) });
  assert.match(r.error, /보안 인증서/);
});

test("충전 안내: 0원이면 이미 멈췄다고 말하고, 7일치가 얼마인지 알려 준다", async () => {
  const { chargeWords } = await import("../src/util.js");
  const zero = chargeWords({ daysLeft: 0, avgCost: 21000 }), some = chargeWords({ daysLeft: 0.4, avgCost: 312345 }), later = chargeWords({ daysLeft: 2.6, avgCost: 500 });
  assert.equal(zero.k, "충전금 바닥"); assert.match(zero.when, /이미 멈췄거나/); assert.match(zero.much, /약 21,000원씩.*약 15만 원/);
  assert.equal(some.k, "충전금 오늘 바닥"); assert.match(some.much, /약 31만 원씩.*약 219만 원/);
  assert.match(later.when, /2~3일 안에/); assert.equal(later.much, "");
  const t = balanceAsk({ name: "가게" }, { bizmoney: 0, daysLeft: 0, avgCost: 21000 }, "L");
  assert.match(t, /0원 남았습니다.*그래서 광고가 이미 멈췄거나.*7일치는 약 15만 원/s); assert.doesNotMatch(t, /멈출 수/);
});

test("심사 반려 안내: 무엇이 막혔는지 이름을 적고, 모양이 바뀌면 이름 없이 말한다", async () => {
  const { reviewWhat } = await import("../src/util.js");
  const item = { action: "쇼핑 상품 5개 (예: 나무 의자, 접이식 책상 , 원목 선반 No.7 거실용 ) · 키워드 1개 (예: 책장). 등록은 돼 있지만 광고가 나가지 않습니다." };
  const what = "쇼핑 상품 5개 (예: 나무 의자, 접이식 책상, 원목 선반 No.7 거실용) · 키워드 1개 (예: 책장)";
  assert.equal(reviewWhat(item), what);
  const [ask] = asksOf({}, { urgent: { review: item } });
  assert.ok(ask.text.includes(`있습니다: ${what}. 네이버`)); assert.ok(reviewAsk({ name: "가게" }, "L", item).includes(`있습니다.\n${what}\n\n`));
  for (const x of [null, {}, { action: "다른 모양" }]) assert.equal(reviewWhat(x), "");
  assert.match(asksOf({}, { urgent: { review: { action: "다른 모양" } } })[0].text, /광고가 있습니다\. 네이버/); assert.doesNotMatch(reviewAsk({}, "L"), /undefined|null/);
});

test("나가지 않는 광고: 리포트에 전체 목록이 있을 때만 거기를 보라고 한다", async () => {
  const A = await import("../src/ads.js"), e = makeEnv(); await ensureSchema(e.DB);
  const setupPlan = { items: [{ area: "광고 심사", status: "todo", title: "막힘", action: "키워드 9개 (예: 책장). 등록은 돼 있지만" }] };
  for (const [id, offAds] of [["1", { review: { total: 9, items: [{ kind: "keyword", name: "책장" }] } }], ["2", undefined]])
    await D.run(e.DB, "INSERT INTO ads_reports (customer_id,json,updated_at) VALUES (?,?,?)", id, JSON.stringify({ setupPlan, offAds }), new Date().toISOString());
  const u = await A.urgentOf(e.DB), say = (id) => asksOf({}, { urgent: u.get(id) })[0].text;
  assert.match(say("1"), /책장\)\. 전체 목록은 아래 리포트의 '나가지 않는 광고'에 있습니다\. 네이버/);
  assert.doesNotMatch(say("2"), /전체 목록/);
});

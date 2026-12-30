// 연락할 네이버 고객: 고객 한 명에게 할 말을 카톡 한 통으로 (src/contactPlan.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import { ensureSchema } from "../src/schema.js";
import { callName } from "../src/util.js";
import { sentState, sameAsk, markSent, sentMap, sentLine } from "../src/contactSent.js";
import { asksOf, contactText, contactList, contactPanel, introAsk, superAsked } from "../src/contactPlan.js";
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
  assert.deepEqual(asksOf(c, { months: { open: [{ ...cur, idle: 13 }] } }), [], "일주일 넘게 멈춘 달은 묻지 않음");
  assert.equal(asksOf(c, { months: { open: [{ ...cur, idle: 4 }] } }).length, 1);
  assert.match(asksOf(base, { urgent: { balance: { bizmoney: 0, daysLeft: 0, avgCost: 21000 } } })[0].text, /거의 남지 않아 광고가 이미 멈췄거나/);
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
  assert.match(page, /data-asked="n2" data-asked-kinds="[^"]*" data-csrf="tk" data-copy="\[유어팀 광고 리포트\] 급한 가게 사장님, 2가지만/);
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
  assert.doesNotMatch(h, /리포트 보기/);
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
  await D.run(e.DB, "INSERT INTO ads_clients (customer_id,name,added_at,token,last_at,last_mode,last_cost,last_sales,margin_unknown,view_count) VALUES ('1','모름집','2026-12-01','t',?,'efficiency',5000,9000,1,2)", at);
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

test("멈춘 고객: 멈추기 전에 하루 몇 번 눌렸는지와 7일치 충전액을 말한다", async () => {
  const { haltWords } = await import("../src/util.js"), A = await import("../src/ads.js");
  const line = "멈추기 전에는 광고가 나가는 날 하루에 약 50번 눌렸고, 약 10,000원을 썼습니다. 7일치 충전액은 약 70,000원입니다.";
  assert.equal(haltWords({ dayCost: 10000, cpc: 200, charge: true }), line);
  assert.doesNotMatch(haltWords({ dayCost: 10000, cpc: 0, charge: false }), /눌렸|충전액/); assert.equal(haltWords({ dayCost: 500, cpc: 10 }), ""); assert.equal(haltWords(null), "");
  // 꺼 둔 광고에는 충전 이야기를 하지 않고, 잔액이 하루치도 안 되면 까닭을 몰라도 한다
  const win = { stopped: 5, recent: 30000, days: 3 };
  assert.equal(A.haltFacts(win, { cause: "off", bizmoney: 90000 }, 1).charge, false); assert.equal(A.haltFacts(win, { cause: "unknown", bizmoney: 2000 }, 1).charge, true);
  assert.equal(A.haltFacts(win, null, 1).charge, false); assert.equal(A.haltFacts({ ...win, stopped: 0 }, null), null);
  // 실제 흐름: 쌓인 광고비 기록 → 카톡 문구
  const e = makeEnv(); await ensureSchema(e.DB);
  const day = (n) => new Date(Date.now() + 9 * 3600000 - n * 86400000).toISOString().slice(0, 10);
  for (const id of ["1", "2"]) for (let n = 1; n <= 9; n++) await D.run(e.DB, "INSERT INTO ads_history (customer_id,date,cost) VALUES (?,?,?)", id, day(n), n > 6 ? 10000 : 0);
  const one = await A.costWindows(e.DB, undefined, "1"); assert.deepEqual([...one.keys()], ["1"]);
  await D.run(e.DB, "INSERT INTO ads_reports (customer_id,json,updated_at) VALUES ('1',?,?)", JSON.stringify({ totals: { cost: 30000, clk: 150 }, alerts: [{ type: "stopped", cause: "balance", bizmoney: 100 }] }), new Date().toISOString());
  await D.run(e.DB, "INSERT INTO ads_clients (customer_id,name,added_at,token) VALUES ('1','가게','2026-12-01','tokhaltAAAAAAAAAAAAAAAAA')");
  await D.createUser(e.DB, { email: "s@e.kr", passwordHash: "x", salt: "x", name: "s", role: "SUPERADMIN", associationId: null });      // 운영자가 없으면 첫 설정 화면으로 보냄
  const { default: worker } = await import("../src/index.js");      // 고객이 여는 리포트 화면에도 같은 말이 실린다
  const page = await (await worker.fetch(new Request("https://app.ur-team.com/ads/r/tokhaltAAAAAAAAAAAAAAAAA"), e, { waitUntil() {}, passThroughOnException() {} })).text();
  assert.ok(page.includes(`"haltLine":"${line}"`));
  const [ask] = asksOf({}, { win: one.get("1"), urgent: (await A.urgentOf(e.DB)).get("1") });
  assert.ok(ask.text.includes(line), ask.text); assert.ok(stoppedAsk({}, 6, "L", null, line).includes(`\n\n${line}\n\n일부러`));
});

test("검색어 확인: 등록 안 한 말에 광고비가 몰렸을 때만, 상호가 든 말은 빼고 묻는다", async () => {
  const A = await import("../src/ads.js"), T = (term, cost) => ({ term, cost });
  const h = A.heavyTerms("가나 법무사", [T("다라정보", 40000), T("자잘한말", 500)], 60000);
  assert.deepEqual(h.terms, ["다라정보"]); assert.equal(Math.round(h.share * 100), 67);
  assert.equal(A.heavyTerms("강남가나", [T("가나", 30000), T("강남가나 예약", 20000)], 60000), null);      // 상호
  assert.equal(A.heavyTerms("강남가나다라", [T("가나다라강남", 30000)], 60000), null);      // 앞뒤가 바뀐 상호
  assert.equal(A.heavyTerms("가게", [T("다라", 10000)], 60000), null); assert.equal(A.heavyTerms("가게", [T("다라", 4000)], 5000), null); assert.equal(A.heavyTerms("가게", null, 0), null);
  const e = makeEnv(); await ensureSchema(e.DB);
  await D.run(e.DB, "INSERT INTO ads_reports (customer_id,json,updated_at) VALUES ('1',?,?)", JSON.stringify({ expansion: { terms: [T("다라정보", 40000)] }, weekly: { this: { cost: 60000 } } }), new Date().toISOString());
  const urgent = (await A.urgentOf(e.DB)).get("1");
  assert.match(asksOf({ name: "가게" }, { urgent }).find((a) => a.k === "검색어 확인").text, /약 67%\(40,000원\)가 '다라정보'를 검색한/);
  assert.ok(!asksOf({ name: "가게" }, { urgent, win: { stopped: 5 } }).some((a) => a.k === "검색어 확인"));
});

test("리포트를 안 연 고객: 무슨 링크인지 소개, 다른 할 말이 없으면 첫 안내", () => {
  const now = Date.parse("2026-12-27T00:00:00Z"), c = { ...base, last_cost: 62000, view_count: 0 };
  const a = introAsk(c, 290, now), t = contactText(c, [a], L);
  assert.match(t, /광고비 62,000원으로 광고가 290번 눌렸습니다/); assert.match(t, /궁금한 점은 이 메시지에/); assert.match(t, /로그인 없이 누르면 바로 열리고[^\n]*: https:/); assert.match(t, KAKAO); assert.ok(!t.includes("\u2014"));
  assert.match(introAsk(c, 0, now).text, /62,000원을 쓰셨습니다/);
  assert.equal(introAsk({ ...c, view_count: 1 }, 290, now), null);
  assert.equal(introAsk({ ...c, last_cost: 0 }, 0, now), null);
  assert.equal(introAsk({ ...c, asked_at: "2026-12-26T00:00:00Z" }, 290, now), null, "방금 보냈으면 다시 권하지 않음");
  assert.ok(introAsk({ ...c, asked_at: "2026-12-20T00:00:00Z" }, 290, now));
  assert.match(contactText({ ...c, view_count: 2 }, [a], L), /\n리포트 보기: /);
});
test("조회수: 카톡 미리보기 · 로봇은 빼고, 카톡 안에서 사람이 연 것은 셈", async () => {
  const { machineOpen } = await import("../src/traffic.js");
  const m = (ua, h = {}, method = "GET") => machineOpen(new Request("https://a.kr/", { method, headers: { ...(ua ? { "user-agent": ua } : {}), ...h } }));
  assert.ok(m("facebookexternalhit/1.1; kakaotalk-scrap/1.0; +https://devtalk.kakao.com/")); assert.ok(m("Slackbot-LinkExpanding 1.0")); assert.ok(!m("")); assert.ok(m("Python-urllib/3.11"));
  assert.ok(m("Mozilla/5.0 Chrome/140", { "sec-purpose": "prefetch" })); assert.ok(m("Mozilla/5.0 Chrome/140", {}, "HEAD"));
  assert.ok(!m("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 KAKAOTALK 25.1.0"));
  assert.ok(!m("Mozilla/5.0 (Linux; Android 15; SM-S928N) AppleWebKit/537.36 Chrome/140 Mobile Safari/537.36;KAKAOTALK 2411"));
});
test("보낸 고객은 답을 기다리는 동안 접어 두고, 그대로면 다시 올린다", async () => {
  const D1 = 86400000, now = Date.now(), at = (d) => new Date(now - d * D1).toISOString();
  const stop = { k: "광고 6일째 멈춤", hot: true, text: "t" }, soft = { k: "마진율", text: "t" }, rec = (d, ...k) => Object.fromEntries(k.map((x) => [sameAsk(x), at(d)]));
  assert.equal(sameAsk("구글 광고 5일째 멈춤"), "구글 광고 멈춤");
  assert.equal(sentState(rec(1, "광고 5일째 멈춤"), [stop], now).waiting, true);
  assert.equal(sentState(rec(2.1, "광고 5일째 멈춤"), [stop], now).again, true);
  assert.equal(sentState(rec(2.1, "마진율"), [soft], now).waiting, true); assert.equal(sentState(rec(3.1, "마진율"), [soft], now).waiting, false);
  assert.equal(sentState(rec(1, "마진율"), [stop, soft], now).waiting, false, "새로 급한 일이 생기면 바로");
  assert.equal(sentState(rec(1, "마진율"), [soft, { k: "추적 코드", text: "t" }], now).waiting, true, "덜 급한 말은 답을 받은 뒤에");
  assert.equal(sentState(rec(1, "전화 건수"), [soft], now), null); assert.equal(sentState(null, [soft], now), null);
  const e = makeEnv(); await ensureSchema(e.DB);
  await D.run(e.DB, "INSERT INTO gads_accounts (customer_id,name,managed) VALUES ('1112223333','가상 학원',1)");
  await markSent(e.DB, "m1", ["옛것"], now - 70 * D1);
  const call = (key, origin = "https://x.test") => superAsked({ db: e.DB, env: e, user: { id: "u" }, url: new URL("https://x.test/"), request: new Request("https://x.test/", { headers: { origin, host: "x.test" } }), form: new Map([["key", key], ["kinds", JSON.stringify(["구글 광고 5일째 멈춤"])]]) });
  assert.equal((await call("g999")).status, 404); assert.equal((await call("g1112223333")).status, 200);
  const m = await sentMap(e.DB); assert.deepEqual(Object.keys(m.g1112223333), ["구글 광고 멈춤"]); assert.equal(m.m1, undefined, "두 달 지난 기록은 지움");
  const row = (sent, name) => ({ c: { kind: "google", id: "1112223333", name, link: "/super/gads#g-1" }, asks: [stop], cost: 1000, sent });
  const h = contactPanel([row({ days: 1, waiting: true }, "기다림"), row(null, "새 연락")], "", "c"), [a, b] = h.split('id="contact-wait"');
  assert.match(a, /연락할 고객 <span class="badge badge-muted">1곳/); assert.match(a, /새 연락/); assert.doesNotMatch(a, /기다림/);
  assert.match(b, /답을 기다리는 고객 1곳/); assert.match(b, /1일 전 문구 복사/); assert.match(b, /data-asked="g1112223333"/);
  assert.match(contactPanel([row({ days: 1, waiting: true }, "기다림")], "", "c"), /새로 연락할 고객은 없습니다/);
});
test("어느 화면에서 복사하든 같은 기록: 묶인 매체에도 적고, 할 말마다 따로 센다", async () => {
  const e = makeEnv(), D1 = 86400000, now = Date.now(); await ensureSchema(e.DB);
  await D.setSetting(e.DB, "ads_asked", JSON.stringify({ n7: { at: new Date(now - D1).toISOString(), k: ["마진율"] } }));
  assert.equal(sentState((await sentMap(e.DB)).n7, [{ k: "마진율" }], now).waiting, true, "처음 모양의 기록도 읽음");
  await markSent(e.DB, "n7", ["광고 3일째 멈춤"], now);
  const r = (await sentMap(e.DB)).n7; assert.deepEqual(Object.keys(r).sort(), ["광고 멈춤", "마진율"]);
  assert.equal(sentState(r, [{ k: "광고 4일째 멈춤", hot: true }, { k: "마진율" }], now + 2.5 * D1).waiting, false, "급한 말이 2일 지나면 다시");
  assert.match(sentLine(r, "n7", "광고 멈춤"), /오늘 문구 복사/); assert.doesNotMatch(sentLine(null, "n7", "광고 멈춤"), /문구 복사/);
  await D.run(e.DB, "INSERT INTO ads_clients (customer_id,name,added_at,token,google_customer_id) VALUES ('8','가상 꽃집','2026-12-01','t','111-222-3333')");
  const res = await superAsked({ db: e.DB, env: e, user: { id: "u" }, url: new URL("https://x.test/"), request: new Request("https://x.test/", { headers: { origin: "https://x.test", host: "x.test" } }), form: new Map([["key", "n8"], ["kinds", '["구글 광고 5일째 멈춤"]']]) });
  assert.equal(res.status, 200); const m = await sentMap(e.DB); assert.ok(m.n8["구글 광고 멈춤"] && m.g1112223333["구글 광고 멈춤"]);
  const { alertsBlock } = await import("../src/gadsPages.js");
  const h = alertsBlock({ generatedAt: new Date(now).toISOString(), alerts: [{ type: "stopped", level: "높음", days: 5, title: "멈춤", detail: "확인" }] }, "google", "가게", { key: "g1112223333", csrf: "tk", rec: m.g1112223333 });
  assert.match(h, /data-asked="g1112223333"[^>]*data-csrf="tk"/); assert.match(h, /답을 기다리는 중/);
});
test("오늘 할 일 · 첫 화면 숫자: 이미 물어본 고객은 빼고 한 줄로, 기한이 지나면 다시", async () => {
  const { todoItems, todoCounts, homeSummary } = await import("../src/channelsPage.js"), { rowWaits } = await import("../src/contactSent.js");
  const now = Date.now(), at = (d) => new Date(now - d * 86400000).toISOString(), cell = (x) => ({ link: "/l", cost: 1000, daily: [], ai: true, tracked: true, profit: null, ...x });
  const row = (rec, x) => { const r = { name: "가상 꽃집", cost: 1000, profit: null, naver: null, google: null, meta: null, ...x }; r.waits = rowWaits(rec, r, now); return r; };
  const stop = { stopped: true, google: cell({ alert: { type: "stopped", days: 6 } }) };
  const a = [row({ "구글 광고 멈춤": at(1) }, stop)];
  assert.deepEqual(todoCounts(a), [0, 0, 0, 0]); assert.doesNotMatch(todoItems(a).join(), /광고가 멈춘 광고주/); assert.match(todoItems(a).join(), /답을 기다리는 광고주 1곳/);
  assert.match(homeSummary(a).list[0].why, /답을 기다려요/);
  const b = [row({ "구글 광고 멈춤": at(3) }, stop)]; assert.equal(todoCounts(b)[0], 1); assert.match(todoItems(b).join(), /광고가 멈춘 광고주 1곳/); assert.doesNotMatch(todoItems(b).join(), /답을 기다리는/);
  // 두 매체 중 하나만 물었으면 아직 할 일. 충전은 더 급해지면 다시
  assert.equal(row({ "구글 광고 멈춤": at(1) }, { ...stop, meta: cell({ alert: { type: "stopped", days: 2 } }) }).waits.alert, false);
  const low = (days) => ({ low: true, naver: cell({ track: "ok", alert: { type: "balance", days } }) });
  assert.equal(row({ [sameAsk("충전금 2일 뒤 바닥")]: at(1) }, low(1.4)).waits.alert, true); assert.equal(row({ [sameAsk("충전금 2일 뒤 바닥")]: at(1) }, low(0.4)).waits.alert, false);
  const m = [row({ "마진율": at(1) }, { naver: cell({ track: "ok", why: "마진 확인 전" }) })]; assert.doesNotMatch(todoItems(m).join(), /마진율을 물어볼/); assert.match(todoItems(m).join(), /답을 기다리는/);
  const t = [row({ "추적 코드": at(1) }, { naver: cell({ track: "install", tracked: false }) })]; assert.doesNotMatch(todoItems(t).join(), /고칠 수 있는/);
});

// 광고 '적용' 안전장치, 독립 검토에서 확인된 세 가지가 다시 생기지 않게
// 실행: node --experimental-sqlite --test cloudflare/test/ads-guard.test.js
import { test, before, mock } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import { ensureSchema } from "../src/schema.js";
import * as D from "../src/db.js";
import * as A from "../src/ads.js";

let env, envKeys;
function naverMock(store) {
  const calls = [];
  const fn = async (u, init) => {
    const path = new URL(String(u)).pathname, m = init.method;
    calls.push({ m, path, body: init.body ? JSON.parse(init.body) : undefined });
    const j = (status, data) => ({ ok: status < 300, status, json: async () => data });
    if (m === "GET" && path === "/ncc/ads" && store.groupAds) return j(200, store.groupAds);
    if (m === "GET") { const o = store[path.split("/").pop()]; return o ? j(200, { ...o }) : j(404, {}); }
    if (m === "PUT") { const b = calls.at(-1).body; for (const o of Array.isArray(b) ? b : [b]) store[o.nccKeywordId || o.nccAdId || o.nccAdgroupId || o.nccCampaignId] = o; return j(200, b); }
    if (m === "POST" && path.endsWith("/ads")) { const id = "nad-new" + calls.length; store[id] = { ...calls.at(-1).body, nccAdId: id }; return j(200, { ...store[id] }); }
    if (m === "POST") return j(200, [{ nccKeywordId: "nkw-new" + calls.length }]);
    return j(405, {});
  };
  return { calls, fn };
}
const report = () => ({ generatedAt: new Date().toISOString(), totals: {}, settings: { step: 0.2 },
  period: { since: "2026-11-16", until: "2026-11-29", days: 14 },
  items: [{ id: "nkw-a1", name: "A", campaign: "c", verdict: "감액", cost: 1, clk: 1, suggestedBid: 800 },
          { id: "nkw-c1", name: "대조", campaign: "c", verdict: "유지", experiment: "control", adgroupId: "grp-x", cost: 1, clk: 1 }],
  adTests: [{ adgroupId: "grp-x", loserAdId: "nad-l1", loser: "진 문구", campaign: "c" }],
  positiveKeywords: [{ term: "신규", adgroupId: "grp-y", campaign: "c", cost: 1, clk: 1 }] });

// 시나리오 테스트는 한 날짜 안에서 같은 일을 여러 번 부르며 '다른 날'을 흉내 내므로, 매번 '오늘 이미 했음' 기록을 지움.
// 하루 한 번 제한 자체는 아래 전용 테스트가 확인한다.
const runAP = async (...args) => {
  await env.DB.prepare("DELETE FROM ads_limits WHERE k LIKE 'autoday:%'").run();
  return A.autopilotRun(...args);
};
before(async () => {
  env = makeEnv();
  await ensureSchema(env.DB);
  envKeys = { ...env, NAVER_ADS_API_KEY: "k", NAVER_ADS_SECRET: "s" };
  await A.syncClients(env.DB, [{ id: "5001", name: "x" }]);
});

test("실제로 적용한 기록은 운영사도 지울 수 없다 (7일 간격 잠금·되돌리기 정보 보호)", async () => {
  const c = await A.getClient(env.DB, "5001");
  const store = { "nkw-a1": { nccKeywordId: "nkw-a1", bidAmt: 1000, useGroupBidAmt: false } };
  const o = { fetchImpl: naverMock(store).fn };
  assert.equal((await A.applyAction(envKeys, env.DB, c, { itemId: "nkw-a1", op: "bid_down", expected: "800" }, report(), o)).ok, true);
  const [a] = await A.listActions(env.DB, "5001");
  const del = await A.deleteAction(env.DB, "5001", a.id, { operator: true });
  assert.match(del.error, /되돌리기/);
  assert.equal(A.canClientDelete({ ...a, by_who: "client", done_at: new Date().toISOString() }), false);
  assert.match((await A.applyAction(envKeys, env.DB, c, { itemId: "nkw-a1", op: "bid_down", preview: true }, report(), o)).error, /7일/);
  await env.DB.prepare("DELETE FROM ads_actions").run();
});

test("적용 잠금은 분이 바뀌어도 2분 안이면 유효, 그보다 오래된(멈춘) 잠금은 풀린다", async () => {
  const c = await A.getClient(env.DB, "5001");
  const key = "applylock:5001:pos:grp-y|신규";
  await D.run(env.DB, "INSERT INTO ads_limits (k, day, n) VALUES (?,?,1)", key, new Date(Date.now() - 30 * 1000).toISOString());
  const m = naverMock({});
  const busy = await A.applyAction(envKeys, env.DB, c, { itemId: "pos:grp-y|신규", op: "add_keyword", expected: "신규" }, report(), { fetchImpl: m.fn });
  assert.match(busy.error, /지금 적용하고/);
  assert.equal(m.calls.filter((x) => x.m === "POST").length, 0);
  await D.run(env.DB, "UPDATE ads_limits SET day=? WHERE k=?", new Date(Date.now() - 5 * 60 * 1000).toISOString(), key);
  const ok = await A.applyAction(envKeys, env.DB, c, { itemId: "pos:grp-y|신규", op: "add_keyword", expected: "신규" }, report(), { fetchImpl: m.fn });
  assert.equal(ok.ok, true, JSON.stringify(ok));
  await env.DB.prepare("DELETE FROM ads_actions").run();
});

test("광고 페이지에서 읽은 상호도 업체명으로 지킨다 (등록된 이름과 다른 고객)", () => {
  const c = { name: "내일상사", naver_name: "내일상사" }, rep = { siteName: "가나래빗" };
  assert.equal(A.isBrandKeyword("가나래빗 제본", c), false);
  assert.equal(A.isBrandKeyword("가나래빗 제본", A.withSite(c, rep)), true);
  assert.equal(A.isBrandKeyword("가나래빗 제본", A.withSite({ ...c, brand_terms: "없음" }, rep)), false, "운영사가 적은 값이 먼저");
  assert.equal(A.withSite(c, {}), c);
});

test("업체명 키워드는 버튼으로 등록되고, 자동 운영의 새 키워드 후보에는 섞이지 않는다", async () => {
  const c = await A.getClient(env.DB, "5001");
  const rep = { ...report(), brandKeyword: { term: "가나래빗", adgroupId: "grp-y", bid: 120, clk: 0, cost: 0, source: "brand" } }, m = naverMock({ "grp-y": { nccAdgroupId: "grp-y", bidAmt: 500 } });
  const pv = await A.applyAction(envKeys, env.DB, c, { itemId: "pos:grp-y|가나래빗", op: "add_keyword", preview: true }, rep, { fetchImpl: m.fn });
  assert.match(pv.label, /'가나래빗'.*1위 예상 120원/);
  const ok = await A.applyAction(envKeys, env.DB, c, { itemId: "pos:grp-y|가나래빗", op: "add_keyword", expected: "가나래빗" }, rep, { fetchImpl: m.fn });
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.match((await A.applyAction(envKeys, env.DB, c, { itemId: "pos:grp-y|없는말", op: "add_keyword", preview: true }, rep, { fetchImpl: m.fn })).error, /없는 검색어/);
  await env.DB.prepare("DELETE FROM ads_actions").run();
});

test("바로 적용할 수 있는 것: 안전한 일만 모으고, 이미 했거나 저절로 되는 고객은 뺀다", async () => {
  await A.syncClients(env.DB, [{ id: "5901", name: "가나상사" }]);
  await env.DB.prepare("UPDATE ads_clients SET managed=1, autopilot=0 WHERE customer_id='5901'").run();
  const rep = { plan: [{ id: "down:nkw-1", title: "'가' 입찰가 500원 → 400원", why: "비쌈", saveDay: 100 }, { id: "ab:nad-2", title: "문구 끄기: '{keyword:나} 전문'", why: "덜 눌림" },
      { id: "neg:abc", title: "막을 검색어 후보" }, { id: "stop:nkw-3", title: "끄기" }],
    positiveKeywords: [{ term: "다", adgroupId: "grp-1", clk: 4 }, { term: "라", adgroupId: "grp-1", clk: 0, source: "ai" }] };
  await D.run(env.DB, "INSERT OR REPLACE INTO ads_reports (customer_id, json, updated_at) VALUES ('5901',?,?)", JSON.stringify(rep), new Date().toISOString());
  const run = async (now) => (await A.readyOf(env.DB, await A.listClients(env.DB), now)).find((x) => x.c.customer_id === "5901");
  const x = await run();
  assert.deepEqual(x.items.map((i) => [i.op, i.itemId]), [["bid_down", "nkw-1"], ["off", "nad-2"], ["add_keyword", "pos:grp-1|다"]]);
  assert.equal(x.save, 3000);
  assert.equal(x.items[1].title, "문구 끄기: '나 전문'");
  // 우리 이름 등록: 검색수를 알고 흔한 말이 아닐 때만 모아 줌
  for (const [monthly, n] of [[250, 1], [3010, 0], [undefined, 0]]) {
    await D.run(env.DB, "UPDATE ads_reports SET json=? WHERE customer_id='5901'", JSON.stringify({ ...rep, brandKeyword: { term: "가나래빗", adgroupId: "grp-9", monthly } }));
    assert.equal((await run()).items.filter((i) => i.itemId === "pos:grp-9|가나래빗").length, n, String(monthly));
  }
  await D.run(env.DB, "INSERT INTO ads_actions (customer_id, item_id, done_at, op, applied) VALUES ('5901','nkw-1',?,'bid_down',1)", new Date().toISOString());
  assert.equal((await run()).items.length, 2);
  assert.equal(await run(Date.now() + 3 * 86400000), undefined, "오래된 리포트로는 바꾸지 않음");
  await env.DB.prepare("UPDATE ads_clients SET regulated=1 WHERE customer_id='5901'").run();
  assert.deepEqual((await run()).items.map((i) => i.op), ["off"], "심의 업종은 새 키워드를 뺌");
  await env.DB.prepare("UPDATE ads_clients SET autopilot=1 WHERE customer_id='5901'").run();
  assert.equal(await run(), undefined);
  for (const t of ["ads_actions", "ads_reports", "ads_clients"]) await env.DB.prepare(`DELETE FROM ${t} WHERE customer_id='5901'`).run();
});

test("진 문구 끄기도 같은 광고그룹에 대조군이 있으면 하지 않는다", async () => {
  const c = await A.getClient(env.DB, "5001");
  const store = { "nad-l1": { nccAdId: "nad-l1", nccAdgroupId: "grp-x", userLock: false } };
  const out = await A.applyAction(envKeys, env.DB, c, { itemId: "nad-l1", op: "off", expected: "1" }, report(), { fetchImpl: naverMock(store).fn });
  assert.match(out.error, /대조군/);
  assert.equal(store["nad-l1"].userLock, false);
});

test("조치 뒤 이익이 줄면 '역효과, 되돌리기 권함', 효과를 잰 뒤에도 되돌릴 시간이 남는다", () => {
  const done = new Date(Date.now() - 40 * 86400000).toISOString();
  const row = () => ({ id: 1, platform: "naver", item_id: "nkw-a1", item_name: "A", campaign: "c", action: "입찰가 낮춤", op: "bid_down",
    done_at: done, by_who: "operator", applied: 1, undone_at: "", apply_json: JSON.stringify({ field: "bidAmt", beforeValue: 1000, afterValue: 800 }),
    before_json: JSON.stringify({ cost: 28000, profit: 112000, days: 28, perDay: { cost: 1000, profit: 4000 } }) });
  const rep = (profit) => ({ generatedAt: new Date().toISOString(), period: { since: new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10), until: new Date().toISOString().slice(0, 10), days: 10 },
    items: [{ id: "nkw-a1", name: "A", cost: 6000, clk: 10, sales: 0, profit: profit * 10 }] });
  const [bad] = A.actionsWithEffect([row()], rep(-500), null);
  assert.equal(bad.effect.measuring, false);
  assert.equal(bad.effect.worse, true);
  assert.equal(bad.canUndo, true);          // 40일 지났어도 아직 되돌릴 수 있음
  assert.equal(bad.suggestUndo, true);
  const [ok] = A.actionsWithEffect([row()], rep(1900), null);
  assert.equal(ok.effect.worse, false);     // 하루 2,100원(절반 미만) 줄어든 정도는 우연일 수 있어 역효과로 보지 않음
  assert.equal(ok.suggestUndo, false);
});

test("운영사 현황판: 역효과 난 적용이 있는 고객에 '되돌리기 권함' 표시", async () => {
  const day = 86400000, done = new Date(Date.now() - 40 * day).toISOString();
  await A.syncClients(env.DB, [{ id: "5001", name: "x" }, { id: "5002", name: "y" }]);
  await D.run(env.DB, `INSERT INTO ads_actions (customer_id, platform, item_id, item_name, action, done_at, before_json, by_who, op, applied, apply_json)
    VALUES ('5002','naver','nkw-z','Z','입찰가 낮춤',?,?,'operator','bid_down',1,?)`, done,
    JSON.stringify({ cost: 28000, profit: 112000, days: 28, perDay: { cost: 1000, profit: 4000 } }), JSON.stringify({ field: "bidAmt", beforeValue: 1000, afterValue: 800 }));
  const rep2 = { generatedAt: new Date().toISOString(), totals: {}, period: { since: new Date(Date.now() - 10 * day).toISOString().slice(0, 10),
    until: new Date().toISOString().slice(0, 10), days: 10 }, items: [{ id: "nkw-z", name: "Z", cost: 6000, clk: 10, sales: 0, profit: -5000 }] };
  await A.saveReport(env.DB, "5002", rep2, JSON.stringify(rep2));
  const m = await A.undoSuggestions(env.DB);
  assert.equal(m.get("5002"), 1);
  assert.equal(m.has("5001"), false);
  const risks = A.risksOf({ enabled: 1 }, null, Date.now(), undefined, m.get("5002"));
  assert.equal(risks[0].key, "undo");
  await env.DB.prepare("DELETE FROM ads_actions").run();
});

test("이번 주 추천 한 번에 적용: 입찰가만 · ±30% · 15개씩 · 대조군 제외 · 다시 누르면 이어서", async () => {
  await env.DB.prepare("DELETE FROM ads_actions").run();
  const c = await A.getClient(env.DB, "5001");
  const store = {}, items = [];
  for (let i = 0; i < 20; i++) {
    const id = `nkw-w${i}`;
    store[id] = { nccKeywordId: id, bidAmt: 1000, useGroupBidAmt: false };
    items.push({ id, name: `k${i}`, campaign: "c", verdict: i % 2 ? "증액" : "감액", cost: 1000 - i, clk: 10 });
  }
  items.push({ id: "nkw-ctl", name: "대조", campaign: "c", verdict: "감액", experiment: "control", cost: 99999, clk: 10 });
  items.push({ id: "nkw-off", name: "끄기", campaign: "c", verdict: "중단 검토", cost: 99998, clk: 10 });
  store["nkw-ctl"] = { nccKeywordId: "nkw-ctl", bidAmt: 1000 }; store["nkw-off"] = { nccKeywordId: "nkw-off", bidAmt: 1000 };
  const rep = { generatedAt: new Date().toISOString(), totals: {}, settings: { step: 0.2 }, period: { since: "2026-11-16", until: "2026-11-29", days: 14 }, items };
  assert.equal(A.weeklyPlan(rep).length, 20);                          // 대조군 · 끄기는 빠짐
  const o = { fetchImpl: naverMock(store).fn };
  const r1 = await A.applyWeek(envKeys, env.DB, c, rep, o);
  assert.equal(r1.applied.length, A.WEEK_BATCH);
  assert.equal(r1.remaining, 20 - A.WEEK_BATCH);
  for (const a of r1.applied) {
    const ratio = Number(a.after) / Number(a.before);
    assert.ok(ratio >= 0.7 && ratio <= 1.3, `${a.name} ${a.before}→${a.after}`);
    assert.equal(a.op === "bid_up", ratio > 1);
  }
  assert.equal(store["nkw-ctl"].bidAmt, 1000);
  assert.equal(store["nkw-off"].bidAmt, 1000);
  const r2 = await A.applyWeek(envKeys, env.DB, c, rep, o);               // 다시 누르면 남은 5개만
  assert.equal(r2.applied.length, 5);
  assert.equal(r2.remaining, 0);
  const r3 = await A.applyWeek(envKeys, env.DB, c, rep, o);               // 이번 주는 다 함
  assert.equal(r3.applied.length, 0);
  assert.match(r3.idle, /이번 주에 이미 바꿈/);                            // 빈손인 이유가 기록에 남음
  assert.deepEqual(r3.planned, { up: 10, down: 10 });
  const none = { ...rep, items: items.map((i) => ({ ...i, verdict: "유지" })) };
  assert.match((await A.applyWeek(envKeys, env.DB, c, none, o)).idle, /판정이 난 키워드가 없음/);
  await env.DB.prepare("DELETE FROM ads_actions").run();
});

test("자동 운영: 꺼져 있으면 안 함 · 이상 신호 날은 쉼 · 입찰가는 월요일만 · 문구·제외 키워드 · 역효과 스스로 되돌림", async () => {
  await env.DB.prepare("DELETE FROM ads_actions").run();
  const day = 86400000;
  await A.syncClients(env.DB, [{ id: "5003", name: "auto" }]);
  const store = { "nkw-u1": { nccKeywordId: "nkw-u1", bidAmt: 1000, useGroupBidAmt: false },
                  "nad-lose": { nccAdId: "nad-lose", nccAdgroupId: "grp-a", userLock: false } };
  const o = { fetchImpl: naverMock(store).fn };
  const rep = { generatedAt: new Date().toISOString(), totals: { cost: 280000 }, settings: { step: 0.2 }, alerts: [],
    period: { since: new Date(Date.now() - 10 * day).toISOString().slice(0, 10), until: new Date().toISOString().slice(0, 10), days: 10 },
    items: [{ id: "nkw-u1", name: "올릴것", campaign: "c", verdict: "증액", cost: 5000, clk: 50 }],
    adTests: [{ adgroupId: "grp-a", loserAdId: "nad-lose", loser: "진 문구", campaign: "c" }],
    negativeKeywords: [{ term: "침대 중고", adgroupId: "grp-a", campaign: "c", cost: 3000, clk: 5, kind: "junk" },
                       { term: "침대 쿠션", adgroupId: "grp-a", campaign: "c", cost: 3000, clk: 5, kind: "review" }] };
  await A.saveReport(env.DB, "5003", rep, JSON.stringify(rep));
  let c = await A.getClient(env.DB, "5003");
  assert.match((await runAP(envKeys, env.DB, c, "abtest", o)).skipped, /꺼져/);       // 기본은 꺼짐
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5003'");
  c = await A.getClient(env.DB, "5003");
  // 이상 신호가 있는 날은 쉼
  const hot = { ...rep, alerts: [{ level: "높음", title: "광고비 급증" }] };
  await A.saveReport(env.DB, "5003", hot, JSON.stringify(hot));
  assert.match((await runAP(envKeys, env.DB, c, "abtest", o)).skipped, /이상 신호/);
  await A.saveReport(env.DB, "5003", rep, JSON.stringify(rep));
  // 입찰가: 요일과 상관없이 매일 15개씩, 한 번 바꾼 키워드는 7일 동안 다시 안 바꿈
  const bids = await runAP(envKeys, env.DB, c, "bids", o, "2026-12-01");
  assert.equal(bids.done.length, 1);
  assert.equal((await runAP(envKeys, env.DB, c, "bids", o, "2026-12-02")).done.length, 0);
  assert.equal(Number(store["nkw-u1"].bidAmt) > 1000 && Number(store["nkw-u1"].bidAmt) <= 1300, true);
  // 진 문구 끄기: 그 광고그룹에 지금 나가는 다른 문구가 있을 때만 (못 읽었거나, 다른 문구가 꺼졌거나 검수에 막혔으면 끄지 않음)
  assert.match(JSON.stringify(await runAP(envKeys, env.DB, c, "abtest", o)), /확인하지 못해/);
  store.groupAds = [{ nccAdId: "nad-lose" }, { nccAdId: "nad-win", userLock: true }, { nccAdId: "nad-rej", statusReason: "AD_DISAPPROVED" }];
  assert.match(JSON.stringify(await runAP(envKeys, env.DB, c, "abtest", o)), /이것뿐이라/);
  assert.ok(!store["nad-lose"].userLock);
  store.groupAds = [{ nccAdId: "nad-lose" }, { nccAdId: "nad-win" }];
  assert.equal((await runAP(envKeys, env.DB, c, "abtest", o)).done.length, 1);
  assert.ok(store["nad-lose"].userLock);
  // 제외 키워드: 실제 계정 확인 전이면 '살 사람이 아닌 검색어' 하나만 등록하고 네이버 목록을 다시 읽어 확인.
  // 이 가짜 네이버는 목록을 못 돌려주므로 확인 실패 → 계속 잠금, 7일 안에는 다시 시도하지 않음
  const n1 = await runAP(envKeys, env.DB, c, "negatives", o);
  assert.equal(n1.done.length, 1);
  assert.equal(n1.done[0].name, "침대 중고");                                   // 사람이 볼 후보(review)는 건드리지 않음
  assert.match(JSON.stringify(n1.skipped), /보이지 않음/);
  assert.equal((await A.verifiedOf(env.DB)).neg, false);
  assert.match(String((await runAP(envKeys, env.DB, c, "negatives", o)).skipped), /7일 뒤/);
  const acts = await A.listActions(env.DB, "5003");
  assert.ok(acts.length >= 2 && acts.every((a) => a.by_who === "auto"));       // 기록에 '자동 운영'으로 남음
  // 역효과 스스로 되돌림: 입찰가 올린 기록을 40일 전으로 돌리고, 지금 리포트에서 이익이 줄었다고 하면
  const bidAct = acts.find((a) => a.op === "bid_up");
  await D.run(env.DB, "UPDATE ads_actions SET done_at=?, before_json=? WHERE id=?", new Date(Date.now() - 40 * day).toISOString(),
    JSON.stringify({ cost: 28000, profit: 56000, days: 28, perDay: { cost: 1000, profit: 2000 } }), bidAct.id);
  const worse = { ...rep, items: [{ id: "nkw-u1", name: "올릴것", cost: 20000, clk: 50, sales: 0, profit: -20000, verdict: "감액" }] };
  await A.saveReport(env.DB, "5003", worse, JSON.stringify(worse));
  const live = store["nkw-u1"].bidAmt;
  const u = await runAP(envKeys, env.DB, c, "undo", o);
  assert.equal(u.done.length, 1, JSON.stringify(u));
  assert.equal(Number(store["nkw-u1"].bidAmt), 1000);                          // 올리기 전 값으로
  assert.notEqual(live, 1000);
  await env.DB.prepare("DELETE FROM ads_actions").run();
});

test("자동 운영: 제외 키워드는 하나 등록해 네이버 목록에서 보이면 스스로 확인 완료, 다음부터 평소대로", async () => {
  await env.DB.prepare("DELETE FROM ads_actions").run();
  await env.DB.prepare("DELETE FROM settings WHERE key LIKE 'ads_verif%'").run();
  await A.syncClients(env.DB, [{ id: "5009", name: "neg" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5009'");
  const day = 86400000, neg = [];
  const fetchImpl = async (u, init) => {
    const path = new URL(String(u)).pathname, m = init.method;
    const j = (status, data) => ({ ok: status < 300, status, json: async () => data });
    if (path.endsWith("/restricted-keywords") && m === "POST") {
      const b = JSON.parse(init.body); for (const x of Array.isArray(b) ? b : [b]) neg.push({ nccRestrictedKeywordId: "r" + neg.length, keyword: x.keyword });
      return j(200, neg.slice(-1));
    }
    if (path.endsWith("/restricted-keywords") && m === "GET") return j(200, neg);
    return j(404, {});
  };
  const rep = { generatedAt: new Date().toISOString(), totals: { cost: 280000 }, settings: { step: 0.2 }, alerts: [],
    period: { since: new Date(Date.now() - 10 * day).toISOString().slice(0, 10), until: new Date().toISOString().slice(0, 10), days: 10 }, items: [],
    negativeKeywords: [{ term: "무료 침대", adgroupId: "grp-n", campaign: "c", cost: 3000, clk: 5, kind: "junk" },
                       { term: "침대 알바", adgroupId: "grp-n", campaign: "c", cost: 3000, clk: 5, kind: "junk" }] };
  await A.saveReport(env.DB, "5009", rep, JSON.stringify(rep));
  const c = await A.getClient(env.DB, "5009");
  const r1 = await runAP(envKeys, env.DB, c, "negatives", { fetchImpl });
  assert.equal(r1.done.length, 1);                      // 확인용으로 하나만
  assert.equal(r1.verifiedNow, true);
  assert.equal((await A.verifiedOf(env.DB)).neg, true);
  const r2 = await runAP(envKeys, env.DB, c, "negatives", { fetchImpl });
  assert.equal(r2.done.length, 1);                      // 이제 평소대로 (남은 하나, 이미 등록한 것은 건너뜀)
  assert.equal(neg.length, 2);
  await env.DB.prepare("DELETE FROM ads_actions").run();
  await env.DB.prepare("DELETE FROM settings WHERE key LIKE 'ads_verif%'").run();
});

test("자동 운영: 제외 키워드 확인 후보가 없으면 확인용 말을 넣어 보고 바로 지움 (스타라이트처럼 후보가 영영 없는 계정)", async () => {
  await env.DB.prepare("DELETE FROM ads_actions").run();
  await env.DB.prepare("DELETE FROM settings WHERE key LIKE 'ads_verif%'").run();
  await A.syncClients(env.DB, [{ id: "5010", name: "neg2" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5010'");
  const day = 86400000, neg = [], calls = [];
  const fetchImpl = async (u, init) => {
    const url = new URL(String(u)), path = url.pathname, m = init.method;
    calls.push({ m, path, q: url.search });
    const j = (status, data) => ({ ok: status < 300, status, json: async () => data });
    if (path.endsWith("/restricted-keywords") && m === "POST") {
      const b = JSON.parse(init.body); for (const x of Array.isArray(b) ? b : [b]) neg.push({ nccRestrictKeywordId: "r" + neg.length, keyword: x.keyword });
      return j(200, neg.slice(-1));
    }
    if (path.endsWith("/restricted-keywords") && m === "GET") return j(200, neg);
    if (path.endsWith("/restricted-keywords") && m === "DELETE") { neg.length = 0; return j(204, null); }
    return j(404, {});
  };
  const rep = { generatedAt: new Date().toISOString(), totals: { cost: 280000 }, settings: { step: 0.2 }, alerts: [], mode: "efficiency",
    period: { since: new Date(Date.now() - 10 * day).toISOString().slice(0, 10), until: new Date().toISOString().slice(0, 10), days: 10 },
    items: [{ id: "nkw-a", name: "잔디", adgroupId: "grp-big", cost: 9000, clk: 5 }, { id: "nkw-b", name: "작은", adgroupId: "grp-s", cost: 100, clk: 1 }],
    negativeKeywords: [] };
  await A.saveReport(env.DB, "5010", rep, JSON.stringify(rep));
  const c = await A.getClient(env.DB, "5010");
  const r1 = await runAP(envKeys, env.DB, c, "negatives", { fetchImpl });
  assert.equal(r1.verifiedNow, true, JSON.stringify(r1));
  assert.equal((await A.verifiedOf(env.DB)).neg, true);
  assert.equal(neg.length, 0);                                                  // 확인용 말은 지움
  assert.ok(calls.some((x) => x.m === "POST" && x.path.includes("grp-big")));  // 광고비 큰 광고그룹에 잠깐
  assert.ok(calls.some((x) => x.m === "DELETE" && x.q.includes("r0")));
  await env.DB.prepare("DELETE FROM ads_actions").run();
  await env.DB.prepare("DELETE FROM settings WHERE key LIKE 'ads_verif%'").run();
});

test("충전금이 떨어져 광고가 멈췄다 다시 켜져도: 급증 · 전환 급감으로 잘못 서지 않고, 시험 기한 · 하루 평균에 멈춘 날을 안 셈", async () => {
  const db = env.DB, day = 86400000, date = (n) => new Date(Date.now() - n * day).toISOString().slice(0, 10);
  assert.deepEqual([...A.haltedDays([[1, 0], [2, 0], [3, 5], [4, 0], [5, 0], [6, 0], [7, 9]].map(([d, cost]) => ({ date: `d${d}`, cost })))], ["d4", "d5", "d6"]);   // 이틀 쉼은 평소
  await D.run(db, "DELETE FROM ads_actions");
  await A.syncClients(db, [{ id: "5078", name: "halt" }]);
  await D.run(db, "UPDATE ads_clients SET enabled=1, autopilot=1, autopilot_plus=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5078'");
  const c = await A.getClient(db, "5078");
  const fill = async (cost, conv) => { for (let i = 1; i <= 45; i++) await D.run(db, "INSERT OR REPLACE INTO ads_history (customer_id, date, cost, profit, clk, conv, sales) VALUES ('5078',?,?,?,10,?,0)", date(i), cost(i), -cost(i), conv(i)); };
  await D.run(db, `INSERT INTO ads_actions (customer_id, platform, item_id, item_name, action, done_at, before_json, by_who, op, applied, apply_json)
    VALUES ('5078','naver','pos:g|시험말','시험말','키워드 등록',?,'{}','auto','add_keyword',1,?)`, new Date(Date.now() - 25 * day).toISOString(), JSON.stringify({ level: "keyword", field: "userLock", created: true, objId: "nkw-h", estDaily: 300 }));
  await D.run(db, "INSERT INTO ads_actions (customer_id, item_id, done_at, by_who, op, applied) VALUES ('5078','nkw-1',?, 'auto','bid_down',1)", new Date(Date.now() - 10 * day).toISOString());
  const halt = (i) => i >= 4 && i <= 11;
  await fill((i) => (halt(i) ? 0 : 10000), (i) => (halt(i) ? 0 : 2));
  assert.equal(await A.autoBrake(db, c), "");
  await fill((i) => (halt(i) ? 0 : i <= 3 ? 16000 : 10000), () => 2);                       // 다시 켠 뒤 진짜로 늘었으면 그대로 섬
  assert.match(await A.autoBrake(db, c), /자동 브레이크/);
  await fill((i) => (halt(i) ? 0 : 10000), (i) => (halt(i) ? 0 : 2));
  // 등록 25일째지만 8일은 멈춰 있어 17일째: 아직 끄지 않음
  const store = { "nkw-h": { nccKeywordId: "nkw-h", userLock: false } }, o = { fetchImpl: naverMock(store).fn };
  const rep = { generatedAt: new Date().toISOString(), totals: { cost: 200000 }, settings: { step: 0.2 }, alerts: [], period: { since: date(28), until: date(1), days: 28 }, positiveKeywords: [],
    items: [{ id: "nkw-h", level: "keyword", name: "시험말", verdict: "판단 보류", cost: 3400, clk: 6, sales: 0, conv: 0, rank: 4, bid: 300 }] };
  await A.saveReport(db, "5078", rep, JSON.stringify(rep));
  assert.equal((await runAP(envKeys, db, c, "expand", o)).done.length, 0);
  await fill(() => 10000, () => 2);                                                       // 멈춘 적이 없으면 25일째라 끔
  const off = await runAP(envKeys, db, c, "expand", o);
  assert.equal(off.done.filter((d) => d.op === "trial_off").length, 1, JSON.stringify(off));
  assert.equal(A.trialDaily(700, { cost: 1000 }, { period: { until: "2026-12-24", days: 28 } }, "2026-12-10T03:00:00Z", 5), 100);   // 15일 중 5일 멈춤 → 10일로 나눔
  await D.run(db, "DELETE FROM ads_actions");
});

test("조치 효과 · 되돌리기 · 성적표: 광고가 멈춘 날은 빼고 '광고가 나간 하루'끼리 견줌", async () => {
  const db = makeEnv().DB, day = (n) => new Date(Date.parse("2026-12-20T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
  const row = { id: 1, platform: "naver", item_id: "nkw-z", item_name: "Z", op: "bid_down", done_at: "2026-12-20T01:00:00.000Z", applied: 1, undone_at: "",
    before_json: JSON.stringify({ days: 28, since: day(-28), until: day(-1), perDay: { cost: 10000, clk: 10, sales: 50000, profit: 10000 } }) };
  // 하루 성과는 그대로인데 28일 중 12일이 멈춤: 예전엔 하루 이익 1만 → 5,714원, 아낀 광고비 12만원으로 보였음
  const rep = { period: { since: day(1), until: day(28), days: 28 }, totals: { cost: 1000000, profit: 1000000, conv: 200 },
    items: [{ id: "nkw-z", cost: 160000, clk: 160, sales: 800000, profit: 160000 }] };
  const old = A.actionEffect(row, rep, null, day(30));
  assert.ok(old.saved > 100000);
  const e = A.actionEffect(row, { ...rep, halted: Array.from({ length: 12 }, (_, i) => day(i + 5)) }, null, day(30));
  assert.equal(e.measuring, false); assert.equal(e.after.profit, 10000); assert.ok(Math.abs(e.saved) < 100); assert.equal(e.worse, false);
  assert.equal(A.actionEffect(row, { ...rep, halted: Array.from({ length: 16 }, (_, i) => day(i + 5)) }, null, day(30)).measuring, true);      // 절반 넘게 멈췄으면 더 기다림
  assert.equal(A.actionEffect({ ...row, platform: "coupang" }, null, { ...rep, halted: [day(5)] }, day(30)).measuring, false);
  // 진짜로 나빠진 것은 멈춘 날을 빼도 역효과
  assert.equal(A.actionEffect(row, { ...rep, halted: Array.from({ length: 12 }, (_, i) => day(i + 5)), items: [{ id: "nkw-z", cost: 160000, clk: 160, sales: 300000, profit: 16000 }] }, null, day(30)).worse, true);
  // 성적표
  await A.syncClients(db, [{ id: "5079", name: "score" }]);
  await D.run(db, "UPDATE ads_clients SET autopilot=1, autopilot_on_at='2026-11-01' WHERE customer_id='5079'");
  for (let i = -28; i < 28; i++) {
    const d = new Date(Date.parse("2026-11-01T00:00:00Z") + i * 86400000).toISOString().slice(0, 10), off = i >= 10 && i < 20;
    await D.run(db, "INSERT INTO ads_history (customer_id, date, cost, profit, clk, conv, sales) VALUES ('5079',?,?,?,?,?,?)", d, off ? 0 : 1000, off ? 0 : 1000, off ? 0 : 10, off ? 0 : 1, off ? 0 : 5000);
  }
  const s = await A.aiScorecard(db, await A.getClient(db, "5079"), "2026-12-05");
  assert.equal(s.days, 18); assert.equal(s.skipped, 10); assert.ok(Math.abs(s.change) < 1e-9); assert.match(A.scorecardLine(s), /광고가 멈춘 날은 뺌/);
  await A.saveReport(db, "5079", { totals: {} }, JSON.stringify({ totals: {} }));
  assert.equal((await A.getReport(db, "5079")).halted.length, 10);
  const bad = { totals: {}, period: { since: "2026-12-01", until: "2026-12-28", days: ["2026-12-28", "2026-12-27"] } };
  await A.saveReport(db, "5079", bad, JSON.stringify(bad));
  // 문장에 날짜 목록이 그대로 들어간 것도 날 수로 (고객이 읽는 글)
  assert.equal(A.plainDays("최근 ['2026-12-28', '2026-12-27', '2026-12-26']일 광고비", 28), "최근 28일 광고비");
  assert.equal(A.plainDays("['가', '나'] 2026-12-28", 28), "['가', '나'] 2026-12-28");
  // 할 일 표를 못 만든 날이 끼어도 '며칠째'를 이어 셈
  const p1 = { totals: {}, generatedAt: "2026-12-01", plan: [{ id: "down:a", firstSeen: "2026-11-28", title: "t" }] };
  const p2 = { totals: {}, generatedAt: "2026-12-02" };
  assert.equal(A.keepPlanSeen(JSON.stringify(p1), p2), true);
  const p3 = { totals: {}, generatedAt: "2026-12-03", plan: [{ id: "down:a", firstSeen: "2026-12-03", title: "t" }] };
  A.carryPlan(JSON.stringify(p2), p3);
  assert.deepEqual([p3.plan[0].firstSeen, p3.plan[0].pendingDays], ["2026-11-28", 5]);
  assert.equal(A.keepPlanSeen(JSON.stringify(p1), { plan: [] }), false);              // 할 일이 정말 없는 날은 그대로
  assert.equal((await A.getReport(db, "5079")).period.days, 28);          // 기간 일수가 깨져 와도 날짜로 다시 셈
});

test("비싼 자리의 시험 키워드: 3위 쪽으로 한 번에 30%까지만 낮춤 · 7일에 한 번 · 팔렸거나 어림만큼 쓰면 그대로", async () => {
  await env.DB.prepare("DELETE FROM ads_actions").run();
  const day = 86400000, date = (n) => new Date(Date.now() + 9 * 3600000 - n * day).toISOString().slice(0, 10);
  await A.syncClients(env.DB, [{ id: "5077", name: "trial" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, autopilot_plus=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5077'");
  const c = await A.getClient(env.DB, "5077");
  const store = { "nkw-t": { nccKeywordId: "nkw-t", nccAdgroupId: "grp-t", bidAmt: 70, useGroupBidAmt: true, userLock: false }, "grp-t": { nccAdgroupId: "grp-t", bidAmt: 1000 } };
  const o = { fetchImpl: naverMock(store).fn };
  await D.run(env.DB, `INSERT INTO ads_actions (customer_id, platform, item_id, item_name, action, done_at, before_json, by_who, op, applied, apply_json)
    VALUES ('5077','naver','pos:grp-t|가짜말','가짜말','키워드 등록',?,'{}','auto','add_keyword',1,?)`, new Date(Date.now() - 5 * day).toISOString(), JSON.stringify({ objId: "nkw-t", estDaily: 300 }));
  const item = { id: "nkw-t", level: "keyword", name: "가짜말", adgroupId: "grp-t", verdict: "판단 보류", cost: 6000, clk: 3, sales: 0, conv: 0, rank: 1.2, bid: 1000 };
  const rep = (x, extra = {}) => ({ generatedAt: new Date().toISOString(), totals: { cost: 280000 }, settings: { step: 0.2 }, alerts: [], mode: "efficiency",
    period: { since: date(14), until: date(0), days: 14 }, items: [{ ...item, ...x }], pos3Bids: { "nkw-t": 400 }, positiveKeywords: [], ...extra });
  const trials = await D.all(env.DB, "SELECT * FROM ads_actions WHERE customer_id='5077'");
  assert.equal(A.costlyTrials(rep({}), trials).length, 1);
  for (const [x, extra] of [[{ conv: 1 }], [{ sales: 100 }], [{ rank: 3.1 }], [{ cost: 1500 }], [{ bid: 390 }], [{ experiment: "control" }], [{}, { pos3Bids: undefined }]])
    assert.equal(A.costlyTrials(rep(x, extra), trials).length, 0, JSON.stringify([x, extra]));
  // 어림의 두 배가 안 돼도, 다른 후보가 기다리는데 시험할 돈의 절반 이상을 혼자 쓰면 낮춤 (팔렸거나 이미 낮은 자리면 그대로 · 이유를 남김)
  const hog = rep({ cost: 2500 });
  assert.equal(A.costlyTrials(hog, trials).length, 0);
  assert.equal(A.costlyTrials(hog, trials, { blocked: true }).length, 1);
  assert.equal(A.costlyTrials(rep({ cost: 2500, conv: 1 }), trials, { blocked: true }).length, 0);
  assert.match(A.trialSeats(rep({ cost: 2500, rank: 3.1 }), trials, { blocked: true })[0].why, /비싼 자리/);
  // 예상치가 없거나 지금 입찰가보다 비싸게 나와도, 실제로 1~2위에서 돈을 혼자 쓰면 평소 한 걸음(20%)만 낮춤. 기다리는 후보가 없으면 그대로
  for (const p3 of [undefined, { "nkw-t": 1500 }]) {
    assert.deepEqual(A.costlyTrials(rep({ cost: 2500 }, { pos3Bids: p3 }), trials, { blocked: true }).map((t) => t.bid3), [0]);
    assert.equal(A.costlyTrials(rep({}, { pos3Bids: p3 }), trials).length, 0);
  }
  assert.equal(A.costlyTrials(rep({ cost: 2500, bid: 70 }, { pos3Bids: undefined }), trials, { blocked: true }).length, 0);      // 이미 최저 입찰가
  const other = { ...trials[0], item_name: "큰말", apply_json: JSON.stringify({ objId: "nkw-big", estDaily: 5000 }) };
  assert.equal(A.costlyTrials(hog, [...trials, other], { blocked: true }).length, 0);      // 돈의 절반을 쓰는 것이 아니면 그대로
  // 후보가 있고 줄인 돈이 시험 키워드로 다 찬 날: 실제로 낮추고, 못 낮춘 날은 이유가 막힌 이유 뒤에 남음
  await D.run(env.DB, `INSERT INTO ads_actions (customer_id, platform, item_id, item_name, action, done_at, before_json, by_who, op, applied, apply_json)
    VALUES ('5077','naver','nkw-x','줄인말','입찰가 내림',?,?,'auto','bid_down',1,?)`, new Date(Date.now() - 2 * day).toISOString(),
    JSON.stringify({ perDay: { cost: 1000 } }), JSON.stringify({ beforeValue: 1000, afterValue: 700 }));
  const cand = { positiveKeywords: [{ term: "새후보", adgroupId: "grp-t", monthly: 100 }] };
  for (const [x, want, extra, bid] of [[{ cost: 2500, rank: 3.1 }, 0], [{ cost: 2500 }, 1, {}, 700], [{ cost: 2500 }, 1, { pos3Bids: undefined }, 800]]) {
    await env.DB.prepare("DELETE FROM ads_actions WHERE op='bid_down' AND item_id='nkw-t'").run();
    store["nkw-t"].bidAmt = 70; store["nkw-t"].useGroupBidAmt = true;
    const rp = rep(x, { ...cand, ...extra });
    await A.saveReport(env.DB, "5077", rp, JSON.stringify(rp));
    const h = await runAP(envKeys, env.DB, c, "expand", o);
    assert.equal(h.done.filter((d) => d.op === "bid_down").length, want, JSON.stringify(h));
    assert.equal(h.skipped[0].reason, A.TRIAL_FULL, JSON.stringify(h));
    if (want) assert.equal(store["nkw-t"].bidAmt, bid);
    if (!want) assert.match(h.skipped.at(-1).reason, /가장 많이 쓰는 시험 키워드: 이미 비싼 자리/);
  }
  // 등록한 지 7일이 지난 시험 키워드도 똑같이 낮추고, 그만큼은 '줄인 돈'이 되어 새 후보 자리가 생김 (예전엔 여기서 멈췄음)
  await env.DB.prepare("DELETE FROM ads_actions WHERE op='bid_down'").run();
  await D.run(env.DB, "UPDATE ads_actions SET done_at=? WHERE op='add_keyword' AND customer_id='5077'", new Date(Date.now() - 9 * day).toISOString());
  store["nkw-t"].bidAmt = 70; store["nkw-t"].useGroupBidAmt = true;
  const old = rep({ cost: 20000 }, cand);
  await A.saveReport(env.DB, "5077", old, JSON.stringify(old));
  assert.equal((await A.spendGuard(env.DB, c, old)).check("pos:grp-t|새후보", "add_keyword", {}).full, true);
  const h9 = await runAP(envKeys, env.DB, c, "expand", o);
  assert.equal(h9.done.filter((d) => d.op === "bid_down").length, 1, JSON.stringify(h9));
  const used = (await A.spendGuard(env.DB, c, old)).used;
  assert.equal(Math.round(used.down), -600);                                             // 열흘 20,000원 = 하루 2,000원의 30%
  assert.equal(used.up, 0);
  await D.run(env.DB, "UPDATE ads_actions SET done_at=? WHERE op='add_keyword' AND customer_id='5077'", new Date(Date.now() - 5 * day).toISOString());
  assert.equal((await A.spendGuard(env.DB, c, old)).used.down, 0);                       // 이번 주에 등록한 것이면 두 번 세지 않음
  await env.DB.prepare("DELETE FROM ads_actions WHERE op='bid_down'").run();
  store["nkw-t"].bidAmt = 70; store["nkw-t"].useGroupBidAmt = true;
  await A.saveReport(env.DB, "5077", rep({}), JSON.stringify(rep({})));
  const r = await runAP(envKeys, env.DB, c, "expand", o);
  assert.deepEqual(r.done.map((d) => [d.op, d.before, d.after]), [["bid_down", 1000, 700]], JSON.stringify(r));
  assert.equal(store["nkw-t"].bidAmt, 700);
  assert.equal(store["grp-t"].bidAmt, 1000);                                          // 그룹의 다른 키워드는 그대로
  assert.equal((await A.spendGuard(env.DB, c, rep({}))).used.down, 0);                 // '줄인 돈'으로 세지 않음
  assert.equal((await runAP(envKeys, env.DB, c, "expand", o)).done.length, 0);         // 7일 안에는 다시 안 함
  await env.DB.prepare("DELETE FROM ads_actions").run();
});

test("자동 운영: 손해 키워드는 월요일에 끔 · 대조군·광고그룹은 제외 · 손해가 절반 넘으면(추적 고장 의심) 안 끔", async () => {
  await env.DB.prepare("DELETE FROM ads_actions").run();
  const day = 86400000;
  await A.syncClients(env.DB, [{ id: "5010", name: "stop" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5010'");
  const c = await A.getClient(env.DB, "5010");
  const store = { "nkw-bad": { nccKeywordId: "nkw-bad", bidAmt: 900, userLock: false },
                  "nkw-ctl": { nccKeywordId: "nkw-ctl", bidAmt: 900, userLock: false },
                  "grp-bad": { nccAdgroupId: "grp-bad", bidAmt: 900, userLock: false } };
  const o = { fetchImpl: naverMock(store).fn };
  const base = { generatedAt: new Date().toISOString(), totals: {}, settings: { step: 0.2 }, alerts: [], mode: "profit",
    period: { since: new Date(Date.now() - 10 * day).toISOString().slice(0, 10), until: new Date().toISOString().slice(0, 10), days: 10 } };
  const rep = { ...base, items: [
    { id: "nkw-bad", name: "손해", verdict: "중단 검토", cost: 20000, clk: 40, profit: -20000 },
    { id: "nkw-ctl", name: "대조", verdict: "중단 검토", cost: 20000, clk: 40, profit: -20000, experiment: "control" },
    { id: "grp-bad", name: "그룹", verdict: "중단 검토", cost: 20000, clk: 40, profit: -20000 },
    { id: "nkw-ok", name: "좋음", verdict: "유지", cost: 100000, clk: 300, profit: 50000 }] };
  assert.deepEqual(A.stopPlan(rep).plan.map((p) => p.itemId), ["nkw-bad"]);
  // 쇼핑검색 손해 상품도 함께 (손해 순서대로)
  const shop = { ...rep, shoppingProducts: [{ id: "nad-p1", name: "손해 상품", verdict: "중단 검토", cost: 30000, clk: 60, profit: -30000 },
                                             { id: "nad-p2", name: "잘 팔림", verdict: "증액", cost: 30000, clk: 60, profit: 40000 }] };
  // 쇼핑 상품 끄기는 실제 계정 확인 전이라 자동 운영에서 뺌 (확인 뒤 AUTO_SHOPPING_VERIFIED)
  assert.deepEqual(A.stopPlan(shop).plan.map((p) => p.itemId), A.AUTO_SHOPPING_VERIFIED ? ["nad-p1", "nkw-bad"] : ["nkw-bad"]);
  assert.match(A.stopPlan({ ...rep, mode: "efficiency" }).reason, /전환 추적/);
  const heavy = { ...rep, items: rep.items.filter((i) => i.id !== "nkw-ok") };       // 손해가 광고비 대부분
  assert.equal(A.stopPlan(heavy).plan.length, 0);
  store["nad-p1"] = { nccAdId: "nad-p1", nccAdgroupId: "grp-s", userLock: false };
  await A.saveReport(env.DB, "5010", shop, JSON.stringify(shop));
  const r = await runAP(envKeys, env.DB, c, "bids", o, "2026-11-30");
  assert.ok(r.done.some((d) => d.op === "off" && /손해 키워드/.test(d.name)), JSON.stringify(r));
  assert.equal(r.done.some((d) => d.op === "off" && /손해 상품/.test(d.name)), A.AUTO_SHOPPING_VERIFIED, JSON.stringify(r));
  assert.ok(store["nkw-bad"].userLock);
  assert.equal(!!store["nad-p1"].userLock, A.AUTO_SHOPPING_VERIFIED);
  assert.ok(!store["nkw-ctl"].userLock && !store["grp-bad"].userLock);
  await env.DB.prepare("DELETE FROM ads_actions").run();
});

test("확장 운영: 꺼져 있으면 안 함 · 새 문구 추가(월) · 새 키워드 시험 등록 · 3주 지나 안 되면 스스로 끔 · 흑자일 때만 예산", async () => {
  await env.DB.prepare("DELETE FROM ads_actions").run();
  const day = 86400000;
  await A.syncClients(env.DB, [{ id: "5004", name: "plus" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5004'");
  const store = { "nad-base": { nccAdId: "nad-base", nccAdgroupId: "grp-b", type: "TEXT_45", ad: { headline: "옛 제목", description: "옛 설명", pc: { final: "https://x" } }, userLock: false },
                  "cmp-1": { nccCampaignId: "cmp-1", dailyBudget: 10000 } };
  const mock = naverMock(store);
  const o = { fetchImpl: mock.fn };
  const rep = { generatedAt: new Date().toISOString(), totals: { profit: 50000, cost: 2000000 }, settings: { step: 0.2 }, alerts: [],
    period: { since: new Date(Date.now() - 10 * day).toISOString().slice(0, 10), until: new Date().toISOString().slice(0, 10), days: 10 },
    items: [], campaigns: [{ id: "cmp-1", name: "잘됨", verdict: "증액", cost: 1, clk: 1 }],
    adCopy: [{ adId: "nad-base", adgroupId: "grp-b", campaign: "c", adgroup: "g", headline: "옛 제목", description: "옛 설명", suggestions: [{ headline: "새 제목", description: "새 설명" }] }],
    positiveKeywords: [{ term: "원목침대 퀸", adgroupId: "grp-b", campaign: "c", cost: 0, clk: 9 }],
    budgetLimited: [{ campaignId: "cmp-1", campaign: "잘됨", verdict: "증액", spent: 10000 }] };
  await A.saveReport(env.DB, "5004", rep, JSON.stringify(rep));
  let c = await A.getClient(env.DB, "5004");
  assert.match((await runAP(envKeys, env.DB, c, "copy", o, "2026-11-30")).skipped, /확장 운영/);   // 확장은 따로 켜야
  await D.run(env.DB, "UPDATE ads_clients SET autopilot_plus=1 WHERE customer_id='5004'");
  c = await A.getClient(env.DB, "5004");
  const cp = await runAP(envKeys, env.DB, c, "copy", o, "2026-12-01");       // 화요일에도 함 (월요일을 놓쳐도 한 주를 거르지 않게)
  assert.equal(cp.done.length, 1, JSON.stringify(cp));
  const again = await runAP(envKeys, env.DB, c, "copy", o, "2026-12-02");    // 7일 안에는 다시 하지 않음 (주 1회는 그대로)
  assert.equal(again.done.length, 0); assert.match(JSON.stringify(again.skipped), /이번 주에 이미 바꿈/);
  const post = mock.calls.find((x) => x.m === "POST" && x.path === "/ncc/ads");
  assert.equal(post.body.nccAdgroupId, "grp-b");
  assert.equal(post.body.ad.headline, "새 제목");
  assert.equal(post.body.ad.pc.final, "https://x");                     // 기존 광고의 연결 주소를 그대로
  // 다음 주(7일 잠금이 풀려도): 같은 그룹에 넣은 새 문구가 아직 겨루는 중이면 또 넣지 않음
  await D.run(env.DB, "UPDATE ads_actions SET done_at=? WHERE customer_id='5004' AND op='add_ad'", new Date(Date.now() - 8 * day).toISOString());
  const cp2 = await runAP(envKeys, env.DB, c, "copy", o, "2026-12-07");
  assert.equal(cp2.done.length, 0, JSON.stringify(cp2));
  assert.match(JSON.stringify(cp2.skipped), /겨루는 중/);
  // 4주가 지나도 그룹 문구가 이미 많으면 넣지 않음
  await D.run(env.DB, "UPDATE ads_actions SET done_at=? WHERE customer_id='5004' AND op='add_ad'", new Date(Date.now() - 30 * day).toISOString());
  const crowded = { ...rep, adCopy: rep.adCopy.map((x) => ({ ...x, groupAds: 4 })) };
  await A.saveReport(env.DB, "5004", crowded, JSON.stringify(crowded));
  assert.equal((await runAP(envKeys, env.DB, c, "copy", o, "2026-12-28")).done.length, 0);
  // 네이버 자리(반응형 3개 · 단일형 5개)가 다 찬 그룹: 거절당할 등록을 매일 되풀이하지 않고 이유를 남김
  const noSlot = { ...rep, adCopy: rep.adCopy.map((x) => ({ ...x, groupAds: 1, slotsFull: true, suggestions: [] })) };
  await A.saveReport(env.DB, "5004", noSlot, JSON.stringify(noSlot));
  const slotRun = await runAP(envKeys, env.DB, c, "copy", o, "2026-12-28");
  assert.equal(slotRun.done.length, 0);
  assert.match(JSON.stringify(slotRun), /문구 자리가 다 참/);
  await A.saveReport(env.DB, "5004", rep, JSON.stringify(rep));
  const ex = await runAP(envKeys, env.DB, c, "expand", o);
  assert.equal(ex.done.length, 1);
  // 시험 등록한 키워드를 22일 전으로 돌리고, 지금 리포트에서 '끄기 검토'면 스스로 끔
  const trial = (await A.listActions(env.DB, "5004")).find((a) => a.op === "add_keyword");
  const objId = JSON.parse(trial.apply_json).objId;
  store[objId] = { nccKeywordId: objId, userLock: false };
  await D.run(env.DB, "UPDATE ads_actions SET done_at=? WHERE id=?", new Date(Date.now() - 22 * day).toISOString(), trial.id);
  const rep2 = { ...rep, positiveKeywords: [], items: [{ id: objId, name: "원목침대 퀸", verdict: "중단 검토", cost: 5000, clk: 40 }] };
  await A.saveReport(env.DB, "5004", rep2, JSON.stringify(rep2));
  const off = await runAP(envKeys, env.DB, c, "expand", o);
  assert.equal(off.done.filter((d) => d.op === "trial_off").length, 1, JSON.stringify(off));
  assert.ok(store[objId].userLock);
  // '끄기 검토'까지는 안 갔어도 3주 동안 돈만 쓰고 안 팔린 시험 키워드도 끔 (클릭이 적어 판단 보류인 것)
  store[objId].userLock = false;
  await D.run(env.DB, "UPDATE ads_actions SET undone_at='' WHERE id=?", trial.id);
  const quiet = { ...rep, positiveKeywords: [], items: [{ id: objId, name: "원목침대 퀸", verdict: "판단 보류", cost: 4000, clk: 6, sales: 0 }] };
  await A.saveReport(env.DB, "5004", quiet, JSON.stringify(quiet));
  assert.equal((await runAP(envKeys, env.DB, c, "expand", o)).done.filter((d) => d.op === "trial_off").length, 1);
  // 팔린 적이 있거나(판단 보류라도) 전환 추적이 없는 계정이면 끄지 않음
  store[objId].userLock = false;
  await D.run(env.DB, "UPDATE ads_actions SET undone_at='' WHERE id=?", trial.id);
  for (const r2 of [{ ...quiet, items: [{ ...quiet.items[0], sales: 30000 }] }, { ...quiet, mode: "efficiency" }]) {
    await A.saveReport(env.DB, "5004", r2, JSON.stringify(r2));
    assert.equal((await runAP(envKeys, env.DB, c, "expand", o)).done.filter((d) => d.op === "trial_off").length, 0);
  }
  // 전환 추적이 없는 계정이라도 '감액'(비싼 클릭)이면 시험 실패로 끔
  const effDown = { ...quiet, mode: "efficiency", items: [{ ...quiet.items[0], verdict: "감액" }] };
  // 1위라서 조금 비싼 것뿐이면(bidOnly) 끄지 않음, 입찰가 조절이 자리만 낮춤 (12-30)
  const top = { ...effDown, items: [{ ...effDown.items[0], bidOnly: true }] };
  await A.saveReport(env.DB, "5004", top, JSON.stringify(top));
  assert.equal((await runAP(envKeys, env.DB, c, "expand", o)).done.filter((d) => d.op === "trial_off").length, 0);
  await A.saveReport(env.DB, "5004", effDown, JSON.stringify(effDown));
  assert.equal((await runAP(envKeys, env.DB, c, "expand", o)).done.filter((d) => d.op === "trial_off").length, 1);
  // 3주 전이라도, 보통 구매율이면 3건은 팔렸을 만큼 눌렸는데 하나도 안 팔렸으면 끔 (12-30). 근거가 하나라도 모자라면 그대로
  const base = { id: "nkw-base", level: "keyword", name: "기존", verdict: "유지", cost: 300000, clk: 1000, conv: 30, sales: 900000 };
  const dudRun = async (days, x = {}, b = {}) => {
    store[objId].userLock = false;
    await D.run(env.DB, "UPDATE ads_actions SET undone_at='', done_at=? WHERE id=?", new Date(Date.now() - days * day).toISOString(), trial.id);
    const r = { ...quiet, items: [{ ...base, ...b }, { id: "nkw-brand", level: "keyword", name: "상호", brand: true, verdict: "유지", cost: 1000, clk: 100, conv: 60, sales: 900000 },
      { id: objId, level: "keyword", name: "원목침대 퀸", verdict: "판단 보류", cost: 30000, clk: 110, conv: 0, sales: 0, ...x }] };
    await A.saveReport(env.DB, "5004", r, JSON.stringify(r));
    return (await runAP(envKeys, env.DB, c, "expand", o)).done.filter((d) => d.op === "trial_off").length;
  };
  assert.equal(await dudRun(12), 1);                                       // 3% × 110번 = 3.3건
  assert.equal(await dudRun(8), 0);                                        // 열흘도 안 됨 (구매가 늦게 잡힐 수 있음)
  assert.equal(await dudRun(12, { clk: 80 }), 0);                          // 2.4건: 우연일 수 있음 (업체명 구매율이 섞였다면 꺼졌을 것)
  assert.equal(await dudRun(12, { conv: 1 }), 0);                          // 팔린 적 있음
  assert.equal(await dudRun(12, { untracked: true }), 0);                  // 못 세는 페이지
  assert.equal(await dudRun(12, {}, { conv: 9, clk: 100 }), 0);            // 보통 구매율을 믿을 만큼 안 팔림
  await D.run(env.DB, "UPDATE ads_actions SET undone_at='', done_at=? WHERE id=?", new Date(Date.now() - 22 * day).toISOString(), trial.id);
  // 리포트 표에 아예 없으면(노출 · 광고비가 거의 없음) 시험 기간의 두 배(42일)가 지난 뒤 끔, 그 전엔 그대로
  store[objId].userLock = false;
  await D.run(env.DB, "UPDATE ads_actions SET undone_at='' WHERE id=?", trial.id);
  const gone = { ...quiet, items: [] };
  await A.saveReport(env.DB, "5004", gone, JSON.stringify(gone));
  assert.equal((await runAP(envKeys, env.DB, c, "expand", o)).done.filter((d) => d.op === "trial_off").length, 0);
  await D.run(env.DB, "UPDATE ads_actions SET done_at=? WHERE id=?", new Date(Date.now() - 43 * day).toISOString(), trial.id);
  assert.equal((await runAP(envKeys, env.DB, c, "expand", o)).done.filter((d) => d.op === "trial_off").length, 1);
  store[objId].userLock = false;
  await D.run(env.DB, "UPDATE ads_actions SET undone_at='', done_at=? WHERE id=?", new Date(Date.now() - 22 * day).toISOString(), trial.id);
  // 동시에 시험 중인 키워드가 한도면 새로 등록하지 않음
  for (let i = 0; i < 15; i++)
    await D.run(env.DB, `INSERT INTO ads_actions (customer_id, platform, item_id, item_name, action, done_at, before_json, by_who, op, applied, apply_json)
      VALUES ('5004','naver',?,?,'키워드 등록',?,'{}','auto','add_keyword',1,'{}')`, `pos:grp-b|t${i}`, `t${i}`, new Date().toISOString());
  const full = { ...rep, positiveKeywords: [{ term: "또다른 검색어", adgroupId: "grp-b", campaign: "c", cost: 0, clk: 9 }] };
  await A.saveReport(env.DB, "5004", full, JSON.stringify(full));
  const fx = await runAP(envKeys, env.DB, c, "expand", o);
  assert.equal(fx.done.filter((d) => d.op !== "trial_off").length, 0, JSON.stringify(fx));
  assert.match(JSON.stringify(fx.skipped), /시험 중/);
  // 예산: 적자면 안 올림
  const loss = { ...rep, totals: { profit: -1 } };
  await A.saveReport(env.DB, "5004", loss, JSON.stringify(loss));
  assert.match(JSON.stringify((await runAP(envKeys, env.DB, c, "budget", o, "2026-11-30")).skipped), /흑자/);
  // 흑자여도 어제 하루만 바닥난 캠페인(steady 아님)은 안 올리고, 최근 7일도 늘 모자란 곳만 올림
  const spike = { ...rep, budgetLimited: [{ ...rep.budgetLimited[0], steady: false }] };
  await A.saveReport(env.DB, "5004", spike, JSON.stringify(spike));
  assert.equal((await runAP(envKeys, env.DB, c, "budget", o, "2026-11-30")).done.length, 0);
  assert.equal(Number(store["cmp-1"].dailyBudget), 10000);
  const steady = { ...rep, budgetLimited: [{ ...rep.budgetLimited[0], steady: true }] };
  await A.saveReport(env.DB, "5004", steady, JSON.stringify(steady));
  // 매출을 못 세는 계정: 옛 리포트에 '중단 검토'가 남아 있어도 예산을 줄이지 않음
  const blind = { ...steady, mode: "efficiency", budgetLimited: [{ ...steady.budgetLimited[0], verdict: "중단 검토" }] };
  await A.saveReport(env.DB, "5004", blind, JSON.stringify(blind));
  assert.match(JSON.stringify(await runAP(envKeys, env.DB, c, "budget", o, "2026-11-30")), /예산을 바꾸지 않음/);
  assert.equal(Number(store["cmp-1"].dailyBudget), 10000);
  await A.saveReport(env.DB, "5004", steady, JSON.stringify(steady));
  const bu = await runAP(envKeys, env.DB, c, "budget", o, "2026-11-30");
  assert.equal(bu.done.length, 1, JSON.stringify(bu));
  assert.ok(Number(store["cmp-1"].dailyBudget) > 10000 && Number(store["cmp-1"].dailyBudget) <= 13000);
  await env.DB.prepare("DELETE FROM ads_actions").run();
});

test("비상 정지: 운영사가 전체 멈춤을 누르면 켜진 고객도 자동 운영을 하지 않음", async () => {
  await A.syncClients(env.DB, [{ id: "5005", name: "pause" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5005'");
  const rep = { generatedAt: new Date().toISOString(), totals: {}, alerts: [], items: [], period: { since: "2026-11-20", until: "2026-11-29", days: 10 } };
  await A.saveReport(env.DB, "5005", rep, JSON.stringify(rep));
  const c = await A.getClient(env.DB, "5005");
  await D.setSetting(env.DB, A.AUTOPILOT_PAUSE_KEY, "1");
  assert.match((await runAP(envKeys, env.DB, c, "abtest", {})).skipped, /전체 멈춤/);
  await D.setSetting(env.DB, A.AUTOPILOT_PAUSE_KEY, "0");
  assert.ok(!String((await runAP(envKeys, env.DB, c, "abtest", {})).skipped || "").includes("멈춤"));
});

test("자동 되돌리기: 연달아 올린 입찰가는 첫 조치 전으로 · 되돌린 뒤 28일은 다시 안 올림 · 사람 조치는 안 건드림 · 오래된 리포트면 쉼", async () => {
  await env.DB.prepare("DELETE FROM ads_actions").run();
  const day = 86400000;
  await A.syncClients(env.DB, [{ id: "5006", name: "chain" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5006'");
  const c = await A.getClient(env.DB, "5006");
  const store = { "nkw-c": { nccKeywordId: "nkw-c", bidAmt: 1440, useGroupBidAmt: false }, "nkw-m": { nccKeywordId: "nkw-m", bidAmt: 800, useGroupBidAmt: false } };
  const o = { fetchImpl: naverMock(store).fn };
  const ins = (item, by, ago, before, after, profitBefore) => D.run(env.DB, `INSERT INTO ads_actions (customer_id, platform, item_id, item_name, action, done_at, before_json, by_who, op, applied, apply_json)
    VALUES ('5006','naver',?,?,'입찰가 올림',?,?,?,'bid_up',1,?)`, item, item, new Date(Date.now() - ago * day).toISOString(),
    JSON.stringify({ cost: 28000, profit: profitBefore * 28, days: 28, perDay: { cost: 1000, profit: profitBefore } }), by,
    JSON.stringify({ level: "keyword", field: "bidAmt", beforeValue: before, afterValue: after }));
  await ins("nkw-c", "auto", 40, 1000, 1200, 4000);
  await ins("nkw-c", "auto", 5, 1200, 1440, 1500);
  await ins("nkw-m", "operator", 40, 1000, 800, 2000);           // 사람이 한 조치
  const rep = { generatedAt: new Date().toISOString(), totals: {}, alerts: [], settings: { step: 0.2 },
    period: { since: new Date(Date.now() - 10 * day).toISOString().slice(0, 10), until: new Date().toISOString().slice(0, 10), days: 10 },
    items: [{ id: "nkw-c", name: "c", cost: 20000, clk: 50, profit: -5000, verdict: "증액" }, { id: "nkw-m", name: "m", cost: 20000, clk: 50, profit: -5000, verdict: "감액" }] };
  // 오래된 리포트면 아무것도 안 함
  const old = { ...rep, generatedAt: new Date(Date.now() - 10 * day).toISOString() };
  await A.saveReport(env.DB, "5006", old, JSON.stringify(old));
  assert.match((await runAP(envKeys, env.DB, c, "undo", o)).skipped, /오래/);
  await A.saveReport(env.DB, "5006", rep, JSON.stringify(rep));
  const u = await runAP(envKeys, env.DB, c, "undo", o);
  assert.equal(u.done.length, 1, JSON.stringify(u));
  assert.equal(Number(store["nkw-c"].bidAmt), 1000);                       // 첫 조치 전 값으로
  assert.equal(Number(store["nkw-m"].bidAmt), 800);                        // 사람 조치는 그대로
  // 같은 월요일에 '증액' 이어도 되돌린 항목은 28일 동안 다시 올리지 않음
  const b = await runAP(envKeys, env.DB, c, "bids", o, "2026-11-30");
  assert.equal(b.done.filter((x) => x.name === "c").length, 0, JSON.stringify(b));
  assert.equal(Number(store["nkw-c"].bidAmt), 1000);
  await env.DB.prepare("DELETE FROM ads_actions").run();
});

test("광고 계정 전용 네이버 키: 잠가 저장 · 다른 비밀로는 못 엶 · 적용할 때 그 키를 씀 · 연동 API 로만 꺼냄", async () => {
  const N = await import("../src/naverAds.js");
  const e = { ...env, SESSION_SECRET: env.SESSION_SECRET || "s".repeat(40) };
  const sealed = await N.sealCreds(e, { apiKey: "acct-key-1234", secret: "acct-secret-5678" }, "5007");
  assert.ok(sealed.startsWith("v2.") && !sealed.includes("acct-key"));
  assert.deepEqual(await N.openCreds(e, sealed, "5007"), { apiKey: "acct-key-1234", secret: "acct-secret-5678" });
  assert.equal(await N.openCreds({ SESSION_SECRET: "other".repeat(10) }, sealed, "5007"), null);
  assert.equal(await N.openCreds(e, sealed, "9999"), null);              // 다른 고객 줄로 옮기면 안 열림
  await A.syncClients(e.DB, [{ id: "5007", name: "own-key" }]);
  await D.run(e.DB, "UPDATE ads_clients SET enabled=1, naver_creds=? WHERE customer_id='5007'", sealed);
  const c = await A.getClient(e.DB, "5007");
  // 대행사 키(env) 없이도 그 계정 키로 적용
  const store = { "nkw-k": { nccKeywordId: "nkw-k", bidAmt: 1000, useGroupBidAmt: false } };
  const seen = [];
  const m = naverMock(store);
  const fetchImpl = (u, init) => { seen.push(init.headers["X-API-KEY"]); return m.fn(u, init); };
  const rep = { generatedAt: new Date().toISOString(), totals: {}, settings: { step: 0.2 }, period: { since: "2026-11-20", until: "2026-11-29", days: 10 },
    items: [{ id: "nkw-k", name: "k", campaign: "c", verdict: "감액", cost: 1, clk: 1 }] };
  const noAgency = { ...e, NAVER_ADS_API_KEY: "", NAVER_ADS_SECRET: "" };
  const r = await A.applyAction(noAgency, e.DB, c, { itemId: "nkw-k", op: "bid_down", preview: true }, rep, { fetchImpl });
  assert.equal(r.preview, true, JSON.stringify(r));
  assert.ok(seen.length && seen.every((k) => k === "acct-key-1234"));
  await env.DB.prepare("DELETE FROM ads_actions").run();
});

test("준비 상태: 고객마다 어디서 막혔는지", () => {
  const blank = A.readinessOf({ margin: 25, managed: 0 });
  assert.equal(blank.done, 0);
  assert.equal(blank.total, 6);
  // 메일을 일부러 꺼 둔 고객: 메일은 할 일이 아님 · 멈추면 알려 줌 · 시작 전후 비교는 자동 운영을 켠 날부터
  const quiet = { naver_creds: "v2.x", margin: 30, margin_confirmed: 1, enabled: 0, managed: 1, last_at: "2026-11-30", last_mode: "profit", last_tracking: JSON.stringify({ status: "ok" }), autopilot: 1 };
  assert.deepEqual(A.readinessOf(quiet).steps.filter((s) => !s.ok), []);
  const at = Date.parse("2026-12-10T00:00:00Z");
  assert.ok(A.risksOf(quiet, null, at, "2026-12-10").some((x) => x.key === "stale"));
  assert.ok(!A.risksOf({ ...quiet, managed: 0 }, null, at, "2026-12-10").some((x) => x.key === "stale"));
  assert.equal(A.clientOut({ ...quiet, autopilot_on_at: "2026-12-05" }).startedAt, "2026-12-05");
  assert.equal(A.clientOut({ ...quiet, autopilot_on_at: "2026-12-05", started_at: "2026-10-01" }).startedAt, "2026-10-01");
  assert.equal(A.clientOut({ ...quiet, autopilot: 0, autopilot_on_at: "2026-12-05" }).startedAt, "");
  const ready = A.readinessOf({ naver_creds: "v2.x", margin: 30, margin_confirmed: 1, email: "a@b.c", enabled: 1, last_at: "2026-11-30", last_mode: "profit",
    last_tracking: JSON.stringify({ status: "ok" }), autopilot: 1 });
  assert.equal(ready.done, 7);
  assert.equal(A.readinessOf({ margin: 25 }, true).steps.find((s) => s.key === "key").ok, true);   // 대행사 키로도 됨
  assert.equal(A.readinessOf({ margin: 30 }).steps.find((s) => s.key === "margin").ok, false);   // 숫자만 바뀌고 확인 안 했으면 아직
  assert.equal(A.readinessOf({ last_at: "x", last_mode: "efficiency" }).steps.find((s) => s.key === "track").ok, false);
});

test("연결 점검: 대행사 키 · 고객별 계정 · 연동 키 · 자동 실행을 읽기만 하고 결과를 남김 (키 값은 안 적음)", async () => {
  await A.syncClients(env.DB, [{ id: "5020", name: "점검고객" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1 WHERE customer_id='5020'");
  const calls = [];
  const ok = async (u, init) => {
    calls.push({ path: new URL(String(u)).pathname, m: init.method });
    const p = new URL(String(u)).pathname;
    const data = p === "/customer-links" ? [{ clientCustomerId: "5020" }, { clientCustomerId: "5021" }] : [{ nccCampaignId: "cmp-1", status: "ELIGIBLE" }];
    return { ok: true, status: 200, json: async () => data };
  };
  const e = { ...envKeys, NAVER_ADS_API_KEY: "agency-key-abc123", NAVER_ADS_SECRET: "agency-secret-xyz789", NAVER_ADS_CUSTOMER_ID: "999" };
  const r = await A.connectionCheck(e, env.DB, { fetchImpl: ok });
  const by = Object.fromEntries(r.rows.map((x) => [x.label, x]));
  assert.equal(by["대행사 네이버 키"].s, "ok");
  assert.match(by["대행사 네이버 키"].msg, /2곳/);
  assert.equal(by["점검고객 광고 계정"].s, "ok");
  assert.ok(calls.every((c) => c.m === "GET"));                                  // 읽기만
  assert.ok(!/agency-(key|secret)/.test(JSON.stringify(r)));                       // 결과에 키 값 없음
  assert.ok(JSON.parse(await D.getSetting(env.DB, A.CONNCHECK_KEY)).rows.length);     // 콘솔에 보여 줄 결과 저장
  // 키가 틀리면 고칠 방법과 함께 ❌
  const denied = async () => ({ ok: false, status: 401, json: async () => ({}) });
  const r2 = await A.connectionCheck(e, env.DB, { fetchImpl: denied });
  const agency = r2.rows.find((x) => x.label === "대행사 네이버 키");
  assert.equal(agency.s, "fail");
  assert.match(agency.msg, /키가 틀렸거나/);
  // 키가 아예 없으면
  const r3 = await A.connectionCheck({ ...env }, env.DB, { fetchImpl: ok });
  assert.ok(r3.rows.some((x) => x.s === "fail" && /키/.test(x.label)));
});

test("광고비 안전 한도: 자동 운영은 계정 하루 광고비를 한 주에 ±한도 넘게 바꾸지 않음 · 하루 상한 위로 안 늘림", async () => {
  await env.DB.prepare("DELETE FROM ads_actions").run();
  const day = 86400000;
  assert.equal(Math.round(A.estimateSpendDelta("bid_up", 10000, 1000, 1300)), 3000);
  assert.equal(A.estimateSpendDelta("off", 10000), -10000);
  assert.equal(A.estimateSpendDelta("budget_up", 0, 50000, 60000), 10000);
  await A.syncClients(env.DB, [{ id: "5030", name: "한도" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01', spend_guard=10 WHERE customer_id='5030'");
  let c = await A.getClient(env.DB, "5030");
  // 계정 하루 광고비 = 2,800,000 / 28 = 100,000원 → 한도 ±10% = 하루 10,000원
  const items = [1, 2, 3, 4].map((i) => ({ id: `nkw-g${i}`, name: `올릴${i}`, verdict: "증액", cost: 700000, clk: 500, suggestedBid: 1300 }));
  const store = Object.fromEntries(items.map((i) => [i.id, { nccKeywordId: i.id, bidAmt: 1000, useGroupBidAmt: false }]));
  const o = { fetchImpl: naverMock(store).fn };
  const rep = { generatedAt: new Date().toISOString(), totals: { cost: 2800000 }, settings: { step: 0.3 }, alerts: [], items,
    period: { since: new Date(Date.now() - 28 * day).toISOString().slice(0, 10), until: new Date().toISOString().slice(0, 10), days: 28 } };
  await A.saveReport(env.DB, "5030", rep, JSON.stringify(rep));
  // 키워드 하나 하루 25,000원 × 30% 올림 = 하루 +7,500원 → 하나는 되고 두 번째(+15,000)부터 한도에 걸림
  const r = await runAP(envKeys, env.DB, c, "bids", o, "2026-12-01");
  assert.equal(r.done.length, 1, JSON.stringify(r));
  assert.ok(r.skipped.some((s) => s.guard && /증가 한도/.test(s.reason)));
  assert.equal(Object.values(store).filter((k) => Number(k.bidAmt) > 1000).length, 1);
  // 다음 날 다시 불러도 이번 주에 쓴 몫(DB 기록)을 기억해 더 늘리지 않음
  const r2 = await runAP(envKeys, env.DB, c, "bids", o, "2026-12-02");
  assert.equal(r2.done.length, 0, JSON.stringify(r2));
  // 하루 광고비 상한: 한도 폭이 넉넉해도 상한 위로는 안 늘림
  await env.DB.prepare("DELETE FROM ads_actions").run();
  await D.run(env.DB, "UPDATE ads_clients SET spend_guard=50, max_daily_cost=105000 WHERE customer_id='5030'");
  c = await A.getClient(env.DB, "5030");
  for (const k of Object.values(store)) k.bidAmt = 1000;
  const r3 = await runAP(envKeys, env.DB, c, "bids", o, "2026-12-01");
  assert.equal(r3.done.length, 0, JSON.stringify(r3));
  assert.ok(r3.skipped.some((s) => /상한/.test(s.reason)));
  // 줄이는 쪽은 주간 한도 없음: 손해 키워드는 한 주에 다 끔 (월요일), 감소 한도가 손해를 붙잡아 이익을 날리던 것
  await env.DB.prepare("DELETE FROM ads_actions").run();
  await D.run(env.DB, "UPDATE ads_clients SET spend_guard=10, max_daily_cost=0 WHERE customer_id='5030'");
  c = await A.getClient(env.DB, "5030");
  const losers = [1, 2, 3].map((i) => ({ id: `nkw-l${i}`, name: `손해${i}`, verdict: "중단 검토", cost: 196000, clk: 300, profit: -196000 }));
  for (const l of losers) store[l.id] = { nccKeywordId: l.id, bidAmt: 900, userLock: false };
  const ok = [{ id: "nkw-ok", name: "좋음", verdict: "유지", cost: 2212000, clk: 2000, profit: 100000 }];
  const rep2 = { ...rep, items: [...losers, ...ok] };
  await A.saveReport(env.DB, "5030", rep2, JSON.stringify(rep2));
  const r4 = await runAP(envKeys, env.DB, c, "bids", o, "2026-11-30");
  assert.equal(r4.done.filter((d) => d.op === "off").length, 3, JSON.stringify(r4));
  assert.ok(!r4.skipped.some((s) => /감소 한도/.test(s.reason)));
  await env.DB.prepare("DELETE FROM ads_actions").run();
});

test("고객 설정 화면: 광고비 한도 · 하루 상한을 고객이 직접 정함", async () => {
  await A.syncClients(env.DB, [{ id: "5031", name: "직접한도" }]);
  const c = await A.getClient(env.DB, "5031");
  assert.equal(Number(c.spend_guard), 15);                 // 기본 ±15%
  assert.equal(Number(c.max_daily_cost), 0);
});

test("자동 운영이 쉬는 때: 마진 확인 전 · 시작 2주(손해 줄이기만) · 설날·추석 앞뒤 (되돌리기는 예외) · 업체명 키워드는 안 끔", async () => {
  await A.syncClients(env.DB, [{ id: "5040", name: "유어팀" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, margin_confirmed=0, autopilot_on_at='2026-01-01' WHERE customer_id='5040'");
  const rep = { generatedAt: new Date().toISOString(), totals: {}, alerts: [], items: [], period: { since: "2026-11-01", until: "2026-11-29", days: 28 } };
  await A.saveReport(env.DB, "5040", rep, JSON.stringify(rep));
  let c = await A.getClient(env.DB, "5040");
  assert.match((await runAP(envKeys, env.DB, c, "bids", {}, "2026-11-30")).skipped, /마진율 확인 필요/);
  // 마진이 필요 없는 일(제외 키워드 · 지는 문구 끄기 · 되돌리기)은 마진 확인 전에도 함 (예전엔 8가지가 모두 멈췄음)
  assert.doesNotMatch(String((await runAP(envKeys, env.DB, c, "negatives", {}, "2026-11-30")).skipped || ""), /마진율/);
  assert.doesNotMatch(String((await runAP(envKeys, env.DB, c, "abtest", {}, "2026-11-30")).skipped || ""), /마진율/);
  // 자동 운영을 켠 지 2주 안에는 '손해 줄이기만', 입찰가 · 되돌리기는 돌고, 새 키워드 · 새 문구는 쉼 (켠 날부터 셈)
  await D.run(env.DB, "UPDATE ads_clients SET margin_confirmed=1, autopilot_plus=1, started_at='2026-01-01', autopilot_on_at='2026-11-25' WHERE customer_id='5040'");
  c = await A.getClient(env.DB, "5040");
  assert.doesNotMatch(String((await runAP(envKeys, env.DB, c, "bids", {}, "2026-11-30")).skipped || ""), /손해 줄이기만/);
  assert.doesNotMatch(String((await runAP(envKeys, env.DB, c, "undo", {}, "2026-11-30")).skipped || ""), /손해 줄이기만/);
  assert.match((await runAP(envKeys, env.DB, c, "expand", {}, "2026-11-30")).skipped, /손해 줄이기만/);
  assert.match((await runAP(envKeys, env.DB, c, "copy", {}, "2026-11-30")).skipped, /손해 줄이기만/);
  // 2주가 지나면 새 키워드도 (리포트가 비어 할 일은 없음)
  assert.ok(!String((await runAP(envKeys, env.DB, c, "expand", {}, "2026-12-10")).skipped || "").includes("손해 줄이기만"));
  await D.run(env.DB, "UPDATE ads_clients SET autopilot_plus=0 WHERE customer_id='5040'");
  // 설날 · 추석 앞뒤
  assert.equal(A.holidayFreeze("2027-09-15"), "추석");
  assert.equal(A.holidayFreeze("2027-09-12"), "추석");        // 이틀 전부터
  assert.equal(A.holidayFreeze("2027-09-20"), "추석");        // 나흘 뒤까지
  assert.equal(A.holidayFreeze("2027-09-25"), "");
  await D.run(env.DB, "UPDATE ads_clients SET autopilot_on_at='2026-01-01' WHERE customer_id='5040'");
  c = await A.getClient(env.DB, "5040");
  assert.match((await runAP({ ...envKeys, IGNORE_HOLIDAY_TODAY: "" }, env.DB, c, "bids", {}, "2027-02-07")).skipped, /설날/);
  // 업체명 키워드는 손해로 판정돼도 자동으로 끄지 않음
  assert.equal(A.isBrandKeyword("유어팀 텀블러", c), true);
  assert.equal(A.isBrandKeyword("텀블러", c), false);
  const shop = { ...rep, mode: "profit", items: [
    { id: "nkw-brand", name: "유어팀 텀블러", verdict: "중단 검토", cost: 1000, clk: 30, profit: -1000 },
    { id: "nkw-x", name: "싼 텀블러", verdict: "중단 검토", cost: 1000, clk: 30, profit: -900 },
    { id: "nkw-ok", name: "좋음", verdict: "유지", cost: 9000, clk: 300, profit: 5000 }] };
  assert.deepEqual(A.stopPlan(shop, c).plan.map((p) => p.itemId), ["nkw-x"]);
});

test("독립 검토 반영: 업체명 형식 · 연휴 뒤 4주 · 새 키워드도 광고비 한도 · 켠 날 기록 없으면 손해 줄이기만", async () => {
  // 업체명: (주) · 지점명 · 줄임
  assert.equal(A.isBrandKeyword("유어팀", { name: "(주)유어팀" }), true);
  assert.equal(A.isBrandKeyword("유어팀 가격", { name: "유어팀 강남점" }), true);
  assert.equal(A.isBrandKeyword("ur team 후기", { name: "UR Team" }), true);
  assert.equal(A.isBrandKeyword("원목침대", { name: "(주)유어팀" }), false);
  // 연휴 뒤 4주: 끄기 · 되돌리기 쉼 (입찰가는 계속)
  assert.equal(A.holidayFreeze("2026-10-01"), "");
  assert.equal(A.holidayTail("2026-10-01"), "추석");
  assert.equal(A.holidayTail("2026-10-30"), "");
  await A.syncClients(env.DB, [{ id: "5050", name: "검토" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01', spend_guard=10, max_daily_cost=0 WHERE customer_id='5050'");
  let c = await A.getClient(env.DB, "5050");
  const day = 86400000;
  const rep = { generatedAt: new Date().toISOString(), totals: { cost: 280000 }, settings: { step: 0.2 }, alerts: [], items: [], mode: "profit",
    period: { since: new Date(Date.now() - 28 * day).toISOString().slice(0, 10), until: new Date().toISOString().slice(0, 10), days: 28 } };
  await A.saveReport(env.DB, "5050", rep, JSON.stringify(rep));
  assert.match((await runAP(envKeys, env.DB, c, "undo", {}, "2026-10-01")).skipped, /추석 뒤 4주/);
  // 새 키워드 등록도 광고비 증가로 셈: 하루 10,000원 계정 · 한도 10% = 하루 1,000원 → 하루 1,000원짜리 하나만
  await D.run(env.DB, "UPDATE ads_clients SET autopilot_plus=1 WHERE customer_id='5050'");
  c = await A.getClient(env.DB, "5050");
  const g = await A.spendGuard(env.DB, c, { ...rep, positiveKeywords: [{ term: "a", adgroupId: "grp-1", cost: 0 }, { term: "b", adgroupId: "grp-1", cost: 0 }] });
  const first = g.check("pos:grp-1|a", "add_keyword", { before: "", after: "a" });
  assert.equal(first.ok, true); g.commit(first.d);
  assert.equal(g.check("pos:grp-1|b", "add_keyword", { before: "", after: "b" }).ok, false);
  // 켠 뒤 2주: 광고비를 늘리는 조치는 막고 줄이는 조치는 함
  const gw = await A.spendGuard(env.DB, c, { ...rep, positiveKeywords: [{ term: "a", adgroupId: "grp-1", cost: 0 }] }, { warm: true });
  const wUp = gw.check("pos:grp-1|a", "add_keyword", { before: "", after: "a" });
  assert.equal(wUp.ok, false); assert.match(wUp.reason, /손해 줄이기만/);
  assert.equal(gw.check("nkw-x", "bid_down", { before: 1000, after: 800 }).ok, true);
  // 켠 날 기록이 없으면(옛 자료) 아직 켠 직후로 보고 '손해 줄이기만'
  await D.run(env.DB, "UPDATE ads_clients SET autopilot_on_at='' WHERE customer_id='5050'");
  c = await A.getClient(env.DB, "5050");
  assert.match((await runAP(envKeys, env.DB, c, "expand", {}, "2026-12-10")).skipped, /손해 줄이기만/);
});

test("실험 대조군: 판정이 바뀌어 표시가 사라져도 · 표가 잘려 빠져도 끝까지 손대지 않음", async () => {
  await env.DB.prepare("DELETE FROM ads_actions").run();
  const day = 86400000;
  await A.syncClients(env.DB, [{ id: "5060", name: "실험" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01', experiment=1 WHERE customer_id='5060'");
  const c = await A.getClient(env.DB, "5060");
  // 실험 시작 때 저장된 대조군: nkw-ctl
  await D.run(env.DB, "INSERT INTO ads_experiments (customer_id, started_at, snapshot_json, status) VALUES ('5060','2026-11-01',?, 'running')",
    JSON.stringify({ test: { "nkw-t": { profit: 0, cost: 1 } }, control: { "nkw-ctl": { profit: 0, cost: 1 } } }));
  const store = { "nkw-ctl": { nccKeywordId: "nkw-ctl", bidAmt: 900, userLock: false }, "nkw-x": { nccKeywordId: "nkw-x", bidAmt: 900, userLock: false },
                  "grp-hidden": { nccAdgroupId: "grp-hidden", bidAmt: 900 } };
  const o = { fetchImpl: naverMock(store).fn };
  // 지금 리포트: 대조군 키워드가 '중단 검토'로 바뀌어 experiment 표시가 없음 + 표에 없는 대조군(엔진이 따로 보낸 목록)
  const rep = { generatedAt: new Date().toISOString(), totals: {}, settings: { step: 0.2 }, alerts: [], mode: "profit",
    period: { since: new Date(Date.now() - 28 * day).toISOString().slice(0, 10), until: new Date().toISOString().slice(0, 10), days: 28 },
    items: [{ id: "nkw-ctl", name: "대조였음", verdict: "중단 검토", cost: 1000, clk: 30, profit: -1000 },
            { id: "nkw-x", name: "손해", verdict: "중단 검토", cost: 1000, clk: 30, profit: -900 },
            { id: "nkw-ok", name: "좋음", verdict: "유지", cost: 9000, clk: 300, profit: 5000 }],
    experimentControl: [{ id: "nkw-small", adgroupId: "grp-hidden", campaignId: "cmp-h" }],
    negativeKeywords: [{ term: "그룹 무료", adgroupId: "grp-hidden", campaign: "c", cost: 100, clk: 2, kind: "junk" }] };
  await A.saveReport(env.DB, "5060", rep, JSON.stringify(rep));
  const r = await runAP(envKeys, env.DB, c, "bids", o, "2026-11-30");
  assert.ok(!store["nkw-ctl"].userLock, JSON.stringify(r));          // 실험 시작 때의 대조군은 끄지 않음
  assert.ok(store["nkw-x"].userLock);
  const n = await runAP(envKeys, env.DB, c, "negatives", o, "2026-11-30");
  assert.equal(n.done.length, 0, JSON.stringify(n));                  // 표에 없는 대조군의 광고그룹엔 제외 키워드도 안 넣음
  await env.DB.prepare("DELETE FROM ads_experiments WHERE customer_id='5060'").run();
  await env.DB.prepare("DELETE FROM ads_actions").run();
});

test("2차 독립 검토 반영: 새 키워드 하루 광고비 · 광고비 모를 땐 안 늘림 · 연휴엔 되돌리기도 쉼 · 명절표 · 마진 바뀌면 다시 확인", async () => {
  // 검색어 후보: 3일치 광고비 ÷ 3 (28일로 나누던 것) · AI 제안: 검색수로 어림한 estDaily
  const rep = { period: { days: 28 }, positiveKeywords: [{ term: "a", adgroupId: "g", cost: 30000, costDays: 3 }, { term: "b", adgroupId: "g", cost: 0, estDaily: 4200, source: "ai" }] };
  assert.equal(A.newKeywordDaily(rep, "pos:g|a"), 10000);
  assert.equal(A.newKeywordDaily(rep, "pos:g|b"), 4200);
  // 계정 하루 광고비를 모르면 늘리는 조치는 하지 않음
  await A.syncClients(env.DB, [{ id: "5070", name: "모름" }]);
  const c0 = await A.getClient(env.DB, "5070");
  const g = await A.spendGuard(env.DB, c0, { totals: {}, period: {}, positiveKeywords: rep.positiveKeywords });
  assert.equal(g.check("pos:g|a", "add_keyword", {}).ok, false);
  // 연휴 앞뒤엔 되돌리기도 쉼
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5070'");
  const r0 = { generatedAt: new Date().toISOString(), totals: {}, alerts: [], items: [], period: { since: "2026-09-01", until: "2026-09-24", days: 24 } };
  await A.saveReport(env.DB, "5070", r0, JSON.stringify(r0));
  assert.match((await runAP(envKeys, env.DB, await A.getClient(env.DB, "5070"), "undo", {}, "2026-09-25")).skipped, /추석/);
  // 명절표는 내년까지 덮고 있어야 함, 이 검사가 실패하면 HOLIDAY_TABLE 에 다음 해 설날 · 추석을 넣을 때
  assert.ok(A.HOLIDAY_TABLE_LAST_YEAR >= new Date().getFullYear() + 1, "설날 · 추석 날짜표에 내년 날짜를 넣어 주세요");
  // 마진 숫자를 바꾸면 '확인함'이 체크돼 있어도 다시 받아야 함
  const prev = { margin: 25, margin_confirmed: 1 };
  assert.equal(A.normalizeSettings({ margin: "25", margin_confirmed: "1" }, prev).marginConfirmed, true);
  assert.equal(A.normalizeSettings({ margin: "30", margin_confirmed: "1" }, prev).marginConfirmed, false);
  assert.equal(A.normalizeSettings({ margin: "30", margin_confirmed: "1", margin_reconfirm: "1" }, prev).marginConfirmed, true);
});


test("자동 운영은 같은 날 같은 일을 두 번 하지 않음 (예비 실행 · 다시 보내기) · 입찰가만 하루 6번까지", async () => {
  await env.DB.prepare("DELETE FROM ads_limits WHERE k LIKE 'autoday:%'").run();
  await A.syncClients(env.DB, [{ id: "5080", name: "하루한번" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5080'");
  const c = await A.getClient(env.DB, "5080");
  const day = 86400000;
  const rep = { generatedAt: new Date().toISOString(), totals: { cost: 100000 }, alerts: [], items: [],
    period: { since: new Date(Date.now() - 10 * day).toISOString().slice(0, 10), until: new Date().toISOString().slice(0, 10), days: 10 } };
  await A.saveReport(env.DB, "5080", rep, JSON.stringify(rep));
  const blocked = (r) => typeof r.skipped === "string";     // 멈춘 이유는 글자로, 해 본 일 중 건너뛴 건 목록으로 옴
  assert.ok(!blocked(await A.autopilotRun(envKeys, env.DB, c, "abtest", {}, "2026-12-02")));
  assert.match((await A.autopilotRun(envKeys, env.DB, c, "abtest", {}, "2026-12-02")).skipped, /오늘 이미/);
  assert.ok(!blocked(await A.autopilotRun(envKeys, env.DB, c, "abtest", {}, "2026-12-03")));     // 다음 날은 다시
  for (let i = 0; i < 6; i++) assert.ok(!blocked(await A.autopilotRun(envKeys, env.DB, c, "bids", {}, "2026-12-02")));
  assert.match((await A.autopilotRun(envKeys, env.DB, c, "bids", {}, "2026-12-02")).skipped, /오늘 이미/);
});

test("3차 독립 검토 반영: 새 키워드 몫을 다음 실행도 기억 · 구매 자료 못 받은 날은 안 늘림 · 대조군 광고그룹은 되돌리기도 안 함", async () => {
  await env.DB.prepare("DELETE FROM ads_actions").run();
  await A.syncClients(env.DB, [{ id: "5090", name: "3차" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01', conv_basis='purchase' WHERE customer_id='5090'");
  const c = await A.getClient(env.DB, "5090");
  // 이번 주에 새 키워드 하나(하루 12,000원 어림)를 넣은 기록 → 다음 실행의 한도 계산도 12,000원으로
  await D.run(env.DB, `INSERT INTO ads_actions (customer_id, platform, item_id, item_name, action, done_at, before_json, by_who, op, applied, apply_json)
    VALUES ('5090','naver','pos:g|a','a','키워드 등록',?,'{}','auto','add_keyword',1,?)`, new Date().toISOString(), JSON.stringify({ estDaily: 12000 }));
  const rep = { totals: { cost: 1000000 }, period: { days: 10 }, settings: {}, convBasis: { basis: "purchase" } };
  assert.equal(Math.round((await A.spendGuard(env.DB, c, rep)).used.up), 12000);
  // '구매만'인데 오늘 리포트가 '모든 전환'으로 계산됨 → 늘리는 조치는 안 함, 줄이는 쪽은 됨
  const g = await A.spendGuard(env.DB, c, { ...rep, convBasis: { basis: "all", fallback: "failed" }, items: [{ id: "nkw-1", cost: 100000 }] });
  assert.equal(g.check("nkw-1", "bid_up", { before: 1000, after: 1100 }).ok, false);
  assert.equal(g.check("nkw-1", "bid_down", { before: 1000, after: 900 }).ok, true);
  // 계정에 구매 전환이 원래 없어 '모든 전환'인 날(nodata)은 막지 않음
  const g2 = await A.spendGuard(env.DB, c, { ...rep, convBasis: { basis: "all", fallback: "nodata" }, items: [{ id: "nkw-1", cost: 100000 }] });
  assert.equal(g2.check("nkw-1", "bid_up", { before: 1000, after: 1100 }).ok, true);
  await env.DB.prepare("DELETE FROM ads_actions").run();
});

test("실행 계획표: 어제와 같은 제안은 처음 나온 날을 이어 받아 '며칠째 대기'를 센다", async () => {
  await A.syncClients(env.DB, [{ id: "5004", name: "y" }]);
  const day1 = { generatedAt: "2026-11-25T08:00+09:00", totals: {}, plan: [{ id: "neg", title: "제외", firstSeen: "2026-11-25" }] };
  await A.saveReport(env.DB, "5004", day1, JSON.stringify(day1));
  const day2 = { generatedAt: "2026-11-30T08:00+09:00", totals: {},
    plan: [{ id: "neg", title: "제외", firstSeen: "2026-11-30" }, { id: "down:k", title: "새 제안", firstSeen: "2026-11-30" }] };
  const carried = await A.saveReport(env.DB, "5004", day2, JSON.stringify(day2));
  assert.deepEqual(carried, { neg: { firstSeen: "2026-11-25", pendingDays: 5 }, "down:k": { firstSeen: "2026-11-30", pendingDays: 0 } });
  const row = await D.first(env.DB, "SELECT json FROM ads_reports WHERE customer_id='5004'");
  assert.equal(JSON.parse(row.json).plan[0].pendingDays, 5);          // 저장본에도 이어 붙임 (대시보드가 그대로 보여 줌)
  assert.equal(A.carryPlan("{bad json", { plan: [] }), null);
});

test("기기 입찰 가중치: 계획표에 실린 광고그룹만 · 낮추기만 · 30% 안 · 되돌리기", async () => {
  await env.DB.prepare("DELETE FROM ads_actions").run();
  const c = await A.getClient(env.DB, "5001");
  const store = { "grp-w1": { nccAdgroupId: "grp-w1", name: "큰그룹", pcNetworkBidWeight: 100, mobileNetworkBidWeight: 100 } };
  const mock = naverMock(store);
  const o = { fetchImpl: mock.fn };
  const rep = { ...report(), plan: [{ id: "cpc:device:PC", title: "PC 낮추기", apply: [{ op: "device_weight", id: "dev:grp-w1|PC|70", label: "적용" }] }] };
  const pv = await A.applyAction(envKeys, env.DB, c, { itemId: "dev:grp-w1|PC|70", op: "device_weight", preview: true }, rep, o);
  assert.equal(pv.after, 70);
  assert.match(pv.label, /PC 입찰 가중치 100% → 70%/);
  assert.match((await A.applyAction(envKeys, env.DB, c, { itemId: "dev:grp-x|PC|70", op: "device_weight", preview: true }, rep, o)).error, /리포트에 없는/);
  const r = await A.applyAction(envKeys, env.DB, c, { itemId: "dev:grp-w1|PC|70", op: "device_weight", expected: "70" }, rep, o);
  assert.equal(r.ok, true);
  const put = mock.calls.find((x) => x.m === "PUT");
  assert.equal(put.path, "/ncc/adgroups/grp-w1");
  assert.equal(store["grp-w1"].pcNetworkBidWeight, 70);
  assert.equal(store["grp-w1"].mobileNetworkBidWeight, 100);          // 다른 기기는 그대로
  const [a] = await A.listActions(env.DB, "5001");
  assert.equal(a.item_id, "dev:grp-w1|PC");                           // 비율을 뺀 id 로 잠금 · 되돌리기
  // 비율이 바뀐 제안(80%)이어도 같은 광고그룹 · 기기는 28일 쉼 (계속 내려가지 않게)
  const rep80 = { ...rep, plan: [{ id: "x", apply: [{ op: "device_weight", id: "dev:grp-w1|PC|80" }] }] };
  assert.match((await A.applyAction(envKeys, env.DB, c, { itemId: "dev:grp-w1|PC|80", op: "device_weight", preview: true }, rep80, o)).error, /7일|28일/);
  const eff = A.actionEffect({ ...a, done_at: new Date(Date.now() - 60 * 86400000).toISOString() }, { period: { since: new Date().toISOString().slice(0, 10), days: 28 } });
  assert.equal(eff.unmeasured, true);                                  // '리포트에 없음, 꺼진 것으로 봄'이 아님
  assert.equal((await A.undoAction(envKeys, env.DB, c, a.id, o)).ok, true);
  assert.equal(store["grp-w1"].pcNetworkBidWeight, 100);
  // 목표 가중치, 이미 목표 이하면 바꾸지 않음
  await env.DB.prepare("DELETE FROM ads_actions").run();
  store["grp-w1"].pcNetworkBidWeight = 60;
  assert.match((await A.applyAction(envKeys, env.DB, c, { itemId: "dev:grp-w1|PC|70", op: "device_weight", preview: true }, rep, o)).error, /목표\(70%\) 이하/);
  await env.DB.prepare("DELETE FROM ads_actions").run();
});

// ---- 돈 안전 점검(독립 검토) 반영 ----
test("기록을 먼저 남기고 네이버를 바꾼다: 기록 실패면 안 바꾸고 · 네이버가 거절하면 기록을 지움", async () => {
  await env.DB.prepare("DELETE FROM ads_actions").run();
  const c = await A.getClient(env.DB, "5001");
  const store = { "nkw-s1": { nccKeywordId: "nkw-s1", bidAmt: 1000, useGroupBidAmt: false } };
  const rep = { ...report(), items: [{ id: "nkw-s1", name: "s", campaign: "c", verdict: "증액", cost: 1, clk: 1, suggestedBid: 1300 }] };
  // ① 네이버가 거절 → 기록이 남지 않아 7일 잠금도 안 걸림
  const reject = { fetchImpl: async (u, init) => init.method === "GET" ? { ok: true, status: 200, json: async () => ({ ...store["nkw-s1"] }) }
    : { ok: false, status: 400, json: async () => ({ title: "거절" }) } };
  const r1 = await A.applyAction(envKeys, env.DB, c, { itemId: "nkw-s1", op: "bid_up", expected: "1300" }, rep, reject);
  assert.equal(r1.ok, undefined);
  assert.equal((await A.listActions(env.DB, "5001")).length, 0);
  // ② 기록 단계가 실패 → 네이버 PUT 을 아예 부르지 않음
  const mock = naverMock(store);
  const realPrepare = env.DB.prepare.bind(env.DB);
  env.DB.prepare = (sql) => (/^\s*INSERT INTO ads_actions/.test(sql) ? { bind: () => ({ first: async () => { throw new Error("D1 down"); }, run: async () => { throw new Error("D1 down"); } }) } : realPrepare(sql));
  try {
    const r2 = await A.applyAction(envKeys, env.DB, c, { itemId: "nkw-s1", op: "bid_up", expected: "1300" }, rep, { fetchImpl: mock.fn });
    assert.match(r2.error, /기록을 남기지 못해/);
  } finally { env.DB.prepare = realPrepare; }
  assert.equal(mock.calls.filter((x) => x.m === "PUT").length, 0);
  assert.equal(store["nkw-s1"].bidAmt, 1000);
});

test("그룹 입찰가를 바꾼 광고그룹의 그룹 입찰가를 따르는 키워드는 7일 쉼 (같은 날 +30% 두 번 → +69% 방지)", async () => {
  await env.DB.prepare("DELETE FROM ads_actions").run();
  const c = await A.getClient(env.DB, "5001");
  const store = { "grp-gg": { nccAdgroupId: "grp-gg", bidAmt: 1000 }, "nkw-gk": { nccKeywordId: "nkw-gk", nccAdgroupId: "grp-gg", bidAmt: 0, useGroupBidAmt: true } };
  const o = { fetchImpl: naverMock(store).fn };
  const rep = { ...report(), items: [{ id: "grp-gg", name: "그룹", campaign: "c", verdict: "증액", cost: 1, clk: 1 },
    { id: "nkw-gk", name: "키", campaign: "c", verdict: "증액", cost: 1, clk: 1 }] };
  const pv = await A.applyAction(envKeys, env.DB, c, { itemId: "grp-gg", op: "bid_up", preview: true }, rep, o);
  assert.equal((await A.applyAction(envKeys, env.DB, c, { itemId: "grp-gg", op: "bid_up", expected: String(pv.after) }, rep, o)).ok, true);
  assert.match((await A.applyAction(envKeys, env.DB, c, { itemId: "nkw-gk", op: "bid_up", preview: true }, rep, o)).error, /광고그룹 입찰가를 최근 7일/);
  await env.DB.prepare("DELETE FROM ads_actions").run();
});

test("같은 고객의 자동 운영은 동시에 하나만 · 하루 상한은 최근 7일 실제 광고비로 · 전체 멈춤은 도중에도", async () => {
  await env.DB.prepare("DELETE FROM ads_actions").run();
  const day = 86400000;
  await A.syncClients(env.DB, [{ id: "5040", name: "안전" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01', spend_guard=50, max_daily_cost=0 WHERE customer_id='5040'");
  let c = await A.getClient(env.DB, "5040");
  const items = [1, 2].map((i) => ({ id: `nkw-z${i}`, name: `z${i}`, verdict: "증액", cost: 280000, clk: 500, suggestedBid: 1300 }));
  const store = Object.fromEntries(items.map((i) => [i.id, { nccKeywordId: i.id, bidAmt: 1000, useGroupBidAmt: false }]));
  const o = { fetchImpl: naverMock(store).fn };
  const rep = { generatedAt: new Date().toISOString(), totals: { cost: 2800000 }, settings: { step: 0.3, vat: true }, alerts: [], items,
    period: { since: new Date(Date.now() - 28 * day).toISOString().slice(0, 10), until: new Date().toISOString().slice(0, 10), days: 28 } };
  await A.saveReport(env.DB, "5040", rep, JSON.stringify(rep));
  // ① 다른 실행이 잡고 있으면 건너뜀
  await D.run(env.DB, "INSERT INTO ads_limits (k, day, n) VALUES ('autorun:5040', ?, 1)", new Date().toISOString());
  assert.match((await runAP(envKeys, env.DB, c, "bids", o, "2026-12-01")).skipped, /지금 돌고 있음/);
  await D.run(env.DB, "DELETE FROM ads_limits WHERE k='autorun:5040'");
  // ② 리포트 평균은 100,000원/일(+3,000원이면 103,000원, 상한 안)이지만 최근 7일 실제가 107,000원 → 상한 109,000원을 넘음
  for (let i = 0; i < 7; i++) await D.run(env.DB, "INSERT INTO ads_history (customer_id, date, cost, profit) VALUES ('5040', ?, 107000, 0) ON CONFLICT(customer_id, date) DO UPDATE SET cost=excluded.cost",
    new Date(Date.now() - i * day).toISOString().slice(0, 10));
  await D.run(env.DB, "UPDATE ads_clients SET max_daily_cost=109000 WHERE customer_id='5040'");
  c = await A.getClient(env.DB, "5040");
  const r = await runAP(envKeys, env.DB, c, "bids", o, "2026-12-01");
  assert.equal(r.done.length, 0, JSON.stringify(r));
  assert.ok(r.skipped.some((s) => /상한/.test(s.reason)));
  // ③ 전체 멈춤: 실제 적용 직전에 다시 확인
  await D.setSetting(env.DB, A.AUTOPILOT_PAUSE_KEY, "1");
  const r4 = await A.applyAction(envKeys, env.DB, c, { itemId: "nkw-z1", op: "bid_up", expected: "1300" }, rep, { ...o, by: "auto" });
  assert.match(r4.error, /전체 멈춤/);
  await D.setSetting(env.DB, A.AUTOPILOT_PAUSE_KEY, "0");
  await env.DB.prepare("DELETE FROM ads_actions").run();
});

test("자동 운영은 1~2위 밖 업체명 키워드의 입찰가를 내리지 않음", async () => {
  await A.syncClients(env.DB, [{ id: "5041", name: "유어팀" }]);
  const c = await A.getClient(env.DB, "5041");
  const store = { "nkw-br": { nccKeywordId: "nkw-br", bidAmt: 1000, useGroupBidAmt: false } };
  const rep = { ...report(), items: [{ id: "nkw-br", name: "유어팀 텀블러", campaign: "c", verdict: "감액", cost: 1, clk: 1, rank: 3.1, suggestedBid: 700 }] };
  const r = await A.applyAction(envKeys, env.DB, c, { itemId: "nkw-br", op: "bid_down", preview: true }, rep, { fetchImpl: naverMock(store).fn, by: "auto" });
  assert.match(r.error, /업체명 키워드/);
  // 사람이 누르면 그대로 됨 (판단은 사람 몫)
  const r2 = await A.applyAction(envKeys, env.DB, c, { itemId: "nkw-br", op: "bid_down", preview: true }, rep, { fetchImpl: naverMock(store).fn });
  assert.equal(r2.after, 700);
});

test("되돌리기로 광고비가 늘어나는 것도 광고비 한도 · 상한을 지킴", async () => {
  const c = { customer_id: "5042", spend_guard: 10, max_daily_cost: 103000 };
  const rep = { totals: { cost: 2800000 }, settings: { vat: true }, period: { days: 28 } };
  const g = await A.spendGuard(env.DB, c, rep);
  assert.equal(g.checkDelta(-5000).ok, true);                      // 줄어드는 되돌리기는 그대로
  assert.equal(g.checkDelta(2000).ok, true);                       // 102,000 ≤ 103,000
  assert.match(g.checkDelta(5000).reason, /상한/);                 // 105,000 > 103,000
  const g2 = await A.spendGuard(env.DB, { ...c, max_daily_cost: 0 }, rep);
  assert.match(g2.checkDelta(15000).reason, /증가 한도/);          // 주간 +10% = 10,000원
});

test("전수 점검: 아낀 광고비 합계는 되돌린 조치 빼고 · 같은 항목은 한 번 · 표에서 빠진 입찰가 조치는 '못 잼'", async () => {
  const eff = (saved, extra = {}) => ({ measuring: false, saved, ...extra });
  const list = [
    { platform: "naver", itemId: "nkw-1", doneAt: "2026-10-01", effect: eff(210000), undoneAt: "2026-10-10" },   // 되돌림
    { platform: "naver", itemId: "nkw-1", doneAt: "2026-10-12", effect: eff(210000) },                           // 같은 항목 다음 조치
    { platform: "naver", itemId: "nkw-2", doneAt: "2026-10-01", effect: eff(100000) },
    { platform: "naver", itemId: "nkw-2", doneAt: "2026-10-09", effect: eff(100000) },                           // 같은 항목 두 번째, 세지 않음
  ];
  assert.equal(A.totalSaved(list), 310000);
  const a = { op: "bid_down", platform: "naver", item_id: "nkw-gone", done_at: new Date(Date.now() - 40 * 86400000).toISOString(),
    before_json: JSON.stringify({ perDay: { cost: 10000, profit: 0 }, days: 28 }) };
  const e = A.actionEffect(a, { period: { since: new Date().toISOString().slice(0, 10), days: 28 }, items: [] });
  assert.equal(e.unmeasured, true);
  assert.equal(e.saved, 0);
});

test("전수 점검: 네이버 번호가 아닌 값으로는 네이버 주소를 만들지 않음", async () => {
  const { getObject, putObject } = await import("../src/naverAds.js");
  let called = 0;
  const o = { fetchImpl: async () => { called++; return { ok: true, status: 200, json: async () => ({}) }; }, creds: { apiKey: "k", secret: "s" } };
  assert.equal((await getObject({ NAVER_ADS_API_KEY: "k", NAVER_ADS_SECRET: "s" }, "1", "keyword", "nkw-1/../../x", o)).ok, false);
  assert.equal((await putObject({ NAVER_ADS_API_KEY: "k", NAVER_ADS_SECRET: "s" }, "1", "adgroup", { nccAdgroupId: "grp-a?x=1" }, "bidAmt", o)).ok, false);
  assert.equal(called, 0);
});

test("마진율을 몰라요: 기준선(시작 전 성과)이 잡히면 자동 운영이 시작되고, 마진을 확인하면 기준선은 쓰지 않음", async () => {
  await A.syncClients(env.DB, [{ id: "5095", name: "기준선" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, margin_confirmed=0, margin_unknown=1, autopilot_on_at='2026-01-01' WHERE customer_id='5095'");
  let c = await A.getClient(env.DB, "5095");
  // 리포트가 아직 없으면 기준선을 못 잡아 쉼
  assert.match((await runAP(envKeys, env.DB, c, "bids", {}, "2026-11-30")).skipped, /기준선/);
  const rep = { generatedAt: new Date().toISOString(), mode: "profit", alerts: [], items: [], period: { since: "2026-11-02", until: "2026-11-29", days: 28 },
    totals: { cost: 400000, sales: 1200000, real: 1200000, imp: 40000, clk: 800, conv: 20 } };
  await A.saveReport(env.DB, "5095", rep, JSON.stringify(rep));
  c = await A.getClient(env.DB, "5095");
  const b = A.parseBaseline(c.baseline);
  assert.equal(b.roas, 300); assert.equal(b.cpa, 20000); assert.equal(b.cpc, 500); assert.equal(b.ctr, 2); assert.equal(b.cvr, 2.5);
  assert.equal(A.clientOut(c).baselineRoas, 300);
  assert.equal(A.clientOut(c).marginUnknown, true);
  // 기준선이 막 잡힌 날의 리포트는 기본 마진으로 판단한 것, 그 리포트로는 움직이지 않음
  assert.match(String((await runAP(envKeys, env.DB, c, "bids", {}, "2026-11-30")).skipped || ""), /마진율 확인 필요: 매출이 잡히는데/);
  // 다음 실행이 기준선으로 판단한 리포트를 올리면 시작
  const repB = { ...rep, settings: { baselineRoas: 300, marginConfirmed: false } };
  await A.saveReport(env.DB, "5095", repB, JSON.stringify(repB));
  assert.doesNotMatch(String((await runAP(envKeys, env.DB, c, "bids", {}, "2026-11-30")).skipped || ""), /마진율 확인|기준선/);
  // 다음 리포트가 와도 기준선은 그대로 (시작 전 성과로 고정)
  const rep2 = { ...rep, totals: { ...rep.totals, sales: 2000000, real: 2000000 } };
  await A.saveReport(env.DB, "5095", rep2, JSON.stringify(rep2));
  assert.equal(A.parseBaseline((await A.getClient(env.DB, "5095")).baseline).roas, 300);
  // 마진을 확인하면 기준선은 쓰지 않음
  await D.run(env.DB, "UPDATE ads_clients SET margin_confirmed=1 WHERE customer_id='5095'");
  c = await A.getClient(env.DB, "5095");
  assert.equal(A.clientOut(c).baselineRoas, 0);
  assert.equal(A.clientOut(c).marginUnknown, false);
  // 전환 추적이 없는 계정은 클릭 효율로 기준선
  const eff = A.baselineFromReport({ mode: "efficiency", period: { days: 28 }, totals: { cost: 100000, clk: 250, imp: 10000 } });
  // 데이터가 모자라거나(며칠 · 전환 몇 건) 기준선이 말이 안 되면(큰 주문 한 건으로 2000%) 잡지 않음
  assert.equal(A.baselineFromReport({ ...rep, period: { days: 3 } }), null);
  assert.equal(A.baselineFromReport({ ...rep, totals: { ...rep.totals, conv: 2 } }), null);
  assert.equal(A.baselineFromReport({ ...rep, totals: { ...rep.totals, real: 8000000, sales: 8000000 } }), null);
  assert.equal(eff.mode, "efficiency"); assert.equal(eff.cpc, 400); assert.equal(eff.roas, 0); assert.ok(A.parseBaseline(JSON.stringify(eff)));
});

test("첫 고객 점검: 업체명은 상호 전체 · 직접 지정만 (조각 X) · 클릭 100번에 매출 0이면 보호 풂 · 응답 끊긴 적용은 기록을 남겨 다시 안 바꿈", async () => {
  // 상호 조각('인테리어')은 업체명이 아님
  const c1 = { name: "스타라이트 인테리어", naver_name: "" };
  assert.deepEqual(A.brandTerms(c1), ["스타라이트인테리어"]);
  assert.equal(A.isBrandKeyword("강남 인테리어", c1), false);
  assert.equal(A.isBrandKeyword("스타라이트 인테리어 견적", c1), true);
  // 운영사가 직접 지정 · '없음'
  assert.deepEqual(A.brandTerms({ name: "스타라이트", brand_terms: "스타라이트 간판, 스타라이트사인" }), ["스타라이트간판", "스타라이트사인"]);
  assert.equal(A.isBrandKeyword("스타라이트 영화", { name: "스타라이트", brand_terms: "스타라이트 간판" }), false);
  assert.deepEqual(A.brandTerms({ name: "스타라이트", brand_terms: "없음" }), []);
  // 성과로 보호 풂: 클릭 100번 넘게 받고 매출 · 문의 0
  const c2 = { name: "스타라이트" };
  assert.equal(A.isBrandKeyword("스타라이트", c2, { clk: 400, sales: 0 }), false);
  assert.equal(A.isBrandKeyword("스타라이트", c2, { clk: 400, sales: 30000 }), true);
  assert.equal(A.isBrandKeyword("스타라이트", c2, { clk: 40, sales: 0 }), true);
  assert.equal(A.clientOut({ ...c2, customer_id: "1", brand_terms: "없음" }).brandTerms.length, 0);

  // 응답이 끊긴 적용: 기록을 '결과 모름'으로 남겨 7일 잠금 유지
  await env.DB.prepare("DELETE FROM ads_actions").run();
  await A.syncClients(env.DB, [{ id: "5096", name: "끊김" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5096'");
  const c = await A.getClient(env.DB, "5096");
  const day = 86400000;
  const rep = { generatedAt: new Date().toISOString(), totals: { cost: 280000 }, settings: { step: 0.2 }, alerts: [],
    period: { since: new Date(Date.now() - 10 * day).toISOString().slice(0, 10), until: new Date().toISOString().slice(0, 10), days: 10 },
    items: [{ id: "nkw-z1", name: "올릴것", campaign: "c", verdict: "증액", cost: 5000, clk: 50 }] };
  await A.saveReport(env.DB, "5096", rep, JSON.stringify(rep));
  const obj = { nccKeywordId: "nkw-z1", bidAmt: 1000, useGroupBidAmt: false };
  const flaky = async (u, init) => {
    if (init.method === "GET") return { ok: true, status: 200, json: async () => ({ ...obj }) };
    throw new Error("connection reset");     // 보냈지만 응답이 끊김
  };
  const r = await runAP(envKeys, env.DB, c, "bids", { fetchImpl: flaky }, "2026-12-01");
  assert.equal(r.done.length, 0);
  const acts = await A.listActions(env.DB, "5096");
  assert.equal(acts.length, 1, "기록이 남아야 함");
  assert.match(String(acts[0].apply_json), /uncertain/);
  // 다음 실행은 같은 키워드를 다시 바꾸지 않음 (7일 잠금)
  const ok = async (u, init) => ({ ok: true, status: 200, json: async () => (init.method === "GET" ? { ...obj } : JSON.parse(init.body)) });
  const r2 = await runAP(envKeys, env.DB, c, "bids", { fetchImpl: ok }, "2026-12-01");
  assert.equal(r2.done.length, 0, JSON.stringify(r2));
  await env.DB.prepare("DELETE FROM ads_actions").run();
});

test("첫 고객 점검 2차: 업체명 키워드가 있는 광고그룹 입찰가는 자동으로 안 내림 · 운영사 적용도 주간 한도에 셈 · 되돌린 몫은 반대로 셈", async () => {
  await env.DB.prepare("DELETE FROM ads_actions").run();
  await A.syncClients(env.DB, [{ id: "5097", name: "스타라이트" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5097'");
  const c = await A.getClient(env.DB, "5097");
  const day = 86400000;
  const rep = { generatedAt: new Date().toISOString(), totals: { cost: 2800000 }, settings: { step: 0.2 }, alerts: [],
    period: { since: new Date(Date.now() - 28 * day).toISOString().slice(0, 10), until: new Date().toISOString().slice(0, 10), days: 28 },
    items: [{ id: "grp-b", name: "그룹", level: "adgroup", verdict: "감액", cost: 100000, clk: 200 },
            { id: "nkw-br", name: "스타라이트 간판", adgroupId: "grp-b", rank: 3.1, verdict: "유지", cost: 50000, clk: 40, sales: 100000 }] };
  const r = await A.applyAction(envKeys, env.DB, c, { itemId: "grp-b", op: "bid_down", preview: true }, rep, { by: "auto" });
  assert.match(String(r.error), /업체명 키워드/);
  // 운영사가 버튼으로 올린 것도 자동 운영의 주간 증가 한도에 들어감
  await A.saveReport(env.DB, "5097", rep, JSON.stringify(rep));
  await D.run(env.DB, `INSERT INTO ads_actions (customer_id, platform, item_id, item_name, campaign, action, memo, done_at, before_json, by_who, op, applied, apply_json)
    VALUES ('5097','naver','nkw-x','x','c','입찰가 올림','',?,?, 'operator','bid_up',1,?)`, new Date().toISOString(),
    JSON.stringify({ perDay: { cost: 20000 } }), JSON.stringify({ beforeValue: 1000, afterValue: 1300 }));
  const g = await A.spendGuard(env.DB, c, rep);
  assert.ok(g.used.up >= 6000, JSON.stringify(g.used));
  // 지난주에 낮춘 조치를 이번 주에 되돌림 → 늘어난 쪽으로 셈
  await env.DB.prepare("DELETE FROM ads_actions").run();
  await D.run(env.DB, `INSERT INTO ads_actions (customer_id, platform, item_id, item_name, campaign, action, memo, done_at, before_json, by_who, op, applied, apply_json, undone_at)
    VALUES ('5097','naver','nkw-y','y','c','입찰가 내림','',?,?, 'auto','bid_down',1,?,?)`, new Date(Date.now() - 10 * day).toISOString(),
    JSON.stringify({ perDay: { cost: 20000 } }), JSON.stringify({ beforeValue: 1000, afterValue: 700 }), new Date().toISOString());
  const g2 = await A.spendGuard(env.DB, c, rep);
  assert.ok(g2.used.up >= 6000 && g2.used.down === 0, JSON.stringify(g2.used));
  await env.DB.prepare("DELETE FROM ads_actions").run();
});

test("실제 계정 확인: 운영사가 버튼으로 한 번 적용하면 그다음부터 자동 운영도 함 (제외 키워드 · 쇼핑 상품) · 문구 광고 끄기로는 쇼핑이 확인되지 않음", async () => {
  await env.DB.prepare("DELETE FROM settings WHERE key LIKE 'ads_verified_%'").run();
  assert.deepEqual(await A.verifiedOf(env.DB), { neg: false, shop: false });
  const rep = { shoppingProducts: [{ id: "nad-shop1", name: "상품" }] };
  await A.markVerified(env.DB, "off", "nad-textad", rep);              // 문구 광고, 쇼핑 아님
  assert.equal((await A.verifiedOf(env.DB)).shop, false);
  await A.markVerified(env.DB, "bid_down", "nad-shop1", rep);
  assert.equal((await A.verifiedOf(env.DB)).shop, true);
  await A.markVerified(env.DB, "negative", "neg:grp-a|무료", rep);
  assert.equal((await A.verifiedOf(env.DB)).neg, true);
  assert.deepEqual(A.stopPlan({ mode: "profit", items: [{ id: "nkw-ok", verdict: "유지", cost: 900 }], shoppingProducts: [{ id: "nad-p", verdict: "중단 검토", cost: 10, profit: -10 }] }, null, true).plan.map((p) => p.itemId), ["nad-p"]);
  await env.DB.prepare("DELETE FROM settings WHERE key LIKE 'ads_verified_%'").run();
});

test("제외 키워드 되돌리기: 네이버에서 지움 (등록 번호 · 없으면 목록에서 찾음) · 못 지우면 직접 지우기 안내", async () => {
  await env.DB.prepare("DELETE FROM ads_actions").run();
  await A.syncClients(env.DB, [{ id: "5098", name: "제외" }]);
  const c = await A.getClient(env.DB, "5098");
  const ins = (ap) => D.run(env.DB, `INSERT INTO ads_actions (customer_id, platform, item_id, item_name, campaign, action, memo, done_at, before_json, by_who, op, applied, apply_json)
    VALUES ('5098','naver','neg:grp-a1|무료 나눔','무료 나눔','c','기타','',?,'{}','operator','negative',1,?)`, new Date().toISOString(), JSON.stringify(ap));
  const calls = [];
  const fetchImpl = async (u, init) => {
    const url = new URL(String(u)); calls.push(init.method + " " + url.pathname + url.search);
    if (init.method === "GET") return { ok: true, status: 200, json: async () => [{ nccRestrictedKeywordId: "rk-9", keyword: "무료 나눔" }] };
    if (init.method === "DELETE") return { ok: true, status: 200, json: async () => ({}) };
    return { ok: false, status: 405, json: async () => ({}) };
  };
  await ins({ level: "negative", adgroupId: "grp-a1", restrictedId: "", afterValue: "무료 나눔" });
  const id = (await A.listActions(env.DB, "5098"))[0].id;
  const r = await A.undoAction(envKeys, env.DB, c, id, { fetchImpl });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.ok(calls.some((x) => /^DELETE .*restricted-keywords\?ids=rk-9/.test(x)), calls.join("\n"));
  // 지우기가 거절되면 기록은 그대로 · 직접 지우기 안내
  await env.DB.prepare("DELETE FROM ads_actions").run();
  await ins({ level: "negative", adgroupId: "grp-a1", restrictedId: "rk-1", afterValue: "무료 나눔" });
  const id2 = (await A.listActions(env.DB, "5098"))[0].id;
  const no = async () => ({ ok: false, status: 400, json: async () => ({}) });
  const r2 = await A.undoAction(envKeys, env.DB, c, id2, { fetchImpl: no });
  assert.ok(r2.manual && /직접 지워/.test(r2.error));
  assert.equal((await A.listActions(env.DB, "5098"))[0].undone_at, "");
  await env.DB.prepare("DELETE FROM ads_actions").run();
});

test("자동 브레이크: 자동 운영이 바꾼 뒤 실제 광고비가 3일 평균 40% 넘게 늘면 쉼 (되돌리기는 함) · 자동 조치가 없으면 안 걸림", async () => {
  await env.DB.prepare("DELETE FROM ads_actions").run();
  await A.syncClients(env.DB, [{ id: "5099", name: "브레이크" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5099'");
  const c = await A.getClient(env.DB, "5099");
  const day = 86400000;
  for (let i = 0; i < 17; i++) {
    const d = new Date(Date.now() - (i + 1) * day).toISOString().slice(0, 10);
    await D.run(env.DB, "INSERT OR REPLACE INTO ads_history (customer_id, date, cost, profit) VALUES ('5099', ?, ?, 0)", d, i < 3 ? 160000 : 100000);
  }
  assert.equal(await A.autoBrake(env.DB, c), "");          // 자동 조치가 없으면 원인이 자동 운영이 아님
  await D.run(env.DB, `INSERT INTO ads_actions (customer_id, platform, item_id, item_name, campaign, action, memo, done_at, before_json, by_who, op, applied, apply_json)
    VALUES ('5099','naver','nkw-q','q','c','입찰가 올림','',?,'{}','auto','bid_up',1,'{}')`, new Date(Date.now() - 2 * day).toISOString());
  assert.match(await A.autoBrake(env.DB, c), /자동 브레이크/);
  const rep = { generatedAt: new Date().toISOString(), totals: { cost: 2800000 }, alerts: [], items: [], period: { since: "2026-11-01", until: "2026-11-28", days: 28 } };
  await A.saveReport(env.DB, "5099", rep, JSON.stringify(rep));
  assert.match(String((await runAP(envKeys, env.DB, c, "bids", {}, "2026-12-01")).skipped), /자동 브레이크/);
  assert.doesNotMatch(String((await runAP(envKeys, env.DB, c, "undo", {}, "2026-12-01")).skipped || ""), /자동 브레이크/);
  await env.DB.prepare("DELETE FROM ads_actions").run();
});

test("돈 새는 키워드: 평소 하루치는 광고가 나간 날로만 나눔, 갓 넣은 시험 키워드는 등록한 날부터 (12-30)", async () => {
  const day = (n) => new Date(Date.now() + 9 * 3600000 - n * 86400000).toISOString().slice(0, 10);
  await A.syncClients(env.DB, [{ id: "5202", name: "멈춤" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=0, autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5202'");
  const c = await A.getClient(env.DB, "5202");
  const kw = (id, cost) => ({ id, name: id, verdict: "유지", cost, clk: 50, bid: 1000 });
  const rep = { generatedAt: new Date().toISOString(), mode: "efficiency", alerts: [], settings: { step: 0.2 }, period: { days: 28, since: day(28), until: day(1) },
    totals: { cost: 200000 }, items: [kw("nkw-h1", 112000), kw("nkw-h2", 40000)] };
  await A.saveReport(env.DB, "5202", rep, JSON.stringify(rep));
  // 앞 12일은 통째로 멈춤, 그 뒤 이틀은 하루씩 쉼 → 나간 날 14일, 평소 하루 8,000원 (28일로 나누면 4,000원)
  for (let n = 1; n <= 28; n++) await D.run(env.DB, "INSERT OR REPLACE INTO ads_history (customer_id, date, cost, profit) VALUES ('5202',?,?,0)", day(n), n > 16 || n === 5 || n === 9 ? 0 : 10000);
  // nkw-h2 는 4일 전에 등록한 시험 키워드: 하루 약 10,000원 (28일로 나누면 1,400원)
  await D.run(env.DB, "INSERT INTO ads_actions (customer_id, platform, item_id, item_name, op, done_at, by_who, applied, undone_at, before_json, apply_json) VALUES ('5202','naver','pos:g|h2','h2','add_keyword',?, 'auto',1,'','{}',?)",
    new Date(Date.now() - 4 * 86400000).toISOString(), JSON.stringify({ objId: "nkw-h2", estDaily: 3000 }));
  assert.equal(A.runawayWatchItems(c, await A.getReport(env.DB, "5202")).find((x) => x.id === "nkw-h1").avg, 8000);
  const store = Object.fromEntries(["nkw-h1", "nkw-h2"].map((id) => [id, { nccKeywordId: id, bidAmt: 1000, useGroupBidAmt: false }])), fx = { fetchImpl: naverMock(store).fn };
  const go = async (a, b) => (await A.runawayRun(envKeys, env.DB, c, [{ id: "nkw-h1", today: a, conv: 0 }, { id: "nkw-h2", today: b, conv: 0 }], day(0), fx)).done.length;
  assert.equal(await go(20000, 20000), 0);        // 평소의 2배 남짓: 그대로 (예전엔 둘 다 낮춤)
  assert.equal(await go(25000, 45000), 2);        // 3배 넘으면 전처럼 낮춤
  await env.DB.prepare("DELETE FROM ads_actions WHERE customer_id='5202'").run();
});

test("돈 새는 키워드: 오늘 평소 하루치 3배 넘게 쓰고 전환 0이면 그날만 20% 낮추고, 다음 날 아침 원래대로", async () => {
  await A.syncClients(env.DB, [{ id: "5201", name: "급증" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=0, autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5201'");
  const c = await A.getClient(env.DB, "5201");
  const rep = { generatedAt: new Date().toISOString(), mode: "profit", alerts: [], settings: { step: 0.2, marginConfirmed: true }, period: { days: 28 },
    totals: { cost: 100000 }, items: [
      { id: "nkw-r1", name: "새는키워드", verdict: "유지", cost: 28000, clk: 50, profit: 100, bid: 1000 },
      { id: "nkw-r2", name: "잘되는", verdict: "증액", cost: 28000, clk: 50, profit: 9000, bid: 1000 },
      { id: "nkw-r3", name: "급증" + "본점", verdict: "유지", cost: 28000, clk: 50, profit: 0, bid: 1000 }] };
  await A.saveReport(env.DB, "5201", rep, JSON.stringify(rep));
  const ids = A.runawayWatchItems(c, rep).map((x) => x.id);
  assert.deepEqual(ids, ["nkw-r1"]);                                          // 늘리는 중 · 업체명 키워드는 빼고
  const store = { "nkw-r1": { nccKeywordId: "nkw-r1", bidAmt: 1000, useGroupBidAmt: false } };
  const fx = { fetchImpl: naverMock(store).fn };
  // 전환이 있거나 평소의 3배가 안 되면 안 낮춤
  let r = await A.runawayRun(envKeys, env.DB, c, [{ id: "nkw-r1", today: 2500, conv: 0 }, { id: "nkw-r1", today: 20000, conv: 1 }], "2026-12-06", fx);
  assert.equal(r.done.length, 0);
  r = await A.runawayRun(envKeys, env.DB, c, [{ id: "nkw-r1", today: 12000, conv: 0 }], "2026-12-06", fx);
  assert.equal(r.done.length, 1, JSON.stringify(r));
  assert.equal(store["nkw-r1"].bidAmt, 800);
  // 다음 날 아침: 원래대로
  await D.run(env.DB, "UPDATE ads_actions SET done_at=? WHERE customer_id='5201'", new Date(Date.now() - 86400000).toISOString());
  const back = await A.runawayRestore(envKeys, env.DB, c, fx, new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10));
  assert.equal(back.length, 1); assert.equal(back[0].ok, true, JSON.stringify(back));
  assert.equal(store["nkw-r1"].bidAmt, 1000);
  // 자동 운영이 꺼진 고객은 아무것도 안 함
  assert.deepEqual(A.runawayWatchItems({ ...c, autopilot: 0 }, rep), []);
});

test("예산 옮기기(매일 · 총액 그대로): 손해 캠페인 예산을 줄인 만큼 잘 되는 캠페인에, 켠 뒤 2주에도 · 줄이기 실패면 안 올림", async () => {
  await A.syncClients(env.DB, [{ id: "5202", name: "예산옮김" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=0, autopilot=1, margin_confirmed=1, autopilot_on_at=? WHERE customer_id='5202'", new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10));
  const c = await A.getClient(env.DB, "5202");
  const rep = { generatedAt: new Date().toISOString(), mode: "profit", alerts: [], settings: { step: 0.2, marginConfirmed: true }, period: { days: 28 },
    totals: { cost: 300000, profit: 50000 }, items: [
      { id: "cmp-loss", name: "손해캠페인", level: "campaign", verdict: "감액", cost: 140000, profit: -20000 },
      { id: "cmp-win", name: "잘되는캠페인", level: "campaign", verdict: "증액", cost: 160000, profit: 70000 }],
    budgetShift: [{ from: "손해캠페인", fromId: "cmp-loss", to: "잘되는캠페인", toId: "cmp-win", amount: 3000 }] };
  await A.saveReport(env.DB, "5202", rep, JSON.stringify(rep));
  const store = { "cmp-loss": { nccCampaignId: "cmp-loss", dailyBudget: 20000, useDailyBudget: true }, "cmp-win": { nccCampaignId: "cmp-win", dailyBudget: 20000, useDailyBudget: true } };
  const r = await runAP(envKeys, env.DB, c, "shift", { fetchImpl: naverMock(store).fn });
  assert.equal(r.done.length, 2, JSON.stringify(r));
  assert.equal(store["cmp-loss"].dailyBudget, 17000);
  assert.equal(store["cmp-win"].dailyBudget, 23000);                           // 합계 40,000 그대로
  // 예산 2만원 중 1만 8천원만 쓰던 캠페인: 안 쓰던 2천원까지 함께 줄여야 실제로 3천원을 덜 씀 (받는 쪽은 3천원만 더)
  await A.syncClients(env.DB, [{ id: "5212", name: "남는예산" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=0, autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5212'");
  const rep2 = { ...rep, budgetShift: [{ ...rep.budgetShift[0], cut: 5000 }] };
  await A.saveReport(env.DB, "5212", rep2, JSON.stringify(rep2));
  const st2 = { "cmp-loss": { nccCampaignId: "cmp-loss", dailyBudget: 20000, useDailyBudget: true }, "cmp-win": { nccCampaignId: "cmp-win", dailyBudget: 20000, useDailyBudget: true } };
  const r2 = await runAP(envKeys, env.DB, await A.getClient(env.DB, "5212"), "shift", { fetchImpl: naverMock(st2).fn });
  assert.equal(r2.done.length, 2, JSON.stringify(r2));
  assert.deepEqual([st2["cmp-loss"].dailyBudget, st2["cmp-win"].dailyBudget], [15000, 23000]);
  // 줄인 뒤 올리기 직전에 네이버 읽기가 한 번 실패: 반만 옮기지 않고 다시 해서 합계 그대로. 올리기를 보낸 뒤 결과를 모르면 다시 올리지 않음
  A.setReadbackRetryMs(0);
  for (const [id, how] of [["5213", "read"], ["5214", "put"]]) {
    await A.syncClients(env.DB, [{ id, name: "끊김" + id }]);
    await D.run(env.DB, "UPDATE ads_clients SET enabled=0, autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id=?", id);
    await A.saveReport(env.DB, id, rep, JSON.stringify(rep));
    const s3 = { "cmp-loss": { nccCampaignId: "cmp-loss", dailyBudget: 20000, useDailyBudget: true }, "cmp-win": { nccCampaignId: "cmp-win", dailyBudget: 20000, useDailyBudget: true } };
    const m3 = naverMock(s3);
    let failed = 0, ups = 0;
    const r3 = await runAP(envKeys, env.DB, await A.getClient(env.DB, id), "shift", { fetchImpl: async (u, init) => {
      const win = String(u).includes("cmp-win"), put = init && init.method === "PUT";
      if (win && put) ups++;
      if (!failed && win && s3["cmp-loss"].dailyBudget === 17000 && put === (how === "put")) {
        failed = 1;
        if (put) await m3.fn(u, init);
        return new Response("{}", { status: 500 });
      }
      return m3.fn(u, init);
    } });
    assert.equal(failed, 1);
    assert.deepEqual([s3["cmp-loss"].dailyBudget, s3["cmp-win"].dailyBudget], [17000, 23000], JSON.stringify(r3));
    assert.equal(ups, 1, "예산 올리기는 한 번만 보냄");
  }
});

test("되돌리기도 다시 읽기: 거짓 성공 · 깨진 답이면 되돌린 것으로 적지 않고 다음에 이어서 · 늦은 반영은 성공", async () => {
  A.setReadbackRetryMs(0);
  const rep = { generatedAt: new Date().toISOString(), mode: "profit", alerts: [], settings: { step: 0.2, marginConfirmed: true }, period: { days: 28 }, totals: { cost: 100000 },
    items: [{ id: "nkw-u1", name: "가짜 키워드", verdict: "감액", cost: 28000, clk: 50, profit: -10, bid: 1000 }] };
  let n = 5220;
  const start = async () => {
    const id = String(n++);
    await A.syncClients(env.DB, [{ id, name: "되돌림" + id }]);
    await D.run(env.DB, "UPDATE ads_clients SET autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id=?", id);
    await A.saveReport(env.DB, id, rep, JSON.stringify(rep));
    const store = { "nkw-u1": { nccKeywordId: "nkw-u1", bidAmt: 1000, useGroupBidAmt: false } }, m = naverMock(store), c = await A.getClient(env.DB, id);
    const r = await A.applyAction(envKeys, env.DB, c, { itemId: "nkw-u1", op: "bid_down", expected: "800" }, rep, { fetchImpl: m.fn, by: "auto", tag: "runaway" });
    assert.equal(r.ok, true, JSON.stringify(r));
    await D.run(env.DB, "UPDATE ads_actions SET done_at=? WHERE customer_id=?", new Date(Date.now() - 86400000).toISOString(), id);
    return { store, m, c, day: (fn) => A.runawayRestore(envKeys, env.DB, c, { fetchImpl: fn, by: "auto" }, new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10)) };
  };
  // 1) '됐다'고만 하고 저장하지 않음 → 실패로 남기고 다음 날 되돌림
  let t = await start();
  const lie = await t.day(async (u, i) => (i && i.method === "PUT" ? new Response(i.body, { status: 200 }) : t.m.fn(u, i)));
  assert.match(lie[0].reason, /값이 그대로/);
  assert.equal((await t.day(t.m.fn))[0].ok, true);
  assert.equal(t.store["nkw-u1"].bidAmt, 1000);
  // 2) 빈 답 · 값이 빠진 답 → '사람이 바꿈'으로 보고 포기하지 않음
  for (const body of ["{}", "[]", '{"nccKeywordId":"nkw-u1","bidAmt":null}', '{"nccKeywordId":"nkw-other","bidAmt":1000}']) {
    t = await start();
    const odd = await t.day(async (u, i) => (i && i.method === "PUT" ? t.m.fn(u, i) : new Response(body, { status: 200 })));
    assert.equal(odd[0].ok, false, body);
    assert.equal(t.store["nkw-u1"].bidAmt, 800);
    assert.equal((await t.day(t.m.fn))[0].ok, true, body);
    assert.equal(t.store["nkw-u1"].bidAmt, 1000);
  }
  // 3) 반영이 조금 늦음 → 성공
  t = await start();
  let puts = 0, reads = 0;
  const late = await t.day(async (u, i) => {
    if (i && i.method === "PUT") puts++;
    else if (puts && !reads++) return new Response(JSON.stringify({ nccKeywordId: "nkw-u1", bidAmt: 800, useGroupBidAmt: false }), { status: 200 });
    return t.m.fn(u, i);
  });
  assert.equal(late[0].ok, true, JSON.stringify(late));
});

test("바꾼 뒤 다시 읽기: 네이버가 '성공'이라 했는데 값이 그대로면 실패로 · 그 종류 자동 조치 7일 쉼 / 아침 점검: 기록과 다른 값 알림", async () => {
  await A.syncClients(env.DB, [{ id: "5203", name: "다시읽기" }]);
  await D.run(env.DB, "UPDATE ads_clients SET autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5203'");
  const c = await A.getClient(env.DB, "5203");
  const rep = { generatedAt: new Date().toISOString(), mode: "profit", alerts: [], settings: { step: 0.2 }, period: { days: 28 }, totals: { cost: 100000 },
    items: [{ id: "nkw-v1", name: "키워드", verdict: "감액", cost: 28000, clk: 50, profit: -100, bid: 1000 }, { id: "nkw-v2", name: "키워드2", verdict: "감액", cost: 28000, clk: 50, profit: -100, bid: 1000 }] };
  // PUT 은 200 인데 저장하지 않는 가짜 네이버
  const store = { "nkw-v1": { nccKeywordId: "nkw-v1", bidAmt: 1000, useGroupBidAmt: false }, "nkw-v2": { nccKeywordId: "nkw-v2", bidAmt: 1000, useGroupBidAmt: false } };
  const m = naverMock(store);
  const lying = { fetchImpl: async (u, init) => (init && init.method === "PUT" ? new Response(init.body, { status: 200 }) : m.fn(u, init)) };
  A.setReadbackRetryMs(0);
  const r = await A.applyAction(envKeys, env.DB, c, { itemId: "nkw-v1", op: "bid_down", expected: "800" }, rep, { ...lying, by: "auto" });
  assert.equal(r.mismatch, true, JSON.stringify(r));
  assert.ok(await D.getSetting(env.DB, A.READBACK_BAD + "bidAmt:5203"));         // 그 고객만 (다른 고객은 계속)
  // 같은 종류 자동 조치는 7일 쉼 (사람이 콘솔에서 하는 건 됨)
  const r2 = await A.applyAction(envKeys, env.DB, c, { itemId: "nkw-v2", op: "bid_down", preview: true }, rep, { fetchImpl: m.fn, by: "auto" });
  assert.match(r2.error, /운영사 확인 전까지/);
  await D.setSetting(env.DB, A.READBACK_BAD + "bidAmt:5203", "");
  // 정상: 다시 읽어 맞으면 '확인됨'
  const ok = await A.applyAction(envKeys, env.DB, c, { itemId: "nkw-v2", op: "bid_down", expected: "800" }, rep, { fetchImpl: m.fn, by: "auto" });
  assert.equal(ok.ok, true, JSON.stringify(ok));
  assert.ok(await D.getSetting(env.DB, A.READBACK_OK + "bidAmt"));
  // 아침 점검: 누군가 네이버에서 직접 900으로 바꿈 → 알림 한 번
  store["nkw-v2"].bidAmt = 900;
  const d = await A.driftCheck(envKeys, env.DB, c, { fetchImpl: m.fn });
  assert.equal(d.length, 1); assert.equal(d[0].live, 900);
  assert.equal((await A.driftCheck(envKeys, env.DB, c, { fetchImpl: m.fn })).length, 0);   // 같은 것은 다시 안 알림
});


test("검토 반영: 예산 옮기기는 두 쪽을 같은 금액으로 · 돈 새는 키워드 되돌린 뒤 28일 잠금 없음 · 하루 5개는 실제로 낮춘 것만 · 되돌리기는 브레이크 날에도", async () => {
  A.setReadbackRetryMs(0);
  // 1) 한쪽 예산이 작으면(±30% 한도) 작은 쪽에 맞춰 같은 금액만
  await A.syncClients(env.DB, [{ id: "5204", name: "같은금액" }]);
  await D.run(env.DB, "UPDATE ads_clients SET autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5204'");
  let c = await A.getClient(env.DB, "5204");
  const rep = { generatedAt: new Date().toISOString(), mode: "profit", alerts: [], settings: { step: 0.2, marginConfirmed: true }, period: { days: 28 }, totals: { cost: 300000, profit: 50000 },
    items: [{ id: "cmp-l", name: "손해", level: "campaign", verdict: "감액", cost: 140000, profit: -20000 }, { id: "cmp-w", name: "잘됨", level: "campaign", verdict: "증액", cost: 160000, profit: 70000 }],
    budgetShift: [{ from: "손해", fromId: "cmp-l", to: "잘됨", toId: "cmp-w", amount: 10000 }] };
  await A.saveReport(env.DB, "5204", rep, JSON.stringify(rep));
  const store = { "cmp-l": { nccCampaignId: "cmp-l", dailyBudget: 10000, useDailyBudget: true }, "cmp-w": { nccCampaignId: "cmp-w", dailyBudget: 100000, useDailyBudget: true } };
  const r = await runAP(envKeys, env.DB, c, "shift", { fetchImpl: naverMock(store).fn });
  assert.equal(r.done.length, 2, JSON.stringify(r));
  assert.equal(store["cmp-l"].dailyBudget + store["cmp-w"].dailyBudget, 110000);           // 합계 그대로
  assert.equal(store["cmp-l"].dailyBudget, 7000);
  // 예산 옮기기는 주간 '늘림' 한도를 쓰지 않음
  const g = await A.spendGuard(env.DB, c, rep);
  assert.equal(g.used.up, 0);
  // 2) 돈 새는 키워드: 하루 5개는 실제로 낮춘 것만 · 같은 키워드 다시 안 낮춤 · 되돌린 뒤 바로 평소 판단 가능
  await A.syncClients(env.DB, [{ id: "5205", name: "급증2" }]);
  await D.run(env.DB, "UPDATE ads_clients SET autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5205'");
  c = await A.getClient(env.DB, "5205");
  const rr = { generatedAt: new Date().toISOString(), mode: "profit", alerts: [], settings: { step: 0.2, marginConfirmed: true }, period: { days: 28 }, totals: { cost: 100000 },
    items: [{ id: "nkw-x1", name: "a", verdict: "감액", cost: 28000, clk: 50, profit: -10, bid: 1000 }, { id: "nkw-x2", name: "b", verdict: "유지", cost: 28000, clk: 50, profit: 10, bid: 1000 }] };
  await A.saveReport(env.DB, "5205", rr, JSON.stringify(rr));
  const st = { "nkw-x1": { nccKeywordId: "nkw-x1", bidAmt: 1000, useGroupBidAmt: false }, "nkw-x2": { nccKeywordId: "nkw-x2", bidAmt: 1000, useGroupBidAmt: false } };
  const fx = { fetchImpl: naverMock(st).fn };
  const today = new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  for (let i = 0; i < 6; i++) await A.runawayRun(envKeys, env.DB, c, [{ id: "nkw-x1", today: 12000, conv: 0 }], today, fx);
  assert.equal(st["nkw-x1"].bidAmt, 800);                                                    // 한 번만 낮춤
  const r2 = await A.runawayRun(envKeys, env.DB, c, [{ id: "nkw-x2", today: 12000, conv: 0 }], today, fx);
  assert.equal(r2.done.length, 1);                                                           // 실패한 시도가 하루 한도를 먹지 않음
  // 되돌린 뒤 7일 · 28일 잠금 없이 평소 판단 (감액 키워드 바로 낮출 수 있음)
  await D.run(env.DB, "UPDATE ads_actions SET done_at=? WHERE customer_id='5205'", new Date(Date.now() - 86400000).toISOString());
  await A.runawayRestore(envKeys, env.DB, c, fx, today);
  assert.equal(st["nkw-x1"].bidAmt, 1000);
  const pv = await A.applyAction(envKeys, env.DB, c, { itemId: "nkw-x1", op: "bid_down", preview: true }, rr, { ...fx, by: "auto" });
  assert.equal(pv.preview, true, JSON.stringify(pv));
  // 3) 되돌리기는 '되돌리기' 단계 맨 앞, 이상 신호로 다른 일이 쉬는 날에도
  await D.run(env.DB, "DELETE FROM ads_actions WHERE customer_id='5205'");
  await A.runawayRun(envKeys, env.DB, c, [{ id: "nkw-x2", today: 12000, conv: 0 }], today, fx);
  await D.run(env.DB, "UPDATE ads_actions SET done_at=? WHERE customer_id='5205'", new Date(Date.now() - 86400000).toISOString());
  const bad = { ...rr, alerts: [{ level: "높음", title: "x" }] };
  await A.saveReport(env.DB, "5205", bad, JSON.stringify(bad));
  const u = await runAP(envKeys, env.DB, c, "undo", fx);
  assert.ok(u.done.some((d) => d.runaway), JSON.stringify(u));
  assert.equal(st["nkw-x2"].bidAmt, 1000);
});

test("검토 반영: 시장 달력 날짜가 이상하면 한도를 넓히지 않음 · 심의 업종 낱말 오탐 줄임", () => {
  assert.equal(A.seasonFactor({ season: { next14: 0, events: [{ name: "x", date: "bad", lift: 0.9 }] } }, "2026-12-01").mul, 1);
  for (const n of ["코인세탁", "코인노래방", "사출성형", "한방에 해결", "국회의원 사무실", "보험처리 정비"]) assert.equal(A.regulatedOf({ name: n }), "", n);
  for (const n of ["강남성형외과", "연세치과의원", "법무법인 가나", "햇살론 대출", "가상자산 거래"]) assert.notEqual(A.regulatedOf({ name: n }), "", n);
});

test("전환 추적 없는 계정(efficiency) · 문의 계정(leads)은 마진 모름이어도 '기준선 리포트' 조건에 막히지 않음", async () => {
  await A.syncClients(env.DB, [{ id: "5206", name: "추적없음" }]);
  await D.run(env.DB, "UPDATE ads_clients SET autopilot=1, margin_confirmed=0, margin_unknown=1, autopilot_on_at='2026-01-01', baseline=? WHERE customer_id='5206'",
    JSON.stringify({ roas: 0, ctr: 2, cvr: 0, cpa: 0, cpc: 400, since: "2026-11-01", until: "2026-11-28", mode: "efficiency" }));
  const c = await A.getClient(env.DB, "5206");
  const rep = { generatedAt: new Date().toISOString(), mode: "efficiency", alerts: [], settings: { step: 0.2, baselineRoas: 0, marginConfirmed: false }, period: { days: 28 }, totals: { cost: 100000 }, items: [] };
  await A.saveReport(env.DB, "5206", rep, JSON.stringify(rep));
  const r = await runAP(envKeys, env.DB, c, "bids", {});
  assert.doesNotMatch(String(r.skipped || ""), /기준선/, JSON.stringify(r));
});

test("멈춤 감지: 같은 이유로 며칠째 아무것도 못 하면 stuck, 예정된 쉼(월요일에만 등)은 아님, 한 번 하면 풀림", async () => {
  const db = env.DB;
  await db.prepare("DELETE FROM settings WHERE key LIKE 'apstate:%'").run();
  const none = { ok: true, done: [], skipped: [{ name: "새 키워드 시험", reason: "리포트에 새 키워드 후보가 없음 (검색어 · AI 발굴 모두 0개)" }] };
  let r;
  for (const d of ["2026-12-10", "2026-12-11"]) r = await A.noteTaskState(db, "6001", "expand", none, d);
  assert.equal(r.stuck, undefined);
  r = await A.noteTaskState(db, "6001", "expand", none, "2026-12-12");
  assert.equal(r.stuck.days, 3);
  assert.equal(r.stuck.since, "2026-12-10");
  assert.equal((await A.stuckTasks(db, "2026-12-12"))[0].task, "expand");
  // 이유 없이 비어 있어도(예전 새 키워드처럼) 멈춤으로 셈
  for (const d of ["2026-12-10", "2026-12-11", "2026-12-12"]) r = await A.noteTaskState(db, "6001", "negatives", { ok: true, done: [] }, d);
  assert.match(r.stuck.reason, /이유 기록 없음/);
  // 예정된 쉼은 멈춤이 아님
  for (const d of ["2026-12-10", "2026-12-11", "2026-12-12", "2026-12-13"]) r = await A.noteTaskState(db, "6001", "copy", { ok: true, skipped: "새 문구는 월요일에만", done: [] }, d);
  assert.equal(r.stuck, undefined);
  // 새 문구가 겨루는 4주는 조용해도 멈춤이 아님 · 쓸 곳이 없다는 말이 15일 이어지면 알림 (문구를 못 읽는 것일 수 있음)
  for (let i = 1; i <= 28; i++) r = await A.noteTaskState(db, "6003", "copy", { ok: true, done: i === 1 ? [{ name: "x" }] : [], skipped: [{ name: "g", reason: "앞서 넣은 새 문구가 아직 겨루는 중" }] }, `2026-11-${String(i).padStart(2, "0")}`);
  assert.equal(r.stuck, undefined);
  assert.ok(!(await A.stuckTasks(db, "2026-11-28")).some((x) => x.customerId === "6003"));     // 콘솔도 같은 답
  for (let i = 1; i <= 16; i++) r = await A.noteTaskState(db, "6004", "copy", { ok: true, done: [], skipped: [{ name: "새 문구", reason: "약한 광고가 지금은 없음" }] }, `2026-11-${String(i).padStart(2, "0")}`);
  assert.ok(r.stuck);
  // 한 번 하면 풀림
  await A.noteTaskState(db, "6001", "expand", { ok: true, done: [{ name: "x" }] }, "2026-12-13");
  assert.ok(!(await A.stuckTasks(db, "2026-12-13")).some((x) => x.task === "expand"));
  await db.prepare("DELETE FROM settings WHERE key LIKE 'apstate:%'").run();
});

test("매출 모르는 항목의 역효과는 이익이 아니라 클릭 단가로: 올린 뒤 광고비만 늘어도 역효과 아님 · 낮춘 뒤 클릭 단가가 치솟으면 역효과", () => {
  const done = new Date(Date.now() - 40 * 86400000).toISOString();
  const row = (op) => ({ id: 1, platform: "naver", item_id: "nkw-e1", item_name: "E", campaign: "c", action: "입찰가", op,
    done_at: done, by_who: "auto", applied: 1, undone_at: "", apply_json: JSON.stringify({ field: "bidAmt", beforeValue: 1000, afterValue: 1200 }),
    before_json: JSON.stringify({ cost: 28000, profit: -28000, days: 28, perDay: { cost: 1000, clk: 4, sales: 0, profit: -1000 } }) });
  const rep = (cost, clk) => ({ generatedAt: new Date().toISOString(), period: { since: new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10), until: new Date().toISOString().slice(0, 10), days: 10 },
    items: [{ id: "nkw-e1", name: "E", cost: cost * 10, clk: clk * 10, sales: 0, profit: -cost * 10 }] });
  // 올림: 하루 광고비 1,000 → 5,000 원(예전엔 '이익 4,000원 감소'로 역효과) · 클릭도 4 → 18, 클릭 단가는 250 → 278원
  const [up] = A.actionsWithEffect([row("bid_up")], rep(5000, 18), null);
  assert.equal(up.effect.basis, "activity");
  assert.equal(up.effect.worse, false);
  // 낮춤: 광고비 1,000 → 800 원(예전엔 '이익 증가'라 절대 안 되돌림) · 클릭 4 → 1, 클릭 단가 250 → 800원
  const [down] = A.actionsWithEffect([row("bid_down")], rep(800, 1), null);
  assert.equal(down.effect.worse, true);
  assert.equal(down.suggestUndo, true);
  // 하루 한 번 눌리는 키워드: 한 달을 매일 다시 재므로 1.5배는 아직 우연일 수 있음(예전엔 되돌림) · 2.5배는 확실함 (2027-01-02)
  const few = row("bid_down");
  few.before_json = JSON.stringify({ cost: 28000, profit: -28000, days: 28, perDay: { cost: 1000, clk: 1, sales: 0, profit: -1000 } });
  // 하루 한 번이면 10일 리포트로는 클릭이 모자라(UNDO_MIN_CLICKS) 늘 '모름'이라, 실제처럼 28일 리포트로 잼
  const month = (cost) => ({ generatedAt: new Date().toISOString(), period: { since: new Date(Date.now() - 28 * 86400000).toISOString().slice(0, 10), until: new Date().toISOString().slice(0, 10), days: 28 },
    items: [{ id: "nkw-e1", name: "E", cost: cost * 28, clk: 28, sales: 0, profit: -cost * 28 }] });
  assert.equal(A.actionsWithEffect([few], month(1500), null)[0].effect.worse, false);
  assert.equal(A.actionsWithEffect([few], month(2500), null)[0].effect.worse, true);
});

test("새 문구가 네이버 검수에서 반려되면: 알아채고 끔 · 자리를 풀고 · 7일 뒤 다른 문구로 (같은 문구는 다시 쓰지 않음)", async () => {
  await env.DB.prepare("DELETE FROM ads_actions").run();
  const day = 86400000;
  await A.syncClients(env.DB, [{ id: "5044", name: "rej" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, autopilot_plus=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5044'");
  const base = { nccAdgroupId: "grp-r", type: "TEXT_45", ad: { headline: "옛 제목", description: "옛 설명" }, userLock: false };
  const store = { "nad-r": { ...base, nccAdId: "nad-r" } };
  const inner = naverMock(store);
  let made = 0;
  const fn = async (u, init) => {
    if (init.method !== "POST" || new URL(String(u)).pathname !== "/ncc/ads") return inner.fn(u, init);
    const ad = { ...JSON.parse(init.body), nccAdId: `nad-new${++made}`, userLock: false, inspectStatus: "UNDER_REVIEW" };
    store[ad.nccAdId] = ad;
    return { ok: true, status: 200, json: async () => ad };
  };
  const o = { fetchImpl: fn };
  const rep = { generatedAt: new Date().toISOString(), totals: { profit: 1, cost: 100000 }, settings: { step: 0.2 }, alerts: [], items: [],
    period: { since: "2026-11-16", until: "2026-11-29", days: 14 },
    adCopy: [{ adId: "nad-r", adgroupId: "grp-r", campaign: "c", adgroup: "g", headline: "옛 제목", description: "옛 설명",
      suggestions: [{ headline: "첫 문구", description: "설명 하나" }, { headline: "둘째 문구", description: "설명 둘" }] }] };
  await A.saveReport(env.DB, "5044", rep, JSON.stringify(rep));
  const c = await A.getClient(env.DB, "5044");
  assert.equal((await runAP(envKeys, env.DB, c, "copy", o, "2026-12-01")).done.length, 1);
  // 검수 중에는 그대로
  await runAP(envKeys, env.DB, c, "copy", o, "2026-12-02");
  assert.ok(!store["nad-new1"].userLock);
  // 반려: 다음 날 알아채고 끔, 같은 주에는 다시 넣지 않음
  store["nad-new1"].inspectStatus = "REJECTED";
  const r = await runAP(envKeys, env.DB, c, "copy", o, "2026-12-03");
  assert.equal(r.done.length, 0);
  assert.match(JSON.stringify(r.skipped), /검수에서 반려되어 끔/);
  assert.ok(store["nad-new1"].userLock);
  assert.doesNotMatch(JSON.stringify((await runAP(envKeys, env.DB, c, "copy", o, "2026-12-04")).skipped), /반려/);   // 한 번만 알림
  // 7일 뒤: 4주를 기다리지 않고, 반려된 첫 문구 말고 둘째 문구로
  await D.run(env.DB, "UPDATE ads_actions SET done_at=? WHERE customer_id='5044'", new Date(Date.now() - 8 * day).toISOString());
  const n = await runAP(envKeys, env.DB, c, "copy", o, "2026-12-11");
  assert.equal(n.done.length, 1, JSON.stringify(n));
  assert.equal(store["nad-new2"].ad.headline, "둘째 문구");
  await env.DB.prepare("DELETE FROM ads_actions").run();
});

test("시험 등록한 키워드가 네이버 검수에서 반려되면: 끄고 시험 자리를 비우고 · 같은 키워드는 다시 넣지 않음", async () => {
  await env.DB.prepare("DELETE FROM ads_actions").run();
  const day = 86400000;
  await A.syncClients(env.DB, [{ id: "5045", name: "rejkw" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, autopilot_plus=1, margin_confirmed=1, autopilot_on_at='2026-01-01', max_daily_cost=10000000 WHERE customer_id='5045'");
  const store = {};
  const inner = naverMock(store);
  let made = 0;
  const posted = [];
  const fn = async (u, init) => {
    if (init.method !== "POST" || new URL(String(u)).pathname !== "/ncc/keywords") return inner.fn(u, init);
    const k = { ...JSON.parse(init.body)[0], nccKeywordId: `nkw-t${++made}`, nccAdgroupId: "grp-k", userLock: false, inspectStatus: "UNDER_REVIEW" };
    store[k.nccKeywordId] = k; posted.push(k.keyword);
    return { ok: true, status: 200, json: async () => [k] };
  };
  const o = { fetchImpl: fn };
  const terms = ["가침대", "나침대", "다침대", "라침대", "마침대", "바침대", "사침대"];
  const rep = { generatedAt: new Date().toISOString(), totals: { profit: 500000, cost: 20000000 }, settings: { step: 0.2 }, alerts: [], items: [],
    period: { since: new Date(Date.now() - 10 * day).toISOString().slice(0, 10), until: new Date().toISOString().slice(0, 10), days: 10 },
    positiveKeywords: terms.map((term) => ({ term, adgroupId: "grp-k", campaign: "c", cost: 0, clk: 9 })) };
  await A.saveReport(env.DB, "5045", rep, JSON.stringify(rep));
  const c = await A.getClient(env.DB, "5045");
  const first = await runAP(envKeys, env.DB, c, "expand", o, "2026-12-01");
  const n = first.done.length;
  assert.ok(n >= 1 && n < terms.length, JSON.stringify(first));
  // 자리가 다 찬 뒤 하나가 반려됨
  for (let i = 0; i < 8; i++) await runAP(envKeys, env.DB, c, "expand", o, "2026-12-01");
  const full = posted.length;
  store["nkw-t1"].inspectStatus = "REJECTED";
  const r = await runAP(envKeys, env.DB, c, "expand", o, "2026-12-02");
  assert.match(JSON.stringify(r.skipped), /검수에서 반려되어 끔/);
  assert.ok(store["nkw-t1"].userLock);
  if (full < terms.length) assert.equal(posted.length, full + 1, JSON.stringify(r));        // 빈자리에 다음 후보
  // 7일이 지나도 반려된 키워드는 다시 넣지 않음
  await D.run(env.DB, "UPDATE ads_actions SET done_at=? WHERE customer_id='5045'", new Date(Date.now() - 8 * day).toISOString());
  for (const id of Object.keys(store)) if (id !== "nkw-t1") store[id].inspectStatus = "REJECTED";
  await runAP(envKeys, env.DB, c, "expand", o, "2026-12-10");
  assert.equal(new Set(posted).size, posted.length, posted.join());
  await env.DB.prepare("DELETE FROM ads_actions").run();
});

test("되돌리기: 비싼 상품은 구매 4건어치 넘게 줄어야 역효과 · 계정 전체가 함께 줄었으면 조치 탓이 아님 (12-24)", async () => {
  const day = (n) => new Date(Date.parse("2026-12-20T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
  const row = { id: 1, platform: "naver", item_id: "nkw-z", item_name: "Z", op: "bid_down", done_at: "2026-12-20T01:00:00.000Z", applied: 1, undone_at: "",
    before_json: JSON.stringify({ cost: 280000, sales: 1400000, profit: 280000, days: 28, since: day(-28), until: day(-1), perDay: { cost: 10000, sales: 50000, profit: 10000 } }) };
  const rep = (profit, sales, totals) => ({ period: { since: day(1), until: day(28), days: 28 }, totals, items: [{ id: "nkw-z", cost: 280000, clk: 100, sales, profit }] });
  const worse = (r) => A.actionEffect(row, r, null, day(30));
  // 하루 1만 → 3천원으로 줄었음. 구매 한 건의 이익이 1만원이면 역효과, 7만원이면(4건 = 하루 1만원) 우연일 수 있음
  assert.equal(worse(rep(84000, 910000, { cost: 1000000, profit: 1000000, conv: 200 })).worse, true);
  assert.equal(worse(rep(84000, 910000, { cost: 1000000, profit: 1100000, conv: 30 })).worse, false);
  // 계정 전체 매출: 그대로면 되돌림, 다른 항목도 절반 아래로 줄었으면 되돌리지 않음
  const db = makeEnv().DB, bad = rep(-140000, 350000, { cost: 1000000, profit: 1000000, conv: 200 });
  const fill = async (cid, after) => { for (let i = -28; i <= 28; i++) if (i) await D.run(db, "INSERT INTO ads_history (customer_id, date, cost, profit, clk, conv, sales) VALUES (?,?,?,?,?,?,?)", cid, day(i), 50000, 50000, 100, 5, i < 0 ? 250000 : after); };
  await fill("9101", 212500); await fill("9102", 92500);
  const e = worse(bad);
  assert.equal(e.worse, true);
  assert.equal(await A.worseThanAccount(db, "9101", row, e, bad), true);
  assert.equal(await A.worseThanAccount(db, "9102", row, e, bad), false);
  assert.equal(await A.worseThanAccount(db, "9103", row, e, bad), true);      // 일별 기록이 없으면 예전 기준
});

test("작동 점검: 오류 없이 한 곳에서도 결과가 안 나오는 기능을 찾음 (12-24)", async () => {
  const db = makeEnv().DB, now = new Date().toISOString(), day = now.slice(0, 10);
  const full = { items: [{ id: "nkw-1" }], campaigns: [1], daily: [1], summary: ["a"], insights: [1], plan: [1], rankTable: [1], tracking: { status: "ok" }, breakdown: { weekday: [1], hour: [1], device: [1] },
    deviceSetup: { a: 1 }, negativeKeywords: [], positiveKeywords: [1], ctrDiag: { a: 1 }, extProfile: "있음", adProfile: "" };
  const put = async (id, rep, auto = 0) => {
    await D.run(db, "INSERT INTO ads_clients (customer_id, name, token, added_at, managed, last_at, last_cost, last_mode, autopilot) VALUES (?,?,?,?,1,?,1000,'efficiency',?)", id, id, "t" + id, now, now, auto);
    await D.run(db, "INSERT INTO ads_reports (customer_id, json, updated_at) VALUES (?,?,?)", id, JSON.stringify(rep), now);
    await D.run(db, "INSERT INTO ads_history (customer_id, date, cost, profit) VALUES (?,?,1,1)", id, day);
  };
  await put("1", full); await put("2", full);
  assert.deepEqual((await A.featurePulse(db)).dead, []);                    // 두 곳뿐이면 아직 말하지 않음
  await put("3", { ...full, adProfile: "3개", breakdown: { hour: [], device: [1] } });
  await put("4", full, 1);
  const p = await A.featurePulse(db);
  assert.equal(p.clients, 4);
  assert.deepEqual(p.dead.sort(), ["제외 키워드 제안", "성적표 기준 폭", "업체 간 학습 기록"].sort());     // 문구 분포는 한 곳이라도 나왔으니 정상
  assert.equal(p.list.find((x) => x.key === "breakdown.hour").n, 3);
  for (const id of ["1", "2"]) await D.run(db, "INSERT INTO ads_shadow (customer_id, day, item_id, name, op, before_json) VALUES (?,?,'nkw-1','a','eff_down','{}')", id, day);
  assert.ok(!(await A.featurePulse(db)).dead.includes("업체 간 학습 기록"));
});

test("주 1회 계산하는 결과는 다음 날 리포트에 지워지지 않고 8일까지 이어짐 (12-24)", async () => {
  const db = makeEnv().DB;
  await D.run(db, "INSERT INTO ads_clients (customer_id, name, token, added_at, managed) VALUES ('7','a','t7','2026-12-01',1)");
  const save = async (day, extra = {}) => {
    const rep = { generatedAt: day + "T08:00:00+09:00", totals: { cost: 1 }, ...extra };
    await A.saveReport(db, "7", rep, JSON.stringify(rep));
    const j = JSON.parse((await D.first(db, "SELECT json FROM ads_reports WHERE customer_id='7'")).json);
    return [j, (await D.first(db, "SELECT last_backtest FROM ads_clients WHERE customer_id='7'")).last_backtest];
  };
  await save("2026-12-21", { backtest: { stopPrecision: 0.8, upPrecision: 0.6, summary: "s", windows: [] }, demand: { next4: 0.3 } });
  let [j, bt] = await save("2026-12-22");
  assert.equal(j.demand.next4, 0.3); assert.equal(j.weeklyAt.demand, "2026-12-21"); assert.ok(bt.includes("0.8"));
  [j] = await save("2026-12-23");
  assert.equal(j.weeklyAt.backtest, "2026-12-21");                        // 이어 붙여도 만든 날은 그대로
  [j] = await save("2026-12-28", { demand: { next4: 0.1 } });
  assert.equal(j.demand.next4, 0.1); assert.equal(j.weeklyAt.demand, "2026-12-28"); assert.ok(j.backtest);
  [j, bt] = await save("2026-12-30");
  assert.equal(j.backtest, undefined); assert.equal(bt, "");               // 9일 지난 것은 버림
  assert.equal(A.carryWeekly("{깨진", { generatedAt: "2026-12-30" }), false);
});

test("작동 점검: 평소 나오던 결과가 일부 업체에서 한꺼번에 사라지면 찾음 (12-25)", async () => {
  const db = makeEnv().DB, ids = ["1", "2", "3", "4", "5", "6"], DAY = 86400000, base = Date.parse("2026-12-28T00:30:00Z");
  for (const id of ids) await D.run(db, "INSERT INTO ads_clients (customer_id, name, token, added_at, managed) VALUES (?,?,?,'2026-12-01',1)", id, "업체" + id, "t" + id);
  const day = async (i, without = []) => {
    const at = new Date(base + i * DAY).toISOString(), ymd = at.slice(0, 10);
    for (const id of ids) {
      await D.run(db, "UPDATE ads_clients SET last_at=?, last_cost=1000 WHERE customer_id=?", at, id);
      await D.run(db, "INSERT OR REPLACE INTO ads_reports (customer_id, json, updated_at) VALUES (?,?,?)", id, JSON.stringify({ items: [1], ...(without.includes(id) ? {} : { season: { a: 1 } }) }), at);
    }
    const p = await A.featurePulse(db, ymd); await A.savePulse(db, ymd); return p;
  };
  assert.deepEqual((await day(0)).dropped, []);
  await day(1); await day(2);
  assert.deepEqual((await day(3, ["1", "2"])).dropped, []);                // 두 곳은 그날 사정일 수 있음
  const p = await day(4, ["1", "2", "3"]);
  assert.deepEqual(p.dropped, [{ name: "계절 흐름", usual: 6, left: 3 }]);   // 엔진에는 개수만 (업체 이름 없음)
  assert.deepEqual((await A.featurePulse(db, "2027-01-01", true)).dropped[0].lost, ["업체1", "업체2", "업체3"]);
  let q; for (let i = 5; i < 12; i++) q = await day(i, ["1", "2", "3"]);
  assert.deepEqual(q.dropped, []);                                         // 며칠 지나면 새 평소가 되어 스스로 멈춤
  assert.ok(Object.keys(JSON.parse(await D.getSetting(db, A.PULSE_HIST_KEY))).length <= 8);
  await D.run(db, "UPDATE ads_clients SET managed=0 WHERE customer_id IN ('4','5','6')");
  assert.deepEqual((await A.featurePulse(db, "2027-01-08")).dropped, []);  // 관리를 끈 업체는 사라진 게 아님
});

test("시험 키워드가 한도를 차지하는 몫: 처음엔 어림값, 실적이 쌓이면 실제 쓴 돈 (12-25)", () => {
  const rep = { period: { days: 28, until: "2026-12-24" } }, on = (d) => d + "T00:10:00.000Z";     // 09:10 KST
  assert.equal(A.trialDaily(700, { cost: 30 }, rep, on("2026-12-23")), 700);             // 이틀째: 아직 어림값
  assert.equal(A.trialDaily(700, { cost: 30 }, rep, on("2026-12-21")), 300);             // 나흘 치: 어림값의 3/7
  assert.equal(A.trialDaily(700, { cost: 4000 }, rep, on("2026-12-21")), 1000);          // 어림보다 많이 쓰면 실제 (4일에 4,000원)
  assert.equal(A.trialDaily(700, { cost: 70 }, rep, on("2026-12-18")), 10);              // 일주일이면 실제만
  assert.equal(A.trialDaily(700, null, rep, on("2026-12-18")), 700);                     // 표에 없으면 모르는 것, 어림값 그대로
  assert.equal(A.trialDaily(700, { cost: 70 }, { period: { days: 28 } }, on("2026-12-18")), 700);
  assert.equal(A.trialDaily(700, { cost: 70 }, rep, ""), 700);                           // 되돌린 조치는 예전 방식
});
test("새 키워드 한도: 실제로 거의 안 쓰는 시험 키워드가 줄인 몫을 묶어 두지 않음 (12-25)", async () => {
  const env = makeEnv(), db = env.DB, ago = (d) => new Date(Date.now() - d * 86400000).toISOString();
  const day = (d) => new Date(Date.now() + 9 * 3600000 - d * 86400000).toISOString().slice(0, 10);
  const rep = { mode: "efficiency", settings: {}, period: { days: 28, until: day(1) }, totals: { cost: 2800000 },
    items: [{ id: "nkw-cut", level: "keyword", cost: 28000 }, { id: "nkw-new", level: "keyword", cost: 50 },
      ...Array.from({ length: 40 }, (_, i) => ({ id: "nkw-" + i, level: "keyword", cost: 100 }))],
    positiveKeywords: [{ term: "새말", adgroupId: "g", cost: 0, estDaily: 300 }] };
  await D.run(db, "INSERT INTO ads_clients (customer_id, name, token, added_at, managed, autopilot) VALUES ('91','a','t91','2026-01-01',1,1)");
  const act = (item, op, doneAt, before, apply) => D.run(db, `INSERT INTO ads_actions (customer_id, platform, item_id, item_name, action, done_at, before_json, by_who, op, applied, apply_json)
    VALUES ('91','naver',?,?,?,?,?,'auto',?,1,?)`, item, item, op, doneAt, JSON.stringify(before), op, JSON.stringify(apply));
  await act("nkw-cut", "off", ago(5), { perDay: { cost: 1000 } }, {});                    // 하루 1,000원 줄임
  await act("pos:g|시험", "add_keyword", ago(5), {}, { objId: "nkw-new", estDaily: 1000 }); // 어림 1,000원, 실제 하루 10원
  const g = await A.spendGuard(db, { customer_id: "91", max_daily_cost: 0 }, rep);
  const u = g.used;
  assert.equal(u.down, -1000); assert.equal(u.trialEst, 1000); assert.ok(u.trialNow < 400, String(u.trialNow));
  assert.doesNotMatch(String(g.check("pos:g|새말", "add_keyword", {}).reason || ""), /줄인 광고비만큼만/);
  g.commit(900);
  assert.match(g.check("pos:g|새말", "add_keyword", {}).reason, /줄인 광고비만큼만/);        // 줄인 몫을 넘으면 그대로 막음
  rep.items[1].cost = 12000;                                                              // 어림보다 많이 쓰면: 시험이 몫을 다 쓰는 중
  const why = (await A.spendGuard(db, { customer_id: "91", max_daily_cost: 0 }, rep)).check("pos:g|새말", "add_keyword", {}).reason;
  assert.equal(why, A.TRIAL_FULL);
  let r;
  for (const d of ["2026-12-23", "2026-12-24", "2026-12-25"]) r = await A.noteTaskState(db, "91", "expand", { ok: true, done: [], skipped: [{ name: "새말", reason: "예전 이유" }] }, d);
  assert.ok(r.stuck);
  for (const d of ["2026-12-26", "2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30"]) r = await A.noteTaskState(db, "91", "expand", { ok: true, done: [], skipped: [{ name: "새말", reason: why }] }, d);
  assert.deepEqual((await A.stuckTasks(db, "2026-12-30")).map((x) => x.task), []);
  assert.equal(r.stuck, undefined);                                                       // 기다리는 것은 '멈춤 의심'이 아님
  r = await A.noteTaskState(db, "91", "expand", { ok: true, done: [], skipped: [{ name: "새말", reason: why }] }, "2027-01-06");
  assert.ok(r.stuck);                                                                     // 열흘 넘게 이어지면 그래도 알림
});

test("추적 코드가 페이지에서 사라지면 이틀째부터 알리고, 다시 보이면 멈춤", async () => {
  const pg = (wcs, status = 200, url = "https://shop.example/a/?n=1") => ({ url, wcs, status });
  const rep = (...pages) => ({ tracking: { status: "ok", pages }, alerts: [] });
  const d1 = rep(pg(true)), d2 = rep(pg(false, 200, "https://shop.example/a?n=2")), d3 = rep(pg(false));
  assert.equal(A.trackLost(null, d1, "2026-12-01"), false);
  assert.equal(A.trackLost(JSON.stringify(d1), d2, "2026-12-02"), true);
  assert.equal(d2.alerts.length, 0);                                            // 첫날은 기록만
  A.trackLost(JSON.stringify(d2), d3, "2026-12-03");
  assert.deepEqual(d3.alerts.map((a) => [a.type, a.level]), [["trackLost", "주의"]]);
  assert.match(d3.alerts[0].detail, /^12월 2일부터/);
  const down = rep(pg(false, 0)); A.trackLost(JSON.stringify(d3), down, "2026-12-04");
  assert.equal(down.tracking.lost[0].since, "2026-12-02");                      // 페이지가 안 열린 날도 이어 셈
  assert.equal(A.trackLost(JSON.stringify(down), rep(pg(true)), "2026-12-05"), false);
  for (const x of [pg(false, 500), pg(false, 0)]) assert.equal(A.trackLost(JSON.stringify(d1), rep(x), "2026-12-02"), false);   // 오류 페이지는 다른 경고가 말함
  assert.equal(A.trackLost(JSON.stringify(rep(pg(false))), rep(pg(false)), "2026-12-02"), false);                              // 원래 없던 곳
  assert.equal(A.trackLost("{", { tracking: null }), false);
});

test("자동 운영이 도중에 끊기면 '오늘 이미 했음'으로 묻히지 않음: 바꾼 것이 없으면 다시 할 수 있고, 콘솔에 첫날부터 보임", async () => {
  await A.syncClients(env.DB, [{ id: "5099", name: "끊김시험" }]);
  await D.run(env.DB, "UPDATE ads_clients SET enabled=1, autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5099'");
  const rep = { mode: "profit", generatedAt: new Date().toISOString(), totals: {}, alerts: [], items: [], period: { since: "2026-11-10", until: "2026-11-30", days: 21 } };
  await A.saveReport(env.DB, "5099", rep, JSON.stringify(rep));
  const c = await A.getClient(env.DB, "5099"), day = "2026-12-02";
  const mine = async () => (await A.stuckTasks(env.DB, day)).filter((x) => x.customerId === "5099" && x.task === "abtest");
  // 일 도중의 저장소 오류를 흉내: 한도 계산(ads_history 읽기 등 아무 조회)에서 던짐
  let broken = true;
  const db = new Proxy(env.DB, { get(t, k) {
    if (k === "prepare") return (q) => { if (broken && /FROM ads_actions/.test(q) && !/MAX\(id\)|COUNT\(\*\) AS n FROM ads_actions WHERE customer_id=\? AND id>/.test(q) && inTask) throw new TypeError("일부러"); if (/MAX\(id\)/.test(q)) inTask = true; return t.prepare(q); };
    const v = t[k]; return typeof v === "function" ? v.bind(t) : v;
  } });
  let inTask = false;
  const a = await A.autopilotRun(envKeys, db, c, "abtest", {}, day);
  assert.equal(a.fault, true); assert.equal(a.retry, true); assert.match(a.error, /TypeError/);
  assert.equal((await mine()).length, 1); assert.equal((await mine())[0].fault, true);
  broken = false; inTask = false;
  const b = await A.autopilotRun(envKeys, db, c, "abtest", {}, day);
  assert.ok(!b.fault && !/오늘 이미/.test(String(b.skipped)), JSON.stringify(b));
  assert.equal((await mine()).length, 0);
  assert.match((await A.autopilotRun(envKeys, db, c, "abtest", {}, day)).skipped, /오늘 이미/);
  // 서버가 통째로 끊겨 끝난 기록이 없는 날: 다시 하지는 않되 '이미 했음'이라고 하지 않음
  await A.takeQuota(env.DB, "autoday:abtest:5099", 1, "2026-12-03");
  const d = await A.autopilotRun(envKeys, env.DB, c, "abtest", {}, "2026-12-03");
  assert.equal(d.fault, true); assert.ok(!d.retry); assert.match(d.error, /끝났다는 기록이 없음/);
});

test("예산 옮기기 되돌리기: 줄인 쪽이 역효과면 받은 쪽부터 함께 되돌리고, 짝을 못 되돌리면 그대로 둠 (한쪽만 되돌리면 총 광고비가 늘어남)", async () => {
  A.setReadbackRetryMs(0);
  const day = (n) => new Date(Date.now() + 9 * 3600000 - n * 86400000).toISOString().slice(0, 10), at = (n, s = 0) => new Date(Date.now() - n * 86400000 + s * 1000).toISOString();
  for (const [id, winLive] of [["5221", 23000], ["5222", 30000], ["5223", 23000]]) {      // 두 번째는 사람이 받은 쪽 예산을 바꿔 둠, 세 번째는 하루 뒤에 이어서 올린 짝
    await A.syncClients(env.DB, [{ id, name: "지어낸" + id }]);
    await D.run(env.DB, "UPDATE ads_clients SET autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id=?", id);
    const rep = { generatedAt: new Date().toISOString(), mode: "profit", alerts: [], settings: { step: 0.2, marginConfirmed: true }, period: { since: day(29), until: day(1), days: 28 }, totals: { cost: 1120000, profit: 500000, conv: 60, sales: 3000000 },
      items: [], campaigns: [{ id: "cmp-a", name: "줄인곳", level: "campaign", verdict: "감액", cost: 280000, clk: 300, sales: 300000, profit: 0 }, { id: "cmp-b", name: "받은곳", level: "campaign", verdict: "증액", cost: 600000, clk: 600, sales: 3000000, profit: 700000 }] };
    await A.saveReport(env.DB, id, rep, JSON.stringify(rep));
    for (const [item, op, b, a, s] of [["cmp-a", "budget_down", 20000, 17000, 0], ["cmp-b", "budget_up", 20000, 23000, id === "5223" ? 86400 : 2]])
      await D.run(env.DB, `INSERT INTO ads_actions (customer_id, platform, item_id, item_name, level, action, done_at, before_json, by_who, op, applied, apply_json) VALUES (?,'naver',?,?,'campaign','예산',?,?,'auto',?,1,?)`,
        id, item, item, at(32, s), JSON.stringify({ since: day(60), until: day(33), days: 28, perDay: item === "cmp-a" ? { cost: 18000, clk: 20, sales: 120000, profit: 40000 } : { cost: 20000, clk: 20, sales: 100000, profit: 20000 } }), op,
        JSON.stringify({ level: "campaign", field: "budget", objId: item, beforeValue: b, afterValue: a, tag: "shift", ...(id === "5223" && op === "budget_down" ? { pair: { id: "cmp-b", amount: 3000 } } : {}) }));
    const st = { "cmp-a": { nccCampaignId: "cmp-a", dailyBudget: 17000, useDailyBudget: true }, "cmp-b": { nccCampaignId: "cmp-b", dailyBudget: winLive, useDailyBudget: true } };
    const r = await runAP(envKeys, env.DB, await A.getClient(env.DB, id), "undo", { fetchImpl: naverMock(st).fn });
    if (id !== "5222") assert.deepEqual([st["cmp-a"].dailyBudget, st["cmp-b"].dailyBudget], [20000, 20000], JSON.stringify(r));
    else { assert.deepEqual([st["cmp-a"].dailyBudget, st["cmp-b"].dailyBudget], [17000, 30000], JSON.stringify(r)); assert.ok(r.skipped.some((x) => /한쪽만 되돌리면/.test(x.reason)), JSON.stringify(r)); }
  }
});

test("막힌 항목이 앞자리를 차지해도 뒤의 후보 차례가 옴: 진 문구 끄기 · 예산 올리기", async () => {
  const day = 86400000, ids = Array.from({ length: 7 }, (_, i) => `nad-q${i}`), camps = ["cmp-q0", "cmp-q1", "cmp-q2"];
  await A.syncClients(env.DB, [{ id: "5301", name: "지어낸 가게" }]);
  await D.run(env.DB, "UPDATE ads_clients SET autopilot=1, managed=1, autopilot_plus=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5301'");
  const store = { groupAds: [{ nccAdId: "nad-win" }] };
  for (const id of ids) store[id] = { nccAdId: id, nccAdgroupId: "grp-q", userLock: false };
  for (const id of camps) store[id] = { nccCampaignId: id, dailyBudget: 10000, useDailyBudget: true };
  const rep = { generatedAt: new Date().toISOString(), mode: "profit", totals: { cost: 2800000, profit: 900000 }, settings: { step: 0.1 }, alerts: [],
    period: { since: new Date(Date.now() - 28 * day).toISOString().slice(0, 10), until: new Date().toISOString().slice(0, 10), days: 28 }, items: [],
    campaigns: camps.map((id) => ({ id, campaignId: id, name: id, verdict: "증액", cost: 280000 })),
    adTests: ids.map((id) => ({ adgroupId: "grp-q", loserAdId: id, loser: id, campaign: "c" })),
    budgetLimited: camps.map((id) => ({ campaignId: id, campaign: id, budget: 10000, verdict: "증액", steady: true })) };
  await A.saveReport(env.DB, "5301", rep, JSON.stringify(rep));
  // 앞의 다섯 문구와 두 캠페인은 자동 운영이 바꾼 뒤 사람이 직접 되돌려 둔 것
  for (const id of [...ids.slice(0, 5), ...camps.slice(0, 2)]) await D.run(env.DB, `INSERT INTO ads_actions (customer_id, platform, item_id, item_name, level, campaign, action, memo, done_at, before_json, by_who, op, applied, apply_json)
    VALUES ('5301','naver',?,?,'ad','c','','',?,'{}','auto','off',1,?)`, id, id, new Date(Date.now() - 10 * day).toISOString(), JSON.stringify({ driftAt: new Date(Date.now() - 9 * day).toISOString(), drift: 0 }));
  const c = await A.getClient(env.DB, "5301"), o = { fetchImpl: naverMock(store).fn };
  const ab = await runAP(envKeys, env.DB, c, "abtest", o, "2026-11-30");
  assert.deepEqual(ab.done.map((x) => x.name), ["진 문구: nad-q5", "진 문구: nad-q6"], JSON.stringify(ab));
  const b = await runAP(envKeys, env.DB, c, "budget", o, "2026-11-30");
  assert.deepEqual(b.done.map((x) => x.name), ["cmp-q2"], JSON.stringify(b));
});

test("되지 않는 후보가 앞에 몰려 있어도 뒤의 후보가 며칠 안에 차례를 받음: 새 키워드 · 입찰가", async () => {
  const day = 86400000, start = Date.parse("2027-04-05T23:10:00Z");
  await A.syncClients(env.DB, [{ id: "5302", name: "지어낸 가게" }]);
  await D.run(env.DB, "UPDATE ads_clients SET autopilot=1, managed=1, autopilot_plus=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5302'");
  const bids = new Map(), added = [];
  // 광고비가 큰 60개는 올리기(한도에 막힘), 그 다음 60개는 이미 최저 입찰가, 마지막 5개만 실제로 내릴 수 있음
  const items = Array.from({ length: 125 }, (_, i) => ({ id: `nkw-h${i}`, name: `키워드${i}`, campaign: "c", adgroupId: "grp-h", clk: 100, cost: 900000 - i * 1000, sales: i < 60 ? 9000000 : 0, profit: i < 60 ? 900000 : -5000, verdict: i < 60 ? "증액" : "감액" }));
  items.forEach((x, i) => bids.set(x.id, i >= 60 && i < 120 ? 70 : 1000));
  const fetchImpl = async (u, init) => {
    const path = new URL(String(u)).pathname, m = init.method, id = path.split("/").pop(), body = init.body ? JSON.parse(init.body) : null;
    const j = (status, data) => ({ ok: status < 300, status, json: async () => data });
    if (m === "GET" && bids.has(id)) return j(200, { nccKeywordId: id, nccAdgroupId: "grp-h", bidAmt: bids.get(id), useGroupBidAmt: false, userLock: false });
    if (m === "GET" && path === "/ncc/keywords") return j(200, []);
    if (m === "GET" && id === "grp-h") return j(200, { nccAdgroupId: "grp-h", bidAmt: 500 });
    if (m === "PUT") { for (const o of body) bids.set(o.nccKeywordId, o.bidAmt); return j(200, body); }
    if (m === "POST") { if (/^안되는/.test(body[0].keyword)) return j(400, { title: "등록할 수 없는 키워드" }); added.push(body[0].keyword); return j(200, [{ nccKeywordId: `nkw-t${added.length}`, keyword: body[0].keyword }]); }
    return j(404, {});
  };
  mock.timers.enable({ apis: ["Date"], now: start });
  try {
    for (let d = 0; d < 6; d++) {
      mock.timers.setTime(start + d * day);
      const rep = { generatedAt: new Date().toISOString(), mode: "profit", totals: { cost: 28000000, profit: 9000000 }, settings: { step: 0.2 }, alerts: [], items,
        period: { since: new Date(Date.now() - 28 * day).toISOString().slice(0, 10), until: new Date().toISOString().slice(0, 10), days: 28 },
        positiveKeywords: [...Array.from({ length: 40 }, (_, i) => `안되는말${i}`), "되는말1", "되는말2"].map((term) => ({ term, adgroupId: "grp-h", campaign: "c", cost: 0, clk: 0, bid: 300, estDaily: 1000 })) };
      await A.saveReport(env.DB, "5302", rep, JSON.stringify(rep));
      const c = await A.getClient(env.DB, "5302");
      await runAP(envKeys, env.DB, c, "bids", { fetchImpl });
      await runAP(envKeys, env.DB, c, "expand", { fetchImpl });
    }
  } finally { mock.timers.reset(); }
  assert.deepEqual(items.slice(120).map((x) => bids.get(x.id) < 1000), [true, true, true, true, true], "내릴 수 있는 키워드가 차례를 못 받음");
  assert.deepEqual(added.sort(), ["되는말1", "되는말2"]);
});

test("쇼핑 상품 입찰가: 확인 전이면 손해 상품 하나만 낮춰 보고, 네이버 값이 맞을 때만 풀림 (안 되면 이유를 남기고 매일 되풀이하지 않음)", async () => {
  for (const works of [true, false]) {
    const e = makeEnv(); await ensureSchema(e.DB);
    const keys = { ...e, NAVER_ADS_API_KEY: "k", NAVER_ADS_SECRET: "s" }, puts = [], bid = { "nad-s1": 500, "nad-s2": 500, "nad-s3": 500 };
    await A.syncClients(e.DB, [{ id: "5303", name: "지어낸 가게" }]);
    await D.run(e.DB, "UPDATE ads_clients SET autopilot=1, managed=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5303'");
    const rep = { generatedAt: new Date().toISOString(), mode: "profit", totals: { cost: 280000, profit: 1000 }, settings: { step: 0.2 }, alerts: [], items: [],
      period: { since: "2026-11-02", until: "2026-11-29", days: 28 },
      shoppingProducts: [["nad-s1", "증액"], ["nad-s2", "감액"], ["nad-s3", "감액"]].map(([id, verdict], i) => ({ id, name: id, campaign: "c", adgroupId: "grp-s", verdict, cost: 90000 - i, clk: 90 })) };
    await A.saveReport(e.DB, "5303", rep, JSON.stringify(rep));
    const fetchImpl = async (u, init) => {
      const id = new URL(String(u)).pathname.split("/").pop(), j = (status, data) => ({ ok: status < 300, status, json: async () => data });
      if (init.method === "PUT") { puts.push(id); if (!works) return j(400, { title: "거절" }); bid[id] = JSON.parse(init.body).adAttr.bidAmt; return j(200, {}); }
      return bid[id] ? j(200, { nccAdId: id, nccAdgroupId: "grp-s", userLock: false, adAttr: { bidAmt: bid[id], useGroupBidAmt: false } }) : j(404, {});
    };
    const go = async () => { await D.run(e.DB, "DELETE FROM ads_limits WHERE k LIKE 'autoday:%'"); return A.autopilotRun(keys, e.DB, await A.getClient(e.DB, "5303"), "bids", { fetchImpl }, "2026-12-01"); };
    const first = await go();
    assert.deepEqual(puts, ["nad-s2"], JSON.stringify(first));
    assert.equal((await A.verifiedOf(e.DB)).shop, works);
    const next = await go();
    if (works) assert.ok(puts.includes("nad-s3") && bid["nad-s2"] === 400);
    else { assert.equal(puts.length, 1); assert.match(JSON.stringify(next.skipped), /쇼핑 상품 3개.*6일 뒤 다시/); }
  }
});

test("운영 콘솔 '실제 주문이 있었나요?': 0건이 이어지는 자동 운영 고객만 묻고, 답을 저장하고, 그새 바뀐 구간의 답은 받지 않음", async () => {
  const e = makeEnv(); await ensureSchema(e.DB);
  await A.syncClients(e.DB, [{ id: "5304", name: "끊긴 가게" }, { id: "5305", name: "잘되는 가게" }]);
  await D.run(e.DB, "UPDATE ads_clients SET autopilot=1, managed=1");
  const day = (n) => new Date(Date.now() + 9 * 3600000 - n * 86400000).toISOString().slice(0, 10);
  for (const id of ["5304", "5305"]) for (let n = 1; n <= 40; n++)
    await D.run(e.DB, "INSERT INTO ads_history (customer_id, date, cost, profit, conv, sales, clk) VALUES (?,?,?,?,?,?,?)", id, day(n), 5000, 0, id === "5304" && n <= 10 ? 0 : 1, 0, 50);
  const { superAds } = await import("../src/adsPages.js"), url = new URL("https://app.ur-team.com/super/ads");
  const base = { db: e.DB, env: e, user: { id: 1, role: "SUPERADMIN", email: "s@e.kr" }, csrf: "c", query: url.searchParams, url, request: new Request(url) };
  const panel = async () => ((await (await superAds(base)).text()).match(/id="ads-sold"[\s\S]*?<\/section>/) || [""])[0];
  const p1 = await panel();
  assert.match(p1, /끊긴 가게/); assert.doesNotMatch(p1, /잘되는 가게/); assert.match(p1, /답을 기다림 1곳/); assert.match(p1, /8일째/);
  const from = p1.match(/name="from" value="([\d-]+)"/)[1], post = (sold, f) => A.superAdsSold({ ...base, params: { id: "5304" }, form: new URLSearchParams({ sold, from: f }) });
  await post("0", "2020-01-01"); assert.equal(await A.soldAnswer(e.DB, "5304"), null);
  await post("0", from); assert.equal((await A.soldAnswer(e.DB, "5304")).sold, false); assert.match(await panel(), /주문이 없었음<\/b>으로 답함/);
  await post("1", from); assert.match(await panel(), /주문이 있었음<\/b>으로 답함/);
});

test("분석에 '지금 못 넣는 광고그룹'을 알려 줌: 겨루는 중인 새 문구 · 등록이 안 된 홍보문구, 확장 운영 고객만", async () => {
  const e = makeEnv(); await ensureSchema(e.DB);
  const keys = { ...e, NAVER_ADS_API_KEY: "k", NAVER_ADS_SECRET: "s" };
  await A.syncClients(e.DB, [{ id: "5306", name: "지어낸 가게" }]);
  await D.run(e.DB, "UPDATE ads_clients SET autopilot=1, managed=1, autopilot_plus=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5306'");
  const rep = { generatedAt: new Date().toISOString(), mode: "profit", totals: { cost: 280000, profit: 1000 }, settings: {}, alerts: [], items: [], period: { since: "2026-11-02", until: "2026-11-29", days: 28 },
    adCopy: [{ adId: "nad-a", adgroupId: "grp-a", groupAds: 1, suggestions: [{ headline: "새 제목", description: "지어낸 설명 문구입니다" }] }],
    extensionIdeas: ["grp-b", "grp-c"].map((adgroupId) => ({ adgroup: adgroupId, adgroupId, promo: ["지어낸 혜택"] })) };
  await A.saveReport(e.DB, "5306", rep, JSON.stringify(rep));
  const fetchImpl = async (u, init) => {
    const url = new URL(String(u)), id = url.pathname.split("/").pop(), j = (status, data) => ({ ok: status < 300, status, json: async () => data });
    if (init.method === "GET" && id === "nad-a") return j(200, { nccAdId: "nad-a", nccAdgroupId: "grp-a", type: "TEXT_45", ad: { headline: "옛 제목", description: "설명", pc: { final: "https://example.com" }, mobile: { final: "https://example.com" } } });
    if (init.method === "GET" && id === "ad-extensions") return url.search.includes("grp-b") ? j(500, {}) : j(200, []);
    if (init.method === "GET" && id.startsWith("grp-")) return j(200, { nccAdgroupId: id, adgroupType: "WEB_SITE", pcChannelId: "bsn-1", mobileChannelId: "bsn-1" });
    if (init.method === "POST") return j(200, { nccAdId: "nad-n1", nccAdExtensionId: "ext-n1" });
    return j(200, []);
  };
  const r = await A.autopilotRun(keys, e.DB, await A.getClient(e.DB, "5306"), "copy", { fetchImpl }, "2026-12-01");
  assert.deepEqual(r.done.map((x) => x.op).sort(), ["add_ad", "add_ext"], JSON.stringify(r));
  assert.deepEqual(await A.restGroups(e.DB, "5306"), { copy: ["grp-a"], ext: ["grp-b"], tried: {} });
  // 겨뤄서 진 것 · 지운 것 · 반려된 것만 '써 본 문구'로 알려 줌, 아직 겨루는 것 · 다시 켠 것 · 남의 고객 것은 아님
  const put = (op, item, ap, undone = "", cid = "5306") => D.run(e.DB, `INSERT INTO ads_actions (customer_id, platform, item_id, item_name, action, op, done_at, by_who, applied, undone_at, apply_json)
    VALUES (?,'naver',?,'x','x',?,?,'auto',1,?,?)`, cid, item, op, new Date().toISOString(), undone, typeof ap === "string" ? ap : JSON.stringify(ap));
  const ad = (n, head, more = {}, undone = "", cid) => put("add_ad", `copy:nad-${n}`, { level: "ad", objId: `nad-t${n}`, adgroupId: "grp-t", afterValue: head, ...more }, undone, cid);
  await ad(1, "진 문구", { fresh: ["진 문구", "진 문구 둘"] }); await put("off", "nad-t1", {});
  await ad(2, "지운 문구"); await put("del_ad", "nad-t2", {});
  await ad(3, "반려된 문구", { rejected: true }, "2026-12-01");
  await ad(4, "겨루는 문구"); await ad(5, "다시 켠 문구"); await put("off", "nad-t5", {}, "2026-12-01");
  await put("add_ad", "copy:nad-9", "{깨진 기록");
  await ad(6, "남의 문구", {}, "2026-12-01", "5307");
  assert.deepEqual((await A.restGroups(e.DB, "5306")).tried, { "grp-t": ["반려된 문구", "지운 문구", "진 문구", "진 문구 둘"] });
});

test("새로 만들기: 기록부터 남기고 등록 · 홍보문구 답이 끊겨도 다음 날 번호를 찾음 · 보내지 않은 문구는 기록하지 않음 · 지우기 확인", async () => {
  const e = makeEnv(); await ensureSchema(e.DB);
  const keys = { ...e, NAVER_ADS_API_KEY: "k", NAVER_ADS_SECRET: "s" };
  await A.syncClients(e.DB, [{ id: "5311", name: "지어낸 가게" }]);
  await D.run(e.DB, "UPDATE ads_clients SET autopilot=1, managed=1, autopilot_plus=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id='5311'");
  const texts = ["제목하나", "제목둘", "제목셋"].map((text) => ({ linkType: "HEADLINE", assetData: { text } })).concat(["설명 하나입니다", "설명 둘입니다"].map((text) => ({ linkType: "DESCRIPTION", assetData: { text } })));
  const rsa = { nccAdId: "nad-a", nccAdgroupId: "grp-a", type: "RSA_AD", ad: { pc: { final: "https://example.com" }, mobile: { final: "https://example.com" } }, assets: texts };
  const rep = { generatedAt: new Date().toISOString(), mode: "profit", totals: { cost: 280000, profit: 1000 }, settings: {}, alerts: [], items: [], period: { since: "2026-11-02", until: "2026-11-29", days: 28 },
    adCopy: [{ adId: "nad-a", adgroupId: "grp-a", groupAds: 1, suggestions: [{ headline: "제목하나", description: "설명 하나입니다" }] }],
    extensionIdeas: [{ adgroup: "지어낸 그룹", adgroupId: "grp-b", promo: ["지어낸 혜택"] }] };
  await A.saveReport(e.DB, "5311", rep, JSON.stringify(rep));
  const exts = [], posts = []; let listOk = true, lose = true, gone = false;
  const acts = () => D.all(e.DB, "SELECT id, op, apply_json FROM ads_actions WHERE customer_id='5311' ORDER BY id");
  const fetchImpl = async (u, init) => {
    const url = new URL(String(u)), id = url.pathname.split("/").pop(), j = (status, data) => ({ ok: status < 300, status, json: async () => data });
    if (init.method === "GET" && id === "nad-a") return j(200, rsa);
    if (init.method === "GET" && id === "nad-lost") return gone ? j(404, {}) : j(200, { nccAdId: "nad-lost", userLock: true });
    if (init.method === "GET" && id === "ad-extensions") return listOk ? j(200, exts) : j(503, {});
    if (init.method === "GET" && id.startsWith("ext-")) return j(200, exts.find((x) => x.nccAdExtensionId === id));
    if (init.method === "GET" && id.startsWith("grp-")) return j(200, { nccAdgroupId: id, adgroupType: "WEB_SITE", pcChannelId: "bsn-1", mobileChannelId: "bsn-1" });
    if (init.method === "POST") {
      posts.push({ path: url.pathname, logged: (await acts()).length });
      exts.push({ ...JSON.parse(init.body), nccAdExtensionId: `ext-n${posts.length}`, regTm: new Date().toISOString() });
      if (lose) throw new Error("timeout");
      return j(200, exts.at(-1));
    }
    return j(200, []);
  };
  const c = await A.getClient(e.DB, "5311"), run = () => A.autopilotRun(keys, e.DB, c, "copy", { fetchImpl }, "2026-12-01");
  await run();
  assert.deepEqual(posts, [{ path: "/ncc/ad-extensions", logged: 1 }]);      // 문구는 새로울 것이 없어 보내지도 적지도 않음, 홍보문구는 보내기 전에 적음
  assert.deepEqual((await acts()).map((a) => a.op), ["add_ext"]);
  listOk = false; await A.settleUncertain(keys, e.DB, c, { fetchImpl });
  assert.equal((await acts()).length, 1);                                       // 못 읽은 날은 그대로
  listOk = true; await A.settleUncertain(keys, e.DB, c, { fetchImpl });
  assert.equal(JSON.parse((await acts())[0].apply_json).objId, "ext-n1");
  // 예전 방식으로 번호 없이 '됐음'으로 남은 문구 기록도 정리
  const add = (op, ap) => D.run(e.DB, `INSERT INTO ads_actions (customer_id, platform, item_id, item_name, action, op, done_at, by_who, applied, undone_at, apply_json) VALUES ('5311','naver','x','x','x',?,?,'auto',1,'',?)`, op, new Date(Date.now() - 86400000).toISOString(), JSON.stringify(ap));
  await add("add_ad", { level: "ad", field: "userLock", objId: "", adgroupId: "grp-a", created: true, afterValue: "없는 문구", status: 0 });
  await A.settleUncertain(keys, e.DB, c, { fetchImpl: async (u, i) => (new URL(String(u)).pathname === "/ncc/ads" ? { ok: true, status: 200, json: async () => [rsa] } : fetchImpl(u, i)) });
  assert.deepEqual((await acts()).map((a) => a.op), ["add_ext"]);
  // 지우기 답이 끊김: 아직 있으면 기록을 지워 다시 할 수 있게, 없어졌으면 지운 것으로
  for (const g of [false, true]) {
    gone = g; await add("del_ad", { level: "ad", objId: "nad-lost", adgroupId: "grp-a", status: "uncertain" });
    await A.settleUncertain(keys, e.DB, c, { fetchImpl });
    assert.equal((await acts()).filter((a) => a.op === "del_ad").length, g ? 1 : 0);
  }
  // 기록을 못 남기면 네이버에도 보내지 않음
  lose = false; exts.length = 0; posts.length = 0;
  await D.run(e.DB, "DELETE FROM ads_actions WHERE customer_id='5311'");
  await D.run(e.DB, "CREATE TRIGGER stop_log BEFORE INSERT ON ads_actions BEGIN SELECT RAISE(ABORT,'full'); END");
  await A.autopilotRun(keys, e.DB, c, "copy", { fetchImpl }, "2026-12-08").catch(() => {});
  assert.equal(posts.length, 0);
});

test("옮기다 만 예산: 올리기가 안 된 짝을 다음 날 한 번만 이어서 · 사람이 바꿨거나 나흘이 지나면 그대로", async () => {
  A.setReadbackRetryMs(0);
  const rep = { generatedAt: new Date().toISOString(), mode: "profit", alerts: [], settings: { step: 0.2, marginConfirmed: true }, period: { days: 28 },
    totals: { cost: 300000, profit: 50000 }, items: [
      { id: "cmp-loss", name: "손해캠페인", level: "campaign", verdict: "감액", cost: 140000, profit: -20000 },
      { id: "cmp-win", name: "잘되는캠페인", level: "campaign", verdict: "증액", cost: 160000, profit: 70000 }],
    budgetShift: [{ from: "손해캠페인", fromId: "cmp-loss", to: "잘되는캠페인", toId: "cmp-win", amount: 3000 }] };
  let n = 5230;
  // 첫날: 줄이기는 되고 올리기는 네이버가 답하지 않음 (실제로도 안 바뀜)
  const start = async () => {
    const id = String(n++);
    await A.syncClients(env.DB, [{ id, name: "이어서" + id }]);
    await D.run(env.DB, "UPDATE ads_clients SET enabled=0, autopilot=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id=?", id);
    await A.saveReport(env.DB, id, rep, JSON.stringify(rep));
    const store = { "cmp-loss": { nccCampaignId: "cmp-loss", dailyBudget: 20000, useDailyBudget: true }, "cmp-win": { nccCampaignId: "cmp-win", dailyBudget: 20000, useDailyBudget: true } };
    const m = naverMock(store), c = await A.getClient(env.DB, id);
    await runAP(envKeys, env.DB, c, "shift", { fetchImpl: async (u, i) => (i.method === "PUT" && String(u).includes("cmp-win") ? new Response("{}", { status: 500 }) : m.fn(u, i)) });
    const now = () => [store["cmp-loss"].dailyBudget, store["cmp-win"].dailyBudget];
    assert.deepEqual(now(), [17000, 20000]);
    const later = (days) => D.run(env.DB, "UPDATE ads_actions SET done_at=? WHERE customer_id=?", new Date(Date.now() - days * 86400000).toISOString(), id);
    return { id, c, store, m, now, later, run: () => runAP(envKeys, env.DB, c, "shift", { fetchImpl: m.fn }), settle: () => A.settleUncertain(envKeys, env.DB, c, { fetchImpl: m.fn }) };
  };
  let t = await start();
  await t.later(1);
  await t.run();
  assert.deepEqual(t.now(), [17000, 20000]);                 // 올리기가 됐는지 아직 모르면 하지 않음
  await t.settle();                                          // 아침 확인: 안 된 것으로 확정
  const r = await t.run();
  assert.deepEqual(t.now(), [17000, 23000], JSON.stringify(r));
  assert.equal(r.done.length, 1);
  await t.run();
  assert.deepEqual(t.now(), [17000, 23000]);                 // 두 번 올리지 않음
  // 사람이 준 쪽 예산을 다시 바꿨으면 이어서 하지 않음
  t = await start(); await t.later(1); await t.settle(); t.store["cmp-loss"].dailyBudget = 20000;
  await t.run(); assert.deepEqual(t.now(), [20000, 20000]);
  // 나흘 지난 것은 하지 않음
  t = await start(); await t.later(1); await t.settle(); await t.later(4);
  await t.run(); assert.equal(t.store["cmp-win"].dailyBudget, 20000);
});

test("심사에서 거절된 AI 문구: 끈 지 4주 뒤 · 지금도 꺼져 있고 거절 상태일 때만 지워 자리를 비움, 하나가 막히면 다음 것", async () => {
  const e = makeEnv(); await ensureSchema(e.DB);
  const keys = { ...e, NAVER_ADS_API_KEY: "k", NAVER_ADS_SECRET: "s" }, ago = (n) => new Date(Date.now() - n * 86400000).toISOString();
  let cid = 5320;
  const bad = { userLock: true, inspectStatus: "REJECTED" };
  const run = async (list, del = () => 200) => {      // list: [번호, 네이버의 지금 상태, 기록에 더할 것, 끈 지 며칠, 그 문구에 한 조치]
    const id = String(cid++), gone = [];
    await A.syncClients(e.DB, [{ id, name: "지어낸 가게" + id }]);
    await D.run(e.DB, "UPDATE ads_clients SET autopilot=1, managed=1, autopilot_plus=1, margin_confirmed=1, autopilot_on_at='2026-01-01' WHERE customer_id=?", id);
    const rep = { generatedAt: new Date().toISOString(), mode: "profit", totals: { cost: 280000, profit: 1000 }, settings: {}, alerts: [], items: [], period: { since: "2026-11-02", until: "2026-11-29", days: 28 },
      adCopy: [{ adId: "nad-a", adgroupId: "grp-a", groupAds: 1, slotsFull: true, suggestions: [] }], extensionIdeas: [] };
    await A.saveReport(e.DB, id, rep, JSON.stringify(rep));
    const put = (op, item, ap, days, undone, by = "auto") => D.run(e.DB, `INSERT INTO ads_actions (customer_id, platform, item_id, item_name, action, op, done_at, by_who, applied, undone_at, apply_json) VALUES (?,'naver',?,?,'x',?,?,?,1,?,?)`,
      id, item, item, op, ago(days), by, undone, JSON.stringify(ap));
    for (const [n, , ap, days, act] of list) {
      await put("add_ad", `copy:${n}`, { level: "ad", field: "userLock", created: true, objId: `nad-${n}`, adgroupId: "grp-a", afterValue: "문구" + n, rejected: true, ...ap }, days + 2, ago(days));
      if (act) await put("off", `nad-${n}`, {}, days, "", act);
    }
    const fetchImpl = async (u, init) => {
      const n = new URL(String(u)).pathname.split("/").pop(), j = (status, data) => ({ ok: status < 300, status, json: async () => data }), hit = list.find((x) => `nad-${x[0]}` === n);
      if (init.method === "DELETE") { const st = del(n); gone.push(n); return j(st, {}); }
      return hit ? j(200, { nccAdId: n, nccAdgroupId: "grp-a", ...hit[1] }) : j(200, []);
    };
    const r = await A.autopilotRun(keys, e.DB, await A.getClient(e.DB, id), "copy", { fetchImpl }, "2026-12-01");
    return { r, gone };
  };
  const ok = await run([["r1", bad, {}, 40], ["r2", bad, {}, 40]]);
  assert.deepEqual(ok.gone, ["nad-r1"], JSON.stringify(ok.r));                        // 한 번에 하나
  assert.deepEqual(ok.r.done.map((x) => x.op), ["del_ad"]);
  for (const [why, x] of Object.entries({ "아직 4주 안 됨": ["r1", bad, {}, 20], "다시 켬": ["r1", { ...bad, userLock: false }, {}, 40], "다시 심사해 통과": ["r1", { userLock: true, inspectStatus: "APPROVED" }, {}, 40],
    "사람이 끈 것": ["r1", bad, { byHuman: true }, 40], "거절이 아니라 되돌린 것": ["r1", bad, { rejected: false }, 40], "사람이 손댐": ["r1", bad, {}, 40, "operator"], "다른 광고그룹": ["r1", bad, { adgroupId: "grp-z" }, 40] }))
    assert.deepEqual((await run([x])).gone, [], why);
  const next = await run([["r1", bad, {}, 40], ["r2", bad, {}, 40]], (n) => (n === "nad-r1" ? 400 : 200));
  assert.deepEqual([next.gone, next.r.done.length], [["nad-r1", "nad-r2"], 1]);     // 네이버가 하나를 거절하면 다음 것
  assert.deepEqual((await run([["r1", bad, {}, 40], ["r2", bad, {}, 40]], () => 500)).gone, ["nad-r1"]);      // 지워졌을 수 있으면 멈춤
});

test("되돌리기 (매출을 모르는 고객): 클릭 몇 번의 우연한 단가 · 계정 전체가 함께 오른 단가는 이 조치 탓이 아님", async () => {
  const day = (n) => new Date(Date.parse("2026-12-20T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
  const mk = (clk0, cpc0, clk1, cpc1) => {
    const row = { id: 1, platform: "naver", item_id: "nkw-y", item_name: "Y", op: "bid_down", done_at: "2026-12-20T01:00:00.000Z", applied: 1, undone_at: "",
      before_json: JSON.stringify({ cost: clk0 * cpc0, clk: clk0, sales: 0, profit: -clk0 * cpc0, days: 28, since: day(-28), until: day(-1), perDay: { cost: Math.round(clk0 * cpc0 / 28), clk: Math.round(clk0 / 2.8) / 10, sales: 0, profit: -Math.round(clk0 * cpc0 / 28) } }) };
    const rep = { mode: "efficiency", period: { since: day(1), until: day(28), days: 28 }, totals: {}, items: [{ id: "nkw-y", cost: clk1 * cpc1, clk: clk1, sales: 0, profit: -clk1 * cpc1 }] };
    return { row, rep, e: A.actionEffect(row, rep, null, day(30)) };
  };
  assert.equal(mk(280, 1000, 224, 1500).e.worse, true);        // 클릭이 넉넉하고 확실히 비싸짐
  assert.equal(mk(28, 1000, 6, 1400).e.worse, false);          // 클릭 6번의 +40% 는 우연일 수 있음
  assert.equal(mk(28, 1000, 14, 2000).e.worse, true);          // 적어도 두 배면 확실
  const db = makeEnv().DB, x = mk(280, 1000, 224, 1500);
  // 계정: 하루 60번 클릭, 이 항목(하루 10번 → 8번)을 뺀 다른 항목의 단가만 바꿔 봄
  const fill = async (cid, cpc, clk = 50) => { for (let i = -28; i <= 28; i++) if (i) await D.run(db, "INSERT INTO ads_history (customer_id, date, cost, profit, clk, conv, sales) VALUES (?,?,?,0,?,0,0)", cid, day(i),
    i < 0 ? 10000 + clk * 1000 : 12000 + clk * cpc, clk + (i < 0 ? 10 : 8)); };
  await fill("9111", 1000); await fill("9112", 1400); await fill("9113", 600); await fill("9114", 3000, 0.5);
  const w = (cid) => A.worseThanAccount(db, cid, x.row, x.e, x.rep);
  assert.equal(await w("9111"), true);       // 다른 항목은 그대로인데 이것만 오름
  assert.equal(await w("9112"), false);      // 다른 항목도 40% 오름
  assert.equal(await w("9113"), true);       // 다른 항목이 싸진 것은 이 항목 탓을 더하지 않음 (기준은 그대로)
  assert.equal(await w("9114"), true);       // 견줄 다른 클릭이 거의 없으면 보정하지 않음
  assert.equal(await w("9115"), true);       // 일별 기록 없음
});

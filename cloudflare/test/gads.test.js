// 구글 광고 '승인형 적용' (googleAds.js): 가짜 구글 서버로 미리보기 · 적용 · 되돌리기 · 안전장치를 확인
// 실행: node --experimental-sqlite --test cloudflare/test/gads.test.js
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import { ensureSchema } from "../src/schema.js";
import * as A from "../src/ads.js";
import * as G from "../src/googleAds.js";

let env, keys;
const CID = "1234567890";
const KEYS = { GOOGLE_ADS_DEVELOPER_TOKEN: "devtoken-123456", GOOGLE_ADS_CLIENT_ID: "x.apps.googleusercontent.com",
  GOOGLE_ADS_CLIENT_SECRET: "GOCSPX-secret", GOOGLE_ADS_REFRESH_TOKEN: "1//refresh-token-abcdefghij", GOOGLE_ADS_LOGIN_CUSTOMER_ID: "111-222-3333" };

// 가짜 구글: 키워드 · 캠페인 · 예산 · 제외 키워드를 기억하고, 바꾸기 요청을 그대로 반영
function googleMock(state) {
  const calls = [];
  const j = (status, data) => ({ ok: status < 300, status, json: async () => data });
  const fn = async (u, init) => {
    const url = String(u);
    const body = init.body && !String(init.body).includes("grant_type") ? JSON.parse(init.body) : init.body;
    calls.push({ url, body, headers: init.headers });
    if (url.includes("oauth2.googleapis.com")) return j(200, { access_token: "at-1", expires_in: 3600 });
    if (url.endsWith(":search")) {
      const q = body.query;
      if (q.includes("FROM ad_group_criterion")) {
        const res = q.match(/resource_name = '([^']+)'/)[1];
        const k = state.kw[res];
        return j(200, { results: k ? [{ adGroupCriterion: { status: k.status, cpcBidMicros: String(k.bid * 1e6), keyword: { text: k.text } }, campaign: { biddingStrategyType: k.bidding || "MANUAL_CPC" } }] : [] });
      }
      if (q.includes("FROM campaign_criterion")) return j(200, { results: state.negatives.map((n) => ({ campaignCriterion: { resourceName: n.rn, keyword: { text: n.text, matchType: "EXACT" } } })) });
      if (q.includes("FROM campaign")) {
        const id = q.match(/campaign\.id = (\d+)/)[1];
        const c = state.camps[id];
        if (!c) return j(200, { results: [] });
        return j(200, { results: [{ campaign: { status: "ENABLED", campaignBudget: c.budgetRn, biddingStrategyType: c.type, biddingStrategy: c.portfolio || undefined,
          maximizeConversionValue: c.type === "MAXIMIZE_CONVERSION_VALUE" ? { targetRoas: c.troas } : undefined, targetRoas: c.type === "TARGET_ROAS" ? { targetRoas: c.troas } : undefined },
        campaignBudget: { amountMicros: String(c.budget * 1e6), explicitlyShared: !!c.shared } }] });
      }
    }
    if (url.endsWith(":mutate")) {
      const op = body.operations[0];
      if (url.includes("adGroupCriteria")) {
        const k = state.kw[op.update.resourceName];
        if (op.update.cpcBidMicros) k.bid = Number(op.update.cpcBidMicros) / 1e6;
        if (op.update.status) k.status = op.update.status;
        return j(200, { results: [{ resourceName: op.update.resourceName }] });
      }
      if (url.includes("campaignBudgets")) {
        const c = Object.values(state.camps).find((x) => x.budgetRn === op.update.resourceName);
        c.budget = Number(op.update.amountMicros) / 1e6;
        return j(200, { results: [{ resourceName: op.update.resourceName }] });
      }
      if (url.includes("campaigns:")) {
        const id = op.update.resourceName.split("/").pop();
        const v = (op.update.maximizeConversionValue || op.update.targetRoas || {}).targetRoas;
        state.camps[id].troas = v;
        return j(200, { results: [{ resourceName: op.update.resourceName }] });
      }
      if (url.includes("campaignCriteria")) {
        if (op.create) { const rn = `customers/${CID}/campaignCriteria/${op.create.campaign.split("/").pop()}~9${state.negatives.length}`; state.negatives.push({ rn, text: op.create.keyword.text }); return j(200, { results: [{ resourceName: rn }] }); }
        if (op.remove) { state.negatives = state.negatives.filter((n) => n.rn !== op.remove); return j(200, { results: [{ resourceName: op.remove }] }); }
      }
    }
    return j(404, { error: { status: "NOT_FOUND", message: "?" } });
  };
  return { calls, fn };
}
const kwRn = `customers/${CID}/adGroupCriteria/55~66`;
const freshState = () => ({
  kw: { [kwRn]: { bid: 700, status: "ENABLED", text: "보온 텀블러" } },
  camps: { "103": { type: "TARGET_ROAS", troas: 3.5, budget: 80000, budgetRn: `customers/${CID}/campaignBudgets/9103` },
    "105": { type: "MAXIMIZE_CONVERSION_VALUE", troas: 0, budget: 50000, budgetRn: `customers/${CID}/campaignBudgets/9105` },
    "107": { type: "TARGET_ROAS", troas: 4, portfolio: `customers/${CID}/biddingStrategies/1`, budget: 10000, budgetRn: "b7" } },
  negatives: [],
});
const report = (extra = {}) => ({
  channel: "google", generatedAt: new Date().toISOString(), account: { id: "123-456-7890", name: "t" },
  period: { since: "2026-11-15", until: "2026-12-12", days: 28 }, totals: { cost: 28 * 100000 },
  proposals: [
    { id: "kw:55~66:bid_down", op: "bid_down", unit: "won", name: "보온 텀블러", target: { campaignId: "102", adgroupId: "55", criterionId: "66" }, before: 700, after: 560 },
    { id: "kw:55~66:pause", op: "pause", unit: "status", name: "보온 텀블러", target: { campaignId: "102", adgroupId: "55", criterionId: "66" }, before: "ENABLED", after: "PAUSED" },
    { id: "neg:102|중고 텀블러", op: "negative", unit: "text", name: "중고 텀블러", target: { campaignId: "102", text: "중고 텀블러", match: "EXACT" }, before: "", after: "[중고 텀블러]" },
    { id: "cmp:103:troas_up", op: "troas_up", unit: "roas", name: "선물", target: { campaignId: "103" }, before: 3.5, after: 4.5 },
    { id: "cmp:107:troas_up", op: "troas_up", unit: "roas", name: "포트폴리오", target: { campaignId: "107" }, before: 4, after: 4.4 },
    { id: "cmp:105:budget_up", op: "budget_up", unit: "won", name: "특가", target: { campaignId: "105", budget: "x" }, before: 50000, after: 60000 },
  ],
  ...extra,
});
const acct = () => G.getAccount(env.DB, CID);

before(async () => {
  env = makeEnv();
  await ensureSchema(env.DB);
  keys = { ...env, ...KEYS };
  await G.saveAccount(env.DB, CID, G.normalizeAccount((k) => ({ name: "가상몰", margin: "35" })[k]));
});
beforeEach(async () => {
  await env.DB.prepare("DELETE FROM gads_actions").run();
  G.forgetTokens();
});

test("바뀔 값은 지금 값 기준으로 다시 계산하고 ±30%(목표 수익률 ±15%)를 넘지 않는다", () => {
  assert.deepEqual(G.proposeValue("bid_down", 700, 560), { after: 560, note: "" });
  assert.equal(G.proposeValue("bid_down", 700, 300).after, 490);          // −30% 에서 멈춤
  assert.match(G.proposeValue("bid_down", 700, 800).error, /방향/);       // 그 사이 구글에서 내려간 경우
  assert.equal(G.proposeValue("budget_up", 50000, 90000).after, 65000);
  assert.equal(G.proposeValue("troas_up", 3.5, 4.5).after, 4.02);
  assert.match(G.proposeValue("pause", "PAUSED").error, /이미 꺼져/);
});

test("미리보기는 구글을 읽기만 하고, 적용은 화면이 본 값과 같을 때만 바꾼다 · 7일 안에 또 못 바꾼다 · 되돌리기", async () => {
  const st = freshState(), g = googleMock(st), o = { fetchImpl: g.fn, by: "운영자" };
  const a = await acct();
  const pv = await G.applyProposal(keys, env.DB, a, { proposalId: "kw:55~66:bid_down", preview: true }, report(), o);
  assert.equal(pv.ok, true);
  assert.equal(pv.before, "700원");
  assert.equal(pv.after, "560원");
  assert.equal(g.calls.filter((c) => c.url.endsWith(":mutate")).length, 0, "미리보기는 바꾸지 않음");
  const hdr = g.calls.find((c) => c.url.endsWith(":search")).headers;
  assert.equal(hdr["login-customer-id"], "1112223333");
  assert.equal(hdr["developer-token"], KEYS.GOOGLE_ADS_DEVELOPER_TOKEN);

  st.kw[kwRn].bid = 650;     // 그 사이 누가 구글에서 바꿈 → 화면이 본 값과 달라 멈춤
  assert.match((await G.applyProposal(keys, env.DB, a, { proposalId: "kw:55~66:bid_down", expected: pv.expected }, report(), o)).error, /바뀌었/);
  st.kw[kwRn].bid = 700;
  const r = await G.applyProposal(keys, env.DB, a, { proposalId: "kw:55~66:bid_down", expected: pv.expected }, report(), o);
  assert.equal(r.ok, true);
  assert.equal(st.kw[kwRn].bid, 560);
  const mut = g.calls.find((c) => c.url.endsWith("adGroupCriteria:mutate")).body.operations[0];
  assert.deepEqual(mut, { update: { resourceName: kwRn, cpcBidMicros: "560000000" }, updateMask: "cpc_bid_micros" });
  assert.match((await G.applyProposal(keys, env.DB, a, { proposalId: "kw:55~66:pause", preview: true }, report(), o)).error, /7일/);

  const [act] = await G.listActions(env.DB, CID);
  assert.equal(act.by_name, "운영자");
  assert.equal((await G.undoAction(keys, env.DB, a, act.id, o)).ok, true);
  assert.equal(st.kw[kwRn].bid, 700);
  assert.match((await G.undoAction(keys, env.DB, a, act.id, o)).error, /이미 되돌렸/);
});

test("되돌리기는 그 사이 사람이 구글에서 바꾼 값을 덮어쓰지 않는다", async () => {
  const st = freshState(), o = { fetchImpl: googleMock(st).fn };
  const a = await acct();
  assert.equal((await G.applyProposal(keys, env.DB, a, { proposalId: "kw:55~66:pause", expected: "ENABLED>PAUSED" }, report(), o)).ok, true);
  assert.equal(st.kw[kwRn].status, "PAUSED");
  st.kw[kwRn].status = "ENABLED";
  const [act] = await G.listActions(env.DB, CID);
  assert.match((await G.undoAction(keys, env.DB, a, act.id, o)).error, /바뀌었/);
});

test("제외 키워드: 이미 있으면 막고, 만든 것은 되돌리기로 지운다", async () => {
  const st = freshState(), o = { fetchImpl: googleMock(st).fn };
  const a = await acct();
  const r = await G.applyProposal(keys, env.DB, a, { proposalId: "neg:102|중고 텀블러", expected: ">[중고 텀블러]" }, report(), o);
  assert.equal(r.ok, true);
  assert.equal(st.negatives.length, 1);
  await env.DB.prepare("DELETE FROM gads_actions").run();
  assert.match((await G.applyProposal(keys, env.DB, a, { proposalId: "neg:102|중고 텀블러", preview: true }, report(), o)).error, /이미 제외/);
  st.negatives = [];
  await G.applyProposal(keys, env.DB, a, { proposalId: "neg:102|중고 텀블러", expected: ">[중고 텀블러]" }, report(), o);
  const [act] = await G.listActions(env.DB, CID);
  assert.match(act.resource, /campaignCriteria\/102~/);
  assert.equal((await G.undoAction(keys, env.DB, a, act.id, o)).ok, true);
  assert.equal(st.negatives.length, 0);
});

test("목표 광고 수익률: 한 번에 15%, 포트폴리오 전략은 건드리지 않음, 14일에 한 번", async () => {
  const st = freshState(), g = googleMock(st), o = { fetchImpl: g.fn };
  const a = await acct();
  const pv = await G.applyProposal(keys, env.DB, a, { proposalId: "cmp:103:troas_up", preview: true }, report(), o);
  assert.equal(pv.after, "402%");
  assert.match(pv.note, /15%/);
  assert.equal((await G.applyProposal(keys, env.DB, a, { proposalId: "cmp:103:troas_up", expected: pv.expected }, report(), o)).ok, true);
  assert.equal(st.camps["103"].troas, 4.02);
  assert.equal(g.calls.find((c) => c.url.endsWith("campaigns:mutate")).body.operations[0].updateMask, "target_roas.target_roas");
  await env.DB.prepare("UPDATE gads_actions SET done_at=?").bind(new Date(Date.now() - 10 * 86400000).toISOString()).run();
  assert.match((await G.applyProposal(keys, env.DB, a, { proposalId: "cmp:103:troas_up", preview: true }, report(), o)).error, /14일/);
  assert.match((await G.applyProposal(keys, env.DB, a, { proposalId: "cmp:107:troas_up", preview: true }, report(), o)).error, /포트폴리오/);
});

test("하루 광고비 상한을 넘는 예산 올림은 막는다", async () => {
  const st = freshState(), o = { fetchImpl: googleMock(st).fn };
  await G.saveAccount(env.DB, CID, G.normalizeAccount((k) => ({ name: "가상몰", margin: "35", max_daily_cost: "105000" })[k]));
  const a = await acct();
  assert.match((await G.applyProposal(keys, env.DB, a, { proposalId: "cmp:105:budget_up", preview: true }, report(), o)).error, /상한/);
  await G.saveAccount(env.DB, CID, G.normalizeAccount((k) => ({ name: "가상몰", margin: "35", max_daily_cost: "0" })[k]));
  const ok = await G.applyProposal(keys, env.DB, await acct(), { proposalId: "cmp:105:budget_up", expected: "50000>60000" }, report(), o);
  assert.equal(ok.ok, true);
  assert.equal(st.camps["105"].budget, 60000);
});

test("가상 리포트는 미리보기만 · 오래된 리포트는 적용하지 않음 · 열쇠가 없으면 알려 줌", async () => {
  const a = await acct();
  const demo = report({ account: { demo: true } });
  const pv = await G.applyProposal({}, env.DB, a, { proposalId: "kw:55~66:bid_down", preview: true }, demo, {});
  assert.equal(pv.demo, true);
  assert.match((await G.applyProposal({}, env.DB, a, { proposalId: "kw:55~66:bid_down", expected: "560" }, demo, {})).error, /가상/);
  assert.match((await G.applyProposal({}, env.DB, a, { proposalId: "kw:55~66:bid_down", preview: true }, report(), {})).error, /열쇠/);
  const old = report({ generatedAt: new Date(Date.now() - 4 * 86400000).toISOString() });
  assert.match((await G.applyProposal(keys, env.DB, a, { proposalId: "kw:55~66:bid_down", expected: "700>560" }, old, { fetchImpl: googleMock(freshState()).fn })).error, /오래/);
});

test("연동 API: 계정 목록 · 리포트 올리기는 연동 키로만, 등록 안 된 계정 · 이상한 제안은 거절", async () => {
  const token = await A.issueSyncToken(env.DB);
  const call = (method, path, body, tok = token) => A.handleApi({ env, db: env.DB, url: new URL("https://x" + path),
    request: new Request("https://x" + path, { method, headers: { authorization: `Bearer ${tok}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }) });
  assert.equal((await call("GET", "/ads/api/gads/accounts", null, "wrong-token-xxxxxxxxxx")).status, 401);
  const list = await (await call("GET", "/ads/api/gads/accounts")).json();
  assert.equal(list.accounts[0].customerId, "123-456-7890");
  assert.equal(list.accounts[0].settings.margin, 35);
  assert.equal((await call("PUT", "/ads/api/gads/reports/9999999999", report())).status, 404);
  const bad = report(); bad.proposals[0].target.criterionId = "1 OR 1=1";
  assert.equal((await call("PUT", `/ads/api/gads/reports/${CID}`, bad)).status, 400);
  assert.equal((await call("PUT", `/ads/api/gads/reports/${CID}`, report())).status, 200);
  assert.equal((await G.getReport(env.DB, CID)).proposals.length, 6);
});

test("개발자 토큰 없이도 준비됨: 구글이 2026-09 에 없앤 값이라 머리글에 싣지 않는다", async () => {
  const k = { ...KEYS }; delete k.GOOGLE_ADS_DEVELOPER_TOKEN;
  assert.equal(G.googleAdsReady(k), true);
  assert.deepEqual(G.missingKeys({}), ["GOOGLE_ADS_CLIENT_ID", "GOOGLE_ADS_CLIENT_SECRET", "GOOGLE_ADS_REFRESH_TOKEN"]);
  G.forgetTokens();
  const st = freshState(), g = googleMock(st);
  const a = await acct();
  const pv = await G.applyProposal(k, env.DB, a, { proposalId: "kw:55~66:bid_down", preview: true }, report(), { fetchImpl: g.fn, by: "운영자" });
  assert.equal(pv.ok, true);
  assert.equal("developer-token" in g.calls.find((c) => c.url.endsWith(":search")).headers, false);
  assert.match(G.hintOf({ code: "CLOUD_PROJECT_NOT_APPROVED_FOR_PRODUCTION" }), /Explorer/);
});

test("연결 확인: 로그인 · 볼 수 있는 계정 · 관리자 계정 아래 광고주(등록 여부 표시), 아무것도 바꾸지 않는다", async () => {
  G.forgetTokens();
  const calls = [];
  const j = (status, data) => ({ ok: status < 300, status, json: async () => data });
  const fetchImpl = async (u, init) => {
    const url = String(u); calls.push({ url, init });
    if (url.includes("oauth2.googleapis.com")) return j(200, { access_token: "at-c", expires_in: 3600 });
    if (url.endsWith("customers:listAccessibleCustomers")) return j(200, { resourceNames: ["customers/1112223333", "customers/1234567890", "customers/5556667777"] });
    if (url.includes("/customers/1112223333/googleAds:search")) return j(200, { results: [
      { customerClient: { id: "1112223333", manager: true } }, { customerClient: { id: "1234567890", descriptiveName: "가상몰", manager: false, testAccount: false, status: "ENABLED" } },
      { customerClient: { id: "5556667777", descriptiveName: "새 광고주", manager: false, testAccount: true, status: "ENABLED" } },
      { customerClient: { id: "9990001111", descriptiveName: "하위 관리자", manager: true } }] });
    return j(404, {});
  };
  const r = await G.checkConnection(keys, env.DB, { fetchImpl });
  assert.equal(r.ok, true);
  assert.equal(r.steps.length, 3);
  assert.match(r.steps[2].text, /광고 계정 2개 \(테스트 계정 1개\)/);
  assert.deepEqual(r.children.map((c) => [c.dashed, c.registered, c.test]), [["123-456-7890", true, false], ["555-666-7777", false, true]]);
  assert.equal(calls.some((c) => c.url.endsWith(":mutate")), false);

  const bad = async (u) => String(u).includes("oauth2") ? j(400, { error: "invalid_grant" }) : j(404, {});
  G.forgetTokens();
  const r2 = await G.checkConnection(keys, env.DB, { fetchImpl: bad });
  assert.equal(r2.ok, false);
  assert.match(r2.steps[0].text, /갱신 토큰/);
  assert.match((await G.checkConnection({}, env.DB)).steps[0].text, /열쇠가 없습니다/);
});

test("계정 찾기: 하위 관리자 아래 · 관리자 계정 밖의 계정까지, 겹치면 한 번만, 하나가 막혀도 나머지는 보임", async () => {
  G.forgetTokens();
  const j = (status, data) => ({ ok: status < 300, status, json: async () => data }), asked = [], c = (id, name, o = {}) => ({ customerClient: { id, descriptiveName: name, status: "ENABLED", ...o } });
  const fetchImpl = async (u, init) => {
    const url = String(u); if (url.includes("oauth2")) return j(200, { access_token: "t", expires_in: 3600 });
    if (url.endsWith("listAccessibleCustomers")) return j(200, { resourceNames: ["1112223333", "7000000001", "7000000002", "7000000003"].map((x) => `customers/${x}`) });
    const id = url.match(/customers\/(\d+)\//)[1]; asked.push([id, init.headers["login-customer-id"]]); assert.doesNotMatch(init.body, /level\s*[<=]/);
    if (id === "1112223333") return j(200, { results: [c(id, "우리", { manager: true, level: 0 }), c("6000000001", "하위", { manager: true }), c("6000000002", "하위 안 가게", { level: 2 })] });
    if (id === "7000000001") return j(200, JSON.parse(init.body).query.endsWith("FROM customer") ? { results: [{ customer: { id, descriptiveName: "밖의 가게", status: "ENABLED" } }] } : {});      // 관리자가 아니면 아래 목록이 비어 있음
    if (id === "7000000002") return j(200, { results: [c(id, "다른 관리자", { manager: true }), c("6000000002", "하위 안 가게"), c("7000000009", "다른 관리자 안 가게")] });
    return j(403, { error: {} });
  };
  const r = await G.checkConnection(keys, env.DB, { fetchImpl });
  assert.equal(r.ok, true); assert.deepEqual(r.children.map((x) => [x.id, !!x.outside]), [["6000000002", false], ["7000000001", true], ["7000000009", true]]);
  assert.deepEqual(asked, [["1112223333", "1112223333"], ["7000000001", "7000000001"], ["7000000002", "7000000002"], ["7000000003", "7000000003"], ["7000000001", "7000000001"]]);
  assert.match(r.steps.map((x) => x.text).join("|"), /아래 광고 계정 1개\|.*밖에서 더 찾은 광고 계정 2개.*\|.*열 수 없는 계정 1개/);
  assert.deepEqual(G.newClients(r.children)[1], { id: "7000000001", name: "밖의 가게", outside: true });
  // 추가: 관리자 계정 밖의 것에만 초대. 열쇠가 없어 못 보내면 그렇다고 말한다
  const { setSetting } = await import("../src/db.js"), { superGadsFound } = await import("../src/gadsPages.js"), url = new URL("http://localhost/super/gads/found"), real = globalThis.fetch, sent = [];
  const add = async (e, ...ids) => { await setSetting(env.DB, G.GADS_WATCH_KEY, JSON.stringify({ found: G.newClients(r.children) })); const f = new URLSearchParams(); for (const i of ids) f.append("id", i);
    const x = await superGadsFound({ db: env.DB, env: { ...e, DB: env.DB }, form: f, url, user: { id: null, name: "운영" }, request: new Request(url, { method: "POST" }) }); return new URL(x.headers.get("location"), url).searchParams.get("msg"); };
  globalThis.fetch = async (u, init) => { if (String(u).includes("oauth2")) return j(200, { access_token: "t", expires_in: 3600 }); if (String(u).endsWith("customerClientLinks:mutate")) { sent.push(JSON.parse(init.body).operation.create.clientCustomer); return j(200, { result: { resourceName: "x" } }); } return j(200, { results: [] }); };
  try {
    assert.match(await add(keys, "6000000002", "7000000001"), /2곳을 추가했습니다. 1곳에는 관리자 계정 연결 초대를 보냈습니다/); assert.deepEqual(sent, ["customers/7000000001"]);
    assert.match(await add({}, "7000000009"), /1곳을 추가했습니다.*밖|다른 관리자 안 가게: .*보내지 못했습니다/); assert.equal(sent.length, 1);
  } finally { globalThis.fetch = real; for (const i of ["6000000002", "7000000001", "7000000009"]) await G.deleteAccount(env.DB, i); }
});

test("구글 연결 상태: 수락 대기 · 끊김을 할 일에 띄우고, 끊긴 날 한 번만 알리고, 읽지 못하면 그대로 둔다", async () => {
  const { makeEnv: mk } = await import("./shim.js"), { ensureSchema: es } = await import("../src/schema.js"), { linkTodo } = await import("../src/adsFound.js"), { acceptAsk } = await import("../src/gadsPages.js");
  const db = mk().DB; await es(db);
  for (const [id, name] of [["1000000001", "대기<b>"], ["1000000002", "끊김"], ["1000000003", "정상"], ["1000000004", "안봄"]]) { await G.saveAccount(db, id, G.normalizeAccount((k) => ({ name })[k])); await db.prepare("UPDATE gads_accounts SET managed=? WHERE customer_id=?").bind(id.endsWith("4") ? 0 : 1, id).run(); }
  const acc = await G.listAccounts(db), t = Date.parse("2026-12-20T01:00:00Z"), day = 86400000, m = (o) => new Map(Object.entries(o));
  const base = { "1000000001": "PENDING", "1000000002": "INACTIVE", "1000000003": "ACTIVE", "1000000004": "INACTIVE" };
  const a = await G.saveWaits(db, acc, m(base), t); assert.deepEqual(a.lost, [{ name: "끊김", st: "INACTIVE" }]); assert.deepEqual(Object.keys(a.now), ["1000000001", "1000000002"]);
  assert.deepEqual((await G.saveWaits(db, acc, m(base), t + day)).lost, [], "이튿날 또 알리지 않음"); assert.equal(Object.keys((await G.saveWaits(db, acc, null, t + day)).now).length, 2);
  const todo = (await linkTodo(db, t + 3 * day)).join("|"); assert.match(todo, /끊긴 광고주 1곳.*끊김<\/a> \(3일째\).*\|.*기다리는 광고주 1곳.*대기&lt;b&gt;<\/a> \(3일째\)/); assert.doesNotMatch(todo, /안봄|정상/);
  await G.saveWaits(db, acc, m({ ...base, "1000000001": "ACTIVE", "1000000002": "ACTIVE" }), t); assert.deepEqual(await linkTodo(db, t), []);
  const k = acceptAsk("꽃집", "100-000-0001"); assert.match(k, /100-000-0001/); assert.match(k, /pf\.kakao\.com\/_AITdn\/chat/); assert.doesNotMatch(k, /\u2014/);
});

test("매일 아침 분석 지킴이: 09:30 전엔 쉼 · 하루 한 번 · 연결 끊김과 리포트 안 온 계정을 알림", async () => {
  const { getSetting, setSetting } = await import("../src/db.js");
  await env.DB.prepare("UPDATE gads_accounts SET created_at='2026-01-01 00:00:00'").run();
  await env.DB.prepare("DELETE FROM gads_reports").run();
  await setSetting(env.DB, G.GADS_WATCH_KEY, "");
  await env.DB.prepare("INSERT OR IGNORE INTO users (email, password_hash, salt, name, role) VALUES ('ops@example.com','x','y','운영','SUPERADMIN')").run();
  const day = "2026-12-15";
  assert.equal((await G.watchGads(env, Date.parse(`${day}T00:10:00Z`))).skipped, "early");      // 09:10 KST
  const mails = [];
  const send = async (m) => { mails.push(m); return { sent: true }; };
  const gone = async () => ({ ok: false, status: 400, json: async () => ({ error: "invalid_grant" }) });
  G.forgetTokens();
  const r = await G.watchGads({ ...keys, DB: env.DB }, Date.parse(`${day}T01:00:00Z`), send, { fetchImpl: gone });
  assert.equal(r.problems.length, 2);
  assert.match(r.problems[0], /연결이 끊겼/);
  assert.match(r.problems[1], /안 올라온 계정 1곳: 가상몰/);
  assert.equal(mails.length >= 1, true);
  assert.match(mails[0].subject, /구글 광고/);
  assert.equal(JSON.parse(await getSetting(env.DB, G.GADS_WATCH_KEY)).problems.length, 2);
  assert.equal((await G.watchGads({ ...keys, DB: env.DB }, Date.parse(`${day}T03:00:00Z`), send)).skipped, "done");

  // 다음 날: 연결 정상 · 리포트도 왔으면 조용히
  await G.saveReport(env.DB, CID, { ...report(), generatedAt: "2026-12-16T00:00:00Z" });
  G.forgetTokens();
  const ok = async () => ({ ok: true, status: 200, json: async () => ({ access_token: "a", expires_in: 3600 }) });
  const before = mails.length;
  const r2 = await G.watchGads({ ...keys, DB: env.DB }, Date.parse("2026-12-16T01:00:00Z"), send, { fetchImpl: ok });
  assert.deepEqual(r2.problems, []);
  assert.equal(mails.length, before);
});

test("광고주 연결 초대: 연결 상태를 읽고, 없으면 관리자 계정에서 초대를 보낸다 (이미 연결 · 이미 초대는 그대로)", async () => {
  G.forgetTokens();
  const j = (status, data) => ({ ok: status < 300, status, json: async () => data });
  const linkErr = (code) => j(400, { error: { status: "INVALID_ARGUMENT", details: [{ errors: [{ errorCode: { managerLinkError: code }, message: code }] }] } });
  const mk = (rows, onMutate) => {
    const calls = [];
    const fn = async (u, init) => {
      const url = String(u); calls.push({ url, body: init.body });
      if (url.includes("oauth2")) return j(200, { access_token: "at-l", expires_in: 3600 });
      if (url.endsWith("/customers/1112223333/googleAds:search")) return j(200, { results: rows });
      if (url.endsWith("/customers/1112223333/customerClientLinks:mutate")) return onMutate(JSON.parse(init.body));
      return j(404, {});
    };
    return { calls, fn };
  };
  const row = (id, status) => ({ customerClientLink: { clientCustomer: `customers/${id}`, status } });
  // 취소 뒤 다시 연결된 계정은 '연결됨', 처음 보는 계정은 기록 없음
  const m1 = mk([row("1234567890", "CANCELED"), row("1234567890", "ACTIVE"), row("5556667777", "PENDING")], () => j(200, {}));
  const links = await G.clientLinks(keys, { fetchImpl: m1.fn });
  assert.equal(links.get("1234567890"), "ACTIVE");
  assert.equal(links.get("5556667777"), "PENDING");
  assert.equal(G.linkBlocked(links, "555-666-7777"), true);
  assert.equal(G.linkBlocked(links, "1234567890"), false);
  assert.equal(G.linkBlocked(links, "9998887777"), false);      // 기록 없음 = 하위 관리자 아래일 수 있어 막지 않음
  assert.equal((await G.connectClient(keys, "1234567890", { fetchImpl: m1.fn })).state, "ACTIVE");
  assert.equal((await G.connectClient(keys, "5556667777", { fetchImpl: m1.fn })).state, "PENDING");
  assert.equal(m1.calls.some((c) => c.url.endsWith(":mutate")), false, "이미 연결 · 초대된 계정엔 다시 보내지 않는다");

  // 새 계정: 초대를 보낸다
  let sent = null;
  const m2 = mk([], (b) => { sent = b; return j(200, { result: { resourceName: "customers/1112223333/customerClientLinks/9998887777~1" } }); });
  const r = await G.connectClient(keys, "999-888-7777", { fetchImpl: m2.fn });
  assert.equal(r.state, "INVITED");
  assert.match(r.text, /수락/);
  assert.deepEqual(sent, { operation: { create: { clientCustomer: "customers/9998887777", status: "PENDING" } } });

  // 구글이 거절: 이미 초대 · 이미 연결은 정상으로, 그 밖은 이유를 보여 준다
  assert.equal((await G.connectClient(keys, "9998887777", { fetchImpl: mk([], () => linkErr("ALREADY_INVITED_BY_THIS_MANAGER")).fn })).state, "PENDING");
  assert.equal((await G.connectClient(keys, "9998887777", { fetchImpl: mk([], () => linkErr("ALREADY_MANAGED_BY_THIS_MANAGER")).fn })).state, "ACTIVE");
  const bad = await G.connectClient(keys, "9998887777", { fetchImpl: mk([], () => linkErr("TOO_MANY_MANAGERS")).fn });
  assert.equal(bad.state, "FAILED");
  assert.match(bad.text, /관리자 계정이 너무 많습니다/);
  // 열쇠가 없으면 보내지 않고 알려 줌, 관리자 계정 번호를 광고 계정으로 넣으면 거절
  assert.equal((await G.connectClient({}, "9998887777")).state, "SKIPPED");
  assert.match((await G.inviteClient(keys, "111-222-3333", { fetchImpl: m2.fn })).error, /올바르지/);
});

test("바꾼 기록 API: 반영한 것만 (되돌린 것 · 60일 지난 것 빼고), 대상은 객체로", async () => {
  await env.DB.prepare("DELETE FROM gads_actions").run();
  const ins = (op, status, done) => env.DB.prepare("INSERT INTO gads_actions (customer_id, proposal_id, op, name, target, before_v, after_v, status, done_at) VALUES (?,?,?,?,?,?,?,?,?)")
    .bind(CID, "p", op, "텀블러", JSON.stringify({ campaignId: "1", adgroupId: "2", criterionId: "3" }), "700", "560", status, done).run();
  await ins("bid_down", "applied", new Date().toISOString());
  await ins("bid_up", "undone", new Date().toISOString());
  await ins("pause", "applied", new Date(Date.now() - 70 * 86400000).toISOString());
  const jres = (v, s = 200) => ({ v, s });
  const r = await G.handleGadsApi({ env, db: env.DB, path: `/ads/api/gads/actions/${CID}`, method: "GET", jres });
  assert.equal(r.v.actions.length, 1);
  assert.equal(r.v.actions[0].op, "bid_down");
  assert.equal(r.v.actions[0].label, "입찰가 낮춤");
  assert.equal(r.v.actions[0].target.criterionId, "3");
});

test("고객사 주간 요약 메일: 월요일 10시 뒤 한 번 · 받을 이메일이 있는 계정만 · 지난주 바꾼 것과 효과를 싣는다", async () => {
  const { setSetting } = await import("../src/db.js");
  const a0 = await acct();
  // 저장 폼에 이메일이 없으면(다른 저장 경로) 원래 값을 지우지 않는다
  await G.saveAccount(env.DB, CID, G.normalizeAccount((k) => ({ name: "가상몰", margin: "35", report_email: "  Boss@Example.com " })[k], a0));
  assert.equal((await acct()).report_email, "boss@example.com");
  await G.saveAccount(env.DB, CID, G.normalizeAccount((k) => ({ name: "가상몰", margin: "35" })[k], await acct()));
  assert.equal((await acct()).report_email, "boss@example.com");
  assert.equal(G.normalizeAccount((k) => ({ report_email: "아무거나" })[k], await acct()).reportEmail, "");

  const mon = "2026-12-14";                     // 월요일
  const now = Date.parse(`${mon}T02:00:00Z`);  // 11:00 KST
  await setSetting(env.DB, `gads_weekly:${CID}`, "");
  await G.saveReport(env.DB, CID, { ...report(), generatedAt: `${mon}T00:00:00Z`, mode: "profit",
    totals: { cost: 2800000, sales: 9000000, realRoas: 3.2, profit: 350000 },
    effects: [{ actionId: 1, op: "negative", label: "제외 검색어", name: "중고 <텀블러>", verdict: "좋아짐", before: { cost: 41000 }, after: { cost: 0 } }],
    effectsSummary: { measured: 1, better: 1, worse: 0, profitGain: 0, negSaved: 41000 } });
  await env.DB.prepare("INSERT INTO gads_actions (customer_id, proposal_id, op, name, target, before_v, after_v, status, done_at) VALUES (?,?,?,?,?,?,?,?,?)")
    .bind(CID, "kw:55~66:bid_down", "bid_down", "보온 텀블러", "{}", "700", "560", "applied", new Date(now - 2 * 86400000).toISOString()).run();

  const mails = [];
  const send = async (m) => { mails.push(m); return { sent: true }; };
  assert.equal((await G.sendWeeklyDigests(env, Date.parse(`${mon}T00:30:00Z`), send)).skipped, "not-monday-morning");  // 09:30
  assert.equal((await G.sendWeeklyDigests(env, Date.parse("2026-12-15T02:00:00Z"), send)).skipped, "not-monday-morning"); // 화요일
  assert.equal((await G.sendWeeklyDigests(env, now, send)).sent, 1);
  assert.equal(mails[0].to, "boss@example.com");
  assert.match(mails[0].subject, /\[가상몰\] 구글 광고 주간 요약/);
  const h = mails[0].html;
  assert.match(h, /2,800,000원/);
  assert.match(h, /입찰가 낮추기|입찰/);
  assert.match(h, /700원 → 560원/);
  assert.match(h, /41,000원<\/b>을 아꼈습니다/);
  assert.match(h, /중고 &lt;텀블러&gt;/);              // 이름은 이스케이프
  assert.doesNotMatch(h, /마진|35%/);                    // 운영사 설정은 싣지 않는다
  assert.doesNotMatch(h, /—/);
  assert.equal((await G.sendWeeklyDigests(env, now + 3600000, send)).sent, 0);   // 같은 주 두 번 안 보냄
  assert.equal(mails.length, 1);
  // 메일 설정이 없어도 실행 키가 있으면 보낼 편지함으로 (주간 요약 · 급한 신호), 같은 것을 두 번 넣지 않음
  const envQ = { DB: env.DB, GITHUB_ACTIONS_TOKEN: "ghp_x" }, box = async () => (await env.DB.prepare("SELECT customer_id, kind, to_addr FROM ads_outbox").all()).results;
  await setSetting(env.DB, `gads_weekly:${CID}`, "");
  assert.equal((await G.sendWeeklyDigests({ DB: env.DB }, now)).skipped, "no-email");
  assert.equal((await G.sendWeeklyDigests(envQ, now)).sent, 1); assert.equal((await G.sendWeeklyDigests(envQ, now)).sent, 0);
  assert.deepEqual((await box()).map((b) => [b.kind, b.to_addr]), [["weekly", "boss@example.com"]]);
  await env.DB.prepare("DELETE FROM ads_outbox").run();

  // 오래된 리포트(3일 넘음) · 연습용 데이터는 보내지 않는다
  await setSetting(env.DB, `gads_weekly:${CID}`, "");
  await G.saveReport(env.DB, CID, { ...report(), generatedAt: "2026-12-09T00:00:00Z" });
  assert.equal((await G.sendWeeklyDigests(env, now, send)).sent, 0);
  await G.saveReport(env.DB, CID, { ...report(), generatedAt: `${mon}T00:00:00Z`, account: { id: "x", demo: true } });
  assert.equal((await G.sendWeeklyDigests(env, now, send)).sent, 0);
  await G.saveAccount(env.DB, CID, G.normalizeAccount((k) => ({ name: "가상몰", margin: "35", report_email: "" })[k], await acct()));
});

test("이상 신호 메일: '높음' 신호가 오면 광고주에게 그날 한 번 · 같은 신호는 다시 안 보냄 · 연습용 · 이메일 없음은 안 보냄", async () => {
  await G.saveAccount(env.DB, CID, G.normalizeAccount((k) => ({ name: "가상몰", margin: "35", report_email: "boss@example.com" })[k], await acct()));
  const a = await acct();
  const mails = [];
  const send = async (m) => { mails.push(m); return { sent: true }; };
  const spike = { type: "spike", level: "높음", date: "2026-12-13", title: "어제 광고비가 평소의 3.0배", detail: "어제 <300,000>원" };
  assert.equal(await G.sendAlertMail(env, env.DB, a, report(), send), false);                                  // 신호 없음
  assert.equal(await G.sendAlertMail(env, env.DB, a, report({ alerts: [{ ...spike, level: "주의" }] }), send), false);   // '주의'는 메일 안 함
  assert.equal(await G.sendAlertMail(env, env.DB, a, report({ alerts: [spike], account: { demo: true } }), send), false);
  assert.equal(await G.sendAlertMail(env, env.DB, { ...a, report_email: "" }, report({ alerts: [spike] }), send), false);
  assert.equal(await G.sendAlertMail(env, env.DB, a, report({ alerts: [spike] }), send), true);
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, "boss@example.com");
  assert.match(mails[0].subject, /\[가상몰\] 구글 광고 확인 필요: 어제 광고비가 평소의 3\.0배/);
  assert.match(mails[0].html, /&lt;300,000&gt;/);
  assert.doesNotMatch(mails[0].html, /마진|—/);
  assert.equal(await G.sendAlertMail(env, env.DB, a, report({ alerts: [spike] }), send), false);              // 같은 날 · 같은 신호
  const stop = { type: "stopped", level: "높음", date: "2026-12-14", title: "어제 광고가 한 번도 클릭되지 않았습니다", detail: "" };
  assert.equal(await G.sendAlertMail(env, env.DB, a, report({ alerts: [stop] }), send), true);               // 새 신호는 보냄
  assert.equal(mails.length, 2);
  await G.saveAccount(env.DB, CID, G.normalizeAccount((k) => ({ name: "가상몰", margin: "35", report_email: "" })[k], await acct()));
});

test("처음 세팅안: 요청 칸 저장 · 자동 실행에 넘김 · 구글에 꺼진 상태로 한 번에 만들기 · 켜기 · 지우기", async () => {
  // 요청 칸: 업종이 있으면 저장하고 요청 시각을 찍음, 같은 값으로 다시 저장하면 시각 유지, 업종을 비우면 지움
  await G.saveAccount(env.DB, CID, G.normalizeAccount((k) => ({ name: "가상몰", margin: "35", setup_business: "치과", setup_region: "강남",
    setup_url: "https://ex.com", setup_budget: "50000" })[k], await acct()));
  let a = await acct();
  const b1 = G.parseSetupBrief(a.setup_brief);
  assert.equal(b1.business, "치과");
  assert.equal(b1.budget, 50000);
  assert.ok(b1.at);
  assert.deepEqual(G.settingsOut(a).setup, b1);
  await G.saveAccount(env.DB, CID, G.normalizeAccount((k) => ({ name: "가상몰", margin: "35", setup_business: "치과", setup_region: "강남",
    setup_url: "https://ex.com", setup_budget: "50000" })[k], a));
  assert.equal(G.parseSetupBrief((await acct()).setup_brief).at, b1.at);
  await G.saveAccount(env.DB, CID, G.normalizeAccount((k) => ({ name: "가상몰", margin: "35" })[k], await acct()));   // 다른 폼: 그대로
  assert.equal(G.parseSetupBrief((await acct()).setup_brief).business, "치과");
  assert.equal(G.parseSetupBrief({ business: "치과", url: "javascript:alert(1)" }).url, "");

  const plan = { url: "https://ex.com", budget: 50000, estDaily: 42000, keywordCount: 3, campaignName: "치과 검색 (세팅안)", note: "",
    groups: [
      { name: "지역 키워드", bid: 2200, estDaily: 30000, headlines: ["강남 치과", "치과", "치과 상담 안내"], descriptions: ["강남 치과, 홈페이지에서 확인하세요.", "문의는 홈페이지에서."],
        keywords: [{ keyword: "강남 치과", bid: 2200 }, { keyword: "강남역 치과", bid: 1600 }] },
      { name: "일반 키워드", bid: 900, estDaily: 12000, headlines: ["치과", "치과 상담 안내", "치과 예약 · 문의"], descriptions: ["치과, 홈페이지에서 확인하세요.", "문의는 홈페이지에서."],
        keywords: [{ keyword: "치과 추천", bid: 900 }] }] };
  assert.equal(G.checkSetupPlan(plan).keywords, 3);
  assert.match(G.checkSetupPlan({ ...plan, url: "" }).error, /홈페이지 주소/);
  assert.match(G.checkSetupPlan({ ...plan, groups: [{ ...plan.groups[0], headlines: ["가".repeat(16), "a", "b"] }] }).error, /너무 깁니다/);
  assert.match(G.checkSetupPlan({ ...plan, groups: [{ ...plan.groups[0], descriptions: ["하나"] }] }).error, /모자랍니다/);

  const ops = G.setupOperations(CID, plan);
  const camp = ops.find((o) => o.campaignOperation).campaignOperation.create;
  assert.equal(camp.status, "PAUSED");
  assert.equal(camp.advertisingChannelType, "SEARCH");
  assert.equal(camp.networkSettings.targetContentNetwork, false);
  assert.equal(ops.filter((o) => o.adGroupOperation).length, 2);
  assert.equal(ops.filter((o) => o.adGroupCriterionOperation).length, 3);
  assert.equal(ops.find((o) => o.adGroupCriterionOperation).adGroupCriterionOperation.create.keyword.matchType, "PHRASE");
  assert.equal(ops.find((o) => o.adGroupCriterionOperation).adGroupCriterionOperation.create.cpcBidMicros, "2200000000");
  assert.deepEqual(ops.find((o) => o.adGroupAdOperation).adGroupAdOperation.create.ad.finalUrls, ["https://ex.com"]);

  const calls = [];
  const fetchImpl = async (u, init) => {
    const url = String(u);
    const body = init.body && !String(init.body).includes("grant_type") ? JSON.parse(init.body) : null;
    calls.push({ url, body });
    const j = (data) => ({ ok: true, status: 200, json: async () => data });
    if (url.includes("oauth2")) return j({ access_token: "at", expires_in: 3600 });
    if (url.endsWith("googleAds:mutate")) return j({ mutateOperationResponses: [{ campaignBudgetResult: { resourceName: `customers/${CID}/campaignBudgets/77` } },
      { campaignResult: { resourceName: `customers/${CID}/campaigns/88` } }] });
    return j({ results: [{ resourceName: "x" }] });
  };
  const rep = report({ setupPlan: plan });
  await G.saveReport(env.DB, CID, rep);
  a = await acct();
  assert.match((await G.createSetup(keys, env.DB, a, report({ setupPlan: plan, account: { demo: true } }), { fetchImpl })).error, /연습용/);
  assert.match((await G.createSetup(keys, env.DB, a, report(), { fetchImpl })).error, /세팅안이 없습니다/);
  const r = await G.createSetup(keys, env.DB, a, rep, { fetchImpl, by: "운영자" });
  assert.equal(r.ok, true);
  assert.equal(r.campaign, `customers/${CID}/campaigns/88`);
  assert.ok(calls.some((c) => c.url.endsWith(`customers/${CID}/googleAds:mutate`) && c.body.mutateOperations.length === ops.length));
  assert.match((await G.createSetup(keys, env.DB, a, rep, { fetchImpl })).error, /이미 만들었습니다/);
  const row = await env.DB.prepare("SELECT * FROM gads_actions WHERE customer_id=? AND op='setup'").bind(CID).first();
  assert.equal(row.after_v, "PAUSED");
  // 효과 재기 목록에는 넣지 않음 (자동 실행의 효과 계산이 모르는 종류)
  const jres = (v, s = 200) => ({ v, s });
  const list = await G.handleGadsApi({ env, db: env.DB, path: `/ads/api/gads/actions/${CID}`, method: "GET", jres });
  assert.ok(!list.v.actions.some((x) => x.op === "setup"));
  // 켜기
  assert.equal((await G.enableSetup(keys, env.DB, a, row.id, { fetchImpl })).ok, true);
  const en = calls.find((c) => c.url.endsWith("campaigns:mutate"));
  assert.deepEqual(en.body.operations[0], { update: { resourceName: `customers/${CID}/campaigns/88`, status: "ENABLED" }, updateMask: "status" });
  assert.equal((await env.DB.prepare("SELECT after_v FROM gads_actions WHERE id=?").bind(row.id).first()).after_v, "ENABLED");
  // 지우기 = 캠페인 · 예산 지움
  calls.length = 0;
  assert.equal((await G.undoAction(keys, env.DB, a, row.id, { fetchImpl })).ok, true);
  assert.deepEqual(calls.find((c) => c.url.endsWith("campaigns:mutate")).body.operations[0], { remove: `customers/${CID}/campaigns/88` });
  assert.deepEqual(calls.find((c) => c.url.endsWith("campaignBudgets:mutate")).body.operations[0], { remove: `customers/${CID}/campaignBudgets/77` });
  await env.DB.prepare("DELETE FROM gads_actions WHERE op='setup'").run();
  await G.saveAccount(env.DB, CID, G.normalizeAccount((k) => ({ name: "가상몰", margin: "35", setup_business: "" })[k], await acct()));
  assert.equal((await acct()).setup_brief, "");
});

test("찾은 광고주: 등록 · 테스트 · 중지 계정은 빼고, 옛 점검 기록이면 같은 날에도 한 번 더 찾음 · 마진 빈칸은 '모름'", async () => {
  const { setSetting } = await import("../src/db.js");
  G.forgetTokens();
  const j = (data) => ({ ok: true, status: 200, json: async () => data });
  const fetchImpl = async (u) => String(u).includes("oauth2") ? j({ access_token: "a", expires_in: 3600 }) : String(u).endsWith("listAccessibleCustomers") ? j({ resourceNames: [] })
    : j({ results: [["1234567890", "가상몰"], ["2223334444", "새 곳"], ["3334445555", "시험", true], ["4445556666", "중지", false, "CANCELED"]]
      .map(([id, descriptiveName, testAccount = false, status = "ENABLED"]) => ({ customerClient: { id, descriptiveName, testAccount, status } })) });
  await setSetting(env.DB, G.GADS_WATCH_KEY, JSON.stringify({ date: "2026-12-20", problems: [] }));
  const r = await G.watchGads({ ...keys, DB: env.DB }, Date.parse("2026-12-20T03:00:00Z"), async () => ({ sent: true }), { fetchImpl });
  assert.deepEqual(r.found, [{ id: "2223334444", name: "새 곳" }]);
  const blank = G.normalizeAccount((k) => ({ margin: "" })[k]);
  assert.deepEqual([blank.margin, blank.marginConfirmed], [25, false]);
  assert.equal(G.normalizeAccount((k) => ({ margin: "40" })[k]).marginConfirmed, true);
  await G.saveAccount(env.DB, "2223334444", blank);
  const a = await G.getAccount(env.DB, "2223334444");
  assert.equal(G.settingsOut(a).marginConfirmed, false);
  assert.doesNotMatch((await G.weeklyMail(env.DB, a, { ...report(), mode: "profit", totals: { cost: 1, sales: 2, profit: 3 } })).html, /광고로 남은 돈/);
  await G.deleteAccount(env.DB, "2223334444");
});

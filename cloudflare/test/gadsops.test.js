// 구글 광고 새 제안: 새 키워드 등록 · 예산 옮기기 · 요일 입찰 낮춤 · 기기 입찰 낮춤 (미리보기 → 적용 → 되돌리기)
import { test, before, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import { ensureSchema } from "../src/schema.js";
import * as G from "../src/googleAds.js";

const CID = "1234567890";
const KEYS = { GOOGLE_ADS_CLIENT_ID: "x.apps.googleusercontent.com", GOOGLE_ADS_CLIENT_SECRET: "GOCSPX-abc",
  GOOGLE_ADS_REFRESH_TOKEN: "1//refresh-abcdefghijklmnop", GOOGLE_ADS_LOGIN_CUSTOMER_ID: "111-222-3333" };
let env, keys;

// 가짜 구글: 광고그룹 키워드 · 캠페인 예산 · 광고 일정을 기억
function mock(st) {
  const calls = [];
  const j = (data, status = 200) => ({ ok: status < 300, status, json: async () => data });
  let seq = 100;
  const fn = async (u, init) => {
    const url = String(u);
    const body = init.body && !String(init.body).includes("grant_type") ? JSON.parse(init.body) : init.body;
    calls.push({ url, body });
    if (url.includes("oauth2")) return j({ access_token: "at", expires_in: 3600 });
    if (url.endsWith(":search")) {
      const q = body.query;
      if (q.includes("FROM ad_group WHERE")) return j({ results: st.adgroups[q.match(/ad_group\.id = (\d+)/)[1]] ? [{ adGroup: { status: "ENABLED" }, campaign: { id: st.adgroups[q.match(/ad_group\.id = (\d+)/)[1]] } }] : [] });
      if (q.includes("FROM ad_group_criterion")) return j({ results: st.kws.map((k) => ({ adGroupCriterion: { negative: !!k.neg, keyword: { text: k.text, matchType: "EXACT" } } })) });
      if (q.includes("FROM ad_group_ad")) return j({ results: st.ads.filter((x) => !q.includes("status = 'ENABLED'") || x.status === "ENABLED")
        .map((x) => ({ adGroupAd: { ad: { id: x.id, type: x.type || "RESPONSIVE_SEARCH_AD" }, status: x.status }, campaign: { id: "102" } })) });
      if (q.includes("campaign_criterion.negative = TRUE")) return j({ results: st.negs.map((x) => ({ campaignCriterion: { resourceName: x.rn, keyword: { text: x.text, matchType: x.match } } })) });
      if (q.includes("'DEVICE'")) return j({ results: st.devs.map((x) => ({ campaignCriterion: { resourceName: x.rn, device: { type: x.type },
        ...(x.mod === undefined ? {} : { bidModifier: x.mod }) } })) });
      if (q.includes("AD_SCHEDULE")) return j({ results: st.sched.map((x) => ({ campaignCriterion: { resourceName: x.rn, bidModifier: x.mod,
        adSchedule: { dayOfWeek: x.day, startHour: 0, startMinute: "ZERO", endHour: x.end ?? 24, endMinute: "ZERO" } } })) });
      if (q.includes("campaign.id IN")) {
        const ids = q.match(/IN \(([^)]+)\)/)[1].split(",").map((x) => x.trim());
        return j({ results: ids.filter((id) => st.camps[id]).map((id) => ({ campaign: { id, campaignBudget: st.camps[id].rn },
          campaignBudget: { amountMicros: String(st.camps[id].budget * 1e6), explicitlyShared: !!st.camps[id].shared } })) });
      }
      if (q.includes("FROM campaign WHERE")) return j({ results: [{ campaign: { biddingStrategyType: st.bidding } }] });
      return j({ results: [] });
    }
    if (url.endsWith(":mutate")) {
      const ops = body.operations;
      if (url.includes("adGroupCriteria")) {
        if (ops[0].create) { const rn = `customers/${CID}/adGroupCriteria/55~${seq++}`; st.kws.push({ text: ops[0].create.keyword.text, rn }); return j({ results: [{ resourceName: rn }] }); }
        if (ops[0].remove) { st.kws = st.kws.filter((k) => k.rn !== ops[0].remove); return j({ results: [{ resourceName: ops[0].remove }] }); }
      }
      if (url.includes("adGroupAds")) {
        if (ops[0].create) { const id = String(seq++); st.ads.push({ id, status: ops[0].create.status, made: ops[0].create }); return j({ results: [{ resourceName: `customers/${CID}/adGroupAds/55~${id}` }] }); }
        if (ops[0].remove) { st.ads = st.ads.filter((x) => !ops[0].remove.endsWith(`~${x.id}`)); return j({ results: [{ resourceName: ops[0].remove }] }); }
        const o = ops[0].update;
        st.ads.find((x) => o.resourceName.endsWith(`~${x.id}`)).status = o.status;
        return j({ results: [{ resourceName: o.resourceName }] });
      }
      if (url.includes("campaignBudgets")) {
        for (const o of ops) Object.values(st.camps).find((c) => c.rn === o.update.resourceName).budget = Number(o.update.amountMicros) / 1e6;
        return j({ results: ops.map((o) => ({ resourceName: o.update.resourceName })) });
      }
      if (url.includes("campaignCriteria")) {
        const out = [];
        for (const o of ops) {
          if (o.create && o.create.keyword) { const rn = `customers/${CID}/campaignCriteria/102~${seq++}`; st.negs.push({ rn, text: o.create.keyword.text, match: o.create.keyword.matchType }); out.push({ resourceName: rn }); continue; }
          if (o.remove && st.negs.some((x) => x.rn === o.remove)) { st.negs = st.negs.filter((x) => x.rn !== o.remove); out.push({ resourceName: o.remove }); continue; }
          if (o.create && o.create.device) { const rn = `customers/${CID}/campaignCriteria/102~${seq++}`; st.devs.push({ rn, type: o.create.device.type, mod: o.create.bidModifier }); out.push({ resourceName: rn }); continue; }
          if (o.update && st.devs.some((x) => x.rn === o.update.resourceName)) { st.devs.find((x) => x.rn === o.update.resourceName).mod = o.update.bidModifier; out.push({ resourceName: o.update.resourceName }); continue; }
          if (o.remove && st.devs.some((x) => x.rn === o.remove)) { st.devs = st.devs.filter((x) => x.rn !== o.remove); out.push({ resourceName: o.remove }); continue; }
          if (o.create) { const rn = `customers/${CID}/campaignCriteria/102~${seq++}`; st.sched.push({ rn, day: o.create.adSchedule.dayOfWeek, mod: o.create.bidModifier }); out.push({ resourceName: rn }); }
          if (o.update) { st.sched.find((x) => x.rn === o.update.resourceName).mod = o.update.bidModifier; out.push({ resourceName: o.update.resourceName }); }
          if (o.remove) { st.sched = st.sched.filter((x) => x.rn !== o.remove); out.push({ resourceName: o.remove }); }
        }
        return j({ results: out });
      }
    }
    return j({ error: { status: "NOT_FOUND" } }, 404);
  };
  return { calls, fn, mutates: () => calls.filter((c) => c.url.endsWith(":mutate")) };
}
const fresh = () => ({ adgroups: { 55: "102" }, kws: [{ text: "보온 텀블러" }], bidding: "MANUAL_CPC", sched: [], negs: [], ads: [{ id: "701", status: "ENABLED" }, { id: "702", status: "ENABLED" }],
  devs: [{ rn: `customers/${CID}/campaignCriteria/102~30001`, type: "MOBILE" }, { rn: `customers/${CID}/campaignCriteria/102~30000`, type: "DESKTOP" }],
  camps: { 103: { rn: `customers/${CID}/campaignBudgets/9103`, budget: 80000 }, 105: { rn: `customers/${CID}/campaignBudgets/9105`, budget: 50000 } } });
const report = () => ({ channel: "google", generatedAt: new Date().toISOString(), account: { id: "123-456-7890" },
  period: { days: 28 }, totals: { cost: 1000000 },
  proposals: [
    { id: "addkw:55|보온 텀블러 500ml", op: "add_keyword", name: "보온 텀블러 500ml", target: { campaignId: "102", adgroupId: "55", text: "보온 텀블러 500ml", match: "EXACT" }, before: "", after: "[보온 텀블러 500ml]" },
    { id: "move:103>105", op: "budget_move", name: "선물 → 특가", target: { campaignId: "103", toCampaignId: "105" }, before: 80000, after: 64000, moveAmount: 16000 },
    { id: "sched:102:SUNDAY", op: "schedule_down", name: "일반 · 일요일", target: { campaignId: "102", day: "SUNDAY" }, before: 1, after: 0.7 },
    { id: "negw:102|중고", op: "negative_word", name: "일반 · 중고", target: { campaignId: "102", text: "중고" }, before: "", after: "중고" },
    { id: "ad:55~701", op: "ad_pause", name: "텀블러 · 광고 701", target: { campaignId: "102", adgroupId: "55", adId: "701" }, before: "ENABLED", after: "PAUSED" },
    { id: "addad:55", op: "add_ad", name: "텀블러 · 새 문구", target: { campaignId: "102", adgroupId: "55", headlines: ["텀블러 골라 담기", "매일 쓰는 텀블러", "텀블러 선물 포장"],
      descriptions: ["쓰임새에 맞는 텀블러, 비교해 보고 고르세요.", "상세 사진과 크기를 한눈에 확인하세요."], finalUrl: "https://shop.example.com/" }, before: "", after: "텀블러 골라 담기 / 매일 쓰는 텀블러 / 텀블러 선물 포장" },
    { id: "dev:102:MOBILE", op: "device_down", name: "일반 · 모바일", target: { campaignId: "102", device: "MOBILE" }, before: 1, after: 0.8 },
  ] });
const acct = () => G.getAccount(env.DB, CID);
const run = async (o, pid) => {
  const a = await acct();
  const pv = await G.applyProposal(keys, env.DB, a, { proposalId: pid, preview: true }, report(), o);
  assert.equal(pv.ok, true, pv.error);
  const r = await G.applyProposal(keys, env.DB, a, { proposalId: pid, expected: pv.expected }, report(), o);
  assert.equal(r.applied, true, r.error);
  return { pv, r };
};
const lastAction = async () => (await env.DB.prepare("SELECT * FROM gads_actions ORDER BY id DESC LIMIT 1").first());

before(async () => {
  env = makeEnv();
  await ensureSchema(env.DB);
  keys = { ...env, ...KEYS };
  await G.saveAccount(env.DB, CID, G.normalizeAccount((k) => ({ name: "가상몰", margin: "35" })[k]));
});
beforeEach(async () => { await env.DB.prepare("DELETE FROM gads_actions").run(); G.forgetTokens(); });

test("새 키워드 등록: 정확히 일치로 만들고, 이미 있으면 막고, 되돌리면 지운다", async () => {
  const st = fresh(), g = mock(st), o = { fetchImpl: g.fn, by: "운영" };
  const { pv } = await run(o, "addkw:55|보온 텀블러 500ml");
  assert.match(pv.after, /\[보온 텀블러 500ml\] 정확히 일치 등록/);
  assert.match(pv.note, /광고그룹 기본값/);
  const create = g.mutates()[0].body.operations[0].create;
  assert.equal(create.keyword.matchType, "EXACT");
  assert.equal(create.adGroup, `customers/${CID}/adGroups/55`);
  assert.equal(create.cpcBidMicros, undefined);           // 입찰가는 따로 정하지 않음
  // 같은 말이 이미 있으면 미리보기에서 멈춤
  await env.DB.prepare("DELETE FROM gads_actions").run();
  assert.match((await G.applyProposal(keys, env.DB, await acct(), { proposalId: "addkw:55|보온 텀블러 500ml", preview: true }, report(), o)).error, /이미 등록/);
  st.kws = st.kws.filter((k) => k.text !== "보온 텀블러 500ml");
  const r2 = await run(o, "addkw:55|보온 텀블러 500ml");
  assert.ok(r2);
  const a = await lastAction();
  assert.equal((await G.undoAction(keys, env.DB, await acct(), a.id, o)).ok, true);
  assert.ok(!st.kws.some((k) => k.text === "보온 텀블러 500ml"));
  // 광고그룹이 다른 캠페인으로 옮겨졌으면 멈춤
  await env.DB.prepare("DELETE FROM gads_actions").run();     // 되돌린 것도 7일 잠금이라 기록을 비우고 봄
  st.adgroups[55] = "999";
  assert.match((await G.applyProposal(keys, env.DB, await acct(), { proposalId: "addkw:55|보온 텀블러 500ml", preview: true }, report(), o)).error, /다른 캠페인/);
});

test("예산 옮기기: 두 예산을 한 요청에 · 30% 한도 · 두 캠페인 모두 7일 잠금 · 되돌리기", async () => {
  const st = fresh(), g = mock(st), o = { fetchImpl: g.fn, by: "운영" };
  const { pv } = await run(o, "move:103>105");
  assert.match(pv.before, /주는 쪽 80,000원 · 받는 쪽 50,000원/);
  assert.match(pv.after, /주는 쪽 65,000원 · 받는 쪽 65,000원 \(15,000원 옮김\)/);   // 받는 쪽 50,000 의 30% 로 줄임
  assert.equal(g.mutates().length, 1);
  assert.equal(g.mutates()[0].body.operations.length, 2);
  assert.equal(st.camps[103].budget + st.camps[105].budget, 130000);              // 전체 광고비는 그대로
  // 받는 쪽 캠페인 하루 예산 올리기도 7일 동안 막힘
  const rep = report();
  rep.proposals.push({ id: "cmp:105:budget_up", op: "budget_up", name: "특가", target: { campaignId: "105" }, before: 65000, after: 80000 });
  assert.match((await G.applyProposal(keys, env.DB, await acct(), { proposalId: "cmp:105:budget_up", preview: true }, rep, o)).error, /최근 7일/);
  const a = await lastAction();
  st.camps[105].budget = 70000;                                                    // 그 사이 사람이 바꿈 → 덮어쓰지 않음
  assert.match((await G.undoAction(keys, env.DB, await acct(), a.id, o)).error, /바뀌었/);
  st.camps[105].budget = 65000;
  assert.equal((await G.undoAction(keys, env.DB, await acct(), a.id, o)).ok, true);
  assert.equal(st.camps[103].budget, 80000);
  assert.equal(st.camps[105].budget, 50000);
  st.camps[105].shared = true;
  await env.DB.prepare("DELETE FROM gads_actions").run();
  assert.match((await G.applyProposal(keys, env.DB, await acct(), { proposalId: "move:103>105", preview: true }, report(), o)).error, /공유 예산/);
});

test("요일 입찰 낮춤: 일정이 없으면 7일 모두 만들고 그날만 낮춤 · 되돌리면 모두 지움 · 자동 입찰은 거절", async () => {
  const st = fresh(), g = mock(st), o = { fetchImpl: g.fn, by: "운영" };
  const { pv } = await run(o, "sched:102:SUNDAY");
  assert.equal(pv.before, "입찰 100%");
  assert.equal(pv.after, "입찰 70%");
  assert.match(pv.note, /7일 모두 하루 종일/);
  assert.equal(st.sched.length, 7);
  assert.deepEqual(st.sched.filter((x) => x.mod).map((x) => [x.day, x.mod]), [["SUNDAY", 0.7]]);
  const a = await lastAction();
  assert.equal(JSON.parse(a.resource).length, 7);
  assert.equal((await G.undoAction(keys, env.DB, await acct(), a.id, o)).ok, true);
  assert.equal(st.sched.length, 0);                                                // 일정이 없던 처음 상태로
  // 이미 하루 종일 일정이 있으면 그 줄만 고침
  st.sched = [{ rn: `customers/${CID}/campaignCriteria/102~1`, day: "SUNDAY", mod: 0.9 }];
  await env.DB.prepare("DELETE FROM gads_actions").run();
  const r2 = await run(o, "sched:102:SUNDAY");
  assert.equal(r2.pv.before, "입찰 90%");
  assert.equal(st.sched[0].mod, 0.7);
  // 시간대가 쪼개진 일정이 있으면 손대지 않음
  st.sched = [{ rn: "r", day: "SUNDAY", mod: 1, end: 12 }];
  await env.DB.prepare("DELETE FROM gads_actions").run();
  assert.match((await G.applyProposal(keys, env.DB, await acct(), { proposalId: "sched:102:SUNDAY", preview: true }, report(), o)).error, /시간대별/);
  st.sched = [];
  st.bidding = "TARGET_ROAS";
  assert.match((await G.applyProposal(keys, env.DB, await acct(), { proposalId: "sched:102:SUNDAY", preview: true }, report(), o)).error, /자동 입찰/);
  assert.equal(G.proposeValue("schedule_down", 0.6, 0.3).after, 0.5);             // 절반 아래로는 안 내림
});

test("기기 입찰 낮춤: 이미 있는 기기 조정을 고치고 되돌리면 원래 값 · 없으면 새로 만들고 되돌리면 지움", async () => {
  const st = fresh(), g = mock(st), o = { fetchImpl: g.fn, by: "운영" };
  await env.DB.prepare("DELETE FROM gads_actions").run();
  const { pv } = await run(o, "dev:102:MOBILE");
  assert.equal(pv.before, "입찰 100%");
  assert.equal(pv.after, "입찰 80%");
  assert.equal(st.devs[0].mod, 0.8);
  assert.equal(st.devs[1].mod, undefined);                                          // PC 는 그대로
  const a = await lastAction();
  assert.equal(a.item_key, "dev:102:MOBILE");
  assert.equal((await G.undoAction(keys, env.DB, await acct(), a.id, o)).ok, true);
  assert.equal(st.devs[0].mod, 1);
  // 구글에 기기 줄이 없으면 새로 만들고, 되돌리면 지움
  st.devs = [];
  await env.DB.prepare("DELETE FROM gads_actions").run();
  await run(o, "dev:102:MOBILE");
  assert.deepEqual(st.devs.map((x) => [x.type, x.mod]), [["MOBILE", 0.8]]);
  assert.equal((await G.undoAction(keys, env.DB, await acct(), (await lastAction()).id, o)).ok, true);
  assert.equal(st.devs.length, 0);
  // 아예 막힌 기기(0)는 손대지 않음 · 자동 입찰은 거절
  st.devs = [{ rn: "r", type: "MOBILE", mod: 0 }];
  await env.DB.prepare("DELETE FROM gads_actions").run();
  assert.match((await G.applyProposal(keys, env.DB, await acct(), { proposalId: "dev:102:MOBILE", preview: true }, report(), o)).error, /막혀/);
  st.devs = []; st.bidding = "TARGET_ROAS";
  assert.match((await G.applyProposal(keys, env.DB, await acct(), { proposalId: "dev:102:MOBILE", preview: true }, report(), o)).error, /자동 입찰/);
});

test("제외 단어: 그 단어가 들어간 검색어를 구문 일치로 막고, 되돌리면 지움 · 이미 있으면 거절", async () => {
  const st = fresh(), g = mock(st), o = { fetchImpl: g.fn, by: "운영" };
  await env.DB.prepare("DELETE FROM gads_actions").run();
  const { pv } = await run(o, "negw:102|중고");
  assert.match(pv.after, /"중고" 이 들어간 검색어 모두 제외/);
  assert.deepEqual(st.negs.map((x) => [x.text, x.match]), [["중고", "PHRASE"]]);
  const a = await lastAction();
  assert.equal(a.item_key, "negw:102|중고");
  assert.equal((await G.undoAction(keys, env.DB, await acct(), a.id, o)).ok, true);
  assert.equal(st.negs.length, 0);
  st.negs = [{ rn: "r", text: "중고", match: "PHRASE" }];
  await env.DB.prepare("DELETE FROM gads_actions").run();
  assert.match((await G.applyProposal(keys, env.DB, await acct(), { proposalId: "negw:102|중고", preview: true }, report(), o)).error, /이미 제외/);
  // 정확히 일치로만 막혀 있으면 단어 제외는 따로 가능
  st.negs = [{ rn: "r", text: "중고", match: "EXACT" }];
  assert.equal((await G.applyProposal(keys, env.DB, await acct(), { proposalId: "negw:102|중고", preview: true }, report(), o)).ok, true);
});

test("광고 문구 끔: 다른 켜진 광고가 있을 때만 끄고, 되돌리면 다시 켬 · 마지막 광고는 거절", async () => {
  const st = fresh(), g = mock(st), o = { fetchImpl: g.fn, by: "운영" };
  await env.DB.prepare("DELETE FROM gads_actions").run();
  const { pv } = await run(o, "ad:55~701");
  assert.equal(pv.label, "광고 문구 끔");
  assert.equal(st.ads[0].status, "PAUSED");
  assert.ok(g.mutates().some((c) => c.url.includes("adGroupAds") && c.body.operations[0].update.resourceName.endsWith("/adGroupAds/55~701")));
  const a = await lastAction();
  assert.equal(a.item_key, "ad:55~701");
  assert.equal((await G.undoAction(keys, env.DB, await acct(), a.id, o)).ok, true);
  assert.equal(st.ads[0].status, "ENABLED");
  st.ads[1].status = "PAUSED";
  await env.DB.prepare("DELETE FROM gads_actions").run();
  assert.match((await G.applyProposal(keys, env.DB, await acct(), { proposalId: "ad:55~701", preview: true }, report(), o)).error, /하나뿐/);
});

test("자동 적용: 켠 계정에서 'auto' 표시된 제외 키워드만, 하루 5건까지 · 끄면 아무것도 안 함", async () => {
  const st = fresh(), g = mock(st), o = { fetchImpl: g.fn };
  await env.DB.prepare("DELETE FROM gads_actions").run();
  const rep = report();
  rep.proposals = [
    ...Array.from({ length: 7 }, (_, i) => ({ id: `neg:102|t${i}`, op: "negative", name: `t${i}`, target: { campaignId: "102", text: `t${i}` }, before: "", after: `[t${i}]`, auto: true })),
    { id: "neg:102|사람만", op: "negative", name: "사람만", target: { campaignId: "102", text: "사람만" }, before: "", after: "[사람만]" },
    { id: "sched:102:SUNDAY", op: "schedule_down", name: "x", target: { campaignId: "102", day: "SUNDAY" }, before: 1, after: 0.7, auto: true }];
  await env.DB.prepare("UPDATE gads_accounts SET auto_apply=0 WHERE customer_id=?").bind(CID).run();
  assert.deepEqual(await G.autoApply(keys, env.DB, await acct(), rep, o), []);
  await env.DB.prepare("UPDATE gads_accounts SET auto_apply=1 WHERE customer_id=?").bind(CID).run();
  assert.deepEqual(await G.autoApply({ ...keys, IGNORE_HOLIDAY_TODAY: "" }, env.DB, await acct(), rep, { ...o, today: "2027-09-15" }), [], "추석 앞뒤는 쉼");
  const out = await G.autoApply(keys, env.DB, await acct(), rep, o);
  assert.equal(out.filter((x) => x.applied).length, 5);
  assert.deepEqual(st.negs.map((x) => x.text), ["t0", "t1", "t2", "t3", "t4"]);
  const rows = (await env.DB.prepare("SELECT by_name, op FROM gads_actions").all()).results;
  assert.ok(rows.every((r) => r.by_name === G.AUTO_BY && r.op === "negative"));
  assert.equal((await G.autoApply(keys, env.DB, await acct(), rep, o)).length, 0);     // 오늘 몫을 다 씀
  await env.DB.prepare("UPDATE gads_accounts SET auto_apply=0 WHERE customer_id=?").bind(CID).run();
});

test("상품별 마진: '말=마진' 을 읽어 자동 실행 설정으로 넘김", () => {
  assert.deepEqual(G.parseMarginRules("텀블러=40, 머그컵 : 20%, 이상한값, 과일=0, 0=50"), [{ match: "텀블러", margin: 40 }, { match: "머그컵", margin: 20 }, { match: "0", margin: 50 }]);
  assert.deepEqual(G.settingsOut({ margin: 25, margin_rules: "텀블러=40" }).marginRules, [{ match: "텀블러", margin: 40 }]);
  const s = G.normalizeAccount((k) => ({ margin_rules: "텀블러 = 40 , 엉망" })[k]);
  assert.equal(s.marginRules, "텀블러=40");
  assert.equal(s.autoApply, false);
});


test("새 광고 문구 추가: 반응형 검색 광고로 만들고, 켜진 문구가 3개면 막고, 되돌리면 그 광고를 지운다", async () => {
  const st = fresh(), g = mock(st), o = { fetchImpl: g.fn, by: "운영" };
  const { pv } = await run(o, "addad:55");
  assert.equal(pv.before, "켜진 문구 2개");
  assert.match(pv.after, /새 문구 추가: 제목 3개 \[텀블러 골라 담기 \/ 매일 쓰는 텀블러 \/ 텀블러 선물 포장\]/);
  assert.match(pv.note, /설명: 쓰임새에 맞는 텀블러/);
  const create = g.mutates()[0].body.operations[0].create;
  assert.equal(create.adGroup, `customers/${CID}/adGroups/55`);
  assert.equal(create.status, "ENABLED");
  assert.deepEqual(create.ad.finalUrls, ["https://shop.example.com/"]);
  assert.deepEqual(create.ad.responsiveSearchAd.headlines.map((h) => h.text), ["텀블러 골라 담기", "매일 쓰는 텀블러", "텀블러 선물 포장"]);
  assert.equal(create.ad.responsiveSearchAd.descriptions.length, 2);
  const a = await lastAction();
  assert.match(a.resource, /adGroupAds\/55~\d+$/);
  // 같은 광고그룹은 7일 동안 다시 넣지 않음
  assert.match((await G.applyProposal(keys, env.DB, await acct(), { proposalId: "addad:55", preview: true }, report(), o)).error, /최근 7일/);
  assert.equal((await G.undoAction(keys, env.DB, await acct(), a.id, o)).ok, true);
  assert.equal(st.ads.length, 2, "만든 광고만 지움");
  // 켜진 반응형 검색 광고가 이미 3개(구글 한도)면 미리보기에서 멈춤
  await env.DB.prepare("DELETE FROM gads_actions").run();
  st.ads.push({ id: "703", status: "ENABLED" });
  assert.match((await G.applyProposal(keys, env.DB, await acct(), { proposalId: "addad:55", preview: true }, report(), o)).error, /3개/);
  // 글자 폭을 넘는 제목 · 모자란 설명 · https 가 아닌 주소는 리포트 단계에서 거절
  const bad = (t) => G.checkReport({ ...report(), proposals: [{ id: "addad:55", op: "add_ad", name: "x", target: { campaignId: "102", adgroupId: "55",
    headlines: ["가", "나", "다"], descriptions: ["설명 하나", "설명 둘"], finalUrl: "https://ex.com/", ...t } }] }).error;
  assert.equal(bad({}), undefined);
  assert.match(bad({ headlines: ["가", "나", "가".repeat(16)] }), /30칸/);
  assert.match(bad({ headlines: ["가", "나"] }), /3~15개/);
  assert.match(bad({ descriptions: ["하나"] }), /2~4개/);
  assert.match(bad({ finalUrl: "http://ex.com/" }), /https/);
});

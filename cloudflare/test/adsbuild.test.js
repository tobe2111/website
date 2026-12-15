// 세팅안 → 네이버에 '중지' 상태로 한 번에 만들기 (가짜 네이버로 확인)
// 실행: node --experimental-sqlite --test cloudflare/test/adsbuild.test.js
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import * as A from "../src/ads.js";
import { planFromDraft, pickChannel, buildInNaver, removeBuilt, BUILD_MAX_GROUPS } from "../src/adsBuild.js";

const KEYS = { NAVER_ADS_API_KEY: "key-0000-1111", NAVER_ADS_SECRET: "secret-xyz" };
const DRAFT = { brief: { business: "만화카페", region: "신촌", url: "https://www.comic.example/", at: "2026-12-15T00:00:00Z" },
  groups: [
    { name: "지역", headline: "신촌 만화카페", description: "넓은 좌석과 만화 3만권", keywords: [{ keyword: "신촌 만화카페", bid: 523 }, { keyword: "신촌만화카페", bid: 0 }, { keyword: "이대 만화카페", bid: 300 }] },
    { name: "일반", keywords: [{ keyword: "만화카페", bid: 1000 }] },
    { name: "빈 그룹", keywords: [] },
  ] };

// 가짜 네이버: 부른 것을 적어 두고, 만든 것에 번호를 붙여 돌려준다
function fakeNaver({ channels = [{ nccBusinessChannelId: "bsn-1", channelTp: "SITE", channelKey: "comic.example", name: "만화카페" }], lockOnCreate = false, lockPut = true, adOk = true, store = {} } = {}) {
  const calls = []; let n = 0;
  const fn = async (u, init) => {
    const url = new URL(String(u)), path = url.pathname, m = init.method, body = init.body ? JSON.parse(init.body) : undefined;
    calls.push({ m, path, query: url.search, body, cust: init.headers["X-Customer"] });
    const j = (status, data) => ({ ok: status < 300, status, json: async () => data });
    if (m === "GET" && path === "/ncc/channels") return j(200, channels);
    if (m === "POST" && path === "/ncc/campaigns") { const o = { ...body, nccCampaignId: `cmp-a${++n}`, userLock: lockOnCreate ? true : false }; store[o.nccCampaignId] = o; return j(200, o); }
    if (m === "PUT" && path.startsWith("/ncc/campaigns/")) { if (!lockPut) return j(400, { code: 1, title: "no" }); store[body.nccCampaignId] = body; return j(200, body); }
    if (m === "GET" && path.startsWith("/ncc/campaigns/")) { const o = store[path.split("/").pop()]; return o ? j(200, o) : j(404, { code: 1018 }); }
    if (m === "DELETE" && path.startsWith("/ncc/campaigns/")) { delete store[path.split("/").pop()]; return j(204, null); }
    if (m === "POST" && path === "/ncc/adgroups") return j(200, { ...body, nccAdgroupId: `grp-a${++n}` });
    if (m === "POST" && path === "/ncc/keywords") return j(200, body.map((k, i) => ({ ...k, nccKeywordId: `nkw-a${n}${i}` })));
    if (m === "POST" && path === "/ncc/ads") return adOk ? j(200, { ...body, nccAdId: `nad-a${++n}` }) : j(400, { code: 9, title: "ad shape" });
    return j(405, {});
  };
  return { calls, fn, store };
}

test("세팅안 다듬기: 빈 그룹 빼기 · 키워드 공백 제거 · 그룹 입찰가 = 가운데 값 · 상한", () => {
  const p = planFromDraft(DRAFT, { name: "코믹" });
  assert.equal(p.groups.length, 2);
  assert.deepEqual(p.groups[0].keywords.map((k) => k.keyword), ["신촌만화카페", "이대만화카페"]);   // 공백만 다른 것은 하나로
  assert.equal(p.groups[0].keywords[0].bid, 520);                                                     // 10원 단위
  assert.equal(p.groups[0].bid, 520);
  assert.equal(p.keywordCount, 3);
  assert.ok(p.campaign.length <= 30 && p.campaign.includes("코믹"));
  const many = planFromDraft({ groups: Array.from({ length: 20 }, (_, i) => ({ name: `g${i}`, keywords: [{ keyword: `k${i}` }] })) });
  assert.equal(many.groups.length, BUILD_MAX_GROUPS);
  assert.equal(many.groups[0].bid, 70);
});

test("비즈채널 고르기: 홈페이지 주소가 같은 SITE, 없으면 첫 SITE, SITE 가 없으면 없음", () => {
  const ch = [{ nccBusinessChannelId: "bsn-p", channelTp: "PHONE" }, { nccBusinessChannelId: "bsn-a", channelTp: "SITE", channelKey: "a.kr" },
    { nccBusinessChannelId: "bsn-b", channelTp: "SITE", channelKey: "www.b.kr" }];
  assert.equal(pickChannel(ch, "https://b.kr/x").nccBusinessChannelId, "bsn-b");
  assert.equal(pickChannel(ch, "").nccBusinessChannelId, "bsn-a");
  assert.equal(pickChannel([{ nccBusinessChannelId: "bsn-p", channelTp: "PHONE" }], ""), null);
});

test("네이버에 만들기: 캠페인 중지 → 광고그룹 · 키워드(입찰가) · 문구, 고객번호 일치", async () => {
  const nv = fakeNaver();
  const out = await buildInNaver(KEYS, "1234", planFromDraft(DRAFT), { fetchImpl: nv.fn });
  assert.equal(out.error, undefined);
  const cmp = nv.calls.find((c) => c.m === "POST" && c.path === "/ncc/campaigns");
  assert.equal(cmp.body.customerId, 1234);
  assert.equal(cmp.body.campaignTp, "WEB_SITE");
  assert.ok(nv.calls.every((c) => c.cust === "1234"));
  // 만든 뒤 바로 중지(userLock) 확인, 광고그룹보다 먼저
  const iPut = nv.calls.findIndex((c) => c.m === "PUT" && c.path === `/ncc/campaigns/${out.campaignId}`);
  const iGrp = nv.calls.findIndex((c) => c.path === "/ncc/adgroups");
  assert.ok(iPut > 0 && iPut < iGrp);
  assert.equal(nv.store[out.campaignId].userLock, true);
  const grp = nv.calls.find((c) => c.path === "/ncc/adgroups").body;
  assert.equal(grp.adgroupType, "WEB_SITE");
  assert.equal(grp.pcChannelId, "bsn-1");
  const kw = nv.calls.find((c) => c.path === "/ncc/keywords");
  assert.match(kw.query, /nccAdgroupId=grp-/);
  assert.deepEqual(kw.body[0], { keyword: "신촌만화카페", bidAmt: 520, useGroupBidAmt: false });
  const ad = nv.calls.find((c) => c.path === "/ncc/ads").body;
  assert.equal(ad.type, "TEXT_45");
  assert.equal(ad.ad.pc.final, DRAFT.brief.url);
  assert.equal(out.groups.length, 2);
  assert.equal(out.groups[0].ad, true);
  assert.equal(out.groups[1].ad, false);                    // 문구가 없는 그룹
  assert.ok(nv.calls.every((c) => !(c.m === "PUT" && c.body && c.body.userLock === false)));   // 어디서도 켜지 않음
});

test("중지가 안 되면 캠페인을 바로 지우고 멈춤 (광고그룹을 만들지 않음)", async () => {
  const nv = fakeNaver({ lockPut: false });
  const out = await buildInNaver(KEYS, "1234", planFromDraft(DRAFT), { fetchImpl: nv.fn });
  assert.match(out.error, /바로 지웠습니다/);
  assert.ok(nv.calls.some((c) => c.m === "DELETE"));
  assert.ok(!nv.calls.some((c) => c.path === "/ncc/adgroups"));
});

test("만들 때 이미 중지면 PUT 생략 · 비즈채널 없으면 아무것도 만들지 않음 · 문구 실패는 안내", async () => {
  const a = fakeNaver({ lockOnCreate: true });
  await buildInNaver(KEYS, "1234", planFromDraft(DRAFT), { fetchImpl: a.fn });
  assert.ok(!a.calls.some((c) => c.m === "PUT"));
  const b = fakeNaver({ channels: [] });
  assert.match((await buildInNaver(KEYS, "1234", planFromDraft(DRAFT), { fetchImpl: b.fn })).error, /비즈채널/);
  assert.ok(!b.calls.some((c) => c.m === "POST"));
  const c = fakeNaver({ adOk: false });
  const out = await buildInNaver(KEYS, "1234", planFromDraft(DRAFT), { fetchImpl: c.fn });
  assert.ok(out.notes.some((n) => /직접 등록/.test(n)));
});

test("지우기: 중지 상태일 때만, 켜진 캠페인은 지우지 않음", async () => {
  const nv = fakeNaver();
  nv.store["cmp-on"] = { nccCampaignId: "cmp-on", userLock: false };
  nv.store["cmp-off"] = { nccCampaignId: "cmp-off", userLock: true };
  assert.match((await removeBuilt(KEYS, "1234", "cmp-on", { fetchImpl: nv.fn })).error, /켜져 있어/);
  assert.ok(nv.store["cmp-on"]);
  assert.equal((await removeBuilt(KEYS, "1234", "cmp-off", { fetchImpl: nv.fn })).ok, true);
  assert.equal(nv.store["cmp-off"], undefined);
  assert.match((await removeBuilt(KEYS, "1234", "../x", { fetchImpl: nv.fn })).error, /형식/);
});

let env;
before(() => { env = makeEnv(); });
test("콘솔 흐름: 승인 체크 필수 · 세팅안 없으면 안 됨 · 같은 세팅안 두 번 막기 · 기록", async () => {
  const e = { ...env, ...KEYS };
  await D.run(env.DB, "INSERT INTO ads_clients (customer_id, name, token) VALUES ('5555','코믹','tok5555')");
  const c = await A.getClient(env.DB, "5555");
  const nv = fakeNaver();
  assert.match((await A.buildSetup(e, env.DB, c, { approved: false }, { fetchImpl: nv.fn })).error, /승인/);
  assert.match((await A.buildSetup(e, env.DB, c, { approved: true }, { fetchImpl: nv.fn })).error, /세팅안이 없습니다/);
  const rep = { generatedAt: new Date().toISOString(), setupDraft: DRAFT };
  await A.saveReport(env.DB, "5555", rep, JSON.stringify(rep));
  const r = await A.buildSetup(e, env.DB, c, { approved: true, by: "운영자" }, { fetchImpl: nv.fn });
  assert.equal(r.error, undefined);
  assert.equal(r.keywords, 3);
  const b = (await A.getBuilds(env.DB))["5555"];
  assert.equal(b.campaignId, r.campaignId);
  assert.match((await A.buildSetup(e, env.DB, c, { approved: true }, { fetchImpl: nv.fn })).error, /이미 네이버에 만들었습니다/);
  assert.equal(nv.calls.filter((x) => x.m === "POST" && x.path === "/ncc/campaigns").length, 1);
});

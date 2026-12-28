// 여러 주 이어 돌리기: 지어낸 계정을 10주 동안 매일 자동 운영으로 돌려, 며칠이 지나야 드러나는 문제를 찾음
// (하루짜리 시험은 통과하는데 7일 · 21일이 지나면 멈추던 문제가 거듭돼 만듦, 12-28)
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import { ensureSchema } from "../src/schema.js";
import * as D from "../src/db.js";
import * as A from "../src/ads.js";

const DAY = 86400000, TASKS = ["undo", "bids", "abtest", "negatives", "shift", "copy", "expand", "budget"];
const kst = (t) => new Date(t + 9 * 3600000).toISOString().slice(0, 10);

export async function runWeeks({ days = 70, start = Date.parse("2027-04-05T23:10:00Z"), sells = new Set(["후보2", "후보7"]), candidates = 25, mode = "efficiency", halt = null, copy = false } = {}) {
  mock.timers.enable({ apis: ["Date"], now: start });
  try {
    const env = makeEnv();
    await ensureSchema(env.DB);
    const keys = { ...env, NAVER_ADS_API_KEY: "k", NAVER_ADS_SECRET: "s", IGNORE_HOLIDAY_TODAY: "" };      // 날짜가 정해진 시험이라 명절 쉼도 실제처럼
    await A.syncClients(env.DB, [{ id: "9001", name: "지어낸 가게" }]);
    await env.DB.prepare("UPDATE ads_clients SET autopilot=1, managed=1, autopilot_plus=1, margin_confirmed=1, autopilot_on_at=? WHERE customer_id='9001'").bind(new Date(start - 40 * DAY).toISOString()).run();
    // 키워드마다 '입찰가 1,000원일 때 하루 클릭'과 '클릭당 값', 광고비는 입찰가를 따라 움직임
    const kw = new Map();
    const add = (id, name, bid, clk, born, sell) => kw.set(id, { id, name, bid, clk, born, sell, on: true, days: [], seen: (kw.size * 11) % 40 });
    for (let i = 0; i < 6; i++) add(`nkw-b${i}`, `기존${i}`, 1000, 6, start - 60 * DAY, i < 4);
    let seq = 0;
    const ads = [];
    const calls = [];
    const fetchImpl = async (u, init) => {
      const path = new URL(String(u)).pathname, m = init.method, body = init.body ? JSON.parse(init.body) : undefined;
      const j = (status, data) => ({ ok: status < 300, status, json: async () => data });
      const id = path.split("/").pop();
      if (m === "GET") {
        const k = kw.get(id);
        if (k) return j(200, { nccKeywordId: id, nccAdgroupId: "grp-1", bidAmt: k.bid, useGroupBidAmt: false, userLock: !k.on, inspectStatus: "APPROVED" });
        if (id === "grp-1") return j(200, { nccAdgroupId: "grp-1", bidAmt: 1000 });
        if (id === "nad-1" || ads.some((a) => a.nccAdId === id)) return j(200, ads.find((a) => a.nccAdId === id) || { nccAdId: "nad-1", nccAdgroupId: "grp-1", type: "TEXT_45", ad: { headline: "기존 문구", description: "지어낸 가게", pc: { final: "https://example.com" }, mobile: { final: "https://example.com" } }, inspectStatus: "APPROVED" });
        return j(404, {});
      }
      calls.push({ day: kst(Date.now()), m, path });
      if (m === "PUT") {
        for (const o of Array.isArray(body) ? body : [body]) { const k = kw.get(o.nccKeywordId); if (k) { if (o.bidAmt) k.bid = o.bidAmt; if (o.userLock !== undefined) k.on = !o.userLock; } }
        return j(200, body);
      }
      if (m === "POST" && path.endsWith("/keywords")) {
        const made = body.map((b) => { const nid = `nkw-n${++seq}`; add(nid, b.keyword, b.bidAmt || 1000, 5, Date.now(), sells.has(b.keyword)); return { ...b, nccKeywordId: nid, inspectStatus: "APPROVED" }; });
        return j(200, made);
      }
      if (m === "POST" && path.endsWith("/ads")) { const a = { ...(Array.isArray(body) ? body[0] : body), nccAdId: `nad-n${ads.length + 1}`, inspectStatus: "APPROVED", at: day0(Date.now()) }; ads.push(a); return j(200, a); }
      return j(200, [{}]);
    };
    // 하루치 광고: 클릭 · 광고비 · 구매 (구매는 우연 없이 클릭 40번에 하나, 시험이 늘 같은 결과를 내게)
    const total = [], day0 = (t) => Math.round((t - start) / DAY);
    const stopped = (t) => !!halt && day0(t) >= halt[0] && day0(t) < halt[1];      // 충전금이 떨어져 광고가 통째로 멈춘 날
    const simDay = (t) => {
      let cost = 0, sales = 0, conv = 0, clk = 0;
      for (const k of kw.values()) {
        const c = !stopped(t) && k.on && t >= k.born ? k.clk * k.bid / 1000 : 0, w = c * k.bid * 0.8;
        k.seen = (k.seen || 0) + (k.sell ? c : 0);
        const v = Math.floor(k.seen / 40); k.seen -= v * 40;
        k.days.push({ t, clk: c, cost: w, conv: v });
        cost += w; clk += c; conv += v; sales += v * 60000;
      }
      total.push({ date: kst(t), cost, clk, conv, sales, profit: sales * 0.5 - cost });
    };
    for (let d = -60; d < 0; d++) simDay(start + d * DAY);
    const report = () => {
      const since = Date.now() - 28 * DAY - DAY / 2, names = new Set([...kw.values()].map((k) => k.name));
      const sum = (l, f) => l.reduce((a, x) => a + x[f], 0);
      const items = [...kw.values()].filter((k) => k.on).map((k) => {
        const l = k.days.filter((x) => x.t > since), clk = Math.round(sum(l, "clk")), cost = sum(l, "cost"), conv = sum(l, "conv");
        return { id: k.id, name: k.name, campaign: "c", campaignId: "cmp-1", adgroupId: "grp-1", bidAmt: k.bid, clk, imp: clk * 30, cost, conv, sales: conv * 60000, profit: 0,
          rank: k.bid > 900 ? 1.5 : 3, verdict: clk < 30 ? "판단 보류" : conv ? (mode === "profit" && conv * 30000 > cost * 1.5 ? "증액" : "유지") : mode === "profit" && clk > 120 ? "중단 검토" : "감액" };
      });
      const l = total.slice(-28);
      let gap = 0; while (gap < total.length && !(total.at(-1 - gap).cost > 0)) gap++;
      return { generatedAt: new Date().toISOString(), mode, ...(mode === "efficiency" ? { effReason: "fewConv" } : {}), settings: { step: 0.2 }, alerts: gap >= 3 ? [{ type: "stopped", level: "높음", days: gap }] : [],
        period: { since: l[0].date, until: l.at(-1).date, days: 28 }, totals: { cost: sum(l, "cost"), clk: sum(l, "clk"), conv: sum(l, "conv"), sales: sum(l, "sales"), profit: 0 },
        daily: total.slice(-62), items, campaigns: [], adTests: [], negativeKeywords: [], extensionIdeas: [],
        adCopy: copy ? [{ adId: "nad-1", adgroupId: "grp-1", campaign: "c", headline: "기존 문구", groupAds: 1 + ads.length, suggestions: [0, 1, 2].map((i) => ({ headline: `새 제목 ${ads.length}-${i}`, description: `지어낸 가게의 설명 문장입니다 ${ads.length}-${i}` })) }] : [],
        positiveKeywords: Array.from({ length: candidates }, (_, i) => `후보${i + 1}`).filter((n) => !names.has(n)).map((term) => ({ term, adgroupId: "grp-1", campaign: "c", cost: 0, clk: 0, bid: 500, estDaily: 1500 })) };
    };
    const log = [];
    for (let d = 0; d < days; d++) {
      mock.timers.setTime(start + d * DAY);
      const r = report();
      await A.saveReport(env.DB, "9001", r, JSON.stringify(r));
      const c = await A.getClient(env.DB, "9001"), day = { d, date: kst(Date.now()), out: {} };
      for (const t of TASKS) day.out[t] = await A.autopilotRun(keys, env.DB, c, t, { fetchImpl });
      simDay(Date.now());
      log.push(day);
    }
    return { log, kw, total, calls, env, ads };
  } finally { mock.timers.reset(); }
}

const of = (day, task, op) => (day.out[task].done || []).filter((x) => x.op === op);
const whyOf = (o) => (typeof o.skipped === "string" ? o.skipped : (o.skipped || []).map((x) => x.reason).join(" / "));

test("12주 이어 돌리기: 오류 없이, 광고비는 늘지 않고, 새 키워드 시험이 끊기지 않음", async () => {
  const { log, kw, total } = await runWeeks({ days: 84 });
  const before = total.slice(0, 60).reduce((a, x) => a + x.cost, 0) / 60, after = total.slice(60);
  for (const day of log) for (const [task, o] of Object.entries(day.out)) assert.ok(!o.error && !o.fault, `${day.d}일째 ${task}: ${o.error}`);
  for (let w = 0; w < 12; w++) {
    const c = after.slice(w * 7, w * 7 + 7).reduce((a, x) => a + x.cost, 0) / 7;
    assert.ok(c <= before, `${w + 1}주째 하루 ${Math.round(c)}원, 시작 전 ${Math.round(before)}원보다 늘어남`);
  }
  const added = log.filter((d) => of(d, "expand", "add_keyword").length).map((d) => d.d);
  assert.ok(added.length >= 13, `시험한 새 키워드 ${added.length}개`);                    // 아낀 돈이 7일 만에 사라지던 때는 11개
  added.forEach((d, i) => i && assert.ok(d - added[i - 1] <= 21, `${added[i - 1]}일째부터 ${d - added[i - 1]}일 동안 새 시험이 없음`));
  // 안 팔린 시험은 5주 안에 꺼지고, 팔린 것은 살아 있음
  const end = log.at(-1).d;
  for (const k of [...kw.values()].filter((x) => x.id.startsWith("nkw-n"))) {
    const age = end - log.findIndex((d) => of(d, "expand", "add_keyword").some((x) => x.name === k.name));
    if (!k.sell && age > 35) assert.equal(k.on, false, `${k.name}: ${age}일째 안 팔리는데 켜져 있음`);
    if (k.sell) assert.equal(k.on, true, `${k.name}: 팔리는데 꺼짐`);
  }
});

test("충전금이 떨어져 멈췄다 다시 켜짐: 광고가 나간 날로 7일이 지나야 같은 키워드를 또 바꾸고, 새 문구 시험도 그만큼 더 기다림", async () => {
  // 멈춘 지 하루 이틀은 쉬는 날인지 멈춘 것인지 알 수 없어, 확인되는 사흘째부터 따짐
  const halt = [20, 34], stoppedIn = (a, b) => Math.max(0, Math.min(b, halt[1]) - Math.max(a, halt[0]));
  for (const mode of ["efficiency", "profit"]) {
    const { log, ads } = await runWeeks({ days: 84, mode, halt, copy: true });
    const last = new Map();
    for (const day of log) for (const [task, o] of Object.entries(day.out)) {
      assert.ok(!o.error && !o.fault, `${day.d}일째 ${task}: ${o.error}`);
      for (const x of o.done || []) if (/^bid_/.test(x.op)) {
        const p = last.get(x.name);
        if (p != null && day.d >= halt[0] + 3) assert.ok(day.d - p - stoppedIn(p, day.d) >= 7, `${mode} ${x.name}: ${p}일째 바꾸고 광고가 나간 지 ${day.d - p - stoppedIn(p, day.d)}일 만에 또 바꿈`);
        last.set(x.name, day.d);
      }
      if (day.d >= halt[0] + 3 && day.d < halt[1]) assert.equal((o.done || []).length, 0, `${day.d}일째 멈춰 있는데 ${task}`);
    }
    ads.forEach((a, i) => i && assert.ok(a.at - ads[i - 1].at - stoppedIn(ads[i - 1].at, a.at) >= 28, "새 문구가 28일을 다 겨루기 전에 또 바뀜"));
    assert.ok(log.some((d) => d.d >= halt[1] && d.d <= halt[1] + 21 && Object.values(d.out).some((o) => (o.done || []).length)), "다시 켠 뒤 3주 안에 아무 일도 안 함");
  }
});

test("명절을 지나도 다시 움직임: 쉬는 동안은 바꾸지 않고, 끝나면 이어서 시험", async () => {
  const { log } = await runWeeks({ days: 91, start: Date.parse("2027-01-10T23:10:00Z") });
  const rest = log.filter((d) => /앞뒤라 자동 운영은 쉼/.test(whyOf(d.out.expand)));
  assert.ok(rest.length >= 5 && rest.length <= 20, `쉰 날 ${rest.length}`);
  for (const d of rest) for (const [t, o] of Object.entries(d.out)) assert.equal((o.done || []).length, 0, `${d.date} ${t}`);
  const last = rest.at(-1).d;
  assert.ok(log.some((d) => d.d > last && d.d <= last + 21 && of(d, "expand", "add_keyword").length), "명절 뒤 3주 안에 새 시험이 다시 시작되지 않음");
  for (const day of log) for (const [t, o] of Object.entries(day.out)) assert.ok(!o.error && !o.fault, `${day.date} ${t}: ${o.error}`);
});

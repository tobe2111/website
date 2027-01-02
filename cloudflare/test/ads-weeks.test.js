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

export async function runWeeks({ days = 70, onDay = null, extraAlerts = [], start = Date.parse("2027-04-05T23:10:00Z"), sells = new Set(["후보2", "후보7"]), candidates = 25, mode: modeIn = "efficiency", halt = null, copy = false, garble = false, flaky = 0, seed = 7, missing = [], twice = false, broken = null, human = null, spike = null, reject = null, camps = false, groupBid = false, slots = 0, onAds = null, junk = 0 } = {}) {
  mock.timers.enable({ apis: ["Date"], now: start });
  try {
    const env = makeEnv();
    await ensureSchema(env.DB);
    const keys = { ...env, NAVER_ADS_API_KEY: "k", NAVER_ADS_SECRET: "s", IGNORE_HOLIDAY_TODAY: "" };      // 날짜가 정해진 시험이라 명절 쉼도 실제처럼
    await A.syncClients(env.DB, [{ id: "9001", name: "지어낸 가게" }]);
    await env.DB.prepare("UPDATE ads_clients SET autopilot=1, managed=1, autopilot_plus=1, margin_confirmed=1, autopilot_on_at=? WHERE customer_id='9001'").bind(new Date(start - 40 * DAY).toISOString()).run();
    // 키워드마다 '입찰가 1,000원일 때 하루 클릭'과 '클릭당 값', 광고비는 입찰가를 따라 움직임
    const kw = new Map();
    let grpBid = 1000;      // 광고그룹 입찰가 (groupBid 면 기존 키워드가 이것을 따름)
    const add = (id, name, bid, clk, born, sell) => kw.set(id, { id, name, bid, clk, born, sell, on: true, follow: groupBid && id.startsWith("nkw-b"), days: [], seen: (kw.size * 11) % 40 });
    for (let i = 0; i < 6; i++) add(`nkw-b${i}`, `기존${i}`, 1000, 6, start - 60 * DAY, i < 4);
    let seq = 0;
    const ads = [], faults = [];
    let adSeq = 0;
    const blocked = [];      // 등록된 제외 키워드
    let rs = seed;
    const rnd = () => (rs = (rs * 48271) % 2147483647) / 2147483647;      // 늘 같은 순서의 우연
    const calls = [];
    // 진짜 엔진(budget_shift)과 같은 규칙: 주는 쪽이 최근 7일 실제로 쓰던 돈에서 덜 쓰게 되는 만큼만 옮김
    const shiftPlan = () => {
      const spent = [...kw.values()].filter((k) => campOf(k) === "cmp-loss").reduce((a, k) => a + k.days.slice(-7).reduce((x, y) => x + y.cost, 0), 0) / 7;
      const idle = Math.max(0, budget["cmp-loss"] - spent), amount = Math.floor(Math.min(budget["cmp-loss"] * 0.3 - idle, spent * 0.45, budget["cmp-win"] * 0.3) / 1000) * 1000;
      return amount >= 1000 ? [{ from: "cmp-loss", fromId: "cmp-loss", to: "cmp-win", toId: "cmp-win", amount, cut: Math.ceil((idle + amount) / 100) * 100 }] : [];
    };
    let mode = typeof modeIn === "function" ? modeIn(0) : modeIn;      // 전환이 적은 계정은 '클릭 값 판단'과 '이익 판단'을 오감
    const refused = (name) => !!reject && reject.test(name);           // 네이버 검수에서 반려되는 말 (광고가 안 나감)
    // 캠페인 둘: 잘 되는데 예산이 모자란 곳(기존0~3)과 손해 나는 곳(기존4 · 5). 하루 예산까지만 광고가 나감
    const budget = { "cmp-win": 9000, "cmp-loss": 12000 }, campOf = (k) => (!camps ? "cmp-1" : k.id.startsWith("nkw-b") && !k.sell ? "cmp-loss" : "cmp-win");
    const fetchImpl = async (u, init) => {
      const url = new URL(String(u)), path = url.pathname, m = init.method, field = url.searchParams.get("fields");
      let body = init.body ? JSON.parse(init.body) : undefined;
      // 네이버는 fields 로 정한 칸만 바꿈 (읽은 것을 통째로 돌려보내도 다른 칸은 그대로)
      const only = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => /^ncc/.test(k) || ({ budget: ["dailyBudget"], bidAmt: ["bidAmt", "useGroupBidAmt"] }[field] || [field]).includes(k)));
      if (m === "PUT" && field) body = Array.isArray(body) ? body.map(only) : only(body);
      const j = (status, data) => ({ ok: status < 300, status, json: async () => data });
      const id = path.split("/").pop();
      // 네이버가 가끔 오류: 아예 안 됨(503) · 바뀌었는데 응답만 못 받음(시간 초과)
      const bad = flaky && rnd() < flaky ? (garble ? "garble" : rnd() < 0.5 ? "refuse" : "lost") : "";
      if (bad) faults.push({ day: day0(Date.now()), m, path, bad });
      if (bad === "garble" && garble === "part") {      // 읽은 답에서 칸 하나만 비었거나 이상한 글자
        const r = await answer(m, path, id, body, j), d = JSON.parse(JSON.stringify(await r.json()));
        for (const o of m === "GET" ? [d].flat().filter((x) => x && typeof x === "object") : []) {
          const ks = Object.keys(o).filter((k) => !/^ncc/.test(k)), k = ks[Math.floor(rnd() * ks.length)];
          if (k) o[k] = [null, "", "-", []][Math.floor(rnd() * 4)];
        }
        return j(r.status, d);
      }
      if (bad === "refuse" || (bad && m === "GET")) return j(503, { title: "Service Unavailable" });
      const done = await answer(m, path, id, body, j);
      if (bad === "garble") return j(200, [null, {}, []][Math.floor(rnd() * 3)]);      // 됐는데 답이 비어 있음 · 읽기는 빈 답
      if (bad === "lost") throw new Error("The operation was aborted due to timeout");
      return done;
    };
    const answer = async (m, path, id, body, j) => {
      if (m === "GET") {
        if (path === "/ncc/keywords") return j(200, [...kw.values()].map((k) => ({ nccKeywordId: k.id, keyword: k.name, userLock: !k.on })));
        if (path.endsWith("/restricted-keywords")) return j(200, blocked.map((k, i) => ({ nccRestrictKeywordId: `r${i}`, keyword: k })));
        if (path === "/ncc/ads") return j(200, slots ? [{ nccAdId: "nad-1" }, ...ads] : ads);
        const k = kw.get(id);
        if (k) return j(200, { nccKeywordId: id, nccAdgroupId: "grp-1", bidAmt: k.follow ? 70 : k.bid, useGroupBidAmt: k.follow, userLock: !k.on, inspectStatus: refused(k.name) ? "REJECTED" : "APPROVED" });
        if (budget[id]) return j(200, { nccCampaignId: id, dailyBudget: budget[id], useDailyBudget: true });
        if (id === "grp-1") return j(200, { nccAdgroupId: "grp-1", bidAmt: grpBid });
        if (id === "nad-1" || ads.some((a) => a.nccAdId === id)) return j(200, ads.find((a) => a.nccAdId === id) || { nccAdId: "nad-1", nccAdgroupId: "grp-1", type: "TEXT_45", ad: { headline: "기존 문구", description: "지어낸 가게", pc: { final: "https://example.com" }, mobile: { final: "https://example.com" } }, inspectStatus: "APPROVED" });
        return j(404, {});
      }
      calls.push({ day: kst(Date.now()), m, path });
      if (m === "DELETE" && path.startsWith("/ncc/ads/")) { const i = ads.findIndex((a) => a.nccAdId === id); if (i < 0) return j(404, {}); ads.splice(i, 1); return j(200, {}); }
      if (m === "PUT" && path.startsWith("/ncc/ads/")) { const a = ads.find((x) => x.nccAdId === id); if (a) Object.assign(a, body); return j(200, body); }
      if (m === "PUT") {
        if (budget[id]) budget[id] = Number(body.dailyBudget) || budget[id];
        if (id === "grp-1" && body.bidAmt) { grpBid = body.bidAmt; for (const k of kw.values()) if (k.follow) k.bid = grpBid; }
        for (const o of Array.isArray(body) ? body : [body]) { const k = kw.get(o.nccKeywordId); if (k) { if (o.useGroupBidAmt !== undefined) k.follow = !!o.useGroupBidAmt; if (k.follow) k.bid = grpBid; else if (o.bidAmt) k.bid = o.bidAmt; if (o.userLock !== undefined) k.on = !o.userLock; } }
        return j(200, body);
      }
      if (m === "POST" && path.endsWith("/restricted-keywords")) { blocked.push(...body.map((b) => b.keyword)); return j(200, body); }
      if (m === "POST" && path.endsWith("/keywords")) {
        const made = body.map((b) => { const nid = `nkw-n${++seq}`; add(nid, b.keyword, b.bidAmt || 1000, 5, Date.now(), sells.has(b.keyword)); return { ...b, nccKeywordId: nid, inspectStatus: "APPROVED" }; });
        return j(200, made);
      }
      if (m === "POST" && path.endsWith("/ads")) {
        if (slots && ads.length + 1 >= slots) return j(400, { title: "소재 등록 개수 초과" }); const a = { ...(Array.isArray(body) ? body[0] : body), nccAdId: `nad-n${++adSeq}`, inspectStatus: "APPROVED", at: day0(Date.now()) }; ads.push(a); return j(200, a); }
      return j(200, [{}]);
    };
    // 하루치 광고: 클릭 · 광고비 · 구매 (구매는 우연 없이 클릭 40번에 하나, 시험이 늘 같은 결과를 내게)
    const total = [], day0 = (t) => Math.round((t - start) / DAY);
    const stopped = (t) => !!halt && day0(t) >= halt[0] && day0(t) < halt[1];      // 충전금이 떨어져 광고가 통째로 멈춘 날
    const lostTrack = (t) => !!broken && day0(t) >= broken[0] && day0(t) < broken[1];      // 팔리는데 전환 추적이 끊겨 0건으로 보이는 날
    const simDay = (t) => {
      let cost = 0, sales = 0, conv = 0, clk = 0;
      const wants = (k) => (!stopped(t) && k.on && t >= k.born && !refused(k.name) ? k.clk * k.bid / 1000 : 0), room = {};
      if (camps) for (const id of Object.keys(budget)) room[id] = Math.min(1, budget[id] / ([...kw.values()].filter((k) => campOf(k) === id).reduce((a, k) => a + wants(k) * k.bid * 0.8, 0) || 1));
      for (const k of kw.values()) {
        const c = wants(k) * (camps ? room[campOf(k)] : 1), w = c * k.bid * 0.8;
        k.seen = (k.seen || 0) + (k.sell ? c : 0);
        const real = Math.floor(k.seen / 40), v = lostTrack(t) ? 0 : real; k.seen -= real * 40;
        k.days.push({ t, clk: c, cost: w, conv: v });
        cost += w; clk += c; conv += v; sales += v * 60000;
      }
      total.push({ date: kst(t), cost, clk, conv, sales, profit: sales * 0.5 - cost });
    };
    for (let d = -60; d < 0; d++) simDay(start + d * DAY);
    // 실제 엔진(revate analyze.py)의 판정: 이익 기준은 매출로, 클릭 기준은 클릭 값 · 클릭률로만 봐서 안 팔려도 클릭 값이 보통이면 '유지'.
    // 클릭 기준에서 '비싼 클릭'은 팔리지 않는 기존 키워드 둘로 둠
    const verdictOf = (k, clk, conv, cost) => clk < 30 ? "판단 보류"
      : mode !== "efficiency" ? (conv ? (conv * 30000 > cost * 1.5 ? "증액" : "유지") : clk > 120 ? "중단 검토" : "감액")
        : k.id.startsWith("nkw-b") && !k.sell ? "감액" : "유지";
    const report = () => {
      const since = Date.now() - 28 * DAY - DAY / 2, names = new Set([...kw.values()].map((k) => k.name));
      const sum = (l, f) => l.reduce((a, x) => a + x[f], 0);
      const items = [...kw.values()].map((k) => {
        const old = k.days.filter((x) => x.t <= since && x.t > since - 28 * DAY);
        const l = k.days.filter((x) => x.t > since), clk = Math.round(sum(l, "clk")), cost = sum(l, "cost"), conv = sum(l, "conv");
        return { id: k.id, name: k.name, ...(!conv && sum(old, "conv") ? { soldBefore: true } : {}), campaign: campOf(k), campaignId: campOf(k), adgroupId: "grp-1", bidAmt: k.bid, bid: k.bid, useGroupBid: k.follow, ...(k.on ? {} : { kwOff: true }), clk, imp: clk * 30, cost, conv, sales: mode === "leads" ? 0 : conv * 60000, profit: 0, ...(mode === "leads" ? { leads: conv } : {}),
          rank: k.bid > 900 ? 1.5 : 3, verdict: verdictOf(k, clk, conv, cost) };
      });
      const l = total.slice(-28);
      let gap = 0; while (gap < total.length && !(total.at(-1 - gap).cost > 0)) gap++;
      // 엔진(alerts.py)과 같은 '전환이 끊김' 신호: 평소대로면 4.6건 넘게 났을 동안 0건
      let dry = 0; while (dry < 28 && !total.at(-1 - dry).conv) dry++;
      const was = total.slice(-62, total.length - dry), usual = sum(was, "conv") / sum(was, "clk") * sum(total.slice(total.length - dry), "clk");
      const dryAlert = dry >= 3 && usual >= 4.6 ? [{ level: mode === "profit" ? "높음" : "주의", title: `최근 ${dry}일 전환 0건` }] : [];
      return { generatedAt: new Date().toISOString(), mode, ...(mode === "efficiency" ? { effReason: "fewConv" } : {}), settings: { step: 0.2 }, alerts: gap >= 3 ? [{ type: "stopped", level: "높음", days: gap }] : [...dryAlert, ...(typeof extraAlerts === "function" ? extraAlerts(day0(Date.now())) : extraAlerts)],
        period: { since: l[0].date, until: l.at(-1).date, days: 28 }, totals: { cost: sum(l, "cost"), clk: sum(l, "clk"), conv: sum(l, "conv"), sales: sum(l, "sales"), profit: 0 },
        daily: total.slice(-62), items, ...(camps ? { campBudgets: { ...budget } } : {}), adTests: slots ? ads.filter((a) => !a.userLock && day0(Date.now()) - a.at >= 21).map((a) => ({ adgroupId: "grp-1", loserAdId: a.nccAdId, loser: "진 문구", campaign: "c" })) : [],
        campaigns: camps ? [{ id: "cmp-win", name: "cmp-win", campaignId: "cmp-win", cost: 1, verdict: "유지" }, { id: "cmp-loss", name: "cmp-loss", campaignId: "cmp-loss", cost: 1, verdict: "감액" }] : [],
        ...(camps && mode !== "efficiency" ? { budgetShift: shiftPlan() } : {}), negativeKeywords: Array.from({ length: junk }, (_, i) => ({ term: `무료 나눔${i}`, adgroupId: "grp-1", campaign: "c", cost: 3000 - i, clk: 5, kind: "junk" })), extensionIdeas: [],
        adCopy: copy ? [{ adId: "nad-1", adgroupId: "grp-1", campaign: "c", headline: "기존 문구", groupAds: 1 + ads.filter((a) => !a.userLock).length, slotsFull: !!slots && ads.length + 1 >= slots, suggestions: slots && ads.length + 1 >= slots ? [] : [0, 1, 2].map((i) => ({ headline: `새 제목 ${adSeq}-${i}`, description: `지어낸 가게의 설명 문장입니다 ${adSeq}-${i}` })) }] : [],
        positiveKeywords: Array.from({ length: candidates }, (_, i) => `후보${i + 1}`).filter((n) => !names.has(n)).map((term) => ({ term, adgroupId: "grp-1", campaign: "c", cost: 0, clk: 0, bid: 500, estDaily: 1500 })) };
    };
    const log = [];
    for (let d = 0; d < days; d++) {
      mock.timers.setTime(start + d * DAY);
      if (typeof modeIn === "function") mode = modeIn(d);
      if (missing.includes(d)) { simDay(Date.now()); log.push({ d, date: kst(Date.now()), out: {} }); continue; }      // 아침 실행이 통째로 빠진 날
      if (onAds) onAds(d, ads);
      if (onDay) await onDay(d, env.DB);
      if (human) human(d, kw, { budget, ads, grp: (v) => { if (v) { grpBid = v; for (const k of kw.values()) if (k.follow) k.bid = v; } return grpBid; } });      // 사람이 네이버 화면에서 직접 바꾼 것
      const r = report();
      await A.saveReport(env.DB, "9001", r, JSON.stringify(r));
      const c = await A.getClient(env.DB, "9001"), day = { d, date: kst(Date.now()), out: {} };
      for (const t of TASKS) {
        day.out[t] = await A.autopilotRun(keys, env.DB, c, t, { fetchImpl });
        if (twice) day.again = [...(day.again || []), await A.autopilotRun(keys, env.DB, c, t, { fetchImpl })];
      }
      if (spike && spike.includes(d)) {      // 낮에 갑자기 비싼 클릭이 몰림 → 1시간마다 도는 감시가 그날만 낮춤
        const w = A.runawayWatchItems(c, r).slice(0, 2).map((x) => ({ id: x.id, today: Math.max(20000, x.avg * 5), conv: 0 }));
        day.runaway = await A.runawayRun(keys, env.DB, c, w, undefined, { fetchImpl });
      }
      simDay(Date.now());
      log.push(day);
    }
    return { log, kw, total, calls, env, ads, faults, budget, blocked, start0: start };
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

// 네이버의 실제 값과 우리 기록이 같은가: 어긋난 것들의 목록
async function mismatches({ env, kw, ads, start0 }, skipAfter) {
  const out = [], acts = await D.all(env.DB, "SELECT * FROM ads_actions WHERE customer_id='9001' AND applied=1 ORDER BY id");
  const known = new Set(), knownAds = new Set(), last = new Map();
  for (const a of acts) {
    const ap = JSON.parse(a.apply_json || "{}");
    if (a.op === "add_keyword") known.add(ap.objId);
    if (a.op === "add_ad") knownAds.add(ap.objId);
    if (/^bid_/.test(a.op) && !a.undone_at) last.set(ap.objId || a.item_id, { v: Number(ap.afterValue), at: a.done_at });
  }
  for (const k of kw.values()) if (k.id.startsWith("nkw-n") && !known.has(k.id) && k.born < skipAfter) out.push(`기록에 없는 새 키워드 ${k.name}`);
  for (const x of ads) if (!knownAds.has(x.nccAdId) && start0 + x.at * DAY < skipAfter) out.push(`기록에 없는 새 문구 ${x.nccAdId}`);
  for (const [id, x] of last) { const k = kw.get(id); if (k && k.bid !== x.v && Date.parse(x.at) < skipAfter) out.push(`${k.name} 입찰가 기록 ${x.v} · 실제 ${k.bid}`); }
  return out;
}

test("등록은 됐는데 답이 비어 오거나 끊김: 새 키워드 · 새 문구 · 제외 키워드가 모두 기록에 남고, 두 번 등록하지 않음", async () => {
  A.setReadbackRetryMs(0);
  const start = Date.parse("2027-04-05T23:10:00Z");
  for (const [garble, seed, mode] of [[true, 592, "profit"], [true, 666, "efficiency"], [false, 407, "leads"]]) {
    const r = await runWeeks({ days: 60, start, flaky: 0.12, garble, seed, copy: true, mode, junk: 3 });
    assert.ok(r.faults.some((f) => f.m === "POST"), "등록 중에 끊긴 적이 없음");
    assert.ok(r.ads.length && [...r.kw.keys()].some((k) => k.startsWith("nkw-n")), "새로 만든 것이 없음");
    assert.deepEqual(await mismatches(r, start + 55 * DAY), [], `우연 ${seed}`);
    const neg = r.blocked.filter((x) => x !== A.NEG_CANARY);
    assert.equal(new Set(neg).size, neg.length, "제외 키워드를 두 번 등록");
    for (const day of r.log) for (const [t, o] of Object.entries(day.out)) assert.ok(!o.error && !o.fault, `${day.d}일째 ${t}: ${o.error}`);
  }
});

test("네이버 값 읽기: 숫자 · 켜짐이 아닌 답은 '못 읽음'", () => {
  for (const v of [null, "", " ", "-", [], {}, true]) assert.equal(A.fieldValue({ bidAmt: v, dailyBudget: v }, "bidAmt"), undefined, JSON.stringify(v));
  for (const v of [null, "", "-", []]) assert.equal(A.fieldValue({ userLock: v }, "userLock"), undefined, JSON.stringify(v));
  assert.deepEqual([0, 500, "500"].map((v) => A.fieldValue({ dailyBudget: v }, "budget")), [0, 500, 500]);
  assert.deepEqual([true, 1, false, 0, undefined].map((v) => A.fieldValue({ userLock: v }, "userLock")), [1, 1, 0, 0, 0]);
});

test("읽은 답에서 칸 하나가 비어 옴: 못 읽은 값을 '0원' · '켜져 있음'으로 보지 않아, 기록이 실제와 맞고 사람이 바꿨다고 잘못 적지 않음", async () => {
  const start = Date.parse("2027-04-05T23:10:00Z");
  for (const [seed, mode, groupBid] of [[11, "efficiency", false], [12, "profit", true], [13, "profit", false], [14, "efficiency", true]]) {
    const r = await runWeeks({ days: 70, start, flaky: 0.2, garble: "part", seed, mode, groupBid, copy: true, camps: true, slots: 3, spike: [20, 45] }), tag = `우연 ${seed}`;
    assert.ok(r.faults.length > 50, "칸이 빈 답을 충분히 겪지 않음");
    assert.deepEqual(await mismatches(r, start + 65 * DAY), [], tag);
    for (const day of r.log) for (const [t, o] of Object.entries(day.out)) assert.ok(!o.error && !o.fault, `${tag} ${day.d}일째 ${t}: ${o.error}`);
    const bids = [...r.kw.values()].filter((k) => k.bid < 70 || k.bid > 5000);
    assert.deepEqual(bids, [], `${tag}: 엉뚱한 입찰가`);
    const human = (await D.all(r.env.DB, "SELECT item_name, op, apply_json FROM ads_actions")).filter((a) => { const p = JSON.parse(a.apply_json || "{}"); return p.byHuman || p.driftAt || p.drift !== undefined; });
    assert.deepEqual(human.map((a) => `${a.op} ${a.item_name}`), [], `${tag}: 사람이 바꾼 적이 없는데 바꿨다고 적음`);
  }
});

test("등록 확인: 사람이 먼저 만들어 둔 같은 제목의 문구를 AI 것으로 적지 않음 · 빈 목록이면 기록을 지우지 않음", async () => {
  const env = makeEnv();
  await ensureSchema(env.DB);
  const keys = { ...env, NAVER_ADS_API_KEY: "k", NAVER_ADS_SECRET: "s" };
  await A.syncClients(env.DB, [{ id: "9101", name: "지어낸 가게" }]);
  const c = await A.getClient(env.DB, "9101"), at = Date.now() - DAY;
  await D.run(env.DB, `INSERT INTO ads_actions (customer_id, platform, item_id, item_name, action, op, done_at, by_who, applied, undone_at, apply_json)
    VALUES ('9101','naver','copy:nad-1|0','새 제목','문구','add_ad',?,'auto',1,'',?)`, new Date(at).toISOString(),
    JSON.stringify({ level: "ad", field: "userLock", objId: "", adgroupId: "grp-1", created: true, afterValue: "새 제목", status: "uncertain" }));
  const settle = (list) => A.settleUncertain(keys, env.DB, c, { fetchImpl: async () => ({ ok: true, status: 200, json: async () => list }) });
  const row = () => D.all(env.DB, "SELECT apply_json FROM ads_actions WHERE customer_id='9101'");
  await settle([]); await settle([null, {}]);
  assert.equal((await row()).length, 1);
  const human = { nccAdId: "nad-human", ad: { headline: "새 제목" }, regTm: new Date(at - 30 * DAY).toISOString() };
  await settle([human, { nccAdId: "nad-ai", ad: { headline: "새 제목" }, regTm: new Date(at + 1000).toISOString() }]);
  assert.equal(JSON.parse((await row())[0].apply_json).objId, "nad-ai");
});

test("네이버가 가끔 오류 · 응답 끊김: 다음 날이면 기록이 실제와 맞고, 총 광고비는 늘지 않음", async () => {
  for (const seed of [7, 21, 99]) {
    const start = Date.parse("2027-04-05T23:10:00Z"), r = await runWeeks({ days: 84, start, flaky: 0.1, seed, copy: true });
    assert.ok(r.faults.length > 50 && r.faults.some((f) => f.bad === "lost" && f.m !== "GET"), "오류를 충분히 겪지 않음");
    // 마지막 사흘에 생긴 것은 아직 확인할 기회가 없었음
    assert.deepEqual(await mismatches(r, start + 80 * DAY), [], `우연 ${seed}`);
    const before = r.total.slice(0, 60).reduce((a, x) => a + x.cost, 0) / 60;
    for (let w = 0; w < 12; w++) {
      const c = r.total.slice(60 + w * 7, 67 + w * 7).reduce((a, x) => a + x.cost, 0) / 7;
      assert.ok(c <= before * 1.1, `우연 ${seed} ${w + 1}주째 하루 ${Math.round(c)}원, 시작 전 ${Math.round(before)}원`);
    }
    assert.ok(new Set([...r.kw.values()].map((k) => k.name)).size === r.kw.size, "같은 키워드를 두 번 등록");
  }
});

test("아침 실행이 며칠 빠지거나 같은 날 두 번 불려도: 겹쳐 바꾸지 않고, 빠진 뒤 다시 이어 감", async () => {
  const miss = await runWeeks({ days: 70, missing: [5, 6, 7, 20, 21, 22, 23, 24, 25, 40] });
  for (const d of miss.log) for (const [t, o] of Object.entries(d.out)) assert.ok(!o.error && !o.fault, `${d.d}일째 ${t}: ${o.error}`);
  assert.ok(miss.log.some((d) => d.d >= 26 && d.d <= 40 && d.out.bids && of(d, "bids", "bid_down").length), "여섯 날 빠진 뒤 다시 움직이지 않음");
  const twice = await runWeeks({ days: 42, twice: true, copy: true });
  assert.equal(twice.log.flatMap((d) => d.again).filter((o) => (o.done || []).length).length, 0, "두 번째 호출이 또 바꿈");
});

test("전환 추적이 끊겼다 돌아옴: 팔리는 키워드를 '안 팔렸다'며 줄이거나 끄지 않고, 돌아오면 안 팔리는 시험은 다시 정리", async () => {
  const sells = new Set(["후보2", "후보3", "후보4", "후보7"]);
  for (const [mode, broken] of [["efficiency", [10, 45]], ["profit", [20, 34]]]) {
    const { log, kw } = await runWeeks({ days: 98, mode, sells, broken }), sold = new Set([...kw.values()].filter((k) => k.sell).map((k) => k.name));
    let after = 0;
    for (const day of log) for (const [task, o] of Object.entries(day.out)) {
      assert.ok(!o.error && !o.fault, `${day.d}일째 ${task}: ${o.error}`);
      for (const x of o.done || []) {
        if (day.d >= broken[0] + 10) assert.ok(!(sold.has(x.name.replace(/^손해 키워드: /, "")) && ["off", "trial_off", "bid_down"].includes(x.op)), `${mode} ${day.d}일째 팔리는 ${x.name} 을 ${x.op}`);
        if (x.op === "trial_off" && day.d > broken[1]) after++;
        if (x.op === "add_keyword") assert.ok(day.d < broken[0] + 14 || day.d >= broken[1], `${day.d}일째 셀 수 없는데 새 시험 ${x.name}`);
      }
    }
    assert.ok(after >= 1, `${mode}: 돌아온 뒤에도 안 팔리는 시험을 정리하지 않음`);
    for (const k of kw.values()) if (k.sell) assert.equal(k.on, true, `${mode} ${k.name} 꺼짐`);
  }
});

test("전환이 끊긴 날 찾기: 우연히 이어진 0건 · 추적을 달기 전 · 광고가 멈춘 날은 아님", () => {
  const rows = (l) => l.map(([clk, conv], i) => ({ date: new Date(Date.parse("2027-03-01T00:00:00Z") + i * DAY).toISOString().slice(0, 10), cost: clk * 100, clk, conv, sales: 0 })).reverse();
  const n = (l) => { const d = A.darkDays(rows(l)); return [d.days.size, d.now]; }, rep = (k, x) => Array.from({ length: k }, () => x), ok = rep(20, [50, 1]);
  assert.deepEqual(n([...ok, ...rep(10, [50, 0])]), [8, true]);                       // 최근 이틀은 전환이 늦을 수 있어 안 셈
  assert.deepEqual(n([...ok, ...rep(6, [50, 0])]), [0, false]);                       // 나흘 0건(기대 4건)은 우연일 수 있음
  assert.deepEqual(n([...ok, ...rep(10, [50, 0]), ...ok]), [10, false]);              // 끊겼다 돌아온 구간
  assert.deepEqual(n([...rep(30, [50, 0]), ...ok]), [0, false]);                      // 추적을 달기 전
  assert.deepEqual(n([...ok, ...rep(10, [0, 0]), ...ok]), [0, false]);                // 광고가 멈춘 날
  assert.deepEqual(n(rep(30, [50, 0])), [0, false]);                                  // 전환이 한 번도 없던 계정
});

test("사람이 네이버에서 직접 바꾼 것을 존중: 28일은 덮어쓰지 않고, 지우거나 끈 시험은 다시 넣지 않으며, 새 시험은 이어 감", async () => {
  const by = (kw, n) => [...kw.values()].find((k) => k.name === n), acts = (log, name) => log.flatMap((d) => Object.values(d.out).flatMap((o) => o.done || []).filter((x) => x.name.endsWith(name)).map((x) => ({ d: d.d, op: x.op })));
  const notes = (log, name) => log.flatMap((d) => Object.values(d.out).flatMap((o) => (Array.isArray(o.skipped) ? o.skipped : []).filter((x) => x.name === name && /사람이/.test(x.reason))));
  const up = await runWeeks({ days: 63, human: (d, kw) => { if (d === 16) by(kw, "기존4").bid = 1500; } });
  assert.deepEqual(acts(up.log, "기존4").filter((x) => x.d >= 16 && x.d < 44), [], "사람이 올린 입찰가를 28일 안에 다시 바꿈");
  assert.equal(notes(up.log, "기존4").length, 1, "한 번만 알림");
  const on = await runWeeks({ days: 42, mode: "profit", human: (d, kw) => { if (d === 12) by(kw, "기존4").on = true; } });
  assert.ok(acts(on.log, "기존4").some((x) => x.d < 12 && x.op === "off"));
  assert.deepEqual(acts(on.log, "기존4").filter((x) => x.d >= 12 && x.d < 40), [], "사람이 다시 켠 키워드를 28일 안에 또 끔");
  const gone = [];
  const del = await runWeeks({ days: 84, human: (d, kw) => { if (d === 12) for (const [id, how] of [["nkw-n1", "del"], ["nkw-n2", "off"]]) { const k = kw.get(id); gone.push(k.name); if (how === "del") kw.delete(id); else k.on = false; } } });
  for (const name of gone) assert.ok(!acts(del.log, name).some((x) => x.d >= 12), `사람이 지우거나 끈 ${name} 을 또 건드림`);
  assert.ok(del.log.filter((d) => d.d > 12 && of(d, "expand", "add_keyword").length).length >= 9, "사람이 지운 뒤 새 시험이 멈춤");
});

test("돈 새는 키워드 감시: 그날만 낮추고 다음 날 되돌리며, 되돌릴 수 없게 되면 매일 되풀이하지 않음", async () => {
  const ok = await runWeeks({ days: 14, spike: [8] });
  assert.deepEqual(ok.log[8].runaway.done.map((x) => [x.name, x.after]), [["기존0", 800], ["기존1", 800]]);
  assert.equal(ok.log[9].out.undo.done.filter((x) => x.runaway).length, 2);
  assert.equal(ok.kw.get("nkw-b0").bid, 1000);
  // 다음 날 아침 전에 사람이 하나는 바꾸고 하나는 지움
  const { log, kw } = await runWeeks({ days: 28, spike: [8], human: (d, k) => { if (d === 9) { k.get("nkw-b0").bid = 950; k.delete("nkw-b1"); } } });
  const failed = log.flatMap((d) => (Array.isArray(d.out.undo.skipped) ? d.out.undo.skipped : []).filter((x) => /돈 새는/.test(x.reason)).map(() => d.d));
  assert.deepEqual(failed, [9, 9]);
  assert.equal(kw.get("nkw-b0").bid, 950);
});

test("판단 방식이 며칠마다 오가도: 오류 없이 이어 가고, 광고비는 켜기 전의 1.1배 안 (이익 판단인 날에만 천장이 풀리지 않게)", async () => {
  for (const every of [2, 7]) {
    const { log, total } = await runWeeks({ days: 84, mode: (d) => (Math.floor(d / every) % 2 ? "profit" : "efficiency") });
    const avg = (a) => a.reduce((x, y) => x + y.cost, 0) / a.length, before = avg(total.slice(0, 60));
    for (let w = 0; w < 12; w++) assert.ok(avg(total.slice(60 + w * 7, 67 + w * 7)) <= before * 1.11, `${every}일마다 바뀜, ${w + 1}주째 광고비 ${Math.round(avg(total.slice(60 + w * 7, 67 + w * 7)) / before * 100)}%`);
    assert.ok(log.filter((d) => of(d, "expand", "add_keyword").length).length >= 10, "새 시험이 멈춤");
    for (const d of log) for (const o of Object.values(d.out)) assert.ok(!o.error, JSON.stringify(o));
  }
});

test("예산 옮기기를 여러 주: 광고비 합계가 늘지 않고, 이미 끈 캠페인의 남는 예산을 또 옮기지 않음", async () => {
  const { log, total, budget } = await runWeeks({ days: 56, mode: "profit", camps: true });
  const avg = (a) => a.reduce((x, y) => x + y.cost, 0) / a.length;
  assert.ok(log.some((d) => of(d, "shift", "budget_down").length));
  for (let w = 0; w < 8; w++) assert.ok(avg(total.slice(60 + w * 7, 67 + w * 7)) <= avg(total.slice(0, 60)) * 1.02);
  const offDay = log.find((d) => of(d, "bids", "off").length).d;
  assert.ok(!log.some((d) => d.d > offDay + 7 && of(d, "shift", "budget_up").length), "끈 뒤에도 예산을 옮김");
  assert.ok(budget["cmp-win"] > 9000);
});

test("네이버 검수 반려: 빈자리에 다른 후보를 시험하고, 반려된 말은 다시 넣지 않음", async () => {
  const { log } = await runWeeks({ days: 84, reject: /후보([1359]|1[13579])$/ });
  const added = log.flatMap((d) => of(d, "expand", "add_keyword").map((x) => x.name));
  assert.equal(new Set(added).size, added.length);
  assert.ok(added.length >= 15, `새 시험 ${added.length}개`);
});

test("문의 기준 계정(문의 1건의 가치를 모름): 광고비는 켜기 전보다 늘지 않고, 문의 없는 키워드는 입찰가가 내려가며, 새 시험이 이어짐", async () => {
  for (const camps of [false, true]) {
    const { log, kw, total } = await runWeeks({ days: 84, mode: "leads", camps });
    const avg = (a) => a.reduce((x, y) => x + y.cost, 0) / a.length, before = avg(total.slice(0, 60));
    for (let w = 0; w < 12; w++) assert.ok(avg(total.slice(60 + w * 7, 67 + w * 7)) <= before * 1.02, `${w + 1}주째 광고비 ${Math.round(avg(total.slice(60 + w * 7, 67 + w * 7)) / before * 100)}%`);
    for (const n of ["nkw-b4", "nkw-b5"]) { assert.ok(kw.get(n).bid <= 300, `${n} ${kw.get(n).bid}원`); assert.ok(kw.get(n).on, "문의 기준 계정은 끄지 않음"); }
    for (let i = 0; i < 4; i++) assert.equal(kw.get(`nkw-b${i}`).on, true);
    assert.ok(log.filter((d) => of(d, "expand", "add_keyword").length).length >= 8);
  }
});

test("광고그룹 입찰가를 따르는 키워드: 한 키워드를 낮춰도 같은 그룹의 다른 키워드는 그대로", async () => {
  const { log, kw } = await runWeeks({ days: 56, groupBid: true });
  for (const d of log) for (const o of Object.values(d.out)) assert.ok(!o.error && !o.fault, JSON.stringify(o));
  assert.ok(kw.get("nkw-b4").bid < 300);
  for (let i = 0; i < 4; i++) assert.equal(kw.get(`nkw-b${i}`).bid, 1000);
});

test("문구 자리(반응형 3개)가 차도 새 문구 시험이 끊기지 않음: AI 가 만들고 져서 끈 지 4주 지난 것만 지움", async () => {
  const { log, ads, calls } = await runWeeks({ days: 210, copy: true, slots: 3 });
  const added = log.filter((d) => of(d, "copy", "add_ad").length).map((d) => d.d), gone = log.filter((d) => of(d, "copy", "del_ad").length).map((d) => d.d);
  assert.ok(added.length >= 5, `30주 동안 시험한 새 문구 ${added.length}개 (${added})`);
  assert.ok(gone.length >= 3 && gone.length <= added.length, `지운 문구 ${gone}`);
  assert.ok(ads.length <= 2);
  const offAt = new Map(calls.filter((c) => c.m === "PUT" && c.path.startsWith("/ncc/ads/")).map((c) => [c.path, c.day]));
  for (const c of calls.filter((c) => c.m === "DELETE" && c.path.startsWith("/ncc/ads/"))) assert.ok(c.path !== "/ncc/ads/nad-1" && (Date.parse(c.day) - Date.parse(offAt.get(c.path))) / DAY >= 28, `${c.path}: 끈 날 ${offAt.get(c.path)}, 지운 날 ${c.day}`);
  // 사람이 만든 문구가 자리를 채웠거나, 져서 끈 것을 사람이 다시 켰으면 하나도 지우지 않음
  const own = await runWeeks({ days: 84, copy: true, slots: 3, onAds: (d, l) => { if (!d) l.push({ nccAdId: "nad-h1", nccAdgroupId: "grp-1", userLock: 1, at: 0 }, { nccAdId: "nad-h2", nccAdgroupId: "grp-1", userLock: 1, at: 0 }); } });
  assert.equal(own.calls.filter((c) => c.m === "DELETE" && c.path.startsWith("/ncc/ads/")).length, 0);
  assert.match(whyOf(own.log.at(-1).out.copy), /사람이 만든 것은 직접/);
  const back = await runWeeks({ days: 120, copy: true, slots: 3, onAds: (d, l) => { for (const a of l) if (a.userLock && !a.back) { a.back = true; a.userLock = 0; } } });
  assert.equal(back.calls.filter((c) => c.m === "DELETE" && c.path.startsWith("/ncc/ads/")).length, 0);
});

test("제외 키워드 후보가 하루 한도보다 많아도 며칠에 걸쳐 모두 등록하고, 같은 말을 두 번 등록하지 않음", async () => {
  const { blocked } = await runWeeks({ days: 21, junk: 30 });
  assert.equal(new Set(blocked).size, 30, `등록한 말 ${new Set(blocked).size}개`);
  assert.equal(blocked.length, 30);
});

test("전환 0건이 끝없이 이어질 때 '실제 주문이 있었나요?' 답: 없었음이면 줄이고 · 있었음이면 그대로 · 답이 없으면 기다림, 기한이 지나면 다시 물음", async () => {
  const seen = {}, bad = new Set(["off", "trial_off", "bid_down"]);
  for (const sold of [null, true, false]) {
    let asked = -1, again = -1;
    const { log, total } = await runWeeks({ days: 70, mode: "profit", broken: [10, 999], onDay: async (d, db) => {
      const [q] = await A.soldQuestions(db, [await A.getClient(db, "9001")]);
      if (q && !q.answer && asked < 0) {
        asked = d;
        if (sold !== null) await D.setSetting(db, A.SOLD_KEY + "9001", JSON.stringify({ from: q.from, at: new Date().toISOString(), sold }));
      } else if (q && q.again && again < 0) again = d;
    } });
    for (const day of log) for (const [task, o] of Object.entries(day.out)) assert.ok(!o.error && !o.fault, `${day.d}일째 ${task}: ${o.error}`);
    assert.ok(asked >= 12 && asked <= 20, `물어본 날 ${asked}`);
    const during = log.filter((x) => x.d > asked + 1).flatMap((x) => Object.values(x.out).flatMap((o) => o.done || []));
    seen[sold] = { cut: during.filter((x) => bad.has(x.op)).length, add: during.filter((x) => x.op === "add_keyword").length, again, cost: total.slice(-14).reduce((a, x) => a + x.cost, 0) };
  }
  assert.equal(seen.true.cut, 0);                                   // 팔리는데 못 센 것: 하나도 줄이지 않음
  assert.ok(seen.false.cut >= 3 && seen.false.cost < seen.null.cost * 0.9, JSON.stringify(seen));
  assert.equal(seen.false.add, 0);                                  // 정말 안 팔리는 동안 새 시험에 돈을 쓰지 않음
  assert.ok(seen.false.again > 0 && seen.true.again < 0, JSON.stringify(seen));
});

test("충전금이 늘 하루치 아래인 업체(조금씩 자주 충전): 광고가 나가는 동안은 자동 운영도 쉬지 않음, 바닥나 멈춘 날만 쉼", async () => {
  const count = (l) => l.log.flatMap((d) => Object.values(d.out).flatMap((o) => o.done || [])).length, low = { type: "balance", level: "높음", title: "충전금(비즈머니)이 바닥남, 잔액 300원", daysLeft: 0.02 };
  const plain = await runWeeks({ days: 42 }), poor = await runWeeks({ days: 42, extraAlerts: [low] }), out = await runWeeks({ days: 7, extraAlerts: [{ ...low, stoppedDays: 1 }] });
  assert.ok(count(plain) >= 10); assert.equal(count(poor), count(plain));
  assert.equal(count(out), 0); assert.match(String(out.log[0].out.bids.skipped), /이상 신호.*충전금/);
});

test("우리 문의 추적 코드가 빠졌을 때: 클릭 값으로 판단하는 계정은 입찰가를 계속 맞추고 시험 키워드만 쉼 · 이익으로 판단하는 계정은 모두 쉼", async () => {
  const gone = { level: "높음", title: "문의 추적 신호가 5일째 없음" }, ops = (l) => l.log.flatMap((d) => Object.values(d.out).flatMap((o) => o.done || [])).map((x) => x.op);
  const plain = await runWeeks({ days: 42, mode: "efficiency" }), eff = await runWeeks({ days: 42, mode: "efficiency", extraAlerts: [gone] }), profit = await runWeeks({ days: 14, mode: "profit", extraAlerts: [gone] });
  for (const day of eff.log) for (const [task, o] of Object.entries(day.out)) assert.ok(!o.error && !o.fault, `${day.d}일째 ${task}: ${o.error}`);
  assert.ok(ops(plain).some((o) => o === "add_keyword"));                      // 견줄 것: 평소엔 새 키워드도 시험함
  assert.ok(ops(eff).some((o) => /^bid_/.test(o)), JSON.stringify(ops(eff)));
  assert.equal(ops(eff).filter((o) => o === "add_keyword" || o === "trial_off").length, 0);
  assert.equal(ops(profit).length, 0);
  const both = await runWeeks({ days: 7, mode: "efficiency", extraAlerts: [gone, { level: "높음", title: "어제 광고비가 평소의 3.1배" }] });
  assert.equal(ops(both).length, 0);                                           // 다른 이상 신호가 함께 있으면 그대로 쉼
});

test("'이상 신호'로 쉬는 날: 하루짜리는 멈춤으로 안 세고, 사람이 답하거나 고쳐야 풀리는 신호는 사흘째부터 알림", async () => {
  const env = makeEnv(); await ensureSchema(env.DB);
  const go = async (id, skipped) => { let r; for (const d of ["2027-04-05", "2027-04-06", "2027-04-07", "2027-04-08"]) r = await A.noteTaskState(env.DB, id, "bids", { ok: true, skipped, done: [] }, d); return !!r.stuck; };
  assert.equal(await go("1", "이상 신호가 있어 오늘은 바꾸지 않음 (어제 광고비가 평소의 3.1배)"), false);
  assert.equal(await go("2", "이상 신호가 있어 오늘은 바꾸지 않음 (전환 0건이 이어짐, 운영 콘솔에서 실제 주문이 있었는지 답해 주세요)"), true);
  assert.equal(await go("3", "이상 신호가 있어 오늘은 바꾸지 않음 (문의 추적 신호가 5일째 없음)"), true);
});

test("예산이 모자란 캠페인: 천천히 팔리는 시험 키워드를, 그 판매가 4주 밖으로 밀려났다고 끄지 않음 · 안 팔리는 것은 그대로 정리", async () => {
  for (const mode of ["efficiency", "profit"]) {
    const { log, kw } = await runWeeks({ days: 84, camps: true, mode });
    for (const day of log) for (const x of of(day, "expand", "trial_off")) {
      const k = [...kw.values()].find((v) => v.name === x.name), at = Date.parse("2027-04-05T23:10:00Z") + day.d * DAY;
      assert.equal(k.days.filter((v) => v.t < at && v.t > at - 56 * DAY).reduce((a, v) => a + v.conv, 0), 0, `${mode} ${day.d}일째 팔린 적 있는 ${x.name} 을 끔`);
    }
    assert.equal([...kw.values()].find((k) => k.name === "후보2").on, true, mode);
    assert.ok(log.flatMap((d) => of(d, "expand", "trial_off")).length >= 5, `${mode}: 안 팔리는 시험을 정리하지 않음`);
  }
});

test("여러 상황을 섞은 12주 (네이버 장애 · 충전금 · 추적 끊김 · 빠진 날 · 예산 부족 · 급증 · 명절): 오류 없이, 기록이 실제와 맞고, 광고비는 안 늘고, 팔린 것은 안 끔", async () => {
  const runs = [1036, ...Array.from({ length: 13 }, (_, i) => 2000 + i * 17)];      // 1036: 되돌리는 중 응답이 끊겨 기록이 어긋났던 조합
  for (const n of runs) {
    let x = n * 7919 + 13;
    const rnd = () => (x = (x * 48271) % 2147483647) / 2147483647, ch = (p) => rnd() < p, int = (a, b) => a + Math.floor(rnd() * (b - a)), pick = (l) => l[int(0, l.length)];
    for (let i = 0; i < 5; i++) rnd();
    const o = { days: 84, seed: n * 31 + 7, mode: pick(["efficiency", "profit"]), start: Date.parse(pick(["2027-04-05", "2026-12-20", "2027-01-15", "2027-09-05"]) + "T23:10:00Z") };
    if (ch(0.6)) o.flaky = pick([0.03, 0.1, 0.2]);
    if (ch(0.6)) o.copy = true;
    if (ch(0.35)) { const a = int(3, 60); o.halt = [a, a + int(1, 21)]; }
    if (ch(0.35)) { const a = int(3, 50); o.broken = [a, a + int(5, 40)]; }
    if (ch(0.3)) o.missing = Array.from({ length: int(1, 10) }, () => int(0, 84));
    for (const [k, v] of [["camps", true], ["groupBid", true], ["twice", true], ["junk", int(1, 8)], ["spike", [int(3, 40), int(40, 80)]], ["slots", 3]]) if (ch(0.35)) o[k] = v;
    if (n === 1036) Object.assign(o, { seed: 32123, mode: "profit", flaky: 0.2, copy: true, groupBid: true, spike: [21, 55], start: Date.parse("2027-04-05T23:10:00Z"), halt: undefined, broken: undefined, missing: undefined, camps: undefined, twice: undefined, junk: undefined, slots: undefined });
    // 우리 추적 코드가 빠진 동안 · 판단 기준이 도중에 바뀜 · 답이 비어 옴 · 검수 반려 (2027-01-02, 다른 조합 355개도 한 번 돌려 봄)
    if (n !== 1036) {
      if (ch(0.35)) { const a = int(3, 60), b = a + int(2, 25); o.gone = [a, b]; o.extraAlerts = (d) => (d >= a && d < b ? [{ level: "높음", title: "문의 추적 신호가 5일째 없음" }] : []); }
      if (ch(0.35)) { const a = int(3, 80), m = o.mode; o.sw = a; o.mode = (d) => (d < a) === (m === "profit") ? "profit" : "efficiency"; }
      if (ch(0.3)) o.garble = true;
      if (ch(0.3)) o.reject = /후보[135]$/;
    }
    const r = await runWeeks(o), tag = `조합 ${n} ${JSON.stringify(o)}`;
    if (!o.flaky) for (const d of r.log) for (const [t, v] of Object.entries(d.out)) assert.ok(!v.error && !v.fault, `${tag} ${d.d}일째 ${t}: ${v.error}`);
    assert.deepEqual(await mismatches(r, o.start + 80 * DAY), [], tag);
    assert.equal(new Set([...r.kw.values()].map((k) => k.name)).size, r.kw.size, `${tag}: 같은 키워드를 두 번 등록`);
    const before = r.total.slice(0, 60).reduce((a, v) => a + v.cost, 0) / 60, roof = o.mode === "profit" || o.sw ? 1.45 : 1.1;
    for (let w = 0; w < 12; w++) assert.ok(r.total.slice(60 + w * 7, 67 + w * 7).reduce((a, v) => a + v.cost, 0) / 7 <= before * roof, `${tag} ${w + 1}주째 광고비`);
    for (const d of r.log) for (const v of Object.values(d.out).flatMap((y) => y.done || [])) if (["trial_off", "off"].includes(v.op)) {
      const k = [...r.kw.values()].find((y) => v.name.endsWith(y.name)), at = o.start + d.d * DAY;
      assert.ok(!k || !k.days.some((y) => y.t < at && y.t > at - 54 * DAY && y.conv), `${tag} ${d.d}일째 팔린 ${v.name} 을 끔`);
    }
  }
});

test("사람이 네이버에서 직접 고친 것은 AI 가 새로 넣은 키워드 · 한 번도 안 건드린 키워드도 4주 동안 그대로 둠", async () => {
  const at = 30, hit = [];
  const { log } = await runWeeks({ days: 70, copy: true, human: (d, kw) => {
    if (d !== at) return;
    const on = [...kw.values()].filter((x) => x.on), is = (k) => /^후보/.test(k.name);
    for (const k of [...on.filter(is).slice(0, 3), ...on.filter((x) => !is(x)).slice(0, 3)]) { k.bid = Math.round(k.bid * 1.4 / 10) * 10; hit.push(k.name); }
  } });
  assert.ok(hit.some((n) => /^후보/.test(n)) && hit.some((n) => !/^후보/.test(n)), hit.join());
  for (const d of log) if (d.d > at && d.d - at < 27) for (const x of Object.values(d.out).flatMap((v) => v.done || []))
    assert.ok(!hit.includes(x.name), `사람이 ${at}일째 올린 ${x.name} 을 ${d.d}일째 ${x.op}`);
  assert.ok(log.some((d) => d.d > at && Object.values(d.out).some((v) => (v.done || []).length)), "나머지 일은 계속함");
});

test("한 번 시험하고 끈 키워드를 사람이 지워도 다시 시험하지 않음", async () => {
  const gone = [];
  const { log } = await runWeeks({ days: 84, human: (d, kw) => {
    if (d < 40) return;
    for (const k of [...kw.values()]) if (/^후보/.test(k.name) && !k.on) { gone.push([d, k.name]); kw.delete(k.id); }
  } });
  assert.ok(gone.length, "끈 시험이 있어야 함");
  for (const [at, name] of gone) assert.ok(!log.some((d) => d.d >= at && Object.values(d.out).flatMap((v) => v.done || []).some((x) => x.op === "add_keyword" && x.name === name)), `${name} 을 다시 등록`);
});

test("전환 추적이 오래 끊겨 쉬는 동안에도 응답이 끊긴 등록을 확인해 번호를 적음", async () => {
  let id = 0, was = "";
  const { env } = await runWeeks({ days: 50, mode: "profit", broken: [10, 999], onDay: async (d, db) => {
    if (d !== 40) return;      // 추적이 끊긴 지 한 달, 판단을 모두 쉬는 중
    const a = await D.first(db, "SELECT id, apply_json FROM ads_actions WHERE op='add_keyword' AND applied=1 AND undone_at='' ORDER BY id DESC");
    const ap = JSON.parse(a.apply_json);
    id = a.id; was = ap.objId;
    await D.run(db, "UPDATE ads_actions SET apply_json=? WHERE id=?", JSON.stringify({ ...ap, objId: "", status: "uncertain" }), id);
  } });
  const ap = JSON.parse((await D.first(env.DB, "SELECT apply_json FROM ads_actions WHERE id=?", id)).apply_json);
  assert.ok(was);
  assert.equal(ap.objId, was);
  assert.equal(ap.status, "settled");
});

test("사람이 캠페인 예산을 바꾸면 그 캠페인은 4주 동안 예산을 옮기지 않음 (자동으로 바꾼 적이 없어도)", async () => {
  const at = 5, o = { days: 32, mode: "profit", camps: true };
  const moved = (l) => l.filter((d) => d.d >= at && d.d - at < 27).flatMap((d) => Object.values(d.out).flatMap((v) => v.done || [])).filter((x) => /^cmp-/.test(x.name));
  const { log } = await runWeeks({ ...o, human: (d, kw, w) => { if (d === at) { w.budget["cmp-win"] = 14000; w.budget["cmp-loss"] = 15000; } } });
  assert.deepEqual(moved(log), []);
  assert.ok(moved((await runWeeks(o)).log).length, "사람이 안 건드리면 옮김 (시험이 헛돌지 않는지)");
});

test("사람이 바꾼 것 알아보기: 광고그룹 값 · 예산 · 다시 켠 키워드는 잡고, 우리가 바꾼 것은 잡지 않음", async () => {
  const env = makeEnv(); await ensureSchema(env.DB);
  const at = Date.now() - DAY, item = (id, bid, x = {}) => ({ id, bid, adgroupId: "grp-1", useGroupBid: false, ...x });
  const act = (id, ap, undone = "") => D.run(env.DB, "INSERT INTO ads_actions (customer_id, item_id, item_name, op, by_who, applied, done_at, undone_at, apply_json) VALUES ('9001',?,'k','x','auto',1,?,?,?)", id, new Date(at + 60000).toISOString(), undone, JSON.stringify({ field: "bidAmt", ...ap }));
  await act("nkw-ours", { beforeValue: 1000, afterValue: 1200 });
  await act("nkw-both", { beforeValue: 1000, afterValue: 1200 });                                              // 우리가 1,200원으로 바꾼 뒤 사람이 900원으로
  await act("nkw-run", { beforeValue: 1000, afterValue: 800, tag: "runaway" }, new Date(at + 120000).toISOString());   // 하루 낮췄다 되돌린 뒤 사람이 그룹 값을 바꿈
  await act("grp-2", { beforeValue: 500, afterValue: 600 });                                                   // 그룹 값을 우리가 바꿈
  await act("cmp-ours", { field: "budget", beforeValue: 10000, afterValue: 12000 });
  const g = { useGroupBid: true }, g2 = { useGroupBid: true, adgroupId: "grp-2" };
  const prev = { generatedAt: new Date(at).toISOString(), campBudgets: { "cmp-ours": 10000, "cmp-hand": 10000, "cmp-same": 5000 },
    items: [item("nkw-ours", 1000), item("nkw-both", 1000), item("nkw-run", 1000, g), item("nkw-grp", 1000, g), item("nkw-g2", 500, g2), item("nkw-on", 700, { kwOff: true }), item("nkw-off", 700), item("nkw-same", 700)] };
  const next = { generatedAt: new Date().toISOString(), campBudgets: { "cmp-ours": 12000, "cmp-hand": 7000, "cmp-same": 5000, "cmp-new": 1000 },
    items: [item("nkw-ours", 1200), item("nkw-both", 900), item("nkw-run", 600, g), item("nkw-grp", 600, g), item("nkw-g2", 600, g2), item("nkw-on", 700), item("nkw-off", 700, { kwOff: true }), item("nkw-same", 700), item("nkw-new", 700)] };
  assert.deepEqual((await A.spotHands(env.DB, "9001", JSON.stringify(prev), next)).sort(), ["cmp-hand", "nkw-both", "nkw-grp", "nkw-on", "nkw-run"]);
});

test("꺼져 있는 키워드는 입찰가를 바꾸지 않음", async () => {
  const off = new Map();
  const { log } = await runWeeks({ days: 60, human: (d, kw) => { if (d === 3) kw.get("nkw-b5").on = false; for (const k of kw.values()) { if (k.on) off.delete(k.name); else if (!off.has(k.name)) off.set(k.name, d); } } });
  assert.ok(off.size);
  for (const d of log) for (const x of Object.values(d.out).flatMap((v) => v.done || [])) if (/^bid_/.test(x.op) && off.has(x.name)) assert.ok(d.d < off.get(x.name), `${off.get(x.name)}일째 꺼진 ${x.name} 을 ${d.d}일째 ${x.op}`);
});

test("광고그룹 입찰가를 따르던 키워드: 응답이 끊긴 채 안 바뀐 입찰가 조정은 기록에서 지움", async () => {
  const env = makeEnv(); await ensureSchema(env.DB);
  await A.syncClients(env.DB, [{ id: "9001", name: "지어낸 가게" }]);
  const ins = (id, item) => D.run(env.DB, "INSERT INTO ads_actions (id, customer_id, item_id, item_name, op, by_who, applied, done_at, undone_at, apply_json) VALUES (?,'9001',?,'k','bid_up','auto',1,?,'',?)", id, item, new Date(Date.now() - DAY).toISOString(),
    JSON.stringify({ level: "keyword", field: "bidAmt", objId: item, groupBid: true, beforeValue: 1000, afterValue: 1200, status: "uncertain" }));
  await ins(1, "nkw-a"); await ins(2, "nkw-b");
  const fetchImpl = async (u) => { const id = String(u).split("/").pop(), yes = id === "nkw-b"; return { ok: true, status: 200, json: async () => ({ nccKeywordId: id, bidAmt: yes ? 1200 : 70, useGroupBidAmt: !yes }) }; };
  const r = await A.settleUncertain({ ...env, NAVER_ADS_API_KEY: "k", NAVER_ADS_SECRET: "s" }, env.DB, { customer_id: "9001" }, { fetchImpl });
  assert.deepEqual(r, { yes: 1, no: 1 });
  assert.deepEqual((await D.all(env.DB, "SELECT id FROM ads_actions")).map((x) => x.id), [2]);
});

test("하루 예산이 바뀐 날 기억: 바뀐 날 · 전 값 → 4주 뒤 지움 · 같은 날 다시 만들면 처음 값부터 · 원래대로 돌아오면 지움", () => {
  const rep = (day, b, extra = {}) => ({ generatedAt: `2026-12-${day}T00:10:00.000Z`, campBudgets: { "cmp-a": b, "cmp-b": 5000 }, ...extra });
  const next = (prev, r) => { A.carryBudget(prev && JSON.stringify(prev), r); return r; };
  assert.equal(next(null, rep("01", 25000)).budgetLog, undefined);                       // 첫 리포트는 견줄 것이 없음
  const r1 = next(rep("01", 25000), rep("02", 20000));
  assert.deepEqual(r1.budgetLog, { "cmp-a": { from: 25000, to: 20000, at: "2026-12-02" } });
  assert.deepEqual(next(r1, rep("03", 20000)).budgetLog, r1.budgetLog);                  // 다음 날에도 이어짐
  assert.deepEqual(next(r1, rep("02", 18000)).budgetLog["cmp-a"], { from: 25000, to: 18000, at: "2026-12-02" });
  assert.equal(next(r1, rep("02", 25000)).budgetLog, undefined);                         // 같은 날 원래대로
  assert.equal(next(r1, rep("31", 20000)).budgetLog, undefined);                         // 4주 지남
  assert.equal(A.carryBudget("깨진 글", rep("02", 20000)), false);
});

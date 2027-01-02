// 자동 운영이 줄인 돈을 나중에 잘되는 광고로 옮기기, 늘린 결과를 잰 뒤에만 또 늘리기, 멈춘 계정 준비표
// 실행: node --experimental-sqlite --test cloudflare/test/metapool.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import * as M from "../src/metaAds.js";

const ID = "1240001", keys = { META_ACCESS_TOKEN: "EAAB" + "x".repeat(60), IGNORE_HOLIDAY_TODAY: "1" }, DAY = 86400000;
const bud = (id, b, c) => ({ kind: "budget", level: "adset", id, name: "세트" + id, before: { daily_budget: b }, after: { daily_budget: c }, skip: null });
const off = (id) => ({ kind: "pause", level: "adset", id, name: "세트" + id, before: { status: "ACTIVE" }, after: { status: "PAUSED" }, skip: null });
let n = 0;
// 리포트마다 1초씩 떨어뜨림: 1/1000초만 빼면 시험이 도는 사이 흐른 시간과 겹쳐 같은 리포트가 되고, 가끔 '이미 반영한 줄'로 실패했음
const rep = (plan, more = {}) => ({ channel: "meta", mode: "profit", generatedAt: new Date(Date.now() - ++n * 1000).toISOString(), totals: { cost: 1 }, plan, ...more });

async function setup() {
  const db = makeEnv().DB, meta = { 70001: { status: "ACTIVE", b: 30000 }, 70002: { status: "ACTIVE", b: 50000 }, 70003: { status: "ACTIVE", b: 40000 } }, writes = [];
  const g = (f) => (k) => f[k] ?? null;
  await M.saveAccount(db, M.normalizeAccount(g({ account_id: ID, name: "가상 가게", margin: "40", managed: "1", vat: "1", auto_level: "2" })).value);
  await D.run(db, "UPDATE meta_accounts SET auto_on_at='2026-01-01T00:00:00.000Z'");
  const fetchImpl = async (u, init = {}) => {
    const url = new URL(String(u)), id = url.pathname.split("/").pop(), o = meta[id];
    if (init.method === "GET") return Response.json(id === "adsets" ? { data: Object.keys(meta).filter((k) => meta[k].status === "ACTIVE").map((k) => ({ id: k })) } : o ? { id, status: o.status, effective_status: o.status, daily_budget: String(o.b) } : { data: [] });
    const b = Object.fromEntries(new URLSearchParams(init.body)); writes.push([id, b]);
    if (b.status) o.status = b.status; if (b.daily_budget) o.b = Number(b.daily_budget);
    return Response.json({ success: true });
  };
  const go = async (plan, more) => { writes.length = 0; return M.autoApply(keys, db, await M.getAccount(db, ID), rep(plan, more), { fetchImpl }); };
  // 며칠 지난 것으로: 기록과 남은 돈의 날짜를 함께 당김
  const pass = async (days) => {
    for (const r of await D.all(db, "SELECT id, done_at FROM meta_actions")) await D.run(db, "UPDATE meta_actions SET done_at=? WHERE id=?", new Date(Date.parse(r.done_at) - days * DAY).toISOString(), r.id);
    const p = JSON.parse((await D.getSetting(db, M.poolKey(ID))) || "[]"); await D.setSetting(db, M.poolKey(ID), JSON.stringify(p.map((x) => ({ ...x, at: new Date(Date.parse(x.at) - days * DAY).toISOString() }))));
  };
  return { db, meta, writes, go, pass };
}

test("며칠 전에 줄인 돈으로 잘되는 광고를 늘리고, 그만큼을 넘지는 않음", async () => {
  const t = await setup();
  await t.go([off("70001")]); await t.pass(5);
  await t.go([bud("70002", 50000, 60000)]); assert.deepEqual(t.writes, [["70002", { daily_budget: "60000" }]]);
  const r = await t.go([bud("70003", 40000, 61000)]); assert.deepEqual(t.writes, []); assert.match(r.held[0].why, /자동으로 줄인 금액보다/);
  await t.go([bud("70003", 40000, 60000)]); assert.equal(t.writes.length, 1, "남은 20,000원까지는 됨");
  assert.ok(Object.values(t.meta).reduce((a, x) => a + (x.status === "ACTIVE" ? x.b : 0), 0) <= 120000, "총액은 처음보다 늘지 않음");
});

test("사람이 다시 켠 것 · 30일 지난 것의 돈은 쓰지 않음", async () => {
  let t = await setup();
  await t.go([off("70001")]); await t.pass(5); t.meta[70001].status = "ACTIVE";
  await t.go([bud("70002", 50000, 60000)]); assert.deepEqual(t.writes, []);
  t = await setup(); await t.go([off("70001")]); await t.pass(31);
  await t.go([bud("70002", 50000, 60000)]); assert.deepEqual(t.writes, []);
});

test("늘린 결과가 좋아졌다고 나온 뒤에만 또 늘림", async () => {
  const t = await setup();
  await t.go([off("70001")]); await t.pass(5); await t.go([bud("70002", 50000, 60000)]); await t.pass(8);
  const id = (await D.first(t.db, "SELECT id FROM meta_actions WHERE obj_id='70002'")).id, next = [bud("70002", 60000, 66000)], eff = (verdict) => ({ effects: [{ actionId: id, kind: "budget", days: 7, verdict }] });
  assert.match((await t.go(next)).held[0].why, /아직 재는 중/); assert.match((await t.go(next, eff("비슷"))).held[0].why, /더 늘리지 않음/); assert.equal(t.writes.length, 0);
  await t.go(next, eff("좋아짐")); assert.deepEqual(t.writes, [["70002", { daily_budget: "66000" }]]);
});

test("멈춘 계정의 준비표는 '돌고 있다'고 하지 않음 · 신청 추적 고장이면 쉼", () => {
  const a = { margin_confirmed: 1, auto_level: 0 };
  const s = M.autoReady(a, { report: rep([], { alerts: [{ type: "stopped", level: "높음" }] }) })[0]; assert.equal(s.ok, false); assert.match(s.title, /멈춰/);
  assert.equal(M.autoReady(a, { report: rep([]) })[0].ok, true);
  assert.match(M.autoStop(a, rep([], { tracking: { suspect: true, lead: true } })), /상담 신청이 갑자기/);
});

test("캠페인 예산: 마지막으로 켜진 광고세트를 끄면 캠페인 예산만큼이 아낀 돈, 다시 켜지면 쓰지 않음", async () => {
  const make = async (others) => {
    const db = makeEnv().DB, writes = [], camp = { on: ["80001", ...others] }, st = { 80001: "ACTIVE" }, other = { b: 50000 };
    const g = (f) => (k) => f[k] ?? null;
    await M.saveAccount(db, M.normalizeAccount(g({ account_id: ID, name: "가상 가게", margin: "40", managed: "1", vat: "1", auto_level: "2" })).value);
    await D.run(db, "UPDATE meta_accounts SET auto_on_at='2026-01-01T00:00:00.000Z'");
    const fetchImpl = async (u, init = {}) => {
      const url = new URL(String(u)), p = url.pathname.split("/").slice(2).join("/");
      if (init.method === "GET") return Response.json(p === "90001/adsets" ? { data: camp.on.map((id) => ({ id })) } : p.endsWith("/adsets") ? { data: [{ id: "80001" }, { id: "70002" }] }
        : p === "90001" ? { id: p, status: "ACTIVE", effective_status: "ACTIVE", daily_budget: "60000" }
        : p === "80001" ? { id: p, status: st[80001], effective_status: st[80001], campaign_id: "90001" }
        : p === "70002" ? { id: p, status: "ACTIVE", effective_status: "ACTIVE", daily_budget: String(other.b) } : { data: [] });
      const b = Object.fromEntries(new URLSearchParams(init.body)); writes.push([p, b]);
      if (b.status) { st[p] = b.status; camp.on = camp.on.filter((x) => x !== p); } if (b.daily_budget) other.b = Number(b.daily_budget);
      return Response.json({ success: true });
    };
    const go = async (plan) => { writes.length = 0; return M.autoApply(keys, db, await M.getAccount(db, ID), rep(plan), { fetchImpl }); };
    await go([off("80001")]); assert.deepEqual(writes, [["80001", { status: "PAUSED" }]]);
    return { go, writes, camp };
  };
  let t = await make([]);
  const r = await t.go([bud("70002", 50000, 111000)]); assert.deepEqual(t.writes, []); assert.match(r.held[0].why, /자동으로 줄인 금액보다/);
  await t.go([bud("70002", 50000, 60000)]); assert.equal(t.writes.length, 1);
  t = await make([]); t.camp.on = ["80009"];                 // 사람이 그 캠페인의 다른 세트를 켬
  await t.go([bud("70002", 50000, 60000)]); assert.deepEqual(t.writes, []);
  t = await make(["80002"]);                                 // 다른 세트가 켜져 있었음: 메타가 그쪽으로 돌려 씀
  await t.go([bud("70002", 50000, 60000)]); assert.deepEqual(t.writes, []);
});

// 메타 광고 낮 시간 감시 (metaPulse.js): 멈춤 · 급증 · 계정 막힘을 그날 바로, 같은 일은 한 번만
// 실행: node --experimental-sqlite --test cloudflare/test/metapulse.test.js
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import * as M from "../src/metaAds.js";
import { pulseMeta, pulseState, judge, localNow } from "../src/metaPulse.js";
import { pace, saveBudget, getBudget, getPace } from "../src/metaPace.js";

const HOUR = "hourly_stats_aggregated_by_advertiser_time_zone", DATE = "2026-12-16";
const at = (h, m = 10, d = DATE) => Date.parse(`${d}T00:00:00Z`) + (h - 9) * 3600000 + m * 60000;
const rowsOf = (date, f) => Array.from({ length: 24 }, (_, h) => ({ date_start: date, spend: String(f(h)), [HOUR]: `${String(h).padStart(2, "0")}:00:00 - ${String(h).padStart(2, "0")}:59:59` })).filter((r) => Number(r.spend));
const past = (f = () => 1000, n = 7) => Array.from({ length: n }, (_, i) => rowsOf(new Date(Date.parse(DATE) - (i + 1) * 86400000).toISOString().slice(0, 10), f)).flat();
const kinds = (today, hour, before = past()) => judge([...before, ...rowsOf(DATE, today)], { date: DATE, hour }).map((x) => x.type);
let env, db, sent;
const send = async (m) => { sent.push(m); return { sent: true }; };
const api = (info, rows, calls = []) => ({ fetchImpl: async (u, i) => { calls.push([i.method, String(u)]);
  if (info.error) return Response.json({ error: info.error }, { status: 400 });
  return Response.json(/insights/.test(String(u)) ? { data: rows } : { account_status: 1, currency: "KRW", timezone_name: "Asia/Seoul", ...info }); } });
beforeEach(async () => {
  env = { ...makeEnv(), META_ACCESS_TOKEN: "EAAB" + "x".repeat(60) }; db = env.DB; sent = [];
  await D.createUser(db, { email: "ops@p.kr", passwordHash: "x", salt: "x", name: "운영자", role: "SUPERADMIN", associationId: null });
  await M.saveAccount(db, M.normalizeAccount((k) => ({ account_id: "7771111", name: "가게<b>", margin: "50", managed: "1" })[k]).value);
});

test("평소와 같으면 조용하고, 멈춤과 급증만 말함", () => {
  assert.deepEqual(kinds((h) => (h < 14 ? 1000 : 0), 14), []);
  assert.deepEqual(kinds((h) => (h < 10 ? 1000 : 0), 14), ["stopped"]);
  assert.deepEqual(kinds((h) => (h < 12 ? 1000 : 0), 14), [], "집계가 늦은 것일 수 있어 두 시간은 기다림");
  assert.deepEqual(kinds((h) => (h < 10 ? 2300 : 0), 14), [], "하루치를 이미 다 쓴 것은 멈춤이 아님");
  assert.deepEqual(kinds(() => 0, 14, past((h) => (h < 9 ? 1000 : 0))), [], "원래 그 시간에 안 쓰는 계정");
  assert.deepEqual(kinds((h) => (h < 14 ? 2500 : 0), 14), ["surge"]);
  assert.deepEqual(kinds((h) => (h < 14 ? 1700 : 0), 14), [], "메타가 하루 예산을 조금 넘겨 쓰는 것은 정상");
  assert.deepEqual(kinds((h) => (h < 14 ? 9000 : 0), 14, past(() => 1000, 4)), [], "기록이 닷새가 안 되면 말하지 않음");
  assert.deepEqual(kinds((h) => (h < 14 ? 2500 : 0), 14, [...past(() => 1000, 6), ...rowsOf("2026-12-09", () => 2400)]), [], "지난주에 비슷하게 쓴 날이 있음");
  assert.deepEqual(localNow("America/Los_Angeles", at(14)), { date: "2026-12-15", hour: 21 }); assert.equal(localNow("없는곳", at(14)).hour, 14);
});

test("새 일은 한 번만 메일로, 밤에는 쉬고, 읽기만 함", async () => {
  const stop = [...past(), ...rowsOf(DATE, (h) => (h < 9 ? 1000 : 0))], calls = [];
  assert.equal((await pulseMeta(env, at(3), send, api({}, stop))).skipped, "night");
  const r = await pulseMeta(env, at(14), send, api({}, stop, calls));
  assert.deepEqual([r.items, r.fresh, r.mailed], [1, 1, 1]); assert.match(sent[0].subject, /광고 멈춤/); assert.match(sent[0].html, /가게&lt;b&gt;/); assert.doesNotMatch(sent[0].html, /undefined|—|가게<b>/);
  assert.ok(calls.length === 2 && calls.every(([m, u]) => m === "GET" && !/EAAB/.test(u)));
  assert.equal((await pulseMeta(env, at(15), send, api({}, stop))).skipped, "done");
  assert.equal((await pulseMeta(env, at(16), send, api({}, stop))).mailed, 0, "이어지는 일로 다시 보내지 않음");
  assert.equal((await pulseState(db, at(17))).items.length, 1);
  const ok = [...past(), ...rowsOf(DATE, (h) => (h < 18 ? 1000 : 0))];
  await pulseMeta(env, at(18), send, api({}, ok)); assert.equal((await pulseState(db, at(18))).items.length, 0, "풀리면 화면에서 사라짐");
  await pulseMeta(env, at(20), send, api({ account_status: 3 }, ok)); assert.equal(sent.length, 2); assert.match(sent[1].subject, /계정 상태/);
  assert.equal(await pulseState(db, at(20) + 15 * 3600000), null, "오래된 결과는 화면에 두지 않음");
});

test("메일이 실패하면 다음에 다시, 못 읽은 계정은 지난 결과 그대로, 토큰이 끊기면 한 줄만", async () => {
  const stop = [...past(), ...rowsOf(DATE, (h) => (h < 7 ? 1000 : 0))];
  await pulseMeta(env, at(12), async () => ({ sent: false }), api({}, stop));
  assert.equal((await pulseMeta(env, at(14), send, api({ error: { code: 2, message: "잠깐 오류" } }, []))).mailed, 1, "못 보낸 것을 다시");
  assert.equal((await pulseState(db, at(14))).items.length, 1);
  await pulseMeta(env, at(16), send, api({ error: { code: 190, message: "expired" } }, []));
  assert.deepEqual((await pulseState(db, at(16))).items.map((x) => x.type), ["token"]); assert.match(sent.at(-1).subject, /연결 끊김/);
});

test("아침 메일에 이미 실린 계정 상태는 다시 보내지 않고, 지출 한도는 알림", async () => {
  await M.saveReport(db, "7771111", { generatedAt: new Date(at(8)).toISOString(), diagnosis: { todo: [{ type: "health", title: "광고 계정 상태: 결제 문제", how: "" }] } });
  const r = await pulseMeta(env, at(10), send, api({ account_status: 3 }, [])); assert.deepEqual([r.items, r.fresh], [1, 0]);
  await M.saveReport(db, "7771111", { generatedAt: new Date(at(8)).toISOString() });
  await pulseMeta(env, at(12), send, api({ spend_cap: "100000", amount_spent: "100000" }, [])); assert.match(sent[0].subject, /지출 한도/);
  await M.saveIdle(db, "7771111", at(13)); assert.equal((await pulseMeta(env, at(14), send, api({ account_status: 3 }, []))).items, 0, "쉬는 계정은 보지 않음");
});

test("한 달 예산: 넘길 속도 · 다 씀 · 남을 속도를 가르고, 하루 튄 것으로는 말하지 않음", () => {
  const p = (o) => pace({ budget: 3100000, spent: 1500000, past: Array(7).fill(100000), today: 50000, date: "2026-12-16", hour: 12, ...o });
  assert.equal(p({}).state, "ok"); assert.ok(Math.abs(p({}).forecast - 3050000) < 1);
  const f = p({ past: Array(7).fill(200000) }); assert.equal(f.state, "fast"); assert.equal(f.outDay, 24); assert.ok(Math.abs(f.perDay - 1600000 / 15.5) < 1);
  assert.equal(p({ past: [400000, 100000, 100000, 50000, 50000, 50000, 50000] }).state, "ok", "어제 하루 튐");
  assert.equal(p({ spent: 3100000 }).state, "over"); assert.equal(p({ past: Array(7).fill(30000) }).state, "slow");
  assert.equal(p({ past: Array(7).fill(200000), today: 0 }).state, "slow", "오늘 멈춘 광고는 넘긴다고 하지 않음");
  assert.equal(p({ date: "2026-02-28", hour: 23, spent: 3000000 }).days, 28);
  assert.equal(p({ date: "2026-12-05", spent: 10000, past: [1000] }).state, "ok", "월초에는 '남는다'고 하지 않음");
});

test("한 달 예산: 넣은 계정만 한 번 더 묻고, 한 달에 한 번만 메일", async () => {
  const day = (d) => [...Array.from({ length: 7 }, (_, i) => rowsOf(new Date(Date.parse(d) - (i + 1) * 86400000).toISOString().slice(0, 10), () => 10000)).flat(), ...rowsOf(d, (h) => (h < 18 ? 10000 : 0))];
  const run = (d, h, spent, calls = []) => pulseMeta(env, at(h, 10, d), send, { fetchImpl: async (u, i) => { u = String(u); calls.push(i.method); if (/insights/.test(u) && !/breakdowns/.test(u)) assert.match(decodeURIComponent(u), new RegExp(`"since":"${d.slice(0, 7)}-01"`));
    return Response.json(!/insights/.test(u) ? { account_status: 1, currency: "KRW", timezone_name: "Asia/Seoul" } : { data: /breakdowns/.test(u) ? day(d) : [{ spend: String(spent) }] }); } });
  const c0 = []; await run(DATE, 14, 1, c0); assert.equal(c0.length, 2, "예산을 안 넣으면 묻지 않음");
  assert.equal(await saveBudget(db, "7771111", "4,000,000원"), 4000000);
  const c1 = []; assert.equal((await run(DATE, 16, 3000000, c1)).mailed, 1); assert.deepEqual(c1, ["GET", "GET", "GET"]); assert.match(sent[0].subject, /예산을 넘길 속도/); assert.match(sent[0].html, /4,000,000원/);
  assert.equal((await getPace(db, "7771111", at(17))).state, "fast"); assert.equal(await getPace(db, "7771111", at(17, 0, "2027-01-02")), null, "달이 바뀌면 지난달 것을 보이지 않음");
  await run(DATE, 18, 500000); assert.equal((await getPace(db, "7771111", at(18))).state, "ok");
  assert.equal((await run("2026-12-18", 14, 3000000)).mailed, 0, "풀렸다 다시 생겨도 이번 달에는 한 번");
  assert.equal((await run("2026-12-20", 14, 4000000)).mailed, 1, "다 쓴 것은 따로 알림"); assert.match(sent[1].subject, /예산 소진/);
  const { paceBlock } = await import("../src/metaPages.js"), h = paceBlock(4000000, await getPace(db, "7771111", at(14, 30, "2026-12-20")));
  assert.match(h, /다 씀/); assert.doesNotMatch(h, /undefined|NaN|—/); assert.doesNotMatch(paceBlock(4000000, null), /undefined|NaN/);
  await saveBudget(db, "7771111", "5000000"); assert.equal(await getPace(db, "7771111", at(14, 30, "2026-12-20")), null, "예산을 바꾸면 다시 셈할 때까지 비움");
  await M.deleteAccount(db, "7771111"); assert.equal(await getBudget(db, "7771111"), 0);
});

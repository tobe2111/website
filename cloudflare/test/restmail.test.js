// 쉬는 기간을 정한 고객에 묶인 구글 · 메타: 멈춤 알림을 거두고, 끌 때 · 켤 때를 운영사에게 메일로 (지어낸 이름과 숫자)
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import { ensureSchema } from "../src/schema.js";
import * as G from "../src/googleAds.js";
import * as M from "../src/metaAds.js";
import { restMap, setRestPlan, quietReport } from "../src/adsRest.js";
import { mailMediaPlans, planPhase } from "../src/restMail.js";
import { channelRows } from "../src/channelsPage.js";

const at = (s) => Date.parse(`${s}:00+09:00`), plan = { from: "2027-02-06", to: "2027-02-10T08:30" }, sent = [], send = async (m) => { sent.push(m); return { sent: true }; };
let env, db;
const reports = async (end, cost) => {
  const rep = (c) => ({ generatedAt: new Date(at(`${end}T23:00`)).toISOString(), period: { days: 28 }, totals: { cost: 9000, sales: 0, clk: 9 }, proposals: [], daily: Array.from({ length: 14 }, (_, i) => { const date = new Date(Date.parse(end) - (13 - i) * 864e5).toISOString().slice(0, 10); return { date, cost: cost(date) ? c : 0 }; }),
    alerts: cost(end) ? [] : [{ type: "stopped", level: "높음", days: 2, title: "광고가 2일째 나가지 않고 있습니다", detail: "확인" }] });
  await G.saveReport(db, "1234567890", rep(5000)); await M.saveReport(db, "777777", rep(3000));
};
before(async () => {
  env = makeEnv(); db = env.DB; await ensureSchema(db);
  await D.run(db, "INSERT INTO ads_clients (customer_id,name,added_at,token,google_customer_id,meta_account_id) VALUES ('55','가상 <분식>','2026-01-01','tok','123-456-7890','777777')");
  await D.run(db, "INSERT INTO users (email,password_hash,salt,name,role) VALUES ('ops@example.test','x','x','운영','SUPERADMIN')");
  await G.saveAccount(db, "1234567890", G.normalizeAccount((k) => ({ name: "가상 구글" })[k]));
  await M.saveAccount(db, M.normalizeAccount((k) => ({ account_id: "777777", name: "가상 메타", managed: "1" })[k]).value);
  await setRestPlan(db, "n55", plan, at("2027-01-20T10:00"));
});

test("쉬는 기간에는 묶인 구글 · 메타도 쉬는 중, 기간이 아니면 그대로", async () => {
  await reports("2027-02-07", (d) => d < "2027-02-06");
  const now = at("2027-02-08T09:00"), map = await restMap(db, now), rep = await G.getReport(db, "1234567890");
  assert.deepEqual(Object.keys(map).sort(), ["g1234567890", "m777777", "n55"]);
  assert.equal(quietReport(map, "g1234567890", rep).alerts.length, 0);
  assert.deepEqual(await restMap(db, at("2027-02-05T09:00")), {}); assert.deepEqual(await restMap(db, at("2027-02-11T09:00")), {});
  const r = (await channelRows(db, now))[0];
  assert.deepEqual([r.stopped, r.google.resting, r.meta.resting], [false, "n55", "n55"]); assert.match(r.google.restWords, /2월 6일부터 쉬고/);
});

test("끄기 전날 저녁 · 쉬는데 나갈 때 · 켤 날에 한 번씩만 메일", async () => {
  const go = (s) => mailMediaPlans(env, at(s), send);
  await reports("2027-02-04", () => true);
  assert.equal((await go("2027-02-05T10:00")).skipped, "none"); assert.equal(sent.length, 0);
  assert.equal((await go("2027-02-05T17:05")).mailed, 1); assert.match(sent[0].subject, /광고 2곳/);
  assert.match(sent[0].html, /가상 &lt;분식&gt;, 구글 광고.*오늘 밤 12시 전에/s); assert.match(sent[0].html, /메타 광고 화면|메타 광고/); assert.doesNotMatch(sent[0].html, /네이버|undefined|\u2014/);
  assert.equal((await go("2027-02-05T17:10")).skipped, "done"); assert.equal((await go("2027-02-05T18:05")).items, 0);
  await reports("2027-02-06", (d) => d <= "2027-02-05"); assert.equal((await go("2027-02-07T10:05")).items, 0, "잘 껐으면 조용히");
  await reports("2027-02-07", () => true); await go("2027-02-08T10:05"); assert.match(sent[1].html, /쉬기로 한 날인데/);
  await reports("2027-02-09", (d) => d <= "2027-02-05");
  assert.equal((await go("2027-02-10T06:00")).skipped, "none"); await go("2027-02-10T06:35"); assert.match(sent[2].html, /오늘 08:30에 광고를 다시 켜 주세요/); assert.equal(sent.length, 3);
  await reports("2027-02-10", () => true); assert.equal((await go("2027-02-11T10:05")).items, 0);
  await reports("2027-02-10", (d) => d <= "2027-02-05"); await go("2027-02-11T11:05"); assert.match(sent[3].html, /때가 지났습니다/);
  assert.equal((await go("2027-02-20T10:05")).skipped, "none"); assert.equal(sent.length, 4);
});

test("메일이 실패하면 다음 시간에 다시, 예전부터 안 나가던 광고는 말하지 않음", async () => {
  await D.setSetting(db, "ads_plan_mail", "{}"); await reports("2027-02-04", () => true);
  assert.equal((await mailMediaPlans(env, at("2027-02-05T17:05"), async () => ({ sent: false }))).mailed, 0);
  assert.equal((await mailMediaPlans(env, at("2027-02-05T18:05"), send)).mailed, 1);
  await D.setSetting(db, "ads_plan_mail", "{}"); await reports("2027-02-04", (d) => d < "2027-01-25");
  assert.equal((await mailMediaPlans(env, at("2027-02-05T19:05"), send)).items, 0);
  assert.equal(planPhase(plan, at("2027-02-06T12:00")), "");
});

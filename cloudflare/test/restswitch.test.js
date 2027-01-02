// 쉬는 기간에 네이버 캠페인을 한 번에 끄고, 그때 켜져 있던 것만 다시 켜기 (restSwitch.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import { ensureSchema } from "../src/schema.js";
import * as D from "../src/db.js";
import * as A from "../src/ads.js";
import * as R from "../src/adsRest.js";
import { heldCamps, offDoneMap, superRestSwitch, superRestSwitchPost, switchCamps } from "../src/restSwitch.js";

async function setup(t, lock = { a: 0, b: 0, c: 1 }) {
  if (t) t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2027-02-05T09:00:00Z") });
  const db = makeEnv().DB; await ensureSchema(db);
  await D.run(db, "INSERT INTO ads_clients (customer_id, name, added_at, token) VALUES ('66','분<b>식','2026-12-01','tk')");
  const env = { NAVER_ADS_API_KEY: "k", NAVER_ADS_SECRET: "s", NAVER_ADS_CUSTOMER_ID: "1" }, x = { lock, puts: [], refuse: "", lie: "", down: false };
  const fetchImpl = async (u, init = {}) => {
    const p = new URL(String(u)), id = p.pathname.split("-").pop();
    if (x.down) return Response.json({}, { status: 500 });
    if (init.method === "GET") return Response.json(Object.keys(x.lock).map((k) => ({ nccCampaignId: `cmp-${k}`, name: `캠페인${k}`, userLock: !!x.lock[k], dailyBudget: 5000 })));
    const b = JSON.parse(init.body); x.puts.push([id, b.userLock, p.search, b.dailyBudget]);
    if (x.refuse === id) return Response.json({ title: "안 됨" }, { status: 400 });
    if (x.lie !== id) x.lock[id] = b.userLock ? 1 : 0;
    return Response.json(b);
  };
  const c = await A.getClient(db, "66"), sw = (ids, on) => switchCamps(env, db, c, ids.map((i) => `cmp-${i}`), on, { fetchImpl });
  const ctx = (form) => ({ db, env, opts: { fetchImpl }, params: { id: "66" }, query: new URLSearchParams(), csrf: "c", user: { id: "u", name: "운영", role: "SUPERADMIN" }, url: new URL("https://x.test/"), form: form && new URLSearchParams(form) });
  return { db, env, x, c, sw, ctx, view: async () => (await superRestSwitch(ctx())).text(), post: async (f) => decodeURIComponent((await superRestSwitchPost(ctx(f))).headers.get("location")) };
}

test("켜진 것만 끄고, 그때 끈 것만 다시 켠다. 원래 꺼져 있던 것은 건드리지 않음", async (t) => {
  const s = await setup(t), r = await s.sw(["a", "b", "c"], false);
  assert.deepEqual([r.ok, r.full, s.x.lock], [2, true, { a: 1, b: 1, c: 1 }]); assert.deepEqual(s.x.puts[0], ["a", true, "?fields=userLock", 5000]);
  assert.match((await s.sw(["a"], false)).error, /이미 모두 꺼져/);
  const on = await s.sw(["a", "b", "c"], true); assert.deepEqual([on.ok, on.left, s.x.lock], [2, 0, { a: 0, b: 0, c: 1 }]); assert.equal(await heldCamps(s.db, "66"), null);
});

test("거절되거나 바뀌었다고만 답한 캠페인은 바뀐 것으로 세지 않고, 끊겨도 무엇을 껐는지 남는다", async (t) => {
  const s = await setup(t); s.x.refuse = "a"; s.x.lie = "b";
  const r = await s.sw(["a", "b"], false); assert.deepEqual([r.ok, r.bad], [0, ["캠페인a", "캠페인b"]]); assert.equal(await heldCamps(s.db, "66"), null);
  s.x.refuse = ""; await s.sw(["a", "b"], false); const h = await heldCamps(s.db, "66"); assert.deepEqual([h.full, h.list.map((y) => y.id)], [false, ["cmp-a"]]);
  s.x.lie = ""; await s.sw(["b"], false); assert.deepEqual((await heldCamps(s.db, "66")).list.map((y) => y.id), ["cmp-a", "cmp-b"]);
  s.x.down = true; assert.ok((await s.sw(["a"], true)).error); assert.equal((await heldCamps(s.db, "66")).list.length, 2);
  s.x.down = false; await s.sw(["a"], true); assert.deepEqual((await heldCamps(s.db, "66")).list.map((y) => y.id), ["cmp-b"], "나눠 켜도 남은 것은 기억");
  const many = await setup(null, Object.fromEntries(Array.from({ length: 23 }, (_, i) => [`x${i}`, 0]))), m = await many.sw(Object.keys(many.x.lock), false); assert.deepEqual([m.ok, m.more, m.full], [20, 3, false]);
});

test("화면과 단추: 전날 다 끄면 '오늘 밤 끄기'가 사라지고, 다시 켜면 쉬는 기간이 끝난다", async (t) => {
  const s = await setup(t), plan = { from: "2027-02-06", to: "2027-02-10T08:30" }; await R.setRestPlan(s.db, "n66", plan);
  let h = await s.view(); assert.match(h, /켜져 있는 캠페인 2개/); assert.match(h, /원래 꺼져 있던 캠페인이 1개/); assert.doesNotMatch(h, /분<b>식|다시 켜기<\/button>/);
  assert.equal(R.planStep(plan, { off: (await offDoneMap(s.db, { n66: plan })).n66 }).label, "오늘 밤 끄기");
  assert.match(await s.post({ op: "off" }), /하나 이상 체크/); assert.match(await s.post([["op", "off"], ["c", "cmp-a"], ["c", "cmp-b"]]), /2개를 껐습니다/);
  assert.equal(R.planStep(plan, { off: (await offDoneMap(s.db, { n66: plan })).n66 }), null);
  assert.equal((await offDoneMap(s.db, { n66: { from: "2027-09-14", to: "2027-09-17T08:30" } })).n66, false, "지난 기록으로 다음 연휴 알림을 지우지 않음");
  h = await s.view(); assert.match(h, /여기서 꺼 둔 캠페인 2개/);
  const on = [["op", "on"], ["c", "cmp-a"], ["c", "cmp-b"]]; await s.post(on); assert.deepEqual((await R.restPlans(s.db)).n66, plan, "시작 전에 물리면 일정은 남김");
  await s.post([["op", "off"], ["c", "cmp-a"], ["c", "cmp-b"]]); t.mock.timers.setTime(Date.parse("2027-02-10T00:00:00Z")); await s.post(on); assert.deepEqual(await R.restPlans(s.db), {});
  s.env.NAVER_ADS_API_KEY = ""; assert.match(await s.view(), /키가 없어/);
});

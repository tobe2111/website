// 메타 할 일이 며칠째인지 · 언제 없어졌는지
// 실행: node --experimental-sqlite --test cloudflare/test/metatodo.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import * as A from "../src/ads.js";
import * as M from "../src/metaAds.js";
import * as T from "../src/metaTodo.js";
import { diagnosisBlock } from "../src/metaPages.js";
import worker from "../src/index.js";

const DAY = 86400000, t0 = Date.parse("2026-12-01T23:00:00Z");
const sup = (n) => ({ type: "supply", title: `새 소재를 넣은 지 ${n}일 됐습니다`, why: "까닭", how: "방법" });

test("숫자만 바뀐 할 일은 같은 일로 이어 세고, 다른 소재는 따로", () => {
  let s = null; for (let i = 0; i < 9; i++) s = T.stepTodo(s, [sup(30 + i)], t0 + i * DAY);
  assert.equal(Object.keys(s.open).length, 1); assert.equal(T.ageOf(s, sup(99), t0 + 8 * DAY), 9);
  assert.notEqual(T.sameTask({ type: "quality", title: "약한 소재: 봄 1" }), T.sameTask({ type: "quality", title: "약한 소재: 봄 2" }));
  assert.deepEqual(T.stepTodo(null, [{ type: "format", title: "영상이 잘됩니다" }, null, {}], t0).open, {});
});

test("하루 빠진 것은 이어지고, 이틀 안 보이면 없어진 것, 일주일 안에 돌아오면 다시 이어짐", () => {
  let s = T.stepTodo(T.stepTodo(null, [sup(30)], t0), [sup(31)], t0 + DAY);
  s = T.stepTodo(s, [], t0 + 2 * DAY); s = T.stepTodo(s, [], t0 + 2 * DAY); assert.equal(s.gone.length, 0, "같은 날 두 번 분석해도 하루");
  assert.equal(T.ageOf(T.stepTodo(s, [sup(33)], t0 + 3 * DAY), sup(1), t0 + 3 * DAY), 4);
  s = T.stepTodo(s, [], t0 + 3 * DAY); assert.equal(s.gone.length, 1); assert.equal(s.gone[0].days, 2); assert.deepEqual(s.open, {});
  const b = T.stepTodo(s, [sup(35)], t0 + 5 * DAY); assert.equal(b.gone.length, 0); assert.equal(T.ageOf(b, sup(1), t0 + 5 * DAY), 6);
  const n = T.stepTodo(s, [sup(35)], t0 + 20 * DAY); assert.equal(T.ageOf(n, sup(1), t0 + 20 * DAY), 1); assert.equal(n.gone.length, 1);
  assert.equal(T.stepTodo(s, [], t0 + 60 * DAY).gone.length, 0);
});

test("아침 메일은 일주일마다 한 번, 매일 알리는 거절 · 결제와 오늘 안 보인 일은 뺌", () => {
  let s = null; const said = [];
  for (let i = 0; i <= 15; i++) { s = T.stepTodo(s, [sup(30 + i), { type: "health", title: "거절된 광고" }], t0 + i * DAY); if (T.agedTodos(s, t0 + i * DAY + 7200000).length) said.push(i); }
  assert.deepEqual(said, [7, 14]);
  s = null; for (let i = 0; i < 7; i++) s = T.stepTodo(s, [sup(i)], t0 + i * DAY);
  assert.deepEqual(T.agedTodos(T.stepTodo(s, [], t0 + 7 * DAY), t0 + 7 * DAY), []);
  assert.match(T.agedTodos(T.stepTodo(s, [sup(7)], t0 + 7 * DAY), t0 + 7 * DAY)[0], /7일 전부터\) 할 일이 그대로/); assert.deepEqual(T.agedTodos(null), []);
});

test("리포트가 오면 저장되고 화면에 며칠째가 나옴, 진단이 없는 날은 그대로 둠", async () => {
  const env = makeEnv(), db = env.DB, token = await A.issueSyncToken(db);
  await D.createUser(db, { email: "ops@p.kr", passwordHash: "x", salt: "x", name: "운영자", role: "SUPERADMIN", associationId: null });
  await M.saveAccount(db, M.normalizeAccount((k) => ({ account_id: "8880001", name: "새가게", managed: "1" })[k]).value);
  const put = (diagnosis) => worker.fetch(new Request("http://localhost/ads/api/meta/reports/8880001", { method: "PUT", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ channel: "meta", totals: { cost: 1 }, period: { days: 28 }, plan: [], ...(diagnosis ? { diagnosis } : {}) }) }), env, { waitUntil() {}, passThroughOnException() {} });
  assert.equal((await put({ todo: [sup(30)] })).status, 200); const a = await T.todoLog(db, "8880001"); assert.equal(Object.keys(a.open).length, 1);
  await put(null); assert.deepEqual(await T.todoLog(db, "8880001"), a);
  let s = null; const now = Date.now(); for (let i = 9; i >= 0; i--) s = T.stepTodo(s, i > 5 ? [sup(i), { type: "goal", title: "<b>목표 1개" }] : [sup(i)], now - i * DAY);
  const h = diagnosisBlock({ diagnosis: { todo: [sup(44)] } }, s);
  assert.match(h, /10일째/); assert.match(h, /없어진 할 일 1건/); assert.match(h, /&lt;b&gt;목표/); assert.match(h, /4일 동안/); assert.doesNotMatch(h, /undefined|NaN|<b>목표/);
  assert.doesNotMatch(diagnosisBlock({ diagnosis: { todo: [sup(44)] } }), /일째|없어진/);
  await M.deleteAccount(db, "8880001"); assert.equal(await T.todoLog(db, "8880001"), null);
});

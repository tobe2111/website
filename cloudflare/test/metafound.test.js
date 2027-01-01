// 볼 수 있는 계정 불러오기: '광고 중' 표시를 지키고, 새로 넘겨받은 계정을 알려 줌
// 실행: node --experimental-sqlite --test cloudflare/test/metafound.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import * as M from "../src/metaAds.js";
import { foundTodo } from "../src/adsFound.js";
import { superMetaDiscover } from "../src/metaPages.js";

const row = (id, spend) => ({ id: `act_${id}`, account_id: id, name: `가게${id}`, account_status: 1, currency: "KRW", ...(spend === undefined ? {} : { insights: { data: [{ spend: String(spend) }] } }) });
const mk = () => ({ ...makeEnv(), META_ACCESS_TOKEN: "EAAB" + "x".repeat(60) });
const bad = (code) => Response.json({ error: { code, message: "no" } }, { status: 400 });
const DAY = 864e5;

test("불러오기: 광고 중인 계정이 먼저, 광고비가 없으면 '광고 없음'", async () => {
  const r = await M.discoverAccounts(mk(), { fetchImpl: async () => Response.json({ data: [row("1110001"), row("1110002", 0), row("1110003", 120)] }) });
  assert.deepEqual(r.accounts.map((a) => [a.id, a.active]), [["1110003", true], ["1110001", false], ["1110002", false]]);
});

test("성과를 못 읽으면 목록만 받고, 지난번에 안 '광고 중'은 지우지 않음. 토큰 만료는 그대로 알림", async () => {
  const env = mk(), db = env.DB, n = [];
  await M.saveFound(db, [{ id: "1110001", name: "가", status: 1, active: true }]);
  const fetchImpl = async (u) => { n.push(1); return /insights/.test(decodeURIComponent(String(u))) ? bad(200) : Response.json({ data: [row("1110001"), row("1110002")] }); };
  const r = await M.discoverAccounts(env, { fetchImpl });
  assert.equal(n.length, 2); assert.equal(r.accounts[0].active, undefined);
  await M.saveFound(db, r.accounts);
  assert.deepEqual((await M.foundAccounts(db, new Set())).map((a) => a.active), [true, undefined]);
  assert.match(await foundTodo(db), /메타 1곳 \(광고 중\)/);
  let k = 0; assert.match((await M.discoverAccounts(env, { fetchImpl: async () => { k++; return bad(190); } })).error, /만료/); assert.equal(k, 1);
});

test("불러오기 화면: 광고 중인 곳이 하나도 없으면 넘겨받기를 안내", async () => {
  const env = mk(), page = async (data) => (await superMetaDiscover({ env, db: env.DB, user: { id: null, name: "운영자", role: "SUPERADMIN" }, csrf: "c", query: new URLSearchParams(), url: new URL("http://localhost/super/meta/discover"), request: new Request("http://localhost/super/meta/discover"), fetchImpl: async () => Response.json({ data }) })).text();
  assert.match(await page([row("1110001")]), /지금 광고 중인 계정은 없습니다[\s\S]*#meta-invite/);
  const h = await page([row("1110001"), row("1110002", 9)]); assert.doesNotMatch(h, /지금 광고 중인 계정은 없습니다/); assert.match(h, /광고 중<\/span>/);
});

test("새로 보이는 계정: 처음 적을 때 있던 곳은 말하지 않고, 새 계정만 사흘 동안", async () => {
  const env = mk(), db = env.DB, now = Date.now(), left = () => M.foundAccounts(db, new Set());
  await M.saveFound(db, [{ id: "1110001", name: "가", status: 1 }]);
  assert.deepEqual(await M.newAccounts(db, await left(), now), []);
  await M.saveFound(db, [{ id: "1110001", name: "가", status: 1 }, { id: "1110002", name: "나", status: 1 }]);
  const ids = async (d) => (await M.newAccounts(db, await left(), now + d * DAY)).map((a) => a.id);
  assert.deepEqual(await ids(1), ["1110002"]); assert.deepEqual(await ids(2), ["1110002"]); assert.deepEqual(await ids(5), []);
  assert.deepEqual(await M.newAccounts(db, [], now + DAY), []);      // 이미 추가했거나 목록에서 뺀 곳
});

test("아침 소식: 새 계정을 확인할 일에 넣고, 이미 광고 중이면 광고비 알림 하나로만", async () => {
  const env = mk(), db = env.DB, now = Date.now(), todo = async () => (await M.watchNews(db, [], now - DAY, now)).todo;
  await M.saveFound(db, [{ id: "1110001", name: "가", status: 1, active: false }]);
  assert.deepEqual(await todo(), []);
  await M.saveFound(db, [{ id: "1110001", name: "가", status: 1, active: false }, { id: "1110002", name: "나", status: 1, active: false }, { id: "1110003", name: "다", status: 1, active: true }]);
  const t = await todo();
  assert.equal(t.length, 2); assert.match(t[0], /광고비가 나가고 있는데[\s\S]*다/); assert.match(t[1], /새 광고 계정이 보입니다: 나/);
});

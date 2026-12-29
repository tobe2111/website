// 지난달 보고서 모아 보기 (monthBox.js)
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import { ensureSchema } from "../src/schema.js";
import * as D from "../src/db.js";
import * as A from "../src/ads.js";
import * as G from "../src/googleAds.js";
import * as M from "../src/metaAds.js";
import { monthRows, monthBox, monthText, superMonthSent } from "../src/monthBox.js";

let db;
const now = Date.parse("2026-12-31T22:00:00Z");      // 한국 1월 1일 오전 7시
const O = "https://ads.example.test";
before(async () => {
  const env = makeEnv(); db = env.DB; await ensureSchema(db);
  await D.run(db, "INSERT INTO ads_clients (customer_id, name, added_at, token, google_customer_id) VALUES ('111', '가게<b>A', '2026-12-01', 'tokA', '123-456-7890')");
  await D.run(db, "INSERT INTO ads_clients (customer_id, name, added_at, token) VALUES ('222', '가게B', '2026-12-01', 'tokB')");
  for (const id of ["1234567890", "2223334444"]) { await G.saveAccount(db, id, G.normalizeAccount((k) => ({ name: `구글${id[0]}` })[k])); await G.saveMonth(db, id, "2026-12", {}); }
  await D.run(db, "INSERT INTO meta_accounts (account_id, name) VALUES ('777777', '메타만')");
  await M.saveMonth(db, "777777", "2026-12", {});
  await D.run(db, "INSERT INTO ads_monthly (customer_id, month, json) VALUES ('111','2026-12','{}'), ('222','2026-11','{}')");
});
const rowsNow = async () => monthRows(db, await A.listClients(db), now);

test("지난달 보고서가 있는 고객만, 묶은 구글은 한 줄로", async () => {
  const { ym, rows } = await rowsNow();
  assert.equal(ym, "2026-12");
  assert.deepEqual(rows.map((r) => r.key).sort(), ["g2223334444", "m777777", "n111"]);
  const a = rows.find((r) => r.key === "n111");
  assert.equal(a.naver, true); assert.equal(a.google, "1234567890");
});

test("보낼 글: 네이버는 주소, 구글 · 메타는 PDF 안내, 카카오 채팅은 늘", async () => {
  const { ym, rows } = await rowsNow(), t = (k) => monthText(rows.find((r) => r.key === k), ym, O);
  assert.match(t("n111"), /12월 광고 결산/); assert.match(t("n111"), /https:\/\/ads\.example\.test\/ads\/r\/tokA\/m\/2026-12/); assert.match(t("n111"), /구글 광고 결산은 .*PDF/);
  assert.doesNotMatch(t("m777777"), /ads\/r\//); assert.match(t("m777777"), /메타\(인스타그램/);
  for (const k of ["n111", "m777777", "g2223334444"]) { assert.match(t(k), /pf\.kakao\.com\/_AITdn\/chat/); assert.doesNotMatch(t(k), /\u2014|\/super\//); }
  assert.doesNotMatch(monthText({ ...rows[0], google: "", meta: "" }, ym, O), /PDF/);
});

test("보냄 표시 → 아래로 내려가고, 취소하면 돌아옴", async () => {
  const send = (f) => superMonthSent({ db, form: new URLSearchParams(f) });
  assert.match((await send({ ym: "2026-13", key: "n111" })).headers.get("location"), /err=1/);
  assert.match((await send({ ym: "2026-12", key: "__proto__" })).headers.get("location"), /err=1/);
  assert.doesNotMatch((await send({ ym: "2026-12", key: "n111" })).headers.get("location"), /err=1/);
  let m = await rowsNow();
  assert.equal(m.rows.at(-1).key, "n111"); assert.match(m.rows.at(-1).sent, /^\d{4}-\d\d-\d\d$/);
  const box = monthBox(m, O, "c", now);
  assert.match(box, /2곳 남음/); assert.match(box, / open>/); assert.match(box, /보냄 취소/); assert.match(box, /8일까지/); assert.doesNotMatch(box, /<b>A/);
  assert.doesNotMatch(monthBox(m, O, "c", now + 20 * 86400000), / open>/, "월 중순부터는 접어 둠");
  await send({ ym: "2026-12", key: "n111", undo: "1" });
  m = await rowsNow();
  assert.ok(m.rows.every((r) => !r.sent));
  assert.equal(monthBox({ ym: "2026-12", rows: [] }, O, "c", now), "");
});

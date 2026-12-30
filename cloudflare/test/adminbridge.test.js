// 유어팀 관리자 ↔ 엔진 창구 (adminBridge.js): 입장권 없이는 아무것도 안 주고, 정해 둔 일만 한다
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import { hashPassword } from "../src/crypto.js";
import { SSO_CHECK_URL, lastMonthKst } from "../src/adsPages.js";
import { scopeOk, safeTo } from "../src/adminBridge.js";

const B = "https://ads.example.com";
let n = 0;
const tok = () => `${Date.now() + 60e3}.${String(++n).padStart(32, "0")}.${"x".repeat(43)}`;
async function setup(ok = true) {
  const env = makeEnv(), pw = await hashPassword("pw123456");
  await D.createUser(env.DB, { email: "boss@x.kr", passwordHash: pw.hash, salt: pw.salt, name: "운영자", role: "SUPERADMIN", associationId: null });
  const real = globalThis.fetch;
  globalThis.fetch = async (u, o) => (String(u).startsWith(SSO_CHECK_URL) ? new Response(JSON.stringify(ok ? { ok, id: "tobe2111" } : { ok }), { status: ok ? 200 : 403 }) : real(u, o));
  const call = (t, body, path = "/super/bridge") => worker.fetch(new Request(B + path, { method: body ? "POST" : "GET", headers: { ...(t ? { "x-ur-ticket": t } : {}), ...(body ? { "content-type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }), env);
  return { env, call, done: () => { globalThis.fetch = real; } };
}

test("입장권이 없거나 거짓이거나 두 번째면 403", async () => {
  const a = await setup();
  try {
    assert.equal((await a.call("")).status, 403);
    const t = tok();
    assert.equal((await a.call(t)).status, 200);
    assert.equal((await a.call(t)).status, 403, "한 번만");
    assert.equal((await a.call("", { op: "sent", key: "n1", ym: "2026-11" })).status, 403);
  } finally { a.done(); }
  const b = await setup(false);
  try { assert.equal((await b.call(tok())).status, 403); } finally { b.done(); }
});

test("요약: 보고서 주소 · 신청 · 고객사를 준다, 보냄 표시와 메일 보내기", async () => {
  const { env, call, done } = await setup(), db = env.DB, ym = lastMonthKst(Date.now());
  try {
    await D.createAssociation(db, { slug: "han", name: "한마음상인회" });
    await D.run(db, "INSERT INTO applications (assoc_name, contact_email, contact_name) VALUES ('새 상인회','a@b.kr','김')");
    await D.run(db, "INSERT INTO ads_clients (customer_id, name, token, email, enabled) VALUES ('111','행복치과','tok_aaaaaaaaaaaaaaaa','boss@happy.kr',1)");
    await D.run(db, "INSERT INTO meta_accounts (account_id, name) VALUES ('222','다온카페')");
    await D.run(db, "INSERT INTO meta_monthly (account_id, month, json) VALUES ('222',?,'{}')", ym);
    await D.run(db, "INSERT INTO ads_monthly (customer_id, month, json) VALUES ('111',?,?)", ym, JSON.stringify({ totals: { cost: 1000 } }));
    let j = await (await call(tok())).json();
    for (const k of ["ads", "months", "site", "chat"]) assert.ok(j[k], k + " 묶음이 온다");
    assert.equal(j.site.orgs[0].name, "한마음상인회");
    assert.equal(j.site.apps[0].name, "새 상인회");
    assert.ok(!JSON.stringify(j).includes("a@b.kr"), "신청한 사람의 메일은 싣지 않는다");
    const happy = j.months.rows.find((r) => r.key === "n111"), cafe = j.months.rows.find((r) => r.key === "m222");
    assert.deepEqual(happy.urls, [`${B}/ads/r/tok_aaaaaaaaaaaaaaaa/m/${ym}`]);
    assert.deepEqual(happy.to, ["boss@happy.kr"]);
    assert.ok(cafe.canShare && !cafe.urls.length);
    // 주소가 없으면 메일을 못 보낸다 → 주소 만들기
    let r = await call(tok(), { op: "mail", key: "m222" });
    assert.equal(r.status, 400); assert.match((await r.json()).error, /주소가 아직 없습니다/);
    j = await (await call(tok(), { op: "share", key: "m222" })).json();
    assert.equal(j.months.rows.find((x) => x.key === "m222").urls.length, 1);
    // 보냄 표시와 지우기
    j = await (await call(tok(), { op: "sent", key: "n111", ym })).json();
    assert.match(j.months.rows.find((x) => x.key === "n111").sent, /^\d{4}-/);
    j = await (await call(tok(), { op: "sent", key: "n111", ym, undo: true })).json();
    assert.equal(j.months.rows.find((x) => x.key === "n111").sent, "");
    // 메일: 보낼 길이 없으면 보냈다고 하지 않는다. 있으면 등록된 주소로 한 통, 보냄 표시까지
    r = await call(tok(), { op: "mail", key: "n111" });
    assert.equal(r.status, 400);
    env.GITHUB_ACTIONS_TOKEN = "t";
    j = await (await call(tok(), { op: "mail", key: "n111" })).json();
    assert.equal(j.ok, true);
    assert.ok(j.months.rows.find((x) => x.key === "n111").sent);
    const box = await D.all(db, "SELECT to_addr, subject, html FROM ads_outbox");
    assert.equal(box.length, 1); assert.equal(box[0].to_addr, "boss@happy.kr");
    assert.match(box[0].html, /\/ads\/r\/tok_a+\/m\//);
    assert.equal((await call(tok(), { op: "delete", key: "n111" })).status, 400, "모르는 일은 하지 않는다");
  } finally { done(); }
});

test("넘어온 로그인으로 되는 일과 안 되는 일", () => {
  for (const [m, p] of [["GET", "/super"], ["GET", "/super/channels"], ["POST", "/super/meta/1/apply"], ["GET", "/super/org/3"], ["POST", "/super/application/3/stage"], ["POST", "/super/association/3/plan"], ["POST", "/super/association/3/billing/end"], ["POST", "/super/credit/3"]]) assert.ok(scopeOk(m, p), m + p);
  for (const [m, p] of [["POST", "/super/keys"], ["POST", "/super/secret-drop"], ["POST", "/super/association/3/delete"], ["POST", "/super/admin/3/reset-password"], ["POST", "/super/association/3/delete/x"], ["POST", "/super/billing-mode"], ["POST", "/super/signup-settings"], ["GET", "/account"], ["GET", "/superb"], ["GET", "/super/adsx"]]) assert.ok(!scopeOk(m, p), m + p);
  assert.equal(safeTo("/super/channels#month"), "/super/channels#month");
  assert.equal(safeTo("/super#s-sales"), "/super#s-sales");
  for (const x of ["//evil.com", "https://evil.com", "/super/../account", "/super/sso?t=1", "/account", ""]) assert.equal(safeTo(x), "/super/ads", x);
});

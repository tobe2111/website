// 메타 계정을 추가하면 바로 분석을 시작하고, 첫 결과를 운영사에게 한 번 알림
// 실행: node --experimental-sqlite --test cloudflare/test/metafirst.test.js
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import * as A from "../src/ads.js";
import * as M from "../src/metaAds.js";
import { superMetaFound, superMetaSave } from "../src/metaPages.js";
import worker from "../src/index.js";

let env, db, calls;
const form = (o) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.append(k, v); return f; };
const ctx = (o, status = 204) => ({ env, db, user: { id: null, name: "운영자", role: "SUPERADMIN" }, form: form(o), params: {}, query: new URLSearchParams(), request: new Request("http://localhost/"),
  fetchImpl: async (u, i) => { calls.push([String(u), i.body]); return new Response(null, { status }); } });
const msg = async (r) => decodeURIComponent(((await r).headers.get("location") || "").replace(/\+/g, " "));
beforeEach(async () => {
  env = { ...makeEnv(), META_ACCESS_TOKEN: "EAAB" + "x".repeat(60), GITHUB_ACTIONS_TOKEN: "github_pat_" + "a".repeat(40) }; db = env.DB; calls = [];
  await D.createUser(db, { email: "ops@p.kr", passwordHash: "x", salt: "x", name: "운영자", role: "SUPERADMIN", associationId: null });
  await M.saveFound(db, [{ id: "8880001", name: "새가게", status: 1, active: true }, { id: "8880002", name: "둘째", status: 1 }]);
});

test("찾은 계정을 추가하면 바로 분석을 시작하고, 겹치거나 실패하면 그렇다고 말함", async () => {
  assert.match(await msg(superMetaFound(ctx({ id: "8880001" }))), /1곳을 추가했습니다\. 바로 분석을 시작했습니다/);
  assert.equal(calls.length, 1); assert.match(calls[0][0], /meta-ads\.yml\/dispatches/); assert.match(calls[0][1], /"mode":"sync"/);
  assert.match(await msg(superMetaFound(ctx({ id: "8880002" }))), /1곳을 추가했습니다\. 분석을 바로 시작하지는 못했습니다/, "10분 안에는 겹쳐 돌리지 않음");
  assert.equal(calls.length, 1); assert.equal((await M.listAccounts(db)).length, 2);
});

test("직접 넣은 새 계정만 바로 시작: 설정을 고칠 때 · 분석을 끈 계정 · 토큰이 없을 때는 시작하지 않음", async () => {
  await superMetaSave(ctx({ account_id: "7770001", name: "꺼둠" })); assert.equal(calls.length, 0);
  await superMetaSave(ctx({ account_id: "7770001", name: "꺼둠", managed: "1" })); assert.equal(calls.length, 0, "이미 있던 계정");
  assert.match(await msg(superMetaSave(ctx({ account_id: "7770002", name: "새곳", managed: "1" }, 500))), /추가했습니다\. 분석을 바로 시작하지는 못했습니다/);
  assert.match(await msg(superMetaSave(ctx({ account_id: "7770003", name: "새곳", managed: "1" }))), /바로 분석을 시작했습니다/, "실패한 뒤에는 바로 다시 됨");
  delete env.META_ACCESS_TOKEN; const n = calls.length;
  await superMetaSave(ctx({ account_id: "7770004", name: "토큰없음", managed: "1" })); assert.equal(calls.length, n);
});

test("첫 결과 메일: 무엇부터 볼지 세 가지, 이름은 글자로만, 연습 리포트는 보내지 않음", async () => {
  const sent = [], send = async (m) => { sent.push(m); return { sent: true }; };
  const a = { account_id: "8880001", name: "새가게<b>", managed: 1, margin_confirmed: 0, auto_level: 0 };
  const rep = { totals: { cost: 1234567, sales: 0 }, period: { days: 28 }, leads: { count: 12 }, plan: [], diagnosis: { todo: [1, 2, 3, 4].map((i) => ({ title: `할일${i}`, how: `방법${i}` })) } };
  assert.equal(await M.sendFirstMail(env, db, a, rep, send), 1);
  assert.match(sent[0].subject, /첫 분석이 끝났습니다/); const h = sent[0].html;
  assert.match(h, /새가게&lt;b&gt;/); assert.match(h, /1,234,567원 · 신청 12건/); assert.match(h, /할일3/); assert.match(h, /마진율을 아직/); assert.doesNotMatch(h, /할일4|매출|undefined|NaN|—|새가게<b>/);
  assert.match(M.firstMail({ ...a, margin_confirmed: 1, auto_level: 1 }, { totals: {} }).inner, /급하게 고칠 것은 보이지 않습니다/);
  assert.doesNotMatch(M.firstMail({ ...a, auto_level: 1 }, { totals: {} }).inner, /광고는 바꾸지 않았습니다/);
  assert.equal(await M.sendFirstMail(env, db, a, { ...rep, account: { demo: true } }, send), 0); assert.equal(await M.sendFirstMail(env, db, { ...a, managed: 0 }, rep, send), 0);
});

test("첫 리포트 때 한 번만 보냄", async () => {
  await M.saveAccount(db, M.normalizeAccount((k) => ({ account_id: "8880001", name: "새가게", managed: "1" })[k]).value);
  const token = await A.issueSyncToken(db), mails = [], real = globalThis.fetch;
  env.RESEND_API_KEY = "re_test"; env.MAIL_FROM = "a@p.kr";
  globalThis.fetch = async (u, i) => { if (/resend/.test(String(u))) mails.push(String(i.body)); return Response.json({ id: "1" }); };
  try {
    const put = () => worker.fetch(new Request("http://localhost/ads/api/meta/reports/8880001", { method: "PUT", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ channel: "meta", totals: { cost: 1 }, period: { days: 28 }, plan: [] }) }), env, { waitUntil() {}, passThroughOnException() {} });
    assert.equal((await put()).status, 200); assert.equal((await put()).status, 200);
  } finally { globalThis.fetch = real; }
  assert.equal(mails.filter((m) => /첫 분석이 끝났습니다/.test(m)).length, 1);
});

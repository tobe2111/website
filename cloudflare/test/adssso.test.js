// ur-team.com 관리자 → 광고 콘솔 한 번에 로그인 (adsSso)
//  ① ur-team.com 이 '맞다'고 답한 입장권만 통과, 같은 입장권은 두 번 못 쓴다
//  ② 그렇게 만든 세션은 광고 콘솔(/super/ads…)에서만 통하고, 다른 운영자 화면에서는 로그인 안 한 사람과 같다
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import { hashPassword } from "../src/crypto.js";
import { SSO_CHECK_URL } from "../src/adsPages.js";

const B = "https://ads.example.com";
const cookieOf = (r) => (r.headers.getSetCookie?.() || []).map((s) => s.split(";")[0]).join("; ");
const tok = (exp = Date.now() + 60e3) => `${exp}.${"ab".repeat(16)}.${"x".repeat(43)}`;

async function setup(answer) {
  const env = makeEnv();
  const pw = await hashPassword("pw123456");
  await D.createUser(env.DB, { email: "boss@x.kr", passwordHash: pw.hash, salt: pw.salt, name: "운영자", role: "SUPERADMIN", associationId: null });
  const real = globalThis.fetch, asked = [];
  globalThis.fetch = async (u, o) => {
    if (String(u).startsWith(SSO_CHECK_URL)) { asked.push(String(u)); return new Response(JSON.stringify(answer), { status: answer.ok ? 200 : 403 }); }
    return real(u, o);
  };
  return { env, asked, restore: () => { globalThis.fetch = real; } };
}
const go = (env, t, cookie = "") => worker.fetch(new Request(B + "/super/sso?t=" + encodeURIComponent(t), { headers: { cookie } }), env);

test("확인된 입장권 → 광고 콘솔로 바로 들어가고, 같은 입장권은 다시 못 쓴다", async () => {
  const { env, asked, restore } = await setup({ ok: true, id: "tobe2111" });
  try {
    const t = tok();
    const r = await go(env, t);
    assert.equal(r.status, 303);
    assert.equal(r.headers.get("location"), "/super/ads");
    const c = cookieOf(r);
    assert.match(c, /sc_session=/);
    assert.equal(asked.length, 1);
    const ads = await worker.fetch(new Request(B + "/super/ads", { headers: { cookie: c } }), env);
    assert.equal(ads.status, 200, "광고 콘솔은 열린다");
    const sup = await worker.fetch(new Request(B + "/super", { headers: { cookie: c } }), env);
    assert.notEqual(sup.status, 200, "운영사 콘솔 전체(/super)는 이 세션으로 열리지 않는다");
    const again = await go(env, t);
    assert.equal(again.status, 403, "같은 입장권 두 번째는 거절");
  } finally { restore(); }
});

test("ur-team.com 이 아니라고 하거나, 다른 아이디거나, 만료 · 모양이 틀리면 거절", async () => {
  for (const ans of [{ ok: false }, { ok: true, id: "mechanic" }]) {
    const { env, restore } = await setup(ans);
    try { const r = await go(env, tok()); assert.equal(r.status, 403); assert.doesNotMatch(cookieOf(r), /sc_session=[^;]/); } finally { restore(); }
  }
  const { env, asked, restore } = await setup({ ok: true, id: "tobe2111" });
  try {
    assert.equal((await go(env, tok(Date.now() - 1000))).status, 403, "만료");
    assert.equal((await go(env, tok(Date.now() + 10 * 60e3))).status, 403, "너무 먼 만료(위조 의심)");
    assert.equal((await go(env, "abc")).status, 403, "모양");
    assert.equal(asked.length, 0, "모양 · 만료가 틀리면 ur-team.com 에 묻지도 않는다");
  } finally { restore(); }
});

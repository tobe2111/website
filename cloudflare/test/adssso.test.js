// ur-team.com 관리자 → 광고 콘솔 한 번에 로그인 (adsSso)
//  ① ur-team.com 이 '맞다'고 답한 입장권만 통과, 같은 입장권은 두 번 못 쓴다
//  ② 그렇게 만든 세션은 정해 둔 화면(adminBridge.js scopeOk)에서만 통하고, 열쇠 · 보안 · 지우기는 로그인 안 한 사람과 같다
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
    for (const p of ["/super", "/super/channels", "/super/gads", "/super/meta", "/super/chat"]) assert.equal((await worker.fetch(new Request(B + p, { headers: { cookie: c } }), env)).status, 200, p + " 도 열린다");
    assert.notEqual((await worker.fetch(new Request(B + "/account", { headers: { cookie: c } }), env)).status, 200, "계정 설정은 이 로그인으로 열리지 않는다");
    const again = await go(env, t);
    assert.equal(again.status, 403, "같은 입장권 두 번째는 거절");
  } finally { restore(); }
});

test("같은 입장권이 동시에 두 번 와도 하나만 들어간다", async () => {
  const { env, restore } = await setup({ ok: true, id: "tobe2111" });
  try {
    const t = tok(), rs = await Promise.all([go(env, t), go(env, t), go(env, t)]);
    assert.deepEqual(rs.map((r) => r.status).sort(), [303, 403, 403]);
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

test("이미 콘솔에 온전히 로그인해 있으면 그 로그인을 광고 전용으로 덮어쓰지 않는다", async () => {
  const { sessionTokenForUser } = await import("../src/auth.js");
  const { env, asked, restore } = await setup({ ok: true, id: "tobe2111" });
  try {
    const boss = (await D.listSuperAdmins(env.DB))[0], user = await D.getUserById(env.DB, boss.id);
    const full = "sc_session=" + await sessionTokenForUser(user, env.SESSION_SECRET);
    const r = await go(env, tok(), full);
    assert.equal(r.status, 303); assert.equal(r.headers.get("location"), "/super/ads");
    assert.equal(asked.length, 1, "입장권은 그대로 확인한다");
    assert.doesNotMatch(cookieOf(r), /sc_session=/);
    assert.equal((await worker.fetch(new Request(B + "/super", { headers: { cookie: full } }), env)).status, 200, "콘솔 첫 화면이 계속 열린다");
    // 광고 전용 로그인으로 다시 넘어오면 여전히 광고 전용
    const adsOnly = "sc_session=" + await sessionTokenForUser(user, env.SESSION_SECRET, { scope: "ads" });
    const again = await go(env, tok().replace("ab".repeat(16), "cd".repeat(16)), adsOnly);
    assert.match(cookieOf(again), /sc_session=/);
    assert.notEqual((await worker.fetch(new Request(B + "/account", { headers: { cookie: cookieOf(again) } }), env)).status, 200);
    // 거절된 입장권이면 로그인해 있어도 들여보내지 않는다
    assert.equal((await go(env, "abc", full)).status, 403);
  } finally { restore(); }
});

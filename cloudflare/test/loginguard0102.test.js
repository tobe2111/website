// 로그인 문단속 (2027-01-02, 지원님 "로그인 고쳐서 올리기")
//   ① 2단계 인증을 켠 계정은 카카오로 들어와도 6자리 코드를 묻는다. 안 켠 계정은 그대로다.
//   ② 같은 계정에 계속 틀리면 잠깐 멈춘다. 그 계정으로 들어온 적이 있는 브라우저의 본인은 남 때문에 막히지 않는다.
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import * as LG from "../src/loginGuard.js";
import { hashPassword } from "../src/crypto.js";
import { generateSecret, totpAt } from "../src/totp.js";

const B = "http://localhost";
let ipN = 0; // 시험마다 · 시도마다 다른 주소에서 온 것처럼 (주소별 제한이 아니라 계정별 제한을 본다)
const jar = () => ({ c: {} });
const ch = (j) => Object.entries(j.c).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join("; ");
const absorb = (j, r) => { for (const s of r.headers.getSetCookie?.() || []) { const kv = s.split(";")[0], i = kv.indexOf("="); j.c[kv.slice(0, i)] = kv.slice(i + 1); } };
const hdr = (j, x = {}) => ({ cookie: ch(j), "cf-connecting-ip": `203.0.113.${ipN++ % 250}-${ipN}`, ...x });
async function get(env, j, p) { const r = await worker.fetch(new Request(B + p, { headers: hdr(j) }), env); absorb(j, r); return r; }
async function post(env, j, p, f, from = p) {
  const t = (/name="_csrf" value="([^"]+)"/.exec(await (await get(env, j, from)).text()) || [])[1];
  const r = await worker.fetch(new Request(B + p, { method: "POST", headers: hdr(j, { "content-type": "application/x-www-form-urlencoded" }), body: new URLSearchParams({ _csrf: t, ...f }).toString() }), env);
  absorb(j, r); return r;
}
const loc = (r) => decodeURIComponent(r.headers.get("location") || "");
const inside = async (env, j) => (await get(env, j, "/account")).status === 200;

async function setup({ totp = false, role = "SUPERADMIN" } = {}) {
  const env = makeEnv(); env.KAKAO_REST_KEY = "0123456789abcdef0123456789abcdef";
  const h = await hashPassword("right-pass-1");
  const a = role === "SUPERADMIN" ? null : await D.createAssociation(env.DB, { slug: "market", name: "상인회", kind: "merchant" });
  const u = await D.createUser(env.DB, { email: "boss@p.kr", passwordHash: h.hash, salt: h.salt, name: "운영자", role, associationId: a ? a.id : null });
  await D.setUserPhone(env.DB, u.id, "01033334444");
  const secret = generateSecret(); if (totp) await D.setUserTotp(env.DB, u.id, secret, 1);
  return { env, id: u.id, secret, code: () => totpAt(secret, Date.now()) };
}
const wrong = (c) => String((Number(c) + 1) % 1e6).padStart(6, "0");
async function kakao(env, j, base = "", { id = "888111", next = "" } = {}) { // 카카오 단추를 눌러 돌아오기까지
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => String(u).includes("/oauth/token") ? Response.json({ access_token: "t", token_type: "bearer" })
    : Response.json({ id: Number(id), kakao_account: { phone_number: "+82 10-3333-4444", name: "운영자" } });
  try {
    const st = new URL((await get(env, j, `${base}/auth/kakao${next ? "?next=" + encodeURIComponent(next) : ""}`)).headers.get("location")).searchParams.get("state");
    return await get(env, j, `/auth/kakao/callback?code=x&state=${encodeURIComponent(st)}`);
  } finally { globalThis.fetch = real; }
}
const login = (env, j, password, more = {}) => post(env, j, "/login", { login: "boss@p.kr", password, ...more });

test("2단계 인증을 안 켠 계정: 카카오도 비밀번호도 전과 똑같이 바로 들어간다", async () => {
  const { env } = await setup();
  const k = jar(); assert.doesNotMatch(loc(await kakao(env, k)), /login/); assert.ok(await inside(env, k));
  const p = jar(); await login(env, p, "right-pass-1"); assert.ok(await inside(env, p));
});

test("2단계 인증을 켠 계정: 카카오만으로는 못 들어가고, 코드를 넣어야 들어간다", async () => {
  const { env, id, code } = await setup({ totp: true });
  const j = jar(), r = await kakao(env, j, "", { next: "/super/chat" });
  assert.equal(loc(r), "/login/code"); assert.ok(!j.c.sc_session); assert.ok(!(await inside(env, j)));
  assert.ok(!(await D.getUserById(env.DB, id)).kakao_id, "코드를 넣기 전에는 카카오를 잇지 않는다");
  j.c.sc_session = j.c.sc_2fa; assert.ok(!(await inside(env, j)), "코드 대기 표시를 로그인 표시로 쓸 수 없다"); delete j.c.sc_session;
  const bad = await post(env, j, "/login/code", { totp: wrong(await code()) }); assert.match(loc(bad), /^\/login\/code\?.*올바르지/); assert.ok(!(await inside(env, j)));
  const ok = await post(env, j, "/login/code", { totp: await code() });
  assert.match(loc(ok), /^\/super\/chat/); assert.ok(await inside(env, j)); assert.equal((await D.getUserById(env.DB, id)).kakao_id, "888111");
  const again = jar(); assert.equal(loc(await kakao(env, again)), "/login/code"); await post(env, again, "/login/code", { totp: await code() }); assert.ok(await inside(env, again));
  const pw = jar(); await login(env, pw, "right-pass-1", { totp: await code() }); assert.ok(await inside(env, pw), "비밀번호 길도 그대로");
});

test("상인회 주소에서 시작한 카카오도 그 상인회 화면에서 코드를 묻는다", async () => {
  const { env, code } = await setup({ totp: true, role: "ADMIN" });
  const j = jar(); assert.equal(loc(await kakao(env, j, "/t/market")), "/t/market/login/code");
  const r = await post(env, j, "/t/market/login/code", { totp: await code() }); assert.match(loc(r), /^\/t\/market\//); assert.ok(await inside(env, j));
});

test("코드 화면: 표시가 없거나 고쳤거나 오래됐거나 모두 로그아웃한 뒤면 처음부터", async () => {
  const { env, id, code } = await setup({ totp: true });
  const none = jar(); assert.match(loc(await post(env, none, "/login/code", { totp: await code() })), /^\/login\?/);
  const j = jar(); await kakao(env, j); const good = j.c.sc_2fa;
  j.c.sc_2fa = good.slice(0, -2) + "xx"; assert.match(loc(await post(env, j, "/login/code", { totp: await code() })), /^\/login\?/);
  const real = Date.now; Date.now = () => real() + 6 * 60 * 1000; try { assert.equal(await LG.readPending(good, env.SESSION_SECRET), null); } finally { Date.now = real; }
  j.c.sc_2fa = good; await D.bumpSessionVersion(env.DB, id); assert.match(loc(await post(env, j, "/login/code", { totp: await code() })), /^\/login\?/); assert.ok(!(await inside(env, j)));
});

test("6자리 코드도 계속 틀리면 멈춘다", async () => {
  const { env, code } = await setup({ totp: true });
  const j = jar(); await kakao(env, j);
  for (let i = 0; i < LG.TRY_MAX; i++) await post(env, j, "/login/code", { totp: wrong(await code()) });
  assert.match(loc(await post(env, j, "/login/code", { totp: await code() })), /15분/); assert.ok(!(await inside(env, j)));
});

test("비밀번호: 여러 주소에서 나눠 틀려도 10번이면 멈추고, 15분 뒤 다시 된다", async () => {
  const { env } = await setup();
  for (let i = 0; i < LG.TRY_MAX; i++) assert.match(loc(await login(env, jar(), "nope" + i)), /올바르지 않습니다/);
  const j = jar(); assert.match(loc(await login(env, j, "right-pass-1")), /15분/); assert.ok(!(await inside(env, j)));
  const k = jar(); await kakao(env, k); assert.ok(await inside(env, k), "막힌 동안에도 카카오로는 들어온다");
  await D.run(env.DB, "UPDATE ads_limits SET day=? WHERE k LIKE 'login:%'", new Date(Date.now() - 16 * 60 * 1000).toISOString());
  await login(env, j, "right-pass-1"); assert.ok(await inside(env, j));
  for (let i = 0; i < LG.TRY_MAX - 1; i++) await login(env, jar(), "nope"); const f = jar(); await login(env, f, "right-pass-1"); assert.ok(await inside(env, f), "맞게 들어오면 횟수가 지워진다");
});

test("남이 일부러 틀려도, 들어온 적이 있는 브라우저의 본인은 막히지 않는다", async () => {
  const { env } = await setup();
  const me = jar(); await login(env, me, "right-pass-1"); delete me.c.sc_session;
  for (let i = 0; i < LG.TRY_MAX + 3; i++) await login(env, jar(), "nope");
  await login(env, me, "right-pass-1"); assert.ok(await inside(env, me));
  const fake = jar(); fake.c.sc_known = me.c.sc_known.replace(/\..*/, ".AAAA"); assert.match(loc(await login(env, fake, "right-pass-1")), /15분/, "표시를 지어내면 통하지 않는다");
});

test("횟수를 못 세도 로그인은 된다", async () => {
  const { env } = await setup(); await D.run(env.DB, "DROP TABLE ads_limits");
  const j = jar(); await login(env, j, "right-pass-1"); assert.ok(await inside(env, j));
});

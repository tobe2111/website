// 2027-01-02 점검에서 고친 것들. 화면이 아니라 주소로 직접 보낸 요청이 막히는지 본다.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { makeEnv } from "./shim.js";
import { hashPassword, randomDigits } from "../src/crypto.js";
import * as D from "../src/db.js";
import { contentHash } from "../src/esign.js";
import { makeExtToken } from "../src/extsign.js";
import { newApiKey, hashApiKey, KEY_PREFIX } from "../src/apiv1.js";
import { makeResetToken, verifyResetToken, resetMark } from "../src/api.js";
import { makeState } from "../src/kakao.js";

const BASE = "http://localhost";
let env, db, org, member, waiting, boss;
const send = (method, path, { cookie = "", body = null, headers = {} } = {}) => worker.fetch(new Request(BASE + path, { method, redirect: "manual",
  headers: { ...(cookie ? { cookie } : {}), ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}), ...headers },
  ...(body ? { body: new URLSearchParams(body).toString() } : {}) }), env);
const jar = (r) => (r.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
async function login(email) {
  const seed = await send("GET", "/login"), j0 = jar(seed), csrf = /name="_csrf" value="([^"]+)"/.exec(await seed.text())[1];
  const r = await send("POST", "/login", { cookie: j0, body: { _csrf: csrf, email, password: "password1234" } });
  return { cookie: [j0, jar(r)].filter(Boolean).join("; "), csrf };
}
const doc = async (title, extra = {}) => D.createDocument(db, { associationId: org.id, title, body: "본문", contentHash: await contentHash("본문"), createdBy: null, ordered: 0, dueDate: "", ...extra });
const said = (r) => decodeURIComponent(r.headers.get("location") || "");

before(async () => {
  env = makeEnv({}); db = env.DB;
  org = await D.createAssociation(db, { slug: "hd", name: "점검", kind: "merchant" });
  const mk = async (email, role) => { const h = await hashPassword("password1234"); return D.createUser(db, { email, passwordHash: h.hash, salt: h.salt, name: email[0], role, associationId: org.id, phone: "01012345678" }); };
  member = await mk("m@x.kr", "MERCHANT"); waiting = await mk("w@x.kr", "MERCHANT"); boss = await mk("a@x.kr", "ADMIN");
  await D.createBusiness(db, { associationId: org.id, ownerId: waiting.id, name: "대기 가게" });
});

test("회원 전체 대상 문서: 증적 묶음은 관리자만, 완성본은 서명한 뒤에만", async () => {
  const d = await doc("전체"), { cookie } = await login("m@x.kr"), a = await login("a@x.kr");
  assert.equal((await send("GET", `/t/hd/documents/${d.id}/paper`, { cookie })).status, 404);
  assert.equal((await send("GET", `/t/hd/documents/${d.id}/evidence`, { cookie })).status, 404);
  assert.equal((await send("GET", `/t/hd/documents/${d.id}/evidence`, { cookie: a.cookie })).status, 200);
  await D.createSignature(db, { documentId: d.id, userId: member.id, signerName: "m", signatureImage: "", contentHash: d.content_hash, ip: "", userAgent: "", verifyCode: "VC1", recordHash: "r", signedAt: new Date().toISOString(), prevHash: "", sealVer: 1, verifyLevel: "password", fieldsHash: "" });
  assert.equal((await send("GET", `/t/hd/documents/${d.id}/paper`, { cookie })).status, 200);
  assert.equal((await send("GET", `/t/hd/documents/${d.id}/evidence`, { cookie })).status, 404);
});

test("이름이 적힌 서명자는 자기 계약의 완성본과 묶음을 그대로 받는다", async () => {
  const d = await doc("지정"); await D.createSignatureRequests(db, d.id, [member.id]);
  const { cookie } = await login("m@x.kr");
  for (const p of ["paper", "evidence"]) assert.equal((await send("GET", `/t/hd/documents/${d.id}/${p}`, { cookie })).status, 200, p);
});

test("바깥 서명자: 서명하기 전에는 증적 묶음을 내주지 않는다", async () => {
  const d = await doc("바깥"), e = await D.addExternalSigner(db, { documentId: d.id, name: "상대", email: "x@y.kr", signOrder: 1 });
  const t = encodeURIComponent(await makeExtToken(env.SESSION_SECRET, e.id, d.id));
  assert.equal((await send("GET", `/esign/${t}`)).status, 200);
  assert.equal((await send("GET", `/esign/${t}/evidence`)).status, 404);
});

test("바깥 서명자: 앞 순번을 기다리는 화면도 열린다", async () => {
  const d = await doc("순차", { ordered: 1 });
  await D.addExternalSigner(db, { documentId: d.id, name: "먼저", email: "p@y.kr", signOrder: 1 });
  const e = await D.addExternalSigner(db, { documentId: d.id, name: "나중", email: "q@y.kr", signOrder: 2 });
  const r = await send("GET", `/esign/${encodeURIComponent(await makeExtToken(env.SESSION_SECRET, e.id, d.id))}`);
  assert.equal(r.status, 200); assert.match(await r.text(), /앞 순번의 서명이 끝나면/);
});

test("초안은 이름이 적혀 있어도 서명할 수 없다", async () => {
  const d = await doc("초안", { draft: 1 }); await D.createSignatureRequests(db, d.id, [member.id]);
  assert.equal(await D.canReceiveSign(db, d.id, member.id, "MERCHANT"), false);
  const { cookie, csrf } = await login("m@x.kr");
  await send("POST", `/t/hd/sign/${d.id}`, { cookie, body: { _csrf: csrf, consent: "1", signature: "data:image/png;base64,iVBORw0KGgo=" } });
  assert.equal(await D.hasSigned(db, d.id, member.id), false);
});

test("가입 승인을 기다리는 사람은 회원 전체 문서에 서명하거나 투표할 수 없고, 승인되면 된다", async () => {
  const d = await doc("전체 2");
  const listed = async () => (await D.listDocumentsToSign(db, org.id, waiting.id, "MERCHANT")).some((x) => x.id === d.id);
  assert.equal(await D.canReceiveSign(db, d.id, waiting.id, "MERCHANT"), false); assert.equal(await listed(), false);
  assert.equal(await D.canReceiveSign(db, d.id, member.id, "MERCHANT"), true);
  await D.run(db, "INSERT INTO polls (association_id, title) VALUES (?, '안건')", org.id);
  const p = await D.first(db, "SELECT id FROM polls WHERE association_id=?", org.id), { cookie, csrf } = await login("w@x.kr");
  const vote = () => send("POST", `/t/hd/polls/${p.id}/vote`, { cookie, body: { _csrf: csrf, choice: "yes" } });
  assert.match(said(await vote()), /가입 승인/);
  await D.run(db, "UPDATE businesses SET status='approved' WHERE owner_id=?", waiting.id);
  assert.equal(await D.canReceiveSign(db, d.id, waiting.id, "MERCHANT"), true); assert.equal(await listed(), true);
  assert.doesNotMatch(said(await vote()), /가입 승인/);
  await D.run(db, "UPDATE businesses SET status='pending' WHERE owner_id=?", waiting.id);
});

test("임원 글에는 임원만 댓글을 단다", async () => {
  await D.run(db, "INSERT INTO posts (association_id, author_id, title, body, audience) VALUES (?,?,'임원','비밀','officer')", org.id, boss.id);
  const p = await D.first(db, "SELECT id FROM posts WHERE association_id=? AND audience='officer'", org.id);
  const n = async () => (await D.first(db, "SELECT COUNT(*) AS n FROM comments WHERE post_id=?", p.id)).n;
  const m = await login("m@x.kr"), a = await login("a@x.kr");
  await send("POST", `/t/hd/board/${p.id}/comment`, { cookie: m.cookie, body: { _csrf: m.csrf, body: "엿보기" } }); assert.equal(await n(), 0);
  await send("POST", `/t/hd/board/${p.id}/comment`, { cookie: a.cookie, body: { _csrf: a.csrf, body: "네" } }); assert.equal(await n(), 1);
});

test("번호를 바꾸면 본인확인 표시가 내려가고, 같은 번호를 다시 저장하면 그대로다", async () => {
  await D.setUserVerified(db, member.id, "otp");
  const m = await login("m@x.kr"), put = (phone) => send("POST", "/account/phone", { cookie: m.cookie, body: { _csrf: m.csrf, phone } });
  await put("010-1234-5678"); assert.ok((await D.getUserById(db, member.id)).verified_at);
  await put("010-9999-8888"); assert.equal((await D.getUserById(db, member.id)).verified_at, "");
});

test("비밀번호 재설정 링크는 한 번만 쓴다", async () => {
  const u = await D.getUserByEmail(db, "m@x.kr"), t = await makeResetToken(env.SESSION_SECRET, "m@x.kr", u.password_hash);
  assert.equal(await verifyResetToken(env.SESSION_SECRET, t, resetMark(db)), "m@x.kr");
  const h = await hashPassword("password1234"); await D.updateUserPassword(db, u.id, h.hash, h.salt);
  assert.equal(await verifyResetToken(env.SESSION_SECRET, t, resetMark(db)), null);
});

test("켜져 있는 2단계 인증은 코드 없이 꺼지지 않는다", async () => {
  const m = await login("m@x.kr"); await D.setUserTotp(db, member.id, "ABCDEFGH", 1);
  await send("POST", "/account/2fa/setup", { cookie: m.cookie, body: { _csrf: m.csrf } });
  const u = await D.getUserById(db, member.id); assert.equal(u.totp_enabled, 1); assert.equal(u.totp_secret, "ABCDEFGH");
  await D.setUserTotp(db, member.id, "", 0);
});

test("카카오 연결은 연결을 누른 사람의 브라우저에서만 끝난다", async () => {
  env.KAKAO_REST_KEY = env.KAKAO_REST_KEY || "k"; const old = globalThis.fetch;
  globalThis.fetch = async (u) => new Response(JSON.stringify(String(u).includes("token") ? { access_token: "t" } : { id: 777, kakao_account: {} }), { headers: { "content-type": "application/json" } });
  try {
    const state = await makeState(env.SESSION_SECRET, { base: "", next: "", uid: member.id });
    const go = (cookie) => send("GET", `/auth/kakao/callback?code=c&state=${encodeURIComponent(state)}`, { cookie });
    const { kakaoReady } = await import("../src/kakao.js"); if (!kakaoReady(env)) return;
    assert.match(said(await go("")), /연결을 시작한 계정/); assert.ok(!(await D.getUserById(db, member.id)).kakao_id);
    assert.doesNotMatch(said(await go((await login("m@x.kr")).cookie)), /연결을 시작한 계정/); assert.ok((await D.getUserById(db, member.id)).kakao_id);
  } finally { globalThis.fetch = old; }
});

test("API: 서명자 20명 상한과 다시 알리기 6시간 간격", async () => {
  const k = newApiKey(); await D.createApiKey(db, { associationId: org.id, name: "t", keyHash: await hashApiKey(k), prefix: k.slice(0, KEY_PREFIX.length + 4) });
  const d = await doc("API"), call = (path, b) => worker.fetch(new Request(`${BASE}/api/v1${path}`, { method: "POST", headers: { authorization: `Bearer ${k}`, "content-type": "application/json" }, body: JSON.stringify(b || {}) }), env);
  for (let i = 1; i <= 20; i++) await D.addExternalSigner(db, { documentId: d.id, name: `s${i}`, email: `s${i}@y.kr`, signOrder: i });
  assert.equal((await call(`/documents/${d.id}/signers`, { name: "스물하나", email: "z@y.kr", send: false })).status, 409);
  await D.markReminded(db, d.id);
  assert.equal((await call(`/documents/${d.id}/remind`)).status, 429);
});

test("점검용 주소는 운영사만 본다", async () => { const r = await send("GET", "/api/powerlink/daum-diag"); assert.ok(r.status >= 300 && r.status < 400); });

test("인증번호는 여섯 자리이고 고르게 나온다", () => {
  const seen = new Set(); for (let i = 0; i < 2000; i++) { const c = randomDigits(6); assert.match(c, /^[1-9]\d{5}$/); seen.add(c); } assert.ok(seen.size > 1900);
});

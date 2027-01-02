// 2027-01-02 점검에서 고친 것: 광고 전용 로그인의 범위, 서명 전 완성본, 화면을 연 뒤 바뀐 계약
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import worker from "../src/index.js";
import * as D from "../src/db.js";
import { contentHash, docVersion } from "../src/esign.js";
import { makeExtToken } from "../src/extsign.js";
import { scopeOk } from "../src/adminBridge.js";
import { fieldBox } from "../src/paper.js";

const B = "http://localhost", PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
let env, db, a, doc, s1, s2, t1, t2;
before(async () => {
  env = makeEnv(); db = env.DB;
  const c = await D.createAssociation(db, { slug: "g", name: "시험 조직" }); a = c && c.id ? c : await D.getAssociationBySlug(db, "g");
  const { hashPassword } = await import("../src/crypto.js"), h = await hashPassword("admin1234");
  await D.createUser(db, { email: "ad@example.com", passwordHash: h.hash, salt: h.salt, name: "관리자", role: "ADMIN", associationId: a.id });
  doc = await D.createDocument(db, { associationId: a.id, title: "시험 계약", body: "제1조 처음 내용", contentHash: await contentHash("제1조 처음 내용"), createdBy: null });
  s1 = await D.addExternalSigner(db, { documentId: doc.id, name: "김갑", email: "a@example.com", signOrder: 1 });
  s2 = await D.addExternalSigner(db, { documentId: doc.id, name: "이을", email: "b@example.com", signOrder: 2 });
  t1 = await makeExtToken(env.SESSION_SECRET, s1.id, doc.id); t2 = await makeExtToken(env.SESSION_SECRET, s2.id, doc.id);
});
const get = (p) => worker.fetch(new Request(B + p, { redirect: "manual" }), env);
async function open(token) {
  const r = await get(`/esign/${token}`), h = await r.text();
  return { h, cookie: (r.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; "), csrf: (/name="_csrf" value="([^"]+)"/.exec(h) || [])[1], ver: (/name="doc_version" value="([0-9a-f]{64})"/.exec(h) || [])[1] };
}
const sign = (token, p, name) => worker.fetch(new Request(`${B}/esign/${token}`, { method: "POST", redirect: "manual", headers: { cookie: p.cookie, origin: B, "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams({ _csrf: p.csrf, consent: "1", signature: PNG, signer_name: name, doc_version: p.ver }).toString() }), env);

test("광고 전용 로그인으로는 자동 실행 연동 키를 만들 수 없고, 다른 광고 화면은 그대로 된다", () => {
  assert.equal(scopeOk("POST", "/super/ads/sync-token"), false);
  assert.equal(scopeOk("POST", "/super/ads/sync-token/"), false);
  for (const p of ["/super/ads", "/super/ads/run", "/super/ads/client/123", "/super/gads/run"]) assert.equal(scopeOk("POST", p), true, p);
});

test("화면을 연 뒤 계약이 바뀌면 그 서명은 받지 않고, 다시 열어 서명하면 된다", async () => {
  const old = await open(t1);
  assert.ok(old.ver, "서명 화면이 지문을 함께 보낸다");
  await D.updateDocument(db, doc.id, { title: "시험 계약", body: "제1조 몰래 바꾼 내용", contentHash: await contentHash("제1조 몰래 바꾼 내용"), dueDate: "", ordered: 0 });
  assert.equal((await sign(t1, old, "김갑")).status, 303);
  assert.equal(await D.hasSignedExt(db, doc.id, s1.id), false, "옛 화면의 서명은 남지 않는다");
  await sign(t1, await open(t1), "김갑");
  assert.equal(!!(await D.hasSignedExt(db, doc.id, s1.id)), true, "새 화면의 서명은 남는다");
});

test("서명이 하나라도 있으면 본문이 바뀌지 않는다", async () => {
  await D.updateDocument(db, doc.id, { title: "x", body: "y", contentHash: "z", dueDate: "", ordered: 0 });
  assert.equal((await D.getDocument(db, doc.id)).body, "제1조 몰래 바꾼 내용");
});

test("서명하기 전에는 완성본 주소가 서명 화면으로 돌아가고, 서명한 분에게는 열린다", async () => {
  const r = await get(`/esign/${t2}/paper`);
  assert.equal(r.status, 303); assert.match(r.headers.get("location"), /^\/esign\//); assert.doesNotMatch(r.headers.get("location"), /paper/);
  assert.equal((await get(`/esign/${t1}/paper`)).status, 200);
});

test("남이 올린 서류는 주소 없이 '첨부됨' 으로만 보인다", () => {
  const f = { id: 1, kind: "file", page: 0, x: 0, y: 0, w: .2, h: .04, assignee: -9 };
  assert.match(fieldBox(f, { val: { value: "통장사본.jpg", imageUrl: "/media/k.jpg" } }), /href="\/media\/k\.jpg"/);
  const hidden = fieldBox(f, { val: { value: "통장사본.jpg", imageUrl: "" } });
  assert.match(hidden, /첨부됨/); assert.doesNotMatch(hidden, /href|통장사본/);
});

test("계약 지문은 칸을 옮기면 달라지고, 다른 분이 값을 채워도 그대로다", async () => {
  const d = { content_hash: "h", title: "t" }, f = { id: 1, kind: "text", label: "금액", page: 0, x: .1, y: .1, w: .2, h: .03, assignee: 0, required: 1 };
  assert.notEqual(await docVersion(d, [f]), await docVersion(d, [{ ...f, y: .5 }]));
  assert.equal(await docVersion(d, [f]), await docVersion(d, [{ ...f, value: "100", image: "k" }]));
});

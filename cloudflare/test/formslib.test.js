// 계약서 양식 라이브러리 (formsLib.js · public/js/esign-forms/) — 파일 정합성과 '양식으로 계약 만들기'
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import worker from "../src/index.js";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import { newApiKey, hashApiKey, KEY_PREFIX } from "../src/apiv1.js";
import { hashPassword } from "../src/crypto.js";
import { extractVars, isLibId, normalizeTemplate } from "../src/templates.js";
import { libById, libIndex } from "../src/formsLib.js";

const DIR = new URL("../public/js/esign-forms/", import.meta.url);
const INDEX = JSON.parse(readFileSync(new URL("index.json", DIR), "utf8"));
const BASE = "http://localhost";
let env, db, key;

before(async () => {
  env = makeEnv(); db = env.DB;
  const a = await D.createAssociation(db, { slug: "e", name: "전자계약 고객", kind: "esign" });
  const h = await hashPassword("admin1234"); // 계정이 하나도 없으면 첫 설정 화면(/setup)으로 보낸다
  await D.createUser(db, { email: "ad@x.kr", passwordHash: h.hash, salt: h.salt, name: "관리자", role: "ADMIN", associationId: a.id });
  key = newApiKey();
  await D.createApiKey(db, { associationId: a.id, name: "키", prefix: key.slice(0, KEY_PREFIX.length + 6), keyHash: await hashApiKey(key), webhookUrl: "", webhookSecret: "w" });
});

test("목록과 양식 파일이 하나도 빠짐없이 짝이 맞는다", () => {
  const files = readdirSync(DIR).filter((f) => f !== "index.json");
  assert.equal(INDEX.count, INDEX.items.length);
  assert.ok(INDEX.items.length >= 470, "양식 470종 이상");
  assert.equal(files.length, INDEX.items.length);
  assert.equal(new Set(INDEX.items.map((i) => i.id)).size, INDEX.items.length, "아이디가 겹치면 안 됨");
  for (const it of INDEX.items) assert.ok(files.includes(it.id + ".json"), it.title);
});

test("아이디는 양식 이름에서 나온다 — 다시 변환해도 ur-team.com 의 링크가 맞는다", () => {
  for (const it of INDEX.items) {
    assert.ok(isLibId(it.id), it.id);
    assert.equal(it.id, "f-" + createHash("sha1").update(it.title).digest("hex").slice(0, 10), it.title);
  }
});

test("모든 양식이 전자계약 본문 규칙을 지킨다 (길이 · 빈칸 이름 · 서명 당사자)", () => {
  for (const it of INDEX.items) {
    const t = JSON.parse(readFileSync(new URL(it.id + ".json", DIR), "utf8"));
    assert.ok(t.body.length > 20 && t.body.length <= 20000, `${it.title} 본문 길이 ${t.body.length}`);
    assert.ok(t.parties.length >= 1 && t.parties.length <= 4, `${it.title} 당사자 ${t.parties}`);
    for (const v of extractVars(t.body)) assert.ok(v.length <= 30 && !/[{}\n]/.test(v), `${it.title} 빈칸 ${v}`);
    assert.match(t.body, /\{\{계약일\}\}/, `${it.title} 계약일 칸`);
  }
});

test("libById: 내장 서식과 같은 모양 · 당사자마다 서명 자리", async () => {
  const t = await libById(env, BASE, "f-239559ed3a");
  assert.equal(t.title, "근로계약서");
  assert.deepEqual(t.parties, ["사용자", "근로자"]);
  const n = normalizeTemplate(t);
  assert.ok(n.builtin, "플랫폼 서식으로 다룬다");
  assert.ok(n.vars.includes("취업장소"));
  assert.ok(n.fields.some((f) => f.kind === "sign" && f.party === 0) && n.fields.some((f) => f.kind === "sign" && f.party === 1));
  assert.equal(await libById(env, BASE, "f-0000000000"), null, "없는 양식");
  assert.equal(await libById(env, BASE, "../../etc"), null, "아이디 모양이 아니면 파일을 읽지 않는다");
  assert.ok((await libIndex(env, BASE)).length >= 470);
});

test("API: 양식 라이브러리로 계약서를 만들고 두 당사자 서명 자리가 놓인다", async () => {
  const r = await worker.fetch(new Request(BASE + "/api/v1/documents", { method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ title: "근로계약", template: "f-239559ed3a", variables: { 취업장소: "서초 본점", 계약일: "2026-12-02" },
      signers: [{ name: "김사장", email: "boss@example.com" }, { name: "이직원", phone: "010-1111-2222" }], send: false }) }), env);
  assert.equal(r.status, 201, await r.clone().text());
  const j = await r.json();
  const doc = await D.getDocument(db, j.document.id);
  assert.match(doc.body, /서초 본점/);
  const fields = await D.listFields(db, doc.id);
  const exts = await D.listExternalSigners(db, doc.id);
  assert.ok(fields.some((f) => f.kind === "sign" && f.assignee === -exts[0].id), "사용자 서명 자리");
  assert.ok(fields.some((f) => f.kind === "sign" && f.assignee === -exts[1].id), "근로자 서명 자리");
});

test("양식 파일은 누구나 받을 수 있는 정적 자산으로 나간다", async () => {
  const r = await worker.fetch(new Request(BASE + "/js/esign-forms/index.json"), env);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).items.length, INDEX.items.length);
});

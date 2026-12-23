// 홈페이지 문의 접수(/api/lead) 시험: 휴대폰은 필수, 이메일은 선택 (2026-12-23 사장님).   실행: node --test ur-team-site/tools/lead-in.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "w-"));
copyFileSync(new URL("../static/_worker.js", import.meta.url), join(dir, "w.mjs"));
const worker = (await import(join(dir, "w.mjs"))).default;
let ip = 0;
async function send(fields) {
  const m = new Map(), kv = { async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); },
    async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; } };
  globalThis.fetch = async () => new Response("{}", { status: 404 });
  const body = new FormData(); for (const [k, v] of Object.entries(fields)) body.append(k, v);
  const r = await worker.fetch(new Request("https://ur-team.com/api/lead", { method: "POST", body, headers: { "cf-connecting-ip": "10.0.0." + ++ip } }), { ADMIN: kv, ASSETS: { fetch: async () => new Response("") } }, { waitUntil() {}, passThroughOnException() {} });
  return { status: r.status, leads: [...m].filter(([k]) => /^lead:\d/.test(k)).map(([, v]) => JSON.parse(v)) };
}
const F = { name: "홍길동", phone: "010-0000-0000", message: "키링 10개" };
test("이메일 없이 휴대폰만 있어도 접수된다", async () => { const r = await send(F); assert.equal(r.status, 200); assert.equal(r.leads.length, 1); assert.equal(r.leads[0].email, undefined); });
test("이메일을 적으면 그대로 저장된다", async () => { const r = await send({ ...F, email: "a@b.co" }); assert.equal(r.leads[0].email, "a@b.co"); });
test("휴대폰이 없거나 너무 짧으면 받지 않는다", async () => { for (const phone of ["", "010"]) { const r = await send({ ...F, phone, email: "a@b.co" }); assert.equal(r.status, 400); assert.equal(r.leads.length, 0); } });
test("잘못 적은 이메일은 문의 내용에 남기고 접수한다", async () => { const r = await send({ ...F, email: "abc" }); assert.equal(r.status, 200); assert.equal(r.leads[0].email, undefined); assert.match(r.leads[0].message, /키링 10개\n\[이메일 확인 필요\] abc/); });

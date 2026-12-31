// 홈페이지 문의 접수(/api/lead) 시험: 휴대폰은 필수, 이메일은 선택 (2026-12-23 사장님).   실행: node --test ur-team-site/tools/lead-in.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, copyFileSync, appendFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "w-"));
copyFileSync(new URL("../static/_worker.js", import.meta.url), join(dir, "w.mjs"));
appendFileSync(join(dir, "w.mjs"), "\nexport { replyDraft };\n");
const { default: worker, replyDraft } = await import(join(dir, "w.mjs"));
let ip = 0;
async function send(fields, broke, env = {}) {
  const m = new Map(), kv = { async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { if (broke && (broke === "all" || /^leadfile:/.test(k))) throw new Error("KV"); m.set(k, String(v)); }, async delete(k) { m.delete(k); },
    async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; } };
  const tg = []; globalThis.fetch = async (u, i = {}) => { if (/api\.telegram\.org/.test(u) && env.TELEGRAM_BOT_TOKEN) { tg.push(JSON.parse(i.body).text); return new Response("{}"); } return new Response("{}", { status: 404 }); };
  const body = new FormData(); for (const [k, v] of Object.entries(fields)) body.append(k, v);
  const r = await worker.fetch(new Request("https://ur-team.com/api/lead", { method: "POST", body, headers: { "cf-connecting-ip": "10.0.0." + ++ip } }), { ...env, ADMIN: kv, ASSETS: { fetch: async () => new Response("") } }, { waitUntil() {}, passThroughOnException() {} });
  return { status: r.status, tg, leads: [...m].filter(([k]) => /^lead:\d/.test(k)).map(([, v]) => JSON.parse(v)) };
}
const F = { name: "홍길동", phone: "010-0000-0000", message: "키링 10개" };
test("이메일 없이 휴대폰만 있어도 접수된다", async () => { const r = await send(F); assert.equal(r.status, 200); assert.equal(r.leads.length, 1); assert.equal(r.leads[0].email, undefined); });
test("이메일을 적으면 그대로 저장된다", async () => { const r = await send({ ...F, email: "a@b.co" }); assert.equal(r.leads[0].email, "a@b.co"); });
test("휴대폰이 없거나 너무 짧으면 받지 않는다", async () => { for (const phone of ["", "010"]) { const r = await send({ ...F, phone, email: "a@b.co" }); assert.equal(r.status, 400); assert.equal(r.leads.length, 0); } });
test("잘못 적은 이메일은 문의 내용에 남기고 접수한다", async () => { const r = await send({ ...F, email: "abc" }); assert.equal(r.status, 200); assert.equal(r.leads[0].email, undefined); assert.match(r.leads[0].message, /키링 10개\n\[이메일 확인 필요\] abc/); });
test("뷰어에서 표시한 그림은 두 번째 파일로 남고, 그림이 아니면 버린다", async () => {
  const jpg = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2])], "marked.jpg", { type: "image/jpeg" }), r = await send({ ...F, shot: jpg });
  assert.equal(r.status, 200); assert.equal(r.leads[0].files.length, 1); assert.equal(r.leads[0].files[0].n, 2); assert.equal(r.leads[0].files[0].shot, 1);
  const bad = await send({ ...F, shot: new File(["<script>"], "a.jpg", { type: "image/jpeg" }) }); assert.equal(bad.status, 200); assert.equal(bad.leads[0].files, undefined);
});
const mb = (n) => new File([new Uint8Array(n * 1048576)], `m${n}.stl`);
test("5MB 가 넘는 파일도 24MB 까지는 문의함에 남는다", async () => { const r = await send({ ...F, attachment: mb(12) }); assert.equal(r.leads[0].file.size, 12 * 1048576); assert.equal(r.leads[0].fileDrop, undefined); });
test("24MB 가 넘거나 저장에 실패하면 파일만 빼고 문의는 남는다", async () => {
  for (const r of [await send({ ...F, attachment: mb(25) }), await send({ ...F, attachment: mb(6) }, true)]) { assert.equal(r.status, 200); assert.equal(r.leads.length, 1); assert.equal(r.leads[0].file, undefined); assert.ok(r.leads[0].fileDrop.size > 5e6); }
});
test("문의함 저장이 막히면 내용을 모두 담은 알림으로 보내고 접수한다. 알림도 못 가면 손님께 오류를 돌려준다", async () => {
  const r = await send({ ...F, email: "a@b.co", attachment: new File(["solid"], "part.stl") }, "all", { TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "1" });
  assert.equal(r.status, 200); assert.equal(r.leads.length, 0); assert.equal(r.tg.length, 1); for (const x of [/저장 실패/, /010-0000-0000/, /a@b\.co/, /키링 10개/, /part\.stl/]) assert.match(r.tg[0], x);
  assert.equal((await send(F, "all")).status, 500);
});
test("파일을 보낸 손님의 답장 초안은 파일을 또 달라고 하지 않는다", () => {
  const L = { name: "홍길동", phone: "010-0000-0000", page: "/3d-printing/", funnel: "quote-gate", message: "[견적 요청] part01 · 1개\n원하는 소재: 레진" };
  const a = replyDraft({ ...L, file: { name: "a.3mf" } }).t, b = replyDraft(L).t;
  assert.match(a, /파일과 내용은 잘 받았어요/); assert.doesNotMatch(a, /올리시면|파일이 없으면|소재별 가격/); assert.match(b, /3D 파일이 있으면/); assert.doesNotMatch(b, /소재별 가격/);
});

// 손님 3D 파일로 견적서 채우기(/api/admin/leadquote) 시험. 실제 JLC 없이 흉내 낸 답으로 확인한다.   실행: node --test ur-team-site/tools/lead-quote.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHmac } from "node:crypto";
import { deflateRawSync } from "node:zlib";
const dir = mkdtempSync(join(tmpdir(), "w-")); copyFileSync(new URL("../static/_worker.js", import.meta.url), join(dir, "w.mjs"));
const worker = (await import(join(dir, "w.mjs"))).default;
const ID = "20261230-aaaaaa", CTX = { waitUntil() {}, passThroughOnException() {} };
const MAT = (id, name, tech, x = {}) => ({ materialAccessId: id, materialName: name, materialTechnicsName: tech, enableFlag: true, materialColorList: [{ materialColorAccessId: "c" + id, materialColor: "Black" }], materialDeliveryVOList: [{ deliveryType: 2, price: 0.1, startPrice: 1, deliveryDate: 72, openFlag: true }], ...x });
function zip(files) { // [[이름, 내용, 눌러 담기]]
  const loc = [], cen = []; let off = 0;
  for (const [name, body, z] of files) { const n = Buffer.isBuffer(name) ? name : Buffer.from(name), raw = Buffer.from(body), d = z ? deflateRawSync(raw) : raw, h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(z ? 8 : 0, 8); h.writeUInt32LE(d.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(z ? 8 : 0, 10); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
    loc.push(h, n, d); cen.push(c, n); off += 30 + n.length + d.length; }
  const cd = Buffer.concat(cen), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16); return Buffer.concat([...loc, cd, e]);
}
const ab = (b) => { b = Buffer.from(b); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); };
let seq = 0;
async function setup({ users, lead = {}, price = () => ({ usd: 10, ship: 20 }), mats } = {}) {
  const run = ++seq, m = new Map(), meta = new Map(), jlc = [];
  const kv = { async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, v instanceof ArrayBuffer ? v : String(v)); }, async delete(k) { m.delete(k); },
    async getWithMetadata(k) { const v = m.get(k); return { value: v ?? null, metadata: meta.get(k) || null }; }, async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; } };
  const env = { ADMIN: kv, ADMIN_PASSWORD: "pw-for-test-only", SESSION_SECRET: "s".repeat(32), JLC_APP_ID: "a", JLC_ACCESS_KEY: "b", JLC_SECRET_KEY: "c", ASSETS: { fetch: async () => new Response("") } };
  m.set("lead:" + ID, JSON.stringify({ status: "new", at: Date.now(), name: "김샘플", phone: "010-0000-0001", message: "3D프린팅 문의", ...lead }));
  m.set("admin:quote", JSON.stringify({ on: true, margin: 1.5, customs: 18, ship: 25, min: 10000, fx: 1400, fxPad: 2 }));
  const file = (n, name, body) => { const k = "leadfile:" + ID + (n > 1 ? "-" + n : ""); m.set(k, ab(body)); meta.set(k, { name }); };
  if (users) m.set("admin:users", JSON.stringify({ list: users })); let up = 0;
  globalThis.fetch = async (u, i = {}) => { u = String(u); const R = (data) => new Response(JSON.stringify({ code: 200, data }));
    if (/\/tdp\/api\/upload/.test(u)) { const f = i.body.get("file"); const id = String(run * 1e7 + ++up); jlc.push({ up: f.name, size: f.size, id }); return new Response(JSON.stringify({ code: 200, message: id, data: null })); }
    const b = i.body ? JSON.parse(i.body) : {}; if (/file\/result/.test(u)) return R({ finishFlag: true, fileName: "model.stl", modelAccessId: "m", threeDimensionsMaterials: mats || [MAT("1", "9600 Resin", "SLA"), MAT("2", "8228 Resin", "SLA", { materialDeliveryVOList: [{ deliveryType: 2, price: 0.01, startPrice: 0.5, deliveryDate: 96, openFlag: true }] }), MAT("3", "ABS", "FDM"), MAT("4", "PA12-HP Nylon", "MJF"), MAT("5", "TC4", "SLM", { enableFlag: false }), MAT("6", "PLA-Basic", "FDM")] });
    if (/calculate/.test(u)) { const p = price(b); jlc.push({ price: b.fileAccessId, n: b.itemCount, mat: b.materialAccessId }); return p ? R({ tdpTotalMoney: p.usd, expressDetailResults: [{ expressName: "DHL", expressDate: "3-5 days", shippingMoney: p.ship, support: true, taxIncluded: !!p.tax, taxIncludedMoney: p.tax || 0 }] }) : new Response(JSON.stringify({ code: 500, message: "no" })); }
    return new Response("{}"); };
// 로그인한 쿠키 (lead-mail.test.mjs 와 같은 방식). uid 를 주면 직원 계정
  const V = "f8bb9edb9e0af3e522ddf94c4c7f7d811cdb93e5ad49911dea57b8e4a5e1301c", exp = String(Date.now() + 1e7), ck = (uid) => `ut_admin=${exp}.${uid ? uid + "." : ""}${createHmac("sha256", Buffer.from(V, "hex")).update("admin|" + exp + (uid ? "|" + uid : "")).digest("base64url")}`;
  return { m, jlc, file, post: (body, uid) => worker.fetch(new Request("https://ur-team.com/api/admin/leadquote", { method: "POST", body: JSON.stringify({ id: ID, ...body }), headers: { ...(uid === null ? {} : { cookie: ck(uid) }), "content-type": "application/json", origin: "https://ur-team.com" } }), env, CTX), get: (p) => worker.fetch(new Request("https://ur-team.com" + p, { headers: { cookie: ck() } }), env, CTX) };
}
const J = async (r) => (await r).json();

test("소재: 레진 · 나일론만 나오고 FDM 은 아예 돌려주지 않는다. 손님 파일 이름은 JLC 로 보내지 않는다", async () => {
  const w = await setup(); w.file(1, "김샘플_시제품.stl", "solid x");
  const j = await J(w.post({ op: "up", n: 1 })); assert.equal(j.done, true); assert.deepEqual([...new Set(j.mats.map((x) => x.kind))].sort(), ["nylon", "resin"]);
  assert.equal(j.mats.filter((x) => x.kind === "resin")[0].mat, "2"); assert.ok(!/ABS$|PLA|9600|8228/.test(j.mats.map((x) => x.name).join()));
  assert.equal(w.jlc[0].up, "model.stl"); await w.post({ op: "up", n: 1 }); assert.equal(w.jlc.filter((x) => x.up).length, 1); });

test("소재 순서: 색을 고를 수 없는 소재는 싸도 맨 뒤, 이름과 색이 같으면 B형", async () => {
  const R = (id, name, col, p) => MAT(id, name, "SLA", { materialColorList: [{ materialColorAccessId: "c", materialColor: col }], materialDeliveryVOList: [{ deliveryType: 2, price: p, startPrice: p, deliveryDate: 72, openFlag: true }] });
  const w = await setup({ mats: [R("1", "Any Resin", "Random", .01), R("2", "Black Resin", "Black", .3), R("3", "JLC Black Resin", "Black", .5), R("4", "9600 Resin", "Natural White", .4)] }); w.file(1, "a.stl", "x");
  const j = await J(w.post({ op: "up", n: 1 })); assert.deepEqual(j.mats.map((x) => x.mat), ["2", "4", "3", "1"]); assert.deepEqual(j.mats.filter((x) => /검정/.test(x.name)).map((x) => x.name), ["검정 레진", "검정 레진 (B형)"]); assert.ok(!/[A-Za-z]{4}/.test(j.mats.map((x) => x.cn).join())); });

test("금액 한 줄은 손님 즉시 견적과 같은 공식: (원가 + 배송) × 관부가세 × 환율 × 마진", async () => {
  const w = await setup(); w.file(1, "a.stl", "x"); await w.post({ op: "up", n: 1 });
  const j = await J(w.post({ op: "price", lines: [{ n: 1, mat: "1", color: "c1", qty: 1 }] })); assert.equal(j.lines[0].unit, Math.ceil(30 * 1.18 * 1400 * 1.02 * 1.5 / 100) * 100); assert.equal(j.days, "8~13"); });

test("여러 파일이면 국제 배송비는 한 번만 들어가고, 관세는 줄마다 들어간다. 최소 금액은 전체에 한 번", async () => {
  const w = await setup({ price: () => ({ usd: 10, ship: 24, tax: 4 }) }); w.file(1, "a.stl", "x"); w.file(2, "b.stl", "y"); await w.post({ op: "up", n: 1 }); await w.post({ op: "up", n: 2 });
  const L = [1, 2].map((n) => ({ n, mat: "1", color: "c1", qty: 1 })), j = await J(w.post({ op: "price", lines: L })), one = Math.ceil((10 + 24 / 2 + 4) * 1400 * 1.02 * 1.5 / 100) * 100; assert.deepEqual(j.lines.map((x) => x.unit), [one, one]);
  const v = await setup({ price: () => ({ usd: .5, ship: 1 }) }); v.file(1, "a.stl", "x"); await v.post({ op: "up", n: 1 }); const k = await J(v.post({ op: "price", lines: [{ n: 1, mat: "1", color: "c1", qty: 4 }] })); assert.equal(k.lines[0].unit * 4, 10000); });

test("가격을 못 받은 줄은 표시하고, 나머지만 채운다. 올리지 않은 파일 번호로는 값을 묻지 않는다", async () => {
  const w = await setup({ price: (b) => (b.materialAccessId === "2" ? null : { usd: 10, ship: 20 }) }); w.file(1, "a.stl", "x"); w.file(2, "b.stl", "y"); await w.post({ op: "up", n: 1 }); await w.post({ op: "up", n: 2 });
  const j = await J(w.post({ op: "price", lines: [{ n: 1, mat: "1", qty: 1 }, { n: 2, mat: "2", qty: 1 }, { n: 7, mat: "1", qty: 1 }] })); assert.ok(j.lines[0].unit > 0); assert.equal(j.lines[1].fail, 1); assert.equal(j.lines[2].fail, 1); });

test("zip: 안의 모델만 보여 주고, 하나씩 꺼내 받고 올린다. 한글 이름도 읽는다", async () => {
  const w = await setup(), eu = Buffer.from([0xc4, 0xc9, 0xc0, 0xcc, 0xbd, 0xba, 0x2e, 0x73, 0x74, 0x6c]); w.file(51, "묶음.zip", zip([["읽어 주세요.txt", "hi"], ["__MACOSX/._a.stl", "no"], ["parts/a.stl", "solid a", true], [eu, "solid b"]]));
  const j = await J(w.post({ op: "zip", n: 51 })); assert.deepEqual(j.files.map((x) => x.name), ["a.stl", "케이스.stl"]);
  const r = await w.get(`/api/admin/lead-file?id=${ID}&n=51&e=0`); assert.equal(await r.text(), "solid a"); assert.match(r.headers.get("content-disposition"), /^attachment/); assert.equal((await w.get(`/api/admin/lead-file?id=${ID}&n=51&e=9`)).status, 404);
  await w.post({ op: "up", n: 51, e: 1 }); assert.equal(w.jlc[0].size, 7); });

test("권한: 로그인 없이는 안 되고, 3D 담당 직원은 3D 문의만. 큰 파일 · 모르는 파일은 올리지 않는다", async () => {
  const staff = [{ id: "staff3d", perms: ["p3"] }], w = await setup({ users: staff, lead: { cat: "mkt" } }); w.file(1, "a.stl", "x"); assert.equal((await w.post({ op: "up", n: 1 }, null)).status, 401); assert.equal((await w.post({ op: "up", n: 1 }, "staff3d")).status, 403); assert.equal(w.jlc.length, 0);
  const v = await setup({ users: staff }); v.file(1, "a.pdf", "x"); assert.equal((await J(v.post({ op: "up", n: 1 }, "staff3d"))).error, "ext"); v.file(2, "b.stl", new Uint8Array(31 * 1048576)); assert.equal((await J(v.post({ op: "up", n: 2 }))).error, "big"); assert.equal((await J(v.post({ op: "up", n: 3 }))).error, "file"); assert.equal(v.jlc.length, 0); });

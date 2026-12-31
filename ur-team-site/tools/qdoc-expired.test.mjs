// 유효 기간이 지난 견적서(/q/…)에서 '새 견적 받기' 시험.   실행: node --test ur-team-site/tools/qdoc-expired.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "w-"));
copyFileSync(new URL("../static/_worker.js", import.meta.url), join(dir, "w.mjs"));
const worker = (await import(join(dir, "w.mjs"))).default, ID = "abcdefghijklmnop1234", DAY = 86400e3;
let ip = 0;
function box(ago, more = {}) {
  const m = new Map(), kv = { async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); },
    async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; } };
  globalThis.fetch = async () => new Response("{}", { status: 404 });
  m.set("lead:L1", JSON.stringify({ status: "quoted", at: 1, name: "홍길동", phone: "010-0000-0000", email: "a@b.co", page: "/3d-printing/" }));
  m.set("qdoc:" + ID, JSON.stringify({ no: "Q-1", at: Date.now() - ago * DAY, validDays: 7, customer: "홍길동", lead: "L1", items: [{ name: "케이스 · 흰색 레진", qty: 2, price: 10000 }], ...more }));
  const go = (path, body) => worker.fetch(new Request("https://ur-team.com/q/" + ID + path, { method: body ? "POST" : "GET", body, redirect: "manual", headers: { "cf-connecting-ip": "10.1.0." + ++ip } }), { ADMIN: kv, ASSETS: { fetch: async () => new Response("") } }, { waitUntil() {}, passThroughOnException() {} });
  return { go, leads: () => [...m].filter(([k]) => /^lead:\d/.test(k)).map(([, v]) => JSON.parse(v)) };
}
const form = (o) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.append(k, v); return f; };
test("기간이 남은 견적서에는 '새 견적 받기'가 없고, 요청해도 만들지 않는다", async () => {
  const b = box(1), t = await (await b.go("")).text(); assert.doesNotMatch(t, /새 견적 받기/); assert.match(t, /이 견적으로 주문 확정/);
  await b.go("/again", form({ memo: "" })); assert.equal(b.leads().length, 0); });
test("기간이 지나면 단추가 보이고, 누르면 연락처가 붙은 새 문의가 한 건 생긴다", async () => {
  const b = box(8), t = await (await b.go("")).text(); assert.match(t, /새 견적 받기/); assert.doesNotMatch(t, /주문 확정<\/button>/);
  const r = await b.go("/again", form({ memo: "수량 20개로" })); assert.equal(r.status, 303);
  await b.go("/again", form({ memo: "" }));
  const L = b.leads(); assert.equal(L.length, 1); assert.equal(L[0].phone, "010-0000-0000"); assert.equal(L[0].status, "new"); assert.match(L[0].message, /새 견적 요청[\s\S]*케이스 · 흰색 레진 × 2[\s\S]*수량 20개로/);
  const after = await (await b.go("")).text(); assert.match(after, /새 견적 요청을 받았습니다/); assert.doesNotMatch(after, /<button type="submit">새 견적 받기/); });
test("확정한 견적은 기간이 지나도 예전처럼 '같은 걸로 다시 주문'", async () => {
  const b = box(30, { acceptedAt: 1 }), t = await (await b.go("")).text(); assert.match(t, /같은 걸로 다시 주문/); assert.doesNotMatch(t, /유효 기간이 지났습니다/);
  await b.go("/again", form({ qty: "50개" })); assert.match(b.leads()[0].message, /같은 걸로 다시 주문\][\s\S]*50개/); });
// ── 2026-12-27 새 결제 화면 ──
const BIZ = { name: "유어상사", no: "123-45-67891", email: "tax@example.com", tax: "1" };
async function bx(ago, more, bank, toss) { // 카드 결제 열쇠 · 입금 안내까지 넣어 보는 상자
  const m = new Map(), kv = { async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list() { return { keys: [], list_complete: true }; } };
  globalThis.fetch = async () => new Response("{}", { status: 404 });
  if (bank) m.set("admin:bank", bank);
  m.set("qdoc:" + ID, JSON.stringify({ no: "Q-1", at: Date.now() - ago * DAY, validDays: 7, customer: "</script><b>x", items: [{ name: "케이스", qty: 2, price: 10000 }], ...more }));
  const go = (path, body) => worker.fetch(new Request("https://ur-team.com/q/" + ID + path, { method: body ? "POST" : "GET", body, redirect: "manual", headers: { "cf-connecting-ip": "10.2.0." + ++ip } }), { ADMIN: kv, ASSETS: { fetch: async () => new Response("") }, ...(toss ? { TOSS_CLIENT_KEY: "test_ck_x", TOSS_SECRET_KEY: "test_sk_x" } : {}) }, { waitUntil() {}, passThroughOnException() {} });
  return { go, q: () => JSON.parse(m.get("qdoc:" + ID)) }; }
test("결제 전: 금액 · 카드 · 계좌이체 · A4 서류가 있고, 고치고 싶은 점 단추는 없다", async () => {
  const t = await (await (await bx(1, {}, "", true)).go("")).text();
  assert.match(t, /22,000원 결제하기/); assert.match(t, /계좌이체/); assert.match(t, /class="pr"/); assert.doesNotMatch(t, /고치고 싶은|추가 문의/);
  assert.equal((t.match(/<\/script>/g) || []).length, 2); assert.doesNotMatch(t, /undefined|NaN|\[object/); });
test("계좌이체 주문: 은행 · 계좌번호 · 예금주를 나눠 보이고, 확정 전에는 계좌를 보이지 않는다", async () => {
  const b = await bx(1, {}, "000-11-2223334 가나뱅크 유어팀(홍길동)", true);
  assert.doesNotMatch(await (await b.go("")).text(), /000-11-2223334/);
  await b.go("/accept", form({})); assert.ok(b.q().acceptedAt);
  const t = await (await b.go("")).text(); assert.match(t, /data-cp="000-11-2223334"/); assert.match(t, />가나뱅크</); assert.match(t, />유어팀\(홍길동\)</); assert.match(t, /data-cp="22000"/); assert.match(t, /카드로 결제할게요/); });
test("입금 안내를 못 나누면 적은 글을 그대로 보인다", async () => {
  const t = await (await (await bx(1, { acceptedAt: 1 }, "국민 111-222-333444 또는 신한 555-666-777888")).go("")).text(); assert.match(t, /class="raw">국민 111-222-333444 또는/);
  const u = await (await (await bx(1, { acceptedAt: 1 }, "국민은행 000-00-0000-000 (예금주 유어팀) · 입금자명은 견적 번호로 적어 주시면 빨라요")).go("")).text(); assert.match(u, /class="raw">국민은행/); });
test("계좌이체 + 세금계산서: 번호가 틀리면 확정하지 않고, 맞으면 저장하고 확정한다", async () => {
  const b = await bx(1, {}, "", true), r = await b.go("/accept", form({ ...BIZ, no: "111-11-11111" })); assert.match(r.headers.get("location"), /taxerr=/); assert.ok(!b.q().acceptedAt);
  await b.go("/accept", form(BIZ)); assert.ok(b.q().acceptedAt); assert.equal(b.q().biz.name, "유어상사"); assert.equal(b.q().biz.tax, true); });
test("결제 완료 화면", async () => {
  const t = await (await (await bx(1, { acceptedAt: 1, paidAt: Date.now(), payment: { method: "카드", receipt: "https://r.example/x" } }, "", true)).go("")).text(); assert.match(t, /결제가 끝났어요/); assert.match(t, /r\.example/); assert.doesNotMatch(t, /id="pay"/); });
// 화면 사진을 찍어 볼 때: QDOC_OUT=<폴더> node --test … → 상태별 화면을 HTML 로 남긴다 (손님 정보는 모두 가짜)
test("상태별 화면을 파일로 남기기", { skip: !process.env.QDOC_OUT }, async () => {
  const { writeFileSync } = await import("node:fs"), BANK = "가나뱅크 000-11-2223334 유어팀(홍길동)", one = { customer: "김유어", items: [{ name: "3D 모델링 및 프린팅", qty: 1, price: 159500 }] };
  const biz = { name: "유어상사", no: "1234567891", ceo: "김유어", who: "구매팀", email: "tax@example.com", tax: true, at: 1 }, geo = { s: [42, 30.5, 18], v: 9, g: 12.4, open: 0 };
  const S = { open: [one, 1], many: [{ ...one, biz, vatIncluded: true, auto: 1, memo: "견적 비교에서 바로 만든 주문서입니다.\n결제 뒤 파일을 검토해 출력 가능 여부와 금액을 확인합니다. 금액이 달라지면 제작 전에 먼저 연락드리고, 원치 않으시면 전액 환불해 드립니다.", pcheck: [{ item: "케이스", geo, fab: 1 }], items: [{ name: "케이스 아래쪽 하우징 · 흰색 레진 (10개 · 빠른 제작)", qty: 1, price: 1234000 }, { name: "국내 배송비 (택배)", qty: 1, price: 3500 }] }, 1], bank: [{ ...one, acceptedAt: Date.now() }, 1], paid: [{ ...one, acceptedAt: 1, paidAt: Date.now(), payment: { method: "카드", receipt: "https://r.example/x" } }, 1], old: [one, 9] };
  for (const [k, [m, ago]] of Object.entries(S)) writeFileSync(join(process.env.QDOC_OUT, k + ".html"), await (await (await bx(ago, m, BANK, true)).go("")).text()); });
test("3D 견적서에만 재제작 기준 한 줄이 나오고, 기간이 지났거나 3D 가 아니면 안 나온다", async () => {
  const t = await (await box(1).go("")).text(); assert.match(t, /href="\/refund\/#p3"/); if (process.env.QDOC_OUT) (await import("node:fs")).writeFileSync(process.env.QDOC_OUT + "/g3.html", t);
  assert.doesNotMatch(await (await box(8).go("")).text(), /refund\/#p3/); assert.doesNotMatch(await (await (await bx(1, {}, "", true)).go("")).text(), /refund\/#p3/); });

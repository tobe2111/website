// 3D 모델 소개 페이지 · 사이트맵 시험 (바깥 사이트 흉내).   실행: node --test ur-team-site/tools/model-page.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "w-"));
copyFileSync(new URL("../static/_worker.js", import.meta.url), join(dir, "w.mjs"));
const worker = (await import(join(dir, "w.mjs"))).default;
globalThis.HTMLRewriter = class { on() { return this; } transform(r) { return r; } };
const real = Date.now; let T = Date.parse("2026-12-24T03:00:00Z"); Date.now = () => T; test.after(() => { Date.now = real; });
function setup(api) {
  const m = new Map(), kv = { async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); }, async list() { return { keys: [], list_complete: true }; } };
  globalThis.fetch = async (u) => { const id = /models\/(\w+)/.exec(String(u)); return id && api[id[1]] ? api[id[1]]() : new Response("", { status: 404 }); };
  const env = { ADMIN: kv, ASSETS: { fetch: async () => new Response("<html></html>") } };
  return { m, get: (p) => worker.fetch(new Request("https://ur-team.com" + p), env, { waitUntil() {}, passThroughOnException() {} }) };
}
const LONG = "Printed without supports at 0.2 mm layers. The base is flat so it stands on its own, and the horns are thick enough for a resin print.";
const model = (name, tags = [], description = LONG) => () => new Response(JSON.stringify({ name, description, faceCount: 120000, tags: tags.map((name) => ({ name })), license: { label: "CC Attribution" }, isDownloadable: true, user: { username: "a" }, thumbnails: { images: [{ width: 700, url: "https://i.example/x.jpg" }] } }));
const P = (id) => `/3d-printing/model/sf-${id}/`;

test("한글 이름이 있으면 검색에 보이고, 없으면 검색에서만 뺀다", async () => {
  const s = setup({ aa: model("Dragon Head"), bb: model("Zorblax Qwerty") });
  const a = await s.get(P("aa")), b = await s.get(P("bb"));
  assert.equal(a.status, 200); assert.ok(!/noindex/.test(a.headers.get("x-robots-tag") || ""));
  assert.equal(b.status, 200); assert.match(b.headers.get("x-robots-tag"), /noindex, follow/);
});
test("잠깐 못 읽으면 404 가 아니라 503, 지난 정보가 있으면 그대로 보여 준다", async () => {
  const api = { cc: () => new Response("", { status: 429 }) }, s = setup(api);
  assert.equal((await s.get(P("cc"))).status, 503);
  api.cc = model("Cat"); assert.equal((await s.get(P("cc"))).status, 200); // 실패가 굳지 않는다
  T += 8 * 864e5; api.cc = () => { throw new Error("끊김"); }; assert.equal((await s.get(P("cc"))).status, 200);
  assert.equal((await s.get(P("none"))).status, 404); // 정말 없는 모델
});
test("사이트맵: 설명이 거의 없거나 한글 이름이 겹치는 모델은 빼고, 옛 기준(1)은 다시 볼 때까지 남긴다", async () => {
  const api = { aa: model("Dragon"), ab: model("Dragon 3D print"), ac: model("Owl", [], "https://example.com/a/very/long/address/that/is/not/a/description/at/all/0123456789 nice"), ad: () => new Response("", { status: 500 }) }, s = setup(api);
  s.m.set("mm:idx", JSON.stringify([["sf-aa", T], ["sf-ab", T], ["sf-ac", T, "", T - 2 * 3600e3, 1], ["sf-ad", T, "", T - 2 * 3600e3, 1]]));
  const xml = await (await s.get("/3d-printing/model-sitemap.xml")).text();
  assert.deepEqual([...xml.matchAll(/model\/sf-(\w+)\//g)].map((x) => x[1]), ["aa", "ad"]);
});
test("사이트맵: 열리고 한글 이름이 있는 모델만", async () => {
  const api = { aa: model("Dragon"), bb: model("Zorblax"), cc: model("Cat", ["pokemon"]), dd: () => new Response("", { status: 500 }) }, s = setup(api);
  s.m.set("mm:idx", JSON.stringify(["aa", "bb", "cc", "dd", "gone"].map((x) => ["sf-" + x, T])));
  const ids = async () => [...(await (await s.get("/3d-printing/model-sitemap.xml")).text()).matchAll(/model\/sf-(\w+)\//g)].map((x) => x[1]);
  assert.deepEqual(await ids(), ["aa"]);
  api.dd = model("Owl"); assert.deepEqual(await ids(), ["aa"]); // 1시간 안에는 다시 묻지 않는다
  T += 2 * 3600e3; assert.deepEqual(await ids(), ["aa", "dd"]);
});
test("분류 페이지: 67쪽마다 그 분류만의 '고를 때 볼 것'과 질문이 있고 서로 겹치지 않는다", async () => {
  const s = setup({}), out = new Map(), old = globalThis.HTMLRewriter;
  // 본문은 HTMLRewriter 의 section#mm 뒤에 붙으므로, 붙이는 글만 모아 본다
  globalThis.HTMLRewriter = class { constructor() { this.h = {}; } on(k, v) { this.h[k] = v; return this; } transform(r) { let t = ""; this.h["section#mm"].element({ after(x) { t = x; } }); return new Response(t, r); } };
  try {
    const first = await (await s.get("/3d-printing/models/figure/")).text(), mains = ["figure", ...[...first.matchAll(/href="\/3d-printing\/models\/([a-z]+)\/">[^<]+3D 모델</g)].map((x) => x[1])];
    assert.equal(mains.length, 10);
    const { readFileSync } = await import("node:fs"), src = readFileSync(join(dir, "w.mjs"), "utf8"), cats = src.slice(src.indexOf("const MM_CATS = {"), src.indexOf("function mmCat("));
    const keys = [...cats.matchAll(/^ {2}(\w+): \{.*subs: \{(.*)\} \},$/gm)].flatMap(([, k, subs]) => [k, ...[...subs.matchAll(/(\w+): \[/g)].map((x) => k + "/" + x[1])]);
    assert.equal(keys.length, 67);
    for (const k of keys) {
      const t = await (await s.get(`/3d-printing/models/${k}/`)).text(), look = /고를 때 볼 것<\/b> ([^<]{30,})</.exec(t), q = /<details><summary>([^<]+)<\/summary><p>([^<]{80,})</.exec(t);
      assert.ok(look, k + ": 고를 때 볼 것 없음"); assert.ok(q, k + ": 질문 없음"); assert.ok(!/[—]|undefined/.test(t), k);
      for (const v of [look[1], q[1], q[2]]) { assert.ok(!out.has(v), `${k} 와 ${out.get(v)} 가 같은 글`); out.set(v, k); }
    }
  } finally { globalThis.HTMLRewriter = old; }
});
test("분류 페이지: 뜻이 여럿인 이름(새 · 배 · 성)은 풀어 쓰고, 67쪽에 똑같던 분류 목록은 뺀다", async () => {
  const s = setup({}), old = globalThis.HTMLRewriter;
  globalThis.HTMLRewriter = class { constructor() { this.h = {}; } on(k, v) { this.h[k] = v; return this; } transform(r) { let t = "", cut = false; this.h.title.element({ setInnerContent(x) { t = x; } }); this.h['section[aria-labelledby="mm-all-h"]'].element({ remove() { cut = true; } }); assert.ok(cut); return new Response(t, r); } };
  try {
    const title = async (k) => (await s.get(`/3d-printing/models/${k}/`)).text();
    assert.match(await title("animal/bird"), /^조류\(새\) 3D 모델/); assert.match(await title("vehicle/ship"), /^배 모형 3D 모델/); assert.match(await title("arch/castle"), /^성 모형 3D 모델/); assert.match(await title("figure/dino"), /^공룡 3D 모델/);
  } finally { globalThis.HTMLRewriter = old; }
});
test("모델 분류: 이름의 쓰임새를 먼저 보고, 태그나 글자 일부로 엉뚱한 분류에 넣지 않는다", async () => {
  const T1 = [["Rat Talisman", ["dog", "cat", "talisman"], "야생 동물"], ["Wireframe Skull Pencil Holder", ["dog"], "책상 정리"], ["card holder", ["cards"], "거치대 · 공구"], ["Dragon Head Sculpture", [], "드래곤"], ["Cat Keychain", ["cat"], "키링"],
    ["Hen 3d model", [], "새"], ["Toy Airplane", ["car"], "비행기"], ["Two Speed Gears", [], "기어 · 기계"], ["Zorblax", ["owl"], "새"], ["Zorblax", ["owl", "car"], ""], ["Carpet", [], ""], ["Moka pot", [], "주방"], ["Vslot Gantry Plate", [], "거치대 · 공구"]];
  const old = globalThis.HTMLRewriter; // 새 본문(section 여러 개를 합친 것)만 모아 본다
  globalThis.HTMLRewriter = class { constructor() { this.t = ""; } on(k, v) { const el = new Proxy({}, { get: (_, p) => (x) => { if (typeof x === "string") this.t += x; return el; } }); try { v.element && v.element(el); } catch {} return this; } transform(r) { return new Response(this.t, r); } };
  try {
    for (const [i, [name, tags, want]] of T1.entries()) { const id = "k" + i, s = setup({ [id]: model(name, tags) }), t = await (await s.get(P(id))).text(), got = (/<dt>분류<\/dt><dd>(?:<a[^>]*>)?(?:[^<]*? › )?([^<]*)</.exec(t) || [])[1] || ""; assert.equal(got === "3D 프린팅 모델" ? "" : got, want, name + " [" + tags + "]"); }
  } finally { globalThis.HTMLRewriter = old; }
});
test("금지 낱말이 늘면 저장해 둔 모델도 바로 닫힌다", async () => {
  const s = setup({}); s.m.set("mm:one2:sf-zz", JSON.stringify({ at: T, o: { id: "sf-zz", src: "sf", uid: "zz", name: "Pusheen lamp", by: "a", tags: [], desc: "", lic: "by" } }));
  assert.equal((await s.get(P("zz"))).status, 404);
});
// 모델 페이지의 짧은 문의 칸 · 인기 검색어 (2026-12-28)
const pageMain = async (s, html) => {
  const old = globalThis.HTMLRewriter;
  globalThis.HTMLRewriter = class { constructor() { this.h = {}; } on(k, v) { this.h[k] = v; return this; } transform(r) { let t = ""; this.h["main#main"].element({ setInnerContent(x) { t = x; } }); return new Response(t, r); } };
  try { return await (await s(html)).text(); } finally { globalThis.HTMLRewriter = old; }
};
test("모델 페이지: 몰 페이지의 문의 칸을 가져와 고른 모델을 넣고, 칸이 없으면 예전 단추", async () => {
  const s = setup({ q1: model('Dragon "Big"') }), get = (html) => { const w = worker.fetch(new Request("https://ur-team.com" + P("q1")), { ADMIN: { async get(k, t) { const v = s.m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { s.m.set(k, String(v)); }, async delete() {}, async list() { return { keys: [] }; } }, ASSETS: { fetch: async () => new Response(html) } }, { waitUntil() {}, passThroughOnException() {} }); return w; };
  const form = '<aside class="post__cta post__cta--p3" id="inq"><b>찾는 모델이 없나요?</b><p>설명</p><p class="qform__file">x</p><form data-lead><label><span>만들고 싶은 것</span><textarea rows="2" data-draft></textarea></label><input name="phone"></form></aside>';
  const t = await pageMain(get, "<main id=main>" + form + "</main>");
  assert.match(t, /href="#inq">이 모델로 출력 견적 받기/); assert.match(t, /name="phone"/); assert.match(t, /class="rf-mbar"/);
  assert.match(t, /data-msg-part="고른 모델" value="\[모델 출력 몰\] Dragon &quot;Big&quot;/); assert.ok(!t.includes("찾는 모델이 없나요"));
  const u = await pageMain(get, "<main id=main></main>");
  assert.match(u, /href="\/3d-printing\/#quote" data-prefill=/); assert.ok(!u.includes('id="inq"') && !u.includes("rf-mbar"));
});
test("많이 찾는 말: 영어로 찾은 말은 한글로 모아 한 번만 보인다", async () => {
  const s = setup({}), day = new Date(T + 9 * 3600e3).toISOString().slice(0, 10);
  s.m.set("mmq:" + day, JSON.stringify({ planter: [9, 0], "화분": [5, 0], "용": [4, 0] }));
  const { list } = await (await s.get("/api/models/popular")).json();
  assert.equal(list.filter((w) => w === "화분").length, 1); assert.ok(!list.includes("planter")); assert.ok(list.includes("용"));
});

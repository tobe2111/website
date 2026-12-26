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

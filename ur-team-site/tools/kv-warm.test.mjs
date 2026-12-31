// 관리자 쇼핑몰 자료: 설정값을 하나씩 기다리지 않고 한꺼번에 읽는다 (2026-12-31, 4초 걸리던 것)
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
const w = readFileSync(new URL("../static/_worker.js", import.meta.url), "utf8"), h = readFileSync(new URL("../static/admin/index.html", import.meta.url), "utf8");
const cut = (s, a, b) => { const i = s.indexOf(a), j = s.indexOf(b, i); assert.ok(i > 0 && j > i, a); return s.slice(i, j); };
test("먼저 읽어 둔 값은 다시 읽지 않고, 값과 없음과 오류를 그대로 전한다", async () => {
  const X = vm.createContext({ Promise, Map, JSON }); vm.runInContext(cut(w, "function kvWarm(", "async function shopAdmin(") + "\nthis.f = kvWarm;", X);
  const n = {}, kv = { get: async (k, t) => { n[k] = (n[k] || 0) + 1; if (k === "bad") throw Error("x"); const v = { a: '{"q":1}', b: "7" }[k] ?? null; return v && t === "json" ? JSON.parse(v) : v; }, list: async () => 5 };
  const c = X.f(kv, ["a", "b", "none", "bad"]); assert.deepEqual(n, { a: 1, b: 1, none: 1, bad: 1 }, "부르자마자 함께 읽기 시작");
  assert.equal((await c.get("a", "json")).q, 1); assert.equal(await c.get("b"), "7"); assert.equal(await c.get("none", "json"), null); await assert.rejects(c.get("bad")); assert.equal(n.a, 1); assert.equal(await c.get("other"), null); assert.equal(n.other, 1); assert.equal(await c.list({}), 5);
});
test("쇼핑몰 자료를 만들 때 읽는 설정값은 모두 먼저 읽는 목록에 있다", () => {
  const body = cut(w, "async function shopAdmin(", "\n}\n"), last = body.slice(body.lastIndexOf("return J({ kv: true, linked")), list = cut(body, "kv = kvWarm(kv, [", "]);");
  for (const [, k] of last.matchAll(/kv\.get\("([^"]+)"/g)) assert.ok(list.includes(`"${k}"`), k);
});
test("같은 자료는 잠깐 다시 묻지 않고, 저장하면 새로 읽는다", async () => {
  let n = 0, ok = true; const X = vm.createContext({ Map, Date, Promise, real: async () => { n++; return { ok, clone: () => ({ n }) }; } }); vm.runInContext(cut(h, "  const near = new Map();", "  window.fetch = async") + "\nthis.same = same; this.near = near;", X);
  await Promise.all([X.same("/a"), X.same("/a")]); await X.same("/a"); assert.equal(n, 1); await X.same("/b"); assert.equal(n, 2); X.near.clear(); await X.same("/a"); assert.equal(n, 3); ok = false; await X.same("/c"); await X.same("/c"); assert.equal(n, 5, "실패한 답은 기억하지 않는다");
});

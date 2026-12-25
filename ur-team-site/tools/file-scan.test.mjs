// 접수 파일 자동 검사 결과 저장 시험: 문의 기록은 건드리지 않고, 이상한 값 · 태그는 걸러 낸다.   실행: node --test ur-team-site/tools/file-scan.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const f = join(mkdtempSync(join(tmpdir(), "w-")), "w.mjs"); writeFileSync(f, readFileSync(new URL("../static/_worker.js", import.meta.url), "utf8") + "\nexport { p3ScanPut };\n");
const { p3ScanPut } = await import(f);
const store = () => { const m = new Map(); return { m, async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, v); } }; };
const ok = { fdm: { all: ["구멍 1군데"], fix: ["구멍 1군데"] }, resin: { all: ["<b>빈 속</b>"], fix: [] }, over: 9.1, size: [10, 20, 30] };
test("파일마다 따로 저장하고 문의 기록은 그대로 둔다", async () => { const kv = store(); kv.m.set("lead:a", "그대로"); await p3ScanPut(kv, "a", { n: 1, r: ok }); const r = await p3ScanPut(kv, "a", { n: 2, r: { fail: 1 } });
  assert.deepEqual(Object.keys(r), ["1", "2"]); assert.equal(r[1].resin.all[0], "b빈 속/b"); assert.equal(r[2].fail, 1); assert.equal(kv.m.get("lead:a"), "그대로"); });
test("번호나 내용이 이상하면 저장하지 않는다", async () => { const kv = store(); for (const x of [{ n: 0, r: ok }, { n: 11, r: ok }, { n: 1 }, { r: ok }]) assert.equal(await p3ScanPut(kv, "a", x), null); assert.equal(kv.m.size, 0); });
test("최근 300건만 남긴다", async () => { const kv = store(), all = {}; for (let i = 0; i < 305; i++) all["x" + i] = { 1: { at: i + 1 } }; kv.m.set("p3scan:all", JSON.stringify(all)); await p3ScanPut(kv, "new", { n: 1, r: ok }); const o = JSON.parse(kv.m.get("p3scan:all")); assert.equal(Object.keys(o).length, 300); assert.ok(o.new); assert.ok(!o.x0); });

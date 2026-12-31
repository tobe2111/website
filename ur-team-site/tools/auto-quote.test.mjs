// 자동견적(/3d-tools/auto-quote/)의 계산: 무게 · 시간 · 금액 · 방향, 그리고 관리자 스위치가 꺼져 있으면 금액이 나가지 않는지
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const ctx = vm.createContext({}); vm.runInContext(readFileSync(new URL("../assets/js/p3-auto.js", import.meta.url), "utf8"), ctx);
const A = vm.runInContext("p3auto", ctx), near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);
const cube = { vol: 8000, area: 2400, size: [20, 20, 20] }, O = { mat: "pla", fill: 15, h: 0.2, walls: 3 };
test("꽉 채운 20mm 정육면체는 8cm³ × 1.24", () => near(A.guess(cube, { ...O, fill: 100 }).g, 9.92));
test("채움을 줄이면 가벼워지고, 층이 얇으면 오래 걸린다", () => { assert.ok(A.guess(cube, O).g < 9.92); assert.ok(A.guess(cube, { ...O, h: 0.12 }).sec > A.guess(cube, O).sec); });
test("경로에서 벽 · 채움 · 받침을 나눠 세고 빈 이동은 뺀다", () => {
  const f = 0.2 * (1 - Math.PI / 4), seg = (r, len) => [0, 0, 0.2, r, len, 0, 0.2, 0.42], s = A.sum([new Float32Array([...seg(1, 100), ...seg(2, 50), ...seg(5, 10), ...seg(0, 900)]), new Float32Array(seg(0, 5))], 0.2), k = 0.2 * (0.42 - f);
  near(s.sh, 100 * k); near(s.inn, 50 * k); near(s.sup, 10 * k); assert.equal(s.n, 1);
});
test("금액: 스위치가 꺼졌거나 단가가 없거나 레진 · 추천이면 0", () => {
  const l = [{ mat: "pla", g: 100, sup: 0, sec: 3600, q: 2 }];
  assert.equal(A.money({ pla: 100 }, l).total, 0); assert.equal(A.money({ auto: true }, l).total, 0);
  for (const mat of ["resin", "any"]) assert.equal(A.money({ auto: true, pla: 100, resin: 300 }, [...l, { ...l[0], mat }]).total, 0);
  assert.equal(A.money({ auto: true, pla: 100, hour: 1000, base: 500, ship: 3500 }, l).total, 26500); // (500 + 10000 + 1000) × 2 + 3500
  assert.equal(A.money({ auto: true, pla: 1, min: 5000, ship: 0 }, l).total, 5000);
});
test("받침이 적은 방향: 뒤집힌 ㅜ 모양은 돌리고, 이미 좋은 상자는 그대로", () => {
  const box = (x0, y0, z0, x1, y1, z1, o) => ({ p: [x0, y0, z0, x1, y0, z0, x1, y1, z0, x0, y1, z0, x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1], i: [0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7].map((v) => v + o) });
  const mk = (...b) => { const q = b.map((x, i) => box(...x, i * 8)); return { pos: q.flatMap((x) => x.p), idx: q.flatMap((x) => x.i) }; };
  assert.equal(A.lay([mk([0, 0, 0, 40, 40, 10])]), null);
  assert.ok(A.lay([mk([18, 18, 0, 22, 22, 30], [0, 0, 30, 40, 40, 35])]));
});
test("한 번에 뽑는 크기", () => { assert.ok(A.fits([330, 330, 330])); assert.ok(A.fits([457, 300, 300])); assert.ok(!A.fits([457, 330, 100])); assert.ok(!A.fits([500, 10, 10])); });
test("서버: 스위치가 꺼져 있으면 장비비 · 기본비 · 받침 단가를 밖에 내보내지 않는다", async () => {
  const { mkdtempSync, copyFileSync } = await import("node:fs"), { tmpdir } = await import("node:os"), { join } = await import("node:path");
  const dir = mkdtempSync(join(tmpdir(), "w-")); copyFileSync(new URL("../static/_worker.js", import.meta.url), join(dir, "w.mjs")); const w = (await import(join(dir, "w.mjs"))).default;
  const ask = async (pr) => (await w.fetch(new Request("https://ur-team.com/api/price"), { ADMIN: { get: async (k) => (k === "admin:price" ? { ...pr } : null), put: async () => {}, list: async () => ({ keys: [] }) }, ASSETS: { fetch: async () => new Response("") } }, { waitUntil() {}, passThroughOnException() {} })).json();
  const pr = { pla: 100, hour: 1000, base: 500, clean: 300 };
  assert.deepEqual(await ask(pr), { pla: 100, ship: 3500 }); assert.deepEqual(await ask({ ...pr, auto: true }), { ...pr, auto: true, ship: 3500 });
});

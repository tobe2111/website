// 자동 수리: 구멍 · 일부만 뒤집힌 면 · 한 점에서 맞닿은 구멍 · 오목한 구멍
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const src = readFileSync(new URL("../assets/js/p3-tools.js", import.meta.url), "utf8"), a = src.indexOf("  function unifyFaces("), b = src.indexOf("  function runRepair()");
const fix = new Function("mesh", src.slice(a, b) + "; return repairMesh;")((p, i) => ({ pos: Float32Array.from(p), idx: Uint32Array.from(i) }));
const stl = (n) => { const u = readFileSync(new URL(`../assets/samples/ur-team-sample-${n}.stl`, import.meta.url)), N = u.readUInt32LE(80), pos = [], idx = [], M = new Map();
  for (let t = 0; t < N; t++) for (let v = 0; v < 3; v++) { const o = 84 + t * 50 + 12 + v * 12, p = [0, 4, 8].map((k) => u.readFloatLE(o + k)), k = p.map((x) => Math.round(x * 1e4)).join(); if (!M.has(k)) { M.set(k, pos.length / 3); pos.push(...p); } idx.push(M.get(k)); }
  return { pos: Float32Array.from(pos), idx: Uint32Array.from(idx) }; };
// 닫혀 있고(모서리마다 삼각형 둘) 방향이 모두 맞으면(서로 반대로 한 번씩) 0
const bad = (m) => { const E = new Map(); for (let t = 0; t < m.idx.length; t += 3) for (let j = 0; j < 3; j++) { const k = m.idx[t + j] + "," + m.idx[t + (j + 1) % 3]; E.set(k, (E.get(k) || 0) + 1); } let n = 0; for (const [k, c] of E) if (c !== 1 || E.get(k.split(",").reverse().join()) !== 1) n++; return n; };
const vol = (m) => { let v = 0; const P = m.pos, I = m.idx; for (let t = 0; t < I.length; t += 3) { const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3]; v += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]); } return v / 6; };
const drop = (m, f) => { const i = []; for (let t = 0; t < m.idx.length; t += 3) if (!f(t / 3, [0, 1, 2].map((v) => [0, 1, 2].map((k) => m.pos[m.idx[t + v] * 3 + k])))) i.push(...m.idx.slice(t, t + 3)); return { pos: m.pos, idx: Uint32Array.from(i) }; };
const good = stl("bracket"), V = vol(good), near = (m, p = .005) => assert.ok(Math.abs(vol(m) / V - 1) < p, `부피 ${vol(m)} / ${V}`);
test("멀쩡한 모델은 그대로 둔다", () => { assert.equal(bad(good), 0); const r = fix(good); assert.equal(r.turned + r.filled + r.removed, 0); assert.equal(r.mesh.idx.length, good.idx.length); });
test("예시 망가진 파일을 끝까지 고친다", () => { const r = fix(stl("broken")); assert.equal(bad(r.mesh), 0); assert.ok(r.filled > 0 && r.turned > 0); near(r.mesh); });
test("구멍과 홈이 뚫린 오목한 면이 통째로 없어도 부피가 맞는다", () => { const r = fix(drop(good, (i, q) => q.every((p) => Math.abs(p[2] - 5) < 1e-3))); assert.equal(bad(r.mesh), 0); near(r.mesh); });
test("흩어진 면을 지우고 뒤집어도 닫힌다", () => { for (let s = 1; s < 25; s++) { const m = drop(good, (i) => (i * 7919 + s * 104729) % 97 === 0), I = m.idx; for (let t = 0; t < I.length / 3; t++) if ((t * 31 + s) % 53 === 0) { const x = I[t * 3 + 1]; I[t * 3 + 1] = I[t * 3 + 2]; I[t * 3 + 2] = x; } const r = fix(m); assert.equal(bad(r.mesh), 0, `시험 ${s}`); near(r.mesh, .02); } });
test("전체가 뒤집힌 모델은 바깥으로", () => { const I = good.idx.slice(); for (let t = 0; t < I.length; t += 3) [I[t + 1], I[t + 2]] = [I[t + 2], I[t + 1]]; const r = fix({ pos: good.pos, idx: I }); assert.ok(r.flipped); near(r.mesh); });

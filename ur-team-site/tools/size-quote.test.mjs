// 크기 계산기(/3d-tools/size-quote/)가 만드는 모양: 구멍이 없고, 넣은 크기 그대로이고, 부피가 화면 설명과 맞는지
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
const ctx = vm.createContext({}); vm.runInContext(readFileSync(new URL("../assets/js/p3-size.js", import.meta.url), "utf8"), ctx);
const { tris, stl } = vm.runInContext("p3size", ctx);
const vol = (T) => T.reduce((s, [a, b, c]) => s + (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6, 0);
const open = (T) => { const m = new Map(); for (const t of T) for (let i = 0; i < 3; i++) { const k = t[i].join() + "|" + t[(i + 1) % 3].join(); m.set(k, (m.get(k) || 0) + 1); } let n = 0; for (const [k, c] of m) { const [a, b] = k.split("|"); if (c !== 1 || m.get(b + "|" + a) !== 1) n++; } return n; };
const fillOf = { solid: 0.78, plate: 1, figure: 0.31 };
for (const kind of ["solid", "box", "plate", "figure"]) for (const s of [[80, 50, 30], [6, 6, 6], [40, 40, 2], [400, 300, 200], [1, 1, 1]])
  test(`${kind} ${s.join("x")}`, () => {
    const T = tris(kind, ...s), v = vol(T), box = s[0] * s[1] * s[2];
    assert.equal(open(T), 0); assert.ok(v > 0 && v <= box * 1.0001);
    for (let a = 0; a < 3; a++) { const c = T.flat().map((p) => p[a]); assert.ok(Math.abs(Math.max(...c) - Math.min(...c) - s[a]) < 0.01); }
    if (fillOf[kind]) assert.ok(Math.abs(v / box - fillOf[kind]) < 0.015, String(v / box));
    assert.equal(stl(T).byteLength, 84 + T.length * 50);
  });
test("속이 빈 통의 벽 두께: 보통 2mm, 15cm 를 넘으면 3mm", () => {
  const wall = (x, y, z) => { const xs = [...new Set(tris("box", x, y, z).flat().map((p) => p[0]))].sort((a, b) => a - b); return xs[1] - xs[0]; };
  assert.equal(wall(80, 50, 30), 2); assert.equal(wall(200, 50, 30), 3);
});

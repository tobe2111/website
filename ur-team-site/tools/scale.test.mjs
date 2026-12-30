import test from "node:test"; import assert from "node:assert/strict";
await import("../assets/js/p3-scale.js"); const { MM, num, fmt, model, ratio } = globalThis.p3scale;
test("축척: 실물 ÷ 축척 = 모형", () => { assert.equal(fmt(model(4.7 * MM.m, 24) / 10), "19.6"); assert.equal(fmt(model(1700, 12) / 10), "14.2"); assert.equal(fmt(model(10000, 100) / 10), "10"); assert.equal(fmt(model(15 * MM.ft, 24) / MM.in), "7.5"); });
test("축척: 거꾸로도 같은 값", () => { for (const s of [6, 24, 43, 87, 500]) assert.ok(Math.abs(ratio(4700, model(4700, s)) - s) < 1e-9); });
test("축척: 숫자 읽기", () => { assert.equal(num("1,700"), 1700); assert.equal(num("4,7"), 4.7); assert.equal(num("4.7m"), 4.7); assert.equal(num("abc"), 0); assert.equal(num("-"), 0); });

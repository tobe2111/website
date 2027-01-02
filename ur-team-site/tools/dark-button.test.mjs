// 3D 쪽 구분 색(먹색)과 어두운 바탕이 겹치면 문의 단추가 안 보인다 (2026-12-30 ~ 2027-01-02 에 실제로 있었던 일).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const css = readFileSync(new URL("../assets/css/site.css", import.meta.url), "utf8");
const lum = (hex) => { const h = hex.length === 4 ? [...hex.slice(1)].map((c) => c + c).join("") : hex.slice(1);
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
test("3D 쪽 어두운 바탕의 문의 단추는 바탕과 뚜렷이 다르고, 글자도 읽힌다", () => {
  const base = css.match(/\.z-p3, \.gw-door--p3 \{ --accent: (#\w+)/); assert.ok(base);
  if (lum(base[1]) > 0.1) return; // 구분 색이 다시 밝아지면 뒤집을 필요가 없다
  const r = css.match(/\.z-p3 :is\(([^)]*)\) \.btn--blue \{ --accent: (#\w+); --accent-ink: (#\w+); color: (#\w+);/);
  assert.ok(r, "어두운 바탕용 단추 규칙이 없다");
  for (const c of [".ask-bar", ".cta", ".sp-cta"]) assert.ok(r[1].split(", ").includes(c), c);
  for (const bg of [r[2], r[3]]) { assert.ok((lum(bg) + 0.05) / (lum("#0f1216") + 0.05) > 7); assert.ok((lum(bg) + 0.05) / (lum(r[4]) + 0.05) > 7); }
});

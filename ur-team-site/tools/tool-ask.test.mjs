// 도구 페이지마다 문의 칸의 말이 그 도구에 맞는지 본다 (한 도구의 문구가 다른 도구 모두에 나간 일이 있었다)
import { test } from "node:test"; import assert from "node:assert/strict"; import { readFileSync, readdirSync } from "node:fs";
const B = readFileSync(new URL("../build.mjs", import.meta.url), "utf8"), i = B.indexOf("const toolKind ="), kind = new Function(B.slice(i, B.indexOf('|| ""; };', i) + 9) + " return toolKind;")();
const pages = ["3d-viewer", "3d-converter", "3d-tools"].flatMap((d) => ["", "en/"].flatMap((l) => readdirSync(new URL(`../src/${l}pages/${d}/`, import.meta.url)).filter((f) => f.endsWith(".html"))
  .map((f) => ({ l, d, n: f.replace(/\.html$/, ""), h: readFileSync(new URL(`../src/${l}pages/${d}/${f}`, import.meta.url), "utf8") }))));
const k = (p) => kind(p.h, `/${p.l}${p.d}/${p.n === "index" ? "" : p.n + "/"}`);
test("축척 계산기 문구는 축척 계산기에만", () => { assert.ok(pages.length > 80); assert.deepEqual(pages.filter((p) => k(p) === "scale").map((p) => p.l + p.n).sort(), ["en/scale-calculator", "scale-calculator"]); });
test("도구마다 맞는 종류", () => { const w = { "stl-repair": "fix", "stl-check": "fix", "stl-reduce": "big", "split-zip": "big", "stl-split": "large", "print-weight": "cost", "print-time": "cost", "photo-measure": "photo", "sample-files": "sample", "box-maker": "box", "gear-maker": "gear", "hose-adapter": "hose", "dxf-to-3d": "dxf", "auto-quote": "auto", "step-to-stl": "conv", "logo-to-3d": "goods" };
  for (const p of pages) if (w[p.n]) assert.equal(k(p), w[p.n], p.l + p.n); for (const p of pages) if (p.d === "3d-viewer") assert.equal(k(p), "", p.n); });

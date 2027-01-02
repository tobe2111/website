// '파일 올리고 견적' 단추가 누른 자리에서 파일 창을 열고, 고른 파일이 3D프린팅 첫 화면으로 이어지는지 (보내는 쪽 site.js · 받는 쪽 price-hero.js)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const rd = (p) => readFileSync(new URL("../" + p, import.meta.url), "utf8");
const site = rd("assets/js/site.js"), hero = rd("assets/js/price-hero.js"), page = rd("src/pages/3d-printing.html"), build = rd("build.mjs");
test("보내는 쪽과 받는 쪽이 같은 저장소 · 같은 이름 · 같은 주소를 쓴다", () => {
  for (const [n, s] of [["site.js", site], ["price-hero.js", hero]]) assert.ok(s.includes('indexedDB.open("ut-p3", 1)'), n);
  assert.match(site, /put\(\{ files, at: Date\.now\(\) \}, "open"\)/); assert.match(hero, /kv\.get\("open"\)/);
  assert.match(hero, /kv\.delete\("open"\)/, "꺼낸 파일은 바로 지운다");
  assert.ok(site.includes('TO = "/3d-printing/#compare"')); assert.ok(build.includes('href="/3d-printing/#compare">파일 올리고 견적')); assert.ok(hero.includes('location.hash === "#compare"'));
});
test("파일 창에서 고를 수 있는 3D 형식이 첫 화면과 같다", () => {
  const jump = site.match(/pick\.accept = "([^"]+)"/)[1].split(","), own = page.match(/id="pq-file"[^>]*accept="([^"]+)"/)[1].split(",");
  const img = /\.(png|jpe?g|bmp|gif|webp|tga)$/;
  assert.deepEqual(jump.filter((x) => !img.test(x)).sort(), own.filter((x) => !img.test(x)).sort());
});
test("파일 창을 그냥 닫으면 예전처럼 3D프린팅 첫 화면으로 간다", () => assert.match(site, /addEventListener\("cancel", go\)/));

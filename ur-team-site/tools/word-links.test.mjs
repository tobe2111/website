// 본문 낱말 자동 링크 시험.   실행: node --test ur-team-site/tools/word-links.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { wordLinks, pageLinks, WORDS, PAGES } from "./word-links.mjs";
const T = "2025-11-05-tpu-flexible-filament", O = "2026-09-17-3d-printing-print-orientation", F = "2025-03-10-3d-printing-post-processing-types";
const posts = (body) => [{ slug: "a", body }, ...[T, O, F].map((slug) => ({ slug, body: "" }))];
const run = (b) => wordLinks(posts(b)).get("a") || b;
test("링크가 가리키는 글이 모두 있다", () => { for (const [, s] of WORDS) assert.ok(existsSync(new URL(`../src/posts/${s}.html`, import.meta.url)), s); });
test("첫 소제목 뒤 문단의 첫 낱말만, 글마다 두 곳까지", () => {
  const r = run("<p>TPU 요약</p><h2>TPU 제목</h2><p>TPU는 휘고 TPU는 질깁니다.</p><p>출력 방향과 후가공</p>");
  assert.match(r, new RegExp(`<h2>TPU 제목</h2><p><a href="/blog/${T}/">TPU</a>는 휘고 TPU는`)); assert.equal(r.match(/<a /g).length, 2); assert.ok(r.startsWith("<p>TPU 요약</p>"));
});
test("이미 이어진 글 · 링크 안 · 굵은 글씨 · 표 · 질문은 건드리지 않는다", () => {
  for (const b of [`<h2>가</h2><p><a href="/blog/${T}/">x</a> TPU</p>`, '<h2>가</h2><p><a href="/x/">TPU 보기</a></p>', "<h2>가</h2><p><strong>TPU</strong></p>", "<h2>가</h2><table><tr><td>TPU</td></tr></table>", "<h2>가</h2><h2>자주 묻는 질문</h2><p>TPU</p>"]) assert.equal(run(b), b);
});
test("제작 페이지 링크: 페이지가 모두 있고, 글마다 두 곳까지, 이미 이어진 곳은 건너뛴다", () => {
  for (const [lang, L] of Object.entries(PAGES)) for (const [, u] of L) { const p = u.replace(/^\/en/, ""); assert.ok(existsSync(new URL(`../src/${lang === "en" ? "en/" : ""}pages${p.slice(0, -1)}.html`, import.meta.url)), u); }
  const go = (body) => pageLinks([{ slug: "a", body }], "ko").get("a") || body;
  assert.equal(go("<h2>가</h2><p>키링과 트로피, 투명 레진, 졸업작품</p>").match(/<a /g).length, 2);
  assert.equal(go("<h2>가</h2><p>키링 고리</p>"), "<h2>가</h2><p>키링 고리</p>");
  assert.equal(go('<h2>가</h2><p><a href="/3d-printing/trophy/">x</a> 트로피</p>').match(/<a /g).length, 1);
});

import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { changed } from "./shop-changed.mjs";

const html = (t, v = "1", pic = "/a.webp") => `<title>${t}</title><meta name="description" content="d"><link href="/x.css?v=${v}"><script type="application/ld+json">{}</script><main><h1>${t}</h1><img alt="" src="${pic}?v=${v}"><script>${v}</script></main>`;
const site = (pages) => { const d = mkdtempSync(join(tmpdir(), "shop-")); mkdirSync(join(d, "shop"), { recursive: true });
  writeFileSync(join(d, "shop", "sitemap.xml"), Object.keys(pages).map((p) => `<url><loc>https://shop.ur-team.com${p}</loc></url>`).join(""));
  for (const [p, h] of Object.entries(pages)) { mkdirSync(join(d, "shop", p), { recursive: true }); writeFileSync(join(d, "shop", p, "index.html"), h); } return d; };

test("글 · 사진이 바뀐 페이지와 새 페이지만 고른다 (파일 번호만 바뀐 것은 뺀다)", () => {
  const a = site({ "/": html("홈"), "/adeuk/t/": html("티"), "/adeuk/p/": html("사진") });
  const b = site({ "/": html("홈", "2"), "/adeuk/t/": html("티라노"), "/adeuk/p/": html("사진", "1", "/b.webp"), "/adeuk/n/": html("새것") });
  assert.deepEqual(changed(a, b), ["https://shop.ur-team.com/adeuk/t/", "https://shop.ur-team.com/adeuk/p/", "https://shop.ur-team.com/adeuk/n/"]);
  assert.equal(changed("", b).length, 4);
});

// 페이지마다 '그 페이지에서 쓰는 디자인 규칙만' 담은 작은 CSS 를 만들어 먼저 읽게 한다.
// 전체 site.css(약 350KB)는 그 뒤에 기다리지 않고(비동기) 읽어, 빠진 규칙이 있어도 곧 채워진다.
// 휴대폰 첫 화면(LCP)이 느리던 가장 큰 원인이 '전체 CSS 를 다 읽고 해석할 때까지 화면이 안 그려짐'이었다.
//
// 규칙을 남기는 기준(넉넉하게): 선택자에 나오는 클래스 · 아이디가 모두 그 페이지 HTML 이나
// 그 페이지가 부르는 /assets/js 파일 안에 글자로 나오면 남긴다. 태그 · 속성 선택자만 있는 규칙은 늘 남긴다.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";

// 줄인 CSS 를 { 머리, 몸통 } 덩어리들로 나눈다 (따옴표 안의 괄호는 건너뜀)
function blocks(css) {
  const out = [];
  let i = 0;
  while (i < css.length) {
    let j = i, q = null;
    while (j < css.length) {
      const c = css[j];
      if (q) { if (c === q && css[j - 1] !== "\\") q = null; }
      else if (c === '"' || c === "'") q = c;
      else if (c === "{" || c === ";") break;
      j++;
    }
    if (j >= css.length) break;
    const head = css.slice(i, j).trim();
    if (css[j] === ";") { if (head) out.push({ head, body: null }); i = j + 1; continue; }
    let d = 1, k = j + 1; q = null;
    while (k < css.length && d) {
      const c = css[k];
      if (q) { if (c === q && css[k - 1] !== "\\") q = null; }
      else if (c === '"' || c === "'") q = c;
      else if (c === "{") d++;
      else if (c === "}") d--;
      k++;
    }
    out.push({ head, body: css.slice(j + 1, k - 1) });
    i = k;
  }
  return out;
}

// 선택자 하나(쉼표로 나뉜 한 조각)에 꼭 있어야 하는 클래스 · 아이디
function needs(sel) {
  let s = sel, prev;
  // :not() · :is() · :where() · :has() 속은 '없어도 되는' 조건이라 지운다(넉넉하게 남기려고)
  do { prev = s; s = s.replace(/:(not|is|where|has)\([^()]*\)/g, ""); } while (s !== prev);
  s = s.replace(/\[[^\]]*\]/g, "");
  return [...s.matchAll(/[.#](-?[A-Za-z_][\w-]*)/g)].map((m) => m[1]);
}

function prune(list, has) {
  let out = "";
  for (const b of list) {
    if (b.body === null) { out += b.head + ";"; continue; }
    if (b.head.startsWith("@media") || b.head.startsWith("@supports") || b.head.startsWith("@layer") || b.head.startsWith("@container")) {
      const inner = prune(blocks(b.body), has);
      if (inner) out += `${b.head}{${inner}}`;
      continue;
    }
    if (b.head.startsWith("@")) { out += `${b.head}{${b.body}}`; continue; } // keyframes · font-face · property 등은 그대로
    if (b.head.split(",").some((part) => needs(part).every(has))) out += `${b.head}{${b.body}}`;
  }
  return out;
}

const words = (text) => new Set(text.match(/[A-Za-z_][\w-]*/g) || []);

export function splitCss(DIST, { skip = /^(shop|admin)\//, js = /./ } = {}) {
  const full = readFileSync(join(DIST, "assets/css/site.css"), "utf8");
  const parsed = blocks(full);
  const jsWords = new Map();
  const jsOf = (src) => {
    if (!jsWords.has(src)) {
      const f = join(DIST, src);
      jsWords.set(src, existsSync(f) ? words(readFileSync(f, "utf8")) : new Set());
    }
    return jsWords.get(src);
  };
  const LINK = /<link rel="stylesheet" href="(\/assets\/css\/site\.css\?v=[0-9a-f]+)">/;
  const made = new Map();
  let pages = 0;
  mkdirSync(join(DIST, "assets/css/p"), { recursive: true });
  const walk = (dir, rel) => {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name), r = rel ? `${rel}/${name}` : name;
      if (statSync(p).isDirectory()) { if (!skip.test(r + "/")) walk(p, r); continue; }
      if (!name.endsWith(".html")) continue;
      const html = readFileSync(p, "utf8");
      const m = html.match(LINK);
      if (!m) continue;
      const set = words(html);
      for (const [, src] of html.matchAll(/<script[^>]*src="(\/assets\/js\/[^"?]+)/g)) if (js.test(src)) for (const w of jsOf(src)) set.add(w);
      const css = prune(parsed, (w) => set.has(w));
      const h = createHash("sha1").update(css).digest("hex").slice(0, 10);
      if (!made.has(h)) { writeFileSync(join(DIST, `assets/css/p/${h}.css`), css); made.set(h, css.length); }
      const tag = `<link rel="stylesheet" href="/assets/css/p/${h}.css">` +
        `<link rel="stylesheet" href="${m[1]}" media="print" onload="this.media='all'"><noscript><link rel="stylesheet" href="${m[1]}"></noscript>`;
      writeFileSync(p, html.replace(m[0], tag));
      pages++;
    }
  };
  walk(DIST, "");
  const sizes = [...made.values()];
  return { pages, files: made.size, max: Math.max(0, ...sizes), full: full.length };
}

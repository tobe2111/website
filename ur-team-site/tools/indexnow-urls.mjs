// 이번에 올린 커밋에서 글 · 페이지 파일이 실제로 바뀐 주소만 고른다 (IndexNow 에 보낼 목록).
// 예전에는 '이틀 안에 바뀐 페이지 전부'를 올릴 때마다 다시 보내, 빙이 바뀐 것을 가려내기 어려웠다 (2026-12-30).
//   node tools/indexnow-urls.mjs <이전 커밋> [이번 커밋]     모두 보내려면 --all
// 모든 페이지가 함께 쓰는 조각(머리말 · 문의 칸)이나 build.mjs 만 바뀐 때는 보내지 않는다.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

// src/pages/a/b.html → /a/b/ · src/posts/글.html → /blog/글/ · src/en/… → /en/…
export function pathOf(file) {
  const m = file.match(/^(?:ur-team-site\/)?src\/(en\/)?(pages|posts)\/(.+)\.html$/);
  if (!m) return null;
  const pre = m[1] ? "/en" : "";
  if (m[2] === "posts") return `${pre}/blog/${m[3]}/`;
  const p = m[3].replace(/(^|\/)index$/, "");
  return p ? `${pre}/${p}/` : `${pre}/`;
}

export function pick(files, urls) {
  const want = new Set();
  for (const f of files) {
    const p = pathOf(f);
    if (!p) continue;
    want.add(p);
    if (/(^|\/)src\/(en\/)?posts\//.test(f)) want.add(p.startsWith("/en/") ? "/en/blog/" : "/blog/"); // 글 목록도 바뀐다
  }
  return urls.filter((u) => want.has(new URL(u).pathname));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [a, b = "HEAD"] = process.argv.slice(2);
  const urls = [...readFileSync(join(ROOT, "dist/sitemap.xml"), "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  let out = urls;
  if (a !== "--all") {
    const base = a && !/^0+$/.test(a) ? a : `${b}~1`;
    out = pick(execFileSync("git", ["diff", "--name-only", "--diff-filter=AMR", base, b], { cwd: ROOT, encoding: "utf8" }).split("\n"), urls);
  }
  console.log(JSON.stringify([...new Set(out)].slice(0, 10000)));
}

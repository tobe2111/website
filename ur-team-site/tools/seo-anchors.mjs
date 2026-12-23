// 블로그 글 본문에 주제 대표 페이지(허브)로 가는 링크를 글마다 한 개만 넣는 한 번용 도구.
//
//   node ur-team-site/tools/seo-anchors.mjs            # 미리 보기(파일을 고치지 않음)
//   node ur-team-site/tools/seo-anchors.mjs --apply    # 실제로 고침
//
// 규칙
// - 글의 갈래(front-matter 의 category)로 허브를 고른다. 3D프린팅 글 ↔ 마케팅 글은 서로 잇지 않는다.
//   · 3D프린팅 글: 아직 /3d-printing/price/ 로 가는 링크가 없고 본문에 '3D프린팅 비용 · 가격' 같은 말이 있으면 → /3d-printing/price/
//                  (모든 3D 글이 이미 끝 안내에서 /3d-printing/ 을 '3D프린팅 제작' 으로 잇고 있어 허브 링크는 더 넣지 않는다)
//   · 마케팅 글 중 제목 · 요약에 AI · 자동화가 들어간 글: 'AI 마케팅' · '광고 자동화' → /marketing/ai-marketing/
//   · 그 밖의 마케팅 글: '네이버 마케팅' · '네이버 광고 대행' · '네이버 광고' → /marketing/naver-marketing/
// - 이미 그 허브로 가는 링크가 있는 글은 건너뛴다.
// - <p> 안의 맨 처음 나오는 일반 글자에만 건다. 제목(h2 · h3), 이미 있는 <a> · <strong> 안, 첫 문단(요약 문단), '핵심 요약' 상자는 건너뛴다.
// - 말 뒤에 다른 글자가 바로 붙어 낱말이 갈라지면(예: '네이버 광고비') 걸지 않는다.
// - --apply 일 때 /marketing/naver/ 로 가는 '네이버 광고' 링크 글자를 '네이버 검색광고' 로 바꿔,
//   같은 말이 두 페이지로 갈리지 않게 한다(네이버 광고 대행 = /marketing/naver-marketing/, 네이버 검색광고 = /marketing/naver/).
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIR = join(ROOT, "src/posts");
const APPLY = process.argv.includes("--apply");

const MARKETING = new Set(["네이버 광고", "마케팅 전략 · 성과", "블로그 · 콘텐츠", "당근 · 지역 마케팅", "병원 마케팅", "구글 · 인스타그램 광고"]);
const RULES = {
  price: { hub: "/3d-printing/price/", terms: ["3D프린팅 비용", "3D프린팅 가격", "3D 출력 가격", "3D프린팅 견적"] },
  ai: { hub: "/marketing/ai-marketing/", terms: ["AI 마케팅", "네이버 광고 자동화", "광고 자동화"] },
  naver: { hub: "/marketing/naver-marketing/", terms: ["네이버 마케팅", "네이버 광고 대행", "네이버 광고"],
    // '네이버 광고' 는 네이버의 광고 시스템 자체(도움말 · 관리 화면)를 가리킬 때가 많다. 유어팀 서비스를 말하는 문단에서만 건다.
    needInP: { "네이버 광고": /유어팀/ },
    badNext: /^(?:\s*(?:도움말|클린센터|가이드|사이트|화면|누리집|관리|센터|공식|최신)|의|에서는)/ },
};
// 말 바로 뒤에 와도 되는 글자: 띄어쓰기 · 문장부호 · 흔한 조사
const NEXT_OK = /^(?:$|[\s.,·:;!?)\]」』’”'"…/]|은|는|을|를|이|가|에|의|와|과|로|으|도|만|처|부|까|보|나|랑|엔|이나|에서)/;
const PREV_OK = /(?:^|[\s(\[「『‘“'"·,/])$/;

const linksTo = (html, hub) => html.includes(`href="${hub}"`) || html.includes(`href="${hub}#`);

// <p> 하나 안에서 첫 번째로 걸 수 있는 자리를 찾아 링크를 넣는다. 못 찾으면 null.
function linkInP(inner, { terms, hub, needInP = {}, badNext }) {
  const plain = inner.replace(/<[^>]+>/g, "");
  const parts = inner.split(/(<[^>]+>)/);
  let skip = 0; // <a> · <strong> · <b> · <code> 안
  // 말마다 문단 안에서 가장 앞 자리를 찾고, 그중 가장 앞의 것을 쓴다(같은 자리면 긴 말 우선)
  let best = null;
  for (let i = 0; i < parts.length; i++) {
    const t = parts[i];
    if (t.startsWith("<")) {
      const m = /^<(\/?)(a|strong|b|code|em)\b/i.exec(t);
      if (m) skip += m[1] ? -1 : 1;
      continue;
    }
    if (skip > 0 || !t) continue;
    for (const term of terms) {
      if (needInP[term] && !needInP[term].test(plain)) continue;
      let from = 0, at;
      while ((at = t.indexOf(term, from)) !== -1) {
        from = at + 1;
        const next = t.slice(at + term.length);
        if (!PREV_OK.test(t.slice(0, at)) || !NEXT_OK.test(next) || (badNext && badNext.test(next))) continue;
        if (!best || i < best.i || (i === best.i && (at < best.at || (at === best.at && term.length > best.term.length)))) best = { i, at, term };
        break;
      }
    }
    if (best) break; // 앞 조각에서 찾았으면 뒤 조각은 볼 필요 없음
  }
  if (!best) return null;
  const t = parts[best.i];
  parts[best.i] = t.slice(0, best.at) + `<a href="${hub}">${best.term}</a>` + t.slice(best.at + best.term.length);
  return { html: parts.join(""), term: best.term, ctx: t.slice(Math.max(0, best.at - 30), best.at + best.term.length + 20) };
}

function process1(html, rule) {
  const re = /<p>([\s\S]*?)<\/p>/g;
  let m, n = 0;
  while ((m = re.exec(html))) {
    n++;
    if (n === 1) continue; // 첫 문단(요약 문단)
    if (/핵심 요약/.test(m[1])) continue;
    const before = html.slice(0, m.index);
    // <figure> · <blockquote> · <table> · <details> 안의 문단은 건너뜀
    const open = (tag) => (before.match(new RegExp(`<${tag}[\\s>]`, "g")) || []).length > (before.match(new RegExp(`</${tag}>`, "g")) || []).length;
    if (["figure", "blockquote", "table", "details", "aside"].some(open)) continue;
    const r = linkInP(m[1], rule);
    if (r) return { html: html.slice(0, m.index) + `<p>${r.html}</p>` + html.slice(m.index + m[0].length), term: r.term, ctx: r.ctx };
  }
  return null;
}

const files = readdirSync(DIR).filter((f) => f.endsWith(".html")).sort();
const tally = {}, samples = {}, skipped = {};
let retargeted = 0;
for (const f of files) {
  const path = join(DIR, f);
  let html = readFileSync(path, "utf8");
  const meta = JSON.parse(/^<!--\s*(\{[\s\S]*?\})\s*-->/.exec(html)[1]);
  const cat = meta.category;
  let order = [];
  if (cat === "3D프린팅") order = ["price"];
  else if (MARKETING.has(cat)) order = /AI|자동화/.test(`${meta.title} ${meta.summary || ""}`) ? ["ai", "naver"] : ["naver"];
  let done = null;
  for (const k of order) {
    const rule = RULES[k];
    if (linksTo(html, rule.hub)) {
      skipped[`${k}: 이미 링크 있음`] = (skipped[`${k}: 이미 링크 있음`] || 0) + 1;
      if (k === "ai") break; // AI 글이 이미 AI 마케팅으로 이어져 있으면 네이버 마케팅 링크를 덧붙이지 않는다
      continue;
    }
    const r = process1(html, rule);
    if (!r) { skipped[`${k}: 걸 말 없음`] = (skipped[`${k}: 걸 말 없음`] || 0) + 1; continue; }
    done = { k, ...r };
    html = r.html;
    break;
  }
  if (done) {
    tally[done.k] = (tally[done.k] || 0) + 1;
    (samples[done.k] ||= []).push(`${f}  [${done.term}]  …${done.ctx.replace(/\s+/g, " ")}…`);
  }
  const old = '<a href="/marketing/naver/">네이버 광고</a>';
  const cnt = html.split(old).length - 1;
  if (cnt) { html = html.split(old).join('<a href="/marketing/naver/">네이버 검색광고</a>'); retargeted += cnt; }
  if (APPLY && (done || cnt)) writeFileSync(path, html);
}

console.log(APPLY ? "== 적용함 ==" : "== 미리 보기 (고치지 않음, --apply 로 적용) ==");
for (const k of Object.keys(RULES)) console.log(`${RULES[k].hub}: ${tally[k] || 0}개 글에 링크`);
console.log("건너뜀:", skipped);
console.log(`/marketing/naver/ 링크 글자 '네이버 광고' → '네이버 검색광고': ${retargeted}곳`);
for (const k of Object.keys(samples)) {
  console.log(`\n-- ${RULES[k].hub} 예시 --`);
  for (const s of samples[k].slice(0, process.argv.includes("--all") ? 999 : 8)) console.log("  " + s);
}

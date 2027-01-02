// 검색 노출(SEO) · AI 검색(GEO) 건강 진단. 매일 자동 개선 루틴이 먼저 돌리고, 맨 위 할 일부터 고친다.
//
//   node ur-team-site/build.mjs && node ur-team-site/tools/seo-audit.mjs          # 진단 + 보고서 저장
//   node ur-team-site/tools/seo-audit.mjs --top 15                                # 할 일 15개까지 출력
//
// 만든 사이트(dist)의 사이트맵에 있는 페이지(= 검색에 노출되는 페이지)만 본다. 파일을 고치지 않는다.
// 결과: tools/seo-report.json(오늘 전체 결과) · tools/seo-score-log.json(날짜별 점수 기록, 같은 날은 덮어씀)
//
// 보는 것
// - 제목 · 설명: 없음 · 너무 김/짧음 · 다른 페이지와 똑같음
// - h1 이 하나인지 · canonical(대표 주소)이 자기 주소인지 · 공유 그림이 실제로 있는지
// - 구조화 데이터(JSON-LD)가 깨지지 않았는지, 대표 페이지에 FAQ 가 있는지
// - 고아 페이지: 다른 페이지 본문에서 들어오는 링크가 하나도 없는 페이지
// - 블로그 글이 자기 사업부 대표 페이지로 링크하는지, 다른 사업부로 섞여 링크하지 않는지
// - 핵심 검색어가 대표 페이지 제목에 있는지, 다른 페이지가 같은 검색어로 제목을 시작해 표를 나눠 먹지 않는지
// - llms.txt(AI 검색용 요약)에 대표 페이지가 모두 있는지
// - 내용이 너무 짧은 페이지, 설명 없는 사진(alt 없음)
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist");
const ORIGIN = "https://ur-team.com";
const TOP = Number(process.argv[process.argv.indexOf("--top") + 1]) || 10;

// 핵심 검색어 → 그 말로 1등 해야 하는 대표 페이지(허브). 바꾸면 docs/블로그-자동-작성-지침.md 의 지도도 같이 바꾼다.
export const HUBS = [
  // need: 이 검색어가 꼭 있어야 할 자리 (title · h1 · desc · body). also: 본문에 한 번 이상 자연스럽게 있어야 할 비슷한 말
  // ── 3D프린팅 사업부
  { kw: "3D프린팅", need: ["title", "h1"], also: ["3D프린팅 업체", "3D프린팅 출력 대행", "3D 출력", "3D프린터 출력"], url: "/3d-printing/", div: "3d" },
  { kw: "3D프린팅 견적", need: ["desc", "body"], also: ["즉시 견적", "3D 출력 견적"], url: "/3d-printing/", div: "3d" },
  { kw: "3D프린팅 후가공", need: ["title", "h1", "desc"], also: ["3D프린팅 도색", "3D프린터 후가공"], url: "/3d-printing/finishing/", div: "3d" },
  { kw: "3D프린팅 가격", need: ["title", "h1"], also: ["3D프린팅 비용", "3D 출력 가격"], url: "/3d-printing/price/", div: "3d" },
  // 가격 비교 · 견적 사이트 · 플랫폼 검색어 (사용자 요청 2026-12-07: 가격 페이지 한곳에서, 다른 업체 가격은 넣지 않음)
  { kw: "3D프린팅 가격 비교", need: ["title", "h1", "desc"], also: ["3D프린팅 견적 비교", "3D프린팅 가격 비교 사이트"], url: "/3d-printing/", div: "3d" },
  { kw: "3D프린팅 견적 비교", need: ["body"], also: [], url: "/3d-printing/", div: "3d" },
  { kw: "3D프린팅 플랫폼", need: ["body"], also: [], url: "/3d-printing/", div: "3d" },
  { kw: "3D프린팅 견적 사이트", need: ["body"], also: ["3D프린팅 대행 견적 비교", "3D프린팅 플랫폼", "3D프린팅 견적 플랫폼"], url: "/3d-printing/", div: "3d" },
  { kw: "3D 모델링 대행", need: ["body"], also: ["3D 모델링 외주", "스케치", "도면"], url: "/3d-printing/", div: "3d" }, // 따로 페이지를 두지 않고 3D프린팅 메인에서 (사용자 결정 2026-12-06)
  { kw: "3D프린팅 시제품", need: ["title", "h1"], also: ["시제품 제작", "목업"], url: "/3d-printing/prototype/", div: "3d" },
  { kw: "3D프린팅 소량 생산", need: ["title", "h1"], also: ["소량 생산"], url: "/3d-printing/small-batch/", div: "3d" },
  // ── '대행 · 외주' 검색어 (사용자 요청 2026-12-06: 따로 페이지를 두지 않고 기존 페이지에서, 매일 관리)
  { kw: "3D프린팅 출력 대행", need: ["desc", "body"], also: ["3D프린팅 대행", "3D 출력 대행", "3D프린팅 외주", "3D 모델링 외주"], url: "/3d-printing/", div: "3d", agency: true },
  { kw: "시제품 3D프린팅 대행", need: ["body"], also: ["시제품 제작 대행"], url: "/3d-printing/prototype/", div: "3d", agency: true },
  // ── AI 마케팅 사업부
  { kw: "네이버 마케팅", need: ["title", "h1"], also: ["네이버 광고 대행", "네이버 광고 대행비"], url: "/marketing/naver-marketing/", div: "mk" },
  { kw: "네이버 검색광고", need: ["title", "h1"], also: ["파워링크", "검색광고 대행"], url: "/marketing/naver/", div: "mk" },
  { kw: "AI 마케팅", need: ["title", "h1"], also: ["AI 광고 자동화", "네이버 광고 자동화"], url: "/marketing/ai-marketing/", div: "mk" },
  { kw: "마케팅 대행", need: ["title", "h1"], also: ["마케팅 대행사"], url: "/marketing/", div: "mk" },
  { kw: "네이버 광고 대행", need: ["desc", "body"], also: ["네이버 광고 대행사"], url: "/marketing/naver-marketing/", div: "mk", agency: true },
  { kw: "검색광고 대행", need: ["title", "body"], also: ["파워링크 대행"], url: "/marketing/naver/", div: "mk", agency: true },
  { kw: "블로그 마케팅 대행", need: ["title", "h1"], also: [], url: "/marketing/blog-marketing/", div: "mk", agency: true },
  { kw: "구글 광고 대행", need: ["title", "h1"], also: ["구글 애즈 대행"], url: "/marketing/google/", div: "mk", agency: true },
  { kw: "인스타그램 광고 대행", need: ["title", "h1"], also: ["메타 광고 대행"], url: "/marketing/meta/", div: "mk", agency: true },
  { kw: "병원 마케팅 대행", need: ["title", "h1"], also: ["병원 광고 대행"], url: "/marketing/hospital/", div: "mk", agency: true },
  { kw: "음식점 마케팅 대행", need: ["title", "h1"], also: ["식당 마케팅", "음식점 광고"], url: "/marketing/restaurant/", div: "mk", agency: true },
  { kw: "당근마켓 광고 대행", need: ["title", "h1"], also: [], url: "/marketing/daangn/", div: "mk", agency: true },
  { kw: "체험단 마케팅 대행", need: ["title", "h1"], also: [], url: "/marketing/experience/", div: "mk", agency: true },
  { kw: "플레이스 마케팅 대행", need: ["title", "h1"], also: [], url: "/marketing/place/", div: "mk", agency: true },
  { kw: "기사 송출 대행", need: ["title"], also: [], url: "/marketing/press/", div: "mk", agency: true },
  // ── 유통 · 수출
  { kw: "화장품 수출 대행", need: ["title", "h1"], also: ["화장품 첫 수출", "K-뷰티 수출"], url: "/distribution/cosmetics-export/", div: "dist", agency: true },
];
const MK_CATS = new Set(["네이버 광고", "마케팅 전략 · 성과", "블로그 · 콘텐츠", "당근 · 지역 마케팅", "병원 마케팅", "구글 · 인스타그램 광고"]);

const read = (p) => (existsSync(p) ? readFileSync(p, "utf8") : null);
const fileOf = (path) => join(DIST, decodeURIComponent(path), path.endsWith("/") ? "index.html" : "");
const pick = (html, re) => (html.match(re) || [])[1];
const decode = (s = "") => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const len = (s) => [...(s || "")].length;
// 본문만: 머리말 · 바닥 · 메뉴를 뺀 <main>
const mainOf = (html) => {
  const m = html.match(/<main[\s\S]*?<\/main>/); let s = m ? m[0] : html;
  return s.replace(/<nav[\s\S]*?<\/nav>/g, "").replace(/<script[\s\S]*?<\/script>/g, "").replace(/<style[\s\S]*?<\/style>/g, "");
};
const textOf = (html) => decode(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const norm = (href) => {
  if (!href) return null;
  href = href.replace(ORIGIN, "");
  if (!href.startsWith("/") || href.startsWith("//")) return null;
  href = href.split("#")[0].split("?")[0];
  if (!href || /\.[a-z0-9]{2,5}$/i.test(href)) return null;
  return href.endsWith("/") ? href : href + "/";
};

const sitemap = read(join(DIST, "sitemap.xml"));
if (!sitemap) { console.error("dist/sitemap.xml 이 없습니다. 먼저 node ur-team-site/build.mjs 를 돌리세요."); process.exit(1); }
const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].replace(ORIGIN, ""));
const lastmod = Object.fromEntries([...sitemap.matchAll(/<loc>([^<]+)<\/loc>\s*<lastmod>([^<]+)<\/lastmod>/g)].map((m) => [m[1].replace(ORIGIN, ""), m[2]]));

const pages = [];
for (const url of urls) {
  const html = read(fileOf(url));
  if (!html) { pages.push({ url, missing: true }); continue; }
  const main = mainOf(html);
  pages.push({
    url, html, main,
    title: decode(pick(html, /<title>([^<]*)<\/title>/) || ""),
    desc: decode(pick(html, /<meta name="description" content="([^"]*)"/) || ""),
    canon: pick(html, /<link rel="canonical" href="([^"]*)"/),
    robots: pick(html, /<meta name="robots" content="([^"]*)"/) || "",
    og: pick(html, /<meta property="og:image" content="([^"]*)"/),
    h1: (html.match(/<h1[\s>]/g) || []).length,
    ld: [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]),
    links: [...main.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map((m) => norm(m[1])).filter(Boolean),
    noAlt: (main.match(/<img\b(?![^>]*\balt=)[^>]*>/g) || []).length,
    words: len(textOf(main)),
    cat: decode(pick(html, /"articleSection":\s*"([^"]+)"/) || ""),
  });
}
const byUrl = Object.fromEntries(pages.map((p) => [p.url, p]));

// 들어오는 링크 수(본문 기준, 자기 자신 제외)
const inbound = {};
for (const p of pages) for (const l of new Set(p.links || [])) if (l !== p.url) inbound[l] = (inbound[l] || 0) + 1;

const issues = [];
const add = (sev, kind, url, msg) => issues.push({ sev, kind, url, msg });
// sev: 3 = 대표 페이지 · 깨짐(먼저), 2 = 노출에 직접 영향, 1 = 다듬기
const isHub = (u) => HUBS.some((h) => h.url === u);
const isPost = (u) => /^\/(en\/)?blog\/\d{4}-/.test(u);
const isTool = (u) => /^\/(en\/)?(3d-converter|3d-viewer|3d-tools)\//.test(u);
const isEn = (u) => u.startsWith("/en/");
const w = (u) => (isHub(u) ? 3 : 0);

const seenTitle = {}, seenDesc = {};
for (const p of pages) {
  const u = p.url;
  if (p.missing) { add(3, "없는 파일", u, "사이트맵에 있는데 페이지 파일이 없음"); continue; }
  if (/noindex/.test(p.robots)) add(3, "검색 제외인데 사이트맵에 있음", u, "noindex 페이지가 사이트맵에 들어 있음");
  if (!p.title) add(3, "제목 없음", u, "<title> 이 비어 있음");
  else {
    const tl = len(p.title), max = isEn(u) ? 70 : 45;
    if (tl > max) add(1 + w(u) / 3, "제목이 김", u, `${tl}자: 검색 결과에서 뒤가 잘림 (권장 ${max}자 이하) · "${p.title}"`);
    (seenTitle[p.title] ||= []).push(u);
  }
  if (!p.desc) add(2 + w(u) / 3, "설명 없음", u, "meta description 이 비어 있음");
  else {
    const dl = len(p.desc), [lo, hi] = isEn(u) ? [70, 170] : [40, 160];
    if (dl < lo) add(1 + w(u) / 3, "설명이 짧음", u, `${dl}자 (권장 ${lo}~${hi}자)`);
    if (dl > hi) add(1, "설명이 김", u, `${dl}자: 검색 결과에서 잘림 (권장 ${hi}자 이하)`);
    (seenDesc[p.desc] ||= []).push(u);
  }
  // 영문 · 단위 뒤 조사를 띄어 씀("STL 를", "mm 로") — 어색하게 읽혀 신뢰를 깎는다. 붙여 쓰고 받침에 맞춘다(STL을 · OBJ를 · STEP으로 · mm로)
  if (!isEn(u)) {
    const raw = p.main.replace(/<(script|style)[\s\S]*?<\/\1>/g, " ").replace(/<\/?(?:b|strong|em|i|a|span|small|code|mark|u|sup|sub)\b[^>]*>/g, "").replace(/<[^>]+>/g, " ");
    const jo = (raw + " " + p.title + " " + p.desc).match(/(?<![A-Za-z0-9.])(?:STL|OBJ|GLB|GLTF|glTF|3MF|PLY|STEP|IGES|OFF|AMF|ZIP|Zip|MB|mm|PNG|PLA|ABS|SLA|FDM|TPU|AI|kg) (?:를|을|가|이|는|은|와|과|의|으로|로)(?=[\s,.)·!?:]|$)/g);
    if (jo) add(1, "조사 띄어씀", u, `${jo.length}곳: ${[...new Set(jo)].slice(0, 4).join(" · ")} → 붙여 쓰고 받침에 맞춤 (STL을 · OBJ를 · STEP으로 · mm로)`);
  }
  if (p.h1 !== 1) add(2, "h1 개수", u, `h1 이 ${p.h1}개 (하나여야 함)`);
  if (!p.canon) add(2, "대표 주소 없음", u, "canonical 이 없음");
  else if (p.canon.replace(ORIGIN, "") !== u) add(2, "대표 주소가 다름", u, `canonical 이 ${p.canon} 을 가리킴`);
  if (!p.og) add(1, "공유 그림 없음", u, "og:image 가 없음");
  else if (p.og.startsWith(ORIGIN) && !existsSync(join(DIST, p.og.replace(ORIGIN, "").split("?")[0]))) add(2, "공유 그림 파일 없음", u, p.og);
  for (const j of p.ld) { try { JSON.parse(j); } catch { add(3, "구조화 데이터 깨짐", u, "JSON-LD 를 읽을 수 없음"); } }
  if (p.ld.length === 0) add(1 + w(u) / 3, "구조화 데이터 없음", u, "JSON-LD 가 없음");
  if (p.noAlt) add(1, "사진 설명 없음", u, `alt 없는 사진 ${p.noAlt}장`);
  if (!isTool(u) && u !== "/" && !(inbound[u] > 0)) add(2, "고아 페이지", u, "다른 페이지 본문에서 들어오는 링크가 0개 (메뉴 · 바닥 제외)");
  if (!isTool(u) && !isPost(u) && p.words < 400 && !/^\/(en\/)?(contact|privacy|terms|order|forms|glossary)\//.test(u)) add(1, "내용이 짧음", u, `본문 ${p.words}자`);

  // 블로그: 자기 사업부 대표 페이지로 링크 · 섞임 금지
  if (isPost(u) && !isEn(u)) {
    const mk = MK_CATS.has(p.cat), d3 = /3D/.test(p.cat);
    const toMk = p.links.some((l) => l.startsWith("/marketing/")), to3d = p.links.some((l) => /^\/3d-/.test(l));
    if (d3 && toMk) add(3, "사업부 섞임", u, "3D프린팅 글이 마케팅 페이지로 링크함");
    if (mk && to3d) add(3, "사업부 섞임", u, "마케팅 글이 3D프린팅 페이지로 링크함");
    if (mk && !toMk) add(2, "대표 페이지 링크 없음", u, "마케팅 글인데 /marketing/ 쪽 링크가 본문에 없음");
    if (d3 && !to3d) add(2, "대표 페이지 링크 없음", u, "3D프린팅 글인데 /3d-printing/ 쪽 링크가 본문에 없음");
  }
}
for (const [t, us] of Object.entries(seenTitle)) if (us.length > 1) add(2, "제목 중복", us[0], `${us.length}개 페이지가 같은 제목 "${t}": ${us.slice(0, 5).join(", ")}`);
for (const [d, us] of Object.entries(seenDesc)) if (us.length > 1) add(1, "설명 중복", us[0], `${us.length}개 페이지가 같은 설명: ${us.slice(0, 5).join(", ")}`);

// 핵심 검색어 · 대표 페이지
const llms = read(join(DIST, "llms.txt")) || "";
// FAQPage 구조화 데이터에서 질문 · 답 꺼내기
const faqLd = (ld) => ld.flatMap((j) => { try { const g = JSON.parse(j); return (g["@graph"] || [g]).filter((x) => x["@type"] === "FAQPage").flatMap((f) => f.mainEntity.map((m) => ({ q: m.name, a: m.acceptedAnswer?.text || "" }))); } catch { return []; } });
// 브랜드를 모르는 손님의 질문인가: 질문에 '유어팀'이 없고, 어디서 · 추천 · 업체 · 사이트 · 플랫폼 · 대행사를 묻고, 답에 유어팀이 나온다
export const isGeoQ = (q, a) => !q.includes("유어팀") && /어디|추천해|업체|사이트|플랫폼|대행사[는를]|맡기나요|맡기면/.test(q) && a.includes("유어팀");
const hubReport = HUBS.map((h) => {
  const p = byUrl[h.url];
  const row = { kw: h.kw, url: h.url, inTitle: false, inH1: false, faq: false, inbound: inbound[h.url] || 0, inLlms: llms.includes(ORIGIN + h.url), rivals: [] };
  if (!p || p.missing) { add(3, "대표 페이지 없음", h.url, `'${h.kw}' 대표 페이지가 사이트맵에 없음`); return row; }
  const body = textOf(p.main), h1t = textOf((p.main.match(/<h1[\s\S]*?<\/h1>/) || [""])[0]);
  const where = { title: p.title, h1: h1t, desc: p.desc, body };
  const need = h.need || ["title", "h1"];
  row.inTitle = p.title.includes(h.kw);
  row.inH1 = h1t.includes(h.kw);
  row.missing = need.filter((k) => !where[k].includes(h.kw));
  row.alsoMissing = (h.also || []).filter((a) => !body.includes(a) && !p.title.includes(a));
  row.faq = p.ld.some((j) => j.includes('"FAQPage"'));
  for (const k of row.missing) add((k === "title" ? 4 : 3) + (h.agency ? 0.5 : 0), `핵심 검색어가 ${k === "body" ? "본문" : k === "desc" ? "설명" : k}에 없음`, h.url, `'${h.kw}' 가 ${k} 에 없음${k === "title" ? ` · "${p.title}"` : ""}`);
  if (row.alsoMissing.length) add(h.agency ? 2.5 : 2, h.agency ? "대행 검색어 빠짐" : "비슷한 검색어 없음", h.url, `'${h.kw}' 대표 페이지 본문에 ${row.alsoMissing.map((a) => `'${a}'`).join(" · ")} 가 없음 → 사실에 맞는 문장 속에 자연스럽게 1번`);
  if (!row.faq) add(3, "대표 페이지 FAQ 없음", h.url, "FAQPage 구조화 데이터가 없음 (AI 검색이 답으로 인용하기 좋음)");
  // GEO: 손님은 유어팀을 모르고 검색어로 묻는다("3D프린팅 견적 비교 어디서 해?"). 그 검색어가 든 '어디서 · 추천 · 업체' 질문에
  // 유어팀이 답으로 나오는 문답이 대표 페이지에 있어야 AI 답변에 이름이 실린다 (사용자 요청 2026-12-07).
  const qas = faqLd(p.ld), sq = (x) => x.replace(/\s+/g, "");
  row.geo = qas.some(({ q, a }) => isGeoQ(q, a) && sq(q).includes(sq(h.kw)));
  if (!row.geo) add(2.5, "GEO 질문 없음", h.url, `'${h.kw}' 가 든 일반 질문(어디서 · 추천 · 업체 · 사이트)에 '유어팀'이 답으로 나오는 문답이 FAQ 에 없음`);
  if (!row.inLlms) add(3, "llms.txt 에 없음", h.url, "AI 검색용 요약(llms.txt)에 이 대표 페이지 주소가 없음");
  // 다른 페이지가 같은 검색어로 제목을 시작하면 표가 갈린다
  row.rivals = pages.filter((q) => !q.missing && q.url !== h.url && !isEn(q.url) && !HUBS.some((x) => x.url === q.url) && new RegExp("^" + h.kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*(?:·|\\||$)").test(q.title) && !isPost(q.url)).map((q) => q.url);
  if (row.rivals.length) add(2, "검색어 겹침", h.url, `'${h.kw}' 로 제목을 시작하는 다른 페이지: ${row.rivals.join(", ")} → 그쪽 제목 앞머리를 바꾸거나 이 페이지로 링크`);
  return row;
});

// 페이지마다 정해 둔 검색어(src 의 첫 줄 JSON "keywords", 맨 앞 = 그 페이지의 대표 검색어)
// 3D 도구 · 변환기 · 뷰어처럼 대표 페이지 목록(HUBS)에 없는 페이지도, 새로 생기는 페이지도 저절로 관리된다.
import_kw: {
  const { readdirSync, statSync } = await import("node:fs");
  const SRC = join(ROOT, "src/pages");
  const kwPages = [];
  (function walk(d) {
    for (const f of readdirSync(d)) {
      const fp = join(d, f);
      if (statSync(fp).isDirectory()) { walk(fp); continue; }
      if (!f.endsWith(".html")) continue;
      const first = readFileSync(fp, "utf8").split("\n", 1)[0];
      const m = first.match(/^<!--\s*(\{[\s\S]*\})\s*-->/); if (!m) continue;
      let meta; try { meta = JSON.parse(m[1]); } catch { continue; }
      if (!Array.isArray(meta.keywords) || !meta.keywords.length) continue;
      const rel = fp.slice(SRC.length).replace(/\\/g, "/").replace(/(\/index)?\.html$/, "");
      kwPages.push({ url: (rel || "") + "/", kws: meta.keywords });
    }
  })(SRC);
  const primaryOwner = {};
  for (const k of kwPages) {
    const p = byUrl[k.url]; if (!p || p.missing) continue;
    const [main, ...rest] = k.kws;
    const body = textOf(p.main), h1t = textOf((p.main.match(/<h1[\s\S]*?<\/h1>/) || [""])[0]);
    const hub = HUBS.some((h) => h.url === k.url);
    if (!hub) {
      if (!p.title.includes(main)) add(2, "페이지 검색어가 제목에 없음", k.url, `대표 검색어 '${main}' 가 제목에 없음 · "${p.title}" → 제목 앞쪽에 넣거나, keywords 맨 앞을 이 페이지에 맞는 말로`);
      else if (!h1t.includes(main) && !body.slice(0, 400).includes(main)) add(1, "페이지 검색어가 첫 화면에 없음", k.url, `'${main}' 가 h1 · 첫 문단에 없음`);
      if (!p.desc.includes(main)) add(1, "페이지 검색어가 설명에 없음", k.url, `'${main}' 가 설명(description)에 없음`);
    }
    const miss = rest.slice(0, 4).filter((w) => !body.includes(w) && !p.title.includes(w) && !p.desc.includes(w));
    if (miss.length >= 2) add(1, "페이지 보조 검색어 없음", k.url, `본문에 ${miss.map((w) => `'${w}'`).join(" · ")} 가 없음 → 사실에 맞는 문장 속에 자연스럽게, 안 맞으면 keywords 에서 뺌`);
    if (/^\/(3d-tools|3d-converter|3d-viewer)\//.test(k.url) && !p.ld.some((j) => j.includes('"FAQPage"'))) add(1, "도구 페이지 FAQ 없음", k.url, "자주 묻는 질문(FAQPage)이 없음 → AI 검색이 인용할 질문 · 답 3개 이상");
    (primaryOwner[main] ||= []).push(k.url);
  }
  for (const [kw, us] of Object.entries(primaryOwner)) if (us.length > 1) add(2, "대표 검색어 겹침", us[0], `'${kw}' 를 대표 검색어로 쓰는 페이지가 ${us.length}개: ${us.join(", ")} → 한 페이지만 남기고 나머지는 자기 검색어로`);
}

// 오래된 글(손질 후보) — 매주 예전 글 손질 루틴이 씀
const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const daysAgo = (d) => Math.round((Date.parse(today) - Date.parse(d)) / 86400e3);
const stale = pages.filter((p) => isPost(p.url) && !isEn(p.url) && lastmod[p.url] && daysAgo(lastmod[p.url]) > 120).map((p) => ({ url: p.url, lastmod: lastmod[p.url] }));

// 점수: 100 에서 문제마다 깎는다(같은 종류는 상한을 둬서 한 가지가 점수를 다 먹지 않게)
const kinds = {};
for (const i of issues) (kinds[i.kind] ||= []).push(i);
let lost = 0;
for (const list of Object.values(kinds)) lost += Math.min(4 * Math.max(...list.map((i) => i.sev)), list.reduce((s, i) => s + i.sev * 0.5, 0)); // 가벼운 종류는 많아도 조금만 깎음
const score = Math.max(0, Math.round(100 - lost));

issues.sort((a, b) => b.sev - a.sev || (isHub(b.url) - isHub(a.url)) || a.url.localeCompare(b.url));
const report = {
  date: today, score, pages: pages.length,
  counts: Object.fromEntries(Object.entries(kinds).map(([k, v]) => [k, v.length]).sort((a, b) => b[1] - a[1])),
  hubs: hubReport, stale: stale.length, staleSample: stale.slice(0, 10), todo: issues.slice(0, 60), all: issues,
};
writeFileSync(join(ROOT, "tools/seo-report.json"), JSON.stringify(report, null, 1) + "\n");
const logPath = join(ROOT, "tools/seo-score-log.json");
const log = (read(logPath) && JSON.parse(read(logPath))) || [];
const row = { date: today, score, issues: issues.length, pages: pages.length };
const at = log.findIndex((r) => r.date === today);
if (at >= 0) log[at] = row; else log.push(row);
writeFileSync(logPath, JSON.stringify(log.slice(-400), null, 1) + "\n");

const prev = log.length > 1 ? log[log.length - 2] : null;
console.log(`SEO · GEO 점수 ${score}/100${prev && prev.date !== today ? ` (지난번 ${prev.score})` : ""} · 검색 노출 페이지 ${pages.length}개 · 문제 ${issues.length}건 · 오래된 글 ${stale.length}개`);
console.log("\n대표 페이지:");
for (const h of hubReport) console.log(`  ${!h.missing?.length && !h.alsoMissing?.length && h.faq && h.geo && h.inLlms ? "✓" : "!"} ${h.kw.padEnd(12)} ${h.url}  ${h.missing?.length ? `빠진 자리 ${h.missing.join("·")} ` : ""}${h.alsoMissing?.length ? `비슷한 말 빠짐 ${h.alsoMissing.join("·")} ` : ""}FAQ${h.faq ? "O" : "X"} GEO${h.geo ? "O" : "X"} llms${h.inLlms ? "O" : "X"} 들어오는 링크 ${h.inbound}${h.rivals.length ? ` 겹침 ${h.rivals.length}` : ""}`);
console.log("\n종류별:", Object.entries(report.counts).map(([k, v]) => `${k} ${v}`).join(" · ") || "없음");
console.log(`\n먼저 고칠 것 (${Math.min(TOP, issues.length)}개):`);
for (const i of issues.slice(0, TOP)) console.log(`  [${i.sev}] ${i.kind} · ${i.url} · ${i.msg}`);

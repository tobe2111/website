// 구글 서치콘솔 숫자로 '이번 주에 고칠 곳'을 고른다. 파일을 고치지 않고 목록만 보여 준다.
//
//   node ur-team-site/tools/gsc-pick.mjs <자료 폴더> [--out 결과.md] [--today YYYY-MM-DD]
//
// 자료 폴더(비공개 저장소)에는 latest.json(서치콘솔 자료)과 changes.json(고친 기록)이 있다.
// 이 저장소는 누구나 볼 수 있으니 검색 숫자 · 결과 파일을 여기에 커밋하지 않는다. 규칙 설명: docs/서치콘솔-매주-개선.md
import { readFileSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const HOST = "https://ur-team.com";
const WATCH_DAYS = 28; // 고친 뒤 이만큼은 다시 건드리지 않고 지켜본다
const BRAND = /ur ?team|유어팀|urteam/i;
const QUESTION = /\?|나요|까요|어떻게|무엇|방법|하려면|추천해|있을까|있어\b|해야 해|^(how|what|which|can i|where)\b/i;

const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const num = (x, d = 1) => (x == null ? "-" : Number(x).toFixed(d));
const pct = (x) => (100 * x).toFixed(1) + "%";

// 블로그 글의 분류와 제목 (3D프린팅 글과 유어팀 글을 나누는 데 쓴다)
export function readPosts(root = ROOT) {
  const out = new Map();
  for (const [dir, pre] of [["src/posts", "/blog/"], ["src/en/posts", "/en/blog/"]]) {
    if (!existsSync(join(root, dir))) continue;
    for (const f of readdirSync(join(root, dir)).filter((f) => f.endsWith(".html"))) {
      const m = readFileSync(join(root, dir, f), "utf8").match(/^<!--\s*(\{.*?\})\s*-->/);
      if (!m) continue;
      try { const j = JSON.parse(m[1]); out.set(pre + f.slice(0, -5) + "/", { category: j.category || "", title: j.seoTitle || j.title || "" }); } catch { /* 첫 줄이 깨진 글은 check.mjs 가 잡는다 */ }
    }
  }
  return out;
}

export const pathOf = (url) => (url.startsWith(HOST + "/") ? url.slice(HOST.length).split("#")[0] : null);
export function divOf(path, posts = new Map()) {
  if (/^(\/en)?\/3d-/.test(path)) return "3D프린팅";
  const p = posts.get(path);
  if (p) return /3D프린팅|3D printing/i.test(p.category) ? "3D프린팅" : "유어팀";
  if (/^(\/en)?\/blog\//.test(path) && /3d|stl|step|3mf|filament|resin|lithophane/.test(path)) return "3D프린팅";
  return "유어팀";
}

// 우리 사이트의 실제 클릭률을 순위 구간별로 낸다(남의 평균을 쓰지 않는다). 브랜드 이름으로 들어온 첫 화면은 빼서 부풀지 않게 한다.
const bucket = (pos) => (pos <= 3 ? 0 : pos <= 6 ? 1 : pos <= 10 ? 2 : 3);
export function ctrCurve(pages) {
  const c = [0, 0, 0, 0], n = [0, 0, 0, 0];
  for (const p of pages) { if (p.path === "/") continue; const b = bucket(p.position); c[b] += p.clicks; n[b] += p.impressions; }
  const all = c.slice(0, 3).reduce((a, b) => a + b, 0) / Math.max(1, n.slice(0, 3).reduce((a, b) => a + b, 0));
  return c.map((x, i) => (n[i] >= 100 ? x / n[i] : i < 3 ? all : 0)); // 자료가 적은 구간은 1쪽 전체 평균으로
}

const rowsOf = (list, key) => (list || []).map((r) => ({ ...r, path: pathOf(r[key]) })).filter((r) => r.path);
// 같은 주소가 #위치 · 다른 표기로 나뉜 줄을 합친다
export function mergePages(list) {
  const m = new Map();
  for (const r of rowsOf(list, "page")) {
    const o = m.get(r.path) || { path: r.path, clicks: 0, impressions: 0, w: 0 };
    o.clicks += r.clicks; o.impressions += r.impressions; o.w += (r.position || 0) * r.impressions; m.set(r.path, o);
  }
  return [...m.values()].map(({ w, ...o }) => ({ ...o, position: w / Math.max(1, o.impressions), ctr: o.clicks / Math.max(1, o.impressions) }));
}

export function pick(data, changes = [], { today = new Date().toISOString().slice(0, 10), posts = new Map() } = {}) {
  const cur = data.current, prev = data.previous;
  const pages = mergePages(cur.web.pages), before = new Map(mergePages(prev?.web?.pages).map((p) => [p.path, p]));
  const pq = rowsOf(cur.web.pageQueries, "page"), curve = ctrCurve(pages);
  const ai = new Map(mergePages(cur.ai?.pages).map((p) => [p.path, p])), aiBefore = new Map(mergePages(prev?.ai?.pages).map((p) => [p.path, p]));
  const watching = new Map(changes.filter((c) => days(c.date, today) < WATCH_DAYS).flatMap((c) => c.pages.map((p) => [p, c])));
  // 앞 기간 자료가 28일을 거의 다 채워야 '떨어졌다'고 말할 수 있다(새로 등록한 사이트는 앞 기간이 비어 있음)
  const comparable = (prev?.web?.dates || []).length >= 25;
  const out = [];
  const add = (rule, path, score, why, extra = {}) => out.push({ rule, path, div: divOf(path, posts), score, why, watching: watching.get(path)?.date || null, ...extra });

  for (const p of pages) {
    const expect = curve[bucket(p.position)] * p.impressions;
    if (p.position <= 10 && p.impressions >= 25 && !p.path.endsWith("/blog/") && expect - p.clicks >= 1)
      add("클릭 적음", p.path, expect - p.clicks, `노출 ${p.impressions} · 클릭 ${p.clicks} · 순위 ${num(p.position)} (우리 평균대로면 클릭 ${num(expect)})`);
    const b = before.get(p.path);
    if (comparable && b && b.impressions >= 30) {
      const lostClicks = b.clicks - p.clicks, lostImp = b.impressions - p.impressions, worse = p.position - b.position;
      if ((lostClicks >= 3 && lostClicks / b.clicks >= 0.3) || lostImp / b.impressions >= 0.4 || (worse >= 3 && b.position <= 20))
        add("떨어짐", p.path, Math.max(lostClicks, lostImp * 0.02, worse), `노출 ${b.impressions} → ${p.impressions} · 클릭 ${b.clicks} → ${p.clicks} · 순위 ${num(b.position)} → ${num(p.position)}`);
    }
  }
  if (comparable) for (const [path, b] of before) if (b.impressions >= 30 && !pages.some((p) => p.path === path)) add("떨어짐", path, b.clicks + 1, `지난 기간 노출 ${b.impressions}이었는데 이번에는 0`);

  const byQuery = new Map();
  for (const r of pq) { if (!byQuery.has(r.query)) byQuery.set(r.query, []); byQuery.get(r.query).push(r); }
  for (const [q, list] of byQuery) {
    if (BRAND.test(q)) continue;
    list.sort((a, b) => b.impressions - a.impressions);
    const total = list.reduce((s, r) => s + r.impressions, 0), top = list[0];
    if (top.position > 8 && top.position <= 20 && top.impressions >= 5)
      add("1쪽 바로 뒤", top.path, top.impressions / 10, `"${q}" 노출 ${top.impressions} · 클릭 ${top.clicks} · 순위 ${num(top.position)}`, { query: q });
    const rivals = list.filter((r) => r.impressions >= 5 && r.impressions / total >= 0.2);
    const base = (p) => p.replace(/^\/en\//, "/"); // 한국어 · 영어 짝은 겹침으로 보지 않는다
    if (new Set(rivals.map((r) => base(r.path))).size >= 2)
      add("우리끼리 겹침", top.path, total / 10, `"${q}" ` + rivals.map((r) => `${r.path} (노출 ${r.impressions}, 순위 ${num(r.position)})`).join(" / "), { query: q });
    if (QUESTION.test(q) && total >= 5 && list.every((r) => r.clicks === 0))
      add("질문에 답 없음", top.path, total / 5, `"${q}" 노출 ${total} · 클릭 0 · 순위 ${num(top.position)}. 이 페이지가 그 질문에 바로 답하는지 볼 것`, { query: q });
  }

  for (const [path, a] of ai) if (a.impressions >= 8 && a.clicks === 0) add("AI 노출만 있고 클릭 없음", path, a.impressions / 10, `AI 답변 노출 ${a.impressions} · 클릭 0`);
  if (cur.ai) for (const p of pages) if (p.position <= 10 && p.impressions >= 30 && !ai.has(p.path)) add("AI 답변에 안 나옴", p.path, p.impressions / 40, `일반 검색 노출 ${p.impressions} · 순위 ${num(p.position)}인데 AI 답변 노출 0`);
  if (comparable) for (const [path, b] of aiBefore) { const a = ai.get(path)?.impressions || 0; if (b.impressions >= 10 && a <= b.impressions * 0.6) add("AI 노출 떨어짐", path, (b.impressions - a) / 5, `AI 답변 노출 ${b.impressions} → ${a}`); }

  out.sort((a, b) => b.score - a.score);
  // 고친 것의 전후. 28일이 다 지나야 판정하고, 그 전에는 참고로만 보여 준다.
  const review = changes.map((c) => {
    const left = WATCH_DAYS - days(c.date, cur.to), sum = (m, f) => c.pages.reduce((s, p) => s + (m.get(p)?.[f] || 0), 0);
    const now = new Map(pages.map((p) => [p.path, p])), imp = sum(now, "impressions");
    return { ...c, ready: left <= 0, left, after: { clicks: sum(now, "clicks"), impressions: imp, position: c.pages.reduce((s, p) => s + (now.get(p)?.position || 0) * (now.get(p)?.impressions || 0), 0) / Math.max(1, imp), ai_impressions: sum(ai, "impressions"), ai_clicks: sum(ai, "clicks") } };
  });
  return { picks: out, review, comparable, curve };
}

export function report(data, res) {
  const { current: c, previous: p } = data, L = [];
  const tot = (d) => d ? `클릭 ${d.clicks} · 노출 ${d.impressions} · 클릭률 ${pct(d.clicks / Math.max(1, d.impressions))}${d.position ? ` · 순위 ${num(d.position)}` : ""}` : "없음";
  L.push(`# 서치콘솔 이번 주 할 일 (${c.from} ~ ${c.to})`, "", `- 일반 검색: ${tot(c.web.total)}`, `- 앞 28일(${p?.from} ~ ${p?.to}): ${tot(p?.web?.total)}${res.comparable ? "" : " (앞 기간 자료가 덜 차서 비교하지 않음)"}`, `- 구글 AI 답변: ${tot(c.ai?.total)}`, `- AI 답변 앞 28일: ${tot(p?.ai?.total)}`, "");
  for (const div of ["유어팀", "3D프린팅"]) {
    L.push(`## ${div}`, "");
    const mine = res.picks.filter((x) => x.div === div), free = mine.filter((x) => !x.watching);
    for (const rule of ["클릭 적음", "질문에 답 없음", "1쪽 바로 뒤", "떨어짐", "우리끼리 겹침", "AI 노출만 있고 클릭 없음", "AI 답변에 안 나옴", "AI 노출 떨어짐"]) {
      const r = free.filter((x) => x.rule === rule).slice(0, 6);
      if (r.length) L.push(`### ${rule}`, ...r.map((x) => `- ${x.path} : ${x.why}`), "");
    }
    const w = [...new Set(mine.filter((x) => x.watching).map((x) => `${x.path} (${x.watching} 고침)`))];
    if (w.length) L.push(`지켜보는 중(다시 고치지 않음): ${w.join(", ")}`, "");
  }
  L.push("## 고친 것 전후", "");
  for (const r of res.review) L.push(`- ${r.date} ${r.pages.join(", ")} : ${r.what} | 전(${r.before.from ? days(r.before.from, r.before.to) + 1 : 28}일): 클릭 ${r.before.clicks} · 노출 ${r.before.impressions} · 순위 ${num(r.before.position)} · AI 노출 ${r.before.ai_impressions ?? "-"} | 지금(28일): 클릭 ${r.after.clicks} · 노출 ${r.after.impressions} · 순위 ${num(r.after.position)} · AI 노출 ${r.after.ai_impressions} | ${r.ready ? "판정할 때 됨" : `${r.left}일 더 지켜봄`}`);
  return L.join("\n") + "\n";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (n) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
  const dir = process.argv[2];
  if (!dir || !existsSync(join(dir, "latest.json"))) { console.error("자료 폴더에 latest.json 이 없습니다. docs/서치콘솔-매주-개선.md 를 보세요."); process.exit(1); }
  const data = JSON.parse(readFileSync(join(dir, "latest.json"), "utf8"));
  const changes = existsSync(join(dir, "changes.json")) ? JSON.parse(readFileSync(join(dir, "changes.json"), "utf8")) : [];
  const today = arg("--today") || new Date(Date.now() + 9 * 36e5).toISOString().slice(0, 10);
  const age = days(data.current.to, today);
  if (age > 10) console.error(`주의: 자료가 ${age}일 전 것입니다. 받는 작업이 멈췄는지 확인하세요.`);
  const text = report(data, pick(data, changes, { today, posts: readPosts() }));
  if (arg("--out")) writeFileSync(arg("--out"), text);
  console.log(text);
}

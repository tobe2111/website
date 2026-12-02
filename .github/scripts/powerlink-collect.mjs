// 네이버 파워링크 광고주 모으기 — 매일 아침 GitHub Actions 가 돌린다 (.github/workflows/powerlink-collect.yml).
//
// 키워드마다 네이버 검색광고(파워링크) 목록 1~25위를 읽어 "누가 광고하고 있나"를 표로 남긴다.
// 남기는 것: 업체명 · 홈페이지 · 광고 제목/문구 · 광고 집행 기간 · 키워드별 순위 · 처음/마지막으로 본 날.
// 남기지 않는 것: 이메일 등 연락처. 홈페이지에서 이메일을 자동 수집하는 것은
// 정보통신망법 제50조의2 위반이므로 이 수집기는 광고 목록 밖의 페이지를 열지 않는다.
//
// 사용: node .github/scripts/powerlink-collect.mjs <결과 폴더> [키워드...]
//   키워드를 안 주면 환경변수 POWERLINK_KEYWORDS(쉼표·줄바꿈 구분)를, 그것도 없으면 기본 5개를 쓴다.
//   <결과 폴더> 에 이전 결과(누적.csv)가 있으면 이어서 쌓는다.

import { mkdirSync, readFileSync, writeFileSync, existsSync, appendFileSync } from 'node:fs';
import { join } from 'node:path';

const DEFAULT_KEYWORDS = ['프랜차이즈 창업', '가맹점 모집', '소자본 창업', '카페 창업', '치킨 창업'];
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

// 업체를 가르는 열쇠. 보통은 도메인이지만, 네이버 지도·블로그·스마트스토어처럼
// 여러 업체가 한 도메인을 나눠 쓰는 곳은 경로까지 봐야 서로 다른 업체가 합쳐지지 않는다.
const SHARED_HOST = /(^|\.)(naver\.com|naver\.me|kakao\.com|instagram\.com|modoo\.at|imweb\.me|netlify\.app|pages\.dev|github\.io)$/;
export function adKey(url) {
  const m = url.match(/^(?:https?:\/\/)?(?:www\.)?([^/?#]+)([^?#]*)/i);
  const host = (m?.[1] ?? url).toLowerCase();
  if (!SHARED_HOST.test(host)) return host;
  return host + (m?.[2] ?? '').replace(/\/+$/, '');
}

const decode = (s) => s
  .replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ')
  .replace(/\s+/g, ' ').trim();

/** 광고 목록 HTML → [{rank, name, url, domain, title, desc, period}] */
export function parseAds(html) {
  const items = html.split(/<li [^>]*class="lst[ "]/).slice(1);
  const ads = [];
  for (const it of items) {
    const url = it.match(/"display_url":"([^"]+)"/)?.[1];
    if (!url) continue;
    const title = decode(it.match(/class="lnk_tit">([\s\S]*?)<\/span>/)?.[1] ?? '');
    ads.push({
      rank: ads.length + 1,
      name: decode(it.match(/class="site"[^>]*>([^<]*)</)?.[1] ?? '') || title,
      url,
      domain: adKey(url),
      title,
      desc: decode(it.match(/class="link_desc"[^>]*>([\s\S]*?)<\/a>/)?.[1] ?? '').slice(0, 150),
      period: it.match(/광고집행기간<\/span>\s*<em class="txt">([^<]*)<\/em>/)?.[1] ?? '',
    });
  }
  return ads;
}

async function fetchAds(keyword) {
  const u = new URL('https://ad.search.naver.com/search.naver');
  u.searchParams.set('where', 'ad');
  u.searchParams.set('query', keyword);
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(u, { headers: { 'User-Agent': UA, 'Accept-Language': 'ko-KR,ko;q=0.9' } });
      if (res.ok) return parseAds(await res.text());
      console.error(`  [${keyword}] 응답 ${res.status} (시도 ${attempt}/3)`);
    } catch (e) {
      console.error(`  [${keyword}] 접속 실패: ${e.message} (시도 ${attempt}/3)`);
    }
    await new Promise((r) => setTimeout(r, 3000 * attempt));
  }
  return null;
}

// ---- CSV ----
const cell = (v) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const toCsv = (header, rows) => '﻿' + [header, ...rows].map((r) => r.map(cell).join(',')).join('\n') + '\n';

function parseCsv(text) {
  text = text.replace(/^﻿/, '');
  const rows = []; let row = []; let cur = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows;
}

// ---- 실행 ----
async function main() {
  const [outDir = 'powerlink-out', ...argKeywords] = process.argv.slice(2);
  const fromEnv = (process.env.POWERLINK_KEYWORDS ?? '').split(/[,\n]/).map((s) => s.trim()).filter(Boolean);
  const keywords = [...new Set(argKeywords.length ? argKeywords : fromEnv.length ? fromEnv : DEFAULT_KEYWORDS)];

  const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10); // 한국 날짜
  mkdirSync(join(outDir, '일별'), { recursive: true });

  // 이전 누적 불러오기 (도메인 → 기록)
  const MASTER_HEADER = ['업체명', '홈페이지', '광고 제목', '광고 문구', '광고 집행 기간', '최근 노출 키워드(순위)', '처음 본 날', '마지막 본 날', '본 날 수'];
  const masterPath = join(outDir, '누적.csv');
  const master = new Map();
  if (existsSync(masterPath)) {
    for (const r of parseCsv(readFileSync(masterPath, 'utf8')).slice(1)) {
      if (r.length < MASTER_HEADER.length) continue;
      const domain = adKey(r[1]);
      master.set(domain, { name: r[0], url: r[1], title: r[2], desc: r[3], period: r[4], kw: r[5], first: r[6], last: r[7], days: Number(r[8]) || 1 });
    }
  }

  const daily = [];
  const seenToday = new Map(); // domain → [키워드(순위)]
  const failed = [];
  for (const kw of keywords) {
    const ads = await fetchAds(kw);
    if (!ads) { failed.push(kw); continue; }
    console.log(`- ${kw}: 광고 ${ads.length}개`);
    for (const a of ads) {
      daily.push([today, kw, a.rank, a.name, a.url, a.title, a.desc, a.period]);
      if (!seenToday.has(a.domain)) seenToday.set(a.domain, { ad: a, kws: [] });
      seenToday.get(a.domain).kws.push(`${kw}(${a.rank}위)`);
    }
    await new Promise((r) => setTimeout(r, 2000)); // 네이버에 부담 주지 않게 천천히
  }

  if (daily.length === 0) {
    console.error('광고를 하나도 읽지 못했습니다. 네이버가 접속을 막았거나 화면 구조가 바뀌었을 수 있습니다.');
    process.exit(1);
  }

  const newOnes = [];
  for (const [domain, { ad, kws }] of seenToday) {
    const prev = master.get(domain);
    if (!prev) newOnes.push(ad.name);
    master.set(domain, {
      name: ad.name, url: ad.url, title: ad.title, desc: ad.desc, period: ad.period,
      kw: kws.join(', '),
      first: prev?.first ?? today,
      last: today,
      days: prev ? (prev.last === today ? prev.days : prev.days + 1) : 1,
    });
  }

  // 일별 파일: 오늘 이미 돌았으면 같은 키워드 줄은 새 결과로 바꾼다
  const dailyPath = join(outDir, '일별', `${today}.csv`);
  const DAILY_HEADER = ['날짜', '키워드', '순위', '업체명', '홈페이지', '광고 제목', '광고 문구', '광고 집행 기간'];
  let dailyRows = daily;
  if (existsSync(dailyPath)) {
    const done = new Set(keywords.filter((k) => !failed.includes(k)));
    const keep = parseCsv(readFileSync(dailyPath, 'utf8')).slice(1).filter((r) => r.length >= 8 && !done.has(r[1]));
    dailyRows = [...keep, ...daily];
  }
  writeFileSync(dailyPath, toCsv(DAILY_HEADER, dailyRows));

  // 누적 파일: 최근에 본 순서 → 오래 본 순서
  const sorted = [...master.values()].sort((a, b) => b.last.localeCompare(a.last) || b.days - a.days || a.name.localeCompare(b.name, 'ko'));
  writeFileSync(masterPath, toCsv(MASTER_HEADER, sorted.map((m) => [m.name, m.url, m.title, m.desc, m.period, m.kw, m.first, m.last, m.days])));

  // 한눈에 보기 (GitHub 에서 폴더를 열면 바로 보이는 안내)
  const summary = [
    `# 네이버 파워링크 광고주 — 마지막 수집 ${today}`,
    '',
    `- 오늘 키워드: ${keywords.join(', ')}`,
    `- 오늘 본 광고주: **${seenToday.size}곳** · 그중 처음 보는 곳: **${newOnes.length}곳**`,
    `- 지금까지 모인 광고주: **${master.size}곳** → [누적.csv](누적.csv)`,
    `- 오늘 원본(키워드별 순위): [일별/${today}.csv](일별/${today}.csv)`,
    failed.length ? `- ⚠️ 읽지 못한 키워드: ${failed.join(', ')}` : '',
    '',
    newOnes.length ? `## 오늘 처음 보는 광고주\n\n${newOnes.map((n) => `- ${n}`).join('\n')}` : '',
    '',
    '> 이메일 등 연락처는 모으지 않습니다(정보통신망법 제50조의2). 연락은 각 업체가 열어 둔 제휴·가맹 문의 창구로 하세요.',
    '',
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');
  writeFileSync(join(outDir, 'README.md'), summary);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary + '\n');
  console.log(`\n오늘 ${seenToday.size}곳 (신규 ${newOnes.length}) · 누적 ${master.size}곳`);
  if (failed.length) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) main();

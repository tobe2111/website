// 파워링크 광고주 (src/powerlink.js · src/powerlinkPages.js) — 운영사 영업용.
//
// 지키는 것:
//   · 네이버 광고 목록에서 업체 · 주소 · 문구 · 기간 · 순위를 읽고, 지도 · 블로그처럼 주소를 나눠 쓰는 업체를 합치지 않는다.
//   · 같은 날 다시 돌려도 '본 날 수' 가 늘지 않고, 처음 본 곳만 신규로 센다.
//   · 홈페이지 하단에서 사업자 정보를 읽되 **이메일은 어떤 경로로도 저장하지 않는다** (정보통신망법 제50조의2).
//   · 내부망 · IP · 지도/블로그 주소는 열지 않는다.
//   · 운영사만 화면을 보고, 키워드를 넣으면 바로 한 번 모은다. 엑셀이 수식으로 읽히지 않는다.
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import * as P from "../src/powerlink.js";
import { ensureSchema } from "../src/schema.js";
import { hashPassword } from "../src/crypto.js";

const B = "http://localhost";
const item = (url, site, tit, period = "13~24개월") => `<li data-index="1" class="lst type_subtitle">
  <a class="site" data-nlog-params='{"display_url":"${url}"}'>${site} </a>
  <span class="lnk_tit">${tit}</span>
  <a class="link_desc" href="#"><strong class='hl'>창업</strong> 비용 &amp; 지원</a>
  <div class="period_area"><span class="tit">광고집행기간</span> <em class="txt">${period}</em></div></li>`;
const page = (...items) => `<ul>${items.join("")}</ul>`;

test("광고 목록에서 업체 · 주소 · 문구 · 기간 · 순위를 읽는다", () => {
  const ads = P.parseAds(page(item("https://www.a.co.kr", "가게A", "제목A"), item("https://map.naver.com/p/entry/place/1", "", "치과B", "0~3개월")));
  assert.equal(ads.length, 2);
  assert.deepEqual({ rank: ads[0].rank, name: ads[0].name, key: ads[0].key, desc: ads[0].desc, period: ads[0].period },
    { rank: 1, name: "가게A", key: "a.co.kr", desc: "창업 비용 & 지원", period: "13~24개월" });
  assert.equal(ads[1].name, "치과B", "업체명이 비면 광고 제목으로 채운다");
  assert.equal(P.parseAds(page(item("javascript:alert(1)", "x", "x"))).length, 0, "http(s) 가 아닌 주소는 버린다");
});

test("네이버 지도 · 블로그처럼 여러 업체가 나눠 쓰는 주소는 경로까지 구분한다", () => {
  assert.equal(P.adKey("https://www.shop.com/event?x=1"), "shop.com");
  assert.notEqual(P.adKey("https://map.naver.com/p/entry/place/1"), P.adKey("https://map.naver.com/p/entry/place/2"));
  assert.equal(P.adKey("https://blog.naver.com/abc/"), "blog.naver.com/abc");
});

async function env0() { const env = makeEnv(); await ensureSchema(env.DB); return env; }
const fake = (map) => async (kw) => (map[kw] instanceof Error ? { error: map[kw].message } : { ads: P.parseAds(page(...map[kw])) });

test("모으기 — 처음 본 곳만 신규, 같은 날 다시 돌려도 본 날 수가 늘지 않고, 다음 날엔 는다", async () => {
  const env = await env0(); const db = env.DB;
  await P.addKeyword(db, "  임플란트 ");
  await P.addKeyword(db, "이혼 변호사");
  assert.match((await P.addKeyword(db, "임플란트")).error, /이미/);
  const f1 = fake({ "임플란트": [item("https://a.kr", "A치과", "t"), item("https://a.kr/event", "A치과", "t"), item("https://b.kr", "B치과", "t")], "이혼 변호사": [item("https://law.kr", "C법률", "t")] });
  const r1 = await P.runPowerlinkCollect(env, { fetcher: f1, today: "2026-12-01" });
  assert.deepEqual(r1, { keywords: 2, ok: 2, fresh: 3 }, "a.kr 이 한 키워드에 두 번 나와도 신규는 한 번");
  await P.runPowerlinkCollect(env, { fetcher: f1, today: "2026-12-01" });
  const f2 = fake({ "임플란트": [item("https://b.kr", "B치과", "t"), item("https://d.kr", "D치과", "t")], "이혼 변호사": new Error("네이버 응답 403") });
  const r2 = await P.runPowerlinkCollect(env, { fetcher: f2, today: "2026-12-02" });
  assert.deepEqual(r2, { keywords: 2, ok: 1, fresh: 1 });
  const all = await P.listAds(db, { today: "2026-12-02" });
  const by = Object.fromEntries(all.map((r) => [r.key, r]));
  assert.equal(by["b.kr"].days, 2);
  assert.equal(by["a.kr"].days, 1);
  assert.equal(by["b.kr"].ranks, "임플란트(1위)");
  assert.equal(by["a.kr"].ranks, "임플란트(1위), 임플란트(2위)", "마지막으로 본 날의 순위");
  assert.deepEqual(await P.counts(db, "2026-12-02"), { total: 4, today: 2, fresh: 1 });
  assert.deepEqual((await P.listAds(db, { onlyNew: true, today: "2026-12-02" })).map((r) => r.key), ["d.kr"]);
  assert.deepEqual((await P.listAds(db, { keyword: "이혼 변호사" })).map((r) => r.key), ["law.kr"]);
  const kw = (await P.listKeywords(db)).find((k) => k.keyword === "이혼 변호사");
  assert.equal(kw.last_error, "네이버 응답 403", "실패한 키워드는 이유가 남는다");
});

const FOOTER = `<html><body><main>본문 010-9999-8888 123-45-67890</main>
<footer><div class="info"><span>상호명 : (주)바른치과</span> <span>대표자 : 홍길동</span>
<span>사업자등록번호 : 214-86-12345</span><br>주소 : 서울특별시 서초구 서초대로 123, 4층
<p>대표전화 02-1234-5678 | 팩스 02-1234-5679 | 이메일 : help@barun.kr</p>
<p>통신판매업 신고번호 : 2024-서울서초-0001</p>
<a href="/partner">제휴 문의</a> <a href="mailto:biz@barun.kr">가맹 문의 메일</a></div></footer></body></html>`;

test("홈페이지 하단에서 사업자 정보를 읽고, 이메일은 남기지 않는다", () => {
  const i = P.parseFooter(FOOTER, "https://barun.kr/");
  assert.equal(i.biz_name, "(주)바른치과");
  assert.equal(i.ceo, "홍길동");
  assert.equal(i.biz_no, "214-86-12345", "본문의 숫자가 아니라 하단의 번호");
  assert.equal(i.address, "서울특별시 서초구 서초대로 123, 4층");
  assert.equal(i.phone, "02-1234-5678");
  assert.equal(i.mail_order_no, "2024-서울서초-0001");
  assert.equal(i.inquiry_url, "https://barun.kr/partner", "mailto 링크가 아니라 문의 페이지");
  assert.ok(!JSON.stringify(i).includes("@"), "어떤 칸에도 이메일이 없다");
  // 이메일이 다른 칸 안에 섞여 와도 지운다
  const j = P.parseFooter("<footer>상호 : 좋은가게 sales@good.kr | 대표 : 김씨</footer>");
  assert.equal(j.biz_name, "좋은가게");
  // <footer> 가 없으면 문서 끝 쪽에서 찾는다
  assert.equal(P.parseFooter(`<div>${"본문 ".repeat(10)}</div><div>사업자번호 110-81-00001 | 전화 1588-1234</div>`).biz_no, "110-81-00001");
});

test("내부망 · IP · 지도/블로그 주소는 열지 않는다", () => {
  for (const bad of ["http://127.0.0.1/", "http://10.0.0.1", "https://localhost", "http://169.254.169.254/latest", "https://a.kr:8443/", "ftp://a.kr", "https://user:pw@a.kr", "https://map.naver.com/p/1", "https://blog.naver.com/x"])
    assert.equal(P.footerTarget(bad), null, bad);
  assert.equal(P.footerTarget("http://www.shop.co.kr/")?.hostname, "www.shop.co.kr");
});

test("5분 작업 — 몇 곳씩 하단 정보를 채우고, 지도 광고는 열지 않고 표시만 한다", async () => {
  const env = await env0(); const db = env.DB;
  await P.addKeyword(db, "임플란트");
  await P.runPowerlinkCollect(env, { fetcher: fake({ "임플란트": [item("https://map.naver.com/p/1", "", "지도치과"), item("https://barun.kr", "바른", "t"), item("https://bad.kr", "나쁜", "t")] }), today: "2026-12-01" });
  const opened = [];
  const fetcher = async (url) => { opened.push(url); return url.includes("bad") ? { error: "응답 500" } : { info: { ...P.parseFooter(FOOTER, url), biz_name: "속임 x@y.kr" } }; };
  const r = await P.runFooterFill(env, { fetcher, limit: 4 });
  assert.deepEqual(r, { opened: 2, found: 1 });
  assert.ok(!opened.some((u) => u.includes("map.naver")), "지도 주소는 열지 않는다");
  const rows = Object.fromEntries((await D.all(db, "SELECT * FROM powerlink_ads")).map((x) => [x.key, x]));
  assert.equal(rows["barun.kr"].biz_no, "214-86-12345");
  assert.equal(rows["barun.kr"].biz_name, "속임", "저장 직전에도 이메일을 지운다");
  assert.ok(!JSON.stringify(rows).includes("@"), "DB 어디에도 이메일이 없다");
  assert.equal(rows["bad.kr"].footer_error, "응답 500");
  assert.match(rows["map.naver.com/p/1"].footer_error, /홈페이지가 아님/);
  assert.deepEqual(await P.runFooterFill(env, { fetcher, limit: 4 }), { opened: 0, found: 0 }, "한 번 읽은 곳은 30일 동안 다시 열지 않는다");
});

test("엑셀(CSV) — 수식으로 읽히지 않고, 하단 정보 칸이 붙는다", () => {
  const csv = P.toCsv([{ name: "=HYPERLINK(\"x\")", url: "https://a.kr", ranks: "임플란트(1위)", days: 1, biz_no: "214-86-12345", inquiry_url: "https://a.kr/p" }]);
  assert.ok(csv.startsWith("﻿업체명,"));
  assert.match(csv, /사업자등록번호/);
  assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
  assert.ok(!/이메일/.test(csv.split("\r\n")[0]), "이메일 칸은 없다");
});

async function superLogin(env) {
  const pw = await hashPassword("super1234");
  await D.createUser(env.DB, { email: "boss@p.kr", passwordHash: pw.hash, salt: pw.salt, name: "운영", role: "SUPERADMIN", associationId: null });
  const g = await worker.fetch(new Request(B + "/login"), env);
  const seed = (g.headers.getSetCookie?.() || []).find((c) => c.startsWith("sc_csrf_seed="))?.split(";")[0] || "";
  const tk = (/name="_csrf" value="([^"]+)"/.exec(await g.text()) || [])[1];
  const r = await worker.fetch(new Request(B + "/login", { method: "POST", headers: { cookie: seed, origin: B, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ _csrf: tk, email: "boss@p.kr", password: "super1234" }) }), env);
  const jar = [seed, ...(r.headers.getSetCookie?.() || []).map((c) => c.split(";")[0])].join("; ");
  return {
    get: (path) => worker.fetch(new Request(B + path, { headers: { cookie: jar } }), env),
    post: (path, body) => worker.fetch(new Request(B + path, { method: "POST", headers: { cookie: jar, origin: B, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ _csrf: tk, ...body }) }), env),
  };
}

test("운영사 화면 — 운영사만 보고, 키워드를 넣으면 바로 모아 표에 뜨며, 엑셀로 받는다", async () => {
  const env = makeEnv();
  const anon = await worker.fetch(new Request(B + "/super/powerlink"), env);
  assert.notEqual(anon.status, 200, "로그인 안 하면 못 본다");
  const s = await superLogin(env);
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => (String(u.url || u).startsWith("https://ad.search.naver.com/")
    ? new Response(page(item("https://barun.kr", "바른치과", "임플란트 잘하는 곳")), { headers: { "content-type": "text/html" } })
    : new Response("no", { status: 404 }));
  try {
    const add = await s.post("/super/powerlink/keyword", { keyword: "임플란트" });
    assert.equal(add.status, 303);
    assert.match(decodeURIComponent(add.headers.get("location")), /광고 1개, 그중 처음 보는 곳 1곳/);
    const html = await (await s.get("/super/powerlink")).text();
    assert.match(html, /바른치과/);
    assert.match(html, /임플란트\(1위\)/);
    assert.match(html, /읽는 중/);
    const csv = await s.get("/super/powerlink/export?kw=" + encodeURIComponent("임플란트"));
    assert.match(csv.headers.get("content-type"), /text\/csv/);
    assert.match(await csv.text(), /barun\.kr/);
    const rm = await s.post("/super/powerlink/keyword/remove", { keyword: "임플란트" });
    assert.match(decodeURIComponent(rm.headers.get("location")), /뺐습니다/);
    assert.equal((await P.listKeywords(env.DB)).length, 0);
    assert.match(await (await s.get("/super")).text(), /href="\/super\/powerlink"/, "운영사 콘솔에서 들어갈 수 있다");
  } finally { globalThis.fetch = real; }
});

test("5분 작업 — 키워드를 몇 개씩만, 오늘 안 읽은 것만, 09시부터 읽는다 · '모두 다시' 는 목록에만 올린다", async () => {
  const env = await env0(); const db = env.DB;
  for (const k of ["a", "b", "c"]) await P.addKeyword(db, k);
  const seen = [];
  const fetcher = async (kw) => { seen.push(kw); return { ads: P.parseAds(page(item(`https://${kw}.kr`, kw, "t"))) }; };
  const at = (h) => Date.UTC(2026, 11, 3, h - 9, 0); // 12/3 h시(KST)
  // 등록만 하고 한 번도 안 읽은 키워드는 09시 전이라도 읽는다(넣자마자 비어 있지 않게)
  assert.equal((await P.runKeywordTick(env, { fetcher, nowMs: at(7), limit: 2 })).keywords, 2);
  assert.equal((await P.runKeywordTick(env, { fetcher, nowMs: at(7), limit: 2 })).keywords, 1);
  assert.equal((await P.runKeywordTick(env, { fetcher, nowMs: at(8), limit: 2 })).keywords, 0, "이미 읽은 것은 09시 전에 다시 읽지 않는다");
  // 다음 날 09시부터 다시 — 한 번에 2개씩
  await D.run(db, "UPDATE powerlink_keywords SET last_run_at='2026-12-02 01:00:00'");
  assert.equal((await P.runKeywordTick(env, { fetcher, nowMs: at(8), limit: 2 })).keywords, 0, "09시 전엔 쉰다");
  assert.equal((await P.runKeywordTick(env, { fetcher, nowMs: at(9), limit: 2 })).keywords, 2);
  assert.equal((await P.runKeywordTick(env, { fetcher, nowMs: at(9), limit: 2 })).keywords, 1);
  assert.equal((await P.runKeywordTick(env, { fetcher, nowMs: at(10), limit: 2 })).keywords, 0, "오늘 다 읽었으면 쉰다");
  await P.requeueAll(db);
  assert.equal((await P.runKeywordTick(env, { fetcher, nowMs: at(10), limit: 5 })).keywords, 3, "'모두 다시' 뒤엔 다시 읽는다");
  assert.equal(seen.length, 9);
});

test("구글 시트 연결 — 주소 속 열쇠가 맞을 때만 표를 주고, 새로 만들면 옛 주소는 끊긴다", async () => {
  const env = makeEnv();
  const s = await superLogin(env);
  await ensureSchema(env.DB);
  await P.addKeyword(env.DB, "임플란트");
  await P.collectKeyword(env.DB, "임플란트", { fetcher: fake({ "임플란트": [item("https://barun.kr", "바른치과", "t")] }) });
  await D.run(env.DB, "UPDATE powerlink_ads SET biz_no='214-86-12345'");
  assert.equal((await worker.fetch(new Request(B + "/powerlink/feed/anything"), env)).status, 404, "주소를 만들기 전엔 아무것도 안 준다");
  await s.post("/super/powerlink/feed", {});
  const html = await (await s.get("/super/powerlink")).text();
  const url = (/=IMPORTDATA\(&quot;([^&]+)&quot;\)/.exec(html) || [])[1];
  assert.ok(url && url.startsWith(B + "/powerlink/feed/"), "화면에 시트 수식이 뜬다");
  const ok = await worker.fetch(new Request(url), env);
  assert.equal(ok.status, 200);
  assert.match(ok.headers.get("content-type"), /text\/csv/);
  const csv = await ok.text();
  assert.ok(csv.startsWith("업체명,"), "시트 첫 칸이 깨지지 않게 BOM 없이");
  assert.match(csv, /barun\.kr/); assert.match(csv, /214-86-12345/);
  assert.ok(!csv.includes("@"));
  assert.equal((await worker.fetch(new Request(url.slice(0, -1) + (url.endsWith("A") ? "B" : "A")), env)).status, 404, "한 글자만 달라도 안 준다");
  await s.post("/super/powerlink/feed", {});
  assert.equal((await worker.fetch(new Request(url), env)).status, 404, "새로 만들면 옛 주소는 끊긴다");
});

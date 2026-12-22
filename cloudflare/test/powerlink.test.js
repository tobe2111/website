// 파워링크 광고주 (src/powerlink.js · src/powerlinkPages.js), 운영사 영업용.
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

test("모으기, 처음 본 곳만 신규, 같은 날 다시 돌려도 본 날 수가 늘지 않고, 다음 날엔 는다", async () => {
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
  assert.equal(by["a.kr"].ranks, "임플란트(1위)", "마지막으로 본 날의 순위, 같은 키워드 두 칸이면 좋은 순위 하나만");
  assert.deepEqual(await P.counts(db, "2026-12-02"), { total: 4, today: 2, fresh: 1 });
  assert.deepEqual((await P.listAds(db, { onlyNew: true, today: "2026-12-02" })).map((r) => r.key), ["d.kr"]);
  assert.deepEqual((await P.listAds(db, { keyword: "이혼 변호사" })).map((r) => r.key), ["law.kr"]);
  const kw = (await P.listKeywords(db)).find((k) => k.keyword === "이혼 변호사");
  assert.equal(kw.last_error, "네이버 응답 403", "실패한 키워드는 이유가 남는다");
});

const FOOTER = `<html><body><main>본문 010-9999-8888 123-45-67890</main>
<footer><div class="info"><span>상호명 : (주)바른치과</span> <span>대표자 : 홍길동</span>
<span>사업자등록번호 : 214-86-12341</span><br>주소 : 서울특별시 서초구 서초대로 123, 4층
<p>대표전화 02-1234-5678 | 팩스 02-1234-5679 | 이메일 : help@barun.kr</p>
<p>통신판매업 신고번호 : 2024-서울서초-0001</p>
<a href="/partner">제휴 문의</a> <a href="mailto:biz@barun.kr">가맹 문의 메일</a></div></footer></body></html>`;

test("홈페이지 하단에서 사업자 정보를 읽고, 이메일은 남기지 않는다", () => {
  const i = P.parseFooter(FOOTER, "https://barun.kr/");
  assert.equal(i.biz_name, "(주)바른치과");
  assert.equal(i.ceo, "홍길동");
  assert.equal(i.biz_no, "214-86-12341", "본문의 숫자가 아니라 하단의 번호");
  assert.equal(i.address, "서울특별시 서초구 서초대로 123, 4층");
  assert.equal(i.phone, "02-1234-5678");
  assert.equal(i.mail_order_no, "2024-서울서초-0001");
  assert.equal(i.inquiry_url, "https://barun.kr/partner", "mailto 링크가 아니라 문의 페이지");
  const { emails, has_email, ...stored } = i; // emails 는 동의한 곳에서만 저장된다(runFooterFill), 저장되는 칸에는 없다
  assert.ok(!JSON.stringify(stored).includes("@"), "저장되는 어떤 칸에도 이메일이 없다");
  assert.equal(has_email, true, "하단에 이메일이 있다는 사실만 남긴다");
  assert.ok(Array.isArray(emails));
  // 이메일이 다른 칸 안에 섞여 와도 지운다
  const j = P.parseFooter("<footer>상호 : 좋은가게 sales@good.kr | 대표 : 김씨</footer>");
  assert.equal(j.biz_name, "좋은가게");
  // <footer> 가 없으면 문서 끝 쪽에서 찾는다
  assert.equal(P.parseFooter(`<div>${"본문 ".repeat(10)}</div><div>사업자번호 110-81-00005 | 전화 1588-1234</div>`).biz_no, "110-81-00005");
});

test("내부망 · IP · 지도/블로그 주소는 열지 않는다", () => {
  for (const bad of ["http://127.0.0.1/", "http://10.0.0.1", "https://localhost", "http://169.254.169.254/latest", "https://a.kr:8443/", "ftp://a.kr", "https://user:pw@a.kr", "https://map.naver.com/p/1", "https://blog.naver.com/x"])
    assert.equal(P.footerTarget(bad), null, bad);
  assert.equal(P.footerTarget("http://www.shop.co.kr/")?.hostname, "www.shop.co.kr");
});

test("플레이스 · 지도는 업체 홈페이지 링크를 찾아 그리로 넘어간다 (블로그 · 카페 · SNS 는 제외)", () => {
  // 플레이스/지도만 대상으로 삼는다, 블로그 · 카페 · 예약 · 외부 홈페이지는 placeTarget 이 아니다
  assert.equal(P.placeTarget("https://map.naver.com/p/entry/place/123")?.hostname, "map.naver.com");
  assert.equal(P.placeTarget("https://m.place.naver.com/place/456/home")?.hostname, "m.place.naver.com");
  for (const no of ["https://blog.naver.com/x", "https://cafe.naver.com/y", "https://booking.naver.com/z", "https://www.shop.co.kr/", "https://instagram.com/a"])
    assert.equal(P.placeTarget(no), null, no);
  // ① 데이터 키(homePage · website …)에서 업체 홈페이지를 뽑는다
  assert.equal(P.placeHomepage(`<script>window.__APOLLO__={"place":{"homePage":"https://good-shop.co.kr/","name":"좋은가게"}}</script>`), "https://good-shop.co.kr/");
  assert.equal(P.placeHomepage(`{"websiteUrl":"http://barun.kr/intro"}`), "http://barun.kr/intro");
  // ② '홈페이지' 라고 쓰인 링크에서 뽑는다
  assert.equal(P.placeHomepage(`<a href="https://realsite.kr/">홈페이지</a>`), "https://realsite.kr/");
  // 네이버/SNS/스마트스토어·대형몰 주소는 업체 홈페이지로 치지 않는다(남의 번호 방지)
  assert.equal(P.placeHomepage(`<a href="https://blog.naver.com/me">홈페이지</a><a href="https://instagram.com/me">웹사이트</a>`), "");
  assert.equal(P.placeHomepage(`{"homePage":"https://smartstore.naver.com/abc"}`), "");
  assert.equal(P.placeHomepage(`{"homePage":"https://coupang.com/x"}`), "");
  // 아무 외부 주소나 줍지 않는다, 이름표 없는 링크는 무시
  assert.equal(P.placeHomepage(`<a href="https://ad-tracker.io/x">쿠폰받기</a>`), "");
  assert.equal(P.placeHomepage(`<div>홈페이지 링크 없는 플레이스</div>`), "");
});

test("5분 작업, 몇 곳씩 하단 정보를 채우고, 블로그 · 카페 광고는 열지 않고 표시만 한다", async () => {
  // 플레이스/지도는 이제 업체 홈페이지 링크를 따라가 열지만(fetchFooter 안에서), 블로그·카페는 번호가 없어 그대로 건너뛴다.
  const env = await env0(); const db = env.DB;
  await P.addKeyword(db, "임플란트");
  await P.runPowerlinkCollect(env, { fetcher: fake({ "임플란트": [item("https://blog.naver.com/x", "", "블로그치과"), item("https://barun.kr", "바른", "t"), item("https://bad.kr", "나쁜", "t")] }), today: "2026-12-01" });
  const opened = [];
  const fetcher = async (url) => { opened.push(url); return url.includes("bad") ? { error: "응답 500" } : { info: { ...P.parseFooter(FOOTER, url), biz_name: "속임 x@y.kr" } }; };
  const r = await P.runFooterFill(env, { fetcher, limit: 4 });
  assert.deepEqual([r.opened, r.found], [2, 1]);
  assert.ok(!opened.some((u) => u.includes("blog.naver")), "블로그 주소는 열지 않는다");
  const rows = Object.fromEntries((await D.all(db, "SELECT * FROM powerlink_ads")).map((x) => [x.key, x]));
  assert.equal(rows["barun.kr"].biz_no, "214-86-12341");
  assert.equal(rows["barun.kr"].biz_name, "속임", "저장 직전에도 이메일을 지운다");
  assert.ok(!JSON.stringify(rows).includes("@"), "DB 어디에도 이메일이 없다");
  assert.equal(rows["bad.kr"].footer_error, "응답 500");
  assert.match(rows["blog.naver.com/x"].footer_error, /홈페이지가 아님/);
  const again = await P.runFooterFill(env, { fetcher, limit: 4 });
  assert.deepEqual([again.opened, again.found], [0, 0], "한 번 읽은 곳은 30일 동안 다시 열지 않는다");
});

test("필터 안 거치고 저장된 가짜 이메일을 버전 올림 때 소급 정리한다 (모든 출처, 하단·공공원부)", async () => {
  const env = await env0(); const db = env.DB;
  await P.addKeyword(db, "렌탈");
  await P.runPowerlinkCollect(env, { fetcher: fake({ "렌탈": [
    item("https://fake.kr", "가짜", "t"), item("https://real.kr", "진짜", "t"), item("https://pub.kr", "공공", "t")] }), today: "2026-12-01" });
  // #339 필터 생기기 전처럼 가짜/진짜 이메일을 직접 심는다(biz_no 를 넣어 버전 게이트의 biz_no='' 재읽기 대상에서 뺀다).
  await D.run(db, "UPDATE powerlink_ads SET biz_no='214-86-12341', email='help@imweb.me', email_source='footer_consent', footer_at=datetime('now') WHERE key='fake.kr'");
  await D.run(db, "UPDATE powerlink_ads SET biz_no='214-86-12341', email='boss@real.kr', email_source='footer_consent', footer_at=datetime('now') WHERE key='real.kr'");
  await D.run(db, "UPDATE powerlink_ads SET biz_no='214-86-12341', email='fraud@netlify.com', email_source='public', footer_at=datetime('now') WHERE key='pub.kr'");
  await D.setSetting(db, "powerlink_footer_v", "1"); // 옛 버전, 버전 게이트(소급 정리)가 돌게
  await P.runFooterFill(env, { fetcher: async () => ({ info: P.parseFooter("") }), limit: 8 }); // 다시 읽어도 새 이메일 없음
  const rows = Object.fromEntries((await D.all(db, "SELECT key, email, email_source FROM powerlink_ads")).map((x) => [x.key, x]));
  assert.equal(rows["fake.kr"].email, "", "하단 출처(footer_consent)의 플랫폼 가짜 이메일은 지워진다");
  assert.equal(rows["real.kr"].email, "boss@real.kr", "하단 출처의 진짜 이메일은 남는다");
  assert.equal(rows["pub.kr"].email, "", "공공원부(public) 출처의 플랫폼 가짜도 v6부터 소급 정리된다");
});

test("엑셀(CSV), 수식으로 읽히지 않고, 하단 정보 칸이 붙는다", () => {
  const csv = P.toCsv([{ name: "=HYPERLINK(\"x\")", url: "https://a.kr", ranks: "임플란트(1위)", days: 1, biz_no: "214-86-12341", inquiry_url: "https://a.kr/p" }]);
  assert.ok(csv.startsWith("﻿업체명,"));
  assert.match(csv, /사업자등록번호/);
  assert.match(csv, /"'=HYPERLINK\(""x""\)"/);
  assert.match(csv.split("\r\n")[0], /이메일 \(확인용 · 영업 메일 발송 금지\)/, "이메일 칸은 경고와 함께만 있다");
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

test("운영사 화면, 운영사만 보고, 키워드를 넣으면 바로 모아 표에 뜨며, 엑셀로 받는다", async () => {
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

test("5분 작업, 키워드를 몇 개씩만, 오늘 안 읽은 것만, 09시부터 읽는다 · '모두 다시' 는 목록에만 올린다", async () => {
  const env = await env0(); const db = env.DB;
  for (const k of ["a", "b", "c"]) await P.addKeyword(db, k);
  const seen = [];
  const fetcher = async (kw) => { seen.push(kw); return { ads: P.parseAds(page(item(`https://${kw}.kr`, kw, "t"))) }; };
  const at = (h) => Date.UTC(2026, 11, 3, h - 9, 0); // 12/3 h시(KST)
  // 등록만 하고 한 번도 안 읽은 키워드는 09시 전이라도 읽는다(넣자마자 비어 있지 않게)
  assert.equal((await P.runKeywordTick(env, { fetcher, nowMs: at(7), limit: 2 })).keywords, 2);
  assert.equal((await P.runKeywordTick(env, { fetcher, nowMs: at(7), limit: 2 })).keywords, 1);
  assert.equal((await P.runKeywordTick(env, { fetcher, nowMs: at(8), limit: 2 })).keywords, 0, "이미 읽은 것은 09시 전에 다시 읽지 않는다");
  // 다음 날 09시부터 다시, 한 번에 2개씩
  await D.run(db, "UPDATE powerlink_keywords SET last_run_at='2026-12-02 01:00:00'");
  assert.equal((await P.runKeywordTick(env, { fetcher, nowMs: at(8), limit: 2 })).keywords, 0, "09시 전엔 쉰다");
  assert.equal((await P.runKeywordTick(env, { fetcher, nowMs: at(9), limit: 2 })).keywords, 2);
  assert.equal((await P.runKeywordTick(env, { fetcher, nowMs: at(9), limit: 2 })).keywords, 1);
  assert.equal((await P.runKeywordTick(env, { fetcher, nowMs: at(10), limit: 2 })).keywords, 0, "오늘 다 읽었으면 쉰다");
  await P.requeueAll(db);
  assert.equal((await P.runKeywordTick(env, { fetcher, nowMs: at(10), limit: 5 })).keywords, 3, "'모두 다시' 뒤엔 다시 읽는다");
  assert.equal(seen.length, 9);
});

test("구글 시트 연결, 주소 속 열쇠가 맞을 때만 표를 주고, 새로 만들면 옛 주소는 끊긴다", async () => {
  const env = makeEnv();
  const s = await superLogin(env);
  await ensureSchema(env.DB);
  await P.addKeyword(env.DB, "임플란트");
  await P.collectKeyword(env.DB, "임플란트", { fetcher: fake({ "임플란트": [item("https://barun.kr", "바른치과", "t")] }) });
  await D.run(env.DB, "UPDATE powerlink_ads SET biz_no='214-86-12341'");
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
  assert.match(csv, /barun\.kr/); assert.match(csv, /214-86-12341/);
  assert.ok(!csv.includes("@"));
  assert.equal((await worker.fetch(new Request(url.slice(0, -1) + (url.endsWith("A") ? "B" : "A")), env)).status, 404, "한 글자만 달라도 안 준다");
  await s.post("/super/powerlink/feed", {});
  assert.equal((await worker.fetch(new Request(url), env)).status, 404, "새로 만들면 옛 주소는 끊긴다");
});

// ---------- 키워드 추천 ----------
test("키워드 추천, 경쟁 '높음' 이고 광고가 많이 붙는 것만, 광고 많은 순으로", async () => {
  const list = [
    { relKeyword: "임플란트", monthlyPcQcCnt: 10000, monthlyMobileQcCnt: 50000, compIdx: "높음", plAvgDepth: 15 },
    { relKeyword: "임플란트가격", monthlyPcQcCnt: "< 10", monthlyMobileQcCnt: 300, compIdx: "높음", plAvgDepth: 15 },
    { relKeyword: "치아", monthlyPcQcCnt: 900, monthlyMobileQcCnt: 900, compIdx: "중간", plAvgDepth: 15 },
    { relKeyword: "치과추천", monthlyPcQcCnt: 100, monthlyMobileQcCnt: 100, compIdx: "높음", plAvgDepth: 3 },
    { relKeyword: "강남치과", monthlyPcQcCnt: 100, monthlyMobileQcCnt: 100, compIdx: "높음", plAvgDepth: 12 },
  ];
  assert.deepEqual(P.rankSuggestions(list).map((k) => k.keyword), ["임플란트", "임플란트가격", "강남치과"]);
  assert.equal(P.rankSuggestions(list)[1].searches, 305, "'< 10' 같은 값도 숫자로");

  assert.match((await P.suggestKeywords({}, "치과")).error, /열쇠/, "열쇠가 없으면 이유를 말한다");
  const env = { NAVER_ADS_API_KEY: "k", NAVER_ADS_SECRET: "s", NAVER_ADS_CUSTOMER_ID: "123" };
  let called = "";
  const fetchImpl = async (u, init) => { called = String(u); assert.equal(init.headers["X-Customer"], "123"); return new Response(JSON.stringify({ keywordList: list })); };
  const r = await P.suggestKeywords(env, "치과, 임플 란트, 치과", { fetchImpl });
  assert.deepEqual(r.seeds, ["치과", "임플란트"], "띄어쓰기를 빼고 겹친 것은 한 번");
  assert.match(called, /\/keywordstool\?hintKeywords=%EC%B9%98%EA%B3%BC%2C%EC%9E%84%ED%94%8C%EB%9E%80%ED%8A%B8&showDetail=1$/);
  assert.equal(r.list.length, 3);
});

test("키워드 여러 개 한 번에, 겹친 것 · 상한 넘는 것은 건너뛰고, 5분 작업이 차례로 읽는다", async () => {
  const env = await env0(); const db = env.DB;
  await P.addKeyword(db, "a");
  const r = await P.addKeywords(db, "a, b\nc,, b ");
  assert.deepEqual(r, { added: ["b", "c"], skipped: ["a"] });
  for (let i = 0; i < P.MAX_KEYWORDS; i++) await P.addKeyword(db, "k" + i);
  assert.equal((await P.listKeywords(db)).length, P.MAX_KEYWORDS, "상한에서 멈춘다");
});

// ---------- 구글 시트 직접 쓰기 ----------
import * as G from "../src/powerlinkSheet.js";
async function serviceAccount() {
  const kp = await crypto.subtle.generateKey({ name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const der = Buffer.from(await crypto.subtle.exportKey("pkcs8", kp.privateKey)).toString("base64");
  const pem = `-----BEGIN PRIVATE KEY-----\n${der.match(/.{1,64}/g).join("\n")}\n-----END PRIVATE KEY-----\n`;
  return { pub: kp.publicKey, json: JSON.stringify({ type: "service_account", client_email: "bot@proj.iam.gserviceaccount.com", private_key: pem }) };
}
const SHEET = "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit#gid=0";

test("시트 설정, 주소 · 열쇠를 검사하고, 비밀키는 잠가서 저장한다", async () => {
  const env = await env0(); const db = env.DB;
  assert.equal(G.sheetIdOf(SHEET), "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789");
  assert.equal(G.sheetIdOf("https://example.com"), "");
  assert.match(G.parseServiceAccount("{").error, /JSON/);
  assert.match(G.parseServiceAccount('{"type":"user"}').error, /서비스 계정/);
  const sa = await serviceAccount();
  assert.match((await G.saveConfig(env, db, { sheet: "nope", json: sa.json })).error, /시트 주소/);
  const ok = await G.saveConfig(env, db, { sheet: SHEET, json: sa.json });
  assert.equal(ok.email, "bot@proj.iam.gserviceaccount.com");
  const stored = await D.getSetting(db, "powerlink_sheet_cfg");
  assert.ok(!stored.includes("PRIVATE KEY") && !stored.includes(JSON.parse(sa.json).private_key.slice(40, 80)), "비밀키가 날것으로 저장되지 않는다");
  assert.ok((await G.saveConfig(env, db, { sheet: SHEET, json: "" })).id, "열쇠를 비워 두면 그대로 둔다");
});

test("시트에 쓰기, 구글 로그인(서명 확인) → 2,000줄씩 → 줄이 줄면 꼬리를 지운다 · 공유 안 했으면 알려 준다 · 1시간에 한 번", async () => {
  const env = await env0(); const db = env.DB;
  const sa = await serviceAccount();
  await G.saveConfig(env, db, { sheet: SHEET, json: sa.json });
  for (let i = 0; i < 2500; i++) await D.run(db, "INSERT INTO powerlink_ads (key,name,url,first_seen,last_seen,days) VALUES (?,?,?,?,?,1)", `s${i}.kr`, `=업체${i}`, `https://s${i}.kr`, "2026-12-01", "2026-12-01");
  const calls = [];
  let deny = false;
  const fetchImpl = async (u, init) => {
    u = String(u); calls.push({ u, init });
    if (u === "https://oauth2.googleapis.com/token") {
      const jwt = new URLSearchParams(init.body).get("assertion").split(".");
      const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", sa.pub, Buffer.from(jwt[2], "base64url"), new TextEncoder().encode(`${jwt[0]}.${jwt[1]}`));
      const claims = JSON.parse(Buffer.from(jwt[1], "base64url"));
      assert.ok(ok, "JWT 서명이 서비스 계정 열쇠로 확인된다");
      assert.equal(claims.iss, "bot@proj.iam.gserviceaccount.com");
      assert.equal(claims.scope, "https://www.googleapis.com/auth/spreadsheets");
      return new Response(JSON.stringify({ access_token: "tok" }));
    }
    if (deny) return new Response(JSON.stringify({ error: { message: "The caller does not have permission" } }), { status: 403 });
    assert.equal(init.headers.authorization, "Bearer tok");
    return new Response("{}");
  };
  const r1 = await G.pushToSheet(env, db, { fetchImpl });
  assert.deepEqual(r1, { rows: 2501 });
  assert.ok(calls.some((c) => c.u.endsWith("/values/A2502:AZ:clear")), "처음 쓸 때도 아래에 원래 있던 줄을 지운다(손으로 넣은 줄이 남지 않게)");
  const puts = calls.filter((c) => c.init.method === "PUT" && !c.u.includes("'"));   // 맨 왼쪽 탭(이름 없는 범위)만
  assert.deepEqual(puts.map((c) => c.u.replace(/^.*\/values\//, "")), ["A1?valueInputOption=RAW", "A2001?valueInputOption=RAW"]);
  const first = JSON.parse(puts[0].init.body).values;
  assert.equal(first.length, 2000);
  assert.equal(first[0][0], "업체명");
  assert.equal(first[1][0].startsWith("'"), false, "시트에는 있는 그대로(RAW) 보내므로 ' 를 붙이지 않는다");
  // 줄이 줄면 꼬리를 지운다
  await D.run(db, "DELETE FROM powerlink_ads WHERE CAST(substr(key, 2) AS INTEGER) >= 100");
  calls.length = 0;
  assert.deepEqual(await G.pushToSheet(env, db, { fetchImpl }), { rows: 101 });
  assert.ok(calls.some((c) => c.u.endsWith("/values/A102:AZ:clear")), "지난번 2,501줄 → 101줄: 102줄부터 끝까지 지운다");
  // 표가 시트 끝까지 꽉 차면 구글은 '지울 범위가 시트 밖' 이라고 400 을 준다, 지울 게 없다는 뜻이지 실패가 아니다(12-06 실제로 1,130줄에서 멈춤)
  const full = async (u, init) => String(u).includes(":clear")
    ? new Response(JSON.stringify({ error: { message: "Range ('광고주'!A102:AZ) exceeds grid limits. Max rows: 101, max columns: 26" } }), { status: 400 })
    : fetchImpl(u, init);
  assert.deepEqual(await G.pushToSheet(env, db, { fetchImpl: full }), { rows: 101 }, "꽉 찬 시트도 멈추지 않는다");
  // 1시간 안에는 다시 보내지 않는다
  assert.deepEqual(await G.syncIfDue(env, { fetchImpl }), { skipped: "not-due" });
  // 한 시간 뒤, 단, 한국시간 01~08시(밤)는 쉰다. 밤에 걸리면 낮으로 민다
  let later = Date.now() + 61 * 60e3;
  const kh = (ms) => new Date(ms + 9 * 3600e3).getUTCHours();
  const night = (() => { let t = later; while (kh(t) < 1 || kh(t) >= 9) t += 3600e3; return t; })();
  assert.deepEqual(await G.syncIfDue(env, { fetchImpl, nowMs: night }), { skipped: "night" }, "밤에는 시트를 쉰다(D1 읽기 절약)");
  while (kh(later) >= 1 && kh(later) < 9) later += 3600e3;
  assert.equal((await G.syncIfDue(env, { fetchImpl, nowMs: later })).rows, 101);
  // 공유를 안 했으면 무엇을 해야 하는지 말한다, 상태에도 남는다
  deny = true;
  const bad = await G.pushToSheet(env, db, { fetchImpl });
  assert.match(bad.error, /bot@proj\.iam\.gserviceaccount\.com 을 '편집자'로/);
  assert.match((await G.getState(db)).error, /편집자/);
  assert.deepEqual(await G.syncIfDue({ DB: (await env0()).DB }, { fetchImpl }), { skipped: "not-configured" });
});

test("운영사 화면, 추천 받아 고른 키워드를 한 번에 등록 · 시트 연결 저장하면 바로 보낸다", async () => {
  const env = { ...makeEnv(), NAVER_ADS_API_KEY: "k", NAVER_ADS_SECRET: "s", NAVER_ADS_CUSTOMER_ID: "123" };
  const s = await superLogin(env);
  const sa = await serviceAccount();
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => {
    u = String(u.url || u);
    if (u.startsWith("https://api.searchad.naver.com/keywordstool")) return new Response(JSON.stringify({ keywordList: [
      { relKeyword: "임플란트", monthlyPcQcCnt: 1, monthlyMobileQcCnt: 1, compIdx: "높음", plAvgDepth: 15 },
      { relKeyword: "치아교정", monthlyPcQcCnt: 1, monthlyMobileQcCnt: 1, compIdx: "높음", plAvgDepth: 14 }] }));
    if (u.startsWith("https://oauth2.googleapis.com/")) return new Response(JSON.stringify({ access_token: "t" }));
    if (u.startsWith("https://sheets.googleapis.com/")) return new Response("{}");
    return new Response("no", { status: 404 });
  };
  try {
    const html = await (await s.get("/super/powerlink?seed=" + encodeURIComponent("치과"))).text();
    assert.match(html, /name="kw" value="임플란트"/);
    assert.match(html, /name="kw" value="치아교정"/);
    const bulk = await s.post("/super/powerlink/keyword/bulk", { kw: "임플란트" });
    assert.match(decodeURIComponent(bulk.headers.get("location")), /키워드 1개를 넣었습니다/);
    assert.deepEqual((await P.listKeywords(env.DB)).map((k) => k.keyword), ["임플란트"]);
    const again = await (await s.get("/super/powerlink?seed=" + encodeURIComponent("치과"))).text();
    assert.match(again, /value="임플란트" disabled/, "이미 등록한 것은 고를 수 없게");
    const save = await s.post("/super/powerlink/sheet", { sheet: SHEET, json: sa.json });
    assert.match(decodeURIComponent(save.headers.get("location")), /시트에 \d+곳을 보냈습니다/);
    const after = await (await s.get("/super/powerlink")).text();
    assert.match(after, /bot@proj\.iam\.gserviceaccount\.com/);
    assert.ok(!after.includes("PRIVATE KEY"), "열쇠를 화면에 다시 보여 주지 않는다");
  } finally { globalThis.fetch = real; }
});

// ---------- 키워드 자동 선정 ----------
test("자동 선정, 목표까지 채우고, 2주 지나 광고가 적은 자동 키워드만 빼며, 뺀 것은 다시 넣지 않는다 · 하루 1회", async () => {
  const base = await env0(); const db = base.DB;
  const env = { DB: db, NAVER_ADS_API_KEY: "k", NAVER_ADS_SECRET: "s", NAVER_ADS_CUSTOMER_ID: "1" };
  const pool = { 창업: ["창업A", "창업B", "창업C"], 치과: ["치과A", "치과B"] };
  const depth = { 창업A: 15, 창업B: 14, 창업C: 4, 치과A: 13, 치과B: 12, 수동: 15 };
  const fetchImpl = async (u) => {
    const seeds = decodeURIComponent(/hintKeywords=([^&]+)/.exec(String(u))[1]).split(",");
    const list = seeds.flatMap((s) => (pool[s] || []).concat(["수동"])).map((k) => ({ relKeyword: k, monthlyPcQcCnt: 100, monthlyMobileQcCnt: 100, compIdx: "높음", plAvgDepth: depth[k] }));
    return new Response(JSON.stringify({ keywordList: list }));
  };
  await P.addKeyword(db, "수동");
  await P.saveAutoSettings(db, { on: false });
  assert.deepEqual(await P.runAutoKeywords(env, { fetchImpl }), { skipped: "off" }, "운영사가 끄면 돌지 않는다");
  await P.saveAutoSettings(db, { on: true, seeds: "창업, 치과", target: 3 });
  const t0 = Date.UTC(2026, 11, 3, 0);
  const r1 = await P.runAutoKeywords(env, { fetchImpl, nowMs: t0 });
  assert.deepEqual(r1.added, ["창업A", "창업B", "치과A"], "광고 많은 순으로 목표 3개까지, 광고가 적은 '창업C'(4개)는 넣지 않는다");
  const kws = await P.listKeywords(db);
  assert.equal(kws.find((k) => k.keyword === "수동").auto, 0);
  assert.deepEqual(await P.runAutoKeywords(env, { fetchImpl, nowMs: t0 + 3 * 3600e3 }), { skipped: "not-due" }, "하루에 한 번");
  // 2주 뒤: 창업A 는 광고가 많이 붙고(하루 20개), 창업B · 치과A 는 적다(하루 2개). '수동' 도 적지만 사람이 넣었으니 남긴다
  await D.run(db, "UPDATE powerlink_keywords SET created_at='2026-12-01 00:00:00'");
  for (let d = 0; d < 3; d++) {
    const day = `2026-12-1${d}`;
    for (let r = 1; r <= 20; r++) await D.run(db, "INSERT INTO powerlink_hits VALUES (?,?,?,?)", day, "창업A", r, `a${r}.kr`);
    for (const kw of ["창업B", "치과A", "수동"]) for (let r = 1; r <= 2; r++) await D.run(db, "INSERT INTO powerlink_hits VALUES (?,?,?,?)", day, kw, r, `b${r}.kr`);
  }
  const r2 = await P.runAutoKeywords(env, { fetchImpl, nowMs: Date.UTC(2026, 11, 17, 0) });
  assert.deepEqual(r2.removed.sort(), ["창업B", "치과A"]);
  assert.deepEqual(r2.added, ["치과B"], "빈자리를 채우되, 방금 뺀 것은 다시 넣지 않는다");
  assert.deepEqual((await P.listKeywords(db)).map((k) => k.keyword).sort(), ["수동", "창업A", "치과B"]);
});

test("운영사 화면, 자동 선정을 켜면 바로 한 번 고르고, 표에 '자동' 이 붙는다", async () => {
  const env = { ...makeEnv(), NAVER_ADS_API_KEY: "k", NAVER_ADS_SECRET: "s", NAVER_ADS_CUSTOMER_ID: "1" };
  const s = await superLogin(env);
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => (String(u.url || u).includes("/keywordstool")
    ? new Response(JSON.stringify({ keywordList: [{ relKeyword: "임플란트", monthlyPcQcCnt: 1, monthlyMobileQcCnt: 1, compIdx: "높음", plAvgDepth: 15 }] }))
    : new Response("no", { status: 404 }));
  try {
    const html0 = await (await s.get("/super/powerlink")).text();
    assert.match(html0, /value="창업, 가맹, 프랜차이즈/, "업종 단어가 미리 채워져 있다");
    await s.post("/super/powerlink/auto", { on: "0", seeds: "치과", target: "50" }); // 기본이 켜짐(2026-12-05)이라 먼저 끈다
    const on = await s.post("/super/powerlink/auto", { on: "1", seeds: "치과", target: "50" });
    assert.match(decodeURIComponent(on.headers.get("location")), /자동 선정을 켰습니다\. 키워드 1개를 골라 넣고/);
    const html = await (await s.get("/super/powerlink")).text();
    assert.match(html, /임플란트<\/b><\/a> <span class="badge badge-info">자동<\/span>/);
    assert.match(html, /키워드 자동 선정 <span class="badge badge-ok">켜짐/);
  } finally { globalThis.fetch = real; }
});

// ---------- 이메일 붙이기 (확인용) ----------
test("이메일 붙이기, 사업자번호로 100개씩 묻고, 공공 원부 출처만 받으며, 못 찾은 곳은 하루 한 번씩 7일까지", async () => {
  const base = await env0(); const db = base.DB;
  const ins = (key, biz) => D.run(db, "INSERT INTO powerlink_ads (key,name,url,first_seen,last_seen,days,biz_no) VALUES (?,?,?,?,?,1,?)", key, key, "https://" + key, "2026-12-01", "2026-12-01", biz);
  for (let i = 0; i < 600; i++) { const n = String(1000000000 + i); await ins(`s${i}.kr`, `${n.slice(0, 3)}-${n.slice(3, 5)}-${n.slice(5)}`); }
  await ins("same1.kr", "999-88-77777"); await ins("same2.kr", "9998877777"); // 한 본사의 두 사이트
  await ins("nobiz.kr", "");
  assert.deepEqual(await P.runEmailLookup({ DB: db }), { skipped: "no-key" });
  const env = { DB: db, URDEAL_LOOKUP_KEY: "k".repeat(20) };
  const sent = [];
  const fetchImpl = async (u, init) => {
    assert.equal(String(u), P.EMAIL_LOOKUP_URL);
    assert.equal(init.headers["x-lookup-key"], "k".repeat(20));
    const nos = JSON.parse(init.body).business_nos; sent.push(nos);
    const matches = [];
    if (nos.includes("9998877777")) matches.push({ business_no: "999-88-77777", email: "biz@head.co.kr", source: "commerce" });
    if (nos.includes("1000000000")) matches.push({ business_no: "1000000000", email: "scraped@site.kr", source: "homepage" }); // 홈페이지 출처는 버린다
    if (nos.includes("1000000001")) matches.push({ business_no: "1000000001", email: "not an email", source: "govreg" });   // 이메일 모양이 아니면 버린다
    return new Response(JSON.stringify({ success: true, matches }));
  };
  const t0 = Date.UTC(2026, 11, 3, 0);
  const r = await P.runEmailLookup(env, { fetchImpl, nowMs: t0 });
  assert.equal(sent.length, 7, "100개씩 나눠 보낸다(601개 → 7번)");
  assert.equal(sent[0].length, 100);
  assert.ok(sent.flat().every((n) => /^\d{10}$/.test(n)), "숫자 10자리만 보낸다");
  assert.equal(sent.flat().filter((n) => n === "9998877777").length, 1, "같은 사업자번호는 한 번만");
  assert.equal(r.matched, 1);
  const get = async (k) => ({ ...(await D.first(db, "SELECT email, email_source, email_tries FROM powerlink_ads WHERE key=?", k)) });
  assert.deepEqual(await get("same1.kr"), { email: "biz@head.co.kr", email_source: "commerce", email_tries: 1 });
  assert.equal((await get("same2.kr")).email, "biz@head.co.kr", "같은 본사의 다른 사이트에도 붙는다");
  assert.equal((await get("s0.kr")).email, "", "홈페이지에서 긁은 이메일은 받지 않는다");
  // 같은 날 다시 돌리면 묻지 않고, 다음 날엔 못 찾은 곳만 다시 묻는다
  sent.length = 0;
  assert.equal((await P.runEmailLookup(env, { fetchImpl, nowMs: t0 + 3600e3 })).asked, 0);
  await P.runEmailLookup(env, { fetchImpl, nowMs: t0 + 86400e3 });
  assert.ok(!sent.flat().includes("9998877777"), "찾은 곳은 다시 묻지 않는다");
  assert.equal(sent.flat().length, 600);
  for (let d = 2; d < 10; d++) await P.runEmailLookup(env, { fetchImpl, nowMs: t0 + d * 86400e3 });
  assert.equal((await get("s5.kr")).email_tries, P.EMAIL_MAX_TRIES, "정해진 횟수까지만 묻는다");
  assert.equal(P.EMAIL_MAX_TRIES, 2, "대표: 이메일 없는 곳은 과감히 포기, 처음 + 다음 날 한 번");
  // 열쇠가 틀리면 이유를 남긴다
  const bad = await P.runEmailLookup({ ...env }, { fetchImpl: async () => new Response("no", { status: 401 }), nowMs: t0 + 30 * 86400e3 });
  assert.equal(bad.asked, 0, "7번 다 물은 곳은 더 묻지 않는다");
  await ins("new.kr", "123-45-67890");
  const bad2 = await P.runEmailLookup(env, { fetchImpl: async () => new Response("no", { status: 401 }), nowMs: t0 + 31 * 86400e3 });
  assert.match(bad2.error, /열쇠를 거절/);
});

test("이메일은 '확인용 · 발송 금지' 표시와 함께만 보이고, 메일 쓰기 링크로 만들지 않는다 · 09시 작업은 콘솔 열쇠를 쓴다", async () => {
  const env = makeEnv();
  const s = await superLogin(env);
  await ensureSchema(env.DB);
  await D.run(env.DB, "INSERT INTO powerlink_ads (key,name,url,first_seen,last_seen,days,biz_no,email,email_source,footer_at) VALUES ('a.kr','가게','https://a.kr','2026-12-01','2026-12-01',1,'214-86-12341','biz@a.kr','commerce','2026-12-01 00:00:00')");
  const html = await (await s.get("/super/powerlink")).text();
  assert.match(html, /이메일 biz@a\.kr <span class="badge badge-wait">확인용 · 영업 메일 발송 금지<\/span>/);
  assert.ok(!/mailto:biz@a\.kr/.test(html), "누르면 메일이 써지는 링크가 아니다");
  assert.match(html, /동의 없이 영업 · 광고 메일을 보내면 불법/);
  // 운영사 콘솔에 넣은 유어딜 열쇠가 09시 작업에서도 쓰인다
  const { storeKey } = await import("../src/keys.js");
  await storeKey(env.DB, "URDEAL_LOOKUP_KEY", "x".repeat(24));
  const real = globalThis.fetch; let used = "";
  globalThis.fetch = async (u, init) => { if (String(u.url || u) === P.EMAIL_LOOKUP_URL) { used = init.headers["x-lookup-key"]; return new Response(JSON.stringify({ matches: [] })); } return new Response("{}", { status: 404 }); };
  try {
    await D.run(env.DB, "UPDATE powerlink_ads SET email='' WHERE key='a.kr'");
    const { runDaily } = await import("../src/scheduled.js");
    const out = await runDaily(env);
    assert.equal(used, "x".repeat(24));
    assert.equal(out.powerlink.email.asked, 1);
  } finally { globalThis.fetch = real; }
});

// ---------- 쇼핑검색광고 · 대형몰 빼기 ----------
const shopItem = ({ mallName, mallId, mallUrl, productUrl, productName, ad = true }) =>
  `{"slotType":"CARD","data":{"cardType":"X",${ad ? '"sourceType":"AD","sasType":"SHOPPING",' : '"sourceType":"ORGANIC",'}"productName":"${productName}",`
  + `"productUrl":{"pcUrl":"${productUrl.replace(/\//g, "\\u002F")}"},"mallName":"${mallName}","mallUrl":{"pcUrl":"${mallUrl.replace(/\//g, "\\u002F")}"},"mallId":"${mallId}"}}`;
const SHOP_PAGE = "<script>" + [
  shopItem({ mallName: "교복몰", mallId: "gyobok", mallUrl: "http://gyobokmall.co.kr/", productUrl: "https://gyobokmall.co.kr/goods/1?utm=naver", productName: "경성 원피스" }),
  shopItem({ mallName: "로엠", mallId: "ncp_abc", mallUrl: "https://smartstore.naver.com/roem", productUrl: "https://smartstore.naver.com/main/products/1", productName: "스마트스토어 상품" }),
  shopItem({ mallName: "홈앤쇼핑", mallId: "hnsmall", mallUrl: "http://www.hnsmall.com/x", productUrl: "https://www.hnsmall.com/goods/2", productName: "홈쇼핑 상품" }),
  shopItem({ mallName: "교복몰", mallId: "gyobok", mallUrl: "http://gyobokmall.co.kr/", productUrl: "https://gyobokmall.co.kr/goods/3", productName: "같은 몰 두 번째" }),
  shopItem({ mallName: "광고아님", mallId: "x", mallUrl: "https://free.kr/", productUrl: "https://free.kr/1", productName: "일반 상품", ad: false }),
  shopItem({ mallName: "딘트", mallId: "dint", mallUrl: "https://www.dint.co.kr/", productUrl: "https://www.dint.co.kr/p/9", productName: "딘트 원피스" }),
].join(",") + "</script>";

test("쇼핑검색광고, 광고 표시가 붙은 것만, 스마트스토어 · 대형몰은 빼고, 몰마다 한 번", () => {
  const ads = P.parseShoppingAds(SHOP_PAGE);
  assert.deepEqual(ads.map((a) => [a.rank, a.name, a.url, a.key]), [
    [101, "교복몰", "https://gyobokmall.co.kr/", "gyobokmall.co.kr"],
    [102, "딘트", "https://www.dint.co.kr/", "dint.co.kr"],
  ]);
  assert.equal(ads[0].title, "경성 원피스");
  for (const u of ["https://www.coupang.com/vp/1", "http://m.gmarket.co.kr/", "https://smartstore.naver.com/x", "https://shop.hnsmall.com/"])
    assert.ok(P.excludedHost(u), u);
  for (const u of ["https://dint.co.kr", "https://notcoupang.com", "https://coupang.com.fake.kr"])
    assert.ok(!P.excludedHost(u), u);
  assert.equal(P.rankLabel("원피스", 3), "원피스(3위)");
  assert.equal(P.rankLabel("원피스", 102), "원피스(쇼핑 2위)");
});

test("파워링크 + 쇼핑 함께, 대형몰은 파워링크에서도 빼고, 둘 다 하는 업체는 '파워링크,쇼핑' · 광고 문구를 덮지 않는다", async () => {
  const env = await env0(); const db = env.DB;
  await P.addKeyword(db, "원피스");
  const fetcher = fake({ "원피스": [item("https://www.dint.co.kr", "딘트", "딘트 공식몰"), item("https://www.coupang.com/np/search", "쿠팡", "쿠팡 원피스"), item("https://sicline.co.kr", "시크라인", "t")] });
  const shopFetcher = async () => ({ ads: P.parseShoppingAds(SHOP_PAGE) });
  const r = await P.collectKeyword(db, "원피스", { fetcher, shopFetcher, today: "2026-12-03" });
  assert.equal(r.count, 4, "파워링크 2(쿠팡 빠짐) + 쇼핑 2");
  assert.equal(r.shop, 2);
  const rows = Object.fromEntries((await P.listAds(db, { today: "2026-12-03" })).map((x) => [x.key, x]));
  assert.ok(!rows["coupang.com"], "쿠팡은 모으지 않는다");
  assert.equal(rows["dint.co.kr"].ad_types, "파워링크,쇼핑");
  assert.equal(rows["dint.co.kr"].title, "딘트 공식몰", "쇼핑 상품 이름이 파워링크 광고 제목을 덮지 않는다");
  assert.equal(rows["dint.co.kr"].ranks, "원피스(1위), 원피스(쇼핑 2위)");
  assert.equal(rows["gyobokmall.co.kr"].ad_types, "쇼핑");
  assert.equal(rows["sicline.co.kr"].ad_types, "파워링크");
  assert.deepEqual((await P.listAds(db, { shop: true })).map((x) => x.key).sort(), ["dint.co.kr", "gyobokmall.co.kr"]);
  assert.match(P.toCsv(await P.listAds(db, {})).split("\r\n")[0], /^﻿업체명,홈페이지,광고 종류,/);
  // 쇼핑을 못 읽어도 파워링크는 쌓이고, 이유가 남는다
  await P.collectKeyword(db, "원피스", { fetcher, shopFetcher: async () => ({ error: "네이버 쇼핑 응답 403" }), today: "2026-12-04" });
  assert.match((await P.listKeywords(db))[0].last_error, /쇼핑검색광고는 못 읽음\(네이버 쇼핑 응답 403\)/);
});

// ---------- 열쇠를 찾는 길 · 열쇠가 없을 때 ----------
test("키워드 도구 열쇠, 대행사 고객번호가 비어도 광고 리포트 고객 계정으로 부른다", async () => {
  const env0_ = await env0(); const db = env0_.DB;
  const env = { DB: db, NAVER_ADS_API_KEY: "k", NAVER_ADS_SECRET: "s" }; // 대행사 고객번호(NAVER_ADS_CUSTOMER_ID) 없음
  assert.equal(await P.keywordToolAccess(env, db), null, "광고 고객도 없으면 못 부른다");
  await D.run(db, "INSERT INTO ads_clients (customer_id, name, added_at, token) VALUES ('777', '고객', '2026-12-01', 'tok777')");
  assert.deepEqual(await P.keywordToolAccess(env, db), { cid: "777", creds: null });
  let customer = "";
  const fetchImpl = async (u, init) => { customer = init.headers["X-Customer"]; return new Response(JSON.stringify({ keywordList: [] })); };
  const r = await P.suggestKeywords(env, "치과", { fetchImpl, db });
  assert.ok(!r.error);
  assert.equal(customer, "777");
});

test("자동 선정, 열쇠가 아예 없으면 업종 단어 자체를 키워드로 넣고, 실패해 멈춰 있던 것도 바로 다시 한다", async () => {
  const base = await env0(); const db = base.DB;
  const env = { DB: db };
  await P.saveAutoSettings(db, { on: true, seeds: "임플란트, 변호사", target: 10, shopTarget: 0 });
  // 예전 판처럼 '열쇠 없음' 으로 실패한 채 멈춰 있던 상태, 일주일이 안 지났어도 다시 한다
  await D.setSetting(db, P.AUTO_KEY, JSON.stringify({ ...(await P.autoSettings(db)), last: new Date(Date.UTC(2026, 11, 2)).toISOString(), lastAdded: 0, lastError: "열쇠 없음" }));
  const r = await P.runAutoKeywords(env, { nowMs: Date.UTC(2026, 11, 5) });
  assert.deepEqual(r.added, ["임플란트", "변호사"], "업종 단어를 키워드로");
  assert.match(r.error, /열쇠가 없어/);
  const kws = await P.listKeywords(db);
  assert.ok(kws.every((k) => k.auto === 1));
  assert.deepEqual(await P.runAutoKeywords(env, { nowMs: Date.UTC(2026, 11, 5, 5) }), { skipped: "not-due" }, "넣는 데 성공했으면 다음 날 다시");
});

test("자동 선정, 광고비가 큰 순(클릭 × 광고 수)으로 고르고, 목표가 차면 약한 것을 날마다 갈아 끼우며, 잘 붙는 키워드를 씨앗으로 넓혀 간다", async () => {
  // 광고 수는 같아도 클릭이 많은 쪽이 먼저
  const ranked = P.rankSuggestions([
    { relKeyword: "적게", compIdx: "높음", plAvgDepth: 15, monthlyAvePcClkCnt: 10, monthlyAveMobileClkCnt: 10 },
    { relKeyword: "많이", compIdx: "높음", plAvgDepth: 12, monthlyAvePcClkCnt: 300, monthlyAveMobileClkCnt: 900 },
  ]);
  assert.deepEqual(ranked.map((k) => [k.keyword, k.spend]), [["많이", 14400], ["적게", 300]]);

  const base = await env0(); const db = base.DB;
  const env = { DB: db, NAVER_ADS_API_KEY: "k", NAVER_ADS_SECRET: "s", NAVER_ADS_CUSTOMER_ID: "1" };
  const asked = [];
  const fetchImpl = async (u) => {
    const seeds = decodeURIComponent(/hintKeywords=([^&]+)/.exec(String(u))[1]).split(","); asked.push(...seeds);
    const out = [];
    if (seeds.includes("치과")) out.push({ relKeyword: "새키워드", compIdx: "높음", plAvgDepth: 15, monthlyAvePcClkCnt: 999, monthlyAveMobileClkCnt: 999 });
    if (seeds.includes("잘붙음")) out.push({ relKeyword: "눈덩이", compIdx: "높음", plAvgDepth: 15, monthlyAvePcClkCnt: 50, monthlyAveMobileClkCnt: 50 });
    return new Response(JSON.stringify({ keywordList: out }));
  };
  await P.saveAutoSettings(db, { on: true, seeds: "치과", target: 2, shopTarget: 0 });
  for (const kw of ["약함", "잘붙음"]) await P.addKeyword(db, kw, { auto: true });
  await D.run(db, "UPDATE powerlink_keywords SET created_at='2026-11-01 00:00:00'");
  // 최근 일주일: '잘붙음' 은 하루 20개(하지만 갈아 끼우는 기준 15개 이상이라 남김), '약함' 은 하루 6개(기준 5개는 넘어 정리 대상은 아님)
  for (let d = 1; d <= 3; d++) {
    for (let r = 1; r <= 20; r++) await D.run(db, "INSERT INTO powerlink_hits VALUES (?,?,?,?)", `2026-12-0${d}`, "잘붙음", r, `g${r}.kr`);
    for (let r = 1; r <= 6; r++) await D.run(db, "INSERT INTO powerlink_hits VALUES (?,?,?,?)", `2026-12-0${d}`, "약함", r, `w${r}.kr`);
  }
  const r = await P.runAutoKeywords(env, { fetchImpl, nowMs: Date.UTC(2026, 11, 5) });
  assert.deepEqual(r.removed, ["약함"], "목표가 차 있어 가장 약한 것을 비운다");
  assert.equal(r.added[0], "새키워드", "빈자리에 광고비가 가장 큰 후보");
  assert.ok(r.added.includes("눈덩이"), "목표가 다 차 있었으니 오늘 목표가 늘어 잘 붙는 키워드에서 넓힌 후보도 들어온다");
  assert.equal((await P.autoSettings(db)).target, 2 + P.AUTO_GROW_PER_DAY.biz);
  assert.ok(asked.includes("잘붙음"), "잘 붙는 키워드를 씨앗으로도 묻는다");
});

test("자동 선정, 광고는 많아도 연락처(사업자번호)가 안 나오는 키워드를 먼저 빼고, 연락처가 잘 나오는 키워드를 씨앗으로 넓힌다", async () => {
  const base = await env0(); const db = base.DB;
  const env = { DB: db, NAVER_ADS_API_KEY: "k", NAVER_ADS_SECRET: "s", NAVER_ADS_CUSTOMER_ID: "1" };
  const asked = [];
  const fetchImpl = async (u) => { asked.push(...decodeURIComponent(/hintKeywords=([^&]+)/.exec(String(u))[1]).split(",")); return new Response(JSON.stringify({ keywordList: [] })); };
  await P.saveAutoSettings(db, { on: true, seeds: "치과", target: 3, shopTarget: 0 });
  for (const kw of ["법무사", "인테리어", "학원"]) await P.addKeyword(db, kw, { auto: true });
  await D.run(db, "UPDATE powerlink_keywords SET created_at='2026-11-01 00:00:00'");
  const ad = (key, biz) => D.run(db, "INSERT INTO powerlink_ads (key,name,url,first_seen,last_seen,days,footer_at,biz_no) VALUES (?,?,?,'2026-12-01','2026-12-04',1,'2026-12-04 01:00:00',?)", key, key, `https://${key}/`, biz);
  // 셋 다 하루 20개 광고(광고 수로는 약하지 않다). 법무사: 20곳 읽어 1곳만 번호 · 인테리어: 20곳 중 16곳 · 학원: 20곳 중 10곳
  for (let r = 1; r <= 20; r++) {
    await ad(`law${r}.kr`, r === 1 ? "214-86-12341" : "");
    await ad(`int${r}.kr`, r <= 16 ? "214-86-12341" : "");
    await ad(`aca${r}.kr`, r <= 10 ? "214-86-12341" : "");
    for (let d = 1; d <= 3; d++) {
      await D.run(db, "INSERT INTO powerlink_hits VALUES (?,?,?,?)", `2026-12-0${d}`, "법무사", r, `law${r}.kr`);
      await D.run(db, "INSERT INTO powerlink_hits VALUES (?,?,?,?)", `2026-12-0${d}`, "인테리어", r, `int${r}.kr`);
      await D.run(db, "INSERT INTO powerlink_hits VALUES (?,?,?,?)", `2026-12-0${d}`, "학원", r, `aca${r}.kr`);
    }
  }
  assert.equal(P.contactPoor({ read: 20, contact: 1 }), true);
  assert.equal(P.contactPoor({ read: 3, contact: 0 }), false, "몇 곳 안 읽었으면 아직 판단하지 않는다");
  const r = await P.runAutoKeywords(env, { fetchImpl, nowMs: Date.UTC(2026, 11, 5) });
  assert.deepEqual(r.removed, ["법무사"], "연락처가 안 나오는 키워드만 뺀다");
  assert.equal(asked[asked.indexOf("치과") + 1], "인테리어", "연락처가 가장 많이 나온 키워드가 첫 씨앗");
});

test("자동 선정, 기본이 켜짐이고, 키워드가 0개면 5분 크론이 09시를 기다리지 않고 바로 채운다 · 네이버 오류여도 업종 단어로 시작한다", async () => {
  assert.equal(P.AUTO_DEFAULT.on, true, "2026-12-05 대표 지시: 키워드도 자동으로");
  const base = await env0(); const db = base.DB;
  const env = { DB: db, NAVER_ADS_API_KEY: "k", NAVER_ADS_SECRET: "s", NAVER_ADS_CUSTOMER_ID: "1" };
  const fetchImpl = async () => new Response("server error", { status: 500 }); // 네이버가 실패해도
  const r = await P.ensureKeywords(env, { fetchImpl, nowMs: Date.UTC(2026, 11, 5, 15) });
  assert.ok(r.added.length > 0, "업종 단어로라도 수집을 시작한다");
  assert.deepEqual(r.added.slice(0, P.AUTO_DEFAULT.seeds.length), P.AUTO_DEFAULT.seeds, "업종 단어 먼저");
  assert.deepEqual(r.added.slice(P.AUTO_DEFAULT.seeds.length), P.AUTO_DEFAULT.shopSeeds, "상품 단어도 함께");
  assert.deepEqual(await P.ensureKeywords(env, { fetchImpl, nowMs: Date.UTC(2026, 11, 5, 16) }), { skipped: "has-keywords" }, "키워드가 있고 방금 채웠으면 아무것도 안 한다");
  // 목표(220 · 180)보다 모자라면 6시간 뒤에 다시 채우러 간다, 다음 날 09시까지 기다리지 않는다
  const again = await P.ensureKeywords(env, { fetchImpl, nowMs: Date.UTC(2026, 11, 5, 15) + P.AUTO_REFILL_HOURS * 3600e3 });
  assert.ok(!again.skipped, "모자라면 다시 채운다");
  const db2 = (await env0()).DB;
  await P.saveAutoSettings(db2, { on: false });
  assert.deepEqual(await P.ensureKeywords({ DB: db2 }, { fetchImpl }), { skipped: "off" }, "운영사가 끄면 채우지 않는다");
});

test("자동 선정, 상품 키워드는 따로 목표를 두고(auto=2) 업종 자리를 뺏지 않으며, 대형몰 이름이 든 키워드는 넣지 않는다 · 처음 켜면 바로 채운다", async () => {
  const base = await env0(); const db = base.DB;
  const env = { DB: db, NAVER_ADS_API_KEY: "k", NAVER_ADS_SECRET: "s", NAVER_ADS_CUSTOMER_ID: "1" };
  const fetchImpl = async (u) => {
    const seeds = decodeURIComponent(/hintKeywords=([^&]+)/.exec(String(u))[1]).split(",");
    const out = [];
    if (seeds.includes("치과")) out.push({ relKeyword: "치과임플란트", compIdx: "높음", plAvgDepth: 15, monthlyAvePcClkCnt: 100, monthlyAveMobileClkCnt: 100 });
    if (seeds.includes("화장품")) for (const [k, c] of [["쿠팡화장품", 99999], ["수분크림", 5000], ["선크림", 4000], ["토너", 10]])
      out.push({ relKeyword: k, compIdx: "높음", plAvgDepth: 15, monthlyAvePcClkCnt: c, monthlyAveMobileClkCnt: c });
    return new Response(JSON.stringify({ keywordList: out }));
  };
  // 업종 키워드만 이미 꽉 차 있는 상태(오늘 아침 자동 선정이 끝난 뒤 이 판이 올라온 경우)
  await D.setSetting(db, P.AUTO_KEY, JSON.stringify({ on: true, custom: true, seeds: ["치과"], target: 1, last: new Date(Date.UTC(2026, 11, 6)).toISOString(), lastAdded: 1 }));
  await P.addKeyword(db, "치과", { auto: true });
  const cfg = await P.autoSettings(db);
  assert.equal(cfg.shopTarget, 180, "예전에 저장한 설정에도 상품 기본값이 붙는다");
  await P.saveAutoSettings(db, { on: true, shopSeeds: "화장품", shopTarget: 2 });
  const r = await P.ensureKeywords(env, { fetchImpl, nowMs: Date.UTC(2026, 11, 6, 2) });
  assert.deepEqual(r.added, ["수분크림", "선크림"], "상품은 광고비 큰 순 · 대형몰 이름 키워드는 빼고 · 목표 2개");
  const kws = await P.listKeywords(db);
  assert.deepEqual(kws.filter((k) => k.auto === 2).map((k) => k.keyword).sort(), ["선크림", "수분크림"]);
  assert.deepEqual(kws.filter((k) => k.auto === 1).map((k) => k.keyword), ["치과"], "업종 자리는 그대로");
  assert.deepEqual(await P.ensureKeywords(env, { fetchImpl }), { skipped: "has-keywords" }, "한 번 채운 뒤에는 09시 일일 작업에 맡긴다");
  assert.equal(P.excludedKeyword("무신사 세일"), true);
  assert.equal(P.excludedKeyword("수분크림"), false);
  // 두 갈래 합은 등록 상한을 넘지 않는다 · 상품 0 이면 안 쓴다
  const s2 = await P.saveAutoSettings(db, { on: true, target: P.MAX_KEYWORDS, shopTarget: 50 });
  assert.equal(s2.shopTarget, 0);
});

test("5분 크론이 키워드 비어 있음 확인을 부른다", async () => {
  const src = (await import("node:fs")).readFileSync(new URL("../src/scheduled.js", import.meta.url), "utf8");
  assert.match(src, /ensureKeywords\(await \(await import\("\.\/keys\.js"\)\)\.withStoredKeys\((?:env|e), (?:env|e)\.DB, null\), \{ nowMs: now \}\)/);
});


// ---------- 사업자번호를 더 잘 찾기 ----------
test("사업자번호, 공정위 링크 · 여러 표기 · 스크립트 데이터에서 찾고, 검산이 안 맞는 숫자는 버린다", () => {
  assert.equal(P.validBizNo("1208147521"), "120-81-47521");
  assert.equal(P.validBizNo("120-81-47520"), "", "마지막 자리가 틀리면 버린다");
  assert.equal(P.validBizNo("010-1234-5678"), "", "전화번호는 사업자번호가 아니다");
  // ① 하단 글자에는 없고 '사업자정보확인' 링크에만 있는 경우
  assert.equal(P.parseFooter(`<footer>상호 : 가게 <a href="https://www.ftc.go.kr/bizCommPop.do?wrkr_no=1208147521&amp;x=1">사업자정보확인</a></footer>`).biz_no, "120-81-47521");
  // ② 여러 표기, 점 · 띄어쓰기 · 붙여 쓰기 · 전각 숫자 · 영어 이름표
  for (const t of ["사업자등록번호 120.81.47521", "사업자 등록 번호 : 120 81 47521", "사업자번호1208147521", "사업자 등록 번호 : １２０．８１．４７５２１", "Business License No. 120-81-47521", "등록번호) 120－81－47521"])
    assert.equal(P.parseFooter(`<footer><p>${t}</p></footer>`).biz_no, "120-81-47521", t);
  // ③ 화면을 스크립트로 그려 하단 글자가 HTML 에 없는 사이트
  assert.equal(P.parseFooter(`<div id="app"></div><script>window.__DATA__={"shop":{"bizNo":"120-81-47521","name":"x"}}</script>`).biz_no, "120-81-47521");
  // 검산이 안 맞는 이름표 없는 숫자는 줍지 않는다
  assert.equal(P.parseFooter(`<footer>주문문의 123-45-67890</footer>`).biz_no, "");
  // 못 찾았을 때 '왜'인지 진단할 하단 본문 표본을 남긴다, 단, 이메일은 지운다(정보통신망법).
  const miss = P.parseFooter(`<footer>고객센터 1588-0000 · 메일 hi@shop.kr · 평일 10-18시</footer>`);
  assert.equal(miss.biz_no, "");
  assert.ok(miss.foot_sample.includes("고객센터") && miss.foot_sample.includes("평일"), "하단 본문이 표본에 담긴다");
  assert.ok(!miss.foot_sample.includes("@") && !miss.foot_sample.includes("hi@shop"), "표본에서 이메일은 지워진다");
  assert.equal(P.parseFooter("").foot_sample, "", "읽을 게 없으면 표본도 비어 기존 메모가 그대로 쓰인다");
});

test("첫 화면에 없으면 같은 사이트의 한 페이지를 더 본다, 프레임 · 회사소개 · 상위 도메인 순, 다른 사이트로는 안 간다", () => {
  const n = (h, u = "https://shop.kr/") => P.nextPageFor(h, u)?.toString() || "";
  assert.equal(n(`<frameset><frame src="/main.html"></frameset>`), "https://shop.kr/main.html");
  assert.equal(n(`<meta http-equiv="refresh" content="0; url=/home">`), "https://shop.kr/home");
  assert.equal(n(`<a href="/company/about">회사 소개</a> <a href="https://evil.kr/about">회사소개</a>`), "https://shop.kr/company/about");
  assert.equal(n(`<a href="https://other.kr/terms">이용약관</a>`), "", "다른 사이트의 페이지는 열지 않는다");
  assert.equal(n(``, "https://landing.bossam.co.kr/"), "https://bossam.co.kr/", "광고용 하위 주소면 본 사이트 첫 화면");
  assert.equal(n(``, "https://www.shop.kr/"), "");
});

test("홈페이지 읽기, 첫 화면에 번호가 없으면 회사소개를 더 열어 빈 칸만 채운다 · 한 곳에 4번까지만", async () => {
  const real = globalThis.fetch; const opened = [];
  globalThis.fetch = async (u) => {
    u = String(u); opened.push(u);
    const html = u.endsWith("/about") ? "<footer>사업자등록번호 120-81-47521 | 대표 : 김바른</footer>"
      : `<footer>상호 : 바른몰 | 대표 : 홍길동 | <a href="/about">회사소개</a></footer>`;
    return new Response(html, { headers: { "content-type": "text/html" } });
  };
  try {
    const r = await P.fetchFooter("https://barunmall.kr/");
    assert.deepEqual(opened, ["https://barunmall.kr/", "https://barunmall.kr/about"]);
    assert.equal(r.info.biz_no, "120-81-47521");
    assert.equal(r.info.ceo, "홍길동", "첫 화면에서 읽은 칸은 덮지 않는다");
    // 끝없이 넘겨 주는 사이트는 4번에서 멈춘다
    opened.length = 0;
    globalThis.fetch = async (u) => { opened.push(String(u)); return new Response("", { status: 302, headers: { location: `/r${opened.length}` } }); };
    assert.match((await P.fetchFooter("https://loop.kr/")).error, /넘겨 주기/);
    assert.equal(opened.length, P.FOOTER_FETCH_BUDGET);
  } finally { globalThis.fetch = real; }
});

test("읽는 방식이 바뀌면 사업자번호를 못 찾았던 곳만 한 번 더 읽는다", async () => {
  const env = await env0(); const db = env.DB;
  const ins = (k, biz, err) => D.run(db, "INSERT INTO powerlink_ads (key,name,url,first_seen,last_seen,days,biz_no,footer_at,footer_error) VALUES (?,?,?,?,?,1,?,?,?)", k, k, `https://${k}/`, "2026-12-01", "2026-12-01", biz, new Date(Date.now() - 86400000).toISOString().slice(0, 19).replace("T", " "), err);   // 어제 읽은 것 (고정 날짜면 30일 뒤 다시 읽을 때가 되어 깨짐)
  await ins("has.kr", "120-81-47521", ""); await ins("miss.kr", "", "하단에서 사업자 정보를 찾지 못함"); await ins("map.kr", "", "업체 홈페이지가 아님(지도 · 블로그 등)");
  const opened = [];
  await P.runFooterFill(env, { fetcher: async (u) => { opened.push(u); return { info: P.parseFooter("") }; }, limit: 8 });
  assert.deepEqual(opened, ["https://miss.kr/"]);
  opened.length = 0;
  await P.runFooterFill(env, { fetcher: async (u) => { opened.push(u); return { info: P.parseFooter("") }; }, limit: 8 });
  assert.deepEqual(opened, [], "한 번만");
});

test("이메일 조회는 5분 작업에서 수시로, 새 사업자번호가 있을 때만 콘솔 열쇠로 유어딜을 부른다", async () => {
  const env = makeEnv(); await ensureSchema(env.DB);
  const { storeKey } = await import("../src/keys.js");
  await storeKey(env.DB, "URDEAL_LOOKUP_KEY", "y".repeat(24));
  const calls = [];
  const real = globalThis.fetch;
  globalThis.fetch = async (u, init) => {
    u = String(u.url || u);
    if (u === P.EMAIL_LOOKUP_URL) { calls.push(JSON.parse(init.body).business_nos); return new Response(JSON.stringify({ matches: [] })); }
    return new Response("{}", { status: 404 });
  };
  try {
    const { runCron, CRON } = await import("../src/scheduled.js");
    const at = Date.UTC(2026, 11, 5, 16, 0); // 새벽 1시(KST), 키워드 수집은 쉬는 시간
    await runCron(CRON.webhooks, env, at);
    assert.equal(calls.length, 0, "물을 번호가 없으면 부르지 않는다");
    await D.run(env.DB, "INSERT INTO powerlink_ads (key,name,url,first_seen,last_seen,days,biz_no,footer_at) VALUES ('a.kr','a','https://a.kr','2026-12-05','2026-12-05',1,'120-81-47521','2026-12-05 15:00:00')");
    assert.equal(await P.emailLookupDue(env.DB, at), 1);
    await runCron(CRON.webhooks, env, at + 5 * 60e3);
    assert.deepEqual(calls, [["1208147521"]], "다음 5분 안에 바로 묻는다");
    await runCron(CRON.webhooks, env, at + 10 * 60e3);
    assert.equal(calls.length, 1, "못 찾은 곳은 하루 지나서 다시");
  } finally { globalThis.fetch = real; }
});

test("이메일 조회 응답, 영업 상태(폐업 등)를 남기고, 가려진 곳은 그만 묻고, 유어딜이 못 물은 곳은 횟수에 안 센다 · 100개씩", async () => {
  const base = await env0(); const db = base.DB;
  const ins = (k, biz) => D.run(db, "INSERT INTO powerlink_ads (key,name,url,first_seen,last_seen,days,biz_no) VALUES (?,?,?,?,?,1,?)", k, k, "https://" + k, "2026-12-05", "2026-12-05", biz);
  for (let i = 0; i < 150; i++) { const n = String(2000000000 + i); await ins(`z${i}.kr`, `${n.slice(0, 3)}-${n.slice(3, 5)}-${n.slice(5)}`); }
  const env = { DB: db, URDEAL_LOOKUP_KEY: "k".repeat(20) };
  const sizes = [];
  const fetchImpl = async (u, init) => {
    const nos = JSON.parse(init.body).business_nos; sizes.push(nos.length);
    return new Response(JSON.stringify({ matches: nos.includes("2000000000") ? [{ business_no: "2000000000", email: "ok@shop.kr", source: "commerce", status: "계속" }] : [],
      status: Object.fromEntries(nos.map((n) => [n, n === "2000000001" ? "폐업" : "계속"])),
      masked: nos.includes("2000000002") ? ["2000000002"] : [], queued: nos.includes("2000000003") ? ["2000000003"] : [] }));
  };
  await P.runEmailLookup(env, { fetchImpl, nowMs: Date.UTC(2026, 11, 5, 16) });
  assert.deepEqual(sizes, [100, 50], "100개씩 나눠 묻는다(유어딜이 묶음 전부를 바로 조회하도록)");
  const g = async (k) => ({ ...(await D.first(db, "SELECT email, biz_status, email_masked, email_tries FROM powerlink_ads WHERE key=?", k)) });
  assert.deepEqual(await g("z0.kr"), { email: "ok@shop.kr", biz_status: "계속", email_masked: 0, email_tries: 1 });
  assert.equal((await g("z1.kr")).biz_status, "폐업");
  assert.deepEqual(await g("z2.kr"), { email: "", biz_status: "계속", email_masked: 1, email_tries: P.EMAIL_MAX_TRIES }, "가려진 곳은 그만 묻는다");
  assert.equal((await g("z3.kr")).email_tries, 0, "유어딜이 이번에 못 물은 곳은 횟수에 세지 않는다");
  const csv = P.toCsv(await P.listAds(db, {}));
  assert.match(csv.split("\r\n")[0], /영업 상태\(국세청\)/);
  assert.match(csv, /공공 기록에 있으나 가려짐/);
});


test("이메일 있는 업체만 · 업체 DB(사업자번호 기준 회사당 한 줄), 화면 · 엑셀 · 시트 탭", async () => {
  const base = await env0(); const db = base.DB;
  const ins = (k, name, biz, email, kw) => D.run(db, `INSERT INTO powerlink_ads (key,name,url,first_seen,last_seen,days,biz_no,biz_name,email,email_source,biz_status,ad_types)
    VALUES (?,?,?,?,?,1,?,?,?,?,?,'파워링크')`, k, name, "https://" + k, "2026-12-05", "2026-12-05", biz, biz ? "(주)바른" : "", email, email ? "commerce" : "", biz ? "계속" : "");
  await ins("a.kr", "바른치과 강남", "120-81-47521", "help@barun.kr");
  await ins("b.kr", "바른치과 서초", "120-81-47521", "");          // 같은 회사의 다른 홈페이지
  await ins("c.kr", "다른가게", "214-86-12341", "");
  await ins("d.kr", "번호없음", "", "");
  for (const [k, kw] of [["a.kr", "임플란트"], ["b.kr", "치아교정"], ["c.kr", "원피스"]])
    await D.run(db, "INSERT INTO powerlink_hits VALUES (date('now'), ?, 1, ?)", kw, k);
  assert.deepEqual((await P.listAds(db, { hasEmail: true })).map((r) => r.key), ["a.kr"]);
  const cos = await P.listCompanies(db);
  assert.equal(cos.length, 2, "번호 없는 광고는 업체 DB 에 안 들어가고, 같은 번호는 한 줄로");
  const barun = cos.find((c) => c.biz_no === "120-81-47521");
  assert.equal(barun.sites, 2);
  assert.equal(barun.email, "help@barun.kr");
  assert.deepEqual(barun.keywords.split(", ").sort(), ["임플란트", "치아교정"]);
  assert.deepEqual((await P.listCompanies(db, { hasEmail: true })).map((c) => c.biz_no), ["120-81-47521"]);
  // 연락 가능 업체 탭은 '연락처 확보순'(하단을 최근에 읽은 곳이 위), 광고 노출이 뜸해도 바닥에 묻히지 않는다.
  await D.run(db, `INSERT INTO powerlink_ads (key,name,url,first_seen,last_seen,days,biz_no,biz_name,email,email_source,footer_at)
    VALUES ('old.kr','오래전','https://old.kr','2026-11-01','2026-11-01',1,'111-11-11111','(주)올드','a@old.kr','commerce','2026-11-01 00:00:00'),
           ('new.kr','최근','https://new.kr','2026-12-06','2026-12-06',1,'222-22-22222','(주)뉴','b@new.kr','commerce','2026-12-06 00:00:00')`);
  assert.deepEqual((await P.listCompanies(db, { hasEmail: true })).map((c) => c.biz_no),
    ["222-22-22222", "111-11-11111", "120-81-47521"], "최근 확보(footer_at)가 맨 위");
  const csv = P.companyCsv(cos);
  assert.match(csv.split("\r\n")[0], /^\uFEFF사업자등록번호,상호,대표자/);

  // 구조 정리(2026-12-06 대표 지시): 탭 둘, '광고주'(원본 전체) + '연락 가능 업체'(이메일 있는 곳만 추린 뷰).
  // 계약 모드 꺼짐 기본: 연락 가능 업체 + 동의 요청 대상 + 수집 동의(사람 입력 장치)를 없는 탭으로 만든다.
  const sa = await serviceAccount();
  await G.saveConfig(base, db, { sheet: SHEET, json: sa.json });
  const calls = [];
  const fetchImpl = async (u, init = {}) => {
    u = String(u); calls.push({ u, init });
    if (u.startsWith("https://oauth2")) return new Response(JSON.stringify({ access_token: "t" }));
    if (u.includes("?fields=sheets.properties.title")) return new Response(JSON.stringify({ sheets: [{ properties: { title: "광고주" } }] }));
    return new Response("{}");
  };
  await G.pushToSheet(base, db, { fetchImpl });
  const add = calls.find((c) => c.u.endsWith(":batchUpdate"));
  assert.deepEqual(JSON.parse(add.init.body).requests.map((r) => r.addSheet.properties.title), ["연락 가능 업체", "동의 요청 대상", "수집 동의"], "연락 가능 업체 + 동의 탭을 만든다");
  const put = (tab) => calls.find((c) => c.init.method === "PUT" && c.u.includes(encodeURIComponent(`'${tab}'`)));
  assert.ok(put("연락 가능 업체"), "'연락 가능 업체' 탭(이메일 있는 곳만 추린 뷰)에 쓴다");
  // 계약 모드 켜면 동의 탭은 빠지지만 '연락 가능 업체'는 유지된다
  await P.saveFooterMode(db, { on: true, note: "계약" });
  const calls2 = [];
  const fetch2 = async (u, init = {}) => { u = String(u); calls2.push({ u, init });
    if (u.startsWith("https://oauth2")) return new Response(JSON.stringify({ access_token: "t" }));
    if (u.includes("?fields=sheets.properties.title")) return new Response(JSON.stringify({ sheets: [{ properties: { title: "광고주" } }] }));
    return new Response("{}"); };
  await G.pushToSheet(base, db, { fetchImpl: fetch2 });
  const add2 = calls2.find((c) => c.u.endsWith(":batchUpdate"));
  assert.deepEqual(JSON.parse(add2.init.body).requests.map((r) => r.addSheet.properties.title), ["연락 가능 업체"], "계약 모드면 연락 가능 업체만 만든다(동의 탭 없음)");
  const put2 = (tab) => calls2.find((c) => c.init.method === "PUT" && c.u.includes(encodeURIComponent(`'${tab}'`)));
  assert.ok(put2("연락 가능 업체"), "계약 모드에서도 연락 가능 업체에 쓴다");
});

test("하단 이메일 품질, 플랫폼·발신전용·전화번호·엔티티 가짜는 거르고 진짜 업체 주소만", () => {
  const html = `<footer>
    문의 <a href="mailto:boss@shop.co.kr">메일</a>
    <a href="mailto:1800-8440">전화</a>
    <a href="mailto:thenew&#x40;shop.kr">엔티티</a>
    fraud@netlify.com help@imweb.me godo@godo.co.kr no-reply@shop.co.kr accessibility.info@goldengoose.com
    logo@2x.png ab***@x.kr
  </footer>`;
  assert.deepEqual(P.footerEmails(html).sort(), ["boss@shop.co.kr", "thenew@shop.kr"], "진짜만, 플랫폼·발신전용·전화·그림·가려짐 제외");
  assert.deepEqual(P.footerEmails("<footer>cs@realbiz.kr</footer>"), ["cs@realbiz.kr"]);
});

// ---------- 수집 동의 (2026-12-05 대표: 동의받은 곳만 하단 이메일 수집 · 이메일 있는 곳부터 동의받기) ----------
test("하단 이메일, 동의 안 한 곳은 '있음' 표시만, 동의한 곳만 주소를 저장한다 · 공공 원부 이메일은 덮지 않는다", async () => {
  const env = await env0(); const db = env.DB;
  const ins = (key, url) => D.run(db, "INSERT INTO powerlink_ads (key,name,url,first_seen,last_seen,days) VALUES (?,?,?,?,?,1)", key, key, url, "2026-12-05", "2026-12-05");
  await ins("a", "https://www.agree.kr/"); await ins("b", "https://nope.kr/"); await ins("c", "https://pub.kr/");
  await D.run(db, "UPDATE powerlink_ads SET email='pub@pub.kr', email_source='commerce' WHERE key='c'");
  const html = (mail) => `<footer>상호 : 가게 | 사업자등록번호 214-86-12341 | 이메일 : ${mail} | <img src="logo@2x.png"></footer>`;
  assert.equal(await P.saveConsents(db, [{ url: "agree.kr", date: "2026-12-05", note: "에이전시 동의" }, { url: "", biz_no: "12" }]), 1, "잘못된 줄은 건너뛴다");
  const fetcher = async (u) => ({ info: P.parseFooter(html(u.includes("agree") ? "hello@agree.kr" : u.includes("pub") ? "other@pub.kr" : "no@nope.kr"), u) });
  await P.runFooterFill(env, { fetcher, limit: 8 });
  const rows = Object.fromEntries((await D.all(db, "SELECT key, email, email_source, footer_has_email FROM powerlink_ads")).map((r) => [r.key, r]));
  assert.deepEqual([rows.a.email, rows.a.email_source, rows.a.footer_has_email], ["hello@agree.kr", "footer_consent", 1], "동의한 곳은 주소 저장");
  assert.deepEqual([rows.b.email, rows.b.footer_has_email], ["", 1], "동의 안 한 곳은 '있음' 표시만");
  assert.deepEqual([rows.c.email, rows.c.email_source], ["pub@pub.kr", "commerce"], "공공 원부 이메일은 그대로");
  assert.equal(P.footerEmails('<footer><a href="mailto:a@b.kr?subject=x">메일</a> logo@2x.png ab***@x.kr</footer>').join(","), "a@b.kr");
  // 시트 '동의 요청 대상' = 하단에 이메일은 있는데 주소가 없는 곳
  assert.deepEqual((await P.listAds(db, { needConsent: true })).map((r) => r.key), ["b"]);
  const csv = P.toCsvRows(await P.listAds(db, {}));
  const col = csv[0].indexOf("하단 이메일");
  assert.equal(csv[0][csv[0].length - 2], "같은 업체의 다른 홈페이지");
  assert.equal(csv.find((r) => r[1] === "https://nope.kr/")[col], "있음 · 수집 동의 필요");
});

test("수집 건강 상태, 멈춤·열쇠 없음·오류를 잡고, 정상이면 숫자만 (영구 운영 감시)", async () => {
  const env0_ = await env0(); const db = env0_.DB;
  // 키워드 0 · 열쇠 없음 → 문제 2개(수집 멈춤 err + 열쇠 warn), ok=false
  let h = await P.collectionHealth(db, {});
  assert.equal(h.ok, false);
  assert.ok(h.problems.some((p) => p.level === "err" && /키워드가 없어/.test(p.msg)), "키워드 0 이면 멈춤");
  assert.ok(h.problems.some((p) => p.level === "warn" && /조회 열쇠/.test(p.msg)), "열쇠 없으면 경고");
  // 키워드 넣고 열쇠 주면 정상
  await P.addKeyword(db, "창업");
  await D.run(db, "INSERT INTO powerlink_ads (key,name,url,first_seen,last_seen,days,biz_no,email) VALUES ('a','a','https://a.kr/','2026-12-05','2026-12-05',1,'1118600917','x@a.kr')");
  h = await P.collectionHealth(db, { URDEAL_LOOKUP_KEY: "urk_x" });
  assert.equal(h.ok, true, "키워드·열쇠 있으면 정상");
  assert.deepEqual([h.counts.keywords, h.counts.total, h.counts.biz, h.counts.email], [1, 1, 1, 1]);
  // 이메일 조회 오류가 있으면 경고로 뜬다
  await D.setSetting(db, P.EMAIL_STATE, JSON.stringify({ error: "유어딜이 조회 열쇠를 거절했습니다" }));
  h = await P.collectionHealth(db, { URDEAL_LOOKUP_KEY: "urk_x" });
  assert.ok(h.problems.some((p) => /거절/.test(p.msg)), "조회 오류 노출");
});

test("계약 동의 모드, 켜면 하단 이메일 전부, 끄면 동의한 곳만 · 켠 근거·날짜 기록 · 발송금지 표시", async () => {
  const env = await env0(); const db = env.DB;
  const ins = (key, url) => D.run(db, "INSERT INTO powerlink_ads (key,name,url,first_seen,last_seen,days) VALUES (?,?,?,?,?,1)", key, key, url, "2026-12-05", "2026-12-05");
  await ins("a", "https://one.kr/"); await ins("b", "https://two.kr/");
  const fetcher = async (u) => ({ info: P.parseFooter(`<footer>상호 : 가게 | 사업자등록번호 214-86-12341 | 이메일 : hi@${u.includes("one") ? "one" : "two"}.kr</footer>`, u) });
  // 기본(꺼짐): 동의 없으면 주소 저장 안 함 · 유무만 표시
  await P.runFooterFill(env, { fetcher, limit: 8 });
  assert.deepEqual((await D.all(db, "SELECT email FROM powerlink_ads WHERE email<>''")).length, 0, "꺼짐이면 수집 안 함");
  assert.equal((await D.all(db, "SELECT 1 FROM powerlink_ads WHERE footer_has_email=1")).length, 2, "유무는 표시");
  // 켜기: 근거·사람 기록 + 이미 읽은 곳 재읽기 예약
  const m = await P.saveFooterMode(db, { on: true, note: "네이버 공식 대행 ABC 계약", by: "boss@ur" });
  assert.equal(m.on, true); assert.equal(m.note, "네이버 공식 대행 ABC 계약"); assert.ok(m.at);
  assert.equal((await D.first(db, "SELECT COUNT(*) AS n FROM powerlink_ads WHERE footer_at=''")).n, 2, "재읽기 예약");
  await P.runFooterFill(env, { fetcher, limit: 8 });
  const rows = Object.fromEntries((await D.all(db, "SELECT key, email, email_source FROM powerlink_ads")).map((r) => [r.key, r]));
  assert.deepEqual([rows.a.email, rows.a.email_source], ["hi@one.kr", "footer_contract"], "켜지면 전부 수집 · 출처 계약");
  assert.equal(P.EMAIL_SOURCE_LABEL.footer_contract, "홈페이지 하단 · 계약 동의");
  // 끄기: 이미 모은 건 남는다
  await P.saveFooterMode(db, { on: false });
  assert.equal((await D.first(db, "SELECT COUNT(*) AS n FROM powerlink_ads WHERE email<>''")).n, 2, "끈 뒤에도 이미 모은 건 남음");
});

test("동의 칸 범위 표시, 수백 개를 한 번에 처리하고, 표시한 줄은 하단을 다시 읽어 수집 대상이 된다", async () => {
  const env = await env0(); const db = env.DB;
  // 하단에 이메일이 있지만 주소가 없는(동의 전) 광고주 250곳, 이미 하단을 읽어 footer_at 이 차 있다
  for (let i = 0; i < 250; i++) {
    const n = String(1000000000 + i);
    await D.run(db, "INSERT INTO powerlink_ads (key,name,url,first_seen,last_seen,days,footer_at,footer_has_email,biz_no) VALUES (?,?,?,?,?,1,?,1,?)",
      `k${i}`, `업체${i}`, `https://shop${i}.kr/`, "2026-12-05", "2026-12-05", "2026-12-05 00:00:00", n);
  }
  // '동의 요청 대상' 탭에 250곳이 전부 뜬다(동의 칸은 비어 있음)
  const before = needConsentList(await P.listAds(db, { needConsent: true, limit: 9999 }));
  assert.equal(before.length, 251, "머리줄 1 + 250곳");
  assert.equal(before[0][0].includes("동의"), true, "맨 앞이 동의 칸");
  // 그 탭의 2번째~201번째 줄에 'O' 를 범위로 채웠다고 하자 → 200곳
  const marked = before.slice(1, 201).map((r) => ({ url: r[2], biz_no: r[3] }));
  const added = await P.applyConsentMarks(db, marked, { note: "네이버 공식 에이전시" });
  assert.equal(added, 200, "200곳이 한 번에 동의로 들어간다");
  // 동의한 200곳은 footer_at 이 비워져(=다시 읽음 예약) 수집 대상이 됐다
  const reset = (await D.all(db, "SELECT COUNT(*) AS n FROM powerlink_ads WHERE footer_at=''"))[0].n;
  assert.equal(reset, 200);
  // 동의 처리된 곳은 '동의 요청 대상' 목록에서 빠진다(사업자번호 기준)
  const after = await P.listAds(db, { needConsent: true, limit: 9999 });
  assert.equal(after.length, 50, "남은 건 표시 안 한 50곳");
  // 다시 같은 표시를 넣어도 중복으로 안 들어간다
  assert.equal(await P.applyConsentMarks(db, marked), 0, "이미 동의한 곳은 다시 안 들어간다");
  // 근거(메모)가 함께 저장된다
  assert.equal((await D.first(db, "SELECT note FROM powerlink_consent LIMIT 1")).note, "네이버 공식 에이전시");
});

function needConsentList(rows) { return P.needConsentRows(rows); }

test("새로 동의한 곳은 이미 읽었어도 하단을 다시 읽는다", async () => {
  const env = await env0(); const db = env.DB;
  await D.run(db, "INSERT INTO powerlink_ads (key,name,url,first_seen,last_seen,days,footer_at,biz_no) VALUES ('x','x','https://late.kr/','2026-12-05','2026-12-05',1,'2026-12-05 00:00:00','110-81-00005')");
  await P.saveConsents(db, [{ biz_no: "1108100005" }]);
  assert.equal((await D.first(db, "SELECT footer_at FROM powerlink_ads WHERE key='x'")).footer_at, "");
  assert.equal(await P.saveConsents(db, [{ biz_no: "110-81-00005" }]), 0, "같은 동의는 한 번만");
});


test("하단 칸 다듬기, 이름표 찌꺼기 · 꼬리 기호 · 직함 · 안내문은 버리고, 쓸 만한 값만 남긴다(실측 사례)", () => {
  const t = (o) => P.tidyFooter({ biz_name: "", ceo: "", address: "", mail_order_no: "", ...o });
  assert.equal(t({ biz_name: "(상호)" }).biz_name, "");
  assert.equal(t({ biz_name: "(상호) : 주식회사 알엔씨 오토모빌" }).biz_name, "주식회사 알엔씨 오토모빌");
  assert.equal(t({ biz_name: "주식회사 파마셀 ㅣ" }).biz_name, "주식회사 파마셀");
  assert.equal(t({ biz_name: "명" }).biz_name, "");
  assert.equal(t({ ceo: "이사" }).ceo, "");
  assert.equal(t({ ceo: "홍길동 대표" }).ceo, "홍길동");
  assert.equal(t({ ceo: "김한준, 문성철" }).ceo, "김한준, 문성철");
  assert.equal(t({ address: "작성 4. 괄호가 열고닫힘이 올바르도록 주의하여 사용하세요. 5. 수정 후 우측상단" }).address, "", "편집 안내문은 주소가 아니다");
  assert.equal(t({ address: "서울 구로구 디지털로30길 28" }).address, "서울 구로구 디지털로30길 28");
  assert.equal(t({ mail_order_no: "번호" }).mail_order_no, "");
  assert.equal(t({ mail_order_no: "제 2023-서울강남-06642호 [사업자정보확인]" }).mail_order_no, "제 2023-서울강남-06642호");
});

test("읽는 방식 3판, 이미 읽어 둔 칸도 DB 안에서 한 번 다듬는다(다시 열지 않음)", async () => {
  const env = await env0(); const db = env.DB;
  await D.setSetting(db, "powerlink_footer_v", "2");
  await D.run(db, `INSERT INTO powerlink_ads (key,name,url,first_seen,last_seen,days,biz_no,biz_name,ceo,mail_order_no,footer_at)
    VALUES ('x.kr','x','https://x.kr','2026-12-05','2026-12-05',1,'120-81-47521','(상호) : 주식회사 엑스','이사','번호',?)`, new Date(Date.now() - 86400000).toISOString().slice(0, 19).replace("T", " "));
  const opened = [];
  await P.runFooterFill(env, { fetcher: async (u) => { opened.push(u); return { info: P.parseFooter("") }; } });
  assert.deepEqual(opened, [], "사업자번호가 있는 곳은 다시 열지 않는다");
  const r = await D.first(db, "SELECT biz_name, ceo, mail_order_no FROM powerlink_ads WHERE key='x.kr'");
  assert.deepEqual({ ...r }, { biz_name: "주식회사 엑스", ceo: "", mail_order_no: "" });
});

// ---------- 자기 점검 ----------
import * as H from "../src/powerlinkHealth.js";
test("자기 점검, 키워드 0 · 수집 멈춤 · 네이버 차단/화면 변경 · 하단 멈춤 · 이메일/시트 오류를 잡고, 같은 문제는 하루 한 번만 알린다", async () => {
  const env = await env0(); const db = env.DB;
  const at = (h, d = 6) => Date.UTC(2026, 11, d, h - 9);           // 12/d h시(KST)
  const codes = async (ms) => (await H.checkHealth(db, ms)).map((p) => p.code).sort();
  assert.deepEqual(await codes(at(10)), ["no_keywords"]);
  // 키워드 10개, 오후 4시인데 오늘 3개만 읽음
  for (let i = 0; i < 10; i++) await P.addKeyword(db, "k" + i);
  await D.run(db, "UPDATE powerlink_keywords SET last_run_at='2026-12-06 01:00:00', last_count=20 WHERE keyword IN ('k0','k1','k2')");
  assert.deepEqual(await codes(at(15)), [], "오후 4시 전에는 밀린 것으로 보지 않는다");
  assert.deepEqual(await codes(at(16)), ["keywords_stalled"]);
  // 다 읽었는데 절반이 광고 0 → 화면 구조 변경, 30% 넘게 오류 → 차단
  await D.run(db, "UPDATE powerlink_keywords SET last_run_at='2026-12-06 02:00:00', last_count=20, last_error=''");
  await D.run(db, "UPDATE powerlink_keywords SET last_count=0 WHERE keyword IN ('k0','k1','k2','k3','k4')");
  await D.run(db, "UPDATE powerlink_keywords SET last_error='네이버 응답 403' WHERE keyword IN ('k5','k6','k7')");
  assert.deepEqual(await codes(at(17)), ["naver_errors", "naver_layout"]);
  await D.run(db, "UPDATE powerlink_keywords SET last_count=20, last_error=''");
  // 하단 읽기 멈춤 · 이메일 오류 · 시트 오래됨
  await D.run(db, "INSERT INTO powerlink_ads (key,name,url,first_seen,last_seen,days,footer_at) VALUES ('a.kr','a','https://a.kr','2026-12-06','2026-12-06',1,'2026-12-06 01:00:00'),('b.kr','b','https://b.kr','2026-12-06','2026-12-06',1,'')");
  await D.setSetting(db, "powerlink_email_state", JSON.stringify({ error: "유어딜이 조회 열쇠를 거절했습니다." }));
  await D.setSetting(db, "powerlink_sheet_cfg", "{}");
  await D.setSetting(db, "powerlink_sheet_state", JSON.stringify({ at: "2026-12-06T00:00:00.000Z" }));
  assert.deepEqual(await codes(at(17)), ["email_error", "footer_stalled", "sheet_stale"]);
  // 하단 읽기가 최근에 돌았다는 기록(설정 한 줄)이 있으면 표를 훑지 않고 그걸 믿는다
  await D.setSetting(db, P.FOOTER_LAST_KEY, new Date(at(17) - 600e3).toISOString());
  assert.deepEqual(await codes(at(17)), ["email_error", "sheet_stale"]);
  await D.setSetting(db, P.FOOTER_LAST_KEY, new Date(at(17) - 3 * 3600e3).toISOString());
  assert.deepEqual(await codes(at(17)), ["email_error", "footer_stalled", "sheet_stale"]);
  // 알림: 처음엔 3건, 같은 날 다시 돌면 0건, 하루 지나면 다시
  const got = [];
  const alert = async (p) => got.push(p.map((x) => x.code));
  assert.equal((await H.runHealth(env, { nowMs: at(17), alert })).alerted, 3);
  assert.equal((await H.runHealth(env, { nowMs: at(18), alert })).alerted, 0);
  assert.equal(got.length, 1);
  // 고쳐지면 사라진다
  await D.setSetting(db, "powerlink_email_state", JSON.stringify({ error: "" }));
  const after = await H.runHealth(env, { nowMs: at(18), alert });
  assert.ok(!after.problems.some((p) => p.code === "email_error"));
  assert.equal((await H.healthState(db)).problems.length, 2);
});

test("콘솔 배너, 자기 점검이 잡은 문제(시트 멈춤 등)도 건강 배너에 함께 뜬다", async () => {
  const env = makeEnv(); const s = await superLogin(env);
  await ensureSchema(env.DB);
  await P.addKeyword(env.DB, "임플란트");
  await D.setSetting(env.DB, H.HEALTH_KEY, JSON.stringify({ at: new Date().toISOString(), problems: [
    { code: "sheet_stale", msg: "구글 시트가 3시간 넘게 갱신되지 않았습니다." },
    { code: "no_keywords", msg: "겹치는 문제" }] }));
  const html = await (await s.get("/super/powerlink")).text();
  assert.ok(html.includes("구글 시트가 3시간 넘게"), "자기 점검 문제가 배너에 보인다");
  assert.ok(!html.includes("겹치는 문제"), "배너가 이미 직접 보는 문제는 두 번 쓰지 않는다");
});

// ---- 카카오(다음) 수집 (2026-12-06) ----
test("다음 광고 파싱, 리다이렉트 링크에서 진짜 주소를 꺼내고, 스마트스토어·대형몰은 뺀다", () => {
  const html = `<div class="ad_area">
    <a href="https://rc.search.daum.net/r?url=https%3A%2F%2Fwww.shop-a.co.kr%2F&q=x">가게A 광고</a>
    <a href="https://rc.search.daum.net/r?url=https%3A%2F%2Fsmartstore.naver.com%2Fxyz">스토어 광고</a>
    <a href="https://www.shop-b.co.kr/promo">가게B</a>
  </div>`;
  const ads = P.parseDaumAds(html);
  const urls = ads.map((a) => a.url);
  assert.ok(urls.some((u) => u.includes("shop-a.co.kr")), "리다이렉트 안의 진짜 주소를 꺼낸다");
  assert.ok(!urls.some((u) => u.includes("smartstore")), "스마트스토어는 뺀다");
  assert.ok(ads.every((a) => a.rank >= 1), "순위가 붙는다");
});

test("다음 수집, 기본 꺼짐(대표: 네이버만), 콘솔에서 'off' 저장하면 '다음' 광고를 쌓지 않는다", async () => {
  const env = makeEnv(); await ensureSchema(env.DB);
  // 사용자 지정 fetcher 는 real fetchAds 가 아니라(collectKeyword 의 daum 가지는 fetcher===fetchAds 일 때만 돈다),
  // daumEnabled 자체의 기본값을 직접 검증한다.
  assert.equal(await P.daumEnabled(env.DB), false, "설정이 없으면 기본 꺼짐, 대표: 네이버만");
  await D.setSetting(env.DB, "powerlink_daum", "on");
  assert.equal(await P.daumEnabled(env.DB), false, "예전 열쇠에 남은 '켜짐' 은 무시");
  await D.setSetting(env.DB, P.DAUM_KEY, "off");
  assert.equal(await P.daumEnabled(env.DB), false, "'off' 저장하면 꺼짐");
  await D.setSetting(env.DB, P.DAUM_KEY, "on");
  assert.equal(await P.daumEnabled(env.DB), true, "'on' 저장하면 켜짐");
});

test("큰 페이지(아임웹 2~3MB), 하단이 맨 끝에 있어도 사업자번호를 읽는다 · 스크립트 데이터의 제각각 이름도", async () => {
  const real = globalThis.fetch;
  const big = "<html><head><meta charset='utf-8'></head><body>" + "<div>메뉴</div>".repeat(250_000) + "<footer>상호 바른가게 | 사업자등록번호 : 120-81-47521</footer></body></html>";
  assert.ok(new TextEncoder().encode(big).length > 2_500_000);
  try {
    globalThis.fetch = async () => new Response(new Blob([big]).stream(), { headers: { "content-type": "text/html; charset=utf-8" } });
    const r = await P.fetchFooter("https://big.example.kr/");
    assert.equal(r.info.biz_no, "120-81-47521", "끝 부분을 남겨 하단을 읽는다");
  } finally { globalThis.fetch = real; }
  // Next.js · 윅스처럼 하단 글자가 스크립트 안에만 있는 경우
  assert.equal(P.findBizNo(`<script>self.__next_f.push([1,"{\\"companyBizNumber\\":\\"120-81-47521\\"}"])</script>`), "120-81-47521");
  assert.equal(P.findBizNo(`<script>{"\\uc0ac\\uc5c5\\uc790\\ubc88\\ud638":"1208147521"}</script>`), "120-81-47521");
  assert.equal(P.findBizNo(`<script>{"address_detail":"1호","co_regist_num":"1208147521"}</script>`), "120-81-47521", "쇼핑몰 설정의 co_regist_num");
  assert.equal(P.findBizNo(`<script type="application/ld+json">{"telephone":"+82-2-000-0000","taxID":"120-81-47521"}</script>`), "120-81-47521", "schema.org taxID");
  assert.equal(P.findBizNo(`<script>{"orderNo":"1208147521"}</script>`), "", "biz · 사업자 이름이 아니면 받지 않는다");
  assert.equal(P.findBizNo(`<link href="/css/site/bootstrap.css?1208147521"><a href="https://apps.apple.com/kr/app/id1208147521">`), "", "CSS 버전 · 앱 번호 같은 숫자는 받지 않는다");
});

test("하단 읽기, 잠깐 안 열렸던 곳(시간 초과 · 5xx · 429 · 403 · 넘겨 주기)은 3일 뒤 다시 읽고, 못 찾음은 30일을 기다린다", async () => {
  const env = await env0(); const db = env.DB;
  await D.setSetting(db, "powerlink_footer_v", P.FOOTER_VERSION);
  const ins = (k, err, ago) => D.run(db, `INSERT INTO powerlink_ads (key,name,url,first_seen,last_seen,days,footer_at,footer_error)
    VALUES (?,?,?,'2026-12-01','2026-12-01',1,datetime('now', ?),?)`, k, k, `https://${k}/`, `-${ago} days`, err);
  await ins("timeout.kr", "접속 실패: The operation was aborted due to timeout", 4);
  await ins("down.kr", "응답 502", 4);
  await ins("busy.kr", "응답 429", 4);
  await ins("fresh.kr", "응답 502", 1);
  await ins("forbid.kr", "응답 403", 4);
  await ins("loop.kr", "넘겨 주기가 너무 많음", 4);
  await ins("none.kr", "하단에서 사업자 정보를 찾지 못함", 4);
  const opened = [];
  await P.runFooterFill(env, { fetcher: async (u) => { opened.push(new URL(u).hostname); return { info: P.parseFooter("") }; } });
  assert.deepEqual(opened.sort(), ["busy.kr", "down.kr", "forbid.kr", "loop.kr", "timeout.kr"]);
});

test("하단 읽기, 5분마다 여는 횟수(32번)를 여러 곳이 나눠 쓴다: 한 번에 끝나는 곳이 많으면 더 많은 곳을 읽고, 한 곳은 여전히 최대 4번", async () => {
  const env = await env0(); const db = env.DB;
  await D.setSetting(db, "powerlink_footer_v", P.FOOTER_VERSION);
  for (let i = 0; i < 40; i++) await D.run(db, "INSERT INTO powerlink_ads (key,name,url,first_seen,last_seen,days) VALUES (?,?,?,'2026-12-06','2026-12-06',1)", `s${i}.kr`, `s${i}`, `https://s${i}.kr/`);
  // 첫 화면에서 바로 찾는 곳, 한 번씩만 쓴다 → 예전 8곳이 아니라 상한 24곳까지
  const one = async (u, { budget }) => { budget.left -= 1; return { info: P.parseFooter("") }; };
  const a = await P.runFooterFill(env, { fetcher: one });
  assert.deepEqual([a.opened, a.fetches], [P.FOOTER_MAX_SITES, P.FOOTER_MAX_SITES]);
  // 매번 4번씩 다 쓰는 곳뿐이면 예전처럼 8곳(32번)에서 멈춘다, 밖으로 여는 횟수는 늘지 않는다
  await D.run(db, "UPDATE powerlink_ads SET footer_at=''");
  const four = async (u, { budget }) => { budget.left -= 4; return { info: P.parseFooter("") }; };
  const b = await P.runFooterFill(env, { fetcher: four });
  assert.deepEqual([b.opened, b.fetches], [8, 32]);
  // 실제 fetchFooter 는 남은 몫이 4보다 적으면 그만큼만 쓴다
  const real = globalThis.fetch; let calls = 0;
  try {
    globalThis.fetch = async () => { calls++; return new Response("<html><body>없음</body></html>", { headers: { "content-type": "text/html" } }); };
    const shared = { left: 1 };
    await P.fetchFooter("https://landing.shop.co.kr/", { budget: shared });
    assert.equal(calls, 1, "남은 몫(1번)만 연다");
    assert.equal(shared.left, 0);
  } finally { globalThis.fetch = real; }
});

// ---- 이메일 수율: 번호는 있고 이메일만 없을 때 개인정보처리방침을 본다 (2026-12-06) ----
test("다음 페이지 고르기, 이메일을 찾을 땐 개인정보처리방침을 회사소개보다 먼저 연다", () => {
  const html = `<a href="/about">회사소개</a> <a href="/privacy">개인정보처리방침</a> <a href="/terms">이용약관</a>`;
  const forEmail = P.nextPageFor(html, "https://shop.example.kr/", { wantEmail: true });
  assert.ok(forEmail && forEmail.pathname === "/privacy", "이메일을 찾을 땐 개인정보처리방침 먼저");
  const forBiz = P.nextPageFor(html, "https://shop.example.kr/", { wantEmail: false });
  assert.ok(forBiz && forBiz.pathname === "/about", "번호를 찾을 땐 회사소개/약관 먼저");
});

test("하단 읽기, 첫 화면에 번호만 있고 이메일이 없으면 개인정보처리방침에서 이메일을 가져온다", async () => {
  const real = globalThis.fetch;
  const first = `<html><body><footer>상호 바른치과 | 사업자등록번호 120-81-47521</footer><a href="/privacy">개인정보처리방침</a></body></html>`;
  const privacy = `<html><body>개인정보보호책임자 홍길동 (<a href="mailto:privacy@barun.co.kr">privacy@barun.co.kr</a>)</body></html>`;
  try {
    globalThis.fetch = async (u) => {
      const url = String(u);
      const html = /privacy/.test(url) ? privacy : first;
      return new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
    };
    const r = await P.fetchFooter("https://barun.co.kr/");
    assert.equal(r.info.biz_no, "120-81-47521");
    assert.ok(r.info.emails.includes("privacy@barun.co.kr"), "개인정보처리방침의 담당자 이메일을 가져온다");
  } finally { globalThis.fetch = real; }
});

test("시트, 표가 시트 칸 수보다 길면 쓰기 전에 줄 · 열을 늘린다(2,001번째 줄부터 보내는 묶음이 거절되지 않게)", async () => {
  const env = await env0(); const db = env.DB;
  const sa = await serviceAccount();
  await G.saveConfig(env, db, { sheet: SHEET, json: sa.json });
  for (let i = 0; i < 2500; i++) await D.run(db, "INSERT INTO powerlink_ads (key,name,url,first_seen,last_seen,days) VALUES (?,?,?,?,?,1)", `g${i}.kr`, `업체${i}`, `https://g${i}.kr`, "2026-12-01", "2026-12-01");
  let rows = 2000, cols = 26;
  const sent = [];
  const fetchImpl = async (u, init = {}) => {
    u = String(u);
    if (u === "https://oauth2.googleapis.com/token") return new Response(JSON.stringify({ access_token: "tok" }));
    if (u.includes("fields=sheets.properties(")) return new Response(JSON.stringify({ sheets: [{ properties: { sheetId: 7, title: "광고주", index: 0, gridProperties: { rowCount: rows, columnCount: cols } } }] }));
    if (u.endsWith(":batchUpdate")) {
      const body = JSON.parse(init.body); sent.push(body);
      for (const q of body.requests) if (q.appendDimension) { if (q.appendDimension.dimension === "ROWS") rows += q.appendDimension.length; else cols += q.appendDimension.length; }
      return new Response("{}");
    }
    const m = /\/values\/A(\d+)\?/.exec(u);
    if (m && init.method === "PUT" && Number(m[1]) > rows)
      return new Response(JSON.stringify({ error: { message: `Range ('광고주'!A${m[1]}) exceeds grid limits. Max rows: ${rows}, max columns: ${cols}` } }), { status: 400 });
    return new Response("{}");
  };
  const r = await G.pushToSheet(env, db, { fetchImpl });
  assert.deepEqual(r, { rows: 2501 }, "2,000줄 넘는 표도 끝까지 쓴다");
  assert.ok(rows >= 2501);
  assert.equal(sent[0].requests[0].appendDimension.sheetId, 7, "맨 왼쪽 탭의 줄을 늘린다");
});

test("하단 전용 크론, 하단만 읽고 실행 기록을 남긴다(관리 화면 정기 작업 표에 뜬다)", async () => {
  const { runCron, CRON, cronRunKey, CRON_JOBS } = await import("../src/scheduled.js");
  const env = await env0(); const db = env.DB;
  await D.setSetting(db, "powerlink_footer_v", P.FOOTER_VERSION);
  // 블로그는 네트워크 없이 바로 '홈페이지 아님' 으로 표시된다(플레이스/지도는 이제 홈페이지를 찾아 열러 가므로 네트워크가 필요).
  await D.run(db, "INSERT INTO powerlink_ads (key,name,url,first_seen,last_seen,days) VALUES ('b.blog','m','https://blog.naver.com/clinic','2026-12-06','2026-12-06',1)");
  await runCron(CRON.footer, env);
  const rec = JSON.parse(await D.getSetting(db, cronRunKey("footer")));
  assert.equal(rec.error, "");
  assert.match((await D.first(db, "SELECT footer_error FROM powerlink_ads WHERE key='b.blog'")).footer_error, /홈페이지가 아님/, "하단 읽기가 돌았다");
  assert.equal(await D.getSetting(db, cronRunKey("daily")), null, "일일 작업으로 새지 않는다");
  assert.ok(CRON_JOBS.footer);
});

test("같은 업체 한 줄로, 사업자번호가 같으면 합치고, 이메일 있는 줄이 대표 · 빈 칸은 채우고 · 나머지 주소는 끝 열에", () => {
  const rows = [
    { key: "a", name: "가", url: "https://a.kr/", biz_no: "123-45-67890", email: "", ceo: "", phone: "02-1", ad_types: "파워링크", ranks: "학원(1)", first_seen: "2026-12-05", last_seen: "2026-12-06", days: 2 },
    { key: "x", name: "다른", url: "https://x.kr/", biz_no: "", email: "" },
    { key: "b", name: "가2", url: "https://b.kr/", biz_no: "1234567890", email: "hi@b.kr", email_source: "commerce", ceo: "김", phone: "", ad_types: "쇼핑", ranks: "학원(1), 과외(3)", first_seen: "2026-12-04", last_seen: "2026-12-06", days: 3 },
    { key: "c", name: "가3", url: "https://c.kr/", biz_no: "123-45-67890", email: "", ceo: "", ad_types: "파워링크", ranks: "", first_seen: "2026-12-06", last_seen: "2026-12-06", days: 1 },
  ];
  const m = P.mergeSameBiz(rows);
  assert.equal(m.length, 2, "사업자번호 없는 줄은 그대로, 같은 번호 3줄은 1줄");
  assert.equal(m[0].key, "b", "이메일 있는 줄이 대표, 자리는 그 업체가 처음 나온 자리");
  assert.deepEqual([m[0].email, m[0].ceo, m[0].phone], ["hi@b.kr", "김", "02-1"], "빈 칸은 같은 업체 다른 줄에서 채운다");
  assert.equal(m[0].ad_types, "파워링크,쇼핑");
  assert.equal(m[0].ranks, "학원(1), 과외(3)");
  assert.deepEqual([m[0].first_seen, m[0].days], ["2026-12-04", 3]);
  assert.equal(m[0].sameBizUrls, "https://a.kr/ https://c.kr/");
  assert.equal(m[1].key, "x");
  const csv = P.toCsvRows(m);
  assert.equal(csv[1][csv[0].indexOf("같은 업체의 다른 홈페이지")], "https://a.kr/ https://c.kr/");
  // 이메일이 어디에도 없으면 첫 줄이 대표 · 이메일 출처 칸이 남의 것으로 섞이지 않는다
  const n = P.mergeSameBiz([{ url: "u1", biz_no: "1112233333", email: "", email_masked: 1 }, { url: "u2", biz_no: "1112233333", email: "", email_source: "commerce" }]);
  assert.deepEqual([n.length, n[0].url, n[0].email, n[0].email_source], [1, "u1", "", undefined]);
});

test("하단 읽기, 이번 차례 횟수가 바닥나 못 따라간 곳은 '넘겨 주기가 너무 많음' 으로 굳히지 않고 다음 차례로", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => new Response("", { status: 301, headers: { location: String(u).replace("http://", "https://") } });
  try {
    const shared = { left: 1 };
    assert.deepEqual(await P.fetchFooter("http://late.kr/", { budget: shared }), { later: true });
    const full = await P.fetchFooter("http://late.kr/");
    assert.equal(full.error, "넘겨 주기가 너무 많음", "한 곳 몫(4번)을 다 써도 못 끝나면 그때는 진짜 오류");
  } finally { globalThis.fetch = real; }
  const env = await env0(); const db = env.DB;
  await D.setSetting(db, "powerlink_footer_v", P.FOOTER_VERSION);
  for (const k of ["p.kr", "q.kr"]) await D.run(db, "INSERT INTO powerlink_ads (key,name,url,first_seen,last_seen,days) VALUES (?,?,?,'2026-12-06','2026-12-06',1)", k, k, `https://${k}/`);
  await P.runFooterFill(env, { fetcher: async () => ({ later: true }) });
  const r = await D.all(db, "SELECT footer_at FROM powerlink_ads WHERE footer_at<>''");
  assert.equal(r.length, 0, "기록하지 않았다, 다음 차례에 다시");
});

test("하단 읽기, 넘겨 줄 때 심은 쿠키를 돌려줘서 '쿠키 심고 같은 주소로' 넘기는 사이트도 열린다", async () => {
  const real = globalThis.fetch; const seen = [];
  globalThis.fetch = async (u, opt) => {
    const c = (opt && opt.headers && opt.headers.cookie) || "";
    seen.push(c);
    if (!/ok=1/.test(c)) return new Response("", { status: 302, headers: { location: String(u), "set-cookie": "ok=1; Path=/; HttpOnly" } });
    return new Response('<footer>사업자등록번호 : 214-86-12341</footer>', { status: 200, headers: { "content-type": "text/html" } });
  };
  try {
    const got = await P.fetchFooter("https://cookie.kr/");
    assert.equal(got.info && got.info.biz_no, "214-86-12341");
    assert.equal(seen[1], "ok=1");
  } finally { globalThis.fetch = real; }
});

test("하단 읽기, 본문을 읽다 시간 초과가 나도 그 곳만 '접속 실패' 로 적고 다음 곳으로 간다(차례 전체가 멈추지 않는다)", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async (u) => {
    if (String(u).includes("slow.kr")) {
      const body = new ReadableStream({ pull() { const e = new Error("The operation was aborted due to timeout"); e.name = "TimeoutError"; throw e; } });
      return new Response(body, { status: 200, headers: { "content-type": "text/html" } });
    }
    return new Response("<footer>사업자등록번호 : 214-86-12341</footer>", { status: 200, headers: { "content-type": "text/html" } });
  };
  try {
    const got = await P.fetchFooter("https://slow.kr/");
    assert.match(got.error, /^접속 실패: 읽는 중/);
    const env = await env0(); const db = env.DB;
    await D.setSetting(db, "powerlink_footer_v", P.FOOTER_VERSION);
    await D.run(db, "INSERT INTO powerlink_ads (key,name,url,first_seen,last_seen,days) VALUES ('slow.kr','s','https://slow.kr/','2026-12-06','2026-12-06',2)");
    await D.run(db, "INSERT INTO powerlink_ads (key,name,url,first_seen,last_seen,days) VALUES ('ok.kr','o','https://ok.kr/','2026-12-06','2026-12-06',1)");
    await P.runFooterFill(env, { fetcher: async (u, o) => { if (u.includes("ok.kr")) return P.fetchFooter(u, o); throw new Error("boom"); } });
    const rows = Object.fromEntries((await D.all(db, "SELECT key, footer_at<>'' AS done, footer_error, biz_no FROM powerlink_ads")).map((r) => [r.key, r]));
    assert.equal(rows["slow.kr"].done, 1);
    assert.match(rows["slow.kr"].footer_error, /^읽기 실패/);
    assert.equal(rows["ok.kr"].biz_no, "214-86-12341", "뒤에 있던 곳도 읽었다");
  } finally { globalThis.fetch = real; }
});

test("자동 선정, 운영사가 직접 고치지 않은 목표는 코드 기본값(220 · 180)을 따르고, 자동 선정이 옛 기본값을 굳혀 저장하지 않는다", async () => {
  const db = (await env0()).DB;
  // 12-06 라이브에 저장돼 있던 모양, 자동 선정이 그때 기본값(150 · 100)을 통째로 저장해 둔 것
  await D.setSetting(db, P.AUTO_KEY, JSON.stringify({ on: true, seeds: ["창업"], target: 150, shopSeeds: ["화장품"], shopTarget: 100, last: "2026-12-06T01:40:06.737Z", shopStarted: true }));
  const c = await P.autoSettings(db);
  assert.deepEqual([c.target, c.shopTarget], [P.AUTO_DEFAULT.target, P.AUTO_DEFAULT.shopTarget]);
  assert.equal(c.target + c.shopTarget, 400, "업종 220 + 상품 180 에서 출발");
  assert.ok(P.MAX_KEYWORDS > 400, "천장은 그보다 높다, 날마다 늘어난다");
  assert.equal(c.shopStarted, true, "다른 기록은 그대로");
  // 자동 선정이 돌아도 목표 · 씨앗을 저장하지 않는다
  await P.runAutoKeywords({ DB: db }, { force: true, fetchImpl: async () => new Response("x", { status: 500 }), nowMs: Date.UTC(2026, 11, 7, 0) });
  const raw = JSON.parse(await D.getSetting(db, P.AUTO_KEY));
  assert.equal(raw.target, undefined); assert.equal(raw.shopTarget, undefined);
  // 운영사가 화면에서 정하면 그 값을 지킨다
  await P.saveAutoSettings(db, { on: true, target: 100, shopTarget: 50 });
  const d = await P.autoSettings(db);
  assert.deepEqual([d.target, d.shopTarget, d.custom], [100, 50, true]);
  await P.runAutoKeywords({ DB: db }, { force: true, fetchImpl: async () => new Response("x", { status: 500 }), nowMs: Date.UTC(2026, 11, 8, 0) });
  assert.deepEqual([(await P.autoSettings(db)).target, (await P.autoSettings(db)).shopTarget], [100, 50]);
  assert.equal(P.AUTO_ROTATE_PER_DAY, 20, "약한 키워드를 하루 20개씩(갈래마다) 갈아 끼운다");
});

test("다음 광고, 클릭 과금 주소(ader)는 열지도 저장하지도 않고, 같은 칸의 진짜 주소 · 보이는 주소로 홈페이지를 잡는다 · 포털 링크는 버린다", async () => {
  // 2026-12-06 라이브 다음 화면 구조(줄임)
  const ader = "https://ader.naver.com/v1/hf7xipKGUH2ds0GsV1mew?c=daum.ch1&amp;t=0";
  const html = `<c-header-collection data-title="파워링크"><a href="https://saedu.naver.com/help/faq" onclick="smartLog(this, 'dc=0NL&pg=1&at=link&e=14&d=saedu.naver.com', event)">도움말</a>
    <c-link slot="other" data-href="https://saedu.naver.com/adbiz/searchad/intro.nhn">신청하기</c-link></c-header-collection>
    <c-list-ad> <div class="c-item-ad"> <div class="item-title"> <div class="wrap_url"> <a href="${ader}" class="link_item" onclick="smartLog(this, 'dc=0NL&pg=1&at=link&p=21&r=1&rc=10&d=https%3A%2F%2Facerentcar.co.kr%2F', event)"> <span class="link_site">에이스렌터카</span> <span class="txt_url clamp-g1">acerentcar.co.kr</span> </a> </div>
    <strong class="tit-g clamp-g"> <a href="${ader}"><span class="txt_headline"><b>월</b><b>렌트</b> 에이스렌터카</span></a> </strong> <p class="conts-desc"><a href="${ader}">레이 <b>월</b> 60만원부터</a></p> </div> </div>
    <div class="c-item-ad"> <div class="wrap_url"><a href="${ader}"><span class="link_site">비카</span> <span class="txt_url clamp-g1">www.bcar.kr</span></a></div></div>
    <div class="c-item-ad"> <a href="${ader}" onclick="smartLog(this, 'd=https%3A%2F%2Fsmartstore.naver.com%2Fx', event)"><span class="link_site">스토어</span></a></div>
    </c-list-ad> <a href="https://v.daum.net/loop">다음 루프</a>`;
  const ads = P.parseDaumAds(html);
  assert.deepEqual(ads.map((a) => [a.name, a.url, a.key]), [["에이스렌터카", "https://acerentcar.co.kr/", "acerentcar.co.kr"], ["비카", "https://www.bcar.kr/", "bcar.kr"]]);
  assert.equal(ads[0].title, "월렌트 에이스렌터카");
  assert.equal(ads[0].desc, "레이 월 60만원부터");
  assert.ok(ads.every((a) => !/ader\.naver|daum\.net|naver\.com/.test(a.url)), "클릭 과금 주소 · 포털 링크는 없다");
  // 예전 파서가 쌓은 줄 정리, ader · 포털 줄만 지우고, 진짜 홈페이지 줄은 그대로. 한 번만 돈다.
  const env = makeEnv(); await ensureSchema(env.DB); const db = env.DB;
  const ins = (key, url, t) => D.run(db, "INSERT INTO powerlink_ads (key,name,url,first_seen,last_seen,days,ad_types) VALUES (?,?,?,'2026-12-06','2026-12-06',1,?)", key, key, url, t);
  await ins("ader.naver.com/v1/abc", "https://ader.naver.com/v1/abc", "다음");
  await ins("dic.daum.net/x", "https://dic.daum.net/x", "다음");
  await ins("real.kr", "https://real.kr/", "다음");
  await ins("ader-pl", "https://ader.naver.com/v1/zzz", "파워링크");
  await D.run(db, "INSERT INTO powerlink_hits (day,keyword,key,rank) VALUES ('2026-12-06','렌트','ader.naver.com/v1/abc',201)");
  assert.equal(await P.cleanDaumJunk(db), 2);
  assert.deepEqual((await D.all(db, "SELECT key FROM powerlink_ads ORDER BY key")).map((r) => r.key), ["ader-pl", "real.kr"]);
  assert.equal((await D.first(db, "SELECT COUNT(*) AS n FROM powerlink_hits")).n, 0);
  await ins("ader.naver.com/v1/new", "https://ader.naver.com/v1/new", "다음");
  assert.equal(await P.cleanDaumJunk(db), 0, "한 번만");
});

test("하단 읽기, Cloudflare 호출 한도('Too many subrequests')에 걸리면 그 곳 잘못으로 적지 않고 다음 차례로 미룬다", async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async () => { throw new Error("Too many subrequests by single Worker invocation."); };
  try {
    assert.deepEqual(await P.fetchFooter("https://limit.kr/"), { later: true });
  } finally { globalThis.fetch = real; }
  assert.ok(P.FOOTER_SHARED_TICK_FETCHES < P.FOOTER_TICK_FETCHES, "웹훅 차례는 하단 몫을 줄인다");
  const src = (await import("node:fs")).readFileSync(new URL("../src/scheduled.js", import.meta.url), "utf8");
  assert.match(src, /runFooterFill\((?:env|e), \{ fetchBudget: \(await import\("\.\/powerlink\.js"\)\)\.FOOTER_SHARED_TICK_FETCHES \}\)/);
});

test("키워드 영구 증가, 목표가 다 찬 날마다 다음 목표가 +50(업종 30 · 상품 20), 하루 한 번만, 못 채운 날은 그대로, 천장까지", async () => {
  const db = (await env0()).DB; const env = { DB: db };
  const fetchImpl = async () => new Response("x", { status: 500 });
  await P.saveAutoSettings(db, { on: true, seeds: "가", target: 2, shopSeeds: "나", shopTarget: 1 });
  const fill = async (auto, n, tag) => { for (let i = 0; i < n; i++) await P.addKeyword(db, `${tag}${i}`, { auto }); };
  await fill(1, 2, "업"); await fill(2, 1, "상");
  await D.setSetting(db, P.AUTO_KEY, JSON.stringify({ ...JSON.parse(await D.getSetting(db, P.AUTO_KEY)), last: "2026-12-05T00:00:00.000Z" }));
  await P.runAutoKeywords(env, { fetchImpl, nowMs: Date.UTC(2026, 11, 6, 0) });
  let c = await P.autoSettings(db);
  assert.deepEqual([c.target, c.shopTarget], [2 + 30, 1 + 20], "다 찼으니 늘었다");
  await P.runAutoKeywords(env, { fetchImpl, nowMs: Date.UTC(2026, 11, 6, 0), force: true });
  assert.equal((await P.autoSettings(db)).target, 32, "같은 날 두 번 늘지 않는다");
  await P.runAutoKeywords(env, { fetchImpl, nowMs: Date.UTC(2026, 11, 7, 0) });
  assert.equal((await P.autoSettings(db)).target, 32, "못 채웠으면(2/32) 그대로");
  // 운영사가 숫자를 적으면 그게 새 출발점
  c = await P.saveAutoSettings(db, { on: true, target: 5, shopTarget: 0 });
  assert.deepEqual([c.target, c.shopTarget], [5, 0]);
  // 천장 · 돌아가며 읽기
  assert.equal(P.keywordCycleDays(P.KEYWORD_DAILY_CAP), 1);
  assert.equal(P.keywordCycleDays(P.KEYWORD_DAILY_CAP + 1), 2);
  assert.equal(P.keywordCycleDays(P.MAX_KEYWORDS), Math.ceil(P.MAX_KEYWORDS / P.KEYWORD_DAILY_CAP));
});

test("키워드가 하루 능력보다 많으면 며칠에 나눠 돌아가며 읽는다, 오래 안 읽은 것부터", async () => {
  const db = (await env0()).DB; const env = { DB: db };
  const n = P.KEYWORD_DAILY_CAP + 10;   // 이틀 주기
  for (let i = 0; i < n; i++) await D.run(db, "INSERT INTO powerlink_keywords (keyword, created_at, last_run_at) VALUES (?, '2026-12-01 00:00:00', ?)", `k${i}`, i < 5 ? "2026-12-04 01:00:00" : "2026-12-05 01:00:00");
  const read = [];
  await P.runKeywordTick(env, { nowMs: Date.UTC(2026, 11, 6, 3), limit: 10, fetcher: async (kw) => { read.push(kw); return { ads: [] }; } });
  assert.deepEqual(read.sort(), ["k0", "k1", "k2", "k3", "k4"], "이틀 주기, 어제(12-05) 읽은 것은 아직, 그제(12-04) 읽은 것만");
});

test("부를 이름, 하단 상호를 먼저(법인 표시는 뗀다), 없으면 이름 같은 광고 업체명만, 광고 문구면 빈칸('담당자님')", () => {
  assert.equal(P.callName({ name: "가장맛있는치킨창업", biz_name: "(주)치킨마루" }), "치킨마루");
  assert.equal(P.callName({ name: "x", biz_name: "주식회사 유어팀" }), "유어팀");
  for (const n of ["100만구독설비", "1천만원 지원, b;eat", "가장맛있는치킨창업", "BNK캐피탈공식지점", "가슴성형은 미다스의원", "24시법률 서울경기인천상담"])
    assert.equal(P.callName({ name: n }), "", n);
  for (const n of ["감동국밥", "법무법인테헤란", "강남 미니쉬치과의원", "LG헬로렌탈"]) assert.equal(P.callName({ name: n }), n, n);
  const rows = P.contactRows([{ name: "가장맛있는치킨창업", biz_name: "", url: "https://a.kr/", email: "a@a.kr", email_source: "commerce" }]);
  assert.match(rows[0][1], /부를 이름/);
  assert.equal(rows[1][1], "", "빈칸이면 '담당자님' 으로 부른다");
  const csv = P.toCsvRows([{ name: "감동국밥", url: "https://b.kr/" }]);
  assert.equal(csv[1][csv[0].length - 1], "감동국밥", "광고주 탭은 맨 끝 칸에, 기존 칸 순서는 그대로");
});

test("쇼핑광고 화면, 광고를 본 뒤 한참 더 나오지 않으면 끝까지 받지 않는다(CPU 절약) · 조각 경계에 걸친 표시도 놓치지 않는다", async () => {
  const mark = '"sourceType":"AD","sasType":"SHOPPING"';
  const ad = (i) => `${mark},"mallUrl":{"pcUrl":"https://shop${i}.kr/"},"productUrl":{"pcUrl":"https://shop${i}.kr/p/1"},"mallId":"m${i}","mallName":"가게${i}","productName":"상품","slotType":"x"`;
  const page = "x".repeat(300_000) + ad(1) + "y".repeat(5_000) + ad(2) + "z".repeat(1_500_000);
  let pulled = 0;
  const chunks = []; for (let i = 0; i < page.length; i += 7_777) chunks.push(new TextEncoder().encode(page.slice(i, i + 7_777)));   // 표시가 조각 경계에 걸치게 어중간한 크기로
  const body = new ReadableStream({ pull(c) { if (pulled < chunks.length) c.enqueue(chunks[pulled++]); else c.close(); } });
  const text = await P.readShoppingPage(new Response(body));
  assert.ok(text.length < 600_000, `끝까지 받지 않았다(${text.length})`);
  assert.deepEqual(P.parseShoppingAds(text).map((a) => a.key), ["shop1.kr", "shop2.kr"]);
  // 쇼핑광고가 없는 화면도 상한에서 멈춘다
  const big = new TextEncoder().encode("q".repeat(3_000_000)); let at = 0;
  const none = await P.readShoppingPage(new Response(new ReadableStream({ pull(c) { if (at < big.length) { c.enqueue(big.slice(at, at + 65_536)); at += 65_536; } else c.close(); } })));
  assert.ok(none.length <= P.SHOP_MAX + 70_000);
});

test("연락 목록, 같은 키워드는 가장 좋은 순위만 · 같은 이메일은 한 줄(다른 업체는 맨 끝 칸)", () => {
  assert.deepEqual(P.bestRanks(["정수기추천(7위)", "LG얼음정수기(2위)", "정수기추천(16위)", "정수기추천(쇼핑 3위)", "정수기추천(쇼핑 1위)"]),
    ["정수기추천(7위)", "LG얼음정수기(2위)", "정수기추천(쇼핑 1위)"]);
  assert.deepEqual(P.bestRanks(["a(9위)", "a(2위)"]), ["a(2위)"], "나중에 나온 더 좋은 순위로 바꾼다(자리는 처음 그대로)");
  const rows = P.mergeSameEmail([
    { name: "36화환플라워", url: "http://36000.biz", email: "Gwg@naver.com", ranks: "화분배달(20위)", phone: "1522-5959" },
    { name: "SK매직", url: "https://skmagic.site", email: "moon@x.com", ranks: "" },
    { name: "꽃천지꽃배달", url: "http://꽃천사.net", email: "gwg@naver.com", ranks: "화분배달(25위), 꽃배달추천(22위)", phone: "02-1" },
    { name: "이메일없음", url: "http://n.kr", email: "" },
  ]);
  assert.equal(rows.length, 3);
  assert.equal(rows[0].name, "36화환플라워");
  assert.equal(rows[0].phone, "1522-5959", "대표 줄 전화 그대로");
  assert.equal(rows[0].ranks, "화분배달(20위), 꽃배달추천(22위)");
  assert.equal(rows[0].sameEmailOthers, "꽃천지꽃배달 http://꽃천사.net");
  const sheet = P.contactRows(rows);
  assert.equal(sheet[0].at(-1), "같은 이메일의 다른 업체");
  assert.equal(sheet[1].at(-1), "꽃천지꽃배달 http://꽃천사.net");
  assert.equal(sheet[2].at(-1), "");
});

test("제휴 문의 페이지, 상품 후기 제목 · 상품 상세 링크는 창구로 치지 않는다", () => {
  const html = (a) => `<html><body>${a}<footer>상호명 : 가 | 사업자등록번호 : 214-86-12341</footer></body></html>`;
  assert.equal(P.parseFooter(html(`<a href="/product-review/1i8/x">파워J 프로 검색러의 30일 검색 결론 렌트리가 답이다 파트너</a><a href="/btob">제휴문의</a>`), "https://r.kr/").inquiry_url, "https://r.kr/btob");
  assert.equal(P.parseFooter(html(`<a href="/shop/shopdetail.html?branduid=1">입점 기념 특가</a>`), "https://b.kr/").inquiry_url, "");
  assert.equal(P.parseFooter(html(`<a href="/partner">파트너 제휴 안내</a>`), "https://c.kr/").inquiry_url, "https://c.kr/partner");
});

test("상호 자리에 다음 칸 이름표가 들어오면 버리고, 부를 이름에서 전화번호는 뗀다 · 제휴카드 링크는 창구가 아니다", () => {
  assert.equal(P.tidyFooter({ biz_name: "대표전화 : 02-928-6119" }).biz_name, "");
  assert.equal(P.tidyFooter({ biz_name: "안전지대" }).biz_name, "안전지대");
  assert.equal(P.callName({ name: "안전지대은호안전", biz_name: "대표전화 : 02-928-6119" }), "안전지대은호안전");
  assert.equal(P.callName({ name: "x", biz_name: "코웨이렌탈 1670-3060" }), "코웨이렌탈");
  const html = (a) => `<html><body>${a}<footer>상호명 : 가 | 사업자등록번호 : 214-86-12341</footer></body></html>`;
  assert.equal(P.parseFooter(html(`<a href="/card.asp">제휴카드 혜택</a>`), "https://w.kr/").inquiry_url, "");
});

test("예전에 잘못 저장된 제휴 문의 주소(카드 혜택 · 이벤트 · 뉴스)는 시트에 내보내지 않는다", () => {
  assert.equal(P.inquiryOk("https://wjplaza.com/card.asp?src=side_card"), false);
  assert.equal(P.inquiryOk("https://1661-7780.cowaymall.co.kr/content/eventCard"), false);
  assert.equal(P.inquiryOk("https://www.mt.co.kr/industry/2026/03/24/2026032411053665023"), false);
  assert.equal(P.inquiryOk("https://www.kolonmall.com/Partner"), true);
  const rows = P.contactRows([{ name: "웅진프라자", url: "http://wjplaza.com", email: "a@b.kr", inquiry_url: "https://wjplaza.com/card.asp" }]);
  assert.equal(rows[1][6], "");
});

test("하단 이메일 고르기, 홈페이지 도메인 → 무료 메일 → 그 밖, 남의 큰 회사 주소는 뺀다", () => {
  assert.equal(P.emailFitsSite("privacy@anthropic.com", "https://algocare.me"), false);
  assert.equal(P.emailFitsSite("privacy@anthropic.com", "https://www.anthropic.com/"), true, "그 회사 자기 홈페이지면 괜찮다");
  assert.equal(P.emailFitsSite("a@naver.com", "https://x.kr"), true);
  assert.deepEqual(P.rankEmails(["privacy@anthropic.com", "x@other.co.kr", "me@gmail.com", "cs@shop.co.kr"], "https://www.shop.co.kr/"),
    ["cs@shop.co.kr", "me@gmail.com", "x@other.co.kr"]);
});

test("광고주를 많이 내보낼 때 순위는 한 번에 묻는다, 무료 요금제 '한 번 실행에 D1 질의 50번' 한도", async () => {
  const env = await env0(); const db = env.DB;
  for (let i = 0; i < 1000; i++) {
    await D.run(db, "INSERT INTO powerlink_ads (key,name,url,first_seen,last_seen,days) VALUES (?,?,?,?,?,1)", `q${i}.kr`, `업체${i}`, `https://q${i}.kr`, "2026-12-07", "2026-12-07");
    await D.run(db, "INSERT INTO powerlink_hits (day,keyword,rank,key) VALUES (?,?,?,?)", "2026-12-07", "kw" + (i % 7), Math.floor(i / 7) + 1, `q${i}.kr`);
  }
  let n = 0;
  const counted = { prepare: (sql) => { n++; return db.prepare(sql); }, batch: (s) => db.batch(s) };
  const rows = await P.listAds(counted, { limit: 10000 });
  assert.equal(rows.length, 1000);
  assert.ok(n <= 3, `질의 ${n}번`);
  assert.equal(rows.find((r) => r.key === "q8.kr").ranks, "kw1(2위)");
});

test("모으기, 광고 40개짜리 키워드도 DB 질의는 몇 번뿐 (무료 요금제 '한 번 실행에 50번' 한도)", async () => {
  const env = await env0(); const raw = env.DB;
  await P.addKeyword(raw, "임플란트");
  let n = 0;
  const db = { prepare: (sql) => { const st = raw.prepare(sql); const w = (s) => ({ bind: (...a) => w(s.bind(...a)),
      first: (...a) => (n++, s.first(...a)), all: (...a) => (n++, s.all(...a)), run: (...a) => (n++, s.run(...a)), __raw: s }); return w(st); },
    batch: (ss) => (n++, raw.batch(ss.map((s) => s.__raw || s))) };
  const ads = Array.from({ length: 40 }, (_, i) => item(`https://s${i}.kr`, `업체${i}`, "t"));
  const r = await P.runPowerlinkCollect({ ...env, DB: db }, { fetcher: fake({ "임플란트": ads }), today: "2026-12-01" });
  assert.equal(r.fresh, 40);
  assert.ok(n <= 8, `질의 ${n}번, 광고마다 한 번씩 보내면 한도를 넘는다`);
  assert.equal((await raw.prepare("SELECT COUNT(*) c FROM powerlink_hits").first()).c, 40, "묶어 보내도 40개 모두 저장");
});

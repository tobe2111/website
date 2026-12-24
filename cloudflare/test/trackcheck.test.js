// 구매 추적 점검표: 홈페이지 첫 화면 태그 찾기 · 주소 안전 검사 · 매체별 점검 줄
// 실행: node --experimental-sqlite --test cloudflare/test/trackcheck.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "../src/trackCheck.js";

const PAGE = `<html><head>
<script async src="https://www.googletagmanager.com/gtag/js?id=AW-123456789"></script>
<script>gtag('config','AW-123456789');gtag('config','G-ABCDEF1234');</script>
<script>!function(f,b,e,v){}(window,document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init', '112233445566778');</script>
</head><body><script src="//wcs.naver.net/wcslog.js"></script></body></html>`;

const res = (status, body = "", headers = {}) => ({ status, ok: status >= 200 && status < 300, headers: new Headers(headers), text: async () => body });

test("첫 화면에서 구글 태그 · 메타 픽셀 · 네이버 공통 스크립트를 찾는다", () => {
  const s = T.scanTags(PAGE, "https://shop.example.com/");
  assert.deepEqual(s.google.ads, ["AW-123456789"]);
  assert.deepEqual(s.google.ga4, ["G-ABCDEF1234"]);
  assert.equal(s.google.tag, true);
  assert.deepEqual(s.meta.ids, ["112233445566778"]);
  assert.equal(s.meta.pixel, true);
  assert.equal(s.naver.wcs, true);
  assert.equal(s.builder, null);
  const none = T.scanTags("<html>cafe24 쇼핑몰 <script src='https://www.googletagmanager.com/gtm.js?id=GTM-AB12CD'></script></html>");
  assert.equal(none.google.tag, false);
  assert.equal(none.google.gtm, true);
  assert.equal(none.meta.pixel, false);
  assert.equal(none.builder.name, "카페24");
  assert.equal(T.scanTags("", "https://smartstore.naver.com/abc").builder.key, "smartstore");
});

test("주소 검사: 내부망 · IP 는 거절, http 는 https 로, 옮겨 가기도 다시 검사", async () => {
  const calls = [];
  const fx = async (u) => {
    calls.push(u);
    if (u === "https://shop.example.com/") return res(301, "", { location: "/home" });
    if (u === "https://shop.example.com/home") return res(200, PAGE);
    if (u === "https://bad.example.com/") return res(302, "", { location: "http://127.0.0.1/admin" });
    return res(404);
  };
  const ok = await T.fetchSite("http://shop.example.com/", { fetchImpl: fx });
  assert.equal(ok.url, "https://shop.example.com/home");
  assert.match(ok.html, /AW-123456789/);
  assert.match((await T.fetchSite("https://10.0.0.1/", { fetchImpl: fx })).error, /내부망/);
  assert.match((await T.fetchSite("localhost", { fetchImpl: fx })).error, /내부망|공개/);
  assert.match((await T.fetchSite("https://bad.example.com/", { fetchImpl: fx })).error, /내부망|https/);
  assert.ok(!calls.some((u) => u.includes("127.0.0.1")), "내부 주소는 한 번도 부르지 않는다");
  assert.match((await T.fetchSite("https://none.example.com/", { fetchImpl: fx })).error, /404/);
  assert.match((await T.fetchSite("", { fetchImpl: fx })).error, /주소/);
  assert.match((await T.fetchSite("https://me.example.com/", { fetchImpl: fx, selfOrigin: "https://me.example.com" })).error, /자신/);
});

test("점검표: 다 붙은 곳은 고칠 것 0, 빠진 곳은 고치는 법을 쉬운 말로", () => {
  const scan = T.scanTags(PAGE, "https://shop.example.com/");
  const good = T.checklist({ scan, google: { mode: "profit", conversionSetup: { status: "ok", purchase: 1, recent: 12, title: "" } },
    naver: { mode: "profit", tracking: { summary: "전환 추적 정상" } }, meta: { mode: "profit" } });
  assert.equal(good.todo, 0);
  assert.ok(good.sections.every((s) => s.rows.every((r) => r.ok === true && r.fix === "")));

  const bare = T.checklist({ scan: T.scanTags("<html></html>", "https://x.example.com"),
    google: { mode: "efficiency", conversionSetup: { status: "silent", purchase: 1, recent: 0, title: "구매 전환은 있는데 최근 30일 동안 한 건도 잡히지 않았습니다" } },
    naver: { mode: "efficiency" } });
  const g = bare.sections[0].rows;
  assert.equal(g[0].ok, false);
  assert.match(g[0].fix, /구글 태그/);
  assert.equal(g[1].ok, true);
  assert.equal(g[2].ok, false);
  assert.match(g[2].fix, /결제 완료/);
  assert.equal(bare.sections[1].rows[0].ok, false);
  assert.match(bare.sections[1].rows[1].fix, /guide\/tracking/);
  assert.equal(bare.sections[2].rows[1].ok, null, "메타 리포트가 없으면 '확인 못 함'");
  assert.equal(bare.todo, 5);

  // 구매 전환 자체가 없으면 '만드는 법'
  const nobuy = T.checklist({ google: { conversionSetup: { status: "no_purchase", purchase: 0, title: "구매 전환이 없습니다" } } });
  assert.equal(nobuy.sections[0].rows[1].ok, false);
  assert.match(nobuy.sections[0].rows[2].fix, /새 전환 액션/);
  assert.equal(nobuy.sections[0].rows[0].ok, null, "홈페이지를 안 읽었으면 '확인 못 함'");

  // 빌더 · 스마트스토어는 고치는 법이 다름
  const c24 = T.checklist({ scan: T.scanTags("<html>echosting.cafe24.com</html>") });
  assert.match(c24.sections[0].rows[0].fix, /카페24 관리자/);
  const ss = T.checklist({ scan: T.scanTags("", "https://smartstore.naver.com/a") });
  assert.equal(ss.sections[1].rows[0].ok, true);
  assert.match(ss.sections[2].rows[0].fix, /스마트스토어/);
  // GTM 만 있으면 단정하지 않음
  assert.equal(T.checklist({ scan: T.scanTags("GTM-AB12CD") }).sections[0].rows[0].ok, null);
  assert.ok(!JSON.stringify([good, bare, nobuy, c24, ss]).includes("—"));
});

test("태그 관리자(GTM) 상자 안쪽까지 읽어 구글 · 메타 · 네이버 태그와 구매 태그를 찾는다", async () => {
  const BOX = 'var data={"resource":{"tags":[{"function":"__awct","vtp_conversionId":"987654321","vtp_conversionLabel":"x"},' +
    '{"function":"__html","vtp_html":"\\u003Cscript\\u003Efbq(\\"init\\",\\"112233445566\\");fbq(\\"track\\",\\"Purchase\\")\\u003C\\/script\\u003E' +
    '\\u003Cscript src=\\"\\/\\/wcs.naver.net\\/wcslog.js\\"\\u003E"}]}}';
  const x = T.scanGtm(BOX);
  assert.deepEqual(x.google.ads, ["AW-987654321"]);
  assert.equal(x.google.purchase, true);
  assert.deepEqual(x.meta.ids, ["112233445566"]);
  assert.equal(x.meta.purchase, true);
  assert.equal(x.naver.wcs, true);
  assert.equal(x.naver.conversion, false);

  // 주소는 구글 서버 한 곳만, 번호 모양이 이상하면 부르지도 않는다
  const calls = [];
  const fx = async (u) => { calls.push(u); return u.endsWith("GTM-AB12CD") ? res(200, BOX) : res(404); };
  assert.equal((await T.fetchGtm("gtm-ab12cd", { fetchImpl: fx })).id, "GTM-AB12CD");
  assert.match((await T.fetchGtm("GTM-ZZZZ9", { fetchImpl: fx })).error, /404/);
  assert.match((await T.fetchGtm("GTM-AB/../x", { fetchImpl: fx })).error, /모양/);
  assert.ok(calls.every((u) => u.startsWith("https://www.googletagmanager.com/gtm.js?id=GTM-")));

  // 첫 화면엔 GTM 만 있을 때: 합치면 '됨' + 태그 관리자 안이라고 표시
  const page = T.scanTags("<script src='https://www.googletagmanager.com/gtm.js?id=GTM-AB12CD'></script>", "https://x.example.com/");
  const before = T.checklist({ scan: page });
  assert.equal(before.sections[0].rows[0].ok, null, "상자를 못 읽었으면 '확인 못 함'");
  const merged = T.mergeGtm(page, [{ id: "GTM-AB12CD", scan: x }]);
  const after = T.checklist({ scan: merged, meta: { mode: "profit" } });
  assert.equal(after.sections[0].rows[0].ok, true);
  assert.match(after.sections[0].rows[0].note, /AW-987654321.*태그 관리자 안/);
  assert.equal(after.sections[1].rows[0].ok, true);
  assert.match(after.sections[2].rows[0].note, /112233445566.*태그 관리자 안/);
  assert.match(after.sections[2].rows[1].note, /Purchase/);

  // 상자를 읽었는데 구글 태그가 없으면 '안 됨'(고칠 것)
  const empty = T.mergeGtm(page, [{ id: "GTM-AB12CD", scan: T.scanGtm("var data={}") }]);
  const e = T.checklist({ scan: empty });
  assert.equal(e.sections[0].rows[0].ok, false);
  assert.match(e.sections[0].rows[0].note, /안까지 봤지만/);
  // 상자를 못 읽었으면 그대로 '확인 못 함' + 실패 이유를 남김
  const fail = T.mergeGtm(page, [{ error: "태그 관리자 GTM-AB12CD 를 읽지 못했습니다 (응답 404)." }]);
  assert.equal(T.checklist({ scan: fail }).sections[0].rows[0].ok, null);
  assert.equal(fail.google.failed.length, 1);
});

test("상담 · 신청형 업체: 문의 전환이 있으면 구매 전환을 만들라고 하지 않음", () => {
  const conv = (recent, kind = "문의") => ({ mode: "efficiency", conversionSetup: { status: "no_purchase", title: "x", purchase: 0, actions: [{ name: "리드 양식: 제출", kind, on: true, recent }, { name: "페이지 조회", kind: "페이지 방문", on: true, recent: 9 }] } });
  const g = (r) => T.checklist({ google: r, only: ["google"] });
  let c = g(conv(0));
  assert.equal(c.todo, 1);
  assert.match(c.sections[0].rows[1].label, /문의 전환이 있음/);
  assert.equal(c.sections[0].rows[1].ok, true);
  assert.match(c.sections[0].rows[2].note, /최근 30일 0건/);
  assert.match(c.sections[0].rows[2].fix, /신청이 있었는지/);
  const quiet = conv(0); quiet.conversionSetup.actions[1].recent = 0; quiet.totals = { clk: 21407 };
  assert.match(g(quiet).sections[0].rows[2].note, /페이지 조회까지 모두 0건/);
  assert.match(g(quiet).sections[0].rows[2].fix, /태그가 작동하지 않는/);
  quiet.totals.clk = 300;
  assert.match(g(quiet).sections[0].rows[2].fix, /신청이 있었는지/);
  assert.equal(g(conv(4)).todo, 0);
  assert.equal(g(conv(null)).sections[0].rows[2].ok, null);
  c = g(conv(3, "장바구니"));                       // 문의가 아닌 전환만 있으면 예전처럼 구매 전환 안내
  assert.match(c.sections[0].rows[1].label, /'구매' 전환/);
  assert.equal(c.todo, 2);
});

test("주간 요약: 멈춘 광고를 '잘 맞고 있다'고 쓰지 않음 · 문의 건수", async () => {
  const { makeEnv } = await import("./shim.js"), G = await import("../src/googleAds.js"), M = await import("../src/metaAds.js");
  const db = makeEnv().DB, now = Date.now();
  const rep = (h) => ({ generatedAt: new Date(now - h * 3600e3).toISOString(), mode: "efficiency", totals: { cost: 1 }, alerts: [{ type: "stopped", level: "높음", title: "광고가 10일째 나가지 않고 있습니다", detail: "<b>" }],
    conversionSetup: { purchase: 0, actions: [{ kind: "문의", on: true, recent: 4 }] } });
  const g = (await G.weeklyMail(db, { customer_id: "1234567890", name: "가게" }, rep(1), now)).html;
  assert.match(g, /10일째/);
  assert.match(g, /&lt;b&gt;/);
  assert.doesNotMatch(g, /잘 맞고/);
  assert.match(g, /구글이 센 문의[\s\S]*4건/);
  assert.match((await M.weeklyMail(db, { account_id: "7654321", name: "가게" }, rep(1), now)).html, /10일째/);
  assert.doesNotMatch((await G.weeklyMail(db, { customer_id: "1234567890", name: "가게" }, rep(80), now)).html, /10일째/);
});

test("고객에게 보낼 문구: 문제가 있는 것만, 카카오 채팅 링크는 늘", () => {
  const google = { totals: { clk: 21407 }, conversionSetup: { status: "no_purchase", purchase: 0, title: "x", actions: [{ name: "신청", kind: "문의", on: true, recent: 0 }, { name: "페이지 조회", kind: "페이지 방문", on: true, recent: 0 }] } };
  const none = T.scanTags("<html></html>", "https://a.example.com/"), tagged = T.scanTags(PAGE, "https://a.example.com/");
  const ask = (o, i = 0) => T.fixAsk(T.checklist(o).sections[i], { name: "가게", url: "https://a.example.com/land" });
  const a = ask({ scan: none, google });
  assert.match(a, /1\. 홈페이지 모든 페이지에 구글 태그를 붙여/);
  assert.match(a, /2\. 상담 · 신청을 마친 화면/);
  assert.match(a, /https:\/\/a\.example\.com\/land/);
  assert.match(a, /pf\.kakao\.com\/_AITdn\/chat/);
  const b = ask({ scan: tagged, google });
  assert.match(b, /페이지를 본 기록이 0건/);
  assert.match(b, /신청이 몇 건이었는지/);
  assert.doesNotMatch(b, /지금은 보이지 않습니다/);
  assert.match(ask({ scan: none }, 2), /메타 픽셀을 붙여/);
  assert.equal(ask({ scan: tagged }, 2), "", "문제가 없으면 문구도 없음");
  assert.equal(ask({ google: { conversionSetup: { status: "no_purchase", purchase: 0, title: "x", actions: [] } } }), "", "구글 계정 안에서 우리가 할 일은 부탁하지 않음");
  assert.equal(ask({ scan: T.scanTags("", "https://smartstore.naver.com/x") }), "", "붙일 수 없는 곳");
  assert.match(T.trackAsk("가게"), /pf\.kakao\.com/);
  for (const s of [a, b, T.trackAsk("가게")]) assert.ok(!s.includes("\u2014"));
  google.conversionSetup.actions[1].recent = 50;
  assert.match(ask({ scan: tagged, google }), /정말 없었는지/);
});

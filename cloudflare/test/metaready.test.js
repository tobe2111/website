// 켜기 전 페이지 점검: 쉬는 광고를 다시 켜면 도착할 페이지의 픽셀 · 열림을 미리 봄
// 실행: node --experimental-sqlite --test cloudflare/test/metaready.test.js
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import * as M from "../src/metaAds.js";
import * as R from "../src/metaReady.js";
import { pageBlock } from "../src/metaPages.js";

let env, db, calls, ads, pages, pixels;
const A = { account_id: "8880001", name: "새가게" };
const ad = (id, name, link) => ({ id, name, creative: { object_story_spec: { link_data: { link } } } });
const px = (id) => `<head><meta name="viewport" content="width=device-width"><script>fbq('init','${id}')</script></head>`;
const fx = async (u, i = {}) => {
  u = String(u); calls.push([i.method || "GET", u]);
  if (/graph\.facebook\.com/.test(u)) {
    if (/\/adspixels/.test(u)) return pixels ? Response.json({ data: pixels.map((id) => ({ id })) }) : Response.json({ error: { message: "no", code: 200 } }, { status: 400 });
    return Response.json({ data: /\/ads\?/.test(u) ? ads : [] });
  }
  const p = pages[u];
  return p === undefined ? new Response("", { status: 404 }) : typeof p === "number" ? new Response("", { status: p }) : new Response(p);
};
const run = (plan = null) => R.checkReady(env, db, A, plan, { fetchImpl: fx });
const titles = (st, i = 0) => st.pages[i].found.map((x) => `${x.level}:${x.title}`);
beforeEach(() => { env = { ...makeEnv(), META_ACCESS_TOKEN: "EAAB" + "x".repeat(60), PUBLIC_ORIGIN: "https://app.ur-team.com" }; db = env.DB; calls = []; pages = {}; pixels = ["111122223333"]; ads = []; });

test("남의 홈페이지: 맞는 픽셀 · 다른 픽셀 · 없음 · 열리지 않음, 확실하지 않으면 단정하지 않음", async () => {
  ads = [ad("1", "가", "https://shop.example.com/p?no=7&utm_source=fb&fbclid=x&ad_id={{ad.id}}")];
  pages["https://shop.example.com/p?no=7"] = px("111122223333");
  let st = await run(); assert.equal(st.pages[0].url, "https://shop.example.com/p?no=7", "상품 번호는 남기고 광고 꼬리표만 뗌"); assert.deepEqual(titles(st), []);
  pages["https://shop.example.com/p?no=7"] = px("999988887777"); assert.match(titles(await run())[0], /^bad:다른 광고 계정의 픽셀/);
  pixels = null; assert.deepEqual(titles(await run()), [], "계정의 픽셀을 못 읽으면 다르다고 말하지 않음");
  pages["https://shop.example.com/p?no=7"] = "<html></html>"; const no = titles(await run()); assert.match(no[0], /^ask:첫 화면에서 메타 픽셀을 찾지 못했습니다/); assert.match(no[1], /^ask:휴대폰/);
  delete pages["https://shop.example.com/p?no=7"]; assert.match(titles(await run())[0], /^bad:페이지가 제대로 열리지/);
  pages["https://shop.example.com/p?no=7"] = 403; assert.match(titles(await run())[0], /^ask:페이지를 확인하지 못했습니다/);
  assert.ok(calls.every(([m]) => m === "GET"), "읽기만 함");
});

test("태그 관리자 안의 픽셀도 찾고, 상자를 못 읽으면 없다고 하지 않음", async () => {
  ads = [ad("1", "가", "https://gtm.example.com/")]; const g = "https://www.googletagmanager.com/gtm.js?id=GTM-ABCD123";
  pages["https://gtm.example.com/"] = `<meta name="viewport" content="x"><script src="https://www.googletagmanager.com/gtm.js?id=GTM-ABCD123"></script>`;
  pages[g] = `var data={"vtp_pixelId":"111122223333"}`; assert.deepEqual(titles(await run()), []);
  pages[g] = 500; assert.deepEqual(titles(await run()), ["ask:픽셀을 확인하지 못했습니다"]);
});

test("우리 모집 랜딩은 스스로 부르지 않고 DB 로 확인", async () => {
  const id = await D.createAssociation(db, { slug: "brand", name: "브랜드", kind: "franchise" }).then((x) => (x && x.id) || x);
  await D.run(db, "UPDATE associations SET kind='franchise', active=1 WHERE slug='brand'");
  const s = await D.getAssociationBySlug(db, "brand"); assert.ok(s, String(id));
  ads = [ad("1", "가", "https://app.ur-team.com/t/brand")];
  assert.match(titles(await run())[0], /^bad:메타 픽셀이 연결돼 있지 않습니다/);
  await D.setMetaPixel(db, s.id, "111122223333"); assert.deepEqual(titles(await run()), []);
  ads = [ad("1", "가", "https://app.ur-team.com/t/none")]; assert.match(titles(await run())[0], /^bad:페이지가 제대로/);
  assert.ok(!calls.some(([, u]) => /ur-team\.com/.test(u)));
});

test("'이것부터 켜세요' 소재만 묻고, 같은 페이지는 한 번, 세 페이지까지", async () => {
  ads = [1, 2, 3, 4, 5].map((i) => ad(String(i), `소재${i}`, `https://s.example.com/${i === 2 ? 1 : i}?utm_content=${i}`));
  const st = await run({ best: [{ id: "120200000000000001" }, { id: "x" }] });
  const q = new URL(calls.find(([, u]) => /\/ads\?/.test(u))[1]).searchParams;
  assert.deepEqual(JSON.parse(q.get("filtering"))[0].value, ["120200000000000001"]);
  assert.equal(st.pages.length, 3); assert.equal(st.more, true); assert.deepEqual(st.pages[0].ads, ["소재1", "소재2"]);
  await run(); assert.match(calls.filter(([, u]) => /\/ads\?/.test(u)).pop()[1], /updated_time_descending/);
});

test("화면: 글자는 그대로 · 상태 표시, 아침 점검은 쉬는 계정만 일주일에 한 번", async () => {
  const h = pageBlock(A, { at: new Date().toISOString(), pages: [{ url: "https://a.example.com/<b>", ads: ["<i>"], found: [{ level: "bad", title: "문제", how: "방법" }] }] }, "c");
  assert.match(h, /고칠 것 1개/); assert.doesNotMatch(h, /<i>|\/<b>"|—|undefined/); assert.match(pageBlock(A, null, "c"), /아직 안 함/);
  assert.match(pageBlock(A, { at: new Date().toISOString(), pages: [] }, "c"), /볼 페이지 없음/);
  await M.saveAccount(db, M.normalizeAccount((k) => ({ account_id: "8880001", name: "새가게", managed: "1" })[k]).value);
  ads = [ad("1", "가", "https://shop.example.com/")]; pages["https://shop.example.com/"] = px("111122223333");
  const day = 86400000, t0 = Date.parse("2026-12-20T01:00:00Z"), hits = () => calls.filter(([, u]) => u === "https://shop.example.com/").length;
  const morning = async (t) => { await D.setSetting(db, M.idleKey("8880001"), new Date(t).toISOString().slice(0, 19)); await M.watchMeta(env, t, async () => ({ sent: true }), { fetchImpl: fx }); };
  await morning(t0); assert.equal(hits(), 1); await morning(t0 + day); assert.equal(hits(), 1); await morning(t0 + 8 * day); assert.equal(hits(), 2);
});

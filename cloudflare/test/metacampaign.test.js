// 운영사 콘솔 → 메타 광고 → 캠페인: 목록 읽기 · 꺼진 캠페인 만들기 · 콘솔에서 만든 꺼진 캠페인만 지우기
// 실행: node --experimental-sqlite --test cloudflare/test/metacampaign.test.js
import { test, before } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import * as M from "../src/metaAds.js";
import { hashPassword } from "../src/crypto.js";

const BASE = "http://localhost";
let env, jar;
const f = (p, init = {}) => worker.fetch(new Request(BASE + p, { redirect: "manual", ...init }), env, { waitUntil() {}, passThroughOnException() {} });
const jarOf = (r) => (r.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
const csrfIn = (h) => (/name="_csrf" value="([^"]+)"/.exec(h) || [])[1];
async function post(path, body) {
  const page = await (await f("/super/meta", { headers: { cookie: jar } })).text();
  return f(path, { method: "POST", headers: { cookie: jar, origin: BASE, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ _csrf: csrfIn(page) || "x", ...body }) });
}
const loc = (r) => decodeURIComponent((r.headers.get("location") || "").replace(/\+/g, " "));

before(async () => {
  env = makeEnv();
  const pw = await hashPassword("pass1234");
  await D.createUser(env.DB, { email: "super@p.kr", passwordHash: pw.hash, salt: pw.salt, name: "운영자", role: "SUPERADMIN", associationId: null });
  const g = await f("/login"); const seed = jarOf(g);
  const r = await f("/login", { method: "POST", headers: { cookie: seed, origin: BASE, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ _csrf: csrfIn(await g.text()), email: "super@p.kr", password: "pass1234" }) });
  jar = [seed, jarOf(r)].filter(Boolean).join("; ");
  await M.saveAccount(env.DB, M.normalizeAccount((k) => ({ account_id: "1234567", name: "가게", margin: "", vat: "1", managed: "1" })[k]).value);
});

test("캠페인: 입력 검사", () => {
  assert.ok(M.campaignDraft((k) => ({ name: "", objective: "OUTCOME_TRAFFIC" })[k]).error);
  assert.ok(M.campaignDraft((k) => ({ name: "a", objective: "REACH" })[k]).error);
  assert.ok(M.campaignDraft((k) => ({ name: "x".repeat(101), objective: "OUTCOME_TRAFFIC" })[k]).error);
  assert.deepEqual(M.campaignDraft((k) => ({ name: "  겨울   세일 ", objective: "outcome_traffic" })[k]).value, { name: "겨울 세일", objective: "OUTCOME_TRAFFIC" });
});

test("캠페인: 꺼진 상태로 만들고 목록에 보이고, 콘솔에서 만든 것만 지움", async () => {
  env.META_ACCESS_TOKEN = "EAAB" + "x".repeat(60);
  const real = globalThis.fetch; const writes = [];
  const camps = [{ id: "120200001", name: "Old one", status: "ACTIVE", effective_status: "ACTIVE", objective: "OUTCOME_SALES", created_time: "2026-12-01T00:00:00+0000" }];
  globalThis.fetch = async (u, init = {}) => {
    const s = String(u);
    if (!s.startsWith("https://graph.facebook.com/")) return real(u, init);
    const path = s.replace(/^https:\/\/graph\.facebook\.com\/v[\d.]+\//, "").split("?")[0];
    if ((init.method || "GET") === "GET") {
      if (path === "act_1234567/campaigns") return Response.json({ data: camps });
      const c = camps.find((x) => x.id === path);
      return Response.json(c ? { id: c.id, status: c.status } : { error: { code: 100, message: "no" } }, { status: c ? 200 : 400 });
    }
    const body = Object.fromEntries(new URLSearchParams(init.body));
    writes.push({ path, body });
    if (path === "act_1234567/campaigns") {
      camps.unshift({ id: "120200099", name: body.name, status: body.status, effective_status: body.status, objective: body.objective, created_time: "2026-12-28T09:00:00+0000" });
      return Response.json({ id: "120200099" });
    }
    const c = camps.find((x) => x.id === path);
    if (c && body.status) c.status = c.effective_status = body.status;
    return Response.json({ success: true });
  };
  try {
    const page = await (await f("/super/meta/1234567/campaigns", { headers: { cookie: jar } })).text();
    assert.match(page, /Create a paused campaign/);
    assert.match(page, /Old one/);
    assert.doesNotMatch(page, /\/campaigns\/120200001\/delete/, "콘솔에서 만들지 않은 것은 지우기 없음");
    const r = await post("/super/meta/1234567/campaigns", { name: "Winter sale", objective: "OUTCOME_TRAFFIC" });
    assert.match(loc(r), /new=120200099/);
    assert.match(loc(r), /Created paused campaign "Winter sale"/);
    assert.deepEqual(writes[0], { path: "act_1234567/campaigns", body: { name: "Winter sale", objective: "OUTCOME_TRAFFIC", status: "PAUSED", special_ad_categories: "[]", is_adset_budget_sharing_enabled: "false" } });
    const after = await (await f("/super/meta/1234567/campaigns?new=120200099", { headers: { cookie: jar } })).text();
    assert.match(after, /Winter sale<\/b> <span class="badge badge-ok">New/);
    assert.match(after, /\/campaigns\/120200099\/delete/);
    assert.match(loc(await post("/super/meta/1234567/campaigns/120200001/delete", {})), /err=1/);
    assert.equal(writes.length, 1, "남의 캠페인은 메타에 지우기 요청을 보내지 않음");
    const d = await post("/super/meta/1234567/campaigns/120200099/delete", {});
    assert.match(loc(d), /Deleted paused campaign/);
    assert.deepEqual(writes[1], { path: "120200099", body: { status: "DELETED" } });
    assert.match(loc(await post("/super/meta/1234567/campaigns/120200099/delete", {})), /err=1/, "두 번 지우지 않음");
  } finally { globalThis.fetch = real; delete env.META_ACCESS_TOKEN; }
});

test("진짜 토큰이 권한 없음으로 막히면 연습용(샌드박스) 토큰으로 한 번만 다시 묻는다", async () => {
  const seen = [];
  const fetchImpl = async (url, init) => {
    const tok = String(init.headers.authorization).slice(7);
    seen.push(tok);
    if (tok === "real-token-0000000000000000000000000000000000") {
      return new Response(JSON.stringify({ error: { code: 200, message: "no permission" } }), { status: 400 });
    }
    return new Response(JSON.stringify({ data: [{ id: "1", name: "Sandbox test", status: "PAUSED" }] }), { status: 200 });
  };
  const env2 = { META_ACCESS_TOKEN: "real-token-0000000000000000000000000000000000", META_SANDBOX_TOKEN: "sandbox-token-000000000000000000000000000000" };
  const j = await M.graph(env2, "GET", "act_9/campaigns", {}, { fetchImpl });
  assert.equal(j.data[0].name, "Sandbox test");
  assert.deepEqual(seen, [env2.META_ACCESS_TOKEN, env2.META_SANDBOX_TOKEN]);
  // 연습용 토큰이 없으면 원래 오류 그대로
  await assert.rejects(M.graph({ META_ACCESS_TOKEN: env2.META_ACCESS_TOKEN }, "GET", "act_9/campaigns", {}, { fetchImpl }), (e) => e.code === 200);
  // 토큰 만료(190)는 다시 묻지 않는다
  const seen190 = [];
  const f190 = async (url, init) => { seen190.push(1); return new Response(JSON.stringify({ error: { code: 190, message: "expired" } }), { status: 400 }); };
  await assert.rejects(M.graph(env2, "GET", "me", {}, { fetchImpl: f190 }), (e) => e.code === 190);
  assert.equal(seen190.length, 1);
});

test("권한 없는 계정에 쓰기(100/33)도 연습용 토큰으로 한 번 다시 묻고, 다른 100 오류는 다시 묻지 않는다", async () => {
  const env2 = { META_ACCESS_TOKEN: "real-token-0000000000000000000000000000000000", META_SANDBOX_TOKEN: "sandbox-token-000000000000000000000000000000" };
  const mk = (sub) => async (url, init) => {
    const tok = String(init.headers.authorization).slice(7);
    if (tok === env2.META_ACCESS_TOKEN) return new Response(JSON.stringify({ error: { code: 100, error_subcode: sub, message: "x" } }), { status: 400 });
    return new Response(JSON.stringify({ id: "777" }), { status: 200 });
  };
  const j = await M.graph(env2, "POST", "act_9/campaigns", { name: "a" }, { fetchImpl: mk(33) });
  assert.equal(j.id, "777");
  await assert.rejects(M.graph(env2, "POST", "act_9/campaigns", { name: "a" }, { fetchImpl: mk(1487) }), (e) => e.code === 100);
});

test("상담 신청자: 페이지 → 신청서 → 최근 신청을 페이지 토큰으로 읽어 화면에만 보이고, 토큰은 화면에 없다", async () => {
  env.META_ACCESS_TOKEN = "EAAB" + "u".repeat(60);
  const PAGE_TOKEN = "EAAP" + "p".repeat(60);
  const real = globalThis.fetch; const seen = [];
  globalThis.fetch = async (u, init = {}) => {
    const s = String(u);
    if (!s.startsWith("https://graph.facebook.com/")) return real(u, init);
    const path = s.replace(/^https:\/\/graph\.facebook\.com\/v[\d.]+\//, "").split("?")[0];
    const tok = String(init.headers.authorization).slice(7);
    seen.push({ path, tok });
    if (path === "me/accounts") return Response.json({ data: [{ id: "555000111", name: "Test Page", access_token: PAGE_TOKEN }] });
    if (tok !== PAGE_TOKEN) return Response.json({ error: { code: 190, message: "need page token" } }, { status: 400 });
    if (path === "555000111/leadgen_forms") return Response.json({ data: [{ id: "777000222", name: "Consult form", status: "ACTIVE", leads_count: 1 }] });
    if (path === "777000222/leads") return Response.json({ data: [{ id: "999000333", created_time: "2026-12-29T16:23:00+0000",
      field_data: [{ name: "full_name", values: ["Test Person"] }, { name: "email", values: ["test@example.com"] }] }] });
    return Response.json({ error: { code: 100, message: "no" } }, { status: 400 });
  };
  try {
    const page = await (await f("/super/meta/leads", { headers: { cookie: jar } })).text();
    assert.match(page, /Meta Ads · Leads/);
    assert.match(page, /Consult form/);
    assert.match(page, /full_name<\/span>: Test Person/);
    assert.match(page, /Lead ID 999000333/);
    assert.doesNotMatch(page, new RegExp(PAGE_TOKEN), "페이지 토큰은 화면에 나오지 않음");
    assert.deepEqual(seen.map((x) => x.path), ["me/accounts", "555000111/leadgen_forms", "777000222/leads"]);
    assert.equal(seen[0].tok, env.META_ACCESS_TOKEN);
    assert.equal(seen[2].tok, PAGE_TOKEN, "신청자는 페이지 토큰으로 읽음");
    const none = await M.leadsView({}, {});
    assert.ok(none.error);
  } finally { globalThis.fetch = real; delete env.META_ACCESS_TOKEN; }
});

test("꺼진 광고: 이 계정의 광고세트 · 광고할 수 있는 페이지에만, 페이지 광고 소재 → 꺼진 광고로 만든다", async () => {
  env.META_ACCESS_TOKEN = "EAAB" + "a".repeat(60);
  const real = globalThis.fetch; const writes = [];
  const ads = [];
  globalThis.fetch = async (u, init = {}) => {
    const s = String(u);
    if (!s.startsWith("https://graph.facebook.com/")) return real(u, init);
    const path = s.replace(/^https:\/\/graph\.facebook\.com\/v[\d.]+\//, "").split("?")[0];
    if ((init.method || "GET") === "GET") {
      if (path === "act_1234567/campaigns") return Response.json({ data: [] });
      if (path === "act_1234567/adsets") return Response.json({ data: [{ id: "230001", name: "Set A", effective_status: "PAUSED", campaign_id: "1" }] });
      if (path === "act_1234567/ads") return Response.json({ data: ads });
      if (path === "act_1234567/promote_pages") return Response.json({ data: [{ id: "555000111", name: "Test Page" }] });
      return Response.json({ error: { code: 100, message: "no" } }, { status: 400 });
    }
    const body = Object.fromEntries(new URLSearchParams(init.body));
    writes.push({ path, body });
    if (path === "act_1234567/adcreatives") return Response.json({ id: "880001" });
    if (path === "act_1234567/ads") { ads.unshift({ id: "990001", name: body.name, effective_status: body.status, adset_id: body.adset_id }); return Response.json({ id: "990001" }); }
    return Response.json({ error: { code: 100, message: "no" } }, { status: 400 });
  };
  const good = { adset: "230001", page: "555000111", name: "Winter ad", headline: "Winter sale", message: "Up to 30% off",
    link: "https://ur-team.com", image: "https://ur-team.com/assets/img/og/home.jpg", cta: "LEARN_MORE" };
  try {
    const page = await (await f("/super/meta/1234567/campaigns", { headers: { cookie: jar } })).text();
    assert.match(page, /Create a paused ad for a Page/);
    assert.match(page, /Set A/);
    assert.ok(M.adDraft((k) => ({ ...good, link: "http://x.kr" })[k]).error, "https 링크만");
    assert.match(loc(await post("/super/meta/1234567/campaigns/ads", { ...good, adset: "999999" })), /err=1/);
    assert.match(loc(await post("/super/meta/1234567/campaigns/ads", { ...good, page: "777777" })), /err=1/);
    assert.equal(writes.length, 0, "남의 광고세트 · 페이지면 메타에 쓰지 않음");
    const r = await post("/super/meta/1234567/campaigns/ads", good);
    assert.match(loc(r), /ad=990001/);
    assert.equal(writes[0].path, "act_1234567/adcreatives");
    const spec = JSON.parse(writes[0].body.object_story_spec);
    assert.equal(spec.page_id, "555000111");
    assert.equal(JSON.parse(writes[0].body.degrees_of_freedom_spec).creative_features_spec.product_extensions.enroll_status, "OPT_OUT", "메타가 카탈로그 상품을 스스로 붙이지 않게");
    assert.match(writes[0].body.url_tags, /ad_id=\{\{ad\.id\}\}/, "어느 광고로 왔는지 자동으로 붙음");
    assert.equal(spec.link_data.call_to_action.type, "LEARN_MORE");
    assert.deepEqual(writes[1], { path: "act_1234567/ads", body: { name: "Winter ad", adset_id: "230001", creative: JSON.stringify({ creative_id: "880001" }), status: "PAUSED" } });
    const after = await (await f("/super/meta/1234567/campaigns?ad=990001", { headers: { cookie: jar } })).text();
    assert.match(after, /Winter ad<\/b> <span class="badge badge-ok">New/);
  } finally { globalThis.fetch = real; delete env.META_ACCESS_TOKEN; }
});

test("상담 신청서 만들기: 우리 토큰이 관리하는 페이지에만, 페이지 토큰으로 세 칸짜리 신청서를 만든다", async () => {
  env.META_ACCESS_TOKEN = "EAAB" + "f".repeat(60);
  const PAGE_TOKEN = "EAAP" + "q".repeat(60);
  const real = globalThis.fetch; const writes = [];
  globalThis.fetch = async (u, init = {}) => {
    const s = String(u);
    if (!s.startsWith("https://graph.facebook.com/")) return real(u, init);
    const path = s.replace(/^https:\/\/graph\.facebook\.com\/v[\d.]+\//, "").split("?")[0];
    const tok = String(init.headers.authorization).slice(7);
    if (path === "me/accounts") return Response.json({ data: [{ id: "555000111", name: "Test Page", access_token: PAGE_TOKEN }] });
    if ((init.method || "GET") === "POST" && path === "555000111/leadgen_forms") {
      writes.push({ tok, body: Object.fromEntries(new URLSearchParams(init.body)) });
      return Response.json({ id: "777000999" });
    }
    if (path === "555000111/leadgen_forms") return Response.json({ data: [{ id: "777000999", name: "Winter consult", status: "ACTIVE", leads_count: 0 }] });
    if (path === "777000999/leads") return Response.json({ data: [] });
    return Response.json({ error: { code: 100, message: "no" } }, { status: 400 });
  };
  try {
    assert.ok(M.leadFormDraft((k) => ({ page: "1", name: "a", privacy: "http://x.kr" })[k]).error);
    assert.match(loc(await post("/super/meta/leads/forms", { page: "999", name: "Winter consult", privacy: "https://ur-team.com/privacy" })), /err=1/);
    assert.equal(writes.length, 0);
    const r = await post("/super/meta/leads/forms", { page: "555000111", name: "Winter consult", privacy: "https://ur-team.com/privacy" });
    assert.match(loc(r), /new=777000999/);
    assert.equal(writes[0].tok, PAGE_TOKEN);
    assert.deepEqual(JSON.parse(writes[0].body.questions).map((q) => q.type), ["FULL_NAME", "EMAIL", "PHONE"]);
    assert.equal(writes[0].body.follow_up_action_url, "https://ur-team.com", "끝 화면 버튼은 고객사 사이트로");
    const page = await (await f("/super/meta/leads?page=555000111&form=0&new=777000999", { headers: { cookie: jar } })).text();
    assert.match(page, /Winter consult<\/b> <span class="badge badge-ok">New/);
    assert.match(page, /Create a lead form for this Page/);
  } finally { globalThis.fetch = real; delete env.META_ACCESS_TOKEN; }
});

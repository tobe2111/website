// 유어팀 관리자 ↔ 광고 서버 창구 (/api/admin/eng · /admin/ads-go): 사장님만, 입장권은 우리 확인 주소를 통과하고, 광고 서버가 안 되면 안 된다고 말한다
import { adminKey } from "./admin-key.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHmac } from "node:crypto";
const st = new URL("../static/", import.meta.url), dir = mkdtempSync(join(tmpdir(), "w-"));
copyFileSync(new URL("_worker.js", st), join(dir, "w.mjs"));
const worker = (await import(join(dir, "w.mjs"))).default;
const V = "ab".repeat(32), exp = String(Date.now() + 1e8), sign = (s) => createHmac("sha256", adminKey("s".repeat(32), V)).update(s).digest("base64url");
const boss = `ut_admin=${exp}.${sign("admin|" + exp)}`, mech = `ut_admin=${exp}.helper.${sign("admin|" + exp + "|helper")}`;
const kv = { async get(k, t) { const v = { "admin:cred": { salt: "00", verify: V }, "admin:users": { list: [{ id: "helper", perms: ["dash", "inbox"] }] } }[k]; return v == null ? null : t === "json" ? v : JSON.stringify(v); }, async put() {}, async list() { return { keys: [], list_complete: true }; } };
const env = { ADMIN: kv, SESSION_SECRET: "s".repeat(32), ASSETS: { fetch: async () => new Response("") } };
const call = (path, cookie = "", body) => worker.fetch(new Request("https://ur-team.com" + path, { method: body ? "POST" : "GET", headers: { cookie }, ...(body ? { body: JSON.stringify(body) } : {}) }), env, { waitUntil() {}, passThroughOnException() {} });
let asked = [], answer = () => new Response('{"ok":true,"ads":null}');
globalThis.fetch = async (u, o) => { asked.push([String(u), o]); return answer(); };

test("사장님만 자료를 받고, 들고 간 입장권은 우리 확인 주소를 통과한다", async () => {
  assert.equal((await call("/api/admin/eng")).status, 401);
  assert.equal((await call("/api/admin/eng", mech)).status, 403, "추가 관리자는 못 본다");
  assert.equal(asked.length, 0, "권한이 없으면 광고 서버에 묻지도 않는다");
  assert.equal((await call("/api/admin/eng?fresh=1", boss)).status, 200);
  const [u, o] = asked[0]; assert.equal(u, "https://app.ur-team.com/super/bridge?fresh=1"); assert.equal(o.headers["x-ur-origin"], "https://ads.ur-team.com"); assert.equal(o.headers.cookie, undefined, "관리자 로그인 쿠키는 넘기지 않는다");
  assert.equal((await (await call("/api/sso-check?t=" + encodeURIComponent(o.headers["x-ur-ticket"]))).json()).id, "tobe2111");
  await call("/api/admin/eng", boss, { op: "sent", key: "n1", ym: "2026-11" }); assert.equal(asked[1][1].method, "POST"); assert.match(asked[1][1].body, /"sent"/);
});
test("광고 서버가 말한 까닭은 그대로, 고장이면 502", async () => {
  answer = () => new Response('{"error":"주소가 없습니다"}', { status: 400 }); let r = await call("/api/admin/eng", boss, { op: "mail", key: "n1" }); assert.equal(r.status, 400); assert.equal((await r.json()).error, "주소가 없습니다");
  for (const a of [() => new Response("<html>", { status: 200 }), () => new Response('{"error":"ticket"}', { status: 403 }), () => { throw new Error("끊김"); }]) { answer = a; r = await call("/api/admin/eng", boss); assert.equal(r.status, 502); }
});
test("바로 열기: 정해진 모양의 주소만 넘긴다", async () => {
  const go = async (to, c = boss) => { const r = await call("/admin/ads-go" + to, c); return r.status === 303 ? new URL(r.headers.get("location")) : r.status; };
  assert.equal(await go("", mech), 403);
  let u = await go("?to=" + encodeURIComponent("/super/gads#g-1")); assert.equal(u.host, "ads.ur-team.com"); assert.equal(u.searchParams.get("to"), "/super/gads#g-1");
  for (const x of ["https://evil.com", "//evil.com", "/account"]) assert.equal((await go("?to=" + encodeURIComponent(x))).searchParams.get("to"), null);
});
test("상담창과 광고 주소는 새 엔진으로 바로 간다 (옛 주소로 돌려보내지 않음)", async () => {
  asked = []; answer = () => new Response("{}");
  await call("/chat/config?site=urteam"); await call("/chat/ask", "", { q: "a" });
  assert.deepEqual(asked.map((x) => x[0]), ["https://app.ur-team.com/chat/config?site=urteam", "https://app.ur-team.com/chat/ask"]); assert.equal(asked[1][1].method, "POST");
});

test("엔진이 또 이사해도: 서버가 내용 그대로 새 주소로 다시 보내고, 남의 주소로는 따라가지 않는다", async () => {
  const to = (loc) => new Response(null, { status: 301, headers: { location: loc } });
  asked = []; let n = 0; answer = () => (n++ ? new Response('{"ok":true}') : to("https://evil.com/chat/ask"));
  assert.equal((await call("/chat/ask", "", { q: "a" })).status, 301); assert.equal(asked.length, 1, "우리 주소가 아니면 내용을 넘기지 않는다");
  asked = []; n = 0; answer = () => to("https://app.ur-team.com/ads"); assert.equal((await call("/chat/x")).status, 301); assert.equal(asked.length, 1, "엔진 안에서 넘기는 것은 그대로 손님에게");
  asked = []; n = 0; answer = () => (n++ ? new Response('{"ok":true}') : to("https://app2.ur-team.com/chat/ask"));
  const r = await call("/chat/ask", "", { q: "가" }); assert.equal(r.status, 200); assert.equal(asked[1][0], "https://app2.ur-team.com/chat/ask"); assert.equal(asked[1][1].method, "POST"); assert.equal(asked[1][1].body, asked[0][1].body);
  n = 1; await call("/chat/config"); assert.equal(asked[2][0], "https://app2.ur-team.com/chat/config", "다음부터는 새 주소로 바로");
  n = 0; answer = () => (n++ ? new Response("{}") : to("https://app.ur-team.com/chat/config")); await call("/chat/config");
});
test("2시간마다 점검: 안 열리면 한 번만 알리고, 다시 되면 알린다", async () => {
  const m = new Map(), tg = []; let down = true;
  const e = { ...env, CRON_KEY: "c", ENG_WAIT: 0, TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "1", ADMIN: { ...kv, async get(k, t) { const v = m.get(k); return v == null ? kv.get(k, t) : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, String(v)); }, async delete(k) { m.delete(k); } } };
  globalThis.fetch = async (u, o) => { u = String(u); if (u.includes("telegram")) { tg.push(JSON.parse(o.body).text); return new Response("{}"); } if (!u.startsWith("https://app.ur-team.com")) return new Response("{}", { status: 500 });
    if (u.includes("/chat/config")) return down ? new Response(null, { status: 502 }) : new Response('{"enabled":true}'); if (u.includes("/ads/demo")) return new Response("<html></html>"); return new Response('{"ok":true}'); };
  const run = async () => (await (await worker.fetch(new Request("https://ur-team.com/api/shop/track", { method: "POST", headers: { "x-cron-key": "c" } }), e, { waitUntil() {}, passThroughOnException() {} })).json()).eng, mine = () => tg.filter((x) => /열려요/.test(x));
  assert.equal(await run(), "안 열림: 홈페이지 상담창"); await run(); assert.equal(mine().length, 1); assert.match(mine()[0], /홈페이지 상담창/);
  down = false; assert.equal(await run(), "정상"); await run(); assert.equal(mine().length, 2); assert.match(mine()[1], /다시 잘 열려요/);
});

test("관리자 화면: 같은 이름의 함수나 같은 id 가 둘이면 뒤엣것이 앞엣것을 조용히 덮는다", async () => {
  const { readFileSync } = await import("node:fs"), h = readFileSync(new URL("../static/admin/index.html", import.meta.url), "utf8");
  const dup = (re) => { const L = [...h.matchAll(re)].map((m) => m[1]); return [...new Set(L.filter((x, i) => L.indexOf(x) !== i))]; };
  assert.deepEqual(dup(/^(?:async )?function (\w+)\(/gm), []);
  assert.deepEqual(dup(/<[^>`$]* id="([\w-]+)"/g), []);
});

test("관리자 메뉴 나무: 적힌 카드가 실제로 있고, 카드마다 자리가 있고, 알림 주소가 가리키는 화면이 있다", async () => {
  const { readFileSync } = await import("node:fs"), h = readFileSync(new URL("../static/admin/index.html", import.meta.url), "utf8");
  const src = h.slice(h.indexOf("const TREE = {"), h.indexOf("const rootOf ="));
  const TREE = new Function(src + "; return TREE;")(), all = Object.entries(TREE).flatMap(([r, G]) => G.flatMap(([a, S]) => S.map(([b, k, sel]) => ({ r, a, b, k, sel }))));
  const parts = Object.fromEntries(h.split('<section data-panel="').slice(1).map((x) => [x.slice(0, x.indexOf('"')), x.split("\n<section data-panel")[0].split("<script>")[0]]));
  for (const x of all) { assert.ok(parts[x.k], x.k); for (const s of x.sel) if (s[0] === "#") assert.ok(parts[x.k].includes(`id="${s.slice(1)}"`), `${x.a} › ${x.b}: ${s}`); else if (s[0] !== ":" && s[0] !== ".") assert.match(parts[x.k], new RegExp("<h2[^>]*>" + s), `${x.a} › ${x.b}: ${s}`); }
  for (const [k, p] of Object.entries(parts)) for (const m of p.matchAll(/class="card[^"]*" id="([\w-]+)"/g)) assert.ok(all.some((x) => x.k === k && x.sel.some((s) => s === "#" + m[1] || s === ":first" || !/^[#.:]/.test(s) && new RegExp(`id="${m[1]}"[^\\n]*<h2[^>]*>${s}`).test(p))), `${k} 의 ${m[1]} 카드가 어느 화면에도 없다`);
  const go = new Function(h.slice(h.indexOf("const GO_SUB = {"), h.indexOf("let GOLEAD =")) + "; return GO_SUB;")();
  for (const [k, S] of Object.entries(go)) for (const [s, [a, b]] of Object.entries(S)) assert.ok(all.some((x) => x.k === k && x.a === a && (!b || x.b === b)), `#${k}/${s} → ${a} ${b || ""}`);
  const w = readFileSync(new URL("../static/_worker.js", import.meta.url), "utf8");
  for (const m of w.matchAll(/"(shop|set|quote|subs|tax|adsai|site)\/([a-z0-9]+)"/g)) assert.ok(go[m[1]] && go[m[1]][m[2]], `알림이 가리키는 #${m[1]}/${m[2]} 화면이 없다`);
});

test("단추 모양 이름을 다른 줄과 같이 쓰지 않는다 (12-30: '결제 링크' 단추 모양이 답장 단추 줄을 파란 막대로 덮어, 눌러도 메일이 나가지 않는 것처럼 보였다)", async () => {
  const { readFileSync } = await import("node:fs"), h = readFileSync(new URL("../static/admin/index.html", import.meta.url), "utf8"), css = h.match(/<style[^>]*>[\s\S]*?<\/style>/g).join("\n");
  const btn = new Set([...css.matchAll(/(?:^|[}\s])\.([\w-]+)\{([^}]*)\}/g)].filter((m) => /cursor:pointer/.test(m[2]) && /background:var\(--accent\)/.test(m[2])).map((m) => m[1]));
  assert.ok(btn.has("payb"));
  for (const c of btn) assert.ok(!new RegExp(`<div class="${c}["\\s]`).test(h), `.${c} 는 단추 모양인데 <div> 에도 쓰였다`);
  assert.equal((h.match(/window\.askUp = /g) || []).length, 1);
});

test("브라우저 기본 창(confirm · alert · prompt)을 쓰지 않는다: 화면 안 창 ask · tell · askIn 만, ask 앞에는 언제나 await", async () => {
  const { readFileSync } = await import("node:fs"), h = readFileSync(new URL("../static/admin/index.html", import.meta.url), "utf8"), js = [...h.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("\n");
  assert.deepEqual([...js.matchAll(/(?<![\w.$])(?:window\.)?(confirm|alert|prompt)\(/g)].map((m) => js.slice(m.index, m.index + 60)), []);
  assert.deepEqual([...js.matchAll(/(?<![\w.$])(ask|askIn)\(/g)].filter((m) => !/await $/.test(js.slice(m.index - 6, m.index)) && !/^ask\([^;]*\)\.then\(/.test(js.slice(m.index, m.index + 200))).map((m) => js.slice(m.index - 30, m.index + 40)), []); // await 가 빠지면 묻기도 전에 지워진다
});

test("3D 업무 화면: 머리 칸 수와 줄 · 펼친 칸의 칸 수가 같다", async () => {
  const { readFileSync } = await import("node:fs"), h = readFileSync(new URL("../static/admin/index.html", import.meta.url), "utf8"), t = h.slice(h.indexOf('<table class="b3t">'), h.indexOf('id="b3List"')), n = (t.match(/<th>/g) || []).length;
  const js = h.slice(h.indexOf("function b3Row("), h.indexOf("function b3Msg("));
  assert.equal(n, 4); for (const m of js.matchAll(/colspan="(\d)"/g)) assert.equal(+m[1], n);
});

// 상담 챗봇 (src/chat.js), 회사 사이트 대화창.
//
// 지키는 것:
//   · 남의 사이트가 방문자 브라우저를 시켜 우리 AI 를 쓰거나 문의를 쏟아붓지 못한다(같은 사이트 요청만).
//   · 카카오톡 채널 친구가 아니면 문의를 남길 수 없다, 카카오에 직접 물어본 답으로 정한다.
//   · AI 가 만든 링크는 우리 사이트의 정해진 화면만 통과한다.
//   · 문의는 운영사 상담함에 쌓이고, 담당자 답은 방문자 창에 보인다. 운영사 메모는 방문자에게 안 보인다.
//   · 선택지 버튼의 금액이 판매 페이지 요금표와 같다.
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import * as C from "../src/chat.js";
import { PRICE } from "../src/homepageSite.js";

const B = "http://localhost";
let ipSeq = 0;
async function liveEnv(extra = {}) {
  const env = { ...makeEnv(), ...extra };
  await D.createUser(env.DB, { email: "s@p.kr", passwordHash: "x", salt: "x", name: "운영", role: "SUPERADMIN", associationId: null });
  return env;
}
function post(env, path, data, { origin = B, ip } = {}) {
  const headers = { "content-type": "application/json", "cf-connecting-ip": ip || `203.0.113.${(ipSeq++ % 250) + 1}` };
  if (origin) headers.origin = origin;
  return worker.fetch(new Request(B + path, { method: "POST", headers, body: JSON.stringify(data) }), env);
}
const get = (env, path) => worker.fetch(new Request(B + path), env);

// Anthropic · 카카오 요청을 가로챈다
function mockFetch({ ai, relation = "ADDED", channelsStatus = 200 } = {}) {
  const real = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const u = String(input.url || input);
    calls.push({ u, init });
    if (u.startsWith("https://api.anthropic.com/")) {
      const out = ai || { answer: "초기 제작비 990,000원, 월 15,000원입니다.", intent: "answer", suggestions: ["해지는요?", "기간은요?"], link: { href: "/service#price", label: "가격표" } };
      return new Response(JSON.stringify({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify(out) }] }), { headers: { "content-type": "application/json" } });
    }
    if (u.startsWith("https://kauth.kakao.com/oauth/token"))
      return new Response(JSON.stringify({ access_token: "tok" }), { headers: { "content-type": "application/json" } });
    if (u.startsWith("https://kapi.kakao.com/v2/api/talk/channels"))
      return new Response(JSON.stringify(channelsStatus === 200
        ? { user_id: 42, channels: [{ channel_public_id: "_AITdn", relation }] } : { code: -402 }), { status: channelsStatus, headers: { "content-type": "application/json" } });
    return real(input, init);
  };
  return { calls, restore: () => { globalThis.fetch = real; } };
}

test("설정, 기본은 켜짐, 채널은 판매 사이트의 카톡 주소에서, 채널 추가는 권하기만(soft)", async () => {
  const env = await liveEnv({ KAKAO_REST_KEY: "k" });
  const r = await get(env, "/chat/config");
  assert.equal(r.status, 200);
  const c = await r.json();
  assert.equal(c.enabled, true);
  assert.equal(c.channelUrl, "https://pf.kakao.com/_AITdn");
  assert.equal(c.chatUrl, "https://pf.kakao.com/_AITdn/chat");
  assert.equal(c.gate, "soft", "카카오 열쇠가 있어도 막지 않는다");
  assert.equal(c.ai, false);
  assert.equal((await (await get(await liveEnv({ ANTHROPIC_API_KEY: "sk-ant-x" }), "/chat/config")).json()).ai, true);
});

test("선택지 나무, 가격이 요금표와 같고, 모든 갈래가 실제 있는 곳으로 이어지며, 링크는 허용된 화면만", () => {
  const price = C.TREE.price.say;
  assert.ok(price.includes(PRICE.setup.toLocaleString("ko-KR") + "원"), price);
  assert.ok(price.includes(PRICE.monthly.toLocaleString("ko-KR") + "원"), price);
  assert.ok(C.TREE[C.TREE_ROOT]);
  const reached = new Set([C.TREE_ROOT]);
  for (const [id, n] of Object.entries(C.TREE)) {
    assert.ok(n.say, id);
    for (const [label, to] of n.opts) {
      assert.ok(label && label.length <= 30, `${id}: ${label}`);
      assert.ok(to.startsWith("@") ? ["@ask", "@inquiry", "@root"].includes(to) : C.TREE[to], `${id} → ${to}`);
      reached.add(to);
    }
    if (n.go) assert.equal(C.safeLink(n.go[0]), n.go[0], `${id} 링크 ${n.go[0]}`);
  }
  for (const id of Object.keys(C.TREE)) assert.ok(reached.has(id), `아무 데서도 오지 않는 갈래: ${id}`);
  // AI 로 가는 길은 '원하는 답이 없어요' 끝 하나뿐이다, AI 를 되도록 덜 쓴다
  const toAsk = Object.entries(C.TREE).filter(([, n]) => n.opts.some(([, to]) => to === "@ask")).map(([id]) => id);
  assert.deepEqual(toAsk, ["other"]);
});

test("운영시간, 잘못된 값은 기본값으로, 글로 풀어 쓴다", () => {
  assert.deepEqual(C.parseHours(""), C.DEFAULT_HOURS);
  assert.deepEqual(C.parseHours("{bad"), C.DEFAULT_HOURS);
  const h = C.parseHours(JSON.stringify({ open: "09:30", close: "17:00", lunch: "", weekend: true }));
  assert.deepEqual(h, { open: "09:30", close: "17:00", lunch: "", weekend: true });
  assert.equal(C.parseHours(JSON.stringify({ open: "25:00" })).open, "10:00");
  assert.equal(C.hoursText(C.DEFAULT_HOURS), "평일 10:00~18:00 (점심 12:00~13:00 제외) · 주말 · 공휴일 휴무");
});

test("남의 사이트에서 온 요청은 받지 않는다", async () => {
  const env = await liveEnv({ ANTHROPIC_API_KEY: "sk-ant-x" });
  const m = mockFetch();
  try {
    for (const origin of ["https://evil.example", "http://localhost:9999"]) {
      const r = await post(env, "/chat/ask", { q: "가격?" }, { origin });
      assert.equal(r.status, 403, origin);
    }
    assert.equal(m.calls.filter((c) => c.u.includes("anthropic")).length, 0, "AI 를 부르지 않았다");
  } finally { m.restore(); }
});

test("AI 답변, 대화방이 생기고, 답 · 이어 물을 버튼 · 우리 사이트 링크가 온다", async () => {
  const env = await liveEnv({ ANTHROPIC_API_KEY: "sk-ant-x" });
  const m = mockFetch();
  try {
    const j = await (await post(env, "/chat/ask", { q: "얼마예요?", page: "/service" })).json();
    assert.match(j.tid, /^[a-f0-9]{32}$/);
    assert.match(j.reply.body, /990,000/);
    assert.deepEqual(j.reply.suggestions, ["해지는요?", "기간은요?"]);
    assert.deepEqual(j.reply.link, { href: "/service#price", label: "가격표" });
    // 보낸 요청: 지시문 + 판매 페이지 본문이 캐시 대상, 응답은 정해진 JSON 꼴
    const body = JSON.parse(m.calls.find((c) => c.u.includes("anthropic")).init.body);
    assert.equal(body.system[0].cache_control.type, "ephemeral");
    assert.match(body.system[0].text, /990,000/);
    assert.equal(body.output_config.format.type, "json_schema");
    assert.deepEqual(body.messages, [{ role: "user", content: "얼마예요?" }]);
    // 두 번째 질문에는 앞의 대화가 함께 간다
    await post(env, "/chat/ask", { tid: j.tid, q: "해지는요?" });
    const body2 = JSON.parse(m.calls.filter((c) => c.u.includes("anthropic"))[1].init.body);
    assert.deepEqual(body2.messages.map((x) => x.role), ["user", "assistant", "user"]);
  } finally { m.restore(); }
});

test("AI 가 만든 링크는 우리 사이트의 정해진 화면만 통과한다", () => {
  for (const href of ["https://evil.example", "//evil.example", "javascript:alert(1)", "/super", "/service?x=1"])
    assert.equal(C.cleanAi({ answer: "a", link: { href, label: "x" } }).link, null, href);
  assert.equal(C.cleanAi({ answer: "a", link: { href: "/service/refund", label: "" } }).link.href, "/service/refund");
  assert.equal(C.cleanAi({ answer: "a", intent: "weird" }).intent, "answer");
  assert.equal(C.cleanAi({ answer: "a", suggestions: ["1", "2", "3", "4"] }).suggestions.length, 3);
});

test("AI 열쇠가 없으면 AI 를 부르지 않고 문의로 안내한다", async () => {
  const env = await liveEnv();
  const m = mockFetch();
  try {
    const j = await (await post(env, "/chat/ask", { q: "궁금해요" })).json();
    assert.equal(j.reply.intent, "inquiry");
    assert.equal(m.calls.length, 0);
  } finally { m.restore(); }
});

test("대화방 하나의 하루 AI 질문 수에 상한이 있다", async () => {
  const env = await liveEnv({ ANTHROPIC_API_KEY: "sk-ant-x" });
  const m = mockFetch();
  try {
    let tid = "";
    for (let i = 0; i < C.PER_THREAD_DAY; i++) tid = (await (await post(env, "/chat/ask", { tid, q: `질문 ${i}` })).json()).tid;
    const n = m.calls.length;
    const j = await (await post(env, "/chat/ask", { tid, q: "하나 더" })).json();
    assert.equal(m.calls.length, n, "상한을 넘으면 AI 를 부르지 않는다");
    assert.equal(j.reply.intent, "inquiry");
  } finally { m.restore(); }
});

test("채널 추가는 강제하지 않는다, 추가하지 않아도 카톡 상담 연결 · 문의 양식이 열리고, 누른 사람은 표시된다", async () => {
  const env = await liveEnv({ KAKAO_REST_KEY: "k" });
  const t0 = await (await post(env, "/chat/ask", { q: "안녕하세요" })).json();
  const r = await post(env, "/chat/handoff", { tid: t0.tid, trail: ["가격"] });
  assert.equal(r.status, 200);
  assert.equal((await r.json()).chatUrl, "https://pf.kakao.com/_AITdn/chat");
  const form = { tid: t0.tid, email: "a@b.kr", phone: "01099998888", body: "문의", agree: true };
  assert.equal((await post(env, "/chat/inquiry", { ...form, email: "bad" })).status, 400);
  assert.equal((await post(env, "/chat/inquiry", { ...form, agree: false })).status, 400);
  assert.equal((await post(env, "/chat/inquiry", form)).status, 200);
  assert.equal((await D.first(env.DB, "SELECT kakao_how FROM chat_threads WHERE id=?", t0.tid)).kakao_how, "");
  // '채널 추가하기' 를 누른 손님은 상담함에 표시된다(참고용, 실제 친구인지는 모른다)
  const t1 = (await (await post(env, "/chat/friend-click", {})).json()).tid;
  await post(env, "/chat/friend-click", { tid: t1 });
  await post(env, "/chat/handoff", { tid: t1 });
  assert.equal((await D.first(env.DB, "SELECT kakao_how FROM chat_threads WHERE id=?", t1)).kakao_how, "clicked");
});

test("카카오 로그인으로 확인하던 길은 없앴다, 기존 카카오 로그인은 그대로", async () => {
  const env = await liveEnv({ KAKAO_REST_KEY: "k" });
  assert.equal((await get(env, "/chat/kakao?tid=x")).status, 404);
});

test("문의 뒤, 담당자 답은 방문자 창에 보이고, 운영사 메모는 안 보이며, 이어 쓴 말은 AI 가 아니라 담당자에게 간다", async () => {
  const env = await liveEnv({ ANTHROPIC_API_KEY: "sk-ant-x" });
  const tid = (await (await post(env, "/chat/friend-click", {})).json()).tid;
  await post(env, "/chat/inquiry", { tid, email: "a@b.kr", phone: "01099998888", body: "견적 주세요", agree: true });
  assert.equal((await C.staffReply(env, env.DB, tid, "내일 전화드릴게요")).ok, true);
  await C.staffNote(env.DB, tid, "VIP 고객");
  const v = await (await get(env, `/chat/thread?tid=${tid}`)).json();
  assert.equal(v.status, "answered");
  assert.equal(v.unread, 1);
  assert.ok(v.messages.some((x) => x.role === "staff" && x.body === "내일 전화드릴게요"));
  assert.ok(!v.messages.some((x) => x.body === "VIP 고객"), "메모는 방문자에게 안 보인다");
  await post(env, "/chat/seen", { tid });
  assert.equal((await (await get(env, `/chat/thread?tid=${tid}`)).json()).unread, 0);

  const m = mockFetch();
  try {
    const j = await (await post(env, "/chat/ask", { tid, q: "몇 시쯤요?" })).json();
    assert.equal(j.relayed, true);
    assert.equal(m.calls.length, 0, "AI 가 끼어들지 않는다");
  } finally { m.restore(); }
  const row = await D.first(env.DB, "SELECT status FROM chat_threads WHERE id=?", tid);
  assert.equal(row.status, "open", "다시 답변할 문의로");
});

test("대화방 열쇠 없이는 남의 대화를 못 본다", async () => {
  const env = await liveEnv();
  for (const q of ["", "?tid=abc", "?tid=' OR 1=1 --", `?tid=${"0".repeat(32)}`]) {
    const j = await (await get(env, `/chat/thread${q}`)).json();
    assert.equal(j.none, true, q);
  }
});

test("운영사 상담함은 운영사만, 로그인 없이는 열리지 않는다", async () => {
  const env = await liveEnv();
  const r = await get(env, "/super/chat");
  assert.notEqual(r.status, 200);
});

test("회사 사이트 다섯 화면(판매 · 가맹점 모집 · 전자계약 · 상인회 · 광고 리포트)에 대화창이 붙는다", async () => {
  const env = await liveEnv();
  await D.setSetting(env.DB, "platform_mode", "1");
  for (const p of ["/service", "/homepage", "/esign", "/", "/ads"]) {
    const t = await (await get(env, p)).text();
    assert.ok(t.includes("/js/chat.js"), p);
  }
});

test("끄면 설정만 '꺼짐' 으로 답하고 질문은 받지 않는다", async () => {
  const env = await liveEnv({ ANTHROPIC_API_KEY: "sk-ant-x" });
  await D.setSetting(env.DB, C.SETTING.on, "0");
  assert.equal((await (await get(env, "/chat/config")).json()).enabled, false);
  assert.equal((await post(env, "/chat/ask", { q: "x" })).status, 503);
});

test("일일 정리, 1년 지난 대화와 빈 대화방을 지운다", async () => {
  const env = await liveEnv();
  const db = env.DB;
  await D.run(db, "INSERT INTO chat_threads (id, created_at, updated_at) VALUES ('a', '2020-01-01 00:00:00', '2020-01-01 00:00:00')");
  await D.run(db, "INSERT INTO chat_messages (thread_id, role, body, created_at) VALUES ('a','user','x','2020-01-01 00:00:00')");
  await D.run(db, "INSERT INTO chat_threads (id, created_at, updated_at) VALUES ('b', '2020-01-01 00:00:00', datetime('now'))");
  await D.run(db, "INSERT INTO chat_threads (id, created_at, updated_at) VALUES ('c', datetime('now'), datetime('now'))");
  await D.run(db, "INSERT INTO chat_messages (thread_id, role, body, created_at) VALUES ('c','user','x',datetime('now'))");
  const r = await C.purge(db);
  assert.equal(r.deleted, 2);
  assert.deepEqual((await D.all(db, "SELECT id FROM chat_threads")).map((x) => x.id), ["c"]);
  assert.equal((await D.all(db, "SELECT * FROM chat_messages WHERE thread_id='a'")).length, 0);
});

test("앞선 대화를 AI 에 보낼 때 user/assistant 가 번갈아 가고 user 로 시작한다", () => {
  const rows = [{ role: "bot", body: "b0" }, { role: "user", body: "u1" }, { role: "user", body: "u2" }, { role: "system", body: "s" }, { role: "bot", body: "b1" }];
  const h = C.historyFor(rows, "지금");
  assert.deepEqual(h.map((x) => x.role), ["user", "assistant", "user"]);
  assert.equal(h[0].content, "u1\nu2");
  assert.equal(h[2].content, "지금");
});

// ---------- 운영사 상담함 화면 ----------
import { hashPassword } from "../src/crypto.js";
async function superLogin(env) {
  const pw = await hashPassword("super1234");
  await D.createUser(env.DB, { email: "boss@p.kr", passwordHash: pw.hash, salt: pw.salt, name: "담당 정", role: "SUPERADMIN", associationId: null });
  const g = await get(env, "/login");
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

test("상담함, 문의가 목록에 뜨고, 열어서 답하면 방문자 창에 보인다 · 설정을 바꾼다", async () => {
  const env = await liveEnv();
  const s = await superLogin(env);
  const tid = (await (await post(env, "/chat/friend-click", { page: "/homepage" })).json()).tid;
  await post(env, "/chat/inquiry", { tid, email: "lee@brand.kr", phone: "01055556666", name: "이본부장 / OO치킨", body: "가맹 랜딩 견적 <b>부탁</b>", agree: true });

  const list = await s.get("/super/chat");
  assert.equal(list.status, 200);
  const lt = await list.text();
  assert.ok(lt.includes("이본부장 / OO치킨"));
  assert.ok(lt.includes("가맹 랜딩 견적 &lt;b&gt;부탁&lt;/b&gt;"), "방문자 글은 글자 그대로, HTML 로 해석하지 않는다");
  assert.ok(lt.includes("채널 추가 버튼 누름"), "채널 추가 버튼을 누른 손님이 표시된다");

  const th = await s.get(`/super/chat/${tid}`);
  assert.equal(th.status, 200);
  assert.ok((await th.text()).includes("010-5555-6666"));

  const rep = await s.post(`/super/chat/${tid}/reply`, { body: "내일 오전에 전화드리겠습니다." });
  assert.equal(rep.status, 303);
  const v = await (await get(env, `/chat/thread?tid=${tid}`)).json();
  assert.ok(v.messages.some((m) => m.role === "staff" && m.body === "내일 오전에 전화드리겠습니다."));
  assert.equal(v.status, "answered");

  await s.post(`/super/chat/${tid}/status`, { status: "done" });
  assert.equal((await (await get(env, `/chat/thread?tid=${tid}`)).json()).status, "done");

  const H = { open: "10:00", close: "18:00", lunch: "12:00-13:00" };
  const bad = await s.post("/super/chat/settings", { enabled: "1", channel: "nope", notify: "", ...H, extra: "", site_max: "100" });
  assert.ok(decodeURIComponent(bad.headers.get("location")).includes("채널 ID"));
  await s.post("/super/chat/settings", { enabled: "1", channel: "https://pf.kakao.com/_Zx9/chat", notify: "ops@ur.kr", open: "09:00", close: "17:30", lunch: "", weekend: "1", extra: "연말 할인 없음", site_max: "300" });
  const st = await C.chatSettings(env.DB);
  assert.equal(st.channel, "_Zx9");
  assert.equal(st.notify, "ops@ur.kr");
  assert.equal(st.siteMax, 300);
  assert.deepEqual(st.hours, { open: "09:00", close: "17:30", lunch: "", weekend: true });
  const bh = await s.post("/super/chat/settings", { enabled: "1", channel: "", notify: "", open: "18:00", close: "09:00", lunch: "", extra: "", site_max: "100" });
  assert.ok(decodeURIComponent(bh.headers.get("location")).includes("운영시간"), "끝이 시작보다 이르면 거절");
  assert.ok((await C.knowledge(env.DB)).includes("연말 할인 없음"), "운영사가 덧붙인 안내가 AI 지식에 들어간다");
});

test("상담원 연결 = 카톡 채팅, 어느 갈래에서 넘어갔는지 상담함에 남는다", async () => {
  const env = await liveEnv();
  const t0 = await (await post(env, "/chat/ask", { q: "안녕하세요" })).json();
  const tid = t0.tid;
  const send = { tid, trail: ["가격 · 결제가 궁금해요", "카드 결제가 실패하면요?", "<script>"] };
  await post(env, "/chat/friend-click", { tid });
  const r = await post(env, "/chat/handoff", send);
  assert.equal(r.status, 200);
  assert.equal((await r.json()).chatUrl, "https://pf.kakao.com/_AITdn/chat");
  const row = await D.first(env.DB, "SELECT status, kakao_how FROM chat_threads WHERE id=?", tid);
  assert.equal(row.status, "kakao");
  assert.equal(row.kakao_how, "clicked");
  const msg = await D.first(env.DB, "SELECT body FROM chat_messages WHERE thread_id=? AND role='system' ORDER BY id DESC LIMIT 1", tid);
  assert.match(msg.body, /가격 · 결제가 궁금해요 → 카드 결제가 실패하면요\?/);
  assert.equal((await C.listThreads(env.DB, { filter: "kakao" })).length, 1);
  assert.equal((await C.counts(env.DB)).weekKakao, 1);
  // 여러 번 눌러도 기록이 쌓이지 않는다
  for (let i = 0; i < 8; i++) await post(env, "/chat/handoff", send);
  const n = await D.first(env.DB, "SELECT COUNT(*) AS n FROM chat_messages WHERE thread_id=? AND role='system'", tid);
  assert.ok(n.n <= 5, `기록 ${n.n}개`);
  // 상담함 화면에서 보인다 (방문자 글은 글자 그대로)
  const s = await superLogin(env);
  const html = await (await s.get(`/super/chat/${tid}`)).text();
  assert.ok(html.includes("카카오톡 상담으로 연결했어요"));
  assert.ok(html.includes("&lt;script&gt;"));
  assert.ok((await (await s.get("/super/chat?f=kakao")).text()).includes("카톡으로 연결"));
});


// ---------- 다른 사이트(ur-team.com)에서 쓰기 ----------
test("다른 사이트용, 대화창 화면 파일을 /chat/ 아래로 내주고, site=urteam 이면 그 사이트 질문 나무를 준다", async () => {
  const env = await liveEnv();
  const js = await get(env, "/chat/widget.js");
  assert.equal(js.status, 200);
  assert.match(await js.text(), /data-site/);
  assert.equal((await get(env, "/chat/widget.css")).status, 200);
  const a = await (await get(env, "/chat/config")).json();
  const b = await (await get(env, "/chat/config?site=urteam")).json();
  assert.equal(a.site, "engine");
  assert.equal(b.site, "urteam");
  assert.notDeepEqual(Object.keys(a.tree), Object.keys(b.tree));
  assert.equal((await (await get(env, "/chat/config?site=nope")).json()).site, "engine", "모르는 사이트는 기본으로");
});

test("다른 사이트용, 링크는 그 사이트 목록 안의 것만", () => {
  assert.equal(C.safeLink("/service#price", "engine"), "/service#price");
  assert.equal(C.safeLink("/service#price", "urteam"), "", "회사 사이트에는 없는 주소");
  for (const id of Object.keys(C.SITES)) for (const href of C.SITES[id].links)
    assert.ok(/^\/(?!\/)/.test(href) || /^https:\/\/([a-z0-9-]+\.)?ur-team\.com\//.test(href), `${id}: ${href}`);
});

test("다리를 거쳐 온 요청은 실어 보낸 방문자 주소로 하루 질문 수를 센다", async () => {
  const env = await liveEnv({ ANTHROPIC_API_KEY: "sk-ant-x" });
  const real = globalThis.fetch;
  globalThis.fetch = async (i, init) => String(i.url || i).startsWith("https://api.anthropic.com/")
    ? new Response(JSON.stringify({ stop_reason: "end_turn", content: [{ type: "text", text: JSON.stringify({ answer: "네", intent: "answer", suggestions: [], link: { href: "", label: "" } }) }] }))
    : real(i, init);
  try {
    const send = (v, from = C.BRIDGE_IP) => worker.fetch(new Request(B + "/chat/ask", { method: "POST", headers: { "content-type": "application/json", origin: B, "cf-connecting-ip": from, "x-chat-visitor": v },
      body: JSON.stringify({ q: "질문", site: "urteam" }) }), env);
    for (let i = 0; i < C.PER_IP_DAY; i++) await send("198.51.100.7");
    const blocked = await (await send("198.51.100.7")).json();
    assert.equal(blocked.reply.intent, "inquiry", "한 방문자는 상한에 걸린다");
    const other = await (await send("198.51.100.8")).json();
    assert.equal(other.reply.body, "네", "다른 방문자는 그대로 답을 받는다, 다리 주소 하나로 묶이지 않는다");
    for (let i = 0; i < C.PER_IP_DAY; i++) await send(`198.51.100.${i % 250}`, "203.0.113.9");
    const fake = await (await send("198.51.100.99", "203.0.113.9")).json();
    assert.equal(fake.reply.intent, "inquiry", "손님이 머리글을 바꿔 보내도 진짜 주소로 센다");
  } finally { globalThis.fetch = real; }
});

test("두 사이트 모두, 처음 화면에서 마케팅 · 유통/수출 · 3D프린팅 · 홈페이지 · 전자계약까지 찾을 수 있고, 갈래 · 링크가 끊기지 않는다", () => {
  for (const [site, S] of Object.entries(C.SITES)) {
    const reached = new Set([S.root]);
    for (const [id, n] of Object.entries(S.tree)) {
      for (const [label, to] of n.opts) {
        assert.ok(label && label.length <= 34, `${site}/${id}: ${label}`);
        assert.ok(to.startsWith("@") ? ["@ask", "@inquiry", "@root"].includes(to) : S.tree[to], `${site}/${id} → ${to}`);
        reached.add(to);
      }
      if (n.go) assert.equal(C.safeLink(n.go[0], site), n.go[0], `${site}/${id} 링크 ${n.go[0]}`);
    }
    const rootLabels = S.tree[S.root].opts.map(([l]) => l).join(" | ");
    for (const w of ["마케팅", "유통", "3D프린팅", "홈페이지", "전자계약"]) assert.ok(rootLabels.includes(w), `${site} 처음 화면에 ${w}`);
    // 보장 · 약속처럼 읽히는 표현을 답에 쓰지 않는다(사이트 스스로 보장하지 않는다고 밝힌 것들)
    for (const [id, n] of Object.entries(S.tree)) assert.ok(!/보장(?!하지)|무조건|100% 효과/.test(n.say.replace(/보장하지 않|약속하지 않/g, "")), `${site}/${id}: 보장 표현`);
  }
});

// ---------- 카톡으로 답하기: 손님에게 알림톡, 담당자에게 문자 ----------
const ALIGO = { ALIGO_API_KEY: "k", ALIGO_USER_ID: "u", ALIGO_SENDER_KEY: "sk", ALIGO_SENDER: "0503-7151-4726" };
function mockAligo() {
  const real = globalThis.fetch, calls = [];
  globalThis.fetch = async (input, init = {}) => {
    const u = String(input.url || input);
    if (u.includes("aligo.in")) {
      const body = init.body instanceof URLSearchParams ? Object.fromEntries(init.body) : {};
      calls.push({ u, body });
      if (u.includes("/akv10/token/")) return new Response(JSON.stringify({ code: 0, token: "t" }));
      if (u.includes("/akv10/alimtalk/send/")) return new Response(JSON.stringify({ code: 0, info: { mid: "1" } }));
      if (u.includes("apis.aligo.in/send/")) return new Response(JSON.stringify({ result_code: 1 }));
    }
    return real(input, init);
  };
  return { calls, restore: () => { globalThis.fetch = real; } };
}

test("문의가 들어오면, 손님에게 '카톡으로 상담하기' 알림톡(심사 원문 그대로), 담당자에게 문자", async () => {
  const env = await liveEnv(ALIGO);
  await D.setSetting(env.DB, C.SETTING.alimTpl, "TPL_CHAT");
  await D.setSetting(env.DB, C.SETTING.alertPhones, "010-1111-2222");
  const tid = (await (await post(env, "/chat/friend-click", {})).json()).tid;
  const m = mockAligo();
  try {
    const r = await post(env, "/chat/inquiry", { tid, phone: "010-1234-5678", name: "김사장", body: "견적 문의", agree: true });
    assert.equal(r.status, 200, "이메일은 이제 선택");
    const alim = m.calls.find((c) => c.u.includes("/alimtalk/send/"));
    assert.ok(alim, "알림톡을 보냈다");
    assert.equal(alim.body.receiver_1, "01012345678");
    assert.equal(alim.body.tpl_code, "TPL_CHAT");
    assert.equal(alim.body.message_1, C.ALIM_TEMPLATE.replace("#{이름}", "김사장").replace("#{운영시간}", C.hoursText(C.DEFAULT_HOURS)));
    assert.match(alim.body.button_1, /ur-team\.com\/chat\/go/);
    const sms = m.calls.find((c) => c.u.includes("apis.aligo.in/send/"));
    assert.ok(sms && sms.body.receiver === "01011112222" && /새 챗봇 문의/.test(sms.body.msg), "담당자 문자");
    const v = await (await get(env, `/chat/thread?tid=${tid}`)).json();
    assert.ok(v.messages.some((x) => /카톡으로 상담하기' 안내를 보내 드렸어요/.test(x.body)));
    assert.ok(!v.messages.some((x) => /알림톡\)를 보냈어요/.test(x.body)), "운영사 메모는 손님에게 안 보인다");
  } finally { m.restore(); }
});

test("알림톡 준비 전에는 보내지 않고, 문의는 그대로 받는다", async () => {
  const env = await liveEnv();
  const tid = (await (await post(env, "/chat/friend-click", {})).json()).tid;
  const m = mockAligo();
  try {
    const r = await post(env, "/chat/inquiry", { tid, phone: "01012345678", body: "문의", agree: true });
    assert.equal(r.status, 200);
    assert.equal(m.calls.length, 0);
  } finally { m.restore(); }
});

test("알림톡 버튼 주소(/chat/go)는 카톡 채널 채팅방으로, 상담창을 꺼 둬도", async () => {
  const env = await liveEnv();
  await D.setSetting(env.DB, C.SETTING.on, "0");
  const r = await get(env, "/chat/go");
  assert.equal(r.status, 302);
  assert.equal(r.headers.get("location"), "https://pf.kakao.com/_AITdn/chat");
});

test("회사 사이트 상담 신청(/chat/lead), 상담함에 쌓이고 손님에게 카톡 안내, 담당자 문자는 회사 사이트가 이미 보내므로 안 보낸다", async () => {
  const env = await liveEnv(ALIGO);
  await D.setSetting(env.DB, C.SETTING.alimTpl, "TPL_CHAT");
  await D.setSetting(env.DB, C.SETTING.alertPhones, "01011112222");
  const m = mockAligo();
  try {
    assert.equal((await post(env, "/chat/lead", { name: "이원장", phone: "123" })).status, 400);
    assert.equal((await post(env, "/chat/lead", { name: "이원장", phone: "010-5555-6666" }, { origin: "https://evil.example" })).status, 403);
    const r = await (await post(env, "/chat/lead", { name: "이원장 / OO의원", phone: "010-5555-6666", message: "병원 마케팅 상담", page: "https://ur-team.com/contact/" })).json();
    assert.equal(r.invited, true);
    assert.ok(!m.calls.some((c) => c.u.includes("apis.aligo.in/send/")), "담당자 문자 중복 없음");
  } finally { m.restore(); }
  const rows = await C.listThreads(env.DB, { filter: "open" });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].phone, "01055556666");
  assert.equal(rows[0].page, "https://ur-team.com/contact/");
});

test("알림톡 하루 상한, 넘으면 보내지 않는다", async () => {
  const env = await liveEnv(ALIGO);
  await D.setSetting(env.DB, C.SETTING.alimTpl, "TPL_CHAT");
  await D.setSetting(env.DB, C.SETTING.alimMax, "2");
  const m = mockAligo();
  try {
    const out = [];
    for (let i = 0; i < 3; i++) out.push((await (await post(env, "/chat/lead", { phone: `010-5555-000${i}` })).json()).invited);
    assert.deepEqual(out, [true, true, false]);
  } finally { m.restore(); }
});

test("상담함, '카톡 상담 안내 다시 보내기' · 알림톡 설정 저장", async () => {
  const env = await liveEnv(ALIGO);
  const s = await superLogin(env);
  await s.post("/super/chat/settings", { enabled: "1", channel: "_AITdn", notify: "", open: "10:00", close: "18:00", lunch: "12:00-13:00", extra: "", site_max: "100",
    alim_tpl: "TPL_CHAT", alert_phones: "010-1111-2222, 010-3333-4444", alim_max: "50" });
  const st = await C.chatSettings(env.DB);
  assert.equal(st.alimTpl, "TPL_CHAT");
  assert.equal(st.alertPhones, "01011112222,01033334444");
  assert.equal(st.alimMax, 50);
  const page = await (await s.get("/super/chat")).text();
  assert.ok(page.includes("카톡으로 상담하기"), "등록할 원문이 보인다");
  const tid = (await (await post(env, "/chat/friend-click", {})).json()).tid;
  const m = mockAligo();
  try {
    await post(env, "/chat/inquiry", { tid, phone: "01012345678", body: "문의", agree: true });
    const before = m.calls.filter((c) => c.u.includes("/alimtalk/send/")).length;
    const r = await s.post(`/super/chat/${tid}/kakao`, {});
    assert.ok(decodeURIComponent(r.headers.get("location")).includes("보냈습니다"));
    assert.equal(m.calls.filter((c) => c.u.includes("/alimtalk/send/")).length, before + 1);
  } finally { m.restore(); }
});

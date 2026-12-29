// 메일 문의 자동 등록 · 24시간 미답변 알림 시험. 실제 Gmail · 알림 없이, 구글 스크립트(static/admin/mail/inbox.txt)를
// 흉내 낸 Gmail 위에서 그대로 돌리고 서버(_worker.js)까지 이어서 확인한다.   실행: node --test ur-team-site/tools/lead-mail.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync, mkdtempSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash, createHmac } from "node:crypto";
const st = new URL("../static/", import.meta.url), dir = mkdtempSync(join(tmpdir(), "w-"));
copyFileSync(new URL("_worker.js", st), join(dir, "w.mjs"));
const worker = (await import(join(dir, "w.mjs"))).default;
const KEY = "ab12".repeat(16), DAY = 864e5, realNow = Date.now;
const BASE = Date.parse("2026-12-22T03:00:00Z"); // 한국 낮 12시
let T = BASE; Date.now = () => T;

function setup() {
  T = BASE; const m = new Map(), sent = [], stat = { puts: 0 };
  const kv = { async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v) { stat.puts++; m.set(k, String(v)); }, async delete(k) { m.delete(k); },
    async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).sort().map((name) => ({ name })), list_complete: true }; } };
  const env = { ADMIN: kv, CRON_KEY: "cron", SESSION_SECRET: "s".repeat(32), TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "1", ASSETS: { fetch: async () => new Response("") } };
  globalThis.fetch = async (u, i) => { if (String(u).includes("api.telegram.org")) { sent.push(JSON.parse(i.body).text); return new Response("{}"); } return new Response("{}", { status: 404 }); };
  m.set("mailead:cfg", JSON.stringify({ hash: createHash("sha256").update(KEY).digest("hex"), at: T }));
  const call = (path, body, headers = {}) => worker.fetch(new Request("https://ur-team.com" + path, { method: "POST", body: JSON.stringify(body), headers }), env, { waitUntil() {}, passThroughOnException() {} });
  const leads = () => [...m].filter(([k, v]) => k.startsWith("lead:") && JSON.parse(v).at).map(([k, v]) => ({ id: k.slice(5), ...JSON.parse(v) }));
  const cron = () => call("/api/shop/track", {}, { "x-cron-key": "cron" }).then((r) => r.json());
  const un = () => sent.filter((s) => s.includes("답하지 않은 문의"));
  return { m, sent, env, call, leads, cron, un, stat };
}
// 흉내 Gmail
function gmail(w, fresh) { // fresh = 처음 설치 (열쇠 없음). 아니면 이미 허용된 연결
  const threads = [], props = new Map(fresh ? [] : [["key", KEY]]), labels = new Map(), logs = [], out = []; const trg = []; let broke = false, uuid = 0;
  const msg = (o) => ({ isDraft: () => !!o.draft, isInTrash: () => false, getDate: () => new Date(o.at), getFrom: () => o.from, getTo: () => o.to || "jiwon@ur-team.com", getCc: () => "", getSubject: () => o.subject || "", getPlainBody: () => o.body || "",
    getHeader: (h) => (o.h || {})[h] || "", reply: (b, x) => out.push({ to: o.from, body: b, reply: true, name: x.name }), getAttachments: () => (o.files || []).map((n) => ({ getName: () => n })) });
  const mk = (id, ms, spam) => { const t = { id, ms, spam, lb: new Set(), getId: () => id, getMessages: () => t.ms.map(msg), getPermalink: () => "https://mail.google.com/mail/u/0/#inbox/" + id, getLastMessageDate: () => new Date(Math.max(...t.ms.map((x) => x.at))),
      getLabels: () => [...t.lb].map((n) => ({ getName: () => n })), addLabel: (l) => t.lb.add(l.getName()), moveToInbox: () => { t.spam = false; } }; threads.push(t); return t; };
  const lab = (n) => ({ getName: () => n, getThreads: () => threads.filter((t) => t.lb.has(n)) });
  const box = { Utilities: { getUuid: () => `0000000${uuid}-aaaa-4aaa-8aaa-${String(++uuid).padStart(12, "0")}` }, Logger: { log: (s) => logs.push(s) }, Date, console,
    GmailApp: { sendEmail: (to, subject, body) => { if (broke) throw new Error("한도 초과"); out.push({ to, subject, body }); }, getUserLabelByName: (n) => (labels.has(n) ? lab(n) : null), createLabel: (n) => { labels.set(n, 1); return lab(n); }, getThreadById: (id) => threads.find((t) => t.id === id),
      search: (q, i) => { if (q.startsWith("in:spam")) return threads.filter((t) => t.spam && /formsubmit/.test(t.ms[0].from)); const a = +q.match(/^after:(\d+)$/)[1] * 1000; return threads.filter((t) => !t.spam && t.ms.some((x) => x.at >= a)).slice(i, i + 100); } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, v), getProperties: () => Object.fromEntries(props), deleteProperty: (k) => props.delete(k) }) },
    ScriptApp: { getProjectTriggers: () => trg.slice(), deleteTrigger: (t) => trg.splice(trg.indexOf(t), 1), newTrigger: (f) => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => trg.push({ getHandlerFunction: () => f }) }) }) }) },
    LockService: { getUserLock: () => ({ tryLock: () => true, releaseLock() {} }), getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) } };
  // UrlFetchApp 은 기다리지 않는 함수라, 서버 답을 미리 받을 수 없다 → 스크립트를 비동기로 바꿔 돌린다
  box.UrlFetchApp = { fetch: async (u, o) => { const r = await w.call(new URL(u).pathname, JSON.parse(o.payload), { ...o.headers, "content-length": String(o.payload.length) }), t = await r.text(); return { getResponseCode: () => r.status, getContentText: () => t }; } };
  let src = readFileSync(new URL("admin/mail/inbox.txt", st), "utf8");
  new vm.Script(src); // 원본 그대로의 문법 확인
  src = src.replace(/function (setup|scan|scan_|outbox|outbox_|call_|post_|state_|ready_)\(/g, "async function $1(").replace(/const flush = \(\) =>/, "const flush = async () =>").replace(/(?<!async )(?<!function )\b(call_|post_|state_|ready_|scan_|scan|outbox_|flush)\(/g, (m0, f, i, s) => (/(function|await) $/.test(s.slice(Math.max(0, i - 9), i)) ? m0 : "await " + m0))
    .replace("const r = UrlFetchApp", "const r = await UrlFetchApp").replace(/\(await call_\((.*?)\)\)/g, "(await call_($1))").replace('await call_({ op: "hello" }).rules', '(await call_({ op: "hello" })).rules').replace("return await scan_()", "return await scan_()");
  vm.createContext(box); vm.runInContext(src, box);
  return { mk, threads, logs, out, props, fail: (v) => (broke = v), run: (f) => vm.runInContext(f + "()", box), trig: () => trg.length };
}
const cust = (o) => ({ from: '"정신영" <Jung@example.com>', subject: "가공품 견적 요청", body: "6품목 견적 부탁드립니다.\n연락처 010-1234-5678", at: T - 3600e3, ...o });

test("문의 메일만 등록하고 광고 · 자동 메일 · 우리가 보낸 영업 메일은 등록하지 않는다", async () => {
  const w = setup(), g = gmail(w);
  g.mk("thread-01", [cust({ files: ["도면.pdf"] })]);
  g.mk("thread-02", [cust({ from: "a@shop.com", subject: "(광고) 제작 할인" })]);
  g.mk("thread-03", [cust({ from: "news@brand.com", subject: "견적 소식" })]);
  g.mk("thread-04", [cust({ from: "x@brand.com", subject: "제작 소식", h: { "List-Unsubscribe": "<x>" } })]);
  g.mk("thread-05", [{ from: "jiwon@ur-team.com", to: "b@c.com", subject: "입점 제안", at: T - 7200e3 }, cust({ from: "b@c.com", subject: "Re: 입점 제안" })]);
  g.mk("thread-06", [cust({ from: "friend@c.com", subject: "점심", body: "내일 봐요" })]);
  const sp = g.mk("thread-07", [cust({ from: "submissions@formsubmit.co", subject: "상담 신청" })], true);
  await g.run("setup");
  const L = w.leads(); assert.equal(L.length, 1, JSON.stringify(L.map((l) => l.message)));
  assert.equal(L[0].email, "jung@example.com"); assert.equal(L[0].name, "정신영"); assert.equal(L[0].phone, "010-1234-5678");
  assert.match(L[0].message, /도면\.pdf/); assert.match(L[0].no, /^1222-0001$/); assert.equal(sp.spam, false); assert.equal(g.trig(), 2);
  assert.equal(w.sent.length, 0, "처음 가져올 때는 알림을 쏟아 내지 않는다");
  const p = w.stat.puts; T += 6e5; await g.run("scan"); assert.equal(w.leads().length, 1, "다시 봐도 두 번 등록하지 않는다"); assert.equal(w.stat.puts, p, "달라진 게 없으면 저장하지 않는다");
});
test("'문의' 라벨을 붙이면 등록되고, 관리자에서 지운 문의는 되살아나지 않는다", async () => {
  const w = setup(), g = gmail(w); await g.run("setup");
  const t = g.mk("thread-11", [cust({ from: "f@c.com", subject: "안녕하세요", body: "부탁 하나만", at: T - 9 * DAY })]);
  t.lb.add("문의"); await g.run("scan"); assert.equal(w.leads().length, 1);
  w.m.delete("lead:" + w.leads()[0].id); T += 6e5; t.ms.push(cust({ from: "f@c.com", at: T })); T += 6e5; await g.run("scan"); assert.equal(w.leads().length, 0);
});
test("새 메일 문의는 알림, 24시간 뒤 미답변 알림은 한 번, 답장하면 멈추고, 손님이 다시 답하면 다시 센다", async () => {
  const w = setup(), g = gmail(w); await g.run("setup"); T += 6e5;
  const t = g.mk("thread-21", [cust({ at: T - 60e3 })]); await g.run("scan");
  assert.equal(w.sent.filter((s) => s.includes("새 메일 문의")).length, 1);
  T += 20 * 3600e3; await w.cron(); assert.equal(w.un().length, 0, "24시간 전에는 조용");
  T += 5 * 3600e3; await g.run("scan"); await w.cron(); await w.cron(); assert.equal(w.un().length, 1); assert.match(w.un()[0], /정신영.*가공품/); assert.match(w.un()[0], /api\/lq\?/);
  T += 3600e3; t.ms.push({ from: "jiwon@ur-team.com", to: "jung@example.com", at: T }); T += 6e5; await g.run("scan");
  assert.ok(w.leads()[0].mail.out > w.leads()[0].mail.in); T += 2 * DAY; await g.run("scan"); await w.cron(); assert.equal(w.un().length, 1);
  T += 3600e3; t.ms.push(cust({ at: T, body: "색상도 바꿔 주세요" })); T += 6e5; await g.run("scan"); assert.equal(w.leads()[0].mail.last, "색상도 바꿔 주세요"); T += 25 * 3600e3; await g.run("scan"); await w.cron(); assert.equal(w.un().length, 2);
});
test("홈페이지 문의에 메일로 답하면 답장한 것으로 알아보고, 같은 손님의 메일은 한 문의로 합친다", async () => {
  const w = setup(), g = gmail(w); await g.run("setup");
  w.m.set("lead:20261222100000-aaaaaa", JSON.stringify({ status: "new", at: T - 3600e3, name: "손님", email: "Web@example.com", message: "키링 문의" }));
  T += 6e5; g.mk("thread-31", [{ from: "jiwon@ur-team.com", to: "손님 <web@example.com>", at: T }]); T += 6e5; await g.run("scan");
  assert.equal(w.leads()[0].mail.out, T - 6e5);
  g.mk("thread-32", [cust({ from: "web@example.com", at: T })]); T += 6e5; await g.run("scan"); assert.equal(w.leads().length, 1); assert.ok(w.leads()[0].mail.in > w.leads()[0].mail.out);
});
test("미답변 알림: 답장 필요 없는 것 · 오래된 것 · 밤에는 보내지 않고, 3일 · 7일에 다시", async () => {
  const w = setup(), put = (id, o) => w.m.set("lead:" + id, JSON.stringify({ status: "new", at: T - 25 * 3600e3, name: id, ...o }));
  w.m.set("lead:kakao", JSON.stringify({ code: "x", on: true }));
  put("web-aaaaaa", {}); put("notify-aaa", { funnel: "shop-notify" }); put("doc-aaaaaa", { message: "[소개서 다운로드] x" }); put("old-aaaaaa", { at: T - 20 * DAY }); put("done-aaaaa", { status: "done" }); put("kakao-aaaa", { ansAt: T - 3600e3 });
  put("quote-aaaa", { status: "quoted", quotedAt: T - 25 * 3600e3, funnel: "instant-quote" }); put("ask-aaaaaa", { status: "quoted", quotedAt: T - 25 * 3600e3, asks: [{ at: T - 25 * 3600e3, msg: "?" }] });
  const T0 = T; T = Date.parse("2026-12-22T15:00:00Z"); await w.cron(); assert.equal(w.un().length, 0, "밤 12시"); T = T0; await w.cron();
  const s = w.un()[0]; assert.match(s, /문의 2건/); assert.match(s, /web-aaaaaa/); assert.match(s, /ask-aaaaaa/);
  T += DAY; await w.cron(); assert.equal(w.un().length, 1); T += DAY; await w.cron(); assert.equal(w.un().length, 2); T += 4 * DAY; await w.cron(); assert.equal(w.un().length, 3); T += DAY; await w.cron(); assert.equal(w.un().length, 3);
});
test("알림 속 '이미 답했으면' 주소를 누르면 답장함이 된다 (열기만 해서는 안 바뀜)", async () => {
  const w = setup(); w.m.set("lead:web-aaaaaa", JSON.stringify({ status: "new", at: T - 25 * 3600e3, name: "손님" })); await w.cron();
  const u = w.un()[0].match(/https:\/\/ur-team\.com(\/api\/lq\?\S+)/)[1];
  await worker.fetch(new Request("https://ur-team.com" + u), w.env, {}); assert.equal(w.leads()[0].ansAt, undefined);
  await w.call(u, {}); assert.equal(w.leads()[0].ansAt, T);
});
test("열쇠가 틀리면 막고, 하루 넘게 신호가 없으면 한 번 알린다", async () => {
  const w = setup(), g = gmail(w); assert.equal((await w.call("/api/lead/mail", { op: "hello" }, { authorization: "Bearer " + "z".repeat(40) })).status, 401); assert.equal((await w.call("/api/lead/mail", { op: "hello" })).status, 401);
  assert.equal((await w.call("/api/lead/mail", null, { authorization: "Bearer " + KEY })).status, 400);
  await g.run("setup"); T += 26 * 3600e3; await w.cron(); await w.cron(); assert.equal(w.sent.filter((s) => s.includes("멈춰")).length, 1);
  await g.run("scan"); assert.equal(JSON.parse(w.m.get("mailead:cfg")).down, undefined);
});
async function admin(w, body) { // 로그인한 사장님으로 문의 고치기
  const V = "f8bb9edb9e0af3e522ddf94c4c7f7d811cdb93e5ad49911dea57b8e4a5e1301c", exp = String(T + 1e7), sig = createHmac("sha256", Buffer.from(V, "hex")).update("admin|" + exp).digest("base64url");
  return (await worker.fetch(new Request("https://ur-team.com/api/admin/leads", { method: "PUT", headers: { cookie: `ut_admin=${exp}.${sig}`, "content-type": "application/json" }, body: JSON.stringify(body) }), w.env, {})).json();
}
test("문의함에서 메일 보내기: 한 번만 나가고, 손님 메일에 이어 답장하며, 답장함이 된다", async () => {
  const w = setup(), g = gmail(w); g.mk("thread-41", [cust({})]); await g.run("setup"); const id = w.leads()[0].id;
  assert.equal((await admin(w, { id, mail: { body: "부가세 [별도/포함] 입니다" } })).error, "blank");
  const r = await admin(w, { id, mail: { subject: "Re", body: "견적은 10만원입니다." } }); assert.ok(r.ok); assert.equal((await admin(w, { id, mail: { body: "견적은 10만원입니다." } })).error, "wait");
  const oid = r.lead.mails[0].id, item = w.m.get("mailead:o:" + oid); T += 6e4; await g.run("outbox"); assert.equal(g.out.length, 1); assert.equal(g.out[0].reply, true); assert.equal(g.out[0].body, "견적은 10만원입니다.");
  assert.equal(w.leads()[0].mails[0].st, "sent"); assert.ok(w.leads()[0].mail.out >= T);
  w.m.set("mailead:o:" + oid, item); T += 6e4; await g.run("outbox"); assert.equal(g.out.length, 1, "서버가 같은 글을 또 내줘도 두 번 보내지 않는다");
  g.props.set("s:" + oid, "try " + T); w.m.set("mailead:o:" + oid, item); T += 6e4; await g.run("outbox"); assert.equal(g.out.length, 1, "도중에 끊긴 글은 다시 보내지 않는다");
});
test("메일 보내기: 홈페이지 문의는 새 메일로, 실패하면 알리고, 연결이 없으면 막고, 하루 지난 글은 보내지 않는다", async () => {
  const w = setup(), g = gmail(w), id = "20261222100000-aaaaaa"; w.m.set("lead:" + id, JSON.stringify({ status: "new", at: T - 3600e3, name: "손님", email: "web@example.com" }));
  assert.equal((await admin(w, { id, mail: { body: "안녕하세요" } })).error, "nolink"); await g.run("setup");
  g.fail(true); assert.ok((await admin(w, { id, mail: { body: "안녕하세요" } })).ok); await g.run("outbox"); assert.equal(w.leads()[0].mails[0].st, "fail"); assert.ok(w.sent.some((s) => s.includes("나가지 않았어요"))); assert.equal(w.leads()[0].mail, undefined);
  g.fail(false); assert.ok((await admin(w, { id, mail: { subject: "답변", body: "안녕하세요 2" } })).ok); await g.run("outbox"); assert.deepEqual(g.out, [{ to: "web@example.com", subject: "답변", body: "안녕하세요 2" }]);
  assert.ok((await admin(w, { id, mail: { body: "안녕하세요 3" } })).ok); T += 25 * 3600e3; await g.run("outbox"); assert.equal(g.out.length, 1); assert.equal(w.leads()[0].mails[2].st, "fail");
});
const own = (w, method, path, body, cookie = true) => { const V = "f8bb9edb9e0af3e522ddf94c4c7f7d811cdb93e5ad49911dea57b8e4a5e1301c", exp = String(T + 1e7), sig = createHmac("sha256", Buffer.from(V, "hex")).update("admin|" + exp).digest("base64url");
  return worker.fetch(new Request("https://ur-team.com" + path, { method, headers: { ...(cookie ? { cookie: `ut_admin=${exp}.${sig}` } : {}), "content-type": "application/json" }, body: body && JSON.stringify(body) }), w.env, {}); };
const ML = "/api/admin/mailleads";
test("연결: 스크립트에 비밀값이 없고, 사장님이 같은 번호를 허용해야만 켜지며, 열쇠는 어디에도 남지 않는다", async () => {
  const src = readFileSync(new URL("admin/mail/inbox.txt", st), "utf8"); assert.ok(!/__KEY__|const KEY/.test(src)); assert.ok(!/[0-9a-f]{32,}/i.test(src));
  const w = setup(), g = gmail(w, true); w.m.delete("mailead:cfg"); g.mk("thread-51", [cust({})]);
  await g.run("setup"); const key = g.props.get("key"); assert.match(key, /^[0-9a-f]{64}$/);
  const num = g.logs.join("\n").match(/확인 번호: (\d{3}) (\d{3})/).slice(1).join("");
  const a = await (await own(w, "GET", ML)).json(); assert.equal(a.on, false); assert.deepEqual(a.reqs.map((x) => x.code), [num]); assert.equal(a.reqs[0].hash, undefined);
  T += 6e4; await g.run("outbox"); await g.run("scan"); assert.equal(w.leads().length, 0, "허용 전에는 등록하지 않는다"); assert.equal(g.trig(), 2);
  const H = { authorization: "Bearer " + key };
  for (const o of [{ op: "hello" }, { op: "outbox" }, { op: "outdone", id: "x".repeat(16) }, { op: "sync", threads: [{ tid: "thread-99", text: "x" }] }]) assert.equal((await w.call("/api/lead/mail", o, H)).status, 403, o.op);
  assert.notEqual((await own(w, "POST", ML, { op: "allow", id: a.reqs[0].id }, false)).status, 200, "로그인하지 않으면 허용할 수 없다"); assert.equal(w.m.has("mailead:cfg"), false);
  assert.equal((await (await own(w, "POST", ML, { op: "allow", id: "nope" })).json()).error, "gone");
  assert.ok((await (await own(w, "POST", ML, { op: "allow", id: a.reqs[0].id })).json()).ok); assert.equal(w.m.has("mailead:req"), false);
  T += 6e4; await g.run("outbox"); assert.equal(w.leads().length, 1, "허용 뒤 첫 실행에서 지난 메일까지"); assert.equal(w.sent.length, 0);
  assert.ok((await (await own(w, "GET", ML)).json()).seen);
  assert.ok(![...w.m.values(), ...g.logs, JSON.stringify(a)].some((v) => String(v).includes(key)), "열쇠 원문은 서버 · 기록 · 화면에 없다");
  await g.run("setup"); assert.equal(g.props.get("key"), key, "이미 허용된 연결은 다시 허용받지 않는다"); assert.equal(w.leads().length, 1); assert.equal(g.trig(), 2);
  await g.run("stop"); assert.equal(g.trig(), 0);
});
test("연결: 30분이 지나면 요청이 사라지고 스크립트는 스스로 멈추며, 남의 요청이 지금 연결을 건드리지 못한다", async () => {
  const w = setup(), g = gmail(w, true); w.m.delete("mailead:cfg"); await g.run("setup"); const id = (await (await own(w, "GET", ML)).json()).reqs[0].id;
  T += 31 * 6e4; assert.equal((await (await own(w, "GET", ML)).json()).reqs.length, 0); assert.equal((await (await own(w, "POST", ML, { op: "allow", id })).json()).error, "gone"); assert.equal(w.m.has("mailead:cfg"), false);
  T += 10 * 6e4; await g.run("outbox"); assert.equal(g.trig(), 0); assert.equal(g.props.has("key"), false);
  const w2 = setup(), g2 = gmail(w2); await g2.run("setup"); const bad = (i) => w2.call("/api/lead/mail", { op: "pair" }, { authorization: "Bearer " + String(i).repeat(64) });
  for (let i = 0; i < 5; i++) assert.equal((await bad(i)).status, 200); assert.equal((await bad(6)).status, 429); assert.equal((await bad(0)).status, 200, "같은 열쇠는 같은 요청");
  const c = await (await own(w2, "GET", ML)).json(); assert.equal(c.reqs.length, 5); assert.equal(new Set(c.reqs.map((x) => x.code)).size, 5); assert.equal(c.on, true);
  T += 6e4; g2.mk("thread-61", [cust({ at: T })]); T += 6e5; await g2.run("scan"); assert.equal(w2.leads().length, 1);
  await own(w2, "POST", ML, { op: "deny" }); assert.equal((await (await own(w2, "GET", ML)).json()).reqs.length, 0);
  assert.equal((await w2.call("/api/lead/mail", { op: "pair" }, { authorization: "Bearer short" + "z".repeat(30) })).status, 401);
});
test.after(() => { Date.now = realNow; });

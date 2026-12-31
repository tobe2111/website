// 메일 문의 자동 등록 · 24시간 미답변 알림 시험. 실제 Gmail · 알림 없이, 구글 스크립트(static/admin/mail/inbox.txt)를
// 흉내 낸 Gmail 위에서 그대로 돌리고 서버(_worker.js)까지 이어서 확인한다.   실행: node --test ur-team-site/tools/lead-mail.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync, mkdtempSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash, createHmac, pbkdf2Sync } from "node:crypto";
const st = new URL("../static/", import.meta.url), dir = mkdtempSync(join(tmpdir(), "w-"));
copyFileSync(new URL("_worker.js", st), join(dir, "w.mjs"));
const worker = (await import(join(dir, "w.mjs"))).default;
const KEY = "ab12".repeat(16), DAY = 864e5, realNow = Date.now;
const BASE = Date.parse("2026-12-22T03:00:00Z"); // 한국 낮 12시
let T = BASE; Date.now = () => T;

function setup() {
  T = BASE; const m = new Map(), meta = new Map(), sent = [], tg = [], sms = [], stat = { puts: 0 };
  const kv = { async get(k, t) { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, async put(k, v, o) { stat.puts++; m.set(k, v instanceof ArrayBuffer ? v : String(v)); if (o && o.metadata) meta.set(k, o.metadata); }, async getWithMetadata(k) { return { value: m.get(k) ?? null, metadata: meta.get(k) || null }; }, async delete(k) { m.delete(k); },
    async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).sort().map((name) => ({ name })), list_complete: true }; } };
  const env = { ADMIN: kv, CRON_KEY: "cron", SESSION_SECRET: "s".repeat(32), TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "1", ASSETS: { fetch: async () => new Response("") } };
  globalThis.fetch = async (u, i) => { if (String(u).includes("api.telegram.org")) { const b = JSON.parse(i.body); sent.push(b.text + (b.reply_markup ? b.reply_markup.inline_keyboard.flat().map((x) => `\n${x.text}\n${x.url}`).join("") : "")); tg.push(b); /* sent = 글 + 단추(글, 주소) */ return new Response("{}"); } if (String(u).includes("apis.aligo.in/send")) sms.push(new URLSearchParams(String(i.body)).get("msg")); if (String(u).startsWith("https://app.ur-team.com/")) return new Response(/demo/.test(u) ? "<html></html>" : '{"ok":true,"enabled":true}'); /* 엔진은 멀쩡 */ return new Response("{}", { status: 404 }); };
  m.set("mailead:cfg", JSON.stringify({ hash: createHash("sha256").update(KEY).digest("hex"), at: T }));
  const call = (path, body, headers = {}) => worker.fetch(new Request("https://ur-team.com" + path, { method: "POST", body: JSON.stringify(body), headers }), env, { waitUntil() {}, passThroughOnException() {} });
  const raw = (path, body, headers = {}) => worker.fetch(new Request("https://ur-team.com" + path, { method: "POST", body, headers }), env, { waitUntil() {}, passThroughOnException() {} });
  const leads = () => [...m].filter(([k, v]) => k.startsWith("lead:") && JSON.parse(v).at).map(([k, v]) => ({ id: k.slice(5), ...JSON.parse(v) }));
  const cron = () => call("/api/shop/track", {}, { "x-cron-key": "cron" }).then((r) => r.json());
  const un = () => sent.filter((s) => s.includes("■ 답할 문의"));
  return { m, sent, tg, sms, env, call, raw, leads, cron, un, stat };
}
// 흉내 Gmail
function gmail(w, fresh) { // fresh = 처음 설치 (열쇠 없음). 아니면 이미 허용된 연결
  const threads = [], props = new Map(fresh ? [] : [["key", KEY]]), labels = new Map(), logs = [], out = []; const trg = [], drafts = []; let broke = false, uuid = 0, hide = false; // hide = 보낸 메일이 아직 Gmail 에 안 보임
  const ME = "jiwon@ur-team.com", went = (t, to, subject) => { if (!hide) (t || mk("thread-new" + ++uuid, [])).ms.push({ from: ME, to, subject, at: T }); };
  const blob = (n, size, inl) => ({ name: n, inl, getName: () => n, getSize: () => size, getContentType: () => (/\.(png|jpe?g)$/i.test(n) ? "image/" + n.split(".").pop() : "application/octet-stream"), getBytes: () => new Uint8Array(size).fill(65) });
  let mid = 0; const msg = (o, t) => ({ getId: () => (o.id = o.id || "msg-" + ++mid), getReplyTo: () => o.rt || o.from, getThread: () => t, getBcc: () => "", getBody: () => o.html || "", isDraft: () => !!o.draft, isInTrash: () => false, getDate: () => new Date(o.at), getFrom: () => o.from, getTo: () => o.to || "jiwon@ur-team.com", getCc: () => o.cc || "", getSubject: () => o.subject || "", getPlainBody: () => o.body || "",
    getHeader: (h) => (o.h || {})[h] || "", reply: (b, x) => { if (broke) throw new Error("한도 초과"); out.push({ to: o.from, body: b, reply: true, name: x.name, ...(x.attachments ? { files: x.attachments.map((f) => f.name) } : {}) }); went(t, o.from); }, getAttachments: (q) => (o.files || []).map((f) => (typeof f === "string" ? blob(f, 1000) : f)).filter((f) => (f.inl ? q.includeInlineImages : q.includeAttachments !== false)) });
  const draft = (id, t, o) => { const m = { from: ME, draft: true, at: T, mid: "m" + id, ...o }; t.ms.push(m); const d = { id, m, t, gone: false }; drafts.push(d); return d; };
  const drv = (d) => ({ getId: () => d.id, getMessageId: () => d.m.mid, getMessage: () => msg(d.m, d.t), deleteDraft: () => { d.gone = true; d.t.ms.splice(d.t.ms.indexOf(d.m), 1); } });
  const mk = (id, ms, spam) => { const t = { id, ms, spam, lb: new Set(), getId: () => id, isInSpam: () => !!t.spam, isInTrash: () => !!t.trash, getMessages: () => t.ms.map((o) => msg(o, t)), removeLabel: (l) => t.lb.delete(l.getName()), getPermalink: () => "https://mail.google.com/mail/u/0/#inbox/" + id, getLastMessageDate: () => new Date(Math.max(...t.ms.map((x) => x.at))),
      getLabels: () => [...t.lb].map((n) => ({ getName: () => n })), addLabel: (l) => t.lb.add(l.getName()), moveToInbox: () => { t.spam = false; } }; threads.push(t); return t; };
  const lab = (n) => ({ getName: () => n, getThreads: () => threads.filter((t) => t.lb.has(n)) });
  const box = { ContentService: { MimeType: { JSON: 1 }, createTextOutput: (s) => ({ s, setMimeType() { return this; } }) }, Utilities: { getUuid: () => `0000000${uuid}-aaaa-4aaa-8aaa-${String(++uuid).padStart(12, "0")}` }, Logger: { log: (s) => logs.push(s) }, Date, console,
    GmailApp: { refreshThread() {}, getDrafts: () => drafts.filter((d) => !d.gone).map(drv), getDraft: (id) => { const d = drafts.find((x) => x.id === id && !x.gone); if (!d) throw new Error("없음"); return drv(d); },
      sendEmail: (to, subject, body, x) => { if (broke) throw new Error("한도 초과"); out.push({ to, subject, body, ...(x.attachments ? { files: x.attachments.map((f) => f.name) } : {}) }); went(null, to, subject); }, getUserLabelByName: (n) => (labels.has(n) ? lab(n) : null), createLabel: (n) => { labels.set(n, 1); return lab(n); }, getThreadById: (id) => threads.find((t) => t.id === id),
      search: (q, i) => { if (q.startsWith("in:spam")) return threads.filter((t) => t.spam && (!/formsubmit/.test(q) || /formsubmit/.test(t.ms[0].from))); if (q.startsWith("in:sent")) { const to = q.match(/ to:(\S+)/)[1]; return threads.filter((t) => t.ms.some((x) => x.from === ME && !x.draft && (x.to || "").toLowerCase().includes(to))); } const a = +q.match(/^after:(\d+)$/)[1] * 1000; return threads.filter((t) => !t.spam && t.ms.some((x) => x.at >= a)).slice(i, i + 100); } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props.get(k) ?? null, setProperty: (k, v) => props.set(k, v), getProperties: () => Object.fromEntries(props), deleteProperty: (k) => props.delete(k) }) },
    ScriptApp: { getProjectTriggers: () => trg.slice(), deleteTrigger: (t) => trg.splice(trg.indexOf(t), 1), newTrigger: (f) => ({ timeBased: () => ({ everyMinutes: () => ({ create: () => trg.push({ getHandlerFunction: () => f }) }) }) }) },
    LockService: { getUserLock: () => ({ tryLock: () => true, releaseLock() {} }), getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) } };
  // UrlFetchApp 은 기다리지 않는 함수라, 서버 답을 미리 받을 수 없다 → 스크립트를 비동기로 바꿔 돌린다
  box.UrlFetchApp = { fetch: async (u, o) => { const U = new URL(u), r = typeof o.payload === "string" ? await w.call(U.pathname, JSON.parse(o.payload), { ...o.headers, "content-length": String(o.payload.length) }) : await w.raw(U.pathname + U.search, o.payload, { ...o.headers, "content-length": String(o.payload.length) }), ab = await r.arrayBuffer(), t = new TextDecoder().decode(ab); return { getBlob: () => ({ getBytes: () => new Uint8Array(ab), setName(n) { this.name = n; return this; }, setContentTypeFromExtension() { return this; } }), getResponseCode: () => r.status, getContentText: () => t }; } };
  let src = readFileSync(new URL("admin/mail/inbox.txt", st), "utf8");
  new vm.Script(src); // 원본 그대로의 문법 확인
  src = src.replace(/function (setup|doPost|scan|scan_|outbox|outbox_|call_|post_|state_|ready_|prep_|file_|drafts_|fix_|texts_|files_|put_)\(/g, "async function $1(").replace(/const flush = \(\) =>/, "const flush = async () =>").replace(/(?<!async )(?<!function )\b(call_|post_|state_|ready_|scan_|scan|outbox_|flush|prep_|file_|drafts_|fix_|texts_|files_|put_)\(/g, (m0, f, i, s) => (/(function|await) $/.test(s.slice(Math.max(0, i - 9), i)) ? m0 : "await " + m0))
    .replace(/const r = UrlFetchApp/g, "const r = await UrlFetchApp").replace(/\(await call_\((.*?)\)\)/g, "(await call_($1))").replace("await call_({ op: \"drafts\", items: items }).want", '(await call_({ op: "drafts", items: items })).want');
  vm.createContext(box); vm.runInContext(src, box);
  return { mk, draft, blob, hide: (v) => (hide = v), threads, logs, out, props, fail: (v) => (broke = v), run: (f) => vm.runInContext(f + "()", box), post: async (b) => { box.__e = { postData: { contents: b } }; return (await vm.runInContext("doPost(__e)", box)).s; }, trig: () => trg.length };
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
test("새 메일 문의는 바로 알리고, 답할 문의는 아침 정리에 하루 한 번, 답장하면 빠지고, 손님이 다시 답하면 다시 센다", async () => {
  const w = setup(), g = gmail(w); await g.run("setup"); T += 6e5;
  const t = g.mk("thread-21", [cust({ at: T - 60e3 })]); await g.run("scan");
  assert.equal(w.sent.filter((s) => s.includes("새 메일 문의")).length, 1);
  assert.match(w.sent[0], /^💬 새 메일 문의 · 정신영\n[^\n]*가공품/);
  T += 25 * 3600e3; await g.run("scan"); await w.cron(); await w.cron(); assert.equal(w.un().length, 1); assert.match(w.un()[0], /답할 문의 1명 \(하루 넘은 분 1명\)\n정신영/); assert.match(w.un()[0], /api\/lq\?/);
  T += 3600e3; t.ms.push({ from: "jiwon@ur-team.com", to: "jung@example.com", at: T }); T += 6e5; await g.run("scan");
  assert.ok(w.leads()[0].mail.out > w.leads()[0].mail.in); T += 2 * DAY; await g.run("scan"); await w.cron(); assert.equal(w.un().length, 1);
  T += 3600e3; t.ms.push(cust({ at: T, body: "색상도 바꿔 주세요" })); T += 6e5; await g.run("scan"); assert.equal(w.leads()[0].mail.last, "색상도 바꿔 주세요"); T += 25 * 3600e3; await g.run("scan"); await w.cron(); assert.equal(w.un().length, 2);
});
test("등록된 문의에 손님이 다시 보낸 답장도 한 번만 알린다: 우리가 답했거나 6시간 지난 것은 조용", async () => {
  const w = setup(), g = gmail(w), re = () => w.sent.filter((s) => s.includes("답장이 왔어요")); await g.run("setup"); T += 6e5;
  const t = g.mk("thread-22", [cust({ at: T - 60e3 })]), step = async () => { T += 6e5; await g.run("scan"); }; await g.run("scan"); assert.equal(re().length, 0, "첫 메일은 새 문의 알림만");
  t.ms.push({ from: "jiwon@ur-team.com", to: "jung@example.com", at: T }); await step(); assert.equal(re().length, 0, "우리 답장은 알리지 않는다");
  T += DAY; t.ms.push(cust({ at: T, body: "색상도 바꿔 주세요\nhttps://evil.example.com/a" })); await step(); await step();
  assert.equal(re().length, 1, "같은 메일은 한 번만"); assert.match(re()[0], /^💬 메일 문의에 답장이 왔어요 · 정신영\n색상도 바꿔 주세요/); assert.match(re()[0], new RegExp("inbox/" + w.leads()[0].id)); assert.ok(!re()[0].includes("evil.example.com"), "손님 글의 주소는 눌리지 않게");
  T += 3600e3; t.ms.push(cust({ at: T, body: "하나 더요" })); await step(); assert.equal(re().length, 2);
  T += 3600e3; t.ms.push(cust({ at: T, body: "확인했습니다" })); t.ms.push({ from: "jiwon@ur-team.com", to: "jung@example.com", at: T + 60e3 }); await step(); assert.equal(re().length, 2, "이미 답했으면 조용");
  t.ms.push(cust({ at: T, body: "늦게 본 메일" })); T += 7 * 3600e3; await g.run("scan"); assert.equal(re().length, 2, "6시간 지난 것은 조용"); assert.equal(w.sent.filter((s) => s.includes("새 메일 문의")).length, 1);
});
test("같은 손님이 새 메일로 보내도 알리고, 텔레그램이 한 번 실패하면 바로 다시 보낸다", async () => {
  const w = setup(), g = gmail(w), re = () => w.sent.filter((s) => s.includes("답장이 왔어요")); await g.run("setup");
  w.m.set("lead:20261222100000-aaaaaa", JSON.stringify({ status: "new", at: T - 3600e3, name: "손님", email: "Web@example.com", message: "키링 문의" }));
  T += 6e5; g.mk("thread-23", [cust({ from: "web@example.com", at: T })]); const f = globalThis.fetch; let n = 0; globalThis.fetch = async (u, i) => (String(u).includes("api.telegram.org") && !n++ ? new Response("", { status: 500 }) : f(u, i));
  T += 6e5; await g.run("scan"); globalThis.fetch = f; assert.equal(w.leads().length, 1); assert.equal(n, 2); assert.equal(re().length, 1); assert.match(re()[0], /왔어요 · 손님\n/);
});
test("우리가 먼저 보낸 제안 메일: 사람이 쓴 답장만 한 번 알리고(문의함에는 안 넣음), 반송 · 자동응답 · 수신거부는 조용", async () => {
  const w = setup(), g = gmail(w), re = () => w.sent.filter((s) => s.includes("보낸 메일에 답장이 왔어요")); await g.run("setup"); T += 6e5;
  const ad = (id, to) => g.mk(id, [{ from: "정지원(유어팀) <jiwon@ur-team.com>", to, subject: "[제안] 네이버 광고 운영 안내", body: "더 이상 메일을 원하지 않으시면 '수신거부'라고 회신해 주세요.", at: T - 3600e3 }]);
  const quote = "\n\n-----Original Message-----\nFrom: 정지원\n더 이상 메일을 원하지 않으시면 '수신거부'라고 회신해 주세요.", ans = (id, o) => ad(id, "shop@example.com").ms.push({ from: '"가게" <shop@example.com>', subject: "RE: [제안] 네이버 광고 운영 안내", at: T - 60e3, ...o });
  ans("ad-1111", { body: "자료 보내주시면 말씀드리겠습니다. https://evil.example.com/x" + quote });
  ans("ad-2222", { from: "Mail Delivery Subsystem <mailer-daemon@googlemail.com>", subject: "Delivery Status Notification (Failure)", body: "주소를 찾을 수 없음" });
  ans("ad-3333", { subject: "[자동응답] 휴가 중입니다", body: "1월 3일에 돌아옵니다" });
  ans("ad-4444", { body: "메일 잘 받았습니다", h: { "Auto-Submitted": "auto-replied" } });
  ans("ad-5555", { body: "문의가 정상적으로 접수되었습니다. 본 메일은 발신 전용입니다." });
  ans("ad-6666", { body: "수신거부" + quote }); ans("ad-7777", { body: "다시는 보내지 마세요." + quote });
  ad("ad-8888", "quiet@example.com"); await g.run("scan");
  assert.equal(re().length, 1, re().join("\n")); assert.match(re()[0], /· 가게\n자료 보내주시면 말씀드리겠습니다/); assert.ok(!re()[0].includes("evil.example.com")); assert.ok(!re()[0].includes("Original"));
  assert.match(re()[0], /mail\.google\.com\/mail\/\?authuser=\S+#all\/ad-1111$/); assert.equal(w.leads().length, 0); assert.ok(!w.m.get("mailead:back").includes("가게"), "이름 · 글은 남기지 않는다");
  T += 6e5; await g.run("scan"); assert.equal(re().length, 1, "같은 답장은 한 번만");
  g.threads.find((t) => t.id === "ad-1111").ms.push({ from: "jiwon@ur-team.com", to: "shop@example.com", at: T }, { from: '"가게" <shop@example.com>', subject: "RE: [제안]", body: "좋습니다", at: T + 60e3 }); T += 6e5; await g.run("scan"); assert.equal(re().length, 2, "다시 답하면 다시 알린다");
});
test("이카운트로 온 세금계산서는 거르고, 같은 주소로 온 발주서는 문의로 등록한다", async () => {
  const w = setup(), g = gmail(w); await g.run("setup"); T += 6e5;
  const ec = (kind) => `[가나상사]의 [홍길동]님이 [유어팀]님에게 보낸 [${kind}]입니다. 위의 내용이 일치하지 않을 경우 메일 발신자에게 문의 후 [수신문서보기]를 클릭하시기 바랍니다. 향후 본 내용이 없는 메일은 이카운트에서 보낸 메일이 아닙니다.`;
  g.mk("thread-24", [cust({ from: '"가나상사" <ecount@ecount.com>', subject: "가나상사", body: ec("전자(세금)계산서"), at: T - 60e3 })]); await g.run("scan"); assert.equal(w.leads().length, 0); assert.equal(w.sent.length, 0);
  assert.equal(JSON.parse(w.m.get("mailead:drop")).length, 1, "거른 메일 목록에 남는다"); T += 6e5;
  g.mk("thread-25", [cust({ from: '"가나상사" <ecount@ecount.com>', subject: "가나상사", body: ec("발주서"), at: T - 60e3 })]); await g.run("scan"); assert.equal(w.leads().length, 1);
});
test("홈페이지 문의에 메일로 답하면 답장한 것으로 알아보고, 같은 손님의 메일은 한 문의로 합친다", async () => {
  const w = setup(), g = gmail(w); await g.run("setup");
  w.m.set("lead:20261222100000-aaaaaa", JSON.stringify({ status: "new", at: T - 3600e3, name: "손님", email: "Web@example.com", message: "키링 문의" }));
  T += 6e5; g.mk("thread-31", [{ from: "jiwon@ur-team.com", to: "손님 <web@example.com>", at: T }]); T += 6e5; await g.run("scan");
  assert.equal(w.leads()[0].mail.out, T - 6e5);
  g.mk("thread-32", [cust({ from: "web@example.com", at: T })]); T += 6e5; await g.run("scan"); assert.equal(w.leads().length, 1); assert.ok(w.leads()[0].mail.in > w.leads()[0].mail.out);
});
test("아침 정리의 답할 문의: 답장 필요 없는 것 · 오래된 것은 빼고, 밤에는 보내지 않고, 답할 때까지 하루 한 번", async () => {
  const w = setup(), put = (id, o) => w.m.set("lead:" + id, JSON.stringify({ status: "new", at: T - 25 * 3600e3, name: id, ...o }));
  w.m.set("lead:kakao", JSON.stringify({ code: "x", on: true }));
  put("web-aaaaaa", {}); put("notify-aaa", { funnel: "shop-notify" }); put("doc-aaaaaa", { message: "[소개서 다운로드] x" }); put("old-aaaaaa", { at: T - 20 * DAY }); put("done-aaaaa", { status: "done" }); put("kakao-aaaa", { ansAt: T - 3600e3 });
  put("quote-aaaa", { status: "quoted", quotedAt: T - 25 * 3600e3, funnel: "instant-quote" }); put("ask-aaaaaa", { status: "quoted", quotedAt: T - 25 * 3600e3, asks: [{ at: T - 25 * 3600e3, msg: "?" }] });
  const T0 = T; T = Date.parse("2026-12-22T15:00:00Z"); await w.cron(); assert.equal(w.un().length, 0, "밤 12시"); T = T0; await w.cron();
  const s = w.un()[0]; assert.match(s, /답할 문의 2명/); assert.match(s, /web-aaaaaa/); assert.match(s, /ask-aaaaaa/);
  await w.cron(); assert.equal(w.un().length, 1); T += DAY; await w.cron(); assert.equal(w.un().length, 2); T += 13 * DAY; await w.cron(); assert.equal(w.un().length, 2, "14일이 지난 것은 뺀다");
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
test("바로 보내기: 누르면 곧바로 한 번만 나가고, 구글이 답하지 않으면 1분마다 도는 쪽이 보내며, 아무나 불러도 아무것도 나가지 않는다", async () => {
  const w = setup(), g = gmail(w); g.mk("thread-51", [cust({})]); await g.run("setup"); const id = w.leads()[0].id, URL1 = "https://script.google.com/a/macros/ur-team.com/s/AKfycb_" + "x".repeat(40) + "/exec";
  const V = "f8bb9edb9e0af3e522ddf94c4c7f7d811cdb93e5ad49911dea57b8e4a5e1301c", exp = String(T + 1e8), sig = createHmac("sha256", Buffer.from(V, "hex")).update("admin|" + exp).digest("base64url");
  const ml = async (b) => (await worker.fetch(new Request("https://ur-team.com/api/admin/mailleads", { method: b ? "POST" : "GET", headers: { cookie: `ut_admin=${exp}.${sig}` }, ...(b ? { body: JSON.stringify(b) } : {}) }), w.env, {})).json();
  let up = false, asked = []; const was = globalThis.fetch; globalThis.fetch = async (u, i) => { if (!String(u).startsWith("https://script.google.com/")) return was(u, i); asked.push(String(u)); return up ? new Response(await g.post(i.body)) : new Response("<html>로그인</html>"); };
  for (const u of ["https://evil.example/macros/s/" + "x".repeat(40) + "/exec", "https://script.google.com/macros/s/" + "x".repeat(40) + "/dev", "https://script.google.com.evil.kr/macros/s/" + "x".repeat(40) + "/exec"]) assert.equal((await ml({ op: "go", url: u })).error, "url"); assert.equal(asked.length, 0);
  assert.equal((await ml({ op: "go", url: URL1 })).error, "access"); assert.equal((await ml()).go, false);
  up = true; assert.ok((await ml({ op: "go", url: URL1 })).ok); assert.equal((await ml()).go, true); assert.equal(asked.at(-1), "https://script.google.com/macros/s/AKfycb_" + "x".repeat(40) + "/exec");
  const r = await admin(w, { id, mail: { body: "바로 나가는 답장입니다." } }); assert.equal(r.fast, true); assert.equal(r.lead.mails[0].st, "sent"); assert.equal(g.out.length, 1); assert.equal(g.out[0].body, "바로 나가는 답장입니다."); assert.equal(w.leads()[0].mails[0].st, "sent"); assert.ok(w.leads()[0].mail.out >= T);
  T += 6e4; await g.run("outbox"); assert.equal(g.out.length, 1, "1분마다 도는 쪽이 또 보내지 않는다");
  for (const b of ["", "{}", '{"id":"abcdefabcdefabcd"}', JSON.stringify({ id: r.lead.mails[0].id })]) assert.deepEqual(JSON.parse(await g.post(b)), { ok: false }); assert.equal(g.out.length, 1);
  g.fail(true); const f = await admin(w, { id, mail: { body: "실패하는 답장입니다", again: w.leads()[0].mail.out } }); assert.equal(f.lead.mails[1].st, "fail"); assert.match(f.lead.mails[1].err, /한도 초과/); g.fail(false);
  up = false; const s = await admin(w, { id, mail: { body: "구글이 답하지 않을 때", again: w.leads()[0].mail.out } }); assert.equal(s.fast, false); assert.equal(s.lead.mails[2].st, "wait"); T += 6e4; await g.run("outbox"); assert.equal(g.out.length, 2); assert.equal(w.leads()[0].mails[2].st, "sent");
  assert.ok((await ml({ op: "go", url: "" })).ok); assert.equal((await ml()).go, false); const n = asked.length; await admin(w, { id, mail: { body: "꺼 둔 뒤의 답장", again: w.leads()[0].mail.out } }); assert.equal(asked.length, n);
});
test("메일 보내기: 홈페이지 문의는 새 메일로, 실패하면 알리고, 연결이 없으면 막고, 하루 지난 글은 보내지 않는다", async () => {
  const w = setup(), g = gmail(w), id = "20261222100000-aaaaaa"; w.m.set("lead:" + id, JSON.stringify({ status: "new", at: T - 3600e3, name: "손님", email: "web@example.com" }));
  assert.equal((await admin(w, { id, mail: { body: "안녕하세요" } })).error, "nolink"); await g.run("setup");
  g.fail(true); assert.ok((await admin(w, { id, mail: { body: "안녕하세요" } })).ok); await g.run("outbox"); assert.equal(w.leads()[0].mails[0].st, "fail"); assert.ok(w.sent.some((s) => s.includes("나가지 않았어요"))); assert.equal(w.leads()[0].mail, undefined);
  g.fail(false); assert.ok((await admin(w, { id, mail: { subject: "답변", body: "안녕하세요 2" } })).ok); await g.run("outbox"); assert.deepEqual(g.out, [{ to: "web@example.com", subject: "답변", body: "안녕하세요 2" }]);
  assert.ok((await admin(w, { id, mail: { body: "안녕하세요 3", again: w.leads()[0].mail.out } })).ok); T += 25 * 3600e3; await g.run("outbox"); assert.equal(g.out.length, 1); assert.equal(w.leads()[0].mails[2].st, "fail");
});
const mine = (w, id) => own(w, "GET", "/api/admin/leads?q=" + id).then((r) => r.json());
const upload = (w, id, name, n) => { const V = "f8bb9edb9e0af3e522ddf94c4c7f7d811cdb93e5ad49911dea57b8e4a5e1301c", exp = String(T + 1e7), sig = createHmac("sha256", Buffer.from(V, "hex")).update("admin|" + exp).digest("base64url");
  return worker.fetch(new Request(`https://ur-team.com/api/admin/leadmailfile?id=${id}&name=${encodeURIComponent(name)}`, { method: "POST", headers: { cookie: `ut_admin=${exp}.${sig}` }, body: new Uint8Array(n) }), w.env, {}).then((r) => r.json()); };
const ME = "jiwon@ur-team.com";
test("Gmail 초안: 같은 대화 · 받는 주소로만 맞추고, 헷갈리거나 옛것이면 글을 주지 않으며, 문의가 아닌 초안의 글은 서버에 오지 않는다", async () => {
  const w = setup(), g = gmail(w), t = g.mk("thread-71", [cust({})]); await g.run("setup"); const id = w.leads()[0].id;
  const other = g.mk("thread-72", [{ from: "friend@c.com", subject: "점심", body: "내일", at: T }]);
  g.draft("r-01", t, { to: "jung@example.com", subject: "Re: 가공품", body: "초안입니다 안녕하세요\n\n2026년 12월 22일 (화) 오후 12:00, 정신영 <jung@example.com>님이 작성:\n> 견적", files: [g.blob("견적서.pdf", 3000), g.blob("logo.png", 10, true)] });
  g.draft("r-02", other, { to: "friend@c.com", body: "비밀 이야기" }); g.draft("r-03", g.mk("thread-73", []), { to: "nobody@c.com", body: "비밀 이야기" });
  T += 6e5; await g.run("scan"); let gd = (await mine(w, id)).gd;
  assert.equal(gd.t, "초안입니다 안녕하세요", "인용은 뺀다"); assert.deepEqual(gd.files, [{ name: "견적서.pdf", size: 3000 }]); assert.equal(gd.inl, 1);
  assert.ok(![...w.m.values()].some((v) => String(v).includes("비밀 이야기"))); assert.equal(w.leads().length, 1);
  const p = w.stat.puts; T += 6e5; await g.run("scan"); assert.equal(w.stat.puts, p, "달라진 게 없으면 저장하지 않는다");
  g.draft("r-04", t, { to: "jung@example.com", body: "또 다른 초안" }); T += 6e5; await g.run("scan"); assert.deepEqual((await mine(w, id)).gd, { many: 2 });
  T += 6e5; t.ms.push({ from: ME, to: "jung@example.com", at: T }); T += 6e5; await g.run("scan"); gd = (await mine(w, id)).gd; assert.ok(gd.old && !gd.t, "초안 뒤에 보낸 메일이 있으면 옛 초안");
});
test("Gmail 초안: 새 메일 초안은 그 주소의 문의가 하나일 때만, 참조가 있으면 글을 받지 않는다", async () => {
  const w = setup(), g = gmail(w), put = (id, email) => w.m.set("lead:" + id, JSON.stringify({ status: "new", at: T - 3600e3, name: "손님", email })); put("web-aaaaaa", "One@example.com"); put("web-bbbbbb", "two@example.com"); put("web-cccccc", "two@example.com"); put("web-dddddd", "cc@example.com");
  g.draft("r-11", g.mk("thread-81", []), { to: "손님 <one@example.com>", subject: "안내", body: "새 메일 초안" }); g.draft("r-12", g.mk("thread-82", []), { to: "two@example.com", body: "둘 중 누구" }); g.draft("r-13", g.mk("thread-83", []), { to: "cc@example.com", cc: "boss@c.com", body: "참조 있음" });
  await g.run("setup"); const gd = (await mine(w, "web-aaaaaa")).gd; assert.equal(gd.t, "새 메일 초안"); assert.equal((await mine(w, "web-bbbbbb")).gd, undefined); assert.equal((await mine(w, "web-dddddd")).gd.cc, 1);
  assert.ok(![...w.m.values()].some((v) => /둘 중 누구|참조 있음/.test(String(v))));
  assert.ok((await admin(w, { id: "web-aaaaaa", mail: { subject: "고친 제목", body: "고친 본문입니다", draft: { id: gd.id, mid: gd.mid } } })).ok); T += 6e4; await g.run("outbox"); assert.deepEqual(g.out, [{ to: "one@example.com", subject: "고친 제목", body: "고친 본문입니다" }], "Gmail 원래 글이 아니라 고친 글이 나간다");
});
test("Gmail 초안의 감싼 구글 주소: 불러올 때와 보낼 때 원래 주소로, 이미 저장된 초안에도, Gmail 초안은 그대로", async () => {
  const w = setup(), g = gmail(w), t = g.mk("thread-85", [cust({})]); await g.run("setup"); const id = w.leads()[0].id;
  const G = (u) => `https://www.google.com/url?q=${u}&source=gmail&ust=1798&usg=AOv-x&sa=E`, W = "https://ur-team.com/work/", K = "https://example.com/chat?a=1&b=2", keep = `http 주소 ${G("http://a.example/")}\n검색 https://www.google.com/search?q=https://a.example`;
  const raw = `안녕하세요.\n작업 사례: ${W} <${G(W)}>\n상담: ${K} <${G(encodeURIComponent(K))}>\n사진 보기 <${G(W)}>\n(${G(W)})로 봐 주세요.\n${keep}`, ok = `안녕하세요.\n작업 사례: ${W}\n상담: ${K}\n사진 보기 <${W}>\n(${W})로 봐 주세요.\n${keep}`;
  const d = g.draft("r-31", t, { to: "jung@example.com", body: raw }); T += 6e5; await g.run("scan"); const gd = (await mine(w, id)).gd;
  assert.equal(gd.t, ok); assert.ok(w.m.get("mailead:drafts").includes("source=gmail"), "저장된 초안은 그대로 두고 보일 때 정리한다"); assert.equal(d.m.body, raw);
  const r = await admin(w, { id, mail: { body: "제가 고친 글\n" + raw, draft: { id: gd.id, mid: gd.mid } } }); assert.ok(r.ok); assert.equal(r.lead.mails[0].t, "제가 고친 글\n" + ok);
  T += 6e4; await g.run("outbox"); assert.equal(g.out.length, 1); assert.equal(g.out[0].body, "제가 고친 글\n" + ok, "고친 글은 지키고 감싼 주소만 정리해 나간다");
});
test("보낸 뒤 그 초안 하나만 지우고, 첨부가 함께 나가며, 확인되지 않거나 바뀐 초안은 남긴다", async () => {
  const w = setup(), g = gmail(w), t = g.mk("thread-91", [cust({})]), o = g.mk("thread-92", []); await g.run("setup"); const id = w.leads()[0].id;
  const d = g.draft("r-21", t, { to: "jung@example.com", body: "초안 글입니다", files: ["초안.pdf"] }), keep = g.draft("r-22", o, { to: "x@c.com", body: "남길 초안" }); T += 6e5; await g.run("scan");
  const gd = (await mine(w, id)).gd, dr = { id: gd.id, mid: gd.mid }, up = await upload(w, id, "도면.stl", 5000); assert.ok(up.ok, JSON.stringify(up));
  assert.equal((await upload(w, id, "x.exe", 10)).error, "type"); assert.equal((await upload(w, id, "큰.stl", 19 * 1048576)).error, "big"); assert.equal((await admin(w, { id, mail: { body: "안녕하세요", files: ["z".repeat(16)] } })).error, "file");
  d.m.mid = "changed"; assert.ok((await admin(w, { id, mail: { body: "고친 글입니다", draft: dr, files: [up.f] } })).ok); T += 6e4; await g.run("outbox");
  assert.equal(g.out.length, 0); assert.equal(w.leads()[0].mails[0].st, "fail"); assert.match(w.leads()[0].mails[0].err, /초안이 그사이/); assert.equal(d.gone, false); assert.ok(w.m.has("mailead:f:" + up.f), "실패하면 다시 보낼 수 있게 둔다");
  d.m.mid = gd.mid; g.hide(true); assert.ok((await admin(w, { id, mail: { body: "고친 글입니다", draft: dr, files: [up.f] } })).ok); T += 6e4; await g.run("outbox");
  assert.equal(g.out[0].body, "고친 글입니다"); assert.deepEqual(g.out[0].files, ["초안.pdf", "도면.stl"]); assert.equal(d.gone, false, "보낸 메일이 보이기 전에는 지우지 않는다"); assert.deepEqual(w.leads()[0].mails[1].files, ["초안.pdf", "도면.stl"]); assert.ok(!w.m.has("mailead:f:" + up.f));
  t.ms.push({ from: ME, to: "jung@example.com", at: T }); T += 6e5; await g.run("scan"); assert.equal(d.gone, true); assert.equal(keep.gone, false); assert.equal((await mine(w, id)).gd, undefined);
});
test("중복 답장: 이미 답했으면 한 번 더 확인해야 나가고, Gmail 에서 방금 답한 것도 알아보고 멈춘다", async () => {
  const w = setup(), g = gmail(w), t = g.mk("thread-95", [cust({})]); await g.run("setup"); const id = w.leads()[0].id;
  assert.ok((await admin(w, { id, mail: { body: "첫 답장입니다" } })).ok); T += 6e4; t.ms.push({ from: ME, to: "jung@example.com", at: T }); T += 6e4; await g.run("outbox");
  assert.equal(g.out.length, 0, "Gmail 에서 먼저 답했으면 보내지 않는다"); assert.match(w.leads()[0].mails[0].err, /이미 답장/); const at = T - 6e4;
  const a = await admin(w, { id, mail: { body: "첫 답장입니다" } }); assert.equal(a.error, "again"); assert.equal(a.at, at); assert.equal((await admin(w, { id, mail: { body: "첫 답장입니다", again: 1 } })).error, "again");
  assert.ok((await admin(w, { id, mail: { body: "첫 답장입니다", again: a.at } })).ok); T += 6e4; await g.run("outbox"); assert.equal(g.out.length, 1);
  T += 6e5; t.ms.push(cust({ at: T, body: "하나 더요" })); T += 6e5; await g.run("scan"); assert.ok((await admin(w, { id, mail: { body: "두 번째 답장" } })).ok, "손님이 다시 물으면 바로 보낸다"); T += 6e4; await g.run("outbox"); assert.equal(g.out.length, 2);
});
test("거르기: 계산서 · 명세서 · 영업 제안은 빼고, 애매하면 남기며, 되살리기와 라벨로 되돌리고, 이미 들어온 것은 그대로", async () => {
  const w = setup(), g = gmail(w), mk = (n, subject, body, o = {}) => g.mk("thread-a" + n, [cust({ from: `"회사${n}" <c${n}@example.com>`, subject, body, ...o })]);
  const t1 = mk(1, "[전자세금계산서] 12월분이 발행되었습니다", "제작 대금 세금계산서를 발행하였으니 확인 부탁드립니다. 수량 1"), t2 = mk(2, "거래명세서 송부", "주문하신 자재 거래명세서입니다.");
  const t3 = mk(3, "홈페이지 상위노출 제안드립니다", "저희는 온라인 광고 대행 전문 회사입니다. 무료 진단 후 매출 상승을 도와드립니다. 제작 업체에 맞는 상품입니다.");
  mk(4, "세금계산서 발행 요청", "지난번 제작 건 세금계산서 발행 부탁드립니다."); mk(5, "거래명세서", "지난 제작 건 거래명세서 보내주세요."); mk(6, "시제품 문의", "저희는 의료 플랫폼 회사입니다. 시제품 제작을 의뢰하고 싶습니다. 통화 가능하신 일정 알려 주세요."); mk(7, "유통 제안", "저희 매장에서 제품을 유통하고 싶습니다. 미팅 요청드립니다. 제작 수량도 궁금합니다."); mk(8, "협업 문의", "저희는 광고 서비스 회사입니다. 피규어 견적 부탁드려요.");
  await g.run("setup"); assert.deepEqual(w.leads().map((l) => l.name).sort(), ["회사4", "회사5", "회사6", "회사7", "회사8"]);
  for (const t of [t1, t2, t3]) assert.ok(t.lb.has("문의-걸러짐")); const D = async () => (await (await own(w, "GET", ML)).json()).drop; assert.deepEqual((await D()).map((x) => x.why).sort(), ["sales", "tax", "tax"]); assert.ok(!JSON.stringify(await D()).includes("무료 진단"), "내용은 받지 않는다");
  assert.ok((await (await own(w, "POST", ML, { op: "revive", tid: "thread-a3" })).json()).ok); t2.lb.add("문의"); T += 6e5; await g.run("scan"); assert.equal(w.leads().length, 7); assert.ok(!t3.lb.has("문의-걸러짐")); assert.deepEqual((await D()).map((x) => x.tid), ["thread-a1"]);
  g.threads.find((t) => t.id === "thread-a6").ms.push(cust({ from: "c6@example.com", subject: "세금계산서", body: "발행", at: T })); T += 6e5; await g.run("scan"); assert.equal(w.leads().length, 7);
});
test("스팸함 의심 목록: 제목 · 보낸 사람 · 때만 보이고, 30일치를 처음 한 번 보며, 알림 · 답장 수는 그대로, 되살리면 문의함으로", async () => {
  const w = setup(), g = gmail(w); await g.run("setup"); g.props.set("spamAt", String(T)); g.props.delete("spamListAt"); // 3판을 쓰다가 바꾼 때
  const sp = (n, o) => g.mk("thread-q" + n, [cust({ from: `"의심${n}" <q${n}@example.com>`, subject: "안녕하세요", body: "비밀본문 https://evil.example.com/x", files: ["비밀첨부.pdf"], ...o })], true), D = async () => (await (await own(w, "GET", ML)).json()).spam;
  const a = sp(1, { at: T - 25 * DAY }), b = sp(2, { subject: "모형 www.evil.example.com/z 문의" }); sp(3, { at: T - 40 * DAY }); const c = sp(4, { subject: "제작" }); T += 6e5; await g.run("scan");
  assert.deepEqual((await D()).map((x) => x.tid), ["thread-q2", "thread-q4", "thread-q1"]); const all = [...w.m.values()].join(""); assert.ok(!/비밀본문|비밀첨부|https:\/\/evil|www\.evil/.test(all)); assert.deepEqual(Object.keys((await D())[2]).sort(), ["at", "from", "subject", "tid"]); assert.equal((await D())[2].from, "의심1 (q1@example.com)");
  assert.equal(w.leads().length, 0); T += 25 * 3600e3; await g.run("scan"); await w.cron(); assert.equal(w.sent.length, 0, "알림 없음"); assert.ok(a.spam && b.spam && c.spam && !a.lb.size && !b.lb.size, "Gmail 은 건드리지 않는다");
  const p = w.stat.puts; T += 6e5; await g.run("scan"); assert.equal(w.stat.puts, p, "달라진 게 없으면 저장하지 않는다");
  for (const t of ["thread-q2", "thread-q4"]) assert.ok((await (await own(w, "POST", ML, { op: "revive", tid: t })).json()).ok); g.threads.splice(g.threads.indexOf(c), 1); T += 6e5; await g.run("scan");
  assert.deepEqual(w.leads().map((l) => l.name), ["의심2"]); assert.equal(w.leads()[0].mail.spam, 1); assert.ok(!/https?:|www\./.test(w.leads()[0].message)); assert.equal(b.spam, true); assert.equal(w.sent.length, 0);
  assert.deepEqual((await D()).map((x) => [x.tid, x.gone]), [["thread-q4", 1], ["thread-q1", undefined]]); T += 6 * DAY; assert.deepEqual((await D()).map((x) => x.tid), ["thread-q4"], "30일이 지나면 목록에서 빠진다");
});
test("스팸함: 진짜 문의로 보이는 것만 표시해서 올리고, 링크는 숨기며, 위험한 메일의 내용은 알리지 않는다", async () => {
  const w = setup(), g = gmail(w), sp = (n, o) => g.mk("thread-s" + n, [cust({ from: `"스팸${n}" <s${n}@example.com>`, subject: "3D프린팅 견적 문의", body: "피규어 5개 제작 견적 부탁드립니다.", ...o })], true);
  const ok = sp(1, { body: "피규어 5개 제작 견적 부탁드립니다. 참고 https://bad.example.com/a?b=1", files: ["모델.stl"] });
  sp(2, { files: ["견적요청.html"] }); sp(3, { body: "제작 견적 부탁드립니다. 결제 실패로 계정이 정지됩니다" }); sp(4, { from: '"유어팀" <x@example.com>' }); sp(5, { h: { "Authentication-Results": "mx; spf=fail" } });
  sp(6, { body: "제작 견적 부탁드립니다 http://a.kr http://b.kr http://c.kr" }); sp(7, { subject: "견적 소식", body: "좋은 소식입니다" }); sp(8, { subject: "제작 문의", body: "문의 드립니다" });
  w.m.set("lead:web-aaaaaa", JSON.stringify({ status: "new", at: T - DAY, name: "진짜", email: "s1@example.com" }));
  await g.run("setup"); const L = w.leads().filter((l) => l.funnel === "mail"); assert.deepEqual(L.map((l) => l.name), ["스팸1"]); assert.equal(L[0].mail.spam, 1); assert.ok(!/https?:/.test(L[0].message)); assert.match(L[0].message, /링크 숨김: bad\(\.\)example\(\.\)com/); assert.match(L[0].message, /모델\.stl/);
  assert.equal(ok.spam, true, "메일은 스팸함에 그대로"); assert.equal(w.leads().find((l) => l.id === "web-aaaaaa").mail, undefined, "다른 문의에 섞지 않는다"); assert.ok(![...w.m.values()].some((v) => /정지됩니다|견적요청\.html|좋은 소식/.test(String(v))));
  const p = w.stat.puts; T += 6e5; await g.run("scan"); assert.equal(w.leads().length, 2); assert.equal(w.stat.puts, p);
  T += 6e5; ok.ms.push(cust({ from: "s1@example.com", at: T, body: "수량을 늘려요 www.x.com/a" })); T += 6e5; await g.run("scan"); assert.match(w.leads().find((l) => l.funnel === "mail").mail.last, /링크 숨김: x/);
});
const V = { name: '"업체" <shop@vendor.example>', to: "shop@vendor.example" }, sentTo = (to, o = {}) => ({ from: ME, to, at: T, ...o });
const needs = (l) => { const m = l.mail || {}; return ["new", "quoted"].includes(l.status) && Math.max(l.at - 1, m.in || 0) >= Math.max(m.out || 0, l.ansAt || 0, l.followAt || 0); };
test("다른 분께 전달만 한 문의는 '답장 필요'에 남고, 참조 · 숨은 참조까지 손님 주소가 있을 때만 답장으로 센다", async () => {
  const w = setup(), g = gmail(w), t = g.mk("thread-g1", [cust({ rt: "reply@example.com", h: { "Message-ID": "<c1>" } })]); await g.run("setup"); const L = () => w.leads()[0];
  T += 6e5; t.ms.push(sentTo(V.to, { h: { "Message-ID": "<f1>" } })); T += 6e5; await g.run("scan"); assert.equal(L().mail.out, 0, "전달은 답장이 아니다"); assert.ok(needs(L()));
  T += 6e5; t.ms.push(cust({ from: "other@vendor.example", at: T, body: "단가 보냅니다", h: { "In-Reply-To": "<f1>" } })); T += 6e5; t.ms.push(sentTo("other@vendor.example")); T += 6e5; await g.run("scan"); assert.equal(L().mail.out, 0, "전달에 답한 다른 주소도 손님이 아니다");
  T += 25 * 3600e3; await g.run("scan"); await w.cron(); assert.equal(w.un().length, 1);
  T += 6e5; t.ms.push(sentTo(V.to, { cc: "손님 <REPLY@example.com>" })); const at = T; T += 6e5; await g.run("scan"); assert.equal(L().mail.out, at, "Reply-To 주소가 참조에 있으면 답장"); assert.ok(!needs(L()));
});
test("손님이 다른 주소로 이어 쓰거나 글에 적은 주소로 답해도 답장으로 센다", async () => {
  const w = setup(), g = gmail(w); await g.run("setup"); T += 6e5; const mk = (n, ...ms) => g.mk("thread-h" + n, [cust({ from: `"손님${n}" <h${n}@example.com>` }), ...ms]), out = (n) => w.leads().find((l) => l.name === "손님" + n).mail.out;
  mk(1, cust({ from: '"손님1" <second@naver.example>', at: T }), sentTo("second@naver.example", { at: T + 1e3 }));
  mk(2, cust({ from: '"손님2" <h2@example.com>', at: T, body: "견적은 Office.2@corp.example 로 보내 주세요." }), sentTo("office.2@corp.example", { at: T + 1e3 }));
  mk(3, sentTo("third@corp.example", { at: T, h: { "Message-ID": "<g3>" } }), cust({ from: '"손님3" <third@corp.example>', at: T + 1e3, h: { "In-Reply-To": "<g3>" } }), sentTo("third@corp.example", { at: T + 2e3 }));
  const at = T; T += 6e5; await g.run("scan"); assert.equal(out(1), at + 1e3); assert.equal(out(2), at + 1e3); assert.equal(out(3), at + 2e3, "우리가 먼저 다른 주소로 보냈어도 같은 이름으로 답하면 손님");
});
test("5판으로 바꾸면 이미 등록된 문의도 한 번 바로잡고, 직접 바꾼 것과 관리자에서 보낸 답장은 그대로, 알림은 모아서 한 통", async () => {
  const w = setup(), g = gmail(w), n = 8, a = T - 30 * 3600e3, f = T - 28 * 3600e3, id = (i) => w.leads().find((l) => l.name === "옛손님" + i).id, get = (i) => w.leads().find((l) => l.name === "옛손님" + i), put = (i, o) => { const { id: k, ...L } = get(i); w.m.set("lead:" + k, JSON.stringify({ ...L, ...o })); };
  for (let i = 1; i <= n; i++) g.mk("thread-k" + i, [cust({ from: `"옛손님${i}" <k${i}@example.com>`, at: a }), sentTo(i === 8 ? "k8@example.com" : V.to, { at: f })]); await g.run("setup");
  for (let i = 1; i <= n; i++) { put(i, { mail: { ...get(i).mail, out: f } }); const k = "mailead:t:thread-k" + i; w.m.set(k, JSON.stringify({ ...JSON.parse(w.m.get(k)), out: f })); } // 4판이 전달을 답장으로 센 상태
  put(5, { status: "lost" }); put(6, { followAt: f }); put(7, { mail: { ...get(7).mail, out: f + 5e3 }, mails: [{ id: "x", at: f, sentAt: f + 5e3, st: "sent" }] }); const up = get(1).updatedAt; g.props.delete("outFix"); w.sent.length = 0;
  T += 6e5; await g.run("scan"); assert.equal(w.sent.length, 0, "바로잡을 때는 알리지 않는다"); for (const i of [1, 2, 3, 4]) { assert.equal(get(i).mail.out, 0); assert.ok(needs(get(i))); } assert.equal(get(1).updatedAt, up);
  assert.equal(get(5).status, "lost"); assert.equal(get(6).followAt, f); assert.ok(!needs(get(6))); assert.equal(get(7).mail.out, f + 5e3); assert.equal(get(8).mail.out, f, "손님께 답한 것은 그대로");
  await w.cron(); await w.cron(); assert.equal(w.un().length, 1, "한 통으로 모아서"); assert.match(w.un()[0], /답할 문의 4명/); assert.equal(g.props.get("outFix"), "done"); const p = w.stat.puts; T += 6e5; await g.run("scan"); assert.equal(w.stat.puts, p, "한 번만 한다");
  put(1, { email: "changed@example.com", mail: { ...get(1).mail, out: f } }); w.m.set("mailead:t:thread-k1", JSON.stringify({ id: id(1), in: a, out: f })); g.props.delete("outFix"); T += 6e5; await g.run("scan"); assert.equal(get(1).mail.out, f, "손님 주소를 모르는 대화는 그대로 둔다");
});
const gmOuts = Function(readFileSync(new URL("admin/index.html", st), "utf8").match(/const gmOuts = .*/)[0] + "\nreturn gmOuts")();
test("Gmail 답장 글: 손님께 보낸 글만 인용을 빼고 보이며, 전달한 메일의 글은 오지 않고, 이미 등록된 문의도 한 번 채운다", async () => {
  const w = setup(), g = gmail(w), q = "\n\n2026년 12월 22일 (화) 오전 9:00, 정신영 <\nJung@example.com>님이\n작성:\n\n> 6품목 견적 부탁드립니다.";
  const t = g.mk("thread-o1", [cust({ id: "m-1" }), sentTo("Jung@example.com", { at: T - 60e3, body: "견적 보내 드립니다.\n2026년 1월 5일까지 됩니다." + q, files: ["견적.pdf"] }), sentTo(V.to, { at: T - 30e3, body: "업체비밀단가" })]); await g.run("setup");
  const L = () => w.leads()[0], p0 = JSON.stringify(L().mail.outs); assert.equal(L().mail.outs.length, 1); assert.equal(L().mail.outs[0].t, "견적 보내 드립니다.\n2026년 1월 5일까지 됩니다."); assert.deepEqual(L().mail.outs[0].f, ["견적.pdf"]); assert.ok(![...w.m.values()].some((v) => /업체비밀단가/.test(String(v))));
  const p = w.stat.puts; T += 6e5; await g.run("scan"); assert.equal(w.stat.puts, p, "달라진 게 없으면 저장하지 않는다");
  T += 6e5; t.ms.push(sentTo("jung@example.com", { at: T, body: "추가 안내입니다.\n\n---------- Forwarded message ---------\n업체비밀단가" })); T += 6e5; await g.run("scan"); assert.deepEqual(L().mail.outs.map((o) => o.t.split("\n")[0]), ["견적 보내 드립니다.", "추가 안내입니다."]); assert.ok(!/업체비밀단가/.test(JSON.stringify(L())));
  const { id, ...old } = L(), up = old.updatedAt; delete old.mail.outs; w.m.set("lead:" + id, JSON.stringify(old)); const mk = JSON.parse(w.m.get("mailead:t:thread-o1")); delete mk.t; w.m.set("mailead:t:thread-o1", JSON.stringify(mk)); g.props.delete("outText"); T += 5 * DAY; // 5판 때 등록된 문의
  await g.run("scan"); assert.equal(L().mail.outs.length, 2); assert.equal(JSON.stringify(L().mail.outs.slice(0, 1)), p0); assert.equal(L().updatedAt, up); assert.equal(g.props.get("outText"), "done"); assert.equal(g.out.length, 0, "메일은 나가지 않는다");
});
test("Gmail 답장 글: 홈페이지 문의와 이어진 메일만, 문의함에서 보낸 글과는 한 번만 보인다", async () => {
  const w = setup(), g = gmail(w); await g.run("setup"); w.m.set("lead:20261222100000-bbbbbb", JSON.stringify({ status: "new", at: T - 3600e3, name: "손님", email: "Web@example.com", message: "키링 문의" }));
  T += 6e5; g.mk("thread-o2", [sentTo("web@example.com", { body: "키링은 가능합니다." })]); g.mk("thread-o3", [sentTo("friend@example.com", { body: "문의아닌비밀글" })]);
  g.mk("thread-o4", [{ from: V.name, to: ME, at: T, body: "자료 보냅니다" }, sentTo(V.to, { at: T + 1e3, body: "업체비밀단가" }), sentTo("web@example.com", { at: T + 2e3, body: "업체 답을 전해 드려요." })]); T += 6e5; await g.run("scan");
  const L = () => w.leads()[0]; assert.deepEqual(L().mail.outs.map((o) => o.t), ["키링은 가능합니다."], "업체가 시작한 대화의 글은 넣지 않는다"); assert.ok(L().mail.out > T - 6e5, "답장한 때는 그대로 센다"); assert.ok(![...w.m.values()].some((v) => /문의아닌비밀글|업체비밀단가/.test(String(v))));
  T += 6e5; g.mk("thread-o5", [cust({ id: "m-5", from: "c5@example.com", at: T })]); await g.run("scan"); const five = () => w.leads().find((l) => l.email === "c5@example.com"); assert.ok((await admin(w, { id: five().id, mail: { body: "문의함에서 보낸 글" } })).ok); T += 6e4; await g.run("outbox"); g.threads.find((t) => t.id === "thread-o5").ms.at(-1).body = "문의함에서 보낸 글"; T += 6e5; await g.run("scan");
  assert.equal(five().mail.outs.length, 1); assert.equal(gmOuts(five()).length, 0, "문의함에서 보낸 글은 두 번 나오지 않는다"); assert.equal(gmOuts(w.leads().find((l) => l.name === "손님")).length, 1); assert.equal(g.out.length, 1);
});
test("다시 여쭙는 글: 마지막 말이 우리 답장이고 그 뒤에 쓴 초안만 표시한다", async () => {
  const w = setup(), g = gmail(w), t = g.mk("thread-f1", [cust({ at: T - 5 * DAY }), { from: ME, to: "jung@example.com", at: T - 4 * DAY }]), t2 = g.mk("thread-f2", [cust({ from: "b@example.com" })]);
  g.draft("r-31", t, { to: "jung@example.com", body: "견적 확인하셨나요?" }); g.draft("r-32", t2, { to: "b@example.com", body: "첫 답장입니다" }); await g.run("setup");
  const id = (e) => w.leads().find((l) => l.email === e).id, gd = (await mine(w, id("jung@example.com"))).gd; assert.equal(gd.fu, 1); assert.equal((await mine(w, id("b@example.com"))).gd.fu, undefined);
  const r = await admin(w, { id: id("jung@example.com"), mail: { body: "견적 확인하셨나요?", again: T - 4 * DAY, draft: { id: gd.id, mid: gd.mid } } }); assert.ok(r.ok, JSON.stringify(r)); T += 6e4; await g.run("outbox"); assert.equal(g.out.length, 1);
});
test("옛 스크립트가 붙어 있으면 파일 · 초안 보내기를 막고, 글만 보내기는 그대로 된다", async () => {
  const w = setup(), g = gmail(w); g.mk("thread-b1", [cust({})]); await g.run("setup"); const id = w.leads()[0].id, H = { authorization: "Bearer " + KEY }; await w.call("/api/lead/mail", { op: "hello" }, H);
  const up = await upload(w, id, "a.pdf", 10); assert.equal((await admin(w, { id, mail: { body: "안녕하세요", files: [up.f] } })).error, "oldscript"); assert.equal((await (await own(w, "GET", ML)).json()).old, true);
  assert.ok((await admin(w, { id, mail: { body: "안녕하세요" } })).ok); assert.equal((await (await w.call("/api/lead/mail", { op: "outbox" }, H)).json()).items.length, 1);
  for (const op of ["mfile", "drafts", "draftput"]) assert.equal((await w.call("/api/lead/mail", { op }, { authorization: "Bearer " + "z".repeat(40) })).status, 401);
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
// ── 사장님 알림 끝의 관리자 주소 ──
const ADM = "https://ur-team.com/admin/", end = (s) => s.split("\n").pop();
test("알림은 굵은 제목 한 줄 + 내용이고, 주소는 글에 없이 맨 아래 단추 하나: 한 건이면 그 문의, 여럿이면 목록, 시험 알림은 설정, 미리 보기는 끔", async () => {
  const w = setup(), g = gmail(w); await g.run("setup"); T += 6e5; g.mk("thread-81", [cust({ at: T - 60e3 })]); await g.run("scan"); const id = w.leads()[0].id;
  assert.equal(end(w.sent[0]), ADM + "#inbox/" + id); T += 25 * 3600e3; await g.run("scan"); await w.cron(); assert.equal(end(w.un()[0]), ADM + "#dash"); assert.ok(w.un()[0].includes("답할 문의\n" + ADM + "#inbox/" + id)); assert.match(w.un()[0], /https:\/\/ur-team\.com\/api\/lq\?\S+a=ans\S*&t=[\w-]{40,}\n/, "한 번 누르기 주소는 그대로");
  const n = w.sent.length; T += 6e5; for (const i of [1, 2, 3]) g.mk("thread-9" + i, [cust({ from: `"${"긴이름".repeat(26)}" <c${i}@example.com>`, subject: "견적 문의 " + "가나다라".repeat(12), at: T - 60e3 })]); await g.run("scan");
  const s = w.sent[n]; assert.match(s, /^💬 새 메일 문의 3건\n· [^]*\n목록 보기\nhttps:\/\/ur-team\.com\/admin\/#inbox\/need$/); assert.ok(s.length < 400);
  assert.equal((await (await own(w, "POST", "/api/admin/alert")).json()).ok, true); assert.equal(end(w.sent.at(-1)), ADM + "#set/alert");
  for (const x of w.tg) { assert.deepEqual(x.link_preview_options, { is_disabled: true }); assert.ok(!/https?:/.test(x.text), "글에는 주소가 없다"); assert.equal(x.reply_markup.inline_keyboard.at(-1).length, 1); assert.deepEqual(x.entities.map((e) => x.text.substr(e.offset, e.length)), x.text.split("\n").filter((l, i) => !i || l.startsWith("■ ")), "제목과 소제목만 굵게"); }
});
test("아침 정리: 답 없는 손님은 이름만, 같은 손님은 한 분으로, 이미 알린 분은 다시 적지 않는다", async () => {
  const w = setup(); Object.assign(w.env, { ALIGO_API_KEY: "k", ALIGO_USER_ID: "u", ALIGO_SENDER: "0212345678", ALERT_PHONE: "0212345678" });
  const put = (i, o) => w.m.set(`lead:2026121010000${i}-aaaaa${i}`, JSON.stringify({ status: "quoted", at: T - 9 * DAY, quotedAt: T - 5 * DAY, name: "손님" + i, no: "1210-000" + i, ...o })), run = () => w.call("/api/sub/renew", {}, { "x-cron-key": "cron" });
  for (let i = 0; i < 6; i++) put(i, {}); put(6, { name: "혜지", email: "H@example.com" }); put(7, { name: "혜지", email: "h@example.com", phone: "010-2222-3333" }); put(8, { name: "손님0" });
  await run(); await run(); const all = () => w.tg.filter((x) => x.text.includes("연락해 볼 손님")), s = all()[0].text; assert.equal(all().length, 1, "하루 한 통");
  assert.match(s, /^📋 아침 정리 12월 22일\n\n■ 연락해 볼 손님 8명\n/, "혜지 두 건은 한 분, 이름만 같은 손님0 은 따로"); assert.ok(!/https?:|api\/lq/.test(s)); assert.ok(s.length < 250, s);
  assert.deepEqual(all()[0].reply_markup.inline_keyboard[0][0], { text: "연락할 손님", url: ADM + "#inbox/stale" }); const m = w.sms.find((x) => x.includes("연락해 볼 손님")); assert.match(m, /^\[유어팀\] 아침 정리/, "문자에는 그림 글자를 넣지 않는다"); assert.equal(end(m), ADM + "#dash");
  T += DAY; await run(); assert.equal(all().length, 1, "새로 조용해진 분이 없으면 적지 않는다");
  put(9, { name: "새손님", quotedAt: T - 4 * DAY }); T += DAY; await run(); assert.equal(all().length, 2); assert.match(all()[1].text, /연락해 볼 손님 1명\n[^]*새손님/);
});
const jserr = (w, t) => w.raw(`/api/t?e=jserr&p=/3d-tools/x/&w=${encodeURIComponent(t)}`, "");
test("급하지 않은 알림은 바로 울리지 않고 아침 정리 한 통에 모이며, 보낸 뒤에는 비운다. 같은 화면 오류는 7일에 한 번만", async () => {
  const w = setup(), later = () => [...w.m.keys()].filter((k) => k.startsWith("later:")).length, brief = () => w.tg.filter((x) => x.text.startsWith("📋"));
  await jserr(w, "a.js:1 boom"); assert.equal(w.tg.length, 0, "바로 울리지 않는다"); assert.equal(later(), 1);
  w.m.delete("alert:jserr"); await jserr(w, "a.js:1 boom"); assert.equal(later(), 1); T += 1e3; await jserr(w, "b.js:2 other"); assert.equal(later(), 2);
  w.m.set("later:1-shop", JSON.stringify({ t: "쇼핑몰 새 후기 ★5", to: "shop/review" })); const f = globalThis.fetch; globalThis.fetch = async (u, i) => (String(u).includes("api.telegram.org") ? new Response("", { status: 500 }) : f(u, i));
  await w.cron(); globalThis.fetch = f; assert.equal(brief().length, 0); assert.equal(later(), 3, "못 보냈으면 남겨 둔다"); await w.cron();
  assert.equal(brief().length, 1); assert.match(brief()[0].text, /■ 쇼핑몰\n· 쇼핑몰 새 후기 ★5\n\n■ 사이트 · 자동 작업\n· .*boom\n· .*other$/); assert.equal(later(), 0); assert.deepEqual(brief()[0].reply_markup.inline_keyboard[0].map((b) => b.url), [ADM + "#shop/review", ADM + "#stats"]);
  T += DAY; await w.cron(); assert.equal(brief().length, 1, "모인 것도 할 일도 없으면 조용");
  w.m.set("later:" + T + "-x", JSON.stringify({ t: "재고 부족", to: "shop/goods" })); const j = await (await own(w, "POST", "/api/admin/alert?brief=1")).json(); assert.ok(j.ok); assert.equal(brief().length, 2); assert.equal(later(), 1, "미리 보기는 지우지 않는다");
  assert.equal((await own(w, "POST", "/api/admin/alert?brief=1", undefined, false)).status === 200, false);
});
test("밤 10시부터 아침 8시까지는 소리 없이 보낸다", async () => {
  const w = setup(), at = async (iso) => { T = Date.parse(iso); await own(w, "POST", "/api/admin/alert"); return w.tg.at(-1).disable_notification; };
  assert.equal(await at("2026-12-22T12:59:00Z"), undefined); assert.equal(await at("2026-12-22T13:00:00Z"), true); assert.equal(await at("2026-12-22T22:59:00Z"), true); assert.equal(await at("2026-12-22T23:00:00Z"), undefined);
});
test("텔레그램이 단추를 받지 않으면 글과 주소로 다시 보낸다", async () => {
  const w = setup(), f = globalThis.fetch; globalThis.fetch = async (u, i) => (String(u).includes("api.telegram.org") && JSON.parse(i.body).reply_markup ? new Response("", { status: 400 }) : f(u, i));
  await own(w, "POST", "/api/admin/alert"); globalThis.fetch = f; assert.equal(w.tg.length, 1); assert.equal(end(w.tg[0].text), ADM + "#set/alert");
});
test("바로 울리는 알림은 모두 종류 표시로 시작하고 열 화면이 있다 (나머지는 ownerLater)", () => {
  const src = readFileSync(new URL("_worker.js", st), "utf8"), bare = [...src.matchAll(/ownerAlert\(env, (?:q\w* \? )?[`"](?!💬 |💳 |🚨 |📋 |📊 |알림 시험)([^`"]{0,30})/g)].map((m) => m[1]); assert.deepEqual(bare, []);
});
test("서버가 알림에 쓰는 '자세히' 말은 모두 관리자 화면이 안다", () => {
  const src = readFileSync(new URL("_worker.js", st), "utf8"), go = Function("return " + readFileSync(new URL("admin/index.html", st), "utf8").match(/const GO_SUB = (\{[\s\S]*?\});\n/)[1])();
  const used = [...src.matchAll(/"(inbox|quote|subs|tax|shop|set)\/([a-z0-9]+)"/g)]; assert.ok(used.length > 25); for (const [, k, x] of used) assert.ok(go[k] && go[k][x], `${k}/${x}`);
});
test("로그인한 뒤에는 정해 둔 관리자 화면으로만 되돌아간다", async () => {
  const w = setup(), salt = "ab".repeat(16), d = pbkdf2Sync("pw-test", Buffer.from(salt, "hex"), 100000, 32, "sha256"); w.m.set("admin:cred", JSON.stringify({ salt, verify: createHash("sha256").update(d).digest("hex") }));
  const id = readFileSync(new URL("_worker.js", st), "utf8").match(/const ADMIN_ID = "(\w+)"/)[1], go = (path, form) => worker.fetch(new Request("https://ur-team.com" + path, form ? { method: "POST", body: new URLSearchParams(form), headers: { origin: "https://ur-team.com" } } : {}), w.env, { waitUntil() {}, passThroughOnException() {} });
  const to = async (next) => (await go("/admin/login", { id, pw: "pw-test", next })).headers.get("location");
  const mk = await (await go("/admin/mk/")).text(), home = await (await go("/admin/")).text(); assert.match(mk, /name="next" value="\/admin\/mk\/"/); assert.match(home, /adm-go/); assert.ok(!home.includes('name="next"'));
  assert.equal(await to(""), "/admin/"); assert.equal(await to("/admin/mk/"), "/admin/mk/"); for (const bad of ["https://evil.example/", "//evil.example", "/admin/mk/../../x", "/admin/logout"]) assert.equal(await to(bad), "/admin/");
  const no = await go("/admin/login", { id, pw: "x", next: "/admin/mk/" }); assert.equal(no.status, 401); assert.match(await no.text(), /value="\/admin\/mk\/"/);
});
test.after(() => { Date.now = realNow; });
test("답장 초안: 쇼핑몰 배송, 반품 안내는 쇼핑몰 문의에만 들어간다", async () => {
  const w = setup(), put = (id, L) => w.m.set("lead:" + id, JSON.stringify({ status: "new", at: T, name: "예시", phone: "01000000000", ...L }));
  put("web-mkt001", { funnel: "mail", message: "[메일 문의] 온라인 마케팅 견적\n중간에 그만두면 환불이 되나요? 언제 시작하나요? 부품 회사입니다" });
  put("web-3dp001", { page: "/3d-printing/", message: "STL 파일로 3개 출력하면 가격이 얼마고 언제 받을 수 있나요? 환불도 되나요?" });
  put("web-shop01", { page: "/shop/adeuk/", message: "[쇼핑몰] 반품하고 싶어요. 배송비는 누가 내나요?" });
  put("web-shop02", { page: "/contact/", message: "아득 키트를 샀는데 부품이 부러졌어요. 교환되나요?" });
  const rows = (await (await own(w, "GET", "/api/admin/leads")).json()).rows, d = (id) => rows.find((l) => l.id === id).draft;
  assert.deepEqual(d("web-mkt001").hit, []); assert.doesNotMatch(d("web-mkt001").t, /반품|배송|주문 조회/);
  assert.deepEqual(d("web-3dp001").hit, ["ship", "price3d"]); assert.match(d("web-3dp001").t, /3D 파일이 있으면/); assert.doesNotMatch(d("web-3dp001").t, /반품|주문 조회/); // 파일 안내는 견적 안내 안에 한 번만 (2026-12-31)
  assert.ok(d("web-shop01").hit.includes("return") && d("web-shop01").hit.includes("fee")); assert.ok(d("web-shop02").hit.includes("return"));
});
// ── 손님이 메일에 붙인 파일 (7판) ──
const pngOf = (g, n, size) => ({ ...g.blob(n, size), getBytes: () => { const b = new Uint8Array(size); b.set([0x89, 0x50, 0x4e, 0x47]); return b; } });
const ATT = "/api/admin/leadmailatt", state = async (w, id) => (await (await own(w, "GET", "/api/admin/leads?q=" + id)).json()).att, show = (w, id, n, x = "&show=1") => own(w, "GET", `/api/admin/lead-file?id=${id}&n=${n}${x}`);
test("메일 첨부: 손님이 붙인 파일만 1분 안에 옮겨 오고, 우리와 업체가 붙인 파일은 오지 않으며, 다시 답하며 붙인 것도 온다", async () => {
  const w = setup(), g = gmail(w); const t = g.mk("thread-f1", [cust({ id: "msg-f1", files: [pngOf(g, "사진.png", 900), g.blob("서명.png", 50, true), g.blob("도면.stl", 500), g.blob("설치.exe", 500), g.blob("영상.mp4", 30 * 1048576)] }),
    sentTo(V.to, { at: T - 60e3, body: "업체께 전달", files: [g.blob("우리비밀.pdf", 100)] }), { from: V.name, to: ME, at: T - 30e3, body: "업체 답", files: [g.blob("업체비밀.pdf", 100)], id: "msg-v1" }]);
  g.mk("thread-f2", [{ from: "친구 <friend@example.com>", at: T - 60e3, subject: "안녕", body: "주말에 보자", files: [g.blob("개인사진.jpg", 100)] }]);
  await g.run("setup"); const L = () => w.leads().find((l) => l.funnel === "mail"), id = L().id;
  assert.deepEqual(L().mail.att.map((a) => [a.n, a.name]), [[51, "사진.png"], [52, "도면.stl"], [53, "설치.exe"], [54, "영상.mp4"]]); assert.equal((await state(w, id)).wait, true);
  T += 6e4; await g.run("outbox"); const st1 = await state(w, id); assert.deepEqual(Object.keys(st1.f), ["51", "52"]); assert.equal(st1.wait, false); assert.equal(g.out.length, 0, "메일은 나가지 않는다");
  const pic = await show(w, id, 51); assert.equal(pic.headers.get("content-type"), "image/png"); assert.match(pic.headers.get("content-disposition"), /^inline/); assert.equal(pic.headers.get("x-content-type-options"), "nosniff"); assert.equal((await pic.arrayBuffer()).byteLength, 900);
  const stl = await show(w, id, 52); assert.equal(stl.headers.get("content-type"), "application/octet-stream"); assert.match(stl.headers.get("content-disposition"), /^attachment/); assert.equal((await show(w, id, 53)).status, 404);
  assert.equal((await worker.fetch(new Request(`https://ur-team.com/api/admin/lead-file?id=${id}&n=51`), w.env, {})).status, 401, "로그인하지 않으면 열 수 없다");
  assert.ok(![...w.m.values()].some((v) => /우리비밀|업체비밀|개인사진/.test(String(v))));
  T += 6e5; t.ms.push(cust({ id: "msg-f9", at: T, body: "추가 파일입니다", files: [g.blob("추가.pdf", 70)] })); T += 6e5; await g.run("scan"); T += 6e4; await g.run("outbox"); assert.equal(L().mail.att.length, 5); assert.ok((await state(w, id)).f[55]);
  const p = w.stat.puts; T += 6e5; await g.run("scan"); T += 6e4; await g.run("outbox"); assert.equal(w.stat.puts, p, "달라진 게 없으면 저장하지 않는다");
  await own(w, "DELETE", "/api/admin/leads", { id }); assert.ok(![...w.m.keys()].some((k) => k.startsWith("leadfile:" + id) || k === "mailead:a:" + id), "문의를 지우면 파일도 지운다");
});
test("메일 글 속에 붙여 넣은 그림도 온다. 작은 서명 그림, 우리 서명, 답장에 딸려 온 같은 그림은 빼고", async () => {
  const w = setup(), g = gmail(w), pic = (n, s) => ({ ...pngOf(g, n, s), inl: true }), KB = 1024;
  const t = g.mk("thread-p1", [cust({ id: "msg-p1", files: [g.blob("도면.stl", 500), pic("logo.png", 3 * KB), pic("image001.png", 60 * KB)] }), sentTo("lead@example.com", { at: T - 60e3, body: "답", files: [pic("우리서명.png", 40 * KB)] })]);
  await g.run("setup"); const L = () => w.leads().find((l) => l.funnel === "mail"), id = L().id; assert.deepEqual(L().mail.att.map((a) => [a.name, a.k]), [["도면.stl", "msg-p1.0"], ["image001.png", "msg-p1.51"]]);
  T += 6e4; await g.run("outbox"); const r = await show(w, id, 52); assert.equal(r.headers.get("content-type"), "image/png"); assert.equal((await r.arrayBuffer()).byteLength, 60 * KB);
  T += 6e5; t.ms.push(cust({ id: "msg-p2", at: T, body: "추가", files: [pic("image001.png", 60 * KB), pic("우리서명.png", 40 * KB), pic("새그림.jpg", 90 * KB)] })); T += 6e5; await g.run("scan"); assert.deepEqual(L().mail.att.map((a) => a.name), ["도면.stl", "image001.png", "새그림.jpg"]);
});
test("메일 첨부: 문의에 적히지 않은 파일과 틀린 열쇠는 받지 않고, 스팸함 메일의 파일은 옮기지 않는다", async () => {
  const w = setup(), g = gmail(w); g.mk("thread-g1", [cust({ id: "msg-g1", files: [g.blob("a.pdf", 10)] })]); await g.run("setup"); const id = w.leads()[0].id, H = { authorization: "Bearer " + KEY }, put = (q, h = H, size = 10) => w.raw("/api/lead/mail/file?" + q, new Uint8Array(size), { ...h, "content-length": String(size) }).then((r) => r.status);
  assert.equal(await put(`id=${id}&n=51&k=msg-g1.0`, { authorization: "Bearer " + "z".repeat(40) }, 400), 401); assert.equal(await put(`id=${id}&n=51&k=msg-g1.1`), 404); assert.equal(await put(`id=${id}&n=1&k=msg-g1.0`), 404); assert.equal(await put(`id=../x&n=51&k=msg-g1.0`), 404); assert.equal(await put(`id=${id}&n=51&k=msg-g1.0`), 200);
  const l = w.leads()[0]; l.mail.spam = 1; w.m.set("lead:" + id, JSON.stringify(l)); assert.equal(await put(`id=${id}&n=51&k=msg-g1.0`), 404); assert.equal((await (await own(w, "POST", ATT, { id })).json()).error, "spam");
});
test("메일 첨부: 7판으로 바꾸면 예전 문의의 첨부 이름을 한 번 채우고, 오래된 문의의 파일은 눌렀을 때만 가져온다", async () => {
  const w = setup(), g = gmail(w); g.mk("thread-h1", [cust({ id: "msg-h1", files: [g.blob("새것.pdf", 10)] })]); g.mk("thread-h2", [cust({ id: "msg-h2", from: "old@example.com", at: T - 10 * DAY, files: [g.blob("끝난것.pdf", 10)] })]); await g.run("setup");
  for (const l of w.leads()) { const { id, ...L } = l; delete L.mail.att; if (L.email === "old@example.com") L.status = "done"; w.m.set("lead:" + id, JSON.stringify(L)); w.m.delete("mailead:g:" + id); } g.props.delete("outPic"); const up = w.leads().map((l) => l.updatedAt);
  T += 6e5; await g.run("scan"); assert.equal(g.props.get("outPic"), "done"); assert.deepEqual(w.leads().map((l) => l.updatedAt), up); T += 6e4; await g.run("outbox"); const old = w.leads().find((l) => l.status === "done"), nw = w.leads().find((l) => l.status !== "done");
  assert.equal(old.mail.att[0].name, "끝난것.pdf"); assert.ok((await state(w, nw.id)).f[51]); assert.deepEqual((await state(w, old.id)).f, {});
  T += 6e4; assert.ok((await (await own(w, "POST", ATT, { id: old.id })).json()).ok); assert.equal((await state(w, old.id)).wait, true); await g.run("outbox"); assert.ok((await state(w, old.id)).f[51]);
  const c = JSON.parse(w.m.get("mailead:cfg")); c.v = 6; w.m.set("mailead:cfg", JSON.stringify(c)); assert.equal((await (await own(w, "POST", ATT, { id: old.id })).json()).error, "oldscript");
});
test("파일 바로 열기: 이름을 속여도 웹 페이지와 SVG 는 내려받기만 되고, 글은 한글이 깨지지 않게 연다", async () => {
  const w = setup(), id = "20261222100000-cccccc", put = async (n, name, body) => w.env.ADMIN.put(`leadfile:${id}-${n}`, body instanceof ArrayBuffer ? body : new TextEncoder().encode(body).buffer, { metadata: { name, type: "image/png" } }); w.m.set("lead:" + id, JSON.stringify({ status: "new", at: T, name: "가" }));
  await put(2, "가짜.png", "<html><script>1</script>"); await put(3, "그림.svg", "<svg onload=1>"); await put(4, "글.txt", "안녕하세요"); await put(5, "옛글.csv", new Uint8Array([0xb0, 0xa1, 0x2c, 0x31]).buffer); await put(6, "견적.pdf", "%PDF-1.7 x");
  for (const n of [2, 3]) { const r = await show(w, id, n); assert.equal(r.headers.get("content-type"), "application/octet-stream"); assert.match(r.headers.get("content-disposition"), /^attachment/); }
  const t = await show(w, id, 4); assert.match(t.headers.get("content-type"), /^text\/plain/); assert.match(t.headers.get("content-security-policy"), /sandbox/); assert.equal(await t.text(), "안녕하세요"); assert.equal(await (await show(w, id, 5)).text(), "가,1"); assert.equal((await show(w, id, 6)).headers.get("content-type"), "application/pdf"); assert.equal((await show(w, id, 6, "")).headers.get("content-type"), "application/octet-stream");
});
test("문의 종류를 직접 고르면 그대로 남고, 엉뚱한 값은 지워진다", async () => {
  const w = setup(), id = "20261222100000-dddddd"; w.m.set("lead:" + id, JSON.stringify({ status: "new", at: T, name: "가", message: "3D프린팅 문의" }));
  assert.equal((await admin(w, { id, cat: "mkt" })).lead.cat, "mkt"); assert.equal((await admin(w, { id, status: "quoted" })).lead.cat, "mkt"); assert.equal((await admin(w, { id, cat: "<b>" })).lead.cat, undefined);
});

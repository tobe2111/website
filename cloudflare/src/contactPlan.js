// 오늘 연락할 고객: 고객 한 명에게 할 말을 카톡 한 통으로 모은다 (모든 매체 한눈에 맨 위).
// 멈춤 · 충전 · 심사 · 전화 건수 · 마진율 · 추적 코드 문구가 화면마다 흩어져, 한 고객에게 여러 번 보내게 되던 것을 막는다.
// 답장으로 온 숫자(전화 건수 · 마진율)도 같은 줄에서 넣는다. 보내는 것은 사람이 한다.
import * as A from "./ads.js";
import * as D from "./db.js";
import * as G from "./googleAds.js";
import * as M from "./metaAds.js";
import { back, json } from "./http.js";
import { esc, KAKAO_CHAT, callName, chargeWords, haltWords, reviewWhat } from "./util.js";
import { askedLine } from "./adsPages.js";
import { callSpan, sameOrigin } from "./gadsPages.js";
import { shareTokens } from "./mediaShare.js";
import { restMap, setRest, dropRest, restForm } from "./adsRest.js";
import { sentMap, markSent, sentState, sentWords, sentAttrs, WAIT, WAIT_HOT } from "./contactSent.js";

const MARGIN_ASK = "1만 원어치 팔면 원가 · 배송비 · 수수료를 빼고 얼마쯤 남으시나요? 알려 주시면 매출이 아니라 '실제로 남는 돈' 기준으로 광고를 봐 드립니다.";
const MEDIA = { google: "구글", meta: "메타(인스타그램 · 페이스북)" }, SHORT = { naver: "네이버", google: "구글", meta: "메타" };
const won = (n) => `${Math.round(Number(n) || 0).toLocaleString("ko-KR")}원`;
export const MAX_ASKS = 3;      // 한 번에 부탁이 많으면 답이 오지 않는다. 나머지는 다음 연락에

// 부탁 한 가지: {k 짧은 이름, hot 급한지, text 고객에게 할 말}
export function asksOf(c, { win = null, urgent = null, months = null } = {}) {
  const out = [], u = urgent || {}, stop = win && win.stopped, bal = u.balance, cause = u.stopped && u.stopped.cause;
  const low = bal && !stop, gone = low ? Number(bal.stoppedDays) || 0 : 0;
  if (stop || gone) {
    const why = cause === "balance" || gone ? "광고 충전금(비즈머니)이 거의 남지 않아 멈춘 것으로 보입니다. 충전하시면 다시 나갑니다."
      : cause === "charged" ? "충전하신 것은 확인했습니다. 그런데도 나가지 않으니, 꺼 둔 캠페인이 있는지 확인해 주세요."
      : cause === "off" ? "켜져 있는 광고가 하나도 없습니다." : "충전금(비즈머니)이 떨어졌거나 광고가 꺼진 것일 수 있습니다.";
    const lost = haltWords(stop ? A.haltFacts(win, u.stopped, u.cpc) : { dayCost: bal.avgCost, cpc: u.cpc, charge: true });
    out.push({ k: `광고 ${stop || gone}일째 멈춤`, hot: true, rest: "naver", text: `네이버 광고가 ${stop || gone}일째 나가지 않고 있습니다. ${why}${lost ? ` ${lost}` : ""} 일부러 멈추신 거라면 그렇다고만 알려 주세요.` });
  } else if (low) {
    const w = chargeWords(bal);
    out.push({ k: w.k, hot: true, text: `광고 충전금(비즈머니)이 ${w.empty ? "거의 남지 않아" : `${won(bal.bizmoney)} 남아`} ${w.when}. 네이버 광고시스템 오른쪽 위 '비즈머니'에서 충전해 주세요.${w.much ? ` ${w.much}` : ""} 이미 충전하셨다면 넘기셔도 됩니다.` });
  }
  const what = reviewWhat(u.review);
  if (u.review) out.push({ k: "심사 반려", hot: true, text: `네이버 심사에서 반려되어 나가지 않는 광고가 있습니다${what ? `: ${what}` : ""}. 네이버 광고시스템에서 '반려 사유'를 캡처해 보내 주시면 고치는 방법을 알려 드리겠습니다.` });
  const hv = stop || gone ? null : A.heavyTerms(c.name || c.naver_name, u.terms, u.week);      // 멈춘 고객에게는 다시 켜는 것이 먼저
  if (hv) out.push({ k: "검색어 확인", text: `최근 7일 광고비의 약 ${Math.round(hv.share * 100)}%(${won(hv.cost)})가 ${hv.terms.map((t) => `'${t}'`).join(", ")}${hv.terms.length > 1 ? " 같은 말을" : (hv.terms[0].charCodeAt(hv.terms[0].length - 1) - 0xAC00) % 28 > 0 ? "을" : "를"} 검색한 분께 나갔습니다. 등록한 키워드는 아니고, 네이버가 비슷한 말까지 넓혀 보여 준 것입니다. 이렇게 찾아오는 분이 실제 손님이 될 만한가요? 아니라면 그 검색어는 막아 광고비를 아껴 드리겠습니다.` });
  const live = c.last_at && Number(c.last_cost) > 0, st = live ? A.trackState(c).key : "";
  if (st === "platform" && months) {
    const o = months.open.find((x) => x.done && !x.saved) || (months.open.some((x) => x.saved) ? null : months.open[0]);
    if (o && !(o.idle >= A.CALL_IDLE)) out.push({ k: "전화 건수", calls: o, text: `${callSpan(o)} 전화 · 예약이 모두 몇 건쯤이었나요? 숫자만 알려 주시면 1건에 광고비가 얼마 들었는지 계산해 드립니다. 정확하지 않아도 괜찮습니다.` });
  }
  // 마진율은 매출이 잡혀야 쓸모가 있다. 안 잡히는 고객에게 먼저 묻지 않는다
  if (st === "ok" && Number(c.last_sales) > 0 && !c.margin_confirmed && !c.margin_unknown) out.push({ k: "마진율", margin: "naver", text: MARGIN_ASK });
  if (st === "install") out.push({ k: "추적 코드", text: "광고를 보고 온 손님이 실제로 주문 · 문의했는지 아직 셀 수 없습니다. 홈페이지를 만든 업체에 이 안내를 보내 주세요: https://ads.ur-team.com/ads/guide/tracking" });
  return out;
}
// 리포트를 한 번도 안 연 고객: 링크가 무엇인지 모르면 누르지 않으므로, 무엇을 볼 수 있는지 한 번 소개한다
export const neverSeen = (c) => !c.kind && c.view_count !== undefined && !Number(c.view_count) && !!c.last_at;
const INTRO = "리포트 첫 안내", INTRO_AGAIN = 3;      // 소개를 보낸 뒤 이만큼(일)은 다시 권하지 않는다
export function introAsk(c, clicks = 0, now = Date.now()) {
  if (!neverSeen(c) || !(Number(c.last_cost) > 0)) return null;
  if (c.asked_at && now - Date.parse(c.asked_at) < INTRO_AGAIN * 86400000) return null;
  return { k: INTRO, text: `네이버 광고를 매일 아침 살펴본 리포트를 만들어 두었습니다. 최근 28일 동안 광고비 ${won(c.last_cost)}${clicks > 0 ? `으로 광고가 ${Math.round(clicks).toLocaleString("ko-KR")}번 눌렸습니다` : "을 쓰셨습니다"}. 어떤 검색어에 돈이 나갔는지, 지금 무엇을 바꾸면 좋은지 보실 수 있습니다.` };
}
const QUIET_COST = 100000;      // 광고비가 적으면 한 건도 없는 것이 이상하지 않다
// 구글 · 메타 칸(channelRows 의 cell)에서 물어볼 것
export function mediaAsks(kind, cell) {
  if (!cell || !cell.ai) return [];
  const m = MEDIA[kind], s = SHORT[kind], al = cell.alert, out = [];
  if (al && al.type === "stopped") {
    const n = al.days > 1 ? `${al.days}일째 나가지 않고 있습니다` : "어제 나가지 않았습니다";
    out.push({ k: al.days > 1 ? `${s} 광고 ${al.days}일째 멈춤` : `${s} 광고 멈춤`, hot: true, rest: kind, text: `${m} 광고가 ${n}. ${al.why ? `${s}에서 확인되는 까닭은 '${al.why}'입니다. ` : "결제 수단에 문제가 있거나 광고가 꺼진 것일 수 있습니다. "}일부러 멈추신 거라면 그렇다고만 알려 주세요.` });
  }
  if (!(cell.cost > 0)) return out;
  if (cell.why === "마진 확인 전") out.push({ k: "마진율", margin: kind, text: MARGIN_ASK });
  if (cell.silent && !cell.counted) out.push({ k: `${s} 태그 확인`, text: `${s} 광고를 누른 횟수는 ${Math.round(cell.silent).toLocaleString("ko-KR")}번인데, 홈페이지를 본 기록이 0건입니다. 홈페이지에 구글 태그(방문 · 신청을 세는 코드)가 빠져 있는 것으로 보입니다. 홈페이지를 관리하시는 분의 연락처와, 최근 한 달 동안 들어온 신청 · 주문이 몇 건쯤이었는지 알려 주세요.` });
  else if (!cell.tracked && !cell.counted && cell.cost >= QUIET_COST) out.push({ k: `${s} 성과 확인`, text: `${m} 광고를 보고 온 손님의 신청 · 구매가 광고 계정에 한 건도 잡히지 않습니다. 최근 한 달 동안 홈페이지로 들어온 신청 · 주문이 몇 건쯤이었는지, 홈페이지를 관리하시는 분이 계신지 알려 주세요. 실제로 있었다면 세는 장치부터 점검하겠습니다.` });
  return out;
}
export function contactText(c, asks, link = "") {
  const list = asks.slice(0, MAX_ASKS), head = `[유어팀 광고 리포트] ${callName(c.pub || c.name, c.kind ? "담당자님" : "사장님")}, `;
  return `${head}${list.length > 1 ? `${list.length}가지만 확인 부탁드립니다.\n\n${list.map((a, i) => `${i + 1}) ${a.text}`).join("\n\n")}` : list[0].text}

${list.every((a) => a.k === INTRO) ? "궁금한 점은 이 메시지에 답장 주세요." : "이 메시지에 답장 주시면 됩니다."}${link ? `\n\n${neverSeen(c) ? "우리 가게 광고 리포트입니다. 로그인 없이 누르면 바로 열리고, 매일 아침 새로 바뀝니다" : "리포트 보기"}: ${link}` : ""}\n\n카카오톡 채팅: ${KAKAO_CHAT}`;
}
const contactKey = (c) => (c.kind ? `${c.kind[0]}${c.id}` : `n${c.customer_id}`);
// 이 고객의 기록이 있을 수 있는 열쇠: 네이버 고객이면 묶인 구글 · 메타 계정까지
const linkedKeys = (c) => [contactKey(c), ...(c.kind ? [] : [c.google_customer_id && `g${G.digits(c.google_customer_id)}`, c.meta_account_id && `m${M.digits(c.meta_account_id)}`].filter(Boolean))];
export async function contactList(db, clients, now = Date.now(), chan = []) {
  const [wins, urgent, clicks] = await Promise.all([A.costWindows(db).catch(() => new Map()), A.urgentOf(db, now).catch(() => new Map()),
    D.all(db, "SELECT customer_id AS id, CASE WHEN json_valid(json) THEN json_extract(json,'$.totals.clk') END AS n FROM ads_reports").then((l) => new Map(l.map((x) => [String(x.id), Number(x.n) || 0]))).catch(() => new Map())]);
  A.dropResumed(wins, urgent);
  const resting = dropRest(await restMap(db), wins, urgent), share = await shareTokens(db);
  const rows = await Promise.all(clients.map(async (c) => {
    const id = String(c.customer_id), plat = c.last_at && Number(c.last_cost) > 0 && A.trackState(c, now).key === "platform";
    const asks = resting.has(id) ? [] : asksOf(c, { win: wins.get(c.customer_id), urgent: urgent.get(id), months: plat ? await A.callMonths(db, id, now).catch(() => null) : null });
    const r = chan.find((x) => String(x.client || "") === id);
    if (r) for (const k of ["google", "meta"]) for (const a of mediaAsks(k, r[k])) if (!a.margin || !asks.some((x) => x.margin)) asks.push(a);
    if (!asks.length && !resting.has(id)) { const intro = introAsk(c, clicks.get(id), now); if (intro) asks.push(intro); }      // 다른 할 말이 있으면 그 문구의 링크 줄이 소개를 겸함
    asks.sort((a, b) => (b.hot ? 1 : 0) - (a.hot ? 1 : 0));      // 급한 말이 앞에 (셋까지만 보내므로)
    return asks.length ? { c, asks, cost: r ? r.cost : Number(c.last_cost) || 0 } : null;
  }));
  // 네이버 고객에 묶이지 않은 구글 · 메타 계정
  for (const r of chan) if (r.unlinked) {
    const kind = r.unlinked.kind, asks = mediaAsks(kind, r[kind]);
    if (asks.length) rows.push({ c: { kind, id: r.unlinked.id, name: r.name, pub: r.unlinked.pub || "", link: r[kind].link, share: share.get(`${kind[0]}${r.unlinked.id}`) || "" }, asks, cost: r.cost });
  }
  const hot = (x) => (x.asks.some((a) => a.hot) ? 1 : 0);
  const sent = await sentMap(db);
  for (const x of rows) if (x) x.sent = sentState(Object.assign({}, ...linkedKeys(x.c).map((k) => sent[k])), x.asks, now);
  return rows.filter(Boolean).sort((a, b) => hot(b) - hot(a) || b.cost - a.cost);
}
// 답장으로 온 숫자를 넣는 칸. 마진율은 물어본 매체(kind)에, 네이버면 같은 업체로 묶인 구글 · 메타에도 함께
function answerForm(a, kind, c, name, csrf) {
  if (!a.calls && !a.margin) return "";
  const id = c.kind ? c.id : c.customer_id;
  return `<form method="post" action="/super/channels/answer" class="ads-margin-form"><input type="hidden" name="_csrf" value="${esc(csrf)}" /><input type="hidden" name="kind" value="${kind}" />
    <input type="hidden" name="${c.kind ? "account" : "client"}" value="${esc(id)}" />${a.calls ? `<input type="hidden" name="month" value="${esc(a.calls.month)}" />` : ""}
    <label class="ads-small" style="align-items:center">${a.calls ? `${Number(a.calls.month.slice(5))}월 전화 · 예약` : "마진율"} <input name="${a.calls ? "calls" : "margin"}" inputmode="decimal" maxlength="7" required placeholder="${a.calls ? "예: 12" : "예: 35"}" aria-label="${esc(name)} ${a.calls ? "전화 · 예약 건수" : "마진율"}" /> ${a.calls ? "건" : "%"}</label><button class="btn btn-ghost btn-xs">저장</button></form>`;
}
const TO = "/super/channels#contact";
export async function superContactAnswer(ctx) {
  const { db, form: f } = ctx;
  if (!sameOrigin(ctx)) return back(TO, "다른 사이트에서 보낸 요청은 받지 않습니다.", true);
  const kind = String(f.get("kind") || ""), dig = (v) => String(v || "").replace(/\D/g, "");
  const c = dig(f.get("client")) ? await A.getClient(db, dig(f.get("client"))) : null, gid = G.digits(c ? c.google_customer_id || "" : f.get("account") || ""), mid = M.digits(c ? c.meta_account_id || "" : f.get("account") || "");
  const g = kind === "google" || (c && kind === "naver" && gid) ? (await G.listAccounts(db)).find((a) => G.digits(a.customer_id) === gid) : null;
  const m = kind === "meta" || (c && kind === "naver" && mid) ? await M.getAccount(db, mid) : null;
  const own = { naver: c, google: g, meta: m }[kind];
  if (!own) return back(TO, "고객을 찾지 못했습니다. 새로고침한 뒤 다시 해 주세요.", true);
  const name = (c && c.name) || own.name || "고객";
  const log = (detail) => D.logAudit(db, { associationId: null, userId: ctx.user && ctx.user.id, actorName: (ctx.user && ctx.user.name) || "", action: "ads.contact.answer", detail }).catch(() => {});
  if (f.get("calls") != null) {
    if (kind !== "naver") return back(TO, "전화 건수는 네이버 고객만 넣습니다.", true);
    if (!String(f.get("calls")).trim()) return back(TO, "건수를 숫자로 넣어 주세요.", true);
    const r = await A.saveCalls(db, c.customer_id, f.get("month"), f.get("calls"));
    if (r.error) return back(TO, r.error, true);
    await log(`고객번호 ${c.customer_id} · ${f.get("month")} 전화 ${r.n}건`);
    return back(TO, `${name}: 전화 · 예약 ${r.n}건으로 저장했습니다. '구매 추적 점검'에서 1건당 광고비를 볼 수 있습니다.`);
  }
  const raw = String(f.get("margin") || "").replace(/[%\s]/g, ""), v = /^\d{1,2}(\.\d+)?$/.test(raw) ? Math.round(Number(raw) * 10) / 10 : 0;
  if (!(v >= 1 && v <= 90)) return back(TO, "마진율은 1~90 사이 숫자로 넣어 주세요. 1만 원에 3,500원이 남으면 35입니다.", true);
  const did = [];
  if (kind === "naver") { await D.run(db, "UPDATE ads_clients SET margin=?, margin_confirmed=1, margin_unknown=0 WHERE customer_id=?", v, c.customer_id); did.push("네이버"); }
  // 네이버 답은 묶인 매체에도 쓰되, 이미 따로 확인해 둔 값은 덮지 않는다
  if (g && (kind === "google" || !Number(g.margin_confirmed))) { await D.run(db, "UPDATE gads_accounts SET margin=?, margin_confirmed=1 WHERE customer_id=?", v, g.customer_id); did.push("구글"); }
  if (m && (kind === "meta" || !Number(m.margin_confirmed))) { await D.run(db, "UPDATE meta_accounts SET margin=?, margin_confirmed=1 WHERE account_id=?", v, m.account_id); did.push("메타"); }
  await log(`${did.join(" · ")} ${c ? c.customer_id : gid || mid} · 마진율 ${v}%`);
  return back(TO, `${name}: 마진율 ${v}%로 저장했습니다 (${did.join(" · ")}). 남은 돈은 다음 아침 분석부터 이 값으로 계산합니다.`);
}
const restKey = (c, kind) => (c.kind ? `${kind[0]}${c.id}` : kind === "naver" ? `n${c.customer_id}` : kind === "google" ? `g${G.digits(c.google_customer_id || "")}` : `m${M.digits(c.meta_account_id || "")}`);
// 열쇠(n · g · m + 번호)의 고객 · 계정. 없으면 null
export const ownerOf = async (db, m) => (!m ? null : m[1] === "n" ? A.getClient(db, m[2]) : m[1] === "g" ? (await G.listAccounts(db)).find((a) => G.digits(a.customer_id) === m[2]) : M.getAccount(db, m[2]));
export const KEY_RE = /^([ngm])(\d{1,20})$/;
const fresh = (db) => D.run(db, "DELETE FROM settings WHERE key='ads_todo_cache'").catch(() => {});      // 콘솔 첫 화면 숫자를 다시 세게
// [카톡 문구 복사]를 누르면: 무엇을 언제 보냈는지 적는다
export async function superAsked(ctx) {
  const { db, form: f } = ctx, m = KEY_RE.exec(String(f.get("key") || "")), own = sameOrigin(ctx) ? await ownerOf(db, m) : null;
  if (!own) return json({ error: "없는 고객입니다." }, 404);
  let kinds = [];
  try { kinds = JSON.parse(f.get("kinds") || "[]"); } catch {}
  await markSent(db, m[1] === "n" ? linkedKeys(own) : m[0], kinds);
  await fresh(db);
  if (m[1] === "n") await D.run(db, "UPDATE ads_clients SET asked_at=? WHERE customer_id=?", new Date().toISOString(), own.customer_id);
  return json({ ok: true });
}
export async function superRest(ctx) {
  const { db, form: f } = ctx, to = f.get("to") === "ads" ? "/super/ads" : "/super/channels", undo = f.get("undo") === "1";
  if (!sameOrigin(ctx)) return back(to, "다른 사이트에서 보낸 요청은 받지 않습니다.", true);
  const m = KEY_RE.exec(String(f.get("key") || "")), id = m && m[2], own = await ownerOf(db, m);
  if (!own) return back(to, "고객을 찾지 못했습니다. 새로고침한 뒤 다시 해 주세요.", true);
  await setRest(db, m[0], !undo);
  await fresh(db);
  await D.logAudit(db, { associationId: null, userId: ctx.user && ctx.user.id, actorName: (ctx.user && ctx.user.name) || "", action: "ads.rest", detail: `${m[0]} ${undo ? "표시 풂" : "쉬는 중"}` }).catch(() => {});
  const who = `${own.name || own.naver_name || id} (${SHORT[{ n: "naver", g: "google", m: "meta" }[m[1]]]})`;
  return back(to, undo ? `${who}: 쉬는 중 표시를 풀었습니다. 광고가 멈춰 있으면 다시 알려 드립니다.` : `${who}: 쉬는 중으로 표시했습니다. 멈춤 알림을 띄우지 않고, 광고가 다시 나가면 저절로 풀립니다.`);
}
const REST_LONG = 30;      // 이만큼(일) 쉬면 잊고 있는 것일 수 있어 한 번 더 묻게
export function restPanel(rows, csrf) {
  const list = rows.flatMap((r) => ["naver", "google", "meta"].filter((k) => r[k] && r[k].resting).map((k) => ({ name: r.name, k, key: r[k].resting, words: r[k].restWords, days: Math.max(0, Math.floor((Date.now() - Date.parse(r[k].restAt)) / 86400000)) })));
  if (!list.length) return "";
  return `<section class="panel" id="rest"><h2 class="panel-title">쉬는 중으로 표시한 광고 <span class="badge badge-muted">${list.length}곳</span></h2>
    <p class="panel-hint">멈춤 · 충전 알림을 띄우지 않습니다. 광고가 다시 나가면 저절로 풀립니다.</p>
    <ul class="ads-todo">${list.map((x) => `<li><div><b>${esc(x.name)}</b> <span class="badge badge-muted">${SHORT[x.k]}</span><span class="ads-sub2">${x.words ? esc(x.words) : x.days ? `표시한 지 ${x.days}일` : "오늘 표시함"}${x.days >= REST_LONG ? `. <b>한 달이 넘었습니다. 다시 하실 계획인지 물어보세요</b>` : ""}</span></div><span style="margin-left:auto">${restForm(x.key, x.name, "표시 풀기", csrf, { undo: true })}</span></li>`).join("")}</ul></section>`;
}
export function contactPanel(rows, origin, csrf) {
  if (!rows.length) return "";
  const todo = rows.filter((x) => !(x.sent && x.sent.waiting)), wait = rows.filter((x) => x.sent && x.sent.waiting), unseen = todo.filter((x) => neverSeen(x.c)).length;
  const li = ({ c, asks, cost, sent }) => {
    const rest = asks.length - MAX_ASKS, key = contactKey(c), id = c.kind ? c.id : c.customer_id, name = c.name || c.naver_name || id;
    return `<li><div><b><a href="${esc(c.kind ? c.link : `/super/ads#c-${id}`)}">${esc(name)}</a></b>
      <span class="ads-sub2">${asks.slice(0, MAX_ASKS).map((a) => (a.hot ? `<b class="ch-loss">${esc(a.k)}</b>` : esc(a.k))).join(" · ")}${rest > 0 ? ` · 외 ${rest}가지는 다음에` : ""} · ${c.kind ? `${SHORT[c.kind]} · ` : ""}최근 28일 광고비 ${won(cost)}</span>
      <span class="ads-sub2" data-asked-line="${esc(key)}">${esc(sent ? sentWords(sent) : c.kind ? "" : askedLine(c).text)}</span>
      ${c.kind ? "" : `${neverSeen(c) ? `<span class="ads-sub2">리포트 본 적 없음</span>` : ""}`}
      ${asks.slice(0, MAX_ASKS).map((a) => answerForm(a, a.margin && a.margin !== "naver" ? a.margin : "naver", c, name, csrf)).join("")}
      ${asks.filter((a) => a.rest).map((a) => restForm(restKey(c, a.rest), name, `${SHORT[a.rest]} 일부러 쉬는 중`, csrf)).join(" ")}</div>
      <button type="button" class="btn btn-ghost btn-xs" style="margin-left:auto" ${sentAttrs(key, asks.slice(0, MAX_ASKS).map((a) => a.k), csrf)} data-copy="${esc(contactText(c, asks, origin && c.token ? `${origin}/ads/r/${c.token}` : origin && c.share ? `${origin}/ads/v/${c.share}` : ""))}">카톡 문구 복사</button></li>`;
  };
  return `<section class="panel" id="contact"><h2 class="panel-title">연락할 고객 <span class="badge badge-muted">${todo.length}곳</span></h2>
    ${unseen ? `<p class="ads-small" id="contact-unseen"><b>${unseen}곳은 리포트를 한 번도 열지 않았습니다.</b> 이 고객들의 문구에는 무슨 링크인지 소개하는 말이 함께 들어갑니다.</p>` : ""}
    ${todo.length ? `<p class="panel-hint">고객마다 할 말을 한 통으로 모았습니다. 복사해서 카톡으로 보내고, 답장으로 온 숫자는 그 자리에 넣으세요. 급한 곳이 위에 있습니다.</p>
    <ul class="ads-todo">${todo.slice(0, 5).map(li).join("")}</ul>${todo.length > 5 ? `<details class="ads-diag"><summary>${todo.length - 5}곳 더 보기</summary><ul class="ads-todo">${todo.slice(5).map(li).join("")}</ul></details>` : ""}` : `<p class="panel-hint">지금 새로 연락할 고객은 없습니다.</p>`}
    ${wait.length ? `<details class="ads-diag" id="contact-wait"><summary>답을 기다리는 고객 ${wait.length}곳</summary><p class="ads-small ads-muted">문구를 복사한 고객입니다. ${WAIT_HOT}~${WAIT}일이 지나도 그대로이거나 새로 급한 일이 생기면 위로 다시 올라옵니다.</p><ul class="ads-todo">${wait.map(li).join("")}</ul></details>` : ""}</section>`;
}

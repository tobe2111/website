// 설 · 추석 연휴 전에 고객에게 '쉬시나요?'를 미리 묻는 칸 (모든 매체 화면). 쉬는 가게의 광고가 연휴 내내 나가면 받지 못할 전화 · 주문에 광고비가 쓰인다.
// 광고를 끄고 켜지는 않는다: 답을 적어 두면 '쉬는 기간'(adsRest.js)이 때가 됐을 때 운영사에 알린다.
import { esc, KAKAO_CHAT, callName } from "./util.js";
import { back, notFoundResponse } from "./http.js";
import * as D from "./db.js";
import { takeQuota, upcomingHoliday } from "./ads.js";
import { checkPlan, kstDay, planStep, planWords, restPlans, setRestPlan } from "./adsRest.js";
import { KEY_RE, ownerOf } from "./contactPlan.js";
import { clientFromToken, isOperator } from "./adsPages.js";
import { sameOrigin } from "./gadsPages.js";

const ASK_DAYS = 21;       // 연휴 3주 전부터 (영업 여부를 정하고, 답이 오가고, 미리 끌 때까지)
const MEDIA = { naver: "네이버", google: "구글", meta: "메타" }, HERE = "/super/channels";
const noteKey = (h) => `ads_holiday:${h.from}`;
const next = (d) => new Date(Date.parse(`${d}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
const weekBefore = (d) => new Date(Date.parse(`${d}T00:00:00Z`) - 7 * 86400000).toISOString().slice(0, 10);
const md = (d) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
const mdw = (d) => `${md(d)} ${"일월화수목금토"[new Date(`${d}T00:00:00Z`).getUTCDay()]}요일`;
const span = (h) => Math.round((Date.parse(h.to) - Date.parse(h.from)) / 86400000) + 1;
const rowKey = (r) => (r.client ? `n${r.client}` : `${r.unlinked.kind[0]}${r.unlinked.id}`);
const overlaps = (p, h) => !!p && p.from <= h.to && p.to.slice(0, 10) > h.from;
async function notes(db, h) {
  try { const v = JSON.parse((await D.getSetting(db, noteKey(h))) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
// 최근 2주에 나간 하루 광고비. 쉬는 중이라고 표시한 매체는 뺀다
const perDay = (r) => ["naver", "google", "meta"].reduce((t, k) => {
  const d = r[k] && !r[k].resting && Array.isArray(r[k].daily) ? r[k].daily.slice(-14) : [];
  return t + (d.length ? d.reduce((s, x) => s + (Number(x[1]) || 0), 0) / d.length : 0);
}, 0);

// 물어볼 연휴와 고객. 연휴 3주 전부터 연휴 마지막 날까지만, 요즘 광고비가 나가는 고객만
export async function holidayRows(db, rows, now = Date.now()) {
  const h = upcomingHoliday(kstDay(now), ASK_DAYS);
  if (!h) return null;
  const [note, plans, tk] = await Promise.all([notes(db, h), restPlans(db), D.all(db, "SELECT customer_id, token FROM ads_clients")]);
  const tokens = new Map(tk.map((c) => [String(c.customer_id), c.token || ""]));
  const list = rows.map((r) => {
    const key = rowKey(r), plan = overlaps(plans[key], h) ? plans[key] : null, n = note[key] || {};
    return { key, name: r.name, pub: (r.unlinked && r.unlinked.pub) || r.name, day: perDay(r), media: Object.keys(MEDIA).filter((k) => r[k] && !r[k].resting), sent: String(n.sent || ""), open: !!n.open && !plan, plan, self: n.by === "client", token: r.client ? tokens.get(String(r.client)) || "" : "" };
  }).filter((x) => x.day >= 1 || x.plan);
  const rank = (x) => (x.plan || x.open ? 2 : x.sent ? 1 : 0);
  return { h, rows: list.sort((a, b) => rank(a) - rank(b) || b.day - a.day) };
}

// 아직 묻지도 답을 받지도 않은 고객의 상태 한마디에 쓸 연휴 이름 {열쇠: "설"} (channelsPage rowState · 유어팀 관리자 목록)
export async function holidayAsks(db, rows, now = Date.now()) {
  const d = await holidayRows(db, rows, now);
  return new Map(d ? d.rows.filter((r) => !r.plan && !r.open && !r.sent).map((r) => [r.key, d.h.name]) : []);
}
export const holidayKey = rowKey;

export function holidayText(r, h, origin = "") {
  if (r.token && origin) return [`[유어팀] ${callName(r.pub)}, 곧 ${h.name} 연휴입니다 (${mdw(h.from)}부터 ${mdw(h.to)}까지).`,
    `연휴 동안 광고를 그대로 켜 둘지, 쉬실지 아래 주소에서 눌러 주세요. 로그인은 필요 없고 10초면 됩니다.\n${origin}/ads/r/${r.token}#holiday`,
    "쉬는 동안 광고를 멈춰 두면 받지 못할 전화나 주문에 광고비가 나가지 않습니다. 따로 말씀이 없으면 지금처럼 켜 둡니다.",
    `배송이 늦어지거나 영업 시간이 바뀌는 것은 여기로 알려 주세요.\n${KAKAO_CHAT}`].join("\n\n");
  return [`[유어팀] ${callName(r.pub)}, 곧 ${h.name} 연휴입니다 (${mdw(h.from)}부터 ${mdw(h.to)}까지).`,
    "연휴 동안 광고를 어떻게 할지 여쭤봅니다.",
    `1. 평소처럼 영업하시면 '그대로'라고만 답해 주세요.\n2. 쉬시면 쉬는 첫날과 다시 여는 날, 시각을 알려 주세요. (예: ${md(h.from)}부터 쉬고 ${md(next(h.to))} 아침 9시에 다시)`,
    "쉬는 동안 광고를 멈춰 두면 받지 못할 전화나 주문에 광고비가 나가지 않습니다. 따로 말씀이 없으면 지금처럼 켜 둡니다.",
    `배송이 늦어지거나 영업 시간이 바뀌는 것도 함께 알려 주시면 광고 문구에 맞춰 두겠습니다.\n${KAKAO_CHAT}`].join("\n\n");
}

export function holidayBox(data, csrf, origin = "") {
  if (!data || !data.rows.length) return "";
  const { h, rows } = data, left = rows.filter((r) => !r.plan && !r.open).length, days = span(h);
  const form = (r, op, label, cls = "btn-ghost") => `<form method="post" action="${HERE}/holiday" class="inline-form"><input type="hidden" name="_csrf" value="${esc(csrf)}" /><input type="hidden" name="key" value="${esc(r.key)}" /><input type="hidden" name="op" value="${op}" /><button class="btn ${cls} btn-xs" aria-label="${esc(`${r.name} ${label}`)}">${label}</button></form>`;
  const state = (r) => (r.self && (r.plan || r.open) ? `<span class="badge badge-muted">고객이 직접 답함</span> ` : "") + (r.plan ? `<span class="badge badge-ok">${esc(planWords(r.plan))}</span>` : r.open ? `<span class="badge badge-ok">그대로 켜 둠</span>` : r.sent ? `<span class="badge badge-wait">${esc(md(r.sent))} 물어봄</span>` : "");
  const li = (r) => `<li style="flex-wrap:wrap"><div style="flex:1 1 220px"><b>${esc(r.name)}</b> ${state(r)}
      <span class="ads-sub2">${r.day >= 1 ? `${r.media.map((k) => MEDIA[k]).join(" · ")}${r.plan || r.open ? "" : ` · 쉬는데 켜 두면 연휴 ${days}일 동안 약 ${Math.round(r.day * days).toLocaleString("ko-KR")}원`}` : "요즘 나가는 광고비가 없습니다"}</span></div>
      <span style="display:flex;flex-wrap:wrap;gap:6px;margin-left:auto">${r.plan || r.open ? form(r, "undo", "답 지우기") : `<button type="button" class="btn btn-ghost btn-xs" data-copy="${esc(holidayText(r, h, origin))}">카톡 문구 복사</button>${r.sent ? "" : form(r, "sent", "물어봄 표시")}${form(r, "open", "그대로 영업", "btn-primary")}`}</span>
      ${r.plan || r.open ? "" : `<details style="flex-basis:100%"><summary>쉰다고 하면 날짜 적기</summary><form method="post" action="${HERE}/holiday" class="ads-client-grid"><input type="hidden" name="_csrf" value="${esc(csrf)}" /><input type="hidden" name="key" value="${esc(r.key)}" /><input type="hidden" name="op" value="rest" />
        <label>쉬는 첫날<input type="date" name="from" value="${h.from}" required /></label><label>다시 켤 날<input type="date" name="to" value="${next(h.to)}" required /></label><label>다시 켤 시각<input type="time" name="time" value="08:30" required /></label>
        <div class="ads-client-toggles"><button class="btn btn-primary btn-xs">저장</button></div></form></details>`}</li>`;
  return `<section class="panel" id="holiday"><details class="ads-diag"${left ? " open" : ""}><summary><b>${h.name} 연휴에 쉬는지 물어보기</b> <span class="badge badge-muted">${left ? `답 안 받은 곳 ${left}곳` : "모두 답 받음"}</span></summary>
    <p class="panel-hint">${esc(mdw(h.from))}부터 ${esc(mdw(h.to))}까지입니다. 문구를 복사해 카톡으로 보내 주세요. 주소가 든 문구는 고객이 눌러 답하면 여기에 저절로 적히고, 카톡으로 답이 오면 직접 눌러 주세요. 쉰다고 한 곳은 끄기 전날과 다시 켤 날에 알려 드립니다. <b>저절로 끄고 켜지는 않습니다. 네이버는 고객 카드의 '캠페인 끄기 · 켜기'에서 한 번에, 구글 · 메타는 광고 화면에서 직접 하셔야 합니다.</b></p>
    <ul class="ads-todo">${rows.map(li).join("")}</ul></details></section>`;
}

// 쉬는 기간을 적어 둔 구글 · 메타: 끌 때와 켤 때를 '오늘 할 일'에 (네이버는 고객 카드와 운영사 메일이 알림).
// 네이버 고객에 묶인 구글 · 메타도 여기서 함께 알린다: 네이버만 끄고 잊기 쉬움
export async function mediaPlanItems(db, rows, now = Date.now()) {
  const plans = await restPlans(db), today = kstDay(now), out = [];
  for (const r of rows) {
    const p = plans[rowKey(r)];
    if (!p) continue;
    for (const k of ["google", "meta"]) {
      const c = r[k];
      if (!c || !c.ai) continue;
      const ran = (c.daily || []).filter((x) => Number(x[1]) > 0).map((x) => String(x[0])), last = ran[ran.length - 1] || "";
      if (!ran.some((d) => d >= weekBefore(p.from))) continue;      // 쉬기 전에도 나가지 않던 광고는 끄고 켤 것이 없음
      // 구글 · 메타는 하루에 한 번만 읽어 오늘 나간 돈을 모름: 쉬는 첫날 뒤로 나간 날이 있으면 아직 켜져 있는 것으로 봄
      const st = planStep(p, { spent: last >= p.from && today < p.to.slice(0, 10) ? today : last }, now);
      if (st) out.push({ key: rowKey(r), media: k, label: MEDIA[k], name: r.name, from: p.from, title: st.title, link: c.link, how: st.how.replace("네이버 광고 화면", `${MEDIA[k]} 광고 화면`).replace("켜고, 충전금이 남았는지 봐 주세요", "켜 주세요") });
    }
  }
  return out;
}
export const mediaPlanTodo = async (db, rows, now = Date.now()) => (await mediaPlanItems(db, rows, now)).map((x) => `<b>${esc(x.name)} ${x.label} 광고: ${esc(x.title)}</b>. ${esc(x.how)} <a href="${esc(x.link)}">${x.label} 화면</a>`);

export async function superHoliday(ctx) {
  const f = ctx.form || new URLSearchParams(), db = ctx.db, op = String(f.get("op") || ""), to = `${HERE}#holiday`;
  const h = upcomingHoliday(kstDay(Date.now()), ASK_DAYS);
  if (!h) return back(HERE, "지금은 물어볼 연휴가 없습니다.", true);
  const m = KEY_RE.exec(String(f.get("key") || "")), own = await ownerOf(db, m);
  if (!own) return back(to, "고객을 찾지 못했습니다. 새로고침한 뒤 다시 해 주세요.", true);
  const key = m[0], who = own.name || own.naver_name || m[2], v = await notes(db, h), plan = (await restPlans(db))[key];
  let msg;
  if (op === "sent") { v[key] = { sent: kstDay(Date.now()) }; msg = `${who}: 물어본 것으로 표시했습니다.`; }
  else if (op === "open") { v[key] = { sent: (v[key] || {}).sent || "", open: 1 }; msg = `${who}: 연휴에도 그대로 켜 둡니다.`; }
  else if (op === "undo") {
    if (v[key]) { delete v[key].open; delete v[key].by; }
    if (overlaps(plan, h)) await setRestPlan(db, key, null);
    msg = `${who}: 답을 지웠습니다.`;
  } else if (op === "rest") {
    const p = checkPlan(String(f.get("from") || ""), String(f.get("to") || ""), String(f.get("time") || ""));
    if (p.error) return back(to, `${who}: ${p.error}`, true);
    if (!overlaps(p.value, h)) return back(to, `${who}: 연휴와 겹치지 않는 날짜입니다. 다시 봐 주세요.`, true);
    await setRestPlan(db, key, p.value);
    if (v[key]) { delete v[key].open; delete v[key].by; }
    msg = `${who}: ${planWords(p.value)}로 저장했습니다. 때가 되면 알려 드립니다. 저절로 끄고 켜지는 않습니다. 네이버는 고객 카드의 '캠페인 끄기 · 켜기'에서 한 번에, 구글 · 메타는 광고 화면에서 직접 해 주세요.`;
  } else return back(to, "무엇을 할지 알 수 없습니다.", true);
  await D.setSetting(db, noteKey(h), JSON.stringify(v));
  await fresh(db);
  await D.logAudit(db, { associationId: null, userId: ctx.user && ctx.user.id, actorName: (ctx.user && ctx.user.name) || "", action: "ads.holiday", detail: `${key} ${op}` }).catch(() => {});
  return back(to, msg);
}
const fresh = (db) => D.run(db, "DELETE FROM settings WHERE key IN ('ads_todo_cache','admin_bridge_ads2')").catch(() => {});      // 콘솔 · 관리자 목록의 한마디를 바로 바꾸게

// ---------- 고객이 자기 리포트 주소에서 직접 답하는 칸 ----------
// 광고는 바꾸지 않고 답만 적는다. 운영사가 정해 둔 쉬는 기간은 고객이 여기서 덮어쓰지 않는다
const CLIENT_MAX = 31;     // 고객이 고를 수 있는 가장 긴 쉼: 더 길면 멈춤 알림이 오래 꺼져 있게 되므로 담당자와 정하게
export async function clientHoliday(db, c, report, csrf, now = Date.now()) {
  const h = upcomingHoliday(kstDay(now), ASK_DAYS);
  if (!h) return "";
  const key = `n${c.customer_id}`, [v, plans] = await Promise.all([notes(db, h), restPlans(db)]), n = v[key] || {}, plan = overlaps(plans[key], h) ? plans[key] : null;
  const ran = ((report && report.daily) || []).slice(-14).some((d) => d && Number(d.cost) > 0), today = kstDay(now), tmr = next(today);
  if (!ran && !plan && !n.open) return "";
  const from = h.from > today ? h.from : tmr, hid = (op) => `<input type="hidden" name="_csrf" value="${esc(csrf)}" /><input type="hidden" name="op" value="${op}" />`, act = `/ads/r/${esc(c.token)}/holiday`;
  const lab = "display:flex;align-items:center;justify-content:space-between;gap:12px", inp = "min-height:44px;padding:0 10px;border:1px solid #c9d1dc;border-radius:8px;font:inherit";
  const keep = `<form method="post" action="${act}" style="margin-top:12px">${hid("open")}<button class="btn btn-primary">그대로 켜 둘게요</button></form>`;
  const rest = () => `<details style="margin-top:14px"><summary style="padding:6px 0">쉴게요 (날짜 고르기)</summary><form method="post" action="${act}" class="ads-client-grid">${hid("rest")}
      <label style="${lab}">쉬는 첫날<input style="${inp}" type="date" name="from" min="${tmr}" max="${h.to}" value="${from}" required /></label><label style="${lab}">다시 켤 날<input style="${inp}" type="date" name="to" min="${next(tmr)}" value="${next(h.to) > from ? next(h.to) : next(from)}" required /></label><label style="${lab}">다시 켤 시각<input style="${inp}" type="time" name="time" value="08:30" required /></label>
      <div class="ads-client-toggles"><button class="btn btn-primary">이 날짜로 쉬기</button></div></form></details>`;
  const late = from > h.to, head = (t, p) => `<section class="ads-panel ads-noprint" id="holiday" style="margin-bottom:16px"><h2 class="ads-h3">${t}</h2><p class="ads-sub">${p}</p>`;
  const kakao = `<a href="${esc(KAKAO_CHAT)}" target="_blank" rel="noopener noreferrer">카카오톡</a>`;
  if (plan) return head(`${h.name} 연휴에는 광고를 쉽니다`, `${esc(planWords(plan))}로 적어 두었습니다. 담당자가 날짜에 맞춰 광고를 멈추고 다시 켭니다.${n.by === "client" && plan.from > today ? "" : ` 바뀌면 ${kakao}으로 알려 주세요.`}`)
    + (n.by === "client" && plan.from > today ? `<details style="margin-top:10px"><summary style="padding:6px 0">답 바꾸기</summary>${keep}</details>` : "") + "</section>";
  if (n.open) return head(`${h.name} 연휴에도 광고를 그대로 켜 둡니다`, `알려 주셔서 고맙습니다.${late ? ` 바뀌면 ${kakao}으로 알려 주세요.` : " 마음이 바뀌시면 아래에서 쉬는 날짜를 고르시면 됩니다."}`) + (late ? "" : rest()) + "</section>";
  return head(`${h.name} 연휴에 광고를 어떻게 할까요?`, `${esc(mdw(h.from))}부터 ${esc(mdw(h.to))}까지입니다. 쉬시는데 광고가 켜져 있으면 받지 못할 전화나 주문에 광고비가 나갑니다. 답이 없으시면 지금처럼 켜 둡니다.`)
    + keep + (late ? `<p class="ads-small">오늘부터 쉬시려면 ${kakao}으로 바로 알려 주세요.</p>` : rest()) + "</section>";
}
export async function adsClientHoliday(ctx) {
  const c = await clientFromToken(ctx);
  if (!c) return notFoundResponse(ctx);
  const db = ctx.db, f = ctx.form || new URLSearchParams(), op = String(f.get("op") || ""), to = `/ads/r/${c.token}#holiday`, now = Date.now(), today = kstDay(now), h = upcomingHoliday(today, ASK_DAYS);
  if (!sameOrigin(ctx)) return back(to, "다른 사이트에서 보낸 요청은 받지 않습니다.", true);
  if (!h) return back(to, "지금은 답하실 연휴가 없습니다.", true);
  if (!(await takeQuota(db, `holiday:${c.customer_id}`, 20))) return back(to, "오늘은 답을 너무 많이 바꿨습니다. 담당자에게 카카오톡으로 알려 주세요.", true);
  const key = `n${c.customer_id}`, v = await notes(db, h), n = v[key] || {}, was = (await restPlans(db))[key], oper = isOperator(ctx), by = oper ? "" : "client";
  // 이미 쉬기 시작했거나 운영사가 정해 둔 기간(연휴와 겹치지 않아도)은 여기서 바꾸지 않는다. 지난 기간은 괜찮음
  if (was && was.to.slice(0, 10) >= today && (n.by !== "client" || was.from <= today)) return back(to, "담당자가 정해 둔 쉬는 기간이 있습니다. 바꾸시려면 카카오톡으로 알려 주세요.", true);
  let msg;
  if (op === "open") {
    if (was && n.by === "client") await setRestPlan(db, key, null);
    v[key] = { sent: n.sent || "", open: 1, ...(by ? { by } : {}) }; msg = "연휴에도 광고를 그대로 켜 두겠습니다.";
  } else if (op === "rest") {
    const p = checkPlan(String(f.get("from") || ""), String(f.get("to") || ""), String(f.get("time") || ""), now);
    if (p.error) return back(to, p.error, true);
    if (p.value.from <= today) return back(to, "오늘부터 쉬시려면 카카오톡으로 바로 알려 주세요. 여기서는 내일부터 고를 수 있습니다.", true);
    if (!overlaps(p.value, h)) return back(to, "연휴와 겹치지 않는 날짜입니다. 다시 봐 주세요.", true);
    if ((Date.parse(p.value.to.slice(0, 10)) - Date.parse(p.value.from)) / 86400000 > CLIENT_MAX) return back(to, "한 달이 넘게 쉬시려면 카카오톡으로 알려 주세요.", true);
    await setRestPlan(db, key, p.value);
    v[key] = { sent: n.sent || "", ...(by ? { by } : {}) };
    msg = `${planWords(p.value)}로 적어 두었습니다.${p.value.from === next(today) ? " 내일부터라 급하니 카카오톡으로도 한 번 알려 주세요." : ""}`;
  } else return back(to, "답을 골라 주세요.", true);
  await D.setSetting(db, noteKey(h), JSON.stringify(v));
  await fresh(db);
  await D.logAudit(db, { associationId: null, userId: oper && ctx.user ? ctx.user.id : null, actorName: oper ? `운영사(${ctx.user.name || ""}) · 고객 링크 화면` : "고객(링크)", action: "광고연휴답", detail: `고객번호 ${c.customer_id} · ${op}` }).catch(() => {});
  return back(to, msg);
}

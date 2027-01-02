// 설 · 추석 연휴 전에 고객에게 '쉬시나요?'를 미리 묻는 칸 (모든 매체 화면). 쉬는 가게의 광고가 연휴 내내 나가면 받지 못할 전화 · 주문에 광고비가 쓰인다.
// 광고를 끄고 켜지는 않는다: 답을 적어 두면 '쉬는 기간'(adsRest.js)이 때가 됐을 때 운영사에 알린다.
import { esc, KAKAO_CHAT, callName } from "./util.js";
import { back } from "./http.js";
import * as D from "./db.js";
import { upcomingHoliday } from "./ads.js";
import { checkPlan, kstDay, planStep, planWords, restPlans, setRestPlan } from "./adsRest.js";
import { KEY_RE, ownerOf } from "./contactPlan.js";

const ASK_DAYS = 21;       // 연휴 3주 전부터 (영업 여부를 정하고, 답이 오가고, 미리 끌 때까지)
const MEDIA = { naver: "네이버", google: "구글", meta: "메타" }, HERE = "/super/channels";
const noteKey = (h) => `ads_holiday:${h.from}`;
const next = (d) => new Date(Date.parse(`${d}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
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
  const [note, plans] = await Promise.all([notes(db, h), restPlans(db)]);
  const list = rows.map((r) => {
    const key = rowKey(r), plan = overlaps(plans[key], h) ? plans[key] : null, n = note[key] || {};
    return { key, name: r.name, pub: (r.unlinked && r.unlinked.pub) || r.name, day: perDay(r), media: Object.keys(MEDIA).filter((k) => r[k] && !r[k].resting), sent: String(n.sent || ""), open: !!n.open && !plan, plan };
  }).filter((x) => x.day >= 1 || x.plan);
  const rank = (x) => (x.plan || x.open ? 2 : x.sent ? 1 : 0);
  return { h, rows: list.sort((a, b) => rank(a) - rank(b) || b.day - a.day) };
}

export function holidayText(r, h) {
  return [`[유어팀] ${callName(r.pub)}, 곧 ${h.name} 연휴입니다 (${mdw(h.from)}부터 ${mdw(h.to)}까지).`,
    "연휴 동안 광고를 어떻게 할지 여쭤봅니다.",
    `1. 평소처럼 영업하시면 '그대로'라고만 답해 주세요.\n2. 쉬시면 쉬는 첫날과 다시 여는 날, 시각을 알려 주세요. (예: ${md(h.from)}부터 쉬고 ${md(next(h.to))} 아침 9시에 다시)`,
    "쉬는 동안 광고를 멈춰 두면 받지 못할 전화나 주문에 광고비가 나가지 않습니다. 따로 말씀이 없으면 지금처럼 켜 둡니다.",
    `배송이 늦어지거나 영업 시간이 바뀌는 것도 함께 알려 주시면 광고 문구에 맞춰 두겠습니다.\n${KAKAO_CHAT}`].join("\n\n");
}

export function holidayBox(data, csrf) {
  if (!data || !data.rows.length) return "";
  const { h, rows } = data, left = rows.filter((r) => !r.plan && !r.open).length, days = span(h);
  const form = (r, op, label, cls = "btn-ghost") => `<form method="post" action="${HERE}/holiday" class="inline-form"><input type="hidden" name="_csrf" value="${esc(csrf)}" /><input type="hidden" name="key" value="${esc(r.key)}" /><input type="hidden" name="op" value="${op}" /><button class="btn ${cls} btn-xs" aria-label="${esc(`${r.name} ${label}`)}">${label}</button></form>`;
  const state = (r) => (r.plan ? `<span class="badge badge-ok">${esc(planWords(r.plan))}</span>` : r.open ? `<span class="badge badge-ok">그대로 켜 둠</span>` : r.sent ? `<span class="badge badge-wait">${esc(md(r.sent))} 물어봄</span>` : "");
  const li = (r) => `<li style="flex-wrap:wrap"><div style="flex:1 1 220px"><b>${esc(r.name)}</b> ${state(r)}
      <span class="ads-sub2">${r.day >= 1 ? `${r.media.map((k) => MEDIA[k]).join(" · ")}${r.plan || r.open ? "" : ` · 쉬는데 켜 두면 연휴 ${days}일 동안 약 ${Math.round(r.day * days).toLocaleString("ko-KR")}원`}` : "요즘 나가는 광고비가 없습니다"}</span></div>
      <span style="display:flex;flex-wrap:wrap;gap:6px;margin-left:auto">${r.plan || r.open ? form(r, "undo", "답 지우기") : `<button type="button" class="btn btn-ghost btn-xs" data-copy="${esc(holidayText(r, h))}">카톡 문구 복사</button>${r.sent ? "" : form(r, "sent", "물어봄 표시")}${form(r, "open", "그대로 영업", "btn-primary")}`}</span>
      ${r.plan || r.open ? "" : `<details style="flex-basis:100%"><summary>쉰다고 하면 날짜 적기</summary><form method="post" action="${HERE}/holiday" class="ads-client-grid"><input type="hidden" name="_csrf" value="${esc(csrf)}" /><input type="hidden" name="key" value="${esc(r.key)}" /><input type="hidden" name="op" value="rest" />
        <label>쉬는 첫날<input type="date" name="from" value="${h.from}" required /></label><label>다시 켤 날<input type="date" name="to" value="${next(h.to)}" required /></label><label>다시 켤 시각<input type="time" name="time" value="08:30" required /></label>
        <div class="ads-client-toggles"><button class="btn btn-primary btn-xs">저장</button></div></form></details>`}</li>`;
  return `<section class="panel" id="holiday"><details class="ads-diag"${left ? " open" : ""}><summary><b>${h.name} 연휴에 쉬는지 물어보기</b> <span class="badge badge-muted">${left ? `답 안 받은 곳 ${left}곳` : "모두 답 받음"}</span></summary>
    <p class="panel-hint">${esc(mdw(h.from))}부터 ${esc(mdw(h.to))}까지입니다. 문구를 복사해 카톡으로 묻고, 답을 받으면 눌러 주세요. 쉰다고 한 곳은 끄기 전날과 다시 켤 날에 알려 드립니다. <b>광고를 끄고 켜는 것은 광고 화면에서 직접 하셔야 합니다.</b></p>
    <ul class="ads-todo">${rows.map(li).join("")}</ul></details></section>`;
}

// 쉬는 기간을 적어 둔 구글 · 메타: 끌 때와 켤 때를 '오늘 할 일'에 (네이버는 고객 카드와 운영사 메일이 알림).
// 네이버 고객에 묶인 구글 · 메타도 여기서 함께 알린다: 네이버만 끄고 잊기 쉬움
export async function mediaPlanTodo(db, rows, now = Date.now()) {
  const plans = await restPlans(db), today = kstDay(now), out = [];
  for (const r of rows) {
    const p = plans[rowKey(r)];
    if (!p) continue;
    for (const k of ["google", "meta"]) {
      const c = r[k];
      if (!c || !c.ai) continue;
      const ran = (c.daily || []).filter((x) => Number(x[1]) > 0).map((x) => String(x[0])), last = ran[ran.length - 1] || "";
      // 구글 · 메타는 하루에 한 번만 읽어 오늘 나간 돈을 모름: 쉬는 첫날 뒤로 나간 날이 있으면 아직 켜져 있는 것으로 봄
      const st = planStep(p, { spent: last >= p.from && today < p.to.slice(0, 10) ? today : last }, now);
      if (st) out.push(`<b>${esc(r.name)} ${MEDIA[k]} 광고: ${esc(st.title)}</b>. ${esc(st.how.replace("네이버 광고 화면", `${MEDIA[k]} 광고 화면`).replace("켜고, 충전금이 남았는지 봐 주세요", "켜 주세요"))} <a href="${esc(c.link)}">${MEDIA[k]} 화면</a>`);
    }
  }
  return out;
}

export async function superHoliday(ctx) {
  const f = ctx.form || new URLSearchParams(), db = ctx.db, op = String(f.get("op") || ""), to = `${HERE}#holiday`;
  const h = upcomingHoliday(kstDay(Date.now()), ASK_DAYS);
  if (!h) return back(HERE, "지금은 물어볼 연휴가 없습니다.", true);
  const m = KEY_RE.exec(String(f.get("key") || "")), own = await ownerOf(db, m);
  if (!own) return back(to, "고객을 찾지 못했습니다. 새로고침한 뒤 다시 해 주세요.", true);
  const key = m[0], who = own.name || own.naver_name || m[2], v = await notes(db, h), plan = (await restPlans(db))[key];
  let msg;
  if (op === "sent") { v[key] = { sent: kstDay(Date.now()) }; msg = `${who}: 물어본 것으로 표시했습니다.`; }
  else if (op === "open") { v[key] = { ...v[key], open: 1 }; msg = `${who}: 연휴에도 그대로 켜 둡니다.`; }
  else if (op === "undo") {
    if (v[key]) delete v[key].open;
    if (overlaps(plan, h)) await setRestPlan(db, key, null);
    msg = `${who}: 답을 지웠습니다.`;
  } else if (op === "rest") {
    const p = checkPlan(String(f.get("from") || ""), String(f.get("to") || ""), String(f.get("time") || ""));
    if (p.error) return back(to, `${who}: ${p.error}`, true);
    if (!overlaps(p.value, h)) return back(to, `${who}: 연휴와 겹치지 않는 날짜입니다. 다시 봐 주세요.`, true);
    await setRestPlan(db, key, p.value);
    if (v[key]) delete v[key].open;
    msg = `${who}: ${planWords(p.value)}로 저장했습니다. 때가 되면 알려 드립니다. 광고를 끄고 켜는 것은 광고 화면에서 직접 해 주세요.`;
  } else return back(to, "무엇을 할지 알 수 없습니다.", true);
  await D.setSetting(db, noteKey(h), JSON.stringify(v));
  await D.logAudit(db, { associationId: null, userId: ctx.user && ctx.user.id, actorName: (ctx.user && ctx.user.name) || "", action: "ads.holiday", detail: `${key} ${op}` }).catch(() => {});
  return back(to, msg);
}

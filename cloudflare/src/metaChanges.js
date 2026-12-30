// 메타 광고에서 누가 언제 무엇을 바꿨는지 (메타의 변경 기록을 읽기만 함).
//   ① 낮 시간 감시가 '멈춤 · 급증'을 알릴 때 그 무렵 바뀐 것을 함께 적음   ② 사람이 메타에서 직접 손댄 광고를 자동 운영이 곧바로 다시 바꾸지 않게 함
// 바꾼 사람의 이름은 읽지도 남기지도 않는다.
import * as D from "./db.js";
import { graph, digits } from "./metaAds.js";

export const CHANGE_DAYS = 7;
export const changesKey = (id) => `meta_changes:${digits(id)}`;
const s = (v) => String(v ?? ""), MAX = 200, KEEP = 60, NEAR = 10 * 60 * 1000;
const LEVEL = (t) => (/ad_set/.test(t) ? "광고세트" : /campaign/.test(t) ? "캠페인" : "광고");
const num = (v) => { const n = Number(v && typeof v === "object" ? v.new_value ?? v.old_value : v); return Number.isFinite(n) ? n : null; };

// 메타 기록 한 줄 → { at, id, level, name, type, text, up } (알릴 것이 아니면 null)
export function changeOf(e) {
  const t = s(e && e.event_type), at = Date.parse(s(e && e.event_time).replace(/\+0000$/, "Z"));
  if (!Number.isFinite(at)) return null;
  let x = {}; try { x = JSON.parse(e.extra_data || "{}") || {}; } catch {}
  const base = { at: new Date(at).toISOString(), id: digits(e.object_id), level: LEVEL(t), name: s(e.object_name).slice(0, 100) };
  if (/billing_(charge_failed|decline)/.test(t)) return { ...base, level: "", name: "", type: "pay", text: "결제 실패" };
  if (/ad_review_declined/.test(t)) return { ...base, level: "광고", type: "review", text: "메타가 거절" };
  if (/to_be_set/.test(t)) return null;
  if (/^update_.*budget/.test(t)) {
    const a = num(x.old_value), b = num(x.new_value);
    if (a === null || b === null || a === b) return null;
    const cur = s((x.new_value || {}).currency || (x.old_value || {}).currency);
    const w = (n) => `${Math.round(n).toLocaleString("ko-KR")}원`;
    return { ...base, type: "budget", up: b > a, text: cur === "KRW" ? `예산 ${w(a)} → ${w(b)}` : a > 0 ? `예산 ${Math.round((b / a - 1) * 100)}% ${b > a ? "늘림" : "줄임"}`.replace("-", "") : "예산 바꿈" };
  }
  if (/^update_.*run_status/.test(t)) {
    const r = x.run_status || {}, on = Number(r.new_value) === 1;
    if (Number(r.new_value) === Number(r.old_value) || (!on && Number(r.old_value) !== 1)) return null;
    return { ...base, type: "status", up: on, text: on ? "켬" : "끔" };
  }
  if (/^create_(campaign_group|campaign|ad_set|ad)$/.test(t)) return { ...base, type: "create", up: true, text: "새로 만듦" };
  const m = /^update_(campaign|ad_set|ad)_.*?(target|optimi|bid|schedule|duration|end|start|creative|placement)/.exec(t);
  if (!m) return null;
  const k = m[2];
  return { ...base, type: /schedule|duration|end|start/.test(k) ? "period" : "edit",
    text: /schedule|duration|end|start/.test(k) ? "기간 바꿈" : k === "target" || k === "placement" ? "타겟 바꿈" : k === "bid" ? "입찰 바꿈" : k === "creative" ? "소재 바꿈" : "성과 목표 바꿈" };
}

export async function readChanges(env, db, account, opts = {}, now = Date.now()) {
  const id = digits(account.account_id), sec = (t) => String(Math.floor(t / 1000)), since = now - CHANGE_DAYS * 86400000;
  const j = await graph(env, "GET", `act_${id}/activities`, { fields: "event_type,event_time,extra_data,object_id,object_name", since: sec(since), until: sec(now), limit: String(MAX) }, opts);
  // 콘솔에서 반영 · 되돌린 것은 '바꾼 기록'에 이미 있으므로 구분해 둠
  const ours = await D.all(db, "SELECT obj_id, done_at, undone_at FROM meta_actions WHERE account_id=? AND (done_at > ? OR undone_at > ?)", id, new Date(since).toISOString(), new Date(since).toISOString());
  const near = (x) => ours.some((o) => s(o.obj_id) === x.id && [o.done_at, o.undone_at].some((t) => t && Math.abs(Date.parse(t) - Date.parse(x.at)) < NEAR));
  const items = (Array.isArray(j.data) ? j.data : []).map(changeOf).filter(Boolean).map((x) => ({ ...x, console: near(x) }))
    .sort((a, b) => b.at.localeCompare(a.at)).slice(0, KEEP);
  const out = { at: new Date(now).toISOString(), items };
  await D.setSetting(db, changesKey(id), JSON.stringify(out));
  return out;
}
export async function changesState(db, id) {
  try { const v = JSON.parse((await D.getSetting(db, changesKey(id))) || "null"); return v && Array.isArray(v.items) ? v : null; } catch { return null; }
}
export const clock = (iso, tz, now) => {
  const f = (o) => new Intl.DateTimeFormat("ko-KR", { timeZone: tz || "Asia/Seoul", ...o }), d = { month: "numeric", day: "numeric" };
  const day = f(d).format(new Date(iso)), t = f({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
  return `${day === f(d).format(new Date(now)) ? "오늘" : day === f(d).format(new Date(now - 86400000)) ? "어제" : day} ${t}`;
};
export const changeLine = (x, tz, now) => `${clock(x.at, tz, now)} ${x.level ? `${x.level} ` : ""}${x.name ? `'${x.name}' ` : ""}${x.text}`;

// 알림에 붙일 '그 무렵 바뀐 것': 멈춤이면 끈 것 · 결제 실패 · 거절 · 기간, 급증이면 켠 것 · 늘린 것 · 새로 만든 것
export function causeText(type, items, tz, now) {
  const from = now - (type === "fast" ? 4 : 1.5) * 86400000;
  const hit = items.filter((x) => Date.parse(x.at) >= from && (type === "stopped" ? x.type === "pay" || x.type === "review" || x.type === "period" || (x.type === "status" && !x.up) : x.up));
  if (!hit.length) return "";
  return ` 그 무렵 메타 기록에 있는 것: ${hit.slice(0, 3).map((x) => changeLine(x, tz, now)).join(", ")}${hit.length > 3 ? ` 외 ${hit.length - 3}건` : ""}.`;
}
// 사람이 메타에서 직접 손댄 지 얼마 안 된 광고인지 (자동 운영이 쉬어 갈 이유)
export const touchedByHand = (items, objId) => items.find((x) => !x.console && x.id === s(objId) && x.type !== "review" && x.type !== "pay");
// 한 주에 여러 번 손댄 광고세트: 크게 바꿀 때마다 메타가 다시 배우기 시작할 수 있음
export function restless(items) {
  const n = new Map(), born = new Map(items.filter((x) => x.type === "create").map((x) => [x.id, Date.parse(x.at)]));
  for (const x of items) if (!(born.has(x.id) && Date.parse(x.at) - born.get(x.id) < 3600000) && x.level === "광고세트" && ["budget", "edit", "status"].includes(x.type)) n.set(x.id, { name: x.name, n: ((n.get(x.id) || {}).n || 0) + 1 });
  return [...n.values()].filter((x) => x.n >= 3).sort((a, b) => b.n - a.n);
}

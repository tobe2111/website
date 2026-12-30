// '쉬는 중' 표시: 고객이 일부러 멈춘 광고라고 답하면 멈춤 · 충전 알림을 거둔다 (안 그러면 날마다 같은 경고가 떠 진짜 사고가 묻힌다).
// 광고비가 다시 나간 날이 있으면 저절로 풀린 것으로 본다. 열쇠: n네이버번호 · g구글번호 · m메타번호 → 표시한 시각
import * as D from "./db.js";
import { esc } from "./util.js";

const REST_KEY = "ads_rest";
export const kstDay = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);
export async function restMap(db) {
  try { const v = JSON.parse((await D.getSetting(db, REST_KEY)) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
export async function setRest(db, key, on, now = Date.now()) {
  const v = await restMap(db);
  if (on) v[key] = new Date(now).toISOString(); else delete v[key];
  await D.setSetting(db, REST_KEY, JSON.stringify(v));
}
// daily: [{date, cost}] · live: 네이버 1시간 점검 {at, cost}. 표시한 날(한국 날짜)부터 나간 돈이 있으면 쉬는 것이 아님
export function restingOf(map, key, daily = [], live = null) {
  const at = Date.parse((map && map[key]) || "");
  if (!Number.isFinite(at)) return false;
  if (live && Number(live.cost) > 0 && Date.parse(live.at) > at) return false;
  const day = kstDay(at);
  return !(Array.isArray(daily) ? daily : []).some((d) => d && Number(d.cost) > 0 && String(d.date || "") >= day);
}
// 구글 · 메타 리포트에서 멈춤 알림과 그 할 일만 뺀 것
export function quietReport(map, key, report) {
  if (!report || !restingOf(map, key, report.daily)) return report;
  const no = (l, f) => (Array.isArray(l) ? l.filter((x) => !(x && f(x))) : l);
  return { ...report, resting: true, alerts: no(report.alerts, (x) => x.type === "stopped"), plan: no(report.plan, (x) => x.id === "stopped") };
}
// 네이버 고객이 여는 리포트: 쉬기로 한 광고에 멈춤 · 충전 이야기를 되풀이하지 않게
export function quietNaver(report) {
  const no = (l, f) => (Array.isArray(l) ? l.filter((x) => !(x && f(x))) : l);
  return report && { ...report, alerts: no(report.alerts, (x) => x.type === "stopped" || x.type === "balance"), plan: no(report.plan, (x) => x.id === "money:bizmoney" || x.id === "resume:account") };
}
// 네이버: costWindows(wins) · urgentOf(urgent) 에서 쉬는 고객의 멈춤 · 충전 · 심사 알림을 거둔다 → 쉬는 고객번호
export function dropRest(map, wins, urgent) {
  const out = new Set();
  for (const k of Object.keys(map || {})) {
    if (k[0] !== "n") continue;
    const id = k.slice(1), w = wins.get(id), u = urgent.get(id);
    if ((u && u.resumed) || !restingOf(map, k, w && w.spent ? [{ date: w.spent, cost: 1 }] : [])) continue;
    out.add(id);
    if (w) wins.set(id, { ...w, stopped: 0, resting: true });
    if (u) urgent.set(id, { ...u, stopped: null, balance: null, review: null });
  }
  return out;
}
// 고객이 '일부러 멈췄다'고 답했을 때 누르는 단추
export function restForm(key, name, label, csrf, { undo = false, to = "" } = {}) {
  return `<form method="post" action="/super/channels/rest" class="inline-form"><input type="hidden" name="_csrf" value="${esc(csrf)}" /><input type="hidden" name="key" value="${esc(key)}" />${
    undo ? `<input type="hidden" name="undo" value="1" />` : ""}${to ? `<input type="hidden" name="to" value="${esc(to)}" />` : ""}<button class="btn btn-ghost btn-xs" aria-label="${esc(`${name} ${label}`)}">${esc(label)}</button></form>`;
}

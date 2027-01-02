// '쉬는 중' 표시: 고객이 일부러 멈춘 광고라고 답하면 멈춤 · 충전 알림을 거둔다 (안 그러면 날마다 같은 경고가 떠 진짜 사고가 묻힌다).
// 표시한 날 뒤로 광고비가 나간 날이 있으면 저절로 풀린 것으로 본다. 열쇠: n네이버번호 · g구글번호 · m메타번호 → 표시한 시각
import * as D from "./db.js";
import { esc } from "./util.js";

const REST_KEY = "ads_rest";
export const kstDay = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 10);
const readMap = async (db, k) => { try { const v = JSON.parse((await D.getSetting(db, k)) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; } };
// 날짜를 정해 둔 쉬는 기간도 그 기간 안에서는 '쉬는 중'으로 본다. 시각은 오늘 0시 바로 앞: 어제까지 샌 돈으로는 풀리지 않고, 오늘 돈이 나가면 풀리게
export async function restMap(db, now = Date.now()) {
  const v = await readMap(db, REST_KEY), plans = await restPlans(db), today = kstDay(now);
  const at = new Date(Date.parse(`${today}T00:00:00+09:00`) - 1).toISOString(), ids = [];
  for (const [k, p] of Object.entries(plans)) if (planOn(p, now)) { v[k] = at; if (k[0] === "n") ids.push(k.slice(1)); }
  // 고객이 '쉽니다'라고 답한 기간은 그 고객에 묶인 구글 · 메타에도 적용: 쉬겠다고 한 고객에게 구글 · 메타가 멈췄다는 메일이 가지 않게 (2027-01-02)
  if (ids.length) for (const c of await D.all(db, "SELECT customer_id, google_customer_id AS g, meta_account_id AS m FROM ads_clients WHERE COALESCE(google_customer_id,'') != '' OR COALESCE(meta_account_id,'') != ''").catch(() => []))
    if (ids.includes(String(c.customer_id))) for (const [k, id] of [["g", c.g], ["m", c.m]]) { const n = String(id || "").replace(/\D/g, ""); if (n) v[k + n] = at; }
  return v;
}
export const planOn = (p, now = Date.now()) => !!p && p.from <= kstDay(now) && kstDay(now) <= p.to.slice(0, 10);
export async function setRest(db, key, on, now = Date.now()) {
  const v = await readMap(db, REST_KEY);
  if (on) v[key] = new Date(now).toISOString(); else delete v[key];
  await D.setSetting(db, REST_KEY, JSON.stringify(v));
  if (!on) await setRestPlan(db, key, null, now);
}

// 쉬는 기간 정해 두기 {열쇠: {from: "2026-01-01", to: "2026-01-04T08:30"}} (한국 시각). 광고를 끄고 켜지는 않고, 때가 되면 운영사에 알린다.
// 고객이 '며칠 쉬고 언제부터 다시'라고 부탁하면 다시 켜는 것을 잊기 쉬웠다 (12-31)
const PLAN_KEY = "ads_rest_plan", PLAN_MAX = 120, PLAN_AFTER = 7;
const kstMin = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 16);
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const realDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(`${d}T00:00:00Z`)) && addDays(d, 0) === d;
export async function restPlans(db) {
  const v = await readMap(db, PLAN_KEY), out = {};
  for (const [k, p] of Object.entries(v)) if (p && realDay(String(p.from)) && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(p.to))) out[k] = { from: p.from, to: p.to };
  return out;
}
export function checkPlan(from, day, time, now = Date.now()) {
  if (!realDay(from) || !realDay(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return { error: "쉬는 첫날과 다시 켤 날 · 시각을 모두 골라 주세요." };
  if (day <= from) return { error: "다시 켤 날은 쉬는 첫날보다 뒤여야 합니다." };
  if (`${day}T${time}` <= kstMin(now)) return { error: "다시 켤 때가 이미 지났습니다." };
  if (day > addDays(from, PLAN_MAX)) return { error: `쉬는 기간은 ${PLAN_MAX}일까지 정할 수 있습니다.` };
  return { value: { from, to: `${day}T${time}` } };
}
export async function setRestPlan(db, key, plan, now = Date.now()) {
  const v = await restPlans(db), had = !!v[key], old = addDays(kstDay(now), -PLAN_AFTER);
  if (!plan && !had) return;
  for (const [k, p] of Object.entries(v)) if (p.to.slice(0, 10) < old) delete v[k];
  if (plan) v[key] = plan; else delete v[key];
  await D.setSetting(db, PLAN_KEY, JSON.stringify(v));
}
const md = (d) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
export const planWords = (p) => `${md(p.from)}부터 쉬고 ${md(p.to)} ${p.to.slice(11)}에 다시 켜기`;
// 지금 할 일. spent = 마지막으로 돈이 나간 날, live = 1시간 점검 {at, cost}
export function planStep(p, { spent = "", live = null, off = false } = {}, now = Date.now()) {
  if (!p) return null;
  const t = kstMin(now), today = t.slice(0, 10), back = p.to.slice(0, 10), at = p.to.slice(11);
  const ran = String(spent || "") >= today || (!!live && Number(live.cost) > 0 && kstDay(Date.parse(live.at)) === today);
  if (today === addDays(p.from, -1)) return off ? null : { label: "오늘 밤 끄기", title: "오늘 밤 12시 전에 광고를 꺼 주세요", how: `${planWords(p)}로 정해 두었습니다. 지금 켜져 있는 캠페인을 적어 둔 뒤 끄면, 나중에 같은 것만 다시 켤 수 있습니다.` };
  if (p.from <= today && today < back) return ran ? { label: "쉬는 날 광고 나감", title: "쉬기로 한 날인데 광고비가 나가고 있습니다", how: "네이버 광고 화면에서 켜져 있는 캠페인이 남았는지 확인해 주세요." } : null;
  if (today < back || today > addDays(back, PLAN_AFTER) || ran || String(spent || "") >= back) return null;
  const how = "네이버 광고 화면에서 쉬기 전에 켜져 있던 캠페인만 켜고, 충전금이 남았는지 봐 주세요. 광고비가 나가기 시작하면 이 알림은 사라집니다.";
  return t >= p.to ? { label: "다시 켤 때 지남", title: `광고를 다시 켜기로 한 때가 지났습니다 (${md(back)} ${at})`, how } : { label: "오늘 다시 켜기", title: `오늘 ${at}에 광고를 다시 켜 주세요`, how };
}
// daily: [{date, cost}] · live: 네이버 1시간 점검 {at, cost}. 표시한 날(한국 날짜)보다 뒤에 나간 돈이 있으면 쉬는 것이 아님.
// 표시한 그날의 돈은 보지 않는다: 낮에 광고를 끄고 바로 표시하면 아침에 쓴 돈 때문에 표시가 곧바로 풀려, 며칠 뒤 멈춤 알림이 다시 나왔다 (2027-01-02)
export function restingOf(map, key, daily = [], live = null) {
  const at = Date.parse((map && map[key]) || "");
  if (!Number.isFinite(at)) return false;
  const day = kstDay(at);
  if (live && Number(live.cost) > 0 && Date.parse(live.at) > at && kstDay(Date.parse(live.at)) > day) return false;
  return !(Array.isArray(daily) ? daily : []).some((d) => d && Number(d.cost) > 0 && String(d.date || "") > day);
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

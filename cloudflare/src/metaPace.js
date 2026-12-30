// 메타 광고 한 달 예산: 고객사와 정한 금액을 넘기거나 많이 남기지 않게, 지금 속도로 말일까지 얼마를 쓸지 미리 셈한다.
// 금액은 메타 화면에 나오는 광고비 그대로(부가세 제외). 숫자는 낮 시간 감시(metaPulse.js)가 두 시간마다 읽어 온다. 광고는 바꾸지 않는다.
import * as D from "./db.js";

const id0 = (v) => String(v || "").replace(/[^0-9]/g, "");
export const budgetKey = (id) => `meta_budget:${id0(id)}`;
export const paceKey = (id) => `meta_pace:${id0(id)}`;
export const FAST = 1.1, SLOW = 0.8, SLOW_DAY = 10, STALE = 40 * 3600 * 1000;

export async function getBudget(db, id) { return Math.max(0, Number(await D.getSetting(db, budgetKey(id))) || 0); }
export async function saveBudget(db, id, v) {
  const n = Math.min(100_000_000_000, Math.max(0, Math.round(Number(String(v ?? "").replace(/[,\s원]/g, "")) || 0)));
  if (n !== (await getBudget(db, id))) await D.run(db, "DELETE FROM settings WHERE key=?", paceKey(id));     // 옛 예산으로 셈한 결과는 지움
  await D.setSetting(db, budgetKey(id), String(n));
  return n;
}
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

// past: 어제부터 거슬러 하루 광고비(최대 7일) · today: 오늘 쓴 돈 · spent: 이번 달 쓴 돈(오늘 포함)
export function pace({ budget, spent, past, today, date, hour }) {
  const [y, m, d] = date.split("-").map(Number), days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const left = days - d + (24 - hour) / 24;
  // 오늘 한 푼도 안 쓰고 있으면(아침 8시 뒤) 멈춘 것으로 보고 앞으로도 0 으로 셈
  const off = hour >= 8 && !(today > 0), a3 = off ? 0 : mean(past.slice(0, 3)), a7 = off ? 0 : mean(past);
  const forecast = spent + a3 * left, room = Math.max(0, budget - spent);
  const state = spent >= budget ? "over"
    : d >= 2 && forecast >= budget * FAST && spent + a7 * left >= budget * FAST ? "fast"      // 하루 이틀 튄 것은 제외: 3일 · 7일 평균이 모두 넘칠 때만
    : d >= SLOW_DAY && past.length >= 3 && forecast <= budget * SLOW ? "slow" : "ok";
  const outDay = state === "fast" && a3 > 0 ? Math.min(days, d + Math.floor(hour / 24 + room / a3)) : 0;
  return { month: date.slice(0, 7), day: d, days, budget, spent, forecast, daily: a3, perDay: room / left, state, outDay, off };
}
export const paceItem = (p, money) => p.state === "over"
  ? { type: "over", text: `이번 달 예산 ${money(p.budget)}을 다 썼습니다 (지금까지 ${money(p.spent)}). 광고는 계속 나가고 있을 수 있으니, 멈출지 예산을 늘릴지 고객사와 정해 주세요.` }
  : p.state === "fast"
    ? { type: "fast", text: `지금 속도면 이번 달 예산 ${money(p.budget)}을 ${p.outDay < p.days ? `${p.outDay}일쯤` : "말일 전에"} 다 씁니다. 말일까지 ${money(p.forecast)}쯤 쓰게 됩니다. 하루 ${money(p.perDay)}쯤으로 낮추면 말일까지 맞습니다.` }
    : null;

export async function savePace(db, id, p, currency, now) {
  await D.setSetting(db, paceKey(id), JSON.stringify({ ...p, currency, at: new Date(now).toISOString() }));
}
export async function getPace(db, id, now = Date.now()) {
  try {
    const v = JSON.parse((await D.getSetting(db, paceKey(id))) || "null");
    return v && v.month === new Date(now + 9 * 3600000).toISOString().slice(0, 7) && now - Date.parse(v.at) < STALE ? v : null;
  } catch { return null; }
}

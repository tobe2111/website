// 연락할 고객에게 '무엇을 언제 보냈는지': 문구를 복사한 때를 보낸 때로 본다. 보낸 고객이 답을 기다리는 동안 매일 같은 자리에 남아
// 누구에게 보냈는지 헷갈리지 않게 따로 접어 두고, 답이 없으면 며칠 뒤 다시 올린다. 열쇠: n네이버번호 · g구글번호 · m메타번호
import * as D from "./db.js";

const KEY = "ads_asked", DAY = 86400000, KEEP = 60 * DAY;
export const WAIT_HOT = 2, WAIT = 3;      // 급한 말(멈춤 · 충전 · 반려)은 2일, 나머지는 3일 기다린다
// 날마다 바뀌는 숫자는 같은 말로 본다 ('광고 5일째 멈춤' = '광고 6일째 멈춤')
export const sameAsk = (k) => String(k || "").replace(/\d+일째\s*/g, "").replace(/\d[\d,.]*/g, "#").trim().slice(0, 40);
export async function sentMap(db) {
  try { const v = JSON.parse((await D.getSetting(db, KEY)) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
export async function markSent(db, key, kinds, now = Date.now()) {
  const v = await sentMap(db);
  for (const k of Object.keys(v)) if (!(now - Date.parse(v[k] && v[k].at) < KEEP)) delete v[k];
  v[key] = { at: new Date(now).toISOString(), k: [...new Set((Array.isArray(kinds) ? kinds : []).slice(0, 5).map(sameAsk).filter(Boolean))] };
  await D.setSetting(db, KEY, JSON.stringify(v));
}
// {days, waiting, again} 또는 null. 보낸 뒤 새로 급한 일이 생기면 기다리지 않는다
export function sentState(rec, asks, now = Date.now()) {
  const at = Date.parse((rec && rec.at) || ""), had = new Set((rec && rec.k) || []);
  if (!Number.isFinite(at)) return null;
  const same = asks.filter((a) => had.has(sameAsk(a.k)));
  if (!same.length) return null;
  const age = (now - at) / DAY, wait = same.some((a) => a.hot) ? WAIT_HOT : WAIT;
  const waiting = age < wait && !asks.some((a) => a.hot && !had.has(sameAsk(a.k)));
  return { days: Math.max(0, Math.floor(age)), waiting, again: age >= wait };
}
export function sentWords(s) {
  const when = s.days ? `${s.days}일 전` : "오늘";
  return s.waiting ? `${when} 문구 복사 · 답을 기다리는 중` : s.again ? `${when}에 같은 말을 보냈는데 그대로입니다. 다시 보내거나 전화해 보세요` : `${when} 문구 복사 · 그 뒤 새로 급한 일이 생겼습니다`;
}

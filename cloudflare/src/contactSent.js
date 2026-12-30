// 연락할 고객에게 '무엇을 언제 보냈는지': 문구를 복사한 때를 보낸 때로 본다. 보낸 고객이 답을 기다리는 동안 매일 같은 자리에 남아
// 누구에게 보냈는지 헷갈리지 않게 따로 접어 두고, 답이 없으면 며칠 뒤 다시 올린다. 열쇠: n네이버번호 · g구글번호 · m메타번호
import * as D from "./db.js";
import { esc, chargeWords } from "./util.js";

const KEY = "ads_asked", DAY = 86400000, KEEP = 60 * DAY;
export const WAIT_HOT = 2, WAIT = 3;      // 급한 말(멈춤 · 충전 · 반려)은 2일, 나머지는 3일 기다린다
// 날마다 바뀌는 숫자는 같은 말로 본다 ('광고 5일째 멈춤' = '광고 6일째 멈춤')
export const sameAsk = (k) => String(k || "").replace(/\d+일째\s*/g, "").replace(/\d[\d,.]*/g, "#").trim().slice(0, 40);
// {열쇠: {할 말: 보낸 때}}. 처음 모양({at, k:[…]})으로 적힌 것도 읽는다
export async function sentMap(db) {
  try {
    const v = JSON.parse((await D.getSetting(db, KEY)) || "{}"), out = {};
    for (const [k, r] of Object.entries(v && typeof v === "object" && !Array.isArray(v) ? v : {})) if (r) out[k] = Array.isArray(r.k) ? Object.fromEntries(r.k.map((x) => [x, r.at])) : r;
    return out;
  } catch { return {}; }
}
// keys 여럿: 네이버 고객에 묶인 구글 · 메타 계정에도 함께 적어, 어느 화면에서 봐도 같게
export async function markSent(db, keys, kinds, now = Date.now()) {
  const v = await sentMap(db), at = new Date(now).toISOString(), add = (Array.isArray(kinds) ? kinds : []).slice(0, 5).map(sameAsk).filter(Boolean);
  for (const k of [keys].flat()) v[k] = { ...v[k], ...Object.fromEntries(add.map((x) => [x, at])) };
  for (const k of Object.keys(v)) {
    for (const x of Object.keys(v[k])) if (!(now - Date.parse(v[k][x]) < KEEP)) delete v[k][x];
    if (!Object.keys(v[k]).length) delete v[k];
  }
  await D.setSetting(db, KEY, JSON.stringify(v));
}
// {days, waiting, again} 또는 null. 할 말마다 따로 세고, 안 보낸 급한 일이 있으면 기다리지 않는다
export function sentState(rec, asks, now = Date.now()) {
  const age = (a) => (now - Date.parse((rec && rec[sameAsk(a.k)]) || "")) / DAY, on = (a) => age(a) < (a.hot ? WAIT_HOT : WAIT);
  const sent = asks.filter((a) => Number.isFinite(age(a)));
  if (!sent.length) return null;
  const waiting = sent.some(on) && !asks.some((a) => a.hot && !on(a));
  return { days: Math.max(0, Math.floor(Math.min(...sent.map(age)))), waiting, again: !waiting && sent.some((a) => !on(a)) };
}
// 다른 화면의 문구 복사 버튼에도 같은 기록을 남긴다. 버튼 속성과, 이미 보냈으면 그 말 한 줄
export const sentAttrs = (key, kinds, csrf) => `data-asked="${esc(key)}" data-asked-kinds="${esc(JSON.stringify([kinds].flat()))}" data-csrf="${esc(csrf)}"`;
export function sentLine(rec, key, kind, hot = true) {
  const s = sentState(rec, [{ k: kind, hot }]);
  return `<span class="ads-sub2" data-asked-line="${esc(key)}">${s ? esc(sentWords(s)) : ""}</span>`;
}
export function sentWords(s) {
  const when = s.days ? `${s.days}일 전` : "오늘";
  return s.waiting ? `${when} 문구 복사 · 답을 기다리는 중` : s.again ? `${when}에 같은 말을 보냈는데 그대로입니다. 다시 보내거나 전화해 보세요` : `${when} 문구 복사 · 그 뒤 새로 급한 일이 생겼습니다`;
}
// 광고주 한 줄(channelRows)에서 이미 물어보고 답을 기다리는 것: {alert 멈춤 · 충전, margin, calls, track}. '오늘 할 일'과 첫 화면 숫자에서 뺀다
export function rowWaits(rec, r, now = Date.now()) {
  const on = (k, hot = false) => { const s = sentState(rec, [{ k, hot }], now); return !!(s && s.waiting); };
  const alerts = [["", r.naver], ["구글 ", r.google], ["메타 ", r.meta]].filter(([, c]) => c && c.alert && (c.alert.type === "stopped" || c.alert.type === "balance"));
  const kind = (m, al) => (al.type === "stopped" || al.gone ? `${m}광고 멈춤` : chargeWords({ daysLeft: al.days }).k);
  const tag = [r.naver && r.naver.cost > 0 && ["install", "silent"].includes(r.naver.track) && ["추적 코드"], ...[["구글", r.google], ["메타", r.meta]].map(([m, c]) => c && c.ai && c.cost > 0 && !c.tracked && !c.counted && [`${m} 태그 확인`, `${m} 성과 확인`])].filter(Boolean);
  return { alert: alerts.length > 0 && alerts.every(([m, c]) => on(kind(m, c.alert), true)), margin: on("마진율"), calls: on("전화 건수"), track: tag.length > 0 && tag.every((l) => l.some((k) => on(k))) };
}

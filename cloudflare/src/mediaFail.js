// 구글 · 메타 계정마다 오늘 아침 분석을 하지 못한 까닭. 예전엔 메일에 이름만 적고 'GitHub 실행 기록을 보라'고 해, 개발자가 아니면 아무것도 할 수 없었다
// settings 'media_fail:g번호' · 'media_fail:m번호' = {why, code 오류 이름, at 처음, last 마지막}. 새 리포트가 오면 지운다
import * as D from "./db.js";
import { esc } from "./util.js";

const PRE = "media_fail:", H = 3600000, SHOW = 36 * H, NAME = { g: "구글", m: "메타" };
const read = (v) => { try { const x = JSON.parse(v); return x && Number.isFinite(Date.parse(x.last)) ? x : null; } catch { return null; } };
export async function saveMediaFail(db, key, v, now = Date.now()) {
  const old = read(await D.getSetting(db, PRE + key)), last = new Date(now).toISOString();
  const why = ["key", "login", "off", "busy"].includes(v && v.why) ? v.why : "other", code = String((v && v.code) || "").replace(/[^\w.-]/g, "").slice(0, 60);
  await D.setSetting(db, PRE + key, JSON.stringify({ why, code, at: old && now - Date.parse(old.last) < SHOW ? old.at : last, last }));
}
export const clearMediaFail = (db, key) => D.run(db, "DELETE FROM settings WHERE key=?", PRE + key).catch(() => {});
// 지금도 풀리지 않은 것 {g번호: {why, code, days}}
export async function mediaFails(db, now = Date.now()) {
  const out = {};
  for (const r of await D.all(db, "SELECT key, value FROM settings WHERE key LIKE 'media_fail:%'").catch(() => [])) {
    const x = read(r.value);
    if (x && now - Date.parse(x.last) <= SHOW) out[r.key.slice(PRE.length)] = { why: x.why, code: x.code || "", days: Math.floor((now - Date.parse(x.at) + H) / (24 * H)) };      // 아침 실행이 어제보다 조금 일러도 하루로 셈
  }
  return out;
}
export function mediaWhy(k, x) {
  const m = NAME[k[0]];
  if (!x) return "분석이 시작되지 않았거나 중간에 멈췄습니다. 내일 아침 저절로 다시 합니다. 내일도 같으면 Claude 에게 확인을 부탁해 주세요";
  return { key: `우리에게 이 광고 계정을 볼 권한이 없습니다. ${m} 광고 화면에서 '연결 확인'을 눌러 보고, 그대로면 광고주에게 연결을 끊었는지 물어봐 주세요`,
    login: `${m} 로그인 열쇠가 듣지 않습니다. 운영사 콘솔의 키와 연결에서 ${m} 열쇠를 새로 넣어 주세요`,
    off: "광고 계정이 사용 중지되었거나 결제 설정이 끝나지 않았습니다. 광고주에게 결제 수단과 계정 상태를 확인해 달라고 해 주세요",
    busy: `${m}가 바쁘거나 하루 요청 한도에 걸렸습니다. 다음 실행 때 저절로 다시 합니다` }[x.why]
    || `분석 도중 오류가 났습니다${x.code ? ` (오류 이름: ${x.code})` : ""}. 이틀 넘게 이어지면 이 글을 그대로 Claude 에게 보내 주세요`;
}
const ago = (d) => (d > 0 ? ` (${d}일째)` : "");
// 계정 카드 안 안내
export const mediaFailNote = (k, x) => (x ? `<p class="flash flash-warn"><b>오늘 분석을 하지 못했습니다</b>${ago(x.days)}: ${esc(mediaWhy(k, x))}.</p>` : "");
// 아침 점검 메일에 적는 줄: 까닭이 같은 계정끼리 묶음. rows [{k, name}]
export function failLines(rows, fails) {
  const by = new Map();
  for (const r of rows) { const t = mediaWhy(r.k, fails[r.k]); by.set(t, [...(by.get(t) || []), r.name]); }
  return [...by].map(([t, l]) => `오늘 아침 분석이 안 올라온 계정 ${l.length}곳: ${l.slice(0, 10).join(", ")}${l.length > 10 ? " 외" : ""}. ${t}.`);
}
// '오늘 할 일' 한 줄: 저절로 풀리는 첫날 것은 빼고. rows [{k, name}] (연결이 끊긴 것으로 이미 적은 계정은 부르는 쪽에서 뺌)
export function mediaFailTodo(rows, fails) {
  const l = rows.filter((r) => fails[r.k] && (["key", "login", "off"].includes(fails[r.k].why) || fails[r.k].days >= 1));
  return l.length ? `<b>구글 · 메타 분석이 안 되는 계정 ${l.length}곳</b>: 누르면 까닭과 할 일이 보입니다. ${l.slice(0, 4).map((r) => `<a href="/super/${r.k[0] === "g" ? "gads" : "meta"}#${r.k[0]}-${r.k.slice(1)}">${esc(r.name)}</a>${ago(fails[r.k].days)}`).join(", ")}${l.length > 4 ? ` 외 ${l.length - 4}곳` : ""}` : "";
}

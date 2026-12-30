// 네이버 아침 분석을 하지 못한 고객과 까닭. 예전엔 콘솔에 실패 '개수'만 왔고, 권한이 끊긴 고객은 '건너뜀'이라 개수에도 없었다.
// 묶음 여러 개가 같은 때 알려 오므로 고객마다 따로 적는다 (settings 'ads_fail:고객번호' = {why, at 처음, last 마지막})
import * as D from "./db.js";
import { esc, callName, KAKAO_CHAT } from "./util.js";
import { sentLine, sentAttrs } from "./contactSent.js";

const PRE = "ads_fail:", H = 3600000, SHOW = 36 * H;
const WHY = ["key", "busy", "other"];
const read = (v) => { try { const x = JSON.parse(v); return x && Number.isFinite(Date.parse(x.last)) ? x : null; } catch { return null; } };
const seenAt = (c) => Date.parse((c && c.last_at) || "");
// 리포트가 실패한 때보다 새것이면 풀린 것. 리포트를 올린 뒤 메일만 실패한 날은 분석 실패가 아니라 6시간을 봐준다
const solved = (c, x) => seenAt(c) > Date.parse(x.last) - 6 * H;

export async function saveFails(db, list, now = Date.now()) {
  for (const f of (Array.isArray(list) ? list : []).slice(0, 200)) {
    const id = String((f && f.id) || "");
    if (!/^\d{1,20}$/.test(id)) continue;
    const c = await D.first(db, "SELECT last_at FROM ads_clients WHERE customer_id=?", id);
    if (!c) continue;
    const old = read(await D.getSetting(db, PRE + id)), last = new Date(now).toISOString();
    const cont = old && !solved(c, old) && now - Date.parse(old.last) < SHOW;      // 어제에 이어 또 실패
    await D.setSetting(db, PRE + id, JSON.stringify({ why: WHY.includes(f.why) ? f.why : "other", at: cont ? old.at : last, last }));
  }
}
// 지금도 분석이 안 되는 고객 [{c, why, days}] (맡은 고객만)
export async function failList(db, clients, now = Date.now()) {
  const m = new Map((await D.all(db, "SELECT key, value FROM settings WHERE key LIKE 'ads_fail:%'")).map((r) => [r.key.slice(PRE.length), read(r.value)]));
  return clients.flatMap((c) => {
    const x = m.get(String(c.customer_id)), on = c.managed == null || Number(c.managed) === 1;
    return !x || !on || solved(c, x) || now - Date.parse(x.last) > SHOW ? [] : [{ c, why: x.why, days: Math.floor((now - Date.parse(x.at)) / (24 * H)) }];
  });
}
export const failWhy = (c, why) => (why === "key" ? (c.naver_creds ? "고객이 준 열쇠로 들어갈 수 없습니다. 열쇠를 지웠거나 새로 만든 것일 수 있습니다" : "우리 열쇠로 이 광고 계정에 들어갈 수 없습니다. 고객이 관리 권한을 끊은 것일 수 있습니다")
  : why === "busy" ? "네이버가 응답하지 않았습니다. 다음 실행 때 저절로 다시 합니다" : "분석 도중 오류가 났습니다. 이틀 넘게 이어지면 Claude 에게 확인을 부탁해 주세요");
export function failAsk(c) {
  return `[유어팀 광고 리포트] ${callName(c.name || c.naver_name, "사장님")}, 네이버 광고 계정에 저희가 들어갈 수 없게 되어 매일 아침 하던 분석이 멈췄습니다. 광고 자체를 저희가 끄거나 바꾼 것은 아닙니다.\n\n혹시 네이버 광고시스템에서 ${c.naver_creds ? "API 열쇠를 지우거나 새로 만드셨나요?" : "유어팀에 주신 관리 권한을 끊으셨나요?"}\n\n계속 봐 드려도 괜찮으시면 답장 주세요. 다시 연결하는 방법을 안내해 드리겠습니다. 일부러 끊으신 거라면 그렇다고만 알려 주셔도 됩니다.\n\n카카오톡 채팅: ${KAKAO_CHAT}`;
}
const K = "네이버 연결 확인", ago = (d) => (d > 0 ? ` (${d}일째)` : "");
export function failPanel(list, sent, csrf) {
  if (!list.length) return "";
  return `<section class="panel panel-accent" id="ads-fails"><h2 class="panel-title">분석하지 못한 고객 <span class="badge badge-no">${list.length}곳</span></h2>
    <ul class="ads-todo">${list.map(({ c, why, days }) => { const key = `n${c.customer_id}`; return `<li><div><b>${esc(c.name || c.naver_name)}</b>${ago(days)}<span class="ads-sub2" style="white-space:normal">${esc(failWhy(c, why))}</span>${why === "key" ? sentLine(sent[key], key, K, false) : ""}</div>
      ${why === "key" ? `<button type="button" class="btn btn-ghost btn-xs" style="margin-left:auto" ${sentAttrs(key, K, csrf)} data-copy="${esc(failAsk(c))}">고객에게 물어볼 문구 복사</button>` : ""}</li>`; }).join("")}</ul></section>`;
}
// '모든 매체 한눈에' 할 일: 사람이 풀어야 하는 것만 (네이버가 바빠 하루 못 한 것은 저절로 풀림)
export function failTodo(list) {
  const l = list.filter((x) => x.why === "key" || x.days >= 1);
  return l.length ? `<b>네이버 분석이 안 되는 광고주 ${l.length}곳</b>: 까닭과 보낼 문구를 <a href="/super/ads#ads-fails">네이버 광고 화면</a>에서 보세요. ${l.slice(0, 4).map((x) => `${esc(x.c.name || x.c.naver_name)}${ago(x.days)}`).join(", ")}${l.length > 4 ? ` 외 ${l.length - 4}곳` : ""}` : "";
}

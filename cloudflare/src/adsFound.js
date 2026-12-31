// 우리 열쇠로 보이는데 아직 분석하지 않는 구글 · 메타 광고 계정: '오늘 할 일'에 알리고, 분석할 필요가 없는 곳은 목록에서 뺀다
// (빼는 길이 없으면 날마다 같은 할 일이 남는다). 뺀 것은 언제든 되돌린다. 광고나 매체 연결은 건드리지 않는다.
import * as D from "./db.js";
import * as F from "./mediaFail.js";
import * as G from "./googleAds.js";
import * as M from "./metaAds.js";
import { esc } from "./util.js";

const SKIP_KEY = "ads_found_skip";
export async function skipSet(db) {
  try { const v = JSON.parse((await D.getSetting(db, SKIP_KEY)) || "[]"); return new Set(Array.isArray(v) ? v.map(String) : []); } catch { return new Set(); }
}
// kind: "g" | "m". 화면에 보여 줄 것과 뺀 것으로 나눈다
export async function splitFound(db, kind, list) {
  const s = await skipSet(db);
  return { found: list.filter((a) => !s.has(kind + a.id)), skipped: list.filter((a) => s.has(kind + a.id)) };
}
// 목록 양식이 '빼기' · '다시 보기'로 온 것이면 처리하고 {msg, err}, 추가 요청이면 null. names 에 있는 번호만
export async function skipFromForm(db, kind, form, names) {
  const v = form.get("skip");
  if (v !== "1" && v !== "0") return null;
  const ids = [...new Set(form.getAll("id").map(String))].filter((id) => names.has(id)), s = await skipSet(db);
  if (!ids.length) return { msg: "계정을 먼저 골라 주세요.", err: true };
  for (const id of ids) if (v === "1") s.add(kind + id); else s.delete(kind + id);
  await D.setSetting(db, SKIP_KEY, JSON.stringify([...s]));
  return { msg: v === "1" ? `${ids.length}곳을 목록에서 뺐습니다. 분석하지 않고, 할 일에도 띄우지 않습니다.` : `${ids.length}곳을 목록에 다시 넣었습니다.`, err: false };
}
export const skipButton = `<button class="btn btn-ghost btn-sm" name="skip" value="1">고른 계정 목록에서 빼기</button>`;
export function skippedList(skipped, action, csrf) {
  if (!skipped.length) return "";
  return `<details class="ads-help"><summary>목록에서 뺀 계정 ${skipped.length}곳</summary><ul class="ads-todo">${skipped.map((a) => `<li><div><b>${esc(a.name || "이름 없는 계정")}</b><span class="ads-sub2">${esc(a.id)}</span></div>
      <form method="post" action="${esc(action)}" class="inline-form" style="margin-left:auto"><input type="hidden" name="_csrf" value="${esc(csrf)}" /><input type="hidden" name="skip" value="0" /><input type="hidden" name="id" value="${esc(a.id)}" /><button class="btn btn-ghost btn-xs" aria-label="${esc(`${a.name || a.id} 다시 보기`)}">다시 보기</button></form></li>`).join("")}</ul></details>`;
}
// 구글: 매일 아침 점검이 찾아 둔 목록에서 아직 등록하지 않은 것
export async function googleFound(db, accounts) {
  let w = null;
  try { w = JSON.parse((await D.getSetting(db, G.GADS_WATCH_KEY)) || "null"); } catch {}
  const have = new Set(accounts.map((a) => G.digits(a.customer_id)));
  return ((w && Array.isArray(w.found) && w.found) || []).filter((c) => c && G.validCid(c.id) && !have.has(String(c.id)));
}
// 구글 · 메타 계정 연결이 막힌 곳: 구글은 수락을 기다리는 곳과 끊긴 · 거절된 곳을 나눠 (할 일이 서로 다르다)
export async function linkTodo(db, now = Date.now()) {
  const [fails, waits, list, cuts, metas] = await Promise.all([F.mediaFails(db, now), G.linkWaits(db), G.listAccounts(db), M.metaCuts(db), M.listAccounts(db)]);
  const on = list.filter((a) => Number(a.managed) && waits[G.digits(a.customer_id)]).map((a) => ({ a, w: waits[G.digits(a.customer_id)] }));
  const line = (rows) => rows.slice(0, 4).map(({ a, w }) => { const d = Math.floor((now - Date.parse(w.at)) / 86400000); return `<a href="/super/gads#g-${esc(G.digits(a.customer_id))}">${esc(a.name || G.dashed(a.customer_id))}</a>${d > 0 ? ` (${d}일째)` : ""}`; }).join(", ") + (rows.length > 4 ? ` 외 ${rows.length - 4}곳` : "");
  const wait = on.filter((x) => x.w.st === "PENDING"), cut = on.filter((x) => x.w.st !== "PENDING"), out = [];
  if (cut.length) out.push(`<b>구글 연결이 끊긴 광고주 ${cut.length}곳</b>: 분석이 멈춰 있습니다. 광고주에게 확인하고 연결 초대를 다시 보내 주세요. ${line(cut)}`);
  if (wait.length) out.push(`<b>구글 연결 수락을 기다리는 광고주 ${wait.length}곳</b>: 수락해야 분석이 시작됩니다. 수락 방법을 카톡으로 보내 주세요. ${line(wait)}`);
  const off = metas.filter((a) => a.managed && cuts[M.digits(a.account_id)]);
  if (off.length) out.push(`<b>메타 접근 권한이 풀린 광고주 ${off.length}곳</b>: 분석이 멈춰 있습니다. 우리 비즈니스 설정의 배정을 먼저 보고, 그대로라면 광고주에게 물어보세요. ${off.slice(0, 4).map((a) => { const d = Math.floor((now - Date.parse(cuts[M.digits(a.account_id)].at)) / 86400000); return `<a href="/super/meta#m-${esc(a.account_id)}">${esc(a.name || `act_${a.account_id}`)}</a>${d > 0 ? ` (${d}일째)` : ""}`; }).join(", ")}${off.length > 4 ? ` 외 ${off.length - 4}곳` : ""}`);
  const more = F.mediaFailTodo([...list.filter((a) => Number(a.managed) && !waits[G.digits(a.customer_id)]).map((a) => ({ k: `g${G.digits(a.customer_id)}`, name: a.name || G.dashed(a.customer_id) })),
    ...metas.filter((a) => a.managed && !cuts[M.digits(a.account_id)]).map((a) => ({ k: `m${M.digits(a.account_id)}`, name: a.name || `act_${a.account_id}` }))], fails);
  if (more) out.push(more);
  return out;
}
// '모든 매체 한눈에' 할 일 한 줄. 메타는 지금 광고 중인 것만 센다 (쉬는 계정까지 재촉하지 않게)
export async function foundTodo(db) {
  const [ga, ma] = await Promise.all([G.listAccounts(db), M.listAccounts(db)]);
  const [g, m] = await Promise.all([googleFound(db, ga).then((l) => splitFound(db, "g", l)), M.foundAccounts(db, new Set(ma.map((a) => a.account_id))).then((l) => splitFound(db, "m", l))]);
  const run = m.found.filter((a) => a.active === true), part = [];
  if (g.found.length) part.push(`<a href="/super/gads#gads-found">구글 ${g.found.length}곳</a>`);
  if (run.length) part.push(`<a href="/super/meta#meta-found">메타 ${run.length}곳 (광고 중)</a>`);
  return part.length ? `<b>아직 분석하지 않는 광고 계정 ${g.found.length + run.length}곳</b>: 우리 고객이면 추가하고, 아니면 목록에서 빼 주세요. ${part.join(", ")}` : "";
}

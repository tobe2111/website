// 쉬는 기간의 끄기 · 켜기: 켜져 있는 네이버 캠페인을 한 번에 끄고, 그때 켜져 있던 것만 다시 켠다 (운영사만).
// 예전엔 네이버에 들어가 켜진 캠페인을 적어 두고 하나씩 끈 뒤 나중에 같은 것만 켜야 해, 빠뜨리거나 원래 꺼 둔 것까지 켜기 쉬웠다 (01-02)
// 저절로 끄고 켜지는 않는다. 운영사가 누를 때만, 체크한 것만 바꾼다
import * as D from "./db.js";
import { esc } from "./util.js";
import { html, back, notFoundResponse } from "./http.js";
import { layout } from "./render.js";
import { getClient, withCreds, takeLock } from "./ads.js";
import { naverCall, naverAdsReady, putObject } from "./naverAds.js";
import { kstDay, planWords, restPlans, setRest, setRestPlan } from "./adsRest.js";
import { sameOrigin } from "./gadsPages.js";

const KEY = (cid) => `ads_rest_camps:${cid}`, MAX = 20;      // MAX: 한 번에 바꾸는 수 (워커가 한 요청에 부를 수 있는 바깥 주소 수에 한도가 있음)
const ID = /^cmp-[A-Za-z0-9-]{1,60}$/, locked = (x) => x.userLock === true || x.userLock === 1;
// 꺼 둔 기록 {at, full, list: [{id, name}]}. full = 그때 켜진 캠페인이 하나도 남지 않았음
export async function heldCamps(db, cid) {
  try { const v = JSON.parse((await D.getSetting(db, KEY(cid))) || "null"); return v && Array.isArray(v.list) && v.list.length ? v : null; } catch { return null; }
}
// 이번 쉬는 기간에 맞춰 이미 다 껐는지: 전날 '오늘 밤 꺼 주세요'를 거두는 데 씀. 지난 연휴의 묵은 기록은 치지 않는다
export const offDone = (held, plan) => !!(held && held.full && plan && Date.parse(held.at) >= Date.parse(`${plan.from}T00:00:00+09:00`) - 86400000);
export async function offDoneMap(db, plans) {
  const out = {};
  for (const [k, p] of Object.entries(plans)) if (k[0] === "n") out[k] = offDone(await heldCamps(db, k.slice(1)), p);
  return out;
}
async function camps(env, c, opts) {
  const o = await withCreds(env, c, opts);
  if (c.naver_creds && !o.creds) return { error: "저장한 네이버 키를 열지 못했습니다. 고객 설정에서 키를 다시 넣어 주세요." };
  if (!naverAdsReady(env, o.creds)) return { error: "네이버 광고 API 키가 없어 여기서 끄고 켤 수 없습니다. 네이버 광고 화면에서 직접 해 주세요." };
  const r = await naverCall(env, c.customer_id, "GET", "/ncc/campaigns", o);
  if (!r.ok || !Array.isArray(r.data)) return { error: r.error || "네이버가 알아볼 수 없는 답을 보냈습니다. 잠시 뒤 다시 해 주세요." };
  return { o, list: r.data.filter((x) => x && ID.test(String(x.nccCampaignId || "")) && String(x.status || "").toUpperCase() !== "DELETED") };
}
// on=false 끄기 · true 켜기. ids 는 화면에서 체크한 것. 바꾼 뒤 네이버를 다시 읽어 정말 바뀐 것만 센다
export async function switchCamps(env, db, c, ids, on, opts = {}) {
  const lock = `restcamps:${c.customer_id}`;
  if (!(await takeLock(db, lock))) return { error: "방금 누른 것을 처리하고 있습니다. 2분 뒤에 다시 봐 주세요." };
  try {
    const now0 = await camps(env, c, opts);
    if (now0.error) return now0;
    const held = (await heldCamps(db, c.customer_id)) || { at: "", list: [] }, pick = new Set(ids.map(String)), heldIds = new Set(held.list.map((x) => x.id));
    // 켤 때는 여기서 꺼 둔 것만: 원래 꺼져 있던 캠페인은 켜지 않는다
    const all = now0.list.filter((x) => pick.has(String(x.nccCampaignId)) && locked(x) === on && (!on || heldIds.has(String(x.nccCampaignId)))), todo = all.slice(0, MAX);
    if (!todo.length) return { error: on ? "켤 캠페인이 없습니다. 이미 켜져 있거나 네이버에서 지워졌습니다." : "끌 캠페인이 없습니다. 이미 모두 꺼져 있습니다." };
    const save = (list, full) => D.setSetting(db, KEY(c.customer_id), JSON.stringify({ at: new Date().toISOString(), full, list }));
    const add = todo.map((x) => ({ id: String(x.nccCampaignId), name: String(x.name || "").slice(0, 100) }));
    // 끄기 전에 먼저 적는다: 끈 뒤 적다가 끊기면 무엇을 켜야 하는지 모르게 됨
    if (!on) await save([...held.list.filter((x) => !add.some((y) => y.id === x.id)), ...add], false);
    let err = "";
    for (const x of todo) { const r = await putObject(env, c.customer_id, "campaign", { ...x, userLock: !on }, "userLock", now0.o); if (!r.ok) { err = err || r.error; if (r.status === 401 || r.status === 403) break; } }
    const after = await camps(env, c, opts);
    if (after.error) return { error: `네이버에 보냈지만 바뀌었는지 확인하지 못했습니다. 이 화면을 새로 열어 봐 주세요. ${after.error}` };
    const st = new Map(after.list.map((x) => [String(x.nccCampaignId), locked(x)])), ok = add.filter((x) => st.get(x.id) === !on), bad = add.filter((x) => st.has(x.id) && st.get(x.id) === on);
    // 기록에는 지금도 꺼져 있는 것만 남긴다
    const rest = ((await heldCamps(db, c.customer_id)) || { list: [] }).list.filter((x) => st.get(x.id) === true), full = !after.list.some((x) => !locked(x));
    if (rest.length) { if (on) await D.setSetting(db, KEY(c.customer_id), JSON.stringify({ ...held, full: false, list: rest })); else await save(rest, full); }
    else await D.run(db, "DELETE FROM settings WHERE key=?", KEY(c.customer_id));
    return { ok: ok.length, bad: bad.map((x) => x.name), more: all.length - todo.length, left: rest.length, full, err };
  } finally { await D.run(db, "DELETE FROM ads_limits WHERE k=?", lock).catch(() => {}); }
}

const here = (c) => `/super/ads/client/${c.customer_id}/switch`;
export const switchLink = (cid, label = "캠페인 끄기 · 켜기") => `<a class="btn btn-primary btn-xs" href="/super/ads/client/${esc(cid)}/switch">${esc(label)}</a>`;
export async function superRestSwitch(ctx) {
  const c = await getClient(ctx.db, ctx.params.id);
  if (!c) return notFoundResponse(ctx);
  const [r, held, plans] = await Promise.all([camps(ctx.env, c, ctx.opts || {}), heldCamps(ctx.db, c.customer_id), restPlans(ctx.db)]), q = ctx.query, plan = plans[`n${c.customer_id}`];
  const name = c.name || c.customer_id, form = (op, list, btn, ask, cls) => `<form method="post" action="${esc(here(c))}" data-confirm="${esc(ask)}"><input type="hidden" name="_csrf" value="${esc(ctx.csrf || "")}" /><input type="hidden" name="op" value="${op}" />
    <ul class="ads-todo">${list.map((x) => `<li><label class="ads-check"><input type="checkbox" name="c" value="${esc(x.id)}" checked /> ${esc(x.name || x.id)}</label></li>`).join("")}</ul><button class="btn ${cls}">${btn}</button></form>`;
  let inner;
  if (r.error) inner = `<section class="panel"><p>${esc(r.error)}</p><p><a class="btn btn-primary btn-sm" href="">다시 불러오기</a></p></section>`;
  else {
    const at = (x) => ({ id: String(x.nccCampaignId), name: String(x.name || "") }), on = r.list.filter((x) => !locked(x)).map(at), off = new Set(r.list.filter(locked).map((x) => String(x.nccCampaignId)));
    const back_ = ((held && held.list) || []).filter((x) => off.has(x.id)), other = off.size - back_.length;
    const offBox = on.length ? `<section class="panel"><h2>지금 켜져 있는 캠페인 ${on.length}개</h2><p class="panel-hint">어떤 것이 켜져 있었는지 적어 두고, 나중에 그것만 다시 켤 수 있습니다. 끄면 그때부터 광고가 나가지 않습니다.</p>${form("off", on, "체크한 캠페인 끄기", `${name}: 체크한 캠페인을 지금 끌까요? 지금부터 광고가 멈춥니다.`, "btn-danger")}</section>`
      : `<section class="panel"><h2>켜져 있는 캠페인이 없습니다</h2></section>`;
    const onBox = back_.length ? `<section class="panel"><h2>여기서 꺼 둔 캠페인 ${back_.length}개</h2><p class="panel-hint">${esc(kstDay(Date.parse(held.at) || Date.now()))}에 껐습니다. 켜면 바로 광고비가 나갈 수 있습니다. 충전금도 확인해 주세요.</p>${form("on", back_, "체크한 캠페인 다시 켜기", `${name}: 체크한 캠페인을 지금 켤까요? 바로 광고비가 나갈 수 있습니다.`, "btn-primary")}</section>` : "";
    inner = `${onBox}${offBox}${other > 0 ? `<p class="panel-hint">이 밖에 원래 꺼져 있던 캠페인이 ${other}개 있습니다. 여기서는 켜지 않습니다.</p>` : ""}`;
  }
  const msg = q.get("msg") || "";
  const body = `<section class="section"><div class="container"><p><a href="/super/ads#c-${esc(c.customer_id)}">← 네이버 광고</a></p><h1>${esc(name)} 캠페인 끄기 · 켜기</h1>
    ${msg ? `<p class="flash ${q.get("err") ? "flash-err" : "flash-ok"}">${esc(msg)}</p>` : ""}
    <p>${plan ? `<b>${esc(planWords(plan))}</b>로 정해 두었습니다. 때가 되면 알려 드리지만 저절로 끄고 켜지는 않습니다.` : "정해 둔 쉬는 기간이 없습니다. 고객 카드의 '쉬는 기간 정해 두기'에 다시 켤 날을 적어 두면 그날 알려 드립니다."}</p>${inner}</div></section>`;
  return html(layout({ title: `${name} 캠페인 끄기 · 켜기`, console: "super", user: ctx.user, body, csrf: ctx.csrf }), 200, { "cache-control": "no-store" });
}
export async function superRestSwitchPost(ctx) {
  const c = await getClient(ctx.db, ctx.params.id);
  if (!c) return notFoundResponse(ctx);
  const f = ctx.form || new URLSearchParams(), op = String(f.get("op") || ""), to = here(c), key = `n${c.customer_id}`;
  if (!sameOrigin(ctx)) return back(to, "다른 사이트에서 보낸 요청은 받지 않습니다.", true);
  const ids = f.getAll("c");
  if (!["on", "off"].includes(op) || !ids.length) return back(to, "캠페인을 하나 이상 체크해 주세요.", true);
  const on = op === "on", r = await switchCamps(ctx.env, ctx.db, c, ids, on, ctx.opts || {});
  if (r.error) return back(to, r.error, true);
  // 다 켰으면 쉼이 끝난 것. 아직 시작하지 않은 쉬는 기간(끄기를 물렀을 때)은 남겨 둔다
  if (on && r.ok && !r.left) {
    const p = (await restPlans(ctx.db))[key];
    await setRest(ctx.db, key, false);
    if (p && p.from > kstDay(Date.now())) await setRestPlan(ctx.db, key, p);
  }
  await D.run(ctx.db, "DELETE FROM settings WHERE key IN ('ads_todo_cache','admin_bridge_ads2')").catch(() => {});
  await D.logAudit(ctx.db, { associationId: null, userId: ctx.user ? ctx.user.id : null, actorName: (ctx.user && ctx.user.name) || "운영사", action: on ? "광고캠페인켜기" : "광고캠페인끄기", detail: `고객번호 ${c.customer_id} · ${r.ok}개${r.bad.length ? ` · 실패 ${r.bad.length}개` : ""}` }).catch(() => {});
  const w = on ? "켰습니다" : "껐습니다";
  const msg = `${r.ok ? `캠페인 ${r.ok}개를 ${w}.` : ""}${r.bad.length ? ` ${r.bad.length}개는 바뀌지 않았습니다 (${r.bad.slice(0, 3).join(", ")}). ${r.err}` : ""}${r.more ? ` 한 번에 ${MAX}개까지라 ${r.more}개가 남았습니다. 한 번 더 눌러 주세요.` : ""}`.trim();
  return back(to, msg || "바뀐 것이 없습니다.", !!r.bad.length || !r.ok);
}

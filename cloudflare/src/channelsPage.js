// 모든 매체 한눈에: 광고주 한 줄에 네이버 · 구글 · 메타의 광고비와 '광고로 남은 돈'을 나란히 (운영사 전용, 읽기만).
// 숫자는 각 매체의 최신 리포트(보통 지난 28일)를 그대로 쓴다. 새로 계산하지 않는다.
// 네이버 리포트 안의 메타 · 구글 칸(revate naverads channels.attach)과 구글 AI 리포트(gads_reports)가 둘 다 있으면
// 구글 AI 리포트를 쓴다 (구매 전환만 · 원가 반영이 더 정확).
import { adsSide } from "./adsNav.js";
import { esc, kstStamp, leadConv, clientName } from "./util.js";
import { layout, assetUrl, flash } from "./render.js";
import { html, back } from "./http.js";
import * as D from "./db.js";
import * as A from "./ads.js";
import { getLive, liveAlerts } from "./adsLive.js";
import { restMap, restingOf, restPlans, planOn, planWords } from "./adsRest.js";
import { foundTodo, linkTodo } from "./adsFound.js";
import { failList, failTodo } from "./adsFail.js";
import { sentMap, rowWaits } from "./contactSent.js";
import * as G from "./googleAds.js";
import * as M from "./metaAds.js";
import { contactList, contactPanel, restPanel } from "./contactPlan.js";
import { publicOrigin } from "./adsPages.js";
import { monthRows, monthBox } from "./monthBox.js";
import { holidayRows, holidayBox, holidayAsks, holidayKey, mediaPlanTodo } from "./holidayAsk.js";
import { plain, linkKey, linkOks, setLinkOk, siteKeys, linkDoubt, DOUBT } from "./linkCheck.js";

const NOSTORE = { "cache-control": "no-store" };
const won = (n) => `${Math.round(Number(n) || 0).toLocaleString("ko-KR")}원`;
const pct = (n) => `${Math.round((Number(n) || 0) * 100).toLocaleString("ko-KR")}%`;
const stamp = (iso) => (iso ? kstStamp(iso, { year: false }) : "");
const DAY = 86400000;
// 날짜별 광고비에서 마지막으로 나간 뒤 지난 날 (연락할 고객이 전화 건수를 묻는 기준과 같게)
const idleDays = (daily) => { const d = Array.isArray(daily) ? daily.filter((x) => x && x.date) : []; let n = 0; while (n < d.length && !(Number(d[d.length - 1 - n].cost) > 0)) n++; return n; };

const SIDE = adsSide("channels");

// 한 매체 칸: {cost, sales, profit|null, tracked, why, alert, at, days, link}
// known: 마진율을 사람이 넣었는지. 모르면 이익 · 손해를 말하지 않는다 (기본 마진으로 계산한 손해를 사실처럼 보이지 않게)
function cellOf(rep, link, known = true, now = Date.now(), noSales = "매출 기록 없음") {
  if (!rep || !rep.totals) return null;
  const t = rep.totals, prof = rep.mode === "profit", tracked = prof || Number(t.sales) > 0, al = Array.isArray(rep.alerts) ? rep.alerts.filter(Boolean) : [];
  const fresh = now - Date.parse(rep.generatedAt || "") < 2 * DAY;      // 오래된 리포트의 잔액 · 멈춤은 지금과 다름
  const bal = al.find((x) => x.type === "balance" && Number.isFinite(Number(x.daysLeft)));
  return { cost: Number(t.cost) || 0, sales: Number(t.sales) || 0, tracked, profit: prof && known ? Number(t.profit) || 0 : null,
    why: !tracked ? noSales : !known ? "마진 확인 전" : prof ? "" : "판매가 적어 계산 전",
    alert: !fresh ? null : al.some((x) => x.type === "stopped") ? { type: "stopped", days: Number(al.find((x) => x.type === "stopped").days) || 0, why: al.find((x) => x.type === "stopped").why || "" } : bal ? { type: "balance", days: Number(bal.daysLeft), gone: Number(bal.stoppedDays) || 0 } : null,
    at: rep.generatedAt || "", days: Number((rep.period || {}).days) || 0, link,
    // 날짜별 광고비 (운영사 첫 화면의 '날마다 쓴 돈'). 리포트에 있는 매체만
    daily: (Array.isArray(rep.daily) ? rep.daily : []).filter((d) => d && /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || ""))).slice(-28).map((d) => [d.date, Number(d.cost) || 0]),
    // 승인해 바꾼 뒤 나빠진 변경 (되돌린 것은 다음 리포트에서 빠지고, 차이가 작아 우연일 수 있는 것은 세지 않는다)
    worse: (Array.isArray(rep.effects) ? rep.effects : []).filter((e) => e && e.verdict === "나빠짐" && !e.luck).length };
}

// 광고주별 줄 만들기 (테스트에서도 부른다)
export async function channelRows(db, now = Date.now()) {
  const [clients, gAccounts, mAccounts] = await Promise.all([A.listClients(db), G.listAccounts(db), M.listAccounts(db)]);
  // 지난달이나 이번 달 전화 · 예약 건수를 넣은 고객 (플레이스 · 블로그 광고는 이 숫자로만 성과를 안다)
  const k = new Date(now + 9 * 3600000), prevYm = new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
  const called = new Set((await D.all(db, "SELECT DISTINCT customer_id FROM ads_calls WHERE month>=?", prevYm).catch(() => [])).map((x) => String(x.customer_id)));
  const mById = new Map(mAccounts.map((a) => [a.account_id, a]));
  const mUsed = new Set();
  // 메타 AI 리포트(meta_reports): 누르고 산 구매만 인정 · 마진 반영이라 네이버 리포트 안의 메타 칸보다 정확
  const metaCell = async (a) => {
    const rep = await M.getReport(db, a.account_id);
    const c = cellOf(rep && !(rep.account && rep.account.demo) ? rep : null, `/super/meta#m-${a.account_id}`, Number(a.margin_confirmed) === 1, now);
    if (c) { c.pending = M.planItems(rep).length; c.ai = true; if (!c.tracked && rep.leads && Number(rep.leads.count) > 0) { c.counted = Math.round(Number(rep.leads.count)); c.why = `문의 ${c.counted}건`; } }
    return c;
  };
  const gById = new Map(gAccounts.map((a) => [G.digits(a.customer_id), a]));
  const used = new Set();
  const rows = [];
  const gadsCell = async (a) => {
    const rep = await G.getReport(db, a.customer_id);
    const c = cellOf(rep && !(rep.account && rep.account.demo) ? rep : null, `/super/gads#g-${G.digits(a.customer_id)}`, Number(a.margin_confirmed) === 1, now);
    if (!c) return null;
    const applied = await G.appliedProposalIds(db, a.customer_id, rep.generatedAt ? new Date(Date.parse(rep.generatedAt) - DAY).toISOString() : "");
    c.pending = (rep.proposals || []).filter((p) => !applied.has(p.id)).length;
    c.ai = true; c.sites = siteKeys(rep.landing);
    // 신청 · 문의로 성과를 보는 업체: 매출은 없어도 건수가 잡히면 추적은 되는 것
    if (!c.tracked && (rep.insights || []).some((x) => x && x.type === "tag_silent")) c.silent = Number(rep.totals.clk) || 0;
    const lead = c.tracked ? null : leadConv(rep.conversionSetup);
    if (lead && lead.recent > 0) { c.counted = lead.recent; c.why = `문의 · 신청 ${lead.recent}건`; }
    return c;
  };
  const live = await getLive(db).catch(() => ({})), rests = await restMap(db, now), plans = await restPlans(db);
  // 쉬는 중으로 표시한 매체: 멈춤 · 충전 알림을 거두고 '쉬는 중'만 남긴다
  // owner: 묶인 네이버 고객. 고객 쪽에 정한 쉬는 기간이면 그 날짜를 보이고, '표시 풀기'도 고객 쪽 기간을 푼다
  const quiet = (cell, key, lv = null, owner = "") => {
    const src = !plans[key] && planOn(plans[owner], now) ? owner : key;
    if (cell && restingOf(rests, key, cell.daily.map(([date, cost]) => ({ date, cost })), lv)) Object.assign(cell, { alert: null, resting: src, restAt: rests[key], restWords: plans[src] ? planWords(plans[src]) : "", askCalls: false });
    return cell;
  };
  // 네이버 리포트의 날짜별 광고비는 14일뿐이라, 매일 쌓아 둔 기록(ads_history)으로 그 앞날을 채운다 (같은 날은 리포트 값이 먼저)
  const past = new Map(), wins = await A.costWindows(db, new Date(now + 9 * 3600000).toISOString().slice(0, 10)).catch(() => new Map());
  for (const h of await D.all(db, "SELECT customer_id, date, cost FROM ads_history WHERE date>=? ORDER BY date", new Date(now + 9 * 3600000 - 30 * DAY).toISOString().slice(0, 10)).catch(() => [])) {
    const id = String(h.customer_id);
    if (!past.has(id)) past.set(id, []);
    past.get(id).push([h.date, Number(h.cost) || 0]);
  }
  // 고객마다 리포트를 차례로 읽으면 고객 수만큼 기다림이 쌓인다(12곳이면 12번). 모두 한꺼번에 읽고, 순서는 그대로 둔다.
  const reps = await A.getReports(db, clients.slice(0, 300).map((c) => c.customer_id));
  // 한 계정을 몇 고객에게 묶어 두었는지 · 운영자가 이미 맞다고 한 짝
  const oks = await linkOks(db), owners = new Map();
  for (const c of clients) for (const [k, id] of [["google", G.digits(c.google_customer_id || "")], ["meta", M.digits(c.meta_account_id || "")]]) if (id) owners.set(k + id, (owners.get(k + id) || 0) + 1);
  const perClient = await Promise.all(clients.slice(0, 300).map(async (c) => {
    const gid = G.digits(c.google_customer_id || ""), mid = M.digits(c.meta_account_id || "");
    const gLinked = !!(gid && gById.has(gid)), mLinked = !!(mid && mById.has(mid));
    if (gLinked) used.add(gid);
    if (mLinked) mUsed.add(mid);
    const rep = reps.get(String(c.customer_id)) || null, [gCell, mCell] = await Promise.all([gLinked ? gadsCell(gById.get(gid)) : null, mLinked ? metaCell(mById.get(mid)) : null]);
    const ch = (rep && rep.channels) || {}, known = Number(c.margin_confirmed) === 1, link = `/super/ads#c-${c.customer_id}`;
    let google = gCell;
    if (!google && ch.google) google = cellOf({ ...ch.google, generatedAt: rep.generatedAt, period: rep.period }, link, known, now);
    const track = A.trackState(c, now), naver = cellOf(rep && { ...rep, alerts: liveAlerts(rep.alerts, live[String(c.customer_id)], rep.generatedAt, rep.daily).alerts }, link, known, now, track.key === "platform" ? `네이버 ${track.where}라 매출 못 봄` : track.key === "lead" ? "문의로 판단" : undefined);
    if (naver && naver.why === "마진 확인 전" && c.margin_unknown) naver.why = "마진율 모름으로 표시됨";      // 이미 모른다고 한 고객에게 또 묻지 않는다
    if (naver) {
      const first = naver.daily.length ? naver.daily[0][0] : "9999";
      naver.daily = [...(past.get(String(c.customer_id)) || []).filter(([d]) => d < first), ...naver.daily].slice(-28);
      naver.track = track.key; naver.askCalls = track.key === "platform" && naver.cost > 0 && !called.has(String(c.customer_id)) && !(idleDays(rep.daily) >= A.CALL_IDLE); }
    let meta = mCell;
    if (!meta && ch.meta) meta = cellOf({ ...ch.meta, generatedAt: rep.generatedAt, period: rep.period }, link, known, now);
    if (!naver && !google && !meta) return null;
    // 며칠째 멈췄는지도 14일에서 끊기지 않게, 네이버 광고 화면과 같은 기록으로 센다
    if (naver && naver.alert && naver.alert.type === "stopped") naver.alert.days = Math.max(naver.alert.days, Number((wins.get(String(c.customer_id)) || {}).stopped) || 0);
    quiet(naver, `n${c.customer_id}`, live[String(c.customer_id)]);
    if (gCell) quiet(gCell, `g${gid}`, null, `n${c.customer_id}`);
    if (mCell) quiet(mCell, `m${mid}`, null, `n${c.customer_id}`);
    const doubt = (kind, id, a) => (a ? linkDoubt({ names: [c.name, c.naver_name], acct: a.name || "", a: siteKeys(rep && rep.tracking && rep.tracking.pages), b: (kind === "google" && gCell && gCell.sites) || [],
      owners: owners.get(kind + id) || 1, ok: Number(oks[linkKey(c.customer_id, kind, id)]) || 0 }) : "");
    return { name: c.name || c.naver_name || c.customer_id, naver, google, meta, client: c.customer_id,
      doubt: { google: doubt("google", gid, gLinked && gById.get(gid)), meta: doubt("meta", mid, mLinked && mById.get(mid)) },
      linked: { google: gLinked ? gid : "", meta: mLinked ? mid : "" },
      linkedName: { google: gLinked ? gById.get(gid).name : "", meta: mLinked ? mById.get(mid).name : "" } };
  }));
  for (const r of perClient) if (r) rows.push(r);
  const gRest = gAccounts.filter((a) => !used.has(G.digits(a.customer_id)));
  const mRest = mAccounts.filter((a) => !mUsed.has(a.account_id));
  const [gCells, mCells] = await Promise.all([Promise.all(gRest.map(async (a) => quiet(await gadsCell(a), `g${G.digits(a.customer_id)}`))), Promise.all(mRest.map(async (a) => quiet(await metaCell(a), `m${a.account_id}`)))]);
  gRest.forEach((a, i) => { const google = gCells[i]; if (google) rows.push({ name: a.name || G.dashed(a.customer_id), naver: null, google, meta: null, unlinked: { kind: "google", id: G.digits(a.customer_id), pub: clientName(a) } }); });
  mRest.forEach((a, i) => { const meta = mCells[i]; if (meta) rows.push({ name: a.name || `act_${a.account_id}`, naver: null, google: null, meta, unlinked: { kind: "meta", id: a.account_id, pub: clientName(a) } }); });
  for (const r of rows) {
    const cells = [r.naver, r.google, r.meta].filter(Boolean);
    r.cost = cells.reduce((s, c) => s + c.cost, 0);
    r.sales = cells.reduce((s, c) => s + c.sales, 0);
    // 수익률은 매출이 잡히는 매체끼리만 (매출 기록이 없는 광고비를 넣으면 0% 처럼 보인다)
    r.trackedCost = cells.reduce((s, c) => s + (c.tracked ? c.cost : 0), 0);
    r.trackedSales = cells.reduce((s, c) => s + (c.tracked ? c.sales : 0), 0);
    r.stopped = cells.some((c) => c.alert && c.alert.type === "stopped");
    r.low = !r.stopped && cells.some((c) => c.alert && c.alert.type === "balance");
    // 남은 돈 합계는 모든 칸이 이익을 계산했을 때만 (일부만 더하면 실제보다 좋아 보인다)
    r.profit = cells.every((c) => c.profit != null) ? cells.reduce((s, c) => s + c.profit, 0) : null;
    r.pending = ((r.google && r.google.pending) || 0) + ((r.meta && r.meta.pending) || 0);
    r.worse = cells.reduce((s, c) => s + (c.worse || 0), 0);
    r.stale = cells.some((c) => c.at && now - Date.parse(c.at) > 3 * DAY);
  }
  const [sent, hol] = await Promise.all([sentMap(db), holidayAsks(db, rows, now).catch(() => new Map())]);
  for (const r of rows) {
    r.askHoliday = hol.get(holidayKey(r)) || "";
    const keys = r.client ? [`n${r.client}`, r.linked.google && `g${r.linked.google}`, r.linked.meta && `m${r.linked.meta}`] : [`${r.unlinked.kind[0]}${r.unlinked.id}`];
    r.waits = rowWaits(Object.assign({}, ...keys.map((k) => sent[k])), r, now);
  }
  rows.sort((x, y) => y.cost - x.cost);
  return rows;
}

function cellHtml(c, label = "") {
  const l = label ? ` data-l="${label}"` : "";
  if (!c) return `<td class="ads-muted ch-empty"${l}>-</td>`;
  const al = !c.alert ? (c.resting ? " · 쉬는 중" : "") : ` · <b class="ch-loss">${c.alert.type === "stopped" ? (c.alert.days > 1 ? `광고 ${c.alert.days}일째 멈춤` : "광고 멈춤") : c.alert.gone ? "충전금 바닥, 멈춤" : c.alert.days < 0.1 ? "충전금 바닥" : c.alert.days < 1 ? "충전금 오늘 바닥" : `충전금 ${Math.floor(c.alert.days)}일치`}</b>`;
  const p = c.profit == null ? `<span class="ads-muted">${esc(c.why || "이익 계산 전")}</span>`
    : `<span class="${c.profit < 0 ? "ch-loss" : "ch-gain"}">${won(c.profit)}</span>`;
  return `<td${l}><a href="${esc(c.link)}">${won(c.cost)}</a><br><span class="ads-small">${p}${al}${c.pending ? ` · 제안 ${c.pending}건` : ""}${c.worse ? ` · <b class="ch-loss">나빠짐 ${c.worse}건</b>` : ""}</span></td>`;
}

// 같은 광고주의 구글 · 메타 계정을 네이버 고객에 묶는다 (모든 매체 한눈에서 한 줄로 합쳐 보이게).
// 묶는 값은 네이버 고객 설정의 '구글 광고 고객 ID' · '메타 광고 계정 ID' 칸과 같은 곳에 저장한다.
const LINK_COL = { google: "google_customer_id", meta: "meta_account_id" };
const LINK_NAME = { google: "구글", meta: "메타" };
export async function superChannelsLink(ctx) {
  const f = ctx.form || new URLSearchParams();
  const kind = String(f.get("kind") || ""), id = String(f.get("id") || "").replace(/\D/g, ""), client = String(f.get("client") || "").replace(/\D/g, "");
  if (!LINK_COL[kind] || !id) return back("/super/channels", "묶을 계정을 고르지 못했습니다.", true);
  const acct = kind === "google" ? (await G.listAccounts(ctx.db)).find((a) => G.digits(a.customer_id) === id) : await M.getAccount(ctx.db, id);
  if (!acct) return back("/super/channels", `등록되지 않은 ${LINK_NAME[kind]} 계정입니다.`, true);
  const value = kind === "google" ? G.dashed(id) : `act_${id}`;
  const col = LINK_COL[kind];
  const owners = (await A.listClients(ctx.db)).filter((c) => (kind === "google" ? G.digits(c[col] || "") : M.digits(c[col] || "")) === id);
  if (f.get("ok") === "1") {
    if (!owners.some((c) => String(c.customer_id) === client)) return back("/super/channels", "이미 바뀐 묶음입니다. 다시 확인해 주세요.", true);
    await setLinkOk(ctx.db, linkKey(client, kind, id), owners.length);
    return back("/super/channels", "같은 업체로 확인했습니다. 다시 묻지 않습니다.");
  }
  if (f.get("unlink") === "1") {
    const only = client ? owners.filter((c) => String(c.customer_id) === client) : owners;      // 여러 고객에게 묶였으면 누른 고객의 것만
    for (const c of only) { await D.run(ctx.db, `UPDATE ads_clients SET ${col}='' WHERE customer_id=?`, c.customer_id); await setLinkOk(ctx.db, linkKey(c.customer_id, kind, id), 0); }
    await D.logAudit(ctx.db, { associationId: null, userId: ctx.user && ctx.user.id, actorName: (ctx.user && ctx.user.name) || "", action: "ads.channel.unlink", detail: `${LINK_NAME[kind]} ${value}` }).catch(() => {});
    return back("/super/channels", `${LINK_NAME[kind]} 계정 묶음을 풀었습니다. 이제 따로 한 줄로 보입니다.`);
  }
  const c = client ? await A.getClient(ctx.db, client) : null;
  if (!c) return back("/super/channels", "묶을 네이버 고객을 골라 주세요.", true);
  for (const o of owners) if (o.customer_id !== c.customer_id) { await D.run(ctx.db, `UPDATE ads_clients SET ${col}='' WHERE customer_id=?`, o.customer_id); await setLinkOk(ctx.db, linkKey(o.customer_id, kind, id), 0); }
  await D.run(ctx.db, `UPDATE ads_clients SET ${col}=? WHERE customer_id=?`, value, c.customer_id);
  await setLinkOk(ctx.db, linkKey(c.customer_id, kind, id), 1);      // 여기서는 같은 업체인지 묻고 묶었으므로 다시 묻지 않음
  await D.logAudit(ctx.db, { associationId: null, userId: ctx.user && ctx.user.id, actorName: (ctx.user && ctx.user.name) || "", action: "ads.channel.link", detail: `${LINK_NAME[kind]} ${value} → 네이버 고객 ${c.customer_id}` }).catch(() => {});
  return back("/super/channels", `${acct.name || value} 를 ${c.name || c.customer_id} 에 묶었습니다. 이제 한 줄로 보입니다.`);
}

// 오늘 할 일: 표를 다 훑지 않아도 손댈 곳이 먼저 보이게. 급한 것(나빠진 변경)부터.
export const firstLink = (r) => { const c = [r.google, r.meta, r.naver].find((x) => x && (x.worse || x.pending)) || r.naver || r.google || r.meta; return c ? c.link : "/super/channels"; };
const trackLink = (r) => (r.client && !(r.google && r.google.ai && r.google.cost > 0 && !r.google.tracked) ? `/super/track?naver=${r.client}`
  : r.google ? `/super/track?gads=${String(r.google.link).split("#g-")[1] || ""}` : firstLink(r));
export function todoItems(rows) {
  const names = (list, link = firstLink) => list.slice(0, 4).map((r) => `<a href="${esc(link(r))}">${esc(r.name)}</a>`).join(", ") + (list.length > 4 ? ` 외 ${list.length - 4}곳` : "");
  const cellBy = (f) => (r) => ([r.naver, r.google, r.meta].find((c) => c && f(c)) || { link: firstLink(r) }).link;
  const out = [];
  // 광고가 멈췄거나 곧 멈출 곳이 가장 먼저 (안내 문구는 네이버 광고 화면 위쪽에 있다)
  const w = (r, k) => !!(r.waits && r.waits[k]);      // 이미 물어보고 답을 기다리는 것은 아래 한 줄로
  const stopped = rows.filter((r) => r.stopped && !w(r, "alert")), low = rows.filter((r) => r.low && !w(r, "alert"));
  if (stopped.length) out.push(`<b>광고가 멈춘 광고주 ${stopped.length}곳</b>: 일부러 끈 것인지 물어보세요. ${names(stopped, cellBy((c) => c.alert && c.alert.type === "stopped"))}`);
  if (low.length) out.push(`<b>충전금이 떨어졌거나 곧 떨어질 광고주 ${low.length}곳</b>: ${names(low, cellBy((c) => c.alert && c.alert.type === "balance"))}`);
  if ([...stopped, ...low].some((r) => r.naver && r.naver.alert)) out[out.length - 1] += ` · <a href="/super/ads">보낼 안내 문구 보기</a>`;
  const odd = rows.filter((r) => r.doubt && (r.doubt.google || r.doubt.meta));
  if (odd.length) out.push(`<b>묶은 계정이 같은 업체인지 볼 광고주 ${odd.length}곳</b>: 잘못 묶였으면 남의 성과가 고객에게 보입니다. ${names(odd, (r) => `/super/channels#doubt-${r.doubt.google ? "google" : "meta"}-${r.client}`)}`);
  const worse = rows.filter((r) => r.worse);
  if (worse.length) out.push(`<b>되돌릴지 볼 변경 ${worse.reduce((s, r) => s + r.worse, 0)}건</b>: 승인해 바꾼 뒤 나빠졌습니다. ${names(worse)}`);
  const pend = rows.filter((r) => r.pending);
  if (pend.length) out.push(`<b>승인 기다리는 제안 ${pend.reduce((s, r) => s + r.pending, 0)}건</b>: ${names(pend)}`);
  const loss = rows.filter((r) => r.profit != null && r.profit < 0);
  if (loss.length) out.push(`<b>광고로 손해 보는 광고주 ${loss.length}곳</b>: ${names(loss)}`);
  const ask = rows.filter((r) => !w(r, "margin") && [r.naver, r.google, r.meta].some((c) => c && c.why === "마진 확인 전" && c.cost > 0));
  if (ask.length) out.push(`<b>마진율을 물어볼 광고주 ${ask.length}곳</b>: 매출은 잡히는데 마진율을 몰라 남는 돈을 계산하지 못합니다. ${names(ask, cellBy((c) => c.why === "마진 확인 전"))}`);
  const noSale = (c) => c && c.ai && c.cost > 0 && !c.tracked && !c.counted;      // 구글 · 메타는 태그를 붙여 고칠 수 있음
  const fixT = rows.filter((r) => !w(r, "track") && ((r.naver && r.naver.cost > 0 && ["install", "silent"].includes(r.naver.track)) || noSale(r.google) || noSale(r.meta)));
  if (fixT.length) out.push(`<b>매출이 안 잡히는데 고칠 수 있는 광고주 ${fixT.length}곳</b>: ${names(fixT, trackLink)}`);
  const call = rows.filter((r) => r.naver && r.naver.askCalls && !w(r, "calls"));
  if (call.length) out.push(`<b>전화 · 예약 건수를 물어볼 광고주 ${call.length}곳</b>: 네이버 화면으로 바로 가는 광고라 물어봐야 성과를 압니다. <a href="/super/track#track-calls">문구 복사하고 숫자 넣기</a>`);
  const stale = rows.filter((r) => r.stale);
  if (stale.length) out.push(`<b>분석이 사흘 넘게 멈춘 광고주 ${stale.length}곳</b>: 자동 실행을 확인해 주세요. ${names(stale)}`);
  const wait = rows.filter((r) => ((r.stopped || r.low) && w(r, "alert")) || w(r, "track") || (r.naver && r.naver.askCalls && w(r, "calls")) || (w(r, "margin") && [r.naver, r.google, r.meta].some((c) => c && c.why === "마진 확인 전" && c.cost > 0)));
  if (wait.length) out.push(`<span class="ads-muted">문구를 보내고 답을 기다리는 광고주 ${wait.length}곳: ${names(wait)}. 답이 없으면 2~3일 뒤 다시 알려 드립니다.</span>`);
  return out;
}

// 운영사 첫 화면 '할 일'에 쓰는 숫자 (pages.js): 이름과 순서를 여기 한 곳에서만 정한다
export const TODO_LABELS = ["광고 멈춤 · 충전 필요", "광고 나빠진 변경", "광고 승인 대기 제안", "광고로 손해 보는 곳"];
export function todoCounts(rows) {
  const n = (f) => rows.reduce((t, r) => t + (Number(f(r)) || 0), 0);
  return [rows.filter((r) => (r.stopped || r.low) && !(r.waits && r.waits.alert)).length, n((r) => r.worse), n((r) => r.pending), rows.filter((r) => r.profit != null && r.profit < 0).length];
}

// 운영사 첫 화면 '오늘'에 쓰는 묶음: 숫자를 새로 계산하지 않고 줄들을 더하기만 한다. 광고주 이름은 급한 순서로 여덟 곳까지.
const HOME_MAX = 8;
export function rowState(r) {
  const cells = [r.naver, r.google, r.meta].filter(Boolean);
  const asked = r.waits && r.waits.alert;
  const off = r.stopped ? cells.filter((c) => c.alert && c.alert.type === "stopped").map((c) => Number(c.alert.days) || 0) : [], days = off.length ? Math.max(...off) : 0;
  if (r.stopped && !asked) return ["bad", days > 1 ? `광고가 ${days}일째 멈춰 있어요` : "광고가 멈췄어요", "멈춤"];
  if (r.worse) return ["bad", `바꾼 뒤 나빠진 것이 ${r.worse}건 있어요`];
  if (r.profit != null && r.profit < 0) return ["bad", "쓴 돈이 번 돈보다 많아요"];
  if (r.stopped) return ["warn", `광고가 ${days > 1 ? `${days}일째 ` : ""}멈춰 물어보고 답을 기다려요`];
  if (r.low) return ["warn", asked ? "충전을 부탁하고 기다려요" : "충전금이 곧 떨어져요"];
  if (r.pending) return ["warn", `승인할 제안이 ${r.pending}건 있어요`];
  if (r.stale) return ["warn", "분석이 사흘 넘게 멈췄어요"];
  if (cells.some((c) => c.why === "마진 확인 전" && c.cost > 0)) return ["warn", "마진율을 넣어 주세요"];
  if (r.askHoliday) return ["ok", `${r.askHoliday} 연휴에 쉬는지 물어봐 주세요`];      // 급한 일은 아니라 '볼 곳' 수에는 넣지 않음
  return ["ok", r.cost ? "지금은 따로 할 일이 없어요" : "최근 쓴 광고비가 없어요"];
}
export function homeSummary(rows) {
  const by = new Map(), order = { bad: 0, warn: 1, ok: 2 };
  for (const r of rows) for (const [k, c] of [["n", r.naver], ["g", r.google], ["m", r.meta]]) for (const [d, cost] of (c && c.daily) || []) {
    const x = by.get(d) || { d, n: 0, g: 0, m: 0 };
    x[k] += cost; by.set(d, x);
  }
  const list = rows.map((r) => { const [tone, why, word] = rowState(r); return { name: r.name, link: firstLink(r), cost: r.cost, profit: r.profit, tone, why, word: word || "" }; })
    .sort((a, b) => order[a.tone] - order[b.tone] || b.cost - a.cost);
  const known = rows.filter((r) => r.profit != null);
  return { n: rows.length, cost: rows.reduce((s, r) => s + r.cost, 0), profit: known.reduce((s, r) => s + r.profit, 0), profitN: known.length,
    look: list.filter((x) => x.tone !== "ok").length, list: list.slice(0, HOME_MAX), days: [...by.values()].sort((a, b) => (a.d < b.d ? -1 : 1)).slice(-28) };
}

// 이름으로 같은 업체 찾기: 광고 매체 이름 · 회사 꼴 · '계정 B' 같은 꼬리를 떼고 견준다. 여럿이 맞으면 고르지 않는다(잘못 묶으면 남의 보고서가 보임)
export function guessClient(name, clients, kind) {
  const n = plain(name), free = clients.filter((c) => !c[LINK_COL[kind]]);
  if (n.length < 2) return null;
  const keys = (c) => [c.name, c.naver_name].map(plain).filter((x) => x.length >= 2);
  const same = free.filter((c) => keys(c).includes(n));
  if (same.length) return same.length === 1 ? same[0] : null;
  const near = free.filter((c) => keys(c).some((x) => Math.min(x.length, n.length) >= 3 && (x.includes(n) || n.includes(x))));
  return near.length === 1 ? near[0] : null;
}

const hiddenCsrf = (csrf) => `<input type="hidden" name="_csrf" value="${esc(csrf)}" />`;
function linkForm(r, clients, csrf) {
  if (r.unlinked) {
    if (!clients.length) return `<span class="ads-sub2">네이버 고객이 없어 따로 보입니다</span>`;
    const g = guessClient(r.name, clients, r.unlinked.kind);
    const opts = clients.map((c) => `<option value="${esc(c.customer_id)}"${g === c ? " selected" : ""}>${esc(c.name || c.naver_name || c.customer_id)}</option>`).join("");
    return `<form method="post" action="/super/channels/link" class="ch-link" data-confirm="묶으면 고른 고객이 자기 리포트 주소에서 이 ${LINK_NAME[r.unlinked.kind]} 계정(${esc(r.name)})의 월간 보고서를 볼 수 있습니다. 같은 업체가 맞나요?">${hiddenCsrf(csrf)}
      <input type="hidden" name="kind" value="${r.unlinked.kind}" /><input type="hidden" name="id" value="${esc(r.unlinked.id)}" />
      <label class="sr-only" for="lk-${r.unlinked.kind}-${esc(r.unlinked.id)}">묶을 네이버 고객</label>
      <select id="lk-${r.unlinked.kind}-${esc(r.unlinked.id)}" name="client"><option value="">같은 업체(네이버) 고르기</option>${opts}</select>
      <button class="btn btn-ghost btn-xs">한 줄로 묶기</button></form>${g ? `<span class="ads-sub2">이름이 비슷한 고객을 골라 두었습니다. 맞는지 보고 눌러 주세요</span>` : ""}`;
  }
  const kinds = Object.keys(LINK_COL).filter((k) => r.linked && r.linked[k]);
  if (!kinds.length) return "";
  return `<span class="ads-sub2">묶음: 네이버${kinds.map((k) => ` · ${LINK_NAME[k]}${r.linkedName && r.linkedName[k] ? ` (${esc(r.linkedName[k])})` : ""}`).join("")}${kinds.map((k) => ` <form method="post" action="/super/channels/link" class="inline-form" data-confirm="${LINK_NAME[k]} 계정 묶음을 풀까요? 따로 한 줄로 보입니다.">${hiddenCsrf(csrf)}<input type="hidden" name="kind" value="${k}" /><input type="hidden" name="id" value="${esc(r.linked[k])}" /><input type="hidden" name="client" value="${esc(r.client)}" /><input type="hidden" name="unlink" value="1" /><button class="btn-linkish">${LINK_NAME[k]} 풀기</button></form>`).join("")}</span>${kinds.filter((k) => r.doubt && r.doubt[k]).map((k) => `<span class="ads-sub2" style="white-space:normal;max-width:26rem;line-height:1.6" id="doubt-${k}-${esc(r.client)}"><b class="ch-loss">${LINK_NAME[k]} 짝 확인: ${DOUBT[r.doubt[k]]}.</b> 이 고객의 리포트 주소에서 이 계정의 성과가 보입니다. 다른 업체면 '${LINK_NAME[k]} 풀기'를 누르세요.
    <form method="post" action="/super/channels/link" class="inline-form">${hiddenCsrf(csrf)}<input type="hidden" name="kind" value="${k}" /><input type="hidden" name="id" value="${esc(r.linked[k])}" /><input type="hidden" name="client" value="${esc(r.client)}" /><input type="hidden" name="ok" value="1" /><button class="btn btn-ghost btn-xs">같은 업체가 맞습니다</button></form></span>`).join("")}`;
}

export async function superChannels(ctx) {
  const { db, user, csrf, query } = ctx;
  const [rows, allClients] = await Promise.all([channelRows(db), A.listClients(db)]);
  const clients = allClients.slice(0, 300);
  const [contacts, origin, months, more, cuts, fails] = await Promise.all([contactList(db, clients, Date.now(), rows).catch(() => []), ctx.url ? publicOrigin(ctx).catch(() => "") : "", monthRows(db, clients).catch(() => ({ rows: [] })), foundTodo(db).catch(() => ""), linkTodo(db).catch(() => []), failList(db, allClients).catch(() => [])]);
  const [holiday, rests] = await Promise.all([holidayRows(db, rows).catch(() => null), mediaPlanTodo(db, rows).catch(() => [])]);
  const failed = new Set(fails.map((x) => String(x.c.customer_id)));      // 까닭을 아는 곳은 '분석이 멈춤' 줄에 또 적지 않는다
  const unlinkedN = rows.filter((r) => r.unlinked).length;
  const sum = (k) => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
  const cost = sum("cost"), tCost = sum("trackedCost"), tSales = sum("trackedSales"), trackedN = rows.filter((r) => r.trackedCost > 0).length;
  const counts = todoCounts(rows);
  // 광고비도 할 일도 없는 광고주는 표 아래에 이름만. 결과가 하나도 없는 매체는 칸을 만들지 않는다
  const quiet = rows.filter((r) => !r.cost && !r.unlinked && !r.pending && !r.worse && !r.stopped && !r.low && !r.stale && !(r.doubt && (r.doubt.google || r.doubt.meta))), main = rows.filter((r) => !quiet.includes(r));
  const kinds = [["naver", "네이버"], ["google", "구글"], ["meta", "메타"]].filter(([k]) => main.some((r) => r[k])), multi = kinds.length > 1;
  const missing = [["google", "구글"], ["meta", "메타"]].filter(([k]) => !rows.some((r) => r[k])).map((x) => x[1]);
  // 운영사 첫 화면 '할 일' 숫자도 방금 센 값으로 바꿔 둔다 (pages.js 가 10분 동안 재사용)
  await D.setSetting(db, "ads_todo_cache", JSON.stringify({ at: Date.now(), counts, home: homeSummary(rows) })).catch(() => {});
  const table = main.length ? `<div class="table-scroll"><table class="ads-table ads-stack ch-table">
    <caption class="sr-only">광고주별 매체 광고비와 광고로 남은 돈</caption>
    <thead><tr><th scope="col">광고주</th>${kinds.map((k) => `<th scope="col">${k[1]}</th>`).join("")}
      ${multi ? `<th scope="col">광고비 합계</th>` : ""}<th scope="col">광고 수익률</th>${multi ? `<th scope="col">남은 돈 합계</th>` : ""}</tr></thead>
    <tbody>${main.map((r) => `<tr><th scope="row">${esc(r.name)}${r.stale ? ` <span class="badge badge-muted">분석 오래됨</span>` : ""}${linkForm(r, clients, csrf)}</th>
      ${kinds.map(([k, l]) => cellHtml(r[k], l)).join("")}
      ${multi ? `<td data-l="광고비 합계">${won(r.cost)}</td>` : ""}<td data-l="광고 수익률"${r.trackedCost ? "" : ` class="ads-muted ch-empty"`}>${r.trackedCost ? pct(r.trackedSales / r.trackedCost) : "-"}</td>
      ${multi ? `<td data-l="남은 돈 합계">${r.profit == null ? `<span class="ads-muted">-</span>` : `<b class="${r.profit < 0 ? "ch-loss" : "ch-gain"}">${won(r.profit)}</b>`}</td>` : ""}</tr>`).join("")}</tbody>
  </table></div>` : `<p class="empty">아직 분석 리포트가 있는 광고주가 없습니다. 네이버는 <a href="/super/ads">네이버 광고</a>, 구글은 <a href="/super/gads">구글 광고</a>에서 등록합니다.</p>`;
  const body = `<section class="dash dash-shell ads"><div class="container">
    <div class="dash-head"><div><h1 class="dash-title">모든 매체 한눈에</h1>
      <p class="dash-sub">광고주마다 네이버 · 구글 · 메타 광고비와 광고로 남은 돈을 한 줄에. 숫자를 누르면 그 매체 화면으로 갑니다</p></div></div>
    ${flash(query ? query.get("msg") || "" : "", query && query.get("err") ? "err" : "ok")}
    <div class="console-grid">${SIDE}<div class="console-main">
      ${unlinkedN ? `<p class="honest-line">따로 떨어진 계정 ${unlinkedN}개: 같은 업체의 네이버 고객에 <b>한 줄로 묶기</b>를 하면 세 매체 광고비 · 남은 돈이 한 줄에 합쳐지고, 고객도 자기 주소에서 구글 · 메타 월간 보고서를 봅니다.</p>` : ""}
      <section class="panel"><div class="kpi-grid">
        <div class="kpi"><span class="kpi-k">광고주</span><b class="kpi-v">${rows.length}곳</b></div>
        <div class="kpi"><span class="kpi-k">전체 광고비</span><b class="kpi-v">${won(cost)}</b></div>
        <div class="kpi"><span class="kpi-k">광고 수익률${trackedN ? ` · 매출이 잡히는 ${trackedN}곳` : ""}</span><b class="kpi-v">${tCost ? pct(tSales / tCost) : "-"}</b></div>
        <div class="kpi"><span class="kpi-k">연락할 광고주 (멈춤 · 충전)</span><b class="kpi-v">${counts[0]}곳</b></div>
      </div></section>
      ${(() => { const t = [failTodo(fails), ...rests, ...cuts, ...todoItems(rows.map((r) => (r.stale && failed.has(String(r.client || "")) ? { ...r, stale: false } : r))), more].filter(Boolean); return t.length ? `<section class="panel ch-todo"><h2 class="panel-title">오늘 할 일</h2><ul>${t.map((x) => `<li>${x}</li>`).join("")}</ul></section>`
        : rows.length ? `<p class="honest-line">지금 손댈 곳이 없습니다: 멈춘 광고 · 나빠진 변경 · 승인 대기 제안 · 손해 보는 광고주가 없습니다.</p>` : ""; })()}
      ${holidayBox(holiday, csrf, origin)}
      ${monthBox(months, origin, csrf)}
      <section class="panel">${table}
        ${quiet.length ? `<p class="ads-small ads-muted">최근 광고비가 없는 광고주 ${quiet.length}곳: ${quiet.map((r) => `<a href="${esc(firstLink(r))}">${esc(r.name)}</a>`).join(", ")}</p>` : ""}
        ${rows.length && missing.length ? `<p class="ads-small ads-muted">${missing.join(" · ")} 칸은 첫 분석 결과가 들어오면 생깁니다.</p>` : ""}</section>
      ${contactPanel(contacts, origin, csrf)}
      ${restPanel(rows, csrf)}
      <p class="honest-line">기간은 매체마다 가장 최근 분석(보통 지난 28일) 기준이라 날짜가 조금씩 다를 수 있습니다.
        '남은 돈'은 원가 · 광고비를 뺀 값이라 마진율을 넣은 광고주만 보여 주고, 한 매체라도 계산하지 못했으면 합계를 비워 둡니다. 광고 수익률은 매출이 잡히는 광고비만으로 셉니다. 같은 손님이 두 매체를 거쳐 사면 양쪽 매출에 함께 잡힐 수 있습니다.</p>
    </div></div></div></section>`;
  return html(layout({ title: "모든 매체 한눈에", console: "super", user, body, csrf,
    head: `<link rel="stylesheet" href="${assetUrl("/css/ads.css")}" />`, scripts: `<script src="${assetUrl("/js/ads-console.js")}" defer></script>` }), 200, NOSTORE);
}

// 구글 · 메타만 하는 고객이 로그인 없이 여는 주소 (/ads/v/:token). 네이버 고객과 묶이지 않은 계정은 볼 주소가 없어 PDF 로만 보냈다.
// 주소는 운영자가 '고객 주소 만들기'를 누를 때만 생기고, '주소 없애기'를 누르면 그 자리에서 열리지 않는다. 읽기 전용이다.
import { esc, KAKAO_CHAT, callName, clientName, kstStamp, leadConv, staleNote } from "./util.js";
import { layout, assetUrl } from "./render.js";
import { html, back } from "./http.js";
import * as D from "./db.js";
import * as A from "./ads.js";
import * as G from "./googleAds.js";
import * as M from "./metaAds.js";
import { restMap, quietReport } from "./adsRest.js";
import { setPubName } from "./pubName.js";
import { machineOpen } from "./traffic.js";
import { sameOrigin } from "./gadsPages.js";
import { PRODUCT, REPORT_CSS, PRIVATE_HEADERS, PRIVATE_HEAD, offSite, isOperator, svgDaily, clientFromToken, liveMedia } from "./adsPages.js";

const KEY = "ads_share";      // {비밀 주소: "g구글번호" | "m메타번호"}
async function shareMap(db) {
  try { const v = JSON.parse((await D.getSetting(db, KEY)) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
export const shareTokens = async (db) => new Map(Object.entries(await shareMap(db)).map(([t, k]) => [k, t]));      // {"g123": 비밀 주소}

// 고객이 열어 본 때 {"g123": {n: 번, at: 마지막}}. 운영자가 연 것과 카톡 미리보기는 세지 않는다
const SEEN = "ads_share_seen";
async function seenMap(db) {
  try { const v = JSON.parse((await D.getSetting(db, SEEN)) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
async function recordOpen(ctx, key) {
  if (isOperator(ctx) || machineOpen(ctx.request)) return;
  const v = await seenMap(ctx.db);
  v[key] = { n: (Number((v[key] || {}).n) || 0) + 1, at: new Date().toISOString() };
  await D.setSetting(ctx.db, SEEN, JSON.stringify(v));
}
// 콘솔이 한 번에 읽는 것: {tokens, seen, linked}. linked = 네이버 고객에 묶인 계정 → 그 고객의 주소 (이미 볼 곳이 있어 따로 만들지 않음)
export async function shareState(db) {
  const [tokens, seen, clients, live] = await Promise.all([shareTokens(db), seenMap(db), D.all(db, "SELECT token, google_customer_id AS g, meta_account_id AS m FROM ads_clients WHERE google_customer_id<>'' OR meta_account_id<>''").catch(() => []),
    D.all(db, "SELECT 'g'||a.customer_id AS k FROM gads_accounts a JOIN gads_reports r ON r.customer_id=a.customer_id WHERE a.managed=1 AND COALESCE(json_extract(r.json,'$.account.demo'),0)=0 UNION ALL SELECT 'm'||a.account_id FROM meta_accounts a JOIN meta_reports r ON r.account_id=a.account_id WHERE a.managed=1 AND COALESCE(json_extract(r.json,'$.account.demo'),0)=0").catch(() => [])]);
  const linked = new Map();
  for (const c of clients) { if (G.digits(c.g || "")) linked.set(`g${G.digits(c.g)}`, c.token); if (M.digits(c.m || "")) linked.set(`m${M.digits(c.m)}`, c.token); }
  return { tokens, seen, linked, report: new Set(live.map((v) => v.k)) };
}
const helloText = (name, label, url) => `[유어팀 광고 리포트] ${callName(name, "담당자님")}, ${label} 광고 성과를 언제든 보실 수 있는 주소입니다.\n\n${url}\n\n로그인 없이 누르면 바로 열리고, 매일 아침 새로 바뀝니다. 한 달이 끝나면 월간 결산도 같은 곳에 생깁니다.\n궁금한 점은 여기로 편하게 물어봐 주세요.\n${KAKAO_CHAT}`;
// 계정 카드의 한 줄 (구글 · 메타 화면). to = 누른 뒤 돌아올 곳
export function shareLine(st, a, origin, csrf, to) {
  const key = a.customer_id ? `g${G.digits(a.customer_id)}` : `m${M.digits(a.account_id)}`, name = clientName(a, key.slice(1));
  const t = st.tokens.get(key), own = st.linked.get(key), s = st.seen[key], label = key[0] === "g" ? "구글" : "메타";
  if (own) return `<p class="ads-small"><b>고객이 보는 주소</b> <a class="btn btn-ghost btn-sm" href="/ads/r/${esc(own)}${st.report && st.report.has(key) ? `/${key[0] === "g" ? "google" : "meta"}` : ""}" target="_blank" rel="noopener noreferrer">고객 화면 ↗</a> <span class="ads-muted">묶인 네이버 고객의 리포트 맨 위 '함께 맡기신 광고'에서 열립니다.</span></p>`;
  const form = (off, l) => `<form method="post" action="/super/channels/share" class="inline-form"${off ? ` data-confirm="고객에게 이미 보낸 주소가 더는 열리지 않습니다. 없앨까요?"` : ""}><input type="hidden" name="_csrf" value="${esc(csrf)}" /><input type="hidden" name="key" value="${esc(key)}" /><input type="hidden" name="to" value="${esc(to)}" />${off ? `<input type="hidden" name="off" value="1" />` : ""}<button class="btn btn-ghost btn-sm" aria-label="${esc(`${name} ${l}`)}">${l}</button></form>`;
  const nameForm = `<details class="ads-diag"><summary>고객에게 보일 이름: <b>${esc(name)}</b></summary>
    <form method="post" action="/super/channels/pub-name" class="ads-margin-form"><input type="hidden" name="_csrf" value="${esc(csrf)}" /><input type="hidden" name="key" value="${esc(key)}" /><input type="hidden" name="to" value="${esc(to)}" />
      <label class="ads-small">이름 <input name="name" maxlength="40" value="${esc(a.pub_name || "")}" placeholder="${esc(name)}" /></label> <button class="btn btn-ghost btn-sm">저장</button></form>
    <p class="ads-small ads-muted">고객 화면 · 월간 결산 · 메일 · 카톡 문구에 쓰입니다. 콘솔의 계정 이름은 그대로입니다. 비우면 계정 이름을 씁니다.</p></details>`;
  if (!t) return `<div class="ads-small"><b>고객이 보는 주소</b> ${form(false, "고객 주소 만들기")} <span class="ads-muted">로그인 없이 최근 성과와 월간 결산을 볼 수 있는 주소입니다. 보기만 됩니다.</span></div>${nameForm}`;
  return `<div class="ads-small"><b>고객이 보는 주소</b> <button type="button" class="btn btn-primary btn-sm" data-copy="${esc(helloText(name, label, `${origin}/ads/v/${t}`))}">카톡 문구 복사</button>
    <a class="btn btn-ghost btn-sm" href="/ads/v/${esc(t)}" target="_blank" rel="noopener noreferrer">고객 화면 ↗</a> ${form(true, "주소 없애기")}
    <span class="ads-muted">${s && s.n ? `고객이 ${Number(s.n)}번 열어 봄 · 마지막 ${esc(kstStamp(s.at, { year: false }))}` : "고객이 아직 열어 보지 않았습니다"}</span></div>${nameForm}`;
}

async function accountOf(db, key) {
  const id = String(key).slice(1), g = key[0] === "g", X = g ? G : M, a = await X.getAccount(db, id);
  return a ? { a, id, X, label: g ? "구글" : "메타", words: () => import(g ? "./gadsMonth.js" : "./metaPages.js") } : null;
}
async function fromToken(ctx) {
  const t = String((ctx.params && ctx.params.token) || "");
  if (offSite(ctx) || !A.TOKEN_RE.test(t)) return null;
  const map = await shareMap(ctx.db);
  if (!Object.hasOwn(map, t)) return null;
  const x = await accountOf(ctx.db, map[t]);
  return x && { ...x, key: map[t], token: t };
}
const page = (title, body, status = 200) => html(layout({ title, description: "우리 광고의 성과와 월간 결산입니다. 로그인 없이 바로 열립니다.", body, product: PRODUCT, noIndex: true, head: REPORT_CSS() + PRIVATE_HEAD,
  scripts: `<script src="${assetUrl("/js/ads-print.js")}" defer></script>` }), status, PRIVATE_HEADERS);
const wrong = () => page("페이지를 찾을 수 없습니다", `<div class="ads"><section class="section"><div class="container narrow ads-center"><h1 class="ads-h2">링크가 맞지 않습니다</h1>
  <p class="ads-muted">링크가 바뀌었을 수 있습니다. 담당자에게 새 링크를 요청해 주세요.</p></div></section></div>`, 404);
const ko = (ym) => `${Number(ym.slice(0, 4))}년 ${Number(ym.slice(5))}월`;

// 지금 성과(매일 아침 바뀜)와 월간 결산 목록
export async function mediaHome(ctx) {
  const x = await fromToken(ctx);
  return x ? homeOf(ctx, { ...x, month: (ym) => `/ads/v/${x.token}/m/${ym}` }) : wrong();
}
// 네이버 고객에게 묶인 구글 · 메타 계정의 지금 성과 (/ads/r/:token/google · meta). 예전엔 지난달 결산만 열려 지금 성과를 볼 곳이 없었다
export async function linkedHome(ctx, k) {
  const c = await clientFromToken(ctx), ch = k === "g" ? "google" : "meta";
  if (!c || !(await liveMedia(ctx.db, c)).includes(ch)) return wrong();
  const x = await accountOf(ctx.db, `${k}${String(k === "g" ? c.google_customer_id : c.meta_account_id).replace(/\D/g, "")}`);
  // 이름은 광고 계정 이름이 아니라 고객 이름으로 (월간 결산과 같게)
  return x ? homeOf(ctx, { ...x, a: { ...x.a, name: c.name || c.naver_name || x.a.name, pub_name: "" }, key: `${k}${x.id}`, month: (ym) => `/ads/r/${c.token}/m/${ym}/${ch}`, back: `/ads/r/${c.token}` }) : wrong();
}
// 새 숫자가 안 오는 까닭 (staleNote 의 why)
async function staleWhy(db, x) {
  if (!Number(x.a.managed)) return "off";
  if (x.key[0] === "g") { const w = (await G.linkWaits(db))[x.id]; return w ? "cut" : ""; }
  return (await M.metaCuts(db))[x.id] ? "cut" : await M.idleAt(db, x.id) ? "idle" : "";
}
async function homeOf(ctx, x) {
  const [raw, months, rest, acts, words] = await Promise.all([x.X.getReport(ctx.db, x.id), x.X.listMonths(ctx.db, x.id), restMap(ctx.db), x.X.listActions(ctx.db, x.id), x.words(), x.back ? null : recordOpen(ctx, x.key).catch(() => {})]);
  const r = quietReport(rest, x.key, raw), t = (r && r.totals) || {}, n = (v) => (Number(v) || 0).toLocaleString("ko-KR"), won = (v) => M.inCurrency(`${Math.round(Number(v) || 0).toLocaleString("ko-KR")}원`, x.key[0] === "m" && r && r.account && r.account.currency);
  const kpi = (k, v, s = "") => `<div class="ads-kpi"><span class="ads-kpi-k">${esc(k)}</span><b class="ads-kpi-v">${esc(v)}</b><span class="ads-kpi-s">${esc(s)}</span></div>`;
  const meta = x.key[0] === "m" && r ? M.resultsOf(r) : null, prof = r && r.mode === "profit" && !(meta && meta.leadOnly), at = Date.parse((r && r.generatedAt) || ""), day = Number.isFinite(at) ? new Date(at + 9 * 3600e3) : null;
  const kpis = r ? [kpi(x.a.vat ? "광고비 (부가세 포함)" : "광고비", won(t.cost)), kpi("클릭", `${n(t.clk)}번`),
    ...(prof ? [kpi("광고로 생긴 매출", won(t.sales), `구매 ${n(meta ? meta.conv : Math.round(Number(t.conv) || 0))}건`)] : []),
    ...(meta ? (meta.leads || meta.leadOnly ? [kpi("상담 신청", `${n(meta.leads)}건`, meta.cpl ? `1건에 ${won(meta.cpl)}` : "")] : []) : Number(t.leads) ? [kpi("상담 신청", `${n(t.leads)}건`)] : []),
    // 마진율을 받지 않은 고객에게는 남은 돈을 말하지 않음 (결산 · 메일과 같게)
    ...(prof && Number(x.a.margin_confirmed) === 1 && Number.isFinite(t.profit) ? [kpi("원가 · 광고비 빼고 남은 돈", won(t.profit))] : [])] : [];
  // 문의를 받는 구글 광고: 구글이 센 문의 (주간 메일과 같은 셈)
  const lead = r && !prof && x.key[0] === "g" ? leadConv(r.conversionSetup) : null;
  if (lead && lead.recent > 0) kpis.push(kpi("구글이 센 문의", `${n(lead.recent)}건`, "최근 30일"));
  const daily = (Array.isArray(r && r.daily) ? r.daily : []).filter((d) => d && d.date).map((d) => ({ date: String(d.date), cost: Number(d.cost) || 0, profit: 0 }));
  // 우리가 바꿔 드린 것: 최근 28일, 되돌린 것은 뺌
  const from = Date.now() - 28 * 864e5, did = acts.filter((v) => (v.status == null || v.status === "applied") && !v.undone_at && Date.parse(v.done_at) > from);
  const sm = (r && r.effectsSummary) || {}, seen = Number(sm.measured) || (Array.isArray(r && r.effects) ? r.effects.length : 0), better = Number(sm.better) || 0;
  const stale = r && staleNote(r) ? staleNote(r, await staleWhy(ctx.db, x).catch(() => "")) : "";
  const stop = r && !stale && (Array.isArray(r.alerts) ? r.alerts : []).some((v) => v && v.type === "stopped");
  const gap = meta && r.tracking ? M.gapNote(r.tracking.gaps, stale ? null : r.tracking) : "";
  const title = `${x.label} 광고 리포트`;
  return page(`${clientName(x.a, "광고")} ${title}`, `<div class="ads"><section class="section"><div class="container narrow">
    ${x.back ? `<p style="margin-bottom:18px"><a class="btn btn-ghost btn-sm" href="${esc(x.back)}">← 네이버 광고 리포트로</a></p>` : ""}
    <h1 class="ads-h2">${esc(clientName(x.a, "고객"))} 님 ${esc(title)}</h1>
    ${stop ? `<p class="flash flash-err">지금 광고가 나가지 않고 있습니다. 담당자가 확인하고 있으며, 궁금하시면 아래 카카오톡으로 물어봐 주세요.</p>` : ""}
    ${stale ? `<p class="flash flash-warn">${esc(stale)}</p>` : ""}
    ${gap ? `<p class="flash flash-warn">${esc(gap)}</p>` : ""}
    ${r ? `<h2 class="ads-h3">${stale ? "그때까지" : "최근"} ${Number((r.period || {}).days) || 28}일 성과</h2><div class="ads-kpis">${kpis.join("")}</div>
      ${day && !stale ? `<p class="ads-muted ads-small" style="margin-top:10px">${day.getUTCMonth() + 1}월 ${day.getUTCDate()}일에 정리한 숫자입니다. 매일 아침 새로 바뀝니다.</p>` : ""}` : `<p class="ads-muted">아직 정리된 성과가 없습니다. 분석이 끝나면 여기에 보입니다.</p>`}
    ${daily.some((d) => d.cost > 0) ? `<h2 class="ads-h3" style="margin-top:28px">날짜별 광고비</h2>${svgDaily(daily, true)}` : ""}
    ${r ? `<h2 class="ads-h3" style="margin-top:28px">최근 28일 동안 바꿔 드린 것${did.length ? ` ${did.length}건` : ""}</h2>
      ${did.length ? `<div style="overflow-x:auto"><table class="ads-table ads-left" style="min-width:0;white-space:normal"><thead><tr><th>날짜</th><th>대상</th><th class="ads-l">바꾼 내용</th></tr></thead><tbody>${words.changeRows(did.slice(0, 10))}</tbody></table></div>${did.length > 10 ? `<p class="ads-muted ads-small">최근 10건만 보입니다. 나머지는 월간 결산에 있습니다.</p>` : ""}`
        : `<p class="ads-muted">이 기간에는 바꾼 것이 없습니다. 매일 아침 살펴보고, 바꿀 까닭이 있을 때만 바꿉니다.</p>`}
      ${seen && better ? `<p class="ads-small" style="margin-top:10px">그동안 바꾼 것 ${n(seen)}건을 앞뒤 같은 날수로 견줬더니 <b>${n(better)}건이 좋아졌습니다</b>. 계절 · 경쟁 영향도 섞여 있습니다.</p>` : ""}` : ""}
    <h2 class="ads-h3" style="margin-top:28px">월간 결산</h2>
    ${months.length ? `<p class="ads-months">${months.map((ym) => `<a class="btn btn-ghost btn-sm" href="${esc(x.month(ym))}">${ko(ym)}</a>`).join(" ")}</p>` : `<p class="ads-muted">한 달이 지나면 첫 결산이 여기에 생깁니다.</p>`}
    <p style="margin-top:28px"><a class="btn btn-primary btn-sm" href="${KAKAO_CHAT}" target="_blank" rel="noopener noreferrer">카카오톡으로 물어보기</a></p>
  </div></section></div>`);
}
export async function mediaShareMonth(ctx) {
  const x = await fromToken(ctx), ym = String((ctx.params && ctx.params.ym) || "");
  const m = x && A.validMonth(ym) ? await x.X.getMonth(ctx.db, x.id, ym) : null;
  if (!m) return wrong();
  await recordOpen(ctx, x.key).catch(() => {});
  const title = `${ko(ym)} ${x.label} 광고 결산`;
  return page(`${clientName(x.a, "광고")} ${title}`, (await x.words()).monthBody(x.a, m, await x.X.monthActions(ctx.db, x.id, ym), title, { back: `/ads/v/${x.token}`, others: [] }));
}
const CARD = { gads: "/super/gads", meta: "/super/meta" };
const audit = (ctx, action, detail) => D.logAudit(ctx.db, { associationId: null, userId: ctx.user && ctx.user.id, actorName: (ctx.user && ctx.user.name) || "", action, detail }).catch(() => {});
export async function superPubName(ctx) {
  const f = ctx.form || new URLSearchParams(), key = String(f.get("key") || ""), to = CARD[f.get("to")] || CARD.gads;
  if (!sameOrigin(ctx)) return back(to, "다른 사이트에서 보낸 요청은 받지 않습니다.", true);
  if (!/^[gm]\d{1,20}$/.test(key) || !(await accountOf(ctx.db, key))) return back(to, "어느 계정인지 알 수 없습니다.", true);
  const v = await setPubName(ctx.db, key, f.get("name"));
  await audit(ctx, "ads.pub_name", `${key} ${v ? "이름 정함" : "이름 비움"}`);
  return back(`${to}#${key[0]}-${key.slice(1)}`, v ? `고객에게는 '${v}'(으)로 보입니다.` : "고객에게 계정 이름으로 보입니다.");
}
// 주소 만들기 · 없애기 (모든 매체 화면)
export async function superShare(ctx) {
  const f = ctx.form || new URLSearchParams(), key = String(f.get("key") || ""), off = f.get("off") === "1", card = CARD[f.get("to")], to = card || "/super/channels";
  if (!sameOrigin(ctx)) return back(to, "다른 사이트에서 보낸 요청은 받지 않습니다.", true);
  if (!/^[gm]\d{1,20}$/.test(key) || !(await accountOf(ctx.db, key))) return back(to, "어느 계정인지 알 수 없습니다.", true);
  const [map, seen] = await Promise.all([shareMap(ctx.db), seenMap(ctx.db)]), had = Object.keys(map).filter((t) => map[t] === key);
  if (off) for (const t of had) delete map[t];
  else if (!had.length) map[A.newToken()] = key;
  if (seen[key] && (off || !had.length)) { delete seen[key]; await D.setSetting(ctx.db, SEEN, JSON.stringify(seen)); }      // 새 주소는 처음부터 다시 셈
  await D.setSetting(ctx.db, KEY, JSON.stringify(map));
  await audit(ctx, "ads.share", `${key} ${off ? "주소 없앰" : "주소 만듦"}`);
  return back(card ? `${to}#${key[0]}-${key.slice(1)}` : `${to}#month`, off ? "고객 주소를 없앴습니다. 전에 보낸 주소는 이제 열리지 않습니다." : "고객이 여는 주소를 만들었습니다. '카톡 문구 복사'에 주소가 들어갑니다.");
}

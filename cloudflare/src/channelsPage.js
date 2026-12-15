// 모든 매체 한눈에: 광고주 한 줄에 네이버 · 구글 · 메타의 광고비와 '광고로 남은 돈'을 나란히 (운영사 전용, 읽기만).
// 숫자는 각 매체의 최신 리포트(보통 지난 28일)를 그대로 쓴다. 새로 계산하지 않는다.
// 네이버 리포트 안의 메타 · 구글 칸(revate naverads channels.attach)과 구글 AI 리포트(gads_reports)가 둘 다 있으면
// 구글 AI 리포트를 쓴다 (구매 전환만 · 원가 반영이 더 정확).
import { esc, kstStamp } from "./util.js";
import { layout, assetUrl } from "./render.js";
import { html } from "./http.js";
import * as A from "./ads.js";
import * as G from "./googleAds.js";
import * as M from "./metaAds.js";

const NOSTORE = { "cache-control": "no-store" };
const won = (n) => `${Math.round(Number(n) || 0).toLocaleString("ko-KR")}원`;
const pct = (n) => `${Math.round((Number(n) || 0) * 100).toLocaleString("ko-KR")}%`;
const stamp = (iso) => (iso ? kstStamp(iso, { year: false }) : "");
const DAY = 86400000;

const SIDE = `<aside class="console-side"><nav>
  <a href="/super#s-home">고객사</a><a href="/super#s-sales">영업</a><a href="/super#s-money">알림톡·정산</a><a href="/super#s-settings">설정·보안</a>
  <span class="side-sep" aria-hidden="true"></span>
  <a href="/super/channels" class="on" aria-current="page">모든 매체 한눈에</a>
  <a href="/super/ads">광고 리포트</a>
  <a href="/super/gads">구글 광고</a>
  <a href="/super/meta">메타 광고</a></nav></aside>`;

// 한 매체 칸: {cost, sales, profit|null, at, days, link}
function cellOf(rep, link) {
  if (!rep || !rep.totals) return null;
  const t = rep.totals, prof = rep.mode === "profit";
  return { cost: Number(t.cost) || 0, sales: Number(t.sales) || 0, profit: prof ? Number(t.profit) || 0 : null,
    at: rep.generatedAt || "", days: Number((rep.period || {}).days) || 0, link };
}

// 광고주별 줄 만들기 (테스트에서도 부른다)
export async function channelRows(db, now = Date.now()) {
  const [clients, gAccounts, mAccounts] = await Promise.all([A.listClients(db), G.listAccounts(db), M.listAccounts(db)]);
  const mById = new Map(mAccounts.map((a) => [a.account_id, a]));
  const mUsed = new Set();
  // 메타 AI 리포트(meta_reports): 누르고 산 구매만 인정 · 마진 반영이라 네이버 리포트 안의 메타 칸보다 정확
  const metaCell = async (a) => {
    const rep = await M.getReport(db, a.account_id);
    const c = cellOf(rep && !(rep.account && rep.account.demo) ? rep : null, `/super/meta#m-${a.account_id}`);
    if (c) { c.pending = M.planItems(rep).length; c.ai = true; }
    return c;
  };
  const gById = new Map(gAccounts.map((a) => [G.digits(a.customer_id), a]));
  const used = new Set();
  const rows = [];
  const gadsCell = async (a) => {
    const rep = await G.getReport(db, a.customer_id);
    const c = cellOf(rep && !(rep.account && rep.account.demo) ? rep : null, `/super/gads#g-${G.digits(a.customer_id)}`);
    if (!c) return null;
    const applied = await G.appliedProposalIds(db, a.customer_id, rep.generatedAt ? new Date(Date.parse(rep.generatedAt) - DAY).toISOString() : "");
    c.pending = (rep.proposals || []).filter((p) => !applied.has(p.id)).length;
    c.ai = true;
    return c;
  };
  for (const c of clients.slice(0, 300)) {
    const rep = await A.getReport(db, c.customer_id);
    const ch = (rep && rep.channels) || {};
    const gid = G.digits(c.google_customer_id || "");
    let google = null;
    if (gid && gById.has(gid)) { google = await gadsCell(gById.get(gid)); used.add(gid); }
    if (!google && ch.google) google = cellOf({ ...ch.google, generatedAt: rep.generatedAt, period: rep.period }, `/super/ads#c-${c.customer_id}`);
    const naver = cellOf(rep, `/super/ads#c-${c.customer_id}`);
    const mid = M.digits(c.meta_account_id || "");
    let meta = null;
    if (mid && mById.has(mid)) { meta = await metaCell(mById.get(mid)); mUsed.add(mid); }
    if (!meta && ch.meta) meta = cellOf({ ...ch.meta, generatedAt: rep.generatedAt, period: rep.period }, `/super/ads#c-${c.customer_id}`);
    if (!naver && !google && !meta) continue;
    rows.push({ name: c.name || c.naver_name || c.customer_id, naver, google, meta });
  }
  for (const a of gAccounts) {
    if (used.has(G.digits(a.customer_id))) continue;
    const google = await gadsCell(a);
    if (google) rows.push({ name: a.name || G.dashed(a.customer_id), naver: null, google, meta: null });
  }
  for (const a of mAccounts) {
    if (mUsed.has(a.account_id)) continue;
    const meta = await metaCell(a);
    if (meta) rows.push({ name: a.name || `act_${a.account_id}`, naver: null, google: null, meta });
  }
  for (const r of rows) {
    const cells = [r.naver, r.google, r.meta].filter(Boolean);
    r.cost = cells.reduce((s, c) => s + c.cost, 0);
    r.sales = cells.reduce((s, c) => s + c.sales, 0);
    // 남은 돈 합계는 모든 칸이 이익을 계산했을 때만 (일부만 더하면 실제보다 좋아 보인다)
    r.profit = cells.every((c) => c.profit != null) ? cells.reduce((s, c) => s + c.profit, 0) : null;
    r.pending = ((r.google && r.google.pending) || 0) + ((r.meta && r.meta.pending) || 0);
    r.stale = cells.some((c) => c.at && now - Date.parse(c.at) > 3 * DAY);
  }
  rows.sort((x, y) => y.cost - x.cost);
  return rows;
}

function cellHtml(c) {
  if (!c) return `<td class="ads-muted">-</td>`;
  const p = c.profit == null ? `<span class="ads-muted">이익 계산 전</span>`
    : `<span class="${c.profit < 0 ? "ch-loss" : "ch-gain"}">${won(c.profit)}</span>`;
  return `<td><a href="${esc(c.link)}">${won(c.cost)}</a><br><span class="ads-small">${p}${c.pending ? ` · 제안 ${c.pending}건` : ""}</span></td>`;
}

export async function superChannels(ctx) {
  const { db, user, csrf } = ctx;
  const rows = await channelRows(db);
  const sum = (k) => rows.reduce((s, r) => s + (Number(r[k]) || 0), 0);
  const cost = sum("cost"), sales = sum("sales");
  const losing = rows.filter((r) => r.profit != null && r.profit < 0).length;
  const pending = sum("pending");
  const table = rows.length ? `<div class="table-scroll"><table class="ads-table">
    <caption class="sr-only">광고주별 매체 광고비와 광고로 남은 돈</caption>
    <thead><tr><th scope="col">광고주</th><th scope="col">네이버</th><th scope="col">구글</th><th scope="col">메타</th>
      <th scope="col">광고비 합계</th><th scope="col">광고 수익률</th><th scope="col">남은 돈 합계</th></tr></thead>
    <tbody>${rows.map((r) => `<tr><th scope="row">${esc(r.name)}${r.stale ? ` <span class="badge badge-muted">분석 오래됨</span>` : ""}</th>
      ${cellHtml(r.naver)}${cellHtml(r.google)}${cellHtml(r.meta)}
      <td>${won(r.cost)}</td><td>${r.cost ? pct(r.sales / r.cost) : "-"}</td>
      <td>${r.profit == null ? `<span class="ads-muted">-</span>` : `<b class="${r.profit < 0 ? "ch-loss" : "ch-gain"}">${won(r.profit)}</b>`}</td></tr>`).join("")}</tbody>
  </table></div>` : `<p class="empty">아직 분석 리포트가 있는 광고주가 없습니다. 네이버는 <a href="/super/ads">광고 리포트</a>, 구글은 <a href="/super/gads">구글 광고</a>에서 등록합니다.</p>`;
  const body = `<section class="dash dash-shell ads"><div class="container">
    <div class="dash-head"><div><h1 class="dash-title">모든 매체 한눈에</h1>
      <p class="dash-sub">광고주마다 네이버 · 구글 · 메타 광고비와 광고로 남은 돈을 한 줄에. 숫자를 누르면 그 매체 화면으로 갑니다</p></div></div>
    <div class="console-grid">${SIDE}<div class="console-main">
      <section class="panel"><div class="kpi-grid">
        <div class="kpi"><span class="kpi-k">광고주</span><b class="kpi-v">${rows.length}곳</b></div>
        <div class="kpi"><span class="kpi-k">전체 광고비</span><b class="kpi-v">${won(cost)}</b></div>
        <div class="kpi"><span class="kpi-k">전체 광고 수익률</span><b class="kpi-v">${cost ? pct(sales / cost) : "-"}</b></div>
        <div class="kpi"><span class="kpi-k">손해 보는 광고주 · 검토 대기 제안</span><b class="kpi-v">${losing}곳 · ${pending}건</b></div>
      </div></section>
      <section class="panel">${table}</section>
      <p class="honest-line">기간은 매체마다 가장 최근 분석(보통 지난 28일) 기준이라 날짜가 조금씩 다를 수 있습니다.
        '남은 돈'은 원가 · 광고비를 뺀 값이고, 한 매체라도 이익을 계산하지 못했으면 합계를 비워 둡니다. 같은 손님이 두 매체를 거쳐 사면 양쪽 매출에 함께 잡힐 수 있습니다.</p>
    </div></div></div></section>`;
  return html(layout({ title: "모든 매체 한눈에", console: "super", user, body, csrf,
    head: `<link rel="stylesheet" href="${assetUrl("/css/ads.css")}" />` }), 200, NOSTORE);
}

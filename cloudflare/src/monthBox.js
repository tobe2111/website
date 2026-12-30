// 지난달 보고서 모아 보기 (모든 매체 화면): 고객 한 줄에 네이버 · 구글 · 메타의 지난달 결산과 보낼 글, '보냄' 표시.
// 네이버 고객(과 거기에 묶인 구글 · 메타)은 고객이 여는 주소로, 묶이지 않은 구글 · 메타 계정은 PDF 로 저장해 붙여 보낸다.
import { esc, KAKAO_CHAT, callName, clientName } from "./util.js";
import { back } from "./http.js";
import * as D from "./db.js";
import * as A from "./ads.js";
import * as G from "./googleAds.js";
import * as M from "./metaAds.js";
import { lastMonthKst } from "./adsPages.js";
import { shareTokens } from "./mediaShare.js";

const NAME = { naver: "네이버", google: "구글", meta: "메타(인스타그램 · 페이스북)" }, SHORT = { naver: "네이버", google: "구글", meta: "메타" };
const sentKey = (ym) => `ads_month_sent:${ym}`;
async function sentMap(db, ym) {
  try { const v = JSON.parse((await D.getSetting(db, sentKey(ym))) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; }
}

// [{key, name, naver, google, meta, email}] : 지난달 보고서가 하나라도 있는 고객. 묶어 둔 구글 · 메타는 네이버 고객 줄에 합침
export async function monthRows(db, clients, now = Date.now()) {
  const ym = lastMonthKst(now);
  const has = async (table, col, more = "") => new Set((await D.all(db, `SELECT ${col} AS id FROM ${table} WHERE month=?${more}`, ym)).map((r) => String(r.id)));
  const [n, rest, g, m, gAcc, mAcc, sent, share] = await Promise.all([has("ads_monthly", "customer_id", ` AND ${A.MONTH_RAN}`), has("ads_monthly", "customer_id", ` AND NOT ${A.MONTH_RAN}`), has("gads_monthly", "customer_id"), has("meta_monthly", "account_id"),
    G.listAccounts(db), M.listAccounts(db), sentMap(db, ym), shareTokens(db)]);
  const rows = [], rested = [], gUsed = new Set(), mUsed = new Set();
  for (const c of clients) {
    const gid = G.digits(c.google_customer_id || ""), mid = M.digits(c.meta_account_id || "");
    const r = { key: `n${c.customer_id}`, name: c.name || c.naver_name || c.customer_id, token: c.token, email: !!c.email,
      naver: n.has(String(c.customer_id)), google: g.has(gid) ? gid : "", meta: m.has(mid) ? mid : "" };
    if (r.google) gUsed.add(gid);
    if (r.meta) mUsed.add(mid);
    if (r.naver || r.google || r.meta) rows.push(r);
    else if (rest.has(String(c.customer_id))) rested.push(r.name);      // 그 달에 광고를 쉬어 보낼 것이 없는 고객
  }
  for (const a of gAcc) { const id = G.digits(a.customer_id); if (g.has(id) && !gUsed.has(id)) rows.push({ key: `g${id}`, name: a.name || G.dashed(id), pub: clientName(a), google: id, email: !!a.report_email }); }
  for (const a of mAcc) if (m.has(a.account_id) && !mUsed.has(a.account_id)) rows.push({ key: `m${a.account_id}`, name: a.name || `act_${a.account_id}`, pub: clientName(a), meta: a.account_id, email: !!a.report_email });
  for (const r of rows) { r.sent = String(sent[r.key] || ""); if (!r.token) r.share = share.get(r.key) || ""; }
  return { ym, rested, missing: await missingOf(db, clients, ym, { gAcc, mAcc, g, m }, now).catch(() => []), rows: rows.sort((a, b) => Number(!!a.sent) - Number(!!b.sent)) };
}

// 지난달에 광고비를 썼는데 결산이 없는 고객 [{name, k}]. 1일 오전 10시부터 봄 (그 전에는 만드는 중)
async function missingOf(db, clients, ym, { gAcc, mAcc, g, m }, now) {
  const kst = new Date(now + 9 * 3600e3), start = new Date(Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), 1) - 9 * 3600e3).toISOString();
  if (kst.getUTCDate() === 1 && kst.getUTCHours() < 10) return [];
  const { ids } = await A.missingMonth(db, now);
  const out = clients.filter((c) => ids.has(String(c.customer_id))).map((c) => ({ name: c.name || c.naver_name || String(c.customer_id), k: "naver" }));
  const old = (a) => a.managed && String(a.created_at || "").replace(" ", "T") < start.slice(0, 19);
  const spent = (r) => !!r && !(r.account && r.account.demo) && (Array.isArray(r.daily) ? r.daily : []).some((d) => d && Number(d.cost) > 0 && String(d.date || "").startsWith(ym));
  const more = [...gAcc.filter((a) => old(a) && !g.has(G.digits(a.customer_id))).map(async (a) => (spent(await G.getReport(db, a.customer_id)) ? { name: a.name || G.dashed(a.customer_id), k: "google" } : null)),
    ...mAcc.filter((a) => old(a) && !m.has(a.account_id)).map(async (a) => (spent(await M.getReport(db, a.account_id)) ? { name: a.name || `act_${a.account_id}`, k: "meta" } : null))];
  return [...out, ...(await Promise.all(more)).filter(Boolean)];
}
export function monthText(r, ym, origin) {
  if (r.share && origin) return [`[유어팀 광고 리포트] ${callName(r.pub || r.name)}, ${Number(ym.slice(5))}월 광고 결산이 나왔습니다.`,
    `아래 주소를 누르시면 바로 보입니다. 로그인은 필요 없습니다.\n${origin}/ads/v/${r.share}/m/${ym}`,
    `요즘 성과는 여기에서 매일 아침 새로 보실 수 있습니다.\n${origin}/ads/v/${r.share}`,
    `궁금한 점은 여기로 편하게 물어봐 주세요.\n${KAKAO_CHAT}`].join("\n\n");
  const kinds = ["naver", "google", "meta"].filter((k) => r[k]), open = r.token && origin;      // 네이버 고객에 묶인 매체는 고객이 자기 주소로 열고, 아니면 PDF 로
  const links = open ? kinds.map((k) => [k, `${origin}/ads/r/${r.token}/m/${ym}${k === "naver" ? "" : `/${k}`}`]) : [];
  const parts = [`[유어팀 광고 리포트] ${callName(r.pub || r.name)}, ${Number(ym.slice(5))}월 광고 결산이 나왔습니다.`];
  if (links.length) parts.push(`아래 주소를 누르시면 바로 보입니다. 로그인은 필요 없습니다.\n${links.map(([k, u]) => (links.length > 1 || k !== "naver" ? `${NAME[k]}: ` : "") + u).join("\n")}`);
  else parts.push(`${kinds.map((k) => NAME[k]).join(" · ")} 광고 결산은 함께 보내 드리는 PDF 파일에 있습니다.`);
  parts.push(`한 달 동안의 광고비와 성과, 다음 달에 먼저 할 일을 정리했습니다. 궁금한 점은 여기로 편하게 물어봐 주세요.\n${KAKAO_CHAT}`);
  return parts.join("\n\n");
}

export function monthBox({ ym, rows, rested = [], missing = [] }, origin, csrf, now = Date.now()) {
  if (!rows.length && !missing.length) return "";
  const left = rows.filter((r) => !r.sent).length, day = new Date(now + 9 * 3600e3).getUTCDate(), mo = Number(ym.slice(5));
  const btn = (href, k) => `<a class="btn btn-ghost btn-xs" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${SHORT[k]} ↗</a>`;
  const shareForm = (r) => `${r.share ? `<a class="btn btn-ghost btn-xs" href="/ads/v/${esc(r.share)}" target="_blank" rel="noopener noreferrer">고객 화면 ↗</a>` : ""}<form method="post" action="/super/channels/share" class="inline-form"${r.share ? ` data-confirm="고객에게 이미 보낸 주소가 더는 열리지 않습니다. 없앨까요?"` : ""}><input type="hidden" name="_csrf" value="${esc(csrf)}" /><input type="hidden" name="key" value="${esc(r.key)}" />${
    r.share ? `<input type="hidden" name="off" value="1" /><button class="btn btn-ghost btn-xs">주소 없애기</button>` : `<button class="btn btn-ghost btn-xs">고객 주소 만들기</button>`}</form>`;
  const li = (r) => `<li><div><b>${esc(r.name)}</b> ${r.sent ? `<span class="badge badge-ok">${esc(`${Number(r.sent.slice(5, 7))}월 ${Number(r.sent.slice(8, 10))}일 보냄`)}</span>` : ""}
      <span class="ads-sub2">${[!r.token && !r.share ? "고객이 여는 주소가 아직 없습니다. '고객 주소 만들기'를 누르거나 PDF 로 저장해 붙여 주세요" : "", r.email ? "이메일 등록됨" : ""].filter(Boolean).join(" · ")}</span>
      <span style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px">${r.naver && r.token ? btn(`${origin}/ads/r/${r.token}/m/${ym}`, "naver") : ""}${r.google ? btn(r.token ? `${origin}/ads/r/${r.token}/m/${ym}/google` : `/super/gads/${r.google}/month/${ym}`, "google") : ""}${r.meta ? btn(r.token ? `${origin}/ads/r/${r.token}/m/${ym}/meta` : `/super/meta/${r.meta}/month/${ym}`, "meta") : ""}</span></div>
      <span style="display:flex;flex-wrap:wrap;gap:6px;margin-left:auto"><button type="button" class="btn btn-ghost btn-xs" data-copy="${esc(monthText(r, ym, origin))}">카톡 문구 복사</button>
      <form method="post" action="/super/channels/month-sent" class="inline-form"><input type="hidden" name="_csrf" value="${esc(csrf)}" /><input type="hidden" name="ym" value="${esc(ym)}" /><input type="hidden" name="key" value="${esc(r.key)}" />${
        r.sent ? `<input type="hidden" name="undo" value="1" /><button class="btn btn-ghost btn-xs">보냄 취소</button>` : `<button class="btn btn-primary btn-xs">보냄 표시</button>`}</form>${r.token ? "" : shareForm(r)}</span></li>`;
  // 월초이고 아직 안 보낸 곳이 있을 때만 펼쳐 둔다
  return `<section class="panel" id="month"><details class="ads-diag"${(left && day <= 15) || missing.length ? " open" : ""}><summary><b>${mo}월 보고서 보내기</b> <span class="badge badge-muted">${left ? `${left}곳 남음` : "모두 보냄"}</span></summary>
    ${missing.length ? `<p class="ads-small" id="month-missing"><b class="ch-loss">결산이 아직 만들어지지 않은 고객 ${missing.length}곳</b>: ${esc(missing.map((x) => `${x.name} (${SHORT[x.k]})`).join(", "))}. ${
      day <= 7 ? "광고비는 썼는데 결산이 없습니다. 다음 날 아침 분석 때 저절로 다시 만듭니다." : "저절로 다시 만드는 기간(7일)이 지났습니다. 이 고객의 연결이 끊기지 않았는지 확인해 주세요."}</p>` : ""}
    <p class="panel-hint">지난달 결산이 만들어진 고객 ${rows.length}곳입니다. 문구를 복사해 카톡으로 보내고 '보냄 표시'를 누르면 아래로 내려갑니다.${
      day < 8 ? ` 늦게 잡히는 구매가 있어 8일 아침에 숫자를 한 번 더 맞춥니다. 급하지 않으면 그 뒤에 보내는 편이 정확합니다.` : ""}</p>
    <ul class="ads-todo">${rows.map(li).join("")}</ul>${rested.length ? `<p class="ads-small ads-muted">${mo}월에 광고비가 없어 뺀 고객 ${rested.length}곳: ${esc(rested.join(", "))}</p>` : ""}</details></section>`;
}

export async function superMonthSent(ctx) {
  const f = ctx.form || new URLSearchParams(), ym = String(f.get("ym") || ""), key = String(f.get("key") || "");
  const to = "/super/channels";
  if (!A.validMonth(ym) || !/^[ngm]\d{1,20}$/.test(key)) return back(to, "어느 보고서인지 알 수 없습니다.", true);
  const v = await sentMap(ctx.db, ym);
  if (f.get("undo") === "1") delete v[key];
  else v[key] = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  await D.setSetting(ctx.db, sentKey(ym), JSON.stringify(v));
  return back(`${to}#month`, f.get("undo") === "1" ? "보냄 표시를 지웠습니다." : "보냄으로 표시했습니다.");
}

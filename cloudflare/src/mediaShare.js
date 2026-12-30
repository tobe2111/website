// 구글 · 메타만 하는 고객이 로그인 없이 여는 주소 (/ads/v/:token). 네이버 고객과 묶이지 않은 계정은 볼 주소가 없어 PDF 로만 보냈다.
// 주소는 운영자가 '고객 주소 만들기'를 누를 때만 생기고, '주소 없애기'를 누르면 그 자리에서 열리지 않는다. 읽기 전용이다.
import { esc, KAKAO_CHAT } from "./util.js";
import { layout, assetUrl } from "./render.js";
import { html, back } from "./http.js";
import * as D from "./db.js";
import * as A from "./ads.js";
import * as G from "./googleAds.js";
import * as M from "./metaAds.js";
import { restMap, quietReport } from "./adsRest.js";
import { PRODUCT, REPORT_CSS, PRIVATE_HEADERS, PRIVATE_HEAD, offSite } from "./adsPages.js";

const KEY = "ads_share";      // {비밀 주소: "g구글번호" | "m메타번호"}
async function shareMap(db) {
  try { const v = JSON.parse((await D.getSetting(db, KEY)) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
export const shareTokens = async (db) => new Map(Object.entries(await shareMap(db)).map(([t, k]) => [k, t]));      // {"g123": 비밀 주소}

async function accountOf(db, key) {
  const id = String(key).slice(1), g = key[0] === "g", X = g ? G : M, a = await X.getAccount(db, id);
  return a ? { a, id, X, label: g ? "구글" : "메타", body: async () => (await import(g ? "./gadsMonth.js" : "./metaPages.js")).monthBody } : null;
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
  if (!x) return wrong();
  const [raw, months, rest] = await Promise.all([x.X.getReport(ctx.db, x.id), x.X.listMonths(ctx.db, x.id), restMap(ctx.db)]);
  const r = quietReport(rest, x.key, raw), t = (r && r.totals) || {}, n = (v) => (Number(v) || 0).toLocaleString("ko-KR"), won = (v) => `${Math.round(Number(v) || 0).toLocaleString("ko-KR")}원`;
  const kpi = (k, v, s = "") => `<div class="ads-kpi"><span class="ads-kpi-k">${esc(k)}</span><b class="ads-kpi-v">${esc(v)}</b><span class="ads-kpi-s">${esc(s)}</span></div>`;
  const prof = r && r.mode === "profit", at = Date.parse((r && r.generatedAt) || ""), day = Number.isFinite(at) ? new Date(at + 9 * 3600e3) : null;
  const kpis = r ? [kpi(x.a.vat ? "광고비 (부가세 포함)" : "광고비", won(t.cost)), kpi("클릭", `${n(t.clk)}번`),
    ...(prof ? [kpi("광고로 생긴 매출", won(t.sales), `구매 ${n(Math.round(Number(t.conv) || 0))}건`)] : []),
    ...(Number(t.leads) ? [kpi("상담 신청", `${n(t.leads)}건`)] : []),
    // 마진율을 받지 않은 고객에게는 남은 돈을 말하지 않음 (결산 · 메일과 같게)
    ...(prof && Number(x.a.margin_confirmed) === 1 && Number.isFinite(t.profit) ? [kpi("원가 · 광고비 빼고 남은 돈", won(t.profit))] : [])] : [];
  const stop = r && (Array.isArray(r.alerts) ? r.alerts : []).some((v) => v && v.type === "stopped");
  const title = `${x.label} 광고 리포트`;
  return page(`${x.a.name || "광고"} ${title}`, `<div class="ads"><section class="section"><div class="container narrow">
    <h1 class="ads-h2">${esc(x.a.name || "고객")} 님 ${esc(title)}</h1>
    ${stop ? `<p class="flash flash-error">지금 광고가 나가지 않고 있습니다. 담당자가 확인하고 있으며, 궁금하시면 아래 카카오톡으로 물어봐 주세요.</p>` : ""}
    ${r ? `<h2 class="ads-h3">최근 ${Number((r.period || {}).days) || 28}일 성과</h2><div class="ads-kpis">${kpis.join("")}</div>
      ${day ? `<p class="ads-muted ads-small" style="margin-top:10px">${day.getUTCMonth() + 1}월 ${day.getUTCDate()}일에 정리한 숫자입니다. 매일 아침 새로 바뀝니다.</p>` : ""}` : `<p class="ads-muted">아직 정리된 성과가 없습니다. 분석이 끝나면 여기에 보입니다.</p>`}
    <h2 class="ads-h3" style="margin-top:28px">월간 결산</h2>
    ${months.length ? `<p class="ads-months">${months.map((ym) => `<a class="btn btn-ghost btn-sm" href="/ads/v/${esc(x.token)}/m/${esc(ym)}">${ko(ym)}</a>`).join(" ")}</p>` : `<p class="ads-muted">한 달이 지나면 첫 결산이 여기에 생깁니다.</p>`}
    <p style="margin-top:28px"><a class="btn btn-primary btn-sm" href="${KAKAO_CHAT}" target="_blank" rel="noopener noreferrer">카카오톡으로 물어보기</a></p>
  </div></section></div>`);
}
export async function mediaShareMonth(ctx) {
  const x = await fromToken(ctx), ym = String((ctx.params && ctx.params.ym) || "");
  const m = x && A.validMonth(ym) ? await x.X.getMonth(ctx.db, x.id, ym) : null;
  if (!m) return wrong();
  const title = `${ko(ym)} ${x.label} 광고 결산`;
  return page(`${x.a.name || "광고"} ${title}`, (await x.body())(x.a, m, await x.X.monthActions(ctx.db, x.id, ym), title, { back: `/ads/v/${x.token}`, others: [] }));
}
// 주소 만들기 · 없애기 (모든 매체 화면)
export async function superShare(ctx) {
  const f = ctx.form || new URLSearchParams(), key = String(f.get("key") || ""), off = f.get("off") === "1", to = "/super/channels";
  if (!/^[gm]\d{1,20}$/.test(key) || !(await accountOf(ctx.db, key))) return back(to, "어느 계정인지 알 수 없습니다.", true);
  const map = await shareMap(ctx.db), had = Object.keys(map).filter((t) => map[t] === key);
  if (off) for (const t of had) delete map[t];
  else if (!had.length) map[A.newToken()] = key;
  await D.setSetting(ctx.db, KEY, JSON.stringify(map));
  return back(`${to}#month`, off ? "고객 주소를 없앴습니다. 전에 보낸 주소는 이제 열리지 않습니다." : "고객이 여는 주소를 만들었습니다. '카톡 문구 복사'에 주소가 들어갑니다.");
}

// 구글 월간 보고서: 광고주에게 PDF 로 드리는 한 달 결산 (/super/gads/:id/month/:ym)
// 자료는 매일 자동 실행(revate googleads/month_google.py)이 1일에 만들고 8일에 숫자를 한 번 더 맞춘다. 마진율 · 내부 판정은 싣지 않는다
import { esc, kstStamp, periodKo, clientName } from "./util.js";
import { layout, assetUrl } from "./render.js";
import { html, back } from "./http.js";
import * as G from "./googleAds.js";
import { svgDaily, delta, profitDelta, settleLine, ranLine, REPORT_CSS, PRODUCT } from "./adsPages.js";

const HERE = "/super/gads";
const list = (v) => (Array.isArray(v) ? v : []);
const num = (v) => Number(v) || 0;
const won = (v) => `${Math.round(num(v)).toLocaleString("ko-KR")}원`;
const n = (v) => Math.round(num(v)).toLocaleString("ko-KR");
const cnt = (v) => (num(v) >= 10 ? n(v) : (Math.round(num(v) * 10) / 10).toLocaleString("ko-KR"));      // 구글은 한 건을 나눠 세어 소수가 나온다

export async function superGadsMonth(ctx) {
  const a = await G.getAccount(ctx.db, ctx.params.id), ym = String(ctx.params.ym || "");
  if (!a) return back(HERE, "없는 계정입니다.", true);
  const m = G.validMonth(ym) ? await G.getMonth(ctx.db, a.customer_id, ym) : null;
  if (!m) return back(`${HERE}#g-${G.digits(a.customer_id)}`, "그 달 보고서가 아직 없습니다.", true);
  const acts = await G.monthActions(ctx.db, a.customer_id, ym);
  const name = clientName(a, G.dashed(a.customer_id)), title = `${Number(ym.slice(0, 4))}년 ${Number(ym.slice(5))}월 구글 광고 결산`;
  return html(layout({ title: `${name} ${title}`, body: monthBody(a, m, acts, title), user: ctx.user, csrf: ctx.csrf, product: PRODUCT, noIndex: true,
    head: REPORT_CSS(), scripts: `<script src="${assetUrl("/js/ads-print.js")}" defer></script>` }), 200, { "cache-control": "no-store" });
}

function changeText(x) {
  const u = G.UNIT[x.op], w = String(x.after_v || "").replace(/[[\]"]/g, "");      // [정확히] · "구문" 표시는 광고주에게 뜻이 없음
  if (x.op === "setup") return "새 캠페인 만듦";
  if (x.op === "negative") return `'${w}' 검색에는 안 나가게 함`;
  if (x.op === "negative_word") return `'${w}' 들어간 검색에는 안 나가게 함`;
  if (x.op === "add_keyword") return `키워드 '${w}' 등록`;
  return `${G.OPS[x.op] || x.op}: ${G.show(u, x.before_v)} → ${G.show(u, x.after_v)}`;
}

// 바꾼 것 표의 줄 (월간 결산 · 고객 화면이 같은 말로)
export const changeRows = (acts) => acts.map((x) => `<tr><td style="white-space:nowrap">${esc(kstStamp(x.done_at, { year: false }).split(" ")[0])}</td><td class="ads-name">${esc(x.name)}</td><td class="ads-l">${esc(changeText(x))}</td></tr>`).join("");
// pub: 고객이 자기 링크로 여는 화면 {back, others: [[주소, 매체]]}. 운영사 콘솔로 가는 길과 운영사용 안내를 뺀다
export function monthBody(a, m, acts, title, pub = null) {
  const t = m.totals || {}, p = m.prevMonth || null, buy = m.basis === "purchase", word = buy ? "구매" : "구매 · 문의";
  // 보고서를 만든 뒤 마진율을 지웠으면 남은 돈을 보이지 않는다
  const known = !!(m.settings && m.settings.marginConfirmed) && Number(a.margin_confirmed) === 1 && t.profit != null;
  const days = num((m.period || {}).days) || 30, pdays = num(p && p.days) || days;
  const dl = (k, neutral) => (p && p.cost && p[k] != null ? delta(num(t[k]) / days, num(p[k]) / pdays, neutral) : "");      // 두 달 일수가 달라 하루 평균으로 견줌
  const kpi = (k, v, d = "", s = "") => `<div class="ads-kpi"><span class="ads-kpi-k">${esc(k)}</span><b class="ads-kpi-v">${esc(v)}</b><span class="ads-kpi-s">${d}${s ? ` ${esc(s)}` : ""}</span></div>`;
  const kpis = [kpi(m.settings && m.settings.vat ? "광고비 (부가세 포함)" : "광고비", won(t.cost), dl("cost", true)), kpi("클릭", `${n(t.clk)}번`, dl("clk"))];
  if (num(t.conv)) {
    kpis.push(kpi(word, `${cnt(t.conv)}건`, dl("conv")));
    if (num(t.cpa)) kpis.push(kpi("1건에 든 광고비", won(t.cpa), p && p.cpa ? delta(t.cpa, p.cpa, "low") : ""));
    if (num(t.sales)) kpis.push(kpi(buy ? "광고로 생긴 매출" : "구글이 센 금액", won(t.sales), dl("sales"), t.cost ? `광고비의 ${(num(t.sales) / t.cost).toFixed(1)}배` : ""));
  }
  if (known) kpis.push(kpi("원가 · 광고비 빼고 남은 돈", won(t.profit), p && p.cost ? profitDelta(num(t.profit) / days, num(p.profit) / pdays) : ""));
  const sec = (h, b) => (b ? `<section class="ads-print-sec"><h2 class="ads-h3">${esc(h)}</h2>${b}</section>` : "");
  const kwTable = (rows) => (list(rows).length ? `<table class="ads-table"><thead><tr><th>키워드</th><th>광고비</th><th>클릭</th><th>${word}</th><th>금액</th></tr></thead><tbody>${list(rows).map((x) =>
    `<tr><td class="ads-name">${esc(x.name)}<span class="ads-sub2">${esc(x.adgroup || "")}</span></td><td>${won(x.cost)}</td><td>${n(x.clk)}</td><td>${cnt(x.conv)}건</td><td>${num(x.sales) ? won(x.sales) : "-"}</td></tr>`).join("")}</tbody></table>` : "");
  const words = list(m.words).length ? `<table class="ads-table"><thead><tr><th>검색어</th><th>클릭</th><th>${word}</th></tr></thead><tbody>${list(m.words).map((x) =>
    `<tr><td class="ads-name">${esc(x.term)}</td><td>${n(x.clk)}</td><td>${cnt(x.conv)}건</td></tr>`).join("")}</tbody></table>` : "";
  const actRows = changeRows(acts);
  const next = list(m.next), daily = list(m.daily), text = m.aiComment || list(m.summary).join("\n");
  const cause = m.aiComment && m.cause && m.cause.title ? `<p><b>${esc(m.cause.title)}</b></p><p>${esc(m.cause.why)}</p>` : "";      // 요약이 규칙 문장이면 이미 들어 있음
  return `<div class="ads ads-print"><div class="container">
    <p class="ads-noprint ads-print-bar"><a href="${pub ? esc(pub.back) : `${HERE}#g-${esc(G.digits(a.customer_id))}`}" class="btn btn-ghost btn-sm">${pub ? "← 대시보드" : "구글 광고로"}</a>
      <button type="button" class="btn btn-primary btn-sm" data-print>PDF로 저장 · 인쇄</button>
      <span class="ads-muted ads-small">인쇄 창에서 '대상'을 'PDF로 저장'으로 고르면 파일이 됩니다.${pub ? "" : " '모든 매체' 화면의 '보고서 보내기'에서 고객이 여는 주소를 만들 수 있습니다."}</span></p>
    ${pub && pub.others && pub.others.length ? `<p class="ads-noprint ads-print-bar"><span class="ads-small">같은 달 다른 광고 결산</span> ${pub.others.map(([u, l]) => `<a class="btn btn-ghost btn-sm" href="${esc(u)}">${esc(l)} 광고</a>`).join(" ")}</p>` : ""}
    <section class="ads-print-cover"><p class="ads-eyebrow">유어팀 광고 리포트</p><h1 class="ads-h1">${esc(clientName(a, G.dashed(a.customer_id)))} 님</h1>
      <p class="ads-print-title">${esc(title)}</p><p class="ads-muted">${esc(periodKo((m.period || {}).since, (m.period || {}).until))} · 구글</p></section>
    <section class="ads-print-sec"><div class="ads-kpis">${kpis.join("")}</div>${p && p.cost ? `<p class="ads-muted ads-small">▲▼ 는 지난달(${Number(String(p.month).slice(5))}월)과 견준 변화입니다${pdays !== days ? " (두 달 일수가 달라 하루 평균으로 견줌)" : ""}.</p>` : ""}${
      num(t.other) >= 1 ? `<p class="ads-muted ads-small">이 밖에 문의 · 가입 같은 다른 전환이 ${cnt(t.other)}건 있었습니다. 구매에는 넣지 않았습니다.</p>` : ""}${p && p.cost ? ranLine(m) : ""}${settleLine(m)}</section>
    ${sec("한 달 요약", text ? `<div class="ads-summary">${esc(text)}</div>` : "")}
    ${sec("지난달과 달라진 이유", cause)}
    ${sec("다음 달에 먼저 할 일", next.length ? `<ol class="ads-print-next">${next.map((x) => `<li><b>${esc(x.title)}</b>${x.why ? `<span class="ads-sub2">${esc(x.why)}</span>` : ""}${x.how ? `<span class="ads-sub2">할 일: ${esc(x.how)}</span>` : ""}</li>`).join("")}</ol>`
      : `<p>급하게 고칠 것은 보이지 않습니다. 지금 설정을 유지하며 매일 지켜봅니다.</p>`)}
    ${sec("일별 광고비", daily.some((d) => num(d.cost) > 0) ? svgDaily(daily.map((d) => ({ date: d.date, cost: num(d.cost), profit: 0 })), true) : "")}
    ${sec("잘된 키워드", kwTable(m.good))}
    ${sec("아쉬웠던 키워드", known ? kwTable(m.weak) : "")}
    ${sec(`손님이 실제로 검색한 말 (${word}까지 이어진 것)`, words)}
    ${sec("이번 달에 바꾼 것", actRows ? `<table class="ads-table ads-left"><thead><tr><th>날짜</th><th>대상</th><th class="ads-l">바꾼 내용</th></tr></thead><tbody>${actRows}</tbody></table>` : "")}
    <p class="ads-print-foot">유어팀</p>
  </div></div>`;
}

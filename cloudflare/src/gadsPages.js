// 운영사 콘솔 → 구글 광고 (/super/gads)
//
// 매일 아침 자동 실행(revate googleads/run.py sync)이 계정마다 분석한 리포트를 올리면, 여기서 '승인 대기' 제안을 본다.
// 제안 한 줄마다 [미리보기] → 구글의 지금 값과 바뀔 값(전 → 후)을 확인 → [적용] 을 눌러야 구글 광고가 바뀐다.
// 반영한 것은 '바꾼 기록'에 남고, 구글 값이 그 사이 다른 손에 바뀌지 않았으면 [되돌리기] 한 번으로 원래대로.
import { restMap, quietReport } from "./adsRest.js";
import { shareState, shareLine } from "./mediaShare.js";
import { sentMap, sentAttrs, sentLine } from "./contactSent.js";
import { splitFound, skipFromForm, skipButton, skippedList, googleFound } from "./adsFound.js";
import { adsSide, prepList, prepBadge } from "./adsNav.js";
import { esc, KAKAO_CHAT, kstStamp, callName, periodKo, clientName } from "./util.js";
import { layout, assetUrl, flash } from "./render.js";
import { html, json, back } from "./http.js";
import * as D from "./db.js";
import * as F from "./mediaFail.js";
import * as G from "./googleAds.js";
import * as T from "./trackCheck.js";

const HERE = "/super/gads";
const NOSTORE = { "cache-control": "no-store" };
const CSS = () => `<link rel="stylesheet" href="${assetUrl("/css/ads.css")}" />`;
export const side = (on) => adsSide(on);
const VCLASS = { "증액": "v-up", "유지": "v-keep", "감액": "v-down", "중단 검토": "v-stop", "판단 보류": "v-wait" };
const won = (n) => `${Math.round(Number(n) || 0).toLocaleString("ko-KR")}원`;
const pct = (n) => `${Math.round((Number(n) || 0) * 100).toLocaleString("ko-KR")}%`;
const stamp = (iso) => (iso ? kstStamp(iso, { year: false }) : "");
const audit = (ctx, action, detail) =>
  D.logAudit(ctx.db, { associationId: null, userId: ctx.user.id, actorName: ctx.user.name, action, detail }).catch(() => {});

export function sameOrigin(ctx) {
  const o = ctx.request && ctx.request.headers.get("origin");
  const site = ctx.request && ctx.request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return false;
  if (site === "same-origin") return true;
  return !o || o === ctx.url.origin || /^https:\/\/ads\.ur-team\.com$/i.test(o);
}

// [지금 분석] 줄: 구글 · 메타 화면이 함께 씀
export async function runNowRow(db, key, action, csrf) {
  const { mediaRunState } = await import("./adsKick.js");
  const s = await mediaRunState(db, key);
  const note = s.state === "running" ? `분석하는 중입니다 (${esc(stamp(s.at))} 시작). 보통 2~3분 걸립니다. <a href="${action.replace(/\/run$/, "")}" style="text-decoration:underline">새로고침</a>`
    : s.state === "done" ? `${esc(stamp(s.at))}에 시작한 분석이 끝나 새 리포트가 올라왔습니다.`
    : s.state === "idle" ? `${esc(stamp(s.at))}에 시작한 분석이 끝났습니다. 최근 28일 광고가 없어 새 리포트는 없습니다.`
    : s.state === "late" ? `${esc(stamp(s.at))}에 시작한 분석의 결과가 오지 않았습니다. 최근 28일 광고비가 없는 계정이면 정상이고, 아니면 연결 확인을 눌러 주세요.`
    : "매일 아침 자동으로 돌지만, 설정을 바꿨거나 바로 보고 싶을 때 누르세요.";
  return `<form method="post" action="${action}" class="ads-row"><input type="hidden" name="_csrf" value="${esc(csrf)}" />
    <button class="btn btn-ghost btn-sm"${s.wait ? " disabled" : ""}>지금 분석</button><span class="ads-small ads-muted" role="status">${note}</span></form>`;
}

// 처음 세팅안 요청 칸: 업종을 적으면 다음 자동 실행부터 사흘 동안(캠페인이 없는 계정은 계속) 세팅안을 만든다
function setupFields(a) {
  const b = (a && G.parseSetupBrief(a.setup_brief)) || {};
  return `<details class="ads-brief"${b.business ? " open" : ""}><summary>처음 세팅안 (새 업체 · 다시 짜기) ${b.business ? '<span class="badge badge-ok">요청됨</span>' : ""}</summary>
    <p class="panel-hint">업종 · 지역을 적으면 다음 자동 실행이 구글 키워드 도구로 키워드 · 광고그룹 · 문구 · 시작 입찰가를 짭니다. 구글에는 아직 아무것도 만들지 않습니다. 업종을 비우면 요청을 지웁니다.</p>
    <div class="form-two">
      <label>업종 <small>예: 치과, 필라테스, 텀블러 쇼핑몰</small><input type="text" name="setup_business" value="${esc(b.business || "")}" maxlength="40" /></label>
      <label>지역 <small>매장형이면. 쉼표로 여러 곳</small><input type="text" name="setup_region" value="${esc(b.region || "")}" maxlength="40" placeholder="강남, 역삼" /></label>
      <label>홈페이지 <small>광고를 누르면 열릴 주소. 없으면 문구를 만들 수 없음</small><input type="url" name="setup_url" value="${esc(b.url || "")}" maxlength="300" placeholder="https://" /></label>
      <label>하루 예산(원) <small>비우면 예상 광고비로</small><input type="number" name="setup_budget" value="${esc(b.budget || "")}" min="0" step="1000" /></label>
    </div></details>`;
}

function settingsForm(a, csrf) {
  const id = a ? G.dashed(a.customer_id) : "";
  const v = (k, d) => esc(a ? a[k] : d);
  return `<form method="post" action="${a ? `${HERE}/account/${esc(G.digits(a.customer_id))}` : `${HERE}/account`}" class="stack-form compact">
    <input type="hidden" name="_csrf" value="${esc(csrf)}" />
    <div class="form-two">
      ${a ? "" : `<label>구글 고객 ID <small>광고 계정 오른쪽 위 10자리</small><input type="text" name="customer_id" required inputmode="numeric" placeholder="123-456-7890" pattern="\\d{3}-?\\d{3}-?\\d{4}" /></label>`}
      <label>이름<input type="text" name="name" value="${v("name", "")}" maxlength="100" placeholder="고객사 이름" /></label>
      <label>마진율 % <small>판매가에서 원가·배송·수수료 뺀 비율</small><input type="number" name="margin" value="${a && Number(a.margin_confirmed) === 1 ? esc(a.margin) : ""}" min="1" max="100" step="0.1" placeholder="모르면 비워 두기" /></label>
      <label>자연구매 % <small>광고 없어도 샀을 구매</small><input type="number" name="organic" value="${v("organic", 0)}" min="0" max="90" step="0.1" /></label>
      <label>최소 클릭 <small>이보다 적으면 판단 보류</small><input type="number" name="min_clicks" value="${v("min_clicks", 30)}" min="1" max="100000" /></label>
      <label>반품·취소 %<input type="number" name="refund_rate" value="${v("refund_rate", 0)}" min="0" max="80" step="0.1" /></label>
      <label>하루 광고비 상한(원) <small>0 = 없음. 예산 올림 제안이 이 위로 가지 않음</small><input type="number" name="max_daily_cost" value="${v("max_daily_cost", 0)}" min="0" step="1000" /></label>
      <label>업체명 검색어 <small>쉼표로. 제외 키워드로 막지 않음</small><input type="text" name="brand_terms" value="${v("brand_terms", "")}" maxlength="300" placeholder="유어몰, yourmall" /></label>
      <label>상품별 마진 % <small>'말=마진' 쉼표로. 그 말이 든 캠페인 · 키워드 · 검색어 · 상품은 그 마진으로 계산, 나머지는 위 마진율</small><input type="text" name="margin_rules" value="${v("margin_rules", "")}" maxlength="600" placeholder="텀블러=40, 머그컵=20" autocomplete="off" /></label>
      <label>인정할 전환<select name="conv_basis"><option value="purchase"${!a || a.conv_basis !== "all" ? " selected" : ""}>구매만 (추천)</option><option value="all"${a && a.conv_basis === "all" ? " selected" : ""}>구글 전환 전체</option></select></label>
    </div>
    <label class="check"><input type="checkbox" name="vat" value="1"${a && a.vat ? " checked" : ""} /> 광고비에 부가세 10% 더해 계산</label>
    <input type="hidden" name="_auto_form" value="1" />
    <label class="check"><input type="checkbox" name="auto_apply" value="1"${a && Number(a.auto_apply) === 1 ? " checked" : ""} /> 위험 낮은 제안은 자동 적용 <small>돈만 쓰고 구매 0건인 검색어 제외만, 하루 ${G.AUTO_MAX_PER_DAY}건까지. 기록에 '${G.AUTO_BY}'으로 남고 ${G.UNDO_DAYS}일 안에 되돌릴 수 있음. 설 · 추석 앞뒤에는 쉼</small></label>
    <label class="check"><input type="checkbox" name="managed" value="1"${!a || a.managed ? " checked" : ""} /> 매일 아침 분석 (끄면 자동 실행에서 빠짐)</label>
    ${setupFields(a)}
    <label>메모<input type="text" name="memo" value="${v("memo", "")}" maxlength="500" /></label>
    <label>주간 요약 받을 이메일 (고객사) <small>매주 월요일 오전, 지난주 바꾼 것 · 효과 · 성과를 쉬운 말로. 비우면 보내지 않음</small>
      <input type="email" name="report_email" value="${v("report_email", "")}" maxlength="200" placeholder="owner@example.com" autocomplete="off" /></label>
    ${a ? `<p class="ads-small"><a href="${HERE}/${esc(G.digits(a.customer_id))}/weekly" target="_blank" rel="noopener">이번 주 요약 메일 미리보기 ↗</a></p>` : ""}
    <div class="ads-row"><button class="btn btn-primary btn-sm">${a ? "저장" : "계정 추가 · 연결 초대"}</button>
      ${a ? `<span class="ads-small ads-muted">${esc(id)}</span>` : ""}</div>
  </form>`;
}

// 관리자 계정과의 연결 상태: 연결됐으면 배지만, 아니면 왜 분석이 안 되는지와 [연결 초대 보내기]
function linkBadge(links, a) {
  if (!links) return "";
  const st = links.get(G.digits(a.customer_id)) || "NONE";
  return ` <span class="badge ${st === "ACTIVE" ? "badge-ok" : "badge-muted"}">${esc(G.LINK_KO[st] || st)}</span>`;
}
// 연결 초대를 받은 고객에게: 무엇을 왜 누르는지 모르면 수락하지 않는다
const ACCEPT_K = "구글 연결 수락";
export function acceptAsk(name, cid) {
  return `[유어팀 광고 리포트] ${callName(name, "담당자님")}, 구글 광고를 저희가 매일 살펴볼 수 있도록 연결 요청을 보내 드렸습니다. 수락하셔야 시작됩니다. 1분이면 됩니다.\n\n1) PC에서 ads.google.com 에 로그인합니다 (광고 계정 ${cid}).\n2) 왼쪽 메뉴의 '관리자' → '액세스 및 보안'을 누릅니다.\n3) 위쪽 '관리자' 탭에서 유어팀의 요청을 찾아 '수락'을 누릅니다.\n\n계정 주인은 그대로 사장님이고, 언제든 같은 화면에서 연결을 끊으실 수 있습니다. 어려우시면 답장 주세요, 화면을 보며 도와드리겠습니다.\n\n카카오톡 채팅: ${KAKAO_CHAT}`;
}
function linkHelp(links, a, csrf, sent = null) {
  if (!links) return "";
  const st = links.get(G.digits(a.customer_id)) || "NONE";
  if (st === "ACTIVE") return "";
  const cid = esc(G.digits(a.customer_id)), key = `g${G.digits(a.customer_id)}`;
  const ask = () => `${sentLine(sent, key, ACCEPT_K, false)}<button type="button" class="btn btn-ghost btn-xs" ${sentAttrs(key, ACCEPT_K, csrf)} data-copy="${esc(acceptAsk(clientName(a), G.dashed(a.customer_id)))}">수락 방법 카톡 문구 복사</button>`;
  if (st === "PENDING") return `<div class="ads-row"><span class="panel-hint">광고주가 연결 초대를 아직 수락하지 않았습니다. 수락하면 다음 아침부터 분석합니다.</span> ${ask()}</div>`;
  return `<div class="ads-row"><span class="panel-hint">${st === "NONE" ? "관리자 계정에 아직 연결되지 않은 계정입니다." : `${esc(G.LINK_KO[st] || st)} 상태라 분석하지 못합니다.`}</span>
    <form method="post" action="${HERE}/account/${cid}/invite" class="inline-form"><input type="hidden" name="_csrf" value="${esc(csrf)}" />
    <button class="btn btn-ghost btn-xs">연결 초대 보내기</button></form></div>`;
}

// 진단 목록: 길면 화면이 끝없이 길어져 정작 '승인 대기 제안'까지 못 내려간다. 앞의 3개만 펴 두고 나머지는 접는다.
export function insightsBlock(list, open = 3) {
  const items = (Array.isArray(list) ? list : []).filter((i) => i && i.title);
  if (!items.length) return "";
  const li = (i) => `<li><b>${esc(i.title)}</b> ${esc(i.detail || "")}</li>`;
  const rest = items.slice(open);
  return `<ul class="ads-small ads-insights">${items.slice(0, open).map(li).join("")}</ul>${rest.length
    ? `<details class="ads-diag"><summary>진단 ${rest.length}건 더 보기</summary><ul class="ads-small ads-insights">${rest.map(li).join("")}</ul></details>` : ""}`;
}

function proposalRows(a, report, applied) {
  const ps = Array.isArray(report && report.proposals) ? report.proposals : [];
  if (!ps.length) return `<p class="empty">이번 리포트에는 바꿀 것을 제안하지 않았습니다.</p>`;
  const cid = esc(G.digits(a.customer_id));
  const rows = ps.map((p) => {
    const done = applied.get(p.id);
    const state = done ? (done.status === "undone" ? `<span class="badge badge-muted">되돌림</span>` : `<span class="badge badge-ok">반영됨</span>`)
      : `<button type="button" class="btn btn-ghost btn-xs" data-gads-preview data-pid="${esc(p.id)}">미리보기</button>`;
    const pick = done ? "" : `<input type="checkbox" data-gads-pick data-pid="${esc(p.id)}" data-op="${esc(p.op)}" aria-label="${esc(`${p.label || p.op} ${p.name || ""} 고르기`)}" />`;
    return `<tr data-gads-row="${esc(p.id)}"><td class="gads-pickcell">${pick}</td>
      <td><b>${esc(p.label || G.OPS[p.op] || p.op)}</b><span class="ads-sub2">${esc(p.campaign || "")}${p.adgroup ? ` · ${esc(p.adgroup)}` : ""}</span></td>
      <td class="ads-l ads-name" data-l="대상">${esc(p.name)}</td>
      <td data-l="바뀔 값">${esc(G.show(p.unit || G.UNIT[p.op], p.before))} → <b>${esc(G.show(p.unit || G.UNIT[p.op], p.after))}</b></td>
      <td class="ads-l ads-why">${esc(p.reason || "")}${p.op === "add_ad" && p.target ? `<details class="ads-small"><summary>새 문구 전부 보기</summary>
        제목: ${(p.target.headlines || []).map(esc).join(" / ")}<br>설명: ${(p.target.descriptions || []).map(esc).join(" / ")}</details>` : ""}</td>
      <td class="ads-l" data-gads-state>${state}</td></tr>`;
  }).join("");
  // 한꺼번에: 종류로 고르기 → 고른 것 미리보기(구글에서 지금 값을 줄마다 다시 읽음) → 미리본 것만 한 번에 적용.
  // 서버는 한 줄씩 받는 그대로(gads.js 가 차례로 부름)라 안전장치(값 확인 · ±30% · 7일 · 잠금)가 줄마다 그대로 걸린다.
  const kinds = new Map();
  for (const p of ps) if (!applied.get(p.id)) kinds.set(p.op, [p.label || G.OPS[p.op] || p.op, (kinds.get(p.op) || [0, 0])[1] + 1]);
  const bulk = kinds.size ? `<div class="ads-row gads-bulk" data-gads-bulk data-cid="${cid}"${report && report.account && report.account.demo ? ' data-demo="1"' : ""}>
      <label class="ads-small">종류로 고르기 <select data-gads-kind><option value="">고르기</option><option value="*">승인 대기 전부 (${[...kinds.values()].reduce((n, k) => n + k[1], 0)}건)</option>
        ${[...kinds].map(([op, [label, n]]) => `<option value="${esc(op)}">${esc(label)} (${n}건)</option>`).join("")}<option value="-">고른 것 모두 풀기</option></select></label>
      <button type="button" class="btn btn-ghost btn-sm" data-gads-bulk-preview disabled>고른 것 미리보기</button>
      <button type="button" class="btn btn-primary btn-sm" data-gads-bulk-apply hidden>미리본 것 모두 적용</button>
      <span class="ads-small ads-muted" data-gads-bulk-out aria-live="polite"></span></div>` : "";
  return `${bulk}<div class="table-scroll"><table class="ads-table ads-stack has-pick" data-gads-table data-cid="${cid}">
    <thead><tr><th class="gads-pickcell"><span class="sr-only">고르기</span></th><th>할 일</th><th class="ads-l">대상</th><th>제안 (리포트 기준)</th><th class="ads-l">이유</th><th class="ads-l">승인</th></tr></thead>
    <tbody>${rows}</tbody></table></div>
    <p class="ads-small ads-muted">미리보기를 누르면 구글에서 <b>지금 값</b>을 다시 읽어 바뀔 값을 보여 줍니다. 확인을 눌러야 반영됩니다.
      입찰가 · 예산은 한 번에 30%, 목표 광고 수익률은 15% 까지만 바꾸고, 같은 대상은 7일(목표 광고 수익률은 14일)에 한 번만 바꿉니다.</p>`;
}

const moveTo = (x) => { let t = {}; try { t = JSON.parse(x.target || "{}"); } catch {} return `${G.show("won", t.toBefore)} → ${G.show("won", t.toAfter)}`; };
// 처음 세팅으로 만든 캠페인: 꺼진 채 만들어져 [켜기] · 되돌리기는 캠페인째 지움
function setupHistoryRow(a, x, csrf, canUndo) {
  const cid = esc(G.digits(a.customer_id));
  let t = {};
  try { t = JSON.parse(x.target || "{}"); } catch { t = {}; }
  const off = x.after_v === "PAUSED";
  const form = (path, label, confirm, cls = "btn-ghost") => `<form method="post" action="${HERE}/${cid}/${path}" class="inline-form" data-confirm="${esc(confirm)}"><input type="hidden" name="_csrf" value="${esc(csrf)}" /><button class="btn ${cls} btn-xs">${label}</button></form>`;
  return `<tr><td>${esc(stamp(x.done_at))}</td><td class="ads-l"><b>${esc(G.SETUP_OP_LABEL)}</b> ${esc(x.name)}</td>
    <td>광고그룹 ${Number(t.groups) || 0}개 · 키워드 ${Number(t.keywords) || 0}개 · ${off ? "꺼짐" : "켜짐"}</td>
    <td class="ads-l">${esc(x.by_name || "")}</td>
    <td class="ads-l">${x.status === "undone" ? `지움 ${esc(stamp(x.undone_at))}` : `${off ? form(`setup/${Number(x.id)}/enable`, "켜기", "구글 광고 화면에서 키워드 · 문구를 확인했나요? 켜면 바로 광고비가 나가기 시작합니다.", "btn-primary") : ""}${canUndo ? form(`undo/${Number(x.id)}`, "지우기", "만든 캠페인을 광고그룹 · 키워드 · 광고째 지울까요?") : ""}`}</td></tr>`;
}

function historyRows(a, actions, csrf) {
  if (!actions.length) return "";
  const cid = esc(G.digits(a.customer_id));
  const rows = actions.slice(0, 30).map((x) => {
    const unit = G.UNIT[x.op];
    const canUndo = x.status === "applied" && Date.now() - Date.parse(x.done_at) < G.UNDO_DAYS * 86400000;
    if (x.op === "setup") return setupHistoryRow(a, x, csrf, canUndo);
    return `<tr><td>${esc(stamp(x.done_at))}</td><td class="ads-l"><b>${esc(G.OPS[x.op] || x.op)}</b> ${esc(x.name)}</td>
      <td>${x.op === "negative" ? `${esc(x.after_v)} 제외` : x.op === "negative_word" ? `${esc(x.after_v)} 들어간 검색어 제외` : x.op === "add_keyword" ? `${esc(x.after_v)} 등록`
        : `${esc(G.show(unit, x.before_v))} → ${esc(G.show(unit, x.after_v))}${x.op === "budget_move" ? `<span class="ads-sub2">받는 쪽 ${esc(moveTo(x))}</span>` : ""}`}</td>
      <td class="ads-l">${esc(x.by_name || "")}</td>
      <td class="ads-l">${x.status === "undone" ? `되돌림 ${esc(stamp(x.undone_at))}` : canUndo
        ? `<form method="post" action="${HERE}/${cid}/undo/${Number(x.id)}" class="inline-form" data-confirm="이 변경을 원래대로 되돌릴까요?"><input type="hidden" name="_csrf" value="${esc(csrf)}" /><button class="btn btn-ghost btn-xs">되돌리기</button></form>` : "반영됨"}</td></tr>`;
  }).join("");
  return `<details class="ads-diag"><summary>바꾼 기록 <span class="badge badge-muted">${actions.length}건</span></summary>
    <div class="table-scroll"><table class="ads-table"><thead><tr><th>언제</th><th class="ads-l">무엇을</th><th>전 → 후</th><th class="ads-l">누가</th><th class="ads-l"></th></tr></thead><tbody>${rows}</tbody></table></div></details>`;
}

// 적용 효과: 승인해 반영한 변경의 '바꾸기 전 N일' 대 '바꾼 뒤 N일' (자동 실행 effects.py 가 구글에서 잼)
const EFF_CLASS = { "좋아짐": "v-up", "나빠짐": "v-stop", "비슷": "v-keep" };
const signed = (n) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${won(Math.abs(Number(n) || 0))}`;
// undo: {cid, csrf, actions}, 나빠진 변경 옆에 바로 [되돌리기] (아직 반영된 상태 · 되돌릴 수 있는 기간일 때만)
export function effectsBlock(report, undo = null) {
  const eff = Array.isArray(report && report.effects) ? report.effects : [];
  if (!eff.length) return "";
  const sm = report.effectsSummary || {};
  const unit = (e) => G.UNIT[e.op] || "won";
  const undoBtn = (e) => {
    if (!undo || e.verdict !== "나빠짐") return "";
    const x = (undo.actions || []).find((a) => Number(a.id) === Number(e.actionId));
    if (!x || x.status !== "applied" || Date.now() - Date.parse(x.done_at) >= G.UNDO_DAYS * 86400000) return "";
    return `<form method="post" action="${HERE}/${esc(undo.cid)}/undo/${Number(x.id)}" class="inline-form" data-confirm="나빠진 변경을 원래대로 되돌릴까요?"><input type="hidden" name="_csrf" value="${esc(undo.csrf)}" /><button class="btn btn-ghost btn-xs">되돌리기</button></form>`;
  };
  // 시장 보정: 나머지 계정이 같이 오르내린 만큼은 뺀 이익 차이
  const marketNote = (e) => {
    const m = e.market || {};
    if (!m.used || Math.abs(Number(m.sales) - 1) < 0.05) return "";
    const pct = Math.round((Number(m.sales) - 1) * 100);
    return `<span class="ads-sub2">계정 전체 매출 ${pct > 0 ? "+" : ""}${pct}% 만큼 빼고 봄</span>`;
  };
  const rows = eff.slice(0, 30).map((e) => {
    const b = e.before || {}, x = e.after || {};
    const neg = e.op === "negative" || e.op === "negative_word";
    return `<tr><td><b>${esc(e.label || G.OPS[e.op] || e.op)}</b><span class="ads-sub2">${esc(stamp(e.doneAt))} · ${esc(G.show(unit(e), e.from))} → ${esc(G.show(unit(e), e.to))}</span></td>
      <td class="ads-l ads-name">${esc(e.name)}</td>
      <td data-l="광고비">${won(b.cost)} → ${won(x.cost)}</td>
      <td data-l="매출">${neg ? "-" : `${won(b.sales)} → ${won(x.sales)}`}</td>
      <td data-l="실제 이익 변화">${neg ? `아낀 광고비 ${won(Math.max(0, (b.cost || 0) - (x.cost || 0)))}` : signed(e.gain != null ? e.gain : (x.profit || 0) - (b.profit || 0))}${marketNote(e)}</td>
      <td class="ads-l"><span class="ads-v ${EFF_CLASS[e.verdict] || "v-wait"}">${esc(e.verdict || "")}</span><span class="ads-sub2">앞뒤 ${Number(e.days) || 0}일씩${Number(e.halted) > 0 ? ` · 쉰 ${Number(e.halted)}일 빼고` : ""}</span>${undoBtn(e)}</td></tr>`;
  }).join("");
  const head = `변경 ${Number(sm.measured) || eff.length}건 중 좋아짐 ${Number(sm.better) || 0}건${Number(sm.worse) ? ` · 나빠짐 ${Number(sm.worse)}건` : ""}`
    + (sm.profitGain != null ? ` · 실제 이익 ${signed(sm.profitGain)}` : "") + (Number(sm.negSaved) ? ` · 제외 키워드로 아낀 광고비 ${won(sm.negSaved)}` : "");
  return `<h3 class="ads-h3">적용 효과 <span class="badge badge-muted">${esc(head)}</span></h3>
    <div class="table-scroll"><table class="ads-table ads-stack"><thead><tr><th>바꾼 것</th><th class="ads-l">대상</th><th>광고비 전 → 후</th><th>매출 전 → 후</th><th>실제 이익 변화</th><th class="ads-l">판정</th></tr></thead>
    <tbody>${rows}</tbody></table></div>
    <p class="ads-small ads-muted">바꾼 날을 빼고 그 앞뒤를 같은 날수(최대 14일)로 견줍니다. 7일이 안 된 변경은 아직 재지 않습니다. 광고가 3일 넘게 통째로 멈춘 날은 뺍니다.
      같은 기간 손대지 않은 나머지 계정이 오르내린 만큼은 빼고 '실제 이익 변화'를 봅니다. 경쟁 · 다른 변경은 섞일 수 있어 참고용입니다. 나빠진 변경은 옆의 되돌리기로 원래대로 돌릴 수 있습니다.</p>`;
}

// 이상 신호: 그날 바로 알아야 하는 일 (어제 광고비 급증 · 광고 멈춤). 분석이 report.alerts 로 보냄
// 며칠째 멈춘 구글 · 메타 광고를 고객에게 물어볼 때 붙여 넣을 문구. 일부러 끈 것일 수 있어 묻는 말로, 까닭은 매체가 알려 준 것만
export { KAKAO_CHAT };
export function stopAsk(kind, name, al) {
  const m = kind === "meta" ? "메타(인스타그램 · 페이스북)" : "구글", n = Number(al.days) || 1;
  const how = al.why ? `${m}에서 확인되는 까닭은 '${String(al.why)}'입니다.` : `결제 수단에 문제가 있거나, 광고가 검토에서 거절됐거나, ${kind === "meta" ? "광고세트가 꺼진" : "캠페인이 꺼졌거나 끝난"} 것일 수 있습니다.`;
  return `[유어팀 광고 리포트] ${callName(name, "담당자님")}, ${m} 광고가 ${n > 1 ? `${n}일째` : "어제"} 나가지 않${n > 1 ? "고 있습니다" : "았습니다"}.\n\n${how}\n\n일부러 멈추신 거라면 그대로 두셔도 됩니다. 아니라면 답장 주세요, 함께 확인해 드리겠습니다.\n\n카카오톡 채팅: ${KAKAO_CHAT}`;
}

// log: {key, csrf, rec} 문구를 복사하면 보낸 때를 적고, 이미 보냈으면 알려 준다
export function alertsBlock(report, kind = "", name = "", log = null) {
  const stopK = kind === "meta" ? "메타 광고 멈춤" : "구글 광고 멈춤";
  const fresh = Date.now() - Date.parse((report && report.generatedAt) || "") < 2 * 86400000 && !(report.account && report.account.demo);   // 오래된 리포트로 '지금 멈췄다'고 묻지 않게
  const al = Array.isArray(report && report.alerts) ? report.alerts : [];
  const rest = report && report.resting ? `<p class="honest-line"><b>쉬는 중</b>으로 표시해 둔 계정이라 멈춤 알림을 띄우지 않습니다. 광고가 다시 나가면 저절로 풀립니다. <a href="/super/channels#rest">표시 풀기</a></p>` : "";
  if (!al.length) return rest;
  const held = Number(report.heldGrow) || 0;
  return `${rest}<div class="ads-alerts" role="alert">${al.map((x) => `<div class="ads-alert${x.level === "주의" ? " is-warn" : ""}"><b>${esc(x.title)}</b><p>${esc(x.detail)}</p>${kind && fresh && x.type === "stopped" ? `${log ? sentLine(log.rec, log.key, stopK) : ""}<button type="button" class="btn btn-ghost btn-xs" ${log ? sentAttrs(log.key, stopK, log.csrf) : ""} data-copy="${esc(stopAsk(kind, name, x))}">고객에게 물어볼 문구 복사</button> <a class="ads-small" href="/super/channels#contact">일부러 쉬는 곳이면 여기서 표시</a>` : ""}</div>`).join("")}
    ${held ? `<p class="ads-small ads-muted">그래서 늘리는 제안 ${held}건은 이번에 내지 않았습니다. 원인을 확인하면 다음 리포트에서 다시 판단합니다.</p>` : ""}</div>`;
}

// 처음 세팅안: 자동 실행이 구글 키워드 도구로 짠 광고그룹 · 키워드 · 시작 입찰가 · 문구. [구글에 만들기]는 꺼진 상태로 만든다
export function setupBlock(a, report, csrf, made = false) {
  const p = report && report.setupPlan;
  if (!p) return "";
  const groups = Array.isArray(p.groups) ? p.groups : [];
  if (!groups.length) return `<h3 class="ads-h3">처음 세팅안</h3><p class="ads-small ads-muted">${esc(p.note || "")}</p>`;
  const rows = groups.map((g) => `<tr><td class="ads-l"><b>${esc(g.name)}</b><span class="ads-sub2">키워드 ${(g.keywords || []).length}개</span></td>
    <td class="ads-l">${(g.keywords || []).slice(0, 20).map((k) => `${esc(k.keyword)} <span class="ads-muted">${won(k.bid)}</span>`).join(", ")}${(g.keywords || []).length > 20 ? " …" : ""}</td>
    <td class="ads-l"><span class="ads-sub2">${(g.headlines || []).map(esc).join(" / ")}</span><span class="ads-sub2">${(g.descriptions || []).map(esc).join(" / ")}</span></td>
    <td>${won(g.estDaily)}</td></tr>`).join("");
  const check = G.checkSetupPlan(p);
  const demo = report.account && report.account.demo;
  const btn = made ? `<p class="ads-small">이 세팅안은 구글에 만들었습니다. 아래 '바꾼 기록'에서 켜거나 지울 수 있습니다.</p>`
    : check.error || demo ? `<p class="ads-small ads-muted">${esc(demo ? "연습용 가상 데이터라 구글에 만들 수 없습니다." : check.error)}</p>`
    : `<form method="post" action="${HERE}/${esc(G.digits(a.customer_id))}/setup" class="inline-form" data-confirm="구글에 캠페인을 '꺼진 상태'로 만듭니다. 광고비는 켜기 전까지 나가지 않습니다. 만들까요?">
        <input type="hidden" name="_csrf" value="${esc(csrf)}" /><button class="btn btn-primary btn-sm">구글에 만들기 (꺼진 상태)</button></form>`;
  return `<h3 class="ads-h3">처음 세팅안 <span class="badge badge-muted">키워드 ${Number(p.keywordCount) || 0}개</span></h3>
    <p class="ads-small">예상 하루 광고비 <b>${won(p.estDaily)}</b> · 하루 예산 ${won(p.budget)} · 연결 페이지 ${esc(p.url || "없음")}</p>
    <div class="table-scroll"><table class="ads-table"><thead><tr><th class="ads-l">광고그룹</th><th class="ads-l">키워드 · 시작 입찰가</th><th class="ads-l">광고 제목 · 설명</th><th>예상 하루</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="ads-small ads-muted">${esc(p.note || "")} 지역은 한국 전체로 잡고, 지역 낱말이 든 키워드로 동네 손님을 찾습니다. 키워드는 '구문 일치'(그 말이 들어간 검색)로 만듭니다.</p>
    ${btn}`;
}

// 지금 할 일: 구글 · 홈페이지 화면에서 사람이 직접 하는 것 (분석의 report.plan, revate googleads/plan_google.py). 할 순서대로 온다
const planOf = (report) => (Array.isArray(report && report.plan) ? report.plan : []).filter((x) => x && x.title);
export function todoAsk(name, plan) {
  return `[유어팀 광고 리포트] ${callName(name, "담당자님")}, 구글 광고에서 먼저 하시면 좋은 일을 순서대로 정리했습니다.\n\n${plan.slice(0, 4).map((x, i) => `${i + 1}. ${x.title}\n${x.why || ""}`).join("\n\n")}\n\n직접 하시기 어려우면 답장 주세요, 함께 도와드리겠습니다.\n\n카카오톡 채팅: ${KAKAO_CHAT}`;
}
export function todoBlock(report, name = "") {
  const plan = planOf(report);
  if (!plan.length) return "";
  const demo = report.account && report.account.demo;
  return `<div class="ads-plan-top"><h3 class="ads-h3">지금 할 일 <span class="badge badge-muted">${plan.length}가지</span></h3>${demo ? "" : `<button type="button" class="btn btn-ghost btn-xs" data-copy="${esc(todoAsk(name, plan))}">고객에게 보낼 문구 복사</button>`}</div>
    <ol class="ads-plans">${plan.map((x, i) => `<li class="ads-plan"><span class="ads-plan-no">${i + 1}</span><div><b class="ads-plan-title">${esc(x.title)}</b>
      <dl class="ads-plan-dl">${x.why ? `<div><dt>왜</dt><dd>${esc(x.why)}</dd></div>` : ""}${x.how ? `<div><dt>방법</dt><dd>${esc(x.how)}</dd></div>` : ""}</dl></div></li>`).join("")}</ol>`;
}

function reportBlock(a, report, applied, undo = null) {
  if (!report) return `<p class="empty">아직 리포트가 없습니다. 다음 아침 자동 실행 뒤에 나타납니다.</p>`;
  const t = report.totals || {}, prof = report.mode === "profit", known = Number(a.margin_confirmed) === 1, held = Number(report.marginHeld) || 0;
  const camps = (report.campaigns || []).slice(0, 12).map((c) => `<tr><td>${esc(c.name)}<span class="ads-sub2">${esc(c.channelKo || "")} · ${esc(c.biddingKo || "")}</span></td>
    <td>${won(c.cost)}</td><td>${prof ? pct(c.realRoas) : "-"}</td><td>${prof && known ? won(c.profit) : "-"}</td>
    <td class="ads-l"><span class="ads-v ${VCLASS[c.verdict] || "v-wait"}">${esc(c.verdict)}</span>${c.note ? `<span class="ads-sub2">${esc(c.note)}</span>` : ""}</td></tr>`).join("");
  // 리포트 요약 줄: 앞의 '- ' 를 떼고 목록으로. 위 숫자 칸과 같은 말(광고비 · 남은 돈)은 두 번 쓰지 않는다
  const comment = (report.comment || []).map((l) => String(l || "").replace(/^\s*[-·•]\s*/, "").trim())
    .filter((l) => l && !/^최근 \d+일 .*광고비.*인정 매출|^실제로 남은 돈/.test(l)).map((l) => `<li>${esc(l)}</li>`).join("");
  const alerts = alertsBlock(report, "google", clientName(a), undo && { key: `g${undo.cid}`, csrf: undo.csrf, rec: undo.sent });
  const covered = new Set(planOf(report).flatMap((x) => x.covers || []));      // 할 일에 이미 나온 진단은 아래에서 한 번 더 말하지 않는다
  return `${alerts}${report.account && report.account.demo ? `<p class="honest-line">연습용 <b>가상 데이터</b> 리포트입니다. 미리보기만 되고 실제 광고에는 반영하지 않습니다.</p>` : ""}
    <div class="kpi-grid">
      <div class="kpi"><span class="kpi-k">광고비 (${esc((report.period || {}).days || 28)}일)</span><b class="kpi-v">${won(t.cost)}</b></div>
      <div class="kpi"><span class="kpi-k">인정 매출</span><b class="kpi-v">${prof ? won(t.sales) : "-"}</b></div>
      <div class="kpi"><span class="kpi-k">실제 ROAS${known ? ` · 손익분기 ${pct(report.breakEvenRoas)}` : ""}</span><b class="kpi-v">${prof ? pct(t.realRoas) : "-"}</b></div>
      <div class="kpi"><span class="kpi-k">실제 이익</span><b class="kpi-v">${!prof ? "-" : known ? won(t.profit) : "마진 확인 전"}</b></div>
    </div>
    ${prof && !known ? `<p class="honest-line">마진율을 아직 넣지 않아 <b>마진율이 15%든 60%든 결론이 같은 제안만</b> 보여 줍니다.${held ? ` 미뤄 둔 제안이 ${held}건 있습니다.` : ""} 아래 '계정 설정'에 마진율을 넣으면 다음 분석부터 모두 나옵니다. 캠페인 판정과 적용 효과의 이익은 25%로 가정한 참고값입니다.</p>` : ""}
    ${todoBlock(report, a.name)}
    ${comment ? `<ul class="ads-comment ads-comment-list">${comment}</ul>` : ""}
    ${insightsBlock((report.insights || []).filter((i) => i && !covered.has(i.type)))}
    ${undo ? setupBlock(a, report, undo.csrf, (undo.actions || []).some((x) => x.op === "setup" && x.proposal_id === `setup:${report.generatedAt}`)) : ""}
    <h3 class="ads-h3">승인 대기 제안 <span class="badge badge-muted">${(report.proposals || []).length}건</span></h3>
    ${proposalRows(a, report, applied)}
    ${effectsBlock(report, undo)}
    ${camps ? `<details class="ads-diag"><summary>캠페인 판정</summary><div class="table-scroll"><table class="ads-table"><thead><tr><th>캠페인</th><th>광고비</th><th>실제 ROAS</th><th>실제 이익</th><th class="ads-l">판정</th></tr></thead><tbody>${camps}</tbody></table></div></details>` : ""}
    <p class="ads-small ads-muted">리포트 ${esc(stamp(report.generatedAt))} · ${esc(periodKo((report.period || {}).since, (report.period || {}).until))}</p>`;
}

export async function superGads(ctx) {
  const { db, user, csrf, query } = ctx;
  const { withStoredKeys } = await import("./keys.js");
  const env = await withStoredKeys(ctx.env, db, db);
  const accounts = await G.listAccounts(db);
  const missing = G.missingKeys(env);
  // 관리자 계정 연결 상태 (연결됨 · 광고주 수락 대기 …). 읽지 못하면 표시만 빼고 화면은 그대로 연다.
  let links = null;
  if (accounts.length && !missing.length) links = await G.clientLinks(env).catch(() => null);
  if (links) await G.saveWaits(db, accounts, links).catch(() => {});      // 방금 수락했으면 '오늘 할 일'에서도 바로 사라지게
  const blocks = [];
  let anyReport = false;
  const [rests, sent, share] = await Promise.all([restMap(db), sentMap(db), shareState(db)]), fails = await F.mediaFails(db);
  const origin = accounts.length && ctx.url ? await import("./adsPages.js").then((P) => P.publicOrigin(ctx)).catch(() => "") : "";
  for (const a of accounts) {
    const [report, actions, months] = await Promise.all([G.getReport(db, a.customer_id).then((r) => quietReport(rests, `g${G.digits(a.customer_id)}`, r)), G.listActions(db, a.customer_id), G.listMonths(db, a.customer_id)]);
    if (report) anyReport = true;
    const applied = await G.appliedProposalIds(db, a.customer_id, report && report.generatedAt
      ? new Date(Date.parse(report.generatedAt) - 86400000).toISOString() : "");
    blocks.push(`<section class="panel" id="g-${esc(G.digits(a.customer_id))}">
      <div class="ads-row"><h2 class="panel-title">${esc(a.name || G.dashed(a.customer_id))} <span class="badge badge-muted">${esc(G.dashed(a.customer_id))}</span>
        ${a.managed ? "" : `<span class="badge badge-muted">분석 꺼짐</span>`}${linkBadge(links, a)}</h2></div>
      ${linkHelp(links, a, csrf, sent[`g${G.digits(a.customer_id)}`])}
      ${a.managed && !(links && G.linkBlocked(links, a.customer_id)) ? F.mediaFailNote("g", fails[`g${G.digits(a.customer_id)}`]) : ""}
      ${reportBlock(a, report, applied, { cid: G.digits(a.customer_id), csrf, actions, sent: sent[`g${G.digits(a.customer_id)}`] })}
      ${shareLine(share, a, origin, csrf, "gads")}
      <p class="ads-small"><b>월간 보고서</b> ${months.length ? months.slice(0, 6).map((m) => `<a class="btn btn-ghost btn-sm" href="${HERE}/${esc(G.digits(a.customer_id))}/month/${esc(m)}" target="_blank" rel="noopener">${esc(m.replace("-", "년 "))}월 ↗</a>`).join(" ") : `<span class="ads-muted">매달 1일 아침에 지난달 것이 만들어집니다 (그달에 광고비를 쓴 계정만).</span>`}</p>
      <p class="ads-small"><a href="/super/track?gads=${esc(G.digits(a.customer_id))}">구매 추적 점검표 열기</a>, 홈페이지 태그와 구매 전환이 제대로 붙었는지 봅니다.</p>
      ${historyRows(a, actions, csrf)}
      <details class="ads-diag"><summary>계정 설정</summary>${settingsForm(a, csrf)}
        <form method="post" action="${HERE}/account/${esc(G.digits(a.customer_id))}/delete" class="inline-form" data-confirm="이 구글 계정을 목록에서 뺄까요? 리포트도 지웁니다 (바꾼 기록은 남김).">
          <input type="hidden" name="_csrf" value="${esc(csrf)}" /><button class="btn btn-ghost btn-xs">목록에서 빼기</button></form></details>
    </section>`);
  }
  let watch = null;
  try { watch = JSON.parse((await D.getSetting(db, G.GADS_WATCH_KEY)) || "null"); } catch {}
  const alarm = watch && Array.isArray(watch.problems) && watch.problems.length && Date.now() - Date.parse(watch.at || "") < 2 * 86400000
    ? `<section class="panel ads-alarm" role="alert"><h2 class="panel-title">확인이 필요합니다 <span class="badge badge-muted">${esc(stamp(watch.at))} 점검</span></h2>
      ${watch.problems.map((p) => `<p class="ads-small">${esc(p)}</p>`).join("")}
      <p class="panel-hint">아래 <b>연결 확인</b>을 누르면 어디가 막혔는지 바로 볼 수 있습니다.</p></section>` : "";
  const prep = [
    [!missing.length, "구글 열쇠 넣기", `<a href="/super#s-keys">키와 연결</a>에 ${missing.map((k) => `<code>${esc(k)}</code>`).join(" ")} 를 넣습니다. 받는 법은 revate 저장소 <code>googleads/README.md</code>.`],
    [!!G.digits(env.GOOGLE_ADS_LOGIN_CUSTOMER_ID), "관리자 계정 번호 넣기", "키와 연결에 <code>GOOGLE_ADS_LOGIN_CUSTOMER_ID</code>(관리자 계정 10자리)를 넣으면 연결된 광고주를 골라 추가할 수 있습니다."],
    [accounts.length > 0, "광고 계정 추가", "아래 목록에서 고르거나 '구글 계정 추가'에 고객 ID 를 넣습니다. 마진율은 나중에 넣어도 됩니다."],
    [anyReport, "첫 분석", "계정을 넣은 다음 날 아침 자동으로 돌고, 바로 보려면 아래 <b>지금 분석</b>을 누릅니다."],
  ];
  const keyPanel = `${alarm}<section class="panel"><h2 class="panel-title">구글 연결 ${prepBadge(prep)}</h2>
    ${prepList(prep) || `<p class="panel-hint">구글 클라우드 프로젝트가 아직 <b>테스트</b> 단계면 테스트 계정만 바뀝니다. 실제 계정은 'Explorer' 이상, 광고주 연결 초대는 'Basic' 이상이 필요합니다.</p>`}
    <div class="ads-row"><button type="button" class="btn btn-ghost btn-sm" data-gads-check>연결 확인</button>
      <span class="ads-small ads-muted">로그인과 연결된 광고주 목록을 읽기만 해서 확인</span></div>
    <div data-gads-check-out aria-live="polite"></div>
    ${!missing.length && accounts.some((a) => a.managed) ? await runNowRow(db, "google", `${HERE}/run`, csrf) : ""}
  </section>`;
  // 관리자 계정에 이미 연결된 광고주: 매일 아침 찾아 둔 목록에서 골라 한 번에 추가 (번호를 손으로 치지 않게)
  const { found, skipped } = await splitFound(db, "g", await googleFound(db, accounts)), skippedHtml = skippedList(skipped, `${HERE}/found`, csrf);
  const foundPanel = found.length ? `<section class="panel" id="gads-found"><h2 class="panel-title">아직 추가하지 않은 광고주 <span class="badge badge-wait">${found.length}곳</span></h2>
    <p class="panel-hint">우리 구글 로그인으로 보이는 광고 계정입니다. 고르면 다음 아침부터 분석합니다. 광고는 바뀌지 않습니다. 마진율은 모르면 비워 두세요.</p>
    <form method="post" action="${HERE}/found"><input type="hidden" name="_csrf" value="${esc(csrf)}" />
      <ul class="ads-todo">${found.map((c) => `<li><label class="ads-check"><input type="checkbox" name="id" value="${esc(c.id)}" /> <span><b>${esc(c.name || "이름 없는 계정")}</b><span class="ads-sub2">${esc(G.dashed(c.id))}${c.outside ? " · 관리자 계정에 연결 안 됨: 추가하면 연결 초대를 보내고, 수락해야 분석합니다" : ""}</span></span></label>
        <label class="ads-small" style="margin-left:auto">마진율 % <input type="number" name="margin_${esc(c.id)}" min="1" max="100" step="0.1" placeholder="모름" style="width:84px;padding:8px" /></label></li>`).join("")}</ul>
      <div class="ads-row"><button class="btn btn-primary btn-sm">고른 광고주 추가</button>${skipButton}</div></form>${skippedHtml}</section>` : skippedHtml ? `<section class="panel">${skippedHtml}</section>` : "";
  const addPanel = `<details class="panel panel-fold" id="gads-add"${accounts.length || found.length ? "" : " open"}><summary class="panel-title">구글 계정 추가</summary>
    <p class="panel-hint">광고주의 <b>고객 ID</b>(광고 계정 오른쪽 위 10자리)만 넣으면 됩니다. 마진율은 알면 넣고 모르면 비워 두세요. 관리자 계정(MCC)에 아직 없는 계정이면 <b>연결 초대를 자동으로 보내고</b>, 광고주가 수락하면 다음 아침 자동 실행부터 분석해 제안을 올립니다. 이미 연결된 계정은 위 <b>연결 확인</b>을 눌러 목록에서 골라 채울 수 있습니다.</p>
    ${settingsForm(null, csrf)}</details>`;
  const body = `<section class="dash dash-shell ads"><div class="container">
    <div class="dash-head"><div><h1 class="dash-title">구글 광고</h1>
      <p class="dash-sub">AI 가 매일 분석해 올린 제안을 확인하고, 승인한 것만 구글 광고에 반영합니다</p></div></div>
    ${flash(query.get("msg") || "", query.get("err") ? "err" : "ok")}
    <div class="console-grid">${side("gads")}<div class="console-main">
      ${keyPanel}
      ${foundPanel}
      ${addPanel}
      ${blocks.join("") || `<p class="empty">아직 등록한 구글 계정이 없습니다. 위 <b>구글 계정 추가</b>로 넣어 주세요.</p>`}
      <p class="honest-line">자동으로 바꾸지 않습니다. 사람이 미리보기로 '전 → 후'를 보고 적용을 눌러야 바뀝니다.
        구글 자동 입찰 캠페인은 입찰가 대신 목표 광고 수익률 · 예산으로 조정하고, 여러 캠페인이 함께 쓰는 예산 · 입찰 전략은 건드리지 않습니다.</p>
    </div></div></div></section>`;
  return html(layout({ title: "구글 광고", console: "super", user, body, csrf, head: CSS(),
    scripts: `<script src="${assetUrl("/js/gads.js")}" defer></script><script src="${assetUrl("/js/ads-console.js")}" defer></script>` }), 200, NOSTORE);
}

export async function superGadsAdd(ctx) {
  const { db, form } = ctx;
  const cid = G.digits(form.get("customer_id"));
  if (cid.length !== 10) return back(HERE, "구글 고객 ID 는 숫자 10자리입니다 (예: 123-456-7890).", true);
  if (await G.getAccount(db, cid)) return back(`${HERE}#g-${cid}`, "이미 등록된 계정입니다.", true);
  const { withStoredKeys } = await import("./keys.js");
  const login = G.digits((await withStoredKeys(ctx.env, db, db)).GOOGLE_ADS_LOGIN_CUSTOMER_ID);
  if (login && login === cid) return back(HERE, "이 번호는 관리자 계정(MCC)입니다. 그 아래의 광고 계정 번호를 넣어 주세요.", true);
  await G.saveAccount(db, cid, G.normalizeAccount((k) => form.get(k)));
  const link = await G.connectClient(await withStoredKeys(ctx.env, db, db), cid)
    .catch((e) => ({ state: "FAILED", text: `연결 초대를 보내지 못했습니다: ${G.hintOf(e)}` }));
  await audit(ctx, "구글광고계정추가", `고객 ID ${G.dashed(cid)} · 연결 ${link.state}`);
  return back(`${HERE}#g-${cid}`, `추가했습니다. ${link.text}`, link.state === "FAILED");
}

// 찾아 둔 광고주를 골라 한 번에 추가. 목록에 있던 번호만 받는다 (관리자 계정 밖의 계정에만 연결 초대를 보냄)
export async function superGadsFound(ctx) {
  const { db, form } = ctx;
  let watch = null;
  try { watch = JSON.parse((await D.getSetting(db, G.GADS_WATCH_KEY)) || "null"); } catch {}
  const names = new Map(((watch && watch.found) || []).map((c) => [String(c.id), c.name]));
  const sk = await skipFromForm(db, "g", form, names);
  if (sk) return back(HERE, sk.msg, sk.err);
  const out = new Set(((watch && watch.found) || []).filter((c) => c.outside).map((c) => String(c.id))), bad = [];
  let n = 0, asked = 0, env = null;
  for (const id of new Set(form.getAll("id").map(String))) {
    if (!names.has(id) || await G.getAccount(db, id)) continue;
    await G.saveAccount(db, id, G.normalizeAccount((k) => ({ name: names.get(id), margin: form.get(`margin_${id}`) || "" })[k]));
    n++;
    if (out.has(id)) {
      env = env || await (await import("./keys.js")).withStoredKeys(ctx.env, db, db);
      const r = await G.connectClient(env, id).catch((e) => ({ state: "FAILED", text: G.hintOf(e) }));
      if (r.state === "FAILED" || r.state === "SKIPPED") bad.push(`${names.get(id) || G.dashed(id)}: ${r.text}`); else if (r.state !== "ACTIVE") asked++;
    }
  }
  if (!n) return back(HERE, "추가할 광고주를 골라 주세요.", true);
  await audit(ctx, "구글광고계정추가", `찾은 광고주 ${n}곳`);
  return back(HERE, `${n}곳을 추가했습니다. ${asked ? `${asked}곳에는 관리자 계정 연결 초대를 보냈습니다. 그 계정의 구글 광고에서 수락하면 분석합니다. ` : "다음 아침부터 분석합니다. "}${bad.join(" ")}`.trim(), bad.length > 0);
}

// [연결 초대 보내기]: 등록해 둔 계정에 관리자 계정 연결 초대를 (다시) 보낸다
export async function superGadsInvite(ctx) {
  const { db } = ctx;
  const a = await G.getAccount(db, ctx.params.id);
  if (!a) return back(HERE, "없는 계정입니다.", true);
  const { withStoredKeys } = await import("./keys.js");
  const link = await G.connectClient(await withStoredKeys(ctx.env, db, db), a.customer_id)
    .catch((e) => ({ state: "FAILED", text: `연결 초대를 보내지 못했습니다: ${G.hintOf(e)}` }));
  await audit(ctx, "구글광고연결초대", `고객 ID ${G.dashed(a.customer_id)} · ${link.state}`);
  return back(`${HERE}#g-${a.customer_id}`, link.text, link.state === "FAILED" || link.state === "SKIPPED");
}

export async function superGadsSave(ctx) {
  const { db, form, params } = ctx;
  const a = await G.getAccount(db, params.id);
  if (!a) return back(HERE, "없는 계정입니다.", true);
  await G.saveAccount(db, a.customer_id, G.normalizeAccount((k) => form.get(k), a));
  await audit(ctx, "구글광고설정", `고객 ID ${G.dashed(a.customer_id)}`);
  return back(`${HERE}#g-${a.customer_id}`, "저장했습니다. 다음 분석부터 반영됩니다.");
}

export async function superGadsDelete(ctx) {
  const a = await G.getAccount(ctx.db, ctx.params.id);
  if (!a) return back(HERE, "없는 계정입니다.", true);
  await G.deleteAccount(ctx.db, a.customer_id);
  await audit(ctx, "구글광고계정삭제", `고객 ID ${G.dashed(a.customer_id)}`);
  return back(HERE, "목록에서 뺐습니다.");
}

// [연결 확인]: 로그인 · 계정 목록 · 관리자 계정 아래 광고주 (JSON). 읽기만 한다.
export async function superGadsRun(ctx) {
  const { runMedia } = await import("./adsKick.js");
  const r = await runMedia(ctx.env, "google", ctx.user.name);
  if (r.ok) await audit(ctx, "구글광고지금분석", "");
  return back(HERE, r.text, !r.ok);
}

export async function superGadsCheck(ctx) {
  if (!sameOrigin(ctx)) return json({ error: "다른 사이트에서 보낸 요청은 받지 않습니다." }, 403, NOSTORE);
  const { withStoredKeys } = await import("./keys.js");
  const env = await withStoredKeys(ctx.env, ctx.db, ctx.db);
  const r = await G.checkConnection(env, ctx.db).catch((e) => ({ ok: false, steps: [{ ok: false, text: G.hintOf(e) }], children: [] }));
  if (r.ok) {      // 방금 읽은 목록으로 '아직 추가하지 않은 광고주'도 새로 고침
    let w = null;
    try { w = JSON.parse((await D.getSetting(ctx.db, G.GADS_WATCH_KEY)) || "null"); } catch {}
    await D.setSetting(ctx.db, G.GADS_WATCH_KEY, JSON.stringify({ ...(w || { date: "", at: "", accounts: 0, problems: [] }), found: G.newClients(r.children) })).catch(() => {});
  }
  return json(r, 200, NOSTORE);
}

// 미리보기(preview=1) · 적용. 화면의 작은 스크립트(gads.js)가 부르고, 결과(JSON)로 그 줄을 바꾼다.
export async function superGadsApply(ctx) {
  const a = await G.getAccount(ctx.db, ctx.params.id);
  if (!a) return json({ error: "없는 계정입니다." }, 404, NOSTORE);
  if (!sameOrigin(ctx)) return json({ error: "다른 사이트에서 보낸 요청은 받지 않습니다." }, 403, NOSTORE);
  const { withStoredKeys } = await import("./keys.js");
  const env = await withStoredKeys(ctx.env, ctx.db, ctx.db);
  const f = ctx.form;
  const preview = f.get("preview") === "1";
  const report = await G.getReport(ctx.db, a.customer_id);
  const r = await G.applyProposal(env, ctx.db, a, { proposalId: String(f.get("proposal_id") || ""), expected: f.get("expected"), preview }, report,
    { by: ctx.user.name || ctx.user.email || "운영사" });
  if (r.ok && !preview) await audit(ctx, "구글광고적용", `고객 ID ${G.dashed(a.customer_id)} · ${r.label} · ${r.before} → ${r.after}`);
  return json(r, r.error ? 400 : 200, NOSTORE);
}

export async function superGadsSetup(ctx) {
  const a = await G.getAccount(ctx.db, ctx.params.id);
  if (!a) return back(HERE, "없는 계정입니다.", true);
  const { withStoredKeys } = await import("./keys.js");
  const env = await withStoredKeys(ctx.env, ctx.db, ctx.db);
  const r = await G.createSetup(env, ctx.db, a, await G.getReport(ctx.db, a.customer_id), { by: ctx.user.name || ctx.user.email || "운영사" });
  if (r.ok) await audit(ctx, "구글광고세팅", `고객 ID ${G.dashed(a.customer_id)} · 광고그룹 ${r.groups} · 키워드 ${r.keywords}`);
  return back(`${HERE}#g-${a.customer_id}`, r.ok ? `구글에 꺼진 상태로 만들었습니다 (광고그룹 ${r.groups}개 · 키워드 ${r.keywords}개). 구글 광고 화면에서 확인한 뒤 '바꾼 기록'에서 켜 주세요.` : r.error, !r.ok);
}

export async function superGadsSetupEnable(ctx) {
  const a = await G.getAccount(ctx.db, ctx.params.id);
  if (!a) return back(HERE, "없는 계정입니다.", true);
  const { withStoredKeys } = await import("./keys.js");
  const env = await withStoredKeys(ctx.env, ctx.db, ctx.db);
  const r = await G.enableSetup(env, ctx.db, a, ctx.params.aid);
  if (r.ok) await audit(ctx, "구글광고세팅켜기", `고객 ID ${G.dashed(a.customer_id)}`);
  return back(`${HERE}#g-${a.customer_id}`, r.ok ? "켰습니다. 2주 동안은 매일 리포트에서 광고비를 지켜봐 주세요." : r.error, !r.ok);
}

export async function superGadsUndo(ctx) {
  const a = await G.getAccount(ctx.db, ctx.params.id);
  if (!a) return back(HERE, "없는 계정입니다.", true);
  const { withStoredKeys } = await import("./keys.js");
  const env = await withStoredKeys(ctx.env, ctx.db, ctx.db);
  const r = await G.undoAction(env, ctx.db, a, ctx.params.aid);
  if (r.ok) await audit(ctx, "구글광고되돌림", `고객 ID ${G.dashed(a.customer_id)}`);
  return back(`${HERE}#g-${a.customer_id}`, r.ok ? "되돌렸습니다." : r.error, !r.ok);
}

// 고객사 주간 요약 메일 미리보기: 매주 월요일에 나갈 메일을 지금 데이터로 그대로 그려 보여 준다 (보내지 않음).
export async function superGadsWeekly(ctx) {
  const a = await G.getAccount(ctx.db, ctx.params.id);
  if (!a) return back(HERE, "없는 계정입니다.", true);
  const report = await G.getReport(ctx.db, a.customer_id);
  if (!report) return back(`${HERE}#g-${a.customer_id}`, "아직 분석 리포트가 없어 미리 볼 수 없습니다.", true);
  const m = await G.weeklyMail(ctx.db, a, report);
  const to = a.report_email ? `받는 곳: ${esc(a.report_email)} · 매주 월요일 오전 10시` : "받을 이메일을 아직 넣지 않아 실제로는 보내지 않습니다.";
  return html(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(m.subject)}</title></head>
<body style="margin:0;background:#f5f5f7"><p style="max-width:480px;margin:16px auto 0;font:13px sans-serif;color:#515154">미리보기 · 제목: <b>${esc(m.subject)}</b><br>${to}</p>${m.html}</body></html>`, 200, NOSTORE);
}

// 구매 추적 점검표 (/super/track): 홈페이지 첫 화면의 태그 + 광고 계정 리포트를 합쳐 '무엇을 고칠지' 쉬운 말로
const MARK = { true: ["badge-ok", "됨"], false: ["badge-no", "고칠 것"], null: ["badge-muted", "확인 못 함"] };
// 고객마다 매출이 잡히는지, 안 잡히면 고칠 수 있는 곳인지 (점검 화면을 처음 열면 보이는 목록)
// 플레이스 · 블로그로 가는 고객 한 줄: 물어볼 문구 복사 + 답장으로 온 숫자 넣기. 자동으로 셀 수 없어 사람이 물어야만 성과를 안다
export const callSpan = (o) => `${Number(o.month.slice(5))}월${o.done ? " 한 달" : ` 1일부터 ${Number(o.through.slice(8))}일까지`}`;
export function callsAsk(name, o, link = "") {
  return `[유어팀 광고 리포트] ${callName(name)}, ${callSpan(o)} 전화 · 예약이 모두 몇 건쯤이었는지 알려 주실 수 있을까요?\n\n지금 광고는 네이버 화면으로 바로 연결돼 손님이 전화했는지 자동으로 셀 수 없습니다. 건수를 알려 주시면 1건에 광고비가 얼마 들었는지 계산해 드립니다. 네이버 스마트플레이스 통계나 가게 기록을 보시면 되고, 정확하지 않아도 괜찮습니다.\n\n이 메시지에 숫자만 답장해 주세요. (예: 12)${link ? `\n직접 넣으실 수도 있습니다: ${link}` : ""}\n\n카카오톡 채팅: ${KAKAO_CHAT}`;
}
function callsRow(c, name, where, m, origin, csrf) {
  const open = (m && m.open) || [], o = open.find((x) => x.done && !x.saved) || open.find((x) => !x.saved) || open[0];
  const s = o && o.saved, last = m && m.past[0];
  const per = (x) => (x.n > 0 ? `${x.n}건, 1건에 광고비 약 ${won(x.cost / x.n)}` : "0건");
  return `<li><div><b><a href="/super/track?naver=${esc(c.customer_id)}">${esc(name)}</a></b><span class="ads-sub2">네이버 ${esc(where)} · 최근 28일 광고비 ${won(c.last_cost)}${s ? ` · ${callSpan({ ...o, done: o.done && s.through === o.through, through: s.through })} <b>${per(s)}</b>` : last ? ` · ${Number(last.month.slice(5))}월 ${per(last)}` : ""}</span>
    ${o ? `<form method="post" action="/super/track/calls" class="ads-margin-form"><input type="hidden" name="_csrf" value="${esc(csrf)}" /><input type="hidden" name="customer_id" value="${esc(c.customer_id)}" /><input type="hidden" name="month" value="${esc(o.month)}" />
      <label class="ads-small" style="align-items:center">${callSpan(o)} <input name="n" inputmode="numeric" maxlength="7" placeholder="예: 12" value="${s ? esc(s.n) : ""}" /> 건</label><button class="btn btn-ghost btn-xs">${s ? "고치기" : "저장"}</button>
      <button type="button" class="btn btn-ghost btn-xs" ${sentAttrs(`n${c.customer_id}`, "전화 건수", csrf)} data-copy="${esc(callsAsk(name, o, origin && c.token ? `${origin}/ads/r/${c.token}` : ""))}">물어볼 문구 복사</button></form>`
      : `<span class="ads-sub2">1일부터 빠짐없이 쌓인 광고비 기록이 아직 없어, 건수는 다음 달부터 넣을 수 있습니다.</span>`}</div></li>`;
}
export async function superTrackCalls(ctx) {
  const A = await import("./ads.js"), id = String(ctx.form.get("customer_id") || "").replace(/[^0-9]/g, "");
  if (!sameOrigin(ctx)) return back("/super/track", "다른 사이트에서 보낸 요청은 받지 않습니다.", true);
  const c = id && (await A.listClients(ctx.db)).find((x) => String(x.customer_id) === id);
  if (!c) return back("/super/track", "고객을 찾지 못했습니다.", true);
  const r = await A.saveCalls(ctx.db, id, ctx.form.get("month"), ctx.form.get("n"));
  if (r.error) return back("/super/track", r.error, true);
  await audit(ctx, "광고전화건수입력", `고객번호 ${id} · ${ctx.form.get("month")} · ${r.n == null ? "지움" : `${r.n}건`}`);
  return back("/super/track", `${c.name || id}: ${r.n == null ? "건수를 지웠습니다." : `${r.n}건으로 저장했습니다.`}`);
}
function trackOverview(A, clients, months = {}, origin = "", csrf = "") {
  const live = clients.filter((c) => c.last_at && Number(c.last_cost) > 0).map((c) => ({ c, s: A.trackState(c) }));
  if (!live.length) return "";
  const of = (...k) => live.filter((x) => k.includes(x.s.key)).sort((a, b) => Number(b.c.last_cost) - Number(a.c.last_cost));
  const nm = (c) => c.name || c.naver_name || String(c.customer_id);
  const link = (c) => `/super/track?naver=${esc(c.customer_id)}`;
  const fix = of("install", "silent"), wait = of("unknown"), plat = of("platform"), ok = of("ok", "lead");
  const list = (xs, sub) => xs.map((x) => `<a href="${link(x.c)}">${esc(nm(x.c))}</a>${sub ? sub(x) : ""}`).join(", ");
  return `<section class="panel" id="track-all"><h2 class="panel-title">네이버 고객 매출 추적 <span class="badge badge-muted">최근 광고비가 있는 ${live.length}곳</span></h2>
    ${fix.length ? `<h3 class="ads-h3">고치면 되는 곳 ${fix.length}곳</h3><ul class="ads-todo">${fix.map(({ c, s }) => `<li><div><b><a href="${link(c)}">${esc(nm(c))}</a></b><span class="ads-sub2">최근 28일 광고비 ${won(c.last_cost)} · ${s.key === "silent" ? "코드는 있는데 구매가 한 건도 잡히지 않음. 결제 · 문의 완료 페이지의 전환 스크립트를 확인" : "홈페이지에 네이버 추적 코드가 없음. 다른 회사 사이트 안의 페이지면 붙일 수 없을 수 있음"}</span></div>
      ${s.key === "install" ? `<button type="button" class="btn btn-ghost btn-xs" style="margin-left:auto" ${sentAttrs(`n${c.customer_id}`, "추적 코드", csrf)} data-copy="${esc(T.trackAsk(nm(c)))}">안내 문구 복사</button>` : ""}</li>`).join("")}</ul>` : `<p class="panel-hint">지금 코드를 붙이거나 고쳐야 하는 고객이 없습니다.</p>`}
    ${ok.length ? `<p class="ads-small"><b>매출 · 문의가 잡히는 곳 ${ok.length}곳</b>: ${list(ok)}</p>` : ""}
    ${plat.length ? `<h3 class="ads-h3" id="track-calls">전화 · 예약 건수를 물어봐야 하는 곳 ${plat.length}곳</h3><p class="ads-small">광고가 네이버 화면(플레이스 · 블로그)으로 바로 가서 추적 코드를 붙일 수 없습니다. 고장이 아닙니다. 문구를 복사해 고객에게 보내고, 답장으로 온 숫자를 넣으면 1건당 광고비가 나옵니다.</p>
      <ul class="ads-todo">${plat.map(({ c, s }) => callsRow(c, nm(c), s.where, months[c.customer_id], origin, csrf)).join("")}</ul>` : ""}
    ${wait.length ? `<p class="ads-small"><b>광고에 연결된 주소를 아직 못 찾은 곳 ${wait.length}곳</b>: ${list(wait)}. 다음 아침 분석에서 다시 찾습니다.</p>` : ""}</section>`;
}
export async function superTrack(ctx) {
  const { db, user, csrf, query, env } = ctx;
  const A = await import("./ads.js");
  const M = await import("./metaAds.js");
  const [gAccounts, nClients, mAccounts] = await Promise.all([G.listAccounts(db), A.listClients(db), M.listAccounts(db)]);
  const nid = String(query.get("naver") || "").replace(/[^0-9]/g, "");
  const nc = nid ? nClients.find((c) => String(c.customer_id) === nid) : null;
  // 네이버 고객만 골라도, 그 고객에 묶어 둔 구글 · 메타 계정까지 함께 본다 (모든 매체 한눈에의 '한 줄로 묶기')
  const auto = [];
  let gid = G.digits(query.get("gads") || ""), mid = M.digits(query.get("meta") || "");
  if (nc && !gid && G.digits(nc.google_customer_id || "") && gAccounts.some((a) => G.digits(a.customer_id) === G.digits(nc.google_customer_id))) { gid = G.digits(nc.google_customer_id); auto.push("구글"); }
  if (nc && !mid && M.digits(nc.meta_account_id || "") && mAccounts.some((a) => a.account_id === M.digits(nc.meta_account_id))) { mid = M.digits(nc.meta_account_id); auto.push("메타"); }
  const ga = gid ? gAccounts.find((a) => G.digits(a.customer_id) === gid) : null;
  const ma = mid ? mAccounts.find((a) => a.account_id === mid) : null;
  const [gRep, nRep, mRep] = await Promise.all([ga ? G.getReport(db, ga.customer_id) : null, nc ? A.getReport(db, nc.customer_id) : null, ma ? M.getReport(db, ma.account_id) : null]);
  let url = String(query.get("url") || "").trim().slice(0, 300);
  // 광고를 누르면 실제로 열리는 주소 (자동 분석이 광고비가 큰 순서로 보냄). 태그는 이 페이지에 있어야 하므로 먼저 본다
  const land = !url && gRep && Array.isArray(gRep.landing) ? gRep.landing.map((x) => String((x && x.url) || "")).find((u) => /^https?:\/\/.{3,}/i.test(u)) || "" : "";
  if (land) url = land.slice(0, 300);
  if (!url && ga) url = String((G.parseSetupBrief(ga.setup_brief) || {}).url || "");
  if (!url && nRep && nRep.tracking && Array.isArray(nRep.tracking.pages) && nRep.tracking.pages[0]) url = String((nRep.tracking.pages.find((p) => p && !A.platformLanding({ pages: [p] })) || {}).url || "");      // 플레이스 · 블로그는 네이버 화면이라 읽지 않음
  let scan = null, siteErr = "", siteUrl = "";
  if (url) {
    const r = await T.fetchSite(url, { selfOrigin: env.PUBLIC_ORIGIN || "", fetchImpl: ctx.fetchImpl || fetch });
    if (r.error) siteErr = r.error;
    else {
      scan = T.scanTags(r.html, r.url); siteUrl = r.url;
      // 태그 관리자만 붙어 있으면 그 상자(구글 서버에 공개)도 읽어 안쪽 태그까지 본다. 최대 2개.
      const ids = scan.google.gtmIds.slice(0, 2);
      if (ids.length) {
        const boxes = await Promise.all(ids.map(async (id) => { const b = await T.fetchGtm(id, { fetchImpl: ctx.fetchImpl || fetch }); return b.error ? b : { id: b.id, scan: T.scanGtm(b.js) }; }));
        scan = T.mergeGtm(scan, boxes);
      }
    }
  }
  const ran = !!(url || ga || nc || ma);
  // 플레이스 · 블로그로 바로 가는 고객: 붙일 수 없는 코드를 '고칠 것'으로 세지 않는다. 홈페이지 주소를 직접 넣었으면 그대로 점검
  const where = nc && !url && A.trackState(nc).key === "platform" ? A.clientPlatform(nc) : "";
  const only = query.get("url") ? null : [ga && "google", nc && !where && "naver", ma && "meta"].filter(Boolean);
  const res = where && !(only && only.length) ? { sections: [], todo: 0, builder: null } : T.checklist({ scan, google: gRep, naver: nRep, meta: mRep, only });
  let overview = "";
  if (!ran) {
    const plat = nClients.filter((c) => c.last_at && Number(c.last_cost) > 0 && A.trackState(c).key === "platform");
    const months = Object.fromEntries(await Promise.all(plat.map(async (c) => [c.customer_id, await A.callMonths(db, c.customer_id).catch(() => null)])));
    const origin = plat.length && ctx.url ? await import("./adsPages.js").then((P) => P.publicOrigin(ctx)).catch(() => "") : "";
    overview = flash(query.get("msg") || "", query.get("err") ? "err" : "ok") + trackOverview(A, nClients, months, origin, csrf);
  }
  const opt = (list, cur, idOf, nameOf) => list.map((x) => `<option value="${esc(idOf(x))}"${idOf(x) === cur ? " selected" : ""}>${esc(nameOf(x))}</option>`).join("");
  // 자동으로 찾은 주소는 흐린 글씨로만: 값으로 넣으면 계정만 바꿔 다시 눌렀을 때 앞 고객의 주소를 점검하게 된다
  const form = `<form method="get" action="/super/track" class="ads-form">
      <label>홈페이지 주소 <input name="url" value="${esc(query.get("url") ? url : "")}" placeholder="${esc(url || "https://내가게.com")}" /></label>
      <label>구글 계정 <select name="gads"><option value="">고르지 않음</option>${opt(gAccounts, gid, (a) => G.digits(a.customer_id), (a) => a.name || G.dashed(a.customer_id))}</select></label>
      <label>네이버 고객 <select name="naver"><option value="">고르지 않음</option>${opt(nClients, nid, (c) => String(c.customer_id), (c) => c.name || String(c.customer_id))}</select></label>
      <label>메타 계정 <select name="meta"><option value="">고르지 않음</option>${opt(mAccounts, mid, (a) => a.account_id, (a) => a.name || a.account_id)}</select></label>
      <label>&nbsp;<button class="btn btn-primary btn-sm">점검</button></label></form>`;
  const askOf = (s) => T.fixAsk(s, { name: (s.key === "meta" ? ma && ma.name : ga && ga.name) || (nc && nc.name) || "", url: siteUrl });
  const askBtn = (s) => { const q = askOf(s); return q ? `<p><button type="button" class="btn btn-ghost btn-xs" data-copy="${esc(q)}">고객에게 보낼 문구 복사</button></p>` : ""; };
  const sections = res.sections.map((s) => `<h3 class="ads-h3">${esc(s.name)}</h3><div class="table-scroll"><table class="ads-table"><tbody>
    ${s.rows.map((r) => { const [cls, txt] = MARK[String(r.ok)]; return `<tr><td class="ads-l"><b>${esc(r.label)}</b><span class="ads-sub2">${esc(r.note)}</span>${r.fix ? `<span class="ads-sub2">고치는 법: ${esc(r.fix)}</span>` : ""}</td><td><span class="badge ${cls}">${txt}</span></td></tr>`; }).join("")}
    </tbody></table></div>${askBtn(s)}`).join("");
  const result = !ran ? `<p class="empty">홈페이지 주소를 넣거나 광고 계정을 고른 뒤 <b>점검</b>을 누르세요.</p>`
    : `${siteErr ? `<p class="honest-line">${esc(siteErr)}</p>` : siteUrl ? `<p class="ads-small">읽은 페이지: ${esc(siteUrl)}${scan && scan.google.boxes && scan.google.boxes.length ? ` · 태그 관리자 ${esc(scan.google.boxes.join(", "))} 안쪽까지 읽음` : ""}${res.builder ? ` · 만든 곳: <b>${esc(res.builder.name)}</b>` : ""}</p>${scan && scan.google.failed && scan.google.failed.length ? `<p class="honest-line">${esc(scan.google.failed.join(" "))}</p>` : ""}` : ""}
      ${land ? `<p class="ads-small">구글 광고를 누르면 열리는 주소를 자동으로 가져왔습니다. 다른 페이지를 보려면 위에 주소를 바꿔 넣으세요.</p>` : ""}
      ${auto.length ? `<p class="ads-small">네이버 고객에 묶인 ${auto.join(" · ")} 계정도 함께 봤습니다.</p>` : ""}
      ${where ? `<p><b>${esc(nc.name || "이 고객")}의 네이버 광고는 네이버 ${esc(where)}로 바로 갑니다</b></p><p class="ads-small">네이버 화면이라 추적 코드를 붙일 수 없습니다. 고장이 아니니 고칠 것도 없고, 클릭 효율로만 판단합니다. 전화 · 예약 건수를 고객에게 물어보는 편이 정확합니다. 따로 홈페이지가 있으면 위 칸에 주소를 넣고 점검하세요.</p>` : ""}
      ${where && !(only && only.length) ? "" : `<p><b>${res.todo ? `고칠 것 ${res.todo}개` : "고칠 것이 보이지 않습니다"}</b></p>${sections}`}`;
  const body = `<section class="dash dash-shell ads"><div class="container">
    <div class="dash-head"><div><h1 class="dash-title">구매 추적 점검</h1>
      <p class="dash-sub">광고가 구매를 셀 수 있게 붙어 있는지, 무엇을 고치면 되는지 봅니다</p></div></div>
    <div class="console-grid">${side("track")}<div class="console-main">
      ${ran ? `<p class="ads-small"><a href="/super/track">← 전체 고객 보기</a></p>` : overview}
      <section class="panel">${ran ? "" : `<h2 class="panel-title">한 곳 자세히 점검</h2>`}${form}</section>
      <section class="panel">${result}</section>
      <p class="honest-line">홈페이지 첫 화면만 읽습니다. 결제 완료 페이지는 주문을 해야 열려 직접 볼 수 없어, 구매가 실제로 잡히는지는 광고 계정의 숫자로 판단합니다.
        태그 관리자(GTM)를 쓰면 그 상자도 읽어 안쪽 태그와 구매 태그가 있는지 보지만, 태그가 어느 페이지에서 켜지는지까지는 알 수 없습니다. 아무것도 바꾸지 않습니다.</p>
    </div></div></div></section>`;
  return html(layout({ title: "구매 추적 점검", console: "super", user, body, csrf, head: CSS(),
    scripts: `<script src="${assetUrl("/js/ads-console.js")}" defer></script>` }), 200, NOSTORE);
}

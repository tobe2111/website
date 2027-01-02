// 운영사 콘솔 → 메타 광고 (/super/meta)
//
// 매일 자동 실행(revate metaads/run.py sync)이 올린 리포트를 보고, '적용하면 바뀔 것'을 한 줄씩
// [미리보기] → 메타의 지금 값과 바뀔 값 확인 → [적용]. 반영한 것은 기록에 남고 [되돌리기] 한 번으로 원래대로.
import { restMap, quietReport } from "./adsRest.js";
import * as C from "./metaContracts.js";
import * as L from "./metaLinks.js";
import * as R from "./metaReady.js";
import { todoLog, ageOf } from "./metaTodo.js";
import { inviteBlock, ourBiz, bizId, saveBiz } from "./metaInvite.js";
import { pulseState, moneyOf } from "./metaPulse.js";
import { changesState, changeLine, restless } from "./metaChanges.js";
import { getBudget, saveBudget, getPace } from "./metaPace.js";
import { shareState, shareLine } from "./mediaShare.js";
import { sentMap, sentAttrs, sentLine } from "./contactSent.js";
import { splitFound, skipFromForm, skipButton, skippedList } from "./adsFound.js";
import { esc, kstStamp, periodKo, clientName, callName, KAKAO_CHAT } from "./util.js";
import { layout, assetUrl, flash } from "./render.js";
import { html, back } from "./http.js";
import * as D from "./db.js";
import * as F from "./mediaFail.js";
import * as M from "./metaAds.js";
import { publicOrigin, svgDaily, delta, profitDelta, settleLine, REPORT_CSS, PRODUCT } from "./adsPages.js";
import { side, alertsBlock, insightsBlock, runNowRow } from "./gadsPages.js";
import { prepList, prepBadge, classicSide } from "./adsNav.js";

const HERE = "/super/meta";
const NOSTORE = { "cache-control": "no-store" };
const CSS = () => `<link rel="stylesheet" href="${assetUrl("/css/ads.css")}" />`;
const VCLASS = { "증액": "v-up", "유지": "v-keep", "감액": "v-down", "중단 검토": "v-stop", "판단 보류": "v-wait" };
const pct = (n) => `${Math.round((Number(n) || 0) * 100).toLocaleString("ko-KR")}%`;
const stamp = (iso) => (iso ? kstStamp(iso, { year: false }) : "");
const audit = (ctx, action, detail) =>
  D.logAudit(ctx.db, { associationId: null, userId: ctx.user.id, actorName: ctx.user.name, action, detail }).catch(() => {});
const hidden = (csrf) => `<input type="hidden" name="_csrf" value="${esc(csrf)}" />`;

async function envOf(ctx) {
  const { withStoredKeys } = await import("./keys.js");
  return withStoredKeys(ctx.env, ctx.db, ctx.db);
}

function settingsForm(a, csrf, orgs = []) {
  const v = (k, d) => esc(a ? a[k] : d);
  return `<form method="post" action="${HERE}/account" class="ads-form">${hidden(csrf)}
    <label>광고 계정 번호 <input name="account_id" value="${v("account_id", "")}" ${a ? "readonly" : ""} required placeholder="act_ 뒤 숫자" /></label>
    <label>이름 <input name="name" value="${v("name", "")}" maxlength="60" /></label>
    <label>순마진 % <input name="margin" type="number" min="1" max="95" step="0.1" value="${a && Number(a.margin_confirmed) === 1 ? esc(a.margin) : ""}" placeholder="모르면 비워 두기" /><small>판매가에서 원가 · 배송 · 수수료를 빼고 남는 비율</small></label>
    <label>상담 1건 가치(원) <input name="lead_value" type="number" min="0" value="${v("lead_value", 0)}" /><small>상담 광고만. 0 이면 평균 신청 단가와 비교</small></label>
    ${orgs.length ? `<label>신청을 받는 모집 홈페이지 <select name="lead_org"><option value="0">잇지 않음</option>${orgs.map((o) => `<option value="${Number(o.id)}"${a && Number(a.lead_org) === Number(o.id) ? " selected" : ""}>${esc(o.name)}</option>`).join("")}</select><small>고르면 광고비와 상담 DB 의 계약을 한 표에서 봅니다</small></label>
    <label>계약 1건 매출(원) <input name="contract_value" type="number" min="0" value="${a ? Number(a.contract_value) || 0 : 0}" /><small>계약 한 건으로 들어오는 금액(원가를 빼기 전). 모르면 0</small></label>` : ""}
    <label>한 달 예산(원) <input name="month_budget" inputmode="numeric" value="${a && a.month_budget ? Number(a.month_budget).toLocaleString("ko-KR") : ""}" placeholder="예: 3,000,000" maxlength="20" /><small>고객사와 정한 한 달 광고비(부가세 제외). 다달이 같은 금액으로 봅니다. 넣으면 넘기기 전에 알려 드립니다. 비우면 보지 않음</small></label>
    <label>광고 없이도 샀을 비율 % <input name="organic" type="number" min="0" max="90" value="${v("organic", 0)}" /></label>
    <label>판단 최소 클릭 <input name="min_clicks" type="number" min="5" max="1000" value="${v("min_clicks", 30)}" /></label>
    <label>구매 인정 <select name="basis"><option value="click"${a && a.basis === "all" ? "" : " selected"}>누르고 산 구매만 (권장)</option><option value="all"${a && a.basis === "all" ? " selected" : ""}>보기만 한 구매도 포함</option></select></label>
    <label><span><input type="checkbox" name="vat" value="1"${!a || a.vat ? " checked" : ""} /> 광고비에 부가세 10% 더함</span>
      <span><input type="checkbox" name="managed" value="1"${!a || a.managed ? " checked" : ""} /> 매일 분석</span></label>
    <label>자동 운영 <select name="auto_level">${M.AUTO_LEVELS.map((t, i) => `<option value="${i}"${Number(a && a.auto_level) === i ? " selected" : ""}>${t}${i ? "" : " (사람이 승인)"}</option>`).join("")}</select>
      <small>광고주 동의를 받은 뒤 켜 주세요. 하루 ${M.AUTO_MAX_PER_DAY}건까지, 켠 첫 주는 손해 줄이기만. '예산 옮기기까지'는 최근 30일 동안 자동으로 줄인 금액 안에서만 잘되는 광고에 더 써서, 하루 예산 총액이 처음보다 늘지 않습니다. 설 · 추석 앞뒤에는 쉬고, 그 뒤 4주는 끄기만 쉽니다</small></label>
    <label>메모 <input name="memo" value="${v("memo", "")}" maxlength="300" /></label>
    <label>주간 요약 받을 이메일 (광고주) <input type="email" name="report_email" value="${v("report_email", "")}" maxlength="200" placeholder="owner@example.com" autocomplete="off" />
      <small>매주 월요일 오전, 지난주 바꾼 것 · 효과 · 성과를 쉬운 말로. 광고비 급증 · 광고 멈춤 같은 급한 신호는 그날 바로. 비우면 보내지 않음${a ? ` · <a href="${HERE}/${esc(a.account_id)}/weekly" target="_blank" rel="noopener">이번 주 요약 메일 미리보기 ↗</a>` : ""}</small></label>
    <label>&nbsp;<button class="btn btn-primary btn-sm">${a ? "저장" : "계정 추가"}</button></label></form>`;
}

function planRows(a, report, csrf, done, deals = null) {
  const items = M.planItems(report);
  const demo = report.account && report.account.demo;
  if (!items.length) return `<p class="ads-small ads-muted">이번에는 바꿀 것이 없습니다.</p>`;
  const rows = items.map((x) => {
    const id = M.pid(x);
    const did = done.has(`${report.generatedAt || ""}|${id}`);
    const b = x.kind === "pause" ? "켜짐" : M.won(x.before.daily_budget), af = x.kind === "pause" ? "꺼짐" : M.won(x.after.daily_budget);
    const btn = did ? `<span class="badge badge-ok">반영함</span>` : demo ? `<span class="ads-small ads-muted">가상</span>`
      : `<form method="post" action="${HERE}/${esc(a.account_id)}/apply" class="inline-form">${hidden(csrf)}<input type="hidden" name="id" value="${esc(id)}" /><input type="hidden" name="preview" value="1" />
          <button class="btn btn-ghost btn-xs">미리보기</button></form>`;
    const pick = did || demo ? "" : `<input type="checkbox" name="ids" value="${esc(id)}" form="mb-${esc(a.account_id)}" aria-label="${esc(`${x.name} 고르기`)}" />`;
    return `<tr><td class="gads-pickcell">${pick}</td><td class="ads-l"><b>${x.kind === "pause" ? "끄기" : "하루 예산"}</b><span class="ads-sub2">${M.LEVELS[x.level] || "광고세트"}</span></td>
      <td class="ads-l">${esc(x.name)}<span class="ads-sub2">${esc(x.campaign || "")}</span></td><td>${esc(b)} → <b>${esc(af)}</b></td>
      <td class="ads-l ads-small">${esc(x.why || "")}${((h) => h ? `<br /><b>${esc(h)}</b>` : "")(C.contractHold(deals, x, C.isUp(x)))}</td><td>${btn}</td></tr>`;
  }).join("");
  const left = items.filter((x) => !done.has(`${report.generatedAt || ""}|${M.pid(x)}`)).length;
  // 한꺼번에: 고른 줄(또는 남은 것 전부)을 한 화면에서 미리보고 한 번에 적용. 줄마다 안전장치는 그대로 걸린다.
  const bulk = left > 1 && !demo ? `<form id="mb-${esc(a.account_id)}" method="post" action="${HERE}/${esc(a.account_id)}/apply" class="ads-row gads-bulk">${hidden(csrf)}
      <input type="hidden" name="preview" value="1" /><input type="hidden" name="bulk" value="1" />
      <button class="btn btn-ghost btn-sm">고른 것 한 번에 미리보기</button>
      <button class="btn btn-ghost btn-sm" name="all" value="1">남은 ${left}건 전부 미리보기</button></form>` : "";
  return `${bulk}<div class="table-scroll"><table class="ads-table ads-stack has-pick"><thead><tr><th class="gads-pickcell"><span class="sr-only">고르기</span></th><th class="ads-l">할 일</th><th class="ads-l">대상</th><th>전 → 후</th><th class="ads-l">이유</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function historyRows(a, actions, csrf) {
  if (!actions.length) return "";
  const rows = actions.slice(0, 30).map((x) => {
    const canUndo = !x.undone_at && Date.now() - Date.parse(x.done_at) < M.UNDO_DAYS * 86400000;
    return `<tr><td>${esc(stamp(x.done_at))}</td><td class="ads-l">${esc(x.name)}<span class="ads-sub2">${M.LEVELS[x.level] || "광고세트"} · ${esc(x.by_name)}</span></td>
      <td>${esc(M.showVal(x.kind, x.kind === "pause" ? x.before_v : Number(x.before_v)))} → ${esc(M.showVal(x.kind, x.kind === "pause" ? x.after_v : Number(x.after_v)))}</td>
      <td>${x.undone_at ? `<span class="badge badge-muted">되돌림</span>` : canUndo ? `<form method="post" action="${HERE}/${esc(a.account_id)}/undo/${x.id}" class="inline-form" data-confirm="메타에 원래 값으로 되돌릴까요?">${hidden(csrf)}<button class="btn btn-ghost btn-xs">되돌리기</button></form>` : ""}</td></tr>`;
  }).join("");
  return `<details class="ads-diag"><summary>바꾼 기록 <span class="badge badge-muted">${actions.length}건</span></summary><div class="table-scroll"><table class="ads-table"><tbody>${rows}</tbody></table></div></details>`;
}

// 적용 효과: 승인해 반영한 변경의 '바꾸기 전 N일' 대 '바꾼 뒤 N일' (자동 실행 metaads/effects.py 가 메타에서 잼)
const EFF_CLASS = { "좋아짐": "v-up", "나빠짐": "v-stop", "비슷": "v-keep" };
const signed = (n) => `${n > 0 ? "+" : n < 0 ? "-" : ""}${M.won(Math.abs(Number(n) || 0))}`;
export function effectsBlock(a, report, actions = [], csrf = "") {
  const eff = Array.isArray(report && report.effects) ? report.effects : [];
  if (!eff.length) return "";
  const ec = M.effectCount(report);
  const prof = report.mode === "profit", known = M.gainKnown(a, report), some = eff.some((e) => e.lead), all = eff.every((e) => e.lead);      // 마진율을 모르면 이익 변화 금액은 말하지 않음
  const col = !prof ? "클릭" : all ? "상담 신청" : some ? "매출 · 신청" : "매출";
  const undoBtn = (e) => {
    if (e.verdict !== "나빠짐") return "";
    const x = actions.find((y) => Number(y.id) === Number(e.actionId));
    if (!x || x.undone_at || Date.now() - Date.parse(x.done_at) >= M.UNDO_DAYS * 86400000) return "";
    return `<form method="post" action="${HERE}/${esc(a.account_id)}/undo/${Number(x.id)}" class="inline-form" data-confirm="나빠진 변경을 메타에 원래 값으로 되돌릴까요?">${hidden(csrf)}<button class="btn btn-ghost btn-xs">되돌리기</button></form>`;
  };
  const rows = eff.map((e) => {
    const b = e.before || {}, x = e.after || {};
    return `<tr><td><b>${e.kind === "pause" ? "끄기" : "예산 조정"}</b><span class="ads-sub2">${esc(stamp(e.doneAt))} · ${esc(M.showVal(e.kind, e.from))} → ${esc(M.showVal(e.kind, e.to))}</span></td>
      <td class="ads-l ads-name">${esc(e.name || "")}</td>
      <td data-l="광고비">${M.won(b.cost)} → ${M.won(x.cost)}</td>
      <td data-l="${e.lead ? "상담 신청" : prof ? "매출" : "클릭"}">${e.lead ? `${Number(b.leads) || 0}건 → ${Number(x.leads) || 0}건` : prof ? `${M.won(b.sales)} → ${M.won(x.sales)}` : `${Number(b.clk) || 0} → ${Number(x.clk) || 0}`}</td>
      <td data-l="${prof ? "실제 이익 변화" : "광고비 차이"}">${known ? signed(e.gain) : "-"}</td>
      <td class="ads-l"><span class="ads-v ${(!e.luck && EFF_CLASS[e.verdict]) || "v-wait"}">${esc(e.verdict || "")}${e.luck ? "?" : ""}</span><span class="ads-sub2">${e.luck ? "차이가 작아 우연일 수 있음 · " : ""}앞뒤 ${Number(e.days) || 0}일씩${Number(e.halted) > 0 ? ` · 쉰 ${Number(e.halted)}일 빼고` : ""}</span>${undoBtn(e)}</td></tr>`;
  }).join("");
  const head = `변경 ${ec.measured}건 중 좋아짐 ${ec.better}건${ec.worse ? ` · 나빠짐 ${ec.worse}건` : ""}${ec.luck ? ` · 우연일 수 있음 ${ec.luck}건` : ""}${ec.gain != null && known ? ` · ${prof ? "실제 이익" : "아낀 광고비"} ${signed(ec.gain)}` : ""}`;
  return `<h3 class="ads-h3">적용 효과 <span class="badge badge-muted">${esc(head)}</span></h3>
    <div class="table-scroll"><table class="ads-table ads-stack"><thead><tr><th>바꾼 것</th><th class="ads-l">대상</th><th>광고비 전 → 후</th><th>${col} 전 → 후</th><th>${prof ? "실제 이익 변화" : "광고비 차이"}</th><th class="ads-l">판정</th></tr></thead>
    <tbody>${rows}</tbody></table></div>
    <p class="ads-small ads-muted">바꾼 날을 빼고 그 앞뒤를 같은 날수(최대 14일)로 견줍니다. 7일이 안 된 변경은 아직 재지 않습니다. 광고가 3일 넘게 통째로 멈춘 날은 뺍니다.
      ${prof ? `실제 이익 = 매출 × 마진율 - 광고비.${some ? " 상담 신청은 신청 1건 가치를 매출로 칩니다." : ""}` : "구매가 잡히지 않는 계정이라 클릭 1번당 광고비로 판정합니다."} 경쟁 · 계절 · 다른 변경이 섞일 수 있어 참고용입니다. 나빠진 변경은 옆의 되돌리기로 원래대로 돌릴 수 있습니다.</p>`;
}

// 전문가 진단: 왜 그런지 · 무엇부터 할지 · 어디서 누구에게 팔렸는지 (revate metaads/diagnose.py)
const list = (v) => (Array.isArray(v) ? v : []).filter((x) => x && typeof x === "object");
const resultWord = (kind) => (kind === "lead" ? "신청" : "구매");
export function segmentTable(title, rows, kind, note = "") {
  const r = list(rows);
  if (!r.length) return "";
  const w = resultWord(kind);
  return `<table class="ads-table"><thead><tr><th class="ads-l">${esc(title)}</th><th>광고비</th><th>${w}</th><th>1건 비용</th></tr></thead><tbody>${r.map((x) =>
    `<tr><td class="ads-l">${esc(x.name)}</td><td>${M.won(x.cost)}<span class="ads-sub2">${pct(x.share)}</span></td><td>${(Number(x.results) || 0).toLocaleString("ko-KR")}건</td><td>${x.cpr ? M.won(x.cpr) : "-"}</td></tr>`).join("")}</tbody></table>
    ${note ? `<p class="ads-small" style="margin:8px 0 16px">${esc(note)}</p>` : ""}`;
}
// 누른 뒤의 일: 단계마다 몇 명이 남았는지 · 새 소재 성적표 (revate metaads/journey.py)
const pct1 = (v) => `${(Number(v) * 100).toFixed(1).replace(/\.0$/, "")}%`;
function funnelTable(steps) {
  const rows = list(steps);
  if (rows.length < 2) return "";
  return `<details class="ads-diag"><summary>누른 뒤 어디까지 갔나</summary><div class="table-scroll"><table class="ads-table ads-stack"><thead><tr><th class="ads-l">단계</th><th>횟수</th><th>앞 단계에서</th></tr></thead>
    <tbody>${rows.map((x) => `<tr><td class="ads-l">${esc(x.name)}</td><td data-l="횟수">${Number(x.n || 0).toLocaleString("ko-KR")}</td><td data-l="앞 단계에서">${x.rate == null ? "-" : pct1(x.rate)}</td></tr>`).join("")}</tbody></table></div>
    <p class="ads-small ads-muted">최근 28일 구매 광고 기준입니다. 픽셀이 세지 않는 단계는 빠집니다.</p></details>`;
}
const TRIAL = { win: ["badge-ok", "키우기"], lose: ["badge-no", "끄기 검토"], wait: ["badge-muted", "더 보기"] };
function trialTable(v) {
  const rows = list(v).filter((x) => TRIAL[x.state]);
  if (!rows.length) return "";
  return `<h3 class="ads-h3">새 소재 성적표</h3><div class="table-scroll"><table class="ads-table ads-stack"><thead><tr><th class="ads-l">소재</th><th>광고비</th><th>결과</th><th>1건 비용</th><th>기존 소재</th></tr></thead>
    <tbody>${rows.map((x) => `<tr><td class="ads-l">${esc(x.name)} <span class="badge ${TRIAL[x.state][0]}">${TRIAL[x.state][1]}</span><span class="ads-sub2">${esc(x.adset || "")} · ${esc(x.days)}일째</span><span class="ads-sub2">${esc(x.note || "")}</span></td>
      <td data-l="광고비">${M.won(x.cost)}</td><td data-l="${esc(x.word)}">${esc(x.results)}건</td><td data-l="1건 비용">${x.cpr == null ? "-" : M.won(x.cpr)}</td><td data-l="기존 소재 1건">${M.won(x.otherCpr)}</td></tr>`).join("")}</tbody></table></div>
    <p class="ads-small ads-muted">같은 광고세트의 기존 소재와 같은 날끼리 견줬습니다.</p>`;
}
// 소재 성적표: 어떤 모양이 잘되는지, 영상은 어디서 손님을 놓치는지 (revate creatives.py)
const CLIP = { good: "badge-ok", hook: "badge-no", hold: "badge-no", ask: "badge-no" };
const share = (v) => `${(Number(v || 0) * 100).toFixed(1)}%`;
export function creativeTable(c) {
  if (!c || typeof c !== "object") return "";
  const forms = list(c.formats), clips = list(c.videos), lead = c.kind === "lead";
  if (!forms.length && !clips.length) return "";
  const shape = forms.length ? `<table class="ads-table ads-stack"><thead><tr><th class="ads-l">모양</th><th>소재</th><th>광고비</th><th>${lead ? "신청" : "구매"}</th><th>${lead ? "1건 비용" : "광고비당 매출"}</th></tr></thead>
    <tbody>${forms.map((f) => `<tr><td class="ads-l">${esc(f.name)}${c.best && c.best.name === f.name ? ` <span class="badge badge-ok">잘됨</span>` : ""}</td><td data-l="소재">${esc(f.ads)}개</td><td data-l="광고비">${M.won(f.cost)}</td><td data-l="${lead ? "신청" : "구매"}">${esc(f.results)}건</td><td data-l="${lead ? "1건 비용" : "광고비당 매출"}">${lead ? (f.cpr == null ? "-" : M.won(f.cpr)) : `${Number(f.roas || 0).toFixed(2)}배`}</td></tr>`).join("")}</tbody></table>` : "";
  const clip = clips.length ? `<table class="ads-table ads-stack"><thead><tr><th class="ads-l">영상</th><th>멈춰 봄</th><th>끝까지 봄</th><th>누름</th></tr></thead>
    <tbody>${clips.map((x) => `<tr><td class="ads-l">${esc(x.name)}${CLIP[x.state] ? ` <span class="badge ${CLIP[x.state]}">${esc(x.label)}</span>` : ""}<span class="ads-sub2">${esc(x.adset || "")}</span>${x.note ? `<span class="ads-sub2">${esc(x.note)}</span>` : ""}</td><td data-l="멈춰 봄">${share(x.hook)}</td><td data-l="끝까지 봄">${share(x.hold)}</td><td data-l="누름">${share(x.ctr)}</td></tr>`).join("")}</tbody></table>
    <p class="ads-small ads-muted">멈춰 봄: 광고가 보인 횟수 중 3초 넘게 본 비율. 끝까지 봄: 그중 끝까지(긴 영상은 15초) 본 비율. ${c.peers ? "이 계정의 다른 영상과 견줬습니다." : "견줄 영상이 3개가 안 돼 숫자만 보여 줍니다."}</p>` : "";
  return `<details class="ads-diag"><summary>소재 성적표: 어떤 소재가 왜 잘되나</summary><div class="table-scroll">${shape}${clip}</div></details>`;
}
// 요즘 없어진 할 일. 고쳐서인지 저절로인지는 모르므로 없어졌다고만 말함
function goneNote(log) {
  const rows = list(log && log.gone);
  return rows.length ? `<details class="ads-diag"><summary>최근 30일에 없어진 할 일 ${rows.length}건</summary><ul class="ads-small">${rows.slice(0, 10).map((g) => `<li>✅ <b>${esc(g.title)}</b> <span class="ads-muted">${esc(String(g.at).slice(5).replace("-", "/"))} 확인 · ${Number(g.days) || 1}일 동안 있었음</span></li>`).join("")}</ul></details>` : "";
}
export function diagnosisBlock(report, log = null) {
  const d = report && report.diagnosis;
  if (!d || typeof d !== "object") return "";
  const todo = list(d.todo), good = d.good && d.good.title ? d.good : null;
  const seg = segmentTable("보인 자리", d.place, d.kind, d.placeNote) + segmentTable("본 사람", d.people, d.kind, d.peopleNote);
  const flow = funnelTable(d.funnel), tests = trialTable(d.trials), made = creativeTable(d.creative);
  const gone = goneNote(log), age = (x) => { const n = x.type === "format" ? 0 : ageOf(log, x); return n >= 3 ? ` <span class="badge ${n > 7 ? "badge-no" : "badge-muted"}">${n}일째</span>` : ""; };
  if (!todo.length && !good && !seg && !flow && !tests && !made && !gone) return "";
  return `<h3 class="ads-h3">전문가 진단 <span class="badge badge-muted">할 일 ${todo.length}건</span></h3>
    ${good ? `<p class="ads-small"><b>${esc(good.title)}</b> ${esc(good.why)} ${esc(good.how)}</p>` : ""}
    ${todo.length ? `<ol class="ads-print-next">${todo.map((x) => `<li><b>${esc(x.title)}</b>${age(x)}<span class="ads-sub2">${esc(x.why)}</span><span class="ads-sub2">할 일: ${esc(x.how)}</span></li>`).join("")}</ol>`
      : `<p class="ads-small">지금 급하게 고칠 것은 보이지 않습니다.</p>`}${gone}
    ${seg ? `<details class="ads-diag"><summary>어디서 누구에게 팔렸나</summary><div class="table-scroll">${seg}</div><p class="ads-small ads-muted">${SEG_NOTE}</p></details>` : ""}${flow}${tests}${made}`;
}
// 새 소재 문구: 잘된 소재의 사실만 써서 자동 실행이 일주일에 한 번 쓴 것. 사람이 보고 골라 씀 (자동으로 광고가 되지 않음)
export function ideasBlock(a, v) {
  const rows = list(v && v.ideas).filter((x) => x.headline && x.body);
  if (!rows.length) return "";
  const from = (Array.isArray(v.from) ? v.from : []).filter((x) => typeof x === "string").slice(0, 3);
  return `<h3 class="ads-h3">새 소재 문구 <span class="badge badge-muted">${rows.length}개</span></h3>
    <p class="ads-small">${esc(v.why || "")}${from.length ? ` 바탕이 된 소재: ${from.map(esc).join(", ")}.` : ""} 사실이 맞는지 보고 골라 쓰세요.</p>
    <ol class="ads-print-next">${rows.map((x) => `<li><b>${esc(x.headline)}</b>${x.angle ? ` <span class="badge badge-muted">${esc(x.angle)}</span>` : ""}
      <span class="ads-sub2" style="white-space:pre-line">${esc(x.body)}</span>${x.scene ? `<span class="ads-sub2">찍을 것: ${esc(x.scene)}</span>` : ""}
      <button type="button" class="btn btn-ghost btn-xs" data-copy="${esc(`${x.headline}\n\n${x.body}`)}">문구 복사</button>
      <a class="btn btn-ghost btn-xs" href="${HERE}/${esc(a.account_id)}/campaigns?${esc(new URLSearchParams({ headline: x.headline, message: x.body }).toString())}#new-ad">꺼진 광고로 만들기</a></li>`).join("")}</ol>`;
}
// 메타 광고 관리자에 그대로 따라 넣는 설정표. 계획의 예산은 부가세를 더한 값이라, 메타 칸에 넣을 금액은 뺀 값으로 적는다
export const { URL_PARAMS } = L;
export function setupRows(a, s) {
  const lead = s.kind === "lead", best = list(s.best)[0], ideas = list(s.ideas && s.ideas.ideas).length;
  const day = s.budget && Number(s.budget.perDay) > 0 ? Math.round(Number(s.budget.perDay) / (Number(a.vat) ? 1.1 : 1) / 1000) * 1000 : 0;
  return [
    ["캠페인 목표", lead ? "잠재 고객" : "판매", "'트래픽'이나 '참여'를 고르면 누르기만 하는 사람을 찾아옵니다."],
    ["성과 목표", lead ? "잠재 고객 수 늘리기" : "전환수 늘리기, 전환 이벤트는 '구매'", lead ? "" : "'구매'가 목록에 없으면 픽셀부터 달아야 합니다."],
    ["캠페인 · 광고세트", "하나씩만", "여러 개로 나누면 결과가 흩어져 메타가 배우지 못합니다."],
    ["하루 예산", day ? `약 ${M.won(day)}` : "일주일 동안 그대로 둘 수 있는 금액", `${day && Number(a.vat) ? "부가세를 뺀 금액입니다. 메타 화면에는 이 금액을 넣습니다. " : ""}부담되면 줄여도 되지만 자주 바꾸지 마세요.`],
    ["타겟", "지역 · 나이만 정하고 나머지는 자동(어드밴티지+)", "실제로 팔 수 없는 지역만 빼세요. 관심사는 좁히지 않는 편이 낫습니다."],
    ["노출 위치", "자동(어드밴티지+)", ""],
    ["소재", best ? `'${best.name}'${ideas ? `와 아래 새 문구로 만든 것 ${Math.min(ideas, 2)}개` : "와 모양이 다른 것 2개"}` : "서로 다른 것 3개", "사진 · 영상 · 후기처럼 모양이 다르면 좋습니다."],
    ["URL 매개변수", URL_PARAMS, "광고 만들기의 '추적' 칸에 붙여 넣으면 홈페이지 통계에서 어느 광고로 왔는지 보입니다."],
  ];
}
const FIRST_WEEK = [
  ["켜기 전", "휴대폰으로 광고 링크를 눌러 끝까지 주문(신청)해 보고, 픽셀에 잡히는지 봅니다."],
  ["1일째", "광고가 승인됐는지, 돈이 나가기 시작했는지만 봅니다."],
  ["3일째", "누르는 사람은 있는데 페이지 도착이 거의 없으면 홈페이지 속도와 픽셀을 봅니다. 예산과 타겟은 건드리지 않습니다."],
  ["7일째", "이 화면의 진단과 새 소재 성적표를 보고 줄일 것 · 키울 것을 정합니다."],
];
function setupBlock(a, s) {
  const rows = setupRows(a, s), blocked = list(s.checks).some((c) => c.ok === false);
  return `<details class="ads-diag"><summary>메타에 그대로 넣는 설정표</summary>
    ${blocked ? `<p class="honest-line">위 점검에서 ⚠️ 표시가 남아 있습니다. 그것부터 고친 뒤 켜 주세요.</p>` : ""}
    <div class="table-scroll"><table class="ads-table ads-stack ads-left"><thead><tr><th class="ads-l">칸</th><th class="ads-l">넣을 것</th></tr></thead><tbody>${rows.map(([k, v, why]) => `<tr><td class="ads-l"><b>${esc(k)}</b></td>
      <td class="ads-l" style="overflow-wrap:anywhere">${esc(v)}${why ? `<span class="ads-sub2">${esc(why)}</span>` : ""}${v === URL_PARAMS ? ` <button type="button" class="btn btn-ghost btn-xs" data-copy="${esc(v)}">복사</button>` : ""}</td></tr>`).join("")}</tbody></table></div>
    <p class="ads-small"><b>첫 주에 볼 것</b></p><ul class="ads-small">${FIRST_WEEK.map(([d, t]) => `<li><b>${d}</b> ${t}</li>`).join("")}</ul>
    <p class="ads-small ads-muted">메타 화면은 자주 바뀌어 칸 이름이 조금 다를 수 있습니다.</p></details>`;
}
// 다시 시작 계획: 쉬는 계정에서 켜기 전에 고칠 것 → 무엇부터 → 얼마로
export function startBlock(a, s) {
  if (!s) return "";
  const word = s.kind === "lead" ? "신청" : "구매", best = list(s.best), b = s.budget;
  return `<h3 class="ads-h3">다시 시작 계획</h3>
    <ul class="ads-small">${list(s.checks).map((c) => `<li>${c.ok ? "✅" : "⚠️"} <b>${esc(c.title)}</b>${c.how ? ` ${esc(c.how)}` : ""}</li>`).join("")}</ul>
    ${best.length ? `<p class="ads-small"><b>이것부터 켜세요.</b> 지난 1년 동안 ${word} 1건 비용이 가장 낮았던 소재입니다.</p>
      <div class="table-scroll"><table class="ads-table ads-stack"><thead><tr><th class="ads-l">소재</th><th>광고비</th><th>${word}</th><th>1건 비용</th></tr></thead><tbody>${best.map((x) => `<tr><td class="ads-l">${esc(x.name)}<span class="ads-sub2">${esc(x.adset || "")}</span></td>
        <td data-l="광고비">${M.won(x.cost)}</td><td data-l="${word}">${esc(x.results)}건</td><td data-l="1건 비용">${M.won(x.cpr)}</td></tr>`).join("")}</tbody></table></div>`
      : `<p class="ads-small">지난 1년 동안 성과를 말할 만큼 결과가 쌓인 소재가 없습니다. 캠페인 하나, 광고세트 하나에 서로 다른 소재 3개로 작게 시작해 비교하는 것을 권합니다.</p>`}
    ${b && b.perDay ? `<p class="ads-small" style="margin-top:12px"><b>하루 예산 기준: 약 ${M.won(b.perDay)}${Number(a.vat) ? " (부가세 포함)" : ""}.</b> 지난번처럼 1건에 ${M.won(b.cpr)}이 든다면, 메타가 안정되는 데 필요한 일주일 약 50건을 채우는 금액입니다. 부담되면 더 적게 시작해도 되지만 자리 잡는 데 오래 걸립니다. 광고세트는 하나로 모으세요. 지난 숫자로 한 셈이라 같은 결과를 약속하지는 않습니다.</p>` : ""}
    ${setupBlock(a, s)}
    ${ideasBlock(a, s.ideas)}`;
}
const SEG_NOTE = "평균 비용이 비싸다고 그 자리나 나이를 빼는 것은 권하지 않습니다. 메타는 다음 1건이 싸게 나올 곳에 돈을 쓰기 때문에, 평균만 보고 빼면 전체 비용이 오히려 오를 수 있습니다.";

export const reportBlock = (a, report, ...rest) => M.inCurrency(reportHtml(a, report, ...rest), report && report.account && report.account.currency);
function reportHtml(a, report, csrf, done = new Set(), actions = [], sentRec = null, deals = null, log = null) {
  if (!report) return `<p class="empty">아직 리포트가 없습니다. 다음 아침 자동 실행 뒤에 나타납니다.</p>`;
  const t = report.totals || {}, rs = M.resultsOf(report), lo = rs.leadOnly, prof = report.mode === "profit", known = Number(a.margin_confirmed) === 1, held = Number(report.marginHeld) || 0;
  const sets = (report.adsets || []).slice(0, 15).map((s) => `<tr><td class="ads-l">${esc(s.name)}<span class="ads-sub2">${esc(s.campaign || "")}</span></td>
    <td>${M.won(s.cost)}</td><td>${s.isLead && !rs.valued ? `신청 ${Math.round(Number(s.leads) || 0).toLocaleString("ko-KR")}건${s.cpl ? `<span class="ads-sub2">1건 ${M.won(s.cpl)}</span>` : ""}` : prof ? pct(s.realRoas) : "-"}</td><td>${prof && known && (!s.isLead || rs.valued) ? M.won(s.profit) : "-"}</td>
    <td class="ads-l"><span class="ads-v ${VCLASS[s.verdict] || "v-wait"}">${esc(s.verdict || "")}</span>${s.note || s.action ? `<span class="ads-sub2">${esc(s.note || s.action)}</span>` : ""}</td></tr>`).join("");
  // 리포트 요약 줄: 앞의 '- ' 를 떼고 목록으로. 바로 위 칸과 같은 말(광고비 · 남은 돈 · 마진 확인 전)은 두 번 쓰지 않는다
  const comment = (report.comment || []).map((l) => String(l || "").replace(/^\s*[-·•]\s*/, "").trim())
    .filter((l) => l && !(lo && /^최근 \d+일 메타 광고비|^상담 신청/.test(l)) && !/^최근 \d+일 메타 광고비.*누르고 산 매출|^실제로 남은 돈|^마진율을 아직 넣지 않아/.test(l)).map((l) => `<li>${esc(l)}</li>`).join("");
  const tired = (report.fatigue || []).slice(0, 6).map((f) => `<li>${esc(f.name)} <span class="ads-muted">${esc(f.adset || "")}</span></li>`).join("");
  const skip = M.skipped(report);
  return `${alertsBlock(report, "meta", clientName(a), { key: `m${M.digits(a.account_id)}`, csrf, rec: sentRec })}${report.account && report.account.demo ? `<p class="honest-line">연습용 <b>가상 데이터</b> 리포트입니다. 미리보기 · 적용이 되지 않습니다.</p>` : ""}
    <div class="kpi-grid">
      <div class="kpi"><span class="kpi-k">광고비 (${esc((report.period || {}).days || 28)}일)</span><b class="kpi-v">${M.won(t.cost)}</b></div>
      ${lo ? `<div class="kpi"><span class="kpi-k">상담 신청</span><b class="kpi-v">${rs.leads.toLocaleString("ko-KR")}건</b></div>
      <div class="kpi"><span class="kpi-k">신청 1건 비용</span><b class="kpi-v">${rs.cpl ? M.won(rs.cpl) : "-"}</b></div>
      <div class="kpi"><span class="kpi-k">실제 이익</span><b class="kpi-v">${rs.valued && known ? M.won(t.profit) : "상담 가치 확인 전"}</b></div>` : `<div class="kpi"><span class="kpi-k">인정 매출 (누르고 산 것)</span><b class="kpi-v">${prof ? M.won(t.sales) : "-"}</b></div>
      <div class="kpi"><span class="kpi-k">실제 ROAS · 메타 화면 ${prof ? pct(t.metaRoas) : "-"}</span><b class="kpi-v">${prof ? pct(t.realRoas) : "-"}</b></div>
      <div class="kpi"><span class="kpi-k">실제 이익</span><b class="kpi-v">${!prof ? "-" : known ? M.won(t.profit) : "마진 확인 전"}</b></div>`}
    </div>
    ${lo ? (rs.leads ? (rs.valued ? "" : `<p class="honest-line">상담 1건이 얼마의 매출이 되는지 몰라 <b>신청 1건 비용끼리만</b> 견줍니다. 아래 '계정 설정'에 상담 1건 가치를 넣으면 남는 돈까지 봅니다.</p>`)
      : `<p class="honest-line">아직 잡힌 신청이 없습니다. 막 시작했다면 며칠 지켜봐 주세요. 사흘 넘게 0건이면 <a href="/super/track?meta=${esc(a.account_id)}">구매 추적 점검표</a>로 신청이 잡히는지 확인해 주세요.</p>`) : prof ? "" : `<p class="honest-line">구매가 잡히지 않아 클릭 효율로만 판단했습니다. <a href="/super/track?meta=${esc(a.account_id)}">구매 추적 점검표</a>에서 픽셀을 확인해 주세요.</p>`}
    ${prof && !known && !lo ? `<p class="honest-line">마진율을 아직 넣지 않아 <b>마진율이 15%든 60%든 결론이 같은 제안만</b> 보여 줍니다.${held ? ` 미뤄 둔 판단이 ${held}건 있습니다.` : ""} 아래 '계정 설정'에 마진율을 넣으면 다음 분석부터 모두 나옵니다.</p>` : ""}
    ${comment ? `<ul class="ads-comment ads-comment-list">${comment}</ul>` : ""}
    ${dealsBlock(a, report, deals, csrf)}
    ${insightsBlock(report.insights)}
    ${diagnosisBlock(report, log)}
    ${ideasBlock(a, report.ideas)}
    <h3 class="ads-h3">적용하면 바뀔 것 <span class="badge badge-muted">${M.planItems(report).length}건</span></h3>
    ${planRows(a, report, csrf, done, deals)}
    ${effectsBlock(a, report, actions, csrf)}
    ${skip.length ? `<details class="ads-diag"><summary>이번에 건너뛴 것 ${skip.length}건</summary><ul class="ads-small">${skip.map((x) => `<li>${esc(x.name)}: ${esc(x.skip)}</li>`).join("")}</ul></details>` : ""}
    ${tired ? `<details class="ads-diag"><summary>지친 소재 (새 소재로 바꿀 때)</summary><ul class="ads-small">${tired}</ul></details>` : ""}
    ${sets ? `<details class="ads-diag"><summary>광고세트 판정</summary><div class="table-scroll"><table class="ads-table"><thead><tr><th class="ads-l">광고세트</th><th>광고비</th><th>${lo && !rs.valued ? "결과" : "실제 ROAS"}</th><th>실제 이익</th><th class="ads-l">판정</th></tr></thead><tbody>${sets}</tbody></table></div></details>` : ""}
    <p class="ads-small ads-muted">리포트 ${esc(stamp(report.generatedAt))} · ${esc((report.period || {}).since || "")} ~ ${esc((report.period || {}).until || "")}</p>`;
}

// 계약까지 본 성적: 메타의 광고비와 상담 DB 의 계약을 소재마다 나란히
export function dealsBlock(a, report, st, csrf) {
  if (!st) return "";
  const t = st.total, per = (cost, n) => (n ? M.won(cost / n) : "-"), done = (x) => x.n - x.fresh;
  const head = `<h3 class="ads-h3" id="deal-${esc(a.account_id)}">계약까지 본 성적 <span class="badge badge-muted">${esc(st.site)}</span></h3>`;
  if (!t.n) return `${head}<p class="ads-small">아직 광고로 들어온 신청이 상담 DB 에 없습니다. 광고의 'URL 매개변수' 칸에 아래 값을 붙였는지 확인해 주세요.</p>
    <p class="ads-small" style="overflow-wrap:anywhere"><code>${esc(URL_PARAMS)}</code> <button type="button" class="btn btn-ghost btn-xs" data-copy="${esc(URL_PARAMS)}">복사</button></p>`;
  const mark = (x) => x.contract ? "" : !x.n ? `<span class="ads-muted">신청 없음</span>` : done(x) >= C.MIN_DONE ? `<span class="badge badge-no">계약 없음, 점검</span>` : `<span class="ads-muted">더 보기</span>`;
  const rows = st.ads.slice(0, 20).map((x) => `<tr><td class="ads-l">${esc(x.name)}<span class="ads-sub2">${esc(x.campaign)}</span></td>
    <td data-l="광고비">${M.won(x.cost)}</td><td data-l="신청">${x.n28}건</td><td data-l="계약">${x.contract28}건</td><td data-l="계약 1건 비용">${per(x.cost, x.contract28)}</td>
    <td data-l="90일 계약">${x.contract} / ${x.n}건 ${mark(x)}</td></tr>`).join("");
  const o = st.other, late = st.ripe.fresh * 2 > st.ripe.n;
  const value = Number(a.lead_value) || 0, off = st.leadValue && Math.abs(st.leadValue - value) > st.leadValue * 0.2;
  const tip = late ? `<p class="honest-line">들어온 지 2주가 넘은 신청 ${st.ripe.n}건 중 ${st.ripe.fresh}건이 아직 '신규'입니다. 상담 DB 에서 상태를 바꿔 주셔야 계약 숫자가 맞습니다.</p>`
    : !st.value ? `<p class="ads-small">아래 계정 설정에 <b>계약 1건 매출</b>을 넣으면, 상담 1건이 얼마의 가치인지 실제 계약률로 셈해 드립니다.</p>`
    : !st.enough ? `<p class="ads-small ads-muted">상담 1건 가치는 ${C.RIPE_DAYS}일 넘은 신청 ${C.VALUE_LEADS}건, 계약 ${C.VALUE_CONTRACTS}건이 모이면 셈해 드립니다 (지금 ${st.ripe.n}건, 계약 ${st.ripe.contract}건).</p>`
    : off ? `<form method="post" action="${HERE}/${esc(a.account_id)}/leadvalue" class="ads-row">${hidden(csrf)}<p class="ads-small">실제 계약률로 셈한 <b>상담 1건 가치는 ${M.won(st.leadValue)}</b>입니다 (신청 ${st.ripe.n}건 중 계약 ${st.ripe.contract}건 × ${M.won(st.value)}). 지금 설정은 ${value ? M.won(value) : "비어 있음"}.</p>
        <button class="btn btn-primary btn-sm">이 값으로 판단하기</button></form>` : "";
  const wait = t.wait ? `<p class="honest-line"><b>이틀 넘게 연락 전인 신청이 ${t.wait}건 있습니다.</b> 빨리 연락할수록 계약이 잘 됩니다.</p>` : "";
  return `${head}<div class="kpi-grid">
      <div class="kpi"><span class="kpi-k">상담 광고비</span><b class="kpi-v">${M.won(t.cost)}</b></div>
      <div class="kpi"><span class="kpi-k">신청 (상담 DB)</span><b class="kpi-v">${t.n28}건</b></div>
      <div class="kpi"><span class="kpi-k">계약</span><b class="kpi-v">${t.contract28}건</b></div>
      <div class="kpi"><span class="kpi-k">계약 1건 비용</span><b class="kpi-v">${per(t.cost, t.contract28)}</b></div>
    </div>${wait}${tip}
    ${rows ? `<details class="ads-diag"><summary>소재마다 보기</summary><div class="table-scroll"><table class="ads-table ads-stack"><thead><tr><th class="ads-l">소재</th><th>광고비</th><th>신청</th><th>계약</th><th>계약 1건 비용</th><th>90일 계약</th></tr></thead><tbody>${rows}</tbody></table></div>
      ${o.n ? `<p class="ads-small ads-muted">지금 나가지 않거나 어느 소재인지 알 수 없는 신청이 90일 동안 ${o.n}건(계약 ${o.contract}건) 더 있습니다.</p>` : ""}</details>` : ""}
    <p class="ads-small ads-muted">광고비 · 신청 · 계약은 리포트와 같은 기간에 들어온 것입니다. 계약은 늦게 나오므로 더 늘 수 있고, 계약이 몇 건뿐이면 1건 비용은 참고만 하세요. 상담 광고비는 신청을 받는 광고(같은 캠페인 포함)만 더한 것입니다.</p>`;
}
// 이번 달 예산: 얼마 썼고, 지금 속도면 말일에 어떻게 되는지
const PACE = { over: ["badge-no", "다 씀"], fast: ["badge-no", "넘길 속도"], slow: ["badge-muted", "남을 속도"], ok: ["badge-ok", "알맞은 속도"] };
export function paceBlock(budget, p) {
  if (!p) return `<p class="ads-small"><b>이번 달 예산 ${esc(M.won(budget))}</b> <span class="ads-muted">낮 시간(10시~22시) 점검 때 얼마나 썼는지 채워집니다. 광고를 쉬는 계정은 채우지 않습니다.</span></p>`;
  const money = moneyOf(p.currency || "KRW"), pct = Math.round((p.spent / p.budget) * 100);
  const say = p.state === "over" ? "예산을 다 썼습니다. 광고를 멈출지 예산을 늘릴지 고객사와 정해 주세요."
    : p.off ? "오늘은 나간 광고비가 없어, 이대로면 더 쓰지 않습니다."
    : `지금 속도면 말일까지 <b>${esc(money(p.forecast))}</b>쯤 씁니다.${p.state === "fast" ? ` 하루 <b>${esc(money(p.perDay))}</b>쯤으로 낮추면 맞습니다 (요즘 하루 ${esc(money(p.daily))}).`
      : p.state === "slow" ? ` 다 쓰려면 하루 ${esc(money(p.perDay))}쯤입니다 (요즘 하루 ${esc(money(p.daily))}). 이익이 나는 광고가 있을 때만 올려 주세요. 남기는 것이 나을 때도 있습니다.` : ""}`;
  return `<div class="ads-small"><b>이번 달 예산</b> ${esc(money(p.spent))} / ${esc(money(p.budget))} (${pct}%) <span class="badge ${(PACE[p.state] || PACE.ok)[0]}">${(PACE[p.state] || PACE.ok)[1]}</span>
    <div class="progress" style="margin:6px 0"><span style="width:${Math.min(100, Math.max(0, pct))}%"></span></div>
    <span class="ads-muted">한 달 ${p.days}일 중 ${p.day}일째.</span> ${say}</div>`;
}
// 메타에서 바뀐 것 (최근 7일): 콘솔 밖에서 손댄 것까지. 바꾼 사람 이름은 남기지 않음
export function changesBlock(st, now = Date.now()) {
  if (!st) return "";
  const rows = st.items.filter((x) => now - Date.parse(x.at) < 7 * 86400000), hand = rows.filter((x) => !x.console && x.type !== "pay" && x.type !== "review").length, busy = restless(rows);
  return `<details class="ads-diag"><summary>최근 7일 동안 메타에서 바뀐 것 <span class="badge badge-muted">${rows.length}건${rows.length ? ` · 메타에서 직접 ${hand}건` : ""}</span></summary>
    ${busy.length ? `<p class="ads-small"><b>자주 손댄 광고세트:</b> ${busy.slice(0, 3).map((x) => `${esc(x.name)} ${x.n}번`).join(", ")}. 크게 바꿀 때마다 메타가 다시 배우기 시작해 성과가 흔들릴 수 있습니다. 한 번 바꾸면 일주일쯤 지켜봐 주세요.</p>` : ""}
    ${rows.length ? `<ul class="ads-small">${rows.slice(0, 20).map((x) => `<li>${esc(changeLine(x, "Asia/Seoul", now))} <span class="ads-muted">${x.type === "pay" || x.type === "review" ? "" : x.console ? "(콘솔에서)" : "(메타에서 직접)"}</span></li>`).join("")}</ul>${rows.length > 20 ? `<p class="ads-small ads-muted">앞의 20건만 보입니다.</p>` : ""}` : `<p class="ads-small ads-muted">바뀐 것이 없습니다.</p>`}
    <p class="ads-small ads-muted">${esc(kstStamp(st.at, { year: false }))} 확인. 메타에서 직접 바꾼 광고는 7일 동안 자동 운영이 건드리지 않습니다.</p></details>`;
}
// 광고 링크 점검: 없는 페이지로 보내는 광고 · 광고 번호를 안 붙인 광고
export function linksBlock(a, st, csrf) {
  const btn = `<form method="post" action="${HERE}/${esc(a.account_id)}/links" class="inline-form">${hidden(csrf)}<button class="btn btn-ghost btn-sm">지금 점검</button></form>`;
  const dead = st ? st.bad.filter((x) => x.type === "dead") : [], tag = st ? st.bad.filter((x) => x.type === "tag") : [], n = dead.length + tag.length;
  const names = (rows, at) => `<ul class="ads-small">${rows.slice(0, 20).map((x) => `<li><b>${esc(x.name)}</b>${at ? ` <span class="ads-muted" style="overflow-wrap:anywhere">${esc(x.at)}</span>` : ""}</li>`).join("")}</ul>`;
  return `<details class="ads-diag"${n ? " open" : ""}><summary>광고 링크 점검 <span class="badge ${!st ? "badge-muted" : n ? "badge-no" : "badge-ok"}">${!st ? "아직 안 함" : n ? `확인할 광고 ${n}개` : "문제 없음"}</span></summary>
    ${dead.length ? `<p class="ads-small" style="margin-top:12px"><b>누르면 없는 페이지가 나오는 광고 ${dead.length}개.</b> 광고비가 그대로 버려집니다. 주소를 고치거나 광고를 꺼 주세요.</p>${names(dead, true)}` : ""}
    ${tag.length ? `<p class="ads-small" style="margin-top:12px"><b>광고 번호가 붙지 않은 광고 ${tag.length}개.</b> 신청은 들어오지만 어느 광고가 계약을 만들었는지 정확히 알 수 없습니다. 메타 광고 관리자에서 'URL 매개변수' 칸에 아래 값을 붙여 주세요.</p>${names(tag, false)}
      <p class="ads-small" style="overflow-wrap:anywhere;margin:8px 0"><code>${esc(URL_PARAMS)}</code> <button type="button" class="btn btn-ghost btn-xs" data-copy="${esc(URL_PARAMS)}">복사</button></p>
      <p class="ads-small ads-muted" style="margin:8px 0">돌고 있는 광고를 고치면 메타가 다시 검토하고 학습을 새로 시작할 수 있습니다. 잘되고 있는 광고는 그대로 두고 새 광고부터 붙여도 됩니다.</p>` : ""}
    <p class="ads-small ads-muted" style="margin:8px 0">${st ? `${esc(kstStamp(st.at, { year: false }))}에 켜져 있는 광고 ${Number(st.ads) || 0}개${st.more ? "(앞의 200개)" : ""} 중 홈페이지로 보내는 ${Number(st.linked) || 0}개를 봤습니다. ` : ""}매일 아침 읽기만 해서 확인합니다. 이미 올린 게시물을 광고한 것과 메타 신청서 광고는 주소를 알 수 없어 빠집니다.</p>${btn}</details>`;
}
// 켜기 전 페이지 점검: 쉬는 계정에서, 다시 켜면 손님이 도착할 페이지
export function pageBlock(a, st, csrf) {
  const n = st ? st.pages.reduce((k, p) => k + list(p.found).length, 0) : 0, bad = R.badCount(st), none = st && !st.pages.length;
  return `<h3 class="ads-h3">켜기 전 페이지 점검 <span class="badge ${!st || none ? "badge-muted" : n ? "badge-no" : "badge-ok"}">${!st ? "아직 안 함" : none ? "볼 페이지 없음" : bad ? `고칠 것 ${bad}개` : n ? `확인할 것 ${n}개` : "문제 없음"}</span></h3>
    ${(st ? st.pages : []).map((p) => `<p class="ads-small" style="overflow-wrap:anywhere;margin:12px 0 4px"><b>${esc(p.url)}</b><br><span class="ads-muted">${esc(list(p.ads).join(", "))}</span></p>
      <ul class="ads-small">${list(p.found).length ? p.found.map((x) => `<li>${x.level === "bad" ? "⚠️" : "🔎"} <b>${esc(x.title)}</b> ${esc(x.how)}</li>`).join("") : "<li>✅ 페이지가 열리고 메타 픽셀도 맞게 있습니다.</li>"}</ul>`).join("")}
    ${none ? `<p class="ads-small">지난 광고에서 홈페이지 주소를 찾지 못했습니다. 이미 올린 게시물을 광고했거나 메타 신청서로 받은 광고일 수 있습니다.</p>` : ""}
    <p class="ads-small ads-muted" style="margin:8px 0">${st ? `${esc(kstStamp(st.at, { year: false }))}에 봤습니다${st.more ? " (앞의 3개 페이지)" : ""}. ` : "광고를 다시 켜면 손님이 도착할 페이지를 미리 열어 봅니다. "}쉬는 동안 일주일에 한 번 읽기만 해서 확인합니다. 구매 · 신청이 실제로 잡히는지는 한 번 직접 해 보셔야 압니다.</p>
    <form method="post" action="${HERE}/${esc(a.account_id)}/pages" class="inline-form">${hidden(csrf)}<button class="btn btn-ghost btn-sm">지금 페이지 점검</button></form>`;
}
export async function superMetaPageCheck(ctx) {
  const a = await M.getAccount(ctx.db, ctx.params.id);
  if (!a) return back(HERE, "없는 계정입니다.", true);
  const at = `${HERE}#m-${a.account_id}`;
  try {
    const st = await R.checkReady(await envOf(ctx), ctx.db, a, await M.getStart(ctx.db, a.account_id), { fetchImpl: ctx.fetchImpl }), n = st.pages.reduce((k, p) => k + p.found.length, 0);
    return back(at, !st.pages.length ? "지난 광고에서 홈페이지 주소를 찾지 못했습니다." : n ? `켜기 전에 볼 것이 ${n}개 있습니다.` : `페이지 ${st.pages.length}개에 문제가 없습니다.`);
  } catch (e) { return back(at, M.hintOf(e), true); }
}
export async function superMetaLinks(ctx) {
  const a = await M.getAccount(ctx.db, ctx.params.id);
  if (!a) return back(HERE, "없는 계정입니다.", true);
  const at = `${HERE}#m-${a.account_id}`;
  try {
    const st = await L.checkLinks(await envOf(ctx), ctx.db, a, { fetchImpl: ctx.fetchImpl });
    return back(at, !st.ads ? "지금 켜져 있는 광고가 없습니다." : st.bad.length ? `확인할 광고가 ${st.bad.length}개 있습니다.` : `켜져 있는 광고 ${st.ads}개의 링크에 문제가 없습니다.`);
  } catch (e) { return back(at, M.hintOf(e), true); }
}
export async function superMetaLeadValue(ctx) {
  const a = await M.getAccount(ctx.db, ctx.params.id);
  if (!a) return back(HERE, "없는 계정입니다.", true);
  const at = `${HERE}#m-${a.account_id}`;
  const st = await C.contractStats(ctx.db, a, await M.getReport(ctx.db, a.account_id));
  if (!st || !st.leadValue) return back(at, "아직 셈할 만큼 신청과 계약이 모이지 않았습니다.", true);
  await D.run(ctx.db, "UPDATE meta_accounts SET lead_value=?, updated_at=datetime('now') WHERE account_id=?", st.leadValue, a.account_id);
  await audit(ctx, "meta.account", `상담 1건 가치를 계약률로 바꿈 act_${a.account_id}`);
  return back(at, `상담 1건 가치를 ${M.won(st.leadValue)}으로 바꿨습니다. 다음 아침 분석부터 이 값으로 판단합니다.`);
}

// 자동 관리 준비 상태: 무엇이 갖춰졌고 무엇이 남았는지. 켜 두었는데 막힌 것이 있으면 펼쳐서 보임
export function readyBlock(a, steps) {
  if (!a.managed) return "";
  const left = steps.filter((s) => s.ok !== true).length;
  return `<details class="ads-diag"${Number(a.auto_level) && left ? " open" : ""}><summary>자동 관리 준비 <span class="badge ${left ? "badge-muted" : "badge-ok"}">${left ? `${steps.length}개 중 ${steps.length - left}개` : "모두 됨"}</span></summary>
    <ul class="ads-small">${steps.map((s) => `<li>${s.ok === true ? "✅" : s.ok === false ? "⬜" : "❔"} <b>${esc(s.title)}</b>${s.how ? ` ${esc(s.how)}` : ""}</li>`).join("")}</ul>
    <p class="ads-small ads-muted">다 갖춰지면 매일 아침 손해 나는 광고를 줄이거나 끕니다. '예산 옮기기까지'를 고르면 첫 주 뒤부터 줄인 금액 안에서 잘되는 광고에 더 쓰고, 늘린 뒤 이익이 줄었으면 스스로 되돌립니다. 새 광고 만들기와 문구 바꾸기는 언제나 사람이 정합니다.</p></details>`;
}
// 자동 운영: 오늘 스스로 바꾼 것 · 안 바꾼 것과 그 이유
export function autoBlock(a, st) {
  const lv = Number(a.auto_level) || 0;
  if (!lv) return "";
  const body = !st ? `<p class="ads-small">다음 아침 분석부터 스스로 바꿉니다.</p>`
    : st.stop ? `<p class="honest-line">이번에는 쉬었습니다: ${esc(st.stop)}</p>`
    : `${(st.done || []).length ? `<ul class="ads-small">${st.done.map((t) => `<li>${esc(t)}</li>`).join("")}</ul>` : `<p class="ads-small">이번에는 스스로 바꾼 것이 없습니다.</p>`}
      ${(st.held || []).length ? `<details class="ads-diag"><summary>바꾸지 않고 남겨 둔 것 ${st.held.length}건</summary><ul class="ads-small">${st.held.map((h) => `<li>${esc(h.name)}: ${esc(h.why)}</li>`).join("")}</ul></details>` : ""}`;
  return `<h3 class="ads-h3">자동 운영 <span class="badge badge-ok">${esc(M.AUTO_LEVELS[lv] || "")}</span>${st ? ` <span class="badge badge-muted">${esc(stamp(st.at))}</span>` : ""}</h3>${body}`;
}

export async function superMetaRun(ctx) {
  const { runMedia } = await import("./adsKick.js");
  const r = await runMedia(ctx.env, "meta", ctx.user.name);
  if (r.ok) await audit(ctx, "메타광고지금분석", "");
  const soon = r.ok ? M.expiryWarning(await M.tokenExpiry(await envOf(ctx), { fetchImpl: ctx.fetchImpl })) : "";       // 몇 시간짜리 토큰을 넣었으면 바로 알게
  return back(HERE, `${r.text}${soon ? ` ${soon}` : ""}`, !r.ok);
}

// 접근 권한이 풀린 계정: 우리 쪽 배정부터 보고, 아니면 고객에게 물어볼 문구
const CUT_K = "메타 연결 확인";
export function cutAsk(name) {
  return `[유어팀 광고 리포트] ${callName(name, "담당자님")}, 메타(인스타그램 · 페이스북) 광고 계정에 저희가 들어갈 수 없게 되어 매일 하던 분석이 멈췄습니다. 광고 자체를 저희가 끄거나 바꾼 것은 아닙니다.\n\n혹시 메타 비즈니스 설정에서 유어팀 연결을 끊으셨거나 광고 계정을 바꾸셨나요?\n\n계속 봐 드려도 괜찮으시면 답장 주세요. 다시 연결하는 방법을 안내해 드리겠습니다. 일부러 끊으신 거라면 그렇다고만 알려 주셔도 됩니다.\n\n카카오톡 채팅: ${KAKAO_CHAT}`;
}
function cutBlock(a, cut, csrf, sent) {
  if (!cut || !a.managed) return "";
  const key = `m${M.digits(a.account_id)}`;
  return `<div class="ads-alerts" role="alert"><div class="ads-alert"><b>메타 접근 권한이 풀려 분석이 멈췄습니다</b>
    <p>${esc(kstStamp(cut.at, { year: false }))}에 확인했습니다. 메타 비즈니스 설정에서 우리 시스템 사용자에게 이 광고 계정이 배정되어 있는지 먼저 보세요. 배정이 그대로면 광고주가 연결을 끊은 것일 수 있습니다. 아래 숫자는 끊기기 전 것입니다. 고친 뒤 위의 '연결 확인'을 누르면 이 안내가 사라집니다.</p>
    ${sentLine(sent, key, CUT_K, false)}<button type="button" class="btn btn-ghost btn-xs" ${sentAttrs(key, CUT_K, csrf)} data-copy="${esc(cutAsk(clientName(a)))}">고객에게 물어볼 문구 복사</button></div></div>`;
}

export async function superMeta(ctx) {
  const { db, user, csrf, query } = ctx;
  const env = await envOf(ctx);
  const [accounts, orgs] = await Promise.all([M.listAccounts(db), C.leadOrgs(db)]);
  const missing = M.missingKeys(env);
  const blocks = [];
  let anyReport = false;
  const { AUTOPILOT_PAUSE_KEY } = await import("./ads.js");
  const [write, paused] = await Promise.all([M.writeState(db), D.getSetting(db, AUTOPILOT_PAUSE_KEY).then((v) => v === "1")]);
  const [cuts, rests, sent, share, origin] = await Promise.all([M.metaCuts(db), restMap(db), sentMap(db), shareState(db), ctx.url ? publicOrigin(ctx).catch(() => "") : ""]), fails = await F.mediaFails(db);
  const pulse = await pulseState(db), begun = new Set((pulse ? pulse.items : []).filter((x) => x.type === "start").map((x) => String(x.id)));
  for (const a of accounts) {
    const [idle, start, report, actions, auto, months] = await Promise.all([M.idleAt(db, a.account_id), M.getStart(db, a.account_id), M.getReport(db, a.account_id).then((r) => quietReport(rests, `m${M.digits(a.account_id)}`, r)), M.listActions(db, a.account_id), M.autoState(db, a.account_id), M.listMonths(db, a.account_id)]);
    if (report) anyReport = true;
    const done = new Set(actions.filter((x) => !x.undone_at).map((x) => x.proposal_id));
    const [mb, mp, ch] = await Promise.all([getBudget(db, a.account_id), getPace(db, a.account_id), changesState(db, a.account_id)]);
    a.month_budget = mb;
    const [deals, links] = await Promise.all([C.contractStats(db, a, report), L.linksState(db, a.account_id)]);
    blocks.push(`<section class="panel" id="m-${esc(a.account_id)}">
      <div class="ads-row"><h2 class="panel-title">${esc(a.name || a.account_id)} <span class="badge badge-muted">act_${esc(a.account_id)}</span>${a.managed ? "" : ` <span class="badge badge-muted">분석 꺼짐</span>`}${idle && a.managed ? (begun.has(String(a.account_id)) ? ` <span class="badge badge-ok">광고 시작함</span>` : ` <span class="badge badge-muted">광고 쉬는 중</span>`) : ""}</h2></div>
      ${idle && a.managed ? begun.has(String(a.account_id)) ? `<p class="ads-small">쉬던 광고가 시작됐습니다. 다음 아침부터 분석하고, 첫 주에는 낮에도 도착과 결과가 잡히는지 봅니다.</p>` : `<p class="ads-small">${esc(kstStamp(idle, { year: false }))}에 확인했습니다. 최근 28일 동안 나간 광고가 없어 분석할 숫자가 없습니다. 고장이 아니며, 광고를 시작하면 그날 낮에 알려 드리고, 다음 아침부터 분석합니다.</p>${startBlock(a, start)}${missing.length ? "" : pageBlock(a, await R.readyState(db, a.account_id), csrf)}` : ""}
      ${cutBlock(a, cuts[M.digits(a.account_id)], csrf, sent[`m${M.digits(a.account_id)}`]) || (a.managed ? F.mediaFailNote("m", fails[`m${M.digits(a.account_id)}`]) : "")}
      ${mb && a.managed ? paceBlock(mb, mp) : ""}
      ${readyBlock(a, M.autoReady(a, { idle, report, write, paused }))}
      ${autoBlock(a, auto)}
      ${idle && a.managed && !report ? "" : reportBlock(a, report, csrf, done, actions, sent[`m${M.digits(a.account_id)}`], deals, await todoLog(db, a.account_id))}
      ${a.managed && !idle && !missing.length ? linksBlock(a, links, csrf) : ""}
      ${a.managed && !idle ? changesBlock(ch) : ""}
      ${historyRows(a, actions, csrf)}
      ${shareLine(share, a, origin, csrf, "meta")}
      <p class="ads-small"><b>월간 보고서</b> ${months.length ? months.slice(0, 6).map((m) => `<a class="btn btn-ghost btn-sm" href="${HERE}/${esc(a.account_id)}/month/${esc(m)}" target="_blank" rel="noopener">${Number(m.slice(0, 4))}년 ${Number(m.slice(5))}월</a>`).join(" ")
        : `<span class="ads-muted">다음 아침 분석 때 지난달 것을 만듭니다 (지난달에 광고를 한 계정만).</span>`}</p>
      <p class="ads-small"><a class="btn btn-ghost btn-sm" href="${HERE}/${esc(a.account_id)}/campaigns">캠페인 목록 · 꺼진 캠페인 만들기</a></p>
      <details class="ads-diag"><summary>계정 설정</summary>${settingsForm(a, csrf, orgs)}
        <form method="post" action="${HERE}/account/${esc(a.account_id)}/delete" class="inline-form" data-confirm="이 메타 계정을 목록에서 뺄까요? 리포트도 지웁니다 (바꾼 기록은 남김).">${hidden(csrf)}<button class="btn btn-ghost btn-xs">목록에서 빼기</button></form></details>
    </section>`);
  }
  const have = new Set(accounts.filter((a) => a.managed).map((a) => String(a.account_id)));
  const nowBad = pulse ? pulse.items.filter((x) => !x.id || have.has(String(x.id))) : [];
  const pulseBox = nowBad.length ? `<section class="panel ads-alarm" role="alert"><h2 class="panel-title">지금 확인해 주세요 <span class="badge badge-muted">${esc(kstStamp(pulse.at, { year: false }))} 점검</span></h2>
      ${nowBad.map((x) => `<p class="ads-small">${x.name ? `<b>${esc(x.name)}</b> ` : ""}${esc(x.text)}</p>`).join("")}</section>` : "";
  let watch = null;
  try { watch = JSON.parse((await D.getSetting(db, M.META_WATCH_KEY)) || "null"); } catch {}
  const alarm = watch && Array.isArray(watch.problems) && watch.problems.length && Date.now() - Date.parse(watch.at || "") < 2 * 86400000
    ? `<section class="panel ads-alarm" role="alert"><h2 class="panel-title">확인이 필요합니다 <span class="badge badge-muted">${esc(kstStamp(watch.at, { year: false }))} 점검</span></h2>
      ${watch.problems.map((p) => `<p class="ads-small">${esc(p)}</p>`).join("")}</section>` : "";
  // 토큰으로 볼 수 있는데 아직 등록하지 않은 계정: 매일 아침 자동 실행이 알려 준 목록에서 골라 한 번에 추가
  const { found, skipped } = await splitFound(db, "m", await M.foundAccounts(db, new Set(accounts.map((a) => a.account_id)))), skippedHtml = skippedList(skipped, `${HERE}/found`, csrf);
  const foundPanel = found.length ? `<section class="panel" id="meta-found"><h2 class="panel-title">아직 추가하지 않은 광고 계정 <span class="badge badge-wait">${found.length}곳</span></h2>
    <p class="panel-hint">우리 메타 토큰으로 볼 수 있는 광고 계정입니다. 고르면 바로 분석을 시작하고, 그다음부터는 매일 아침 봅니다. 마진율은 모르면 비워 두세요.</p>
    ${found.every((c) => c.active === false) ? `<p class="ads-small"><b>지금 광고 중인 계정은 없습니다.</b> 추가해도 광고를 시작하기 전에는 분석할 숫자가 없습니다. 고객 계정은 아래 <a href="#meta-invite">고객 광고 계정 넘겨받기</a>로 받으세요.</p>` : ""}
    <form method="post" action="${HERE}/found">${hidden(csrf)}
      <ul class="ads-todo">${found.map((c) => `<li><label class="ads-check"><input type="checkbox" name="id" value="${esc(c.id)}" /> <span><b>${esc(c.name || "이름 없는 계정")}</b>${c.active === true ? ` <span class="badge badge-ok">광고 중</span>` : c.active === false ? ` <span class="badge badge-muted">최근 28일 광고 없음</span>` : ""}<span class="ads-sub2">act_${esc(c.id)}${c.currency && c.currency !== "KRW" ? ` · ${esc(c.currency)}` : ""}${c.access === "client" ? " · 고객사가 넘겨줌" : ""}</span></span></label>
        <label class="ads-small" style="margin-left:auto">마진율 % <input type="number" name="margin_${esc(c.id)}" min="1" max="95" step="0.1" placeholder="모름" style="width:84px;padding:8px" /></label></li>`).join("")}</ul>
      <div class="ads-row"><button class="btn btn-primary btn-sm">고른 계정 추가</button>${skipButton}</div></form>${skippedHtml}</section>` : skippedHtml ? `<section class="panel">${skippedHtml}</section>` : "";
  const invitePanel = missing.length ? "" : inviteBlock({ here: HERE, csrf, id: await ourBiz(db), open: !anyReport && !found.some((c) => c.active === true) });
  const prep = [
    [!missing.length, "메타 토큰 넣기", `<a href="/super#s-keys">키와 연결</a>에 <code>META_ACCESS_TOKEN</code>(시스템 사용자 토큰, ads_management 권한)을 넣습니다. 앱 시크릿(<code>META_APP_SECRET</code>)도 넣으면 더 안전합니다.`],
    [accounts.length > 0, "광고 계정 추가", found.length ? "아래 '아직 추가하지 않은 광고 계정'에서 고릅니다. 마진율은 나중에 넣어도 됩니다." : missing.length ? "토큰을 넣으면 볼 수 있는 계정을 불러와 골라서 추가합니다." : `<a href="${HERE}/discover">토큰으로 볼 수 있는 계정 불러오기</a>에서 골라서 추가합니다.`],
    [anyReport, "첫 분석", "계정을 추가하면 바로 시작합니다. 최근 28일에 나간 광고가 있어야 결과가 나옵니다."],
  ];
  const keyPanel = `${pulseBox}${alarm}<section class="panel"><h2 class="panel-title">메타 연결 ${prepBadge(prep)}</h2>
    ${prepList(prep) || `<p class="panel-hint">메타 앱이 아직 '개발' 단계거나 광고 관리 권한 검수 전이면, 앱을 만든 사람이 관리하는 광고 계정만 바뀝니다.</p>`}
    ${missing.length ? "" : `<ul class="nx-acts">${[["check", "연결 확인", "토큰 · 권한 · 계정마다 접근이 되는지 읽기만 해서 알려 줍니다."],
      ["leads", "상담 신청자 보기 (Leads)", "페이지 상담 신청서에 들어온 최근 신청을 읽기만 합니다."], ["alerts", "신청 알림 (Lead alerts)", "새 상담 신청이 들어오면 알려 줍니다."],
      ["clients", "고객사 광고 계정 (Client ad accounts)", "고객사가 맡긴 광고 계정을 봅니다."], ["catalog", "상품 목록 광고 (Catalog ads)", "상품 목록으로 만드는 광고입니다."]]
      .map(([u, t, d]) => `<li><a class="btn btn-ghost btn-sm" href="${HERE}/${u}">${t}</a><span>${d}</span></li>`).join("")}</ul>`}
    ${!missing.length && accounts.some((a) => a.managed) ? await runNowRow(db, "meta", `${HERE}/run`, csrf) : ""}</section>`;
  const addPanel = `<details class="panel panel-fold"${accounts.length || found.length ? "" : " open"}><summary class="panel-title">메타 계정 추가</summary>
    <p class="panel-hint">광고 관리자 주소의 <b>act=</b> 뒤 숫자(광고 계정 번호)를 넣으면(마진율은 모르면 비워 두기), 다음 아침 자동 실행부터 분석해 '적용하면 바뀔 것'을 올립니다. 토큰을 가진 비즈니스가 이 광고 계정에 접근 권한이 있어야 합니다.</p>
    ${missing.length ? "" : `<p class="ads-small"><a class="btn btn-ghost btn-sm" href="${HERE}/discover">토큰으로 볼 수 있는 계정 불러오기</a> 번호를 찾아 옮겨 적지 않고 골라서 추가합니다.</p>`}
    ${settingsForm(null, csrf, orgs)}</details>`;
  const body = `<section class="dash dash-shell ads"><div class="container">
    <div class="dash-head"><div><h1 class="dash-title">메타 광고</h1>
      <p class="dash-sub">페이스북 · 인스타그램 광고를 AI 가 매일 분석해 올린 제안을 확인하고, 승인한 것만 메타에 반영합니다</p></div></div>
    ${flash(query.get("msg") || "", query.get("err") ? "err" : "ok")}
    <div class="console-grid">${side("meta")}<div class="console-main">
      ${keyPanel}${foundPanel}${invitePanel}${addPanel}
      ${blocks.join("") || `<p class="empty">아직 등록한 메타 계정이 없습니다. ${found.length ? "위 목록에서 고르거나 " : "위 "}<b>메타 계정 추가</b>로 넣어 주세요.</p>`}
      <p class="honest-line">바꾸는 것은 두 가지뿐입니다: 하루 예산(한 번에 20% 이내, 예산이 광고세트에 걸려 있으면 광고세트, 캠페인에 걸려 있으면 캠페인) · 손해 나는 광고세트 / 소재 끄기.
        타기팅 · 소재를 고치지 않고 (새 캠페인은 사람이 '캠페인' 화면에서 누를 때만 꺼진 상태로 만듦), 캠페인은 끄지 않습니다. 사람이 미리보기로 '전 → 후'를 보고 적용을 눌러야 바뀝니다. 계정 설정에서 '자동 운영'을 켠 계정만 안전 기준 안에서 스스로 바꾸고, 네이버 광고의 '자동 운영 전체 멈춤'을 누르면 메타도 함께 멈춥니다.</p>
    </div></div></div></section>`;
  return html(layout({ title: "메타 광고", console: "super", user, body, csrf, head: CSS(),
    scripts: `<script src="${assetUrl("/js/ads-console.js")}" defer></script>` }), 200, NOSTORE);
}

// 새 계정을 넣으면 아침까지 기다리지 않고 바로 분석을 시작한다 (읽기 분석, '지금 분석'과 같은 실행)
async function startNow(ctx) {
  const { runMedia } = await import("./adsKick.js");
  const r = await runMedia(ctx.env, "meta", ctx.user.name, Date.now(), ctx.fetchImpl).catch(() => ({ ok: false }));
  return r.ok ? "바로 분석을 시작했습니다. 보통 2~3분 걸리고, 최근 28일에 광고가 있었으면 첫 결과를 메일로도 알려 드립니다."
    : "분석을 바로 시작하지는 못했습니다. 10분 뒤 '지금 분석'을 누르거나, 그대로 두면 다음 아침에 분석합니다.";
}
export async function superMetaSave(ctx) {
  const prev = await M.getAccount(ctx.db, (ctx.params && ctx.params.id) || ctx.form.get("account_id") || "");      // 화면에 없던 칸은 지난 값을 그대로 둠
  const r = M.normalizeAccount((k) => ctx.form.get(k), prev || {});
  if (r.error) return back(HERE, r.error, true);
  await M.saveAccount(ctx.db, r.value);
  if (ctx.form.get("month_budget") != null) await saveBudget(ctx.db, r.value.accountId, ctx.form.get("month_budget"));
  await audit(ctx, "meta.account", `메타 계정 저장 act_${r.value.accountId}`);
  return back(`${HERE}#m-${r.value.accountId}`, !prev && r.value.managed && !M.missingKeys(await envOf(ctx)).length ? `추가했습니다. ${await startNow(ctx)}` : "저장했습니다. 다음 아침 자동 실행부터 분석합니다.");
}
// 찾은 광고 계정에서 고른 것만 추가 (알려 온 목록에 있는 번호만 받음)
export async function superMetaInvite(ctx) {
  const r = bizId(ctx.form.get("biz"));
  if (r.error) return back(`${HERE}#meta-invite`, r.error, true);
  await saveBiz(ctx.db, r.id);
  await audit(ctx, "meta.invite", "고객 안내문에 쓸 우리 비즈니스 ID 저장");
  return back(`${HERE}#meta-invite`, "안내문을 만들었습니다. '고객 광고 계정 넘겨받기'에서 복사해 고객에게 보내세요.");
}
export async function superMetaFound(ctx) {
  const { db, form } = ctx;
  const names = new Map((await M.foundAccounts(db, new Set((await M.listAccounts(db)).map((a) => a.account_id)))).map((c) => [c.id, c.name]));
  const sk = await skipFromForm(db, "m", form, names);
  if (sk) return back(HERE, sk.msg, sk.err);
  let n = 0;
  for (const id of new Set(form.getAll("id").map(String))) {
    if (!names.has(id)) continue;
    const r = M.normalizeAccount((k) => ({ account_id: id, name: names.get(id), margin: form.get(`margin_${id}`) || "", vat: "1", managed: "1" })[k]);
    if (r.error) continue;
    await M.saveAccount(db, r.value);
    n++;
  }
  if (!n) return back(HERE, "추가할 광고 계정을 골라 주세요.", true);
  await audit(ctx, "meta.account", `찾은 메타 계정 ${n}곳 추가`);
  return back(HERE, `${n}곳을 추가했습니다. ${await startNow(ctx)}`);
}
export async function superMetaDelete(ctx) {
  await M.deleteAccount(ctx.db, ctx.params.id);
  await audit(ctx, "meta.account.delete", `메타 계정 뺌 act_${M.digits(ctx.params.id)}`);
  return back(HERE, "목록에서 뺐습니다.");
}

// [미리보기] → 확인 화면(전 → 후) → [적용]
export async function superMetaApply(ctx) {
  const a = await M.getAccount(ctx.db, ctx.params.id);
  if (!a) return back(HERE, "없는 계정입니다.", true);
  const env = await envOf(ctx);
  const report = await M.getReport(ctx.db, a.account_id);
  if (ctx.form.get("bulk") === "1") return applyMany(ctx, a, env, report);
  const id = String(ctx.form.get("id") || "");
  const preview = ctx.form.get("preview") === "1";
  const r = await M.applyItem(env, ctx.db, a, report, { id, preview, expected: ctx.form.get("expected"), by: ctx.user.name }, { fetchImpl: ctx.fetchImpl });
  const at = `${HERE}#m-${a.account_id}`;
  if (r.error) return back(at, r.error, true);
  if (r.preview) {
    const body = `<section class="dash dash-shell ads"><div class="container"><div class="console-grid">${side("meta")}<div class="console-main">
      <section class="panel"><h2 class="panel-title">메타에 반영할까요?</h2>
        <p><b>${esc(r.label)}</b></p>${r.why ? `<p class="ads-small">${esc(r.why)}</p>` : ""}
        <p class="ads-small ads-muted">방금 메타에서 읽은 지금 값입니다. 적용하면 바로 바뀌고, '바꾼 기록'에서 되돌릴 수 있습니다.</p>
        <form method="post" action="${HERE}/${esc(a.account_id)}/apply" class="inline-form">${hidden(ctx.csrf)}<input type="hidden" name="id" value="${esc(id)}" /><input type="hidden" name="expected" value="${esc(String(r.after))}" />
          <button class="btn btn-primary btn-sm">적용</button></form>
        <a class="btn btn-ghost btn-sm" href="${at}">그만두기</a></section></div></div></div></section>`;
    return html(layout({ title: "메타 광고 · 미리보기", console: "super", user: ctx.user, body, csrf: ctx.csrf, head: CSS() }), 200, NOSTORE);
  }
  await audit(ctx, "meta.apply", `메타 적용 act_${a.account_id}: ${r.label}`);
  return back(at, `반영했습니다: ${r.label}`);
}
// 여러 줄 한 번에: 미리보기(줄마다 메타의 지금 값을 다시 읽음) → 확인 화면 → [N건 모두 적용]
const BULK_MAX = 30;
async function applyMany(ctx, a, env, report) {
  const at = `${HERE}#m-${a.account_id}`;
  const all = ctx.form.get("all") === "1" && ctx.form.get("preview") === "1";
  const pending = report ? M.planItems(report).map(M.pid) : [];
  const ids = [...new Set(all ? pending : ctx.form.getAll("ids").map(String))].filter(Boolean);
  if (!ids.length) return back(at, "바꿀 줄을 먼저 골라 주세요.", true);
  if (ids.length > BULK_MAX) return back(at, `한 번에 ${BULK_MAX}건까지 고를 수 있습니다.`, true);
  const by = ctx.user.name, opts = { fetchImpl: ctx.fetchImpl };
  if (ctx.form.get("preview") === "1") {
    const ok = [], bad = [];
    for (const id of ids) {
      const r = await M.applyItem(env, ctx.db, a, report, { id, preview: true, by }, opts);
      if (r.error && /^(메타 토큰|리포트가|연습용)/.test(r.error) && !ok.length && !bad.length) return back(at, r.error, true);
      (r.error ? bad : ok).push({ id, ...r });
    }
    const li = ok.map((r) => `<li><b>${esc(r.label)}</b>${r.why ? `<span class="ads-sub2">${esc(r.why)}</span>` : ""}</li>`).join("");
    const skip = bad.length ? `<p class="ads-small"><b>이번에 빼는 것 ${bad.length}건</b></p><ul class="ads-small">${bad.map((r) => `<li>${esc(r.id)}: ${esc(r.error)}</li>`).join("")}</ul>` : "";
    const go = ok.length ? `<form method="post" action="${HERE}/${esc(a.account_id)}/apply" class="inline-form">${hidden(ctx.csrf)}<input type="hidden" name="bulk" value="1" />
        ${ok.map((r) => `<input type="hidden" name="ids" value="${esc(r.id)}" /><input type="hidden" name="e:${esc(r.id)}" value="${esc(String(r.after))}" />`).join("")}
        <button class="btn btn-primary btn-sm">${ok.length}건 모두 적용</button></form>` : `<p class="ads-small">적용할 수 있는 줄이 없습니다.</p>`;
    const body = `<section class="dash dash-shell ads"><div class="container"><div class="console-grid">${side("meta")}<div class="console-main">
      <section class="panel"><h2 class="panel-title">메타에 ${ok.length}건 반영할까요?</h2>
        <p class="ads-small ads-muted">방금 메타에서 줄마다 읽은 지금 값입니다. 적용하면 바로 바뀌고, '바꾼 기록'에서 한 줄씩 되돌릴 수 있습니다.</p>
        <ul class="ads-bulk-list">${li}</ul>${skip}${go}
        <a class="btn btn-ghost btn-sm" href="${at}">그만두기</a></section></div></div></div></section>`;
    return html(layout({ title: "메타 광고 · 한 번에 미리보기", console: "super", user: ctx.user, body, csrf: ctx.csrf, head: CSS() }), 200, NOSTORE);
  }
  let n = 0; const fails = [];
  for (const id of ids) {
    const r = await M.applyItem(env, ctx.db, a, report, { id, expected: ctx.form.get(`e:${id}`), by }, opts);
    if (r.error) { fails.push(r.error); continue; }
    n++;
    await audit(ctx, "meta.apply", `메타 적용 act_${a.account_id}: ${r.label}`);
  }
  if (!n) return back(at, `반영하지 못했습니다: ${fails[0] || ""}`, true);
  return back(at, `${n}건 반영했습니다.${fails.length ? ` ${fails.length}건은 멈춤: ${fails[0]}` : ""}`);
}
// 토큰으로 볼 수 있는 광고 계정 불러오기: 번호를 옮겨 적다 틀리는 일을 없앤다. 읽기만 하고, 추가는 사람이 고른다.
const ACCT_STATUS = M.ACCT_STATUS;
export async function superMetaDiscover(ctx) {
  const env = await envOf(ctx);
  const r = await M.discoverAccounts(env, { fetchImpl: ctx.fetchImpl });
  if (r.error) return back(HERE, r.error, true);
  await M.saveFound(ctx.db, r.accounts).catch(() => {});
  const have = new Set((await M.listAccounts(ctx.db)).map((a) => a.account_id));
  const rows = r.accounts.map((a) => `<tr><td class="ads-l"><b>${esc(a.name || "(이름 없음)")}</b>${a.active === true ? ` <span class="badge badge-ok">광고 중</span>` : a.active === false ? ` <span class="badge badge-muted">최근 28일 광고 없음</span>` : ""}<span class="ads-sub2">act_${esc(a.id)}${a.currency ? ` · ${esc(a.currency)}` : ""}</span></td>
    <td data-l="상태">${esc(ACCT_STATUS[a.status] || String(a.status || "-"))}</td>
    <td>${have.has(a.id) ? `<span class="badge badge-ok">이미 등록</span>` : `<form method="post" action="${HERE}/account" class="inline-form">${hidden(ctx.csrf)}
      <input type="hidden" name="account_id" value="${esc(a.id)}" /><input type="hidden" name="name" value="${esc(String(a.name || "").slice(0, 60))}" />
      <input type="hidden" name="margin" value="" /><input type="hidden" name="vat" value="1" /><input type="hidden" name="managed" value="1" />
      <button class="btn btn-ghost btn-xs">추가</button></form>`}</td></tr>`).join("");
  const body = `<section class="dash dash-shell ads"><div class="container"><div class="console-grid">${side("meta")}<div class="console-main">
    <section class="panel"><h2 class="panel-title">토큰으로 볼 수 있는 광고 계정 <span class="badge badge-muted">${r.accounts.length}개</span></h2>
      ${r.accounts.length && r.accounts.every((a) => a.active === false) ? `<p class="ads-small"><b>지금 광고 중인 계정은 없습니다.</b> 추가해도 광고를 시작하기 전에는 분석할 숫자가 없습니다. 고객 계정은 <a href="${HERE}#meta-invite">고객 광고 계정 넘겨받기</a>로 받으세요.</p>` : ""}
      ${r.accounts.length ? `<div class="table-scroll"><table class="ads-table ads-stack"><thead><tr><th class="ads-l">계정</th><th>상태</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
        : `<p class="empty">이 토큰으로 볼 수 있는 광고 계정이 없습니다. 비즈니스 설정에서 시스템 사용자에게 광고 계정을 배정해 주세요.</p>`}
      <p class="ads-small ads-muted">추가하면 부가세 포함 · 매일 분석으로 들어갑니다. 마진율은 '모름'으로 두니, 알게 되면 계정 설정에 넣어 주세요.${r.more ? " 계정이 많아 앞의 100개만 보여 줍니다." : ""}</p>
      <a class="btn btn-ghost btn-sm" href="${HERE}">돌아가기</a></section></div></div></div></section>`;
  return html(layout({ title: "메타 광고 · 계정 불러오기", console: "super", user: ctx.user, body, csrf: ctx.csrf, head: CSS() }), 200, NOSTORE);
}
// 연결 확인: 토큰 · 권한 · 계정 접근을 한 줄씩 (읽기만)
export async function superMetaCheck(ctx) {
  const env = await envOf(ctx);
  const r = await M.checkConnection(env, ctx.db, { fetchImpl: ctx.fetchImpl });
  const mark = (s) => (!s.ok ? `<span class="badge badge-no">확인 필요</span>` : s.warn ? `<span class="badge badge-muted">참고</span>` : `<span class="badge badge-ok">정상</span>`);
  const body = `<section class="dash dash-shell ads"><div class="container"><div class="console-grid">${side("meta")}<div class="console-main">
    <section class="panel"><h2 class="panel-title">메타 연결 확인 <span class="badge ${r.ok ? "badge-ok" : "badge-no"}">${r.ok ? "정상" : "확인 필요"}</span></h2>
      <ul class="ads-conn">${r.steps.map((s) => `<li>${mark(s)} ${esc(s.text)}</li>`).join("")}</ul>
      <p class="ads-small ads-muted">읽기만 했습니다. 메타 쪽에서 바뀐 것은 없습니다.</p>
      <a class="btn btn-ghost btn-sm" href="${HERE}">돌아가기</a></section></div></div></div></section>`;
  return html(layout({ title: "메타 광고 · 연결 확인", console: "super", user: ctx.user, body, csrf: ctx.csrf, head: CSS() }), 200, NOSTORE);
}
// 광고주 주간 요약 메일 미리보기: 월요일에 나갈 메일을 지금 데이터로 그대로 (보내지 않음)
export async function superMetaWeekly(ctx) {
  const a = await M.getAccount(ctx.db, ctx.params.id);
  if (!a) return back(HERE, "없는 계정입니다.", true);
  const report = await M.getReport(ctx.db, a.account_id);
  if (!report) return back(`${HERE}#m-${a.account_id}`, "아직 분석 리포트가 없어 미리 볼 수 없습니다.", true);
  const m = await M.weeklyMail(ctx.db, a, report);
  const to = a.report_email ? `받는 곳: ${esc(a.report_email)} · 매주 월요일 오전 10시` : "받을 이메일을 아직 넣지 않아 실제로는 보내지 않습니다.";
  return html(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(m.subject)}</title></head>
<body style="margin:0;background:#f5f5f7"><p style="max-width:480px;margin:16px auto 0;font:13px sans-serif;color:#515154">미리보기 · 제목: <b>${esc(m.subject)}</b><br>${to}</p>${m.html}</body></html>`, 200, NOSTORE);
}
// 월간 보고서: 광고주에게 PDF 로 드리는 한 달 결산. 마진율 · 내부 판정 기준은 싣지 않는다
export async function superMetaMonth(ctx) {
  const a = await M.getAccount(ctx.db, ctx.params.id), ym = String(ctx.params.ym || "");
  if (!a) return back(HERE, "없는 계정입니다.", true);
  const m = M.validMonth(ym) ? await M.getMonth(ctx.db, a.account_id, ym) : null;
  if (!m) return back(`${HERE}#m-${a.account_id}`, "그 달 보고서가 아직 없습니다.", true);
  const acts = await M.monthActions(ctx.db, a.account_id, ym);
  const name = clientName(a, `act_${a.account_id}`), title = `${Number(ym.slice(0, 4))}년 ${Number(ym.slice(5))}월 메타 광고 결산`;
  return html(layout({ title: `${name} ${title}`, body: monthBody(a, m, acts, title), user: ctx.user, csrf: ctx.csrf, product: PRODUCT, noIndex: true, head: REPORT_CSS(),
    scripts: `<script src="${assetUrl("/js/ads-print.js")}" defer></script>` }), 200, NOSTORE);
}
// 바꾼 것 표의 줄 (월간 결산 · 고객 화면이 같은 말로)
export function changeRows(acts) {
  const val = (x, v) => M.showVal(x.kind, x.kind === "pause" ? v : Number(v));
  return acts.map((x) => `<tr><td style="white-space:nowrap">${esc(kstStamp(x.done_at, { year: false }).split(" ")[0])}</td><td class="ads-name">${esc(x.name)}</td><td class="ads-l">${x.kind === "pause" ? "끔" : `하루 예산 ${esc(val(x, x.before_v))} → ${esc(val(x, x.after_v))}`}</td></tr>`).join("");
}
// pub: 고객이 자기 링크로 여는 화면 {back, others: [[주소, 매체]]}. 운영사 콘솔로 가는 길과 운영사용 안내를 뺀다
export const monthBody = (a, m, ...rest) => M.inCurrency(monthHtml(a, m, ...rest), m && m.currency);
function monthHtml(a, m, acts, title, pub = null) {
  const t = m.totals || {}, p = m.prevMonth || null, all = a.basis === "all", lo = M.resultsOf(m).leadOnly, prof = m.mode === "profit" && !lo;
  const known = prof && !!(m.settings && m.settings.marginConfirmed) && Number(a.margin_confirmed) === 1 && t.profit != null;
  const n = (v) => (Number(v) || 0).toLocaleString("ko-KR"), days = Number((m.period || {}).days) || 30;
  // 두 달 일수가 다르면 하루 평균으로 견준다 (같은 하루 광고비가 '줄었다'로 보이지 않게)
  const pd = (v, d) => (Number(v) || 0) / (d || 1);
  const dl = (k, neutral) => (p && p.cost ? delta(pd(t[k], days), pd(p[k], Number(p.days) || days), neutral, Number(p.days) && Number(p.days) !== days ? "하루 " : "") : "");
  const kpi = (k, v, d = "", s = "") => `<div class="ads-kpi"><span class="ads-kpi-k">${esc(k)}</span><b class="ads-kpi-v">${esc(v)}</b><span class="ads-kpi-s">${d}${s ? ` ${esc(s)}` : ""}</span></div>`;
  const cpl = Number(t.cpl) || 0;
  const kpis = [kpi(a.vat ? "광고비 (부가세 포함)" : "광고비", M.won(t.cost), dl("cost", true)), kpi("클릭", `${n(t.clk)}번`, dl("clk"))];
  if (prof) kpis.push(kpi(all ? "광고로 생긴 매출" : "광고를 누르고 산 매출", M.won(t.sales), dl("sales"), `구매 ${n(t.conv)}건`), kpi("매출 ÷ 광고비", t.buyCost ? `${(t.sales / t.buyCost).toFixed(1)}배` : "-", p && p.realRoas ? delta(t.realRoas, p.realRoas) : ""));
  if (Number(t.leads) || lo) kpis.push(kpi("상담 신청", `${n(t.leads)}건`, dl("leads")), kpi("신청 1건 비용", cpl ? M.won(cpl) : "-", p && p.cpl ? delta(cpl, p.cpl, "low") : ""));
  const dealCost = cpl * (Number(t.leads) || 0) || (prof ? 0 : Number(t.cost) || 0);
  if (m.deals) kpis.push(kpi("이 달 신청 중 지금까지 계약", `${n(m.deals.contract)}건`, "", `홈페이지 신청 ${n(m.deals.n)}건`), ...(m.deals.contract && dealCost ? [kpi("계약 1건에 든 광고비", M.won(dealCost / m.deals.contract))] : []));
  if (known) kpis.push(kpi("원가 · 광고비 빼고 남은 돈", M.won(t.profit), p && p.cost ? profitDelta(pd(t.profit, days), pd(p.profit, Number(p.days) || days)) : ""));
  const sec = (h, b) => (b ? `<section class="ads-print-sec"><h2 class="ads-h3">${esc(h)}</h2>${b}</section>` : "");
  const adRow = (x) => `<tr><td class="ads-name">${esc(x.name)}<span class="ads-sub2">${esc(x.adgroup || "")}</span></td><td>${M.won(x.cost)}</td><td>${n(x.clk)}</td>
    <td>${x.isLead ? `신청 ${n(Math.round(x.leads))}건` : prof ? M.won(x.sales) : "-"}</td><td>${x.isLead ? (x.cpl ? `1건 ${M.won(x.cpl)}` : "-") : prof ? `${(Number(x.realRoas) || 0).toFixed(1)}배` : "-"}</td></tr>`;
  const adTable = (rows) => (list(rows).length ? `<table class="ads-table"><thead><tr><th>소재</th><th>광고비</th><th>클릭</th><th>결과</th><th>효율</th></tr></thead><tbody>${list(rows).map(adRow).join("")}</tbody></table>` : "");
  const actRows = changeRows(acts);
  const cause = m.cause && m.cause.title ? `<p><b>${esc(m.cause.title)}</b></p><p>${esc(m.cause.why)} ${esc(m.cause.how)}</p>` : "";
  const next = list(m.next), daily = list(m.daily);
  const seg = segmentTable("보인 자리", m.place, m.kind, m.placeNote) + segmentTable("본 사람", m.people, m.kind, m.peopleNote);
  return `<div class="ads ads-print"><div class="container">
    <p class="ads-noprint ads-print-bar"><a href="${pub ? esc(pub.back) : `${HERE}#m-${esc(a.account_id)}`}" class="btn btn-ghost btn-sm">${pub ? "← 대시보드" : "메타 광고로"}</a>
      <button type="button" class="btn btn-primary btn-sm" data-print>PDF로 저장 · 인쇄</button>
      <span class="ads-muted ads-small">인쇄 창에서 '대상'을 'PDF로 저장'으로 고르면 파일이 됩니다.${pub ? "" : " '모든 매체' 화면의 '보고서 보내기'에서 고객이 여는 주소를 만들 수 있습니다."}</span></p>
    ${pub && pub.others && pub.others.length ? `<p class="ads-noprint ads-print-bar"><span class="ads-small">같은 달 다른 광고 결산</span> ${pub.others.map(([u, l]) => `<a class="btn btn-ghost btn-sm" href="${esc(u)}">${esc(l)} 광고</a>`).join(" ")}</p>` : ""}
    <section class="ads-print-cover"><p class="ads-eyebrow">유어팀 광고 리포트</p><h1 class="ads-h1">${esc(clientName(a, `act_${a.account_id}`))} 님</h1>
      <p class="ads-print-title">${esc(title)}</p><p class="ads-muted">${esc(periodKo((m.period || {}).since, (m.period || {}).until))} · 인스타그램 · 페이스북</p></section>
    <section class="ads-print-sec"><div class="ads-kpis">${kpis.join("")}</div>${p && p.cost ? `<p class="ads-muted ads-small">▲▼ 는 지난달(${Number(String(p.month).slice(5))}월)과 견준 변화입니다${Number(p.days) !== days ? " (두 달 일수가 달라 하루 평균으로 견줌)" : ""}.</p>` : ""}${settleLine(m)}</section>
    ${list(m.gaps).length ? `<p class="flash flash-warn">${esc(M.gapNote(m.gaps))}${list(m.good).length || list(m.weak).length ? " 아래 소재별 숫자는 그 날들을 빼고 셌습니다." : ""}</p>` : ""}
    ${sec("한 달 요약", m.aiComment || (m.summary || []).length ? `<div class="ads-summary">${esc(m.aiComment || (m.summary || []).join("\n"))}</div>` : "")}
    ${m.aiComment ? sec("지난달과 달라진 이유", cause) : ""}
    ${sec("다음 달에 먼저 할 일", next.length ? `<ol class="ads-print-next">${next.map((x) => `<li><b>${esc(x.title)}</b><span class="ads-sub2">${esc(x.why)}</span><span class="ads-sub2">할 일: ${esc(x.how)}</span></li>`).join("")}</ol>`
      : `<p>급하게 고칠 것은 보이지 않습니다. 지금 설정을 유지하며 매일 지켜봅니다.</p>`)}
    ${sec(`일별 광고비${known ? " · 남은 돈" : ""}`, daily.some((d) => Number(d.cost) > 0) ? svgDaily(daily.map((d) => ({ date: d.date, cost: Number(d.cost) || 0, profit: Number(d.profit) || 0 })), !known) : "")}
    ${sec("잘된 소재", adTable(m.good))}
    ${sec("아쉬웠던 소재", adTable(m.weak))}
    ${sec("어디서 누구에게 팔렸나", seg ? `${seg}<p class="ads-muted ads-small">${SEG_NOTE}</p>` : "")}
    ${sec("이번 달에 바꾼 것", actRows ? `<table class="ads-table ads-left"><thead><tr><th>날짜</th><th>대상</th><th class="ads-l">바꾼 내용</th></tr></thead><tbody>${actRows}</tbody></table>` : "")}
    <p class="ads-print-foot">유어팀${prof && !all ? " · 매출은 광고를 누르고 7일 안에 산 것만 셌습니다. 보기만 하고 산 구매까지 세는 메타 화면보다 작게 보일 수 있습니다." : ""}</p>
  </div></div>`;
}
export async function superMetaUndo(ctx) {
  const a = await M.getAccount(ctx.db, ctx.params.id);
  if (!a) return back(HERE, "없는 계정입니다.", true);
  const env = await envOf(ctx);
  const r = await M.undoAction(env, ctx.db, a, ctx.params.aid, ctx.user.name, { fetchImpl: ctx.fetchImpl });
  const at = `${HERE}#m-${a.account_id}`;
  if (r.error) return back(at, r.error, true);
  await audit(ctx, "meta.undo", `메타 되돌리기 act_${a.account_id}: ${r.label}`);
  return back(at, r.label);
}

// ---------- 캠페인: 목록 + 꺼진 캠페인 만들기 (영어 화면, 메타 앱 검수 녹화용으로도 씀) ----------
const ST_CLASS = { ACTIVE: "badge-ok", PAUSED: "badge-muted", DELETED: "badge-no", ARCHIVED: "badge-no" };
export async function superMetaCampaigns(ctx) {
  const a = await M.getAccount(ctx.db, ctx.params.id);
  if (!a) return back(HERE, "없는 계정입니다.", true);
  const env = await envOf(ctx);
  const [r, created, setup] = await Promise.all([M.listCampaigns(env, a.account_id, { fetchImpl: ctx.fetchImpl }), M.createdList(ctx.db),
    M.adSetup(env, a.account_id, { fetchImpl: ctx.fetchImpl })]);
  const freshAd = String(ctx.query.get("ad") || "");
  const mine = new Map(created.filter((c) => c.account === a.account_id && !c.deleted).map((c) => [c.id, c]));
  const fresh = String(ctx.query.get("new") || "");
  const base = `${HERE}/${esc(a.account_id)}/campaigns`;
  const rows = (r.campaigns || []).map((c) => `<tr${c.id === fresh ? ' class="ads-new" style="background:#eef7ee"' : ""}>
      <td class="ads-l"><b>${esc(c.name)}</b>${c.id === fresh ? ' <span class="badge badge-ok">New</span>' : ""}<span class="ads-sub2">ID ${esc(c.id)}</span></td>
      <td data-l="Status"><span class="badge ${ST_CLASS[c.status] || "badge-muted"}">${esc(c.status || "-")}</span></td>
      <td data-l="Objective">${esc(M.OBJECTIVES[c.objective] || c.objective || "-")}</td>
      <td data-l="Created">${esc(c.created ? stamp(c.created) : "-")}</td>
      <td>${mine.has(c.id) && c.status === "PAUSED" ? `<form method="post" action="${base}/${esc(c.id)}/delete" class="inline-form" data-confirm="Delete this paused campaign in Meta? 이 꺼진 캠페인을 메타에서 지울까요?">${hidden(ctx.csrf)}<button class="btn btn-ghost btn-xs">Delete</button></form>` : ""}</td></tr>`).join("");
  const opts = Object.entries(M.OBJECTIVES).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("");
  const body = `<section class="dash dash-shell ads"><div class="container">
    <div class="dash-head"><div><h1 class="dash-title">Meta Ads · Campaigns</h1>
      <p class="dash-sub">${esc(a.name || "Ad account")} · act_${esc(a.account_id)} · 캠페인 목록과 꺼진 캠페인 만들기</p></div></div>
    ${flash(ctx.query.get("msg") || "", ctx.query.get("err") ? "err" : "ok")}
    <div class="console-grid">${classicSide("meta")}<div class="console-main">
      <section class="panel"><h2 class="panel-title">Create a paused campaign</h2>
        <p class="panel-hint">The new campaign is always created in the <b>PAUSED</b> state, with no budget, ad sets or ads, so it cannot spend money. A person reviews it and turns it on in Ads Manager. 언제나 꺼진 상태로 만들어 돈이 나가지 않습니다.</p>
        <form method="post" action="${base}" class="ads-form">${hidden(ctx.csrf)}
          <label>Campaign name <input name="name" maxlength="100" required placeholder="e.g. Winter sale - traffic" /></label>
          <label>Objective <select name="objective">${opts}</select></label>
          <div class="ads-row"><button class="btn btn-primary btn-sm">Create paused campaign</button></div></form></section>
      <section class="panel"><h2 class="panel-title">Campaigns in this ad account <span class="badge badge-muted">${(r.campaigns || []).length}</span></h2>
        ${r.error ? `<p class="empty">${esc(r.error)}</p>` : rows ? `<div class="table-scroll"><table class="ads-table ads-stack"><thead><tr><th class="ads-l">Campaign</th><th>Status</th><th>Objective</th><th>Created</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
          : `<p class="empty">No campaigns yet. 아직 캠페인이 없습니다.</p>`}
        <p class="ads-small ads-muted">Read live from the Meta Marketing API just now. Delete is shown only for paused campaigns created in this console.</p>
      </section>
      ${adPanels(a, setup, freshAd, base, ctx.csrf, { headline: String(ctx.query.get("headline") || "").slice(0, 100), message: String(ctx.query.get("message") || "").slice(0, 500) })}
      <a class="btn btn-ghost btn-sm" href="${HERE}#m-${esc(a.account_id)}">Back · 돌아가기</a>
    </div></div></div></section>`;
  return html(layout({ title: "Meta Ads · Campaigns", console: "super", user: ctx.user, body, csrf: ctx.csrf, head: CSS(), classic: true }), 200, NOSTORE);
}
function adPanels(a, setup, fresh, base, csrf, fill = {}) {
  if (setup.error) return `<section class="panel"><h2 class="panel-title">Ads</h2><p class="empty">${esc(setup.error)}</p></section>`;
  const sets = setup.adsets.map((x) => `<option value="${esc(x.id)}">${esc(x.name)} (${esc(x.status || "-")})</option>`).join("");
  const pages = setup.pages.map((x) => `<option value="${esc(x.id)}">${esc(x.name)} (${esc(x.id)})</option>`).join("");
  const ctas = Object.entries(M.CTAS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join("");
  const name = new Map(setup.adsets.map((x) => [x.id, x.name]));
  const rows = setup.ads.map((x) => `<tr${x.id === fresh ? ' class="ads-new" style="background:#eef7ee"' : ""}>
      <td class="ads-l"><b>${esc(x.name)}</b>${x.id === fresh ? ' <span class="badge badge-ok">New</span>' : ""}<span class="ads-sub2">ID ${esc(x.id)}</span></td>
      <td data-l="Status"><span class="badge ${ST_CLASS[x.status] || "badge-muted"}">${esc(x.status || "-")}</span></td>
      <td data-l="Ad set">${esc(name.get(x.adset) || x.adset || "-")}</td>
      <td data-l="Created">${esc(x.created ? stamp(x.created) : "-")}</td></tr>`).join("");
  const form = sets && pages ? `<form method="post" action="${base}/ads" class="ads-form"><input type="hidden" name="_csrf" value="${esc(csrf)}" />
          <label>Ad set <select name="adset">${sets}</select></label>
          <label>Facebook Page <select name="page">${pages}</select></label>
          <label>Ad name <input name="name" maxlength="100" required placeholder="e.g. Winter sale - ad 1" /></label>
          <label>Headline <input name="headline" maxlength="100" required value="${esc(fill.headline || "")}" /></label>
          <label>Primary text <textarea name="message" maxlength="500" rows="3" required>${esc(fill.message || "")}</textarea></label>
          <label>Landing URL <input name="link" type="url" required placeholder="https://" /></label>
          <label>Image URL <input name="image" type="url" required placeholder="https://" /></label>
          <label>Button <select name="cta">${ctas}</select></label>
          <div class="ads-row"><button class="btn btn-primary btn-sm">Create paused ad</button></div></form>`
    : `<p class="empty">${sets ? "No Page this ad account can promote. 광고할 수 있는 페이지가 없습니다." : "No ad sets in this ad account yet. 광고세트가 없습니다."}</p>`;
  return `<section class="panel" id="new-ad"><h2 class="panel-title">Create a paused ad for a Page</h2>
        <p class="panel-hint">Creates a Page ad creative (an ad post that runs under the Page name; nothing is posted on the Page timeline) and a new ad in the <b>PAUSED</b> state inside an existing ad set. A person reviews it and turns it on in Ads Manager. 꺼진 상태로 만들어 돈이 나가지 않습니다.</p>
        ${form}</section>
      <section class="panel"><h2 class="panel-title">Ads in this ad account <span class="badge badge-muted">${setup.ads.length}</span></h2>
        ${rows ? `<div class="table-scroll"><table class="ads-table ads-stack"><thead><tr><th class="ads-l">Ad</th><th>Status</th><th>Ad set</th><th>Created</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="empty">No ads yet. 아직 광고가 없습니다.</p>`}
        <p class="ads-small ads-muted">Read live from the Meta Marketing API just now.</p></section>`;
}
export async function superMetaAdCreate(ctx) {
  const a = await M.getAccount(ctx.db, ctx.params.id);
  if (!a) return back(HERE, "없는 계정입니다.", true);
  const at = `${HERE}/${a.account_id}/campaigns`;
  const d = M.adDraft((k) => ctx.form.get(k));
  if (d.error) return back(at, d.error, true);
  const r = await M.createAd(await envOf(ctx), ctx.db, a, d.value, ctx.user.name, { fetchImpl: ctx.fetchImpl });
  if (r.error) return back(at, r.error, true);
  await audit(ctx, "meta.ad.create", `메타 꺼진 광고 만듦 act_${a.account_id}: ${r.name}`);
  return back(`${at}?ad=${encodeURIComponent(r.id)}`, `Created paused ad "${r.name}" (ID ${r.id}) with a Page ad creative (ID ${r.creative}). It is listed below. 꺼진 광고를 만들었습니다.`);
}
export async function superMetaCampaignCreate(ctx) {
  const a = await M.getAccount(ctx.db, ctx.params.id);
  if (!a) return back(HERE, "없는 계정입니다.", true);
  const at = `${HERE}/${a.account_id}/campaigns`;
  const d = M.campaignDraft((k) => ctx.form.get(k));
  if (d.error) return back(at, d.error, true);
  const r = await M.createCampaign(await envOf(ctx), ctx.db, a, d.value, ctx.user.name, { fetchImpl: ctx.fetchImpl });
  if (r.error) return back(at, r.error, true);
  await audit(ctx, "meta.campaign.create", `메타 꺼진 캠페인 만듦 act_${a.account_id}: ${r.name}`);
  return back(`${at}?new=${encodeURIComponent(r.id)}`, `Created paused campaign "${r.name}" (ID ${r.id}). It is listed below. 꺼진 캠페인을 만들었습니다.`);
}
export async function superMetaCampaignDelete(ctx) {
  const a = await M.getAccount(ctx.db, ctx.params.id);
  if (!a) return back(HERE, "없는 계정입니다.", true);
  const at = `${HERE}/${a.account_id}/campaigns`;
  const r = await M.deleteCampaign(await envOf(ctx), ctx.db, a, ctx.params.cid, ctx.user.name, { fetchImpl: ctx.fetchImpl });
  if (r.error) return back(at, r.error, true);
  await audit(ctx, "meta.campaign.delete", `메타 꺼진 캠페인 지움 act_${a.account_id}: ${r.name}`);
  return back(at, `Deleted paused campaign "${r.name}". 지웠습니다.`);
}

// 상담 신청(잠재 고객): 페이지 → 신청서 → 최근 신청 10건. 화면에만 보이고 저장하지 않는다.
export async function superMetaLeads(ctx) {
  const env = await envOf(ctx);
  const r = await M.leadsView(env, { page: ctx.query.get("page") || "", form: ctx.query.get("form") || "" }, { fetchImpl: ctx.fetchImpl });
  const pageOpts = (r.pages || []).map((p) => `<option value="${esc(p.id)}"${p.id === r.page ? " selected" : ""}>${esc(p.name)} (${esc(p.id)})</option>`).join("");
  const freshForm = String(ctx.query.get("new") || "");
  const formRows = (r.forms || []).map((x) => `<tr${x.id === r.form || x.id === freshForm ? ' style="background:#eef7ee"' : ""}>
      <td class="ads-l"><b>${esc(x.name)}</b>${x.id === freshForm ? ' <span class="badge badge-ok">New</span>' : ""}<span class="ads-sub2">ID ${esc(x.id)}</span></td>
      <td data-l="Status"><span class="badge ${x.status === "ACTIVE" ? "badge-ok" : "badge-muted"}">${esc(x.status || "-")}</span></td>
      <td data-l="Leads">${esc(String(x.count))}</td>
      <td><a class="btn btn-ghost btn-xs" href="${HERE}/leads?page=${esc(r.page)}&form=${esc(x.id)}">View leads</a></td></tr>`).join("");
  const leadRows = (r.leads || []).map((l) => `<tr>
      <td class="ads-l" data-l="Received">${esc(l.created ? stamp(l.created) : "-")}<span class="ads-sub2">Lead ID ${esc(l.id)}${l.ad ? ` · ${esc(l.ad)}` : ""}</span></td>
      <td data-l="Answers">${l.fields.map((d) => `<div><span class="ads-muted">${esc(d.name)}</span>: ${esc(d.value)}</div>`).join("") || "-"}</td></tr>`).join("");
  const body = `<section class="dash dash-shell ads"><div class="container">
    <div class="dash-head"><div><h1 class="dash-title">Meta Ads · Leads</h1>
      <p class="dash-sub">Lead form submissions from Facebook Pages · 상담 신청자 확인</p></div></div>
    ${flash(ctx.query.get("msg") || "", ctx.query.get("err") ? "err" : "ok")}
    <div class="console-grid">${classicSide("meta")}<div class="console-main">
      <section class="panel"><h2 class="panel-title">Page</h2>
        <p class="panel-hint">Pages that our access token manages. Lead details are shown here only for the client's staff to call back. They are not stored or logged by this console. 화면에만 보이고 저장하지 않습니다.</p>
        ${r.pages && r.pages.length ? `<form method="get" action="${HERE}/leads" class="ads-form"><label>Facebook Page <select name="page">${pageOpts}</select></label>
          <div class="ads-row"><button class="btn btn-primary btn-sm">Show lead forms</button></div></form>` : `<p class="empty">No Pages found. 관리하는 페이지가 없습니다.</p>`}</section>
      ${r.page ? `<section class="panel"><h2 class="panel-title">Create a lead form for this Page</h2>
        <p class="panel-hint">Creates an Instant Form (full name, email, phone) on the Page for the client's lead ads. The form is not shown to anyone until it is used in an ad. 광고에 붙이기 전에는 보이지 않습니다.</p>
        <form method="post" action="${HERE}/leads/forms" class="ads-form"><input type="hidden" name="_csrf" value="${esc(ctx.csrf)}" /><input type="hidden" name="page" value="${esc(r.page)}" />
          <label>Form name <input name="name" maxlength="100" required placeholder="e.g. Winter consultation" /></label>
          <label>Client privacy policy URL <input name="privacy" type="url" required placeholder="https://" /></label>
          <div class="ads-row"><button class="btn btn-primary btn-sm">Create lead form</button></div></form></section>
      <section class="panel"><h2 class="panel-title">Lead forms <span class="badge badge-muted">${(r.forms || []).length}</span></h2>
        ${formRows ? `<div class="table-scroll"><table class="ads-table ads-stack"><thead><tr><th class="ads-l">Form</th><th>Status</th><th>Leads</th><th></th></tr></thead><tbody>${formRows}</tbody></table></div>` : `<p class="empty">No lead forms on this Page. 신청서가 없습니다.</p>`}</section>` : ""}
      ${r.form ? `<section class="panel"><h2 class="panel-title">Latest leads <span class="badge badge-muted">${(r.leads || []).length}</span></h2>
        ${leadRows ? `<div class="table-scroll"><table class="ads-table ads-stack"><thead><tr><th class="ads-l">Received</th><th>Answers</th></tr></thead><tbody>${leadRows}</tbody></table></div>` : `<p class="empty">No leads yet. 아직 신청이 없습니다.</p>`}
        <p class="ads-small ads-muted">Read live from the Meta Graph API (leads_retrieval) just now. Up to the latest ${10} leads.</p></section>` : ""}
      ${r.error ? `<p class="empty">${esc(r.error)}</p>` : ""}
      <a class="btn btn-ghost btn-sm" href="${HERE}">Back · 돌아가기</a>
    </div></div></div></section>`;
  return html(layout({ title: "Meta Ads · Leads", console: "super", user: ctx.user, body, csrf: ctx.csrf, head: CSS(), classic: true }), 200, NOSTORE);
}

export async function superMetaLeadFormCreate(ctx) {
  const d = M.leadFormDraft((k) => ctx.form.get(k));
  const at = `${HERE}/leads?page=${encodeURIComponent(String(ctx.form.get("page") || ""))}`;
  if (d.error) return back(at, d.error, true);
  const r = await M.createLeadForm(await envOf(ctx), d.value, { fetchImpl: ctx.fetchImpl });
  if (r.error) return back(at, r.error, true);
  await audit(ctx, "meta.leadform.create", `메타 상담 신청서 만듦 page ${r.page}: ${r.name}`);
  return back(`${HERE}/leads?page=${r.page}&form=0&new=${r.id}`, `Created lead form "${r.name}" (ID ${r.id}) on the Page. It is listed below. 신청서를 만들었습니다.`);
}

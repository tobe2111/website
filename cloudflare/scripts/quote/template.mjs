// 유어팀 견적서 틀 — 내용(JSON)을 넣으면 같은 모양의 견적서 HTML 을 돌려준다.
// unitOnly: true 면 총액 없이 단가·1세트 금액만 보여 준다(단가표).
// headlines: [{label, sub, code}] 면 머리 금액을 품목별로 따로 보여 준다(예: 캡 총액 / 고리 총액).
//   code 품목의 금액(단가×수량)을 쓰고, 단가가 비어 있으면 pend 문구(기본 '별도 안내')를 찍는다.
// 쓰는 법은 quote-pdf.mjs 머리말과 docs/3D프린팅-외주-운영노트.md "견적서 만들기" 를 본다.
//
// 디자인 원칙: 종이 문서처럼. 색은 먹색 하나와 회색 몇 단계만, 장식(그라데이션·아이콘·이모지·
// 둥근 배지)은 쓰지 않는다. 숫자는 오른쪽 정렬·고정폭 숫자, 금액은 한글(일금 …원정)로도 적는다.

export const SUPPLIER = {
  name: "유어팀",
  ceo: "정지원",
  bizNo: "479-09-02930",
  // 견적서에는 서울 사무소를 적는다(사업자등록 주소와 다를 수 있어 칸 이름을 "서울 사무소"로 둔다).
  addressLabel: "서울 사무소",
  address: "서울특별시 강남구 남부순환로359길 14, 3F",
  phone: "0503-7151-4726",
  email: "jiwon@ur-team.com",
};

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const won = (n) => Math.round(n).toLocaleString("ko-KR");

// 13924000 → "일천삼백구십이만사천"
export function hangulAmount(n) {
  n = Math.round(n);
  if (!n) return "영";
  const d = ["", "일", "이", "삼", "사", "오", "육", "칠", "팔", "구"];
  const small = ["", "십", "백", "천"], big = ["", "만", "억", "조"];
  let out = "", g = 0;
  while (n > 0) {
    const chunk = n % 10000;
    if (chunk) {
      let s = "", c = chunk, i = 0;
      while (c > 0) { const k = c % 10; if (k) s = d[k] + small[i] + s; c = Math.floor(c / 10); i++; }
      out = s + big[g] + out;
    }
    n = Math.floor(n / 10000); g++;
  }
  return out;
}

// 각 품목 금액, 조합 금액, 머리 금액을 계산한다. 단가가 비어 있으면(null) '별도 안내'.
export function compute(q) {
  const byCode = {};
  for (const s of q.sections || []) for (const it of s.items) {
    it.qty = it.qty ?? s.qty;
    it.amount = it.unit == null ? null : it.unit * it.qty;
    if (it.code) byCode[it.code] = it;
  }
  for (const c of q.combos || []) {
    const parts = Object.entries(c.picks || {});
    const pending = parts.some(([code]) => !byCode[code] || byCode[code].unit == null);
    c.set = pending ? null : parts.reduce((a, [code, n]) => a + byCode[code].unit * n, 0);
    c.total = c.set == null ? null : c.set * q.sets;
  }
  let supply;
  if (q.headlines) {
    for (const h of q.headlines) h.amount = byCode[h.code] ? byCode[h.code].amount : null;
    supply = null;
  } else if (q.combos && q.combos.length) {
    const pick = q.headlineCombo != null ? q.combos[q.headlineCombo] : q.combos.find((c) => c.total != null);
    supply = pick && pick.total != null ? pick.total : null;
    q.headlineLabel = pick ? pick.label : "";
    q.headSet = pick ? pick.set : null;
  } else {
    supply = (q.sections || []).flatMap((s) => s.items).reduce((a, it) => a + (it.amount || 0), 0);
  }
  q.supply = supply;
  q.vat = supply == null ? null : Math.round(supply * 0.1);
  return q;
}

export function renderQuote(input) {
  const q = compute(JSON.parse(JSON.stringify(input)));
  const sup = { ...SUPPLIER, ...(q.supplier || {}) };
  const money = (n) => (n == null ? `<span class="pend">별도 안내</span>` : won(n));
  const isOptions = !!((q.combos && q.combos.length) || q.headlines);

  const sections = (q.sections || []).map((s, si) => `
    <section class="blk">
      <div class="blk-h"><h2>${esc(s.title)}</h2>${s.sub ? `<span>${esc(s.sub)}</span>` : ""}</div>
      <table class="lines">
        <colgroup><col style="width:46px"><col><col style="width:84px"><col style="width:84px">${q.unitOnly ? "" : '<col style="width:108px">'}</colgroup>
        <thead><tr><th>${isOptions ? "구분" : "No"}</th><th class="l">품명 · 사양</th><th>${q.unitOnly ? "기준 수량" : "수량"}</th><th>단가</th>${q.unitOnly ? "" : "<th>금액</th>"}</tr></thead>
        <tbody>${s.items.map((it, i) => `
          <tr>
            <td class="code">${esc(it.code || i + 1)}</td>
            <td class="l"><div class="nm">${esc(it.name)}${it.tag ? `<em>${esc(it.tag)}</em>` : ""}</div>${it.desc ? `<div class="ds">${esc(it.desc)}</div>` : ""}</td>
            <td class="n">${won(it.qty)}${esc(it.unitLabel || s.unitLabel || "개")}</td>
            <td class="n">${it.unit == null ? (q.unitOnly ? '<span class="pend">별도 안내</span>' : "") : won(it.unit)}</td>
            ${q.unitOnly ? "" : `<td class="n">${money(it.amount)}</td>`}
          </tr>`).join("")}
        </tbody>
      </table>
    </section>`).join("");

  const combos = q.combos && q.combos.length ? `
    <section class="blk">
      <div class="blk-h"><h2>${esc(q.comboTitle || "조합별 금액")}</h2><span>${esc(q.comboSub || "")}</span></div>
      <table class="lines">
        <colgroup><col><col style="width:108px">${q.unitOnly ? "" : '<col style="width:128px">'}</colgroup>
        <thead><tr><th class="l">조합</th><th>${esc(q.setLabel || "1 SET")}</th>${q.unitOnly ? "" : `<th>${esc(won(q.sets))} ${esc(q.setUnit || "SET")}</th>`}</tr></thead>
        <tbody>${q.combos.map((c) => `
          <tr><td class="l">${esc(c.label)}${c.tag ? `<em>${esc(c.tag)}</em>` : ""}</td><td class="n">${money(c.set)}</td>${q.unitOnly ? "" : `<td class="n">${money(c.total)}</td>`}</tr>`).join("")}
        </tbody>
      </table>
    </section>` : "";

  const totals = !isOptions ? `
      <table class="sum">
        <tr><td>공급가액</td><td class="n">${money(q.supply)}</td></tr>
        <tr><td>부가세 (10%)</td><td class="n">${money(q.vat)}</td></tr>
        <tr class="grand"><td>합계</td><td class="n">${q.supply == null ? "" : won(q.supply + q.vat)}</td></tr>
      </table>` : "";

  const list = (title, arr) => arr && arr.length ? `
    <section class="blk"><div class="blk-h"><h2>${esc(title)}</h2></div>
      <dl class="terms">${arr.map((t) => Array.isArray(t)
        ? `<dt>${esc(t[0])}</dt><dd>${esc(t[1])}</dd>`
        : `<dt></dt><dd>${esc(t)}</dd>`).join("")}</dl></section>` : "";

  return `<!doctype html>
<html lang="ko"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>견적서 ${esc(q.no)} · ${esc(q.to.company)}</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Serif+KR:wght@500;600&display=swap">
<style>
  @page { size: A4; margin: 16mm 17mm 14mm; }
  :root { --ink:#16181b; --ink2:#3c4047; --mut:#80858d; --line:#d9dce0; --soft:#f5f5f3; }
  * { box-sizing: border-box; }
  html { background: #e9e9e6; }
  body { margin: 0; color: var(--ink); font: 400 11.5px/1.62 Pretendard, 'Apple SD Gothic Neo', 'Malgun Gothic', sans-serif;
    font-variant-numeric: tabular-nums; -webkit-print-color-adjust: exact; print-color-adjust: exact; word-break: keep-all; }
  .sheet { width: 210mm; min-height: 297mm; margin: 24px auto; background: #fff; padding: 20mm 18mm 18mm; position: relative; }
  @media print { html { background: #fff; } .sheet { width: auto; min-height: 0; margin: 0; padding: 0; } footer.foot { position: static !important; margin-top: 18px; } .blk-h { break-after: avoid; } tr { break-inside: avoid; } }
  @media screen and (max-width: 840px) { .sheet { width: auto; min-height: 0; margin: 0; padding: 28px 18px; } .parties { grid-template-columns: 1fr !important; } }

  header.top { display: flex; justify-content: space-between; align-items: flex-end; padding-bottom: 14px; border-bottom: 1.5px solid var(--ink); }
  .brand b { display: block; font-family: 'Noto Serif KR', serif; font-weight: 600; font-size: 21px; letter-spacing: .02em; }
  .brand span { font-size: 9.5px; letter-spacing: .28em; color: var(--mut); }
  .doc { text-align: right; }
  .doc h1 { margin: 0; font-family: 'Noto Serif KR', serif; font-weight: 600; font-size: 26px; letter-spacing: .5em; margin-right: -.5em; }
  .doc span { font-size: 10px; color: var(--mut); letter-spacing: .06em; }

  .meta { display: flex; gap: 28px; margin: 12px 0 22px; font-size: 10.5px; color: var(--ink2); }
  .meta b { font-weight: 600; color: var(--ink); margin-left: 6px; }

  .parties { display: grid; grid-template-columns: 1fr 1.15fr; gap: 22px; }
  .party h3 { margin: 0 0 6px; font-size: 10px; font-weight: 600; letter-spacing: .2em; color: var(--mut); }
  .party .to { font-size: 15px; font-weight: 600; padding: 6px 0 8px; border-bottom: 1px solid var(--line); }
  .party .to small { font-size: 12px; font-weight: 400; margin-left: 4px; }
  .party .msg { margin-top: 10px; color: var(--ink2); }
  .kv { width: 100%; border-collapse: collapse; }
  .kv th, .kv td { text-align: left; padding: 4px 0; border-bottom: 1px solid var(--line); vertical-align: top; font-size: 10.5px; }
  .kv th { width: 74px; font-weight: 400; color: var(--mut); }
  .kv td { color: var(--ink); }
  .seal { display: inline-block; margin-left: 8px; color: var(--mut); }

  .head-amt { margin: 22px 0 6px; padding: 14px 18px; background: var(--soft); border-left: 3px solid var(--ink); display: flex; justify-content: space-between; align-items: baseline; gap: 16px; flex-wrap: wrap; }
  .head-amts { margin: 22px 0 6px; display: grid; gap: 8px; }
  .head-amts .head-amt { margin: 0; }
  .head-amt .k { font-size: 10.5px; color: var(--ink2); }
  .head-amt .k small { display: block; color: var(--mut); font-size: 10px; }
  .head-amt .v { text-align: right; }
  .head-amt .v b { font-size: 22px; font-weight: 700; letter-spacing: -.01em; }
  .head-amt .v span { display: block; font-size: 10px; color: var(--mut); }

  .blk { margin-top: 22px; break-inside: avoid; }
  .blk-h { display: flex; align-items: baseline; gap: 10px; margin-bottom: 6px; }
  .blk-h h2 { margin: 0; font-size: 12.5px; font-weight: 700; }
  .blk-h span { font-size: 10.5px; color: var(--mut); }
  table.lines { width: 100%; border-collapse: collapse; table-layout: fixed; }
  .lines th { font-size: 10px; font-weight: 500; color: var(--mut); text-align: right; padding: 6px 8px; border-top: 1px solid var(--ink); border-bottom: 1px solid var(--line); }
  .lines th.l, .lines td.l { text-align: left; }
  .lines th:first-child { text-align: center; }
  .lines td { padding: 8px 8px; border-bottom: 1px solid var(--line); vertical-align: top; }
  .lines td.code { text-align: center; font-weight: 600; color: var(--ink2); }
  .lines td.n { text-align: right; white-space: nowrap; }
  .nm { font-weight: 600; }
  .nm em, .lines td.l em { font-style: normal; font-weight: 500; font-size: 9.5px; color: var(--ink2); margin-left: 8px; padding-left: 8px; border-left: 1px solid var(--line); }
  .ds { color: var(--ink2); font-size: 10.5px; margin-top: 2px; }
  .pend { color: var(--mut); }

  table.sum { width: 46%; margin: 10px 0 0 auto; border-collapse: collapse; }
  .sum td { padding: 5px 8px; border-bottom: 1px solid var(--line); }
  .sum .grand td { font-weight: 700; border-top: 1px solid var(--ink); border-bottom: 1.5px solid var(--ink); }

  dl.terms { display: grid; grid-template-columns: 74px 1fr; margin: 0; border-top: 1px solid var(--ink); }
  dl.terms dt, dl.terms dd { margin: 0; padding: 5px 0; border-bottom: 1px solid var(--line); font-size: 10.5px; }
  dl.terms dt { color: var(--mut); }
  dl.terms dd { color: var(--ink2); }

  .closing { margin-top: 28px; display: flex; justify-content: space-between; align-items: flex-end; }
  .closing p { margin: 0; color: var(--ink2); }
  .sign { text-align: right; }
  .sign b { font-family: 'Noto Serif KR', serif; font-weight: 600; font-size: 14px; }
  .sign span { color: var(--mut); margin-left: 10px; }
  footer.foot { position: absolute; left: 18mm; right: 18mm; bottom: 10mm; display: flex; justify-content: space-between; font-size: 9px; color: var(--mut); border-top: 1px solid var(--line); padding-top: 6px; }
  @media screen and (max-width: 840px) { footer.foot { position: static; margin-top: 24px; } }
</style></head>
<body><div class="sheet">
  <header class="top">
    <div class="brand"><b>${esc(sup.name)}</b><span>${esc(q.brandLine || "3D PRINTING · MANUFACTURING")}</span></div>
    <div class="doc"><h1>견적서</h1><span>QUOTATION</span></div>
  </header>
  <div class="meta"><span>견적번호<b>${esc(q.no)}</b></span><span>견적일<b>${esc(q.date)}</b></span><span>유효기간<b>${esc(q.validity || "견적일로부터 14일")}</b></span></div>

  <div class="parties">
    <div class="party">
      <h3>수신</h3>
      <div class="to">${esc(q.to.company)}<small>${esc(q.to.person || "")}</small></div>
      ${q.title ? `<table class="kv" style="margin-top:8px"><tr><th>건명</th><td>${esc(q.title)}</td></tr></table>` : ""}
      ${q.intro ? `<p class="msg">${esc(q.intro)}</p>` : ""}
    </div>
    <div class="party">
      <h3>공급자</h3>
      <table class="kv">
        <tr><th>상호</th><td>${esc(sup.name)}</td></tr>
        <tr><th>대표</th><td>${esc(sup.ceo)}<span class="seal">(인)</span></td></tr>
        <tr><th>사업자번호</th><td>${esc(sup.bizNo)}</td></tr>
        <tr><th>${esc(sup.addressLabel || "주소")}</th><td>${esc(sup.address)}</td></tr>
        <tr><th>연락처</th><td>${esc(sup.phone)} · ${esc(sup.email)}</td></tr>
      </table>
    </div>
  </div>

  ${q.headlines ? `<div class="head-amts">${q.headlines.map((h) => `
  <div class="head-amt">
    <div class="k">${esc(h.label)} <small>${esc(h.sub || "")}${h.sub ? " · " : ""}부가세 별도</small></div>
    <div class="v">${h.amount == null ? `<b class="pend">${esc(h.pend || "별도 안내")}</b>` : `<b>₩ ${won(h.amount)}</b><span>일금 ${hangulAmount(h.amount)}원정</span>`}</div>
  </div>`).join("")}</div>` : `
  <div class="head-amt">
    <div class="k">${q.unitOnly ? "단가" : "견적 금액"} <small>${esc(isOptions ? (q.headlineLabel ? `${q.headlineLabel} 기준 · ` : "") + "부가세 별도" : "부가세 별도")}</small></div>
    <div class="v">${q.unitOnly
      ? (q.headSet == null ? `<b class="pend">별도 안내</b>` : `<b>₩ ${won(q.headSet)}</b><span>${esc(q.setLabel || "1 SET")} 기준 · 수량 확정 후 합계 안내</span>`)
      : (q.supply == null ? `<b class="pend">별도 안내</b>` : `<b>₩ ${won(q.supply)}</b><span>일금 ${hangulAmount(q.supply)}원정</span>`)}</div>
  </div>`}

  ${sections}
  ${totals}
  ${combos}
  ${list("안내", q.notes)}
  ${list("거래 조건", q.terms)}

  <div class="closing">
    <p>${esc(q.closing || "위와 같이 견적합니다.")}</p>
    <div class="sign"><b>${esc(sup.name)}</b><span>대표 ${esc(sup.ceo)}</span></div>
  </div>
  <footer class="foot"><span>${esc(sup.name)} · ${esc(sup.phone)} · ${esc(sup.email)}</span><span>${esc(q.no)}</span></footer>
</div></body></html>`;
}

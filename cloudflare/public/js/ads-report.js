// 고객사 광고 리포트 대시보드(/ads/r/:token) — 서버가 실행되지 않는 데이터 블록(#adsData)에 넣어 둔
// 리포트 JSON 을 읽어 화면을 그린다. 모든 글자는 esc() 를 거친다(리포트 안의 키워드 · 캠페인 이름은 남이 지은 글자다).
(function () {
  "use strict";
  var app = document.getElementById("adsApp"), src = document.getElementById("adsData");
  if (!app || !src) return;
  var data;
  try { data = JSON.parse(src.textContent || "null") || {}; } catch (e) { app.innerHTML = '<p class="flash flash-err">리포트를 읽지 못했습니다.</p>'; return; }
  var R = data.report, NAME = data.name || "";

  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function n(v) { var x = Number(v); return isFinite(x) ? x : 0; }
  function won(v) { return Math.round(n(v)).toLocaleString("ko-KR") + "원"; }
  function pct(v) { return Math.round(n(v) * 100).toLocaleString("ko-KR") + "%"; }
  function cnt(v) { return Math.round(n(v)).toLocaleString("ko-KR"); }
  var VCLS = { "증액": "v-up", "유지": "v-keep", "감액": "v-down", "중단 검토": "v-stop", "판단 보류": "v-wait" };
  var VCOL = { "증액": "#16a34a", "유지": "#0284c7", "감액": "#d97706", "중단 검토": "#dc2626", "판단 보류": "#94a3b8" };
  var VERDICTS = ["증액", "유지", "감액", "중단 검토", "판단 보류"];
  function badge(v) { return '<span class="ads-v ' + (VCLS[v] || "v-wait") + '">' + esc(v || "판단 보류") + "</span>"; }
  function panel(inner, cls) { return '<section class="ads-panel' + (cls ? " " + cls : "") + '">' + inner + "</section>"; }
  function kpi(t, v, s, tone) { return '<div class="ads-kpi"><span class="ads-kpi-k">' + esc(t) + '</span><b class="ads-kpi-v' + (tone ? " " + tone : "") + '">' + esc(v) + '</b><span class="ads-kpi-s">' + esc(s) + "</span></div>"; }

  if (!R || typeof R !== "object") { app.innerHTML = panel("<h1 class=\"ads-h2\">" + esc(NAME) + " 님</h1><p>아직 리포트가 준비되지 않았습니다. 내일 아침에 다시 확인해 주세요.</p>"); return; }

  var t = R.totals || {}, y = R.yesterday || {}, p = R.period || {}, st = R.settings || {};
  var days = n(p.days) || 14;
  // efficiency = 전환 추적이 없는 계정. 이익 · ROAS 가 0 으로 와서 뜻이 없으므로 감추고 클릭 효율로만 보여 준다.
  // 옛 리포트에는 mode · alerts 가 없다 → 이익 기준 · 경고 없음으로 본다.
  var EFF = R.mode === "efficiency";
  var alerts = (Array.isArray(R.alerts) ? R.alerts : []).filter(function (a) { return a && typeof a === "object"; });
  var alertBox = alerts.length ? '<div class="ads-alerts">' + alerts.map(function (a) {
    return '<div class="ads-alert ' + (a.level === "높음" ? "is-high" : "is-warn") + '" role="alert"><b>⚠️ ' + esc(a.title) + "</b>" + (a.detail ? "<p>" + esc(a.detail) + "</p>" : "") + "</div>";
  }).join("") + "</div>" : "";
  var effNote = EFF ? '<div class="ads-alert is-info"><b>이 계정은 전환 추적이 설정돼 있지 않습니다</b><p>그래서 광고로 실제 남은 돈(이익)은 계산할 수 없고, 클릭 효율로만 판단했습니다. ' +
    "네이버 광고시스템에서 <b>전환 추적(프리미엄 로그 분석)</b>을 설정하면 다음 리포트부터 키워드별 실제 이익까지 계산해 드립니다.</p></div>" : "";
  var head = '<div class="ads-reporthead"><div><p class="ads-eyebrow">유어팀 광고 리포트</p><h1 class="ads-h2">' + esc(NAME) + " 님 네이버 광고</h1>" +
    '<p class="ads-muted ads-small">' + esc(p.since || "") + " ~ " + esc(p.until || "") + " (" + esc(days) + "일) · 마진 " + esc(st.margin != null ? st.margin : "-") + "% 기준</p></div>" +
    '<p class="ads-muted ads-small">업데이트 ' + esc(String(R.generatedAt || "").replace("T", " ").slice(0, 16)) + "</p></div>";
  var kpis = '<div class="ads-kpis">' +
    kpi("어제 광고비", won(y.cost), "클릭 " + cnt(y.clk) + "회 · 전환매출 " + won(y.sales)) +
    kpi(days + "일 광고비", won(t.cost), "클릭 " + cnt(t.clk) + "회 · 클릭당 " + won(n(t.clk) ? n(t.cost) / n(t.clk) : 0)) +
    (EFF
      ? kpi("전환 추적", "설정 안 됨", "이익 계산 불가 · 클릭 효율로만 판단", "is-warn") +
        kpi("아낄 수 있는 돈", "약 " + won(R.saving), "효율 낮은 키워드를 줄였을 때 (같은 기간 기준)", "is-up")
      : kpi("네이버 표시 ROAS", pct(t.roas), "전환매출 " + won(t.sales) + " · 손익분기 " + pct(R.breakEvenRoas), "is-warn") +
        kpi("광고로 실제 남은 돈", won(t.profit), "손해 중인 광고비 " + won(R.lossCost), n(t.profit) >= 0 ? "is-up" : "is-down")) + "</div>";
  var text = R.aiComment || (Array.isArray(R.summary) ? R.summary.join("\n") : "");
  var comment = panel('<h2 class="ads-h3">' + (R.aiComment ? "AI 코멘트" : "분석 요약") + '</h2><div class="ads-summary">' + esc(text) + "</div>" +
    (n(R.saving) > 0 ? '<p class="ads-saving">추천대로 조정하면 같은 기간 기준 약 ' + won(R.saving) + "의 광고비를 아낄 수 있습니다.</p>" : ""));
  var charts = '<div class="ads-two">' + panel('<h2 class="ads-h3">' + (EFF ? "일별 광고비 · 클릭" : "일별 광고비 · 전환매출 · 실제 이익") + '</h2><div id="c1" class="ads-chart"></div>') +
    panel('<h2 class="ads-h3">광고비가 어디로 가나</h2><div id="c2" class="ads-chart"></div>') + "</div>";
  var camps = Array.isArray(R.campaigns) ? R.campaigns : [];
  var campTable = camps.length ? panel('<h2 class="ads-h3">캠페인별</h2><div class="table-scroll"><table class="ads-table"><thead><tr><th>캠페인</th><th>광고비</th><th>클릭</th>' + (EFF ? "" : "<th>실제 ROAS</th><th>실제 이익</th>") + '<th class="ads-l">판단</th></tr></thead><tbody>' +
    camps.map(function (c) {
      return "<tr><td class=\"ads-name\">" + esc(c.name) + "</td><td>" + won(c.cost) + "</td><td>" + cnt(c.clk) + "</td>" +
        (EFF ? "" : "<td>" + pct(c.realRoas) + '</td><td class="' + (n(c.profit) >= 0 ? "ads-up" : "ads-down") + '"><b>' + won(c.profit) + "</b></td>") +
        '<td class="ads-l">' + badge(c.verdict) + "</td></tr>";
    }).join("") + "</tbody></table></div>") : "";
  var actions = panel('<div class="ads-row ads-filters"><h2 class="ads-h3">키워드 · 광고그룹별 추천 조치</h2>' +
    '<select id="vf" aria-label="판단으로 거르기"><option value="">전체</option>' + VERDICTS.map(function (v) { return "<option>" + esc(v) + "</option>"; }).join("") + "</select>" +
    '<input id="q" type="search" placeholder="검색" aria-label="이름 검색" /></div>' +
    '<div class="table-scroll"><table class="ads-table"><thead><tr><th>이름</th><th>광고비</th><th>클릭</th>' + (EFF ? "<th>클릭당</th>" : "<th>전환매출</th><th>실제 ROAS</th><th>실제 이익</th>") + '<th class="ads-l">판단 · 할 일</th></tr></thead><tbody id="tb"></tbody></table></div><p id="tn" class="ads-muted ads-small"></p>');
  var sugs = Array.isArray(R.suggestions) ? R.suggestions : [];
  var sug = sugs.length ? panel('<h2 class="ads-h3">새로 추가해 볼 만한 키워드</h2><p class="ads-muted ads-small">잘 되는 키워드(' + esc((R.hints || []).join(", ")) + ")와 연관된 키워드 중 아직 안 쓰는 것 · 월간 검색수 순</p>" +
    '<div class="ads-sugs">' + sugs.map(function (s) {
      return '<div class="ads-sug"><b>' + esc(s.keyword) + '</b><span class="ads-muted">월 ' + cnt(s.monthly) + "회" + (s.comp ? " · 경쟁 " + esc(s.comp) : "") + "</span></div>";
    }).join("") + "</div>") : "";
  app.innerHTML = alertBox + panel(head) + effNote + kpis + comment + charts + campTable + actions + sug +
    '<p class="ads-muted ads-small ads-center">광고 설정은 자동으로 바뀌지 않습니다. 추천 조치는 담당자와 상의한 뒤 반영됩니다.' + (EFF ? "" : " · 실제 이익 = 전환매출 × 마진율 − 광고비") + "</p>";

  var items = Array.isArray(R.items) ? R.items : [];
  function renderTable() {
    var v = document.getElementById("vf").value, q = document.getElementById("q").value.trim().toLowerCase();
    var rows = items.filter(function (i) { return (!v || i.verdict === v) && (!q || (String(i.name || "") + " " + String(i.campaign || "")).toLowerCase().indexOf(q) >= 0); });
    document.getElementById("tb").innerHTML = rows.map(function (i) {
      return '<tr><td class="ads-name">' + esc(i.name) + '<span class="ads-sub2">' + esc(i.campaign) + (i.level === "adgroup" ? " · 광고그룹" : "") + "</span></td>" +
        "<td>" + won(i.cost) + "</td><td>" + cnt(i.clk) + "</td>" +
        (EFF ? "<td>" + won(n(i.clk) ? n(i.cost) / n(i.clk) : 0) + "</td>"
          : "<td class=\"ads-muted\">" + won(i.sales) + "</td><td><b>" + pct(i.realRoas) + "</b></td>" +
            '<td class="' + (n(i.profit) >= 0 ? "ads-up" : "ads-down") + '"><b>' + won(i.profit) + "</b></td>") +
        '<td class="ads-l">' + badge(i.verdict) + '<span class="ads-act">' + esc(i.action) + "</span>" + (i.note ? '<span class="ads-sub2">' + esc(i.note) + "</span>" : "") + "</td></tr>";
    }).join("") || '<tr><td colspan="' + (EFF ? 5 : 7) + '" class="ads-empty">해당 항목이 없습니다</td></tr>';
    var total = n(R.itemCount);
    document.getElementById("tn").textContent = rows.length.toLocaleString("ko-KR") + "개" + (total > items.length ? " (전체 " + total.toLocaleString("ko-KR") + "개 중 광고비 상위 " + items.length + "개)" : "");
  }
  document.getElementById("vf").addEventListener("change", renderTable);
  document.getElementById("q").addEventListener("input", renderTable);
  renderTable();

  if (window.AdsChart) {
    var D = Array.isArray(R.daily) ? R.daily : [];
    var rowsD = D.map(function (d) { return { label: String(d.date || "").slice(5), cost: n(d.cost), sales: n(d.sales), profit: n(d.profit), clk: n(d.clk), conv: n(d.conv) }; });
    // 효율 모드에서는 이익 선이 늘 0 이라 그리지 않는다. 클릭은 원 단위가 아니어서 광고비와 한 축에 섞지 않는다.
    window.AdsChart.daily(document.getElementById("c1"), rowsD, EFF
      ? [{ key: "cost", label: "광고비", type: "bar", color: "#cbd5e1" }]
      : [{ key: "cost", label: "광고비", type: "bar", color: "#cbd5e1" },
        { key: "sales", label: "전환매출", type: "line", color: "#d97706" },
        { key: "profit", label: "실제 이익", type: "line", color: "#059669" }], {
        extra: function (r) { return "클릭 " + cnt(r.clk) + "회" + (r.conv ? " · 전환 " + cnt(r.conv) + "건" : ""); },
      });
    var bv = R.byVerdict || {};
    window.AdsChart.donut(document.getElementById("c2"), VERDICTS.map(function (v) { return { label: v, value: n((bv[v] || {}).cost), color: VCOL[v] }; }));
  }
})();

// 고객사 광고 리포트 대시보드(/ads/r/:token) — 서버가 실행되지 않는 데이터 블록(#adsData)에 넣어 둔
// {name, report(네이버), coupang} 을 읽어 그린다. 모든 글자는 esc() 를 거친다(키워드 · 캠페인 이름은 남이 지은 글자다).
//
// 탭: 합계(둘 다 있을 때) · 네이버 · 쿠팡 — 자료가 있는 탭만 보인다.
// 옛 리포트에는 mode · alerts 가 없다 → 이익 기준 · 경고 없음으로 본다.
(function () {
  "use strict";
  var app = document.getElementById("adsApp"), src = document.getElementById("adsData");
  if (!app || !src) return;
  var data;
  try { data = JSON.parse(src.textContent || "null") || {}; } catch (e) { app.innerHTML = '<p class="flash flash-err">리포트를 읽지 못했습니다.</p>'; return; }
  var R = data.report && typeof data.report === "object" ? data.report : null;
  var C = data.coupang && typeof data.coupang === "object" ? data.coupang : null;
  var NAME = data.name || "";
  var ACTS = arr0(data.actions), BASE = String(data.base || ""), CSRF = String(data.csrf || "");
  function arr0(v) { return Array.isArray(v) ? v : []; }
  // 이미 조치한 항목 — "조치함 ✓" 로 보인다
  var MARKED = {};
  ACTS.forEach(function (a) { MARKED[a.platform + "\u0000" + a.itemName + "\u0000" + a.campaign] = a; });

  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function n(v) { var x = Number(v); return isFinite(x) ? x : 0; }
  function won(v) { return Math.round(n(v)).toLocaleString("ko-KR") + "원"; }
  function pct(v) { return Math.round(n(v) * 100).toLocaleString("ko-KR") + "%"; }
  function cnt(v) { return Math.round(n(v)).toLocaleString("ko-KR"); }
  function arr(v) { return Array.isArray(v) ? v : []; }
  var VCLS = { "증액": "v-up", "유지": "v-keep", "감액": "v-down", "중단 검토": "v-stop", "판단 보류": "v-wait" };
  var VCOL = { "증액": "#16a34a", "유지": "#0284c7", "감액": "#d97706", "중단 검토": "#dc2626", "판단 보류": "#94a3b8" };
  var VERDICTS = ["증액", "유지", "감액", "중단 검토", "판단 보류"];
  function badge(v) { return '<span class="ads-v ' + (VCLS[v] || "v-wait") + '">' + esc(v || "판단 보류") + "</span>"; }
  function panel(inner, cls) { return '<section class="ads-panel' + (cls ? " " + cls : "") + '">' + inner + "</section>"; }
  function kpi(t, v, s, tone) { return '<div class="ads-kpi"><span class="ads-kpi-k">' + esc(t) + '</span><b class="ads-kpi-v' + (tone ? " " + tone : "") + '">' + esc(v) + '</b><span class="ads-kpi-s">' + esc(s) + "</span></div>"; }
  function tone(v) { return n(v) >= 0 ? "ads-up" : "ads-down"; }
  var after = []; // 화면에 붙인 뒤에 할 일(차트 · 표 이벤트)

  // 걸러 볼 수 있는 표 — rows: 항목 배열, cols: [[머리글, 칸 그리기]]
  var tableN = 0;
  function filterTable(title, groups, cols, extraTop) {
    var id = "t" + (++tableN), g0 = groups[0];
    var sel = groups.length > 1 ? '<select data-g aria-label="묶는 기준">' + groups.map(function (g, i) { return '<option value="' + i + '">' + esc(g.label) + "</option>"; }).join("") + "</select>" : "";
    var html = panel('<div class="ads-row ads-filters"><h2 class="ads-h3">' + esc(title) + "</h2>" + sel +
      '<select data-v aria-label="판단으로 거르기"><option value="">전체</option>' + VERDICTS.map(function (v) { return "<option>" + esc(v) + "</option>"; }).join("") + "</select>" +
      '<input data-q type="search" placeholder="검색" aria-label="이름 검색" /></div>' + (extraTop || "") +
      '<div class="table-scroll"><table class="ads-table"><thead><tr>' + cols.map(function (c, i) { return "<th" + (i === cols.length - 1 ? ' class="ads-l"' : "") + ">" + esc(c[0]) + "</th>"; }).join("") +
      '</tr></thead><tbody data-b></tbody></table></div><p data-n class="ads-muted ads-small"></p>');
    after.push(function () {
      var box = document.getElementById(id) || document.querySelector('[data-tbl="' + id + '"]');
      var root = box, g = root.querySelector("[data-g]"), v = root.querySelector("[data-v]"), q = root.querySelector("[data-q]");
      function draw() {
        var grp = groups[g ? Number(g.value) : 0] || g0, vv = v.value, qq = q.value.trim().toLowerCase();
        var rows = arr(grp.rows).filter(function (i) { return (!vv || i.verdict === vv) && (!qq || (String(i.name || "") + " " + String(i.campaign || "")).toLowerCase().indexOf(qq) >= 0); });
        root.querySelector("[data-b]").innerHTML = rows.map(function (i) { return "<tr>" + cols.map(function (c, k) { return "<td" + (k === cols.length - 1 ? ' class="ads-l"' : "") + ">" + c[1](i, grp) + "</td>"; }).join("") + "</tr>"; }).join("") ||
          '<tr><td colspan="' + cols.length + '" class="ads-empty">해당 항목이 없습니다</td></tr>';
        root.querySelector("[data-n]").textContent = rows.length.toLocaleString("ko-KR") + "개" + (grp.note ? " " + grp.note : "");
      }
      [g, v].forEach(function (el) { if (el) el.addEventListener("change", draw); });
      q.addEventListener("input", draw);
      draw();
    });
    return html.replace('<section class="ads-panel">', '<section class="ads-panel" id="' + id + '">');
  }
  function nameCell(i, grp) { return '<span class="ads-name">' + esc(i.name) + "</span>" + (grp && grp.showCamp === false ? "" : '<span class="ads-sub2">' + esc(i.campaign) + (i.level === "adgroup" ? " · 광고그룹" : "") + "</span>"); }
  function markBtn(platform, id, i) {
    if (!id || !BASE) return "";
    var done = MARKED[platform + "\u0000" + (i.name || "") + "\u0000" + (i.campaign || "")];
    if (done) return '<span class="ads-marked" title="' + esc(done.action) + '">조치함 ✓</span>';
    return '<button type="button" class="ads-mark" data-mark-platform="' + platform + '" data-mark-id="' + esc(id) + '" data-mark-name="' + esc(i.name) + '">조치함</button>';
  }
  function verdictCell(i, grp) {
    var mark = grp && grp.platform === "coupang" ? markBtn("coupang", grp.key + "|" + (i.campaign || "") + "|" + (i.name || ""), i)
      : grp && grp.platform === "naver" ? markBtn("naver", i.id != null ? String(i.id) : "", i) : "";
    return badge(i.verdict) + '<span class="ads-act">' + esc(i.action) + "</span>" + mark + (i.note ? '<span class="ads-sub2">' + esc(i.note) + "</span>" : "");
  }
  function chartBox(title, id) { return panel('<h2 class="ads-h3">' + esc(title) + '</h2><div id="' + id + '" class="ads-chart"></div>'); }
  function donutData(bv) { return VERDICTS.map(function (v) { return { label: v, value: n((bv || {})[v] && bv[v].cost), color: VCOL[v] }; }); }

  // ===================== 네이버 =====================
  var EFF = !!(R && R.mode === "efficiency");
  function naverPane() {
    var t = R.totals || {}, y = R.yesterday || {}, p = R.period || {}, st = R.settings || {};
    var days = n(p.days) || 14;
    var head = panel('<div class="ads-reporthead"><div><p class="ads-eyebrow">유어팀 광고 리포트</p><h1 class="ads-h2">' + esc(NAME) + " 님 네이버 광고</h1>" +
      '<p class="ads-muted ads-small">' + esc(p.since || "") + " ~ " + esc(p.until || "") + " (" + esc(days) + "일) · 마진 " + esc(st.margin != null ? st.margin : "-") + "% 기준</p></div>" +
      '<p class="ads-muted ads-small">업데이트 ' + esc(String(R.generatedAt || "").replace("T", " ").slice(0, 16)) + "</p></div>");
    var effNote = EFF ? '<div class="ads-alert is-info"><b>이 계정은 전환 추적이 설정돼 있지 않습니다</b><p>그래서 광고로 실제 남은 돈(이익)은 계산할 수 없고, 클릭 효율로만 판단했습니다. ' +
      "네이버 광고시스템에서 <b>전환 추적(프리미엄 로그 분석)</b>을 설정하면 다음 리포트부터 키워드별 실제 이익까지 계산해 드립니다.</p></div>" : "";
    var kpis = '<div class="ads-kpis">' +
      kpi("어제 광고비", won(y.cost), "클릭 " + cnt(y.clk) + "회 · 전환매출 " + won(y.sales)) +
      kpi(days + "일 광고비", won(t.cost), "클릭 " + cnt(t.clk) + "회 · 클릭당 " + won(n(t.clk) ? n(t.cost) / n(t.clk) : 0)) +
      (EFF
        ? kpi("전환 추적", "설정 안 됨", "이익 계산 불가 · 클릭 효율로만 판단", "is-warn") +
          kpi("아낄 수 있는 돈", "약 " + won(R.saving), "효율 낮은 키워드를 줄였을 때 (같은 기간 기준)", "is-up")
        : kpi("네이버 표시 ROAS", pct(t.roas), "전환매출 " + won(t.sales) + " · 손익분기 " + pct(R.breakEvenRoas), "is-warn") +
          kpi("광고로 실제 남은 돈", won(t.profit), "손해 중인 광고비 " + won(R.lossCost), n(t.profit) >= 0 ? "is-up" : "is-down")) + "</div>";
    var text = R.aiComment || arr(R.summary).join("\n");
    var comment = panel('<h2 class="ads-h3">' + (R.aiComment ? "AI 코멘트" : "분석 요약") + '</h2><div class="ads-summary">' + esc(text) + "</div>" +
      (n(R.saving) > 0 ? '<p class="ads-saving">추천대로 조정하면 같은 기간 기준 약 ' + won(R.saving) + "의 광고비를 아낄 수 있습니다.</p>" : ""));
    var charts = '<div class="ads-two">' + chartBox(EFF ? "일별 광고비" : "일별 광고비 · 전환매출 · 실제 이익", "nv-c1") + chartBox("광고비가 어디로 가나", "nv-c2") + "</div>";
    var camps = arr(R.campaigns);
    var campTable = camps.length ? panel('<h2 class="ads-h3">캠페인별</h2><div class="table-scroll"><table class="ads-table"><thead><tr><th>캠페인</th><th>광고비</th><th>클릭</th>' + (EFF ? "" : "<th>실제 ROAS</th><th>실제 이익</th>") + '<th class="ads-l">판단</th></tr></thead><tbody>' +
      camps.map(function (c) {
        return '<tr><td class="ads-name">' + esc(c.name) + "</td><td>" + won(c.cost) + "</td><td>" + cnt(c.clk) + "</td>" +
          (EFF ? "" : "<td>" + pct(c.realRoas) + '</td><td class="' + tone(c.profit) + '"><b>' + won(c.profit) + "</b></td>") + '<td class="ads-l">' + badge(c.verdict) + "</td></tr>";
      }).join("") + "</tbody></table></div>") : "";
    var items = arr(R.items), total = n(R.itemCount);
    var cols = [["이름", nameCell], ["광고비", function (i) { return won(i.cost); }], ["클릭", function (i) { return cnt(i.clk); }]].concat(EFF
      ? [["클릭당", function (i) { return won(n(i.clk) ? n(i.cost) / n(i.clk) : 0); }]]
      : [["전환매출", function (i) { return '<span class="ads-muted">' + won(i.sales) + "</span>"; }], ["실제 ROAS", function (i) { return "<b>" + pct(i.realRoas) + "</b>"; }],
        ["실제 이익", function (i) { return '<b class="' + tone(i.profit) + '">' + won(i.profit) + "</b>"; }]]).concat([["판단 · 할 일", verdictCell]]);
    var actions = filterTable("키워드 · 광고그룹별 추천 조치", [{ label: "키워드", rows: items, platform: "naver", note: total > items.length ? "(전체 " + total.toLocaleString("ko-KR") + "개 중 광고비 상위 " + items.length + "개)" : "" }], cols);
    var sugs = arr(R.suggestions);
    var sug = sugs.length ? panel('<h2 class="ads-h3">새로 추가해 볼 만한 키워드</h2><p class="ads-muted ads-small">잘 되는 키워드(' + esc(arr(R.hints).join(", ")) + ")와 연관된 키워드 중 아직 안 쓰는 것 · 월간 검색수 순</p>" +
      '<div class="ads-sugs">' + sugs.map(function (s) {
        return '<div class="ads-sug"><b>' + esc(s.keyword) + '</b><span class="ads-muted">월 ' + cnt(s.monthly) + "회" + (s.comp ? " · 경쟁 " + esc(s.comp) : "") + "</span></div>";
      }).join("") + "</div>") : "";
    after.push(function () {
      if (!window.AdsChart) return;
      var rowsD = arr(R.daily).map(function (d) { return { label: String(d.date || "").slice(5), cost: n(d.cost), sales: n(d.sales), profit: n(d.profit), clk: n(d.clk), conv: n(d.conv) }; });
      // 효율 모드에서는 이익 선이 늘 0 이라 그리지 않는다
      window.AdsChart.daily(document.getElementById("nv-c1"), rowsD, EFF
        ? [{ key: "cost", label: "광고비", type: "bar", color: "#cbd5e1" }]
        : [{ key: "cost", label: "광고비", type: "bar", color: "#cbd5e1" }, { key: "sales", label: "전환매출", type: "line", color: "#d97706" },
          { key: "profit", label: "실제 이익", type: "line", color: "#059669" }],
        { extra: function (r) { return "클릭 " + cnt(r.clk) + "회" + (r.conv ? " · 전환 " + cnt(r.conv) + "건" : ""); } });
      window.AdsChart.donut(document.getElementById("nv-c2"), donutData(R.byVerdict));
    });
    return head + effNote + kpis + comment + charts + campTable + actions + sug +
      '<p class="ads-muted ads-small ads-center">광고 설정은 자동으로 바뀌지 않습니다. 추천 조치는 담당자와 상의한 뒤 반영됩니다.' + (EFF ? "" : " · 실제 이익 = 전환매출 × 마진율 − 광고비") + "</p>";
  }

  // ===================== 쿠팡 =====================
  function coupangPane() {
    var t = C.totals || {}, p = C.period || {}, st = C.settings || {};
    var head = panel('<div class="ads-reporthead"><div><p class="ads-eyebrow">유어팀 광고 리포트</p><h1 class="ads-h2">' + esc(NAME) + " 님 쿠팡 광고</h1>" +
      '<p class="ads-muted ads-small">' + (p.since ? esc(p.since) + " ~ " + esc(p.until) + " · " : "") + "마진 " + esc(st.margin != null ? st.margin : "-") + "% · " +
      (st.basis === "dSales1" ? "직접 전환 1일" : st.basis === "tSales14" ? "쿠팡 표시 그대로" : "직접 전환 14일") + " 기준" + (st.vat ? " · 광고비 부가세 포함" : "") + "</p></div>" +
      '<p class="ads-muted ads-small">올린 날 ' + esc(String(C.uploadedAt || "").replace("T", " ").slice(0, 16)) + "</p></div>" +
      '<p class="ads-muted ads-small">쿠팡은 광고 데이터를 자동으로 가져올 수 없어, 쿠팡 광고센터에서 받은 보고서' + (C.fileName ? "(" + esc(C.fileName) + ")" : "") + " 기준입니다. 매일 바뀌지 않습니다.</p>");
    var kpis = '<div class="ads-kpis">' +
      kpi("광고비", won(t.cost), "클릭 " + cnt(t.clk) + "회 · 클릭당 " + won(n(t.clk) ? n(t.cost) / n(t.clk) : 0)) +
      kpi("쿠팡 표시 ROAS", pct(t.roas), "표시 매출 " + won(t.reported), "is-warn") +
      kpi("실제 ROAS", pct(t.realRoas), "허수 비율 " + pct(t.fakeRatio) + " · 손익분기 " + pct(C.breakEvenRoas), n(t.profit) >= 0 ? "is-up" : "is-down") +
      kpi("광고로 실제 남은 돈", won(t.profit), "손해 중인 광고비 " + won(C.lossCost), n(t.profit) >= 0 ? "is-up" : "is-down") + "</div>";
    var sum = panel('<h2 class="ads-h3">분석 요약</h2><div class="ads-summary">' + esc(arr(C.summary).join("\n")) + "</div>" +
      (n(C.saving) > 0 ? '<p class="ads-saving">추천대로 조정하면 같은 기간 기준 약 ' + won(C.saving) + "의 광고비를 아낄 수 있습니다.</p>" : ""));
    var charts = '<div class="ads-two">' + chartBox("일별 광고비 · 실제 이익", "cp-c1") + chartBox("광고비가 어디로 가나", "cp-c2") + "</div>";
    var groups = [["keywords", "키워드별"], ["products", "상품별"], ["campaigns", "캠페인별"]]
      .filter(function (g) { return arr(C[g[0]]).length; })
      .map(function (g) { return { label: g[1], rows: C[g[0]], showCamp: g[0] !== "campaigns", platform: "coupang", key: g[0] }; });
    var cols = [["이름", nameCell], ["광고비", function (i) { return won(i.cost); }], ["클릭", function (i) { return cnt(i.clk); }],
      ["표시 ROAS", function (i) { return '<span class="ads-muted">' + pct(n(i.cost) ? n(i.reported) / n(i.cost) : 0) + "</span>"; }],
      ["실제 ROAS", function (i) { return "<b>" + pct(i.realRoas) + "</b>"; }],
      ["실제 이익", function (i) { return '<b class="' + tone(i.profit) + '">' + won(i.profit) + "</b>"; }], ["판단 · 할 일", verdictCell]];
    var table = groups.length ? filterTable("추천 조치", groups, cols) : "";
    after.push(function () {
      if (!window.AdsChart) return;
      window.AdsChart.daily(document.getElementById("cp-c1"), arr(C.daily).map(function (d) { return { label: String(d.date || "").slice(5), cost: n(d.cost), profit: n(d.profit), reported: n(d.reported) }; }),
        [{ key: "cost", label: "광고비", type: "bar", color: "#cbd5e1" }, { key: "reported", label: "쿠팡 표시 매출", type: "line", color: "#d97706" }, { key: "profit", label: "실제 이익", type: "line", color: "#059669" }]);
      window.AdsChart.donut(document.getElementById("cp-c2"), donutData(C.byVerdict));
    });
    return head + kpis + sum + charts + table + '<p class="ads-muted ads-small ads-center">실제 이익 = 인정 매출 × 마진율 − 광고비 · 허수 = 쿠팡이 보여 주는 매출 중 광고 효과로 인정하지 않은 몫</p>';
  }

  // ===================== 합계 =====================
  function sumPane() {
    var nt = R.totals || {}, ct = C.totals || {}, np = R.period || {}, cp = C.period || {};
    var cost = n(nt.cost) + n(ct.cost);
    var profitKpi = EFF
      ? kpi("실제 남은 돈", "쿠팡만 " + won(ct.profit), "네이버는 전환 추적이 없어 이익을 알 수 없습니다", n(ct.profit) >= 0 ? "is-up" : "is-down")
      : kpi("광고로 실제 남은 돈", won(n(nt.profit) + n(ct.profit)), "네이버 " + won(nt.profit) + " · 쿠팡 " + won(ct.profit), n(nt.profit) + n(ct.profit) >= 0 ? "is-up" : "is-down");
    var kpis = '<div class="ads-kpis">' + kpi("광고비 합계", won(cost), "네이버 " + won(nt.cost) + " · 쿠팡 " + won(ct.cost)) + profitKpi +
      kpi("손해 중인 광고비", won((EFF ? 0 : n(R.lossCost)) + n(C.lossCost)), EFF ? "쿠팡만" : "네이버 + 쿠팡", "is-warn") +
      kpi("아낄 수 있는 광고비", "약 " + won(n(R.saving) + n(C.saving)), "추천대로 조정했을 때", "is-up") + "</div>";
    var row = function (label, per, t, profit) { return "<tr><td>" + esc(label) + '</td><td class="ads-muted">' + esc(per) + "</td><td>" + won(t.cost) + "</td><td>" + profit + "</td></tr>"; };
    var table = panel('<h2 class="ads-h3">매체별</h2><div class="table-scroll"><table class="ads-table"><thead><tr><th>매체</th><th>기간</th><th>광고비</th><th class="ads-l">실제 이익</th></tr></thead><tbody>' +
      row("네이버 검색광고", (np.since || "") + " ~ " + (np.until || ""), nt, EFF ? '<span class="ads-muted">전환 추적 없음</span>' : '<b class="' + tone(nt.profit) + '">' + won(nt.profit) + "</b>") +
      row("쿠팡 광고", cp.since ? cp.since + " ~ " + cp.until : "올린 보고서 기간", ct, '<b class="' + tone(ct.profit) + '">' + won(ct.profit) + "</b>") +
      '</tbody></table></div><p class="ads-muted ads-small">두 매체의 기간이 다를 수 있습니다. 네이버는 매일 아침 최근 ' + esc(n(np.days) || 14) + "일, 쿠팡은 올린 보고서의 기간입니다.</p>");
    var head = panel('<p class="ads-eyebrow">유어팀 광고 리포트</p><h1 class="ads-h2">' + esc(NAME) + " 님 광고 합계</h1>");
    return head + kpis + table;
  }

  // ===================== 조치 기록과 효과 =====================
  function actionsPanel() {
    if (!ACTS.length) return "";
    var rows = ACTS.map(function (a) {
      var e = a.effect || {}, b = e.before || {}, af = e.after || {};
      var eff = e.measuring ? '<span class="ads-muted">효과 측정 중 (' + cnt(e.daysLeft) + "일 남음)</span>"
        : "하루 광고비 " + won(b.cost) + " → " + won(af.cost) + (R && R.mode === "efficiency" ? "" : "<br>하루 이익 " + won(b.profit) + " → " + won(af.profit)) +
          "<br>" + (n(e.saved) >= 0 ? '<b class="ads-up">아낀 광고비 약 ' + won(e.saved) + "</b>" : '<b class="ads-down">광고비 ' + won(-n(e.saved)) + " 증가</b>") +
          (e.gone ? ' <span class="ads-muted">(최신 리포트에 없음 — 꺼진 것으로 봄)</span>' : "");
      return "<tr><td>" + esc(String(a.doneAt || "").slice(0, 10)) + '<span class="ads-sub2">' + (a.by === "operator" ? "담당자" : "사장님") + "</span></td>" +
        '<td class="ads-name">' + esc(a.itemName) + '<span class="ads-sub2">' + (a.platform === "coupang" ? "쿠팡" : "네이버") + " · " + esc(a.campaign) + "</span></td>" +
        "<td>" + esc(a.action) + (a.memo ? '<span class="ads-sub2">' + esc(a.memo) + "</span>" : "") + "</td>" +
        '<td class="ads-l">' + eff + (a.canDelete ? ' <button type="button" class="ads-mark" data-unmark="' + esc(a.id) + '">지우기</button>' : "") + "</td></tr>";
    }).join("");
    return panel('<div class="ads-row"><h2 class="ads-h3">조치 기록과 효과</h2><div>조치로 아낀 광고비 합계 <span class="ads-saved-total">' + won(data.saved) + "</span></div></div>" +
      '<div class="table-scroll"><table class="ads-table ads-left"><thead><tr><th>날짜</th><th>항목</th><th>조치</th><th class="ads-l">조치 전 → 후 (하루 평균)</th></tr></thead><tbody>' + rows + "</tbody></table></div>" +
      '<p class="ads-muted ads-small">조치한 날부터 리포트 한 기간(보통 14일)이 다 지나야 효과를 잽니다. 아낀 광고비 ≈ (조치 전 하루 광고비 − 조치 후 하루 광고비) × 조치 뒤 지난 날수.</p>');
  }
  function monthsPanel() {
    var ms = arr0(data.months);
    if (!ms.length || !BASE) return "";
    return panel('<h2 class="ads-h3">월간 보고서</h2><div class="ads-months">' + ms.map(function (m) {
      return '<a class="btn btn-ghost btn-xs" href="' + esc(BASE + "/m/" + m) + '">' + esc(m.slice(0, 4)) + "년 " + Number(m.slice(5)) + "월</a>";
    }).join("") + '</div><p class="ads-muted ads-small">열어서 \'PDF로 저장\' 을 누르면 파일로 받을 수 있습니다.</p>');
  }
  // 조치함 — 고른 내용을 이 사이트로 보낸다(CSRF 토큰 포함). 저장되면 새로 그린다.
  var dlg = null;
  function post(url, fields) {
    var fd = new FormData();
    fd.append("_csrf", CSRF);
    for (var k in fields) fd.append(k, fields[k]);
    return fetch(url, { method: "POST", body: fd, credentials: "same-origin" }).then(function (r) {
      return r.json().catch(function () { return { error: "요청이 거절됐습니다. 새로고침한 뒤 다시 해 주세요." }; });
    });
  }
  function openMark(btn) {
    if (!dlg) {
      dlg = document.createElement("dialog");
      dlg.className = "ads-dialog";
      dlg.innerHTML = '<form method="dialog"><h2 class="ads-h3">추천대로 조치했어요</h2><p class="ads-muted ads-small" data-dn></p>' +
        '<label>무엇을 했나요<select name="action">' + arr0(data.actionKinds).map(function (k) { return "<option>" + esc(k) + "</option>"; }).join("") + "</select></label>" +
        '<label>메모 (선택)<input name="memo" maxlength="300" placeholder="예: 1,200원 → 900원" /></label><p class="ads-down ads-small" data-de role="alert"></p>' +
        '<div class="ads-dialog-acts"><button value="cancel" class="btn btn-ghost btn-sm">닫기</button><button value="ok" class="btn btn-primary btn-sm" data-ok>저장</button></div></form>';
      document.body.appendChild(dlg);
      dlg.querySelector("[data-ok]").addEventListener("click", function (e) {
        e.preventDefault();
        var f = dlg.querySelector("form"), ok = e.currentTarget;
        ok.disabled = true;
        post(BASE + "/actions", { platform: dlg._p, item_id: dlg._id, action: f.action.value, memo: f.memo.value }).then(function (j) {
          ok.disabled = false;
          if (j && j.ok) location.reload(); else dlg.querySelector("[data-de]").textContent = (j && j.error) || "저장하지 못했습니다.";
        }, function () { ok.disabled = false; dlg.querySelector("[data-de]").textContent = "연결이 끊겼습니다. 다시 해 주세요."; });
      });
    }
    dlg._p = btn.getAttribute("data-mark-platform"); dlg._id = btn.getAttribute("data-mark-id");
    dlg.querySelector("[data-dn]").textContent = btn.getAttribute("data-mark-name") || "";
    dlg.querySelector("[data-de]").textContent = "";
    dlg.querySelector("form").memo.value = "";
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
  }

  // ===================== 조립 =====================
  var alerts = R ? arr(R.alerts).filter(function (a) { return a && typeof a === "object"; }) : [];
  var alertBox = alerts.length ? '<div class="ads-alerts">' + alerts.map(function (a) {
    return '<div class="ads-alert ' + (a.level === "높음" ? "is-high" : "is-warn") + '" role="alert"><b>⚠️ ' + esc(a.title) + "</b>" + (a.detail ? "<p>" + esc(a.detail) + "</p>" : "") + "</div>";
  }).join("") + "</div>" : "";
  var panes = [];
  if (R && C) panes.push(["sum", "합계", sumPane]);
  if (R) panes.push(["naver", "네이버", naverPane]);
  if (C) panes.push(["coupang", "쿠팡", coupangPane]);
  if (!panes.length) { app.innerHTML = panel('<h1 class="ads-h2">' + esc(NAME) + " 님</h1><p>아직 리포트가 준비되지 않았습니다. 내일 아침에 다시 확인해 주세요.</p>"); return; }
  var tabs = panes.length > 1 ? '<div class="ads-tabs" role="tablist">' + panes.map(function (p, i) {
    return '<button type="button" role="tab" class="ads-tab' + (i === 0 ? " on" : "") + '" data-pane="' + p[0] + '" aria-selected="' + (i === 0) + '">' + esc(p[1]) + "</button>";
  }).join("") + "</div>" : "";
  app.innerHTML = alertBox + tabs + panes.map(function (p, i) {
    return '<div class="ads-pane" role="tabpanel" id="pane-' + p[0] + '"' + (i === 0 ? "" : " hidden") + ">" + p[2]() + "</div>";
  }).join("") + actionsPanel() + monthsPanel();
  after.forEach(function (fn) { try { fn(); } catch (e) { /* 한 칸이 실패해도 나머지는 보인다 */ } });
  app.addEventListener("click", function (e) {
    var mk = e.target.closest && e.target.closest("[data-mark-id]");
    if (mk) { openMark(mk); return; }
    var um = e.target.closest && e.target.closest("[data-unmark]");
    if (um) {
      if (!window.confirm("이 조치 기록을 지울까요?")) return;
      post(BASE + "/actions/" + encodeURIComponent(um.getAttribute("data-unmark")) + "/delete", {}).then(function (j) {
        if (j && j.ok) location.reload(); else window.alert((j && j.error) || "지우지 못했습니다.");
      });
      return;
    }
    var b = e.target.closest && e.target.closest(".ads-tab");
    if (!b) return;
    var want = b.getAttribute("data-pane");
    app.querySelectorAll(".ads-tab").forEach(function (x) { var on = x === b; x.classList.toggle("on", on); x.setAttribute("aria-selected", String(on)); });
    app.querySelectorAll(".ads-pane").forEach(function (p) { p.hidden = p.id !== "pane-" + want; });
  });
})();

// 고객사 광고 리포트 대시보드(/ads/r/:token), 서버가 실행되지 않는 데이터 블록(#adsData)에 넣어 둔
// {name, report(네이버), coupang} 을 읽어 그린다. 모든 글자는 esc() 를 거친다(키워드 · 캠페인 이름은 남이 지은 글자다).
//
// 탭: 합계(둘 다 있을 때) · 네이버 · 쿠팡, 자료가 있는 탭만 보인다.
// 옛 리포트에는 mode · alerts 가 없다 → 이익 기준 · 경고 없음으로 본다.
(function () {
  "use strict";
  var app = document.getElementById("adsApp"), src = document.getElementById("adsData");
  if (!app || !src) return;
  var data;
  try { data = JSON.parse(src.textContent || "null") || {}; } catch (e) { app.innerHTML = '<p class="flash flash-err">리포트를 읽지 못했습니다.</p>'; return; }
  // 그리다가 틀리면 '불러오는 중'에서 영영 멈춘 것처럼 보이지 않게
  window.addEventListener("error", function () {
    if (/불러오는 중/.test(app.textContent)) app.innerHTML = '<p class="flash flash-err">리포트 화면을 그리지 못했습니다. 새로 고침해도 같으면 담당자에게 알려 주세요.</p>';
  });
  // 서버가 새 리포트를 다 만들 때까지 1분마다 조용히 확인하고, 되면 화면을 바꾼다(새로고침 안 눌러도).
  // 다른 탭에 가 있으면 쉬고, 파일을 고르는 중이면 건드리지 않고, 30분이 지나면 멈춘다.
  function waitForNew(ready) {
    var tries = 0;
    var tick = setInterval(function () {
      if (++tries > 30) return clearInterval(tick);
      if (document.hidden) return;
      var busy = Array.prototype.some.call(document.querySelectorAll("input[type=file]"), function (f) { return f.files && f.files.length; });
      if (busy) return;
      fetch(location.pathname, { credentials: "same-origin", cache: "no-store" }).then(function (r) { return r.text(); }).then(function (t) {
        if (ready(t)) { clearInterval(tick); location.replace(location.pathname); }
      }).catch(function () {});
    }, 60000);
  }
  var R = data.report && typeof data.report === "object" ? data.report : null;
  var C = data.coupang && typeof data.coupang === "object" ? data.coupang : null;
  var NAME = data.name || "";
  var ACTS = arr0(data.actions), BASE = String(data.base || ""), CSRF = String(data.csrf || "");
  function arr0(v) { return Array.isArray(v) ? v : []; }
  // 이미 조치한 항목, "조치함 ✓" 로 보인다
  var MARKED = {};
  ACTS.forEach(function (a) { MARKED[a.platform + "\u0000" + a.itemName + "\u0000" + a.campaign] = a; });

  // AI 글의 마크다운 기호(**굵게**, #, `)는 화면에 그대로 보이지 않게 지움 (예전에 저장된 리포트 포함)
  function plain(t) {
    return String(t == null ? "" : t).replace(/\*\*([\s\S]+?)\*\*/g, "$1").replace(/__([\s\S]+?)__/g, "$1")
      .replace(/`([^`\n]+)`/g, "$1").replace(/^[ \t]{0,3}#{1,6}[ \t]+/gm, "").replace(/\*\*/g, "");
  }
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
  // AI 코멘트를 읽기 좋게: 첫 줄(지금 상태)은 크게, '- [어디] 무엇을 → 어떻게' 줄은 목록으로(어디는 이름표),
  // '가장 중요한 한 가지'는 강조 상자로. 모양이 다르면 문단 그대로 (글자는 모두 이스케이프)
  function commentHtml(text) {
    var lines = String(text || "").split(/\n+/).map(function (l) { return l.trim(); }).filter(Boolean);
    if (!lines.length) return "";
    var out = [], list = [], key = "";
    var flush = function () { if (list.length) { out.push('<ul class="ads-cm-list">' + list.join("") + "</ul>"); list = []; } };
    lines.forEach(function (l, i) {
      var m = /^(이번 주 가장 중요한 (?:한 가지|할 일)|가장 중요한 (?:한 가지|할 일))\s*[:：]\s*(.*)$/.exec(l);
      if (m) { key = m[2]; return; }
      var b = /^[-•·*]\s*(.*)$/.exec(l);
      if (b) {
        var t = b[1], where = /^\[([^\]]{1,60})\]\s*(.*)$/.exec(t);
        var body = where ? where[2] : t, arrow = body.split(/\s*→\s*/);
        list.push("<li>" + (where ? '<span class="ads-cm-where">' + esc(where[1]) + "</span> " : "") +
          (arrow.length > 1 ? "<b>" + esc(arrow[0]) + '</b> <span class="ads-cm-arrow">→</span> ' + esc(arrow.slice(1).join(" → ")) : esc(body)) + "</li>");
        return;
      }
      flush();
      var st = i === 0 ? /^(좋음|주의|위험)\s*[:：]\s*(.*)$/.exec(l) : null;
      out.push(i === 0 ? '<p class="ads-cm-lead">' + (st ? '<span class="ads-cm-st is-' + { "좋음": "ok", "주의": "warn", "위험": "bad" }[st[1]] + '">' + st[1] + "</span>" + esc(st[2]) : esc(l)) + "</p>"
        : '<p class="ads-cm-p">' + esc(l) + "</p>");
    });
    flush();
    if (key) out.push('<div class="ads-cm-key"><span>이번 주 가장 중요한 한 가지</span><b>' + esc(key) + "</b></div>");
    return '<div class="ads-cm">' + out.join("") + "</div>";
  }
  function panel(inner, cls) { return '<section class="ads-panel' + (cls ? " " + cls : "") + '">' + inner + "</section>"; }
  function kpi(t, v, s, tone, sp) { return '<div class="ads-kpi"><span class="ads-kpi-k">' + esc(t) + '</span><b class="ads-kpi-v' + (tone ? " " + tone : "") + '">' + esc(v) + '</b><span class="ads-kpi-s">' + esc(s) + "</span>" + (sp || "") + "</div>"; }
  // 숫자 카드 아래 작은 추세선, 날짜별 값(집계 중인 날은 뺌). 값이 2개 미만이면 그리지 않는다
  function spark(vals, color) {
    var v = vals.filter(function (x) { return isFinite(x); });
    if (v.length < 2 || !v.some(function (x) { return x !== 0; })) return "";      // 모두 0이면 바닥에 붙은 줄뿐이라 그리지 않음
    var lo = Math.min.apply(null, v), hi = Math.max.apply(null, v), span = hi - lo || 1, w = 120, h = 30;
    var pts = v.map(function (x, i) { return (i / (v.length - 1) * w).toFixed(1) + " " + (h - 3 - (x - lo) / span * (h - 6)).toFixed(1); });
    return '<svg class="ads-spark" viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="none" aria-hidden="true"><path d="M' + pts.join(" L") + '" fill="none" stroke="' + color + '" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/></svg>';
  }
  function tone(v) { return n(v) >= 0 ? "ads-up" : "ads-down"; }
  var after = []; // 화면에 붙인 뒤에 할 일(차트 · 표 이벤트)
  // 복사, 클립보드가 막히면 옛 방식(execCommand), 그것도 안 되면 직접 복사하도록 띄운다
  function copyText(text, done) {
    function legacy() {
      var ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      var ok = false; try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
      ta.remove();
      if (ok) done(); else window.prompt("이 내용을 복사하세요", text);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, legacy);
    else legacy();
  }
  var CH = R && R.channels && typeof R.channels === "object" ? R.channels : {};
  var CHN = [["meta", "메타"], ["google", "구글"]].filter(function (c) { return CH[c[0]] && typeof CH[c[0]] === "object" && CH[c[0]].totals; });

  // 걸러 볼 수 있는 표, rows: 항목 배열, cols: [[머리글, 칸 그리기]]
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
  function nameCell(i, grp) { return '<span class="ads-name">' + esc(i.name) + "</span>" +
    (i.qi != null && n(i.qi) > 0 && n(i.qi) <= 3 ? ' <span class="ads-v v-stop" title="네이버 품질 점수 10점 중 ' + esc(i.qi) + '점">품질 ' + esc(i.qi) + "</span>" : "") +
    (i.experiment === "test" ? ' <span class="ads-tag is-new">실험군</span>' : i.experiment === "control" ? ' <span class="ads-tag">대조군</span>' : "") +
    (n(i.maxCpc) > 0 ? '<span class="ads-sub2">손익분기 클릭 단가 ' + won(i.maxCpc) + "</span>" : "") + (grp && grp.showCamp === false ? "" : '<span class="ads-sub2">' + esc(i.campaign) + (i.level === "adgroup" ? " · 광고그룹" : "") + "</span>"); }
  function markBtn(platform, id, i) {
    if (!id || !BASE) return "";
    var done = MARKED[platform + "\u0000" + (i.name || "") + "\u0000" + (i.campaign || "")];
    if (done) return '<span class="ads-marked" title="' + esc(done.action) + '">조치함 ✓</span>';
    return '<button type="button" class="ads-mark" data-mark-platform="' + platform + '" data-mark-id="' + esc(id) + '" data-mark-name="' + esc(i.name) + '">조치함</button>';
  }
  // 승인형 적용 단추, 운영사로 로그인해 열었고 네이버 API 열쇠가 있을 때만(data.apply)
  var APPLY = String(data.apply || "");
  var STEP = Math.round((R && R.settings && n(R.settings.step) > 0 ? n(R.settings.step) : 0.2) * 100);
  function applyBtns(i) {
    if (!APPLY || i.id == null || !/^(nkw|grp|nad)-/.test(String(i.id))) return "";
    if (i.experiment === "control") return '<span class="ads-sub2">대조군, 비교를 위해 그대로 둡니다</span>';
    var id = esc(String(i.id)), out = [], sb = n(i.suggestedBid), isAd = /^nad-/.test(String(i.id));
    var b = function (op, label) { return '<button type="button" class="ads-mark ads-apply" data-apply-op="' + op + '" data-apply-id="' + id + '">' + esc(label) + "</button>"; };
    if (!isAd && i.verdict === "감액") out.push(b("bid_down", sb > 0 ? "입찰가 " + cnt(sb) + "원으로 적용" : "입찰가 −" + STEP + "% 적용"));
    if (!isAd && i.verdict === "증액") out.push(b("bid_up", sb > 0 ? "입찰가 " + cnt(sb) + "원으로 적용" : "입찰가 +" + STEP + "% 적용"));
    if (i.verdict === "중단 검토") out.push(b("off", "끄기 적용"));
    return out.length ? '<span class="ads-apply-row">' + out.join("") + "</span>" : "";
  }
  function opBtn(op, id, label) { return ' <button type="button" class="ads-mark ads-apply" data-apply-op="' + op + '" data-apply-id="' + esc(id) + '">' + esc(label) + "</button>"; }
  function posBtn(x) { return APPLY && x.adgroupId ? opBtn("add_keyword", "pos:" + x.adgroupId + "|" + x.term, "키워드로 등록") : ""; }
  function adTestBtn(x) { return APPLY && x.loserAdId ? opBtn("off", String(x.loserAdId), "진 문구 끄기") : ""; }
  function budgetBtn(x) { return APPLY && !x.once && x.campaignId && (x.verdict === "증액" || x.verdict === "유지") ? opBtn("budget_up", String(x.campaignId), "하루 예산 +" + STEP + "%") : ""; }
  function verdictCell(i, grp) {
    var mark = grp && grp.platform === "coupang" ? markBtn("coupang", grp.key + "|" + (i.campaign || "") + "|" + (i.name || ""), i)
      : grp && grp.platform === "naver" ? markBtn("naver", i.id != null ? String(i.id) : "", i) : "";
    return badge(i.verdict) + '<span class="ads-act">' + esc(i.action) + "</span>" + mark + (i.note ? '<span class="ads-sub2">' + esc(i.note) + "</span>" : "") +
      (grp && grp.platform === "naver" ? applyBtns(i) : "");
  }
  function chartBox(title, id) { return panel('<h2 class="ads-h3">' + esc(title) + '</h2><div id="' + id + '" class="ads-chart"></div>'); }
  function donutData(bv) { return VERDICTS.map(function (v) { return { label: v, value: n((bv || {})[v] && bv[v].cost), color: VCOL[v] }; }); }

  // ===================== 네이버 =====================
  // 문의 기준(leads), 홈페이지 문의 추적으로 판단했지만 문의 1건 가치를 몰라 이익 금액은 없는 계정. 이익 칸은 효율 모드처럼 숨김
  var LEADS = !!(R && R.mode === "leads");
  var EFF = !!(R && R.mode === "efficiency") || LEADS;
  // 전환은 잡히지만 클릭 효율로 판단하는 까닭 (ads.js EFF_REASON 과 같은 이름), 없으면 정말 전환 추적이 없는 계정
  var EFFWHY = R && R.mode === "efficiency" ? { fewConv: "전환이 아직 적어", noBaseline: "마진율을 모르고 매출이 광고비보다 적어", noValue: "전환에 제대로 된 매출 금액이 없어" }[R.effReason] || "" : "";
  var LI = R && R.leads && typeof R.leads === "object" ? R.leads : null;
  // 마진율을 아직 넣지 않은 고객, 기본값(예: 25%)으로 계산한 '실제 이익 · 손해'를 앞에 내세우면
  // 광고를 못하는 것처럼 보이고 사실과도 다를 수 있음. 매출 · 배수만 보여 주고 이익은 마진을 넣은 뒤에.
  var MARGIN_OK = !!((data.settings || {}).marginConfirmed);
  // 마진율을 모르는 고객, 시작 전 성과(기준선)보다 좋게 운영. 이익 금액은 숨기고 기준선 대비로 보여 줌
  var BL = (data.settings || {}).marginUnknown && (data.settings || {}).baseline && n(data.settings.baseline.roas) > 0 ? data.settings.baseline : null;
  var AUTOPILOT = !!((data.settings || {}).autopilot) && (MARGIN_OK || !!BL);
  // 마진을 방금 넣었지만 리포트는 아직 옛 마진으로 계산된 것, 다시 계산될 때까지 이익을 내세우지 않음
  var REMARGIN = !!R && !EFF && MARGIN_OK && R.settings && data.settings && n(R.settings.margin) !== n(data.settings.margin);
  var NOMARGIN = !!R && !EFF && (!MARGIN_OK || REMARGIN);
  // 임시 마진으로 낸 이익은 빨강 · 초록 대신 회색으로 (손해로 단정해 보이지 않게)
  function ptone(v) { return NOMARGIN ? "ads-muted" : tone(v); }
  function naverPane() {
    var t = R.totals || {}, y = R.yesterday || {}, p = R.period || {}, st = R.settings || {};
    var days = n(p.days) || 14;
    // 이익을 계산하지 않는 계정에 받지도 않은 '마진 25% 기준'을 적지 않음. '구매 전환만 기준'도 셀 전환이 있을 때만
    var BASIS = LEADS ? "문의 기준" : EFF ? "클릭 효율 기준" : NOMARGIN ? "마진율 입력 전" : "마진 " + esc(st.margin != null ? st.margin : "-") + "% 기준";
    var CONVTAG = R.convBasis && R.convBasis.name && (!EFF || LEADS || EFFWHY) ? ' · <span class="ads-tag">' + esc(R.convBasis.name) + " 기준</span>" : "";
    var OFFK = R.offKeyword && typeof R.offKeyword === "object" ? R.offKeyword : {};
    var SMALL = 10000;      // 한 달 효과가 이보다 작으면 큰 글씨로 내세우지 않음
    var DD = arr(R.daily).filter(function (d) { return d && !d.partial; });
    var spCost = spark(DD.map(function (d) { return n(d.cost); }), "#9aa3ae"),
      spSales = spark(DD.map(function (d) { return n(d.sales); }), "#1747e6"),
      spProfit = spark(DD.map(function (d) { return n(d.profit); }), n(t.profit) >= 0 ? "#0b7a3b" : "#c0262d");
    var head = panel('<div class="ads-reporthead"><div><p class="ads-eyebrow">유어팀 광고 리포트</p><h1 class="ads-h2">' + esc(NAME) + " 님 네이버 광고</h1>" +
      '<p class="ads-muted ads-small">' + esc(p.since || "") + " ~ " + esc(p.until || "") + " (" + esc(days) + "일) · " + BASIS +
      (Number(st.refund) > 0 ? " · 반품·취소 " + esc(st.refund) + "% 반영" : "") +
      CONVTAG + "</p></div>" +
      '<p class="ads-muted ads-small">업데이트 ' + esc(String(R.generatedAt || "").replace("T", " ").slice(0, 16)) + "</p></div>", "ads-headpanel");
    // 광고비가 며칠째 0원 (3일부터, 주말만 쉬는 가게는 안 걸림). 멈춘 광고에 '한 달 +N만 원 효과'라고 하지 않음
    var ALLD = arr(R.daily).filter(function (d) { return d && d.date; }), HALT = 0;
    while (HALT < ALLD.length && !n(ALLD[ALLD.length - 1 - HALT].cost) && !n(ALLD[ALLD.length - 1 - HALT].clk)) HALT++;
    // 충전금이 바닥난 것이 확실하면 하루만 멈춰도 (분석이 stoppedDays 를 붙임)
    var haltAlert = arr(R.alerts).some(function (a) { return a && (a.type === "stopped" || n(a.stoppedDays) > 0); });
    if ((HALT < 3 && !arr(R.alerts).some(function (a) { return a && n(a.stoppedDays) > 0; })) || !n(t.cost) || data.resumed || (R.rest && n(R.rest.days) >= HALT)) HALT = 0;      // resumed: 오늘 다시 나가기 시작한 것을 확인함
    // 광고가 네이버 플레이스 · 블로그로만 감: 코드를 붙일 수 없으니 설치하라고 하지 않음
    var PLAT = !!(R.tracking && R.tracking.status === "platform");
    var effNote = LEADS ? '<div class="ads-alert is-info"><b>홈페이지 문의 추적으로 판단했습니다</b><p>광고로 들어온 손님이 전화 · 카톡 · 상담 신청을 몇 번 했는지 키워드별로 세어, ' +
      "계정 평균보다 문의를 싸게 받는 키워드는 키우고 비싸게 받는 키워드는 줄이도록 판단했습니다. 문의 1건이 평균 얼마의 매출로 이어지는지 알려 주시면 실제 이익까지 계산해 드립니다.</p></div>"
      : EFFWHY ? '<div class="ads-alert is-info"><b>지금은 클릭 효율을 기준으로 판단합니다</b><p>전환 ' + cnt(t.conv) + "건 · 매출 " + won(t.sales) + "이 잡히고 있지만, " + EFFWHY +
      " 실제 남은 돈(이익)은 아직 계산하지 않습니다. 광고비보다 값을 하는 키워드는 클릭이 비싸도 입찰가를 내리지 않습니다." +
      (R.effReason === "noBaseline" ? (BASE ? ' <a href="' + esc(BASE) + '/setup">마진율을 넣으면</a>' : " 마진율을 넣으면") + " 다음 리포트부터 실제 이익으로 판단합니다." : "") + "</p></div>"
      : EFF && PLAT ? '<div class="ads-alert is-info"><b>지금은 클릭 효율을 기준으로 판단합니다</b><p>' + esc(R.tracking.summary) + "</p></div>"
      : EFF ? '<div class="ads-alert is-info"><b>이 계정은 전환 추적이 설정돼 있지 않습니다</b><p>그래서 광고로 실제 남은 돈(이익)은 계산할 수 없고, 클릭 효율로만 판단했습니다. ' +
      "네이버 광고시스템에서 <b>전환 추적(프리미엄 로그 분석)</b>을 설정하면 다음 리포트부터 키워드별 실제 이익까지 계산해 드립니다.</p></div>" : "";
    // 전환 추적 설치로 이끄는 단추, 설치 안내 · 우리 코드 받기(고객 링크) · 유어팀에 맡기기
    var trackCta = PLAT ? '<p class="ads-track-cta"><a class="btn btn-ghost btn-sm" href="/ads/guide/tracking#local" target="_blank" rel="noopener">전화 · 예약을 세는 방법 ↗</a></p>' : '<p class="ads-track-cta"><a class="btn btn-ghost btn-sm" href="/ads/guide/tracking" target="_blank" rel="noopener">설치 안내 보기 ↗</a>' +
      (BASE && !data.leadTracking ? '<a class="btn btn-primary btn-sm" href="' + esc(BASE) + '/setup#track">유어팀 추적 코드 받기</a>' : "") +
      '<a class="btn btn-ghost btn-sm" href="https://ur-team.com/contact/?topic=' + encodeURIComponent("문의 추적 설치") + '" target="_blank" rel="noopener">유어팀에 설치 맡기기 ↗</a></p>';
    if (EFF && !LEADS && !EFFWHY) effNote = effNote.replace(/<\/div>$/, trackCta + "</div>");
    // (우리 문의 추적 코드 받기는 위 trackCta 단추로, 같은 안내를 두 번 띄우지 않음)
    // 기준선 대비, 시작 전 성과와 지금(같은 계산)을 나란히. 좋아진 쪽은 초록
    function baselinePanel() {
      var now = { roas: n(t.cost) ? n(t.real != null ? t.real : t.sales) / n(t.cost) * 100 : 0, ctr: n(t.imp) ? n(t.clk) / n(t.imp) * 100 : 0,
        cvr: n(t.clk) ? n(t.conv) / n(t.clk) * 100 : 0, cpa: n(t.conv) ? n(t.cost) / n(t.conv) : 0, cpc: n(t.clk) ? n(t.cost) / n(t.clk) : 0 };
      var row = function (k, label, fmt, lowerBetter) {
        var b = n(BL[k]), v = now[k];
        if (!b || !v) return "";
        var d = (v - b) / b * 100, good = lowerBetter ? d < 0 : d > 0, same = Math.abs(d) < 1;
        return "<tr><td>" + esc(label) + "</td><td>" + fmt(b) + "</td><td><b>" + fmt(v) + '</b></td><td class="ads-l">' +
          (same ? '<span class="ads-muted">같음</span>' : '<span class="' + (good ? "ads-delta-up" : "ads-delta-down") + '">' + (d > 0 ? "▲ " : "▼ ") + Math.abs(Math.round(d)) + "%</span>") + "</td></tr>";
      };
      var p1 = function (v) { return Math.round(v).toLocaleString("ko-KR") + "%"; }, p2 = function (v) { return (Math.round(v * 100) / 100).toLocaleString("ko-KR") + "%"; };
      return '<div class="ads-note-info"><b>마진율 대신 이전 성과를 기준으로 운영합니다.</b> 서비스 시작 전(' + esc(BL.since || "") + " ~ " + esc(BL.until || "") +
        ") 실제 ROAS " + p1(n(BL.roas)) + "를 기준선으로, 그보다 효율이 좋은 키워드는 키우고 나쁜 키워드는 줄입니다. 조금이라도 팔리는 키워드는 끄지 않습니다." +
        '<div class="table-scroll"><table class="ads-table ads-basetable"><thead><tr><th>항목</th><th>시작 전</th><th>지금</th><th class="ads-l">변화</th></tr></thead><tbody>' +
        row("roas", "광고비 1원당 매출 (실제 ROAS)", p1) + row("cpa", "전환 1건당 비용", won, true) + row("cvr", "전환율 (누른 사람 중 산 비율)", p2) +
        row("ctr", "클릭률 (본 사람 중 누른 비율)", p2) + row("cpc", "클릭당 비용", won, true) + "</tbody></table></div>" +
        (BASE ? '<p class="ads-small">마진율을 알게 되면 <a href="' + esc(BASE) + '/setup">설정</a>에서 넣어 주세요, 실제로 남는 돈까지 계산합니다.</p>' : "") + "</div>";
    }
    // 매장(플레이스)으로 가는 광고: 채울 수 없는 '전환 추적' 칸 대신 동네 검색에서 몇 번째로 보였는지 (노출 수로 무게를 둔 평균)
    var RANK = PLAT ? (function () {
      var s = 0, w = 0; arr(R.campaigns).forEach(function (c) { if (c && n(c.rank) > 0 && n(c.imp) > 0) { s += n(c.rank) * n(c.imp); w += n(c.imp); } });
      return w ? s / w : 0; })() : 0;
    // 줄일 돈이 없으면 '약 0원' 대신 클릭률
    var saveKpi = function (sub) { return n(R.saving) >= 1000 ? kpi("아낄 수 있는 돈", "약 " + won(R.saving), sub, "is-up")
      : kpi("클릭률", (n(t.imp) ? Math.round(n(t.clk) / n(t.imp) * 1000) / 10 : 0) + "%", "광고가 100번 보일 때 눌린 횟수 · 지금 크게 줄일 광고비는 없습니다"); };
    var kpis = '<div class="ads-kpis">' +
      kpi("어제 광고비", won(y.cost), "클릭 " + cnt(y.clk) + "회" + ((PLAT || (EFF && !EFFWHY)) && !n(t.sales) ? "" : " · 전환매출 " + won(y.sales))) +
      kpi(days + "일 광고비", won(t.cost), "클릭 " + cnt(t.clk) + "회 · 클릭당 " + won(n(t.clk) ? n(t.cost) / n(t.clk) : 0), "", spCost) +
      (LEADS && LI
        ? kpi("광고로 온 문의", cnt(LI.matched) + "건", "문의 1건에 " + won(LI.cpl) + " · 전화 · 카톡 · 신청", "is-up") +
          saveKpi("문의를 비싸게 받는 키워드를 줄였을 때 (같은 기간 기준)")
        : EFF
        ? (EFFWHY ? kpi("광고로 생긴 매출", won(t.sales), "전환 " + cnt(t.conv) + "건 · 클릭 효율로 판단", "", spSales) : RANK ? kpi("평균 노출 순위", RANK.toFixed(1) + "위", "노출 " + cnt(t.imp) + "회 · 네이버 검색 · 지도에서 광고가 보인 자리") : PLAT ? kpi("전화 · 예약", "셀 수 없음", "네이버 플레이스 · 블로그로 바로 가는 광고") : kpi("구매 · 문의", "아직 못 셈", "추적 코드를 넣으면 셀 수 있습니다 · 지금은 클릭 효율로 판단", "is-warn")) +
          saveKpi("효율 낮은 키워드를 줄였을 때 (같은 기간 기준)")
        : NOMARGIN
        ? kpi("네이버 표시 ROAS", pct((R.naverShown || t).roas), "전환매출 " + won((R.naverShown || t).sales)) +
          kpi("광고로 생긴 구매 매출", won(t.sales), "광고비의 " + (n(t.cost) ? (n(t.sales) / n(t.cost)).toFixed(1) : "0") + "배 · 마진율을 넣으면 실제 이익을 계산합니다", "", spSales)
        : kpi("광고로 생긴 매출", won(t.sales), "네이버 표시 ROAS " + pct((R.naverShown || t).roas), "", spSales) +
          kpi("광고로 실제 남은 돈", won(t.profit), "손해 중인 광고비 " + won(R.lossCost), n(t.profit) >= 0 ? "is-up" : "is-down", spProfit)) + "</div>" +
      (!NOMARGIN && !REMARGIN && !EFF && MARGIN_OK && !AUTOPILOT && BASE && !data.operator ? '<div class="ads-note-info">자동 운영이 꺼져 있어 아래 할 일을 직접 하셔야 합니다. ' +
        '켜 두면 입찰가 조정 · 손해 키워드 끄기 · 제외 키워드를 광고비 증가 +15% 한도 안에서 매일 알아서 하고, 바뀐 것은 모두 조치 기록에 남고, 거기서 되돌리거나 담당자에게 말씀하시면 됩니다.' +
        '<form class="ads-margin-form" data-margin-form><input type="hidden" name="margin" value="' + esc(data.settings.margin) + '" /><input type="hidden" name="autopilot" value="1" />' +
        '<button class="btn btn-primary btn-sm" data-level="1">기본 자동 켜기</button><button class="btn btn-ghost btn-sm" data-level="full">전부 자동 켜기</button>' +
        '<span class="ads-small" data-margin-msg role="status"></span></form>' +
        '<p class="ads-small">기본 자동: 입찰가 · 손해 키워드 끄기 · 제외 키워드. 전부 자동: 여기에 새 문구 · 새 키워드 · 홍보문구 · 예산 조정까지. 언제든 <a href="' + esc(BASE) + '/setup">설정</a>에서 바꿀 수 있습니다.</p></div>' : "") +
      (REMARGIN ? '<p class="ads-note-warn">마진율 ' + esc(data.settings.margin) + "%로 다시 계산하고 있습니다. 보통 5~15분 걸리고, 다 되면 이 화면이 저절로 바뀝니다.</p>"
        : NOMARGIN && BL ? baselinePanel()
        : NOMARGIN ? '<div class="ads-note-warn">마진율(매출에서 원가 · 배송비 · 수수료를 빼고 실제로 남는 비율)을 아직 넣지 않아, 이익은 임시값으로만 계산돼 있습니다. ' +
        "아래 표의 '이익(임시)'도 임시 기준이니 마진율을 넣은 뒤에 판단하세요." +
        (BASE ? '<form class="ads-margin-form" data-margin-form><label>우리 가게 순마진율 <input name="margin" inputmode="decimal" maxlength="5" placeholder="예: 35" required /> %</label>' +
          '<label class="ads-check ads-small"><input type="checkbox" name="autopilot" value="1" /> <span>자동 운영도 켜기, 입찰가 조정 · 손해 키워드 끄기 · 제외 키워드를 정해진 한도(광고비 증가 +15%) 안에서 알아서 합니다</span></label>' +
          '<button class="btn btn-primary btn-sm">넣고 다시 계산</button><button class="btn btn-ghost btn-sm" data-unknown="1" formnovalidate>마진율을 몰라요, 이전 성과보다 좋게</button><span class="ads-small" data-margin-msg role="status"></span></form>' +
          '<p class="ads-small">잘 모르겠으면 "1만 원어치 팔면 원가 · 배송비 · 수수료 빼고 얼마가 남나"를 생각해 보세요. 3,500원이면 35%입니다.</p>' : "") + "</div>" : "");
    // 전환 추적 점검, 문제가 있을 때만 크게 알린다(운영사용 상세 표는 운영사 콘솔에)
    var tr = R.tracking && typeof R.tracking === "object" ? R.tracking : null, track = "";
    if (tr && tr.status && tr.status !== "ok" && !PLAT && !LI) {   // 우리 문의 추적이 돌고 있으면 네이버 추적 경고는 뺌
      var TT = { missing: "전환 추적이 설치돼 있지 않습니다", broken: "전환 추적이 제대로 동작하지 않습니다", unknown: "전환 추적 상태를 확인하지 못했습니다" };
      var bad = arr(tr.pages).filter(function (p) { return p && !p.ok; }).length;
      track = '<div class="ads-alert ' + (tr.status === "unknown" ? "is-info" : "is-warn") + '"><b>' + esc(TT[tr.status] || TT.unknown) + "</b>" +
        "<p>" + esc(tr.summary || "") + (bad ? " (확인한 페이지 중 " + bad + "곳에 문제)" : "") + "</p>" +
        trackCta + '<details class="ads-howto"><summary>설정하는 방법</summary><ol>' +
        "<li>네이버 광고시스템 → <b>도구 → 프리미엄 로그분석</b>에서 사용 신청을 합니다.</li>" +
        "<li>안내되는 <b>공통 스크립트(wcslog.js)</b>를 홈페이지의 <b>모든 페이지</b>에 넣습니다.</li>" +
        "<li>구매 완료 · 상담 신청 완료 페이지에는 <b>전환 스크립트</b>를 함께 넣습니다.</li>" +
        "<li><b>스마트스토어</b>는 따로 넣을 것이 없습니다, 광고 계정과 연결돼 있으면 자동으로 연동됩니다.</li>" +
        "<li>어렵다면 담당자에게 말씀해 주세요. 홈페이지 관리자에게 전달할 안내를 드립니다.</li></ol></details></div>";
    }
    // 같은 문제(전환 추적)를 상자 두 개로 말하지 않는다, 점검 상자가 뜨면 위의 '클릭 효율로만 판단' 상자는 빼고,
    // 그 상자가 하던 말(그래서 이익을 못 계산함)만 점검 상자에 한 줄로 붙인다. 단추도 한 벌만 남는다.
    if (track && EFF && !LEADS && !EFFWHY) {
      effNote = "";
      track = track.replace("</p>", " 그래서 광고로 실제 남은 돈(이익)은 계산할 수 없고, 클릭 효율로만 판단했습니다.</p>");
    }
    // 서비스 전 vs 지금 (하루 평균)
    var bl = R.baseline && R.baseline.perDay ? R.baseline : null, rp = R.recentPerDay && typeof R.recentPerDay === "object" ? R.recentPerDay : null, proof = "";
    if (bl && rp) {
      var dl = function (cur, prev) {
        if (!n(prev)) return '<span class="ads-muted">-</span>';
        var p = Math.round(((n(cur) - n(prev)) / Math.abs(n(prev))) * 100);
        return p === 0 ? '<span class="ads-muted">같음</span>' : '<span class="' + (p > 0 ? "ads-delta-up" : "ads-delta-down") + '">' + (p > 0 ? "▲" : "▼") + " " + Math.abs(p) + "%</span>";
      };
      var prow = function (k, lbl, fmt) { return "<tr><td>" + esc(lbl) + "</td><td>" + fmt(bl.perDay[k]) + "</td><td>" + fmt(rp[k]) + '</td><td class="ads-l">' + dl(rp[k], bl.perDay[k]) + "</td></tr>"; };
      var c1 = function (v) { return cnt(v) + "회"; };
      // 클릭당 비용, 낮아질수록 좋음 (전환 추적이 없어도 보여 줄 수 있는 효과)
      var cpcB = n(bl.perDay.clk) ? n(bl.perDay.cost) / n(bl.perDay.clk) : 0, cpcN = n(rp.clk) ? n(rp.cost) / n(rp.clk) : 0;
      var cpcRow = cpcB && cpcN ? "<tr><td>클릭당 비용</td><td>" + won(cpcB) + "</td><td>" + won(cpcN) + '</td><td class="ads-l">' +
        (function () { var p = Math.round((cpcN - cpcB) / cpcB * 100); return p === 0 ? '<span class="ads-muted">같음</span>'
          : '<span class="' + (p < 0 ? "ads-delta-up" : "ads-delta-down") + '">' + (p > 0 ? "▲" : "▼") + " " + Math.abs(p) + "%</span>"; })() + "</td></tr>" : "";
      var gain = cpcB && cpcN ? Math.round((cpcB / cpcN - 1) * 100) : 0;
      var clickGain = gain >= 5 ? '<p class="ads-saving">같은 광고비로 클릭을 서비스 전보다 약 ' + gain + "% 더 받고 있습니다.</p>" : "";
      proof = panel('<h2 class="ads-h3">서비스 전 vs 지금 (하루 평균)</h2><div class="table-scroll"><table class="ads-table"><thead><tr><th>항목</th><th>서비스 전' +
        (bl.since ? " (" + esc(bl.since) + " ~ " + esc(bl.until) + ")" : "") + '</th><th>최근</th><th class="ads-l">변화</th></tr></thead><tbody>' +
        prow("cost", "광고비", won) + prow("clk", "클릭", c1) + cpcRow + (EFF ? "" : prow("sales", "전환매출", won) + prow("profit", "실제 이익", won)) + "</tbody></table></div>" + (n(R.recentHalted) > 0 ? '<p class="ads-muted ads-small">최근 기간 중 ' + cnt(R.recentHalted) + "일은 광고가 멈춰 있어 '최근' 하루 평균이 실제보다 적게 나옵니다.</p>" : "") + clickGain +
        (n(data.appliedSaved) > 0 ? '<p class="ads-saving">네이버에 바로 적용한 조치로 지금까지 아낀 광고비 약 ' + won(data.appliedSaved) + "</p>" : ""));
    }
    // 문의 추적(우리 홈페이지 코드), 몇 건 · 어떤 방법으로 · 어떤 검색어로 왔나
    var leadsPanel = "";
    if (LI) {
      var lt = LI.total || {};
      var bt = Object.keys(LI.byType || {}).map(function (k) { return '<span class="ads-tag">' + esc(k) + " " + cnt(LI.byType[k]) + "건</span>"; }).join(" ");
      var lq = arr(LI.queries).filter(function (q) { return q && q.q; }).slice(0, 10);
      leadsPanel = panel('<h2 class="ads-h3">홈페이지 문의 추적 <span class="ads-tag">우리 코드</span></h2>' +
        '<div class="ads-kpis">' + kpi("광고로 온 방문", cnt(lt.adVisits) + "회", "네이버 광고를 누르고 들어온 손님") +
        kpi("광고로 온 문의", cnt(lt.adLeads) + "건", n(LI.cpl) ? "문의 1건에 " + won(LI.cpl) : "광고 문의 기준") +
        kpi("전체 문의", cnt(lt.leads) + "건", "광고 외(직접 방문 등) " + cnt(n(lt.leads) - n(lt.adLeads)) + "건") + "</div>" +
        (bt ? '<p class="ads-small">' + bt + "</p>" : "") +
        (LI.note ? '<p class="ads-muted ads-small">' + esc(LI.note) + "</p>" : "") +
        (lq.length ? '<details class="ads-howto"><summary>손님이 실제로 검색한 말 (광고로 들어온 것)</summary><div class="table-scroll"><table class="ads-table"><thead><tr><th>검색어</th><th>방문</th><th>문의</th></tr></thead><tbody>' +
          lq.map(function (q) { return "<tr><td>" + esc(q.q) + "</td><td>" + cnt(q.visits) + "</td><td>" + cnt(q.leads) + "</td></tr>"; }).join("") + "</tbody></table></div></details>" : "") +
        '<p class="ads-muted ads-small">전화는 버튼을 누른 것까지 셉니다(실제 통화 여부는 모름). 이름 · 번호 같은 개인정보는 받지 않습니다.</p>');
    }
    var ins = arr(R.insights).filter(function (x) { return x && x.title; });
    var INS = { weekday: "요일", hour: "시간대", device: "기기", negative: "제외 키워드", adcopy: "광고 문구", shopping: "쇼핑 상품", channel: "다른 매체", store: "스마트스토어", structure: "계정 구조", competition: "경쟁", quality: "품질지수", expand: "새 키워드", budget: "예산" };
    var insights = ins.length ? panel('<h2 class="ads-h3">더 아낄 수 있는 곳</h2><div class="ads-cards ads-insights">' + ins.map(function (x) {
      return '<div class="ads-card"><span class="ads-tag">' + esc(INS[x.type] || "추천") + "</span><b>" + esc(x.title) + "</b>" + (x.detail ? "<p>" + esc(x.detail) + "</p>" : "") + "</div>";
    }).join("") + "</div>") : "";
    var store = "";
    if (R.store && R.store.totals) {
      var stt = R.store.totals;
      store = panel('<h2 class="ads-h3">스마트스토어 실제 매출</h2><div class="ads-kpis">' +
        kpi("스토어 실제 매출", won(stt.sales), "주문 " + cnt(stt.orders) + "건 (같은 기간)") +
        kpi("네이버 표시 전환매출", won((R.naverShown || t).sales), "광고가 데려왔다고 네이버가 말하는 매출") +
        kpi("광고비 비중", R.store.adShare != null ? pct(R.store.adShare) : (n(stt.sales) ? pct(n(t.cost) / n(stt.sales)) : "-"), "스토어 실제 매출 대비 광고비", "is-warn") +
        kpi("광고 외 매출", won(Math.max(0, n(stt.sales) - n((R.naverShown || t).sales))), "실제 매출 − 네이버 표시 전환매출") + "</div>" +
        (R.store.cancelRate != null || stt.canceled != null ? '<p class="ads-muted ads-small">반품 · 취소 ' + (R.store.cancelRate != null ? pct(R.store.cancelRate) : "-") + (stt.canceled != null ? " · " + won(stt.canceled) : "") + " (실제 이익 계산에 반영)</p>" : "") +
        (arr(R.store.daily).length > 1 ? '<div id="nv-store" class="ads-chart"></div>' : ""));
      after.push(function () {
        if (window.AdsChart && arr(R.store.daily).length > 1) {
          var cost = {}; arr(R.daily).forEach(function (d) { cost[d.date] = n(d.cost); });
          window.AdsChart.daily(document.getElementById("nv-store"), arr(R.store.daily).map(function (d) { return { label: String(d.date || "").slice(5), sales: n(d.sales), cost: cost[d.date] || 0 }; }),
            [{ key: "cost", label: "광고비", type: "bar", color: "#cbd5e1" }, { key: "sales", label: "스토어 실제 매출", type: "line", color: "#2563eb" }]);
        }
      });
    }
    var bd = R.breakdown && typeof R.breakdown === "object" ? R.breakdown : null, breakdown = "";
    if (bd) {
      // 기기는 한 줄만 있어도 보여 줌, 'PC 에만 나가는지'를 확인하려는 것이라 모바일이 없다는 사실 자체가 답
      var parts = [["weekday", "요일별"], ["hour", "시간대별"], ["device", "기기별"]].filter(function (b) { return arr(bd[b[0]]).length > (b[0] === "device" ? 0 : 1); });
      var devRows = arr(bd.device).filter(function (r) { return r && r.key; });
      var devLine = function () {
        var by = {}; devRows.forEach(function (r) { by[r.key] = r; });
        var m = by["모바일"], p = by["PC"], pd = (R.period && R.period.days) || "";
        return '<p class="ads-small">' + ["PC", "모바일"].map(function (k) {
          var r = by[k];
          return "<b>" + k + "</b> " + (r && (n(r.imp) > 0 || n(r.clk) > 0 || n(r.cost) > 0)
            ? (n(r.imp) > 0 ? "노출 " + cnt(r.imp) + "회 · " : "") + "클릭 " + cnt(r.clk) + "번 · 광고비 " + won(r.cost) : "노출 · 클릭 없음");
        }).join(" &nbsp;|&nbsp; ") + (pd ? ' <span class="ads-muted">(최근 ' + esc(pd) + "일)</span>" : "") +
          (!(m && (n(m.imp) > 0 || n(m.clk) > 0 || n(m.cost) > 0)) && p ? '<br><b>→ 이 기간 모바일에는 광고가 나가지 않았습니다.</b>' : "") +
          (!(p && (n(p.imp) > 0 || n(p.clk) > 0 || n(p.cost) > 0)) && m ? '<br><b>→ 이 기간 PC 에는 광고가 나가지 않았습니다.</b>' : "") + "</p>" + devSetup();
      };
      // 광고그룹 설정으로 본 PC · 모바일, 실제 노출(위)과 함께 보면 '왜 안 나가는지'까지 답이 됨
      var devSetup = function () {
        var d = R.deviceSetup; if (!d || !n(d.groups)) return "";
        var parts = ["광고그룹 " + cnt(d.groups) + "개 중"];
        if (d.known) parts.push("모바일 노출 꺼짐 <b>" + cnt(d.mobileOff) + "개</b>", "PC 노출 꺼짐 <b>" + cnt(d.pcOff) + "개</b>");
        parts.push("모바일 입찰 비율을 100%보다 낮춘 곳 <b>" + cnt(d.mobileLow) + "개</b>");
        var rows = arr(d.list).slice(0, 10).map(function (g) {
          return "<li>" + esc(g.name) + ' <span class="ads-muted">' + esc(g.campaign || "") + "</span>, PC " + (g.pcOn === false ? "꺼짐" : cnt(g.pc) + "%") +
            " · 모바일 " + (g.mobileOn === false ? "<b>꺼짐</b>" : cnt(g.mobile) + "%") + "</li>";
        }).join("");
        return '<p class="ads-small">설정: ' + parts.join(" · ") + '</p><details class="ads-small"><summary>광고그룹별 PC · 모바일 설정</summary><ul>' + rows + "</ul></details>";
      };
      breakdown = parts.length ? panel('<h2 class="ads-h3">요일 · 시간대 · 기기별</h2><div class="ads-bd">' + parts.map(function (b) {
        return '<div><h3 class="ads-small"><b>' + esc(b[1]) + '</b></h3>' + (b[0] === "device" ? devLine() : "") + '<div id="nv-bd-' + b[0] + '" class="ads-chart"></div></div>';
      }).join("") + '</div><details class="ads-howto"><summary>네이버 광고시스템에서 설정하는 방법</summary><ol>' +
        "<li>네이버 광고시스템 → 해당 <b>캠페인</b> → <b>광고그룹</b>을 엽니다.</li>" +
        "<li>광고그룹 화면의 <b>기본 정보 → 수정</b>에서 <b>요일/시간대</b> 또는 <b>매체(PC · 모바일)</b> 입찰가 가중치를 찾습니다.</li>" +
        "<li>위 그래프에서 손해가 나는 요일 · 시간대 · 기기는 가중치를 낮추고(예: 50%), 잘 되는 곳은 올립니다(예: 120%).</li>" +
        "<li>한 번에 크게 바꾸지 말고, 다음 리포트에서 결과를 보고 조금씩 조정합니다. (이 화면에서 자동으로 바꾸지는 않습니다)</li></ol></details>") : "";
      after.push(function () {
        if (!window.AdsChart) return;
        parts.forEach(function (b) {
          window.AdsChart.daily(document.getElementById("nv-bd-" + b[0]), arr(bd[b[0]]).map(function (r) { return { label: String(r.key), cost: n(r.cost), profit: n(r.profit), sales: n(r.sales), leads: r.leads, imp: n(r.imp) }; }),
            EFF ? [{ key: "cost", label: "광고비", type: "bar", color: "#94a3b8" }]
              : [{ key: "cost", label: "광고비", type: "bar", color: "#cbd5e1" }, NOMARGIN ? { key: "sales", label: "전환매출", type: "bar", color: "#d97706" } : { key: "profit", label: "실제 이익", type: "bar", color: "#059669" }],
            { extra: function (r) { return (n(r.imp) > 0 ? "노출 " + cnt(r.imp) + "번 · " : "") + (EFF ? "" : "전환매출 " + won(r.sales)) + (r.leads != null ? (EFF ? "" : " · ") + "광고 문의 " + cnt(r.leads) + "건" : ""); } });
        });
      });
    }
    // 캠페인마다 실제로 언제 나갔나 · 하루 예산 (업체가 자주 묻는 '주말에 나가나요 · 몇 시까지 나가나요 · 예산이 얼마예요'에 이 표 하나로 답함)
    var rtm = R.runTimes && typeof R.runTimes === "object" ? R.runTimes : null, rtRows = arr(rtm && rtm.rows).filter(function (r) { return r && r.name; });
    var hourSpan = function (hs) {      // [7,8,9,12] → "7시 ~ 10시 · 12시 ~ 13시" (끝나는 시각까지)
      var out = [], a = null, b = null;
      hs.concat([99]).forEach(function (h) {
        if (a !== null && h === b + 1) { b = h; return; }
        if (a !== null) out.push(a + "시 ~ " + (b + 1) + "시");
        a = b = h;
      });
      return out.join(" · ");
    };
    var hourKeys = function (o, get) { return Object.keys(o || {}).map(Number).filter(function (h) { return h >= 0 && h < 24 && n(get(o[h])) > 0; }).sort(function (x, y) { return x - y; }); };
    var runTimes = rtRows.length ? panel('<h2 class="ads-h3">언제 나가나 · 하루 예산</h2><p class="ads-muted ads-small">' + esc(String(rtm.since || "").slice(5)) + " ~ " + esc(String(rtm.until || "").slice(5)) +
      "에 실제로 노출된 때입니다(네이버 설정 화면이 아니라 결과를 센 것). 예산과 쓴 돈은 부가세 별도입니다.</p>" +
      '<div class="table-scroll"><table class="ads-table"><thead><tr><th>캠페인</th><th>하루 예산</th><th>나간 날 평균 쓴 돈</th><th class="ads-l">요일</th><th class="ads-l">시간</th></tr></thead><tbody>' + rtRows.map(function (r) {
        var W = ["월", "화", "수", "목", "금", "토", "일"], wk = arr(r.weekday), on = [], off = [], un = [];
        W.forEach(function (w, i) { (wk[i] == null ? un : n(wk[i]) > 0 ? on : off).push(w); });
        var hs = hourKeys(r.hours, function (v) { return arr(v)[0]; }), tot = 0, late = 0, lateCost = 0;
        hs.forEach(function (h) { var v = arr(r.hours[h]); tot += n(v[0]); if (h >= 17) { late += n(v[0]); lateCost += n(v[2]); } });
        var bg = R.budgetLog && r.id ? R.budgetLog[r.id] : null, offH = arr(r.off).map(Number);
        var last = r.last && r.last.hours ? hourKeys(r.last.hours, function (v) { return v; }) : [];
        return '<tr><td class="ads-name">' + esc(r.name) + "</td><td>" + (n(r.budget) > 0 ? won(r.budget) : "한도 없음") + (bg && n(bg.from) > 0 && n(bg.to) === n(r.budget) ? '<span class="ads-sub2">' + esc(String(bg.at || "").slice(5)) + " 확인: " + won(bg.from) + "에서 바뀜</span>" : "") + "</td><td>" + won(r.dayCost) + '</td><td class="ads-l">' + (on.join(" · ") || "없음") +
          (off.length ? '<span class="ads-sub2">노출 0번: ' + off.join(" · ") + "</span>" : "") + (un.length ? '<span class="ads-sub2">자료 못 받음: ' + un.join(" · ") + "</span>" : "") +
          '</td><td class="ads-l">' + hourSpan(hs) + '<span class="ads-sub2">오후 5시 이후: ' + (late ? "노출 " + cnt(late) + "번 (전체의 " + Math.max(1, Math.round(late / tot * 100)) + "%) · " + won(lateCost) : "노출 0번") + "</span>" +
          (last.length ? '<span class="ads-sub2">가장 최근 (' + esc(String(r.last.date || "").slice(5)) + "): " + hourSpan(last) + "</span>" : "") +
          (offH.length ? '<span class="ads-sub2">최근 3일은 안 나감: ' + hourSpan(offH) + "</span>" : "") + "</td></tr>";
      }).join("") + "</tbody></table></div>") : "";
    // 유난히 돈이 많이 나간 날: 왜 그랬는지 한 줄 + 그날의 시간 · 키워드 · 기기 (누가 눌렀는지는 네이버가 알려 주지 않아 '신호가 있나'까지만)
    var spk = arr(R.spikeDays).filter(function (x) { return x && x.date && x.usual; });
    var spikes = spk.map(function (x) {
      var u = x.usual, cpc = n(x.clk) ? n(x.cost) / n(x.clk) : 0, ucpc = n(u.clk) ? n(u.cost) / n(u.clk) : 0;
      var why = {
        odd: ["확인이 필요합니다. 평소 비율이면 " + cnt(Math.round(n(x.expClk))) + "번쯤 눌렸을 텐데 " + cnt(x.clk) + "번 눌렸습니다.", "일부러 누른 것이라고 단정할 수는 없지만, 네이버에 클릭 조사를 요청할 만한 날입니다."],
        "new": ["평소에 안 나가던 캠페인이 이날 나갔습니다" + (arr(x.newCamps).filter(Boolean).length ? ": " + arr(x.newCamps).filter(Boolean).join(" · ") : "") + ".", "견줄 평소 기록이 없어, 눌린 비율로는 일부러 누른 것인지 판단할 수 없습니다."],
        seen: ["광고가 평소보다 많이 보여서 많이 눌렸습니다.", "보인 횟수에 비해 유난히 많이 눌린 것은 아니어서, 일부러 누른 신호는 보이지 않습니다."],
        price: ["클릭 1번 값이 평소보다 비쌌습니다.", "보인 횟수에 비해 유난히 많이 눌린 것은 아니어서, 일부러 누른 신호는 보이지 않습니다."],
        clicks: ["클릭이 평소보다 많았습니다.", "다만 우연히 생길 수 있는 폭이거나 클릭 수가 적어, 일부러 누른 것이라고 보기는 어렵습니다."],
      }[x.why] || ["", ""];
      var B = x.burst && n(x.burst.clk) ? x.burst : null, span = B ? cnt(B.hour) + "시~" + cnt(n(B.hour) + 1) + "시" : "", ask = "";
      if (B) why = ["확인이 필요합니다. " + span + " 한 시간에 클릭 " + cnt(B.clk) + "번, " + won(B.cost) + "이 몰렸습니다.",
        "한 손님이 여러 번 검색하며 눌렀을 수도 있어 일부러 누른 것이라고 단정할 수는 없지만, 네이버에 클릭 조사를 요청할 만한 날입니다."];
      // 담당자만: 네이버 고객센터에 그대로 붙여 넣을 글
      if ((B || x.why === "odd") && data.operator) {
        var q = "네이버 검색광고에서 무효 클릭이 의심되어 조사를 요청합니다.\n- 날짜: " + x.date + " (이날 클릭 " + cnt(x.clk) + "번, " + won(x.cost) + ")\n" +
          (B ? "- 몰린 시간: " + span + " 클릭 " + cnt(B.clk) + "번, " + won(B.cost) + "\n" : "") +
          "- 의심 키워드: " + (B && arr(B.keys).length ? arr(B.keys) : arr(x.keys).slice(0, 5).map(function (k) { return k.name; })).join(", ") + "\n" +
          "무효 클릭에 해당하는지, 해당한다면 환급이 가능한지 알려 주세요.";
        ask = '<p class="ads-noprint"><button type="button" class="btn btn-ghost btn-xs" data-copy-text="' + esc(q) + '">네이버 조사 요청 글 복사</button></p>';
      }
      var tr = function (k, a, b) { return "<tr><td>" + k + "</td><td>" + a + "</td><td>" + b + "</td></tr>"; };
      var hs = Object.keys(x.hours || {}).map(Number).sort(function (a, b) { return a - b; });
      var dv = x.device || {}, pair = function (v) { return cnt(arr(v)[0]) + "번 · " + won(arr(v)[1]); };
      return panel('<div class="ads-spk"><h2 class="ads-h3">' + esc(String(x.date).slice(5)) + " · " + won(x.cost) + "</h2><p><b>" + esc(why[0]) + "</b><br />" + esc(why[1]) + "</p>" + ask +
        '<div class="table-scroll"><table class="ads-table"><thead><tr><th></th><th>이날</th><th>평소 하루</th></tr></thead><tbody>' +
        tr("광고비", won(x.cost), won(u.cost)) + tr("보인 횟수", cnt(x.imp) + "번", cnt(u.imp) + "번") + tr("클릭", cnt(x.clk) + "번", cnt(Math.round(n(u.clk))) + "번") +
        tr("클릭 1번 값", cpc ? won(cpc) : "-", ucpc ? won(ucpc) : "-") + "</tbody></table></div>" +
        (arr(x.keys).length ? '<div class="table-scroll"><table class="ads-table"><thead><tr><th>돈이 나간 키워드</th><th>보임</th><th>클릭</th><th>광고비</th></tr></thead><tbody>' + arr(x.keys).map(function (k) {
          return '<tr><td class="ads-name">' + esc(k.name) + "</td><td>" + cnt(k.imp) + "</td><td>" + cnt(k.clk) + "</td><td>" + won(k.cost) + "</td></tr>"; }).join("") + "</tbody></table></div>" : "") +
        (hs.length ? '<p class="ads-small"><b>시간별 클릭</b> ' + hs.map(function (h) { return h + "시 " + cnt(x.hours[h][0]) + "번"; }).join(" · ") + "</p>" +
          '<p class="ads-small"><b>기기</b> ' + [["M", "휴대폰"], ["P", "PC"]].filter(function (k) { return dv[k[0]]; }).map(function (k) { return k[1] + " " + pair(dv[k[0]]); }).join(" · ") + "</p>"
          : '<p class="ads-muted ads-small">시간 · 키워드별 자료는 네이버에서 아직 받지 못했습니다.</p>') + "</div>");
    }).join("");
    var bgd = AUTOPILOT ? [] : arr(R.budgetGuard).filter(function (g) { return g && n(g.to) > 0; });      // 자동 운영은 예산을 스스로 정함
    if (spikes && bgd.length) spikes += panel('<div class="ads-spk"><h2 class="ads-h3">다시 생겨도 덜 새게: 하루 예산 낮추기</h2><p>평소 손님은 막지 않으면서, 하루에 나갈 수 있는 돈만 줄입니다. 손님이 늘면 다시 올리면 됩니다. (부가세 별도)</p>' +
      '<div class="table-scroll"><table class="ads-table"><thead><tr><th>캠페인</th><th>지금</th><th>평소 가장 많이 쓴 날</th><th>권하는 예산</th></tr></thead><tbody>' + bgd.map(function (g) {
        return '<tr><td class="ads-name">' + esc(g.name) + "</td><td>" + won(g.budget) + "</td><td>" + won(g.top) + "</td><td><b>" + won(g.to) + "</b></td></tr>"; }).join("") + "</tbody></table></div></div>");
    var memo = R.weeklyMemo ? panel('<h2 class="ads-h3">📌 이번 주 우선순위 <span class="ads-tag">AI 마케터</span></h2><div class="ads-summary">' + esc(plain(R.weeklyMemo)) + "</div>") : "";
    var ei = arr(R.extensionIdeas).filter(function (x) { return x && x.adgroup; });
    var extIdeas = ei.length ? panel('<h2 class="ads-h3">확장소재 문구 초안 <span class="ads-tag">AI 제안</span></h2><p class="ads-muted ads-small">확장소재가 없거나 부족한 광고그룹에 붙일 문구입니다. 광고 문구에 있는 사실로만 썼습니다, 확인 후 네이버 광고시스템에서 등록해 주세요.</p>' +
      ei.map(function (x) { return '<div class="ads-copy"><p class="ads-small ads-muted">' + esc(x.adgroup) + "</p>" +
        (arr(x.promo).length ? "<p>홍보문구: " + arr(x.promo).map(function (t) { return "<b>" + esc(t) + '</b> <button type="button" class="ads-mark" data-copy-text="' + esc(t) + '">복사</button>'; }).join(" · ") + "</p>" : "") +
        [["추가제목", x.titles], ["추가설명", x.extras]].map(function (k) { return arr(k[1]).length ? "<p>" + k[0] + ": " + arr(k[1]).map(function (t) { return "<b>" + esc(t) + '</b> <button type="button" class="ads-mark" data-copy-text="' + esc(t) + '">복사</button>'; }).join(" · ") + "</p>" : ""; }).join("") +
        (arr(x.sublinks).length ? "<p>서브링크 이름: <b>" + arr(x.sublinks).map(esc).join("</b> · <b>") + '</b> <button type="button" class="ads-mark" data-copy-text="' + esc(arr(x.sublinks).join("\n")) + '">복사</button></p>' : "") + "</div>"; }).join("") +
      '<ol class="ads-small ads-muted"><li>네이버 광고시스템 → 해당 광고그룹 → <b>확장소재</b> 탭 → <b>+ 새 확장소재</b></li>' +
      '<li>유형에서 <b>홍보문구</b>(추가제목 · 추가설명도 같음)를 고르고 위 문구를 <b>복사</b>해 붙여 넣기 · 서브링크는 이름마다 연결할 페이지 주소를 넣기</li>' +
      '<li>저장하면 네이버 검수(보통 하루 안) 뒤 광고에 붙습니다. 붙은 뒤 2주 클릭률을 리포트가 비교해 드립니다.</li></ol>') : "";
    // 확장소재를 단 뒤 클릭률이 정말 달라졌는지 (단 날 앞뒤 같은 길이 비교 · 우연이거나 순위 탓이면 그렇게 말함)
    var pctOf = function (v) { return (Number(v) * 100).toFixed(2) + "%"; };
    var EV = { up: "클릭률이 올랐습니다 (평소 오르내리던 폭보다 큼)", down: "클릭률이 내렸습니다 (평소 오르내리던 폭보다 큼)", unclear: "평소에도 오르내리던 폭 안이라, 확장소재 덕이라고 말하기 어렵습니다", rank: "그 사이 순위가 달라져 확장소재 덕인지 가르기 어렵습니다", few: "클릭이 적어 아직 말하기 이릅니다" };
    var ee = arr(R.extEffect).filter(function (x) { return x && x.adgroup && EV[x.verdict]; });
    var extEffect = ee.length ? panel('<h2 class="ads-h3">확장소재를 단 뒤 달라진 점</h2><p class="ads-muted ads-small">단 날 앞뒤 2주를 견주고, 그 광고그룹이 평소 오르내리던 폭보다 확실히 클 때만 올랐다 · 내렸다고 말합니다. 결론을 낼 때는, 견줄 만한 다른 광고그룹이 있으면 함께 오르내린 만큼을 뺐습니다.</p>' +
      ee.map(function (x) { return '<div class="ads-copy"><p class="ads-small ads-muted">' + esc(x.adgroup) + " · " + esc(arr(x.kinds).join(", ")) + " · " + esc(x.since) + " 등록</p><p>앞 " + esc(x.days) + "일 <b>" + pctOf(x.ctrBefore) + "</b> → 뒤 " + esc(x.days) + "일 <b>" + pctOf(x.ctrAfter) + "</b><br>" + EV[x.verdict] + "</p></div>"; }).join("")) : "";
    // 나가지 않는 광고 전체 목록 (심사 반려 · 품절). 제안 글에는 보기 몇 개뿐이라 하나씩 찾아 고칠 수 없었음
    var OFF = R.offAds || {}, OFF_KIND = { product: "쇼핑 상품", keyword: "키워드", ad: "광고 문구" };
    var offN = 0, offAds = [["review", "네이버 심사에서 반려됨", "네이버 광고시스템에서 '반려 사유'를 확인해 고친 뒤 다시 심사를 요청해 주세요."],
      ["unlinked", "품절이거나 상품 연결이 끊김", "다시 팔 상품이면 재고와 상품 상태를, 안 팔 상품이면 광고를 꺼 주세요."]].map(function (g) {
      var d = OFF[g[0]], li = arr(d && d.items).filter(Boolean);
      if (!li.length) return "";
      var total = n(d.total), shown = 0, names = li.map(function (x) {
        shown += n(x.n) || 1;
        return (OFF_KIND[x.kind] || "광고") + ": " + (x.name || "광고그룹 " + (x.adgroup || "-")) + (x.name && x.adgroup ? " (광고그룹 " + x.adgroup + ")" : "") + (n(x.n) > 1 ? " · " + cnt(x.n) + "개" : "");
      });
      offN += total;
      return panel('<div class="ads-row"><h2 class="ads-h3">' + g[1] + ' <span class="ads-tag">' + cnt(total) + '개</span></h2><button type="button" class="btn btn-ghost btn-xs" data-copy-text="' + esc(names.join("\n")) + '">목록 복사</button></div>' +
        '<p class="ads-muted ads-small">' + g[2] + '</p><ul class="ads-small">' + names.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ul>" +
        (total > shown ? '<p class="ads-muted ads-small">이 밖에 ' + cnt(total - shown) + "개가 더 있습니다.</p>" : ""));
    }).join("");
    // 세팅 점검표, 파워링크를 어떻게 세팅해야 성과가 나는지 영역별로 (고칠 것부터)
    var sp = R.setupPlan && arr(R.setupPlan.items).length ? R.setupPlan : null;
    var SP_ICON = { ok: "✅", todo: "⚠️", info: "ℹ️" };
    var setup = sp ? panel('<div class="ads-row"><h2 class="ads-h3">세팅 점검표 <span class="ads-tag">' + esc(sp.score) + " / " + esc(sp.total) + " 잘 됨</span>" +
      (sp.local ? ' <span class="ads-tag">매장형</span>' : "") + "</h2></div>" +
      '<p class="ads-muted ads-small">파워링크 광고를 성과가 나게 세팅했는지 영역별로 봅니다. 위에서부터 고치면 효과가 큽니다.</p>' +
      '<div class="ads-setup">' + arr(sp.items).map(function (i) {
        return '<div class="ads-setup-row is-' + esc(i.status) + '"><span class="ads-setup-ico" aria-hidden="true">' + (SP_ICON[i.status] || "") + "</span>" +
          '<div><b>' + esc(i.area) + "</b> " + esc(i.title) + (i.action ? '<p class="ads-small ads-muted">' + esc(i.action) + "</p>" : "") +
          (i.area === "전환 추적" && i.status === "todo" ? '<p class="ads-small"><a href="/ads/guide/tracking" target="_blank" rel="noopener">사장님께 보낼 설치 안내 열기 ↗</a></p>' : "") + "</div></div>";
      }).join("") + "</div>") : "";
    // 세팅안, 업종 · 지역으로 설계한 광고그룹 · 키워드 · 문구 · 시작 입찰가 (네이버에는 승인 뒤에만 만듦)
    var sd = R.setupDraft && arr(R.setupDraft.groups).length ? R.setupDraft : null;
    var draft = sd ? panel('<h2 class="ads-h3">세팅안 <span class="ads-tag">' + esc(sd.keywordCount) + "개 키워드 · " + arr(sd.groups).length + "개 그룹</span>" +
      ' <span class="ads-tag">예상 하루 ' + won(sd.estDaily) + "</span></h2>" +
      '<p class="ads-muted ads-small">' + esc((sd.brief && sd.brief.business) || "") + (sd.brief && sd.brief.region ? " · " + esc(sd.brief.region) : "") +
      ", " + esc(sd.note || "") + "</p>" +
      (APPLY ? '<p class="ads-small">' + opBtn("setup_create", "setup:draft", "네이버에 만들기 (꺼진 상태)") +
        ' <span class="ads-muted">캠페인을 꺼진 채 만들어 광고비가 나가지 않습니다. 네이버 검수가 끝나면 광고시스템에서 켜 주세요. 조치 기록에서 되돌리면 캠페인째 지웁니다.</span></p>' : "") +
      arr(sd.groups).map(function (g) {
        return '<details class="ads-copy"><summary><b>' + esc(g.name) + "</b> · 키워드 " + arr(g.keywords).length + "개 · 예상 하루 " + won(g.estDaily) + "</summary>" +
          (g.headline ? "<p>제목: <b>" + esc(g.headline) + "</b><br>설명: " + esc(g.description) + "</p>" : "") +
          '<div class="table-scroll"><table class="ads-table"><thead><tr><th>키워드</th><th>월 검색</th><th>경쟁</th><th>시작 입찰가</th><th>예상 하루</th></tr></thead><tbody>' +
          arr(g.keywords).map(function (k) {
            return "<tr><td>" + esc(k.keyword) + (k.local ? ' <span class="ads-tag">지역</span>' : "") + "</td><td>" + esc(Number(k.monthly || 0).toLocaleString("ko-KR")) +
              "</td><td>" + esc(k.comp || "") + "</td><td>" + (k.bid ? won(k.bid) : "-") + "</td><td>" + won(k.estDaily) + "</td></tr>";
          }).join("") + "</tbody></table></div></details>";
      }).join("")) : "";
    // 맨 위 경고 상자에 나온 글이 요약에 그대로 한 번 더 나오지 않게
    var said = arr(R.alerts).map(function (a) { return String((a && a.title) || ""); }).filter(Boolean);
    // 잔액은 하루에도 바뀐다: 위 알림이 지금 잔액을 말하면 아침에 적은 잔액 문장은 뺀다(한 화면에 두 금액이 서지 않게)
    var liveBal = arr(R.alerts).some(function (a) { return a && a.type === "balance"; });
    var fresh = arr(R.summary).filter(function (l) { return !(liveBal && /^\s*비즈머니 잔액/.test(String(l))) && !said.some(function (s) { return String(l).trim().indexOf(s) === 0; }); });
    var text = plain(R.aiComment || (fresh.length ? fresh : arr(R.summary)).join("\n"));
    var planSum = arr(R.plan).reduce(function (s, x) { return s + Math.max(n(x && x.saveDay), n(x && x.gainDay)); }, 0) * 30 >= 10000;      // 맨 위가 이미 '한 달 얼마'를 말하면 기준이 다른 금액을 또 적지 않는다
    var comment = panel('<div class="ads-ai-top"><h2 class="ads-h3">' + (R.aiComment ? "AI 코멘트" : "분석 요약") + '</h2><span class="ads-ai-time">' + esc(String(R.generatedAt || "").replace("T", " ").slice(5, 16)) + "</span></div>" + commentHtml(text) +
      (n(R.saving) > 0 && !planSum ? '<p class="ads-saving">추천대로 조정하면 같은 기간 기준 약 ' + won(R.saving) + "의 광고비를 아낄 수 있습니다.</p>" : ""), "ads-aipanel");
    var lag = arr(R.daily).filter(function (d) { return d && d.partial; }).length || n(p.lagDays);
    var noDays = HALT && HALT === ALLD.length;      // 그릴 날이 모두 0원: 빈 그래프 대신 한 줄로
    var charts = '<div class="ads-two">' + (noDays ? panel('<h2 class="ads-h3">일별 광고비</h2><p class="ads-muted">최근 ' + cnt(HALT) + "일 동안 나간 광고가 없습니다. 다시 켜면 다음 날부터 날짜별로 그려 드립니다.</p>") : chartBox(EFF ? "일별 광고비" : NOMARGIN ? "일별 광고비 · 전환매출" : "일별 광고비 · 전환매출 · 실제 이익", "nv-c1")) + chartBox("광고비가 어디로 가나", "nv-c2") + "</div>" +
      (lag && !HALT ? '<p class="ads-muted ads-small">' + (PLAT ? "" : "전환이 며칠 늦게 잡혀 ") + "최근 " + cnt(lag) + "일은 '집계 중' 으로 옅게 그리고 판정에서 뺐습니다.</p>" : "");
    if (n(OFFK.cost) > 0) charts += '<p class="ads-muted ads-small">\'키워드 밖\' ' + won(OFFK.cost) + ": 등록한 말과 비슷한 검색어까지 네이버가 넓혀 보여 준 '확장 검색'이나, 지금은 꺼진 키워드 · 광고그룹에서 나간 돈입니다. 아래 키워드 표에는 나오지 않습니다.</p>";
    var camps = arr(R.campaigns);
    // 매출을 세지 못하는 계정의 캠페인 판단은 매출 0원을 손해로 본 것이라 틀림, 칸째 뺌
    var NOJUDGE = R.mode === "efficiency";
    var campTable = camps.length ? panel('<h2 class="ads-h3">캠페인별</h2><div class="table-scroll"><table class="ads-table"><thead><tr><th>캠페인</th><th>광고비</th><th>클릭</th>' + (EFF ? "" : NOMARGIN ? "<th>실제 ROAS</th><th>이익(임시)</th>" : "<th>실제 ROAS</th><th>실제 이익</th>") + (NOJUDGE ? "" : '<th class="ads-l">판단</th>') + "</tr></thead><tbody>" +
      camps.map(function (c) {
        return '<tr><td class="ads-name">' + esc(c.name) + "</td><td>" + won(c.cost) + "</td><td>" + cnt(c.clk) + "</td>" +
          (EFF ? "" : "<td>" + pct(c.realRoas) + '</td><td class="' + ptone(c.profit) + '"><b>' + won(c.profit) + "</b></td>") + (NOJUDGE ? "" : '<td class="ads-l">' + badge(c.verdict) + "</td>") + "</tr>";
      }).join("") + "</tbody></table></div>") : "";
    var items = arr(R.items), total = n(R.itemCount);
    var leadCols = LI ? [["문의", function (i) { return i.leads != null ? "<b>" + cnt(i.leads) + "</b>" : '<span class="ads-muted">0</span>'; }],
      ["문의당", function (i) { return i.cpl ? won(i.cpl) : '<span class="ads-muted">-</span>'; }]] : [];
    var cols = [["이름", nameCell], ["광고비", function (i) { return won(i.cost); }], ["클릭", function (i) { return cnt(i.clk); }]].concat(leadCols).concat(EFF
      ? [["클릭당", function (i) { return won(n(i.clk) ? n(i.cost) / n(i.clk) : 0); }]]
      : [["전환매출", function (i) { return '<span class="ads-muted">' + won(i.sales) + "</span>"; }], ["실제 ROAS", function (i) { return i.rawRoas != null ? '<b title="실측 ' + pct(i.rawRoas) + " → 보정 " + pct(i.realRoas) + '">' + pct(i.realRoas) + '</b><span class="ads-sub2">실측 ' + pct(i.rawRoas) + " → 보정</span>" : "<b>" + pct(i.realRoas) + "</b>"; }],
        [NOMARGIN ? "이익(임시)" : "실제 이익", function (i) { return '<b class="' + ptone(i.profit) + '">' + won(i.profit) + "</b>"; }]]).concat([["판단 · 할 일", verdictCell]]);
    var actions = filterTable("키워드 · 광고그룹별 추천 조치", [{ label: "키워드", rows: items, platform: "naver", note: total > items.length ? "(전체 " + total.toLocaleString("ko-KR") + "개 중 광고비 상위 " + items.length + "개)" : "" }], cols);
    var sp = arr(R.shoppingProducts);
    // 순위별 예상표: '1위가 좋은가'를 순위가 아니라 전환 · 클릭률로 (엔진 rankTable, 네이버 예상치 기준 · 한 달)
    var rt = arr(R.rankTable);
    var rankPanel = rt.length ? panel('<h2 class="ads-h3">순위별 예상 <span class="ads-tag">광고비 큰 키워드 ' + cnt(rt.length) + "개</span></h2>" +
      '<p class="ads-muted ads-small">1위가 목표가 아니라, 같은 돈으로 ' + (EFF ? "클릭" : "전환") + "이 가장 많이 나는 순위가 목표입니다. 네이버 예상치(한 달) 기준이라 실제와 다를 수 있습니다. 입찰가는 이 표로 바꾸지 않습니다.</p>" +
      rt.map(function (k) {
        var rows = [k.now].concat(arr(k.rows)).filter(Boolean);
        return '<details class="ads-copy"><summary><b>' + esc(k.name) + "</b>" + (k.rank ? " · 지금 평균 " + esc(k.rank) + "위" : "") + ' <span class="ads-muted ads-small">' + esc(k.say || "") + "</span></summary>" +
          '<div class="table-scroll"><table class="ads-table"><thead><tr><th>순위</th><th>입찰가</th><th>클릭</th><th>광고비</th><th>클릭률</th>' + (EFF ? "" : "<th>전환</th><th>전환당 비용</th>") + "</tr></thead><tbody>" +
          rows.map(function (x) {
            return "<tr><td>" + esc(x.label) + "</td><td>" + won(x.bid) + "</td><td>" + cnt(x.clk) + "</td><td>" + won(x.cost) + "</td><td>" + (x.ctr != null ? (Math.round(n(x.ctr) * 1000) / 10) + "%" : "-") + "</td>" +
              (EFF ? "" : "<td>" + (x.conv != null ? esc(x.conv) : "-") + "</td><td>" + (x.cpa ? won(x.cpa) : "-") + "</td>") + "</tr>";
          }).join("") + "</tbody></table></div></details>";
      }).join("")) : "";
    var shopping = sp.length ? filterTable("쇼핑검색 상품별 추천 조치", [{ label: "상품", rows: sp, platform: "naver" }], cols) : "";
    var ac = arr(R.adCopy).filter(function (a) { return a && (a.headline || arr(a.suggestions).length); });
    var adCopy = ac.length ? panel('<h2 class="ads-h3">광고 문구 제안</h2><p class="ads-muted ads-small">클릭률이 광고그룹 평균보다 낮거나, 순위를 감안해도 덜 눌리는 광고입니다. \'우연일 수 있음\'은 아직 노출이 적다는 뜻이니, 지금 문구는 그대로 두고 새 문구를 함께 띄워 비교하세요. 제안 문구는 그대로 써도 되고, 고쳐 써도 됩니다.</p>' +
      ac.map(function (a) {
        return '<div class="ads-copy"><p class="ads-small ads-muted">' + esc(a.campaign) + " · " + esc(a.adgroup) + " · 클릭률 " + (n(a.ctr) * 100).toFixed(2) + "%" + (a.why ? "" : " (그룹 평균 " + (n(a.groupCtr) * 100).toFixed(2) + "%)") + (a.sure === false ? " · 우연일 수 있음" : "") + "</p>" +
          (a.why ? '<p class="ads-small">' + esc(a.why) + "</p>" : "") +
          '<div class="ads-copy-now"><span class="ads-tag">지금</span><b>' + esc(a.headline) + "</b><span>" + esc(a.description) + "</span></div>" +
          arr(a.suggestions).map(function (g, gi) {
            return '<div class="ads-copy-new"><span class="ads-tag is-new">제안</span><b>' + esc(g.headline) + "</b><span>" + esc(g.description) + '</span><button type="button" class="ads-mark" data-copy-text="' + esc((g.headline || "") + "\n" + (g.description || "")) + '">복사</button>' +
              (APPLY && a.adId ? opBtn("add_ad", "copy:" + a.adId + "|" + gi, "새 문구로 추가") : "") + "</div>";
          }).join("") + "</div>";
      }).join("")) : "";
    var nk = arr(R.negativeKeywords).filter(function (x) { return x && x.term; });
    var neg = nk.length ? panel('<div class="ads-row"><h2 class="ads-h3">제외 키워드 후보</h2><button type="button" class="btn btn-ghost btn-xs" data-copy-text="' + esc(nk.map(function (x) { return x.term; }).join("\n")) + '">전체 복사 (' + nk.length + '개)</button></div>' +
      '<p class="ads-muted ads-small">돈만 쓰고 팔리지 않은 검색어입니다. 네이버 광고시스템의 <b>제외 키워드</b>에 붙여 넣으면 이 검색어에는 광고가 뜨지 않습니다.</p>' +
      '<div class="table-scroll"><table class="ads-table"><thead><tr><th>검색어</th><th>광고비</th><th>클릭</th><th class="ads-l">이유</th></tr></thead><tbody>' +
      nk.map(function (x) { return '<tr><td class="ads-name">' + esc(x.term) + '<span class="ads-sub2">' + esc(x.campaign) + (x.adgroup ? " · " + esc(x.adgroup) : "") + "</span></td><td>" + won(x.cost) + "</td><td>" + cnt(x.clk) + '</td><td class="ads-l">' + esc(x.reason) +
        (APPLY ? ' <button type="button" class="ads-mark ads-apply" data-apply-op="negative" data-apply-id="' + esc("neg:" + (x.adgroupId || "") + "|" + x.term) + '">제외 키워드 등록</button>' : "") + "</td></tr>"; }).join("") +
      "</tbody></table></div>") : "";
    var pk = arr(R.positiveKeywords).filter(function (x) { return x && x.term; });
    var posKw = pk.length ? panel('<h2 class="ads-h3">새 키워드로 등록해 볼 검색어</h2><p class="ads-muted ads-small">손님이 실제로 검색해 들어온 말, 그리고 네이버 연관 검색어 중 이 상품과 맞는 말(<b>AI 제안</b>)입니다. 키워드로 등록하면 입찰가를 따로 정할 수 있습니다. 경쟁이 <b>낮음</b>인 말이 싸게 들어오기 좋습니다.</p>' +
      '<div class="table-scroll"><table class="ads-table"><thead><tr><th>검색어</th><th>클릭</th><th>광고비</th><th class="ads-l">클릭률</th></tr></thead><tbody>' +
      pk.map(function (x) {
        var ai = x.source === "ai", lead = n(x.leads) > 0;
        return '<tr><td class="ads-name">' + esc(x.term) + (ai ? ' <span class="ads-tag is-new">AI 제안</span>' : lead ? ' <span class="ads-tag is-new">문의 ' + cnt(x.leads) + "건</span>" : "") + '<span class="ads-sub2">' + esc(x.campaign) + (x.adgroup ? " · " + esc(x.adgroup) : "") + "</span></td><td>" + (ai ? "-" : cnt(x.clk)) + "</td><td>" + (ai || lead ? "-" : won(x.cost)) + '</td><td class="ads-l">' +
          (ai ? "월 검색 " + cnt(x.monthly) + "회" + (x.comp ? " · 경쟁 " + esc(x.comp) : "") : lead ? "광고 방문 " + cnt(x.clk) + "번에 문의 " + cnt(x.leads) + "건" : (n(x.ctr) * 100).toFixed(2) + "%") + posBtn(x) + "</td></tr>";
      }).join("") +
      "</tbody></table></div>") : "";
    var at = arr(R.adTests).filter(function (x) { return x && (x.winner || x.loser); });
    var adTests = at.length ? panel('<h2 class="ads-h3">문구 A/B 결과</h2><p class="ads-muted ads-small">같은 광고그룹 안의 광고 문구끼리 클릭률을 견줬습니다. 확실도가 높을수록 우연이 아닐 가능성이 큽니다.</p>' +
      at.map(function (x) {
        return '<div class="ads-copy"><p class="ads-small ads-muted">' + esc(x.campaign) + " · " + esc(x.adgroup) + (x.confidence != null ? " · 확실도 " + pct(x.confidence) : "") + "</p>" +
          '<div class="ads-copy-new"><span class="ads-tag is-new">이긴 문구</span><b>' + esc(x.winner) + "</b><span>클릭률 " + (n(x.winnerCtr) * 100).toFixed(2) + "%</span></div>" +
          '<div class="ads-copy-now"><span class="ads-tag">진 문구</span><b>' + esc(x.loser) + "</b><span>클릭률 " + (n(x.loserCtr) * 100).toFixed(2) + "%</span>" + adTestBtn(x) + "</div>" +
          (x.action ? '<p class="ads-small">' + esc(x.action) + "</p>" : "") + "</div>";
      }).join("")) : "";
    var lq = arr(R.lowQuality).filter(function (x) { return x && x.name; });
    // 클릭률 진단: 순위 탓인지 문구 · 연관성 탓인지 (엔진 ctrDiag, 계정의 '순위별 보통 클릭률'과 비교)
    var cdg = R.ctrDiag || {};
    var ctrRow = function (x) {
      return "<tr><td>" + esc(x.name) + (x.adgroup ? '<span class="ads-sub2">' + esc(x.adgroup) + "</span>" : "") + (x.fix ? '<span class="ads-sub2"><b>' + esc(x.fix) + "</b></span>" : "") + "</td><td>" + esc(x.rank) + "위</td><td>" +
        (Math.round(n(x.ctr) * 1000) / 10) + "%</td><td>" + (Math.round(n(x.exp) * 1000) / 10) + "%</td><td>" + won(x.cost) + "</td></tr>";
    };
    var ctrTable = function (title, hint, rows) {
      return rows.length ? '<p class="ads-small"><b>' + esc(title) + '</b> <span class="ads-tag">' + cnt(rows.length) + "개</span></p>" +
        '<p class="ads-muted ads-small">' + esc(hint) + "</p>" +
        '<div class="table-scroll"><table class="ads-table"><thead><tr><th>키워드</th><th>평균 순위</th><th>클릭률</th><th>그 순위 보통</th><th>광고비</th></tr></thead><tbody>' +
        rows.map(ctrRow).join("") + "</tbody></table></div>" : "";
    };
    var ctrPanel = (arr(cdg.low).length || arr(cdg.high).length || arr(cdg.rankOnly).length) ? panel('<h2 class="ads-h3">클릭률이 낮은 이유</h2>' +
      '<p class="ads-muted ads-small">순위가 낮으면 원래 덜 눌립니다. 그래서 이 계정에서 같은 순위의 키워드가 보통 얼마나 눌리는지와 비교했습니다' +
      (cdg.curve ? " (1위 " + (Math.round(n(cdg.curve["1"]) * 1000) / 10) + "% · 3위 " + (Math.round(n(cdg.curve["3"]) * 1000) / 10) + "% · 5위 " + (Math.round(n(cdg.curve["5"]) * 1000) / 10) + "%)" : "") + ".</p>" +
      ctrTable("순위에 비해 덜 눌림: 문구 · 키워드부터 고치기", "입찰가를 올려도 잘 안 눌립니다. 광고 제목에 이 키워드를 넣거나, 더 맞는 광고그룹 · 문구로 옮기는 것이 먼저입니다.", arr(cdg.low)) +
      ctrTable("순위에 비해 잘 눌림: 찾는 사람이 원하는 광고", "같은 순위의 다른 키워드보다 확실히 많이 눌립니다. 클릭 단가가 감당되면 순위를 올려 볼 만한 후보입니다.", arr(cdg.high)) +
      ctrTable("순위가 낮아 덜 보일 뿐", "그 순위로는 보통만큼 눌립니다. 클릭률이 낮은 건 문구 탓이 아니라 순위 탓입니다.", arr(cdg.rankOnly))) : "";
    var lowQ = lq.length ? panel('<h2 class="ads-h3">네이버 품질 점수가 낮은 키워드</h2><p class="ads-muted ads-small">네이버가 키워드마다 매기는 두 점수(검색어와 맞는 정도 · 눌릴 가능성, 각 10점) 가운데 하나라도 3점 이하인 키워드입니다. 고치는 방법: <b>키워드를 광고 제목에 넣기</b> · <b>그 키워드와 맞는 랜딩페이지로 보내기</b> · 관련 없는 키워드는 다른 광고그룹으로 나누기.</p>' +
      '<div class="table-scroll"><table class="ads-table"><thead><tr><th>키워드</th><th>점수 (10점)</th><th>광고비</th><th class="ads-l">클릭</th></tr></thead><tbody>' +
      lq.map(function (x) { return '<tr><td class="ads-name">' + esc(x.name) + '<span class="ads-sub2">' + esc(x.campaign) + (x.adgroup ? " · " + esc(x.adgroup) : "") + "</span>" + (x.fix ? '<span class="ads-sub2">→ ' + esc(x.fix) + "</span>" : "") + (x.landingAdvice ? '<span class="ads-sub2">AI 페이지 점검: ' + esc(x.landingAdvice) + "</span>" : "") + '</td><td><span class="ads-v v-stop">' + (x.relScore != null || x.clkScore != null ? "연관 " + esc(x.relScore != null ? x.relScore : "-") + " · 클릭 " + esc(x.clkScore != null ? x.clkScore : "-") : esc(x.qi)) + "</span></td><td>" + won(x.cost) + '</td><td class="ads-l">' + cnt(x.clk) + "</td></tr>"; }).join("") +
      "</tbody></table></div>") : "";
    var bl2 = arr(R.budgetLimited).filter(function (x) { return x && (x.title || x.campaign); });
    var budget = bl2.length ? panel('<h2 class="ads-h3">하루 예산이 일찍 떨어지는 캠페인</h2><div class="ads-cards">' + bl2.map(function (x) {
      return '<div class="ads-card"><span class="ads-tag">' + esc(x.campaign) + "</span><b>" + esc(x.title || "예산 소진") + "</b><p>" + esc(x.detail || "") +
        '</p><p class="ads-small ads-muted">하루 예산 ' + won(x.budget) + " · 쓴 돈 " + won(x.spent) + (x.stopHour != null ? (x.once ? " · 어제 " : " · 보통 ") + esc(x.stopHour) + "시쯤 멈춤" : "") + (x.verdict ? " · 판단 " + esc(x.verdict) : "") + "</p>" + budgetBtn(x) + "</div>";
    }).join("") + "</div>") : "";
    var expLine = data.experiment ? '<div class="ads-alert is-info"><b>' + esc(data.experiment) + "</b>" + (R.experiment && R.experiment.note ? "<p>" + esc(R.experiment.note) + "</p>" : "") +
      "<p>추천을 따르는 '실험군' 과 일부러 그대로 두는 '대조군' 을 나눠, 추천이 정말 돈이 되는지 견줍니다.</p></div>" : "";
    var btLine = R.backtest && R.backtest.summary ? '<p class="ads-muted ads-small">추천 적중률(지난 4주 검증): ' + esc(R.backtest.summary) + "</p>" : "";
    var sugs = arr(R.suggestions);
    var sug = sugs.length ? panel('<h2 class="ads-h3">새로 추가해 볼 만한 키워드</h2><p class="ads-muted ads-small">잘 되는 키워드(' + esc(arr(R.hints).join(", ")) + ")와 연관된 키워드 중 아직 안 쓰는 것 · 월간 검색수 순</p>" +
      '<div class="ads-sugs">' + sugs.map(function (s) {
        return '<div class="ads-sug"><b>' + esc(s.keyword) + '</b><span class="ads-muted">월 ' + cnt(s.monthly) + "회" + (s.comp ? " · 경쟁 " + esc(s.comp) : "") + "</span></div>";
      }).join("") + "</div>") : "";
    after.push(function () {
      if (!window.AdsChart) return;
      var rowsD = arr(R.daily).map(function (d) { return { label: String(d.date || "").slice(5), cost: n(d.cost), sales: n(d.sales), profit: n(d.profit), clk: n(d.clk), conv: n(d.conv), partial: !!d.partial, leads: n(d.leads) }; });
      // 효율 모드에서는 이익 선이 늘 0 이라 그리지 않는다
      window.AdsChart.daily(document.getElementById("nv-c1"), rowsD, EFF
        ? [{ key: "cost", label: "광고비", type: "bar", color: "#cbd5e1" }]
        : NOMARGIN ? [{ key: "cost", label: "광고비", type: "bar", color: "#cbd5e1" }, { key: "sales", label: "전환매출", type: "line", color: "#d97706" }]
        : [{ key: "cost", label: "광고비", type: "bar", color: "#cbd5e1" }, { key: "sales", label: "전환매출", type: "line", color: "#d97706" }, { key: "profit", label: "실제 이익", type: "line", color: "#059669" }],
        { extra: function (r) { return "클릭 " + cnt(r.clk) + "회" + (r.conv ? " · 전환 " + cnt(r.conv) + "건" : "") + (r.leads ? " · 문의 " + cnt(r.leads) + "건" : ""); } });
      // 켜 둔 키워드 밖(확장 검색 · 꺼진 키워드)에서 나간 돈도 한 조각으로, 빼면 조각의 합이 위 광고비와 안 맞음
      window.AdsChart.donut(document.getElementById("nv-c2"), donutData(R.byVerdict).concat(n(OFFK.cost) > 0 ? [{ label: "키워드 밖", value: n(OFFK.cost), color: "#7c3aed" }] : []));
    });
    // 이번 주 추천 한 번에, 증액 · 감액 입찰가만 (끄기 · 등록 · 예산은 하나씩)
    var weekPlan = APPLY ? arr(R.items).filter(function (i) {
      return /^(nkw|grp)-/.test(String(i.id || "")) && i.experiment !== "control" && (i.verdict === "증액" || i.verdict === "감액");
    }) : [];
    var weekly = weekPlan.length ? panel('<div class="ads-row"><h2 class="ads-h3">이번 주 입찰가 최적화</h2>' +
      '<button type="button" class="btn btn-primary btn-sm" data-apply-week="' + weekPlan.length + '">추천 ' + cnt(weekPlan.length) + "개 한 번에 적용</button></div>" +
      '<p class="ads-muted ads-small">올릴 키워드 ' + cnt(weekPlan.filter(function (i) { return i.verdict === "증액"; }).length) + "개 · 낮출 키워드 " +
      cnt(weekPlan.filter(function (i) { return i.verdict === "감액"; }).length) + "개. 한 번에 ±30% 안에서만, 같은 항목은 7일에 한 번, 네이버의 지금 값을 확인한 뒤 바꿉니다. " +
      "광고비 큰 순서로 한 번에 15개까지, 남으면 다시 누르면 이어서 합니다. 끄기 · 키워드 등록 · 예산은 아래에서 하나씩 확인해 주세요.</p>") : "";
    // ── 지금 할 일, 리포트를 열면 가장 먼저 보이는 3~4줄. 나머지는 아래 '자세히' 칸에 접어 둔다 ──
    var its = arr(R.items).filter(function (i) { return i && n(i.cost) > 0; });
    var top = function (v, key) { return its.filter(function (i) { return i.verdict === v; }).sort(function (a, b) { return n(b[key]) - n(a[key]); })[0]; };
    var todo = [];
    var stop = top("중단 검토", "cost"), up = top("증액", EFF ? "clk" : "profit"), down = top("감액", "cost");
    if (stop) todo.push(["끄기", "'" + stop.name + "' 광고 끄기 검토", "광고비 " + won(stop.cost) + (EFF ? "" : " · 남은 돈 " + won(stop.profit)) + (stop.note ? ", " + stop.note : "")]);
    if (up) todo.push(["올리기", "'" + up.name + "' 입찰가 올리기", EFF ? (up.note || "") : "광고로 남은 돈 " + won(up.profit) + ", 더 키울 수 있는 키워드"]);
    if (down && todo.length < 3) todo.push(["낮추기", "'" + down.name + "' 입찰가 낮추기", "광고비 " + won(down.cost) + (down.note ? ", " + down.note : "")]);
    var shift = arr(R.budgetShift)[0];
    if (shift && todo.length < 4) todo.push(["예산", "'" + shift.from + "' → '" + shift.to + "' 하루 " + won(shift.amount) + " 옮기기", "총 광고비는 그대로, 손해 나는 캠페인 예산을 예산이 모자라는 잘 되는 캠페인으로"]);
    var negN = arr(R.negativeKeywords).length;
    if (negN && todo.length < 4) todo.push(["막기", "제외 키워드 " + negN + "개 등록", "돈만 쓰고 손님이 안 되는 검색어, 아래 '검색어 · 광고 문구'에서 복사"]);
    var spTodo = R.setupPlan ? arr(R.setupPlan.items).filter(function (i) { return i && i.status === "todo" && !(PLAT && i.area === "전환 추적"); })[0] : null;
    if (spTodo && todo.length < 4) todo.push(["세팅", spTodo.area + ", " + spTodo.title, spTodo.action || ""]);
    // 엔진이 세운 실행 계획표가 있으면 그것을 쓴다, 기대 효과(원) 큰 순 · 확실도 · 며칠째 대기
    var PLAN_KIND = { money: "충전", resume: "다시 켜기", stop: "끄기", down: "낮추기", up: "올리기", neg: "막기", add: "키워드", budget: "예산", segment: "시간·기기", copy: "문구", quality: "품질", ext: "확장소재", setup: "세팅" };
    // 플레이스 · 블로그 고객: 할 수 없는 '전환 추적 설치'를 할 일로 띄우지 않음 (아래 전화 · 예약 칸이 대신함)
    var plan = arr(R.plan).filter(function (x) { return x && x.title && !(PLAT && String(x.id || "").indexOf("setup:전환 추적") === 0); });
    // 마진율을 고객에게 확인하기 전, 손해로 보이는 키워드가 실제로는 이익일 수 있어 '끄기' 앞에 주의를 붙임
    function line(k, v) { return v ? "<div>" + (k ? "<dt>" + esc(k) + "</dt>" : "<dt></dt>") + "<dd>" + esc(v) + "</dd></div>" : ""; }
    var planMax = arr(R.plan).reduce(function (a, x) { return Math.max(a, n(x && x.saveDay), n(x && x.gainDay)); }, 0);
    function planRow(x, i) {
      var caution = x.caution || "";
      if (NOMARGIN && !BL && (x.kind === "stop" || x.kind === "down")) caution = "마진율 확인 전입니다, 끄지 말고 입찰가만 조금 낮춰 보세요." + (caution ? " " + caution : "");
      var meta = [esc(PLAN_KIND[x.kind] || "할 일"), "확실도 " + esc(x.confidence || "-"),
        x.how === "auto" ? (AUTOPILOT ? "자동 운영이 처리" : "자동 운영 가능") : "직접 설정"];
      // '그동안 약 얼마'는 한 키워드처럼 같은 대상이 이어지는 할 일만 (제외 키워드 묶음 등은 날마다 내용이 바뀜)
      var one = Math.max(n(x.saveDay), n(x.gainDay)), single = /^(stop|down|up|reach|brand|cpc|qi|seg|ab|budget|shift|shopdown|shopup):/.test(String(x.id || ""));
      if (n(x.pendingDays) >= 3) meta.push('<em class="ads-plan-late">' + cnt(x.pendingDays) + "일째 대기" + (single && one > 0 ? ", 그동안 약 " + won(one * n(x.pendingDays)) : "") + "</em>");
      var eff = String(x.effect || "").replace(/\s*\(어림\)\s*$/, "");
      var barW = planMax * 30 >= SMALL && one > 0 ? Math.max(3, Math.round(one / planMax * 100)) : 0;
      return '<li class="ads-plan k-' + esc(x.kind || "etc") + (x.kind === "money" || x.kind === "resume" ? " is-urgent" : "") + '">' +
        '<span class="ads-plan-no" title="' + (i + 1) + '번째">' + esc(PLAN_KIND[x.kind] || "할 일") + "</span>" +
        '<div class="ads-plan-body"><div class="ads-plan-head"><b class="ads-plan-title">' + esc(x.title) + "</b>" +
        (eff ? '<span class="ads-plan-eff">' + esc(eff) + "</span>" : "") + "</div>" +
        '<p class="ads-plan-meta">' + meta.join('<span aria-hidden="true"> · </span>') + "</p>" +
        '<dl class="ads-plan-dl">' + line("왜", x.why) + line("어디서", x.where && String(x.steps || "").indexOf(x.where) >= 0 ? "" : x.where) +      // '어떻게'에 같은 길이 들어 있으면 한 번만
       
        line("어떻게", x.steps || (x.how !== "auto" ? x.howText : "")) +
        line("주의", caution) + "</dl>" +
        (barW ? '<span class="ads-plan-bar" aria-hidden="true"><i style="width:' + barW + '%"></i></span>' : "") +
        (APPLY && arr(x.apply).length ? '<div class="ads-apply-row">' + arr(x.apply).filter(function (a) { return a && a.op && a.id; }).map(function (a) { return opBtn(a.op, a.id, a.label || "적용"); }).join("") +
          '<span class="ads-sub2">누르면 바꿀 값을 먼저 보여 주고, 확인하면 네이버에 바로 적용합니다. 조치 기록에서 되돌릴 수 있습니다.</span></div>' : "") + "</div></li>";
    }
    var planTotal = plan.reduce(function (a, x) { return a + Math.max(n(x.saveDay), n(x.gainDay)); }, 0);
    // 맨 위에 내세우는 것은 한 달 광고비의 3% 가 넘을 때만 (63만 원 쓰는 곳에 '한 달 +1만 원'). 메일 제목(revate mailer.HEAD_SHARE)과 같게
    var BIG = !HALT && planTotal * 30 >= Math.max(SMALL, n(t.cost) / Math.max(1, n(days)) * 30 * 0.03);
    // 효과가 모두 '광고비를 덜 쓰는 것'이면 '+' 나 '효과'라 하지 않고 줄어드는 광고비라고 말함
    var CUT = NOMARGIN || (EFF && !plan.some(function (x) { return n(x.gainDay) > 0; }));
    // 낮추려는 광고가 지금 매출의 20% 이상을 내고 있으면, 아끼는 돈과 함께 매출도 줄 수 있다고 말함
    var cutSales = CUT && n(t.sales) > 0 ? Math.min(1, plan.reduce(function (a, x) { return a + n(x.salesDay); }, 0) * n(days) / n(t.sales)) : 0, RISK = BIG && cutSales >= 0.2;
    var todoPanel = plan.length ? panel('<div class="ads-plan-top"><h2 class="ads-h3">지금 할 일</h2>' +
        (BIG ? '<span class="ads-plan-sum">모두 하면 한 달 ' + (CUT ? "광고비 " : "") + "약 <b>" + won(planTotal * 30) + "</b>" + (CUT ? " 절약" : "") + "</span>" : "") + "</div>" +
        '<p class="ads-muted ads-small">효과가 큰 순서입니다. ' + (AUTOPILOT ? "'자동 운영이 처리'는 따로 하지 않으셔도 됩니다." : "'자동 운영 가능'은 자동 운영을 켜면 알아서 합니다.") + "</p>" +
        '<ol class="ads-plans">' + plan.slice(0, 5).map(planRow).join("") + "</ol>" +
        (plan.length > 5 ? '<details class="ads-fold"><summary><b>나머지 ' + cnt(plan.length - 5) + "개</b></summary><ol class=\"ads-plans\">" + plan.slice(5).map(function (x, i) { return planRow(x, i + 5); }).join("") + "</ol></details>" : "") +
        '<p class="ads-muted ads-small">효과는 지난 기간 숫자로 잡은 어림입니다. 확실도는 판단에 쓴 클릭 수로 정합니다 (낮음 = 아직 시험 삼아).</p>')
      : todo.length ? panel('<h2 class="ads-h3">지금 할 일</h2><ol class="ads-todo">' + todo.map(function (t) {
      var d = String(t[2] || ""); if (d.length > 110) d = d.slice(0, 108) + "…";
      return '<li><span class="ads-todo-k">' + esc(t[0]) + "</span><div><b>" + esc(t[1]) + "</b>" + (d ? '<span class="ads-sub2">' + esc(d) + "</span>" : "") + "</div></li>";
    }).join("") + "</ol>") : "";
    function fold(title, hint, body) {
      return body ? '<details class="ads-fold"><summary><b>' + esc(title) + "</b>" + (hint ? ' <span class="ads-muted ads-small">' + esc(hint) + "</span>" : "") + '</summary><div class="ads-fold-body">' + body + "</div></details>" : "";
    }
    var nItems = n(R.itemCount) || arr(R.items).length;
    // ── 맨 위 한 장 요약: 결론 한 문장 + 손익분기 막대 (시안 A) ──
    var man = function (v) { var x = Math.trunc(n(v) / 10000); return Math.abs(n(v)) >= 10000 ? (x < 0 ? "−" : "") + Math.abs(x).toLocaleString("ko-KR") + "만 원" : won(v); };
    var nPlan = plan.filter(function (x) { return Math.max(n(x.saveDay), n(x.gainDay)) > 0; }).length;
    var be = n(R.breakEvenRoas) || (n(st.margin) > 0 ? 100 / n(st.margin) : 0), roas = n(t.realRoas || t.roas);
    var cst = /^(좋음|주의|위험)\s*[:：]/.exec(String(R.aiComment || "").trim());
    var vk = cst ? cst[1] : BL && NOMARGIN && !EFF && be > 0 ? (roas >= be ? "좋음" : roas >= be * 0.85 ? "주의" : "위험") : (!EFF && !NOMARGIN && be > 0 ? (n(t.profit) >= 0 ? "좋음" : roas >= be * 0.85 ? "주의" : "위험") : "");
    var vtxt = (BL && NOMARGIN ? { "좋음": "좋음, 시작 전보다 효율이 좋습니다", "주의": "주의, 시작 전 효율 바로 아래", "위험": "위험, 시작 전보다 효율이 낮습니다" }
      : { "좋음": "좋음, 광고로 남는 돈이 나고 있습니다", "주의": "주의, 손익분기 바로 아래", "위험": "위험, 광고비가 새고 있습니다" })[vk] || "";
    var line1 = HALT ? "광고가 " + HALT + "일" + (HALT === ALLD.length ? " 넘게" : "째") + " 멈춰 있습니다." : EFF ? "광고비 " + man(t.cost) + ", 클릭 " + cnt(t.clk) + "회." : "광고비 " + man(t.cost) + "으로 매출 " + man(t.sales) + ".";
    var line2 = HALT ? "다시 켜는 것이 먼저입니다." : BIG ? "할 일 " + cnt(nPlan) + "개를 " + (nPlan > 1 ? "모두 " : "") + "하면 " + (CUT ? "<em>한 달 광고비 약 " + esc(man(planTotal * 30)) + "</em>을 줄일 수 있습니다." : "<em>한 달 +" + esc(man(planTotal * 30)) + "</em> " + (EFF ? "효과가 납니다." : "더 남습니다.")) : "";
    var lead2 = HALT ? "멈추기 전까지 최근 " + days + "일 동안 광고비 " + won(t.cost) + ", 클릭 " + cnt(t.clk) + "회. " + (data.haltLine ? String(data.haltLine) + " " : "") + (haltAlert ? "" : "비즈머니 잔액, 꺼 둔 캠페인, 네이버 검수 보류를 확인해 주세요. 일부러 끄셨다면 그대로 두셔도 됩니다.") : plan[0] ? "가장 큰 할 일: " + String(plan[0].title || "") + (plan[0].why ? ", " + String(plan[0].why) : "") : "";
    if (!HALT && plan[0] && lead2.length > 110) lead2 = "가장 큰 할 일: " + String(plan[0].title || "");      // 이유까지 붙여 길어지면 잘리지 않게 제목만 (이유는 아래 할 일에 있음)
    if (!HALT && lead2.length > 110) lead2 = lead2.slice(0, 108) + "…";
    // 공휴일 · 늘 쉬던 요일이라 쉬는 중 (아침 분석이 rest 를 붙임). 어제 0원을 보고 놀라지 않게 먼저 말함
    if (!HALT && !data.resumed && R.rest && n(R.rest.days) > 0) lead2 = String(R.rest.why || "쉬는 날") + "이라 지금은 광고가 " + cnt(R.rest.days) + "일째 쉬는 중입니다. " + lead2;
    if (BL && NOMARGIN && !EFF) be = n(BL.roas) / 100;
    var gauge = !HALT && !EFF && (!NOMARGIN || BL) && be > 0 ? (function () {
      var max = Math.max(be * 1.5, roas * 1.1, 1), at = Math.min(100, roas / max * 100), bp = be / max * 100, gap = Math.round((roas - be) * 100);
      var beName = BL && NOMARGIN ? "시작 전" : "손익분기";
      return '<div class="ads-gauge"><div class="ads-gauge-t"><span>광고 수익률 (실제 ROAS)</span><span>' + (BL && NOMARGIN ? "이전 성과 기준" : "마진 " + esc(st.margin) + "% 기준") + "</span></div>" +
        '<div class="ads-gauge-bar' + (roas >= be ? " is-ok" : "") + '"><i style="width:' + at.toFixed(1) + '%"></i><span class="ads-gauge-be" style="left:' + bp.toFixed(1) + '%">' + beName + " " + pct(be) + "</span>" +
        '<span class="ads-gauge-me" style="left:' + at.toFixed(1) + '%"></span></div><div class="ads-gauge-l"><span>0%</span><span>' + pct(max) + "</span></div>" +
        '<p class="ads-gauge-big"><b>' + pct(roas) + "</b><span>" + (gap >= 0 ? beName + "보다 <em class=\"ads-up\">" + gap + "%p 위</em>" : beName + "까지 <em class=\"ads-warn\">" + (-gap) + "%p</em> 남음") + "</span></p></div>";
    })() : BIG ? '<div class="ads-gauge ads-gauge-sum"><div class="ads-gauge-t"><span>할 일을 모두 하면</span></div><p class="ads-gauge-big"><b>' + (CUT ? "" : "+") + esc(man(planTotal * 30)) + "</b><span>" + (CUT ? "한 달에 줄어드는 광고비 (어림)" : "한 달 효과 (어림)") + "</span></p></div>" : "";
    var heroTag = data.demo ? "h2" : "h1";
    var hero = panel('<div class="ads-hero2"><div class="ads-hero2-main"><p class="ads-hero2-eye"><b>' + esc(NAME) + "</b> 님 · 네이버 광고 · " + esc(String(p.since || "").slice(5).replace("-", "/")) + " – " + esc(String(p.until || "").slice(5).replace("-", "/")) + " (" + esc(days) + "일)" +
      CONVTAG + "</p>" +
      (vtxt && !HALT ? '<span class="ads-verdict is-' + { "좋음": "ok", "주의": "warn", "위험": "bad" }[vk] + '"><i></i>' + esc(vtxt) + "</span>" : "") +
      // 예시 화면은 맨 위 '매일 아침 이런 리포트를 받습니다' 가 이 쪽의 제목(h1)이라, 결론 줄은 그 아래 제목(h2)으로 둔다
      "<" + heroTag + ' class="ads-hero2-h">' + esc(line1) + (line2 ? "<br>" + line2 : "") + "</" + heroTag + ">" + (RISK ? '<p class="ads-hero2-sub">다만 지금 매출의 약 ' + Math.round(cutSales * 100) + "%를 내는 광고들이라, 매출도 함께 줄 수 있습니다.</p>" : "") + (lead2 ? '<p class="ads-hero2-sub">' + esc(lead2) + "</p>" : "") +
      '<p class="ads-hero2-meta">' + (BL && NOMARGIN ? "이전 성과 기준 (시작 전 ROAS " + esc(Math.round(n(BL.roas))) + "%)" : BASIS) + (Number(st.refund) > 0 ? " · 반품·취소 " + esc(st.refund) + "% 반영" : "") +
      " · 업데이트 " + esc(String(R.generatedAt || "").replace("T", " ").slice(0, 16)) + "</p></div>" + gauge + "</div>", "ads-heropanel");
    // 휴대폰에서 화면이 길어 원하는 칸까지 한참 내려야 함: 맨 위에 '바로 가기' 줄 (있는 칸만)
    var A = function (id) { return '<a class="ads-anchor" id="' + id + '" aria-hidden="true"></a>'; };
    var jumps = [[todoPanel, "rp-todo", "할 일"], [charts, "rp-charts", "그래프"], [weekly, "rp-weekly", "주간 성적표"], [PLAT && callsPanel(), "rp-calls", "전화 · 예약"], [leadsPanel, "rp-leads", "문의"],
      [nItems, "rp-recs", "키워드 추천"], [offN, "rp-off", "나가지 않는 광고"], [true, "rp-setup", "세팅 점검"], [negN || arr(R.adCopy).length || arr(cdg.low).length, "rp-search", "검색어 · 문구"]]
      .filter(function (j) { return j[0]; });
    var jumpNav = jumps.length >= 3 ? '<nav class="ads-jump ads-noprint" aria-label="리포트 바로 가기">' +
      jumps.map(function (j) { return '<a href="#' + j[1] + '">' + esc(j[2]) + "</a>"; }).join("") + "</nav>" : "";
    return hero + jumpNav + kpis + A("rp-todo") + (todoPanel ? '<div class="ads-split">' + todoPanel + comment + "</div>" : comment) + A("rp-calls") + (PLAT ? callsPanel() : "") + memo + effNote + track +
      A("rp-weekly") + weekly + A("rp-leads") + leadsPanel + proof + store + A("rp-charts") + charts +
      fold("유난히 돈이 많이 나간 날", spk.map(function (x) { return String(x.date).slice(5) + " " + won(x.cost); }).join(" · "), spikes) + A("rp-recs") +
      fold("키워드 · 캠페인별 추천", nItems ? "키워드 " + cnt(nItems) + "개 · 끄기 · 낮추기 · 올리기" : "", actions + shopping + campTable + rankPanel) +
A("rp-off") + fold("나가지 않는 광고", cnt(offN) + "개 · 심사 반려 · 품절", offAds) +
A("rp-setup") + fold("세팅 점검 · 더 아낄 수 있는 곳", (R.setupPlan ? R.setupPlan.score + " / " + R.setupPlan.total + " 잘 됨" : "") + (arr(R.insights).length ? " · 제안 " + arr(R.insights).length + "개" : ""), setup + insights + budget + runTimes + breakdown + draft) +
A("rp-search") + fold("검색어 · 광고 문구", [negN ? "제외 후보 " + negN + "개" : "", arr(R.adCopy).length ? "문구 제안" : "", arr(cdg.low).length ? "덜 눌리는 키워드 " + arr(cdg.low).length + "개" : ""].filter(Boolean).join(" · "), neg + posKw + adTests + adCopy + extEffect + extIdeas + ctrPanel + lowQ + sug) +
      fold("검증 · 학습 기록", "", expLine + btLine) +
      '<p class="ads-muted ads-small ads-center">' + (AUTOPILOT ? "자동 운영이 켜져 있어 입찰가 · 끄기 · 제외 키워드 등은 정해진 한도 안에서 알아서 바뀝니다. 바뀐 것은 모두 조치 기록에 남고, 거기서 되돌리거나 담당자에게 말씀하시면 됩니다."
        : "자동 운영이 꺼져 있어 광고 설정은 자동으로 바뀌지 않습니다. 추천 조치는 담당자와 상의한 뒤 반영됩니다.") + (EFF ? "" : " · 실제 이익 = 전환매출 × 마진율 − 광고비") + "</p>";
  }

  // ===================== 쿠팡 =====================
  function coupangPane() {
    var t = C.totals || {}, p = C.period || {}, st = C.settings || {};
    var head = panel('<div class="ads-reporthead"><div><p class="ads-eyebrow">유어팀 광고 리포트</p><h1 class="ads-h2">' + esc(NAME) + " 님 쿠팡 광고</h1>" +
      '<p class="ads-muted ads-small">' + (p.since ? esc(p.since) + " ~ " + esc(p.until) + " · " : "") + "마진 " + esc(st.margin != null ? st.margin : "-") + "% · " +
      (st.basis === "dSales1" ? "직접 전환 1일" : st.basis === "tSales14" ? "쿠팡 표시 그대로" : "직접 전환 14일") + " 기준" + (st.vat ? " · 광고비 부가세 포함" : "") + "</p></div>" +
      '<p class="ads-muted ads-small">올린 날 ' + esc(String(C.uploadedAt || "").replace("T", " ").slice(0, 16)) + "</p></div>" +
      '<p class="ads-muted ads-small">쿠팡은 광고 데이터를 자동으로 가져올 수 없어, 쿠팡 광고센터에서 받은 보고서' + (C.fileName ? "(" + esc(C.fileName) + ")" : "") + " 기준입니다. 매일 바뀌지 않습니다.</p>", "ads-headpanel");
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
    // 이번 주 쿠팡 할 일, 쿠팡은 자동으로 바꿀 수 없어, 판단을 '광고비 큰 순 체크리스트'로 (끌 것 · 내릴 것 · 올릴 것)
    var todoSrc = arr(C.keywords).length ? arr(C.keywords) : arr(C.products);
    var pick = function (v, k) { return todoSrc.filter(function (g) { return g.verdict === v; }).sort(function (a, b) { return n(b.cost) - n(a.cost); }).slice(0, k); };
    var tStop = pick("중단 검토", 5), tDown = pick("감액", 5), tUp = pick("증액", 5);
    var tLines = [].concat(
      tStop.map(function (g) { return "끄기: " + g.name + (g.campaign ? " (" + g.campaign + ")" : "") + ", 실제 이익 " + won(g.profit); }),
      tDown.map(function (g) { return "입찰가 20% 내리기: " + g.name + (g.campaign ? " (" + g.campaign + ")" : ""); }),
      tUp.map(function (g) { return "입찰가 20% 올리기: " + g.name + (g.campaign ? " (" + g.campaign + ")" : "") + ", 실제 ROAS " + pct(g.realRoas); }));
    var todo = tLines.length ? panel('<div class="ads-row"><h2 class="ads-h3">이번 주 쿠팡 할 일 (' + tLines.length + '개)</h2>' +
      '<button type="button" class="btn btn-ghost btn-xs" data-copy-text="' + esc(tLines.map(function (x, i) { return (i + 1) + ". " + x; }).join("\n")) + '">목록 복사</button></div>' +
      '<p class="ads-muted ads-small">쿠팡은 광고를 자동으로 바꿀 수 없어, 광고비가 큰 것부터 할 일을 골랐습니다. 쿠팡 광고센터 → 캠페인 → 키워드에서 위에서부터 그대로 하시면 됩니다. 다음 주 보고서를 올리면 결과를 다시 봅니다.</p>' +
      "<ol class=\"ads-todo\">" + tLines.map(function (x) { return "<li>" + esc(x) + "</li>"; }).join("") + "</ol>") : "";
    var tr = arr(C.targetRoas);
    var target = tr.length ? panel('<h2 class="ads-h3">매출최적화 캠페인의 목표 광고수익률에 넣을 값</h2>' +
      '<p class="ads-muted ads-small">쿠팡 AI 는 <b>쿠팡 화면 매출</b>(허수 포함)로 ROAS 를 맞춥니다. 손익분기를 그대로 넣으면 실제로는 손해가 나므로, ' +
      "캠페인마다 '화면 매출 중 실제 매출 비율'로 환산하고 10% 여유를 얹었습니다. 쿠팡 광고센터 → 캠페인 → 목표 광고수익률에 넣으세요.</p>" +
      '<div class="table-scroll"><table class="ads-table"><thead><tr><th>캠페인</th><th>광고비</th><th>지금 화면 ROAS</th><th>실제 매출 비율</th><th>넣을 목표</th><th class="ads-l">판단</th></tr></thead><tbody>' +
      tr.map(function (x) {
        return "<tr><td class=\"ads-name\">" + esc(x.campaign) + "</td><td>" + won(x.cost) + "</td><td>" + pct(x.screenRoas) + "</td><td>" + pct(x.realShare) + "</td><td><b>" + pct(x.targetRoas) + "</b></td>" +
          '<td class="ads-l">' + (x.below ? '<b class="ads-down">목표보다 낮음, 목표를 올리면 광고비가 줄고 이익이 남음</b>' : "목표 이상, 유지") + "</td></tr>";
      }).join("") + "</tbody></table></div>") : "";
    return head + kpis + sum + todo + target + charts + table + '<p class="ads-muted ads-small ads-center">실제 이익 = 인정 매출 × 마진율 − 광고비 · 허수 = 쿠팡이 보여 주는 매출 중 광고 효과로 인정하지 않은 몫</p>';
  }

  // ===================== 메타 · 구글 =====================
  function channelPane(key, label) {
    var ch = CH[key], t = ch.totals || {};
    var kpis = '<div class="ads-kpis">' + kpi("광고비", won(t.cost), "클릭 " + cnt(t.clk) + "회 · 클릭당 " + won(n(t.clk) ? n(t.cost) / n(t.clk) : 0)) +
      kpi("전환", cnt(t.conv) + "건", "전환당 " + won(n(t.conv) ? n(t.cost) / n(t.conv) : 0)) +
      kpi("전환매출", won(t.sales), label + " 화면이 보여 주는 값") + kpi("ROAS", pct(t.roas != null ? t.roas : (n(t.cost) ? n(t.sales) / n(t.cost) : 0)), "광고비 대비 전환매출", "is-warn") + "</div>";
    var camps = arr(ch.campaigns);
    var table = camps.length ? panel('<h2 class="ads-h3">캠페인별</h2><div class="table-scroll"><table class="ads-table"><thead><tr><th>캠페인</th><th>광고비</th><th>클릭</th><th>전환</th><th>전환매출</th><th class="ads-l">ROAS</th></tr></thead><tbody>' +
      camps.map(function (c) { return '<tr><td class="ads-name">' + esc(c.name) + "</td><td>" + won(c.cost) + "</td><td>" + cnt(c.clk) + "</td><td>" + cnt(c.conv) + "</td><td>" + won(c.sales) + '</td><td class="ads-l">' + pct(c.roas) + "</td></tr>"; }).join("") +
      "</tbody></table></div>") : "";
    after.push(function () {
      if (window.AdsChart) window.AdsChart.daily(document.getElementById("ch-" + key), arr(ch.daily).map(function (d) { return { label: String(d.date || "").slice(5), cost: n(d.cost), sales: n(d.sales) }; }),
        [{ key: "cost", label: "광고비", type: "bar", color: "#cbd5e1" }, { key: "sales", label: "전환매출", type: "line", color: "#d97706" }]);
    });
    return panel('<p class="ads-eyebrow">유어팀 광고 리포트</p><h1 class="ads-h2">' + esc(NAME) + " 님 " + esc(label) + " 광고</h1>" +
      '<p class="ads-muted ads-small">' + esc(label) + " 광고 화면이 보여 주는 숫자를 그대로 옮겼습니다. 실제 이익(마진)은 네이버 · 쿠팡만 계산합니다.</p>") +
      kpis + chartBox("일별 광고비 · 전환매출", "ch-" + key) + table;
  }

  // ===================== 합계 =====================
  function sumPane() {
    var nt = (R && R.totals) || {}, ct = (C && C.totals) || {}, np = (R && R.period) || {}, cp = (C && C.period) || {};
    var chCost = CHN.reduce(function (a, c) { return a + n(CH[c[0]].totals.cost); }, 0);
    var cost = n(nt.cost) + n(ct.cost) + chCost;
    var profitKpi = EFF
      ? kpi("실제 남은 돈", "쿠팡만 " + won(ct.profit), LEADS ? "네이버는 문의 수로 판단해 금액은 계산하지 않습니다" : "네이버는 " + (EFFWHY || "전환 추적이 없어") + " 이익을 계산하지 않습니다", n(ct.profit) >= 0 ? "is-up" : "is-down")
      : kpi("광고로 실제 남은 돈", won(n(nt.profit) + n(ct.profit)), "네이버 " + won(nt.profit) + " · 쿠팡 " + won(ct.profit), n(nt.profit) + n(ct.profit) >= 0 ? "is-up" : "is-down");
    if (!C && NOMARGIN) profitKpi = kpi("광고로 생긴 구매 매출", won(nt.sales), "마진율을 넣으면 실제 이익을 계산합니다");
    else if (!C) profitKpi = EFF ? kpi("실제 남은 돈", "알 수 없음", LEADS ? "네이버는 문의 수로 판단해 금액은 계산하지 않습니다" : "네이버는 " + (EFFWHY || "전환 추적이 없어") + " 이익을 계산하지 않습니다", "is-warn")
      : kpi("광고로 실제 남은 돈", won(nt.profit), "네이버 기준 (메타 · 구글은 이익을 계산하지 않습니다)", n(nt.profit) >= 0 ? "is-up" : "is-down");
    else if (!R) profitKpi = kpi("광고로 실제 남은 돈", won(ct.profit), "쿠팡 기준", n(ct.profit) >= 0 ? "is-up" : "is-down");
    var parts = [R ? "네이버 " + won(nt.cost) : "", C ? "쿠팡 " + won(ct.cost) : ""].concat(CHN.map(function (c) { return c[1] + " " + won(CH[c[0]].totals.cost); })).filter(Boolean);
    var kpis = '<div class="ads-kpis">' + kpi("광고비 합계", won(cost), parts.join(" · ")) + profitKpi +
      (NOMARGIN && !C ? "" : kpi("손해 중인 광고비", won((EFF || NOMARGIN || !R ? 0 : n(R.lossCost)) + (C ? n(C.lossCost) : 0)), "이익을 계산하는 매체만", "is-warn")) +
      kpi("아낄 수 있는 광고비", "약 " + won((R ? n(R.saving) : 0) + (C ? n(C.saving) : 0)), "추천대로 조정했을 때", "is-up") + "</div>";
    var row = function (label, per, t, profit) { return "<tr><td>" + esc(label) + '</td><td class="ads-muted">' + esc(per) + "</td><td>" + won(t.cost) + "</td><td>" + profit + "</td></tr>"; };
    var table = panel('<h2 class="ads-h3">매체별</h2><div class="table-scroll"><table class="ads-table"><thead><tr><th>매체</th><th>기간</th><th>광고비</th><th class="ads-l">실제 이익</th></tr></thead><tbody>' +
      (R ? row("네이버 검색광고", (np.since || "") + " ~ " + (np.until || ""), nt, LEADS ? '<span class="ads-muted">문의 ' + cnt(LI ? LI.matched : 0) + "건</span>" : EFF ? '<span class="ads-muted">' + (EFFWHY ? "매출 " + won(nt.sales) + " · 효율 기준" : "전환 추적 없음") + "</span>" : NOMARGIN ? '<span class="ads-muted">마진율 입력 전</span>' : '<b class="' + tone(nt.profit) + '">' + won(nt.profit) + "</b>") : "") +
      (C ? row("쿠팡 광고", cp.since ? cp.since + " ~ " + cp.until : "올린 보고서 기간", ct, '<b class="' + tone(ct.profit) + '">' + won(ct.profit) + "</b>") : "") +
      CHN.map(function (c) { var tt = CH[c[0]].totals; return row(c[1] + " 광고", (np.since || "") + " ~ " + (np.until || ""), tt, '<span class="ads-muted">ROAS ' + pct(tt.roas != null ? tt.roas : (n(tt.cost) ? n(tt.sales) / n(tt.cost) : 0)) + " (이익 계산 안 함)</span>"); }).join("") +
      '</tbody></table></div><p class="ads-muted ads-small">두 매체의 기간이 다를 수 있습니다. 네이버는 매일 아침 최근 ' + esc(n(np.days) || 14) + "일, 쿠팡은 올린 보고서의 기간입니다.</p>");
    var head = panel('<p class="ads-eyebrow">유어팀 광고 리포트</p><h1 class="ads-h2">' + esc(NAME) + " 님 광고 합계</h1>");
    return head + kpis + table;
  }

  // ===================== 조치 기록과 효과 =====================
  function actionsPanel() {
    if (!ACTS.length) return "";
    var rows = ACTS.map(function (a) {
      var e = a.effect || {}, b = e.before || {}, af = e.after || {};
      var eff = e.unmeasured ? '<span class="ads-muted">광고그룹 전체 설정, 계정 전체 클릭 1번 비용 변화로 봅니다 (리포트의 기기별 표)</span>'
        : e.measuring ? '<span class="ads-muted">효과 측정 중 (' + cnt(e.daysLeft) + "일 남음)</span>"
        : "하루 광고비 " + won(b.cost) + " → " + won(af.cost) + (R && R.mode === "efficiency" ? "" : "<br>하루 이익 " + won(b.profit) + " → " + won(af.profit)) +
          "<br>" + (n(e.saved) >= 0 ? '<b class="ads-up">아낀 광고비 약 ' + won(e.saved) + "</b>" : '<b class="ads-down">광고비 ' + won(-n(e.saved)) + " 증가</b>") +
          (e.gone ? ' <span class="ads-muted">(최신 리포트에 없음, 꺼진 것으로 봄)</span>' : "") +
          (a.suggestUndo ? '<br><b class="ads-down">역효과, 조치 뒤 이익이 줄었습니다. 되돌리기를 권합니다.' + (APPLY || a.clientUndo ? "" : " 담당자에게 말씀해 주세요.") + '</b>' : "");
      return "<tr><td>" + esc(String(a.doneAt || "").slice(0, 10)) + '<span class="ads-sub2">' + (a.by === "auto" ? "자동 운영" : a.by === "operator" ? "담당자" : "사장님") + "</span></td>" +
        '<td class="ads-name">' + esc(a.itemName) + '<span class="ads-sub2">' + (a.platform === "coupang" ? "쿠팡" : "네이버") + " · " + esc(a.campaign) + "</span>" +
          (!APPLY && BASE && a.clientUndo ? ' <button type="button" class="ads-mark" data-cundo="' + esc(a.id) + '" aria-label="' + esc(a.itemName + " " + a.action) + ' 되돌리기">되돌리기</button>' : "") + "</td>" +
        "<td>" + esc(a.action) + (a.applied ? ' <span class="ads-tag is-new">네이버에 적용</span>' : "") +
          (a.change && a.change.field === "bidAmt" ? '<span class="ads-sub2">입찰가 ' + won(a.change.before) + " → " + won(a.change.after) + "</span>" : "") +
          (a.undoneAt ? '<span class="ads-sub2">되돌림 ' + esc(String(a.undoneAt).slice(0, 10)) + (a.undoneBy === "client" ? " · 사장님이" : "") + "</span>" : "") +
          (a.memo ? '<span class="ads-sub2">' + esc(a.memo) + "</span>" : "") + (APPLY && a.canUndo ? ' <button type="button" class="ads-mark" data-undo="' + esc(a.id) + '">되돌리기</button>' : "") + "</td>" +
        '<td class="ads-l">' + eff + (a.canDelete ? ' <button type="button" class="ads-mark" data-unmark="' + esc(a.id) + '">지우기</button>' : "") + "</td></tr>";
    }).join("");
    return panel('<div class="ads-row"><h2 class="ads-h3">조치 기록과 효과</h2><div>조치로 아낀 광고비 합계 <span class="ads-saved-total">' + won(data.saved) + "</span></div></div>" +
      '<div class="table-scroll"><table class="ads-table ads-left"><thead><tr><th>날짜</th><th>항목</th><th>조치</th><th class="ads-l">조치 전 → 후 (하루 평균)</th></tr></thead><tbody>' + rows + "</tbody></table></div>" +
      '<p class="ads-muted ads-small">조치한 날부터 리포트 한 기간(보통 28일)이 다 지나야 효과를 잽니다. 아낀 광고비 ≈ (조치 전 하루 광고비 − 조치 후 하루 광고비) × 조치 뒤 지난 날수.</p>');
  }
  function askPanel() {
    if (!data.canAsk || !BASE) return "";
    return panel('<h2 class="ads-h3">궁금한 걸 물어보세요</h2><p class="ads-muted ads-small">이 리포트의 숫자를 바탕으로 AI 가 답합니다. 광고 설정을 바꾸지는 않습니다. 하루 20번까지.</p>' +
      '<form class="ads-ask" data-ask><textarea name="question" maxlength="' + esc(data.askMax || 300) + '" placeholder="예: 어떤 키워드부터 줄이면 좋을까요?" aria-label="질문"></textarea>' +
      '<p class="ads-row" style="margin-top:8px"><span class="ads-muted ads-small" data-ask-msg role="status"></span><button class="btn btn-primary btn-sm">물어보기</button></p></form><div class="ads-answer" data-ask-answer hidden></div>');
  }
  // 플레이스 · 블로그로 가는 광고: 전화 · 예약을 자동으로 못 세니, 달마다 건수 하나를 받아 1건당 광고비를 보여 줌
  function callsPanel() {
    var CL = data.calls;
    if (!CL || !BASE || !arr(CL.open).length) return "";
    var md = function (d) { return Number(String(d).slice(5, 7)) + "월 " + Number(String(d).slice(8)) + "일"; };
    var per = function (s) { return s.n > 0 ? '전화 · 예약 1건에 광고비 <b>약 ' + won(s.cost / s.n) + "</b>" : "전화 · 예약 0건"; };
    var rows = arr(CL.open).map(function (o) {
      var s = o.saved, old = s && s.through !== o.through, m = Number(o.month.slice(5));
      return '<form class="ads-margin-form" data-calls-form><input type="hidden" name="month" value="' + esc(o.month) + '" /><label>' + m + "월" + (o.done ? " 전체" : " 1일부터 " + Number(o.through.slice(8)) + "일까지") +
        ' <input name="n" inputmode="numeric" maxlength="7" placeholder="예: 12" value="' + (s ? esc(s.n) : "") + '" /> 건</label>' +
        '<button class="btn btn-primary btn-sm">' + (s ? "고치기" : "저장") + '</button><span class="ads-small" data-calls-msg role="status"></span></form>' +
        '<p class="ads-small">' + (s ? per(s) + ' <span class="ads-muted">(' + esc(md(s.through)) + "까지 광고비 " + won(s.cost) + " ÷ " + cnt(s.n) + "건)</span>" + (old && o.done ? " 월말까지의 건수로 고쳐 주세요." : "")
          : '<span class="ads-muted">이 기간 광고비 ' + won(o.cost) + "</span>") + "</p>";
    }).join("");
    var past = arr(CL.past).map(function (s) { return "<li>" + Number(s.month.slice(5)) + "월: " + per(s) + ' <span class="ads-muted">(' + cnt(s.n) + "건)</span></li>"; }).join("");
    return panel('<h2 class="ads-h3">전화 · 예약이 몇 건이었나요?</h2><p class="ads-small">네이버 화면으로 바로 가는 광고라 자동으로 셀 수 없습니다. 네이버 스마트플레이스 통계나 가게 기록을 보고 건수만 넣어 주시면, <b>1건에 광고비가 얼마 들었는지</b> 계산해 드립니다.</p>' + rows +
      (past ? '<h3 class="ads-h3">지난달들</h3><ul class="ads-small">' + past + "</ul>" : "") +
      '<p class="ads-muted ads-small">광고가 아닌 길로 온 전화도 섞여 있어 어림입니다. 달마다 같은 방법으로 세면 좋아지는지 비교할 수 있습니다. 비우고 저장하면 지워집니다.</p>');
  }
  function uploadPanel() {
    // 플레이스 · 블로그 광고를 하는 가게(식당 · 병원 등)에는 쿠팡 칸을 보이지 않음 (이미 올린 적이 있으면 그대로)
    if (!C && R && R.tracking && R.tracking.status === "platform") return "";
    if (!BASE || !window.AdsXlsx || !window.AdsAnalyze) return "";
    return panel('<h2 class="ads-h3">' + (C ? "쿠팡 보고서 새로 올리기" : "쿠팡 광고도 함께 보기") + '</h2>' +
      '<p class="ads-muted ads-small">쿠팡 광고센터 → 보고서에서 받은 엑셀(.xlsx)을 고르면, 이 브라우저 안에서 계산해 <b>결과만</b> 저장합니다. 파일 자체는 보내지 않습니다. 하루 10번까지.</p>' +
      '<label class="btn btn-ghost btn-sm ads-file">파일 고르기<input type="file" accept=".xlsx,.xls,.csv" data-cp-file aria-label="쿠팡 광고 보고서 파일" /></label> <span class="ads-small" data-cp-msg role="status"></span>');
  }
  function showErr(j) {
    var m = (j && j.error) || "처리하지 못했습니다.";
    if (j && Array.isArray(j.manual) && j.manual.length) m += "\n\n네이버 광고시스템에 직접 넣을 것:\n" + j.manual.join("\n");
    window.alert(m);
  }
  // 조치함, 고른 내용을 이 사이트로 보낸다(CSRF 토큰 포함). 저장되면 새로 그린다.
  var dlg = null;
  function post(url, fields) {
    var fd = new FormData();
    fd.append("_csrf", CSRF);
    for (var k in fields) fd.append(k, fields[k]);
    return fetch(url, { method: "POST", body: fd, credentials: "same-origin" }).then(function (r) {
      return r.json().catch(function () { return { error: "요청이 거절됐습니다. 새로고침한 뒤 다시 해 주세요." }; });
    });
  }
  // 리포트 화면에서 마진율 넣기, 저장하면 그 고객만 다시 계산을 요청
  document.addEventListener("submit", function (e) {
    var f = e.target;
    if (f && f.matches && f.matches("[data-calls-form]")) {
      e.preventDefault();
      var cm = f.querySelector("[data-calls-msg]"), cb = f.querySelector("button");
      cb.disabled = true; cm.textContent = "저장하는 중…";
      post(BASE + "/calls", { month: f.month.value, n: f.n.value }).then(function (j) {
        if (j && j.ok) { location.reload(); return; }
        cb.disabled = false; cm.textContent = (j && j.error) || "저장하지 못했습니다.";
      }).catch(function () { cb.disabled = false; cm.textContent = "인터넷 연결을 확인해 주세요."; });
      return;
    }
    if (!f || !f.matches || !f.matches("[data-margin-form]")) return;
    e.preventDefault();
    var msg = f.querySelector("[data-margin-msg]"), btn = f.querySelector("button");
    btn.disabled = true; msg.textContent = "저장하는 중…";
    var ap = f.autopilot ? (f.autopilot.type === "checkbox" ? f.autopilot.checked : f.autopilot.value === "1") : false;
    var lv = e.submitter && e.submitter.getAttribute("data-level"), unk = !!(e.submitter && e.submitter.getAttribute("data-unknown"));
    post(BASE + "/margin", { margin: f.margin.value, unknown: unk ? "1" : "", autopilot: lv || (ap ? "1" : "") }).then(function (j) {
      btn.disabled = false;
      // 자동 운영을 지금 켰으면 '이제 무엇이 일어나나'를 읽을 시간을 준 뒤 새로 고침
      var on = j && j.ok && j.autoNote ? " " + j.autoNote : "", wait = on ? 6000 : 1200;
      if (j && j.ok && j.unknown) { msg.textContent = "저장했습니다. 시작 전 성과를 기준선으로 다시 계산합니다 (5~15분, 다 되면 화면이 저절로 바뀝니다)." + on; setTimeout(function () { location.reload(); }, wait); }
      else if (j && j.ok && !j.confirmed) msg.textContent = "운영사로 저장했습니다, 고객 확인은 운영 콘솔의 '마진 확인함'으로 해 주세요.";
      else if (j && j.ok) { msg.textContent = "저장했습니다. 새 마진으로 다시 계산합니다 (5~15분, 다 되면 화면이 저절로 바뀝니다)." + on; setTimeout(function () { location.reload(); }, wait); }
      else msg.textContent = (j && j.error) || "저장하지 못했습니다.";
    }, function () { btn.disabled = false; msg.textContent = "연결이 끊겼습니다. 다시 해 주세요."; });
  });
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

  // ===================== 문의 목록 · 계약 표시 =====================
  // 사장님이 '계약됨(금액)'을 누르면 다음 아침부터 문의 1건 가치를 실제 기록으로 계산해 키워드 판단이 매출 기준이 된다
  function leadListPanel() {
    if (!data.leadTracking) return "";
    var L = arr0(data.leadList);
    var OUT = { won: "계약됨", lost: "계약 안 됨" };
    var rows = L.map(function (l) {
      var t = String(l.at || "");
      var when = t ? new Date(Date.parse(t) + 9 * 3600000).toISOString().slice(5, 16).replace("T", " ") : "";
      var state = !BASE ? (l.outcome ? '<span class="ads-tag' + (l.outcome === "won" ? " is-new" : "") + '">' + esc(OUT[l.outcome] || "") + (l.outcome === "won" && n(l.won) ? " " + won(l.won) : "") + "</span>" : "") : l.outcome ? '<span class="ads-tag' + (l.outcome === "won" ? " is-new" : "") + '">' + esc(OUT[l.outcome] || "") + (l.outcome === "won" && n(l.won) ? " " + won(l.won) : "") + "</span> " +
          '<button type="button" class="ads-mark" data-lead="' + esc(l.id) + '" data-lead-out="">지우기</button>'
        : '<button type="button" class="ads-mark" data-lead="' + esc(l.id) + '" data-lead-out="won">계약됨</button> <button type="button" class="ads-mark" data-lead="' + esc(l.id) + '" data-lead-out="lost">아님</button>';
      return '<li><div class="ads-lead-main"><b>' + esc(l.type) + "</b>" + (l.ad ? ' <span class="ads-tag">광고</span>' : "") + ' <span class="ads-muted ads-small">' + esc(when) + "</span>" +
        '<span class="ads-sub2">' + (l.kw ? "키워드 " + esc(l.kw) : l.ad ? "" : "광고 외 방문") + (l.q ? " · 검색: " + esc(l.q) : "") + '</span></div><div class="ads-lead-acts">' + state + "</div></li>";
    }).join("");
    var marked = L.filter(function (l) { return l.outcome; }).length;
    return panel('<h2 class="ads-h3" id="leads">최근 문의 <span class="ads-tag">' + cnt(L.length) + "건</span></h2>" +
      '<p class="ads-muted ads-small">계약으로 이어진 문의에 <b>계약됨</b>(금액)을, 아닌 것에 <b>아님</b>을 눌러 주세요. 3건 이상 쌓이면 다음 아침부터 ' +
      "'문의 1건이 실제로 얼마를 버는지'를 계산해, 계약이 나는 키워드에 광고비를 더 쓰도록 판단합니다. 누가 문의했는지는 우리도 모릅니다, 시각과 방법으로 짐작해 주세요." +
      (marked ? " (표시함 " + cnt(marked) + "건)" : "") + "</p>" +
      (L.length ? '<ul class="ads-leads">' + rows + "</ul>"
        : '<p class="ads-muted">아직 들어온 문의가 없습니다.</p>'));
  }
  function bindLeads() { app.addEventListener("click", function (e) {
    var lb = e.target.closest && e.target.closest("[data-lead]");
    if (lb) {
      var out = lb.getAttribute("data-lead-out"), amount = "";
      if (out === "won") {
        amount = window.prompt("계약 금액(원)을 적어 주세요. 모르면 비워 두셔도 됩니다.", "");
        if (amount === null) return;
      }
      lb.disabled = true;
      post(BASE + "/leads/" + lb.getAttribute("data-lead"), { outcome: out, amount: amount }).then(function (j) {
        if (j && j.ok) location.reload(); else { lb.disabled = false; showErr(j); }
      }, function () { lb.disabled = false; window.alert("연결이 끊겼습니다. 다시 해 주세요."); });
      return;
    }
  }); }
  // ===================== 주간 성적표 =====================
  function weeklyPanel() {
    var W = arr0(data.weekly);
    while (W.length && !n(W[0].cost) && !n(W[0].leads)) W = W.slice(1);     // 서비스 전 빈 주는 빼고
    if (W.length < 2) return "";
    var anyLead = W.some(function (w) { return n(w.leads); });
    var best = null;
    W.forEach(function (w) { if (!w.partial && n(w.cpl) && (!best || n(w.cpl) < n(best.cpl))) best = w; });
    var first = W.filter(function (w) { return !w.partial && n(w.cpl); })[0], last = W.filter(function (w) { return !w.partial && n(w.cpl); }).slice(-1)[0];
    var trend = first && last && first !== last ? Math.round((n(last.cpl) - n(first.cpl)) / n(first.cpl) * 100) : 0;
    return panel('<h2 class="ads-h3">주간 성적표</h2><p class="ads-muted ads-small">주마다 광고비와 ' + (anyLead ? "광고로 온 문의, 문의 1건에 든 돈" : "네이버에 바꾼 것") + "을 봅니다. 날짜는 그 주 월요일입니다.</p>" +
      (trend ? '<p class="ads-saving">문의 1건에 드는 돈이 ' + esc(first.week.slice(5)) + " 주보다 " + Math.abs(trend) + "% " + (trend < 0 ? "줄었습니다." : "늘었습니다.") + "</p>" : "") +
      '<div class="table-scroll"><table class="ads-table"><thead><tr><th>주</th><th>광고비</th>' + (anyLead ? "<th>문의</th><th>문의당</th><th>계약</th>" : "") + "<th>바꾼 것</th></tr></thead><tbody>" +
      W.map(function (w) {
        return "<tr" + (w.partial ? ' class="ads-muted"' : "") + "><td>" + esc(w.week.slice(5).replace("-", "/")) + (w.partial ? " 진행 중" : "") + "</td><td>" + won(w.cost) + "</td>" +
          (anyLead ? "<td>" + cnt(w.adLeads) + "건</td><td>" + (n(w.cpl) ? won(w.cpl) : "-") + "</td><td>" + (n(w.won) ? cnt(w.won) + "건" + (n(w.wonValue) ? " · " + won(w.wonValue) : "") : "-") + "</td>" : "") +
          "<td>" + (n(w.applied) ? cnt(w.applied) + "건" : "-") + "</td></tr>";
      }).join("") + "</tbody></table></div>");
  }

  // ===================== 조립 =====================
  var alerts = R ? arr(R.alerts).filter(function (a) { return a && typeof a === "object"; }) : [];
  var alertBox = alerts.length ? '<div class="ads-alerts">' + alerts.map(function (a) {
    return '<div class="ads-alert ' + (a.level === "높음" ? "is-high" : "is-warn") + '" role="alert"><b>⚠️ ' + esc(a.title) + "</b>" + (a.detail ? "<p>" + esc(a.detail) + "</p>" : "") +
      (a.aiNote ? '<p class="ads-small"><b>AI 추리</b> ' + esc(plain(a.aiNote)) + "</p>" : "") + "</div>";
  }).join("") + "</div>" : "";
  var panes = [];
  if ((R ? 1 : 0) + (C ? 1 : 0) + CHN.length > 1) panes.push(["sum", "합계", sumPane]);
  if (R) panes.push(["naver", "네이버", naverPane]);
  if (C) panes.push(["coupang", "쿠팡", coupangPane]);
  CHN.forEach(function (c) { panes.push([c[0], c[1], function () { return channelPane(c[0], c[1]); }]); });
  if (!panes.length) {
    // 안내 문구는 서버가 이미 그렸다(data.empty), 여기서는 쿠팡 올리기 칸만
    app.innerHTML = (data.empty ? "" : panel('<h1 class="ads-h2">' + esc(NAME) + " 님</h1><p>아직 리포트가 준비되지 않았습니다. 내일 아침에 다시 확인해 주세요.</p>")) + leadListPanel() + weeklyPanel() + uploadPanel();
    bindUpload();
    bindLeads();
    // 키를 넣고 첫 리포트를 기다리는 중: 다 되면 화면을 바꾼다(새로고침 안 눌러도)
    if (data.pending) waitForNew(function (t) { return t.indexOf('"empty":true') < 0; });
    return;
  }
  var tabs = panes.length > 1 ? '<div class="ads-tabs" role="tablist">' + panes.map(function (p, i) {
    return '<button type="button" role="tab" class="ads-tab' + (i === 0 ? " on" : "") + '" data-pane="' + p[0] + '" aria-selected="' + (i === 0) + '">' + esc(p[1]) + "</button>";
  }).join("") + "</div>" : "";
  // 예시 리포트(/ads/demo), 실제 고객이 아니라는 표시와 다음 행동
  var demoBar = data.demo ? panel('<p class="ads-eyebrow">예시 리포트</p><h1 class="ads-h2">매일 아침 이런 리포트를 받습니다</h1>' +
    '<p class="ads-sub">아래는 가상의 가게로 만든 예시입니다. 실제 고객 정보는 없습니다. 내 광고로 보고 싶다면 무료 분석 도구에 광고 보고서를 올려 보세요.</p>' +
    '<div class="ads-actions"><a class="btn btn-primary" href="/ads/tool">무료로 내 광고 분석해 보기</a><a class="btn btn-ghost" href="/ads">서비스 소개</a></div>', "ads-demobar") : "";
  // 처음 몇 번 여는 사장님께: 이 화면을 읽는 순서 세 줄. '알겠어요'를 누르면 이 기기에서는 다시 안 뜬다.
  var guideKey = "ads-guide-" + String(data.base || "").slice(-8);
  var guideSeen = false;
  try { guideSeen = localStorage.getItem(guideKey) === "1"; } catch (e) {}
  var guide = data.firstVisit && !data.demo && !data.operator && !guideSeen ? '<section class="ads-panel ads-guide" data-guide aria-labelledby="ads-guide-h">' +
    '<p class="ads-eyebrow">첫 리포트가 나왔습니다</p><p class="ads-h3" id="ads-guide-h">이 화면은 이 순서로 보시면 됩니다</p>' +
    '<ol class="ads-guide-list">' +
    '<li>바로 아래 <b>굵은 글씨 한 줄</b>이 오늘의 결론입니다. 광고비로 얼마를 벌었고, 할 일을 하면 한 달에 얼마가 더 남는지.</li>' +
    '<li><b>지금 할 일</b>은 효과가 큰 순서입니다. 위에서부터 하나씩 하시면 되고, 다 하지 않으셔도 됩니다.</li>' +
    '<li>직접 하기 번거로우면 <b>자동 운영</b>을 켜세요. 정해 둔 광고비 한도 안에서만 움직이고, 바꾼 것은 모두 조치 기록에 남고, 거기서 되돌리거나 담당자에게 말씀하시면 됩니다.</li>' +
    "</ol><p class=\"ads-small ads-muted\">매일 아침 8시에 새 숫자로 바뀝니다. 처음 1~2주는 숫자가 쌓이는 중이라 '확실도 낮음'이 많을 수 있습니다.</p>" +
    '<button type="button" class="btn btn-ghost btn-sm" data-guide-ok>알겠어요</button></section>' : "";
  if (REMARGIN && !data.operator) { var genAt = String(R.generatedAt || ""); waitForNew(function (t) { var m = /"generatedAt":"([^"]*)"/.exec(t); return !!m && m[1] !== genAt; }); }
  var setupLink = data.base ? '<p class="ads-small"><a href="' + esc(data.base) + '/setup">⚙ 설정 (마진 · 목표 · 네이버 키 · 자동 운영 · 아침 메일)</a>' +
    (data.settings && data.settings.noMail && !data.operator ? '</p><p class="ads-small">아침 메일을 받을 주소가 아직 없습니다. <a class="btn btn-ghost btn-sm" href="' + esc(data.base) + '/setup#mail">받을 메일 적기</a>' : "") + "</p>" : "";
  app.innerHTML = demoBar + setupLink + alertBox + guide + tabs + panes.map(function (p, i) {
    return '<div class="ads-pane" role="tabpanel" id="pane-' + p[0] + '"' + (i === 0 ? "" : " hidden") + ">" + p[2]() + "</div>";
  }).join("") + leadListPanel() + weeklyPanel() + askPanel() + actionsPanel() + uploadPanel();
  after.forEach(function (fn) { try { fn(); } catch (e) { /* 한 칸이 실패해도 나머지는 보인다 */ } });
  var gOk = app.querySelector("[data-guide-ok]");
  if (gOk) gOk.addEventListener("click", function () {
    try { localStorage.setItem(guideKey, "1"); } catch (e) {}
    var g = app.querySelector("[data-guide]"); if (g) g.remove();
  });
  app.addEventListener("submit", function (e) {
    var f = e.target.closest && e.target.closest("[data-ask]");
    if (!f) return;
    e.preventDefault();
    var q = f.question.value.trim(), msg = f.querySelector("[data-ask-msg]"), out = app.querySelector("[data-ask-answer]"), btn = f.querySelector("button");
    if (!q) { msg.textContent = "궁금한 것을 적어 주세요."; return; }
    btn.disabled = true; msg.textContent = "답을 만드는 중입니다… (길면 1분)";
    post(BASE + "/ask", { question: q }).then(function (j) {
      btn.disabled = false;
      if (j && j.answer) { msg.textContent = ""; out.hidden = false; out.textContent = j.answer; } // 답은 글자로만 넣는다
      else msg.textContent = (j && j.error) || "답을 받지 못했습니다.";
    }, function () { btn.disabled = false; msg.textContent = "연결이 끊겼습니다. 다시 해 주세요."; });
  });
  bindUpload();
  bindLeads();
  function bindUpload() { app.addEventListener("change", function (e) {
    var input = e.target;
    if (!input.matches || !input.matches("[data-cp-file]") || !input.files || !input.files[0]) return;
    var file = input.files[0], msg = app.querySelector("[data-cp-msg]"), st = data.settings || {};
    msg.textContent = "계산 중… " + file.name;
    file.arrayBuffer().then(function (buf) { return window.AdsXlsx.read(new Uint8Array(buf), file.name); }).then(function (sheets) {
      var parsed = window.AdsAnalyze.parse(sheets, "coupang");
      var rep = window.AdsAnalyze.coupangReport(parsed, { margin: n(st.margin) || 25, organic: n(st.organic), minClicks: n(st.minClicks) || 30, vat: true, basis: "dSales14", unitMargins: {} }, file.name);
      var json = JSON.stringify(rep);
      if (new Blob([json]).size > 1000000) throw new Error("결과가 너무 큽니다. 기간을 줄여 다시 받아 주세요.");
      msg.textContent = "저장하는 중…";
      return post(BASE + "/coupang", { report: json });
    }).then(function (j) {
      input.value = "";
      if (j && j.ok) location.reload(); else msg.textContent = (j && j.error) || "저장하지 못했습니다.";
    }).catch(function (err) { input.value = ""; msg.textContent = (err && err.message) || "파일을 읽지 못했습니다."; });
  }); }
  app.addEventListener("click", function (e) {
    // 바로가기로 가면 그 칸을 펼친다 (접힌 제목만 보이고 끝나지 않게)
    var jp = e.target.closest && e.target.closest(".ads-jump a[href^='#']"), at = jp && document.getElementById(jp.getAttribute("href").slice(1)), fd = at && at.nextElementSibling;
    if (fd && fd.matches("details.ads-fold")) fd.open = true;
    var cp = e.target.closest && e.target.closest("[data-copy-text]");
    if (cp) { copyText(cp.getAttribute("data-copy-text"), function () { var t0 = cp.textContent; cp.textContent = "복사됨"; setTimeout(function () { cp.textContent = t0; }, 1500); }); return; }
    var ab = e.target.closest && e.target.closest("[data-apply-op]");
    if (ab) {
      var op = ab.getAttribute("data-apply-op"), iid = ab.getAttribute("data-apply-id");
      ab.disabled = true;
      // 1) 네이버의 지금 값으로 '전 → 후' 를 받아 보여 주고 2) 확인하면 그 값 그대로 적용
      post(APPLY, { item_id: iid, op: op, preview: "1" }).then(function (p) {
        if (!p || !p.preview) { ab.disabled = false; return showErr(p); }
        if (!window.confirm("네이버 광고에 바로 반영합니다.\n\n" + p.label + (p.note ? "\n(" + p.note + ")" : "") + "\n\n계속할까요?")) { ab.disabled = false; return; }
        return post(APPLY, { item_id: iid, op: op, expected: String(p.after) }).then(function (j) {
          if (j && j.ok) location.reload(); else { ab.disabled = false; showErr(j); }
        });
      }, function () { ab.disabled = false; window.alert("연결이 끊겼습니다. 다시 해 주세요."); });
      return;
    }
    var wk = e.target.closest && e.target.closest("[data-apply-week]");
    if (wk) {
      if (!window.confirm("이번 주 입찰가 추천을 네이버 광고에 바로 반영합니다.\n\n· 한 번에 ±30% 안에서만\n· 광고비 큰 순서로 최대 15개\n· 결과가 나쁘면 조치 기록에서 되돌릴 수 있습니다\n\n계속할까요?")) return;
      wk.disabled = true;
      wk.textContent = "적용하는 중…";
      post(APPLY + "-week", {}).then(function (j) {
        if (!j || !j.ok) { wk.disabled = false; wk.textContent = "다시 시도"; return showErr(j); }
        var m = "적용 " + j.applied.length + "개" + (j.skipped.length ? " · 건너뜀 " + j.skipped.length + "개" : "") + (j.remaining ? " · 남은 " + j.remaining + "개 (다시 누르면 이어서)" : "");
        if (j.skipped.length) m += "\n\n건너뛴 것:\n" + j.skipped.slice(0, 10).map(function (x) { return "· " + x.name + ", " + x.reason; }).join("\n");
        window.alert(m);
        location.reload();
      }, function () { wk.disabled = false; wk.textContent = "다시 시도"; window.alert("연결이 끊겼습니다. 다시 해 주세요."); });
      return;
    }
    var cu = e.target.closest && e.target.closest("[data-cundo]");
    if (cu) {
      if (!window.confirm("자동 운영이 바꾼 이 항목을 네이버에서 바꾸기 전으로 되돌릴까요?\n\n되돌린 항목은 28일 동안 자동 운영이 다시 바꾸지 않습니다.")) return;
      cu.disabled = true; cu.textContent = "되돌리는 중…";
      post(BASE + "/actions/" + encodeURIComponent(cu.getAttribute("data-cundo")) + "/undo", {}).then(function (j) {
        if (j && j.ok) return location.reload();
        cu.disabled = false; cu.textContent = "되돌리기"; showErr(j);
      }, function () { cu.disabled = false; cu.textContent = "되돌리기"; window.alert("연결이 끊겼습니다. 새로 고침해서 되돌려졌는지 확인해 주세요."); });
      return;
    }
    var ud = e.target.closest && e.target.closest("[data-undo]");
    if (ud) {
      if (!window.confirm("네이버에 적용한 값을 그 전으로 되돌릴까요?")) return;
      post(APPLY + "/" + encodeURIComponent(ud.getAttribute("data-undo")) + "/undo", {}).then(function (j) { if (j && j.ok) location.reload(); else showErr(j); });
      return;
    }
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

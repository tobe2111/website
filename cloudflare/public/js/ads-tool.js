// 무료 광고 실마진 분석(/ads/tool) — 쿠팡 · 네이버 광고 보고서를 브라우저 안에서 계산한다.
// 파일은 서버로 가지 않는다. 읽기는 ads-xlsx.js, 그래프는 ads-chart.js.
(function () {
  "use strict";
  if (!document.getElementById("adsTool") || !window.AdsXlsx || !window.AdsAnalyze) return;
  var $ = function (id) { return document.getElementById(id); };
  // 클립보드는 HTTPS · 권한이 있어야 된다. 막히면 옛 방식(execCommand) → 그것도 안 되면 직접 복사하도록 띄운다.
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

  var AN = window.AdsAnalyze, PLATFORMS = AN.PLATFORMS, VERDICT = AN.VERDICT;

  var platform = "coupang", parsed = null, lastGroups = [];

  function store(key, val) {
    try {
      if (val === undefined) return JSON.parse(localStorage.getItem("adsdash:" + key) || "null");
      localStorage.setItem("adsdash:" + key, JSON.stringify(val));
    } catch (e) { return null; }
  }
  function pick(v, d) { return v === undefined || v === null ? d : v; }
  function settings() {
    var P = PLATFORMS[platform], s = store("settings:" + platform) || {};
    return { margin: pick(s.margin, 25), basis: pick(s.basis, P.basis[0].id), organic: pick(s.organic, 0), minClicks: pick(s.minClicks, 30),
      vat: pick(s.vat, P.vatDefault), groupBy: pick(s.groupBy, P.groups[0].id), unitMargins: s.unitMargins || {} };
  }
  function saveSettings(patch) { var s = settings(); for (var k in patch) s[k] = patch[k]; store("settings:" + platform, s); }

  var won = function (n) { return Math.round(n).toLocaleString("ko-KR") + "원"; };
  var pct = function (n) { return isFinite(n) ? Math.round(n * 100).toLocaleString("ko-KR") + "%" : "-"; };
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function show(id, on) { $(id).classList.toggle("ads-hide", !on); }
  function showError(msg) { var e = $("error"); e.textContent = msg || ""; show("error", !!msg); }

  function handleFile(file) {
    showError("");
    $("dropText").textContent = "읽는 중… " + file.name;
    file.arrayBuffer().then(function (buf) { return window.AdsXlsx.read(new Uint8Array(buf), file.name); })
      .then(function (sheets) {
        var p = AN.parse(sheets, platform); p.fileName = file.name; parsed = p;
        $("dropText").textContent = "✔ " + file.name + " (" + parsed.rows.length.toLocaleString("ko-KR") + "줄)";
        renderSettings(); recompute();
      })
      .catch(function (e) {
        $("dropText").textContent = "광고 보고서 파일을 선택하거나 여기로 끌어다 놓으세요";
        showError((e && e.message) || "파일을 읽지 못했습니다.");
      });
  }

  function basisAvailable(id) { return AN.hasCol(parsed, id); }
  function recompute() {
    if (!parsed) return;
    var P = PLATFORMS[platform], s = settings(), r = AN.analyze(parsed, platform, s, s.groupBy);
    lastGroups = r.list;
    renderKpis(r.total, s, P); renderSummary(r.total, r.list, s, P); renderCharts(r.daily, r.list); renderTable();
    show("resultArea", true);
  }

  function renderPlatformTabs() {
    document.querySelectorAll(".ads-ptab").forEach(function (b) {
      var on = b.getAttribute("data-platform") === platform;
      b.classList.toggle("on", on); b.setAttribute("aria-selected", on ? "true" : "false");
    });
    $("dropHint").textContent = PLATFORMS[platform].hint;
  }
  function renderSettings() {
    var P = PLATFORMS[platform], s = settings();
    show("settingsCard", true);
    $("setMargin").value = s.margin; $("setOrganic").value = s.organic; $("setMinClicks").value = s.minClicks;
    $("setVat").checked = !!s.vat; $("vatHint").textContent = P.vatHint;
    var sel = $("setBasis");
    sel.innerHTML = P.basis.map(function (b) {
      var ok = basisAvailable(b.id);
      return '<option value="' + b.id + '"' + (ok ? "" : " disabled") + ">" + esc(b.name) + (ok ? "" : " — 보고서에 열 없음") + "</option>";
    }).join("");
    sel.value = basisAvailable(s.basis) ? s.basis : P.reported;
    $("basisHint").textContent = (P.basis.filter(function (b) { return b.id === sel.value; })[0] || {}).hint || "";
    var gb = $("groupBy");
    gb.innerHTML = AN.groupsOf(parsed, platform)
      .map(function (g) { return '<option value="' + g.id + '">' + esc(g.name) + "</option>"; }).join("");
    var has = Array.prototype.some.call(gb.options, function (o) { return o.value === s.groupBy; });
    gb.value = has ? s.groupBy : gb.options[0].value;
    if (gb.value !== s.groupBy) saveSettings({ groupBy: gb.value });

    $("unitLabel").textContent = P.unitLabel;
    var costBy = new Map();
    parsed.rows.forEach(function (r) { costBy.set(r[P.unit], (costBy.get(r[P.unit]) || 0) + r.cost); });
    var units = Array.from(costBy.entries()).sort(function (a, b) { return b[1] - a[1]; });
    $("unitCount").textContent = "(" + units.length + "개)";
    $("unitMarginList").innerHTML = units.map(function (u) {
      var v = s.unitMargins[u[0]];
      return '<label class="ads-unit"><span title="' + esc(u[0]) + '">' + esc(u[0]) + ' <small class="ads-muted">' + won(u[1]) + "</small></span>" +
        '<input data-unit="' + esc(u[0]) + '" class="unit-m" type="number" min="1" max="100" step="0.5" placeholder="' + esc(s.margin) + '" value="' + (v === undefined ? "" : esc(v)) + '" aria-label="' + esc(u[0]) + ' 마진율" />%</label>';
    }).join("");
  }

  function kpi(title, value, sub, tone) {
    return '<div class="ads-kpi"><span class="ads-kpi-k">' + esc(title) + '</span><b class="ads-kpi-v' + (tone ? " " + tone : "") + '">' + esc(value) + '</b><span class="ads-kpi-s">' + esc(sub) + "</span></div>";
  }
  function renderKpis(t, s, P) {
    var fake = t.reported > 0 ? 1 - t.real / t.reported : 0;
    var lossCost = lastGroups.filter(function (g) { return g.profit < 0; }).reduce(function (a, g) { return a + g.cost; }, 0);
    // 상담 신청 칸 — 동의하고 보낼 때만 이 요약 숫자가 함께 간다
    var lf = document.querySelector(".ads-lead-form");
    if (lf) {
      var set = function (k, v) { var el = lf.querySelector('[name="' + k + '"]'); if (el) el.value = v; };
      set("d_platform", platform); set("d_cost", Math.round(t.cost)); set("d_reported", Math.round(t.reported));
      set("d_fake", Math.round(fake * 100)); set("d_profit", Math.round(t.profit)); set("d_loss", Math.round(lossCost));
      $("leadTitle").textContent = "허수 " + pct(fake) + ", 새는 광고비 " + won(lossCost) + " — 무료 상담 받기";
    }
    $("kpis").innerHTML = [
      kpi("광고비" + (s.vat ? " (부가세 포함)" : ""), won(t.cost), "클릭 " + t.clk.toLocaleString("ko-KR") + "회 · 클릭당 " + won(t.clk ? t.cost / t.clk : 0)),
      kpi(P.label + " 표시 ROAS", pct(t.cost ? t.reported / t.cost : 0), "표시 매출 " + won(t.reported), "is-warn"),
      kpi("실제 ROAS", pct(t.cost ? t.real / t.cost : 0), "인정 매출 " + won(t.real) + " · 허수 " + pct(fake), t.profit >= 0 ? "is-up" : "is-down"),
      kpi("광고로 실제 남은 돈", won(t.profit), "손해 중인 광고비 " + won(lossCost), t.profit >= 0 ? "is-up" : "is-down"),
    ].join("");
  }
  function renderSummary(t, list, s) { $("summary").textContent = AN.summaryLines(t, list, s, platform, s.groupBy).join("\n"); }
  function renderCharts(days, list) {
    show("dailyBox", days.length >= 2);
    if (days.length >= 2 && window.AdsChart) window.AdsChart.daily($("dailyChart"), days.map(function (d) {
      return { label: d.date.slice(5), cost: Math.round(d.cost), profit: Math.round(d.profit) };
    }), [{ key: "cost", label: "광고비", type: "bar", color: "#cbd5e1" }, { key: "profit", label: "실제 이익", type: "line", color: "#059669" }]);
    if (window.AdsChart) window.AdsChart.donut($("verdictChart"), AN.VERDICT_KEYS.map(function (v) {
      return { label: v, value: Math.round(list.filter(function (g) { return g.verdict === v; }).reduce(function (a, g) { return a + g.cost; }, 0)), color: VERDICT[v].color };
    }));
  }
  function filteredGroups() {
    var v = $("verdictFilter").value, q = $("search").value.trim().toLowerCase();
    return lastGroups.filter(function (g) { return (!v || g.verdict === v) && (!q || String(g.name).toLowerCase().indexOf(q) >= 0); });
  }
  function renderTable() {
    var s = settings(), showCamp = s.groupBy !== "campaign", LIMIT = 300, rows = filteredGroups();
    $("thead").innerHTML = "<tr><th>이름</th><th>광고비</th><th>클릭</th><th>표시 ROAS</th><th>실제 ROAS</th><th>손익분기</th><th>실제 이익</th><th class=\"ads-l\">판단 · 할 일</th></tr>";
    $("tbody").innerHTML = rows.slice(0, LIMIT).map(function (g) {
      var V = VERDICT[g.verdict];
      return '<tr><td class="ads-name">' + esc(g.name) + (showCamp ? '<span class="ads-sub2">' + esc(g.campaign) + "</span>" : "") + "</td>" +
        "<td>" + won(g.cost) + "</td><td>" + g.clk.toLocaleString("ko-KR") + '</td><td class="ads-muted">' + pct(g.cost ? g.reported / g.cost : 0) + "</td>" +
        "<td><b>" + pct(g.realRoas || 0) + '</b></td><td class="ads-muted">' + (g.be ? pct(g.be) : "-") + "</td>" +
        '<td class="' + (g.profit >= 0 ? "ads-up" : "ads-down") + '"><b>' + won(g.profit) + "</b></td>" +
        '<td class="ads-l"><span class="ads-v ' + V.cls + '">' + esc(g.verdict) + '</span><span class="ads-act">' + esc(V.act) + "</span>" + (g.note ? '<span class="ads-sub2">' + esc(g.note) + "</span>" : "") + "</td></tr>";
    }).join("") || '<tr><td colspan="8" class="ads-empty">해당하는 항목이 없습니다</td></tr>';
    $("tableNote").textContent = rows.length.toLocaleString("ko-KR") + "개 항목" + (rows.length > LIMIT ? " 중 광고비 상위 " + LIMIT + "개만 표시 (파일로 저장하면 전체)" : "") +
      " · 실제 이익 = 인정 매출 × 마진율 − 광고비. 손익분기 ROAS = 1 ÷ 마진율.";
  }
  // 엑셀에서 바로 열리는 CSV (앞에 BOM 을 붙여야 엑셀이 한글을 안 깨뜨린다)
  function exportCsv() {
    // =, +, -, @ 로 시작하는 칸은 엑셀이 수식으로 실행하므로 앞에 ' 를 붙임 (검색어는 누구나 입력한 글)
    var cell = function (v) { var s = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
    var head = ["이름", "캠페인", "광고비", "노출", "클릭", "표시 매출", "인정 매출", "표시 ROAS(%)", "실제 ROAS(%)", "손익분기 ROAS(%)", "실제 이익", "판단", "할 일", "메모"];
    var lines = [head.map(cell).join(",")];
    filteredGroups().forEach(function (g) {
      lines.push([g.name, g.campaign, Math.round(g.cost), g.imp, g.clk, Math.round(g.reported), Math.round(g.real),
        Math.round((g.cost ? g.reported / g.cost : 0) * 100), Math.round((g.realRoas || 0) * 100), g.be ? Math.round(g.be * 100) : "",
        Math.round(g.profit), g.verdict, VERDICT[g.verdict].act, g.note].map(cell).join(","));
    });
    lines.push(""); $("summary").textContent.split("\n").forEach(function (l) { lines.push(cell(l)); });
    var blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    var a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = String(parsed.fileName || "report").replace(/\.[^.]+$/, "") + "_실마진분석.csv";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  // ---------- 이벤트 ----------
  document.querySelectorAll(".ads-ptab").forEach(function (b) {
    b.addEventListener("click", function () {
      var p = b.getAttribute("data-platform");
      if (platform === p) return;
      platform = p; store("platform", platform); parsed = null;
      $("dropText").textContent = "광고 보고서 파일을 선택하거나 여기로 끌어다 놓으세요";
      show("settingsCard", false); show("resultArea", false); showError("");
      renderPlatformTabs();
    });
  });
  var dz = $("dropZone"), fi = $("fileInput");
  dz.addEventListener("dragover", function (e) { e.preventDefault(); dz.classList.add("is-over"); });
  dz.addEventListener("dragleave", function () { dz.classList.remove("is-over"); });
  dz.addEventListener("drop", function (e) { e.preventDefault(); dz.classList.remove("is-over"); if (e.dataTransfer.files[0]) handleFile(e.dataTransfer.files[0]); });
  fi.addEventListener("change", function () { if (fi.files[0]) handleFile(fi.files[0]); fi.value = ""; });

  function bindSetting(id, key, conv) {
    $(id).addEventListener("change", function (e) {
      var el = e.target, val = conv(el.type === "checkbox" ? el.checked : el.value);
      if (val === null) return;
      var patch = {}; patch[key] = val; saveSettings(patch);
      if (key === "basis") $("basisHint").textContent = (PLATFORMS[platform].basis.filter(function (b) { return b.id === val; })[0] || {}).hint || "";
      if (key === "margin") renderSettings();
      recompute();
    });
  }
  var posNum = function (min, max) { return function (v) { var n = parseFloat(v); return isFinite(n) && n >= min && n <= max ? n : null; }; };
  bindSetting("setMargin", "margin", posNum(1, 100));
  bindSetting("setOrganic", "organic", posNum(0, 90));
  bindSetting("setMinClicks", "minClicks", posNum(1, 100000));
  bindSetting("setBasis", "basis", function (v) { return v; });
  bindSetting("setVat", "vat", function (v) { return !!v; });
  $("groupBy").addEventListener("change", function (e) { saveSettings({ groupBy: e.target.value }); recompute(); });
  $("verdictFilter").addEventListener("change", renderTable);
  $("search").addEventListener("input", renderTable);
  $("exportBtn").addEventListener("click", exportCsv);
  $("unitMarginList").addEventListener("change", function (e) {
    if (!e.target.classList.contains("unit-m")) return;
    var s = settings(), n = parseFloat(e.target.value), um = {};
    for (var k in s.unitMargins) um[k] = s.unitMargins[k];
    if (isFinite(n) && n > 0 && n <= 100) um[e.target.getAttribute("data-unit")] = n; else delete um[e.target.getAttribute("data-unit")];
    saveSettings({ unitMargins: um }); recompute();
  });
  $("copySummary").addEventListener("click", function (e) {
    var text = "[광고 성과 분석] " + ((parsed && parsed.fileName) || "") + "\n\n" + $("summary").textContent, btn = e.currentTarget;
    copyText(text, function () { btn.textContent = "복사됨"; });
  });

  platform = store("platform") || "coupang";
  if (!PLATFORMS[platform]) platform = "coupang";
  renderPlatformTabs();
})();

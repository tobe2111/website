// 무료 광고 실마진 분석(/ads/tool) — 쿠팡 · 네이버 광고 보고서를 브라우저 안에서 계산한다.
// 파일은 서버로 가지 않는다. 읽기는 ads-xlsx.js, 그래프는 ads-chart.js.
(function () {
  "use strict";
  if (!document.getElementById("adsTool") || !window.AdsXlsx) return;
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

  // 매체별 설정: 보고서 열 이름 찾기 규칙 + 기본값.
  // 열 이름은 공백을 지우고 소문자로 바꾼 뒤 "모든 단어 포함 / ! 단어 없음" 으로 찾는다.
  var PLATFORMS = {
    coupang: {
      label: "쿠팡 광고",
      hint: "쿠팡 광고센터 → 보고서 → 캠페인/키워드 보고서 다운로드 (.xlsx)",
      unit: "product", unitLabel: "상품",
      vatDefault: true, vatHint: "(쿠팡 보고서 광고비는 부가세 별도)",
      cols: {
        date: [["날짜"], ["일자"]],
        campaign: [["캠페인명"], ["캠페인", "!id"]],
        adgroup: [["광고그룹", "!id"]],
        product: [["광고집행", "상품명"], ["상품명", "!전환"]],
        keyword: [["키워드", "!id"]],
        imp: [["노출수"]],
        clk: [["클릭수"]],
        cost: [["광고비", "!수익률", "!비율"]],
        dSales14: [["직접", "전환매출", "14"]],
        tSales14: [["총", "전환매출", "14"]],
        dSales1: [["직접", "전환매출", "1일"]],
        tSales1: [["총", "전환매출", "1일"]],
        dOrd14: [["직접", "주문", "14"]],
        tOrd14: [["총", "주문", "14"]],
      },
      required: ["cost", "tSales14"],
      reported: "tSales14",
      basis: [
        { id: "dSales14", name: "직접 전환 · 14일 (추천)", hint: "광고한 그 상품이 팔린 것만. 다른 상품 구매(간접)는 제외" },
        { id: "dSales1", name: "직접 전환 · 1일 (가장 보수적)", hint: "클릭 후 24시간 안에 그 상품이 팔린 것만" },
        { id: "tSales14", name: "쿠팡 표시 그대로 (총 · 14일)", hint: "허수 포함. 비교용" },
      ],
      groups: [{ id: "campaign", name: "캠페인별" }, { id: "product", name: "상품별" }, { id: "keyword", name: "키워드별" }],
    },
    naver: {
      label: "네이버 검색광고",
      hint: "네이버 광고시스템 → 보고서 → 키워드 보고서 다운로드 (.xlsx/.csv) — 노출수 · 클릭수 · 총비용 · 전환매출액 포함",
      unit: "campaign", unitLabel: "캠페인",
      vatDefault: false, vatHint: "(네이버 보고서가 \"총비용(VAT포함)\"이면 끄세요)",
      cols: {
        date: [["일별"], ["날짜"], ["일자"]],
        campaign: [["캠페인", "!id", "!유형"]],
        adgroup: [["광고그룹", "!id"]],
        keyword: [["키워드", "!id"]],
        imp: [["노출수"]],
        clk: [["클릭수"]],
        cost: [["총비용"], ["광고비", "!수익률"]],
        dSales: [["직접전환매출"]],
        tSales: [["총전환매출"], ["전환매출", "!직접", "!간접"]],
        rank: [["평균노출순위"]],
      },
      required: ["cost", "tSales"],
      reported: "tSales",
      basis: [
        { id: "dSales", name: "직접 전환 (추천)", hint: "광고 클릭 후 바로 일어난 구매만. 보고서에 직접전환 열이 있어야 함" },
        { id: "tSales", name: "전체 전환 (네이버 표시 그대로)", hint: "간접 전환 포함" },
      ],
      groups: [{ id: "campaign", name: "캠페인별" }, { id: "adgroup", name: "광고그룹별" }, { id: "keyword", name: "키워드별" }],
    },
  };
  var VERDICT = {
    "증액": { cls: "v-up", act: "입찰가 · 예산 +20% 올리기", color: "#16a34a" },
    "유지": { cls: "v-keep", act: "지금처럼 유지", color: "#0284c7" },
    "감액": { cls: "v-down", act: "입찰가 −20% 낮추기", color: "#d97706" },
    "중단 검토": { cls: "v-stop", act: "광고 끄기(OFF) 검토", color: "#dc2626" },
    "판단 보류": { cls: "v-wait", act: "데이터가 더 쌓이면 판단", color: "#94a3b8" },
  };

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

  var norm = function (h) { return String(h == null ? "" : h).replace(/\s+/g, "").replace(/（/g, "(").replace(/）/g, ")").toLowerCase(); };
  function num(v) {
    if (typeof v === "number") return isFinite(v) ? v : 0;
    var s = String(v == null ? "" : v).replace(/[,%원₩\s]/g, "");
    if (!s || s === "-") return 0;
    var n = parseFloat(s); return isFinite(n) ? n : 0;
  }
  var won = function (n) { return Math.round(n).toLocaleString("ko-KR") + "원"; };
  var pct = function (n) { return isFinite(n) ? Math.round(n * 100).toLocaleString("ko-KR") + "%" : "-"; };
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function show(id, on) { $(id).classList.toggle("ads-hide", !on); }
  function showError(msg) { var e = $("error"); e.textContent = msg || ""; show("error", !!msg); }

  function findCol(headers, rules) {
    for (var r = 0; r < rules.length; r++) {
      var rule = rules[r];
      var need = rule.filter(function (t) { return t.charAt(0) !== "!"; }).map(norm);
      var ban = rule.filter(function (t) { return t.charAt(0) === "!"; }).map(function (t) { return norm(t.slice(1)); });
      var exact = headers.indexOf(need.join(""));
      if (exact >= 0 && need.length === 1) return exact;
      for (var i = 0; i < headers.length; i++) {
        var h = headers[i];
        if (h && need.every(function (t) { return h.indexOf(t) >= 0; }) && !ban.some(function (t) { return h.indexOf(t) >= 0; })) return i;
      }
    }
    return -1;
  }
  function toDateKey(v) {
    if (v == null || v === "") return "";
    if (typeof v === "number" && v > 20000 && v < 80000) return window.AdsXlsx.serialToDate(v);
    var s = String(v).trim(), m = /^(\d{4})[.\-/년\s]*(\d{1,2})[.\-/월\s]*(\d{1,2})/.exec(s);
    if (m) return m[1] + "-" + m[2].padStart(2, "0") + "-" + m[3].padStart(2, "0");
    m = /^(\d{4})(\d{2})(\d{2})$/.exec(s);
    if (m) return m[1] + "-" + m[2] + "-" + m[3];
    return s;
  }

  function parseSheets(sheets) {
    var P = PLATFORMS[platform], best = null;
    sheets.forEach(function (sh) {
      var aoa = sh.rows;
      for (var r = 0; r < Math.min(aoa.length, 20); r++) {
        var headers = (aoa[r] || []).map(norm), found = {}, score = 0;
        for (var k in P.cols) { found[k] = findCol(headers, P.cols[k]); if (found[k] >= 0) score++; }
        if (!best || score > best.score) best = { score: score, found: found, aoa: aoa, headerRow: r };
      }
    });
    if (!best) throw new Error("파일에서 표를 찾지 못했습니다.");
    var missing = P.required.filter(function (k) { return best.found[k] < 0; });
    if (missing.length) {
      var names = { cost: "광고비/총비용", tSales14: "총 전환매출액(14일)", tSales: "전환매출액" };
      throw new Error(P.label + " 보고서가 맞는지 확인해 주세요. 필요한 열을 못 찾았습니다: " + missing.map(function (m) { return names[m] || m; }).join(", "));
    }
    var f = best.found, get = function (row, k) { return f[k] >= 0 ? row[f[k]] : ""; }, rows = [];
    best.aoa.slice(best.headerRow + 1).forEach(function (row) {
      row = row || [];
      var first = row.slice(0, 4).map(function (v) { return String(v == null ? "" : v); }).join(" ");
      if (/합계|총계|전체/.test(first)) return;
      var kw = String(get(row, "keyword") || "").trim();
      var rec = {
        date: toDateKey(get(row, "date")),
        campaign: String(get(row, "campaign") || "").trim() || "(이름 없음)",
        adgroup: String(get(row, "adgroup") || "").trim() || "(이름 없음)",
        product: String(get(row, "product") || "").trim() || "(상품명 없음)",
        keyword: !kw || kw === "-" ? "(비검색 영역/자동)" : kw,
        imp: num(get(row, "imp")), clk: num(get(row, "clk")), cost: num(get(row, "cost")), rank: num(get(row, "rank")),
      };
      ["dSales14", "tSales14", "dSales1", "tSales1", "dOrd14", "tOrd14", "dSales", "tSales"].forEach(function (k) { rec[k] = num(get(row, k)); });
      if (!rec.cost && !rec.imp && !rec.clk && !rec[P.reported]) return;
      rows.push(rec);
    });
    if (!rows.length) throw new Error("데이터 줄이 없습니다. 기간을 넓혀서 다시 받아 보세요.");
    return { rows: rows, found: f };
  }

  function handleFile(file) {
    showError("");
    $("dropText").textContent = "읽는 중… " + file.name;
    file.arrayBuffer().then(function (buf) { return window.AdsXlsx.read(new Uint8Array(buf), file.name); })
      .then(function (sheets) {
        var p = parseSheets(sheets); p.fileName = file.name; parsed = p;
        $("dropText").textContent = "✔ " + file.name + " (" + parsed.rows.length.toLocaleString("ko-KR") + "줄)";
        renderSettings(); recompute();
      })
      .catch(function (e) {
        $("dropText").textContent = "광고 보고서 파일을 선택하거나 여기로 끌어다 놓으세요";
        showError((e && e.message) || "파일을 읽지 못했습니다.");
      });
  }

  function basisAvailable(id) { return parsed && parsed.found[id] >= 0; }
  function computeRow(r, s, P) {
    var basisId = basisAvailable(s.basis) ? s.basis : P.reported;
    var um = s.unitMargins[r[P.unit]];
    var m = (um === undefined ? s.margin : um) / 100;
    var cost = r.cost * (s.vat ? 1.1 : 1), real = r[basisId] * (1 - s.organic / 100);
    return { cost: cost, rawCost: r.cost, reported: r[P.reported], real: real, gross: real * m, profit: real * m - cost };
  }
  function judge(g, s) {
    if (g.cost <= 0) return "판단 보류";
    var effMargin = g.real > 0 ? g.gross / g.real : s.margin / 100, be = 1 / effMargin, realRoas = g.real / g.cost;
    g.be = be; g.realRoas = realRoas;
    var enough = g.clk >= s.minClicks;
    if (g.real <= 0) return enough ? "중단 검토" : "판단 보류";
    if (!enough && realRoas < be) return "판단 보류";
    var ratio = realRoas / be;
    if (ratio >= 1.3) return "증액";
    if (ratio >= 1.0) return "유지";
    if (ratio >= 0.7) return "감액";
    return enough ? "중단 검토" : "감액";
  }

  function recompute() {
    if (!parsed) return;
    var P = PLATFORMS[platform], s = settings();
    var total = { cost: 0, rawCost: 0, reported: 0, real: 0, gross: 0, profit: 0, clk: 0, imp: 0 }, groups = new Map(), daily = new Map();
    parsed.rows.forEach(function (r) {
      var c = computeRow(r, s, P);
      ["cost", "rawCost", "reported", "real", "gross", "profit"].forEach(function (k) { total[k] += c[k]; });
      total.clk += r.clk; total.imp += r.imp;
      // 키워드 · 광고그룹은 캠페인마다 따로 본다
      var key = (s.groupBy === "keyword" || s.groupBy === "adgroup") ? r.campaign + "\u0000" + r[s.groupBy] : r[s.groupBy];
      if (!groups.has(key)) groups.set(key, { name: r[s.groupBy], cost: 0, reported: 0, real: 0, gross: 0, profit: 0, clk: 0, imp: 0, rankW: 0, rankImp: 0, campaign: r.campaign });
      var g = groups.get(key);
      ["cost", "reported", "real", "gross", "profit"].forEach(function (k) { g[k] += c[k]; });
      g.clk += r.clk; g.imp += r.imp;
      if (r.rank > 0) { g.rankW += r.rank * r.imp; g.rankImp += r.imp; }
      if (r.date) {
        if (!daily.has(r.date)) daily.set(r.date, { cost: 0, profit: 0 });
        var d = daily.get(r.date); d.cost += c.cost; d.profit += c.profit;
      }
    });
    var list = Array.from(groups.values());
    list.forEach(function (g) {
      g.verdict = judge(g, s);
      g.rank = g.rankImp ? g.rankW / g.rankImp : 0;
      g.note = "";
      if (platform === "naver" && g.rank) {
        if (g.verdict === "증액" && g.rank > 3) g.note = "평균 " + g.rank.toFixed(1) + "위 → 순위 올릴 여지";
        if (g.verdict === "감액" && g.rank <= 2) g.note = "평균 " + g.rank.toFixed(1) + "위 → 3~5위로 낮춰도 됨";
      }
      if (g.verdict !== "판단 보류" && g.clk < s.minClicks) g.note = (g.note ? g.note + " · " : "") + "표본 적음";
    });
    list.sort(function (a, b) { return b.cost - a.cost; });
    lastGroups = list;
    renderKpis(total, s, P); renderSummary(total, list, s, P); renderCharts(daily, list); renderTable();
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
    gb.innerHTML = P.groups.filter(function (g) { return g.id === "campaign" || parsed.found[g.id] >= 0; })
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
    $("kpis").innerHTML = [
      kpi("광고비" + (s.vat ? " (부가세 포함)" : ""), won(t.cost), "클릭 " + t.clk.toLocaleString("ko-KR") + "회 · 클릭당 " + won(t.clk ? t.cost / t.clk : 0)),
      kpi(P.label + " 표시 ROAS", pct(t.cost ? t.reported / t.cost : 0), "표시 매출 " + won(t.reported), "is-warn"),
      kpi("실제 ROAS", pct(t.cost ? t.real / t.cost : 0), "인정 매출 " + won(t.real) + " · 허수 " + pct(fake), t.profit >= 0 ? "is-up" : "is-down"),
      kpi("광고로 실제 남은 돈", won(t.profit), "손해 중인 광고비 " + won(lossCost), t.profit >= 0 ? "is-up" : "is-down"),
    ].join("");
  }
  function summaryText(t, list, s, P) {
    var fake = t.reported > 0 ? 1 - t.real / t.reported : 0;
    var by = function (v) { return list.filter(function (g) { return g.verdict === v; }); };
    var sum = function (arr, k) { return arr.reduce(function (a, g) { return a + g[k]; }, 0); };
    var gname = ((P.groups.filter(function (g) { return g.id === s.groupBy; })[0] || {}).name || "항목").replace("별", "");
    var stop = by("중단 검토"), down = by("감액"), up = by("증액"), names = function (a) { return a.slice(0, 3).map(function (g) { return g.name; }).join(", "); };
    var lines = [];
    lines.push("■ 기간 광고비 " + won(t.cost) + ", " + P.label + "가 보여 주는 매출은 " + won(t.reported) + "(ROAS " + pct(t.reported / (t.cost || 1)) + ")입니다.");
    if (fake > 0.05) lines.push("■ 이 중 실제 광고 효과로 인정되는 매출은 " + won(t.real) + "입니다. 표시 매출의 약 " + pct(fake) + "는 다른 상품 구매 · 긴 기간 귀속 등으로 부풀려진 \"허수\"입니다.");
    lines.push("■ 마진 " + s.margin + "% 기준으로 광고로 실제 " + (t.profit >= 0 ? "남은" : "손해 본") + " 돈은 " + won(Math.abs(t.profit)) + "입니다. (손익분기 ROAS " + pct(1 / (s.margin / 100)) + ")");
    if (stop.length) lines.push("■ 끄기를 검토할 " + gname + " " + stop.length + "개: 광고비 " + won(sum(stop, "cost")) + "를 쓰고 " + won(Math.abs(sum(stop, "profit"))) + " 손해. 예) " + names(stop));
    if (down.length) lines.push("■ 입찰가를 낮출 " + gname + " " + down.length + "개: 팔리긴 하지만 광고비 대비 남는 게 부족합니다. 예) " + names(down));
    if (up.length) lines.push("■ 광고비를 늘릴 " + gname + " " + up.length + "개: 손익분기보다 30% 이상 잘 나옵니다. 예) " + names(up));
    var saving = sum(stop, "cost") + sum(down, "cost") * 0.2;
    if (saving > 0) lines.push("→ 추천대로 조정하면 같은 기간 기준 광고비 약 " + won(saving) + "를 아끼고, 그 돈을 잘 되는 " + gname + "에 옮길 수 있습니다.");
    return lines.join("\n");
  }
  function renderSummary(t, list, s, P) { $("summary").textContent = summaryText(t, list, s, P); }
  function renderCharts(daily, list) {
    var days = Array.from(daily.keys()).sort();
    show("dailyBox", days.length >= 2);
    if (days.length >= 2 && window.AdsChart) window.AdsChart.daily($("dailyChart"), days.map(function (d) {
      return { label: d.slice(5), cost: Math.round(daily.get(d).cost), profit: Math.round(daily.get(d).profit) };
    }), [{ key: "cost", label: "광고비", type: "bar", color: "#cbd5e1" }, { key: "profit", label: "실제 이익", type: "line", color: "#059669" }]);
    if (window.AdsChart) window.AdsChart.donut($("verdictChart"), Object.keys(VERDICT).map(function (v) {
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
    var cell = function (v) { var s = String(v == null ? "" : v); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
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

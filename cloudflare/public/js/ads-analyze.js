// 광고 보고서 계산 — 무료 분석 도구(/ads/tool)와 운영사 콘솔의 '쿠팡 보고서 올리기'(/super/ads)가 함께 쓴다.
// 화면(DOM)을 모른다. 표(2차원 배열)를 받아 숫자만 돌려준다 — 그래서 시험(node)에서도 그대로 돈다.
//
// 실제 이익 = 인정 매출 × (1 − 자연구매%) × 마진율 − 광고비(부가세 포함 여부 선택)
// 판정: 실제 ROAS ÷ 손익분기 ROAS(=1 ÷ 마진율) — 1.3배 이상 증액 · 1~1.3 유지 · 0.7~1 감액 · 그 아래 중단 검토,
//       클릭이 최소 클릭수보다 적으면 판단 보류.
(function (root) {
  "use strict";

  // 매체별 열 이름 찾기 규칙 + 기본값.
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
  var VERDICT_KEYS = ["증액", "유지", "감액", "중단 검토", "판단 보류"];

  function norm(h) { return String(h == null ? "" : h).replace(/\s+/g, "").replace(/（/g, "(").replace(/）/g, ")").toLowerCase(); }
  function num(v) {
    if (typeof v === "number") return isFinite(v) ? v : 0;
    var s = String(v == null ? "" : v).replace(/[,%원₩\s]/g, "");
    if (!s || s === "-") return 0;
    var n = parseFloat(s); return isFinite(n) ? n : 0;
  }
  function won(n) { return Math.round(n).toLocaleString("ko-KR") + "원"; }
  function pct(n) { return isFinite(n) ? Math.round(n * 100).toLocaleString("ko-KR") + "%" : "-"; }
  function pad2(x) { x = String(x); return x.length < 2 ? "0" + x : x; }
  function serialToDate(v) {
    var d = new Date(Math.round((v - 25569) * 86400000));
    return d.getUTCFullYear() + "-" + pad2(d.getUTCMonth() + 1) + "-" + pad2(d.getUTCDate());
  }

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
    if (typeof v === "number" && v > 20000 && v < 80000) return serialToDate(v);
    var s = String(v).trim(), m = /^(\d{4})[.\-/년\s]*(\d{1,2})[.\-/월\s]*(\d{1,2})/.exec(s);
    if (m) return m[1] + "-" + pad2(m[2]) + "-" + pad2(m[3]);
    m = /^(\d{4})(\d{2})(\d{2})$/.exec(s);
    if (m) return m[1] + "-" + m[2] + "-" + m[3];
    return s;
  }

  // sheets: [{name, rows}] → {rows: [레코드], found: {열이름: 열번호}}
  function parse(sheets, platform) {
    var P = PLATFORMS[platform], best = null;
    sheets.forEach(function (sh) {
      var aoa = sh.rows || [];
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

  function hasCol(parsed, id) { return !!parsed && parsed.found[id] >= 0; }
  // 고른 인정 기준이 보고서에 없으면 매체가 보여 주는 값으로 떨어진다
  function basisOf(parsed, platform, basis) { return hasCol(parsed, basis) ? basis : PLATFORMS[platform].reported; }
  function groupsOf(parsed, platform) {
    return PLATFORMS[platform].groups.filter(function (g) { return g.id === "campaign" || hasCol(parsed, g.id); });
  }

  function computeRow(r, s, P, basisId) {
    var um = s.unitMargins ? s.unitMargins[r[P.unit]] : undefined;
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

  // s = {margin, basis, organic, minClicks, vat, unitMargins}
  // → {total, list(광고비 큰 순), daily: [{date, cost, reported, real, profit}]}
  function analyze(parsed, platform, s, groupBy) {
    var P = PLATFORMS[platform], basisId = basisOf(parsed, platform, s.basis);
    var total = { cost: 0, rawCost: 0, reported: 0, real: 0, gross: 0, profit: 0, clk: 0, imp: 0 }, groups = new Map(), daily = new Map();
    parsed.rows.forEach(function (r) {
      var c = computeRow(r, s, P, basisId);
      ["cost", "rawCost", "reported", "real", "gross", "profit"].forEach(function (k) { total[k] += c[k]; });
      total.clk += r.clk; total.imp += r.imp;
      // 키워드 · 광고그룹은 캠페인마다 따로 본다
      var key = (groupBy === "keyword" || groupBy === "adgroup") ? r.campaign + "\u0000" + r[groupBy] : r[groupBy];
      if (!groups.has(key)) groups.set(key, { name: r[groupBy], cost: 0, reported: 0, real: 0, gross: 0, profit: 0, clk: 0, imp: 0, rankW: 0, rankImp: 0, campaign: r.campaign });
      var g = groups.get(key);
      ["cost", "reported", "real", "gross", "profit"].forEach(function (k) { g[k] += c[k]; });
      g.clk += r.clk; g.imp += r.imp;
      if (r.rank > 0) { g.rankW += r.rank * r.imp; g.rankImp += r.imp; }
      if (r.date) {
        if (!daily.has(r.date)) daily.set(r.date, { date: r.date, cost: 0, reported: 0, real: 0, profit: 0 });
        var d = daily.get(r.date); d.cost += c.cost; d.reported += c.reported; d.real += c.real; d.profit += c.profit;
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
    var days = Array.from(daily.keys()).sort().map(function (k) { return daily.get(k); });
    return { total: total, list: list, daily: days };
  }

  function summaryLines(t, list, s, platform, groupBy) {
    var P = PLATFORMS[platform];
    var fake = t.reported > 0 ? 1 - t.real / t.reported : 0;
    var by = function (v) { return list.filter(function (g) { return g.verdict === v; }); };
    var sum = function (arr, k) { return arr.reduce(function (a, g) { return a + g[k]; }, 0); };
    var gname = ((P.groups.filter(function (g) { return g.id === groupBy; })[0] || {}).name || "항목").replace("별", "");
    var stop = by("중단 검토"), down = by("감액"), up = by("증액"), names = function (a) { return a.slice(0, 3).map(function (g) { return g.name; }).join(", "); };
    var lines = [];
    lines.push("■ 기간 광고비 " + won(t.cost) + ", " + P.label + "가 보여 주는 매출은 " + won(t.reported) + "(ROAS " + pct(t.reported / (t.cost || 1)) + ")입니다.");
    if (fake > 0.05) lines.push("■ 이 중 실제 광고 효과로 인정되는 매출은 " + won(t.real) + "입니다. 표시 매출의 약 " + pct(fake) + "는 다른 상품 구매 · 긴 기간 귀속 등으로 부풀려진 \"허수\"입니다.");
    lines.push("■ 마진 " + s.margin + "% 기준으로 광고로 실제 " + (t.profit >= 0 ? "남은" : "손해 본") + " 돈은 " + won(Math.abs(t.profit)) + "입니다. (손익분기 ROAS " + pct(1 / (s.margin / 100)) + ")");
    if (stop.length) lines.push("■ 끄기를 검토할 " + gname + " " + stop.length + "개: 광고비 " + won(sum(stop, "cost")) + "를 쓰고 " + won(Math.abs(sum(stop, "profit"))) + " 손해. 예) " + names(stop));
    if (down.length) lines.push("■ 입찰가를 낮출 " + gname + " " + down.length + "개: 팔리긴 하지만 광고비 대비 남는 게 부족합니다. 예) " + names(down));
    if (up.length) lines.push("■ 광고비를 늘릴 " + gname + " " + up.length + "개: 손익분기보다 30% 이상 잘 나옵니다. 예) " + names(up));
    var saving = savingOf(list);
    if (saving > 0) lines.push("→ 추천대로 조정하면 같은 기간 기준 광고비 약 " + won(saving) + "를 아끼고, 그 돈을 잘 되는 " + gname + "에 옮길 수 있습니다.");
    return lines;
  }
  function savingOf(list) {
    return list.reduce(function (a, g) { return a + (g.verdict === "중단 검토" ? g.cost : g.verdict === "감액" ? g.cost * 0.2 : 0); }, 0);
  }

  // 운영사 콘솔에서 올린 쿠팡 보고서 → 고객사 대시보드에 싣는 결과 JSON (원본 파일은 서버로 가지 않는다)
  var TOP = 300;
  function round(v) { return Math.round(v * 100) / 100; }
  function slim(g) {
    return { name: String(g.name).slice(0, 200), campaign: String(g.campaign || "").slice(0, 200), cost: Math.round(g.cost), clk: g.clk,
      reported: Math.round(g.reported), real: Math.round(g.real), profit: Math.round(g.profit), realRoas: round(g.realRoas || 0),
      be: round(g.be || 0), verdict: g.verdict, action: VERDICT[g.verdict].act, note: g.note };
  }
  // 쿠팡 매출최적화 캠페인의 '목표 광고수익률'에 넣을 값.
  // 쿠팡 AI 는 자기 화면 매출(허수 포함 · 부가세 뺀 광고비)로 ROAS 를 맞추므로, 손익분기를 그대로 넣으면 실제로는 손해.
  // 목표 = 손익분기 ROAS × 부가세 ÷ (인정 매출 / 쿠팡 표시 매출) × 여유 10%. 표본이 적은 캠페인은 계정 전체 비율.
  var TARGET_SAFETY = 1.1, TARGET_MIN_SHOWN = 300000;
  function targetRoasOf(list, total, s) {
    var vat = s.vat ? 1.1 : 1, acc = total.reported > 0 && total.real > 0 ? total.real / total.reported : 0;
    if (!acc) return [];
    return list.filter(function (g) { return g.cost > 0; }).map(function (g) {
      var share = g.reported >= TARGET_MIN_SHOWN && g.real > 0 ? g.real / g.reported : acc;
      var effMargin = g.real > 0 && g.gross > 0 ? g.gross / g.real : s.margin / 100;
      var target = (1 / effMargin) * vat / share * TARGET_SAFETY, screen = g.reported / (g.cost / vat);
      return { campaign: String(g.name).slice(0, 200), cost: Math.round(g.cost), screenRoas: round(screen), realShare: round(share), targetRoas: round(target), below: screen < target };
    });
  }
  function coupangReport(parsed, s, fileName) {
    var groups = groupsOf(parsed, "coupang").map(function (g) { return g.id; });
    var res = {}, finest = groups[groups.length - 1];
    groups.forEach(function (id) { res[id] = analyze(parsed, "coupang", s, id); });
    var base = res[finest], t = base.total, list = base.list;
    var byVerdict = {};
    VERDICT_KEYS.forEach(function (v) {
      var a = list.filter(function (g) { return g.verdict === v; });
      byVerdict[v] = { count: a.length, cost: Math.round(a.reduce(function (x, g) { return x + g.cost; }, 0)), profit: Math.round(a.reduce(function (x, g) { return x + g.profit; }, 0)) };
    });
    var dates = base.daily.map(function (d) { return d.date; }).filter(function (d) { return /^\d{4}-\d{2}-\d{2}$/.test(d); });
    return {
      fileName: String(fileName || "").slice(0, 200), uploadedAt: new Date().toISOString(),
      period: { since: dates[0] || "", until: dates[dates.length - 1] || "" },
      settings: { margin: s.margin, organic: s.organic, minClicks: s.minClicks, vat: !!s.vat, basis: basisOf(parsed, "coupang", s.basis) },
      groupBy: finest,
      totals: { cost: Math.round(t.cost), reported: Math.round(t.reported), real: Math.round(t.real), profit: Math.round(t.profit), clk: t.clk, imp: t.imp,
        fakeRatio: round(t.reported > 0 ? 1 - t.real / t.reported : 0), roas: round(t.cost ? t.reported / t.cost : 0), realRoas: round(t.cost ? t.real / t.cost : 0) },
      byVerdict: byVerdict,
      lossCost: Math.round(list.filter(function (g) { return g.profit < 0; }).reduce(function (a, g) { return a + g.cost; }, 0)),
      saving: Math.round(savingOf(list)),
      breakEvenRoas: round(1 / (s.margin / 100)),
      campaigns: (res.campaign ? res.campaign.list : []).slice(0, TOP).map(slim),
      targetRoas: res.campaign ? targetRoasOf(res.campaign.list, res.campaign.total, s).slice(0, 50) : [],
      products: (res.product ? res.product.list : []).slice(0, TOP).map(slim),
      keywords: (res.keyword ? res.keyword.list : []).slice(0, TOP).map(slim),
      daily: base.daily.map(function (d) { return { date: d.date, cost: Math.round(d.cost), reported: Math.round(d.reported), real: Math.round(d.real), profit: Math.round(d.profit) }; }),
      summary: summaryLines(t, list, s, "coupang", finest),
    };
  }

  root.AdsAnalyze = { PLATFORMS: PLATFORMS, VERDICT: VERDICT, VERDICT_KEYS: VERDICT_KEYS, parse: parse, analyze: analyze, summaryLines: summaryLines,
    basisOf: basisOf, groupsOf: groupsOf, hasCol: hasCol, coupangReport: coupangReport, won: won, pct: pct };
})(typeof window !== "undefined" ? window : globalThis);

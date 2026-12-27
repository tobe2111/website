// 광고 리포트용 작은 차트, 외부 라이브러리 없이 SVG 로 그린다.
//
// 왜 직접 그리나: 사이트 보안 정책(CSP)은 우리 도메인의 스크립트만 허락한다. 차트 하나 때문에
// 바깥 CDN 을 열면 모든 화면이 그 서버를 믿게 된다. 우리가 그리는 건 막대 · 선 · 도넛 셋뿐이라 충분하다.
// 마우스를 올리면 그 날의 숫자가 뜬다(SVG <title>, 브라우저 기본 말풍선).
(function (root) {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";
  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function won(n) { return Math.round(Number(n) || 0).toLocaleString("ko-KR") + "원"; }
  function short(v) {
    var a = Math.abs(v);
    if (a >= 100000000) return (v / 100000000).toLocaleString("ko-KR", { maximumFractionDigits: 1 }) + "억";
    if (a >= 10000) return (v / 10000).toLocaleString("ko-KR", { maximumFractionDigits: 1 }) + "만";
    return Math.round(v).toLocaleString("ko-KR");
  }
  function niceStep(span) {
    if (!(span > 0)) return 1;
    var raw = span / 4, p = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), m = raw / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p;
  }
  function legend(items) {
    return '<ul class="ads-legend">' + items.map(function (s) {
      return '<li><i style="background:' + s.color + '"></i>' + esc(s.label) + "</li>";
    }).join("") + "</ul>";
  }

  // rows: [{label, ...값}], series: [{key, label, type:'bar'|'line', color}]
  function daily(el, rows, series, opt) {
    opt = opt || {};
    if (!el) return;
    if (!rows || rows.length < 2) { el.innerHTML = '<p class="ads-empty">날짜별 자료가 이틀치 이상 있어야 그립니다.</p>'; return; }
    var W = 640, H = 240, L = 52, R = 10, T = 12, B = 26, pw = W - L - R, ph = H - T - B;
    var lo = 0, hi = 0;
    rows.forEach(function (r) { series.forEach(function (s) { var v = Number(r[s.key]) || 0; if (v < lo) lo = v; if (v > hi) hi = v; }); });
    if (hi === lo) hi = lo + 1;
    var step = niceStep(hi - lo);
    lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
    var y = function (v) { return T + ph - ((v - lo) / (hi - lo)) * ph; };
    var n = rows.length, band = pw / n, x = function (i) { return L + band * i + band / 2; };
    var out = [];
    for (var t = lo; t <= hi + step / 2; t += step) {
      out.push('<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(t).toFixed(1) + '" y2="' + y(t).toFixed(1) + '" stroke="' + (t === 0 ? "#9aa39c" : "#e3e8e4") + '" stroke-width="1"/>');
      out.push('<text x="' + (L - 6) + '" y="' + (y(t) + 4).toFixed(1) + '" text-anchor="end">' + esc(short(t)) + "</text>");
    }
    var every = Math.max(1, Math.ceil(n / 8));
    rows.forEach(function (r, i) {
      if (i % every === 0 || i === n - 1) out.push('<text x="' + x(i).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(r.label) + "</text>");
    });
    var bars = series.filter(function (s) { return s.type === "bar"; }), bw = Math.max(2, band * 0.62 / Math.max(1, bars.length));
    bars.forEach(function (s, k) {
      rows.forEach(function (r, i) {
        var v = Number(r[s.key]) || 0, y0 = y(0), y1 = y(v);
        var bx = x(i) - (bw * bars.length) / 2 + bw * k;
        // 집계 중인 날(전환이 늦게 잡히는 최근 며칠)은 옅게 · 빗금 테두리
        out.push('<rect x="' + bx.toFixed(1) + '" y="' + Math.min(y0, y1).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, Math.abs(y1 - y0)).toFixed(1) + '" rx="2" fill="' + s.color + '"' +
          (r.partial ? ' fill-opacity="0.4" stroke="#94a3b8" stroke-dasharray="3 2"' : "") + "/>");
      });
    });
    series.filter(function (s) { return s.type === "line"; }).forEach(function (s) {
      var pts = rows.map(function (r, i) { return x(i).toFixed(1) + "," + y(Number(r[s.key]) || 0).toFixed(1); });
      out.push('<polyline fill="none" stroke="' + s.color + '" stroke-width="2.2" stroke-linejoin="round" points="' + pts.join(" ") + '"/>');
      rows.forEach(function (r, i) { out.push('<circle cx="' + x(i).toFixed(1) + '" cy="' + y(Number(r[s.key]) || 0).toFixed(1) + '" r="2.6" fill="' + s.color + '"/>'); });
    });
    // 날짜마다 보이지 않는 띠, 마우스를 올리면 그날 숫자를 말풍선으로
    rows.forEach(function (r, i) {
      var tip = r.label + (r.partial ? " (집계 중)" : "") + "\n" + series.map(function (s) { return s.label + ": " + won(r[s.key]); }).join("\n") + (opt.extra ? "\n" + opt.extra(r) : "");
      out.push('<rect x="' + (L + band * i).toFixed(1) + '" y="' + T + '" width="' + band.toFixed(1) + '" height="' + ph + '" fill="transparent"><title>' + esc(tip) + "</title></rect>");
    });
    var anyPartial = rows.some(function (r) { return r.partial; });
    el.innerHTML = '<svg xmlns="' + NS + '" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(series.map(function (s) { return s.label; }).join(" · ") + " 일별 그래프") + '">' + out.join("") + "</svg>" +
      legend(anyPartial ? series.concat([{ label: "집계 중(옅은 막대)", color: "rgba(148,163,184,.4)" }]) : series);
  }

  // parts: [{label, value, color}]
  function donut(el, parts) {
    if (!el) return;
    var total = parts.reduce(function (a, p) { return a + Math.max(0, Number(p.value) || 0); }, 0);
    if (!(total > 0)) { el.innerHTML = '<p class="ads-empty">광고비 자료가 없습니다.</p>'; return; }
    var r = 54, C = 2 * Math.PI * r, off = 0, arcs = [];
    parts.forEach(function (p) {
      var v = Math.max(0, Number(p.value) || 0);
      if (!v) return;
      var len = (v / total) * C;
      arcs.push('<circle cx="70" cy="70" r="' + r + '" fill="none" stroke="' + p.color + '" stroke-width="22" stroke-dasharray="' + len.toFixed(2) + " " + (C - len).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 70 70)"><title>' + esc(p.label + ": " + won(v)) + "</title></circle>");
      off += len;
    });
    var svg = '<svg xmlns="' + NS + '" viewBox="0 0 140 140" role="img" aria-label="판단별 광고비 비중">' + arcs.join("") +
      '<text x="70" y="66" text-anchor="middle">광고비</text><text x="70" y="84" text-anchor="middle" style="font-weight:700;fill:#161a17">' + esc(short(total)) + "원</text></svg>";
    var list = '<ul class="ads-legend">' + parts.filter(function (p) { return Number(p.value) > 0; }).map(function (p) {      // '0% · 0원' 줄은 빼고
      var v = Math.max(0, Number(p.value) || 0);
      return '<li><i style="background:' + p.color + '"></i>' + esc(p.label) + "<b>" + Math.round((v / total) * 100) + "% · " + esc(short(v)) + "원</b></li>";
    }).join("") + "</ul>";
    el.innerHTML = '<div class="ads-donut">' + svg + list + "</div>";
  }

  root.AdsChart = { daily: daily, donut: donut, short: short };
})(typeof window !== "undefined" ? window : globalThis);

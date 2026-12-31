// 광고 보고서 첫 장: '한 쪽 요약'. ads-report.js 가 그린 자세한 보고서 위에 얹는다.
//
// 숫자는 새로 계산하지 않는다. 리포트에 이미 있는 합계 · 날짜별 값을 옮겨 적고, 합계끼리 빼거나 나눈 값만 보여 준다.
// 이익을 말할 수 없는 고객(마진율 모름 · 클릭 효율로 판단)은 자세한 보고서가 정한 숫자 칸을 그대로 옮기므로 여기서도 이익을 말하지 않는다.
// 이 파일이 멈춰도 자세한 보고서는 그대로 보인다(요약만 안 생긴다).
(function () {
  "use strict";
  var src = document.getElementById("adsData"), app = document.getElementById("adsApp");
  if (!src || !app) return;
  var data; try { data = JSON.parse(src.textContent); } catch (e) { return; }
  var R = data.report;
  if (!R || !R.totals || data.empty || !app.querySelector(".ads-kpis")) return;

  function esc(t) { return String(t == null ? "" : t).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function n(v) { var x = Number(v); return isFinite(x) ? x : 0; }
  function arr(v) { return Array.isArray(v) ? v : []; }
  function cnt(v) { return Math.round(n(v)).toLocaleString("ko-KR"); }
  function won(v) { return cnt(v) + "원"; }
  function pm(v) { return (Math.round(n(v)) < 0 ? "-" : "+") + Math.abs(Math.round(n(v))).toLocaleString("ko-KR") + "원"; }
  function short(v) { var a = Math.abs(v); return a >= 1e8 ? +(v / 1e8).toFixed(1) + "억" : a >= 1e4 ? (+(v / 1e4).toFixed(1)).toLocaleString("ko-KR") + "만" : a >= 1000 ? +(v / 1000).toFixed(1) + "천" : String(Math.round(v)); }
  function md(d) { return Number(String(d).slice(5, 7)) + "월 " + Number(String(d).slice(8, 10)) + "일"; }
  function rate(a, b) { return n(b) ? n(a) / n(b) * 100 : 0; }
  function p1(v) { return (Math.round(v * 10) / 10).toLocaleString("ko-KR") + "%"; }

  var t = R.totals, P = R.period || {}, S = data.settings || {}, ST = R.settings || {};
  // 자세한 보고서(ads-report.js)와 같은 규칙: 이익은 이익 기준 리포트이고, 사장님이 넣은 마진율로 계산된 것일 때만 말한다
  var PROFIT = R.mode === "profit" && !!S.marginConfirmed && n(ST.margin) === n(S.margin);
  // 전환 추적이 아예 없는 계정(자세한 보고서가 '아직 못 셈'이라 적는 곳)에서는 매출 · 구매를 말하지 않는다
  var COUNTED = !(R.mode === "efficiency" && !{ fewConv: 1, noBaseline: 1, noValue: 1 }[R.effReason]);
  var SALES = COUNTED && n(t.sales) > 0, CONV = COUNTED && n(t.conv) > 0;
  var CH = R.channels && typeof R.channels === "object" ? R.channels : {};
  var no = 0;
  function sec(title, body, note) { if (!body) return ""; no++; return '<section class="rp-sec"><h2><i>' + no + "</i>" + esc(title) + "</h2>" + (note ? '<p class="rp-ex">' + note + "</p>" : "") + body + "</section>"; }

  // ---------- 성과 흐름 ----------
  var DAYS = arr(data.earlier).concat(arr(R.daily)).filter(function (d) { return d && /^\d{4}-\d{2}-\d{2}$/.test(String(d.date || "")); }).slice(-56);
  var MET = [["cost", "광고비", won], ["clk", "누른 횟수", function (v) { return cnt(v) + "번"; }]];
  if (SALES) MET.push(["sales", "광고로 생긴 매출", won]);
  if (CONV) MET.push(["conv", "구매 · 문의", function (v) { return (Math.round(n(v) * 10) / 10).toLocaleString("ko-KR") + "건"; }]);
  if (PROFIT) MET.push(["profit", "남은 돈", pm]);
  MET = MET.filter(function (m) { return DAYS.some(function (d) { return d[m[0]] != null && n(d[m[0]]) !== 0; }); });
  // 구매가 며칠 늦게 잡히는 날은 구매 · 매출을 함께 보여 주는 고객만 뺀다. 광고비 · 누른 횟수뿐이면 어제 것까지 이미 다 잡혀 있다
  var LATE = MET.some(function (m) { return m[0] !== "cost" && m[0] !== "clk"; });
  var FULL = LATE ? DAYS.filter(function (d) { return !d.partial; }) : DAYS;
  var SKIP = DAYS.length && FULL.length && DAYS[DAYS.length - 1] !== FULL[FULL.length - 1] ? DAYS.filter(function (d) { return d.date > FULL[FULL.length - 1].date; }) : [];
  var SPANS = [7, 14, FULL.length < 28 ? 21 : 28].filter(function (k) { return FULL.length >= k; });
  var state = { m: MET.length ? (PROFIT && MET.some(function (m) { return m[0] === "profit"; }) ? "profit" : MET[0][0]) : "", span: SPANS.length ? SPANS[SPANS.length - 1] : FULL.length };
  // 실제로 바꾼 것(적용한 조치)이 있는 날: 그래프에 번호로 표시
  var ACTS = arr(data.actions).filter(function (a) { return a && a.applied && !a.undoneAt && a.doneAt; });
  function sum(list, k) {
    // 보고서 기간과 똑같은 날짜들이면 위 요약의 합계를 그대로 쓴다 (날마다 반올림한 값을 더하면 1원씩 어긋난다)
    if (list.length && n(P.days) === list.length && list[0].date === P.since && list[list.length - 1].date === P.until && t[k] != null) return n(t[k]);
    return list.reduce(function (s, d) { return s + n(d[k]); }, 0);
  }
  function delta(now, was, key) {
    if (!was) return "";
    if (now < 0 !== was < 0 || was < 0) return '<span class="rp-dl' + (now > was ? " is-ok" : " is-bad") + '">' + (now > was ? "▲ " : "▼ ") + pm(now - was) + "</span>";
    var d = (now - was) / Math.abs(was) * 100;
    if (Math.abs(d) < 1) return '<span class="rp-dl">비슷함</span>';
    // 광고비는 늘고 줄어드는 것이 좋고 나쁨이 아니라 색을 넣지 않는다
    return '<span class="rp-dl' + (key === "cost" ? "" : d > 0 ? " is-ok" : " is-bad") + '">' + (d > 0 ? "▲" : "▼") + " " + p1(Math.abs(d)) + "</span>";
  }
  function flow() {
    if (FULL.length < 2 || !MET.length) return "";
    var k = state.span, cur = FULL.slice(-k), prev = FULL.length >= k * 2 ? FULL.slice(-k * 2, -k) : null;
    var tabs = MET.map(function (m) {
      var v = sum(cur, m[0]);
      return '<button type="button" class="rp-m' + (m[0] === state.m ? " is-on" : "") + '" data-rm="' + m[0] + '" aria-pressed="' + (m[0] === state.m) + '"><span>' + esc(m[1]) + "</span><b>" + m[2](v) + "</b>" + (prev ? delta(v, sum(prev, m[0]), m[0]) : "") + "</button>";
    }).join("");
    var M = MET.filter(function (m) { return m[0] === state.m; })[0] || MET[0], key = M[0];
    var A = cur.map(function (d) { return n(d[key]); }), B = prev ? prev.map(function (d) { return n(d[key]); }) : [];
    var hi = Math.max.apply(null, A.concat(B, [0])), lo = Math.min.apply(null, A.concat(B, [0]));
    if (hi === lo) hi = lo + 1;
    var raw = (hi - lo) / 4, pw10 = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10)), st = [1, 2, 2.5, 5, 10].map(function (x) { return x * pw10; }).filter(function (x) { return x >= raw * 0.999; })[0] || raw;
    hi = Math.ceil(hi / st) * st; lo = Math.floor(lo / st) * st;
    var slim = window.innerWidth < 700, W = slim ? 360 : 760, H = slim ? 210 : 236, L = 50, Rr = 12, T = 20, Bt = 26, w = W - L - Rr, h = H - T - Bt, N = A.length;
    var X = function (i) { return L + (N > 1 ? w * i / (N - 1) : w / 2); }, Y = function (v) { return T + h - (v - lo) / (hi - lo) * h; };
    var out = [];
    for (var v = lo; v <= hi + st / 2; v += st) out.push('<line x1="' + L + '" x2="' + (W - Rr) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" stroke="' + (Math.abs(v) < st / 1e6 ? "#aeb7c6" : "#eef1f5") + '"/><text fill="#667085" font-size="11.5" x="' + (L - 7) + '" y="' + (Y(v) + 4).toFixed(1) + '" text-anchor="end">' + esc(short(v)) + "</text>");
    var pts = function (V) { return V.map(function (v, i) { return X(i).toFixed(1) + "," + Y(v).toFixed(1); }).join(" "); };
    out.push('<path fill="#1f5fe0" fill-opacity=".07" d="M' + X(0).toFixed(1) + " " + Y(0).toFixed(1) + " L" + pts(A).replace(/ /g, " L") + " L" + X(N - 1).toFixed(1) + " " + Y(0).toFixed(1) + ' Z"/>');
    if (prev) out.push('<polyline fill="none" stroke="#98a6bf" stroke-width="1.8" stroke-dasharray="5 4" points="' + pts(B) + '"/>');
    out.push('<polyline fill="none" stroke="#1f5fe0" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round" points="' + pts(A) + '"/>');
    var every = Math.max(1, Math.ceil(N / (slim ? 4 : 7)));
    cur.forEach(function (d, i) { if (i === N - 1 || (i % every === 0 && N - 1 - i >= every * 0.9)) out.push('<text fill="#667085" font-size="11.5" x="' + X(i).toFixed(1) + '" y="' + (H - 6) + '" text-anchor="' + (i === 0 ? "start" : i === N - 1 ? "end" : "middle") + '">' + md(d.date) + "</text>"); });
    // 바꾼 날
    var marks = [], byDay = {};
    ACTS.forEach(function (a) { var d = String(a.doneAt).slice(0, 10); (byDay[d] = byDay[d] || []).push(a); });
    cur.forEach(function (d, i) { if (byDay[d.date] && marks.length < 5) { marks.push([d.date, byDay[d.date]]); out.push('<line stroke="#7f8ca6" stroke-dasharray="3 3" x1="' + X(i).toFixed(1) + '" x2="' + X(i).toFixed(1) + '" y1="' + T + '" y2="' + (T + h) + '"/><circle fill="#1d3461" cx="' + X(i).toFixed(1) + '" cy="' + (T - 8) + '" r="8"/><text class="rp-evt" fill="#fff" font-weight="700" font-size="10.5" x="' + X(i).toFixed(1) + '" y="' + (T - 4) + '" text-anchor="middle">' + marks.length + "</text>"); } });
    var bw = w / Math.max(1, N - 1);
    cur.forEach(function (d, i) { out.push('<rect class="rp-hit" fill="#1f5fe0" fill-opacity="0" x="' + (X(i) - bw / 2).toFixed(1) + '" y="' + T + '" width="' + bw.toFixed(1) + '" height="' + h + '" data-tip="' + esc(md(d.date) + " " + M[1] + " " + M[2](A[i]) + (prev ? " · 앞 기간 같은 날 " + M[2](B[i]) : "")) + '"><title>' + esc(md(d.date) + " " + M[2](A[i])) + "</title></rect>"); });
    return '<div class="rp-ga"><div class="rp-ms">' + tabs + '</div><div class="rp-gb"><div class="rp-gh"><b>' + esc(M[1]) + '</b><span class="rp-lg"><i></i>최근 ' + k + "일 (" + md(cur[0].date) + "~" + md(cur[k - 1].date) + ")</span>" + (prev ? '<span class="rp-lg is-prev"><i></i>그 앞 ' + k + "일</span>" : "") +
      (SPANS.length > 1 ? '<span class="rp-seg" role="group" aria-label="기간">' + SPANS.map(function (x) { return '<button type="button" data-rs="' + x + '" aria-pressed="' + (x === k) + '">' + x + "일</button>"; }).join("") + "</span>" : "") + "</div>" +
      '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc("최근 " + k + "일 날마다의 " + M[1] + ". 합계 " + M[2](sum(cur, key))) + '">' + out.join("") + "</svg>" +
      '<p class="rp-read" aria-live="off">' + (marks.length ? marks.map(function (m, i) { return '<span><i class="rp-n">' + (i + 1) + "</i>" + md(m[0]) + " " + esc(m[1][0].itemName) + " " + esc(m[1][0].action) + (m[1].length > 1 ? " 외 " + (m[1].length - 1) + "건" : "") + "</span>"; }).join("") : "그래프에서 날짜를 짚으면 그날의 숫자가 보입니다.") + (SKIP.length ? "<span>" + md(SKIP[0].date) + (SKIP.length > 1 ? "~" + md(SKIP[SKIP.length - 1].date) : "") + "은 구매가 아직 덜 잡혀 뺐습니다. 며칠 안에 채워집니다.</span>" : "") + "</p></div></div>";
  }

  // ---------- 광고를 본 사람이 산 사람이 되기까지 ----------
  function funnel() {
    if (!n(t.imp) || !n(t.clk)) return "";
    var steps = [["광고가 보인 횟수", cnt(t.imp) + "번", 100], ["누른 횟수", cnt(t.clk) + "번", 62]].concat(CONV ? [["구매 · 문의", cnt(t.conv) + "건", 34]] : []);
    var rates = [["100번 보이면", p1(rate(t.clk, t.imp)), "누름"]].concat(CONV ? [["100번 누르면", p1(rate(t.conv, t.clk)), "구매 · 문의"]] : []);
    return '<ol class="rp-fn">' + steps.map(function (s, i) { return '<li><span>' + s[0] + "</span><b>" + s[1] + '</b><i style="width:' + s[2] + '%"></i>' + (rates[i] ? "<em>" + rates[i][0] + " <b>" + rates[i][1] + "</b> " + rates[i][2] + "</em>" : "") + "</li>"; }).join("") + "</ol>";
  }

  // ---------- 돈의 흐름 (이익을 말할 수 있을 때만): 매출 - 물건값 등 - 광고비 = 남은 돈 ----------
  function flowMoney() {
    if (!PROFIT || !SALES) return "";
    var base = t.real != null && n(t.real) > 0 ? n(t.real) : n(t.sales), goods = base - n(t.cost) - n(t.profit);
    if (!(goods >= 0)) return "";
    var rows = [["광고로 생긴 매출", base, ""], ["물건값 · 배송비 · 수수료", -goods, "is-m"], ["광고비", -n(t.cost), "is-c"], ["광고로 남은 돈", n(t.profit), n(t.profit) < 0 ? "is-bad" : "is-ok"]], mx = Math.max(base, 1);
    return '<table class="rp-t rp-wf"><tbody>' + rows.map(function (r, i) { return "<tr" + (i === 3 ? ' class="is-tot"' : "") + '><th scope="row">' + r[0] + '</th><td class="rp-bar"><i class="' + r[2] + '" style="width:' + Math.max(1, Math.min(100, Math.abs(r[1]) / mx * 100)).toFixed(1) + '%"></i></td><td>' + (i === 0 ? won(r[1]) : pm(r[1])) + "</td></tr>"; }).join("") + "</tbody></table>";
  }

  // ---------- 매체 ----------
  function channels() {
    var L = [["네이버", t, PROFIT]].concat([["google", "구글"], ["meta", "메타"]].filter(function (c) { return CH[c[0]] && CH[c[0]].totals; }).map(function (c) { return [c[1], CH[c[0]].totals, CH[c[0]].mode === "profit" && !!S.marginConfirmed]; }));
    if (L.length < 2) return "";
    var all = L.reduce(function (s, x) { return s + n(x[1].cost); }, 0) || 1;
    return '<table class="rp-t"><thead><tr><th scope="col">매체</th><th scope="col" class="rp-w">광고비 나눔</th><th scope="col">광고비</th><th scope="col">매출</th><th scope="col">남은 돈</th></tr></thead><tbody>' + L.map(function (x) {
      return '<tr><th scope="row">' + x[0] + '</th><td class="rp-bar"><i style="width:' + (n(x[1].cost) / all * 100).toFixed(1) + '%"></i></td><td>' + won(x[1].cost) + "</td><td>" + (n(x[1].sales) ? won(x[1].sales) : "-") + "</td><td>" + (x[2] ? '<b class="' + (n(x[1].profit) < 0 ? "is-bad" : "is-ok") + '">' + pm(x[1].profit) + "</b>" : "-") + "</td></tr>"; }).join("") + "</tbody></table>";
  }

  // ---------- 언제 · 어떤 기기로 ----------
  function when() {
    var bd = R.breakdown || {}, out = [], week = ["월", "화", "수", "목", "금", "토", "일"];
    var strip = function (rows, title) {
      rows = arr(rows).filter(function (r) { return r && r.key != null; });
      if (rows.length < 3 || !rows.some(function (r) { return n(r.cost) > 0; })) return "";
      var mx = Math.max.apply(null, rows.map(function (r) { return n(r.cost); })), top = rows.reduce(function (a, b) { return n(b.cost) > n(a.cost) ? b : a; }), peak = n(top.cost) > rows.reduce(function (s, r) { return s + n(r.cost); }, 0) / rows.length * 1.1;
      return '<figure class="rp-st"><figcaption>' + title + "<span>" + (peak ? esc(/^[월화수목금토일]$/.test(top.key) ? top.key + "요일" : top.key) + "에 가장 많이 씀" : "고르게 씀") + "</span></figcaption><div>" + rows.map(function (r) { return '<p title="' + esc(r.key + " " + won(r.cost)) + '"><i class="' + (peak && r === top ? "is-on" : "") + '" style="height:' + Math.max(2, n(r.cost) / mx * 64).toFixed(0) + 'px"></i><span>' + esc(String(r.key).replace(/요일$/, "").replace(/시$/, "")) + "</span></p>"; }).join("") + "</div></figure>";
    };
    var wd = arr(bd.weekday).slice().sort(function (a, b) { return week.indexOf(String(a.key).charAt(0)) - week.indexOf(String(b.key).charAt(0)); });
    out.push(strip(wd, "요일마다 쓴 광고비"), strip(bd.hour, "시간마다 쓴 광고비"));
    var dev = arr(bd.device).filter(function (r) { return r && n(r.cost) > 0; }), dt = dev.reduce(function (s, r) { return s + n(r.cost); }, 0);
    if (dev.length > 1) out.push('<figure class="rp-st"><figcaption>기기마다 쓴 광고비</figcaption><table class="rp-t"><tbody>' + dev.map(function (r) { return '<tr><th scope="row">' + esc(r.key) + '</th><td class="rp-bar"><i style="width:' + (n(r.cost) / dt * 100).toFixed(1) + '%"></i></td><td>' + won(r.cost) + "</td></tr>"; }).join("") + "</tbody></table></figure>");
    out = out.filter(Boolean);
    return out.length ? '<div class="rp-when">' + out.join("") + "</div>" : "";
  }

  // ---------- 할 일 · 바꾼 것 ----------
  function plan() {
    var ALL = arr(R.plan).filter(function (x) { return x && x.title; }), L = ALL.filter(function (x, i) { return i < 3 || Math.max(n(x.saveDay), n(x.gainDay)) > 0; }).slice(0, 8);      // 급한 셋과, 요약 문장이 센 '돈이 되는 할 일' 모두
    // 자세한 보고서가 할 일을 감추는 때(광고가 멈춘 동안 등)에는 여기서도 감춘다
    if (!L.length || !app.querySelector(".ads-plan")) return "";
    // 이익을 말할 수 없는 고객에게는 근거 줄의 '남은 돈'도 뺀다
    var why = function (x) { return PROFIT ? x.why : String(x.why || "").replace(/\s*·\s*남은 돈 [-+]?[\d,]+원/g, ""); };
    // 이익을 말할 수 없는 고객에게는 덜 쓰는 광고비만 말한다 (요약 문장의 '한 달 광고비 약 얼마'와 같은 셈). 말할 것이 하나도 없으면 칸을 뺀다
    var eff = function (x) { var d = Math.round(n(x.saveDay) * 30); return PROFIT ? (x.effect || "") : d > 0 && !(n(x.gainDay) > 0) ? "한 달 광고비 약 " + (d >= 10000 ? Math.floor(d / 10000).toLocaleString("ko-KR") + "만 원" : won(d)) + " 줄어듦" : ""; };
    var E = L.some(function (x) { return eff(x); });
    return '<table class="rp-t rp-plan"><thead><tr><th scope="col">순서</th><th scope="col" class="l">할 일</th><th scope="col" class="l rp-w">근거</th>' + (E ? '<th scope="col" class="l">기대 효과</th>' : "") + "</tr></thead><tbody>" + L.map(function (x, i) {
      return "<tr><td>" + (i + 1) + '</td><td class="l"><b>' + esc(x.title) + '</b></td><td class="l rp-w">' + esc(why(x) || "-") + "</td>" + (E ? '<td class="l">' + esc(eff(x) || "-") + "</td>" : "") + "</tr>"; }).join("") + "</tbody></table>" +
      (ALL.length > L.length ? '<p class="rp-rest">이 밖에 점검할 것 ' + (ALL.length - L.length) + "개는 자세한 보고서에 있습니다.</p>" : "");
  }
  function changed() {
    var L = arr(data.actions).filter(function (a) { return a && a.doneAt; }).slice(0, 5);
    if (!L.length) return "";
    return '<table class="rp-t"><thead><tr><th scope="col" class="l">날짜</th><th scope="col" class="l">바꾼 곳</th><th scope="col" class="l">바꾼 내용</th></tr></thead><tbody>' + L.map(function (a) {
      return '<tr><td class="l">' + md(a.doneAt) + '</td><td class="l"><b>' + esc(a.itemName) + '</b></td><td class="l">' + esc(a.action) + (a.undoneAt ? " (되돌림)" : "") + "</td></tr>"; }).join("") + "</tbody></table>";
  }

  // ---------- 첫 장 ----------
  var media = ["네이버"].concat(CH.google && CH.google.totals ? ["구글"] : [], CH.meta && CH.meta.totals ? ["메타"] : []).join(", ");
  var hero = app.querySelector(".ads-heropanel h1, .ads-heropanel h2, .ads-heropanel .ads-h2");
  var line = "";
  if (hero) { var c = hero.cloneNode(true); c.querySelectorAll("a,button,form").forEach(function (x) { x.remove(); }); c.querySelectorAll("br").forEach(function (x) { x.replaceWith(" "); }); line = c.textContent.replace(/\s+/g, " ").trim(); }
  if (!line) line = "광고비 " + won(t.cost) + "을 썼습니다.";
  // 숫자 네 칸은 자세한 보고서가 정한 것을 그대로 옮긴다 (이익 · 문의 · 클릭 효율 등 고객마다 기준이 달라서)
  var kp = app.querySelector(".ads-kpis").cloneNode(true);
  kp.querySelectorAll("form,button,a").forEach(function (x) { x.remove(); });
  kp.className = "ads-kpis rp-k";
  var alerts = app.querySelector(".ads-alerts"), al = "";
  if (alerts) { var ac = alerts.cloneNode(true); ac.querySelectorAll("form,button").forEach(function (x) { x.remove(); }); ac.querySelectorAll("[id]").forEach(function (x) { x.removeAttribute("id"); }); al = ac.outerHTML; }
  var basis = R.mode === "leads" ? "홈페이지 문의" : R.mode === "efficiency" ? "클릭 효율" : PROFIT ? "마진율 " + n(ST.margin) + "%" : "매출 (마진율 입력 전)";
  var dl = [["받는 곳", data.name], ["기간", (P.since ? md(P.since) + "부터 " + md(P.until) + "까지" : "최근 " + (n(P.days) || 14) + "일")], ["매체", media], ["판단 기준", basis]];

  var brief = document.createElement("article");
  brief.className = "rp-paper"; brief.id = "rpBrief";
  brief.innerHTML = '<div class="rp-dh"><div class="rp-top"><img class="rp-logo" src="/img/urteam-logo.png" width="91" height="22" alt="유어팀" /><span>광고 성과 보고서</span></div><p class="rp-name" role="heading" aria-level="1">' + esc(data.name) + "</p><dl>" + dl.map(function (x) { return "<div><dt>" + x[0] + "</dt><dd>" + esc(x[1]) + "</dd></div>"; }).join("") + "</dl></div>" + al +
    '<section class="rp-sec rp-first"><h2><i>' + (++no) + '</i>요약</h2><p class="rp-concl">' + esc(line) + "</p>" + kp.outerHTML + "</section>" +
    sec("성과 흐름", '<div data-flow></div>') +
    (function () { var a = funnel(), b = flowMoney(); return a || b ? sec(b ? "손님과 돈의 흐름" : "손님의 흐름", '<div class="rp-c2">' + (a ? '<figure class="rp-fg"><figcaption>광고를 본 사람이 손님이 되기까지</figcaption>' + a + "</figure>" : "") + (b ? '<figure class="rp-fg"><figcaption>매출에서 남은 돈까지</figcaption>' + b + "</figure>" : "") + "</div>") : ""; })() +
    sec("매체 비교", channels()) + sec("요일 · 시간 · 기기", when()) + sec("먼저 할 일", plan()) + sec("최근에 바꾼 것", changed()) +
    '<section class="rp-sec rp-basis"><h2><i>' + (++no) + "</i>기준</h2><dl><div><dt>광고비</dt><dd>매체에서 받은 값" + (ST.vat ? "에 부가세를 더한 값입니다." : " 그대로입니다.") + "</dd></div>" +
      (SALES ? "<div><dt>매출</dt><dd>광고를 누르고 들어와 생긴 매출입니다. 매체에 기록된 것만 셉니다.</dd></div>" : "") +
      (PROFIT ? "<div><dt>남은 돈</dt><dd>매출에 마진율 " + n(ST.margin) + "%를 곱하고 광고비를 뺀 돈입니다.</dd></div>" : "") +
      (SKIP.length ? "<div><dt>최근 며칠</dt><dd>구매가 늦게 잡히는 날은 아직 집계 중이라 그래프에서 뺐습니다.</dd></div>" : "") + "</dl></section>" +
    '<p class="rp-more ads-noprint"><button type="button" class="btn btn-ghost" data-view="full">자세한 보고서 보기</button><span>검색어마다의 결과, 광고 문구, 설정까지 모두 볼 수 있습니다.</span></p>';
  var box = brief.querySelector("[data-flow]");
  if (!box || !flow()) { var fs = box && box.closest(".rp-sec"); if (fs) { fs.remove(); brief.querySelectorAll(".rp-sec>h2>i").forEach(function (x, i) { x.textContent = i + 1; }); } box = null; }
  function draw() { if (box) box.innerHTML = flow(); }
  draw();

  // 휴대폰을 눕히거나 창 폭을 바꾸면 그래프를 그 폭에 맞게 다시
  var slimWas = window.innerWidth < 700;
  window.addEventListener("resize", function () { var s = window.innerWidth < 700; if (s !== slimWas) { slimWas = s; draw(); } });

  // ---------- 요약 ↔ 자세히 ----------
  var bar = document.createElement("div");
  bar.className = "rp-sw ads-noprint";
  bar.innerHTML = '<div class="rp-seg is-big" role="group" aria-label="보고서 보기"><button type="button" data-view="brief">한 쪽 요약</button><button type="button" data-view="full">자세히</button></div><button type="button" class="btn btn-ghost btn-sm" data-print>PDF로 저장</button>';
  // 예시 안내 줄은 요약에서도 보이게 위로, 설정 링크는 보기 단추 옆에도
  var note = app.querySelector(".ads-demobar"); if (note) app.parentNode.insertBefore(note, app);
  var set = app.querySelector('a[href$="/setup"]'); if (set) { var sa = document.createElement("a"); sa.className = "rp-set"; sa.href = set.getAttribute("href"); sa.textContent = set.textContent.replace(/^[^가-힣]+/, ""); sa.title = sa.textContent; sa.textContent = "설정"; bar.insertBefore(sa, bar.lastChild); var sp = set.parentNode; if (sp !== app && sp.children.length === 1) sp.hidden = true; }
  app.parentNode.insertBefore(bar, app); app.parentNode.insertBefore(brief, app);
  document.body.classList.add("rp-on");
  function view(v, keep) {
    var full = v === "full";
    app.hidden = full ? false : true; brief.hidden = full;
    bar.querySelectorAll("[data-view]").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-view") === v)); });
    try { sessionStorage.setItem("rp-view", v); } catch (e) {}
    if (!keep) window.scrollTo(0, 0);
  }
  // 메일 · 카톡 링크가 자세한 보고서의 한 칸을 가리키면(#rp-leads 등) 그 칸이 보이게 자세히로 연다
  function fromHash() { var id = decodeURIComponent((location.hash || "").slice(1)), el = id && document.getElementById(id); if (!el || !app.contains(el)) return false; view("full", true); setTimeout(function () { el.scrollIntoView(); }, 0); return true; }
  if (!fromHash()) { var was = ""; try { was = sessionStorage.getItem("rp-view") || ""; } catch (e) {} view(was === "full" ? "full" : "brief", true); }
  window.addEventListener("hashchange", fromHash);
  document.addEventListener("click", function (e) {
    if (!e.target.closest) return;
    var b = e.target.closest("[data-view]"); if (b) return view(b.getAttribute("data-view"));
    var a = brief.contains(e.target) && e.target.closest('a[href^="#"]');
    if (a && a.getAttribute("href") === location.hash) fromHash();
    var m = e.target.closest("[data-rm]"), s = e.target.closest("[data-rs]");
    if (m || s) { if (m) state.m = m.getAttribute("data-rm"); else state.span = Number(s.getAttribute("data-rs")); draw();
      var f = box.querySelector(m ? '[data-rm="' + state.m + '"]' : '[data-rs="' + state.span + '"]'); if (f) f.focus(); }
  });
  if (box) {
    var tip = document.createElement("div"); tip.className = "rp-tip"; tip.hidden = true; brief.appendChild(tip);
    ["pointermove", "pointerdown"].forEach(function (ev) { box.addEventListener(ev, function (e) { var r = e.target.closest && e.target.closest(".rp-hit"); tip.hidden = !r; if (r) { tip.textContent = r.getAttribute("data-tip"); tip.style.left = Math.min(window.innerWidth - 150, Math.max(150, e.clientX)) + "px"; tip.style.top = e.clientY - 14 + "px"; } }); });
    box.addEventListener("pointerleave", function () { tip.hidden = true; });
  }
})();

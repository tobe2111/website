/* 온등 목록 (/shop/ondeung/) 쇼핑몰 필터 — 무늬 · 크기 · 가격 · 판매 중, 정렬, 고른 조건 알약, 휴대폰 필터 창.
   가격 · 판매 여부는 shop.js 가 받아 오는 window.urShopData(이벤트 urshop:ready)로 정한다. 주소 #c-<번호> · #s-S · #s-H 로 바로 거를 수 있다. */
(function () {
  "use strict";
  var d = document, sec = d.getElementById("collection"); if (!sec) return;
  var $ = function (s, r) { return (r || d).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || d).querySelectorAll(s)); };
  var form = $("[data-osh-form]", sec), list = $("[data-osh-list]", sec), items = $$("li.oxc", list), sort = $("[data-osh-sort]", sec);
  var cats = {}; $$('input[name="c"]', form).forEach(function (i) { cats[i.value] = i.parentNode.querySelector("span").textContent; });
  items.forEach(function (li, k) { li.setAttribute("data-i", k); }); // 추천순 = 화면에 적힌 순서
  var P = {}, SHOW = 18, lim = SHOW, more = $("[data-osh-more]", sec); // 처음에는 18점만, 더 보기로 27점씩 (아홉 점마다 한 점은 크게: 2줄짜리 벽이 딱 맞는다)
  function info(li) { var sku = (li.querySelector("[data-price]") || {}).getAttribute ? li.querySelector("[data-price]").getAttribute("data-price") : "", x = P[sku] || null;
    var sale = !!(x && x.on && x.price > 0 && (x.stock == null || x.stock > 0 || x.mto)); return { sale: sale, price: sale ? x.price : 0, h: +li.getAttribute("data-h") || 0, c: li.getAttribute("data-c"), i: +li.getAttribute("data-i") }; }
  function vals(n) { return $$('input[name="' + n + '"]:checked', form).map(function (i) { return i.value; }); }
  function hOk(h, v) { if (!v.length) return true; if (!h) return false; return v.some(function (k) { return k === "s" ? h <= 150 : k === "m" ? h > 150 && h <= 250 : h > 250; }); }
  function pOk(p, v) { if (!v.length) return true; if (!p) return false; return v.some(function (k) { return k === "lo" ? p <= 50000 : k === "mid" ? p > 50000 && p <= 100000 : p > 100000; }); }
  var HN = { s: "작은 것", m: "중간 크기", l: "큰 것" }, PN = { lo: "5만원 이하", mid: "5~10만원", hi: "10만원 넘게" };
  function draw() {
    var c = vals("c"), h = vals("h"), p = vals("p"), sale = vals("sale").length > 0, n = 0, rows = [];
    items.forEach(function (li) { var x = info(li), on = (!c.length || c.indexOf(x.c) >= 0) && hOk(x.h, h) && pOk(x.price, p) && (!sale || x.sale); li.hidden = !on; n += on; rows.push([li, x]); });
    var s = sort.value;
    rows.sort(function (a, b) { var A = a[1], B = b[1];
      if (s === "pa" || s === "pd") { if (A.sale !== B.sale) return A.sale ? -1 : 1; if (A.price !== B.price) return s === "pa" ? A.price - B.price : B.price - A.price; }
      else if (s === "ha" || s === "hd") { if (!A.h !== !B.h) return A.h ? -1 : 1; if (A.h !== B.h) return s === "ha" ? A.h - B.h : B.h - A.h; }
      else if (A.sale !== B.sale) return A.sale ? -1 : 1; // 추천순: 지금 살 수 있는 것 먼저, 그다음 원래 순서
      return A.i - B.i; });
    var k = 0; rows.forEach(function (r) { list.appendChild(r[0]); if (!r[0].hidden && ++k > lim) r[0].hidden = true; r[0].classList.toggle("oxc--big", !r[0].hidden && n > 8 && k % 9 === 3); });
    if (more) { more.hidden = n <= lim; $("button", more).textContent = "더 보기 (" + (n - lim) + ")"; }
    $$("[data-osh-cnt]", sec).forEach(function (e) { e.textContent = n; });
    $("[data-osh-empty]", sec).hidden = n > 0;
    var pills = c.map(function (v) { return ["c", v, cats[v]]; }).concat(h.map(function (v) { return ["h", v, HN[v]]; }), p.map(function (v) { return ["p", v, PN[v]]; }), sale ? [["sale", "1", "지금 살 수 있는 것"]] : []);
    var box = $("[data-osh-pills]", sec); box.textContent = "";
    pills.forEach(function (q) { var b = d.createElement("button"); b.type = "button"; b.textContent = q[2] + " ✕"; b.setAttribute("aria-label", q[2] + " 조건 빼기");
      b.addEventListener("click", function () { var i = $('input[name="' + q[0] + '"][value="' + q[1] + '"]', form); if (i) { i.checked = false; draw(); } }); box.appendChild(b); });
    if (pills.length) { var r = d.createElement("button"); r.type = "button"; r.className = "osh__reset"; r.textContent = "모두 지우기"; r.addEventListener("click", reset); box.appendChild(r); }
    var nb = $("[data-osh-n]", sec); nb.hidden = !pills.length; nb.textContent = pills.length;
    $$("[data-qc]", sec).forEach(function (b) { var v = b.getAttribute("data-qc"); var on = v ? c.length === 1 && c[0] === v : !c.length; b.setAttribute("aria-pressed", String(on));
      if (on && b.parentNode.scrollWidth > b.parentNode.clientWidth) b.parentNode.scrollLeft = Math.max(0, b.offsetLeft - b.parentNode.offsetLeft - 60); });
  }
  function setCats(v) { $$('input[name="c"]', form).forEach(function (i) { i.checked = v.indexOf(i.value) >= 0; }); lim = SHOW; draw(); }
  function reset() { $$("input", form).forEach(function (i) { i.checked = false; }); draw(); }
  if (more) $("button", more).addEventListener("click", function () { var at = lim; lim += 27; draw(); var f = $$("li.oxc:not([hidden]) a", list)[at]; if (f) f.focus({ preventScroll: true }); });
  form.addEventListener("change", function () { lim = SHOW; draw(); }); sort.addEventListener("change", draw);
  $$("[data-osh-reset]", sec).forEach(function (b) { b.addEventListener("click", reset); });
  $$("[data-qc]", sec).forEach(function (b) { b.addEventListener("click", function () { var v = b.getAttribute("data-qc"); setCats(v ? [v] : []); }); });
  $$("[data-room]").forEach(function (a) { a.addEventListener("click", function () { setCats([a.getAttribute("data-room")]); }); });
  // 휴대폰 필터 창
  var openB = $("[data-osh-open]", sec), panel = $("#osh-f");
  function open(o) { sec.classList.toggle("osh--open", o); openB.setAttribute("aria-expanded", String(o)); d.documentElement.style.overflow = o ? "hidden" : ""; if (o) { var f = $("input", panel); if (f) f.focus(); } else openB.focus(); }
  openB.addEventListener("click", function () { open(true); });
  $$("[data-osh-close]", sec).forEach(function (b) { b.addEventListener("click", function () { if (sec.classList.contains("osh--open")) { open(false); sec.scrollIntoView({ block: "start" }); } }); });
  sec.addEventListener("click", function (e) { if (sec.classList.contains("osh--open") && e.target === sec) open(false); });
  d.addEventListener("keydown", function (e) { if (e.key === "Escape" && sec.classList.contains("osh--open")) open(false); });
  // 주소로 바로 거르기: #c-3 (무늬 번호) · #s-S / #s-H (라인 전체)
  function fromHash() { var h = location.hash, m = h.match(/^#c-(\d+)$/), s = h.match(/^#s-([SH])$/);
    if (m) setCats([m[1]]); else if (s) setCats(items.filter(function (li) { return li.getAttribute("data-s") === s[1]; }).map(function (li) { return li.getAttribute("data-c"); }).filter(function (v, i, a) { return a.indexOf(v) === i; }));
    if (m || s) sec.scrollIntoView({ block: "start" }); }
  window.addEventListener("hashchange", fromHash);
  function ready(x) { P = (x && x.p) || {}; draw(); }
  if (window.urShopData) ready(window.urShopData); else draw();
  d.addEventListener("urshop:ready", function (e) { ready(e.detail || window.urShopData); });
  fromHash();
})();

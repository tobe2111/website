// 아득 새 화면 스크립트 — 색 견본 · 모바일 아래 구매 막대 · 3D 보기 (WebGL2, 라이브러리 없음)
// 가격 · 재고 · 장바구니는 shop.js 가 한다. 이 파일은 shop.js 가 다 그린 뒤(urshop:ready) 색에 따른 금액 · 버튼만 고친다.
(function () {
  "use strict";
  var d = document, $ = function (s, r) { return (r || d).querySelector(s); }, $$ = function (s, r) { return Array.prototype.slice.call((r || d).querySelectorAll(s)); };
  var reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  var won = function (n) { return Math.round(n || 0).toLocaleString("ko-KR") + "원"; };

  // ── 스크롤 등장: animation-timeline 을 못 쓰는 브라우저는 그냥 보인다(CSS 기본값) ──

  // ── 색 견본 ──
  var sw = $("[data-swatches]"), DATA = null, viewer = null;
  function curColor() { var r = sw && $("input:checked", sw); return r ? { n: r.value, k: r.getAttribute("data-k"), hex: r.getAttribute("data-hex"), note: r.getAttribute("data-note"), mto: r.getAttribute("data-mto") === "1", photo: r.getAttribute("data-photo") } : null; }
  function visBox() { return $$("[data-buy]").filter(function (b) { return !b.closest("[hidden]"); })[0]; }
  function paint(picked) {
    if (!sw) return;
    var c = curColor(); if (!c) return;
    $$("[data-opt]").forEach(function (o) { o.value = c.n; });
    $("[data-swname]", sw).textContent = c.n;
    $$("[data-pickn]").forEach(function (e) { e.textContent = c.n; });
    var mt = $("[data-swmto]", sw); if (mt) mt.hidden = !c.mto;
    var vb = visBox(), vsku = vb && vb.getAttribute("data-buy");
    var stOf = function (sku, n) { return DATA && window.urShopCol ? window.urShopCol(DATA, "adeuk", n, sku) : { ok: true, fee: 0 }; };
    var st = stOf(vsku, c.n);
    var stEl = $("[data-swst]", sw);
    stEl.textContent = !DATA ? "" : st.ok ? (st.fee ? "+" + won(st.fee) : "") : /품절/.test(st.why) ? "일시 품절" : "준비 중";
    stEl.className = "axsw__st" + (DATA && !st.ok ? " is-off" : "");
    $("[data-swnote]", sw).textContent = c.note + (DATA && !st.ok ? (/품절/.test(st.why) ? " 지금은 제작처 사정으로 잠시 고를 수 없어요." : " 이 색은 가격을 정하는 중이라 아직 주문할 수 없어요.") : "");
    $$("[data-buy]").forEach(function (bx) {
      var x = DATA && DATA.p[bx.getAttribute("data-buy")]; if (!x || !bx.classList.contains("bx--on")) return;
      var st = stOf(bx.getAttribute("data-buy"), c.n);
      var amt = $("[data-amt]", bx); if (amt) amt.textContent = won(x.price + (st.ok ? st.fee : 0) - (bx.getAttribute("data-npsel") === "1" && x.np > 0 ? x.np : 0) + (window.urEnFee ? window.urEnFee(bx) : 0)); // 맞춤 이름표 추가금 (shop.js) // 받침판 없이 고르면 그만큼 뺀다
      var dy = $("[data-days]", bx); if (dy) { if (c.mto) { if (!dy.hasAttribute("data-days0")) dy.setAttribute("data-days0", dy.textContent); dy.textContent = "화석 브라운은 주문을 받고 색을 입혀 만들어요" + (DATA.cfg && (DATA.cfg.days || {}).adeuk ? ", " + (window.urNd || String)(DATA.cfg.days.adeuk).replace(/^주문 제작[,.]?\s*/, "") : ", 발송까지 조금 더 걸려요"); } else if (dy.hasAttribute("data-days0")) { dy.textContent = dy.getAttribute("data-days0"); dy.removeAttribute("data-days0"); } }
      if (x.stock === 0 && !x.mto) return; // 품절 상자는 shop.js 가 정한 그대로
      $$("[data-add],[data-now]", bx).forEach(function (b) { b.disabled = !st.ok; });
      bx.classList.toggle("bx--colorwait", !st.ok);
    });
    if (DATA) $$(".axsw__o input", sw).forEach(function (r) { var s2 = stOf(vsku, r.value); var o = r.closest(".axsw__o"); o.classList.toggle("is-off", !s2.ok && /품절/.test(s2.why)); o.classList.toggle("is-wait", !s2.ok && !/품절/.test(s2.why)); });
    // 3D 보기 안 견본도 같은 색으로
    $$("[data-sw3d]").forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-sw3d") === c.k ? "true" : "false"); });
    // 사진: 색 미리보기 사진이 있는 장면은 그 색으로 (기본 화이트는 원래 사진)
    var pv = c.k !== "w9600";
    $$(".gal__thumbs [data-cbase]").forEach(function (b) { b.setAttribute("data-src", b.getAttribute("data-cbase") + (pv ? "-c-" + c.k : "") + "-1600.webp"); });
    // 색 사진이 없는 장면을 보고 있었다면, 색이 보이는 첫 사진으로 옮긴다
    var g0 = $("[data-gal]"), cu0 = g0 && $(".gal__thumbs [aria-current]", g0), first = g0 && $$(".gal__thumbs [data-cbase]", g0).filter(function (b) { return !b.closest("[hidden]"); })[0];
    if (picked === true && pv && cu0 && first && !cu0.hasAttribute("data-cbase")) first.click();
    var g = $("[data-gal]"), cur = g && $(".gal__thumbs [aria-current]", g), im = g && $(".gal__main img", g), note = g && $("[data-cnote]", g);
    if (im && cur) { var ns = cur.getAttribute("data-src"); if (im.getAttribute("src") !== ns) { im.classList.add("is-swap"); var pre = new Image(); pre.onload = pre.onerror = function () { im.src = ns; im.classList.remove("is-swap"); }; pre.src = ns; } }
    if (note) note.hidden = !(pv && cur && cur.hasAttribute("data-cbase"));
    if (c.photo && im) im.src = c.photo;
    if (viewer) viewer.color(c.k, c.hex);
  }
  window.urAdeukPaint = paint; // shop.js 의 받침판 고르기가 부른다
  if (sw) $$("input", sw).forEach(function (r) { r.addEventListener("change", function () { paint(true); }); });
  $$("[data-sw3d]").forEach(function (b) { b.addEventListener("click", function () { var r = sw && $('input[data-k="' + b.getAttribute("data-sw3d") + '"]', sw); if (r) { r.checked = true; paint(); } }); });
  // 사진을 넘길 때도 미리보기 표시를 맞춘다 (사진 바꾸기는 shop.js)
  $$(".gal__thumbs button").forEach(function (b) { b.addEventListener("click", function () { setTimeout(function () { var n = $("[data-cnote]"), c = curColor(); if (n) n.hidden = !(c && c.k !== "w9600" && b.hasAttribute("data-cbase")); }, 0); }); });

  // 사진 칸의 위아래 빈 곳을 그 사진의 가장자리 색으로 (data-e="위,아래", 밝은 첫 사진은 없음 → day.css 의 돌색)
  $$(".gal__thumbs button").forEach(function (b) { b.addEventListener("click", function () { var f = $(".gal__main"), e = (b.getAttribute("data-e") || "").split(","); if (!f) return; ["--et", "--eb"].forEach(function (k, i) { if (e[i]) f.style.setProperty(k, e[i]); else f.style.removeProperty(k); }); }); });

  // ── 움직임: 숫자 세기, 장바구니 통통, 스크롤 등장(animation-timeline 을 모르는 브라우저) ──
  var calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!calm && "IntersectionObserver" in window) {
    var cu = new IntersectionObserver(function (es) { es.forEach(function (e) { if (!e.isIntersecting) return; cu.unobserve(e.target); var el = e.target, to = +el.getAttribute("data-cu"), t0 = performance.now();
      (function step(t) { var k = Math.min(1, (t - t0) / 900), v = Math.round(to * (1 - Math.pow(1 - k, 3))); el.textContent = v.toLocaleString("ko-KR"); if (k < 1) requestAnimationFrame(step); })(t0); }); }, { threshold: 0.6 });
    $$("[data-cu]").forEach(function (el) { cu.observe(el); });
    if (!(window.CSS && CSS.supports && CSS.supports("animation-timeline: view()"))) {
      d.documentElement.classList.add("ax-io");
      var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("is-in"); io.unobserve(e.target); } }); }, { rootMargin: "0px 0px -8% 0px" });
      $$(".axb").forEach(function (el) { io.observe(el); });
    }
  }
  var cartN = $("[data-cart-n]"), cartA = $(".axh__cart");
  if (cartN && cartA && "MutationObserver" in window) { var n0 = cartN.textContent; new MutationObserver(function () { if (cartN.textContent !== n0) { n0 = cartN.textContent; cartA.classList.remove("is-bump"); void cartA.offsetWidth; cartA.classList.add("is-bump"); } }).observe(cartN, { childList: true, characterData: true, subtree: true }); }
  function ready(e) { DATA = (e && e.detail) || window.urShopData || null; paint(); }
  if (window.urShopData) ready(); else d.addEventListener("urshop:ready", ready);

  // ── 모바일: 구매 상자가 화면 밖이면 아래에 막대 ──
  // '바꾸기': 큰 사진과 색 고르는 칸이 함께 보이는 곳으로
  $$("[data-tosw]").forEach(function (b) {
    b.addEventListener("click", function () {
      var g = $("[data-gal]"), r = $("input:checked", sw);
      if (g) window.scrollTo({ top: g.getBoundingClientRect().top + window.scrollY - 120, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      if (r) r.focus({ preventScroll: true });
    });
  });
  function vszOn(v) { $$("[data-vsz]:not([data-vsz=phone])").forEach(function (x) { x.setAttribute("aria-pressed", x.getAttribute("data-vsz") === String(v) ? "true" : "false"); }); }
  $$("[data-sz]").forEach(function (b) { b.addEventListener("click", function () { setTimeout(paint, 0); var L = +b.getAttribute("data-len"); if (viewer && L) viewer.len(L, b.getAttribute("data-sz") === "140"); vszOn(b.getAttribute("data-sz")); }); });
  // 출시 알림 칸은 제목과 단추만 보이게 접어 둔다. 단추나 '출시 알림 받기' 링크를 누르면 펼쳐진다
  var folds = $$("form.nt").map(function (f) {
    var top = $(".nt__top", f), b = d.createElement("button"); if (!top) return null;
    b.type = "button"; b.className = "btn btn--main nt__open"; b.setAttribute("data-nko", "알림 신청하기"); b.setAttribute("data-nen", "Sign up"); b.textContent = f.getAttribute("lang") === "en" ? "Sign up" : "알림 신청하기"; top.insertAdjacentElement("afterend", b); f.classList.add("nt--fold");
    var open = function (foc) { f.classList.remove("nt--fold"); b.hidden = true; if (foc) { var i = $("input[name=contact]", f); if (i) i.focus({ preventScroll: true }); } };
    b.addEventListener("click", function () { open(true); }); return { f: f, open: open };
  }).filter(Boolean);
  function openFold() { folds.forEach(function (x) { if (!x.f.closest("[hidden]")) x.open(false); }); }
  d.addEventListener("click", function (e) { var a = e.target.closest && e.target.closest('a[href="#buy"], a[href="#notify"]'); if (a) openFold(); });
  if (location.hash === "#notify") openFold();
  // 접힌 칸(받침판, 사양) 안으로 가는 링크: 먼저 펼친다
  var unfold = function (h) { var e = h && h.length > 1 && document.getElementById(h.slice(1)), d = e && e.closest("details.axf"); if (d && !d.open) { d.open = true; e.scrollIntoView(); } };
  document.addEventListener("click", function (ev) { var l = ev.target.closest && ev.target.closest('a[href^="#"]'); if (l) unfold(l.getAttribute("href")); });
  unfold(location.hash);
  // 제품 영상: 화면에 들어오면 받아서 재생, 벗어나면 멈춤. 손님이 멈추면 다시 켜기 전까지 그대로. 움직임 줄이기 · 데이터 절약이면 누를 때만 재생
  $$("[data-axvid]").forEach(function (box) {
    var v = $("video", box), b = $("[data-axvid-b]", box), hold = reduce || !!(navigator.connection && navigator.connection.saveData);
    v.muted = true;
    var lab = function () { b.textContent = v.paused ? "재생" : "멈춤"; b.setAttribute("aria-label", v.paused ? "영상 재생" : "영상 멈춤"); };
    var play = function () { var q = v.play(); if (q && q.catch) q.catch(lab); };
    v.addEventListener("play", lab); v.addEventListener("pause", lab); lab();
    b.addEventListener("click", function () { hold = !v.paused; if (v.paused) play(); else v.pause(); });
    if ("IntersectionObserver" in window) new IntersectionObserver(function (es) { var on = es[es.length - 1].isIntersecting; if (!on) v.pause(); else if (!hold) play(); }, { threshold: .35 }).observe(box);
  });
  // 아득 첫 화면 영상: 화면이 다 뜬 뒤에, 너비에 맞는 파일 하나만 받는다. 느린 인터넷 · 데이터 절약 · 움직임 줄이기면 사진만(누르면 재생)
  $$("[data-hero]").forEach(function (box) {
    var v = $("video", box), b = $("[data-hero-b]", box), cn = navigator.connection || {}, hold = reduce || !!cn.saveData || /2g|3g/.test(cn.effectiveType || ""), seen = true, ready = false;
    v.muted = true; b.hidden = false;
    var lab = function () { b.textContent = v.paused ? "재생" : "멈춤"; b.setAttribute("aria-label", v.paused ? "첫 화면 영상 재생" : "첫 화면 영상 멈춤"); };
    var play = function () { if (!v.src) v.src = v.getAttribute(matchMedia("(max-width: 1000px)").matches ? "data-phone" : "data-pc"); var q = v.play(); if (q && q.catch) q.catch(lab); };
    var auto = function () { if (ready && seen && !hold && v.paused) play(); };
    v.addEventListener("playing", function () { box.classList.add("is-on"); }); v.addEventListener("play", lab); v.addEventListener("pause", lab); lab();
    b.addEventListener("click", function () { hold = !v.paused; if (v.paused) play(); else v.pause(); });
    if ("IntersectionObserver" in window) new IntersectionObserver(function (es) { seen = es[es.length - 1].isIntersecting; if (seen) auto(); else v.pause(); }, { threshold: .2 }).observe(box);
    var go = function () { setTimeout(function () { ready = true; auto(); }, 300); };
    if (d.readyState === "complete") go(); else window.addEventListener("load", go);
  });
  // 영상 모음: 영상 칸 하나를 카드 사이로 옮겨 가며 한 번에 하나만 재생. 끝나면 화면에 보이는 다음 카드로
  $$("[data-reel]").forEach(function (ul) {
    var sec = ul.closest("section"), b = $("[data-reel-b]", sec), C = $$(".axreel__v", ul), v = d.createElement("video"), at = -1, seen = false, tm = 0;
    var hold = reduce || !!(navigator.connection && navigator.connection.saveData);
    v.muted = true; v.playsInline = true; v.setAttribute("playsinline", ""); v.setAttribute("aria-hidden", "true"); v.tabIndex = -1; b.hidden = false;
    var lab = function () { b.textContent = hold ? "재생" : "멈춤"; b.setAttribute("aria-label", hold ? "영상 모음 재생" : "영상 모음 멈춤"); };
    var vis = function () { var r = ul.getBoundingClientRect(), L = []; C.forEach(function (c, i) { var q = c.getBoundingClientRect(); if (q.left >= Math.max(0, r.left) - 12 && q.right <= Math.min(innerWidth, r.right) + 12) L.push(i); }); return L; };
    var show = function (i) { if (i !== at) { at = i; v.classList.remove("is-on"); C[i].appendChild(v); v.src = C[i].getAttribute("data-src"); } var q = v.play(); if (q && q.catch) q.catch(function () {}); };
    var tick = function () { if (!seen || hold) { v.pause(); return; } var L = vis(); if (L.length) show(L.indexOf(at) < 0 ? L[0] : at); };
    v.addEventListener("playing", function () { v.classList.add("is-on"); });
    v.addEventListener("ended", function () { var L = vis(); if (!L.length || hold || !seen) return; var n = L[(L.indexOf(at) + 1) % L.length]; if (n === at) v.currentTime = 0; show(n); });
    b.addEventListener("click", function () { hold = !hold; lab(); tick(); }); lab();
    ul.addEventListener("scroll", function () { clearTimeout(tm); tm = setTimeout(tick, 180); }, { passive: true });
    [["[data-reel-p]", -1], ["[data-reel-n]", 1]].forEach(function (x) { $(x[0], sec).addEventListener("click", function () { ul.scrollBy({ left: x[1] * Math.max(C[0].offsetWidth, ul.clientWidth * .8), behavior: reduce ? "auto" : "smooth" }); }); });
    if ("IntersectionObserver" in window) new IntersectionObserver(function (es) { seen = es[es.length - 1].isIntersecting; tick(); }, { threshold: .4 }).observe(ul);
  });
  // 뷰어 바로 위 크기 단추: 100% 와 140% 는 구매 상자와 함께 바뀐다
  var von = $('[data-vsz][aria-pressed="true"]'), vlast = von ? von.getAttribute("data-vsz") : "100";
  $$("[data-vsz]").forEach(function (b) { b.addEventListener("click", function () {
    var v = b.getAttribute("data-vsz"); if (!viewer) return;
    var pb = $('[data-vsz="phone"]'), ph = function (on) { viewer.cmp(on); if (pb) pb.setAttribute("aria-pressed", on ? "true" : "false"); };
    if (v === "phone") { var on = b.getAttribute("aria-pressed") !== "true"; if (on && $('[data-vsz="real"][aria-pressed="true"]')) $('[data-vsz="' + vlast + '"]').click(); ph(on); return; } // 휴대폰과 비교: 크기 단추와 따로 켜고 끈다
    if (v === "real") ph(false); else vlast = v;
    if (v === "real") { viewer.real(+b.getAttribute("data-n") || 0, +b.getAttribute("data-realmm") || 0, b.getAttribute("data-lbl")); vszOn(v); return; }
    var s = $('[data-sz="' + v + '"]'); if (s) s.click(); else { viewer.len(+b.getAttribute("data-len"), v === "140"); vszOn(v); } }); });

  // ── 쇼핑몰 첫 화면 ──
  // 배너 넘기기: 관리자 배너가 나중에 앞에 붙을 수 있어 슬라이드 목록은 그때그때 다시 센다
  var tr = $("[data-slides]"), slidesReset = null;
  if (tr) {
    var dots = $("[data-dots]"), cur = 0, tm = 0;
    var sl = function () { return $$(".hslide", tr); };
    var mark = function () { $$("button", dots).forEach(function (b, k) { b.setAttribute("aria-current", k === cur ? "true" : "false"); }); };
    var go = function (i, user) { var L = sl(); if (!L.length) return; cur = (i + L.length) % L.length; tr.scrollTo({ left: L[cur].offsetLeft - tr.offsetLeft, behavior: reduce ? "auto" : "smooth" }); mark(); if (user) clearInterval(tm); };
    var stop = function () { clearInterval(tm); };
    var auto = function () { stop(); if (!reduce && sl().length > 1) tm = setInterval(function () { if (!d.hidden) go(cur + 1); }, 6000); };
    var makeDots = function () { dots.innerHTML = ""; sl().forEach(function (s, k) { var b = d.createElement("button"); b.type = "button"; b.setAttribute("aria-label", (k + 1) + "번째 배너"); b.onclick = function () { go(k, 1); }; dots.appendChild(b); }); mark(); };
    tr.addEventListener("scroll", function () { var w = tr.clientWidth || 1, k = Math.round(tr.scrollLeft / w); if (k !== cur) { cur = k; mark(); } }, { passive: true });
    tr.addEventListener("pointerdown", stop); tr.addEventListener("focusin", stop); tr.addEventListener("mouseenter", stop); // 읽는 중에는 저절로 넘기지 않는다
    makeDots(); auto();
    slidesReset = function () { cur = 0; tr.scrollLeft = 0; makeDots(); auto(); };
  }
  // 카드 원본: '지금 구매할 수 있어요' 목록에 모든 상품 카드가 있다 (shop.js 가 가격을 채움). 다른 칸은 여기서 복사해 쓴다.
  var hs = $("[data-home-sale]"), POOL = hs ? $$("li[data-sku]", hs) : [], P = {};
  var okX = function (x) { return x && x.on && x.price > 0 && (x.stock == null || x.stock > 0 || !!x.mto); }; // shop.js 의 onSale 과 같음
  var priceOf = function (li) { var v = [P[li.getAttribute("data-sku")], P[li.getAttribute("data-alt")]].filter(okX).map(function (x) { return x.price; }); return v.length ? Math.min.apply(Math, v) : 0; };
  var onLi = function (li) { return priceOf(li) > 0; };
  var bySku = function (s) { return POOL.filter(function (li) { return li.getAttribute("data-sku") === s || li.getAttribute("data-alt") === s; })[0]; };
  var clone = function (li) { var c = li.cloneNode(true); c.hidden = false; $$("img", c).forEach(function (im) { im.loading = "lazy"; }); return c; };
  var safeUrl = function (u) { return typeof u === "string" && u.length < 600 && (/^\/(?!\/)[^\s"'<>\\]*$/.test(u) || /^https:\/\/[^\s"'<>\\]+$/.test(u)); };

  function banners(B) { // 관리자 배너 (shop:banner, 켠 것만) → 기본 배너 앞에 붙인다. 글자는 textContent 로만 넣는다
    if (!tr || !Array.isArray(B) || !B.length) return;
    var first = tr.firstElementChild, n = 0;
    B.slice(0, 8).forEach(function (b) {
      if (!b || !b.t || (b.href && !safeUrl(b.href)) || (b.img && !safeUrl(b.img))) return;
      var a = d.createElement("a"); a.className = "hslide hslide--bn" + (b.img ? "" : " hslide--plain"); a.href = b.href || "/shop/";
      if (b.img) { var im = d.createElement("img"); im.src = b.img; im.alt = ""; im.decoding = "async"; if (n) im.loading = "lazy"; a.appendChild(im); }
      var tx = d.createElement("div"); tx.className = "hslide__txt";
      var h = d.createElement("h2"); h.textContent = String(b.t).slice(0, 40); tx.appendChild(h);
      if (b.s) { var sp = d.createElement("p"); sp.className = "hslide__s"; sp.textContent = String(b.s).slice(0, 80); tx.appendChild(sp); }
      var bt = d.createElement("span"); bt.className = "axbtn"; bt.textContent = "자세히 보기"; tx.appendChild(bt);
      a.appendChild(tx); tr.insertBefore(a, first); n++;
    });
    if (n && slidesReset) slidesReset();
  }
  function best(B) { // 베스트: 최근 30일 결제 수량 + 후기 수 (서버 shop:home) — 판매 중인 것만, 8개까지. 자료가 없으면 칸을 숨긴 채 둔다
    var sec = $("[data-home-best]"); if (!sec || !B) return;
    var R = POOL.filter(onLi).map(function (li) { return [li, (+B[li.getAttribute("data-sku")] || 0) + (+B[li.getAttribute("data-alt")] || 0)]; })
      .filter(function (x) { return x[1] > 0; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 8);
    if (!R.length) return;
    var ol = $("ol", sec); ol.innerHTML = "";
    R.forEach(function (x, i) { var c = clone(x[0]), f = $(".hc__pic", c), r = d.createElement("span"); r.className = "hc__rank"; r.textContent = i + 1; r.setAttribute("aria-label", (i + 1) + "위"); if (f) f.appendChild(r); ol.appendChild(c); });
    sec.hidden = false;
  }
  function gift() { // 선물 추천: 쓰임새(data-g, build-shop.mjs 의 GIFT) × 가격대(지금 가격)
    var sec = $("[data-home-gift]"); if (!sec) return;
    var on = POOL.filter(onLi); if (!on.length) return;
    var gp = "", gb = "", ul = $("ul.hgrid", sec), note = $("[data-gnote]", sec);
    var band = function (v) { return v <= 30000 ? "lo" : v <= 60000 ? "mid" : "hi"; };
    var hasG = function (li, g) { return !g || (" " + (li.getAttribute("data-g") || "") + " ").indexOf(" " + g + " ") >= 0; };
    var fit = function (li, g, b) { return hasG(li, g) && (!b || band(priceOf(li)) === b); };
    $$("[data-gp]", sec).forEach(function (c) { var g = c.getAttribute("data-gp"); c.hidden = !!g && !on.some(function (li) { return hasG(li, g); }); }); // 고를 게 없는 칩은 숨김
    $$("[data-gb]", sec).forEach(function (c) { var b = c.getAttribute("data-gb"); c.hidden = !!b && !on.some(function (li) { return fit(li, "", b); }); });
    function draw() {
      var L = on.filter(function (li) { return fit(li, gp, gb); }), t = gp && $('template[data-gd="' + gp + '"]', sec);
      ul.innerHTML = ""; L.slice(0, 12).forEach(function (li) { ul.appendChild(clone(li)); });
      note.textContent = (t ? t.content.textContent + " " : "") + (L.length ? "" : "고른 조건에 맞는 상품이 아직 없어요. 다른 조건을 골라 보세요.");
    }
    sec.addEventListener("click", function (e) {
      var c = e.target.closest("[data-gp],[data-gb]"); if (!c) return;
      var k = c.hasAttribute("data-gp") ? "data-gp" : "data-gb";
      $$("[" + k + "]", sec).forEach(function (x) { x.setAttribute("aria-pressed", x === c ? "true" : "false"); });
      if (k === "data-gp") gp = c.getAttribute(k); else gb = c.getAttribute(k);
      draw();
    });
    var g0 = $$("[data-gp]", sec).filter(function (c) { return c.getAttribute("data-gp") && !c.hidden; })[0]; // 처음에는 첫 쓰임새를 골라 둔다 ('지금 구매' 목록과 겹치지 않게)
    if (g0) { gp = g0.getAttribute("data-gp"); $$("[data-gp]", sec).forEach(function (x) { x.setAttribute("aria-pressed", x === g0 ? "true" : "false"); }); }
    draw(); sec.hidden = false;
  }
  function reviews(R) { // 손님 후기 띠: 별점 4 이상 · 글 있는 것 (서버가 이름을 가리고 글을 줄여 보냄)
    var sec = $("[data-home-rv]"); if (!sec || !Array.isArray(R)) return;
    var ul = $("ul", sec), n = 0;
    R.slice(0, 12).forEach(function (r) {
      if (!r || !r.t || !(r.s >= 4)) return;
      var src = bySku(r.sku), li = d.createElement("li"); li.className = "hrv__i";
      var ph = (r.ph && /^\/api\/shop\/rphoto\?id=[\w-]+$/.test(r.ph)) ? r.ph : src && $("img", src) ? $("img", src).getAttribute("src") : "";
      if (ph) { var fg = d.createElement("figure"); fg.className = "hrv__pic"; var im = d.createElement("img"); im.src = ph; im.alt = r.ph ? "손님이 올린 사진" : ""; im.loading = "lazy"; im.decoding = "async"; fg.appendChild(im); li.appendChild(fg); }
      var st = d.createElement("p"); st.className = "hrv__s"; st.textContent = "★★★★★".slice(0, Math.round(r.s)); st.setAttribute("aria-label", "별점 " + Math.round(r.s) + "점"); li.appendChild(st);
      var tx = d.createElement("p"); tx.className = "hrv__t"; tx.textContent = r.t; li.appendChild(tx);
      var ft = d.createElement("p"); ft.className = "hrv__by"; ft.appendChild(d.createTextNode((r.n || "구매자") + (src ? ", " : "")));
      if (src) { var a = d.createElement("a"), s0 = $("a", src); a.href = s0.getAttribute("href"); a.textContent = $("h3", src).textContent; ft.appendChild(a); }
      li.appendChild(ft); ul.appendChild(li); n++;
    });
    sec.hidden = !n;
  }
  function soonAndTabs() { // 브랜드마다 대표 몇 점: 판매 중인 것을 앞으로
    $$(".htab .hgrid").forEach(function (ul) {
      var L = $$("li[data-sku]", ul), on = L.filter(onLi);
      on.concat(L.filter(function (li) { return !onLi(li); })).forEach(function (li) { ul.appendChild(li); });
    });
  }
  var homeDone = false;
  function home(e) {
    if (homeDone) return; homeDone = true;
    var D = (e && e.detail) || window.urShopData || {}; P = D.p || {};
    var n = 0; POOL.forEach(function (li) { var on = onLi(li); li.hidden = !on; if (on) n++; }); hs.hidden = !n;
    try { banners(D.banners); } catch (x) {}
    try { best(D.best); } catch (x) {}
    try { gift(); } catch (x) {}
    try { reviews(D.rvs); } catch (x) {}
    try { soonAndTabs(); } catch (x) {}
    if (searchRun) searchRun();
  }

  // ── 상품 검색 (첫 화면): /shop/search.json + 카드 이름 — 한글 초성(ㅌㄹㄴ)으로도 찾는다 ──
  var sf = $("[data-search]"), searchRun = null;
  if (sf) {
    var qi = $("#hq", sf), res = $("[data-search-res]"), msg = $("#hq-msg"), IDX = null, st = 0;
    var CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
    var norm = function (s) { return String(s || "").toLowerCase().replace(/[\s·・\-_(),.%]/g, "").replace(/사우르스|싸우루스|싸우르스/g, "사우루스"); }; // 자주 틀리는 표기를 하나로
    var cho = function (s) { return s.replace(/[가-힣]/g, function (c) { return CHO.charAt(Math.floor((c.charCodeAt(0) - 44032) / 588)); }); };
    var load = function () { return IDX ? Promise.resolve(IDX) : fetch("/shop/search.json").then(function (r) { return r.json(); }).catch(function () { return []; }).then(function (L) {
      var seen = {};
      IDX = (Array.isArray(L) ? L : []).map(function (x) { var li = bySku(x.s); if (!li || seen[x.s]) return null; seen[x.s] = 1; var nm = norm($("h3", li).textContent), t = nm + norm(x.k); return { li: li, n: nm, t: t, c: cho(t) }; }).filter(Boolean);
      if (!IDX.length) IDX = POOL.map(function (li) { var nm = norm($("h3", li).textContent); return { li: li, n: nm, t: nm, c: cho(nm) }; }); // 목록 파일이 없으면 카드 이름만으로
      return IDX; }); };
    var show = function (q) {
      var raw = String(q || "").trim().slice(0, 40), words = raw.replace(/\s+(?=[사싸]우[루르]스)/g, "").split(/\s+/).map(norm).filter(Boolean);
      if (!words.length) { res.hidden = true; res.innerHTML = ""; msg.textContent = ""; return; }
      load().then(function (I) {
        var hits = I.map(function (x) {
          var ok = words.every(function (w) { return x.t.indexOf(w) >= 0 || (/^[ㄱ-ㅎ]+$/.test(w) && x.c.indexOf(w) >= 0); });
          return ok ? [x, (x.n.indexOf(words[0]) === 0 ? 3 : x.n.indexOf(words[0]) >= 0 ? 2 : 1) + (onLi(x.li) ? 1 : 0)] : null;
        }).filter(Boolean).sort(function (a, b) { return b[1] - a[1]; });
        res.innerHTML = ""; hits.slice(0, 24).forEach(function (h) { res.appendChild(clone(h[0].li)); });
        res.hidden = !hits.length;
        msg.textContent = hits.length ? "‘" + raw + "’ 검색 결과 " + hits.length + "개" + (hits.length > 24 ? " (앞의 24개)" : "") : "‘" + raw + "’에 맞는 상품이 없어요. 공룡 이름이나 ‘조명’, ‘청자’처럼 찾아 보세요.";
      });
    };
    searchRun = function () { if (qi.value.trim()) show(qi.value); };
    qi.addEventListener("input", function () { clearTimeout(st); st = setTimeout(function () { show(qi.value); }, 160); });
    qi.addEventListener("keydown", function (e) { if (e.key === "Escape" && qi.value) { e.preventDefault(); qi.value = ""; show(""); } });
    sf.addEventListener("submit", function (e) { e.preventDefault(); clearTimeout(st); show(qi.value); try { history.replaceState(null, "", qi.value.trim() ? "?q=" + encodeURIComponent(qi.value.trim()) + "#search" : location.pathname); } catch (x) {} });
    var q0 = new URLSearchParams(location.search).get("q");
    if (q0) { qi.value = q0.slice(0, 40); show(q0); }
    // 돋보기: 누르는 그 순간 칸을 열고 바로 글자를 칠 수 있게 (휴대폰은 누른 순간에 초점을 줘야 자판이 뜬다)
    var sec = sf.closest(".hsearch"), openQ = function () { sec.classList.add("is-open"); qi.focus(); };
    if (location.hash === "#search" && !q0) openQ();
    $$("a.axh__q").forEach(function (a) { a.addEventListener("click", function (e) { e.preventDefault(); openQ(); sec.scrollIntoView(); }); });
  }
  // 검색칸이 없는 화면: 돋보기를 누르면 머리 바로 아래에 검색칸을 연다. 찾으면 첫 화면의 결과로 간다
  if (!sf) $$("a.axh__q").forEach(function (a) {
    var bar = null, hd = a.closest(".axh"); if (!hd) return; a.setAttribute("aria-expanded", "false");
    var set = function (on) { bar.hidden = !on; a.setAttribute("aria-expanded", on ? "true" : "false"); if (on) $("input", bar).focus(); };
    a.addEventListener("click", function (e) {
      e.preventDefault();
      if (!bar) {
        bar = d.createElement("form"); bar.className = "axq"; bar.setAttribute("role", "search"); bar.hidden = true;
        bar.innerHTML = '<div class="axw"><input type="search" name="q" aria-label="상품 검색" placeholder="공룡 이름, 무늬, 브랜드로 찾기" autocomplete="off" enterkeyhint="search" maxlength="40"><button type="submit">검색</button></div>';
        hd.appendChild(bar);
        bar.addEventListener("submit", function (ev) { ev.preventDefault(); var v = $("input", bar).value.trim(); if (v) location.href = a.getAttribute("href").split("#")[0] + "?q=" + encodeURIComponent(v) + "#search"; });
        bar.addEventListener("keydown", function (ev) { if (ev.key === "Escape") { set(false); a.focus(); } });
      }
      set(bar.hidden);
    });
  });
  if (hs) { if (window.urShopData) home(); else d.addEventListener("urshop:ready", home); }

  // ── 3D 보기 ──
  var box = $("[data-ax3d]");
  if (box && box.getAttribute("data-model")) viewer = make3d(box);
  function make3d(box) {
    var cv = $("canvas", box), gl = cv && cv.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: false });
    var fb = function () { box.classList.add("is-fb"); var sec = box.closest("section"); if (sec) $$("[data-fbt]", sec).forEach(function (e) { e.textContent = e.getAttribute("data-fbt"); }); };
    if (!gl) { fb(); return null; }
    var sh = function (t, s) { var o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
    var prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, "#version 300 es\n" +
      "in vec3 aP; in vec3 aN; in float aL; uniform mat4 uVP, uW; out vec3 vN; out vec3 vW; out vec3 vO; out float vL;\n" +
      "void main(){ vec4 w = uW * vec4(aP, 1.0); vN = mat3(uW) * aN; vW = w.xyz; vO = aP; vL = aL; gl_Position = uVP * w; }"));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, "#version 300 es\nprecision highp float;\n" +
      "in vec3 vN; in vec3 vW; in vec3 vO; in float vL; out vec4 o; uniform vec3 uBone, uEye; uniform float uAlpha, uS; uniform int uPass, uFossil, uHide;\n" +
      "bool is(float a){ return abs(vL - a) < .5; }\n" +
      "float h(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }\n" +
      "float nz(vec3 p){ vec3 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }\n" +
      "void main(){\n" +
      " if (is(20.)) { float r = length(vO.xz); if (r > 1.) discard; o = vec4(0., 0., 0., .55 * pow(1. - r, 1.6)); return; }\n" +
      " bool bone = vL < 3.5; if (uHide == 1 && !bone) discard; if (uPass == 1 && !bone) discard; if (uPass == 0 && bone && uAlpha < .99) discard;\n" +
      " vec3 n = normalize(is(5.) ? cross(dFdx(vW), dFdy(vW)) : vN); vec3 V = normalize(uEye - vW); if (dot(n, V) < 0.) n = -n;\n" +
      " vec3 base = uBone; float gloss = .22, shin = 28.;\n" +
      " if (bone && uFossil == 1) { float m = nz(vO * .09) * .6 + nz(vO * .35) * .4; base = mix(vec3(.25,.15,.08), vec3(.62,.45,.28), m); }\n" +
      " if (is(4.)) { base = vec3(.74,.76,.80); gloss = .9; shin = 60.; }\n" +
      " else if (is(6.)) { base = vec3(.46,.48,.52); gloss = .15; }\n" +
      " else if (is(5.)) { base = vec3(.09,.09,.10); gloss = .12; }\n" +
      " else if (is(9.)) { base = vec3(.16,.16,.17); gloss = .5; shin = 40.; }\n" +
      " else if (is(10.)) { base = vec3(.02,.02,.03); gloss = 1.2; shin = 90.; }\n" +
      " vec3 L1 = normalize(vec3(.45, .8, .55)), L2 = normalize(vec3(-.6, .3, -.4)); L1.xz *= uS; L2.xz *= uS;\n" +
      " float df = max(dot(n, L1), 0.), fl = max(dot(n, L2), 0.), hemi = .5 + .5 * n.y;\n" +
      " float sp = pow(max(dot(n, normalize(L1 + V)), 0.), shin) * gloss, rim = pow(1. - max(dot(n, V), 0.), 3.) * .25;\n" +
      " vec3 c = base * (.20 + .18 * hemi + .70 * df + .18 * fl) + sp + rim * vec3(.9,.92,1.);\n" +
      " if (bone && uPass == 1) { o = vec4(c + .08, uAlpha + rim * .6); return; }\n" +
      " o = vec4(c, 1.); }"));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { fb(); return null; }
    gl.useProgram(prog); gl.clearColor(0, 0, 0, 0);
    var U = {}, u = function (n) { return U[n] || (U[n] = gl.getUniformLocation(prog, n)); };
    var aP = gl.getAttribLocation(prog, "aP"), aN = gl.getAttribLocation(prog, "aN"), aL = gl.getAttribLocation(prog, "aL");
    function vao(pos, nrm, lab, idx) {
      var v = gl.createVertexArray(); gl.bindVertexArray(v);
      [[aP, pos, 3], [aN, nrm, 3], [aL, lab, 1]].forEach(function (a) { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, a[1], gl.STATIC_DRAW); gl.enableVertexAttribArray(a[0]); gl.vertexAttribPointer(a[0], a[2], gl.FLOAT, false, 0, 0); });
      if (idx) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); }
      return v;
    }
    // 모형: 사이트의 보기 전용 모형 형식 (점 개수 · 삼각형 개수 · 최솟값 · 눈금 + uint16 좌표 · 점마다 부위 번호 · uint16 삼각형)
    var M = null, P = null, F = null, H = null, len0 = +box.getAttribute("data-len") || 0, bigOn = box.hasAttribute("data-big"), cur = "", RM = null, kC = 0, kT = 0, cmp = false;
    function build(buf) {
      var h = new DataView(buf), n = h.getUint32(0, true), m = h.getUint32(4, true), f = function (i) { return h.getFloat32(8 + i * 4, true); };
      var q = new Uint16Array(buf, 32, n * 3), lab8 = new Uint8Array(buf, 32 + n * 6, n), idx = new Uint16Array(buf, 32 + n * 7 + (n % 2), m * 3);
      var mn = [f(0), f(1), f(2)], sc = [f(3), f(4), f(5)], pos = new Float32Array(n * 3), lab = new Float32Array(n);
      for (var i = 0; i < n; i++) { for (var k = 0; k < 3; k++) pos[i * 3 + k] = (q[i * 3 + k] * sc[k] + mn[k]) * 10; lab[i] = lab8[i]; }
      var nrm = new Float32Array(n * 3);
      for (i = 0; i < m; i++) { var a = idx[i * 3] * 3, b = idx[i * 3 + 1] * 3, c = idx[i * 3 + 2] * 3;
        var ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2], vx = pos[c] - pos[a], vy = pos[c + 1] - pos[a + 1], vz = pos[c + 2] - pos[a + 2];
        var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        [a, b, c].forEach(function (j) { nrm[j] += nx; nrm[j + 1] += ny; nrm[j + 2] += nz; }); }
      for (i = 0; i < n * 3; i += 3) { var L = Math.hypot(nrm[i], nrm[i + 1], nrm[i + 2]) || 1; nrm[i] /= L; nrm[i + 1] /= L; nrm[i + 2] /= L; }
      var lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], blo = 1e9;
      for (i = 0; i < n; i++) if (lab[i] < 3.5) blo = Math.min(blo, pos[i * 3 + 1]);
      for (i = 0; i < n * 3; i += 3) for (k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pos[i + k]); hi[k] = Math.max(hi[k], pos[i + k]); }
      M = { v: vao(pos, nrm, lab, idx), count: m * 3, lo: lo, hi: hi, native: Math.max(hi[0] - lo[0], hi[2] - lo[2]), blo: blo < 1e9 ? blo : lo[1] };
      // 머리 방향: 파일마다 +z 또는 -z. 머리(0)가 없으면 꼬리(3)의 반대쪽. 처음 모습은 늘 머리가 왼쪽
      var zs = [0, 0], zn = [0, 0], blz = [1e9, -1e9];
      for (i = 0; i < n; i++) { if (lab[i] < 3.5) { blz[0] = Math.min(blz[0], pos[i * 3 + 2]); blz[1] = Math.max(blz[1], pos[i * 3 + 2]); } k = lab8[i] === 0 ? 0 : lab8[i] === 3 ? 1 : -1; if (k >= 0) { zs[k] += pos[i * 3 + 2]; zn[k]++; } }
      var mid = (blz[0] + blz[1]) / 2; M.dir = zn[0] ? (zs[0] / zn[0] >= mid ? 1 : -1) : zn[1] ? (zs[1] / zn[1] >= mid ? -1 : 1) : 1;
      yaw = Y0 = M.dir * (Math.PI / 2 - TURN);
      // 화면에 맞출 때 쓰는 점: 고르게 뽑은 점 + 26방향 끝점
      var pick = function (from, to) { var o = [], all = []; for (var i = 0; i < n; i++) if (lab[i] >= from && lab[i] < to) all.push(i); if (!all.length) return o;
        var add = function (i) { o.push([pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]]); }, st = Math.max(1, Math.floor(all.length / 500)); for (i = 0; i < all.length; i += st) add(all[i]);
        for (var a = -1; a < 2; a++) for (var b = -1; b < 2; b++) for (var c = -1; c < 2; c++) if (a || b || c) { var best = -1e9, bi = 0; all.forEach(function (i) { var v = a * pos[i * 3] + b * pos[i * 3 + 1] + c * pos[i * 3 + 2]; if (v > best) { best = v; bi = i; } }); add(bi); }
        return o; };
      M.bone = pick(0, 3.5); M.base = pick(3.5, 6);
      F = vao(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]), new Float32Array(12), new Float32Array([20, 20, 20, 20]), new Uint16Array([0, 1, 2, 0, 2, 3]));
      phone(); person();
    }
    // 사람 170 cm (실제 크기 볼 때 휴대폰 대신) — 둥근 기둥 몇 개로 만든 단순한 모습
    function person() {
      var pos = [], nrm = [], lab = [], S = 14;
      function cyl(cx, cz, r0, r1, y0, y1) { for (var i = 0; i < S; i++) { var a = i / S * 2 * Math.PI, b = (i + 1) / S * 2 * Math.PI, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b);
        var q = [[cx + r0 * ca, y0, cz + r0 * sa], [cx + r0 * cb, y0, cz + r0 * sb], [cx + r1 * cb, y1, cz + r1 * sb], [cx + r1 * ca, y1, cz + r1 * sa]], na = [ca, 0, sa], nb = [cb, 0, sb];
        [[0, 1, 2], [0, 2, 3]].forEach(function (t) { t.forEach(function (j) { pos.push.apply(pos, q[j]); nrm.push.apply(nrm, j === 0 || j === 3 ? na : nb); lab.push(6); }); });
        [[y0, r0, -1], [y1, r1, 1]].forEach(function (c) { [[cx, c[0], cz], [cx + c[1] * ca, c[0], cz + c[1] * sa], [cx + c[1] * cb, c[0], cz + c[1] * sb]].forEach(function (v) { pos.push.apply(pos, v); nrm.push(0, c[2], 0); lab.push(6); }); }); } }
      cyl(-70, 0, 62, 56, 0, 820); cyl(70, 0, 62, 56, 0, 820); // 다리
      cyl(0, 0, 150, 185, 800, 1430); // 몸
      cyl(-215, 0, 42, 48, 840, 1400); cyl(215, 0, 42, 48, 840, 1400); // 팔
      cyl(0, 0, 50, 50, 1420, 1480); // 목
      for (var k = 0; k < 8; k++) { var t0 = k / 8 * Math.PI, t1 = (k + 1) / 8 * Math.PI; cyl(0, 0, Math.sin(t0) * 105, Math.sin(t1) * 105, 1480 + (1 - Math.cos(t0)) * 110, 1480 + (1 - Math.cos(t1)) * 110); } // 머리
      H = { v: vao(new Float32Array(pos), new Float32Array(nrm), new Float32Array(lab)), count: pos.length / 3 };
    }
    // 휴대폰 71.5 × 146.6 × 7.8 mm (둥근 모서리) — 모형 끝 옆에 세워 둔다. 화면이 보는 쪽(+x)을 향한다
    function phone() {
      var W = 71.5, H = 146.6, T = 7.8, R = 10, S = 6, ring = [];
      [[W / 2 - R, H - R, 0], [-W / 2 + R, H - R, 90], [-W / 2 + R, R, 180], [W / 2 - R, R, 270]].forEach(function (c) { for (var i = 0; i <= S; i++) { var t = (c[2] + 90 * i / S) * Math.PI / 180; ring.push([c[0] + R * Math.cos(t), c[1] + R * Math.sin(t)]); } });
      var pos = [], nrm = [], lab = [];
      function tri(p, nn, l) { p.forEach(function (v) { pos.push(v[0], v[1], v[2]); nrm.push(nn[0], nn[1], nn[2]); lab.push(l); }); }
      var N = ring.length, x1 = T / 2, x0 = -T / 2;
      for (var i = 0; i < N; i++) { var a = ring[i], b = ring[(i + 1) % N], nz = [0, (a[1] + b[1]) / 2 - H / 2, (a[0] + b[0]) / 2], L = Math.hypot(nz[1], nz[2]) || 1, sn = [0, nz[1] / L, nz[2] / L];
        tri([[x1, H / 2, 0], [x1, a[1], a[0]], [x1, b[1], b[0]]], [1, 0, 0], 9); tri([[x0, H / 2, 0], [x0, b[1], b[0]], [x0, a[1], a[0]]], [-1, 0, 0], 9);
        tri([[x0, a[1], a[0]], [x1, a[1], a[0]], [x1, b[1], b[0]]], sn, 9); tri([[x0, a[1], a[0]], [x1, b[1], b[0]], [x0, b[1], b[0]]], sn, 9);
        var k = 0.9, ia = [a[0] * k, H / 2 + (a[1] - H / 2) * 0.95], ib = [b[0] * k, H / 2 + (b[1] - H / 2) * 0.95]; // 화면
        tri([[x1 + .05, H / 2, 0], [x1 + .05, ia[1], ia[0]], [x1 + .05, ib[1], ib[0]]], [1, 0, 0], 10); }
      P = { v: vao(new Float32Array(pos), new Float32Array(nrm), new Float32Array(lab)), count: pos.length / 3 };
    }
    // 카메라
    // 처음 보이는 모습: 모든 모형이 머리 왼쪽 옆모습에서 머리 쪽으로 TURN 만큼 돌린 각도. 한 바퀴 돌지 않고 SWAY 만큼만 천천히 좌우로 움직인다
    var TURN = 0.35, SWAY = 0.26, FOV = 0.62, Y0 = 1.2, swT = 0, yaw = 1.2, pitch = 0.14, zoom = 1, drag = null, pts = {}, pinch = 0, idle = 0, seen = false, raf = 0, last = 0, cam = null, goal = null, gKey = "";
    var col = [0.93, 0.92, 0.9], want = col.slice(), alpha = 1, alphaW = 1, fossil = 0;
    function hex(h) { return [1, 3, 5].map(function (i) { return parseInt(h.substr(i, 2), 16) / 255; }); }
    function kOf() { // 목표 배율: 키트 크기, 또는 실제 동물 크기
      var base = len0 && M.native ? len0 / M.native : 1;
      if (!RM) return base; return RM.n ? base * RM.n : RM.mm && M.native ? RM.mm / M.native : base;
    }
    function scene() { // 모형 크기(mm)를 정하고, 휴대폰(또는 사람) 자리, 바닥, 카메라 거리를 정한다
      var k = kC || kOf(), lo = M.lo.map(function (v) { return v * k; }), hi = M.hi.map(function (v) { return v * k; });
      var big = !!RM; if (big) lo[1] = M.blo * k;
      var ext = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]], along = ext[2] >= ext[0] ? 2 : 0;
      var fw = big ? 260 : 40, fh = big ? 1700 : 146.6, gap = big ? Math.max(300, Math.max(ext[0], ext[2]) * 0.04) : 50;
      var ph = along === 2 ? [(lo[0] + hi[0]) / 2, lo[1], M.dir > 0 ? hi[2] + gap + fw : lo[2] - gap - fw] : [hi[0] + gap + fw, lo[1], (lo[2] + hi[2]) / 2];
      var cx = (lo[0] + hi[0]) / 2, cz = (lo[2] + hi[2]) / 2;
      return { k: k, lo: lo, hi: hi, ph: ph, along: along, big: big, fw: fw, fh: fh, c: [cx, (lo[1] + hi[1]) / 2, cz], floor: [cx, cz, Math.max(Math.hypot(ext[0], ext[2]) / 2 * 1.15, ext[1] * 0.6)] };
    }
    // 카메라 자리: 골격과 받침판(비교할 때는 휴대폰, 사람까지)이 화면의 85%(가로) 또는 80%(세로)를 채우고, 좌우로 움직이는 동안에도 잘리지 않게
    function fitCam(as) {
      var S = SC, P0 = [], tf = Math.tan(FOV / 2), c = S.c.slice(), D = S.floor[2] * 4, sc = function (v) { P0.push([v[0] * S.k, v[1] * S.k, v[2] * S.k]); };
      M.bone.forEach(sc); if (!S.big) M.base.forEach(sc);
      if (S.big || cmp) [-1, 1].forEach(function (a) { [-1, 1].forEach(function (b) { [0, S.fh].forEach(function (y) { P0.push([S.ph[0] + (S.big ? a * 200 : a * 4), S.ph[1] + y, S.ph[2] + b * (S.big ? 200 : 36)]); }); }); });
      var ax = function (y) { var z = [Math.cos(PT) * Math.sin(y), Math.sin(PT), Math.cos(PT) * Math.cos(y)], L = Math.hypot(z[0], z[2]), x = [z[2] / L, 0, -z[0] / L]; return [x, [z[1] * x[2], z[2] * x[0] - z[0] * x[2], -z[1] * x[0]], z]; };
      var bb = function (A) { var o = [1e9, -1e9, 1e9, -1e9]; P0.forEach(function (p) { var r = [p[0] - c[0], p[1] - c[1], p[2] - c[2]], dt = function (v) { return r[0] * v[0] + r[1] * v[1] + r[2] * v[2]; }, d = Math.max(D * 0.05, D - dt(A[2])), X = dt(A[0]) / (d * tf * as), Y = dt(A[1]) / (d * tf);
        o[0] = Math.min(o[0], X); o[1] = Math.max(o[1], X); o[2] = Math.min(o[2], Y); o[3] = Math.max(o[3], Y); }); return o; };
      var A0 = ax(Y0), AS = [ax(Y0 - SWAY), ax(Y0 + SWAY)];
      for (var i = 0; i < 9; i++) {
        var b = bb(A0), e = b.slice(); AS.forEach(function (A) { var q = bb(A); e = [Math.min(e[0], q[0]), Math.max(e[1], q[1]), Math.min(e[2], q[2]), Math.max(e[3], q[3])]; });
        var mx = (e[0] + e[1]) / 2 * D * tf * as, my = ((e[2] + e[3]) / 2 + 0.01) * D * tf;
        for (var k = 0; k < 3; k++) c[k] += A0[0][k] * mx + A0[1][k] * my;
        D *= Math.max((b[1] - b[0]) / 1.7, (b[3] - b[2]) / 1.6, (e[1] - e[0]) / 1.86, (e[3] - e[2]) / 1.7);
      }
      return { c: c, D: D };
    }
    var PT = pitch;
    var SC = null;
    function mat(a, b) { var o = new Float32Array(16); for (var i = 0; i < 4; i++) for (var j = 0; j < 4; j++) { var s = 0; for (var k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; }
    function persp(fy, as, n, f) { var t = 1 / Math.tan(fy / 2); return new Float32Array([t / as, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]); }
    function look(e, c) { var z = [e[0] - c[0], e[1] - c[1], e[2] - c[2]], L = Math.hypot.apply(0, z); z = z.map(function (v) { return v / L; });
      var x = [z[2], 0, -z[0]], Lx = Math.hypot.apply(0, x) || 1; x = x.map(function (v) { return v / Lx; }); var y = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]];
      return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -(x[0] * e[0] + x[1] * e[1] + x[2] * e[2]), -(y[0] * e[0] + y[1] * e[1] + y[2] * e[2]), -(z[0] * e[0] + z[1] * e[1] + z[2] * e[2]), 1]); }
    function T(sx, tx, ty, tz) { return new Float32Array([sx, 0, 0, 0, 0, sx, 0, 0, 0, 0, sx, 0, tx, ty, tz, 1]); }
    function draw(t) {
      raf = 0; if (!M) return;
      var dt = last ? Math.min(60, t - last) : 16; last = t;
      if (kT && Math.abs(kC / kT - 1) > 0.002) { kC = reduce ? kT : Math.exp(Math.log(kC) + (Math.log(kT) - Math.log(kC)) * Math.min(1, dt / 160)); SC = scene(); if (Math.abs(kC / kT - 1) <= 0.002) { kC = kT; SC = scene(); lenTxt(); } }
      for (var i = 0; i < 3; i++) col[i] += (want[i] - col[i]) * Math.min(1, dt / 120);
      alpha += (alphaW - alpha) * Math.min(1, dt / 120);
      if (!drag && !reduce && t > idle) { yaw += SWAY * (Math.sin(swT + dt * 0.0004) - Math.sin(swT)); swT += dt * 0.0004; }
      var r = Math.min(devicePixelRatio || 1, 2), w = Math.round(cv.clientWidth * r), h = Math.round(cv.clientHeight * r);
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      var S = SC, as = w / h, key = S.k + "|" + S.big + "|" + cmp + "|" + as.toFixed(3);
      if (key !== gKey) { gKey = key; goal = fitCam(as); if (!cam || reduce) cam = { c: goal.c.slice(), D: goal.D }; }
      var ez = Math.min(1, dt / 160), camOn = Math.abs(cam.D / goal.D - 1) > 0.001 || Math.hypot(cam.c[0] - goal.c[0], cam.c[1] - goal.c[1], cam.c[2] - goal.c[2]) > goal.D * 0.001;
      for (i = 0; i < 3; i++) cam.c[i] += (goal.c[i] - cam.c[i]) * ez; cam.D += (goal.D - cam.D) * ez;
      var C = cam.c, D = cam.D * zoom;
      var eye = [C[0] + D * Math.cos(pitch) * Math.sin(yaw), C[1] + D * Math.sin(pitch), C[2] + D * Math.cos(pitch) * Math.cos(yaw)];
      var VP = mat(persp(FOV, as, D * 0.05, D * 4), look(eye, C));
      gl.uniform3fv(u("uEye"), eye); gl.uniform3fv(u("uBone"), col); gl.uniform1f(u("uAlpha"), alpha); gl.uniform1f(u("uS"), M.dir); gl.uniform1i(u("uFossil"), fossil);
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE);
      // 바닥 그림자
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      gl.uniformMatrix4fv(u("uVP"), false, VP); gl.uniformMatrix4fv(u("uW"), false, new Float32Array([S.floor[2], 0, 0, 0, 0, 1, 0, 0, 0, 0, S.floor[2], 0, S.floor[0], S.lo[1] - 0.6, S.floor[1], 1]));
      gl.uniform1i(u("uPass"), 0); gl.bindVertexArray(F); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
      if (S.big || cmp) { var fr = S.big ? 420 : 75; // 휴대폰(사람) 발밑 그림자: 같은 바닥에 서 있게 보이도록
      gl.uniformMatrix4fv(u("uW"), false, new Float32Array([fr, 0, 0, 0, 0, 1, 0, 0, 0, 0, fr, 0, S.ph[0], S.lo[1] - 0.4, S.ph[2], 1])); gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0); }
      gl.depthMask(true); gl.disable(gl.BLEND);
      var MM = T(S.k, 0, 0, 0);
      gl.uniform1i(u("uHide"), S.big ? 1 : 0);
      gl.uniformMatrix4fv(u("uW"), false, MM); gl.bindVertexArray(M.v); gl.drawElements(gl.TRIANGLES, M.count, gl.UNSIGNED_SHORT, 0);
      var rot = S.along === 2 ? new Float32Array([M.dir, 0, 0, 0, 0, 1, 0, 0, 0, 0, M.dir, 0, S.ph[0], S.ph[1], S.ph[2], 1]) : new Float32Array([0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, S.ph[0], S.ph[1], S.ph[2], 1]);
      gl.uniform1i(u("uHide"), 0);
      if (S.big) { gl.uniformMatrix4fv(u("uW"), false, new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, S.ph[0], S.ph[1], S.ph[2], 1])); gl.bindVertexArray(H.v); gl.drawArrays(gl.TRIANGLES, 0, H.count); }
      else if (cmp) { gl.uniformMatrix4fv(u("uW"), false, rot); gl.bindVertexArray(P.v); gl.drawArrays(gl.TRIANGLES, 0, P.count); }
      if (alpha < 0.99) { // 투명 레진: 뼈를 반투명으로 나중에 (안쪽 핀이 비친다)
        gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.uniform1i(u("uPass"), 1);
        gl.uniform1i(u("uHide"), S.big ? 1 : 0); gl.uniformMatrix4fv(u("uW"), false, MM); gl.bindVertexArray(M.v); gl.drawElements(gl.TRIANGLES, M.count, gl.UNSIGNED_SHORT, 0);
        gl.uniform1i(u("uHide"), 0); gl.depthMask(true); gl.disable(gl.BLEND); gl.uniform1i(u("uPass"), 0);
      }
      var moving = Math.abs(want[0] - col[0]) + Math.abs(alphaW - alpha) > 0.002 || (kT && kC !== kT) || camOn;
      if (seen && (moving || (!drag && !reduce))) kick();
    }
    function kick() { if (!raf) raf = requestAnimationFrame(draw); }
    function lenTxt() { var el = $("[data-ax3dlen]", box), L = Math.round((SC.hi[SC.along] - SC.lo[SC.along])); if (!el) return;
      el.textContent = RM ? RM.lbl : "골격 길이 약 " + Math.round(L / 10) + " cm" + (cmp ? ", 휴대폰 14.7 cm" : ""); }
    function retarget() { if (!M) return; kT = kOf(); if (!kC) kC = kT; SC = scene(); lenTxt(); kick(); }
    // 끌기 · 두 손가락 · 휠
    cv.addEventListener("pointerdown", function (e) { pts[e.pointerId] = [e.clientX, e.clientY]; cv.setPointerCapture(e.pointerId); drag = true; box.classList.add("is-used"); });
    cv.addEventListener("pointermove", function (e) {
      var p0 = pts[e.pointerId]; if (!p0) return; var ids = Object.keys(pts);
      if (ids.length === 2) { pts[e.pointerId] = [e.clientX, e.clientY]; var a = pts[ids[0]], b = pts[ids[1]], dd = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) zoom = Math.max(0.45, Math.min(1.8, zoom * pinch / dd)); pinch = dd; }
      else { yaw -= (e.clientX - p0[0]) * 0.008; pitch = Math.max(-0.1, Math.min(1.25, pitch + (e.clientY - p0[1]) * 0.006)); pts[e.pointerId] = [e.clientX, e.clientY]; }
      kick(); });
    var up = function (e) { delete pts[e.pointerId]; pinch = 0; if (!Object.keys(pts).length) { drag = null; idle = performance.now() + 2500; kick(); } };
    cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
    cv.addEventListener("wheel", function (e) { e.preventDefault(); zoom = Math.max(0.45, Math.min(1.8, zoom * Math.exp(e.deltaY * 0.0012))); idle = performance.now() + 2500; kick(); }, { passive: false });
    addEventListener("resize", kick);
    var started = false, bufs = {};
    // 크기마다 모양이 다른 상품은 3D 파일도 둘이다 (data-model-big = 140%). 바꿔 끼울 때 보던 방향은 그대로 둔다
    function load() {
      var f = (bigOn && box.getAttribute("data-model-big")) || box.getAttribute("data-model"); if (!started || f === cur) return; cur = f;
      (bufs[f] = bufs[f] || fetch(f).then(function (r) { if (!r.ok) throw 0; return r.arrayBuffer(); })).then(function (b) {
        if (f !== cur) return; var first = !M, y = yaw; build(b); if (!first) yaw = y; else swT = 0;
        kC = kT = kOf(); gKey = ""; SC = scene(); lenTxt(); box.classList.add("is-ready"); kick();
      }).catch(function () { delete bufs[f]; if (f !== cur) return; if (!M) fb(); else cur = ""; });
    }
    new IntersectionObserver(function (es) {
      seen = es[0].isIntersecting; last = 0;
      if (seen && !started) { started = true;
        load(); }
      if (seen) kick();
    }, { rootMargin: "300px 0px" }).observe(box);
    // 안내 글은 화면이 절반 넘게 보인 뒤 3.5초면 사라진다 (받침판을 가리지 않게)
    var hio = new IntersectionObserver(function (es) { if (!es[0].isIntersecting) return; hio.disconnect(); setTimeout(function () { box.classList.add("is-used"); }, 3500); }, { threshold: 0.5 }); hio.observe(box);
    return {
      color: function (k, h) { want = hex(h || "#ECEBE6"); alphaW = k === "clear" ? 0.38 : 1; fossil = k === "fossil" ? 1 : 0; kick(); },
      len: function (L, b) { len0 = L; bigOn = !!b; load(); RM = null; box.classList.remove("is-real"); retarget(); },
      cmp: function (on) { cmp = on; if (SC) { lenTxt(); kick(); } },
      real: function (n, mm, lbl) { RM = { n: n, mm: mm, lbl: lbl || "" }; box.classList.add("is-real"); retarget(); },
    };
  }
  if (viewer) { var c0 = curColor(); if (c0) viewer.color(c0.k, c0.hex); }
})();

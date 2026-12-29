// 쇼핑몰 화면 스크립트 — 가격 · 재고 불러오기, 장바구니, 주문서 · 토스 결제, 주문 조회, 출시 알림 신청
// shop.ur-team.com 에서는 주소에 /shop 머리가 없고, ur-team.com/shop/ 미리 보기에서는 있다.
(function () {
  "use strict";
  var B = /^shop\./.test(location.hostname) ? "" : "/shop";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var won = function (n) { return Math.round(n || 0).toLocaleString("ko-KR") + "원"; };
  var KEY = "ur-shop-cart";
  var cart = function () { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } };
  var saveCart = function (c) { try { localStorage.setItem(KEY, JSON.stringify(c)); } catch (e) {} count(); };
  function count() { var n = cart().reduce(function (s, x) { return s + x.q; }, 0); $$("[data-cart-n]").forEach(function (e) { e.textContent = n; }); }
  count();

  (function () {
    var P = new URLSearchParams(location.search), s = P.get("utm_source") || P.get("src") || "", h = "";
    if (!s && location.pathname.indexOf(B + "/k/") === 0) s = "box"; // 상자 속 QR 카드
    if (!s && document.referrer) { try { h = new URL(document.referrer).hostname.replace(/^www\./, ""); } catch (e) {}
      if (h && h !== location.hostname) s = /naver/.test(h) ? "naver" : /google/.test(h) ? "google" : /instagram/.test(h) ? "instagram" : /kakao/.test(h) ? "kakao" : /facebook|fb\.com/.test(h) ? "facebook" : /youtube|youtu\.be/.test(h) ? "youtube" : /daum/.test(h) ? "daum" : /ur-team\.com$/.test(h) ? "ur-team" : h; }
    if (s) try { localStorage.setItem("ur-shop-src", JSON.stringify({ s: s.toLowerCase().replace(/[^\w.-]/g, "").slice(0, 30), t: Date.now() })); } catch (e) {}
  })();
  (function () { // 토스 결제창이 실패로 돌려보냈을 때(?fail=1&code=…) 사장님 쪽에 알린다 — 한 주문서에 한 번
    var P = new URLSearchParams(location.search), c = P.get("code"); if (!P.get("fail") || !c) return;
    var k = "ur-shop-fail:" + (P.get("orderId") || c); try { if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1"); } catch (e) {}
    fetch("/api/shop/fail", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: c, msg: P.get("message") || "" }), keepalive: true }).catch(function () {});
  })();
  function shrink(file) { // 후기 사진: 긴 변 1280px · JPEG 로 줄여 보낸다 (휴대폰 원본 사진은 너무 큼)
    return new Promise(function (ok) {
      var u = URL.createObjectURL(file), im = new Image();
      im.onload = function () { var s = Math.min(1, 1280 / Math.max(im.width, im.height)), c = document.createElement("canvas"); c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
        c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u);
        var q = 0.82, d = c.toDataURL("image/jpeg", q); while (d.length > 540000 && q > 0.4) { q -= 0.12; d = c.toDataURL("image/jpeg", q); } ok(d.length <= 540000 ? d : ""); };
      im.onerror = function () { URL.revokeObjectURL(u); ok(""); }; im.src = u;
    });
  }
  function src() { try { var v = JSON.parse(localStorage.getItem("ur-shop-src")); return v && Date.now() - v.t < 30 * 864e5 ? v.s : ""; } catch (e) { return ""; } }
  var DATA = null, LITE = null;
  function load() { return DATA ? Promise.resolve(DATA) : fetch("/api/shop/catalog").then(function (r) { return r.json(); }).catch(function () { return { p: {}, cfg: {} }; }).then(function (d) { DATA = d; return d; }); }
  function lite() { return LITE ? Promise.resolve(LITE) : fetch("/shop/catalog.json").then(function (r) { return r.json(); }).then(function (d) { LITE = d; return d; }); }
  var onSale = function (x) { return x && x.on && x.price > 0 && (x.stock == null || x.stock > 0 || !!x.mto); }; // mto: 품절이어도 주문을 받고 만드는 상품
  // 아득 색상: 추가 금액 · 지금 되는지 (서버 /api/shop/catalog 의 col). 옛 장바구니 색(화이트 · 베이지 · 다크브라운)은 다시 골라야 한다
  var ACOL = { "화이트": "w9600", "내추럴 화이트": "natural", "상아 옐로": "ivory", "스톤 그레이": "grey", "블랙": "black", "투명": "clear", "화석 브라운": "fossil" };
  function akit(sku) { var m = String(sku || "").match(/^ADEUK-([A-Z]{2})-.*?(-140)?$/); return m ? m[1] + (m[2] || "") : ""; }
  function colOf(d, b, o, sku) { if (b !== "adeuk" || !o) return { ok: true, fee: 0 }; var k = ACOL[o], c = k && (d.col || {})[k];
    if (!c) return { ok: false, why: "색상을 다시 골라 주세요" }; if (c.off) return { ok: false, why: "이 색은 잠시 품절이에요" };
    var kf = ((d.colk || {})[akit(sku)] || {})[k], fee = k === "w9600" ? 0 : kf != null ? kf : c.fee; // 키트별 값이 먼저
    if (fee == null) return { ok: false, why: "이 색은 가격을 정하는 중이에요" };
    return { ok: true, fee: +fee || 0 }; }
  window.urShopCol = colOf;
  function shipOf(cfg, sub) { var s = cfg.ship || 0; return cfg.free && sub >= cfg.free ? 0 : s; }

  function toast(html) {
    var t = $(".toast") || document.body.appendChild(Object.assign(document.createElement("div"), { className: "toast", role: "status" }));
    t.innerHTML = html; t.classList.add("on"); clearTimeout(t._h); t._h = setTimeout(function () { t.classList.remove("on"); }, 3200);
  }

  // ── 가격 표시 (목록 카드 · 구매 상자) ──
  if ($("[data-price]") || $("[data-buy]")) load().then(function (d) {
    $$("[data-price]").forEach(function (el) {
      var x = d.p[el.getAttribute("data-price")];
      var alt = el.getAttribute("data-alt"), y = alt && d.p[alt]; // 140% 큰 판이 함께 있는 카드 → '100% 85,900원~'
      if (onSale(x)) { el.textContent = (alt ? "100% " : "") + won(x.price) + (alt && onSale(y) ? "~" : ""); el.classList.add("on"); }
      else if (alt && onSale(y)) { el.textContent = "140% " + won(y.price); el.classList.add("on"); }
      else if (x && x.on && x.price > 0) el.textContent = "품절";
      else if ((x && x.price > 0) || (y && y.price > 0)) { // 판매 전이어도 정해 둔 가격(가격대)은 보여 준다
        var lo = x && x.price > 0 ? x.price : y.price, hi = y && y.price > 0 ? y.price : 0;
        el.innerHTML = "<span class=\"pre__row\"><b>" + won(lo) + (hi && hi !== lo ? "~" : "") + "</b><small>출시 예정</small></span>" + (hi && hi !== lo ? "<span class=\"pre__big\">140% 큰 판 " + won(hi) + "</span>" : ""); el.classList.add("pre"); }
    });
    $$("[data-buy]").forEach(function (bx) { buyBox(bx, d); });
    window.urShopData = d; try { document.dispatchEvent(new CustomEvent("urshop:ready", { detail: d })); } catch (e) {} // 아득 색 견본(adeuk.js)이 금액을 고친다
  });
  function restockForm(bx) { // 품절 상품: '출시 알림' 칸을 '재입고 알림'으로 바꿔 보인다 (재고를 채우면 서버가 저절로 알린다)
    var f = $("[data-notify]", bx); if (!f) return;
    bx.classList.add("bx--re"); f.setAttribute("data-re", "1");
    var b = $(".nt__h b", f), sp = $(".nt__h span", f);
    b.setAttribute("data-nko", "재입고 알림 받기"); b.setAttribute("data-nen", "Get a restock alert");
    sp.setAttribute("data-nko", "다시 만들어지면 바로 알려 드릴게요."); sp.setAttribute("data-nen", "We will let you know as soon as it is back.");
    f.message.value = f.message.value.replace("[쇼핑몰 출시 알림]", "[쇼핑몰 재입고 알림]"); ntLang(f, ntEn());
  }
  // ── 아득 맞춤 이름표: 받침판 앞 학명 자리에 손님 글자 두 줄을 흰색으로 (추가금은 서버가 정한 d.en, 서버가 다시 검사한다) ──
  var EN = { l1: 7, l2: 13, l1All: 10, l2All: 18 }, EN_CH = /^[가-힣A-Za-z0-9 .,!?'\-&~()/·]*$/;
  var EN_NOTE = "이름을 새긴 키트는 손님만을 위해 만드는 상품이에요. 이름을 새기기 시작한 뒤에는 마음이 바뀌어도 키트 전체를 취소하거나 반품할 수 없어요. 새기기 전에는 언제든 전액 취소할 수 있어요. 글자가 틀렸거나 상품에 문제가 있으면 교환하거나 환불해 드려요."; // 서버 EN_TX 와 같은 글자
  function enTidy(v) { return String(v || "").normalize("NFC").replace(/\s+/g, " ").trim(); }
  function enCnt(v) { return Array.from(v.replace(/ /g, "")).length; }
  function enErr(a, b) {
    if (!a) return "첫 줄을 넣어 주세요.";
    if (!EN_CH.test(a + b)) return "한글, 영문, 숫자와 . , ! ? ' - & ~ ( ) / 만 쓸 수 있어요.";
    if (enCnt(a) > EN.l1 || a.length > EN.l1All) return "첫 줄은 띄어쓰기 빼고 " + EN.l1 + "자까지예요.";
    if (enCnt(b) > EN.l2 || b.length > EN.l2All) return "둘째 줄은 띄어쓰기 빼고 " + EN.l2 + "자까지예요.";
    return "";
  }
  function enKey(e) { return e ? e.a + "\n" + (e.b || "") : ""; }
  function enTxt(e) { return e ? e.a + (e.b ? " / " + e.b : "") : ""; }
  function enFee(bx) { return bx.getAttribute("data-ensel") === "1" && bx.getAttribute("data-npsel") !== "1" ? +bx.getAttribute("data-enfee") || 0 : 0; }
  window.urEnFee = enFee; // adeuk.js 가 금액을 그릴 때 더한다
  function enRead(bx) { var a = enTidy($("[data-en1]", bx).value), b = enTidy($("[data-en2]", bx).value), e = enErr(a, b); return e ? { error: e } : { a: a, b: b }; }
  function enMsg(bx, m, bad) { var el = $("[data-enm]", bx); if (!el) return; el.textContent = m; el.classList.toggle("is-bad", !!bad); }
  function enSync(bx) { // 받침판 없이를 고르면 새길 자리가 없으니 이름표 칸을 닫는다
    var f = $(".bx__en", bx); if (!f) return; var off = bx.getAttribute("data-npsel") === "1", on = !off && bx.getAttribute("data-ensel") === "1";
    f.classList.toggle("is-off", off); $$("input[type=radio]", f).forEach(function (r) { if (r.value === "1") r.disabled = off; });
    $("[data-ennp]", f).hidden = !off; $(".bx__enf", f).hidden = !on;
  }
  function enDraw(bx) {
    var a = enTidy($("[data-en1]", bx).value), b = enTidy($("[data-en2]", bx).value);
    $("[data-enn1]", bx).textContent = enCnt(a) + "/" + EN.l1; $("[data-enn2]", bx).textContent = enCnt(b) + "/" + EN.l2;
    var p = $(".bx__enp", bx); p.classList.toggle("is-demo", !a);
    $("[data-enp1]", bx).textContent = a || "서준이의 티렉스"; $("[data-enp2]", bx).textContent = a ? b : "2026. 12. 25 첫 생일";
    enMsg(bx, a || b ? enErr(a, b) : "", true);
  }
  function enBox(bx, x, fee) {
    var f = document.createElement("fieldset"), nm = "en-" + bx.getAttribute("data-buy"); f.className = "bx__en"; bx.setAttribute("data-enfee", fee);
    f.innerHTML = '<legend>맞춤 이름표</legend>' +
      '<figure class="bx__ensm"><img src="/assets/shop/adeuk/engrave-sample-900.webp" width="900" height="600" loading="lazy" alt="받침판 앞쪽에 흰 글씨로 서준이의 티렉스, 여섯 살 생일 축하해! 두 줄이 새겨진 모습"><figcaption>받침판 앞쪽, 공룡 이름 자리에 이렇게 새겨 드려요 (예시 그림이라 실제 색감은 조금 다를 수 있어요)</figcaption></figure>' +
      '<div class="bx__enc"><label><input type="radio" name="' + nm + '" value="0" checked><span>새기지 않음</span></label><label><input type="radio" name="' + nm + '" value="1"><span>이름 새기기 <b>+' + won(fee) + "</b></span></label></div>" +
      '<p class="bx__ennp" data-ennp hidden>받침판 없이 고르면 새길 자리가 없어 이름표를 고를 수 없어요.</p>' +
      '<div class="bx__enf" hidden>' +
        '<label class="bx__enl"><span>첫 줄 <small data-enn1></small></span><input data-en1 maxlength="' + EN.l1All + '" placeholder="예: 서준이의 티렉스" autocomplete="off"></label>' +
        '<label class="bx__enl"><span>둘째 줄 (비워도 돼요) <small data-enn2></small></span><input data-en2 maxlength="' + EN.l2All + '" placeholder="예: 2026. 12. 25 첫 생일" autocomplete="off"></label>' +
        '<div class="bx__enp is-demo" aria-hidden="true"><b data-enp1></b><span data-enp2></span></div>' +
        '<p class="bx__enm" data-enm role="status"></p>' +
        '<p class="bx__ent">띄어쓰기 빼고 첫 줄 ' + EN.l1 + "자, 둘째 줄 " + EN.l2 + "자까지 새길 수 있어요. 오타가 없는지 꼭 확인해 주세요.</p>" +
        '<p class="bx__enr">' + EN_NOTE + "</p>" +
      "</div>";
    var at = $(".bx__row", bx); at.parentNode.insertBefore(f, at);
    $$("input[type=radio]", f).forEach(function (r) { r.addEventListener("change", function () { bx.setAttribute("data-ensel", f.querySelector("input[type=radio]:checked").value); enSync(bx);
      if (window.urAdeukPaint) window.urAdeukPaint(); else $("[data-amt]", bx).textContent = won(x.price - (bx.getAttribute("data-npsel") === "1" ? x.np : 0) + enFee(bx)); }); });
    $$("[data-en1],[data-en2]", f).forEach(function (i) { i.addEventListener("input", function () { enDraw(bx); }); });
    enDraw(bx); enSync(bx);
  }
  function buyBox(bx, d) {
    var sku = bx.getAttribute("data-buy"), x = d.p[sku], cfg = d.cfg || {};
    if (x && !x.on && x.price > 0 && !$(".bx__pre", bx)) { // 판매 전: 정해 둔 가격만 먼저 보여 준다 (주문은 출시 알림으로)
      var pre = document.createElement("p"); pre.className = "bx__pre"; pre.innerHTML = "<span>판매가</span><b>" + won(x.price) + "</b><small>출시 예정</small>"; bx.insertBefore(pre, bx.firstChild); }
    if (!x || !x.on || !(x.price > 0)) return;
    bx.classList.add("bx--on"); $(".bx__sale", bx).hidden = false;
    $("[data-amt]", bx).textContent = won(x.price);
    if (bx.getAttribute("data-brand") === "adeuk" && x.np > 0 && x.np < x.price && !$(".bx__np", bx)) { // 받침판: 관리자가 '받침판 없이' 금액을 정한 상품만 고를 수 있다
      var npf = document.createElement("fieldset"); npf.className = "bx__np"; var nm = "np-" + sku;
      npf.innerHTML = '<legend>받침판</legend><label><input type="radio" name="' + nm + '" value="0" checked><span>받침판 포함</span></label><label><input type="radio" name="' + nm + '" value="1"><span>받침판 없이 <b>' + won(x.np) + " 빼기</b></span></label>";
      $(".bx__row", bx).parentNode.insertBefore(npf, $(".bx__row", bx));
      $$("input", npf).forEach(function (r) { r.addEventListener("change", function () { bx.setAttribute("data-npsel", npf.querySelector("input:checked").value); enSync(bx);
        if (window.urAdeukPaint) window.urAdeukPaint(); else $("[data-amt]", bx).textContent = won(x.price - (bx.getAttribute("data-npsel") === "1" ? x.np : 0) + enFee(bx)); }); });
    }
    if (bx.getAttribute("data-brand") === "adeuk" && +d.en > 0 && !$(".bx__en", bx)) enBox(bx, x, +d.en);
    $("[data-ship]", bx).textContent = cfg.ship ? "배송비 " + won(cfg.ship) + (cfg.free ? ", " + won(cfg.free) + " 이상 무료" : "") : "무료 배송";
    var brand = bx.getAttribute("data-brand"), days = (cfg.days || {})[brand];
    var csd = $("[data-cs-days]"), css = $("[data-cs-ship]");
    if (csd && days) csd.textContent = nd(days) + (/[.요]$/.test(days) ? "" : ".");
    if (css) css.textContent = cfg.ship ? "배송비는 " + won(cfg.ship) + (cfg.free ? ", " + won(cfg.free) + " 이상은 무료" : "") + "예요." : "배송비는 무료예요.";
    if (days) $("[data-days]", bx).textContent = nd(days);
    var BD = cfg.bundle || {}; if (BD.n > 1 && BD.pct > 0) $("[data-ship]", bx).textContent += ", " + BD.n + "개 이상 사면 " + BD.pct + "% 할인";
    var st = $("[data-stock]", bx), q = $("[data-qty]", bx);
    if (x.stock === 0 && x.mto) { st.textContent = "주문 제작"; st.className = "bx__stock"; if (cfg.mtoDays && !(brand === "adeuk" && days)) $("[data-days]", bx).textContent = nd(cfg.mtoDays); }
    else if (x.stock === 0) { st.textContent = "지금은 품절이에요"; $$("[data-add],[data-now]", bx).forEach(function (b) { b.disabled = true; }); $(".bx__btns", bx).hidden = true; $(".fld--qty", bx).hidden = true; var op = $("[data-opt]", bx), of = op && op.closest(".fld"); if (of) of.hidden = true; restockForm(bx); }
    else if (x.stock != null && x.stock <= 3) { st.textContent = "남은 수량 " + x.stock + "개" + (x.mto ? ", 더 필요하면 주문 제작" : ""); st.className = "bx__stock low"; if (!x.mto) q.max = x.stock; }
    $$("[data-q]", bx).forEach(function (b) { b.onclick = function () { q.value = Math.max(1, Math.min(+q.max || 20, (+q.value || 1) + +b.getAttribute("data-q"))); }; });
    function add(go) {
      var opt = $("[data-opt]", bx), o = opt ? opt.value : "", n = Math.max(1, Math.min(+q.max || 20, +q.value || 1)), c = cart();
      var np = bx.getAttribute("data-npsel") === "1" && x.np > 0 ? 1 : 0; // 받침판 없이
      var en = null; if (!np && bx.getAttribute("data-ensel") === "1") { var v = enRead(bx); if (v.error) { enMsg(bx, v.error, true); var bad = $("[data-en1]", bx); if (bad) bad.focus(); return; } en = v; } // 맞춤 이름표
      var hit = c.filter(function (i) { return i.sku === sku && i.o === o && (i.np ? 1 : 0) === np && enKey(i.en) === enKey(en); })[0];
      if (hit) hit.q = Math.min(20, hit.q + n); else { var it = { sku: sku, o: o, q: n }; if (np) it.np = 1; if (en) it.en = en; c.push(it); }
      saveCart(c);
      if (go) location.href = B + "/cart/";
      else toast("장바구니에 담았어요 <a href=\"" + B + "/cart/\">주문하러 가기</a>");
    }
    $("[data-add]", bx).onclick = function () { add(false); };
    $("[data-now]", bx).onclick = function () { add(true); };
  }

  // ── 아래 고정 단추 줄: 상품 페이지에서 늘 보인다. 보이는 구매 상자의 단추를 대신 누른다 ──
  (function payBar() {
    var buy = $("#buy"); if (!buy || !$("[data-buy]", buy)) return;
    var el = document.createElement("div"); el.className = "paybar"; el.setAttribute("role", "region"); el.setAttribute("aria-label", "구매");
    el.innerHTML = '<div class="paybar__in"><p class="paybar__t"><small></small><b></b></p><div class="paybar__b"><button type="button" class="btn btn--ghost" data-pb="add" hidden>장바구니 담기</button><button type="button" class="btn btn--main" data-pb="now">출시 알림 받기</button></div></div>';
    document.body.appendChild(el); document.body.classList.add("has-paybar");
    var A = $("[data-pb=add]", el), N = $("[data-pb=now]", el), sm = $("small", el), pr = $("b", el), wait = 0;
    function box() { return $$("[data-buy]", buy).filter(function (b) { return !b.closest("[hidden]"); })[0]; }
    function put(e, v) { if (e.textContent !== v) e.textContent = v; }
    function sync() {
      wait = 0; var bx = box(); if (!bx) return;
      var on = bx.classList.contains("bx--on"), sold = on && $(".bx__btns", bx).hidden, sale = on && !sold, no = sale && $("[data-now]", bx).disabled, opt = $("[data-opt]", bx), pre = $(".bx__pre b", bx), ck = $("[data-pickn]", buy);
      A.hidden = !sale; A.disabled = N.disabled = !!no;
      put(N, sale ? (no ? "준비 중인 색이에요" : "바로 구매") : sold ? "재입고 알림 받기" : "출시 알림 받기");
      put(pr, on ? $("[data-amt]", bx).textContent : pre ? pre.textContent : "");
      put(sm, sold ? "지금은 품절이에요" : sale ? (ck ? ck.textContent : opt ? opt.value : $("h1", buy).textContent) : "출시 예정");
      el.setAttribute("data-on", sale ? "1" : "0");
    }
    function later() { if (!wait) wait = requestAnimationFrame(sync); }
    function go(k) {
      var bx = box(); if (!bx) return;
      if (el.getAttribute("data-on") === "1") return $("[data-" + k + "]", bx).click();
      var f = $("[data-notify]", bx) || bx, o = $(".nt__open", f); if (o && o.offsetParent) o.click();
      f.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
    A.onclick = function () { go("add"); }; N.onclick = function () { go("now"); };
    new MutationObserver(later).observe(buy, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden", "class", "disabled"] });
    buy.addEventListener("change", later); sync();
    // 알림 신청 칸이 보이는 동안 휴대폰에서는 같은 일을 하는 아래 단추를 잠시 숨긴다 (판매 중인 상품의 구매 단추는 늘 보인다: CSS 의 data-on="0")
    if ("IntersectionObserver" in window) {
      var vis = [], ob = new IntersectionObserver(function (es) {
        es.forEach(function (e) { var i = vis.indexOf(e.target); if (e.isIntersecting) { if (i < 0) vis.push(e.target); } else if (i >= 0) vis.splice(i, 1); });
        el.classList.toggle("paybar--away", vis.length > 0);
      }, { rootMargin: "-60px 0px -110px 0px" });
      $$("[data-notify]", buy).forEach(function (f) { ob.observe(f); });
    }
  })();

  // ── 아득 크기 고르기 (기본 · 140% 큰 판이 한 페이지에) ──
  $$(".sz").forEach(function (sz) {
    var bs = $$("[data-sz]", sz);
    function pick(b, push) {
      var v = b.getAttribute("data-sz");
      bs.forEach(function (x) { x.setAttribute("aria-checked", x === b ? "true" : "false"); });
      $$("[data-szbox]").forEach(function (x) { x.hidden = x.getAttribute("data-szbox") !== v; });
      if (push && history.replaceState) { var u = new URL(location.href); if (v === "140") u.searchParams.set("size", "140"); else u.searchParams["delete"]("size"); history.replaceState(null, "", u); }
    }
    bs.forEach(function (b) { b.onclick = function () { pick(b, true); }; });
    var want = new URLSearchParams(location.search).get("size");
    bs.forEach(function (b) { if (want && b.getAttribute("data-sz") === want) pick(b, false); });
  });

  // ── 사진 바꾸기 ──
  $$("[data-gal]").forEach(function (g) {
    var img = $(".gal__main img", g), cap = $(".gal__main figcaption", g);
    $$(".gal__thumbs button", g).forEach(function (b) {
      b.onclick = function () {
        img.src = b.getAttribute("data-src"); if (!img.dataset.alt0) img.dataset.alt0 = img.alt; img.alt = b.getAttribute("data-alt") || img.dataset.alt0; img.classList.toggle("tall", b.hasAttribute("data-tall")); cap.textContent = b.getAttribute("data-cap") || "";
        $$(".gal__thumbs button", g).forEach(function (x) { x.removeAttribute("aria-current"); }); b.setAttribute("aria-current", "true");
      };
    });
  });

  // ── 목록 거르기 (아득: 크기 / 온등: 무늬) ──
  $$(".chips").forEach(function (box) {
    $$("[data-filter]", box).forEach(function (b) {
      b.onclick = function () {
        var f = b.getAttribute("data-filter");
        $$("[data-filter]", box).forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
        $$("[data-filter-list] > li").forEach(function (li) { var tg = " " + (li.getAttribute("data-tags") || li.getAttribute("data-big") || li.getAttribute("data-cat") || "") + " "; li.hidden = !!f && tg.indexOf(" " + f + " ") < 0; });
        $$(".o-group").forEach(function (g) { g.hidden = !$$("li", g).some(function (li) { return !li.hidden; }); });
      };
    });
  });

  // ── 출시 알림 신청 → 관리자 문의함 (해외 손님도: 이메일이나 휴대폰 하나면 된다, 영어 문구는 data-nen) ──
  function ntEn() { try { var v = localStorage.getItem("ur-shop-lang"); if (v) return v === "en"; } catch (e) {} return !/^ko\b/i.test(navigator.language || "ko"); }
  // 한 칸에 적은 글이 이메일인지 휴대폰 번호인지 (여기서 나눠 email 또는 phone 으로 보내고, 서버가 다시 확인한다)
  function ntWho(v) {
    v = String(v || "").trim(); if (!v) return { why: "empty" };
    if (/@|[a-z가-힣]/i.test(v)) return /^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/.test(v) ? { email: v } : { why: "email" };
    var d = v.replace(/\D/g, "");
    if (/^\+/.test(v)) return d.length >= 8 && d.length <= 15 && d.charAt(0) !== "0" && !(/^82/.test(d) && !/^820?1\d{8,9}$/.test(d)) ? { phone: "+" + d } : { why: "intl" };
    return /^01\d{8,9}$/.test(d) ? { phone: d } : { why: "phone" };
  }
  var NT_WHY = { empty: ["이메일이나 휴대폰 번호를 넣어 주세요.", "Please enter your email or phone number."], email: ["이메일 주소를 다시 봐 주세요. 예: name@example.com", "Please check the email address. Example: name@example.com"],
    intl: ["번호를 다시 봐 주세요. 해외 번호는 +국가번호부터 적어요. 예: +1 555 123 4567", "Please check the number. Example: +1 555 123 4567"], phone: ["휴대폰 번호를 다시 봐 주세요. 예: 010-1234-5678. 해외 번호는 +국가번호부터 적어요.", "Please check the number. Start with + and your country code, for example +1 555 123 4567."] };
  function ntLang(f, en) {
    $$("[data-nen]", f).forEach(function (el) { if (!el.hasAttribute("data-nko")) el.setAttribute("data-nko", el.innerHTML); el.innerHTML = en ? el.getAttribute("data-nen") : el.getAttribute("data-nko"); });
    $$("[data-nen-ph]", f).forEach(function (el) { if (!el.hasAttribute("data-nko-ph")) el.setAttribute("data-nko-ph", el.placeholder || ""); el.placeholder = en ? el.getAttribute("data-nen-ph") : el.getAttribute("data-nko-ph"); });
    f.elements.lang.value = en ? "en" : ""; f.setAttribute("lang", en ? "en" : "ko");
    var t = $("[data-ntlang]", f); if (t) { t.textContent = en ? "한국어" : "English"; t.setAttribute("lang", en ? "ko" : "en"); }
  }
  $$("[data-notify]").forEach(function (f) {
    ntLang(f, ntEn());
    var t = $("[data-ntlang]", f); if (t) t.addEventListener("click", function () { var en = f.elements.lang.value !== "en"; try { localStorage.setItem("ur-shop-lang", en ? "en" : "ko"); } catch (e) {} $$("[data-notify]").forEach(function (g) { ntLang(g, en); }); });
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      var en = f.elements.lang.value === "en", m = $(".nt__msg", f), btn = $("button[type=submit],button:not([type])", f);
      var c = ntWho(f.contact.value);
      if (c.why) { m.textContent = NT_WHY[c.why][en ? 1 : 0]; f.contact.setAttribute("aria-invalid", "true"); f.contact.focus(); return; }
      f.contact.removeAttribute("aria-invalid");
      if (!f.agree.checked) { m.textContent = en ? "Please tick the consent box to sign up." : "개인정보 수집에 동의해 주셔야 신청할 수 있어요."; f.agree.focus(); return; }
      if (f.pick) f.message.value = "[쇼핑몰 출시 알림] " + f.pick.value;
      var fd = new FormData(f); fd.delete("pick"); fd.delete("contact"); fd.append(c.email ? "email" : "phone", c.email || c.phone);
      fd.append("page", location.pathname); btn.disabled = true; m.textContent = en ? "Sending..." : "보내는 중…";
      fetch("/api/lead", { method: "POST", body: fd }).then(function (r) {
        if (!r.ok) throw 0;
        var re = f.getAttribute("data-re");
        m.textContent = en ? (re ? "You're on the list. We'll let you know when it's back." : "You're on the list. We'll let you know the day it goes on sale.") : (re ? "신청했어요. 다시 들어오면 알려 드릴게요." : "신청했어요. 판매를 여는 날 알려 드릴게요.");
        var keep = f.message.value, lg = f.elements.lang.value; f.reset(); f.message.value = keep; f.elements.lang.value = lg;
      }).catch(function () { m.textContent = en ? "Something went wrong. Please try again in a moment." : "보내지 못했어요. 잠시 뒤 다시 시도해 주세요."; }).then(function () { btn.disabled = false; });
    });
  });

  // ── 세트 상품 (관리자가 만든 묶음) ──
  function setState(d, s, q) { var ok = true, mto = false; s.items.forEach(function (i) { var x = d.p[i.sku]; if (!x || !x.on) { ok = false; return; } if (x.stock != null && x.stock < i.q * q) { if (x.mto) mto = true; else ok = false; } }); return { ok: ok, mto: mto }; }
  var setEls = $$("[data-sets]");
  if (setEls.length) load().then(function (d) {
    var S = d.sets || {};
    setEls.forEach(function (sec) {
      var b = sec.getAttribute("data-sets"), ids = Object.keys(S).filter(function (id) { return !b || S[id].b === b || S[id].b === "etc"; });
      if (!ids.length) return;
      $(".sets__l", sec).innerHTML = ids.map(function (id) {
        var s = S[id], st = setState(d, s, 1), alone = s.items.reduce(function (t, i) { var x = d.p[i.sku]; return t + (x && x.price ? x.price * i.q : 0); }, 0);
        return '<li class="set" data-set="' + id + '"><div class="set__pics">' + s.items.slice(0, 3).map(function (i) { return '<img src="' + esc(i.i || "") + '" alt="" loading="lazy">'; }).join("") + '</div><div class="set__txt"><h3>' + esc(s.n) + "</h3>" + (s.d ? "<p>" + esc(s.d) + "</p>" : "") +
          '<p class="set__in">' + s.items.map(function (i) { return esc(i.n) + (i.q > 1 ? " × " + i.q : ""); }).join(", ") + "</p>" +
          '<p class="set__pr"><b>' + won(s.price) + "</b>" + (alone > s.price ? " <s>" + won(alone) + "</s> <span>따로 살 때보다 " + won(alone - s.price) + " 아껴요</span>" : "") + "</p>" +
          (s.c.length ? '<label class="fld">색상<select data-sopt>' + s.c.map(function (c) { return "<option>" + esc(c) + "</option>"; }).join("") + "</select></label>" : "") +
          (st.ok ? '<button type="button" class="btn btn--main" data-sadd>장바구니에 담기</button>' + (st.mto ? '<p class="muted">일부 구성품은 주문 제작이라 발송이 조금 늦어요.</p>' : "") : '<p class="bad">지금은 살 수 없어요</p>') + "</div></li>";
      }).join("");
      sec.hidden = false;
      $$("[data-sadd]", sec).forEach(function (btn) { btn.onclick = function () {
        var li = btn.closest("[data-set]"), id = li.getAttribute("data-set"), op = $("[data-sopt]", li), o = op ? op.value : "", c = cart(), hit = c.filter(function (x) { return x.sku === id && (x.o || "") === o; })[0];
        if (hit) hit.q = Math.min(20, hit.q + 1); else c.push({ sku: id, o: o, q: 1 });
        saveCart(c); toast("<b>" + esc(S[id].n) + '</b>을(를) 장바구니에 담았어요. <a href="' + B + '/cart/">장바구니 보기</a>');
      }; });
    });
  });
  var qf = $("[data-qfind]"); // 인쇄용 카드 고르기
  if (qf) qf.oninput = function () { var v = qf.value.trim(); $$("[data-qn]").forEach(function (c) { c.hidden = !!v && c.getAttribute("data-qn").indexOf(v) < 0; }); };
  var rc = $("[data-rvcpn]"); // 상자 안내 페이지: 후기 감사 쿠폰 안내
  if (rc) load().then(function (d) { var R = (d.cfg || {}).rvCpn || {}; if (R.v > 0) rc.textContent = "후기를 남기면 다음 주문에 쓸 수 있는 " + (R.type === "pct" ? R.v + "%" : won(R.v)) + " 할인 쿠폰을 바로 드려요."; });

  // ── 장바구니 · 주문서 ──
  var cartEl = $("[data-cart]"), RE = new URLSearchParams(location.search);
  if (cartEl) (RE.get("re") && RE.get("t") ? fetch("/api/shop/resume?o=" + encodeURIComponent(RE.get("re")) + "&t=" + encodeURIComponent(RE.get("t"))).then(function (r) { return r.json(); }).then(function (j) {
    if (!j.ok) return; saveCart(j.items); var f = $("[data-checkout]"); if (!f) return;
    f.name.value = j.buyer.name || ""; f.phone.value = j.buyer.phone || ""; f.email.value = j.buyer.email || ""; f.zip.value = j.zip; f.addr1.value = j.addr1; f.addr2.value = j.addr2; f.memo.value = j.memo; if (j.coupon) f.coupon.value = j.coupon;
    if (j.gift && f.isGift) { f.isGift.checked = true; $("[data-giftf]").hidden = false; f.gfrom.value = j.gift.from || ""; f.gphone.value = j.gift.phone || ""; f.gmsg.value = j.gift.msg || ""; f.gwrap.checked = !!j.gift.wrap; f.gfrom.required = f.gphone.required = true; }
    history.replaceState(null, "", location.pathname);
  }).catch(function () {}) : Promise.resolve()).then(function () { return Promise.all([load(), lite()]); }).then(function (r) { drawCart(r[0], r[1]); if ($("[data-checkout]").coupon.value && !CPN) { var b = $("[data-cpn]"); if (b) b.click(); } });
  // 주문 제작 안내 동의: 아득이 담겨 있으면 아득 안내, 온등이나 입점 브랜드가 담겨 있으면 그쪽 안내 (섞이면 둘 다)
  function mtoBoxes(c, d, L) {
    var br = c.map(function (i) { return ((d.sets || {})[i.sku] || L[i.sku] || {}).b; }), has = { adeuk: br.indexOf("adeuk") >= 0, etc: br.some(function (b) { return b && b !== "adeuk"; }) };
    $$("[data-mtobox]").forEach(function (b) { var on = !!has[b.getAttribute("data-mtobox")], x = $("input", b); b.hidden = !on; x.required = on; if (!on) x.checked = false; });
  }
  // 이름 새긴 키트가 담겼을 때만 따로 동의받는다. 미리 체크하지 않고, '모두 동의'와 저장해 둔 주문서에도 넣지 않는다
  function enBoxes(c) { var b = $("[data-enbox]"); if (!b) return; var on = c.some(function (i) { return i.en && !i.np; }), x = $("input", b); b.hidden = !on; x.required = on; if (!on) x.checked = false; }
  function barTot(en) { var t = $("[data-sum] .tot span:last-child"), b = $("[data-bartot]"), l = $("[data-bartl]"); if (b && t) b.textContent = t.textContent; if (l) l.textContent = en ? "Total" : "결제 금액"; }
  function drawCart(d, L) {
    var c = cart(), form = $("[data-checkout]"), sub = 0, ok = true;
    c = c.filter(function (i) { return L[i.sku] || (d.sets || {})[i.sku]; }); saveCart(c);
    if (!c.length) { cartEl.innerHTML = '<li class="empty">장바구니가 비어 있어요. <a href="' + B + '/adeuk/">아득</a>, <a href="' + B + '/ondeung/">온등</a> 둘러보기</li>'; form.hidden = true; document.body.classList.remove("has-paybar"); return; }
    cartEl.innerHTML = c.map(function (i, k) {
      var l = L[i.sku], S = (d.sets || {})[i.sku], x = d.p[i.sku], st = S && setState(d, S, i.q);
      var cc0 = S ? { ok: true, fee: 0 } : colOf(d, l.b, i.o, i.sku);
      var npOk = !i.np || (x && x.np > 0 && x.np < x.price); // 받침판 없이 담았는데 지금은 그 옵션이 없으면 살 수 없음
      var can = S ? st.ok : onSale(x) && cc0.ok && npOk && (x.stock == null || x.stock >= i.q || !!x.mto), made = S ? can && st.mto : can && x.stock != null && x.stock < i.q, price = S ? S.price : x && x.price + cc0.fee - (i.np && npOk ? x.np : 0) + (i.en && !i.np ? +d.en || 0 : 0);
      if (can) sub += price * i.q; else ok = false;
      var href = S ? B + (S.b === "etc" ? "/" : "/" + S.b + "/") + "#sets" : B + "/" + l.b + "/" + l.s + "/", img = S ? (S.items[0] || {}).i || "" : l.i;
      return '<li><a href="' + href + '"><img src="' + esc(img) + '" alt=""></a><div><a href="' + href + '"><b>' + (S ? "세트 " + esc(S.n) : (l.bn ? esc(l.bn) + " " : l.b === "adeuk" ? "아득 " : "온등 ") + esc(l.n)) + "</b></a>" + (S ? '<span class="opt">' + S.items.map(function (p) { return esc(p.n) + (p.q > 1 ? " × " + p.q : ""); }).join(", ") + "</span>" : "") +
        (i.o ? '<span class="opt">색상 ' + esc(i.o) + "</span>" : "") + (i.np ? '<span class="opt">받침판 없이</span>' : "") + (i.en ? '<span class="opt">이름표 ' + esc(enTxt(i.en)) + "</span>" : "") + (made ? '<span class="opt opt--mto">' + (S ? "일부 구성품은 " : x.stock ? x.stock + "개는 바로, 나머지는 " : "") + "주문 제작이라 발송이 조금 늦어요</span>" : "") + (can ? "" : '<span class="bad">' + (!S && !cc0.ok ? cc0.why + " — 상품 페이지에서 다른 색으로 담아 주세요" : !S && !npOk ? "받침판 없이는 지금 살 수 없어요, 빼고 다시 담아 주세요" : !S && x && x.on && x.price > 0 ? "재고가 부족해요" : "지금은 살 수 없어요") + "</span>") +
        '<span class="qty"><button type="button" data-k="' + k + '" data-d="-1" aria-label="하나 빼기">−</button><input value="' + i.q + '" readonly aria-label="수량"><button type="button" data-k="' + k + '" data-d="1" aria-label="하나 더하기">+</button></span>' +
        '<br><button type="button" class="rm" data-rm="' + k + '">빼기</button></div><span class="amt">' + (can ? won(price * i.q) : "") + "</span></li>";
    }).join("");
    $$("[data-d]", cartEl).forEach(function (b) { b.onclick = function () { var k = +b.getAttribute("data-k"), cc = cart(); cc[k].q = Math.max(1, Math.min(20, cc[k].q + +b.getAttribute("data-d"))); saveCart(cc); drawCart(d, L); }; });
    $$("[data-rm]", cartEl).forEach(function (b) { b.onclick = function () { var cc = cart(); cc.splice(+b.getAttribute("data-rm"), 1); saveCart(cc); drawCart(d, L); }; });
    var IX = intlUI(d), ship = IX.on ? IX.ship || 0 : shipOf(d.cfg || {}, sub), BD = (d.cfg || {}).bundle || {}, qty = c.reduce(function (t, i) { return t + i.q; }, 0);
    var bdisc = ok && BD.n > 1 && BD.pct > 0 && qty >= BD.n ? Math.floor((sub * BD.pct) / 1000) * 10 : 0, cdisc = Math.min(sub - bdisc, cpnOf(sub));
    form.hidden = false; document.body.classList.add("has-paybar"); SUB = sub; setTimeout(function () { var aa = $("[data-allagree]", form); if (aa) { var A = ["mkt", "mtoAgree", "mtoAgree2", "agree"].map(function (k) { return form[k]; }).filter(function (x) { return x && !x.closest("[hidden]"); }); aa.checked = A.length > 0 && A.every(function (x) { return x.checked; }); } }, 0); // 모두 동의 칸 맞추기
    var lead = $("[data-cartlead]"); if (lead) { var ad = c.some(function (i) { var l = L[i.sku], S = (d.sets || {})[i.sku]; return (l && l.b === "adeuk") || (S && S.b === "adeuk"); }); lead.hidden = !ad; lead.textContent = nd(((d.cfg || {}).days || {}).adeuk || "주문 제작, 결제 후 약 2~3주 뒤 도착해요."); }
    mtoBoxes(c, d, L); enBoxes(c);
    if (IX.on && lead) { lead.hidden = true; }
    var G = (d.cfg || {}).gift || {}, gb = $("[data-giftbox]"), isG = !IX.on && !!(form.isGift && form.isGift.checked), wrap = isG && form.gwrap.checked ? G.wrap || 0 : 0;
    if (gb) { gb.hidden = G.on === false || IX.on; $("[data-wrapfee]").textContent = G.wrap ? "(+" + won(G.wrap) + ")" : "(무료)"; }
    if (IX.on) { var it = sub - bdisc - cdisc + ship, ud = IX.usd > 0 ? Math.ceil((it / IX.usd) * 100) / 100 : 0; // 해외 주문서 (영어)
      $("[data-sum]").innerHTML = "<div><span>Items</span><span>" + krw(sub) + "</span></div>" + (bdisc ? "<div><span>Bundle discount</span><span>−" + krw(bdisc) + "</span></div>" : "") + (cdisc ? "<div><span>Coupon (" + esc(CPN.code) + ")</span><span>−" + krw(cdisc) + "</span></div>" : "") +
        "<div><span>International shipping</span><span>" + (IX.cc ? krw(ship) : "Choose a country") + "</span></div>" + '<div class="tot"><span>Total</span><span>' + krw(it) + "</span></div>" +
        (ud ? '<div class="muted"><span>' + (IX.pm === "PAYPAL" ? "You pay by PayPal" : "About") + "</span><span>US$" + ud.toFixed(2) + "</span></div>" : "");
      barTot(true); tw(d, 0, true); $("[data-pay]").disabled = !ok || !d.pay || !IX.cc; $("[data-pay]").textContent = "Pay now";
      $(".co__msg").textContent = !d.pay ? "Checkout is not available right now. Please try again later." : !ok ? "Please remove items that are not available." : new URLSearchParams(location.search).get("fail") ? "Payment was not completed. Please try again." : "";
      return; }
    $("[data-pay]").textContent = "결제하기";
    $("[data-sum]").innerHTML = "<div><span>상품 금액</span><span>" + won(sub) + "</span></div>" +
      (bdisc ? "<div><span>묶음 할인 (" + BD.n + "개 이상 " + BD.pct + "%)</span><span>−" + won(bdisc) + "</span></div>" : BD.n > 1 && BD.pct > 0 ? '<div class="muted"><span>' + BD.n + "개 이상 담으면 " + BD.pct + "% 할인돼요</span><span></span></div>" : "") +
      (cdisc ? '<div><span>쿠폰 할인 (' + esc(CPN.code) + ")</span><span>−" + won(cdisc) + "</span></div>" : "") +
      "<div><span>배송비</span><span>" + (ship ? won(ship) : "무료") + "</span></div>" + (wrap ? "<div><span>선물 포장</span><span>" + won(wrap) + "</span></div>" : "") +
      '<div class="tot"><span>결제 금액</span><span>' + won(sub - bdisc - cdisc + ship + wrap) + "</span></div>";
    barTot(false); $("[data-pay]").disabled = !ok || !d.pay; tw(d, sub - bdisc - cdisc + ship + wrap);
    $(".co__msg").textContent = !d.pay ? "결제 준비 중이에요. 잠시 뒤 다시 와 주세요." : ok ? (new URLSearchParams(location.search).get("fail") ? "결제가 끝나지 않았어요. 다시 시도해 주세요." : "") : "살 수 없는 상품을 빼고 주문해 주세요.";
  }
  var CPN = null, SUB = 0, DC = null;
  // ── 토스 결제위젯 (한 화면에 카드 + 간편결제 목록): 서버가 위젯 열쇠(wck)를 줄 때만. 못 그리면 원래 결제 수단 고르기로 돌아간다 ──
  var GEO = "", TW = null, TWA = 0, TWB = null, TWF = false;
  function tw(d, amt, off) {
    var box = $("[data-widget]"), kpm = $("[data-kpm]"); if (!box) return;
    if (off) { box.hidden = true; return; }
    if (!d.wck || TWF) { box.hidden = true; if (kpm) kpm.hidden = false; return; }
    box.hidden = false; if (kpm) kpm.hidden = true; TWA = Math.max(0, Math.round(amt || 0));
    if (TW) { TW.setAmount({ currency: "KRW", value: TWA }).catch(function () {}); return; }
    if (TWB) return;
    TWB = tossLoad().then(function () {
      var w = window.TossPayments(d.wck).widgets({ customerKey: window.TossPayments.ANONYMOUS });
      return w.setAmount({ currency: "KRW", value: TWA }).then(function () { return w.renderPaymentMethods({ selector: "#tw-methods", variantKey: d.wv || "widget_Adeuk" }); })
        .then(function () { TW = w; w.renderAgreement({ selector: "#tw-agree", variantKey: d.wa || "AGREEMENT" }).catch(function () {}); return w.setAmount({ currency: "KRW", value: TWA }); });
    }).catch(function (e) { TWF = true; TW = null; box.hidden = true; if (kpm) kpm.hidden = false;
      var c = String((e && e.code) || "UNKNOWN").replace(/[^\w]/g, "").slice(0, 40), m = String((e && e.message) || "").slice(0, 120); if (window.console) console.error("결제 위젯 오류", c, m);
      var n = $("[data-twerr]"); if (n) { n.hidden = false; n.textContent = "결제 위젯을 불러오지 못해 기본 결제 창으로 결제해요. 결제 창에서 카드사나 간편결제를 고를 수 있어요. (위젯 오류: " + c + (m ? ", " + m : "") + ")"; }
      try { fetch("/api/shop/fail", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: "WIDGET_" + c, msg: m }) }).catch(function () {}); } catch (x) {} });
  }
  // ── 주문서 기억: 결제가 안 끝나 돌아와도 다시 쓰지 않게 이 기기에만 하루 저장, 결제가 끝나면 지움 ──
  var FKEY = "ur-shop-form2", FF = ["name", "phone", "email", "zip", "addr1", "addr2", "memo"], FC = ["mkt", "mtoAgree", "mtoAgree2", "agree"];
  function formSave(f) { try { var v = { t: Date.now() }; FF.forEach(function (k) { if (f[k]) v[k] = f[k].value; }); FC.forEach(function (k) { if (f[k]) v[k] = f[k].checked; }); localStorage.setItem(FKEY, JSON.stringify(v)); } catch (e) {} }
  function formLoad(f) { try { var v = JSON.parse(localStorage.getItem(FKEY)); if (!v || Date.now() - v.t > 864e5) { localStorage.removeItem(FKEY); return; }
    FF.forEach(function (k) { if (f[k] && !f[k].value && v[k]) f[k].value = v[k]; }); FC.forEach(function (k) { if (f[k] && v[k]) f[k].checked = true; }); } catch (e) {} }
  function formClear() { try { localStorage.removeItem(FKEY); } catch (e) {} }
  function cpnOf(sub) { // 서버와 같은 계산 (퍼센트는 10원 단위로 내림, 최소 주문 금액 아래면 0)
    if (!CPN || sub < (CPN.min || 0)) return 0;
    return Math.max(0, Math.min(sub, CPN.type === "pct" ? Math.floor((sub * CPN.v) / 1000) * 10 : CPN.v));
  }
  // ── 해외 배송 주문서 [shop-intl]: 관리자에서 켜고 나라별 배송비를 넣어야 보인다. 결제는 토스 해외카드(원화) 또는 페이팔(달러) ──
  var CCN = { US: "United States", CA: "Canada", JP: "Japan", CN: "China", TW: "Taiwan", HK: "Hong Kong", MO: "Macau", SG: "Singapore", MY: "Malaysia", TH: "Thailand", VN: "Vietnam", PH: "Philippines", ID: "Indonesia", IN: "India",
    AU: "Australia", NZ: "New Zealand", GB: "United Kingdom", IE: "Ireland", DE: "Germany", FR: "France", NL: "Netherlands", BE: "Belgium", ES: "Spain", IT: "Italy", PT: "Portugal", AT: "Austria", CH: "Switzerland", SE: "Sweden", NO: "Norway", DK: "Denmark", FI: "Finland", PL: "Poland", CZ: "Czechia",
    AE: "United Arab Emirates", SA: "Saudi Arabia", IL: "Israel", TR: "Turkey", MX: "Mexico", BR: "Brazil", CL: "Chile", AR: "Argentina", ZA: "South Africa" };
  var krw = function (n) { return "KRW " + Math.round(n || 0).toLocaleString("en-US"); };
  function intlUI(d) {
    var f = $("[data-checkout]"), I = (d.cfg || {}).intl || {}, box = $("[data-intlbox]"), out = { on: false };
    if (!f || !box || !f.isIntl) return out;
    var open = !!(I.on && d.pay && (I.card || I.paypal)); box.hidden = !open; if (!open) f.isIntl.checked = false;
    var sel = f.icountry; if (open && sel.options.length < 2) { Object.keys(I.ship || {}).filter(function (k) { return CCN[k]; }).sort(function (a, b) { return CCN[a] < CCN[b] ? -1 : 1; })
      .forEach(function (k) { var o = document.createElement("option"); o.value = k; o.textContent = CCN[k]; sel.appendChild(o); }); }
    if (GEO && open && f.isIntl.checked) { if (!sel.value && Object.prototype.hasOwnProperty.call(I.ship || {}, GEO) && CCN[GEO]) sel.value = GEO; if (I.paypal) { var gp = f.querySelector("[name=ipm][value=PAYPAL]"); if (gp) gp.checked = true; } GEO = ""; }
    var on = open && f.isIntl.checked, km = $("[data-kmkt]"), pc = $("[data-ipm-card]"), pp = $("[data-ipm-pp]"), dy = $("[data-intldays]");
    $("[data-kraddr]").hidden = on; $("[data-intlf]").hidden = !on; $("[data-kpm]").hidden = on; $("[data-ipm]").hidden = !on; if (km) km.hidden = on;
    f.zip.required = f.addr1.required = !on; f.iline1.required = f.icity.required = f.ipostal.required = sel.required = f.email.required = on;
    f.phone.placeholder = on ? "+1 555 123 4567" : "010-0000-0000";
    pc.hidden = !I.card; pp.hidden = !I.paypal;
    if (on && ((f.ipm.value === "PAYPAL" && !I.paypal) || (f.ipm.value !== "PAYPAL" && !I.card))) (I.card ? pc : pp).querySelector("input").checked = true;
    $$("[data-en]").forEach(function (el) { if (!el.hasAttribute("data-ko")) el.setAttribute("data-ko", el.innerHTML); el.innerHTML = on ? el.getAttribute("data-en") : el.getAttribute("data-ko"); });
    if (dy) { dy.hidden = !I.days; dy.textContent = I.days || ""; }
    if (!on) return out;
    return { on: true, cc: sel.value, ship: (I.ship || {})[sel.value], usd: +I.usd || 0, pm: f.ipm.value === "PAYPAL" ? "PAYPAL" : "CARD" };
  }
  var co = $("[data-checkout]");
  if (co && co.isIntl) { if (RE.get("intl")) co.isIntl.checked = true;
    else if (!RE.get("re")) fetch("/api/shop/geo").then(function (r) { return r.json(); }).then(function (g) { // 해외 IP 로 들어오면 해외 주문(영어) + 페이팔을 먼저 골라 둔다. 손님이 국내 주문으로 바꿀 수 있음
      var cc = (g && g.cc) || ""; if (!cc || cc === "KR" || cc === "XX" || cc === "T1" || co.isIntl.checked) return; GEO = cc;
      Promise.all([load(), lite()]).then(function (r) { var I = (r[0].cfg || {}).intl || {}; if (!(I.on && r[0].pay && (I.card || I.paypal))) return; co.isIntl.checked = true; drawCart(r[0], r[1]); }); }).catch(function () {});
    [co.isIntl, co.icountry].concat($$("[name=ipm]", co)).forEach(function (el) { el.addEventListener("change", function () { Promise.all([load(), lite()]).then(function (r) { drawCart(r[0], r[1]); }); }); }); }
  if (co && co.isGift) [co.isGift, co.gwrap].forEach(function (el) { el.addEventListener("change", function () {
    $("[data-giftf]").hidden = !co.isGift.checked; co.gfrom.required = co.gphone.required = co.isGift.checked;
    Promise.all([load(), lite()]).then(function (r) { drawCart(r[0], r[1]); }); }); });
  if (co) {
    formLoad(co); co.addEventListener("input", function () { formSave(co); }); co.addEventListener("change", function () { formSave(co); });
    var allA = $("[data-allagree]", co), agrees = function () { return ["mkt", "mtoAgree", "mtoAgree2", "agree"].map(function (k) { return co[k]; }).filter(function (x) { return x && !x.closest("[hidden]"); }); };
    var allSync = function () { var A = agrees(); if (allA) allA.checked = A.length > 0 && A.every(function (x) { return x.checked; }); }; // 주문서가 아직 숨어 있을 때는 세지 않는다
    if (allA) { allA.addEventListener("change", function (e) { e.stopPropagation(); agrees().forEach(function (x) { x.checked = allA.checked; }); formSave(co); });
      co.addEventListener("change", function (e) { if (e.target !== allA) allSync(); }); setTimeout(allSync, 0); }
    // 카카오 · 구글 로그인 (ur-team.com 의 3D 도구 계정 그대로). 로그인하면 이름 · 이메일 · 지난 배송지를 채운다. 비회원 주문은 그대로.
    (function () { var lb = $("[data-login]", co); if (!lb) return; var home = /^shop\./.test(location.hostname) ? "https://ur-team.com" : "";
      load().then(function (d) { var L = d.login || {}; if (!L.kakao && !L.google) return;
        var nx = encodeURIComponent("/shop/cart/"), k = $("[data-login-k]", lb), g = $("[data-login-g]", lb);
        k.href = home + "/api/auth/kakao/start?next=" + nx; g.href = home + "/api/auth/google/start?next=" + nx; k.hidden = !L.kakao; g.hidden = !L.google; lb.hidden = false;
        [k, g].forEach(function (a) { a.addEventListener("click", function () { formSave(co); }); });
        if (RE.get("login") === "fail") $("[data-login-t]", lb).textContent = "로그인하지 못했어요. 다시 해 보시거나 로그인 없이 주문해 주세요.";
        if (home) return;
        fetch("/api/shop/me", { credentials: "same-origin" }).then(function (r) { return r.json(); }).then(function (me) { if (!me || !me.login) return;
          var x = me.last || {}, put = function (n, v) { if (co[n] && !co[n].value && v) co[n].value = v; };
          put("name", x.name || me.name); put("phone", x.phone); put("email", x.email || me.email); put("zip", x.zip); put("addr1", x.addr1); put("addr2", x.addr2);
          k.hidden = g.hidden = true; $("[data-login-t]", lb).textContent = (me.name ? me.name + "님, " : "") + "로그인돼 있어요." + (me.last ? " 지난 배송지를 채웠어요. 바꿀 곳만 고쳐 주세요." : " 이번에 주문하면 다음부터 배송지를 채워 드려요.");
          formSave(co); }).catch(function () {}); }); })();
    var cb = $("[data-cpn]", co);
    if (cb) cb.onclick = function () {
      var code = co.coupon.value.trim(), cm = $(".cpn__m", co);
      if (!code) { CPN = null; cm.textContent = ""; Promise.all([load(), lite()]).then(function (r) { drawCart(r[0], r[1]); }); return; }
      cb.disabled = true; cm.textContent = "확인하는 중…";
      fetch("/api/shop/coupon?code=" + encodeURIComponent(code)).then(function (r) { return r.json(); }).then(function (j) {
        if (!j.ok) { CPN = null; cm.textContent = nd(j.message || "쓸 수 없는 쿠폰이에요."); }
        else { CPN = j; co.coupon.value = j.code; cm.textContent = SUB < (j.min || 0) ? "상품 금액 " + won(j.min) + " 이상일 때 할인돼요." : (j.type === "pct" ? j.v + "%" : won(j.v)) + " 할인을 적용했어요."; }
        return Promise.all([load(), lite()]).then(function (r) { drawCart(r[0], r[1]); });
      }).catch(function () { cm.textContent = "잠시 뒤 다시 시도해 주세요."; }).then(function () { cb.disabled = false; });
    };
    $("[data-postcode]").onclick = function () {
      var PC = function () { return (window.daum && window.daum.Postcode) || (window.kakao && window.kakao.Postcode); };
      var go = function () { var P = PC(); new P({ oncomplete: function (r) { co.zip.value = r.zonecode; co.addr1.value = r.roadAddress || r.jibunAddress; co.addr2.focus(); } }).open(); };
      if (PC()) return go();
      var s = document.createElement("script"); s.src = "https://t1.kakaocdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js"; s.onload = go;
      s.onerror = function () { co.zip.readOnly = false; co.addr1.readOnly = false; co.zip.focus(); }; document.head.appendChild(s);
    };
    co.addEventListener("submit", function (e) {
      e.preventDefault();
      var m = $(".co__msg"), btn = $("[data-pay]"), f = co, intl = !!(f.isIntl && f.isIntl.checked && !$("[data-intlbox]").hidden), ipm = intl && f.ipm.value === "PAYPAL" ? "PAYPAL" : "CARD";
      if (!intl && (!f.zip.value || !f.addr1.value)) { m.textContent = "주소 찾기로 주소를 넣어 주세요."; var ka = $("[data-kraddr]"); if (ka) ka.scrollIntoView({ block: "center" }); var pb = $("[data-postcode]"); if (pb) pb.focus({ preventScroll: true }); return; }
      if (intl && !f.icountry.value) { m.textContent = "Please choose your country."; return; }
      btn.disabled = true; m.textContent = intl ? "Preparing your order…" : "주문서를 만드는 중…";
      fetch("/api/shop/order", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
        items: cart(), coupon: CPN && cpnOf(SUB) ? CPN.code : "", buyer: { name: f.name.value, phone: f.phone.value, email: f.email.value }, gift: !intl && f.isGift && f.isGift.checked ? { from: f.gfrom.value, phone: f.gphone.value, msg: f.gmsg.value, wrap: f.gwrap.checked } : null,
        zip: intl ? f.ipostal.value : f.zip.value, addr1: intl ? f.iline1.value : f.addr1.value, addr2: intl ? f.iline2.value : f.addr2.value, memo: f.memo.value, agree: f.agree.checked, mtoOk: f.mtoAgree.checked, mtoV: f.mtoAgree.getAttribute("data-v"), mtoOk2: f.mtoAgree2.checked, enOk: !!f.enAgree.checked, enV: f.enAgree.getAttribute("data-v"), mkt: !intl && !!(f.mkt && f.mkt.checked), ref: src(),
        intl: intl ? { country: f.icountry.value, city: f.icity.value, state: f.istate.value, pm: ipm } : null, widget: !intl && !!TW,
      }) }).then(function (r) { return r.json(); }).then(function (o) {
        if (!o.ok) throw new Error(o.message || (intl ? "We couldn't create your order." : "주문서를 만들지 못했어요."));
        ga("begin_checkout", { currency: o.currency || "KRW", value: o.amount, items: cart().map(function (i) { return { item_id: i.sku, item_variant: i.o || undefined, quantity: i.q }; }) }); // GA4 구매 전환
        m.textContent = intl ? "Opening the payment window…" : "결제 창을 여는 중…";
        return tossLoad().then(function () {
          var p = window.TossPayments(o.clientKey).payment({ customerKey: window.TossPayments.ANONYMOUS });
          if (intl) { var base = { orderId: o.orderId, orderName: o.orderName, customerName: f.name.value.slice(0, 40), customerEmail: f.email.value || undefined,
              successUrl: location.origin + "/api/shop/paid?o=" + encodeURIComponent(o.id) + "&t=" + encodeURIComponent(o.t), failUrl: location.origin + B + "/cart/?fail=1&intl=1" };
            if (o.currency === "USD") return p.requestPayment(Object.assign(base, { method: "FOREIGN_EASY_PAY", amount: { currency: "USD", value: o.amount },
              foreignEasyPay: { provider: "PAYPAL", country: o.country, products: [{ name: o.orderName, quantity: 1, unitAmount: o.amount, currency: "USD", description: o.orderName }] } }));
            return p.requestPayment(Object.assign(base, { method: "CARD", amount: { currency: "KRW", value: o.amount }, card: { useInternationalCardOnly: true } })); }
          if (TW && o.w) return TW.setAmount({ currency: "KRW", value: o.amount }).then(function () { return TW.requestPayment({ orderId: o.orderId, orderName: o.orderName,
            customerName: (f.isGift && f.isGift.checked ? f.gfrom : f.name).value.slice(0, 40), customerMobilePhone: (f.isGift && f.isGift.checked ? f.gphone : f.phone).value.replace(/\D/g, ""), customerEmail: f.email.value || undefined,
            successUrl: location.origin + "/api/shop/paid?o=" + encodeURIComponent(o.id) + "&t=" + encodeURIComponent(o.t), failUrl: location.origin + B + "/cart/?fail=1" }); });
          var pm = (f.querySelector("[name=pm]:checked") || {}).value || "CARD";
          return p.requestPayment({ method: "CARD", amount: { currency: "KRW", value: o.amount }, orderId: o.orderId, orderName: o.orderName,
            card: pm === "CARD" ? { flowMode: "DEFAULT" } : { flowMode: "DIRECT", easyPay: pm },
            customerName: (f.isGift && f.isGift.checked ? f.gfrom : f.name).value.slice(0, 40), customerMobilePhone: (f.isGift && f.isGift.checked ? f.gphone : f.phone).value.replace(/\D/g, ""), customerEmail: f.email.value || undefined,
            successUrl: location.origin + "/api/shop/paid?o=" + encodeURIComponent(o.id) + "&t=" + encodeURIComponent(o.t),
            failUrl: location.origin + B + "/cart/?fail=1" });
        });
      }).catch(function (err) { m.textContent = nd(err && err.message) || (intl ? "We couldn't start the payment." : "결제를 시작하지 못했어요."); btn.disabled = false; });
    });
  }
  function ga(name, p) { try { if (window.gtag) window.gtag("event", name, p); } catch (e) {} } // GA4 이벤트 (구글 태그가 없으면 아무것도 안 함)
  function tossLoad() {
    if (window.TossPayments) return Promise.resolve();
    return new Promise(function (ok, no) { var s = document.createElement("script"); s.src = "https://js.tosspayments.com/v2/standard"; s.onload = ok; s.onerror = function () { no(new Error("결제 창을 불러오지 못했어요.")); }; document.head.appendChild(s); });
  }

  // ── 구매 후기 (상품 페이지) ──
  var rvs = $("[data-reviews]");
  if (rvs) fetch("/api/shop/reviews?sku=" + encodeURIComponent(rvs.getAttribute("data-reviews"))).then(function (r) { return r.json(); }).then(function (j) {
    if (!j.n) return;
    var star = function (n) { return '<span class="rv__st" aria-label="별점 ' + n + '점">' + "★★★★★".slice(0, Math.round(n)) + '<i>' + "★★★★★".slice(Math.round(n)) + "</i></span>"; };
    $(".rv__sum", rvs).innerHTML = star(j.avg) + " <b>" + j.avg + "</b> <span class=\"muted\">후기 " + j.n + "개</span>";
    $(".rv__list", rvs).innerHTML = j.rows.map(function (r) { return "<li>" + star(r.s) + "<p>" + esc(r.t) + "</p>" + ((r.ph || []).length ? '<div class="rv__ph">' + r.ph.map(function (p) { var u = "/api/shop/rphoto?id=" + encodeURIComponent(p); return '<a href="' + u + '" target="_blank" rel="noopener"><img src="' + u + '" alt="' + esc(r.n) + ' 님이 올린 사진" loading="lazy" width="96" height="96"></a>'; }).join("") + "</div>" : "") + '<span class="muted">' + esc(r.n) + (r.opt ? ", " + esc(r.opt) : "") + ", " + esc(r.d) + "</span></li>"; }).join("");
    rvs.hidden = false;
  }).catch(function () {});

  // ── 주문 조회 · 결제 완료 화면 ──
  var od = $("[data-order]");
  if (od) {
    var qs = new URLSearchParams(location.search);
    if (qs.get("o") && qs.get("t")) { lookup({ o: qs.get("o"), t: qs.get("t") }); if (qs.get("paid")) saveCart([]); }
    $("[data-lookup]").addEventListener("submit", function (e) { e.preventDefault(); lookup({ no: this.no.value.trim().toUpperCase(), p4: this.p4.value }); });
  }
  function lookup(q) {
    var m = $("[data-lookup] .co__msg"); m.textContent = "찾는 중…";
    fetch("/api/shop/lookup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(q) }).then(function (r) { return r.json(); }).then(function (o) {
      if (!o.ok) { m.textContent = o.error === "busy" ? "잠시 뒤 다시 시도해 주세요." : "주문을 찾지 못했어요. 번호를 다시 확인해 주세요."; return; }
      m.textContent = "";
      if (q.o && new URLSearchParams(location.search).get("paid") && o.status !== "pending" && o.status !== "canceled") { formClear(); var gk = "ga-p-" + o.no; try { if (!localStorage.getItem(gk)) { localStorage.setItem(gk, "1"); // GA4 구매 (한 주문에 한 번)
        ga("purchase", { transaction_id: o.no, currency: "KRW", value: o.total, shipping: o.ship || 0, items: o.items.map(function (i) { return { item_name: i.name, item_variant: i.option || undefined, price: i.price, quantity: i.qty }; }) }); } } catch (e) {} }
      var steps = ["결제 완료", "제작 중", "발송", "배송 중", "배송 완료"], tk = o.trk, moving = tk && tk.ev.length && tk.code !== "INFORMATION_RECEIVED",
        at = { paid: 0, making: 1, shipped: moving ? 3 : 2, done: 4 }[o.status];
      var trail = tk && tk.ev.length ? '<div class="od__trk"><p><b>' + esc(tk.label || "배송 현황") + '</b> <span class="muted">, ' + esc(when(tk.at)) + " 기준</span></p><ol>" +
        tk.ev.map(function (e, i) { return "<li" + (i ? "" : ' class="now"') + "><time>" + esc(when(e.t)) + "</time><span>" + esc(e.s || e.d) + (e.l ? ", " + esc(e.l) : "") + (e.s && e.d && e.d !== e.s ? '<small>' + esc(e.d) + "</small>" : "") + "</span></li>"; }).join("") + "</ol></div>"
        : tk && o.status === "shipped" ? '<p class="muted">택배사에 아직 기록이 없어요. 보통 상품을 맡긴 날 저녁이나 다음 날부터 보여요.</p>' : "";
      od.innerHTML = '<div class="od__card">' + "<h1>" + (o.fresh ? "주문을 받았습니다" : "주문 " + esc(o.no)) + '</h1><p class="muted">주문 번호 <b>' + esc(o.no) + "</b>, " + esc(o.date) + "</p>" +
        (at == null ? '<p><b>' + esc(o.label) + "</b></p>" : '<ol class="od__steps">' + steps.map(function (s, i) { return "<li" + (i <= at ? ' class="on"' : "") + ">" + s + "</li>"; }).join("") + "</ol>") +
        (o.track ? '<p>택배 <b>' + esc(o.carrier) + " " + esc(o.track) + "</b>" + (o.trackUrl ? ', <a href="' + esc(o.trackUrl) + '" target="_blank" rel="noopener">택배사 홈페이지에서 보기</a>' : "") + "</p>" : "") + trail +
        "<table>" + o.items.map(function (i) { return "<tr><td>" + esc(i.name) + (i.option ? ", " + esc(i.option) : "") + " × " + i.qty + "</td><td>" + won(i.price * i.qty) + "</td></tr>"; }).join("") +
        (o.bdisc ? "<tr><td>묶음 할인</td><td>−" + won(o.bdisc) + "</td></tr>" : "") + (o.disc - o.bdisc > 0 ? "<tr><td>쿠폰 할인" + (o.coupon ? " (" + esc(o.coupon) + ")" : "") + "</td><td>−" + won(o.disc - o.bdisc) + "</td></tr>" : "") +
        "<tr><td>배송비</td><td>" + (o.ship ? won(o.ship) : "무료") + "</td></tr>" + (o.wrapFee ? "<tr><td>선물 포장</td><td>" + won(o.wrapFee) + "</td></tr>" : "") + "<tr><td><b>결제 금액</b></td><td><b>" + won(o.total) + "</b></td></tr>" + (o.refunded > 0 ? "<tr><td>환불한 금액</td><td>−" + won(o.refunded) + "</td></tr>" : "") + "</table>" +
        (o.gift ? '<p class="od__gift"><b>선물</b> → ' + esc(o.gift.to) + " 님" + (o.gift.wrap ? ", 선물 포장" : "") + (o.gift.msg ? "<br>메시지 카드: “" + esc(o.gift.msg) + "”" : "") + "</p>" : "") +
        (o.mto && o.status === "paid" ? '<p class="muted">주문 제작 상품이 들어 있어 발송이 조금 늦을 수 있어요.</p>' : "") + (o.days ? '<p class="muted">' + esc(o.days) + "</p>" : "") + cpnBox(o.rvCpn) + (o.receipt ? '<p><a href="' + esc(o.receipt) + '" target="_blank" rel="noopener">카드 영수증 보기</a> <span class="muted">(사업자 지출 증빙으로 쓸 수 있어요)</span></p>' : "") + '<p class="muted">주문 번호와 휴대폰 뒷자리 4자리로 언제든 이 화면을 다시 볼 수 있어요. 취소, 문의는 ' + esc(o.phone) + " 로 연락 주세요.</p></div>";
      var act = "";
      if (o.canCancel) act += '<div class="od__act"><p><b>' + (o.ad ? "지금 바로 취소할 수 있어요" : "제작을 시작하기 전이라 바로 취소할 수 있어요") + (o.cancelBy && !o.ad ? " (" + esc(when(o.cancelBy)) + "까지)" : "") + '.</b> 취소하면 결제한 ' + won(o.total) + '이 전액 환불돼요.' + (o.en ? " 이름을 새기기 시작한 뒤에는 마음이 바뀌어도 취소할 수 없어요." : o.ad ? " 제작이 시작된 뒤에도 발송 전에는 고객센터 " + esc(o.phone) + " 로 알려 주시면 취소해 드려요." : "") + '</p><button type="button" class="btn btn--ghost" data-cancel>주문 취소</button><p class="od__m" role="status" aria-live="polite"></p></div>';
      if (o.canReview) act += '<form class="od__act rvf" data-rvform><p><b>상품은 어떠셨나요?</b> 별점과 짧은 후기를 남겨 주세요. 이름은 첫 글자만 보여요.</p><div class="rvf__stars" role="radiogroup" aria-label="별점">' +
        [5, 4, 3, 2, 1].map(function (n) { return '<label><input type="radio" name="stars" value="' + n + '"' + (n === 5 ? " checked" : "") + '><span aria-hidden="true">★</span><b class="sr">' + n + "점</b></label>"; }).join("") +
        '</div><textarea name="text" rows="3" maxlength="500" required placeholder="예: 부품이 깔끔하고 조립 설명이 쉬웠어요."></textarea><label class="rvf__ph">사진 (선택, 3장까지)<input type="file" name="ph" accept="image/*" multiple></label><button class="btn btn--main">후기 남기기</button><p class="od__m" role="status" aria-live="polite"></p></form>';
      if (o.reviewed) act += '<p class="muted">후기를 남겨 주셔서 고맙습니다.</p>';
      var pre = (o.status === "paid" || o.status === "making") && !o.track; // 이름 새긴 키트 (관리자가 '새김 시작'을 누르면 enAt)
      if (o.enAt) act += '<div class="od__act"><p><b>' + esc(when(o.enAt)) + "에 이름을 새기기 시작했어요.</b> 이제 마음이 바뀌어도 이름을 새긴 키트는 취소하거나 반품할 수 없어요. 글자가 틀렸거나 상품에 문제가 있으면 교환하거나 환불해 드려요." + (pre && !o.enAll ? " 이름을 새기지 않은 다른 상품은 발송 전에 취소할 수 있으니 고객센터 " + esc(o.phone) + " 로 알려 주세요." : "") + "</p></div>";
      else if (o.en && o.status === "making" && pre) act += '<div class="od__act"><p><b>이름을 새기기 전이라 취소할 수 있어요.</b> 고객센터 ' + esc(o.phone) + " 로 알려 주시면 결제한 금액을 모두 돌려 드려요. 이름을 새기기 시작한 뒤에는 마음이 바뀌어도 취소할 수 없어요.</p></div>";
      if (o.ad && !o.en && o.status === "making" && !o.track) act += '<div class="od__act"><p><b>발송 전에는 언제든 취소할 수 있어요.</b> 제작이 시작됐으니 고객센터 ' + esc(o.phone) + ' 로 알려 주세요. 결제한 금액을 모두 돌려 드려요.</p></div>';
      var RK = { defect: "파손, 누락, 다른 상품", exchange: "교환", change: "단순 변심 반품" };
      if (o.ret) act += '<div class="od__act"><p><b>' + esc(RK[o.ret.k] || "교환과 반품") + " 신청" + (o.ret.st === "done" ? "을 처리했어요" : "을 받았어요") + "</b> (" + esc(o.ret.d) + ")" + (o.ret.st === "done" ? "" : ", 1~2일 안에 연락드릴게요. 급하시면 " + esc(o.phone) + " 로 연락 주세요.") + "</p></div>";
      else if (o.canReturn) act += '<details class="od__act"><summary>교환과 반품 신청</summary><form class="retf" data-retform><label class="fld">무엇을 원하세요?<select name="kind"><option value="defect">부품이 깨졌거나 빠졌거나 다른 상품이 왔어요' + (o.en ? ", 글자가 틀려요" : "") + "</option>" + (o.enAt && o.enAll ? "" : '<option value="exchange">다른 색상, 상품으로 바꾸고 싶어요' + (o.enAt ? " (이름 새긴 키트는 빼고)" : "") + "</option>") +
        (o.change7 && !(o.enAt && o.enAll) ? '<option value="change">마음이 바뀌어 반품할래요 (' + (o.ad ? "반품 택배비는 실제 금액만, 최대 10,000원" : "왕복 배송비는 손님 부담") + (o.enAt ? ", 이름 새긴 키트는 빼고" : "") + ')</option>' : "") + '</select></label>' + (o.ad ? '<label class="fld" data-want>어떻게 해결해 드릴까요?<select name="want"><option value="parts">부품만 새로 받기</option><option value="swap">전체 교환</option><option value="refund">환불</option></select></label>' : "") + '<label class="fld">자세한 사유<textarea name="reason" rows="3" maxlength="300" required placeholder="예: 꼬리 부품 하나가 부러져 왔어요. 사진은 카카오톡으로 보낼게요."></textarea></label>' +
        '<p class="muted">' + (o.ad ? "핀을 끼우거나 조립한 뒤에는 마음이 바뀌어도 교환과 반품이 어려워요. 상품에 문제가 있으면 조립한 뒤에도 교환하거나 환불해 드려요." : "조립을 시작해 핀을 끼운 상품은 단순 변심 반품이 어려워요.") + ' 사진이 있으면 신청 뒤 연락드릴 때 보내 주세요.</p><button class="btn btn--main">신청하기</button><p class="od__m" role="status" aria-live="polite"></p></form></details>';
      if (act) od.querySelector(".od__card").insertAdjacentHTML("beforeend", act);
      var cb = od.querySelector("[data-cancel]");
      if (cb) cb.onclick = function () {
        if (!confirm("이 주문을 취소하고 " + won(o.total) + "을 환불할까요? 되돌릴 수 없어요.")) return;
        var mm = cb.nextElementSibling; cb.disabled = true; mm.textContent = "취소하는 중…";
        fetch("/api/shop/cancel", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(q) }).then(function (r) { return r.json(); }).then(function (j) {
          if (j.ok) { mm.textContent = won(j.amount) + " 환불을 마쳤어요. 카드사에 따라 반영까지 며칠 걸릴 수 있어요."; setTimeout(function () { lookup(q); }, 2500); }
          else { mm.textContent = nd(j.message || "취소하지 못했어요."); cb.disabled = false; }
        }).catch(function () { mm.textContent = "잠시 뒤 다시 시도해 주세요."; cb.disabled = false; });
      };
      var tf = od.querySelector("[data-retform]");
      var wt = tf && tf.querySelector("[data-want]"); if (wt) tf.kind.addEventListener("change", function () { wt.hidden = tf.kind.value !== "defect"; });
      if (tf) tf.onsubmit = function (e) {
        e.preventDefault(); var mm = tf.querySelector(".od__m"), bt = tf.querySelector("button"); bt.disabled = true; mm.textContent = "보내는 중…";
        var body = { kind: tf.kind.value, reason: tf.reason.value }; if (tf.want && tf.kind.value === "defect") body.want = tf.want.value; for (var k in q) body[k] = q[k];
        fetch("/api/shop/return", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then(function (r) { return r.json(); }).then(function (j) {
          if (j.ok) lookup(q); else { mm.textContent = nd(j.message || "신청하지 못했어요."); bt.disabled = false; }
        }).catch(function () { mm.textContent = "잠시 뒤 다시 시도해 주세요."; bt.disabled = false; });
      };
      var rf = od.querySelector("[data-rvform]");
      if (rf) rf.onsubmit = function (e) {
        e.preventDefault(); var mm = rf.querySelector(".od__m"), bt = rf.querySelector("button"); bt.disabled = true; mm.textContent = "저장하는 중…";
        var body = { stars: +rf.stars.value, text: rf.text.value }; for (var k in q) body[k] = q[k];
        var fs = Array.prototype.slice.call((rf.ph && rf.ph.files) || [], 0, 3).filter(function (f) { return /^image\//.test(f.type); });
        if (fs.length) mm.textContent = "사진을 줄이는 중…";
        Promise.all(fs.map(shrink)).then(function (ph) { body.photos = ph.filter(Boolean); return fetch("/api/shop/review", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); }).then(function (r) { return r.json(); }).then(function (j) {
          if (j.ok) rf.outerHTML = '<div class="od__act"><p><b>후기를 남겨 주셔서 고맙습니다.</b></p>' + cpnBox(j.coupon) + "</div>"; else { mm.textContent = nd(j.message || "저장하지 못했어요."); bt.disabled = false; }
        }).catch(function () { mm.textContent = "잠시 뒤 다시 시도해 주세요."; bt.disabled = false; });
      };
      $("[data-lookup]").hidden = !!o.fresh;
    }).catch(function () { m.textContent = "잠시 뒤 다시 시도해 주세요."; });
  }
  function cpnBox(c) { // 후기 감사 쿠폰 (한 번 쓰는 코드)
    if (!c || c.used) return "";
    return '<p class="od__cpn">다음 주문에 쓸 수 있는 <b>' + esc(c.label) + "</b> 쿠폰이에요: <code>" + esc(c.code) + "</code> <span class=\"muted\">(" + esc(c.until) + "까지, 한 번, 장바구니의 할인 쿠폰 칸에 넣어 주세요)</span></p>";
  }
  function when(v) { // ISO 시각 · 밀리초 → "12월 5일 14:30" (한국 시간)
    var d = new Date(typeof v === "number" ? v : String(v)); if (isNaN(d)) return "";
    var k = new Date(d.getTime() + 9 * 3600e3); return (k.getUTCMonth() + 1) + "월 " + k.getUTCDate() + "일 " + ("0" + k.getUTCHours()).slice(-2) + ":" + ("0" + k.getUTCMinutes()).slice(-2);
  }
  // 가운뎃점(·)은 쇼핑몰 화면에 쓰지 않는다 (사장님 규칙). 서버 · 관리자 설정에서 온 글도 여기서 쉼표로 바꾼다
  function nd(t) { return String(t == null ? "" : t).replace(/\s*·\s*/g, ", "); }
  window.urNd = nd;
  function esc(t) { return nd(t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  // 사진 · 영상 가져가기 막기: 오른쪽 단추, 끌어서 저장, 페이지 저장. 글 쓰는 칸과 골라 둔 글자(주문 번호 복사)는 그대로 쓴다.
  // 화면 캡처는 웹에서 막을 수 없어 영상 로고로 표시한다. 인쇄할 때 사진 숨기기는 tone.css.
  if (document.body.classList.contains("ax")) {
    var pic = function (t) { return t && t.closest && t.closest("img, picture, video, canvas"); };
    document.addEventListener("contextmenu", function (e) {
      var t = e.target.nodeType === 1 ? e.target : e.target.parentElement;
      if (!pic(t) && ((t && t.closest("input, textarea, select, [contenteditable]")) || String(getSelection()))) return;
      e.preventDefault();
    });
    document.addEventListener("dragstart", function (e) { if (pic(e.target) || (e.target.querySelector && e.target.querySelector("img, video, canvas"))) e.preventDefault(); });
    document.addEventListener("keydown", function (e) { if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === "KeyS") e.preventDefault(); });
    var lock = function (v) { v.disablePictureInPicture = true; v.disableRemotePlayback = true; v.setAttribute("controlslist", "nodownload noremoteplayback"); };
    $$("video").forEach(lock);
    document.addEventListener("play", function (e) { if (e.target.tagName === "VIDEO") lock(e.target); }, true);
  }
})();

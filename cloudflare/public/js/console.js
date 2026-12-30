// 운영사 콘솔 공통: 빠른 찾기(/ 또는 Ctrl K) · 키와 연결 칸 하나씩 보기 · 붙여넣은 값 바로 확인.
// 자바스크립트가 꺼져 있어도 메뉴와 열쇠 칸은 모두 그대로 쓸 수 있다(찾기 단추만 숨는다).
(function () {
  "use strict";
  var opener = document.querySelector("[data-find]");
  var nav = document.querySelector(".console-side nav");

  // 휴대폰에서는 위쪽 메뉴가 옆으로 넘어간다. 지금 화면의 칸이 가려져 있으면 보이게 옮긴다.
  var more = document.querySelector(".nx-more"), here = more && more.querySelector("a.on");
  if (here && more.scrollWidth > more.clientWidth) more.scrollLeft = here.offsetLeft - (more.clientWidth - here.offsetWidth) / 2;

  // ---------- 빠른 찾기 ----------
  var box = null, items = null, at = 0, last = null;
  function base() {
    var out = [], seen = {};
    if (nav) nav.querySelectorAll("a[href]").forEach(function (a) {
      var h = a.getAttribute("href"), t = (a.querySelector("span:not(.side-badge)") || a).textContent.replace(/\s+/g, " ").trim();
      if (!t || a.classList.contains("nx-logo") || seen[h]) return;
      seen[h] = 1; out.push({ t: t, h: h, k: "메뉴", a: a });
    });
    document.querySelectorAll(".nx-keylist a b").forEach(function (b) { out.push({ t: b.textContent + " 키", h: b.parentNode.getAttribute("href"), k: "키와 연결", a: b.parentNode }); });
    return out;
  }
  function close() { if (!box) return; box.remove(); box = null; document.body.style.overflow = ""; if (last) last.focus(); }
  function open() {
    if (box) return;
    last = document.activeElement;
    items = base();
    box = document.createElement("div");
    box.className = "nx-pal"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-label", "빠른 찾기");
    box.innerHTML = '<div><label><span aria-hidden="true">⌕</span><input type="text" placeholder="고객 이름이나 화면 이름" aria-label="찾을 이름" autocomplete="off" spellcheck="false"></label><ul></ul><p>위아래 화살표로 고르고 Enter 로 열어요. Esc 로 닫아요.</p></div>';
    document.body.appendChild(box); document.body.style.overflow = "hidden";
    var q = box.querySelector("input"), ul = box.querySelector("ul");
    function draw() {
      var s = q.value.trim().toLowerCase(), hit = items.filter(function (x) { return x.t.toLowerCase().indexOf(s) >= 0; }).slice(0, 12);
      at = Math.min(at, Math.max(0, hit.length - 1));
      ul.textContent = "";
      hit.forEach(function (x, i) {
        var li = document.createElement("li"), a = document.createElement("a"), sm = document.createElement("small");
        a.href = x.h; a.textContent = x.t; if (i === at) a.className = "on"; sm.textContent = x.k; a.appendChild(sm);
        a.addEventListener("click", function (e) { if (x.a && x.a.isConnected) { e.preventDefault(); close(); x.a.click(); } else close(); });
        li.appendChild(a); ul.appendChild(li);
      });
      if (!hit.length) { var li = document.createElement("li"); li.style.padding = "12px"; li.textContent = "찾는 이름이 없어요. 이름의 일부만 넣어도 돼요."; ul.appendChild(li); }
    }
    q.addEventListener("input", function () { at = 0; draw(); });
    box.addEventListener("keydown", function (e) {
      var n = ul.querySelectorAll("a").length;
      if (e.key === "Escape") { e.preventDefault(); close(); }
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); if (n) { at = (at + (e.key === "ArrowDown" ? 1 : n - 1)) % n; draw(); } }
      else if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); var a = ul.querySelectorAll("a")[at]; if (a) a.click(); }
      else if (e.key === "Tab") { e.preventDefault(); q.focus(); }
    });
    box.addEventListener("click", function (e) { if (e.target === box) close(); });
    draw(); q.focus();
    // 고객 이름은 열 때 한 번만 받아 온다. 못 받으면 메뉴만으로 찾는다.
    fetch("/super/find", { credentials: "same-origin", headers: { accept: "application/json" } }).then(function (r) { return r.ok && /json/.test(r.headers.get("content-type") || "") ? r.json() : { items: [] }; })
      .then(function (d) { if (!box) return; items = items.concat((d.items || []).filter(function (x) { return x && /^\/super\//.test(x.h); })); draw(); }).catch(function () {});
  }
  if (opener) {
    opener.hidden = false;
    opener.addEventListener("click", open);
    document.addEventListener("keydown", function (e) {
      var t = e.target, typing = t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
      if ((e.key === "k" || e.key === "K") && (e.ctrlKey || e.metaKey)) { e.preventDefault(); open(); }
      else if (e.key === "/" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); open(); }
    });
  }

  // ---------- 키와 연결 ----------
  var keys = document.querySelector("[data-keys]");
  if (!keys) return;
  var links = keys.querySelectorAll(".nx-keylist a"), panels = keys.querySelectorAll(".nx-key"), KEY = "nx-key";
  function pick(id) {
    var ok = false;
    panels.forEach(function (p) { var on = p.id === id; p.classList.toggle("on", on); if (on) ok = true; });
    if (!ok) return false;
    links.forEach(function (a) { var on = a.getAttribute("href") === "#" + id; a.classList.toggle("on", on); if (on) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current"); });
    try { sessionStorage.setItem(KEY, id); } catch (e) {}
    return true;
  }
  keys.classList.add("is-one");
  var first = ""; try { first = sessionStorage.getItem(KEY) || ""; } catch (e) {}
  var bad = keys.querySelector(".nx-keylist .nx-tag.is-bad");
  if (!(/^#k-/.test(location.hash) && pick(location.hash.slice(1))) && !(first && pick(first))) pick(bad ? bad.parentNode.getAttribute("href").slice(1) : panels[0].id);
  // 콘솔 어디서든 #k-… 로 오는 링크: 묶음은 super-tabs.js 가 열고, 여기서는 그 칸을 고른다(먼저 듣는다)
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest('a[href^="#k-"]');
    if (a) pick(a.getAttribute("href").slice(1));
  }, true);

  // 붙여넣은 값이 그 칸의 값이 맞는지 저장하기 전에 말해 준다. 값은 어디로도 보내지 않는다.
  function wrong(name, v) {
    if (/^META_(ACCESS|SANDBOX)_TOKEN$/.test(name)) {
      if (/^[0-9a-f]{32}$/i.test(v)) return "이건 앱 시크릿이에요. 토큰은 EAA 로 시작하고 훨씬 길어요.";
      if (/^\d{10,20}$/.test(v)) return "이건 앱 ID예요. 토큰은 EAA 로 시작하고 훨씬 길어요.";
      if (/^EAA/.test(v) && v.length < 100) return "토큰이 중간에 잘렸어요. " + v.length + "자만 들어왔어요. 복사 단추로 전체를 다시 복사해 주세요.";
    }
    if (name === "META_APP_SECRET" && /^EAA/.test(v)) return "이건 토큰이에요. 위 토큰 칸에 넣어 주세요.";
    if (/^TOSS_/.test(name) && /_g(ck|sk)_/.test(v)) return "이건 결제위젯 키예요. API 개별 연동 키를 넣어 주세요.";
    if (name === "TOSS_CLIENT_KEY" && /_sk_/.test(v)) return "이건 시크릿 키예요. 아래 칸에 넣어 주세요.";
    if (name === "TOSS_SECRET_KEY" && /_ck_/.test(v)) return "이건 클라이언트 키예요. 위 칸에 넣어 주세요.";
    if (/\s/.test(v)) return "가운데에 빈칸이 있어요. 다시 복사해 주세요.";
    return "이 칸에 맞는 모양이 아니에요. 아래 설명을 보고 다시 복사해 주세요.";
  }
  keys.querySelectorAll("input[data-key]").forEach(function (el) {
    var say = el.parentNode.querySelector(".nx-say"), re;
    try { re = new RegExp(el.getAttribute("data-key"), el.getAttribute("data-flags") || ""); } catch (e) { return; }
    el.addEventListener("input", function () {
      var v = el.value.trim(), cut = /^META_(ACCESS|SANDBOX)_TOKEN$/.test(el.name) && v.length < 100, ok = re.test(v) && !cut;
      el.classList.toggle("is-good", !!v && ok); el.classList.toggle("is-wrong", !!v && !ok);
      say.hidden = !v; say.classList.toggle("is-bad", !ok);
      say.textContent = !v ? "" : ok ? "모양이 맞아요. 저장하면 바로 켜져요." : wrong(el.name, v);
    });
  });
})();

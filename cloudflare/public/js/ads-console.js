// 운영사 콘솔 · 광고 리포트(/super/ads) — 링크 복사 · 고객 검색.
// 인라인 스크립트를 쓰지 않는다(CSP script-src 'self').
(function () {
  "use strict";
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
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-copy]");
    if (!b) return;
    var text = b.getAttribute("data-copy") || "";
    var done = function () { var t = b.textContent; b.textContent = "복사됨"; setTimeout(function () { b.textContent = t; }, 1500); };
    copyText(text, done);
  });
  var q = document.querySelector("[data-ads-filter]");
  if (q) q.addEventListener("input", function () {
    var v = q.value.trim().toLowerCase();
    document.querySelectorAll(".ads-client").forEach(function (el) {
      el.hidden = !!v && (el.getAttribute("data-search") || "").indexOf(v) < 0;
    });
  });
})();

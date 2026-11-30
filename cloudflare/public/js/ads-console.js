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

  // 쿠팡 보고서 올리기 — 파일은 이 브라우저 안에서만 읽고 계산한다. 서버로는 결과(JSON)만 간다.
  // (파일 칸에는 name 이 없어 폼을 보내도 파일 자체는 실리지 않는다)
  document.addEventListener("change", function (e) {
    var input = e.target;
    if (!input.matches || !input.matches("[data-ads-coupang-file]") || !input.files || !input.files[0]) return;
    var form = input.closest("form"), msg = form.querySelector("[data-ads-coupang-msg]"), file = input.files[0];
    var say = function (t, bad) { msg.textContent = t; msg.className = "ads-small " + (bad ? "ads-down" : "ads-muted"); };
    if (!window.AdsXlsx || !window.AdsAnalyze) { say("계산 도구를 불러오지 못했습니다. 새로고침해 주세요.", true); return; }
    say("계산 중… " + file.name);
    file.arrayBuffer().then(function (buf) { return window.AdsXlsx.read(new Uint8Array(buf), file.name); }).then(function (sheets) {
      var parsed = window.AdsAnalyze.parse(sheets, "coupang");
      var s = { margin: Number(form.getAttribute("data-margin")) || 25, organic: Number(form.getAttribute("data-organic")) || 0,
        minClicks: Number(form.getAttribute("data-min-clicks")) || 30, vat: true, basis: "dSales14", unitMargins: {} };
      var json = JSON.stringify(window.AdsAnalyze.coupangReport(parsed, s, file.name));
      if (new Blob([json]).size > 1000000) throw new Error("결과가 너무 큽니다. 기간을 줄여 다시 받아 주세요.");
      form.querySelector('input[name="report"]').value = json;
      input.value = "";
      say("저장하는 중…");
      form.submit();
    }).catch(function (err) { input.value = ""; say((err && err.message) || "파일을 읽지 못했습니다.", true); });
  });
  var q = document.querySelector("[data-ads-filter]");
  if (q) q.addEventListener("input", function () {
    var v = q.value.trim().toLowerCase();
    document.querySelectorAll(".ads-client").forEach(function (el) {
      el.hidden = !!v && (el.getAttribute("data-search") || "").indexOf(v) < 0;
    });
  });
})();

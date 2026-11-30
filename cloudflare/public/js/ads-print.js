// 월말 보고서 — 'PDF로 저장 · 인쇄' 단추. 인라인 스크립트를 쓰지 않는다(CSP).
(function () {
  "use strict";
  document.addEventListener("click", function (e) {
    if (e.target.closest && e.target.closest("[data-print]")) window.print();
  });
})();

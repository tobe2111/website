// 월말 보고서, 'PDF로 저장 · 인쇄' 단추. 인라인 스크립트를 쓰지 않는다(CSP).
(function () {
  "use strict";
  document.addEventListener("click", function (e) {
    // 화면 공통 스크립트(app.js)가 먼저 인쇄 창을 열었으면 다시 열지 않는다
    if (!e.defaultPrevented && e.target.closest && e.target.closest("[data-print]")) window.print();
  });
})();

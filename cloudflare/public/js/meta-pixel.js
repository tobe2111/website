// 모집 랜딩의 메타 픽셀: 방문(PageView) · 상담 신청 완료(Lead) · 전화 누름(Contact)만 보냅니다.
//
// 우리 보안 정책은 페이지 안에 직접 쓴 스크립트를 막으므로 메타의 설치 코드를 이 파일로 옮겼습니다.
// 성함 · 연락처 · 문의 내용은 넘기지 않습니다. 화면의 버튼 글자 등을 스스로 모으는 '자동 설정'도 끕니다.
// 여기서 무엇이 실패해도 상담 신청은 그대로 되어야 합니다.
(function () {
  "use strict";
  var el = document.currentScript, id = el && el.getAttribute("data-pixel-id");
  if (!/^\d{8,20}$/.test(id || "")) return;
  // 방문자가 브라우저에서 추적 거부를 켰으면 보내지 않습니다
  if (navigator.globalPrivacyControl === true) return;

  // 신청이 끝나면 서버가 주소에 lead=번호를 한 번 붙여 줍니다. 읽고 바로 지워 새로고침 · 공유로 또 세지 않게 합니다.
  var lead = "";
  try {
    var u = new URL(location.href);
    lead = u.searchParams.get("lead") || "";
    if (lead) { u.searchParams.delete("lead"); history.replaceState(history.state, "", u.pathname + u.search + u.hash); }
    if (!/^lead-[a-f0-9-]{36}$/.test(lead)) lead = "";
    if (lead && sessionStorage.getItem("px_lead") === lead) lead = "";
    if (lead) sessionStorage.setItem("px_lead", lead);
  } catch (e) { /* 저장소를 막은 브라우저: 중복은 메타가 같은 번호로 걸러 줍니다 */ }

  if (!window.fbq) {
    var n = window.fbq = function () { if (n.callMethod) n.callMethod.apply(n, arguments); else n.queue.push(arguments); };
    if (!window._fbq) window._fbq = n;
    n.push = n; n.loaded = true; n.version = "2.0"; n.queue = [];
    var s = document.createElement("script");
    s.async = true; s.src = "https://connect.facebook.net/en_US/fbevents.js";
    document.head.appendChild(s);
  }
  window.fbq("set", "autoConfig", false, id);
  window.fbq("init", id);
  window.fbq("track", "PageView");
  if (lead) window.fbq("track", "Lead", {}, { eventID: lead });

  var called = false;
  document.addEventListener("click", function (e) {
    var a = e.target && e.target.closest && e.target.closest('a[href^="tel:"]');
    if (a && !called) { called = true; window.fbq("track", "Contact"); }
  });
})();

// 가맹 상담 폼, 광고 출처 보강.
// 서버가 주소의 utm_* 를 이미 심어 두었고, 여기서는 자바스크립트가 있어야만 알 수 있는 값을 채운다:
//   ① 유입 페이지(document.referrer) ② 주소에 utm 이 있는데 서버 값이 비어 있는 경우(캐시된 HTML)
// 실패해도 폼은 그대로 동작해야 한다, 계측이 접수를 막으면 본말전도다.
(function () {
  "use strict";
  try {
    var form = document.getElementById("leadForm");
    if (!form) return;
    var set = function (name, value) {
      var el = form.querySelector('[data-track="' + name + '"]');
      if (el && !el.value && value) el.value = String(value).slice(0, 200);
    };
    var q = new URLSearchParams(location.search);
    var names = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "ad_id"], got = {}, any = false;
    names.forEach(function (k) { got[k] = q.get(k) || ""; if (got[k]) any = true; });
    // ③ 매장 목록을 보고 돌아오거나 연락처를 잘못 넣어 화면이 다시 뜨면 주소에서 광고 값이 사라진다.
    //    이 탭에서만 기억해 두었다가 채운다. 새 광고 주소로 오면 통째로 바꾼다(두 광고의 값이 섞이지 않게).
    var key = "lead_utm:" + (form.getAttribute("action") || "");
    try {
      if (any) sessionStorage.setItem(key, JSON.stringify(got));
      else got = JSON.parse(sessionStorage.getItem(key) || "{}") || {};
    } catch (e) { /* 저장소를 막은 브라우저 */ }
    names.forEach(function (k) { set(k, got[k]); });
    // 같은 사이트 안에서 넘어온 이동은 '유입'이 아니다, 외부에서 온 것만 기록한다.
    var ref = document.referrer || "";
    if (ref && ref.indexOf(location.origin) !== 0) set("referrer", ref);
  } catch (e) { /* 계측 실패는 조용히 넘어간다 */ }
})();

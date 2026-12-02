// 계약서 서식 화면의 '계약서 양식 477종' — 이름으로 찾으면 맞는 분류를 펼치고 나머지는 숨긴다.
(function () {
  var q = document.querySelector("[data-lib-q]");
  if (!q) return;
  var cats = [].slice.call(document.querySelectorAll("[data-lib-cat]"));
  var n = document.querySelector("[data-lib-n]");
  q.addEventListener("input", function () {
    var v = q.value.replace(/\s+/g, "").toLowerCase(), shown = 0;
    cats.forEach(function (c) {
      var hit = 0;
      [].slice.call(c.querySelectorAll("li[data-search]")).forEach(function (li) {
        var ok = !v || li.getAttribute("data-search").indexOf(v) >= 0;
        li.hidden = !ok; if (ok) hit++;
      });
      c.hidden = !hit; c.open = !!v && hit > 0; shown += hit;
    });
    if (n) n.textContent = v ? shown + "종" : "";
  });
})();

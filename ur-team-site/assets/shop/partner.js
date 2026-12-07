// 입점 신청서 (/shop/partners/) → POST /api/shop/partner-apply (JSON). 서버(_worker.js [shop-partner])가 다시 검사하고 사장님께 알린다.
(function () {
  var f = document.querySelector("[data-papply]"); if (!f) return;
  var msg = f.querySelector(".pt-msg"), btn = f.querySelector(".pt-send");
  function say(t, ok) { msg.textContent = t; msg.className = "pt-msg " + (ok ? "ok" : "err"); }
  f.addEventListener("submit", function (e) {
    e.preventDefault();
    var v = function (n) { var el = f.elements[n]; return el ? String(el.value || "").trim() : ""; };
    if (!v("brand") || !v("person") || !v("phone") || !v("email") || v("summary").length < 10) return say("* 표시한 칸을 채워 주세요. 상품 소개는 10자 이상이에요.");
    if (!f.elements.agree.checked) return say("개인정보 수집 · 이용에 동의해 주세요.");
    var body = { website: v("website"), brand: v("brand"), person: v("person"), phone: v("phone"), email: v("email"), web: v("web"), cat: v("cat"), summary: v("summary"), price: v("price"), agree: true };
    btn.disabled = true; say("보내는 중…", true);
    fetch("/api/shop/partner-apply", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return { ok: false }; }); })
      .then(function (j) {
        btn.disabled = false;
        if (j.ok) { f.classList.add("done"); say("신청서를 받았어요. 검토한 뒤 담당자가 연락드릴게요. 고맙습니다!", true); }
        else say(j.message || "보내지 못했어요. 잠시 뒤 다시 해 주세요.");
      })
      .catch(function () { btn.disabled = false; say("보내지 못했어요. 인터넷 연결을 확인해 주세요."); });
  });
})();

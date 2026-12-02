// 알림톡 · 전자계약 잔액을 카드로 바로 충전 — 토스페이먼츠 일반 결제창.
// 단추의 data- 값(클라이언트 키 · 주문번호 · 금액 · 돌아올 주소)은 서버가 채운다. 카드번호는 토스 창에만 들어간다.
// 결제가 끝나면 토스가 success 주소로 paymentKey · orderId · amount 를 붙여 보내고, 서버가 승인한 뒤 충전한다.
(function () {
  var btns = document.querySelectorAll("[data-toss-pay]");
  if (!btns.length) return;
  Array.prototype.forEach.call(btns, function (b) {
    b.addEventListener("click", function () {
      if (typeof window.TossPayments !== "function") {
        alert("결제 창을 불러오지 못했습니다. 잠시 뒤 새로고침해 주세요. (광고 차단 프로그램이 막고 있을 수 있습니다)");
        return;
      }
      var origin = location.origin;
      var opts = {
        method: "CARD",
        amount: { currency: "KRW", value: Number(b.getAttribute("data-amount")) },
        orderId: b.getAttribute("data-order"),
        orderName: b.getAttribute("data-order-name") || "충전",
        successUrl: origin + b.getAttribute("data-success"),
        failUrl: origin + b.getAttribute("data-fail"),
      };
      var email = b.getAttribute("data-email"), name = b.getAttribute("data-name");
      if (email) opts.customerEmail = email;
      if (name) opts.customerName = name;
      b.disabled = true;
      try {
        var payment = window.TossPayments(b.getAttribute("data-ck")).payment({ customerKey: window.TossPayments.ANONYMOUS });
        Promise.resolve(payment.requestPayment(opts)).catch(function (e) {
          b.disabled = false;
          if (e && (e.code === "USER_CANCEL" || e.code === "PAY_PROCESS_CANCELED")) return;
          alert((e && e.message) || "결제 창을 열지 못했습니다.");
        });
      } catch (e) {
        b.disabled = false;
        alert((e && e.message) || "결제 창을 열지 못했습니다.");
      }
    });
  });
})();

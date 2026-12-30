// 한 번짜리 결제 창 (카드 + 간편결제 한 화면). AI 3D 추가 횟수 · 작가 모델 파일이 같이 쓴다.
// 서버가 위젯 정보(j.w = { ck, v, a })를 주면 토스 결제위젯을 창에 그리고, 없거나 못 그리면 예전 결제창으로 연다.
// 위젯으로 낸 주문은 주문 번호 끝에 '-W' 를 붙인다 → 서버가 위젯 시크릿 키로 승인 (_worker.js oidW)
(() => {
  const d = document, el = (t, a = {}, kids = []) => { const e = d.createElement(t); for (const [k, v] of Object.entries(a)) { if (k === "text") e.textContent = v; else e.setAttribute(k, v); } e.append(...kids); return e; };
  const cancel = () => Object.assign(new Error("결제를 취소했어요."), { code: "USER_CANCEL" });
  const isCancel = (e) => /CANCEL/.test((e && e.code) || "");
  const sdk = () => typeof window.TossPayments === "function" ? Promise.resolve() : new Promise((ok, no) => { const s = el("script", { src: "https://js.tosspayments.com/v2/standard" }); s.onload = ok; s.onerror = () => no(new Error("결제 창을 불러오지 못했습니다. 새로고침해 주세요. (광고 차단 프로그램이 막고 있을 수 있습니다)")); d.head.append(s); });
  const CSS = ".utpay{width:min(480px,calc(100vw - 24px));max-width:none;max-height:calc(100dvh - 24px);margin:auto;padding:20px;border:0;border-radius:14px;background:#fff;color:#111418;overflow:auto;box-sizing:border-box;outline:0}.utpay-bg{position:fixed;inset:0;z-index:9000;display:flex;background:rgba(17,20,24,.55)}.utpay__h{display:flex;gap:12px;align-items:flex-start;justify-content:space-between}.utpay__h b{display:block;font-size:22px;line-height:1.3}.utpay__h span{display:block;font-size:14px;color:#5b6470;overflow-wrap:anywhere}.utpay__x{flex:none;width:44px;height:44px;margin:-10px -10px 0 0;border:0;background:none;font-size:26px;line-height:1;color:#5b6470;cursor:pointer}.utpay__m{min-height:180px;margin:8px -10px 0}.utpay__go{width:100%;min-height:52px;margin-top:12px;border:0;border-radius:8px;background:#1747e8;color:#fff;font:inherit;font-weight:700;font-size:17px;cursor:pointer}.utpay__go:disabled{opacity:.55;cursor:default}.utpay__s{margin:10px 0 0;font-size:14px;color:#5b6470;min-height:1.4em}";
  function sheet(j, opts) {
    return new Promise((ok, no) => {
      if (!d.getElementById("utpay-css")) d.head.append(el("style", { id: "utpay-css", text: CSS }));
      const won = Number(j.amount).toLocaleString("ko-KR") + "원", x = el("button", { type: "button", class: "utpay__x", "aria-label": "닫기", text: "×" }), m = el("div", { id: "utpay-m" }), a = el("div", { id: "utpay-a" }),
        go = el("button", { type: "button", class: "utpay__go", text: won + " 결제하기" }), s = el("p", { class: "utpay__s", role: "status", text: "결제 방법을 불러오는 중이에요" });
      const D = el("div", { class: "utpay", role: "dialog", "aria-modal": "true", "aria-label": "결제", tabindex: "-1" }, [el("div", { class: "utpay__h" }, [el("div", {}, [el("span", { text: j.orderName }), el("b", { text: won })]), x]), el("div", { class: "utpay__m" }, [m, a]), go, s]);
      // <dialog> 의 showModal 은 쓰지 않는다: 맨 위 층을 차지해 토스가 페이지에 띄우는 다음 창(카드사 · 간편결제)이 뒤에 가려진다
      const B = el("div", { class: "utpay-bg" }, [D]), back = d.activeElement, rest = [...d.body.children].filter((e) => !e.inert && !/^(SCRIPT|STYLE)$/.test(e.tagName));
      const front = (on) => { rest.forEach((e) => { e.inert = on; }); B.style.zIndex = on ? "" : "1"; }; // 토스 창이 떠 있는 동안에는 뒤로 물러난다
      let done = false; const esc = (e) => { if (e.key === "Escape") end(no, cancel()); };
      const end = (f, v) => { if (done) return; done = true; d.removeEventListener("keydown", esc); front(true); rest.forEach((e) => { e.inert = false; }); B.remove(); if (back && back.focus) back.focus(); f(v); };
      go.disabled = true; x.onclick = () => end(no, cancel()); d.addEventListener("keydown", esc);
      d.body.append(B); front(true); D.focus({ preventScroll: true });
      const fail = (e) => { console.error("결제 위젯 오류", e && e.code, e && e.message);
        fetch("/api/shop/fail", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: "WIDGET_T_" + String((e && e.code) || "UNKNOWN").replace(/\W/g, "").slice(0, 30), msg: String((e && e.message) || "").slice(0, 120) }) }).catch(() => {});
        end(ok, "window"); };
      const t = setTimeout(() => fail(new Error("timeout")), 15000);
      (async () => {
        const w = window.TossPayments(j.w.ck).widgets({ customerKey: window.TossPayments.ANONYMOUS });
        await w.setAmount({ currency: "KRW", value: j.amount });
        await w.renderPaymentMethods({ selector: "#utpay-m", variantKey: j.w.v }); await w.renderAgreement({ selector: "#utpay-a", variantKey: j.w.a });
        clearTimeout(t); if (done) return; go.disabled = false; s.textContent = "한 번만 결제돼요.";
        go.onclick = async () => { go.disabled = true; s.textContent = "결제 창을 여는 중이에요"; front(false);
          try { await w.requestPayment({ ...opts, orderId: j.orderId + "-W", orderName: j.orderName }); }
          catch (e) { front(true); go.disabled = false; s.textContent = isCancel(e) ? "결제 창을 닫으셨어요. 다시 누르면 이어서 결제할 수 있어요." : (e && e.message) || "결제 창을 열지 못했어요. 다시 눌러 주세요."; } };
      })().catch((e) => { clearTimeout(t); if (!done) fail(e); });
    });
  }
  window.utPay = async (j) => {
    await sdk();
    const opts = { successUrl: j.successUrl, failUrl: j.failUrl }; if (j.customerEmail) opts.customerEmail = j.customerEmail; if (j.customerName) opts.customerName = j.customerName;
    if (j.w && (await sheet(j, opts)) !== "window") return;
    await window.TossPayments(j.clientKey).payment({ customerKey: j.customerKey || window.TossPayments.ANONYMOUS }).requestPayment({ ...opts, method: "CARD", amount: { currency: "KRW", value: j.amount }, orderId: j.orderId, orderName: j.orderName });
  };
})();

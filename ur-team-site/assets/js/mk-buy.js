// 작가 판매 모델 페이지: 사진 넘기기 · 사기(토스 결제) · 산 뒤 내려받기와 '유어팀에서 출력하기'. 서버: _worker.js [mk]
(() => {
  const d = document, root = d.querySelector("[data-mk]"); if (!root) return;
  const box = root.querySelector("[data-mk-box]"), id = root.dataset.mk, price = +root.dataset.price, P = new URLSearchParams(location.search);
  const main = d.querySelector("[data-mk-main]"); d.querySelectorAll("[data-mk-img]").forEach((b) => b.addEventListener("click", () => { main.src = b.dataset.mkImg; }));
  const won = (n) => Number(n || 0).toLocaleString("ko-KR") + "원";
  const el = (t, a = {}, kids = []) => { const e = d.createElement(t); for (const [k, v] of Object.entries(a)) { if (k === "text") e.textContent = v; else e.setAttribute(k, v); } e.append(...kids); return e; };
  const MSG = { fail: "결제를 마치지 못했어요. 다시 시도해 주세요.", payfail: "결제 승인에 실패했어요. 카드 한도 · 상태를 확인해 주세요.", unknown: "결제 결과를 확인하지 못했어요. 잠시 뒤 새로고침해 주세요.", mismatch: "주문 정보가 맞지 않아요. 다시 시도해 주세요." };
  async function bought(o) {
    const j = await fetch("/api/mk/order/" + o).then((r) => r.json()).catch(() => null);
    if (!j || !j.ok) { box.replaceChildren(el("p", { class: "mm-note", text: j && j.refunded ? "환불된 주문이에요. 파일 내려받기와 출력 의뢰는 닫혔습니다. 다시 사시려면 새로 결제해 주세요." : "주문을 찾지 못했어요. 유어팀에 문의해 주세요." })); return; }
    const [oid, tok] = o.split(".");
    const ok = el("div", { class: "mk-ok" }, [el("b", { text: "결제가 끝났어요. 파일을 내려받으세요." }), el("span", { class: "mm-note", text: `내려받기 ${j.left}번 남음 · ${new Date(j.until).toLocaleDateString("ko-KR")}까지. 이 주소를 즐겨찾기해 두면 다시 받을 수 있어요.` })]);
    for (const f of j.files) ok.append(el("a", { class: "btn btn--blue", href: `/api/mk/dl/${oid}/${tok}/${f.n}`, text: `${f.name} 내려받기` }));
    if (j.receipt) ok.append(el("a", { href: j.receipt, target: "_blank", rel: "noopener", text: "카드 영수증" }));
    const pf = el("form", { class: "mk-form" }, [el("b", { text: "유어팀에서 바로 출력하기" }), el("span", { class: "mm-note", text: "파일은 유어팀이 이미 갖고 있어요. 원하는 크기 · 색 · 소재 · 수량만 적어 주시면 견적을 보내 드립니다." }),
      el("label", {}, ["크기 · 색 · 소재 · 수량", el("textarea", { name: "msg", rows: "3", maxlength: "800", placeholder: "예) 높이 15cm, 흰색, 2개" })]), el("button", { class: "btn btn--blue", type: "submit", text: "출력 견적 받기" }), el("p", { class: "mm-note", "data-m": "" })]);
    pf.addEventListener("submit", async (e) => { e.preventDefault(); const r = await fetch("/api/mk/print", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ o, msg: pf.msg.value }) }).then((x) => x.json()).catch(() => null);
      pf.querySelector("[data-m]").textContent = r && r.ok ? `접수됐어요 (문의 번호 ${r.no}). 영업일 1일 안에 견적을 보내 드려요.` : "보내지 못했어요. 다시 시도해 주세요."; if (r && r.ok) pf.querySelector("button").disabled = true; });
    box.replaceChildren(ok, pf);
  }
  if (P.get("o")) { bought(P.get("o")); return; }
  const f = el("form", { class: "mk-form" }, [
    el("label", {}, ["이름", el("input", { name: "name", required: "", maxlength: "40", autocomplete: "name" })]),
    el("label", {}, ["휴대폰", el("input", { name: "phone", required: "", inputmode: "tel", maxlength: "13", autocomplete: "tel", placeholder: "010-0000-0000" })]),
    el("label", {}, ["이메일", el("input", { name: "email", type: "email", required: "", maxlength: "80", autocomplete: "email" })]),
    el("label", { class: "mk-ag" }, [el("input", { type: "checkbox", name: "agree" }), el("span", { text: "디지털 파일은 내려받은 뒤에는 환불(청약철회)이 안 되는 것과, 주문 처리를 위한 개인정보 수집 · 이용에 동의합니다." })]),
    el("button", { class: "btn btn--blue btn--lg", type: "submit", text: `${won(price)} 결제하고 파일 받기` }), el("p", { class: "mm-note", "data-m": "", role: "status" })]);
  const say = (t) => { f.querySelector("[data-m]").textContent = t; };
  if (MSG[P.get("msg")]) say(MSG[P.get("msg")]);
  f.addEventListener("submit", async (e) => {
    e.preventDefault(); if (!f.agree.checked) return say("안내에 동의해 주세요.");
    const btn = f.querySelector("button"); btn.disabled = true; say("결제 창을 여는 중…");
    const j = await fetch("/api/mk/buy", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, name: f.name.value, phone: f.phone.value, email: f.email.value, agree: true }) }).then((r) => r.json()).catch(() => null);
    if (!j || !j.ok) { btn.disabled = false; return say((j && j.message) || "잠시 뒤 다시 시도해 주세요."); }
    try {
      if (typeof window.TossPayments !== "function") await new Promise((ok, no) => { const s = el("script", { src: "https://js.tosspayments.com/v2/standard" }); s.onload = ok; s.onerror = no; d.head.append(s); });
      await window.TossPayments(j.clientKey).payment({ customerKey: window.TossPayments.ANONYMOUS }).requestPayment({ method: "CARD", amount: { currency: "KRW", value: j.amount }, orderId: j.orderId, orderName: j.orderName,
        customerName: j.customerName, customerEmail: j.customerEmail, successUrl: j.successUrl, failUrl: j.failUrl });
    } catch (er) { btn.disabled = false; say(/CANCEL/.test(er && er.code) ? "결제를 취소했어요." : "결제 창을 열지 못했어요. 다시 시도해 주세요."); }
  });
  box.replaceChildren(f);
})();

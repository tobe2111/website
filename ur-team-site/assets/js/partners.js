// 출력소 입점 화면 (/partners/) — 로그인 → 입점 신청 → 월 10,000원 카드 등록 → 받은 견적 요청 · 견적 넣기
// 서버: _worker.js [ven] (/api/ven/*). 손님 연락처는 손님이 고른 요청에서만 내려온다.
(() => {
  const root = document.querySelector("[data-ven]"); if (!root) return;
  const d = document;
  const el = (t, a = {}, kids = []) => { const e = d.createElement(t); for (const [k, v] of Object.entries(a)) { if (k === "text") e.textContent = v; else e.setAttribute(k, v); } for (const c of [].concat(kids)) if (c) e.append(c); return e; };
  const won = (n) => Number(n || 0).toLocaleString("ko-KR") + "원";
  const dt = (s) => (s ? `${+s.slice(0, 4)}년 ${+s.slice(5, 7)}월 ${+s.slice(8, 10)}일` : "-");
  const tm = (ms) => { const x = new Date(ms); return `${x.getMonth() + 1}/${x.getDate()} ${String(x.getHours()).padStart(2, "0")}:${String(x.getMinutes()).padStart(2, "0")}`; };
  const MSG = { ok: "입점 결제가 끝났습니다. 이제 새 견적 요청을 받습니다.", canceled: "카드 등록을 취소하셨습니다.", cardfail: "카드를 등록하지 못했습니다. 다른 카드로 다시 시도해 주세요.",
    payfail: "첫 달 결제에 실패했습니다. 한도 · 카드 상태를 확인해 주세요.", unknown: "결제 결과를 확인하지 못했습니다. 잠시 뒤 새로고침해 주세요.", mismatch: "결제 정보가 맞지 않습니다. 다시 시도해 주세요.", off: "결제 준비 중입니다.", login: "먼저 로그인해 주세요." };
  const css = `.vn-box{border:1px solid #dfe3e8;border-radius:8px;padding:18px;margin:14px 0;background:#fff}.vn-box h3{margin:0 0 8px;font-size:18px}.vn-f{display:grid;gap:10px;grid-template-columns:1fr 1fr}.vn-f label{display:flex;flex-direction:column;gap:4px;font-size:14px}
.vn-f .w{grid-column:1/-1}.vn-f input,.vn-f textarea{font:inherit;padding:9px 10px;border:1px solid #c9cfd8;border-radius:4px;min-width:0}.vn-f textarea{min-height:72px}@media(max-width:640px){.vn-f{grid-template-columns:1fr}}
.vn-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:12px}.vn-m{font-size:14px;color:#646b75}.vn-bad{color:#a32020;font-weight:600}.vn-ok{background:#eaf6ef;border-left:3px solid #11683a;padding:10px 12px}
.vn-r{border:1px solid #dfe3e8;border-radius:8px;padding:16px;margin:12px 0}.vn-r.won{border-color:#11683a;background:#f3faf6}.vn-r.closed{opacity:.75}.vn-r h4{margin:0;font-size:16px}.vn-r .tag{display:inline-block;font-size:12px;padding:1px 8px;border-radius:10px;background:#eef1f5;margin-left:6px}
.vn-r .tag.on{background:#1747e6;color:#fff}.vn-r .tag.win{background:#11683a;color:#fff}.vn-r p{margin:6px 0 0}.vn-bid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}.vn-bid label{display:flex;flex-direction:column;font-size:13px;gap:3px}.vn-bid .w{grid-column:1/-1}
.vn-bid input,.vn-bid textarea{font:inherit;padding:8px;border:1px solid #c9cfd8;border-radius:4px;min-width:0}`;
  d.head.appendChild(el("style", { text: css }));
  const api = async (path, body) => { const r = await fetch(path, body ? { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : { credentials: "same-origin" }); return r.json().catch(() => ({})); };
  const sdk = () => typeof window.TossPayments === "function" ? Promise.resolve() : new Promise((ok, no) => { const sc = el("script", { src: "https://js.tosspayments.com/v2/standard" }); sc.onload = ok; sc.onerror = () => no(new Error("결제 창을 불러오지 못했습니다. 새로고침해 주세요.")); d.head.appendChild(sc); });
  const q = new URLSearchParams(location.search).get("msg");

  async function render() {
    const me = await api("/api/ven/me");
    root.innerHTML = "";
    if (q && MSG[q]) root.append(el("p", { class: q === "ok" ? "vn-ok" : "vn-bad", text: MSG[q] }));
    if (!me.ready) { root.append(el("p", { text: "입점 준비 중입니다. 잠시 뒤 다시 열어 주세요." })); return; }
    if (!me.user) { // 1. 로그인
      const box = el("div", { class: "vn-box" }, [el("h3", { text: "1. 로그인" }), el("p", { class: "vn-m", text: "입점 정보와 결제는 로그인한 계정에 묶입니다. 3D 도구 구독과 같은 계정을 써도 됩니다." })]);
      const row = el("div", { class: "vn-row" });
      if (me.login.kakao) row.append(el("a", { class: "btn btn--blue", href: "/api/auth/kakao/start?next=" + encodeURIComponent("/partners/#app"), text: "카카오로 로그인" }));
      if (me.login.google) row.append(el("a", { class: "btn btn--ghost", href: "/api/auth/google/start?next=" + encodeURIComponent("/partners/#app"), text: "구글로 로그인" }));
      if (!me.login.kakao && !me.login.google) row.append(el("p", { class: "vn-m", text: "로그인 준비 중입니다." }));
      box.append(row); root.append(box); return;
    }
    root.append(el("p", { class: "vn-m", text: `${me.user.name || me.user.email || "로그인됨"} (${me.user.provider === "google" ? "구글" : "카카오"})` }, []));
    root.lastChild.append(" · ", el("a", { href: "/api/auth/logout?next=/partners/", text: "로그아웃" }));
    root.append(applyBox(me));
    if (me.ven) root.append(payBox(me));
    if (me.on) await reqs(root);
  }

  function applyBox(me) { // 2. 입점 신청서 (고치기)
    const v = me.ven || {}, box = el("div", { class: "vn-box" }, [el("h3", { text: me.ven ? "출력소 정보" : "2. 입점 신청" }),
      el("p", { class: "vn-m", text: "손님 견적 비교 화면에 이름 · 지역 · 장비 · 소재 · 소개가 보입니다. 휴대폰 번호는 알림을 받는 데만 쓰고, 손님이 고른 뒤에만 그 손님에게 보입니다." })]);
    if (me.ven && v.status === "off") box.append(el("p", { class: "vn-bad", text: "유어팀이 이 출력소의 이용을 멈췄습니다. 문의해 주세요." }));
    const f = el("form", { class: "vn-f" });
    const F = (n, label, o = {}) => el("label", { class: o.w ? "w" : "" }, [label, el(o.ta ? "textarea" : "input", { name: n, maxlength: o.max || 60, ...(o.req ? { required: "" } : {}), ...(o.ph ? { placeholder: o.ph } : {}), ...(o.type ? { type: o.type } : {}), ...(o.im ? { inputmode: o.im } : {}) })]);
    f.append(F("name", "출력소(상호) 이름 *", { req: 1, max: 40 }), F("region", "지역 *", { req: 1, max: 40, ph: "예) 서울 금천구" }), F("phone", "알림 받을 휴대폰 *", { req: 1, im: "tel", max: 20, ph: "010-0000-0000" }),
      F("email", "이메일", { type: "email", max: 80 }), F("ceo", "대표자", { max: 30 }), F("biz", "사업자등록번호 (선택)", { max: 20, im: "numeric" }),
      F("equip", "갖춘 장비 *", { req: 1, w: 1, ta: 1, max: 300, ph: "예) Bambu X1C 4대, Formlabs Form 3 2대" }), F("mats", "다루는 소재", { w: 1, max: 200, ph: "예) PLA, PETG, ABS, 레진" }),
      F("intro", "출력소 소개", { w: 1, ta: 1, max: 600, ph: "손님 화면에 보입니다. 잘하는 일 · 후가공 여부 · 영수증 발행 등을 적어 주세요." }), F("web", "홈페이지 · 포트폴리오 (선택)", { w: 1, max: 120 }));
    for (const [k, val] of Object.entries(v)) if (f.elements[k] && typeof val === "string") f.elements[k].value = val;
    if (!me.ven) f.append(el("label", { class: "w", style: "flex-direction:row;gap:8px;align-items:flex-start" }, [el("input", { type: "checkbox", name: "agree", required: "" }), el("span", { text: "아래 '지켜 주셔야 할 것(입점 약관 요약)'과 요금 · 해지 · 환불 안내를 읽고 동의합니다." })]));
    const m = el("p", { class: "vn-m w" }), btn = el("button", { class: "btn btn--blue", type: "submit", text: me.ven ? "정보 저장" : "입점 신청하기" });
    f.append(el("div", { class: "vn-row w" }, [btn]), m);
    f.addEventListener("submit", async (e) => { e.preventDefault(); btn.disabled = true; m.textContent = "저장하는 중…";
      const b = Object.fromEntries(new FormData(f)); b.agree = !!(f.elements.agree && f.elements.agree.checked);
      const j = await api("/api/ven/apply", b); btn.disabled = false;
      if (j.ok) { if (!me.ven) render(); else m.textContent = "저장했습니다."; } else m.textContent = j.message || "저장하지 못했습니다."; });
    box.append(f); return box;
  }

  function payBox(me) { // 3. 월 10,000원
    const s = me.vsub, box = el("div", { class: "vn-box" }, [el("h3", { text: "입점 이용료 · 월 " + won(me.price) })]);
    if (me.err) box.append(el("p", { class: "vn-bad", text: me.err }));
    const paid = me.paid && s;
    if (paid) {
      const on = s.status === "active" || s.status === "past_due";
      box.append(el("p", { text: on ? `이용 중 · 다음 결제일 ${dt(s.next)} · ${s.card || "등록된 카드"}` : `해지함 · ${dt(s.until)} 전날까지 요청을 받습니다` }));
      if (s.status === "past_due") box.append(el("p", { class: "vn-bad", text: `결제 실패: ${s.lastError || ""} · ${dt(s.retryOn)}에 다시 시도합니다.` }));
      if (on) { const c = el("button", { class: "btn btn--ghost", type: "button", text: "입점 해지" });
        c.addEventListener("click", async () => { if (!confirm("입점을 해지할까요? 다음 결제부터 결제되지 않고, " + dt(s.next) + " 전날까지는 요청을 계속 받습니다.")) return; c.disabled = true; await api("/api/ven/cancel", {}); render(); });
        box.append(el("div", { class: "vn-row" }, [c])); }
    } else box.append(el("p", { class: "vn-m", text: "카드를 등록하면 첫 달 10,000원(부가세 포함)이 바로 결제되고, 그때부터 새 견적 요청 알림이 옵니다. 매달 같은 날 자동결제, 언제든 해지할 수 있습니다." }));
    if (!paid || s.status === "canceled") {
      const go = el("button", { class: "btn btn--blue", type: "button", text: paid ? "다시 자동결제 켜기" : `카드 등록하고 입점 시작 (월 ${won(me.price)})` });
      go.addEventListener("click", async () => { go.disabled = true;
        try { const j = await api("/api/ven/start", {}); if (j.already) { render(); return; } if (!j.clientKey) throw new Error(j.message || MSG.off); await sdk();
          const o = { method: "CARD", successUrl: j.successUrl, failUrl: j.failUrl }; if (j.customerEmail) o.customerEmail = j.customerEmail; if (j.customerName) o.customerName = j.customerName;
          await window.TossPayments(j.clientKey).payment({ customerKey: j.customerKey }).requestBillingAuth(o);
        } catch (e) { go.disabled = false; if (e && (e.code === "USER_CANCEL" || e.code === "PAY_PROCESS_CANCELED")) return; alert((e && e.message) || "결제 창을 열지 못했습니다."); } });
      box.append(el("div", { class: "vn-row" }, [go]));
    }
    if (s && s.pays && s.pays.length) box.append(el("p", { class: "vn-m", text: "최근 결제: " + s.pays.slice(0, 3).map((p) => `${p.d} ${won(p.a)} ${p.ok ? "완료" : "실패"}`).join(" · ") }));
    return box;
  }

  async function reqs(parent) { // 4. 받은 견적 요청
    const box = el("div", { class: "vn-box" }, [el("h3", { text: "받은 견적 요청 (최근 14일)" })]); parent.append(box);
    const j = await api("/api/ven/rfqs");
    if (!j.rows) { box.append(el("p", { class: "vn-bad", text: j.message || "요청을 불러오지 못했습니다." })); return; }
    if (!j.rows.length) { box.append(el("p", { class: "vn-m", text: "아직 받은 요청이 없습니다. 새 요청이 오면 알림톡(또는 문자)으로 알려 드립니다." })); return; }
    for (const r of j.rows) {
      const card = el("div", { class: "vn-r" + (r.won ? " won" : r.open ? "" : " closed") });
      const tag = r.won ? el("span", { class: "tag win", text: "손님이 내 견적을 골랐어요" }) : r.open ? el("span", { class: "tag on", text: "견적 받는 중 · 마감 " + tm(r.due) }) : el("span", { class: "tag", text: r.picked ? "다른 곳을 골랐어요" : "마감" });
      card.append(el("h4", {}, [(r.items || []).map((x) => x.item + (x.qty ? ` ${x.qty}개` : "")).join(", ") || "3D 출력", tag]));
      card.append(el("p", { class: "vn-m", text: `요청 ${tm(r.at)} · 지금까지 견적 ${r.nb}건` }));
      if (r.msg) card.append(el("p", { text: "손님 메모: " + r.msg }));
      if (r.files && r.files.length) { const fr = el("div", { class: "vn-row" }); for (const f of r.files) fr.append(el("a", { class: "btn btn--ghost", href: `/api/ven/file?r=${r.id}&n=${f.n}`, text: `📎 ${f.name} (${(f.size / 1048576).toFixed(1)}MB)` })); card.append(fr); }
      if (r.won && r.cust) card.append(el("p", { class: "vn-ok", text: `손님: ${r.cust.name} · ${r.cust.phone}${r.cust.email ? " · " + r.cust.email : ""} — 먼저 연락해 주세요.` }));
      if (r.mine) card.append(el("p", { text: `내 견적: ${won(r.mine.price)} · ${r.mine.days}일${r.mine.memo ? " · " + r.mine.memo : ""}` }));
      if (r.open) {
        const f = el("form", { class: "vn-bid" }), m = el("p", { class: "vn-m w" });
        f.append(el("label", {}, ["금액 (원, 부가세 포함)", el("input", { name: "price", inputmode: "numeric", required: "", value: r.mine ? r.mine.price : "" })]),
          el("label", {}, ["제작 기간 (일)", el("input", { name: "days", inputmode: "numeric", required: "", value: r.mine ? r.mine.days : "" })]),
          el("label", { class: "w" }, ["메모 (소재 · 색 · 후가공 · 배송 등, 연락처는 적지 마세요)", el("textarea", { name: "memo", maxlength: "500", rows: "2" })]),
          el("div", { class: "w" }, [el("button", { class: "btn btn--blue", type: "submit", text: r.mine ? "견적 고치기" : "견적 넣기" })]), m);
        if (r.mine) f.elements.memo.value = r.mine.memo || "";
        f.addEventListener("submit", async (e) => { e.preventDefault(); m.textContent = "보내는 중…";
          const x = await api("/api/ven/bid", { r: r.id, price: f.elements.price.value.replace(/[^0-9]/g, ""), days: f.elements.days.value.replace(/[^0-9]/g, ""), memo: f.elements.memo.value });
          m.textContent = x.ok ? "견적을 넣었습니다. 손님이 고르면 알림톡으로 알려 드립니다." : x.message || "보내지 못했습니다."; });
        card.append(f);
      }
      box.append(card);
    }
  }
  render().catch(() => { root.textContent = "불러오지 못했습니다. 새로고침해 주세요."; });
})();

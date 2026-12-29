// 2026-12-08 부터 모든 3D 도구 무제한 무료 — use() 는 늘 true. 아래 구독 코드는 다시 켤 때를 위해 남겨 둠.
// 무료 3D 도구 이용 횟수 · 구독 안내 (/3d-tools/ · /3d-converter/ · /3d-viewer/ · /3d-tools/subscription/)
// 도구는 '일을 하는 순간'(모델 열기 · 내려받기 · 계산)에 UTGate.use() 를 부른다. false 면 그 일을 하지 않는다.
//   · 처음 3번은 누구나 무료. 4번째에 로그인(구글 · 카카오) + 월 9,900원 구독 안내 창을 띄운다.
//   · 서버(_worker.js 의 tools-sub 구역)가 서명한 쿠키 · 계정으로 센다. 이 브라우저 저장소(localStorage)에도 사본을 두고 큰 값을 쓴다.
//   · 서버에 닿지 못하면 이 브라우저 사본만으로 센다(도구가 멈추지 않게).
// 페이지 내용은 막지 않는다 — 검색엔진은 그대로 모든 글을 읽는다.
(() => {
  const d = document, EN = d.documentElement.lang === "en", LS = "ut-tools-uses", FREE = 3;
  const T = EN ? {
    google: "Continue with Google", kakao: "Continue with Kakao", loginOff: "Login coming soon", sub: "See plans", subOff: "Subscription coming soon",
    gk: "3 free uses done", gh: "How would you like to continue?",
    aT: "Keep using the tools", aP: "from ₩5,900", aS: "Auto-renew ₩5,900/mo · 30-day pass ₩9,900",
    bT: "Have it printed", bP: "Free quote", bS: (n) => n ? `We attach ${n} for you` : "Send your model, we print it",
    pbtn: "Get a print quote with this file", pbtn0: "Get a print quote",
    fine: "Cancel any time. Access stops immediately when you cancel (no partial refund).",
    more: "Plan details", close: "Close", left: (n) => n > 0 ? `${n} free use${n > 1 ? "s" : ""} left` : "That was your last free use",
  } : {
    google: "구글로 로그인", kakao: "카카오로 로그인", loginOff: "로그인 준비 중", sub: "요금제 고르기", subOff: "구독 준비 중",
    gk: "무료 3번을 다 쓰셨어요", gh: "어떻게 이어 가시겠어요?",
    aT: "구독하고 계속 쓰기", aP: "월 5,900원부터", aS: "자동결제 월 5,900원 · 30일 이용권 9,900원",
    bT: "유어팀에 출력 맡기기", bP: "견적 무료", bS: (n) => n ? `${n} 파일을 그대로 첨부해 드려요` : "모델만 보내 주시면 뽑아 드려요",
    pbtn: "이 파일로 출력 견적 받기", pbtn0: "3D 출력 견적 받기",
    fine: "언제든 해지할 수 있고, 해지하면 즉시 이용이 멈춥니다(일할 환불 없음).",
    more: "요금 · 해지 안내 보기", close: "닫기", left: (n) => n > 0 ? `무료 이용이 ${n}번 남았습니다` : "마지막 무료 이용이었습니다",
  };
  const PAGE = EN ? "/en/3d-tools/subscription/" : "/3d-tools/subscription/";
  let meP = null;
  const me = (fresh) => (!fresh && meP) || (meP = fetch("/api/me", { credentials: "same-origin", cache: "no-store" })
    .then((r) => (r.ok && /json/.test(r.headers.get("content-type") || "") ? r.json() : null)).catch(() => null));
  const localN = () => { try { return Math.max(0, parseInt(localStorage.getItem(LS), 10) || 0); } catch (e) { return 0; } };
  const setLocal = (n) => { try { if (n > localN()) localStorage.setItem(LS, String(n)); } catch (e) {} };
  const el = (tag, attrs, kids) => { const e = d.createElement(tag); for (const k in attrs || {}) { if (k === "text") e.textContent = attrs[k]; else e.setAttribute(k, attrs[k]); } (kids || []).forEach((c) => c && e.appendChild(c)); return e; };
  const AUTH = location.hostname === "www.ur-team.com" ? "https://ur-team.com" : ""; // 로그인은 구글 · 카카오에 등록한 본 주소에서
  const loginHref = (pv, next) => `${AUTH}/api/auth/${pv}/start?next=${encodeURIComponent(next || location.pathname)}`;

  // 공용 단추 묶음: 로그인 전이면 구글 · 카카오, 로그인 뒤면 구독. 열쇠가 없으면 '준비 중'.
  // 카카오 · 구글 로그인 단추 (각 회사 안내 색 · 로고)
  const LOGO = {
    kakao: '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#000" d="M12 3.2C6.5 3.2 2 6.7 2 11c0 2.8 1.9 5.3 4.7 6.6-.2.8-.8 2.8-.9 3.2-.1.5.2.5.4.4.2-.1 2.7-1.8 3.8-2.6.6.1 1.3.1 2 .1 5.5 0 10-3.5 10-7.8S17.5 3.2 12 3.2z"/></svg>',
    google: '<svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z"/><path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 2.9-2.2 5.4-4.7 7.1l7.6 5.9c4.4-4.1 6.9-10.1 6.9-17.5z"/><path fill="#FBBC05" d="M10.6 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.9-6.1z"/><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.6-5.9c-2.1 1.4-4.9 2.3-8.3 2.3-6.2 0-11.5-4.1-13.4-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/></svg>',
  };
  function sns(pv, href, label) {
    const a = el("a", { class: "tg-sns tg-sns--" + pv, href, "data-gate-login": pv });
    const i = el("span", { class: "tg-sns__i" }); i.innerHTML = LOGO[pv];
    a.appendChild(i); a.appendChild(el("span", { text: label }));
    return a;
  }
  function actions(m, next) {
    const out = [];
    if (!m || !m.user) {
      if (m && m.login && m.login.kakao) out.push(sns("kakao", loginHref("kakao", next), T.kakao));
      if (m && m.login && m.login.google) out.push(sns("google", loginHref("google", next), T.google));
      if (!out.length) out.push(el("button", { type: "button", class: "btn btn--ghost", disabled: "", "data-gate-off": "", text: T.loginOff }));
    } else if (m.billing) out.push(el("a", { class: "btn btn--blue", href: PAGE + "#plan", "data-gate-sub": "", text: T.sub }));
    else out.push(el("button", { type: "button", class: "btn btn--ghost", disabled: "", "data-gate-off": "", text: T.subOff }));
    return out;
  }
  let style = false;
  function css() {
    if (style) return; style = true;
    d.head.appendChild(el("style", { text: ".btn--kakao{background:#fee500;color:#191600;border-color:#fee500}.btn--kakao:hover{background:#f5dc00;color:#191600}" +
      ".tg-note{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:60;max-width:calc(100% - 32px);padding:10px 16px;background:#0f1216;color:#fff;font-size:14px;line-height:1.4;box-shadow:0 8px 24px rgba(0,0,0,.25)}" +
      ".tg-note a{color:#9db8ff;margin-left:8px}" +
      ".tg{width:min(440px,calc(100% - 24px));padding:28px 22px 18px;border-top:0}.tg h2{margin:2px 0 16px;font-size:22px}" +
      ".tg-k{font-size:14px;font-weight:600;color:var(--muted)}" +
      ".tg-c{margin-top:10px;padding:16px;border-radius:10px}.tg-c+.tg-c{margin-top:10px}" +
      ".tg-c__top{display:flex;align-items:baseline;justify-content:space-between;gap:12px}.tg-c__top b{font-size:17px;font-weight:700;letter-spacing:-.02em}" +
      ".tg-c__p{font-size:15px;font-weight:700;white-space:nowrap}.tg-c__s{margin-top:2px;font-size:14px;opacity:.8}" +
      ".tg-c .tl__pop-btns{margin-top:12px;gap:6px}.tg-c .btn{min-height:44px;flex:1 1 140px}" +
      ".tg-sub{background:#eef2ff;border:2px solid var(--accent)}.tg-sub .tg-c__p{color:var(--accent)}" +
      ".tg-sub .btn[disabled]{border-color:#c3cbe0;color:#6b7385;background:#fff;cursor:default}.tg-sub .btn[disabled]:hover{background:#fff;color:#6b7385}" +
      ".tg-print{background:#0f1216;color:#fff}.tg-print .tg-c__p{color:#9db8ff}" +
      ".tg-print .btn{background:#fff;color:#0f1216;border-color:#fff;font-weight:700}.tg-print .btn:hover{background:#dfe6ff;color:#0f1216}" +
      ".tg-fine{margin-top:12px;font-size:12.5px;line-height:1.5;color:var(--muted)}.tg-fine a{color:inherit;text-decoration:underline}" +
      ".tg-sns{position:relative;display:flex;align-items:center;justify-content:center;flex:1 1 220px;min-height:50px;padding:0 44px;border-radius:12px;font-size:15.5px;font-weight:600;letter-spacing:-.01em;text-decoration:none!important;transition:filter .15s,transform .1s}" +
      ".tg-sns:active{transform:scale(.98)}.tg-sns__i{position:absolute;left:16px;top:50%;transform:translateY(-50%);display:flex}" +
      ".tg-sns--kakao{background:#FEE500;color:rgba(0,0,0,.85)!important}.tg-sns--kakao:hover{filter:brightness(.96)}" +
      ".tg-sns--google{background:#fff;color:#1f1f1f!important;border:1px solid #dadce0}.tg-sns--google:hover{background:#f6f8fb}" +
      "[data-subpage] .tl__pop-btns{max-width:420px;flex-direction:column}[data-subpage] .tl__pop-btns>*{flex:0 0 auto;width:100%}" +
      ".tg-plans{display:grid;gap:12px;max-width:560px;margin-top:16px}.tg-plan{padding:18px;border-radius:12px;border:1px solid var(--line,#dfe3e8);background:#fff}" +
      ".tg-plan--auto{border:2px solid var(--accent);background:#f5f7ff}.tg-plan--auto .tg-c__p{color:var(--accent)}.tg-plan .agree{display:flex;gap:8px;align-items:flex-start;margin:12px 0;font-size:13.5px;line-height:1.5}" +
      ".tg-plan .agree input{margin-top:3px;flex:none;width:18px;height:18px}.tg-plan .btn{width:100%;margin-top:12px}.tg-plan .agree + .btn{margin-top:0}" +
      ".tg-pays{margin:14px 0;max-width:560px}.tg-pays summary{cursor:pointer;font-weight:600;font-size:14.5px}.tg-pays table{width:100%;margin-top:8px;font-size:14px;border-collapse:collapse}" +
      ".tg-pays th,.tg-pays td{padding:7px 6px;border-bottom:1px solid var(--line,#e4e8ef);text-align:left}.tg-pays .n{text-align:right}.tg-bad{color:#b42318}" +
      ".tg-why{margin-top:12px;padding:16px;border:1px solid var(--line,#dfe3e8);border-radius:12px;max-width:520px;background:#fff}.tg-why p{margin:0 0 8px;font-weight:600}" +
      ".tg-why__o{display:flex;gap:8px;align-items:center;padding:5px 0;font-size:14.5px}.tg-why input[type=text]{width:100%;margin-top:8px;min-height:42px;padding:0 10px;border:1px solid #cfd5df;border-radius:8px;font:inherit}" +
      "[data-subpage] a.btn{text-decoration:none}[data-subpage] a.btn--blue{color:#fff}" +
      ".tg::backdrop{background:rgba(10,12,16,.68)}.tg h2:focus{outline:none}" }));
  }
  const QUOTE = EN ? "/en/3d-printing/?from=gate#quote" : "/3d-printing/?from=gate#quote"; // '#quote' 바로 앞에 ?from= 을 둬서 도구 쪽 '보던 모델 넘기기'와 겹치지 않게
  const ping = (ev) => { try { navigator.sendBeacon?.(`/api/t?e=${ev}&p=${encodeURIComponent(location.pathname)}`); } catch (e) {} };
  function keep(file) { // 고른 파일을 견적 신청서로 넘긴다 (site.js 가 'ut-p3' 의 handoff 를 읽어 첨부 칸에 넣는다)
    return new Promise((ok) => {
      if (!file || !window.indexedDB) return ok();
      try {
        const r = indexedDB.open("ut-p3", 1);
        r.onupgradeneeded = () => r.result.createObjectStore("kv");
        r.onerror = () => ok();
        r.onsuccess = () => { try {
          const big = file.size > 24 * 1024 * 1024, t = r.result.transaction("kv", "readwrite");
          t.objectStore("kv").put({ name: file.name, size: file.size, big, blob: big ? null : file, at: Date.now() }, "handoff");
          t.oncomplete = ok; t.onerror = ok;
        } catch (e) { ok(); } };
      } catch (e) { ok(); }
    });
  }
  function card(cls, title, price, sub, btns) {
    return el("div", { class: "tg-c " + cls }, [
      el("div", { class: "tg-c__top" }, [el("b", { text: title }), el("span", { class: "tg-c__p", text: price })]),
      el("p", { class: "tg-c__s", text: sub }), el("div", { class: "tl__pop-btns" }, btns)]);
  }
  function printBox(file) {
    const a = el("a", { class: "btn", href: QUOTE, "data-gate-print": "", text: file ? T.pbtn : T.pbtn0 });
    a.addEventListener("click", (e) => {
      if (e.ctrlKey || e.metaKey) return;
      e.preventDefault(); ping("gprint");
      try { const pf = JSON.parse(sessionStorage.getItem("p3-prefill") || "{}"); pf.src = pf.src || d.title.split(" | ")[0]; pf.srcPath = location.pathname; if (file && !pf.item) pf.item = file.name; sessionStorage.setItem("p3-prefill", JSON.stringify(pf)); } catch (x) {}
      Promise.race([keep(file), new Promise((r) => setTimeout(r, 3000))]).finally(() => { location.href = a.href; });
    });
    return card("tg-print", T.bT, T.bP, T.bS(file && file.name), [a]);
  }
  async function modal(opt) {
    css(); ping("gate");
    const m = await me(true), file = opt && opt.files && opt.files[0];
    let dlg = d.querySelector("[data-gate]");
    if (dlg) dlg.remove();
    dlg = el("dialog", { class: "tl__pop tg", "data-gate": "", "aria-labelledby": "tg-h" }, [
      el("button", { type: "button", class: "tl__pop-x", "data-gate-close": "", "aria-label": T.close, text: "×" }),
      el("p", { class: "tg-k", text: T.gk }), el("h2", { id: "tg-h", tabindex: "-1", autofocus: "", text: T.gh }),
      card("tg-sub", T.aT, T.aP, T.aS, actions(m)),
      printBox(file),
      el("p", { class: "tg-fine" }, [d.createTextNode(T.fine + " "), el("a", { href: PAGE, text: T.more })]),
    ]);
    d.body.appendChild(dlg);
    dlg.querySelector("[data-gate-close]").addEventListener("click", () => dlg.close());
    dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
    d.querySelectorAll("dialog[open]").forEach((x) => x !== dlg && x.close());
    if (dlg.showModal) dlg.showModal(); else dlg.setAttribute("open", "");
  }
  let noteT = 0;
  function passNote(until) { // until = 이 날 0시에 끝남 → 남은 날 = until - 오늘
    const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), left = Math.round((Date.parse(until) - Date.parse(today)) / 86400e3);
    if (left > 3 || left < 1) return;
    try { if (sessionStorage.getItem("tg-pass-note") === until) return; sessionStorage.setItem("tg-pass-note", until); } catch (e) {}
    css(); let b = d.querySelector(".tg-note");
    if (!b) { b = el("div", { class: "tg-note", role: "status" }); d.body.appendChild(b); }
    const last = new Date(Date.parse(until) - 86400e3), md = EN ? last.toISOString().slice(5, 10) : `${last.getUTCMonth() + 1}월 ${last.getUTCDate()}일`;
    b.textContent = EN ? `Your 30-day pass ends on ${md}.` : `30일 이용권이 ${md}까지입니다.`;
    b.appendChild(el("a", { href: PAGE + "#plan", "data-pass-renew": "", text: EN ? "Extend" : "연장하기" }));
    b.hidden = false; clearTimeout(noteT); noteT = setTimeout(() => { b.hidden = true; }, 9000);
  }
  function note(n) {
    css();
    let b = d.querySelector(".tg-note");
    if (!b) { b = el("div", { class: "tg-note", role: "status" }); d.body.appendChild(b); }
    b.textContent = T.left(n); b.appendChild(el("a", { href: PAGE, text: T.more }));
    b.hidden = false; clearTimeout(noteT); noteT = setTimeout(() => { b.hidden = true; }, 5000);
  }
  async function use(opt) {
    return true; // 2026-12-08: 3D 도구는 모두 무제한 무료 (횟수 · 구독 안내 없음)
    let r = null;
    try {
      const res = await fetch("/api/tools/use", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ local: localN(), p: location.pathname }) });
      if (res.ok && /json/.test(res.headers.get("content-type") || "")) r = await res.json();
    } catch (e) { r = null; }
    if (!r || typeof r.allowed !== "boolean") { // 서버에 닿지 못함 → 이 브라우저 사본으로만 센다
      const n = localN();
      r = n >= FREE ? { allowed: false } : (setLocal(n + 1), { allowed: true, remaining: FREE - n - 1 });
    } else if (typeof r.uses === "number") setLocal(r.uses);
    if (!r.allowed) { modal(opt); return false; }
    if (!r.subscribed && typeof r.remaining === "number") note(r.remaining);
    if (r.passUntil) passNote(r.passUntil);
    return true;
  }
  window.UTGate = { use, me };

  // ── 구독 페이지 (/3d-tools/subscription/) ─────────────────────────────
  const box = d.querySelector("[data-subpage]");
  if (!box) return;
  const S = EN ? {
    off: "Subscriptions are being set up. Please check back soon. The first 3 uses of every tool are free in the meantime.",
    guest: "Log in with Google or Kakao to subscribe. Your free-use count carries over.", loggedAs: "Logged in as", logout: "Log out",
    none: "Not subscribed", active: "Active", past_due: "Payment failed, retrying", canceled: "Canceled (access stopped)", expired: "Ended",
    plan: "Plan", planV: "Auto-renew ₩5,900 / month · 30-day pass ₩9,900 (VAT incl.)", pass: "30-day pass", passUntil: "Pass valid until", status: "Status", card: "Card", next: "Next billing date", started: "Started", uses: "Free uses",
    agree: "I understand that ₩5,900 is charged now and then automatically every month on the same day, and that canceling stops access immediately with no partial refund for the current month.",
    aT: "Monthly auto-renew", aP: "₩5,900 / month", aS: "Card on file, charged on the same day every month. Cancel any time.",
    bT: "30-day pass", bP: "₩9,900", bS: "Pay once with card or an easy-pay app. No auto-renewal. Buy again when it ends.", bGo: "Buy a 30-day pass", bMore: "Add 30 days",
    needAgree: "Please tick the box to confirm the auto-billing terms.", go: "Start auto-renew (₩5,900/month)", goOff: "Subscription coming soon",
    history: "Payment history", hD: "Date", hK: "Plan", hA: "Amount", hR: "Receipt", kAuto: "Auto-renew", kPass: "30-day pass", receipt: "View receipt", paid: "Paid", failed: "Failed",
    why: "Before you go: why are you canceling?", whyGo: "Cancel subscription", whyBack: "Keep my plan", whyNote: "Anything else? (optional)",
    whys: { price: "It costs too much", pass: "I'd rather use the 30-day pass", rarely: "I don't use it often", feature: "A feature I need is missing", other: "I use another tool", etc: "Other" },
    cancel: "Cancel subscription", confirm: "Cancel now? Access stops immediately and the rest of this month is not refunded.", sdk: "Could not open the card window. Please reload (an ad blocker may be blocking it).",
    msg: { ok: "Subscribed. All tools are now unlimited.", passok: "Your 30-day pass is active. All tools are now unlimited.", canceled: "Card registration was canceled.", cardfail: "Card registration failed. Please try again.", payfail: "Payment failed: ", unknown: "We could not confirm the payment yet. Please check again in a few minutes. You will not be charged twice.", mismatch: "Card details did not match your login. Please try again.", login: "Login failed. Please try again.", off: "Subscriptions are being set up." },
  } : {
    off: "구독 결제를 준비하고 있습니다. 그동안에도 모든 도구를 3번까지 무료로 쓰실 수 있습니다.",
    guest: "구글이나 카카오로 로그인한 뒤 구독할 수 있습니다. 지금까지 쓴 무료 횟수는 그대로 이어집니다.", loggedAs: "로그인:", logout: "로그아웃",
    none: "구독 안 함", active: "이용 중", past_due: "결제 실패 · 다시 시도 중", canceled: "해지됨 (이용 중지)", expired: "종료됨",
    plan: "요금제", planV: "매달 자동결제 월 5,900원 · 30일 이용권 9,900원 (부가세 포함)", pass: "30일 이용권 사용 중", passUntil: "이용권 기간", status: "상태", card: "결제 카드", next: "다음 결제일", started: "시작일", uses: "쓴 무료 횟수",
    aT: "매달 자동결제", aP: "월 5,900원", aS: "카드를 등록하면 매달 같은 날 자동으로 결제됩니다. 언제든 해지할 수 있습니다.",
    bT: "30일 이용권", bP: "9,900원", bS: "카드 · 간편결제로 한 번만 결제합니다. 자동결제가 없어 끝나면 다시 구매하시면 됩니다.", bGo: "30일 이용권 구매", bMore: "30일 더 연장",
    agree: "지금 5,900원이 결제되고, 이후 매달 같은 날 5,900원이 자동결제되는 것에 동의합니다. 해지하면 그 즉시 이용이 멈추고 이번 달 남은 기간은 일할 환불되지 않는다는 것을 확인했습니다.",
    needAgree: "자동결제 안내를 확인하고 동의에 표시해 주세요.", go: "월 5,900원 자동결제 시작", goOff: "구독 준비 중",
    history: "결제 내역", hD: "날짜", hK: "요금제", hA: "금액", hR: "영수증", kAuto: "매달 자동결제", kPass: "30일 이용권", receipt: "영수증 보기", paid: "결제됨", failed: "실패",
    why: "해지하시는 이유를 알려 주세요. 더 나은 도구를 만드는 데 씁니다.", whyGo: "해지하기", whyBack: "계속 쓸게요", whyNote: "더 하실 말씀 (선택)",
    whys: { price: "가격이 부담돼요", pass: "30일 이용권으로 바꿀래요", rarely: "자주 안 써요", feature: "필요한 기능이 없어요", other: "다른 도구를 써요", etc: "기타" },
    cancel: "구독 해지", confirm: "지금 해지할까요? 해지하면 그 즉시 이용이 멈추고, 이번 달 남은 기간은 환불되지 않습니다.", sdk: "결제 창을 불러오지 못했습니다. 새로고침해 주세요. (광고 차단 프로그램이 막고 있을 수 있습니다)",
    msg: { ok: "구독이 시작됐습니다. 이제 모든 도구를 제한 없이 쓰실 수 있습니다.", passok: "30일 이용권이 시작됐습니다. 이제 모든 도구를 제한 없이 쓰실 수 있습니다.", canceled: "카드 등록을 취소하셨습니다.", cardfail: "카드 등록에 실패했습니다. 다시 시도해 주세요.", payfail: "결제에 실패했습니다: ", unknown: "결제 결과를 아직 확인하지 못했습니다. 몇 분 뒤 다시 확인해 주세요. 두 번 결제되지 않습니다.", mismatch: "카드 등록 정보가 로그인한 계정과 맞지 않습니다. 다시 시도해 주세요.", login: "로그인에 실패했습니다. 다시 시도해 주세요.", off: "구독 결제를 준비하고 있습니다." },
  };
  const won = (n) => (EN ? "₩" : "") + Number(n).toLocaleString(EN ? "en-US" : "ko-KR") + (EN ? "" : "원");
  const dt = (s) => s ? (EN ? s : `${+s.slice(0, 4)}년 ${+s.slice(5, 7)}월 ${+s.slice(8, 10)}일`) : "-";
  function row(k, v) { return el("div", {}, [el("dt", { text: k }), el("dd", { text: v })]); }
  const tgPrev = (d) => new Date(Date.parse(d + "T00:00:00Z") - 86400e3).toISOString().slice(0, 10); // until 은 '그날 0시에 끝남' → 화면엔 전날까지
  const sdk = () => typeof window.TossPayments === "function" ? Promise.resolve() : new Promise((ok, no) => { const sc = el("script", { src: "https://js.tosspayments.com/v2/standard" }); sc.onload = ok; sc.onerror = () => no(new Error(S.sdk)); d.head.appendChild(sc); });
  const lang = () => JSON.stringify({ lang: EN ? "en" : "ko" });
  async function start(path) {
    const r = await fetch(path, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: lang() });
    const j = await r.json();
    if (j.already) { render(); return null; }
    if (!j.clientKey) throw new Error(j.message || S.msg.off);
    await sdk(); return j;
  }
  const oops = (btn) => (e) => { btn.disabled = false; if (e && (e.code === "USER_CANCEL" || e.code === "PAY_PROCESS_CANCELED")) return; alert((e && e.message) || S.sdk); };
  function plans(pass) {
    const wrap = el("div", { class: "tg-plans", id: "plan" });
    // A. 매달 자동결제
    const ag = el("input", { type: "checkbox", id: "tg-agree", "data-sub-agree": "" });
    const go = el("button", { type: "button", class: "btn btn--blue", "data-sub-go": "", text: S.go });
    go.addEventListener("click", async () => {
      if (!ag.checked) { alert(S.needAgree); ag.focus(); return; }
      go.disabled = true;
      try {
        const j = await start("/api/sub/start"); if (!j) return;
        const opts = { method: "CARD", successUrl: j.successUrl, failUrl: j.failUrl };
        if (j.customerEmail) opts.customerEmail = j.customerEmail;
        if (j.customerName) opts.customerName = j.customerName;
        await window.TossPayments(j.clientKey).payment({ customerKey: j.customerKey }).requestBillingAuth(opts);
      } catch (e) { oops(go)(e); }
    });
    // B. 30일 이용권 (일반 결제창)
    const buy = el("button", { type: "button", class: "btn btn--ghost", "data-pass-go": "", text: pass ? S.bMore : S.bGo });
    buy.addEventListener("click", async () => {
      buy.disabled = true;
      try {
        const j = await start("/api/sub/pass/start"); if (!j) return;
        const opts = { method: "CARD", amount: { currency: "KRW", value: j.amount }, orderId: j.orderId, orderName: j.orderName, successUrl: j.successUrl, failUrl: j.failUrl };
        if (j.customerEmail) opts.customerEmail = j.customerEmail;
        if (j.customerName) opts.customerName = j.customerName;
        await window.TossPayments(j.clientKey).payment({ customerKey: j.customerKey }).requestPayment(opts);
      } catch (e) { oops(buy)(e); }
    });
    const card = (cls, t, pr, sub, kids) => el("div", { class: "tg-plan " + cls }, [el("div", { class: "tg-c__top" }, [el("b", { text: t }), el("span", { class: "tg-c__p", text: pr })]), el("p", { class: "tg-c__s", text: sub }), ...kids]);
    wrap.appendChild(card("tg-plan--auto", S.aT, S.aP, S.aS, [el("label", { class: "agree", for: "tg-agree" }, [ag, el("span", { text: S.agree })]), go]));
    wrap.appendChild(card("tg-plan--pass", S.bT, S.bP, S.bS, [buy]));
    return wrap;
  }
  async function render() {
    const m = await me(true), q = new URLSearchParams(location.search).get("msg");
    box.textContent = "";
    if (q && S.msg[q]) box.appendChild(el("p", { class: "msg " + (q === "ok" || q === "passok" ? "ok" : "err"), role: "status", "data-sub-msg": q, text: S.msg[q] + (q === "payfail" && m && m.subError ? m.subError : "") }));
    if (!m || !m.ready) { box.appendChild(el("p", { "data-sub-off": "", text: S.off })); return; }
    const s = m.sub, auto = !!(s && s.auto), pass = s && s.pass && s.pass.on ? s.pass : null;
    const st = auto ? s.status : pass ? "pass" : s && s.status !== "none" ? s.status : "none";
    if (m.user) box.appendChild(el("p", { class: "tg-who" }, [d.createTextNode(`${S.loggedAs} ${m.user.name || m.user.email || m.user.provider} (${m.user.provider === "google" ? "Google" : "Kakao"}) · `),
      el("a", { href: `/api/auth/logout?next=${encodeURIComponent(location.pathname)}`, text: S.logout })]));
    const dl = el("dl", { class: "tl__info", "data-sub-state": st }, [row(S.plan, S.planV), row(S.status, S[st] || S.none)]);
    if (auto) { dl.appendChild(row(S.card, s.card)); dl.appendChild(row(S.next, dt(s.next))); dl.appendChild(row(S.started, dt(s.started))); }
    if (pass) dl.appendChild(row(S.passUntil, (EN ? "until " : "") + dt(tgPrev(pass.until)) + (EN ? "" : "까지")));
    if (!auto && !pass) dl.appendChild(row(S.uses, `${Math.min(m.uses, m.free)} / ${m.free}`));
    if (s && s.lastError && s.status === "past_due") dl.appendChild(row(EN ? "Last error" : "실패 이유", s.lastError));
    box.appendChild(dl);
    const pays = [...((s && s.pays) || []), ...((s && s.pass && s.pass.pays) || [])].sort((x, y) => String(y.d).localeCompare(String(x.d))).slice(0, 12);
    if (pays.length) {
      const tb = el("tbody", {}, pays.map((x) => el("tr", {}, [el("td", { text: dt(x.d) }), el("td", { text: x.k === "pass" ? S.kPass : S.kAuto }), el("td", { class: "n", text: won(x.a) }),
        el("td", {}, [x.ok ? (x.r ? el("a", { href: x.r, target: "_blank", rel: "noopener", "data-receipt": "", text: S.receipt }) : d.createTextNode(S.paid)) : el("span", { class: "tg-bad", text: S.failed })])])));
      box.appendChild(el("details", { class: "tg-pays" }, [el("summary", { text: S.history + ` (${pays.length})` }),
        el("table", {}, [el("thead", {}, [el("tr", {}, [S.hD, S.hK, S.hA, S.hR].map((t, i) => el("th", { class: i === 2 ? "n" : "", text: t })))]), tb])]));
    }
    const btns = el("div", { class: "tl__pop-btns" });
    if (!m.user) { box.appendChild(el("p", { text: S.guest })); actions(m, location.pathname).forEach((b) => btns.appendChild(b)); }
    else if (auto) {
      const c = el("button", { type: "button", class: "btn btn--ghost", "data-sub-cancel": "", text: S.cancel });
      c.addEventListener("click", () => {
        if (box.querySelector(".tg-why")) return;
        const opts = Object.entries(S.whys).map(([k, t], n) => el("label", { class: "tg-why__o" }, [el("input", Object.assign({ type: "radio", name: "tg-why", value: k }, n === 0 ? { checked: "" } : {})), el("span", { text: t })]));
        const note = el("input", { type: "text", maxlength: "200", placeholder: S.whyNote, "data-why-note": "" });
        const go = el("button", { type: "button", class: "btn btn--ghost", "data-sub-cancel-go": "", text: S.whyGo });
        const back = el("button", { type: "button", class: "btn btn--blue", text: S.whyBack });
        const w = el("div", { class: "tg-why", role: "group" }, [el("p", { text: S.why }), ...opts, note, el("div", { class: "tl__pop-btns" }, [back, go])]);
        back.addEventListener("click", () => w.remove());
        go.addEventListener("click", async () => {
          if (!confirm(S.confirm)) return;
          go.disabled = true;
          const reason = (w.querySelector("input[name=tg-why]:checked") || {}).value || "etc";
          await fetch("/api/sub/cancel", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ reason, note: note.value }) }).catch(() => null);
          history.replaceState(null, "", location.pathname); render();
        });
        c.after(w);
      });
      btns.appendChild(c);
    } else if (!m.billing) btns.appendChild(el("button", { type: "button", class: "btn btn--ghost", disabled: "", "data-gate-off": "", text: S.goOff }));
    else { box.appendChild(btns); box.appendChild(plans(pass)); return; }
    box.appendChild(btns);
  }
  css(); render();
})();

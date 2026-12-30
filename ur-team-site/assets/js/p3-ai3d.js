// AI 3D 만들기: 사진 1장 · 여러 각도 사진 · 글 → 3D 모델(GLB). 서버 /api/ai3d/* 가 AI 엔진(열쇠가 있는 것)에 맡기고, 손님 화면에는 AI 회사 이름을 보이지 않는다.
// 끝나면 받은 GLB 를 같은 화면의 3D 뷰어(p3-tools.js root.p3.open)로 열어 색 그대로 보여 준다 → 내려받기 · 출력 견적으로 이어진다.
// 사진은 브라우저에서 긴 변 2048px JPEG 로 줄여 보낸다(용량 · 속도). 유료: 로그인 → 월 구독(토스 카드 자동결제) → 한 달 횟수, 다 쓰면 추가 횟수(일반 결제창).
(() => {
  const root = document.querySelector("[data-p3tool]"), box = document.querySelector("[data-ai3d]");
  if (!root || !box || !root.p3) return;
  const $ = (q) => box.querySelector(q), $$ = (q) => [...box.querySelectorAll(q)];
  const form = $("form"), msg = $("[data-ai-msg]"), bar = $("[data-ai-bar]"), barIn = bar.querySelector("i"), prev = $("[data-ai-prev]");
  const go = $("[data-ai-go]"), left = $("[data-ai-left]"), login = $("[data-ai-login]"), plan = $("[data-ai-plan]");
  let S = null, mode = "image", busy = false;
  const track = (ev, o) => { try { window.gtag && gtag("event", ev, { lead_page: location.pathname, ...(o || {}) }); } catch (e) {} };
  const say = (t, bad) => { msg.textContent = t; msg.classList.toggle("is-bad", !!bad); };
  const MODE_TXT = { image: "사진 1장", multi: "여러 각도 사진", text: "글로 설명" };

  function setMode(m) {
    mode = m;
    $$("[data-ai-mode]").forEach((b) => { const on = b.dataset.aiMode === m; b.classList.toggle("is-on", on); b.setAttribute("aria-pressed", on); });
    $$("[data-ai-show]").forEach((el) => { el.hidden = !el.dataset.aiShow.split(" ").includes(m); });
    engines();
  }
  function engines() { // 지금 되는 방식인지 (엔진은 서버가 고른다)
    if (!S) return; const ok = (S.modes || []).includes(mode);
    $$("[data-ai-mode]").forEach((b) => { b.disabled = !(S.modes || []).includes(b.dataset.aiMode); });
    go.disabled = !ok || busy || !S.login || (!S.boss && !S.left);
    if (!ok) { say(`${MODE_TXT[mode]} 방식은 지금 준비 중입니다. 다른 방식을 골라 주세요.`, true); }
  }
  function state() {
    if (!S) return;
    const next = location.pathname;
    login.hidden = S.login || !S.on; form.hidden = !S.on;
    if (!S.on) { say("AI 3D 만들기를 준비하고 있습니다. 곧 열립니다. 그동안 사진을 보내 주시면 직접 모델링해 드립니다.", false); return; }
    const P = S.plan || {};
    if (!S.login) {
      login.querySelectorAll("a[data-pv]").forEach((a) => { a.href = `/api/auth/${a.dataset.pv}/start?next=${encodeURIComponent(next)}`; a.hidden = !S.providers[a.dataset.pv]; });
      say("");
    }
    drawPlan();
    if (S.login && !busy && msg.textContent === "불러오는 중…") say(S.boss || S.left ? "사진을 고르고 '3D 모델 만들기'를 누르세요. 1~3분 걸립니다." : "");
    left.textContent = S.boss ? "관리자: 횟수 제한 없음" : S.login ? (S.full ? "오늘 사이트 전체 처리량이 찼습니다 (내일 다시 열립니다)" : S.left ? `${S.left}번 남음` + (S.extra ? ` (추가 ${S.extra}번 포함)` : "") : "남은 횟수 없음") : "";
    go.disabled = busy || !S.login || (!S.boss && !S.left);
    engines();
    if (S.login && !S.boss && !S.left) go.disabled = true;
  }
  const won = (n) => Number(n || 0).toLocaleString("ko-KR") + "원";
  const dt = (s) => s ? `${+s.slice(5, 7)}월 ${+s.slice(8, 10)}일` : "-";
  const MSG = { ok: ["구독이 시작됐습니다. 지금 바로 만들 수 있습니다.", 0], xok: ["추가 횟수를 넣었습니다.", 0], canceled: ["결제를 취소하셨습니다.", 1], cardfail: ["카드 등록에 실패했습니다. 다시 시도해 주세요.", 1],
    payfail: ["결제에 실패했습니다. ", 1], unknown: ["결제 결과를 아직 확인하지 못했습니다. 몇 분 뒤 새로고침해 주세요. 두 번 결제되지 않습니다.", 1], mismatch: ["결제 정보가 로그인한 계정과 맞지 않습니다. 다시 시도해 주세요.", 1],
    login: ["로그인이 풀렸습니다. 다시 로그인해 주세요.", 1], off: ["결제를 준비하고 있습니다. 잠시 뒤 다시 시도해 주세요.", 1] };
  const el = (t, a, kids) => { const e = document.createElement(t); for (const [k, v] of Object.entries(a || {})) { if (k === "text") e.textContent = v; else e.setAttribute(k, v); } (kids || []).forEach((c) => c && e.append(c)); return e; };
  const sdk = () => typeof window.TossPayments === "function" ? Promise.resolve() : new Promise((ok, no) => { const sc = el("script", { src: "https://js.tosspayments.com/v2/standard" }); sc.onload = ok; sc.onerror = () => no(new Error("결제 창을 불러오지 못했습니다. 새로고침해 주세요. (광고 차단 프로그램이 막고 있을 수 있습니다)")); document.head.append(sc); });
  const payJs = () => typeof window.utPay === "function" ? Promise.resolve() : new Promise((ok, no) => { const s = el("script", { src: "/assets/js/toss-pay.js" }); s.onload = ok; s.onerror = () => no(new Error("결제 창을 불러오지 못했습니다. 새로고침해 주세요.")); document.head.append(s); });
  async function pay(path, btn, billing) {
    btn.disabled = true;
    try {
      const j = await (await fetch(path, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: "{}" })).json();
      if (j.already) { await load(); return; }
      if (!j.clientKey) throw new Error(j.message || "결제를 준비하고 있습니다.");
      if (!billing) { track("ai3d_extra_go"); await payJs(); await window.utPay(j); return; } // 한 번짜리 결제: 카드 + 간편결제
      await sdk();
      const o = { method: "CARD", successUrl: j.successUrl, failUrl: j.failUrl };
      if (j.customerEmail) o.customerEmail = j.customerEmail; if (j.customerName) o.customerName = j.customerName;
      const t = window.TossPayments(j.clientKey).payment({ customerKey: j.customerKey });
      track("ai3d_sub_go"); await t.requestBillingAuth(o);
    } catch (e) { btn.disabled = false; if (e && (e.code === "USER_CANCEL" || e.code === "PAY_PROCESS_CANCELED")) return; alert((e && e.message) || "결제 창을 열지 못했습니다."); }
  }
  function drawPlan() { // 구독 안내 · 결제 단추 (로그인한 손님만, 사장님 기기는 숨김)
    plan.textContent = ""; plan.hidden = !S.on || !S.login || S.boss;
    if (plan.hidden) return;
    const P = S.plan || {}, sub = S.sub, q = new URLSearchParams(location.search).get("msg");
    if (q && MSG[q]) plan.append(el("p", { class: "ai3d__note" + (MSG[q][1] ? " is-bad" : ""), role: "status", text: MSG[q][0] + (q === "payfail" && S.err ? S.err : "") }));
    if (S.paid) {
      const st = sub.status === "canceled" ? `해지함 · ${dt(sub.until)} 전날까지 이용` : sub.status === "past_due" ? `결제 실패 · 다시 시도 중 (${sub.lastError || "카드 확인"})` : `다음 결제 ${dt(sub.next)} · ${won(P.price)}`;
      plan.append(el("p", { class: "ai3d__sub" }, [el("b", { text: "AI 3D 구독 중" }), el("span", { text: ` 이번 달 ${sub.quota}번 중 ${S.leftQ}번 남음${S.extra ? ` · 추가 ${S.extra}번` : ""} · ${st}` })]));
      const row = el("div", { class: "ai3d__lbtn" });
      if (!S.left) { const x = el("button", { type: "button", class: "btn btn--blue", text: `추가 ${P.xn}번 사기 (${won(P.xprice)})` }); x.addEventListener("click", () => pay("/api/ai3d/extra/start", x, false)); row.append(x); }
      if (sub.status === "canceled") { const r = el("button", { type: "button", class: "btn btn--ghost", text: "다시 자동결제 켜기" }); r.addEventListener("click", () => pay("/api/ai3d/sub/start", r, true)); row.append(r); }
      else { const c = el("button", { type: "button", class: "ai3d__cancel", text: "구독 해지" });
        c.addEventListener("click", async () => { if (!confirm(`구독을 해지할까요? 다음 결제부터 결제되지 않고, ${dt(sub.next)} 전날까지는 남은 횟수를 쓸 수 있습니다.`)) return; c.disabled = true;
          await fetch("/api/ai3d/sub/cancel", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: "{}" }).catch(() => {}); await load(); });
        row.append(c); }
      plan.append(row); return;
    }
    if (S.extra) plan.append(el("p", { class: "ai3d__note", text: `사 두신 추가 횟수 ${S.extra}번이 남아 있어 지금 만들 수 있습니다.` }));
    const ag = el("input", { type: "checkbox", id: "ai3d-terms" }), btn = el("button", { type: "button", class: "btn btn--blue", text: "구독 시작" });
    btn.addEventListener("click", () => { if (!ag.checked) { alert("구독 안내에 동의해 주세요."); ag.focus(); return; } pay("/api/ai3d/sub/start", btn, true); });
    if (!S.billing) btn.disabled = true;
    plan.append(el("div", { class: "ai3d__card" }, [
      el("p", { class: "ai3d__price" }, [el("b", { text: `월 ${won(P.price)}` }), el("span", { text: ` · 한 달 ${P.quota}번` })]),
      el("ul", {}, [el("li", { text: "매달 자동결제 · 언제든 해지" }), el("li", { text: `다 쓰면 ${P.xn}번 ${won(P.xprice)} 추가` }), el("li", { text: "실패하면 횟수 돌려드림 · 안 쓴 달은 7일 안에 환불" })]),
      el("label", { class: "ai3d__agree", for: "ai3d-terms" }, [ag, el("span", { text: " 매달 자동결제에 동의합니다" })]),
      el("div", { class: "ai3d__lbtn" }, [btn]),
      S.billing ? null : el("p", { class: "ai3d__note is-bad", text: "결제를 준비하고 있습니다. 잠시 뒤 다시 와 주세요." })]));
  }
  async function load() {
    try { S = await (await fetch("/api/ai3d/status", { credentials: "same-origin" })).json(); } catch (e) { S = { on: false, modes: [] }; }
    state();
  }
  // 사진을 긴 변 2048px JPEG 로 줄인다 (투명 배경은 흰색으로)
  async function shrink(f) {
    if (!f || !f.size) return null;
    if (!/^image\//.test(f.type)) throw new Error("사진 파일(JPG · PNG · WebP)만 올릴 수 있습니다.");
    const bm = await createImageBitmap(f).catch(() => null); if (!bm) throw new Error(`${f.name} 을(를) 읽지 못했습니다. 다른 사진으로 해 주세요.`);
    const k = Math.min(1, 2048 / Math.max(bm.width, bm.height)), w = Math.max(1, Math.round(bm.width * k)), h = Math.max(1, Math.round(bm.height * k));
    if (Math.min(w, h) < 128) throw new Error("사진이 너무 작습니다. 가로 · 세로 256px 이상인 사진을 써 주세요.");
    const c = document.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d");
    g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.drawImage(bm, 0, 0, w, h);
    return await new Promise((ok) => c.toBlob((b) => ok(b), "image/jpeg", 0.9));
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function progress(p) { bar.hidden = p == null; barIn.style.width = Math.max(4, Math.min(100, p || 0)) + "%"; }

  async function run(e) {
    e.preventDefault(); if (busy) return;
    const fd = new FormData(); fd.append("mode", mode); fd.append("use", form.elements.use.value);
    if (!form.elements.agree.checked) { say("사진 · 글의 권리를 확인하는 칸에 체크해 주세요.", true); return; }
    fd.append("agree", "1");
    try {
      if (mode === "text") { const t = form.elements.prompt.value.trim(); if (t.length < 2) throw new Error("만들 물건을 글로 적어 주세요. 예: 귀여운 고양이 저금통"); fd.append("prompt", t); }
      else {
        const views = mode === "multi" ? ["front", "left", "back", "right"] : ["front"]; let n = 0;
        for (const v of views) { const inp = form.elements[mode === "multi" ? "m_" + v : "img"]; const b = await shrink(inp && inp.files[0]); if (b) { fd.append(v, b, v + ".jpg"); n++; } else if (v === "front") throw new Error("정면 사진을 골라 주세요."); }
        if (mode === "multi" && n < 2) throw new Error("여러 각도 방식은 정면 + 한 장 이상이 필요합니다.");
      }
    } catch (err) { say(err.message, true); return; }
    busy = true; go.disabled = true; prev.hidden = true; progress(2); say("AI에 보내는 중입니다…");
    track("ai3d_start", { ai_mode: mode }); if (qb) qb.hidden = true;
    let j;
    try { j = await (await fetch("/api/ai3d/start", { method: "POST", body: fd, credentials: "same-origin" })).json(); } catch (err) { j = { message: "보내지 못했습니다. 인터넷 연결을 확인해 주세요." }; }
    if (!j.ok) { busy = false; progress(null); say(j.message || "만들기를 시작하지 못했습니다.", true); await load(); return; }
    if (S && j.left != null) { S.left = j.left; }
    try { sessionStorage.setItem("ai3d:last", j.id); } catch (err) {}
    await watch(j.id);
  }
  async function watch(id) {
    busy = true; go.disabled = true; const t0 = Date.now(); let pct = 3;
    say(`AI가 3D 모델을 만드는 중입니다. 보통 1~3분 걸립니다. 이 창을 닫지 마세요.`);
    for (;;) {
      await sleep(4000);
      let r; try { r = await (await fetch("/api/ai3d/job?id=" + id, { credentials: "same-origin" })).json(); } catch (err) { continue; }
      if (r.error) { say(r.message || "작업을 찾지 못했습니다.", true); break; }
      pct = r.pct ? Math.max(pct, r.pct) : Math.min(92, pct + 3); progress(pct);
      const sec = Math.round((Date.now() - t0) / 1000);
      if (r.st === "queued") say(`순서를 기다리는 중입니다… (${sec}초)`);
      else if (r.st === "running") say(`3D 모델을 만드는 중입니다… ${r.pct ? r.pct + "% · " : ""}${sec}초`);
      if (r.prev) { prev.src = "/api/ai3d/preview?id=" + id; prev.hidden = false; }
      if (r.st === "failed") { say(r.why || "만들지 못했습니다. 다른 사진으로 다시 해 보세요. (쓴 횟수는 돌려드렸습니다)", true); track("ai3d_fail"); break; }
      if (r.st === "done") { await open(id); break; }
      if (Date.now() - t0 > 32 * 60e3) { say("시간이 너무 오래 걸립니다. 잠시 뒤 이 페이지를 다시 열면 이어서 확인합니다.", true); break; }
    }
    busy = false; progress(null); try { sessionStorage.removeItem("ai3d:last"); } catch (err) {} await load();
  }
  let qb = null; // 완성 뒤 '출력 견적' 단추 (다른 도구처럼 견적 · 문의로 이어진다)
  function qbtn() {
    if (!qb) { qb = el("div", { class: "ai3d__lbtn" }); const b = el("button", { type: "button", class: "btn btn--blue", text: "이 모델 3D 프린팅 견적 받기" });
      b.addEventListener("click", () => { track("ai3d_quote"); root.p3.quote(); }); qb.append(b); msg.after(qb); }
    qb.hidden = false;
  }
  const AI_MM = 100; // AI 모델을 열 때 맞추는 가장 긴 변 (mm), 피규어 한 손 크기
  async function open(id) {
    say("완성! 모델 파일을 받는 중입니다…");
    try {
      const r = await fetch("/api/ai3d/file?id=" + id, { credentials: "same-origin" }); if (!r.ok) throw new Error();
      const f = new File([await r.blob()], `ai-3d-${id.slice(0, 6)}.glb`, { type: "model/gltf-binary" });
      await root.p3.open([f], { fit: AI_MM }); track("ai3d_done");
      say(`완성했습니다. AI 모델은 실제 크기 정보가 없어 가장 긴 변 ${AI_MM} mm 로 맞췄어요. 원하는 크기는 아래 '가장 긴 변 (mm)'에서 바꾸면 무게 · 견적이 다시 계산됩니다. 돌려 보고, 오른쪽에서 STL · 3MF 등으로 내려받거나 바로 출력 견적을 받아 보세요. 모양이 마음에 안 들면 다시 만들거나 다른 사진으로 해 보세요.`);
      qbtn(); root.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) { say("완성했지만 파일을 받지 못했습니다. 잠시 뒤 새로고침해 주세요.", true); }
  }

  { const inp = form.elements.img, lab = inp && inp.closest(".ai3d__file"), nm = $("[data-ai-fname]"), ico = lab && lab.querySelector(".ai3d__fico"), ico0 = ico && ico.innerHTML; // 고른 사진 이름 · 작은 미리보기
    if (inp) inp.addEventListener("change", () => { const f = inp.files[0]; lab.classList.toggle("is-on", !!f); nm.textContent = f ? f.name : "사진을 끌어 놓거나 눌러서 고르세요";
      if (f && /^image\//.test(f.type)) { const im = new Image(); im.alt = ""; im.src = URL.createObjectURL(f); ico.textContent = ""; ico.append(im); } else ico.innerHTML = ico0; }); }
  $$("[data-ai-mode]").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.aiMode)));
  form.addEventListener("submit", run);
  setMode("image");
  load().then(() => { let last = null; try { last = sessionStorage.getItem("ai3d:last"); } catch (err) {} if (last && S && S.login) watch(last); });
})();
// 첫 화면 예시(사진 → 3D 모델): 6초마다 다음 예시, 단추로 고르기. 화면 밖이거나 움직임 줄이기면 멈춘다.
(() => {
  const fig = document.querySelector("[data-a3x]"); if (!fig) return;
  const pairs = [...fig.querySelectorAll("[data-a3x-i]")], dots = [...fig.querySelectorAll("[data-a3x-go]")];
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let cur = 0, timer = 0, seen = true;
  const show = (i) => {
    cur = (i + pairs.length) % pairs.length;
    pairs.forEach((p, k) => { const on = k === cur; p.classList.toggle("is-on", on); p.toggleAttribute("aria-hidden", !on); p.querySelectorAll("img").forEach((im) => { if (on) im.loading = "eager"; }); });
    dots.forEach((d, k) => { d.classList.toggle("is-on", k === cur); d.setAttribute("aria-pressed", k === cur ? "true" : "false"); });
  };
  const loop = () => { clearTimeout(timer); if (!still && seen) timer = setTimeout(() => { show(cur + 1); loop(); }, 6500); };
  dots.forEach((d, k) => d.addEventListener("click", () => { show(k); loop(); }));
  if ("IntersectionObserver" in window) new IntersectionObserver(([en]) => { seen = en.isIntersecting; seen ? loop() : clearTimeout(timer); }).observe(fig);
  loop();
})();

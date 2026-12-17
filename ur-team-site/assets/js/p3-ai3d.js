// AI 3D 만들기: 사진 1장 · 여러 각도 사진 · 글 → 3D 모델(GLB). 서버 /api/ai3d/* 가 AI 엔진(Tripo · Meshy · Hunyuan3D 중 열쇠가 있는 것, 2026-12-17 기준 Tripo 만)에 맡기고,
// 끝나면 받은 GLB 를 같은 화면의 3D 뷰어(p3-tools.js root.p3.open)로 열어 색 그대로 보여 준다 → 내려받기 · 출력 견적으로 이어진다.
// 사진은 브라우저에서 긴 변 2048px JPEG 로 줄여 보낸다(용량 · 속도). 로그인한 손님만, 하루 횟수 제한(관리자 설정).
(() => {
  const root = document.querySelector("[data-p3tool]"), box = document.querySelector("[data-ai3d]");
  if (!root || !box || !root.p3) return;
  const $ = (q) => box.querySelector(q), $$ = (q) => [...box.querySelectorAll(q)];
  const form = $("form"), msg = $("[data-ai-msg]"), bar = $("[data-ai-bar]"), barIn = bar.querySelector("i"), prev = $("[data-ai-prev]");
  const go = $("[data-ai-go]"), left = $("[data-ai-left]"), login = $("[data-ai-login]");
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
  function engines() { // 고른 방식을 지원하는 엔진만 고를 수 있다
    const sel = form.elements.engine; if (!S) return;
    const ok = S.engines.filter((e) => e.modes.includes(mode)), cur = sel.value;
    sel.textContent = "";
    if (ok.length > 1) sel.append(new Option("자동 (추천)", ""));
    ok.forEach((e) => sel.append(new Option(e.name, e.id)));
    if (ok.some((e) => e.id === cur)) sel.value = cur;
    sel.closest("label").hidden = ok.length < 2; // 엔진이 하나뿐이면 고를 것이 없어 칸을 숨긴다
    go.disabled = !ok.length || busy;
    if (!ok.length) say(`${MODE_TXT[mode]} 방식은 지금 준비 중입니다. 다른 방식을 골라 주세요.`, true);
  }
  function state() {
    if (!S) return;
    const next = location.pathname;
    login.hidden = S.login || !S.on; form.hidden = !S.on;
    if (!S.on) { say("AI 3D 만들기를 준비하고 있습니다. 곧 열립니다. 그동안 사진을 보내 주시면 직접 모델링해 드립니다.", false); return; }
    if (!S.login) {
      login.querySelectorAll("a[data-pv]").forEach((a) => { a.href = `/api/auth/${a.dataset.pv}/start?next=${encodeURIComponent(next)}`; a.hidden = !S.providers[a.dataset.pv]; });
      say("구글 · 카카오로 로그인하면 하루 " + S.per + "번까지 무료로 만들 수 있습니다.");
    }
    if (S.login && !busy && msg.textContent === "불러오는 중…") say("사진을 고르고 '3D 모델 만들기'를 누르세요. 보통 1~3분 걸립니다.");
    left.textContent = S.boss ? "관리자: 횟수 제한 없음" : S.login ? (S.full ? "오늘 준비한 횟수가 모두 찼습니다 (내일 다시 열립니다)" : `오늘 ${S.left}번 남음`) : "";
    go.disabled = busy || !S.login || (!S.boss && !S.left);
    engines();
    if (S.login && !S.boss && !S.left) go.disabled = true;
  }
  async function load() {
    try { S = await (await fetch("/api/ai3d/status", { credentials: "same-origin" })).json(); } catch (e) { S = { on: false, engines: [] }; }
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
    const fd = new FormData(); fd.append("mode", mode); fd.append("use", form.elements.use.value); fd.append("engine", form.elements.engine.value || "");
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
    busy = true; go.disabled = true; prev.hidden = true; progress(2); say("AI 엔진에 보내는 중입니다…");
    track("ai3d_start", { ai_mode: mode });
    let j;
    try { j = await (await fetch("/api/ai3d/start", { method: "POST", body: fd, credentials: "same-origin" })).json(); } catch (err) { j = { message: "보내지 못했습니다. 인터넷 연결을 확인해 주세요." }; }
    if (!j.ok) { busy = false; progress(null); say(j.message || "만들기를 시작하지 못했습니다.", true); await load(); return; }
    if (S && j.left != null) { S.left = j.left; }
    try { sessionStorage.setItem("ai3d:last", j.id); } catch (err) {}
    await watch(j.id, j.engine);
  }
  async function watch(id, eng) {
    busy = true; go.disabled = true; const t0 = Date.now(); let pct = 3;
    say(`${eng ? eng + " 엔진이 " : ""}3D 모델을 만드는 중입니다. 보통 1~3분 걸립니다. 이 창을 닫지 마세요.`);
    for (;;) {
      await sleep(4000);
      let r; try { r = await (await fetch("/api/ai3d/job?id=" + id, { credentials: "same-origin" })).json(); } catch (err) { continue; }
      if (r.error) { say(r.message || "작업을 찾지 못했습니다.", true); break; }
      pct = r.pct ? Math.max(pct, r.pct) : Math.min(92, pct + 3); progress(pct);
      const sec = Math.round((Date.now() - t0) / 1000);
      if (r.st === "queued") say(`순서를 기다리는 중입니다… (${sec}초)`);
      else if (r.st === "running") say(`3D 모델을 만드는 중입니다… ${r.pct ? r.pct + "% · " : ""}${sec}초`);
      if (r.prev) { prev.src = "/api/ai3d/preview?id=" + id; prev.hidden = false; }
      if (r.st === "failed") { say(r.why || "만들지 못했습니다. 다른 사진으로 다시 해 보세요. (실패한 작업도 횟수에 들어갑니다)", true); track("ai3d_fail"); break; }
      if (r.st === "done") { await open(id); break; }
      if (Date.now() - t0 > 32 * 60e3) { say("시간이 너무 오래 걸립니다. 잠시 뒤 이 페이지를 다시 열면 이어서 확인합니다.", true); break; }
    }
    busy = false; progress(null); try { sessionStorage.removeItem("ai3d:last"); } catch (err) {} await load();
  }
  const AI_MM = 100; // AI 모델을 열 때 맞추는 가장 긴 변 (mm), 피규어 한 손 크기
  async function open(id) {
    say("완성! 모델 파일을 받는 중입니다…");
    try {
      const r = await fetch("/api/ai3d/file?id=" + id, { credentials: "same-origin" }); if (!r.ok) throw new Error();
      const f = new File([await r.blob()], `ai-3d-${id.slice(0, 6)}.glb`, { type: "model/gltf-binary" });
      await root.p3.open([f], { fit: AI_MM }); track("ai3d_done");
      say(`완성했습니다. AI 모델은 실제 크기 정보가 없어 가장 긴 변 ${AI_MM} mm 로 맞췄어요. 원하는 크기는 아래 '가장 긴 변 (mm)'에서 바꾸면 무게 · 견적이 다시 계산됩니다. 돌려 보고, 오른쪽에서 STL · 3MF 등으로 내려받거나 바로 출력 견적을 받아 보세요. 모양이 마음에 안 들면 ${S && S.engines.length > 1 ? "다른 사진 · 엔진으로" : "다시 만들거나 다른 사진으로"} 해 보세요.`);
      root.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) { say("완성했지만 파일을 받지 못했습니다. 잠시 뒤 새로고침해 주세요.", true); }
  }

  $$("[data-ai-mode]").forEach((b) => b.addEventListener("click", () => setMode(b.dataset.aiMode)));
  form.addEventListener("submit", run);
  setMode("image");
  load().then(() => { let last = null; try { last = sessionStorage.getItem("ai3d:last"); } catch (err) {} if (last && S && S.login) watch(last, ""); });
})();

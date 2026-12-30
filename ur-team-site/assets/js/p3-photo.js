// 사진에 치수 적기(/3d-tools/photo-measure/): 사진 위에 선을 긋고 치수를 적어 그림 한 장으로 저장하거나 그대로 문의에 붙인다. 사진은 문의를 보낼 때만 나간다.
(() => {
  const d = document, root = d.querySelector("[data-photo]"); if (!root) return;
  const EN = d.documentElement.lang === "en", t2 = (ko, en) => (EN ? en : ko), $ = (q) => root.querySelector(q), ga = (e) => { try { window.gtag && gtag("event", e, { lead_page: location.pathname }); } catch (x) {} };
  const cv = $("[data-cv]"), g = cv.getContext("2d"), pick = $("[data-in]"), list = $("[data-list]"), msg = $("[data-msg]"), stage = $("[data-stage]"), work = $("[data-work]"), tabs = $("[data-tabs]"), hist = [];
  const MAX = 4, shots = []; let cur = -1, sel = -1, drag = null, demo = false;
  const say = (t, bad) => { msg.textContent = t; msg.classList.toggle("is-bad", !!bad); }, S = () => shots[cur], len = (l) => Math.hypot(l.b[0] - l.a[0], l.b[1] - l.a[1]), mm = (v) => { const n = parseFloat(String(v).replace(",", ".")); return Number.isFinite(n) && n > 0 ? n : 0; };
  // 적은 치수가 하나라도 있으면 나머지는 길이 비율로 어림해 준다 (비스듬히 찍은 사진은 다를 수 있어 '약'을 붙인다)
  const scale = (s) => { const k = s.L.filter((l) => mm(l.v)).map((l) => mm(l.v) / len(l)).sort((a, b) => a - b); return k.length ? k[k.length >> 1] : 0; }, near = (s, l) => { const k = scale(s); return k && !mm(l.v) ? k * len(l) : 0; }, show = (n) => (n >= 100 ? Math.round(n) : Math.round(n * 10) / 10);
  const word = (s, l) => (l.v.trim() ? (mm(l.v) && /^[\d.,\s]+$/.test(l.v) ? l.v.trim() + " mm" : l.v.trim()) : near(s, l) ? t2("약 ", "~") + show(near(s, l)) + " mm" : "?");

  // u = 화면에서 1 이 되는 크기. 저장할 때도 같은 함수로 그려 화면과 똑같이 나온다
  function paint(c, s, u, pickd) {
    c.drawImage(s.img, 0, 0, s.w, s.h); c.lineCap = "round"; c.lineJoin = "round";
    s.L.forEach((l, i) => {
      const [x, y] = l.a, [X, Y] = l.b, n = len(l) || 1, nx = -(Y - y) / n, ny = (X - x) / n, q = 9 * u, on = i === pickd; const path = () => { c.beginPath(); c.moveTo(x, y); c.lineTo(X, Y); for (const [a, b] of [l.a, l.b]) { c.moveTo(a + nx * q, b + ny * q); c.lineTo(a - nx * q, b - ny * q); } c.stroke(); };
      c.strokeStyle = "rgba(255,255,255,.95)"; c.lineWidth = 7 * u; path(); c.strokeStyle = "#111315"; c.lineWidth = (on ? 3.4 : 2.6) * u; path();
      if (on) for (const [a, b] of [l.a, l.b]) { c.beginPath(); c.arc(a, b, 9 * u, 0, 7); c.fillStyle = "#fff"; c.fill(); c.lineWidth = 2.6 * u; c.stroke(); }
      const t = `${i + 1}   ${word(s, l)}`, z = s.w / u < 480 ? 0.84 : 1, f = 15 * z * u; c.font = `700 ${f}px "Pretendard Variable", Pretendard, sans-serif`; const w = c.measureText(t).width + 18 * z * u, h = 27 * z * u; let cx = (x + X) / 2 + nx * 24 * z * u, cy = (y + Y) / 2 + ny * 24 * z * u; cx = Math.min(s.w - w / 2 - 4 * u, Math.max(w / 2 + 4 * u, cx)); cy = Math.min(s.h - h / 2 - 4 * u, Math.max(h / 2 + 4 * u, cy)); l.tag = [cx, cy, w, h];
      c.fillStyle = "#111315"; c.beginPath(); c.roundRect(cx - w / 2, cy - h / 2, w, h, 7 * u); c.fill(); c.strokeStyle = "rgba(255,255,255,.9)"; c.lineWidth = 1.5 * u; c.stroke(); c.fillStyle = "#fff"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText(t, cx, cy + u);
    });
  }
  let vw = 0, U = 1; // U: 사진 몇 칸이 화면 1 픽셀인지
  function draw() {
    const s = S(); if (!s) return; const box = stage.clientWidth, hmax = Math.max(300, Math.min(innerHeight * 0.68, 760)); if (!box) return; const k = Math.min(box / s.w, hmax / s.h), r = Math.min(3, devicePixelRatio || 1); vw = s.w * k; U = 1 / k;
    cv.style.width = vw + "px"; cv.style.height = s.h * k + "px"; const W = Math.round(vw * r), H = Math.round(s.h * k * r); if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; } g.setTransform(k * r, 0, 0, k * r, 0, 0); paint(g, s, U, sel);
    if (drag && drag.touch && drag.p) { // 손가락에 가려지는 끝점을 돋보기로 보여 준다
      const [px, py] = drag.p, R = 54 * U, z = 2.4, cx = px < s.w / 2 ? s.w - R - 10 * U : R + 10 * U, cy = R + 10 * U; g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.clip(); g.fillStyle = "#e9ebee"; g.fillRect(cx - R, cy - R, R * 2, R * 2); g.translate(cx, cy); g.scale(z, z); g.translate(-px, -py); g.drawImage(s.img, 0, 0, s.w, s.h); g.restore();
      g.strokeStyle = "#111315"; g.lineWidth = 2 * U; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.moveTo(cx - 10 * U, cy); g.lineTo(cx + 10 * U, cy); g.moveTo(cx, cy - 10 * U); g.lineTo(cx, cy + 10 * U); g.stroke(); }
  }
  const save = () => { hist.push(JSON.stringify(shots.map((s) => s.L))); if (hist.length > 60) hist.shift(); };
  function rows() {
    const s = S(); list.textContent = ""; s.L.forEach((l, i) => {
      const li = d.createElement("li"), n = d.createElement("b"), inp = d.createElement("input"), u = d.createElement("i"), x = d.createElement("button"); n.textContent = i + 1; inp.value = l.v; inp.inputMode = "decimal"; inp.maxLength = 30; inp.setAttribute("aria-label", t2(`${i + 1}번 치수 (mm)`, `Dimension ${i + 1} (mm)`)); inp.placeholder = near(s, l) ? t2("약 ", "about ") + show(near(s, l)) : t2("예: 35", "e.g. 35"); u.textContent = "mm"; x.type = "button"; x.textContent = "×"; x.setAttribute("aria-label", t2(`${i + 1}번 지우기`, `Delete ${i + 1}`));
      inp.addEventListener("focus", () => { sel = i; draw(); }); inp.addEventListener("input", () => { l.v = inp.value; list.querySelectorAll("input").forEach((e, j) => { if (j !== i) e.placeholder = near(s, s.L[j]) ? t2("약 ", "about ") + show(near(s, s.L[j])) : t2("예: 35", "e.g. 35"); }); draw(); }); inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); inp.blur(); } });
      x.addEventListener("click", () => { save(); s.L.splice(i, 1); sel = -1; rows(); draw(); }); li.append(n, inp, u, x); list.append(li); });
    $("[data-ref]").hidden = !s.L.length; $("[data-empty]").hidden = !!s.L.length; $("[data-undo]").disabled = !hist.length;
    tabs.textContent = ""; tabs.hidden = shots.length < 2 && !shots.length; shots.forEach((q, i) => { const b = d.createElement("button"); b.type = "button"; b.textContent = t2(`사진 ${i + 1}`, `Photo ${i + 1}`); b.setAttribute("aria-pressed", i === cur); b.addEventListener("click", () => { cur = i; sel = -1; rows(); draw(); }); tabs.append(b); });
    if (shots.length < MAX) { const b = d.createElement("button"); b.type = "button"; b.className = "is-add"; b.textContent = t2("+ 사진 더하기", "+ Add a photo"); b.addEventListener("click", () => pick.click()); tabs.append(b); }
  }
  // ── 긋기 · 옮기기 ──
  const at = (e) => { const b = cv.getBoundingClientRect(), s = S(); return [Math.min(s.w, Math.max(0, (e.clientX - b.left) * U)), Math.min(s.h, Math.max(0, (e.clientY - b.top) * U))]; }, D = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  cv.addEventListener("pointerdown", (e) => {
    const s = S(); if (!s || e.button > 0 || drag) return; const p = at(e), touch = e.pointerType !== "mouse", R = (touch ? 24 : 13) * U; let hit = null;
    for (let i = s.L.length - 1; i >= 0 && !hit; i--) { const l = s.L[i], t = l.tag; if (D(p, l.a) < R) hit = [i, "a"]; else if (D(p, l.b) < R) hit = [i, "b"]; else if (t && Math.abs(p[0] - t[0]) < t[2] / 2 + 4 * U && Math.abs(p[1] - t[1]) < t[3] / 2 + 4 * U) hit = [i, "t"]; }
    e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch (x) {}
    if (hit && hit[1] === "t") { sel = hit[0]; draw(); const inp = list.querySelectorAll("input")[sel]; if (inp) setTimeout(() => inp.focus({ preventScroll: innerWidth > 900 }), 0); return; }
    if (!hit && s.L.length >= 20) return say(t2("한 사진에 20개까지 적을 수 있어요. 나머지는 사진을 하나 더 올려 적어 주세요.", "Up to 20 dimensions per photo. Add another photo for more."), true);
    save(); if (hit) { sel = hit[0]; drag = { l: s.L[hit[0]], k: hit[1], touch, p }; } else { const l = { a: p, b: p.slice(), v: "" }; s.L.push(l); sel = s.L.length - 1; drag = { l, k: "b", touch, p, fresh: true }; } draw();
  });
  cv.addEventListener("pointermove", (e) => { if (!drag) return; const p = at(e), o = drag.k === "a" ? drag.l.b : drag.l.a, dx = p[0] - o[0], dy = p[1] - o[1], n = Math.hypot(dx, dy); if (n > 30 * U) { if (Math.abs(dy) < n * 0.035) p[1] = o[1]; else if (Math.abs(dx) < n * 0.035) p[0] = o[0]; } drag.l[drag.k] = p; drag.p = p; draw(); }); // 거의 가로 · 세로면 반듯하게
  const end = (e) => { if (!drag) return; const { l, fresh } = drag, s = S(); drag = null; if (len(l) < 12 * U) { if (fresh) { s.L.pop(); sel = -1; } hist.pop(); say(t2("재고 싶은 곳의 한쪽 끝에서 다른 쪽 끝까지 끌어 주세요.", "Drag from one end of the part to the other.")); return draw(); }
    if (demo && fresh) demo = false; rows(); draw(); if (fresh) { ga("p3_photo_line"); say(t2("치수를 적어 주세요. 모르면 비워 두어도 됩니다.", "Type the length. Leave it blank if you do not know.")); const inp = list.querySelectorAll("input")[sel]; if (inp && e.pointerType === "mouse") inp.focus({ preventScroll: true }); } };
  cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
  // ── 사진 열기 ──
  function add(img) { const k = Math.min(1, 2400 / Math.max(img.width, img.height)), w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(img.height * k)), c = d.createElement("canvas"); c.width = w; c.height = h; c.getContext("2d").drawImage(img, 0, 0, w, h); if (demo) { shots.length = 0; hist.length = 0; demo = false; } shots.push({ img: c, w, h, L: [] }); cur = shots.length - 1; sel = -1; hist.length = 0; root.classList.add("is-on"); work.hidden = false; $("[data-cap]").hidden = true; rows(); draw(); }
  const load = (src) => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = src; });
  async function open(files) { let bad = 0, n = 0; for (const f of files) { if (!demo && shots.length >= MAX) { say(t2("사진은 4장까지 올릴 수 있어요.", "Up to 4 photos."), true); break; } const u = URL.createObjectURL(f); try { add(await load(u)); n++; } catch (e) { bad++; } URL.revokeObjectURL(u); }
    if (n) { ga("p3_photo_open"); say(t2("재고 싶은 곳의 한쪽 끝에서 다른 쪽 끝까지 끌어 주세요.", "Drag from one end of the part to the other.")); } if (bad) say(t2("이 사진은 브라우저에서 열리지 않습니다. JPG 로 저장하거나 화면을 캡처해 올려 주세요.", "This photo does not open in the browser. Save it as JPG or use a screenshot."), true); }
  pick.addEventListener("change", () => { open([...pick.files]); pick.value = ""; });
  for (const el of [root]) { el.addEventListener("dragover", (e) => { e.preventDefault(); root.classList.add("is-drop"); }); el.addEventListener("dragleave", (e) => { if (!root.contains(e.relatedTarget)) root.classList.remove("is-drop"); }); el.addEventListener("drop", (e) => { e.preventDefault(); root.classList.remove("is-drop"); open([...e.dataTransfer.files].filter((f) => /^image\//.test(f.type))); }); }
  addEventListener("paste", (e) => { const f = [...(e.clipboardData?.files || [])].filter((x) => /^image\//.test(x.type)); if (f.length) open(f); });
  $("[data-demo]")?.addEventListener("click", async () => { try { add(await load("/assets/img/p3/gen-nylon.webp")); const s = S(), q = (x, y) => [s.w * x, s.h * y]; s.L.push({ a: q(0.362, 0.71), b: q(0.614, 0.71), v: "42" }, { a: q(0.735, 0.61), b: q(0.485, 0.45), v: "" }, ...(innerWidth < 600 ? [] : [{ a: q(0.668, 0.77), b: q(0.832, 0.77), v: "" }])); demo = true; $("[data-cap]").hidden = false; rows(); draw(); say(t2("예시입니다. 하나만 적어도 나머지는 비율로 어림해 줍니다.", "Sample. Type one length and the others are estimated from it.")); } catch (e) {} });
  $("[data-undo]").addEventListener("click", () => { const h = hist.pop(); if (!h) return; JSON.parse(h).forEach((L, i) => { if (shots[i]) shots[i].L = L; }); sel = -1; rows(); draw(); });
  $("[data-again]").addEventListener("click", () => pick.click());
  $("[data-ref]").querySelectorAll("button").forEach((b) => b.addEventListener("click", () => { const s = S(), l = s.L[sel] || s.L[s.L.length - 1]; if (!l) return; save(); l.v = b.dataset.mm; rows(); draw(); say(t2(`${s.L.indexOf(l) + 1}번 선을 ${b.dataset.mm} mm 로 맞췄습니다.`, `Line ${s.L.indexOf(l) + 1} set to ${b.dataset.mm} mm.`)); }));
  // ── 내보내기 · 문의 ──
  async function out() { // 사진을 세로로 이어 한 장으로
    const L = shots, W = Math.min(2000, Math.max(...L.map((s) => s.w), 900)), hs = L.map((s) => Math.round((s.h * W) / s.w)), c = d.createElement("canvas"); let H = hs.reduce((a, b) => a + b, 0) + 16 * (L.length - 1), z = Math.min(1, 12000 / H); c.width = Math.round(W * z); c.height = Math.round(H * z); const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); let y = 0;
    L.forEach((s, i) => { x.save(); x.setTransform(z * (W / s.w), 0, 0, z * (W / s.w), 0, y * z); paint(x, s, s.w / 860, -1); x.restore(); y += hs[i] + 16; }); return new Promise((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("blob"))), "image/jpeg", 0.88)); }
  const text = () => shots.map((s, i) => (s.L.length ? (shots.length > 1 ? t2(`사진 ${i + 1}: `, `Photo ${i + 1}: `) : "") + s.L.map((l, j) => `${j + 1}) ${word(s, l)}`).join(", ") : "")).filter(Boolean).join(" / ");
  const NAME = () => (EN ? "photo-dimensions.jpg" : "사진_치수.jpg");
  $("[data-save]").addEventListener("click", async () => { try { const a = d.createElement("a"), u = URL.createObjectURL(await out()); a.href = u; a.download = NAME(); a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); ga("p3_photo_save"); say(t2("치수를 적은 사진을 저장했습니다.", "Saved the photo with dimensions.")); } catch (e) { say(t2("저장하지 못했습니다. 화면을 캡처해 주세요.", "Could not save. Please take a screenshot."), true); } });
  root.querySelectorAll("[data-ask]").forEach((b) => b.addEventListener("click", async () => {
    const f = d.querySelector("#inq form[data-lead]"); if (!f) { location.href = t2("/3d-printing/#quote", "/en/3d-printing/#quote"); return; } ga("p3_photo_ask");
    if (!demo) try { const file = new File([await out()], NAME(), { type: "image/jpeg" }), fi = f.querySelector('input[type="file"][name="attachment"]'), dt = new DataTransfer(); dt.items.add(file); fi.files = dt.files; fi.dispatchEvent(new Event("change", { bubbles: true })); const it = f.querySelector(`[data-msg-part="${t2("만들 물건", "Item")}"]`), n = text(); if (it && !it.value.trim()) it.value = n ? t2(`사진에 적은 치수: ${n}\n`, `Dimensions on the photo: ${n}\n`) : ""; } catch (e) {}
    d.getElementById("inq").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); const w = f.querySelector(`[data-msg-part="${t2("만들 물건", "Item")}"]`); if (w) setTimeout(() => { w.focus({ preventScroll: true }); w.setSelectionRange(w.value.length, w.value.length); }, 500);
  }));
  addEventListener("resize", draw); d.fonts?.ready?.then(draw);
})();

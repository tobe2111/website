// 유어팀 무료 3D 만들기: 키링 · 명판(글자) / 리토판(사진). 만든 모델은 p3-tools.js 뷰어로 넘긴다(p3:mesh).
// 둘 다 '높이 지도'(칸마다 높이)를 닫힌 메시로 바꾼다 — 구멍 없이 바로 출력할 수 있게.
(() => {
  const d = document, root = d.querySelector("[data-p3tool]"), form = d.querySelector("[data-gen]");
  const EN = d.documentElement.lang === "en", kind = form?.dataset.gen;
  const send = (name, m, msg) => root.dispatchEvent(new CustomEvent("p3:mesh", { detail: { name, file: name, pos: m.pos, idx: m.idx, msg } }));
  const say = (t) => { const el = root.querySelector("[data-msg]"); if (el) el.textContent = t; };

  // ── 여러 높이 단계를 가진 칸 지도 → 닫힌 메시 (키링 · 명판) ───────────────
  // h: Float32Array(W*H), 칸 크기 c(mm). 옆면은 단계마다 잘라 이음매가 어긋나지 않게 한다.
  function terraced(h, W, H, c) {
    // 대각선으로만 닿는 칸(체스판 모양)은 모서리 하나를 네 면이 나눠 써서 '열린 모서리'로 잡힌다 → 낮은 칸 하나를 올려 이어 준다
    for (let pass = 0; pass < 8; pass++) {
      let fix = 0;
      for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
        const i = y * W + x, a = h[i], b = h[i + 1], e = h[i + W], f = h[i + W + 1];
        if (a === b && a === e && a === f) continue;
        for (const L of [a, b, e, f]) {
          if (!(L > 0)) continue;
          const A = a >= L, B = b >= L, E = e >= L, F = f >= L;
          if (A === F && B === E && A !== B) { if (A) { if (b < L) h[i + 1] = L; } else if (a < L) h[i] = L; fix++; break; }
        }
      }
      if (!fix) break;
    }
    const levels = [...new Set(h)].filter((v) => v > 0).sort((a, b) => a - b); levels.unshift(0);
    const li = new Map(levels.map((v, i) => [v, i])), NL = levels.length;
    const pos = [], idx = [], vm = new Map();
    const V = (x, y, l) => { const k = (y * (W + 1) + x) * NL + l; let i = vm.get(k); if (i === undefined) { i = pos.length / 3; vm.set(k, i); pos.push(x * c, (H - y) * c, levels[l]); } return i; };
    const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : h[y * W + x]);
    const tri = (a, b, e) => idx.push(a, b, e);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const z = h[y * W + x]; if (!(z > 0)) continue;
      const L = li.get(z);
      // 위 · 아래 (화면 y 는 아래로 자라므로 mm 좌표에서는 뒤집힌다)
      tri(V(x, y + 1, L), V(x + 1, y + 1, L), V(x + 1, y, L)); tri(V(x, y + 1, L), V(x + 1, y, L), V(x, y, L));
      tri(V(x, y + 1, 0), V(x + 1, y, 0), V(x + 1, y + 1, 0)); tri(V(x, y + 1, 0), V(x, y, 0), V(x + 1, y, 0));
      // 옆면: 이웃이 더 낮으면 그 높이부터 내 높이까지
      for (const [nx, ny, p, q] of [[x + 1, y, [x + 1, y + 1], [x + 1, y]], [x - 1, y, [x, y], [x, y + 1]], [x, y - 1, [x + 1, y], [x, y]], [x, y + 1, [x, y + 1], [x + 1, y + 1]]]) {
        const zn = at(nx, ny); if (zn >= z) continue;
        for (let l = li.get(zn); l < L; l++) { const a = V(p[0], p[1], l), b = V(q[0], q[1], l), e = V(q[0], q[1], l + 1), f = V(p[0], p[1], l + 1); tri(a, b, e); tri(a, e, f); }
      }
    }
    return { pos: new Float32Array(pos), idx: new Uint32Array(idx) };
  }

  window.P3Terraced = terraced; // p3-more.js (QR 키링 · 로고 3D · 공차 시험 조각)도 같은 방식으로 만든다
  if (!root || !form) return;

  // ── 키링 · 명판 ─────────────────────────────────────────────
  const FONT = (w) => `${w} 100px Pretendard, "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;
  let turn = 0;
  async function keychain() { // 매끈한 윤곽으로 만든다. 계산기를 못 받으면(아주 옛 브라우저) 예전 칸 방식으로
    const S = window.P3S, me = ++turn; let M = null; try { M = S && (await S.load()); } catch (e) {} if (!M) return keychain0(); if (me !== turn) return;
    const v = (n) => form.elements[n]?.value, num = (n, lo, hi) => Math.min(hi, Math.max(lo, +v(n) || lo)), text = ((v("text") || "").trim() || "UrTeam").slice(0, 24), shape = v("shape"), down = v("style") === "down", two = v("two") === "2";
    const polys = await S.text(text, num("th", 3, 60), v("face") || "", v("weight") || 800); if (me !== turn) return;
    if (!polys.length) throw new Error(EN ? "These letters cannot be drawn. Try other letters." : "이 글자는 그릴 수 없습니다. 다른 글자를 넣어 보세요.");
    const r = S.keychain(M, { polys, shape, down, two, base: num("base", 1.2, 10), raise: num("raise", 0.4, 5), pad: num("pad", 1, 20) }), P = root.p3;
    const name = (text.replace(/[\\/:*?"<>|\s]+/g, "_") || "keychain") + (shape === "plate" ? "_plate" : "_keyring"), nm = { one: name, plate: EN ? "Plate" : "판", art: EN ? "Letters" : "글자" };
    P.put(r.map((q) => { const m = P.mk(nm[q.id], q.pos, q.idx); if (q.id !== "one") m.fileCol = { c: q.id === "art" ? [.13, .14, .16] : [.93, .93, .9], a: 1 }; return m; }), name, EN ? `Made "${text}". Turn it around, then download or get a print quote.` : `'${text}' 모델을 만들었습니다. 돌려 보고 내려받거나 바로 출력 견적을 받으세요.`);
  }
  function keychain0() {
    const v = (n) => form.elements[n].value, num = (n, lo, hi) => Math.min(hi, Math.max(lo, +v(n) || lo));
    const text = (v("text") || "UrTeam").slice(0, 24), shape = v("shape"), style = v("style"), weight = v("weight");
    const th = num("th", 3, 60), base = num("base", 1.2, 10), raise = num("raise", 0.4, 5), pad = num("pad", 1, 20);
    const c = 0.25, ppm = 1 / c; // 0.25 mm 칸
    // 글자 크기 재기
    const m = d.createElement("canvas").getContext("2d"); m.font = FONT(weight);
    const met = m.measureText(text), asc = met.actualBoundingBoxAscent, des = met.actualBoundingBoxDescent, k = th * ppm / Math.max(1, asc + des);
    const tw = (met.actualBoundingBoxLeft + met.actualBoundingBoxRight) * k, tht = th * ppm;
    const P = pad * ppm, ring = shape === "key" ? 6 * ppm : 0, plateH = tht + P * 2, plateW = tw + P * 2;
    const W = Math.ceil(plateW + ring * 1.6) + 4, H = Math.ceil(Math.max(plateH, ring * 2)) + 4;
    if (W * H > 2.5e6) throw new Error(EN ? "Too large. Use shorter text or smaller letters." : "너무 큽니다. 글자 수를 줄이거나 글자 높이를 낮춰 주세요.");
    const cv = d.createElement("canvas"); cv.width = W; cv.height = H; const g = cv.getContext("2d", { willReadFrequently: true });
    const ox = 2 + ring * 1.6, oy = (H - plateH) / 2;
    // 판
    g.fillStyle = "#000"; const r = Math.min(plateH / 2, 4 * ppm);
    if (shape !== "none") {
      g.beginPath(); g.roundRect(ox, oy, plateW, plateH, r); g.fill();
      if (ring) { g.beginPath(); g.arc(2 + ring, H / 2, ring, 0, Math.PI * 2); g.fill(); g.fillRect(2 + ring, H / 2 - ring, ring * 0.8, ring * 2); g.globalCompositeOperation = "destination-out"; g.beginPath(); g.arc(2 + ring, H / 2, 2.4 * ppm, 0, Math.PI * 2); g.fill(); g.globalCompositeOperation = "source-over"; }
    }
    const plate = g.getImageData(0, 0, W, H).data;
    // 글자
    g.clearRect(0, 0, W, H); g.font = FONT(weight).replace("100px", `${100 * k}px`); g.textBaseline = "alphabetic";
    g.fillText(text, ox + P + met.actualBoundingBoxLeft * k, oy + P + asc * k);
    const tx = g.getImageData(0, 0, W, H).data;
    const h = new Float32Array(W * H), top = +(base + raise).toFixed(2), cut = +Math.max(0.6, base - raise).toFixed(2);
    for (let i = 0; i < W * H; i++) {
      const pl = plate[i * 4 + 3] > 127, t = tx[i * 4 + 3] > 127;
      h[i] = shape === "none" ? (t ? raise : 0) : pl ? (t ? (style === "up" ? top : cut) : base) : 0;
    }
    const mesh = terraced(h, W, H, c), name = (text.replace(/[\\/:*?"<>|\s]+/g, "_") || "keychain") + (shape === "key" ? "_keyring" : "_plate");
    send(name, mesh, EN ? `Made "${text}". Turn it around, then download or get a print quote.` : `'${text}' 모델을 만들었습니다. 돌려 보고 내려받거나 바로 출력 견적을 받으세요.`);
  }

  // ── 리토판 (사진 → 빛에 비추면 보이는 판) ───────────────────────────
  let img = null;
  function litho() {
    if (!img) { say(EN ? "Choose a photo first." : "먼저 사진을 고르세요."); return; }
    const v = (n) => form.elements[n]?.value, num = (n, lo, hi) => Math.min(hi, Math.max(lo, +v(n) || lo));
    const wmm = num("w", 30, 250), tmin = num("tmin", 0.4, 3), tmax = Math.max(tmin + 0.4, num("tmax", 1, 8)), frame = num("frame", 0, 15), c = +v("res") || 0.4, flip = form.elements.flip.checked, bend = v("bend") === "1", bri = (+v("bri") || 0) / 100, con = 1 + (+v("con") || 0) / 100;
    const nx = Math.round(wmm / c), ny = Math.max(2, Math.round(nx * img.height / img.width));
    const cv = d.createElement("canvas"); cv.width = nx; cv.height = ny; const g = cv.getContext("2d", { willReadFrequently: true });
    if (flip) { g.translate(nx, 0); g.scale(-1, 1); }
    g.drawImage(img, 0, 0, nx, ny); const px = g.getImageData(0, 0, nx, ny).data;
    const fr = Math.round(frame / c), Wv = nx + 1, Hv = ny + 1, pos = new Float32Array((Wv * Hv * (bend ? 2 : 1) + 2 * (Wv + Hv) + 1) * 3), idx = [];
    const lum = (x, y) => { x = Math.min(nx - 1, Math.max(0, x)); y = Math.min(ny - 1, Math.max(0, y)); const i = (y * nx + x) * 4; return Math.min(1, Math.max(0, ((0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255 - 0.5) * con + 0.5 + bri)); };
    // 위 면: 꼭짓점마다 두께 (어두울수록 두껍게), 테두리는 가장 두껍게
    for (let y = 0; y < Hv; y++) for (let x = 0; x < Wv; x++) {
      const inFrame = x <= fr || y <= fr || x >= nx - fr || y >= ny - fr;
      const L = (lum(x - 1, y - 1) + lum(x, y - 1) + lum(x - 1, y) + lum(x, y)) / 4;
      const z = inFrame && fr ? tmax : tmin + (1 - L) * (tmax - tmin), i = (y * Wv + x) * 3;
      pos[i] = x * c; pos[i + 1] = (ny - y) * c; pos[i + 2] = z;
    }
    const T = (x, y) => y * Wv + x;
    for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) { idx.push(T(x, y + 1), T(x + 1, y + 1), T(x + 1, y), T(x, y + 1), T(x + 1, y), T(x, y)); }
    if (bend) { // 휘어진 판: 뒷면도 칸을 나눠 120도 원통에 두른다. 세워 둔 자세로 만든다
      const B = Wv * Hv, R = (nx * c) / (2 * Math.PI / 3), Bk = (x, y) => B + T(x, y);
      for (let i = 0; i < B; i++) { pos[(B + i) * 3] = pos[i * 3]; pos[(B + i) * 3 + 1] = pos[i * 3 + 1]; pos[(B + i) * 3 + 2] = 0; }
      for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) idx.push(Bk(x, y + 1), Bk(x + 1, y), Bk(x + 1, y + 1), Bk(x, y + 1), Bk(x, y), Bk(x + 1, y));
      const side = (a, b) => idx.push(T(...a), Bk(...a), Bk(...b), T(...a), Bk(...b), T(...b));
      for (let x = 0; x < nx; x++) { side([x, ny], [x + 1, ny]); side([x + 1, 0], [x, 0]); } for (let y = 0; y < ny; y++) { side([nx, y + 1], [nx, y]); side([0, y], [0, y + 1]); }
      for (let i = 0; i < B * 2; i++) { const a = (pos[i * 3] - (nx * c) / 2) / R, r = R + pos[i * 3 + 2], up = pos[i * 3 + 1]; pos[i * 3] = r * Math.sin(a); pos[i * 3 + 1] = R - r * Math.cos(a); pos[i * 3 + 2] = up; }
      return send("lithophane_curved", { pos: pos.subarray(0, B * 6), idx: new Uint32Array(idx) }, EN ? `Curved lithophane, ${wmm} mm along the curve × ${fmt(ny * c)} mm. It stands on its own.` : `휘어진 리토판을 만들었습니다. 곡면을 따라 ${wmm} mm, 높이 ${fmt(ny * c)} mm 이고 스스로 섭니다.`);
    }
    // 둘레: 위 면 가장자리 꼭짓점과 바닥 꼭짓점을 잇는다 (바닥은 둘레 꼭짓점 + 가운데 한 점의 부채꼴 — 이음매가 정확히 맞는다)
    const ring = []; for (let x = 0; x < nx; x++) ring.push([x, ny]); for (let y = ny; y > 0; y--) ring.push([nx, y]); for (let x = nx; x > 0; x--) ring.push([x, 0]); for (let y = 0; y < ny; y++) ring.push([0, y]);
    let n = Wv * Hv; const bot = ring.map(([x, y]) => { const i = n++; pos[i * 3] = x * c; pos[i * 3 + 1] = (ny - y) * c; pos[i * 3 + 2] = 0; return i; });
    const ctr = n++; pos[ctr * 3] = nx * c / 2; pos[ctr * 3 + 1] = ny * c / 2; pos[ctr * 3 + 2] = 0;
    for (let i = 0; i < ring.length; i++) {
      const j = (i + 1) % ring.length, a = T(...ring[i]), b = T(...ring[j]);
      idx.push(a, bot[i], bot[j], a, bot[j], b); // 옆면 (바깥을 향하게)
      idx.push(ctr, bot[j], bot[i]); // 바닥
    }
    send("lithophane", { pos: pos.subarray(0, n * 3), idx: new Uint32Array(idx) }, EN ? `Lithophane ${wmm} × ${fmt(ny * c)} mm. Hold it up to a light after printing.` : `리토판 ${wmm} × ${fmt(ny * c)} mm 를 만들었습니다. 출력한 뒤 빛에 비추면 사진이 보입니다.`);
  }
  const fmt = (n) => Math.round(n * 10) / 10;

  let t = 0;
  const run = () => { clearTimeout(t); t = setTimeout(() => { const no = (e) => say((EN ? "Could not make it: " : "만들지 못했습니다: ") + window.p3Why(e)); try { kind === "litho" ? litho() : keychain().catch(no); } catch (e) { no(e); } }, 250); };
  form.addEventListener("input", (e) => { if (e.target.type !== "file") run(); });
  form.addEventListener("submit", (e) => { e.preventDefault(); run(); });
  if (kind === "litho") root.p3?.tryIt?.(EN ? "Try it with a sample photo" : "예시 사진으로 해 보기", async () => { const im = new Image(); im.src = "/assets/img/p3/gen-pet-dog.w800.webp"; await im.decode(); img = im; root.p3.demo(true); run(); });
  if (kind === "litho") form.elements.photo.addEventListener("change", () => {
    const f = form.elements.photo.files[0]; if (!f) return; root.p3?.demo?.(false);
    const im = new Image(); im.onload = () => { img = im; run(); }; im.onerror = () => say(EN ? "Could not read this image." : "이 사진을 읽지 못했습니다."); im.src = URL.createObjectURL(f);
  });
  if (kind === "keychain") (d.fonts?.ready || Promise.resolve()).then(run);
})();

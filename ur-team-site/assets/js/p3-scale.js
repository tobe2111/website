// 축척 계산기(/3d-tools/scale-calculator/): 실물 길이 ÷ 축척 = 모형 길이. 축척과 모형 길이는 서로 이어져 있어 어느 쪽을 바꿔도 된다.
// 계산은 globalThis.p3scale 에도 내놓아 tools/scale.test.mjs 가 확인한다.
(() => {
  "use strict";
  const MM = { m: 1000, cm: 10, mm: 1, ft: 304.8, in: 25.4 };
  const num = (v) => { const n = parseFloat(String(v).replace(/,(?=\d{3}\b)/g, "").replace(",", ".").replace(/[^\d.]/g, "")); return Number.isFinite(n) ? n : 0; };
  const fmt = (n) => { if (!(n > 0)) return "0"; const k = n >= 100 ? 0 : n >= 10 ? 1 : n >= 1 ? 2 : 3; return String(+n.toFixed(k)); };
  const model = (realMm, s) => realMm / s, ratio = (realMm, modelMm) => realMm / modelMm;
  globalThis.p3scale = { MM, num, fmt, model, ratio };
  if (typeof document === "undefined") return;
  const d = document, root = d.querySelector("[data-scale]"); if (!root) return;
  const EN = d.documentElement.lang === "en", t2 = (ko, en) => (EN ? en : ko), $ = (q) => root.querySelector(q), F = $("form");
  const KIND = {
    person: { mm: 1700, n: t2("사람", "person"), s: [6, 7, 8, 12, 24, 35, 72] }, car: { mm: 4700, n: t2("자동차", "car"), s: [12, 18, 24, 32, 43, 64, 87] },
    house: { mm: 10000, n: t2("건물", "building"), s: [50, 87, 100, 150, 200, 300, 500] }, other: { mm: 1000, n: t2("물건", "object"), s: [2, 4, 5, 10, 20, 50, 100] },
  };
  const REF = [[26.5, 26.5, t2("500원 동전", "Coin, 26.5 mm")], [54, 85.6, t2("신용카드", "Bank card")], [71.5, 146.6, t2("휴대폰", "Phone")], [210, 297, t2("A4 종이", "A4 sheet")], [480, 1700, t2("사람 170 cm", "Person, 170 cm")]];
  // 옆모습: 100 × 비율 칸 안에 그린다. [가로, 세로, 그림]. 길이는 사람 · 건물이 높이, 자동차 · 물건이 가로
  const SHAPE = {
    person: [34, 100, '<circle cx="17" cy="8" r="7.5"/><path d="M10 18h14q6 0 7 7l3 27-5 1-4-22v27l-2 42h-6l-1-38h-2l-1 38H8L6 58V31L4 53l-4-1 3-27q1-7 7-7z"/>'],
    car: [100, 31, '<path d="M2 23q-2-8 5-10l16-3Q34 0 46 0h12q11 0 20 10l14 3q8 2 7 11l-2 2H4z"/><circle cx="21" cy="24" r="7.4" stroke="#fff" stroke-width="1.6"/><circle cx="79" cy="24" r="7.4" stroke="#fff" stroke-width="1.6"/><path fill="#fff" d="M29 10q7-7 16-7h4v7zM52 3h6q8 0 14 7H52z"/>'],
    house: [92, 100, '<path d="M0 26h92v74H0zM8 14h50v12H8zM16 0h26v14H16z"/><path fill="#fff" d="M8 36h13v13H8zM29 36h13v13H29zM50 36h13v13H50zM71 36h13v13H71zM8 60h13v13H8zM29 60h13v13H29zM71 60h13v13H71zM48 60h17v40H48zM8 82h13v10H8zM29 82h13v10H29z"/>'],
    other: [100, 62, '<path d="M0 16 26 0h74v46L74 62H0z"/><path d="M0 16h74v46M74 16 100 0" fill="none" stroke="#fff" stroke-width="1.6"/>'],
  };
  const tall = (k) => k === "person" || k === "house";
  const len = (mm) => EN ? `${fmt(mm / 25.4)} in` : mm >= 1000 ? `${fmt(mm / 1000)} m` : mm < 10 ? `${fmt(mm)} mm` : `${fmt(mm / 10)} cm`;
  const both = (mm) => EN ? `${len(mm)} (${mm < 10 ? fmt(mm) + " mm" : fmt(mm / 10) + " cm"})` : len(mm);
  const state = { real: 0, s: 0 }; let touched = false;
  const kind = () => F.kind.value, realText = () => `${F.real.value.trim()} ${F.unit.value}`;
  function chips() {
    const box = $("[data-chips]"); box.textContent = "";
    for (const n of KIND[kind()].s) { const b = d.createElement("button"); b.type = "button"; b.textContent = `1/${n}`; b.setAttribute("aria-pressed", String(Math.abs(state.s - n) < 0.005)); b.addEventListener("click", () => { F.s.value = n; touch(); fromScale(); }); box.append(b); }
  }
  function picture(mm) {
    const k = kind(), [w, h, art] = SHAPE[k], unit = tall(k) ? mm / h : mm / w, W = w * unit, H = h * unit, big = Math.max(W, H);
    const ref = REF.reduce((a, b) => Math.abs(Math.log(b[1] / big)) < Math.abs(Math.log(a[1] / big)) ? b : a), gap = 0.18, V = 520, T = 190;
    const z = Math.min(T / Math.max(H, ref[1]), (V * (1 - gap) - 30) / (W + ref[0])), x0 = (V - (W + ref[0]) * z - V * gap) / 2, base = T + 14, x1 = x0 + W * z + V * gap, r = ref[0] === ref[1];
    const cx = x0 + (W * z) / 2, tx = (x) => Math.max(70, Math.min(V - 70, x));
    $("[data-pic]").innerHTML = `<svg viewBox="0 0 ${V} ${T + 54}" role="img" aria-label="${t2(`${ref[2]} 옆에 놓은 모형의 크기 비교`, `Size of the model next to: ${ref[2]}`)}"><path d="M0 ${base}h${V}" stroke="#d5d8dc"/><g fill="#111315" transform="translate(${x0} ${base - H * z}) scale(${unit * z})">${art}</g>${r ? `<circle cx="${x1 + ref[0] * z / 2}" cy="${base - ref[1] * z / 2}" r="${ref[0] * z / 2}" fill="#d9dce1"/>` : `<rect x="${x1}" y="${base - ref[1] * z}" width="${ref[0] * z}" height="${ref[1] * z}" rx="${Math.min(9, ref[0] * z / 8)}" fill="#d9dce1"/>${ref[1] === 146.6 ? `<rect x="${x1 + 3.6 * z}" y="${base - 143 * z}" width="${64.3 * z}" height="${139.4 * z}" rx="${6 * z}" fill="#fff"/>` : ref[1] === 85.6 ? `<rect x="${x1 + 8 * z}" y="${base - 85.6 * z}" width="${10 * z}" height="${85.6 * z}" fill="#fff"/>` : ""}`}<g text-anchor="middle" font-size="16"><text x="${tx(cx)}" y="${base + 27}" font-weight="700" fill="#111315">${t2("모형", "Model")} ${len(mm)}</text><text x="${tx(x1 + ref[0] * z / 2)}" y="${base + 27}" fill="#5b626c">${ref[2]}</text></g></svg>`;
  }
  function show() {
    const bad = !(state.real > 0) ? t2("실물 길이를 숫자로 넣어 주세요.", "Enter the real length as a number.") : !(state.s > 0) ? t2("축척이나 모형 길이를 넣어 주세요.", "Enter a scale or a model length.") : model(state.real, state.s) < 0.05 || model(state.real, state.s) > 1e6 ? t2("숫자나 단위를 다시 확인해 주세요.", "Please check the numbers and the unit.") : "";
    const hint = $("[data-hint]"); hint.textContent = bad; hint.classList.toggle("is-bad", !!bad); $("[data-out]").classList.toggle("is-off", !!bad); if (bad) return;
    const mm = model(state.real, state.s), k = KIND[kind()];
    $("[data-big]").textContent = both(mm);
    $("[data-sub]").textContent = state.s >= 1 ? t2(`실물 ${realText()} ${k.n}, 1/${fmt(state.s)} 축척`, `${realText()} ${k.n} at 1:${fmt(state.s)}`) : t2(`실물 ${realText()}보다 ${fmt(1 / state.s)}배 크게`, `${fmt(1 / state.s)} times larger than the real ${realText()}`);
    picture(mm); chips();
    const tb = $("[data-rows]"); tb.textContent = "";
    for (const n of k.s) { const tr = d.createElement("tr"), on = Math.abs(n - state.s) < 0.005; tr.innerHTML = `<th scope="row">1/${n}</th><td>${both(model(state.real, n))}</td>`; if (on) tr.className = "is-on"; tb.append(tr); }
    const thin = 2 * state.s, note = mm > 600 ? t2("한 번에 만들기 어려운 크기라 나눠서 만들어 붙입니다.", "Too large for one print, so it is made in sections and joined.")
      : mm < 30 ? t2("아주 작은 모형입니다. 가는 부분은 굵게 고치거나 덜어 내야 합니다.", "This is very small. Thin details have to be thickened or left out.")
      : t2(`실물에서 ${len(thin)}보다 얇은 곳은 모형에서 2 mm가 안 됩니다. 그런 곳은 조금 두껍게 고쳐 만듭니다.`, `Anything thinner than ${both(thin)} on the real object ends up under 2 mm. We thicken those areas for printing.`);
    $("[data-note]").textContent = state.s > 1 ? note : "";
  }
  const real = () => { state.real = num(F.real.value) * MM[F.unit.value]; };
  function fromScale() { real(); state.s = num(F.s.value); if (state.real && state.s) F.m.value = fmt(model(state.real, state.s) / MM[F.mu.value]); show(); }
  function fromModel() { real(); const m = num(F.m.value) * MM[F.mu.value]; state.s = m && state.real ? ratio(state.real, m) : 0; F.s.value = state.s ? fmt(state.s) : ""; show(); }
  function touch() { if (touched) return; touched = true; try { window.gtag && gtag("event", "p3_scale_use", { lead_page: location.pathname }); } catch (e) {} }
  F.addEventListener("submit", (e) => e.preventDefault());
  F.addEventListener("input", (e) => { touch(); if (e.target.name === "m") fromModel(); else if (e.target.name === "s" || e.target.name === "real") fromScale(); });
  F.addEventListener("change", (e) => {
    const n = e.target.name; touch();
    if (n === "kind") { const k = KIND[kind()]; F.real.value = fmt(k.mm / MM[F.unit.value]); F.s.value = k.s[kind() === "house" ? 2 : kind() === "person" ? 3 : 2]; fromScale(); $("[data-rl]").textContent = tall(kind()) ? t2("실물 높이", "Real height") : t2("실물 길이", "Real length"); }
    else if (n === "unit") { F.real.value = fmt(state.real / MM[F.unit.value]); show(); } else if (n === "mu") { F.m.value = fmt(model(state.real, state.s) / MM[F.mu.value]); show(); }
  });
  $("[data-ask]").addEventListener("click", () => { // 고른 크기를 문의 칸에 적어 준다 (손님이 이미 적은 글은 건드리지 않음)
    const t = d.querySelector(`#inq [data-msg-part="${t2("만들 물건", "Item")}"]`); if (!t || !(state.s > 0) || !(state.real > 0) || (t.value.trim() && t.value !== t.dataset.auto)) return;
    t.value = t.dataset.auto = t2(`${KIND[kind()].n} 모형. 실물 ${realText()}, 1/${fmt(state.s)} 축척, 모형 ${len(model(state.real, state.s))}. `, `Model of a ${KIND[kind()].n}. Real size ${realText()}, scale 1:${fmt(state.s)}, model ${both(model(state.real, state.s))}. `);
    setTimeout(() => { t.focus({ preventScroll: true }); t.setSelectionRange(t.value.length, t.value.length); }, 600);
  });
  fromScale();
})();

// 필라멘트 길이 · 무게 계산기 (/3d-tools/filament-calculator/). 결과는 팝업으로 보여 준다.
(() => {
  const f = document.querySelector("[data-fc]"), dlg = document.querySelector("[data-result]");
  if (!f) return;
  const EN = document.documentElement.lang === "en";
  const T = EN ? { len: "Length (m)", spool: "Spool weight on the scale (g)", w: "Weight (g)", L: "Length", W: "Weight", V: "Volume", of: "Share of a 1 kg spool", md: "Material · diameter",
      is: (n, a, b) => `${a} of ${n} is about ${b}`, left: (n, g, m) => `About ${g} g · ${m} m of ${n} left` }
    : { len: "길이 (m)", spool: "스풀째 잰 무게 (g)", w: "무게 (g)", L: "길이", W: "무게", V: "부피", of: "1 kg 스풀 대비", md: "재료 · 지름",
      is: (n, a, b) => `${n} ${a} 는 약 ${b}`, left: (n, g, m) => `남은 ${n} 약 ${g} g · ${m} m` };
  const fmt = (n, k = 1) => n.toLocaleString(EN ? "en-US" : "ko-KR", { maximumFractionDigits: k });
  const sync = () => {
    const m = f.mode.value;
    f.querySelectorAll("[data-f]").forEach((el) => { el.hidden = !el.dataset.f.split(" ").includes(m) && !(m === "m2g" && el.dataset.f.includes("g2m")); });
    f.querySelector("[data-f-label]").textContent = m === "m2g" ? T.len : m === "left" ? T.spool : T.w;
  };
  f.mode.addEventListener("change", sync); sync();
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (window.UTGate && !(await window.UTGate.use())) return; // [tools-sub] 무료 이용 횟수
    const rho = +f.mat.value, r = +f.dia.value / 20, area = Math.PI * r * r; // cm²
    const name = f.mat.selectedOptions[0].textContent.split(" (")[0], a = Math.max(0, +f.a.value || 0), b = Math.max(0, +f.b.value || 0);
    let h, rows;
    if (f.mode.value === "m2g") { const g = a * 100 * area * rho; h = T.is(name, `${fmt(a, 1)} m`, `${fmt(g)} g`); rows = [[T.L, `${fmt(a, 1)} m`], [T.W, `${fmt(g)} g`], [T.V, `${fmt(g / rho)} cm³`]]; }
    else {
      const g = f.mode.value === "left" ? Math.max(0, a - b) : a, m = g / rho / area / 100;
      h = f.mode.value === "left" ? T.left(name, fmt(g), fmt(m)) : T.is(name, `${fmt(g)} g`, `${fmt(m)} m`);
      rows = [[T.W, `${fmt(g)} g`], [T.L, `${fmt(m)} m`], [T.of, `${fmt(g / 10)} %`]];
    }
    rows.unshift([T.md, `${name} · ${f.dia.value} mm`]);
    const dl = document.createElement("dl"); dl.className = "tl__info";
    for (const [k, v] of rows) { const d = document.createElement("div"), dt = document.createElement("dt"), dd = document.createElement("dd"); dt.textContent = k; dd.textContent = v; d.append(dt, dd); dl.appendChild(d); }
    dlg.querySelector("[data-result-h]").textContent = h;
    const body = dlg.querySelector("[data-result-body]"); body.textContent = ""; body.appendChild(dl);
    dlg.showModal();
  });
  dlg.querySelectorAll("[data-result-close]").forEach((x) => x.addEventListener("click", () => dlg.close()));
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
})();

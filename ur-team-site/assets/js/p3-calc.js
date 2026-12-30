// 필라멘트 길이 · 무게 · 출력 비용 계산기 (/3d-tools/filament-calculator/). 값을 바꾸면 옆에서 바로 보이고, 단추를 누르면 팝업으로도 보여 준다.
(() => {
  const f = document.querySelector("[data-fc]"), dlg = document.querySelector("[data-result]");
  if (!f) return;
  const EN = document.documentElement.lang === "en";
  const T = EN ? { len: "Length (m)", spool: "Spool weight on the scale (g)", w: "Weight (g)", L: "Length", W: "Weight", V: "Volume", of: "Share of a 1 kg spool", md: "Material · diameter", pw: "Print weight (g)", mat: "Filament", waste: (p) => `Failed prints and waste (${p}%)`, el: "Electricity", tot: "Total", per: "Cost per gram · metre", costs: (n, g, c) => `A ${g} g ${n} print costs about ${c}`,
      is: (n, a, b) => `${a} of ${n} is about ${b}`, left: (n, g, m) => `About ${g} g · ${m} m of ${n} left` }
    : { len: "길이 (m)", spool: "스풀째 잰 무게 (g)", w: "무게 (g)", L: "길이", W: "무게", V: "부피", of: "1 kg 스풀 대비", md: "재료 · 지름", pw: "출력물 무게 (g)", mat: "재료비", waste: (p) => `실패 · 버리는 양 (${p}%)`, el: "전기료", tot: "합계", per: "1 g · 1 m 재료비", costs: (n, g, c) => `${n} ${g} g 출력 비용은 약 ${c}`,
      is: (n, a, b) => `${n} ${a} 는 약 ${b}`, left: (n, g, m) => `남은 ${n} 약 ${g} g · ${m} m` };
  const fmt = (n, k = 1) => n.toLocaleString(EN ? "en-US" : "ko-KR", { maximumFractionDigits: k });
  const sync = () => {
    const m = f.mode.value;
    f.querySelectorAll("[data-f]").forEach((el) => { el.hidden = !el.dataset.f.split(" ").includes(m) && !(m === "m2g" && el.dataset.f.includes("g2m")); });
    f.querySelector("[data-f-label]").textContent = m === "m2g" ? T.len : m === "left" ? T.spool : m === "cost" ? T.pw : T.w;
    if (m === "cost" && f.a.value === "1000") f.a.value = 50; // 1 kg 은 출력물 무게로는 너무 크다
  };
  if (new URLSearchParams(location.search).get("mode") === "cost" || location.hash === "#cost-calc") f.mode.value = "cost";
  f.mode.addEventListener("change", sync); sync();
  document.querySelectorAll("[data-fc-cost]").forEach((x) => x.addEventListener("click", () => { f.mode.value = "cost"; sync(); }));
  const calc = () => {
    const rho = +f.mat.value, r = +f.dia.value / 20, area = Math.PI * r * r; // cm²
    const name = f.mat.selectedOptions[0].textContent.split(" (")[0], a = Math.max(0, +f.a.value || 0), b = Math.max(0, +f.b.value || 0);
    let h, rows;
    if (f.mode.value === "cost") {
      const n = (k) => Math.max(0, +f[k].value || 0), per = n("price") / (n("size") || 1000), mat = a * per, waste = mat * n("waste") / 100, el = n("hours") * n("watt") / 1000 * n("kwh");
      const money = (v, k) => EN ? f.cur.value + v.toLocaleString("en-US", { minimumFractionDigits: k || 2, maximumFractionDigits: k || 2 }) : `${fmt(v, k ? 1 : 0)}원`;
      h = T.costs(name, fmt(a), money(mat + waste + el));
      rows = [[T.mat, money(mat)], [T.waste(fmt(n("waste"))), money(waste)], [T.el, money(el)], [T.tot, money(mat + waste + el)], [T.per, `${money(per, 3)} · ${money(100 * area * rho * per, 3)}`]];
    } else if (f.mode.value === "m2g") { const g = a * 100 * area * rho; h = T.is(name, `${fmt(a, 1)} m`, `${fmt(g)} g`); rows = [[T.L, `${fmt(a, 1)} m`], [T.W, `${fmt(g)} g`], [T.V, `${fmt(g / rho)} cm³`]]; }
    else {
      const g = f.mode.value === "left" ? Math.max(0, a - b) : a, m = g / rho / area / 100;
      h = f.mode.value === "left" ? T.left(name, fmt(g), fmt(m)) : T.is(name, `${fmt(g)} g`, `${fmt(m)} m`);
      rows = [[T.W, `${fmt(g)} g`], [T.L, `${fmt(m)} m`], [T.of, `${fmt(g / 10)} %`]];
    }
    rows.unshift([T.md, `${name} · ${f.dia.value} mm`]);
    const dl = document.createElement("dl"); dl.className = "tl__info";
    for (const [k, v] of rows) { const d = document.createElement("div"), dt = document.createElement("dt"), dd = document.createElement("dd"); dt.textContent = k; dd.textContent = v; d.append(dt, dd); dl.appendChild(d); }
    return { h, dl };
  };
  // 옆에 늘 떠 있는 결과
  const live = document.createElement("div"), wrap = document.createElement("div"); live.className = "tl__res tl__fc-live"; live.setAttribute("role", "status"); live.setAttribute("aria-live", "polite"); wrap.className = "tl__fc-wrap"; f.before(wrap); wrap.append(f, live);
  const show = () => { const { h, dl } = calc(), t = document.createElement("p"), n = document.createElement("p"), a = document.createElement("a"); t.className = "tl__res-h"; t.textContent = h; n.className = "tl__res-n"; a.href = EN ? "/en/3d-printing/#quote" : "/3d-tools/size-quote/"; a.textContent = EN ? "Get a print quote" : "맡기면 얼마일지 크기로 보기"; n.append(EN ? "Rather have it printed for you? " : "직접 뽑기 번거롭다면 ", a); live.replaceChildren(t, dl, n); };
  f.addEventListener("input", show); f.mode.addEventListener("change", show); document.querySelectorAll("[data-fc-cost]").forEach((x) => x.addEventListener("click", show)); show();
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    if (window.UTGate && !(await window.UTGate.use())) return; // [tools-sub] 무료 이용 횟수
    const { h, dl } = calc();
    dlg.querySelector("[data-result-h]").textContent = h;
    const body = dlg.querySelector("[data-result-body]"); body.textContent = ""; body.appendChild(dl);
    dlg.showModal();
  });
  dlg.querySelectorAll("[data-result-close]").forEach((x) => x.addEventListener("click", () => dlg.close()));
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
})();

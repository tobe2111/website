// SPDX-License-Identifier: AGPL-3.0-or-later
// 유어팀 3D프린팅 자동견적 (/3d-tools/auto-quote/, 2026-12-31): 모델마다 실제 출력 경로를 계산해 무게 · 시간 · 받침을 보여 주고, 고른 조건 그대로 견적을 보낸다.
// 3D 화면과 파일 읽기는 p3-tools.js(root.p3), 출력 경로는 /assets/vendor/slicer-0.5.0/run.js (three-slicer, AGPL-3.0). 이 파일도 같은 조건으로 공개한다.
// FDM 금액은 관리자 '그램당 단가'에서 켰을 때만 나온다(기본 꺼짐: 출력하는 분께 확인하고 사람이 보낸다). 레진 시작 금액은 단추를 눌렀을 때만 파일을 보내 계산한다.
var p3auto = (() => {
  const DENS = { pla: 1.24, petg: 1.27, abs: 1.04, asa: 1.07, tpu: 1.21, resin: 1.12, nylon: 1.01, metal: 7.9, color: 1.18 }, FAC = ["resin", "nylon", "metal", "color"], K = [0.02, 0.0135, 4]; // K = 빠른 장비의 시간 식 (p3-more.js 의 출력 시간 계산기와 같은 값)
  const skin = (w) => 0.6 + 0.15 * w;
  // 경로를 계산하기 전의 어림값. s = {vol, area, size} (mm), o = {mat, fill, h, walls}
  function guess(s, o) {
    if (o.mat === "resin") { const v = Math.min(s.vol, s.area * 2); return { g: v / 1000 * DENS.resin, sup: 0, sec: 0, rough: true }; } // 레진은 속을 비워 겉 2mm만
    if (FAC.includes(o.mat)) return { g: s.vol / 1000 * DENS[o.mat], sup: 0, sec: 0, rough: true }; // 나일론 · 금속 · 풀컬러는 파일 모양 그대로
    const sh = Math.min(s.vol, s.area * skin(o.walls)), inn = (s.vol - sh) * o.fill / 100;
    return { g: (sh + inn) / 1000 * DENS[o.mat], sup: 0, sec: (K[0] * sh + K[1] * inn) / o.h + K[2] * Math.ceil(s.size[2] / o.h), rough: true };
  }
  // 출력 경로 → 부피(mm³). L = [Float32Array(8개씩: x1 y1 z 구분 x2 y2 z 폭)], 층 높이 h
  function sum(L, h) {
    const flat = h * (1 - Math.PI / 4); let sh = 0, inn = 0, sup = 0, n = 0;
    for (const p of L) { let any = false;
      for (let i = 0; i < p.length; i += 8) { const r = p[i + 3] & 15; if (!r) continue; any = true; const v = Math.hypot(p[i + 4] - p[i], p[i + 5] - p[i + 1]) * h * (p[i + 7] - flat); if (r === 5 || r === 9) sup += v; else if (r === 2) inn += v; else sh += v; }
      if (any) n++; }
    return { sh, inn, sup, n };
  }
  const real = (s, o) => ({ g: (s.sh + s.inn) / 1000 * DENS[o.mat], sup: s.sup / 1000 * DENS[o.mat], sec: (K[0] * s.sh + K[1] * (s.inn + s.sup)) / o.h + K[2] * s.n });
  // 관리자가 켰을 때의 금액. pr = /api/price, L = [{mat, g, sup, sec, q}]. 하나라도 단가가 없으면 0(견적으로 안내)
  function money(pr, L) {
    if (!pr || !pr.auto || !L.length || L.some((l) => FAC.includes(l.mat) || l.mat === "any" || !(+pr[l.mat] > 0))) return { each: L.map(() => 0), total: 0 };
    const up = (v) => Math.round(v / 100) * 100, each = L.map((l) => up((+pr.base || 0) + (l.g + l.sup) * pr[l.mat] + l.sec / 3600 * (+pr.hour || 0) + (l.sup >= 1 ? +pr.clean || 0 : 0)));
    return { each, total: Math.max(+pr.min || 0, each.reduce((a, v, i) => a + v * L[i].q, 0)) + Math.max(0, +(pr.ship ?? 3500) || 0) };
  }
  const fits = (size) => { const s = [...size].sort((a, b) => a - b); return s[2] <= 330 || (s[2] <= 457 && s[1] <= 305); }; // 한 번에 뽑을 수 있는 크기 (330 × 330 × 330 또는 305 × 305 × 457)
  // 받침이 가장 적은 방향: 여섯 면을 바닥으로 놓아 보고 '공중에 뜬 면 × 바닥까지 거리'를 견준다. 모델은 하나씩 따로 바닥에 놓인다. ps = [{pos, idx}]
  const UP = [[1, 0, 0, 0, 1, 0, 0, 0, 1], [1, 0, 0, 0, -1, 0, 0, 0, -1], [1, 0, 0, 0, 0, -1, 0, 1, 0], [1, 0, 0, 0, 0, 1, 0, -1, 0], [0, 0, 1, 0, 1, 0, -1, 0, 0], [0, 0, -1, 0, 1, 0, 1, 0, 0]];
  function lay(ps) {
    const S = UP.map((R) => { const z = R.slice(6); let hang = 0, base = 0;
      for (const { pos: P, idx: I } of ps) { const h = (v) => z[0] * P[v] + z[1] * P[v + 1] + z[2] * P[v + 2]; let lo = Infinity; for (let i = 0; i < I.length; i++) { const v = h(I[i] * 3); if (v < lo) lo = v; }
        for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
          const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz), d = z[0] * nx + z[1] * ny + z[2] * nz; if (!l || d / l > -0.87) continue; // 바닥과 이루는 각이 30도보다 눕은 면만 (경로 계산의 받침 기준과 같게)
          const up = (h(a) + h(b) + h(c)) / 3 - lo; if (up < 0.3) base += -d / 2; else hang += -d / 2 * up; } }
      return { R, hang, base }; });
    const now = S[0], min = Math.min(...S.map((s) => s.hang)), best = S.filter((s) => s.hang <= min * 1.05 + 20).sort((a, b) => b.base - a.base)[0];
    return now.hang <= best.hang * 1.05 + 20 && now.base >= best.base * 0.8 ? null : best.R;
  }
  return { DENS, FAC, guess, sum, real, money, fits, lay };
})();
if (typeof document !== "undefined") (() => {
  const d = document, root = d.querySelector("[data-auto]"), P = root && root.p3; if (!P) return;
  const $ = (q) => root.querySelector(q), $$ = (q) => [...root.querySelectorAll(q)], el = (t, c, x) => { const e = d.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
  const fmt = (n, k = 0) => (+n).toLocaleString("ko-KR", { maximumFractionDigits: k }), won = (n) => fmt(n) + "원", gr = (g) => (g < 0.1 ? "0.1g 미만" : fmt(g, g < 10 ? 1 : 0) + "g");
  const hm = (s) => { const m = Math.max(1, Math.round(s / 60)); return m < 60 ? `${m}분` : m % 60 && m < 600 ? `${Math.floor(m / 60)}시간 ${m % 60}분` : `${fmt(m / 60)}시간`; };
  const ga = (n, x) => { try { window.gtag && gtag("event", n, { lead_page: location.pathname, ...x }); } catch (e) {} };
  const MAT = { any: "추천받기", pla: "PLA", petg: "PETG", abs: "ABS", asa: "ASA", tpu: "TPU", resin: "레진", nylon: "나일론", metal: "금속", color: "풀컬러" }, fac = (o) => p3auto.FAC.includes(o.mat);
  const O = $("[data-aq-opt]"), list = $("[data-aq-list]"), tot = $("[data-aq-total]"), mon = $("[data-aq-money]"), F = $("[data-aq-form]"), done = $("[data-aq-done]"), msg = $("[data-aq-msg]"), st = $("[data-aq-st]"), pgr = $("[data-aq-pg]"), tip = $("[data-aq-tip]");
  const Q = new WeakMap(), OV = new WeakMap(), RES = new WeakMap(); // 모델마다: 수량 · 따로 고른 조건 · 계산 결과(크기나 방향이 바뀌면 st 가 새로 생겨 저절로 버려진다)
  let PR = {}, wk = null, now = null, resin = null, rrun = 0, all = false;
  const val = (n) => O.querySelector(`[name="${n}"]:checked`)?.value ?? O.elements[n].value;
  const glob = () => ({ mat: val("mat"), color: val("color"), fill: +val("fill"), h: +val("h"), walls: +val("walls"), sup: val("sup") });
  const opt = (p) => ({ ...glob(), ...OV.get(p) }), calcO = (o) => (o.mat === "any" ? { ...o, mat: "pla" } : o), qty = (p) => Q.get(p) || 1;
  const stOf = (p) => (p.st ||= P.analyze(p, true)), key = (o) => [o.h, o.walls, o.fill, o.sup].join();
  function result(p) { const o = calcO(opt(p)), s = stOf(p); if (fac(o)) return p3auto.guess(s, o); const r = RES.get(s)?.get(key(o)); return r && r.n ? p3auto.real(r, o) : { ...p3auto.guess(s, o), wait: !r }; }

  // ── 출력 경로 계산: 한 번에 모델 하나씩. 조건이 바뀌면 필요 없어진 계산은 멈춘다 ──
  const can = (p) => p.idx.length / 3 <= 15e5 && !fac(opt(p)) && Math.max(...stOf(p).size) <= 1000;
  const need = () => { const on = P.chosen(); return on.length > 24 ? [] : on.filter((p) => can(p) && !RES.get(stOf(p))?.has(key(calcO(opt(p))))); };
  const keep = (s, k, r) => { if (!RES.has(s)) RES.set(s, new Map()); RES.get(s).set(k, r); };
  function stop() { if (wk) wk.terminate(); wk = null; if (now) clearTimeout(now.t); now = null; }
  function pump() {
    const todo = need(); if (now && !(P.chosen().includes(now.p) && now.p.st === now.s && key(calcO(opt(now.p))) === now.k)) stop();
    pgr.hidden = !todo.length; if (!todo.length) { st.textContent = ""; return; } if (now) return;
    const p = todo[0], o = calcO(opt(p)), me = now = { p, s: stOf(p), k: key(o), L: [] }, n = P.chosen().length;
    const end = (r) => { if (now !== me) return; clearTimeout(me.t); now = null; keep(me.s, me.k, r); draw(); pump(); }, fail = () => { if (now !== me) return; wk?.terminate(); wk = null; end({ n: 0 }); }; // 못 하면 어림값을 그대로 쓴다
    st.textContent = n > 1 ? `${p.name} 계산 중` : "출력 경로를 계산하는 중"; pgr.firstElementChild.style.width = "4%"; me.t = setTimeout(fail, 90000);
    try { wk ||= new Worker("/assets/vendor/slicer-0.5.0/run.js", { type: "module" }); } catch (e) { return fail(); }
    wk.onerror = fail; wk.onmessage = ({ data: x }) => { if (now !== me) return; if (x.error) return fail(); if (x.part) { pgr.firstElementChild.style.width = Math.max(4, Math.round(x.part * 100)) + "%"; return; } if (x.paths) { me.L.push(x.paths); return; } end(p3auto.sum(me.L, o.h)); };
    wk.postMessage({ pos: Float32Array.from(p.pos), idx: Uint32Array.from(p.idx), o: { h: o.h, walls: o.walls, fill: o.fill, sup: o.sup } });
  }

  // ── 견적 내역 ──
  const say = (o) => [MAT[o.mat], ...(o.mat === "metal" || o.mat === "color" ? [] : [o.color]), ...(fac(o) ? [] : [`채움 ${o.fill}%`, `층 ${o.h}mm`])].join(", ");
  function card(p, i, m) {
    const o = opt(p), r = result(p), s = stOf(p), li = el("li", "aq__m"), top = el("div", "aq__mt"), nm = el("b", "", p.name || `모델 ${i + 1}`), x = el("button", "aq__x", "빼기"); x.type = "button"; x.setAttribute("aria-label", `${nm.textContent} 빼기`); nm.title = nm.textContent;
    x.addEventListener("click", () => P.only(p, false)); top.append(nm, ...(P.parts().length > 1 ? [x] : []));
    const dl = el("dl"), row = (t, v) => { const w = el("div"); w.append(el("dt", "", t), el("dd", "", v)); dl.append(w); };
    row("크기", s.size.map((v) => fmt(v, 1)).join(" × ") + " mm"); row("무게", `${r.rough ? "약 " : ""}${gr(r.g)}${r.sup >= 0.1 ? ` + 받침 ${gr(r.sup)}` : ""}`); if (r.sec) row("출력 시간", "약 " + hm(r.sec)); if (m) row("1개 금액", "약 " + won(m));
    const foot = el("div", "aq__mf"), q = el("span", "aq__qty"), inp = el("input"), b = (t, a, k) => { const e = el("button", "", t); e.type = "button"; e.setAttribute("aria-label", a); e.addEventListener("click", () => setQ(p, qty(p) + k, inp)); return e; };
    inp.inputMode = "numeric"; inp.value = qty(p); inp.maxLength = 4; inp.setAttribute("aria-label", `${nm.textContent} 수량`); inp.addEventListener("change", () => setQ(p, parseInt(inp.value, 10) || 1, inp)); q.append(b("−", "하나 줄이기", -1), inp, b("+", "하나 늘리기", 1));
    const de = el("details", "aq__ov"), su = el("summary", "", say(o)); de.open = !!OV.get(p)?.open; de.addEventListener("toggle", () => { OV.set(p, { ...OV.get(p), open: de.open }); }); de.append(su);
    const g = el("div", "aq__ovg"); for (const [n, t] of [["mat", "소재"], ["color", "색상"], ["fill", "채움"]]) { const l = el("label", "", t), se = el("select"), opts = n === "mat" ? Object.entries(MAT) : [...O.elements[n].options].map((e) => [e.value, e.textContent.replace(/ \(.*/, "")]); se.append(...opts.map(([v, x2]) => new Option(x2, v))); se.value = o[n]; se.addEventListener("change", () => { OV.set(p, { ...OV.get(p), [n]: n === "fill" ? +se.value : se.value }); change(); }); l.append(se); g.append(l); } de.append(g);
    foot.append(de, q); li.append(top, dl, foot);
    if (!p3auto.fits(s.size)) li.append(el("p", "aq__w", "한 번에 뽑을 수 있는 크기보다 커서, 나눠 만들어 붙이는 방법으로 견적해 드려요."));
    return li;
  }
  function setQ(p, n, inp) { n = Math.max(1, Math.min(9999, n)); Q.set(p, n); inp.value = n; resin = null; rrun++; totals(); }
  const lines = () => P.chosen().map((p) => ({ p, o: opt(p), ...result(p), mat: opt(p).mat, q: qty(p) }));
  function totals() {
    const L = lines(), M = p3auto.money(PR, L), g = L.reduce((a, l) => a + (l.g + l.sup) * l.q, 0), sec = L.reduce((a, l) => a + l.sec * l.q, 0), n = L.reduce((a, l) => a + l.q, 0);
    tot.replaceChildren(...[["모델", `${L.length}개${n > L.length ? `, 모두 ${fmt(n)}개 출력` : ""}`], ["총 무게", `약 ${gr(g)}`], sec && ["총 출력 시간", `약 ${hm(sec)}`]].filter(Boolean).map(([t, v]) => { const w = el("div"); w.append(el("dt", "", t), el("dd", "", v)); return w; }));
    mon.replaceChildren(); const pay = el("p", "aq__pay"), sub = el("p", "aq__sub");
    if (M.total) { pay.textContent = `약 ${won(M.total)}`; sub.textContent = "배송비 포함. 파일을 확인한 뒤 금액을 확정해 드려요."; }
    else if (resin && resin.krw) { pay.textContent = `레진 ${won(resin.krw)}부터`; sub.textContent = `배송비 포함${resin.q > 1 ? `, ${fmt(resin.q)}개 기준` : ""}. 다른 소재는 아래로 보내 주시면 견적해 드려요.`; }
    else { pay.textContent = "금액은 견적으로 보내 드려요"; sub.textContent = resin && resin.fail ? "지금은 레진 금액을 계산하지 못했어요. 아래로 보내 주시면 금액을 알려 드려요." : "무게와 시간, 고른 조건을 그대로 받아 파일을 확인하고 영업일 1일 안에 알려 드려요."; }
    pay.setAttribute("role", "status"); mon.append(pay, sub);
    if (!M.total && !resin?.krw && !resin?.fail) { const b = el("button", "aq__lk", resin ? "레진 시작 금액 계산 중" : "레진으로 만들면 얼마부터인지 보기"); b.type = "button"; b.disabled = !!resin; b.addEventListener("click", askResin); mon.append(b); if (resin) mon.append(el("small", "", "보통 20~60초 걸려요")); else mon.append(el("small", "", "누르면 금액을 계산하려고 파일을 보냅니다")); }
    return { L, M, g, sec };
  }
  async function askResin() {
    if (P.isDemo()) return P.quote(); const qs = new Set(P.chosen().map(qty)), q = qs.size === 1 ? [...qs][0] : 1, id = ++rrun; resin = { q }; totals(); ga("p3_auto_resin");
    const r = await P.start(q).catch(() => null); if (id !== rrun) return; resin = r && r.krw ? { q, krw: r.krw } : { q, fail: 1 }; if (resin.krw) P.abHit("view"); totals();
  }
  function draw() {
    const on = P.chosen(), off = P.parts().length - on.length, M = p3auto.money(PR, lines()), lim = all ? on.length : innerWidth < 761 ? 3 : 6; root.classList.toggle("has-aq", P.parts().length > 0);
    const act = list.contains(d.activeElement) && d.activeElement.tagName === "INPUT"; if (!act) { list.replaceChildren(...on.slice(0, lim).map((p, i) => card(p, i, M.each[i])));
      if (on.length > lim) { const li = el("li"), b = el("button", "aq__lk", `나머지 ${on.length - lim}개 모두 보기`); b.type = "button"; b.addEventListener("click", () => { all = true; draw(); }); li.append(b); list.append(li); }
      if (off) { const li = el("li"), b = el("button", "aq__lk", `빼 둔 모델 ${off}개 다시 넣기`); b.type = "button"; b.addEventListener("click", () => P.parts().filter((p) => !p.on).forEach((p) => P.only(p, true))); li.append(b); list.append(li); } }
    const isl = $("[data-islands]"), sp = $("[data-aq-split]"); sp.hidden = !isl || isl.hidden; if (!sp.hidden) sp.textContent = isl.textContent;
    totals();
  }
  function change() { resin = null; rrun++; draw(); pump(); }
  const MT = { any: "쓰실 곳을 적어 주시면 맞는 소재를 골라 드려요. 무게는 PLA로 계산해 둘게요.", pla: "모양 확인, 소품, 전시용. 단단하지만 55℃쯤부터 물러져요.", petg: "물이 닿거나 조금 더 질겨야 하는 생활 부품에.", abs: "열과 충격을 견디는 케이스, 기계 부품에.", asa: "햇빛을 받는 바깥에서 쓰는 부품에.", tpu: "고무처럼 말랑한 패킹, 보호 케이스에.", resin: "표면이 매끈하고 세밀해요. 피규어, 정밀 모형에. 속을 비운 무게로 계산해요.", nylon: "질기고 살짝 휘어요. 끼워 맞추는 케이스, 실제로 쓰는 부품에.", metal: "스테인리스로 만들어요. 힘과 열을 받는 작은 부품에.", color: "파일에 든 색까지 한 번에 뽑아요. 캐릭터, 인물 피규어에." };
  const sync = () => { const m = val("mat"); $("[data-aq-mt]").textContent = MT[m]; for (const n of ["fill", "h", "walls", "sup"]) O.elements[n].closest("label").classList.toggle("is-na", p3auto.FAC.includes(m)); O.elements.color.closest("label").classList.toggle("is-na", m === "metal" || m === "color"); };
  O.addEventListener("submit", (e) => e.preventDefault());
  O.addEventListener("change", (e) => { if (!e.target.name) return; sync(); if (["mat", "color", "fill"].includes(e.target.name)) P.parts().forEach((p) => { const v = OV.get(p); if (v) { const c = { ...v }; delete c[e.target.name]; OV.set(p, c); } }); if (P.parts().length) change(); });
  O.addEventListener("click", (e) => { const b = e.target.closest("[data-tip]"); if (!b) return; e.preventDefault(); const h = O.querySelector("#" + b.getAttribute("aria-controls")), open = h.hidden; O.querySelectorAll(".aq__h").forEach((x) => { x.hidden = true; }); O.querySelectorAll("[data-tip]").forEach((x) => x.setAttribute("aria-expanded", "false")); h.hidden = !open; b.setAttribute("aria-expanded", open); });
  // 방향: 90도씩 돌리기 · 받침이 적은 쪽 찾기
  $$("[data-aq-rot]").forEach((b) => b.addEventListener("click", () => { if (!P.parts().length) return; tip.textContent = ""; P.turn(b.dataset.aqRot === "x" ? [1, 0, 0, 0, 0, -1, 0, 1, 0] : [0, 0, 1, 0, 1, 0, -1, 0, 0]); }));
  $("[data-aq-flat]").addEventListener("click", async (e) => { const b = e.currentTarget; if (!P.parts().length) return; b.disabled = true; tip.textContent = "받침이 적은 방향을 찾고 있어요"; await new Promise((k) => setTimeout(k, 30)); const R = p3auto.lay(P.chosen()); if (R) P.turn(R); tip.textContent = R ? "받침이 적은 방향으로 돌렸어요. 받침 무게를 다시 계산합니다." : "지금 방향이 받침이 가장 적어요."; b.disabled = false; });
  $("[data-aq-split]").addEventListener("click", () => $("[data-islands]").click());
  $("[data-aq-more]").addEventListener("change", async (e) => { const f = [...e.target.files], old = P.isDemo() ? [] : [...P.parts()], nm = P.name(); e.target.value = ""; if (!f.length) return; const was = P.parts(); await P.open(f); if (old.length && P.parts() !== was) { P.put(old.concat(P.parts()), nm); } });

  // ── 보내기 ──
  const text = ({ L, M, g, sec }) => L.slice(0, 20).map((l, i) => `${i + 1}. ${(l.p.name || "모델").slice(0, 60)} · ${l.p.st.size.map((v) => fmt(v, 1)).join(" × ")} mm · ${l.q}개\n   ${say(l.o)}${fac(l.o) ? "" : `, 외벽 ${l.o.walls}줄, 받침 ${{ no: "없이", grid: "자동", tree: "나무 모양" }[l.o.sup]}`} · 1개 ${l.rough ? "약 " : ""}${gr(l.g)}${l.sup >= 0.1 ? ` + 받침 ${gr(l.sup)}` : ""}${l.sec ? ` · ${hm(l.sec)}` : ""}${M.each[i] ? ` · 약 ${won(M.each[i])}` : ""}`).join("\n") + (L.length > 20 ? `\n그 밖에 ${L.length - 20}개` : "") + `\n합계: 약 ${gr(g)}${sec ? `, 출력 약 ${hm(sec)}` : ""}`;
  $("[data-aq-copy]").addEventListener("click", async (e) => { const b = e.currentTarget, t = "3D프린팅 견적 내역 (ur-team.com)\n" + text(totals()); let ok = true; try { await navigator.clipboard.writeText(t); } catch (er) { ok = false; } b.textContent = ok ? "복사했어요" : "복사하지 못했어요"; setTimeout(() => { b.textContent = "내역 복사"; }, 2000); });
  F.addEventListener("submit", async (e) => {
    e.preventDefault(); if (P.isDemo()) return P.quote(); if (!P.chosen().length) { msg.textContent = "견적 받을 모델을 하나 이상 넣어 주세요."; return; }
    const con = F.con.value.trim(), num = con.replace(/\D/g, ""), mail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(con), tel = !con.includes("@") && /^(82|0)\d{8,11}$/.test(num), b = F.querySelector("[type=submit]");
    if (!mail && !tel) { msg.textContent = "휴대폰 번호나 이메일 주소를 확인해 주세요."; F.con.focus(); return; } if (!F.agree.checked) { msg.textContent = "개인정보 수집, 이용에 동의해 주세요."; F.agree.focus(); return; }
    msg.textContent = ""; b.disabled = true; b.textContent = "보내는 중"; const T = totals(), mats = [...new Set(T.L.map((l) => MAT[l.mat]))], bad = P.bad(), fd = new FormData(); fd.append(mail ? "email" : "phone", con);
    let pk = null; try { pk = await P.pack(); } catch (er) {} const lost = !pk || pk.big;
    fd.append("message", `[견적 요청] ${P.name()} · 자동견적\n원하는 소재: ${mats.map((m) => (m === MAT.any ? "추천 요청" : m)).join(", ")}\n${text(T)}\n손님이 본 금액: ${T.M.total ? `약 ${won(T.M.total)} (자동 계산)` : resin && resin.krw ? `레진 ${won(resin.krw)}부터 (시작 금액만 보임)` : "없음 (무게와 시간만 보임)"}${bad.length ? `\n자동 검사: ${bad.join(", ")}` : ""}${F.use.value.trim() ? `\n남긴 말: ${F.use.value.trim()}` : ""}${lost ? "\n모델 파일이 커서 붙지 않았습니다. 파일을 따로 받아야 합니다." : ""}`);
    fd.append("funnel", "quote-gate"); fd.append("page", location.pathname); fd.append("lang", "ko"); { const s = window.utSrc ? window.utSrc() : {}; for (const k of ["referrer", "utm_source", "utm_medium", "utm_campaign"]) if (s[k]) fd.append(k, s[k]); }
    if (!lost) fd.append("attachment", pk.blob, pk.name);
    const c = new AbortController(), t = setTimeout(() => c.abort(), 120000), r = await fetch("/api/lead", { method: "POST", body: fd, signal: c.signal }).catch(() => null); clearTimeout(t); b.disabled = false; b.textContent = "이 내역으로 무료 견적 받기";
    if (!r || !r.ok) { msg.textContent = "보내지 못했어요. 잠시 뒤 다시 눌러 주세요."; return; }
    P.autoSend(r, T.L.map((l) => ({ p: l.p, kind: fac(l.o) ? l.mat : "", color: l.o.color, qty: l.q, name: l.p.name || P.name() })), done.querySelector("[data-aq-res]"), lost);
    F.hidden = true; done.hidden = false; $("[data-aq-big]").hidden = !lost; done.focus(); P.beacon("lead"); ga("lead_submit", { qab: "auto" });
  });
  $("[data-aq-again]").addEventListener("click", () => { F.hidden = false; done.hidden = true; });
  // 휴대폰 아래 고정 단추 · 고친 곳 안내에서 견적으로 올 때
  root.addEventListener("p3:quote", () => { const n = F.hidden ? done : F; n.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" }); if (!F.hidden) F.con.focus({ preventScroll: true }); });
  if ("IntersectionObserver" in window) new IntersectionObserver((es) => d.body.classList.toggle("is-aqform", es[es.length - 1].isIntersecting), { rootMargin: "0px 0px -20% 0px" }).observe($("[data-aq-send]"));
  root.addEventListener("p3:change", change);
  root.addEventListener("p3:ready", () => { all = false; tip.textContent = ""; F.hidden = false; done.hidden = true; });
  $(".tl__view").after($(".aq__bar"), tip); // 방향 단추는 모델 바로 아래에
  sync(); fetch("/api/price").then((r) => r.json()).then((j) => { PR = j || {}; if (P.parts().length) draw(); }).catch(() => {});
})();

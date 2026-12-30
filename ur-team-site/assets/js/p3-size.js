// 크기만 넣는 예상 금액 (/3d-tools/size-quote/): 고른 모양을 그 크기의 STL 로 만들어 즉시 견적(/api/quote/*)에 그대로 넣는다.
// 가격을 지어내지 않는다. 금액이 안 나오면 문의 칸으로 안내한다. 처음 한 번은 단추로, 그 뒤에는 값을 바꾸면 저절로 다시 계산한다.
(() => {
  "use strict";
  // ── 모양 (mm). 모두 닫힌 모양이고 면은 바깥을 본다 (tools/size-quote.test.mjs 가 확인) ──
  function tris(kind, x, y, z) {
    const T = [], q = (a, b, c, d) => T.push([a, b, c], [a, c, d]);
    const box = (a, b, c, e, f, g) => [[a, b, c], [e, b, c], [e, f, c], [a, f, c], [a, b, g], [e, b, g], [e, f, g], [a, f, g]];
    const o = box(0, 0, 0, x, y, z);
    if (kind === "plate" || (kind === "box" && Math.min(x, y, z) < 5)) { // 5mm 도 안 되는 통은 속을 비울 수 없다
      q(o[0], o[3], o[2], o[1]); q(o[4], o[5], o[6], o[7]); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; q(o[i], o[j], o[j + 4], o[i + 4]); } return T;
    }
    if (kind === "box") {
      const w = Math.max(x, y, z) > 150 ? 3 : Math.min(x, y, z) < 8 ? 1.5 : 2, n = box(w, w, w, x - w, y - w, z);
      q(o[0], o[3], o[2], o[1]); q(n[0], n[1], n[2], n[3]);
      for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; q(o[i], o[j], o[j + 4], o[i + 4]); q(n[j], n[i], n[i + 4], n[j + 4]); q(o[i + 4], o[j + 4], n[j + 4], n[i + 4]); }
      return T;
    }
    const P = kind === "solid" ? [[1, 0], [1, 1]] : [[1, 0], [1, .06], [.55, .08], [.62, .2], [.78, .38], [.66, .52], [.3, .6], [.5, .68], [.62, .8], [.5, .92], [.22, 1]], N = 48;
    const r = P.map(([R, h]) => Array.from({ length: N }, (_, i) => { const a = i / N * 2 * Math.PI; return [x / 2 + R * x / 2 * Math.cos(a), y / 2 + R * y / 2 * Math.sin(a), h * z]; })), t = r[r.length - 1];
    for (let i = 0; i < N; i++) { const j = (i + 1) % N; for (let k = 0; k < r.length - 1; k++) q(r[k][i], r[k][j], r[k + 1][j], r[k + 1][i]); T.push([[x / 2, y / 2, 0], r[0][j], r[0][i]], [[x / 2, y / 2, z], t[i], t[j]]); }
    return T;
  }
  function stl(T) { const b = new ArrayBuffer(84 + T.length * 50), v = new DataView(b); v.setUint32(80, T.length, true); T.forEach((t, i) => { let o = 96 + i * 50; for (const p of t) for (const c of p) { v.setFloat32(o, c, true); o += 4; } }); return b; }
  if (typeof document === "undefined") { globalThis.p3size = { tris, stl }; return; }

  const d = document, root = d.querySelector("[data-est]"); if (!root) return;
  const g = (s) => root.querySelector(s), F = g("[data-est-form]"), st = g("[data-est-st]"), pg = g("[data-est-pg]"), list = g("[data-est-list]"), more = g("[data-est-more]"), tier = g("[data-est-tier]"), ask = g("[data-est-ask]"), go = g("[data-est-go]"), hint = g("[data-est-hint]"), zl = g("[data-est-z] em");
  const NAME = { solid: "속이 찬 덩어리", box: "속이 빈 통", plate: "납작한 판", figure: "피규어, 장식" };
  const DEF = { solid: [5, 5, 5], box: [8, 5, 3], plate: [6, 4, .4], figure: [6, 5, 10] };
  const won = (n) => "약 " + Math.round(n).toLocaleString("ko-KR") + "원";
  // 소재 묶음: 묶음마다 후보 몇 개의 금액을 받아 가장 싼 것 하나만 보인다
  const GR = [
    ["resin", "레진", "매끈하고 섬세함", (o) => /SLA/.test(o.process), 2],
    ["abs", "ABS", "단단하고 튼튼함", (o) => /FDM/.test(o.process) && /^(PLA|PETG|ABS|ASA)/.test(o.name), 2],
    ["nylon", "나일론", "질기고 잘 안 부러짐", (o) => /SLS|MJF/.test(o.process), 2],
    ["color", "풀컬러 레진", "색까지 한 번에", (o) => /풀컬러/.test(o.process), 1],
    ["tpu", "TPU", "고무처럼 말랑함", (o) => /^TPU/.test(o.name), 1, 1],
    ["metal", "금속", "무겁고 단단함", (o) => /금속/.test(o.process), 2, 1],
  ];
  let FROM = true; // 시작 금액만 보이기 (2026-12-30 사장님): 레진 하나만 'OO원부터', 나머지는 견적 요청. 상태를 못 받으면 이쪽
  const model = new Map(), price = new Map(); let run = 0, started = false, sel = "", all = false, rows = [], timer = 0, touched = false, cur = null;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function call(u, body, ms = 25000) { // 끝없이 기다리지 않는다
    const a = new AbortController(), t = setTimeout(() => a.abort(), ms);
    try { const r = await fetch("/api/quote/" + u, body instanceof FormData ? { method: "POST", body, signal: a.signal } : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: a.signal }); if (!r.ok) throw new Error(r.status); return await r.json(); } finally { clearTimeout(t); }
  }
  const once = (m, k, f) => { if (!m.has(k)) { const p = f(); m.set(k, p); p.catch(() => m.delete(k)); } return m.get(k); };
  const beacon = (ev) => { try { const k = "p3-b:" + ev + ":" + location.pathname; if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1"); navigator.sendBeacon?.(`/api/t?e=${ev}&p=${encodeURIComponent(location.pathname)}`); window.gtag && gtag("event", "p3_" + ev, { lead_page: location.pathname }); } catch (e) {} };
  const step = (w, t) => { pg.classList.toggle("is-done", w >= 100); pg.firstElementChild.style.width = w + "%"; if (t && st.textContent !== t) st.textContent = t; };

  function read() {
    const num = (n) => { const v = parseFloat(String(F[n].value).replace(",", ".").replace(/[^\d.]/g, "")); return Number.isFinite(v) ? v : 0; };
    const s = ["x", "y", "z"].map((n) => Math.round(num(n) * 100) / 10), shape = F.shape.value, q = Math.max(1, Math.min(1000, Math.round(num("q")) || 1)), bad = s.findIndex((v) => !(v >= 1 && v <= 3000));
    if (bad >= 0) { const k = ["가로", "세로", zl.textContent][bad]; return { err: s[bad] > 3000 ? `${k}가 너무 커요. 단위가 cm인지 확인해 주세요.` : `${k}를 0.1cm 이상으로 넣어 주세요.`, el: F[["x", "y", "z"][bad]] }; }
    return { shape, s, q, key: shape + ":" + s.join("x"), text: `${s.map((v) => v / 10).join(" × ")} cm` };
  }
  function near() { // 크기 감: 흔한 물건과 견준다
    const v = read(); hint.classList.toggle("is-bad", !!v.err && touched);
    if (v.err) { hint.textContent = touched ? v.err : ""; return v; }
    const L = Math.max(...v.s), thin = Math.min(...v.s), ref = [[26.5, "500원 동전 지름"], [85.6, "신용카드 긴 변"], [210, "A4 종이 짧은 변"], [297, "A4 종이 긴 변"]], r = ref.reduce((a, b) => (Math.abs(Math.log(L / b[0])) < Math.abs(Math.log(L / a[0])) ? b : a)), k = L / r[0];
    hint.textContent = thin < 1.5 ? "1.5mm보다 얇으면 부러지기 쉬워요. 조금 두껍게 넣어 보세요." : k > .87 && k < 1.15 ? `가장 긴 쪽이 ${r[1]}과 비슷해요.` : k >= 1.15 ? `가장 긴 쪽이 ${r[1]}의 약 ${(Math.round(k * 10) / 10)}배예요.` : `가장 긴 쪽이 ${r[1]}보다 작아요.`;
    return v;
  }
  const load = (v) => once(model, v.key, async () => {
    const f = new FormData(), name = "size-quote.stl"; f.append("file", new Blob([stl(tris(v.shape, ...v.s))]), name); f.append("name", name);
    const up = await call("upload", f, 40000), t = Date.now();
    while (Date.now() - t < 80000) { const o = await call("options", { id: up.id }); if (o.failed) throw new Error("options"); if (o.done) return { id: up.id, opts: (o.options || []).filter((x) => x.ok) }; await wait(1200); }
    throw new Error("time");
  });
  const ask1 = (v, m, o) => once(price, [m.id, o.mat, o.color, v.q].join(), () => call("price", { id: m.id, mat: o.mat, color: o.color, qty: v.q, name: `크기 계산기 (${NAME[v.shape]})`, size: v.s.map((n) => Math.round(n)).join(" × ") + " mm", matName: o.name + (o.colorName ? " · " + o.colorName : ""), page: location.pathname }));

  function row(r) {
    const e = d.createElement("div"); e.className = "pk__r"; e.innerHTML = `<label><input class="est__i" type="radio" name="est-mat"><span class="pk__d"></span><span class="pk__n"><b></b><small></small></span><span class="pk__p"></span></label>`;
    e.querySelector("input").addEventListener("change", () => { sel = r.k; draw(); tiers(); }); return e;
  }
  const els = new Map();
  function draw() {
    const ok = rows.filter((r) => r.krw), low = ok.length > 1 && !rows.some((r) => r.busy) ? ok.reduce((a, b) => (b.krw < a.krw ? b : a)) : null, show = rows.filter((r) => r.busy || r.krw);
    if (!ok.some((r) => r.k === sel) && !rows.some((r) => r.busy)) sel = low ? low.k : ok[0] ? ok[0].k : "";
    for (const r of show) { if (!els.has(r.k)) els.set(r.k, row(r)); const e = els.get(r.k); e.querySelector("b").textContent = r.name; e.querySelector("small").textContent = r.how + (r.days ? `, ${r.days}일` : ""); const p = e.querySelector(".pk__p"); p.textContent = r.krw ? won(r.krw) + (FROM ? "부터" : "") : "계산 중"; p.classList.toggle("is-wait", !r.krw); const i = e.querySelector("input"); i.disabled = !r.krw; i.checked = r.k === sel; e.classList.toggle("is-on", r.k === sel && !!r.krw); e.classList.toggle("is-low", r === low); }
    show.forEach((r, i) => { const e = els.get(r.k); if (list.children[i] !== e) list.insertBefore(e, list.children[i] || null); }); [...list.children].forEach((e) => { if (!show.some((r) => els.get(r.k) === e)) e.remove(); });
    ask.hidden = !cur || (!ok.length && rows.some((r) => r.busy));
  }
  async function tiers() { // 10개로 늘리면 개당 얼마인지 한 줄
    const r = rows.find((x) => x.k === sel), v = cur, id = run; tier.hidden = true; if (!r || !r.krw || !v) return;
    if (FROM) { tier.textContent = "ABS 같은 FDM 소재와 나일론, 금속, 풀컬러는 견적으로 알려 드려요."; tier.hidden = false; return; }
    if (v.q > 1) { tier.textContent = `개당 ${won(Math.round(r.krw / v.q / 10) * 10)}이에요.`; tier.hidden = false; return; }
    try { const j = await once(price, "t" + r.id + r.o.mat + r.o.color, () => call("price", { id: r.id, mat: r.o.mat, color: r.o.color, tiers: [10] })), t = (j.tiers || [])[0]; if (id !== run || sel !== r.k || !t || t.unit >= r.krw * .97) return; tier.textContent = `10개를 한 번에 만들면 개당 ${won(Math.round(t.unit / 10) * 10)}으로 내려가요.`; tier.hidden = false; } catch (e) {}
  }
  async function fill(v, m, id, gs) { // 묶음마다 후보의 금액을 받아 싼 것 하나
    let n = 0; const jobs = gs.flatMap((G) => m.opts.filter(G[3]).slice(0, G[4]).map((o) => [G, o])), left = new Map(gs.map((G) => [G[0], jobs.filter((j) => j[0] === G).length]));
    for (const G of gs) if (!left.get(G[0])) rows.find((r) => r.k === G[0]).busy = false;
    await Promise.all(jobs.map(async ([G, o]) => {
      const p = await ask1(v, m, o).catch(() => null); if (id !== run) return; const r = rows.find((x) => x.k === G[0]); n++;
      if (p && p.krw && (!r.best || p.krw < r.best.krw)) r.best = { krw: p.krw, days: p.days, o };
      left.set(G[0], left.get(G[0]) - 1);
      if (!left.get(G[0])) { r.busy = false; if (r.best) { const b = r.best; Object.assign(r, { krw: b.krw, days: b.days, o: b.o, id: m.id, name: ((/^(흰색|검정|회색)$/.test(b.o.colorName) && !b.o.name.startsWith(b.o.colorName) ? b.o.colorName + " " : "") + b.o.name.replace(/ \([B-Z]형\)$/, "")) }); } }
      step(45 + 50 * n / jobs.length); draw();
    }));
  }
  const line = (v) => `${v.text} ${NAME[v.shape]}, ${v.q}개. 배송비 포함`;
  async function calc() {
    const v = near(); if (v.err) { touched = true; near(); v.el.focus(); return; }
    const id = ++run; started = true; cur = v; go.hidden = true; beacon("open"); beacon("quote"); try { history.replaceState(null, "", `?shape=${v.shape}&x=${v.s[0] / 10}&y=${v.s[1] / 10}&z=${v.s[2] / 10}&q=${v.q}`); } catch (e) {}
    await ready; if (id !== run) return;
    tier.hidden = true; rows = GR.filter((G) => (FROM ? G[0] === "resin" : all || !G[5])).map(([k, name, how]) => ({ k, name, how, busy: true, krw: 0 })); more.hidden = true; draw(); step(8, "이 크기로 모양을 만들어 계산하고 있어요. 10초쯤 걸려요");
    const slow = setTimeout(() => { if (id === run) step(30, "조금만 더 기다려 주세요. 붐비면 1분쯤 걸리기도 해요"); }, 15000);
    try {
      const m = await load(v); if (id !== run) return; if (!m.opts.length) throw new Error("none"); step(45);
      if (FROM) { const p = await once(price, "f" + m.id + v.q, () => call("from", { id: m.id, qty: v.q, name: `크기 계산기 (${NAME[v.shape]})`, size: v.s.map((n) => Math.round(n)).join(" × ") + " mm", page: location.pathname })); if (id !== run) return; if (!p.krw) price.delete("f" + m.id + v.q); Object.assign(rows[0], { busy: false, krw: p.krw || 0, days: p.days, id: m.id }); }
      else await fill(v, m, id, GR.filter((G) => all || !G[5])); if (id !== run) return;
      if (!rows.some((r) => r.krw)) throw new Error("price");
      draw(); step(100, line(v)); more.hidden = all || FROM; tiers();
    } catch (e) {
      if (id !== run) return; const big = e.message === "none"; rows = []; draw(); ask.hidden = false; go.hidden = big; if (!big) model.delete(v.key); go.textContent = "다시 계산하기";
      step(100, big ? `${v.text}는 한 번에 만들기 어려운 크기예요. 나눠 만들 수 있는지 보고 금액을 알려 드릴게요.` : "지금은 금액을 계산하지 못했어요. 아래로 물어보시면 바로 알려 드릴게요.");
      try { navigator.sendBeacon?.(`/api/t?e=qfail&p=${encodeURIComponent(location.pathname)}&w=${encodeURIComponent("size:" + e.message)}`); } catch (er) {}
    } finally { clearTimeout(slow); }
  }
  const soon = (ms) => { clearTimeout(timer); const v = near(); if (started && !v.err && (!cur || v.key !== cur.key || v.q !== cur.q)) { run++; timer = setTimeout(calc, ms); step(4, "금액을 다시 계산할게요"); } };
  const setZ = () => { zl.textContent = F.shape.value === "plate" ? "두께" : "높이"; };
  F.addEventListener("submit", (e) => { e.preventDefault(); clearTimeout(timer); touched = true; calc(); if (innerWidth < 900) g("[data-est-out]").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); });
  let sized = false;
  F.addEventListener("change", (e) => { if (e.target.name !== "shape") return; setZ(); const s = F.shape.value; if (!sized) ["x", "y", "z"].forEach((n, i) => { F[n].value = DEF[s][i]; }); soon(300); });
  F.addEventListener("input", (e) => { if (e.target.name === "shape") return; if (e.target.name !== "q") sized = true; touched = true; soon(1100); });
  F.addEventListener("focusin", (e) => { if (e.target.matches(".est__f input")) e.target.select(); });
  more.addEventListener("click", () => { all = true; calc(); });
  ask.addEventListener("click", () => { // 고른 조건을 문의 칸에 적어 준다 (손님이 이미 적은 글은 건드리지 않음)
    const t = d.querySelector("#inq [data-draft]"), r = rows.find((x) => x.k === sel); beacon("lead"); if (!t || !cur) return;
    if (!t.value.trim() || t.value === t.dataset.auto) { t.value = t.dataset.auto = `${NAME[cur.shape]} 모양, ${cur.text}, ${cur.q}개${r && r.krw ? `, ${r.name} (계산기 ${FROM ? "시작 금액" : "예상"} ${won(r.krw)})` : ""}. 만들 물건: `; t.dispatchEvent(new Event("input", { bubbles: true })); }
  });
  const P = new URLSearchParams(location.search); // 주소에 크기가 있으면 그대로 채운다 (공유 · 다른 페이지에서 넘어올 때)
  if (NAME[P.get("shape")]) { const s = P.get("shape"); F.shape.value = s; ["x", "y", "z"].forEach((n, i) => { const v = parseFloat(P.get(n)); F[n].value = v > 0 && v <= 300 ? v : DEF[s][i]; if (v > 0) sized = true; }); const q = parseInt(P.get("q"), 10); if (q > 0 && q <= 1000) F.q.value = q; }
  setZ(); near();
  const ready = fetch("/api/quote/status").then((r) => r.json()).then((j) => { FROM = !j || j.from !== false; if (j && j.on === false) { go.hidden = true; ask.hidden = false; cur = near().err ? null : near(); step(100, "지금은 금액 계산을 잠시 쉬고 있어요. 크기를 적어 물어보시면 알려 드릴게요."); } }).catch(() => {});
})();

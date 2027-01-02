// 무료 만들기 도구 넷: 맞춤 상자(/3d-tools/box-maker/) · 기어(/3d-tools/gear-maker/) · 호스 어댑터(/3d-tools/hose-adapter/) · 도면 DXF → 3D(/3d-tools/dxf-to-3d/).
// 모양 계산은 p3-solid.js, 보기 · 검사 · 내려받기 · 문의는 p3-tools.js 가 맡는다. 파일은 브라우저 밖으로 나가지 않는다.
(() => {
  const d = document, root = d.querySelector("[data-p3tool]"), kind = root && root.dataset.more, form = root && root.querySelector("[data-make]"), S = window.P3S, P = root && root.p3;
  if (!form || !S || !P) return;
  const EN = d.documentElement.lang === "en", t2 = (ko, en) => (EN ? en : ko), $ = (q) => root.querySelector(q), E = form.elements;
  const fmt = (n, k = 1) => (+n).toLocaleString(EN ? "en-US" : "ko-KR", { maximumFractionDigits: k });
  const val = (n) => (E[n] ? E[n].value : ""), num = (n, lo, hi, def = lo) => { const v = parseFloat(val(n)); return Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : def)); };
  const ga = (e) => { try { window.gtag && gtag("event", e, { lead_page: location.pathname }); } catch (x) {} };
  const mk = (t, c, x) => { const e = d.createElement(t); if (c) e.className = c; if (x) e.textContent = x; return e; };
  const TONE = { box: [.86, .87, .88], lid: [.2, .22, .25], gear: [.86, .87, .88], hose: [.86, .87, .88], pair: [.2, .22, .25] };
  const res = $("[data-more-out]");
  function result(title, rows, note) {
    res.hidden = false; res.textContent = ""; res.append(mk("p", "tl__res-h", title)); const dl = mk("dl", "tl__info"); for (const [a, b] of rows) { const r = mk("div"); r.append(mk("dt", "", a), mk("dd", "", b)); dl.append(r); } res.append(dl); if (note) res.append(mk("p", "tl__res-n", note));
  }
  const put = (list, names, file, msg) => P.put(list.map((q) => { const m = P.mk(names[q.id] || file, q.pos, q.idx); m.fileCol = { c: TONE[q.id] || TONE.box, a: 1 }; return m; }), file, msg);
  // 도구가 못 여는 자료(DWG · PDF · 사진)나 고칠 도면은 이 페이지의 문의 칸에 그대로 붙인다
  function ask(file, item) {
    const f = d.querySelector("#inq form[data-lead]"); if (!f) { location.href = t2("/3d-printing/#quote", "/en/3d-printing/#quote"); return; }
    const it = f.querySelector(`[data-msg-part="${t2("만들 물건", "Item")}"]`), fi = f.querySelector('input[type="file"][name="attachment"]'); if (it && item) it.value = item;
    if (fi && file && window.DataTransfer) try { const dt = new DataTransfer(); dt.items.add(file); fi.files = dt.files; fi.dispatchEvent(new Event("change", { bubbles: true })); } catch (e) {}
    ga("p3_make_ask"); d.getElementById("inq").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); const n = f.querySelector('[name="name"]'); if (n) setTimeout(() => n.focus({ preventScroll: true }), 500);
  }

  // ══ 맞춤 상자 ══
  async function box(M) {
    const o = { x: num("x", 5, 400, 80), y: num("y", 5, 400, 50), z: num("z", 4, 300, 30), wall: num("wall", 1, 8, 2), r: num("r", 0, 60, 3), lid: val("lid") || "snap", gap: num("gap", 0, 1, 0.2), nx: Math.round(num("nx", 1, 10, 1)), ny: Math.round(num("ny", 1, 10, 1)), cable: num("cable", 0, 60, 0), vent: !!(E.vent && E.vent.checked) };
    const small = o.lid === "screw" && (o.x < 22 || o.y < 22 || o.z < 8); if (small) o.lid = "snap"; // 나사 기둥 넷이 들어갈 자리가 없다
    const label = val("text").trim().slice(0, 24); o.text = label && o.lid !== "none" ? await S.text(label, 10) : null;
    return () => {
      const w = o.wall, fl = Math.max(1.2, w), lt = Math.max(w, 1.6), size = [o.x, o.y, o.z].map((v) => fmt(v)).join("x");
      put(S.box(M, o), { box: t2("상자", "Box"), lid: t2("뚜껑", "Lid") }, `${t2("상자", "box")}_${size}`, t2("상자를 만들었습니다. 뚜껑은 뽑기 좋게 옆에 눕혀 두었어요.", "Box created. The lid is laid flat beside it, ready to print."));
      const rows = [[t2("안쪽 크기", "Inside"), `${[o.x, o.y, o.z].map((v) => fmt(v)).join(" × ")} mm`], [t2("바깥 크기 (뚜껑 포함)", "Outside (with lid)"), `${fmt(o.x + 2 * w)} × ${fmt(o.y + 2 * w)} × ${fmt(o.z + fl + (o.lid === "none" ? 0 : lt))} mm`]];
      if (o.nx * o.ny > 1) rows.push([t2("칸 하나", "Each cell"), t2(`${o.nx * o.ny}칸, 약 ${fmt(o.x / o.nx - 1.6)} × ${fmt(o.y / o.ny - 1.6)} mm`, `${o.nx * o.ny} cells, about ${fmt(o.x / o.nx - 1.6)} × ${fmt(o.y / o.ny - 1.6)} mm`)]);
      if (o.lid === "screw") rows.push([t2("나사", "Screws"), t2("M3 자가 태핑 나사 4개", "4 × M3 self-tapping screws")]);
      const notes = []; if (small) notes.push(t2("나사 뚜껑은 안쪽이 22 × 22 × 8 mm 보다 커야 해서 끼우는 뚜껑으로 만들었습니다.", "A screw lid needs at least 22 × 22 × 8 mm inside, so a snap lid was made instead."));
      if (o.lid === "screw") notes.push(t2("안쪽 네 모서리에 나사 기둥이 약 7 mm 들어옵니다. 기판이 닿지 않는지 확인해 주세요.", "Screw posts take about 7 mm in each inside corner. Check that your board clears them.")); if (Math.max(o.x, o.y) + 2 * w > 300) notes.push(t2("30 cm 가 넘으면 나눠 뽑아 잇거나 큰 장비로 뽑습니다. 문의로 알려 주세요.", "Boxes over 30 cm are printed in sections or on a larger machine. Ask us."));
      result(t2("이 크기로 만들었습니다", "Your box"), rows, notes.join(" "));
    };
  }

  // ══ 기어 ══
  const STD = [0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.7, 0.75, 0.8, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75, 3, 3.5, 4, 4.5, 5, 6, 7, 8, 10];
  async function gear(M) {
    const z = Math.round(num("z", 6, 160, 20)), od = val("by") === "od"; let m = num("m", 0.2, 10, 1), raw = 0;
    if (od) { raw = Math.min(10, Math.max(0.2, num("od", 2, 400, 22) / (z + 2))); const near = STD.reduce((a, b) => (Math.abs(b - raw) < Math.abs(a - raw) ? b : a)); m = Math.abs(near - raw) / near < 0.035 ? near : +raw.toFixed(3); }
    if (m * (z + 2) > 400) m = 400 / (z + 2);
    const o = { z, m, b: num("b", 1, 100, 8), pa: +val("pa") || 20, back: num("back", 0, 1, 0.1), bore: num("bore", 0, 200, 5), shaft: val("shaft") || "round", hub: num("hub", 0, 200, 0), hubH: num("hubH", 0, 60, 0), helix: num("helix", 0, 40, 0), z2: Math.round(num("z2", 0, 160, 0)) };
    if (o.z2 && o.z2 < 6) o.z2 = 6; const i = S.gearInfo(m, z), j = o.z2 ? S.gearInfo(m, o.z2) : null, big = o.bore > i.root - 1.6; o.back = Math.min(o.back, m * 0.4);
    return () => {
      put(S.gear(M, o), { gear: t2(`기어 ${z}개`, `Gear ${z}T`), pair: t2(`짝 기어 ${o.z2}개`, `Mate ${o.z2}T`) }, `${t2("기어", "gear")}_m${+m.toFixed(3)}_z${z}`, t2("기어를 만들었습니다. 이 개수나 두께를 바꾸면 바로 다시 그립니다.", "Gear created. Change a value and it redraws right away."));
      const rows = []; if (od) rows.push([t2("잰 값으로 찾은 모듈", "Module from your measurement"), m === +raw.toFixed(3) && !STD.includes(m) ? t2(`${fmt(m, 3)} (표준 값과 달라요)`, `${fmt(m, 3)} (not a standard size)`) : `${fmt(m, 2)}`]); else rows.push([t2("모듈, 이 개수", "Module · teeth"), `${fmt(m, 3)} · ${z}`]);
      rows.push([t2("바깥지름", "Outside diameter"), `${fmt(i.tip, 2)} mm`], [t2("피치원 지름", "Pitch diameter"), `${fmt(i.pitch, 2)} mm`], [t2("이뿌리 지름", "Root diameter"), `${fmt(i.root, 2)} mm`]);
      if (j) rows.push([t2("두 축 사이 거리", "Centre distance"), `${fmt((m * (z + o.z2)) / 2, 2)} mm`], [t2("회전비", "Ratio"), t2(`첫 기어 1바퀴에 짝 기어 ${fmt(z / o.z2, 2)}바퀴`, `1 turn = ${fmt(z / o.z2, 2)} turns of the mate`)]);
      const n = []; if (big) n.push(t2("축 구멍이 이뿌리보다 커서 줄여 넣었습니다.", "The bore was larger than the root circle, so it was reduced.")); if (od && !STD.includes(m)) n.push(t2("이 개수를 다시 세고 바깥지름을 다시 재 보세요. 그래도 같으면 인치 규격이거나 이를 옮겨 깎은(전위) 기어일 수 있으니 사진을 보내 주세요.", "Count the teeth and measure again. If it stays the same, the gear may be an inch size or profile shifted, so send us a photo.")); if (m < 0.6) n.push(t2("모듈 0.6 보다 작은 이는 필라멘트로 뭉개지기 쉬워 레진이 맞습니다.", "Teeth below module 0.6 tend to blur in filament. Resin is a better fit."));
      result(t2("기어 치수", "Gear dimensions"), rows, n.join(" "));
    };
  }

  // ══ 호스 어댑터 ══
  async function hose(M) {
    const end = (k) => ({ d: num(k + "d", 6, 300, 35), how: val(k + "how") || "in", len: num(k + "len", 8, 120, 30) }), o = { a: end("a"), b: end("b"), wall: num("wall", 1.2, 8, 2.4), gap: num("gap", 0, 2, 0.3), mid: num("mid", 0, 200, 0), rib: !!(E.rib && E.rib.checked) };
    return () => {
      const i = S.hoseInfo(o), [A, B] = i.flip ? [i.b, i.a] : [i.a, i.b], wide = Math.max(i.a.ri, i.b.ri) * 2, name = `${fmt(o.a.d)}-${fmt(o.b.d)}`;
      put(S.hose(M, o), { hose: t2("호스 어댑터", "Hose adapter") }, `${t2("호스어댑터", "hose-adapter")}_${name}`, t2("어댑터를 만들었습니다. 넓은 쪽이 바닥이라 받침 없이 뽑힙니다.", "Adapter created. The wide end sits on the bed, so it prints without supports."));
      const say = (e) => (e.how === "in" ? t2(`호스 안으로 들어가는 바깥지름 ${fmt(e.ro * 2)} mm`, `${fmt(e.ro * 2)} mm outside, goes into the hose`) : t2(`관을 감싸는 안지름 ${fmt(e.ri * 2)} mm`, `${fmt(e.ri * 2)} mm inside, goes over the pipe`));
      const n = [], k = (i.min / wide) ** 2; if (k < 0.5) n.push(t2("좁은 쪽 단면이 넓은 쪽의 절반이 안 됩니다. 바람이 그만큼 약해질 수 있어요.", "The narrow end has less than half the area of the wide end, so expect weaker airflow.")); if (i.a.ro * 2 > 250 || i.len > 250) n.push(t2("25 cm 가 넘으면 나눠 뽑아 잇거나 큰 장비로 뽑습니다. 문의로 알려 주세요.", "Over 25 cm it is printed in pieces or on a larger machine. Ask us."));
      result(t2("이 치수로 만들었습니다", "Your adapter"), [[t2("첫째 쪽", "First end"), say(A)], [t2("둘째 쪽", "Second end"), say(B)], [t2("전체 길이", "Total length"), `${fmt(i.len)} mm`], [t2("가장 좁은 안지름", "Narrowest bore"), `${fmt(i.min)} mm`]], n.join(" "));
    };
  }

  // ══ 도면 DXF → 3D ══
  let dxf = null; const svg = $("[data-dxf]"), layBox = $("[data-layers]"), warn = $("[data-dxf-msg]");
  const UNIT = { mm: 1, cm: 10, in: 25.4, m: 1000 }, OWN = { 0: 1, 1: 25.4, 4: 1, 5: 10, 6: 1000 };
  function shape() { // 선 → 고리 → 안팎. 끝점이 조금 벌어진 도면은 허용값을 조금씩 넓혀 본다
    const u = val("unit"), k = u === "auto" ? 1 : UNIT[u] / (OWN[dxf.unit] || 1), off = dxf.off, seg = dxf.segs.filter((s) => !off.has(s.layer)).map((s) => (k === 1 ? s : { ...s, p: s.p.map(([x, y]) => [x * k, y * k]) })); let best = null;
    for (const t of [0.02, 0.1, 0.4]) { const r = S.loops(seg, t); if (!best || r.open.length < best.open.length) best = r; if (!r.open.length) break; }
    dxf.nest = S.nest(best.loops); dxf.open = best.open; dxf.key = u + [...off].join();
  }
  function plan() { // 위에서 본 도면: 누르면 그 부분을 넣고 뺀다
    const L = dxf.nest, all = [...L.flatMap((l) => [[l.x0, l.y0], [l.x1, l.y1]]), ...dxf.open.flat()]; svg.textContent = ""; if (!all.length) return; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of all) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const m = Math.max(x1 - x0, y1 - y0, 1e-3) * 0.04, f = (v) => +v.toFixed(4), D = (p, z) => "M" + p.map(([x, y]) => `${f(x)} ${f(-y)}`).join("L") + (z ? "Z" : ""); svg.setAttribute("viewBox", [x0 - m, -y1 - m, x1 - x0 + 2 * m, y1 - y0 + 2 * m].map(f).join(" "));
    const add = (c, dd) => { const e = d.createElementNS("http://www.w3.org/2000/svg", "path"); e.setAttribute("d", dd); e.setAttribute("class", c); svg.append(e); return e; };
    const few = L.length <= 80; L.forEach((l, i) => { const e = add(l.frame ? "is-frame" : (l.depth % 2 ? "is-hole" : "is-solid") + (l.on ? "" : " is-off"), D(l.p, 1)); if (l.frame) return; if (few) { e.setAttribute("tabindex", "0"); e.setAttribute("role", "button"); e.setAttribute("aria-pressed", l.on); e.setAttribute("aria-label", `${l.depth % 2 ? t2("구멍", "Hole") : t2("덩어리", "Solid")} ${i + 1}, ${fmt(l.x1 - l.x0)} × ${fmt(l.y1 - l.y0)} mm`); }
      const go = () => { l.on = !l.on; if (!(l.depth % 2)) L.forEach((o) => { let u = o.up; while (u >= 0 && u !== i) u = L[u].up; if (u === i) o.on = l.on; }); plan(); if (few) svg.children[i].focus({ preventScroll: true }); run(); }; e.addEventListener("click", go); e.addEventListener("keydown", (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); go(); } }); });
    dxf.open.forEach((p) => add("is-open", D(p, 0)));
  }
  async function plate(M) {
    if (!dxf) return () => {}; if (dxf.key !== val("unit") + [...dxf.off].join()) { shape(); plan(); }
    const t = num("t", 0.4, 200, 5); return () => {
      const n = dxf.nest, sk = dxf.skip, solid = n.filter((l) => l.on && !l.frame && l.depth % 2 === 0).length, hole = n.filter((l) => l.on && !l.frame && l.depth % 2).length;
      warn.textContent = ""; const W = []; if (dxf.open.length) W.push(t2(`빨간 선 ${dxf.open.length}곳은 끝이 이어지지 않아 빠졌습니다.`, `${dxf.open.length} red line${dxf.open.length > 1 ? "s are" : " is"} not closed and left out.`)); if (dxf.unit === 0 && val("unit") === "auto") W.push(t2("단위가 적히지 않은 도면이라 mm 로 읽었습니다. 크기가 다르면 단위를 바꿔 주세요.", "The drawing has no unit, so it was read as mm. Change the unit if the size looks wrong."));
      if (sk.solid || sk.mesh) W.push(t2("3D 로 그린 부분은 이 도구로 읽지 못합니다.", "3D objects in this drawing cannot be read here.")); if (W.length) warn.append(mk("span", "", W.join(" "))); if ((dxf.open.length || !solid || sk.solid || sk.mesh) && dxf.file) { const b = mk("button", "tl__link", t2("이 도면 그대로 문의하기", "Send us this drawing")); b.type = "button"; b.addEventListener("click", () => ask(dxf.file, t2(`도면(${dxf.file.name}) 3D 제작`, `Make this drawing (${dxf.file.name})`))); warn.append(b); } warn.hidden = !warn.childNodes.length;
      if (!solid) { res.hidden = true; P.say(t2("세울 수 있는 닫힌 모양이 없습니다. 윤곽선이 이어져 있는지 보거나, 도면을 그대로 문의로 보내 주세요.", "No closed outline to extrude. Check that the outline is joined, or send us the drawing."), true); return; }
      const q = S.plate(M, n, t); put([q], {}, `${dxf.name}_${fmt(t)}T`, dxf.demo ? t2("예시 도면입니다. 내 DXF 파일을 열어 보세요.", "This is a sample drawing. Open your own DXF file.") : t2("도면을 세웠습니다. 뺄 부분은 위 도면에서 눌러 주세요.", "Drawing extruded. Click a part of the plan to leave it out.")); const i = P.info();
      result(t2("도면에서 읽은 내용", "What we read"), [[t2("크기", "Size"), i ? `${i.size.map((v) => fmt(v, 2)).join(" × ")} mm` : "-"], [t2("덩어리 · 구멍", "Solids · holes"), t2(`${solid}개 · ${hole}개`, `${solid} · ${hole}`)], ...(sk.dim || sk.text || sk.hatch || sk.dash ? [[t2("뺀 것", "Left out"), [[sk.dim, t2("치수", "dimensions")], [sk.text, t2("글자", "text")], [sk.hatch, t2("해칭", "hatching")], [sk.dash, t2("중심선 · 숨은선", "centre and hidden lines")]].filter((x) => x[0]).map((x) => x[1]).join(", ")]] : [])]);
    };
  }
  function openText(txt, name, file, demo) {
    const r = S.dxf(txt); dxf = { ...r, name: name.replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|\s]+/g, "_") || "drawing", file, demo, off: new Set(), key: "" };
    layBox.textContent = ""; layBox.hidden = r.layers.length < 2 || r.layers.length > 40; if (!layBox.hidden) { layBox.append(mk("b", "", t2("층(레이어)", "Layers"))); for (const l of r.layers) { const b = mk("label", "tl__lay"), c = mk("input"); c.type = "checkbox"; c.checked = true; c.addEventListener("change", () => { c.checked ? dxf.off.delete(l) : dxf.off.add(l); run(); }); b.append(c, l); layBox.append(b); } }
    if (!r.segs.length) { shape(); plan(); } $("[data-plan]").hidden = false; run();
  }
  async function openFile(f) {
    if (!f) return; const ext = (/\.([^.]+)$/.exec(f.name) || [])[1]?.toLowerCase() || "";
    const other = (msg) => { warn.textContent = ""; warn.hidden = false; warn.append(mk("span", "", msg)); const b = mk("button", "tl__link", t2("이 파일로 문의하기", "Send us this file")); b.type = "button"; b.addEventListener("click", () => ask(f, t2(`도면(${f.name}) 3D 제작`, `Make this drawing (${f.name})`))); warn.append(b); P.say(msg, true); };
    if (ext === "dwg") return other(t2("DWG는 브라우저에서 열 수 없는 형식입니다. CAD에서 DXF로 저장하거나, 이 파일을 그대로 보내 주시면 저희가 열어 견적을 드립니다.", "DWG cannot be opened in a browser. Save it as DXF, or send us this file and we will quote from it."));
    if (/^(pdf|png|jpe?g|webp|heic|hwpx?|pptx?|ai|eps)$/.test(ext)) return other(t2("그림이나 문서 도면은 자동으로 세울 수 없습니다. 이 파일을 보내 주시면 저희가 치수를 보고 모델링해 드립니다.", "Picture or document drawings cannot be extruded automatically. Send us this file and we will model it from the dimensions."));
    if (f.size > 40e6) return other(t2("도면이 40MB 를 넘습니다. 필요한 부분만 따로 저장하거나 이 파일을 그대로 보내 주세요.", "The drawing is over 40 MB. Save only the part you need, or send it to us."));
    try { const b = await f.arrayBuffer(); let t; try { t = new TextDecoder("utf-8", { fatal: true }).decode(b); } catch (e) { t = new TextDecoder("euc-kr").decode(b); } openText(t, f.name, f); ga("p3_dxf"); }
    catch (e) { other(e.code === "binary" ? t2("이진 DXF 입니다. CAD 에서 '문자(ASCII) DXF'로 다시 저장해 주세요.", "This is a binary DXF. Save it again as ASCII DXF.") : t2("DXF 도면이 아니거나 깨진 파일입니다. 다시 저장해 보시거나 그대로 보내 주세요.", "This is not a DXF drawing, or it is damaged. Save it again or send it to us.")); }
  }
  // 처음 보여 줄 예시: 모서리가 둥근 브라켓 + 구멍 다섯
  const demo = () => { const g = [], a = (...x) => g.push(...x), L = (x, y, X, Y) => a(0, "LINE", 8, "OUTLINE", 10, x, 20, y, 11, X, 21, Y), A = (x, y, r, s, e) => a(0, "ARC", 8, "OUTLINE", 10, x, 20, y, 40, r, 50, s, 51, e), C = (x, y, r) => a(0, "CIRCLE", 8, "HOLES", 10, x, 20, y, 40, r); a(0, "SECTION", 2, "HEADER", 9, "$INSUNITS", 70, 4, 0, "ENDSEC", 0, "SECTION", 2, "ENTITIES");
    L(8, 0, 92, 0); A(92, 8, 8, 270, 360); L(100, 8, 100, 22); A(92, 22, 8, 0, 90); L(92, 30, 48, 30); A(48, 38, 8, 180, 270); L(40, 38, 40, 72); A(32, 72, 8, 0, 90); L(32, 80, 8, 80); A(8, 72, 8, 90, 180); L(0, 72, 0, 8); A(8, 8, 8, 180, 270); C(12, 68, 3); C(28, 68, 3); C(88, 15, 3); C(66, 15, 3); C(20, 26, 10); a(0, "ENDSEC", 0, "EOF"); return g.join("\n"); };

  // ── 실행 ──
  const runs = { box, gear, hose, dxf: plate }; let turn = 0, tm = 0;
  const fail = (e) => P.say(t2("만들지 못했습니다. ", "Could not make it. ") + (e && e.message === "모양이 비어 있습니다" ? t2("남은 모양이 없습니다. 값을 바꿔 보세요.", "Nothing is left. Try other values.") : /WebAssembly|import|fetch|module/i.test(String(e && e.message)) ? t2("도구를 받지 못했습니다. 인터넷 연결을 보고 새로고침해 주세요.", "The tool could not load. Check your connection and refresh.") : window.p3Why(e)), true);
  function run(wait = 0) { clearTimeout(tm); tm = setTimeout(async () => { const me = ++turn; try { const M = await S.load(); if (me !== turn) return; const go = await runs[kind](M); if (me === turn) go(); } catch (e) { if (me === turn) fail(e); } }, wait); }
  const sync = () => form.querySelectorAll("[data-for]").forEach((x) => { const [n, v] = x.dataset.for.split("="); x.hidden = !v.split(" ").includes(val(n)); });
  form.addEventListener("input", (e) => { sync(); if (e.target.type !== "file") run(280); }); form.addEventListener("submit", (e) => { e.preventDefault(); run(); });
  form.querySelectorAll("[data-set]").forEach((b) => b.addEventListener("click", () => { form.reset(); for (const [k, v] of new URLSearchParams(b.dataset.set)) if (E[k]) { if (E[k].type === "checkbox") E[k].checked = v === "1"; else E[k].value = v; } sync(); run(); }));
  sync();
  if (kind === "dxf") { E.file.addEventListener("change", () => openFile(E.file.files[0])); root.addEventListener("dragover", (e) => e.preventDefault()); root.addEventListener("drop", (e) => { const f = e.dataTransfer && [...e.dataTransfer.files].find((x) => /\.(dxf|dwg|pdf)$/i.test(x.name)); if (f) { e.preventDefault(); e.stopImmediatePropagation(); openFile(f); } }, true); openText(demo(), "example", null, true); } else run();
})();

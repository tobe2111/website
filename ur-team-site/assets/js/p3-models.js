// 3D 모델 출력 몰: /api/models (출력물 판매가 허락된 3D 프린팅용 공개 모델만) → 카드 → 모델 페이지(/3d-printing/model/<id>/)
// 한글로 찾아도 서버가 영어 낱말로 바꿔 찾는다. 분류는 큰 분류 → 작은 분류 2단계.
(() => {
  const d = document, root = d.querySelector("[data-mm]"); if (!root) return;
  const grid = root.querySelector("[data-mm-grid]"), mkBox = root.querySelector("[data-mm-mk]"), mkGrid = root.querySelector("[data-mm-mkgrid]"), pubH = root.querySelector("[data-mm-pubh]"), msg = root.querySelector("[data-mm-msg]"), more = root.querySelector("[data-mm-more]");
  const tree = root.querySelector("[data-mm-tree]"), cur = root.querySelector("[data-mm-cur]"), crumb = root.querySelector("[data-mm-crumb]"), hint = root.querySelector("[data-mm-hint]"), form = root.querySelector("[data-mm-f]");
  const sheet = root.querySelector("[data-mm-sheet]"), sL = root.querySelector("[data-mm-l]"), sR = root.querySelector("[data-mm-r]");
  const P = new URLSearchParams(location.search);
  let q = (P.get("q") || "").slice(0, 60), cat = root.dataset.mmInit || P.get("cat") || "", next = 0, busy = false, boss = false, CATS = null, tmp = ""; const shown = new Set();
  form.q.value = q;
  const pop = root.querySelector("[data-mm-pop]"); // 인기 검색어 (손님들이 많이 찾은 말)
  if (pop) fetch("/api/models/popular").then((r) => r.json()).then((j) => { if (!j || !j.list || !j.list.length) return; const b = d.createElement("b"); b.textContent = "많이 찾는 말";
    pop.replaceChildren(b, ...j.list.map((w) => { const x = d.createElement("button"); x.type = "button"; x.textContent = w; x.addEventListener("click", () => { form.q.value = w; q = w; cat = ""; drawCats(); load(true); }); return x; })); pop.hidden = false; }).catch(() => {});
  const btn = (k, t, attr, on) => { const b = d.createElement("button"); b.type = "button"; b.textContent = t; b.dataset.v = k; if (attr) b.setAttribute(attr, on ? "true" : "false"); return b; };
  const li = (...kids) => { const x = d.createElement("li"); x.append(...kids); return x; };
  const label = () => { if (!cat) return "전체"; const [m] = cat.split("."), c = CATS && CATS.find((x) => x.k === m); if (!c) return "전체"; const s = c.subs.find((x) => x.k === cat); return s ? c.ko + " › " + s.ko : c.ko; };
  function drawCats() { // PC: 왼쪽 목록(고른 큰 분류만 펼침) · 휴대폰: '분류' 단추 + 아래 창
    if (!CATS) return; const main = cat.split(".")[0];
    const all = li(btn("", "전체")); if (!cat) all.className = "on";
    tree.replaceChildren(all, ...CATS.map((c) => { const x = li(btn(c.k, c.ko)); if (c.k === main) { x.className = "on"; const u = d.createElement("ul");
      u.append(li(btn(c.k, c.ko + " 전체", "aria-current", cat === c.k)), ...c.subs.map((s) => li(btn(s.k, s.ko, "aria-current", s.k === cat)))); x.append(u); } return x; }));
    cur.textContent = label(); crumb.textContent = q ? `'${q}' 찾은 결과 · ${label()}` : label() === "전체" ? "전체 모델" : label();
  }
  function drawSheet() {
    sL.replaceChildren(li(btn("", "전체", "aria-pressed", !tmp)), ...CATS.map((c) => li(btn(c.k, c.ko, "aria-pressed", c.k === tmp))));
    const c = CATS.find((x) => x.k === tmp);
    sR.replaceChildren(...(c ? [li(btn(c.k, c.ko + " 전체", "aria-current", cat === c.k)), ...c.subs.map((s) => li(btn(s.k, s.ko, "aria-current", s.k === cat)))] : [li(btn("", "모든 모델 보기", "aria-current", !cat))]));
  }
  const choose = (v) => { cat = v; drawCats(); load(true); };
  tree.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) choose(b.dataset.v); });
  root.querySelector("[data-mm-open]").addEventListener("click", () => { if (!CATS) return; tmp = cat.split(".")[0]; drawSheet(); sheet.showModal(); });
  root.querySelector("[data-mm-close]").addEventListener("click", () => sheet.close());
  sheet.addEventListener("click", (e) => { if (e.target === sheet) sheet.close(); });
  sL.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; tmp = b.dataset.v; drawSheet(); });
  sR.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; sheet.close(); choose(b.dataset.v); root.scrollIntoView({ behavior: "smooth" }); });
  form.addEventListener("submit", (e) => { e.preventDefault(); q = form.q.value.trim(); drawCats(); load(true); });
  more.addEventListener("click", () => load(false));
  fetch("/api/admin/models", { credentials: "same-origin" }).then((r) => { if (r.ok) { boss = true; grid.querySelectorAll(".mm-card").forEach(addHide); } }).catch(() => {});
  function addHide(li) { if (!boss || li.querySelector(".mm-hide")) return; const h = d.createElement("button"); h.type = "button"; h.className = "mm-hide"; h.textContent = "숨기기 (관리자)";
    h.addEventListener("click", async () => { if (!confirm("이 모델을 몰에서 숨길까요?")) return; const r = await fetch("/api/admin/models", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ uid: li.dataset.uid, hide: true }) }); if (r.ok) li.remove(); }); li.appendChild(h); }
  async function load(reset) {
    if (busy) return; busy = true; if (reset) { next = 0; grid.replaceChildren(); mkGrid.replaceChildren(); mkBox.hidden = true; pubH.hidden = true; shown.clear(); } more.hidden = true; msg.hidden = false; msg.textContent = "모델을 불러오는 중…"; hint.hidden = true;
    const u = new URLSearchParams({ page: next }); if (q) u.set("q", q); if (cat) u.set("cat", cat);
    if (reset) try { const v = new URLSearchParams(); if (q) v.set("q", q); if (cat) v.set("cat", cat); v.delete("cat"); history.replaceState(null, "", "/3d-printing/models/" + (cat ? cat.replace(".", "/") + "/" : "") + (v.toString() ? "?" + v : "")); if (CATS) d.title = (cat ? label().split(" › ").pop() + " 3D 모델 · STL 3D프린팅 출력" : "3D 모델 출력 몰") + " | 유어팀"; } catch (e) {}
    const j = await fetch("/api/models?" + u).then((r) => r.json()).catch(() => null); busy = false;
    if (j && j.cats && !CATS) { CATS = j.cats; drawCats(); }
    if (!j || !j.ok) { msg.textContent = "모델을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요."; return; }
    if (j.q && reset) { hint.hidden = false; hint.textContent = `'${q}' → '${j.q}' 로 찾았어요`; }
    for (const m of j.items) { if (shown.has(m.id)) continue; shown.add(m.id); (m.src === "mk" ? mkGrid : grid).appendChild(card(m)); }
    mkBox.hidden = !mkGrid.children.length; pubH.hidden = mkBox.hidden || !grid.children.length;
    msg.hidden = grid.children.length + mkGrid.children.length > 0;
    if (msg.hidden === false) { msg.textContent = (j.noWord ? "그 낱말은 아직 모르는 말이에요. 비슷한 다른 말이나 영어로 찾아 보세요. (예: 공룡, 화분, 휴대폰 거치대)" : "조건에 맞는 모델이 없어요. 다른 말로 찾아 보세요.") + " 원하는 모델이 없으면 ";
      const a1 = d.createElement("a"); a1.href = "/3d-printing/#compare"; a1.textContent = "가진 3D 파일을 올려 바로 견적"; const a2 = d.createElement("a"); a2.href = "/3d-printing/#quote"; a2.dataset.prefill = "[모델 몰] 찾는 모델이 없어요: " + (q || label()) + " — 모델링부터 상담 원해요";
      const box = d.querySelector('#inq [data-msg-part="만들 물건"]'); if (box) { a2.href = "#inq"; a2.addEventListener("click", () => { if (!box.value) box.value = "찾는 모델: " + (q || label()); }); } // 같은 페이지의 짧은 문의 칸으로
      a2.textContent = "모델링부터 상담"; msg.append(a1, "을 받거나 ", a2, "해 보세요."); }
    next = j.next; more.hidden = next == null;
  }
  function card(m) {
    const li = d.createElement("li"); li.className = "mm-card"; li.dataset.uid = m.id;
    const a = d.createElement("a"); a.className = "mm-open"; a.href = m.page;
    const img = d.createElement("img"); img.src = m.img; img.alt = (m.ko || m.name) + " 3D 모델"; img.loading = "lazy"; img.width = 400; img.height = 300; img.referrerPolicy = "no-referrer";
    const body = d.createElement("div"); body.className = "mm-card__b";
    const n = d.createElement("span"); n.className = "mm-card__n"; n.textContent = m.ko || m.name;
    const en = d.createElement("span"); en.className = "mm-card__m"; en.textContent = m.ko ? m.name : "";
    const by = d.createElement("span"); by.className = "mm-card__m"; by.textContent = "작가 " + m.by;
    const lic = d.createElement("span"); lic.className = m.src === "mk" ? "mm-lic mm-price" : "mm-lic"; lic.textContent = m.licKo;
    body.append(n); if (m.ko) body.append(en); body.append(by, lic); a.append(img, body); li.appendChild(a); addHide(li); return li;
  }
  load(true);
})();

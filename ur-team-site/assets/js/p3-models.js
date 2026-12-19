// 3D 모델 출력 몰: /api/models (출력물 판매가 허락된 3D 프린팅용 공개 모델만) → 카드 → 모델 페이지(/3d-printing/model/<id>/)
// 한글로 찾아도 서버가 영어 낱말로 바꿔 찾는다. 분류는 큰 분류 → 작은 분류 2단계.
(() => {
  const d = document, root = d.querySelector("[data-mm]"); if (!root) return;
  const grid = root.querySelector("[data-mm-grid]"), msg = root.querySelector("[data-mm-msg]"), more = root.querySelector("[data-mm-more]");
  const catBox = root.querySelector("[data-mm-cats]"), subBox = root.querySelector("[data-mm-subs]"), hint = root.querySelector("[data-mm-hint]"), form = root.querySelector("[data-mm-f]");
  const SRC = { sf: "Sketchfab", tv: "Thingiverse" };
  const P = new URLSearchParams(location.search);
  let q = (P.get("q") || "").slice(0, 60), cat = P.get("cat") || "", next = 0, busy = false, boss = false, CATS = null; const shown = new Set();
  form.q.value = q;
  const chip = (k, t, on) => { const b = d.createElement("button"); b.type = "button"; b.textContent = t; b.dataset.v = k; b.setAttribute("aria-pressed", on ? "true" : "false"); return b; };
  function drawCats() {
    if (!CATS) return; const main = cat.split(".")[0];
    catBox.replaceChildren(chip("", "전체", !cat), ...CATS.map((c) => chip(c.k, c.ko, c.k === main)));
    const m = CATS.find((c) => c.k === main); subBox.hidden = !m;
    if (m) subBox.replaceChildren(chip(m.k, m.ko + " 전체", cat === m.k), ...m.subs.map((s) => chip(s.k, s.ko, s.k === cat)));
  }
  const pickCat = (e) => { const b = e.target.closest("button"); if (!b) return; cat = b.dataset.v; drawCats(); load(true); };
  catBox.addEventListener("click", pickCat); subBox.addEventListener("click", pickCat);
  form.addEventListener("submit", (e) => { e.preventDefault(); q = form.q.value.trim(); load(true); });
  root.querySelectorAll("[data-mm-ex]").forEach((b) => b.addEventListener("click", () => { form.q.value = q = b.textContent; load(true); }));
  more.addEventListener("click", () => load(false));
  fetch("/api/admin/models", { credentials: "same-origin" }).then((r) => { if (r.ok) { boss = true; grid.querySelectorAll(".mm-card").forEach(addHide); } }).catch(() => {});
  function addHide(li) { if (!boss || li.querySelector(".mm-hide")) return; const h = d.createElement("button"); h.type = "button"; h.className = "mm-hide"; h.textContent = "숨기기 (관리자)";
    h.addEventListener("click", async () => { if (!confirm("이 모델을 몰에서 숨길까요?")) return; const r = await fetch("/api/admin/models", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ uid: li.dataset.uid, hide: true }) }); if (r.ok) li.remove(); }); li.appendChild(h); }
  async function load(reset) {
    if (busy) return; busy = true; if (reset) { next = 0; grid.replaceChildren(); shown.clear(); } more.hidden = true; msg.hidden = false; msg.textContent = "모델을 불러오는 중…"; hint.hidden = true;
    const u = new URLSearchParams({ page: next }); if (q) u.set("q", q); if (cat) u.set("cat", cat);
    if (reset) try { const v = new URLSearchParams(); if (q) v.set("q", q); if (cat) v.set("cat", cat); history.replaceState(null, "", location.pathname + (v.toString() ? "?" + v : "") + "#mm"); } catch (e) {}
    const j = await fetch("/api/models?" + u).then((r) => r.json()).catch(() => null); busy = false;
    if (j && j.cats && !CATS) { CATS = j.cats; drawCats(); }
    if (!j || !j.ok) { msg.textContent = "모델을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요."; return; }
    if (j.q && reset) { hint.hidden = false; hint.textContent = `'${q}' → '${j.q}' 로 찾았어요`; }
    for (const m of j.items) { if (shown.has(m.id)) continue; shown.add(m.id); grid.appendChild(card(m)); }
    msg.hidden = grid.children.length > 0;
    if (!grid.children.length) msg.textContent = j.noWord ? "그 낱말은 아직 모르는 말이에요. 비슷한 다른 말이나 영어로 찾아 보세요. (예: 공룡, 화분, 휴대폰 거치대)" : "조건에 맞는 모델이 없어요. 다른 말로 찾아 보세요.";
    next = j.next; more.hidden = next == null;
  }
  function card(m) {
    const li = d.createElement("li"); li.className = "mm-card"; li.dataset.uid = m.id;
    const a = d.createElement("a"); a.className = "mm-open"; a.href = m.page;
    const img = d.createElement("img"); img.src = m.img; img.alt = (m.ko || m.name) + " 3D 모델"; img.loading = "lazy"; img.width = 400; img.height = 300; img.referrerPolicy = "no-referrer";
    const body = d.createElement("div"); body.className = "mm-card__b";
    const n = d.createElement("span"); n.className = "mm-card__n"; n.textContent = m.ko || m.name;
    const en = d.createElement("span"); en.className = "mm-card__m"; en.textContent = m.ko ? m.name : "";
    const by = d.createElement("span"); by.className = "mm-card__m"; by.textContent = "작가 " + m.by + " · " + SRC[m.src];
    const lic = d.createElement("span"); lic.className = "mm-lic"; lic.textContent = m.licKo;
    body.append(n); if (m.ko) body.append(en); body.append(by, lic); a.append(img, body); li.appendChild(a); addHide(li); return li;
  }
  load(true);
})();

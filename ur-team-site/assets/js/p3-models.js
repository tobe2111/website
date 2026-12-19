// 3D 모델 출력 몰: /api/models (출력물 판매가 허락된 공개 모델만) → 카드 → 미리보기 창 → 견적 문의서
(() => {
  const d = document, root = d.querySelector("[data-mm]"); if (!root) return;
  const grid = root.querySelector("[data-mm-grid]"), msg = root.querySelector("[data-mm-msg]"), more = root.querySelector("[data-mm-more]");
  const CATS = [["", "전체"], ["figure", "피규어"], ["animal", "동물"], ["decor", "인테리어 장식"], ["vase", "화분 · 화병"], ["home", "생활 · 수납"], ["toy", "장난감"], ["statue", "조각상 · 문화재"], ["arch", "건축 모형"], ["vehicle", "탈것 모형"], ["edu", "교육 · 과학"], ["wear", "코스프레 · 패션"], ["tool", "공구 · 거치대"]];
  const SRC = { sf: "Sketchfab", tv: "Thingiverse" };
  let q = "", cat = "", next = 0, busy = false, boss = false; const shown = new Set();
  const catBox = root.querySelector("[data-mm-cats]");
  for (const [v, t] of CATS) { const b = d.createElement("button"); b.type = "button"; b.textContent = t; b.dataset.v = v; b.setAttribute("aria-pressed", v === cat ? "true" : "false"); catBox.appendChild(b); }
  catBox.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; cat = b.dataset.v; catBox.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === b ? "true" : "false")); load(true); });
  root.querySelector("[data-mm-f]").addEventListener("submit", (e) => { e.preventDefault(); q = e.target.q.value.trim(); load(true); });
  more.addEventListener("click", () => load(false));
  fetch("/api/admin/models", { credentials: "same-origin" }).then((r) => { if (r.ok) { boss = true; grid.querySelectorAll(".mm-card").forEach(addHide); } }).catch(() => {});
  function addHide(li) { if (!boss || li.querySelector(".mm-hide")) return; const h = d.createElement("button"); h.type = "button"; h.className = "mm-hide"; h.textContent = "숨기기 (관리자)";
    h.addEventListener("click", async () => { if (!confirm("이 모델을 몰에서 숨길까요?")) return; const r = await fetch("/api/admin/models", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ uid: li.dataset.uid, hide: true }) }); if (r.ok) li.remove(); }); li.appendChild(h); }
  async function load(reset) {
    if (busy) return; busy = true; if (reset) { next = 0; grid.innerHTML = ""; shown.clear(); } more.hidden = true; msg.hidden = false; msg.textContent = "모델을 불러오는 중…";
    const u = new URLSearchParams({ page: next }); if (q) u.set("q", q); if (cat) u.set("cat", cat);
    const j = await fetch("/api/models?" + u).then((r) => r.json()).catch(() => null); busy = false;
    if (!j || !j.ok) { msg.textContent = "모델을 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요."; return; }
    for (const m of j.items) { if (shown.has(m.id)) continue; shown.add(m.id); grid.appendChild(card(m)); }
    msg.hidden = grid.children.length > 0; if (!grid.children.length) msg.textContent = "조건에 맞는 모델이 없어요. 다른 말(영어)로 찾아 보세요.";
    next = j.next; more.hidden = next == null;
  }
  function card(m) {
    const li = d.createElement("li"); li.className = "mm-card"; li.dataset.uid = m.id;
    const b = d.createElement("button"); b.type = "button"; b.className = "mm-open"; b.setAttribute("aria-label", m.name + " 미리보기");
    const img = d.createElement("img"); img.src = m.img; img.alt = ""; img.loading = "lazy"; img.width = 400; img.height = 300; img.referrerPolicy = "no-referrer";
    const body = d.createElement("div"); body.className = "mm-card__b";
    const n = d.createElement("span"); n.className = "mm-card__n"; n.textContent = m.name;
    const by = d.createElement("span"); by.className = "mm-card__m"; by.textContent = "작가 " + m.by + " · " + SRC[m.src];
    const lic = d.createElement("span"); lic.className = "mm-lic"; lic.textContent = m.licKo;
    body.append(n, by, lic); b.append(img, body); li.appendChild(b); b.addEventListener("click", () => open(m)); addHide(li); return li;
  }
  let dlg;
  function open(m) {
    if (!dlg) { dlg = d.createElement("dialog"); dlg.className = "mm-dlg"; dlg.innerHTML = '<button type="button" class="mm-dlg__x" aria-label="닫기">×</button><div class="mm-dlg__f"></div><div class="mm-dlg__b"><h2 class="h3" data-t></h2><p class="mm-card__m" data-by></p><div class="mm-dlg__btns"><a class="btn btn--blue" data-go href="/3d-printing/#quote">이 모델로 출력 견적 받기</a><a class="btn btn--ghost" data-src target="_blank" rel="noopener">원래 페이지에서 보기</a></div><p class="mm-note">원하는 크기(cm) · 색 · 수량은 다음 문의서에 적어 주세요. 출력물을 판매해도 되는 라이선스인지 한 번 더 확인한 뒤 견적을 드립니다.</p></div>';
      dlg.querySelector(".mm-dlg__x").addEventListener("click", () => dlg.close()); dlg.addEventListener("close", () => { dlg.querySelector(".mm-dlg__f").innerHTML = ""; }); d.body.appendChild(dlg); }
    const src = m.url, box = dlg.querySelector(".mm-dlg__f");
    if (m.src === "sf") { const f = d.createElement("iframe"); f.title = m.name + " 3D 미리보기"; f.allow = "autoplay; fullscreen; xr-spatial-tracking"; f.src = "https://sketchfab.com/models/" + m.uid + "/embed?autostart=1&ui_hint=0&ui_infos=0&ui_watermark_link=0"; box.appendChild(f); }
    else { const im = d.createElement("img"); im.src = m.img; im.alt = m.name; im.referrerPolicy = "no-referrer"; im.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:contain"; box.appendChild(im); }
    dlg.querySelector("[data-t]").textContent = m.name;
    const by = dlg.querySelector("[data-by]"); by.textContent = ""; const a = d.createElement("a"); a.href = m.byUrl || m.url; a.target = "_blank"; a.rel = "noopener"; a.textContent = m.by; by.append("작가 ", a, " · " + m.licKo);
    dlg.querySelector("[data-src]").href = src; dlg.querySelector("[data-src]").textContent = SRC[m.src] + " 에서 보기";
    dlg.querySelector("[data-go]").dataset.prefill = `[모델 출력 몰] ${m.name} (작가 ${m.by}, ${SRC[m.src]}, ${m.licKo}) ${src}`;
    dlg.showModal();
  }
  load(true);
})();

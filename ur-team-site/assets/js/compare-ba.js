// 스케치 ↔ 실물 비교([data-ba]): 그림 어디를 누르거나 밀어도 나뉘는 자리가 따라온다. 키보드는 안쪽 range 가 맡는다.
// 브라우저 기본 슬라이더는 기기에 따라 동그란 손잡이를 정확히 잡아야만 움직여서 직접 받는다(2026-12-29).
// 예시 고르기([data-ba-tab])는 같은 칸에서 사진 → 3D 모델 예시로 바꿔 보여 준다. 저절로 넘어가지 않는다.
(() => {
  const d = document;
  d.querySelectorAll("[data-ba]").forEach((ba) => {
    const r = ba.querySelector("input[type=range]"); if (!r) return;
    let own = +r.value, down = null;
    const cut = (v) => ba.style.setProperty("--cut", v + "%");
    const at = (e) => { const b = ba.getBoundingClientRect(); own = Math.round(Math.max(2, Math.min(98, (e.clientX - b.left) / b.width * 100))); r.value = own; cut(own); };
    ba.classList.add("is-js");
    ba.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      down = { id: e.pointerId, x: e.clientX, mv: e.pointerType === "mouse" };
      if (down.mv) { e.preventDefault(); try { ba.setPointerCapture(e.pointerId); } catch {} ba.classList.add("is-drag"); at(e); }
    });
    ba.addEventListener("pointermove", (e) => {
      if (!down || e.pointerId !== down.id) return;
      // 손가락은 옆으로 6px 넘게 움직였을 때부터. 위아래로 넘기는 손길에는 움직이지 않는다
      if (!down.mv && Math.abs(e.clientX - down.x) > 6) { down.mv = true; ba.classList.add("is-drag"); try { ba.setPointerCapture(e.pointerId); } catch {} }
      if (down.mv) at(e);
    });
    const end = (e) => { if (!down || e.pointerId !== down.id) return; if (e.type === "pointerup" && !down.mv) at(e); down = null; ba.classList.remove("is-drag"); };
    ["pointerup", "pointercancel"].forEach((n) => ba.addEventListener(n, end));
    r.addEventListener("input", () => { own = +r.value; cut(own); });
    // 첫 화면 두 갈래(파일 · 사진)에 손을 올리면 그쪽 그림이 넓어진다
    d.querySelectorAll("[data-pqh-side]").forEach((o) => {
      const on = () => cut(o.dataset.pqhSide === "real" ? 24 : 70), off = () => cut(own);
      o.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") on(); });
      o.addEventListener("pointerleave", off); o.addEventListener("focusin", on); o.addEventListener("focusout", off);
    });
  });
  d.querySelectorAll("[data-ba-tabs]").forEach((box) => {
    const tabs = [...box.querySelectorAll("[data-ba-tab]")], items = [...box.querySelectorAll("[data-ba-item]")];
    tabs.forEach((t) => t.addEventListener("click", () => {
      tabs.forEach((o) => { o.classList.toggle("is-on", o === t); o.setAttribute("aria-pressed", String(o === t)); });
      items.forEach((i) => { i.hidden = i.dataset.baItem !== t.dataset.baTab; });
      box.querySelectorAll("[data-ba-note]").forEach((n) => { n.hidden = (n.dataset.baNote === "0") !== (t.dataset.baTab === "0"); });
    }));
  });
})();

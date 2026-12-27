// 3D프린팅 첫 화면: '파일 올리기'는 아래 견적 도구(p3-tools.js)로, '사진 보내기'는 문의서로 이어 준다.
// 파일 고르기는 label[for=pq-file] 이 도구의 input 을 바로 연다. 여기서는 끌어 놓기 · 사진 붙이기 · 스크롤 · 비교 그림만 맡는다.
(() => {
  const d = document, drop = d.querySelector("[data-pqh-drop]"), pick = d.getElementById("pq-file");
  if (!drop || !pick) return;
  const tool = d.getElementById("compare"), reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // 3D 보기 · 견적 칸은 파일을 고른 뒤에만 보인다. 도구(p3-tools.js)가 파일을 그리기 전에 먼저 보이게 문서 단계에서 받는다
  const show = () => { if (tool && !tool.classList.contains("is-on")) { tool.classList.add("is-on"); dispatchEvent(new Event("resize")); } };
  d.addEventListener("change", (e) => { if (e.target === pick && pick.files && pick.files.length) show(); }, true);
  const go = () => { if (tool) setTimeout(() => tool.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }), 120); };
  const give = (files) => {
    if (!files || !files.length) return;
    try { const dt = new DataTransfer(); [...files].forEach((f) => dt.items.add(f)); pick.files = dt.files; }
    catch { return; }
    pick.dispatchEvent(new Event("change", { bubbles: true }));
  };
  pick.addEventListener("change", () => { if (pick.files && pick.files.length) { drop.classList.add("is-got"); go(); } });
  let n = 0;
  drop.addEventListener("dragenter", (e) => { e.preventDefault(); n++; drop.classList.add("is-over"); });
  drop.addEventListener("dragover", (e) => { e.preventDefault(); });
  drop.addEventListener("dragleave", () => { if (--n <= 0) { n = 0; drop.classList.remove("is-over"); } });
  drop.addEventListener("drop", (e) => { e.preventDefault(); n = 0; drop.classList.remove("is-over"); const fs = e.dataTransfer && e.dataTransfer.files; if (!fs || !fs.length) return;
    // 사진을 끌어다 놓으면 문의서로, 3D 파일이면 견적 도구로
    if (photo && /^image\/(png|jpeg|webp)$/.test(fs[0].type)) photo(fs[0]); else give(fs); });

  // 사진 보내기: 사진을 고르면 문의서에 붙이고 그 자리로 데려간다. 사진 고르기를 닫으면 그대로 둔다
  const ph = d.querySelector("[data-pqh-photo]"), form = d.getElementById("form"), att = form && form.elements.attachment;
  let photo = null;
  if (ph && att && window.DataTransfer) {
    const img = Object.assign(d.createElement("input"), { type: "file", accept: "image/png,image/jpeg,image/webp,.pdf" });
    ph.addEventListener("click", (e) => { e.preventDefault(); img.value = ""; img.click(); });
    photo = (f) => {
      try { const dt = new DataTransfer(); dt.items.add(f); att.files = dt.files; } catch { location.hash = "quote"; return; }
      att.dispatchEvent(new Event("change", { bubbles: true }));
      const m = form.querySelector('input[value="모델링부터"]'); if (m) m.checked = true;
      form.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
      const x = form.querySelector("[data-draft]"); if (x) setTimeout(() => x.focus({ preventScroll: true }), reduce ? 0 : 700);
    };
    img.addEventListener("change", () => { if (img.files.length) photo(img.files[0]); });
  }
  // 스케치 ↔ 실물
  const ba = d.querySelector("[data-pqh-ba]"), r = ba && ba.querySelector("[data-pqh-range]");
  if (r) {
    let own = 46;
    const cut = (v) => ba.style.setProperty("--cut", v + "%");
    r.addEventListener("input", () => { own = +r.value; cut(own); });
    r.addEventListener("pointerdown", () => ba.classList.add("is-drag"));
    ["pointerup", "pointercancel", "blur"].forEach((n) => r.addEventListener(n, () => ba.classList.remove("is-drag")));
    d.querySelectorAll("[data-pqh-side]").forEach((o) => {
      const on = () => cut(o.dataset.pqhSide === "real" ? 24 : 70), off = () => cut(own);
      o.addEventListener("pointerenter", (e) => { if (e.pointerType === "mouse") on(); });
      o.addEventListener("pointerleave", off); o.addEventListener("focusin", on); o.addEventListener("focusout", off);
    });
  }
  // 휴대폰: 두 단추가 보이는 동안에는 아래 고정 띠를 내려 둔다
  const bar = d.querySelector(".rf-mbar"), ops = d.querySelector(".pqh__ops");
  if (bar && ops && "IntersectionObserver" in window) new IntersectionObserver((es) => bar.classList.toggle("is-top", es[es.length - 1].isIntersecting || es[es.length - 1].boundingClientRect.top > 0)).observe(ops);
})();

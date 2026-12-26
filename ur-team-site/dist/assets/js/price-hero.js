// 가격 비교 페이지 첫 화면: 큰 업로드 칸을 아래 견적 도구(p3-tools.js)에 이어 준다.
// 파일 고르기는 label[for=pq-file] 이 도구의 input 을 바로 연다. 여기서는 끌어 놓기 · 수량 · 스크롤만 맡는다.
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
  drop.addEventListener("drop", (e) => { e.preventDefault(); n = 0; drop.classList.remove("is-over"); give(e.dataTransfer && e.dataTransfer.files); });
  // 칸의 빈 곳을 눌러도 파일 고르기가 열리게 (단추 · 수량 칸은 제외)
  drop.addEventListener("click", (e) => { if (e.target.closest("label, input, a, button")) return; pick.click(); });
  // 수량은 아래 견적 비교의 수량과 같게
  const q = d.querySelector("[data-pqh-qty]"), cq = d.querySelector("[data-cmp-qty]");
  if (q && cq) {
    q.addEventListener("input", () => { cq.value = q.value; cq.dispatchEvent(new Event("input", { bubbles: true })); });
    cq.addEventListener("input", () => { if (cq.value !== q.value) q.value = cq.value; });
  }
})();

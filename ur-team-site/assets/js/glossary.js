// 용어 사전(/glossary/) 찾기 칸: 용어와 뜻에 적은 말이 든 것만 남긴다
(() => {
  const q = document.getElementById("glq"), n = document.getElementById("glN");
  if (!q) return;
  const squash = (s) => s.replace(/\s+/g, "").toLowerCase();
  const lists = [...document.querySelectorAll("dl.gloss")].map((dl) => ({
    dl, head: dl.previousElementSibling, items: [...dl.children].map((el) => ({ el, name: squash(el.querySelector("dt").textContent), text: squash(el.textContent) })),
  }));
  const nav = document.querySelector(".gloss-nav");
  const draw = () => {
    const w = squash(q.value.trim());
    // 이름에 든 것이 있으면 그것만, 없으면 뜻까지 찾는다
    const byName = w && lists.some((l) => l.items.some((i) => i.name.includes(w)));
    let c = 0;
    lists.forEach((l) => {
      let k = 0;
      l.items.forEach((i) => { const ok = !w || (byName ? i.name : i.text).includes(w); i.el.hidden = !ok; if (ok) k++; });
      l.dl.hidden = l.head.hidden = !k; c += k;
    });
    nav.hidden = !!w;
    n.textContent = !w ? "" : c ? `${c}개를 찾았어요` : "찾는 말이 없어요. 다른 말로 찾아보세요.";
  };
  q.addEventListener("input", draw);
  if (q.value) draw();
})();

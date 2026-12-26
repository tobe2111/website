// 모델 페이지 '공유하기': 휴대폰은 공유 창(카카오톡 · 문자 등), 안 되면 주소 복사
(() => {
  document.querySelectorAll("[data-mm-share]").forEach((b) => b.addEventListener("click", async () => {
    const u = location.origin + location.pathname, t = document.title.split(" | ")[0];
    try { if (navigator.share) { await navigator.share({ title: t, url: u }); return; } } catch (e) { if (e && e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(u); b.textContent = "주소를 복사했어요"; setTimeout(() => { b.textContent = "공유하기"; }, 2500); } catch (e) { prompt("이 주소를 복사해 보내 주세요", u); }
  }));
})();

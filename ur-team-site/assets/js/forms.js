// 계약서 양식 페이지(/forms/) — 목록은 /api/forms 에서 받아 그린다(드라이브에 양식을 넣으면 하루 안에 여기에도 뜬다).
(() => {
  const root = document.querySelector("[data-forms]");
  if (!root) return;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const CATS = [
    ["임대차", ["임대차", "전세", "임대", "리스", "렌탈", "전대"]],
    ["근로 · 고용", ["근로", "고용", "파견", "프리랜서", "연봉", "촉탁"]],
    ["매매 · 공급", ["매매", "공급", "납품", "판매", "구매", "거래"]],
    ["용역 · 위탁", ["용역", "위탁", "대행", "컨설팅", "도급", "위임"]],
    ["동업 · 투자", ["동업", "투자", "합작", "주식", "출자"]],
    ["공사 · 하도급", ["공사", "하도급", "하청", "시공", "감리"]],
    ["가맹 · 대리점", ["가맹", "프랜차이즈", "대리점", "총판", "딜러", "판매점"]],
    ["지식재산", ["특허", "저작", "기술", "라이선스", "상표", "초상권", "판권"]],
    ["양도 · 합병", ["양도", "양수", "합병", "인수", "승계"]],
    ["금전 · 담보", ["금전", "대차", "저당", "질권", "보증", "담보", "채권"]],
    ["각서 · 합의", ["각서", "합의", "확약", "약정", "화해", "비밀"]],
    ["통지 · 기타", ["통지", "최고", "해지", "해제", "정관", "작성방법"]],
  ];
  const EXT = { hwp: "한글", hwpx: "한글", doc: "워드", docx: "워드", xls: "엑셀", xlsx: "엑셀", pdf: "PDF" };
  const kb = (n) => (n >= 1024 * 1024 ? (n / 1048576).toFixed(1) + "MB" : Math.max(1, Math.round(n / 1024)) + "KB");
  const nice = (s) => s.replace(/([가-힣A-Za-z)])(\d{1,2})$/, "$1 ($2)");
  let items = [], cat = -1;

  function drawCats() {
    const has = CATS.map(([, w]) => items.filter((it) => w.some((x) => it.name.includes(x))).length);
    $("fmCats").innerHTML = `<button type="button" data-c="-1" aria-pressed="${cat === -1}">전체</button>` +
      CATS.map(([n], i) => (has[i] ? `<button type="button" data-c="${i}" aria-pressed="${cat === i}">${esc(n)} <small>${has[i]}</small></button>` : "")).join("");
  }
  function draw() {
    const q = $("fmq").value.trim().replace(/\s+/g, "");
    const words = cat >= 0 ? CATS[cat][1] : null;
    const rows = items.filter((it) => (!words || words.some((x) => it.name.includes(x))) && (!q || it.name.replace(/\s+/g, "").includes(q)));
    $("fmCount").textContent = items.length ? `양식 ${rows.length.toLocaleString()}개` + (rows.length !== items.length ? ` / 전체 ${items.length.toLocaleString()}개` : "") : "";
    $("fmList").innerHTML = rows.map((it) => `<li class="fm__row"><span class="fm__name">${esc(nice(it.name))}</span><span class="fm__dl">${it.files.map((f) =>
      `<a href="/api/forms/dl?id=${encodeURIComponent(f.id)}" download rel="nofollow" aria-label="${esc(it.name)} ${esc(EXT[f.ext] || f.ext)} 파일 받기">${esc(EXT[f.ext] || f.ext.toUpperCase())}${f.size ? ` <small>${kb(f.size)}</small>` : ""}</a>`).join("")}</span></li>`).join("");
    const note = $("fmNote");
    note.hidden = !!rows.length || !items.length;
    if (!rows.length && items.length) note.textContent = "찾는 양식이 없어요. 다른 단어로 찾아보시거나, 필요한 양식을 상담으로 말씀해 주세요.";
  }
  function fail(msg) { $("fmCount").textContent = ""; const n = $("fmNote"); n.hidden = false; n.textContent = msg; }

  $("fmCats").addEventListener("click", (e) => { const b = e.target.closest("button[data-c]"); if (!b) return; cat = +b.dataset.c; drawCats(); draw(); });
  $("fmq").addEventListener("input", () => { if ($("fmq").value.trim() && cat !== -1) { cat = -1; drawCats(); } draw(); });

  fetch("/api/forms", { headers: { accept: "application/json" } })
    .then((r) => r.json())
    .then((j) => {
      if (!j.ready) return fail("양식 목록을 준비하고 있습니다. 급하게 필요하시면 카카오톡 상담으로 말씀해 주세요.");
      const ORDER = { hwp: 0, hwpx: 0, doc: 1, docx: 1, xls: 2, xlsx: 2, pdf: 3 };
      items = (j.items || []).filter((it) => it && it.name && Array.isArray(it.files) && it.files.length)
        .map((it) => ({ name: it.name, files: it.files.slice().sort((a, b) => (ORDER[a.ext] ?? 9) - (ORDER[b.ext] ?? 9)) }));
      if (!items.length) return fail("양식 목록을 잠시 불러오지 못했습니다. 조금 뒤 새로 고쳐 주세요.");
      const want = new URLSearchParams(location.search).get("q");
      if (want) $("fmq").value = want.slice(0, 40);
      drawCats(); draw();
    })
    .catch(() => fail("양식 목록을 불러오지 못했습니다. 조금 뒤 새로 고쳐 주세요."));
})();

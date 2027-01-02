// 계약서 양식 페이지(/forms/) — 목록은 페이지에 미리 박혀 있고(검색엔진 · AI 용, tools/forms-snapshot.mjs),
// 파일은 사이트에 함께 올라가 있다(assets/files/forms/). 드라이브 다리(FORMS_URL)를 켜 두면 열릴 때
// /api/forms 의 실시간 목록으로 다시 그려, 사이트에 아직 없는 새 양식은 다리를 거쳐 내려준다.
// 분류 표(CATS)는 tools/forms-snapshot.mjs 와 같아야 한다.
(() => {
  const root = document.querySelector("[data-forms]");
  if (!root) return;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const CATS = [
    ["근로 · 고용", ["근로", "고용", "파견", "프리랜서", "연봉", "촉탁", "아르바이트", "영업사원", "선수입단"]],
    ["임대차 · 전세", ["임대차", "전세", "임대", "리스", "렌탈", "전대", "대여", "사용대차", "지입", "대부"]],
    ["분양 · 부동산", ["분양", "부동산", "토지", "지상권", "공유물", "교환", "입주", "농업", "농작물"]],
    ["공사 · 하도급", ["공사", "하도급", "하청", "시공", "감리", "설계", "철거", "도장", "인테리어", "하자"]],
    ["가맹 · 대리점 · 지사", ["가맹", "프랜차이즈", "대리점", "총판", "딜러", "판매점", "리셀러", "지점", "지사", "지정점"]],
    ["특허 · 저작권 · 기술", ["특허", "저작", "기술", "라이선스", "상표", "초상권", "판권", "출판", "디자인", "컨텐츠", "콘텐츠", "지적재산", "노하우", "영화화", "극본"]],
    ["동업 · 투자 · 주식", ["동업", "투자", "합작", "주식", "출자", "공동사업", "스톡옵션", "정관", "익명조합", "수익분배", "자금지원"]],
    ["양도 · 합병 · 인수", ["양도", "양수", "합병", "인수", "승계", "M&A", "MnA"]],
    ["금전 · 담보 · 보증", ["금전", "대차", "저당", "질권", "보증", "담보", "채권", "채무", "변제", "증여", "상계"]],
    ["제휴 · 광고 · 마케팅", ["제휴", "광고", "마케터", "마케팅", "협력", "협약", "mou", "MOU", "입점", "에이전트", "후원", "매니지먼트", "매니저", "전속", "방송"]],
    ["매매 · 공급 · 제조", ["매매", "공급", "납품", "구매", "거래", "OEM", "제조", "제작", "주문", "판매", "가공", "금형", "설치"]],
    ["용역 · 위탁 · 대행", ["용역", "위탁", "대행", "컨설팅", "도급", "위임", "경영", "자문", "위촉", "관리", "운영", "유지", "보수", "수리", "정비", "개발", "구축", "운송", "통관", "보관", "청소", "세차", "이사", "여행", "예식", "공연", "중개", "정보제공", "자료제공", "서비스", "업무", "사용계약"]],
    ["각서 · 합의 · 통지", ["각서", "합의", "확약", "약정", "화해", "비밀", "통지", "최고", "해지", "해제", "서약", "청구", "작성방법", "결혼", "부부", "계획서"]],
  ];
  const OTHER = "그 밖의 계약서 · 서식";
  const catOf = (name) => { const i = CATS.findIndex(([, w]) => w.some((x) => name.includes(x))); return i < 0 ? CATS.length : i; };
  const EXT = { hwp: "한글", hwpx: "한글", doc: "워드", docx: "워드", xls: "엑셀", xlsx: "엑셀", pdf: "PDF" };
  const ORDER = { hwp: 0, hwpx: 0, doc: 1, docx: 1, xls: 2, xlsx: 2, pdf: 3 };
  const kb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + "MB" : Math.max(1, Math.round(n / 1024)) + "KB");
  const nice = (s) => s.replace(/([가-힣A-Za-z)])(\d{1,2})$/, "$1 ($2)");
  const squash = (s) => s.replace(/\s+/g, "").toLowerCase();

  // 페이지에 박혀 있는 목록을 그대로 읽어 시작한다 — 실시간 목록이 안 와도 검색 · 분류가 된다
  let items = [...root.querySelectorAll(".fm__row[data-n]")].map((li) => ({
    name: li.dataset.n,
    files: [...li.querySelectorAll("a[data-ext]")].map((a) => ({ id: a.dataset.id, ext: a.dataset.ext, size: +a.dataset.size || 0, href: a.getAttribute("href") })),
  }));
  const ESIGN = "https://homepage.ur-team.com/esign/start?form="; // tools/forms-snapshot.mjs 와 같아야 한다
  const es = {}; // 양식 이름 → 전자계약 서식 아이디 (페이지에 박힌 목록에서 읽는다)
  root.querySelectorAll(".fm__row[data-n][data-es]").forEach((li) => { es[li.dataset.n] = li.dataset.es; });
  const local = {}; // 사이트에 함께 올린 파일 (드라이브 ID → 주소)
  items.forEach((it) => it.files.forEach((f) => { if (f.id && f.href) local[f.id] = f.href; }));
  const saveAs = (name, ext) => name.replace(/[\\/:*?"<>|]+/g, " ").trim() + "." + ext;
  let cat = -1;
  const opened = new Set(); // 손님이 편 분류

  const row = (it) => `<li class="fm__row" data-n="${esc(it.name)}"${es[it.name] ? ` data-es="${esc(es[it.name])}"` : ""}><span class="fm__name">${esc(nice(it.name))}</span><span class="fm__dl">${it.files.map((f) =>
    `<a href="${esc(local[f.id] || "/api/forms/dl?id=" + encodeURIComponent(f.id))}" rel="nofollow" download="${esc(saveAs(it.name, f.ext))}" data-id="${esc(f.id)}" data-ext="${esc(f.ext)}" data-size="${f.size}" aria-label="${esc(it.name)} ${esc(EXT[f.ext] || f.ext)} 파일 받기">${esc(EXT[f.ext] || String(f.ext).toUpperCase())}${f.size ? ` <small>${kb(f.size)}</small>` : ""}</a>`).join("")}${es[it.name] ? `<a class="fm__es" href="${ESIGN}${esc(es[it.name])}" rel="nofollow" aria-label="${esc(it.name)} 전자계약으로 보내기">전자계약</a>` : ""}</span></li>`;

  function drawCats() {
    const n = CATS.map(() => 0).concat(0);
    items.forEach((it) => n[catOf(it.name)]++);
    $("fmCats").innerHTML = `<button type="button" data-c="-1" aria-pressed="${cat === -1}">전체 <small>${items.length}</small></button>` +
      CATS.concat([[OTHER]]).map(([name], i) => (n[i] ? `<button type="button" data-c="${i}" aria-pressed="${cat === i}">${esc(name)} <small>${n[i]}</small></button>` : "")).join("");
  }
  function draw() {
    const q = squash($("fmq").value.trim());
    const groups = CATS.concat([[OTHER]]).map(([name]) => ({ name, rows: [] }));
    let shown = 0;
    items.forEach((it) => {
      const c = catOf(it.name);
      if ((cat === -1 || cat === c) && (!q || squash(it.name).includes(q))) { groups[c].rows.push(it); shown++; }
    });
    $("fmList").innerHTML = groups.map((g, i) => (g.rows.length ? `<section class="fm__grp" id="cat-${i + 1}"><h2 class="fm__h">${esc(g.name)} 양식 <small>${g.rows.length}종</small></h2><ul class="fm__list">${g.rows.map(row).join("")}</ul></section>` : "")).join("");
    // 휴대폰에서는 분류마다 5개만 먼저 보이고 단추로 마저 편다 (고르거나 찾는 중이면 모두 보인다). 접는 모양은 site.css
    if (cat === -1 && !q) $("fmList").querySelectorAll(".fm__grp").forEach((g) => {
      const n = g.querySelectorAll(".fm__row").length;
      if (n <= 7 || opened.has(g.id)) return;
      g.classList.add("is-fold");
      g.insertAdjacentHTML("beforeend", `<button type="button" class="fm__open">${n}종 모두 보기</button>`);
    });
    $("fmCount").textContent = shown === items.length ? `양식 ${items.length.toLocaleString()}종` : `${shown.toLocaleString()}종 / 전체 ${items.length.toLocaleString()}종`;
    const note = $("fmNote");
    note.hidden = shown > 0;
    if (!shown) note.textContent = "찾는 양식이 없어요. 다른 단어로 찾아보시거나, 필요한 양식을 카카오톡 상담으로 말씀해 주세요.";
  }

  $("fmCats").addEventListener("click", (e) => { const b = e.target.closest("button[data-c]"); if (!b) return; cat = +b.dataset.c; drawCats(); draw(); });
  $("fmList").addEventListener("click", (e) => {
    const b = e.target.closest(".fm__open"); if (!b) return;
    const g = b.closest(".fm__grp"); opened.add(g.id); g.classList.remove("is-fold"); b.remove();
    g.querySelector(".fm__row:nth-child(6) a")?.focus({ preventScroll: true });
  });
  $("fmq").addEventListener("input", () => { if ($("fmq").value.trim() && cat !== -1) { cat = -1; drawCats(); } draw(); });
  const want = new URLSearchParams(location.search).get("q");
  if (want) $("fmq").value = want.slice(0, 40);
  drawCats(); draw();

  fetch("/api/forms", { headers: { accept: "application/json" } })
    .then((r) => r.json())
    .then((j) => {
      const live = (j && j.ready && Array.isArray(j.items) ? j.items : []).filter((it) => it && it.name && Array.isArray(it.files) && it.files.length)
        .map((it) => ({ name: it.name, files: it.files.slice().sort((a, b) => (ORDER[a.ext] ?? 9) - (ORDER[b.ext] ?? 9)) }));
      if (!live.length) return; // 실시간 목록이 아직 없으면 박혀 있는 목록 그대로
      items = live;
      document.querySelectorAll("[data-fm-total]").forEach((el) => { el.textContent = live.length.toLocaleString(); });
      drawCats(); draw();
    })
    .catch(() => {});
})();

// 계약서 양식 목록을 페이지 안에 미리 박아 넣는다 — 검색엔진 · AI 가 양식 이름을 읽게 하려고.
//
//   node ur-team-site/tools/forms-snapshot.mjs              data/forms.json → src/partials/forms-list.html
//   node ur-team-site/tools/forms-snapshot.mjs 받은파일.json   그 파일을 data/forms.json 으로 바꿔 넣고 위와 같이
//
// data/forms.json 은 Apps Script 다리가 드라이브에 만든 'urteam-forms-index.json' 을 그대로 옮긴 것이다.
// 양식을 많이 더하거나 빼면 그 파일을 새로 받아 이 도구를 돌리고 올린다. (페이지는 열릴 때 실시간 목록으로도 고쳐 그린다.)
// 파일은 assets/files/forms/<드라이브 파일 ID>.<확장자> 로 사이트에 함께 올라간다(내려받을 때 이름은 '양식이름.hwp').
// 분류 표(CATS)는 assets/js/forms.js 와 같아야 한다 — 한쪽을 고치면 다른 쪽도 고친다.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA = join(ROOT, "data", "forms.json");
if (process.argv[2]) writeFileSync(DATA, readFileSync(process.argv[2], "utf8"));

export const CATS = [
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
export const catOf = (name) => { const i = CATS.findIndex(([, w]) => w.some((x) => name.includes(x))); return i < 0 ? CATS.length : i; };
const OTHER = "그 밖의 계약서 · 서식";
const EXT = { hwp: "한글", hwpx: "한글", doc: "워드", docx: "워드", xls: "엑셀", xlsx: "엑셀", pdf: "PDF" };
const ORDER = { hwp: 0, hwpx: 0, doc: 1, docx: 1, xls: 2, xlsx: 2, pdf: 3 };
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// 전자계약: 같은 양식을 유어팀 전자계약 서식으로 바꿔 둔 것(엔진 cloudflare/public/js/esign-forms/). 아이디는 양식 이름의 SHA-1 앞 10자리.
// 누르면 엔진의 /esign/start 가 로그인 · 가입을 거쳐 그 양식의 작성 화면으로 보낸다. assets/js/forms.js 의 ESIGN 과 같아야 한다.
export const ESIGN = "https://homepage.ur-team.com/esign/start?form=";
export const esignId = (name) => "f-" + createHash("sha1").update(name).digest("hex").slice(0, 10);
const fileName = (name, ext) => name.replace(/[\\/:*?"<>|]+/g, " ").trim() + "." + ext; // 받는 사람 컴퓨터에 저장될 이름
const nice = (s) => s.replace(/([가-힣A-Za-z)])(\d{1,2})$/, "$1 ($2)");
const kb = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + "MB" : Math.max(1, Math.round(n / 1024)) + "KB");

const data = JSON.parse(readFileSync(DATA, "utf8"));
const items = (data.items || []).filter((it) => it && it.name && it.files && it.files.length);
const groups = [...CATS.map(([n]) => ({ name: n, rows: [] })), { name: OTHER, rows: [] }];
for (const it of items) groups[catOf(it.name)].rows.push(it);
const count = items.length;

const row = (it) => `<li class="fm__row" data-n="${esc(it.name)}" data-es="${esignId(it.name)}"><span class="fm__name">${esc(nice(it.name))}</span><span class="fm__dl">${
  it.files.slice().sort((a, b) => (ORDER[a.ext] ?? 9) - (ORDER[b.ext] ?? 9)).map((f) =>
    `<a href="/assets/files/forms/${encodeURIComponent(f.id)}.${esc(f.ext)}" rel="nofollow" download="${esc(fileName(it.name, f.ext))}" data-id="${esc(f.id)}" data-ext="${esc(f.ext)}" data-size="${+f.size || 0}" aria-label="${esc(it.name)} ${esc(EXT[f.ext] || f.ext)} 파일 받기">${esc(EXT[f.ext] || f.ext.toUpperCase())}${f.size ? ` <small>${kb(f.size)}</small>` : ""}</a>`).join("")
}<a class="fm__es" href="${ESIGN}${esignId(it.name)}" rel="nofollow" aria-label="${esc(it.name)} 전자계약으로 보내기">전자계약</a></span></li>`;

const html = `<!-- 이 파일은 tools/forms-snapshot.mjs 가 data/forms.json 으로 만든다. 손으로 고치지 말 것. -->
<p class="fm__total">지금 받을 수 있는 양식 <b data-fm-total>${count.toLocaleString("en-US")}</b>종</p>
<div class="fm__groups" id="fmList">
${groups.map((g, i) => g.rows.length ? `<section class="fm__grp" id="cat-${i + 1}" data-c="${i < CATS.length ? i : -2}">
<h2 class="fm__h">${esc(g.name)} 양식 <small>${g.rows.length}종</small></h2>
<ul class="fm__list">${g.rows.map(row).join("")}</ul>
</section>` : "").join("\n")}
</div>
`;
writeFileSync(join(ROOT, "src", "partials", "forms-list.html"), html);
console.log(`양식 ${count}종 → src/partials/forms-list.html (${groups.filter((g) => g.rows.length).map((g) => `${g.name} ${g.rows.length}`).join(" · ")})`);

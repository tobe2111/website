// 쇼핑몰(shop.ur-team.com) 페이지 만들기 — build.mjs 가 마지막에 부른다.
//   재료: shop/catalog.json (tools/shop_import.py 가 비공개 dino-kits 에서 만든 것), site.json 의 회사 정보
//   결과: dist/shop/** (페이지) · dist/shop/catalog.json (화면 스크립트가 읽는 가벼운 목록)
//
// 주소: 손님은 shop.ur-team.com/… 으로 들어온다. 이 Pages 프로젝트의 _worker.js 가 그 주소를 받아
//   /shop/… 파일을 보여 주고, 페이지 안 링크의 /shop 머리를 떼어 준다(그래서 여기서는 링크를 /shop/… 으로 쓴다).
//   ur-team.com/shop/… 으로도 같은 화면이 뜬다(도메인 연결 전 미리 보기). 정식 주소(canonical)는 shop 주소.
// 가격 · 재고 · 판매 여부는 페이지에 박지 않는다 — 화면이 /api/shop/catalog 에서 받아 온다(관리자에서 바꾸면 바로 반영).
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { createHash } from "node:crypto";
import { essence } from "../tools/shop-changed.mjs";
import { REAL, NAME_FIX } from "./adeuk-real.mjs";
import { ONREAL } from "./ondeung-real.mjs";
// 받침판 크기 글: 숫자가 있으면 괄호 앞에 mm ("225.9 × 278.4 mm (2조각 …)"), 숫자가 없으면 mm 를 붙이지 않는다
const plMm = (t) => (!t ? "" : !/\d\s*×/.test(t) ? t : /\(/.test(t) ? t.replace(/\s*\(/, " mm (") : t + " mm");
// 2026-12-22 사장님: 쇼핑몰 손님 화면에 3D 프린팅 얘기를 쓰지 않는다. 상품표(catalog.json)의 제작 용어도 여기서 거른다
// 손님에게 필요 없는 제작 메모(도면 판 번호 · 계산 근거 · 부품 코드 · 등급)를 뺀다
// 사양표의 핀 줄: "21개 — A핀 …, B핀 … — 그 밖에 …" 를 종류마다 한 줄로 (글은 그대로, 줄만 나눈다)
const pinRows = (v) => { const [n, d, more] = v.split(" — "); return `<b class="axpin__n">${esc(n)}</b>` + [...d.split(/, (?=(?:작은 )?[A-Z](?:\([A-Z]\))?(?:핀|봉)[ (])/), more].filter(Boolean).map((x) => `<span class="axpin">${esc(x)}</span>`).join(""); };
// 숫자와 단위가 줄 끝에서 갈라지지 않게 (약 280 g, 566 mm, 5,000만 년 전)
const keep = (v) => v.replace(/약 (?=\d)/g, "약\u00a0").replace(/(\d) (?=(?:mm|cm|m|g)(?![a-z]))/g, "$1\u00a0").replace(/년 전/g, "년\u00a0전").replace(/만 년/g, "만\u00a0년").replace(/억 (?=\d)/g, "억\u00a0");
const realSay = (v) => v.replace(/^실제 성체 /, "다 자라면 ").replace(/^표본 (?=\d)/, "표본 기준 약 "); // 질문 답에 쓰는 말 (2026-12-28 사장님 확인)
const memo = (t) => String(t || "").replace(/\s*\([^)]*\brev[^)]*\)/g, "").replace(/레진 키 [A-Z]{2}-\d+, /g, "").replace(/\s*\((?:L등급[^)]*|통일 규격)\)/g, "").replace(/,\s*L등급/g, "").trim();
const plNote = (t) => String(t || "").replace(/밤부\s*/g, "").replace(/FDM\s*/g, "").replace(/\s*직접 출력/g, "").replace(/\(?채움\s*\d+\s*%\)?,?\s*/g, "").replace(/^2단, /, "2단 구성, ").replace(/,\s*$/, "").trim();
const noPrint = (t) => String(t || "").replace(/한 번에 뽑음/g, "한 번에 빚음").replace(/직접 뽑아/g, "하나씩 빚어").replace(/따로 뽑아/g, "따로 빚어");
const plOne = (p) => { const t = (p.plate || "") + " " + (p.plateNote || ""), m = t.match(/(\d)\s*조각/), n = m ? +m[1] : /두 조각|2단/.test(t) ? 2 : 1; return "학명 이름표가 새겨진 받침판 1개" + (n > 1 ? ` (${n}조각, 끼워 맞춤)` : ""); };
// 상품 구조화 데이터: 가격(offers) · 별점이 없으면 구글이 'Product' 를 오류로 본다(2026-12-12 Search Console 알림).
// 정적 페이지에는 가격이 없으니 Thing 으로 두고, 워커(shopLdFix)가 판매 중 가격이나 후기가 있을 때만 Product 로 바꾼다.
const LD_PROD = "Thing";
// 온등 상품 이름: 이름이 이미 "온등 …"으로 시작하면 브랜드 이름을 또 붙이지 않는다 ("온등 온등 물방울" 막기)
// 온등 상품 페이지의 '실제 유물 이야기' (자료: ondeung-real.mjs)
const onReal = (p) => { const R = ONREAL[p.slug]; if (!R) return "";
  return `<section class="axw axreal" id="real"><h2 class="axr">실제 유물 이야기</h2><p class="axreal__kind axr">${esc(R.ko)}</p>
<ul class="axreal__g${R.size ? " axreal__g--4" : ""}">${[["시대", R.when], ["있는 곳", R.where], ["지정", R.mark], ["크기", R.size]].filter((x) => x[1]).map(([k, v]) => `<li class="axtile axr"><p class="axtile__k">${k}</p><b>${esc(v)}</b></li>`).join("")}</ul>
<p class="axreal__fun axr">${esc(R.t)}</p><p class="axreal__note axr">온등은 유물의 모양과 무늬를 빛으로 옮긴 조명이고, 똑같이 만든 복제품은 아니에요. 참고 자료: <a href="${R.src[1]}" rel="noopener" target="_blank">${esc(R.src[0])}</a></p></section>`; };
const onName = (p) => (/^온등/.test(p.name) ? p.name : `온등 ${p.name}`);

export const SHOP = "https://shop.ur-team.com";

const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const BRAND = {
  adeuk: { ko: "아득", en: "ADEUK", line: "아득한 시간을 책상 위에", kind: "화석 골격 조립 키트" },
  ondeung: { ko: "온등", en: "ONDEUNG", line: "빛으로 읽는 우리 무늬", kind: "한국 무늬 조명" },
};
const ONDEUNG_SERIES = { S: ["온등 조명", "전구를 끼워 켜는 실내 조명"], H: ["유물 · 조각 등", "우리 유물과 건축을 빛으로 옮긴 조명 조각"] };
const ONDEUNG_CATS = ["기본", "비원통", "과감한 형태", "한국 전통", "대나무·기와", "청자·백자·전통 등", "고려청자", "분청·백자", "신라·선사", "백제", "서울·부산", "생활 전통", "투각", "문살"];
const cm = (mm) => (mm ? `${Math.round(mm / 10)} cm` : "");
// 아득 색상 7가지 — _worker.js 의 ADEUK_COLORS 와 이름 · 순서가 같아야 한다 (주문 option = 이름).
// hex = 화면 견본 · 3D 보기 색. note = 고를 때 보이는 한 줄. 추가 금액은 관리자에서 정한다(정하기 전에는 '준비 중').
export const ADEUK_COLORS = [
  { k: "w9600", n: "화이트", hex: "#ECEBE6", note: "갓 발굴한 뼈처럼 맑은 흰색." },
  { k: "natural", n: "내추럴 화이트", hex: "#E6DDCB", note: "은은하게 따뜻한 상아빛." },
  { k: "ivory", n: "상아 옐로", hex: "#E7D6A4", note: "세월이 내려앉은 오래된 뼈의 빛깔." },
  { k: "grey", n: "스톤 그레이", hex: "#8C8D8A", note: "돌이 된 화석, 차분한 회색." },
  { k: "black", n: "블랙", hex: "#2A2A2B", note: "흑요석처럼 깊은 검정. 진열장의 주인공." },
  { k: "clear", n: "투명", hex: "#D8E4EA", note: "빛이 통과하는 유리 같은 뼈. 안쪽 금속 핀이 은은하게 비쳐요." },
  { k: "fossil", n: "화석 브라운", hex: "#6E4B2F", note: "박물관 화석 그대로의 깊은 갈색.", mto: 1 },
];
// 3D 보기 모형 (사이트에 이미 있는 보기 전용 모형: 뼈 · 받침봉 · 받침판, 인쇄할 수 없는 낮은 정밀도). 없는 키트는 사진 + 크기 막대로 대신한다.
const A_MODEL = { QZ: "quetzal", AK: "ankylo", BQ: "brachiot", BR: "brachiotrear", CA: "carno", DN: "deino", DP: "diplo", GG: "gg", MM: "mammoth", SP: "spino", ST: "stego", TC: "trice", TR: "tr", TX: "trex", VR: "raptor" };
const PHONE_MM = 147; // 크기 비교용 휴대폰 (71.5 × 146.6 × 7.8 mm)

export function buildShop({ ROOT, DIST, site }) {
  const cat = JSON.parse(readFileSync(join(ROOT, "shop", "catalog.json"), "utf8"));
  const VIDEOS = JSON.parse(readFileSync(join(ROOT, "shop", "videos.json"), "utf8")); // 제품 영상의 올린 때와 길이
  for (const x of cat.ondeung || []) if (x.desc) x.desc = noPrint(x.desc);
  const LIFE = existsSync(join(ROOT, "shop", "lifestyle.json")) ? JSON.parse(readFileSync(join(ROOT, "shop", "lifestyle.json"), "utf8")) : {}; // 아득 생활 사진 (책상 · 선반에 둔 모습)
  const A = cat.adeuk, O = cat.ondeung;
  // 입점 브랜드(위탁판매) — shop/partners.json. 비어 있으면(기본) 아무 페이지도 늘지 않는다. 설명은 그 파일의 _설명.
  const PJ = existsSync(join(ROOT, "shop", "partners.json")) ? JSON.parse(readFileSync(join(ROOT, "shop", "partners.json"), "utf8")) : {};
  const PRATE = +PJ.rate > 0 ? +PJ.rate : 10, P_RESERVED = new Set(["adeuk", "ondeung", "cart", "order", "guide", "k", "card", "partners", "assets", "api", "admin"]);
  const PB = (Array.isArray(PJ.brands) ? PJ.brands : []).filter((b) => b && /^[a-z][a-z0-9]{1,19}$/.test(b.k) && !P_RESERVED.has(b.k) && b.name && (b.items || []).length);
  for (const b of PB) { BRAND[b.k] = { ko: b.name, en: b.en || b.k.toUpperCase(), line: b.line || "", kind: b.kind || "", partner: true }; for (const p of b.items) p.colors = p.colors || []; }
  for (const p of A) { p.colors = ADEUK_COLORS.map((c) => c.n); p.color = ADEUK_COLORS[0].n; } // 아득은 모든 키트가 같은 7색
  // 받침판에 세우는 방법 (2026-12-23 사장님 확인, 조립 자료 기준). foot: 발 핀, slot: 발을 홈에, rod: 봉으로만, four: 네 발 핀. 없는 키트(TC)는 확정 뒤에 넣는다
  const STAND = { AK: "four", ST: "four", TR: "foot", TX: "foot", BQ: "foot", BR: "foot", DN: "slot", MM: "slot", QZ: "slot", VR: "slot", CA: "rod", DP: "rod", GG: "rod", SP: "rod" };
  const RODS_USED = { DP: 2 }; // 받침봉 3개 중 1개는 여분
  const standOf = (p) => {
    const k = (p.sku.match(/^ADEUK-([A-Z]{2})/) || [])[1], n = `받침봉 ${RODS_USED[k] || p.rods}개`;
    return { four: "네 발을 핀으로 받침판에 고정", foot: `${n}와 발 핀으로 고정`, slot: `${n}로 세우고, 발은 받침판 홈에 맞춰 끼움`, rod: `${n}로 세움` }[STAND[k]] || [p.rods && n, "발과 받침판을 핀으로 고정"].filter(Boolean).join(", ");
  };
  for (const p of A) if (p.pins === 0) p.glue = "필요 없음 (접착제 없이 눌러 끼우는 방식)"; // 핀이 없는 키트 (벨로키랍토르)
  // 2026-12-27 사장님: 완성 크기 표시를 한 가지 꼴로 [길이, 폭, 높이] mm
  const KIT_SIZE = { AK: [340, 133, 146], BQ: [625, 204, 566], BR: [395, 229, 685], CA: [390, 107, 155], DN: [340, 99, 153], DP: [1136, 199, 216], GG: [630, 162, 229], QZ: [263, 138, 419], SP: [698, 230, 315], ST: [340, 116, 208], TR: [615, 301, 327], TX: [612, 184, 266], TC: [450, 172, 228], VR: [250, 55, 122], MM: [249, 106, 175],
    "AK-140": [476, 171, 197], "CA-140": [546, 154, 210], "GG-140": [882, 213, 313], "QZ-140": [368, 208, 581], "ST-140": [476, 168, 284], "TR-140": [860, 421, 450], "TX-140": [856, 264, 365], "TC-140": [630, 241, 319], "VR-140": [351, 73, 163] };
  const KIT_LEN = { TR: 610 }; // 짧은 길이(cm) 표시는 61 cm 그대로
  for (const p of A) { // 사장님이 고른 새 이름 · 실제 동물 자료 · 검색엔진용 제목
    // 완성 크기: 받침판까지 넣은 전체 (라이브 3D 파일에서 잰 값). 새 판이 나오면 KIT_SIZE 만 고친다
    const Z = KIT_SIZE[p.code + (p.big ? "-140" : "")]; if (!Z) throw new Error("KIT_SIZE 에 완성 크기가 없어요: " + p.slug);
    p.sizeNote = `길이 약 ${Z[0]} × 폭 ${Z[1]} × 높이 ${Z[2]} mm (받침판 포함)`; p.dims = [KIT_LEN[p.code + (p.big ? "-140" : "")] || Z[0], Z[1], Z[2]];
    if (NAME_FIX[p.code]) p.name = NAME_FIX[p.code] + (p.big ? " (140%)" : "");
    const R = REAL[p.code]; if (R) { p.real = R; if (!p.sci) p.sci = R.sci; }
    // 살았던 시대는 한국어로만: 영어로 적혀 온 것은 옮기고, 뒤의 (68–66 Ma) 같은 표기는 뺀다
    const EN = { "Late Cretaceous": "후기 백악기", "Early Cretaceous": "전기 백악기", "Late Jurassic": "후기 쥐라기", "Middle Jurassic": "중기 쥐라기", "Early Jurassic": "전기 쥐라기", "Late Triassic": "후기 트라이아스기", Pleistocene: "플라이스토세" };
    const en = Object.keys(EN).find((k) => (p.era || "").startsWith(k));
    if (en) p.era = EN[en] + (R && R.when ? ", " + R.when.replace(/^약 /, "") : "");
    // 비어 있으면 같은 페이지 '살던 때'(출처 있는 연대)를 옮긴다
    if (!p.era && R && R.when && R.ma) { const [o, y] = R.ma, per = o <= 100.5 && y >= 66 ? "후기 백악기" : o <= 163.5 && y >= 145 ? "후기 쥐라기" : ""; if (per) p.era = per + ", " + R.when.replace(/^약 /, ""); }
    p.era = (p.era || "").replace(/\s*\([^)]*\b[Mk]a\)$/, "");
    if (p.code === "MM") p.era = "플라이스토세~홀로세, 약 40만~4,000년 전"; // '살던 때'와 같게 (받침판에 새긴 40만~1만 년 전은 설명 글에 실물대로 둔다)
    if (/[A-Za-z]/.test(p.era)) throw new Error("살았던 시대에 영어가 남음: " + p.slug + " " + p.era);
    p.base = p.name.replace(/ \(140%\)$/, "");
    if (!String(p.age || "").startsWith("만 14세 이상")) throw new Error(`shop/catalog.json ${p.slug} 의 age 에 "만 14세 이상"이 없어요`);
    p.title = `${p.base} 화석 골격 조립 키트${p.big ? " 140% 큰 판" : ""}`;
  }
  const kday = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  // 색 미리보기 사진 목록 (tools 가 만든 assets/shop/adeuk/colors.json: { slug: ["01", …] }) — 실제 색 사진이 생기기 전까지 쓴다
  const CPH = existsSync(join(ROOT, "assets/shop/adeuk/colors.json")) ? JSON.parse(readFileSync(join(ROOT, "assets/shop/adeuk/colors.json"), "utf8")) : {};
  const ver = (f) => createHash("sha1").update(readFileSync(join(ROOT, f))).digest("hex").slice(0, 8);
  const cssV = ver("assets/shop/shop.css"), jsV = ver("assets/shop/shop.js"), axJsV = ver("assets/shop/adeuk.js");
  // 아득 · 온등 화면의 CSS 는 순서대로 한 파일로 묶는다 (휴대폰에서 5~6개를 따로 받던 것을 한 번에).
  // 원래 파일은 그대로 고치면 된다. 묶음은 dist 에만 생긴다: ax.css, ax-ondeung-shop.css, ax-partner.css
  const CSSB = {};
  const cssBundle = (head) => {
    const extra = [...head.matchAll(/<link rel="stylesheet" href="\/assets\/shop\/([\w-]+)\.css\?v=\w+">/g)].map((m) => m[1]);
    const name = ["ax", ...extra].join("-") + ".css";
    if (!CSSB[name]) {
      const css = ["shop", "adeuk", "ondeung", ...extra, "lux", "tone", "day"].map((n) => {
        const c = readFileSync(join(ROOT, `assets/shop/${n}.css`), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\s*\n\s*/g, "\n").trim();
        if (c.split("{").length !== c.split("}").length) throw new Error(`assets/shop/${n}.css 의 괄호 { } 수가 맞지 않아요`); // 합치면 뒤 파일까지 죽는다
        return c;
      }).join("\n");
      writeFileSync(join(DIST, "assets/shop", name), css);
      CSSB[name] = createHash("sha1").update(css).digest("hex").slice(0, 8);
    }
    return { link: `<link rel="stylesheet" href="/assets/shop/${name}?v=${CSSB[name]}">`, head: head.replace(/<link rel="stylesheet" href="\/assets\/shop\/[\w-]+\.css\?v=\w+">/g, "") };
  };
  const org = site.org, addr = `${org.address.ko.addressRegion} ${org.address.ko.addressLocality} ${org.address.ko.streetAddress}`;
  const mailOrder = (site.shop && site.shop.mailOrderNo) || "";
  const urls = [], urlImgs = {}, urlVids = {}; // urlImgs: 이미지 사이트맵 (페이지 주소 → 사진 주소들)
  // 아득 140% 큰 판은 기본판 페이지 한 곳에서 크기를 골라 산다 (옛 주소는 남겨 두고 검색엔진에는 기본판을 대표로 알림)
  const aBase = (p) => (p.big && p.pair && A.find((x) => x.slug === p.pair)) || p;
  const aUrl = (p) => `/adeuk/${aBase(p).slug}/${aBase(p) !== p ? "?size=140" : ""}`;

  // 화면 스크립트용 가벼운 목록 (장바구니 · 주문서에서 이름 · 사진을 찾는다)
  const lite = {};
  for (const p of A) lite[p.sku] = { b: "adeuk", n: p.name, s: p.slug, i: p.photos[0] ? p.photos[0].f + "-640.webp" : "", c: p.colors, ...(p.sci ? { sc: p.sci } : {}) }; // sc = 학명 (관리자 상품 표)
  for (const p of O) lite[p.sku] = { b: "ondeung", n: p.name, s: p.slug, i: p.photo, c: [] };
  for (const b of PB) for (const p of b.items) lite[p.sku] = { b: b.k, bn: b.name, n: p.name, s: p.slug, i: p.photo || "", c: p.colors }; // 입점 브랜드
  mkdirSync(join(DIST, "shop"), { recursive: true });
  writeFileSync(join(DIST, "shop", "catalog.json"), JSON.stringify(lite));
  // 서버용 상품 자료 (구글 쇼핑 피드 · 검색엔진용 가격 정보): 손님 화면 스크립트는 읽지 않는다
  const feed = {};
  for (const p of A) feed[p.sku] = { b: "adeuk", t: p.title, d: p.desc.slice(0, 1000), u: aUrl(p), im: p.photos.slice(0, 6).map((x) => x.f + "-1600.webp"), cat: "화석 골격 조립 키트", c: p.colors,
    pin: p.pins || 0, rod: p.rods || 0, pg: +((String(p.plateNote || "").match(/약\s*([\d.]+)\s*g/) || [])[1] || 0) }; // pin · rod · pg: 관리자 부자재 '상품표로 채우기'가 쓴다
  for (const p of O) feed[p.sku] = { b: "ondeung", t: `${onName(p)} — ${p.cat} 무늬 조명`, d: p.desc.slice(0, 1000), u: `/ondeung/${p.slug}/`, im: p.photo ? [p.photo] : [], cat: "조명", c: [] };
  for (const b of PB) for (const p of b.items) feed[p.sku] = { b: b.k, t: `${b.name} ${p.name}`, d: String(p.desc || "").slice(0, 1000), u: `/${b.k}/${p.slug}/`, im: p.photo ? [p.photo] : [], cat: b.kind || "", c: p.colors };
  writeFileSync(join(DIST, "shop", "products.json"), JSON.stringify(feed));

  const orgLd = { "@type": "Organization", "@id": site.url + "/#organization", name: org.legalName, url: site.url + "/", logo: site.url + org.logo.url, telephone: site.phone, email: site.email };

  // 사장님 규칙: 쇼핑몰 모든 페이지에 가운뎃점(·)을 쓰지 않는다. 만든 HTML 에서 한 번 더 걸러 빠진 곳이 없게 한다.
  // 아득 취소, 교환, 환불 규정 (2026-12-22 사장님 확정, 글자 그대로). 상품 페이지 고객 안내, 자주 묻는 질문, /guide/, llms.txt 가 모두 여기서 읽는다. 온등과 입점 브랜드는 /guide/ 의 따로 된 구역.
  const APOL = {
    cancel: "발송 전에는 언제든 취소할 수 있고, 결제한 금액을 모두 돌려 드려요. 주문 조회 화면에서 취소하거나, 제작이 시작됐다면 고객센터로 알려 주세요. 취소를 신청하신 날부터 3영업일 안에 환불해 드려요.",
    change: ["상품을 받은 날부터 7일 안에 주문 조회의 '교환과 반품 신청'으로 알려 주세요.", "상자를 열어 내용물을 확인하신 것은 괜찮아요.", "반품할 때 드는 택배비는 손님이 부담해요. 실제 택배비만 받고, 10,000원을 넘지 않아요.", "택배비 말고 위약금은 없어요."],
    defect0: "부품이 깨졌거나 빠졌거나, 안내와 다른 상품이 왔다면 배송비 없이 해결해 드려요.",
    defect: ["상품을 받은 날부터 3개월 안에 알려 주세요. 문제를 알게 됐다면 30일 안에 알려 주셔야 해요.", "사진을 보내 주시면 더 빨리 도와드릴 수 있어요.", "부품만 새로 받기, 전체 교환, 환불 가운데 원하시는 방법을 고르시면 돼요.", "오가는 택배비는 모두 저희가 내요."],
    hard: ["핀을 끼우거나 조립해서 상품 가치가 크게 줄었을 때", "손님의 실수로 부품이 망가지거나 없어졌을 때"],
    hard1: "상품에 처음부터 문제가 있었다면, 조립을 시작한 뒤에 발견하셨어도 교환하거나 환불해 드려요.",
    refund: ["반품 상품이 저희에게 도착한 날부터 3영업일 안에 환불해 드려요.", "결제하신 방법 그대로 돌려 드려요. 카드는 카드사에 따라 며칠 더 걸릴 수 있어요.", "저희 잘못으로 환불이 늦어지면, 늦어진 기간만큼 연 15% 이자를 더해 드려요.", "선물로 보낸 상품은 결제하신 분께 환불해 드려요."],
    named: "이름을 새긴 키트는 손님만을 위해 만드는 상품이에요. 이름을 새기기 시작한 뒤에는 마음이 바뀌어도 키트 전체를 취소하거나 반품할 수 없어요. 새기기 전에는 언제든 전액 취소할 수 있어요. 글자가 틀렸거나 상품에 문제가 있으면 교환하거나 환불해 드려요.", // 2026-12-22 사장님 결정. _worker.js EN_TX · shop.js EN_NOTE 와 글자가 같아야 한다
    help: `고객센터 ${site.phone}이나 카카오톡 상담으로 먼저 알려 주세요. 보상은 공정거래위원회의 소비자분쟁해결기준을 따르고, 1372 소비자상담센터에서도 도움을 받을 수 있어요.`,
  };
  const apolLink = (t) => esc(t).replace("주문 조회", '<a href="/shop/order/">주문 조회</a>').replace("카카오톡 상담", `<a href="${esc(site.kakao)}">카카오톡 상담</a>`);
  const APOL_B = [["주문 취소", APOL.cancel], ["마음이 바뀌었을 때", "", APOL.change], ["상품에 문제가 있을 때", APOL.defect0, APOL.defect], ["교환과 반품이 어려운 경우", "", APOL.hard, APOL.hard1], ["이름을 새긴 키트", APOL.named], ["환불", "", APOL.refund], ["해결이 잘 되지 않을 때", APOL.help]]
    .map(([t, p0, L, p1]) => [t, `${p0 ? `<p>${apolLink(p0)}</p>` : ""}${L ? `<ul>${L.map((x) => `<li>${apolLink(x)}</li>`).join("")}</ul>` : ""}${p1 ? `<p>${apolLink(p1)}</p>` : ""}`]);
  const DOT_PH = [["배송 · 교환 · 환불", "배송, 교환, 환불"], ["교환 · 반품", "교환과 반품"], ["교환 · 환불", "교환과 환불"], ["이름 · 휴대폰 번호", "이름과 휴대폰 번호"], ["주문 · 금액", "주문과 금액"],
    ["핀·끼움", "핀과 끼움"], ["아득 · 온등", "아득과 온등"], ["끌어서 돌리기 · 당겨서 확대", "끌어서 돌리고 당겨서 확대"], ["가로 · 높이", "가로와 높이"], ["후기 · 교환 안내", "후기와 교환 안내"], ["권장 연령 · 난이도", "권장 연령과 난이도"]];
  const nodot = (h) => { for (const [a, b] of DOT_PH) h = h.split(a).join(b); return h.replace(/\s*·\s*/g, ", "); };
  const NT_EN = { "시험 제작을 마치는 대로 판매를 열어요.": "Sales open as soon as test production is done.", "곧 판매를 시작해요.": "Coming soon." };
  const NT_AGREE_KO = `<b>[필수] 개인정보 수집, 이용 동의</b> 출시 알림을 보내려고 이메일 또는 휴대폰 번호를 모아요. 알림에만 쓰고, 최대 1년(알림을 보내면 그날부터 1년) 보관한 뒤 저절로 지워요. 동의하지 않으면 알림을 신청할 수 없어요. <a href="https://ur-team.com/privacy/" target="_blank">개인정보처리방침</a>`;
  const NT_AGREE_EN = `<b>Required: consent to collect personal data.</b> UR TEAM collects your email or phone number only to send you this launch alert. We keep it for up to 1 year (1 year from the alert once it is sent), then delete it automatically. We can't sign you up without this consent. <a href="https://ur-team.com/privacy/" target="_blank">Privacy policy</a>`;
  // 검색엔진 소유 확인 (shop 주소용): site.json 의 shop.verification { google, naver, bing } 에 적은 코드만 (공개되는 값이라 비밀 아님)
  const SHOP_VERIFY = Object.entries({ google: "google-site-verification", naver: "naver-site-verification", bing: "msvalidate.01" }).filter(([k]) => site.shop?.verification?.[k]).map(([k, n]) => `<meta name="${n}" content="${esc(site.shop.verification[k])}">`).join("");
  const TONE = " lt"; // 밝은 바탕 (2026-12-23 사장님: 밝은 바탕, 일반 글씨, 쇼핑몰답게). 색과 글씨 크기는 assets/shop/tone.css
  function page({ path, title, desc, brand, body, img, noindex, ld = [], crumbs, ax, head = "", file, mood = "" }) { // head: 그 페이지에만 더 읽을 CSS · JS, file: 404 처럼 정해진 파일 이름
    const url = SHOP + path.replace(/^\/shop/, "");
    const graph = [orgLd, { "@type": "WebSite", "@id": SHOP + "/#site", name: "유어팀 쇼핑몰 (아득과 온등)", url: SHOP + "/", publisher: { "@id": site.url + "/#organization" } }, ...ld];
    if (crumbs) graph.push({ "@type": "BreadcrumbList", itemListElement: crumbs.map(([n, u], i) => ({ "@type": "ListItem", position: i + 1, name: n, item: SHOP + u.replace(/^\/shop/, "") })) });
    const jpg = img ? img.replace(/^\/assets\/shop\/(adeuk|ondeung)\/(.+?)(\/\d+)?(-1600)?\.webp$/, (_, b, s) => `/assets/shop/og/${b}-${s}.jpg`) : "/assets/shop/og/adeuk-t-rex.jpg";
    const ogJ = existsSync(join(ROOT, jpg)), og = ogJ ? SHOP + jpg + "?v=" + ver(jpg) : img ? SHOP + img : SHOP + "/assets/shop/adeuk/t-rex/01-1600.webp"; // 카톡 · 블로그용 JPG 가 있으면 그것
    const axc = ax ? cssBundle(head) : null;
    const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">${SHOP_VERIFY}
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}">${noindex ? '\n<meta name="robots" content="noindex,nofollow">' : ""}
<link rel="canonical" href="${url}"><link rel="alternate" hreflang="ko" href="${url}"><link rel="alternate" hreflang="x-default" href="${url}">
<meta property="og:type" content="${path.split("/").length > 4 ? "product" : "website"}"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${url}"><meta property="og:image" content="${og}">${ogJ ? '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">' : ""}<meta property="og:image:alt" content="${esc(title)}"><meta property="og:locale" content="ko_KR"><meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="${ax ? (/day (home|list)/.test(mood) ? "#2b2621" : /night/.test(mood) ? "#120f0c" : "#ffffff") : brand === "ondeung" ? "#f3ede2" : "#15130f"}"><link rel="icon" href="/favicon.ico">
${ax ? "" : `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;1,500&family=Noto+Serif+KR:wght@400;600;700&display=swap">
`}<link rel="stylesheet" href="/assets/fonts/pretendard/pretendard.css">${ax ? axc.link + "\n" + axc.head : `<link rel="stylesheet" href="/assets/shop/shop.css?v=${cssV}">
${head}`}<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": graph })}</script>${site.ga ? `<script async src="https://www.googletagmanager.com/gtag/js?id=${site.ga}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${site.ga}'${/\/(order|cart)\//.test(path) ? ",{page_location:location.origin+location.pathname}" : ""});</script>` : ""}
</head><body class="t-${brand || "home"}${ax ? " ax" + TONE : ""}${ax && brand === "ondeung" ? " ox" : ""}${ax ? " m-" + (mood || "plain").replace(" ", " m-") : ""}">${ax ? axHeader(brand) : header(brand)}<main id="main">${body}</main>${ax ? axFooter(brand) : footer(brand)}<script src="/assets/shop/shop.js?v=${jsV}" defer></script>${ax ? `<script src="/assets/shop/adeuk.js?v=${axJsV}" defer></script>` : ""}</body></html>`;
    const out = join(DIST, file || join(path, "index.html"));
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, nodot(html));
    if (!noindex) { urls.push(url); // 사진: 구조화 데이터의 image + 대표 사진 (140% 사진은 140% 페이지에만 있으므로 그대로)
      const im = [...new Set([...(img ? [img.startsWith("http") ? img : SHOP + img.replace(/^\/shop(?=\/)/, "")] : []), ...ld.flatMap((n) => (Array.isArray(n.image) ? n.image : []))])].slice(0, 8);
      if (im.length) urlImgs[url] = im;
      const vd = ld.filter((n) => n && n["@type"] === "VideoObject"); if (vd.length) urlVids[url] = vd; }
  }

  function header(brand) {
    const b = BRAND[brand];
    return `<a class="skip" href="#main">본문 바로가기</a><header class="hd"><div class="hd__in">
<a class="hd__logo" href="${b ? `/shop/${brand}/` : "/shop/"}">${b ? `<b>${b.ko}</b><span>${esc(b.kind)}</span>` : `<b>아득 · 온등</b><span>유어팀이 만드는 물건</span>`}</a>
<nav class="hd__nav" aria-label="브랜드"><a href="/shop/adeuk/"${brand === "adeuk" ? ' aria-current="page"' : ""}>아득</a><a href="/shop/ondeung/"${brand === "ondeung" ? ' aria-current="page"' : ""}>온등</a><a href="/shop/order/">주문 조회</a>
<a class="hd__cart" href="/shop/cart/">장바구니 <span>(<span data-cart-n>0</span>)</span></a></nav></div></header>`;
  }
  function axHeader(brand) {
    return `<a class="skip" href="#main">본문 바로가기</a><header class="axh"><div class="axh__in">
<nav class="axh__brands" aria-label="브랜드"><a href="/shop/adeuk/"${brand === "adeuk" ? ' aria-current="page"' : ""}><img src="/assets/shop/brand/adeuk-ivory.png" alt="아득" width="56" height="32"></a><a href="/shop/ondeung/"${brand === "ondeung" ? ' aria-current="page"' : ""}><img src="/assets/shop/brand/ondeung-ivory.png" alt="온등" width="48" height="32"></a></nav>
<nav class="axh__util" aria-label="주문"><a class="axh__q" href="/shop/#search" aria-label="상품 검색"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="m16 16 4.5 4.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg><span>상품 검색</span></a><a href="/shop/order/">주문 조회</a><a class="axh__cart" href="/shop/cart/" aria-label="장바구니"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 8h12l-1 12H7L6 8Zm3 0V6a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg><span data-cart-n>0</span></a></nav></div></header>`;
  }
  function axFooter(brand) {
    return `<footer class="axf"><div class="axf__in">${brand === "ondeung" ? '<img src="/assets/shop/brand/ondeung-ivory.png" alt="온등" width="60" height="40" loading="lazy">' : brand === "adeuk" ? '<img src="/assets/shop/brand/adeuk-ivory.png" alt="아득" width="70" height="40" loading="lazy">' : '<span class="axf__logos"><img src="/assets/shop/brand/adeuk-ivory.png" alt="아득" width="70" height="40" loading="lazy"><img src="/assets/shop/brand/ondeung-ivory.png" alt="온등" width="60" height="40" loading="lazy"></span>'}
<nav class="axf__nav" aria-label="쇼핑 안내"><a href="/shop/guide/">배송 · 교환 · 환불</a><a href="/shop/order/">주문 조회</a><a href="/shop/partners/">입점 문의</a>${brand === "ondeung" ? '<a href="/shop/adeuk/">아득</a>' : brand === "adeuk" ? '<a href="/shop/ondeung/">온등</a>' : '<a href="/shop/adeuk/">아득</a><a href="/shop/ondeung/">온등</a>'}<a href="https://ur-team.com/privacy/">개인정보처리방침</a><a href="https://ur-team.com/terms/">이용약관</a></nav>
<p class="axf__biz">상호 ${esc(org.legalName)} · 대표 ${esc(org.ceo)} · 사업자등록번호 ${esc(org.businessNumber)}${mailOrder ? ` · 통신판매업 신고 ${esc(mailOrder)}` : ""}<br>${esc(addr)} · 고객센터 ${esc(site.phone)} · ${esc(site.email)} · <a href="${esc(site.kakao)}">카카오톡 상담</a><br>
<a href="https://www.ftc.go.kr/bizCommPop.do?wrkr_no=${org.businessNumber.replace(/\D/g, "")}" rel="noopener" target="_blank">사업자 정보 확인</a> · 결제는 토스페이먼츠가 처리합니다</p></div></footer>`;
  }
  function footer(brand) {
    return `<footer class="ft"><div class="ft__in"><div class="ft__brand"><b>${brand && BRAND[brand] ? BRAND[brand].ko : "아득 · 온등"}</b><p>${brand && BRAND[brand] ? esc(BRAND[brand].line) : "유어팀이 직접 디자인하고 만드는 두 브랜드"}</p></div>
<nav class="ft__nav" aria-label="쇼핑 안내"><a href="/shop/guide/">배송 · 교환 · 환불</a><a href="/shop/order/">주문 조회</a><a href="/shop/partners/">입점 문의</a><a href="https://ur-team.com/privacy/">개인정보처리방침</a><a href="https://ur-team.com/terms/">이용약관</a></nav>
<p class="ft__biz">상호 ${esc(org.legalName)} · 대표 ${esc(org.ceo)} · 사업자등록번호 ${esc(org.businessNumber)}${mailOrder ? ` · 통신판매업 신고 ${esc(mailOrder)}` : ""}<br>${esc(addr)} · 고객센터 ${esc(site.phone)} · ${esc(site.email)} · <a href="${esc(site.kakao)}">카카오톡 상담</a><br>
<a href="https://www.ftc.go.kr/bizCommPop.do?wrkr_no=${org.businessNumber.replace(/\D/g, "")}" rel="noopener" target="_blank">사업자 정보 확인</a> · 결제는 토스페이먼츠가 처리합니다</p></div></footer>`;
  }

  // ── 첫 화면: 두 브랜드 ─────────────────────────────
  const tx = A.find((p) => p.slug === "t-rex") || A[0];
  // ── 아득 ─────────────────────────────────────────
  // 목록에는 공룡마다 카드 하나 — 140% 큰 판은 기본판 페이지 안에서 고른다
  // 사진 안내 (2026-12-23 사장님). 실물을 찍은 사진으로 바꾸면 이 줄과 csInfo 의 같은 뜻 줄을 함께 뺀다. 온등 상품 페이지도 같은 줄을 쓴다
  const CG_NOTE = "사진은 실물 촬영이 아니라 제품 모양 그대로 만든 연출 이미지예요. 실제 제품과 색과 표면이 조금 다를 수 있어요.";
  const aPair = (p) => (!p.big && p.pair && A.find((x) => x.slug === p.pair)) || null;
  const ERAS = ["트라이아스기", "쥐라기", "백악기", "빙하기"];
  const eraOf = (p) => { const m = p.real && p.real.ma && p.real.ma[0]; return !m ? "" : m >= 201 ? "트라이아스기" : m >= 145 ? "쥐라기" : m >= 66 ? "백악기" : "빙하기"; };
  const cardPic = (p) => { const f = p.photos[0].f.replace(/[^/]+$/, "card.webp"); return existsSync(join(ROOT, f)) ? f + "?v=" + ver(f) : p.photos[0].f + "-640.webp"; }; // ?v= 사진을 고치면 주소도 바뀌어 옛 사진이 남지 않는다. // 크기를 맞춘 목록 사진 (tools/shop_card.py)
  // '낮과 밤' 디자인 (2027-01-02 사장님 '이대로 만들기', '더 고급지게'): 아득은 갤러리 조명 사진, 온등은 불 켠 조명을 이어 붙인 밤 화면. 색과 배치는 assets/shop/day.css, 사진은 tools/shop_gallery.py
  const EDGE = JSON.parse(readFileSync(join(ROOT, "shop/photo-edges.json"), "utf8"));
  const dayF = (p, n) => { const f = `/assets/shop/adeuk/${aBase(p).slug}/${n}.webp`; return existsSync(join(ROOT, f)) ? `${f}?v=${ver(f)}` : ""; }; // 140% 판은 모양이 같아 기본판 사진을 쓴다. 갤러리 조명 사진(lux-*): tools/shop_gallery.py 가 사이트의 보기 전용 모형으로 만든다. 모양은 제품 그대로
  const dayPic = (p) => dayF(p, "lux-tile-600") || cardPic(p), daySet = (p, sizes) => dayF(p, "lux-tile") ? ` srcset="${dayF(p, "lux-tile-600")} 500w, ${dayF(p, "lux-tile")} 1000w" sizes="${sizes}"` : "";
  const SPAN = { "t-rex-roaring": ["lead", "lux-tile", 1000, 1250], diplodocus: ["wide", "lux-wide", 1440, 900], spinosaurus: ["wide", "lux-wide", 1440, 900], "woolly-mammoth": ["wide2", "lux-wide", 1440, 900] }; // 목록에서 넓게 쓰는 칸
  const dayHero = (p) => `<picture class="dh__p"><source media="(min-width: 761px)" srcset="${dayF(p, "lux-hero")}" width="2400" height="1084"><img src="${dayF(p, "lux-phone")}" alt="갤러리 조명 아래 선 아득 ${esc(p.name)} 화석 골격 키트" width="1170" height="1860" fetchpriority="high"></picture>`;
  const aCard = (p, i, span) => `<li class="axt${span === true && SPAN[p.slug] && dayF(p, SPAN[p.slug][1]) ? ` axt--${SPAN[p.slug][0]}` : ""}" data-tags="${[aPair(p) ? "big" : "", eraOf(p)].filter(Boolean).join(" ")}"><a href="/shop${aUrl(p)}">
<figure class="axt__pic">${span === true && (SPAN[p.slug] || [])[0] === "wide2" && dayF(p, "lux-wide") ? `<picture><source media="(min-width: 761px)" srcset="${dayF(p, "lux-wide")}"><img src="${dayPic(p)}"${daySet(p, "50vw")} alt="${esc(p.name)} 화석 골격 키트" width="1000" height="1250" loading="lazy"></picture>` : `<img src="${(span === true && SPAN[p.slug] && dayF(p, SPAN[p.slug][1])) || dayPic(p)}"${span === true && SPAN[p.slug] ? "" : daySet(p, "(max-width: 760px) 50vw, 33vw")} alt="${esc(p.name)} 화석 골격 키트" width="${(span === true && SPAN[p.slug] || [0, 0, 1000, 1250])[2]}" height="${(span === true && SPAN[p.slug] || [0, 0, 1000, 1250])[3]}" loading="${i < 3 ? "eager" : "lazy"}">`}</figure>
<div class="axt__txt">${p.sci ? `<p class="axt__sci"><i lang="la">${esc(p.sci)}</i></p>` : ""}<h3>${esc(p.name)}${p.big && !aBase(p).pair ? " <small>140%</small>" : ""}</h3>
${p.real ? `<p class="axt__real">${esc(p.real.kind ? p.real.kind.replace(/이에요$|예요$/, "") : `${p.real.when.replace(/^약 /, "")}, ${p.real.where}`)}</p>` : ""}<p class="axt__meta">${esc([sizeShort(p) || (p.parts && `부품 ${p.parts}개`)].filter(Boolean).join(", "))}</p>${aPair(p) ? '<p class="axt__140">140% 큰 판도 있어요</p>' : ""}
${p.ready ? `<p class="axt__price" data-price="${p.sku}"${aPair(p) ? ` data-alt="${aPair(p).sku}"` : ""}></p>` : '<p class="axt__price axt__soon">준비 중</p>'}<span class="axt__go" aria-hidden="true">자세히 보기</span></div></a></li>`;
  // 목록 순서: 포효하는 티라노사우루스가 맨 앞 (2026-12-23 사장님), 나머지는 이름순
  const aSorted = [...A].filter((p) => aBase(p) === p).sort((a, b) => (b.ready - a.ready) || ((b.slug === "t-rex-roaring") - (a.slug === "t-rex-roaring")) || (a.big - b.big) || a.name.localeCompare(b.name, "ko"));
  // 크기 막대: 휴대폰(147 mm) 옆에 키트 길이를 같은 비율로
  const sized = aSorted.filter((p) => p.dims && p.dims[0]).sort((a, b) => b.dims[0] - a.dims[0]), maxL = Math.max(...sized.map((p) => p.dims[0]));
  const bar = (n, mm, cls, href) => `<li class="${cls || ""}"><span class="axb__n">${href ? `<a href="${href}">${esc(n)}</a>` : esc(n)}</span><span class="axb__bar"><i style="--w:${((mm / maxL) * 100).toFixed(1)}%"></i></span><span class="axb__v">${mm >= 1000 ? (mm / 10).toFixed(0) + " cm" : mm < 200 ? Math.round(mm) + " mm" : cm(mm)}</span></li>`;
  const txParts = tx.parts || A.find((p) => p.code === "TR").parts;
  // 아득 첫 화면 (2026-12-23 사장님): 조립 영상. 사진을 먼저 보이고 영상은 화면이 다 뜬 뒤 adeuk.js [data-hero] 가 화면 너비에 맞는 파일 하나만 받는다
  // 느린 인터넷, 데이터 절약, 움직임 줄이기면 사진만. 파일: assets/shop/video/hero-pc(1280×672), hero-phone(840×640)
  function heroA() {
    const V = (f) => `/assets/shop/video/${f}?v=${ver("assets/shop/video/" + f)}`;
    return `<section class="dv" aria-labelledby="dv-t"><div class="axd__vid" data-hero><picture><source media="(max-width: 1000px)" srcset="${V("hero-phone.webp")}" width="840" height="640"><img src="${V("hero-pc.webp")}" alt="받침판 위에 선 걷는 티라노사우루스 화석 골격 키트" width="1280" height="672" loading="lazy"></picture><video data-pc="${V("hero-pc.mp4")}" data-phone="${V("hero-phone.mp4")}" muted loop playsinline preload="none" tabindex="-1" aria-label="뼈가 하나씩 맞춰져 티라노사우루스가 완성되는 3D 연출 영상, 소리 없음"></video><span class="axd__cg">3D 연출 화면</span><button type="button" class="axvid__b" data-hero-b hidden>멈춤</button></div>
<div class="dv__t"><h2 id="dv-t">뼈를 번호 따라 끼우면<br>완성돼요.</h2><ul class="axd__facts"><li><b>${aSorted.length}종</b> 공룡과 매머드</li><li><b>0방울</b> 접착제 필요 없음</li><li><b>약 2~3주</b> 주문 후 하나씩 제작</li><li><b>무료배송</b> 우체국 택배</li></ul></div></section>`;
  }
  const heroD = () => { const p = aSorted.find((x) => x.slug === "triceratops") || tx; return `<section class="dh dh--list" aria-label="아득 화석 골격 키트">${dayHero(p)}<div class="dh__t"><h1>6,600만 년 전 공룡이,<br>당신 책상 위 피규어로.</h1><p>골격의 모습을 살려 만든 뼈를 번호 따라 끼우면, <br>책상 위에 작은 자연사 박물관이.</p><p class="dh__cta"><a class="axbtn" href="#collection">공룡 고르기</a><a class="axlink" href="/shop${aUrl(tx)}#view">3D로 크기 보기</a></p></div></section>`; };
  // 옆으로 넘기는 영상 모음: shop/videos.json 에 있는 상품 영상을 그대로 쓴다. 재생은 adeuk.js [data-reel] 이 한 번에 하나만
  function reelA() {
    const L = aSorted.filter((p) => p.ready && VIDEOS[p.slug] && existsSync(join(ROOT, `assets/shop/video/${p.slug}.mp4`)));
    const V = (p, x) => `/assets/shop/video/${p.slug}.${x}?v=${ver(`assets/shop/video/${p.slug}.${x}`)}`;
    return L.length ? `<section class="axw axreel" id="videos"><div class="axhead"><h2 class="axr">영상으로 보기</h2><div class="axreel__c"><button type="button" data-reel-b hidden>멈춤</button><button type="button" data-reel-p aria-label="앞 영상">‹</button><button type="button" data-reel-n aria-label="다음 영상">›</button></div></div><p class="axsec__sub">실물 촬영이 아니라 3D로 만든 연출 화면이에요.</p>
<ul class="axreel__l" data-reel>${L.map((p) => `<li><a href="/shop${aUrl(p)}"><span class="axreel__v" data-src="${V(p, "mp4")}"><img src="${V(p, "webp")}" alt="" width="720" height="1280" loading="lazy" decoding="async"></span><b>${esc(p.name)}</b>${VIDEOS[p.slug].cg ? `<small class="axcg">3D 연출 화면</small>` : ""}</a></li>`).join("")}</ul></section>` : "";
  }
  function lifeA() { // 대표 상품 사진 한 묶음 (목록 아래): 전시대, 이름을 새긴 받침판, 머리
    const tr = A.find((x) => x.slug === "t-rex-roaring"), L = tr ? ["박물관 전시", "책상 위", "머리 디테일"].map((c) => c === "책상 위" && dayF(tr, "lux-name-1600") ? { f: "/assets/shop/adeuk/t-rex-roaring/lux-name", w: 1200, h: 1000, cap: "이름을 새긴 받침판" } : tr.photos.find((x) => x.cap === c)).filter(Boolean) : [];
    const im = (x) => `<img src="${x.f}-1600.webp" srcset="${x.f}-640.webp 640w, ${x.f}-1600.webp 1600w" sizes="(max-width: 700px) 80vw, 50vw" alt="${esc(`${tr.name} 화석 골격 키트, ${x.cap}`)}" width="${x.w}" height="${x.h}" loading="lazy" decoding="async">`;
    return L.length ? `<section class="axa-row axw"><div class="axa-row__h"><h2>${esc(tr.name)}</h2><a href="/shop${aUrl(tr)}">자세히 보기 ›</a></div>
<div class="axa-bento">${L.map((x) => `<a href="/shop${aUrl(tr)}" class="axa-ph">${im(x)}</a>`).join("")}</div></section>` : "";
  }
  // 아득 전체 상품의 자주 묻는 질문: 부품 수와 크기는 상품 자료에서 저절로 채운다
  const listQ = (() => {
    const by = (f) => [...aSorted].filter((p) => p.dims && p.dims[0] && p.parts).sort((a, b) => f(a) - f(b)), P = by((p) => p.parts), L = by((p) => p.dims[0]), c = (p) => Math.round(p.dims[0] / 10) + " cm", e = P.length - 1, l = L.length - 1;
    return [
      ["처음 조립하는데 어떤 키트가 좋을까요?", `부품이 적은 키트부터 시작해 보세요. 뼈 부품이 가장 적은 키트는 ${P[0].name}(${P[0].parts}개), 그다음은 ${P[1].name}(${P[1].parts}개)예요. 가장 많은 키트는 ${P[e].name}(${P[e].parts}개)예요.`],
      ["책상 위에 두려면 어떤 크기가 좋을까요?", `자리가 좁다면 ${L[0].name}(길이 약 ${c(L[0])}), ${L[1].name}(약 ${c(L[1])})처럼 작은 키트가 알맞아요. 가장 긴 키트는 ${L[l].name}(약 ${c(L[l])})예요. 장식장이나 긴 선반이 어울려요. 모두 받침판까지 넣은 길이예요.`],
      ["접착제가 필요한가요?", "필요 없어요. 번호가 새겨진 뼈를 핀과 끼움으로 맞춰 세워요."],
      ["아이가 조립해도 되나요?", "어린이용 제품이 아니에요. 만 14세 이상을 위한 수집용 모형이에요. 작은 부품과 금속 부품이 있으니 어린아이 손이 닿지 않는 곳에 두세요."],
      ["주문하면 언제 받을 수 있나요?", "주문을 받은 뒤 하나씩 만들어서, 결제 후 약 2~3주 뒤 도착해요 (주말, 공휴일 빼고). 우체국 택배로 보내 드려요."]];
  })();
  function cmpA() { // 키트 비교표 (긴 순서). 숫자는 상품 페이지와 같은 자료
    const L = aSorted.filter((p) => p.dims && p.dims[0]).sort((a, b) => b.dims[0] - a.dims[0]), c = (mm) => Math.round(mm / 10);
    return `<section class="axw axcmp" id="compare"><div class="axhead"><h2 class="axr">크기와 부품 비교</h2></div><p class="axsec__sub">긴 것부터예요. 길이와 높이는 받침판까지 세운 완성 크기예요.</p>
<div class="axcmp__w"><table><thead><tr><th scope="col">키트</th><th scope="col">길이</th><th scope="col">높이</th><th scope="col">뼈 부품</th><th scope="col">140% 큰 판</th><th scope="col">살던 때</th></tr></thead><tbody>${L.map((p) => `<tr><th scope="row"><a href="/shop${aUrl(p)}">${esc(p.name)}</a></th><td>${c(p.dims[0])} cm</td><td>${c(p.dims[2])} cm</td><td>${p.parts ? p.parts + "개" : ""}</td><td>${A.some((q) => q.big && q !== p && aBase(q) === p) ? "있음" : "없음"}</td><td>${esc(eraOf(p) || "")}</td></tr>`).join("")}</tbody></table></div></section>`;
  }
  page({ path: "/shop/adeuk/", brand: "adeuk", ax: true, mood: "day list", title: "공룡 화석 피규어, 공룡 뼈 조립 키트 | 아득 (Adeuk)", desc: "공룡 화석 피규어를 직접 조립하는 공룡 뼈 모형 키트, 아득 (Adeuk). 번호 새긴 뼈를 핀으로 이어 세워요. 티라노사우루스, 트리케라톱스, 스테고사우루스부터 털매머드까지 실제 골격 비율 그대로, 접착제 없이 조립해요.",
    img: tx.photos[0].f + "-1600.webp", crumbs: [["쇼핑몰", "/shop/"], ["아득", "/shop/adeuk/"]],
    ld: [{ "@type": "ItemList", name: "아득 화석 골격 조립 키트", itemListElement: aSorted.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: `${SHOP}/adeuk/${p.slug}/`, name: p.title })) }, { "@type": "FAQPage", mainEntity: listQ.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }],
    body: `<nav class="axs" aria-label="아득 메뉴"><div class="axs__in"><b class="axs__t">화석 골격 키트</b><div class="axs__l"><a href="#collection">전체 상품</a><a href="/shop/guide/">배송 안내</a><a class="axs__buy" href="#collection">구매하기</a></div></div></nav>
${heroD()}
<section class="dlist" id="collection"><div class="axhead"><h2 class="axr">전체 상품 <span class="cnt">${aSorted.length}</span></h2>
<div class="chips" role="group" aria-label="크기와 시대로 거르기"><button type="button" class="chip" aria-pressed="true" data-filter="">전체</button><button type="button" class="chip" aria-pressed="false" data-filter="big">140% 큰 판</button>${ERAS.filter((e) => aSorted.some((p) => eraOf(p) === e)).map((e) => `<button type="button" class="chip" aria-pressed="false" data-filter="${e}">${e}</button>`).join("")}</div></div>
<ul class="axts dtiles" data-filter-list>${aSorted.map((p, i) => aCard(p, i, true)).join("")}</ul></section>
${heroA()}
${reelA()}
${lifeA()}
<section class="axw sets" id="sets" data-sets="adeuk" hidden><div class="axhead"><h2>세트</h2></div><ul class="sets__l"></ul></section>
<section class="axw axfeat" aria-label="아득의 특징"><div class="axfeat__g">
<div class="axtile axtile--big axr"><p class="axtile__k">접착제</p><p class="axtile__num"><span class="ax-shine">0</span></p><p>풀도, 마를 때까지 기다릴 시간도 필요 없어요. 모든 뼈를 스테인리스 핀과 끼움으로 맞춰요.</p></div>
<div class="axtile axr"><p class="axtile__k">번호 새긴 뼈</p><p class="axtile__num">${txParts}<small>개</small></p><p>티라노사우루스 기준. 부품마다 번호가 새겨져 있어 그림 순서대로 끼우면 돼요.</p></div>
<div class="axtile axr"><p class="axtile__k">실제 골격 비율</p><p class="axtile__num">1:${Math.round((tx.real.lenM * 1000) / tx.dims[0])}</p><p>표본의 비율을 따라 줄이고, 작은 뼈까지 나눠 만들었어요. 받침판에는 학명과 시대를 새겼어요.</p></div></div></section>
${cmpA()}
<section class="wrap faq" id="faq"><h2>자주 묻는 질문</h2><div class="faq__l">${listQ.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}</div></section>
`,
  });
  for (const p of A) adeukPage(p);
  // ── 상자 속 QR 카드 → 상자 안내 페이지 (검색엔진에는 안 보임) · 인쇄용 카드 ──
  const boxList = (p) => [p.parts && `레진 부품 ${p.parts}개`, p.pins && `스테인리스 핀 ${p.pins}개 (여분 포함)`, p.rods && `받침봉 ${p.rods}개`, plOne(p)].filter(Boolean);
  const kAfter = `<li><h2>다 만들었다면</h2><p>주문 조회에서 주문 번호와 휴대폰 뒷자리를 넣고 별점과 한 줄 후기를 남겨 주세요. <b data-rvcpn></b></p><a class="kbtn" href="/shop/order/">후기 남기기</a></li>
<li><h2>깨졌거나 모자란 부품이 있다면</h2><p>받은 날부터 3개월 안에 주문 조회의 <b>교환 · 반품 신청</b>을 눌러 사진과 함께 알려 주세요. 배송비는 저희가 내고 새로 보내 드려요.</p><a class="kbtn kbtn--line" href="/shop/order/">교환 · 반품 신청</a></li>`;
  for (const p of A) page({ path: `/shop/k/adeuk/${p.slug}/`, brand: "adeuk", ax: true, noindex: true, title: `${p.name} 상자 안내 | 아득`, desc: `${p.name} 키트의 부품 확인 · 조립 그림 · 후기 · 교환 안내`, img: p.photos[0].f + "-1600.webp",
    body: `<section class="wrap kbox"><p class="kbox__k">상자 안내</p><h1>${esc(p.name)}</h1>${p.sci ? `<p class="kbox__sci"><i lang="la">${esc(p.sci)}</i></p>` : ""}
<ol class="kbox__steps"><li><h2>부품부터 확인해요</h2><ul>${boxList(p).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>${p.time ? `<p class="muted">조립 시간 ${esc(p.time)}${p.glue ? ` · 접착제 ${esc(p.glue)}` : ""}</p>` : ""}</li>
<li><h2>조립 그림</h2>${p.manual ? `<p>번호가 새겨진 부품을 그림의 순서대로 끼워요. 큰 뼈는 굵은 핀, 작은 뼈는 가는 핀이에요.</p><figure><a href="${p.manual}"><img src="${p.manual}" alt="${esc(p.name)} 부품 배치 그림" loading="lazy"></a><figcaption>그림을 누르면 크게 볼 수 있어요</figcaption></figure>` : `<p>번호가 새겨진 부품을 <a href="/shop/adeuk/${p.slug}/">상품 페이지</a> 사진의 모습대로 끼워요.</p>`}</li>
${kAfter}</ol>
<p class="kbox__more"><a href="/shop/adeuk/${p.slug}/">상품 페이지</a> · <a href="/shop/adeuk/">다른 표본 보기</a></p></section>` });
  for (const p of O) page({ path: `/shop/k/ondeung/${p.slug}/`, brand: "ondeung", ax: true, noindex: true, title: `${p.name} 상자 안내 | 온등`, desc: `${onName(p)}의 후기 · 교환 안내`, img: p.photo,
    body: `<section class="wrap kbox"><p class="kbox__k">상자 안내</p><h1>${esc(p.name)}</h1>${p.photo ? `<figure class="kbox__pic"><img src="${p.photo}" alt="${esc(p.name)}" width="600" height="600"></figure>` : ""}
<ol class="kbox__steps">${kAfter}</ol>
<p class="kbox__more"><a href="/shop/ondeung/${p.slug}/">상품 페이지</a> · <a href="/shop/ondeung/">다른 조명 보기</a></p></section>` });
  for (const [b, L] of [["adeuk", A], ["ondeung", O]]) page({ path: `/shop/card/${b}/`, brand: b, noindex: true, title: `상자 속 QR 카드 인쇄 · ${BRAND[b].ko}`, desc: "상자에 넣는 QR 카드 인쇄용 페이지",
    body: `<section class="wrap qprint"><div class="qprint__note"><h1>${BRAND[b].ko} 상자 속 QR 카드</h1><p>브라우저의 인쇄(Ctrl + P · ⌘ + P)로 A4 에 뽑으면 한 장에 8장이 나와요. 점선을 따라 잘라 상품 상자에 하나씩 넣어 주세요.
손님이 휴대폰 카메라로 QR 을 비추면 그 상품의 ${b === "adeuk" ? "부품 확인 · 조립 그림 · " : ""}후기 · 교환 안내가 열려요. 카드로 들어온 주문은 관리자 매출 보고에 '상자 QR'로 잡혀요.</p>
<label>상품 고르기 <input type="search" placeholder="이름으로 찾기" data-qfind></label></div>
<div class="qcards">${L.map((p) => `<article class="qc" data-qn="${esc(p.name)}"><div class="qc__t"><b>${BRAND[b].ko}</b><h2>${esc(p.name)}</h2><p>휴대폰 카메라로 비추면<br>${b === "adeuk" ? "조립 그림 · " : ""}후기 · 교환 안내가 열려요</p><small>shop.ur-team.com</small></div>
<img src="/assets/shop/qr/${b}-${p.slug}.svg" alt="${esc(p.name)} 상자 안내 QR" width="112" height="112"></article>`).join("")}</div></section>` });
  writeFileSync(join(DIST, "shop", "meta.json"), JSON.stringify({ mailOrder: !!mailOrder, adeuk: A.length, ondeung: O.length })); // 관리자 출시 점검표가 읽는다


  function sizeShort(p) { // 목록에 보일 짧은 크기: 서 있는 키트는 높이, 나머지는 길이
    const [l, , h] = p.dims;
    if (l && h && h > l) return `높이 ${cm(h)}`;
    if (l) return `길이 ${cm(l)}`;
    return "";
  }
  function adeukPage(p) {
    const ph = p.photos, main = ph[0], pair = A.find((x) => x.slug === p.pair);
    const two = pair ? [p.big ? pair : p, p.big ? p : pair] : null; // [기본, 140%]
    // 생활 사진(shop/lifestyle.json): 사진첩 뒤에 붙인다. 140% 사진은 140% 를 골랐을 때만 (data-szbox)
    const lifeOf = (x, sz) => (LIFE[x.slug] || []).map((y) => ({ ...y, sz }));
    const day0 = dayF(p, "lux-1600") ? { f: `/assets/shop/adeuk/${aBase(p).slug}/lux`, w: 1440, h: 1200, cap: "스튜디오", day: 1 } : null, m0 = day0 || main; // 첫 사진은 갤러리 조명 사진. 색을 고르면 같은 자리, 같은 조명의 그 색 사진(lux-c-<색>-1600)으로 바뀐다
    // 같은 조명의 받침판(새긴 이름이 보이는 쪽)과 뒤쪽 모습
    const dayX = (n, cap) => dayF(p, n + "-1600") ? { f: `/assets/shop/adeuk/${aBase(p).slug}/${n}`, w: 1200, h: 1000, cap, day: 2 } : null, dName = dayX("lux-name", "이름을 새긴 받침판"), dBack = dayX("lux-back", "반대쪽 모습");
    const edge = (x) => x.day ? "" : ` data-e="${(EDGE[x.f] || ["#0b0b0c", "#0b0b0c"]).join(",")}"`;
    const gal = [...[day0, dName, dBack].filter(Boolean), ...ph.filter((x) => (!day0 || !/\/[13]2$/.test(x.f)) && (!dName || !/\/[13]4$/.test(x.f))), ...(two ? [...lifeOf(two[0], 0), ...lifeOf(two[1], 140)] : lifeOf(p, 0))];
    const altOf = (x) => x.alt || `${p.name} ${x.cap || "사진"}`; // 사진 설명글: 공룡 이름 먼저
    const len = (x) => (x.dims && x.dims[0]) || 0;
    const facts = (x) => `<ul class="axfacts">${[sizeShort(x), x.parts && `부품 ${x.parts}개`, x.glue && x.glue.startsWith("필요 없음") && "접착제 없음", ...String(x.age || "").split(", ")].filter(Boolean).map((t) => `<li>${esc(t)}</li>`).join("")}</ul>`;
    // 색 견본: 모든 구매 상자의 data-opt 를 함께 바꾼다 (adeuk.js). 사진은 색별 사진이 있으면 바꿔 끼운다: assets/shop/adeuk/<slug>/color-<키>-1600.webp
    const cbase = (x) => { const b = x.f.split("/").pop(); return (x.day ? x.day === 1 && dayF(p, "lux-c-fossil-1600") : (CPH[p.slug] || []).includes(b)) ? ` data-cbase="${x.f}"` : ""; };
    const cphoto = (k) => { const f = `/assets/shop/adeuk/${p.slug}/color-${k}-1600.webp`; return existsSync(join(ROOT, f)) ? f : ""; };
    const swatches = `<fieldset class="axsw" data-swatches><legend>색상 <b data-swname>${esc(ADEUK_COLORS[0].n)}</b> <span class="axsw__mto" data-swmto hidden>주문 제작</span> <span class="axsw__st" data-swst></span></legend>
<div class="axsw__l">${ADEUK_COLORS.map((c, i) => `<label class="axsw__o" title="${esc(c.n)}"><input type="radio" name="axc" value="${esc(c.n)}" data-k="${c.k}" data-hex="${c.hex}" data-note="${esc(p.pins === 0 ? c.note.replace(" 안쪽 금속 핀이 은은하게 비쳐요.", "") : c.note)}"${c.mto ? ' data-mto="1"' : ""}${cphoto(c.k) ? ` data-photo="${cphoto(c.k)}"` : ""}${i ? "" : " checked"}><span class="axsw__dot axsw__dot--${c.k}" style="--c:${c.hex}"></span><span class="sr">${esc(c.n)}${c.mto ? " (주문 제작)" : ""}</span>${c.mto ? '<span class="axsw__tag" aria-hidden="true">주문 제작</span>' : ""}</label>`).join("")}</div>
<p class="axsw__note" data-swnote>${esc(ADEUK_COLORS[0].note)}</p></fieldset>`;
    const sw3d = `<div class="ax3dsw" role="group" aria-label="3D 보기 색 고르기">${ADEUK_COLORS.map((c, i) => `<button type="button" data-sw3d="${c.k}" aria-pressed="${i ? "false" : "true"}" title="${esc(c.n)}"><span style="--c:${c.hex}" class="axsw__dot axsw__dot--${c.k}"></span><span class="sr">${esc(c.n)}</span></button>`).join("")}</div>`;
    // 실제 동물 이야기 '진짜 ○○는요'
    const R = p.real, josa = (w) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c % 28 ? "은" : "는"; };
    const kitN = (() => { const m = String(p.scale || "").match(/^1\s*:\s*([\d.]+)/); if (m) return Math.round(+m[1]); if (!R || !R.lenM || R.pose || !len(p)) return 0; return Math.round((R.lenM * 1000) / len(p)); })();
    const T0 = 252, tpos = (ma) => { const P = [[252, 0], [201, 22], [145, 46], [66, 82], [0, 100]]; for (let i = 1; i < P.length; i++) if (ma >= P[i][0]) { const [a, x] = P[i - 1], [b, y] = P[i]; return x + ((a - ma) / (a - b)) * (y - x); } return 100; };
    const amM = R ? R.lenM || (p.code === "MM" ? 3 : p.code === "QZ" ? 10.5 : 0) : 0;
    const realSec = R ? `<section class="axw axreal" id="real"><h2 class="axr">진짜 ${esc(R.ko)}${josa(R.ko)}요</h2>${R.kind ? `<p class="axreal__kind axr">${esc(R.kind)}</p>` : ""}
<ul class="axreal__g">${[["살던 때", R.when], ["살던 곳", R.where], [p.code === "QZ" ? "날개 편 길이" : p.code === "MM" ? "어깨 높이" : "몸길이", R.len.replace(/^(날개 편 길이|어깨 높이) /, "")], ["몸무게", R.wt], ["먹이", R.food]].map(([k, v]) => `<li class="axtile axr"><p class="axtile__k">${k}</p><p class="axreal__v">${esc(v)}</p></li>`).join("")}</ul>
<p class="axreal__fun axr">${esc(R.fun)}</p>${R.pose ? `<p class="axreal__note axr">${esc(R.pose)}</p>` : ""}
${kitN ? `<p class="axreal__kit axr">이 키트는 실제의 <b>약 1/<span data-cu="${kitN}">${kitN}</span></b> 크기예요.</p>` : ""}${R.note ? `<p class="axreal__note axr">${esc(R.note)}</p>` : ""}
<details class="axf axf--in"><summary>더 보기</summary><div class="axreal__time axr" aria-label="살던 때: ${esc(R.when)}"><div class="axreal__bar"><span style="--a:${tpos(R.ma[0]).toFixed(1)}%;--b:${Math.max(tpos(R.ma[1]), tpos(R.ma[0]) + 1.2).toFixed(1)}%"></span></div>
<ol><li style="--x:0%">트라이아스기</li><li style="--x:22%">쥐라기</li><li style="--x:46%">백악기</li><li style="--x:82%">그 뒤</li><li style="--x:100%">지금</li></ol></div>
${amM ? `<div class="axreal__size axr"><p class="axtile__k">사람과 견주면</p><ol class="axb"><li class="axb__phone"><span class="axb__n">사람</span><span class="axb__bar"><i style="--w:${((1.7 / Math.max(amM, 1.7)) * 100).toFixed(1)}%"></i></span><span class="axb__v">약 1.7 m</span></li><li><span class="axb__n">${esc(R.ko)}</span><span class="axb__bar"><i style="--w:100%"></i></span><span class="axb__v">${esc(R.len.replace(/^(날개 편 길이|어깨 높이) /, ""))}</span></li></ol></div>` : ""}${R.src ? `<p class="axreal__note axr">자료: ${R.src.map(([n, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(n)}</a>`).join(", ")}</p>` : ""}</details></section>` : "";
    const buyArea = !two ? `<p class="axpick">고른 색 <b data-pickn>${esc(ADEUK_COLORS[0].n)}</b><button type="button" data-tosw>바꾸기</button></p>` + facts(p) + buyBox(p, "adeuk") : `<div class="sz" role="radiogroup" aria-label="크기 고르기">${two.map((x) => `<button type="button" role="radio" aria-checked="${x === p}" data-sz="${x.big ? 140 : 100}" data-len="${len(x)}"><b>${x.big ? "140% 큰 판" : "기본 크기"}</b><span>${esc(sizeShort(x) || (x.big ? "1.4배" : ""))}</span></button>`).join("")}</div>
<p class="axpick">고른 색 <b data-pickn>${esc(ADEUK_COLORS[0].n)}</b><button type="button" data-tosw>바꾸기</button></p>
${two.map((x) => `<div data-szbox="${x.big ? 140 : 100}"${x === p ? "" : " hidden"}>${facts(x)}${buyBox(x, "adeuk")}</div>`).join("\n")}`;
    const rows = [["완성 크기", p.sizeNote], ["축척", p.scale], ["레진 부품", p.parts && `${p.parts}개`], ["받침판", [plMm(p.plate), plNote(p.plateNote)].filter(Boolean).join(" · ")],
      ["스테인리스 핀", p.pins && `${p.pins}개 — ${memo(p.pinsDetail)}`], ["받침봉", p.rods ? `${p.rods}개 — ${memo(p.rodsDetail)}` : ""], ["완성 무게", p.weight && `${memo(p.weight).replace(/^약 /, "약 ")} g`.replace(/g g$/, "g").replace(/\(핀 제외\) g/, "g (핀 제외)")],
      ["접착제", p.glue], [/,/.test(p.age) ? "권장 연령 · 난이도" : "권장 연령", p.age], ["조립 시간", p.time], ["실제 크기", p.realLen], ["살았던 시대", p.era], ["색상", `${ADEUK_COLORS.map((c) => c.n).join(" · ")} (기본 ${ADEUK_COLORS[0].n})`]].filter(([, v]) => v);
    const box = [`레진 부품 ${p.parts}개`, p.pins && `스테인리스 핀 ${p.pins}개 (여분 포함)`, p.rods && `받침봉 ${p.rods}개`, plOne(p)].filter(Boolean);
    const age = (x) => eraOf(x) || "", idx = A.indexOf(p), rest = A.filter((x) => x.slug !== p.slug && x.code !== p.code && !x.big);
    const rot = [...rest].sort((a, b) => (A.indexOf(a) < idx) - (A.indexOf(b) < idx) || A.indexOf(a) - A.indexOf(b)); // 이 상품 바로 뒤부터 한 바퀴: 모든 키트가 고르게 추천된다
    const same = age(p) ? rot.filter((x) => age(x) === age(p)) : [];
    const others = [...new Set([...same, ...[...rot].sort((a, b) => b.ready - a.ready || (age(a) === "백악기") - (age(b) === "백악기"))])].slice(0, 4); // 같은 시대 먼저, 모자라면 수가 적은 시대부터 (매머드가 빠지지 않게)
    const R0 = p.real, dino = !(R0 && R0.kind), mdesc = R0 ? `${p.base} 화석 피규어, ${dino ? "공룡 뼈" : "뼈"} 조립 키트, 아득. ${R0.intro.split(". ")[0].replace(/\.$/, "")}. ${p.pins === 0 ? "꼬리를 끼우고 받침봉에 세워요." : "번호 새긴 뼈를 핀으로 끼워 세워요."}` : p.desc;
    const seoT = `${p.base} 화석 피규어, ${dino ? "공룡 뼈" : "뼈"} 조립 키트${p.big ? " 140% 큰 판" : ""} | 아득`; // 검색 결과 제목 (화면의 상품 이름은 그대로)
    const kw = [...new Set([`${p.base} 피규어`, `${(R0 && R0.ko) || p.base} 피규어`, `${(R0 && R0.ko) || p.base} 화석`, `${(R0 && R0.ko) || p.base} 모형`, dino ? "공룡 피규어" : "", dino ? "공룡 화석 모형" : "", dino ? "공룡 뼈 조립 키트" : "화석 골격 모형", "화석 골격 조립 키트", "골격 모형", p.sci || ""].filter(Boolean))].join(", ");
    const ld = { "@type": LD_PROD, name: p.title, ...(p.sci ? { alternateName: p.sci } : {}), description: mdesc, sku: p.sku, brand: { "@type": "Brand", name: "아득 (Adeuk)" }, image: ph.slice(0, 4).map((x) => SHOP + x.f + "-1600.webp"), category: "화석 골격 조립 키트", keywords: kw, material: p.pins === 0 ? "레진, 스테인리스 받침봉, PLA 받침판" : "레진, 스테인리스 핀, PLA 받침판",
      ...(R0 ? { about: { "@type": "Thing", name: R0.ko, alternateName: R0.sci, sameAs: [`https://ko.wikipedia.org/wiki/${encodeURIComponent(R0.wiki[0])}`, `https://en.wikipedia.org/wiki/${encodeURIComponent(R0.wiki[1].replace(/ /g, "_"))}`] } } : {}) };
    // 3D 파일: 기본판 <이름>.bin, 140% 의 모양이 다르면 <이름>-140.bin. ?v= 파일이 바뀌면 주소도 바뀐다 (Cloudflare 7일 캐시를 건너뛰기)
    const mfile = (n) => { const f = `assets/models/${n}.bin`; return A_MODEL[p.code] && existsSync(join(ROOT, f)) ? `/${f}?v=${createHash("sha1").update(readFileSync(join(ROOT, f))).digest("hex").slice(0, 8)}` : ""; };
    const mdl = mfile(A_MODEL[p.code]), mdlB = two && mdl ? mfile(A_MODEL[p.code] + "-140") : "";
    const L0 = len(two ? two[0] : p), wide = ph.slice(1).find((x) => x.w >= x.h) || main;
    // 3D 보기가 안 될 때(모형 없음 · WebGL 없음): 사진 + 휴대폰과 같은 비율의 크기 그림 (단위 mm, 휴대폰 71.5 × 146.6)
    const H0 = (two ? two[0] : p).dims?.[2] || 0;
    const scl = L0 ? (() => { const g = 30, W = 71.5 + g + L0, Hh = Math.max(146.6, H0 || 0), bh = H0 || 18, sx = 71.5 + g;
      return `<figure class="axscale"><svg viewBox="-2 -2 ${(W + 4).toFixed(1)} ${(Hh + 4).toFixed(1)}" role="img" aria-label="휴대폰(높이 14.7 cm)과 ${esc(p.name)}(가로 ${cm(L0)}${H0 ? `, 높이 ${cm(H0)}` : ""}) 실제 크기 비율 그림">
<rect class="axscale__ph" x="0" y="${(Hh - 146.6).toFixed(1)}" width="71.5" height="146.6" rx="10"/><rect class="axscale__scr" x="4" y="${(Hh - 142.6).toFixed(1)}" width="63.5" height="138.6" rx="7"/>
<rect class="axscale__k" x="${sx}" y="${(Hh - bh).toFixed(1)}" width="${L0}" height="${bh}" rx="3"/></svg>
<figcaption><span>휴대폰 14.7 cm</span><span>${esc(p.name.replace(/ \(140%\)$/, ""))} 가로 ${cm(L0)}${H0 ? ` · 높이 ${cm(H0)}` : ""}</span></figcaption></figure>`; })() : "";
    // 뷰어 크기 단추: 기본, 140%(있을 때), 실제 크기(사람 170 cm 와 견줌)
    const nOf = (x) => { const m = String(x.scale || "").match(/^1\s*:\s*([\d.]+)/); if (m) return +m[1]; if (p.code === "BR") { const q = A.find((y) => y.code === "BQ"); return q && REAL.BQ ? (REAL.BQ.lenM * 1000) / len(q) : 0; } return R && R.lenM && len(x) ? (R.lenM * 1000) / len(x) : 0; };
    const base0 = two ? two[0] : p, vN = R ? nOf(base0) : 0, realLbl = R ? `실제 ${/^(날개|어깨)/.test(R.len) ? R.len : "몸길이 " + R.len}, 사람 170 cm` : "";
    const vsz = mdl ? `<div class="ax3dsz" role="group" aria-label="3D 보기 크기">${[[100, "100%", len(base0)], ...(two ? [[140, "140%", len(two[1])]] : [])].map(([v, t, l]) => `<button type="button" data-vsz="${v}" data-len="${l}" aria-pressed="${(p.big ? 140 : 100) === v}">${t}</button>`).join("")}${R && (vN || amM) ? `<button type="button" data-vsz="real" data-n="${vN ? vN.toFixed(2) : ""}" data-realmm="${amM * 1000}" data-lbl="${esc(realLbl)}" aria-pressed="false">실제 크기</button>` : ""}<button type="button" data-vsz="phone" aria-pressed="false">휴대폰과 비교</button></div>` : "";
    // 가까이 보기 (사진 설명 그대로), 받침판
    const head = ph.find((x) => x.cap === "머리 디테일"), shot3 = dName && dBack && head;
    const shots = shot3 ? `<section class="axw axshots axshots--3" id="detail"><h2 class="axr">가까이 보기</h2><p class="axsec__sub axr">작은 뼈 하나까지 나눠 만들었어요.</p><div class="axshots__g">${[dName, head, dBack].map((x, i) => `<figure class="axr"><img src="${x.f}-1600.webp" alt="${esc(p.name)} ${esc(x.cap)}" width="${x.w}" height="${x.h}" loading="lazy">${i ? "" : "<figcaption>이름을 새긴 받침판.</figcaption>"}</figure>`).join("")}</div></section>` : ph.length > 1 ? `<section class="axw axshots" id="detail"><h2 class="axr">가까이 보기</h2><p class="axsec__sub axr">작은 뼈 하나까지 나눠 만들었어요.</p><div class="axshots__g">${ph.slice(1).filter((x) => !/\/([13]4|[24][1-4])$/.test(x.f) && (!day0 || !/\/[13]2$/.test(x.f))).map((x) => `<figure class="axr"><img src="${x.f}-1600.webp" alt="${esc(p.name)} ${esc(x.cap)}" width="${x.w}" height="${x.h}" loading="lazy">${x.cap ? `<figcaption>${esc(x.cap)}</figcaption>` : ""}</figure>`).join("")}</div></section>` : "";
    // 제품 영상: assets/shop/video/<상품 주소 이름>.mp4 + .webp(표지) 두 파일만 넣으면 저절로 나온다 (허브가 확인한 720×1280, 소리 없는 영상)
    //   3D 로 만든 화면이라 실물 촬영이 아니라는 말을 꼭 붙인다. 재생 · 멈춤은 adeuk.js [data-axvid]
    // videos.json 에서 "of" 가 이 상품인 줄은 제품 영상 옆에 덧붙인다 (예: 그림자 영상)
    const vMore = Object.entries(VIDEOS).filter(([, v]) => v.of === p.slug);
    const vF = `assets/shop/video/${p.slug}`, vidSec = existsSync(join(ROOT, vF + ".mp4")) && existsSync(join(ROOT, vF + ".webp")) ? `<section class="axw axvid" id="video"><div class="axvid__in${vMore.length ? " axvid__in--2" : ""}"><div class="axvid__f"><div class="axvid__box" data-axvid><video src="/${vF}.mp4?v=${ver(vF + ".mp4")}" poster="/${vF}.webp?v=${ver(vF + ".webp")}" width="720" height="1280" muted loop playsinline preload="none" aria-label="${esc(p.name)} 3D 연출 영상, 소리 없음"></video><button type="button" class="axvid__b" data-axvid-b>재생</button></div>${VIDEOS[p.slug]?.cg ? `<small class="axcg">3D 연출 화면</small>` : ""}</div>${vMore.map(([k, v]) => { const f = `assets/shop/video/${k}`; return `<div class="axvid__f"><div class="axvid__box" data-axvid><video src="/${f}.mp4?v=${ver(f + ".mp4")}" poster="/${f}.webp?v=${ver(f + ".webp")}" width="720" height="1280" muted loop playsinline preload="none" aria-label="${esc(p.name)} 그림자 3D 연출 영상, 소리 없음"></video><button type="button" class="axvid__b" data-axvid-b>재생</button></div>${v.cg ? `<small class="axcg">3D 연출 화면</small>` : ""}</div>`; }).join("")}
<div class="axvid__t"><h2 class="axr">영상으로 보기</h2><p class="axsec__sub axr">실물 촬영이 아니라 3D로 만든 연출 화면이에요.</p></div></div></section>` : "";
    const duo = vidSec && mdl && !vMore.length; // PC 에서는 세로 영상과 3D 보기를 나란히 (tone.css .axduo)
    // 받침판 크기: 'cm 두 자리 + 두께' 로 짧게, mm 원래 값과 덧붙임 설명은 마우스를 올리면(title)
    const pm = String(p.plate || "").match(/^([\d.]+)\s*×\s*([\d.]+)\s*×\s*([\d.]+)/), c1 = (v) => (+v / 10).toFixed(1).replace(/\.0$/, "");
    const pSize = pm ? `약 ${c1(pm[1])} × ${c1(pm[2])} cm, 두께 ${c1(pm[3])} cm` : plMm(p.plate);
    const pTip = [plMm(p.plate), /한 조각/.test(p.plateNote || "") && "한 조각"].filter(Boolean).join(", ");
    const pWt = (String(p.plateNote || "").match(/약?\s*([\d.]+)\s*g/) || [])[1];
    const plate2 = ph.find((x) => /\/[13]4$/.test(x.f));
    const plateImg = dName ? { ...dName, alt: `${p.name} ${dName.cap}` } : plate2 ? { ...plate2, alt: `${p.name} ${plate2.cap}` } : { f: main.f, w: main.w, h: main.h, alt: `${p.name} 받침판` };
    const plateRows = [["크기", pSize], ["무게", pWt && `약 ${Math.round(+pWt)} g`], ["재료", "검정 PLA"], ["새긴 글자", p.sci ? `학명 ${p.sci}${R && R.when ? `와 살던 때` : ""}` : "학명 이름표"], ["세우는 방법", standOf(p)]].filter(([, v]) => v);
    const plateSec = `<section class="axw axplate" id="plate"><div class="axplate__in"><figure class="axplate__pic axr"><img src="${plateImg.f}-1600.webp" srcset="${plateImg.f}-640.webp 640w, ${plateImg.f}-1600.webp 1600w" sizes="(max-width: 760px) 100vw, 50vw" alt="${esc(plateImg.alt)}" width="${plateImg.w}" height="${plateImg.h}" loading="lazy" decoding="async"></figure>
<div class="axr"><p class="axtile__k">받침판</p><h2>이름을 새긴 받침판.</h2><p class="axsec__sub">모든 키트에 검정 받침판이 함께 와요. 골격을 세우고, 무엇인지 알려 줘요.</p><dl class="axplate__dl">${plateRows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd${k === "크기" && pTip ? ` title="${esc(pTip)}"` : ""}>${esc(v)}</dd></div>`).join("")}</dl></div></div></section>`;
    // 구글용 영상 정보. 올린 때와 길이는 shop/videos.json (영상을 새로 넣으면 한 줄 추가)
    const vI = VIDEOS[p.slug]; if (vidSec && !vI) throw new Error(`shop/videos.json 에 ${p.slug} 영상의 올린 때(at)와 길이(sec)를 적어 주세요`);
    const vLd = vidSec ? [{ "@type": "VideoObject", name: `${p.name} 화석 골격 조립 키트, 3D 연출 영상`, description: vI.d || `${p.name} 화석 골격 조립 키트의 뼈가 하나씩 맞춰져 완성되는 모습을 3D로 만든 연출 영상이에요. 실물 촬영이 아니에요.`, thumbnailUrl: [`${SHOP}/${vF}.webp?v=${ver(vF + ".webp")}`], uploadDate: vI.at, duration: `PT${vI.sec}S`, contentUrl: `${SHOP}/${vF}.mp4?v=${ver(vF + ".mp4")}`, inLanguage: "ko" }, ...vMore.map(([k, v]) => { const f = `assets/shop/video/${k}`; return { "@type": "VideoObject", name: `${p.name} 그림자, 3D 연출 영상`, description: `벽에 비친 그림자에서 ${p.name} 화석 골격 조립 키트가 드러나는 모습을 3D로 만든 연출 영상이에요. 실물 촬영이 아니에요.`, thumbnailUrl: [`${SHOP}/${f}.webp?v=${ver(f + ".webp")}`], uploadDate: v.at, duration: `PT${v.sec}S`, contentUrl: `${SHOP}/${f}.mp4?v=${ver(f + ".mp4")}`, inLanguage: "ko" }; })] : [];
    const fb = `<div class="ax3d__fb">${scl}<img src="${wide.f}-1600.webp" alt="${esc(p.name)} ${esc(wide.cap || "")}" width="${wide.w}" height="${wide.h}" loading="lazy"></div>`;
    page({ path: `/shop/adeuk/${p.slug}/`, noindex: aBase(p) !== p, brand: "adeuk", ax: true, mood: "day item", title: seoT, desc: mdesc.slice(0, 155), img: main.f + "-1600.webp", ld: [ld, ...vLd, faqLd(p, "adeuk")],
      crumbs: [["쇼핑몰", "/shop/"], ["아득", "/shop/adeuk/"], [p.name, `/shop/adeuk/${p.slug}/`]],
      body: `<nav class="axs" aria-label="${esc(p.name)} 메뉴"><div class="axs__in"><b class="axs__t">${esc(p.name.replace(/ \(140%\)$/, ""))}</b><div class="axs__l"><a href="#view">3D로 보기</a><a href="#real">진짜 이야기</a><a href="#spec">사양</a><a href="#notice">안내</a><a class="axs__buy" href="#buy">구매하기</a></div></div></nav>
<nav class="crumb axw" aria-label="현재 위치"><a href="/shop/adeuk/">아득</a> <span>/</span> ${esc(p.name)}</nav>
<section class="axpd axw"><div class="axpd__l"><div class="axpd__gal gal" data-gal><figure class="gal__main"${m0.day ? "" : ` style="--et:${(EDGE[m0.f] || ["#0b0b0c"])[0]};--eb:${(EDGE[m0.f] || ["", "#0b0b0c"])[1]}"`}><img${tall(m0)} src="${m0.f}-1600.webp" alt="${esc(p.name)} 화석 피규어 조립 키트, ${esc(m0.cap || "전체 모습")}" width="${m0.w}" height="${m0.h}" fetchpriority="high"${cbase(m0)}><figcaption>${esc(m0.cap)}</figcaption><span class="gal__cnote" data-cnote hidden>색상 미리보기 이미지</span></figure>
${swatches}<div class="gal__thumbs">${gal.map((x, i) => `<button type="button"${x.sz ? ` data-szbox="${x.sz}"${p.big ? "" : " hidden"}` : ""} data-src="${x.f}-1600.webp" data-cap="${esc(x.cap)}"${edge(x)}${i ? ` data-alt="${esc(altOf(x))}"` : ""}${x.h > x.w ? " data-tall" : ""}${cbase(x)} aria-label="${esc(altOf(x))}"${i ? "" : ' aria-current="true"'}><img${tall(x)} src="${x.f}-640.webp" alt="${esc(altOf(x))}" width="120" height="${Math.round((x.h * 120) / x.w)}" loading="lazy"></button>`).join("")}</div><p class="gal__cg">${CG_NOTE}</p></div>
<div class="axbox"><h2>상자 안에 든 것</h2><ul>${box.map((x) => `<li>${esc(x)}</li>`).join("")}</ul><p>뼈는 레진으로, 받침판은 검정 PLA로 만들어요.</p></div></div>
<div class="axpd__buy" id="buy"><p class="axpd__no">아득 표본 ${esc(p.code)}${p.big && !pair ? ", 140% 큰 판" : ""}</p><h1>${esc(p.name)}</h1>${p.sci ? `<p class="axpd__sci"><i lang="la">${esc(p.sci)}</i></p>` : ""}
<p class="axpd__desc">${esc(R ? R.intro : p.desc)}</p>${R && R.kind ? `<p class="axpd__kind">${esc(R.kind)}</p>` : ""}
${buyArea}
<p class="axsw__fine">화면의 색은 실제와 조금 다르게 보일 수 있어요. 색상 레진은 제작처 사정으로 바뀔 수 있고, 안 되면 바로 연락드려요.</p>
<p class="axpd__upd">업데이트 <time datetime="${kday}">${kday}</time></p></div></section>
${duo ? '<div class="axw axduo">' : ""}${vidSec}
<section class="axw ax3dsec" id="view">${mdl ? `<h2 class="axr" data-fbt="실제 크기 비교">돌려 보고, 크기를 재 보세요.</h2><p class="axsec__sub axr" data-fbt="옆의 휴대폰(14.7 cm)과 같은 비율로 그렸어요.">끌어서 돌리고, 두 손가락이나 휠로 당겨 볼 수 있어요. '휴대폰과 비교'를 누르면 71.5 × 146.6 mm 휴대폰이 같은 비율로 옆에 서요.</p>` : `<h2 class="axr">실제 크기 비교</h2><p class="axsec__sub axr">옆의 휴대폰(14.7 cm)과 같은 비율로 그렸어요. 3D 보기는 준비 중이에요.</p>`}
${vsz}<div class="ax3d${mdl ? "" : " is-fb"}" data-ax3d${mdl ? ` data-model="${mdl}"${mdlB ? ` data-model-big="${mdlB}"${p.big ? " data-big" : ""}` : ""}` : ""} data-len="${p.big ? len(p) || L0 : L0}">${mdl ? `<canvas aria-label="${esc(p.name)} 3D 보기 — 끌어서 돌릴 수 있어요" role="img"></canvas><p class="ax3d__hint" aria-hidden="true">끌어서 돌리기 · 당겨서 확대</p><p class="ax3d__len" data-ax3dlen></p>` : ""}${fb}</div>${mdl ? sw3d : ""}</section>${duo ? "</div>" : ""}
${realSec}
${shots}
<div class="axw axfs"><details class="axf"><summary>받침판</summary>${plateSec}</details>
<details class="axf"><summary>사양</summary><section class="axw axspec" id="spec"><div class="axtile"><p class="axtile__k">아득 소장품 ${esc(p.code)}</p><h2>${esc(p.name)}</h2>${p.sci ? `<p class="axspec__sci"><i lang="la">${esc(p.sci)}</i></p>` : ""}
<dl>${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${k === "스테인리스 핀" ? pinRows(v) : esc(keep(v))}</dd></div>`).join("")}</dl></div></section></details>
<details class="axf"><summary>조립 순서</summary><section class="axw axsteps"><h2 class="axr">세 단계면 완성.</h2><ol class="axsteps__l">
<li class="axtile axr"><span>1</span><h3>부품 확인</h3><p>상자를 열고 번호가 새겨진 뼈 ${p.parts ? p.parts + "개" : ""}${p.pins === 0 ? "와 받침봉을" : "와 핀을"} 확인해요.</p></li>
<li class="axtile axr"><span>2</span><h3>번호대로 끼우기</h3><p>${p.pins === 0 ? "꼬리를 몸통 홈에 맞춰 눌러 끼워요." : "배치 그림의 번호 순서대로 핀을 꽂아 뼈를 이어요."} 접착제는 쓰지 않아요.</p></li>
<li class="axtile axr"><span>3</span><h3>받침판에 세우기</h3><p>${p.rods ? "받침봉을 받침판에 꽂고 골격을 올리면 끝" : "받침판에 핀을 꽂고 발을 맞춰 끼우면 끝"}${p.time ? `. 보통 ${esc(p.time)}` : ""}.</p></li></ol></section></details></div>
${faq(p, "adeuk")}
${reviewSec(p.sku)}
<section class="axw axmore"><h2>${same.length >= 4 ? `같은 ${esc(age(p))}의 표본` : "함께 보면 좋은 표본"}</h2><ul class="axts">${others.map((x) => aCard(x, 9)).join("")}</ul></section>
${csInfo(p)}`,
    });
  }

  // ── 온등 (새 화면: 아득과 같은 검정 타일 집안 + 등불색 강조, body.ax.ox) ──────────
  // 사진: 드라이브 원본(S = 사양 카드에서 조명만 4:5 로 잘라 냄, H = 불 켠 렌더)을 <slug>-l.webp(880 폭) · <slug>-m.webp(카드 480 폭)로.
  //       tools/shop_import.py 가 dino-kits 의 사진_온등_원본/ 에서 만든다. 없으면 예전 작은 그림(p.photo). 몇몇은 메인 사이트의 방 장면 그림을 더 붙인다.
  const O_REN = new Set(["H02", "H05", "H07", "H08", "H11", "H15", "H21", "H23", "H24", "H28", "H30", "H52"]);
  const O_SCENE = { H02: "maebyeong", H11: "crown", H21: "chang", H28: "yunseul" };
  const oF = (p, s) => (existsSync(join(ROOT, `assets/shop/ondeung/${p.slug}-${s}.webp`)) ? `/assets/shop/ondeung/${p.slug}-${s}.webp` : "");
  const oBig = (p) => oF(p, "l") || p.photo;
  const oCardPic = (p) => oF(p, "m") || p.photo;
  const oDims = (p) => { const m = String(p.size || "").match(/(\d+)\s*×\s*(\d+)/); return m ? { d: +m[1], h: +m[2] } : null; };
  const oSize = (p) => { const x = oDims(p); return x ? `지름 ${cm(x.d)} · 높이 ${cm(x.h)}` : ""; };
  const sName = (k) => ONDEUNG_SERIES[k][0];
  const oCard = (p, i) => `<li class="oxc" data-cat="${esc(p.cat)}" data-s="${p.series}" data-c="${ONDEUNG_CATS.indexOf(p.cat)}" data-h="${(oDims(p) || {}).h || ""}" data-i="${O.indexOf(p)}"><a href="/shop/ondeung/${p.slug}/"><figure class="oxc__pic"><img src="${oCardPic(p)}" alt="${esc(onName(p))} 조명" width="600" height="750" loading="${i < 6 ? "eager" : "lazy"}"></figure>
<div class="oxc__txt"><p class="oxc__k">${esc(p.cat)}</p><h3>${esc(p.name)}</h3><p class="oxc__d">${esc(p.desc)}</p>${oSize(p) ? `<p class="oxc__m">${oSize(p)}</p>` : ""}<p class="oxc__price" data-price="${p.sku}"></p><span class="axt__go" aria-hidden="true">자세히 보기</span></div></a></li>`;
  const catS = (c) => (O.find((p) => p.cat === c) || {}).series, cats = ONDEUNG_CATS.filter((c) => O.some((p) => p.cat === c)).sort((a, b) => (catS(b) === "H") - (catS(a) === "H")); // 목록과 같은 순서: 유물부터
  const oBy = (c) => O.find((p) => p.code === c);
  const masters = [...O_REN].map(oBy).filter(Boolean);
  const oS = O.filter((p) => p.series === "S"), oH = O.filter((p) => p.series === "H");
  const sizedO = ["S01", "S03", "S02", "S28"].map(oBy).filter((p) => p && oDims(p));
  const maxO = Math.max(PHONE_MM, ...sizedO.map((p) => oDims(p).h));
  const oBar = (n, mm, cls) => `<li class="${cls || ""}"><span class="axb__n">${esc(n)}</span><span class="axb__bar"><i style="--w:${((mm / maxO) * 100).toFixed(1)}%"></i></span><span class="axb__v">${Math.round(mm)} mm</span></li>`;
  page({ path: "/shop/ondeung/", brand: "ondeung", ax: true, mood: "night list", title: "온등 | 한국 무늬 조명 · 문살 · 청자 · 첨성대 무드등", desc: "문살 · 청자 · 기와 · 첨성대처럼 한국의 무늬와 유물을 빛으로 옮긴 조명, 온등. 섬세하게 빚은 갓 사이로 빛이 번져요. 출시 알림을 받아 보세요.",
    img: "/assets/img/p3/ondeung-scene.webp", crumbs: [["쇼핑몰", "/shop/"], ["온등", "/shop/ondeung/"]],
    ld: [{ "@type": "ItemList", name: "온등 한국 무늬 조명", itemListElement: O.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: `${SHOP}/ondeung/${p.slug}/`, name: p.name })) }],
    head: `<link rel="stylesheet" href="/assets/shop/ondeung-shop.css?v=${ver("assets/shop/ondeung-shop.css")}"><script src="/assets/shop/ondeung-shop.js?v=${ver("assets/shop/ondeung-shop.js")}" defer></script>`,
    // 쇼핑몰 모양 (시안 B + C): 넓은 장면 → 무늬별 '전시실' 타일 → 왼쪽 필터 · 정렬이 있는 전체 조명 → 빛 · 크기 이야기 → 세트 · 출시 알림
    body: `<nav class="axs" aria-label="온등 메뉴"><div class="axs__in"><b class="axs__t">한국 무늬 조명</b><div class="axs__l"><a href="#collection">전체 조명</a><a href="#light">빛</a><a href="#size">크기</a><a class="axs__buy" href="#notify">출시 알림</a></div></div></nav>
<section class="nh nh--list"><img src="/assets/img/p3/ondeung-scene.webp" alt="한옥 방 창가 탁자 위에 켜 둔 온등 조명들" width="1000" height="611" fetchpriority="high"><div class="nh__t"><h1>유물을 빛으로,<br>무늬를 방 안으로.</h1><p>문살, 청자, 기와, 첨성대. 오래 보아 온 한국의 무늬를 갓으로 빚었어요.</p></div></section>
<section class="osh nwall" id="collection" aria-labelledby="col-t"><div class="osh__top"><h2 id="col-t" class="osh-h">전체 조명 <span class="cnt" data-osh-total>${O.length}</span></h2><p>무늬, 크기, 가격으로 골라 보세요. 지금은 출시 준비 중이에요.</p></div>
<div class="osh__mbar"><button type="button" class="osh__fbtn" aria-controls="osh-f" aria-expanded="false" data-osh-open><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M4 6h16M7 12h10M10 18h4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>필터<b data-osh-n hidden></b></button><div class="osh__sc"><div class="osh__chips" role="group" aria-label="무늬 바로 고르기"><button type="button" class="chip" aria-pressed="true" data-qc="">전체</button>${cats.map((c) => `<button type="button" class="chip" aria-pressed="false" data-qc="${ONDEUNG_CATS.indexOf(c)}">${esc(c)}</button>`).join("")}</div></div></div>
<div class="osh__lay"><aside class="osh__f" id="osh-f" aria-label="조명 거르기"><div class="osh__fhd"><b>필터</b><button type="button" class="osh__x" data-osh-close aria-label="필터 닫기">✕</button></div><form data-osh-form>
${["H", "S"].map((k) => `<fieldset><legend>${esc(sName(k))}</legend>${cats.filter((c) => O.find((p) => p.cat === c).series === k).map((c) => `<label><input type="checkbox" name="c" value="${ONDEUNG_CATS.indexOf(c)}"><span>${esc(c)}</span><i>${O.filter((p) => p.cat === c).length}</i></label>`).join("")}</fieldset>`).join("")}
<fieldset><legend>크기 (높이)</legend><label><input type="checkbox" name="h" value="s"><span>작은 것 · 15 cm 이하</span></label><label><input type="checkbox" name="h" value="m"><span>중간 · 15~25 cm</span></label><label><input type="checkbox" name="h" value="l"><span>큰 것 · 25 cm 넘게</span></label></fieldset>
<fieldset><legend>가격</legend><label><input type="checkbox" name="p" value="lo"><span>5만원 이하</span></label><label><input type="checkbox" name="p" value="mid"><span>5~10만원</span></label><label><input type="checkbox" name="p" value="hi"><span>10만원 넘게</span></label></fieldset>
<fieldset><legend>판매</legend><label><input type="checkbox" name="sale" value="1"><span>지금 살 수 있는 것만</span></label></fieldset></form>
<div class="osh__fft"><button type="button" class="osh__reset" data-osh-reset>모두 지우기</button><button type="button" class="axbtn osh__done" data-osh-close><span>조명 <span data-osh-cnt>${O.length}</span>개 보기</span></button></div></aside>
<div class="osh__main"><div class="osh__bar"><div class="osh__pills" data-osh-pills></div><p class="osh__cnt" aria-live="polite"><span data-osh-cnt>${O.length}</span>개 조명</p><label class="osh__sort"><span class="sr">정렬</span><select data-osh-sort><option value="">추천순</option><option value="pa">낮은 가격순</option><option value="pd">높은 가격순</option><option value="ha">작은 크기순</option><option value="hd">큰 크기순</option></select></label></div>
<ul class="oxgrid osh__grid" data-osh-list>${[...oH, ...oS].map(oCard).join("")}</ul><p class="osh__more" data-osh-more hidden><button type="button" class="btn btn--ghost">더 보기</button></p><p class="osh__empty" data-osh-empty hidden>맞는 조명이 없어요. <button type="button" data-osh-reset>필터 지우기</button></p></div></div></section>
<section class="axw oxlight" id="light"><div class="oxlight__in axr"><figure><img src="/assets/img/p3/ondeung-light.webp" alt="어두운 방에서 켠 온등 조명이 벽에 무늬 그림자를 드리운 모습" width="1000" height="625" loading="lazy"></figure>
<div class="oxlight__txt"><p class="axtile__k">켜는 순간</p><h2>낮에는 조형,<br>밤에는 무늬.</h2><p>불을 끄면 방 한쪽의 작은 조형물. 불을 켜면 살과 구멍 사이로 빛이 새어 나와 벽과 천장에 무늬가 번져요. 갓은 이음매 없이 한 번에 빚어요.</p></div></div></section>
${sizedO.length ? `<section class="axw axsize" id="size"><h2 class="axr">책상 위에서 얼마나 클까요?</h2><p class="axsec__sub axr">휴대폰 길이(147 mm)와 나란히, 같은 비율로 그린 높이예요. ${esc(sName("S"))}${(sName("S").charCodeAt(sName("S").length - 1) - 0xac00) % 28 ? "은" : "는"} 대부분 높이 15~20 cm 사이예요.</p>
<ol class="axb">${oBar("휴대폰", PHONE_MM, "axb__phone")}${sizedO.map((p) => oBar(p.name, oDims(p).h)).join("")}</ol></section>` : ""}
<section class="axw sets" id="sets" data-sets="ondeung" hidden><div class="axhead"><h2>세트</h2></div><ul class="sets__l"></ul></section>
<div id="notify" class="oxnt">${notifyBox("ondeung", "", "온등 전체")}</div>`,
  });
  for (const p of O) {
    const [sn, sd] = ONDEUNG_SERIES[p.series];
    const oi = O.indexOf(p), ring = [...O.slice(oi + 1), ...O.slice(0, oi)]; // 이 상품 바로 뒤부터 한 바퀴: 늘 목록 앞쪽만 추천되지 않게
    const catN = (x) => (O.filter((y) => y.cat === x.cat).length > 1 ? 1 : 0); // 같은 무늬가 하나뿐인 상품을 먼저 채운다
    const same = ring.filter((x) => x.cat === p.cat && x.code !== p.code);
    const oneCat = same.length >= 4; // 네 칸을 채운다. 같은 무늬가 모자라면 같은 시리즈에서 더하고 제목도 시리즈 이름으로
    const more = (oneCat ? same : same.concat(ring.filter((x) => x.series === p.series && x.cat !== p.cat && x.code !== p.code).sort((x, y) => catN(x) - catN(y)))).slice(0, 4);
    const shots = [[oBig(p), p.series === "H" ? "불을 켠 모습" : "갓의 짜임"], O_SCENE[p.code] && [`/assets/img/p3/ondeung-d-${O_SCENE[p.code]}.webp`, "방 안에 놓은 모습"]].filter((x) => x && x[0]);
    const main = shots[0];
    const dm = oDims(p);
    const facts = [p.cat + " 무늬", sn, dm && `지름 ${cm(dm.d)} × 높이 ${cm(dm.h)}`].filter(Boolean);
    const rows = [["시리즈", `${sn} — ${sd}`], ["무늬", p.cat], dm && ["크기", `지름 ${dm.d} × 높이 ${dm.h} mm`], p.lid && ["전구 가림 뚜껑", `지름 ${p.lid.replace(/mm/, " mm")}`], ["만드는 법", "이음매 없이 한 번에 빚은 갓"], ["상품 번호", p.code]].filter(Boolean);
    page({ path: `/shop/ondeung/${p.slug}/`, brand: "ondeung", ax: true, mood: "night item", title: `${p.name}, ${p.cat} 무늬 무드등 조명 | 온등`, desc: `${p.name}: ${p.desc}. 한국의 무늬를 빛으로 빚은 온등 조명이에요. 지금 시험 제작 중이며, 출시 알림을 신청할 수 있어요.`.slice(0, 158),
      img: main ? main[0] : p.photo, crumbs: [["쇼핑몰", "/shop/"], ["온등", "/shop/ondeung/"], [p.name, `/shop/ondeung/${p.slug}/`]],
      ld: [{ "@type": LD_PROD, name: onName(p), description: p.desc, sku: p.sku, brand: { "@type": "Brand", name: "온등" }, image: shots.map((x) => SHOP + x[0]), category: "조명", keywords: [`${p.name} 조명`, `${p.cat} 무늬 조명`, "한국 전통 무늬 무드등", "전통 조명", "인테리어 조명"].join(", "), ...(ONREAL[p.slug] ? { about: { "@type": "Thing", name: ONREAL[p.slug].ko, sameAs: ONREAL[p.slug].src[1] } } : {}) }, faqLd(p, "ondeung")],
      body: `<nav class="axs" aria-label="${esc(p.name)} 메뉴"><div class="axs__in"><b class="axs__t">${esc(p.name)}</b><div class="axs__l"><a href="#spec">사양</a><a href="#how">켜는 법</a><a href="#faq">질문</a><a class="axs__buy" href="#buy">구매하기</a></div></div></nav>
<nav class="crumb axw" aria-label="현재 위치"><a href="/shop/ondeung/">온등</a> <span>/</span> <a href="/shop/ondeung/#s-${p.series}">${esc(sn)}</a> <span>/</span> ${esc(p.name)}</nav>
<section class="axpd axw oxpd"><div class="axpd__gal gal" data-gal><figure class="gal__main">${main ? `<img src="${main[0]}" alt="${esc(onName(p))} — ${esc(main[1])}" width="600" height="750" fetchpriority="high">` : ""}<figcaption>${main ? esc(main[1]) : ""}</figcaption></figure>
${shots.length > 1 ? `<div class="gal__thumbs">${shots.map((x, i) => `<button type="button" data-src="${x[0]}" data-cap="${esc(x[1])}" aria-label="${esc(x[1])}"${i ? "" : ' aria-current="true"'}><img src="${x[0]}" alt="" width="120" height="150" loading="lazy"></button>`).join("")}</div>` : ""}<p class="gal__cg">${CG_NOTE}</p></div>
<div class="axpd__buy" id="buy"><p class="axpd__no">${esc(p.code)} · ${esc(p.cat)} 무늬</p><h1>${esc(p.name)}</h1>
<p class="axpd__desc">${esc(p.desc)}</p>
<ul class="axfacts">${facts.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>
${buyBox(p, "ondeung")}
<div class="axbox"><h2>${p.series === "S" ? "매일 켜 두는 무늬 조명" : "빛으로 옮긴 유물"}</h2><p class="oxbox__t">${p.series === "S" ? "가는 살이 겹겹이 엮인 갓이라, 불을 켜면 살 사이로 빛이 고르게 번져요." : "형태와 무늬를 두께로 새겨, 얇은 곳은 밝게 두꺼운 곳은 어둡게 빛이 비쳐요."}</p></div></div></section>
${dm ? `<section class="axw axsize oxsz"><h2 class="axr">손에 쥐면 이만해요.</h2><p class="axsec__sub axr">휴대폰 길이(147 mm)와 같은 비율로 그렸어요.</p>
<ol class="axb">${[["휴대폰", PHONE_MM, "axb__phone"], ["높이", dm.h], ["지름", dm.d]].map(([n, mm, c]) => `<li class="${c || ""}"><span class="axb__n">${n}</span><span class="axb__bar"><i style="--w:${((mm / Math.max(PHONE_MM, dm.h, dm.d)) * 100).toFixed(1)}%"></i></span><span class="axb__v">${Math.round(mm)} mm</span></li>`).join("")}</ol></section>` : ""}
<section class="axw axsteps" id="how"><h2 class="axr">켜는 법은 간단해요.</h2><ol class="axsteps__l">
<li class="axtile axr"><span>1</span><h3>전구 끼우기</h3><p>받침에 전구를 끼워요.</p></li>
<li class="axtile axr"><span>2</span><h3>갓 씌우기</h3><p>무늬 갓을 받침 위에 살며시 올려요.</p></li>
<li class="axtile axr"><span>3</span><h3>불 켜기</h3><p>불을 켜면 무늬가 방 안에 번져요. 어두울수록 또렷해요.</p></li></ol></section>
<section class="axw axspec" id="spec"><div class="axtile"><p class="axtile__k">온등 ${esc(p.code)}</p><h2>${esc(p.name)}</h2>
<dl>${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("")}</dl></div></section>
${onReal(p)}
${faq(p, "ondeung")}
${reviewSec(p.sku)}
<section class="axw axmore"><h2>${oneCat ? `${esc(p.cat)} 무늬 더 보기` : `${esc(sn)} 더 보기`}</h2><ul class="oxgrid oxgrid--more">${more.map(oCard).join("")}</ul></section>`,
    });
  }

  // ── 입점 브랜드 목록 · 상품 페이지 (shop/partners.json, 온등과 같은 검정 타일 틀) ─────
  for (const b of PB) {
    const B = BRAND[b.k], pCard = (p, i) => `<li class="oxc"><a href="/shop/${b.k}/${p.slug}/"><figure class="oxc__pic">${p.photo ? `<img src="${p.photo}" alt="${esc(b.name)} ${esc(p.name)}" width="600" height="750" loading="${i < 6 ? "eager" : "lazy"}">` : ""}</figure>
<div class="oxc__txt"><p class="oxc__k">${esc(b.name)}</p><h3>${esc(p.name)}</h3><p class="oxc__d">${esc(p.desc || "")}</p><p class="oxc__price" data-price="${p.sku}"></p><span class="axt__go" aria-hidden="true">자세히 보기</span></div></a></li>`;
    page({ path: `/shop/${b.k}/`, brand: b.k, ax: true, title: `${b.name} | 유어팀 쇼핑몰 입점 브랜드`, desc: `${b.name}${B.kind ? " — " + B.kind : ""}. ${B.line} 유어팀 쇼핑몰에서 만나 보세요.`.slice(0, 158),
      img: b.items[0].photo, crumbs: [["쇼핑몰", "/shop/"], [b.name, `/shop/${b.k}/`]],
      ld: [{ "@type": "ItemList", name: b.name, itemListElement: b.items.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: `${SHOP}/${b.k}/${p.slug}/`, name: p.name })) }],
      body: `<section class="axhero"><p class="axhero__k ax-rise">${esc(B.kind || "입점 브랜드")}</p><h1 class="ax-rise">${esc(b.name)}</h1>${B.line ? `<p class="axhero__sub ax-rise">${esc(B.line)}</p>` : ""}</section>
<section class="axw axmore" id="collection"><ul class="oxgrid">${b.items.map(pCard).join("")}</ul></section>
<section class="axw"><p class="axsec__sub">${esc(b.name)} 상품은 유어팀이 위탁받아 판매해요. 주문 · 결제 · 교환 · 환불은 유어팀 쇼핑몰에서 똑같이 처리돼요.</p></section>`,
    });
    for (const p of b.items) page({ path: `/shop/${b.k}/${p.slug}/`, brand: b.k, ax: true, title: `${p.name} | ${b.name}`, desc: `${b.name} ${p.name}: ${p.desc || ""}`.slice(0, 158), img: p.photo,
      crumbs: [["쇼핑몰", "/shop/"], [b.name, `/shop/${b.k}/`], [p.name, `/shop/${b.k}/${p.slug}/`]],
      ld: [{ "@type": LD_PROD, name: `${b.name} ${p.name}`, description: p.desc || "", sku: p.sku, brand: { "@type": "Brand", name: b.name }, ...(p.photo ? { image: [SHOP + p.photo] } : {}), ...(B.kind ? { category: B.kind } : {}) }],
      body: `<nav class="crumb axw" aria-label="현재 위치"><a href="/shop/${b.k}/">${esc(b.name)}</a> <span>/</span> ${esc(p.name)}</nav>
<section class="axpd axw oxpd"><div class="axpd__gal gal"><figure class="gal__main">${p.photo ? `<img src="${p.photo}" alt="${esc(b.name)} ${esc(p.name)}" width="600" height="750" fetchpriority="high">` : ""}</figure></div>
<div class="axpd__buy" id="buy"><p class="axpd__no">${esc(b.name)}</p><h1>${esc(p.name)}</h1><p class="axpd__desc">${esc(p.desc || "")}</p>
${buyBox(p, b.k)}<p class="axsec__sub">판매 · 결제 · 교환 · 환불: 유어팀 (위탁판매) · 만든 곳: ${esc(b.name)}</p></div></section>
${reviewSec(p.sku)}`,
    });
  }

  // ── 쇼핑몰 첫 화면 (브랜드 모음 · 아득 · 온등 화면과 같은 검정 타일 집안) ──────────
  // 브랜드가 늘면 HB 에 한 줄만 더하면 첫 화면 브랜드 칸 · 검색에 저절로 들어간다.
  const HB = [
    { k: "adeuk", logo: "/assets/shop/brand/adeuk-ivory.png", lw: 56, items: aSorted, card: aCard, pic: (tx.photos.find((x) => x.cap === "책상 위") || tx.photos[0]).f + "-1600.webp", href: "/shop/adeuk/" },
    { k: "ondeung", logo: "/assets/shop/brand/ondeung-ivory.png", lw: 48, items: O, card: oCard, pic: "/assets/img/p3/ondeung-set.webp", href: "/shop/ondeung/" },
  ];
  for (const b of PB) HB.push({ k: b.k, logo: b.logo || "", lw: 48, items: b.items, href: `/shop/${b.k}/`, partner: true }); // 입점 브랜드 (shop/partners.json)
  // 선물 추천 — 쓰임새 칩. 상품표에 있는 사실(브랜드 · 길이 · 부품 수 · 시리즈 · 무늬)로만 고른다. 가격대 칩은 화면이 지금 가격으로 나눈다(adeuk.js).
  //   아득 권장 연령은 만 14세 이상이라 아이 선물이라고 부르지 않고, '공룡 좋아하는 분께'에는 어린이용 제품이 아니라는 말을 꼭 붙인다 (2026-12-22 사장님: 보호자와 함께 조립이라는 말은 쓰지 않는다).
  const aLen = (p) => (p.dims && p.dims[0]) || 0;
  const GIFT = [
    ["fan", "공룡 좋아하는 분께", "책상 위에 두는 공룡 화석이에요. 어린이용 제품이 아니라 만 14세 이상을 위한 수집용 모형이에요.", (p, k) => k === "adeuk" && aLen(p) > 0 && aLen(p) <= 650 && (p.parts || 0) <= 20],
    ["home", "집들이", "거실 · 현관에 두면 이야깃거리가 되는 물건.", (p, k) => k === "ondeung" || aLen(p) >= 450],
    ["desk", "책상 위", "모니터 옆에 두기 좋은 크기 — 아득은 길이 40 cm 이하, 온등은 전구 조명.", (p, k) => (k === "adeuk" ? aLen(p) > 0 && aLen(p) <= 400 : p.series === "S")],
    ["easy", "입문용", "처음 만들어 보는 분께 — 부품 10개 이하 키트, 기본 무늬 조명.", (p, k) => (k === "adeuk" ? (p.parts || 0) > 0 && p.parts <= 10 : p.cat === "기본")],
  ];
  const gOf = (p, k) => GIFT.filter((g) => g[3](p, k)).map((g) => g[0]).join(" ");
  // 검색용 가벼운 목록 (첫 화면 검색 상자가 읽는다): 카드 하나 = 한 줄. 이름 · 브랜드 · 종류 · 학명 · 영어 이름 · 무늬 · 시리즈
  //   SYN: 손님이 자주 쓰는 별명과 틀리기 쉬운 이름 (화면에는 안 보이고 검색에만 쓴다)
  const SYN = { TR: "티렉스 티라노", TX: "티렉스 티라노", GG: "기가노토", BQ: "브라키오 목긴공룡", BR: "브라키오 목긴공룡", DN: "랩터 렙터", DP: "디플로도커스 목긴공룡", VR: "랩터 렙터 벨로시랩터 벨로시렙터 벨로키렙터 벨로시라프토르", ST: "스테고", SP: "스피노", AK: "앙킬로", CA: "카르노", QZ: "케찰 익룡", MM: "맘모스", TC: "트리케라" };
  const syn = (p) => SYN[(p.sku.match(/^ADEUK-([A-Z]{2})/) || [])[1]] || "";
  const sIdx = [...aSorted.map((p) => ({ s: p.sku, k: [BRAND.adeuk.ko, BRAND.adeuk.kind, "공룡", p.sci, p.en, syn(p), "선물", aPair(p) && "140% 큰 판"].filter(Boolean).join(" ") })),
    ...O.map((p) => ({ s: p.sku, k: [BRAND.ondeung.ko, BRAND.ondeung.kind, "조명", "무드등", "램프", "전등", !/펜던트/.test(p.name) && "스탠드", "선물", p.cat, p.desc, ONDEUNG_SERIES[p.series][0], p.code].filter(Boolean).join(" ") }))];
  writeFileSync(join(DIST, "shop", "search.json"), JSON.stringify(sIdx));
  const HPICK = [...["t-rex-roaring", "triceratops", "giganotosaurus", "carnotaurus", "ankylosaurus", "velociraptor"].map((x) => aSorted.find((p) => p.slug === x)).filter(Boolean), ...aSorted].filter((p, i, a) => a.indexOf(p) === i); // 첫 화면 아득 대표 8점(앞의 6점 + 목록 순서)
  const hCard = (p, b) => { const isA = b.k === "adeuk", img = isA ? dayPic(p) : b.partner ? p.photo : oCardPic(p), url = isA ? `/shop${aUrl(p)}` : `/shop/${b.k}/${p.slug}/`, g = gOf(p, b.k);
    return `<li class="hc" data-sku="${p.sku}"${isA && aPair(p) ? ` data-alt="${aPair(p).sku}"` : ""}${g ? ` data-g="${g}"` : ""}><a href="${url}"><figure class="hc__pic${isA ? " hc__pic--a" : ""}"><img src="${img}"${isA ? daySet(p, "(max-width: 760px) 50vw, 33vw") : ""} alt="${esc(isA ? `${BRAND[b.k].ko} ${p.name}` : onName(p))}" loading="lazy"></figure>
<div class="hc__txt"><p class="hc__b">${esc(BRAND[b.k].ko)}</p><h3>${esc(p.name)}</h3><p class="hc__price" data-price="${p.sku}"${isA && aPair(p) ? ` data-alt="${aPair(p).sku}"` : ""}></p></div></a></li>`; };
  const HLAMP = ["H05", "H02", "H07", "H21", "H08", "H01", "H30", "H28"].map(oBy).filter(Boolean); // 첫 화면 온등 대표작
  const picks = (n, partnersOnly) => HB.filter((b) => !partnersOnly || b.partner).map((b, i) => `<section class="axw hsec hpick htab"${i || n < 8 ? "" : ' id="brands"'}>${b.pic && n === 8 ? `<a class="hpick__pic hpick__pic--${b.k}" href="${b.href}" tabindex="-1" aria-hidden="true"><img src="${b.pic}" alt="" loading="lazy"></a>` : ""}<div class="hpick__h"><h2>${esc(BRAND[b.k].ko)}<small>${esc(BRAND[b.k].kind)}</small></h2><a class="axlink" href="${b.href}">전체 ${b.items.length}종 보기</a></div><ul class="hgrid">${(b.k === "ondeung" ? masters.filter((p) => p.series === "H") : b.k === "adeuk" ? HPICK : b.items).slice(0, n).map((p) => hCard(p, b)).join("")}</ul></section>`).join("\n"); // 브랜드마다 대표 n점. 첫 화면은 8점, 빈 장바구니와 없는 페이지는 4점
  page({ path: "/shop/", brand: "", ax: true, mood: "day home", title: "공룡 화석 피규어 아득, 한국 무늬 무드등 온등 | 유어팀 쇼핑몰", desc: "유어팀이 직접 디자인하고 만드는 브랜드 쇼핑몰. 공룡 화석 피규어를 직접 조립하는 화석 골격 조립 키트 아득, 한국 무늬 무드등 온등을 한곳에서 만나 보세요.",
    img: tx.photos[0].f + "-1600.webp",
    // 첫 화면 순서: 배너(관리자 배너가 앞에 붙음) → 검색 → 베스트 → 지금 구매 → 선물 추천 → 후기 → 브랜드마다 대표 몇 점 → 세트 → 출시 알림 (2026-12-22 사장님 '조잡하다' → 바로가기 · 탭 · 이야기 · 곧 출시 칸을 덜어냄, 검색 칸은 돋보기를 누르면 열림)
    //   [data-home-*] 칸은 adeuk.js 가 /api/shop/catalog(urShopData)를 받은 뒤 채운다. 자료가 없으면 그 칸은 숨긴 채로 둔다.
    //   카드는 '지금 구매' 목록(모든 상품 카드가 들어 있음)에서 복사해 쓴다 — 가격 표시 · 링크가 한 곳에서 나온다.
    body: `<section class="hslides" aria-roledescription="배너" aria-label="이번 소식"><div class="hslides__track" data-slides tabindex="0">
<a class="hslide dh dh--home" href="/shop/adeuk/">${dayHero(aSorted[0])}<div class="dh__t"><h1>6,600만 년을 건너,<br>책상 위로.</h1><p>화석 골격 조립 키트, 아득</p></div><div class="dh__b"><span><b>${esc(aSorted[0].name)}</b><span class="dh__pr" data-price="${aSorted[0].sku}"${aPair(aSorted[0]) ? ` data-alt="${aPair(aSorted[0]).sku}"` : ""}></span></span><span class="axbtn">아득 둘러보기</span></div></a>
</div><div class="hslides__dots" data-dots></div></section>
<section class="axw hsearch" id="search" role="search" aria-label="상품 검색"><form class="hsearch__f" action="/shop/" method="get" data-search>
<label class="sr" for="hq">상품 검색</label><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="m16 16 4.5 4.5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
<input id="hq" name="q" type="search" placeholder="공룡 이름, 무늬, 브랜드로 찾기" autocomplete="off" enterkeyhint="search" maxlength="40" aria-describedby="hq-msg"><button type="submit" class="hsearch__go">검색</button></form>
<p class="hsearch__msg" id="hq-msg" role="status" aria-live="polite"></p><ul class="hgrid" data-search-res hidden></ul></section>
<section class="axw hsec" data-home-best hidden aria-labelledby="hb-t"><div class="axhead"><h2 id="hb-t">베스트</h2><p class="axsec__sub">최근 30일 동안 많이 주문하고 후기를 남긴 상품이에요.</p></div><ol class="hgrid hgrid--rank"></ol></section>
<section class="axw hsec" data-home-sale hidden aria-labelledby="hs-t"><div class="axhead"><h2 id="hs-t">지금 구매할 수 있어요</h2><p class="axsec__sub">주문을 받으면 한 점씩 만들어 보내요.</p></div>
<ul class="hgrid">${HB.map((b) => b.items.map((p) => hCard(p, b)).join("")).join("")}</ul></section>
<section class="axw hsec hgift" data-home-gift hidden aria-labelledby="hg-t"><div class="axhead"><h2 id="hg-t">선물 추천</h2></div>
<div class="hgift__f"><div class="chips hgift__c" role="group" aria-label="누구에게 · 어디에"><button type="button" class="chip" aria-pressed="true" data-gp="">전체</button>${GIFT.map(([k, n]) => `<button type="button" class="chip" aria-pressed="false" data-gp="${k}">${esc(n)}</button>`).join("")}</div>
<div class="chips hgift__c" role="group" aria-label="가격대"><button type="button" class="chip" aria-pressed="true" data-gb="">모든 가격</button><button type="button" class="chip" aria-pressed="false" data-gb="lo">3만원 이하</button><button type="button" class="chip" aria-pressed="false" data-gb="mid">3~6만원</button><button type="button" class="chip" aria-pressed="false" data-gb="hi">6만원 이상</button></div></div>
<p class="hgift__note" data-gnote aria-live="polite"></p>${GIFT.map(([k, , d]) => `<template data-gd="${k}">${esc(d)}</template>`).join("")}<ul class="hgrid"></ul></section>
<section class="axw hsec hrv" data-home-rv hidden aria-labelledby="hr-t"><div class="axhead"><h2 id="hr-t">손님 후기</h2><p class="axsec__sub">별점 4개 이상 남겨 주신 최근 후기예요.</p></div><ul class="hrv__l" tabindex="0" aria-label="후기 목록 (옆으로 넘겨 보기)"></ul></section>
${(() => { const h = aSorted[0].photos.find((x) => x.cap === "머리 디테일"); return h ? `<a class="hmac" href="/shop${aUrl(aSorted[0])}#detail"><img src="${h.f}-1600.webp" alt="${esc(aSorted[0].name)} 머리뼈를 가까이 본 모습" width="${h.w}" height="${h.h}" loading="lazy"><span class="hmac__t"><b>작은 뼈 하나까지<br>나눠 만들었어요.</b><span class="axlink">자세히 보기</span></span></a>` : ""; })()}
<section class="hday htab" id="brands" aria-label="아득 화석 골격 키트"><ul class="hgrid dtiles">${HPICK.filter((p) => p !== aSorted[0]).slice(0, 6).map((p) => hCard(p, HB.find((b) => b.k === "adeuk"))).join("")}</ul><p class="hmore"><a class="axbtn axbtn--line" href="/shop/adeuk/">아득 ${aSorted.length}종 모두 보기</a></p></section>
<section class="night hnight" aria-labelledby="hn-t"><div class="nh"><img src="/assets/img/p3/ondeung-scene.webp" alt="한옥 방 창가에 켜 둔 온등 조명들" width="1000" height="611" loading="lazy"><div class="nh__t"><h2 id="hn-t">빛으로 읽는<br>우리 무늬.</h2><p>한국 무늬 조명, 온등</p></div></div>
<ul class="hlamps" tabindex="0" aria-label="온등 대표 조명 (옆으로 넘겨 보기)">${HLAMP.map((p, i) => `<li class="oxc${i === 0 || i === 3 ? " oxc--big" : ""}"><a href="/shop/ondeung/${p.slug}/"><figure class="oxc__pic"><img src="${oBig(p)}" alt="${esc(onName(p))} 조명" width="640" height="800" loading="lazy"></figure><div class="oxc__txt"><h3>${esc(p.name)}</h3></div></a></li>`).join("")}</ul>
<p class="hnight__b"><span>출시 준비 중</span><a class="axbtn" href="/shop/ondeung/">온등 ${O.length}종 보기</a></p></section>
${picks(8, 1)}
<section class="axw sets" id="sets" data-sets="" hidden><div class="axhead"><h2>세트</h2></div><ul class="sets__l"></ul></section>
<div class="oxnt" id="notify">${notifyBox("", "", "쇼핑몰 전체")}</div>`,
  });

  function tall(ph) { // 세로로 긴 사진(일어선 브라키오사우루스)은 가로 액자에서 잘리지 않게 통째로 보인다
    return ph && ph.h > ph.w ? ' class="tall"' : "";
  }
  function buyBox(p, brand) {
    // 판매 여부 · 가격은 화면 스크립트가 /api/shop/catalog 를 보고 채운다. 그 전에는 '출시 알림' 상자가 보인다.
    return `<div class="bx" data-buy="${p.sku}" data-brand="${brand}" data-colors='${esc(JSON.stringify(p.colors || []))}' data-color="${esc(p.color || "")}">
<div class="bx__sale" hidden><p class="bx__price"><b data-amt></b><span data-ship></span></p>
${brand === "adeuk" ? `<input type="hidden" data-opt value="${esc(p.color || "")}">` : (p.colors || []).length ? `<label class="fld">색상<select data-opt>${p.colors.map((c) => `<option${c === p.color ? " selected" : ""}>${esc(c)}</option>`).join("")}</select></label>` : ""}
<div class="bx__row"><label class="fld fld--qty">수량<span class="qty"><button type="button" data-q="-1" aria-label="하나 빼기">−</button><input type="number" min="1" max="20" value="1" data-qty inputmode="numeric"><button type="button" data-q="1" aria-label="하나 더하기">+</button></span></label>
<p class="bx__stock" data-stock></p></div>
<div class="bx__btns"><button type="button" class="btn btn--ghost" data-add>장바구니 담기</button><button type="button" class="btn btn--main" data-now>바로 구매</button></div>
<p class="bx__days" data-days>${brand === "adeuk" ? "주문 제작, 결제 후 약 2~3주 뒤 도착해요." : ""}</p></div>
<div class="bx__soon">${notifyForm(brand, p.sku, p.name, brand === "ondeung" ? "시험 제작을 마치는 대로 판매를 열어요." : "곧 판매를 시작해요.")}</div></div>`;
  }
  // 출시 알림 신청 (2026-12-16 사용자 요청: 해외 손님도). 2026-12-23 사장님: 이메일 또는 휴대폰 번호 한 칸과 동의만. 이름, 나라, 주소는 받지 않는다.
  // 한국어가 기본이고, 브라우저 언어가 한국어가 아니면 shop.js 가 data-nen(영어) 문구로 바꾼다. 'English' 단추로도 바꿀 수 있다.
  function notifyForm(brand, sku, name, lead) {
    const pick = !brand && !sku; // 쇼핑몰 전체 칸: 관심 상품을 고른다
    const en = (t) => esc(t).replace(/"/g, "&quot;");
    return `<form class="nt" data-notify novalidate><div class="nt__top"><p class="nt__h"><b data-nen="Get a launch alert">출시 알림 받기</b><span data-nen="${en((NT_EN[lead] || "Coming soon.") + " We will let you know the day it goes on sale.")}">${esc(lead)} 판매를 여는 날 알려 드릴게요.</span></p><button type="button" class="nt__lang" data-ntlang lang="en">English</button></div>
<input type="hidden" name="message" value="[쇼핑몰 출시 알림] ${brand && !String(name).startsWith(BRAND[brand].ko) ? esc(BRAND[brand].ko) + " " : ""}${esc(name)}${sku ? " (" + esc(sku) + ")" : ""}"><input type="hidden" name="funnel" value="shop-notify"><input type="hidden" name="lang" value=""><input type="text" name="website" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
${pick ? `<label class="fld"><span data-nen="Interested in">관심 상품</span><select name="pick"><option value="쇼핑몰 전체" data-nen="Both ADEUK and ONDEUNG">아득과 온등 모두</option><option value="아득 전체" data-nen="ADEUK fossil skeleton kits">아득 공룡 화석 키트</option><option value="온등 전체" data-nen="ONDEUNG Korean pattern lamps">온등 한국 무늬 조명</option></select></label>` : ""}
<label class="fld"><span data-nen="Email or phone number">이메일 또는 휴대폰 번호</span><input name="contact" type="text" autocomplete="email" autocapitalize="none" spellcheck="false" maxlength="80" placeholder="name@example.com 또는 010-0000-0000" data-nen-ph="name@example.com or +1 555 123 4567"></label>
<p class="nt__hint" data-nen="For a phone number, start with + and your country code.">해외 번호는 +국가번호부터 적어 주세요.</p>
<label class="agree"><input type="checkbox" name="agree" value="1" required><span data-nen="${en(NT_AGREE_EN)}">${NT_AGREE_KO}</span></label>
<button class="btn btn--main" data-nen="Sign up">알림 신청</button><p class="nt__msg" role="status" aria-live="polite"></p></form>`;
  }
  function reviewSec(sku) { // 구매 후기 — 손님 화면 스크립트가 /api/shop/reviews 로 채운다 (후기가 없으면 숨김)
    return `<section class="wrap rv" data-reviews="${esc(sku)}" hidden><div class="sec-head"><h2>구매 후기</h2></div><div class="rv__sum"></div><ul class="rv__list"></ul></section>`;
  }
  function notifyBox(brand, sku, name) {
    return `<section class="wrap nt-sec">${notifyForm(brand, sku, name, "시험 제작을 마치는 대로 판매를 열어요.")}</section>`;
  }
  function faq(p, brand) { const Q = faqQ(p, brand); return `<section class="wrap faq" id="faq"><h2>자주 묻는 질문</h2><div class="faq__l">${Q.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("")}</div></section>`; }
  function faqLd(p, brand) { return { "@type": "FAQPage", mainEntity: faqQ(p, brand).map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }; } // 화면의 문답 그대로
  function faqQ(p, brand) { // 자주 묻는 질문 — 상품표에 있는 사실과 쇼핑몰 규칙만 쓴다 (모르는 것은 적지 않음)
    const Q = [];
    if (brand === "adeuk") {
      Q.push(["조립이 어렵나요?", [p.pins === 0 ? `부품이 ${p.parts}개뿐이라 꼬리를 끼우고 받침봉에 올리면 돼요.` : p.parts && `부품 ${p.parts}개에 모두 번호가 있어, 부품 배치 그림의 순서대로 핀을 끼우면 돼요.`, p.glue && `접착제: ${p.glue}.`, p.time && `조립 시간: ${p.time}.`, p.age && `권장: ${p.age}.`].filter(Boolean).join(" ")]);
      if (p.sizeNote) Q.push(["완성하면 얼마나 큰가요?", `${p.sizeNote}${p.scale ? `, ${/^기본판/.test(p.scale) ? "" : "실물의 "}${p.scale}` : ""}${p.realLen ? `. 실제 ${p.base}는 ${realSay(p.realLen)}예요` : ""}.`]);
      if ((p.colors || []).length) Q.push(["색상은 어떻게 고르나요?", `구매 상자에서 ${p.colors.join(" · ")} 중에 골라요. 받침판은 모든 색상에서 검정이에요.`]);
    } else if (p.size) Q.push(["크기가 얼마나 되나요?", `지름 ${p.size.split("×")[0]} × 높이 ${p.size.split("×")[1] || ""} mm예요.`]);
    Q.push(["언제 받을 수 있나요?", (brand === "adeuk" ? "주문 제작 상품이라 결제 후 약 2~3주 뒤 도착해요 (주말, 공휴일 빼고). 우체국 택배로 보내 드려요. " : "") + "주문을 받은 뒤 하나씩 만들고 검수해서 보내요. 발송 예정 기간은 위 구매 상자에 적혀 있고, 보내는 날 택배사와 송장 번호를 문자로 알려 드려요."]);
    Q.push(["선물로 보낼 수 있나요?", "주문서에서 '선물로 보내요'를 고르면 받는 분께는 주문 · 금액 알림이 가지 않고, 가격이 적힌 종이도 넣지 않아요. 메시지 카드와 선물 포장도 고를 수 있어요."]);
    if (brand === "adeuk") Q.push(["주문을 취소하거나 반품할 수 있나요?", APOL.cancel + " " + APOL.change.join(" ") + " " + APOL.named], ["부품이 깨지거나 빠져서 왔다면요?", [APOL.defect0, ...APOL.defect].join(" ")]);
    else Q.push(["부품이 깨져서 왔다면요?", "받은 날부터 3개월 안에 주문 조회 화면의 '교환 · 반품 신청'을 눌러 주세요. 배송비는 저희가 내고 새로 보내 드려요."]);
    return Q;
  }
  function csInfo(p) { // 상품 페이지 맨 아래: 주의사항 + 배송, 교환과 반품, 교환과 반품이 어려운 경우 (값은 사장님 확정 2026-12-07)
    const blk = (t, L, open) => `<details class="cs__b"${open ? " open" : ""}><summary>${t}</summary><ul>${L.map((x) => `<li>${x}</li>`).join("")}</ul></details>`;
    return `<section class="axw cs" id="notice"><div class="cs__col"><h2>NOTICE <small>구매 전 확인해 주세요</small></h2>${blk("제품 주의사항", [
      "하나씩 만드는 제품이라 표면에 아주 작은 결이나 자국이 있을 수 있어요. 제품 특성이며 불량이 아니에요.",
      "화면의 색은 모니터와 조명에 따라 실제와 조금 다를 수 있어요. 색상 미리보기 이미지는 이해를 돕기 위한 합성 이미지예요.",
      "상품 사진과 영상은 실물 촬영이 아니라 제품 모양 그대로 만든 연출 이미지예요. 실제 제품과 색과 표면이 조금 다를 수 있어요.",
      "가는 뼈(갈비뼈, 꼬리 끝, 발가락)는 떨어뜨리거나 세게 누르면 부러질 수 있어요. " + (p.pins === 0 ? "꼬리는 홈에" : "핀은 번호에") + " 맞춰 끼우고, 맞지 않으면 억지로 넣지 말고 문의해 주세요.",
      "직사광선과 뜨거운 곳(차 안, 난방기 옆)을 피해 보관해 주세요. 색이 변하거나 휠 수 있어요.",
      "어린이용 제품이 아니에요. 만 14세 이상을 위한 수집용 모형이에요. 작은 부품과 금속 " + (p.pins === 0 ? "받침봉이" : "핀이") + " 있으니 어린아이 손이 닿지 않는 곳에 보관해 주세요.",
      "장식용 모형이에요. 장난감처럼 던지거나 흔들지 말아 주세요. 먼지는 부드러운 붓이나 마른 천으로 털고, 물이나 알코올, 강한 세정제는 쓰지 마세요."], true)}</div>
<div class="cs__col"><h2>CUSTOMER SERVICE <small>고객 안내</small></h2>${blk("배송 안내", [
      "<span data-cs-days>주문 제작 상품이에요. 결제 후 약 2~3주 뒤 도착해요 (주말, 공휴일 빼고).</span>",
      "우체국 택배로 보내요. 보내는 날 송장 번호를 문자로 알려 드려요.",
      "<span data-cs-ship>배송비는 무료예요.</span> 제주와 도서산간은 추가 배송비 5,000원이 있어요."], true)}
${APOL_B.map(([h, x]) => `<details class="cs__b"><summary>${h}</summary>${x}</details>`).join("\n")}
<p class="cs__more"><a href="/shop/guide/">배송, 교환, 환불 안내 전체 보기</a></p><p class="cs__made">제조자 유어팀, 만든 나라: 뼈 부품 중국, 받침판과 포장 한국</p></div></section>`;
  }
  function shipNote(brand) {
    return `<section class="wrap ship"><h2>배송 · 교환 안내</h2><ul><li>결제를 마치면 주문 번호와 함께 안내 문자를 보내 드려요. 발송 예정일은 위 구매 상자에 적혀 있어요.</li>
<li>받은 날부터 7일 안에 교환 · 반품을 신청할 수 있어요. 부품이 깨졌거나 빠졌다면 사진을 보내 주세요. 배송비는 저희가 내고 교환 · 환불해 드려요.</li>
<li>단순 변심 반품은 왕복 배송비를 내셔야 하고, 조립을 시작해 핀을 끼운 상품은 되돌릴 수 없어요.</li></ul><a href="/shop/guide/">자세한 배송 · 교환 · 환불 안내</a></section>`;
  }

  // ── 장바구니 · 주문서 ─────────────────────────────
  page({ path: "/shop/cart/", brand: "", ax: true, noindex: true, title: "장바구니 · 주문서 | 아득 · 온등", desc: "장바구니와 주문서",
    body: `<section class="wrap co"><h1>장바구니</h1><div class="co__grid"><div><ul class="cart" data-cart><li class="muted">불러오는 중…</li></ul></div>
<form class="co__form" data-checkout hidden><fieldset class="gift" data-intlbox hidden><label class="agree"><input type="checkbox" name="isIntl"><span><b>Shipping outside Korea?</b> English checkout for international orders. 해외로 받으시면 체크해 주세요.</span></label></fieldset>
<div class="co__login" data-login hidden><p class="co__lt" data-login-t>로그인하면 지난 배송지를 채워 드려요. 로그인 없이도 주문할 수 있어요.</p><div class="co__lb"><a class="btn btn--kakao" data-login-k hidden>카카오로 계속</a><a class="btn btn--ghost" data-login-g hidden>구글로 계속</a></div></div>
<h2 data-en="Shipping to">받는 분</h2>
<label class="fld"><span data-en="Full name">이름</span><input name="name" required maxlength="40" autocomplete="name"></label>
<label class="fld"><span data-en="Phone number with country code">휴대폰 번호</span><input name="phone" required maxlength="20" inputmode="tel" autocomplete="tel" placeholder="010-0000-0000"></label>
<label class="fld"><span data-en="Email &lt;small&gt;(order updates are sent here)&lt;/small&gt;">이메일 <small>(선택, 영수증 받을 곳)</small></span><input name="email" type="email" maxlength="80" autocomplete="email"></label>
<div class="intl__f" data-intlf hidden><label class="fld">Country<select name="icountry"><option value="">Choose a country</option></select></label>
<label class="fld">Address<input name="iline1" maxlength="150" autocomplete="address-line1" placeholder="Street address"><input name="iline2" maxlength="80" autocomplete="address-line2" placeholder="Apartment, suite, unit (optional)"></label>
<label class="fld">City<input name="icity" maxlength="60" autocomplete="address-level2"></label><label class="fld">State, province or region <small>(if any)</small><input name="istate" maxlength="60" autocomplete="address-level1"></label>
<label class="fld">Postal code<input name="ipostal" maxlength="10" autocomplete="postal-code"></label><p class="muted" data-intldays hidden></p></div>
<div class="fld" data-kraddr><span>주소</span><div class="addr"><input name="zip" placeholder="우편번호" maxlength="10" required readonly><button type="button" class="btn btn--ghost" data-postcode>주소 찾기</button></div>
<input name="addr1" placeholder="도로명 주소" required maxlength="150" readonly><input name="addr2" placeholder="상세 주소 (동 · 호수)" maxlength="80" autocomplete="address-line2"></div>
<label class="fld"><span data-en="Delivery note &lt;small&gt;(optional)&lt;/small&gt;">배송 메모 <small>(선택)</small></span><input name="memo" maxlength="200" placeholder="예: 문 앞에 놓아 주세요"></label>
<fieldset class="gift" data-giftbox><label class="agree"><input type="checkbox" name="isGift" data-gift><span><b>선물로 보내요</b> — 받는 분께는 주문 · 금액 알림이 가지 않고, 가격이 적힌 종이도 넣지 않아요.</span></label>
<div class="gift__f" data-giftf hidden><p class="muted">위 '받는 분'에는 선물 받을 분을, 아래에는 주문하시는 분을 적어 주세요. 주문 · 발송 알림과 주문 조회는 보내는 분 번호로 해요.</p>
<label class="fld">보내는 분 이름<input name="gfrom" maxlength="40"></label><label class="fld">보내는 분 휴대폰<input name="gphone" maxlength="20" inputmode="tel" placeholder="010-0000-0000"></label>
<label class="fld">메시지 카드 <small>(선택 · 100자)</small><textarea name="gmsg" maxlength="100" rows="2" placeholder="예: 생일 축하해! 같이 조립하자."></textarea></label>
<label class="agree"><input type="checkbox" name="gwrap" data-gwrap><span>선물 포장 <b data-wrapfee></b></span></label></div></fieldset>
<div class="fld"><span data-en="Coupon code &lt;small&gt;(if you have one)&lt;/small&gt;">할인 쿠폰 <small>(있으면)</small></span><div class="addr"><input name="coupon" maxlength="20" autocomplete="off" placeholder="쿠폰 코드" style="text-transform:uppercase"><button type="button" class="btn btn--ghost" data-cpn>적용</button></div><small class="cpn__m" role="status" aria-live="polite"></small></div>
<div class="sum" data-sum></div><p class="cartlead" data-cartlead hidden></p>
<fieldset class="pm" data-ipm hidden><legend>Payment</legend>
<label data-ipm-card><input type="radio" name="ipm" value="CARD" checked><span>International card <small>(Visa, Mastercard, JCB, AMEX, UnionPay)</small></span></label><label data-ipm-pp><input type="radio" name="ipm" value="PAYPAL"><span>PayPal <small>(charged in US dollars)</small></span></label></fieldset>
<div class="tw" data-widget hidden><div id="tw-methods"></div><div id="tw-agree"></div></div>
<fieldset class="pm" data-kpm><legend>결제 수단</legend>
<label><input type="radio" name="pm" value="CARD" checked><span>카드, 간편결제 (결제 창에서 카드사나 간편결제를 골라요)</span></label><p class="muted" data-twerr hidden></p></fieldset>
<label class="agree agree--all"><input type="checkbox" data-allagree><span><b>모두 동의</b> <small>(아래 선택 항목 포함)</small></span></label>
<label class="agree" data-kmkt><input type="checkbox" name="mkt"><span>새 상품 · 할인 소식을 문자로 받을래요 <small>(선택 · 문자 속 수신 거부로 언제든 그만 받을 수 있어요)</small></span></label>
<div class="mto" data-mtobox="adeuk"><p id="mto-t" data-en="We make this kit after you order. It takes about 2 to 3 weeks, plus international shipping time. Once pins are inserted or the kit is assembled, we can't accept an exchange or return for a change of mind. If the item is faulty, we will exchange or refund it even after assembly. Import duties and taxes in your country, if any, are paid by you.">주문을 받은 뒤 만드는 상품이라 받기까지 약 2~3주 걸려요. 핀을 끼우거나 조립한 뒤에는 마음이 바뀌어도 교환과 반품이 어려워요. 상품에 문제가 있으면 조립한 뒤에도 교환하거나 환불해 드려요.</p><label class="agree"><input type="checkbox" name="mtoAgree" data-v="2026-12-22" aria-describedby="mto-t" required><span data-en="I have read and understood this.">위 내용을 확인했어요</span></label></div>
<div class="mto" data-enbox hidden><p id="en-t" data-en="A kit engraved with your name is made only for you. Once we start engraving, you can't cancel or return any part of that kit for a change of mind. Before engraving starts, you can cancel at any time for a full refund. If the lettering is wrong or the item is faulty, we will exchange or refund it.">${APOL.named}</p><label class="agree"><input type="checkbox" name="enAgree" data-v="2026-12-22" aria-describedby="en-t"><span data-en="[Required] I understand and agree that once engraving starts, I can't cancel or return any part of the engraved kit for a change of mind.">[필수] 이름을 새기기 시작한 뒤에는 마음이 바뀌어도 키트 전체를 취소하거나 반품할 수 없다는 것을 확인했고 동의해요.</span></label></div>
<div data-mtobox="etc" hidden><label class="agree"><input type="checkbox" name="mtoAgree2"><span data-en="&lt;b&gt;Made to order.&lt;/b&gt; Once we start making your item (usually one day after payment), we can't accept cancellations or returns for a change of mind. Damaged or faulty items are always replaced or refunded. Import duties and taxes in your country, if any, are paid by you."><b>주문 제작 상품</b>이라 제작을 시작한 뒤(결제 뒤 보통 하루)에는 단순 변심에 의한 취소와 반품이 제한될 수 있다는 것을 확인했어요. 불량이나 파손은 언제나 교환, 환불돼요.</span></label></div>
<label class="agree"><input type="checkbox" name="agree" required><span data-en="I have checked my order and agree to the &lt;a href=&quot;/shop/guide/&quot; target=&quot;_blank&quot;&gt;shipping and refund policy&lt;/a&gt; and to the use of my name, contact details and address to process this order.">주문 내용을 확인했고, <a href="/shop/guide/" target="_blank">배송 · 교환 · 환불 안내</a>와 주문 처리를 위한 개인정보(이름 · 연락처 · 주소) 수집 · 이용에 동의해요.</span></label>
<div class="paybar"><div class="paybar__in"><p class="co__msg" role="status" aria-live="polite"></p><p class="paybar__t"><small data-bartl>결제 금액</small><b data-bartot></b></p><div class="paybar__b"><button class="btn btn--main" data-pay>결제하기</button></div></div></div><p class="muted" data-en="Payment is processed securely by Toss Payments. Your order is confirmed once payment is complete.">결제는 토스페이먼츠 결제창에서 진행돼요. 결제가 끝나기 전에는 주문이 확정되지 않아요.</p></form></div></section><div class="cartrec">${picks(4)}</div>`,
  });
  page({ path: "/shop/order/", brand: "", ax: true, noindex: true, title: "주문 조회 | 아득 · 온등", desc: "주문 번호와 휴대폰 뒷자리로 주문 진행 상황을 확인해요.",
    body: `<section class="wrap od"><div data-order></div><form class="od__form" data-lookup><h1>주문 조회</h1><p class="muted">결제 완료 문자에 적힌 주문 번호와 휴대폰 번호 뒷자리 4자리를 넣어 주세요.</p>
<label class="fld">주문 번호<input name="no" required placeholder="예: 261205-K7QM" maxlength="12" autocapitalize="characters"></label><label class="fld">휴대폰 뒷자리 4자리<input name="p4" required inputmode="numeric" maxlength="4" pattern="\\d{4}"></label>
<button class="btn btn--main">조회하기</button><p class="co__msg" role="status" aria-live="polite"></p></form></section>`,
  });
  page({ path: "/shop/guide/", brand: "", ax: true, title: "배송 · 교환 · 환불 안내 | 아득 · 온등", desc: "아득 · 온등 쇼핑몰의 배송 기간, 교환 · 반품 · 환불 방법과 개인정보 보관 기간을 안내해요.",
    crumbs: [["쇼핑몰", "/shop/"], ["배송 · 교환 · 환불", "/shop/guide/"]], ld: [{"@type": "FAQPage", "mainEntity": [{"@type": "Question", "name": "재고가 없다고 나오면 살 수 없나요?", "acceptedAnswer": {"@type": "Answer", "text": "'주문 제작'으로 받는 상품은 품절이어도 주문할 수 있어요. 주문을 받고 만들기 때문에 발송까지 조금 더 걸리고, 그 기간은 구매 상자에 적혀 있어요. 주문 제작을 하지 않는 상품은 '재입고 알림 받기'를 신청하면 다시 들어올 때 문자로 알려 드려요."}}, {"@type": "Question", "name": "선물로 보내면 받는 분이 가격을 알게 되나요?", "acceptedAnswer": {"@type": "Answer", "text": "아니요. 주문서에서 '선물로 보내요'를 고르면 주문 · 발송 알림은 보내는 분 휴대폰으로만 가고, 상자에는 가격이 적힌 종이를 넣지 않아요. 메시지 카드(100자)를 함께 넣어 드려요."}}, {"@type": "Question", "name": "여러 개 사면 할인되나요?", "acceptedAnswer": {"@type": "Answer", "text": "묶음 할인을 하는 기간에는 상품 페이지 구매 상자와 장바구니에 할인 조건이 보이고, 조건을 채우면 장바구니에서 저절로 깎여요. 할인 쿠폰과 함께 쓸 수 있어요."}}, {"@type": "Question", "name": "후기를 쓰면 혜택이 있나요?", "acceptedAnswer": {"@type": "Answer", "text": "후기 감사 쿠폰을 드리는 기간에는 후기를 남기는 즉시 다음 주문에 한 번 쓸 수 있는 쿠폰 코드가 화면에 나오고, 주문 조회 화면에서도 다시 볼 수 있어요."}}, {"@type": "Question", "name": "결제를 끝내지 못했어요.", "acceptedAnswer": {"@type": "Answer", "text": "주문서를 쓰고 결제하지 않았다면 낮 시간에 한 번 안내 문자를 보내 드려요. 그 안의 주소를 누르면 장바구니와 받는 분 정보가 그대로 채워져 바로 결제할 수 있어요."}}, {"@type": "Question", "name": "영수증이나 지출 증빙이 필요해요.", "acceptedAnswer": {"@type": "Answer", "text": "주문 조회 화면의 '카드 영수증 보기'에서 카드 매출전표를 볼 수 있어요. 사업자 지출 증빙으로 쓸 수 있어요."}}]}],
    body: `<article class="wrap doc"><h1>배송 · 교환 · 환불 안내</h1>
<h2>주문과 결제</h2><p>상품 페이지에서 장바구니에 담거나 바로 구매를 눌러 주문서를 작성해요. 결제는 토스페이먼츠 결제창에서 카드 · 간편결제로 해요. 결제가 끝나면 주문 번호를 문자로 보내 드려요.</p>
<h2>배송</h2><ul><li>상품은 주문을 받은 뒤 하나씩 만들고 검수해서 보내요. 발송 예정 기간은 상품마다 구매 상자에 적혀 있어요.</li><li>아득은 주문 제작 상품이라 결제 후 약 2~3주 뒤 도착해요 (주말, 공휴일 빼고).</li><li><span data-cs-ship>배송비는 무료예요.</span> 제주와 도서산간은 5,000원이 추가돼요.</li><li>우체국 택배로 보내요. 발송하면 송장 번호를 문자로 보내 드려요. <a href="/shop/order/">주문 조회</a>에서도 볼 수 있어요.</li></ul>
<h2>주문 제작 · 선물</h2><ul><li>재고가 없을 때 '주문 제작'으로 받는 상품은 주문을 받고 만들어 보내요. 발송까지 걸리는 기간은 구매 상자에 따로 적혀 있어요.</li><li>주문서에서 <b>선물로 보내요</b>를 고르면 알림은 보내는 분께만 가고, 상자에는 가격이 적힌 종이를 넣지 않아요. 메시지 카드와 선물 포장을 고를 수 있어요(포장비가 있으면 주문서에 보여요).</li></ul>
<section class="gd" id="adeuk"><h2>아득 상품의 취소, 교환, 환불</h2>${APOL_B.map(([h, x]) => `<h3>${h}</h3>${x}`).join("\n")}</section>
<section class="gd" id="others"><h2>온등과 입점 브랜드 상품의 취소, 교환, 환불</h2><h3>주문 취소</h3><p>제작을 시작하기 전(결제 뒤 보통 하루 안, 주문 조회 화면에 '결제 완료'로 보일 때)에는 <a href="/shop/order/">주문 조회</a>에서 <b>주문 취소</b> 단추를 눌러 바로 전액 환불받을 수 있어요. 제작을 이미 시작했더라도 발송 전이라면 주문 조회 화면의 연락처로 말씀해 주시면 취소해 드려요.</p>
<h3>교환 · 반품</h3><ul><li><a href="/shop/order/">주문 조회</a>에서 <b>교환 · 반품 신청</b>을 누르고 사유를 적으면 바로 접수돼요. 접수 뒤 1~2일 안에 연락드려요.</li><li>상품을 받은 날부터 7일 안에 신청할 수 있어요(전자상거래법).</li><li>부품이 깨졌거나 빠졌거나 주문과 다른 상품이 왔다면, 받은 날부터 3개월 안(그 사실을 안 날부터 30일 안)에 교환하거나 환불할 수 있고 배송비는 저희가 내요.</li>
<li>단순 변심으로 반품하면 반품 배송비 10,000원, 교환하면 왕복 배송비 10,000원을 내셔야 해요.</li><li>주문 제작 상품이라 제작을 시작한 뒤에는 단순 변심에 의한 취소와 반품이 제한될 수 있어요. 이 내용은 결제 전에 따로 동의를 받아요. 불량이나 파손은 언제나 교환, 환불돼요.</li><li>조립을 시작해 핀을 끼웠거나, 쓰면서 상품 가치가 크게 줄었다면 교환 · 반품이 어려워요.</li></ul>
<h3>환불</h3><p>반품 상품이 도착하면 3영업일 안에 환불해 드려요(보통 1~2일). 카드사에 따라 취소가 반영되기까지 며칠 더 걸릴 수 있어요.</p></section>
<h2>구매 후기</h2><p>배송이 끝나면 주문 조회 화면에서 별점과 짧은 후기를 남길 수 있어요. 실제로 주문한 분만 쓸 수 있고, 이름은 첫 글자만 보여요. 욕설 · 개인정보가 담긴 후기는 가릴 수 있어요.</p>
<h2>개인정보</h2><p>주문할 때 받은 이름 · 휴대폰 번호 · 이메일 · 주소는 주문 처리와 배송, 교환 · 환불에만 써요. 전자상거래법에 따라 계약 · 결제 기록은 5년, 소비자 불만 · 분쟁 기록은 3년 보관한 뒤 지워요. 배송을 위해 택배사에 이름 · 연락처 · 주소를 넘겨요. 입점 브랜드 상품을 그 브랜드가 직접 보내는 경우에는, 배송을 위해서만 그 브랜드에 받는 분 이름 · 연락처 · 주소 · 배송 메모를 넘겨요(결제 정보 · 이메일은 넘기지 않아요). 자세한 내용은 <a href="https://ur-team.com/privacy/">개인정보처리방침</a>을 봐 주세요.</p>
<h2>자주 묻는 질문</h2><dl class="faq faq--doc"><div><dt>재고가 없다고 나오면 살 수 없나요?</dt><dd>'주문 제작'으로 받는 상품은 품절이어도 주문할 수 있어요. 주문을 받고 만들기 때문에 발송까지 조금 더 걸리고, 그 기간은 구매 상자에 적혀 있어요. 주문 제작을 하지 않는 상품은 '재입고 알림 받기'를 신청하면 다시 들어올 때 문자로 알려 드려요.</dd></div><div><dt>선물로 보내면 받는 분이 가격을 알게 되나요?</dt><dd>아니요. 주문서에서 '선물로 보내요'를 고르면 주문 · 발송 알림은 보내는 분 휴대폰으로만 가고, 상자에는 가격이 적힌 종이를 넣지 않아요. 메시지 카드(100자)를 함께 넣어 드려요.</dd></div><div><dt>여러 개 사면 할인되나요?</dt><dd>묶음 할인을 하는 기간에는 상품 페이지 구매 상자와 장바구니에 할인 조건이 보이고, 조건을 채우면 장바구니에서 저절로 깎여요. 할인 쿠폰과 함께 쓸 수 있어요.</dd></div><div><dt>후기를 쓰면 혜택이 있나요?</dt><dd>후기 감사 쿠폰을 드리는 기간에는 후기를 남기는 즉시 다음 주문에 한 번 쓸 수 있는 쿠폰 코드가 화면에 나오고, 주문 조회 화면에서도 다시 볼 수 있어요.</dd></div><div><dt>결제를 끝내지 못했어요.</dt><dd>주문서를 쓰고 결제하지 않았다면 낮 시간에 한 번 안내 문자를 보내 드려요. 그 안의 주소를 누르면 장바구니와 받는 분 정보가 그대로 채워져 바로 결제할 수 있어요.</dd></div><div><dt>영수증이나 지출 증빙이 필요해요.</dt><dd>주문 조회 화면의 '카드 영수증 보기'에서 카드 매출전표를 볼 수 있어요. 사업자 지출 증빙으로 쓸 수 있어요.</dd></div></dl>
<h2 id="seller">판매자 정보</h2><p>이 쇼핑몰의 모든 상품은 <b>${esc(org.legalName)}</b>(대표 ${esc(org.ceo)} · 사업자등록번호 ${esc(org.businessNumber)}${mailOrder ? ` · 통신판매업 신고 ${esc(mailOrder)}` : ""})이 판매자로서 팔고, 주문 · 결제 · 교환 · 환불을 책임져요. 다른 브랜드의 상품(입점 브랜드)은 그 브랜드가 만들고 유어팀이 위탁받아 판매해요. 브랜드에 관한 문의도 아래 연락처로 주시면 돼요. <a href="/shop/partners/">입점 안내</a></p>
<h2>문의</h2><p>${esc(site.phone)} · ${esc(site.email)} · <a href="${esc(site.kakao)}">카카오톡 상담</a></p></article>`,
  });
  partnersPage();

  // ── 입점 안내 · 신청 (shop.ur-team.com/partners/) — 위탁판매: 유어팀이 판매자, 매달 (판매액 − 환불 − 수수료)를 브랜드에 정산 ──
  // 신청서는 assets/shop/partner.js 가 POST /api/shop/partner-apply 로 보낸다(_worker.js [shop-partner]). 수수료 숫자는 shop/partners.json 의 rate.
  function partnersPage() {
    const ex = 100000, fee = Math.round((ex * PRATE) / 100);
    const faqs = [
      ["손님에게 파는 사람은 누구인가요?", `유어팀이에요. 위탁판매라서 손님은 유어팀 쇼핑몰에서 유어팀에게 결제하고, 주문 확인 · 문의 · 교환 · 환불도 유어팀이 받아요. 상품 페이지에는 만든 브랜드 이름이 그대로 보여요.`],
      ["수수료는 정해져 있나요?", `기본은 판매 수수료 ${PRATE}%이고, 카드 · 간편결제 수수료도 이 안에 들어 있어요. 상품 가격대 · 물량 · 배송 방식에 따라 협의할 수 있어요.`],
      ["배송은 누가 하나요?", "두 가지 중에서 골라요. ① 주문이 들어오면 브랜드가 직접 보내기 — 결제가 끝나면 주문 번호 · 상품 · 수량과 받는 분 이름 · 연락처 · 주소를 문자로 알려 드려요. ② 유어팀 창고에 미리 입고 — 유어팀이 포장해서 보내요."],
      ["손님 개인정보는 어떻게 받나요?", "브랜드가 직접 보내는 경우에만, 배송에 필요한 받는 분 이름 · 연락처 · 주소 · 배송 메모를 받아요. 결제 정보와 이메일은 넘기지 않고, 받은 정보는 배송에만 써야 해요."],
      ["환불이 생기면 어떻게 되나요?", "유어팀이 손님에게 환불하고, 그 금액은 환불한 달의 정산에서 빼요. 판매 수수료도 환불된 금액만큼 줄어요."],
      ["상품 페이지는 누가 만드나요?", "상품 사진 · 설명 · 가격을 보내 주시면 유어팀이 쇼핑몰 틀에 맞춰 페이지를 만들어요. 가격은 함께 정해요."],
    ];
    page({ path: "/shop/partners/", brand: "partners", ax: true, title: "입점 안내 · 신청 | 유어팀 쇼핑몰 (위탁판매)", desc: `핸드메이드 · 디자인 소품 브랜드의 유어팀 쇼핑몰 입점 안내. 판매 · 결제 · CS 는 유어팀이, 브랜드는 상품과 배송만. 판매 수수료 ${PRATE}%(입점 초기 조건, 결제 수수료 포함, 협의 가능), 매달 정산.`,
      head: `<link rel="stylesheet" href="/assets/shop/partner.css?v=${ver("assets/shop/partner.css")}"><script src="/assets/shop/partner.js?v=${ver("assets/shop/partner.js")}" defer></script>`,
      crumbs: [["쇼핑몰", "/shop/"], ["입점 안내", "/shop/partners/"]],
      ld: [{ "@type": "FAQPage", mainEntity: faqs.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) }],
      body: `<section class="pt-hero axw"><p class="pt-k">유어팀 쇼핑몰 입점 안내</p><h1>잘 만든 물건은,<br>잘 팔리는 자리에.</h1>
<p class="pt-sub">아득 · 온등을 파는 유어팀 쇼핑몰에서 당신의 브랜드도 함께 팔아요. 판매 · 결제 · 고객 응대는 유어팀이 맡고, 브랜드는 만드는 일에 집중하세요.</p>
<p class="pt-cta"><a class="axbtn" href="#apply">입점 신청하기</a><a class="axlink" href="#fee">수수료 보기</a></p></section>
<section class="axw pt-sec" aria-labelledby="pt-fit"><h2 id="pt-fit">이런 브랜드를 찾아요</h2><ul class="pt-grid">
<li class="axtile"><h3>핸드메이드 · 공예</h3><p>도자기 · 목공 · 가죽 · 섬유처럼 손으로 만드는 물건.</p></li>
<li class="axtile"><h3>디자인 소품</h3><p>조명 · 문구 · 오브제 · 인테리어 소품처럼 디자인이 분명한 물건.</p></li>
<li class="axtile"><h3>메이커</h3><p>직접 설계해 만드는 키트 · 피규어 · 생활용품. 유어팀과 결이 같아요.</p></li>
<li class="axtile"><h3>작은 브랜드</h3><p>자사몰을 따로 운영하기 버거운 1~5인 브랜드 · 작가.</p></li></ul></section>
<section class="axw pt-sec" aria-labelledby="pt-how"><h2 id="pt-how">어떻게 파나요 — 위탁판매</h2>
<p class="axsec__sub">손님에게 파는 사람(판매자)은 유어팀이에요. 브랜드는 상품을 맡기고, 팔린 만큼 매달 정산받아요.</p>
<div class="pt-two"><div class="axtile"><p class="axtile__k">유어팀이 해요</p><ul class="pt-list"><li>쇼핑몰 상품 페이지 제작 · 노출</li><li>결제(카드 · 간편결제) · 주문 확인</li><li>손님 문의 · 교환 · 환불 창구</li><li>매달 판매 · 환불 · 수수료 정산서</li></ul></div>
<div class="axtile"><p class="axtile__k">브랜드가 해요</p><ul class="pt-list"><li>상품 사진 · 설명 · 가격 정보</li><li>배송: <b>직접 발송</b> 또는 <b>유어팀 창고 입고</b> 중 선택</li><li>송장 번호 알려 주기(직접 발송일 때)</li><li>상품 품질 · 불량 교환 대응</li></ul></div></div>
<ol class="pt-steps"><li><b>1</b><span>입점 신청</span><small>아래 신청서</small></li><li><b>2</b><span>검토 · 연락</span><small>상품 · 조건 협의</small></li><li><b>3</b><span>상품 등록</span><small>유어팀이 페이지 제작</small></li><li><b>4</b><span>판매 시작</span><small>주문 알림 → 배송</small></li><li><b>5</b><span>매달 정산</span><small>판매 − 환불 − 수수료</small></li></ol></section>
<section class="axw pt-sec" id="fee" aria-labelledby="pt-fee"><h2 id="pt-fee">수수료</h2><div class="pt-two">
<div class="axtile pt-rate"><p class="axtile__k">기본 판매 수수료</p><p class="axtile__num">${PRATE}<small>%</small></p><p><b>판매 수수료 ${PRATE}% (결제 수수료 포함)</b> — <b>입점 초기 조건</b>이에요. 상품 · 물량 · 배송 방식에 따라 <b>협의 가능</b>해요.</p></div>
<div class="axtile"><p class="axtile__k">이렇게 계산해요 (예시)</p><dl class="pt-calc"><div><dt>이달 판매액</dt><dd>${ex.toLocaleString("ko-KR")}원</dd></div><div><dt>환불</dt><dd>− 0원</dd></div><div><dt>판매 수수료 ${PRATE}%</dt><dd>− ${fee.toLocaleString("ko-KR")}원</dd></div><div class="pt-calc__sum"><dt>브랜드에 보내는 돈</dt><dd>${(ex - fee).toLocaleString("ko-KR")}원</dd></div></dl>
<p class="pt-note">판매액은 상품 값(가격 × 수량)이에요. 손님이 낸 배송비는 기본으로 유어팀 몫이고, 브랜드가 직접 보내면 협의해서 정해요. 쇼핑몰 쿠폰 · 묶음 할인은 유어팀이 부담해요.</p></div></div></section>
<section class="axw pt-sec" aria-labelledby="pt-cal"><h2 id="pt-cal">매달 정산</h2><ol class="pt-time">
<li><b>1일 ~ 말일</b><span>그 달에 결제된 주문을 모아요. 환불은 환불한 달에 빼요.</span></li>
<li><b>다음 달 초</b><span>브랜드별 정산서(주문 · 판매액 · 환불 · 수수료 · 지급액)를 엑셀 파일로 보내 드려요.</span></li>
<li><b>확인 뒤 지급</b><span>정산서를 확인하시면 입점 때 정한 날짜에 등록한 계좌로 보내 드려요.</span></li></ol></section>
<section class="axw pt-sec" aria-labelledby="pt-faq"><h2 id="pt-faq">자주 묻는 질문</h2><dl class="pt-faq">${faqs.map(([q, a]) => `<div><dt>${esc(q)}</dt><dd>${esc(a)}</dd></div>`).join("")}</dl></section>
<section class="axw pt-sec" id="apply" aria-labelledby="pt-apply"><h2 id="pt-apply">입점 신청</h2><p class="axsec__sub">적어 주신 내용을 보고 담당자가 전화나 이메일로 연락드려요. 모르는 칸은 비워 두셔도 돼요(* 표시는 꼭).</p>
<form class="pt-form" data-papply novalidate><input type="text" name="website" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">
<div class="pt-fg"><label class="fld">브랜드 이름 *<input name="brand" required maxlength="60" autocomplete="organization"></label>
<label class="fld">담당자 이름 *<input name="person" required maxlength="40" autocomplete="name"></label>
<label class="fld">전화번호 *<input name="phone" required maxlength="20" inputmode="tel" autocomplete="tel" placeholder="010-0000-0000"></label>
<label class="fld">이메일 *<input name="email" type="email" required maxlength="100" autocomplete="email"></label>
<label class="fld">웹사이트 · SNS<input name="web" maxlength="200" placeholder="예: 인스타그램 @brand, 스마트스토어 주소"></label>
<label class="fld">분류<select name="cat"><option value="">고르기</option><option>핸드메이드 · 공예</option><option>디자인 소품 · 오브제</option><option>조명 · 인테리어</option><option>문구 · 종이</option><option>키트 · 모형</option><option>패션 · 잡화</option><option>그 밖의 것</option></select></label>
<label class="fld pt-wide">상품 소개 *<textarea name="summary" required minlength="10" maxlength="1500" rows="5" placeholder="어떤 물건을 몇 종류 만드는지, 한 달에 몇 개쯤 만들 수 있는지, 배송은 직접 하실지 적어 주세요."></textarea></label>
<label class="fld">예상 판매 가격대<input name="price" maxlength="60" placeholder="예: 2만 ~ 6만 원"></label></div>
<label class="agree"><input type="checkbox" name="agree" required><span><b>개인정보 수집 · 이용 동의 (필수)</b> — 입점 검토와 연락을 위해 담당자 이름 · 전화번호 · 이메일을 받아요. 신청일부터 1년 뒤 지우고, 입점하면 계약 기간 동안 보관해요. 동의하지 않으면 신청할 수 없어요.</span></label>
<button class="axbtn pt-send">신청서 보내기</button><p class="pt-msg" role="status" aria-live="polite"></p></form>
<p class="pt-note">신청서가 어렵다면 ${esc(site.email)} 로 브랜드 소개를 보내 주셔도 돼요.</p></section>`,
    });
  }

  // shop 주소의 sitemap — robots.txt(_worker.js 가 shop 주소에서 따로 답함)가 가리킨다
  writeFileSync(join(DIST, "shop", "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1" xmlns:video="http://www.google.com/schemas/sitemap-video/1.1">\n${urls.map((u) => `<url><loc>${u}</loc>${(urlImgs[u] || []).map((i) => `<image:image><image:loc>${esc(i)}</image:loc></image:image>`).join("")}${(urlVids[u] || []).map((v) => `<video:video><video:thumbnail_loc>${esc(v.thumbnailUrl[0])}</video:thumbnail_loc><video:title>${esc(nodot(v.name))}</video:title><video:description>${esc(nodot(v.description))}</video:description><video:content_loc>${esc(v.contentUrl)}</video:content_loc><video:duration>${v.duration.replace(/\D/g, "")}</video:duration><video:publication_date>${esc(v.uploadDate)}</video:publication_date></video:video>`).join("")}</url>`).join("\n")}\n</urlset>\n`);
  // 페이지별 내용 지문: _worker.js shopSitemap 이 '마지막으로 바뀐 날'을 정할 때 견준다
  writeFileSync(join(DIST, "shop", "hash.json"), JSON.stringify(Object.fromEntries(urls.map((u) => [u, createHash("sha1").update(essence(readFileSync(join(DIST, "shop", u.slice(SHOP.length), "index.html"), "utf8"))).digest("hex").slice(0, 12)]))));
  // AI 검색(챗GPT, 퍼플렉시티, 클로드 등)이 읽는 요약 — shop 주소의 /llms.txt (가격 · 재고는 바뀌므로 넣지 않는다)
  const big = (p) => A.find((q) => q.code === p.code && q.big && q !== p);
  writeFileSync(join(DIST, "shop", "llms.txt"), [
    "# 아득 (Adeuk) 공룡 화석 골격 조립 키트와 온등 (Ondeung) 한국 무늬 조명, 유어팀 쇼핑몰",
    "",
    "> 아득은 공룡과 고생물의 화석 골격을 정교한 레진 부품으로 만든 조립 키트예요. 번호를 새긴 뼈를 스테인리스 핀으로 끼워 세우고, 학명 이름표가 새겨진 받침판에 올려요. 접착제는 필요 없어요. 뼈 색은 일곱 가지 중에서 고를 수 있어요. 디자인은 한국의 유어팀이 하고, 뼈 부품은 중국, 받침판과 포장은 한국에서 만들어요.",
    "",
    "- 쇼핑몰: " + SHOP + "/",
    "- 아득 전체 목록: " + SHOP + "/adeuk/",
    "- 배송과 교환 안내: " + SHOP + "/guide/",
    "- 온등 (한국 무늬 조명) 전체 목록: " + SHOP + "/ondeung/",
    "- 사이트맵: " + SHOP + "/sitemap.xml",
    "",
    "## 아득 키트",
    "",
    ...A.filter((p) => !p.big || !A.some((q) => q.code === p.code && !q.big)).map((p) => {
      const R = p.real, b = big(p);
      return `- [${p.base} 화석 골격 조립 키트](${SHOP}/adeuk/${p.slug}/): ${[p.sci && `학명 ${p.sci}`, sizeShort(p) && `완성 크기 ${sizeShort(p)}`, p.parts && `레진 부품 ${p.parts}개`, R && R.when && `실제 동물은 ${R.when.replace(/^약 /, "")}, ${R.where}`, R && R.kind, b && "140% 큰 판도 있어요"].filter(Boolean).join(". ")}.`;
    }),
    "",
    "## 온등 (Ondeung) 한국 무늬 조명",
    "",
    "온등은 한국의 문살, 도자기, 유물의 모양과 무늬를 갓에 옮긴 실내 조명이에요. 전구를 끼우고 갓을 씌워 켜요. 지금은 시험 제작 중이라 상품 페이지에서 출시 알림을 신청할 수 있어요.",
    "",
    ...O.map((p) => { const d = oDims(p); return `- [${onName(p)}](${SHOP}/ondeung/${p.slug}/): ${[p.desc.replace(/\.$/, ""), d && `지름 ${cm(d.d)}, 높이 ${cm(d.h)}`].filter(Boolean).join(". ")}.`; }),
    "",
    "## 자주 묻는 것 (아득)",
    "",
    "- 실제 화석이 아니라 연구 자료를 바탕으로 만든 레진 복원 모형이에요.",
    "- 가격과 판매 여부는 상품 페이지에서 확인해 주세요. 아직 판매 전인 키트는 '출시 알림 받기'를 신청할 수 있어요.",
    "- 배송: 주문 제작 상품이라 결제 후 약 2~3주 뒤 도착해요 (주말, 공휴일 빼고).",
    "- 주문 취소: " + APOL.cancel,
    "- 마음이 바뀌었을 때: " + APOL.change.join(" "),
    "- 상품에 문제가 있을 때: " + [APOL.defect0, ...APOL.defect].join(" "),
    "- 교환과 반품이 어려운 경우: " + APOL.hard.join(", ") + ". " + APOL.hard1,
    "- 이름을 새긴 키트: " + APOL.named,
    "- 환불: " + APOL.refund.join(" "),
    "- 문의: " + SHOP + "/guide/",
    "",
    "업데이트: " + kday,
    "",
  ].join("\n").replace(/\s*·\s*/g, ", "));
  // 없는 주소 (Pages 는 가장 가까운 404.html 을 쓴다)
  page({ path: "/shop/404/", file: "shop/404.html", brand: "", ax: true, noindex: true, title: "페이지를 찾을 수 없어요 | 아득과 온등", desc: "주소가 바뀌었거나 판매를 마친 상품일 수 있어요.",
    body: `<section class="wrap co"><h1>페이지를 찾을 수 없어요</h1><p>주소가 바뀌었거나 판매를 마친 상품일 수 있어요.</p><p class="nf"><a href="/shop/adeuk/">아득 둘러보기</a>, <a href="/shop/ondeung/">온등 둘러보기</a></p></section>${picks(4)}` });
  // 사장님 규칙 검사: 쇼핑몰 화면(HTML · llms.txt)에 가운뎃점이 남아 있으면 빌드를 멈춘다
  const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : /\.(html|txt)$/.test(e.name) ? [join(d, e.name)] : []);
  const dotted = walk(join(DIST, "shop")).filter((f) => readFileSync(f, "utf8").includes("·"));
  if (dotted.length) throw new Error("쇼핑몰 화면에 가운뎃점(·)이 남아 있어요: " + dotted.slice(0, 5).join(", "));
  return urls;
}

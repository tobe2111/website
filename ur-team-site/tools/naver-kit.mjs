// 네이버 블로그 올리기 도우미 — 네이버 원고(naver/*.json 또는 *.md)를 '복사 단추 페이지'로 만든다.
//   node ur-team-site/tools/naver-kit.mjs
// 결과: static/admin/naver/index.html (목록) · static/admin/naver/<원고 이름>/index.html (원고마다)
//   → 빌드하면 https://ur-team.com/admin/naver/ … 에 뜬다(관리자 로그인 뒤에만 보임, 검색 제외).
// 네이버는 글쓰기 API 가 없어서 자동 발행이 안 된다. 그래서 사장님이 단추 몇 번으로 옮겨 붙이게 만든다.
// 외부 라이브러리 없음. 원고 형식은 docs/네이버-올리기-도우미.md 참고.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, existsSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "naver");
const OUT = join(ROOT, "static", "admin", "naver");
const BASE = "https://ur-team.com";
const UTM = { utm_source: "naver_blog", utm_medium: "blog" };
const PHONE = /01[016789][-.\s]?\d{3,4}[-.\s]?\d{4}/; // 휴대폰 번호는 원고에 넣지 않는다

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// ── 원고 읽기 ───────────────────────────────────────────────
// .md: 첫 줄 <!-- {JSON} --> 아래에 간단한 글. 줄 하나 = 문단 하나.
//   ## 소제목 / ### 작은 소제목 / - 점 목록 / 1) 또는 1. 번호 목록 / > 인용 / --- 구분선
//   ![설명](/assets/img/… "사진 아래 글") 사진 / ▶ [단추 글자](주소) 상담 · 안내 링크
// 문단 안에서는 [글자](주소) 링크, **굵게** 를 쓸 수 있다.
export function parseMd(text) {
  const m = /^\s*<!--\s*(\{[\s\S]*?\})\s*-->\s*\n?/.exec(text);
  if (!m) throw new Error("첫 줄에 <!-- {JSON} --> 이 없습니다");
  const meta = JSON.parse(m[1]);
  const blocks = [];
  let list = null;
  for (const raw of text.slice(m[0].length).split(/\r?\n/)) {
    const line = raw.trim();
    const li = /^[-*·]\s+(.*)$/.exec(line), ol = /^(\d+)[.)]\s+(.*)$/.exec(line);
    if (li || ol) {
      const ordered = !!ol;
      if (!list || list.ordered !== ordered) { list = { type: "list", ordered, items: [] }; if (ordered) list.start = Number(ol[1]); blocks.push(list); }
      list.items.push(ordered ? ol[2] : li[1]);
      continue;
    }
    list = null;
    if (!line) continue;
    let x;
    if ((x = /^(#{2,3})\s+(.*)$/.exec(line))) blocks.push({ type: "heading", level: x[1].length, text: x[2] });
    else if ((x = /^>\s?(.*)$/.exec(line))) blocks.push({ type: "quote", text: x[1] });
    else if (/^-{3,}$/.test(line)) blocks.push({ type: "hr" });
    else if ((x = /^!\[([^\]]*)\]\((\S+?)(?:\s+"([^"]*)")?\)$/.exec(line))) blocks.push({ type: "image", src: x[2], alt: x[1], ...(x[3] ? { caption: x[3] } : {}) });
    else if ((x = /^▶\s*\[([^\]]+)\]\((\S+?)\)$/.exec(line))) blocks.push({ type: "cta", text: x[1], url: x[2] });
    else blocks.push({ type: "paragraph", text: line });
  }
  return { ...meta, blocks };
}

function load(file) {
  const text = readFileSync(join(SRC, file), "utf8");
  const d = file.endsWith(".md") ? parseMd(text) : JSON.parse(text);
  d.id = basename(file).replace(/\.(json|md)$/, "");
  const bad = (why) => { throw new Error(`${file}: ${why}`); };
  if (!/^\d{4}-\d{2}-\d{2}-[a-z0-9-]+$/.test(d.id)) bad("파일 이름은 YYYY-MM-DD-영문-슬러그 꼴이어야 합니다");
  d.date = d.date || d.id.slice(0, 10);
  if (!d.title) bad("title 이 없습니다");
  if (!Array.isArray(d.blocks) || !d.blocks.length) bad("blocks 가 비었습니다");
  d.tags = (d.tags || []).map((t) => String(t).replace(/^#/, "").replace(/\s+/g, "")).filter(Boolean);
  // 링크 꼬리표: 원고에 campaign 이 없으면 원문 블로그 글의 슬러그, 그것도 없으면 원고 이름
  d.campaign = d.campaign || (/\/blog\/([^/?#]+)/.exec(d.source || "") || [])[1] || d.id;
  if (PHONE.test(JSON.stringify(d))) bad("휴대폰 번호가 들어 있습니다 — 빼 주세요");
  for (const b of d.blocks) {
    if (b.type === "image") {
      if (!b.src) bad("사진(image)에 src 가 없습니다");
      if (b.src.startsWith("/") && !existsSync(join(ROOT, decodeURI(b.src)))) bad(`사진 파일이 없습니다: ${b.src}`);
      if (!b.alt) b.alt = b.caption || d.title;
    }
    if (b.type === "cta" && !(b.text && b.url)) bad("cta 에는 text 와 url 이 있어야 합니다");
  }
  if (!d.blocks.some((b) => b.type === "image")) bad("사진이 하나도 없습니다(대표 사진 1장 이상)");
  return d;
}

// ── 링크 · 사진 주소 ────────────────────────────────────────
// 유어팀 주소에는 utm 꼬리표를 붙인다(문의함에서 '네이버 블로그에서 옴'으로 보인다). 이미 있으면 둔다.
const tag = (url, campaign) => {
  let u;
  try { u = new URL(url, BASE); } catch { return url; }
  if (!/(^|\.)ur-team\.com$/.test(u.hostname)) return u.href;
  for (const [k, v] of Object.entries({ ...UTM, utm_campaign: campaign })) if (!u.searchParams.has(k)) u.searchParams.set(k, v);
  return u.href;
};
const abs = (src) => (/^https?:\/\//.test(src) ? src : BASE + (src.startsWith("/") ? "" : "/") + src);
const local = (src) => (src.startsWith(BASE + "/") ? src.slice(BASE.length) : src.startsWith("/") ? src : null);
const clean = (url) => { const u = url.replace(/^https?:\/\//, "").replace(/\?.*$/, "").replace(/#.*$/, "").replace(/\/$/, ""); return /(^|\.)ur-team\.com(\/|$)/.test(u) ? u + "/" : u; }; // 남의 주소(카카오톡)에는 끝에 / 를 붙이지 않는다

// 문단 안 글: [글자](주소) · **굵게** · 맨 주소 → 링크
function inline(text, campaign, plain = false) {
  const parts = [];
  const re = /\[([^\]]+)\]\((\S+?)\)|\*\*([^*]+)\*\*|(https?:\/\/[^\s<]+[^\s<.,)])/g;
  let i = 0, m;
  while ((m = re.exec(text))) {
    parts.push(plain ? text.slice(i, m.index) : esc(text.slice(i, m.index)));
    if (m[1]) { const h = tag(m[2], campaign); parts.push(plain ? `${m[1]} (${h})` : `<a href="${esc(h)}" target="_blank">${esc(m[1])}</a>`); }
    else if (m[3]) parts.push(plain ? m[3] : `<b>${esc(m[3])}</b>`);
    else { const h = tag(m[4], campaign); parts.push(plain ? h : `<a href="${esc(h)}" target="_blank">${esc(h)}</a>`); }
    i = re.lastIndex;
  }
  parts.push(plain ? text.slice(i) : esc(text.slice(i)));
  return parts.join("");
}

// ── 네이버 스마트에디터에 붙일 본문 ─────────────────────────
// 스마트에디터 ONE 은 붙여 넣은 글의 h2 · ul 같은 구조를 지우거나 바꾸는 일이 많아서,
// 누구 손에서도 같게 보이도록 '굵고 큰 글자 문단', '1) · 점을 직접 적은 문단'으로 만든다. 문단 사이에는 빈 줄.
const GAP = `<p><br></p>`;
export function clipHtml(d, marks = false) { // marks: 사진 대신 [사진 1] 자리 글자
  const c = d.campaign, out = []; let n = 0;
  for (const b of d.blocks) {
    if (b.type === "heading") out.push(`<p><span style="font-size:${b.level === 3 ? 16 : 19}px"><b>${inline(b.text, c)}</b></span></p>`);
    else if (b.type === "paragraph") out.push(`<p>${inline(b.text, c)}</p>`);
    else if (b.type === "quote") out.push(`<blockquote><p>“${inline(b.text, c)}”</p></blockquote>`);
    else if (b.type === "list") out.push(b.items.map((t, k) => `<p>${b.ordered ? `${(b.start || 1) + k}) ` : "· "}${inline(t, c)}</p>`).join(""));
    else if (b.type === "hr") out.push(`<hr>`);
    else if (b.type === "image" && marks) out.push(`<p>[사진 ${++n}]</p>` + (b.caption ? `<p><span style="font-size:13px;color:#777777">${esc(b.caption)}</span></p>` : ""));
    else if (b.type === "image") out.push(`<p><img src="${esc(abs(b.src))}" alt="${esc(b.alt)}" style="max-width:100%"></p>` + (b.caption ? `<p><span style="font-size:13px;color:#777777">${esc(b.caption)}</span></p>` : ""));
    else if (b.type === "cta") { const h = esc(tag(b.url, c)); out.push(`<p><b>▶ <a href="${h}" target="_blank">${esc(b.text)}</a></b></p><p><a href="${h}" target="_blank">${esc(clean(b.url))}</a></p>`); }
  }
  if (d.source) { const h = esc(tag(d.source, c)); out.push(`<p><span style="font-size:13px;color:#777777">원문: <a href="${h}" target="_blank">${esc(clean(d.source))}</a></span></p>`); }
  return out.join(GAP);
}
// 서식 없이 붙여야 할 때(휴대폰 앱 등) 쓰는 글자판
export function clipText(d) {
  const c = d.campaign, out = [];
  for (const b of d.blocks) {
    if (b.type === "heading") out.push(`■ ${inline(b.text, c, true)}`);
    else if (b.type === "paragraph") out.push(inline(b.text, c, true));
    else if (b.type === "quote") out.push(`“${inline(b.text, c, true)}”`);
    else if (b.type === "list") out.push(b.items.map((t, k) => `${b.ordered ? `${(b.start || 1) + k})` : "·"} ${inline(t, c, true)}`).join("\n"));
    else if (b.type === "hr") out.push("――――――");
    else if (b.type === "image") out.push(`[사진: ${b.caption || b.alt}]`);
    else if (b.type === "cta") out.push(`▶ ${b.text}\n${tag(b.url, c)}`);
  }
  if (d.source) out.push(`원문: ${tag(d.source, c)}`);
  return out.join("\n\n");
}

// ── 페이지 ─────────────────────────────────────────────────
const CSS = `:root{--bg:#f3f5f9;--card:#fff;--ink:#0f1216;--ink2:#353b44;--muted:#5d6570;--line:#e4e8ef;--line2:#cfd5df;--accent:#1747e6;--accent-bg:#eef2ff;--green:#03a94d;--green-dk:#027a38;--good:#11683a;--good-bg:#e7f6ee;--warn:#8a4b00;--warn-bg:#fff4e2}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 Pretendard,system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;-webkit-font-smoothing:antialiased;word-break:keep-all;overflow-wrap:anywhere}
a{color:var(--accent)}[hidden]{display:none!important}
.top{display:flex;align-items:center;gap:10px;padding:12px 16px;background:#0f1216;color:#fff;flex-wrap:wrap}
.top b{font-size:16px}.top a{color:#c3c9d2;font-size:14px;text-decoration:none}.top a:first-of-type{margin-left:auto}
main{max-width:860px;margin:0 auto;padding:20px 16px 80px}
h1{font-size:24px;line-height:1.35;letter-spacing:-.03em;margin:0 0 6px}
h2{font-size:18px;margin:0 0 10px;letter-spacing:-.02em}
.lead,.muted{color:var(--muted);font-size:14px}.lead{margin:0 0 16px}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px;margin-bottom:14px}
.btns{display:grid;gap:10px;grid-template-columns:1fr}
@media(min-width:720px){.btns{grid-template-columns:1fr 1fr}}
.big{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:60px;padding:10px 16px;border:0;border-radius:12px;background:var(--green);color:#fff;font:inherit;font-size:19px;font-weight:800;letter-spacing:-.02em;cursor:pointer;text-align:center;text-decoration:none}
.big:hover{background:var(--green-dk)}.big.done{background:var(--good)}
.big:focus-visible,.sm:focus-visible,input:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
.sub{display:flex;gap:8px;flex-wrap:wrap;margin-top:6px}
.sm{display:inline-flex;align-items:center;min-height:40px;padding:0 12px;border:1px solid var(--line2);border-radius:9px;background:#fff;color:var(--ink);font:inherit;font-size:14px;font-weight:600;cursor:pointer;text-decoration:none}
.toast{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);background:#0f1216;color:#fff;padding:12px 18px;border-radius:10px;font-weight:700;font-size:15px;box-shadow:0 6px 24px rgba(0,0,0,.25);z-index:9;max-width:calc(100% - 32px);text-align:center}
.steps{margin:0;padding-left:22px}.steps li{margin:4px 0}
.tabs{display:flex;gap:6px;margin-bottom:10px}.tabs button{flex:1;min-height:44px;border:1px solid var(--line2);border-radius:9px;background:#fff;font:inherit;font-weight:700;cursor:pointer}
.tabs button[aria-selected=true]{background:var(--ink);color:#fff;border-color:var(--ink)}
.title-box{font-size:18px;font-weight:700;background:var(--bg);border-radius:10px;padding:12px}
.tagline{background:var(--bg);border-radius:10px;padding:12px;font-size:15px}
.pics{display:grid;gap:12px;grid-template-columns:repeat(auto-fill,minmax(220px,1fr))}
.pic{border:1px solid var(--line);border-radius:12px;overflow:hidden;background:#fff}
.pic img{display:block;width:100%;height:auto;background:#eee}.pic div{padding:10px}.pic p{margin:0 0 8px;font-size:13px;color:var(--ink2)}
.check{display:flex;align-items:center;gap:10px;font-weight:700;font-size:17px;cursor:pointer}
.check input{width:26px;height:26px;accent-color:var(--good)}
.posted{background:var(--good-bg);border-color:#bfe6cf}
.warn{background:var(--warn-bg);color:var(--warn);border-radius:10px;padding:10px 12px;font-size:14px}
/* 미리보기 — 네이버 블로그 본문과 비슷하게 */
.preview{background:#fff;border:1px solid var(--line);border-radius:14px;padding:22px 18px;font-family:"Nanum Gothic","Apple SD Gothic Neo","Malgun Gothic",sans-serif;font-size:16px;line-height:1.8;color:#333}
.preview p{margin:0}.preview img{max-width:100%;height:auto}.preview blockquote{margin:0;padding:6px 14px;border-left:4px solid #ccc;color:#555}
.preview .ptitle{font-size:26px;font-weight:700;line-height:1.4;margin:0 0 18px;padding-bottom:14px;border-bottom:1px solid #eee;color:#111}
.list{list-style:none;margin:0;padding:0;display:grid;gap:10px}
.list li{display:flex;gap:12px;align-items:center;background:#fff;border:1px solid var(--line);border-radius:12px;padding:12px 14px}
.list li.on{background:var(--good-bg);border-color:#bfe6cf}
.list a{font-weight:700;color:var(--ink);text-decoration:none;font-size:16px;line-height:1.4}.list a:hover{text-decoration:underline}
.list .d{display:block;color:var(--muted);font-size:13px;font-weight:500;margin-top:2px}
.list input{width:24px;height:24px;flex:none;accent-color:var(--good)}`;

const head = (title) => `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>${esc(title)} | 네이버 올리기 도우미</title>
<style>${CSS}</style>
</head>
<body>
<div class="top"><b>네이버 올리기 도우미</b><a href="/admin/naver/">원고 목록</a><a href="/admin/">관리자</a></div>`;

// 페이지 안 동작(복사 · 사진 받기 · 올렸어요 표시) — 원고 자료는 <script type="application/json"> 에서 읽는다
const LIB = String.raw`function toast(m){var t=document.getElementById("toast");t.textContent=m;t.hidden=false;clearTimeout(toast.t);toast.t=setTimeout(function(){t.hidden=true},2600)}
function mark(b){b.classList.add("done");var o=b.getAttribute("data-label");b.textContent="✓ 복사했어요";setTimeout(function(){b.textContent=o;b.classList.remove("done")},2200)}
// 예전 방식: 화면의 글을 골라 잡고 복사 명령. 서식(굵게 · 링크 · 사진)도 같이 간다
function selectCopy(el){
  try{var s=window.getSelection(),r=document.createRange();r.selectNodeContents(el);s.removeAllRanges();s.addRange(r);var ok=document.execCommand("copy");s.removeAllRanges();return ok}catch(e){return false}
}
function textCopy(t){
  var a=document.createElement("textarea");a.value=t;a.setAttribute("readonly","");a.style.position="fixed";a.style.opacity="0";document.body.appendChild(a);a.select();
  var ok=false;try{ok=document.execCommand("copy")}catch(e){}document.body.removeChild(a);return ok;
}
function copyText(t,b,msg){
  var done=function(){mark(b);toast(msg)},fail=function(){if(textCopy(t))done();else toast("복사가 안 됐어요. 글자를 길게 눌러 직접 복사해 주세요")};
  if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(t).then(done,fail);else fail();
}
function copyRich(b){
  var html=document.getElementById("clip").innerHTML,text=D.text;
  var done=function(){mark(b);toast("본문을 복사했어요. 네이버 글쓰기 본문 칸에 붙여 넣으세요")};
  var fallback=function(){if(selectCopy(document.getElementById("clip")))done();else{toast("자동 복사가 막혔어요. 아래 미리보기를 길게 눌러 '전체 선택 → 복사' 해 주세요");document.getElementById("preview").scrollIntoView({behavior:"smooth"})}};
  try{
    if(navigator.clipboard&&window.ClipboardItem&&navigator.clipboard.write){
      var item=new ClipboardItem({"text/html":new Blob([html],{type:"text/html"}),"text/plain":new Blob([text],{type:"text/plain"})});
      navigator.clipboard.write([item]).then(done,fallback);return;
    }
  }catch(e){}
  fallback();
}
document.addEventListener("click",function(e){
  var b=e.target.closest("[data-act]");if(!b)return;var a=b.getAttribute("data-act");
  if(a==="title")copyText(D.title,b,"제목을 복사했어요. 제목 칸에 붙여 넣으세요");
  else if(a==="body")copyRich(b);
  else if(a==="plain")copyText(D.text,b,"서식 없이 글자만 복사했어요");
  else if(a==="tags")copyText(D.tags.map(function(t){return"#"+t}).join(" "),b,"태그를 복사했어요. 발행 창의 태그 칸에 붙여 넣으세요");
  else if(a==="tags-comma")copyText(D.tags.join(", "),b,"쉼표로 나눈 태그를 복사했어요");
  else if(a==="jpg")saveJpg(Number(b.getAttribute("data-i")),b);
  else if(a==="zip")saveZip(b);
});
// 사진: 웹 사진(webp)을 어디서나 올라가는 JPG 로 바꿔 받는다
function toJpg(src){
  return fetch(src).then(function(r){if(!r.ok)throw 0;return r.blob()}).then(function(bl){
    return new Promise(function(ok,no){var im=new Image(),u=URL.createObjectURL(bl);im.onload=function(){
      var c=document.createElement("canvas");c.width=im.naturalWidth;c.height=im.naturalHeight;var x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.drawImage(im,0,0);URL.revokeObjectURL(u);
      c.toBlob(function(j){j?ok(j):no()},"image/jpeg",0.92)};im.onerror=no;im.src=u});
  });
}
function give(blob,name){var u=URL.createObjectURL(blob),a=document.createElement("a");a.href=u;a.download=name;document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(u)},4000)}
function saveJpg(i,b){var p=D.images[i];b.disabled=true;toJpg(p.local).then(function(j){give(j,p.name);toast(p.name+" 받았어요")},function(){toast("사진을 바꾸지 못했어요. '원본 받기'를 눌러 주세요")}).then(function(){b.disabled=false})}
// 묶음 파일(zip) — 라이브러리 없이 '압축 안 한 zip' 을 직접 만든다
var CRC=(function(){var t=[];for(var n=0;n<256;n++){var c=n;for(var k=0;k<8;k++)c=c&1?0xEDB88320^(c>>>1):c>>>1;t[n]=c>>>0}return t})();
function crc32(u){var c=0xFFFFFFFF;for(var i=0;i<u.length;i++)c=CRC[(c^u[i])&255]^(c>>>8);return(c^0xFFFFFFFF)>>>0}
function zip(files){
  var enc=new TextEncoder(),parts=[],cen=[],off=0;
  files.forEach(function(f){
    var nm=enc.encode(f.name),d=f.data,crc=crc32(d),h=new DataView(new ArrayBuffer(30));
    h.setUint32(0,0x04034b50,true);h.setUint16(4,20,true);h.setUint16(6,0x0800,true);h.setUint16(8,0,true);h.setUint32(10,0x210000,true);
    h.setUint32(14,crc,true);h.setUint32(18,d.length,true);h.setUint32(22,d.length,true);h.setUint16(26,nm.length,true);h.setUint16(28,0,true);
    parts.push(h,nm,d);
    var c=new DataView(new ArrayBuffer(46));c.setUint32(0,0x02014b50,true);c.setUint16(4,20,true);c.setUint16(6,20,true);c.setUint16(8,0x0800,true);c.setUint16(10,0,true);c.setUint32(12,0x210000,true);
    c.setUint32(16,crc,true);c.setUint32(20,d.length,true);c.setUint32(24,d.length,true);c.setUint16(28,nm.length,true);c.setUint32(42,off,true);
    cen.push(c,nm);off+=30+nm.length+d.length;
  });
  var size=cen.reduce(function(s,x){return s+x.byteLength},0),e=new DataView(new ArrayBuffer(22));
  e.setUint32(0,0x06054b50,true);e.setUint16(8,files.length,true);e.setUint16(10,files.length,true);e.setUint32(12,size,true);e.setUint32(16,off,true);
  return new Blob(parts.concat(cen,[e]),{type:"application/zip"});
}
function saveZip(b){
  b.disabled=true;var o=b.textContent;b.textContent="사진 묶는 중…";
  Promise.all(D.images.map(function(p){return toJpg(p.local).then(function(j){return j.arrayBuffer()}).then(function(a){return{name:p.name,data:new Uint8Array(a)}})}))
  .then(function(fs){give(zip(fs),D.id+"-photos.zip");toast("사진 "+fs.length+"장을 묶어 받았어요")},function(){toast("묶음 받기가 안 됐어요. 아래에서 한 장씩 받아 주세요")})
  .then(function(){b.disabled=false;b.textContent=o});
}
`;
const JS = String.raw`(function(){
var D=JSON.parse(document.getElementById("kit-data").textContent);
var KEY="naverkit:posted:"+D.id;
`+LIB+String.raw`
// 올렸어요 표시 — 이 기기에만 기억
var cb=document.getElementById("posted");
function paint(){document.getElementById("posted-card").classList.toggle("posted",cb.checked)}
try{cb.checked=localStorage.getItem(KEY)==="1"}catch(e){}paint();
cb.addEventListener("change",function(){try{cb.checked?localStorage.setItem(KEY,"1"):localStorage.removeItem(KEY)}catch(e){}paint();toast(cb.checked?"올린 글로 표시했어요":"표시를 지웠어요")});
// 안내 탭(컴퓨터 / 휴대폰)
var tabs=document.querySelectorAll("[data-tab]");
function show(k){tabs.forEach(function(t){var on=t.getAttribute("data-tab")===k;t.setAttribute("aria-selected",on);document.getElementById("g-"+t.getAttribute("data-tab")).hidden=!on})}
tabs.forEach(function(t){t.addEventListener("click",function(){show(t.getAttribute("data-tab"))})});
show(/Android|iPhone|iPad|Mobile/i.test(navigator.userAgent)?"phone":"pc");
})();`;

const pics = (d) => d.blocks.filter((b) => b.type === "image").map((b, i) => {
    const loc = local(b.src) || b.src;
    const stem = basename(loc).replace(/\.\w+$/, "").replace(/\.w\d+$/, "");
    return { local: loc, abs: abs(b.src), name: `${String(i + 1).padStart(2, "0")}-${stem}.jpg`, caption: b.caption || "", alt: b.alt };
  });

function draftPage(d) {
  const images = pics(d);
  const data = { id: d.id, title: d.title, tags: d.tags, text: clipText(d), images: images.map(({ local, name }) => ({ local, name })) };
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  const chars = clipText(d).replace(/\s/g, "").length;
  return `${head(d.title)}
<main>
<p class="muted">${esc(d.date)} 원고 · 사진 ${images.length}장 · 태그 ${d.tags.length}개 · 본문 약 ${chars.toLocaleString("ko-KR")}자${d.source ? ` · <a href="${esc(d.source)}" target="_blank" rel="noopener">홈페이지 원문 보기</a>` : ""}</p>
<h1>${esc(d.title)}</h1>
<p class="lead">아래 초록 단추를 ①부터 차례로 누르고, 네이버 블로그 글쓰기 화면에 붙여 넣으면 끝이에요. 처음이면 <a href="#guide">올리는 순서</a>를 먼저 보세요.</p>

<section class="card" aria-labelledby="h-copy">
<h2 id="h-copy">복사 단추</h2>
<div class="btns">
<div><button type="button" class="big" data-act="title" data-label="① 제목 복사">① 제목 복사</button>
<p class="title-box" style="margin:8px 0 0">${esc(d.title)}</p></div>
<div><button type="button" class="big" data-act="body" data-label="② 본문 전체 복사">② 본문 전체 복사</button>
<div class="sub"><button type="button" class="sm" data-act="plain" data-label="글자만 복사 (서식 없이)">글자만 복사 (서식 없이)</button></div>
<p class="muted" style="margin:6px 0 0">사진 · 소제목 · 링크(꼬리표 포함)가 함께 복사돼요. 휴대폰 앱에서 모양이 깨지면 '글자만 복사'를 쓰세요.</p></div>
<div><a class="big" href="#pics">③ 사진 한꺼번에 받기</a>
<p class="muted" style="margin:6px 0 0">아래 사진 칸으로 내려가요. 묶음(zip) 또는 한 장씩 받을 수 있어요.</p></div>
<div><button type="button" class="big" data-act="tags" data-label="④ 태그 복사">④ 태그 복사</button>
<div class="sub"><button type="button" class="sm" data-act="tags-comma" data-label="쉼표로 나눠 복사">쉼표로 나눠 복사</button></div>
<p class="tagline" style="margin:8px 0 0">${d.tags.map((t) => "#" + esc(t)).join(" ")}</p>
<p class="muted" style="margin:6px 0 0">네이버 태그 칸에 '#태그 #태그' 꼴 그대로 붙여 넣으세요. 하나씩 나뉘지 않고 한 덩어리로 들어가면 지우고 '쉼표로 나눠 복사'로 다시 해 보세요. 태그는 30개까지, 띄어쓰기 없이 써야 해요.</p></div>
</div>
</section>

<section class="card" id="guide" aria-labelledby="h-guide">
<h2 id="h-guide">올리는 순서</h2>
<div class="tabs" role="tablist"><button type="button" role="tab" data-tab="pc">컴퓨터로 올릴 때</button><button type="button" role="tab" data-tab="phone">휴대폰 앱으로 올릴 때</button></div>
<ol class="steps" id="g-pc">
<li>네이버 블로그에서 <b>글쓰기</b>를 엽니다.</li>
<li><b>① 제목 복사</b> → 제목 칸을 누르고 붙여넣기(Ctrl+V).</li>
<li><b>② 본문 전체 복사</b> → 본문 칸을 누르고 붙여넣기(Ctrl+V). 사진 · 굵은 소제목 · 링크가 함께 들어가요.</li>
<li>사진이 빈칸이나 회색 상자로 보이면 그 사진을 지우고, <b>③ 사진 받기</b>로 받은 사진을 에디터의 <b>사진</b> 단추로 같은 자리에 넣어 주세요(자리는 아래 미리보기 참고).</li>
<li>오른쪽 위 <b>발행</b>을 누르면 태그 칸이 나와요. <b>④ 태그 복사</b> → 태그 칸에 붙여넣기 → <b>발행</b>.</li>
<li>다 올렸으면 맨 아래 <b>네이버에 올렸어요</b>에 체크해 두세요.</li>
</ol>
<ol class="steps" id="g-phone" hidden>
<li>먼저 <b>③ 사진 받기</b>에서 사진을 한 장씩 받아 둡니다(사진을 길게 눌러 <b>사진 앱에 저장</b>해도 돼요).</li>
<li>네이버 블로그 앱 → 아래 <b>글쓰기(연필)</b>.</li>
<li>이 화면으로 돌아와 <b>① 제목 복사</b> → 앱의 제목 칸을 길게 눌러 <b>붙여넣기</b>.</li>
<li><b>② 본문 전체 복사</b> → 앱의 본문 칸을 길게 눌러 <b>붙여넣기</b>. 글이 이상하게 들어가면 지우고 <b>글자만 복사</b>로 다시 붙여 넣으세요.</li>
<li>본문의 <b>[사진: …]</b> 자리나 미리보기에서 사진이 있던 자리에, 앱의 <b>사진</b> 단추로 받아 둔 사진을 넣고 [사진: …] 글자는 지웁니다.</li>
<li><b>등록(발행)</b> 화면의 태그 칸에 <b>④ 태그 복사</b>한 것을 붙여 넣고 등록.</li>
<li>다 올렸으면 맨 아래 <b>네이버에 올렸어요</b>에 체크.</li>
</ol>
</section>

<section class="card" id="pics" aria-labelledby="h-pics">
<h2 id="h-pics">③ 사진 ${images.length}장</h2>
<div class="btns" style="margin-bottom:12px"><button type="button" class="big" data-act="zip">사진 ${images.length}장 한 번에 받기 (zip)</button></div>
<p class="muted" style="margin:0 0 10px">휴대폰에서는 zip 보다 <b>한 장씩 받기</b>가 편해요. 사진을 길게 눌러 '사진 앱에 저장'해도 됩니다. 받은 사진 이름 앞 숫자가 본문에 들어가는 순서예요.</p>
<div class="pics">
${images.map((p, i) => `<figure class="pic" style="margin:0"><img src="${esc(p.local)}" alt="${esc(p.alt)}" loading="lazy"><div><p><b>${i + 1}번</b> ${esc(p.caption || p.alt)}</p><div class="sub"><button type="button" class="sm" data-act="jpg" data-i="${i}">한 장 받기 (JPG)</button><a class="sm" href="${esc(p.local)}" download>원본 받기</a></div></div></figure>`).join("\n")}
</div>
</section>

<section class="card" id="posted-card">
<label class="check"><input type="checkbox" id="posted"> 네이버에 올렸어요</label>
<p class="muted" style="margin:6px 0 0">체크는 이 기기(브라우저)에만 기억돼요. 다른 기기에서는 따로 체크해 주세요.</p>
</section>

<section aria-labelledby="h-prev" id="preview">
<h2 id="h-prev" style="margin:22px 0 10px">미리보기 — 붙여 넣으면 이렇게 보여요</h2>
<div class="preview"><p class="ptitle">${esc(d.title)}</p><div id="clip">${clipHtml(d)}</div></div>
<p class="muted">파란 글자 링크에는 utm 꼬리표(utm_source=naver_blog · utm_campaign=${esc(d.campaign)})가 붙어 있어, 이 글을 보고 문의하면 관리자 문의함에 '네이버 블로그'로 보여요.</p>
</section>
</main>
<div class="toast" id="toast" role="status" aria-live="polite" hidden></div>
<script type="application/json" id="kit-data">${json}</script>
<script>${JS}</script>
</body>
</html>
`;
}

function listPage(ds) {
  const LJS = `(function(){document.querySelectorAll("[data-id]").forEach(function(li){var k="naverkit:posted:"+li.getAttribute("data-id"),cb=li.querySelector("input");
try{cb.checked=localStorage.getItem(k)==="1"}catch(e){}li.classList.toggle("on",cb.checked);
cb.addEventListener("change",function(){try{cb.checked?localStorage.setItem(k,"1"):localStorage.removeItem(k)}catch(e){}li.classList.toggle("on",cb.checked);count()})});
function count(){var n=document.querySelectorAll("[data-id] input:not(:checked)").length;document.getElementById("left").textContent=n?"아직 안 올린 원고 "+n+"개":"모두 올렸어요"}count()})();`;
  const first = ds.filter((d) => d.order).sort((a, b) => a.order - b.order); // 원고 첫 줄의 order · why = 먼저 올릴 순서와 까닭
  const row = (d, n = "") => `<li data-id="${esc(d.id)}"><input type="checkbox" aria-label="${esc(d.title)} — 올렸어요"><a href="/admin/naver/${esc(d.id)}/">${n}${esc(d.title)}<span class="d">${d.why ? `${esc(d.why)}<br>` : ""}${esc(d.date)} · 사진 ${d.blocks.filter((b) => b.type === "image").length}장 · 태그 ${d.tags.length}개</span></a></li>`;
  return `${head("원고 목록")}
<main>
<h1>네이버 블로그 원고</h1>
<p class="lead">원고를 누르면 제목 · 본문 · 사진 · 태그를 단추로 복사할 수 있어요. <b id="left"></b></p>
<p><a class="big" href="/admin/naver/reserve/">한 화면에서 차례로 예약 걸기</a></p>
${first.length ? `<h2>먼저 올릴 순서</h2>
<p class="muted">하루에 하나씩, 위에서부터 올려 주세요.</p>
<ol class="list">
${first.map((d) => row(d, `${d.order}. `)).join("\n")}
</ol>
<h2 style="margin-top:32px">나머지 원고</h2>` : ""}
<ul class="list">
${ds.filter((d) => !d.order).map((d) => row(d)).join("\n")}
</ul>
<p class="muted" style="margin-top:16px">체크(올렸어요)는 이 기기에만 기억돼요.</p>
</main>
<script>${LJS}</script>
</body>
</html>
`;
}

// ── 한 화면에서 차례로 예약 걸기 (/admin/naver/reserve/) ──────
// naver/schedule.json 의 순서대로 글을 하나씩 보여 준다. 네이버에 저절로 올리지는 않는다(사람이 '예약' 발행을 누른다).
const RCSS = `main.rs{max-width:620px;padding-top:14px}
.rs-top{display:flex;justify-content:space-between;align-items:baseline;gap:10px;font-size:14px;color:var(--muted)}
.rs-bar{height:6px;border-radius:3px;background:var(--line);margin:6px 0 14px;overflow:hidden}.rs-bar i{display:block;height:100%;width:0;background:var(--good);transition:width .3s}
.rs h1{font-size:20px;margin:0 0 12px}
.st{display:flex;gap:12px;padding:12px 0;border-top:1px solid var(--line)}.st:first-of-type{border-top:0}
.st>b{flex:none;width:28px;height:28px;border-radius:50%;background:var(--bg);display:grid;place-items:center;font-size:14px}
.st.ok>b{background:var(--good);color:#fff}.st>div{flex:1;min-width:0}.st p{margin:6px 0 0}
.st .big{min-height:48px;font-size:16px}.when{font-size:19px;font-weight:800;letter-spacing:-.02em}
.rs-pic{display:flex;gap:10px;align-items:center;margin-top:8px}.rs-pic img{width:84px;height:60px;object-fit:cover;border-radius:6px;background:#eee;flex:none}.rs-pic span{font-size:13px;color:var(--ink2);flex:1;min-width:0}
.rs-list{list-style:none;margin:0;padding:0}.rs-list button{display:flex;gap:10px;width:100%;padding:10px 4px;border:0;border-top:1px solid var(--line);background:none;font:inherit;font-size:14px;text-align:left;cursor:pointer;color:var(--ink)}
.rs-list li:first-child button{border-top:0}.rs-list time{flex:none;width:106px;color:var(--muted)}.rs-list em{margin-left:auto;font-style:normal;flex:none;color:var(--good);font-weight:700}
.rs-list button[aria-current=true]{font-weight:800}.rs-date{display:flex;flex-wrap:wrap;gap:8px;align-items:center;font-size:14px}.rs-date input{min-height:40px;padding:0 10px;border:1px solid var(--line2);border-radius:9px;font:inherit}
@media(prefers-reduced-motion:reduce){.rs-bar i{transition:none}}`;
const RJS = String.raw`(function(){
var ALL=JSON.parse(document.getElementById("kit-data").textContent),D=ALL[0],cur=0,SK="naverkit:reserve",S={start:"",done:{},step:{}};
try{S=Object.assign(S,JSON.parse(localStorage.getItem(SK)||"{}"))}catch(e){}
function save(){try{localStorage.setItem(SK,JSON.stringify(S))}catch(e){}}
function $(i){return document.getElementById(i)}
`+LIB+String.raw`
function iso(d){return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")+"-"+String(d.getDate()).padStart(2,"0")}
function day(s,n){var p=s.split("-");return new Date(+p[0],p[1]-1,+p[2]+(n||0))}
function ko(s,y){var d=day(s);return(y?d.getFullYear()+"년 ":"")+(d.getMonth()+1)+"월 "+d.getDate()+"일 ("+"일월화수목금토"[d.getDay()]+")"}
// 예약한 글은 예약한 날짜를 지키고, 남은 글은 시작 날짜부터 하루에 하나씩(이미 예약한 날은 건너뜀)
function dates(){
  if(!S.start)return ALL.map(function(a){return S.done[a.id]||a.date});
  var used={},n=0;Object.keys(S.done).forEach(function(k){used[S.done[k]]=1});
  return ALL.map(function(a){if(S.done[a.id])return S.done[a.id];var x;do{x=iso(day(S.start,n++))}while(used[x]);return x});
}
function late(){var ds=dates(),t=iso(new Date());return ALL.some(function(a,i){return!S.done[a.id]&&ds[i]<t})}
function draw(){
  D=ALL[cur];var ds=dates(),n=ALL.filter(function(a){return S.done[a.id]}).length,st=S.step[D.id]||{};
  $("cnt").textContent=ALL.length+"편 가운데 "+n+"편 예약했어요";$("bar").style.width=n/ALL.length*100+"%";
  $("ttl").textContent=D.title;$("no").textContent=(cur+1)+"번째 글";$("when").textContent=ko(ds[cur],1);$("tags").textContent=D.tags.map(function(t){return"#"+t}).join(" ");
  $("clip").innerHTML=D.html;$("late").hidden=!late();$("start").value=S.start||ds[cur];
  $("pn").textContent=D.images.length;$("pics").textContent="";
  D.images.forEach(function(p,i){var r=document.createElement("div");r.className="rs-pic";var im=new Image();im.src=p.local;im.alt="";var s=document.createElement("span");s.textContent="[사진 "+(i+1)+"] "+p.cap;
    var b=document.createElement("button");b.type="button";b.className="sm";b.textContent="사진 "+(i+1)+" 복사";b.setAttribute("data-label",b.textContent);b.setAttribute("data-r","pic");b.setAttribute("data-i",i);r.append(im,s,b);$("pics").append(r)});
  document.querySelectorAll(".st").forEach(function(x){x.classList.toggle("ok",!!st[x.getAttribute("data-s")]||!!S.done[D.id])});
  var ok=!!S.done[D.id];$("next").textContent=ok?"예약 표시 지우기":"예약했어요, 다음 글";$("next").classList.toggle("done",ok);
  $("list").textContent="";ALL.forEach(function(a,i){var li=document.createElement("li"),b=document.createElement("button"),t=document.createElement("time"),s=document.createElement("span");b.type="button";b.setAttribute("data-go",i);b.setAttribute("aria-current",i===cur);t.textContent=ko(ds[i]);s.textContent=a.title;b.append(t,s);if(S.done[a.id]){var e=document.createElement("em");e.textContent="예약함";b.append(e)}li.append(b);$("list").append(li)});
  $("all").hidden=n<ALL.length;
}
function step(k){var id=D.id;(S.step[id]=S.step[id]||{})[k]=1;save();var x=document.querySelector('.st[data-s="'+k+'"]');if(x)x.classList.add("ok")}
function rich(html,b,msg){ // 서식까지 복사. 막히면 화면에 숨긴 글을 골라 잡아 복사
  var ok=function(){mark(b);toast(msg);step("body")},no=function(){var h=$("hold");h.innerHTML=html;h.hidden=false;var r=selectCopy(h);h.hidden=true;h.textContent="";r?ok():toast("복사가 막혔어요. 크롬에서 열어 다시 눌러 주세요")};
  try{if(navigator.clipboard&&window.ClipboardItem&&navigator.clipboard.write){navigator.clipboard.write([new ClipboardItem({"text/html":new Blob([html],{type:"text/html"}),"text/plain":new Blob([D.text],{type:"text/plain"})})]).then(ok,no);return}}catch(e){}no();
}
function png(src){return new Promise(function(ok,no){var im=new Image();im.onload=function(){var c=document.createElement("canvas");c.width=im.naturalWidth;c.height=im.naturalHeight;var x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(0,0,c.width,c.height);x.drawImage(im,0,0);c.toBlob(function(j){j?ok(j):no()},"image/png")};im.onerror=no;im.src=src})}
function pic(i,b){var bad=function(){toast("사진 복사가 안 됐어요. '사진 모두 받기'를 써 주세요")};
  try{navigator.clipboard.write([new ClipboardItem({"image/png":png(D.images[i].local)})]).then(function(){mark(b);toast("사진 "+(i+1)+"을 복사했어요. [사진 "+(i+1)+"] 글자를 지운 자리에 붙여 넣으세요");step("pic")},bad)}catch(e){bad()}}
function nextUp(){for(var k=1;k<=ALL.length;k++){var i=(cur+k)%ALL.length;if(!S.done[ALL[i].id])return i}return cur}
document.addEventListener("click",function(e){
  var g=e.target.closest("[data-go]");if(g){cur=+g.getAttribute("data-go");draw();scrollTo(0,0);return}
  var b=e.target.closest("[data-r]");if(!b)return;var a=b.getAttribute("data-r");
  if(a==="title"){copyText(D.title,b,"제목을 복사했어요. 제목 칸에 붙여 넣으세요");step("title")}
  else if(a==="body")rich(D.html,b,"본문을 복사했어요. 본문 칸에 붙여 넣으세요");
  else if(a==="marks")rich(D.marks,b,"사진 자리를 표시한 본문을 복사했어요");
  else if(a==="tags"){copyText(D.tags.map(function(t){return"#"+t}).join(" "),b,"태그를 복사했어요. 발행 창의 태그 칸에 붙여 넣으세요");step("tags")}
  else if(a==="pic")pic(+b.getAttribute("data-i"),b);
  else if(a==="zip")saveZip(b);
  else if(a==="open"){var w=Math.max(700,screen.availWidth-660);window.open("https://blog.naver.com/GoBlogWrite.naver","naverwrite","left="+(screen.availWidth-w)+",top=0,width="+w+",height="+screen.availHeight)}
  else if(a==="shift"){S.start=iso(day(iso(new Date()),1));save();draw();toast("남은 글을 내일부터 하루에 하나씩으로 바꿨어요")}
  else if(a==="next"){
    if(S.done[D.id]){delete S.done[D.id];try{localStorage.removeItem("naverkit:posted:"+D.id)}catch(x){}save();draw();return}
    S.done[D.id]=dates()[cur];try{localStorage.setItem("naverkit:posted:"+D.id,"1")}catch(x){}save();cur=nextUp();draw();scrollTo(0,0);toast("예약한 글로 표시했어요")}
});
$("start").addEventListener("change",function(){if(this.value){S.start=this.value;save();draw();toast("남은 글을 이 날짜부터 하루에 하나씩으로 바꿨어요")}});
for(var i=0;i<ALL.length;i++)if(!S.done[ALL[i].id]){cur=i;break}
draw();
})();`;

function reservePage(ds, plan) {
  const by = new Map(ds.map((d) => [d.id, d])), seen = new Set();
  const all = plan.map(({ date, id }) => {
    const d = by.get(id);
    if (!d) throw new Error(`schedule.json: 원고가 없습니다: ${id}`);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || seen.has(date) || seen.has(id)) throw new Error(`schedule.json: 날짜가 틀렸거나 겹칩니다: ${date} ${id}`);
    seen.add(date).add(id);
    return { id, date, title: d.title, tags: d.tags, text: clipText(d), html: clipHtml(d), marks: clipHtml(d, true), images: pics(d).map((p) => ({ local: p.local, name: p.name, cap: p.caption || p.alt })) };
  });
  const st = (k, n, html) => `<div class="st" data-s="${k}"><b>${n}</b><div>${html}</div></div>`;
  return `${head("차례로 예약 걸기").replace("</style>", RCSS + "</style>")}
<main class="rs">
<div class="rs-top"><span id="cnt"></span><button type="button" class="sm" data-r="open">네이버 글쓰기 옆에 열기</button></div>
<div class="rs-bar"><i id="bar"></i></div>
<p class="warn" id="late" hidden>날짜가 지난 글이 있어요. <button type="button" class="sm" data-r="shift">남은 글을 내일부터 다시 매기기</button></p>
<p class="card posted" id="all" hidden><b>모두 예약했어요.</b> 네이버 블로그 글쓰기의 예약 글 목록에서 날짜를 한 번 더 확인해 주세요.</p>
<section class="card">
<p class="muted" style="margin:0" id="no"></p>
<h1 id="ttl"></h1>
${st("title", 1, `<button type="button" class="big" data-r="title" data-label="제목 복사">제목 복사</button><p class="muted">네이버 제목 칸을 누르고 Ctrl+V</p>`)}
${st("body", 2, `<button type="button" class="big" data-r="body" data-label="본문 복사">본문 복사</button><p class="muted">본문 칸을 누르고 Ctrl+V. 사진이 보이면 3번은 건너뛰세요.</p>`)}
${st("pic", 3, `<details><summary><b>사진이 안 보일 때만</b> (사진 <span id="pn"></span>장)</summary><p class="muted">붙인 본문을 지우고 아래 단추로 다시 붙이면 사진 자리에 [사진 1]처럼 적혀요. 그 글자를 지우고 사진을 복사해 붙여 넣으세요.</p><p><button type="button" class="sm" data-r="marks" data-label="사진 자리를 표시한 본문 복사">사진 자리를 표시한 본문 복사</button></p><div id="pics"></div><p><button type="button" class="sm" data-r="zip">사진 모두 받기 (zip)</button></p></details>`)}
${st("tags", 4, `<button type="button" class="big" data-r="tags" data-label="태그 복사">태그 복사</button><p class="muted">오른쪽 위 발행을 누르면 태그 칸이 나와요.</p><p class="muted" id="tags"></p>`)}
${st("when", 5, `<span class="when" id="when"></span><p class="muted">같은 발행 창에서 발행 시간을 '예약'으로 바꾸고 이 날짜를 고른 뒤 발행을 누르세요. 시간은 편한 때로, 매일 같게 하면 편해요.</p>`)}
<button type="button" class="big" id="next" data-r="next" style="margin-top:8px"></button>
</section>
<section class="card"><h2>전체 순서</h2><ul class="rs-list" id="list"></ul>
<p class="rs-date" style="margin:14px 0 0"><label for="start">남은 글 시작 날짜</label><input type="date" id="start"><span class="muted">하루에 하나씩 다시 매겨요</span></p></section>
<details class="card"><summary>본문 미리보기</summary><div class="preview" id="preview" style="margin-top:12px"><div id="clip"></div></div></details>
<p class="muted">표시는 이 컴퓨터의 이 브라우저에만 기억돼요. 여기서 날짜를 바꿔도 네이버에 이미 걸어 둔 예약은 바뀌지 않아요.</p>
</main>
<div id="hold" hidden style="position:absolute;left:-9999px;width:600px"></div>
<div class="toast" id="toast" role="status" aria-live="polite" hidden></div>
<script type="application/json" id="kit-data">${JSON.stringify(all).replace(/</g, "\\u003c")}</script>
<script>${RJS}</script>
</body>
</html>
`;
}

// ── 실행 ───────────────────────────────────────────────────
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (!existsSync(SRC)) { console.error("naver/ 폴더가 없습니다"); process.exit(1); }
  const files = readdirSync(SRC).filter((f) => /^\d{4}-\d{2}-\d{2}-.*\.(json|md)$/.test(f));
  const ds = files.map(load).sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
  const ids = new Set();
  for (const d of ds) { if (ids.has(d.id)) throw new Error(`같은 이름의 원고가 둘: ${d.id}`); ids.add(d.id); }
  rmSync(OUT, { recursive: true, force: true });
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, "index.html"), listPage(ds));
  for (const d of ds) {
    mkdirSync(join(OUT, d.id), { recursive: true });
    writeFileSync(join(OUT, d.id, "index.html"), draftPage(d));
  }
  mkdirSync(join(OUT, "reserve"), { recursive: true });
  writeFileSync(join(OUT, "reserve", "index.html"), reservePage(ds, JSON.parse(readFileSync(join(SRC, "schedule.json"), "utf8"))));
  console.log(`네이버 올리기 도우미: 원고 ${ds.length}개 → static/admin/naver/`);
}

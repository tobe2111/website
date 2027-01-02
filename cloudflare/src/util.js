// 순수 유틸 (Node/Workers 공통)
import { romanize, coreName } from "./roman.js";
export function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}
/** 리포트 안 '줄의 목록'에 섞인 빈 줄(null)을 모두 뺌. 뺀 개수를 돌려줌 (리포트는 그 자리에서 고쳐짐).
    빈 줄 하나에 고객 리포트 화면이 '불러오는 중'에서 영영 멈췄음 (2027-01-02, 칸을 비워 보는 시험에서 발견).
    숫자 목록(그래프 값)의 null 은 '그날 값 없음'이라는 뜻이라 그대로 둠 */
export function dropHoles(v) {
  if (!v || typeof v !== "object") return 0;
  let n = 0;
  if (Array.isArray(v) && v.some((x) => x && typeof x === "object")) {
    const keep = v.filter((x) => x != null);
    n += v.length - keep.length;
    if (n) v.splice(0, v.length, ...keep);
  }
  for (const x of Array.isArray(v) ? v : Object.values(v)) n += dropHoles(x);
  return n;
}
export function cap(s, n) {
  return String(s == null ? "" : s).slice(0, n);
}
// 주소에 쓸 짧은 영문 이름.
// 한글을 그대로 두면 `/t/서초구-상인회` 가 복사될 때 `/t/%EC%84%9C…` 로 늘어난다
// (한 글자 = 9바이트). 알림톡 버튼·명함·구두 안내 어디에도 쓰기 어렵다.
// 그래서 로마자로 옮기고, 조직 형태를 나타내는 흔한 말(상인회·법무법인…)은 떼고,
// 24자에서 자른다. "서초구 상인회" → seochogu, "한빛법무법인" → hanbit
const SLUG_MAX = 24;
export function slugify(name) {
  const core = coreName(name);
  const full = romanize(core).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  if (full.length <= SLUG_MAX) return full || "biz";
  // 길면 낱말 경계에서 자른다, 한가운데서 자르면 뜻 없는 조각이 남는다("…-seochog")
  let out = "";
  for (const w of full.split("-")) {
    if (!out) { out = w.slice(0, SLUG_MAX); continue; }
    if (out.length + 1 + w.length > SLUG_MAX) break;
    out += "-" + w;
  }
  return out.replace(/-+$/g, "") || "biz";
}
export function parseCookies(header = "") {
  const out = {};
  String(header).split(";").forEach((pair) => {
    const idx = pair.indexOf("=");
    if (idx === -1) return;
    const k = pair.slice(0, idx).trim();
    if (k) out[k] = decodeURIComponent(pair.slice(idx + 1).trim());
  });
  return out;
}
// LIKE 와일드카드 이스케이프
export function likeParam(q) {
  return "%" + String(q).replace(/[%_\\]/g, (c) => "\\" + c) + "%";
}
export const clip = (s, n = 160) => {
  s = String(s || "").replace(/\s+/g, " ").trim();
  return s.length > n ? s.slice(0, n - 1) + "…" : s;
};

// 매직바이트로 이미지 형식 판별 (선언 MIME 불신). Uint8Array 입력.
export function sniffImage(b) {
  if (!b || b.length < 12) return null;
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return "image/gif";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  return null;
}
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024;

// 바이트 → 사람이 읽는 크기
export function fmtBytes(n) {
  n = Number(n) || 0;
  if (n < 1024) return n + " B";
  if (n < 1024 * 1024) return (n / 1024).toFixed(0) + " KB";
  if (n < 1024 * 1024 * 1024) return (n / 1024 / 1024).toFixed(1) + " MB";
  return (n / 1024 / 1024 / 1024).toFixed(2) + " GB";
}

// 화면에 '주소'로 보여 주는 경로는 사람이 읽을 수 있게 되돌립니다.
// 한글 slug 테넌트는 base 가 /t/%EB%A6%AC%EC%8A%A4… 처럼 인코딩돼 있어서
// 그대로 찍으면 사장님 화면의 '공개 주소'가 알아볼 수 없는 문자열이 됩니다.
// (링크의 href 는 인코딩된 원본을 그대로 써야 하므로 표시용으로만 씁니다.)
export function prettyPath(p) {
  try { return decodeURIComponent(String(p ?? "")); } catch { return String(p ?? ""); }
}

// ---------- 도메인 (한글 도메인 포함) ----------
// 브라우저는 '방배카페골목.kr' 을 서버에 'xn--bb0bw4x46a2a173sv7g.kr'(퓨니코드) 로 보낸다.
// 그래서 DB 에는 퓨니코드(소문자 ASCII)를 저장하고, 화면에는 한글로 되돌려 보여 준다.
// 저장 형태를 하나로 맞추지 않으면 슈퍼가 한글로 적은 도메인과 실제 요청 호스트가 영영 안 만난다.

// 입력(한글·대문자·프로토콜·경로·www. 섞여 있어도) → 저장용 호스트. 형식이 아니면 "".
export function normalizeDomain(input) {
  let s = String(input ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/?#].*$/, "").replace(/\.$/, "");
  s = s.replace(/^www\./, "");   // www 는 알맹이 도메인으로 넘겨 준다(요청 쪽에서 301)
  if (!s) return "";
  let host;
  try { host = new URL("https://" + s).hostname; } catch { return ""; }   // URL 이 IDNA 변환까지 해 준다
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/.test(host)) return "";
  return host;
}

// 저장된 호스트(퓨니코드) → 사람이 읽는 도메인. 되돌리지 못하면 그대로.
export function prettyDomain(host) {
  return String(host ?? "").split(".").map((l) => {
    if (!l.startsWith("xn--")) return l;
    try { return punyDecode(l.slice(4)); } catch { return l; }
  }).join(".");
}

// RFC 3492 퓨니코드 복호화 (라벨 하나). Workers 에는 url.domainToUnicode 가 없어 직접 둔다.
function punyDecode(input) {
  const base = 36, tMin = 1, tMax = 26, skew = 38, damp = 700;
  const out = [];
  let n = 128, i = 0, bias = 72;
  const basic = Math.max(0, input.lastIndexOf("-"));
  for (let j = 0; j < basic; j++) {
    const c = input.charCodeAt(j);
    if (c >= 0x80) throw new Error("bad");
    out.push(c);
  }
  const adapt = (delta, num, first) => {
    delta = first ? Math.floor(delta / damp) : delta >> 1;
    delta += Math.floor(delta / num);
    let k = 0;
    while (delta > ((base - tMin) * tMax) >> 1) { delta = Math.floor(delta / (base - tMin)); k += base; }
    return k + Math.floor(((base - tMin + 1) * delta) / (delta + skew));
  };
  for (let idx = basic > 0 ? basic + 1 : 0; idx < input.length;) {
    const oldi = i;
    let w = 1;
    for (let k = base; ; k += base) {
      if (idx >= input.length) throw new Error("bad");
      const c = input.charCodeAt(idx++);
      const d = c - 48 < 10 ? c - 22 : c - 65 < 26 ? c - 65 : c - 97 < 26 ? c - 97 : base;
      if (d >= base) throw new Error("bad");
      i += d * w;
      const t = k <= bias ? tMin : k >= bias + tMax ? tMax : k - bias;
      if (d < t) break;
      w *= base - t;
    }
    bias = adapt(i - oldi, out.length + 1, oldi === 0);
    n += Math.floor(i / (out.length + 1));
    i %= out.length + 1;
    out.splice(i++, 0, n);
  }
  return String.fromCodePoint(...out);
}

// 저장된 시각은 모두 UTC 입니다(D1 의 datetime('now') 도, 앱이 남기는 ISO 도).
// 그대로 찍으면 한국 사용자에게 9시간 어긋난 시각이 보이므로 화면에는 KST 로 환산해 보여 줍니다.
// month=true 면 "08-04 14:30", 아니면 "2026-08-04 14:30".
export function kstStamp(v, { year = true } = {}) {
  const s = String(v ?? "").trim();
  if (!s) return "";
  const norm = s.includes("T") ? s : s.replace(" ", "T");
  const t = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(norm) ? norm : norm + "Z");
  if (Number.isNaN(t)) return s;
  const d = new Date(t + 9 * 3600 * 1000);
  const p = (n) => String(n).padStart(2, "0");
  const date = `${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`;
  return `${year ? d.getUTCFullYear() + "-" : ""}${date} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

// 날짜만 보여 줄 때. UTC 자정 근처 글은 KST 로 바꾸면 날짜가 하루 넘어갑니다.
// sep 로 구분자를 바꿉니다 ("2026-08-05" / "2026.08.05").
export function kstDate(v, sep = "-") {
  const s = kstStamp(v);
  return s ? s.slice(0, 10).replace(/-/g, sep) : "";
}

// 영업시간 문자열에 적힌 정기휴무 요일이 오늘인지 (KST 기준).
// "09:00-21:30 · 매주 일요일 휴무" 처럼 시간과 휴무일이 한 줄에 같이 적히는 경우가 많은데,
// 시간만 보고 판단하면 일요일에도 '영업중'으로 표시돼 손님에게 잘못된 정보가 나갑니다.
const WEEK = "일월화수목금토";
export function closedToday(hours, nowMs = Date.now()) {
  const s = String(hours || "");
  if (!/휴무|휴점|정기휴일/.test(s)) return false; // '연중무휴' 는 '무휴' 라 여기 걸리지 않습니다
  const dow = new Date(nowMs + 9 * 3600 * 1000).getUTCDay();
  // '휴무' 라는 낱말 바로 앞 구간만 봅니다. 구분자로 자르면 "토·일 휴무" 처럼
  // 가운뎃점이 요일 구분에도 쓰이는 표기에서 앞 요일을 놓칩니다.
  for (const m of s.matchAll(/휴무|휴점|정기휴일/g)) {
    const before = s.slice(Math.max(0, m.index - 12), m.index);
    if (/주말/.test(before) && (dow === 0 || dow === 6)) return true;
    if (/평일/.test(before) && dow >= 1 && dow <= 5) return true;
    for (const d of before.match(/[월화수목금토일](?=요일|[·,/\s])/g) || [])
      if (WEEK.indexOf(d) === dow) return true;
  }
  return false;
}

// 영업시간 문자열에서 "HH:MM - HH:MM" 을 찾아 현재(KST) 영업 여부 판단. 없으면 null.
export function openNow(hours, nowMs = Date.now()) {
  const s = String(hours || "");
  if (/휴무|휴점|closed/i.test(s) && !/\d/.test(s)) return false;
  if (closedToday(s, nowMs)) return false;
  const m = /(\d{1,2}):(\d{2})\s*[-~–—]\s*(\d{1,2}):(\d{2})/.exec(s);
  if (!m) return null;
  const start = (+m[1]) * 60 + (+m[2]);
  let end = (+m[3]) * 60 + (+m[4]);
  const kst = new Date(nowMs + 9 * 3600 * 1000); // UTC+9
  const cur = kst.getUTCHours() * 60 + kst.getUTCMinutes();
  if (end <= start) return cur >= start || cur < end; // 자정 넘김
  return cur >= start && cur < end;
}
export function openBadge(hours) {
  const st = openNow(hours);
  if (st === null) return "";
  return st ? '<span class="badge badge-open">영업중</span>' : '<span class="badge badge-muted">영업종료</span>';
}

// 카드에 적을 한 줄. "영업중"만으로는 손님이 지금 나가도 되는지 알 수 없다,
// 열려 있으면 몇 시에 닫는지, 닫혀 있으면 몇 시에 여는지가 실제로 필요한 정보다.
export function hoursLine(hours, nowMs = Date.now()) {
  const s = String(hours || "");
  const st = openNow(s, nowMs);
  if (st === null) return { state: "", label: "" };
  const m = /(\d{1,2}):(\d{2})\s*[-~–—]\s*(\d{1,2}):(\d{2})/.exec(s);
  const pad = (h, mi) => `${String(+h).padStart(2, "0")}:${mi}`;
  if (!m) return { state: st ? "open" : "shut", label: st ? "영업중" : "영업종료" };
  return st
    ? { state: "open", label: `${pad(m[3], m[4])} 마감` }
    : { state: "shut", label: `${pad(m[1], m[2])} 오픈` };
}

// ── 사장님이 폰에서 고른 값 ↔ 한 줄 문자열 ─────────────────────────────
//
// 영업시간은 지도가 주지 않는 유일한 값이다. 상호·주소·전화·좌표·대표사진은 지도에서
// 딸려 오는데 영업시간만 안 온다. 그래서 가게 수만큼 누군가 손으로 적어야 하는데,
// 그 '누군가' 를 회장님으로 두면 130번이 된다. 사장님이 폰에서 직접 적게 한다.
//
// 다만 사장님께 "09:00-21:30 · 일요일 휴무" 라고 **글로 적어 달라고 하면 안 된다.**
// 폰 자판으로 콜론과 하이픈을 정확히 치는 일이고, 한 글자만 어긋나면 openNow() 가
// 못 읽어 '지금 문 연 곳' 에서 그대로 빠진다. 그래서 화면에서는 시각 두 개와 쉬는 요일만
// 고르게 하고, **읽을 수 있는 한 줄은 여기서 만든다.**
const WEEK_ORDER = ["월", "화", "수", "목", "금", "토", "일"];
export function composeHours({ open, close, off } = {}) {
  const hm = (v) => {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || "").trim());
    if (!m) return "";
    return (+m[1]) > 23 || (+m[2]) > 59 ? "" : `${String(+m[1]).padStart(2, "0")}:${m[2]}`;
  };
  const a = hm(open), b = hm(close);
  // 시각 없이 "일요일 휴무" 만 남으면 openNow() 가 숫자를 못 찾아 **늘 닫힘**으로 읽는다.
  // 쉬는 날만 적고 보내면 그 가게가 영영 안 뜨게 되므로, 시각 둘이 없으면 아무것도 안 만든다.
  if (!a || !b) return "";
  const days = WEEK_ORDER.filter((d) => (off || []).includes(d));
  // '매주' 를 붙이지 않는다. closedToday() 는 '휴무' 앞 12글자만 훑는데,
  // 세 글자를 더 쓰면 요일을 서너 개 고른 가게에서 앞 요일이 창 밖으로 밀려난다.
  return days.length ? `${a}-${b} · ${days.join("·")}요일 휴무` : `${a}-${b}`;
}
// 위가 만든 모양이면 되돌려 준다(고치러 다시 들어온 사장님께 고른 값을 그대로 보여주려고).
// 모양이 다르면 null, 사람이 자유롭게 적은 줄이므로 칸에 억지로 끼워 넣지 않는다.
export function decomposeHours(s) {
  const m = /^(\d{2}:\d{2})-(\d{2}:\d{2})(?: · ([월화수목금토일]+(?:·[월화수목금토일])*)요일 휴무)?$/.exec(String(s || "").trim());
  if (!m) return null;
  return { open: m[1], close: m[2], off: m[3] ? m[3].split("·") : [] };
}

// 사람이 자유롭게 적은 영업시간 한 줄을 composeHours 가 만드는 모양으로 고친다.
//
// 회장님이 영업시간을 한꺼번에 적을 때 "10시~22시 일요일휴무", "10-22", "오전 11시 - 오후 9시"
// 처럼 제각각 적는다. 그대로 저장하면 저장은 되는데 openNow() 가 "HH:MM-HH:MM" 만 읽어서
// '지금 문 연 곳' 에서만 조용히 빠진다, 오류도 경고도 없다. 그래서 여기서 규격으로 고치고,
// 여는 시각·닫는 시각 둘을 못 찾으면 "" 를 돌려줘 화면이 "못 읽었다" 고 말하게 한다.
export function normalizeHours(text) {
  const s = String(text || "").trim();
  if (!s) return "";
  const okClock = (t) => +t.slice(0, 2) < 24 && +t.slice(3) < 60;
  const d = decomposeHours(s);
  if (d) return okClock(d.open) && okClock(d.close) ? s : "";   // 이미 규격이면 그대로, 25:00 같은 건 빼고
  const T = "(오전|오후|am|pm|낮|밤|새벽)?\\s*(\\d{1,2})(?::(\\d{2})|시\\s*(?:(\\d{1,2})\\s*분)?)?\\s*(오전|오후|am|pm)?";
  const m = new RegExp(`${T}\\s*(?:[-~–—]|부터|에서|to)\\s*${T}`, "i").exec(s);
  if (!m) return "";
  const clock = (pre, h, mm, mm2, post) => {
    let hour = +h;
    const mer = String(pre || post || "").toLowerCase();
    if (/오후|pm|밤/.test(mer) && hour < 12) hour += 12;
    if (/오전|am/.test(mer) && hour === 12) hour = 0;
    return { hour, min: +(mm || mm2 || 0) };
  };
  const a = clock(m[1], m[2], m[3], m[4], m[5]);
  const b = clock(m[6], m[7], m[8], m[9], m[10]);
  // "10-10" · "11-2" 처럼 오후를 안 적은 닫는 시각, 여는 시각보다 앞이면 오후로 본다.
  // "18-2" 는 그래도 앞이니(새벽 2시) 그대로 둔다: 자정 넘김은 openNow 가 안다.
  if (!m[6] && !m[10] && b.hour <= a.hour && b.hour + 12 > a.hour && b.hour + 12 < 24) b.hour += 12;
  if (a.hour > 23 || b.hour > 23 || a.min > 59 || b.min > 59) return "";
  const pad = (n) => String(n).padStart(2, "0");
  // 쉬는 날. '매일' 의 '일' 을 일요일로 읽으면 안 되므로 앞글자 '매' 는 뺀다.
  const off = [];
  if (!/무휴/.test(s)) {
    for (const h of s.matchAll(/휴무|휴점|정기휴일|쉽니다|쉼/g)) {
      const before = s.slice(Math.max(0, h.index - 12), h.index);
      if (/주말/.test(before)) off.push("토", "일");
      if (/평일/.test(before)) off.push("월", "화", "수", "목", "금");
      for (const d of before.match(/(?<!매)[월화수목금토일](?=요일|[·,/\s휴]|$)/g) || []) off.push(d);
    }
  }
  return composeHours({ open: `${pad(a.hour)}:${pad(a.min)}`, close: `${pad(b.hour)}:${pad(b.min)}`, off: [...new Set(off)] });
}

// 주소에서 동네 이름만. 카드에 전체 주소를 넣으면 한가운데서 잘려
// 정보도 장식도 아닌 것이 남는다, 손님이 카드에서 알고 싶은 건 "어느 동네냐" 하나다.
// 전체 주소는 가게 상세에서 그대로 보여준다.
// 카드에 보여 줄 짧은 주소 -- 도로명·동에 **번지까지** 붙인다.
//
// 예전에는 길 이름만 남겼다. 그런데 한 골목 상권은 도로 하나를 끼고 모여 있어서,
// 스물아홉 곳이 전부 "방배중앙로" 로 찍혔다. 어느 가게가 어디인지 알려주지 못하면
// 이 줄은 자리만 차지한다. 시·도·구는 빼고(상권 안에서 모두 같다) 번지를 살린다.
export function shortAddr(address) {
  let s = String(address || "").replace(/\s+/g, " ").trim();
  if (!s) return "";
  const whole = s;
  s = s.replace(/^(서울특별시|서울|부산광역시|부산|대구광역시|대구|인천광역시|인천|광주광역시|광주|대전광역시|대전|울산광역시|울산|세종특별자치시|세종|경기도|경기|강원특별자치도|강원도|강원|충청북도|충북|충청남도|충남|전북특별자치도|전라북도|전북|전라남도|전남|경상북도|경북|경상남도|경남|제주특별자치도|제주도|제주)\s+/, "");
  s = s.replace(/^[가-힣]+(?:시|군)\s+(?=[가-힣]+구\s)/, "");     // "성남시 분당구" → "분당구"
  s = s.replace(/^[가-힣]+(?:시|군|구)\s+/, "");
  // 건물 이름·층·호는 뺀다, 카드 한 줄에 들어가야 한다
  s = s.replace(/\s+(?:지하\s*\d*층|\d+층|[A-Za-z0-9-]+호)(?=\s|$).*$/, "").trim();
  const parts = s.split(" ").filter(Boolean).slice(0, 3);
  const out = parts.join(" ");
  if (out) return out;
  // 시·군·구까지가 전부인 주소면 가장 좁은 쪽을 쓴다
  const g = [...whole.matchAll(/([가-힣]+(?:시|군|구|동|가|읍|면|리))(?=\s|$)/g)];
  return g.length ? g[g.length - 1][1] : "";
}

// 이메일 마스킹, 로그·화면에 원문을 남기지 않는다
export function maskEmail(e) {
  const [a, b] = String(e || "").split("@");
  if (!b) return "";
  return `${a.slice(0, 2)}${"*".repeat(Math.max(1, a.length - 2))}@${b}`;
}

// 로그인 뒤 돌아갈 자리로 쓸 수 있는 값인가.
// 같은 사이트 안의 경로 하나만 허용한다, `//evil.example` 같은 값을 그대로 넘기면
// "로그인하세요" 를 미끼로 남의 사이트로 보내는 열린 리다이렉트가 된다.
export const safeNext = (p) => {
  const s = String(p || "");
  return /^\/[\w\-./%가-힣]*$/.test(s) && !s.startsWith("//") && s.length <= 300 ? s : "";
};

// 조직 이름에서 꼬리말을 뗀 '골목 이름'.
//
// 화면에 "언론 속의 방배카페골목상인회" 라고 쓰면 아무도 그렇게 부르지 않는 이름이 된다.
// 기사도 "방배카페골목" 이라고 쓰지 "방배카페골목상인회" 라고는 안 쓴다.
// 뗐을 때 너무 짧아지면(한 글자) 원래 이름을 그대로 쓴다.
const ORG_TAIL = /(상인회|상가연합회|상인연합회|상가번영회|번영회|상가회|상점가|협동조합|조합|연합회)\s*$/;
export function orgShortName(name) {
  const base = String(name || "").trim().replace(ORG_TAIL, "").trim();
  return base.length >= 2 ? base : String(name || "").trim();
}

// 매체마다 제 색, 신문 가판대처럼 보이게 하는 유일한 장치입니다.
//
// 사진을 안 쓰기로 했으므로(남의 사진입니다) 기사 카드에 색을 주는 것은 매체 이름뿐입니다.
// 이름을 숫자로 접어 여덟 색 중 하나를 고릅니다, **같은 매체는 늘 같은 색**이라
// 연합뉴스가 어제도 오늘도 같은 색이고, 그래서 색이 장식이 아니라 표시가 됩니다.
// 색 값은 CSS 에 둡니다(.src-0 ~ .src-7). 여덟 색 모두 흰 글자로 6.7:1 이상입니다.
// 한글 이름은 코드값이 한 덩어리에 몰려 있어, 흔한 `h*31 + 글자` 를 8 로 나누면
// 아홉 매체 중 다섯이 같은 색으로 떨어졌다. 섞은 값의 **윗자리**를 쓴다(FNV-1a).
export function outletTone(name) {
  const t = String(name || "");
  let h = 2166136261;
  for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
  h >>>= 0;
  return ((h >>> 28) ^ (h >>> 20) ^ (h >>> 12)) & 7;
}

// 고객 화면: 분석이 이틀 넘게 새로 오지 않았으면 언제 숫자인지와 까닭. 예전엔 옛 숫자에도 '매일 아침 새로 바뀝니다'라고 적혔다
// why: "off"(맡지 않아 분석을 안 함) · "idle"(광고가 없어 정리할 것이 없음) · "cut"(계정 연결이 풀림) · ""(까닭을 모름)
export function staleNote(report, why = "", now = Date.now()) {
  const at = Date.parse((report && report.generatedAt) || "");
  if (!(now - at > 2 * 86400000)) return "";
  const d = new Date(at + 9 * 3600e3), day = `${d.getUTCFullYear() === new Date(now + 9 * 3600e3).getUTCFullYear() ? "" : `${d.getUTCFullYear()}년 `}${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일`;
  return `아래는 ${day}에 정리한 숫자입니다. ${{ off: "지금은 매일 아침 분석을 쉬고 있어 새로 바뀌지 않습니다.", idle: "그 뒤로 나간 광고가 없어 새로 정리할 숫자가 없습니다. 광고를 다시 시작하면 새로 바뀝니다.",
    cut: "광고 계정 연결이 풀려 새 숫자를 가져오지 못하고 있습니다. 카카오톡으로 알려 주시면 다시 연결하는 방법을 안내해 드립니다." }[why] || "새 숫자가 아직 올라오지 않아 지금과 다를 수 있습니다. 급하시면 카카오톡으로 물어봐 주세요."}`;
}

// 주간 요약 메일 맨 위: 광고가 멈춰 있으면 그것부터. 며칠 지난 리포트면 그 사이 다시 나갔을 수 있어 적지 않는다
export function stoppedNote(report, now = Date.now()) {
  const al = (Array.isArray(report && report.alerts) ? report.alerts : []).find((a) => a && a.type === "stopped");
  if (!al || !(now - Date.parse(report.generatedAt || "") < 2 * 86400000)) return "";
  return `<div style="border-left:3px solid #d70015;padding:8px 12px;margin:10px 0;background:#fff5f5">
    <b style="display:block;font-size:15px">${esc(al.title)}</b><p style="margin:4px 0 0">${esc(al.detail)} 다시 켜길 원하시면 답장해 주세요.</p></div>`;
}

// 구매 전환은 없고 문의 · 전화 · 예약 전환만 켜진 곳 (상담 · 신청형 업체). 쇼핑몰 기준으로 '고칠 것'이라 하지 않게
const LEAD_KINDS = ["문의", "전화", "예약"];
export function leadConv(conv) {
  if (!conv || conv.purchase > 0) return null;
  const acts = (Array.isArray(conv.actions) ? conv.actions : []).filter((a) => a && a.on && LEAD_KINDS.includes(a.kind));
  if (!acts.length) return null;
  const known = acts.filter((a) => a.recent != null);
  return { acts, recent: known.length ? Math.round(known.reduce((s, a) => s + (Number(a.recent) || 0), 0) * 10) / 10 : null };
}

// 고객에게 보내는 문구에는 늘 붙인다
export const KAKAO_CHAT = "https://pf.kakao.com/_AITdn/chat";

// 고객에게 보내는 문구의 부르는 말. 로그인 아이디(abc0512)나 우리끼리 붙인 '계정 B'로 부르지 않는다
// 콘솔에서 우리끼리 붙인 꼬리("○○ 계정 B")는 고객에게 보이지 않게
const plainName = (name) => String(name || "").replace(/\s*계정\s*[A-Z0-9]+$/i, "").trim();
// 구글 · 메타 계정을 고객에게 부를 이름: 운영자가 정한 이름(pub_name) → 콘솔 이름에서 꼬리를 뗀 것
export const clientName = (a, fallback = "") => String((a && a.pub_name) || "").trim() || plainName(a && a.name) || fallback;
export function callName(name, title = "사장님") {
  const n = plainName(name);
  return !n || /^[a-z0-9_.@-]+$/.test(n) ? title : `${n} ${title}`;
}

// 충전 안내에 쓰는 말 (연락할 고객 · 네이버 화면이 같은 말을 쓰게). al = {bizmoney, daysLeft, avgCost, stoppedDays}
// empty: 남은 돈이 거의 없어 '멈출 수 있다'가 아니라 이미 멈췄다고 봐야 하는 때
// 멈춘 광고가 놓치는 것과 다시 켜는 데 드는 돈. h = {dayCost 나간 날 하루 광고비, cpc 클릭 1번 값, charge 충전이 필요한지}
export function haltWords(h) {
  const day = Number(h && h.dayCost) || 0, cpc = Number(h && h.cpc) || 0, clk = cpc > 0 ? Math.round(day / cpc) : 0;
  if (day < 1000) return "";
  return `멈추기 전에는 광고가 나가는 날 하루에 ${clk >= 3 ? `약 ${clk.toLocaleString("ko-KR")}번 눌렸고, ` : ""}약 ${about(day)}을 썼습니다.${h.charge ? ` 7일치 충전액은 약 ${about(day * 7)}입니다.` : ""}`;
}
const about = (n) => (n >= 100000 ? `${Math.round(n / 10000).toLocaleString("ko-KR")}만 원` : `${(Math.round(n / 1000) * 1000).toLocaleString("ko-KR")}원`);
export function chargeWords(al) {
  const d = Math.max(0, Number(al.daysLeft) || 0), day = Number(al.avgCost) || 0, empty = d < 0.1, n = Math.floor(d);
  return {
    empty,
    k: empty ? "충전금 바닥" : d < 1 ? "충전금 오늘 바닥" : `충전금 ${n}일 뒤 바닥`,
    when: empty ? "광고가 이미 멈췄거나 곧 멈춥니다" : `${d < 1 ? "오늘 안에" : `${n}~${n + 1}일 안에`} 광고가 멈출 수 있습니다`,
    // 얼마를 넣을지 몰라 미루지 않게. 몇 천 원 쓰는 계정에는 어림이 뜻이 없음
    much: day >= 1000 ? `요즘 광고가 나가는 날 하루에 약 ${about(day)}씩 쓰고 있어, 7일치는 약 ${about(day * 7)}입니다.` : "",
  };
}

// 심사에서 막힌 광고가 무엇인지 한 줄로. 엔진(revate optimize.review_audit)이 적은 '쇼핑 상품 N개 (예: …) · 키워드 N개 (…). 등록은 …' 의 앞부분
// 모양이 바뀌면 빈 글을 돌려주고, 부르는 쪽은 이름 없이 말한다
export function reviewWhat(item) {
  const s = String((item && item.action) || ""), i = s.indexOf(". 등록은");
  if (i < 1) return "";
  return s.slice(0, i).replace(/\s+/g, " ").replace(/ +([,)])/g, "$1").trim() + (item.listed ? ". 전체 목록은 아래 리포트의 '나가지 않는 광고'에 있습니다" : "");
}

// 기간을 사람이 읽는 말로: 2026-11-01, 2026-11-30 → "2026년 11월 1일부터 30일까지"
export function periodKo(since, until) {
  const p = (v) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || "")); return m ? m.slice(1).map(Number) : null; };
  const a = p(since), b = p(until);
  if (!a || !b) return [since, until].filter(Boolean).join(" ~ ");
  const head = `${a[0]}년 ${a[1]}월 ${a[2]}일`;
  if (String(since).slice(0, 10) === String(until).slice(0, 10)) return head;
  return `${head}부터 ${a[0] !== b[0] ? `${b[0]}년 ` : ""}${a[0] !== b[0] || a[1] !== b[1] ? `${b[1]}월 ` : ""}${b[2]}일까지`;
}

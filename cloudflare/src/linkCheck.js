// 네이버 고객에게 묶인 구글 · 메타 계정이 정말 같은 업체인지. 잘못 묶이면 남의 광고비와 성과가 고객 화면에 보인다.
// 이름이 비슷하거나 광고가 여는 홈페이지가 같으면 넘어가고, 아니면 운영자에게 한 번 묻는다. '맞습니다'를 누르면 다시 묻지 않는다.
import * as D from "./db.js";

const KEY = "ads_link_ok";      // {"네이버번호:g구글번호": 확인할 때 그 계정을 묶어 둔 고객 수}
export const linkKey = (client, kind, id) => `${client}:${kind[0]}${id}`;
export async function linkOks(db) {
  try { const v = JSON.parse((await D.getSetting(db, KEY)) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
// n = 0 이면 확인을 지움 (묶음을 풀 때)
export async function setLinkOk(db, key, n) {
  const v = await linkOks(db);
  if (n > 0) v[key] = n; else delete v[key];
  await D.setSetting(db, KEY, JSON.stringify(v));
}

// 이름 견주기: 광고 매체 이름 · 회사 꼴 · '계정 B' 같은 꼬리를 뗀다
export const plain = (v) => String(v || "").toLowerCase().normalize("NFC").replace(/\s*계정\s*[a-z0-9]*\s*$/, "")
  .replace(/주식회사|유한회사|\(주\)|㈜|구글|네이버|메타|인스타그램|페이스북|google|naver|meta|ads|광고|공식/g, "").replace(/[^\p{L}\p{N}]/gu, "");
const nameSame = (a, b) => { const x = plain(a), y = plain(b); return x.length >= 2 && y.length >= 2 && (x === y || (Math.min(x.length, y.length) >= 3 && (x.includes(y) || y.includes(x)))); };

// 여러 업체가 함께 쓰는 곳(스마트스토어 · 블로그 · 인스타그램)은 첫 칸까지 봐야 누구 것인지 안다. 지도 · 짧은 주소는 알 수 없어 뺀다
const SHARED = /(^|\.)(naver\.com|instagram\.com|facebook\.com|kakao\.com|youtube\.com|coupang\.com|google\.com|notion\.site|linktr\.ee)$/, BLIND = /(^|\.)(naver\.me|bit\.ly|(map|place|form|search)\.naver\.com|goo\.gl)$/;
export function siteKey(url) {
  let u; try { u = new URL(String(url)); } catch { return ""; }
  const h = u.hostname.toLowerCase().replace(/^(www|m)\./, "");
  if (!/^https?:$/.test(u.protocol) || !h.includes(".") || BLIND.test(h)) return "";
  if (!SHARED.test(h)) return h;
  const first = u.pathname.split("/").filter(Boolean)[0];
  return first ? `${h}/${first.toLowerCase()}` : "";
}
export const siteKeys = (list) => [...new Set((Array.isArray(list) ? list : []).map((x) => siteKey(x && x.url)).filter(Boolean))];

// "" 괜찮음 · "dup" 한 계정이 여러 고객에게 · "site" 홈페이지가 다름 · "name" 이름이 다르고 홈페이지로도 알 수 없음
export function linkDoubt({ names, acct, a = [], b = [], owners = 1, ok = 0 }) {
  if (ok >= owners) return "";
  if (owners > 1) return "dup";
  if (names.some((x) => nameSame(x, acct)) || a.some((x) => b.includes(x))) return "";
  return a.length && b.length ? "site" : "name";
}
export const DOUBT = { dup: "이 계정이 고객 여러 곳에 묶여 있습니다", site: "이름도 홈페이지 주소도 다릅니다", name: "이름이 다릅니다" };

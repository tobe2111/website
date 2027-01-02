// 로그인 문단속: 같은 계정의 비밀번호 · 6자리 코드를 계속 틀리면 잠깐 멈추고, 카카오로 들어와도 2단계 인증을 묻는다.
//
// 주소(IP)별 제한은 워커 하나의 메모리에만 있어서 여러 곳에서 나눠 시도하면 걸리지 않는다. 그래서 계정별로 DB 에 센다.
// 남이 일부러 틀려 본인을 못 들어오게 하는 일을 막으려고, 그 계정으로 들어온 적이 있는 브라우저는 따로 센다.
import { hmacSign, hmacVerify, sha256Hex, b64uFromBytes, bytesFromB64u } from "./crypto.js";
import * as D from "./db.js";

export const TRY_MAX = 10, TRY_WINDOW_MS = 15 * 60 * 1000;
export const KNOWN_COOKIE = "sc_known", PENDING_COOKIE = "sc_2fa";
export const LOCKED_MSG = "여러 번 틀려 15분 동안 로그인을 멈췄습니다. 잠시 뒤 다시 시도하시거나, 비밀번호 찾기를 이용해 주세요.";
const PENDING_MS = 5 * 60 * 1000;

const keyOf = async (name) => "login:" + (await sha256Hex("login|" + name)).slice(0, 40); // 주소 · 번호는 그대로 적지 않는다
export const whoKey = (who) => { const w = String(who || "").trim().toLowerCase(); return /^[\d\s().+-]+$/.test(w) ? D.normalizePhone(w) : w; };

// 확인하기 전에 먼저 센다(동시에 여러 번 보내도 새지 않는다). 막힌 동안 더 시도해도 시간이 늘어나지 않는다.
export async function takeTry(db, name, now = Date.now()) {
  const since = new Date(now - TRY_WINDOW_MS).toISOString();
  try {
    const r = await D.first(db, `INSERT INTO ads_limits (k, day, n) VALUES (?,?,1)
      ON CONFLICT(k) DO UPDATE SET n = CASE WHEN ads_limits.day > ? THEN ads_limits.n + 1 ELSE 1 END,
        day = CASE WHEN ads_limits.day > ? THEN ads_limits.day ELSE excluded.day END
      RETURNING n`, await keyOf(name), new Date(now).toISOString(), since, since);
    return !r || r.n <= TRY_MAX;
  } catch { return true; } // 세는 일이 안 된다고 모두를 못 들어오게 하지 않는다
}
export async function clearTries(db, ...names) {
  try { for (const n of names) if (n) await D.run(db, "DELETE FROM ads_limits WHERE k=?", await keyOf(n)); } catch { /* 세는 일이 안 돼도 로그인은 된다 */ }
}

const cookie = (name, value, sec, isProd) => [`${name}=${value}`, "Path=/", "HttpOnly", "SameSite=Lax", `Max-Age=${sec}`, ...(isProd ? ["Secure"] : [])].join("; ");

// 이 브라우저로 들어온 적이 있는 계정
export const knownCookie = async (uid, secret, isProd) => cookie(KNOWN_COOKIE, `${uid}.${await hmacSign(secret, "known:" + uid)}`, 180 * 86400, isProd);
export async function knownUid(raw, secret) {
  const [uid, sig] = String(raw || "").split(".");
  return /^\d+$/.test(uid) && sig && (await hmacVerify(secret, "known:" + uid, sig)) ? Number(uid) : 0;
}

// 카카오까지 확인됐고 6자리 코드만 남은 상태. 로그인 표시와 서명 앞말이 달라서 로그인 표시로는 쓸 수 없다.
export async function pendingCookie({ uid, sv, link = "", next = "" }, secret, isProd) {
  const data = b64uFromBytes(new TextEncoder().encode(JSON.stringify({ uid, sv, k: String(link || ""), n: next, t: Date.now() })));
  return cookie(PENDING_COOKIE, `${data}.${await hmacSign(secret, "2fa:" + data)}`, PENDING_MS / 1000, isProd);
}
export const clearPending = (isProd) => cookie(PENDING_COOKIE, "", 0, isProd);
export async function readPending(raw, secret) {
  const [data, sig] = String(raw || "").split(".");
  if (!data || !sig || !(await hmacVerify(secret, "2fa:" + data, sig))) return null;
  try {
    const o = JSON.parse(new TextDecoder().decode(bytesFromB64u(data)));
    return o && Number.isInteger(o.uid) && Date.now() - o.t <= PENDING_MS && o.t <= Date.now() + 1000 ? o : null;
  } catch { return null; }
}

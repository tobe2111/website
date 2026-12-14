// 계정 이전용 일회용 통로: 옛 워커가 비밀값 9개(세션 · 서명 열쇠, 알리고 · 카카오 · 네이버)를
// 새 계정으로 건넨다. 사람 눈에도 로그에도 값이 남지 않게 한다.
//
// - 열쇠: 이전 작업(GitHub Actions)이 옛 계정 D1 에 일회용 코드의 해시와 만료 시각을 적어 둔다.
//   옛 계정 API 토큰이 있는 쪽만 적을 수 있다. 코드가 맞으면 그 줄을 **먼저 지우고** 답한다(한 번만).
// - 값은 부른 쪽이 보낸 공개키(RSA-OAEP 4096)로 잠가서만 돌려준다. 풀 열쇠는 그 작업 안에만 있다.
// - 코드가 적혀 있지 않으면 이 주소는 없는 것처럼 404 를 준다.
import { sha256Hex, timingSafeEqual } from "./crypto.js";
import { getSetting } from "./db.js";

export const MOVE_PATH = "/__move/secrets";
export const MOVE_KEY = "move_secret";
export const MOVE_NAMES = ["SESSION_SECRET", "SIGN_PRIVATE_KEY",
  "ALIGO_API_KEY", "ALIGO_USER_ID", "ALIGO_SENDER", "ALIGO_SENDER_KEY", "KAKAO_REST_KEY", "NAVER_SEARCH_ID", "NAVER_SEARCH_SECRET"];
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const json = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export async function moveSecrets(request, env) {
  if (request.method !== "POST") return new Response("Not Found", { status: 404 });
  const raw = await getSetting(env.DB, MOVE_KEY);
  if (!raw) return new Response("Not Found", { status: 404 });
  let rec; try { rec = JSON.parse(raw); } catch { rec = {}; }
  if (!(Number(rec.exp) > Date.now())) {
    await env.DB.prepare("DELETE FROM settings WHERE key=?").bind(MOVE_KEY).run();
    return json({ error: "expired" }, 403);
  }
  const code = request.headers.get("x-move-code") || "";
  if (!code || !timingSafeEqual(await sha256Hex(code), String(rec.h || ""))) return json({ error: "denied" }, 403);
  // 한 번만: 답하기 전에 지운다. 지우지 못했으면 아무것도 주지 않는다.
  const del = await env.DB.prepare("DELETE FROM settings WHERE key=?").bind(MOVE_KEY).run();
  if (!del.meta || del.meta.changes !== 1) return json({ error: "used" }, 409);
  let body; try { body = await request.json(); } catch { return json({ error: "bad body" }, 400); }
  const pub = await crypto.subtle.importKey("jwk", body.publicKey, { name: "RSA-OAEP", hash: "SHA-256" }, false, ["encrypt"]);
  const out = {};
  for (const n of MOVE_NAMES) {
    const v = env[n];
    out[n] = v ? b64(await crypto.subtle.encrypt({ name: "RSA-OAEP" }, pub, new TextEncoder().encode(v))) : null;
  }
  return json(out);
}

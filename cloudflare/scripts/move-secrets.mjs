// 계정 이전: 옛 워커에게서 비밀값(9개)을 받아 새 계정 워커에 바로 넣는다.
// 값은 화면 · 로그 · 파일 어디에도 쓰지 않는다(메모리에서 wrangler 의 표준입력으로만 흐른다).
// 필요: MOVE_CODE, MOVE_URL, NEW_TOKEN, NEW_ACCOUNT
import { spawnSync } from "node:child_process";
const { MOVE_CODE, MOVE_URL, NEW_TOKEN, NEW_ACCOUNT } = process.env;
const kp = await crypto.subtle.generateKey({ name: "RSA-OAEP", modulusLength: 4096, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["encrypt", "decrypt"]);
const publicKey = await crypto.subtle.exportKey("jwk", kp.publicKey);
const r = await fetch(MOVE_URL, { method: "POST", headers: { "x-move-code": MOVE_CODE, "content-type": "application/json" }, body: JSON.stringify({ publicKey }) });
if (r.status !== 200) { console.log(`옛 사이트가 거절했습니다: HTTP ${r.status}`); process.exit(1); }
const body = await r.json();
let ok = 0;
for (const [name, b64] of Object.entries(body)) {
  if (!b64) { console.log(`${name}: 옛 사이트에도 없음 (건너뜀)`); continue; }
  const val = new TextDecoder().decode(await crypto.subtle.decrypt({ name: "RSA-OAEP" }, kp.privateKey, Buffer.from(b64, "base64")));
  const p = spawnSync("npx", ["--yes", "wrangler@4", "secret", "put", name, "--name", "website"], {
    input: val, env: { ...process.env, CLOUDFLARE_API_TOKEN: NEW_TOKEN, CLOUDFLARE_ACCOUNT_ID: NEW_ACCOUNT }, stdio: ["pipe", "ignore", "pipe"] });
  if (p.status !== 0) { console.log(`${name}: 새 워커에 넣지 못했습니다 (${String(p.stderr).split("\n").filter((l) => /ERROR|error/.test(l)).slice(0, 2).join(" ").slice(0, 200)})`); process.exit(1); }
  console.log(`${name}: 새 워커에 넣었습니다 (길이 ${val.length})`); ok++;
}
console.log(`완료: ${ok}개`);

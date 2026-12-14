import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { makeEnv } from "./shim.js";
import { sha256Hex } from "../src/crypto.js";
import { MOVE_KEY } from "../src/moveSecrets.js";

const URL_ = "https://example.kr/__move/secrets";
async function setup(env, code, exp = Date.now() + 600000) {
  await env.DB.prepare("INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)").bind(MOVE_KEY, JSON.stringify({ h: await sha256Hex(code), exp })).run();
}
async function keys() {
  const kp = await crypto.subtle.generateKey({ name: "RSA-OAEP", modulusLength: 4096, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["encrypt", "decrypt"]);
  return { kp, pub: await crypto.subtle.exportKey("jwk", kp.publicKey) };
}
const call = (env, code, pub) => worker.fetch(new Request(URL_, { method: "POST", headers: { "x-move-code": code, "content-type": "application/json" }, body: JSON.stringify({ publicKey: pub }) }), env);

test("계정 이전 통로: 코드가 맞으면 잠근 값을 한 번만 주고 닫힌다", async () => {
  const sign = JSON.stringify({ kty: "OKP", crv: "Ed25519", d: "x".repeat(43), x: "y".repeat(43), ext: true, key_ops: ["sign"] });
  const env = { ...makeEnv(), SESSION_SECRET: "s".repeat(96), SIGN_PRIVATE_KEY: sign, ALIGO_API_KEY: "aligo-key", NAVER_SEARCH_SECRET: "nv" };
  const { kp, pub } = await keys();
  await setup(env, "good-code");
  assert.equal((await call(env, "bad-code", pub)).status, 403, "틀린 코드는 거절");
  const r = await call(env, "good-code", pub);
  assert.equal(r.status, 200);
  const body = await r.json();
  assert.ok(!JSON.stringify(body).includes("s".repeat(20)), "평문은 응답에 없다");
  const dec = async (b) => new TextDecoder().decode(await crypto.subtle.decrypt({ name: "RSA-OAEP" }, kp.privateKey, Uint8Array.from(atob(b), (c) => c.charCodeAt(0))));
  assert.equal(await dec(body.SESSION_SECRET), "s".repeat(96));
  assert.equal(await dec(body.SIGN_PRIVATE_KEY), sign);
  assert.equal(await dec(body.ALIGO_API_KEY), "aligo-key");
  assert.equal(await dec(body.NAVER_SEARCH_SECRET), "nv");
  assert.equal(body.KAKAO_REST_KEY, null, "옛 사이트에 없는 값은 null");
  assert.equal(Object.keys(body).length, 9);
  assert.equal((await call(env, "good-code", pub)).status, 404, "두 번째는 없다");
});

test("계정 이전 통로: 코드가 없거나 만료면 열리지 않는다", async () => {
  const env = { ...makeEnv(), SESSION_SECRET: "s".repeat(96) };
  const { pub } = await keys();
  assert.equal((await call(env, "any", pub)).status, 404);
  assert.equal((await worker.fetch(new Request(URL_), env)).status, 404, "GET 은 없다");
  await setup(env, "c", Date.now() - 1);
  assert.equal((await call(env, "c", pub)).status, 403);
  assert.equal((await call(env, "c", pub)).status, 404, "만료된 코드는 지워진다");
});

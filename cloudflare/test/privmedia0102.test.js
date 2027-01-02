// 서명 · 계약서 파일은 중간 저장소와 검색에 담기지 않고, 공개 사진은 예전처럼 오래 담아 둔다
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import * as storage from "../src/storage.js";
import { makeEnv } from "./shim.js";

test("당사자만 보는 파일과 공개 사진의 보관 표시가 다르다", async () => {
  const env = await makeEnv(), m = new Map();
  env.MEDIA = { put: async (k, body, o = {}) => { m.set(k, { body, ...o }); }, get: async (k) => m.get(k) || null, delete: async (k) => { m.delete(k); } };
  const get = async (key) => worker.fetch(new Request("https://app.test/media/" + key), env);
  const sign = await get(await storage.save(env, new Uint8Array([1]), "image/png", { priv: true }));
  assert.equal(sign.status, 200);
  assert.equal(sign.headers.get("cache-control"), "private, max-age=3600");
  assert.equal(sign.headers.get("x-robots-tag"), "noindex");
  const photo = await get(await storage.save(env, new Uint8Array([1]), "image/png"));
  assert.match(photo.headers.get("cache-control"), /^public, max-age=31536000/);
  assert.equal(photo.headers.get("x-robots-tag"), null);
});

// 로그인 · 비밀번호 화면은 검색에 나오지 않는다. 상인회 첫 화면은 그대로 검색에 나온다. (2026-12-26 서치콘솔: 로그인 화면이 색인돼 있었다)
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import { hashPassword } from "../src/crypto.js";

test("로그인 · 비밀번호 화면만 noindex", async () => {
  const env = makeEnv();
  await D.createAssociation(env.DB, { slug: "seocho", name: "서초구 상인회", tagline: "서초 상권" });
  const h = await hashPassword("super1234"); // 관리자가 있어야 /login 이 첫 설정으로 넘어가지 않는다
  await D.createUser(env.DB, { email: "super@p.kr", passwordHash: h.hash, salt: h.salt, name: "슈퍼", role: "SUPERADMIN", associationId: null });
  const robots = async (p) => {
    const r = await worker.fetch(new Request("http://localhost" + p), env);
    assert.equal(r.status, 200, p);
    return /<meta name="robots" content="noindex/.test(await r.text());
  };
  for (const p of ["/login", "/forgot", "/verify", "/t/seocho/login", "/t/seocho/forgot"]) assert.equal(await robots(p), true, p);
  for (const p of ["/t/seocho", "/t/seocho/businesses", "/t/seocho/notices"]) assert.equal(await robots(p), false, p);
});

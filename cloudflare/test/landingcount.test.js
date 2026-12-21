// 플랫폼 첫 화면의 '가입 점포 N곳': 조직마다 따로 묻지 않고 한 번에 세도 숫자는 같아야 한다
import { test } from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import { hashPassword } from "../src/crypto.js";

test("첫 화면 가입 점포 수: 승인된 점포만, 조직마다 정확히, 조직이 늘어도 질문 수 그대로", async () => {
  const env = makeEnv();
  const h = await hashPassword("pw12341234");
  const mk = async (slug, name, approved, pending) => {
    const a = await D.createAssociation(env.DB, { slug, name });
    for (let i = 0; i < approved + pending; i++) {
      const u = await D.createUser(env.DB, { email: `${slug}${i}@x.kr`, passwordHash: h.hash, salt: h.salt, name: "사장", role: "MERCHANT", associationId: a.id });
      const b = await D.createBusiness(env.DB, { associationId: a.id, ownerId: u.id, name: `${name} 가게${i}`, category: "생활" });
      if (i < approved) await D.setBusinessStatus(env.DB, b.id, "approved");
    }
    return a;
  };
  await mk("aaa", "가나상인회", 3, 2);
  await mk("bbb", "다라상인회", 0, 1);
  const count = async () => { let n = 0; const o = env.DB.prepare.bind(env.DB); env.DB.prepare = (s) => { n++; return o(s); }; const r = await worker.fetch(new Request("http://localhost/"), env); env.DB.prepare = o; return { html: await r.text(), n }; };
  await count();                                   // 첫 요청은 표 준비 · 열쇠 읽기가 섞인다
  const first = await count();
  const card = (html, name) => (new RegExp(`<strong>${name}</strong>[\\s\\S]*?가입 점포 (\\d+)곳`).exec(html) || [])[1];
  assert.equal(card(first.html, "가나상인회"), "3");
  assert.equal(card(first.html, "다라상인회"), "0");
  await mk("ccc", "마바상인회", 1, 0);
  await mk("ddd", "사아상인회", 2, 0);
  const more = await count();
  assert.equal(card(more.html, "마바상인회"), "1");
  assert.equal(more.n, first.n, "조직이 늘었다고 질문 수가 늘면 안 된다");
});

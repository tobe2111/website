// 점포 목록 쪽 나누기: 세기와 목록을 함께 물어도 결과는 예전과 같아야 한다
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";

test("점포 목록 쪽 나누기: 첫 쪽 · 가운데 쪽 · 끝을 넘은 쪽(마지막 쪽으로) · 빈 상인회", async () => {
  const env = makeEnv(), db = env.DB;
  const a = await D.createAssociation(db, { slug: "pg", name: "쪽상인회" });
  const empty = await D.createAssociation(db, { slug: "pg0", name: "빈상인회" });
  for (let i = 0; i < 27; i++) {
    const u = await D.createUser(db, { email: `o${i}@pg.kr`, passwordHash: "x", salt: "x", name: "o", role: "MERCHANT", associationId: a.id });
    const b = await D.createBusiness(db, { associationId: a.id, ownerId: u.id, name: `가게${i}`, category: "생활" });
    await D.setBusinessStatus(db, b.id, "approved");
  }
  const p1 = await D.listBusinessesPaged(db, a.id, { perPage: 12 });
  assert.deepEqual([p1.items.length, p1.total, p1.page, p1.pages], [12, 27, 1, 3]);
  const p2 = await D.listBusinessesPaged(db, a.id, { perPage: 12, page: 2 });
  assert.deepEqual([p2.items.length, p2.page], [12, 2]);
  assert.ok(!p2.items.some((x) => p1.items.some((y) => y.id === x.id)), "쪽끼리 겹치면 안 된다");
  const over = await D.listBusinessesPaged(db, a.id, { perPage: 12, page: 99 });
  assert.deepEqual([over.items.length, over.page, over.pages], [3, 3, 3], "끝을 넘으면 마지막 쪽을 보여 준다");
  const none = await D.listBusinessesPaged(db, empty.id, { perPage: 12, page: 5 });
  assert.deepEqual([none.items.length, none.total, none.page, none.pages], [0, 0, 1, 1]);
});

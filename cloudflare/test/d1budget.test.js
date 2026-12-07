import { test } from "node:test";
import assert from "node:assert/strict";
import { meteredDb, withPowerlinkBudget, budgetState } from "../src/d1budget.js";

// 진짜 D1 처럼 meta.rows_read 를 주는 가짜 DB (설정 표만)
function fakeDb() {
  const kv = new Map();
  const stmt = (sql, args = []) => ({
    bind: (...a) => stmt(sql, a),
    async all() {
      if (/SELECT value FROM settings/.test(sql)) { const v = kv.get(args[0]); return { results: v == null ? [] : [{ value: v }], meta: { rows_read: 1 } }; }
      if (/FROM big/.test(sql)) return { results: [{ n: 7 }, { n: 8 }], meta: { rows_read: 1000 } };
      return { results: [], meta: { rows_read: 0 } };
    },
    async first(col) { const r = (await this.all()).results[0] ?? null; return r && col ? r[col] : r; },
    async run() { if (/INSERT INTO settings/.test(sql)) kv.set(args[0], args[1]); return { meta: { rows_read: 0, rows_written: 1 } }; },
  });
  return { prepare: (sql) => stmt(sql), batch: async (ss) => Promise.all(ss.map((s) => s.all())) };
}

test("D1 예산: 읽은 줄을 세고 · first() 는 첫 줄 · 컬럼만도", async () => {
  const m = meteredDb(fakeDb());
  assert.deepEqual(await m.db.prepare("SELECT n FROM big").first(), { n: 7 });
  assert.equal(await m.db.prepare("SELECT n FROM big").bind(1).first("n"), 7);
  await m.db.batch([m.db.prepare("SELECT n FROM big")]);
  assert.equal(m.rows(), 3000);
});

test("D1 예산: 하루 몫을 넘으면 파워링크 수집만 쉬고, 다음 날(UTC) 다시", async () => {
  const db = fakeDb(), env = { DB: db };
  const now = Date.parse("2026-12-07T01:00:00Z");
  let ran = 0;
  const job = async (e) => { ran++; await e.DB.prepare("SELECT n FROM big").all(); return "ok"; };
  assert.equal(await withPowerlinkBudget(env, now, job, 2500), "ok");
  assert.equal(await withPowerlinkBudget(env, now, job, 2500), "ok");
  assert.equal((await budgetState(db, now)).rows, 2000);
  await withPowerlinkBudget(env, now, job, 2500);
  const r = await withPowerlinkBudget(env, now, job, 2500);
  assert.match(r.skipped, /예산/);
  assert.equal(ran, 3);
  assert.equal(await withPowerlinkBudget(env, now + 24 * 3600e3, job, 2500), "ok");   // 다음 날
});

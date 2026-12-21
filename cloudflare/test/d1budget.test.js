import { test } from "node:test";
import assert from "node:assert/strict";
import { meteredDb, withPowerlinkBudget, budgetState } from "../src/d1budget.js";
import { makeEnv } from "./shim.js";
import { ensureSchema } from "../src/schema.js";
import * as D from "../src/db.js";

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
    async run() {
      if (/json_object\('day'/.test(sql)) {   // addUsage, 같은 날이면 더하고, 아니면 새로
        const [key, day, rows] = args; let cur = {}; try { cur = JSON.parse(kv.get(key) || "{}"); } catch {}
        kv.set(key, JSON.stringify(cur.day === day ? { day, rows: (cur.rows || 0) + rows, runs: (cur.runs || 0) + 1 } : { day, rows, runs: 1 }));
      } else if (/INSERT INTO settings/.test(sql)) kv.set(args[0], args[1]);
      return { meta: { rows_read: 0, rows_written: 1 } };
    },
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

test("쓴 줄은 한 문장으로 더한다, 겹쳐 돈 두 작업의 몫이 모두 남는다", async () => {
  const env = makeEnv(); const db = env.DB; await ensureSchema(db);   // 진짜 SQLite, 실제 SQL(json 함수)을 그대로 돌린다
  const now = Date.UTC(2026, 11, 7, 1);
  const slow = (n) => async (e) => { await e.DB.prepare("SELECT 1").all(); await new Promise((r) => setTimeout(r, 5)); return n; };
  await Promise.all([withPowerlinkBudget(env, now, slow(1)), withPowerlinkBudget(env, now, slow(2))]);
  assert.equal((await budgetState(db, now)).runs, 2, "둘 다 남는다");
  await D.setSetting(db, "d1_budget_powerlink", JSON.stringify({ day: "2026-12-06", rows: 999, runs: 9 }));
  await withPowerlinkBudget(env, now, slow(3));
  assert.deepEqual(await budgetState(db, now), { day: "2026-12-07", rows: (await budgetState(db, now)).rows, runs: 1 }, "날짜가 바뀌면 새로");
});

test("요청마다 D1 객체가 새로 와도(실제 Cloudflare) 스키마 도장 · 저장 열쇠를 다시 읽지 않는다", async () => {
  const { default: worker } = await import("../src/index.js");
  const env = makeEnv();
  // 진짜 D1 처럼 클래스 인스턴스, 요청마다 새로 만든다
  class FreshD1 { constructor(inner) { this.inner = inner; } prepare(sql) { FreshD1.n++; return this.inner.prepare(sql); } batch(s) { FreshD1.n++; return this.inner.batch(s); } }
  FreshD1.n = 0;
  const go = () => worker.fetch(new Request("http://localhost/login"), { ...env, DB: new FreshD1(env.DB) }, { waitUntil() {} });
  await go();
  FreshD1.n = 0;
  await go(); await go();
  assert.ok(FreshD1.n <= 4, `두 번째부터는 거의 묻지 않아야 함: ${FreshD1.n}번`);
});

test("한 요청 안 설정 사본: 여러 번 읽어도 D1 한 번, 바꾸면 곧바로 새 값", async () => {
  const { instrumentDb } = await import("../src/index.js");
  const env = makeEnv();
  const acc = { n: 0, ms: 0 };
  const db = instrumentDb(env.DB, acc);
  await D.setSetting(env.DB, "a", "1"); await D.setSetting(env.DB, "b", "2");
  const n0 = acc.n;
  assert.equal(await D.getSetting(db, "a"), "1");
  assert.equal(await D.getSetting(db, "b"), "2");
  assert.equal(await D.getSetting(db, "없음"), null);
  assert.equal(acc.n - n0, 1);
  await D.setSetting(db, "a", "9");
  assert.equal(await D.getSetting(db, "a"), "9");
  await D.run(db, "DELETE FROM settings WHERE key='b'");
  assert.equal(await D.getSetting(db, "b"), null);
  await db.prepare("UPDATE settings SET value=? WHERE key=?").bind("7", "a").run();
  assert.equal(await D.getSetting(db, "a"), "7");
});

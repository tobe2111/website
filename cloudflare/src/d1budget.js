// D1 하루 읽기 예산 — 파워링크 수집이 무료 한도(하루 읽은 줄 500만)를 다 써서
// 홈페이지 · 광고 AI 까지 통째로 멈춘 일이 있었다(2026-12-06 밤 ~ 12-07 09시, 한도가 풀리는 09시에 회복).
// 수집 작업이 쓰는 D1 을 '읽은 줄 수'로 재고, 하루 몫을 넘으면 그날(UTC 하루 = 한국 09시~)은 수집만 쉰다.
// 나머지 절반은 돈 받는 서비스(홈페이지 · 전자계약 · 광고 AI) 몫으로 남는다.
import * as D from "./db.js";

export const PL_DAILY_ROWS = 2_500_000;
const KEY = "d1_budget_powerlink";

// D1 를 감싸 읽은 줄 수(meta.rows_read)를 센다. first() 는 meta 를 주지 않아 all() 로 읽고 첫 줄만 돌려준다(결과는 같음).
export function meteredDb(db) {
  let rows = 0;
  const add = (r) => { rows += Number(r && r.meta && r.meta.rows_read) || 0; return r; };
  const wrap = (st) => new Proxy(st, {
    get(t, k) {
      if (k === "__raw") return t;
      if (k === "bind") return (...a) => wrap(t.bind(...a));
      if (k === "all" || k === "run") return async (...a) => add(await t[k](...a));
      if (k === "first") return async (col) => {
        const r = add(await t.all());
        const row = (r && r.results && r.results[0]) ?? null;
        return row == null ? null : col ? (row[col] ?? null) : row;
      };
      const v = t[k];
      return typeof v === "function" ? v.bind(t) : v;
    },
  });
  const proxy = new Proxy(db, {
    get(t, k) {
      if (k === "prepare") return (sql) => wrap(t.prepare(sql));
      if (k === "batch") return async (stmts) => {
        const rs = await t.batch(stmts.map((s) => (s && s.__raw) || s));
        for (const r of rs || []) add(r);
        return rs;
      };
      const v = t[k];
      return typeof v === "function" ? v.bind(t) : v;
    },
  });
  return { db: proxy, rows: () => rows };
}

const today = (now) => new Date(now).toISOString().slice(0, 10);   // UTC 날짜 — D1 한도가 풀리는 때와 같음

export async function budgetState(db, now = Date.now()) {
  let s = {};
  try { s = JSON.parse((await D.getSetting(db, KEY)) || "{}") || {}; } catch {}
  return s.day === today(now) ? { day: s.day, rows: Number(s.rows) || 0, runs: Number(s.runs) || 0 } : { day: today(now), rows: 0, runs: 0 };
}

// 예산 안이면 fn(meteredEnv) 를 실행하고 읽은 줄을 더해 저장. 넘었으면 실행하지 않고 { skipped } .
export async function withPowerlinkBudget(env, now, fn, limit = PL_DAILY_ROWS) {
  const st = await budgetState(env.DB, now).catch(() => ({ day: today(now), rows: 0, runs: 0 }));
  if (st.rows >= limit) return { skipped: `D1 하루 예산(${limit.toLocaleString("en-US")}줄) 다 씀 — 한국 09시에 다시` };
  const m = meteredDb(env.DB);
  try {
    return await fn({ ...env, DB: m.db });
  } finally {
    await D.setSetting(env.DB, KEY, JSON.stringify({ day: st.day, rows: st.rows + m.rows(), runs: st.runs + 1 })).catch(() => {});
  }
}

// D1 하루 읽기 예산, 파워링크 수집이 무료 한도(하루 읽은 줄 500만)를 다 써서
// 홈페이지 · 광고 AI 까지 통째로 멈춘 일이 있었다(2026-12-06 밤 ~ 12-07 09시, 한도가 풀리는 09시에 회복).
// 수집 작업이 쓰는 D1 을 '읽은 줄 수'로 재고, 하루 몫을 넘으면 그날(UTC 하루 = 한국 09시~)은 수집만 쉰다.
// 2026-12-14 유료(Workers Paid) 계정으로 옮겼다. 유료는 하루 상한이 없고 한 달 250억 줄까지 기본 포함이라
// 하루 몫을 250만 → 2,000만 줄로 올린다(한 달 최대 6억 줄, 포함분의 2.4%). 상한은 남겨 둔다:
// 수집이 고장 나 같은 표를 끝없이 훑어도 하루 2,000만 줄에서 멈춰, 요금이 새지 않게 하는 안전띠다.
import * as D from "./db.js";

export const PL_DAILY_ROWS = 20_000_000;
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

const today = (now) => new Date(now).toISOString().slice(0, 10);   // UTC 날짜, D1 한도가 풀리는 때와 같음

export async function budgetState(db, now = Date.now()) {
  let s = {};
  try { s = JSON.parse((await D.getSetting(db, KEY)) || "{}") || {}; } catch {}
  return s.day === today(now) ? { day: s.day, rows: Number(s.rows) || 0, runs: Number(s.runs) || 0 } : { day: today(now), rows: 0, runs: 0 };
}

// 쓴 줄을 **한 문장으로** 더한다(읽고-더해-쓰기를 따로 하면, 5분 크론과 하단 크론이 겹쳐 돌 때 한쪽 몫이 사라진다,
// 12-07 실측: 35분 동안 14번 돌았는데 8번만 남았다). 날짜가 바뀌었으면 새로 시작.
export function addUsage(db, day, rows) {
  return D.run(db, `INSERT INTO settings (key, value) VALUES (?, json_object('day', ?, 'rows', ?, 'runs', 1))
    ON CONFLICT(key) DO UPDATE SET value = CASE WHEN json_valid(settings.value) AND json_extract(settings.value, '$.day') = ?
      THEN json_object('day', ?, 'rows', COALESCE(json_extract(settings.value, '$.rows'), 0) + ?, 'runs', COALESCE(json_extract(settings.value, '$.runs'), 0) + 1)
      ELSE excluded.value END`, KEY, day, rows, day, day, rows);
}

// 예산 안이면 fn(meteredEnv) 를 실행하고 읽은 줄을 더해 저장. 넘었으면 실행하지 않고 { skipped } .
export async function withPowerlinkBudget(env, now, fn, limit = PL_DAILY_ROWS) {
  const st = await budgetState(env.DB, now).catch(() => ({ day: today(now), rows: 0, runs: 0 }));
  if (st.rows >= limit) return { skipped: `D1 하루 예산(${limit.toLocaleString("en-US")}줄) 다 씀, 한국 09시에 다시` };
  const m = meteredDb(env.DB);
  try {
    return await fn({ ...env, DB: m.db });
  } finally {
    await addUsage(env.DB, st.day, m.rows()).catch(() => {});
  }
}

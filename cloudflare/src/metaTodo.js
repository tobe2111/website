// 메타 진단의 '할 일'이 며칠째 남아 있는지, 언제 없어졌는지. 같은 일이 매일 새 일처럼 보이지 않게.
// 리포트가 올 때마다 하루 한 번 적는다. 읽기가 하루 실패해 할 일이 잠깐 빠질 수 있어, 이틀 이어서 안 보여야 없어진 것으로 본다.
// 고쳐서 없어졌는지 저절로 없어졌는지는 모른다. 그래서 '해결했다'고 말하지 않는다.
import * as D from "./db.js";
import { digits } from "./metaAds.js";

export const todoKey = (id) => `meta_todo:${digits(id)}`;
const DAY = 86400000, GONE_KEEP = 30, MAX = 30, NOT_TASK = ["format"];       // format: '이 모양이 잘됩니다'는 참고라 끝나는 일이 아님
const kst = (t) => new Date(t + 9 * 3600 * 1000).toISOString().slice(0, 10);
const between = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const arr = (v) => (Array.isArray(v) ? v : []);
// 제목의 숫자(며칠 · 몇 개 · 얼마)는 날마다 바뀌므로 빼고 같은 일인지 본다. 소재 이름 속 숫자는 남긴다
export const sameTask = (x) => {
  const t = String(x.title || "");
  return `${x.type || ""}:${x.type === "quality" ? t : t.replace(/[\d.,]+/g, "")}`.slice(0, 200);
};

export function stepTodo(prev, todo, now = Date.now()) {
  const day = kst(now), open = {}, old = (prev && prev.open) || {};
  const gone = arr(prev && prev.gone).filter((g) => between(g.at, day) <= GONE_KEEP);
  for (const x of arr(todo)) {
    if (!x || !x.title || NOT_TASK.includes(x.type)) continue;
    const k = sameTask(x), was = old[k], back = gone.findIndex((g) => g.k === k && between(g.at, day) <= 7);
    // 일주일 안에 다시 나타나면 같은 일이 이어진 것
    open[k] = { title: String(x.title).slice(0, 150), type: String(x.type || ""), since: was ? was.since : back >= 0 ? gone[back].since : day, seen: day };
    if (back >= 0) gone.splice(back, 1);
  }
  for (const [k, v] of Object.entries(old)) {
    if (open[k]) continue;
    const miss = arr(v.miss).includes(day) ? v.miss : [...arr(v.miss), day];
    if (miss.length >= 2) gone.unshift({ k, title: v.title, since: v.since, at: day, days: between(v.since, v.seen) + 1 });
    else open[k] = { ...v, miss };
  }
  return { day, open: Object.fromEntries(Object.entries(open).slice(0, MAX)), gone: gone.slice(0, MAX) };
}
export async function todoLog(db, id) {
  try { const v = JSON.parse((await D.getSetting(db, todoKey(id))) || "null"); return v && v.open && typeof v.open === "object" ? v : null; } catch { return null; }
}
export async function logTodo(db, id, report, now = Date.now()) {
  if (!report || (report.account && report.account.demo) || !report.diagnosis || !Array.isArray(report.diagnosis.todo)) return null;       // 진단을 못 만든 날은 세지 않음
  const out = stepTodo(await todoLog(db, id), report.diagnosis.todo, now);
  await D.setSetting(db, todoKey(id), JSON.stringify(out));
  return out;
}
// 며칠째인지 (처음 나온 날이 1일째). 모르면 0
export function ageOf(log, x, now = Date.now()) {
  const v = log && log.open[sameTask(x)];
  return v ? between(v.since, kst(now)) + 1 : 0;
}
// 아침 메일: 일주일이 될 때마다 한 번. 결제 · 거절은 이미 매일 알리므로 뺌
export function agedTodos(log, now = Date.now()) {
  const day = kst(now), rows = Object.values((log && log.open) || {}).filter((v) => v.type !== "health" && !arr(v.miss).length && between(v.seen, day) <= 1)
    .map((v) => ({ title: v.title, days: between(v.since, day) })).filter((v) => v.days > 0 && v.days % 7 === 0).sort((a, b) => b.days - a.days);
  return rows.length ? [`${rows.slice(0, 3).map((v) => `'${v.title}' (${v.days}일 전부터)`).join(", ")}${rows.length > 3 ? ` 외 ${rows.length - 3}건` : ""} 할 일이 그대로 남아 있습니다. 메타 광고 화면의 '전문가 진단'에서 방법을 확인해 주세요.`] : [];
}

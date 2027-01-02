// 메타 광고 낮 시간 감시: 아침 분석은 하루 한 번이라, 낮에 광고가 멈추거나 광고비가 급히 나가면 다음 날에야 알게 된다.
// 10시부터 22시까지 두 시간마다 '지금'을 평소 같은 시각과 견줘, 새로 생긴 일만 운영사에게 메일로 알린다.
// 읽기만 한다. 광고를 끄거나 예산을 바꾸지 않는다.
import * as D from "./db.js";
import { readChanges, changesState, causeText } from "./metaChanges.js";
import { LOOK, startedOn, firstWeek } from "./metaStart.js";
import { getBudget, pace, paceItem, savePace } from "./metaPace.js";
import { restMap, restingOf } from "./adsRest.js";
import { graph, listAccounts, idleAt, getReport, missingKeys, digits, ACCT_STATUS, META_WATCH_KEY } from "./metaAds.js";

export const PULSE_KEY = "meta_pulse";
const FROM = 10, TO = 22, EVERY = 2, PAST = 7, FRESH = 14 * 3600 * 1000;
const HOUR = "hourly_stats_aggregated_by_advertiser_time_zone";
const num = (v) => Number(v) || 0;
const sum = (a, from, to) => a.slice(from, to).reduce((x, y) => x + y, 0);
const day = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

// 광고 계정의 시간대로 본 오늘 날짜와 시각 (해외 시간대 계정이 있어도 어긋나지 않게)
export function localNow(tz, now) {
  const f = (z) => Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: z, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date(now)).map((p) => [p.type, p.value]));
  let p; try { p = f(tz || "Asia/Seoul"); } catch { p = f("Asia/Seoul"); }
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

// 시간별 광고비로 지금이 평소와 다른지: rows [{ date_start, spend, [HOUR]: "13:00:00 - 13:59:59" }]
export function judge(rows, { date, hour }, money = (n) => String(Math.round(n))) {
  const days = new Map();
  for (const r of rows || []) {
    const h = parseInt(r && r[HOUR], 10);
    if (!(h >= 0 && h < 24)) continue;
    if (!days.has(r.date_start)) days.set(r.date_start, Array(24).fill(0));
    days.get(r.date_start)[h] += num(r.spend);
  }
  const today = days.get(date) || Array(24).fill(0);
  const past = Array.from({ length: PAST }, (_, i) => days.get(day(date, -1 - i))).filter((d) => d && sum(d, 0, 24) > 0);
  if (past.length < 5) return [];                                   // 견줄 만큼 쌓이지 않은 계정은 말하지 않음
  const avg = (f) => past.reduce((x, d) => x + f(d), 0) / past.length;
  const full = avg((d) => sum(d, 0, 24)), out = [];
  // 멈춤: 메타 집계가 늦을 수 있어 최근 한 시간은 근거로 쓰지 않는다. 그 앞 세 시간이 모두 0 이고, 평소 그 시간에는 거의 매일 썼을 때
  const a = hour - 4, b = hour - 1;
  if (a >= 0 && sum(today, a, 24) === 0 && past.filter((d) => sum(d, a, b) > 0).length >= Math.max(5, past.length - 1)
    && avg((d) => sum(d, a, b)) >= full * 0.05 && sum(today, 0, 24) < full * 0.9)
    out.push({ type: "stopped", text: `오늘 ${a}시부터 광고비가 0입니다. 평소 이 시간에는 ${money(avg((d) => sum(d, a, b)))}쯤 썼습니다. 결제 수단, 광고 거절, 캠페인 기간을 확인해 주세요. 일부러 끄셨다면 그대로 두셔도 됩니다.` });
  // 급증: 같은 시각까지 평균의 두 배, 지난 7일 중 가장 많던 날보다도 30% 넘게, 하루 평균의 30% 이상 더 썼을 때 (메타는 하루 예산을 넘겨 쓰는 날이 원래 있음)
  const cur = sum(today, 0, hour), usual = avg((d) => sum(d, 0, hour)), top = Math.max(...past.map((d) => sum(d, 0, hour)));
  if (cur >= usual * 2 && cur >= top * 1.3 && cur - usual >= full * 0.3)
    out.push({ type: "surge", text: `오늘 ${hour}시까지 ${money(cur)}을 썼습니다. 평소 같은 시각에는 ${money(usual)}쯤입니다. 예산을 일부러 올리신 것이 아니면 메타 광고 관리자에서 예산에 0이 하나 더 붙지 않았는지 확인해 주세요.` });
  return out;
}

export const moneyOf = (cur) => (n) => cur === "KRW" ? `${Math.round(n).toLocaleString("ko-KR")}원` : `${Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 })} ${cur}`;

// 이번 달 예산을 넣은 계정만: 이번 달 쓴 돈을 한 번 더 물어 말일까지 셈한다
async function lookPace(env, db, account, act, rows, t, cur, now, opts) {
  const budget = await getBudget(db, account.account_id);
  if (!budget) return [];
  const j = await graph(env, "GET", `${act}/insights`, { fields: "spend", time_range: JSON.stringify({ since: `${t.date.slice(0, 7)}-01`, until: t.date }) }, opts);
  const by = {};
  for (const r of rows) by[r.date_start] = (by[r.date_start] || 0) + num(r.spend);
  const past = Array.from({ length: PAST }, (_, i) => by[day(t.date, -1 - i)] || 0);
  while (past.length && !past[past.length - 1]) past.pop();          // 광고를 시작하기 전 날은 평균에서 뺌
  const p = pace({ budget, spent: num(((j.data || [])[0] || {}).spend), past, today: by[t.date] || 0, date: t.date, hour: t.hour });
  await savePace(db, account.account_id, p, cur, now);
  const x = paceItem(p, moneyOf(cur));
  return x ? [{ ...x, month: p.month }] : [];
}

// 새로 시작한 계정만: 시작한 날부터의 누름 · 도착 · 결과를 한 번 더 묻는다
async function lookStart(env, act, rows, t, cur, opts) {
  const start = startedOn(rows, t.date);
  if (!start) return [];
  const j = await graph(env, "GET", `${act}/insights`, { fields: "spend,inline_link_clicks,actions", time_range: JSON.stringify({ since: start.date, until: t.date }) }, opts);
  return firstWeek(start, (j.data || [])[0], moneyOf(cur));
}

async function look(env, db, account, now, opts, idle = false) {
  const act = `act_${digits(account.account_id)}`;
  const info = await graph(env, "GET", act, { fields: "account_status,currency,timezone_name,amount_spent,spend_cap" }, opts);
  const st = num(info.account_status);
  if (idle && st > 1) return [];                                    // 쉬는 계정이 막힌 것은 급하지 않음 (다시 시작 계획의 점검에 나옴)
  // 계정이 막히면 '광고비 0'은 그 결과일 뿐이라 원인 하나만 말한다
  if (st > 1) return [{ type: "status", text: `광고 계정 상태가 '${ACCT_STATUS[st] || "확인 필요"}'입니다. 이대로면 광고가 나가지 않습니다. 메타 광고 관리자의 '청구 및 결제'와 '계정 품질'을 확인해 주세요.` }];
  if (!idle && String(info.currency || "KRW") === "KRW" && num(info.spend_cap) > 0 && num(info.amount_spent) >= num(info.spend_cap))
    return [{ type: "cap", text: "계정 지출 한도를 다 써서 광고가 멈췄습니다. 메타 광고 관리자의 '청구 및 결제'에서 한도를 올리거나 다시 설정해 주세요." }];
  const t = localNow(info.timezone_name, now);
  const j = await graph(env, "GET", `${act}/insights`, { fields: "spend", time_increment: "1", breakdowns: HOUR, limit: "500",
    time_range: JSON.stringify({ since: day(t.date, -LOOK), until: t.date }) }, opts);
  const cur = String(info.currency || "KRW");
  const rows = Array.isArray(j.data) ? j.data : [];
  if (idle && !rows.some((r) => num(r.spend) > 0)) return [];          // 여전히 쉬는 중
  const found = [...await lookStart(env, act, rows, t, cur, opts), ...judge(rows, t, moneyOf(cur)), ...await lookPace(env, db, account, act, rows, t, cur, now, opts)];
  // 바뀐 것도 함께 읽어 원인을 붙인다 (못 읽어도 알림은 그대로 나감)
  const ch = await readChanges(env, db, account, opts, now).catch(() => null) || await changesState(db, account.account_id);
  return found.map((x) => ["stopped", "surge", "fast"].includes(x.type) && ch ? { ...x, text: x.text + causeText(x.type, ch.items, info.timezone_name, now) } : x);
}

export async function pulseState(db, now = Date.now()) {
  try {
    const v = JSON.parse((await D.getSetting(db, PULSE_KEY)) || "null");
    return v && Array.isArray(v.items) && now - Date.parse(v.at) < FRESH ? v : null;
  } catch { return null; }
}

export async function pulseMeta(env, now = Date.now(), send = null, opts = {}) {
  const db = env.DB, k = new Date(now + 9 * 3600 * 1000), today = k.toISOString().slice(0, 10), h = k.getUTCHours();
  if (h < FROM || h > TO + 1) return { skipped: "night" };
  const slot = `${today}:${h - (h % EVERY)}`;
  let prev = null;
  try { prev = JSON.parse((await D.getSetting(db, PULSE_KEY)) || "null"); } catch {}
  if (prev && prev.slot === slot) return { skipped: "done" };
  const old = prev && Array.isArray(prev.items) ? prev.items : [], told = prev && prev.told && typeof prev.told === "object" ? prev.told : {};
  const accounts = (await listAccounts(db)).filter((a) => a.managed).slice(0, 40);
  if (!accounts.length) return { skipped: "none" };
  const save = (items, t) => D.setSetting(db, PULSE_KEY, JSON.stringify({ slot, at: new Date(now).toISOString(), items, told: t }));
  await save(old, told);                                             // 먼저 표시: 오래 걸려도 다음 5분 실행이 겹쳐 돌지 않게
  const { withStoredKeys } = await import("./keys.js");
  const env2 = await withStoredKeys(env, db, db).catch(() => env);
  if (missingKeys(env2).length) { await save([], {}); return { skipped: "keys" }; }      // 토큰이 없는 것은 아침 점검이 알림
  const items = [], known = new Set(), rests = await restMap(db, now);
  for (const a of accounts) {
    const id = digits(a.account_id), name = a.name || `act_${id}`;
    const idle = !!(await idleAt(db, id, now));                       // 쉬는 계정도 본다: 오늘 막 켰을 수 있음
    let found;
    try { found = await look(env2, db, a, now, opts, idle); }
    catch (e) {
      if (Number(e && e.code) === 190) { items.push({ key: "token", id: "", type: "token", text: "메타 연결이 끊겼습니다. 토큰이 만료되었거나 비밀번호가 바뀌었을 수 있습니다. 메타 광고 화면의 '연결 확인'을 눌러 주세요." }); break; }
      items.push(...old.filter((x) => x.id === id));               // 잠깐 못 읽은 계정은 지난 결과를 그대로
      continue;
    }
    // 콘솔에 '쉬는 중'으로 표시했거나 쉬는 기간으로 정한 계정은 일부러 끈 것이라 멈춤 메일을 보내지 않음
    if (rests[`m${id}`] && found.some((x) => x.type === "stopped") && restingOf(rests, `m${id}`, ((await getReport(db, id)) || {}).daily)) found = found.filter((x) => x.type !== "stopped");
    // 아침 메일에 이미 실린 계정 상태 · 지출 한도는 화면에만 두고 메일은 다시 보내지 않음
    const rep = found.some((x) => x.type === "status" || x.type === "cap") ? await getReport(db, id) : null;
    const morning = rep && now - Date.parse(rep.generatedAt || "") < 24 * 3600 * 1000 && rep.diagnosis && Array.isArray(rep.diagnosis.todo)
      && rep.diagnosis.todo.some((x) => x && x.type === "health" && /광고 계정 상태|지출 한도를 다/.test(String(x.title)));
    for (const x of found) { const key = `${id}:${x.type}${x.month ? `:${x.month}` : x.since ? `:${x.since}` : ""}`; items.push({ key, id, name, ...x }); if (morning) known.add(key); }
  }
  if (items.some((x) => x.type === "token")) {
    try { const w = JSON.parse((await D.getSetting(db, META_WATCH_KEY)) || "null"); if (w && w.date === today && (w.problems || []).some((p) => /연결이 끊겼/.test(p))) known.add("token"); } catch {}
  }
  // 이어지는 일은 한 번만, 풀렸다가 다시 생겨도 하루 한 번만 (한 달 예산은 한 달에 한 번만)
  const live = new Set(items.map((x) => x.key)), next = {};
  for (const [key, d] of Object.entries(told)) if (d === today || live.has(key) || key.endsWith(`:${today.slice(0, 7)}`)) next[key] = d;
  for (const key of known) next[key] = next[key] || today;
  const fresh = items.filter((x) => !next[x.key]);
  await save(items, next);
  const out = { accounts: accounts.length, items: items.length, fresh: fresh.length, mailed: 0 };
  if (!fresh.length) return out;
  const { mailShell } = await import("./email.js"), { adsSender } = await import("./adsOutbox.js"), { esc } = await import("./util.js");
  const sender = send || await adsSender(env, db, "", "ops");
  if (!sender) return out;
  const ops = (await D.all(db, "SELECT email FROM users WHERE role='SUPERADMIN' AND email != ''")).map((u) => u.email).slice(0, 3);
  const LABEL = { stopped: "광고 멈춤", surge: "광고비 급증", status: "계정 상태", cap: "지출 한도", token: "연결 끊김", over: "이번 달 예산 소진", fast: "예산을 넘길 속도", start: "광고 시작", arrive: "페이지 도착이 적음", result: "결과가 안 잡힘" };
  const subject = fresh.length === 1 ? `${LABEL[fresh[0].type]}${fresh[0].name ? `: ${fresh[0].name}` : ""}` : `지금 확인할 일 ${fresh.length}건`;
  const body = `<ul style="padding-left:18px;margin:6px 0">${fresh.map((x) => `<li style="margin:8px 0"><b>${esc(x.name ? `${x.name}, ` : "")}${LABEL[x.type]}</b><br>${esc(x.text)}</li>`).join("")}</ul>
    <p>낮 시간에 두 시간마다 읽기만 해서 확인한 결과입니다. 광고는 바꾸지 않았습니다. 같은 일로 다시 보내지 않습니다.</p>`;
  for (const to of ops) {
    const r = await sender({ to, subject: `[메타 광고] ${subject}`, html: mailShell("지금 확인해 주세요", body, "유어팀 광고 리포트") }).catch(() => null);
    if (r && r.sent) out.mailed++;
  }
  if (out.mailed) { for (const x of fresh) next[x.key] = today; await save(items, next); }     // 못 보냈으면 두 시간 뒤 다시
  return out;
}

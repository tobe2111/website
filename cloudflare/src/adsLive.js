// 1시간마다 이상 감지가 읽은 '지금 잔액 · 오늘 광고비'를 아침 리포트의 충전 · 멈춤 알림에 겹쳐 본다.
// 콘솔은 아침 값만 보여 줘서, 고객이 이미 충전했어도 다음 날 아침까지 '충전하라고 연락하세요'가 남아 있었다 (12-28).
import * as D from "./db.js";

export const LIVE_KEY = "ads_live";
const KEEP = 2 * 86400000, ENOUGH = 3;      // 3일치가 남으면 알림을 거둠 (엔진 alerts.LOW_BALANCE_DAYS 와 같은 값)
const num = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) || Number(v) < 0 ? null : Math.round(Number(v)));

// {고객번호: {at, biz 잔액|null, cost 오늘 광고비|null}}
export async function getLive(db) {
  try { const v = JSON.parse((await D.getSetting(db, LIVE_KEY)) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; }
}
// 이번에 못 읽은 고객은 앞서 읽은 값을 남긴다 (시각이 고객마다 따로 있음)
export async function saveLive(db, rows, now = Date.now()) {
  const old = await getLive(db), out = {}, at = new Date(now).toISOString();
  for (const [id, r] of Object.entries(old)) if (r && now - Date.parse(r.at) < KEEP) out[id] = r;
  let n = 0;
  for (const [id, r] of Object.entries(rows && typeof rows === "object" ? rows : {}).slice(0, 500)) {
    if (!/^\d{1,20}$/.test(id) || !r) continue;
    const biz = num(r.biz), cost = num(r.cost);
    if (biz === null && cost === null) continue;
    out[id] = { at, biz, cost }; n++;
  }
  if (n) await D.setSetting(db, LIVE_KEY, JSON.stringify(out));
  return n;
}
// 리포트보다 나중에 읽은 값만 쓴다. → {alerts, resumed 멈췄다가 오늘 다시 나감, charged 충전 확인, at}
export function liveAlerts(alerts, row, reportAt) {
  const list = Array.isArray(alerts) ? alerts.filter(Boolean) : [], out = { alerts: list, resumed: false, charged: false, at: "" };
  if (!row || !(Date.parse(row.at) > Date.parse(reportAt || ""))) return out;
  out.at = row.at;
  const runs = Number(row.cost) > 0;
  out.alerts = list.flatMap((a) => {
    const was = Number(a.bizmoney) || 0, more = row.biz !== null && row.biz > was + 1000;
    if (a.type === "stopped") {
      if (runs) { out.resumed = true; return []; }
      if (row.biz === null) return [a];
      if (more && a.cause !== "off") { out.charged = true; return [{ ...a, cause: "charged", bizmoney: row.biz }]; }
      return [{ ...a, bizmoney: row.biz }];
    }
    if (a.type !== "balance") return [a];
    const { stoppedDays, ...rest } = a, day = Number(a.avgCost) || 0;
    if (runs && Number(stoppedDays) > 0) out.resumed = true;
    if (row.biz === null || !(day > 0)) return [runs ? rest : a];
    const left = row.biz / day;
    if (more) out.charged = true;
    if (left >= ENOUGH) return [];
    return [{ ...(runs || more ? rest : a), bizmoney: row.biz, daysLeft: Math.round(left * 100) / 100, liveAt: row.at }];
  });
  return out;
}
// 고객이 여는 리포트: 이미 풀린 충전 · 멈춤 알림과 그 할 일을 거둔다
export function liveReport(report, row) {
  if (!report) return { report, resumed: false, charged: false, at: "" };
  const l = liveAlerts(report.alerts, row, report.generatedAt);
  if (!l.resumed && !l.charged) return { ...l, report };
  const still = (t) => l.alerts.some((a) => a.type === t);
  const plan = Array.isArray(report.plan) ? report.plan.filter((x) => !(x && ((x.id === "money:bizmoney" && !still("balance")) || (x.id === "resume:account" && !still("stopped"))))) : report.plan;
  // 충전했지만 넉넉하지 않은 고객: 아침 잔액이 적힌 제목을 새 잔액으로
  const low = l.alerts.find((a) => a.type === "balance" && a.liveAt), money = low ? `${low.bizmoney.toLocaleString("ko-KR")}원` : "";
  const fix = (x) => (low && x && x.id === "money:bizmoney" ? { ...x, title: `비즈머니 충전, 잔액 ${money}` } : x);
  const alerts = l.alerts.map((a) => (a === low ? { ...a, title: `비즈머니 잔액 ${money}`, detail: `평소 하루 광고비로 ${a.daysLeft < 1 ? "하루치가 안 됩니다" : `약 ${Math.floor(a.daysLeft)}일치입니다`}. '자동 충전'을 켜 두면 다시 걱정하지 않으셔도 됩니다.` } : a));
  return { ...l, report: { ...report, alerts, plan: Array.isArray(plan) ? plan.map(fix) : plan } };
}

// 쉬는 기간을 정해 둔 구글 · 메타 광고: 끌 때 · 켤 때를 운영사에게 메일로 알린다 (네이버는 1시간 점검이 따로 알린다).
// 예전엔 콘솔의 '오늘 할 일'에만 나와, 콘솔을 열지 않은 날은 끄거나 켜는 것을 놓칠 수 있었다 (2027-01-02).
// 읽기만 한다. 광고를 끄거나 켜지 않는다.
import * as D from "./db.js";
import { esc } from "./util.js";
import { kstDay, restPlans } from "./adsRest.js";

export const PLAN_MAIL_KEY = "ads_plan_mail";
const DAY = 86400000, LATE_DAYS = 3, LEAD_MIN = 120;
const add = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
// 지금 알릴 단계: off 전날 저녁 · leak 쉬는데 돈이 나감(다음 날 아침에야 앎) · on 켤 시각 두 시간 전부터 · late 켤 날이 지났는데 안 나감
export function planPhase(p, now) {
  const today = kstDay(now), h = new Date(now + 9 * 3600e3).getUTCHours(), back = p.to.slice(0, 10);
  if (today === add(p.from, -1)) return h >= 17 ? "off" : "";
  if (today === back) return now >= Date.parse(`${p.to}:00+09:00`) - LEAD_MIN * 60000 ? "on" : "";
  if (h < 10) return "";
  if (today > p.from && today < back) return "leak";
  return today > back && today <= add(back, LATE_DAYS) ? "late" : "";
}

export async function mailMediaPlans(env, now = Date.now(), send = null) {
  const db = env.DB, plans = await restPlans(db), phase = {};
  for (const [k, p] of Object.entries(plans)) { const s = planPhase(p, now); if (s) phase[k] = s; }
  if (!Object.keys(phase).length) return { skipped: "none" };
  let st = {};
  try { st = JSON.parse((await D.getSetting(db, PLAN_MAIL_KEY)) || "{}") || {}; } catch {}
  const slot = new Date(now + 9 * 3600e3).toISOString().slice(0, 13), told = st.told && typeof st.told === "object" ? st.told : {};
  if (st.slot === slot) return { skipped: "done" };                 // 5분마다 모든 고객을 다시 읽지 않게 한 시간에 한 번만
  const old = add(kstDay(now), -150), keep = Object.fromEntries(Object.entries(told).filter(([, d]) => String(d) >= old));
  const save = () => D.setSetting(db, PLAN_MAIL_KEY, JSON.stringify({ slot, told: keep }));
  await save();
  const { channelRows } = await import("./channelsPage.js"), { mediaPlanItems } = await import("./holidayAsk.js");
  const items = (await mediaPlanItems(db, await channelRows(db, now), now)).filter((x) => phase[x.key])
    .map((x) => ({ ...x, id: `${x.key}:${x.media}:${x.from}:${phase[x.key]}` })).filter((x) => !keep[x.id]);
  const out = { items: items.length, mailed: 0 };
  if (!items.length) return out;
  const { mailShell } = await import("./email.js"), { adsSender } = await import("./adsOutbox.js");
  const sender = send || await adsSender(env, db, "", "ops");
  if (!sender) return out;
  const ops = (await D.all(db, "SELECT email FROM users WHERE role='SUPERADMIN' AND email != ''")).map((u) => u.email).slice(0, 3);
  const subject = items.length === 1 ? `${items[0].name} ${items[0].label} 광고: ${items[0].title}` : `쉬는 기간을 정해 둔 광고 ${items.length}곳을 확인해 주세요`;
  const body = `<ul style="padding-left:18px;margin:6px 0">${items.map((x) => `<li style="margin:8px 0"><b>${esc(x.name)}, ${x.label} 광고</b><br>${esc(x.title)}. ${esc(x.how)}</li>`).join("")}</ul>
    <p>저절로 끄고 켜지는 않습니다. 같은 일로 다시 보내지 않고, 끝날 때까지 콘솔의 '오늘 할 일'에 남겨 둡니다.</p>`;
  for (const to of ops) {
    const r = await sender({ to, subject: `[구글 · 메타 광고] ${subject}`, html: mailShell("쉬는 기간 알림", body, "유어팀 광고 리포트") }).catch(() => null);
    if (r && r.sent) out.mailed++;
  }
  if (out.mailed) { for (const x of items) keep[x.id] = kstDay(now); await save(); }
  return out;
}

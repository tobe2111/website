// 메타 광고비 ↔ 상담 DB 계약 잇기
//
// 메타는 '신청'까지만 안다. 신청이 싸도 계약이 안 되는 광고가 있고, 비싸도 계약이 나오는 광고가 있다.
// 계정 설정에서 모집 홈페이지를 골라 두면, 신청에 붙어 온 광고 번호(ad_id)로 광고비와 계약을 한 표에서 본다.
// 읽는 것은 상태별 건수뿐이다. 이름 · 연락처는 읽지 않고, 메타로 보내는 것도 없다.
import * as D from "./db.js";

export const DAYS = 90;           // 계약은 신청보다 늦게 나온다: 판단은 90일, 비용 표는 리포트 기간(28일)
export const MIN_DONE = 20;       // 연락한 신청이 이보다 적으면 '계약 없음'이라고 말하지 않음
export const VALUE_LEADS = 30, VALUE_CONTRACTS = 3, RIPE_DAYS = 14;      // 상담 1건 가치를 추천하는 데 필요한 양
const key = (campaign, ad) => `${String(campaign || "").trim().slice(0, 60).trim()}\n${String(ad || "").trim().slice(0, 100).trim()}`;
const zero = () => ({ n: 0, fresh: 0, contract: 0, n28: 0, contract28: 0 });

export const leadOrgs = (db) => D.all(db, "SELECT id, name FROM associations WHERE kind='franchise' ORDER BY name LIMIT 300");

// 계정 하나의 계약 성적. 홈페이지를 고르지 않았거나 없어졌으면 null
export async function contractStats(db, account, report) {
  const org = Number(account && account.lead_org) || 0;
  if (!org || !report || (report.account && report.account.demo)) return null;
  const site = await D.first(db, "SELECT id, name FROM associations WHERE id=? AND kind='franchise'", org);
  if (!site) return null;
  const p = report.period || {};
  const rows = await D.all(db, `SELECT utm_ad_id AS ad, utm_campaign AS c, utm_content AS t, COUNT(*) AS n,
      SUM(status='new') AS fresh, SUM(status='contract') AS contract,
      date(created_at,'+9 hours') BETWEEN ? AND ? AS inside, created_at <= datetime('now', ?) AS ripe
    FROM leads WHERE association_id=? AND source='landing' AND created_at > datetime('now', ?) AND (utm_ad_id<>'' OR utm_medium='paid_social')
    GROUP BY 1,2,3,7,8`, String(p.since || ""), String(p.until || ""), `-${RIPE_DAYS} days`, org, `-${DAYS} days`);
  const list = Array.isArray(report.ads) ? report.ads.filter((x) => x && x.id) : [];
  const ads = new Map(list.map((x) => [String(x.id), { id: String(x.id), name: x.name || "", campaign: x.campaign || "", adset: String(x.adgroupId || ""), camp: String(x.campaignId || ""), cost: Number(x.cost) || 0, lead: !!x.isLead, ...zero() }]));
  const byName = new Map();
  for (const a of ads.values()) { const k = key(a.campaign, a.name); byName.set(k, byName.has(k) ? null : a); }       // 같은 이름이 둘이면 이름으로는 못 가름
  const total = { ...zero(), cost: 0 }, other = zero(), ripe = zero();
  const add = (o, r) => { o.n += r.n; o.fresh += r.fresh; o.contract += r.contract; if (r.inside) { o.n28 += r.n; o.contract28 += r.contract; } };
  for (const r of rows) {
    add(total, r);
    if (r.ripe) add(ripe, r);
    add((r.ad ? ads.get(String(r.ad)) : byName.get(key(r.c, r.t))) || other, r);
  }
  // 상담용 광고만: 메타가 신청 광고로 본 것과, 같은 캠페인에서 신청이 들어온 것. 쇼핑몰 판매 광고비가 섞이면 계약 1건 비용이 부풀려진다
  const camps = new Set([...ads.values()].filter((x) => x.n).map((x) => x.camp || x.campaign));
  const mine = [...ads.values()].filter((x) => x.lead || camps.has(x.camp || x.campaign)).sort((x, y) => y.cost - x.cost);
  for (const x of mine) total.cost += x.cost;
  const value = Number(account.contract_value) || 0, known = Number(account.margin_confirmed) === 1;
  // 상담 1건 가치 = 계약률 × 계약 1건 매출. 14일 넘은 신청만 (아직 상담 중인 것을 '계약 안 됨'으로 세지 않게)
  const enough = ripe.n >= VALUE_LEADS && ripe.contract >= VALUE_CONTRACTS && ripe.fresh * 2 <= ripe.n;
  return { org, site: site.name, total, other, ripe, ads: mine, value, enough,
    perContract: value && known ? value * Number(account.margin) / 100 : 0,
    leadValue: enough && value ? Math.round(ripe.contract / ripe.n * value / 100) * 100 : 0 };
}

// 바꾸려는 것(소재 · 광고세트 · 캠페인)을 계약으로 보면 멈춰야 하는 이유. 없으면 빈 글자
export function contractHold(st, x, up) {
  if (!st) return "";
  const id = String(x.id), field = { ad: "id", adset: "adset", campaign: "camp" }[x.level || "adset"];
  const s = { ...zero(), cost: 0 };
  for (const a of st.ads) if (a[field] === id) for (const k of Object.keys(s)) s[k] += a[k];
  if (up) return s.n - s.fresh >= MIN_DONE && !s.contract ? "신청은 오지만 90일 동안 계약이 없어 늘리지 않음, 사람이 확인" : "";
  if (x.kind !== "pause" && x.kind !== "budget") return "";
  if (!s.contract) return "";
  // 계약으로 남은 돈(90일)이 광고비(28일)에도 못 미치면 확실한 손해라 막지 않음
  return st.perContract && s.contract * st.perContract < s.cost ? "" : "90일 안에 계약이 나온 광고라 줄이거나 끄기 전에 사람이 확인";
}
export const isUp = (x) => x.kind === "budget" && Number((x.after || {}).daily_budget) > Number((x.before || {}).daily_budget);

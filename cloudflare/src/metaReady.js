// 켜기 전 페이지 점검: 쉬는 광고를 다시 켜면 손님이 도착할 페이지를 미리 열어 본다.
//   ① 페이지가 열리는지  ② 메타 픽셀이 있는지  ③ 그 픽셀이 이 광고 계정의 것인지  ④ 휴대폰 화면에 맞는지 · 너무 늦지 않은지
// 읽기만 한다. 광고도 홈페이지도 바꾸지 않는다. 우리가 만든 홈페이지는 DB 로 확인한다(서버가 자기를 부르지 않게).
import * as D from "./db.js";
import { graph, digits } from "./metaAds.js";
import { linksOf, ours } from "./metaLinks.js";
import { fetchSite, scanTags, fetchGtm, scanGtm, mergeGtm } from "./trackCheck.js";

export const readyKey = (id) => `meta_page:${digits(id)}`;
const PAGES = 3, SLOW = 5000, AGAIN = 7 * 86400000;
const arr = (v) => (Array.isArray(v) ? v : []);
// 광고 꼬리표만 떼어 통계에 가짜 광고 방문이 섞이지 않게. 상품 번호처럼 페이지를 정하는 값은 남긴다
const clean = (link) => {
  const u = new URL(link);
  for (const [k, v] of [...u.searchParams]) if (/^(utm_|fbclid$|gclid$|ad_id$|adset_id$|campaign_id$)/i.test(k) || /\{\{/.test(v)) u.searchParams.delete(k);
  u.hash = "";
  return u.toString();
};

// 페이지 하나에서 찾은 문제. level: bad 켜기 전에 고칠 것 · ask 직접 확인할 것
export function judgePage({ error = "", pixel = null, ids = [], mine = null, mobile = true, ms = 0, sure = false }) {
  if (error) {
    if (/응답 (404|410)|보안 인증서/.test(error)) return [{ level: "bad", title: "페이지가 제대로 열리지 않습니다", how: `${error} 광고를 켜면 누른 사람을 모두 잃습니다. 주소부터 고치세요.` }];
    return [{ level: "ask", title: "페이지를 확인하지 못했습니다", how: `${error} 로봇을 막은 홈페이지일 수 있습니다. 휴대폰으로 직접 눌러 열리는지 봐 주세요.` }];
  }
  const out = [];
  if (pixel === false && sure) out.push({ level: "bad", title: "메타 픽셀이 연결돼 있지 않습니다", how: "방문과 신청을 세지 못해, 광고비를 써도 메타가 신청할 사람을 찾아가지 못합니다. 홈페이지 관리자 화면의 '메타 광고 연결 (픽셀)'에 번호를 먼저 넣으세요." });
  else if (pixel === false) out.push({ level: "ask", title: "첫 화면에서 메타 픽셀을 찾지 못했습니다", how: "나중에 불러오는 방식이면 안 보일 수 있습니다. 메타 이벤트 관리자에서 이 페이지의 방문이 잡히는지 보고, 안 잡히면 켜기 전에 픽셀부터 다세요." });
  else if (pixel && ids.length && mine && mine.length && !ids.some((x) => mine.includes(x)))
    out.push({ level: "bad", title: "다른 광고 계정의 픽셀이 달려 있습니다", how: `페이지에는 ${ids.join(", ")} 번이 있는데, 이 광고 계정이 쓰는 픽셀은 ${mine.slice(0, 3).join(", ")} 번입니다. 페이지의 번호를 바꾸거나, 메타 비즈니스 설정에서 그 픽셀을 이 광고 계정에 연결하세요.` });
  else if (pixel && !ids.length) out.push({ level: "ask", title: "픽셀을 확인하지 못했습니다", how: "메타 이벤트 관리자에서 이 페이지의 방문이 잡히는지 확인해 주세요." });
  if (!mobile) out.push({ level: "ask", title: "휴대폰 화면에 맞춰져 있지 않은 것 같습니다", how: "메타 광고는 대부분 휴대폰으로 봅니다. 휴대폰으로 열어 글자가 작지 않은지 보세요." });
  if (ms > SLOW) out.push({ level: "ask", title: `페이지가 늦게 열립니다 (${(ms / 1000).toFixed(1)}초)`, how: "우리 서버에서 잰 시간이라 실제와 다를 수 있습니다. 휴대폰에서도 느리면 큰 사진부터 줄이세요." });
  return out;
}

async function lookPage(env, db, link, mine, opts) {
  const o = await ours(env, db, link);
  if (o) return o.dead ? judgePage({ error: "없는 페이지입니다 (응답 404)." })
    : !o.site || o.site.kind !== "franchise" ? judgePage({ pixel: true })       // 픽셀을 다는 칸이 없는 우리 페이지: 있다 없다를 말하지 않고 직접 확인하게
    : judgePage({ sure: true, pixel: !!o.site.meta_pixel_id, ids: o.site.meta_pixel_id ? [String(o.site.meta_pixel_id)] : [], mine });
  const fx = opts.pageFetch || opts.fetchImpl || fetch, t0 = Date.now(), r = await fetchSite(link, { fetchImpl: fx }), ms = Date.now() - t0;
  if (r.error) return judgePage({ error: r.error });
  let scan = scanTags(r.html, r.url);
  if (!scan.meta.pixel && scan.google.gtmIds.length) {
    const boxes = [];
    for (const id of scan.google.gtmIds.slice(0, 2)) { const b = await fetchGtm(id, { fetchImpl: fx }); if (!b.error) boxes.push({ id: b.id, scan: scanGtm(b.js) }); }
    if (!boxes.length) return judgePage({ pixel: true, ids: [], ms, mobile: /<meta[^>]+viewport/i.test(r.html) });       // 태그 관리자 안을 못 읽음: 없다고 단정하지 않음
    scan = mergeGtm(scan, boxes);
  }
  return judgePage({ pixel: scan.meta.pixel, ids: scan.meta.ids, mine, ms, mobile: /<meta[^>]+viewport/i.test(r.html) });
}

// plan: 다시 시작 계획. 거기서 '이것부터 켜세요'라고 한 소재를 보고, 없으면 최근에 고친 소재 5개를 본다
export async function checkReady(env, db, account, plan, opts = {}, now = Date.now()) {
  const act = `act_${digits(account.account_id)}`, best = arr(plan && plan.best).map((x) => String(x && x.id)).filter((x) => /^\d{5,25}$/.test(x)).slice(0, 5);
  const j = await graph(env, "GET", `${act}/ads`, { fields: "id,name,creative{object_story_spec,asset_feed_spec,link_url,object_url}", limit: "5",
    ...(best.length ? { filtering: JSON.stringify([{ field: "id", operator: "IN", value: best }]) } : { sort: "updated_time_descending" }) }, opts);
  const ads = arr(j.data).filter((x) => x && x.id), pages = new Map();
  for (const ad of ads) for (const l of linksOf(ad.creative)) {
    const key = clean(l);
    if (!pages.has(key)) pages.set(key, []);
    const names = pages.get(key), n = String(ad.name || ad.id).slice(0, 100);
    if (!names.includes(n)) names.push(n);
  }
  const mine = pages.size ? await graph(env, "GET", `${act}/adspixels`, { fields: "id", limit: "50" }, opts).then((x) => arr(x.data).map((p) => String(p.id)), () => null) : null;
  const rows = [];
  for (const [url, names] of [...pages].slice(0, PAGES)) rows.push({ url: url.slice(0, 200), ads: names.slice(0, 3), found: await lookPage(env, db, url, mine, opts) });
  const out = { at: new Date(now).toISOString(), ads: ads.length, more: pages.size > PAGES, pages: rows };
  await D.setSetting(db, readyKey(account.account_id), JSON.stringify(out));
  return out;
}
export async function readyState(db, id) {
  try { const v = JSON.parse((await D.getSetting(db, readyKey(id))) || "null"); return v && Array.isArray(v.pages) ? v : null; } catch { return null; }
}
export const readyDue = (st, now = Date.now()) => !st || !(now - Date.parse(st.at) < AGAIN);
export const badCount = (st) => (st ? st.pages : []).reduce((n, p) => n + arr(p.found).filter((x) => x.level === "bad").length, 0);

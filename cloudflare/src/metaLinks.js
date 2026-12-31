// 메타 광고 링크 점검: 돈은 나가는데 결과를 잃는 두 가지를 하루 한 번 찾는다.
//   ① 누르면 '없는 페이지'가 뜨는 광고   ② 우리 모집 랜딩으로 보내면서 광고 번호를 안 붙인 광고 (계약이 어느 광고 덕인지 모름)
// 읽기만 한다. 광고는 바꾸지 않는다.
import * as D from "./db.js";
import { graph, digits } from "./metaAds.js";

export const URL_PARAMS = "utm_source={{site_source_name}}&utm_medium=paid_social&utm_campaign={{campaign.name}}&utm_content={{ad.name}}&ad_id={{ad.id}}";
const PAGE = 50, PAGES = 4, FETCH_MAX = 10, FRESH = 40 * 3600 * 1000;
export const linksKey = (id) => `meta_links:${digits(id)}`;
const obj = (v) => (v && typeof v === "object" ? v : {});
const arr = (v) => (Array.isArray(v) ? v : []);

// 소재가 보내는 홈페이지 주소들 (한 장 · 여러 장 · 영상 · 자동 조합). 메타 안으로 보내는 것(신청서 · 메시지)은 없음
export function linksOf(creative) {
  const c = obj(creative), s = obj(c.object_story_spec), cta = (x) => obj(obj(obj(x).call_to_action).value).link;
  const l = obj(s.link_data), v = obj(s.video_data), t = obj(s.template_data);
  const all = [l.link, cta(l), cta(v), t.link, cta(t), ...arr(l.child_attachments).flatMap((x) => [obj(x).link, cta(x)]),
    ...arr(obj(c.asset_feed_spec).link_urls).map((x) => obj(x).website_url), c.link_url, c.object_url];
  const out = new Set();
  for (const x of all) {
    let u; try { u = new URL(String(x || "")); } catch { continue; }
    if (/^https?:$/.test(u.protocol) && !/(^|\.)(facebook|instagram|fb|messenger|whatsapp)\.(com|me)$/i.test(u.hostname) && !/^wa\.me$/i.test(u.hostname)) out.add(u.toString());
  }
  return [...out].slice(0, 12);
}
const hasAdId = (tags, link) => /(^|&)ad_id=(\{\{ad\.id\}\}|%7B%7Bad\.id%7D%7D)(&|$)/i.test(`${String(tags || "").replace(/^\?/, "")}&${new URL(link).search.slice(1)}`);

// 우리가 만든 홈페이지면 { site, dead }, 남의 사이트면 null. 우리 주소는 서버가 자기를 부르지 않게 DB 로 확인
export async function ours(env, db, link) {
  const u = new URL(link), host = u.hostname.toLowerCase();
  let main = ""; try { main = new URL(String(env.PUBLIC_ORIGIN || "")).hostname.toLowerCase(); } catch {}
  let site = await D.getAssociationByDomain(db, host.replace(/^www\./, "")), path = u.pathname;
  if (!site) {
    const base = String(env.BASE_DOMAIN || "").toLowerCase(), m = path.match(/^\/t\/([^/]+)(\/.*)?$/);
    const home = host === main || host === "app.ur-team.com" || (base && (host === base || host.endsWith(`.${base}`)));
    if (!home) return null;
    if (!m) return { site: null, dead: false };
    let slug = m[1]; try { slug = decodeURIComponent(slug); } catch {}
    site = (await D.getAssociationBySlug(db, slug)) || (await D.getAssociationByAlias(db, slug));
    path = m[2] || "/";
    if (!site) return { site: null, dead: true };
  }
  if (!site.active) return { site, dead: true };
  const l = path.match(/^\/l\/([^/]+)\/?$/);
  if (l) {
    let slug = l[1]; try { slug = decodeURIComponent(slug); } catch {}
    if (!(await D.first(db, "SELECT 1 AS x FROM landing_variants WHERE association_id=? AND slug=?", site.id, slug))) return { site, dead: true };
  }
  return { site, dead: false };
}
// 남의 사이트: '없음(404 · 410)'일 때만 고장으로 봄. 막힘 · 느림은 로봇을 막은 것일 수 있어 말하지 않음
async function gone(link, fx) {
  const { checkWebhookUrl } = await import("./apiv1.js");
  if (!checkWebhookUrl(link).ok || /\{\{/.test(decodeURIComponent(link.replace(/%(?![0-9a-f]{2})/gi, "%25")))) return false;
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fx(link, { redirect: "follow", signal: AbortSignal.timeout(6000), headers: { "user-agent": "Mozilla/5.0 (compatible; ad-link-check)" } });
      if (r.body && r.body.cancel) await r.body.cancel().catch(() => {});
      if (r.status !== 404 && r.status !== 410) return false;
    } catch { return false; }
  }
  return true;
}

export async function checkLinks(env, db, account, opts = {}, now = Date.now()) {
  const ads = [];
  let after = "";
  for (let i = 0; i < PAGES; i++) {       // 소재 내용이 커서 한 번에 많이 물으면 메타가 거절함
    const j = await graph(env, "GET", `act_${digits(account.account_id)}/ads`, { fields: "id,name,creative{url_tags,object_story_spec,asset_feed_spec,link_url,object_url}",
      effective_status: JSON.stringify(["ACTIVE"]), limit: String(PAGE), ...(after ? { after } : {}) }, opts);
    ads.push(...arr(j.data).filter((x) => x && x.id));
    const pg = obj(j.paging);
    after = pg.next ? String(obj(pg.cursors).after || "") : "";
    if (!after) break;
  }
  const seen = new Map(), bad = [];
  let fetched = 0, linked = 0;
  for (const ad of ads) {
    const c = obj(ad.creative), links = linksOf(c), name = String(ad.name || ad.id).slice(0, 100);
    if (links.length) linked++;
    let dead = "", untagged = false;
    for (const link of links) {
      const key = link.split("#")[0];
      if (!seen.has(key)) {
        const o = await ours(env, db, key);
        seen.set(key, o || { site: null, out: true, dead: fetched++ < FETCH_MAX && await gone(key, opts.pageFetch || opts.fetchImpl || fetch) });
      }
      const r = seen.get(key);
      if (r.dead) { const u = new URL(key); dead = dead || `${u.hostname}${u.pathname}`.slice(0, 120); }
      if (r.site && r.site.kind === "franchise" && !hasAdId(c.url_tags, key)) untagged = true;
    }
    if (dead) bad.push({ id: String(ad.id), name, type: "dead", at: dead });
    else if (untagged) bad.push({ id: String(ad.id), name, type: "tag", at: "" });
  }
  const out = { at: new Date(now).toISOString(), ads: ads.length, linked, more: !!after, bad: bad.sort((a, b) => a.type.localeCompare(b.type)).slice(0, 50) };
  await D.setSetting(db, linksKey(account.account_id), JSON.stringify(out));
  return out;
}
export async function linksState(db, id) {
  try { const v = JSON.parse((await D.getSetting(db, linksKey(id))) || "null"); return v && Array.isArray(v.bad) ? v : null; } catch { return null; }
}
// 아침 메일용. 광고 번호가 없는 것은 여러 개라도 한 줄로
export function linkTodos(st, now = Date.now()) {
  if (!st || now - Date.parse(st.at) > FRESH) return [];
  const dead = st.bad.filter((x) => x.type === "dead"), tag = st.bad.some((x) => x.type === "tag");
  return [...dead.slice(0, 5).map((x) => `광고 '${x.name}' 을 누르면 없는 페이지(${x.at})가 나옵니다. 그동안 광고비가 버려지니 주소를 고치거나 광고를 꺼 주세요.`),
    ...(tag ? ["모집 홈페이지로 보내는 광고 중 URL 매개변수(광고 번호)가 없는 것이 있습니다. 어느 광고가 계약을 만들었는지 알 수 없습니다. 메타 광고 화면의 '광고 링크 점검'에서 확인해 주세요."] : [])];
}

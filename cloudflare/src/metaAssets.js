// 메타: 고객사 관리에 쓰는 세 가지 (화면은 metaAssetPages.js)
//   1) 새 상담 신청 알림   pages_manage_metadata   페이지의 신청 알림을 켜 두면 메타가 /hooks/meta 로 바로 알려 온다
//   2) 고객사 광고 계정    business_management     고객사가 비즈니스로 넘겨준 광고 계정을 읽어 온다 (읽기만)
//   3) 상품 목록 광고      catalog_management      상품 목록 → 상품 묶음 만들기 → 꺼진 상품 광고 캠페인
// 어느 것도 광고를 켜지 않는다. 신청자의 이름 · 연락처와 페이지 토큰은 저장하지도 기록하지도 않는다.
import * as D from "./db.js";
import { esc } from "./util.js";
import { text } from "./http.js";
import { timingSafeEqual } from "./crypto.js";
import { withStoredKeys } from "./keys.js";
import { graph, graphWith, hmacHex, hintOf, digits, missingKeys, pageList, recordCreated, META_BIZ_KEY } from "./metaAds.js";

const str = (v) => String(v ?? "").trim();
const ID = /^\d{5,25}$/;
const rowsOf = (j) => (Array.isArray(j && j.data) ? j.data : []);
const NO_TOKEN = "No Meta token. 메타 토큰이 없습니다.";
// 토큰에 권한이 빠졌을 때는 메타의 말보다 '무엇을 켜야 하는지'가 먼저다
export function permHint(e, perm) {
  const c = Number(e && e.code), m = str(e && e.message);
  if ([200, 10, 294].includes(c) || (c === 100 && /permission/i.test(m)) || (c === 3 && /capability/i.test(m)))
    return `Our access token does not have the ${perm} permission yet. 토큰을 만들 때 ${perm} 를 켜야 합니다.${m ? ` (Meta: ${m.slice(0, 160)})` : ""}`;
  return hintOf(e);
}

// ---------- 1) 새 상담 신청 알림 ----------
export const HOOK_PATH = "/hooks/meta";
const LEAD_KEEP_DAYS = 90, HOOK_MAX = 262144;
export const PAGE_NAMES_KEY = "meta_lead_pages";
// 메타가 주소를 확인할 때 대조하는 값. 앱 시크릿에서 만들어 내므로 따로 넣거나 적어 둘 것이 없다
export const verifyToken = async (secret) => (await hmacHex(str(secret), "urteam-leadgen-webhook")).slice(0, 40);
const appToken = (appId, secret) => `${appId}|${secret}`;
async function appIdOf(env, opts) {
  const d = (await graph(env, "POST", "debug_token", { method: "get", input_token: str(env.META_ACCESS_TOKEN) }, opts)).data;
  return digits(d && d.app_id);
}
const managedPages = async (env, opts) => pageList(await graph(env, "GET", "me/accounts", { fields: "id,name,access_token", limit: "50" }, opts));
const pageNames = async (db) => { try { return JSON.parse((await D.getSetting(db, PAGE_NAMES_KEY)) || "{}") || {}; } catch { return {}; } };

export async function alertsView(env, db, origin, opts = {}) {
  if (missingKeys(env).length) return { error: NO_TOKEN, pages: [], events: [] };
  const secret = str(env.META_APP_SECRET), callback = `${origin}${HOOK_PATH}`;
  const out = { secret: !!secret, callback, connected: false, pages: [], events: await recentLeads(db) };
  let appId = "";
  try { appId = await appIdOf(env, opts); } catch { appId = ""; }
  if (secret && appId) {
    try {
      const j = await graphWith({}, appToken(appId, secret), "GET", `${appId}/subscriptions`, {}, opts);
      const p = rowsOf(j).find((x) => x && x.object === "page");
      out.connected = !!(p && p.active !== false && str(p.callback_url) === callback && (p.fields || []).some((f) => str(f && f.name ? f.name : f) === "leadgen"));
      out.otherUrl = p && !out.connected ? str(p.callback_url).slice(0, 200) : "";
    } catch (e) { out.hookError = hintOf(e); }
  }
  let pages;
  try { pages = await managedPages(env, opts); } catch (e) { return { ...out, error: permHint(e, "pages_show_list") }; }
  out.pages = await Promise.all(pages.slice(0, 25).map(async (p) => {
    const r = { id: p.id, name: p.name, on: false };
    if (!p.token) return { ...r, error: "Meta did not return a Page token. 페이지 토큰을 받지 못했습니다." };
    try { r.on = (await pageFields(env, p, appId, opts)).includes("leadgen"); } catch (e) { r.error = permHint(e, "pages_manage_metadata"); }
    return r;
  }));
  return out;
}
async function pageFields(env, p, appId, opts) {
  const apps = rowsOf(await graphWith(env, p.token, "GET", `${p.id}/subscribed_apps`, { fields: "id,name,subscribed_fields" }, opts));
  const mine = apps.find((a) => str(a.id) === appId) || (!appId && apps.length === 1 ? apps[0] : null);
  return ((mine && mine.subscribed_fields) || []).map((f) => str(f && f.name ? f.name : f)).filter(Boolean);
}
// 앱 전체의 알림 받을 주소를 메타에 등록 (한 번만). 메타가 그 자리에서 GET /hooks/meta 로 확인하러 온다
export async function connectHook(env, origin, opts = {}) {
  if (missingKeys(env).length) return { error: NO_TOKEN };
  const secret = str(env.META_APP_SECRET);
  if (!secret) return { error: "Add the Meta app secret in Keys first. 키와 연결에 메타 앱 시크릿을 먼저 넣어 주세요." };
  if (!/^https:\/\//.test(origin)) return { error: "The callback URL must be https. https 주소에서만 연결할 수 있습니다." };
  try {
    const appId = await appIdOf(env, opts);
    if (!appId) return { error: "Meta did not return the app ID. 앱 번호를 읽지 못했습니다." };
    await graphWith({}, appToken(appId, secret), "POST", `${appId}/subscriptions`, { object: "page", callback_url: `${origin}${HOOK_PATH}`,
      fields: "leadgen", include_values: "true", verify_token: await verifyToken(secret) }, opts);
    return { ok: true };
  } catch (e) { return { error: hintOf(e) }; }
}
// 페이지 하나의 신청 알림 켜기 · 끄기. 같은 앱이 이미 받던 다른 알림은 그대로 둔다
export async function setPageAlerts(env, db, pageId, on, opts = {}) {
  if (missingKeys(env).length) return { error: NO_TOKEN };
  try {
    const p = (await managedPages(env, opts)).find((x) => x.id === digits(pageId));
    if (!p || !p.token) return { error: "That Page is not managed by our token. 우리 토큰이 관리하는 페이지가 아닙니다." };
    const now = await pageFields(env, p, await appIdOf(env, opts).catch(() => ""), opts);
    const want = on ? [...new Set([...now, "leadgen"])] : now.filter((f) => f !== "leadgen");
    const r = want.length ? await graphWith(env, p.token, "POST", `${p.id}/subscribed_apps`, { subscribed_fields: want.join(",") }, opts)
      : await graphWith(env, p.token, "DELETE", `${p.id}/subscribed_apps`, {}, opts);
    if (r.success === false) return { error: "Meta did not accept the change. 메타가 받아 주지 않았습니다." };
    if (on) await D.setSetting(db, PAGE_NAMES_KEY, JSON.stringify({ ...(await pageNames(db)), [p.id]: p.name }));
    return { ok: true, id: p.id, name: p.name };
  } catch (e) { return { error: permHint(e, "pages_manage_metadata") }; }
}
export async function recentLeads(db, limit = 20) {
  const names = await pageNames(db);
  return (await D.all(db, "SELECT * FROM meta_lead_events ORDER BY received_at DESC LIMIT ?", limit)).map((r) => ({ ...r, page: names[r.page_id] || "" }));
}

// 메타가 부르는 길. GET 은 주소 확인, POST 는 새 신청 소식
export async function leadHook({ env, db, url, request }, opts = {}) {
  const keys = await withStoredKeys(env, db, db).catch(() => env);
  const secret = str(keys.META_APP_SECRET);
  if (!secret) return text("not configured", 503);
  if (request.method === "GET") {
    const q = url.searchParams, ch = str(q.get("hub.challenge"));
    if (q.get("hub.mode") !== "subscribe" || !timingSafeEqual(str(q.get("hub.verify_token")), await verifyToken(secret)) || !/^[\w-]{1,200}$/.test(ch)) return text("denied", 403);
    return text(ch);
  }
  if (request.method !== "POST") return text("method", 405);
  if (Number(request.headers.get("content-length")) > HOOK_MAX) return text("too large", 413);
  const raw = await request.text();
  if (raw.length > HOOK_MAX) return text("too large", 413);
  if (!timingSafeEqual(str(request.headers.get("x-hub-signature-256")), `sha256=${await hmacHex(secret, raw)}`)) return text("denied", 403);
  let j = null;
  try { j = JSON.parse(raw); } catch { return text("bad json", 400); }
  const fresh = [];
  if (j && j.object === "page") for (const en of Array.isArray(j.entry) ? j.entry : []) for (const c of Array.isArray(en && en.changes) ? en.changes : []) {
    if (!c || c.field !== "leadgen" || !c.value) continue;
    const v = c.value, lead = str(v.leadgen_id), page = str(v.page_id || en.id), form = str(v.form_id);
    if (!ID.test(lead) || !ID.test(page)) continue;
    const at = Number(v.created_time) > 0 ? new Date(Number(v.created_time) * 1000).toISOString() : "";
    // 메타는 대답이 늦으면 같은 소식을 다시 보낸다. 처음 온 것만 알린다
    const r = await D.run(db, "INSERT INTO meta_lead_events (leadgen_id, page_id, form_id, created_at, received_at) VALUES (?,?,?,?,?) ON CONFLICT(leadgen_id) DO NOTHING",
      lead, page, ID.test(form) ? form : "", at, new Date().toISOString());
    if (r && r.meta && r.meta.changes) fresh.push({ lead, page, form: ID.test(form) ? form : "", at });
  }
  if (fresh.length) {
    await D.run(db, "DELETE FROM meta_lead_events WHERE received_at < ?", new Date(Date.now() - LEAD_KEEP_DAYS * 86400e3).toISOString()).catch(() => {});
    await alertLeads(keys, db, url.origin, fresh, opts).catch((e) => console.log("meta lead alert error", str((e && e.message) || e).slice(0, 200)));
  }
  return text("ok");
}
// 운영사에게 바로 메일. 신청자 정보는 싣지 않고, 콘솔에서 열어 보는 단추만 넣는다
async function alertLeads(env, db, origin, list, opts = {}) {
  const { mailShell, mailButton } = await import("./email.js"), { adsSender } = await import("./adsOutbox.js");
  const sender = opts.send || await adsSender(env, db, "", "lead");
  if (!sender) return;
  const names = await pageNames(db), ops = (await D.all(db, "SELECT email FROM users WHERE role='SUPERADMIN' AND email != ''")).map((u) => u.email).slice(0, 3);
  const groups = new Map();                                    // 한꺼번에 여러 건이 오면 신청서마다 한 통
  for (const x of list) { const k = `${x.page}:${x.form}`; groups.set(k, [...(groups.get(k) || []), x]); }
  for (const g of groups.values()) {
    const { page, form } = g[0], name = names[page] || `페이지 ${page}`;
    const link = `${origin}/super/meta/leads?page=${page}${form ? `&form=${form}` : ""}`;
    const html = mailShell("새 상담 신청이 들어왔습니다", `<p><b>${esc(name)}</b> 페이지의 상담 신청서로 새 신청 ${g.length}건이 들어왔습니다.</p>
      <p>신청자의 이름과 연락처는 메일에 싣지 않습니다. 아래에서 열어 보고 빨리 연락해 주세요.</p>${mailButton(link, "신청 내용 보기")}`, "유어팀 메타 광고", "유어팀 운영사 콘솔에서 보낸 메일입니다.");
    let ok = 0;
    for (const to of ops) { const r = await sender({ to, subject: `[상담 신청] ${name} 새 신청 ${g.length}건`, html }).catch(() => null); if (r && r.sent) ok++; }
    if (ok) for (const x of g) await D.run(db, "UPDATE meta_lead_events SET alerted=1 WHERE leadgen_id=?", x.lead);
  }
  await hurryMail(env, db, opts).catch(() => {});
}
// 메일은 편지함에 넣고 5분마다 내보낸다. 상담은 빠를수록 좋으니 이때만 바로 내보내기를 시작한다 (1분에 한 번까지)
async function hurryMail(env, db, opts = {}) {
  const { emailEnabled } = await import("./email.js");
  const token = str(env.GITHUB_ACTIONS_TOKEN), now = Date.now();
  if (emailEnabled(env) || !token || now - (Number(await D.getSetting(db, "meta_lead_kick")) || 0) < 60e3) return;
  await D.setSetting(db, "meta_lead_kick", String(now));
  await (await import("./adsKick.js")).dispatch(token, "naver-ads-mail.yml", {}, opts.fetchImpl);
}

// ---------- 2) 고객사가 넘겨준 광고 계정 ----------
const BIZ_MAX = 10;
const businesses = async (env, opts) => rowsOf(await graph(env, "GET", "me/businesses", { fields: "id,name", limit: "25" }, opts))
  .map((b) => ({ id: str(b.id), name: str(b.name).slice(0, 100) })).filter((b) => ID.test(b.id)).slice(0, BIZ_MAX);
export async function clientsView(env, opts = {}) {
  if (missingKeys(env).length) return { error: NO_TOKEN, businesses: [] };
  let list;
  try { list = await businesses(env, opts); } catch (e) { return { error: permHint(e, "business_management"), businesses: [] }; }
  const read = async (b, edge, access) => rowsOf(await graph(env, "GET", `${b.id}/${edge}`, { fields: "account_id,name,account_status,currency", limit: "100" }, opts))
    .map((a) => ({ id: digits(a.account_id || a.id), name: str(a.name).slice(0, 100), status: Number(a.account_status) || 0, currency: str(a.currency).slice(0, 5), access }))
    .filter((a) => ID.test(a.id));
  return { businesses: await Promise.all(list.map(async (b) => {
    try {
      const [client, owned] = await Promise.all([read(b, "client_ad_accounts", "client"), read(b, "owned_ad_accounts", "owned")]);
      return { ...b, accounts: [...client, ...owned] };
    } catch (e) { return { ...b, accounts: [], error: permHint(e, "business_management") }; }
  })) };
}
// 읽은 계정을 적어 두면 메타 광고 첫 화면의 '아직 추가하지 않은 광고 계정'에 함께 보인다
export async function saveBusiness(db, view, now = Date.now()) {
  const accounts = view.businesses.flatMap((b) => b.accounts.map((a) => ({ id: a.id, name: a.name.slice(0, 60), status: a.status, currency: a.currency, access: a.access, business: b.name.slice(0, 60) }))).slice(0, 200);
  await D.setSetting(db, META_BIZ_KEY, JSON.stringify({ at: new Date(now).toISOString(), accounts }));
  return accounts;
}
const BIZ_DAY = "meta_business_day";
export async function syncBusiness(env, now = Date.now(), opts = {}) {
  const db = env.DB, t = new Date(now + 9 * 3600e3), today = t.toISOString().slice(0, 10);
  if (t.getUTCHours() < 6) return { skipped: "early" };          // 새벽 6시 뒤 하루 한 번
  if ((await D.getSetting(db, BIZ_DAY)) === today) return { skipped: "done" };
  await D.setSetting(db, BIZ_DAY, today);
  const env2 = await withStoredKeys(env, db, db).catch(() => env);
  const v = await clientsView(env2, opts);
  if (v.error || v.businesses.some((b) => b.error)) return { skipped: "error" };      // 못 읽은 날은 지난 목록을 그대로 둠
  return { accounts: (await saveBusiness(db, v, now)).length };
}

// ---------- 3) 상품 목록 광고 ----------
const PRODUCT_MAX = 12;
export async function catalogView(env, { catalog = "" } = {}, opts = {}) {
  const out = { catalogs: [], catalog: null, sets: [], products: [] };
  if (missingKeys(env).length) return { ...out, error: NO_TOKEN };
  try {
    const list = await businesses(env, opts), seen = new Set();
    for (const [b, edge, access] of list.flatMap((x) => [[x, "client_product_catalogs", "client"], [x, "owned_product_catalogs", "owned"]]))
      for (const c of rowsOf(await graph(env, "GET", `${b.id}/${edge}`, { fields: "id,name,product_count,vertical", limit: "50" }, opts))) {
        const id = str(c.id);
        if (!ID.test(id) || seen.has(id)) continue;
        seen.add(id);
        out.catalogs.push({ id, name: str(c.name).slice(0, 100), count: Number(c.product_count) || 0, business: b.name, access });
      }
  } catch (e) { return { ...out, error: permHint(e, "catalog_management") }; }
  out.catalog = out.catalogs.find((c) => c.id === digits(catalog)) || (out.catalogs.length === 1 ? out.catalogs[0] : null);
  if (!out.catalog) return out;
  try {
    const [s, p] = await Promise.all([
      graph(env, "GET", `${out.catalog.id}/product_sets`, { fields: "id,name,product_count", limit: "50" }, opts),
      graph(env, "GET", `${out.catalog.id}/products`, { fields: "id,name,retailer_id,price,availability,image_url", limit: String(PRODUCT_MAX) }, opts)]);
    out.sets = rowsOf(s).map((x) => ({ id: str(x.id), name: str(x.name).slice(0, 100), count: Number(x.product_count) || 0 })).filter((x) => ID.test(x.id));
    out.products = rowsOf(p).map((x) => ({ id: str(x.id), name: str(x.name).slice(0, 150), sku: str(x.retailer_id).slice(0, 80), price: str(x.price).slice(0, 40),
      stock: str(x.availability).slice(0, 40), image: /^https:\/\//.test(str(x.image_url)) ? str(x.image_url) : "" }));
  } catch (e) { return { ...out, error: permHint(e, "catalog_management") }; }
  return out;
}
export const SET_FIELDS = { name: "Product name", brand: "Brand", product_type: "Product type", retailer_id: "Product ID" };
const line = (v) => str(v).replace(/\s+/g, " ");
export function setDraft(get) {
  const d = { catalog: digits(get("catalog")), name: line(get("name")), field: str(get("field")), word: line(get("word")) };
  if (!ID.test(d.catalog)) return { error: "Choose a catalog. 상품 목록을 골라 주세요." };
  if (!d.name || d.name.length > 100) return { error: "Enter a product set name (up to 100 characters). 상품 묶음 이름을 넣어 주세요." };
  if (!SET_FIELDS[d.field]) return { error: "Choose what to filter by. 고르는 기준을 정해 주세요." };
  if (!d.word || d.word.length > 100) return { error: "Enter the word to match (up to 100 characters). 찾을 말을 넣어 주세요." };
  return { value: d };
}
export async function createSet(env, d, opts = {}) {
  const v = await catalogView(env, { catalog: d.catalog }, opts);
  if (v.error) return { error: v.error };
  if (!v.catalog || v.catalog.id !== d.catalog) return { error: "That catalog is not available to our token. 우리 토큰이 볼 수 있는 상품 목록이 아닙니다." };
  try {
    const id = str((await graph(env, "POST", `${d.catalog}/product_sets`, { name: d.name, filter: JSON.stringify({ [d.field]: { i_contains: d.word } }) }, opts)).id);
    return ID.test(id) ? { ok: true, id, name: d.name } : { error: "Meta did not return a product set ID. 메타가 묶음 번호를 주지 않았습니다." };
  } catch (e) { return { error: permHint(e, "catalog_management") }; }
}
// 상품 목록을 쓰는 판매 캠페인. 언제나 꺼진 채, 예산 · 광고세트 · 광고 없이 만들어 돈이 나가지 않는다
export async function createCatalogCampaign(env, db, account, { catalog, name }, by, opts = {}) {
  const nm = line(name);
  if (!nm || nm.length > 100) return { error: "Enter a campaign name (up to 100 characters). 캠페인 이름을 넣어 주세요." };
  const v = await catalogView(env, { catalog }, opts);
  if (v.error) return { error: v.error };
  if (!v.catalog || v.catalog.id !== digits(catalog)) return { error: "That catalog is not available to our token. 우리 토큰이 볼 수 있는 상품 목록이 아닙니다." };
  let id;
  try {
    id = str((await graph(env, "POST", `act_${digits(account.account_id)}/campaigns`, { name: nm, objective: "OUTCOME_SALES", status: "PAUSED", special_ad_categories: "[]",
      is_adset_budget_sharing_enabled: "false", promoted_object: JSON.stringify({ product_catalog_id: v.catalog.id }) }, opts)).id);
  } catch (e) { return { error: hintOf(e) }; }
  if (!ID.test(id)) return { error: "Meta did not return a campaign ID. 메타가 캠페인 번호를 주지 않았습니다." };
  await recordCreated(db, { id, account: digits(account.account_id), name: nm, by });
  return { ok: true, id, name: nm };
}

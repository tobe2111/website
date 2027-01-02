// 유어팀 관리자(ur-team.com/admin)와 이 엔진을 잇는 창구. 관리자가 '오늘' · '광고 대행' · '홈페이지 제작' 화면을 자기 모습으로 그릴 자료를 JSON 으로 준다.
// 문턱: ur-team.com 서버가 만든 1분짜리 일회용 입장권(x-ur-ticket). 한 번에 로그인(adsSso)과 같은 확인을 거친다(ssoTicket). 브라우저 쿠키로는 열리지 않는다.
// 숫자는 새로 계산하지 않고 콘솔 화면이 쓰는 함수를 그대로 부른다.
import * as D from "./db.js";
import * as A from "./ads.js";
import * as G from "./googleAds.js";
import * as M from "./metaAds.js";
import { esc, callName, KAKAO_CHAT } from "./util.js";
import { kindById } from "./kinds.js";
import { ssoTicket } from "./adsPages.js";

const KEY = "admin_bridge_ads2", GROUP = "admin_bridge_group", RMAIL = "admin_bridge_month_mail", FRESH = 10 * 60000, DAY = 86400000;
const MEDIA = [["naver", "네이버"], ["google", "구글"], ["meta", "메타"]];
const mediaOf = (r) => MEDIA.filter(([k]) => r[k]).map((x) => x[1]);
const STAGE = { new: "신규", contacted: "연락함", meeting: "미팅", proposal: "제안" };
const J = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

// 관리자에서 넘어온 로그인(scope=ads)으로 되는 일. 광고 화면과 상담, 홈페이지 고객사 돌보기(신청 · 고객사 설정 · 충전 확인).
// 열쇠 · 가입과 결제 방식 · 비밀번호 바꾸기 · 고객사 지우기는 콘솔에 직접 로그인해야 한다.
const ADS_AREA = /^\/super\/(ads|channels|gads|meta|track|chat|powerlink)(\/|$)/;
// 자동 실행 연동 키를 새로 만드는 일도 직접 로그인해야 한다. 그 키로 고객들의 광고 키를 받아 갈 수 있기 때문 (2027-01-02)
export const scopeOk = (method, path) => (ADS_AREA.test(path) && !/^\/super\/ads\/sync-token(\/|$)/.test(path))
  || (method === "GET" && (/^\/super\/?$/.test(path) || path === "/super/find" || /^\/super\/org\/\d+$/.test(path)))
  || (method === "POST" && (path === "/super/prospect" || path === "/super/association" || path === "/super/association/clone" || /^\/super\/application\/\d+\/(stage|note|approve|reject)$/.test(path)
    || /^\/super\/credit\/\d+$/.test(path) || /^\/super\/association\/\d+\/(?!delete(\/|$))[a-z/-]+$/.test(path)));
// 로그인한 뒤 바로 열 화면 (그 밖의 주소는 네이버 광고로)
export const safeTo = (to) => { const p = String(to || "").split(/[?#]/)[0]; return /^\/super[\w/?#=&.-]*$/.test(String(to || "")) && !p.startsWith("/super/sso") && scopeOk("GET", p) ? String(to) : "/super/ads"; };

async function adsPart(db, fresh, now) {
  let c = null;
  try { c = JSON.parse((await D.getSetting(db, KEY)) || "null"); } catch {}
  // 고객이 늘거나 이름이 바뀌면 바로 새로 만듦. 예전엔 10분 동안 옛 목록이라, 콘솔에서 방금 넣은 고객이 '이미 있다'면서 목록에는 없었음 (12-31)
  const sig = JSON.stringify(await D.first(db, "SELECT COUNT(*) AS n, MAX(added_at) AS t, SUM(LENGTH(name)) AS l FROM ads_clients").catch(() => null));
  if (!fresh && c && now - Number(c.at) < FRESH && c.sig === sig && Array.isArray(c.rows)) return c;
  const C = await import("./channelsPage.js"), rows = await C.channelRows(db, now), counts = C.todoCounts(rows), home = C.homeSummary(rows);
  // 고객사 한 줄 = 그 고객이 쓰는 매체 모두. 아직 첫 분석 전이라 숫자가 없는 곳도 목록에 보인다 (추가했는데 안 보이면 두 번 추가하게 된다)
  const [clients, gA, mA, grp] = await Promise.all([A.listClients(db), G.listAccounts(db), M.listAccounts(db), groups(db)]);
  const list = rows.map((r) => ({ name: r.name, cost: r.cost, profit: r.profit, st: C.rowState(r), link: C.firstLink(r), ids: r.client ? { naver: String(r.client), google: r.linked.google, meta: r.linked.meta } : { [r.unlinked.kind]: r.unlinked.id }, cell: { naver: r.naver, google: r.google, meta: r.meta } }));
  const seen = { naver: new Set(), google: new Set(), meta: new Set() }, mark = (x) => { for (const k in x.ids) if (x.ids[k]) seen[k].add(x.ids[k]); return x; };
  list.forEach(mark);
  const wait = (name, ids, on) => list.push(mark({ name, cost: 0, profit: null, idle: true, st: ["ok", on ? "첫 분석을 기다려요" : "분석이 꺼져 있어요"], link: "", ids, cell: {}, off: !on }));
  const gHave = new Set(gA.map((a) => G.digits(a.customer_id))), mHave = new Set(mA.map((a) => String(a.account_id)));
  for (const c of clients) { const id = String(c.customer_id), g = G.digits(c.google_customer_id || ""), m = M.digits(c.meta_account_id || "");
    if (!seen.naver.has(id)) wait(c.name || c.naver_name || id, { naver: id, google: gHave.has(g) ? g : "", meta: mHave.has(m) ? m : "" }, A.isManaged(c)); }
  for (const a of gA) if (!seen.google.has(G.digits(a.customer_id))) wait(a.name || G.dashed(a.customer_id), { google: G.digits(a.customer_id) }, !!a.managed);
  for (const a of mA) if (!seen.meta.has(String(a.account_id))) wait(a.name || `act_${a.account_id}`, { meta: String(a.account_id) }, !!a.managed);
  const order = { bad: 0, warn: 1, ok: 2 }, worst = (a, b) => (a.idle ? b.st : b.idle ? a.st : order[b.st[0]] < order[a.st[0]] ? b.st : a.st);
  // 네이버 없이 구글과 메타만 하는 고객: 관리자에서 한 고객으로 묶어 둔 두 계정을 한 줄로
  for (const x of [...list]) { const g = x.ids.meta && !x.ids.naver && !x.ids.google && grp[x.ids.meta], y = g && list.find((z) => z.ids.google === g && !z.ids.naver && !z.ids.meta);
    if (!y) continue; y.ids.meta = x.ids.meta; y.cell.meta = x.cell.meta; y.st = worst(y, x); y.cost += x.cost; y.profit = y.profit == null || x.profit == null ? null : y.profit + x.profit; y.link = y.link || x.link; y.idle = y.idle && x.idle; list.splice(list.indexOf(x), 1); }
  const HREF = { naver: (id) => `/super/ads#c-${id}`, google: (id) => `/super/gads#g-${id}`, meta: (id) => `/super/meta#m-${id}` };
  const med = (x, k) => { const c = x.cell[k], id = x.ids[k]; if (!id && !c) return null; const [tone, why] = c ? cellState(c) : ["", x.off ? "분석이 꺼져 있어요" : "첫 분석을 기다려요"];
    return { id: id || "", cost: c ? Math.round(c.cost) : 0, tone, why, link: id ? HREF[k](id) : c.link }; };
  const out = { at: now, sig, n: list.length, cost: home.cost, profit: home.profit, profitN: home.profitN, look: home.look, stop: counts[0], worse: counts[1], pend: counts[2], loss: counts[3],
    rows: list.map((x) => { const m = Object.fromEntries(MEDIA.map(([k]) => [k, med(x, k)])), q = new URLSearchParams(Object.entries({ naver: x.ids.naver, gads: x.ids.google, meta: x.ids.meta }).filter(([, v]) => v)), id = x.ids.naver ? `n${x.ids.naver}` : x.ids.google ? `g${x.ids.google}` : `m${x.ids.meta}`;
      return { key: id, name: x.name, media: mediaOf(m), m, track: `/super/track?${q}`, cost: Math.round(x.cost), profit: x.profit == null ? null : Math.round(x.profit), tone: x.st[0], why: x.st[1], idle: !!x.idle, link: x.link || (MEDIA.map(([k]) => m[k]).find(Boolean) || {}).link || "" }; })
      .sort((a, b) => order[a.tone] - order[b.tone] || a.idle - b.idle || b.cost - a.cost) };
  await D.setSetting(db, KEY, JSON.stringify(out)).catch(() => {});
  return out;
}

const groups = async (db) => { try { const v = JSON.parse((await D.getSetting(db, GROUP)) || "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; } };
// 매체 한 칸의 지금 상태 한마디 (channelsPage rowState 와 같은 순서)
function cellState(c) {
  if (c.alert && c.alert.type === "stopped") return ["bad", c.alert.days > 1 ? `${c.alert.days}일째 멈춤` : "광고 멈춤"];
  if (c.worse) return ["bad", `바꾼 뒤 나빠진 것 ${c.worse}건`];
  if (c.alert) return ["warn", "충전금이 곧 떨어져요"];
  if (c.pending) return ["warn", `승인할 제안 ${c.pending}건`];
  if (c.resting) return ["", "쉬는 중"];
  if (c.why === "마진 확인 전" && c.cost > 0) return ["warn", "마진율을 넣어 주세요"];
  return c.cost ? ["ok", "광고하는 중"] : ["", "최근 쓴 광고비 없음"];
}
// 추가 창에서 고를 계정: 유어팀 구글 관리자 계정 · 메타 비즈니스로 이미 보이는데 아직 등록하지 않은 곳
async function pickPart(db) {
  const [ga, ma] = await Promise.all([G.listAccounts(db), M.listAccounts(db)]), F = await import("./adsFound.js");
  const [g, m] = await Promise.all([F.googleFound(db, ga).then((l) => F.splitFound(db, "g", l)), M.foundAccounts(db, new Set(ma.map((a) => a.account_id))).then((l) => F.splitFound(db, "m", l))]);
  const cut = (l) => l.slice(0, 200).map((a) => ({ id: String(a.id), name: String(a.name || ""), on: a.active === true }));
  return { google: cut(g.found), meta: cut(m.found) };
}
// 고객사 추가 · 매체 더하기를 한 번에. 매체마다 콘솔의 추가 함수를 그대로 부르고, 같은 고객으로 묶는다. to = 이미 있는 고객(n번호 · g번호 · m번호)
async function addClient(ctx, b, origin) {
  const db = ctx.db, S = (v) => String(v ?? "").trim(), num = (v) => S(v).replace(/^act_/i, "").replace(/[\s-]/g, ""), to = S(b.to);
  const name = S(b.name).slice(0, 60), email = S(b.email).toLowerCase(), nv = b.naver || {}, add = { naver: num(nv.id), google: num(b.google), meta: num(b.meta) };
  // 넣기 전에 모두 살펴본다. 하나라도 틀리면 아무것도 추가하지 않는다
  if (!add.naver && !add.google && !add.meta) return { error: "광고 매체를 하나 이상 골라 주세요." };
  if (!to && !name) return { error: "고객사 이름을 적어 주세요." };
  if (add.naver && !/^\d{3,20}$/.test(add.naver)) return { error: "네이버 광고 계정 번호는 숫자로 적어 주세요." };
  if (add.google && !/^\d{10}$/.test(add.google)) return { error: "구글 광고 고객 번호는 숫자 10자리예요." };
  if (add.meta && !/^\d{5,20}$/.test(add.meta)) return { error: "메타 광고 계정 번호를 숫자로 적어 주세요." };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "메일 주소를 확인해 주세요." };
  const [clients, ga, ma, pick, grp] = await Promise.all([A.listClients(db), G.listAccounts(db), M.listAccounts(db), pickPart(db), groups(db)]);
  const me = { naver: "", google: "", meta: "" };
  if (to) { const id = to.slice(1), k = { n: "naver", g: "google", m: "meta" }[to[0]]; me[k] = id;
    if (k === "naver") { const c = clients.find((x) => String(x.customer_id) === id); if (!c) return { error: "고객사를 찾지 못했습니다." }; me.google = G.digits(c.google_customer_id || ""); me.meta = M.digits(c.meta_account_id || ""); }
    else if (k === "google") me.meta = Object.keys(grp).find((m) => grp[m] === id) || ""; }
  const label = Object.fromEntries(MEDIA);
  for (const [k] of MEDIA) if (add[k] && me[k] && me[k] !== add[k]) return { error: `이 고객사에는 이미 ${label[k]} 계정이 연결되어 있어요.` };
  const have = { naver: clients.some((c) => String(c.customer_id) === add.naver), google: ga.some((a) => G.digits(a.customer_id) === add.google), meta: ma.some((a) => String(a.account_id) === add.meta) };
  // 다른 고객사가 쓰는 계정을 조용히 가져오지 않는다
  for (const c of clients) if (String(c.customer_id) !== (me.naver || add.naver)) for (const [k, v] of [["google", G.digits(c.google_customer_id || "")], ["meta", M.digits(c.meta_account_id || "")]]) if (add[k] && v === add[k]) return { error: `${label[k]} 계정이 이미 '${c.name || c.naver_name}' 고객사에 연결되어 있어요.` };
  // 어떤 이름으로 있는지 알려 준다 (네이버 아이디로 저절로 들어온 고객은 가게 이름으로 찾으면 안 나온다)
  if (add.naver && have.naver && !to) { const c = clients.find((x) => String(x.customer_id) === add.naver) || {}, was = c.name || c.naver_name || add.naver;
    return { error: `이미 등록된 네이버 계정이에요. 고객사 목록에 '${was}' 이름으로 있어요.${name && name !== was ? ` 같은 곳이면 그 고객의 설정에서 표시 이름을 '${name}'(으)로 바꿔 주세요. 다른 곳이면 광고 계정 번호를 다시 확인해 주세요.` : ""}` }; }
  if (add.meta && grp[add.meta] && grp[add.meta] !== (me.google || add.google)) return { error: "메타 계정이 이미 다른 고객사에 연결되어 있어요." };
  const all = [...clients.map((c) => c.name), ...ga.map((a) => a.name), ...ma.map((a) => a.name)], nm = name || S((clients.find((c) => String(c.customer_id) === me.naver) || ga.find((a) => G.digits(a.customer_id) === me.google) || ma.find((a) => String(a.account_id) === me.meta) || {}).name);
  if (!to && all.some((x) => S(x).replace(/\s/g, "") === nm.replace(/\s/g, ""))) return { error: `'${nm}' 고객사가 이미 있어요. 목록에서 열어 '연결하기'로 매체를 더해 주세요.` };
  const notes = [], say = (k, ok, text) => notes.push({ media: label[k], ok, text });
  if (add.naver && have.naver && !S(nv.key)) say("naver", true, "이미 등록된 계정을 이 고객사에 연결했어요.");
  else if (add.naver) {
    const key = S(nv.key), e = await form(ctx, (await import("./ads.js")).superAdsAdd, { customer_id: add.naver, name: have.naver ? "" : nm, naver_api_key: key, naver_secret: S(nv.secret) });
    if (e) return e;
    if (email) await D.run(db, "UPDATE ads_clients SET email=? WHERE customer_id=? AND email=''", email, add.naver);
    const c = await A.getClient(db, add.naver);
    const open = !(c && c.naver_creds) && await A.agencyOpens(ctx.env, add.naver);
    say("naver", true, open ? "추가했어요. 유어팀 연결로 열리는 계정이라 고객 키가 없어도 돼요. 잠시 뒤 첫 분석이 시작돼요." : key ? "추가하고 키도 확인했어요. 잠시 뒤 첫 분석이 시작돼요." : "추가했어요. 네이버는 고객이 만든 키를 넣어야 분석이 시작돼요."); if (!key && !open && c && c.token) notes[notes.length - 1].ask = `[유어팀] ${callName(nm)}, 네이버 광고 분석을 시작하려면 아래 주소의 '설정'에서 네이버 광고 키를 넣어 주세요. 넣는 방법도 적혀 있습니다.\n${origin}/ads/r/${c.token}`;
  }
  if (add.google && !have.google) {
    const r = await run(ctx, (await import("./gadsPages.js")).superGadsAdd, { customer_id: add.google, name: nm, report_email: email });
    const ok = !!(await G.getAccount(db, add.google)); say("google", ok && !r.err, ok ? r.msg.replace(/^추가했습니다\.\s*/, "추가했어요. ") : r.msg); if (!ok) add.google = "";
  } else if (add.google) say("google", true, "이미 분석하던 계정을 이 고객사에 연결했어요.");
  if (add.meta && !have.meta) {
    const e = await form(ctx, (await import("./metaPages.js")).superMetaSave, { account_id: add.meta, name: nm, vat: "1", managed: "1", report_email: email });
    say("meta", !e, e ? e.error : pick.meta.some((a) => a.id === add.meta) ? "추가했어요. 다음 아침부터 분석해요." : "추가했어요. 고객이 이 광고 계정을 유어팀 비즈니스에 공유해야 분석이 시작돼요."); if (e) add.meta = "";
  } else if (add.meta) say("meta", true, "이미 분석하던 계정을 이 고객사에 연결했어요.");
  for (const k of ["naver", "google", "meta"]) me[k] = me[k] || add[k];
  if (me.naver) { const link = (await import("./channelsPage.js")).superChannelsLink; for (const k of ["google", "meta"]) if (me[k]) await form(ctx, link, { kind: k, id: me[k], client: me.naver }); }
  else if (me.google && me.meta) { grp[me.meta] = me.google; await D.setSetting(db, GROUP, JSON.stringify(grp)); }
  await audit(ctx, "ads.client_add", `${nm}: ${notes.map((x) => x.media).join(", ")}`);
  return { ok: true, key: me.naver ? `n${me.naver}` : me.google ? `g${me.google}` : `m${me.meta}`, notes };
}

async function monthPart(db, origin, now) {
  const [{ monthRows, monthText }, { shareState }] = await Promise.all([import("./monthBox.js"), import("./mediaShare.js")]);
  const clients = (await A.listClients(db)).slice(0, 300);
  const [m, st, to] = await Promise.all([monthRows(db, clients, now), shareState(db), monthMail(db)]);
  const rows = await Promise.all(m.rows.map(async (r) => {
    const kinds = MEDIA.filter(([k]) => r[k]).map((x) => x[0]), open = r.token || r.share;
    const urls = r.token ? kinds.map((k) => `${origin}/ads/r/${r.token}/m/${m.ym}${k === "naver" ? "" : `/${k}`}`) : r.share ? [`${origin}/ads/v/${r.share}/m/${m.ym}`] : [];
    const s = st.seen[r.key];
    return { key: r.key, name: r.name, media: mediaOf(r), sent: r.sent, urls, view: open ? "" : r.google ? `/super/gads/${r.google}/month/${m.ym}` : `/super/meta/${r.meta}/month/${m.ym}`,
      canShare: !r.token && !r.share, text: monthText(r, m.ym, origin), to: to[r.key] ? A.mailList({ email: to[r.key] }) : await mailTo(db, r.key), ...(r.share ? { seen: s && s.n ? { n: Number(s.n) || 0, at: s.at } : null } : {}) };
  }));
  return { ym: m.ym, rows, rested: m.rested || [], missing: (m.missing || []).map((x) => ({ name: x.name, media: (MEDIA.find(([k]) => k === x.k) || [])[1] || "" })) };
}
// 관리자의 보고서 줄에서 넣은 '월 보고서 받는 메일'. 콘솔의 메일 칸(매주 · 매일 저절로 나가는 메일)과 따로 두어, 여기에 넣어도 다른 메일은 나가지 않는다
const monthMail = async (db) => { try { const v = JSON.parse((await D.getSetting(db, RMAIL)) || "{}"); return v && typeof v === "object" ? v : {}; } catch { return {}; } };
async function saveMonthMail(ctx, key, raw) {
  const L = [...new Set(String(raw || "").toLowerCase().split(/[;,\s]+/).filter(Boolean))];
  if (L.length > 5 || L.some((x) => x.length > 120 || !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(x))) return { error: "메일 주소를 확인해 주세요." };
  const v = await monthMail(ctx.db); if (L.length) v[key] = L.join(", "); else delete v[key];
  await D.setSetting(ctx.db, RMAIL, JSON.stringify(v)); await audit(ctx, "ads.month_mail_to", `${key} ${L.length}곳`); return null;
}
// 이 고객이 메일을 받는 주소 (콘솔에 등록된 것)
async function mailTo(db, key) {
  const id = key.slice(1), a = key[0] === "n" ? await A.getClient(db, id) : await (key[0] === "g" ? G : M).getAccount(db, id);
  return a ? A.mailList({ email: key[0] === "n" ? a.email : a.report_email }) : [];
}

async function sitePart(db, now) {
  const [apps, orgs, act, credits, usage] = await Promise.all([D.listApplications(db, "pending"), D.listAllAssociations(db), D.lastActivityByAssociation(db).catch(() => []), D.listPendingCreditOrders(db).catch(() => []), D.platformMessageUsage(db).catch(() => null)]);
  const last = new Map(act.map((r) => [r.aid, r.last_at])), bal = usage && new Map(usage.map((u) => [u.id, u.balance || 0])), ms = (s) => Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(String(s || "")) ? s : String(s || "").replace(" ", "T") + "Z");
  const today = new Date(now + 9 * 3600e3).toISOString().slice(0, 10);
  return { credits: credits.length,
    apps: apps.map((a) => ({ id: a.id, name: a.assoc_name, who: a.contact_name || "", stage: STAGE[a.stage] || STAGE.new, isNew: (a.stage || "new") === "new", next: a.next_action_at || "", due: !!a.next_action_at && a.next_action_at <= today, direct: a.source === "direct", at: ms(a.created_at) || 0 })),
    orgs: orgs.map((a) => { const t = [ms(last.get(a.id)), ms(a.created_at)].filter(Number.isFinite), days = t.length ? Math.max(0, Math.floor((now - Math.max(...t)) / DAY)) : null;
      return { id: a.id, name: a.name, kind: kindById(a.kind).label, active: !!a.active, days, noMoney: !!(bal && a.active && !(bal.get(a.id) > 0)) }; })
      .sort((x, y) => Number(y.active) - Number(x.active) || (x.days ?? 1e9) - (y.days ?? 1e9)) };
}

// 지난달 보고서를 고객 메일로. 고객이 로그인 없이 여는 주소가 있고 받는 메일이 등록된 곳만
async function mailMonth(ctx, key, origin) {
  const m = await monthPart(ctx.db, origin, Date.now()), r = m.rows.find((x) => x.key === key);
  if (!r) return { error: "보낼 보고서를 찾지 못했습니다." };
  if (!r.urls.length) return { error: "고객이 여는 주소가 아직 없습니다. '고객 주소 만들기'를 먼저 눌러 주세요." };
  if (!r.to.length) return { error: "받는 메일을 먼저 넣어 주세요." };
  const { adsSender } = await import("./adsOutbox.js"), { mailShell } = await import("./email.js"), send = await adsSender(ctx.env, ctx.db, key.slice(1), "month");
  if (!send) return { error: "메일을 보낼 수 있는 설정이 없습니다. '문구 복사'로 카카오톡에 보내 주세요." };
  const mo = Number(m.ym.slice(5)), who = r.text.split("] ")[1].split(",")[0];
  const link = (u, i) => `<p style="margin:14px 0"><a href="${esc(u)}" style="display:inline-block;background:#1f5fe0;color:#fff;text-decoration:none;font-weight:700;padding:12px 22px;border-radius:10px">${r.urls.length > 1 ? `${esc(r.media[i])} ` : ""}${mo}월 보고서 보기</a></p>`;
  const html = mailShell(`${mo}월 광고 보고서가 나왔습니다`, `<p>${esc(who)}, 한 달 동안의 광고비와 성과, 다음 달에 먼저 할 일을 정리했습니다. 로그인 없이 바로 열립니다.</p>${r.urls.map(link).join("")}
    <p>궁금한 점은 <a href="${esc(KAKAO_CHAT)}">카카오톡</a>으로 편하게 물어봐 주세요.</p>`, "유어팀 광고 리포트", "광고 관리를 맡겨 주신 고객께 보내는 보고서입니다.");
  let ok = 0;
  for (const to of r.to) { const x = await send({ to, subject: `[유어팀 광고 리포트] ${who.replace(/[\r\n]+/g, " ")}, ${mo}월 광고 보고서`, html }).catch(() => null); if (x && x.sent) ok++; }
  if (!ok) return { error: "메일을 보내지 못했습니다. '문구 복사'로 카카오톡에 보내 주세요." };
  const e = await form(ctx, (await import("./monthBox.js")).superMonthSent, { ym: m.ym, key });
  await audit(ctx, "ads.month_mail", `${key} ${m.ym} ${ok}곳`);
  return e || { ok: true, n: ok };
}
const audit = (ctx, action, detail) => D.logAudit(ctx.db, { associationId: null, userId: null, actorName: "유어팀 관리자", action, detail }).catch(() => {});
// 콘솔의 폼 처리 함수를 그대로 부른다. 잘못되면 {error}, 잘되면 null
async function form(ctx, fn, vals) { const r = await run(ctx, fn, vals); return r.err ? { error: r.msg || "처리하지 못했습니다." } : null; }
async function run(ctx, fn, vals) {
  const r = await fn({ ...ctx, form: new URLSearchParams(vals), request: new Request(ctx.url, { headers: { origin: ctx.url.origin } }) });
  const q = new URL(r.headers.get("location") || "/", ctx.url).searchParams;
  return { err: !!q.get("err"), msg: q.get("msg") || "" };
}

// 상담창에 답할 글. ur-team.com 상담 신청서로 들어온 문의는 관리자 문의함에 이미 있으니 세지 않는다 (같은 손님이 할 일에 두 번 나오지 않게).
// 신청서를 낸 뒤 상담창에서 더 물었으면(손님 글이 둘 이상) 센다.
async function chatOpen(db) {
  const r = await D.first(db, `SELECT COUNT(*) AS n FROM chat_threads t WHERE status='open' AND NOT (
    (SELECT COUNT(*) FROM chat_messages m WHERE m.thread_id=t.id AND m.role='user') = 1
    AND EXISTS (SELECT 1 FROM chat_messages m WHERE m.thread_id=t.id AND m.role='user' AND m.extra LIKE '%"source":"contact"%'))`);
  return { open: Number(r && r.n) || 0 };
}
export async function handleBridge(ctx) {
  const { db, request, url } = ctx, why = await ssoTicket(db, request.headers.get("x-ur-ticket") || "");
  if (why) return J({ error: "ticket" }, 403);
  // 고객에게 나갈 주소의 머리: 관리자 서버가 알려 준 우리 도메인 (입장권을 가진 요청만 여기까지 온다)
  const said = request.headers.get("x-ur-origin") || "", { publicOrigin } = await import("./adsPages.js"), origin = /^https:\/\/[a-z]+\.ur-team\.com$/.test(said) ? said : await publicOrigin(ctx);
  if (request.method === "POST") {
    const b = await request.json().catch(() => ({})), key = String(b.key || ""), ym = String(b.ym || "");
    if (b.op === "add") { const r = await addClient({ ...ctx, user: ctx.user || { name: "유어팀 관리자" } }, b, origin); if (r.error) return J({ error: r.error }, 400); return J({ ...r, ads: await adsPart(db, true, Date.now()) }); }
    if (!/^[ngm]\d{1,20}$/.test(key)) return J({ error: "어느 고객인지 알 수 없습니다." }, 400);
    let e = null;
    if (b.op === "sent") e = await form(ctx, (await import("./monthBox.js")).superMonthSent, { ym, key, ...(b.undo ? { undo: "1" } : {}) });
    else if (b.op === "share") e = await form(ctx, (await import("./mediaShare.js")).superShare, { key });
    else if (b.op === "to") e = await saveMonthMail(ctx, key, b.to);
    else if (b.op === "mail") e = await mailMonth(ctx, key, origin);
    else return J({ error: "op" }, 400);
    if (e && e.error) return J(e, 400);
    return J({ ok: true, months: await monthPart(db, origin, Date.now()) });
  }
  if (request.method !== "GET") return J({ error: "method" }, 405);
  // 한 묶음이 실패해도 나머지는 보인다. 실패한 묶음은 null 로 두어 화면이 '불러오지 못했다'고 말하게 한다
  const now = Date.now(), soft = (p) => p.catch((e) => { console.error("bridge", e && e.message); return null; });
  if (url.searchParams.get("part") === "pick") return J({ ok: true, ...(await pickPart(db)) });
  const [ads, months, site, chat] = await Promise.all([soft(adsPart(db, url.searchParams.get("fresh") === "1", now)), soft(monthPart(db, origin, now)), soft(sitePart(db, now)), soft(chatOpen(db))]);
  return J({ ok: true, at: now, ads, months, site, chat });
}


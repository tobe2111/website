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

const KEY = "admin_bridge_ads", FRESH = 10 * 60000, DAY = 86400000;
const MEDIA = [["naver", "네이버"], ["google", "구글"], ["meta", "메타"]];
const mediaOf = (r) => MEDIA.filter(([k]) => r[k]).map((x) => x[1]);
const STAGE = { new: "신규", contacted: "연락함", meeting: "미팅", proposal: "제안" };
const J = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });

// 관리자에서 넘어온 로그인(scope=ads)으로 되는 일. 광고 화면과 상담, 홈페이지 고객사 돌보기(신청 · 고객사 설정 · 충전 확인).
// 열쇠 · 가입과 결제 방식 · 비밀번호 바꾸기 · 고객사 지우기는 콘솔에 직접 로그인해야 한다.
const ADS_AREA = /^\/super\/(ads|channels|gads|meta|track|chat|powerlink)(\/|$)/;
export const scopeOk = (method, path) => ADS_AREA.test(path)
  || (method === "GET" && (/^\/super\/?$/.test(path) || path === "/super/find" || /^\/super\/org\/\d+$/.test(path)))
  || (method === "POST" && (path === "/super/prospect" || path === "/super/association" || path === "/super/association/clone" || /^\/super\/application\/\d+\/(stage|note|approve|reject)$/.test(path)
    || /^\/super\/credit\/\d+$/.test(path) || /^\/super\/association\/\d+\/(?!delete(\/|$))[a-z/-]+$/.test(path)));
// 로그인한 뒤 바로 열 화면 (그 밖의 주소는 네이버 광고로)
export const safeTo = (to) => { const p = String(to || "").split(/[?#]/)[0]; return /^\/super[\w/?#=&.-]*$/.test(String(to || "")) && !p.startsWith("/super/sso") && scopeOk("GET", p) ? String(to) : "/super/ads"; };

async function adsPart(db, fresh, now) {
  let c = null;
  try { c = JSON.parse((await D.getSetting(db, KEY)) || "null"); } catch {}
  if (!fresh && c && now - Number(c.at) < FRESH && Array.isArray(c.rows)) return c;
  const C = await import("./channelsPage.js"), rows = await C.channelRows(db, now), counts = C.todoCounts(rows), home = C.homeSummary(rows);
  const order = { bad: 0, warn: 1, ok: 2 };
  const out = { at: now, n: rows.length, cost: home.cost, profit: home.profit, profitN: home.profitN, look: home.look, stop: counts[0], worse: counts[1], pend: counts[2], loss: counts[3],
    rows: rows.map((r) => { const [tone, why] = C.rowState(r); return { key: r.client ? `n${r.client}` : r.unlinked ? r.unlinked.kind[0] + r.unlinked.id : "", name: r.name, media: mediaOf(r), cost: Math.round(r.cost), profit: r.profit == null ? null : Math.round(r.profit), tone, why, link: C.firstLink(r) }; })
      .sort((a, b) => order[a.tone] - order[b.tone] || b.cost - a.cost) };
  await D.setSetting(db, KEY, JSON.stringify(out)).catch(() => {});
  return out;
}

async function monthPart(db, origin, now) {
  const [{ monthRows, monthText }, { shareState }] = await Promise.all([import("./monthBox.js"), import("./mediaShare.js")]);
  const clients = (await A.listClients(db)).slice(0, 300);
  const [m, st] = await Promise.all([monthRows(db, clients, now), shareState(db)]);
  const rows = await Promise.all(m.rows.map(async (r) => {
    const kinds = MEDIA.filter(([k]) => r[k]).map((x) => x[0]), open = r.token || r.share;
    const urls = r.token ? kinds.map((k) => `${origin}/ads/r/${r.token}/m/${m.ym}${k === "naver" ? "" : `/${k}`}`) : r.share ? [`${origin}/ads/v/${r.share}/m/${m.ym}`] : [];
    const s = st.seen[r.key];
    return { key: r.key, name: r.name, media: mediaOf(r), sent: r.sent, urls, view: open ? "" : r.google ? `/super/gads/${r.google}/month/${m.ym}` : `/super/meta/${r.meta}/month/${m.ym}`,
      canShare: !r.token && !r.share, text: monthText(r, m.ym, origin), to: await mailTo(db, r.key), ...(r.share ? { seen: s && s.n ? { n: Number(s.n) || 0, at: s.at } : null } : {}) };
  }));
  return { ym: m.ym, rows, rested: m.rested || [], missing: (m.missing || []).map((x) => ({ name: x.name, media: (MEDIA.find(([k]) => k === x.k) || [])[1] || "" })) };
}
// 이 고객이 메일을 받는 주소 (콘솔에 등록된 것만)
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
  if (!r.to.length) return { error: "이 고객의 받는 메일이 콘솔에 등록되어 있지 않습니다." };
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
async function form(ctx, fn, vals) {
  const r = await fn({ ...ctx, form: new URLSearchParams(vals), request: new Request(ctx.url, { headers: { origin: ctx.url.origin } }) });
  const q = new URL(r.headers.get("location") || "/", ctx.url).searchParams;
  return q.get("err") ? { error: q.get("msg") || "처리하지 못했습니다." } : null;
}

export async function handleBridge(ctx) {
  const { db, request, url } = ctx, why = await ssoTicket(db, request.headers.get("x-ur-ticket") || "");
  if (why) return J({ error: "ticket" }, 403);
  // 고객에게 나갈 주소의 머리: 관리자 서버가 알려 준 우리 도메인 (입장권을 가진 요청만 여기까지 온다)
  const said = request.headers.get("x-ur-origin") || "", { publicOrigin } = await import("./adsPages.js"), origin = /^https:\/\/[a-z]+\.ur-team\.com$/.test(said) ? said : await publicOrigin(ctx);
  if (request.method === "POST") {
    const b = await request.json().catch(() => ({})), key = String(b.key || ""), ym = String(b.ym || "");
    if (!/^[ngm]\d{1,20}$/.test(key)) return J({ error: "어느 고객인지 알 수 없습니다." }, 400);
    let e = null;
    if (b.op === "sent") e = await form(ctx, (await import("./monthBox.js")).superMonthSent, { ym, key, ...(b.undo ? { undo: "1" } : {}) });
    else if (b.op === "share") e = await form(ctx, (await import("./mediaShare.js")).superShare, { key });
    else if (b.op === "mail") e = await mailMonth(ctx, key, origin);
    else return J({ error: "op" }, 400);
    if (e && e.error) return J(e, 400);
    return J({ ok: true, months: await monthPart(db, origin, Date.now()) });
  }
  if (request.method !== "GET") return J({ error: "method" }, 405);
  // 한 묶음이 실패해도 나머지는 보인다. 실패한 묶음은 null 로 두어 화면이 '불러오지 못했다'고 말하게 한다
  const now = Date.now(), soft = (p) => p.catch((e) => { console.error("bridge", e && e.message); return null; });
  const [ads, months, site, chat] = await Promise.all([soft(adsPart(db, url.searchParams.get("fresh") === "1", now)), soft(monthPart(db, origin, now)), soft(sitePart(db, now)), soft(import("./chat.js").then((c) => c.counts(db)))]);
  return J({ ok: true, at: now, ads, months, site, chat: chat && { open: chat.open } });
}


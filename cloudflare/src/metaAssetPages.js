// 운영사 콘솔 → 메타 광고 → 신청 알림 · 고객사 광고 계정 · 상품 목록 광고 (하는 일은 metaAssets.js)
// 메타 앱 검수자가 영상으로 보는 화면이라 제목과 단추는 영어, 바로 옆에 한국어 한 줄.
import { esc, kstStamp } from "./util.js";
import { layout, assetUrl, flash } from "./render.js";
import { html, back } from "./http.js";
import * as D from "./db.js";
import * as M from "./metaAds.js";
import * as A from "./metaAssets.js";
import { side } from "./gadsPages.js";
import { withStoredKeys } from "./keys.js";

const HERE = "/super/meta";
const envOf = (ctx) => withStoredKeys(ctx.env, ctx.db, ctx.db);
const opts = (ctx) => ({ fetchImpl: ctx.fetchImpl });
const audit = (ctx, action, detail) => D.logAudit(ctx.db, { associationId: null, userId: ctx.user.id, actorName: ctx.user.name, action, detail }).catch(() => {});
const hidden = (ctx) => `<input type="hidden" name="_csrf" value="${esc(ctx.csrf)}" />`;
const stamp = (iso) => (iso ? kstStamp(iso, { year: false }) : "-");
const bad = (r) => (r.error ? `<p class="empty">${esc(r.error)}</p>` : "");
const freshOf = (ctx) => String(ctx.query.get("new") || "");
const NEW = ' <span class="badge badge-ok">New</span>', HL = ' style="background:#eef7ee"';
const table = (heads, rows, none) => (rows ? `<div class="table-scroll"><table class="ads-table ads-stack"><thead><tr>${heads.map((h, i) => `<th${i ? "" : ' class="ads-l"'}>${h}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div>` : `<p class="empty">${none}</p>`);
const TABS = [["alerts", "Lead alerts"], ["clients", "Client ad accounts"], ["catalog", "Catalog ads"]];

function page(ctx, on, title, sub, body) {
  const tabs = TABS.map(([k, t]) => `<a class="btn ${k === on ? "btn-primary" : "btn-ghost"} btn-sm" href="${HERE}/${k}"${k === on ? ' aria-current="page"' : ""}>${t}</a>`).join(" ");
  return html(layout({ title: `Meta Ads · ${title}`, console: "super", user: ctx.user, csrf: ctx.csrf, head: `<link rel="stylesheet" href="${assetUrl("/css/ads.css")}" />`,
    body: `<section class="dash dash-shell ads"><div class="container">
    <div class="dash-head"><div><h1 class="dash-title">Meta Ads · ${esc(title)}</h1><p class="dash-sub">${sub}</p></div></div>
    ${flash(ctx.query.get("msg") || "", ctx.query.get("err") ? "err" : "ok")}
    <div class="console-grid">${side("meta")}<div class="console-main">
      <p>${tabs}</p>${body}
      <a class="btn btn-ghost btn-sm" href="${HERE}">Back · 돌아가기</a>
    </div></div></div></section>` }), 200, { "cache-control": "no-store" });
}

// 준비 순서. adsNav.js 의 prepList 와 같은 모양이지만, 검수 영상에 나오는 화면이라 영어가 먼저다
function setup(steps) {
  const next = steps.findIndex((x) => !x[0]);
  return `<ol class="ads-prep">${steps.map(([ok, t, how], i) => `<li class="${ok ? "is-done" : i === next ? "is-next" : ""}"><span class="ads-prep-n" aria-hidden="true">${ok ? "✓" : i + 1}</span>
      <div><b>${t}</b>${ok ? ` <span class="ads-muted ads-small">Done</span>` : `<span class="ads-small ads-muted">${how}</span>`}</div></li>`).join("")}</ol>`;
}
const STATUS = { 1: "Active", 2: "Disabled", 3: "Unsettled", 7: "In review", 8: "Pending settlement", 9: "Grace period", 100: "Closing", 101: "Closed" };

// ---------- 새 상담 신청 알림 ----------
export async function superMetaAlerts(ctx) {
  const r = await A.alertsView(await envOf(ctx), ctx.db, ctx.url.origin, opts(ctx));
  const steps = [
    [r.secret, "App secret", `Add the app secret so we can verify messages from Meta. <a href="/super#s-keys">키와 연결</a>에 메타 앱 시크릿을 넣습니다.`],
    [r.connected, "Webhook connected", `Press <b>Connect webhook</b> once. 아래 단추를 한 번 누릅니다.${r.otherUrl ? ` 지금은 다른 주소(${esc(r.otherUrl)})로 연결돼 있습니다.` : ""}`],
    [r.pages.some((p) => p.on), "Alerts on for a Page", "Press <b>Turn on alerts</b> next to a Page. 페이지 옆의 단추를 누릅니다."],
  ];
  const done = steps.filter((x) => x[0]).length;
  const rows = r.pages.map((p) => `<tr><td class="ads-l"><b>${esc(p.name)}</b><span class="ads-sub2">Page ID ${esc(p.id)}</span></td>
      <td data-l="Alerts">${p.error ? `<span class="badge badge-no">Error</span><span class="ads-sub2">${esc(p.error)}</span>` : p.on ? `<span class="badge badge-ok">On</span>` : `<span class="badge badge-muted">Off</span>`}</td>
      <td>${p.error ? "" : `<form method="post" action="${HERE}/alerts/page" class="inline-form">${hidden(ctx)}<input type="hidden" name="page" value="${esc(p.id)}" /><input type="hidden" name="on" value="${p.on ? "0" : "1"}" />
        <button class="btn ${p.on ? "btn-ghost" : "btn-primary"} btn-xs">${p.on ? "Turn off" : "Turn on alerts"}</button></form>`}</td></tr>`).join("");
  const ev = r.events.map((e) => `<tr><td class="ads-l"><b>${esc(stamp(e.received_at))}</b><span class="ads-sub2">Lead ID ${esc(e.leadgen_id)}</span></td>
      <td data-l="Page">${esc(e.page || e.page_id)}</td><td data-l="Email alert">${e.alerted ? `<span class="badge badge-ok">Sent</span>` : `<span class="badge badge-wait">Not sent</span>`}</td>
      <td><a class="btn btn-ghost btn-xs" href="${HERE}/leads?page=${esc(e.page_id)}${e.form_id ? `&form=${esc(e.form_id)}` : ""}">Open lead</a></td></tr>`).join("");
  return page(ctx, "alerts", "Lead alerts", "Get notified the moment someone submits a client's lead form · 새 상담 신청 바로 알림", `
      <section class="panel"><h2 class="panel-title">Setup ${done === steps.length ? `<span class="badge badge-ok">Ready</span>` : `<span class="badge badge-wait">${done}/${steps.length} done</span>`}</h2>
        ${done === steps.length ? `<p class="panel-hint">New leads are emailed to our staff right away. 새 신청이 오면 바로 메일로 알려 드립니다.</p>` : setup(steps)}
        ${r.hookError ? `<p class="ads-small">${esc(r.hookError)}</p>` : ""}
        ${r.secret && !r.connected ? `<form method="post" action="${HERE}/alerts/connect" data-confirm="메타 앱에 알림 받을 주소를 등록합니다. 메타 앱 검수가 진행 중이면 결과가 나온 뒤에 눌러 주세요. 지금 연결할까요?">${hidden(ctx)}<button class="btn btn-primary btn-sm">Connect webhook</button></form>
          <p class="ads-small ads-muted">메타 앱 검수가 진행 중일 때는 누르지 마세요. 앱 설정이 바뀌면 검수가 길어질 수 있습니다.</p>` : ""}</section>
      <section class="panel"><h2 class="panel-title">Pages <span class="badge badge-muted">${r.pages.length}</span></h2>
        <p class="panel-hint">Turning on alerts subscribes our app to the Page's <b>leadgen</b> webhook (pages_manage_metadata). Nothing is posted on the Page. 페이지에는 아무 글도 올라가지 않습니다.</p>
        ${bad(r)}${r.error && !rows ? "" : table(["Page", "Alerts", ""], rows, "No Pages found. 관리하는 페이지가 없습니다.")}</section>
      <section class="panel"><h2 class="panel-title">Latest lead alerts <span class="badge badge-muted">${r.events.length}</span></h2>
        ${table(["Received", "Page", "Email alert", ""], ev, "No alerts yet. 아직 들어온 알림이 없습니다.")}
        <p class="ads-small ads-muted">We keep only the lead, Page and form IDs here, for 90 days. Names and contact details are not stored. 신청자의 이름과 연락처는 저장하지 않습니다.</p></section>`);
}
export async function superMetaAlertsConnect(ctx) {
  const r = await A.connectHook(await envOf(ctx), ctx.url.origin, opts(ctx));
  if (r.error) return back(`${HERE}/alerts`, r.error, true);
  await audit(ctx, "meta.webhook", "메타 상담 신청 알림 주소 연결");
  return back(`${HERE}/alerts`, "Webhook connected. 메타와 연결했습니다.");
}
export async function superMetaAlertsPage(ctx) {
  const on = ctx.form.get("on") === "1";
  const r = await A.setPageAlerts(await envOf(ctx), ctx.db, ctx.form.get("page"), on, opts(ctx));
  if (r.error) return back(`${HERE}/alerts`, r.error, true);
  await audit(ctx, "meta.leadalert", `메타 상담 신청 알림 ${on ? "켬" : "끔"} page ${r.id}`);
  return back(`${HERE}/alerts`, on ? `Alerts are on for "${r.name}". 신청 알림을 켰습니다.` : `Alerts are off for "${r.name}". 신청 알림을 껐습니다.`);
}

// ---------- 고객사 광고 계정 ----------
export async function superMetaClients(ctx) {
  const r = await A.clientsView(await envOf(ctx), opts(ctx));
  if (!r.error && !r.businesses.some((b) => b.error)) await A.saveBusiness(ctx.db, r).catch(() => {});
  const have = new Set((await M.listAccounts(ctx.db)).map((a) => a.account_id));
  const panels = r.businesses.map((b) => {
    const rows = b.accounts.map((a) => `<tr><td class="ads-l"><b>${esc(a.name || "(no name)")}</b><span class="ads-sub2">act_${esc(a.id)}${a.currency ? ` · ${esc(a.currency)}` : ""}</span></td>
        <td data-l="Access">${a.access === "client" ? `<span class="badge badge-ok">Shared by client</span>` : `<span class="badge badge-muted">Owned</span>`}</td>
        <td data-l="Status">${esc(STATUS[a.status] || String(a.status || "-"))}</td>
        <td>${have.has(a.id) ? `<span class="badge badge-ok">In console</span>` : `<form method="post" action="${HERE}/account" class="inline-form">${hidden(ctx)}<input type="hidden" name="account_id" value="${esc(a.id)}" /><input type="hidden" name="name" value="${esc(a.name.slice(0, 60))}" />
          <input type="hidden" name="margin" value="" /><input type="hidden" name="vat" value="1" /><input type="hidden" name="managed" value="1" /><button class="btn btn-ghost btn-xs">Add to console</button></form>`}</td></tr>`).join("");
    return `<section class="panel"><h2 class="panel-title">${esc(b.name || b.id)} <span class="badge badge-muted">${b.accounts.length}</span></h2>
      <p class="ads-small ads-muted">Business ID ${esc(b.id)}</p>${bad(b)}${b.error ? "" : table(["Ad account", "Access", "Status", ""], rows, "No ad accounts in this business portfolio yet. 아직 넘겨받은 광고 계정이 없습니다.")}</section>`;
  }).join("");
  return page(ctx, "clients", "Client ad accounts", "Ad accounts clients have shared with our business portfolio · 고객사가 넘겨준 광고 계정", `
      <section class="panel"><h2 class="panel-title">How it works</h2>
        <p class="panel-hint">When a client shares an ad account with our business portfolio in Meta Business Suite, it appears here automatically (business_management). Our staff adds it to the console with one click. This page only reads. 고객사가 메타 비즈니스 설정에서 우리 비즈니스에 광고 계정을 넘겨주면 여기에 저절로 나타납니다. 읽기만 하고, 광고는 바뀌지 않습니다.</p>
        ${bad(r)}</section>
      ${panels || (r.error ? "" : `<p class="empty">No business portfolios found. 비즈니스 포트폴리오가 없습니다.</p>`)}`);
}

// ---------- 상품 목록 광고 ----------
export async function superMetaCatalog(ctx) {
  const [r, accounts, made] = await Promise.all([envOf(ctx).then((env) => A.catalogView(env, { catalog: ctx.query.get("catalog") || "" }, opts(ctx))), M.listAccounts(ctx.db), M.createdList(ctx.db)]);
  const c = r.catalog, fresh = freshOf(ctx), camp = made.find((x) => x.id === String(ctx.query.get("camp") || ""));
  const cats = r.catalogs.map((x) => `<tr${c && x.id === c.id ? HL : ""}><td class="ads-l"><b>${esc(x.name)}</b><span class="ads-sub2">Catalog ID ${esc(x.id)} · ${esc(x.business)}</span></td>
      <td data-l="Access">${x.access === "client" ? `<span class="badge badge-ok">Shared by client</span>` : `<span class="badge badge-muted">Owned</span>`}</td>
      <td data-l="Products">${x.count}</td><td><a class="btn btn-ghost btn-xs" href="${HERE}/catalog?catalog=${esc(x.id)}">Open</a></td></tr>`).join("");
  const sets = r.sets.map((x) => `<tr${x.id === fresh ? HL : ""}><td class="ads-l"><b>${esc(x.name)}</b>${x.id === fresh ? NEW : ""}<span class="ads-sub2">Set ID ${esc(x.id)}</span></td><td data-l="Products">${x.count}</td></tr>`).join("");
  const prods = r.products.map((x) => `<tr><td class="ads-l">${x.image ? `<img src="${esc(x.image)}" alt="" width="40" height="40" loading="lazy" style="object-fit:cover;border-radius:4px;vertical-align:middle;margin-right:10px" />` : ""}<b>${esc(x.name)}</b><span class="ads-sub2">${esc(x.sku)}</span></td>
      <td data-l="Price">${esc(x.price || "-")}</td><td data-l="Availability">${esc(x.stock || "-")}</td></tr>`).join("");
  const fields = Object.entries(A.SET_FIELDS).map(([k, t]) => `<option value="${k}">${t}</option>`).join("");
  const accts = accounts.map((a) => `<option value="${esc(a.account_id)}">${esc(a.name || "Ad account")} (act_${esc(a.account_id)})</option>`).join("");
  const keep = c ? `${hidden(ctx)}<input type="hidden" name="catalog" value="${esc(c.id)}" />` : "";
  return page(ctx, "catalog", "Catalog ads", "Product sets and paused catalog campaigns for online stores · 쇼핑몰 상품 목록 광고", `
      <section class="panel"><h2 class="panel-title">Catalogs <span class="badge badge-muted">${r.catalogs.length}</span></h2>
        <p class="panel-hint">Product catalogs that our business portfolio owns or that clients have shared with us (catalog_management). 우리 비즈니스의 상품 목록과 고객사가 넘겨준 상품 목록입니다.</p>
        ${bad(r)}${r.error && !cats ? "" : table(["Catalog", "Access", "Products", ""], cats, "No catalogs yet. 아직 상품 목록이 없습니다.")}</section>
      ${c ? `<section class="panel"><h2 class="panel-title">Create a product set in ${esc(c.name)}</h2>
        <p class="panel-hint">A product set picks the products a client wants to advertise, for example all shoes. The products themselves are not changed. 광고할 상품만 골라 묶습니다. 상품은 바뀌지 않습니다.</p>
        <form method="post" action="${HERE}/catalog/sets" class="ads-form">${keep}
          <label>Product set name <input name="name" maxlength="100" required placeholder="e.g. Winter jackets" /></label>
          <label>Filter by <select name="field">${fields}</select></label>
          <label>Contains <input name="word" maxlength="100" required placeholder="e.g. jacket" /></label>
          <div class="ads-row"><button class="btn btn-primary btn-sm">Create product set</button></div></form></section>
      <section class="panel"><h2 class="panel-title">Product sets <span class="badge badge-muted">${r.sets.length}</span></h2>${table(["Product set", "Products"], sets, "No product sets yet. 아직 상품 묶음이 없습니다.")}</section>
      <section class="panel"><h2 class="panel-title">Products <span class="badge badge-muted">${c.count}</span></h2>${table(["Product", "Price", "Availability"], prods, "No products in this catalog. 상품이 없습니다.")}
        ${c.count > r.products.length && r.products.length ? `<p class="ads-small ads-muted">Showing the first ${r.products.length}.</p>` : ""}</section>
      <section class="panel" id="new-campaign"><h2 class="panel-title">Create a paused catalog campaign</h2>
        <p class="panel-hint">Creates a sales campaign that uses this catalog, always <b>PAUSED</b> and with no budget, ad sets or ads, so it cannot spend money. A person finishes it and turns it on in Ads Manager. 언제나 꺼진 상태로 만들어 돈이 나가지 않습니다.</p>
        ${camp ? `<p class="ads-small"><span class="badge badge-ok">New</span> <b>${esc(camp.name)}</b> · Campaign ID ${esc(camp.id)} · PAUSED · <a href="${HERE}/${esc(camp.account)}/campaigns?new=${esc(camp.id)}">View in campaign list</a></p>` : ""}
        ${accts ? `<form method="post" action="${HERE}/catalog/campaigns" class="ads-form">${keep}
          <label>Ad account <select name="account" required><option value="">Choose an ad account</option>${accts}</select></label>
          <label>Campaign name <input name="name" maxlength="100" required placeholder="e.g. Winter jackets - catalog sales" /></label>
          <div class="ads-row"><button class="btn btn-primary btn-sm">Create paused campaign</button></div></form>` : `<p class="empty">Add an ad account first. 먼저 메타 광고 계정을 추가해 주세요.</p>`}</section>` : ""}`);
}
const catAt = (ctx, q = "") => `${HERE}/catalog?catalog=${M.digits(ctx.form.get("catalog"))}${q}`;
export async function superMetaSetCreate(ctx) {
  const d = A.setDraft((k) => ctx.form.get(k));
  if (d.error) return back(catAt(ctx), d.error, true);
  const r = await A.createSet(await envOf(ctx), d.value, opts(ctx));
  if (r.error) return back(catAt(ctx), r.error, true);
  await audit(ctx, "meta.productset.create", `메타 상품 묶음 만듦 catalog ${d.value.catalog}: ${r.name}`);
  return back(catAt(ctx, `&new=${r.id}`), `Created product set "${r.name}" (ID ${r.id}). It is listed below. 상품 묶음을 만들었습니다.`);
}
export async function superMetaCatalogCampaign(ctx) {
  const a = await M.getAccount(ctx.db, ctx.form.get("account"));
  if (!a) return back(catAt(ctx), "Choose an ad account. 광고 계정을 골라 주세요.", true);
  const r = await A.createCatalogCampaign(await envOf(ctx), ctx.db, a, { catalog: ctx.form.get("catalog"), name: ctx.form.get("name") }, ctx.user.name, opts(ctx));
  if (r.error) return back(catAt(ctx), r.error, true);
  await audit(ctx, "meta.campaign.create", `메타 꺼진 상품 캠페인 만듦 act_${a.account_id}: ${r.name}`);
  return back(catAt(ctx, `&camp=${r.id}#new-campaign`), `Created paused campaign "${r.name}" (ID ${r.id}). 꺼진 캠페인을 만들었습니다.`);
}

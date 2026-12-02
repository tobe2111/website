// 운영사 화면 — 네이버 파워링크 광고주 (powerlink.js). /super/powerlink
//
// 앱 공용 스타일(app.css)의 기존 부품(panel · btn · admin-table · kpi · badge)만 쓴다 — app.css 에 손대지 않는다.
import * as P from "./powerlink.js";
import { esc } from "./util.js";
import { layout, flash } from "./render.js";
import { html, back } from "./http.js";

const HERE = "/super/powerlink";
const page = (ctx, title, body) => html(layout({ title, console: "super", user: ctx.user, body, csrf: ctx.csrf }), 200, { "cache-control": "no-store" });
const when = (v) => esc(String(v || "").slice(5, 16).replace("-", "/"));
// 홈페이지 하단에서 읽은 사업자 정보 (5분마다 몇 곳씩 채워진다 — powerlink.js runFooterFill)
function bizInfo(r) {
  if (!r.footer_at) return `<small class="muted">읽는 중 — 몇 시간 안에 채워집니다</small>`;
  const line = [
    r.biz_name && `상호 ${esc(r.biz_name)}`, r.ceo && `대표 ${esc(r.ceo)}`, r.biz_no && `사업자 ${esc(r.biz_no)}`,
    r.phone && `전화 ${esc(r.phone)}`, r.address && esc(r.address), r.mail_order_no && `통신판매 ${esc(r.mail_order_no)}`,
  ].filter(Boolean);
  const inq = r.inquiry_url ? `<a href="${esc(r.inquiry_url)}" target="_blank" rel="noopener noreferrer nofollow" class="badge badge-ok">제휴 · 가맹 문의 창구</a>` : "";
  if (!line.length && !inq) return `<small class="muted">${esc(r.footer_error || "찾지 못함")}</small>`;
  return `<small>${line.join("<br />")}</small>${inq ? `<br />${inq}` : ""}`;
}
const host = (u) => String(u || "").replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "");

function filters(query) {
  return {
    keyword: P.cleanKeyword(query.get("kw")),
    onlyNew: query.get("new") === "1",
    inquiry: query.get("inq") === "1",
    q: String(query.get("q") || "").trim().slice(0, 40),
  };
}

export async function superPowerlink(ctx) {
  const { db, query, csrf } = ctx;
  const f = filters(query);
  const [kws, rows, n] = await Promise.all([P.listKeywords(db), P.listAds(db, { ...f, limit: 500 }), P.counts(db)]);
  const hid = `<input type="hidden" name="_csrf" value="${esc(csrf)}" />`;

  const kwRows = kws.length ? `<div class="table-scroll"><table class="admin-table"><thead><tr>
      <th>키워드</th><th>마지막 수집</th><th>광고 수</th><th>상태</th><th></th></tr></thead><tbody>${kws.map((k) => `<tr>
      <td><a href="${HERE}?kw=${encodeURIComponent(k.keyword)}"><b>${esc(k.keyword)}</b></a></td>
      <td>${k.last_run_at ? when(k.last_run_at) : "아직"}</td>
      <td>${k.last_run_at ? `${k.last_count | 0}개` : "-"}</td>
      <td>${k.last_error ? `<span class="badge badge-wait">${esc(k.last_error)}</span>` : k.last_run_at ? `<span class="badge badge-ok">정상</span>` : ""}</td>
      <td><form method="post" action="${HERE}/keyword/remove" onsubmit="return confirm('이 키워드를 매일 수집에서 뺄까요? 이미 모은 광고주는 남습니다.')">${hid}
        <input type="hidden" name="keyword" value="${esc(k.keyword)}" /><button class="btn btn-ghost btn-sm">빼기</button></form></td>
    </tr>`).join("")}</tbody></table></div>`
    : `<p class="empty">등록된 키워드가 없습니다. 위에 하나 넣어 보세요.</p>`;

  const kwPanel = `<section class="panel" id="keywords"><h2 class="panel-title">키워드 <small>${kws.length}/${P.MAX_KEYWORDS}</small></h2>
    <form method="post" action="${HERE}/keyword" class="stack-form compact">${hid}
      <div class="form-two"><label>새 키워드<input type="text" name="keyword" maxlength="40" required placeholder="예) 임플란트, 이혼 변호사, 여성 원피스" /></label>
      <div><button class="btn btn-primary btn-sm">추가하고 지금 수집</button></div></div>
      <small>넣는 즉시 한 번 모으고, 그 뒤로는 매일 오전 9시에 자동으로 모읍니다. 키워드 하나에 광고 1~25위를 읽습니다.</small>
    </form>
    ${kwRows}
    ${kws.length ? `<form method="post" action="${HERE}/run">${hid}<button class="btn btn-ghost btn-sm">모든 키워드 지금 다시 수집</button>
      <small> — 키워드 수만큼 몇십 초 걸립니다.</small></form>` : ""}
  </section>`;

  const kwOpts = [`<option value="">모든 키워드</option>`, ...kws.map((k) => `<option value="${esc(k.keyword)}"${k.keyword === f.keyword ? " selected" : ""}>${esc(k.keyword)}</option>`)].join("");
  const qs = new URLSearchParams(Object.entries({ kw: f.keyword, new: f.onlyNew ? "1" : "", inq: f.inquiry ? "1" : "", q: f.q }).filter(([, v]) => v)).toString();
  const filterForm = `<form method="get" action="${HERE}" class="pill-row">
      <select name="kw" aria-label="키워드">${kwOpts}</select>
      <input type="search" name="q" value="${esc(f.q)}" maxlength="40" placeholder="업체명 · 주소 검색" aria-label="검색" />
      <label class="check"><input type="checkbox" name="new" value="1"${f.onlyNew ? " checked" : ""} /> 오늘 처음 본 곳만</label>
      <label class="check"><input type="checkbox" name="inq" value="1"${f.inquiry ? " checked" : ""} /> 제휴 · 가맹 문의 창구 있는 곳만</label>
      <button class="btn btn-ghost btn-sm">보기</button>
      <a class="btn btn-ghost btn-sm" href="${HERE}/export${qs ? "?" + qs : ""}">엑셀(CSV) 받기</a>
    </form>`;

  const today = P.kstToday();
  // 칸이 7개라 휴대폰에서는 글자가 세로로 쪼개진다 — 최소 너비를 주고 옆으로 밀어 보게 한다(app.css 는 건드리지 않음)
  const table = rows.length ? `<div class="table-scroll"><table class="admin-table" style="min-width:960px"><thead><tr>
      <th>업체</th><th>사업자 정보 (홈페이지 하단)</th><th>광고 제목 · 문구</th><th>노출 키워드(순위)</th><th>광고 기간</th><th>처음 본 날</th><th>본 날 수</th></tr></thead><tbody>${rows.map((r) => `<tr>
      <td>${r.first_seen === today ? `<span class="badge badge-ok">신규</span> ` : ""}<b>${esc(r.name)}</b><br />
        <a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer nofollow"><small>${esc(host(r.url))}</small></a></td>
      <td>${bizInfo(r)}</td>
      <td>${esc(r.title)}<br /><small>${esc(r.descr)}</small></td>
      <td><small>${r.last_seen === today ? "" : `${esc(r.last_seen)} 기준<br />`}${esc(r.ranks || "")}</small></td>
      <td>${esc(r.period)}</td>
      <td>${esc(r.first_seen)}</td>
      <td>${r.days | 0}일</td>
    </tr>`).join("")}</tbody></table></div>
    ${rows.length >= 500 ? `<p class="panel-hint">화면에는 500곳까지만 보입니다. 전부는 엑셀(CSV)로 받으세요.</p>` : ""}`
    : `<p class="empty">${kws.length ? "조건에 맞는 광고주가 없습니다." : "키워드를 넣으면 여기에 광고주가 쌓입니다."}</p>`;

  const body = `<section class="dash dash-shell"><div class="container">
    <div class="dash-head"><div><h1 class="dash-title">파워링크 광고주</h1>
      <p class="dash-sub">네이버 검색광고(파워링크)를 지금 집행 중인 업체를 키워드별로 매일 모읍니다. 광고비를 쓰는 곳 = 영업 대상입니다</p></div>
      <div class="dash-head-actions"><a href="/super" class="btn btn-ghost btn-sm">운영사 콘솔</a></div></div>
    ${flash(query.get("msg") || "", query.get("err") ? "err" : "ok")}
    <div class="kpi-sec"><div class="kpi-grid">
      <div class="kpi"><span class="kpi-k">지금까지 모은 광고주</span><b class="kpi-v">${n.total}</b><span class="kpi-u">곳</span></div>
      <div class="kpi"><span class="kpi-k">오늘 광고 중</span><b class="kpi-v">${n.today}</b><span class="kpi-u">곳</span></div>
      <div class="kpi"><span class="kpi-k">오늘 처음 본 곳</span><b class="kpi-v">${n.fresh}</b><span class="kpi-u">곳</span></div>
      <div class="kpi"><span class="kpi-k">키워드</span><b class="kpi-v">${kws.length}</b><span class="kpi-u">개</span></div>
    </div></div>
    ${kwPanel}
    <section class="panel"><h2 class="panel-title">광고주 <small>${rows.length}곳</small></h2>
      ${filterForm}
      ${table}
      <p class="panel-hint">이메일 등 연락처는 모으지 않습니다 — 홈페이지에서 이메일을 자동으로 모으거나, 동의 없이 광고 메일을 보내는 것은
        정보통신망법 위반입니다. 하단 전화번호도 마찬가지로, 동의 없이 광고 전화 · 문자를 돌리면 같은 법(제50조) 위반입니다.
        첫 연락은 각 업체가 열어 둔 제휴 · 가맹 문의 창구로 하세요. 하단 정보는 자동으로 읽어 틀릴 수 있으니 쓰기 전에 홈페이지에서 확인하세요.
        순위는 시간 · 지역에 따라 바뀌므로 수집한 시각의 모습입니다.</p>
    </section>
  </div></section>`;
  return page(ctx, "파워링크 광고주", body);
}

export async function superPowerlinkExport(ctx) {
  const f = filters(ctx.query);
  const rows = await P.listAds(ctx.db, { ...f, limit: 50000 });
  const name = `powerlink-${P.kstToday()}${f.keyword ? "-" + f.keyword : ""}.csv`;
  return new Response(P.toCsv(rows), { headers: {
    "content-type": "text/csv; charset=utf-8",
    "content-disposition": `attachment; filename="powerlink.csv"; filename*=UTF-8''${encodeURIComponent(name)}`,
    "cache-control": "no-store",
  } });
}

export async function superPowerlinkAdd(ctx) {
  const { db, form } = ctx;
  const r = await P.addKeyword(db, form.get("keyword"));
  if (r.error) return back(`${HERE}#keywords`, r.error, true);
  const c = await P.collectKeyword(db, r.keyword);
  if (c.error) return back(`${HERE}#keywords`, `"${r.keyword}" 를 등록했지만 지금 수집은 실패했습니다(${c.error}). 내일 아침에 다시 시도합니다.`, true);
  return back(`${HERE}?kw=${encodeURIComponent(r.keyword)}`, `"${r.keyword}" 를 등록했습니다 — 광고 ${c.count}개, 그중 처음 보는 곳 ${c.fresh}곳.`);
}

export async function superPowerlinkRemove(ctx) {
  const kw = P.cleanKeyword(ctx.form.get("keyword"));
  await P.removeKeyword(ctx.db, kw);
  return back(`${HERE}#keywords`, `"${kw}" 를 매일 수집에서 뺐습니다. 이미 모은 광고주는 남아 있습니다.`);
}

export async function superPowerlinkRun(ctx) {
  const r = await P.runPowerlinkCollect(ctx.env);
  const failed = r.keywords - r.ok;
  return back(HERE, `키워드 ${r.keywords}개를 다시 모았습니다 — 처음 보는 곳 ${r.fresh}곳${failed ? ` · 실패 ${failed}개(키워드 표의 상태를 보세요)` : ""}.`, failed > 0);
}

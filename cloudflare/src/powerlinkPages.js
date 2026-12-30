// 운영사 화면, 네이버 파워링크 광고주 (powerlink.js). /super/powerlink
//
// 앱 공용 스타일(app.css)의 기존 부품(panel · btn · admin-table · kpi · badge)만 쓴다, app.css 에 손대지 않는다.
import { adsSide } from "./adsNav.js";
import * as P from "./powerlink.js";
import * as D from "./db.js";
import * as G from "./powerlinkSheet.js";
import { esc } from "./util.js";
import { timingSafeEqual, b64uFromBytes } from "./crypto.js";
import { layout, flash } from "./render.js";
import { html, back } from "./http.js";

const HERE = "/super/powerlink";
const page = (ctx, title, body) => html(layout({ title, console: "super", user: ctx.user, body, csrf: ctx.csrf }), 200, { "cache-control": "no-store" });
// DB 시각(UTC, "2026-12-02 06:18:00" 또는 ISO) → 한국 시각 "12/02 15:18"
const when = (v) => {
  const t = String(v || ""); if (!t) return "";
  const ms = Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(t) ? t : t.replace(" ", "T") + "Z");
  if (!Number.isFinite(ms)) return esc(t.slice(5, 16));
  return esc(new Date(ms + 9 * 3600e3).toISOString().slice(5, 16).replace("-", "/").replace("T", " "));
};
// 홈페이지 하단에서 읽은 사업자 정보 (5분마다 몇 곳씩 채워진다, powerlink.js runFooterFill)
function bizInfo(r) {
  if (!r.footer_at) return `<small class="muted">읽는 중, 몇 시간 안에 채워집니다</small>`;
  const line = [
    r.biz_name && `상호 ${esc(r.biz_name)}`, r.ceo && `대표 ${esc(r.ceo)}`, r.biz_no && `사업자 ${esc(r.biz_no)}`,
    r.phone && `전화 ${esc(r.phone)}`, r.address && esc(r.address), r.mail_order_no && `통신판매 ${esc(r.mail_order_no)}`,
  ].filter(Boolean);
  // 공공 원부에서 찾은 이메일, 확인용. 눌러서 메일을 쓰는 링크(mailto)로 만들지 않는다
  if (r.email) line.push(`이메일 ${esc(r.email)} <span class="badge badge-wait">${esc(P.EMAIL_WARN)}</span>`);
  else if (r.email_masked) line.push(`이메일 <span class="muted">공공 기록에 있으나 가려짐</span>`);
  if (r.biz_status && r.biz_status !== "계속") line.unshift(`<span class="badge badge-wait">${esc(r.biz_status)}</span>`);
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
    hasEmail: query.get("em") === "1",
    shop: query.get("shop") === "1",
    q: String(query.get("q") || "").trim().slice(0, 40),
  };
}

export async function superPowerlink(ctx) {
  const { db, query, csrf } = ctx;
  const f = filters(query);
  // 아래 판들(건강 띠 · 자동 선정 · 이메일 · 매체 · 추천)도 처음부터 함께 묻는다. 차례로 기다리면 DB 왕복이 그만큼 쌓인다.
  const kwsP = P.listKeywords(db);
  const panelsP = Promise.all([healthBanner(ctx), kwsP.then((k) => autoPanel(ctx, k)), emailPanel(ctx), mediaPanel(ctx), kwsP.then((k) => suggestPanel(ctx, k))]);
  panelsP.catch(() => {});
  const [kws, rows, n, feedToken, sheetCfg, sheetState] = await Promise.all([kwsP, P.listAds(db, { ...f, limit: 500 }), P.counts(db),
    D.getSetting(db, P.FEED_KEY), G.getConfig(ctx.env, db), G.getState(db)]);
  const [pHealth, pAuto, pEmail, pMedia, pSuggest] = await panelsP;
  const hid = `<input type="hidden" name="_csrf" value="${esc(csrf)}" />`;

  const failedN = kws.filter((k) => k.last_error).length;
  const kwRows = kws.length ? `<details${kws.length <= 10 ? " open" : ""}><summary>키워드 ${kws.length}개 보기${failedN ? ` · <b>문제 ${failedN}개</b>` : ""}</summary>
    <div class="table-scroll"><table class="admin-table"><thead><tr>
      <th>키워드</th><th>마지막 수집</th><th>광고 수</th><th>상태</th><th></th></tr></thead><tbody>${kws.map((k) => `<tr>
      <td><a href="${HERE}?kw=${encodeURIComponent(k.keyword)}"><b>${esc(k.keyword)}</b></a>${k.auto === P.AUTO_TRACK.shop ? ` <span class="badge badge-info">자동 · 상품</span>` : k.auto ? ` <span class="badge badge-info">자동</span>` : ""}</td>
      <td>${k.last_run_at ? when(k.last_run_at) : "아직"}</td>
      <td>${k.last_run_at ? `${k.last_count | 0}개` : "-"}</td>
      <td>${k.last_error ? `<span class="badge badge-wait">${esc(k.last_error)}</span>` : k.last_run_at ? `<span class="badge badge-ok">정상</span>` : ""}</td>
      <td><form method="post" action="${HERE}/keyword/remove" onsubmit="return confirm('이 키워드를 매일 수집에서 뺄까요? 이미 모은 광고주는 남습니다.')">${hid}
        <input type="hidden" name="keyword" value="${esc(k.keyword)}" /><button class="btn btn-ghost btn-sm">빼기</button></form></td>
    </tr>`).join("")}</tbody></table></div></details>`
    : `<p class="empty">등록된 키워드가 없습니다. 위에 넣거나, 아래 '키워드 추천' 으로 한 번에 고르세요.</p>`;

  const kwPanel = `<section class="panel" id="keywords"><h2 class="panel-title">키워드 <small>${kws.length}/${P.MAX_KEYWORDS}</small></h2>
    <form method="post" action="${HERE}/keyword" class="stack-form compact">${hid}
      <label>새 키워드 <small>여러 개는 쉼표나 줄바꿈으로</small><textarea name="keyword" rows="2" maxlength="4000" required placeholder="예) 임플란트, 이혼 변호사, 여성 원피스"></textarea></label>
      <div><button class="btn btn-primary btn-sm">추가하고 수집</button></div>
      <small>하나만 넣으면 그 자리에서 바로 모읍니다. 여러 개는 5분마다 ${P.KEYWORDS_PER_TICK}개씩 차례로 모읍니다.
        그 뒤로는 매일 오전 9시부터 같은 방식으로 나눠 모읍니다(하루 ${P.KEYWORD_DAILY_CAP}개까지, 그보다 많으면 며칠에 나눠 돌아가며 읽습니다). 키워드 하나에 파워링크 1~25위와, 검색 결과에 함께 뜨는 쇼핑검색광고(보통 4개 안팎)를 읽습니다.
        온라인 쇼핑몰을 찾으려면 '원피스' '캠핑의자' 처럼 상품 이름을 키워드로 넣으세요.</small>
    </form>
    ${kwRows}
    ${kws.length ? `<form method="post" action="${HERE}/run">${hid}<button class="btn btn-ghost btn-sm">모든 키워드 지금 다시 수집</button>
      <small>, 한꺼번에 읽지 않고, 5분마다 ${P.KEYWORDS_PER_TICK}개씩 다시 읽습니다.</small></form>` : ""}
  </section>`;

  const kwOpts = [`<option value="">모든 키워드</option>`, ...kws.map((k) => `<option value="${esc(k.keyword)}"${k.keyword === f.keyword ? " selected" : ""}>${esc(k.keyword)}</option>`)].join("");
  const qs = new URLSearchParams(Object.entries({ kw: f.keyword, new: f.onlyNew ? "1" : "", inq: f.inquiry ? "1" : "", em: f.hasEmail ? "1" : "", shop: f.shop ? "1" : "", q: f.q }).filter(([, v]) => v)).toString();
  const filterForm = `<form method="get" action="${HERE}" class="pill-row">
      <select name="kw" aria-label="키워드">${kwOpts}</select>
      <input type="search" name="q" value="${esc(f.q)}" maxlength="40" placeholder="업체명 · 주소 검색" aria-label="검색" />
      <label class="check"><input type="checkbox" name="new" value="1"${f.onlyNew ? " checked" : ""} /> 오늘 처음 본 곳만</label>
      <label class="check"><input type="checkbox" name="inq" value="1"${f.inquiry ? " checked" : ""} /> 제휴 · 가맹 문의 창구 있는 곳만</label>
      <label class="check"><input type="checkbox" name="em" value="1"${f.hasEmail ? " checked" : ""} /> 이메일 있는 곳만</label>
      <label class="check"><input type="checkbox" name="shop" value="1"${f.shop ? " checked" : ""} /> 쇼핑검색광고에 나온 곳만</label>
      <button class="btn btn-ghost btn-sm">보기</button>
      <a class="btn btn-ghost btn-sm" href="${HERE}/export${qs ? "?" + qs : ""}">엑셀(CSV) 받기</a>
      <a class="btn btn-ghost btn-sm" href="${HERE}/export?view=company${f.hasEmail ? "&amp;em=1" : ""}" title="사업자등록번호 기준으로 회사당 한 줄">업체 DB 엑셀 받기</a>
    </form>`;

  const today = P.kstToday();
  // 칸이 7개라 휴대폰에서는 글자가 세로로 쪼개진다, 최소 너비를 주고 옆으로 밀어 보게 한다(app.css 는 건드리지 않음)
  const table = rows.length ? `<div class="table-scroll nx-tall" tabindex="0" role="region" aria-label="광고주 목록"><table class="admin-table" style="min-width:960px"><thead><tr>
      <th>업체</th><th>사업자 정보 (홈페이지 하단)</th><th>광고 제목 · 문구</th><th>노출 키워드(순위)</th><th>광고 기간</th><th>처음 본 날</th><th>본 날 수</th></tr></thead><tbody>${rows.map((r) => `<tr>
      <td>${r.first_seen === today ? `<span class="badge badge-ok">신규</span> ` : ""}<b>${esc(r.name)}</b>
        ${String(r.ad_types || P.AD_TYPE.pl).split(",").map((t) => ` <span class="badge ${t === P.AD_TYPE.shop ? "badge-wait" : "badge-info"}">${esc(t)}</span>`).join("")}<br />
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
</div>
    <div class="console-grid">${adsSide("powerlink")}<div class="console-main">
    ${flash(query.get("msg") || "", query.get("err") ? "err" : "ok")}
    <div class="kpi-sec"><div class="kpi-grid">
      <div class="kpi"><span class="kpi-k">지금까지 모은 광고주</span><b class="kpi-v">${Number(n.total || 0).toLocaleString("ko-KR")}</b><span class="kpi-u">곳</span></div>
      <div class="kpi"><span class="kpi-k">오늘 광고 중</span><b class="kpi-v">${Number(n.today || 0).toLocaleString("ko-KR")}</b><span class="kpi-u">곳</span></div>
      <div class="kpi"><span class="kpi-k">오늘 처음 본 곳</span><b class="kpi-v">${Number(n.fresh || 0).toLocaleString("ko-KR")}</b><span class="kpi-u">곳</span></div>
      <div class="kpi"><span class="kpi-k">키워드</span><b class="kpi-v">${Number(kws.length || 0).toLocaleString("ko-KR")}</b><span class="kpi-u">개</span></div>
    </div></div>
    ${pHealth}
    ${kwPanel}
    ${pAuto}
    ${pEmail}
    ${pMedia}
    ${pSuggest}
    ${sheetPanel(ctx, feedToken, sheetCfg, sheetState)}
    <section class="panel"><h2 class="panel-title">광고주 <small>${rows.length}곳</small></h2>
      ${filterForm}
      ${table}
      <p class="panel-hint">이메일 등 연락처는 모으지 않습니다, 홈페이지에서 이메일을 자동으로 모으거나, 동의 없이 광고 메일을 보내는 것은
        정보통신망법 위반입니다. 하단 전화번호도 마찬가지로, 동의 없이 광고 전화 · 문자를 돌리면 같은 법(제50조) 위반입니다.
        첫 연락은 각 업체가 열어 둔 제휴 · 가맹 문의 창구로 하세요. 하단 정보는 자동으로 읽어 틀릴 수 있으니 쓰기 전에 홈페이지에서 확인하세요.
        순위는 시간 · 지역에 따라 바뀌므로 수집한 시각의 모습입니다.
        스마트스토어와 대형 쇼핑몰(쿠팡 · G마켓 · 11번가 · 홈쇼핑 등 ${P.BIG_MALLS.length}곳)은 모으지 않습니다.</p>
    </section>
  </div></div></div></section>`;
  return page(ctx, "파워링크 광고주", body);
}

// 영구 운영, 수집이 조용히 멈추면 맨 위에 바로 보이게(2026-12-05 대표 "영구적이어야해")
async function healthBanner(ctx) {
  // 5분 크론 자기 점검(powerlinkHealth.js)이 잡은 것 중 위와 겹치지 않는 것, 네이버 차단·화면 변경·하단/시트 멈춤 등
  const [h, hs] = await Promise.all([P.collectionHealth(ctx.db, ctx.env),
    import("./powerlinkHealth.js").then((m) => m.healthState(ctx.db))]);
  const seen = new Set(["no_keywords", "email_error", "auto_failed"]);
  for (const p of hs.problems || []) if (!seen.has(p.code)) h.problems.push({ level: "err", msg: p.msg });
  const c = h.counts;
  const line = `광고주 ${c.total.toLocaleString()}곳 · 사업자번호 ${c.biz.toLocaleString()}곳 · 이메일 ${c.email.toLocaleString()}곳 · 키워드 ${c.keywords}개`;
  if (!h.problems.length) return `<div class="flash flash-ok" style="margin:0 0 12px">정상 작동 중, ${line}. 데이터는 매주 자동 백업되고, 멈추면 알림 문자 · 메일로 알려 드립니다(챗봇 상담함 설정의 알림 번호 · 메일).</div>`;
  const worst = h.problems.some((p) => p.level === "err") ? "err" : "wait";
  return `<div class="flash flash-${worst === "err" ? "err" : "err"}" style="margin:0 0 12px">
    <b>${worst === "err" ? "수집이 멈췄습니다" : "확인이 필요합니다"}</b>, ${line}
    <ul style="margin:6px 0 0;padding-left:18px">${h.problems.map((p) => `<li>${esc(p.msg)}</li>`).join("")}</ul></div>`;
}
export async function superPowerlinkExport(ctx) {
  const f = filters(ctx.query);
  if (ctx.query.get("view") === "company") {
    const name = `powerlink-companies-${P.kstToday()}.csv`;
    return new Response(P.companyCsv(await P.listCompanies(ctx.db, { hasEmail: f.hasEmail })), { headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="powerlink-companies.csv"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "cache-control": "no-store",
    } });
  }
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
  const raw = String(form.get("keyword") || "");
  if (/[,\n]/.test(raw.trim())) return addMany(db, raw);
  const r = await P.addKeyword(db, raw);
  if (r.error) return back(`${HERE}#keywords`, r.error, true);
  const c = await P.collectKeyword(db, r.keyword);
  if (c.error) return back(`${HERE}#keywords`, `"${r.keyword}" 를 등록했지만 지금 수집은 실패했습니다(${c.error}). 내일 아침에 다시 시도합니다.`, true);
  return back(`${HERE}?kw=${encodeURIComponent(r.keyword)}`, `"${r.keyword}" 를 등록했습니다, 광고 ${c.count}개, 그중 처음 보는 곳 ${c.fresh}곳.`);
}

async function addMany(db, raw) {
  const r = await P.addKeywords(db, raw);
  if (!r.added.length) return back(`${HERE}#keywords`, `새로 넣은 키워드가 없습니다${r.skipped.length ? ` (이미 있거나 상한 ${P.MAX_KEYWORDS}개 초과: ${r.skipped.slice(0, 5).join(", ")}${r.skipped.length > 5 ? " 외" : ""})` : ""}.`, true);
  const min = Math.ceil(r.added.length / P.KEYWORDS_PER_TICK) * 5;
  return back(`${HERE}#keywords`, `키워드 ${r.added.length}개를 넣었습니다, 5분마다 ${P.KEYWORDS_PER_TICK}개씩, 약 ${min}분 안에 모두 모읍니다.${r.skipped.length ? ` (넣지 않은 것 ${r.skipped.length}개: 이미 있거나 상한 초과)` : ""}`);
}

/** 추천에서 고른 키워드 여러 개 */
export async function superPowerlinkBulk(ctx) {
  return addMany(ctx.db, ctx.form.getAll("kw").map(String).join("\n"));
}

// ---- 키워드 자동 선정 ----
async function autoPanel(ctx, kws) {
  const a = await P.autoSettings(ctx.db);
  const hid = `<input type="hidden" name="_csrf" value="${esc(ctx.csrf)}" />`;
  const autoN = kws.filter((k) => k.auto === P.AUTO_TRACK.biz).length;
  const shopN = kws.filter((k) => k.auto === P.AUTO_TRACK.shop).length;
  const last = a.last ? `마지막: ${when(a.last)} · ${a.lastAdded | 0}개 넣음 · ${a.lastRemoved | 0}개 뺌${a.lastError ? ` · <span class="badge badge-wait">${esc(a.lastError)}</span>` : ""}` : "아직 한 번도 돌지 않았습니다.";
  return `<section class="panel" id="auto"><h2 class="panel-title">키워드 자동 선정 ${a.on ? `<span class="badge badge-ok">켜짐</span>` : `<span class="badge badge-info">꺼짐</span>`}</h2>
    <p>업종 단어만 정해 두면 <b>매일 아침 9시</b> 서버가 스스로 키워드를 고릅니다(사람 · AI 손 없음, 토큰 안 씀).</p>
    <ul>
      <li><b>넣는 잣대</b>: 네이버 키워드 도구에서 광고 경쟁 '높음' · 평균 광고 ${P.AUTO_MIN_ADS * 2}개 이상인 키워드를 <b>광고비가 큰 순</b>(한 달 광고 클릭 수 × 붙은 광고 수)으로</li>
      <li><b>새 키워드 찾기</b>: 업종 단어에 더해, 지금까지 광고가 가장 많이 붙은 키워드를 씨앗으로 다시 넣어 연관 키워드를 넓혀 갑니다</li>
      <li><b>빼는 잣대</b>: 자동으로 넣은 지 ${P.AUTO_GRACE_DAYS}일이 지났는데 하루 평균 광고가 ${P.AUTO_MIN_ADS}개 미만인 키워드. 목표가 꽉 차면 가장 약한 것 ${P.AUTO_ROTATE_PER_DAY}개를 날마다 더 큰 후보로 바꿉니다 (한 번 뺀 것은 다시 넣지 않음)</li>
      <li><b>상품 키워드</b>는 따로 고릅니다, 스마트스토어가 아닌 자사 쇼핑몰이 파워링크 · 쇼핑검색광고를 많이 하는 상품군. 쿠팡 · 무신사처럼 대형몰 이름이 든 키워드는 넣지 않습니다</li>
      <li>직접 넣은 키워드는 건드리지 않습니다. 지금 업종 키워드 ${autoN}개 / 목표 ${a.target}개 · 상품 키워드 ${shopN}개 / 목표 ${a.shopTarget}개</li>
      <li>목표가 다 차면 다음 날 목표가 저절로 늘어납니다(하루 업종 +${P.AUTO_GROW_PER_DAY.biz} · 상품 +${P.AUTO_GROW_PER_DAY.shop}, 최대 ${P.MAX_KEYWORDS}개).</li>
    </ul>
    <form method="post" action="${HERE}/auto" class="stack-form compact">${hid}
      <label class="check"><input type="checkbox" name="on" value="1"${a.on ? " checked" : ""} /> 자동 선정 켜기</label>
      <label>업종 단어 <small>쉼표로 · 20개까지</small><input type="text" name="seeds" value="${esc(a.seeds.join(", "))}" maxlength="600" /></label>
      <label>업종 키워드 목표 개수<input type="number" name="target" value="${a.target}" min="1" max="${P.MAX_KEYWORDS}" /></label>
      <label>상품 단어 <small>쉼표로 · 20개까지</small><input type="text" name="shop_seeds" value="${esc((a.shopSeeds || []).join(", "))}" maxlength="600" /></label>
      <label>상품 키워드 목표 개수 <small>0 이면 안 씀</small><input type="number" name="shop_target" value="${a.shopTarget | 0}" min="0" max="${P.MAX_KEYWORDS}" /></label>
      <button class="btn btn-primary btn-sm">저장${a.on ? "" : "하고 지금 고르기"}</button>
    </form>
    ${a.on ? `<form method="post" action="${HERE}/auto/run">${hid}<button class="btn btn-ghost btn-sm">지금 다시 고르기</button></form>` : ""}
    <p class="panel-hint">${last}</p></section>`;
}

export async function superPowerlinkAutoSave(ctx) {
  const { db, form, env } = ctx;
  const before = await P.autoSettings(db);
  const a = await P.saveAutoSettings(db, { on: form.get("on") === "1", seeds: form.get("seeds"), target: form.get("target"), shopSeeds: form.get("shop_seeds"), shopTarget: form.get("shop_target") });
  if (a.on && !before.on) return runAuto(env, "자동 선정을 켰습니다.");
  return back(`${HERE}#auto`, a.on ? "자동 선정 설정을 저장했습니다. 다음 주기에 반영됩니다." : "자동 선정을 껐습니다. 이미 넣은 키워드는 그대로 둡니다.");
}
export const superPowerlinkAutoRun = (ctx) => runAuto(ctx.env, "");
async function runAuto(env, head) {
  const r = await P.runAutoKeywords(env, { force: true });
  if (r.error && !r.added.length) return back(`${HERE}#auto`, `${head} 키워드를 고르지 못했습니다, ${r.error}`.trim(), true);
  const min = Math.ceil(r.added.length / P.KEYWORDS_PER_TICK) * 5;
  return back(`${HERE}#auto`, `${head} 키워드 ${r.added.length}개를 골라 넣고 ${r.removed.length}개를 뺐습니다.${r.added.length ? ` 5분마다 ${P.KEYWORDS_PER_TICK}개씩, 약 ${min}분 안에 모두 모읍니다.` : ""}`.trim());
}

// ---- 이메일 붙이기 (확인용) ----
async function emailPanel(ctx) {
  const { db, env, csrf } = ctx;
  const [stRaw, n] = await Promise.all([D.getSetting(db, P.EMAIL_STATE),
    D.first(db, "SELECT SUM(CASE WHEN email != '' THEN 1 ELSE 0 END) AS has, SUM(CASE WHEN biz_no != '' THEN 1 ELSE 0 END) AS biz FROM powerlink_ads")]);
  let st = {}; try { st = JSON.parse(stRaw || "{}"); } catch {}
  const ready = !!String(env.URDEAL_LOOKUP_KEY || "").trim();
  return `<section class="panel" id="email"><h2 class="panel-title">이메일 붙이기 <span class="badge badge-wait">${esc(P.EMAIL_WARN)}</span></h2>
    <p>홈페이지 하단에서 읽은 사업자등록번호로, 유어딜이 가진 <b>공공 기록(통신판매업 신고 등)</b>의 이메일을 수시로(5분마다) 붙입니다.
      홈페이지에서 이메일을 긁어 오지는 않습니다. 새로 읽은 사업자번호는 <b>5분 안에</b> 바로 묻고, 못 찾은 곳은 다음 날 한 번만 더 찾아보고 없으면 포기합니다(최대 ${P.EMAIL_MAX_TRIES}번).</p>
    <p class="flash flash-err">이 이메일로 <b>동의 없이 영업 · 광고 메일을 보내면 불법</b>입니다(정보통신망법 제50조, 과태료 최대 3천만 원, 상대가 회사여도,
      '받아도 될까요?' 하고 묻는 첫 메일도 마찬가지). 업체가 맞는지 확인하거나, 업체가 먼저 문의해 왔을 때만 쓰세요. 첫 연락은 제휴 · 가맹 문의 창구로 합니다.</p>
    <p>사업자번호를 읽은 곳 ${(n.biz | 0).toLocaleString()}곳 · 이메일이 붙은 곳 ${(n.has | 0).toLocaleString()}곳</p>
    ${!ready ? `<p class="panel-hint">유어딜 조회 열쇠가 없어 아직 붙이지 않습니다. <a href="/super#s-keys">운영사 콘솔 → '키와 연결'</a>의 '유어딜 이메일 조회 열쇠' 칸에 넣으세요.</p>`
      : `<p class="panel-hint">${st.at ? `마지막: ${when(st.at)} · ${st.asked | 0}곳 물어 ${st.matched | 0}곳 찾음` : "아직 한 번도 돌지 않았습니다, 사업자번호를 읽는 대로 5분마다 돕니다."}
        ${st.error ? ` · <span class="badge badge-wait">${esc(st.error)}</span>` : ""}</p>
        <form method="post" action="${HERE}/email/run"><input type="hidden" name="_csrf" value="${esc(csrf)}" /><button class="btn btn-ghost btn-sm">지금 한 번 찾기</button></form>`}
    ${await footerModeBlock(ctx)}
  </section>`;
}
// 하단 이메일 '계약 동의' 모드, 공식 에이전시와 'DB 수집 시 동의 확보' 계약을 맺은 경우에만 켠다.
async function footerModeBlock(ctx) {
  const { db, csrf } = ctx;
  const m = await P.footerMode(db);
  const got = await D.first(db, "SELECT SUM(CASE WHEN email_source='footer_contract' AND email<>'' THEN 1 ELSE 0 END) AS c FROM powerlink_ads");
  return `<div class="panel" style="margin-top:12px;border:1px solid #e3b7b7;background:#fff8f8">
    <h3 style="margin:0 0 6px">홈페이지 하단 이메일, 계약 동의 모드 ${m.on ? '<span class="badge badge-ok">켜짐</span>' : '<span class="badge badge-wait">꺼짐</span>'}</h3>
    <p class="panel-hint">기본은 <b>꺼짐</b>입니다. 꺼져 있으면 '수집 동의' 탭에 올린 곳만 하단 이메일을 모읍니다.
      네이버 · 구글 <b>공식 에이전시와 'DB 수집 시 수집 동의를 확보한다'는 계약</b>을 맺은 경우에만 켜세요. 켜면 하단 이메일을 전부 모읍니다(확인용 · 발송 금지 표시 유지).</p>
    <p class="flash flash-err">⚠️ 동의 없는 수집은 정보통신망법 제50조의2(형사처벌)입니다. 켜는 것은 '계약으로 동의를 확보했다'는 <b>운영사의 책임 아래</b> 하는 결정이며, 켠 사람 · 날짜 · 계약 근거가 기록됩니다.</p>
    ${m.on ? `<p>계약 모드로 모은 곳 ${(got && got.c | 0).toLocaleString()}곳 · 켠 날 ${m.at ? when(m.at) : "-"}${m.note ? ` · 근거: ${esc(m.note)}` : ""}</p>` : ""}
    <form method="post" action="${HERE}/footer-mode">
      <input type="hidden" name="_csrf" value="${esc(csrf)}" />
      <input type="hidden" name="on" value="${m.on ? "0" : "1"}" />
      ${m.on ? "" : `<label style="display:block;margin:6px 0">계약 근거(예: 네이버 공식 대행 ○○ 계약 2026-12-05) <input name="note" style="width:100%" placeholder="어느 에이전시 · 계약일 등" /></label>`}
      <button class="btn ${m.on ? "btn-ghost" : "btn-primary"} btn-sm" onclick="return confirm('${m.on ? "계약 동의 모드를 끕니다. 이미 모은 이메일은 남습니다." : "계약으로 수집 동의를 확보했다는 책임 아래 켭니다. 계속할까요?"}')">${m.on ? "끄기" : "계약 동의 모드 켜기"}</button>
    </form>
  </div>`;
}
// 매체별 수집, 네이버(기본) 외에 카카오(다음)를 따로 켠다. 다음 광고 구조는 라이브에서 확인하므로 진단을 함께 보여준다.
async function mediaPanel(ctx) {
  const { db, csrf } = ctx;
  const [on, diagRaw, n] = await Promise.all([P.daumEnabled(db), D.getSetting(db, P.DAUM_DIAG_KEY),
    D.first(db, "SELECT COUNT(*) AS c FROM powerlink_ads WHERE ad_types LIKE '%다음%'")]);
  let diag = {}; try { diag = JSON.parse(diagRaw || "{}"); } catch {}
  return `<section class="panel" id="media"><h2 class="panel-title">매체별 수집, 카카오(다음) ${on ? '<span class="badge badge-ok">켜짐</span>' : '<span class="badge badge-wait">꺼짐</span>'}</h2>
    <p>네이버(파워링크 · 쇼핑)는 늘 모읍니다. 카카오(다음) 검색광고는 <b>네이버와 따로</b> 모읍니다, 광고 종류 '다음'으로 쌓입니다.</p>
    <p class="panel-hint">기본 꺼짐입니다, 네이버를 우선합니다(2026-12-06). 켜면 키워드마다 다음도 함께 읽습니다. 돌 때마다 아래 '진단'에 읽은 광고 수와 화면 조각을 남깁니다. 숫자가 0이면 다음 광고 화면 구조가 바뀐 것이니 그 조각을 보고 맞춥니다. 카카오(다음) 광고주 ${(n && n.c | 0).toLocaleString()}곳.</p>
    ${diag.at ? `<p class="panel-hint">마지막 진단(${when(diag.at)} · '${esc(diag.keyword || "")}'): 읽은 광고 ${(diag.ads | 0)}개 · '광고' 표시 ${(diag.광고표시 | 0)}개${diag.error ? ` · <span class="badge badge-wait">${esc(diag.error)}</span>` : ""}${diag.http ? ` · HTTP ${esc(String(diag.http))}` : ""}${diag.sample ? `<br><code style="font-size:11px;word-break:break-all">${esc(String(diag.sample).slice(0, 300))}</code>` : ""}</p>` : `<p class="panel-hint">아직 진단 기록이 없습니다.</p>`}
    <form method="post" action="${HERE}/daum-mode">
      <input type="hidden" name="_csrf" value="${esc(csrf)}" />
      <input type="hidden" name="on" value="${on ? "0" : "1"}" />
      <button class="btn ${on ? "btn-ghost" : "btn-primary"} btn-sm">${on ? "카카오(다음) 수집 끄기" : "카카오(다음) 수집 켜기"}</button>
    </form>
  </section>`;
}
export async function superPowerlinkDaumMode(ctx) {
  const { db, form } = ctx;
  const on = form.get("on") === "1";
  await D.setSetting(db, P.DAUM_KEY, on ? "on" : "off");
  return back(`${HERE}#media`, on ? "카카오(다음) 수집을 켰습니다, 다음 검색광고를 네이버와 따로 모읍니다. 몇 분 뒤 '진단'에서 읽은 광고 수를 확인하세요." : "카카오(다음) 수집을 껐습니다.");
}
export async function superPowerlinkFooterMode(ctx) {
  const { db, form, user } = ctx;
  const on = form.get("on") === "1";
  const m = await P.saveFooterMode(db, { on, note: form.get("note") || "", by: (user && (user.email || user.name)) || "운영사" });
  return back(`${HERE}#email`, on ? `계약 동의 모드를 켰습니다, 하단 이메일을 전부 모읍니다(확인용 · 발송 금지). 근거: ${m.note || "(미기재)"}` : "계약 동의 모드를 껐습니다. 이미 모은 이메일은 남아 있습니다.");
}
export async function superPowerlinkEmailRun(ctx) {
  const r = await P.runEmailLookup(ctx.env);
  if (r.skipped) return back(`${HERE}#email`, "유어딜 조회 열쇠가 없습니다.", true);
  if (r.error) return back(`${HERE}#email`, r.error, true);
  return back(`${HERE}#email`, `${r.asked}곳을 물어 ${r.matched}곳의 이메일을 찾았습니다. (${P.EMAIL_WARN})`);
}

// ---- 키워드 추천 ----
async function suggestPanel(ctx, kws) {
  const { query, csrf, env } = ctx;
  const seed = String(query.get("seed") || "").slice(0, 200);
  const have = new Set(kws.map((k) => k.keyword));
  let result = "";
  if (seed) {
    const r = await P.suggestKeywords(env, seed, { db: ctx.db });
    if (r.error) result = `<p class="flash flash-err">${esc(r.error)}</p>`;
    else if (!r.list.length) result = `<p class="empty">광고 경쟁이 높은 연관 키워드를 찾지 못했습니다. 다른 씨앗 단어로 해 보세요.</p>`;
    else result = `<form method="post" action="${HERE}/keyword/bulk">
      <input type="hidden" name="_csrf" value="${esc(csrf)}" />
      <div class="table-scroll"><table class="admin-table"><thead><tr><th><label class="check"><input type="checkbox" checked
        onclick="this.closest('table').querySelectorAll('tbody input:not(:disabled)').forEach((c)=>c.checked=this.checked)" /> 고르기</label></th>
        <th>키워드</th><th>평균 광고 수</th><th>월 광고 클릭</th><th>월 검색수</th></tr></thead><tbody>${r.list.map((k) => `<tr>
        <td><input type="checkbox" name="kw" value="${esc(k.keyword)}"${have.has(k.keyword) ? " disabled" : " checked"} aria-label="${esc(k.keyword)}" /></td>
        <td>${esc(k.keyword)}${have.has(k.keyword) ? ` <span class="badge badge-info">등록됨</span>` : ""}</td>
        <td>${k.depth.toFixed(0)}개</td><td>${Math.round(k.clicks).toLocaleString()}</td><td>${k.searches.toLocaleString()}</td></tr>`).join("")}</tbody></table></div>
      <button class="btn btn-primary btn-sm">고른 키워드 등록</button></form>`;
  }
  return `<section class="panel" id="suggest"><h2 class="panel-title">키워드 추천</h2>
    <p>업종을 나타내는 단어를 넣으면, 네이버 검색광고 '키워드 도구' 에서 <b>광고 경쟁이 높고 광고비가 큰</b>(클릭 × 광고 수) 연관 키워드만, 큰 순으로 골라 드립니다.
      광고가 많이 붙는 키워드일수록 광고비를 쓰는 업체가 많이 모입니다.</p>
    <form method="get" action="${HERE}#suggest" class="pill-row">
      <input type="text" name="seed" value="${esc(seed)}" maxlength="200" placeholder="예) 치과, 변호사, 원피스 (5개까지)" aria-label="씨앗 단어" />
      <button class="btn btn-ghost btn-sm">추천 받기</button></form>
    ${result}</section>`;
}

export async function superPowerlinkRemove(ctx) {
  const kw = P.cleanKeyword(ctx.form.get("keyword"));
  await P.removeKeyword(ctx.db, kw);
  return back(`${HERE}#keywords`, `"${kw}" 를 매일 수집에서 뺐습니다. 이미 모은 광고주는 남아 있습니다.`);
}

export async function superPowerlinkRun(ctx) {
  // 키워드가 많으면 한 번에 다 읽는 동안 화면이 멈춘다, 다시 읽을 목록에 올려 두고 5분 크론이 나눠 읽게 한다
  await P.requeueAll(ctx.db);
  const n = (await P.listKeywords(ctx.db)).length;
  const min = Math.ceil(n / P.KEYWORDS_PER_TICK) * 5;
  return back(`${HERE}#keywords`, `키워드 ${n}개를 다시 읽을 목록에 올렸습니다, 5분마다 ${P.KEYWORDS_PER_TICK}개씩, 약 ${min}분 안에 끝납니다.`);
}

// ---- 구글 시트 연결 ----
const feedUrl = (ctx, token) => `${new URL(ctx.url).origin}/powerlink/feed/${token}`;
function sheetPanel(ctx, token, cfg, st) {
  const hid = `<input type="hidden" name="_csrf" value="${esc(ctx.csrf)}" />`;
  // ① 바로 쓰기 (추천), 서비스 계정
  const status = cfg ? (st.error ? `<span class="badge badge-wait">${esc(st.error)}</span>`
      : st.at ? `<span class="badge badge-ok">정상</span> ${when(st.at)} 에 ${(st.rows | 0) - 1}곳 보냄 · 1시간마다 다시 보냅니다`
      : `<span class="badge badge-info">대기</span> 5분 안에 처음 보냅니다`) : "";
  const direct = `<h3>① 시트에 바로 써 넣기 <span class="badge badge-ok">추천</span></h3>
    ${cfg ? `<p>연결된 시트: <a href="https://docs.google.com/spreadsheets/d/${esc(cfg.id)}" target="_blank" rel="noopener noreferrer">열기</a> · 서비스 계정 <code>${esc(cfg.email)}</code></p>
      <p>${status}</p>
      <form method="post" action="${HERE}/sheet/push" class="pill-row">${hid}<button class="btn btn-primary btn-sm">지금 보내기</button></form>` : ""}
    <details${cfg ? "" : " open"}><summary>${cfg ? "연결 바꾸기" : "처음 한 번만 설정하기 (약 10분)"}</summary>
      <ol>
        <li><a href="https://console.cloud.google.com/" target="_blank" rel="noopener noreferrer">구글 클라우드 콘솔</a>에서 프로젝트를 하나 만들고,
          <b>Google Sheets API</b> 를 '사용' 으로 켭니다.</li>
        <li>[IAM 및 관리자] → [서비스 계정] → 계정을 하나 만들고, [키] 탭에서 <b>JSON 키</b>를 내려받습니다.</li>
        <li>내려받은 파일을 메모장으로 열어 내용을 통째로 아래 칸에 붙여 넣습니다.</li>
        <li>구글 시트를 새로 만들고, 오른쪽 위 [공유] 에서 키 파일 속 <code>client_email</code> 주소를 <b>편집자</b>로 추가합니다. 시트 주소를 아래에 넣습니다.</li>
      </ol>
      <form method="post" action="${HERE}/sheet" class="stack-form compact">${hid}
        <label>구글 시트 주소<input type="url" name="sheet" value="${cfg ? `https://docs.google.com/spreadsheets/d/${esc(cfg.id)}/edit` : ""}" required placeholder="https://docs.google.com/spreadsheets/d/…" /></label>
        <label>서비스 계정 JSON 키 ${cfg ? "<small>(바꿀 때만, 비워 두면 그대로)</small>" : ""}<textarea name="json" rows="4" maxlength="8000" placeholder='{"type": "service_account", ...}'${cfg ? "" : " required"}></textarea>
          <small>비밀키는 잠가서 저장하고 다시 보여 주지 않습니다.</small></label>
        <button class="btn btn-primary btn-sm">저장하고 바로 보내기</button>
      </form>
      ${cfg ? `<form method="post" action="${HERE}/sheet/clear" onsubmit="return confirm('시트 연결을 끊을까요? 시트에 이미 들어간 내용은 남습니다.')">${hid}<button class="btn btn-ghost btn-sm">연결 끊기</button></form>` : ""}
    </details>
    <p class="panel-hint">시트는 비공개로 둬도 됩니다. 1시간마다 통째로 다시 쓰는 탭은 둘입니다,
      <b>맨 왼쪽 '광고주' 탭</b>(원본 전체, 최근에 본 순 ${G.SHEET_ROWS.toLocaleString()}곳, 이메일·출처·영업 상태·하단 이메일 열까지 한 줄에 다),
      그리고 <b>'${G.CONTACT_TAB}' 탭</b>(그중 <b>이메일이 있는 곳만</b> 추린 영업용 한 장, 업체명·이메일·전화·문의 페이지·영업 상태만).
      수집 동의를 직접 받을 때만 '${G.EXTRA_TABS.needConsent}' · '${G.CONSENT_TAB}' 두 탭이 더 생깁니다(여기엔 손으로 입력하세요).
      자동으로 다시 쓰는 탭에 손으로 적은 것은 지워지니, 메모는 다른 탭('영업 진행' 등)에 하세요.</p>`;
  // ② 수식 한 줄, 설정 없이
  const formula = token ? `=IMPORTDATA("${feedUrl(ctx, token)}")` : "";
  const feed = `<h3>② 설정 없이 수식 한 줄로</h3>
    <p>구글 시트 A1 칸에 수식 한 줄만 넣으면 시트가 약 1시간마다 알아서 가져갑니다. 다만 <b>주소를 아는 누구나 볼 수 있습니다.</b></p>
    ${token ? `<p><input type="text" readonly value="${esc(formula)}" onclick="this.select()" style="width:100%" aria-label="구글 시트 수식" /></p>
      <form method="post" action="${HERE}/feed" onsubmit="return confirm('지금 시트에 연결된 옛 주소가 끊깁니다. 새로 만들까요?')">${hid}
        <button class="btn btn-ghost btn-sm">주소 새로 만들기(옛 주소 끊기)</button></form>`
      : `<form method="post" action="${HERE}/feed">${hid}<button class="btn btn-ghost btn-sm">수식 주소 만들기</button></form>`}`;
  return `<section class="panel" id="sheet"><h2 class="panel-title">구글 시트로 받기</h2>${direct}<hr />${feed}</section>`;
}

export async function superPowerlinkSheetSave(ctx) {
  const { env, db, form } = ctx;
  const r = await G.saveConfig(env, db, { sheet: form.get("sheet"), json: form.get("json") });
  if (r.error) return back(`${HERE}#sheet`, r.error, true);
  const p = await G.pushToSheet(env, db);
  if (p.error) return back(`${HERE}#sheet`, `저장했지만 시트에 쓰지 못했습니다, ${p.error}`, true);
  return back(`${HERE}#sheet`, `시트에 ${p.rows - 1}곳을 보냈습니다. 앞으로 1시간마다 저절로 다시 보냅니다.`);
}
export async function superPowerlinkSheetPush(ctx) {
  const p = await G.pushToSheet(ctx.env, ctx.db);
  if (p.error) return back(`${HERE}#sheet`, p.error, true);
  return back(`${HERE}#sheet`, p.skipped ? "연결된 시트가 없습니다." : `시트에 ${p.rows - 1}곳을 보냈습니다.`);
}
export async function superPowerlinkSheetClear(ctx) {
  await G.clearConfig(ctx.db);
  return back(`${HERE}#sheet`, "시트 연결을 끊었습니다. 시트에 이미 들어간 내용은 남아 있습니다.");
}

export async function superPowerlinkFeedToken(ctx) {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  await D.setSetting(ctx.db, P.FEED_KEY, b64uFromBytes(bytes));
  return back(`${HERE}#sheet`, "시트 연결 주소를 만들었습니다. 수식을 구글 시트에 붙여 넣으세요.");
}

// 🩺 카카오(다음) 수집 라이브 진단, 읽기 전용·민감정보 없음(광고 수 + 공개 SERP HTML 조각뿐).
//   다음 광고 화면 구조를 이 작업 환경에서 못 보기 때문에(프록시 차단), 세션이 라이브에서 파서를 맞추려고 읽는다.
//   noindex. 확인이 끝나면 지워도 된다(2026-12-06).
export async function powerlinkDaumDiag(ctx) {
  const { db } = ctx;
  let diag = {}; try { diag = JSON.parse((await D.getSetting(db, P.DAUM_DIAG_KEY)) || "{}"); } catch {}
  const on = await P.daumEnabled(db);
  const n = await D.first(db, "SELECT COUNT(*) AS c FROM powerlink_ads WHERE ad_types LIKE '%다음%'");
  return new Response(JSON.stringify({ enabled: on, daum_ads: (n && n.c | 0), diag }, null, 1), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" },
  });
}

/** 구글 시트가 부르는 주소, 로그인 없이, 주소 속 열쇠로만 연다. 1시간 동안 같은 결과를 캐시에서 준다. */
export async function powerlinkFeed(ctx) {
  const { db, params, url } = ctx;
  const want = await D.getSetting(db, P.FEED_KEY);
  const got = String(params.token || "");
  if (!want || got.length !== want.length || !timingSafeEqual(got, want))
    return new Response("not found", { status: 404, headers: { "cache-control": "no-store" } });
  const cache = typeof caches !== "undefined" && caches.default ? caches.default : null;
  const key = new Request(new URL(url).origin + "/powerlink/feed/" + got);
  if (cache) { const hit = await cache.match(key); if (hit) return hit; }
  const rows = await P.listAds(db, { limit: P.FEED_ROWS });
  const res = new Response(P.toCsv(rows, { bom: false }), { headers: {
    "content-type": "text/csv; charset=utf-8",
    "cache-control": `public, max-age=${P.FEED_CACHE_SEC}`,
    "x-robots-tag": "noindex",
  } });
  if (cache) await cache.put(key, res.clone()).catch(() => {});
  return res;
}

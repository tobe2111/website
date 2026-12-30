// 운영사 콘솔 첫 화면의 두 묶음: '오늘'(지금 할 일 · 숫자 · 날마다 쓴 돈 · 고객 · 연결)과 '키와 연결'.
// 숫자는 여기서 새로 계산하지 않는다. 매체 리포트의 값을 모으기만 한다(channelsPage.js homeSummary).
import { icon } from "./adsNav.js";
import { esc, kstStamp } from "./util.js";

const num = (n) => Math.round(Number(n) || 0);
const won = (n) => `${num(n).toLocaleString("ko-KR")}원`;
const pm = (n) => `${num(n) < 0 ? "-" : "+"}${Math.abs(num(n)).toLocaleString("ko-KR")}원`;
const tag = (text, tone = "") => `<span class="nx-tag${tone ? ` is-${tone}` : ""}">${esc(text)}</span>`;
const DAY = 86400000;
const md = (d) => `${Number(String(d).slice(5, 7))}월 ${Number(String(d).slice(8, 10))}일`;

// ---------- 연결 상태 ----------
// 하루 한 번 점검(watchMeta · watchGads)과 네이버 연결 점검이 남긴 결과를 읽기만 한다.
const parse = (v) => { try { return JSON.parse(v || "null"); } catch { return null; } };
const has = (env, ...names) => names.every((k) => String((env && env[k]) || "").trim());
export function connections(env, raw = {}, now = Date.now()) {
  const watch = (w, hours = 48) => (w && w.at && now - Date.parse(w.at) < hours * 3600000 ? w : null);
  const row = (id, name, mark, ready, w) => {
    const bad = w && Array.isArray(w.problems) ? w.problems.filter(Boolean) : [];
    if (!ready) return { id, name, mark, tone: "", label: "안 넣음", text: "키를 넣으면 켜져요" };
    if (bad.length) return { id, name, mark, tone: "bad", label: "확인 필요", text: String(bad[0]), problem: String(bad[0]) };
    if (w) return { id, name, mark, tone: "ok", label: "연결됨", text: `${kstStamp(w.at, { year: false })} 확인` };
    return { id, name, mark, tone: "", label: "키 있음", text: "아직 확인한 기록이 없어요" };
  };
  const nv = parse(raw.naver);
  const nvW = nv && nv.at ? { at: nv.at, problems: (nv.rows || []).filter((r) => r && r.s === "fail").map((r) => `${r.label}: ${r.msg}`) } : null;
  // 네이버 분석은 매일 자동 실행이 고객별 키로 돌린다: 여기 대행사 키가 비어 있어도 이틀 안에 돌았으면 멀쩡한 것
  const ran = Date.parse(raw.naverRun || ""), nads = (r) => (r.label === "안 넣음" && now - ran < 48 * 3600000
    ? { ...r, tone: "ok", label: "잘 돌아요", text: `${kstStamp(raw.naverRun, { year: false })} 자동 분석` } : r);
  const toss = has(env, "TOSS_CLIENT_KEY", "TOSS_SECRET_KEY"), tossTest = /^test_/.test(String((env && env.TOSS_CLIENT_KEY) || ""));
  return [
    row("meta", "메타 광고", "M", has(env, "META_ACCESS_TOKEN"), watch(parse(raw.meta))),
    nads(row("nads", "네이버 광고", "N", has(env, "NAVER_ADS_API_KEY", "NAVER_ADS_SECRET"), watch(nvW, 24 * 30))),
    row("gads", "구글 광고", "G", has(env, "GOOGLE_ADS_CLIENT_ID", "GOOGLE_ADS_CLIENT_SECRET", "GOOGLE_ADS_REFRESH_TOKEN"), watch(parse(raw.gads))),
    row("kakao", "카카오 지도와 로그인", "K", has(env, "KAKAO_REST_KEY")),
    row("naver", "네이버 검색과 지도", "N", has(env, "NAVER_SEARCH_ID", "NAVER_SEARCH_SECRET")),
    { ...row("toss", "토스 결제", "T", toss), ...(toss && tossTest ? { label: "시험용", tone: "warn", text: "시험 키라 실제 돈은 빠지지 않아요" } : {}) },
    row("ai", "AI 질문", "A", has(env, "ANTHROPIC_API_KEY")),
    row("auto", "자동 실행", "H", has(env, "GITHUB_ACTIONS_TOKEN")),
    row("urdeal", "유어딜 조회", "U", has(env, "URDEAL_LOOKUP_KEY")),
  ];
}
const mark = (m) => `<span class="nx-mk nx-mk-${m}" aria-hidden="true">${m}</span>`;

// ---------- 오늘 ----------
// 할 일 하나: { n, label, big, why, btn, href, tone, ic }. 배열 순서가 곧 급한 순서다.
const todoLink = (t) => `<a href="${esc(t.href)}" class="super-todo-item"><b>${t.n}</b><span>${esc(t.label)}</span></a>`;
function nowBlock(t) {
  if (!t) return `<section class="nx-now is-calm"><div class="nx-now-tx"><small>지금 할 일</small><h2>지금 처리할 일이 없습니다</h2>
    <p>충전 승인도, 오늘 연락할 영업도, 광고 승인 대기도 없어요. 새 일이 생기면 여기에 가장 먼저 보여 드려요.</p></div>
    <a class="nx-btn is-white" href="/super/channels">광고 결과 보기</a></section>`;
  return `<section class="nx-now"><div class="nx-now-tx"><small>지금 할 일</small><h2>${esc(t.big)}</h2><p>${esc(t.why)}</p></div>
    <a class="nx-btn is-white" href="${esc(t.href)}">${esc(t.btn)}</a></section>`;
}

// 날마다 쓴 돈: 네이버는 날짜별 기록이 있고, 구글 · 메타는 리포트에 날짜별 값이 들어온 만큼만 더한다.
const SERIES = [["n", "네이버"], ["g", "구글"], ["m", "메타"]];
// H: 그림 높이. 옆 칸(다음 할 일)이 길면 그만큼 키워 아래에 빈 자리가 남지 않게 한다
export function dayChart(days, H = 248) {
  const list = (days || []).filter((d) => d && d.d);
  if (list.length < 2) return "";
  const sum = (d) => SERIES.reduce((s, [k]) => s + (Number(d[k]) || 0), 0);
  const top = Math.max(...list.map(sum), 1);
  const unit = 10 ** Math.floor(Math.log10(top)), step = [1, 2, 2.5, 5, 10].map((x) => x * unit / 2).find((x) => top / x <= 5) || unit;
  const max = Math.ceil(top / step) * step, y = (v) => (v / max * H).toFixed(1);
  const short = (v) => (v >= 10000 ? `${(v / 10000).toLocaleString("ko-KR", { maximumFractionDigits: 1 })}만` : num(v).toLocaleString("ko-KR"));
  const used = SERIES.filter(([k]) => list.some((d) => Number(d[k]) > 0));
  let grid = "";
  for (let v = 0; v <= max + 1; v += step) grid += `<div class="nx-gl" style="bottom:${y(v)}px"><em>${v ? short(v) : 0}</em></div>`;
  // 휴대폰은 폭이 좁아 막대가 실처럼 얇아진다: 최근 14일만 보이게 앞날에 표시를 붙인다(콘솔 스타일이 숨김)
  const cut = list.length > 16 ? list.length - 14 : 0;
  const cols = list.map((d, i) => { let at = 0;
    const tip = [md(d.d), won(sum(d)), ...(used.length > 1 ? used.map(([k, l]) => `${l} ${won(d[k])}`) : [])].join(" · ");
    return `<div${i < cut ? ' class="nx-old"' : ""} style="height:${H}px" title="${esc(tip)}">${used.map(([k]) => { const h = Number(d[k]) || 0; if (!h) return ""; const s = `<i class="nx-s-${k}" style="bottom:${y(at)}px;height:${y(h)}px"></i>`; at += h; return s; }).join("")}</div>`; }).join("");
  const axis = (l, cls) => `<div class="nx-ax${cls}"><span>${md(l[0].d)}</span><span>${md(l[Math.floor((l.length - 1) / 2)].d)}</span><span>${md(l[l.length - 1].d)}</span></div>`;
  return `<div class="nx-ch" style="height:${H}px" role="img" aria-label="${esc(`${md(list[0].d)}부터 ${md(list[list.length - 1].d)}까지 날마다 쓴 광고비. 가장 많이 쓴 날 ${won(top)}`)}">${grid}<div class="nx-cols">${cols}</div></div>
    ${axis(list, cut ? " nx-ax-l" : "")}${cut ? axis(list.slice(cut), " nx-ax-s") : ""}
    <p class="nx-leg">${used.map(([k, l]) => `<span><i class="nx-s-${k}"></i>${l}</span>`).join("")}</p>`;
}

// 어느 매체가 중간에 끝나거나 늦게 시작하면 까닭을 묻게 되므로, 기록이 있는 날짜를 그대로 적는다
export function chartNote(days) {
  const list = (days || []).filter((d) => d && d.d), last = list.length ? list[list.length - 1].d : "", first = list.length ? list[0].d : "";
  const gap = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
  const out = SERIES.flatMap(([k, l]) => {
    const on = list.filter((d) => Number(d[k]) > 0).map((d) => d.d);
    if (!on.length) return [];
    const end = on[on.length - 1], start = on[0];
    return [...(gap(first, start) > 2 ? [`${l} 기록은 ${md(start)}부터 있어요.`] : []), ...(gap(end, last) > 2 ? [`${l} 광고비는 ${md(end)}까지 나갔어요.`] : [])];
  });
  return out.length ? `<p class="nx-note">${out.join(" ")}</p>` : "";
}

const STATE = { bad: "고쳐야 해요", warn: "봐 주세요", ok: "잘 돌아요" };
export function customerRows(list) {
  return `<div class="table-scroll"><table class="nx-tb"><thead><tr><th scope="col">광고주</th><th scope="col" class="l">상태</th><th scope="col" class="l nx-wide">지금 상황</th><th scope="col" class="nx-wide">쓴 돈</th><th scope="col">남은 돈</th></tr></thead><tbody>${list.map((r) => `<tr>
    <td><a href="${esc(r.link)}">${esc(r.name)}</a></td><td class="l">${tag(r.word || r.why === "광고가 멈췄어요" ? "멈춤" : STATE[r.tone] || STATE.ok, r.tone)}</td><td class="l nx-wide nx-sub">${esc(r.why)}</td>
    <td class="n nx-wide">${won(r.cost)}</td><td class="n${r.profit == null ? " nx-sub" : r.profit < 0 ? " is-minus" : " is-plus"}">${r.profit == null ? "계산 전" : pm(r.profit)}</td></tr>`).join("")}</tbody></table></div>`;
}

export function todayTab({ todo = [], ads = null, chatOpen = 0, conn = [], auto = [], now = Date.now() } = {}) {
  const [first, ...rest] = todo;
  const days = (ads && ads.days) || [], look = ads ? ads.look : 0;
  const kpi = (k, v, s, cls = "") => `<div class="nx-kpi${cls}"><dt>${k}</dt><dd>${v}</dd><dd class="nx-kpi-s">${s}</dd></div>`;
  const kpis = ads && ads.n ? `<dl class="nx-kpis">
      ${kpi("최근 한 달 쓴 돈", won(ads.cost), "매체마다 가장 최근 분석 기준")}
      ${kpi("광고로 남은 돈", ads.profitN ? pm(ads.profit) : "계산 전", ads.profitN ? `마진율을 아는 ${ads.profitN}곳의 합계` : "마진율을 넣으면 보여요", ads.profitN ? " is-dark" : " is-dark is-none")}
      ${kpi("광고주", `${ads.n}곳`, look ? `봐 줄 곳 ${look}곳` : "모두 잘 돌고 있어요")}
      ${kpi("기다리는 상담", `${chatOpen}건`, chatOpen ? "답을 기다리고 있어요" : "모두 답했어요")}
    </dl>` : "";
  const chart = dayChart(days, Math.min(420, Math.max(220, rest.length * 46 + (auto.length ? auto.length * 26 + 42 : 0) - 58)));
  const list = rest.length ? `<div class="super-todo">${rest.map(todoLink).join("")}</div>` : `<p class="nx-sub">${first ? "이것 말고 챙길 일은 없어요." : "오늘 챙길 일이 없어요."}</p>`;
  const stamps = auto.length ? `<div class="nx-auto"><b>콘솔이 저절로 한 일</b>${auto.map((a) => `<div>${icon(a.ok ? "check" : "circle-alert", 15)}<span>${esc(a.label)}</span><time>${esc(a.when)}</time></div>`).join("")}</div>` : "";
  const bad = conn.filter((c) => c.tone === "bad"), shown = [...bad, ...conn.filter((c) => c.tone !== "bad")].slice(0, 5);
  return `${nowBlock(first)}
    ${kpis}
    <div class="nx-g21">
      <section class="panel"><h2 class="panel-title">날마다 쓴 돈</h2>${chart ? `${chart}${chartNote(days)}` : `<p class="nx-sub">날짜별 기록이 이틀 넘게 쌓이면 여기에 그래프가 생겨요.</p>`}</section>
      <section class="panel"><h2 class="panel-title">다음 할 일${rest.length ? ` <span class="nx-cnt">${rest.length}</span>` : ""}</h2>${list}${stamps}</section>
    </div>
    <div class="nx-g21">
      <section class="panel"><h2 class="panel-title">광고주 <a class="nx-lk" href="/super/channels">모두 보기</a></h2>${ads && ads.list.length ? customerRows(ads.list) : `<p class="nx-sub">아직 분석 결과가 있는 광고주가 없어요. <a href="/super/ads">네이버 광고</a>에서 첫 광고주를 넣어 주세요.</p>`}</section>
      <section class="panel"><h2 class="panel-title">연결 <a class="nx-lk" href="#s-keys" data-goto="keys">키와 연결</a></h2>
        <ul class="nx-conn">${shown.map((c) => `<li><a href="#k-${c.id}" data-goto="keys">${mark(c.mark)}<span><b>${esc(c.name)}</b><small>${esc(c.text)}</small></span>${tag(c.label, c.tone)}</a></li>`).join("")}</ul></section>
    </div>`;
}

// ---------- 키와 연결 ----------
// 서비스마다 한 칸: 어디서 받는지 순서대로 → 붙여넣기 → 저장 → 확인. 모두 같은 /super/keys 로 보낸다(빈 칸은 그대로 둠).
const GROUPS = [
  { id: "meta", keys: ["META_ACCESS_TOKEN", "META_APP_SECRET", "META_SANDBOX_TOKEN"], use: "메타 광고를 매일 분석하고, 승인한 것만 반영할 때 써요.", site: ["business.facebook.com", "https://business.facebook.com/settings/system-users"],
    steps: ["메타 비즈니스 설정에서 <b>시스템 사용자</b>를 열어요.", "<b>토큰 생성</b>을 누르고 ads_read 와 ads_management 를 켜요.", "새로 나온 <b>가장 긴 값</b>을 복사해 아래에 붙여넣어요."], check: ["link", "/super/meta/check"] },
  { id: "nads", keys: ["NAVER_ADS_API_KEY", "NAVER_ADS_SECRET", "NAVER_ADS_CUSTOMER_ID"], use: "네이버 광고를 읽고, 승인한 것만 반영할 때 써요.", site: ["searchad.naver.com", "https://searchad.naver.com"],
    steps: ["대행사 계정으로 네이버 검색광고에 들어가요.", "<b>도구</b>에서 <b>API 사용 관리</b>를 열어요.", "라이선스, 비밀키, 고객번호 세 값을 차례로 옮겨요."], check: ["post", "/super/ads/connection-check"] },
  { id: "gads", keys: ["GOOGLE_ADS_CLIENT_ID", "GOOGLE_ADS_CLIENT_SECRET", "GOOGLE_ADS_REFRESH_TOKEN", "GOOGLE_ADS_LOGIN_CUSTOMER_ID", "GOOGLE_ADS_DEVELOPER_TOKEN"], use: "구글 광고를 매일 분석하고, 승인한 것만 반영할 때 써요.", site: ["console.cloud.google.com", "https://console.cloud.google.com/apis/credentials"],
    steps: ["구글 클라우드의 <b>사용자 인증 정보</b>를 열어요.", "OAuth 클라이언트 ID 와 보안 비밀을 복사해요.", "관리자 계정으로 받은 갱신 토큰과 관리자 계정 번호를 넣어요."], check: ["post", "/super/gads/check"] },
  { id: "kakao", keys: ["KAKAO_REST_KEY", "KAKAO_CLIENT_SECRET"], use: "가게 이름으로 주소와 전화를 찾고, 카카오로 로그인할 때 써요.", site: ["developers.kakao.com", "https://developers.kakao.com"],
    steps: ["카카오 개발자센터에서 <b>내 애플리케이션</b>을 열어요.", "<b>앱 키</b>에서 REST API 키를 복사해요."] },
  { id: "naver", keys: ["NAVER_SEARCH_ID", "NAVER_SEARCH_SECRET", "NAVER_HUB_ID", "NAVER_HUB_SECRET", "NAVER_MAP_CLIENT_SECRET"], use: "네이버에서 가게를 찾고, 검색 수요와 지도 좌표를 볼 때 써요.", site: ["console.ncloud.com", "https://console.ncloud.com"],
    steps: ["칸마다 받는 곳이 달라요. 칸 아래 적힌 주소에서 받아요.", "아이디와 비밀키는 같은 곳에서 받은 짝으로 넣어요."] },
  { id: "toss", keys: ["TOSS_CLIENT_KEY", "TOSS_SECRET_KEY"], use: "홈페이지 고객에게 카드로 돈을 받을 때 써요.", site: ["developers.tosspayments.com", "https://developers.tosspayments.com"],
    steps: ["토스페이먼츠 개발자센터에서 <b>API 키</b>를 열어요.", "<b>API 개별 연동 키</b>의 클라이언트 키와 시크릿 키를 함께 넣어요."] },
  { id: "ai", keys: ["ANTHROPIC_API_KEY"], use: "광고 보고서에서 궁금한 것을 물어볼 때 써요.", site: ["console.anthropic.com", "https://console.anthropic.com"], steps: ["API Keys 화면에서 키를 만들어요.", "sk-ant- 로 시작하는 값을 붙여넣어요."] },
  { id: "auto", keys: ["GITHUB_ACTIONS_TOKEN"], use: "매일 아침 광고 분석을 제때 시작할 때 써요.", site: ["github.com", "https://github.com/settings/personal-access-tokens"], steps: ["깃허브에서 Fine-grained token 을 새로 만들어요.", "칸 아래 적힌 저장소와 권한을 그대로 골라요."] },
  { id: "urdeal", keys: ["URDEAL_LOOKUP_KEY"], use: "파워링크 광고주의 이메일을 찾을 때 써요.", steps: ["유어딜 서버에 넣은 조회 전용 열쇠와 같은 값을 넣어요."] },
];
// 어느 값을 복사해야 하는지 모양으로 보여 준다(예시 글자, 실제 값 아님). 짧은 값을 잘못 붙이는 일이 가장 잦았다.
const META_SHAPE = `<div class="nx-shape"><p>메타 화면에는 값이 셋 있어요</p>
  <div><small>앱 ID, 숫자 15~16자</small><code>1234…</code></div><div><small>앱 시크릿, 32자</small><code>a1b2c3d4…</code></div>
  <div class="is-on"><small>토큰, 200자 안팎. <b>이 값이에요</b></small><code>EAAB…</code></div></div>`;

export function keysTab({ rows, env, conn, csrf }) {
  const byName = new Map(rows.map((r) => [r[0], r])), cOf = new Map(conn.map((c) => [c.id, c]));
  const known = new Set(GROUPS.flatMap((g) => g.keys)), left = rows.filter((r) => !known.has(r[0])).map((r) => r[0]);
  const groups = left.length ? [...GROUPS, { id: "etc", keys: left, use: "그 밖의 열쇠예요.", steps: [] }] : GROUPS;
  const field = ([name, label, re, help, hint]) => { const secret = String((env && env[name]) || "").trim() && !hint;
    return `<div class="nx-fd"><label for="key-${name}">${esc(label)}</label>${hint ? `<span class="badge badge-ok">저장됨 ${esc(hint)}</span>` : secret ? `<span class="badge badge-ok">서버에 있음</span>` : ""}
      <input id="key-${name}" type="text" name="${name}" placeholder="${hint ? "바꾸려면 새 값을 붙여넣으세요" : "여기에 붙여넣기"}" autocomplete="off" autocapitalize="off" spellcheck="false" data-key="${esc(re.source)}" data-flags="${re.flags}" aria-describedby="kh-${name}" />
      <p class="nx-say" role="status" hidden></p><small id="kh-${name}">${esc(help)}</small></div>`; };
  const panel = (g) => { const c = cOf.get(g.id) || { mark: "+", name: "그 밖의 열쇠", tone: "", label: "", text: "" }, mine = g.keys.map((k) => byName.get(k)).filter(Boolean), saved = mine.filter((r) => r[4]);
    const check = !g.check || c.label === "안 넣음" ? "" : g.check[0] === "link" ? `<a class="btn btn-ghost btn-sm" href="${g.check[1]}">연결 확인</a>`
      : `<form method="post" action="${g.check[1]}" class="inline-form"><button class="btn btn-ghost btn-sm">연결 확인</button></form>`;
    return `<section class="panel nx-key" id="k-${g.id}"><h2 class="nx-key-h">${mark(c.mark)}<span><b>${esc(c.name)}</b><small>${esc(g.use)}</small></span>${c.label ? tag(c.label, c.tone) : ""}</h2>
      ${c.problem ? `<div class="nx-box is-bad"><b>연결을 확인해 주세요</b><p>${esc(c.problem)}</p></div>` : ""}
      <div class="nx-key-b"><div class="nx-how"><h3>받는 곳</h3>
        ${g.steps.length ? `<ol>${g.steps.map((s) => `<li>${s}</li>`).join("")}</ol>` : ""}
        ${g.site ? `<a class="btn btn-ghost btn-sm" href="${g.site[1]}" target="_blank" rel="noopener">${esc(g.site[0])} 열기 ${icon("external-link", 14)}</a>` : ""}
        ${g.id === "meta" ? META_SHAPE : ""}</div>
      <form method="post" action="/super/keys" class="key-form" data-once><input type="hidden" name="_csrf" value="${esc(csrf)}" /><h3>붙여넣기</h3>
        ${mine.map(field).join("")}
        <div class="nx-act"><button class="btn btn-primary">열쇠 저장</button><small>빈 칸은 그대로 둬요. 지워지지 않아요.${g.id === "kakao" ? " 저장하기 전에 카카오에 한 번 물어봐요." : ""}</small></div></form></div>
      ${check || saved.length ? `<div class="nx-key-f">${check}${saved.length ? `<details class="key-clear-box"><summary>저장된 열쇠 지우기</summary><p>지우면 그 기능이 바로 꺼져요. 하나씩, 확인을 거쳐 지워요.</p>
        ${saved.map(([name, label, , , hint]) => `<form method="post" action="/super/keys" class="inline-form" data-confirm="${esc(label)} (${esc(hint)}…)을 지울까요? 지우면 그 기능이 바로 꺼지고, 다시 쓰려면 원래 값을 새로 붙여넣어야 합니다.">
          <input type="hidden" name="_csrf" value="${esc(csrf)}" /><input type="hidden" name="clear_${name}" value="1" /><button class="btn btn-ghost btn-xs">${esc(label)} 지우기</button></form>`).join(" ")}</details>` : ""}</div>` : ""}</section>`; };
  const okN = conn.filter((c) => c.tone === "ok").length, badN = conn.filter((c) => c.tone === "bad").length;
  return `<div class="nx-hd"><h2>키와 연결</h2><p>${badN ? `확인할 연결이 ${badN}곳 있어요` : okN ? "끊긴 연결이 없어요" : "필요한 것만 넣으면 돼요"}. 지도·카카오 로그인·토스 결제 열쇠는 아래 칸에 붙여넣으면 바로 켜져요.</p></div>
    <div class="nx-keys" data-keys><ul class="nx-keylist">${groups.map((g) => { const c = cOf.get(g.id) || { mark: "+", name: "그 밖의 열쇠", tone: "", label: "" };
      return `<li><a href="#k-${g.id}">${mark(c.mark)}<b>${esc(c.name)}</b>${c.label ? tag(c.label, c.tone) : ""}</a></li>`; }).join("")}</ul>
    <div class="nx-keybody">${groups.map(panel).join("")}</div></div>`;
}

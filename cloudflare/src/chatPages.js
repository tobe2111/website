// 운영사 상담함 — 챗봇에서 넘어온 문의를 읽고 답한다 (chat.js).
//
// 앱 공용 스타일(app.css)의 기존 부품(panel · btn · stack-form · badge)만 쓴다.
// 대화 말풍선만 css/chat.css 의 .ytc-admin 아래에 따로 둔다 — app.css 6천 줄에 손대지 않으려는 것이다.
import * as C from "./chat.js";
import * as D from "./db.js";
import { esc, cap, EMAIL_RE } from "./util.js";
import { layout, flash, assetUrl } from "./render.js";
import { html, back } from "./http.js";
import { aiReady, gateMode, FRIEND_LABEL } from "./chat.js";
import { emailEnabled } from "./email.js";

const HERE = "/super/chat";
const STATUS = { bot: ["AI 대화만", "badge-info"], kakao: ["카톡으로 연결", "badge-ok"], open: ["답변 필요", "badge-wait"], answered: ["답변함", "badge-ok"], done: ["끝냄", "badge-info"] };
const badge = (s) => { const [t, c] = STATUS[s] || [s, "badge-info"]; return `<span class="badge ${c}">${esc(t)}</span>`; };
const when = (v) => esc(String(v || "").slice(5, 16).replace("-", "/"));
const head = () => `<link rel="stylesheet" href="${assetUrl("/css/chat.css")}" />`;
const page = (ctx, title, body) => html(layout({ title, console: "super", user: ctx.user, body, csrf: ctx.csrf, head: head() }), 200, { "cache-control": "no-store" });

export async function superChat(ctx) {
  const { db, env, query, csrf } = ctx;
  const filter = ["open", "kakao", "bot", "done", "all"].includes(query.get("f")) ? query.get("f") : "open";
  const [rows, n, s] = await Promise.all([C.listThreads(db, { filter }), C.counts(db), C.chatSettings(db)]);
  const tabs = [["open", `답변할 문의 ${n.open}`], ["kakao", "카톡으로 연결"], ["bot", "AI 대화만"], ["done", "끝낸 문의"], ["all", "전체"]]
    .map(([k, t]) => `<a class="btn btn-sm ${k === filter ? "btn-primary" : "btn-ghost"}" href="${HERE}?f=${k}">${esc(t)}</a>`).join(" ");
  const list = rows.length ? `<ul class="ytc-admin-list">${rows.map((t) => `<li><a href="${HERE}/${esc(t.id)}">
      <span>${badge(t.status)} <b>${esc(t.name || t.email || "방문자")}</b>
        ${t.status !== "bot" && t.visitor_unread ? `<span class="side-badge">${t.visitor_unread | 0}</span>` : ""}</span>
      <span class="ytc-admin-q">${esc(cap(String(t.last_q || "").replace(/\s+/g, " "), 90) || "(질문 없음)")}</span>
      <small>${when(t.updated_at)} · 질문 ${t.q_count | 0}번 · AI ${t.ai_count | 0}번 · ${esc(t.page || "")}${t.kakao_how ? ` · ${esc(FRIEND_LABEL[t.kakao_how] || "")}` : ""}</small>
    </a></li>`).join("")}</ul>`
    : `<p class="empty">${filter === "open" ? "답할 문의가 없습니다." : "대화가 없습니다."}</p>`;

  const gate = gateMode(env, s);
  const kErr = await D.getSetting(db, C.KAKAO_ERR_KEY).catch(() => "");
  const kErrRecent = kErr && Date.now() - Date.parse(String(kErr).replace(" ", "T") + "Z") < 7 * 86400000;
  const warn = [
    gate === "kakao" && kErrRecent ? `<b>카카오 채널 친구 확인이 실패하고 있습니다(마지막 ${esc(String(kErr).slice(5, 16))}).</b> 친구 추가가 강제라 이 동안 아무도 상담원 연결로 넘어가지 못합니다.
      카카오 개발자 사이트(developers.kakao.com) → 내 애플리케이션에서 ① 카카오톡 채널 → 이 앱에 채널(${esc(s.channel)}) 연결 ② 카카오 로그인 → 동의항목 → '카카오톡 채널 추가 상태 및 내역' 켜기를 확인하세요.` : "",
    !aiReady(env) ? "AI 열쇠(Anthropic API 키)가 없어 직접 쓴 질문에는 답하지 못하고 문의로 돌립니다. <a href=\"/super#s-keys\">운영사 콘솔 → 열쇠</a>에서 넣으세요." : "",
    gate === "link" ? "카카오 REST API 키가 없어 친구 추가를 <b>강제하지 못하고 있습니다</b> — 지금은 '채널 추가' 버튼을 누르기만 하면 넘어갑니다. <a href=\"/super#s-keys\">운영사 콘솔 → 열쇠</a>에 카카오 REST API 키를 넣으면 카카오에 직접 물어 친구만 통과시킵니다." : "",
    gate === "none" ? "카카오톡 채널 ID 가 비어 있어 친구 추가 단계를 건너뜁니다." : "",
    !emailEnabled(env) ? "메일 발송(RESEND_API_KEY · MAIL_FROM)이 설정되지 않아 새 문의 알림과 답변 메일이 나가지 않습니다. 답변은 방문자가 상담창을 다시 열어야 보입니다." : "",
  ].filter(Boolean);

  const settings = `<details class="panel panel-fold" id="settings"><summary class="panel-title">상담창 설정</summary>
    <form method="post" action="${HERE}/settings" class="stack-form compact">
      <input type="hidden" name="_csrf" value="${esc(csrf)}" />
      <label class="check"><input type="checkbox" name="enabled" value="1"${s.enabled ? " checked" : ""} /> 회사 사이트에 상담창 띄우기</label>
      <div class="form-two">
        <label>카카오톡 채널 ID<input type="text" name="channel" value="${esc(s.channel)}" maxlength="40" placeholder="_AITdn" />
          <small>pf.kakao.com/<b>_AITdn</b> 의 굵은 부분. 문의를 남기기 전에 이 채널 친구 추가를 확인합니다.</small></label>
        <label>새 문의 알림 받을 메일<input type="email" name="notify" value="${esc(s.notify)}" maxlength="120" /></label>
      </div>
      <fieldset class="form-two"><legend>상담 운영시간 — 홈 화면의 "지금 운영 중 / 오전 10:00부터 운영해요" 에 씁니다</legend>
        <label>시작<input type="time" name="open" value="${esc(s.hours.open)}" required /></label>
        <label>끝<input type="time" name="close" value="${esc(s.hours.close)}" required /></label>
        <label>점심(비우면 없음)<input type="text" name="lunch" value="${esc(s.hours.lunch)}" maxlength="11" placeholder="12:00-13:00" /></label>
        <label class="check"><input type="checkbox" name="weekend" value="1"${s.hours.weekend ? " checked" : ""} /> 주말에도 운영</label>
        <small>공휴일은 따로 따지지 않습니다(평일 공휴일에도 '운영 중' 으로 보입니다).</small>
      </fieldset>
      <label>AI 에게 더 알려 줄 것 (선택)<textarea name="extra" rows="5" maxlength="4000" placeholder="예) 12월 31일까지 신청하면 첫 달 이용료 무료 — 사이트에 없는 안내만 적으세요">${esc(s.extra)}</textarea>
        <small>AI 는 판매 페이지 · 환불 정책 본문과 여기 적은 것만 근거로 답합니다. 적지 않은 금액 · 약속은 말하지 않습니다.</small></label>
      <label>하루 AI 답변 상한 (사이트 전체)<input type="number" name="site_max" value="${esc(s.siteMax)}" min="10" max="100000" />
        <small>한 번 답에 약 20~40원 정도 듭니다(질문 길이에 따라 다름). 넘으면 그날은 문의 남기기로만 안내합니다.</small></label>
      <button class="btn btn-primary btn-sm">저장</button>
    </form></details>`;

  const body = `<section class="dash dash-shell"><div class="container">
    <div class="dash-head"><div><h1 class="dash-title">챗봇 상담함</h1>
      <p class="dash-sub">상담원 연결은 카카오톡 채널 1:1 채팅으로 갑니다(답은 카카오 채널 관리자 앱에서). 여기에는 카톡이 어려운 분이 남긴 문의와, 어느 갈래에서 카톡으로 넘어갔는지가 쌓입니다</p></div>
      <div class="dash-head-actions"><a href="/super" class="btn btn-ghost btn-sm">운영사 콘솔</a></div></div>
    ${flash(query.get("msg") || "", query.get("err") ? "err" : "ok")}
    ${warn.length ? `<div class="flash flash-err">${warn.map((w) => `<p>${w}</p>`).join("")}</div>` : ""}
    <div class="kpi-sec"><div class="kpi-grid">
      <div class="kpi"><span class="kpi-k">답변할 문의</span><b class="kpi-v">${n.open}</b><span class="kpi-u">건</span></div>
      <div class="kpi"><span class="kpi-k">최근 7일 대화</span><b class="kpi-v">${n.week}</b><span class="kpi-u">건</span></div>
      <div class="kpi"><span class="kpi-k">최근 7일 AI 답변</span><b class="kpi-v">${n.weekAi}</b><span class="kpi-u">건</span></div>
      <div class="kpi"><span class="kpi-k">최근 7일 카톡 상담 연결</span><b class="kpi-v">${n.weekKakao}</b><span class="kpi-u">건</span></div>
    </div></div>
    <div class="panel"><p>${tabs}</p>${list}</div>
    ${settings}
  </div></section>`;
  return page(ctx, "챗봇 상담함", body);
}

export async function superChatThread(ctx) {
  const { db, params, csrf, query } = ctx;
  const t = await C.threadFor(db, params.id);
  if (!t) return back(HERE, "대화를 찾지 못했습니다(1년이 지나 지워졌을 수 있습니다).", true);
  const msgs = await C.messagesFor(db, t.id, 500);
  const who = { user: "방문자", bot: "AI", staff: "담당자", system: "안내", note: "메모(방문자에게 안 보임)" };
  const bubbles = msgs.map((m) => {
    let x = {};
    try { x = m.extra ? JSON.parse(m.extra) : {}; } catch {}
    return `<div class="ytc-admin-msg ytc-admin-msg--${esc(m.role)}"><small>${esc(who[m.role] || m.role)} · ${when(m.created_at)}${x.inquiry ? " · <b>문의</b>" : ""}${x.intent === "inquiry" && m.role === "bot" ? " · 문의로 안내" : ""}${x.fail ? ` · 오류(${esc(x.fail)})` : ""}</small><p>${esc(m.body)}</p></div>`;
  }).join("");
  const contact = t.email || t.phone ? `<dl class="ytc-admin-who">
      <div><dt>이름 · 소속</dt><dd>${esc(t.name || "-")}</dd></div>
      <div><dt>이메일</dt><dd><a href="mailto:${esc(t.email)}">${esc(t.email)}</a></dd></div>
      <div><dt>휴대폰</dt><dd><a href="tel:${esc(t.phone)}">${esc(D.formatPhone(t.phone))}</a></dd></div>
      <div><dt>카카오톡 채널</dt><dd>${esc(FRIEND_LABEL[t.kakao_how] || "확인 안 함")}</dd></div>
      <div><dt>들어온 화면</dt><dd>${esc(t.page || "-")}</dd></div></dl>`
    : `<p class="panel-hint">아직 문의를 남기지 않은 대화입니다(연락처 없음). 답을 적어도 방문자가 상담창을 다시 열 때만 보입니다.</p>`;
  const body = `<section class="dash dash-shell"><div class="container narrow">
    <p><a href="${HERE}">← 상담함</a></p>
    <div class="dash-head"><div><h1 class="dash-title">${esc(t.name || t.email || "방문자")} ${badge(t.status)}</h1>
      <p class="dash-sub">시작 ${when(t.created_at)} · AI 답변 ${t.ai_count | 0}번</p></div></div>
    ${flash(query.get("msg") || "", query.get("err") ? "err" : "ok")}
    <div class="panel">${contact}</div>
    <div class="panel ytc-admin">${bubbles || "<p class=\"empty\">메시지가 없습니다.</p>"}</div>
    <div class="panel">
      <form method="post" action="${HERE}/${esc(t.id)}/reply" class="stack-form">
        <input type="hidden" name="_csrf" value="${esc(csrf)}" />
        <label>답변<textarea name="body" rows="5" maxlength="4000" required placeholder="방문자에게 보낼 답을 적으세요. ${t.email ? "메일로도 함께 갑니다." : "연락처가 없어 상담창에만 보입니다."}"></textarea></label>
        <button class="btn btn-primary">답변 보내기</button>
      </form>
      <form method="post" action="${HERE}/${esc(t.id)}/note" class="stack-form compact" style="margin-top:16px">
        <input type="hidden" name="_csrf" value="${esc(csrf)}" />
        <label>내부 메모 (방문자에게 안 보임)<input type="text" name="body" maxlength="2000" placeholder="예) 12/3 전화 통화함 — 다음 주 견적 회신" /></label>
        <button class="btn btn-ghost btn-sm">메모 남기기</button>
      </form>
      <form method="post" action="${HERE}/${esc(t.id)}/status" style="margin-top:16px">
        <input type="hidden" name="_csrf" value="${esc(csrf)}" />
        ${t.status === "done"
          ? `<button class="btn btn-ghost btn-sm" name="status" value="open">다시 열기</button>`
          : `<button class="btn btn-ghost btn-sm" name="status" value="done">이 문의 끝내기</button>`}
      </form>
    </div>
  </div></section>`;
  return page(ctx, "상담 대화", body);
}

export async function superChatReply(ctx) {
  const { db, env, params, form, user, url } = ctx;
  const r = await C.staffReply(env, db, params.id, form.get("body"), { staffName: (user && user.name) || "", origin: url.origin });
  if (!r.ok) return back(`${HERE}/${params.id}`, r.error, true);
  return back(`${HERE}/${params.id}`, r.mailed ? "답변을 보냈습니다 — 메일로도 갔습니다." : "답변을 남겼습니다. 방문자가 상담창을 다시 열면 보입니다.");
}
export async function superChatNote(ctx) {
  const { db, params, form } = ctx;
  await C.staffNote(db, params.id, form.get("body"));
  return back(`${HERE}/${params.id}`, "메모를 남겼습니다.");
}
export async function superChatStatus(ctx) {
  const { db, params, form } = ctx;
  await C.setStatus(db, params.id, String(form.get("status") || ""));
  return back(`${HERE}/${params.id}`, "상태를 바꿨습니다.");
}
export async function superChatSettings(ctx) {
  const { db, form } = ctx;
  const S = C.SETTING;
  const channel = String(form.get("channel") || "").trim().replace(/^.*pf\.kakao\.com\//, "").replace(/\/.*$/, "");
  if (channel && !/^_[A-Za-z0-9]{2,40}$/.test(channel)) return back(`${HERE}#settings`, "채널 ID 는 _ 로 시작하는 영문 · 숫자입니다(예: _AITdn).", true);
  const notify = String(form.get("notify") || "").trim();
  if (notify && !EMAIL_RE.test(notify)) return back(`${HERE}#settings`, "알림 메일 주소를 확인해 주세요.", true);
  const max = Math.max(10, Math.min(100000, Math.floor(Number(form.get("site_max")) || C.DEFAULT_SITE_DAY)));
  await D.setSetting(db, S.on, form.get("enabled") ? "1" : "0");
  await D.setSetting(db, S.channel, channel);
  await D.setSetting(db, S.notify, notify);
  const hh = { open: String(form.get("open") || ""), close: String(form.get("close") || ""), lunch: String(form.get("lunch") || "").replace(/\s|~/g, (c) => (c === "~" ? "-" : "")), weekend: !!form.get("weekend") };
  const parsed = C.parseHours(JSON.stringify(hh));
  if (parsed.open !== hh.open || parsed.close !== hh.close || parsed.lunch !== hh.lunch || hh.open >= hh.close)
    return back(`${HERE}#settings`, "운영시간은 09:00 꼴로, 점심은 12:00-13:00 꼴로 적어 주세요(끝이 시작보다 늦어야 합니다).", true);
  await D.setSetting(db, S.hours, JSON.stringify(parsed));
  await D.setSetting(db, S.extra, cap(String(form.get("extra") || "").trim(), 4000));
  await D.setSetting(db, S.siteMax, String(max));
  return back(HERE, "상담창 설정을 저장했습니다.");
}

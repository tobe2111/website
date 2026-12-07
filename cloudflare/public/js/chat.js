// 상담 챗봇 대화창 — 회사 사이트 오른쪽 아래 (서버: src/chat.js)
//
// 채널톡과 같은 짜임:
//   홈(회사 · 운영시간 · 인사 · 문의하기) → 대화(골라 내려가는 선택지 나무 · 이전 단계 · 처음으로)
//   → 원하는 답이 없을 때만 직접 질문(AI) → '상담원 연결' → 카카오톡 채널 추가 권유 카드(건너뛸 수 있음)
//   → 카톡 채팅으로 넘기기(지금까지 본 내용을 복사해 붙여넣게) · 카톡이 어려우면 문의 양식(메일 답변).
// AI 를 되도록 덜 쓰려고 입력칸은 '직접 물어볼게요' 를 골랐을 때(또는 문의 뒤 담당자에게 이어 쓸 때)만 연다.
// 움직임은 css/chat.css 가 맡는다. 여기서는 '언제' 만 정한다(클래스 · 순번 --i). 움직임 줄이기 설정을 따른다.
// 바깥 라이브러리 없음. 글자는 전부 textContent 로 넣는다(서버가 돌려준 글도 HTML 로 해석하지 않는다).
(function () {
  "use strict";
  if (window.__ytc) return;
  window.__ytc = 1;
  var me = document.currentScript;
  // 어느 사이트의 질문 나무를 쓸지 — ur-team.com 은 data-site="urteam" 으로 불러 쓴다
  var SITE = (me && me.getAttribute("data-site")) || "";
  var KEY = "ytc_tid", NUDGE = "ytc_nudge", OPENED = "ytc_opened", GATED = "ytc_gated";
  var calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var store = {
    get: function (k, s) { try { return (s ? sessionStorage : localStorage).getItem(k) || ""; } catch (e) { return ""; } },
    set: function (k, v, s) { try { (s ? sessionStorage : localStorage).setItem(k, v); } catch (e) {} },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} },
  };
  var cfg = null, tree = {}, tid = store.get(KEY), thread = null;
  var dock, launch, dot, panel, home, chat, body, foot, input, sendBtn, gate, nudge, recent;
  var floatEl = null;
  var pollT = 0, lastQ = "", busy = false, stack = [], chatStarted = false, closeT = 0, trail = [];

  // ---------- 작은 도우미 ----------
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function btn(cls, text, fn) {
    var b = el("button", cls, text);
    b.type = "button";
    if (fn) b.addEventListener("click", fn);
    return b;
  }
  function svg(path, cls) {
    var s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true");
    if (cls) s.setAttribute("class", cls);
    var p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", path); s.appendChild(p);
    return s;
  }
  // 애니메이션을 처음부터 다시 틀기 — 클래스를 뗐다 붙인다
  function replay(node, cls) {
    if (calm || !node) return;
    node.classList.remove(cls);
    void node.offsetWidth;
    node.classList.add(cls);
  }
  var ICON_CHAT = "M12 3C6.5 3 2 6.6 2 11c0 2.8 1.9 5.3 4.7 6.7l-1 3.7c-.1.4.3.7.6.5l4.4-2.9c.4 0 .9.1 1.3.1 5.5 0 10-3.6 10-8S17.5 3 12 3z";
  var ICON_SEND = "M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z";
  var ICON_HOME = "M12 3 2 11.5h3V21h5.5v-6h3v6H19v-9.5h3z";
  var ICON_PHONE = "M6.6 10.8a15.5 15.5 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1z";
  var ICON_CLOCK = "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm.8-13h-1.6v6l5.2 3.1.8-1.3-4.4-2.6z";
  var ICON_X = "M18.3 5.7 12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7 2.9 18.3 9.2 12 2.9 5.7 4.3 4.3l6.3 6.3 6.3-6.3z";
  function api(method, path, data) {
    var o = { method: method, headers: { accept: "application/json" }, credentials: "same-origin", keepalive: method === "POST" };
    if (data) { o.headers["content-type"] = "application/json"; o.body = JSON.stringify(data); }
    return fetch(path, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { j._status = r.status; return j; });
    });
  }
  function setTid(t) { if (t && t !== tid) { tid = t; store.set(KEY, t); } }
  // 새 답이 길면 맨 아래(버튼)까지 내려가 버려 답의 첫 줄이 화면 위로 사라진다 — 답의 첫 줄에서 멈춘다.
  // 답과 버튼이 한 화면에 다 들어오면 맨 아래까지 내려간 것과 같다.
  function reveal(node) {
    if (!node) return;
    var top = Math.max(0, node.offsetTop - 12);
    var bottom = body.scrollHeight - body.clientHeight;
    var to = Math.min(top, bottom);
    if (body.scrollTo) body.scrollTo({ top: to, behavior: calm ? "auto" : "smooth" }); else body.scrollTop = to;
  }
  function scroll() { body.scrollTo ? body.scrollTo({ top: body.scrollHeight, behavior: calm ? "auto" : "smooth" }) : (body.scrollTop = body.scrollHeight); }
  // 대화가 시작된 화면 — 다른 사이트에서는 주소 전체를 남겨, 담당자 답 메일의 '상담창 열기' 가 그 사이트로 돌아가게 한다
  function here() { return SITE ? location.origin + location.pathname : location.pathname; }
  function avatar(cls) { return el("span", "ytc-av" + (cls ? " " + cls : ""), (cfg.brand || "?").slice(0, 1)); }

  // ---------- 이 페이지의 첫 질문 ----------
  // 서버가 준 [주소 앞부분 → 갈래 · 풍선 문구] 에서 가장 길게 맞는 것. 마케팅 페이지에 '가격 · 제작 기간' 을 묻지 않게.
  function pageTopic() {
    var path = location.pathname, best = null;
    (cfg.pages || []).forEach(function (p) {
      if (path.indexOf(p.prefix) === 0 && tree[p.node] && (!best || p.prefix.length > best.prefix.length)) best = p;
    });
    return best;
  }
  // 대화를 이 페이지의 갈래로 시작한다 — '이전 단계 · 처음으로' 로 전체 목록에 갈 수 있게 처음 화면을 밑에 깔아 둔다
  function startNode() {
    var t = pageTopic();
    if (!t || t.node === cfg.root) return node(cfg.root);
    stack = [cfg.root];
    node(t.node);
  }

  // ---------- 운영시간 (한국 시각) ----------
  function mins(hhmm) { var p = String(hhmm || "").split(":"); return (+p[0]) * 60 + (+p[1] || 0); }
  function ampm(m) {
    var h = Math.floor(m / 60), mm = ("0" + (m % 60)).slice(-2);
    return (h < 12 ? "오전 " : "오후 ") + (h % 12 === 0 ? 12 : h % 12) + ":" + mm;
  }
  var DAYS = ["일요일", "월요일", "화요일", "수요일", "목요일", "금요일", "토요일"];
  function status() {
    var h = cfg.hours || {};
    var k = new Date(Date.now() + 9 * 3600000);
    var day = k.getUTCDay(), now = k.getUTCHours() * 60 + k.getUTCMinutes();
    var o = mins(h.open), c = mins(h.close);
    var lunch = (h.lunch || "").split("-"), l1 = lunch[1] ? mins(lunch[0]) : -1, l2 = lunch[1] ? mins(lunch[1]) : -1;
    var workday = function (d) { return h.weekend || (d !== 0 && d !== 6); };
    if (workday(day) && now >= o && now < c) {
      if (now >= l1 && now < l2) return { open: false, line: ampm(l2) + "부터 다시 운영해요" };
      return { open: true, line: "지금 운영 중 · " + ampm(c) + "까지" };
    }
    if (workday(day) && now < o) return { open: false, line: ampm(o) + "부터 운영해요" };
    for (var i = 1; i <= 7; i++) {
      var d = (day + i) % 7;
      if (workday(d)) return { open: false, line: (i === 1 ? "내일 " : DAYS[d] + " ") + ampm(o) + "부터 운영해요" };
    }
    return { open: false, line: "" };
  }

  // ======================================================================
  // 홈
  // ======================================================================
  function buildHome() {
    home = el("div", "ytc-view ytc-home");
    var head = el("header", "ytc-hhead ytc-rise");
    head.appendChild(avatar("ytc-av--lg"));
    var t = el("div", "ytc-hhead-t");
    t.appendChild(el("b", "", cfg.brand));
    var hb = btn("ytc-hours-btn", "운영시간 보기 ›");
    hb.setAttribute("aria-expanded", "false");
    var hl = el("div", "ytc-hours"); hl.hidden = true;
    hl.appendChild(el("p", "", cfg.hoursText || ""));
    if (cfg.phone) hl.appendChild(el("p", "", "급하시면 전화 " + cfg.phone));
    hb.addEventListener("click", function () {
      hl.hidden = !hl.hidden;
      hb.setAttribute("aria-expanded", String(!hl.hidden));
      if (!hl.hidden) replay(hl, "ytc-drop");
    });
    t.appendChild(hb);
    head.appendChild(t);
    var x = btn("ytc-x", null, close); x.appendChild(svg(ICON_X)); x.setAttribute("aria-label", "상담창 닫기");
    head.appendChild(x);
    home.appendChild(head);
    home.appendChild(hl);

    var st = status();
    var card = el("section", "ytc-hcard ytc-rise");
    card.style.setProperty("--i", "1");
    var who = el("div", "ytc-hcard-who");
    who.appendChild(avatar());
    who.appendChild(el("b", "", cfg.brand));
    card.appendChild(who);
    card.appendChild(el("p", "ytc-hcard-say", st.open
      ? "안녕하세요, " + cfg.brand + "입니다 🙂\n지금 상담 운영 중이에요. 무엇이든 물어보세요."
      : "안녕하세요, " + cfg.brand + "입니다 🙂\n지금은 상담 운영시간이 아니에요.\n가격 · 기간 같은 건 지금 바로 버튼으로 알려 드리고, 남겨 주신 문의는 운영시간에 답해 드려요."));
    var go = btn("ytc-btn ytc-btn--main ytc-shine", null, function () { showChat(true); });
    go.appendChild(el("span", "", "문의하기"));
    go.appendChild(svg(ICON_SEND, "ytc-fly"));
    card.appendChild(go);
    var line = el("p", "ytc-hcard-time");
    line.appendChild(el("i", st.open ? "ytc-live is-open" : "ytc-live"));
    line.appendChild(el("span", "", st.line));
    card.appendChild(line);
    home.appendChild(card);

    // 다른 방법으로 문의 — 버튼 나무를 거치지 않고 바로 카톡 채팅방 · 전화로
    if (cfg.chatUrl || cfg.phone) {
      var other = el("div", "ytc-other ytc-rise");
      other.style.setProperty("--i", "2");
      other.appendChild(el("span", "", "다른 방법으로 문의"));
      var ways = el("div", "ytc-other-ways");
      if (cfg.chatUrl) {
        var kk = el("a", "ytc-way ytc-way--kakao");
        kk.href = cfg.chatUrl; kk.target = "_blank"; kk.rel = "noopener";
        kk.setAttribute("aria-label", "카카오톡으로 문의");
        kk.appendChild(svg(ICON_CHAT));
        kk.addEventListener("click", function () {
          ensureTid().then(function () { return api("POST", "/chat/handoff", { tid: tid, trail: ["홈 · 카카오톡 버튼"], page: here() }); }).catch(function () {});
        });
        ways.appendChild(kk);
      }
      if (cfg.phone) {
        var tel = el("a", "ytc-way ytc-way--call");
        tel.href = "tel:" + String(cfg.phone).replace(/[^\d+]/g, "");
        tel.setAttribute("aria-label", "전화로 문의 " + cfg.phone);
        tel.appendChild(svg(ICON_PHONE));
        ways.appendChild(tel);
      }
      other.appendChild(ways);
      home.appendChild(other);
    }

    recent = el("div", "ytc-rise");
    recent.style.setProperty("--i", "3");
    home.appendChild(recent);
    panel.appendChild(home);
  }
  function renderRecent() {
    recent.textContent = "";
    if (!thread || !thread.messages || !thread.messages.length) return;
    var last = thread.messages[thread.messages.length - 1];
    var b = el("button", "ytc-recent");
    b.type = "button";
    b.appendChild(el("small", "", thread.inquiry ? (thread.status === "answered" ? "담당자 답변이 왔어요" : thread.status === "done" ? "끝난 문의" : "답변 기다리는 중") : "최근 대화"));
    b.appendChild(el("span", "", String(last.body || "").slice(0, 60)));
    if (thread.unread) b.appendChild(el("i", "ytc-recent-dot", String(thread.unread)));
    b.addEventListener("click", function () { showChat(false); });
    recent.appendChild(b);
  }

  // ======================================================================
  // 대화
  // ======================================================================
  function buildChat() {
    chat = el("div", "ytc-view ytc-chat");
    chat.hidden = true;
    var head = el("header", "ytc-chead");
    var back = btn("ytc-back", "‹", showHome); back.setAttribute("aria-label", "홈으로");
    head.appendChild(back);
    head.appendChild(avatar());
    var t = el("div", "ytc-chead-t");
    t.appendChild(el("b", "", cfg.brand));
    t.appendChild(el("small", "", status().line));
    head.appendChild(t);
    var x = btn("ytc-x", null, close); x.appendChild(svg(ICON_X)); x.setAttribute("aria-label", "상담창 닫기");
    head.appendChild(x);
    chat.appendChild(head);
    body = el("div", "ytc-body");
    body.setAttribute("aria-live", "polite");
    chat.appendChild(body);

    foot = el("form", "ytc-foot");
    foot.hidden = true;
    var lab = el("label", "ytc-sr", "질문 입력"); lab.htmlFor = "ytc-in";
    input = el("textarea"); input.id = "ytc-in"; input.rows = 1; input.maxLength = 400;
    input.placeholder = "궁금한 걸 적어 주세요";
    sendBtn = el("button", "ytc-send"); sendBtn.type = "submit"; sendBtn.disabled = true; sendBtn.setAttribute("aria-label", "보내기");
    sendBtn.appendChild(svg(ICON_SEND));
    foot.appendChild(lab); foot.appendChild(input); foot.appendChild(sendBtn);
    input.addEventListener("input", function () {
      sendBtn.disabled = busy || !input.value.trim();
      input.style.height = "auto"; input.style.height = Math.min(120, input.scrollHeight) + "px";
    });
    input.addEventListener("keydown", function (e) {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); foot.requestSubmit ? foot.requestSubmit() : foot.dispatchEvent(new Event("submit")); }
    });
    foot.addEventListener("submit", function (e) {
      e.preventDefault();
      var q = input.value;
      input.value = ""; input.style.height = "";
      sendBtn.disabled = true;
      replay(sendBtn, "ytc-sent");
      ask(q);
    });
    chat.appendChild(foot);
    panel.appendChild(chat);
  }
  function openInput(placeholder) {
    if (foot.hidden) { foot.hidden = false; replay(foot, "ytc-slideup"); }
    if (placeholder) input.placeholder = placeholder;
    setTimeout(function () { input.focus(); }, 50);
  }

  function clock() { var d = new Date(); return ampm(d.getHours() * 60 + d.getMinutes()); }
  function bubble(role, text, extra) {
    extra = extra || {};
    var m = el("div", "ytc-msg ytc-msg--" + role);
    var p = el("p", "", text);
    m.appendChild(p);
    if (extra.link && (/^\/(?!\/)/.test(extra.link.href) || /^https:\/\/([a-z0-9-]+\.)?ur-team\.com\//.test(extra.link.href))) {
      var a = el("a", "ytc-go", (extra.link.label || "화면에서 보기") + " →");
      a.href = extra.link.href;
      a.addEventListener("click", function () {
        var u = new URL(a.href, location.href);
        if (u.pathname === location.pathname && u.hash) close();   // 같은 화면이면 창을 닫고 그 자리로
      });
      m.appendChild(a);
    }
    if (role === "bot" || role === "staff")
      m.appendChild(el("small", "ytc-meta", cfg.brand + (role === "staff" ? " 담당자" : "") + ", " + clock()));
    body.appendChild(m);
    scroll();
    return m;
  }
  // 오른쪽에 쌓이는 선택 버튼 — 하나씩 차례로 미끄러져 들어온다. 누르면 고른 것만 남고 나머지는 흐려진다
  function options(list, nav) {
    var box = el("div", "ytc-opts");
    var i = 0;
    function lock(chosen) {
      box.classList.add("is-done");
      [].forEach.call(box.querySelectorAll("button"), function (x) { x.disabled = true; if (x === chosen) x.classList.add("is-picked"); });
    }
    function add(parent, o, cls) {
      var b = btn("ytc-opt" + (cls || "") + (o.main ? " ytc-opt--main" : ""), o.label, function () { lock(b); o.run(); });
      b.style.setProperty("--i", String(i++));
      parent.appendChild(b);
    }
    list.forEach(function (o) { add(box, o); });
    if (nav && nav.length) {
      var row = el("div", "ytc-opts-nav");
      nav.forEach(function (o) { add(row, o, " ytc-opt--nav"); });
      box.appendChild(row);
    }
    body.appendChild(box);
    scroll();
    return box;
  }
  function typing() {
    var m = el("div", "ytc-msg ytc-msg--bot ytc-typing");
    var p = el("p"); p.setAttribute("aria-label", "답을 쓰는 중");
    p.appendChild(el("i")); p.appendChild(el("i")); p.appendChild(el("i"));
    m.appendChild(p); body.appendChild(m); scroll();
    return m;
  }

  // ---------- 선택지 나무 ----------
  function navFor() {
    var nav = [];
    if (stack.length > 1) {
      nav.push({ label: "이전 단계", run: function () { bubble("user", "이전 단계"); stack.pop(); node(stack.pop(), true); } });
      nav.push({ label: "처음으로", run: function () { bubble("user", "처음으로"); stack = []; node(cfg.root, true); } });
    }
    return nav;
  }
  function target(to, label) {
    bubble("user", label);
    if (to !== "@inquiry") trail.push(label);
    if (to === "@inquiry") return startInquiry();
    if (to === "@ask") return startAsk();
    if (to === "@root") { stack = []; return node(cfg.root); }
    node(to);
  }
  function node(id, back) {
    var n = tree[id];
    if (!n) return;
    stack.push(id);
    var t = typing();
    setTimeout(function () {
      t.remove();
      var said = bubble("bot", back ? "다시 골라 주세요." : n.say, !back && n.go ? { link: { href: n.go[0], label: n.go[1] } } : {});
      var list = (n.opts || []).map(function (o) { return { label: o[0], main: o[1] === "@inquiry", run: function () { target(o[1], o[0]); } }; });
      // 답 갈래 끝마다 '담당자에게 문의하기' 를 둔다 — 이미 같은 목적의 버튼이 있으면 겹치지 않게
      if (id !== cfg.root && id !== "other" && !(n.opts || []).some(function (o) { return o[1] === "@inquiry"; }))
        list.push({ label: "상담원 연결", run: function () { target("@inquiry", "상담원 연결"); } });
      options(list, navFor());
      reveal(said);
    }, calm ? 0 : back ? 260 : 520);
  }

  // ---------- 직접 질문 (AI) ----------
  function startAsk() {
    bubble("bot", cfg.ai ? "궁금한 걸 아래 칸에 적어 주세요. 제가 먼저 답해 드리고, 어려운 건 상담원에게 이어 드릴게요." : "궁금한 걸 아래 칸에 적어 주세요. 제가 답하기 어려우면 상담원에게 이어 드릴게요.");
    openInput(cfg.ai ? "예) 병원 홈페이지에 영어 페이지도 되나요?" : "궁금한 걸 적어 주세요");
  }
  function ask(q) {
    if (busy) return;
    q = String(q || "").trim();
    if (!q) return;
    busy = true; sendBtn.disabled = true;
    lastQ = q;
    trail.push("직접 질문");
    bubble("user", q);
    var t = typing();
    api("POST", "/chat/ask", { tid: tid, q: q, page: here(), site: SITE }).then(function (j) {
      t.remove();
      if (j.tid) setTid(j.tid);
      var r = j.reply;
      if (!r) { bubble("bot", j.error || "잠시 뒤 다시 해 주세요."); return; }
      var said = bubble(r.role === "system" ? "system" : "bot", r.body, r);
      if (j.relayed) { startPoll(); return; }
      var list = (r.suggestions || []).map(function (s) { return { label: s, run: function () { ask(s); } }; });
      list.push({ label: "상담원 연결", main: r.intent === "inquiry", run: function () { target("@inquiry", "상담원 연결"); } });
      options(list, [{ label: "처음으로", run: function () { bubble("user", "처음으로"); foot.hidden = true; stack = []; node(cfg.root); } }]);
      reveal(said);
    }).catch(function () {
      t.remove();
      bubble("bot", "연결이 잠깐 끊겼어요. 다시 보내 주세요.");
    }).then(function () { busy = false; sendBtn.disabled = !input.value.trim(); });
  }

  // ======================================================================
  // 카카오톡 채널 추가 카드 (창 전체를 덮는 한 장)
  // ======================================================================
  function ensureTid() {
    if (tid) return Promise.resolve(tid);
    return api("POST", "/chat/friend-click", { page: here() }).then(function (j) { setTid(j.tid); return tid; });
  }
  // '상담원 연결' — 카톡 채팅 직전에 채널 추가를 한 번 권한다(처음부터가 아니라 이 순간에만, 막지 않는다)
  function startInquiry() {
    if (cfg.gate === "none" || !cfg.chatUrl || store.get(GATED, true)) return handoffCard();
    showGate();
  }

  // ---------- 카톡 채팅으로 넘기기 ----------
  function summary() {
    var t = trail.slice(-6);
    var lines = ["[" + cfg.brand + " 홈페이지 상담]"];
    if (t.length) lines.push("본 내용: " + t.join(" → "));
    if (lastQ) lines.push("질문: " + lastQ.slice(0, 200));
    lines.push("상담 부탁드립니다.");
    return lines.join("\n");
  }
  function copy(text) {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).then(function () { return true; }, function () { return legacyCopy(text); });
    return Promise.resolve(legacyCopy(text));
  }
  function legacyCopy(text) {
    var ta = document.createElement("textarea"); ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    var ok = false; try { ok = document.execCommand("copy"); } catch (e) {}
    ta.remove();
    return ok;
  }
  // afterForm: 문의 양식을 이미 낸 뒤라면 '여기에 남기기' 길은 다시 보이지 않는다
  function handoffCard(afterForm) {
    foot.hidden = true;
    var st = status();
    var c = el("div", "ytc-card ytc-hand");
    var top = el("div", "ytc-hand-top");
    var ic = el("span", "ytc-hand-ic"); ic.appendChild(svg(ICON_CHAT)); top.appendChild(ic);
    top.appendChild(el("h3", "", "카카오톡으로 상담원과 이어 드릴게요"));
    c.appendChild(top);
    c.appendChild(el("p", "", "아래 내용이 자동으로 복사돼요. 카톡 채팅창에 붙여넣기만 하시면 처음부터 다시 설명하지 않으셔도 돼요."));
    var text = summary();
    var box = el("pre", "ytc-hand-sum", text);
    c.appendChild(box);
    if (!st.open) c.appendChild(el("p", "ytc-hand-time", "지금은 운영시간이 아니에요 · " + st.line + ". 남겨 두시면 운영시간에 카톡으로 답해 드려요."));
    var go = el("a", "ytc-btn ytc-btn--kakao ytc-shine");
    go.href = cfg.chatUrl; go.target = "_blank"; go.rel = "noopener";
    go.appendChild(svg(ICON_CHAT));
    go.appendChild(el("span", "", "카톡으로 상담하기"));
    var done = el("p", "ytc-hand-done"); done.hidden = true; done.setAttribute("role", "status");
    go.addEventListener("click", function () {
      // 새 창(카톡)이 열리는 같은 순간에 복사한다 — 브라우저는 '누른 순간' 의 복사만 허락한다
      copy(text).then(function (ok) {
        done.textContent = ok ? "복사했어요! 카톡 채팅창에 붙여넣어 주세요." : "카톡 채팅창에 위 내용을 그대로 적어 주세요.";
        done.hidden = false; replay(done, "ytc-pop");
      });
      ensureTid().then(function () { return api("POST", "/chat/handoff", { tid: tid, trail: trail.slice(-8), page: here() }); }).catch(function () {});
    });
    c.appendChild(go);
    c.appendChild(done);
    var alt = btn("ytc-alt", "카톡이 어려우세요? 여기에 남기면 메일로 답해 드려요", function () { alt.remove(); inquiryForm(); });
    if (!afterForm) c.appendChild(alt);
    body.appendChild(c); scroll();
  }
  function bubblesArt() {
    // 1번 참고 그림의 동전 더미 자리 — 겹쳐 쌓인 말풍선(카톡 노랑 · 하늘색)이 둥실 떠 있다. 바깥 그림 파일 없음
    var s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 170 160"); s.setAttribute("aria-hidden", "true"); s.setAttribute("class", "ytc-gate-art");
    s.innerHTML =
      '<defs><linearGradient id="ytcY" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff7b0"/><stop offset=".55" stop-color="#fee500"/><stop offset="1" stop-color="#f5c800"/></linearGradient>' +
      '<linearGradient id="ytcB" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f2f6ff"/><stop offset="1" stop-color="#9dbcff"/></linearGradient>' +
      '<linearGradient id="ytcS" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>' +
      '<ellipse class="ytc-art-shadow" cx="88" cy="150" rx="54" ry="7" fill="#1d1d1f" opacity=".08"/>' +
      '<g class="ytc-art-b"><g transform="translate(14 74) rotate(-9)"><rect width="100" height="60" rx="28" fill="url(#ytcB)"/><path d="M24 54 15 74 41 58z" fill="#9dbcff"/>' +
      '<rect x="10" y="6" width="70" height="16" rx="8" fill="url(#ytcS)"/>' +
      '<circle class="ytc-art-d" cx="32" cy="31" r="5.5" fill="#fff"/><circle class="ytc-art-d" cx="50" cy="31" r="5.5" fill="#fff" style="animation-delay:.15s"/><circle class="ytc-art-d" cx="68" cy="31" r="5.5" fill="#fff" style="animation-delay:.3s"/></g></g>' +
      '<g class="ytc-art-y"><g transform="translate(52 16) rotate(7)"><rect width="104" height="66" rx="31" fill="url(#ytcY)"/><path d="M72 60 90 82 60 64z" fill="#f5c800"/>' +
      '<rect x="12" y="7" width="74" height="17" rx="8.5" fill="url(#ytcS)"/>' +
      '<path d="M52 20c-11.6 0-21 7.4-21 16.4 0 5.8 3.9 10.9 9.8 13.8l-2.1 7.7 9.2-6c1.3.2 2.7.3 4.1.3 11.6 0 21-7.4 21-16.4S63.6 20 52 20z" fill="#3c1e1e"/></g></g>' +
      '<g class="ytc-art-spark"><path d="M150 18l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="#fee500"/><path d="M22 40l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#9dbcff"/></g>';
    return s;
  }
  // 상담원 연결 직전 한 번 — '채널을 추가하면 답변 알림을 카톡으로 받는다' 를 권한다. 막지 않는다.
  function showGate() {
    if (gate) gate.remove();
    gate = el("section", "ytc-gate");
    gate.setAttribute("role", "dialog");
    gate.setAttribute("aria-label", "카카오톡 채널 추가");
    var x = btn("ytc-gate-x", null, goOn); x.appendChild(svg(ICON_X)); x.setAttribute("aria-label", "건너뛰고 상담 이어가기");
    gate.appendChild(x);
    var k = el("p", "ytc-gate-k ytc-rise", "상담원 연결 전에");
    var h = el("h3", "ytc-gate-h ytc-rise", "카카오톡 채널을 추가하면\n답변 알림을 받을 수 있어요"); h.style.setProperty("--i", "1");
    var sub = el("p", "ytc-gate-sub ytc-rise", "상담원 답변 · 새 소식을 카톡으로 놓치지 않게"); sub.style.setProperty("--i", "2");
    gate.appendChild(k); gate.appendChild(h); gate.appendChild(sub);
    gate.appendChild(bubblesArt());
    var foot2 = el("div", "ytc-gate-foot ytc-rise");
    foot2.style.setProperty("--i", "3");
    var add = el("a", "ytc-btn ytc-btn--kakao ytc-shine");
    add.href = cfg.channelUrl + "/friend"; add.target = "_blank"; add.rel = "noopener";
    add.appendChild(svg(ICON_CHAT));
    add.appendChild(el("span", "", "채널 추가하기"));
    var next = btn("ytc-btn ytc-btn--main", "추가했어요 · 상담 이어가기", goOn);
    next.hidden = true;
    var skip = btn("ytc-alt", "다음에 할게요 · 바로 상담하기", goOn);
    add.addEventListener("click", function () {
      ensureTid().then(function () { return api("POST", "/chat/friend-click", { tid: tid, page: here() }); }).catch(function () {});
      add.classList.remove("ytc-shine"); add.classList.add("ytc-btn--done");
      add.querySelector("span").textContent = "채널 다시 열기";
      skip.hidden = true;
      next.hidden = false; replay(next, "ytc-pop"); next.focus();
    });
    foot2.appendChild(add); foot2.appendChild(next); foot2.appendChild(skip);
    gate.appendChild(foot2);
    panel.appendChild(gate);
    setTimeout(function () { add.focus(); }, 50);
  }
  // 추가했든 건너뛰었든 이 대화에서는 다시 묻지 않는다
  function goOn() { store.set(GATED, "1", true); hideGate(); handoffCard(); }
  function hideGate() {
    if (!gate) return;
    var g = gate; gate = null;
    if (calm) return g.remove();
    g.classList.add("is-leaving");
    setTimeout(function () { g.remove(); }, 260);
  }
  // ---------- 문의 쓰기 ----------
  function field(form, o) {
    var l = el("label");
    l.appendChild(document.createTextNode(o.label + " "));
    if (o.req) l.appendChild(el("em", "", "*")); else l.appendChild(el("span", "opt", "(선택)"));
    var f = el(o.tag || "input");
    f.name = o.name;
    if (o.type) f.type = o.type;
    if (o.ph) f.placeholder = o.ph;
    if (o.auto) f.autocomplete = o.auto;
    if (o.mode) f.inputMode = o.mode;
    if (o.max) f.maxLength = o.max;
    if (o.req) f.required = true;
    if (o.value) f.value = o.value;
    l.appendChild(f);
    if (o.hint) l.appendChild(el("small", "", o.hint));
    form.appendChild(l);
    return f;
  }
  function inquiryForm() {
    foot.hidden = true;
    var c = el("div", "ytc-card");
    c.appendChild(el("h3", "", "무엇을 도와드릴까요?"));
    c.appendChild(el("p", "", "남겨 주신 휴대폰으로 '카톡으로 상담하기' 안내를 보내 드려요. 누르시면 카카오톡으로 상담원과 바로 이어져요."));
    var f = el("form", "ytc-form");
    f.noValidate = true;
    var err = el("p", "ytc-err"); err.hidden = true; err.setAttribute("role", "alert");
    f.appendChild(err);
    var phone = field(f, { label: "휴대폰 번호", name: "phone", type: "tel", ph: "010-1234-5678", auto: "tel", mode: "tel", req: true, max: 20,
      hint: "카톡 상담 안내와 연락에만 써요" });
    var email = field(f, { label: "이메일", name: "email", type: "email", ph: "name@company.com", auto: "email", max: 120 });
    var name = field(f, { label: "이름 · 소속", name: "name", type: "text", ph: "홍길동 / OO상인회", auto: "name", max: 60 });
    var text = field(f, { label: "문의 내용", name: "body", tag: "textarea", ph: "예) 병원 홈페이지를 만들고 싶은데 영어 페이지도 되나요?", req: true, max: 2000, value: lastQ });
    var ag = el("label", "ytc-agree");
    var agree = el("input"); agree.type = "checkbox"; agree.name = "agree";
    ag.appendChild(agree);
    ag.appendChild(el("span", "", "상담 연락을 위해 휴대폰 · 이름 · 이메일을 받고, 1년 뒤 지우는 데 동의합니다. (필수)"));
    f.appendChild(ag);
    [].forEach.call(f.children, function (n, i) { n.classList.add("ytc-rise"); n.style.setProperty("--i", String(i)); });
    var go = el("button", "ytc-btn ytc-btn--main", "상담 시작"); go.type = "submit";
    f.appendChild(go);
    f.appendChild(el("p", "ytc-fine", "입력하신 연락처는 답변 연락에만 사용합니다."));
    c.appendChild(f);
    body.appendChild(c); scroll();
    setTimeout(function () { phone.focus({ preventScroll: true }); }, 380);
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      [email, phone, text, agree].forEach(function (x) { x.removeAttribute("aria-invalid"); });
      go.disabled = true; go.classList.add("is-loading"); go.textContent = "보내는 중…";
      api("POST", "/chat/inquiry", { tid: tid, email: email.value, phone: phone.value, name: name.value, body: text.value, agree: agree.checked }).then(function (j) {
        if (j._status === 200) {
          thread = j;
          c.classList.add("is-sent");
          setTimeout(function () {
            c.remove();
            var last = (j.messages || []).filter(function (m) { return m.role === "system"; }).pop();
            var done = bubble("system", last ? last.body : "문의를 받았어요.");
            done.classList.add("ytc-msg--done");
            markRendered(j);
            // 기다리지 않고 지금 바로 카톡 상담을 시작할 수 있게 — 답은 카톡에서 한다
            handoffCard(true);
            startPoll();
          }, calm ? 0 : 320);
          return;
        }
        go.classList.remove("is-loading");
        err.textContent = j.error || "보내지 못했어요. 다시 해 주세요."; err.hidden = false;
        replay(c, "ytc-shake");
        var bad = { email: email, phone: phone, body: text, agree: agree }[j.field];
        if (bad) { bad.setAttribute("aria-invalid", "true"); bad.focus(); }
        go.disabled = false; go.textContent = "상담 시작";
      }).catch(function () {
        go.classList.remove("is-loading");
        err.textContent = "연결이 끊겼어요. 다시 눌러 주세요."; err.hidden = false;
        replay(c, "ytc-shake");
        go.disabled = false; go.textContent = "상담 시작";
      });
    });
  }

  // ---------- 대화방 불러오기 · 담당자 답 받기 ----------
  // onlyNew: 이미 그린 것 뒤에 온 것만. 방문자 자신의 말은 보낼 때 이미 그렸으므로 다시 그리지 않는다.
  function renderThread(t, onlyNew) {
    var seen = body.getAttribute("data-last") | 0;
    (t.messages || []).forEach(function (m) {
      if (onlyNew && (m.id <= seen || m.role === "user")) return;
      bubble(m.role, m.body, m);
    });
    markRendered(t);
  }
  function markRendered(t) {
    var seen = body.getAttribute("data-last") | 0;
    (t.messages || []).forEach(function (m) { seen = Math.max(seen, m.id); });
    body.setAttribute("data-last", String(seen));
  }
  function refresh() {
    if (!tid) return Promise.resolve(null);
    return api("GET", "/chat/thread?tid=" + encodeURIComponent(tid)).then(function (j) {
      if (j.none) { store.del(KEY); tid = ""; thread = null; return null; }
      if (!j.tid) return null;
      thread = j;
      setDot(j.unread);
      if (recent) renderRecent();
      return j;
    }).catch(function () { return null; });
  }
  function setDot(n) {
    var was = !dot.hidden;
    dot.hidden = !n;
    dot.textContent = n > 9 ? "9+" : String(n || "");
    if (n && !was) { replay(dot, "ytc-pop"); replay(launch, "ytc-ring"); }
    launch.setAttribute("aria-label", n ? "상담창 열기 · 새 답변 " + n + "개" : "상담창 열기");
  }
  function startPoll() {
    clearInterval(pollT);
    if (!thread || !thread.inquiry || thread.status === "done") return;
    pollT = setInterval(function () {
      if (document.hidden) return;
      refresh().then(function (j) {
        if (!j || panel.hidden || chat.hidden) return;
        renderThread(j, true);
        if (j.unread) markSeen();
      });
    }, panel.hidden ? 60000 : 15000);
  }
  function markSeen() { if (tid) api("POST", "/chat/seen", { tid: tid }).then(function () { setDot(0); if (thread) thread.unread = 0; }); }

  // ---------- 화면 바꾸기 · 열고 닫기 ----------
  // 홈 ↔ 대화는 옆으로 밀려 바뀐다(대화는 오른쪽에서 들어오고, 홈은 왼쪽에서 돌아온다)
  function swap(show, hide, dir) {
    hide.hidden = true;
    show.hidden = false;
    replay(show, dir === "fwd" ? "ytc-in-fwd" : "ytc-in-back");
  }
  function showHome() { hideGate(); swap(home, chat, "back"); renderRecent(); }
  // fresh: '문의하기' 로 들어오면 선택지 나무부터. 아니면 지난 대화를 이어서.
  function showChat(fresh) {
    if (chat.hidden) swap(chat, home, "fwd");
    if (!chatStarted) {
      chatStarted = true;
      if (thread && thread.messages && thread.messages.length) {
        bubble("system", "지난 대화를 이어서 보여 드려요.");
        renderThread(thread, false);
        if (thread.inquiry && thread.status !== "done") {
          bubble("system", "더 적으실 말은 아래 칸에 쓰시면 담당자에게 전달돼요.");
          openInput("담당자에게 이어서 적기");
        }
        if (thread.unread) markSeen();
        if (fresh || !thread.inquiry || thread.status === "done") startNode();
      } else startNode();
    } else if (fresh && !stack.length) startNode();
    startPoll();
  }
  function open(after) {
    hideNudge(true);
    store.set(OPENED, "1", true);
    clearTimeout(closeT);
    panel.classList.remove("is-closing");
    panel.hidden = false;
    replay(panel, "is-opening");
    launch.classList.add("is-open");
    launch.setAttribute("aria-expanded", "true");
    refresh().then(function () { renderRecent(); if (after) after(); startPoll(); });
  }
  function close() {
    launch.classList.remove("is-open");
    launch.setAttribute("aria-expanded", "false");
    if (calm) panel.hidden = true;
    else {
      panel.classList.add("is-closing");
      closeT = setTimeout(function () { panel.hidden = true; panel.classList.remove("is-closing"); }, 220);
    }
    startPoll();
    launch.focus();
  }

  // ---------- 말 걸기 ----------
  // 20초 머문 사람에게 한 번 — 하루에 한 번만, 창을 이미 열어 본 사람에게는 띄우지 않는다
  function showNudge() {
    var today = new Date().toISOString().slice(0, 10);
    if (store.get(NUDGE) === today || store.get(OPENED, true) || !panel.hidden) return;
    // 판매 · 회사 사이트는 화면 맨 위에서 단추 묶음을 숨긴다 — 단추가 안 보이는 동안에는 말을 걸지 않고 기다린다
    if (floatEl && floatEl.classList.contains("is-off")) { setTimeout(showNudge, 4000); return; }
    nudge = el("div", "ytc-nudge");
    nudge.setAttribute("role", "button"); nudge.tabIndex = 0;
    var tp = pageTopic();
    nudge.appendChild(document.createTextNode(tp ? tp.title : "궁금한 게 있으세요?"));
    nudge.appendChild(el("small", "", tp ? tp.sub : "버튼만 누르면 바로 알려 드려요"));
    var x = btn("ytc-nudge-x", "×", function (e) { e.stopPropagation(); hideNudge(true); });
    x.setAttribute("aria-label", "말풍선 닫기");
    nudge.appendChild(x);
    nudge.addEventListener("click", function () { open(function () { showChat(true); }); });
    nudge.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(function () { showChat(true); }); } });
    dock.insertBefore(nudge, dock.firstChild);
    replay(launch, "ytc-ring");
  }
  function hideNudge(remember) {
    if (nudge) { nudge.remove(); nudge = null; }
    if (remember) store.set(NUDGE, new Date().toISOString().slice(0, 10));
  }

  // ---------- 주소 끝이 #chat 이면 창을 연다 (답변 메일의 '상담창 열기' 단추) ----------
  function fromHash() {
    if (!/^#chat$/.test(location.hash || "")) return;
    history.replaceState(null, "", location.pathname + location.search);
    open(function () { showChat(false); });
  }

  // ---------- 세우기 ----------
  function build() {
    if (me && me.getAttribute("data-css")) {
      var l = document.createElement("link");
      l.rel = "stylesheet"; l.href = me.getAttribute("data-css");
      document.head.appendChild(l);
    }
    tree = cfg.tree || {};
    var root = el("div", "ytc");
    dock = el("div", "ytc-dock");
    launch = el("button", "ytc-launch ytc-enter");
    launch.type = "button";
    launch.setAttribute("aria-haspopup", "dialog");
    launch.setAttribute("aria-expanded", "false");
    launch.setAttribute("aria-controls", "ytc-panel");
    launch.setAttribute("aria-label", "상담창 열기");
    var ic = el("span", "ytc-launch-ic");
    ic.appendChild(svg(ICON_CHAT, "ytc-ic-chat"));
    ic.appendChild(svg(ICON_X, "ytc-ic-x"));
    launch.appendChild(ic);
    launch.appendChild(el("span", "ytc-launch-t", "상담"));
    dot = el("span", "ytc-dot"); dot.hidden = true; dot.setAttribute("aria-hidden", "true");
    launch.appendChild(dot);
    launch.addEventListener("click", function () { if (panel.hidden || panel.classList.contains("is-closing")) open(); else close(); });
    dock.appendChild(launch);

    panel = el("section", "ytc-panel");
    panel.id = "ytc-panel";
    panel.hidden = true;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", (cfg.brand || "") + " 상담");
    panel.addEventListener("keydown", function (e) { if (e.key === "Escape") { if (gate) hideGate(); else close(); } });
    buildHome();
    buildChat();
    var tabs = el("nav", "ytc-tabs");
    tabs.setAttribute("aria-label", "상담창 메뉴");
    var tHome = btn("ytc-tab is-on", null, function () {}); tHome.appendChild(svg(ICON_HOME)); tHome.appendChild(el("span", "", "홈"));
    tHome.setAttribute("aria-current", "page");
    var tChat = btn("ytc-tab", null, function () { showChat(false); }); tChat.appendChild(svg(ICON_CHAT)); tChat.appendChild(el("span", "", "대화"));
    tabs.appendChild(tHome); tabs.appendChild(tChat);
    home.appendChild(tabs);
    root.appendChild(panel);
    root.appendChild(dock);
    document.body.appendChild(root);

    // 판매 사이트에는 이미 오른쪽 아래 '맨 위로 · 카톡 · 전화' 단추 묶음이 있다(스크롤하면 나타남).
    // 카톡 단추 자리는 상담창이 대신하고, 상담 단추는 그 묶음이 보일 때만 그 위로 올라선다.
    // 판매 · 회사 사이트에는 오른쪽 아래 '맨 위로 · 카톡 상담 · 전화 상담' 단추 묶음이 있다.
    // 상담 단추를 따로 띄우지 않고 그 묶음의 '전화 상담' 자리에 넣는다(전화는 상담창 홈의 '다른 방법으로 문의' 에 있다).
    var float = document.querySelector("aside.float");
    floatEl = float;
    if (float) {
      var call = float.querySelector(".float__btn--call");
      launch.className = "float__btn ytc-float-chat";
      launch.querySelector(".ytc-launch-t").className = "ytc-float-chat-t";
      if (call) { float.insertBefore(launch, call); call.style.display = "none"; } else float.appendChild(launch);
      // 말 걸기 풍선은 묶음 위에 뜬다
      var lift = function () {
        var b = float.classList.contains("is-off") ? 20 : 20 + float.offsetHeight + 10;
        dock.style.bottom = "calc(" + b + "px + env(safe-area-inset-bottom))";
        panel.style.bottom = "calc(" + (b + 4) + "px + env(safe-area-inset-bottom))";
        panel.style.height = "min(680px, calc(100vh - " + (b + 28) + "px))";
        if (float.classList.contains("is-off")) hideNudge(false);
      };
      setTimeout(lift, 0);
      if (window.MutationObserver) new MutationObserver(lift).observe(float, { attributes: true, attributeFilter: ["class"] });
      window.addEventListener("resize", lift);
    }

    refresh().then(function () { startPoll(); });
    // 어디서든 data-chat-open 을 누르면 창이 열린다 (본문의 '상담하기' 단추에 붙일 수 있게)
    document.addEventListener("click", function (e) {
      var t = e.target.closest && e.target.closest("[data-chat-open]");
      if (t) { e.preventDefault(); open(function () { showChat(true); }); }
    });
    window.addEventListener("hashchange", fromHash);
    fromHash();
    setTimeout(showNudge, 20000);
  }

  fetch("/chat/config" + (SITE ? "?site=" + encodeURIComponent(SITE) : ""), { credentials: "same-origin" }).then(function (r) { return r.json(); }).then(function (c) {
    if (!c || !c.enabled) return;
    cfg = c;
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build); else build();
  }).catch(function () {});
})();

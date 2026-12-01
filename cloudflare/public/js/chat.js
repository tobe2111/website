// 상담 챗봇 대화창 — 회사 사이트 오른쪽 아래 (서버: src/chat.js)
//
// 흐름: 선택지 버튼 → (직접 쓴 질문은) AI 답변 + 이어 물을 버튼 → 사람이 필요하면
//       카카오톡 채널 친구 확인 → 문의 쓰기(이메일 · 휴대폰 · 내용) → 담당자 답이 이 창과 메일로.
// 바깥 라이브러리 없음. 글자는 전부 textContent 로 넣는다(서버가 돌려준 글도 HTML 로 해석하지 않는다).
(function () {
  "use strict";
  if (window.__ytc) return;
  window.__ytc = 1;
  var me = document.currentScript;
  var KEY = "ytc_tid", NUDGE = "ytc_nudge", OPENED = "ytc_opened";
  var store = {
    get: function (k, s) { try { return (s ? sessionStorage : localStorage).getItem(k) || ""; } catch (e) { return ""; } },
    set: function (k, v, s) { try { (s ? sessionStorage : localStorage).setItem(k, v); } catch (e) {} },
    del: function (k) { try { localStorage.removeItem(k); } catch (e) {} },
  };
  var cfg = null, tid = store.get(KEY), thread = null, menu = {};
  var root, dock, launch, dot, panel, body, input, sendBtn, nudge, pollT = 0, lastQ = "", busy = false;

  // ---------- 작은 도우미 ----------
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function svg(path) {
    var s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("aria-hidden", "true");
    var p = document.createElementNS("http://www.w3.org/2000/svg", "path");
    p.setAttribute("d", path); s.appendChild(p);
    return s;
  }
  var ICON_CHAT = "M12 3C6.5 3 2 6.6 2 11c0 2.8 1.9 5.3 4.7 6.7l-1 3.7c-.1.4.3.7.6.5l4.4-2.9c.4 0 .9.1 1.3.1 5.5 0 10-3.6 10-8S17.5 3 12 3z";
  var ICON_SEND = "M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z";
  function api(method, path, data) {
    var o = { method: method, headers: { accept: "application/json" }, credentials: "same-origin" };
    if (data) { o.headers["content-type"] = "application/json"; o.body = JSON.stringify(data); }
    return fetch(path, o).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) { j._status = r.status; return j; });
    });
  }
  function setTid(t) { if (t && t !== tid) { tid = t; store.set(KEY, t); } }
  function scroll() { body.scrollTop = body.scrollHeight; }
  function here() { return location.pathname; }

  // ---------- 그리기 ----------
  var WHO = { bot: "", staff: "담당자", system: "" };
  function bubble(role, text, extra) {
    extra = extra || {};
    var m = el("div", "ytc-msg ytc-msg--" + role);
    if (role === "staff") m.appendChild(el("span", "ytc-who", (cfg && cfg.brand ? cfg.brand + " " : "") + WHO.staff));
    m.appendChild(el("p", "", text));
    if (extra.link && /^\/(?!\/)/.test(extra.link.href)) {
      var a = el("a", "ytc-go", (extra.link.label || "화면에서 보기") + " →");
      a.href = extra.link.href;
      a.addEventListener("click", function () {
        // 같은 화면 안의 위치면 창을 닫고 그 자리로 — 화면을 보게 하는 게 목적이다
        var u = new URL(a.href, location.href);
        if (u.pathname === location.pathname && u.hash) close();
      });
      m.appendChild(a);
    }
    body.appendChild(m);
    scroll();
    return m;
  }
  function chips(list) {
    var box = el("div", "ytc-chips");
    list.forEach(function (c) {
      var b = el("button", "ytc-chip" + (c.main ? " ytc-chip--main" : ""), c.label);
      b.type = "button";
      b.addEventListener("click", function () {
        [].forEach.call(box.querySelectorAll("button"), function (x) { x.disabled = true; });
        c.run();
      });
      box.appendChild(b);
    });
    body.appendChild(box);
    scroll();
    return box;
  }
  function menuChips(keys) {
    return chips(keys.filter(function (k) { return menu[k]; }).map(function (k) {
      return { label: menu[k].label, main: k === "inquiry", run: function () { pick(k); } };
    }));
  }
  function typing() {
    var m = el("div", "ytc-msg ytc-msg--bot ytc-typing");
    var p = el("p");
    p.setAttribute("aria-label", "답을 쓰는 중");
    p.appendChild(el("i")); p.appendChild(el("i")); p.appendChild(el("i"));
    m.appendChild(p); body.appendChild(m); scroll();
    return m;
  }

  // ---------- 선택지 ----------
  function pick(k) {
    var it = menu[k];
    if (!it) return;
    bubble("user", it.label);
    if (k === "inquiry") return startInquiry();
    var t = typing();
    setTimeout(function () {
      t.remove();
      bubble("bot", it.a, it.go ? { link: { href: it.go[0], label: it.go[1] } } : {});
      var next = (it.next || []).slice();
      if (next.indexOf("inquiry") < 0) next.push("inquiry");
      menuChips(next);
    }, 450);
  }

  // ---------- 직접 쓴 질문 ----------
  function ask(q) {
    if (busy) return;
    q = String(q || "").trim();
    if (!q) return;
    busy = true; sendBtn.disabled = true;
    lastQ = q;
    bubble("user", q);
    var t = typing();
    api("POST", "/chat/ask", { tid: tid, q: q, page: here() }).then(function (j) {
      t.remove();
      if (j.tid) setTid(j.tid);
      var r = j.reply;
      if (!r) { bubble("bot", j.error || "잠시 뒤 다시 해 주세요."); return; }
      bubble(r.role === "system" ? "system" : "bot", r.body, r);
      if (j.relayed) { startPoll(); return; }
      var list = (r.suggestions || []).map(function (s) { return { label: s, run: function () { ask(s); } }; });
      list.push({ label: r.intent === "inquiry" ? "담당자에게 문의 남기기" : "담당자와 상담할래요", main: r.intent === "inquiry",
        run: function () { bubble("user", "담당자와 상담할래요"); startInquiry(); } });
      chips(list);
    }).catch(function () {
      t.remove();
      bubble("bot", "연결이 잠깐 끊겼어요. 다시 보내 주세요.");
    }).then(function () { busy = false; sendBtn.disabled = !input.value.trim(); });
  }

  // ---------- 문의: ① 채널 친구 ② 쓰기 ----------
  function ensureTid() {
    if (tid) return Promise.resolve(tid);
    return api("POST", "/chat/friend-click", { page: here() }).then(function (j) { setTid(j.tid); return tid; });
  }
  function startInquiry() {
    if (thread && thread.inquiry) {
      bubble("system", "이미 문의를 남기셨어요. 더 적으실 말은 아래 입력칸에 쓰시면 담당자에게 그대로 전달돼요.");
      return;
    }
    if (cfg.gate === "none" || (thread && thread.friend)) return inquiryForm();
    friendCard();
  }
  function friendCard(note) {
    var c = el("div", "ytc-card");
    c.appendChild(el("h3", "", "카카오톡 채널 친구 추가가 필요해요"));
    var p = el("p");
    p.appendChild(document.createTextNode(note || "문의 답변과 진행 소식을 카카오톡 채널로도 알려 드려요. "));
    p.appendChild(el("b", "", "채널 친구를 추가하신 뒤"));
    p.appendChild(document.createTextNode(" 문의를 남기실 수 있어요."));
    c.appendChild(p);
    var add = el("a", "ytc-btn ytc-btn--kakao");
    add.href = cfg.channelUrl + "/friend";
    add.target = "_blank"; add.rel = "noopener";
    add.appendChild(el("span", "ytc-step", "1")); add.appendChild(svg(ICON_CHAT));
    add.appendChild(document.createTextNode("채널 친구 추가하기"));
    var check = el("button", "ytc-btn");
    check.type = "button";
    check.appendChild(el("span", "ytc-step", "2"));
    check.appendChild(document.createTextNode(cfg.gate === "kakao" ? "추가했어요 · 카카오로 확인" : "추가했어요 · 문의 쓰기"));
    if (cfg.gate === "link") check.disabled = true;
    add.addEventListener("click", function () {
      ensureTid().then(function () { return api("POST", "/chat/friend-click", { tid: tid, page: here() }); })
        .then(function () { check.disabled = false; });
    });
    check.addEventListener("click", function () {
      check.disabled = true;
      ensureTid().then(function () {
        if (cfg.gate === "kakao") {
          store.set(OPENED, "1", true);
          location.href = "/chat/kakao?tid=" + encodeURIComponent(tid) + "&back=" + encodeURIComponent(here() + location.search);
        } else { c.remove(); inquiryForm(); }
      });
    });
    c.appendChild(add); c.appendChild(check);
    body.appendChild(c); scroll();
  }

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
    var c = el("div", "ytc-card");
    c.appendChild(el("h3", "", "무엇을 도와드릴까요?"));
    c.appendChild(el("p", "", "창을 닫으셔도 답변은 이메일로 이어서 보내 드려요."));
    var f = el("form", "ytc-form");
    f.noValidate = true;
    var err = el("p", "ytc-err"); err.hidden = true; err.setAttribute("role", "alert");
    f.appendChild(err);
    var email = field(f, { label: "이메일", name: "email", type: "email", ph: "name@company.com", auto: "email", req: true, max: 120 });
    var phone = field(f, { label: "휴대폰 번호", name: "phone", type: "tel", ph: "010-1234-5678", auto: "tel", mode: "tel", req: true, max: 20,
      hint: "답변 메일이 스팸함으로 가도 놓치지 않게 필요하면 전화로도 연락드려요" });
    var name = field(f, { label: "이름 · 소속", name: "name", type: "text", ph: "홍길동 / OO상인회", auto: "name", max: 60 });
    var text = field(f, { label: "문의 내용", name: "body", tag: "textarea", ph: "예) 병원 홈페이지를 만들고 싶은데 영어 페이지도 되나요?", req: true, max: 2000, value: lastQ });
    var ag = el("label", "ytc-agree");
    var agree = el("input"); agree.type = "checkbox"; agree.name = "agree";
    ag.appendChild(agree);
    ag.appendChild(el("span", "", "답변 연락을 위해 이메일 · 휴대폰 · 이름을 받고, 1년 뒤 지우는 데 동의합니다. (필수)"));
    f.appendChild(ag);
    var go = el("button", "ytc-btn", "상담 시작"); go.type = "submit";
    f.appendChild(go);
    f.appendChild(el("p", "ytc-fine", "입력하신 연락처는 답변 연락에만 사용합니다."));
    c.appendChild(f);
    body.appendChild(c); scroll();
    setTimeout(function () { email.focus(); }, 50);
    f.addEventListener("submit", function (e) {
      e.preventDefault();
      [email, phone, text].forEach(function (x) { x.removeAttribute("aria-invalid"); });
      go.disabled = true; go.textContent = "보내는 중…";
      api("POST", "/chat/inquiry", { tid: tid, email: email.value, phone: phone.value, name: name.value, body: text.value, agree: agree.checked }).then(function (j) {
        if (j._status === 200) {
          c.remove();
          thread = j;
          // 서버가 붙인 '문의를 받았어요' 안내만 새로 그린다 — 앞 대화는 이미 화면에 있다
          var last = (j.messages || []).filter(function (m) { return m.role === "system"; }).pop();
          if (last) bubble("system", last.body);
          markRendered(j);
          startPoll();
          return;
        }
        if (j.needFriend) { c.remove(); friendCard("카카오톡 채널 친구 확인이 아직이에요. "); return; }
        err.textContent = j.error || "보내지 못했어요. 다시 해 주세요."; err.hidden = false;
        var bad = { email: email, phone: phone, body: text, agree: agree }[j.field];
        if (bad) { bad.setAttribute("aria-invalid", "true"); bad.focus(); }
        go.disabled = false; go.textContent = "상담 시작";
      }).catch(function () {
        err.textContent = "연결이 끊겼어요. 다시 눌러 주세요."; err.hidden = false;
        go.disabled = false; go.textContent = "상담 시작";
      });
    });
  }

  // ---------- 대화방 불러오기 · 담당자 답 받기 ----------
  // onlyNew: 이미 화면에 그린 것 뒤에 온 것만. 방문자 자신의 말은 보낼 때 이미 그렸으므로 다시 그리지 않는다.
  function renderThread(t, onlyNew) {
    var seen = body.getAttribute("data-last") | 0;
    (t.messages || []).forEach(function (m) {
      if (onlyNew && (m.id <= seen || m.role === "user")) return;
      bubble(m.role === "user" ? "user" : m.role, m.body, m);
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
      return j;
    }).catch(function () { return null; });
  }
  function setDot(n) {
    dot.hidden = !n;
    dot.textContent = n > 9 ? "9+" : String(n || "");
    launch.setAttribute("aria-label", n ? "상담창 열기 · 새 답변 " + n + "개" : "상담창 열기");
  }
  function startPoll() {
    clearInterval(pollT);
    if (!thread || !thread.inquiry || thread.status === "done") return;
    pollT = setInterval(function () {
      if (document.hidden) return;
      refresh().then(function (j) {
        if (!j || panel.hidden) return;
        renderThread(j, true);
        if (j.unread) markSeen();
      });
    }, panel.hidden ? 60000 : 15000);
  }
  function markSeen() { if (tid) api("POST", "/chat/seen", { tid: tid }).then(function () { setDot(0); }); }

  // ---------- 열고 닫기 ----------
  var started = false;
  function greet() {
    bubble("bot", "안녕하세요, " + (cfg.brand || "") + "입니다.\n무엇이 궁금하세요? 아래에서 고르시거나 직접 적어 주세요.");
    menuChips(cfg.start || []);
  }
  function open(after) {
    hideNudge(true);
    store.set(OPENED, "1", true);
    panel.hidden = false;
    launch.setAttribute("aria-expanded", "true");
    if (!started) {
      started = true;
      refresh().then(function (t) {
        if (t && t.messages && t.messages.length) {
          bubble("system", "지난 대화를 이어서 보여 드려요.");
          renderThread(t, false);
          if (t.inquiry) bubble("system", t.status === "done" ? "이 문의는 끝났어요. 새로 궁금한 게 있으면 아래 버튼을 눌러 주세요." : "더 적으실 말은 아래 입력칸에 쓰시면 담당자에게 전달돼요.");
          if (!t.inquiry || t.status === "done") menuChips(cfg.start || []);
        } else greet();
        if (t && t.unread) markSeen();
        startPoll();
        if (after) after();
      });
    } else {
      if (thread && thread.unread) { refresh().then(function (t) { if (t) renderThread(t, true); markSeen(); }); }
      startPoll();
      if (after) after();
    }
    setTimeout(function () { if (window.matchMedia("(min-width: 521px)").matches) input.focus(); }, 60);
  }
  function close() {
    panel.hidden = true;
    launch.setAttribute("aria-expanded", "false");
    startPoll();
    launch.focus();
  }

  // ---------- 말 걸기 ----------
  // 20초 머문 사람에게 한 번 — 하루에 한 번만, 창을 이미 열어 본 사람에게는 띄우지 않는다
  function showNudge() {
    var today = new Date().toISOString().slice(0, 10);
    if (store.get(NUDGE) === today || store.get(OPENED, true) || !panel.hidden) return;
    nudge = el("div", "ytc-nudge");
    nudge.setAttribute("role", "button"); nudge.tabIndex = 0;
    nudge.appendChild(document.createTextNode(cfg.nudge || "가격 · 제작 기간이 궁금하세요?"));
    nudge.appendChild(el("small", "", "30초면 바로 알려 드려요"));
    var x = el("button", "ytc-nudge-x", "×"); x.type = "button"; x.setAttribute("aria-label", "말풍선 닫기");
    x.addEventListener("click", function (e) { e.stopPropagation(); hideNudge(true); });
    nudge.appendChild(x);
    nudge.addEventListener("click", function () { open(); });
    nudge.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
    dock.insertBefore(nudge, dock.firstChild);
  }
  function hideNudge(remember) {
    if (nudge) { nudge.remove(); nudge = null; }
    if (remember) store.set(NUDGE, new Date().toISOString().slice(0, 10));
  }

  // ---------- 카카오에서 돌아왔을 때 ----------
  var BACK = {
    ok: null,
    nofriend: "아직 채널 친구가 아니에요. ① 채널 친구 추가를 먼저 누르신 뒤 ② 확인을 다시 눌러 주세요.",
    blocked: "우리 채널을 차단해 두셨어요. 카카오톡에서 차단을 푸신 뒤 다시 확인해 주세요.",
    cancel: "카카오 확인을 취소하셨어요. 친구 추가 뒤 다시 눌러 주세요.",
    error: "카카오 확인 중 문제가 생겼어요. 잠시 뒤 다시 해 주세요.",
    expired: "대화가 만료되었어요. 처음부터 다시 해 주세요.",
  };
  function fromHash() {
    var h = location.hash || "";
    var m = h.match(/^#chat(?:-(\w+))?$/);
    if (!m) return;
    history.replaceState(null, "", location.pathname + location.search);
    var tag = m[1];
    open(function () {
      if (!tag) return;
      if (tag === "ok") {
        bubble("system", "카카오톡 채널 친구 확인을 마쳤어요. 문의를 남겨 주세요.");
        if (thread) thread.friend = true;
        inquiryForm();
      } else if (BACK[tag]) {
        friendCard(BACK[tag] + " ");
      }
    });
  }

  // ---------- 세우기 ----------
  function build() {
    if (me && me.getAttribute("data-css")) {
      var l = document.createElement("link");
      l.rel = "stylesheet"; l.href = me.getAttribute("data-css");
      document.head.appendChild(l);
    }
    (cfg.menu || []).forEach(function (m) { menu[m.k] = m; });
    root = el("div", "ytc");
    // 판매 사이트에는 이미 오른쪽 아래 '맨 위로 · 카톡 · 전화' 단추 묶음이 있다(스크롤하면 나타남).
    // 카톡 단추 자리는 상담창이 대신하고, 상담 단추는 그 묶음 바로 위에 늘 떠 있게 쌓는다.
    var float = document.querySelector("aside.float");
    dock = el("div", "ytc-dock");
    if (float) {
      var k = float.querySelector(".float__btn--kakao");
      if (k) k.hidden = true;
      // 그 묶음은 화면 맨 위에서는 숨었다가(is-off) 내려가면 나타난다 — 보일 때만 그 위로 올라선다
      var lift = function () {
        var b = float.classList.contains("is-off") ? 20 : 20 + float.offsetHeight + 10;
        dock.style.bottom = "calc(" + b + "px + env(safe-area-inset-bottom))";
        panel.style.bottom = "calc(" + (b + 66) + "px + env(safe-area-inset-bottom))";
        panel.style.height = "min(640px, calc(100vh - " + (b + 66 + 24) + "px))";
      };
      setTimeout(lift, 0);
      if (window.MutationObserver) new MutationObserver(lift).observe(float, { attributes: true, attributeFilter: ["class"] });
      window.addEventListener("resize", lift);
    }
    launch = el("button", "ytc-launch");
    launch.type = "button";
    launch.setAttribute("aria-haspopup", "dialog");
    launch.setAttribute("aria-expanded", "false");
    launch.setAttribute("aria-controls", "ytc-panel");
    launch.setAttribute("aria-label", "상담창 열기");
    launch.appendChild(svg(ICON_CHAT));
    launch.appendChild(el("span", "ytc-launch-t", "상담"));
    dot = el("span", "ytc-dot"); dot.hidden = true; dot.setAttribute("aria-hidden", "true");
    launch.appendChild(dot);
    launch.addEventListener("click", function () { if (panel.hidden) open(); else close(); });
    dock.insertBefore(launch, dock.firstChild);

    panel = el("section", "ytc-panel");
    panel.id = "ytc-panel";
    panel.hidden = true;
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", (cfg.brand || "") + " 상담");
    var head = el("header", "ytc-head");
    var hd = el("div");
    hd.appendChild(el("b", "", cfg.brand || "상담"));
    hd.appendChild(el("small", "", cfg.hours || ""));
    head.appendChild(hd);
    var x = el("button", "ytc-x", "×"); x.type = "button"; x.setAttribute("aria-label", "상담창 닫기");
    x.addEventListener("click", close);
    head.appendChild(x);
    body = el("div", "ytc-body");
    body.setAttribute("aria-live", "polite");
    var foot = el("form", "ytc-foot");
    var lab = el("label", "ytc-sr", "질문 입력"); lab.htmlFor = "ytc-in";
    input = el("textarea"); input.id = "ytc-in"; input.rows = 1; input.maxLength = 400;
    input.placeholder = cfg.ai ? "궁금한 걸 적어 주세요" : "궁금한 걸 적어 주세요 (담당자에게 전달)";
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
      ask(q);
    });
    panel.appendChild(head); panel.appendChild(body); panel.appendChild(foot);
    panel.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
    root.appendChild(panel);
    root.appendChild(dock);
    document.body.appendChild(root);

    // 담당자 답이 와 있으면 첫 화면에서 빨간 점으로 알린다
    refresh().then(function () { startPoll(); });
    // 어디서든 data-chat-open 을 누르면 창이 열린다 (본문의 '상담하기' 단추에 붙일 수 있게)
    document.addEventListener("click", function (e) {
      var t = e.target.closest && e.target.closest("[data-chat-open]");
      if (t) { e.preventDefault(); open(); }
    });
    window.addEventListener("hashchange", fromHash);
    fromHash();
    setTimeout(showNudge, 20000);
  }

  fetch("/chat/config", { credentials: "same-origin" }).then(function (r) { return r.json(); }).then(function (c) {
    if (!c || !c.enabled) return;
    cfg = c;
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", build); else build();
  }).catch(function () {});
})();

// 유어팀 홈페이지 — 움직임 · 메뉴 · 상담 신청. 라이브러리 없이 동작한다.
(() => {
  const d = document, root = d.documentElement;
  root.classList.add("js");
  // 이번 방문을 어디서 시작했는지 기억한다 (문의 기록의 '이전 페이지' · '광고' 칸으로 간다).
  // 손님은 보통 블로그 · 상품 페이지로 들어와 몇 장 넘긴 뒤 상담 신청서에 오므로, 신청서 페이지의 직전 주소만으로는 알 수 없다.
  try {
    const qs = new URLSearchParams(location.search), utm = ["utm_source", "utm_medium", "utm_campaign"].map((k) => qs.get(k) || "");
    const ext = d.referrer && !/^https?:\/\/([\w-]+\.)*ur-team\.com(\/|$)/.test(d.referrer) ? d.referrer : "";
    if (!sessionStorage.getItem("ut_src") || ext || utm[0]) {
      // 제미나이(gemini.google.com)가 '구글'로 세지 않게 AI 를 먼저 본다
      const AI = /chatgpt|openai|perplexity|claude\.|gemini\.|bard\.|copilot|grok|(^|\.)x\.ai$|meta\.ai|mistral\.ai|deepseek|you\.com$|wrtn|phind|poe\.com/i;
      let from = "직접 방문";
      if (ext) { const h = new URL(ext).hostname.replace(/^www\./, ""); from = AI.test(h) ? "AI 검색 (" + h + ")" : /google\./.test(h) ? "구글" : /naver\./.test(h) ? "네이버" : /daum\.|kakao\./.test(h) ? "다음 · 카카오" : /instagram\.|facebook\.|fb\./.test(h) ? "인스타그램 · 페이스북" : /bing\./.test(h) ? "빙" : h; }
      else if (AI.test(utm[0])) from = "AI 검색 (" + utm[0].slice(0, 40) + ")"; // 챗GPT 앱처럼 온 곳은 숨기고 utm_source 만 붙이는 경우
      sessionStorage.setItem("ut_src", JSON.stringify({ from, ref: ext.slice(0, 160), land: location.pathname.slice(0, 120), utm }));
      utm.forEach((v, i) => { if (v) sessionStorage.setItem("ut_" + ["utm_source", "utm_medium", "utm_campaign"][i], v); });
    }
  } catch (e) {}
  // 문의를 보낼 때 함께 넣을 값: 'referrer' = "구글 · 첫 페이지 /blog/…"
  const utSrc = () => { try { const s = JSON.parse(sessionStorage.getItem("ut_src") || "null"); if (!s) return {}; return { referrer: `${s.from} · 첫 페이지 ${s.land}`.slice(0, 280), utm_source: s.utm[0] || "", utm_medium: s.utm[1] || "", utm_campaign: s.utm[2] || "" }; } catch (e) { return {}; } };
  window.utSrc = utSrc;
  // 우리 사이트 코드(/assets/js/)에서 난 오류만 사장님께 알린다 (페이지마다 한 번, 서버는 3시간에 한 번만 알림). 브라우저 확장 프로그램 오류는 무시
  addEventListener("error", (e) => { try {
    if (!/\/assets\/js\//.test(e.filename || "") || !/^\/[\w\/-]{1,90}$/.test(location.pathname)) return;
    const k = "ut-jserr:" + location.pathname; if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1");
    navigator.sendBeacon?.(`/api/t?e=jserr&p=${encodeURIComponent(location.pathname)}&w=${encodeURIComponent(`${(e.filename || "").split("/").pop().split("?")[0]}:${e.lineno} ${e.message || ""}`.slice(0, 100))}`);
  } catch (x) {} });
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  // 화면 문구는 페이지 언어를 따른다 (한국어가 기본)
  const EN = root.lang === "en";
  const L = EN ? {
    menuOpen: "Open menu", menuClose: "Close menu",
    needName: "Please enter your name.", needPhone: "Please enter your phone number.", needEmail: "Please enter a valid email address.", badPhone: "Please check your phone number.",
    needAgree: "Please agree to the collection and use of personal information.",
    off: "Online submissions are not open yet. Please reach us by KakaoTalk or phone.", sending: "Sending…", sendingBig: "Sending your file…", doneNoFile: "Thank you. We received your request, but the file did not come through. Please send it by KakaoTalk or email.",
    done: "Thank you. We received your request and will contact you within one business day.", fail: "Sending failed. Please try again, or reach us by KakaoTalk or phone.", submit: "Send",
    fileBig: "The file is larger than {n}MB. Please paste a share link instead, or send it by KakaoTalk or email.",
  } : {
    menuOpen: "메뉴 열기", menuClose: "메뉴 닫기",
    needName: "이름 또는 업체명을 적어 주세요.", needPhone: "연락처를 적어 주세요.", needEmail: "이메일 주소를 정확히 적어 주세요.", badPhone: "연락처 번호를 확인해 주세요.",
    needAgree: "개인정보 수집 · 이용에 동의해 주세요.",
    off: "지금은 온라인 접수 준비 중입니다. 카카오톡이나 전화로 문의해 주세요.", sending: "보내는 중…", sendingBig: "파일을 보내는 중…", doneNoFile: "상담 신청이 접수되었습니다. 다만 파일은 도착하지 않았습니다. 카카오톡이나 이메일로 파일을 보내 주세요.",
    done: "상담 신청이 접수되었습니다. 영업일 기준 1일 안에 연락드리겠습니다.", fail: "보내지 못했습니다. 다시 한 번 눌러 주시거나 카카오톡 · 전화로 문의해 주세요.", submit: "상담 신청하기",
    fileBig: "첨부 파일이 {n}MB 를 넘습니다. 공유 링크를 붙여 주시거나 카카오톡 · 이메일로 보내 주세요.",
  };

  // ── 상담 챗봇 — 홈페이지 제작 엔진이 /chat/* 로 내주는 대화창(_worker.js 의 다리를 거쳐 같은 주소에서 뜬다).
  //    한국어 페이지에만 띄운다(질문 · 답이 한국어). 관리자 화면에는 띄우지 않는다.
  if (!EN && !/^\/(admin|q)\//.test(location.pathname)) {
    const cs = d.createElement("script");
    cs.defer = true; cs.src = "/chat/widget.js";
    cs.dataset.css = "/chat/widget.css"; cs.dataset.site = "urteam";
    d.head.appendChild(cs);
  }

  // ── 머리말: 어두운 첫 화면 위에서는 투명, 지나가면 흰 바탕. 빨리 내리면 숨고 올리면 나타난다
  const hd = d.querySelector("[data-hd]");
  const float = d.querySelector(".float");
  if (float) {
    const up = d.createElement("button");
    up.type = "button"; up.className = "totop";
    up.setAttribute("aria-label", EN ? "Back to top" : "맨 위로");
    up.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
    up.addEventListener("click", () => scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }));
    float.prepend(up);
  }
  const darkTop = d.querySelector(".hero, .phero--media");
  if (darkTop && hd) {
    new IntersectionObserver(([en]) => hd.classList.toggle("is-over", en.isIntersecting && !d.body.classList.contains("menu-open")),
      { rootMargin: `-${hd.offsetHeight}px 0px 0px 0px`, threshold: 0.02 }).observe(darkTop);
  }
  let lastY = 0, ticking = false;
  addEventListener("scroll", () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const y = scrollY;
      if (!d.body.classList.contains("menu-open")) hd?.classList.toggle("is-hidden", y > 500 && y > lastY + 4);
      if (y < lastY - 4) hd?.classList.remove("is-hidden");
      float?.classList.toggle("is-off", y < 300);
      if (Math.abs(y - lastY) > 4) float?.classList.toggle("is-down", y > lastY); // 휴대폰: 내려 읽는 동안 '맨 위로'는 숨긴다
      hd?.classList.toggle("is-scrolled", y > 8);
      lastY = y; ticking = false;
    });
  }, { passive: true });
  float?.classList.add("is-off");

  // ── 모바일 메뉴
  const burger = d.querySelector("[data-burger]");
  const mnav = d.getElementById("mnav");
  const setMenu = (open) => {
    burger.setAttribute("aria-expanded", String(open));
    burger.setAttribute("aria-label", open ? L.menuClose : L.menuOpen);
    mnav.hidden = !open;
    d.body.classList.toggle("menu-open", open);
    hd.classList.toggle("is-over", false);
    if (open) [...mnav.children].forEach((a, i) => a.style.setProperty("--i", i));
  };
  burger?.addEventListener("click", () => setMenu(burger.getAttribute("aria-expanded") !== "true"));
  mnav?.addEventListener("click", (e) => { if (e.target.closest("a")) setMenu(false); });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && !mnav?.hidden) { setMenu(false); burger.focus(); } });

  // ── 첫 화면 글자가 한 줄씩 올라온다
  const hero = d.querySelector(".hero");
  if (hero) {
    hero.querySelectorAll(".ln > span").forEach((s, i) => s.style.setProperty("--i", i));
    requestAnimationFrame(() => requestAnimationFrame(() => hero.classList.add("is-ready")));
  }

  // ── 분류 버튼: 마케팅 상품은 고른 분류만 또렷하게, 블로그는 고른 주제만 남긴다
  // 거르기 단추가 없는 목록(주제별 모음 페이지, data-solo)도 같은 '더 보기 · 찾기'를 쓴다
  d.querySelectorAll(".pfilter, [data-prods][data-solo]").forEach((bar) => {
    const list = bar.matches("[data-solo]") ? bar : bar.parentElement.querySelector("[data-prods]");
    if (!list) return;
    const hide = list.hasAttribute("data-hide");
    const cards = [...list.querySelectorAll("[data-cat]")];
    // 블로그 목록: 주제 + 검색어에 맞는 글을 12편씩 보여 준다
    const step = +list.dataset.page || 0;
    const box = bar.parentElement;
    const q = box.querySelector("[data-psearch]"), more = box.querySelector("[data-pmore]"), count = box.querySelector("[data-pcount]"), empty = box.querySelector("[data-pempty]");
    let f = "all", shown = step;
    const text = new Map();
    const apply = () => {
      const words = q ? q.value.trim().toLowerCase().split(/\s+/).filter(Boolean) : [];
      let n = 0;
      cards.forEach((p) => {
        let ok = f === "all" || p.dataset.cat === f;
        if (ok && words.length) {
          if (!text.has(p)) text.set(p, p.textContent.toLowerCase());
          ok = words.every((w) => text.get(p).includes(w));
        }
        if (ok) n++;
        const off = !ok || (step && n > shown);
        if (hide) p.hidden = off; else p.classList.toggle("is-dim", off);
      });
      if (more) { more.parentElement.hidden = n <= shown; more.textContent = more.dataset.label + " (" + Math.min(shown, n) + " / " + n + ")"; }
      if (count) count.textContent = words.length ? n + (list.dataset.unit || "") : "";
      if (empty) empty.hidden = n > 0;
    };
    bar.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-f]");
      if (!b) return;
      bar.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      f = b.dataset.f; shown = step;
      apply();
      // 고른 주제를 주소에 남겨, 그 주제만 보이는 화면을 공유 · 즐겨찾기할 수 있게
      if (hide) try { history.replaceState(null, "", f === "all" ? location.pathname : "#" + encodeURIComponent(f)); } catch (_) {}
    });
    if (q) q.addEventListener("input", () => { shown = step; apply(); });
    if (more) more.addEventListener("click", () => { shown += step; apply(); });
    // 주소에 주제가 적혀 들어왔으면 그 주제를 눌러 둔다
    let pre = null;
    if (hide && location.hash.length > 1) {
      let want = ""; try { want = decodeURIComponent(location.hash.slice(1)); } catch (_) {}
      pre = [...bar.querySelectorAll("button[data-f]")].find((x) => x.dataset.f === want);
    }
    if (pre) pre.click(); else if (step) apply();
  });

  // ── 블로그 글: 공유하기 · 주소 복사
  d.querySelectorAll("[data-share]").forEach((b) => {
    if (!navigator.share) { b.hidden = true; return; }
    b.addEventListener("click", () => { navigator.share({ title: d.title, url: location.href }).catch(() => {}); });
  });
  d.querySelectorAll("[data-copy]").forEach((b) => {
    const label = b.textContent;
    b.addEventListener("click", () => {
      const done = () => { b.textContent = b.dataset.done; setTimeout(() => { b.textContent = label; }, 2000); };
      if (navigator.clipboard) navigator.clipboard.writeText(location.href).then(done).catch(() => {});
    });
  });

  // ── 옆으로 밀리는 표: 키보드로도 좌우로 움직일 수 있게 (넘칠 때만)
  d.querySelectorAll(".tbl-wrap, .bro__table, .prose table").forEach((t) => {
    if (t.scrollWidth > t.clientWidth + 1) { t.tabIndex = 0; if (!t.hasAttribute("aria-label")) t.setAttribute("aria-label", d.documentElement.lang === "en" ? "Table, scroll sideways" : "표, 좌우로 밀어서 보기"); }
  });

  // ── 오른쪽 마우스(우클릭) 메뉴와 사진 끌어다 저장하기를 막는다
  // 글자 입력 칸에서는 붙여넣기 등을 위해 그대로 둔다
  const editable = (t) => t && t.closest && t.closest("input, textarea, [contenteditable]");
  d.addEventListener("contextmenu", (e) => { if (!editable(e.target)) e.preventDefault(); });
  d.addEventListener("dragstart", (e) => { if (e.target && e.target.tagName === "IMG") e.preventDefault(); });

  // ── 블로그 조회수: 시작 숫자(data-base) + 날마다 늘어나는 수 + 글을 연 횟수
  const vEls = [...d.querySelectorAll("[data-views]")];
  if (vEls.length && location.protocol.startsWith("http")) {
    const word = EN ? "Views" : "조회";
    // 시작 숫자 + 기준일부터 지난 날수 × 하루 증가분 + 실제로 센 조회수(저장 공간을 연결했을 때만)
    const grown = (el) => (+el.dataset.base || 0) + Math.max(0, Math.floor((Date.now() - (+el.dataset.t0 || Date.now())) / 864e5)) * (+el.dataset.rate || 0);
    const show = (m) => vEls.forEach((el) => { el.textContent = word + " " + (grown(el) + (m[el.dataset.views] || 0)).toLocaleString("en-US"); });
    // 글을 열 때마다 +1. 저장 공간(VIEWS)이 연결돼 있으면 모두가 함께 보는 숫자에 더해지고,
    // 연결 전에는 이 브라우저에 적어 두어 다시 열 때 늘어난 숫자가 보이게 한다
    const local = (k) => { try { return +localStorage.getItem("ut_vl_" + k) || 0; } catch { return 0; } };
    const me = d.querySelector("[data-views-hit]");
    let hit = Promise.resolve({});
    if (me) {
      const k = me.dataset.views;
      try { localStorage.setItem("ut_vl_" + k, String(local(k) + 1)); } catch { /* 적지 못해도 화면은 뜬다 */ }
      hit = fetch("/api/views?s=" + encodeURIComponent(k), { method: "POST" }).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
    }
    const withLocal = (m) => { vEls.forEach((el) => { const k = el.dataset.views; if (!m[k]) m[k] = local(k); }); return m; };
    show(withLocal({}));
    // 뒤로 가기로 목록에 돌아오면 브라우저가 저장해 둔 옛 화면을 그대로 꺼내므로, 그때 다시 계산한다
    let last = {};
    addEventListener("pageshow", (e) => { if (e.persisted) show(withLocal({ ...last })); });
    Promise.all([fetch("/api/views").then((r) => (r.ok ? r.json() : {})).catch(() => ({})), hit]).then(([all, mine]) => {
      for (const [k, n] of Object.entries(mine)) all[k] = Math.max(all[k] || 0, n);
      last = all;
      show(withLocal({ ...all }));
    });
  }

  // ── 흐르는 로고 줄: 내용을 한 번 더 붙여 끊김 없이 돈다
  d.querySelectorAll(".marquee__track").forEach((t) => {
    t.append(...[...t.children].map((c) => { const k = c.cloneNode(true); k.setAttribute("aria-hidden", "true"); return k; }));
  });

  // ── 숫자가 0부터 올라간다: <b data-count="43">43</b>
  const countUp = (el) => {
    const end = parseFloat(el.dataset.count);
    const dec = (el.dataset.count.split(".")[1] || "").length;
    const fmt = (v) => v.toLocaleString("ko-KR", { minimumFractionDigits: dec, maximumFractionDigits: dec });
    if (reduce) { el.textContent = fmt(end); return; }
    const t0 = performance.now(), dur = 1600, run = (el._run = (el._run || 0) + 1);
    const tick = (t) => {
      if (run !== el._run) return; // 다시 들어와 새로 시작했으면 이전 것은 멈춘다
      const p = Math.max(0, Math.min(1, (t - t0) / dur)), e = 1 - Math.pow(1 - p, 4);
      el.textContent = fmt(end * e);
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };

  // ── 화면에 들어오면 나타나기
  const groups = d.querySelectorAll("[data-stagger]");
  groups.forEach((g) => [...g.children].forEach((c, i) => { if (!c.hasAttribute("data-reveal")) c.setAttribute("data-reveal", g.dataset.stagger || ""); c.style.setProperty("--i", Math.min(i, 8)); }));
  d.querySelectorAll(".bubbles").forEach((g) => [...g.children].forEach((c, i) => c.style.setProperty("--i", i)));
  // 화면 밖으로 완전히 나가면 처음 상태로 되돌려, 다시 스크롤해 오면 또 움직인다
  // (움직임 줄이기 설정이면 한 번 보여 준 뒤 그대로 둔다)
  const io = new IntersectionObserver((entries) => {
    for (const en of entries) {
      const el = en.target;
      const counts = el.matches("[data-count]") ? [el] : [...el.querySelectorAll("[data-count]")];
      if (en.isIntersecting) {
        if (el.classList.contains("is-in")) continue;
        el.classList.add("is-in");
        counts.forEach(countUp);
        if (reduce) io.unobserve(el);
      } else if (el.classList.contains("is-in")) {
        el.classList.remove("is-in");
        counts.forEach((c) => { c._run = (c._run || 0) + 1; });
      }
    }
  }, { rootMargin: "0px 0px 20% 0px", threshold: 0 });
  d.querySelectorAll("[data-reveal], [data-wipe], .bubbles, .steps, .bars, .funnel, .flow, .principle, .slogan, [data-count]").forEach((el) => io.observe(el));

  // ── 첫 화면 영상: 움직임 줄이기 설정이면 멈춘다
  d.querySelectorAll("video[autoplay]").forEach((v) => { if (reduce) v.pause(); });

  // ── 상담 신청: 담당자 메일(FormSubmit) 또는 엔진의 상담 DB(/lead-in/<조직>)로 보낸다
  // 3D 뷰어에서 모델에 번호로 표시한 그림: 문의서에 작게 보여 주고, 보낼 때 함께 보낸다 (빼기 가능)
  const utShot = window.utShot = (f, blob) => {
    f.querySelector(".p3-mshot")?.remove(); f._shot = blob || null; if (!blob) return;
    const w = d.createElement("div"), im = d.createElement("img"), t = d.createElement("p"), x = d.createElement("button"); w.className = "p3-mshot"; im.src = URL.createObjectURL(blob); im.alt = EN ? "Your marked picture" : "모델에 표시한 그림"; t.textContent = EN ? "Your marked picture goes with this message." : "표시한 그림을 함께 보냅니다."; x.type = "button"; x.textContent = EN ? "Remove" : "빼기";
    x.addEventListener("click", () => utShot(f, null)); w.append(im, t, x); const up = f.querySelector('input[type="file"]')?.closest("label"); if (up) up.before(w); else f.prepend(w);
  };
  d.querySelectorAll("form[data-lead]").forEach((f) => {
    const out = f.querySelector("[data-msg]");
    // 접수가 끝나면 '카톡으로 바로 상담하기' 단추를 붙인다 — 답은 카카오톡 채널 채팅방 한 곳에서 한다
    const kakaoUrl = d.querySelector(".float__btn--kakao")?.href || "https://pf.kakao.com/_AITdn/chat";
    // 문의 번호(서버가 준 것): 카톡 버튼을 누르면 복사돼서, 손님이 채팅방에 붙여 넣기만 하면 사장님이 문의함에서 바로 찾는다
    let leadNo = new URLSearchParams(location.search).get("no") || "";
    if (!/^\d{4}-\d{4}$/.test(leadNo)) leadNo = "";
    const KIC = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#191600" d="M12 3.2C6.5 3.2 2 6.7 2 11c0 2.8 1.9 5.2 4.7 6.6l-1 3.6c-.1.3.3.6.6.4l4.3-2.8c.5.1 1 .1 1.4.1 5.5 0 10-3.5 10-7.9S17.5 3.2 12 3.2z"/></svg>';
    const showNo = () => { const el = out && out.querySelector(".kdone__no"); if (!el) return; el.hidden = !leadNo; el.querySelector("b").textContent = leadNo; };
    const say = (text, ok) => { if (!out) return; out.textContent = text; out.className = "msg " + (ok ? "ok" : "err");
      if (ok && f.classList.contains("qform")) { f.classList.add("is-done"); try { sessionStorage.removeItem("ut-ask"); } catch (e) {} } // 짧은 문의 칸: 접수되면 적는 칸을 접고 완료만 보인다
      if (ok && (text === L.done || text === L.doneNoFile) && !EN) {
        const box = d.createElement("div"); box.className = "kdone";
        box.innerHTML = `<a class="kdone__chat" href="${kakaoUrl}" target="_blank" rel="noopener">${KIC}<span>카카오톡으로 빠르게 상담</span></a>` +
          `<div class="kdone__qr"><img src="/assets/img/kakao-chat-qr.svg" alt="카카오톡 상담 채팅방 QR 코드" width="92" height="92"><p><b>휴대폰 카톡으로 이어 가기</b><br>카메라로 비추면 채팅방이 열려요. PC 카톡이 있으면 위 버튼을 눌러도 돼요.</p></div>` +
          `<a class="kdone__friend" href="${kakaoUrl.replace(/\/chat\/?$/, "")}/friend" target="_blank" rel="noopener">+ 채널 친구 추가</a><p class="kdone__sub">진행 상황과 소식을 카톡으로 받아 보세요</p>` +
          `<p class="kdone__no" hidden>문의 번호 <b></b> · 카톡 버튼을 누르면 자동으로 복사돼요</p><p class="kdone__toast" role="status" hidden></p>`;
        out.appendChild(box); showNo();
        box.querySelector(".kdone__chat").addEventListener("click", () => { // 이동은 막지 않는다. 복사가 안 돼도 카톡은 열린다
          if (!leadNo) return; const t = box.querySelector(".kdone__toast");
          const okc = () => { t.hidden = false; t.textContent = `문의 번호 ${leadNo} 를 복사했어요. 채팅창에 붙여 넣어 보내 주시면 바로 이어서 상담해요.`; };
          try { navigator.clipboard.writeText(`문의 번호 ${leadNo}`).then(okc, () => {}); } catch (e) {}
        });
      }
      if (!ok && text === L.fail) { // 둘 다 안 됐을 때: 적은 내용은 그대로 두고, 바로 이어 갈 카카오톡 단추를 붙인다
        const box = d.createElement("div"); box.className = "kdone";
        box.innerHTML = `<a class="kdone__chat" href="${kakaoUrl}" target="_blank" rel="noopener">${KIC}<span>${EN ? "Chat on KakaoTalk" : "카카오톡으로 문의하기"}</span></a>`;
        out.appendChild(box); }
      out.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" }); };
    // 인터넷이 멈추면 끝없이 기다리지 않게: ms 뒤에 끊는다
    const post = (url, opt, ms) => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms); return fetch(url, { ...opt, method: "POST", signal: c.signal }).then((r) => r.json().catch(() => ({})).then((j) => ({ ok: r.ok, j }))).finally(() => clearTimeout(t)); };
    const q = new URLSearchParams(location.search);
    // ?topic=병원 마케팅 처럼 들어오면 관심 분야를 미리 체크해 둔다 (어느 페이지에서 왔는지)
    const topic = q.get("topic");
    if (topic) { const want = topic.split(","); f.querySelectorAll('[data-msg-part][type="checkbox"]').forEach((el) => { if (want.includes(el.value)) el.checked = true; }); }
    // 블로그 글의 상담 버튼으로 들어오면 어떤 글을 읽고 왔는지 상담 내용에 함께 남긴다
    const from = q.get("from"), fromEl = f.querySelector("[data-from]");
    if (from && fromEl) fromEl.value = from.slice(0, 120);
    // '더 자세히' 안에서는 고른 분야에 맞는 질문만 보인다 (아무것도 안 골랐으면 둘 다)
    const interest = [...f.querySelectorAll('fieldset:not([data-for]) input[type="checkbox"]')];
    const DIST = ["국내 유통", "해외 수출", "Domestic Distribution", "Global Export"];
    const syncMore = () => {
      const on = interest.filter((el) => el.checked).map((el) => el.value);
      const dist = on.some((v) => DIST.includes(v)), mk = on.some((v) => !DIST.includes(v));
      const none = !on.length;
      f.querySelectorAll('fieldset[data-for="dist"]').forEach((x) => { x.hidden = !(none || dist); });
      f.querySelectorAll('fieldset[data-for="mk"]').forEach((x) => { x.hidden = !(none || mk); });
    };
    interest.forEach((el) => el.addEventListener("change", syncMore));
    syncMore();
    // 3D 파일 변환기에서 넘어왔으면 크기 · 물건을 미리 채운다
    try { const pre = JSON.parse(sessionStorage.getItem("p3-prefill") || "null");
      if (pre) for (const [k, v] of [["크기", pre.size], ["Size", pre.size], ["만들 물건", pre.item], ["Item", pre.item]]) { const el = f.querySelector(`[data-msg-part="${k}"]`); if (el && !el.value && v) el.value = v; }
      // 어느 무료 도구에서 왔는지 — 메일에 '유입 도구'로 실린다
      if (pre && pre.src && f.querySelector('input[type="file"]')) { const h = d.createElement("input"); h.type = "hidden"; h.dataset.msgPart = EN ? "From tool" : "유입 도구"; h.value = `${pre.src} (${pre.srcPath})`; f.appendChild(h); f.dataset.fromTool = pre.srcPath; }
    } catch (e) {}
    // 접어 둔 '더 적기' 안에 미리 채워진 값이 있으면 펼쳐서 보여 준다
    const more = f.querySelector(".fmore");
    if (more && [...more.querySelectorAll('input:not([type="checkbox"]), textarea')].some((el) => el.value)) more.open = true;
    // 무료 도구에서 보던 모델(3MF)을 첨부 칸에 자동으로 넣는다
    const fileIn = f.querySelector('input[type="file"]');
    if (fileIn && window.indexedDB && window.DataTransfer) try {
      const r = indexedDB.open("ut-p3", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("kv");
      r.onsuccess = () => { try {
        const g = r.result.transaction("kv").objectStore("kv").get("handoff");
        g.onsuccess = () => {
          const h = g.result; if (!h || Date.now() - h.at > 3 * 3600e3) return;
          const note = d.createElement("p"); note.className = "p3-attached";
          if (h.big || !h.blob) { if (more) more.open = true; note.textContent = EN ? `Your model (${h.name}, ${(h.size / 1048576).toFixed(1)} MB) is too large to attach here. Please send it by KakaoTalk or paste a share link below.` : `보시던 모델(${h.name}, ${(h.size / 1048576).toFixed(1)} MB)은 24MB 가 넘어 자동으로 붙이지 못했습니다. 카카오톡으로 보내 주시거나 아래에 공유 링크를 붙여 주세요.`; }
          else {
            const dt = new DataTransfer(); dt.items.add(new File([h.blob], h.name, { type: "model/3mf" })); fileIn.files = dt.files;
            note.textContent = EN ? `Attached the model you were viewing: ${h.name} (${(h.size / 1048576).toFixed(2)} MB). ` : `보시던 모델을 첨부했습니다: ${h.name} (${(h.size / 1048576).toFixed(2)} MB) `;
            const x = d.createElement("button"); x.type = "button"; x.textContent = EN ? "Remove" : "빼기";
            x.addEventListener("click", () => { fileIn.value = ""; note.remove(); }); note.appendChild(x);
          }
          fileIn.closest("label").after(note);
          utShot(f, h.shot);
        };
      } catch (e) {} };
    } catch (e) {}
    // 짧은 문의 칸: 적던 내용은 다른 글을 보고 와도 남아 있게(이 탭에서만, 이름 · 연락처는 저장하지 않음), 고른 사진은 작게 보여 준다
    const draft = f.querySelector("[data-draft]"), up = f.querySelector("[data-up]");
    if (draft) try { if (!draft.value) draft.value = sessionStorage.getItem("ut-ask") || "";
      draft.addEventListener("input", () => { try { sessionStorage.setItem("ut-ask", draft.value); } catch (e) {} }); } catch (e) {}
    if (f.classList.contains("qform")) f.addEventListener("input", () => { if (out && out.classList.contains("err")) { out.textContent = ""; out.className = "msg"; } }); // 고치기 시작하면 오류 문구를 지운다
    // 휴대폰 사진은 5MB 를 넘는 일이 흔하다 → 3MB 넘는 사진은 긴 변 2400px 로 줄여 붙인다. 못 줄인 사진 · 큰 파일은 고른 자리에서 바로 알리고, 문의는 그대로 보낼 수 있게 칸을 비운다
    const shrink = async (x) => { const im = new Image(), u = URL.createObjectURL(x);
      try { im.src = u; await im.decode(); const k = Math.min(1, 2400 / Math.max(im.naturalWidth, im.naturalHeight)), c = d.createElement("canvas");
        c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
        const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
        const b = await new Promise((r) => c.toBlob(r, "image/jpeg", .88)); return b && b.size < x.size ? new File([b], x.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : x;
      } catch (e) { return x; } finally { URL.revokeObjectURL(u); } };
    if (up && fileIn) { const say0 = up.textContent, lim = (Number(fileIn.dataset.maxMb) || 5) * 1048576; let turn = 0;
      const big = d.createElement("input"); big.type = "hidden"; big.dataset.msgPart = "붙이지 못한 파일"; f.appendChild(big);
      fileIn.addEventListener("change", async () => {
        const my = ++turn; let x = fileIn.files[0]; const old = up.parentNode.querySelector("img"); if (old) { URL.revokeObjectURL(old.src); old.remove(); }
        f.querySelector(".p3-attached")?.remove(); big.value = "";
        if (x && x.size > 3 * 1048576 && /^image\/(jpe?g|png|webp)$/.test(x.type) && window.DataTransfer) {
          up.textContent = EN ? "Preparing your photo…" : "사진을 준비하는 중…";
          const job = shrink(x); f._photo = job; const y = await job; if (my !== turn) return; f._photo = null;
          if (y !== x) { const dt = new DataTransfer(); dt.items.add(y); fileIn.files = dt.files; x = y; }
        } else f._photo = null;
        if (x && x.size > lim) { const mb = (x.size / 1048576).toFixed(1); fileIn.value = ""; big.value = `${x.name} (${mb}MB)`;
          const note = d.createElement("p"); note.className = "p3-attached"; note.setAttribute("role", "status");
          note.textContent = EN ? `${x.name} (${mb} MB) is too large to attach here. Send this form first, then send the file by KakaoTalk or email.` : `${x.name} (${mb}MB)은 커서 여기에 붙지 않습니다. 문의를 먼저 보내고, 파일은 카카오톡이나 이메일로 보내 주세요.`;
          fileIn.closest("label").after(note); x = null; }
        up.textContent = x ? `${x.name} (${EN ? "tap to change" : "바꾸려면 누르세요"})` : say0;
        if (x && /^image\//.test(x.type)) { const im = new Image(); im.alt = ""; im.src = URL.createObjectURL(x); up.before(im); }
      }); }
    // 휴대폰 번호: 숫자만 눌러도 010-1234-5678 로 끊어 준다 (지우는 중 · 가운데를 고치는 중에는 건드리지 않는다)
    const tel = !EN && f.querySelector('[name="phone"]');
    if (tel) tel.addEventListener("input", (e) => { const n = tel.value.replace(/\D/g, "");
      if (/^delete/.test(e.inputType || "") || !/^01\d/.test(n) || /[^\d\s-]/.test(tel.value) || tel.selectionStart !== tel.value.length) return;
      tel.value = n.length < 4 ? n : n.length < 8 ? `${n.slice(0, 3)}-${n.slice(3)}` : n.length === 10 ? `${n.slice(0, 3)}-${n.slice(3, 6)}-${n.slice(6)}` : `${n.slice(0, 3)}-${n.slice(3, 7)}-${n.slice(7, 11)}`; });
    if (q.get("sent")) say(q.get("sent"), true);
    if (q.get("err")) say(q.get("err"), false);
    // 어디서 왔는지(광고 링크의 utm, 들어오기 전 페이지) — 어떤 광고가 상담을 만들었는지 보려고
    for (const k of ["utm_source", "utm_medium", "utm_campaign"]) {
      const v = q.get(k) || sessionStorageGet(k);
      if (v) { sessionStorageSet(k, v); const el = f.querySelector(`[name="${k}"]`); if (el) el.value = v; }
    }
    const ref = f.querySelector('[name="referrer"]'), src = utSrc();
    if (ref) ref.value = src.referrer || "";
    for (const k of ["utm_source", "utm_medium", "utm_campaign"]) { const el = f.querySelector(`[name="${k}"]`); if (el && !el.value && src[k]) el.value = src[k]; }
    // 빠뜨린 칸으로 데려가 한 번 흔들어 알려 준다. 고치기 시작하면 표시를 지운다
    const miss = (el) => { el.focus(); el.classList.remove("is-miss"); void el.offsetWidth; el.classList.add("is-miss"); el.addEventListener("input", () => el.classList.remove("is-miss"), { once: true }); };
    f.addEventListener("submit", (e) => {
      if (f._photo) { e.preventDefault(); f._photo.then(() => setTimeout(() => f.requestSubmit(), 0)); return; } // 사진을 줄이는 중이면 끝난 뒤 이어서 보낸다
      const need = [["name", L.needName], ["phone", L.needPhone]];
      for (const [n, m] of need) {
        const el = f.querySelector(`[name="${n}"]`);
        if (el && !el.value.trim()) { e.preventDefault(); say(m, false); miss(el); return; }
      }
      const ph = f.querySelector('[name="phone"]'); // 연락처는 필수: 서버도 숫자 8자리부터 받는다
      if (ph && ph.value.replace(/\D/g, "").length < 8) { e.preventDefault(); say(L.badPhone, false); miss(ph); return; }
      const em = f.querySelector('[name="email"]'); // 이메일은 required 칸에서만 필수, 선택 칸은 적었을 때만 모양을 본다
      if (em && (em.required || em.value.trim()) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em.value.trim())) { e.preventDefault(); say(L.needEmail, false); miss(em); return; }
      const agree = f.querySelector('[name="agree"]');
      if (agree && !agree.checked) { e.preventDefault(); say(L.needAgree, false); miss(agree); return; }
      // 첨부 파일(견적 문의): 메일 전달 서비스가 받는 크기를 넘으면 보내기 전에 알린다
      const fileEl = f.querySelector('input[type="file"]'), picked = fileEl && fileEl.files && fileEl.files[0];
      const maxMb = Number(fileEl?.dataset.maxMb) || 5;
      if (picked && picked.size > maxMb * 1024 * 1024) { e.preventDefault(); say(L.fileBig.replace("{n}", maxMb), false); fileEl.focus(); return; }
      if (f.dataset.fromTool) try { navigator.sendBeacon?.(`/api/t?e=lead&p=${encodeURIComponent(f.dataset.fromTool)}`); } catch (e2) {}
      // 여러 칸(관심 분야 · URL · 문제점 · 강점 · 희망 채널)을 상담 내용 한 칸으로 묶는다
      const groups = new Map();
      f.querySelectorAll("[data-msg-part]").forEach((el) => {
        if ((el.type === "checkbox" || el.type === "radio") && !el.checked) return;
        const v = (el.value || "").trim();
        if (!v) return;
        const k = el.dataset.msgPart;
        groups.set(k, [...(groups.get(k) || []), v]);
      });
      const msg = f.querySelector('[name="message"]');
      if (msg) msg.value = [...groups].map(([k, v]) => `[${k}] ${v.join(", ")}`).join("\n").slice(0, 2000);
      // 관리자 '문의함'에도 같은 내용을 남긴다 (첨부 파일 포함). 메일 전달과 따로 가므로 한쪽이 실패해도 다른 쪽은 남는다
      let offline = false; leadNo = ""; // offline: 서버가 오류를 준 것이 아니라 아예 닿지 않았거나 멈춘 것
      const heavy = picked && picked.size > 5 * 1048576; // 메일 전달 서비스가 못 받는 크기: 파일은 관리자 문의함에만 넣는다
      const lost = picked ? `\n[받지 못한 파일] ${picked.name} (${(picked.size / 1048576).toFixed(1)}MB)` : "";
      const toInbox = (noFile) => { try {
        const fd = new FormData(); offline = false;
        for (const el of f.querySelectorAll("input[name], textarea[name], select[name]")) { if (!el.name || el.disabled || el.type === "checkbox" || el.type === "radio") continue; if (el.type === "file") { if (el.files[0] && !noFile) fd.append("attachment", el.files[0]); } else if (el.value) fd.append(el.name, el.value); }
        if (noFile) fd.set("message", (fd.get("message") || "") + lost);
        if (f._shot) fd.append("shot", f._shot, "marked.jpg"); // 3D 뷰어에서 모델에 표시한 그림
        fd.append("page", location.pathname); fd.append("lang", EN ? "en" : "ko");
        { const src = utSrc(); for (const k of ["referrer", "utm_source", "utm_medium", "utm_campaign"]) if (src[k] && !fd.get(k)) fd.append(k, src[k]); }
        try { const ab = localStorage.getItem("ut-qab"); if (ab === "open" || ab === "gate") fd.append("ab", ab); } catch (e5) {} // 3D 견적 A/B 시험: 어느 쪽 손님의 문의인지
        return post("/api/lead", { body: fd, keepalive: !picked && !f._shot }, heavy && !noFile ? 180000 : picked || f._shot ? 60000 : 20000).then(({ j }) => { if (j && /^\d{4}-\d{4}$/.test(j.no || "")) { leadNo = j.no; showNo(); return true; } return false; }).catch(() => { offline = true; return false; });
      } catch (e3) { return Promise.resolve(false); } };
      if (f.getAttribute("action") === "#") {
        e.preventDefault();
        say(L.off, false);
        return;
      }
      // 방문 통계(구글 애널리틱스): 문의서 보냈다는 신호만 남긴다(이름 · 연락처는 보내지 않음)
      try { window.gtag && gtag("event", "lead_submit", { lead_page: location.pathname }); } catch (e4) {}
      document.querySelector("[data-ask-bar]")?.remove(); // 문의한 손님에게 아래 띠를 다시 띄우지 않는다
      try { localStorage.removeItem("ut-lastq"); } catch (e6) {} // 지난 견적 띠(아래)를 더 띄우지 않는다
      // 견적 창의 '추천받기'로 들어온 문의도 견적 화면 A/B 숫자에 한 번 센다 (p3-tools.js 의 abHit 과 같은 열쇠)
      try { const v = sessionStorage.getItem("ut-ab-adv"); if (v && !sessionStorage.getItem("ut-ab:lead")) { sessionStorage.setItem("ut-ab:lead", "1"); navigator.sendBeacon?.(`/api/t?e=ab&p=/lead/${v}`); } } catch (e5) {}
      const btn = f.querySelector('button[type="submit"]');
      const label = btn?.textContent;
      if (btn) { btn.disabled = true; btn.textContent = L.sending; btn.classList.add("is-sending"); }
      // 메일로 받을 때(FormSubmit): 페이지를 떠나지 않고 보내고, 여기서 접수 완료를 알린다
      if (/^https:\/\/formsubmit\.co\/ajax\//.test(f.action)) {
        const v = (n) => (f.querySelector(`[name="${n}"]`)?.value || "").trim();
        if (v("website")) { e.preventDefault(); f.reset(); say(L.done, true); return; } // 사람 눈에 안 보이는 칸이 채워졌으면 스팸 로봇
        // 파일이 붙었으면 JSON 으로는 못 보낸다 — 같은 서비스의 일반 접수 주소로 폼째 보내고(파일 포함), 끝나면 이 페이지로 돌아와 접수 완료를 알린다
        if (picked) {
          const hid = (n, val) => { let el = f.querySelector(`input[type="hidden"][name="${n}"]`); if (!el) { el = d.createElement("input"); el.type = "hidden"; el.name = n; f.appendChild(el); } el.value = val; };
          const topic = (f.querySelector('input[type="hidden"][data-msg-part]')?.value || "").trim();
          hid("_subject", `[유어팀 상담] ${topic ? topic + " · " : ""}${v("name")} (파일 첨부)`);
          hid("_template", "box"); hid("_captcha", "false");
          hid("_next", location.origin + location.pathname + "?sent=" + encodeURIComponent(L.done));
          if (v("email")) hid("_replyto", v("email"));
          f.querySelectorAll("input:not([type=file]), textarea").forEach((el) => { if (el.name && !el.value) el.disabled = true; }); // 빈 칸은 메일에 안 나오게
          f.action = f.action.replace("/ajax/", "/");
          f.enctype = "multipart/form-data";
          e.preventDefault(); // 문의함에 먼저 남긴 뒤(최대 60초) 폼을 그대로 보낸다
          let gone = false; if (heavy && btn) btn.textContent = L.sendingBig;
          toInbox().then((ok) => (ok || !heavy ? ok : (gone = true, toInbox(true)))).then(() => { // 큰 파일이 가다가 끊기면 파일만 빼고 문의는 꼭 남긴다
            if (heavy) { fileEl.disabled = true; if (msg) msg.value += gone ? lost : `\n[첨부 파일] ${picked.name} (${(picked.size / 1048576).toFixed(1)}MB): 커서 메일에는 없습니다. 관리자 문의함에서 받으세요.`; }
            const back = () => f.querySelectorAll("input:disabled, textarea:disabled").forEach((el) => { el.disabled = false; });
            if (leadNo || offline) {
              const ajax = f.action.replace("formsubmit.co/", "formsubmit.co/ajax/");
              if (leadNo) { // 문의함에 들어갔으면 접수된 것이다: 메일은 숨은 창으로 보내고, 손님은 이 화면에서 접수 완료를 본다 (메일 서비스가 막혀도 오류 화면을 보지 않게)
                const box = d.createElement("iframe");
                box.name = "ut-mail"; box.hidden = true; box.title = ""; d.body.appendChild(box);
                hid("_next", location.origin + "/robots.txt"); f.target = "ut-mail";
                HTMLFormElement.prototype.submit.call(f);
              }
              f.removeAttribute("target"); f.action = ajax; f.removeAttribute("enctype"); back();
              for (const n of ["_subject", "_template", "_captcha", "_next", "_replyto"]) f.querySelector(`input[type="hidden"][name="${n}"]`)?.remove();
              if (leadNo) { f.reset(); utShot(f, null); say(gone ? L.doneNoFile : L.done, true); } else say(L.fail, false); // 인터넷이 끊겼으면 다른 화면으로 넘기지 않고 적은 내용을 지킨다
              if (btn) { btn.classList.remove("is-sending"); btn.disabled = false; btn.textContent = label || L.submit; }
              return;
            }
            HTMLFormElement.prototype.submit.call(f); // 문의함이 오류를 주면 예전처럼 메일 서비스 화면을 거쳐 돌아온다
          });
          return;
        }
        e.preventDefault();
        const inbox = toInbox();
        const utm = ["utm_source", "utm_medium", "utm_campaign"].map(v).filter(Boolean).join(" / ");
        // 메일은 대표님이 읽기 쉽게: 한국어 항목 이름, 빈 칸은 빼고, 중요한 것부터
        const KO = { "Service needed": "필요한 일", "Item": "만들 물건", "Quantity": "수량", "Size": "크기", "Needed by": "필요한 날짜", "File link": "파일 링크", "Areas of interest": "관심 분야", "Inquiry": "문의 내용", "Company URL": "회사 URL", "Marketing services": "마케팅 상품",
          "Preferred channels": "희망 채널", "Current challenges": "업체 문제점", "Strengths": "업체 차별점" };
        const part = new Map([...groups].map(([k, list]) => [KO[k] || k, list.join(", ")]));
        const interest = part.get("관심 분야") || "";
        const rows = [
          ["업체명 · 담당자", v("name")], ["연락처", v("phone")], ["이메일", v("email")],
          ["관심 분야", interest], ["문의 내용", part.get("문의 내용")],
          ["월 광고 예산", v("budget")], ["회사 URL", part.get("회사 URL")], ["마케팅 상품", part.get("마케팅 상품")],
          ["희망 채널", part.get("희망 채널")], ["업체 문제점", part.get("업체 문제점")], ["업체 차별점", part.get("업체 차별점")],
          ["읽고 온 글", part.get("읽고 온 글")], ["알게 된 경로", v("funnel")],
        ];
        const where = [location.pathname + (EN ? " (영어 페이지)" : ""), utm && "광고: " + utm, v("referrer") && "이전: " + v("referrer")].filter(Boolean).join(" · ");
        const data = { _subject: `[유어팀 상담] ${interest ? interest + " · " : ""}${v("name")}${EN ? " (영어)" : ""}`, _template: "box", _captcha: "false" };
        for (const [k, val] of rows) if (val) data[k] = val;
        // 위 표에 없는 칸(견적 문의의 수량 · 크기 · 파일 링크 등)도 빠짐없이 싣는다
        for (const [k, val] of part) if (val && !(k in data)) data[k] = val;
        data["접수 경로"] = where;
        if (v("email")) data._replyto = v("email");
        const mail = post(f.action, { headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(data), keepalive: true }, 20000)
          .then(({ ok, j }) => ok && String(j.success) === "true").catch(() => false);
        // 문의함과 메일 중 하나라도 들어가면 접수된 것이다(먼저 끝난 쪽에서 바로 알린다). 둘 다 안 됐을 때만 실패로 알린다
        new Promise((yes, no) => { const both = [inbox, mail]; both.forEach((x) => x.then((ok) => ok && yes())); Promise.all(both).then((a) => a.some(Boolean) || no(new Error("lead"))); })
          .then(() => { f.reset(); utShot(f, null); say(L.done, true); })
          .catch(() => say(L.fail, false))
          .finally(() => { if (btn) { btn.classList.remove("is-sending"); btn.disabled = false; btn.textContent = label || L.submit; } });
      }
    });
  });
  // ── 3D프린팅 첫 화면: 슬라이서처럼 만든 출력 미리보기 (WebGL2, 라이브러리 없음)
  //    FDM: 출력판 위에 기어 세트가 한 층씩 쌓인다 — 잘린 면에 외벽과 속 채움, 노즐이 지나간 경로, 움직이는 프린터 헤드, 바닥 그림자
  //    SLA: 수지 수조 위로 플랫폼이 올라가며 부품이 거꾸로 자란다 — 서포트 · 래프트, 수조 바닥의 빛
  //    형상은 assets/models/ 의 fdm-* · sla-* 파일(계산해 만든 예시 형상)
  d.querySelectorAll("[data-p3-slicer]").forEach((box) => {
    const cv = box.querySelector("canvas"), $ = (q) => box.querySelector(q);
    const range = $("[data-p3-layer]"), outN = $("[data-p3-n]"), outH = $("[data-p3-h]"), outT = $("[data-p3-total]"), playBtn = $("[data-p3-play]");
    const tabs = [...box.querySelectorAll("[data-p3-tab]")];
    const sliceCv = $("[data-p3-slice]"), sctx = sliceCv ? sliceCv.getContext("2d") : null, cmp = d.querySelector("[data-p3-cmp]"); let slices = null;
    const gl = cv.getContext("webgl2", { antialias: true, alpha: true, stencil: true });
    if (!gl) { box.classList.add("is-ready"); return; }
    const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); return o; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, `#version 300 es
      in vec3 aP; in float aL; uniform vec3 uMin, uSc, uC, uOff; uniform float uInv, uYaw, uPitch, uAsp, uFlip, uLift, uShadow; out vec3 vP; out vec3 vW; out float vY; out float vL;
      void main() { vec3 m = aP * uSc + uMin; vec3 w = vec3(m.x, uFlip * m.y + uLift, m.z); vec3 off = uOff; if (aL > 13.5 && aL < 14.5) off.x = 0.0; w += off; vY = w.y;
        if (uShadow > .5) { w.x += w.y * .34; w.z -= w.y * .26; w.y = .08; }
        vW = w; vec3 p = (w - uC) * uInv; float c = cos(uYaw), s = sin(uYaw); p = vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x);
        c = cos(uPitch); s = sin(uPitch); p = vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); p.z -= 3.4; vP = p; vL = aL;
        float f = 2.6; gl_Position = vec4(p.x * f / max(uAsp, 1.0), p.y * f * min(uAsp, 1.0), (p.z * 10.5 + 10.0) / -9.5, -p.z); }`));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float; in vec3 vP; in vec3 vW; in float vY; in float vL; out vec4 o;
      uniform int uMode, uOnly; uniform vec2 uClip; uniform float uRidge, uTime; uniform vec3 uGlow;
      bool is(float a) { return abs(vL - a) < .5; }
      void main() {
        bool part = is(1.) || is(20.) || is(21.);
        if (uOnly > 0 ? !is(float(uOnly)) : (uOnly < 0 && (is(31.) || is(34.)))) discard;
        if (part && (vY < uClip.x || vY > uClip.y)) discard;
        if (uMode == 1) { if (!part) discard; o = vec4(0.); return; }                              // 잘린 면 세기
        if (uMode == 2) { o = vec4(.20, .42, 1., 1.); return; }                                    // 잘린 면: 외벽
        if (uMode == 3) {                                                                          // 잘린 면: 속 채움(격자)
          vec2 q = vec2(vW.x + vW.z, vW.x - vW.z) * .7071; float g = min(abs(fract(q.x / 5.) - .5), abs(fract(q.y / 5.) - .5)) * 5.;
          o = vec4(g < .42 ? vec3(.33, .52, 1.) : vec3(.035, .075, .21), 1.); return; }
        if (uMode == 4) { if (!is(1.)) discard; o = vec4(0., 0., 0., .2); return; }               // 출력판 위 그림자
        if (uMode == 5) {                                                                          // 수조 바닥의 빛
          float r = length(vW.xz - uGlow.xy) / uGlow.z, scan = .55 + .45 * sin(vW.x * .9 - uTime * 9.);
          if (r > 1.3) discard; float g = smoothstep(1.3, .1, r) * (uGlow.z < 10. ? 1.6 : scan * .7); o = vec4(vec3(.52, .42, 1.) * g, g * .6); return; }
        if (uMode == 6) { o = vec4(1., .97, .82, 1.); return; }                                    // 방금 짜낸 줄
        vec3 n = normalize(cross(dFdx(vP), dFdy(vP))); if (n.z < 0.) n = -n;
        vec3 L = normalize(vec3(.38, .72, .58)); float df = max(dot(n, L), 0.), fill = max(dot(n, normalize(vec3(-.7, .15, .5))), 0.);
        float sp = pow(max(dot(n, normalize(L + vec3(0., 0., 1.))), 0.), 42.);
        vec3 base = vec3(.5); float gloss = .18, a = 1.;
        if (is(1.)) { base = vec3(.09, .30, .95); gloss = .30; }
        else if (is(5.)) { base = vec3(.17, .18, .20); gloss = .10;
          if (vY > -.05) { vec2 g = abs(fract(vW.xz / 10. + .5) - .5) * 10., G = abs(fract(vW.xz / 50. + .5) - .5) * 50.;
            if (min(G.x, G.y) < .35) base = vec3(.40, .42, .46); else if (min(g.x, g.y) < .16) base = vec3(.27, .28, .31); } }
        else if (is(6.)) base = vec3(.09, .095, .11);
        else if (is(10.)) { base = vec3(.14, .15, .17); gloss = .25; }
        else if (is(11.)) { base = vec3(.74, .76, .79); gloss = .7; }
        else if (is(12.)) { base = vec3(.83, .64, .26); gloss = .8; }
        else if (is(13.)) { base = vec3(.88, .90, .93); gloss = .2; }
        else if (is(14.)) { base = vec3(.52, .55, .59); gloss = .55; }
        else if (is(15.)) { base = vec3(.62, .17, .12); gloss = .1; }
        else if (is(20.)) { base = vec3(.80, .82, .86); gloss = .45; }
        else if (is(21.)) { base = vec3(.70, .73, .78); gloss = .35; }
        else if (is(30.)) { base = vec3(.12, .13, .15); gloss = .3; }
        else if (is(32.)) { base = vec3(.34, .36, .40); gloss = .6; }
        else if (is(33.)) { base = vec3(.22, .24, .27); gloss = .3; }
        else if (is(35.)) { base = vec3(.42, .40, .36); gloss = .5; }
        else if (is(31.)) { base = vec3(1., .55, .12); a = .13; gloss = .9; }
        else if (is(34.)) { base = vec3(.80, .42, .06); a = .36; gloss = .4; }
        float k = .34 + .60 * df + .16 * fill;
        if (part && uRidge > 0.) { float fw = fwidth(vY) / uRidge; k *= 1. - .11 * (.5 + .5 * cos(vY / uRidge * 6.2832)) * clamp(1. - fw * 1.6, 0., 1.); }
        if (is(1.) && uClip.y < 1e5 && uClip.y - vY < .4) base = vec3(.62, .76, 1.);              // 지금 쌓는 층
        o = vec4(base * k + sp * gloss, a); }`));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { box.classList.add("is-ready"); return; }
    gl.useProgram(prog); gl.clearColor(0, 0, 0, 0);
    const loc = {}, U = (n) => loc[n] || (loc[n] = gl.getUniformLocation(prog, n)), aP = gl.getAttribLocation(prog, "aP"), aL = gl.getAttribLocation(prog, "aL");
    const mesh = (pos, type, lab, idx) => {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao); const vb = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.DYNAMIC_DRAW);
      gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 3, type, false, 0, 0);
      if (lab) { gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, lab, gl.STATIC_DRAW); gl.enableVertexAttribArray(aL); gl.vertexAttribPointer(aL, 1, gl.UNSIGNED_BYTE, false, 0, 0); }
      if (idx) { gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); }
      return { vao, vb, count: idx ? idx.length : 0, lab: !!lab, mn: [0, 0, 0], sc: [1, 1, 1] };
    };
    const loadBin = (url) => fetch(url).then((r) => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then((buf) => {
      const hd = new DataView(buf), n = hd.getUint32(0, true), m = hd.getUint32(4, true), f = (i) => hd.getFloat32(8 + i * 4, true);
      const o = mesh(new Uint16Array(buf, 32, n * 3), gl.UNSIGNED_SHORT, new Uint8Array(buf, 32 + n * 6, n), new Uint16Array(buf, 32 + n * 7 + (n % 2), m * 3));
      o.mn = [f(0), f(1), f(2)]; o.sc = [f(3), f(4), f(5)]; return o;
    });
    const quad = mesh(new Float32Array([-400, 0, -400, 400, 0, -400, 400, 0, 400, -400, 0, 400]), gl.FLOAT, null, new Uint16Array([0, 1, 2, 0, 2, 3]));
    const trail = mesh(new Float32Array(6 * 400), gl.FLOAT, null, null);
    const B = "/assets/models/", M = {};
    const SC = {
      fdm: { files: ["fdm-part", "fdm-inner", "fdm-head"], c: [18, 6, 2], span: 112, yaw: 0.55, pitch: 0.66, ridge: 1.0 },
      sla: { files: ["sla-part", "sla-rig", "sla-plat"], c: [0, 22, -6], span: 100, yaw: 0.62, pitch: 0.26, ridge: 0.5 },
    };
    let mode = "fdm", N = 100, LH = 0.2, layer = reduce ? N : 0, playing = !reduce, touched = false, last = 0, hold = 0, shown = -1, raf = 0, seen = true, drag = null;
    let yaw = SC.fdm.yaw, pitch = SC.fdm.pitch, path = null, travel = 0;
    const ready = (k) => SC[k].files.every((f) => M[f]) && (k !== "fdm" || path);
    const fetchScene = (k) => SC[k].p || (SC[k].p = Promise.all(SC[k].files.map((f) => M[f] ? 0 : loadBin(B + f + ".bin").then((m) => { M[f] = m; })).concat(
      k === "fdm" ? fetch(B + "fdm-path.json").then((r) => r.json()).then((j) => {
        // 외곽선을 선분 목록으로: 노즐이 일정한 속도로 따라 돌 수 있게 누적 길이를 함께 둔다
        path = j.sections.map((s) => { const seg = []; let len = 0;
          for (const lp of s.loops) for (let i = 0; i + 3 < lp.length; i += 2) { const d0 = Math.hypot(lp[i + 2] - lp[i], lp[i + 3] - lp[i + 1]); seg.push([lp[i], lp[i + 1], lp[i + 2], lp[i + 3], len, d0]); len += d0; }
          return { y0: s.y0, y1: s.y1, loops: s.loops, seg, len }; });
      }) : fetch(B + "sla-slices.json").then((r) => r.json()).then((j) => { slices = j; }))));
    // 이번 층 단면(위에서 본 모양). FDM: 외벽과 속 채움, SLA: 빛을 쬐는 영역(흰색)
    const drawSlice = () => {
      if (!sctx) return; const W = sliceCv.width, H2 = layer * LH; sctx.setTransform(1, 0, 0, 1, 0, 0); sctx.fillStyle = "#12161b"; sctx.fillRect(0, 0, W, W);
      const ring = (lp) => { sctx.moveTo(lp[0], lp[1]); for (let i = 2; i < lp.length; i += 2) sctx.lineTo(lp[i], lp[i + 1]); sctx.closePath(); };
      if (mode === "fdm" && path) {
        if (layer <= 0) return; const sec = path.find((x) => H2 > x.y0 && H2 <= x.y1) || path[path.length - 1], k = W / 124;
        sctx.setTransform(k, 0, 0, k, W / 2 - 18 * k, W / 2); sctx.beginPath(); sec.loops.forEach(ring);
        const solid = H2 - sec.y0 < 0.85 || sec.y1 - H2 < 0.85;
        sctx.fillStyle = solid ? "#2f5bff" : "#0b1436"; sctx.fill("evenodd");
        if (!solid) { sctx.save(); sctx.clip("evenodd"); sctx.strokeStyle = "#4f74ff"; sctx.lineWidth = 0.5; sctx.beginPath(); for (let v = -160; v < 160; v += 5) { sctx.moveTo(v - 100, -100); sctx.lineTo(v + 100, 100); sctx.moveTo(v + 100, -100); sctx.lineTo(v - 100, 100); } sctx.stroke(); sctx.restore(); }
        sctx.beginPath(); sec.loops.forEach(ring); sctx.strokeStyle = "#7f9bff"; sctx.lineWidth = 1.5; sctx.stroke();
      } else if (mode === "sla" && slices) {
        if (layer <= 0 || layer >= N) return; const i = Math.max(0, Math.min(slices.slices.length - 1, Math.round((H2 - slices.u0) / slices.step))), k = W / 36;
        sctx.setTransform(k, 0, 0, k, W / 2, W / 2); sctx.beginPath(); slices.slices[i].forEach(ring); sctx.fillStyle = "#f4f1ff"; sctx.fill("evenodd");
      }
    };
    const paintUi = () => {
      const n = Math.round(layer); if (n === shown) return; shown = n;
      if (outN) outN.textContent = n; if (outH) outH.textContent = (n * LH).toFixed(1); if (range && d.activeElement !== range) range.value = n;
      drawSlice();
    };
    const setPlaying = (v) => { playing = v; box.classList.toggle("is-playing", v); if (playBtn) playBtn.setAttribute("aria-label", v ? playBtn.dataset.labelPause : playBtn.dataset.labelPlay); last = 0; kick(); };
    const setMode = (k, auto) => {
      mode = k; const t = tabs.find((x) => x.dataset.p3Tab === k);
      tabs.forEach((x) => x.setAttribute("aria-selected", String(x === t)));
      box.querySelectorAll("[data-p3-panel]").forEach((el) => { el.hidden = el.dataset.p3Panel !== k; });
      if (cmp) cmp.dataset.on = k;
      N = Number(t.dataset.layers); LH = Number(t.dataset.lh); if (range) range.max = N; if (outT) outT.textContent = N;
      const fe = $("[data-p3-file]"), se = $("[data-p3-size]"); if (fe) fe.textContent = t.dataset.file; if (se) se.textContent = t.dataset.size;
      layer = reduce ? N : 0; hold = 0; shown = -1; yaw = SC[k].yaw; pitch = SC[k].pitch;
      fetchScene(k).then(() => { box.classList.add("is-ready"); if (!auto || !reduce) setPlaying(!reduce); kick(); }).catch(() => box.classList.add("is-ready"));
      kick();
    };
    const drawM = (m, o) => {
      gl.bindVertexArray(m.vao); if (!m.lab) gl.vertexAttrib1f(aL, o.lab || 0);
      gl.uniform3fv(U("uMin"), m.mn); gl.uniform3fv(U("uSc"), m.sc); gl.uniform1i(U("uMode"), o.mode || 0); gl.uniform1i(U("uOnly"), o.only || 0);
      gl.uniform3fv(U("uOff"), o.off || [0, 0, 0]); gl.uniform1f(U("uFlip"), o.flip || 1); gl.uniform1f(U("uLift"), o.lift || 0); gl.uniform1f(U("uShadow"), o.shadow ? 1 : 0);
      gl.uniform2fv(U("uClip"), o.clip || [-1e6, 1e6]);
      if (o.lines) gl.drawArrays(gl.LINES, 0, o.lines); else gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
    };
    const capPass = (solid, clip, capMode, y) => {   // 잘린 부품의 앞 · 뒷면을 모두 세어 홀수 번 겹친 곳(속)에만 판을 그린다
      gl.clear(gl.STENCIL_BUFFER_BIT); gl.enable(gl.STENCIL_TEST); gl.disable(gl.DEPTH_TEST); gl.colorMask(false, false, false, false); gl.depthMask(false);
      gl.stencilFunc(gl.ALWAYS, 0, 0xff); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INVERT); drawM(solid, { mode: 1, clip });
      gl.colorMask(true, true, true, true); gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
      gl.stencilFunc(gl.NOTEQUAL, 0, 0xff); gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP); drawM(quad, { mode: capMode, off: [0, y, 0] });
      gl.disable(gl.STENCIL_TEST);
    };
    const draw = (t) => {
      raf = 0; if (!ready(mode)) return;
      const dt = last ? Math.min(80, t - last) : 0; last = t;
      if (playing) {
        if (layer >= N) { hold += dt; if (hold > 2800) { hold = 0; if (!touched) return setMode(mode === "fdm" ? "sla" : "fdm", true); layer = 0; } }
        else layer = Math.min(N, layer + dt * N / 18000);
        travel += dt * 0.26;
      }
      paintUi();
      const r = Math.min(devicePixelRatio || 1, 2), w = Math.round(cv.clientWidth * r), h = Math.round(cv.clientHeight * r);
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LESS); gl.depthMask(true); gl.disable(gl.BLEND);
      const S0 = SC[mode], done = layer >= N, H = layer * LH;
      gl.uniform3fv(U("uC"), S0.c); gl.uniform1f(U("uInv"), 2 / S0.span * Math.min(1, 0.5 + 0.27 * (w / h))); gl.uniform1f(U("uYaw"), yaw); gl.uniform1f(U("uPitch"), pitch); gl.uniform1f(U("uAsp"), w / h);
      gl.uniform1f(U("uRidge"), S0.ridge); gl.uniform1f(U("uTime"), (t || 0) / 1000);
      if (mode === "fdm") {
        const clip = [-1e6, done ? 1e6 : H];
        drawM(M["fdm-part"], { clip });
        if (H > 0.3) { gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); drawM(M["fdm-part"], { mode: 4, shadow: 1, clip }); gl.depthMask(true); gl.disable(gl.BLEND); }
        if (!done && layer > 0) {
          const sec0 = path.find((x) => H >= x.y0 && H < x.y1) || path[path.length - 1];
          capPass(M["fdm-part"], clip, 2, H); if (H - sec0.y0 >= 0.85 && sec0.y1 - H >= 0.85) capPass(M["fdm-inner"], clip, 3, H + 0.01);
          // 노즐: 지금 층의 외곽선을 따라 돌고, 방금 지나온 길은 밝은 줄로 남는다
          const sec = path.find((s) => H >= s.y0 && H < s.y1) || path[path.length - 1], pos = travel % sec.len;
          let lo = 0, hi = sec.seg.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (sec.seg[mid][4] <= pos) lo = mid; else hi = mid - 1; }
          const sg = sec.seg[lo], f = sg[5] ? (pos - sg[4]) / sg[5] : 0, nx = sg[0] + (sg[2] - sg[0]) * f, nzz = sg[1] + (sg[3] - sg[1]) * f;
          const buf = new Float32Array(6 * 400); let c = 0, back = 46;
          buf.set([sg[0], 0, sg[1], nx, 0, nzz], 0); c = 2;
          for (let i = lo - 1; i >= 0 && pos - sec.seg[i][4] < back && c < 798; i--) { const q = sec.seg[i]; if (Math.hypot(q[2] - sec.seg[i + 1][0], q[3] - sec.seg[i + 1][1]) > 0.6) break; buf.set([q[0], 0, q[1], q[2], 0, q[3]], c * 3); c += 2; }
          gl.bindBuffer(gl.ARRAY_BUFFER, trail.vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf.subarray(0, c * 3));
          gl.depthFunc(gl.LEQUAL); drawM(trail, { mode: 6, off: [0, H + 0.06, 0], lines: c }); gl.depthFunc(gl.LESS);
          drawM(M["fdm-head"], { off: [nx, H + 0.3, nzz] });
        }
      } else {
        const lift = H, clip = [0, 1e6];
        drawM(M["sla-rig"], { only: -1 });
        drawM(M["sla-part"], { flip: -1, lift, clip });
        drawM(M["sla-plat"], { off: [0, lift, 0] });
        gl.enable(gl.BLEND); gl.depthMask(false);
        if (!done) { gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); const ga = (t || 0) / 1000 * 3.1; gl.uniform3f(U("uGlow"), 11 * Math.cos(ga), 11 * Math.sin(ga), 6); drawM(quad, { mode: 5, off: [0, 0.25, 0] }); gl.uniform3f(U("uGlow"), 0, 0, 19); drawM(quad, { mode: 5, off: [0, 0.2, 0] }); }
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        drawM(M["sla-rig"], { only: 34 }); drawM(M["sla-rig"], { only: 31 });
        gl.depthMask(true); gl.disable(gl.BLEND);
      }
      if (seen && playing) kick();
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(draw); };
    const touch = () => { touched = true; };
    tabs.forEach((t) => t.addEventListener("click", () => { touch(); setMode(t.dataset.p3Tab); }));
    if (range) range.addEventListener("input", () => { touch(); layer = Number(range.value); hold = 0; if (playing) setPlaying(false); shown = -1; kick(); });
    if (playBtn) playBtn.addEventListener("click", () => { touch(); if (!playing && layer >= N) layer = 0; setPlaying(!playing); });
    cv.addEventListener("pointerdown", (e) => { touch(); drag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener("pointermove", (e) => { if (!drag) return; yaw += (e.clientX - drag.x) * 0.01; pitch = Math.max(0.08, Math.min(1.35, pitch + (e.clientY - drag.y) * 0.006)); drag = { x: e.clientX, y: e.clientY }; kick(); });
    const up = () => { drag = null; }; cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
    addEventListener("resize", kick);
    new IntersectionObserver((es) => { seen = es[0].isIntersecting; last = 0; if (seen) kick(); }).observe(box);
    // 모형 파일(약 330KB)은 그림이 화면 가까이 왔을 때 받는다 (위쪽만 보고 나가는 휴대폰 손님의 데이터 절약)
    const start = () => { setMode("fdm", true); fetchScene("fdm").then(() => fetchScene("sla")).catch(() => {}); };
    const near = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { near.disconnect(); start(); } }, { rootMargin: "200px 0px" });
    near.observe(box);
  });
  // ── 3D프린팅: 온등 실조명 미리보기. 노즐이 지나가는 길(선분)을 직접 계산해 그린다
  //    형상 계산은 '온등 실조명 공방'의 것을 옮겼다: 다각형 고리 3층 + 그 사이를 지그재그로 건너는 실 3층을 한 단으로 쌓고, 단마다 조금씩 돌린다
  d.querySelectorAll("[data-p3-lamp]").forEach((box) => {
    const cv = box.querySelector("canvas"), ctx = cv.getContext("2d"), D2R = Math.PI / 180;
    const SIZES = { s: { outerD: 150, innerD: 90, height: 149.4, shape: "straight", amt: 0 }, m: { outerD: 190, innerD: 110, height: 180, shape: "barrel", amt: 14 }, l: { outerD: 170, innerD: 100, height: 196.2, shape: "hourglass", amt: 10 } };
    const build = (o) => {
      const N = 16, G = 3, lh = 0.3, step = 360 / N, cycH = 2 * G * lh, cycles = Math.max(2, Math.round(o.height / cycH)), twist = 3, sr = 22, B = Math.max(1, Math.round(9 / cycH));
      const out = []; let X = 0, Y = 0, Z = lh;
      const pt = (r, a) => [r * Math.cos(a * D2R), r * Math.sin(a * D2R)];
      const ext = (x, y) => { out.push(X, Y, Z, x, y, Z); X = x; Y = y; };
      const trav = (x, y, z) => { X = x; Y = y; Z = z; };
      const prof = (t) => o.shape === "barrel" ? o.outerD / 2 - o.amt * (1 - Math.sin(Math.PI * t)) : o.shape === "hourglass" ? o.outerD / 2 - o.amt * Math.sin(Math.PI * t) : o.outerD / 2;
      const Ro = [], ang = []; let a = step;
      for (let c = 0; c <= cycles; c++) { Ro.push(prof(Math.min(1, c / (cycles - 1)))); ang.push(a); a += twist; }
      const ring = (R, a0, z1) => { const [sx, sy] = pt(R, a0); for (let j = 0; j < G; j++) { trav(sx, sy, z1 + j * lh); for (let k = 1; k <= N; k++) { const q = pt(R, a0 + k * step); ext(q[0], q[1]); } } };
      const zig = (rA, aA, rB, aB, z1) => { const [sx, sy] = pt(rA, aA); for (let j = 0; j < G; j++) { trav(sx, sy, z1 + j * lh); for (let k = 0; k < N; k++) { let q = pt(rB, aB + k * step); ext(q[0], q[1]); q = pt(rA, aA + (k + 1) * step); ext(q[0], q[1]); } } };
      const Ri = o.innerD / 2;
      for (let c = 0; c < cycles; c++) {
        const zB = c * cycH, z1 = zB + lh, zTop = zB + (G + 1) * lh;
        ring(Ro[c], ang[c], z1); ring(Ri, ang[c], z1);
        if (c < B) for (let j = 0; j < G; j++) for (const r of [sr + 0.4, sr, sr - 0.4]) { trav(r, 0, z1 + j * lh); for (let k = 1; k <= 48; k++) { const q = pt(r, k * 7.5); ext(q[0], q[1]); } }
        if (c < B - 1) zig(sr - 0.4, ang[c], Ri + 1, ang[c] + 0.1 / D2R, zTop);
        const aS = ang[c + 1] + 0.4375; zig(Ri - 2, aS, Ro[c + 1] + 0.5, aS, zTop);
      }
      return { segs: new Float32Array(out), n: out.length / 6, H: cycles * cycH, R: Math.max(...Ro) + 0.5 };
    };
    let L = null, yaw = 0.5, pitch = 1.12, lit = true, prog = 1, drag = null, seen = false, dirty = true, last = 0, raf = 0;
    const draw = () => {
      const dpr = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.globalCompositeOperation = "source-over"; ctx.fillStyle = "#0b0d12"; ctx.fillRect(0, 0, w, h);
      if (!L) return;
      const H = L.H, R = L.R, cy0 = Math.cos(yaw), sy0 = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
      const ex = Math.max(H * sp + 2 * R * cp, 2 * R) * 1.08, sc = Math.min(w / (2 * R * 1.12), (h - 46) / ex), ox = w / 2, oy = (h - 30) / 2 + (H / 2 * sp) * sc, cam = Math.max(H, R * 2) * 3.2;
      if (lit) { const gy = oy - (H * 0.5 * sp) * sc, gr = ctx.createRadialGradient(ox, gy, 2, ox, gy, R * sc * 1.5); gr.addColorStop(0, "rgba(255,214,150,.55)"); gr.addColorStop(.25, "rgba(255,170,80,.20)"); gr.addColorStop(1, "rgba(255,150,60,0)"); ctx.fillStyle = gr; ctx.fillRect(0, 0, w, h); }
      ctx.globalCompositeOperation = "lighter"; ctx.lineWidth = Math.max(.6, 0.45 * sc * .7); ctx.lineCap = "round"; ctx.strokeStyle = lit ? "rgba(255,205,150,.17)" : "rgba(255,122,48,.42)";
      const n = Math.floor(L.n * prog), sg = L.segs;
      for (let i = 0; i < n; i += 96) { ctx.beginPath(); const e = Math.min(n, i + 96);
        for (let j = i; j < e; j++) { const o = j * 6;
          let x = sg[o], y = sg[o + 1], z = sg[o + 2], Xr = x * cy0 - y * sy0, Yr = x * sy0 + y * cy0, k = cam / (cam - Yr * cp * 0.5); ctx.moveTo(ox + Xr * sc * k, oy - (z * sp - Yr * cp) * sc * k);
          x = sg[o + 3]; y = sg[o + 4]; z = sg[o + 5]; Xr = x * cy0 - y * sy0; Yr = x * sy0 + y * cy0; k = cam / (cam - Yr * cp * 0.5); ctx.lineTo(ox + Xr * sc * k, oy - (z * sp - Yr * cp) * sc * k); }
        ctx.stroke(); }
    };
    const loop = (t) => { raf = 0; if (!seen) return; if (!reduce && !drag) { yaw += Math.min(50, t - last) * 0.00018; dirty = true; } last = t; if (dirty) { dirty = false; draw(); } if (!reduce || dirty) raf = requestAnimationFrame(loop); };
    const kick = () => { dirty = true; if (!raf && seen) raf = requestAnimationFrame(loop); };
    const pick = (k) => { box.querySelectorAll("[data-p3-lamp-size]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.p3LampSize === k))); L = build(SIZES[k]); kick(); };
    box.querySelectorAll("[data-p3-lamp-size]").forEach((b) => b.addEventListener("click", () => pick(b.dataset.p3LampSize)));
    const litBtn = box.querySelector("[data-p3-lamp-lit]"); if (litBtn) litBtn.addEventListener("click", () => { lit = !lit; litBtn.setAttribute("aria-pressed", String(lit)); kick(); });
    const pr = box.querySelector("[data-p3-lamp-prog]"), po = box.querySelector("[data-p3-lamp-pct]"); if (pr) pr.addEventListener("input", () => { prog = pr.value / 100; if (po) po.textContent = pr.value + "%"; kick(); });
    cv.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener("pointermove", (e) => { if (!drag) return; yaw += (e.clientX - drag.x) * 0.008; pitch = Math.max(0.15, Math.min(1.5, pitch + (e.clientY - drag.y) * 0.006)); drag = { x: e.clientX, y: e.clientY }; kick(); });
    const up = () => { drag = null; }; cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
    addEventListener("resize", kick);
    new IntersectionObserver((es) => { seen = es[0].isIntersecting; if (seen) { if (!L) pick("m"); last = performance.now(); kick(); } }, { rootMargin: "200px" }).observe(box);
  });
  // ── 휴대폰에서 접어 둔 목록 펼치기(보이기만 바꾸고, 글은 늘 HTML 에 있다)
  // 접어 둔 칸(<details id>)을 가리키는 주소로 들어오면 그 칸을 펼쳐 준다 (예: /3d-printing/#machines)
  const openAt = () => { const t = /^#[\w-]+$/.test(location.hash) && d.getElementById(location.hash.slice(1)); if (t && t.matches("details:not([open])")) t.open = true; };
  openAt(); addEventListener("hashchange", openAt);
  d.querySelectorAll("[data-mfold-btn]").forEach((b) => {
    const box = b.closest("[data-mfold]") || (b.previousElementSibling.matches("[data-mfold]") ? b.previousElementSibling : b.previousElementSibling.querySelector("[data-mfold]")), more = b.textContent;
    if (!box) return;
    const set = (on) => { box.classList.toggle("is-open", on); b.setAttribute("aria-expanded", on); b.textContent = on ? b.dataset.close : more; };
    b.addEventListener("click", () => {
      const on = !box.classList.contains("is-open"), y = b.getBoundingClientRect().top, st = d.documentElement.style;
      st.overflowAnchor = "none"; set(on); // 접을 때 누른 단추가 그 자리에 있게(브라우저가 또 맞추지 않게 잠깐 끔)
      if (!on) scrollBy({ top: b.getBoundingClientRect().top - y, behavior: "instant" });
      requestAnimationFrame(() => requestAnimationFrame(() => { st.overflowAnchor = ""; }));
    });
  });
  // ── 3D프린팅: 3D 모델 뷰어 (WebGL2, 라이브러리 없음). 화면에 들어올 때 모델을 받아 오고, 끌면 돌아간다
  d.querySelectorAll("[data-p3-viewer]").forEach((box) => {
    const cv = box.querySelector("canvas"), sec = box.closest("section") || d;
    const tabs = [...sec.querySelectorAll("[data-p3-model]")];
    const gl = cv.getContext("webgl2", { antialias: true, alpha: true });
    const solo = box.dataset.p3Src || "", zoom = Number(box.dataset.p3Zoom) || 1, build = box.hasAttribute("data-p3-build") && !reduce;
    const pct = build ? (box.closest(".p3-slicer") || d).querySelector("[data-p3-pct]") : null; let t0 = 0, lastPct = -1;
    if (!gl || (!tabs.length && !solo)) { box.classList.add("is-off"); return; }
    const sh = (type, src) => { const o = gl.createShader(type); gl.shaderSource(o, src); gl.compileShader(o); return o; };
    const prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, `#version 300 es
      in vec3 aP; in float aL; uniform vec3 uMin, uSc, uC; uniform float uInv, uYaw, uPitch, uAsp; out vec3 vP; out float vL; out float vH;
      void main() { vec3 p = (aP * uSc + uMin - uC) * uInv; float c = cos(uYaw), s = sin(uYaw); p = vec3(c * p.x + s * p.z, p.y, c * p.z - s * p.x);
        c = cos(uPitch); s = sin(uPitch); p = vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z); p.z -= 3.4; vP = p; vL = aL; vH = aP.y / 65535.0;
        float f = 2.6; gl_Position = vec4(p.x * f / max(uAsp, 1.0), p.y * f * min(uAsp, 1.0), (p.z * 10.5 + 10.0) / -9.5, -p.z); }`));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float; in vec3 vP; in float vL; in float vH; uniform float uClip; out vec4 o;
      void main() { if (vH > uClip) discard; vec3 n = normalize(cross(dFdx(vP), dFdy(vP))); if (n.z < 0.0) n = -n;
        float k = .34 + .62 * max(dot(n, normalize(vec3(.35, .65, .68))), 0.0) + .16 * max(dot(n, normalize(vec3(-.7, .1, .5))), 0.0);
        vec3 base = vL > 7.5 ? vec3(.96, .62, .22) : vL > 6.5 ? vec3(.16, .36, .95) : vL > 4.5 && vL < 5.5 ? vec3(.13, .14, .16) : (vL > 3.5 ? vec3(.62, .64, .68) : vec3(.93, .89, .80));
        if (uClip < 1.0 && uClip - vH < .02) base = mix(base, vec3(1.0), .55); // 지금 쌓이는 층
        o = vec4(base * k, 1.0); }`));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { box.classList.add("is-off"); return; }
    gl.useProgram(prog); gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0);
    const U = (n) => gl.getUniformLocation(prog, n), aP = gl.getAttribLocation(prog, "aP"), aL = gl.getAttribLocation(prog, "aL");
    const cache = new Map();
    const PT0 = Number(box.dataset.p3Pitch) || 0.12;
    let cur = null, yaw = 1.05, pitch = PT0, drag = null, seen = false, idle = 0, raf = 0, want = "";
    const load = (url) => {
      if (cache.has(url)) return Promise.resolve(cache.get(url));
      return fetch(url).then((r) => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then((buf) => {
        const h = new DataView(buf), n = h.getUint32(0, true), m = h.getUint32(4, true), f = (i) => h.getFloat32(8 + i * 4, true);
        const mn = [f(0), f(1), f(2)], sc = [f(3), f(4), f(5)], ext = sc.map((v) => v * 65535);
        const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Uint16Array(buf, 32, n * 3), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 3, gl.UNSIGNED_SHORT, false, 0, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(buf, 32 + n * 6, n), gl.STATIC_DRAW);
        gl.enableVertexAttribArray(aL); gl.vertexAttribPointer(aL, 1, gl.UNSIGNED_BYTE, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(buf, 32 + n * 7 + (n % 2), m * 3), gl.STATIC_DRAW);
        const mdl = { vao, count: m * 3, mn, sc, c: mn.map((v, i) => v + ext[i] / 2), inv: 2 / Math.hypot(ext[0], ext[1], ext[2]) * 1.15 };
        // 공룡 모형(머리 0 · 꼬리 3 표시가 있는 파일): 머리가 왼쪽인 옆모습에서 시작하고, 화면에 맞출 때 쓸 점을 고르게 뽑아 둔다
        const lb = new Uint8Array(buf, 32 + n * 6, n), qv = new Uint16Array(buf, 32, n * 3), zs = [0, 0], zn = [0, 0]; let zl = 1e9, zh = -1e9;
        for (let i = 0; i < n; i++) { const z = qv[i * 3 + 2]; if (lb[i] < 4) { zl = Math.min(zl, z); zh = Math.max(zh, z); } const k = lb[i] === 0 ? 0 : lb[i] === 3 ? 1 : -1; if (k >= 0) { zs[k] += z; zn[k]++; } }
        if (tabs.length && zn[1] + zn[0] && lb.some((v) => v === 5)) {
          const mid = (zl + zh) / 2, dir = zn[0] ? (zs[0] / zn[0] >= mid ? 1 : -1) : zs[1] / zn[1] >= mid ? -1 : 1, P = [], at = (i) => [0, 1, 2].map((k) => qv[i * 3 + k] * sc[k] + mn[k]);
          for (let i = 0, st = Math.max(1, Math.floor(n / 900)); i < n; i += st) P.push(at(i));
          for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) if (a || b || c) { let best = -1e9, bi = 0; for (let i = 0; i < n; i++) { const v = a * qv[i * 3] * sc[0] + b * qv[i * 3 + 1] * sc[1] + c * qv[i * 3 + 2] * sc[2]; if (v > best) { best = v; bi = i; } } P.push(at(bi)); }
          mdl.P = P; mdl.y0 = Math.atan2(-dir * Math.cos(TURN), dir * Math.sin(TURN));
        }
        cache.set(url, mdl); return mdl;
      });
    };
    // 화면에 꽉 차게(이름 글자가 있는 아래쪽은 비우고), 좌우로 움직이는 동안에도 잘리지 않게
    const TURN = 0.35, SWAY = 0.26; let swT = 0, last = 0;
    const fit = (m, as) => {
      m.fa = as; let inv = m.inv, c = m.c.slice(); const cp = Math.cos(PT0), sp = Math.sin(PT0), fx = 2.6 / Math.max(as, 1), fy = 2.6 * Math.min(as, 1);
      const bb = (y) => { const cy = Math.cos(y), sy = Math.sin(y), o = [1e9, -1e9, 1e9, -1e9]; for (const q of m.P) { const x = (q[0] - c[0]) * inv, h = (q[1] - c[1]) * inv, z = (q[2] - c[2]) * inv, X = cy * x + sy * z, Z = cy * z - sy * x, w = Math.max(0.6, 3.4 - (sp * h + cp * Z)), u = X * fx / w, v = (cp * h - sp * Z) * fy / w; o[0] = Math.min(o[0], u); o[1] = Math.max(o[1], u); o[2] = Math.min(o[2], v); o[3] = Math.max(o[3], v); } return o; };
      for (let i = 0; i < 10; i++) {
        const a = bb(m.y0), e = a.slice(); for (const q of [bb(m.y0 - SWAY), bb(m.y0 + SWAY)]) { e[0] = Math.min(e[0], q[0]); e[1] = Math.max(e[1], q[1]); e[2] = Math.min(e[2], q[2]); e[3] = Math.max(e[3], q[3]); }
        const mx = (e[0] + e[1]) / 2 * 3.4 / fx / inv, my = ((e[2] + e[3]) / 2 - 0.16) * 3.4 / fy / inv;
        c = [c[0] + Math.cos(m.y0) * mx, c[1] + my / cp, c[2] + Math.sin(m.y0) * mx];
        inv /= Math.max((a[1] - a[0]) / 1.7, (e[1] - e[0]) / 1.86, (e[3] - e[2]) / 1.36);
      }
      m.fc = c; m.fi = inv;
    };
    const draw = (t) => {
      raf = 0;
      if (!cur) return;
      const dt = last && t ? Math.min(60, t - last) : 16; last = t || 0;
      const r = Math.min(devicePixelRatio || 1, 2), w = Math.round(cv.clientWidth * r), h = Math.round(cv.clientHeight * r);
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.bindVertexArray(cur.vao);
      gl.uniform3fv(U("uMin"), cur.mn); gl.uniform3fv(U("uSc"), cur.sc); if (cur.P && Math.abs((cur.fa || 0) - w / h) > 0.001) fit(cur, w / h);
      gl.uniform3fv(U("uC"), cur.P ? cur.fc : cur.c);
      gl.uniform1f(U("uInv"), cur.P ? cur.fi : cur.inv * zoom); gl.uniform1f(U("uYaw"), yaw); gl.uniform1f(U("uPitch"), pitch); gl.uniform1f(U("uAsp"), w / h);
      // 출력 미리보기: 7초 동안 아래에서 위로 쌓이고, 3초 동안 다 된 모습으로 머문다
      let clip = 2;
      if (build) { if (!t0) t0 = performance.now(); clip = Math.min(1, ((performance.now() - t0) % 10000) / 7000); if (clip >= 1) clip = 2; const n = Math.round(Math.min(1, clip) * 100); if (pct && n !== lastPct) { lastPct = n; pct.textContent = n; } }
      gl.uniform1f(U("uClip"), clip);
      gl.drawElements(gl.TRIANGLES, cur.count, gl.UNSIGNED_SHORT, 0);
      if (seen && !drag && !reduce && performance.now() > idle) { if (cur.P) { yaw += SWAY * (Math.sin(swT + dt * 0.0004) - Math.sin(swT)); swT += dt * 0.0004; } else yaw += 0.006; kick(); } else if (seen && build) kick();
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(draw); };
    const pick = (t) => {
      tabs.forEach((x) => x.setAttribute("aria-selected", String(x === t)));
      for (const k of ["name", "sci", "size"]) { const el = box.querySelector(`[data-p3-${k}]`); if (el) el.textContent = t.dataset[k] || ""; }
      want = t.dataset.p3Model;
      if (!seen) return;
      const url = want;
      load(url).then((m) => { if (url !== want) return; if (m !== cur) { if (m.P) { yaw = m.y0; pitch = PT0; swT = 0; } cur = m; } box.classList.add("is-ready"); kick(); }).catch(() => { if (!cur) box.classList.add("is-off"); });
    };
    tabs.forEach((t) => t.addEventListener("click", () => pick(t)));
    cv.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener("pointermove", (e) => { if (!drag) return; yaw += (e.clientX - drag.x) * 0.01; pitch = Math.max(-0.6, Math.min(0.9, pitch + (e.clientY - drag.y) * 0.006)); drag = { x: e.clientX, y: e.clientY }; kick(); });
    const up = () => { drag = null; idle = performance.now() + 2500; kick(); };
    cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
    addEventListener("resize", kick);
    new IntersectionObserver((es) => { seen = es[0].isIntersecting; if (seen) { cur ? kick() : tabs.length ? pick(tabs.find((t) => t.getAttribute("aria-selected") === "true") || tabs[0]) : load(solo).then((m) => { cur = m; box.classList.add("is-ready"); kick(); }).catch(() => box.classList.add("is-off")); } }, { rootMargin: "200px" }).observe(box);
    want = tabs.length ? tabs[0].dataset.p3Model : solo;
  });
  // ── 홈페이지 제작: 창 안의 실제 화면을 업종별로 갈아 끼운다(5초마다, 누르면 그 업종에서 멈춤)
  d.querySelectorAll("[data-hp-stage]").forEach((st) => {
    const tabs = [...st.querySelectorAll("[data-hp-tab]")], url = st.querySelector("[data-hp-url]");
    const DUR = 5000;
    st.style.setProperty("--hp-dur", DUR / 1000 + "s");
    const toast = st.querySelector("[data-hp-toast]");
    let i = 0, timer = 0, paused = reduce, toastT = 0, count = 2;
    if (paused) st.classList.add("is-paused");
    const show = (n) => {
      i = (n + tabs.length) % tabs.length;
      const k = tabs[i].dataset.hpTab;
      tabs.forEach((t, j) => t.setAttribute("aria-selected", String(j === i)));
      st.querySelectorAll("[data-hp-shot]").forEach((im) => {
        const on = im.dataset.hpShot === k;
        if (on && im.loading === "lazy") im.loading = "eager";
        im.classList.toggle("is-on", on);
      });
      if (url) url.textContent = tabs[i].dataset.url || "";
      // 화면이 바뀌고 조금 뒤 "새 신청" 알림이 뜬다 — 문의가 쌓이는 홈페이지라는 뜻
      if (toast) {
        toast.classList.remove("is-show"); clearTimeout(toastT);
        toastT = setTimeout(() => {
          toast.querySelector("[data-hp-toast-t]").textContent = tabs[i].dataset.toastT || "";
          toast.querySelector("[data-hp-toast-d]").textContent = tabs[i].dataset.toastD || "";
          const n = toast.querySelector("[data-hp-toast-n]"); n.textContent = String(++count);
          toast.classList.add("is-show");
        }, reduce ? 0 : 1300);
      }
    };
    const loop = () => { clearTimeout(timer); if (!paused) timer = setTimeout(() => { show(i + 1); loop(); }, DUR); };
    tabs.forEach((t, j) => t.addEventListener("click", () => { paused = true; st.classList.add("is-paused"); clearTimeout(timer); show(j); }));
    // 화면 밖에 있으면 돌리지 않는다
    let first = true;
    new IntersectionObserver(([en]) => { if (en.isIntersecting) { if (first) { first = false; show(0); } loop(); } else clearTimeout(timer); }).observe(st);
    // 다음 화면을 미리 받아 둔다(바뀔 때 빈 창이 보이지 않게)
    addEventListener("load", () => st.querySelectorAll('img[loading="lazy"]').forEach((im) => { im.loading = "eager"; }), { once: true });
  });

  // ── 홈페이지 제작: 관리 화면에 글자를 치고 저장하면 홈페이지 공지가 바뀐다
  d.querySelectorAll("[data-hp-demo]").forEach((box) => {
    const typeEl = box.querySelector("[data-hp-type]"), out = box.querySelector("[data-hp-out]"), save = box.querySelector("[data-hp-save]");
    const LINES = ["이번 주 토요일 골목 장터 열려요", "12월 진료 시간이 바뀝니다", "신메뉴 출시 기념 가맹 상담 이벤트"];
    if (reduce) { typeEl.textContent = LINES[0]; out.textContent = LINES[0]; return; }
    let n = 0, running = false, alive = false;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const run = async () => {
      if (running) return; running = true;
      while (alive) {
        const text = LINES[n++ % LINES.length];
        typeEl.textContent = "";
        for (const ch of text) { if (!alive) break; typeEl.textContent += ch; await wait(70); }
        await wait(500);
        save.classList.add("is-press"); await wait(160); save.classList.remove("is-press");
        out.textContent = text; out.classList.add("is-new");
        await wait(900); out.classList.remove("is-new");
        await wait(1800);
      }
      running = false;
    };
    new IntersectionObserver(([en]) => { alive = en.isIntersecting; if (alive) run(); }, { threshold: 0.3 }).observe(box);
  });

  // ── 유통 · 수출 페이지: 위의 두 카드와 탭 줄이 아래 내용(국내 유통 / 해외 수출)을 바꾼다
  // 자바스크립트가 없으면 두 내용이 차례로 다 보인다. 주소 끝 #export(또는 그 안의 #rt3 같은 칸)로 들어오면 수출이 열린다.
  (function bizTabs() {
    const panels = [...document.querySelectorAll("[data-bizpanel]")];
    if (panels.length < 2) return;
    const tabs = [...document.querySelectorAll("[data-biztab]")];
    const bar = document.querySelector(".bx-tabs");
    const which = (hash) => {
      const id = decodeURIComponent((hash || "").slice(1));
      if (!id) return null;
      const el = document.getElementById(id);
      const p = el && (el.matches("[data-bizpanel]") ? el : el.closest("[data-bizpanel]"));
      return p ? { key: p.dataset.bizpanel, el, inner: el !== p } : null;
    };
    function show(key) {
      panels.forEach((p) => { p.hidden = p.dataset.bizpanel !== key; });
      tabs.forEach((t) => {
        const on = t.dataset.biztab === key;
        if (t.getAttribute("role") === "tab") t.setAttribute("aria-selected", on ? "true" : "false");
        else if (on) t.setAttribute("aria-current", "true"); else t.removeAttribute("aria-current");
        t.classList.toggle("is-on", on);
      });
    }
    const goTop = () => { const y = (bar ? bar.getBoundingClientRect().top + scrollY : 0) - (parseInt(getComputedStyle(document.documentElement).getPropertyValue("--hd")) || 68); scrollTo({ top: Math.max(0, y), behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); };
    tabs.forEach((t) => t.addEventListener("click", (e) => {
      e.preventDefault();
      show(t.dataset.biztab);
      history.replaceState(null, "", t.dataset.biztab === "export" ? "#export" : location.pathname + location.search);
      goTop();
    }));
    function fromHash(scroll) {
      const w = which(location.hash);
      show(w ? w.key : "domestic");
      if (w && scroll) requestAnimationFrame(() => (w.inner ? w.el.scrollIntoView() : goTop()));
    }
    // 같은 페이지 안의 #export · #domestic 링크(자주 묻는 질문 속 링크 등)
    document.addEventListener("click", (e) => {
      const a = e.target.closest('a[href^="#"]');
      if (!a || a.hasAttribute("data-biztab")) return;
      const w = which(a.getAttribute("href"));
      if (!w) return;
      e.preventDefault();
      show(w.key);
      history.replaceState(null, "", a.getAttribute("href"));
      requestAnimationFrame(() => (w.inner ? w.el.scrollIntoView({ behavior: "smooth" }) : goTop()));
    });
    addEventListener("hashchange", () => fromHash(true));
    fromHash(!!location.hash);
  })();

  // 짧은 문의 칸(.post__cta)이 화면에 있는 동안은 오른쪽 아래 떠 있는 버튼을 숨긴다 — 휴대폰에서 동의 칸 · 보내기 단추를 가렸다
  (() => { const q = document.querySelectorAll(".post__cta"), fl = document.querySelector(".float"); if (!q.length || !fl || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver((es) => es.forEach((e) => fl.classList.toggle("is-form", e.isIntersecting))); q.forEach((x) => io.observe(x)); })();

  // 견적을 보고 문의 없이 다른 페이지로 갔거나 다른 날 다시 온 손님에게 한 줄: 앞서 본 파일 이름 · 수량 · 본 금액이 적힌 문의 칸으로 (2026-12-24)
  // 적어 둔 것은 이 기기에만 있고(p3-tools.js 의 lastQ), 14일이 지나거나 문의 · 닫기를 하면 지운다. 견적을 본 바로 그 화면에서는 p3-tools.js 의 띠(파일까지 붙음)가 맡고, 거기서 닫았으면 이번 방문에는 안 띄운다.
  (() => {
    const KEY = "ut-lastq", drop = () => { try { localStorage.removeItem(KEY); } catch (e) {} };
    let q = null; try { q = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) {}
    if (!q || !q.n) return; try { if (sessionStorage.getItem("ut-aq")) return; } catch (e) {}
    if (!(Date.now() - q.at < 14 * 864e5)) { drop(); return; }
    if (!/^\/(en\/)?3d-(printing|tools|viewer|converter)\//.test(location.pathname)) return;
    const f = document.querySelector("#quote form[data-lead], #inq form[data-lead]"), it = f && f.querySelector(`[data-msg-part="${EN ? "Item" : "만들 물건"}"]`); if (!it) return;
    document.querySelector("[data-ask-bar]")?.remove(); // 같은 자리에 두 줄이 겹치지 않게
    const fl = document.querySelector(".float"), bar = document.createElement("div"), day = new Date(q.at), nm = q.n.length > 16 ? q.n.slice(0, 15) + "…" : q.n;
    bar.className = "ask-bar ask-bar--aq ask-bar--last"; bar.hidden = true; bar.setAttribute("role", "status");
    bar.innerHTML = `<p><b></b><small></small></p><button type="button" class="btn btn--blue">${EN ? "Ask us" : "이어서 문의"}</button><button type="button" class="ask-bar__x" aria-label="${EN ? "Close" : "닫기"}">×</button>`;
    bar.querySelector("b").textContent = EN ? "Questions about your quote?" : "앞서 본 견적, 더 궁금하세요?";
    bar.querySelector("small").textContent = EN ? `${nm} · quantity and prices filled in` : `${nm} · 본 금액까지 적어 드려요`;
    document.body.appendChild(bar);
    let off = false, near = false, ready = false;
    const set = () => { if (off || !bar.isConnected) { bar.hidden = true; if (!off) return; } else bar.hidden = near || !ready; fl?.classList.toggle("is-ask", !bar.hidden); };
    const end = () => { off = true; set(); };
    new IntersectionObserver((es) => { near = es[es.length - 1].isIntersecting; set(); }).observe(f);
    setTimeout(() => { ready = true; set(); }, 2500);
    document.addEventListener("change", (e) => { if (e.target.type === "file") end(); }); document.addEventListener("drop", end); // 새 모델을 열면 비켜 준다
    f.addEventListener("submit", end);
    bar.querySelector(".ask-bar__x").addEventListener("click", () => { drop(); end(); });
    bar.querySelector(".btn").addEventListener("click", () => {
      end(); try { window.gtag && gtag("event", "p3_last_quote", { lead_page: location.pathname }); } catch (e) {}
      const line = EN ? `${q.n} · ${q.qty} pcs · about the instant quote I saw on ${day.toLocaleDateString("en-US", { month: "short", day: "numeric" })} (${q.q}). Question: ` : `${q.n} · ${q.qty}개 · ${day.getMonth() + 1}월 ${day.getDate()}일에 본 즉시 견적(${q.q})으로 문의. 궁금한 점: `;
      if (!it.value.includes(line)) it.value = it.value.trim() ? line + "\n" + it.value : line;
      it.dispatchEvent(new Event("input", { bubbles: true }));
      (f.closest("#quote, #inq") || f).scrollIntoView({ behavior: "smooth", block: "start" });
      setTimeout(() => { it.focus({ preventScroll: true }); it.setSelectionRange(it.value.indexOf(line) + line.length, it.value.indexOf(line) + line.length); }, 500);
    });
  })();

  // '파일 올리고 견적' 단추: 다른 페이지로 옮겨 가서 또 누르게 하지 않고, 누른 자리에서 바로 파일 창을 연다.
  // 고른 파일은 이 브라우저 안 저장소(IndexedDB)로만 넘기고, 3D프린팅 첫 화면(price-hero.js)이 받아 금액을 보여 준 뒤 지운다.
  // 창을 그냥 닫으면 예전처럼 그 페이지로 간다(사진 보내기 · 크기로 견적이 거기 있다). 저장소가 막힌 브라우저도 마찬가지.
  (() => {
    const TO = "/3d-printing/#compare";
    if (EN || !window.indexedDB) return;
    let busy = false;
    document.addEventListener("click", (e) => {
      const a = e.target.closest?.(`a.btn[href="${TO}"]`);
      if (!a || e.defaultPrevented || e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const own = document.getElementById("pq-file"); // 3D프린팅 첫 화면: 파일이 없으면 그 자리의 파일 창, 있으면 견적 칸으로 내려간다
      if (own) { if (!document.getElementById("compare")?.classList.contains("is-on")) { e.preventDefault(); own.click(); } return; }
      const tool = document.querySelector("[data-p3tool]"), mine = tool?.querySelector("input[type=file]"); // 도구에서 이미 파일을 열었으면 그 파일로 견적 창을 연다
      if (tool?.p3 && mine?.files?.length && tool.p3.parts().length && !tool.p3.isDemo()) { e.preventDefault(); tool.p3.quote(); return; }
      e.preventDefault(); if (busy) return;
      const go = () => { location.href = TO; }, pick = document.createElement("input");
      pick.type = "file"; pick.multiple = true; pick.hidden = true; pick.dataset.jump = "";
      pick.accept = ".stl,.obj,.mtl,.ply,.off,.3mf,.glb,.gltf,.bin,.amf,.wrl,.wrz,.vrml,.x3d,.x3dv,.dae,.step,.stp,.iges,.igs,.skp,.3dm,.max,.blend,.fbx,.f3d,.sldprt,.zip,.png,.jpg,.jpeg,.webp";
      document.querySelector("[data-jump]")?.remove(); document.body.appendChild(pick);
      pick.addEventListener("cancel", go);
      pick.addEventListener("change", () => {
        const files = [...pick.files]; if (!files.length) return go();
        busy = true; const text = a.textContent; a.textContent = "여는 중…"; a.setAttribute("aria-busy", "true");
        const end = () => { go(); setTimeout(() => { busy = false; a.textContent = text; a.removeAttribute("aria-busy"); }, 4000); }; // 뒤로 돌아왔을 때 단추가 멈춰 있지 않게
        try { window.gtag && gtag("event", "p3_jump_file", { lead_page: location.pathname }); } catch (e2) {}
        try {
          const r = indexedDB.open("ut-p3", 1);
          r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onerror = end;
          r.onsuccess = () => { try { const t = r.result.transaction("kv", "readwrite"); t.objectStore("kv").put({ files, at: Date.now() }, "open"); t.oncomplete = t.onerror = t.onabort = () => { r.result.close(); end(); }; } catch (e3) { end(); } };
        } catch (e4) { end(); }
      });
      pick.click();
    });
  })();

  // 아래 띠 상담 안내(글 · 도구): 글 중간 상담 상자나 도구를 지나 내려가면 보이고, 상담 칸과 꼬리말(연락처가 있음)이 화면에 있는 동안만 숨긴다.
  // 문의를 보냈으면 지운다(위 접수 코드). 상담 칸을 지나친 뒤에는 다시 보인다.
  // 닫으면 이번 방문 동안은 다시 띄우지 않는다. 띠가 보이는 동안 오른쪽 아래 떠 있는 버튼은 잠시 숨긴다.
  (() => {
    const bar = document.querySelector("[data-ask-bar]");
    if (!bar || sessionStorageGet("askx")) return;
    const box = document.querySelector(bar.dataset.after || ".ask-in"), end = document.querySelector(bar.dataset.end || "#ask"), fl = document.querySelector(".float");
    let past = false, near = false, foot = false, off = false;
    const set = () => { const on = past && !near && !foot && !off && bar.isConnected; bar.hidden = !on; if (fl) fl.classList.toggle("is-ask", on); };
    // 화면 아래(위)를 아주 길게 잡아, 목차 · 빠른 스크롤로 상자를 건너뛰어도 '지나갔다'를 놓치지 않는다
    const see = (el, rootMargin, fn) => new IntersectionObserver((es) => { fn(es[es.length - 1].isIntersecting); set(); }, { rootMargin }).observe(el), ft = document.querySelector("footer.ft, body > footer");
    if (box) see(box, "0px 0px 1000000px 0px", (v) => { past = !v; }); else past = true;
    if (end) see(end, "0px", (v) => { near = v; });
    if (ft) see(ft, "0px", (v) => { foot = v; });
    bar.querySelector("[data-ask-x]").addEventListener("click", () => { off = true; sessionStorageSet("askx", "1"); set(); });
  })();

  // 소개서(PDF) 받기 전에 인적사항: /assets/files/*.pdf 링크를 누르면 이름 · 연락처 창을 띄우고,
  // 남긴 내용은 관리자 문의함(/api/lead)으로 보낸 뒤 파일을 연다. 이 기기에서 한 번 남기면 다음부터는 바로 열린다.
  (() => {
    const isPdf = (a) => a && /\/assets\/files\/.+\.pdf(?:$|[?#])/i.test(a.getAttribute("href") || "");
    if (![...document.querySelectorAll("a[href]")].some(isPdf)) return;
    const KEY = "ut_brochure_ok", T = EN
      ? { h: "Get the brochure", p: "Leave your details and the file opens right away. We may contact you once about it.", n: "Company · name", ph: "Phone", em: "Email (optional)", ag: "I agree to the collection and use of my details to send this brochure and follow up (privacy policy).", go: "Open the brochure", x: "Close", need: "Please enter your name and phone number.", agree: "Please tick the consent box.", fail: "Could not send. Please try again." }
      : { h: "소개서 받기", p: "이름과 연락처를 남기시면 바로 소개서가 열립니다. 담당자가 한 번 연락드릴 수 있습니다.", n: "업체명 · 담당자", ph: "연락처", em: "이메일 (선택)", ag: "소개서 전달과 상담 안내를 위한 개인정보 수집 · 이용에 동의합니다 (개인정보처리방침).", go: "소개서 열기", x: "닫기", need: "업체명과 연락처를 적어 주세요.", agree: "개인정보 수집 · 이용에 동의해 주세요.", fail: "보내지 못했습니다. 잠시 뒤 다시 시도해 주세요." };
    const ok = () => { try { return localStorage.getItem(KEY) === "1"; } catch (e) { return false; } };
    let dlg = null, want = null;
    const build = () => {
      dlg = document.createElement("dialog"); dlg.className = "bgate"; dlg.setAttribute("aria-labelledby", "bgate-h");
      dlg.innerHTML = `<form method="dialog" class="bgate__f" novalidate><button type="button" class="bgate__x" aria-label="${T.x}">×</button>
        <h2 id="bgate-h">${T.h}</h2><p class="bgate__p">${T.p}</p><p class="bgate__file"></p>
        <label>${T.n}<input name="name" required maxlength="60" autocomplete="organization"></label>
        <label>${T.ph}<input name="phone" type="tel" required maxlength="20" inputmode="tel" autocomplete="tel" placeholder="010-0000-0000"></label>
        <label>${T.em}<input name="email" type="email" maxlength="120" autocomplete="email"></label>
        <label class="bgate__agree"><input type="checkbox" name="agree"><span>${T.ag.replace(/\((.+)\)/, `(<a href="${EN ? "/en/privacy/" : "/privacy/"}" target="_blank">$1</a>)`)}</span></label>
        <p class="bgate__msg" role="status" aria-live="polite"></p>
        <button type="submit" class="btn btn--blue btn--lg">${T.go}</button></form>`;
      document.body.appendChild(dlg);
      dlg.querySelector(".bgate__x").addEventListener("click", () => dlg.close());
      dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
      dlg.querySelector("form").addEventListener("submit", async (e) => {
        e.preventDefault(); const f = e.target, v = (n) => f.querySelector(`[name="${n}"]`).value.trim(), say = (t) => { f.querySelector(".bgate__msg").textContent = t; };
        if (!v("name") || !v("phone")) return say(T.need);
        if (!f.querySelector('[name="agree"]').checked) return say(T.agree);
        const btn = f.querySelector('button[type="submit"]'); btn.disabled = true;
        const fd = new FormData(); fd.append("name", v("name")); fd.append("phone", v("phone")); if (v("email")) fd.append("email", v("email"));
        fd.append("message", `[소개서 다운로드] ${want.name}`); fd.append("page", location.pathname); fd.append("lang", EN ? "en" : "ko");
        const r = await fetch("/api/lead", { method: "POST", body: fd }).catch(() => null);
        btn.disabled = false;
        if (!r || !(r.ok || r.status === 204)) return say(T.fail);
        try { localStorage.setItem(KEY, "1"); } catch (e2) {}
        try { window.gtag && gtag("event", "lead_brochure", { lead_page: location.pathname }); } catch (e5) {}
        // 기다린 뒤에 새 창을 열면 휴대폰 브라우저가 막으므로, 손님이 직접 누르는 '열기' 단추를 보여 준다
        const done = document.createElement("div"); done.className = "bgate__done";
        const t = document.createElement("p"); t.textContent = EN ? "Thank you. Your brochure is ready." : "감사합니다. 소개서를 열어 보세요.";
        const go = document.createElement("a"); go.className = "btn btn--blue btn--lg"; go.href = want.href; go.target = "_blank"; go.rel = "noopener"; go.textContent = T.go;
        go.addEventListener("click", () => setTimeout(() => dlg.close(), 300));
        done.append(t, go); f.querySelectorAll("label, .bgate__msg, button[type=submit], .bgate__p").forEach((el) => { el.hidden = true; }); f.appendChild(done); go.focus();
      });
    };
    document.addEventListener("click", (e) => {
      const a = e.target.closest && e.target.closest("a[href]");
      if (!isPdf(a) || ok() || e.metaKey || e.ctrlKey || e.shiftKey) return;
      e.preventDefault();
      if (!dlg) build();
      const name = (a.getAttribute("download") || decodeURIComponent((a.getAttribute("href") || "").split("/").pop().split(/[?#]/)[0])).trim();
      want = { href: a.href, name: (a.closest("[data-title]")?.dataset.title || a.textContent || "").trim().replace(/\s+/g, " ").slice(0, 80) + " · " + name };
      dlg.querySelector(".bgate__file").textContent = name; dlg.querySelector(".bgate__msg").textContent = "";
      dlg.querySelector(".bgate__done")?.remove(); dlg.querySelectorAll("[hidden]").forEach((el) => { el.hidden = false; });
      dlg.showModal(); dlg.querySelector('[name="name"]').focus();
    });
  })();

  // 첫 화면 배경 영상(비메오)은 페이지가 다 뜬 뒤에 불러온다 — 그 전까지는 같은 자리의 사진이 보인다.
  // 움직임 줄이기 · 데이터 절약을 켠 사람에게는 영상을 띄우지 않는다.
  (() => {
    const fr = document.querySelectorAll(".phero__vid iframe[data-src]");
    if (!fr.length) return;
    const c = navigator.connection;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || (c && c.saveData)) return;
    const go = () => setTimeout(() => fr.forEach((f) => { f.src = f.dataset.src; }), 1200);
    document.readyState === "complete" ? go() : addEventListener("load", go, { once: true });
  })();

  // 특수 소재 페이지: 예상 가격 예시 (30mm 정육면체 1개, 서버가 매주 자동 갱신) — 값이 없으면 칸을 숨긴 채 둔다
  d.querySelectorAll("[data-from]").forEach((el) => {
    fetch("/api/p3/from").then((r) => r.ok ? r.json() : {}).then((j) => {
      const v = +j[el.dataset.from] || 0; if (!v) return; const en = d.documentElement.lang === "en", mm = j.mm || 30;
      const own = el.dataset.from === "resin", t = j.at ? new Date(j.at) : null, day = t && !own ? `${t.getMonth() + 1}/${t.getDate()}` : "";
      const inc = own ? (en ? "printed in-house" : "유어팀 직접 출력 기준") : (en ? `shipping and duties included${day ? ", updated " + day : ""}` : `배송 · 관부가세 포함${day ? ` · ${day} 자동 갱신` : ""}`);
      el.textContent = en ? `Example: one ${mm} mm cube ≈ ₩${v.toLocaleString("en-US")} (${inc}). Use the price check for your own file.`
        : `예상 가격 예시: ${mm}mm 정육면체 1개 약 ${v.toLocaleString("ko-KR")}원 (${inc}). 내 파일 가격은 '가격 비교하기'에서 바로 나옵니다.`;
      el.hidden = false;
    }).catch(() => {});
  });
  // 특수 소재 페이지 등: data-prefill 단추를 누르면 견적 문의서의 '만들 물건' 칸을 미리 채운다
  d.addEventListener("click", (e) => { const a = e.target.closest && e.target.closest("[data-prefill]"); if (!a) return;
    try { const pf = JSON.parse(sessionStorage.getItem("p3-prefill") || "{}"); pf.item = a.dataset.prefill; sessionStorage.setItem("p3-prefill", JSON.stringify(pf)); } catch (er) {}
    // 같은 페이지의 짧은 문의 칸으로 가는 단추면 커서를 만들 물건 칸에 놓는다 (적는 요령은 칸 안 흐린 글씨로 보인다)
    if (a.getAttribute("href") === "#inq") { const t = d.querySelector('#inq textarea'); if (t) setTimeout(() => t.focus({ preventScroll: true }), 500); } });
  // ── AI 마케팅: 운영 기록이 한 줄씩 올라오는 콘솔 (화면에 보일 때만 돌고, 움직임 줄이기면 다 보인 채로 둔다)
  d.querySelectorAll("[data-aim-console]").forEach((box) => {
    const log = box.querySelector("[data-aim-log]"), rows = log ? [...log.children] : [];
    const nEl = box.querySelector("[data-aim-n]"), clock = box.querySelector("[data-aim-clock]");
    if (!rows.length || reduce) return;
    log.setAttribute("data-live", "");
    let alive = false, running = false;
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const run = async () => {
      if (running) return; running = true;
      while (alive) {
        rows.forEach((r) => r.classList.remove("is-on", "is-new"));
        if (nEl) nEl.textContent = "0";
        await wait(700);
        for (let i = 0; i < rows.length && alive; i++) {
          const r = rows[i];
          r.classList.add("is-on", "is-new");
          if (nEl) nEl.textContent = String(i + 1);
          const t = r.querySelector("time");
          if (clock && t) clock.textContent = t.textContent;
          setTimeout(() => r.classList.remove("is-new"), 900);
          await wait(1100);
        }
        await wait(4200);
      }
      running = false;
    };
    new IntersectionObserver(([en]) => { alive = en.isIntersecting; if (alive) run(); }, { threshold: 0.25 }).observe(box);
  });

  // ── AI 마케팅: 같은 광고비, 다른 결과 — 그래프가 그려지는 동안 숫자가 손해(빨강)에서 이익(초록)으로 넘어간다
  d.querySelectorAll("[data-aim-impact]").forEach((sec) => {
    const num = sec.querySelector("[data-aim-swing]");
    const from = Number(num.dataset.from), to = Number(num.dataset.to);
    const fmt = (v) => (v < 0 ? "−" : "+") + Math.abs(Math.round(v / 10000) * 10000).toLocaleString("ko-KR");
    if (reduce) { sec.classList.add("is-run"); num.textContent = fmt(to); return; }
    num.textContent = fmt(from); num.classList.add("is-neg");
    let done = false;
    new IntersectionObserver(([en]) => {
      if (!en.isIntersecting || done) return;
      done = true; sec.classList.add("is-run");
      const t0 = performance.now(), dur = 2600;
      const tick = (t) => {
        const p = Math.min(1, (t - t0) / dur), e = p < .5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        const v = from + (to - from) * e;
        num.textContent = fmt(v); num.classList.toggle("is-neg", v < 0);
        if (p < 1) requestAnimationFrame(tick); else num.textContent = fmt(to);
      };
      requestAnimationFrame(tick);
    }, { threshold: 0.35 }).observe(sec);
  });

  // ── AI 마케팅: 관리 달력 — 한 주씩 켜지며 '들여다본 날'이 오른다. 대행 쪽 숫자는 첫 달 뒤 멈추고, 끝나면 빈 날을 짚는다
  d.querySelectorAll("[data-aim-cal]").forEach((fig) => {
    const rows = [...fig.querySelectorAll(".aim-cal__row")];
    const grids = rows.map((r) => [...r.querySelectorAll(".aim-cal__grid i")]);
    const nums = rows.map((r) => r.querySelector("[data-aim-c]"));
    const wk = fig.querySelector("[data-aim-wk]"), scan = fig.querySelector("[data-aim-scan]");
    if (!grids.every((g) => g.length)) return;
    if (reduce) { fig.classList.add("is-done"); return; }
    fig.classList.add("is-live");
    const weeks = Math.ceil(grids[0].length / 7);
    let timer = 0, seen = false;
    const reset = () => { clearTimeout(timer); fig.classList.remove("is-done"); rows.forEach((r) => r.classList.remove("is-stall"));
      grids.flat().forEach((c) => c.classList.remove("lit", "cur")); nums.forEach((n) => { if (n) n.textContent = "0"; }); if (wk) wk.textContent = ""; };
    const play = () => {
      reset(); let w = 0; const cnt = rows.map(() => 0), last = rows.map(() => 0);
      const step = () => {
        grids.forEach((g, k) => { for (let i = w * 7; i < w * 7 + 7 && i < g.length; i++) { g[i].classList.add("cur"); if (g[i].classList.contains("on")) { g[i].classList.add("lit"); cnt[k]++; } }
          if (w) for (let i = (w - 1) * 7; i < w * 7; i++) g[i].classList.remove("cur");
          if (nums[k]) nums[k].textContent = String(cnt[k]);
          rows[k].classList.toggle("is-stall", w >= 4 && cnt[k] - last[k] <= 2); last[k] = cnt[k]; });
        if (wk) wk.textContent = (w + 1) + "주차";
        fig.style.setProperty("--wk", w); if (scan) scan.textContent = "WK " + String(w + 1).padStart(2, "0");
        w++;
        if (w < weeks) timer = setTimeout(step, 190);
        else timer = setTimeout(() => { grids.flat().forEach((c) => c.classList.remove("cur")); fig.classList.add("is-done"); if (wk) wk.textContent = "13주 · 91일"; }, 350);
      };
      timer = setTimeout(step, 400);
    };
    new IntersectionObserver(([en]) => { if (en.isIntersecting && !seen) { seen = true; play(); } else if (!en.isIntersecting && seen && fig.classList.contains("is-done")) seen = false; }, { threshold: 0.4 }).observe(fig);
  });

  // ── AI 마케팅: 비교표 — 한 줄씩 들어오고, AI 마케터 칸이 오른쪽에서 따라 들어온다
  d.querySelectorAll("[data-aim-cmp]").forEach((box) => {
    const trs = [...box.querySelectorAll("tbody tr")];
    if (reduce || !trs.length) return;
    box.classList.add("is-live");
    new IntersectionObserver(([en], ob) => {
      if (!en.isIntersecting) return; ob.disconnect();
      trs.forEach((tr, i) => setTimeout(() => tr.classList.add("is-on"), 200 + i * 260));
    }, { threshold: 0.2 }).observe(box);
  });

  // ── 예시 리포트: 새 창 대신 이 화면 위 팝업으로 연다 (ads.ur-team.com/ads/demo 링크 전부). 닫기 · Esc · 바깥 누르기로 닫힘
  d.addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest('a[href^="https://ads.ur-team.com/ads/demo"]');
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button || typeof HTMLDialogElement === "undefined") return;
    e.preventDefault();
    let dlg = d.getElementById("demoPop");
    if (!dlg) {
      dlg = d.createElement("dialog"); dlg.id = "demoPop"; dlg.className = "demo-pop"; dlg.setAttribute("aria-label", "예시 리포트");
      dlg.innerHTML = '<div class="demo-pop__bar"><b>예시 리포트</b><span>가상의 광고 계정으로 만든 화면입니다</span><a href="' + a.href + '" target="_blank" rel="noopener">새 창으로 ↗</a><button type="button" data-close aria-label="닫기">✕</button></div><iframe title="예시 리포트" src="about:blank"></iframe>';
      d.body.appendChild(dlg);
      dlg.addEventListener("click", (ev) => { if (ev.target === dlg || ev.target.closest("[data-close]")) dlg.close(); });
      dlg.addEventListener("close", () => d.documentElement.classList.remove("pop-open"));
    }
    const f = dlg.querySelector("iframe");
    if (f.getAttribute("src") !== a.href) f.setAttribute("src", a.href);
    d.documentElement.classList.add("pop-open"); dlg.showModal();
  });

  function sessionStorageGet(k) { try { return sessionStorage.getItem("ut_" + k); } catch { return null; } }
  function sessionStorageSet(k, v) { try { sessionStorage.setItem("ut_" + k, v); } catch { /* 저장 못 해도 접수는 된다 */ } }
})();

// ── 3D프린팅 용도별 · 특수 소재 페이지(p3x): 출력 그림은 화면 밖에 있으면 멈춘다 (CSS 움직임만 쓰고, 여기서는 멈춤 · 재개만)
(() => {
  const els = document.querySelectorAll(".p3x-stage, .p3x-proc, [data-rf-anim]"); // rf: 마케팅 AI 점검 · 대행비 0원 그림도 같이
  if (!els.length || !("IntersectionObserver" in window)) return;
  const io = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle("is-paused", !e.isIntersecting)), { rootMargin: "80px" });
  els.forEach((el) => io.observe(el));
})();

// 방문 통계(구글 애널리틱스): 전화 · 카카오톡 버튼을 누른 횟수 (어느 페이지에서 눌렀는지만)
document.addEventListener("click", (e) => {
  const a = e.target.closest && e.target.closest("a[href]"); if (!a) return;
  const h = a.getAttribute("href") || "";
  const ev = h.startsWith("tel:") ? "call_click" : /pf\.kakao\.com|open\.kakao\.com/.test(h) ? "kakao_click" : "";
  if (ev) try { window.gtag && gtag("event", ev, { lead_page: location.pathname }); } catch (e2) {}
}, true);

// 휴대폰: 문의 칸이 화면에 들어오면 아래 고정 띠를 내린다 (보내기 버튼을 가리지 않게)
(() => {
  const bar = document.querySelector(".rf-mbar"), f = bar && [...document.querySelectorAll("form")].find((x) => x.elements.phone && x.elements.agree);
  if (!f || !("IntersectionObserver" in window)) return;
  new IntersectionObserver((es) => bar.classList.toggle("is-off", es[es.length - 1].isIntersecting), { rootMargin: "-35% 0px -20% 0px" }).observe(f);
})();

// 3D 페이지 사진: 누르면 그 자리에서 크게 펼쳐지고, '이런 모양으로 문의하기'를 누르면 문의 칸에 사진 이름이 적힌다
(() => {
  const d = document, EN = d.documentElement.lang === "en", box = "showModal" in HTMLDialogElement.prototype && d.getElementById("main"); if (!box) return;
  const imgs = [...box.querySelectorAll(".hm-pg .p3x-gal__img > img, .hm-pg .p3x-stage__ph > img, :is(.hm, .hm-pg) .hm-wide > img, .hm .hm-g figure > img")];
  if (!imgs.length) return;
  const form = d.querySelector("#inq textarea, #quote [data-msg-part='만들 물건']");
  let dlg, from, back;
  const move = (fn) => { // 작은 사진과 큰 사진이 이어져 보이게. 지원하지 않거나 움직임 줄이기면 바로 바뀐다
    if (!d.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) return void fn();
    const big = dlg.querySelector("img"), a = dlg.open ? big : from, b = dlg.open ? from : big;
    a.style.viewTransitionName = "hm-ph";
    const t = d.startViewTransition(() => { a.style.viewTransitionName = ""; fn(); b.style.viewTransitionName = "hm-ph"; });
    t.finished.catch(() => {}).finally(() => { a.style.viewTransitionName = b.style.viewTransitionName = ""; });
    t.ready.catch(() => {});
  };
  const shut = (then) => move(() => { dlg.close(); d.documentElement.classList.remove("pop-open"); if (then) then(); else back.focus({ preventScroll: true }); });
  const show = async (img, btn) => {
    if (!dlg) {
      dlg = d.createElement("dialog"); dlg.className = "hm-zd"; dlg.setAttribute("aria-label", EN ? "Photo" : "사진 크게 보기");
      dlg.innerHTML = `<button type="button" class="hm-zd__x">${EN ? "Close" : "닫기"}</button><img class="hm-zd__im" alt=""><div class="hm-zd__f"><p></p>${form ? `<button type="button" class="btn btn--blue btn--lg">${EN ? "Ask about one like this" : "이런 모양으로 문의하기"}</button>` : ""}</div>`;
      d.body.appendChild(dlg);
      dlg.addEventListener("cancel", (e) => { e.preventDefault(); shut(); });
      dlg.addEventListener("click", (e) => {
        if (!e.target.closest("button")) { if (!e.target.closest("p")) shut(); return; }
        if (e.target.closest(".hm-zd__x")) return shut();
        const name = dlg.dataset.name, more = form.closest("details");
        if (!form.value.trim()) form.value = EN ? `Something like this photo: ${name}. ` : `이런 모양으로 만들고 싶어요: ${name}. `;
        if (more) more.open = true;
        try { window.gtag && gtag("event", "p3_photo_ask", { lead_page: location.pathname }); } catch (x) {}
        shut(() => { form.scrollIntoView({ block: "center", behavior: "instant" }); form.focus({ preventScroll: true }); form.setSelectionRange && form.setSelectionRange(form.value.length, form.value.length); form.classList.add("hm-hit"); form.dispatchEvent(new Event("input", { bubbles: true })); });
      });
    }
    from = img; back = btn;
    const big = dlg.querySelector("img"), cap = img.closest("figure") && img.closest("figure").querySelector("figcaption"), b = cap && cap.querySelector("b");
    big.width = img.getAttribute("width") || img.naturalWidth; big.height = img.getAttribute("height") || img.naturalHeight;
    big.src = img.src; big.alt = img.alt;
    dlg.querySelector("p").innerHTML = cap ? cap.innerHTML : ""; if (!cap) dlg.querySelector("p").textContent = img.alt;
    dlg.dataset.name = img.alt.replace(/\s*(?:예시 그림|3D 시안|렌더|3D 모델)$/, "");
    // 설명 그림 · 작업실 사진 · 자체 브랜드 상품처럼 '이런 모양으로' 만들 것이 아닌 사진에는 문의 단추를 두지 않는다
    const ask = dlg.querySelector(".btn"); if (ask) ask.hidden = (b && b.textContent === "그림") || /작업실|프린터|장비|필라멘트|택배|온등|화석|순서|표$|단면도/.test(img.alt);
    btn.disabled = true; try { await Promise.race([big.decode(), new Promise((r) => setTimeout(r, 900))]); } catch (e) {} btn.disabled = false;
    move(() => { d.documentElement.classList.add("pop-open"); dlg.showModal(); });
  };
  imgs.forEach((img) => {
    const holder = img.parentElement, btn = d.createElement("button"); btn.type = "button"; btn.className = "hm-zb"; btn.setAttribute("aria-label", (EN ? "Enlarge: " : "사진 크게 보기: ") + img.alt);
    if (holder.matches("figure")) { const s = d.createElement("div"); img.before(s); s.append(img, btn); s.className = "hm-zf hm-zc"; } else { holder.classList.add("hm-zf", "hm-zc"); holder.append(btn); }
    btn.addEventListener("click", () => show(img, btn));
  });
})();

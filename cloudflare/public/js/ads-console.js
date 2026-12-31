// 운영사 콘솔 · 광고 리포트(/super/ads), 링크 복사 · 고객 검색.
// 인라인 스크립트를 쓰지 않는다(CSP script-src 'self').
(function () {
  "use strict";
  // 클립보드는 HTTPS · 권한이 있어야 된다. 막히면 옛 방식(execCommand) → 그것도 안 되면 직접 복사하도록 띄운다.
  function copyText(text, done) {
    function legacy() {
      var ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      var ok = false; try { ok = document.execCommand("copy"); } catch (e) { ok = false; }
      ta.remove();
      if (ok) done(); else window.prompt("이 내용을 복사하세요", text);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, legacy);
    else legacy();
  }
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-copy]");
    if (!b) return;
    var text = b.getAttribute("data-copy") || "";
    var done = function () { var t = b.textContent; b.textContent = "복사됨"; setTimeout(function () { b.textContent = t; }, 1500); };
    copyText(text, done);
    // 부탁 문구를 복사하면 그때를 적어 둠 (누구에게 보냈는지)
    var cid = b.getAttribute("data-asked"), kinds = b.getAttribute("data-asked-kinds");
    if (cid) fetch(kinds ? "/super/channels/asked" : "/super/ads/client/" + encodeURIComponent(cid) + "/asked", { method: "POST", credentials: "same-origin",
      headers: { "content-type": "application/x-www-form-urlencoded" }, body: "_csrf=" + encodeURIComponent(b.getAttribute("data-csrf") || "") + (kinds ? "&key=" + encodeURIComponent(cid) + "&kinds=" + encodeURIComponent(kinds) : "") })
      .then(function (r) {
        if (!r.ok || r.redirected) return;
        document.querySelectorAll('[data-asked-line="' + cid + '"]').forEach(function (el) { el.textContent = "방금 문구 복사 · 카톡으로 보내 주세요"; });
      }).catch(function () {});
  });

  // 바로 적용: 1) 네이버의 지금 값으로 '전 → 후'를 받아 보여 주고 2) 확인하면 그 값 그대로 적용
  document.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("[data-ready-id]");
    if (!b || b.disabled) return;
    var label = b.textContent;
    var send = function (f) {
      var fd = new FormData();
      fd.append("_csrf", b.getAttribute("data-csrf") || "");
      fd.append("item_id", b.getAttribute("data-ready-id")); fd.append("op", b.getAttribute("data-ready-op"));
      for (var k in f) fd.append(k, f[k]);
      return fetch(b.getAttribute("data-ready-url"), { method: "POST", body: fd, credentials: "same-origin" }).then(function (r) {
        return r.json().catch(function () { return { error: "요청이 거절됐습니다. 새로고침한 뒤 다시 해 주세요." }; });
      });
    };
    var back = function (msg) { b.disabled = false; b.textContent = label; if (msg) window.alert(msg); };
    var step = "read";
    b.disabled = true; b.textContent = "확인 중…";
    send({ preview: "1" }).then(function (p) {
      if (!p || !p.preview) return back((p && p.error) || "네이버의 지금 값을 읽지 못했습니다.");
      if (!window.confirm("네이버 광고에 바로 반영합니다.\n\n" + p.label + (p.note ? "\n(" + p.note + ")" : "") + "\n\n계속할까요?")) return back();
      step = "write"; b.textContent = "적용 중…";
      return send({ expected: String(p.after) }).then(function (j) {
        if (j && j.ok) { b.textContent = "적용됨"; b.className = "btn btn-ghost btn-xs"; } else back((j && j.error) || "적용하지 못했습니다.");
      });
    }).catch(function () {
      back(step === "write" ? "연결이 끊겼습니다. 새로고침해서 이 줄이 사라졌으면 적용된 것입니다." : "연결이 끊겼습니다. 다시 해 주세요.");
    });
  });

  // 쿠팡 보고서 올리기, 파일은 이 브라우저 안에서만 읽고 계산한다. 서버로는 결과(JSON)만 간다.
  // (파일 칸에는 name 이 없어 폼을 보내도 파일 자체는 실리지 않는다)
  document.addEventListener("change", function (e) {
    var input = e.target;
    if (!input.matches || !input.matches("[data-ads-coupang-file]") || !input.files || !input.files[0]) return;
    var form = input.closest("form"), msg = form.querySelector("[data-ads-coupang-msg]"), file = input.files[0];
    var say = function (t, bad) { msg.textContent = t; msg.className = "ads-small " + (bad ? "ads-down" : "ads-muted"); };
    if (!window.AdsXlsx || !window.AdsAnalyze) { say("계산 도구를 불러오지 못했습니다. 새로고침해 주세요.", true); return; }
    say("계산 중… " + file.name);
    file.arrayBuffer().then(function (buf) { return window.AdsXlsx.read(new Uint8Array(buf), file.name); }).then(function (sheets) {
      var parsed = window.AdsAnalyze.parse(sheets, "coupang");
      var s = { margin: Number(form.getAttribute("data-margin")) || 25, organic: Number(form.getAttribute("data-organic")) || 0,
        minClicks: Number(form.getAttribute("data-min-clicks")) || 30, vat: true, basis: "dSales14", unitMargins: {} };
      var json = JSON.stringify(window.AdsAnalyze.coupangReport(parsed, s, file.name));
      if (new Blob([json]).size > 1000000) throw new Error("결과가 너무 큽니다. 기간을 줄여 다시 받아 주세요.");
      form.querySelector('input[name="report"]').value = json;
      input.value = "";
      say("저장하는 중…");
      form.submit();
    }).catch(function (err) { input.value = ""; say((err && err.message) || "파일을 읽지 못했습니다.", true); });
  });

  // 현황판 정렬 · 담당자 거르기 (표와 아래 고객 카드에 함께)
  var sortSel = document.querySelector("[data-ads-sort]"), mgrSel = document.querySelector("[data-ads-manager]"), body = document.querySelector("[data-ads-board]");
  function arrange() {
    if (!body) return;
    var by = sortSel ? sortSel.value : "risk", rows = Array.prototype.slice.call(body.children);
    var num = function (r, k) { return Number(r.getAttribute("data-" + k)) || 0; };
    rows.sort(function (a, b) {
      if (by === "cost") return num(b, "cost") - num(a, "cost");
      if (by === "profit") return num(a, "profit") - num(b, "profit");
      if (by === "plan") return num(b, "plan") - num(a, "plan");
      if (by === "name") return (a.getAttribute("data-name") || "").localeCompare(b.getAttribute("data-name") || "", "ko");
      return num(b, "risk") - num(a, "risk") || num(b, "cost") - num(a, "cost");
    });
    rows.forEach(function (r) { body.appendChild(r); });
    var m = mgrSel ? mgrSel.value : "";
    rows.forEach(function (r) { r.hidden = !!m && r.getAttribute("data-manager") !== m; });
    document.querySelectorAll(".ads-client").forEach(function (el) { el.classList.toggle("ads-off-mgr", !!m && el.getAttribute("data-manager") !== m); });
  }
  if (sortSel) sortSel.addEventListener("change", arrange);
  if (mgrSel) mgrSel.addEventListener("change", arrange);
  // 상품별 마진율 CSV, 브라우저가 글자로 읽어(UTF-8, 안 되면 EUC-KR) 폼에 실어 보낸다
  document.addEventListener("change", function (e) {
    var input = e.target;
    if (!input.matches || !input.matches("[data-margins-file]") || !input.files || !input.files[0]) return;
    var form = input.closest("form"), msg = form.querySelector("[data-margins-msg]"), file = input.files[0];
    if (file.size > 2000000) { msg.textContent = "파일이 너무 큽니다(2MB 까지)."; input.value = ""; return; }
    file.arrayBuffer().then(function (buf) {
      var b = new Uint8Array(buf), t;
      try { t = new TextDecoder("utf-8", { fatal: true }).decode(b); } catch (err) { t = new TextDecoder("euc-kr").decode(b); }
      form.querySelector('textarea[name="csv"]').value = t.replace(/^\uFEFF/, "");
      input.value = "";
      msg.textContent = "저장하는 중…";
      form.submit();
    });
  });
  window.adsFoldCard = function (card, open) { var b = card && card.querySelector("[data-client-fold]"); if (!b) return; card.classList.toggle("is-open", open); b.setAttribute("aria-expanded", open ? "true" : "false"); };
  // 고객 카드는 이름 · 할 일 · 광고비 한 줄로 접어 두고, 누르면 편다 (모양은 console.css)
  document.querySelectorAll(".ads-clients").forEach(function (l) { l.classList.add("is-fold"); });
  document.addEventListener("click", function (e) { var b = e.target.closest && e.target.closest("[data-client-fold]"); if (b) window.adsFoldCard(b.parentNode, !b.parentNode.classList.contains("is-open")); });

  // 고객 카드의 세 탭 (할 일 · 설정 · 관리): 한 번에 하나만 보임. 스크립트가 없으면 셋 다 보임
  window.adsCardTab = function (card, key) {
    card.querySelectorAll("[data-cc-tab]").forEach(function (t) { t.setAttribute("aria-selected", t.getAttribute("data-cc-tab") === key ? "true" : "false"); });
    card.querySelectorAll("[data-cc-panel]").forEach(function (p) { p.hidden = p.getAttribute("data-cc-panel") !== key; });
    card.setAttribute("data-tab", key);
  };
  document.querySelectorAll(".ads-client").forEach(function (c) { window.adsCardTab(c, "now"); });
  document.addEventListener("click", function (e) {
    var t = e.target.closest && e.target.closest("[data-cc-tab]"); if (t) return window.adsCardTab(t.closest(".ads-client"), t.getAttribute("data-cc-tab"));
    // '설정에서 넣기 · 바꾸기': 맞는 탭으로 옮기고 그 칸을 편다
    var b = e.target.closest && e.target.closest("[data-open-sec]"), card = b && b.closest(".ads-client");
    if (!card) return;
    var k = b.getAttribute("data-open-sec");
    var sec = card.querySelector(k === "lead" ? 'details[id^="lead-"]' : '[data-sec="' + k + '"]');
    if (!sec) return;
    window.adsCardTab(card, sec.closest("[data-cc-panel]").getAttribute("data-cc-panel")); sec.open = true;
    sec.scrollIntoView({ block: "center" }); sec.querySelector("summary").focus({ preventScroll: true });
  });
  // 저장하고 돌아오면 보던 탭 그대로
  document.addEventListener("submit", function (e) {
    var card = e.target.closest && e.target.closest(".ads-client"); if (!card) return;
    try { sessionStorage.setItem("ads-tab", card.id + " " + card.getAttribute("data-tab")); } catch (err) { /* 저장 못 하면 '할 일' 탭 */ }
  });

  var q = document.querySelector("[data-ads-filter]");
  if (q) q.addEventListener("input", function () {
    var v = q.value.trim().toLowerCase(), fold = document.querySelector("[data-idle-fold]");
    if (fold && v) fold.open = true;
    document.querySelectorAll(".ads-client").forEach(function (el) {
      el.hidden = !!v && (el.getAttribute("data-search") || "").indexOf(v) < 0;
    });
  });
})();

// '#c-고객번호'로 오면 그 고객을 펼쳐 둠 (평소엔 접혀 있음)
(function () {
  function openTarget() {
    var id = decodeURIComponent((location.hash || "").slice(1));
    var box = id && document.getElementById(id);
    if (box && box.tagName === "DETAILS") { box.open = true; box.scrollIntoView(); }      // 저장하고 접힌 칸(#add · #quick-start)으로 돌아온 경우
    var card = box && box.closest(".ads-client");
    if (!card) return;
    var fold = card.closest("[data-idle-fold]"), panel = box.closest("[data-cc-panel]"), kept = "";
    if (fold && !fold.open) fold.open = true;
    window.adsFoldCard(card, true);
    try { kept = sessionStorage.getItem("ads-tab") || ""; sessionStorage.removeItem("ads-tab"); } catch (err) { /* '할 일' 탭 */ }
    if (panel) window.adsCardTab(card, panel.getAttribute("data-cc-panel"));
    else if (kept.split(" ")[0] === card.id && kept.split(" ")[1]) window.adsCardTab(card, kept.split(" ")[1]);
    box.scrollIntoView();
  }
  openTarget();
  window.addEventListener("hashchange", openTarget);
})();

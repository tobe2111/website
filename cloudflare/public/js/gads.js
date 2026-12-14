// 운영사 콘솔 → 구글 광고: 제안 한 줄의 [미리보기] → 전 → 후 확인 → [적용]
// 미리보기는 구글에서 지금 값을 다시 읽어 바뀔 값을 받아 오고(바꾸지 않음), 적용은 그 값(expected)을 그대로 보내
// 서버가 다시 계산한 값과 같을 때만 반영한다. 인라인 스크립트를 쓰지 않으려고 따로 둔 파일.
(function () {
  "use strict";
  var csrfEl = document.querySelector('input[name="_csrf"]');
  var csrf = csrfEl ? csrfEl.value : "";

  function post(cid, data) {
    var body = new URLSearchParams();
    body.set("_csrf", csrf);
    Object.keys(data).forEach(function (k) { body.set(k, data[k]); });
    return fetch("/super/gads/" + encodeURIComponent(cid) + "/apply", {
      method: "POST", credentials: "same-origin",
      headers: { "content-type": "application/x-www-form-urlencoded" }, body: body.toString()
    }).then(function (r) {
      return r.json().catch(function () { return { error: "응답을 읽지 못했습니다 (" + r.status + ")" }; });
    }, function () { return { error: "인터넷 연결을 확인해 주세요." }; });
  }

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function setState(row, nodes) {
    var cell = row.querySelector("[data-gads-state]");
    if (!cell) return;
    while (cell.firstChild) cell.removeChild(cell.firstChild);
    nodes.forEach(function (n) { cell.appendChild(n); });
  }

  function previewButton(cid, pid) {
    var b = el("button", "btn btn-ghost btn-xs", "다시 미리보기");
    b.type = "button";
    b.addEventListener("click", function () { preview(cid, pid, b); });
    return b;
  }

  function preview(cid, pid, btn) {
    var row = btn.closest("tr");
    btn.disabled = true;
    btn.textContent = "구글에서 읽는 중…";
    post(cid, { proposal_id: pid, preview: "1" }).then(function (r) {
      if (r.error) {
        setState(row, [el("span", "ads-small ads-err", r.error), previewButton(cid, pid)]);
        return;
      }
      var line = el("div", "ads-small", "지금 " + r.before + " → " + r.after);
      var nodes = [line];
      if (r.note) nodes.push(el("div", "ads-small ads-muted", r.note));
      if (r.demo) {
        nodes.push(el("div", "ads-small ads-muted", "가상 리포트라 적용 버튼이 없습니다"));
      } else {
        var go = el("button", "btn btn-primary btn-xs", "적용");
        go.type = "button";
        go.addEventListener("click", function () {
          if (!window.confirm(r.label + "\n" + r.before + " → " + r.after + "\n\n구글 광고에 반영할까요?")) return;
          go.disabled = true;
          go.textContent = "반영 중…";
          post(cid, { proposal_id: pid, expected: r.expected }).then(function (x) {
            if (x.error) {
              setState(row, [el("span", "ads-small ads-err", x.error), previewButton(cid, pid)]);
              return;
            }
            setState(row, [el("span", "badge badge-ok", "반영됨"), el("div", "ads-small", x.before + " → " + x.after)]);
          });
        });
        nodes.push(go);
      }
      setState(row, nodes);
    });
  }

  // [연결 확인] → 단계별 결과, 관리자 계정 아래 광고주 목록. [고르기]는 '계정 추가' 칸을 채우기만 한다(저장은 사람이).
  function pick(c) {
    var box = document.getElementById("gads-add");
    if (!box) return;
    box.open = true;
    var id = box.querySelector('input[name="customer_id"]');
    var name = box.querySelector('input[name="name"]');
    if (id) id.value = c.dashed;
    if (name && !name.value) name.value = c.name || "";
    var margin = box.querySelector('input[name="margin"]');
    box.scrollIntoView({ behavior: "smooth", block: "start" });
    if (margin) margin.focus();
  }

  function showCheck(out, r) {
    while (out.firstChild) out.removeChild(out.firstChild);
    if (r.error) { out.appendChild(el("p", "ads-small ads-err", r.error)); return; }
    var ul = el("ul");
    (r.steps || []).forEach(function (s) {
      ul.appendChild(el("li", "ads-small " + (s.ok ? "gads-ok" : "ads-err"), (s.ok ? "✓ " : "✕ ") + s.text));
    });
    out.appendChild(ul);
    var kids = r.children || [];
    if (!kids.length) return;
    var table = el("table", "table gads-pick");
    var head = el("tr");
    ["광고 계정", "이름", "상태", ""].forEach(function (h) { head.appendChild(el("th", null, h)); });
    var thead = el("thead"); thead.appendChild(head); table.appendChild(thead);
    var tb = el("tbody");
    kids.forEach(function (c) {
      var tr = el("tr");
      tr.appendChild(el("td", null, c.dashed));
      tr.appendChild(el("td", null, c.name || "-"));
      tr.appendChild(el("td", "ads-small", (c.test ? "테스트 계정 · " : "") + (c.enabled ? "사용 중" : "사용 중지")));
      var cell = el("td");
      if (c.registered) cell.appendChild(el("span", "badge badge-ok", "등록됨"));
      else {
        var b = el("button", "btn btn-ghost btn-xs", "고르기");
        b.type = "button";
        b.addEventListener("click", function () { pick(c); });
        cell.appendChild(b);
      }
      tr.appendChild(cell);
      tb.appendChild(tr);
    });
    table.appendChild(tb);
    out.appendChild(table);
  }

  var checkBtn = document.querySelector("[data-gads-check]");
  var checkOut = document.querySelector("[data-gads-check-out]");
  if (checkBtn && checkOut) {
    checkBtn.addEventListener("click", function () {
      checkBtn.disabled = true;
      checkBtn.textContent = "구글에 확인하는 중…";
      var body = new URLSearchParams();
      body.set("_csrf", csrf);
      fetch("/super/gads/check", { method: "POST", credentials: "same-origin",
        headers: { "content-type": "application/x-www-form-urlencoded" }, body: body.toString() })
        .then(function (r) { return r.json().catch(function () { return { error: "응답을 읽지 못했습니다 (" + r.status + ")" }; }); },
          function () { return { error: "인터넷 연결을 확인해 주세요." }; })
        .then(function (r) {
          showCheck(checkOut, r);
          checkBtn.disabled = false;
          checkBtn.textContent = "다시 확인";
        });
    });
  }

  document.querySelectorAll("[data-gads-table]").forEach(function (table) {
    var cid = table.getAttribute("data-cid");
    table.addEventListener("click", function (e) {
      var btn = e.target.closest("[data-gads-preview]");
      if (!btn) return;
      preview(cid, btn.getAttribute("data-pid"), btn);
    });
  });
})();

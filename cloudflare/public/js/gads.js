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

  var seen = {};          // 미리본 결과 (줄 id → 구글에서 읽은 전 → 후, expected)
  function rowOf(pid) {
    var rows = document.querySelectorAll("[data-gads-row]");
    for (var i = 0; i < rows.length; i++) if (rows[i].getAttribute("data-gads-row") === pid) return rows[i];
    return null;
  }
  function applyOne(cid, pid, r) {
    var row = rowOf(pid);
    return post(cid, { proposal_id: pid, expected: r.expected }).then(function (x) {
      delete seen[pid];
      if (x.error) {
        setState(row, [el("span", "ads-small ads-err", x.error), previewButton(cid, pid)]);
        return false;
      }
      setState(row, [el("span", "badge badge-ok", "반영됨"), el("div", "ads-small", x.before + " → " + x.after)]);
      var box = row.querySelector("[data-gads-pick]");
      if (box) { box.checked = false; box.remove(); }
      return true;
    });
  }

  function preview(cid, pid, btn) {
    var row = btn ? btn.closest("tr") : rowOf(pid);
    if (btn) { btn.disabled = true; btn.textContent = "구글에서 읽는 중…"; }
    return post(cid, { proposal_id: pid, preview: "1" }).then(function (r) {
      if (r.error) {
        delete seen[pid];
        setState(row, [el("span", "ads-small ads-err", r.error), previewButton(cid, pid)]);
        return r;
      }
      if (!r.demo) seen[pid] = r;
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
          applyOne(cid, pid, r);
        });
        nodes.push(go);
      }
      setState(row, nodes);
      return r;
    });
  }

  // 한꺼번에: 고른 줄을 하나씩 차례로 미리보고, 미리본 것만 한 번 확인 받고 하나씩 차례로 적용.
  // 동시에 보내지 않는다 (구글 호출 한도 · 같은 캠페인 예산을 두 줄이 같이 바꾸는 일을 막음).
  function serial(list, fn) {
    var i = 0, out = [];
    function next() {
      if (i >= list.length) return Promise.resolve(out);
      var x = list[i++];
      return fn(x).then(function (v) { out.push(v); return next(); });
    }
    return next();
  }
  document.querySelectorAll("[data-gads-bulk]").forEach(function (bar) {
    var cid = bar.getAttribute("data-cid");
    var demo = bar.getAttribute("data-demo") === "1";
    var table = document.querySelector('[data-gads-table][data-cid="' + cid + '"]');
    if (!table) return;
    var kind = bar.querySelector("[data-gads-kind]");
    var pv = bar.querySelector("[data-gads-bulk-preview]");
    var go = bar.querySelector("[data-gads-bulk-apply]");
    var out = bar.querySelector("[data-gads-bulk-out]");
    function picked() {
      return Array.prototype.slice.call(table.querySelectorAll("[data-gads-pick]:checked")).map(function (b) { return b.getAttribute("data-pid"); });
    }
    function ready() {
      var n = picked().length;
      pv.disabled = !n;
      pv.textContent = n ? "고른 " + n + "건 미리보기" : "고른 것 미리보기";
      var ok = picked().filter(function (p) { return seen[p]; });
      go.hidden = demo || !ok.length;
      go.textContent = "미리본 " + ok.length + "건 모두 적용";
    }
    kind.addEventListener("change", function () {
      var v = kind.value;
      table.querySelectorAll("[data-gads-pick]").forEach(function (b) {
        if (v === "-") b.checked = false;
        else if (v === "*" || b.getAttribute("data-op") === v) b.checked = true;
      });
      kind.value = "";
      ready();
    });
    table.addEventListener("change", function (e) { if (e.target.matches("[data-gads-pick]")) ready(); });
    pv.addEventListener("click", function () {
      var list = picked();
      pv.disabled = true; go.hidden = true;
      out.textContent = "구글에서 지금 값을 읽는 중… (0/" + list.length + ")";
      var done = 0;
      serial(list, function (pid) {
        return preview(cid, pid, null).then(function (r) { out.textContent = "구글에서 지금 값을 읽는 중… (" + (++done) + "/" + list.length + ")"; return r; });
      }).then(function (rs) {
        var bad = rs.filter(function (r) { return r.error; }).length;
        out.textContent = demo ? "가상 리포트라 미리보기만 됩니다."
          : (rs.length - bad) + "건 미리봄" + (bad ? ", " + bad + "건은 지금 바꿀 수 없음(줄에 이유)" : "") + ". 줄마다 '지금 → 바뀔 값'을 확인해 주세요.";
        ready();
      });
    });
    go.addEventListener("click", function () {
      var list = picked().filter(function (p) { return seen[p]; });
      if (!list.length) return;
      var lines = list.slice(0, 12).map(function (p) { var r = seen[p]; return "· " + r.label + ": " + r.before + " → " + r.after; });
      if (list.length > 12) lines.push("· 외 " + (list.length - 12) + "건");
      if (!window.confirm(list.length + "건을 구글 광고에 반영할까요?\n\n" + lines.join("\n"))) return;
      go.disabled = true; pv.disabled = true;
      var ok = 0, n = 0;
      serial(list, function (pid) {
        var r = seen[pid];
        return applyOne(cid, pid, r).then(function (v) { n++; if (v) ok++; out.textContent = "반영 중… (" + n + "/" + list.length + ")"; });
      }).then(function () {
        out.textContent = ok + "건 반영" + (list.length - ok ? ", " + (list.length - ok) + "건은 멈춤(줄에 이유)" : "") + ". 바꾼 기록에서 하나씩 되돌릴 수 있습니다.";
        go.disabled = false;
        ready();
      });
    });
  });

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
      tr.appendChild(el("td", "ads-small", (c.test ? "테스트 계정 · " : "") + (c.enabled ? "사용 중" : "사용 중지") + (c.outside ? " · 관리자 계정에 연결 안 됨" : "")));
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

// 3D 모델 작가 입점: 로그인 → 작가 정보 → 모델 올리기 · 내 모델 · 달별 정산. 서버: _worker.js [mk] /api/mk/me · apply · model · model/off
(() => {
  const d = document, root = d.querySelector("[data-mc]"); if (!root) return;
  const esc = (t) => String(t == null ? "" : t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const won = (n) => Number(n || 0).toLocaleString("ko-KR") + "원", ST = { on: "판매 중", pending: "확인 대기", rejected: "다시 올려 주세요", off: "멈춤" };
  const BANKS = ["KB국민", "신한", "우리", "하나", "NH농협", "IBK기업", "카카오뱅크", "토스뱅크", "케이뱅크", "SC제일", "부산", "대구", "경남", "광주", "전북", "제주", "수협", "새마을금고", "신협", "우체국", "씨티"];
  const post = (u, b) => fetch(u, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then((r) => r.json()).catch(() => ({}));
  let me = null;

  // 사진은 브라우저에서 1280px JPEG 로 줄여 올린다(3MB 제한 · 빠른 올리기)
  const shrink = (f) => new Promise((ok) => { if (!/^image\//.test(f.type)) return ok(f); const im = new Image(), u = URL.createObjectURL(f);
    im.onload = () => { const s = Math.min(1, 1280 / Math.max(im.width, im.height)), c = d.createElement("canvas"); c.width = Math.round(im.width * s); c.height = Math.round(im.height * s);
      c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); c.toBlob((b) => ok(b ? new File([b], f.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" }) : f), "image/jpeg", 0.86); };
    im.onerror = () => { URL.revokeObjectURL(u); ok(f); }; im.src = u; });

  function login() {
    const L = me.login || {}, nx = encodeURIComponent("/3d-printing/creators/");
    root.innerHTML = `<div class="mc-box"><h3>작가로 시작하기</h3><p>로그인하면 작가 정보와 정산 계좌를 적고 모델을 올릴 수 있어요. 따로 회원가입은 없습니다.</p><div class="row" style="display:flex;gap:8px;flex-wrap:wrap">
      ${L.kakao ? `<a class="btn btn--blue" href="/api/auth/kakao/start?next=${nx}">카카오로 로그인</a>` : ""}${L.google ? `<a class="btn btn--ghost" href="/api/auth/google/start?next=${nx}">구글로 로그인</a>` : ""}
      ${!L.kakao && !L.google ? '<p class="mc-note">로그인 준비 중입니다. <a href="/contact/">문의</a>로 알려 주시면 먼저 안내해 드려요.</p>' : ""}</div></div>`;
  }
  function apply(edit) {
    const m = (me && me.mk) || {}, u = me.user || {};
    root.innerHTML = `<div class="mc-box"><h3>${edit ? "작가 정보 고치기" : "작가 정보"}</h3><form data-ap>
      <div class="mc-2"><label>활동 이름 (손님에게 보여요)<input name="name" required maxlength="30" value="${esc(m.name || u.name || "")}"></label><label>실명 또는 상호<input name="real" required maxlength="30" value="${esc(m.real || "")}"></label></div>
      <div class="mc-2"><label>휴대폰<input name="phone" required inputmode="tel" maxlength="13" placeholder="010-0000-0000" value="${esc(m.phone || "")}"></label><label>이메일<input name="email" type="email" required maxlength="80" value="${esc(m.email || u.email || "")}"></label></div>
      <label>사업자등록번호 (있으면, 없으면 개인 작가로 원천징수 ${esc(me.wh)}%)<input name="biz" inputmode="numeric" maxlength="12" value="${esc(m.biz || "")}"></label>
      <div class="mc-2"><label>정산 은행<select name="bank"><option value="">고르기</option>${BANKS.map((b) => `<option${m.bank === b ? " selected" : ""}>${b}</option>`).join("")}</select></label><label>예금주<input name="holder" maxlength="30" value="${esc(m.holder || "")}"></label></div>
      <label>계좌번호 (숫자만)${m.acct ? ` <span class="mc-note">지금 ${esc(m.acct)} · 바꿀 때만 적기</span>` : ""}<input name="acct" inputmode="numeric" maxlength="20" autocomplete="off"></label>
      ${edit ? "" : `<label class="mc-ag"><input type="checkbox" name="agree"><span>팔린 금액의 수수료 ${esc(me.fee)}%를 빼고 매달 한 번 정산받는 것, 직접 만들었거나 판매할 권리가 있는 모델만 올리는 것(권리 문제가 생기면 작가가 책임짐), 정산을 위한 개인정보(이름 · 연락처 · 계좌) 수집 · 이용에 동의합니다.</span></label>`}
      <button class="btn btn--blue" type="submit">${edit ? "저장" : "작가 등록"}</button><p class="mc-msg" data-m role="status"></p></form></div>`;
    const f = root.querySelector("[data-ap]");
    f.addEventListener("submit", async (e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(f)); v.agree = !!(f.agree && f.agree.checked);
      if (!edit && !v.agree) return (f.querySelector("[data-m]").textContent = "안내에 동의해 주세요.");
      const r = await post("/api/mk/apply", v); if (r.ok) return load(); f.querySelector("[data-m]").textContent = r.message || "저장하지 못했어요."; });
  }
  function upForm(m) {
    const cats = (me.cats || []).map((c) => `<optgroup label="${esc(c.ko)}">${(c.subs || []).map((s) => `<option value="${esc(s.k)}"${m && m.cat === s.k ? " selected" : ""}>${esc(c.ko)} · ${esc(s.ko)}</option>`).join("")}</optgroup>`).join("");
    return `<div class="mc-box" id="up"><h3>${m ? "모델 고치기 (고치면 다시 확인을 받아요)" : "모델 올리기"}</h3><form data-up>${m ? `<input type="hidden" name="id" value="${esc(m.id)}">` : ""}
      <label>모델 이름<input name="name" required maxlength="80" value="${esc(m ? m.name : "")}" placeholder="예) 관절이 움직이는 공룡 키링"></label>
      <label>설명 (크기 · 추천 출력 설정 · 조립 방법)<textarea name="desc" rows="5" maxlength="3000">${esc(m ? m.desc : "")}</textarea></label>
      <div class="mc-2"><label>분류<select name="cat"><option value="">고르기</option>${cats}</select></label><label>판매 가격 (원, 100원 단위)<input name="price" type="number" required min="1000" max="1000000" step="100" value="${esc(m ? m.price : "")}"></label></div>
      <label>손님이 할 수 있는 것<select name="lic">${Object.entries(me.lic || {}).map(([k, v]) => `<option value="${esc(k)}"${m && m.lic === k ? " selected" : ""}>${esc(v)}</option>`).join("")}</select></label>
      <label>모델 파일 (STL · 3MF · OBJ · STEP · PLY · ZIP, 5개까지)${m ? ' <span class="mc-note">바꿀 때만</span>' : ""}<input type="file" name="file" multiple accept=".stl,.3mf,.obj,.step,.stp,.ply,.zip,.amf"${m ? "" : " required"}></label>
      <label>사진 (출력물 · 렌더, 4장까지, 첫 장이 대표)${m ? ' <span class="mc-note">바꿀 때만</span>' : ""}<input type="file" name="img" multiple accept="image/jpeg,image/png,image/webp"${m ? "" : " required"}></label>
      ${m ? "" : '<label class="mc-ag"><input type="checkbox" name="own" value="1"><span>직접 만들었거나 판매할 권리가 있는 모델입니다. 남의 캐릭터 · 브랜드 · 다른 사이트에서 받은 모델이 아닙니다.</span></label>'}
      <button class="btn btn--blue" type="submit">${m ? "고쳐서 다시 확인 받기" : "올리고 확인 받기"}</button><p class="mc-msg" data-m role="status"></p></form></div>`;
  }
  function bindUp() {
    const f = root.querySelector("[data-up]"); if (!f) return;
    f.addEventListener("submit", async (e) => { e.preventDefault(); const say = (t) => (f.querySelector("[data-m]").textContent = t);
      if (f.own && !f.own.checked) return say("권리 확인에 체크해 주세요.");
      const fd = new FormData(f); fd.delete("img"); for (const x of [...f.img.files].slice(0, 4)) fd.append("img", await shrink(x));
      const b = f.querySelector("button"); b.disabled = true; say("올리는 중… 파일이 크면 1분 정도 걸려요.");
      const r = await fetch("/api/mk/model", { method: "POST", credentials: "same-origin", body: fd }).then((x) => x.json()).catch(() => ({}));
      b.disabled = false; if (r.ok) { load("올렸어요. 유어팀이 확인하면 판매가 시작돼요."); } else say(r.message || "올리지 못했어요. 다시 시도해 주세요."); });
  }
  function home(msg) {
    const mk = me.mk, ms = me.models || [];
    root.innerHTML = `${msg ? `<p class="mc-msg">${esc(msg)}</p>` : ""}<div class="mc-box"><h3>${esc(mk.name)} 작가님</h3><p class="mc-note">정산 계좌 ${esc(mk.bank)} ${esc(mk.acct)} · ${mk.biz ? "사업자" : `개인 (원천징수 ${esc(me.wh)}%)`} · 수수료 ${esc(me.fee)}% ${mk.status === "off" ? " · <b>판매가 멈춘 계정입니다. 유어팀에 문의해 주세요.</b>" : ""}</p>
      <button class="btn btn--ghost" type="button" data-ed>작가 정보 고치기</button></div>
      <div class="mc-box"><h3>내 모델 ${ms.length}개</h3>${ms.length ? ms.map((x) => `<div class="mc-row">${x.img ? `<img src="${esc(x.img)}" alt="">` : ""}<span><b>${esc(x.name)}</b><br>${won(x.price)} <span class="mc-st">${ST[x.status] || esc(x.status)}</span>${x.rej ? `<br><span class="mc-note">유어팀: ${esc(x.rej)}</span>` : ""}</span>
        ${x.status === "on" ? `<a class="btn btn--ghost" href="/3d-printing/model/mk-${esc(x.id)}/">보기</a><button class="btn btn--ghost" type="button" data-off="${esc(x.id)}">판매 멈추기</button>` : ""}
        ${x.status === "off" ? `<button class="btn btn--ghost" type="button" data-on="${esc(x.id)}">다시 확인 받기</button>` : ""}<button class="btn btn--ghost" type="button" data-fix="${esc(x.id)}">고치기</button></div>`).join("") : '<p class="mc-note">아직 올린 모델이 없어요.</p>'}</div>
      ${mk.status === "off" ? "" : upForm(null)}
      <div class="mc-box"><h3>달별 판매 · 정산</h3>${(me.months || []).length ? `<div style="overflow-x:auto"><table class="mc-t"><thead><tr><th>달</th><th class="n">판매</th><th class="n">환불</th><th class="n">수수료</th><th class="n">원천징수</th><th class="n">받을 돈</th><th>지급</th></tr></thead><tbody>${me.months.map((m) => `<tr><td>${m.month}</td><td class="n">${m.n}건 ${won(m.gross)}</td><td class="n">${m.ref || m.adj ? (m.ref ? `${m.refN}건 −${won(m.ref)}` : "") + (m.adj ? `${m.ref ? "<br>" : ""}지난 지급분 −${won(m.adj)}` : "") : "-"}</td><td class="n">${won(m.fee)}</td><td class="n">${won(m.wh)}</td><td class="n"><b>${won(m.pay)}</b></td><td>${m.paid ? new Date(m.paid).toLocaleDateString("ko-KR") + " 보냄" : "다음 달 초"}</td></tr>`).join("")}</tbody></table></div>` : '<p class="mc-note">아직 판매가 없어요.</p>'}</div>`;
    bindUp();
  }
  root.addEventListener("click", async (e) => {
    const t = e.target.closest("button"); if (!t) return;
    if (t.hasAttribute("data-ed")) return apply(true);
    if (t.dataset.off || t.dataset.on) { const r = await post("/api/mk/model/off", { id: t.dataset.off || t.dataset.on, on: !!t.dataset.on }); return load(r.ok ? (t.dataset.on ? "다시 확인을 요청했어요." : "판매를 멈췄어요.") : "처리하지 못했어요."); }
    if (t.dataset.fix) { const m = me.models.find((x) => x.id === t.dataset.fix); const box = root.querySelector("#up"), html = upForm(m);
      if (box) box.outerHTML = html; else root.insertAdjacentHTML("beforeend", html); bindUp(); root.querySelector("#up").scrollIntoView({ behavior: "smooth" }); }
  });
  async function load(msg) {
    me = await fetch("/api/mk/me", { credentials: "same-origin" }).then((r) => r.json()).catch(() => null);
    if (!me || me.error) { root.innerHTML = '<p class="mc-note">지금은 작가 입점 준비 중입니다. <a href="/contact/">문의</a>로 알려 주세요.</p>'; return; }
    if (!me.user) return login();
    if (!me.mk) return apply(false);
    home(msg);
  }
  load();
})();

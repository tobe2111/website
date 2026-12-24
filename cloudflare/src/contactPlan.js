// 오늘 연락할 고객: 고객 한 명에게 할 말을 카톡 한 통으로 모은다 (모든 매체 한눈에 맨 위).
// 멈춤 · 충전 · 심사 · 전화 건수 · 마진율 · 추적 코드 문구가 화면마다 흩어져, 한 고객에게 여러 번 보내게 되던 것을 막는다.
// 네이버 고객만 본다. 보내는 것은 사람이 한다.
import * as A from "./ads.js";
import { esc, KAKAO_CHAT } from "./util.js";
import { askedLine } from "./adsPages.js";
import { callSpan } from "./gadsPages.js";

const won = (n) => `${Math.round(Number(n) || 0).toLocaleString("ko-KR")}원`;
export const MAX_ASKS = 3;      // 한 번에 부탁이 많으면 답이 오지 않는다. 나머지는 다음 연락에

// 부탁 한 가지: {k 짧은 이름, hot 급한지, text 고객에게 할 말}
export function asksOf(c, { win = null, urgent = null, months = null } = {}) {
  const out = [], u = urgent || {}, stop = win && win.stopped, bal = u.balance, cause = u.stopped && u.stopped.cause;
  const low = bal && !stop, gone = low ? Number(bal.stoppedDays) || 0 : 0;
  if (stop || gone) {
    const why = cause === "balance" || gone ? "광고 충전금(비즈머니)이 거의 남지 않아 멈춘 것으로 보입니다. 충전하시면 다시 나갑니다."
      : cause === "off" ? "켜져 있는 광고가 하나도 없습니다." : "충전금(비즈머니)이 떨어졌거나 광고가 꺼진 것일 수 있습니다.";
    out.push({ k: `광고 ${stop || gone}일째 멈춤`, hot: true, text: `네이버 광고가 ${stop || gone}일째 나가지 않고 있습니다. ${why} 일부러 멈추신 거라면 그렇다고만 알려 주세요.` });
  } else if (low) {
    const d = Math.max(0, Number(bal.daysLeft) || 0);
    out.push({ k: d < 1 ? "충전금 오늘 바닥" : `충전금 ${Math.floor(d)}일 뒤 바닥`, hot: true,
      text: `광고 충전금(비즈머니)이 ${won(bal.bizmoney)} 남아 ${d < 1 ? "오늘 안에" : `${Math.floor(d)}~${Math.floor(d) + 1}일 안에`} 광고가 멈출 수 있습니다. 네이버 광고시스템 오른쪽 위 '비즈머니'에서 충전해 주세요. 이미 충전하셨다면 넘기셔도 됩니다.` });
  }
  if (u.review) out.push({ k: "심사 반려", hot: true, text: "네이버 심사에서 반려되어 나가지 않는 광고가 있습니다. 네이버 광고시스템에서 '반려 사유'를 캡처해 보내 주시면 고치는 방법을 알려 드리겠습니다." });
  const live = c.last_at && Number(c.last_cost) > 0, st = live ? A.trackState(c).key : "";
  if (st === "platform" && months) {
    const o = months.open.find((x) => x.done && !x.saved) || (months.open.some((x) => x.saved) ? null : months.open[0]);
    if (o) out.push({ k: "전화 건수", text: `${callSpan(o)} 전화 · 예약이 모두 몇 건쯤이었나요? 숫자만 알려 주시면 1건에 광고비가 얼마 들었는지 계산해 드립니다. 정확하지 않아도 괜찮습니다.` });
  }
  // 마진율은 매출이 잡혀야 쓸모가 있다. 안 잡히는 고객에게 먼저 묻지 않는다
  if (st === "ok" && Number(c.last_sales) > 0 && !c.margin_confirmed && !c.margin_unknown) out.push({ k: "마진율",
    text: "1만 원어치 팔면 원가 · 배송비 · 수수료를 빼고 얼마쯤 남으시나요? 알려 주시면 매출이 아니라 '실제로 남는 돈' 기준으로 광고를 봐 드립니다." });
  if (st === "install") out.push({ k: "추적 코드", text: "광고를 보고 온 손님이 실제로 주문 · 문의했는지 아직 셀 수 없습니다. 홈페이지를 만든 업체에 이 안내를 보내 주세요: https://ads.ur-team.com/ads/guide/tracking" });
  return out;
}
export function contactText(c, asks, link = "") {
  const list = asks.slice(0, MAX_ASKS), head = `[유어팀 광고 리포트] ${c.name ? `${c.name} 사장님, ` : ""}`;
  return `${head}${list.length > 1 ? `${list.length}가지만 확인 부탁드립니다.\n\n${list.map((a, i) => `${i + 1}) ${a.text}`).join("\n\n")}` : list[0].text}

이 메시지에 답장 주시면 됩니다.${link ? `\n\n리포트 보기: ${link}` : ""}\n\n카카오톡 채팅: ${KAKAO_CHAT}`;
}
export async function contactList(db, clients, now = Date.now()) {
  const [wins, urgent] = await Promise.all([A.costWindows(db).catch(() => new Map()), A.urgentOf(db, now).catch(() => new Map())]);
  const rows = await Promise.all(clients.map(async (c) => {
    const id = String(c.customer_id), plat = c.last_at && Number(c.last_cost) > 0 && A.trackState(c, now).key === "platform";
    const asks = asksOf(c, { win: wins.get(c.customer_id), urgent: urgent.get(id), months: plat ? await A.callMonths(db, id, now).catch(() => null) : null });
    return asks.length ? { c, asks } : null;
  }));
  const hot = (x) => (x.asks.some((a) => a.hot) ? 1 : 0);
  return rows.filter(Boolean).sort((a, b) => hot(b) - hot(a) || (Number(b.c.last_cost) || 0) - (Number(a.c.last_cost) || 0));
}
export function contactPanel(rows, origin, csrf) {
  if (!rows.length) return "";
  const li = ({ c, asks }) => {
    const rest = asks.length - MAX_ASKS;
    return `<li><div><b><a href="/super/ads#c-${esc(c.customer_id)}">${esc(c.name || c.naver_name || c.customer_id)}</a></b>
      <span class="ads-sub2">${asks.slice(0, MAX_ASKS).map((a) => (a.hot ? `<b class="ch-loss">${esc(a.k)}</b>` : esc(a.k))).join(" · ")}${rest > 0 ? ` · 외 ${rest}가지는 다음에` : ""} · 최근 28일 광고비 ${won(c.last_cost)}</span>
      <span class="ads-sub2" data-asked-line="${esc(c.customer_id)}">${esc(askedLine(c).text)}</span></div>
      <button type="button" class="btn btn-ghost btn-xs" style="margin-left:auto" data-asked="${esc(c.customer_id)}" data-csrf="${esc(csrf)}" data-copy="${esc(contactText(c, asks, origin && c.token ? `${origin}/ads/r/${c.token}` : ""))}">카톡 문구 복사</button></li>`;
  };
  return `<section class="panel" id="contact"><h2 class="panel-title">연락할 네이버 고객 <span class="badge badge-muted">${rows.length}곳</span></h2>
    <p class="panel-hint">고객마다 할 말을 한 통으로 모았습니다. 복사해서 카톡으로 보내세요. 급한 곳이 위에 있습니다.</p>
    <ul class="ads-todo">${rows.slice(0, 5).map(li).join("")}</ul>${rows.length > 5 ? `<details class="ads-diag"><summary>${rows.length - 5}곳 더 보기</summary><ul class="ads-todo">${rows.slice(5).map(li).join("")}</ul></details>` : ""}</section>`;
}

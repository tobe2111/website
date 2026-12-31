// 고객 광고 계정 넘겨받기: 고객에게 보낼 안내문과, 받은 뒤 우리가 할 일.
// 비밀번호를 받지 않고 메타의 '파트너' 기능으로 권한만 받는다. 계정과 결제는 고객 것 그대로이고, 고객이 언제든 끊을 수 있다.
import * as D from "./db.js";
import { esc, KAKAO_CHAT } from "./util.js";

export const OUR_BIZ_KEY = "meta_our_business";
// 우리 비즈니스 번호 (비밀이 아님: 고객에게 알려 주는 번호). 광고 계정 번호(act_)를 잘못 넣는 일이 잦아 따로 말해 줌
export function bizId(raw) {
  const v = String(raw || "").trim();
  if (/^act_/i.test(v)) return { error: "광고 계정 번호(act_)가 아니라 우리 회사의 비즈니스 ID 를 넣어 주세요." };
  const id = v.replace(/[\s-]/g, "");
  return /^\d{10,20}$/.test(id) ? { id } : { error: "비즈니스 ID 는 숫자만 있습니다. 메타 비즈니스 설정의 '비즈니스 정보'에서 확인해 주세요." };
}
export async function ourBiz(db) { const v = String((await D.getSetting(db, OUR_BIZ_KEY)) || ""); return /^\d{10,20}$/.test(v) ? v : ""; }
export const saveBiz = (db, id) => D.setSetting(db, OUR_BIZ_KEY, id);

export const inviteText = (id) => `안녕하세요, 유어팀입니다.
메타(페이스북 · 인스타그램) 광고를 분석하고 관리해 드리려면 광고 계정 권한이 필요합니다. 비밀번호는 알려 주지 않으셔도 됩니다.

[하실 일, 컴퓨터에서 약 3분]
1. business.facebook.com/settings 에 들어갑니다.
2. 왼쪽 메뉴에서 사용자 > 파트너 를 누릅니다.
3. [추가] > '파트너에게 자산에 대한 액세스 권한 부여' 를 고릅니다.
4. 비즈니스 ID 칸에 ${id} 를 넣습니다.
5. '광고 계정' 에서 맡기실 계정을 고르고, '캠페인 관리' 와 '성과 보기' 를 켭니다.
6. [자산 할당] 을 누르면 끝입니다.

광고 계정과 결제 카드는 그대로 대표님 것이고, 같은 화면에서 언제든 권한을 끊으실 수 있습니다.
분석만 먼저 받아 보시려면 '성과 보기' 만 켜 주세요.
메뉴 이름이 조금 다르거나 '파트너' 가 보이지 않으면 화면을 찍어 보내 주세요. 함께 해 드리겠습니다.

카카오톡 채팅: ${KAKAO_CHAT}`;

// open: 분석할 '광고 중' 계정이 하나도 없으면 펼쳐 둠
export function inviteBlock({ here, csrf, id, open = false }) {
  const hid = `<input type="hidden" name="_csrf" value="${esc(csrf)}" />`;
  const form = `<form method="post" action="${here}/invite" class="ads-row" style="align-items:flex-end">${hid}<label class="ads-small">우리 회사 비즈니스 ID<br><input type="text" name="biz" inputmode="numeric" value="${esc(id)}" placeholder="숫자만" maxlength="30" autocomplete="off" required style="padding:8px" /></label>
      <button class="btn ${id ? "btn-ghost" : "btn-primary"} btn-sm">${id ? "번호 바꾸기" : "안내문 만들기"}</button></form>
      <p class="ads-small ads-muted">메타 비즈니스 설정(business.facebook.com/settings) → 비즈니스 정보에 있는 번호입니다. 비밀번호가 아니라 고객에게 알려 줘도 되는 번호입니다.</p>`;
  return `<section class="panel" id="meta-invite"><details${open ? " open" : ""}><summary><b>고객 광고 계정 넘겨받기</b> <span class="badge badge-muted">안내문</span></summary>
    <p class="panel-hint" style="margin-top:12px">고객의 비밀번호를 받지 않고 권한만 넘겨받습니다. 아래 안내문을 고객에게 보내세요.</p>
    ${id ? `<h3 class="ads-h3">1. 고객에게 보낼 안내문</h3><p class="ads-small" style="white-space:pre-line;overflow-wrap:anywhere">${esc(inviteText(id))}</p>
      <p><button type="button" class="btn btn-primary btn-sm" data-copy="${esc(inviteText(id))}">안내문 복사</button></p>
      <h3 class="ads-h3">2. 고객이 마쳤다고 하면</h3>
      <ol class="ads-print-next"><li><b>우리 토큰에 그 계정을 연결합니다.</b><span class="ads-sub2">메타 비즈니스 설정 → 사용자 → 시스템 사용자 → 토큰을 만든 사용자를 고르고 [자산 할당]에서 새 광고 계정을 켭니다. 이 단계를 빠뜨리면 계정이 보여도 분석이 되지 않습니다.</span></li>
      <li><b><a href="${here}/discover">볼 수 있는 계정 불러오기</a>를 누릅니다.</b><span class="ads-sub2">목록에 나오면 골라서 추가합니다. 바로 분석을 시작합니다.</span></li></ol>
      <details class="ads-diag"><summary>비즈니스 ID 바꾸기</summary>${form}</details>` : form}
  </details></section>`;
}

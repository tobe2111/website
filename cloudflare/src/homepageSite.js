// 홈페이지 제작 서비스 사이트 — 유어팀이 파는 "홈페이지 제작 · 월 운영" 상품의 판매 페이지.
//
// 왜 엔진 안에 따로 있나:
//   결제(카드 등록 · 매달 자동결제)가 실제로 일어나는 곳이 이 엔진이다. 결제대행사(토스페이먼츠)는
//   "결제가 일어나는 사이트에서 무엇을 파는지"를 심사하는데, 유어팀 회사 사이트(ur-team.com)는
//   마케팅 대행 사이트라 '광고 · 마케팅 업종(입점 불가)'으로 반려됐다. 그래서 마케팅 메뉴 · 문구가
//   한 줄도 없는, 이 상품만의 사이트를 여기에 둔다.
//
// 주소: /service · /service/terms · /service/refund · /service/privacy
//   운영사 콘솔 설정 'service_host' 에 도메인을 넣어 두면, 그 도메인의 첫 화면(/)이 이 사이트가 된다.
//
// ⚠️ 이 화면은 엔진의 app.css 를 쓰지 않는다(public/css/hp.css · public/js/hp.js — 유어팀 사이트와 같은 디자인).
//    app.css 6천 줄과 섞지 않으려는 것이다. 사업자 정보는 아래 BIZ 한 곳에서 고친다.
//    결제대행사 심사 기준: 바닥글 상호 · 사업장 주소는 사업자등록증(및 결제대행사 등록 정보)과 글자까지 같아야 하고,
//    가격은 정해진 금액이어야 하며('견적 문의' 불가), 광고 · 마케팅 서비스를 소개하면 안 된다.
import { esc } from "./util.js";
import { assetUrl } from "./render.js";

export const BIZ = {
  name: "유어팀",
  ceo: "정지원",
  bizNo: "479-09-02930",
  mailOrderNo: "제2025-부산금정-0540호",
  address: "부산광역시 금정구 놀이마당로 26, 1402호",
  phone: "0503-7151-4726",
  email: "jiwon@ur-team.com",
  kakao: "https://pf.kakao.com/_AITdn/chat",
};

const PAGES = {
"privacy": "<section class=\"phero\" style=\"min-height:0\">\n  <div class=\"wrap\">\n    <p class=\"crumb\"><a href=\"/service\">홈</a><span aria-hidden=\"true\">/</span><span>개인정보처리방침</span></p>\n    <h1 class=\"h1\">개인정보처리방침</h1>\n    <p class=\"lead\">시행일: 2026년 11월 19일 · 홈페이지 제작 · 운영 서비스에 적용됩니다.</p>\n  </div>\n</section>\n\n<section class=\"sec sec--tight\">\n  <div class=\"wrap\">\n    <div class=\"prose\" style=\"max-width:760px\">\n      <p>유어팀(이하 '회사')은 「개인정보 보호법」에 따라 이용자의 개인정보를 보호하고, 관련 고충을 빠르게 처리하기 위해 다음과 같이 개인정보처리방침을 둡니다.</p>\n\n      <h2>1. 처리 목적</h2>\n      <ul>\n        <li>제작 상담 신청을 확인하고 회신하기 위해</li>\n        <li>홈페이지 제작 · 운영 계약을 이행하고 관리 화면 계정을 운영하기 위해</li>\n        <li>초기 제작비와 월 이용료를 결제하고, 결제 내역 · 영수증을 관리하기 위해</li>\n      </ul>\n\n      <h2>2. 처리하는 항목</h2>\n      <ul>\n        <li><strong>상담 신청:</strong> 업체명 · 담당자 이름, 연락처, 문의 내용</li>\n        <li><strong>계약 · 관리 화면:</strong> 이름, 이메일, 휴대폰 번호, 비밀번호(복원할 수 없는 방식으로 저장)</li>\n        <li><strong>결제:</strong> 카드사 이름과 가려진 카드번호 일부, 결제 일시 · 금액. 카드번호 전체는 회사가 보관하지 않습니다.</li>\n        <li>서비스 이용 중 접속 기록(IP · 기기 정보)이 자동으로 생길 수 있습니다.</li>\n      </ul>\n\n      <h2>3. 보유 · 이용 기간</h2>\n      <ul>\n        <li>상담 신청: 상담이 끝나면 지체 없이 삭제합니다. 계약으로 이어지면 계약 기간 동안 보관합니다.</li>\n        <li>계약 · 결제 기록: 「전자상거래 등에서의 소비자보호에 관한 법률」에 따라 계약 · 청약철회 및 대금결제 · 재화 공급에 관한 기록은 5년, 소비자 불만 · 분쟁 처리 기록은 3년 보관합니다.</li>\n      </ul>\n\n      <h2>4. 처리 위탁</h2>\n      <div class=\"tbl-wrap\"><table class=\"tbl\"><thead><tr><th>받는 곳</th><th>맡기는 일</th></tr></thead><tbody>\n        <tr><td>토스페이먼츠(주)</td><td>카드 결제 · 자동결제(카드 정보 보관 포함)</td></tr>\n        <tr><td>Cloudflare, Inc.</td><td>홈페이지 · 관리 화면 서버 운영과 데이터 보관</td></tr>\n      </tbody></table></div>\n\n      <h2>5. 제3자 제공</h2>\n      <p>회사는 이용자의 개인정보를 제3자에게 제공하지 않습니다. 법령에 따라 요구되는 경우는 예외입니다.</p>\n\n      <h2>6. 이용자의 권리</h2>\n      <p>이용자는 언제든 자신의 개인정보를 열람 · 정정 · 삭제하거나 처리 정지를 요청할 수 있습니다. 아래 연락처로 요청하시면 지체 없이 처리합니다.</p>\n\n      <h2>7. 안전성 확보 조치</h2>\n      <p>모든 통신은 암호화(HTTPS)하며, 비밀번호는 복원할 수 없는 방식으로 저장합니다. 결제에 쓰는 카드 정보는 결제대행사가 보관하고, 회사는 잠근 결제용 열쇠만 가집니다.</p>\n\n      <h2>8. 개인정보 보호책임자 · 문의</h2>\n      <p>유어팀 · 대표자 정지원(개인정보 보호책임자) · 사업자등록번호 479-09-02930<br>\n        사업장 소재지 부산광역시 금정구 놀이마당로 26, 1402호<br>\n        전화 <a href=\"tel:0503-7151-4726\">0503-7151-4726</a> · 이메일 <a href=\"mailto:jiwon@ur-team.com\">jiwon@ur-team.com</a></p>\n    </div>\n  </div>\n</section>\n",
"landing": "<section class=\"hp-hero\">\n  <div class=\"wrap hp-hero__in\">\n    <div class=\"hp-hero__tx\">\n      <p class=\"crumb\" data-reveal><a href=\"/service\">홈</a><span aria-hidden=\"true\">/</span><span>홈페이지 제작</span></p>\n      <p class=\"eyebrow\" data-reveal>상인회 · 가맹점 모집 · 병원</p>\n      <h1 class=\"h1\" data-reveal style=\"--i:1\">만들고 끝나는 홈페이지가 아니라,<br><span class=\"blue\">문의가 쌓이는</span> 홈페이지</h1>\n      <p class=\"lead\" data-reveal style=\"--i:2\">업종마다 손님이 찾는 것이 다릅니다. 저희는 업종에 맞는 틀 위에 우리 가게 · 우리 병원 · 우리 브랜드의 내용을 얹고, 오픈한 뒤의 운영까지 매달 맡습니다.</p>\n      <div class=\"btns\" data-reveal style=\"--i:3;margin-top:32px\"><a class=\"btn btn--blue btn--lg\" href=\"/service/order\">신청하고 결제하기 <span class=\"arr\">→</span></a><a class=\"btn btn--ghost btn--lg\" href=\"#price\">가격 보기</a></div>\n    </div>\n\n    <!-- 업종을 고르면(또는 몇 초마다 저절로) 창 안의 실제 화면이 그 업종으로 바뀐다 -->\n    <div class=\"hp-stage\" data-hp-stage data-reveal=\"right\" style=\"--i:2\">\n      <div class=\"hp-browser\" aria-hidden=\"true\">\n        <div class=\"hp-browser__bar\"><i></i><i></i><i></i><span class=\"hp-browser__url\" data-hp-url>our-street.kr</span></div>\n        <div class=\"hp-browser__view\">\n          <img class=\"is-on\" data-hp-shot=\"merchant\" src=\"/img/hp/merchant-desk.webp\" alt=\"\" width=\"1280\" height=\"800\" fetchpriority=\"high\">\n          <img data-hp-shot=\"franchise\" src=\"/img/hp/franchise-desk.webp\" alt=\"\" width=\"1280\" height=\"800\" loading=\"lazy\">\n          <img data-hp-shot=\"clinic\" src=\"/img/hp/clinic-desk.webp\" alt=\"\" width=\"1280\" height=\"800\" loading=\"lazy\">\n        </div>\n      </div>\n      <div class=\"hp-phone\" aria-hidden=\"true\">\n        <img class=\"is-on\" data-hp-shot=\"merchant\" src=\"/img/hp/merchant-phone.webp\" alt=\"\" width=\"585\" height=\"1266\">\n        <img data-hp-shot=\"franchise\" src=\"/img/hp/franchise-phone.webp\" alt=\"\" width=\"585\" height=\"1266\" loading=\"lazy\">\n        <img data-hp-shot=\"clinic\" src=\"/img/hp/clinic-phone.webp\" alt=\"\" width=\"585\" height=\"1266\" loading=\"lazy\">\n      </div>\n      <div class=\"hp-toast\" data-hp-toast aria-hidden=\"true\"><i class=\"hp-toast__dot\"></i><div><b data-hp-toast-t>새 회원 가입 신청</b><small data-hp-toast-d>카페 · 방금 전</small></div><span class=\"hp-toast__n\">오늘 <b data-hp-toast-n>3</b>건</span></div>\n      <div class=\"hp-tabs\" role=\"tablist\" aria-label=\"업종별 예시 화면\">\n        <button type=\"button\" role=\"tab\" aria-selected=\"true\" data-hp-tab=\"merchant\" data-url=\"our-street.kr\" data-toast-t=\"새 회원 가입 신청\" data-toast-d=\"카페 · 방금 전\"><span>상인회</span><i class=\"hp-tabs__bar\"></i></button>\n        <button type=\"button\" role=\"tab\" aria-selected=\"false\" data-hp-tab=\"franchise\" data-url=\"our-brand.co.kr\" data-toast-t=\"새 가맹 상담 신청\" data-toast-d=\"서울 · 방금 전\"><span>가맹점 모집</span><i class=\"hp-tabs__bar\"></i></button>\n        <button type=\"button\" role=\"tab\" aria-selected=\"false\" data-hp-tab=\"clinic\" data-url=\"our-clinic.kr\" data-toast-t=\"새 진료 상담 문의\" data-toast-d=\"허리 통증 · 방금 전\"><span>병원</span><i class=\"hp-tabs__bar\"></i></button>\n      </div>\n      <p class=\"hp-stage__note\">실제로 만든 화면입니다. 이름과 내용은 예시입니다.</p>\n    </div>\n  </div>\n</section>\n\n<section class=\"sec sec--tight\">\n  <div class=\"wrap\">\n    <div class=\"nums nums--4\" data-stagger>\n      <div><b><span data-count=\"3\">3</span><small>가지</small></b><span>업종별 틀 (상인회 · 가맹점 모집 · 병원)</span></div>\n      <div><b>PC<small> · </small>폰</b><span>한 번 만들면 두 화면 모두</span></div>\n      <div><b>매주</b><span>내용 전체 자동 백업</span></div>\n      <div><b>언제든</b><span>해지 가능 · 위약금 없음</span></div>\n    </div>\n  </div>\n</section>\n\n<section class=\"sec\" id=\"what\">\n  <div class=\"wrap\">\n    <div class=\"head\">\n      <p class=\"eyebrow\" data-reveal>무엇을 만드나요</p>\n      <h2 class=\"h2\" data-reveal style=\"--i:1\">손님이 그 홈페이지에서<br>하려는 일부터 설계합니다.</h2>\n      <p class=\"lead\" data-reveal style=\"--i:2\">예쁜 화면보다 먼저 정하는 것은 \"들어온 사람이 무엇을 하고 나가야 하나\"입니다. 업종마다 그 답이 다릅니다.</p>\n    </div>\n\n    <div class=\"hp-kind\">\n      <div class=\"hp-kind__media\" data-wipe><img src=\"/img/hp/merchant-desk.webp\" alt=\"상인회 홈페이지 예시 — 가입 점포 검색과 지금 문 연 가게\" loading=\"lazy\" width=\"1280\" height=\"800\">\n        <div class=\"hp-chip hp-chip--open\" aria-hidden=\"true\"><i class=\"hp-chip__live\"></i><span>지금 문 연 가게</span><b><span data-count=\"17\">17</span>곳</b></div></div>\n      <div data-reveal=\"left\">\n        <span class=\"k\">01 · 상인회 · 골목 상권</span>\n        <h3 class=\"h3\">우리 골목 가게를 한 곳에서 찾게</h3>\n        <p>방문객은 \"지금 문 연 곳\"을 찾고, 상인회는 회원 관리와 공지에 손이 많이 갑니다. 둘을 한 홈페이지로 묶습니다.</p>\n        <ul class=\"ticks\">\n          <li>가입 점포 목록 · 지도 · 지금 영업 중 표시</li>\n          <li>공지 · 행사 · 회원 게시판</li>\n          <li>회원 명부 · 회비 장부 · 안건 투표</li>\n          <li>우리 골목 할인 이용권(유어딜) 연결</li>\n        </ul>\n      </div>\n    </div>\n\n    <div class=\"hp-kind hp-kind--flip\">\n      <div class=\"hp-kind__media\" data-wipe><img src=\"/img/hp/franchise-desk.webp\" alt=\"가맹점 모집 랜딩 예시 — 가맹 상담 신청\" loading=\"lazy\" width=\"1280\" height=\"800\">\n        <div class=\"hp-chip hp-chip--open\" aria-hidden=\"true\"><i class=\"hp-chip__live\"></i><span>오늘 들어온 상담 신청</span><b><span data-count=\"12\">12</span>건</b></div></div>\n      <div data-reveal=\"right\">\n        <span class=\"k\">02 · 프랜차이즈 · 가맹점 모집</span>\n        <h3 class=\"h3\">보고 나면 연락처를 남기는 한 장</h3>\n        <p>브랜드 소개부터 창업 비용 · 가맹 절차 · 상담 신청까지 한 화면으로 이어집니다. 들어온 신청은 그대로 상담 장부에 쌓입니다.</p>\n        <ul class=\"ticks\">\n          <li>상담 신청이 바로 쌓이는 관리 화면 · 연락 상태 표시</li>\n          <li>창업 비용 · 가맹 절차 · 매장 안내 페이지</li>\n          <li>신청자 연락처는 정해 둔 기간이 지나면 자동 삭제</li>\n          <li>휴대폰 하단 고정 전화 · 상담 버튼</li>\n        </ul>\n      </div>\n    </div>\n\n    <div class=\"hp-kind\">\n      <div class=\"hp-kind__media\" data-wipe><img src=\"/img/hp/clinic-desk.webp\" alt=\"병원 홈페이지 예시 — 오늘 진료 시간 막대\" loading=\"lazy\" width=\"1280\" height=\"800\">\n        <div class=\"hp-chip hp-chip--hours\" aria-hidden=\"true\"><span><i class=\"hp-chip__live\"></i>지금 진료 중</span><div class=\"hp-chip__track\"><i></i><i></i><b></b></div><small>9시 · · · 18시 30분</small></div></div>\n      <div data-reveal=\"left\">\n        <span class=\"k\">03 · 병원 · 의원</span>\n        <h3 class=\"h3\">\"지금 진료하나요\"에 첫 화면이 답하게</h3>\n        <p>환자가 가장 먼저 묻는 것은 진료 시간과 위치입니다. 첫 화면에 오늘 진료 시간을 띄우고, 진료 과목마다 설명 페이지를 둡니다.</p>\n        <ul class=\"ticks\">\n          <li>오늘 진료 시간 막대 · 점심시간 · 휴진일</li>\n          <li>진료 과목 · 의료진 · 건강 칼럼 페이지</li>\n          <li>영어 · 중국어(번체 · 간체) 페이지</li>\n          <li>휴대폰 하단 전화 · 상담 예약 버튼</li>\n        </ul>\n      </div>\n    </div>\n  </div>\n</section>\n\n<section class=\"sec sec--soft\">\n  <div class=\"wrap hp-edit\">\n    <div>\n      <p class=\"eyebrow\" data-reveal>오픈한 뒤</p>\n      <h2 class=\"h2\" data-reveal style=\"--i:1\">글자 하나 고치려고<br>업체에 전화하지 않아도 됩니다.</h2>\n      <p class=\"lead\" data-reveal style=\"--i:2\">공지 · 영업시간 · 사진은 관리 화면에서 직접 고치면 바로 홈페이지에 반영됩니다. 구조를 바꾸거나 새 페이지가 필요할 때만 유어팀에 맡기시면 됩니다.</p>\n      <ul class=\"ticks\" data-stagger>\n        <li>휴대폰에서도 되는 관리 화면</li>\n        <li>문의 · 상담 신청이 오면 관리 화면에 바로 표시</li>\n        <li>보안 연결(https) · 매주 자동 백업 포함</li>\n      </ul>\n    </div>\n    <!-- 왼쪽 관리 화면에 글자를 치면 오른쪽 홈페이지가 따라 바뀐다 -->\n    <div class=\"hp-demo\" data-hp-demo aria-hidden=\"true\">\n      <div class=\"hp-demo__admin\">\n        <p class=\"hp-demo__t\">관리 화면 · 공지 쓰기</p>\n        <div class=\"hp-demo__field\"><small>제목</small><span data-hp-type></span><i class=\"hp-demo__caret\"></i></div>\n        <div class=\"hp-demo__btn\" data-hp-save>저장</div>\n      </div>\n      <div class=\"hp-demo__arrow\">→</div>\n      <div class=\"hp-demo__site\">\n        <p class=\"hp-demo__t\">홈페이지</p>\n        <div class=\"hp-demo__notice\"><small>공지</small><b data-hp-out>추석 연휴 영업 안내</b></div>\n        <div class=\"hp-demo__line\"></div><div class=\"hp-demo__line hp-demo__line--s\"></div>\n      </div>\n    </div>\n  </div>\n</section>\n\n<section class=\"sec\">\n  <div class=\"wrap\">\n    <div class=\"head\">\n      <p class=\"eyebrow\" data-reveal>진행 순서</p>\n      <h2 class=\"h2\" data-reveal style=\"--i:1\">결제부터 오픈까지,<br>같은 담당자가 끝까지 맡습니다.</h2>\n    </div>\n    <div class=\"steps\" data-stagger>\n      <span class=\"steps__line\" aria-hidden=\"true\"></span>\n      <div class=\"step\"><b>요금제 선택</b><p>아래 요금표에서 업종에 맞는 요금제를 고릅니다. 금액은 표에 적힌 그대로입니다.</p></div>\n      <div class=\"step\"><b>신청 · 결제</b><p>신청서를 쓰고 카드를 등록하면 초기 제작비와 첫 달 이용료가 먼저 결제됩니다.</p></div>\n      <div class=\"step\"><b>자료 전달</b><p>결제가 끝나면 담당자가 연락드려 로고 · 사진 · 소개 문구를 받습니다.</p></div>\n      <div class=\"step\"><b>제작 · 검수</b><p>시안을 보시고 고칠 곳을 말씀하시면 반영해 오픈 준비를 마칩니다.</p></div>\n      <div class=\"step\"><b>오픈</b><p>도메인(주소)을 연결하고 홈페이지를 공개합니다.</p></div>\n      <div class=\"step\"><b>매달 운영</b><p>매달 같은 날 월 이용료가 자동 결제되고, 운영과 수정 요청을 맡습니다.</p></div>\n      <div class=\"step\"><b>언제든 해지</b><p>관리 화면에서 해지하면 다음 결제일부터 결제되지 않습니다.</p></div>\n    </div>\n  </div>\n</section>\n\n<section class=\"sec sec--soft\" id=\"price\">\n  <div class=\"wrap\">\n    <div class=\"head center\">\n      <p class=\"eyebrow\" data-reveal>가격</p>\n      <h2 class=\"h2\" data-reveal style=\"--i:1\">처음 한 번 제작비,<br>그 뒤로는 월 이용료만.</h2>\n      <p class=\"lead\" data-reveal style=\"--i:2\">표시된 금액은 부가세 포함이며, 표에 적힌 금액 외에 따로 받는 비용은 없습니다.</p>\n    </div>\n    <div class=\"hp-price\" data-stagger>\n      <article class=\"hp-plan\">\n        <span class=\"k\">상인회 · 골목 상권</span>\n        <dl><div><dt>초기 제작비</dt><dd><b>990,000</b>원</dd></div><div><dt>월 이용료</dt><dd><b>15,000</b>원</dd></div></dl>\n        <ul class=\"ticks\"><li>점포 목록 · 지도 · 공지 · 행사</li><li>회원 명부 · 회비 · 투표</li><li>관리 화면 · 매주 백업</li></ul>\n        <p style=\"margin-top:20px\"><a class=\"btn btn--blue btn--block\" href=\"/service/order?plan=merchant\">이 요금제로 신청 · 결제 <span class=\"arr\">→</span></a></p>\n      </article>\n      <article class=\"hp-plan hp-plan--pick\">\n        <span class=\"k\">가맹점 모집 랜딩</span>\n        <dl><div><dt>초기 제작비</dt><dd><b>990,000</b>원</dd></div><div><dt>월 이용료</dt><dd><b>15,000</b>원</dd></div></dl>\n        <ul class=\"ticks\"><li>랜딩 한 장 + 매장 안내 · 공지</li><li>상담 신청 장부 · 연락 상태 표시</li><li>관리 화면 · 매주 백업</li></ul>\n        <p style=\"margin-top:20px\"><a class=\"btn btn--blue btn--block\" href=\"/service/order?plan=franchise\">이 요금제로 신청 · 결제 <span class=\"arr\">→</span></a></p>\n      </article>\n      <article class=\"hp-plan\">\n        <span class=\"k\">병원 · 의원</span>\n        <dl><div><dt>초기 제작비</dt><dd><b>990,000</b>원</dd></div><div><dt>월 이용료</dt><dd><b>15,000</b>원</dd></div></dl>\n        <ul class=\"ticks\"><li>진료 과목 · 의료진 · 칼럼 페이지</li><li>오늘 진료 시간 · 오시는 길</li><li>영어 · 중국어 페이지</li></ul>\n        <p style=\"margin-top:20px\"><a class=\"btn btn--blue btn--block\" href=\"/service/order?plan=clinic\">이 요금제로 신청 · 결제 <span class=\"arr\">→</span></a></p>\n      </article>\n    </div>\n    <ol class=\"hp-months\" data-reveal aria-label=\"결제 흐름 예시\">\n      <li><b>카드 등록</b><small>제작비 + 1개월</small></li>\n      <li><b>2개월</b><small>자동 결제</small></li>\n      <li><b>3개월</b><small>자동 결제</small></li>\n      <li><b>4개월</b><small>자동 결제</small></li>\n      <li><b>5개월</b><small>자동 결제</small></li>\n      <li class=\"hp-months__end\"><b>해지하면</b><small>다음 달부터 멈춤</small></li>\n    </ol>\n    <div class=\"hp-pay\" data-reveal>\n      <b>결제 방법</b>\n      <p><strong>먼저 결제한 뒤 제작을 시작합니다.</strong> 신청할 때 카드를 등록하면 초기 제작비와 첫 달 이용료가 한 번에 결제되고, 그 뒤로는 <strong>매달 같은 날</strong> 등록한 카드에서 월 이용료가 자동 결제됩니다(토스페이먼츠).\n        해지는 관리 화면에서 언제든 할 수 있으며, 이미 결제한 기간이 끝날 때까지 이용하실 수 있습니다.\n        환불 기준은 <a href=\"/service/refund\">환불 정책</a>에 있습니다.</p>\n    </div>\n  </div>\n</section>\n\n<section class=\"sec\" id=\"faq\">\n  <div class=\"wrap faq\">\n    <div class=\"head\"><p class=\"eyebrow\" data-reveal>FAQ</p><h2 class=\"h2\" data-reveal style=\"--i:1\">자주 묻는 질문</h2></div>\n    <div class=\"acc\" data-reveal>\n      <details open><summary><span class=\"l\">Q1</span>제작비 말고 매달 내는 돈은 무엇인가요?</summary><div class=\"acc__body\"><p>홈페이지가 계속 떠 있게 하는 서버 · 보안 연결 · 매주 백업과 관리 화면, 그리고 운영 중 수정 요청을 맡는 비용입니다. 월 이용료 외에 서버비나 관리비를 따로 받지 않습니다. 도메인(주소) 구입비는 고객사 명의로 직접 내시는 것을 권합니다 — 그래야 나중에 다른 곳으로 옮기실 때도 주소가 고객사 것으로 남습니다.</p></div></details>\n      <details><summary><span class=\"l\">Q2</span>얼마나 걸리나요?</summary><div class=\"acc__body\"><p>자료(로고 · 사진 · 소개 문구)가 준비된 날부터 셈합니다. 업종별 틀 위에 내용을 얹는 방식이라 처음부터 새로 그리는 것보다 빠릅니다. 정확한 일정은 페이지 수와 외국어 여부에 따라 달라서, 상담 때 일정표로 먼저 보여 드립니다.</p></div></details>\n      <details><summary><span class=\"l\">Q3</span>해지하면 어떻게 되나요?</summary><div class=\"acc__body\"><p>관리 화면에서 해지를 누르면 다음 결제일부터 결제되지 않고, 이미 결제한 기간이 끝날 때까지는 그대로 쓰실 수 있습니다. 해지 예약은 그 전에 언제든 취소할 수 있습니다. 위약금은 없습니다.</p></div></details>\n      <details><summary><span class=\"l\">Q4</span>카드 결제가 실패하면 홈페이지가 바로 닫히나요?</summary><div class=\"acc__body\"><p>아니요. 실패하면 관리 화면에 알림이 뜨고 3일 간격으로 세 번까지 다시 시도합니다. 그 사이 다른 카드로 바꾸시면 바로 다시 결제됩니다. 세 번 모두 실패하면 자동결제가 멈추고, 그다음은 담당자가 연락드려 함께 정합니다.</p></div></details>\n      <details><summary><span class=\"l\">Q5</span>지금 쓰는 홈페이지가 있는데 옮길 수 있나요?</summary><div class=\"acc__body\"><p>네. 지금 홈페이지의 글 · 사진 · 공지를 옮겨 드리고, 예전 주소로 들어온 방문자는 새 주소로 자동으로 이어지게 합니다. 검색에 이미 노출된 주소가 끊기지 않게 하는 작업까지 포함합니다.</p></div></details>\n    </div>\n  </div>\n</section>\n\n<section class=\"cta\">\n  <div class=\"wrap\">\n    <h2 class=\"h2\" data-reveal>우리 업종에 맞는 홈페이지,<br>무엇부터 정할지 함께 보시죠.</h2>\n    <p class=\"lead\" data-reveal style=\"--i:1\">요금은 위 표에 적힌 그대로입니다. 결제가 끝나면 바로 제작을 시작합니다.</p>\n    <div class=\"btns\" data-reveal style=\"--i:2\">\n      <a class=\"btn btn--blue btn--lg\" href=\"/service/order\">신청하고 결제하기 <span class=\"arr\">→</span></a>\n      <a class=\"btn btn--ghost btn--lg\" href=\"https://pf.kakao.com/_AITdn/chat\" target=\"_blank\" rel=\"noopener\">카카오톡으로 문의</a>\n    </div>\n  </div>\n</section>\n",
"terms": "<section class=\"phero\" style=\"min-height:0\">\n  <div class=\"wrap\">\n    <p class=\"crumb\"><a href=\"/service\">홈</a><span aria-hidden=\"true\">/</span><span>이용약관</span></p>\n    <h1 class=\"h1\">이용약관</h1>\n    <p class=\"lead\">시행일: 2026년 11월 19일</p>\n  </div>\n</section>\n\n<section class=\"sec sec--tight\">\n  <div class=\"wrap\">\n    <div class=\"prose\" style=\"max-width:760px\">\n      <p>이 약관은 유어팀(이하 '회사')이 제공하는 홈페이지 제작 · 운영 서비스(이하 '서비스')의 이용 조건과 절차, 회사와 이용자의 권리 · 의무를 정합니다.</p>\n\n      <h2>제1조 (서비스 내용)</h2>\n      <p>회사는 이용자의 업종에 맞는 홈페이지를 만들고(이하 '제작'), 오픈한 뒤 홈페이지가 계속 운영되도록 서버 · 보안 연결 · 백업 · 관리 화면과 수정 요청 대응을 제공합니다(이하 '운영'). 제공 범위는 요금표에 적힌 업종별 구성에 따릅니다.</p>\n\n      <h2>제2조 (요금)</h2>\n      <ul>\n        <li><strong>초기 제작비:</strong> 제작에 대해 한 번 받는 금액입니다.</li>\n        <li><strong>월 이용료:</strong> 운영에 대해 매달 받는 금액입니다.</li>\n        <li>금액은 <a href=\"/service#price\">홈페이지 제작 페이지</a>의 요금표에 적힌 정해진 금액이며, 부가가치세를 포함합니다. 요금표 외의 추가 비용은 받지 않습니다.</li>\n      </ul>\n\n      <h2>제3조 (결제 방법 · 자동결제)</h2>\n      <ul>\n        <li>이용자가 관리 화면에서 카드를 등록하면 그 즉시 초기 제작비(남아 있는 경우)와 첫 달 월 이용료가 결제됩니다.</li>\n        <li>그 뒤로는 <strong>매달 카드를 등록한 날과 같은 날</strong>(그 날짜가 없는 달은 말일) 월 이용료가 등록한 카드에서 자동으로 결제됩니다.</li>\n        <li>결제는 토스페이먼츠(주)가 대행하며, 회사는 카드번호를 보관하지 않습니다.</li>\n        <li>결제가 실패하면 3일 간격으로 최대 3회 다시 시도하고, 모두 실패하면 자동결제가 중단됩니다. 이 경우 회사는 이용자에게 연락해 계속 이용할지를 함께 정합니다.</li>\n      </ul>\n\n      <h2>제4조 (해지)</h2>\n      <ul>\n        <li>이용자는 관리 화면에서 <strong>언제든 해지</strong>할 수 있으며, 위약금은 없습니다.</li>\n        <li>해지하면 다음 결제일부터 결제되지 않고, 이미 결제한 기간이 끝날 때까지 서비스를 이용할 수 있습니다.</li>\n        <li>해지 예약은 다음 결제일 전까지 언제든 취소할 수 있습니다.</li>\n      </ul>\n\n      <h2>제5조 (요금 변경)</h2>\n      <p>회사가 월 이용료를 바꾸는 경우 적용일 30일 전까지 이용자에게 알리며, 이용자는 그 전에 해지할 수 있습니다.</p>\n\n      <h2 id=\"refund\">제6조 (환불)</h2>\n      <p>자세한 기준과 절차는 <a href=\"/service/refund\">환불 정책</a>에 있습니다.</p>\n      <ul>\n        <li><strong>월 이용료:</strong> 결제일로부터 7일 이내이고 그 기간에 서비스를 이용하지 않은 경우 전액 환불합니다. 이용이 시작된 기간의 월 이용료는 일할 계산하여 환불하지 않습니다.</li>\n        <li><strong>초기 제작비:</strong> 제작에 착수하기 전에는 전액 환불합니다. 착수한 뒤에는 끝난 단계에 따라 기획 · 구성안 확정 뒤 70%, 디자인 시안 확정 뒤 30%를 환불하며, 홈페이지를 공개한 뒤에는 환불하지 않습니다.</li>\n        <li>환불은 아래 연락처로 요청하며, 회사는 요청을 받은 날부터 영업일 기준 3일 이내에 결제를 취소하거나 환불합니다. 카드 취소 금액이 실제로 반영되는 시점은 카드사에 따라 다를 수 있습니다.</li>\n      </ul>\n\n      <h2>제7조 (콘텐츠와 도메인)</h2>\n      <p>이용자가 제공한 글 · 사진 · 로고의 권리는 이용자에게 있으며, 이용자는 그 자료를 쓸 권리를 가지고 있어야 합니다. 도메인(주소)은 이용자 명의로 등록하는 것을 원칙으로 합니다. 해지할 때 이용자가 요청하면 홈페이지의 글 · 사진을 내려받을 수 있게 드립니다.</p>\n\n      <h2>제8조 (책임의 한계)</h2>\n      <p>회사는 천재지변, 이용자의 귀책, 회사가 통제할 수 없는 외부 서비스(통신사 · 결제대행사 · 지도 등)의 장애로 인한 손해에 대해서는 책임을 지지 않습니다.</p>\n\n      <h2>제9조 (문의)</h2>\n      <p>상호 유어팀 · 대표자 정지원 · 사업자등록번호 479-09-02930 · 통신판매업 신고번호 제2025-부산금정-0540호<br>\n        사업장 소재지 부산광역시 금정구 놀이마당로 26, 1402호<br>\n        전화 <a href=\"tel:0503-7151-4726\">0503-7151-4726</a> · 이메일 <a href=\"mailto:jiwon@ur-team.com\">jiwon@ur-team.com</a></p>\n    </div>\n  </div>\n</section>\n",
"refund": "<section class=\"phero\" style=\"min-height:0\">\n  <div class=\"wrap\">\n    <p class=\"crumb\"><a href=\"/service\">홈</a><span aria-hidden=\"true\">/</span><span>환불 정책</span></p>\n    <h1 class=\"h1\">환불 정책</h1>\n    <p class=\"lead\">시행일: 2026년 11월 19일 · 홈페이지 제작 · 운영 서비스에 적용됩니다.</p>\n  </div>\n</section>\n\n<section class=\"sec sec--tight\">\n  <div class=\"wrap\">\n    <div class=\"prose\" style=\"max-width:760px\">\n      <p>유어팀(이하 '회사')의 홈페이지 제작 · 운영 서비스는 <strong>초기 제작비(한 번)</strong>와 <strong>월 이용료(매달 카드 자동결제)</strong>로 이루어집니다. 두 요금은 성격이 달라 환불 기준도 따로 정합니다. 이 정책은 <a href=\"/service/terms\">이용약관</a> 제6조를 자세히 풀어 쓴 것입니다.</p>\n\n      <h2>한눈에 보기</h2>\n      <div class=\"tbl-wrap\">\n        <table class=\"tbl\">\n          <thead><tr><th>상황</th><th>환불</th></tr></thead>\n          <tbody>\n            <tr><td>월 이용료 결제 후 7일 이내 · 그 기간 이용하지 않음</td><td><strong>전액</strong></td></tr>\n            <tr><td>월 이용료 결제 후 이용을 시작함</td><td>그 달은 환불 없음 · 해지하면 다음 달부터 결제 안 됨</td></tr>\n            <tr><td>제작 착수 전 계약 취소</td><td><strong>전액</strong></td></tr>\n            <tr><td>기획 · 구성안 확정 뒤 취소</td><td>제작비의 70%</td></tr>\n            <tr><td>디자인 시안 확정 뒤 취소</td><td>제작비의 30%</td></tr>\n            <tr><td>홈페이지 오픈(공개) 뒤</td><td>제작비 환불 없음</td></tr>\n            <tr><td>회사 사정으로 제작 · 운영을 못 하게 된 경우</td><td><strong>전액</strong>(이용하지 못한 기간만큼)</td></tr>\n          </tbody>\n        </table>\n      </div>\n\n      <h2>1. 월 이용료</h2>\n      <ul>\n        <li>결제일로부터 <strong>7일 이내</strong>이고 그 기간에 서비스를 이용하지 않았다면 전액 환불합니다.</li>\n        <li>이용이 시작된 기간의 월 이용료는 일할 계산하여 돌려드리지 않습니다. 대신 <strong>언제든 해지</strong>할 수 있고, 해지하면 다음 결제일부터 결제되지 않습니다.</li>\n        <li>해지해도 이미 결제한 기간이 끝날 때까지 홈페이지는 그대로 열려 있습니다.</li>\n        <li>여러 달 결제가 실패한 뒤 밀린 금액을 한 번에 결제한 경우에도 같은 기준을 적용합니다.</li>\n      </ul>\n\n      <h2>2. 초기 제작비</h2>\n      <p>제작은 단계마다 실제 작업이 들어가므로, 취소한 시점까지 끝난 단계만큼을 빼고 돌려드립니다. 각 단계가 끝나면 고객께 확인을 받고 다음 단계로 넘어갑니다.</p>\n      <ol>\n        <li><strong>착수 전</strong> — 계약 후 아직 작업을 시작하지 않음: 전액 환불</li>\n        <li><strong>기획 · 구성안 확정</strong> — 페이지 구성과 들어갈 내용을 함께 정함: 제작비의 70% 환불</li>\n        <li><strong>디자인 시안 확정</strong> — 화면 시안을 보시고 확정함: 제작비의 30% 환불</li>\n        <li><strong>오픈</strong> — 홈페이지가 공개됨: 환불 없음</li>\n      </ol>\n\n      <h2>3. 환불하지 않는 경우</h2>\n      <ul>\n        <li>홈페이지 오픈 뒤의 초기 제작비</li>\n        <li>이용이 시작된 달의 월 이용료</li>\n        <li>이용자가 직접 구입한 도메인(주소) · 유료 글꼴 · 사진 등 외부 구입비</li>\n        <li>이용자가 약관을 어겨 서비스가 중지된 경우의 남은 기간</li>\n      </ul>\n\n      <h2>4. 환불 신청 방법</h2>\n      <ol>\n        <li>아래 연락처로 업체명 · 결제일 · 환불 사유를 알려 주세요.</li>\n        <li>회사는 신청을 받은 날부터 <strong>영업일 기준 3일 이내</strong>에 환불 금액을 안내하고 결제를 취소합니다.</li>\n        <li>카드 결제 취소가 카드 명세서에 반영되기까지는 카드사에 따라 영업일 기준 3~7일이 걸릴 수 있습니다.</li>\n      </ol>\n\n      <h2>5. 해지 방법</h2>\n      <p>관리 화면 → <strong>이용료 결제</strong> → <strong>해지 신청</strong>을 누르면 됩니다. 해지 예약은 다음 결제일 전까지 언제든 취소할 수 있습니다. 관리 화면에 들어가기 어려우시면 아래 연락처로 말씀해 주셔도 됩니다.</p>\n\n      <h2>6. 문의</h2>\n      <p>상호 유어팀 · 대표자 정지원 · 사업자등록번호 479-09-02930 · 통신판매업 신고번호 제2025-부산금정-0540호<br>\n        사업장 소재지 부산광역시 금정구 놀이마당로 26, 1402호<br>\n        전화 <a href=\"tel:0503-7151-4726\">0503-7151-4726</a> · 이메일 <a href=\"mailto:jiwon@ur-team.com\">jiwon@ur-team.com</a> · <a href=\"https://pf.kakao.com/_AITdn/chat\" target=\"_blank\" rel=\"noopener\">카카오톡 상담</a></p>\n    </div>\n  </div>\n</section>\n"
};

const META = {
  landing: { title: "홈페이지 제작 · 상인회 · 가맹점 모집 · 병원 | 유어팀", desc: "상인회 홈페이지, 가맹점 모집 랜딩, 병원 홈페이지를 만들고 매달 운영까지 맡습니다. 초기 제작비 한 번, 월 이용료는 카드 자동결제. 언제든 해지할 수 있습니다." },
  terms: { title: "이용약관 | 유어팀 홈페이지", desc: "유어팀 홈페이지 제작 · 운영 서비스 이용약관 — 요금 · 자동결제 · 해지 · 환불." },
  refund: { title: "환불 정책 | 유어팀 홈페이지", desc: "유어팀 홈페이지 제작 · 운영 서비스의 환불 기준과 절차." },
  order: { title: "신청 · 결제 | 유어팀 홈페이지", desc: "요금제를 고르고 신청서를 쓰면 바로 카드 등록 · 결제로 이어집니다. 결제 뒤 제작을 시작합니다." },
  privacy: { title: "개인정보처리방침 | 유어팀 홈페이지", desc: "유어팀 홈페이지 제작 · 운영 서비스의 개인정보처리방침." },
};

function shell(key, body, origin) {
  const m = META[key];
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(m.title)}</title>
<meta name="description" content="${esc(m.desc)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="유어팀 홈페이지">
<meta property="og:title" content="${esc(m.title)}">
<meta property="og:description" content="${esc(m.desc)}">
<meta property="og:image" content="${esc(origin)}/img/hp/franchise-desk.webp">
<meta name="theme-color" content="#ffffff">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<link rel="stylesheet" href="${assetUrl("/css/hp.css")}">
<script defer src="${assetUrl("/js/hp.js")}"></script>
${CHAT_TAG()}
</head>
<body>
<a class="skip" href="#main">본문으로 건너뛰기</a>
<header class="hd" data-hd>
  <div class="hd__in">
    <a class="logo" href="/service" aria-label="유어팀 홈페이지 첫 화면" style="font-size:20px;font-weight:700;letter-spacing:-.03em;white-space:nowrap">유어팀<span style="font-weight:500;color:var(--muted);margin-left:6px">홈페이지</span></a>
    <nav class="nav" aria-label="주 메뉴">
      <a href="/service#what">만드는 홈페이지</a>
      <a href="/service#price">가격</a>
      <a href="/service#faq">자주 묻는 질문</a>
      <a href="/service/refund">환불 정책</a>
      <a href="/login">고객 로그인</a>
    </nav>
    <a class="btn btn--blue hd__cta" href="/service/order">신청 · 결제</a>
    <button class="burger" style="margin-left:auto" type="button" aria-label="메뉴 열기" aria-expanded="false" aria-controls="mnav" data-burger><span></span><span></span></button>
  </div>
  <div class="mnav" id="mnav" hidden>
    <a href="/service#what">만드는 홈페이지</a>
    <a href="/service#price">가격</a>
    <a href="/service#faq">자주 묻는 질문</a>
    <a href="/service/refund">환불 정책</a>
    <a href="/login">고객 로그인</a>
    <a class="btn btn--blue" href="/service/order">신청 · 결제</a>
  </div>
</header>
<main id="main">
${body}
</main>
<aside class="float" aria-label="빠른 상담">
  <a class="float__btn float__btn--kakao" href="${esc(BIZ.kakao)}" target="_blank" rel="noopener" aria-label="카카오톡 상담"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3C6.5 3 2 6.6 2 11c0 2.8 1.9 5.3 4.7 6.7l-1 3.7c-.1.4.3.7.6.5l4.4-2.9c.4 0 .9.1 1.3.1 5.5 0 10-3.6 10-8S17.5 3 12 3z"/></svg><span>카톡 상담</span></a>
  <a class="float__btn float__btn--call" href="tel:${esc(BIZ.phone)}" aria-label="전화 상담 ${esc(BIZ.phone)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 10.8a15.5 15.5 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1l-2.3 2.2z"/></svg><span>전화 상담</span></a>
</aside>
<footer class="ft">
  <div class="wrap ft__in">
    <div class="ft__brand">
      <a class="logo" href="/service" style="font-size:22px;font-weight:700;color:#fff">유어팀<span style="font-weight:500;opacity:.7;margin-left:6px">홈페이지</span></a>
      <p>상인회 · 가맹점 모집 · 병원 홈페이지 제작과 운영</p>
    </div>
    <nav class="ft__nav" aria-label="바닥 메뉴">
      <div><b>서비스</b><a href="/service#what">만드는 홈페이지</a><a href="/service#price">가격</a><a href="/service#faq">자주 묻는 질문</a></div>
      <div><b>고객</b><a href="/login">고객 로그인</a><a href="/service/order">신청 · 결제</a><a href="/apply?kind=franchise">제작 상담 신청</a></div>
      <div><b>정책</b><a href="/service/terms">이용약관</a><a href="/service/refund">환불 정책</a><a href="/service/privacy">개인정보처리방침</a></div>
    </nav>
    <address class="ft__info">
      <b>상호 ${esc(BIZ.name)}</b>
      <span>대표자 ${esc(BIZ.ceo)}</span><span>사업자등록번호 ${esc(BIZ.bizNo)}</span><span>통신판매업 신고번호 ${esc(BIZ.mailOrderNo)}</span>
      <span>사업장 소재지 ${esc(BIZ.address)}</span>
      <span>대표번호 <a href="tel:${esc(BIZ.phone)}">${esc(BIZ.phone)}</a></span>
      <span>이메일 <a href="mailto:${esc(BIZ.email)}">${esc(BIZ.email)}</a></span>
    </address>
    <p class="ft__copy"><a href="/service/terms">이용약관</a> · <a href="/service/refund">환불 정책</a> · <a href="/service/privacy"><strong>개인정보처리방침</strong></a> · © ${new Date().getUTCFullYear()} ${esc(BIZ.name)}. All rights reserved.</p>
  </div>
</footer>
</body>
</html>`;
}

// 상담 챗봇 — 오른쪽 아래 대화창 (chat.js · public/js/chat.js). 끄고 켜는 건 운영사 콘솔 /super/chat
export const CHAT_TAG = () => `<script defer src="${assetUrl("/js/chat.js")}" data-css="${assetUrl("/css/chat.css")}"></script>`;

// 챗봇이 '알고 있는 것' — 판매 페이지 본문 + 환불 정책을 글자만 뽑는다.
// 따로 적어 두면 화면과 챗봇 답이 어긋난다. 화면을 고치면 챗봇도 같이 바뀌게 같은 원본을 쓴다.
const plain = (h) => String(h)
  .replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ")
  .replace(/<!--[\s\S]*?-->/g, " ")
  .replace(/<\/(p|h\d|li|div|tr|summary|section|dt|dd)>|<br\s*\/?>/gi, "\n")
  .replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
  .replace(/[ \t]+/g, " ").replace(/\n\s*/g, "\n").replace(/\n{2,}/g, "\n").trim();
let _kb = "";
export function serviceKnowledge() {
  if (!_kb) _kb = `${plain(PAGES.landing)}\n\n## 환불 정책 (/service/refund)\n${plain(PAGES.refund)}`;
  return _kb;
}

const page = (key) => async (ctx) => new Response(shell(key, PAGES[key], ctx.url.origin), {
  headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300" },
});
export const serviceLanding = page("landing");
export const serviceTerms = page("terms");
export const serviceRefund = page("refund");
export const servicePrivacy = page("privacy");

// ── 신청 · 결제 (선불) ──
// 결제대행사 정책: 후불(만든 뒤 청구)은 입점 불가 — **먼저 결제하고 그 뒤에 제작**해야 한다.
// 그래서 누구나 요금제를 고르고 신청서를 쓰면 곧바로 카드 등록 · 결제 화면(관리 화면의 이용료 결제)으로 간다.
// 금액은 요금표와 같아야 한다 — 여기 한 곳에서 정하고, 요금표 숫자와 어긋나면 시험이 잡는다.
export const PRICE = { setup: 990000, monthly: 15000 };
export const ORDER_PLANS = {
  merchant: { label: "상인회 · 골목 상권", kind: "merchant", preset: "franchise" },
  franchise: { label: "가맹점 모집 랜딩", kind: "franchise", preset: "franchise" },
  clinic: { label: "병원 · 의원", kind: "franchise", preset: "clinic" },
};
const won = (n) => n.toLocaleString("ko-KR") + "원";

export async function serviceOrderForm(ctx) {
  const { query, csrf, env } = ctx;
  const pick = ORDER_PLANS[query.get("plan")] ? query.get("plan") : "merchant";
  const msg = query.get("msg");
  const { turnstileWidget, turnstileScript } = await import("./turnstile.js");
  const body = `<section class="phero" style="min-height:0">
  <div class="wrap">
    <p class="crumb"><a href="/service">홈</a><span aria-hidden="true">/</span><span>신청 · 결제</span></p>
    <h1 class="h1">신청하고 결제하기</h1>
    <p class="lead">요금제를 고르고 신청서를 쓰면 바로 카드 등록 · 결제 화면으로 이어집니다. 결제가 끝나면 담당자가 연락드려 제작을 시작합니다.</p>
  </div>
</section>
<section class="sec sec--tight">
  <div class="wrap wrap--narrow">
    ${msg ? `<p class="hp-pay" style="margin:0 0 24px;border-left-color:${query.get("err") ? "#c62828" : "var(--accent)"}" role="alert"><b>${esc(msg)}</b></p>` : ""}
    <form class="form" method="post" action="/service/order">
      <input type="hidden" name="_csrf" value="${esc(csrf || "")}">
      <p class="fstep"><i>1</i>요금제를 골라 주세요</p>
      <fieldset class="chips">
        <legend>업종 <small>요금은 세 가지 모두 같습니다</small></legend>
        ${Object.entries(ORDER_PLANS).map(([k, v]) => `<label><input type="radio" name="plan" value="${k}"${k === pick ? " checked" : ""} required><span>${esc(v.label)}</span></label>`).join("")}
      </fieldset>
      <div class="hp-pay" style="margin:8px 0 28px">
        <b>결제 금액</b>
        <p>지금 결제: <strong>${won(PRICE.setup + PRICE.monthly)}</strong> (초기 제작비 ${won(PRICE.setup)} + 첫 달 이용료 ${won(PRICE.monthly)})<br>
          다음 달부터: 매달 같은 날 <strong>${won(PRICE.monthly)}</strong> 자동 결제 · 언제든 해지 가능<br>
          부가세 포함 금액이며, 다음 화면에서 카드를 등록하면 결제됩니다.</p>
      </div>
      <p class="fstep"><i>2</i>신청하시는 분</p>
      <label>업체명<input type="text" name="name" maxlength="100" required autocomplete="organization" placeholder="예: ○○상인회, ○○치킨, ○○의원"></label>
      <label>담당자 이름<input type="text" name="admin_name" maxlength="60" required autocomplete="name"></label>
      <label>휴대폰 번호<input type="tel" name="phone" maxlength="20" required autocomplete="tel" inputmode="tel" placeholder="010-0000-0000"></label>
      <p class="fstep"><i>3</i>관리 화면 로그인 정보</p>
      <label>이메일<input type="email" name="email" maxlength="120" required autocomplete="email"></label>
      <label>비밀번호 <small>(8자 이상)</small><input type="password" name="password" minlength="8" maxlength="200" required autocomplete="new-password"></label>
      <label class="agree"><input type="checkbox" name="agree" value="1" required>
        <span><a href="/service/terms" target="_blank">이용약관</a> · <a href="/service/refund" target="_blank">환불 정책</a> · <a href="/service/privacy" target="_blank">개인정보처리방침</a>에 동의합니다. <b aria-hidden="true">*</b></span></label>
      ${turnstileWidget(env)}
      <button class="btn btn--blue btn--lg btn--block" type="submit">다음: 카드 등록 · ${won(PRICE.setup + PRICE.monthly)} 결제 <span class="arr">→</span></button>
      <p class="hp-stage__note" style="position:static;margin-top:12px">이미 신청하셨나요? <a href="/login" style="text-decoration:underline">로그인</a>하면 결제 화면으로 이어집니다.</p>
    </form>
  </div>
</section>${turnstileScript(env)}`;
  return new Response(shell("order", body, ctx.url.origin), { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" } });
}

// 운영사가 정한 도메인으로 들어오면 첫 화면(/)을 이 사이트로 — 그 도메인에서 엔진의 다른 첫 화면(상인회 플랫폼)이 보이면
// 심사하는 사람이 "무엇을 파는 사이트인지" 헷갈린다.
export function serviceHostPath(host, configured, pathname) {
  const h = String(host || "").toLowerCase().replace(/^www\./, "");
  const c = String(configured || "").toLowerCase().trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "").replace(/^www\./, "");
  if (!c || h !== c) return null;
  if (pathname === "/" || pathname === "") return "/service";
  if (pathname === "/terms") return "/service/terms";
  if (pathname === "/refund") return "/service/refund";
  if (pathname === "/privacy") return "/service/privacy";
  if (pathname === "/order") return "/service/order";
  return null;
}

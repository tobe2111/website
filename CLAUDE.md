# 이 저장소에서 일할 때

## 사용자에게 말할 때 — 무조건 한글로 (가장 먼저 지킬 것)

**사용자에게 보내는 모든 답변은 처음부터 끝까지 한국어로 씁니다.** 예외가 없습니다.
작업 보고, 진행 상황, 오류 설명, 알림(자동 검사 · PR 소식)에 대한 짧은 답, 화면 안내까지 전부입니다.

- 사용자는 개발자가 아닙니다. 쉽고 자세하게, 전문 용어는 풀어서 씁니다.
- 화면에 영어로 적힌 버튼 이름(예: "Save and Deploy")은 그대로 적되, 설명 문장은 한국어로 씁니다.
- 영어로 쓴 답을 내보냈다면 다음 답에서 사과하고 한국어로 다시 씁니다.
  이 저장소에서 영어 답변이 여러 번 나가 사용자가 거듭 지적한 일이 있었습니다.

## GEO 의 뜻 (사용자 정의, 2026-12-30)

**GEO = 챗GPT 하나가 아니라 모든 AI 검색**(챗GPT · 구글 AI · 제미나이 · 클로드 · 그록 · 퍼플렉시티 · 코파일럿 · 메타 AI 등)에 잘 나오고, **그 손님이 문의까지 이어지게** 하는 일입니다.
"앞으로 GEO는 모든 AI들 검색을 얘기하는거야. 문의로 이어지게끔. 개선하면서 SEO도 같이 계속 개선해줘." 순서와 재는 법은 `ur-team-site/docs/SEO-GEO-매일-개선.md`.

## 프로젝트 한 줄

한 엔진(Cloudflare Workers + D1 + R2, 외부 의존성 0개) 위에서 **세 개의 제품**이 갈립니다.
조직마다 `associations.kind` 하나로 화면이 바뀝니다 — 정의는 `cloudflare/src/kinds.js` 한 곳에 있습니다.

| kind | 제품 | 제품 소개 |
| --- | --- | --- |
| `merchant` | 상인회 홈페이지 (멀티테넌트) | `/` |
| `esign` | 전자계약 | `/esign` |
| `franchise` | 모집 랜딩 + 상담 DB | `/homepage` |

코드는 `cloudflare/` 아래가 전부입니다. 저장소 루트의 초기 Node.js 레퍼런스 구현은 제거되었습니다.

## Cloudflare 계정은 두 개입니다 (헷갈리지 말 것)

| 무엇 | Cloudflare 프로젝트 | 계정 | 계정 번호 앞자리 |
| --- | --- | --- | --- |
| ur-team.com 홈페이지 (`ur-team-site/`) | Pages `urteam-homepage` | ur-team.com 이 있는 계정 | `1a2c006f` |
| 엔진 · 결제 (`cloudflare/`, `wrangler.toml`) — homepage.ur-team.com 이 여기로 이어짐 | Workers `website` (`website.tobe211167.workers.dev`) | **tobe211167@gmail.com 로 로그인하는 계정** | `7bdf7a88` |

- "Workers Builds: website" 실패 알림은 두 번째 계정의 일입니다. ur-team.com 계정에는 `website` 가 없습니다.
- 그 계정에 `homepage-bridge` 같은 이름이 보여도 `website` 와는 다른 것이니 건드리지 않습니다.
- 실제 사이트로 나가는 갈래(Production branch)는 `claude/seocho-merchant-website-muv3ws` 입니다.
  홈페이지 제작 서비스 화면(`/service`)은 이 갈래에만 있습니다.
- 2026-11-24 에 'Builds for non-production branches' 를 껐습니다. 이제 라이브 홈페이지 갈래에 푸시해도
  결제 엔진은 빌드되지 않습니다(그 전에는 다른 갈래 빌드가 실제 사이트를 덮어써 homepage.ur-team.com 이 404 가 된 적이 있음).
  이 설정을 다시 켜려면 Version command 를 먼저 `npx wrangler versions upload` 로 바꿔야 합니다.

### JLCAPI (JLCPCB · JLC3DP 연동) — api.jlcpcb.com

- 2026-12-21: 관리자 쇼핑몰 '공룡별 부속품, 원가 입력' 카드에 **지금 JLC 견적**(`/api/admin/jlc/kitpart`, 원가 자료 `files` 의 판매판 뼈 파일로 실시간 calculate, 주문 아님)과
  **원가 지금 다시 계산**(`/api/admin/kitcost/refresh`: dino-kits `kit-cost.yml` 을 GitHub API 로 돌림). 두 번째는 Pages Secret `GH_DISPATCH_TOKEN`
  (GitHub fine-grained 토큰, 저장소 dino-kits 하나, 권한 Actions: Read and write)이 있어야 동작. 없으면 버튼이 넣는 방법을 안내한다.

- 로그인: **Google 계정 tobe211167@gmail.com** (위 결제 엔진 Cloudflare 계정과 같은 메일).
- 2026-11-28 에 PCB · 3D · Parts · SMT Stencil · JLC Balance 권한을 신청 → 모두 Reviewing(심사 중).
  3D 프린팅 연동에 필요한 건 **3D** 하나뿐입니다.
- 승인되면 App ID · Key · Secret 을 채팅에 받지 말고, 사용자가 ur-team.com 계정의 Pages `urteam-homepage`
  → Settings → Variables and Secrets 에 **Secret** 으로 넣게 합니다(서버에서만 쓰고 화면에 드러내지 않음).
- 2026-11-28: 열쇠 3개를 Pages Secret(JLC_APP_ID · JLC_ACCESS_KEY · JLC_SECRET_KEY)에 넣음. 서버 주소 `https://open.jlcpcb.com`.
  서명(JOP · HMAC-SHA256 · Base64)은 `ur-team-site/static/_worker.js` 의 `jlc()` — 문서 예시 키로 결과가 같은 것을 확인.
  관리자 → 설정 · 백업 → 'JLC 연결 확인' 카드에서 API 주소 · JSON 을 넣어 시험할 수 있다(로그인 필요).
- **2026-12-30 문의 상세 '손님 3D 파일로 채우기'**(사용자: 자동 금액은 JLC 에 맡기는 레진 등만, **FDM 은 출력해 주시는 분께 사람이 물어본다**): '견적서' 칸 `#qfl`(`qf*` 함수) · 서버 `/api/admin/leadquote`(op zip · up · price).
  레진 · 나일론 · 금속 · 풀컬러는 손님 즉시 견적과 같은 공식(여러 파일이면 국제 배송비는 가장 비싼 것 한 번만), FDM 은 물어볼 글만 만들고 금액 칸은 비워 둔다(빈 단가가 있으면 견적서를 만들지 않음).
  손님 파일은 단추를 눌렀을 때만 JLC 로 올라가고 파일 이름은 보내지 않는다. 크기 · 부피는 뷰어를 뒤에서 `size=1` 로 열어 브라우저 안에서 잰다. zip 은 안의 모델로 펼친다(`lead-file?…&e=차례`). 시험 `tools/lead-quote.test.mjs`.
- **2026-12-30 홈페이지 즉시 견적은 '레진 시작 금액'만**(사용자: "시작 금액만 보이기"): 설정 `from`(기본 켬, 관리자 → 즉시 견적 '손님에게 시작 금액만 보여 주기'). 손님은 레진 'OO원부터' 하나만 보고 휴대폰이나 이메일 하나를 남기며, 정확한 견적은 사람이 보낸다. **FDM · 나일론 · 금속 · 풀컬러는 금액 없이 '견적 요청', '바로 결제' 없음.**
  서버가 소재별 금액(`/api/quote/price` 403)과 바로 결제(`p3Instant`)를 막고 `/api/quote/from` 만 연다. 사이트 · 글에 '소재별 금액이 바로 나옵니다'를 쓰지 말고 '시작 금액이 바로 나옵니다'로 쓴다. 시험 `tools/start-price.test.mjs`.
- 즉시 견적(`/api/quote/*`, 화면은 `assets/js/p3-tools.js` 의 '소재별 즉시 견적'): (JLC 원가 + 배송) × (1 + 관부가세 %) × 환율 × 마진(**최소 1.5배**, 사용자 결정).
  관리자 → '즉시 견적' 탭에서 켜고 끔. 고객 화면에는 JLC 이름 · 달러 원가를 내보내지 않습니다. JLC 응답 모양은 `normOptions` · `/api/quote/price` 한 곳에서 읽으니
  3D 권한 승인 뒤 실제 응답을 보고 거기만 맞추면 됩니다. 주문 만들기(order/create)는 실제 결제라 사용자 허락 전에는 만들지 않습니다.
- **2026-11-30: 3D · Parts · SMT Stencil 권한 거절**(사유: JLC 누적 주문 $400 이상이 되면 다시 신청). 승인된 것은 JLC Balance 뿐.
  API 없이 쓰는 준비(2026-11-30): 손님 즉시 견적 창에 특수 소재(나일론 SLS · MJF · 316L · 알루미늄 · 투명 레진) '견적 요청' 줄, 문의함 '외주 생산 (JLC)' 계산기(서버와 같은 공식) · JLC 주문 번호 기록(`lead.ext`), 한눈에 'JLC 누적 주문 $/400' 막대(+ 즉시 견적 설정 `jlcBase`).
  2026-11-30 추가: 특수 소재 페이지 `/3d-printing/nylon · metal · clear-resin/`(한/영, `data-prefill` 단추가 견적 문의서를 채움), 견적 후속 알림(견적 보내고 3일 무응답 → 한눈에 · 문의함 '답 없는 견적' · 매일 정기 작업 `/api/sub/renew` 가 휴대폰 알림, '연락했어요'로 3일 미룸), 외주 주문 해외 단계 · 국제 송장(`lead.ext.stage · carrier · track · eta`, 주문 조회 6단계).
  2026-12-07: **투명 레진은 유어팀 SLA 직접 출력**(보통 3~7일)으로 바뀜(사용자 확인). 제휴 생산은 나일론 · 금속 · 고정밀 특수 레진만. 즉시 견적 창의 투명 레진 줄은 '유어팀 직접 출력 · 견적 요청'.
  즉시 견적의 JLC 줄은 관리자 '즉시 견적'에서 꺼 둔 상태(`/api/quote/status` → jlc:false)라 손님 화면에는 유어팀 장비 가격만 나온다. 코드는 그대로 두고 재신청 · 승인 뒤 켠다.
- **2026-12-07: 3D 권한 승인**(같은 앱 `urteam`, 열쇠 그대로) · 관리자 '즉시 견적' 켬 → 손님 즉시 견적에 JLC 가격이 실제로 나온다.
  실제 응답: 업로드 `{code:200, message:"<fileAccessId>", data:null}`(번호가 message 에 옴) · 분석 `data.threeDimensionsMaterials[]`(materialTechnicsName = SLS/MJF/SLM/BJ/WJP/SLA/FDM, materialColorList, materialDeliveryVOList, enableFlag · unableReason, modelAccessId, fileName).
  가격 계산은 설명서대로 fileAccessId · fileName · itemName · itemCount · material/color/delivery/model id · **shippingAddress(한국은 taxVat 필수 → 사업자등록번호, Pages 변수 JLC_TAX_ID 로 바꿀 수 있음)**.
  응답 `tdpTotalMoney` + `expressDetailResults` 중 가장 싼 배송(배송비 + 수수료 + DDP 관세) → DDP 면 우리 관부가세 % 생략. 손님 목록은 방식별 몇 개(나일론 · 금속 · 풀컬러 · 투명 레진 · 엔지니어링), 못 만드는 소재 · 일반 FDM · 일반 레진 제외.
  잔액: `GET /overseas/openapi/jpay/customerJpayAccount/getAccountDetail`(GET 도 content-type 필요) → 관리자 한눈에 'JLC 선불 잔액'. 주문 만들기는 사장님 허락 전에는 만들지 않는다(설명서 PDF 는 사용자가 줌).
- **2026-12-08: PCB · Parts · SMT Stencil 권한도 승인**(사용자 메일 확인) → 5개 모두 승인. 사용자 '모두 다 해줘' → 만든 것:
  공식 문서는 로그인 뒤에만 보여서 주소 · 칸 이름은 JLC Java SDK 를 분석한 공개 코드(i2cjak/jlcpcb_api) 기준: `PCBAPI`(uploadGerber · calculate {orderType, fileKey, pcbParam{layer, width, length, qty, thickness …}, smtStencilParam, country …} · getSteelPriceConfig(GET) · order/detail · wip/get · component/getComponentDetailByCode {componentCodes}).
  **응답 모양은 아직 실제로 확인 못 함** — `pcbCalc` · `partsLookup` 이 여러 이름으로 값을 찾고(pick), 관리자 화면에 '받은 답 그대로'를 같이 보여 준다. 첫 실제 답을 보고 그 둘만 고친다. 색 · 표면 처리 같은 숫자 코드는 모르니 기본값(JLC 기본)만 보낸다.
  관리자(사장님만): 즉시 견적 탭 'PCB · 부품 견적 (JLC)' 카드(`/api/admin/pcb` 거버 올리기 · op calc/stencil/detail/wip, `/api/admin/parts` LCSC 번호 → 재고 · 수량별 단가), 원가표 외주 줄 '거버로 PCB 원가'(장당 $ · 배송), 부품 줄 '부품 번호로 단가'(원화로), JLC 연결 확인에 GET 선택.
  손님: `/3d-printing/pcb/`(한국어, `_routes.json` 제외) — 즉시 견적 설정 `cfg.pcb`(**기본 꺼짐**, 관리자 카드로 가격이 맞는지 본 뒤 켬)가 켜져야 거버로 가격(`POST /api/quote/pcb`, 1시간 12번, 마진 `mg.pcb`)이 보이고, 꺼져 있으면 견적 요청만. 주문 만들기(`/pcb/create`)는 만들지 않음.
  온등 조명 세션("온등 스타일 조명 제작")에 알림을 보냄.
- 2026-12-07: 사용자가 JLC Access · Secret Key 를 새로 바꿈 → Pages Secret 을 바꾼 뒤에는 **다시 배포해야** 적용된다(그 전까지 401 "signature verify failed"). 확인은 `/api/quote/upload` 에 작은 STL 을 올려 id 가 오는지.
- **2026-12-07: 쇼핑몰은 하나** — shop.ur-team.com 은 이 저장소(`_worker.js` [shop] 구역)만. 아득 JLC 세션이 만든 `tobe2111/ur-shop` 은 배포하지 않는다.
- **2026-12-07: JLC 자동 주문 (아득)** — 관리자 쇼핑몰 탭 'JLC 자동 주문' 카드 + 주문의 '공장 주문 준비' → 'JLC 견적 받기' → 'JLC 에 주문 넣기'(`/api/admin/jlcorder`, 사장님만).
  키트 부품 파일 ID 는 **비공개 dino-kits** `make_archive.py` 가 `견적/JLC_*.json` 에서 `jlc` 로 묶어 모델 아카이브 자동 갱신으로 보내고, `archiveSave` 가 KV `jlc:kits` 로 떼어 둔다(이 공개 저장소에는 없음).
  견적은 부품 8개씩(`op calc`, 받침판 제외), 주문은 10줄씩 같은 batch(`op create`, goodsCustomsType 80, 받는 곳 KV `jlc:ship`). **실제 주문은 `jlc:auto.order` 가 켜져야만**(기본 꺼짐, 사장님이 켬).
  같은 쇼핑몰 주문을 두 번 넣으면 막고 묻는다(KV `jlc:ord:<주문>`). 끝나면 업체 주문(o.fabs, 번호 = batch)으로 장부 매입. JLC 에는 결제 대기로 생기고 결제는 JLC 사이트에서 사람이 한다.
  JLC 가 '파일 만료'라 하면 dino-kits 에서 `jlc_kitquote.py` 로 견적을 다시 만들어 푸시.
- **2026-12-07 (사용자 확인): 받침판도 JLC 에서 · 국내 배송은 우체국택배 · 포장 지시서 자료**.
  받침판: dino-kits `jlc.<키트>.plate`(받침판 파일 ID) → '받침판 포함'(카드 기본값 `jlc:auto.plates`, 기본 켜짐, 주문마다 끌 수 있음)이면 PLA-P 검정(`JLC_MATS.PLATE`)으로 같은 묶음에. 견적에 받침판 값 따로.
  포장 지시서: '공장 주문 준비'의 '포장 지시서 자료' → `{order, customer(이름만), items:[{kit, qty, color}]}` JSON → dino-kits `adeuk_packsheet.py`.
  우체국 조회: 공공데이터포털 '국내우편물 종적조회'(Secret `EPOST_KEY`, 주소 변수 `EPOST_URL`) → `epostFetch`/`epostParse`(dlvyDate · dlvyTime · nowLc · processSttus · detailDc, '배달완료' = 완료). 관리자 택배사 기본값 우체국.
  **실제 응답으로 아직 확인 못 함** — 열쇠를 넣은 뒤 첫 발송 때 조회가 되는지 본다(안 되면 응답 XML 을 보고 `epostParse` 만 고침).
- 2026-12-22: '아득 확정 가격 한꺼번에 넣기' 단추와 12/7 옛 가격 값(`SP_FIX`)은 사장님 요청으로 지움. 판매가는 관리자 상품 표에서 하나씩 고쳐 저장한다.
- **2026-12-07: 우체국 방문접수 도우미**(사용자 '1단계'): 관리자 쇼핑몰 탭 카드 — 보내는 사람 KV `shop:sender`(관리자 GET 에만, 공개 묶음 아님) + 주문 줄 '우체국 접수 정보'(결제 완료 · 제작 중 · 송장 없음) → 칸별 복사 창(`epPanel`). 실제 접수 · 송장 입력은 사람. 우체국 열쇠 확인 `/api/shop/epost-check`(10분 캐시, 열쇠 값 숨김).
- **2026-12-07: 아득 140% 큰 판은 기본판 페이지에서 크기를 고른다**(`.sz` 단추, `?size=140`). `-140` 옛 주소는 남겨 두되 noindex, 목록 · 피드 링크는 기본판 `?size=140`.
- **2026-12-07: 손님 알림은 알리고 없이도 된다**(사용자 결정: 알리고 안 씀). 출시 점검표의 '손님 문자'는 선택, 대신 필수 '사장님 알림 받을 곳'(텔레그램 `TELEGRAM_BOT_TOKEN` · `TELEGRAM_CHAT_ID` 또는 문자).
- **2026-12-07: 손님 알림은 네이버 클라우드 SENS**(사용자: 이미 SENS 사용 중, 알림톡 방법 B). `_worker.js` `sensCall`(서명 HMAC-SHA256 `POST 경로\n시각\nAccessKey`) · `smsSend`(SENS → 알리고 순서, 사장님 문자 · 손님 문자 공용) · `shopKakao`(SENS 알림톡 먼저).
  Secret: `NCP_ACCESS_KEY` · `NCP_SECRET_KEY` · `SENS_KAKAO_ID`(알림톡 서비스 ID) · `SENS_KAKAO_CH`(@채널) · 선택 `SENS_SMS_ID` · `SENS_FROM`. 템플릿 문구는 `SHOP_TPL` 그대로 SENS 에 등록 → 코드를 관리자 '손님 알림' 카드에. 같은 카드 '시험 보내기'(`PUT /api/admin/shop {kakaoTest}`).
- **2026-12-16 문의 번호 · 3D 문의 접수 알림톡**: 웹 문의에 문의 번호 `lead.no`(MMDD-순번, KV `leadno:<날짜>`) → 완료 화면 '카카오톡으로 빠르게 상담'(번호 자동 복사) · 친구 추가 · PC QR(`assets/img/kakao-chat-qr.svg`), 관리자 문의함은 번호로 찾음.
  접수 알림톡은 **3D프린팅 문의(`is3dLead`)에만**(다른 종류는 광고가 많아 안 보냄, 사용자 결정) SENS 로 `leadKakao` · 문구 `LEAD_TPL`(검수 문구와 글자 하나까지 같게) · 설정 KV `lead:kakao {code, on}` = 관리자 설정 · 백업 '3D 문의 접수 알림톡'(사장님만, **검수 통과 전에는 꺼 둠**). 실패해도 문자로 대신 보내지 않음.
- **2026-12-17 후가공도 합니다**(사용자 결정): 사이트 · 글 · 영문 · 네이버 초안의 '후가공(연마 · 도색)은 하지 않습니다'를 모두 '후가공(표면 연마 · 퍼티 · 서페이서 · 도색 · 코팅)도 따로 문의하시면 맡아 드립니다'로 바꿈. 비용 · 기간 숫자는 적지 않고, 즉시 견적 · 바로 결제 가격에는 넣지 않음(문의로만).
- **2026-12-07 자동화 3종**(사용자 '나머지는 다 해줘'):
  ① 결제 뒤 JLC 견적 자동 `jlcAutoQuote`(jlcAuto 안, 한 번에 주문 1개 · 부품 10개씩, KV `jlc:q:<주문>` 20일) → 다 받으면 '약 $X — 버튼 한 번' 알림, 관리자 주문 칸에 견적이 미리 채워져 'JLC 에 주문 넣기'만 누름. 돈은 안 나감(실제 주문은 여전히 사람 + `jlc:auto.order`). 끄기 = 쇼핑몰 설정 `jlcQuote`.
  ② 문의 답장 초안 `replyDraft`(`REPLY_RULES`, 쇼핑몰 설정 · 정해진 규칙에서만 답, 모르면 '확인 후 연락') → 관리자 문의 상세 '답장 초안'(고쳐서 복사 · 문자로 보내기 = `PUT /api/admin/leads {id, reply}` → `lead.replies`). 저절로 보내지 않음.
  ③ 주간(월요일) · 월간(1일) 보고 `bizReport`(shopAuto, 8시 뒤, KV `rep:wk:` · `rep:mo:`) — 장부 매출 · 매입 · 남는 돈 대략 · 지난 기간 대비 · 많이 팔린 것 · 새 문의 · 답 안 한 문의. 끄기 = 쇼핑몰 설정 `weekly`.
- **2026-12-13 즉시 견적 아침 요약**(2026-12-14 사용자 결정: **사장님 알림(텔레그램 · 문자)으로**, 메일은 `RESEND_API_KEY` 를 넣으면 같이. 처음 결정은 이메일, 받는 곳 = 문의 알림 주소 jiwon@ur-team.com, 바꾸려면 Pages 변수 `REPORT_EMAIL`): `quoteDigest` — 견적 기록(`q:`, 이제 `size` · `fast` 도 남김)을 모델 1개 = 한 줄로 묶어(같은 파일 · 수량 · 페이지 30분 안) 어제 것을 한국 8시 뒤 첫 정기 작업(`/api/shop/track` · `/api/sub/renew`, KV `qdig:<날짜>`)에 보냄. 연락처 남김 여부는 문의(quote-gate · instant-*)의 메시지에 파일 이름이 있는지로, **메일에 연락처는 넣지 않음**.
  메일 발송은 Resend(Pages Secret `RESEND_API_KEY`, 보내는 주소 `MAIL_FROM` 없으면 `onboarding@resend.dev` = Resend 가입 메일로만 보낼 수 있음). 열쇠가 없으면 꺼짐. 관리자 즉시 견적 탭 '아침 요약 메일 지금 보내 보기'(`/api/admin/qdigest`).
- **2026-12-17 AI 3D 만들기(사진 · 글 → 3D)** `/3d-tools/image-to-3d/`(사용자 결정: CGTrader 처럼 엔진 3개 · 사진 1장 · 여러 각도 · 글): `_worker.js` [ai3d] `/api/ai3d/status · start · job · file · preview`, 화면 `assets/js/p3-ai3d.js`(완성 GLB 를 `root.p3.open` 으로 뷰어에 열어 색 그대로 → 내려받기 · 견적).
  엔진: Tripo(Secret `TRIPO_API_KEY`, v3 API `openapi.tripo3d.ai/v3`) · Meshy(`MESHY_API_KEY`, 글 방식 없음) · Hunyuan3D(`TENCENT_SECRET_ID` · `TENCENT_SECRET_KEY`, TC3 서명, `hunyuan.intl.tencentcloudapi.com` 2023-09-01, 지역 변수 `HY3D_REGION` 기본 ap-singapore). **열쇠가 있는 엔진만 보이고, 하나도 없으면 '준비 중'.**
  **2026-12-17 사용자 결정: 유료 · 월 구독(토스 카드 자동결제), 무료 체험 없음.** 월 9,900원 · 한 달 10번(결제일마다 다시 채움, 이월 없음)(2026-12-17 15번 → 10번으로 바꿈, 마진 때문. 이미 구독한 손님은 매달 결제 때 가입 때 요금 · 횟수 `s.price` · `s.quota` 그대로, 예전 15번 설정은 `ai3dCfg` 가 10번으로 읽음) + 다 쓰면 추가 5번 4,900원(일반 결제창, 구독 중일 때만, 추가 횟수는 기간과 상관없이 남음).
  계정 `a.ai`(status · key(잠근 빌링키) · next · from · used · quota · extra · pays) · 매달 결제 목록 KV `aisub:<id>` → 매일 `/api/sub/renew` 의 `ai3dRenewAll`(출력소 입점 `venRenewAll` 과 같은 방식, 3번 실패하면 끝). 주소 `/api/ai3d/sub/start · success · fail · cancel` · `/api/ai3d/extra/start · success`(주문 `ai3-` · `ai3x-`).
  빼는 순서: 이번 달 횟수 → 추가 횟수. 엔진이 받은 뒤에만 빼고(`ai3dTake`), 실패한 작업은 돌려준다(`ai3dGive`). 해지해도 다음 결제일 전날까지 사용. 가격 · 횟수 · 사이트 전체 하루 안전 한도(기본 100)는 관리자 → 설정 · 백업 'AI 3D 만들기'(KV `ai3d:cfg`), 사장님 · 관리자 기기는 결제 없이. 1번 원가 약 $0.2~0.4.
  2026-12-17 문의함 연결(사용자 '다른 도구들처럼 문의로'): 계정마다 문의 1건(`ai3dLead`, KV `ailead:<계정>`, funnel `ai3d`, 종류 '3D 견적') — 구독 시작 · 다시 켬 · 추가 결제는 줄을 붙이고 '새 문의'로 올림, 해지 · 모델 완성(받기 주소 포함)은 줄만. 완성 화면에 '이 모델 3D 프린팅 견적 받기' 단추(`p3.quote`).
  손님 화면 안내 '결제한 달에 한 번도 만들지 않았다면 결제일부터 7일 안에 문의하면 그 달 요금 환불'(전자상거래법 청약철회 기준) — 환불은 사람이 토스에서.
  2026-12-17 Tripo 실제 시험 성공(글 방식, 약 2분, $0.20). AI 모델은 크기가 없어(가장 긴 변 1 m) 열 때 가장 긴 변 100 mm 로 맞춤(`p3.open(files, {fit})`), 면 수는 30만 개로 제한(`AI3D_FACES`, Tripo `face_limit` · Hunyuan `FaceCount`, 저폴리 제외) — 그냥 두면 150만 개 · STL 75MB 라 공장 견적(30MB 까지)이 안 나옴.
  **2026-12-17 사용자 결정: 손님 화면 · 공개 응답에 AI 회사 이름(Tripo · Meshy · Hunyuan 등)을 쓰지 않는다** — 엔진 고르기 칸 없음, 서버가 방식에 맞는 엔진을 고름, `/api/ai3d/status` 는 `modes` 만, 받은 GLB 머리말은 `glbClean` 이 'UR TEAM' 으로. 페이지 이름은 '유어팀 AI 3D 스튜디오'(어두운 머리 + 방식 · 진행 · 쓰임 · 요금 · 사진 요령 · 비교표 · FAQ 11개), 구조화 데이터 가격은 월 9,900원 · 추가 4,900원.
  **2026-12-17 사용자 결정: 당분간 Tripo 하나만**(Meshy · Hunyuan 열쇠는 안 넣음, 코드는 남김). 엔진이 하나면 엔진 고르기 칸은 숨고, 페이지 글은 '지금은 Tripo3D' 기준 — 엔진을 더 켜면 image-to-3d.html 의 FAQ Q3 도 고친다.
  Meshy · Hunyuan 은 **실제 응답 아직 확인 못 함**(설명서 기준, 흉내 시험만 통과) — 첫 실제 만들기에서 안 되면 `tripoPoll` · `meshyPoll` · `hy3dPoll` 의 읽는 곳만 고친다.
- IP Whitelisting 은 선택 기능이라 **켜지 않습니다**(Cloudflare 는 나가는 주소가 고정되지 않음).
- 주의: **IP Whitelisting** 이 필수면 Cloudflare 는 나가는 주소가 고정되지 않아 고정 IP 중계가 필요할 수 있습니다.
- 계획: 무료 3D 도구에서 연 모델로 JLC 가격을 받아 유어팀 마진을 붙인 즉시 견적을 보여 주되,
  우선 유어팀 장비에 없는 소재(나일론 SLS · MJF, 금속 등)만 연결합니다.

### 토스페이먼츠 (견적서 카드 결제 · 3D 도구 월 구독)

- 2026-11-29: 사용자가 ur-team.com 계정 Pages `urteam-homepage` 에 **API 개별 연동 키** 2개를 Secret 으로 넣음
  (`TOSS_CLIENT_KEY` · `TOSS_SECRET_KEY`, 같은 세트여야 함. 결제위젯 연동 키가 아님). 키는 상점관리자 → 개발자센터 → API 키.
- 견적서(/q/…) 카드 결제: 금액 · 주문번호를 견적과 대조한 뒤 `/v1/payments/confirm` 으로 승인하고, 문의 상태 '결제 완료' · 장부 카드 매출을 자동으로 남긴다.
  키가 없으면 카드 버튼은 숨고 계좌이체 안내만 나온다. test 키는 실제 돈이 나가지 않는다.

### 3D 도구 월 구독 (무료 3번 → 월 9,900원)

- **2026-12-08 사용자 결정: 구독제 종료 — 모든 3D 도구 회원가입 · 결제 없이 무제한 무료.** `tool-gate.js` 의 `use()` 는 늘 true, `_worker.js` `TG_ALLFREE = true` → `/api/tools/use` 늘 허용 · `/api/sub/start` · `/api/sub/pass/start` 는 410 · 매일 정기 작업의 도구 구독 자동결제 멈춤(출력소 입점 결제는 그대로). 구독 페이지는 `/3d-tools/` 로 301. 아래 내용은 예전 기록(다시 켤 때 참고).

- 2026-11-29: Pages `urteam-homepage` 에 KV 바인딩 `ACCOUNTS`(namespace `urteam-accounts`) · Secret `SESSION_SECRET` · `CRON_KEY` 를 넣음.
  `SESSION_SECRET` 은 바꾸면 모두 로그아웃되고 잠가 둔 빌링키를 못 연다 — 바꾸지 않는다. 값은 저장소 · 채팅에 남기지 않는다.
- 2026-11-29: 요금제를 둘로 나눔 — **매달 자동결제 월 5,900원**(카드 빌링) · **30일 이용권 9,900원**(일반 결제창 `/v1/payments/confirm`, 자동결제 없음, 재구매 시 남은 기간 뒤로 30일).
  토스 자동결제에 네이버페이 · 토스페이를 붙이려면 토스 별도 심사가 필요(카카오페이는 빌링 미지원 — 토스 문서 FAQ). 카카오 로그인은 실제로 확인됨.
- 2026-11-29: 관리자 저장소 `store(env)` 는 `ADMIN || VIEWS || ACCOUNTS` — 따로 없으면 구독용 KV 를 같이 쓴다(키 앞머리로 구분). 조회수(`VIEWS`)는 그대로 별개.
  관리자 계정: 기본 `tobe2111` + 추가 계정(KV `admin:users`, 설정 · 백업 → '관리자 계정', 사장님 계정만 만들고 지움).
- 2026-11-29: 추가 계정은 **메뉴별 권한**(`perms`: dash · inbox · stats · quote · subs · ledger · settings, 기본 dash · inbox · stats). 서버 `_worker.js` 의 `NEED` 표가 주소마다 막는다(403).
  2026-12-14 `mechanic`(김성균) 계정은 사장님 요청으로 끊고 목록에서도 지움(`_worker.js` `ADMIN_BLOCKED`). **모델 보관함**(온등 · 아득 원본, KV `vault:` · `vaultf:`)과 관리자 계정 · JLC 시험은 `tobe2111` 만.
  자동 보관 주소 `POST /api/vault/ingest`(Authorization: Bearer = Secret `VAULT_KEY`, multipart: file · brand=ondeung|adeuk|etc · note). 열쇠가 없으면 꺼짐(503).
  모델 파일은 공개 저장소에 절대 넣지 않는다.
- 2026-11-30: **브랜드 제품 원가표**(관리자 → 모델 보관함 탭, `tobe2111` 만, KV `prod:`) — 자체 출력(g × 원/g) · 외주 JLC(USD → 관부가세 · 환율, 마진 없음) · 부품 줄로 개당 원가.
  '마진 계산기에서 보기'는 별도 저장소 `tobe2111/margin-calculator`(margin.ur-team.com, 공개 · 로그인 없음)로 `?n=제품명&p=원가` 만 넘긴다 — 원가 내역은 공개 쪽에 저장하지 않는다.
  2026-12-07 완료: 외주 줄 '모델로 자동 계산' — 보관함(`vaultf:`) 또는 내 컴퓨터 파일 → `POST /api/admin/jlc/model` → `/api/admin/jlc/materials`(소재 전부 · 그램당 $ · 최소 금액 · 제작 시간 단가표) → `/api/admin/jlc/cost`(한 번에 맡길 수량의 실제 원가, 마진 없음, 손님 견적과 같은 `jlcPrice`).
  JLC 가 관세까지 받으면(DDP) 줄에 `nd:1` → 관부가세 % 를 다시 더하지 않음. 줄 `src` = 어떤 파일 · 소재 · 수량 기준인지. 새 브랜드: KV `admin:brands`(`/api/admin/brands`, '+ 새 브랜드'), 서버는 `brandOk`(영문 소문자 2~20자).
  즉시 견적 설정 화면: 마진 · 최소 금액만 앞에, 나머지는 '자세히', 예시 계산(원가 $10 + 배송 $5 → 손님 가격 · 남는 돈), `fxPad`(카드 해외결제 수수료 몫 %, 비우거나 0 이면 2%).
  2026-12-07 **자동 원가(사람 손 없이)**: `costAuto` — 모델 보관함 파일마다 JLC 업로드 → 분석 → 방식(레진 · 나일론 · 금속 · 풀컬러)별 그램당 가장 싼 소재로 10개(`CA_QTY`) 실제 원가 → KV `ca:<보관함 번호>` + 원가표 `prod:auto-<번호>`(`auto:1`, 가장 싼 방식 한 줄, 사람이 넣은 판매가 · 다른 줄은 지킴).
  돌리는 때: 보관함 저장(관리자 · VAULT_KEY 자동 보관) 직후 업로드, 원가표 열 때 4번, `/api/shop/track`(2시간) · `/api/sub/renew`(매일) 12번. 7일마다 다시 계산, 3번 실패하면 30일 쉼. 보관함에서 지우면 판매가 없는 자동 줄도 지움.
  2026-12-07 추가: 원가가 지난번보다 10% 넘게 오르면 사장님 알림(`costAuto`), 원가표 '추천 판매가'(판매가 × (1 − 1/11 − 수수료(없으면 3.3%) − 목표 %) = 원가 + 배송비, 목표 % 는 이 기기 기억 `pcTarget`, 기본 30),
  JLC 선불 잔액이 기준(`jlcLow`, 즉시 견적 설정 '자세히', 기본 $50) 아래로 내려가는 순간 한 번 알림(`jlcBalWatch`, 매일 정기 작업, KV `jlc:balLast`).
- 2026-12-24 **관리자 로고 · 빠르게 열기 · 휴대폰 상품 목록**: 머리와 로그인 화면은 유어팀 로고(`urteam_white/black.webp`). 메뉴를 처음 열 때만 필요한 자료는 `lazy("메뉴", 함수)` 로 등록한다(`tab()` 이 한 번만 부름) — **시작할 때 바로 부르는 fetch 를 늘리지 않는다**.
  쇼핑몰은 주문 · 원가 · JLC 목록 · 모델 아카이브를 한꺼번에 묻는다. `/admin/` 화면 틀은 `private, no-cache`(매번 로그인 확인, 안 바뀌었으면 304).
  1100px 이하 상품 목록은 한 줄(사진 · 이름 · 가격 · 남는 비율 · 재고 · 판매) → 누르면 펼쳐 고침, 30개씩(`spCut`). 배송 · 자동 처리 설정은 `.setg` 묶음 카드.
- 2026-12-30 **관리자 새 모습** (사장님이 1차 시안을 고름): 메뉴는 오늘 · 문의함 · 3D 작업 · 쇼핑몰 · 장부 + '가끔 쓰는 메뉴'. 새로 적기 · 세금 계산은 장부 제목 옆 작은 탭(`#lednav`, 메뉴 단추는 `.navsub` 로 숨겨 둠 — 지우면 권한 · 주소 `#tax` 가 안 됨). 휴대폰은 아래쪽 메뉴, 나머지는 '더 보기'(`.navx`).
  문의함은 넓은 화면(1100px+)에서 목록 옆 `#ibd` 에, 그 밖과 3D 작업에서는 오른쪽 창으로 **같은 `#idet`** 를 쓴다(`idPlace`). 상세는 대화 · 견적서 · 제작과 배송 · 손님 정보(`idPane`), 고친 칸이 있을 때만 저장 줄(`ID_F` — **칸을 더하면 여기에도 넣는다**). 색 · 간격은 스타일 맨 끝 '새 모습' 층에서 고친다.
  답장 초안의 배송 · 반품 안내는 쇼핑몰 문의에만(`SHOP_ONLY`). 메뉴 이름이 바뀜: 한눈에 → 오늘, 3D 업무 현황 → 3D 작업, 설정 · 백업 → 설정, 광고 AI 콘솔 → 광고 콘솔, 기록 입력 → 새로 적기.
- **2026-12-30 관리자 두 번째 손질**: '빠른 찾기'(Ctrl K, 휴대폰은 오른쪽 위 돋보기)가 손님 · 메뉴 · 작은 탭 속 설정 · 장부를 찾아 연다. 찾는 말은 카드의 제목과 칸 이름에서 저절로 모으니(`subGroups` · `subTwo` · `window.QK`) 새 카드를 만들면 따로 적을 것이 없다. 오늘은 새 문의 → 단계 → 그래프 순서, 3D 작업의 '문의 · 견적'은 다섯 줄만 먼저, 만들 주문이 없으면 쇼핑몰 제작 목록은 숨김. 홈페이지 문의 한 줄 요약은 `ishort`, 도구 이름은 `toolN`.
- **2026-12-30 문의함 종류와 파일**(사장님 '문의 카테고리 분류도 더 직관적으로'): 종류 여섯 칸(`#icat`, 빨간 수 = 답장 필요)과 상태 네 칸(`#ichip`)을 목록 위에 늘 보인다. '거르기' 접이칸은 없앴고 드문 상태는 `#ifl`('상태 더 보기'). 종류가 틀리면 상세 이름 아래 종류를 눌러 바꾼다(`lead.cat`, 짐작하는 `leadCat` 보다 먼저, 서버 `is3dLead` 도 따른다). 손님 파일은 대화 맨 위 `fileBox` 한 곳에 모은다.
- 2026-12-24 **휴대폰 표 → 카드**: 900px 이하에서 장부(`.lt`) · 쇼핑몰 주문(`.ot`) · 원가표(`.pt`)는 `table.mcard` 로 한 줄 카드(열 순서로 자리를 잡으니 **열을 더하거나 빼면 CSS 의 nth-child 도 고친다**), 누르면 `.is-more`.
  한눈에 '지금 할 일'에 쇼핑몰 새 주문 · 제작 중 · 교환 신청 건수(`GET /api/admin/shop?todo=1`). 출시 점검표는 못 갖춘 것만 펼치고 나머지는 접음(`.fold`). 장부는 50줄씩.
- 2026-12-07 **아득 새 화면 (미리보기 갈래 `claude/adeuk-redesign-preview`, 사장님 확인 전에는 라이브에 합치지 않음)**: 아득 목록 · 상세만 `page({ax:true})` → body `.ax` + `assets/shop/adeuk.css` · `adeuk.js`
  (검정 · 둥근 타일 · Pretendard · 파란 단추, UR TEAM 로고 없음 — 머리는 `assets/shop/brand/adeuk-ivory.png` · `ondeung-ivory.png` + 장바구니). 상자 안내 · 장바구니 · 온등은 그대로.
  3D 보기 = 사이트에 이미 있는 보기 전용 모형 `assets/models/<공룡>.bin`(`A_MODEL` 표, 새 3D 파일은 저장소에 넣지 않음) + 휴대폰 71.5 × 146.6 mm, WebGL2 직접(라이브러리 없음). 모형 없는 키트(케찰코아틀루스)는 사진 + 길이 막대.
  색상 7가지 `ADEUK_COLORS`(build-shop.mjs · _worker.js 이름 같게): 9600 화이트(기본) · 내추럴 화이트 · 상아 옐로 · 스톤 그레이 · 블랙 · 투명 · 화석 브라운 = JLC 소재 `WR9 · LC6 · CBY · GY · BR9 · DJT · FC`.
  추가 금액은 관리자 쇼핑몰 탭 '아득 색상 7가지'(KV `shop:cfee`) — **비우면 '준비 중'이라 그 색은 주문 불가**(가격을 지어내지 않음).
  2026-12-07 사장님 확정: **키트별 추가 금액**(`shop:cfee.kit["TR-140"]`, 키트 코드 = SKU 의 두 글자 + `-140`) → 공개 묶음 `pub.colk` · 서버 `acFee`/화면 `colOf(d,b,o,sku)` 가 키트 값 → 색 공통 값 순서로 씀. 관리자 카드 '2026-12-07 확정 금액 채우기'(`AC_FIX`)는 칸만 채우고 저장은 사장님이. BQ · BR · VR · ST · TX 140% 는 제안 줄 있음, SP 140% 는 견적이 오면 추가. 손님 화면 색 문구는 허브가 준 문구 그대로(비용 · 재료 코드 금지). 매일 `colorCheck`(KV `shop:colorst`)가 20mm 조각을 JLC 에 올려 색마다 되는지 → 안 되면 '일시 품절' · 알림, 값 변동은 알림만.
  주문 서버가 색 · 추가 금액을 다시 확인(`item.cfee`), 화석 브라운은 주문 제작(`mto`). JLC 견적 · 주문은 주문 줄 색상의 소재로, 'JLC 에 주문 넣기' 때 안 되는 색이면 멈추고 묻는다(`error:"color"` → '색 확인 없이 넣기').
  색별 사진: `assets/shop/adeuk/<slug>/<NN>-c-<키>-1600.webp`(+640) = 원래 사진에 색만 입힌 **'색상 미리보기 이미지'**(사진 위에 그 표시가 뜬다), 목록 `assets/shop/adeuk/colors.json` `{slug:["01","03"]}`. 밝은 스튜디오 · 따뜻한 배경 사진은 깔끔히 안 갈라져 뺐다(데이노니쿠스는 없음). 실제 색 사진이 생기면 같은 이름으로 덮어쓴다.
- 2026-12-16 **쇼핑몰 검색 노출(SEO, GEO)**(사장님, 허브 경유): 아득 상품 페이지 검색 결과 제목 `seoT` = '<이름> 화석 피규어, 공룡 뼈 조립 키트 | 아득'(공룡이 아닌 매머드, 익룡은 '뼈 조립 키트'), 설명 · 대표 사진 alt 도 같은 말, 구조화 데이터에 keywords · material · FAQPage(화면 문답 `faqQ` 그대로). 온등 상품 제목에 '무드등'.
  사이트맵 `dist/shop/sitemap.xml` 에 이미지(`image:image`). shop 주소에서 `/shop/*` · `/sitemap.xml` 은 `_routes.json` 제외라 정적 파일이 바로 나감 → shop 주소의 사이트맵은 `/shop/sitemap.xml`(`/sitemap.xml` 은 본 사이트 것). 소유 확인 코드는 site.json `shop.verification {google, naver, bing}`.
  화면에 보이는 문장(상품 설명, FAQ, 종별 소개)은 사장님 확인 뒤에만.
- 2026-12-15 **관리자 쇼핑몰 탭 정리 + 받침판 없이 옵션**(사용자 요청): 탭 위에는 주문 · 상품, 가격, 재고 · 오늘 만들 것만, 나머지 카드는 접는 묶음 4개(`details.shg`, 제작 배송 / 색상 세트 할인 / 홍보 손님 / 보고 점검, 펼침 상태는 기기 기억).
  상품 표: 원가 · 남는 돈 · 제안가는 **주문 1건(1세트) 기준**(예전 'JLC 5세트 기준' 표시 없앰, 주문마다 1세트씩 공장에 맡기므로), 주문 제작은 재고 칸의 '품절돼도 주문 받기', 원가는 남는 돈 칸 아래.
  **받침판 없이**: 상품별 금액 `shop:p:<sku>.np`(관리자 '받침판 없이' 칸, 비우면 옵션 없음, 판매가보다 작아야 함) → 공개 묶음 `pub.p[sku].np` → 아득 구매 상자 '받침판 포함 / 받침판 없이 N원 빼기' → 장바구니 줄 `np:1` → 서버가 다시 확인하고 `price − np`, 주문 줄 `item.np`(뺀 금액). JLC 견적(자동 · 관리자)은 그 키트만 받침판을 빼고, 알림 · 제작 목록 · 우체국 · 포장 지시서(`plate:false`)에 '받침판 없이'. 금액은 사장님이 정한다.
- 2026-12-21 **토스 웹훅 · GA4 구매 전환**(사장님 7번): `POST /api/shop/toss-hook`(PAYMENT_STATUS_CHANGED, 쇼핑몰 `SHOP-` 주문만) → 본문은 믿지 않고 `tossGet /v1/payments/{paymentKey}` 로 주문 번호 · 금액 확인 → IN_PROGRESS 면 같은 Idempotency-Key 로 승인 → `shopFinalize`(돌아오는 길 `shopPaid` 와 공용, KV `shop:fin:<주문>` 으로 한 번만). 사장님이 토스 상점관리자 > 개발자센터 > 웹훅에 `https://ur-team.com/api/shop/toss-hook` 등록 필요(열쇠 추가 없음). GA4: 쇼핑몰 주문서 · 주문 조회에도 태그(page_location 은 주소 경로만, 열쇠 안 보냄), shop.js `ga()` 가 begin_checkout(주문서 만들 때) · purchase(결제 완료 화면, 주문마다 한 번 localStorage `ga-p-`).
- **2026-12-22 사장님 규칙: 판매가는 고정** ("판매가는 웬만해선 고정해줘. 수정은 내가 할거야"). '판매가 자동'(`priceAuto`)과 한 번만 도는 가격 넣기를 없앴다. 환율 · 원가 자료 · 정기 작업 · 배포 · `/api/shop/ingest` 어느 길로도 판매가와 판매 켜기를 바꾸지 않는다(관리자 저장만). 원가와 제안가는 계속 저절로 갱신되고, 제안가 '적용'은 칸에 적기만 한다. 다시 만들지 말 것.
- 2026-12-22 **아득 배송 2~3주 · 새 환불 규정**(사장님 확정, 온등 · 입점 브랜드는 옛 규정 그대로):
  배송 문구 '결제 후 약 2~3주 뒤 도착해요 (주말, 공휴일 빼고)', 숫자는 도착까지 영업일 10~15일. 늦어짐 기준은 아득 `cfg.lateA`(기본 21일), 그 밖 `cfg.late`(14일) → `lateOf`(JLC 모아 주문 마감은 아득도 결제 뒤 5일 그대로). `mtoDays` 는 온등 · 입점 브랜드만 쓰고 아득은 `days.adeuk`.
  이름 새긴 키트(2026-12-22 사장님 "새기면 반품 안돼"): 관리자 주문 줄 '이름 새김 시작'(`o.enAt`)을 누른 뒤에는 마음이 바뀐 취소 · 교환 · 반품을 키트 전체에 대해 받지 않는다(`enLock`). 누르기 전은 전액 취소, 상품 문제와 관리자 환불은 언제나. 주문서의 따로 된 동의(`enAgree` → `o.enOk · enTx · enV`, `EN_V`)가 있어야 하고 '모두 동의'에 넣지 않는다.
  규정 문구는 build-shop 의 `APOL` 한 곳(상품 페이지 · FAQ · `/guide/` 아득 구역 · llms.txt). **발송 전 언제든 취소, '제작을 시작하면 취소와 반품 제한'이라는 말은 아득에 다시 쓰지 않는다**(check.mjs 가 막음). 단순 변심 반품은 실제 택배비만(최대 10,000원) 관리자가 환불할 때 적는다(`shopRefund` 의 `fee`), 상품 문제는 3개월 · 배송비 없음 · 손님이 해결 방법을 고름(`o.ret.want`).
  주문서 동의: 아득 `mtoAgree`(판 번호 `MTO_V`), 온등 · 입점 `mtoAgree2`. 동의 값이 없거나 판 번호가 다르면 서버가 주문을 받지 않고, 동의 시각 · 문구 · 판 번호를 `o.mtoOk · mtoTx · mtoV` 에 남긴다. 문구를 고치면 `MTO_TX` · `MTO_V` · 주문서를 같이 바꾼다.
- 2026-12-21 **공룡별 부속품, 원가 입력**(사장님): 부속품 구매처 아래 카드. 포장표 CSV(dino-kits `공통/운영/포장표/`)는 모델 아카이브 JSON 의 `pack: {"금속_키트별.csv": 글, …}` 로 오면 `archiveSave` 가 KV `pack:csv` 로 떼어 둔다(관리자 '직접 올리기'도 됨, `PUT {packCsv}`). 화면이 CSV 를 읽어 '판매 중' 버전 · '확인 대기'를 나눠 보여 주고 세트 수만큼 곱함. 사장님 입력 KV `shop:kitin` `{"AK"|"AK_140": {plate, parts}}` → 원가 = 뼈(JLC, `kitBones`: kitcost 에 `bonesOnly` 없으면 달러 비율로 받침판 몫 뺌) + 받침판 값 + 부품값(비면 부자재 어림). 관리자 표 · `priceAuto` · `kitMarginCheck` 모두 같은 식. 통신판매업 `제2025-부산금정-0540호`. 기가노토 140% 394,300원은 `SHOP_FIX_20261221` 로 한 번(KV `shop:fix:20261221`).
- 2026-12-21 **부속품 구매처**(사장님 요청): 관리자 쇼핑몰 탭 '제작, 배송' 묶음의 부자재 카드 아래 '부속품 구매처' — KV `shop:buy`(배열, 500줄까지, 자동 백업 포함), 칸 = 분류 · 품목 · 규격 · 구매처 · 가격(메모 글) · 상태(후보/샘플 주문/확정/안 씀) · 링크 · 메모. `PUT /api/admin/shop {buy | buyDel | buySeed}`(사장님만). '처음 목록 넣기'는 비어 있을 때만(dino-kits `공통/운영/구매처_후보.md` + 12-21 추가분). 손님 화면에는 안 나옴.
- 2026-12-07 **사장님 규칙: 쇼핑몰(손님 화면 전부 + 관리자 쇼핑몰 탭)에는 가운뎃점(·)을 쓰지 않는다, 앞으로도.** build-shop 의 `nodot()` 이 만든 HTML 을 한 번 더 거르고(자연스러운 말은 `DOT_PH`, 나머지는 쉼표), 남으면 **빌드가 멈춘다**. shop.js 는 `nd()`(서버 문구 포함), 관리자 쇼핑몰 탭은 화면에 그려지는 글자를 쉼표로 바꾼다. 알림톡 템플릿(SHOP_TPL)은 카카오 재검수가 필요해 그대로.
- 2026-12-22 **사장님 규칙: 쇼핑몰 손님 화면에 3D 프린팅 얘기를 쓰지 않는다**(3D프린팅 · FDM · 출력 · 채움 · 뽑음 포함, 검색 문구도). 상품표의 제작 용어는 build-shop 의 `plNote` · `noPrint` 가 거른다. 표면 결 · 자국 안내는 '하나씩 만드는 제품이라'로 남긴다. 영상의 '3D로 만든 연출 화면' 표시는 그대로.
  **상품 사진(01 · 03)을 새로 바꾸면 색상 미리보기(`NN-c-<색>`)도 같은 날 다시 만든다**(지우기만 하면 색을 골라도 사진이 안 바뀐다). 색 고르는 칸은 **큰 사진 바로 아래**에 둔다(색을 누르고 사진을 보러 위로 올라가게 하지 않는다).
- 2026-12-22 **스피노사우루스 v4.8 페이지 공개(사장님)**: `/shop/adeuk/spinosaurus/`, SKU `ADEUK-SP-v4-5`, 출시 예정(판매 꺼짐). 3D 는 `assets/models/spino.bin`(`spinosn.bin` 은 3D 프린팅 예시용이라 그대로). 옛 판 생활 사진(`life/spinosaurus-*`)은 받침판이 달라 `lifestyle.json` 에서 뺐다 — 다시 넣지 않는다.
- 2026-12-22 **아래 고정 단추 줄(사장님)**: 상품 페이지는 '장바구니 담기 · 바로 구매'(판매 전 '출시 알림 받기', 품절 '재입고 알림 받기'), 주문서는 '결제하기'가 늘 화면 맨 아래에 있다. `shop.js` `payBar` 가 보이는 구매 상자의 단추를 대신 누르고(안쪽 단추는 숨김), 모양은 `shop.css` `.paybar`.
- 2026-12-07 **아득 이름 · 실제 동물 이야기 · 검색 노출**(사용자 확정): 이름 `NAME_FIX`(걷는/포효하는 티라노사우루스, 네 발로 선/뒷발로 일어선 브라키오사우루스, 주소는 그대로). 실제 동물 자료 `shop/adeuk-real.mjs` `REAL`(학명 · 살던 때 · 곳 · 몸길이 · 몸무게 · 먹이 · 재미있는 사실, 위키백과 이름) → 상세 머리말(학명 기울임) · '진짜 ○○는요' 구역(시대 막대 · 사람과 견주기 · 실제의 약 1/N, 익룡 · 매머드는 '공룡이 아니라' 안내) · JSON-LD(alternateName, about sameAs 위키백과).
  2026-12-07 사장님 피드백 반영: 상품 페이지의 '부품 배치' 그림(조립 설명서 그림)은 빼고(상자 안내 `/k/` 에만), **사장님 허락 없이 자동으로 만든 렌더 그림을 손님 화면에 넣지 않는다.** 상세 순서 = 사진과 구매 → 3D 보기(위에 [100%][140%][실제 크기], 실제 크기는 받침판을 숨기고 사람 170 cm 와 견줌, 140% 는 구매 상자와 함께 바뀜) → 진짜 이야기 → 가까이 보기 → 받침판 → 사양 → 조립 3단계 → 질문 → 후기 → 관련 → 맨 아래 NOTICE · CUSTOMER SERVICE(`csInfo`, 값은 사장님 확정: 약 2주, 우체국, 무료배송, 제주 도서산간 +5,000원, 반품 10,000원, 교환 왕복 10,000원, 환불 3영업일). 주문서 '주문 제작 동의' 체크(`mtoOk`, 서버가 `o.mtoOk` 기록). 목록: '책상 위에서' 구역 없음, '전체 상품', 크기 · 시대 거르기(`data-tags`).
  shop 주소 `/llms.txt`(빌드가 만든 `dist/shop/llms.txt`, 가격 · 재고는 넣지 않음) · robots.txt 는 검색엔진 · AI 검색 로봇을 이름으로 허용. 관리자 쇼핑몰 탭 '알림 신청한 손님'(출시 · 재입고, CSV) · 'BR-140' 색 추가 금액 제안 줄(저장은 사장님).
- 2026-12-22 **제품 영상**(사장님 '두 영상 상품 페이지에도 넣어줘, 다른 영상들도 제품마다'): `assets/shop/video/<상품 주소 이름>.mp4` + `.webp`(표지) 두 파일만 넣으면 아득 상품 페이지 3D 보기 앞에 저절로 나온다(720×1280, 소리 없음).
  원본은 비공개 dino-kits 갈래 `media/product-video` 의 `공통/영상/`. 화면에 들어올 때만 받고, 멈춤 단추, 움직임 줄이기면 누를 때만 재생. '실물 촬영이 아니라 3D' 안내 문구는 빼지 않는다.
- 2026-12-23 **쇼핑몰은 흰 바탕 + 프리텐다드 하나, 작은 글씨**(사용자: '밝은 바탕으로, 일반 폰트, 글자 줄이고, 쇼핑몰답게'): 색과 글씨 크기는 `assets/shop/tone.css`(맨 마지막에 읽음, body `.lt`) 한 곳에서. 사진 위에 글이 얹히는 칸만 어둡다.
  아득 목록 사진은 `tools/shop_card.py` 가 첫 사진을 3:2 로 잘라 만든 `card.webp` — 첫 사진이 바뀌면 다시 돌린다. 장바구니 · 주문 조회 · 안내도 같은 머리말 · 꼬리말(`ax: true`).
- 2026-12-07 **도구에서 예상 견적 안내**: 3D 뷰어 · 변환 · 도구에서 모델을 열면 2.5초 뒤 오른쪽 아래 카드 '국내 최저가 출력 비용에 도전합니다 · 이 모델, 3D 프린팅 예상 견적 받아보시겠어요?'(`nudge`, 페이지마다 세션 한 번, 다른 창이 열려 있으면 기다림) → '예상 견적 받아보기' = 소재별 즉시 견적 창(`openQuote`). 그 창 · 비교 표 줄에도 '바로 결제'.
  문구: 2026-12-07 사용자 요청으로 '국내 최저가 출력 비용에 도전합니다 · 출력 비용, 자신 있습니다'. '국내 최저가**입니다**'(사실 주장)는 근거 없이 쓰지 않는다 — '도전'까지만(표시광고법). 가격을 맞춰 주겠다는 약속은 사용자가 정하기 전에는 넣지 않는다.
- 2026-12-07 **JLC 더 쓰기 1~5 (돈 안 나가는 것만, 사용자 '추천대로')**:
  ① 3D 의뢰(문의함) 외주 주문 자동 추적 `jlcLeadSync`(`jlcAuto` 끝, 2시간마다 · 매일): `lead.ext.no` 의 JLC 번호로 실제 금액 → `jlcBook` · JLC 외주 합계, 진행 단계 `ext.jst` → 손님 조회 '해외 공장 제작 중', 출발(32) → 주문 상세의 국제 송장 · 배송사 · 도착 예정(+6일) '국제 배송 중', JLC 약속 시각 + 2일 지나면 사장님 알림 1번. 관리자가 저장해도 자동 값은 지킴.
  ② 빠른 제작(급행): `jlcPrice(..., fast)` = 보통보다 짧은 납기 · `/api/quote/price {fast:1}` · 응답 `fastOk`. 비교 · 즉시 견적 표에 싼 소재 3개까지 '· 빠른 제작' 줄(`fastRows`), 바로 결제도 `fast=1` 로 서버가 다시 계산.
  ③ 수량별 개당 가격: `/api/quote/price {tiers:[1,10,50]}` → 비교 결과 '수량을 늘리면 개당 얼마?'(`tierBox`, 직접 출력은 브라우저 계산).
  ④ 바로 결제 자동 파일 검사 `jlcFileCheck`: 견적 때 올린 JLC 분석(크기 · 만들 수 있는 소재 · 고른 소재 안 되는 이유) → 문의 `notes`/`check` · 사장님 알림에 '파일 이상 없음/확인 필요'.
  ⑤ 소재 페이지 예상 가격 예시: `p3FromAuto`(매주, 30mm 정육면체 STL 을 워커가 만들어 JLC 에 올림) → KV `p3:from` → `GET /api/p3/from` → 페이지 `[data-from]`(site.js, 값 없으면 숨김). 투명 레진은 관리자 레진 단가로 계산. 즉시 견적이 꺼져 있으면 나일론 · 금속은 안 보임.
  ⑥ JLC 자동 주문(손님 견적 → JLC 주문 생성)은 **사용자가 '6번 진행'이라고 할 때만**.
- 2026-12-07 **$400 누적 기준 없앰**(사용자: 3D API 승인돼서 필요 없음): 한눈에 카드는 'JLC 외주 주문 · 선불 잔액'(합계 · 공장 제작 중 · 국제 배송 중 건수), 즉시 견적 설정의 '이전 JLC 누적 주문'(`jlcBase`) 칸과 `jlc:alert400` 알림 삭제. `jlc:usd` 는 외주 합계로만 쓴다.
- 2026-12-07 **대행 개선 5가지**(사용자 '모두 다 진행'):
  ① 3D 의뢰 JLC 자동 주문 `p3JlcOrder`: 손님이 `/q/` 에서 제휴 생산 줄을 카드 결제하면(`lead.jlc` 줄들) 같은 소재 · 수량으로 JLC 주문(결제 대기, `batchNum` 으로 묶음) → `lead.jlcOrd` · `lead.ext`(JLC 번호) · 상태 '제작 중'. **스위치 `jlc:auto.p3` 기본 꺼짐**(쇼핑몰 탭 'JLC 자동 주문' 카드 '3D 의뢰 자동 주문'), 꺼져 있으면 사장님 알림만. 문의 상세 'JLC 에 주문 넣기' = `/api/admin/jlcorder {op:"lead"}`. 받는 곳은 `jlc:ship`. 결제는 JLC 사이트에서 사람이.
  ② 견적 바구니: `p3-tools.js` `QCART` → `/api/p3/instant` 의 `lines`(10줄까지, 파일 `file` · `file1`… → KV `leadfile:<id>-<n>`, `lead.files`). 제휴 줄은 서버가 다시 계산.
  ③ 견적서만 받기: `mode=quote` → funnel `instant-quote`, 유효 7일, `company`.
  ④ 결제 안 한 주문서 · 견적서 알림 `p3PayRemind`(20~70시간, 한국 낮 9~21시, 손님 문자 = 알리고 열쇠 있을 때만, 없으면 사장님 알림, `lead.payAsk`).
  ⑤ 소재별 마진 `cfg.mg {nylon, metal, color, resin, eng}`(비우면 기본 마진, 최소 1.5) → `mgOf` · `custKrw`(손님 가격은 모두 이걸로).
- 2026-12-27 **견적서 · 결제 화면 새 디자인**(사장님이 시안에서 고름): `/q/<id>` = 왼쪽 금액 · 오른쪽 결제(휴대폰은 위아래), 모양은 `_worker.js` `QDOC_CSS` 한 곳. 카드 · 계좌이체를 고르고 단추는 하나, 세금계산서는 계좌이체 안에서 체크(`/accept` 가 `qdocBizSave` 로 같이 저장). PDF 는 화면과 다른 A4 서류(`.pr`).
  **'고치고 싶은 점 · 추가 문의' 단추는 사장님 요청으로 뺐다 — 다시 넣지 않는다**(카카오톡 · 전화로 안내). 움직임은 누를 때 반응만, 저절로 도는 그림은 넣지 않는다.
  입금 계좌는 관리자 문의함 '입금 안내'(KV `admin:bank`) 글에서 `bankOf` 가 은행 · 번호 · 예금주로 나눠 보인다. **계좌번호는 이 공개 저장소에 적지 않는다.** 화면 확인: `QDOC_OUT=<폴더> node --test ur-team-site/tools/qdoc-expired.test.mjs`.
  관리자 결제 링크 · 견적서 만들기: '적은 금액에 부가세가 들어 있나요?' 둘 중 고르기(처음엔 들어 있음) + 손님이 결제할 금액을 바로 보여 줌(`vatSum`, 서버 `qdocSum` 과 같은 식).
- 2026-12-27 **3D프린팅 첫 화면 윗부분**(사장님이 미리 보기 보고 반영): 왼쪽 두 갈래(3D 파일이 있어요 = 파일 올리기 / 사진이나 스케치만 있어요 = 사진 보내기 → 문의서에 사진이 붙고 '모델링부터' 체크), 오른쪽 스케치 ↔ 실물 비교(`compare-ba.js`, `.pqh__ba`) · 사진 → 3D 모델 예시 고르기(2026-12-29 사장님 요청). 스케치는 실물 사진으로 만든 예시라 '스케치 예시' 글자를 빼지 않는다. 저절로 움직이는 그림은 넣지 않는다.
- (2026-12-27 에 화면에서 뺌, 아래는 예전 기록) 2026-12-07 **견적서 '추가 문의 · 모델 수정 요청'**(사용자: 바로 결제보다 문의 먼저): `/q/<id>` 에서 결제 단추 **위**에 질문 + 고친 모델 파일 상자 → `POST /q/<id>/ask`(`qdocAsk`, 주소당 1시간 6번) → `lead.asks` · `lead.files`(`ask:1`) · `lead.askAt` · 사장님 알림. 문의 중(`askAt`)이면 결제 독촉(`p3PayRemind`) 안 보냄. 금액이 바뀌면 사장님이 견적서를 새로 만든다. 바로 결제 창에도 '고칠 수 있으면 견적서만 받기' 안내.
- 2026-12-07 **손님 견적은 모두 제휴 공장(JLC) 가격 · 공장 이름 숨김**(사용자): 즉시 견적 설정 `cfg.own`(기본 꺼짐) — 꺼지면 유어팀 직접 출력 줄을 숨기고 `normOptions(r, all)` 이 일반 FDM · 레진 · 투명 레진도 JLC 에서 가져온다.
  **손님 화면 · 공개 응답에 JLC 를 드러내지 않는다**: 소재 이름은 `pubMatName`(PUB_MAT, 예 'JLC Black Resin' → '검정 레진', 겹치면 B형), 공개 견적 주소 오류에는 공장 응답을 싣지 않음(서버 기록만), `/api/quote/status` 는 `{on, days, own}`, 공개 JS 설명에도 JLC 금지.
  가격 페이지: 파일을 열면 **팝업(소재별 즉시 견적)이 바로** 뜨고 아래에 비교 카드(`runCompare(quiet)`, 따로 센 `crun`). 공장 분석은 25초 · 요청마다 20초까지만 기다림(실패면 바로 멈춤, 끝없는 로딩 막기), 같은 가격 묻기는 `PCACHE` 로 한 번만. 끝나면 싼 순서, 가격 안 나온 소재는 뺌.
  2026-12-07 즉시 견적 창 다듬음(사용자): 기다리는 동안 `qloader`(돌아가는 표시 · '잠시만 기다려 주세요' · 지금 하는 일 4단계 · 움직이는 막대 · 빈 카드 3장), 결과는 소재별 카드(가격 오른쪽 · 단추 두 개 한 줄 · 맨 앞 '가장 저렴') — 비교 결과의 '모든 선택지'도 같은 카드. 견적 근거 `basisBox`(올린 파일 이름 · 용량 · 크기 · 부피 · 겉넓이 · 예상 무게 · 부품 · 수량 · 열린 면)를 견적 창(접힘)과 비교 결과(펼침)에. 휴대폰에서 가격 페이지가 옆으로 삐져나가던 것(한 줄 그리드 `1fr` → `minmax(0, 1fr)`, 수량별 표 min-width 제거), 영어 색 이름은 서버 `jlcColorKo` 가 한글로('Light Green' → '연초록'). 가격 페이지 첫 문단은 '합리적인 가격으로 견적을 제시합니다.' 한 줄. **손님 화면에 '제휴'라는 말을 쓰지 않는다**(사용자): 3D 페이지 · 글 · 견적 화면은 '공장 생산' · '공장', 견적 줄 설명은 방식만(예 'SLA 레진'). 바닥글 '제휴문의' · 양식 목록은 다른 뜻이라 그대로. 카드마다 '소재 설명' 펼침(`MATINFO` 특징 · 잘 맞는 곳 · 알아 둘 점 + `HOWINFO` 만드는 방식, 손님용 일반 이름으로 찾음)과 색 동그라미(`colorCss`, 연 · 진은 밝게 · 어둡게, 풀컬러 · 투명은 무늬). 계산 중에는 가격이 안 나온(불가) 줄을 숨기고 아직 값이 없는 줄은 '계산 중…'으로 보인다(끝난 뒤에만 빠진 소재가 정리됨 — '이 모델로는 불가'가 잠깐 뜨는 오해 막기).
  '이 소재로 문의' = 모델 파일이 붙은 짧은 창(`payNow(.., "quote")`, 질문 칸 `msg` → `lead.asks` · `askAt`) → 견적서 + 견적서의 추가 문의 상자. 긴 문의서로 보내지 않음(가격 없는 특수 소재 줄만).
  유어팀 직접 출력을 다시 켜면: 국내 택배비 `admin:price.ship`(그램당 단가 카드, 0 = 무료, 비우면 3,500 = `ownShip`)이 가격에 포함 · 견적서에 '국내 배송비' 줄 한 번.
- 2026-12-07 **출력소 입점(월 10,000원)** `[ven]`(사용자: 출력소들이 손님 요청을 받아 견적 · 모든 입점사에 보냄 · 네이버 SENS):
  출력소는 `/partners/`(공개 · 색인) 에서 3D 도구와 같은 구글 · 카카오 로그인(`acct:<id>` + `a.ven` 정보 · `a.vsub` 결제) → 신청서 → 토스 빌링 월 10,000원(`VEN`, 주문번호 `ven-`, `tgCharge(.., amount, item)` 공용) → 바로 요청 받기.
  매달 결제는 `/api/sub/renew` 끝의 `venRenewAll`(KV `vsub:` 목록), 해지하면 다음 결제일 전날(`until`)까지 받음. 목록 `ven:<id>`(ACCOUNTS KV). 사장님 '멈추기' = `ven.status:"off"`(관리자 구독 탭 '출력소 입점' 카드, `/api/admin/vendors`, 사장님만).
  견적 요청 `rfq:<번호>`(ADMIN KV, 60일): 문의 상세 '출력소들에 보내기'(`/api/admin/rfq`, 요청 글에 연락처 금지). **2026-12-07 사용자: 손님 바로 결제 · 견적서 창의 '다른 출력소 견적도 받기' 체크는 뺐다**(서버의 `rfq=1` 처리는 남아 있음) → `rfqOpen` 이 이용 중인 **모든** 출력소에 알림.
  출력소는 `/api/ven/rfqs` · `/api/ven/file`(모델 파일) · `/api/ven/bid`(마감 48시간, 메모에 연락처 금지) — **손님 연락처는 손님이 고른 출력소에만**. 손님 화면 `/rfq/<번호>-<열쇠>`(noindex, 견적 비교 · '이 출력소로 진행' → 출력소에 손님 이름 · 연락처, 손님에게 출력소 연락처). 견적서 `/q/` 에 비교 링크.
  알림 `venSend`: SENS 알림톡(템플릿 코드 KV `ven:kakao` {new, bid, pick}, 100명씩 한 번에) → 안 되면 문자(`smsSend`). 손님 '견적 도착' 알림은 처음 + 6시간에 한 번. 유어팀은 중개만(계약 · 결제 · 제작은 손님 ↔ 출력소, 화면에 적음), 중개 수수료 없음.
  2026-12-07 더함(사용자 '다 해줘'): 받을 소재 `ven.kinds`(VEN_KINDS: fdm · resin · nylon · metal · color, 비우면 전부) → 요청 글에서 `rfqKinds` 로 읽어 맞는 출력소에만(못 읽으면 모두) · 출력소 목록도 같게.
  손님 후기: 고른 뒤 `/rfq/…/review`(별점 1~5 + 글, 한 번) → 출력소 `ven.rv {n, sum}` · `ven.rvs`(최근 5) → 비교 화면에 ★ · 후기. 매일 `rfqCare`: 견적 0건 마감 → 사장님 알림(유어팀이 직접 연락), 고른 지 5~30일 → 손님 후기 부탁 문자 1번.
  관리자 카드에 이번 달 요청 수 · 요청당 평균 견적 · 고른 비율 · 0건 마감 · 후기 평균. 손님 동의 칸은 꺼진 채 시작(파일 공유 동의라 미리 켜지 않음), 파란 상자로 눈에 띄게.
  모집: 블로그 `2026-12-07-3d-printer-side-income` · `2026-12-07-3d-print-shop-get-orders`, 무료 3D 도구 첫 화면 '출력소이신가요?' 띠, 모든 페이지 바닥글 '3D 출력소 입점 신청'.
- 2026-12-07 **검색어 보강(SEO · GEO)**: 소량 생산 페이지에 '소량 프린팅 · 소량 제작 · 소량 출력 · 다품종 소량', 졸업작품 페이지에 '대학교 과제 · 공모전 · 졸업전시 출품물' — 제목 · 설명 · 첫 문단 정의문 · FAQ(→ FAQPage · llms.txt).
- 2026-12-07 **견적 비교에서 바로 결제**: 가격 페이지 비교 카드의 '바로 결제' → 이름 · 휴대폰 · 동의 → `POST /api/p3/instant`(multipart, 모델 3MF 첨부, IP 당 1시간 8번)
  → 문의(`funnel: instant-pay`, 상태 quoted) + 주문서 `qdoc`(부가세 포함 · 유효 3일 · `auto:1`) → `/q/<id>` 카드 결제(기존 흐름: 결제 완료 · 장부 · 알림).
  제휴 생산 가격은 서버가 `jlcPrice` 로 다시 계산, 직접 출력은 브라우저 값(관리자 최소 금액 이상 · 500만 원 이하)을 받고 결제 뒤 파일 검토(다르면 제작 전 연락 · 원치 않으면 전액 환불 — 주문서 안내문). 한국어 화면만.
- 2026-12-02: **모델 아카이브**(`/admin/archive/`, `tobe2111` 만) — 온등 106종 · 아득 JLC 24판을 사진 · 드라이브 폴더 · 업체 주문 메모(영 · 중)로 한 화면에.
  3D 파일은 구글 드라이브에 그대로 두고, 목록은 **비공개** `tobe2111/dino-kits` 의 `공통/모델아카이브/make_archive.py` 가 만든 `archive-data.json` 을
  페이지의 '목록 파일 올리기'로 KV `archive:data` 에 넣는다(`/api/admin/archive` GET · PUT). **이 저장소는 공개라 목록 · 사진 · 드라이브 주소를 여기 넣지 않는다.**
  자동 갱신: dino-kits 의 Actions `model-archive.yml` 이 재료(온등 관리대장 CSV · 사진, 아득 JLC 목록 · 부품표 · 사진)가 바뀔 때 목록을 다시 만들어
  `PUT /api/archive/ingest`(Authorization: Bearer = Pages Secret `ARCHIVE_KEY` = dino-kits Actions Secret `ARCHIVE_KEY`)로 보낸다. 열쇠가 없으면 꺼짐(503) · 목록만 바꿀 수 있음.
  온등 관리대장 · 통합 안내 문서는 드라이브에 있으니, 갱신 요청을 받은 세션이 드라이브에서 CSV · 사진을 받아 dino-kits `공통/모델아카이브/` 에 넣고 푸시한다.
- 2026-12-05: **쇼핑몰(온등 · 아득) 관리자 연결** — 쇼핑몰 자체는 다른 곳에서 만들고, 관리자 '쇼핑몰' 탭(`tobe2111` 만)에서 주문 · 상품 · 재고 · 마진을 본다.
  쇼핑몰 서버 → `POST /api/shop/ingest`(Authorization: Bearer = Pages Secret `SHOP_KEY`, 열쇠 없으면 503): `{type:"order"|"product"|"cost", data}` 또는 `{items:[…]}` → KV `shop:o:` · `shop:p:` · `prod:`.
  관리자에서 바꾼 상태 · 송장은 `GET /api/shop/ingest?since=밀리초` 로 쇼핑몰이 가져간다(관리자가 바꾼 상태는 다시 보내도 유지, 쇼핑몰의 취소 · 환불만 덮어씀).
  환불(2026-12-05): 쇼핑몰 탭 주문 줄 '환불' → `POST /api/admin/shop/refund {id, amount?, reason}` → 토스 `/v1/payments/{paymentKey}/cancel`(키 = `SHOP_TOSS_SECRET_KEY` 있으면 그것, 없으면 `TOSS_SECRET_KEY`, Idempotency-Key 로 두 번 환불 방지) → 상태 'refunded' · 쇼핑몰이 GET ?since 로 가져감. paymentKey 는 주문 `paymentKey` 또는 `pay` 의 마지막 '·' 조각. 부분 환불 지원.
  원가표에 판매가 · 결제 수수료 % · 판매자 부담 배송비 → 개당 남는 돈 = 판매가 − 부가세(1/11) − 수수료 − 배송비 − 원가. 상품과 원가표는 SKU 또는 이름으로 짝지음.
- 2026-12-05: **쇼핑몰 본체를 직접 만듦 — shop.ur-team.com (아득 · 온등)**. 같은 Pages `urteam-homepage` 의 `_worker.js` 가 shop 주소를 받는다([shop] 구역).
  - 페이지: `ur-team-site/shop/build-shop.mjs`(build.mjs 가 부름) → `dist/shop/**`. 링크는 `/shop/…` 으로 쓰고, shop 주소에서는 워커가 HTMLRewriter 로 `/shop` 머리를 뗀다.
    `ur-team.com/shop/` 으로도 같은 화면(도메인 연결 전 미리 보기). 정식 주소 · sitemap(`/shop/sitemap.xml`) 은 shop 주소. `check.mjs` 가 따로 검사.
  - 상품 자료: **비공개 dino-kits** 에서 `python3 ur-team-site/tools/shop_import.py <dino-kits 경로>` → `shop/catalog.json` + `assets/shop/**` 사진(webp).
    공개해도 되는 것만 옮긴다(3D 파일 · 드라이브 주소 · 업체 메모 금지). 아득: 승인 대기 · 사진 없는 판 제외, 온등: '3D 파일 없음' 제외. 새 판 · 사진이 생기면 다시 돌린다.
  - 디자인: 아득 = 어두운 박물관 전시실(명조 · 뼈색 · 호박색 · 표본 카드), 온등 = 밝은 한지색 바탕 + 어두운 정사각 사진 틀(2026-12-05 다시 다듬음: 둥근 창 틀 · 빛 번짐 없앰). `assets/shop/shop.css` 한 파일, 본 사이트 CSS 와 섞지 않음.
  - 가격 · 재고 · 판매: 관리자 → 쇼핑몰 탭에서 정함(KV `shop:p:<sku>`, 손님 화면은 묶음 `shop:pub` 만 읽음, `/api/shop/catalog` 30초 캐시). 배포 필요 없음.
    배송비 · 무료 기준 · 브랜드별 발송 안내 문구도 같은 탭(`shop:cfg`). 판매가 0 또는 판매 꺼짐이면 '출시 알림 받기'(→ 문의함, `funnel=shop-notify`).
  - 주문: `POST /api/shop/order`(서버가 가격 · 재고를 다시 계산, 결제 대기 2일 TTL) → 토스 결제창(v2, 카드) → `GET /api/shop/paid` 금액 · 주문번호 대조 후 승인
    → 결제 완료 · 재고 차감 · 장부 카드 매출(사업 '쇼핑몰 아득/온등') · 사장님 알림(모델 아카이브에서 찾은 공장 파일 이름 포함) · 손님 문자(알리고 열쇠 있을 때).
    관리자에서 송장 + '발송' 저장 → 손님 발송 문자 1번. 주문 조회 `/order/`(주문 번호 `YYMMDD-XXXX` + 휴대폰 뒷자리).
  - 관리자 주문 줄의 **공장 주문 준비**: 모델 아카이브(`archive:data`)에서 보낼 zip · 드라이브 폴더 · 조각 폴더 · 영/중 주문 메모 복사(1단계 반자동).
  - 남은 것(사용자): Pages 프로젝트에 사용자 지정 도메인 `shop.ur-team.com` 연결, 상품별 판매가 입력, 토스에 쇼핑몰 주소 · 업종(상품 판매) 확인,
    통신판매업 신고번호를 `site.json` → `shop.mailOrderNo` 에 넣기(꼬리말에 표시), 손님 문자용 알리고 열쇠.
  - 2026-12-05 **배송 현황 · 손님 알림 자동화**: 관리자에서 택배사 · 송장만 넣고 저장 → 저절로 '발송' + 발송 알림.
    배송 조회는 Delivery Tracker(`apis.tracker.delivery/graphql`, Pages Secret `TRACKER_CLIENT_ID` · `TRACKER_CLIENT_SECRET`, 국내 5개 택배사) — 손님 조회 때(20분 지난 것) · 관리자 화면 볼 때 · 매일 정기 작업 · `shop-track.yml`(2시간마다, `POST /api/shop/track` X-Cron-Key)이 받아 온다.
    '배송 완료'가 되면 주문 '완료' + 배송 완료 알림. 열쇠가 없으면 택배사 홈페이지 링크만 보인다.
    손님 알림 3종(주문 완료 · 발송 · 배송 완료)은 `_worker.js` 의 `SHOP_TPL`·`shopNotify`: 알리고 알림톡(Secret `ALIGO_KAKAO_SENDERKEY` + 관리자 쇼핑몰 탭의 템플릿 코드, KV `shop:kakao`) → 안 되면 문자. 주문마다 한 번씩(`o.nt`).
    **템플릿 문구를 고치면 카카오 검수를 다시 받아야 한다**(승인된 문구와 한 글자라도 다르면 알림톡이 실패하고 문자로 간다). `shop-track.yml` 의 정해진 시각 실행은 기본 갈래에도 있어야 돈다.
  - 2026-12-06 **출시 알림 · 간편결제 · 손님 취소 · 후기 · 구글 쇼핑 · 송장 일괄**:
    - 간편결제: 주문서 '결제 수단'(카드 · 간편결제 통합창 / 토스페이 · 카카오페이 · 네이버페이 바로 열기 = `card.flowMode: "DIRECT", easyPay`). 토스 계약은 유어딜과 같은 상점에서 이미 간편결제 사용 중(사용자 확인).
    - 출시 알림: 관리자에서 상품 판매를 **처음 켤 때** `shopLaunch` 가 문의함 `funnel=shop-notify` 신청자(메시지 끝 `(SKU)` = 그 상품, '… 전체' = 브랜드 첫 상품)에게 'open' 알림 → `lead.launchedAt`. 출시 알림 신청은 상담 엔진(카톡 상담 안내)으로 넘기지 않는다.
    - 손님 직접 취소: 상태 '결제 완료' · 송장 없음일 때만 주문 조회의 '주문 취소' → `shopRefund`(관리자 환불 단추와 공용) 전액 환불 · 상태 'canceled' · 재고 되돌림 · 장부 마이너스 매출 · 취소 알림.
    - 후기: 배송 완료 7~30일 사이 정기 작업이 'review' 알림 1번 → 주문 조회에서 별점 · 글(KV `shop:r:<sku>:<주문번호>`, 묶음 `shop:rv`) → 상품 페이지 '구매 후기' · 관리자 '가리기'.
    - 구글: shop 주소의 상품 페이지는 워커가 JSON-LD Product 에 지금 가격 · 재고 · 배송비 · 반품 7일 · 별점을 넣는다(`shopLdFix`). 머천트 센터 피드 `https://shop.ur-team.com/feed.xml`(판매 중인 것만, `dist/shop/products.json` 사용).
    - 송장 일괄: 관리자 '송장 한꺼번에 넣기' — 택배 접수 CSV 내려받기 → 택배사 결과 줄 붙여넣기(주문 번호, 없으면 휴대폰으로 찾음) → `PUT {bulk}`.
    - 알림톡 템플릿은 6종(paid · ship · done · open · cancel · review). 'open' · 'review' 단추 주소는 템플릿마다 다르다(관리자 화면에 적힘).
  - 2026-12-05 **저절로 돌아가는 일 · 쿠폰 · 교환반품 · 재입고**: `shopAuto`(shop-track.yml 2시간마다 · 매일 정기 작업)가
    결제 뒤 `cfg.make` 시간(기본 24) 지나면 '제작 중'(그 전까지만 손님 직접 취소) · `cfg.late` 일(기본 14) 송장 없으면 손님 'late' 알림 + 사장님 알림 ·
    한국 시간 8시 뒤 첫 실행에 사장님 아침 보고(KV `shop:daily` 로 하루 한 번, 할 일 없으면 안 보냄). 결제로 재고가 `cfg.low`(기본 2) 이하가 되면 사장님 알림.
    품절 상품 화면은 '재입고 알림 받기'(메시지 머리 `[쇼핑몰 재입고 알림]`) → 관리자가 재고 0 → 채움 저장 때 'restock' 알림. 알림톡 템플릿은 8종(+late · restock).
    쿠폰: KV `shop:cpn`(관리자 '할인 쿠폰' 카드), 주문서 `coupon` → 서버가 `cpnDisc` 로 다시 계산, 사용 수는 결제 때 +1, 무료 배송 기준은 할인 전 금액.
    교환 · 반품: 주문 조회 '교환 · 반품 신청'(`/api/shop/return`, 단순 변심 7일 · 파손 등 90일) → `o.ret` · 사장님 알림 · 관리자 '처리 완료'(전액 환불하면 저절로).
    `shopBusy` 는 주소마다 따로 센다. 사람 손이 꼭 필요한 것: 출력 · 포장 · 택배 접수(송장 자동 발급은 택배사 계약 API 필요).
  - 2026-12-05 **묶음 할인 · 결제 안내 · 제작 목록 · 네이버 쇼핑 · 관련 상품**:
    묶음 할인 `cfg.bundle {n, pct}`(n개 이상 pct%, 0 이면 끔, 서버 `bundleDisc` 가 다시 계산 · 쿠폰과 함께 씀 · 주문 `bdisc`).
    결제 안 한 주문서 → `shopAuto` 가 3~22시간 사이 · 한국 낮 9~21시에 'remind' 알림 1번(같은 번호로 그 뒤 결제했거나 더 새 주문서가 있으면 안 보냄, `cfg.remind`).
    알림의 `/cart/?re=주문번호&t=열쇠` → `/api/shop/resume` 이 장바구니 · 받는 분 정보를 채움. 알림톡 템플릿 9종(+remind).
    관리자 '오늘 만들 것'(결제 완료 · 제작 중 · 송장 없음을 상품 · 색상별로 묶음, 인쇄). 주문 조회에 카드 영수증 링크.
    네이버 쇼핑 EP 3.0 `https://shop.ur-team.com/naver.tsv`(판매 중 · 재고 있는 것만, 10분 캐시) — 쇼핑파트너센터 입점은 사용자 몫.
    아득 상세 아래 '같은 시대의 표본' 먼저 보여 주는 관련 상품.
  - 2026-12-06 **주문 제작 · 후기 감사 쿠폰 · 선물 · 공유 그림 · 자주 묻는 질문 · 부자재**:
    주문 제작: 상품 `mto`(관리자 상품 줄 '주문 제작') → 재고 0 이어도 판매, 화면 · 조회에 `cfg.mtoDays`, 주문 `o.mto`, 검색엔진 BackOrder · 네이버 목록 포함.
    후기 감사 쿠폰: `cfg.rvCpn {type, v, days}`(v 0 이면 끔) → 후기 저장 때 `rvCpnMake` 가 한 번 쓰는 `THX…` 코드(`auto:1`, 관리자 쿠폰 표에서는 한 줄 요약) · 조회 화면에도 보임.
    선물: 주문서 '선물로 보내요' → `o.buyer` = 보내는 분(알림 · 조회), `o.to` = 받는 분(배송 · 택배 접수 파일), `o.gift {msg, wrap}`, 포장비 `cfg.gift.wrap`(→ `o.wrapFee`).
    공유 그림: `tools/shop_og.py` → `assets/shop/og/<브랜드>-<slug>.jpg`(1200×630, 사진이 바뀌면 다시 돌림), build-shop 이 있으면 og:image 로 씀.
    자주 묻는 질문: 상품 페이지 `faq()`(상품표 사실 + 쇼핑몰 규칙만) · 안내 페이지 + FAQPage.
    부자재: KV `shop:mat`(관리자 '부자재 · 다시 주문') — 주문 1건 · 상품 1개 · 브랜드 · 상품별 쓰는 양 → 결제 때 `matTake` 가 빼고(`o.mat`), 결제 완료 상태에서 전액 취소면 `matBack`.
    최근 쓴 양으로 며칠치 → 알림 기준 이하 또는 '주문 걸리는 날 + 3일' 안이면 사장님 알림 1번 + 아침 보고. '들어옴'으로 채움(장부 매입 선택). 실제 구매 · 결제는 사람이 한다.
  - 2026-12-06 **출시 점검표 · 매출 보고 · 상자 QR · 세트 · 유입 경로 · 단골 손님**:
    출시 점검표(관리자 쇼핑몰 탭 맨 위): 결제 · shop 주소 접속(`shop:seen`, shopHostServe 가 1시간에 한 번) · 판매 상품 · 통신판매업(`dist/shop/meta.json`) · 원가표 · 문자 · 알림톡 · 배송 조회 · 정기 작업(`shop:autoAt`) · 부자재.
    매출 · 마진 보고: 달별 결제 금액 − 환불 − 부가세 1/11 − 수수료 %(브라우저에 기억) − 원가표 원가 − 부자재(값 ÷ 묶음) − 택배비, 상품별 · 들어온 곳별. 화면에서만 계산(서버 저장 없음).
    상자 QR: `tools/shop_qr.py`(segno) → `assets/shop/qr/<브랜드>-<slug>.svg` = `https://shop.ur-team.com/k/<브랜드>/<slug>/`(noindex 상자 안내: 부품 · 조립 그림 · 후기 · 교환). 인쇄 `/card/adeuk/` · `/card/ondeung/`(A4 2×4). **주소를 바꾸면 이미 인쇄한 카드가 죽는다.**
    세트: KV `shop:set` `{SET-xxx:{n,d,price,on,b,c,items:[{sku,q,n,i}]}}` → 묶음 `pub.sets`. 주문 줄은 `parts` 를 갖고, 재고 · 부자재 · 공장 파일 · 후기 · 제작 목록은 `shopFlat`/`flat` 으로 구성품을 펼쳐 쓴다.
    유입 경로: shop.js 가 `utm_source` · 리퍼러 · `/k/`(=box) 를 30일 기억 → 주문 `o.ref`. 소식 동의 체크 → `o.mkt`(시각). 단골 손님 카드는 결제 주문을 휴대폰으로 묶고 동의 2년 안 번호만 복사.
  - 2026-12-06 **세금 자동화**(관리자 → 세금 계산): 과세 유형 등 설정은 장부 `admin:ledger` 의 `tax` 에 저장. 매일 정기 작업 `taxAuto` 가
    신고 · 납부 마감(부가세 1/25 · 7/25, 예정고지 4/25 · 10/25(일반만), 종합소득세 5/31) 14일 · 3일 전 · 당일에 사장님 알림(장부로 낸 대략의 금액, KV `tax:rem:`),
    매달 2일부터 지난달 토스 정산(`/v1/settlements`, 수수료 = amount − payOutAmount, 시험 키 제외)을 장부 매입 1줄(`auto: "fee:YYYY-MM"`, 증빙 세금계산서)로 기록(KV `tax:fee:`).
    '신고 자료 내려받기'는 기간별 증빙 합계 + 자세한 줄 CSV. 실제 신고 · 납부는 사람이 홈택스에서(카드 · 결제대행 매출은 홈택스에 이미 있음).
  - 2026-12-06 **외주 생산 매입 자동 기록 (JLC · 그 밖의 해외 · 국내 업체)**: 문의함 외주 주문(`lead.ext`: `v` 업체 · `dom` 국내 · `ev` 증빙 · `krw · duty · cvat`)과 쇼핑몰 '공장 주문 준비'(`o.fab`)에 업체 주문 번호 · 금액을 넣으면
    `jlcBook` 이 장부 매입 줄(`auto "fab:<번호>"`)을 만들거나 고친다. 해외: 부가세 0 · 카드, 원화가 없으면 오늘 환율 추정, 관세 · 수입 부가세는 `auto "fabv:<번호>"`(수입세금계산서). 국내: 부가세 포함 원화를 1/11 로 나누고 고른 증빙.
    누적 USD 는 JLC(해외)만 KV `jlc:usd` 에 — $400 은 JLC 가 3D API 재신청 기준으로 정한 금액(한눈에 막대 · 넘으면 알림 1번 `jlc:alert400`). 쇼핑몰 주문 하나에 업체 주문 1개만 기록된다.
    JLC 등에서 주문 내역을 받아 오는 공개 API 는 없음 — 번호 · 금액 입력은 사람이 한다.
  - 2026-12-06 **장부 덮어쓰기 막기**: `/api/admin/data` PUT 은 서버에만 있는 줄(서버가 적은 카드 매출 · 수수료 · JLC 매입)을 합쳐 남기고, 화면에서 지운 줄은 `DB.del` 로 알려 뺀다. 백업 불러오기만 `replace` 로 통째로 바꾼다.
  - 2026-12-06 **명세서 가져오기 · 토스 대조 · 주간 백업 · 고장 감시 · 출력 계획 · 사진 후기 · 업체 여러 곳**:
    명세서: 관리자 → 장부 → '카드 명세서 · 통장 내역 한꺼번에 넣기'(CSV · 붙여 넣기, EUC-KR 자동, **파일은 브라우저 안에서만**). 가게 규칙 `DB.rules`(장부와 함께 저장) · 중복 막기 `row.imp` · 토스 정산 입금은 뺌.
    토스 대조: `tossRecon`(정산 `tossSettle` 공용) — 주문 번호별 토스 결제 ↔ 장부 메모 '토스 결제 <번호>' 매출. 빠진 것(예: 3D 도구 구독)은 `auto "rec:<번호>"` 로 채움(50건 넘으면 알림만), 취소 · 환불은 대조 안 함.
    매달 3일 `taxAuto` 가 지난달을 한 번(KV `tax:rec:`, 끄기 = 세금 탭 `tax.recon`), 수동은 세금 탭 '토스 ↔ 장부 대조'(`/api/admin/recon`, 장부 권한).
    백업: `bkAuto` 6.5일마다(매일 정기 작업 · shop-track) KV `bk:<날짜>` 91일, 700건까지(넘으면 알림). 설정 · 백업 → '자동 백업'(사장님만, `/api/admin/backup`): 내려받기 · 장부 되돌리기 · 지금 백업.
    고장 감시: 결제 실패(토스 failUrl 의 code → `/api/shop/fail`, 결제 승인 실패)를 KV `shop:fail:<날짜>` 로 세어 하루 3번째에 알림(손님이 닫은 것 제외), 결제가 `cfg.quiet`(기본 7)일 없으면 알림 1번,
    shop-track.yml 첫 단계가 홈 · /shop/ · /api/shop/catalog 를 열어 보고 안 열리면 실패 → GitHub 실패 메일(기본 갈래에 있어야 정해진 시각에 돈다).
    출력 계획: '오늘 만들 것' 아래, 상품별 1개 출력 시간 KV `shop:ptime` × 수량 + 원가표 '자체 출력' g, 프린터 수(이 기기 기억)로 끝나는 때.
    사진 후기: 손님 브라우저가 1280px JPEG 로 줄여 3장까지 → KV `shop:rp:<주문번호>-<n>`(그림 그대로, 가린 후기 사진은 404) · `/api/shop/rphoto?id=`.
    업체 여러 곳: 쇼핑몰 주문 `o.fabs[]`(옛 `o.fab` 은 저절로 옮김, 10개까지, 같은 번호 = 고치기, `del` = 지우기 → 장부 줄 · JLC 누적도 뺌). jlc:usd 열쇠는 `shop:<주문>` 또는 `shop:<주문>:<업체 번호>`.
  - 2단계(JLC 3D API 승인 뒤): `shopPaid` 의 공장 주문 자리에서 견적 → 주문을 이어 붙인다. 실제 돈이 나가므로 관리자 설정으로 켜고 끄게 만든다.
- **2026-12-22 사용자 결정: 3D프린팅 페이지 · 글에 금액을 적지 않는다**("금액대를 넣는건 오히려 안좋지 않나" → "전체 모두"). 가격표 · 견적 예시 · '만 원대부터' 모두 뺐다. 비용이 오르내리는 조건 · 배수 · 기간으로 설명하고 금액은 즉시 견적 도구만 보여 준다. 다시 넣지 말 것(AI 3D 월 구독 · 출력소 입점 요금은 상품 가격이라 그대로).
- 2026-12-07 **가격 기준 + 견적 비교를 한 장으로 합침**(사용자 요청): `/3d-printing/price/` = 맨 위 견적 비교 도구(`data-compare`, `app:true`) → 가격 기준 설명(`#calc`) → 비교 설명 → FAQ 12개. `/3d-printing/price-compare/`(한/영)는 site.json redirects 로 301. 영문은 `/en/3d-printing/price/`.
  아래 줄의 price-compare 설명은 지금 price 페이지 이야기다.
- 2026-12-07 **3D프린팅 외주 견적 비교** `/3d-printing/price-compare/`(한/영, `_routes.json` 제외 목록에 추가): 파일을 올리면 '견적 비교 중…' 단계(실제로 하는 일: 모델 분석 → 유어팀 장비 가격 → 제휴 공장 소재 → 배송 · 관부가세 비교 → 고르기) 뒤
  추천(+최저가) · 최저가 · 가장 빠름 · 나일론 · 금속 최저가 카드와 전체 표 → '이 견적으로 상담 신청'(문의서 채움). 코드는 `p3-tools.js` 의 `runCompare`(`[data-compare]` 페이지에서만).
  **비교 대상은 유어팀의 선택지(직접 출력 · 제휴 생산 · 배송)뿐 — 다른 업체 가격을 지어내지 않는다**(사용자와 합의, 표시광고법). 실제 다른 업체 견적은 나중에 사람이 확인한 공개 정보로만 넣는다.
  검색어 방향: '3D프린팅 외주 · 외주 견적 · 출력 의뢰 · 업체 추천 · 출력소' + '가격을 숨기지 않는 즉시 견적'(차별점). '가격 · 비용'은 `/3d-printing/price/` 몫(겹치지 않게).
  글: `2026-12-07-3d-printing-price-compare`(가격 비교 · 실제 예시 숫자), `2026-12-07-3d-printing-outsourcing-guide`(외주 맡기는 5단계). 장비 수는 62대(다른 세션이 바꿈), 투명 레진은 직접 출력이라 JLC 목록에서 8001 제외.
- 2026-12-06 **3D 의뢰 후기**: 발송 · 완료 3D 주문(문의함 lead)에 손님이 주문 조회(`/order/`, 견적 번호 + 연락처 뒷자리)에서 별점 · 글 · 사진 3장 · 공개 동의 → KV `p3:r:<번호>`(기본 숨김).
  사장님(`tobe2111`)만 관리자 문의함 '3D 의뢰 후기' 카드에서 공개 · 숨김 · 지우기, 공개분만 묶음 → `GET /api/p3/reviews` · 워커가 `/3d-printing/` HTML 의 FAQ 앞에 '실제 의뢰 후기' 를 끼움(0개면 구역 없음, 검색엔진 별점 JSON-LD 는 일부러 안 넣음: 자기 평가 정책).
  매일 정기 작업이 발송 · 완료 5~30일 주문에 후기 부탁 문자 1번(알리고 열쇠 있을 때). 그래서 `_routes.json` 은 `/3d-printing/` 메인만 워커를 거치고 하위 페이지는 하나씩 제외 — 새 하위 페이지를 만들면 제외 목록에 한 줄 추가.
- 2026-12-27 **3D 뷰어 화면 정리**(사장님 '너무 번잡' → 시안 보고 진행): `/3d-viewer/` 만 `TIDY`(p3-tools.js `tidy()`, CSS `.tl--tidy`). 만들어 둔 단추를 네 칸(검사 · 재기 · 보기 · 부품)으로 옮겨 담아 **한 칸만** 보인다. 새 기능은 단추를 늘어놓지 말고 맞는 칸의 한 줄로 넣는다.
  자동 검사 결과 한 줄은 '고칠 곳'(파일을 고쳐야 하는 것)과 '확인해 볼 곳'(받침 등)을 나눠 말하고, 하자가 없어도 '출력할 수 있다'고 단정하지 않는다. **문의 단추(`.tl__cta`)는 휴대폰에서 늘 보여야 한다**(사장님 '문의 유도는 필수'). 같은 날 변환기 · 무료 도구에도 넓힘(`LITE`): 결과 한 줄 → 그 도구의 할 일(`.tl__job`, 형식 · 내려받기 · 검사표) → '모델 자세히 살펴보기'(네 칸을 접은 것). 만들기 도구(`MADE`)의 얇은 획은 '고칠 곳'으로 세지 않는다. 영문 가격 페이지(`data-compare`)는 예전 그대로.
- 2026-12-28 **3D프린팅 첫 화면 견적 = 소재 고르기**(사장님이 시안에서 고름: '소재 고르기' + 용도 단추): `/3d-printing/` 만 `PICK`(`[data-pick]`, p3-tools.js `pickRun` · `pickDraw`, CSS `.pk`). 팝업 · 추천 카드 · 전체 표를 없애고, 용도 단추 → 소재 한 줄씩 → 고른 소재 금액과 '이 소재로 문의하기 · 바로 결제' 한 곳(휴대폰은 화면 아래 고정).
  **같은 금액 · 문의 단추를 여러 번 되풀이하지 않는다.** 움직임은 누를 때와 값이 바뀔 때만. A/B 의 gate 쪽은 같은 자리에 연락처 칸이 나온다. 다른 도구의 견적 창(`openQuote`)은 그대로.
- 2026-12-30 **3D 도구 오류 검사**(대표님 '같은 오류가 다시 손님 화면에 나오지 않게'): `ur-team-site/tools/tool-errors.mjs` 가 깨진 파일 15가지 · 이상한 숫자 · 접힌 화면에서 밀기를 **모든** 3D 도구(한/영)에 실제 크롬으로 해 본다. 자동 검사 '3D 도구 오류 검사'(열두 묶음)가 실패하면 합치지 않는다.
  새 도구 페이지는 저절로 대상이 된다. 손님에게 오류 글을 보일 때는 `e.message` 를 그대로 붙이지 말고 `window.p3Why(e)` 를 쓴다. 손님 화면에서 새 오류가 나오면 그 파일 모양을 `BAD` 목록에 더한다.
- 2026-12-28 **크기만 넣는 견적 계산기** `/3d-tools/size-quote/`(사장님이 시안 보고 진행): `assets/js/p3-size.js` 가 고른 모양(덩어리 · 통 · 판 · 피규어)을 그 크기의 STL 로 만들어 즉시 견적(`/api/quote/*`)에 그대로 넣는다. 가격표를 따로 두지 않는다(마진 · 환율은 즉시 견적 설정 그대로).
  처음은 단추, 그 뒤에는 값을 바꾸면 저절로 다시 계산. 수량만 바꾸면 다시 올리지 않는다. 금액이 안 나오면 문의 칸으로. 견적 기록에는 '크기 계산기 (모양)'으로 남는다. 모양 검사 `tools/size-quote.test.mjs`.
- 2026-12-28 **합친 뒤에는 실제 배포까지 확인한다**: PR 미리보기가 성공해도 합친 커밋의 'Cloudflare Pages' 만 따로 실패할 수 있다(#1030, 내용은 미리보기와 같았음). 합친 커밋의 check-runs 에서 'Cloudflare Pages' 가 success 인지 보고 사이트를 열어 본 뒤에 '반영됐다'고 말한다. 실패하면 그 뒤의 다음 반영 때 함께 올라간다.
- 2026-12-28 **네이버 원고**(대표님): 첫머리는 답부터, 끝은 대표님이 고른 문의 안내(카카오톡 · 홈페이지 견적)를 글자 그대로. 자세한 규칙은 `ur-team-site/docs/네이버-올리기-도우미.md`.
- 2026-12-25 **공룡 3D 화면 규칙**(사장님 확인): 상품 페이지(`adeuk.js` `fitCam`) · 3D프린팅 페이지(`site.js` `fit`) 모두 머리가 왼쪽인 옆모습 + 머리 쪽 20도에서 시작, 화면의 80~85%를 모형 크기로 계산해 채우고, 한 바퀴 대신 좌우로만(±15도) 움직인다.
  머리 방향은 모형 파일의 부위 번호(0 머리, 3 꼬리)로 저절로 알아낸다. 비교용 휴대폰은 '휴대폰과 비교' 단추로만. 3D프린팅 페이지의 `data-size` 글자는 쇼핑몰 `catalog.json` 의 크기와 같게(한/영).
- 2026-11-30: 관리자 계정(`tobe2111` · 추가 계정 모두) 3D 도구 무제한 — 관리자 로그인 때 1년짜리 `ut_owner` 쿠키(Domain=ur-team.com, 서명 열쇠 = 관리자 비밀번호에서 나온 값)를 남기고 `/api/tools/use` · `/api/me` 가 통과시킨다.
  관리자 → 설정 · 백업 → '3D 도구 무제한' 카드에서 기기별로 켜고 끈다. 비밀번호를 바꾸면 모든 기기에서 풀린다.
- 2026-11-30: GitHub Secret `TOOLS_CRON_KEY` 확인 — 수동 실행 응답 200(키 일치). 정기 작업은 **기본 갈래**(seocho)에 있어야 돌아서 `tools-sub-renew.yml` 을 그 갈래에도 넣음.
  토스 답변: 자동결제에 간편결제(네이버페이 · 토스페이)는 **불가** → 간편결제는 30일 이용권(일반 결제창)으로만.
- 2026-12-24 **3D 업무 현황**(관리자 탭 `p3b`, 권한 inbox 또는 p3): 3D 의뢰만 문의 · 견적 → 입금 대기 → 모델링 → 제작 준비 → 제작 중 → 해외 배송 → 국내 배송 → 완료. 단계 나누기는 화면 `b3Stage`, 자료는 `/api/admin/leads?board=1`(견적서 결제 기록 `l.q`),
  `POST /api/admin/p3board {op}`: `sync`(JLC · 택배 읽기만, 1분에 한 번, KV `p3b:jlc`) · `bank`(계좌이체 입금 확인 → 문의 paid + 견적서 paidAt · 계좌이체, 카드 이중 결제 막음) · `unbank`(되돌리기). 모델링 단계는 `lead.md`(todo · doing · check · done). 입금 확인은 장부에 적지 않는다(매출은 '완료 처리'에서 한 번).
  하청 업체(FDM 은 보통 대학교 한 곳): `lead.sub {v, st: send|make|got, due}` · 목록 KV `p3b:shops`(화면에서 넣음, `fdm:1` = FDM 기본). **업체 · 담당자 실명은 공개 저장소에 적지 않는다.** 손님 화면에도 안 나감.
- 2026-12-24 **관리자 촘촘한 화면**(사용자: 세련되게 · 컴팩트 · 스크롤 적게 · 겹치는 것 없애기): 한 메뉴 안의 카드는 쌓지 않고 제목 옆 작은 탭으로 나눠 보인다 — `admin/index.html` 의 `SUBS`(메뉴별 탭 이름 · 카드) · `subTabs`. 새 카드를 만들면 `SUBS` 에 넣는다(안 넣으면 제목으로 저절로 탭이 생김). 카드의 첫 설명 글은 제목 옆 물음표 안으로 들어간다.
- 2026-12-24 **주문별 할 일은 지금 할 단계 하나만**: `tdDraw` 가 첫 번째 안 끝난 단계만 크게(`.td-now`) 보이고 나머지는 접힘(`.td-more`, 인쇄 때는 모두 펼침). 휴대폰 표는 `table.mcard.ml` + `td[data-l]`(이름표) · `.ml-t`(제목)이면 카드가 된다. 원가 기록은 목록 먼저, 쓰는 칸 `#kaFold` 는 접힘.
  3D 업무 현황은 한 줄에 한 건 표(`b3Row`, 할 일 단추 = `b3Act`). JLC 합계 · 잔액은 그 표 아래 한 곳에만 둔다. JLC 3D 주문은 아득 키트 · 쇼핑몰 것까지 **모두** 표에 한 줄씩(`b3JRow`, 서버 `p3bSnap` 이 단계 · 출발 · 국제 송장을 물음, KV `p3b:jlc`, 받음 = `p3b:jgot`, 부품 목록 `p3b:jp`, 펼친 줄의 부품별 단계 `op jd` → `p3bDetail` · KV `p3b:jd:<번호>` 10분, 국제 배송 `p3b:itrk` = Delivery Tracker 열쇠가 있을 때, 납기 = `lead.pdue`, 하청비 = `lead.sub {cost, ev, paid}` → `subBook` 이 장부 `auto "sub:<문의>"` 한 줄) — 문의에 이어진 것만 그 문의 줄로 합친다(한눈에 · 즉시 견적에서 뺌). 요약 숫자를 두 곳에 두지 않는다.
- 남은 것: 구글(`GOOGLE_CLIENT_ID` · `GOOGLE_CLIENT_SECRET`) 또는 카카오(유어딜 앱 `KAKAO_REST_API_KEY` · `KAKAO_CLIENT_SECRET`) 로그인 키,
  GitHub Actions Secret `TOOLS_CRON_KEY`(= `CRON_KEY` 와 같은 값). 설정 상태는 관리자 → '구독' 탭 맨 위 줄에서 보인다.

- 2026-12-21 **kit-cost v2 · TR v0.9.5**: dino-kits kit-cost.json `v:2, basis:"bones_only"`(cost = 뼈만) 받음 — `plate_est_usd` → `plate`(참고), `parts_krw_est` → `partsEst`(사장님 부품값이 비면 이 어림 → 없으면 부자재 카드). TR 판매판 v0.9.5(dino-kits #149): SKU 는 `SKU_SAME` 으로 옛 `ADEUK-TR-v0-9-3(-140)` 그대로(가격 · 주문 · 후기 · 피드 안 끊김), ST 140 v12.1 도 같음. TR 100% 사진은 dino-kits #145 로 상품표가 v0.9.5 를 가리켜 `KEEP_PHOTOS` 는 비움. 12-21 판매판 맞춤(dino-kits #152 · #153): AK v1.5r2 · AK 140 v1.5_140r3 · GG 140 v1.6.1_140 · ST v12.1.1 · VR v9.5 도 `SKU_SAME` 으로 옛 코드 그대로, VR 사진이 v9.5 로 바뀌어 옛 사진으로 만든 색 미리보기는 지움. 받침판 크기 글은 `plMm`(괄호 앞에 mm), 2조각 판은 상자 목록에 '(2조각, 끼워 맞춤)'.

- 2026-12-21 **실결제 시험(사장님 승인)**: 숨김 상품 `TEST-PAY`(1,000원, 배송비 0, `PAYTEST_UNTIL` 12-28 까지만) — 서버 `shopPubGet` 이 끼워 넣고, 페이지 `/shop/test-pay/`(noindex, 사이트맵 · 피드 없음). 시험이 끝나면 PAYTEST 코드 · 페이지 · shop.js 의 TEST-PAY 줄을 지운다. 토스 웹훅 받은 기록 KV `shop:hooklog`(최근 30건) → 관리자 쇼핑몰 탭 '토스 웹훅 받은 기록'.

- 2026-12-21 **주문서 개선(사장님 요청)**: ① 토스 결제위젯 — Pages Secret `SHOP_TOSS_WIDGET_CLIENT_KEY`(gck) · `SHOP_TOSS_WIDGET_SECRET_KEY`(gsk) 둘 다 있으면 `/api/shop/catalog` 의 `wck` 로 주문서에 카드 + 간편결제 목록을 그리고(`tw()`), 주문 `o.w` 는 승인 · 웹훅 조회 · 환불을 gsk 로(`shopTossEnv`). 열쇠가 없거나 못 그리면 예전 '결제 수단' 고르기. 해외 주문은 예전 결제창. ② '모두 동의' 칸. ③ 주문서 기억(localStorage `ur-shop-form`, 하루, 결제 완료 화면에서 지움). ④ 카카오 · 구글 로그인(3D 도구 계정 `/api/auth/*/start?next=/shop/cart/`, 쿠키는 ur-team.com 에만이라 shop 주소에서는 ur-team.com/shop 으로 돌아옴) → `/api/shop/me` 가 이름 · 이메일 · 지난 배송지(KV `shop:me:<계정>`, 결제 때 저장, 주문 `o.acct`). 구글은 열쇠가 없어 지금 안 보임, 카카오는 휴대폰 번호를 주지 않음.

- 2026-12-23 **문의서 이메일은 선택, 휴대폰은 필수**(사장님): 글 · 소재 페이지 끝의 짧은 문의서(build.mjs `p3Ask` · 글 끝 상담). 서버 `leadIn` 도 휴대폰만 있으면 받고, 잘못 적은 이메일은 버리지 않고 내용에 '[이메일 확인 필요]'로 남긴다. 상담 페이지 · 3D 첫 페이지의 긴 문의서와 즉시 견적 · 바로 결제 창은 견적서를 보내야 해서 이메일 필수 그대로. 표 안 링크는 모두 밑줄(site.css). 모양도 같은 날 사장님이 시안으로 고름: 흰 바탕 · 밑줄 칸 · 네 칸(만들고 싶은 것, 이름, 연락처, 견적서 받을 이메일). 이름은 필수, 이메일만 비워도 됨. 그림 · 상자 · 저절로 움직이는 효과를 더하지 않는다('어수선하다'). 상담 페이지 · 3D 첫 페이지의 긴 문의서도 같은 모양(`qform`, 나머지 칸은 접어 둔 `.fmore`)이고 이메일만 필수 그대로.

## 스타일시트를 합칠 때 (읽지 않고 넘어가면 화면이 죽습니다)

`cloudflare/public/css/app.css` 는 **한 파일 6천 줄**입니다. 여러 갈래가 동시에 이 파일을
고치고 리베이스에서 만나면, 충돌을 대충 "양쪽 다 남기기"로 풀 때 **닫는 `}` 하나가 사라집니다.**
그러면 그 아래 규칙이 전부 무시됩니다 — 에러도, 경고도 없습니다.
라이브에서 관리자 화면이 통째로 스타일 없이 뜬 사고가 이 원인으로 **두 번** 났습니다.
"바뀐 게 없다"로 보이지, "깨졌다"로 보이지 않기 때문에 며칠씩 못 찾습니다.

그래서 이 파일이 얽힌 충돌은 이렇게 풉니다.

1. **`git checkout --theirs`/`--ours` 로 통째로 고르지 않습니다.** 한 규칙씩 눈으로 봅니다.
2. 합친 직후 **반드시** 돌립니다 — 괄호 균형·중첩 깊이·파일이 규칙 중간에서 끝났는지를 봅니다:
   ```bash
   node --experimental-sqlite --test cloudflare/test/csshealth.test.js
   ```
   이 검사는 몇 번째 줄에서 어긋났는지를 알려 줍니다. 실패하면 **그 줄부터** 봅니다.
3. 같은 화면 폭(`@media`)을 두 곳에서 손보지 않습니다. 앞 벌이 준 값을 뒤 벌이 지우는 사고가
   실제로 났습니다(모바일 콘솔 메뉴가 29px 까지 줄어듦). 겹치면 **한 덩어리로 합칩니다.**
4. 색·크기를 바꿨으면 `node --experimental-sqlite cloudflare/scripts/a11y.mjs` 도 돌립니다.
   배포 검사(`npm test`)는 브라우저가 없어 이걸 못 잽니다.

가능하면 애초에 **한 번에 한 갈래만** 이 파일을 고칩니다.

## Notion 업데이트 규약 (구현이 끝날 때마다)

**기능 구현·수정을 완료하고 커밋한 뒤에는, 같은 턴에서 Notion 도 갱신합니다.**
Notion MCP(`mcp__Notion__*`)가 연결돼 있지 않으면 건너뛰고 그 사실을 사용자에게 알립니다.

### 독자는 비개발자입니다 — 이게 가장 중요한 규칙

이 워크스페이스의 제품 문서는 **입사한 기획자 신입이 서비스를 이해하려고 읽는 온보딩 자료**입니다.
개발자가 읽는 문서가 아닙니다. 그래서 Notion 에 쓸 때는 저장소에 쓰는 것과 어조를 바꿉니다.

| 쓰지 말 것 | 대신 쓸 것 |
| --- | --- |
| 파일 경로 (`src/kinds.js`), 함수·표 이름 | 그 코드가 하는 일을 사람 말로 |
| `kind=franchise`, `associations.preset` | "조직 유형", "업종 프리셋" |
| Ed25519, SSRF, WCAG AA, LCP | "서명을 잠근다", "남의 서버를 찌르지 못하게", "글자가 읽히는지", "첫 화면이 뜨는 시간" |
| 기능 나열 | **누가 · 왜 · 무엇이 좋아지나** |

반드시 담아야 할 것: 어떤 문제를 푸는가 · 누가 사는가 · 돈은 어떻게 받나 · 화면 흐름 ·
**정직한 한계**(안 되는 것을 적어야 영업이 사고를 안 칩니다).
용어를 처음 쓸 때는 그 자리에서 한 번 풀어 씁니다.

온보딩 허브: `https://app.notion.com/p/3bb0adee652b81aebaf3e0ff607c7d3d`
(제품 구성이 바뀌면 여기 `세 제품 비교`·`용어 사전`·`지금 어디까지 왔나` 절도 함께 고칩니다.)

### 1. 마일스톤 한 줄 추가 — `개발 및 제작 관리` DB

`data_source_id`: `2e30adee-652b-810e-8f87-000b403bf909`

| 속성 | 넣을 값 |
| --- | --- |
| `이름` | 커밋 제목과 같은 어조로 — 무엇이 좋아졌는지가 보이게 |
| `상태` | `완료` (진행 중이면 `진행 중`, 착수 전이면 `시작 전`) |
| `기한` | `date:기한:start` = 완료일 (`YYYY-MM-DD`) |
| `제품` | 아래 제품 페이지 URL 배열 — 여러 제품에 걸치면 여럿 |
| `담당자` | `["8bf51a1f-e0da-4589-bcf9-cf5fb747bd9e"]` |

본문에는 **무엇을 왜 고쳤는지**를 적습니다. 커밋 메시지를 그대로 옮기지 말고,
사용자·수익에 무엇이 달라지는지가 읽히게 씁니다. 실측한 숫자가 있으면 반드시 넣습니다.

**Notion 에 실제로 적었으면 커밋 메시지 끝에 트레일러를 답니다:**

```
Notion-Logged: yes
```

GitHub Actions(`.github/workflows/notion-sync.yml`)가 사람이 직접 푸시한 작업도 Notion 에
남기는데, 이 트레일러가 있는 커밋은 건너뜁니다. **Notion 에 못 적었으면(MCP 미연결 등)
트레일러도 달지 않습니다** — 그래야 Actions 가 대신 남깁니다.
트레일러를 빠뜨리면 줄이 두 개 생기는데, 그 편이 낫습니다. 중복은 눈에 보여 지울 수 있지만
누락은 아무도 모릅니다.

한 번의 작업이 커밋 여러 개로 쪼개졌더라도 **의미 단위로 한 줄**만 만듭니다 — 커밋 수만큼 줄이 늘면
타임라인이 못 쓰게 됩니다.

### 2. 제품 페이지 본문 갱신 — `제품 목록` DB

기능이 늘거나 사양이 바뀌면 해당 제품 페이지의 `## 무엇이 되는가 (기능)` 절도 함께 고칩니다.
안 되던 게 되면 `## 알아둬야 할 한계` 에서 그 줄을 지웁니다 — 낡은 한계를 남겨두면
영업이 팔 수 있는 걸 못 팝니다.
(`notion-update-page` 의 `update_content` 로 해당 부분만 교체 — 전체 덮어쓰기 금지)

| 제품 | 페이지 URL |
| --- | --- |
| 상인회 홈페이지 (멀티테넌트) | `https://app.notion.com/p/3bb0adee652b81bc8e1fedeeaa4c9de0` |
| 전자계약 (e-Sign) | `https://app.notion.com/p/3bb0adee652b814483a5e5cd069745f3` |
| 모집 랜딩 + 상담 DB | `https://app.notion.com/p/3bb0adee652b81abb2b5d0e389a9d729` |

`data_source_id`: `2e30adee-652b-8145-a525-000bec085d5a`

두 DB 모두 **유어팀 메인페이지**(`2e30adee-652b-81bd-9ba4-df065fe6f39e`)와
**제품 & 서비스** 페이지에 인라인으로 걸려 있어, 여기만 채우면 두 화면에 함께 뜹니다.

### 하지 말 것

- 새 페이지·새 DB 를 임의로 만들지 않습니다. 위 두 DB 안에서 해결합니다.
- `상태`(제품)를 마음대로 `판매 중` 으로 올리지 않습니다 — 판매 여부는 사용자가 정합니다.
- 확인하지 않은 성능·매출 숫자를 적지 않습니다.

## 테스트

```bash
node --experimental-sqlite --test cloudflare/test/*.test.js   # 로직 (wrangler 불필요)
node --experimental-sqlite cloudflare/test-e2e/send-drill.mjs # 발송 리허설 (알리고 요청을 가로채 검증)
node --experimental-sqlite cloudflare/scripts/measure.mjs     # 성능 실측
node --experimental-sqlite cloudflare/scripts/a11y.mjs        # 접근성 실측 (WCAG AA)
```
- 2026-12-21 **원가 소재 고르기**(사장님 '소재들마다 가격대도 어드민에'): kit-cost.json 에 `materials`(문서: `[{id, name, default, factor}]`, 줄: `{<id>: {usd1, cost:{수량:원}, plate}}`)가 오면 `kitCostIngest` 가 `materials` · 줄 `mats` 로 저장(없으면 지금과 같음).
  관리자 '상품, 가격, 재고' 정보 줄의 '소재' 칸(이 기기 기억 `kcMat`)으로 원가 · 남는 돈 · 제안가가 그 소재 값으로 바뀜 — 그 소재 견적이 없는 키트는 `factor` 배수 어림, 그것도 없으면 기본 소재 값(마우스를 올리면 표시). 서버의 자동 판매가 · 마진 경고는 계속 기본 소재(9600 흰색) 기준.
- 2026-12-21 **결제 위젯이 안 뜰 때**: 주문서가 기본 결제 창으로 돌아가면 결제 수단 칸 아래에 '위젯 오류: <토스 코드>'가 보이고, 같은 코드가 결제 실패 기록(`WIDGET_<코드>`)에 남는다. 기본 결제 창은 '카드, 간편결제' 하나만(통합 창에서 카드사, 간편결제 고름) — 토스페이, 카카오페이, 네이버페이 바로 열기 단추는 뺐다(네이버페이 계약 없음: '지원되지 않는 간편결제 수단').
  결제 UI 이름(variantKey)은 Pages 변수 `SHOP_TOSS_WIDGET_VARIANT`(없으면 widget_Adeuk — 2026-12-21 사장님이 쇼핑몰용으로 새로 만든 결제 UI. widgetA 는 다른 것, 건드리지 않음) · 약관 UI `SHOP_TOSS_WIDGET_AGREE`(없으면 AGREEMENT). 2026-12-21 사장님 화면 오류 INVALID_VARIANT_KEY = 그 상점에 DEFAULT 결제 UI 가 없음. 기본 결제 창(TOSS_CLIENT_KEY 상점)이 카드사 목록 대신 카드번호 입력창으로 뜨는 건 그 상점 계약(자동결제/키인) 문제로 보임.
- 2026-12-21 **해외 IP 자동 해외 주문**: `/api/shop/geo`(req.cf.country, no-store) → 한국이 아닌 IP 면 주문서가 해외 주문(영어) + 나라(배송비 표에 있으면) + 페이팔(켜져 있으면)로 먼저 골라짐. 관리자 해외 주문이 꺼져 있으면 아무 일 없음. 토스 해외 결제(페이팔) 심사 중(사용자 12-21) — 승인 뒤 관리자에서 켜면 됨. 해외 결제는 TOSS_CLIENT_KEY 상점으로 열림(계약 상점이 다르면 열쇠를 따로 받아야 함).
- 2026-12-21 **판매판 JLC 바로가기**: dino-kits `공통/jlc_주문패키지/판매판_JLC_바로가기.csv` 를 자동 작업이 그대로 `PUT /api/archive/jlclinks`(Bearer ARCHIVE_KEY, text/csv) → KV `shop:jlclinks` → 관리자 '공룡별 부속품, 원가' 카드 맨 위 'JLC 공장 파일 (판매판)'(판, 상태, 드라이브 폴더 단추, 조각 수, 크기, 메모). 드라이브 주소는 이 공개 저장소에 넣지 않는다.
- 2026-12-22 **메일 문의 자동 등록 · 24시간 미답변 알림**(사장님 '두 기능 만들어줘'): Gmail 앱스 스크립트 `static/admin/mail/inbox.txt`(비밀값 없는 글을 그대로 jiwon@ 계정의 script.google.com 에 붙여넣고 `setup` 실행 → 실행 기록의 확인 번호 6자리와 같은 번호가 관리자 설정 · 백업 '메일 문의 자동 등록'에 뜨면 사장님이 '연결 허용', 요청은 30분, 10분마다) → `POST /api/lead/mail`(Bearer, 열쇠는 setup 이 만들어 스크립트 속성에만, 서버에는 지문만 KV `mailead:cfg`(허용 전 요청 `mailead:req`), 대화 짝 KV `mailead:t:<대화>`).
  무엇을 문의로 볼지는 서버 `MAIL_RULES`(고치면 스크립트를 다시 붙여넣지 않아도 됨), 못 알아본 것은 Gmail 라벨 '문의'. 메일로 답장 · 손님 재답장은 `lead.mail.out · in` 에 반영. 스팸함의 formsubmit.co 메일은 받은편지함으로 꺼냄.
  '답장 필요' = `needAns`(마지막 손님 말 ≥ 마지막 우리 답, `leadIO`) — 서버 · 관리자 화면 두 곳에 같은 식. `unansAlert` 가 24시간 · 3일 · 7일에 사장님 알림(2시간마다 `/api/shop/track`, 8~22시, KV `alert:unans`). 카톡 · 전화로 답했으면 '답장했어요'(`ansAt`).
  KV 앞머리 `lead:` 에 설정값을 넣으면 문의 목록에 섞인다(`lead:kakao` 는 `listJson` 이 거름) — 새 설정은 다른 앞머리로. 시험: `node --test ur-team-site/tools/lead-mail.test.mjs`.
  **문의함에서 메일 보내기**(사장님 12-22): `PUT /api/admin/leads {id, mail:{subject, body}}` → `leadMailQueue` 가 KV `mailead:o:<번호>` 에 넣고, 같은 스크립트의 `outbox`(1분마다)가 회사 Gmail 로 보낸 뒤 결과를 `lead.mails` 에 남긴다. 사람이 누른 것만 나간다. 두 번 발송 막기는 스크립트의 `s:<번호>` 표시, 하루 넘게 못 보낸 글은 실패 처리, `[별도/포함]` 같은 빈칸이 남으면 막음.
  **2026-12-29 메일 2판**(사장님 5가지): 스크립트 `VER` = 서버 `MAIL_V`(다르면 관리자에 '새 스크립트' 안내, 붙여넣고 저장만 하면 됨 · setup 다시 안 함 · 열쇠 그대로).
  ① Gmail 초안 → 답장 칸(`mailDrafts` · `mailDraftOf`, KV `mailead:drafts`): 같은 대화 또는 받는 주소의 문의가 딱 하나일 때만, 참조 · 여러 개 · 답장보다 옛 초안은 안내만. 고치던 글은 덮어쓰지 않고 새로 고침 뒤에도 남음(화면 `RPK`, 이 기기 localStorage `ur-rp:`), 보내기는 고친 글 기준. 문의가 아닌 초안의 글은 서버로 보내지 않음.
  ② 보낸 메일이 Gmail 에 보일 때만 그 초안 하나를 지움(`clean_`), 바뀌었거나 확인 못 하면 남김. ③ 거르기 `MAIL_RULES` 의 keep · ask · need · bill · tax · pitch(영업은 두 가지 이상 겹칠 때만) → 라벨 '문의-걸러짐' + 설정 카드 '거른 메일'(KV `mailead:drop`) '되살리기'.
  ④ 이미 답한 손님은 `error:"again"` → 그 답의 때(`again`)를 다시 보내야 나감, 보내기 직전 스크립트가 Gmail 보낸 메일도 확인(`answered_`). ⑤ 파일 `/api/admin/leadmailfile` → KV `mailead:f:` 이틀, 합계 18MB(Gmail 25MB 한도), 실행 파일은 막음, 하나라도 빠지면 보내지 않음.
  **2026-12-29 메일 3판**(사장님 추가 3가지): ① 스팸함 문의 = 스크립트 `spamOk_` + `MAIL_RULES.spam`(무엇 + 부탁하는 말이 모두 있고 위험한 말 · 파일 · 링크 3개 이상 · 보낸 사람 확인 실패가 없을 때만) → `lead.mail.spam`, 링크는 '[링크 숨김]'으로 바꾸고 같은 주소의 다른 문의와 합치지 않음, 메일은 스팸함에 그대로.
  ② 다시 여쭙는 글 = 마지막 말이 우리 답장이고 초안이 그보다 나중(`gd.fu`). 글은 메인 채팅의 예약 작업이 Gmail 초안으로 쓰니 관리자에서 새로 만들지 않는다. ③ 같은 손님 묶기 = 화면에서만(`mateMap`, 메일 주소 · 전화번호, 이름만 같으면 안 묶음). 스크립트를 고치면 `VER` 와 `MAIL_V` 를 함께 올린다.
  **2026-12-30 메일 4판**(사장님 '볼 수 있게 만들기'): 스팸함에서 기준에 못 든 메일은 제목 · 보낸 사람 · 받은 때만 KV `mailead:spam`(30일, 200건) → 설정 카드 '스팸함 의심' · '되살리기'. 처음 한 번은 스팸함 30일치를 모두 봄(스크립트 속성 `spamListAt`). 문의가 아니라서 알림 · 답장 필요 수에 안 들어가고, 되살린 것도 알림 없음. Gmail 의 스팸은 옮기거나 지우지 않는다.
  2026-12-30 초안 속 감싼 주소(`google.com/url?q=…`)는 서버 `unGoogle` 이 불러올 때와 보낼 때 원래 주소로 되돌린다(q 가 https 일 때만). 스크립트는 그대로(4판).
  **2026-12-30 메일 5판**(사장님, 허브 경유): 받는 사람(To · Cc · Bcc)에 손님 주소가 있는 메일만 답장(`mail.out`)으로 센다 = 스크립트 `replied_`. 하청 업체에 전달만 한 문의는 '답장 필요'에 남는다. 손님 = 첫 메일의 보낸 사람 · Reply-To + 손님이 이어 쓰거나 참조 · 글에 적은 다른 주소.
  5판으로 바꾼 뒤 한 번, 등록된 대화를 다시 읽어 바로잡는다(`fix_` → `{op:"fix"}` → `mailFix`, 끝나면 스크립트 속성 `outFix` = done). 상태 · `ansAt` · `followAt` 은 건드리지 않고 알림도 그때는 안 나간다.
  **2026-12-30 메일 6판**(사장님, 허브 경유): Gmail 에서 직접 보낸 답장의 글도 문의함 대화에 보인다 = `lead.mail.outs`(최근 10통, 인용 · 전달한 글은 뺌). 손님께 보낸 것만, 문의와 이어진 대화만. 문의함에서 보낸 글(`lead.mails`)과 겹치면 화면의 `gmOuts` 가 뺀다. 바꾼 뒤 한 번, 등록된 대화의 지난 답장을 채운다(`{op:"outs"}`, 스크립트 속성 `outText` = done).
  **2026-12-30 메일 7판**(사장님 '문의로 보낸 첨부파일을 연다던지'): 손님이 메일에 붙인 파일을 문의함에서 연다. 이름 · 크기는 `lead.mail.att`(n 51~90), 파일은 `leadfile:<문의>-<n>` 90일(원본은 Gmail 에 그대로), 부탁 KV `mailead:g:<문의>` → `outbox` 답의 `get` → 스크립트 `files_` → `POST /api/lead/mail/file` → `{op:"attdone"}` → KV `mailead:a:<문의>`. 새 문의와 진행 중 30일 안의 것은 저절로, 나머지는 '파일 가져오기'를 누를 때. 하나 20MB, 하루 200MB, 스팸함 메일과 실행 파일은 옮기지 않는다. 화면에서 바로 여는 것(`show=1`)은 파일 속을 보고 사진 · PDF · 글만(`fileView`), HTML · SVG 는 늘 내려받기.
  **2026-12-30 답장도 알림**(사장님 '어떤건 텔레그램으로 오고, 어떤건 안오고'): 전에는 새 문의의 첫 메일만 알렸다 → 등록된 문의에 온 답장과 같은 손님의 새 메일도 알린다(`leadMail` 의 `again` · `back`). 한 메일에 한 번, 우리가 그 뒤에 답했거나 6시간(`MAIL_TELL_MS`)이 지났으면 조용. 텔레그램이 실패하면 바로 한 번 더(`tellOwner`).
  이카운트 계산서는 `pitch` 두 줄(본문)로 거른다 — `bill` 에 ecount.com 을 넣으면 같은 주소로 오는 발주서까지 사라진다. 스크립트와 상관없다.
  **2026-12-30 메일 9판**(사장님 '정확하게 할 필요가 있을 것 같아', 허브 경유): 우리가 먼저 보낸 메일(광고 제안 등)에 사람이 답하면 "보낸 메일에 답장이 왔어요"로 알린다. 스크립트 `human_` + `MAIL_RULES.back` 이 반송 · 자동응답 · 짧은 수신거부를 뺀다(수신거부는 `revate/outreach` 가 따로 모아 다시 안 보냄).
  문의함에는 넣지 않는다: 하청 업체에 보낸 메일의 답장까지 '답장 필요'가 되고 답장 초안이 만들어지기 때문. 누르면 그 Gmail 대화가 열리고(`admUrl("gm/<대화 번호>")`), KV `mailead:back` 에는 대화 번호와 때만 남긴다. 상대가 먼저 보낸, 문의로 안 보인 대화의 답장은 그대로 조용하다.
- 2026-12-30 **사장님 알림마다 관리자 주소**(사장님 '바로 들어가서 볼 수 있게'): `ownerAlert(env, 글, to, max)` 의 `to` 에 **열 화면을 꼭 넣는다** — `inbox/<문의 번호>` · `shop/<주문 번호>` · `set/mail` 같은 '화면/자세히'(말은 admin/index.html `GO_SUB`), 여러 건이면 `leadsTo(rows, "need")`, 작가 입점은 `mk`. 글만 자르고 주소는 늘 맨 아랫줄에 남는다. 글 끝에 주소를 직접 쓰지 않는다.
  주소에는 화면 이름과 번호만(견적서 `/q/` 번호 · 열쇠 · 로그인 값 금지). 텔레그램 미리 보기는 끔. 로그인이 풀려 있으면 로그인 화면이 `#` 뒤를 `sessionStorage adm-go` 에 적어 두고 로그인 뒤 그곳으로 간다.

  **2026-12-30 알림 짧게**(사장님 텔레그램 화면을 붙이며 '정신없어'): 텔레그램은 굵은 제목 한 줄 + 내용 + 아래 단추로 보낸다(`tgLook` · `tgBtn`). **글에 긴 주소를 쓰지 않는다** — 누를 것은 `ownerAlert` 의 다섯째 값 `btns` `[[글, 주소]]`. 문자는 예전처럼 맨 아랫줄에 주소. 단추를 텔레그램이 거절하면(400) 글과 주소로 다시 보낸다.
  답 없는 손님(3일) 알림은 새로 조용해진 분이 있을 때만(KV `alert:followed`), 이름만 적고 같은 메일 · 전화의 문의는 한 분으로 센다(`mates`, 관리자 `mateMap` 과 같은 기준). 사람마다 있던 '계약됨 · 연락 중 · 안 함' 주소는 뺐고 정리는 '답 없는 손님' 목록에서 한다(예전에 보낸 주소는 14일 동안 그대로 됨). 화면 오류 알림은 같은 오류를 7일에 한 번만.
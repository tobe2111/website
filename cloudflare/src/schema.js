// 자동 마이그레이션용 스키마 (canonical). schema.sql 은 이 파일에서 생성된 사본.
// Workers 는 파일을 못 읽으므로 DDL 을 인라인으로 보관하고 첫 실행 때 적용.
export const SCHEMA_SQL = `-- Cloudflare D1 스키마 (SQLite 호환), 멀티테넌트 상인회 플랫폼
-- 적용: wrangler d1 execute <DB> --file=schema.sql  (원격은 --remote)

CREATE TABLE IF NOT EXISTS associations (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  slug        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  tagline     TEXT NOT NULL DEFAULT '함께 성장하는 우리 동네 상권',
  brand_color TEXT NOT NULL DEFAULT '#1F6CFF',   -- 디자인 시스템 v3 기본(앱 컨셉 블루). app.css --brand · render.js 기본값과 같다
  phone       TEXT NOT NULL DEFAULT '',
  address     TEXT NOT NULL DEFAULT '',
  email       TEXT NOT NULL DEFAULT '',
  logo        TEXT NOT NULL DEFAULT '',
  seal_media  TEXT NOT NULL DEFAULT '',    -- 이 조직의 직인(법인 인감) 그림. 계약서의 '우리 도장' 자리에 자동으로 찍힌다
  -- 부서별로 계약을 나눠 볼 것인가. 0 = 담당자가 조직의 계약을 모두 본다(기본·지금까지의 동작).
  -- 1 = 담당자는 자기 부서 계약과 자기가 만든 계약만 본다. 관리자는 늘 전부 본다.
  team_scope  INTEGER NOT NULL DEFAULT 0,
  hero_image  TEXT NOT NULL DEFAULT '',    -- 홈 히어로 배경 사진(R2 키). 비우면 프리미엄 그라데이션 히어로
  hero_video  TEXT NOT NULL DEFAULT '',    -- 홈 히어로 배경 영상(R2 키·선택). 사진이 poster 가 된다
  notify_auto INTEGER NOT NULL DEFAULT 0,  -- 알림 자동화. 0 이면 이 조직은 알림톡을 한 통도 자동으로 보내지 않고,
                                           -- 관리자가 서명 링크를 카톡·문자로 직접 전달한다(기본값).
  map_lat     REAL NOT NULL DEFAULT 37.4837,
  map_lng     REAL NOT NULL DEFAULT 127.0324,
  map_zoom    INTEGER NOT NULL DEFAULT 14,
  active      INTEGER NOT NULL DEFAULT 1,
  home_layout TEXT,
  landing_layout TEXT,                        -- 프랜차이즈 랜딩페이지 구성(JSON). home_layout 과 따로 둔다,
                                              -- 유형을 바꿔 가며 써도 서로의 편집 내용이 지워지지 않아야 한다.
  landing_draft  TEXT,                        -- 편집 중인 초안. 발행 전까지 손님에게는 보이지 않는다
                                              -- (저장이 곧 발행이면 문구를 고치는 동안 공사판을 보여주게 된다).
  custom_domain TEXT NOT NULL DEFAULT '',
  map_client_id TEXT NOT NULL DEFAULT '',     -- 상인회별 네이버 지도 키 (비우면 플랫폼 공용 키)
  naver_verification TEXT NOT NULL DEFAULT '',  -- 네이버 서치어드바이저 소유 확인 코드
  google_verification TEXT NOT NULL DEFAULT '', -- 구글 서치콘솔 소유 확인 코드
  meta_pixel_id TEXT NOT NULL DEFAULT '',      -- 모집 랜딩의 메타 픽셀 번호(숫자)
  ga_measurement_id TEXT NOT NULL DEFAULT '',  -- 구글 애널리틱스(GA4) 측정 ID 'G-XXXXXXX'
  -- 상인회 자체의 SNS. 가게별 계정(businesses.sns_*)과 다릅니다, 이건 골목 전체의 계정이라
  -- 바닥글에 붙어 모든 화면에서 보입니다. 비우면 그 아이콘이 나오지 않습니다.
  sns_instagram TEXT NOT NULL DEFAULT '',
  sns_youtube   TEXT NOT NULL DEFAULT '',
  sns_blog      TEXT NOT NULL DEFAULT '',
  sns_naver     TEXT NOT NULL DEFAULT '',
  dues_amount INTEGER NOT NULL DEFAULT 0,      -- 기본 월 회비(원). 0 = 안 정함(금액 없이 체크만)
  dues_account TEXT NOT NULL DEFAULT '',       -- 회비 입금 계좌 (독촉 문구에 그대로 들어간다)
  -- 회비를 아예 안 걷는 상인회가 있다. 그런 곳에 빈 장부를 띄워 두면
  -- "이건 뭐지, 내가 뭘 안 한 건가" 가 되고, 총회 때 안 쓰는 화면을 설명하게 된다.
  -- 1 = 쓴다(기본 · 지금까지의 동작), 0 = 이 상인회는 회비를 안 걷는다 → 장부를 감춘다.
  uses_dues   INTEGER NOT NULL DEFAULT 1,
  plan        TEXT NOT NULL DEFAULT 'free',   -- 요금제(free|basic|pro)
  -- 조직 유형. merchant  = 상인회 홈페이지(점포·지도·공지 + 전자계약),
  --            esign     = 전자계약만 쓰는 조직(법무·부동산 등),
  --            franchise = 프랜차이즈 가맹점 모집 랜딩페이지(상담 DB 수집).
  -- 같은 엔진을 쓰되 손님에게 보이는 메뉴와 관리자 화면이 달라진다.
  kind        TEXT NOT NULL DEFAULT 'merchant',
  -- 랜딩형 제품의 업종 프리셋(kinds.js PRESETS). 화면 구조는 같고 기본 문구만 다르다.
  preset      TEXT NOT NULL DEFAULT 'franchise',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_assoc_domain ON associations(custom_domain) WHERE custom_domain != '';

-- 셀프 입점 신청
CREATE TABLE IF NOT EXISTS applications (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  assoc_name    TEXT NOT NULL,
  contact_name  TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL,
  contact_phone TEXT NOT NULL DEFAULT '',
  message       TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'pending',  -- pending|approved|rejected
  stage         TEXT NOT NULL DEFAULT 'new',      -- 영업 단계: new|contacted|meeting|proposal (status=pending 동안만 의미)
  source        TEXT NOT NULL DEFAULT 'apply',    -- apply=공개 신청 폼 / direct=운영자가 직접 발굴
  next_action_at TEXT NOT NULL DEFAULT '',        -- 다음 연락 예정일 (YYYY-MM-DD)
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_app_status ON applications(status, created_at);

-- 영업 기록 (연락·미팅 메모). 신청 건마다 시간순으로 쌓입니다.
CREATE TABLE IF NOT EXISTS application_notes (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  actor_name     TEXT NOT NULL DEFAULT '',
  body           TEXT NOT NULL,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_appnote_app ON application_notes(application_id, created_at);

CREATE TABLE IF NOT EXISTS users (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  association_id  INTEGER REFERENCES associations(id) ON DELETE CASCADE,
  email           TEXT NOT NULL UNIQUE,
  password_hash   TEXT NOT NULL,
  salt            TEXT NOT NULL,
  name            TEXT NOT NULL,
  role            TEXT NOT NULL DEFAULT 'MERCHANT',
  phone           TEXT NOT NULL DEFAULT '',    -- 휴대폰(알림톡 수신 · 숫자만 저장)
  session_version INTEGER NOT NULL DEFAULT 0,
  totp_secret     TEXT NOT NULL DEFAULT '',    -- 2FA base32 시크릿(빈 값=미설정)
  totp_enabled    INTEGER NOT NULL DEFAULT 0,  -- 2FA 활성화 여부
  team_id         INTEGER NOT NULL DEFAULT 0,  -- 소속 부서 (0 = 부서 없음). 담당자에게만 의미가 있다
  -- 상인회 임원인가. 게시판의 '임원 전용' 글을 볼 수 있는지만 정한다,
  -- 회원 승인·설정 변경 같은 관리 권한은 role 이 정하고 이 값과 무관하다.
  officer         INTEGER NOT NULL DEFAULT 0,
  -- 카카오 로그인으로 이어 둔 계정 (카카오 회원번호 · 빈 값 = 연결 안 함).
  -- 토큰은 담지 않는다, 우리는 카카오로 무엇을 보내지 않으므로 들고 있을 이유가 없다.
  kakao_id        TEXT NOT NULL DEFAULT '',
  -- 본인확인 표시. "이 계정 뒤에 있는 사람이 명부의 그 사람임을 한 번 확인했다"는 기록이다.
  --   verified_how = kakao (카카오를 이어 붙였다, 카카오 계정은 만들 때 통신사 인증을 거친다)
  --                | otp   (전자서명 본인확인 인증번호를 통과한 적이 있다)
  --                | admin (관리자가 얼굴을 보고 확인했다, 총회 접수대에서)
  -- 법이 정한 본인확인기관(PASS 등)의 인증이 아니다. 화면에도 그렇게 적는다.
  verified_at     TEXT NOT NULL DEFAULT '',
  verified_how    TEXT NOT NULL DEFAULT '',
  verified_by     INTEGER NOT NULL DEFAULT 0,  -- admin 확인일 때 확인해 준 관리자
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
-- 한 카카오 계정이 두 사람에게 붙으면 누구로 로그인할지 정할 수 없다. 빈 값은 여럿이어도 된다.
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_kakao ON users(kakao_id) WHERE kakao_id != '';

-- 관리자 감사 로그
CREATE TABLE IF NOT EXISTS audit_log (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  association_id INTEGER REFERENCES associations(id) ON DELETE CASCADE,  -- NULL=플랫폼(슈퍼)
  user_id        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  actor_name     TEXT NOT NULL DEFAULT '',
  action         TEXT NOT NULL,
  detail         TEXT NOT NULL DEFAULT '',
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_assoc ON audit_log(association_id, created_at);

CREATE TABLE IF NOT EXISTS businesses (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  owner_id       INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  slug           TEXT NOT NULL,
  category       TEXT NOT NULL DEFAULT '기타',
  description    TEXT NOT NULL DEFAULT '',
  phone          TEXT NOT NULL DEFAULT '',
  address        TEXT NOT NULL DEFAULT '',
  hours          TEXT NOT NULL DEFAULT '',
  day_off_date   TEXT NOT NULL DEFAULT '',    -- 오늘 임시휴무 (KST 날짜 저장, 지나면 자동 무효)
  lat            REAL,
  lng            REAL,
  status         TEXT NOT NULL DEFAULT 'pending',
  sns_naver      TEXT NOT NULL DEFAULT '',    -- 네이버 플레이스(스마트플레이스) URL
  -- 장소 찾기에서 고른 지도 상세 주소 (카카오맵 place_url 등).
  -- 카카오는 장소 정보를 "place_url 로 연결해서만" 쓰라고 못 박았다, 그래서 이 주소를
  -- 버리지 않고 남긴다. 그 페이지의 대표 사진(og:image)을 가져올 때도 쓴다.
  map_url        TEXT NOT NULL DEFAULT '',
  sns_instagram  TEXT NOT NULL DEFAULT '',
  sns_youtube    TEXT NOT NULL DEFAULT '',
  sns_blog       TEXT NOT NULL DEFAULT '',
  sns_kakao      TEXT NOT NULL DEFAULT '',
  source         TEXT NOT NULL DEFAULT 'self',   -- 'self'(사장님 직접) | 'proxy'(관리자 대행), 핵심 가설 계측
  urdeal_seller_id INTEGER NOT NULL DEFAULT 0,   -- 유어딜 가게 번호 (0=안 씀). 이 가게의 이용권을 홈에 건다
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at     TEXT,                            -- 콘텐츠 갱신 시각(살아있는 홈 판정)
  UNIQUE (association_id, slug)
);

CREATE TABLE IF NOT EXISTS media (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id   INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL,
  filename      TEXT NOT NULL DEFAULT '',
  poster        TEXT NOT NULL DEFAULT '',
  thumb         TEXT NOT NULL DEFAULT '',
  provider      TEXT NOT NULL DEFAULT '',
  embed_id      TEXT NOT NULL DEFAULT '',
  original_name TEXT NOT NULL DEFAULT '',
  caption       TEXT NOT NULL DEFAULT '',
  -- 웹에서 찾아 담은 사진은 **남이 찍은 것**이다. 어디서 왔는지를 함께 남기지 않으면
  -- 나중에 내려 달라는 요청이 왔을 때 어느 사진인지조차 찾을 수 없다.
  source_name   TEXT NOT NULL DEFAULT '',   -- 출처 사이트 이름
  source_url    TEXT NOT NULL DEFAULT '',   -- 그 사진이 실린 원문 주소
  size          INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 점포 제품/메뉴 진열 (전시 전용, 결제·주문·장바구니 없음)
CREATE TABLE IF NOT EXISTS products (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id    INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,  -- 테넌트 격리
  name           TEXT NOT NULL,
  price          TEXT NOT NULL DEFAULT '',    -- 선택 입력("시가"·미표기 허용) → 문자열
  description    TEXT NOT NULL DEFAULT '',
  image          TEXT NOT NULL DEFAULT '',    -- R2 key (기존 미디어 파이프라인·WebP 재사용)
  sold_out       INTEGER NOT NULL DEFAULT 0,  -- 사장님 품절 토글
  hidden         INTEGER NOT NULL DEFAULT 0,  -- 상인회 관리자 숨김/정리
  sort_order     INTEGER NOT NULL DEFAULT 0,  -- 노출 순서
  external_link  TEXT,                        -- nullable, 현재 미노출 · 향후 외부 판매 링크용
  source         TEXT NOT NULL DEFAULT 'self',-- 등록 주체(self/proxy), 계측 합산
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_products_biz ON products(business_id, hidden, sort_order);

CREATE TABLE IF NOT EXISTS coupons (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id    INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,  -- 테넌트 격리
  title          TEXT NOT NULL,               -- 예: "어묵 1개 서비스"
  terms          TEXT NOT NULL DEFAULT '',    -- 조건 (예: "2만원 이상 주문 시")
  valid_until    TEXT NOT NULL DEFAULT '',    -- YYYY-MM-DD, 비우면 무기한, 지나면 자동 숨김
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_coupons_biz ON coupons(business_id);

-- 쿠폰 사용 (하루 한 줄로 접는다).
-- 쿠폰을 걸어 두기만 하면 "몇 명이나 썼어요?" 에 답할 수가 없고, 그 질문에 답하지 못하면
-- 상인회는 다음 해에 홈페이지 예산을 못 지킨다. 손님이 매장에서 화면을 보여 주면
-- 가게(또는 총무)가 한 번 눌러 숫자를 올린다, 결제가 아니라 세는 장부다.
-- 방문 한 건씩 남기지 않는 이유는 business_views 와 같다: 표가 금세 못 쓰게 커진다.
CREATE TABLE IF NOT EXISTS coupon_uses (
  coupon_id      INTEGER NOT NULL REFERENCES coupons(id) ON DELETE CASCADE,
  business_id    INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  day            TEXT NOT NULL,               -- KST 기준 YYYY-MM-DD
  uses           INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (coupon_id, day)
);
CREATE INDEX IF NOT EXISTS idx_couponuse_assoc ON coupon_uses(association_id, day);

-- ── 간편동의서 ──────────────────────────────────────────────────────────────
--
-- 새 상인회를 열면 닭과 달걀이 생긴다. 점포 명단을 만들려면 개인정보 동의를 받아야 하는데,
-- 동의를 받으려면 누구에게 보낼지 명단이 먼저 있어야 한다.
--
-- 전자계약(documents)은 이 일을 못 한다. 받는 사람을 **한 명씩 미리 등록**해야 링크가 나오기
-- 때문이다. 그래서 반대로 만든다, 링크(또는 QR) 하나를 단톡방에 뿌리면, 사장님이 열어서
-- 자기 상호·이름·연락처를 적고 동의·서명한다. 사전 등록도 비밀번호도 없다.
CREATE TABLE IF NOT EXISTS consent_forms (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  -- 공개 주소에 그대로 실린다. 번호(1,2,3…)로 두면 남의 상인회 양식을 훑을 수 있어 난수로 만든다.
  token          TEXT NOT NULL UNIQUE,
  title          TEXT NOT NULL,
  body           TEXT NOT NULL,               -- 동의 문구 전문. 화면에 그대로 보여 준다
  ask_address    INTEGER NOT NULL DEFAULT 1,  -- 점포 주소도 받을지 (행사 참가 동의 등에는 필요 없다)
  enabled        INTEGER NOT NULL DEFAULT 1,  -- 끄면 링크가 "지금은 받지 않습니다" 로 바뀐다
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_consentform_assoc ON consent_forms(association_id, enabled);

-- 들어온 동의 한 건.
--
-- body_hash 를 함께 남기는 이유: 상인회가 나중에 동의 문구를 고쳐도, 이 사람이 **그때 무엇에**
-- 동의했는지가 흔들리면 안 된다. 분쟁에서 필요한 것은 "동의를 받았다" 가 아니라
-- "이 문구에 이 시각에 동의했다" 이다.
CREATE TABLE IF NOT EXISTS consents (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  form_id        INTEGER NOT NULL REFERENCES consent_forms(id) ON DELETE CASCADE,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  biz_name       TEXT NOT NULL,               -- 상호
  name           TEXT NOT NULL,               -- 사장님 성함
  phone          TEXT NOT NULL,
  email          TEXT NOT NULL DEFAULT '',    -- 선택, 이메일 없는 사장님이 많다
  address        TEXT NOT NULL DEFAULT '',
  category       TEXT NOT NULL DEFAULT '',
  signature      TEXT NOT NULL DEFAULT '',    -- 손가락 서명 그림 (R2 키)
  body_hash      TEXT NOT NULL,               -- 동의한 그 순간의 문구 지문
  ip             TEXT NOT NULL DEFAULT '',
  user_agent     TEXT NOT NULL DEFAULT '',
  status         TEXT NOT NULL DEFAULT 'new', -- new=확인 전 · approved=점포로 등록함 · rejected=반려
  business_id    INTEGER NOT NULL DEFAULT 0,  -- 승인해서 만들어진 점포
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_consent_assoc ON consents(association_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_consent_form ON consents(form_id);

CREATE TABLE IF NOT EXISTS updates (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  business_id    INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  body           TEXT NOT NULL,               -- 한 줄 소식 ("오늘 딸기 들어왔어요")
  image          TEXT NOT NULL DEFAULT '',    -- R2 key (선택)
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_updates_biz ON updates(business_id, created_at);
CREATE INDEX IF NOT EXISTS idx_updates_assoc ON updates(association_id, created_at);

CREATE TABLE IF NOT EXISTS polls (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  title          TEXT NOT NULL,
  body           TEXT NOT NULL DEFAULT '',
  closes_at      TEXT NOT NULL DEFAULT '',    -- YYYY-MM-DD, 비우면 수동 마감만
  closed         INTEGER NOT NULL DEFAULT 0,
  -- 이 안건에 표를 넣으려면 어디까지 확인해야 하는가.
  --   0 = 로그인만  ·  1 = 본인확인 표시가 붙은 계정만  ·  2 = 투표할 때마다 인증번호
  -- 회식 날짜를 고르는 일에까지 인증번호를 보내면 돈만 나가고 아무도 투표하지 않는다.
  -- 그래서 기본값은 0 이고, 총회 안건처럼 표가 근거로 남아야 하는 건만 관리자가 올린다.
  verify         INTEGER NOT NULL DEFAULT 0,
  -- 단톡방에 **링크 하나만** 뿌리고, 들어온 분이 명부와 맞는지로 자격을 가린다.
  -- 0 = 끔(지금까지와 같다) · 1 = 켬
  roster_link    INTEGER NOT NULL DEFAULT 0,
  -- 비밀투표인가. 1 이면 누가 무엇을 골랐는지를 어디에도 적지 않는다(아래 poll_ballots).
  secret         INTEGER NOT NULL DEFAULT 0,
  -- 고를 것들. 비어 있으면 찬성·반대·기권(안건 표결), 줄마다 하나씩 적혀 있으면 그 줄들이
  -- 후보다(회장 선거처럼 여럿 중 하나 고르기). 표에는 줄 번호(o0·o1…)가 적히므로,
  -- 표가 하나라도 들어온 뒤에는 이 줄들을 바꾸지 않는다, 바꾸면 이미 들어온 표가
  -- 다른 사람의 표가 된다.
  options        TEXT NOT NULL DEFAULT '',
  created_by     INTEGER,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS poll_votes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  poll_id    INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL,
  choice     TEXT NOT NULL,                   -- yes | no | abstain
  -- 이 표를 넣을 때 무엇으로 확인했는가 (kakao | otp | admin | 빈 값=확인 없음).
  -- 계정의 확인 표시를 나중에 풀어도, 그때 무엇으로 확인했는지는 표에 남아 있어야 한다,
  -- 의사록에 "누가 어떻게 확인된 상태로 찬성했다"를 적으려면 표 쪽에 있어야 하기 때문이다.
  verify     TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(poll_id, user_id)                    -- 1인 1표 (재투표 시 변경)
);
-- 안건 투표 본인확인 코드 (서명용 sign_otp 와 같은 규칙, 대상만 다름)
CREATE TABLE IF NOT EXISTS poll_otp (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  poll_id     INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash   TEXT NOT NULL,
  phone       TEXT NOT NULL DEFAULT '',
  attempts    INTEGER NOT NULL DEFAULT 0,
  verified_at TEXT NOT NULL DEFAULT '',
  expires_at  TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (poll_id, user_id)
);
-- 비밀투표의 표, 사람도, 시각도, 들어온 차례도 없다.
--
-- 왜 표를 따로 두는가. 같은 줄에 '누구' 와 '무엇' 이 함께 적혀 있으면, 화면에서 가려도
-- 가린 것일 뿐이다. 총무가 콘솔을 열면 보이고, 보이면 비밀투표가 아니다.
-- 그래서 비밀 안건은 **두 군데에 따로** 적는다,
--   poll_votes  : "이분은 표를 넣으셨다" (choice 는 빈 칸)  ← 1인 1표와 미투표자 명단용
--   poll_ballots: "찬성 한 표가 들어왔다" (누구인지 없음)    ← 집계용
-- seq 는 무작위 수다. 자동 번호나 시각을 두면 넣은 차례가 남아, poll_votes 의 차례와
-- 나란히 놓는 것만으로 누가 무엇을 골랐는지가 드러난다.
--
-- 정직한 한계: 데이터베이스를 직접 열 수 있는 사람(운영사)까지 막는 암호 투표는 아니다.
-- 법으로 다툴 안건이라면 종이 투표와 참관인을 함께 두셔야 한다. 화면에도 그렇게 적는다.
CREATE TABLE IF NOT EXISTS poll_ballots (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  poll_id INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
  choice  TEXT NOT NULL,                      -- yes | no | abstain
  seq     INTEGER NOT NULL DEFAULT 0          -- 무작위. 차례를 지우려고 둔다.
);
CREATE INDEX IF NOT EXISTS idx_ballots_poll ON poll_ballots(poll_id);
-- 명부 대조를 몇 번 틀렸는가. 전화번호 뒷 네 자리는 만 가지뿐이라, 세어 두지 않으면
-- 상호와 성함을 아는 사람이 번호를 끝까지 찍어 볼 수 있다. 워커가 내려갔다 떠도
-- 횟수가 남아야 실제로 막은 것이므로 메모리가 아니라 표에 적는다.
CREATE TABLE IF NOT EXISTS poll_tries (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  poll_id  INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
  who      TEXT NOT NULL,                     -- 접속 주소를 해시한 값 (주소 자체는 안 적는다)
  tries    INTEGER NOT NULL DEFAULT 0,
  first_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (poll_id, who)
);

CREATE TABLE IF NOT EXISTS event_rsvps (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id       INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  association_id INTEGER NOT NULL,
  user_id        INTEGER NOT NULL,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(event_id, user_id)
);
CREATE INDEX IF NOT EXISTS idx_rsvp_assoc ON event_rsvps(association_id);

CREATE TABLE IF NOT EXISTS dues (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  user_id        INTEGER NOT NULL,
  period         TEXT NOT NULL,               -- YYYY-MM (월별 회비)
  amount         INTEGER NOT NULL DEFAULT 0,  -- 낸 금액(원). 0 = 금액 없이 체크만 한 기록
  memo           TEXT NOT NULL DEFAULT '',
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(association_id, user_id, period)
);
CREATE INDEX IF NOT EXISTS idx_dues_period ON dues(association_id, period);

CREATE TABLE IF NOT EXISTS notices (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  title          TEXT NOT NULL,
  body           TEXT NOT NULL DEFAULT '',
  tag            TEXT NOT NULL DEFAULT '안내',
  image          TEXT NOT NULL DEFAULT '',
  -- 사진 여러 장. 줄바꿈으로 이어 붙이고 **첫 줄이 대표 사진**이다(목록·사진판에 나가는 그 한 장).
  images         TEXT NOT NULL DEFAULT '',
  pinned         INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 행사. 날짜만으로는 안내가 안 되는 것들이 있어 선택 칸을 넷 둡니다,
-- 포스터에 반드시 적히는데 event_date 에는 담기지 않는 것들입니다:
--   time_text  '15:00 ~ 20:00 (개회식 18:00)' , 몇 시에 가면 되나
--   signup     '9월 23일(수)까지 · 방배본동 주민센터 1층', 신청을 받는 행사인가
--   host       '주최 ○○ · 주관 △△ · 후원 □□' , 누가 여는가
--   contact    '010-0000-0000'                 , 상인회 대표번호와 다른 전화
-- 넷 다 비워 두면 화면에 그 줄이 아예 나오지 않습니다(예전과 똑같이 보입니다).
CREATE TABLE IF NOT EXISTS events (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  title          TEXT NOT NULL,
  event_date     TEXT NOT NULL,
  time_text      TEXT NOT NULL DEFAULT '',
  place          TEXT NOT NULL DEFAULT '',
  description    TEXT NOT NULL DEFAULT '',
  signup         TEXT NOT NULL DEFAULT '',
  host           TEXT NOT NULL DEFAULT '',
  contact        TEXT NOT NULL DEFAULT '',
  image          TEXT NOT NULL DEFAULT '',
  -- 참가 신청을 받는 행사인가. 1 = 회원이 신청 단추를 누를 수 있다(지금까지의 동작).
  -- 0 = 그냥 와서 즐기는 행사. 동네 축제에 '참가 신청은 회원만 할 수 있습니다' 가 뜨면
  --     손님은 "회원이라야 갈 수 있나 보다" 로 읽는다, 안내가 아니라 문을 닫는 말이 된다.
  rsvp           INTEGER NOT NULL DEFAULT 1,
  -- 홈 대문에 이 행사를 세우는가. 한 조직에 하나만 1 이 된다(켜면 나머지가 꺼진다).
  -- 날짜가 지나면 대문이 **스스로 사라진다**, 사람이 내리는 일을 아예 두지 않았다.
  -- 끝난 축제가 첫 화면에 남아 있는 것은 "관리 안 하는 상인회" 로 읽히는데,
  -- 그걸 막는 유일한 확실한 방법은 '내려야 한다는 것을 기억할 필요가 없게' 만드는 것이다.
  cover          INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 언론 속 우리 골목 -- 포털에서 긁어 온 기사·글의 '대기 줄'.
-- 여기 들어왔다는 것만으로는 홈에 아무것도 안 뜬다. status 를 관리자가 'live' 로 바꾼 것만 나간다.
--   status  'new' 대기 · 'live' 홈에 게시 · 'hidden' 치움(다시 안 걸리게 남겨 둔다)
--   snippet 검색 API 가 준 한 줄 요약. **관리자 화면에서만** 쓴다,
--           손님 화면에 내보내는 것은 제목·매체·날짜·원문 링크 넷뿐이다(전문 전재 금지).
-- UNIQUE(association_id, url): 같은 기사가 네이버·구글 양쪽에서 들어와도 한 줄이다.
CREATE TABLE IF NOT EXISTS press (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  title          TEXT NOT NULL,
  url            TEXT NOT NULL,
  source         TEXT NOT NULL DEFAULT '',   -- 매체명. 모르는 곳은 주소를 그대로 둔다
  published_at   TEXT NOT NULL DEFAULT '',   -- 'YYYY-MM-DD' (KST) · 못 읽으면 빈 칸
  snippet        TEXT NOT NULL DEFAULT '',
  kind           TEXT NOT NULL DEFAULT 'news',  -- 'news' | 'blog'
  term           TEXT NOT NULL DEFAULT '',   -- 어느 검색어에 걸렸나 (소음을 추적하려고)
  status         TEXT NOT NULL DEFAULT 'new',
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(association_id, url)
);
CREATE INDEX IF NOT EXISTS idx_press_assoc ON press(association_id, status, published_at);

-- 홈 팝업 -- 관리자가 홈 첫 화면에 띄우는 안내창.
-- 손님 화면을 가로막는 유일한 것이라 반드시 스스로 사라질 수 있어야 합니다:
-- 노출 기간(start_date~end_date)이 지나면 자동으로 내려가고, 방문자는 '오늘 하루 보지 않기'로 닫습니다.
CREATE TABLE IF NOT EXISTS popups (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  title          TEXT NOT NULL,
  body           TEXT NOT NULL DEFAULT '',
  image          TEXT NOT NULL DEFAULT '',
  link_url       TEXT NOT NULL DEFAULT '',
  link_label     TEXT NOT NULL DEFAULT '',
  start_date     TEXT NOT NULL DEFAULT '',   -- 'YYYY-MM-DD' · 비우면 즉시
  end_date       TEXT NOT NULL DEFAULT '',   -- 'YYYY-MM-DD' · 비우면 끌 때까지
  enabled        INTEGER NOT NULL DEFAULT 1,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_popups_assoc ON popups(association_id, enabled);

CREATE TABLE IF NOT EXISTS notifications (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  association_id INTEGER REFERENCES associations(id) ON DELETE CASCADE,
  kind           TEXT NOT NULL,
  message        TEXT NOT NULL,
  link           TEXT NOT NULL DEFAULT '',
  is_read        INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS posts (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  author_id      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title          TEXT NOT NULL,
  body           TEXT NOT NULL DEFAULT '',
  image          TEXT NOT NULL DEFAULT '',
  pinned         INTEGER NOT NULL DEFAULT 0,
  -- 누가 볼 수 있는가. 'all' = 상인회 회원 전체, 'officer' = 임원만.
  -- 기본이 'all' 인 이유: 실수로 임원 전용이 되면 회원들이 글이 사라진 줄 안다.
  -- 반대(공개될 것이 임원 전용이 됨)는 눈에 띄지만, 안 보이는 것은 아무도 신고하지 않는다.
  audience       TEXT NOT NULL DEFAULT 'all',
  updated_at     TEXT NOT NULL DEFAULT '',
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS post_images (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id    INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  filename   TEXT NOT NULL,
  thumb      TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS comments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id    INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  author_id  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  body       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS documents (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  title          TEXT NOT NULL,
  body           TEXT NOT NULL,
  content_hash   TEXT NOT NULL,
  created_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  ordered        INTEGER NOT NULL DEFAULT 0,
  due_date       TEXT NOT NULL DEFAULT '',
  closed         INTEGER NOT NULL DEFAULT 0,
  -- 작성 중(초안)인가. 초안은 서명 요청도, 과금도, 발송도 없다,
  -- 쓰다 만 계약서를 저장해 두고 다음 날 이어 쓰기 위한 상태다.
  draft          INTEGER NOT NULL DEFAULT 0,
  attachment      TEXT NOT NULL DEFAULT '',  -- 계약서 PDF(R2 키). 있으면 본문 대신 이 파일이 계약 원문
  attachment_name TEXT NOT NULL DEFAULT '',  -- 원본 파일명(표시용)
  attachment_hash TEXT NOT NULL DEFAULT '',  -- 첨부 파일 SHA-256 (검증 시 실제 파일과 대조)
  last_remind_at  TEXT NOT NULL DEFAULT '',  -- 마지막 리마인더 발송, 연타 방지
  -- 이 계약을 맡은 부서. 0 = 부서 없음 = 조직 전체가 본다.
  -- 만든 사람의 부서를 그대로 받는다(만든 뒤에 사람의 부서가 바뀌어도 계약은 따라가지 않는다).
  team_id        INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_doc_team ON documents(association_id, team_id);

-- 서명 기록.
-- user_id 와 external_id 중 하나만 채워진다(회원 서명 / 외부 서명자 서명).
-- users 로의 외래키를 두지 않는 이유: 계정을 지웠다고 이미 체결된 계약의 서명이
-- 사라지면 안 된다. 문서·상인회가 사라질 때만 함께 사라진다(document_id 의 CASCADE).
CREATE TABLE IF NOT EXISTS signatures (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id     INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  user_id         INTEGER,
  external_id     INTEGER,
  signer_name     TEXT NOT NULL,
  signature_image TEXT NOT NULL DEFAULT '',
  content_hash    TEXT NOT NULL,
  ip              TEXT NOT NULL DEFAULT '',
  user_agent      TEXT NOT NULL DEFAULT '',
  verify_code     TEXT NOT NULL UNIQUE,
  record_hash     TEXT NOT NULL,
  verify_level    TEXT NOT NULL DEFAULT 'password', -- 본인확인 수준: password|otp|identity
  prev_hash       TEXT NOT NULL DEFAULT '',  -- 직전 서명의 봉인값, 서명 사슬(체인)
  seal_ver        INTEGER NOT NULL DEFAULT 3,-- 봉인 문자열 버전 (1=구버전, 2=체인, 3=필드값 포함)
  fields_hash     TEXT NOT NULL DEFAULT '',   -- 이 서명자가 채운 필드값·좌표의 해시 (v3 봉인 대상)
  signed_at       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sig_doc_user ON signatures(document_id, user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_sig_doc_ext  ON signatures(document_id, external_id) WHERE external_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS signature_requests (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sign_order  INTEGER NOT NULL DEFAULT 0,
  declined_at   TEXT NOT NULL DEFAULT '',   -- 거절(반려) 시각, 비어 있으면 미거절
  decline_reason TEXT NOT NULL DEFAULT '',  -- 거절 사유
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (document_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_posts_assoc ON posts(association_id, pinned, created_at);
CREATE INDEX IF NOT EXISTS idx_comments_post ON comments(post_id);
CREATE INDEX IF NOT EXISTS idx_postimg_post ON post_images(post_id);
CREATE INDEX IF NOT EXISTS idx_doc_assoc ON documents(association_id);
CREATE INDEX IF NOT EXISTS idx_sig_doc ON signatures(document_id);
CREATE INDEX IF NOT EXISTS idx_sigreq_doc ON signature_requests(document_id);

-- 계약서 필드 배치, "여기에 서명, 여기에 도장, 여기에 날짜" 를 지면 좌표로 저장한다.
-- 좌표는 페이지 대비 0~1 비율이라 화면 크기·인쇄 배율과 무관하게 같은 자리를 가리킨다.
CREATE TABLE IF NOT EXISTS doc_fields (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  kind        TEXT NOT NULL,                  -- sign|stamp|text|date|name|check
  label       TEXT NOT NULL DEFAULT '',
  page        INTEGER NOT NULL DEFAULT 0,
  x           REAL NOT NULL DEFAULT 0,
  y           REAL NOT NULL DEFAULT 0,
  w           REAL NOT NULL DEFAULT 0.2,
  h           REAL NOT NULL DEFAULT 0.04,
  assignee    INTEGER NOT NULL DEFAULT 0,     -- 서명자 ref (0 = 누구나 · 양수 = 회원 user_id · 음수 = -외부서명자 id)
  slot        INTEGER NOT NULL DEFAULT 0,     -- 당사자 자리 (0 = 지정 없음 · 1 = 첫 번째 당사자 …). 보낼 때 assignee 로 확정된다
  auto        TEXT NOT NULL DEFAULT '',       -- 사람이 아니라 우리가 채우는 자리. 'seal' = 조직 직인 자동 날인
  required    INTEGER NOT NULL DEFAULT 1,
  sort        INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_docfield_doc ON doc_fields(document_id, page, sort);

-- 당사자 자리의 이름. '1번째 당사자' 는 자리를 놓는 사람에게 아무것도 말해 주지 않는다,
-- 계약서는 임대인·임차인·갑·을 로 말한다. 지면 위 이름표도 그 말이어야 읽힌다.
CREATE TABLE IF NOT EXISTS doc_parties (
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  slot        INTEGER NOT NULL,               -- 1 = 첫 번째 당사자 …
  name        TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (document_id, slot)
);

-- 계약서 지면이 '올린 양식' 일 때의 쪽 그림.
--
-- 상대방이 보낸 PDF(표준근로계약서·정부 서식·회사 양식)를 옮겨 적지 않고 그대로 쓰려면
-- 그 쪽들이 지면이어야 한다. 관리자 브라우저에서 PDF 를 쪽별 그림으로 구워 여기에 남긴다.
--
-- ⚠️ 법적 원문은 여전히 **원본 PDF 파일**(documents.attachment)이고, 그 해시가 봉인에 들어간다.
--    여기 그림은 '보기·서명 자리 배치용 지면' 이다. 브라우저 렌더링 결과라 원본과 한 픽셀까지
--    같다고 보장할 수 없으므로, 증적 패키지에는 반드시 원본 PDF 가 함께 담긴다.
CREATE TABLE IF NOT EXISTS doc_pages (
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  page        INTEGER NOT NULL,               -- 0부터
  media       TEXT NOT NULL,                  -- R2 키 (쪽 그림)
  w           INTEGER NOT NULL DEFAULT 0,     -- 그림 원래 가로 픽셀 (지면 비율 계산용)
  h           INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (document_id, page)
);

-- 채워진 값. 이미지(서명 그림·도장)는 R2 키와 함께 바이트 해시를 남겨 사후 교체를 탐지한다.
CREATE TABLE IF NOT EXISTS doc_field_values (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  field_id    INTEGER NOT NULL REFERENCES doc_fields(id) ON DELETE CASCADE,
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL DEFAULT 0,
  value       TEXT NOT NULL DEFAULT '',
  image       TEXT NOT NULL DEFAULT '',
  image_hash  TEXT NOT NULL DEFAULT '',
  filled_at   TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (field_id)
);
CREATE INDEX IF NOT EXISTS idx_docfieldval_doc ON doc_field_values(document_id);

-- 부서(팀). 한 조직 안에서 인사팀과 영업팀이 같은 콘솔을 쓰면, 인사팀의 근로계약서가
-- 영업팀 화면에 그대로 뜬다. 부서를 두면 그 경계가 생긴다.
--
-- ⚠️ 부서를 만들었다고 저절로 나뉘지는 않는다. associations.team_scope 를 켜야 한다,
--    쓰던 조직의 화면이 어느 날 갑자기 비어 보이면 그건 기능이 아니라 사고다.
CREATE TABLE IF NOT EXISTS teams (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_team_assoc ON teams(association_id, name);

-- 대량 발송, 같은 계약서를 여러 사람에게 각각 한 부씩.
--
-- 왜 표로 남기는가: 100명에게 보내는 일은 한 번의 요청으로 끝나지 않는다(워커의 시간·요청 한도).
-- 그래서 받는 사람을 먼저 여기 적어 두고 조금씩 나눠 보낸다. 브라우저를 닫아도 남은 사람이
-- 그대로 남아 있고, 이미 보낸 사람에게 두 번 가지 않는다.
CREATE TABLE IF NOT EXISTS doc_batches (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  source_id      INTEGER NOT NULL,               -- 원본 초안. 초안이 지워져도 보낸 기록은 남아야 하므로 FK 를 걸지 않는다
  title          TEXT NOT NULL DEFAULT '',
  ordered        INTEGER NOT NULL DEFAULT 0,
  due_date       TEXT NOT NULL DEFAULT '',
  slot           INTEGER NOT NULL DEFAULT 0,     -- 받는 사람이 앉을 당사자 자리 (0 = 자리 없음)
  fixed          TEXT NOT NULL DEFAULT '[]',     -- 나머지 자리에 고정으로 앉는 회원 id JSON
  team_id        INTEGER NOT NULL DEFAULT 0,     -- 만든 사람의 부서 (0 = 부서 없음 = 전체 공개)
  created_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_docbatch_assoc ON doc_batches(association_id, id);

CREATE TABLE IF NOT EXISTS doc_batch_rows (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id    INTEGER NOT NULL REFERENCES doc_batches(id) ON DELETE CASCADE,
  seq         INTEGER NOT NULL DEFAULT 0,        -- 올린 표에서의 줄 번호 (사람이 고칠 때 찾는 번호)
  name        TEXT NOT NULL DEFAULT '',
  phone       TEXT NOT NULL DEFAULT '',
  email       TEXT NOT NULL DEFAULT '',
  org         TEXT NOT NULL DEFAULT '',
  vars        TEXT NOT NULL DEFAULT '{}',        -- 이 사람 몫의 빈칸 값 JSON
  status      TEXT NOT NULL DEFAULT 'pending',   -- pending|sent|failed
  document_id INTEGER NOT NULL DEFAULT 0,        -- 만들어진 계약서
  note        TEXT NOT NULL DEFAULT '',          -- 실패 이유 · 보낸 수단
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_docbatchrow ON doc_batch_rows(batch_id, status, seq);

-- 계약서 서식, 본문 + 필드 배치를 한 벌로 저장해 재사용한다.
-- 본문의 {{변수}} 는 문서를 만들 때 값만 채운다. association_id=0 이면 플랫폼 공용.
CREATE TABLE IF NOT EXISTS doc_templates (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  association_id INTEGER NOT NULL DEFAULT 0,
  title          TEXT NOT NULL,
  summary        TEXT NOT NULL DEFAULT '',
  body           TEXT NOT NULL,
  fields         TEXT NOT NULL DEFAULT '[]',   -- 배치 JSON (page -1 = 마지막 쪽)
  parties        TEXT NOT NULL DEFAULT '[]',   -- 당사자 이름표 JSON (["갑","을"])
  ordered        INTEGER NOT NULL DEFAULT 0,
  created_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_doctpl_assoc ON doc_templates(association_id, title);

-- 문서 감사 추적, 누가 언제 열람했고, 인증했고, 서명했는지. "받은 적 없다·읽은 적 없다"는
-- 항변을 막는 증거이며 증적 패키지의 핵심 구성물이다.
CREATE TABLE IF NOT EXISTS doc_events (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL DEFAULT 0,
  actor_name  TEXT NOT NULL DEFAULT '',
  kind        TEXT NOT NULL,              -- created|viewed|otp_sent|otp_ok|signed|declined|reminded|notified
  detail      TEXT NOT NULL DEFAULT '',
  ip          TEXT NOT NULL DEFAULT '',
  user_agent  TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_docev_doc ON doc_events(document_id, created_at);

-- 외부(비회원) 서명자, 우리 서비스에 가입하지 않은 계약 상대방.
-- 가입·로그인 없이 링크 하나로 서명한다. 링크는 HMAC 토큰이라 위조·추측이 불가능하고,
-- 본인확인(OTP)은 여기 적힌 연락처로만 보내진다.
CREATE TABLE IF NOT EXISTS external_signers (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id    INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  name           TEXT NOT NULL,
  email          TEXT NOT NULL DEFAULT '',
  phone          TEXT NOT NULL DEFAULT '',
  org            TEXT NOT NULL DEFAULT '',   -- 소속·상호(표시용)
  sign_order     INTEGER NOT NULL DEFAULT 0,
  declined_at    TEXT NOT NULL DEFAULT '',
  decline_reason TEXT NOT NULL DEFAULT '',
  opened_at      TEXT NOT NULL DEFAULT '',   -- 링크를 처음 연 시각
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_extsigner_doc ON external_signers(document_id, sign_order);

-- 공개 API 키, 고객사 시스템이 계약을 자동으로 만들고 발송한다.
-- 평문 키는 발급 순간에만 보여주고 저장하지 않는다(해시만 보관).
CREATE TABLE IF NOT EXISTS api_keys (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  name           TEXT NOT NULL DEFAULT '',
  prefix         TEXT NOT NULL,               -- 키 앞자리(목록에서 구분용)
  key_hash       TEXT NOT NULL UNIQUE,
  webhook_url    TEXT NOT NULL DEFAULT '',
  webhook_secret TEXT NOT NULL DEFAULT '',    -- 웹훅 HMAC 서명키
  scopes         TEXT NOT NULL DEFAULT 'read,write',
  last_used_at   TEXT NOT NULL DEFAULT '',
  calls          INTEGER NOT NULL DEFAULT 0,
  revoked_at     TEXT NOT NULL DEFAULT '',
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_apikey_assoc ON api_keys(association_id);

-- 웹훅 발송 대기·이력. 실패하면 다음 주기에 다시 시도한다(최대 6회, 점점 늦게).
CREATE TABLE IF NOT EXISTS webhook_queue (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  key_id      INTEGER NOT NULL REFERENCES api_keys(id) ON DELETE CASCADE,
  event       TEXT NOT NULL,
  payload     TEXT NOT NULL,
  attempts    INTEGER NOT NULL DEFAULT 0,
  next_try_at TEXT NOT NULL DEFAULT (datetime('now')),
  delivered_at TEXT NOT NULL DEFAULT '',
  last_error  TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_wh_pending ON webhook_queue(delivered_at, next_try_at);

-- 외부 서명자용 본인확인 코드 (회원용 sign_otp 와 같은 규칙, 대상만 다름)
CREATE TABLE IF NOT EXISTS ext_otp (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  external_id INTEGER NOT NULL REFERENCES external_signers(id) ON DELETE CASCADE,
  code_hash   TEXT NOT NULL,
  phone       TEXT NOT NULL DEFAULT '',
  attempts    INTEGER NOT NULL DEFAULT 0,
  verified_at TEXT NOT NULL DEFAULT '',
  expires_at  TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (external_id)
);
CREATE INDEX IF NOT EXISTS idx_notif_assoc ON notifications(association_id, is_read);
CREATE INDEX IF NOT EXISTS idx_media_business ON media(business_id);
CREATE INDEX IF NOT EXISTS idx_business_assoc ON businesses(association_id, status);
CREATE INDEX IF NOT EXISTS idx_business_owner ON businesses(owner_id);
CREATE INDEX IF NOT EXISTS idx_notices_assoc ON notices(association_id);
CREATE INDEX IF NOT EXISTS idx_events_assoc ON events(association_id);
CREATE INDEX IF NOT EXISTS idx_users_assoc ON users(association_id);

-- 서명 본인확인 OTP (휴대폰 인증번호). 코드는 해시로만 저장하고 짧게 만료된다.
CREATE TABLE IF NOT EXISTS sign_otp (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash   TEXT NOT NULL,
  phone       TEXT NOT NULL DEFAULT '',   -- 발송된 번호(마스킹 표시용)
  attempts    INTEGER NOT NULL DEFAULT 0,
  verified_at TEXT NOT NULL DEFAULT '',
  expires_at  TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (document_id, user_id)
);

-- 서명 사슬 앵커(시점 증거). 매일 사슬 머리(마지막 봉인값)를 봉인해 남긴다.
-- "이 시점에 이미 이 서명들이 존재했다"를 사후에 증명하는 용도.
CREATE TABLE IF NOT EXISTS chain_anchor (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  head_hash   TEXT NOT NULL,          -- 앵커 시점의 마지막 서명 봉인값
  sig_count   INTEGER NOT NULL DEFAULT 0,
  anchored_at TEXT NOT NULL,
  seal        TEXT NOT NULL DEFAULT '', -- 위 내용을 Ed25519 로 봉인
  external    TEXT NOT NULL DEFAULT '', -- 외부 TSA 응답(연동 시), 없으면 자체 앵커
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT ''
);

-- ===== 알림톡 선불 크레딧 (상인회가 충전 → 발송 시 차감) =====
-- 금액은 모두 '원' 정수. 판매단가는 플랫폼 설정(price_alimtalk/price_sms)에서 읽는다.
CREATE TABLE IF NOT EXISTS notify_wallet (
  association_id INTEGER PRIMARY KEY REFERENCES associations(id) ON DELETE CASCADE,
  balance        INTEGER NOT NULL DEFAULT 0,
  unit_price     INTEGER NOT NULL DEFAULT 0,  -- 이 상인회 전용 단가(원/건). 0 이면 플랫폼 기본가 적용
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 크레딧 원장(감사 추적), 충전·차감·환불·수동조정이 모두 남는다
CREATE TABLE IF NOT EXISTS credit_ledger (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  kind           TEXT NOT NULL,               -- charge|spend|refund|adjust
  amount         INTEGER NOT NULL,            -- 양수=증가, 음수=감소
  balance_after  INTEGER NOT NULL,
  memo           TEXT NOT NULL DEFAULT '',
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ledger_assoc ON credit_ledger(association_id, created_at);

-- 충전 신청 (무통장 입금 → 슈퍼관리자 확인 후 승인 시 잔액 반영)
CREATE TABLE IF NOT EXISTS credit_orders (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  amount         INTEGER NOT NULL,
  depositor      TEXT NOT NULL DEFAULT '',
  status         TEXT NOT NULL DEFAULT 'pending',  -- pending|approved|rejected
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_corder_status ON credit_orders(status, created_at);

-- 발송 로그 (수신번호는 마스킹 저장, 개인정보 최소화)
CREATE TABLE IF NOT EXISTS message_log (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  channel        TEXT NOT NULL DEFAULT 'alimtalk',  -- alimtalk|sms
  kind           TEXT NOT NULL DEFAULT '',          -- sign_request|sign_remind|notice|dues|poll
  recipient      TEXT NOT NULL DEFAULT '',
  status         TEXT NOT NULL DEFAULT 'sent',      -- sent|failed
  cost           INTEGER NOT NULL DEFAULT 0,        -- 상인회에게 받은 판매가(원)
  cost_base      INTEGER NOT NULL DEFAULT 0,        -- 원가 스냅샷 (전 단위 = 0.01원. 알림톡 6.5원 → 650)
  ref            TEXT NOT NULL DEFAULT '',          -- 대사(對査)용 참조, 이 플랫폼 발송임을 식별
  detail         TEXT NOT NULL DEFAULT '',
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_msglog_assoc ON message_log(association_id, created_at);

-- 옛 주소(slug) → 조직. 주소를 짧은 영문으로 바꿔도 이미 나간 링크·알림톡·명함이 살아 있어야 한다.
-- 새 주소로 301 이동시킨다. 지우지 않는 한 영구히 유지된다.
CREATE TABLE IF NOT EXISTS slug_aliases (
  slug           TEXT PRIMARY KEY,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_slug_alias_assoc ON slug_aliases(association_id);

-- 가맹 상담 신청(랜딩페이지 DB). 프랜차이즈 랜딩의 존재 이유이자 유일한 성과 지표다.
-- 개인정보라 보관 최소화 원칙으로 다룬다, 수집 항목을 늘리지 말고, 처리가 끝나면 지운다.
CREATE TABLE IF NOT EXISTS leads (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  association_id  INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  phone           TEXT NOT NULL DEFAULT '',
  email           TEXT NOT NULL DEFAULT '',
  region          TEXT NOT NULL DEFAULT '',    -- 희망 지역
  budget          TEXT NOT NULL DEFAULT '',    -- 창업 예산
  funnel          TEXT NOT NULL DEFAULT '',    -- 유입 경로 (광고비 배분 판단용)
  message         TEXT NOT NULL DEFAULT '',
  status          TEXT NOT NULL DEFAULT 'new', -- new|contacted|visit|contract|drop
  memo            TEXT NOT NULL DEFAULT '',    -- 상담 기록 (관리자만)
  agree_marketing INTEGER NOT NULL DEFAULT 0,
  source          TEXT NOT NULL DEFAULT 'landing',
  -- 광고 출처. 신청자 자기신고(funnel)만으로는 절반이 '기타'로 와서 예산을 감으로 쓰게 된다.
  utm_source      TEXT NOT NULL DEFAULT '',
  utm_medium      TEXT NOT NULL DEFAULT '',
  utm_campaign    TEXT NOT NULL DEFAULT '',
  utm_content     TEXT NOT NULL DEFAULT '',    -- 어느 광고(소재)인지
  utm_ad_id       TEXT NOT NULL DEFAULT '',    -- 메타 광고 번호 (이름이 같거나 바뀌어도 정확히 잇게)
  referrer        TEXT NOT NULL DEFAULT '',
  variant         TEXT NOT NULL DEFAULT '',    -- 어느 랜딩(캠페인 사본)에서 왔는지. '' = 기본 랜딩
  extra           TEXT NOT NULL DEFAULT '',    -- 업종별 추가 질문의 답 (JSON). 고정 칸에 없는 것만 담는다
  created_at      TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_lead_assoc ON leads(association_id, created_at);

-- 캠페인별 랜딩 사본. 인스타용·검색광고용 문구를 따로 두고 전환율을 비교한다.
-- 기본 랜딩은 associations.landing_layout 에 있고, 여기에는 사본만 쌓인다.
CREATE TABLE IF NOT EXISTS landing_variants (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  slug           TEXT NOT NULL,               -- /l/:slug
  name           TEXT NOT NULL DEFAULT '',
  layout         TEXT,                        -- 발행본
  draft          TEXT,                        -- 편집 중 초안
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (association_id, slug)
);

-- 랜딩 방문 수 (일자·사본별). 신청 수만 알면 '많이 왔는데 안 남긴 건지'를 구분할 수 없다.
CREATE TABLE IF NOT EXISTS landing_views (
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  variant        TEXT NOT NULL DEFAULT '',
  day            TEXT NOT NULL,               -- KST 기준 YYYY-MM-DD
  views          INTEGER NOT NULL DEFAULT 0,
  calls          INTEGER NOT NULL DEFAULT 0,  -- 전화 버튼 클릭. 모바일에서는 이게 상담 폼만큼 큰 전환 경로다
  -- 상인회 홈의 성과 (모집 랜딩의 '상담 신청' 에 해당하는 것이 상인회에는 셋이다)
  signups        INTEGER NOT NULL DEFAULT 0,  -- 입점 신청 제출, 상인회가 원하는 최종 결과
  bizviews       INTEGER NOT NULL DEFAULT 0,  -- 가게 상세 열람, 홈이 '가게를 보게 만드는가'
  finds          INTEGER NOT NULL DEFAULT 0,  -- 검색·지도 사용, 홈이 '찾기' 를 돕는가
  PRIMARY KEY (association_id, variant, day)
);

-- 가게별 열람 수 (하루 한 줄). "우리 골목에서 어느 가게가 잘 보였나" 를 답하는 자리.
CREATE TABLE IF NOT EXISTS business_views (
  business_id    INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  day            TEXT NOT NULL,               -- KST 기준 YYYY-MM-DD
  views          INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (business_id, day)
);

-- 랜딩에 쓰는 사진. 관리자가 올린 뒤 주소를 골라 섹션에 넣는다
-- (media 표는 점포에 묶여 있어 본사 브랜드 사진을 담을 자리가 없다).
CREATE TABLE IF NOT EXISTS landing_assets (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  filename       TEXT NOT NULL,               -- R2 키
  original_name  TEXT NOT NULL DEFAULT '',
  size           INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_landing_asset_assoc ON landing_assets(association_id, created_at);

-- 월 구독 정기결제 (토스페이먼츠 자동결제). 조직당 한 줄.
-- 운영사가 금액을 정하면 'offered' 로 생기고, 고객이 카드를 등록해 첫 결제가 되면 'active'.
CREATE TABLE IF NOT EXISTS subscriptions (
  association_id INTEGER PRIMARY KEY REFERENCES associations(id) ON DELETE CASCADE,
  plan           TEXT NOT NULL DEFAULT 'basic',
  monthly_amount INTEGER NOT NULL DEFAULT 0,       -- 매달 카드에서 빠지는 금액(부가세 포함)
  setup_amount   INTEGER NOT NULL DEFAULT 0,       -- 초기 제작비(한 번). 0 = 없음 / 따로 받음
  setup_paid_at  TEXT NOT NULL DEFAULT '',
  status         TEXT NOT NULL DEFAULT 'offered',  -- offered|active|past_due|canceled|ended
  customer_key   TEXT NOT NULL UNIQUE,             -- 토스에 보내는 고객 번호(무작위, 이메일·전화 금지)
  billing_key    TEXT NOT NULL DEFAULT '',         -- 잠근 빌링키(billing.js sealBillingKey)
  card_label     TEXT NOT NULL DEFAULT '',
  billing_day    INTEGER NOT NULL DEFAULT 0,
  next_charge_on TEXT NOT NULL DEFAULT '',         -- 한국 날짜 YYYY-MM-DD
  retry_on       TEXT NOT NULL DEFAULT '',
  fail_count     INTEGER NOT NULL DEFAULT 0,
  last_error     TEXT NOT NULL DEFAULT '',
  started_at     TEXT NOT NULL DEFAULT '',
  canceled_at    TEXT NOT NULL DEFAULT '',
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sub_due ON subscriptions(status, next_charge_on);

-- 구독 결제 기록. 주문번호가 겹칠 수 없어서 같은 달을 두 번 빼지 못한다.
CREATE TABLE IF NOT EXISTS billing_payments (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  order_id       TEXT NOT NULL UNIQUE,
  kind           TEXT NOT NULL DEFAULT 'monthly',  -- monthly|setup+monthly
  amount         INTEGER NOT NULL,
  period         TEXT NOT NULL DEFAULT '',
  order_name     TEXT NOT NULL DEFAULT '',
  status         TEXT NOT NULL DEFAULT 'pending',  -- pending|done|failed|unknown
  payment_key    TEXT NOT NULL DEFAULT '',
  receipt_url    TEXT NOT NULL DEFAULT '',
  error          TEXT NOT NULL DEFAULT '',
  approved_at    TEXT NOT NULL DEFAULT '',
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_billpay_assoc ON billing_payments(association_id, id);

-- ===== 네이버 광고 리포트 (광고 실마진 리포트 · ads.js) =====
-- 매일 아침 GitHub Actions 가 네이버에서 광고주 목록을 가져와 여기에 넣고(/ads/api/clients/sync),
-- 고객사마다 최신 리포트 하나를 덮어쓴다(/ads/api/reports/:id). 광고 설정은 바꾸지 않는다 - 추천만.
-- customer_id 는 네이버 광고주 번호(숫자 문자열). token 은 로그인 없이 여는 고객사 전용 대시보드 주소의 열쇠.
CREATE TABLE IF NOT EXISTS ads_clients (
  customer_id TEXT PRIMARY KEY,
  name        TEXT NOT NULL DEFAULT '',
  naver_name  TEXT NOT NULL DEFAULT '',
  login_id    TEXT NOT NULL DEFAULT '',
  email       TEXT NOT NULL DEFAULT '',
  margin      REAL NOT NULL DEFAULT 25,
  organic     REAL NOT NULL DEFAULT 0,
  min_clicks  INTEGER NOT NULL DEFAULT 30,
  vat         INTEGER NOT NULL DEFAULT 0,
  enabled     INTEGER NOT NULL DEFAULT 0,
  token       TEXT NOT NULL UNIQUE,
  memo        TEXT NOT NULL DEFAULT '',
  added_at    TEXT NOT NULL DEFAULT '',
  last_at     TEXT NOT NULL DEFAULT '',
  last_cost   REAL NOT NULL DEFAULT 0,
  last_profit REAL NOT NULL DEFAULT 0,
  last_sales  REAL NOT NULL DEFAULT 0,
  last_alerts INTEGER NOT NULL DEFAULT 0,
  coupang_at     TEXT NOT NULL DEFAULT '',
  coupang_cost   REAL NOT NULL DEFAULT 0,
  coupang_profit REAL NOT NULL DEFAULT 0,
  frequency      TEXT NOT NULL DEFAULT 'daily',
  phone          TEXT NOT NULL DEFAULT '',
  alimtalk       INTEGER NOT NULL DEFAULT 0,
  meta_account_id    TEXT NOT NULL DEFAULT '',
  google_customer_id TEXT NOT NULL DEFAULT '',
  manager        TEXT NOT NULL DEFAULT '',
  view_count     INTEGER NOT NULL DEFAULT 0,
  last_view_at   TEXT NOT NULL DEFAULT '',
  last_mode      TEXT NOT NULL DEFAULT '',
  last_diag      TEXT NOT NULL DEFAULT '',
  max_bid        INTEGER NOT NULL DEFAULT 0,
  started_at     TEXT NOT NULL DEFAULT '',
  tuning         TEXT NOT NULL DEFAULT '',
  last_tracking  TEXT NOT NULL DEFAULT '',
  conv_basis      TEXT NOT NULL DEFAULT 'purchase',
  refund_rate     TEXT NOT NULL DEFAULT '',
  product_margins TEXT NOT NULL DEFAULT '',
  experiment      INTEGER NOT NULL DEFAULT 0,
  last_backtest   TEXT NOT NULL DEFAULT '',
  autopilot       INTEGER NOT NULL DEFAULT 0,
  autopilot_plus  INTEGER NOT NULL DEFAULT 0,
  spend_guard     INTEGER NOT NULL DEFAULT 15,
  margin_confirmed INTEGER NOT NULL DEFAULT 0,
  autopilot_on_at TEXT NOT NULL DEFAULT '',
  sent_on         TEXT NOT NULL DEFAULT '',
  max_daily_cost  INTEGER NOT NULL DEFAULT 0,
  goal            TEXT NOT NULL DEFAULT 'profit',
  naver_creds     TEXT NOT NULL DEFAULT '',
  asked_at        TEXT NOT NULL DEFAULT '',  -- 고객에게 보낼 부탁 문구를 마지막으로 복사한 때
  mail_stop       TEXT NOT NULL DEFAULT '',  -- 메일 '그만 받기': client:날짜 · wrong:날짜
  setup_brief     TEXT NOT NULL DEFAULT '',
  target_roas     INTEGER NOT NULL DEFAULT 0,
  track_key       TEXT NOT NULL DEFAULT '',
  track_seen      TEXT NOT NULL DEFAULT '',
  track_done      TEXT NOT NULL DEFAULT '',
  track_org       TEXT NOT NULL DEFAULT '',
  lead_value      INTEGER NOT NULL DEFAULT 0,
  lead_alert      INTEGER NOT NULL DEFAULT 0,
  last_plan       INTEGER NOT NULL DEFAULT 0,
  last_plan_n     INTEGER NOT NULL DEFAULT 0,
  margin_unknown  INTEGER NOT NULL DEFAULT 0,
  managed         INTEGER NOT NULL DEFAULT 1,
  auto_init       INTEGER NOT NULL DEFAULT 0,
  regulated       INTEGER NOT NULL DEFAULT -1,
  baseline        TEXT NOT NULL DEFAULT '',
  brand_terms     TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS ads_reports (
  customer_id TEXT PRIMARY KEY,
  json        TEXT NOT NULL,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
-- 쿠팡은 광고 자동 수집 API 가 없어 운영사가 보고서 엑셀을 올린다. 계산은 운영사 브라우저에서 끝내고
-- 결과(JSON)만 여기에 둔다 - 원본 파일은 서버로 오지 않는다. 고객당 최신 한 벌.
CREATE TABLE IF NOT EXISTS ads_coupang_reports (
  customer_id TEXT PRIMARY KEY,
  json        TEXT NOT NULL,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
-- 추천 조치를 실제로 했다는 기록. before_json = 표시한 때의 그 항목 숫자(하루 평균 포함) - 나중 리포트와 견줘 효과를 잰다.
CREATE TABLE IF NOT EXISTS ads_actions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id TEXT NOT NULL,
  platform    TEXT NOT NULL DEFAULT 'naver',
  item_id     TEXT NOT NULL DEFAULT '',
  item_name   TEXT NOT NULL DEFAULT '',
  level       TEXT NOT NULL DEFAULT '',
  campaign    TEXT NOT NULL DEFAULT '',
  action      TEXT NOT NULL DEFAULT '',
  memo        TEXT NOT NULL DEFAULT '',
  done_at     TEXT NOT NULL,
  before_json TEXT NOT NULL DEFAULT '{}',
  by_who      TEXT NOT NULL DEFAULT 'client',
  op          TEXT NOT NULL DEFAULT '',
  applied     INTEGER NOT NULL DEFAULT 0,
  apply_json  TEXT NOT NULL DEFAULT '',
  undone_at   TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_ads_actions_c ON ads_actions(customer_id, done_at);
-- 그림자 운영: 자동 운영이 꺼진 고객에게 '켜져 있었다면 했을 조치'를 기록만 하고 4주 뒤 실제 결과로 채점
CREATE TABLE IF NOT EXISTS ads_shadow (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id TEXT NOT NULL,
  day         TEXT NOT NULL,
  item_id     TEXT NOT NULL,
  name        TEXT NOT NULL DEFAULT '',
  op          TEXT NOT NULL,
  before_json TEXT NOT NULL DEFAULT '{}',
  result      TEXT NOT NULL DEFAULT '',
  value       INTEGER NOT NULL DEFAULT 0,
  scored_at   TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_ads_shadow_c ON ads_shadow(customer_id, day);
-- 날짜별 광고비 · 이익 (리포트가 올 때마다 그 기간의 날짜를 덮어쓴다) - 이탈 위험(광고비 급감) 판정에 쓴다
CREATE TABLE IF NOT EXISTS ads_history (
  customer_id TEXT NOT NULL,
  date        TEXT NOT NULL,
  cost        REAL NOT NULL DEFAULT 0,
  profit      REAL NOT NULL DEFAULT 0,
  clk         REAL NOT NULL DEFAULT 0,
  conv        REAL NOT NULL DEFAULT 0,
  sales       REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (customer_id, date)
);
-- 하루 횟수 제한 (고객 쿠팡 올리기 · AI 질문 · 알림톡). 이틀 지난 줄은 쓸 때 지운다
CREATE TABLE IF NOT EXISTS ads_limits (
  k   TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  n   INTEGER NOT NULL DEFAULT 0
);
-- 효과 검증 실험 - 처음 실험이 실린 리포트의 실험군 · 대조군 항목 숫자(하루 평균)를 찍어 두고, 한 기간 뒤 견준다
CREATE TABLE IF NOT EXISTS ads_experiments (
  customer_id   TEXT PRIMARY KEY,
  started_at    TEXT NOT NULL,
  snapshot_json TEXT NOT NULL DEFAULT '{}',
  status        TEXT NOT NULL DEFAULT 'running'
);
-- 보낼 편지함 (adsOutbox.js): 고객에게 바로 갈 메일을 자동 실행이 가져가 보냄. 보내면 줄을 지워 주소 · 내용이 남지 않음
CREATE TABLE IF NOT EXISTS ads_outbox (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id TEXT NOT NULL,
  kind        TEXT NOT NULL DEFAULT '',
  to_addr     TEXT NOT NULL,
  subject     TEXT NOT NULL,
  html        TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  claimed_at  TEXT NOT NULL DEFAULT '',
  tries       INTEGER NOT NULL DEFAULT 0
);
-- 문의 추적 (adsTrack.js), 광고로 온 방문 · 그 뒤의 전화 · 카톡 · 신청. 방문자는 무작위 번호(vid)뿐, 개인정보 없음
CREATE TABLE IF NOT EXISTS ads_track (
  customer_id TEXT NOT NULL,
  day   TEXT NOT NULL,
  vid   TEXT NOT NULL,
  type  TEXT NOT NULL,
  src   TEXT NOT NULL DEFAULT '',
  kw_id TEXT NOT NULL DEFAULT '',
  ag_id TEXT NOT NULL DEFAULT '',
  kw    TEXT NOT NULL DEFAULT '',
  q     TEXT NOT NULL DEFAULT '',
  value INTEGER NOT NULL DEFAULT 0,
  at    TEXT NOT NULL,
  outcome TEXT NOT NULL DEFAULT '',
  won   INTEGER NOT NULL DEFAULT 0,
  won_at TEXT NOT NULL DEFAULT '',
  dev   TEXT NOT NULL DEFAULT '',
  iph   TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (customer_id, day, vid, type)
);
CREATE INDEX IF NOT EXISTS idx_ads_track_vid ON ads_track(customer_id, vid, day);
-- 사장님이 직접 넣은 전화 · 예약 건수 (플레이스 · 블로그 광고는 자동으로 셀 수 없음). cost · through 는 넣은 날까지의 광고비
CREATE TABLE IF NOT EXISTS ads_calls (
  customer_id TEXT NOT NULL,
  month       TEXT NOT NULL,
  n           INTEGER NOT NULL DEFAULT 0,
  cost        INTEGER NOT NULL DEFAULT 0,
  through     TEXT NOT NULL DEFAULT '',
  updated_at  TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (customer_id, month));
-- 월말 결산 보고서 (고객 · 달마다 한 벌)
CREATE TABLE IF NOT EXISTS ads_monthly (
  customer_id TEXT NOT NULL,
  month       TEXT NOT NULL,
  json        TEXT NOT NULL,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (customer_id, month)
);
-- 구글 광고 (googleAds.js): 운영사가 등록한 구글 광고 계정 · 최신 리포트 · 승인해 반영한 기록
CREATE TABLE IF NOT EXISTS gads_accounts (
  customer_id    TEXT PRIMARY KEY,
  name           TEXT NOT NULL DEFAULT '',
  margin         REAL NOT NULL DEFAULT 25,
  organic        REAL NOT NULL DEFAULT 0,
  min_clicks     INTEGER NOT NULL DEFAULT 30,
  vat            INTEGER NOT NULL DEFAULT 0,
  refund_rate    REAL NOT NULL DEFAULT 0,
  conv_basis     TEXT NOT NULL DEFAULT 'purchase',
  brand_terms    TEXT NOT NULL DEFAULT '',
  max_daily_cost INTEGER NOT NULL DEFAULT 0,
  managed        INTEGER NOT NULL DEFAULT 1,
  memo           TEXT NOT NULL DEFAULT '',
  report_email   TEXT NOT NULL DEFAULT '',   -- 고객사 주간 요약 받을 이메일 (v61)
  margin_rules   TEXT NOT NULL DEFAULT '',   -- 상품별 마진 '단어=마진%' 쉼표로 (v62)
  auto_apply     INTEGER NOT NULL DEFAULT 0, -- 1 = 위험 낮은 제안(돈만 쓴 검색어 제외)은 자동 적용 (v62)
  setup_brief    TEXT NOT NULL DEFAULT '',   -- 처음 세팅안 요청 JSON {business, region, url, budget, at} (v63)
  margin_confirmed INTEGER NOT NULL DEFAULT 0, -- 1 = 마진율을 사람이 넣음, 0 = 기본 25% 로 가정한 값
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS gads_reports (
  customer_id TEXT PRIMARY KEY,
  json        TEXT NOT NULL,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS gads_actions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id TEXT NOT NULL,
  proposal_id TEXT NOT NULL DEFAULT '',
  item_key    TEXT NOT NULL DEFAULT '',
  op          TEXT NOT NULL,
  name        TEXT NOT NULL DEFAULT '',
  target      TEXT NOT NULL DEFAULT '{}',
  before_v    TEXT NOT NULL DEFAULT '',
  after_v     TEXT NOT NULL DEFAULT '',
  resource    TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'applied',
  by_name     TEXT NOT NULL DEFAULT '',
  done_at     TEXT NOT NULL DEFAULT '',
  undone_at   TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_gads_actions_c ON gads_actions(customer_id, done_at);
-- 메타 광고 (metaAds.js): 운영사가 등록한 메타 광고 계정 · 최신 리포트 · 승인해 반영한 기록 (v64)
CREATE TABLE IF NOT EXISTS meta_accounts (
  account_id  TEXT PRIMARY KEY,
  name        TEXT NOT NULL DEFAULT '',
  margin      REAL NOT NULL DEFAULT 30,
  organic     REAL NOT NULL DEFAULT 0,
  min_clicks  INTEGER NOT NULL DEFAULT 30,
  vat         INTEGER NOT NULL DEFAULT 1,
  lead_value  REAL NOT NULL DEFAULT 0,
  basis       TEXT NOT NULL DEFAULT 'click',
  managed     INTEGER NOT NULL DEFAULT 1,
  memo        TEXT NOT NULL DEFAULT '',
  report_email TEXT NOT NULL DEFAULT '',   -- 광고주 주간 요약 받을 이메일 (v65)
  margin_confirmed INTEGER NOT NULL DEFAULT 0, -- 1 = 마진율을 사람이 넣음, 0 = 기본 30% 로 가정한 값
  auto_level  INTEGER NOT NULL DEFAULT 0,  -- 자동 운영: 0 꺼짐 · 1 손해 줄이기만 · 2 예산 옮기기까지 (v66)
  auto_on_at  TEXT NOT NULL DEFAULT '',    -- 자동 운영을 켠 때 (첫 주는 손해 줄이기만)
  lead_org    INTEGER NOT NULL DEFAULT 0,  -- 신청을 받는 모집 홈페이지(associations.id). 0 = 잇지 않음 (v71)
  contract_value REAL NOT NULL DEFAULT 0,  -- 계약 1건 매출(원). 0 = 모름
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS meta_reports (
  account_id TEXT PRIMARY KEY,
  json       TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
-- 메타 월간 보고서 (계정 · 달마다 한 벌, v67)
CREATE TABLE IF NOT EXISTS gads_monthly (
  customer_id TEXT NOT NULL,
  month       TEXT NOT NULL,
  json        TEXT NOT NULL,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (customer_id, month)
);
CREATE TABLE IF NOT EXISTS meta_monthly (
  account_id TEXT NOT NULL,
  month      TEXT NOT NULL,
  json       TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (account_id, month)
);
CREATE TABLE IF NOT EXISTS meta_actions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id  TEXT NOT NULL,
  proposal_id TEXT NOT NULL DEFAULT '',
  obj_id      TEXT NOT NULL DEFAULT '',
  level       TEXT NOT NULL DEFAULT '',
  kind        TEXT NOT NULL,
  name        TEXT NOT NULL DEFAULT '',
  before_v    TEXT NOT NULL DEFAULT '',
  after_v     TEXT NOT NULL DEFAULT '',
  by_name     TEXT NOT NULL DEFAULT '',
  done_at     TEXT NOT NULL DEFAULT '',
  undone_at   TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_meta_actions_a ON meta_actions(account_id, done_at);
-- 메타 상담 신청 알림(metaAssets.js): 신청 번호 · 페이지 · 신청서 번호만. 신청자의 이름 · 연락처는 남기지 않는다
CREATE TABLE IF NOT EXISTS meta_lead_events (
  leadgen_id  TEXT PRIMARY KEY,
  page_id     TEXT NOT NULL,
  form_id     TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT '',
  received_at TEXT NOT NULL,
  alerted     INTEGER NOT NULL DEFAULT 0
);
-- 상담 챗봇 (chat.js), 대화방 하나 = 방문자 브라우저 하나. 열쇠(id)는 그 브라우저만 안다. IP 는 남기지 않는다
CREATE TABLE IF NOT EXISTS chat_threads (
  id            TEXT PRIMARY KEY,
  page          TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'bot',
  email         TEXT NOT NULL DEFAULT '',
  phone         TEXT NOT NULL DEFAULT '',
  name          TEXT NOT NULL DEFAULT '',
  kakao_ok      INTEGER NOT NULL DEFAULT 0,
  kakao_how     TEXT NOT NULL DEFAULT '',
  kakao_hash    TEXT NOT NULL DEFAULT '',
  friend_clicked INTEGER NOT NULL DEFAULT 0,
  ai_count      INTEGER NOT NULL DEFAULT 0,
  staff_unread  INTEGER NOT NULL DEFAULT 0,
  visitor_unread INTEGER NOT NULL DEFAULT 0,
  inquiry_at    TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chat_threads_status ON chat_threads(status, updated_at);
CREATE TABLE IF NOT EXISTS chat_messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  thread_id  TEXT NOT NULL,
  role       TEXT NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  extra      TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_chat_messages_thread ON chat_messages(thread_id, id);
-- 파워링크 광고주 (powerlink.js), 운영사 영업용. 네이버 광고 목록에 보이는 것만 담는다(연락처 없음)
CREATE TABLE IF NOT EXISTS powerlink_keywords (
  keyword     TEXT PRIMARY KEY,
  created_at  TEXT NOT NULL,
  last_run_at TEXT NOT NULL DEFAULT '',
  last_count  INTEGER NOT NULL DEFAULT 0,
  last_error  TEXT NOT NULL DEFAULT '',
  auto        INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS powerlink_ads (
  key        TEXT PRIMARY KEY,
  name       TEXT NOT NULL DEFAULT '',
  url        TEXT NOT NULL DEFAULT '',
  title      TEXT NOT NULL DEFAULT '',
  descr      TEXT NOT NULL DEFAULT '',
  period     TEXT NOT NULL DEFAULT '',
  first_seen TEXT NOT NULL,
  last_seen  TEXT NOT NULL,
  days       INTEGER NOT NULL DEFAULT 1,
  biz_name      TEXT NOT NULL DEFAULT '',
  ceo           TEXT NOT NULL DEFAULT '',
  biz_no        TEXT NOT NULL DEFAULT '',
  address       TEXT NOT NULL DEFAULT '',
  phone         TEXT NOT NULL DEFAULT '',
  mail_order_no TEXT NOT NULL DEFAULT '',
  inquiry_url   TEXT NOT NULL DEFAULT '',
  footer_at     TEXT NOT NULL DEFAULT '',
  footer_error  TEXT NOT NULL DEFAULT '',
  email         TEXT NOT NULL DEFAULT '',
  email_source  TEXT NOT NULL DEFAULT '',
  email_checked_at TEXT NOT NULL DEFAULT '',
  email_tries   INTEGER NOT NULL DEFAULT 0,
  ad_types      TEXT NOT NULL DEFAULT '',
  biz_status    TEXT NOT NULL DEFAULT '',
  email_masked  INTEGER NOT NULL DEFAULT 0,
  footer_has_email INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_powerlink_ads_seen ON powerlink_ads(last_seen, first_seen);
CREATE TABLE IF NOT EXISTS powerlink_consent (
  host         TEXT NOT NULL DEFAULT '',
  biz_no       TEXT NOT NULL DEFAULT '',
  consented_at TEXT NOT NULL DEFAULT '',
  note         TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (host, biz_no)
);
CREATE TABLE IF NOT EXISTS powerlink_hits (
  day     TEXT NOT NULL,
  keyword TEXT NOT NULL,
  rank    INTEGER NOT NULL,
  key     TEXT NOT NULL,
  PRIMARY KEY (day, keyword, rank)
);
CREATE INDEX IF NOT EXISTS idx_powerlink_hits_key ON powerlink_hits(key, day);
-- D1 무료 한도(하루 읽은 줄 500만)를 지키려고: 5분마다 '아직 안 읽은 곳' · '이메일 물을 곳' 을 표 전체를 훑지 않고 이 색인만 본다
CREATE INDEX IF NOT EXISTS idx_powerlink_kw_run ON powerlink_keywords(last_run_at, created_at);
CREATE INDEX IF NOT EXISTS idx_powerlink_ads_pending ON powerlink_ads(last_seen) WHERE footer_at = '';
CREATE INDEX IF NOT EXISTS idx_powerlink_ads_emailq2 ON powerlink_ads(email_checked_at) WHERE biz_no <> '' AND email = '' AND email_tries < 2;
`;

// 표가 없으면 DDL 을 적용 (idempotent). 이미 있으면 새 컬럼만 경량 마이그레이션.
// 마이그레이션 세대, migrateColumns 에 단계를 추가할 때마다 +1
// 36 = 두 갈래(트렁크 33 · 모집형 35)를 합친 세대. 양쪽 DB 모두 다시 한 번 마이그레이션을 타게 한다.
export const SCHEMA_VERSION = "71";

// ⚠️ 이 숫자를 올리는 걸 잊으면 **마이그레이션이 통째로 안 돈다.**
//
// 실제로 그렇게 났다. 52 로 올린 뒤 map_url 을 아래 목록에 더했는데 숫자는 그대로 뒀다.
// 라이브 DB 에는 이미 52 가 찍혀 있어 아래 패스트패스가 곧장 돌아 나갔고, ALTER TABLE 은
// 영영 실행되지 않았다. 몇 주 뒤 회장님이 저장을 누르자
//   D1_ERROR: no such column: map_url
// 이 떴다. 코드에는 마이그레이션이 멀쩡히 적혀 있었으므로 눈으로는 절대 안 보인다.
//
// 그래서 사람이 기억하는 것에 기대지 않는다. 저장하는 값에 **마이그레이션 코드 자체의
// 지문**을 붙인다. migrateColumns 를 한 글자라도 고치면 지문이 달라져 패스트패스가
// 저절로 풀린다. 숫자를 잊어도 안전하다.
//
// 지문이 바뀌면 마이그레이션이 한 번 더 도는데, 전부 "없으면 더한다" 라 여러 번 돌아도
// 문제가 없다(idempotent). 잘못 도는 비용은 왕복 몇 번, 안 도는 비용은 라이브 장애다.
const fingerprint = (src) => {
  let h = 5381;
  for (let i = 0; i < src.length; i++) h = ((h * 33) ^ src.charCodeAt(i)) >>> 0;
  return h.toString(36);
};
export const schemaStamp = () => `${SCHEMA_VERSION}.${fingerprint(String(migrateColumns))}`;

export async function ensureSchema(db) {
  const stamp = schemaStamp();
  // 가장 흔한 경우(도장이 같음)는 한 번만 묻고 끝낸다. 표가 없으면 이 줄이 실패해 아래로 간다.
  try {
    const v0 = await db.prepare("SELECT value FROM settings WHERE key='schema_version'").first();
    if (v0 && v0.value === stamp) return false;
  } catch {}
  const has = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='associations'").first();
  if (has) {
    // 패스트패스: 세대와 지문이 모두 같을 때만 마이그레이션 검사(~15회 왕복) 생략 → 콜드스타트 단축
    try {
      const v = await db.prepare("SELECT value FROM settings WHERE key='schema_version'").first();
      if (v && v.value === stamp) return false;
    } catch {}
    await migrateColumns(db);
    // 초구버전 DB 엔 settings 자체가 없을 수 있음 (버전 기록 전 보장)
    await db.prepare("CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL DEFAULT '')").run();
    await db.prepare("INSERT INTO settings (key, value) VALUES ('schema_version', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(stamp).run();
    return false;
  }
  const clean = SCHEMA_SQL.replace(/--[^\n]*\n/g, "\n");
  for (const st of clean.split(";").map((s) => s.trim()).filter(Boolean)) await db.prepare(st).run();
  await db.prepare("INSERT INTO settings (key, value) VALUES ('schema_version', ?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").bind(stamp).run();
  return true;
}

// 기존 배포 DB 업그레이드: 이후 버전에서 추가된 컬럼을 자동 반영 (무손실)
async function migrateColumns(db) {
  const cols = (await db.prepare("PRAGMA table_info(associations)").all()).results || [];
  if (!cols.some((c) => c.name === "custom_domain")) {
    await db.prepare("ALTER TABLE associations ADD COLUMN custom_domain TEXT NOT NULL DEFAULT ''").run();
    await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_assoc_domain ON associations(custom_domain) WHERE custom_domain != ''").run();
  }
  if (!cols.some((c) => c.name === "plan")) {
    await db.prepare("ALTER TABLE associations ADD COLUMN plan TEXT NOT NULL DEFAULT 'free'").run();
  }
  if (!cols.some((c) => c.name === "map_client_id")) {
    await db.prepare("ALTER TABLE associations ADD COLUMN map_client_id TEXT NOT NULL DEFAULT ''").run();
  }
  if (!cols.some((c) => c.name === "naver_verification")) {
    await db.prepare("ALTER TABLE associations ADD COLUMN naver_verification TEXT NOT NULL DEFAULT ''").run();
    await db.prepare("ALTER TABLE associations ADD COLUMN google_verification TEXT NOT NULL DEFAULT ''").run();
  }
  if (!cols.some((c) => c.name === "ga_measurement_id")) {
    await db.prepare("ALTER TABLE associations ADD COLUMN ga_measurement_id TEXT NOT NULL DEFAULT ''").run();
  }
  // 우리 직인(법인 인감) 그림
  if (!cols.some((c) => c.name === "seal_media")) {
    await db.prepare("ALTER TABLE associations ADD COLUMN seal_media TEXT NOT NULL DEFAULT ''").run();
  }
  // media 출처 컬럼 (기존 배포 업그레이드): 웹에서 담은 사진이 어디서 왔는지
  const medTbl = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='media'").first();
  if (medTbl) {
    const mcols = (await db.prepare("PRAGMA table_info(media)").all()).results || [];
    for (const col of ["source_name", "source_url"]) {
      if (!mcols.some((c) => c.name === col)) {
        await db.prepare(`ALTER TABLE media ADD COLUMN ${col} TEXT NOT NULL DEFAULT ''`).run();
      }
    }
  }

  // 임원 표시 · 게시글 공개 범위 (기존 배포 업그레이드)
  const postTbl = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='posts'").first();
  if (postTbl) {
    const pcols = (await db.prepare("PRAGMA table_info(posts)").all()).results || [];
    if (!pcols.some((c) => c.name === "audience")) {
      await db.prepare("ALTER TABLE posts ADD COLUMN audience TEXT NOT NULL DEFAULT 'all'").run();
    }
  }
  const userTbl = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='users'").first();
  if (userTbl) {
    const ucols = (await db.prepare("PRAGMA table_info(users)").all()).results || [];
    if (!ucols.some((c) => c.name === "officer")) {
      await db.prepare("ALTER TABLE users ADD COLUMN officer INTEGER NOT NULL DEFAULT 0").run();
    }
    if (!ucols.some((c) => c.name === "kakao_id")) {
      await db.prepare("ALTER TABLE users ADD COLUMN kakao_id TEXT NOT NULL DEFAULT ''").run();
      await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_kakao ON users(kakao_id) WHERE kakao_id != ''").run();
    }
    // 본인확인 표시 (투표 자격). 기존 계정은 '확인 안 됨' 으로 시작한다,
    // 없는 확인을 있다고 적어 두면 그 표가 근거로 쓰일 때 거짓이 된다.
    if (!ucols.some((c) => c.name === "verified_at")) {
      await db.prepare("ALTER TABLE users ADD COLUMN verified_at TEXT NOT NULL DEFAULT ''").run();
      await db.prepare("ALTER TABLE users ADD COLUMN verified_how TEXT NOT NULL DEFAULT ''").run();
      await db.prepare("ALTER TABLE users ADD COLUMN verified_by INTEGER NOT NULL DEFAULT 0").run();
    }
  }

  // businesses 계측 컬럼 (기존 배포 업그레이드): 등록 경로·갱신 시각
  const bizTbl = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='businesses'").first();
  if (bizTbl) {
    const bcols = (await db.prepare("PRAGMA table_info(businesses)").all()).results || [];
    if (!bcols.some((c) => c.name === "source")) {
      await db.prepare("ALTER TABLE businesses ADD COLUMN source TEXT NOT NULL DEFAULT 'self'").run();
    }
    if (!bcols.some((c) => c.name === "updated_at")) {
      await db.prepare("ALTER TABLE businesses ADD COLUMN updated_at TEXT").run();
    }
    for (const col of ["sns_instagram", "sns_youtube", "sns_blog", "sns_kakao", "sns_naver", "day_off_date", "map_url"]) {
      if (!bcols.some((c) => c.name === col)) {
        await db.prepare(`ALTER TABLE businesses ADD COLUMN ${col} TEXT NOT NULL DEFAULT ''`).run();
      }
    }
  }
  // products 표가 없으면 생성 (기존 배포 업그레이드): 점포 제품 진열
  const prodTbl = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='products'").first();
  if (!prodTbl) {
    await db.prepare(`CREATE TABLE products (id INTEGER PRIMARY KEY AUTOINCREMENT, business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE, association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE, name TEXT NOT NULL, price TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', image TEXT NOT NULL DEFAULT '', sold_out INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0, external_link TEXT, source TEXT NOT NULL DEFAULT 'self', created_at TEXT NOT NULL DEFAULT (datetime('now')))`).run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_products_biz ON products(business_id, hidden, sort_order)").run();
  }
  // coupons 표가 없으면 생성 (기존 배포 업그레이드): 보여주기 쿠폰
  const cpTbl = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='coupons'").first();
  if (!cpTbl) {
    await db.prepare(`CREATE TABLE coupons (id INTEGER PRIMARY KEY AUTOINCREMENT, business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE, association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE, title TEXT NOT NULL, terms TEXT NOT NULL DEFAULT '', valid_until TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')))`).run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_coupons_biz ON coupons(business_id)").run();
  }
  // v11 신규 표 (기존 배포 업그레이드): 소식·투표·행사 신청·회비
  const v11 = [
    ["updates", `CREATE TABLE updates (id INTEGER PRIMARY KEY AUTOINCREMENT, business_id INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE, association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE, body TEXT NOT NULL, image TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
      ["CREATE INDEX IF NOT EXISTS idx_updates_biz ON updates(business_id, created_at)", "CREATE INDEX IF NOT EXISTS idx_updates_assoc ON updates(association_id, created_at)"]],
    ["polls", `CREATE TABLE polls (id INTEGER PRIMARY KEY AUTOINCREMENT, association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', closes_at TEXT NOT NULL DEFAULT '', closed INTEGER NOT NULL DEFAULT 0, verify INTEGER NOT NULL DEFAULT 0, created_by INTEGER, created_at TEXT NOT NULL DEFAULT (datetime('now')))`, []],
    ["poll_votes", `CREATE TABLE poll_votes (id INTEGER PRIMARY KEY AUTOINCREMENT, poll_id INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE, user_id INTEGER NOT NULL, choice TEXT NOT NULL, verify TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(poll_id, user_id))`, []],
    ["event_rsvps", `CREATE TABLE event_rsvps (id INTEGER PRIMARY KEY AUTOINCREMENT, event_id INTEGER NOT NULL REFERENCES events(id) ON DELETE CASCADE, association_id INTEGER NOT NULL, user_id INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(event_id, user_id))`, []],
    ["dues", `CREATE TABLE dues (id INTEGER PRIMARY KEY AUTOINCREMENT, association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE, user_id INTEGER NOT NULL, period TEXT NOT NULL, memo TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(association_id, user_id, period))`, []],
  ];
  for (const [name, ddl, idx] of v11) {
    const tbl = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name=?").bind(name).first();
    if (!tbl) { await db.prepare(ddl).run(); for (const i of idx) await db.prepare(i).run(); }
  }
  // 홈 팝업 표 (기존 배포 업그레이드)
  const popTbl = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='popups'").first();
  if (!popTbl) {
    await db.prepare(`CREATE TABLE popups (id INTEGER PRIMARY KEY AUTOINCREMENT, association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE, title TEXT NOT NULL, body TEXT NOT NULL DEFAULT '', image TEXT NOT NULL DEFAULT '', link_url TEXT NOT NULL DEFAULT '', link_label TEXT NOT NULL DEFAULT '', start_date TEXT NOT NULL DEFAULT '', end_date TEXT NOT NULL DEFAULT '', enabled INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')))`).run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_popups_assoc ON popups(association_id, enabled)").run();
  }
  // v41: 언론 속 우리 골목, 수집 대기 줄. 표가 없으면 화면이 "열쇠가 없다" 가 아니라
  // 통째로 500 이 된다. 옛 배포에도 만들어 준다.
  const prTbl = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='press'").first();
  if (!prTbl) {
    await db.prepare(`CREATE TABLE press (id INTEGER PRIMARY KEY AUTOINCREMENT, association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE, title TEXT NOT NULL, url TEXT NOT NULL, source TEXT NOT NULL DEFAULT '', published_at TEXT NOT NULL DEFAULT '', snippet TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL DEFAULT 'news', term TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'new', created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(association_id, url))`).run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_press_assoc ON press(association_id, status, published_at)").run();
  }
  // v13 인덱스 (기존 배포 업그레이드): 행사 신청 상인회 집계·회비 월 조회
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_rsvp_assoc ON event_rsvps(association_id)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_dues_period ON dues(association_id, period)").run();
  // v14: 브랜드색 기본값을 임시 민트(#2bb3a3)에서 서초구 정체성 녹색(#0b8a46)으로 교체.
  //      옛 임시 기본값을 그대로 둔 테넌트만 갱신, 직접 색을 고른 테넌트는 건드리지 않음.
  if (cols.some((c) => c.name === "brand_color")) {
    await db.prepare("UPDATE associations SET brand_color='#0b8a46' WHERE brand_color='#2bb3a3'").run();
  }
  // v15: 홈 히어로 배경 사진 컬럼
  if (!cols.some((c) => c.name === "hero_image")) {
    await db.prepare("ALTER TABLE associations ADD COLUMN hero_image TEXT NOT NULL DEFAULT ''").run();
  }
  // v39: 홈 히어로 배경 영상 (선택). 사진은 poster 로 함께 쓰인다,
  // 영상이 뜨기 전과, 움직임을 꺼 둔 방문자에게 보이는 화면이 그 사진이다.
  if (!cols.some((c) => c.name === "hero_video")) {
    await db.prepare("ALTER TABLE associations ADD COLUMN hero_video TEXT NOT NULL DEFAULT ''").run();
  }
  // v40: 알림 자동화 스위치. 기본은 꺼짐, 켜기 전까지 자동 발송이 한 통도 나가지 않는다.
  // 기존 조직도 0 으로 들어온다. 알림톡을 실제로 쓰던 곳이면 관리 화면에서 한 번 켜 주면 된다.
  // (모르는 새 자동 발송이 시작돼 남의 크레딧이 줄어드는 쪽이 더 나쁘다)
  if (!cols.some((c) => c.name === "notify_auto")) {
    await db.prepare("ALTER TABLE associations ADD COLUMN notify_auto INTEGER NOT NULL DEFAULT 0").run();
  }
  // v17: 알림톡, 회원 휴대폰 + 선불 크레딧/원장/충전신청/발송로그
  const ucols = (await db.prepare("PRAGMA table_info(users)").all()).results || [];
  if (ucols.length && !ucols.some((c) => c.name === "phone")) {
    await db.prepare("ALTER TABLE users ADD COLUMN phone TEXT NOT NULL DEFAULT ''").run();
  }
  // 표 존재 여부를 한 번에 조회, 콜드스타트 왕복 절감 (표마다 조회하면 4회 → 1회)
  const have = new Set(((await db.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name IN ('notify_wallet','credit_ledger','credit_orders','message_log')"
  ).all()).results || []).map((r) => r.name));
  const v17 = [
    ["notify_wallet", `CREATE TABLE notify_wallet (association_id INTEGER PRIMARY KEY REFERENCES associations(id) ON DELETE CASCADE, balance INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL DEFAULT (datetime('now')))`, []],
    ["credit_ledger", `CREATE TABLE credit_ledger (id INTEGER PRIMARY KEY AUTOINCREMENT, association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE, kind TEXT NOT NULL, amount INTEGER NOT NULL, balance_after INTEGER NOT NULL, memo TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
      ["CREATE INDEX IF NOT EXISTS idx_ledger_assoc ON credit_ledger(association_id, created_at)"]],
    ["credit_orders", `CREATE TABLE credit_orders (id INTEGER PRIMARY KEY AUTOINCREMENT, association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE, amount INTEGER NOT NULL, depositor TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
      ["CREATE INDEX IF NOT EXISTS idx_corder_status ON credit_orders(status, created_at)"]],
    ["message_log", `CREATE TABLE message_log (id INTEGER PRIMARY KEY AUTOINCREMENT, association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE, channel TEXT NOT NULL DEFAULT 'alimtalk', kind TEXT NOT NULL DEFAULT '', recipient TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'sent', cost INTEGER NOT NULL DEFAULT 0, detail TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')))`,
      ["CREATE INDEX IF NOT EXISTS idx_msglog_assoc ON message_log(association_id, created_at)"]],
  ];
  // v25: 마진 계산, 발송 시점의 원가 스냅샷 + 대사용 참조
  const mcols = (await db.prepare("PRAGMA table_info(message_log)").all()).results || [];
  if (mcols.length && !mcols.some((c) => c.name === "cost_base")) {
    await db.prepare("ALTER TABLE message_log ADD COLUMN cost_base INTEGER NOT NULL DEFAULT 0").run();
    await db.prepare("ALTER TABLE message_log ADD COLUMN ref TEXT NOT NULL DEFAULT ''").run();
  }
  // v31: 조직 유형 (상인회 / 전자계약 전용)
  const acol = (await db.prepare("PRAGMA table_info(associations)").all()).results || [];
  if (acol.length && !acol.some((c) => c.name === "kind")) {
    await db.prepare("ALTER TABLE associations ADD COLUMN kind TEXT NOT NULL DEFAULT 'merchant'").run();
  }
  // v30: 공개 API 키 + 웹훅 큐
  const akTbl = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='api_keys'").first();
  if (!akTbl) {
    await db.prepare(`CREATE TABLE api_keys (id INTEGER PRIMARY KEY AUTOINCREMENT, association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE, name TEXT NOT NULL DEFAULT '', prefix TEXT NOT NULL, key_hash TEXT NOT NULL UNIQUE, webhook_url TEXT NOT NULL DEFAULT '', webhook_secret TEXT NOT NULL DEFAULT '', scopes TEXT NOT NULL DEFAULT 'read,write', last_used_at TEXT NOT NULL DEFAULT '', calls INTEGER NOT NULL DEFAULT 0, revoked_at TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')))`).run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_apikey_assoc ON api_keys(association_id)").run();
    await db.prepare(`CREATE TABLE webhook_queue (id INTEGER PRIMARY KEY AUTOINCREMENT, key_id INTEGER NOT NULL REFERENCES api_keys(id) ON DELETE CASCADE, event TEXT NOT NULL, payload TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, next_try_at TEXT NOT NULL DEFAULT (datetime('now')), delivered_at TEXT NOT NULL DEFAULT '', last_error TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')))`).run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_wh_pending ON webhook_queue(delivered_at, next_try_at)").run();
  }
  // v29: 외부(비회원) 서명자
  const extTbl = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='external_signers'").first();
  if (!extTbl) {
    await db.prepare(`CREATE TABLE external_signers (id INTEGER PRIMARY KEY AUTOINCREMENT, document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE, name TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', org TEXT NOT NULL DEFAULT '', sign_order INTEGER NOT NULL DEFAULT 0, declined_at TEXT NOT NULL DEFAULT '', decline_reason TEXT NOT NULL DEFAULT '', opened_at TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')))`).run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_extsigner_doc ON external_signers(document_id, sign_order)").run();
    await db.prepare(`CREATE TABLE ext_otp (id INTEGER PRIMARY KEY AUTOINCREMENT, external_id INTEGER NOT NULL REFERENCES external_signers(id) ON DELETE CASCADE, code_hash TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', attempts INTEGER NOT NULL DEFAULT 0, verified_at TEXT NOT NULL DEFAULT '', expires_at TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE (external_id))`).run();
  }
  // signatures 에 external_id 를 더하고 user_id 를 비울 수 있게, 컬럼 제약을 바꾸는 것이라
  // SQLite 에선 표를 다시 만드는 수밖에 없다. 기존 행은 그대로 옮긴다(무손실).
  const sg2 = (await db.prepare("PRAGMA table_info(signatures)").all()).results || [];
  if (sg2.length && !sg2.some((c) => c.name === "external_id")) {
    await db.prepare(`CREATE TABLE signatures_new (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
      user_id INTEGER, external_id INTEGER,
      signer_name TEXT NOT NULL, signature_image TEXT NOT NULL DEFAULT '',
      content_hash TEXT NOT NULL, ip TEXT NOT NULL DEFAULT '', user_agent TEXT NOT NULL DEFAULT '',
      verify_code TEXT NOT NULL UNIQUE, record_hash TEXT NOT NULL,
      verify_level TEXT NOT NULL DEFAULT 'password', prev_hash TEXT NOT NULL DEFAULT '',
      seal_ver INTEGER NOT NULL DEFAULT 3, fields_hash TEXT NOT NULL DEFAULT '',
      signed_at TEXT NOT NULL DEFAULT (datetime('now')))`).run();
    const cols = new Set(sg2.map((c) => c.name));
    const pick = (n, d) => (cols.has(n) ? n : d);
    await db.prepare(`INSERT INTO signatures_new (id, document_id, user_id, external_id, signer_name, signature_image,
      content_hash, ip, user_agent, verify_code, record_hash, verify_level, prev_hash, seal_ver, fields_hash, signed_at)
      SELECT id, document_id, user_id, NULL, signer_name, signature_image, content_hash, ip, user_agent, verify_code,
        record_hash, ${pick("verify_level", "'password'")}, ${pick("prev_hash", "''")}, ${pick("seal_ver", "1")},
        ${pick("fields_hash", "''")}, signed_at FROM signatures`).run();
    await db.prepare("DROP TABLE signatures").run();
    await db.prepare("ALTER TABLE signatures_new RENAME TO signatures").run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_sig_doc ON signatures(document_id)").run();
    await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_sig_doc_user ON signatures(document_id, user_id) WHERE user_id IS NOT NULL").run();
    await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_sig_doc_ext ON signatures(document_id, external_id) WHERE external_id IS NOT NULL").run();
  }
  // v28: 문서 감사 추적 (열람·인증·서명 이력)
  const evTbl2 = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='doc_events'").first();
  if (!evTbl2) {
    await db.prepare(`CREATE TABLE doc_events (id INTEGER PRIMARY KEY AUTOINCREMENT, document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE, user_id INTEGER NOT NULL DEFAULT 0, actor_name TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', ip TEXT NOT NULL DEFAULT '', user_agent TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')))`).run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_docev_doc ON doc_events(document_id, created_at)").run();
  }
  // v27: 계약서 서식(템플릿)
  const tplTbl = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='doc_templates'").first();
  if (!tplTbl) {
    await db.prepare(`CREATE TABLE doc_templates (id INTEGER PRIMARY KEY AUTOINCREMENT, association_id INTEGER NOT NULL DEFAULT 0, title TEXT NOT NULL, summary TEXT NOT NULL DEFAULT '', body TEXT NOT NULL, fields TEXT NOT NULL DEFAULT '[]', parties TEXT NOT NULL DEFAULT '[]', ordered INTEGER NOT NULL DEFAULT 0, created_by INTEGER REFERENCES users(id) ON DELETE SET NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`).run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_doctpl_assoc ON doc_templates(association_id, title)").run();
  }
  // v26: 봉인 v3, 필드값 해시 컬럼 (기존 서명은 빈 값 + seal_ver 그대로라 검증이 깨지지 않는다)
  const sgc = (await db.prepare("PRAGMA table_info(signatures)").all()).results || [];
  if (sgc.length && !sgc.some((c) => c.name === "fields_hash")) {
    await db.prepare("ALTER TABLE signatures ADD COLUMN fields_hash TEXT NOT NULL DEFAULT ''").run();
  }
  // v26: 계약서 필드 배치(서명·도장·입력 자리) + 채워진 값
  const fTbl = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='doc_fields'").first();
  if (!fTbl) {
    await db.prepare(`CREATE TABLE doc_fields (id INTEGER PRIMARY KEY AUTOINCREMENT, document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE, kind TEXT NOT NULL, label TEXT NOT NULL DEFAULT '', page INTEGER NOT NULL DEFAULT 0, x REAL NOT NULL DEFAULT 0, y REAL NOT NULL DEFAULT 0, w REAL NOT NULL DEFAULT 0.2, h REAL NOT NULL DEFAULT 0.04, assignee INTEGER NOT NULL DEFAULT 0, slot INTEGER NOT NULL DEFAULT 0, auto TEXT NOT NULL DEFAULT '', required INTEGER NOT NULL DEFAULT 1, sort INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')))`).run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_docfield_doc ON doc_fields(document_id, page, sort)").run();
    await db.prepare(`CREATE TABLE doc_field_values (id INTEGER PRIMARY KEY AUTOINCREMENT, field_id INTEGER NOT NULL REFERENCES doc_fields(id) ON DELETE CASCADE, document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE, user_id INTEGER NOT NULL DEFAULT 0, value TEXT NOT NULL DEFAULT '', image TEXT NOT NULL DEFAULT '', image_hash TEXT NOT NULL DEFAULT '', filled_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE (field_id))`).run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_docfieldval_doc ON doc_field_values(document_id)").run();
  }
  // v23: 상인회별 알림톡 단가 (규모·계약에 따라 다르게 받을 수 있게)
  const wcols = (await db.prepare("PRAGMA table_info(notify_wallet)").all()).results || [];
  if (wcols.length && !wcols.some((c) => c.name === "unit_price")) {
    await db.prepare("ALTER TABLE notify_wallet ADD COLUMN unit_price INTEGER NOT NULL DEFAULT 0").run();
  }
  // v22: 사슬 앵커 (시점 증거)
  const ancTbl = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='chain_anchor'").first();
  if (!ancTbl) {
    await db.prepare(`CREATE TABLE chain_anchor (id INTEGER PRIMARY KEY AUTOINCREMENT, head_hash TEXT NOT NULL, sig_count INTEGER NOT NULL DEFAULT 0, anchored_at TEXT NOT NULL, seal TEXT NOT NULL DEFAULT '', external TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')))`).run();
  }
  // v21: 서명 본인확인 OTP
  // 안건 투표 본인확인 (기존 배포 업그레이드)
  const pollTbl = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='polls'").first();
  if (pollTbl) {
    const pcols = (await db.prepare("PRAGMA table_info(polls)").all()).results || [];
    if (!pcols.some((c) => c.name === "verify")) {
      await db.prepare("ALTER TABLE polls ADD COLUMN verify INTEGER NOT NULL DEFAULT 0").run();
    }
    const vcols = (await db.prepare("PRAGMA table_info(poll_votes)").all()).results || [];
    if (vcols.length && !vcols.some((c) => c.name === "verify")) {
      await db.prepare("ALTER TABLE poll_votes ADD COLUMN verify TEXT NOT NULL DEFAULT ''").run();
    }
  }
  // v55: 단톡방에 링크 하나, 명부 대조로 자격을 가리고, 비밀/공개를 안건마다 고른다.
  //
  // 지금까지는 사람마다 다른 링크를 1:1 로 보내야 했다(화면이 "단톡방에 올리지 마세요" 라고
  // 경고한다). 회원이 125곳이면 회장님이 문자를 125번 보내야 하고, 실제로는 그래서
  // 안 보냈다. 단톡방에 하나 뿌리고, 들어온 분이 **상호·대표자 성함·전화번호 뒷 네 자리**로
  // 명부와 맞는지를 보는 쪽이 실제로 돌아간다.
  if (pollTbl) {
    const pc2 = (await db.prepare("PRAGMA table_info(polls)").all()).results || [];
    if (!pc2.some((c) => c.name === "roster_link")) {
      await db.prepare("ALTER TABLE polls ADD COLUMN roster_link INTEGER NOT NULL DEFAULT 0").run();
    }
    if (!pc2.some((c) => c.name === "secret")) {
      await db.prepare("ALTER TABLE polls ADD COLUMN secret INTEGER NOT NULL DEFAULT 0").run();
    }
    // v56: 후보를 여럿 두는 투표(회장 선거 등). 비어 있으면 지금까지와 똑같이
    // 찬성·반대·기권이므로, 이미 올라간 안건의 화면은 한 글자도 바뀌지 않는다.
    if (!pc2.some((c) => c.name === "options")) {
      await db.prepare("ALTER TABLE polls ADD COLUMN options TEXT NOT NULL DEFAULT ''").run();
    }
  }
  const ballotTbl = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='poll_ballots'").first();
  if (!ballotTbl) {
    await db.prepare("CREATE TABLE poll_ballots (id INTEGER PRIMARY KEY AUTOINCREMENT, poll_id INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE, choice TEXT NOT NULL, seq INTEGER NOT NULL DEFAULT 0)").run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_ballots_poll ON poll_ballots(poll_id)").run();
  }
  const triesTbl = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='poll_tries'").first();
  if (!triesTbl) {
    await db.prepare("CREATE TABLE poll_tries (id INTEGER PRIMARY KEY AUTOINCREMENT, poll_id INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE, who TEXT NOT NULL, tries INTEGER NOT NULL DEFAULT 0, first_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE (poll_id, who))").run();
  }

  const pollOtpTbl = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='poll_otp'").first();
  if (!pollOtpTbl) {
    await db.prepare(`CREATE TABLE poll_otp (id INTEGER PRIMARY KEY AUTOINCREMENT, poll_id INTEGER NOT NULL REFERENCES polls(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, code_hash TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', attempts INTEGER NOT NULL DEFAULT 0, verified_at TEXT NOT NULL DEFAULT '', expires_at TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE (poll_id, user_id))`).run();
  }

  const otpTbl = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='sign_otp'").first();
  if (!otpTbl) {
    await db.prepare(`CREATE TABLE sign_otp (id INTEGER PRIMARY KEY AUTOINCREMENT, document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, code_hash TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', attempts INTEGER NOT NULL DEFAULT 0, verified_at TEXT NOT NULL DEFAULT '', expires_at TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE (document_id, user_id))`).run();
  }
  // v19: 서명 사슬, 직전 봉인값·봉인 버전 (기존 서명은 seal_ver=1 로 남아 그대로 검증됨)
  const scols = (await db.prepare("PRAGMA table_info(signatures)").all()).results || [];
  if (scols.length && !scols.some((c) => c.name === "prev_hash")) {
    await db.prepare("ALTER TABLE signatures ADD COLUMN prev_hash TEXT NOT NULL DEFAULT ''").run();
    // 이미 있던 서명은 구버전 봉인이므로 1 로 표시해야 검증이 깨지지 않는다
    await db.prepare("ALTER TABLE signatures ADD COLUMN seal_ver INTEGER NOT NULL DEFAULT 1").run();
    await db.prepare("ALTER TABLE signatures ADD COLUMN verify_level TEXT NOT NULL DEFAULT 'password'").run();
  }
  // v18: 전자계약, 서명 거절 사유, 계약서 PDF 첨부, 리마인더 발송 시각
  const rcols = (await db.prepare("PRAGMA table_info(signature_requests)").all()).results || [];
  if (rcols.length && !rcols.some((c) => c.name === "declined_at")) {
    await db.prepare("ALTER TABLE signature_requests ADD COLUMN declined_at TEXT NOT NULL DEFAULT ''").run();
    await db.prepare("ALTER TABLE signature_requests ADD COLUMN decline_reason TEXT NOT NULL DEFAULT ''").run();
  }
  const dcols = (await db.prepare("PRAGMA table_info(documents)").all()).results || [];
  if (dcols.length && !dcols.some((c) => c.name === "attachment")) {
    await db.prepare("ALTER TABLE documents ADD COLUMN attachment TEXT NOT NULL DEFAULT ''").run();
    await db.prepare("ALTER TABLE documents ADD COLUMN attachment_name TEXT NOT NULL DEFAULT ''").run();
    await db.prepare("ALTER TABLE documents ADD COLUMN attachment_hash TEXT NOT NULL DEFAULT ''").run();
  }
  if (dcols.length && !dcols.some((c) => c.name === "last_remind_at")) {
    await db.prepare("ALTER TABLE documents ADD COLUMN last_remind_at TEXT NOT NULL DEFAULT ''").run();
  }
  // 작성 중(초안). 옛 문서는 전부 0, 이미 발송된 계약이므로 초안일 수 없다.
  if (dcols.length && !dcols.some((c) => c.name === "draft")) {
    await db.prepare("ALTER TABLE documents ADD COLUMN draft INTEGER NOT NULL DEFAULT 0").run();
  }
  // 당사자 자리(1 = 첫 번째 당사자…). 보내기 전에는 서명자가 아직 정해지지 않아
  // 사람 대신 '몇 번째 당사자' 로만 놓아 둔다. 보낼 때 실제 사람으로 확정된다.
  const fcols = (await db.prepare("PRAGMA table_info(doc_fields)").all()).results || [];
  if (fcols.length && !fcols.some((c) => c.name === "slot")) {
    await db.prepare("ALTER TABLE doc_fields ADD COLUMN slot INTEGER NOT NULL DEFAULT 0").run();
  }
  // 사람이 아니라 우리가 채우는 자리 ('seal' = 조직 직인). 회사는 계약마다 서명하지 않는다,
  // 직인이 이미 찍힌 계약서를 보낸다.
  if (fcols.length && !fcols.some((c) => c.name === "auto")) {
    await db.prepare("ALTER TABLE doc_fields ADD COLUMN auto TEXT NOT NULL DEFAULT ''").run();
  }
  // 당사자 자리의 이름 (임대인·임차인·갑·을). 없어도 '1번째 당사자' 로 동작한다.
  await db.prepare(`CREATE TABLE IF NOT EXISTS doc_parties (
    document_id INTEGER NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    slot INTEGER NOT NULL, name TEXT NOT NULL DEFAULT '', PRIMARY KEY (document_id, slot))`).run();
  // v46: 대량 발송 명단. 한 요청으로 다 못 보내므로 받는 사람을 적어 두고 나눠 보낸다.
  await db.prepare(`CREATE TABLE IF NOT EXISTS doc_batches (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
    source_id INTEGER NOT NULL, title TEXT NOT NULL DEFAULT '',
    ordered INTEGER NOT NULL DEFAULT 0, due_date TEXT NOT NULL DEFAULT '',
    slot INTEGER NOT NULL DEFAULT 0, fixed TEXT NOT NULL DEFAULT '[]',
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')))`).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_docbatch_assoc ON doc_batches(association_id, id)").run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS doc_batch_rows (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_id INTEGER NOT NULL REFERENCES doc_batches(id) ON DELETE CASCADE,
    seq INTEGER NOT NULL DEFAULT 0, name TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', org TEXT NOT NULL DEFAULT '',
    vars TEXT NOT NULL DEFAULT '{}', status TEXT NOT NULL DEFAULT 'pending',
    document_id INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')))`).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_docbatchrow ON doc_batch_rows(batch_id, status, seq)").run();
  // v47: 부서(팀). 인사팀의 근로계약서가 영업팀 화면에 뜨지 않게 하는 경계.
  // 기본은 꺼짐, 켜지 않으면 지금까지와 똑같이 담당자가 조직의 계약을 모두 본다.
  await db.prepare(`CREATE TABLE IF NOT EXISTS teams (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
    name TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')))`).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_team_assoc ON teams(association_id, name)").run();
  const ucols2 = (await db.prepare("PRAGMA table_info(users)").all()).results || [];
  if (ucols2.length && !ucols2.some((c) => c.name === "team_id"))
    await db.prepare("ALTER TABLE users ADD COLUMN team_id INTEGER NOT NULL DEFAULT 0").run();
  // 옛 계약은 team_id=0 으로 남는다, 0 은 '부서 없음 = 전체 공개' 라, 부서를 켜도
  // 지난 계약이 갑자기 사라지지 않는다. 이게 이 기능에서 가장 중요한 기본값이다.
  if (dcols.length && !dcols.some((c) => c.name === "team_id")) {
    await db.prepare("ALTER TABLE documents ADD COLUMN team_id INTEGER NOT NULL DEFAULT 0").run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_doc_team ON documents(association_id, team_id)").run();
  }
  const bcols = (await db.prepare("PRAGMA table_info(doc_batches)").all()).results || [];
  if (bcols.length && !bcols.some((c) => c.name === "team_id"))
    await db.prepare("ALTER TABLE doc_batches ADD COLUMN team_id INTEGER NOT NULL DEFAULT 0").run();
  // v50: 회비를 금액으로 적는다. 예전에는 '냈다/안 냈다' 체크뿐이라 얼마가 걷혔는지
  // 알 수 없었고, 임원이 결국 엑셀을 따로 썼다. 그러면 두 장부가 어긋난다.
  // amount 0 은 '금액 없이 체크만 한 옛 기록' 이다, 지우지 않는다.
  {
    const dc = (await db.prepare("PRAGMA table_info(dues)").all()).results || [];
    if (dc.length && !dc.some((c) => c.name === "amount"))
      await db.prepare("ALTER TABLE dues ADD COLUMN amount INTEGER NOT NULL DEFAULT 0").run();
    if (cols.length && !cols.some((c) => c.name === "dues_amount"))
      await db.prepare("ALTER TABLE associations ADD COLUMN dues_amount INTEGER NOT NULL DEFAULT 0").run();
  }

  // v49: 가게별 열람 수. 상인회가 재계약할 때 실제로 묻는 것은 "우리 골목에서 어느 가게가
  // 잘 보였나" 인데, 지금까지는 상인회 전체 합계만 있고 가게별 숫자가 없었다.
  // 하루 한 줄로 접어 둔다, 방문 한 건씩 남기면 표가 금세 못 쓰게 커진다.
  await db.prepare(`CREATE TABLE IF NOT EXISTS business_views (
    business_id    INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
    day            TEXT NOT NULL,               -- KST 기준 YYYY-MM-DD
    views          INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (business_id, day))`).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_bizview_assoc ON business_views(association_id, day)").run();

  // v51: 쿠폰 사용. 쿠폰을 걸어 두기만 하고 "몇 명이나 썼어요?" 에 답을 못 하면,
  // 상인회는 다음 해 총회에서 홈페이지 예산을 못 지킨다. 하루 한 줄로 접어 둔다.
  await db.prepare(`CREATE TABLE IF NOT EXISTS coupon_uses (
    coupon_id      INTEGER NOT NULL REFERENCES coupons(id) ON DELETE CASCADE,
    business_id    INTEGER NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
    association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
    day            TEXT NOT NULL,
    uses           INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (coupon_id, day))`).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_couponuse_assoc ON coupon_uses(association_id, day)").run();

  // v52: 회비 입금 계좌. 독촉 문구에 "어디로 넣으시라" 가 없으면 받는 사람은 결국
  // 총무에게 전화해서 물어야 하고, 그러면 독촉을 보낸 의미가 없다.
  if (cols.length && !cols.some((c) => c.name === "dues_account"))
    await db.prepare("ALTER TABLE associations ADD COLUMN dues_account TEXT NOT NULL DEFAULT ''").run();

  // v54: 간편동의서. 새 상인회를 열 때 점포 명단을 만들려면 개인정보 동의가 필요한데,
  // 동의를 받으려면 보낼 명단이 먼저 있어야 한다, 그 고리를 끊는다.
  // 링크 하나를 뿌리면 사장님이 직접 열고 적고 서명한다.
  await db.prepare(`CREATE TABLE IF NOT EXISTS consent_forms (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
    token          TEXT NOT NULL UNIQUE,
    title          TEXT NOT NULL,
    body           TEXT NOT NULL,
    ask_address    INTEGER NOT NULL DEFAULT 1,
    enabled        INTEGER NOT NULL DEFAULT 1,
    created_at     TEXT NOT NULL DEFAULT (datetime('now')))`).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_consentform_assoc ON consent_forms(association_id, enabled)").run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS consents (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    form_id        INTEGER NOT NULL REFERENCES consent_forms(id) ON DELETE CASCADE,
    association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
    biz_name       TEXT NOT NULL,
    name           TEXT NOT NULL,
    phone          TEXT NOT NULL,
    email          TEXT NOT NULL DEFAULT '',
    address        TEXT NOT NULL DEFAULT '',
    category       TEXT NOT NULL DEFAULT '',
    signature      TEXT NOT NULL DEFAULT '',
    body_hash      TEXT NOT NULL,
    ip             TEXT NOT NULL DEFAULT '',
    user_agent     TEXT NOT NULL DEFAULT '',
    status         TEXT NOT NULL DEFAULT 'new',
    business_id    INTEGER NOT NULL DEFAULT 0,
    created_at     TEXT NOT NULL DEFAULT (datetime('now')))`).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_consent_assoc ON consents(association_id, status, created_at)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_consent_form ON consents(form_id)").run();

  // v48: 유어딜 가게 번호. 이 번호가 있는 점포의 이용권을 홈 '우리 골목 이용권' 에 건다.
  // 0 = 유어딜을 안 쓰는 가게 (대부분). 번호는 유어딜이 발급한 셀러 번호를 그대로 적는다.
  {
    const bz = (await db.prepare("PRAGMA table_info(businesses)").all()).results || [];
    if (bz.length && !bz.some((c) => c.name === "urdeal_seller_id"))
      await db.prepare("ALTER TABLE businesses ADD COLUMN urdeal_seller_id INTEGER NOT NULL DEFAULT 0").run();
  }
  if (!cols.some((c) => c.name === "team_scope"))
    await db.prepare("ALTER TABLE associations ADD COLUMN team_scope INTEGER NOT NULL DEFAULT 0").run();

  // v49: 회비를 안 걷는 상인회는 장부를 감춘다. 기본 1(켜짐), 이미 쓰던 곳은 그대로다.
  if (cols.length && !cols.some((c) => c.name === "uses_dues"))
    await db.prepare("ALTER TABLE associations ADD COLUMN uses_dues INTEGER NOT NULL DEFAULT 1").run();
  for (const [name, ddl, idx] of v17) {
    if (have.has(name)) continue;
    await db.prepare(ddl).run();
    for (const i of idx) await db.prepare(i).run();
  }
  // events 대표 이미지 컬럼 (기존 배포 업그레이드)
  const evTbl = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='events'").first();
  if (evTbl) {
    const ecols = (await db.prepare("PRAGMA table_info(events)").all()).results || [];
    if (!ecols.some((c) => c.name === "image")) {
      await db.prepare("ALTER TABLE events ADD COLUMN image TEXT NOT NULL DEFAULT ''").run();
    }
  }
  // 조회 빈도 높은 owner_id 인덱스 (기존 배포 업그레이드 · businesses 존재 시)
  if (bizTbl) await db.prepare("CREATE INDEX IF NOT EXISTS idx_business_owner ON businesses(owner_id)").run();
  // applications 표가 없으면 생성 (기존 배포 업그레이드)
  const appTbl = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='applications'").first();
  if (!appTbl) {
    await db.prepare("CREATE TABLE applications (id INTEGER PRIMARY KEY AUTOINCREMENT, assoc_name TEXT NOT NULL, contact_name TEXT NOT NULL DEFAULT '', contact_email TEXT NOT NULL, contact_phone TEXT NOT NULL DEFAULT '', message TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', stage TEXT NOT NULL DEFAULT 'new', source TEXT NOT NULL DEFAULT 'apply', next_action_at TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT (datetime('now')))").run();
    await db.prepare("CREATE INDEX IF NOT EXISTS idx_app_status ON applications(status, created_at)").run();
  } else {
    // v16: 영업 파이프라인 (단계·발굴 경로·다음 연락일)
    const acols = (await db.prepare("PRAGMA table_info(applications)").all()).results || [];
    if (!acols.some((c) => c.name === "stage"))
      await db.prepare("ALTER TABLE applications ADD COLUMN stage TEXT NOT NULL DEFAULT 'new'").run();
    if (!acols.some((c) => c.name === "source"))
      await db.prepare("ALTER TABLE applications ADD COLUMN source TEXT NOT NULL DEFAULT 'apply'").run();
    if (!acols.some((c) => c.name === "next_action_at"))
      await db.prepare("ALTER TABLE applications ADD COLUMN next_action_at TEXT NOT NULL DEFAULT ''").run();
  }
  // v16: 영업 기록 (연락·미팅 메모)
  await db.prepare(`CREATE TABLE IF NOT EXISTS application_notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    application_id INTEGER NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    actor_name TEXT NOT NULL DEFAULT '', body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')))`).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_appnote_app ON application_notes(application_id, created_at)").run();

  // v32: 주소(slug)를 짧은 영문으로.
  // 한글 slug 는 링크로 복사될 때 한 글자가 9바이트(%EC%84%9C…)로 늘어나 알림톡 버튼·명함에 쓸 수 없다.
  // 이미 나간 링크를 살려 두기 위해 옛 주소를 alias 로 남기고 새 주소로 301 이동시킨다.
  await db.prepare(`CREATE TABLE IF NOT EXISTS slug_aliases (
    slug TEXT PRIMARY KEY,
    association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL DEFAULT (datetime('now')))`).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_slug_alias_assoc ON slug_aliases(association_id)").run();

  // v33[모집형]: 가맹점·회원 모집 랜딩페이지, 랜딩 구성 + 상담 신청 DB
  if (acol.length && !acol.some((c) => c.name === "landing_layout")) {
    await db.prepare("ALTER TABLE associations ADD COLUMN landing_layout TEXT").run();
  }
  await db.prepare(`CREATE TABLE IF NOT EXISTS leads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
    name TEXT NOT NULL, phone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
    region TEXT NOT NULL DEFAULT '', budget TEXT NOT NULL DEFAULT '', funnel TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'new', memo TEXT NOT NULL DEFAULT '',
    agree_marketing INTEGER NOT NULL DEFAULT 0, source TEXT NOT NULL DEFAULT 'landing',
    created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT '')`).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_lead_assoc ON leads(association_id, created_at)").run();

  // v34: 광고 성과 계측(UTM·방문수) · 캠페인 사본 · 초안 발행 · 랜딩 사진 보관함
  if (acol.length && !acol.some((c) => c.name === "landing_draft")) {
    await db.prepare("ALTER TABLE associations ADD COLUMN landing_draft TEXT").run();
  }
  const lcol = (await db.prepare("PRAGMA table_info(leads)").all()).results || [];
  if (lcol.length && !lcol.some((c) => c.name === "utm_source")) {
    for (const c of ["utm_source", "utm_medium", "utm_campaign", "referrer", "variant"])
      await db.prepare(`ALTER TABLE leads ADD COLUMN ${c} TEXT NOT NULL DEFAULT ''`).run();
  }
  // v70: 메타 픽셀 · 광고(소재)별 계약 집계
  if (lcol.length && !lcol.some((c) => c.name === "utm_content"))
    await db.prepare("ALTER TABLE leads ADD COLUMN utm_content TEXT NOT NULL DEFAULT ''").run();
  if (lcol.length && !lcol.some((c) => c.name === "utm_ad_id"))
    await db.prepare("ALTER TABLE leads ADD COLUMN utm_ad_id TEXT NOT NULL DEFAULT ''").run();
  if (cols.length && !cols.some((c) => c.name === "meta_pixel_id"))
    await db.prepare("ALTER TABLE associations ADD COLUMN meta_pixel_id TEXT NOT NULL DEFAULT ''").run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS landing_variants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
    slug TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', layout TEXT, draft TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE (association_id, slug))`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS landing_views (
    association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
    variant TEXT NOT NULL DEFAULT '', day TEXT NOT NULL, views INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (association_id, variant, day))`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS landing_assets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
    filename TEXT NOT NULL, original_name TEXT NOT NULL DEFAULT '', size INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')))`).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_landing_asset_assoc ON landing_assets(association_id, created_at)").run();

  // v38: 전화 클릭, 전환율에서 통째로 빠져 있던 경로
  const vcol = (await db.prepare("PRAGMA table_info(landing_views)").all()).results || [];
  if (vcol.length && !vcol.some((c) => c.name === "calls")) {
    await db.prepare("ALTER TABLE landing_views ADD COLUMN calls INTEGER NOT NULL DEFAULT 0").run();
  }

  // v41: 상인회 홈 A/B, 성과 셋을 따로 센다. 모집 랜딩은 '상담 신청' 하나였지만
  //      상인회 홈은 무엇이 성공인지가 하나가 아니다(입점 신청·가게 열람·찾기).
  for (const c of ["signups", "bizviews", "finds"]) {
    const cols = (await db.prepare("PRAGMA table_info(landing_views)").all()).results || [];
    if (!cols.some((x) => x.name === c))
      await db.prepare(`ALTER TABLE landing_views ADD COLUMN ${c} INTEGER NOT NULL DEFAULT 0`).run();
  }
  // v37: 상담 폼의 업종별 추가 질문 답변
  if (lcol.length && !lcol.some((c) => c.name === "extra")) {
    await db.prepare("ALTER TABLE leads ADD COLUMN extra TEXT NOT NULL DEFAULT ''").run();
  }
  // v35: 랜딩형 제품의 업종 프리셋 (프랜차이즈·학원·헬스장·병원·분양…)
  if (acol.length && !acol.some((c) => c.name === "preset")) {
    await db.prepare("ALTER TABLE associations ADD COLUMN preset TEXT NOT NULL DEFAULT 'franchise'").run();
  }

  // v38: 행사의 시간·접수·주최·문의 (포스터에는 적히는데 날짜 칸에는 안 담기던 것들)
  if (evTbl) {
    const ec = (await db.prepare("PRAGMA table_info(events)").all()).results || [];
    for (const col of ["time_text", "signup", "host", "contact"]) {
      if (!ec.some((c) => c.name === col)) {
        await db.prepare(`ALTER TABLE events ADD COLUMN ${col} TEXT NOT NULL DEFAULT ''`).run();
      }
    }
    // 이미 열린 행사는 지금까지처럼 참가 신청을 받는다(1). 끄는 것은 관리자가 고른다.
    if (!ec.some((c) => c.name === "rsvp")) {
      await db.prepare("ALTER TABLE events ADD COLUMN rsvp INTEGER NOT NULL DEFAULT 1").run();
    }
    // v42: 홈 대문에 세울 행사. 기본 0 이라 켜기 전까지 홈은 예전과 똑같이 보인다.
    if (!ec.some((c) => c.name === "cover")) {
      await db.prepare("ALTER TABLE events ADD COLUMN cover INTEGER NOT NULL DEFAULT 0").run();
    }
  }
  // v43: 공지에 사진 여러 장.
  //
  // 지금까지 공지는 대표 이미지 한 장이었다. 그런데 상인회가 올리고 싶은 것은 '한 장' 이 아니라
  // **그날 하루**다, 수여식 한 장, 간담회 두 장, 단체사진 한 장. 한 장만 되니 회장님은
  // 같은 일을 공지 넷으로 쪼개 올리게 되고, 그러면 공지 목록이 사진첩이 되어 정작 읽을
  // 공지가 밀려난다. 실제로 제7호 지정식 사진 다섯 장을 올릴 자리가 없었다.
  //
  // 줄바꿈으로 이어 붙인다. 표를 하나 더 만들지 않는 이유는 **순서가 곧 뜻**이기 때문이다,
  // 첫 줄이 대표 사진이고, 목록·사진판에 나가는 것도 그 한 장이다. 표로 떼면 순서를 지키려고
  // 정렬 칸을 또 두어야 하고, 그 칸이 비는 순간 사진 차례가 뒤섞인다.
  // 기존 image 칸은 그대로 둔다, 이미 올라간 공지가 한 글자도 안 바뀐다.
  {
    const nc = (await db.prepare("PRAGMA table_info(notices)").all()).results || [];
    if (nc.length && !nc.some((c) => c.name === "images")) {
      await db.prepare("ALTER TABLE notices ADD COLUMN images TEXT NOT NULL DEFAULT ''").run();
    }
  }
  // v38: 상인회 자체의 SNS 계정 (바닥글 링크)
  for (const col of ["sns_instagram", "sns_youtube", "sns_blog", "sns_naver"]) {
    if (acol.length && !acol.some((c) => c.name === col)) {
      await db.prepare(`ALTER TABLE associations ADD COLUMN ${col} TEXT NOT NULL DEFAULT ''`).run();
    }
  }

  // v57: 월 구독 정기결제(토스 자동결제). 조직당 구독 한 줄 + 결제 기록.
  await db.prepare(`CREATE TABLE IF NOT EXISTS subscriptions (
  association_id INTEGER PRIMARY KEY REFERENCES associations(id) ON DELETE CASCADE,
  plan           TEXT NOT NULL DEFAULT 'basic',
  monthly_amount INTEGER NOT NULL DEFAULT 0,
  setup_amount   INTEGER NOT NULL DEFAULT 0,
  setup_paid_at  TEXT NOT NULL DEFAULT '',
  status         TEXT NOT NULL DEFAULT 'offered',
  customer_key   TEXT NOT NULL UNIQUE,
  billing_key    TEXT NOT NULL DEFAULT '',
  card_label     TEXT NOT NULL DEFAULT '',
  billing_day    INTEGER NOT NULL DEFAULT 0,
  next_charge_on TEXT NOT NULL DEFAULT '',
  retry_on       TEXT NOT NULL DEFAULT '',
  fail_count     INTEGER NOT NULL DEFAULT 0,
  last_error     TEXT NOT NULL DEFAULT '',
  started_at     TEXT NOT NULL DEFAULT '',
  canceled_at    TEXT NOT NULL DEFAULT '',
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at     TEXT NOT NULL DEFAULT (datetime('now')))`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS billing_payments (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  association_id INTEGER NOT NULL REFERENCES associations(id) ON DELETE CASCADE,
  order_id       TEXT NOT NULL UNIQUE,
  kind           TEXT NOT NULL DEFAULT 'monthly',
  amount         INTEGER NOT NULL,
  period         TEXT NOT NULL DEFAULT '',
  order_name     TEXT NOT NULL DEFAULT '',
  status         TEXT NOT NULL DEFAULT 'pending',
  payment_key    TEXT NOT NULL DEFAULT '',
  receipt_url    TEXT NOT NULL DEFAULT '',
  error          TEXT NOT NULL DEFAULT '',
  approved_at    TEXT NOT NULL DEFAULT '',
  created_at     TEXT NOT NULL DEFAULT (datetime('now')))`).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_sub_due ON subscriptions(status, next_charge_on)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_billpay_assoc ON billing_payments(association_id, id)").run();

  // v58: 네이버 광고 리포트, 광고주 목록과 고객사별 최신 리포트 (ads.js)
  await db.prepare(`CREATE TABLE IF NOT EXISTS ads_clients (
  customer_id TEXT PRIMARY KEY,
  name        TEXT NOT NULL DEFAULT '',
  naver_name  TEXT NOT NULL DEFAULT '',
  login_id    TEXT NOT NULL DEFAULT '',
  email       TEXT NOT NULL DEFAULT '',
  margin      REAL NOT NULL DEFAULT 25,
  organic     REAL NOT NULL DEFAULT 0,
  min_clicks  INTEGER NOT NULL DEFAULT 30,
  vat         INTEGER NOT NULL DEFAULT 0,
  enabled     INTEGER NOT NULL DEFAULT 0,
  token       TEXT NOT NULL UNIQUE,
  memo        TEXT NOT NULL DEFAULT '',
  added_at    TEXT NOT NULL DEFAULT '',
  last_at     TEXT NOT NULL DEFAULT '',
  last_cost   REAL NOT NULL DEFAULT 0,
  last_profit REAL NOT NULL DEFAULT 0,
  last_sales  REAL NOT NULL DEFAULT 0,
  last_alerts INTEGER NOT NULL DEFAULT 0,
  coupang_at     TEXT NOT NULL DEFAULT '',
  coupang_cost   REAL NOT NULL DEFAULT 0,
  coupang_profit REAL NOT NULL DEFAULT 0,
  frequency      TEXT NOT NULL DEFAULT 'daily',
  phone          TEXT NOT NULL DEFAULT '',
  alimtalk       INTEGER NOT NULL DEFAULT 0,
  meta_account_id    TEXT NOT NULL DEFAULT '',
  google_customer_id TEXT NOT NULL DEFAULT '',
  manager        TEXT NOT NULL DEFAULT '',
  view_count     INTEGER NOT NULL DEFAULT 0,
  last_view_at   TEXT NOT NULL DEFAULT '',
  last_mode      TEXT NOT NULL DEFAULT '',
  last_diag      TEXT NOT NULL DEFAULT '',
  max_bid        INTEGER NOT NULL DEFAULT 0,
  started_at     TEXT NOT NULL DEFAULT '',
  tuning         TEXT NOT NULL DEFAULT '',
  last_tracking  TEXT NOT NULL DEFAULT '',
  conv_basis      TEXT NOT NULL DEFAULT 'purchase',
  refund_rate     TEXT NOT NULL DEFAULT '',
  product_margins TEXT NOT NULL DEFAULT '',
  experiment      INTEGER NOT NULL DEFAULT 0,
  last_backtest   TEXT NOT NULL DEFAULT '',
  autopilot       INTEGER NOT NULL DEFAULT 0,
  autopilot_plus  INTEGER NOT NULL DEFAULT 0,
  spend_guard     INTEGER NOT NULL DEFAULT 15,
  margin_confirmed INTEGER NOT NULL DEFAULT 0,
  autopilot_on_at TEXT NOT NULL DEFAULT '',
  sent_on         TEXT NOT NULL DEFAULT '',
  max_daily_cost  INTEGER NOT NULL DEFAULT 0,
  goal            TEXT NOT NULL DEFAULT 'profit',
  naver_creds     TEXT NOT NULL DEFAULT '')`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS ads_reports (
  customer_id TEXT PRIMARY KEY,
  json        TEXT NOT NULL,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now')))`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS ads_coupang_reports (
  customer_id TEXT PRIMARY KEY,
  json        TEXT NOT NULL,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now')))`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS ads_actions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id TEXT NOT NULL,
  platform    TEXT NOT NULL DEFAULT 'naver',
  item_id     TEXT NOT NULL DEFAULT '',
  item_name   TEXT NOT NULL DEFAULT '',
  level       TEXT NOT NULL DEFAULT '',
  campaign    TEXT NOT NULL DEFAULT '',
  action      TEXT NOT NULL DEFAULT '',
  memo        TEXT NOT NULL DEFAULT '',
  done_at     TEXT NOT NULL,
  before_json TEXT NOT NULL DEFAULT '{}',
  by_who      TEXT NOT NULL DEFAULT 'client',
  op          TEXT NOT NULL DEFAULT '',
  applied     INTEGER NOT NULL DEFAULT 0,
  apply_json  TEXT NOT NULL DEFAULT '',
  undone_at   TEXT NOT NULL DEFAULT '')`).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_ads_actions_c ON ads_actions(customer_id, done_at)").run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS ads_shadow (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id TEXT NOT NULL,
  day         TEXT NOT NULL,
  item_id     TEXT NOT NULL,
  name        TEXT NOT NULL DEFAULT '',
  op          TEXT NOT NULL,
  before_json TEXT NOT NULL DEFAULT '{}',
  result      TEXT NOT NULL DEFAULT '',
  value       INTEGER NOT NULL DEFAULT 0,
  scored_at   TEXT NOT NULL DEFAULT ''
)`).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_ads_shadow_c ON ads_shadow(customer_id, day)").run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS ads_history (
  customer_id TEXT NOT NULL,
  date        TEXT NOT NULL,
  cost        REAL NOT NULL DEFAULT 0,
  profit      REAL NOT NULL DEFAULT 0,
  clk         REAL NOT NULL DEFAULT 0,
  conv        REAL NOT NULL DEFAULT 0,
  sales       REAL NOT NULL DEFAULT 0,
  PRIMARY KEY (customer_id, date))`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS ads_limits (
  k   TEXT PRIMARY KEY,
  day TEXT NOT NULL,
  n   INTEGER NOT NULL DEFAULT 0)`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS ads_experiments (
  customer_id   TEXT PRIMARY KEY,
  started_at    TEXT NOT NULL,
  snapshot_json TEXT NOT NULL DEFAULT '{}',
  status        TEXT NOT NULL DEFAULT 'running')`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS ads_calls (
  customer_id TEXT NOT NULL,
  month       TEXT NOT NULL,
  n           INTEGER NOT NULL DEFAULT 0,
  cost        INTEGER NOT NULL DEFAULT 0,
  through     TEXT NOT NULL DEFAULT '',
  updated_at  TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (customer_id, month))`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS ads_monthly (
  customer_id TEXT NOT NULL,
  month       TEXT NOT NULL,
  json        TEXT NOT NULL,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (customer_id, month))`).run();
  // v59+: 구글 광고 (googleAds.js), 계정 · 최신 리포트 · 승인해 반영한 기록
  await db.prepare(`CREATE TABLE IF NOT EXISTS gads_accounts (
  customer_id    TEXT PRIMARY KEY,
  name           TEXT NOT NULL DEFAULT '',
  margin         REAL NOT NULL DEFAULT 25,
  organic        REAL NOT NULL DEFAULT 0,
  min_clicks     INTEGER NOT NULL DEFAULT 30,
  vat            INTEGER NOT NULL DEFAULT 0,
  refund_rate    REAL NOT NULL DEFAULT 0,
  conv_basis     TEXT NOT NULL DEFAULT 'purchase',
  brand_terms    TEXT NOT NULL DEFAULT '',
  max_daily_cost INTEGER NOT NULL DEFAULT 0,
  managed        INTEGER NOT NULL DEFAULT 1,
  memo           TEXT NOT NULL DEFAULT '',
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at     TEXT NOT NULL DEFAULT (datetime('now'))
)`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS gads_reports (
  customer_id TEXT PRIMARY KEY,
  json        TEXT NOT NULL,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
)`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS gads_actions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id TEXT NOT NULL,
  proposal_id TEXT NOT NULL DEFAULT '',
  item_key    TEXT NOT NULL DEFAULT '',
  op          TEXT NOT NULL,
  name        TEXT NOT NULL DEFAULT '',
  target      TEXT NOT NULL DEFAULT '{}',
  before_v    TEXT NOT NULL DEFAULT '',
  after_v     TEXT NOT NULL DEFAULT '',
  resource    TEXT NOT NULL DEFAULT '',
  status      TEXT NOT NULL DEFAULT 'applied',
  by_name     TEXT NOT NULL DEFAULT '',
  done_at     TEXT NOT NULL DEFAULT '',
  undone_at   TEXT NOT NULL DEFAULT ''
)`).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_gads_actions_c ON gads_actions(customer_id, done_at)`).run();
  // v64: 메타 광고 (metaAds.js)
  await db.prepare(`CREATE TABLE IF NOT EXISTS meta_accounts (
  account_id  TEXT PRIMARY KEY,
  name        TEXT NOT NULL DEFAULT '',
  margin      REAL NOT NULL DEFAULT 30,
  organic     REAL NOT NULL DEFAULT 0,
  min_clicks  INTEGER NOT NULL DEFAULT 30,
  vat         INTEGER NOT NULL DEFAULT 1,
  lead_value  REAL NOT NULL DEFAULT 0,
  basis       TEXT NOT NULL DEFAULT 'click',
  managed     INTEGER NOT NULL DEFAULT 1,
  memo        TEXT NOT NULL DEFAULT '',
  report_email TEXT NOT NULL DEFAULT '',
  margin_confirmed INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
)`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS meta_reports (
  account_id TEXT PRIMARY KEY,
  json       TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
)`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS gads_monthly (
  customer_id TEXT NOT NULL,
  month       TEXT NOT NULL,
  json        TEXT NOT NULL,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (customer_id, month)
)`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS meta_monthly (
  account_id TEXT NOT NULL,
  month      TEXT NOT NULL,
  json       TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (account_id, month)
)`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS meta_actions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id  TEXT NOT NULL,
  proposal_id TEXT NOT NULL DEFAULT '',
  obj_id      TEXT NOT NULL DEFAULT '',
  level       TEXT NOT NULL DEFAULT '',
  kind        TEXT NOT NULL,
  name        TEXT NOT NULL DEFAULT '',
  before_v    TEXT NOT NULL DEFAULT '',
  after_v     TEXT NOT NULL DEFAULT '',
  by_name     TEXT NOT NULL DEFAULT '',
  done_at     TEXT NOT NULL DEFAULT '',
  undone_at   TEXT NOT NULL DEFAULT ''
)`).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_meta_actions_a ON meta_actions(account_id, done_at)`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS meta_lead_events (
  leadgen_id  TEXT PRIMARY KEY,
  page_id     TEXT NOT NULL,
  form_id     TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT '',
  received_at TEXT NOT NULL,
  alerted     INTEGER NOT NULL DEFAULT 0
)`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS ads_outbox (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_id TEXT NOT NULL,
  kind        TEXT NOT NULL DEFAULT '',
  to_addr     TEXT NOT NULL,
  subject     TEXT NOT NULL,
  html        TEXT NOT NULL,
  created_at  TEXT NOT NULL,
  claimed_at  TEXT NOT NULL DEFAULT '',
  tries       INTEGER NOT NULL DEFAULT 0
)`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS ads_track (
  customer_id TEXT NOT NULL,
  day   TEXT NOT NULL,
  vid   TEXT NOT NULL,
  type  TEXT NOT NULL,
  src   TEXT NOT NULL DEFAULT '',
  kw_id TEXT NOT NULL DEFAULT '',
  ag_id TEXT NOT NULL DEFAULT '',
  kw    TEXT NOT NULL DEFAULT '',
  q     TEXT NOT NULL DEFAULT '',
  value INTEGER NOT NULL DEFAULT 0,
  at    TEXT NOT NULL,
  outcome TEXT NOT NULL DEFAULT '',
  won   INTEGER NOT NULL DEFAULT 0,
  won_at TEXT NOT NULL DEFAULT '',
  dev   TEXT NOT NULL DEFAULT '',
  iph   TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (customer_id, day, vid, type))`).run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_ads_track_vid ON ads_track(customer_id, vid, day)").run();
  {
    const haveT = new Set(((await db.prepare("PRAGMA table_info(ads_track)").all()).results || []).map((c) => c.name));
    for (const [col, def] of [["outcome", "TEXT NOT NULL DEFAULT ''"], ["won", "INTEGER NOT NULL DEFAULT 0"], ["won_at", "TEXT NOT NULL DEFAULT ''"], ["dev", "TEXT NOT NULL DEFAULT ''"], ["iph", "TEXT NOT NULL DEFAULT ''"]])
      if (!haveT.has(col)) await db.prepare(`ALTER TABLE ads_track ADD COLUMN ${col} ${def}`).run();
  }
  // 광고 리포트 표가 먼저 만들어진 DB 에 나중에 더한 칸들 (없을 때만 더한다)
  {
    const have = new Set(((await db.prepare("PRAGMA table_info(ads_clients)").all()).results || []).map((c) => c.name));
    const add = [["last_alerts", "INTEGER NOT NULL DEFAULT 0"], ["coupang_at", "TEXT NOT NULL DEFAULT ''"],
      ["coupang_cost", "REAL NOT NULL DEFAULT 0"], ["coupang_profit", "REAL NOT NULL DEFAULT 0"], ["frequency", "TEXT NOT NULL DEFAULT 'daily'"],
      ["phone", "TEXT NOT NULL DEFAULT ''"], ["alimtalk", "INTEGER NOT NULL DEFAULT 0"], ["meta_account_id", "TEXT NOT NULL DEFAULT ''"],
      ["google_customer_id", "TEXT NOT NULL DEFAULT ''"], ["manager", "TEXT NOT NULL DEFAULT ''"], ["view_count", "INTEGER NOT NULL DEFAULT 0"],
      ["last_view_at", "TEXT NOT NULL DEFAULT ''"], ["last_mode", "TEXT NOT NULL DEFAULT ''"], ["last_diag", "TEXT NOT NULL DEFAULT ''"],
      ["max_bid", "INTEGER NOT NULL DEFAULT 0"], ["started_at", "TEXT NOT NULL DEFAULT ''"], ["tuning", "TEXT NOT NULL DEFAULT ''"], ["last_tracking", "TEXT NOT NULL DEFAULT ''"],
      ["conv_basis", "TEXT NOT NULL DEFAULT 'purchase'"], ["refund_rate", "TEXT NOT NULL DEFAULT ''"], ["product_margins", "TEXT NOT NULL DEFAULT ''"], ["experiment", "INTEGER NOT NULL DEFAULT 0"], ["last_backtest", "TEXT NOT NULL DEFAULT ''"],
      ["autopilot", "INTEGER NOT NULL DEFAULT 0"], ["autopilot_plus", "INTEGER NOT NULL DEFAULT 0"], ["goal", "TEXT NOT NULL DEFAULT 'profit'"], ["naver_creds", "TEXT NOT NULL DEFAULT ''"],
      ["spend_guard", "INTEGER NOT NULL DEFAULT 15"], ["max_daily_cost", "INTEGER NOT NULL DEFAULT 0"], ["margin_confirmed", "INTEGER NOT NULL DEFAULT 0"], ["autopilot_on_at", "TEXT NOT NULL DEFAULT ''"], ["sent_on", "TEXT NOT NULL DEFAULT ''"],
      ["asked_at", "TEXT NOT NULL DEFAULT ''"],   // 고객에게 보낼 부탁 문구를 마지막으로 복사한 때
      ["mail_stop", "TEXT NOT NULL DEFAULT ''"],   // 메일의 '그만 받기': 'client:날짜'(고객이 끔) · 'wrong:날짜'(남의 메일로 감)
      ["setup_brief", "TEXT NOT NULL DEFAULT ''"], ["target_roas", "INTEGER NOT NULL DEFAULT 0"],
      ["track_key", "TEXT NOT NULL DEFAULT ''"], ["track_seen", "TEXT NOT NULL DEFAULT ''"], ["track_done", "TEXT NOT NULL DEFAULT ''"], ["track_org", "TEXT NOT NULL DEFAULT ''"], ["lead_value", "INTEGER NOT NULL DEFAULT 0"], ["lead_alert", "INTEGER NOT NULL DEFAULT 0"],
      ["last_plan", "INTEGER NOT NULL DEFAULT 0"], ["last_plan_n", "INTEGER NOT NULL DEFAULT 0"],
      ["margin_unknown", "INTEGER NOT NULL DEFAULT 0"], ["baseline", "TEXT NOT NULL DEFAULT ''"], ["brand_terms", "TEXT NOT NULL DEFAULT ''"], ["managed", "INTEGER NOT NULL DEFAULT 1"], ["auto_init", "INTEGER NOT NULL DEFAULT 0"], ["regulated", "INTEGER NOT NULL DEFAULT -1"]];
    for (const [col, def] of add) if (!have.has(col)) await db.prepare(`ALTER TABLE ads_clients ADD COLUMN ${col} ${def}`).run();
    // 마진 확인 표시를 새로 만들 때: 이미 기본값(25)이 아닌 마진을 넣어 둔 고객은 확인한 것으로 봄
    if (!have.has("margin_confirmed")) await db.prepare("UPDATE ads_clients SET margin_confirmed=1 WHERE margin != 25").run();
    // 자동 운영 켠 날을 새로 기록하기 시작할 때: 이미 켜져 있던 고객은 '오늘 켬'으로, 2주 추천만 기간을 보수적으로 다시 시작
    if (!have.has("autopilot_on_at")) await db.prepare("UPDATE ads_clients SET autopilot_on_at=date('now') WHERE autopilot=1").run();
    // 날짜별 클릭 · 전환 · 매출도 쌓음 (매출을 모르는 계정은 이익 대신 이것으로 AI 성적 · 브레이크를 봄)
    const haveH = new Set(((await db.prepare("PRAGMA table_info(ads_history)").all()).results || []).map((c) => c.name));
    for (const col of ["clk", "conv", "sales"]) if (!haveH.has(col)) await db.prepare(`ALTER TABLE ads_history ADD COLUMN ${col} REAL NOT NULL DEFAULT 0`).run();
    const haveA = new Set(((await db.prepare("PRAGMA table_info(ads_actions)").all()).results || []).map((c) => c.name));
    for (const [col, def] of [["op", "TEXT NOT NULL DEFAULT ''"], ["applied", "INTEGER NOT NULL DEFAULT 0"], ["apply_json", "TEXT NOT NULL DEFAULT ''"], ["undone_at", "TEXT NOT NULL DEFAULT ''"]])
      if (!haveA.has(col)) await db.prepare(`ALTER TABLE ads_actions ADD COLUMN ${col} ${def}`).run();
  }

  // 상담 챗봇 (chat.js), 표가 없던 DB 에 더한다
  await db.prepare(`CREATE TABLE IF NOT EXISTS chat_threads (
  id            TEXT PRIMARY KEY,
  page          TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'bot',
  email         TEXT NOT NULL DEFAULT '',
  phone         TEXT NOT NULL DEFAULT '',
  name          TEXT NOT NULL DEFAULT '',
  kakao_ok      INTEGER NOT NULL DEFAULT 0,
  kakao_how     TEXT NOT NULL DEFAULT '',
  kakao_hash    TEXT NOT NULL DEFAULT '',
  friend_clicked INTEGER NOT NULL DEFAULT 0,
  ai_count      INTEGER NOT NULL DEFAULT 0,
  staff_unread  INTEGER NOT NULL DEFAULT 0,
  visitor_unread INTEGER NOT NULL DEFAULT 0,
  inquiry_at    TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
)`).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_chat_threads_status ON chat_threads(status, updated_at)`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS chat_messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  thread_id  TEXT NOT NULL,
  role       TEXT NOT NULL,
  body       TEXT NOT NULL DEFAULT '',
  extra      TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
)`).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_chat_messages_thread ON chat_messages(thread_id, id)`).run();

  // 파워링크 광고주 (powerlink.js), 표가 없던 DB 에 더한다
  await db.prepare(`CREATE TABLE IF NOT EXISTS powerlink_keywords (
  keyword     TEXT PRIMARY KEY,
  created_at  TEXT NOT NULL,
  last_run_at TEXT NOT NULL DEFAULT '',
  last_count  INTEGER NOT NULL DEFAULT 0,
  last_error  TEXT NOT NULL DEFAULT ''
)`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS powerlink_ads (
  key        TEXT PRIMARY KEY,
  name       TEXT NOT NULL DEFAULT '',
  url        TEXT NOT NULL DEFAULT '',
  title      TEXT NOT NULL DEFAULT '',
  descr      TEXT NOT NULL DEFAULT '',
  period     TEXT NOT NULL DEFAULT '',
  first_seen TEXT NOT NULL,
  last_seen  TEXT NOT NULL,
  days       INTEGER NOT NULL DEFAULT 1
)`).run();
  {
    // 홈페이지 하단 사업자 정보 칸, 표가 먼저 만들어진 DB 에 나중에 더한다(이메일 칸은 일부러 없다)
    // 자동으로 고른 키워드인지, 자동 정리는 이 표시가 있는 것만 뺀다(사람이 넣은 키워드는 건드리지 않음)
    const haveK = new Set(((await db.prepare("PRAGMA table_info(powerlink_keywords)").all()).results || []).map((c) => c.name));
    if (!haveK.has("auto")) await db.prepare("ALTER TABLE powerlink_keywords ADD COLUMN auto INTEGER NOT NULL DEFAULT 0").run();
    const haveP = new Set(((await db.prepare("PRAGMA table_info(powerlink_ads)").all()).results || []).map((c) => c.name));
    for (const col of ["biz_name", "ceo", "biz_no", "address", "phone", "mail_order_no", "inquiry_url", "footer_at", "footer_error"])
      if (!haveP.has(col)) await db.prepare(`ALTER TABLE powerlink_ads ADD COLUMN ${col} TEXT NOT NULL DEFAULT ''`).run();
    // 공공 원부(통신판매업 신고 등)에서 사업자등록번호로 찾은 이메일, 확인용. 영업 메일 발송 금지(정보통신망법 제50조).
    // 홈페이지에서 긁은 이메일은 여기에 들어오지 않는다(제50조의2), 유어딜 통로가 공공 원부 출처만 돌려준다.
    for (const col of ["email", "email_source", "email_checked_at"])
      if (!haveP.has(col)) await db.prepare(`ALTER TABLE powerlink_ads ADD COLUMN ${col} TEXT NOT NULL DEFAULT ''`).run();
    if (!haveP.has("email_tries")) await db.prepare("ALTER TABLE powerlink_ads ADD COLUMN email_tries INTEGER NOT NULL DEFAULT 0").run();
    // 국세청 영업 상태(계속 · 휴업 · 폐업)와 '원부에 이메일은 있지만 가려짐' 표시, 유어딜 조회가 함께 돌려준다
    if (!haveP.has("biz_status")) await db.prepare("ALTER TABLE powerlink_ads ADD COLUMN biz_status TEXT NOT NULL DEFAULT ''").run();
    if (!haveP.has("email_masked")) await db.prepare("ALTER TABLE powerlink_ads ADD COLUMN email_masked INTEGER NOT NULL DEFAULT 0").run();
    // 하단에 이메일이 '있는지' 만, 주소는 저장하지 않는다(2026-12-05 대표: 동의받을 곳을 먼저 고르려고). 동의받은 곳만 주소를 읽는다
    if (!haveP.has("footer_has_email")) await db.prepare("ALTER TABLE powerlink_ads ADD COLUMN footer_has_email INTEGER NOT NULL DEFAULT 0").run();
    // 광고 종류('파워링크', '쇼핑', 둘 다면 '파워링크,쇼핑'). 이 칸이 생기기 전에 모은 것은 모두 파워링크였다
    if (!haveP.has("ad_types")) {
      await db.prepare("ALTER TABLE powerlink_ads ADD COLUMN ad_types TEXT NOT NULL DEFAULT ''").run();
      await db.prepare("UPDATE powerlink_ads SET ad_types='파워링크' WHERE ad_types=''").run();
    }
  }
  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_powerlink_ads_seen ON powerlink_ads(last_seen, first_seen)`).run();
  // 홈페이지 하단 이메일 수집에 동의한 광고주, 시트 '수집 동의' 탭에서 읽는다(powerlinkSheet.js). 이 표에 있는 곳만 하단 이메일 주소를 읽는다
  await db.prepare(`CREATE TABLE IF NOT EXISTS powerlink_consent (
  host         TEXT NOT NULL DEFAULT '',
  biz_no       TEXT NOT NULL DEFAULT '',
  consented_at TEXT NOT NULL DEFAULT '',
  note         TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (host, biz_no)
)`).run();
  await db.prepare(`CREATE TABLE IF NOT EXISTS powerlink_hits (
  day     TEXT NOT NULL,
  keyword TEXT NOT NULL,
  rank    INTEGER NOT NULL,
  key     TEXT NOT NULL,
  PRIMARY KEY (day, keyword, rank)
)`).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_powerlink_hits_key ON powerlink_hits(key, day)`).run();
  // D1 무료 한도(하루 읽은 줄 500만), 5분마다 표 전체를 훑지 않게 부분 색인(조건에 맞는 줄만 담는다)
  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_powerlink_kw_run ON powerlink_keywords(last_run_at, created_at)`).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_powerlink_ads_pending ON powerlink_ads(last_seen) WHERE footer_at = ''`).run();
  // 이메일 재시도 7 → 2 회, 색인 조건도 함께 바꾼다(옛 색인은 지운다: 쓰기마다 갱신 비용만 든다)
  await db.prepare(`DROP INDEX IF EXISTS idx_powerlink_ads_emailq`).run();
  await db.prepare(`CREATE INDEX IF NOT EXISTS idx_powerlink_ads_emailq2 ON powerlink_ads(email_checked_at) WHERE biz_no <> '' AND email = '' AND email_tries < 2`).run();

  // v61: 구글 광고 고객사 주간 요약 받을 이메일 (googleAds.js sendWeeklyDigests)
  {
    const haveG = new Set(((await db.prepare("PRAGMA table_info(gads_accounts)").all()).results || []).map((c) => c.name));
    if (!haveG.has("report_email")) await db.prepare("ALTER TABLE gads_accounts ADD COLUMN report_email TEXT NOT NULL DEFAULT ''").run();
    // v62: 상품별 마진 · 위험 낮은 제안 자동 적용(기본 꺼짐)
    if (!haveG.has("margin_rules")) await db.prepare("ALTER TABLE gads_accounts ADD COLUMN margin_rules TEXT NOT NULL DEFAULT ''").run();
    if (!haveG.has("auto_apply")) await db.prepare("ALTER TABLE gads_accounts ADD COLUMN auto_apply INTEGER NOT NULL DEFAULT 0").run();
    if (!haveG.has("setup_brief")) await db.prepare("ALTER TABLE gads_accounts ADD COLUMN setup_brief TEXT NOT NULL DEFAULT ''").run();
    // 이미 등록한 계정은 마진 칸이 필수였으므로 넣은 값으로 본다
    if (!haveG.has("margin_confirmed")) {
      await db.prepare("ALTER TABLE gads_accounts ADD COLUMN margin_confirmed INTEGER NOT NULL DEFAULT 0").run();
      await db.prepare("UPDATE gads_accounts SET margin_confirmed=1").run();
    }
  }
  // v65: 메타 광고 광고주 주간 요약 받을 이메일 (metaAds.js sendWeeklyDigests)
  {
    const haveM = new Set(((await db.prepare("PRAGMA table_info(meta_accounts)").all()).results || []).map((c) => c.name));
    if (!haveM.has("report_email")) await db.prepare("ALTER TABLE meta_accounts ADD COLUMN report_email TEXT NOT NULL DEFAULT ''").run();
    // 이미 등록한 계정은 마진 칸이 채워져 있었으므로 넣은 값으로 본다 (구글과 같은 방식)
    if (!haveM.has("margin_confirmed")) {
      await db.prepare("ALTER TABLE meta_accounts ADD COLUMN margin_confirmed INTEGER NOT NULL DEFAULT 0").run();
      await db.prepare("UPDATE meta_accounts SET margin_confirmed=1").run();
    }
    // v66: 메타 자동 운영 (기본 꺼짐)
    if (!haveM.has("auto_level")) await db.prepare("ALTER TABLE meta_accounts ADD COLUMN auto_level INTEGER NOT NULL DEFAULT 0").run();
    if (!haveM.has("auto_on_at")) await db.prepare("ALTER TABLE meta_accounts ADD COLUMN auto_on_at TEXT NOT NULL DEFAULT ''").run();
    // v71: 상담 DB 의 계약과 잇기
    if (!haveM.has("lead_org")) await db.prepare("ALTER TABLE meta_accounts ADD COLUMN lead_org INTEGER NOT NULL DEFAULT 0").run();
    if (!haveM.has("contract_value")) await db.prepare("ALTER TABLE meta_accounts ADD COLUMN contract_value REAL NOT NULL DEFAULT 0").run();
  }

  await romanizeSlugs(db);

  // v33[대비]: 기본 브랜드색을 접근성 기준에 맞춘다.
  // 옛 기본값 #0b8a46 은 흰 글자를 얹었을 때 4.43:1 로 WCAG AA(4.5:1)에 아슬하게 못 미쳤다.
  // 기본 버튼·배지가 전부 그 조합이라 저시력 사용자에게는 제품 전체가 걸린다.
  // v14 때와 같은 원칙, 기본값을 그대로 둔 곳만 옮기고, 직접 색을 고른 곳은 건드리지 않는다.
  if (cols.some((c) => c.name === "brand_color")) {
    await db.prepare("UPDATE associations SET brand_color='#0a7d40' WHERE brand_color='#0b8a46'").run();
    // v3: 기본색이 초록에서 블루로. 옛 기본값(#0a7d40)을 그대로 지닌 조직은 색을 '고른' 적이 없다,
    // 만들 때 자동으로 채워진 값이다. 그 조직만 새 기본으로 옮기고, 직접 고른 색은 한 톨도 건드리지 않는다.
    await db.prepare("UPDATE associations SET brand_color='#1F6CFF' WHERE brand_color='#0a7d40'").run();
  }
}

// 비ASCII slug 를 로마자 slug 로 옮긴다. 옛 주소는 alias 로 보존.
// 이미 영문인 조직은 건드리지 않는다(주소가 바뀌면 안 되는 쪽이 훨씬 크다).
async function romanizeSlugs(db) {
  const { slugify } = await import("./util.js");
  const rows = (await db.prepare("SELECT id, slug, name FROM associations").all()).results || [];
  const taken = new Set(rows.map((r) => r.slug));
  for (const r of rows) {
    if (!/[^\x00-\x7F]/.test(r.slug)) continue; // 이미 영문·숫자 주소
    let base = slugify(r.name) || "biz";
    let next = base, n = 1;
    while (taken.has(next)) next = `${base}-${++n}`;
    await db.prepare("INSERT OR IGNORE INTO slug_aliases (slug, association_id) VALUES (?,?)").bind(r.slug, r.id).run();
    await db.prepare("UPDATE associations SET slug=? WHERE id=?").bind(next, r.id).run();
    taken.delete(r.slug); taken.add(next);
  }
}

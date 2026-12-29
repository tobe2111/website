// 운영사가 화면에서 붙여넣는 열쇠.
//
// 지도 열쇠(카카오 REST · 네이버 검색 · 네이버 클라우드 비밀키)는 원래 워커 Secret 으로만
// 들어갔다. 그러려면 Cloudflare 대시보드에 들어가 Settings → Variables 를 찾아야 하는데,
// 운영사가 개발자가 아니면 거기서 막힌다, 실제로 열쇠를 받아 놓고도 며칠을 못 넣었다.
// 그래서 운영사 콘솔에 붙여넣는 칸을 두고, 워커 Secret 이 비어 있을 때만 그 값을 쓴다.
// Secret 이 있으면 Secret 이 이긴다(운영 인프라가 정한 값을 화면이 덮어쓰지 않는다).
//
// 값은 settings 표의 key_<이름> 줄에 있다. 화면에는 앞 네 글자만 보여 준다.
import * as D from "./db.js";

export const STORED_KEYS = [
  ["KAKAO_REST_KEY", "카카오 REST API 키", /^[0-9a-f]{32}$/i, "developers.kakao.com → 내 애플리케이션 → 앱 키 → REST API 키 (영문·숫자 32자)"],
  ["NAVER_SEARCH_ID", "네이버 검색 Client ID", /^[\w-]{4,128}$/, "developers.naver.com → 검색 API 애플리케이션"],
  ["NAVER_SEARCH_SECRET", "네이버 검색 Client Secret", /^[\w-]{4,128}$/, "위 애플리케이션의 Client Secret"],
  // 검색어 트렌드(데이터랩)는 네이버 클라우드의 NAVER API HUB 로 옮겨 갔다. 개발자센터 열쇠와 서로 바꿔 쓸 수 없어 칸이 따로다.
  ["NAVER_HUB_ID", "네이버 API HUB Client ID", /^[\w-]{4,128}$/, "console.ncloud.com → NAVER API HUB → Application (검색어 트렌드 선택) → 인증 정보. 네이버 광고 분석의 '검색 수요 예측' 에 씁니다"],
  ["NAVER_HUB_SECRET", "네이버 API HUB Client Secret", /^[\w-]{4,128}$/, "위 Application 의 Client Secret"],
  ["NAVER_MAP_CLIENT_SECRET", "네이버 클라우드 지도 비밀키", /^[\w-]{4,128}$/, "네이버 클라우드 Maps 의 Client Secret, 지도 화면 키(NAVER_MAP_CLIENT_ID)와 짝. 주소→좌표에 쓴다"],
  // 카카오 로그인은 지도와 **같은 앱의 REST 키**를 쓴다(위 KAKAO_REST_KEY).
  // 보안 강화를 켠 앱만 아래 시크릿이 필요하다, 안 켰으면 비워 두면 된다.
  ["KAKAO_CLIENT_SECRET", "카카오 로그인 Client Secret", /^[\w-]{4,128}$/, "developers.kakao.com → 카카오 로그인 → 보안 → Client Secret (코드를 발급하지 않았으면 비워 두세요)"],
  // 월 구독 정기결제(billing.js). 자동결제는 'API 개별 연동 키' 로만 된다, 결제위젯 키(gck/gsk)는 받지 않는다.
  // test_ 로 시작하면 테스트 결제(실제 돈이 안 빠짐), live_ 로 시작하면 실제 결제다.
  ["TOSS_CLIENT_KEY", "토스페이먼츠 클라이언트 키", /^(test|live)_ck_[\w]{8,100}$/, "토스페이먼츠 개발자센터 → API 키 → API 개별 연동 키의 클라이언트 키 (test_ck_… 또는 live_ck_…)"],
  // 광고 리포트의 '승인형 적용'(naverAds.js), 대행사 계정의 네이버 검색광고 API 라이선스
  ["NAVER_ADS_API_KEY", "네이버 검색광고 API 키(액세스 라이선스)", /^[\w+/=-]{8,300}$/, "searchad.naver.com → 도구 → API 사용 관리 (대행사 계정). 광고 리포트에서 '적용' 을 누를 때 씁니다"],
  ["NAVER_ADS_SECRET", "네이버 검색광고 API 비밀키", /^[\w+/=-]{8,300}$/, "위 화면의 비밀키"],
  ["NAVER_ADS_CUSTOMER_ID", "네이버 검색광고 대행사 고객번호", /^\d{3,20}$/, "위 화면의 CUSTOMER_ID (숫자)"],
  // 구글 광고의 '승인형 적용'(googleAds.js) · 매일 분석(revate googleads). 받는 법: revate googleads/README.md
  ["GOOGLE_ADS_DEVELOPER_TOKEN", "구글 광고 개발자 토큰 (비워 두세요)", /^[\w-]{10,64}$/, "구글이 2026년 9월에 없앤 값이라 비워 둬도 됩니다. 예전에 받은 토큰이 있으면 넣어도 괜찮습니다"],
  ["GOOGLE_ADS_CLIENT_ID", "구글 OAuth 클라이언트 ID", /^[\w.-]{10,200}\.apps\.googleusercontent\.com$/, "console.cloud.google.com → API 및 서비스 → 사용자 인증 정보 → OAuth 클라이언트 ID (…apps.googleusercontent.com)"],
  ["GOOGLE_ADS_CLIENT_SECRET", "구글 OAuth 클라이언트 보안 비밀", /^[\w-]{10,100}$/, "위 OAuth 클라이언트의 보안 비밀 (GOCSPX-…)"],
  ["GOOGLE_ADS_REFRESH_TOKEN", "구글 광고 갱신 토큰", /^[\w./-]{20,512}$/, "관리자 계정으로 한 번 로그인해 받은 갱신 토큰 (1//…). OAuth 동의 화면을 '프로덕션'으로 두어야 7일마다 만료되지 않습니다"],
  ["GOOGLE_ADS_LOGIN_CUSTOMER_ID", "구글 광고 관리자 계정 번호", /^\d{3}-?\d{3}-?\d{4}$/, "대행사 관리자 계정(MCC) 고객 ID, 오른쪽 위 10자리 (예: 123-456-7890)"],
  // 메타 광고의 '승인형 적용'(metaAds.js) · 매일 분석(revate metaads). 받는 법: revate metaads/README.md
  ["META_ACCESS_TOKEN", "메타 광고 토큰 (시스템 사용자)", /^[A-Za-z0-9_-]{40,800}$/, "business.facebook.com → 비즈니스 설정 → 시스템 사용자 → 토큰 생성 (ads_read · ads_management 권한, 만료 없음)"],
  // 메타 연습용(샌드박스) 광고 계정 전용 토큰. 진짜 토큰이 그 계정에 권한이 없을 때만 대신 씀(metaAds.js graph)
  ["META_SANDBOX_TOKEN", "메타 연습용 계정 토큰 (샌드박스)", /^[A-Za-z0-9_-]{40,800}$/, "developers.facebook.com → 내 앱 → 이용 사례 → 광고 만들기 및 관리 → 도구 → 샌드박스 광고 계정의 열쇠 모양(액세스 토큰 받기). 앱 검수 영상용, 실제 광고는 나가지 않음"],
  ["META_APP_SECRET", "메타 앱 시크릿", /^[0-9a-f]{32}$/i, "developers.facebook.com → 내 앱 → 앱 설정 → 기본 설정 → 앱 시크릿 코드 (영문 · 숫자 32자, 선택)"],
  // 광고 리포트 대시보드의 "궁금한 걸 물어보세요"(adsAi.js). 없으면 그 칸이 보이지 않는다.
  ["ANTHROPIC_API_KEY", "AI 질문용 Anthropic API 키", /^sk-ant-[\w-]{20,300}$/, "console.anthropic.com → API Keys 에서 만든 키 (sk-ant-…). 광고 리포트 대시보드의 '궁금한 걸 물어보세요' 에 씁니다"],
  // 광고 자동 실행(GitHub Actions)을 이 사이트가 직접 시작할 때 (adsKick.js). GitHub 예약이 늦거나 빠지는 것 대비.
  ["GITHUB_ACTIONS_TOKEN", "GitHub 실행 시작용 키", /^(github_pat_\w{20,300}|ghp_\w{20,100})$/, "github.com → 오른쪽 위 사진 → Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token. Repository access: Only select repositories → tobe2111/revate, Permissions → Actions: Read and write. 만료는 1년"],
  // 파워링크 광고주의 사업자등록번호로 공공 원부의 이메일을 찾아 주는 유어딜 통로(powerlink.js runEmailLookup)
  ["URDEAL_LOOKUP_KEY", "유어딜 이메일 조회 열쇠", /^[\w-]{16,200}$/, "유어딜(live.ur-team.com) 서버에 넣은 조회 전용 열쇠와 같은 값. 파워링크 광고주에 '확인용' 이메일을 붙일 때 씁니다"],
  ["TOSS_SECRET_KEY", "토스페이먼츠 시크릿 키", /^(test|live)_sk_[\w]{8,100}$/, "같은 곳의 시크릿 키 (test_sk_… 또는 live_sk_…). 클라이언트 키와 같은 상점·같은 모드여야 합니다"],
];
const settingKey = (name) => `key_${name}`;

// 요청마다 D1 을 네 번 묻지 않게 D1 별로 잠깐 기억한다. 저장하면 곧바로 잊는다.
const TTL_MS = 60 * 1000;
const cache = new WeakMap();   // rawDb → { at, vals }
export function forgetStoredKeys(rawDb) { if (rawDb) cache.delete(rawDb); }

export async function readStoredKeys(db, rawDb) {
  const hit = rawDb && cache.get(rawDb);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.vals;
  const vals = {};
  try {
    // 한 번에 묶어 읽는다(예전엔 열쇠마다 한 번씩 20번, 서버가 새로 깰 때마다 그만큼 느렸다)
    const names = STORED_KEYS.map(([name]) => settingKey(name));
    const { results } = await db.prepare(`SELECT key, value FROM settings WHERE key IN (${names.map(() => "?").join(",")})`).bind(...names).all();
    const got = new Map((results || []).map((r) => [r.key, r.value]));
    for (const [name] of STORED_KEYS) {
      const v = got.get(settingKey(name));
      if (v) vals[name] = String(v).trim();
    }
  } catch { /* settings 표가 아직 없으면 빈 것으로 */ }
  if (rawDb) cache.set(rawDb, { at: Date.now(), vals });
  return vals;
}

// 워커 Secret 이 빈 열쇠만 저장된 값으로 채운 env 를 돌려준다.
export async function withStoredKeys(env, db, rawDb) {
  const stored = await readStoredKeys(db, rawDb);
  const out = { ...env };
  for (const [name] of STORED_KEYS) {
    if (!String(env[name] || "").trim() && stored[name]) out[name] = stored[name];
  }
  return out;
}

export const storeKey = (db, name, value) => D.setSetting(db, settingKey(name), String(value || "").trim());
export const clearKey = (db, name) => D.delSetting(db, settingKey(name));
export const storedKeyHint = async (db, name) => {
  const v = await D.getSetting(db, settingKey(name));
  return v ? `${String(v).slice(0, 4)}…` : "";
};

// 카카오 열쇠가 진짜인지, 저장하기 전에 한 번 물어본다. 틀린 열쇠를 저장해 두면
// "지도에서 못 찾는다" 로만 보여서 며칠을 헤맨다. 답이 없으면(망) 모름으로 둔다.
export async function checkKakaoKey(key) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 4000);
  try {
    const r = await fetch("https://dapi.kakao.com/v2/local/search/keyword.json?query=%EC%84%9C%EC%B4%88&size=1",
      { headers: { Authorization: `KakaoAK ${key}` }, signal: ac.signal });
    return r.status === 200 ? "ok" : (r.status === 401 || r.status === 403) ? "rejected" : "unknown";
  } catch { return "unknown"; }
  finally { clearTimeout(timer); }
}

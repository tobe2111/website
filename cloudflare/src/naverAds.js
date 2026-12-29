// 네이버 검색광고 API, 운영사가 '승인'한 추천 한 건을 실제 광고에 반영한다(입찰가 · 끄기 · 제외 키워드).
//
// 자동으로 바꾸지 않는다. 운영사가 화면에서 바뀔 값(전 → 후)을 보고 확인을 누를 때만 부른다(ads.js applyAction).
// 호출 모양은 네이버 공식 예제(naver/searchad-apidoc · python-sample/examples/ad_management_sample.py)를 따른다:
//   서명 = base64(HMAC-SHA256(비밀키, `${밀리초}.${METHOD}.${경로}`)), 경로에 물음표 뒤(쿼리)는 넣지 않는다.
//   키워드는 GET 으로 받은 객체를 고쳐 PUT /ncc/keywords?fields=… 에 [객체] 배열로 보낸다.
//   광고그룹 · 광고는 GET 객체를 고쳐 PUT /ncc/adgroups/{id}?fields=… · /ncc/ads/{id}?fields=… 에 객체 그대로.
// 열쇠: NAVER_ADS_API_KEY · NAVER_ADS_SECRET · NAVER_ADS_CUSTOMER_ID (워커 Secret 또는 운영사 콘솔 열쇠 칸, keys.js)
import { b64uFromBytes, bytesFromB64u } from "./crypto.js";

export const NAVER_ADS_BASE = "https://api.searchad.naver.com";
const enc = new TextEncoder();

// creds = 그 광고 계정 전용 키 {apiKey, secret} (고객 설정에 잠가 저장). 없으면 대행사 키(env).
export const naverAdsReady = (env, creds) =>
  !!(creds && creds.apiKey && creds.secret) || ["NAVER_ADS_API_KEY", "NAVER_ADS_SECRET"].every((k) => String((env && env[k]) || "").trim());

// ---------- 광고 계정별 키 잠금 ----------
// 잠금 열쇠는 ADS_CREDS_SECRET → SESSION_SECRET 에서 파생 (billing.js 와 같은 방식, 다른 이름표).
// ⚠️ SESSION_SECRET 이 워커 Secret 이 아니라 D1 에 자동 생성된 값이면 열쇠도 같은 DB 에 있으므로,
//    DB 사본이 새면 키도 열 수 있다, 콘솔이 이 경우 경고한다 (워커 Secret 으로 옮기면 안전).
// 잠근 값은 그 광고주 번호에 묶인다(AES-GCM 추가 데이터), 다른 고객 줄로 옮겨 붙이면 열리지 않음.
async function credsKey(env) {
  const secret = String((env && (env.ADS_CREDS_SECRET || env.SESSION_SECRET)) || "");
  if (!secret) throw new Error("잠금 열쇠가 없습니다(SESSION_SECRET).");
  const raw = await crypto.subtle.digest("SHA-256", enc.encode("naver-ads-creds|" + secret));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}
const aad = (customerId) => enc.encode("naver-ads-creds|" + String(customerId || ""));
export async function sealCreds(env, { apiKey, secret }, customerId) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad(customerId) }, await credsKey(env),
    enc.encode(JSON.stringify({ apiKey: String(apiKey).trim(), secret: String(secret).trim() }))));
  const out = new Uint8Array(12 + ct.length); out.set(iv, 0); out.set(ct, 12);
  return "v2." + b64uFromBytes(out);
}
export async function openCreds(env, sealed, customerId) {
  const s = String(sealed || "");
  if (!s.startsWith("v2.")) return null;                       // v1(광고주 번호에 안 묶인 것)은 열지 않음, 다시 넣어야 함
  try {
    const buf = bytesFromB64u(s.slice(3));
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.slice(0, 12), additionalData: aad(customerId) }, await credsKey(env), buf.slice(12));
    const v = JSON.parse(new TextDecoder().decode(pt));
    return v && v.apiKey && v.secret ? v : null;
  } catch { return null; }
}

export async function signNaver(secret, ts, method, path) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(`${ts}.${method}.${path}`));
  // 표준 base64 (네이버 예제와 같다), base64url 을 되돌린다
  const u = b64uFromBytes(sig).replace(/-/g, "+").replace(/_/g, "/");
  return u + "===".slice((u.length + 3) % 4);
}

// customerId = 그 광고주의 네이버 고객번호(X-Customer). 대행사 계정 키로 관리 권한이 있는 광고주를 부른다.
export async function naverCall(env, customerId, method, path, { query = "", body, fetchImpl = fetch, creds } = {}) {
  const ts = String(Date.now());
  const key = creds && creds.apiKey ? creds.apiKey : env.NAVER_ADS_API_KEY;
  const sec = creds && creds.secret ? creds.secret : env.NAVER_ADS_SECRET;
  const sig = await signNaver(String(sec).trim(), ts, method, path);
  let res;
  try {
    res = await fetchImpl(NAVER_ADS_BASE + path + (query ? `?${query}` : ""), {
      method,
      headers: { "X-Timestamp": ts, "X-API-KEY": String(key).trim(), "X-Customer": String(customerId),
        "X-Signature": sig, "Content-Type": "application/json; charset=UTF-8" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    return { ok: false, status: 0, error: "네이버 광고 서버에 연결하지 못했습니다. 잠시 뒤 다시 해 주세요." };
  }
  let data = null;
  try { data = await res.json(); } catch {}
  if (res.ok) return { ok: true, status: res.status, data };
  return { ok: false, status: res.status, error: naverError(res.status, data) };
}

// 네이버 오류를 사장님 · 운영사가 읽을 말로
export function naverError(status, data) {
  // 제목(title)은 분류일 뿐이고 진짜 이유는 detail 에 있음 (예: 'Invalid ad extension type' · '비즈채널이 연결될 수 없는 …')
  const said = data ? [...new Set([data.title, data.detail, data.message].filter(Boolean).map((x) => String(x).trim()))].join(" · ").slice(0, 200) : "";
  const code = data && data.code ? ` (코드 ${String(data.code).slice(0, 20)})` : "";
  if (status === 401 || status === 403) return `네이버가 권한을 거절했습니다. 운영사 콘솔의 네이버 광고 API 열쇠와 이 광고주에 대한 관리 권한을 확인해 주세요.${code}`;
  if (status === 404) return `네이버에 그 항목이 없습니다. 이미 지워졌거나 번호가 바뀌었을 수 있습니다.${code}`;
  if (status === 429) return "네이버 요청이 잠시 몰렸습니다. 1분 뒤 다시 해 주세요.";
  if (status >= 500) return "네이버 광고 서버에 문제가 있습니다. 잠시 뒤 다시 해 주세요.";
  return `네이버가 요청을 거절했습니다${said ? `: ${said}` : ""}.${code}`;
}

// 항목 번호의 앞머리로 종류를 안다: 키워드 nkw- · 광고그룹 grp- · 쇼핑 상품 광고 nad-
export function levelOf(id) {
  const s = String(id || "");
  if (s.startsWith("nkw-")) return "keyword";
  if (s.startsWith("grp-")) return "adgroup";
  if (s.startsWith("nad-")) return "ad";
  if (s.startsWith("cmp-")) return "campaign";
  if (s.startsWith("ext-")) return "extension";
  return "";
}
const PATHS = { keyword: "/ncc/keywords", adgroup: "/ncc/adgroups", ad: "/ncc/ads", campaign: "/ncc/campaigns", extension: "/ncc/ad-extensions" };

// 네이버 주소에 들어가는 번호는 정해진 모양만 (리포트에서 온 값이라도 이상한 글자가 주소를 바꾸지 못하게)
const NAVER_ID = /^(nkw|grp|nad|cmp|ext)-[A-Za-z0-9-]{1,60}$/;
const badId = () => ({ ok: false, status: 400, error: "네이버 번호 형식이 아닙니다." });
// 답이 비었거나 다른 것의 답이면 '못 읽음'으로. 예전엔 빈 답을 읽은 것으로 보고 '이미 되돌려져 있음' · '사람이 바꿨음'이라고 적어,
// 낮춘 입찰가나 끈 키워드를 영영 되돌리지 않을 수 있었음 (12-30, 깨진 답을 섞은 시험에서 발견)
const ID_KEY = { keyword: "nccKeywordId", adgroup: "nccAdgroupId", ad: "nccAdId", campaign: "nccCampaignId", extension: "nccAdExtensionId" };
export async function getObject(env, cid, level, id, opts) {
  if (!NAVER_ID.test(String(id || ""))) return badId(id);
  const r = await naverCall(env, cid, "GET", `${PATHS[level]}/${id}`, opts);
  const d = r && r.data, got = d && d[ID_KEY[level]];
  if (r && r.ok && (!d || typeof d !== "object" || Array.isArray(d) || !Object.keys(d).length || (got && String(got) !== String(id))))
    return { ok: false, status: 502, error: "네이버가 알아볼 수 없는 답을 보냈습니다. 잠시 뒤 다시 해 주세요." };
  return r;
}

// 고친 객체를 보낸다. 키워드는 배열로 모아 /ncc/keywords, 그 밖은 /…/{id} 에 객체 그대로.
export function putObject(env, cid, level, obj, field, opts = {}) {
  if (level === "keyword") return naverCall(env, cid, "PUT", "/ncc/keywords", { ...opts, query: `fields=${field}`, body: [obj] });
  const id = level === "adgroup" ? obj.nccAdgroupId : level === "campaign" ? obj.nccCampaignId : level === "extension" ? obj.nccAdExtensionId : obj.nccAdId;
  if (!NAVER_ID.test(String(id || ""))) return Promise.resolve(badId(id));
  return naverCall(env, cid, "PUT", `${PATHS[level]}/${id}`, { ...opts, query: `fields=${field}`, body: obj });
}

// 새 키워드 등록, 공식 예제와 같은 모양: POST /ncc/keywords?nccAdgroupId=… 에 [{keyword}] (서명 경로는 /ncc/keywords)
// bid 를 주면 그 입찰가로, 안 주면 광고그룹 기본 입찰가로
export const createKeyword = (env, cid, adgroupId, keyword, opts = {}, bid = 0) =>
  naverCall(env, cid, "POST", "/ncc/keywords", { ...opts, query: `nccAdgroupId=${encodeURIComponent(adgroupId)}`,
    body: [bid > 0 ? { keyword, bidAmt: bid, useGroupBidAmt: false } : { keyword }] });

// 광고그룹의 키워드 · 광고 목록 (엔진이 매일 읽는 것과 같은 주소). 등록 응답을 못 받았을 때 정말 들어갔는지 확인하는 데 씀
export const listInGroup = (env, cid, kind, adgroupId, opts = {}) => (!NAVER_ID.test(String(adgroupId || "")) ? Promise.resolve(badId(adgroupId))
  : naverCall(env, cid, "GET", kind === "ad" ? "/ncc/ads" : "/ncc/keywords", { ...opts, query: `nccAdgroupId=${encodeURIComponent(adgroupId)}` }));

// 새 광고 문구, 같은 광고그룹의 기존 광고 객체를 본떠(type · 연결 URL 등 그대로) 제목 · 설명만 바꿔 만든다.
// ⚠️ 실제 계정으로 확인 전. 거절되면 '직접 등록' 안내.
// 반응형(RSA_AD)은 제목 3~15개 · 설명 2~4개가 ad 가 아니라 assets 에 있음: 기존 것에 새 제목 · 설명을 맨 앞에 더해 만든다
// (12-22 한 고객 파워링크 광고가 모두 반응형. 예전 모양으로 보내면 assets 가 없어 거절됨)
export const RSA_LIMIT = { headMin: 3, headMax: 15, descMin: 2, descMax: 4, headLen: 15, descLenMin: 20, descLen: 45 };
export function rsaAssets(base, more) {
  const L = RSA_LIMIT, text = (v) => String(v || "").trim();
  const have = (kind) => (Array.isArray(base.assets) ? base.assets : [])
    .filter((x) => x && String(x.linkType || "").toUpperCase() === kind && !/REJECT/i.test(String(x.inspectStatus || "")))
    .map((x) => text(x.assetData && x.assetData.text));
  const uniq = (a) => [...new Set(a.filter(Boolean))];
  const fresh = uniq(more.map((m) => text(m.headline))).filter((t) => t.length <= L.headLen && !have("HEADLINE").includes(t));
  const heads = uniq([...fresh, ...have("HEADLINE")]).slice(0, L.headMax);
  const newDesc = uniq(more.map((m) => text(m.description))).filter((t) => t.length >= L.descLenMin && t.length <= L.descLen);
  // 새 설명은 하나만: 기존 설명을 밀어내지 않게
  const descs = uniq([...newDesc.slice(0, 1), ...have("DESCRIPTION")]).slice(0, L.descMax);
  if (!fresh.length) return { error: "이미 있는 제목과 같은 제안이라 더할 것이 없습니다." };
  if (heads.length < L.headMin || descs.length < L.descMin) return { error: `반응형 광고는 제목 ${L.headMin}개 · 설명 ${L.descMin}개가 필요한데 모자랍니다.` };
  const one = (linkType) => (t) => ({ linkType, assetType: "TEXT", assetData: { text: t } });
  return { assets: [...heads.map(one("HEADLINE")), ...descs.map(one("DESCRIPTION"))] };
}
// 네이버에 보낼 내용 만들기만 (리허설이 실제 광고로 미리 만들어 봄, 보내지 않음)
export function adLikeBody(base, headline, description, others = []) {
  if (String(base.type || "").toUpperCase() === "RSA_AD") {
    const r = rsaAssets(base, [{ headline, description }, ...others]);
    if (r.error) return { error: r.error };
    const { pc, mobile } = base.ad || {};
    const link = (d) => (d && d.final ? { final: d.final } : null);
    return { body: { type: base.type, nccAdgroupId: base.nccAdgroupId,
      ad: { ...(link(pc) ? { pc: link(pc) } : {}), ...(link(mobile) ? { mobile: link(mobile) } : {}) }, assets: r.assets } };
  }
  return { body: { type: base.type, nccAdgroupId: base.nccAdgroupId, ad: { ...(base.ad || {}), headline, description } } };
}
export function createAdLike(env, cid, base, headline, description, opts = {}, others = []) {
  const b = adLikeBody(base, headline, description, others);
  if (b.error) return Promise.resolve({ ok: false, status: 0, error: b.error });
  return naverCall(env, cid, "POST", "/ncc/ads", { ...opts, body: b.body });
}

// 확장소재, 광고그룹에 붙은 것 읽기 · 홍보문구 새로 달기
export const listExtensions = (env, cid, adgroupId, opts = {}) => (!NAVER_ID.test(String(adgroupId || "")) ? Promise.resolve(badId(adgroupId))
  : naverCall(env, cid, "GET", "/ncc/ad-extensions", { ...opts, query: `ownerId=${encodeURIComponent(adgroupId)}` }));
// 홍보문구의 종류는 광고그룹 유형마다 다름: 파워링크 = DESCRIPTION(그룹당 2개 · 웹사이트 채널 번호 필수), 쇼핑검색 = PROMOTION(채널 번호를 넣으면 안 됨).
// 12-23 한 고객: 파워링크 그룹에 PROMOTION 을 보내 3개 모두 'Invalid ad extension type'(4003) 으로 거절됨.
// 모양은 네이버 공식 답변(naver/searchad-apidoc 이슈 1353 · 353)과 같게.
export const isPromo = (x) => !!x && ["DESCRIPTION", "PROMOTION"].includes(String(x.type || "").toUpperCase());
const PROMO_CHARS = /^[가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9 ~!#$%&():;?=+,\-./"']{1,14}$/;      // 이 밖의 글자(가운뎃점 · 이모지 등)는 네이버가 받지 않음
export const promoTextOk = (t) => PROMO_CHARS.test(String(t || "").trim());
export function promoBody(cid, group, texts) {
  const g = group || {}, list = (texts || []).map((t) => String(t || "").trim()).filter(promoTextOk);
  if (!list.length) return { error: "네이버가 받지 않는 글자가 있거나 14자를 넘는 홍보문구입니다." };
  const type = String(g.adgroupType || "").toUpperCase();
  const base = { customerId: Number(cid), ownerId: g.nccAdgroupId };
  if (type === "SHOPPING") return { body: { ...base, type: "PROMOTION", adExtension: { basicText: list[0], ...(list[1] ? { additionalText: list[1] } : {}) } } };
  if (type !== "WEB_SITE") return { error: `홍보문구를 달 수 없는 광고그룹 유형입니다 (${type || "모름"}).` };
  if (!g.pcChannelId || !g.mobileChannelId) return { error: "광고그룹에 연결된 웹사이트 채널이 없어 홍보문구를 달 수 없습니다." };
  return { body: { ...base, type: "DESCRIPTION", pcChannelId: g.pcChannelId, mobileChannelId: g.mobileChannelId, userLock: false, adExtension: { description: list[0] } } };
}
// 추가제목 · 추가설명: 파워링크 광고그룹만 (공식 답변: naver/searchad-apidoc 이슈 1353). 자리마다 받는 칸 이름과 글자 수가 다름
export const EXT_KINDS = {
  "": { field: "promo", label: "홍보문구", max: 14 },
  HEADLINE: { field: "titles", label: "추가제목", max: 15, key: "headline" },
  DESCRIPTION_EXTRA: { field: "extras", label: "추가설명", max: 45, key: "description" },
};
const EXT_TEXT = /^[가-힣ㄱ-ㅎㅏ-ㅣA-Za-z0-9 ~!#$%&():;?=+,\-./"']+$/;
export const extTextOk = (kind, t) => { const x = String(t || "").trim(), k = EXT_KINDS[kind]; return !!k && !!x && x.length <= k.max && EXT_TEXT.test(x); };
export const hasExtKind = (x, kind) => (kind ? !!x && String(x.type || "").toUpperCase() === kind : isPromo(x));
export function extBody(cid, group, kind, texts) {
  if (!kind) return promoBody(cid, group, texts);
  const k = EXT_KINDS[kind], g = group || {}, t = k && (texts || []).map((x) => String(x || "").trim()).find((x) => extTextOk(kind, x));
  if (!k) return { error: "모르는 확장소재 종류입니다." };
  if (!t) return { error: `네이버가 받지 않는 글자가 있거나 ${k.max}자를 넘는 ${k.label}입니다.` };
  if (String(g.adgroupType || "").toUpperCase() !== "WEB_SITE") return { error: `${k.label}은 파워링크 광고그룹에만 달 수 있습니다.` };
  if (!g.pcChannelId || !g.mobileChannelId) return { error: `광고그룹에 연결된 웹사이트 채널이 없어 ${k.label}을 달 수 없습니다.` };
  return { body: { type: kind, ownerId: g.nccAdgroupId, pcChannelId: g.pcChannelId, mobileChannelId: g.mobileChannelId, userLock: false, adExtension: { [k.key]: t } } };
}
export const createExtension = (env, cid, body, opts = {}) => naverCall(env, cid, "POST", "/ncc/ad-extensions", { ...opts, body });

// 처음 세팅 (세팅안 → 네이버): 비즈채널 읽기 · 캠페인 · 광고그룹 · 키워드 묶음 · 문구 만들기 · 실패하면 캠페인째 지우기.
// 모양은 네이버 공식 예제(naver/searchad-apidoc)와 같게. ⚠️ 실제 계정으로 확인 전, 거절되면 만든 캠페인을 지우고 '직접 등록' 안내
export const listChannels = (env, cid, opts = {}) => naverCall(env, cid, "GET", "/ncc/channels", opts);
export const createCampaign = (env, cid, { name, dailyBudget }, opts = {}) =>
  naverCall(env, cid, "POST", "/ncc/campaigns", { ...opts, body: { customerId: Number(cid), name, campaignTp: "WEB_SITE",
    useDailyBudget: dailyBudget > 0, dailyBudget: dailyBudget > 0 ? dailyBudget : 0, userLock: true } });
export const createAdgroup = (env, cid, { campaignId, name, channelId, bidAmt }, opts = {}) =>
  naverCall(env, cid, "POST", "/ncc/adgroups", { ...opts, body: { nccCampaignId: campaignId, name, pcChannelId: channelId, mobileChannelId: channelId,
    bidAmt, useDailyBudget: false, dailyBudget: 0, adgroupType: "WEB_SITE" } });
export const createKeywords = (env, cid, adgroupId, list, opts = {}) =>
  naverCall(env, cid, "POST", "/ncc/keywords", { ...opts, query: `nccAdgroupId=${encodeURIComponent(adgroupId)}`,
    body: list.map((k) => ({ keyword: k.keyword, bidAmt: k.bidAmt, useGroupBidAmt: false })) });
export const createTextAd = (env, cid, adgroupId, { headline, description, url }, opts = {}) =>
  naverCall(env, cid, "POST", "/ncc/ads", { ...opts, body: { type: "TEXT_45", nccAdgroupId: adgroupId,
    ad: { headline, description, pc: { final: url }, mobile: { final: url } } } });
// 문구 하나 지우기 (자리가 찼을 때 AI 가 만들고 스스로 끈 문구만, ads.js 의 dropLostAd)
export const deleteAd = (env, cid, adId, opts = {}) => (!/^nad-/.test(String(adId || "")) || !NAVER_ID.test(String(adId)) ? Promise.resolve(badId(adId))
  : naverCall(env, cid, "DELETE", `/ncc/ads/${adId}`, opts));
export const deleteCampaign = (env, cid, campaignId, opts = {}) => (!NAVER_ID.test(String(campaignId || "")) ? Promise.resolve(badId(campaignId))
  : naverCall(env, cid, "DELETE", `/ncc/campaigns/${campaignId}`, opts));

// 제외 키워드 지우기 (되돌리기), ⚠️ 등록과 같은 엔드포인트의 GET · DELETE (확인 안 됨). 실패하면 화면이 '직접 지우기' 안내를 보인다.
export const listRestrictedKeywords = (env, cid, adgroupId, opts = {}) =>
  naverCall(env, cid, "GET", `/ncc/adgroups/${adgroupId}/restricted-keywords`, { ...opts, query: "type=KEYWORD_PLUS_RESTRICT" });
export const deleteRestrictedKeywords = (env, cid, adgroupId, ids, opts = {}) =>
  naverCall(env, cid, "DELETE", `/ncc/adgroups/${adgroupId}/restricted-keywords`, { ...opts, query: `ids=${ids.map(encodeURIComponent).join(",")}` });
// 제외 키워드, ⚠️ 공식 예제에 없는 엔드포인트다(확인 안 됨). 거절되면 화면이 '직접 등록' 안내와 복사할 목록을 보인다.
export const addRestrictedKeyword = (env, cid, adgroupId, keyword, opts = {}) =>
  naverCall(env, cid, "POST", `/ncc/adgroups/${adgroupId}/restricted-keywords`,
    { ...opts, body: [{ nccAdgroupId: adgroupId, keyword, type: "KEYWORD_PLUS_RESTRICT" }] });

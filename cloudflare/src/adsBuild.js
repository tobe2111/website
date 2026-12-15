// 세팅안을 네이버에 '멈춘 상태'로 한 번에 만든다 (새 업체 · 다시 짜기).
//
// 흐름: 리포트의 세팅안(setupDraft: 광고그룹 · 키워드 · 시작 입찰가 · 문구) → 운영사가 콘솔에서 '사장님 승인 받음'을 체크하고 누름
//   1) 비즈채널(광고가 연결될 사이트) 고르기: GET /ncc/channels 의 SITE 중 홈페이지 주소와 같은 것, 없으면 첫 번째
//   2) 캠페인 만들기(파워링크, WEB_SITE) → 곧바로 '중지'(userLock) 확인. 중지가 안 되면 캠페인을 지우고 멈춤
//      (캠페인이 중지면 그 아래 광고그룹 · 키워드 · 문구는 노출되지 않는다, 돈이 나가지 않음)
//   3) 광고그룹(WEB_SITE, 비즈채널 · 그룹 입찰가) → 키워드(시작 입찰가) → 문구(TEXT_45)
// 켜는 것은 사람이 네이버 광고시스템에서 확인한 뒤 직접 한다. 여기서는 절대 켜지 않는다.
// 호출 모양은 네이버 공식 예제(naver/searchad-apidoc ad_management_sample.py)와 API 문서 이슈 답변을 따른다:
//   캠페인 POST /ncc/campaigns {customerId, name, campaignTp}, customerId 는 X-Customer 와 같아야 함(아니면 1018)
//   광고그룹 POST /ncc/adgroups {nccCampaignId, name, pcChannelId, mobileChannelId, adgroupType, bidAmt}, adgroupType 빠지면 3734
//   키워드 POST /ncc/keywords?nccAdgroupId=… [{keyword, bidAmt, useGroupBidAmt}]
// ⚠️ 문구(TEXT_45) 모양은 실제 계정으로 확인 전. 실패해도 나머지는 남기고 '문구는 직접 등록' 안내.
import { naverCall } from "./naverAds.js";

export const BUILD_MAX_GROUPS = 10;
export const BUILD_MAX_KEYWORDS = 100;      // 광고그룹 하나에 넣는 키워드 상한 (한 번에 보내는 묶음도 이 크기)
const BID_MIN = 70, BID_MAX = 100000;
const CMP_ID = /^cmp-[A-Za-z0-9-]{1,60}$/;

const clip = (s, n) => String(s == null ? "" : s).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const bidOf = (v) => {
  const n = Math.round(Number(v) / 10) * 10;
  return Number.isFinite(n) && n >= BID_MIN ? Math.min(BID_MAX, n) : 0;
};
const hostOf = (u) => { try { return new URL(/^https?:\/\//.test(u) ? u : `https://${u}`).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };

// 세팅안을 네이버에 보낼 모양으로 다듬는다 (이상한 값 · 너무 많은 항목은 여기서 걸러짐). 네이버를 부르지 않는다.
export function planFromDraft(draft, { name = "" } = {}) {
  const groups = (Array.isArray(draft && draft.groups) ? draft.groups : []).slice(0, BUILD_MAX_GROUPS).map((g, i) => {
    const seen = new Set();
    const kws = (Array.isArray(g && g.keywords) ? g.keywords : []).map((k) => ({ keyword: clip(k && (k.keyword || k), 50).replace(/\s+/g, ""), bid: bidOf(k && k.bid) }))
      .filter((k) => k.keyword && !seen.has(k.keyword) && seen.add(k.keyword)).slice(0, BUILD_MAX_KEYWORDS);
    const bids = kws.map((k) => k.bid).filter(Boolean).sort((a, b) => a - b);
    return {
      name: clip(g && g.name, 30) || `광고그룹 ${i + 1}`,
      bid: bids.length ? bids[Math.floor(bids.length / 2)] : BID_MIN,      // 그룹 입찰가 = 키워드 시작 입찰가의 가운데 값
      keywords: kws,
      headline: clip(g && g.headline, 15),
      description: clip(g && g.description, 45),
    };
  }).filter((g) => g.keywords.length);
  const brief = (draft && draft.brief) || {};
  return {
    campaign: clip(`${name || brief.business || "새 세팅"} 파워링크 (AI 세팅안)`, 30),
    url: /^https?:\/\//.test(String(brief.url || "")) ? String(brief.url) : "",
    groups,
    keywordCount: groups.reduce((s, g) => s + g.keywords.length, 0),
  };
}

// 광고가 연결될 사이트(비즈채널) 고르기. 홈페이지 주소가 있으면 같은 주소의 채널, 없으면 첫 SITE 채널.
export function pickChannel(channels, url) {
  const sites = (Array.isArray(channels) ? channels : []).filter((c) => c && c.channelTp === "SITE" && c.nccBusinessChannelId);
  if (!sites.length) return null;
  const want = hostOf(url);
  return (want && sites.find((c) => hostOf(c.channelKey || c.name || "") === want)) || sites[0];
}

// 실제로 만든다. 돌려주는 값: { campaignId, campaignName, channel, groups:[{name, id, keywords, ad, error?}], notes:[] } 또는 { error }
export async function buildInNaver(env, cid, plan, opts = {}) {
  if (!plan || !plan.groups || !plan.groups.length) return { error: "만들 광고그룹 · 키워드가 없습니다. 세팅안을 먼저 만들어 주세요." };
  const call = (m, p, o = {}) => naverCall(env, cid, m, p, { ...opts, ...o });
  const ch = await call("GET", "/ncc/channels");
  if (!ch.ok) return { error: ch.error };
  const channel = pickChannel(ch.data, plan.url);
  if (!channel) return { error: "이 계정에 등록된 사이트(비즈채널)가 없습니다. 네이버 광고시스템 → 정보 관리 → 비즈채널 관리에서 홈페이지를 먼저 등록하고 검수를 받은 뒤 다시 눌러 주세요." };
  const notes = [];
  if (plan.url && hostOf(channel.channelKey || "") !== hostOf(plan.url))
    notes.push(`세팅안의 홈페이지(${hostOf(plan.url)})와 같은 비즈채널이 없어 '${clip(channel.name || channel.channelKey, 40)}' 에 연결했습니다.`);

  // 2) 캠페인 → 곧바로 중지 확인
  const cmp = await call("POST", "/ncc/campaigns", { body: { customerId: Number(cid), name: plan.campaign, campaignTp: "WEB_SITE", userLock: true } });
  if (!cmp.ok) return { error: cmp.error };
  const campaignId = cmp.data && cmp.data.nccCampaignId;
  if (!CMP_ID.test(String(campaignId || ""))) return { error: "네이버가 캠페인 번호를 돌려주지 않았습니다. 네이버 광고시스템에서 캠페인이 생겼는지 확인해 주세요." };
  let locked = cmp.data.userLock === true;
  if (!locked) {
    const put = await call("PUT", `/ncc/campaigns/${campaignId}`, { query: "fields=userLock", body: { ...cmp.data, userLock: true } });
    locked = put.ok && !!(put.data && put.data.userLock);
  }
  if (!locked) {
    const del = await call("DELETE", `/ncc/campaigns/${campaignId}`);
    return { error: del.ok ? "캠페인을 '중지'로 만들지 못해 바로 지웠습니다. 켜진 채로 두지 않으려고 멈췄습니다."
      : `캠페인을 '중지'로 만들지 못했고 지우지도 못했습니다. 네이버 광고시스템에서 '${plan.campaign}' 캠페인을 바로 끄거나 지워 주세요.` };
  }

  // 3) 광고그룹 → 키워드 → 문구
  const groups = [];
  for (const g of plan.groups) {
    const grp = await call("POST", "/ncc/adgroups", { body: { nccCampaignId: campaignId, name: g.name, adgroupType: "WEB_SITE",
      pcChannelId: channel.nccBusinessChannelId, mobileChannelId: channel.nccBusinessChannelId, bidAmt: g.bid } });
    const gid = grp.ok && grp.data && grp.data.nccAdgroupId;
    if (!gid) { groups.push({ name: g.name, id: "", keywords: 0, ad: false, error: grp.error || "광고그룹 번호를 받지 못함" }); continue; }
    const kw = await call("POST", "/ncc/keywords", { query: `nccAdgroupId=${encodeURIComponent(gid)}`,
      body: g.keywords.map((k) => (k.bid ? { keyword: k.keyword, bidAmt: k.bid, useGroupBidAmt: false } : { keyword: k.keyword, useGroupBidAmt: true })) });
    const made = kw.ok && Array.isArray(kw.data) ? kw.data.length : 0;
    let ad = false, adError = "";
    if (g.headline && g.description && plan.url) {
      const a = await call("POST", "/ncc/ads", { body: { type: "TEXT_45", nccAdgroupId: gid,
        ad: { headline: g.headline, description: g.description, pc: { final: plan.url }, mobile: { final: plan.url } } } });
      ad = a.ok; adError = a.ok ? "" : a.error;
    }
    groups.push({ name: g.name, id: gid, keywords: made, ad, ...(kw.ok ? {} : { error: `키워드: ${kw.error}` }), ...(adError ? { adError } : {}) });
  }
  if (!plan.url) notes.push("세팅안에 홈페이지 주소가 없어 문구는 만들지 않았습니다. 네이버 광고시스템에서 직접 등록해 주세요.");
  else if (groups.some((g) => g.id && !g.ad)) notes.push("문구를 만들지 못한 광고그룹이 있습니다. 네이버 광고시스템에서 직접 등록해 주세요 (문구가 없으면 켜도 노출되지 않습니다).");
  return { campaignId, campaignName: plan.campaign, channel: clip(channel.name || channel.channelKey, 60), groups, notes };
}

// 되돌리기: 만든 캠페인을 통째로 지운다. 아직 '중지'일 때만 (켠 뒤에는 사람이 네이버에서 직접).
export async function removeBuilt(env, cid, campaignId, opts = {}) {
  if (!CMP_ID.test(String(campaignId || ""))) return { error: "캠페인 번호 형식이 아닙니다." };
  const g = await naverCall(env, cid, "GET", `/ncc/campaigns/${campaignId}`, opts);
  if (!g.ok) return { error: g.status === 404 ? "네이버에 그 캠페인이 이미 없습니다." : g.error, gone: g.status === 404 };
  if (g.data && g.data.userLock === false) return { error: "이 캠페인은 이미 켜져 있어 여기서 지우지 않습니다. 네이버 광고시스템에서 직접 정리해 주세요." };
  const d = await naverCall(env, cid, "DELETE", `/ncc/campaigns/${campaignId}`, opts);
  return d.ok ? { ok: true } : { error: d.error };
}

// 파워링크 수집기 자기 점검 — 사람이 들여다보지 않아도 멈추면 스스로 알아채 알린다 (scheduled.js 5분 크론).
//
// 왜: 12-02 키워드 자동 선정이 '열쇠 없음' 으로 실패한 뒤 키워드 0개로 사흘을 멈춰 있었는데 아무도 몰랐다.
// 크론은 '오류 없이' 돌았기 때문이다 — 할 일이 없었을 뿐. 그래서 '돌았나' 가 아니라 '결과가 나오나' 를 본다.
//
// 문제가 새로 생기면 운영사에게 문자 · 메일(챗봇 설정의 알림 번호 · 알림 메일)로 알리고, 같은 문제는 하루 한 번만 다시 알린다.
// 화면(/super/powerlink) 맨 위에도 띄운다. 고쳐지면 저절로 사라진다.
import * as D from "./db.js";
import { kstToday, autoSettings, EMAIL_STATE, KEYWORD_DAILY_CAP, FOOTER_LAST_KEY } from "./powerlink.js";

export const HEALTH_KEY = "powerlink_health";
const REALERT_MS = 24 * 3600e3;
const parse = (v) => { try { return JSON.parse(v || "{}") || {}; } catch { return {}; } };
const kstHour = (ms) => new Date(ms + 9 * 3600e3).getUTCHours();

/** 지금 문제 목록 — [{code, msg}] */
export async function checkHealth(db, nowMs = Date.now()) {
  const problems = [];
  const today = kstToday(nowMs);
  const k = await D.first(db, `SELECT COUNT(*) AS n,
      SUM(last_run_at <> '' AND date(last_run_at, '+9 hours') = ?) AS today,
      SUM(last_run_at <> '' AND date(last_run_at, '+9 hours') = ? AND last_error <> '' AND last_error NOT LIKE '광고가 하나도%' AND last_error NOT LIKE '쇼핑검색광고는 못 읽음%') AS err,
      SUM(last_run_at <> '' AND date(last_run_at, '+9 hours') = ? AND last_count = 0) AS zero
    FROM powerlink_keywords`, today, today, today);
  const n = k.n | 0, done = k.today | 0;
  if (n === 0) problems.push({ code: "no_keywords", msg: "등록된 키워드가 0개라 아무것도 모으지 못하고 있습니다. 키워드 자동 선정 상태를 확인하세요." });
  // 300개도 15시면 다 돈다 — 그 뒤에도 절반이 안 읽혔으면 멈춘 것이다
  // 키워드가 하루 능력보다 많으면 며칠에 나눠 읽으니, 하루 몫(능력)의 절반을 기준으로 본다
  if (n > 0 && kstHour(nowMs) >= 16 && done < Math.min(n, KEYWORD_DAILY_CAP) / 2)
    problems.push({ code: "keywords_stalled", msg: `오늘 읽은 키워드가 ${done}/${n}개뿐입니다. 5분 크론이 멈췄거나 네이버 접속이 막혔을 수 있습니다.` });
  if (done >= 5 && (k.err | 0) >= done * 0.3)
    problems.push({ code: "naver_errors", msg: `오늘 읽은 키워드 ${done}개 중 ${k.err | 0}개가 오류입니다(네이버가 접속을 막았을 수 있음).` });
  if (done >= 5 && (k.zero | 0) >= done * 0.5)
    problems.push({ code: "naver_layout", msg: `오늘 읽은 키워드 ${done}개 중 ${k.zero | 0}개에서 광고를 0개 읽었습니다. 네이버 화면 구조가 바뀌었을 수 있습니다.` });

  // 남은 곳은 부분 색인(아직 안 읽은 곳만 담음)으로 세고, 마지막으로 읽은 때는 설정 한 줄로 본다 —
  // 예전엔 30분마다 광고주 표 전체를 훑었다(하루 48번 × 수천 줄, D1 무료 한도)
  const f = await D.first(db, `SELECT COUNT(*) AS pending FROM powerlink_ads WHERE footer_at = ''`);
  if ((f.pending | 0) > 0) {
    f.last = await D.getSetting(db, FOOTER_LAST_KEY);
    if (!f.last) f.last = (await D.first(db, `SELECT MAX(footer_at) AS last FROM powerlink_ads`)).last;   // 처음 한 번(설정이 생기기 전)만
    if (f.last && !String(f.last).includes("T")) f.last = String(f.last).replace(" ", "T") + "Z";
  }
  if ((f.pending | 0) > 0 && f.last && nowMs - Date.parse(f.last) > 2 * 3600e3)
    problems.push({ code: "footer_stalled", msg: `홈페이지 하단 읽기가 2시간 넘게 멈췄습니다(남은 곳 ${f.pending | 0}곳).` });

  const em = parse(await D.getSetting(db, EMAIL_STATE));
  if (em.error) problems.push({ code: "email_error", msg: `이메일 조회 오류: ${String(em.error).slice(0, 120)}` });

  if (await D.getSetting(db, "powerlink_sheet_cfg")) {
    const sh = parse(await D.getSetting(db, "powerlink_sheet_state"));
    if (sh.error) problems.push({ code: "sheet_error", msg: `구글 시트 쓰기 오류: ${String(sh.error).slice(0, 120)}` });
    else if (sh.at && nowMs - Date.parse(sh.at) > 3 * 3600e3) problems.push({ code: "sheet_stale", msg: "구글 시트가 3시간 넘게 갱신되지 않았습니다." });
  }

  const a = await autoSettings(db);
  if (a.on && a.lastError && !a.lastAdded) problems.push({ code: "auto_failed", msg: `키워드 자동 선정 실패: ${String(a.lastError).slice(0, 120)}` });
  return problems;
}

/** 5분 크론 — 점검해 상태를 남기고, 새 문제(또는 하루 지난 문제)만 알린다. alert 는 (text) => Promise */
export async function runHealth(env, { nowMs = Date.now(), alert } = {}) {
  const db = env.DB;
  const prev = parse(await D.getSetting(db, HEALTH_KEY));
  const sent = prev.sent || {};
  const problems = await checkHealth(db, nowMs);
  const fresh = problems.filter((p) => !sent[p.code] || nowMs - Date.parse(sent[p.code]) > REALERT_MS);
  const nextSent = {};
  for (const p of problems) nextSent[p.code] = fresh.includes(p) ? new Date(nowMs).toISOString() : sent[p.code];
  if (fresh.length && alert) await alert(fresh).catch(() => {});
  await D.setSetting(db, HEALTH_KEY, JSON.stringify({ at: new Date(nowMs).toISOString(), problems, sent: nextSent }));
  return { problems, alerted: fresh.length };
}

export async function healthState(db) { return parse(await D.getSetting(db, HEALTH_KEY)); }

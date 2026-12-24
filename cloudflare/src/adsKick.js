// 광고 자동 실행 깨우기, GitHub 예약 실행이 늦거나 빠져도 이 사이트가 직접 시작한다.
//
// GitHub Actions 의 예약(schedule)은 몰리는 시간에 몇 시간씩 늦거나 아예 빠진다 (실제로 매일 리포트 예약이
// 한 번도 안 돌고, 1시간 감지가 하루에 한 번만 돈 적이 있다). Cloudflare 의 5분 크론은 제때 돈다.
// 그래서 운영사 콘솔 열쇠 칸에 'GitHub 실행 시작용 키'(GITHUB_ACTIONS_TOKEN)가 있으면, 5분마다 여기서
//   1) 콘솔에서 누른 '지금 실행' 요청을 바로 시작
//   2) 매일 아침 07:25 이후 오늘 리포트 실행이 안 다녀갔으면 시작 (실패 시 1시간 뒤 한 번 더)
//   2-2) 구글(07:40) · 메타(07:50) 분석도 오늘 리포트가 안 온 계정이 있으면 시작 (12-24: GitHub 예약이 매일 4시간쯤 늦게 돌고 있었음)
//   3) 매시 10분 이후 그 시간의 이상 감지를 시작 (아침 분석이 도는 8시대만 쉼)
// 겹쳐 돌아도 괜찮다, 매일 실행은 고객별 '오늘 보냄' 기록으로 두 번 보내지 않고, 이상 감지도 같은 알림을 하루 한 번만 보낸다.
import * as D from "./db.js";
import { esc } from "./util.js";
import { withStoredKeys } from "./keys.js";
import { adsSender, outboxWaiting } from "./adsOutbox.js";
import { RUN_REQ_KEY, RUN_SUMMARY_KEY, SEND_LAST_KEY, WARM_EARLY_KEY } from "./ads.js";

export const ADS_REPO = "tobe2111/revate";
export const KICK_KEY = "ads_kick_state";
const KST = 9 * 3600e3;
const DAILY_FROM = 8 * 60;          // 08:00 KST, 매일 아침 8시에 모든 'AI 관리' 고객을 봄
const DAILY_UNTIL = 23 * 60 + 30;   // 8시 실행이 안 왔으면 그날 안에 언제든 따라잡음 (예전엔 정오가 지나면 그날은 건너뜀)
const DAILY_TRIES = 2;
const DAILY_STUCK_MS = 90 * 60e3;   // 받아 준 아침 실행이 이만큼 지나도 오지 않으면 한 번 더
const RETRY_AFTER_MS = 60 * 60e3;   // 아침 실행 시작 뒤 이만큼 지나도 리포트를 못 받은 고객은 한 번 다시
// 12-20: 네이버가 느린 날 묶음 하나가 2시간 넘게 돌았는데, 1시간 만에 '못 받음'으로 보고 다시 돌리기를 써 버림.
// 아직 돌던 고객을 또 줄 세우고(가서는 '이미 보냄'으로 건너뜀), 정작 실패한 고객은 그날 다시 못 돌림.
// 그래서 모든 묶음이 끝났다고 알려 온 뒤에만 다시 돌림. 끝 소식이 안 와도(묶음이 3시간에 끊김) 이 시간이 지나면 다시 돌림
const RETRY_HARD_MS = 200 * 60e3;
const RETRY_MAX = 20;               // 다시 돌릴 고객 수 상한 (GitHub 입력 칸 길이)
const WATCH_HOURS = [0, 23];        // 하루 내내 KST, 밤사이 광고비가 터져도 다음 날 9시까지 기다리지 않게 (24시간 영업 업종)
const WATCH_SKIP_HOUR = 8;           // 8시대는 아침 분석이 네이버를 많이 부르는 때라 겹치지 않게 쉼
const WATCH_MINUTE = 10;

// 오늘(한국 날짜) 리포트가 아직 안 온 분석 대상 계정 수
const MEDIA = [
  { key: "google", file: "google-ads.yml", from: 7 * 60 + 40, reports: "gads_reports",
    sql: "SELECT COUNT(*) AS n FROM gads_accounts a LEFT JOIN gads_reports r ON r.customer_id=a.customer_id WHERE a.managed=1 AND (r.updated_at IS NULL OR r.updated_at < ?)" },
  { key: "meta", file: "meta-ads.yml", from: 7 * 60 + 50, reports: "meta_reports",
    sql: "SELECT COUNT(*) AS n FROM meta_accounts a LEFT JOIN meta_reports r ON r.account_id=a.account_id WHERE a.managed=1 AND (r.updated_at IS NULL OR r.updated_at < ?)" },
];

// ---------- 구글 · 메타 화면의 [지금 분석] ----------
// 광고를 바꾸는 단추가 아니라 아침 분석을 지금 한 번 더 돌리는 단추. 여러 번 눌러 겹쳐 돌지 않게 10분에 한 번
const MEDIA_GAP_MS = 10 * 60e3, MEDIA_LATE_MS = 20 * 60e3;
export const mediaRunKey = (key) => `ads_media_run:${key}`;
export async function runMedia(env, key, by = "", now = Date.now(), fetchImpl = fetch) {
  const m = MEDIA.find((x) => x.key === key), db = env.DB;
  const token = String((await withStoredKeys(env, db, db)).GITHUB_ACTIONS_TOKEN || "").trim();
  if (!m || !token) return { ok: false, text: "GitHub 실행 키가 없어 시작하지 못했습니다. '설정 · 보안 → 열쇠 칸'에 넣어 주세요." };
  const raw = (await D.getSetting(db, mediaRunKey(key))) || "";
  let st = {};
  try { st = JSON.parse(raw || "{}") || {}; } catch {}
  const left = MEDIA_GAP_MS - (now - Date.parse(st.at || 0));
  if (left > 0) return { ok: false, text: `방금 시작했습니다. ${Math.ceil(left / 60e3)}분 뒤에 다시 누를 수 있습니다.` };
  // 먼저 '시작함'으로 찜 (두 사람이 동시에 눌러도 한 번만)
  const mine = JSON.stringify({ at: new Date(now).toISOString(), by: String(by).slice(0, 40) });
  const won = raw ? await db.prepare("UPDATE settings SET value=? WHERE key=? AND value=?").bind(mine, mediaRunKey(key), raw).run()
    : await db.prepare("INSERT INTO settings (key, value) VALUES (?,?) ON CONFLICT(key) DO NOTHING").bind(mediaRunKey(key), mine).run();
  if (won && won.meta && won.meta.changes === 0) return { ok: false, text: "방금 다른 분이 시작했습니다." };
  const r = await dispatch(token, m.file, { mode: "sync" }, fetchImpl);
  if (r.ok) return { ok: true, text: "분석을 시작했습니다. 보통 2~3분 걸립니다. 잠시 뒤 새로고침해 주세요." };
  await D.setSetting(db, mediaRunKey(key), "{}");                       // 시작 못 했으면 바로 다시 누를 수 있게
  return { ok: false, text: r.status === 401 ? "GitHub 실행 키가 거절됐습니다(만료되었거나 지워짐). 새 키로 바꿔 주세요."
    : `분석을 시작하지 못했습니다${r.status ? ` (GitHub 응답 ${r.status})` : ""}. 잠시 뒤 다시 눌러 주세요.` };
}
// 누른 뒤 어떻게 됐나: running 도는 중 · done 새 리포트가 옴 · late 20분이 지나도 안 옴 · "" 최근에 누른 적 없음
export async function mediaRunState(db, key, now = Date.now()) {
  const m = MEDIA.find((x) => x.key === key);
  let st = {};
  try { st = JSON.parse((await D.getSetting(db, mediaRunKey(key))) || "{}") || {}; } catch {}
  const at = Date.parse(st.at || "");
  if (!m || !Number.isFinite(at) || now - at > 86400e3) return { state: "", wait: false };
  const got = await D.first(db, `SELECT COUNT(*) AS n FROM ${m.reports} WHERE updated_at > ?`, new Date(at).toISOString().slice(0, 19).replace("T", " ")).catch(() => null);
  return { state: got && Number(got.n) ? "done" : now - at > MEDIA_LATE_MS ? "late" : "running", at: st.at, wait: now - at < MEDIA_GAP_MS };
}

const kst = (ms) => new Date(ms + KST);
const ymd = (d) => d.toISOString().slice(0, 10);

export async function dispatch(token, workflow, inputs, fetchImpl = fetch) {
  let r;
  try {
    r = await fetchImpl(`https://api.github.com/repos/${ADS_REPO}/actions/workflows/${workflow}/dispatches`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28",
      "user-agent": "urteam-ads-kick", "content-type": "application/json" },
    body: JSON.stringify({ ref: "main", inputs }),
    });
  } catch {
    return { ok: false, status: 0 };          // 연결 실패, 던지지 않음 (상태를 저장하지 못해 5분마다 다시 보내는 일이 없게)
  }
  // 개인 접근 토큰이면 GitHub 가 응답 머리에 만료일을 알려 줌 ("2027-01-01 00:00:00 UTC"), 만료 전에 미리 알리려고 받아 둠
  const expRaw = r.headers && typeof r.headers.get === "function" ? r.headers.get("github-authentication-token-expiration") : "";
  const exp = expRaw ? Date.parse(String(expRaw).replace(" UTC", "Z").replace(" ", "T")) : NaN;
  return { ok: r.status === 204 || r.ok, status: r.status, ...(Number.isFinite(exp) ? { exp: new Date(exp).toISOString() } : {}) };
}

// GitHub 실행 키 상태, 거절(만료 · 삭제)됐거나 2주 안에 만료되면 콘솔 맨 위와 운영사 메일로 알림 (키가 죽으면 매일 실행이 통째로 멈춤)
export const TOKEN_WARN_DAYS = 14;
function noteToken(st, r, now) {
  if (!r) return;
  if (r.exp) st.tokenExp = r.exp;
  if (r.status === 401) st.tokenBad = new Date(now).toISOString();
  else if (r.ok) delete st.tokenBad;
}
export function tokenWarning(st, now = Date.now()) {
  if (!st) return "";
  if (st.tokenBad) return "GitHub 실행 키가 거절됐습니다(만료되었거나 지워짐), 매일 아침 광고 실행이 시작되지 않습니다. 새 키를 만들어 '설정 · 보안 → 열쇠 칸'의 GitHub 실행 키에 넣어 주세요.";
  const left = st.tokenExp ? Math.ceil((Date.parse(st.tokenExp) - now) / 86400e3) : NaN;
  if (Number.isFinite(left) && left <= TOKEN_WARN_DAYS)
    return `GitHub 실행 키가 ${left <= 0 ? "오늘" : `${left}일 뒤`}(${String(st.tokenExp).slice(0, 10)}) 만료됩니다, 만료되면 매일 아침 광고 실행이 멈춥니다. 미리 새 키를 만들어 '설정 · 보안 → 열쇠 칸'에 넣어 주세요.`;
  return "";
}
export async function watchToken(env, now = Date.now(), send = null) {
  const db = env.DB;
  let st = {};
  try { st = JSON.parse((await D.getSetting(db, KICK_KEY)) || "{}") || {}; } catch {}
  const msg = tokenWarning(st, now);
  if (!msg) return { skipped: "ok" };
  const today = ymd(kst(now));
  if ((await D.getSetting(db, "ads_token_warn_day")) === today) return { skipped: "done" };
  const { mailShell } = await import("./email.js");
  const sender = send || await adsSender(env, db, "", "ops");
  await D.setSetting(db, "ads_token_warn_day", today);
  if (!sender) return { msg, mailed: 0 };
  const ops = (await D.all(db, "SELECT email FROM users WHERE role='SUPERADMIN' AND email != ''")).map((u) => u.email).slice(0, 3);
  let mailed = 0;
  for (const to of ops) {
    const r = await sender({ to, subject: "[광고 자동 실행] GitHub 실행 키를 바꿔 주세요", html: mailShell("GitHub 실행 키 확인 필요", `<p>${esc(msg)}</p>`, "유어팀 광고 리포트") }).catch(() => null);
    if (r && r.sent) mailed++;
  }
  return { msg, mailed };
}

// 자동 운영은 운영사가 고객마다 켬 (사용자 결정 2026-12-05: '일단 투모로우만').
// 12-05 밤에 잠깐 모든 고객을 자동으로 켰던 것(auto_init)을 한 번 되돌림, 그날 자동으로 켜진 고객 중 투모로우가 아닌 곳만.
// 매일 아침 분석(AI 관리)은 모든 고객 그대로 (광고는 안 바꿈)
export const AUTO_REVERT_KEY = "ads_auto_revert_v1";
export async function revertAutoAll(db) {
  if ((await D.getSetting(db, AUTO_REVERT_KEY)) === "1") return 0;
  const r = await db.prepare(`UPDATE ads_clients SET autopilot=0, autopilot_on_at='', margin_unknown=0
    WHERE auto_init=1 AND autopilot=1 AND autopilot_on_at='2026-12-05'
      AND name NOT LIKE '%투모로우%' AND naver_name NOT LIKE '%투모로우%' AND login_id NOT LIKE '%tomorrow%'`).run().catch(() => null);
  await D.setSetting(db, AUTO_REVERT_KEY, "1");
  return (r && r.meta && r.meta.changes) || 0;
}

// 투모로우 확장 운영 켜기 (사용자 결정 2026-12-12: '켜 주세요'). 자동 운영이 켜진 투모로우에만, 한 번만.
// 그 뒤 운영사가 콘솔에서 끄면 다시 켜지 않음.
export const PLUS_ON_KEY = "ads_plus_tomorrow_v1";
export async function plusOnTomorrow(db) {
  if ((await D.getSetting(db, PLUS_ON_KEY)) === "1") return 0;
  const r = await db.prepare(`UPDATE ads_clients SET autopilot_plus=1 WHERE autopilot=1 AND autopilot_plus=0
      AND (name LIKE '%투모로우%' OR naver_name LIKE '%투모로우%' OR login_id LIKE '%tomorrow%')`).run().catch(() => null);
  if (!r) return 0;                                   // 실패하면 표시를 남기지 않고 다음에 다시
  await D.setSetting(db, PLUS_ON_KEY, "1");
  return (r.meta && r.meta.changes) || 0;
}

// 한 번만: 투모로우는 지켜보기 2주를 기다리지 않고 바로 확장 운영(새 문구 · 새 키워드) 시작 (12-16 사용자 결정).
// 광고비를 늘리는 규칙은 그대로라, 전환 추적이 없는 동안은 줄인 광고비만큼만 옮기고 총액은 늘지 않음
export const EARLY_TOMORROW_KEY = "ads_warm_early_tomorrow_v1";
export async function earlyTomorrow(db) {
  if ((await D.getSetting(db, EARLY_TOMORROW_KEY)) === "1") return 0;
  const rows = await D.all(db, `SELECT customer_id FROM ads_clients WHERE autopilot=1
      AND (name LIKE '%투모로우%' OR naver_name LIKE '%투모로우%' OR login_id LIKE '%tomorrow%')`).catch(() => null);
  if (!rows) return 0;
  let list = [];
  try { list = JSON.parse((await D.getSetting(db, WARM_EARLY_KEY)) || "[]") || []; } catch {}
  const add = rows.map((r) => String(r.customer_id)).filter((id) => !list.includes(id));
  await D.setSetting(db, WARM_EARLY_KEY, JSON.stringify([...list, ...add]));
  await D.setSetting(db, EARLY_TOMORROW_KEY, "1");
  return add.length;
}

export async function kickAds(env, now = Date.now(), fetchImpl = fetch) {
  const db = env.DB;
  await revertAutoAll(db).catch(() => 0);
  await plusOnTomorrow(db).catch(() => 0);
  await earlyTomorrow(db).catch(() => 0);
  const keys = await withStoredKeys(env, db, db);
  const token = String(keys.GITHUB_ACTIONS_TOKEN || "").trim();
  if (!token) return { skipped: "no-token" };
  let st = {};
  try { st = JSON.parse((await D.getSetting(db, KICK_KEY)) || "{}") || {}; } catch {}
  const done = [];
  const save = async () => D.setSetting(db, KICK_KEY, JSON.stringify(st));

  // 1) 콘솔 '지금 실행'
  let req = null;
  try { req = JSON.parse((await D.getSetting(db, RUN_REQ_KEY)) || "null"); } catch {}
  if (req && !req.startedAt && now - Date.parse(req.at) < 86400e3 && ["check", "test", "send"].includes(req.mode) && (req.fails || 0) < 3) {
    // 먼저 '시작함'으로 찜해 두고(같은 요청을 두 곳에서 동시에 시작하지 않게) 실패하면 되돌림
    const raw = JSON.stringify(req);
    const claimed = JSON.stringify({ ...req, startedAt: new Date(now).toISOString(), via: "site" });
    const won = await db.prepare("UPDATE settings SET value=? WHERE key=? AND value=?").bind(claimed, RUN_REQ_KEY, raw).run()
      .then((x) => (x && x.meta ? x.meta.changes : 1) > 0).catch(() => true);
    if (won) {
      const r = await dispatch(token, "naver-ads-report.yml", { mode: req.mode, learn: req.mode === "test" && req.learn ? "true" : "false",
        ...(req.only ? { only: String(req.only) } : {}) }, fetchImpl);
      noteToken(st, r, now);
      if (r.ok) done.push(`run:${req.mode}`);
      else {
        await D.setSetting(db, RUN_REQ_KEY, JSON.stringify({ ...req, fails: (req.fails || 0) + 1 }));   // 세 번까지만 다시 시도
        st.lastError = { at: new Date(now).toISOString(), what: "run", status: r.status };
      }
    }
  }

  // 1-2) 보낼 편지함(확인 메일 · 새 문의 알림)에 기다리는 것이 있으면 메일 보내기 실행을 시작
  if (now - (st.mailAt || 0) >= 4 * 60e3 && (await outboxWaiting(db, now).catch(() => 0)) > 0) {
    st.mailAt = now;
    const r = await dispatch(token, "naver-ads-mail.yml", {}, fetchImpl);
    noteToken(st, r, now);
    if (r.ok) done.push("mail"); else st.lastError = { at: new Date(now).toISOString(), what: "mail", status: r.status };
  }

  const k = kst(now), today = ymd(k), mins = k.getUTCHours() * 60 + k.getUTCMinutes();
  // 2) 매일 아침 리포트
  if (mins >= DAILY_FROM && mins < DAILY_UNTIL) {
    // '오늘 실제 발송 실행이 다녀갔나'는 발송(send) 실행만 남기는 기록으로 봄, 시험 · 점검 실행이 다녀간 것과 헷갈리지 않게
    const last = await D.getSetting(db, SEND_LAST_KEY);
    const ranToday = last && ymd(kst(Date.parse(last))) === today;
    const d = st.daily && st.daily.day === today ? st.daily : { day: today, tries: 0, at: 0, ok: false };
    // GitHub 가 받아 줬으면(204) 바로 다시 보내지 않음, 줄이 밀린 것일 뿐일 수 있어 겹쳐 돌게 됨. 받아 주지 않았으면 1시간 뒤 한 번 더
    // GitHub 가 받아 줬는데(204) 90분이 지나도 실행이 이 사이트에 한 번도 오지 않았으면(실행이 시작하자마자 죽음,
    // 12-15: 사이트 주소 이사로 첫 연결부터 실패) 한 번 더. 줄이 밀린 것일 수도 있어 바로 다시 보내지는 않음.
    const stuck = d.ok && now - (d.at || 0) >= DAILY_STUCK_MS;
    if (!ranToday && (!d.ok || stuck) && d.tries < DAILY_TRIES && now - (d.at || 0) >= 60 * 60e3) {
      d.tries += 1; d.at = now;
      st.daily = d;
      await save();                                  // 보내기 전에 '보냈음'을 먼저 남김
      const r = await dispatch(token, "naver-ads-report.yml", { mode: "send" }, fetchImpl);
      noteToken(st, r, now);
      d.status = r.status; d.ok = r.ok;
      if (r.ok) done.push("daily"); else st.lastError = { at: new Date(now).toISOString(), what: "daily", status: r.status };
    }
    // 아침 실행이 다녀갔는데 일부 고객이 실패했으면(리포트를 못 받음) 그 고객만 한 번 다시 돌림.
    // 12-14: 코드 오류로 투모로우 한 곳이 실패했는데, GitHub 예비 실행은 몇 시간씩 늦고 사람이 버튼을 눌러야 했음.
    // 실행이 끝날 시간(마지막 시작 뒤 1시간)을 기다린 뒤, 하루 한 번만 (같은 오류면 또 실패하므로 되풀이하지 않음)
    if (ranToday && !d.retried && now - Date.parse(last) >= RETRY_AFTER_MS
        && (await allShardsDone(db, today) || now - Date.parse(last) >= RETRY_HARD_MS)) {
      const miss = await missingToday(db, today, k.getUTCDay() === 1);
      if (miss.length) {
        d.retried = true; d.retryAt = now; d.retryN = miss.length;
        st.daily = d;
        await save();
        const r = await dispatch(token, "naver-ads-report.yml", { mode: "send", only: miss.map((c) => c.customer_id).slice(0, RETRY_MAX).join(",") }, fetchImpl);
        noteToken(st, r, now);
        d.retryStatus = r.status;
        if (r.ok) done.push(`retry:${miss.length}`); else st.lastError = { at: new Date(now).toISOString(), what: "retry", status: r.status };
      }
    }
  }
  // 2-2) 구글 · 메타 아침 분석
  for (const m of MEDIA) {
    if (mins < m.from || mins >= DAILY_UNTIL) continue;
    const d = st[m.key] && st[m.key].day === today ? st[m.key] : { day: today, tries: 0, at: 0, ok: false };
    if (d.tries >= DAILY_TRIES || (d.tries && now - d.at < (d.ok ? DAILY_STUCK_MS : RETRY_AFTER_MS))) continue;
    const since = new Date(Date.parse(`${today}T00:00:00Z`) - KST).toISOString().slice(0, 19).replace("T", " ");      // 한국 0시를 DB 시각(표준시)으로
    const wait = await D.first(db, m.sql, since).catch(() => null);
    if (!wait || !Number(wait.n)) continue;
    d.tries += 1; d.at = now; st[m.key] = d;
    await save();
    const r = await dispatch(token, m.file, { mode: "sync" }, fetchImpl);
    noteToken(st, r, now);
    d.status = r.status; d.ok = r.ok;
    if (r.ok) done.push(m.key); else st.lastError = { at: new Date(now).toISOString(), what: m.key, status: r.status };
  }
  // 3) 1시간 이상 감지
  const h = k.getUTCHours();
  if (h >= WATCH_HOURS[0] && h <= WATCH_HOURS[1] && h !== WATCH_SKIP_HOUR && k.getUTCMinutes() >= WATCH_MINUTE) {
    const slot = `${today}T${String(h).padStart(2, "0")}`;
    const tries = st.watchSlot === slot ? (st.watchTries || 0) : 0;
    if (st.watch !== slot && tries < 2) {          // 실패하면 그 시간 안에 한 번 더
      st.watchSlot = slot; st.watchTries = tries + 1;
      const r = await dispatch(token, "naver-ads-watch.yml", {}, fetchImpl);
      noteToken(st, r, now);
      if (r.ok) { st.watch = slot; done.push("watch"); } else st.lastError = { at: new Date(now).toISOString(), what: "watch", status: r.status };
    }
  }
  if (done.length) st.lastOk = { at: new Date(now).toISOString(), what: done.join(",") };
  await save();
  return { done, error: st.lastError || null };
}


// ---------- 리포트 누락 경보, 정오 반이 지나도 오늘 받아야 할 고객이 리포트를 못 받았으면 운영사에게 ----------
// GitHub 실행이 아예 안 돌았거나(키 만료 · 예약 누락), 돌다가 고객 몇 곳에서 멈춘 것을 그날 안에 알게 한다.
export const MISSING_KEY = "ads_report_missing";
// 오늘 리포트를 받아야 할 고객: 리포트를 한 번이라도 받은 고객만 (키를 아직 안 넣었거나 처음 켠 고객까지 세면 매일 거짓 경보)
async function dueToday(db, monday) {
  return (await D.all(db, "SELECT customer_id, name, frequency, sent_on FROM ads_clients WHERE managed=1 AND last_at != ''"))
    .filter((c) => (c.frequency || "daily") === "daily" || ((c.frequency === "weekly") && monday));
}
// 오늘 아침 실행의 묶음이 모두 '끝' 소식(run-summary)을 보냈나
export async function allShardsDone(db, today) {
  let r = null;
  try { r = JSON.parse((await D.getSetting(db, RUN_SUMMARY_KEY)) || "null"); } catch {}
  if (!r || r.date !== today || !r.parts) return false;
  return Object.keys(r.parts).length >= Math.max(1, Number(r.shards) || 1);
}
export async function missingToday(db, today, monday) {
  return (await dueToday(db, monday)).filter((c) => c.sent_on !== today);
}
const WATCH_REPORT_AT = 12 * 60 + 30;   // 12:30 KST
export async function watchReports(env, now = Date.now(), send = null) {
  const db = env.DB;
  const t = kst(now), today = ymd(t), mins = t.getUTCHours() * 60 + t.getUTCMinutes();
  if (mins < WATCH_REPORT_AT) return { skipped: "early" };
  let prev = null;
  try { prev = JSON.parse((await D.getSetting(db, MISSING_KEY)) || "null"); } catch {}
  if (prev && prev.date === today) return { skipped: "done" };
  const monday = t.getUTCDay() === 1;
  const due = await dueToday(db, monday);
  const missing = due.filter((c) => c.sent_on !== today);
  const lastSend = await D.getSetting(db, SEND_LAST_KEY);
  const ran = !!lastSend && ymd(kst(Date.parse(lastSend))) === today;
  const out = { date: today, due: due.length, missing: missing.length, names: missing.slice(0, 10).map((c) => c.name),
    cause: !missing.length ? "" : ran ? "자동 실행은 왔지만 일부 고객에서 멈췄습니다 (그 고객의 네이버 키 · 일시적 오류 가능). GitHub 실행 기록의 실패 줄을 확인해 주세요."
      : "오늘 아침 자동 실행이 한 번도 오지 않았습니다. GitHub 실행이 시작되지 않았을 수 있습니다 (열쇠 칸의 GitHub 실행 키 만료 · GitHub 장애)." };
  await D.setSetting(db, MISSING_KEY, JSON.stringify(out));
  if (!missing.length) return out;
  const { mailShell } = await import("./email.js");
  const sender = send || await adsSender(env, db, "", "ops");
  if (!sender) return { ...out, mailed: 0 };
  const ops = (await D.all(db, "SELECT email FROM users WHERE role='SUPERADMIN' AND email != ''")).map((u) => u.email).slice(0, 3);
  const esc = (x) => String(x || "").replace(/[&<>"']/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[m]);
  let mailed = 0;
  for (const to of ops) {
    const r = await sender({ to, subject: `[광고 리포트] 오늘 ${missing.length}곳이 리포트를 못 받았습니다`,
      html: mailShell(`오늘 리포트 ${missing.length}곳 누락`, `<p>${esc(out.cause)}</p><p>받지 못한 고객: ${out.names.map(esc).join(", ")}${missing.length > 10 ? " 외" : ""}</p>
        <p>원인을 고치면 내일 아침 자동 실행에서 정상으로 나갑니다. 오늘 꼭 보내야 하면 GitHub → Actions → naver-ads-report 를 mode=send 로 직접 실행해 주세요 (이미 받은 고객에게는 두 번 가지 않습니다). 콘솔의 '지금 실행'은 시험 실행이라 고객에게 보내지 않습니다.</p>`, "유어팀 광고 리포트") }).catch(() => null);
    if (r && r.sent) mailed++;
  }
  return { ...out, mailed };
}

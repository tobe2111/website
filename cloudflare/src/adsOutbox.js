// 광고 메일 (고객: 확인 메일 · 새 문의 알림 · 구글/메타 주간 요약과 급한 신호, 운영자: 분석 멈춤 · 리포트 누락 · 열쇠 만료 경고).
// 이 사이트에는 메일 발송 설정(RESEND)이 없고, 아침 메일은 GitHub 자동 실행이 회사 메일로 보낸다.
// 그래서 설정이 있으면 바로 보내고, 없으면 '보낼 편지함'에 넣어 5분마다 도는 깨우기(adsKick)가
// 메일 보내기 실행(revate naver-ads-mail.yml)을 시작하게 한다. 둘 다 안 되면 보냈다고 하지 않는다.
import * as D from "./db.js";
import { emailEnabled, sendEmail } from "./email.js";
import { withStoredKeys } from "./keys.js";

const TRIES = 3;                    // 이만큼 가져갔는데도 못 보내면 포기하고 기록
const RECLAIM_MS = 10 * 60e3;       // 가져간 실행이 도중에 죽었으면 다시 내줌
const KEEP_MS = 24 * 3600e3;        // 하루 지난 알림은 보내도 쓸모가 없음
const iso = (ms) => new Date(ms).toISOString();

export async function sendAdsMail(env, db, { cid, kind, to, subject, html }, now = Date.now()) {
  if (emailEnabled(env)) return sendEmail(env, { to, subject, html });
  const keys = await withStoredKeys(env, db, db).catch(() => env);
  if (!String(keys.GITHUB_ACTIONS_TOKEN || "").trim()) return { skipped: true };
  await D.run(db, "INSERT INTO ads_outbox (customer_id, kind, to_addr, subject, html, created_at) VALUES (?,?,?,?,?,?)",
    String(cid), kind, to, String(subject).replace(/[\r\n]+/g, " ").slice(0, 200), html, iso(now));
  return { queued: true };
}

// 보낼 길이 있으면 보내는 함수, 하나도 없으면 null. 편지함에 넣은 것도 '보냄'으로 쳐서 같은 메일을 또 만들지 않게 함
export async function adsSender(env, db, cid, kind) {
  const env2 = await withStoredKeys(env, db, db).catch(() => env);
  if (!emailEnabled(env2) && !String(env2.GITHUB_ACTIONS_TOKEN || "").trim()) return null;
  return async (m) => { const r = await sendAdsMail(env2, db, { cid, kind, ...m }); return { ...r, sent: !!(r && (r.sent || r.queued)) }; };
}
const KIND = { confirm: "확인 메일", lead: "새 문의 알림", ops: "운영자 경고", weekly: "주간 요약", alert: "급한 신호", month: "월간 보고서" };

const drop = async (db, r, why) => {
  await D.run(db, "DELETE FROM ads_outbox WHERE id=?", r.id);
  await D.logAudit(db, { associationId: null, userId: null, actorName: "시스템", action: "광고메일실패",
    detail: `${r.customer_id ? `고객번호 ${r.customer_id} · ` : ""}${KIND[r.kind] || "메일"} · ${why}` }).catch(() => {});
};
const READY = "tries < ? AND (claimed_at='' OR claimed_at < ?)";

// 깨우기가 볼 것: 지금 보낼 것이 있나 (오래된 것 · 여러 번 실패한 것은 여기서 치움)
export async function outboxWaiting(db, now = Date.now()) {
  const old = await D.all(db, "SELECT id, customer_id, kind FROM ads_outbox WHERE created_at < ? OR (tries >= ? AND claimed_at < ?) LIMIT 50", iso(now - KEEP_MS), TRIES, iso(now - RECLAIM_MS));
  for (const r of old) await drop(db, r, "하루 안에 보내지 못함");
  const r = await D.first(db, `SELECT COUNT(*) AS n FROM ads_outbox WHERE ${READY}`, TRIES, iso(now - RECLAIM_MS));
  return Number(r && r.n) || 0;
}
export async function claimOutbox(db, now = Date.now(), limit = 20) {
  // 고르기와 찜하기를 한 문장으로 (두 실행이 같은 메일을 가져가지 않게)
  const r = await db.prepare(`UPDATE ads_outbox SET claimed_at=?, tries=tries+1 WHERE id IN
    (SELECT id FROM ads_outbox WHERE ${READY} AND created_at >= ? ORDER BY id LIMIT ?) RETURNING id, to_addr, subject, html`)
    .bind(iso(now), TRIES, iso(now - RECLAIM_MS), iso(now - KEEP_MS), limit).all();
  return (r.results || []).map((x) => ({ id: x.id, to: x.to_addr, subject: x.subject, html: x.html }));
}
// ok = 보냄(지움) · final = 주소 거절처럼 다시 해도 같은 실패(지우고 기록) · 그 밖은 다음 실행이 다시
export async function finishOutbox(db, { id, ok, final } = {}) {
  const r = await D.first(db, "SELECT id, customer_id, kind, tries FROM ads_outbox WHERE id=?", Number(id) || 0);
  if (!r) return { ok: true };
  if (ok) await D.run(db, "DELETE FROM ads_outbox WHERE id=?", r.id);
  else if (final || r.tries >= TRIES) await drop(db, r, final ? "메일 서버가 주소를 받아 주지 않음, 주소 확인 필요" : "여러 번 실패");
  else await D.run(db, "UPDATE ads_outbox SET claimed_at='' WHERE id=?", r.id);
  return { ok: true };
}

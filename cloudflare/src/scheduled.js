// 주간 정기 작업 (Cron Trigger): ① 전체 데이터 암호화 백업 → R2 ② 상인회별 운영 리포트 메일
// - 백업은 SESSION_SECRET 파생 키로 AES-GCM 암호화한다. MEDIA 버킷은 r2.dev 로 공개 서빙될 수
//   있으므로(사진 공개용) 평문 백업을 두면 이메일·해시가 노출된다, 반드시 암호화 상태로만 저장.
// - 복호화: node cloudflare/scripts/decrypt-backup.mjs <파일> <SESSION_SECRET>
import { sendEmail, emailEnabled, mailShell } from "./email.js";
import * as D from "./db.js";
import { sendMany, priceOf } from "./notify.js";
import { sealAnchor } from "./esign.js";
import { remindExternals, originFor } from "./extsign.js";
import { kindOf, assocTerms } from "./kinds.js";

// 크론 표현식, wrangler.toml [triggers].crons 와 '글자 하나까지' 같아야 한다.
// scheduled() 가 이 문자열로 어떤 작업인지 가른다. 한쪽만 고치면 조용히 엉뚱한 작업이 돈다.
// ⚠️ 요일 자리에 0 을 쓰면 안 된다, Cloudflare 는 요일을 1-7(SUN-SAT)로만 받고,
//    0 이 들어가면 크론 등록 API 가 통째로 실패한다(code 10100). 그러면 세 개 다 등록되지 않아
//    백업·리마인더·웹훅이 전부 멈춘다. 실제로 그 상태였다. 헷갈리지 않게 이름(SUN)으로 쓴다.
export const CRON = {
  weekly: "0 18 * * SUN", // 일 18:00 UTC = 월 03:00 KST, 백업 + 주간 리포트
  daily: "0 0 * * *",     // 매일 09:00 KST, 서명 기한 리마인더
  webhooks: "*/5 * * * *", // 5분마다, 웹훅 재전송 큐
  // 5분 작업 사이(2 · 7 · 12 … 분)에 홈페이지 하단만 한 번 더 읽는다, 크론 한 번마다 밖으로 부르는 횟수 한도가 따로라
  // 같은 한도 안에서 하단 읽기가 두 배가 된다(2026-12-06 실측: 새 광고주 하루 2,800곳 > 하단 읽기 속도).
  // '*/5' 와 겹치지 않게 분을 하나씩 적는다(범위 · 간격 문법보다 확실히 받아들여지는 형식).
  footer: "2,7,12,17,22,27,32,37,42,47,52,57 * * * *",
};

const BACKUP_PREFIX = "backups/";
const MANIFEST_KEY = "backups/index.json"; // R2 list() 없이도 보존 개수를 관리하기 위한 목록
const KEEP = 8; // 주 1회 × 8주 보존

// 복원 가치가 있는 원본 테이블 전체 (스키마 변화에 안전하도록 SELECT * 덤프)
export const TABLES = [
  "associations", "users", "businesses", "media", "products", "coupons",
  "updates", "polls", "poll_votes", "event_rsvps", "dues",
  // 안건 투표 본인확인. 인증번호 자체는 5분이면 죽지만 '통과했다' 는 기록은 남는 값이다,
  // 이걸 날리면 마감 전에 표를 바꾸려는 사람마다 22원을 다시 써야 한다. 그래서 백업한다.
  "poll_otp",
  // 비밀투표의 표. 사람도 시각도 없는 줄이라 작지만, 날리면 찬반 숫자가 통째로 사라진다,
  // poll_votes 에는 '넣으셨다' 만 있고 무엇을 고르셨는지는 여기에만 있다.
  "poll_ballots",
  "notices", "events", "posts", "comments", "post_images",
  // popups: 홈 안내창. 노출 기간까지 함께 살아나야 복원 뒤에 지난 팝업이 다시 뜨지 않는다.
  "popups",
  // press: 언론 보도. 회장님이 '홈에 올린다/치운다' 를 하나씩 눌러 둔 판단이 여기 있다,
  // 날리면 치운 기사가 다음 수집에 전부 다시 올라와, 그 판단을 처음부터 다시 해야 한다.
  "press",
  "documents", "signatures", "signature_requests",
  // 전자계약, 필드 배치·채운 값·서식·감사 추적·외부 서명자까지 있어야 계약이 복원된다.
  // (서명 봉인만 남고 '무엇을 어디에 채웠는지'가 없으면 계약서를 다시 그릴 수 없다)
  // doc_pages: 올린 양식(PDF)을 구운 쪽 그림의 R2 키. 이게 없으면 복원 후 지면이 통째로 빈다,
  // 원본 PDF 는 첨부로 남아 있어도, 서명 자리가 놓인 '그 지면' 은 다시 못 그린다.
  // doc_parties: 당사자 자리의 이름(임대인·임차인). 없으면 복원 후 지면이 다시 "1번째 당사자" 가 된다.
  // doc_batches/rows: 대량 발송 명단. 복원 후 이게 없으면 '누구에게 이미 보냈는지' 를 잃어
  // 같은 사람에게 계약서가 두 번 간다.
  "doc_fields", "doc_field_values", "doc_pages", "doc_parties", "doc_templates", "doc_events", "external_signers",
  "doc_batches", "doc_batch_rows",
  // teams: 부서. 없으면 복원 후 모든 담당자가 '부서 없음' 이 되어 경계가 통째로 사라진다.
  "teams",
  "notify_wallet", "credit_ledger", "credit_orders", "message_log", "chain_anchor", "api_keys",
  "notifications", "applications", "application_notes", "audit_log", "settings",
  // 옛 주소, 빠뜨리면 복원 후 이미 나간 링크(알림톡 버튼·명함·검색결과)가 전부 죽는다
  "slug_aliases",
  // 모집형, 상담 신청(leads)은 이 제품에서 가장 잃으면 안 되는 자산이다.
  // 랜딩 구성·사본·사진 목록·방문 통계까지 있어야 사고 후에 화면과 성과를 함께 되살릴 수 있다.
  "leads", "landing_variants", "landing_views", "landing_assets",
  // 가게별 열람 수, 상인회가 총회에서 보여 주는 숫자다. 사고로 날리면 다시 만들 수 없다
  // (지난 방문은 되돌아오지 않는다).
  "business_views",
  // 쿠폰 사용 수, 상인회가 "쿠폰 몇 장 썼습니까" 에 답하는 유일한 근거다.
  "coupon_uses",
  // 간편동의서, 개인정보 동의 기록이다. 사고로 날리면 "동의를 받았다" 를 증명할 수 없다.
  "consent_forms", "consents",
  // 월 구독, 누가 얼마를 언제 냈는지. 날리면 다음 결제일을 몰라 결제가 통째로 멈추거나 두 번 빠진다.
  // 빌링키는 잠긴 채로 들어가고, 백업 파일 자체도 한 번 더 잠긴다.
  "subscriptions", "billing_payments",
  // 광고 리포트, 고객별 마진율 · 받을 메일 · 발송 여부 · 전용 링크. 날리면 운영사가 고객마다 다시 정해야 하고
  // 이미 나간 대시보드 링크가 전부 죽는다. 리포트는 다음 날 아침 다시 만들어지지만 함께 둔다(복원 직후 빈 화면이 되지 않게).
  "ads_clients", "ads_reports", "ads_coupang_reports", "ads_actions", "ads_shadow", "ads_monthly", "ads_history", "ads_experiments", "ads_calls",
  // 구글 광고, 운영사가 등록한 계정 설정 · 최신 리포트 · 승인해 반영한 기록(되돌리기에 필요한 '전' 값)
  "gads_accounts", "gads_reports", "gads_actions", "gads_monthly", "meta_accounts", "meta_reports", "meta_actions", "meta_monthly",
  // 문의 추적, 고객 홈페이지에서 센 광고 방문 · 문의. 날리면 다시 셀 수 없다
  "ads_track",
  // 상담 챗봇, 방문자가 남긴 문의 · 연락처와 담당자 답. 날리면 답하지 못한 문의를 아무도 모른다
  "chat_threads", "chat_messages",
  // 파워링크 광고주, 운영사가 등록한 키워드와 매일 쌓은 광고주 · 처음 본 날. 지난 순위는 다시 읽을 수 없다
  "powerlink_keywords", "powerlink_ads", "powerlink_hits", "powerlink_consent",
];

// 일부러 백업하지 않는 표, 몇 분이면 사라지는 값이라 복원 대상이 아니다.
// (인증번호는 되살리면 오히려 위험하고, 웹훅 대기열은 되살리면 지난 이벤트를 다시 쏜다)
// poll_tries: 명부 대조를 몇 번 틀렸는지. 한 시간이면 저절로 풀리는 값이라 되살릴 것이 없다
// (되살리면 오히려 멀쩡한 분이 잠긴 채로 복원된다).
// ads_limits: 광고 리포트의 하루 횟수 제한, 하루가 지나면 의미가 없는 값이다.
// ads_outbox: 곧 나갈 메일, 되살리면 이미 보낸 메일이 고객에게 또 간다.
// meta_lead_events: 메타 신청 알림을 보냈는지의 표시. 신청 내용은 메타에 있고, 되살리면 지난 알림이 다시 나갈 수 있다.
export const BACKUP_SKIP = ["sign_otp", "ext_otp", "webhook_queue", "poll_tries", "ads_limits", "ads_outbox", "meta_lead_events"];

async function aesKey(secret) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("backup|" + secret));
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function encryptBackup(secret, json) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await aesKey(secret), new TextEncoder().encode(json));
  const out = new Uint8Array(12 + ct.byteLength);
  out.set(iv, 0); out.set(new Uint8Array(ct), 12);
  return out;
}
export async function decryptBackup(secret, bytes) {
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: buf.slice(0, 12) }, await aesKey(secret), buf.slice(12));
  return new TextDecoder().decode(pt);
}

async function dumpAll(db) {
  const dump = { backed_up_at: new Date().toISOString(), tables: {} };
  for (const t of TABLES) {
    try {
      if (t === "settings") { // rowid 없는 소형 표
        dump.tables[t] = (await db.prepare("SELECT * FROM settings").all()).results || [];
        continue;
      }
      // 키셋 청크, 한 번에 다 읽으면 D1 결과셋 한도·워커 메모리를 칠 수 있음 (특히 media·audit_log)
      const rows = [];
      let last = 0;
      for (;;) {
        const chunk = (await db.prepare(`SELECT rowid AS __rid, * FROM ${t} WHERE rowid > ? ORDER BY rowid LIMIT 2000`).bind(last).all()).results || [];
        if (!chunk.length) break;
        last = chunk[chunk.length - 1].__rid;
        for (const r of chunk) { delete r.__rid; rows.push(r); }
        if (chunk.length < 2000) break;
      }
      dump.tables[t] = rows;
    } catch { dump.tables[t] = null; } // 미생성 표(아주 옛 DB)는 건너뜀
  }
  return dump;
}

export async function runBackup(env) {
  if (!env.MEDIA) return { skipped: "R2 미연결" };
  let dump = await dumpAll(env.DB);
  const json = JSON.stringify(dump);
  dump = null; // 객체 그래프를 먼저 놓아 암호화 시 메모리 이중 보유를 줄임
  const enc = await encryptBackup(env.SESSION_SECRET, json);
  const key = `${BACKUP_PREFIX}backup-${new Date().toISOString().slice(0, 10)}.json.enc`;
  await env.MEDIA.put(key, enc, { httpMetadata: { contentType: "application/octet-stream" } });
  // 보존 개수 관리 (manifest 방식, R2 list 권한/호출 불필요)
  let keys = [];
  try {
    const m = await env.MEDIA.get(MANIFEST_KEY);
    if (m) keys = JSON.parse(new TextDecoder().decode(await m.arrayBuffer()));
  } catch {}
  keys = keys.filter((k) => k !== key); keys.push(key);
  while (keys.length > KEEP) { const old = keys.shift(); try { await env.MEDIA.delete(old); } catch {} }
  await env.MEDIA.put(MANIFEST_KEY, JSON.stringify(keys), { httpMetadata: { contentType: "application/json" } });
  return { key, bytes: enc.byteLength, kept: keys.length };
}

// 모집형(랜딩) 조직의 주간 리포트.
// 상인회 리포트(가입·승인 대기)는 본사에게 남의 숫자다. 여기서 볼 것은 하나뿐이다,
// "지난주에 몇 명이 연락처를 남겼고, 그게 어디서 왔는가".
// 이 메일이 매주 가야 담당자가 화면을 다시 연다. 안 열면 상담 DB 는 그냥 쌓이기만 한다.
async function landingWeeklyReport(env, db, a, since) {
  const T = assocTerms(a);
  const one = async (sql, ...args) => (await db.prepare(sql).bind(...args).first())?.n ?? 0;
  const [leads7, fresh, contracts, views7] = await Promise.all([
    one("SELECT COUNT(*) AS n FROM leads WHERE association_id=?1 AND created_at >= ?2", a.id, since),
    one("SELECT COUNT(*) AS n FROM leads WHERE association_id=?1 AND status='new'", a.id),
    one("SELECT COUNT(*) AS n FROM leads WHERE association_id=?1 AND status='contract' AND created_at >= ?2", a.id, since),
    one("SELECT COALESCE(SUM(views),0) AS n FROM landing_views WHERE association_id=?1 AND day >= date(?2)", a.id, since),
  ]);
  // 조용한 주는 메일도 조용히. 다만 '미처리가 쌓여 있으면' 신청이 없어도 알린다, 그게 진짜 위험 신호다.
  if (!leads7 && !views7 && !fresh) return false;
  const srcRows = (await db.prepare(`SELECT CASE WHEN utm_source='' THEN '직접·기타' ELSE utm_source END AS s,
      COUNT(*) AS n FROM leads WHERE association_id=?1 AND created_at >= ?2 GROUP BY 1 ORDER BY n DESC LIMIT 5`)
    .bind(a.id, since).all()).results || [];
  const rate = views7 > 0 ? `${((leads7 / views7) * 100).toFixed(1)}%` : "-";
  const row = (k, v, strong) => `<tr><td style="padding:6px 14px 6px 0;color:#666">${k}</td>
    <td style="padding:6px 0;font-weight:${strong ? 800 : 700}${strong ? ";color:#b7791f" : ""}">${v}</td></tr>`;
  const table = [
    row(`${T.consult} 신청`, `${leads7}건`),
    row("랜딩 방문", `${views7.toLocaleString()}회`),
    row("전환율", rate),
    row("계약 성사", `${contracts}건`),
    row("미처리(신규)", `${fresh}건`, fresh > 0),
  ].join("");
  const srcList = srcRows.length
    ? `<p style="margin-top:16px;color:#666">어디서 왔나</p><table>${srcRows.map((r) => row(r.s, `${r.n}건`)).join("")}</table>`
    : "";
  const tip = fresh > 0
    ? `<p style="color:#b7791f;font-weight:700">아직 연락하지 않은 신청이 ${fresh}건 있습니다. 오래 둘수록 연결될 확률이 떨어집니다.</p>`
    : leads7 === 0 && views7 > 0
      ? `<p style="color:#888;font-size:13px">방문은 있었는데 신청이 없었습니다. 첫 화면 문구나 비용 안내를 손볼 때입니다.</p>`
      : "";
  await sendEmail(env, {
    to: a.email,
    subject: `[${a.name}] 지난주 ${T.consult} ${leads7}건`,
    html: mailShell(`${a.name} 주간 리포트`,
      `<p>지난 7일 요약입니다.</p><table>${table}</table>${srcList}${tip}
       <p style="color:#888;font-size:13px">상담 DB 에서 상태를 남기면 다음 주 리포트가 더 정확해집니다.</p>`),
  }).catch(() => {});
  return true;
}

// 조직별 주간 리포트, 이메일 설정(RESEND) + 조직 이메일이 있을 때만
export async function runWeeklyReports(env) {
  if (!emailEnabled(env)) return { skipped: "이메일 미설정" };
  const db = env.DB;
  const assocs = (await db.prepare("SELECT * FROM associations WHERE active=1 AND email != ''").all()).results || [];
  const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString().slice(0, 19).replace("T", " ");
  let sent = 0;
  for (const a of assocs) {
    // 제품마다 볼 숫자가 다르다, 모집형에는 모집형 리포트를 보낸다
    if (kindOf(a).usesLanding) {
      if (await landingWeeklyReport(env, db, a, since).catch(() => false)) sent++;
      continue;
    }
    const one = async (sql, ...args) => (await db.prepare(sql).bind(...args).first())?.n ?? 0;
    const [newMembers, pending, contacts, newNotices] = await Promise.all([
      one("SELECT COUNT(*) AS n FROM users WHERE association_id=?1 AND role='MERCHANT' AND created_at >= ?2", a.id, since),
      one("SELECT COUNT(*) AS n FROM businesses WHERE association_id=?1 AND status='pending'", a.id),
      one("SELECT COUNT(*) AS n FROM notifications WHERE association_id=?1 AND kind='contact' AND created_at >= ?2", a.id, since),
      one("SELECT COUNT(*) AS n FROM notices WHERE association_id=?1 AND created_at >= ?2", a.id, since),
    ]);
    if (!newMembers && !pending && !contacts && !newNotices) continue; // 조용한 주는 메일도 조용히
    const rows = [
      ["신규 가입", `${newMembers}곳`], ["승인 대기", `${pending}건`],
      ["방문자 문의", `${contacts}건`], ["새 공지", `${newNotices}건`],
    ].map(([k, v]) => `<tr><td style="padding:6px 14px 6px 0;color:#666">${k}</td><td style="padding:6px 0;font-weight:700">${v}</td></tr>`).join("");
    await sendEmail(env, {
      to: a.email,
      subject: `[${a.name}] 지난 주 우리 상인회 소식`,
      html: mailShell(`${a.name} 주간 리포트`, `<p>지난 7일 동안의 활동 요약입니다.</p><table>${rows}</table><p style="color:#888;font-size:13px">승인 대기 건은 관리자 페이지에서 처리할 수 있습니다.</p>`),
    }).catch(() => {});
    sent++;
  }
  return { sent };
}

// 매일: 서명 기한이 임박(D-2 이내)한 문서의 미서명자에게 자동 리마인더.
// 알림톡이 되면 알림톡으로, 안 되면(키 미설정·잔액 부족) 이메일로 보낸다.
// ⚠️ 예전에는 잔액이 단가보다 적으면 문서를 통째로 건너뛰었다. 그래서 알리고를 아직 붙이지
//    않았거나 크레딧이 0인 조직은, 돈이 안 드는 이메일 리마인더까지 함께 죽어 있었다.
//    개통 직후가 정확히 그 상태다.
export async function runSignReminders(env) {
  const db = env.DB;
  const docs = await D.listDocsNeedingRemind(db);
  const { emailEnabled, sendEmailFor, mailShell, mailButton } = await import("./email.js");
  const { canAutoSend } = await import("./notify.js");
  const { esc } = await import("./util.js");
  let sent = 0, docsDone = 0, skipped = 0;
  for (const d of docs) {
    const assoc = await D.getAssociationById(db, d.association_id);
    if (!assoc) continue;
    const price = await priceOf(db, "alimtalk");
    const canAlimtalk = canAutoSend(env, assoc) && (await D.getBalance(db, assoc.id)) >= price;
    const canEmail = emailEnabled(env);
    if (!canAlimtalk && !canEmail) { skipped++; continue; } // 보낼 수단이 아예 없다, 다음날 다시
    // 크론에는 요청이 없다, 개별 도메인 → PUBLIC_ORIGIN → 학습해 둔 주소 순으로 찾는다
    const origin = await originFor(env, db, assoc);
    if (!origin) { skipped++; continue; } // 주소를 모르면 깨진 링크를 보내느니 다음날로 미룬다
    // 회원, 공용 서명 목록 주소로
    const unsigned = await D.listUnsigned(db, d.id);
    const targets = canAlimtalk ? unsigned.filter((t) => t.phone) : [];
    if (targets.length) {
      // ⚠️ 여기서 문구를 직접 쓰면 안 된다. 알림톡은 심사받은 문구와 글자까지 같아야
      // 발송되므로, 손으로 쓴 문장은 카카오가 거절한다(사내 회원 재알림이 통째로 죽는다).
      // 반드시 심사받은 템플릿에 변수만 갈아 끼운다.
      const { renderTemplate, templateButton } = await import("./notify.js");
      const r = await sendMany(env, db, {
        assoc, kind: "sign_remind", recipients: targets,
        textFor: (m) => renderTemplate("sign_remind", {
          상호: assoc.name, 이름: m.name, 문서명: d.title, 기한: d.due_date || "미지정",
        }),
        buttonName: templateButton("sign_remind"), buttonUrl: `${origin}/t/${d.assoc_slug}/sign`,
      });
      sent += r.sent;
    } else if (canEmail) {
      // 알림톡을 못 쓰는 동안에도 회원은 안내를 받아야 한다
      for (const m of unsigned.filter((t) => t.email)) {
        const r = await sendEmailFor(env, db, assoc, { kind: "sign_remind", to: m.email,
          subject: `[${assoc.name}] 전자서명 미완료 안내, ${d.title}`,
          html: mailShell(`${esc(assoc.name)} 전자서명`,
            `<p>${esc(m.name)}님, 아직 서명하지 않은 계약서가 있습니다.</p>
             <p><b>${esc(d.title)}</b>${d.due_date ? ` (기한: ${esc(d.due_date)})` : ""}</p>
             ${mailButton(`${origin}/t/${d.assoc_slug}/sign`, "서명하러 가기")}`) }).catch(() => ({}));
        if (r && r.sent) sent++;
      }
    }
    // 외부 서명자, 각자 자기 토큰 링크로 (공용 주소로는 들어올 수 없다)
    const ext = await remindExternals(env, db, { assoc, doc: d, origin });
    sent += ext.sent;
    if (!targets.length && !ext.total) { await D.markReminded(db, d.id); continue; }
    docsDone++;
    await D.markReminded(db, d.id);
  }
  return { docs: docsDone, sent, skipped };
}

// 매일: 서명 사슬의 머리를 봉인해 남긴다(시점 증거).
// "이 시각에 이미 이 서명들이 존재했다"를 사후에 증명한다. 서명이 늘지 않았으면 건너뛴다.
// 외부 공인 시점확인(TSA)을 붙이면 external 에 응답을 함께 보관한다(env.TSA_URL 설정 시).
export async function runChainAnchor(env) {
  const db = env.DB;
  const headHash = await D.lastSealHash(db);
  if (!headHash) return { skipped: "서명 없음" };
  const prev = await D.lastAnchor(db);
  if (prev && prev.head_hash === headHash) return { skipped: "변경 없음" };
  const sigCount = await D.countSignatures(db);
  const anchoredAt = new Date().toISOString();
  const seal = await sealAnchor(env, { headHash, sigCount, anchoredAt });
  // 외부 TSA (선택), RFC3161 서버가 있으면 사슬 머리를 제출해 제3자 시점 증거를 받는다
  let external = "";
  if (env.TSA_URL) {
    try {
      const res = await fetch(env.TSA_URL, {
        method: "POST",
        headers: { "content-type": "application/json", ...(env.TSA_TOKEN ? { authorization: `Bearer ${env.TSA_TOKEN}` } : {}) },
        body: JSON.stringify({ hash: headHash, alg: "SHA-256" }),
      });
      if (res.ok) external = (await res.text()).slice(0, 4000);
    } catch (e) { external = ""; }
  }
  const a = await D.addChainAnchor(db, { headHash, sigCount, anchoredAt, seal, external });
  return { anchored: a.id, sigCount, external: !!external };
}

// 웹훅 전송, 서명 이벤트를 고객사 서버로 밀어 넣는다. 상대 서버가 느려도 우리 응답이
// 같이 느려지면 안 되므로, 서명 시점에는 큐에만 넣고 실제 전송은 여기서 한다.
export async function runWebhooks(env) {
  const { deliverWebhooks } = await import("./apiv1.js");
  return deliverWebhooks(env, env.DB);
}

// 기한이 지난 계약을 닫는다.
//
// 기한이 지나면 서명은 이미 막혀 있다. 그런데 상태는 '진행 중' 으로 남아, 아무도 손대지 않는
// 계약이 목록에 계속 쌓인다. 그러면 목록을 아무도 안 보게 되고, 목록을 안 보면 제품이 죽는다.
// 닫으면서 관리자에게 한 번 알린다, 조용히 사라지면 "왜 안 왔지" 가 된다.
export async function runExpireOverdue(env) {
  const db = env.DB;
  const docs = await D.listExpiredOpen(db);
  let closed = 0;
  for (const d of docs) {
    await D.closeDocument(db, d.id);
    const got = (await D.requestCounts(db, d.id)) || { signed: 0, total: 0 };
    await D.logDocEvent(db, { documentId: d.id, kind: "expired", actorName: "시스템",
      detail: `기한(${d.due_date}) 경과로 마감 · 서명 ${got.signed}/${got.total}` });
    // 관리자 알림함에 한 줄. 여기서 알림톡·메일을 또 쏘지는 않는다,
    // 기한 전에 리마인더를 이미 보냈고, 지난 뒤에 다시 보내면 받는 사람이 할 수 있는 게 없다.
    await D.createNotification(db, { associationId: d.association_id, kind: "doc_expired",
      message: `기한이 지나 마감했습니다, ${d.title} (기한 ${d.due_date} · 서명 ${got.signed}/${got.total})`,
      link: `/t/${d.assoc_slug}/admin/documents/${d.id}` }).catch(() => {});
    closed++;
  }
  return { closed };
}

export async function runDaily(env) {
  // 언론 보도 수집, 켜 둔 상인회만. 새 크론을 더하지 않고 일일 작업에 얹는다
  // (크론 등록은 한 글자만 어긋나도 셋 다 조용히 멈춘다, 위 CRON 주석 참고).
  const press = await (async () => {
    const { runPressCollect } = await import("./press.js");
    return runPressCollect(env);
  })().catch((e) => ({ error: String(e) }));
  const expired = await runExpireOverdue(env).catch((e) => ({ error: String(e) }));
  const reminders = await runSignReminders(env).catch((e) => ({ error: String(e) }));
  const anchor = await runChainAnchor(env).catch((e) => ({ error: String(e) }));
  const hooks = await runWebhooks(env).catch((e) => ({ error: String(e) }));
  const leads = await runLeadPurge(env).catch((e) => ({ error: String(e) }));
  const billing = await runMonthlyBilling(env).catch((e) => ({ error: String(e) }));
  // 상담 챗봇 대화, 마지막 활동 뒤 1년 지난 것과 빈 대화방을 지운다 (chat.js)
  const chat = await (await import("./chat.js")).purge(env.DB).catch((e) => ({ error: String(e) }));
  // 파워링크 광고주, 수집은 5분 크론이 나눠서 하고, 여기서는 오래된 순위 원본만 지운다 (powerlink.js)
  // 자동 키워드는 일주일에 한 번 정리 · 채운다(켜 둔 경우만), 09시 수집이 시작되기 바로 전이라 새 키워드가 그날부터 읽힌다
  const powerlink = await (async () => {
    const PL = await import("./powerlink.js");
    // 운영사 콘솔에 붙여넣은 열쇠(네이버 검색광고 · 유어딜 조회)는 요청 때만 env 에 채워지므로 여기서 채운다
    const full = await (await import("./keys.js")).withStoredKeys(env, env.DB, null);
    await PL.purgeHits(full);
    return { purged: true, auto: await PL.runAutoKeywords(full), email: await PL.runEmailLookup(full) };
  })().catch((e) => ({ error: String(e) }));
  console.log("daily job", JSON.stringify({ expired, reminders, anchor, hooks, leads, press, billing, chat, powerlink }));
  return { expired, reminders, anchor, hooks, leads, press, billing, chat, powerlink };
}

// 월 구독 결제, 오늘이 결제일인 조직의 카드에서 이용료를 받는다(billing.js).
// 매일 09시(KST) 일일 작업에 얹는다. 크론을 하나 더 만들지 않는 이유는 위 CRON 주석과 같다.
// 운영사가 콘솔에 붙여넣은 토스 열쇠는 요청 때만 env 에 채워지므로 여기서 직접 채운다.
export async function runMonthlyBilling(env, now = Date.now()) {
  const { runBilling } = await import("./billing.js");
  const { withStoredKeys } = await import("./keys.js");
  const full = await withStoredKeys(env, env.DB, null);
  const db = env.DB;
  return runBilling(full, {
    now,
    notify: async (aid, message) => {
      const a = await D.getAssociationById(db, aid);
      await D.createNotification(db, { associationId: aid, kind: "billing", message,
        link: a ? `/t/${a.slug}/admin/billing` : "" });
    },
    // 영수증을 받을 사람, 그 조직의 첫 관리자
    payerOf: async (aid) => {
      const [u] = await D.listUsersByAssociation(db, aid, "ADMIN");
      return u ? { email: u.email, name: u.name } : null;
    },
  });
}

// 보관 기간이 지난 상담 신청 파기.
// "상담이 끝나면 지체 없이 삭제한다"고 처리방침에 써 놓고 사람 손에만 맡기면 실제로는 영원히 남는다.
// 처리가 끝난 건(계약·보류)만 대상이며, 진행 중인 건은 건드리지 않는다.
export async function runLeadPurge(env) {
  const db = env.DB;
  const assocs = await D.listAllAssociations(db);
  let deleted = 0;
  for (const a of assocs) {
    if (a.kind !== "franchise") continue;
    const days = parseInt((await D.getSetting(db, `lead_retention:${a.id}`)) || String(D.LEAD_RETENTION_DEFAULT), 10);
    if (!(days > 0)) continue;
    deleted += await D.purgeOldLeads(db, a.id, days);
  }
  return { deleted };
}

export async function runWeekly(env) {
  const backup = await runBackup(env).catch((e) => ({ error: String(e) }));
  const report = await runWeeklyReports(env).catch((e) => ({ error: String(e) }));
  console.log("weekly job", JSON.stringify({ backup, report }));
  return { backup, report };
}

// ---------- 정기 작업이 '실제로 돌았는지' 기록 ----------
// 크론이 등록되지 않으면 아무 일도 일어나지 않는데, 화면에는 아무 표시도 없었다.
// 그래서 백업이 한 번도 만들어지지 않은 채 몇 달이 지났다(요일 자리에 0 을 쓴 탓).
// 이제는 돌 때마다 시각을 남겨서, 안 돌고 있으면 /super 에서 바로 보이게 한다.
export const CRON_JOBS = { weekly: "주간 백업·리포트", daily: "일일 서명 리마인더", webhooks: "웹훅 재전송", footer: "파워링크 하단 읽기" };
export const cronRunKey = (job) => `cron_run:${job}`;
export const jobForCron = (cron) => (cron === CRON.weekly ? "weekly" : cron === CRON.webhooks ? "webhooks" : cron === CRON.footer ? "footer" : "daily");

// 크론 한 번의 실행 = 작업 수행 + 실행 기록. index.js 의 scheduled() 가 이것만 부른다.
export async function runCron(cron, env, now = Date.now()) {
  const job = jobForCron(cron);
  let result = null, error = "";
  try {
    result = job === "weekly" ? await runWeekly(env) : job === "webhooks" ? await runWebhooks(env)
      : job === "footer" ? await (await import("./d1budget.js")).withPowerlinkBudget(env, now, async (e) => (await import("./powerlink.js")).runFooterFill(e))
      : await runDaily(env);
    if (job === "webhooks") {      // 5분마다, 광고 자동 실행 깨우기 (실패해도 웹훅 기록을 망치지 않게 따로)
      const { kickAds } = await import("./adsKick.js");
      await kickAds(env, now).catch((e) => console.log("ads kick error", String((e && e.message) || e).slice(0, 200)));
      const { watchReports } = await import("./adsKick.js");
      await watchReports(env, now).catch((e) => console.log("ads report watch error", String((e && e.message) || e).slice(0, 200)));
      const { watchToken } = await import("./adsKick.js");
      await watchToken(env, now).catch((e) => console.log("ads token watch error", String((e && e.message) || e).slice(0, 200)));
      // 구글 광고: 매일 아침 분석이 멈췄거나 구글 연결이 끊겼으면 하루 한 번 운영사에게 알림 (googleAds.js)
      const { watchGads } = await import("./googleAds.js");
      await watchGads(env, now).catch((e) => console.log("gads watch error", String((e && e.message) || e).slice(0, 200)));
      // 메타 광고: 같은 방식으로 하루 한 번, 아침 분석이 멈췄거나 메타 토큰이 끊겼으면 운영사에게 (metaAds.js)
      const { watchMeta } = await import("./metaAds.js");
      await watchMeta(env, now).catch((e) => console.log("meta watch error", String((e && e.message) || e).slice(0, 200)));
      // 메타 광고: 낮 시간 두 시간마다, 광고가 멈추거나 광고비가 급히 나가면 그날 바로 운영사에게 (metaPulse.js · 읽기만)
      const { pulseMeta } = await import("./metaPulse.js");
      await pulseMeta(env, now).catch((e) => console.log("meta pulse error", String((e && e.message) || e).slice(0, 200)));
      // 구글 · 메타: 쉬는 기간을 정해 둔 광고를 끌 때 · 켤 때 운영사에게 메일 (restMail.js · 읽기만)
      const { mailMediaPlans } = await import("./restMail.js");
      await mailMediaPlans(env, now).catch((e) => console.log("rest plan mail error", String((e && e.message) || e).slice(0, 200)));
      // 메타 광고: 고객사가 비즈니스로 넘겨준 광고 계정을 하루 한 번 읽어 와 '아직 추가하지 않은 광고 계정'에 보인다 (metaAssets.js)
      const { syncBusiness } = await import("./metaAssets.js");
      await syncBusiness(env, now).catch((e) => console.log("meta business error", String((e && e.message) || e).slice(0, 200)));
      // 메타 광고: 월요일 오전 10시 뒤 한 번, 광고주에게 지난주 운영 요약 메일 (받을 이메일을 넣은 계정만)
      const { sendWeeklyDigests: metaWeekly } = await import("./metaAds.js");
      await metaWeekly(env, now).catch((e) => console.log("meta weekly error", String((e && e.message) || e).slice(0, 200)));
      // 구글 광고: 월요일 오전 10시 뒤 한 번, 고객사에게 지난주 운영 요약 메일 (googleAds.js · 받을 이메일을 넣은 계정만)
      const { sendWeeklyDigests } = await import("./googleAds.js");
      await sendWeeklyDigests(env, now).catch((e) => console.log("gads weekly error", String((e && e.message) || e).slice(0, 200)));
      // D1 하루 예산 안에서만 (d1budget.js), 수집이 폭주해도 요금 · 다른 서비스가 다치지 않게 하는 상한
      const plb = await (await import("./d1budget.js")).withPowerlinkBudget(env, now, async (e) => {
        // 파워링크 광고주, 키워드 2개 · 홈페이지 하단 6곳씩 나눠 읽는다 (powerlink.js · 이메일은 모으지 않음).
        // 한꺼번에 몰아 읽지 않으니 네이버 · 상대 서버 · 우리 서버 모두 한 번에 잠깐만 일한다.
        const { runFooterFill, runKeywordTick, ensureKeywords } = await import("./powerlink.js");
        const { syncIfDue } = await import("./powerlinkSheet.js");
        const logErr = (what) => (e) => console.log(`powerlink ${what} error`, String((e && e.message) || e).slice(0, 200));
        // 자기 점검, '돌았나' 가 아니라 '결과가 나오나' 를 본다. 새 문제는 운영사에게 문자 · 메일로(같은 문제는 하루 한 번)
        // 30분에 한 번만. **맨 앞에서** 돈다, 뒤의 네이버 · 홈페이지 읽기가 시간 · 호출 한도를 다 쓰면 뒤에 둔 점검이 잘렸다
        // (12-07: 마지막 점검 기록이 01시에서 멈춘 채 9시 30분 차례에도 안 남았다). 점검 자체는 몇 줄만 읽는다.
        if (new Date(now).getUTCMinutes() % 30 < 5) await (await import("./powerlinkHealth.js")).runHealth(e, { nowMs: now, alert: async (problems) => {
          const full = await (await import("./keys.js")).withStoredKeys(e, e.DB, null).catch(() => e);
          const { chatSettings } = await import("./chat.js");
          const s = await chatSettings(e.DB);
          const lines = problems.map((p) => `· ${p.msg}`).join("\n");
          const { sendSms, smsReady } = await import("./notify.js");
          if (s.alertPhones && smsReady(full)) await sendSms(full, { to: s.alertPhones, text: `[유어팀] 파워링크 수집 점검, ${problems.map((p) => p.msg).join(" / ")}`.slice(0, 300) }).catch(() => {});
          const { sendEmail, emailEnabled, mailShell } = await import("./email.js");
          if (s.notify && emailEnabled(full)) await sendEmail(full, { to: s.notify, subject: `[파워링크] 수집 점검에서 문제 ${problems.length}건`,
            html: mailShell("파워링크 수집 점검", `<p style="white-space:pre-wrap">${lines.replace(/</g, "&lt;")}</p><p>운영사 화면 /super/powerlink 맨 위에서도 볼 수 있습니다.</p>`, "유어팀") }).catch(() => {});
        } }).catch(logErr("health"));
        // 키워드가 0개면 09시를 기다리지 않고 지금 자동으로 채운다(열쇠는 운영사 콘솔 저장분을 채워서)
        await (async () => ensureKeywords(await (await import("./keys.js")).withStoredKeys(e, e.DB, null), { nowMs: now }))().catch(logErr("ensure-keywords"));
        await runKeywordTick(e, { nowMs: now }).catch(logErr("keyword"));
        // 구글 시트로 보내는 차례(1시간에 한 번)에는 하단 읽기를 쉰다, 한 번에 밖으로 부르는 횟수를 50 아래로
        const sheet = await syncIfDue(e, { nowMs: now }).catch((e) => (logErr("sheet")(e), { error: String(e) }));
        if (sheet && sheet.skipped) await runFooterFill(e, { fetchBudget: (await import("./powerlink.js")).FOOTER_SHARED_TICK_FETCHES }).catch(logErr("footer"));
        // 이메일(공공 원부 · 확인용)은 하루 한 번이 아니라 수시로, 사업자번호를 새로 읽으면 다음 5분 안에 묻는다.
        // 물을 번호가 있을 때만 콘솔 열쇠를 읽고 유어딜을 부른다(한 번에 1회 호출).
        const PLm = await import("./powerlink.js");
        if (await PLm.emailLookupDue(e.DB, now).catch(() => 0)) {
          const full = await (await import("./keys.js")).withStoredKeys(e, e.DB, null).catch(() => e);
          await PLm.runEmailLookup(full, { nowMs: now, limit: PLm.EMAIL_PER_TICK }).catch(logErr("email"));
        }
      }).catch((err) => console.log("powerlink budget error", String((err && err.message) || err).slice(0, 200)));
      if (plb && plb.skipped) console.log("powerlink skipped", plb.skipped);
    }
  } catch (e) {
    error = String((e && e.message) || e).slice(0, 300);
  }
  // 기록 실패가 작업 자체를 실패시키면 안 된다
  await D.setSetting(env.DB, cronRunKey(job), JSON.stringify({
    at: new Date(now).toISOString(), ms: Date.now() - now, error, cron,
  })).catch(() => {});
  if (error) console.log("cron error", job, error);
  return result;
}

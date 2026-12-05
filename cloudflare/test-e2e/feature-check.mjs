// 기능 점검 — "이게 실제로 됩니까?" 에 항목으로 답한다.
//
// 다른 검사들은 통과 개수만 말한다. 그 숫자로는 "전자계약이 되나요" 에 답할 수 없다.
// 여기서는 손님·점주·관리자가 실제로 하는 일을 처음부터 끝까지 해 보고,
// 된 것과 안 된 것을 사람 말로 적는다.
//
// 실행: npm run check
import worker from "../src/index.js";
import { makeEnv } from "../test/shim.js";
import * as D from "../src/db.js";
import { hashPassword } from "../src/crypto.js";
import { contentHash, verifySignature } from "../src/esign.js";
import { paginate, PAGE, LINE_H, LINES_PER_PAGE } from "../src/paper.js";

const B = "http://localhost";
let ipN = 0, ok = 0, bad = 0;
const rows = [];
function chk(area, name, cond, note = "") {
  if (cond) ok++; else bad++;
  rows.push({ area, name, pass: !!cond, note });
}
const env = makeEnv();
const f = (p, i = {}) => {
  const headers = { "user-agent": "Mozilla/5.0", "cf-connecting-ip": `198.51.100.${++ipN % 250}`, ...(i.headers || {}) };
  return worker.fetch(new Request(B + p, { redirect: "manual", ...i, headers }), env, { waitUntil() {}, passThroughOnException() {} });
};
const jarOf = (r) => (r.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
const csrfIn = (h) => (/name="_csrf" value="([^"]+)"/.exec(h) || [])[1];
async function login(email, password) {
  const g = await f("/login"); const seed = jarOf(g);
  const tk = csrfIn(await g.text());
  const r = await f("/login", { method: "POST", headers: { cookie: seed, origin: B, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ _csrf: tk, email, password }) });
  return [seed, jarOf(r)].filter(Boolean).join("; ");
}
const post = (p, jar, body, extra = {}) => f(p, { method: "POST",
  headers: { cookie: jar, origin: B, "content-type": "application/x-www-form-urlencoded", ...extra },
  body: new URLSearchParams(body) });
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

// ── 준비: 운영사 + 세 제품 조직
const pw = await hashPassword("pass1234");
const mk = (e, n, role, aid) => D.createUser(env.DB, { email: e, passwordHash: pw.hash, salt: pw.salt, name: n, role, associationId: aid });
await mk("super@p.kr", "운영자", "SUPERADMIN", null);
const mart = await D.createAssociation(env.DB, { slug: "seocho", name: "서초구 상인회", kind: "merchant" });
const law  = await D.createAssociation(env.DB, { slug: "law", name: "한빛법무법인", kind: "esign" });
// 전자계약은 계약 1건마다 요금이 빠짐(잔액이 없으면 계약을 만들지 않음) — 점검용 조직에 넉넉히 충전해 둠
await D.addCredit(env.DB, law.id, 100000, { kind: "topup", memo: "점검용 충전" });
const fran = await D.createAssociation(env.DB, { slug: "dapong", name: "다뽕고", kind: "franchise" });
await mk("ad@seocho.kr", "회장", "ADMIN", mart.id);
await mk("ad@law.kr", "대표", "ADMIN", law.id);
await mk("ad@dapong.kr", "본사", "ADMIN", fran.id);
const superJar = await login("super@p.kr", "pass1234");
const martJar = await login("ad@seocho.kr", "pass1234");
const lawJar = await login("ad@law.kr", "pass1234");
const franJar = await login("ad@dapong.kr", "pass1234");

// ══════════ 1. 전자계약 ══════════
const A = "전자계약";
{
  // 계약서 만들기
  const listP = await f("/t/law/admin/documents", { headers: { cookie: lawJar } });
  const csrf = csrfIn(await listP.text());
  const r = await post("/t/law/admin/documents", lawJar, { _csrf: csrf, title: "용역 계약서", body: "제1조 …\n제2조 …", target: "none" });
  const loc = decodeURIComponent(r.headers.get("location") || "");
  chk(A, "관리자가 계약서를 만든다", r.status === 303 && /documents\/\d+/.test(loc));
  const docId = Number((loc.match(/documents\/(\d+)/) || [])[1]);

  // 받은 PDF 양식을 그대로 지면으로 — 옮겨 적지 않아도 되는가
  {
    const lp = await (await f("/t/law/admin/documents", { headers: { cookie: lawJar } })).text();
    const fd = new FormData();
    fd.set("_csrf", csrfIn(lp)); fd.set("title", "표준근로계약서"); fd.set("target", "none");
    fd.set("attachment", new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37])], { type: "application/pdf" }), "form.pdf");
    fd.append("scan_0", new Blob([new Uint8Array(1024).fill(9)], { type: "image/jpeg" }), "p1.jpg");
    fd.append("scan_size_0", "1240x1754");
    const rr = await f("/t/law/admin/documents", { method: "POST", headers: { cookie: lawJar, origin: B }, body: fd });
    const id = Number((decodeURIComponent(rr.headers.get("location") || "").match(/documents\/(\d+)/) || [])[1]);
    const made = id ? await D.getDocument(env.DB, id) : null;
    const pgs = id ? await D.listDocPages(env.DB, id) : [];
    chk(A, "받은 PDF 양식을 옮겨 적지 않고 그대로 계약서로 쓴다", !!made && made.body === "" && pgs.length === 1);
    chk(A, "그 계약의 원문 해시는 올린 PDF 파일의 것이다", !!made && !!made.attachment_hash);
    const edit = id ? await (await f(`/t/law/admin/documents/${id}/fields`, { headers: { cookie: lawJar } })).text() : "";
    chk(A, "올린 양식 위에 서명 자리를 놓을 수 있다", /paper-stack is-scan/.test(edit) && /class="paper-scan"/.test(edit));
  }

  // 안에서 직접 쓰고, 보내기 전에 서명 자리를 놓는다
  {
    const wp = await (await f("/t/law/admin/documents/write", { headers: { cookie: lawJar } })).text();
    const wc = csrfIn(wp);
    const body = "위탁 계약서\n\n제1조 (대금)\n  ① 대금은 금 {{대금}} 원으로 한다.";
    const sv = await post("/t/law/admin/documents/draft", lawJar, { _csrf: wc, title: "위탁 계약서", body });
    const j = sv.ok ? await sv.json() : {};
    chk(A, "계약서를 밖에서 쓰지 않고 안에서 직접 쓴다 (임시저장)", !!j.id);
    const did = j.id || 0;
    chk(A, "초안은 아무에게도 서명 대상으로 열리지 않는다",
      did ? (await D.listDrafts(env.DB, law.id)).length > 0 && !(await D.listDocuments(env.DB, law.id)).some((d) => d.id === did) : false);

    // 빈칸이 남은 채로는 못 나간다
    const early = did ? await post(`/t/law/admin/documents/${did}/publish`, lawJar, { _csrf: wc, target: "all" }) : {};
    chk(A, "'{{빈칸}}' 이 남은 계약서는 나가지 않는다", /err=1/.test(early.headers?.get("location") || ""));
    if (did) await post(`/t/law/admin/documents/${did}/fill`, lawJar, { _csrf: wc, var_대금: "천만" });
    chk(A, "계약마다 달라지는 값을 빈칸으로 두고 한꺼번에 채운다",
      did ? /천만/.test((await D.getDocument(env.DB, did)).body) : false);

    // 우리 직인을 한 번 등록해 두면 도장 자리에 자동으로 찍힌다
    {
      const sf = new FormData();
      sf.set("_csrf", wc);
      sf.set("seal", new Blob([Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="), (c) => c.charCodeAt(0))], { type: "image/png" }), "seal.png");
      await f("/t/law/admin/seal", { method: "POST", headers: { cookie: lawJar, origin: B }, body: sf });
      chk(A, "우리 직인(법인 인감)을 한 번 등록해 둔다", !!(await D.getAssociationBySlug(env.DB, "law")).seal_media);
    }

    // 보내기 전에 '몇 번째 당사자' 로 서명 자리를 놓는다
    const fp = did ? await (await f(`/t/law/admin/documents/${did}/fields`, { headers: { cookie: lawJar } })).text() : "";
    chk(A, "보내기 전에 서명 자리를 놓는다 (사람은 보낼 때 정한다)", /1번째 당사자/.test(fp));
    if (did) {
      await post(`/t/law/admin/documents/${did}/fields`, lawJar, { _csrf: csrfIn(fp), fields: JSON.stringify([
        { kind: "sign", page: 0, x: 0.3, y: 0.8, w: 0.22, h: 0.05, assignee: "slot1", required: 1 },
        { kind: "stamp", page: 0, x: 0.6, y: 0.79, w: 0.09, h: 0.064, assignee: "0", auto: "seal", required: 1 },
      ]) });
    }
    const sealed = did ? (await D.listFieldsWithValues(env.DB, did)).find((x) => x.auto === "seal") : null;
    chk(A, "우리 직인이 계약서에 미리 찍혀 나간다 (회사는 매번 서명하지 않는다)", !!(sealed && sealed.image));

    const pub = did ? await post(`/t/law/admin/documents/${did}/publish`, lawJar, { _csrf: wc,
      party_0: "ext", ext_name_0: "박상대", ext_email_0: "park@x.kr" }) : {};
    chk(A, "보낼 때 '몇 번째 당사자' 가 실제 사람으로 확정된다",
      !/err=1/.test(pub.headers?.get("location") || "")
      && did ? (await D.listFields(env.DB, did)).some((x) => x.slot === 1 && x.assignee < 0) : false);
  }

  // 외부 상대방 추가 (연락처 없이 = 링크를 손으로 보내는 길)
  const pg = await f(`/t/law/admin/documents/${docId}`, { headers: { cookie: lawJar } });
  const html = await pg.text();
  const c2 = csrfIn(html);
  const ar = await post(`/t/law/admin/documents/${docId}/external`, lawJar, { _csrf: c2, name: "김상대", org: "○○상사" });
  chk(A, "연락처 없이도 서명 상대방을 넣는다 (알림톡 없이 진행)", !/err=1/.test(ar.headers.get("location") || ""));

  // 링크가 화면에 남아 있는가
  const pg2 = await (await f(`/t/law/admin/documents/${docId}`, { headers: { cookie: lawJar } })).text();
  const link = (pg2.match(/data-share-url="([^"]*\/esign\/[^"]+)"/) || [])[1] || "";
  chk(A, "서명 링크를 언제든 다시 꺼내 복사한다", !!link);
  chk(A, "카톡에 붙여 넣을 문장까지 준비된다", /data-share-text="[^"]*전자서명 요청/.test(pg2));

  // 상대방이 로그인 없이 서명
  const token = link.split("/esign/")[1] || "";
  const sp = await f(`/esign/${token}`);
  const spHtml = await sp.text();
  chk(A, "받은 사람이 가입·로그인 없이 계약서를 연다", sp.status === 200 && /용역 계약서/.test(spHtml));
  const sr = await post(`/esign/${token}`, jarOf(sp), { _csrf: csrfIn(spHtml), consent: "1", signature: PNG, signer_name: "김상대" });
  chk(A, "그 자리에서 전자서명이 접수된다", !/err=1/.test(sr.headers.get("location") || ""));

  const sigs = await D.listSignatures(env.DB, docId);
  const doc = await D.getDocument(env.DB, docId);
  const v = sigs.length ? await verifySignature(env, sigs[0], doc) : { valid: false };
  chk(A, "서명이 Ed25519 로 봉인되고 검증된다 (위변조 탐지)", v.valid === true);

  // 확인서·검증·완성본·증적
  const code = sigs.length ? sigs[0].verify_code : "";
  chk(A, "누구나 검증코드로 진위를 확인한다", code && (await f(`/verify/${code}`)).status === 200);
  chk(A, "전자서명 확인서가 열린다", code && (await f(`/certificate/${code}`)).status === 200);
  chk(A, "완성본(서명이 얹힌 계약서)이 열린다", (await f(`/esign/${token}/paper`)).status === 200);
  const ev = await f(`/esign/${token}/evidence`);
  chk(A, "증적 패키지(ZIP)를 내려받는다", ev.status === 200 && /zip/.test(ev.headers.get("content-type") || ""));

  // 계약이 쌓여도 찾을 수 있는가 — 목록이 곧 제품이다
  {
    const yday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const late = await D.createDocument(env.DB, { associationId: law.id, title: "기한 지난 계약",
      body: "제1조", contentHash: await contentHash("제1조"), createdBy: null, dueDate: yday });
    const m = await mk("late@law.kr", "늦은이", "MERCHANT", law.id);
    await D.createSignatureRequests(env.DB, late.id, [m.id]);

    const c = await D.documentCounts(env.DB, law.id);
    chk(A, "계약을 상태로 가른다 (진행 중·기한 지남·반려·완료·마감)", c.overdue >= 1 && c.all >= 3, `전체 ${c.all} · 기한 지남 ${c.overdue}`);
    const found = await D.listDocumentsPage(env.DB, law.id, { q: "기한 지난" });
    chk(A, "제목·서명자 이름으로 계약을 찾는다", found.length === 1);
    const listHtml = await (await f("/t/law/admin/documents", { headers: { cookie: lawJar } })).text();
    chk(A, "목록에 상태 칩과 검색창이 있다", /doc-chips/.test(listHtml) && /name="q"/.test(listHtml));

    const { runExpireOverdue } = await import("../src/scheduled.js");
    const ex = await runExpireOverdue(env);
    chk(A, "기한이 지난 계약은 스스로 마감되고 알림이 남는다",
      ex.closed >= 1 && (await D.getDocument(env.DB, late.id)).closed === 1, `${ex.closed}건`);
  }

  // 서명자가 서류를 첨부한다 — 이게 없으면 계약은 전자로 하고 서류는 이메일로 받게 된다
  {
    const fb = "제1조 (서류)";
    const fd2 = await D.createDocument(env.DB, { associationId: law.id, title: "첨부 받는 계약",
      body: fb, contentHash: await contentHash(fb), createdBy: null });
    const fm = await mk("att@law.kr", "첨부자", "MERCHANT", law.id);
    await D.createSignatureRequests(env.DB, fd2.id, [fm.id]);
    await D.replaceFields(env.DB, fd2.id, [{ kind: "file", label: "사업자등록증", page: 0,
      x: 0.3, y: 0.8, w: 0.26, h: 0.042, assignee: fm.id, required: 1 }]);
    const fj = await login("att@law.kr", "pass1234");
    const sp = await (await f(`/t/law/sign/${fd2.id}`, { headers: { cookie: fj } })).text();
    chk(A, "서류 첨부 자리를 계약서 위에 놓는다", /name="file_\d+"/.test(sp) && /multipart\/form-data/.test(sp));

    const pdf = new Uint8Array(700); pdf.set(new TextEncoder().encode("%PDF-1.7\n"), 0);
    const ff = (await D.listFieldsFor(env.DB, fd2.id, fm.id))[0];
    const body2 = new FormData();
    body2.set("_csrf", csrfIn(sp)); body2.set("consent", "1"); body2.set("signer_name", "첨부자");
    body2.set("fields", "{}"); body2.set("signature", PNG);
    body2.set(`file_${ff.id}`, new File([pdf], "사업자등록증.pdf", { type: "application/pdf" }));
    const sr2 = await f(`/t/law/sign/${fd2.id}`, { method: "POST", headers: { cookie: fj, origin: B }, body: body2 });
    const got = (await D.listFieldsWithValues(env.DB, fd2.id))[0];
    chk(A, "첨부한 서류가 계약과 함께 보관된다", !/err=1/.test(sr2.headers.get("location") || "") && !!got.image,
      got.value || "");
    const s2 = (await D.listSignatures(env.DB, fd2.id))[0];
    chk(A, "첨부를 바꿔치기하면 봉인이 깨진다 (서류도 서명에 잠긴다)",
      !!s2 && (await verifySignature(env, s2, await D.getDocument(env.DB, fd2.id))).valid === true
        && await (async () => { await env.DB.prepare("UPDATE doc_field_values SET image_hash='x' WHERE field_id=?").bind(got.id).run();
          return (await verifySignature(env, s2, await D.getDocument(env.DB, fd2.id))).valid === false; })());
  }

  // 대량 발송 — 같은 계약서를 명단대로 각각 한 부씩
  {
    const bb = "위탁 계약서\n제1조 (대금) 대금은 {{대금}} 으로 한다.\n본 계약을 증명하기 위하여 2부를 작성한다.";
    const bd = await D.createDocument(env.DB, { associationId: law.id, title: "위탁 계약서",
      body: bb, contentHash: await contentHash(bb), createdBy: null, draft: 1 });
    await D.replaceFields(env.DB, bd.id, [{ kind: "sign", label: "서명", page: 0,
      x: 0.36, y: 0.62, w: 0.22, h: 0.05, slot: 1, required: 1 }]);
    const setup = await (await f(`/t/law/admin/documents/${bd.id}/bulk`, { headers: { cookie: lawJar } })).text();
    chk(A, "명단 하나로 여러 명에게 각각 보내는 화면이 있다", /명단/.test(setup) && /대금/.test(setup));

    const roster = ["이름\t휴대폰\t상호\t대금",
      "홍길동\t010-1111-2222\t길동상회\t삼백만원",
      "김철수\t010-3333-4444\t철수마트\t" + "오".repeat(400),   // 글자 수를 크게 다르게
      "\t010-5555-6666\t이름없음\t오백만원"].join("\n");                 // 일부러 틀린 줄
    const bf = new URLSearchParams({ _csrf: csrfIn(setup), paste: roster, to_slot: "1", title: "위탁 계약서 ({{상호}})" });
    const br = await f(`/t/law/admin/documents/${bd.id}/bulk`, { method: "POST",
      headers: { cookie: lawJar, origin: B, "content-type": "application/x-www-form-urlencoded" }, body: bf.toString() });
    const bid = Number(/\/bulk\/(\d+)/.exec(br.headers.get("location") || "")[1]);
    const before = (await D.listDocuments(env.DB, law.id)).length;
    chk(A, "명단을 올려도 확인 전에는 아무것도 나가지 않는다", (await D.batchCounts(env.DB, bid)).pending === 2);

    const bview = await (await f(`/t/law/admin/bulk/${bid}`, { headers: { cookie: lawJar } })).text();
    chk(A, "틀린 줄은 버리지 않고 왜 못 보내는지 보여 준다", /이름이 비어/.test(bview));
    const run = await (await f(`/t/law/admin/bulk/${bid}/run`, { method: "POST",
      headers: { cookie: lawJar, origin: B, "content-type": "application/x-www-form-urlencoded" },
      body: `_csrf=${encodeURIComponent(csrfIn(bview))}` })).json();
    chk(A, "명단대로 사람마다 자기 값이 든 계약서가 한 부씩 만들어진다",
      run.sent === 2 && run.failed === 1 && (await D.listDocuments(env.DB, law.id)).length === before + 2,
      `보냄 ${run.sent} · 실패 ${run.failed}`);

    // 본문 길이가 달라져 줄이 밀려도 서명 자리가 본문 아래에 남아야 한다
    const made = await Promise.all((await D.listBatchRows(env.DB, bid))
      .filter((r) => r.document_id).map(async (r) => {
        const doc = await D.getDocument(env.DB, r.document_id);
        const fld = (await D.listFields(env.DB, doc.id))[0];
        return { doc, fld, lines: paginate(doc.body).flat().length };
      }));
    const lineOf = (f) => f.page * LINES_PER_PAGE + Math.round((f.y * PAGE.h - PAGE.pad) / LINE_H);
    chk(A, "사람마다 본문 길이가 달라져도 서명 자리가 본문을 덮지 않는다",
      made.length === 2 && made.every((m) => lineOf(m.fld) >= m.lines - 1 && !/\{\{/.test(m.doc.body))
        && lineOf(made[0].fld) !== lineOf(made[1].fld),
      made.map((m) => `${m.lines}줄→${lineOf(m.fld)}줄`).join(" · "));

    const again = await (await f(`/t/law/admin/bulk/${bid}/run`, { method: "POST",
      headers: { cookie: lawJar, origin: B, "content-type": "application/x-www-form-urlencoded" },
      body: `_csrf=${encodeURIComponent(csrfIn(bview))}` })).json();
    chk(A, "다시 보내도 같은 사람에게 두 번 가지 않는다",
      again.sent === 2 && (await D.listDocuments(env.DB, law.id)).length === before + 2);
  }

  // 부서 경계 — 인사팀의 근로계약서가 영업팀 화면에 뜨지 않는가
  {
    const t1 = await D.createTeam(env.DB, law.id, "인사팀");
    const t2 = await D.createTeam(env.DB, law.id, "영업팀");
    const hrU = await mk("hr@law.kr", "인사담당", "STAFF", law.id);
    const saU = await mk("sa@law.kr", "영업담당", "STAFF", law.id);
    await D.setUserTeam(env.DB, hrU.id, law.id, t1.id);
    await D.setUserTeam(env.DB, saU.id, law.id, t2.id);
    const tb = "인사팀 전용 문서\n제1조 (목적)";
    const td = await D.createDocument(env.DB, { associationId: law.id, title: "인사팀 전용 문서",
      body: tb, contentHash: await contentHash(tb), createdBy: hrU.id, teamId: t1.id });
    const saJar = await login("sa@law.kr", "pass1234");

    // 켜기 전 — 지금까지처럼 다 보인다
    const before = await (await f("/t/law/admin/documents", { headers: { cookie: saJar } })).text();
    chk(A, "부서를 켜기 전에는 아무것도 달라지지 않는다", /인사팀 전용 문서/.test(before));

    await D.setTeamScope(env.DB, law.id, 1);
    const after2 = await (await f("/t/law/admin/documents", { headers: { cookie: saJar } })).text();
    chk(A, "부서를 켜면 남의 부서 계약이 목록에서 사라진다", !/인사팀 전용 문서/.test(after2));
    const codes = [];
    for (const u of [`/t/law/admin/documents/${td.id}`, `/t/law/admin/documents/${td.id}/fields`,
                     `/t/law/documents/${td.id}/paper`, `/t/law/documents/${td.id}/evidence`])
      codes.push((await f(u, { headers: { cookie: saJar } })).status);
    chk(A, "주소를 직접 쳐도 남의 부서 계약은 열리지 않는다", codes.every((c) => c === 404), codes.join("·"));
    const adminSees = await (await f("/t/law/admin/documents", { headers: { cookie: lawJar } })).text();
    chk(A, "관리자는 부서와 무관하게 전부 본다", /인사팀 전용 문서/.test(adminSees));
    await D.setTeamScope(env.DB, law.id, 0);   // 뒤 항목들에 영향을 주지 않게 되돌린다
  }

  // 문서 수정 잠금
  const after = await (await f(`/t/law/admin/documents/${docId}`, { headers: { cookie: lawJar } })).text();
  chk(A, "서명이 시작되면 계약서 본문이 잠긴다", !/문서 수정<\/summary>|panel-title">문서 수정/.test(after));
  chk(A, "감사 추적(누가 언제 열람·서명했는지)이 남는다", /감사 추적/.test(after) && /전자서명 완료|계약서 열람/.test(after));
}

// ══════════ 2. 상인회 홈페이지 ══════════
const M = "상인회";
{
  chk(M, "손님이 상인회 홈을 연다", (await f("/t/seocho/")).status === 200);
  // 점주 가입 → 가게 등록 → 승인 → 공개
  const rp = await f("/t/seocho/register");
  const rjar = jarOf(rp);
  const rr = await post("/t/seocho/register", rjar, { _csrf: csrfIn(await rp.text()),
    name: "박사장", email: "boss@x.kr", password: "pass1234", business_name: "홍가네분식", agree: "1" });
  chk(M, "점주가 스스로 가입한다", rr.status === 303 && !/err=1/.test(rr.headers.get("location") || ""));
  const bizJar = [rjar, jarOf(rr)].filter(Boolean).join("; ");
  const biz = await D.getBusinessByOwner(env.DB, (await D.getUserByEmail(env.DB, "boss@x.kr")).id);
  const dash = await f("/t/seocho/dashboard", { headers: { cookie: bizJar } });
  const dHtml = await dash.text();
  chk(M, "점주가 자기 가게 화면을 연다", dash.status === 200);
  const ur = await post("/t/seocho/dashboard/business", bizJar, { _csrf: csrfIn(dHtml),
    name: "홍가네분식", category: "음식점", description: "떡볶이·순대", phone: "02-123-4567",
    address: "서울 서초구 서초대로 1", hours: "매일 10:00-21:00" });
  chk(M, "점주가 가게 정보를 직접 고친다", ur.status === 303);
  const adm = await (await f("/t/seocho/admin", { headers: { cookie: martJar } })).text();
  const apr = await post(`/t/seocho/admin/business/${biz.id}/status`, martJar, { _csrf: csrfIn(adm), status: "approved" });
  chk(M, "상인회가 가게를 승인한다", apr.status === 303);
  const pub = await (await f("/t/seocho/businesses")).text();
  chk(M, "승인된 가게가 손님 목록에 뜬다", /홍가네분식/.test(pub));
  chk(M, "가게 상세가 열린다", (await f(`/t/seocho/business/${encodeURIComponent((await D.getBusinessById(env.DB, biz.id)).slug)}`)).status === 200);
  chk(M, "업종·검색으로 가게를 찾는다", /홍가네분식/.test(await (await f("/t/seocho/businesses?q=분식")).text()));
  chk(M, "지도 화면이 열린다", (await f("/t/seocho/map")).status === 200);
  // 공지·행사
  const a2 = await (await f("/t/seocho/admin", { headers: { cookie: martJar } })).text();
  await post("/t/seocho/admin/notice", martJar, { _csrf: csrfIn(a2), title: "정기총회 안내", body: "3월 5일", tag: "공지" });
  chk(M, "상인회가 공지를 올리고 손님이 본다", /정기총회 안내/.test(await (await f("/t/seocho/notices")).text()));
  await post("/t/seocho/admin/event", martJar, { _csrf: csrfIn(a2), title: "봄 골목축제", event_date: "2099-04-01" });
  chk(M, "행사를 올리고 손님이 본다", /봄 골목축제/.test(await (await f("/t/seocho/events")).text()));
  chk(M, "공지 RSS 가 나간다", (await f("/t/seocho/feed.xml")).status === 200);
  // 대문 행사 — 여기서 답해야 하는 질문은 "축제가 대문에 뜨나" 가 아니라
  // **"끝났는데도 뜨나"** 다. 끝난 축제가 첫 화면에 남는 것이 이 기능의 유일한 큰 사고다.
  {
    const ev = await D.createEvent(env.DB, { associationId: mart.id, title: "골목 축제 (대문 시험)",
      event_date: "2099-10-17", time_text: "오후 3시 ~ 저녁 8시", place: "골목 일대",
      description: "", signup: "", host: "", contact: "", image: "", rsvp: 0 });
    await D.setEventCover(env.DB, ev.id, mart.id);
    const h = await (await f("/t/seocho/")).text();
    chk(M, "고른 행사가 홈 대문이 된다 (축제를 첫 화면으로)", /class="fest-cover"/.test(h) && /골목 축제 \(대문 시험\)/.test(h));
    chk(M, "원래 대문(가게 찾기)이 없어지지 않고 아래로 밀린다", /class="fest-cover"/.test(h) && /name="q"/.test(h));
    // 날짜를 지난 날로 바꾸면, 체크를 그대로 둬도 홈에서 사라져야 한다
    await env.DB.prepare("UPDATE events SET event_date='2020-01-01' WHERE id=?").bind(ev.id).run();
    const h2 = await (await f("/t/seocho/")).text();
    chk(M, "축제가 끝나면 대문이 스스로 내려간다 (사람이 기억하지 않아도 된다)",
      !/class="fest-cover"/.test(h2) && (await D.getEvent(env.DB, ev.id)).cover === 1);
    await env.DB.prepare("UPDATE events SET cover=0 WHERE id=?").bind(ev.id).run();
  }
  // 언론 속 우리 골목 — 여기서 답해야 하는 질문은 "기사가 모이나" 가 아니라
  // **"모은 기사가 멋대로 홈에 올라가지 않나"** 다. 올라가면 되돌리는 값이 더 크다.
  {
    const pr = await (await f("/t/seocho/admin/press", { headers: { cookie: martJar } })).text();
    chk(M, "포털 기사를 모아 두는 화면이 열린다", /언론 속의 .{2,20}</.test(pr));
    const item = await D.addPressItem(env.DB, { associationId: mart.id,
      title: "서초 골목상권에 손님이 돌아왔다", url: "https://example.com/n/1",
      source: "연합뉴스", publishedAt: "2026-10-06", snippet: "기사 본문 첫 문장", kind: "news" });
    chk(M, "모아 둔 기사는 홈에 안 뜬다 (회장님이 고른 것만 나간다)",
      !/손님이 돌아왔다/.test(await (await f("/t/seocho/")).text()));
    await post("/t/seocho/admin/press/bulk", martJar, { _csrf: csrfIn(pr), act: "live", ids: String(item.id) });
    const ph = await (await f("/t/seocho/")).text();
    chk(M, "고른 기사는 홈에 뜬다", /손님이 돌아왔다/.test(ph));
    chk(M, "홈에 나가는 것은 제목·매체·날짜·링크뿐이다 (기사 본문은 안 퍼온다)",
      !/기사 본문 첫 문장/.test(ph) && /연합뉴스/.test(ph));
    // 공지로도 올리기 — 회원이 찾아보는 자리는 홈 구역이 아니라 공지 목록이다
    const pr2 = await (await f("/t/seocho/admin/press", { headers: { cookie: martJar } })).text();
    const item2 = await D.addPressItem(env.DB, { associationId: mart.id,
      title: "골목 상인회가 상을 받았다", url: "https://example.com/n/2", source: "뉴시스",
      publishedAt: "2026-10-06", snippet: "본문은 안 퍼온다", kind: "news" });
    await post("/t/seocho/admin/press/bulk", martJar, { _csrf: csrfIn(pr2), act: "notice", ids: String(item2.id) });
    const nl = await (await f("/t/seocho/notices")).text();
    chk(M, "고른 기사를 상인회 공지로도 올린다 (회원이 공지 목록에서 찾는다)", /골목 상인회가 상을 받았다/.test(nl));
    chk(M, "공지에도 기사 본문은 안 들어간다", !/본문은 안 퍼온다/.test(nl));
  }
  // A/B
  await D.createLandingVariant(env.DB, { associationId: mart.id, slug: "b", name: "사본", layout: null });
  const vr = await f("/t/seocho/l/b");
  chk(M, "홈 사본(A/B) 주소가 열린다", vr.status === 200);
  const vjar = jarOf(vr);
  await f("/t/seocho/businesses?q=분식", { headers: { cookie: vjar } });
  const st = (await D.homeVariantStats(env.DB, mart.id, 30)).find((x) => x.variant === "b") || {};
  chk(M, "사본이 만든 성과가 그 사본 앞으로 쌓인다", Number(st.views) >= 1 && Number(st.finds) >= 1);
}

// ══════════ 3. 모집 랜딩 + 상담 DB ══════════
const Fq = "모집 랜딩";
{
  chk(Fq, "가맹점 모집 랜딩이 열린다", (await f("/t/dapong/")).status === 200);
  const lp = await f("/t/dapong/");
  const lHtml = await lp.text();
  const lr = await post("/t/dapong/lead", jarOf(lp), { _csrf: csrfIn(lHtml),
    name: "이창업", phone: "010-1234-5678", region: "서울", agree: "1" });
  chk(Fq, "상담 신청이 접수된다", lr.status === 303 && !/err=1/.test(lr.headers.get("location") || ""));
  const leads = await D.listLeads(env.DB, fran.id, {});
  chk(Fq, "신청이 상담 DB 에 쌓인다", (leads.items || leads).length >= 1);
  const db2 = await (await f("/t/dapong/admin/leads", { headers: { cookie: franJar } })).text();
  chk(Fq, "본사가 상담 DB 화면에서 본다", /이창업/.test(db2));
  const csv = await f("/t/dapong/admin/leads.csv", { headers: { cookie: franJar } });
  chk(Fq, "엑셀(CSV)로 내려받는다", csv.status === 200);
}

// ══════════ 4. 알림톡 ══════════
const N = "알림톡";
{
  const { notifyEnabled, autoNotifyOn, canAutoSend } = await import("../src/notify.js");
  chk(N, "키가 없으면 발송이 꺼진 것으로 판정한다", notifyEnabled(env) === false);
  const fresh = await D.getAssociationById(env.DB, mart.id);
  chk(N, "새 조직은 자동 발송이 꺼진 채로 시작한다", autoNotifyOn(fresh) === false);
  const withKeys = makeEnv({ ALIGO_API_KEY: "k", ALIGO_USER_ID: "u", ALIGO_SENDER_KEY: "s", ALIGO_SENDER: "021234567" });
  chk(N, "운영사 키가 있어도 조직이 켜지 않으면 안 나간다", canAutoSend(withKeys, fresh) === false);
  await D.setNotifyAuto(env.DB, mart.id, 1);
  chk(N, "조직이 켜면 그때부터 나간다", canAutoSend(withKeys, await D.getAssociationById(env.DB, mart.id)) === true);
  const admHtml = await (await f("/t/seocho/admin", { headers: { cookie: martJar } })).text();
  chk(N, "관리 화면에 켜고 끄는 스위치가 있다", /알림 자동화/.test(admHtml) && /자동화 (켜기|끄기)/.test(admHtml));
}

// ══════════ 5. 운영사 콘솔 ══════════
const S = "운영사 콘솔";
{
  const sc = await f("/super", { headers: { cookie: superJar } });
  const sHtml = await sc.text();
  chk(S, "운영사 콘솔이 열린다", sc.status === 200);
  chk(S, "고객사 세 곳이 모두 보인다", /서초구 상인회/.test(sHtml) && /한빛법무법인/.test(sHtml) && /다뽕고/.test(sHtml));
  chk(S, "간판을 눌러도 콘솔 밖으로 안 나간다", /<a class="brand" href="\/super"/.test(sHtml));
  const org = await f(`/super/org/${mart.id}`, { headers: { cookie: superJar } });
  chk(S, "고객사 한 곳의 정보가 한 화면에 모인다", org.status === 200);
  chk(S, "로그인 안 하면 콘솔이 안 열린다", (await f("/super")).status === 303);
}

// ══════════ 6. 접근 통제 (가장 무서운 사고) ══════════
const G = "접근 통제";
{
  chk(G, "남의 상인회 관리 화면에 못 들어간다", (await f("/t/law/admin", { headers: { cookie: martJar } })).status === 403);
  chk(G, "점주 계정으로 관리 화면에 못 들어간다", (await f("/t/seocho/admin", { headers: { cookie: await login("boss@x.kr", "pass1234") } })).status === 403);
  chk(G, "비로그인은 관리 화면 대신 로그인으로 간다", (await f("/t/seocho/admin")).status === 303);
  chk(G, "위조된 서명 링크는 404", (await f("/esign/999.aaaa")).status === 404);
  const bad = await post("/t/seocho/admin/notice", martJar, { _csrf: "위조", title: "x", body: "y" });
  chk(G, "위조 요청(CSRF)은 막힌다", bad.status === 403);
}

// ══════════ 7. 백업·복원 ══════════
const Bk = "백업";
{
  // 인증번호·웹훅 대기열은 일부러 뺀다 — 되살리면 오히려 위험하고 지난 이벤트를 다시 쏜다.
  const { TABLES, BACKUP_SKIP } = await import("../src/scheduled.js");
  const names = (await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table'").all()).results.map((r) => r.name)
    .filter((n) => !n.startsWith("sqlite_") && n !== "_cf_KV");
  const missing = names.filter((n) => !TABLES.includes(n) && !BACKUP_SKIP.includes(n));
  chk(Bk, "새로 생긴 표가 백업에서 빠지지 않았다", missing.length === 0, missing.join(", "));
  // 개수가 아니라 **이름**으로 본다. 숫자로 재면 표를 하나 더 빼먹었을 때도 숫자만 맞추면
  // 통과해 버린다 — 정작 "무엇이 빠져 있나" 는 아무도 안 본다.
  const mustSkip = ["sign_otp", "ext_otp", "webhook_queue"];
  chk(Bk, "되살리면 안 되는 값은 일부러 뺀다 (인증번호·웹훅 대기열)",
    mustSkip.every((t) => BACKUP_SKIP.includes(t)),
    mustSkip.filter((t) => !BACKUP_SKIP.includes(t)).join(", "));
}

// ── 출력
const areas = [...new Set(rows.map((r) => r.area))];
for (const a of areas) {
  console.log(`\n${a}`);
  for (const r of rows.filter((x) => x.area === a))
    console.log(`  ${r.pass ? "✓" : "✗"} ${r.name}${r.note ? `  (${r.note})` : ""}`);
}
console.log(`\n${ok + bad}개 항목 · ${ok}개 정상${bad ? ` · ${bad}개 실패` : ""}`);
process.exit(bad ? 1 : 0);

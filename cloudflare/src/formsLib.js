// 계약서 양식 라이브러리 — ur-team.com/forms/ 의 양식 477종을 전자계약 서식으로 바꾼 것.
//
// 왜 코드에 넣지 않고 정적 파일인가: 본문을 다 합치면 3MB 가 넘는다. 워커 코드에 넣으면 배포 크기 한도에
// 걸리고, 쓰지도 않는 양식 477개를 요청마다 메모리에 올리게 된다. 그래서 public/js/esign-forms/ 에
// 목록(index.json) 1개 + 양식마다 파일 1개로 두고, 고른 것만 그때 읽는다(같은 워커 안의 ASSETS 라 네트워크를 타지 않는다).
//
// 아이디: 'f-' + 양식 이름의 SHA-1 앞 10자리. 이름이 같으면 아이디도 같아서, 다시 변환해도 ur-team.com 의 링크가 그대로 맞는다.
// 원본: 구글 드라이브 '01_계약서 양식' → LibreOffice 로 글자를 뽑고 OO · 빈칸을 {{변수}} 로, 서명란을 전자서명 자리로 바꿨다.
//      자동 변환이라 빈칸 이름이 '빈칸 2' 처럼 어색한 양식이 있다 — 작성 화면에서 본문을 고칠 수 있다.

import { isLibId, partyRows } from "./templates.js";

const DIR = "/js/esign-forms/";
let indexCache = null;

async function readAsset(env, origin, path) {
  if (!env || !env.ASSETS) return null;
  try {
    const r = await env.ASSETS.fetch(new Request(new URL(DIR + path, origin || "https://assets.invalid").toString()));
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

// 목록: [{ id, title, category, summary, parties }]
export async function libIndex(env, origin) {
  if (indexCache) return indexCache;
  const j = await readAsset(env, origin, "index.json");
  indexCache = j && Array.isArray(j.items) ? j.items : [];
  return indexCache;
}

// 양식 하나 → 내장 서식과 같은 모양 { id, title, summary, ordered, body, parties, fields }
export async function libById(env, origin, id) {
  if (!isLibId(id)) return null;
  const t = await readAsset(env, origin, id + ".json");
  if (!t || t.id !== id || !t.body) return null;
  const parties = Array.isArray(t.parties) && t.parties.length ? t.parties.slice(0, 4).map(String) : ["갑", "을"];
  return { id, title: String(t.title || "계약서"), summary: String(t.summary || ""), ordered: 0, category: String(t.category || ""),
    body: String(t.body), parties, fields: partyRows(parties) };
}

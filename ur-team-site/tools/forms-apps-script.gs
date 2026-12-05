// 유어팀 계약서 양식 다리 — ur-team.com/forms/ 가 이 스크립트를 거쳐 구글 드라이브의 양식 목록과 파일을 받아 갑니다.
//
// 왜 이렇게 하나: 드라이브 파일을 '링크 공개'로 바꾸거나 한 폴더로 옮기지 않아도 됩니다.
//   이 스크립트는 드라이브 주인(유어팀 계정)의 권한으로 돌지만 '양식 목록에 있는 파일'만 내보냅니다 —
//   다른 드라이브 파일은 ID 를 알아도 받을 수 없습니다. (양식은 어차피 공개용이라 따로 열쇠를 두지 않습니다.
//   스크립트 속성에 TOKEN 을 넣으면 그 열쇠가 있는 요청에만 답합니다 — 홈페이지에는 FORMS_TOKEN 으로 같은 값을 넣습니다.)
//
// 어떤 폴더를 양식으로 보나:
//   '01_계약서 양식' 처럼 이름에 '계약서' 가 든 맨 위 폴더(또는 스크립트 속성 FOLDER_ID 로 정한 폴더) 안쪽의 폴더 중,
//   안에 '1.hwp', '2.doc' 처럼 숫자 이름의 문서 파일만 들어 있는 폴더 = 양식 하나. 폴더 이름이 양식 이름입니다.
//   (사업 자료 폴더처럼 다른 이름의 파일이 섞인 폴더는 빠집니다.)
//
// 설치 방법은 ur-team-site/README.md 의 '계약서 양식 연결하기' 에 있습니다.

const FILE_RE = /^\d+\.(hwp|hwpx|doc|docx|pdf|xls|xlsx)$/i;
const INDEX_NAME = "urteam-forms-index.json";

// 처음 한 번 편집기에서 실행: 목록을 만들고, 매일 새벽 4시에 목록을 다시 만들게 예약합니다.
function setup() {
  Logger.log("이 스크립트를 실행한 계정: " + Session.getEffectiveUser().getEmail() + "  (계약서가 있는 urteam.corp@gmail.com 이어야 합니다)");
  const n = rebuildIndex();
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === "rebuildIndex").forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger("rebuildIndex").timeBased().everyDays(1).atHour(4).create();
  Logger.log("양식 " + n + "개를 찾았습니다.");
  Logger.log("이제 오른쪽 위 '배포 → 새 배포 → 웹 앱(액세스: 모든 사용자)' 을 하고 웹 앱 URL 을 알려 주세요.");
}

// 드라이브를 훑어 양식 목록을 만들어 둡니다(드라이브에 같은 이름의 JSON 파일로 저장). 돌려주는 값: 양식 수.
// 어디를 보나: 스크립트 속성 FOLDER_ID 가 있으면 그 폴더, 없으면 내 드라이브 맨 위에서 이름에 '계약서' 가 든 폴더
// (예: 01_계약서 양식), 그것도 없으면 내 드라이브 전체. 고른 폴더 안쪽의 하위 폴더까지 모두 살펴봅니다.
function rebuildIndex() {
  const rootId = DriveApp.getRootFolder().getId(); // 드라이브 권한을 받게 하는 줄이기도 함 — 지우지 마세요
  const props = PropertiesService.getScriptProperties();
  let folders = [], files = [];
  try {
    folders = list_("mimeType = 'application/vnd.google-apps.folder' and trashed = false", "id,name,parents");
    files = list_("mimeType != 'application/vnd.google-apps.folder' and trashed = false", "id,name,parents,size");
  } catch (e) { Logger.log("드라이브 목록 조회 실패(대신 느린 방법으로 찾습니다): " + e); folders = []; files = []; }
  let base = props.getProperty("FOLDER_ID") || "";
  if (!base) { const f = folders.find((x) => (x.parents || []).includes(rootId) && x.name.includes("계약서")); base = f ? f.id : rootId; }
  const under = {}; under[base] = true; // base 안쪽 폴더 모두
  for (let changed = true; changed;) { changed = false; folders.forEach((f) => { if (!under[f.id] && (f.parents || []).some((p) => under[p])) { under[f.id] = true; changed = true; } }); }
  const byId = {};
  folders.forEach((f) => { if (under[f.id] && f.id !== base) byId[f.id] = { name: f.name, files: [], other: false }; });
  Logger.log("살펴볼 곳: " + (base === rootId ? "내 드라이브 전체" : (folders.find((f) => f.id === base) || {}).name) + " · 그 안 폴더 " + Object.keys(byId).length + "개 · 드라이브 파일 " + files.length + "개");
  files.forEach((f) => {
    (f.parents || []).forEach((p) => {
      const g = byId[p]; if (!g) return;
      if (FILE_RE.test(f.name)) g.files.push({ id: f.id, ext: f.name.split(".").pop().toLowerCase(), size: Number(f.size) || 0 });
      else { g.other = true; g.otherName = f.name; }
    });
  });
  let groups = Object.keys(byId).map((k) => byId[k]);
  if (!groups.some((g) => g.files.length && !g.other)) groups = slowScan_(base === rootId ? DriveApp.getRootFolder() : DriveApp.getFolderById(base));
  const mixed = groups.filter((g) => g.files.length && g.other);
  if (mixed.length) Logger.log("다른 파일이 섞여 빠진 폴더 " + mixed.length + "개 (예: " + mixed.slice(0, 3).map((g) => g.name + " ← " + g.otherName).join(", ") + ")");
  const items = groups.filter((g) => g.files.length && !g.other)
    .map((g) => ({ name: g.name, files: g.files.sort((a, b) => a.ext.localeCompare(b.ext)) }))
    .sort((a, b) => a.name.localeCompare(b.name, "ko"));
  const json = JSON.stringify({ updated: new Date().toISOString(), items: items });
  let file = null;
  const id = props.getProperty("INDEX_FILE");
  if (id) { try { file = DriveApp.getFileById(id); file.setContent(json); } catch (e) { file = null; } }
  if (!file) { file = DriveApp.createFile(INDEX_NAME, json, MimeType.PLAIN_TEXT); props.setProperty("INDEX_FILE", file.getId()); }
  return items.length;
}

// 빠른 방법(드라이브 목록 조회)으로 못 찾았을 때: 폴더를 하나씩 열어 본다(하위 폴더까지). 폴더가 많으면 1~3분 걸린다.
function slowScan_(start) {
  const out = [], stack = [start];
  let n = 0;
  while (stack.length) {
    const it = stack.pop().getFolders();
    while (it.hasNext()) {
      const f = it.next(), g = { name: f.getName(), files: [], other: false }, fi = f.getFiles();
      n++; stack.push(f);
      while (fi.hasNext()) {
        const x = fi.next(), nm = x.getName();
        if (FILE_RE.test(nm)) g.files.push({ id: x.getId(), ext: nm.split(".").pop().toLowerCase(), size: x.getSize() || 0 });
        else { g.other = true; g.otherName = nm; }
      }
      out.push(g);
    }
  }
  Logger.log("느린 방법 — 폴더 " + n + "개를 하나씩 열어 봤습니다.");
  return out;
}

// 홈페이지 서버가 부르는 곳. ?action=index | ?action=file&id=… (TOKEN 을 정해 두었으면 &token=… 도 맞아야 답합니다)
function doGet(e) {
  const p = (e && e.parameter) || {};
  const token = PropertiesService.getScriptProperties().getProperty("TOKEN");
  if (token && p.token !== token) return out_({ error: "token" });
  if (p.action === "index") return out_(readIndex_());
  if (p.action === "file") {
    const idx = readIndex_();
    const ok = (idx.items || []).some((it) => it.files.some((f) => f.id === p.id));
    if (!ok) return out_({ error: "notfound" });
    const b = DriveApp.getFileById(p.id).getBlob();
    return out_({ mime: b.getContentType(), data: Utilities.base64Encode(b.getBytes()) });
  }
  return out_({ error: "action" });
}

function readIndex_() {
  const id = PropertiesService.getScriptProperties().getProperty("INDEX_FILE");
  if (!id) { rebuildIndex(); return readIndex_(); }
  return JSON.parse(DriveApp.getFileById(id).getBlob().getDataAsString());
}

function list_(q, fields) {
  const out = [];
  let pageToken = "";
  do {
    const qs = { q: q, fields: "nextPageToken,files(" + fields + ")", pageSize: "1000" };
    if (pageToken) qs.pageToken = pageToken;
    const url = "https://www.googleapis.com/drive/v3/files?" + Object.keys(qs).map((k) => k + "=" + encodeURIComponent(qs[k])).join("&");
    const r = JSON.parse(UrlFetchApp.fetch(url, { headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() } }).getContentText());
    (r.files || []).forEach((f) => out.push(f));
    pageToken = r.nextPageToken || "";
  } while (pageToken);
  return out;
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}

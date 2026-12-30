// 구글 · 메타 계정을 고객에게 보일 때 쓰는 이름. 콘솔 이름은 우리끼리 알아보려고 붙인 것이라 따로 둔다.
// 고객 화면 · 월간 결산 · 메일 · 카톡 문구가 모두 이 이름을 쓴다 (util.clientName)
import * as D from "./db.js";
const KEY = "ads_pub_names";      // {"g구글번호" | "m메타번호": 이름}
const pubMap = async (db) => {
  try { const v = JSON.parse((await D.getSetting(db, KEY)) || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; }
};
const put = (map, k, col, a) => (a ? { ...a, pub_name: String(map[k + a[col]] || "") } : a);
export const withPub = async (db, k, col, row) => { const [a, map] = await Promise.all([row, pubMap(db)]); return put(map, k, col, a); };
export const withPubs = async (db, k, col, rows) => { const [l, map] = await Promise.all([rows, pubMap(db)]); return l.map((a) => put(map, k, col, a)); };
export async function setPubName(db, key, name) {
  const map = await pubMap(db), v = String(name || "").replace(/\s+/g, " ").trim().slice(0, 40);
  if (v) map[key] = v; else delete map[key];
  await D.setSetting(db, KEY, JSON.stringify(map));
  return v;
}

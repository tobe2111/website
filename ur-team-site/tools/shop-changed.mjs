// 쇼핑몰에서 '실제로 내용이 바뀐' 페이지만 고른다 (shop-indexnow.yml 이 네이버 · 빙에 알릴 때 쓴다).
//   node tools/shop-changed.mjs <예전 dist> <새 dist>   → 바뀐 주소를 한 줄에 하나씩
//   예전 dist 가 없으면 검색에 나오는 쇼핑몰 주소 전부. 글 · 제목 · 설명 · 사진 · 구조화 데이터만 견주고 파일 번호(?v=)는 무시한다.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const SHOP = "https://shop.ur-team.com";
export function essence(html) {
  const h = html.replace(/\?v=[\w-]+/g, ""), one = (re) => (h.match(re) || ["", ""])[1];
  const main = one(/<main[^>]*>([\s\S]*)<\/main>/).replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/g, "");
  const pics = [...main.matchAll(/<(?:img|video|source)\b[^>]*?\ssrc="([^"]+)"/g)].map((m) => m[1]);
  return [one(/<title>([\s\S]*?)<\/title>/), one(/name="description" content="([^"]*)"/), one(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/),
    main.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim(), pics.join(" ")].join("\n");
}
export function changed(oldDist, newDist) {
  const xml = readFileSync(join(newDist, "shop", "sitemap.xml"), "utf8"), urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  return urls.filter((u) => {
    const f = join("shop", u.slice(SHOP.length), "index.html"), a = join(oldDist || "", f);
    return !oldDist || !existsSync(a) || essence(readFileSync(a, "utf8")) !== essence(readFileSync(join(newDist, f), "utf8"));
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [o, n] = process.argv.slice(2); console.log(changed(o && existsSync(o) ? o : "", n).join("\n"));
}

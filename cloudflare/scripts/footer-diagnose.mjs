// 하단에서 사업자번호를 못 찾은 곳이 '왜' 못 찾았는지 — 신호만 센다(업체 이름 · 연락처 · 번호는 찍지 않는다).
// 사용: node cloudflare/scripts/footer-diagnose.mjs urls.txt
import { readFileSync } from "node:fs";
import { parseFooter, nextPageFor, validBizNo, fetchFooter } from "../src/powerlink.js";

const urls = readFileSync(process.argv[2], "utf8").split(/\s+/).filter(Boolean);
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const tally = {};
const bump = (k) => (tally[k] = (tally[k] || 0) + 1);
const text = (h) => h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const cands = (s) => [...new Set((s.match(/(?<!\d)\d{3}\s*[-.]?\s*\d{2}\s*[-.]?\s*\d{5}(?!\d)/g) || []).map((x) => x.replace(/\D/g, "")))].filter((n) => validBizNo(n));
const PLAT = { cafe24: /cafe24/i, imweb: /imweb/i, godomall: /godo(mall)?/i, makeshop: /makeshop/i, sixshop: /sixshop/i, wix: /wix\.com|wixstatic/i,
  wordpress: /wp-content/i, nextjs: /__NEXT_DATA__|_next\/static/i, nuxt: /__NUXT__/i, spa_root: /<div id=["'](root|app)["']>\s*<\/div>/i, gnuboard: /gnuboard|g5_/i, modoo: /modoo/i, naverblog: /blog\.naver/i };
for (const raw of urls) {
  let host = "?"; try { host = new URL(raw).hostname; } catch {}
  const sig = [];
  try {
    const res = await fetch(raw, { signal: AbortSignal.timeout(12000), headers: { "user-agent": UA, "accept-language": "ko-KR" } });
    const html = await res.text();
    const t = text(html);
    sig.push(`http${res.status}`, `kb${Math.round(html.length / 1024)}`, `text${Math.round(t.length / 100) * 100}`);
    if (new URL(res.url).hostname !== host) sig.push("redirected");
    for (const [k, re] of Object.entries(PLAT)) if (re.test(html)) sig.push(k);
    if (/사업자/.test(t)) sig.push("word_in_text"); else if (/사업자/.test(html)) sig.push("word_in_script_only");
    const ct = cands(t), ch = cands(html);
    if (ct.length) sig.push(`valid_no_in_text:${ct.length}`); else if (ch.length) {
      sig.push(`valid_no_in_html_only:${ch.length}`);
      // 번호 앞 40자 — 숫자는 # 으로 가려 이름표만 본다
      for (const n of ch.slice(0, 2)) { const re = new RegExp(n.slice(0, 3) + "\\D?" + n.slice(3, 5) + "\\D?" + n.slice(5)); const m = re.exec(html);
        if (m) sig.push("ctx=" + JSON.stringify(html.slice(Math.max(0, m.index - 40), m.index).replace(/\d/g, "#").replace(/\s+/g, " "))); }
    }
    if (/<img[^>]+(alt|src)=["'][^"']*(사업자|footer|foot|copyright|info)[^"']*["']/i.test(html)) sig.push("footer_image");
    if (/<(frame|iframe)\b/i.test(html)) sig.push("frame");
    const nx = nextPageFor(html, res.url);
    if (nx) sig.push("has_next_page");
    const p = parseFooter(html, res.url);
    if (p.biz_no) sig.push("PARSE_OK_NOW");
    const ff = await fetchFooter(raw).catch(() => ({ error: "x" }));
    sig.push(ff.info && ff.info.biz_no ? "FETCHFOOTER_OK_NOW" : `fetchfooter:${ff.error ? ff.error.slice(0, 20) : "none"}`);
  } catch (e) { sig.push("fetch_fail:" + String(e && e.message || e).slice(0, 30)); }
  for (const s of sig) bump(s.replace(/:\d+$/, "").replace(/^(kb|text)\d+$/, "$1"));
  console.log(host.padEnd(36), sig.join(" "));
}
console.log("\n== 합계 ==");
for (const [k, v] of Object.entries(tally).sort((a, b) => b[1] - a[1])) console.log(String(v).padStart(4), k);

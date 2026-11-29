// 견적서 만들기 — 내용 파일(JSON) 하나로 견적서 HTML 과 PDF 를 같이 만든다.
//
//   node cloudflare/scripts/quote-pdf.mjs 내용.json [저장할 폴더]
//
// 내용 파일 모양은 cloudflare/scripts/quote/sample.json 을 복사해서 고친다.
//   - 품목만 나열하는 견적: sections 에 품목을 넣으면 공급가액·부가세·합계가 자동으로 붙는다.
//   - 옵션 비교 견적: 품목마다 code(C1, H3 …)를 붙이고 combos 에 {picks: {C2: 1, H3: 6}} 로 조합을 적는다.
//     sets(세트 수)를 곱해 조합 금액이 나온다. 단가를 null 로 두면 "별도 안내" 로 찍힌다.
//
// ⚠️ 고객 이름·단가가 들어간 내용 파일과 만든 견적서는 이 저장소(공개)에 넣지 않는다.
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { renderQuote } from "./quote/template.mjs";

const [, , src, outDirArg] = process.argv;
if (!src) { console.error("사용법: node cloudflare/scripts/quote-pdf.mjs 내용.json [저장할 폴더]"); process.exit(1); }
const data = JSON.parse(fs.readFileSync(src, "utf8"));
const outDir = path.resolve(outDirArg || path.dirname(src));
const base = path.join(outDir, `견적서_${data.no}_${String(data.to.company).replace(/[\\/:*?"<>|\s]+/g, "")}`);
fs.writeFileSync(base + ".html", renderQuote(data));

const pwRoot = execSync("npm root -g").toString().trim();
const { chromium } = await import(path.join(pwRoot, "playwright/index.mjs"));
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" }).catch(() => chromium.launch());
const page = await browser.newPage();
await page.goto("file://" + base + ".html", { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
await page.pdf({ path: base + ".pdf", format: "A4", printBackground: true, preferCSSPageSize: true });
if (process.env.SHOT) {
  await page.setViewportSize({ width: 900, height: 1200 });
  await page.screenshot({ path: process.env.SHOT, fullPage: true });
}
await browser.close();
console.log(base + ".html");
console.log(base + ".pdf");

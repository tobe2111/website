// 3D 도구 오류 검사: 깨진 파일 · 이상한 값 · 화면이 접힌 채 밀기를 모든 3D 도구에 실제 브라우저로 해 보고, 손님 화면에 오류가 나면 실패로 알린다.
// 새 도구 페이지를 만들면 저절로 대상에 들어간다(dist 에서 p3-*.js 를 쓰는 페이지를 찾는다). 접수 · 견적 서버(/api)는 가짜로 답해 실제 문의가 가지 않는다.
// 실행: node build.mjs 뒤에  NODE_PATH=$(npm root -g) node tools/tool-errors.mjs [--shard 1/4] [--only /3d-viewer/] [--dist 폴더]
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, extname, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { cpus } from "node:os";
const arg = (n) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : ""; };
const DIST = arg("dist") || fileURLToPath(new URL("../dist", import.meta.url)), [SH, OF] = (arg("shard") || "1/1").split("/").map(Number), ONLY = arg("only");
const req = createRequire(import.meta.url), pw = (() => { for (const n of ["playwright", "playwright-core"]) try { return req(n); } catch (e) {} throw new Error("playwright 가 없습니다 (NODE_PATH 확인)"); })();

// ── 손님이 올릴 법한 깨진 파일들 ──
const stl = (v) => { const n = v.length / 9, b = Buffer.alloc(84 + 50 * n); b.writeUInt32LE(n, 80); for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) b.writeFloatLE(v[i * 9 + k], 84 + 50 * i + 12 + k * 4); return b; };
const cube = (s) => { const P = [[0, 0, 0], [s, 0, 0], [s, s, 0], [0, s, 0], [0, 0, s], [s, 0, s], [s, s, s], [0, s, s]]; return [[0, 2, 1], [0, 3, 2], [4, 5, 6], [4, 6, 7], [0, 1, 5], [0, 5, 4], [1, 2, 6], [1, 6, 5], [2, 3, 7], [2, 7, 6], [3, 0, 4], [3, 4, 7]].flatMap((f) => f.flatMap((i) => P[i])); };
const c = cube(30), put = (i, x) => { const a = c.slice(); a[i] = x; return a; }, txt = (s) => Buffer.from(s);
const GOOD = ["정상 상자", "good.stl", stl(c)];
const BAD = [
  ["면 없음", "empty.stl", stl([])], ["모든 점이 숫자가 아님", "a.stl", stl(c.map(() => NaN))], ["한 점에 모임", "b.stl", stl(c.map(() => 5))],
  ["첫 점이 숫자가 아님", "d.stl", stl(put(0, NaN))], ["한 점이 숫자가 아님", "e.stl", stl(put(4, NaN))], ["한 점이 무한히 멂", "f.stl", stl(put(4, Infinity))], ["아주 큼", "g.stl", stl(cube(1e30))], ["아주 작음", "h.stl", stl(cube(1e-7))],
  ["0바이트", "i.stl", Buffer.alloc(0)], ["중간에 끊긴 STL", "j.stl", stl(c).subarray(0, 300)], ["없는 점을 가리키는 OBJ", "k.obj", txt("v 0 0 0\nv 1 0 0\nv nan 1 0\nf 1 2 9\nf 1 2 3\n")],
  ["깨진 GLB", "l.glb", txt("glTF\x02\0\0\0깨진 파일")], ["깨진 3MF", "m.3mf", txt("PK\x03\x04깨진 파일")], ["깨진 PLY", "n.ply", txt("ply\nformat ascii 1.0\nelement vertex 3\nend_header\n0 0\n")], ["깨진 STEP", "o.step", txt("ISO-10303-21;\n깨진 파일")],
];
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
// 자바스크립트 오류 글이 그대로 손님에게 보이는 것도 오류로 센다
const RAW = /is not (?:iterable|a function|defined|a constructor)|Cannot (?:read|set|access)|Invalid (?:string|array|typed|count)|out of (?:range|bounds)|undefined|\bNaN\b|Infinity|\[object |Maximum call stack/;

const TYPE = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".wasm": "application/wasm", ".webp": "image/webp", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".json": "application/json" };
const srv = createServer((q, r) => { let u = decodeURIComponent(q.url.split("?")[0]); if (u.endsWith("/")) u += "index.html"; const f = join(DIST, u); if (!f.startsWith(DIST + sep) || !existsSync(f)) return r.writeHead(404).end(); try { r.writeHead(200, { "content-type": TYPE[extname(u)] || "application/octet-stream" }).end(readFileSync(f)); } catch (e) { r.destroy(); } });
await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
const HOST = `http://127.0.0.1:${srv.address().port}`;
const walk = (dir) => readdirSync(join(DIST, dir), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(dir + e.name + "/") : e.name === "index.html" ? [dir] : []);
const all = ["3d-", "en/3d-"].flatMap((h) => readdirSync(join(DIST, h.startsWith("en") ? "en" : ".")).filter((n) => n.startsWith("3d-")).flatMap((n) => walk((h.startsWith("en") ? "/en/" : "/") + n + "/")))
  .filter((u) => /\/assets\/js\/p3-(?!models)\w+\.js/.test(readFileSync(join(DIST, u, "index.html"), "utf8")) && (!ONLY || u === ONLY)).sort();
const todo = all.filter((_, i) => i % OF === SH - 1);
if (!ONLY && all.length < 60) { console.error(`검사할 도구가 ${all.length}개뿐입니다. 페이지를 찾는 방법이 깨졌는지 보세요.`); process.exit(1); }

const b = await pw.chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const fails = []; let opened = 0, tried = 0;
async function check(u) {
  const x = await b.newContext({ viewport: { width: 390, height: 800 }, reducedMotion: "reduce" }), p = await x.newPage(); let now = "처음 열기", beat = Date.now(); const got = new Set(); let over = false;
  const bad = (m) => { if (!over && !got.has(m)) { got.add(m); fails.push(`${u}  ${now}: ${m}`); } }; // 같은 오류는 쪽마다 한 번만 적는다
  p.on("pageerror", (e) => bad(`오류 ${e.message} ${(e.stack || "").split("\n").find((l) => /assets\/js/.test(l))?.trim().replace(HOST, "") || ""}`));
  p.on("console", (m) => { if (/<\w+> attribute .*(?:NaN|Infinity|undefined)/.test(m.text())) bad("그림을 그리지 못함 " + m.text().slice(0, 90)); });
  p.on("dialog", (e) => e.dismiss().catch(() => {}));
  await x.route((l) => l.origin !== HOST || l.pathname.startsWith("/api/"), (r) => r.request().url().startsWith(HOST) ? r.fulfill({ json: {} }) : r.abort());
  // 화면이 0.4초 동안 바뀌지 않고 '읽는 중'이 끝나면 다음으로 (최대 40초, 넘으면 멈춘 것으로 본다)
  const calm = async (ms = 400) => { const ok = await p.evaluate((ms) => new Promise((done) => { const el = document.querySelector("main") || document.body; let t = performance.now(); const t0 = t, o = new MutationObserver(() => { t = performance.now(); }); o.observe(el, { subtree: true, childList: true, characterData: true, attributes: true });
    const i = setInterval(() => { const n = performance.now(), wait = /읽는 중|Reading /.test(document.querySelector("[data-msg]")?.textContent || "") || !!document.querySelector("[data-p3tool] .tl__busy:not([hidden])"); if ((n - t > ms && !wait) || n - t0 > 40000) { clearInterval(i); o.disconnect(); done(!wait); } }, 50); }), ms); if (!ok) bad("40초가 지나도 파일을 읽는 중에서 멈춰 있음"); };
  const look = async () => { const m = (await p.evaluate(() => [...document.querySelectorAll(".tl, [role=dialog], [data-msg]")].map((e) => e.innerText).join("\n"))).split("\n").find((l) => RAW.test(l)); if (m) bad(`화면에 이상한 글이 보임 "${m.slice(0, 120)}"`); };
  // 도구 안의 보이는 단추를 모두 눌러 본다 (문의 · 결제 보내기는 빼고)
  const press = () => p.evaluate(() => { for (const e of [...document.querySelectorAll(".tl button, .ph button, [role=dialog] button")]) if (e.isConnected && e.offsetParent && !e.disabled && !(e.type === "submit" && e.closest("[data-lead]")) && !e.closest("header, .p3x-ask")) e.click(); });
  const run = async () => { try {
    await p.goto(HOST + u, { waitUntil: "load", timeout: 30000 });
    const pick = p.locator("[data-p3tool] input[type=file][multiple]").first();
    if (await pick.count()) {
      for (const [n, name, buffer] of [...BAD, GOOD]) {
        now = n; tried++; await pick.setInputFiles({ name, mimeType: "application/octet-stream", buffer }); await calm(); await look();
        if (n === GOOD[0]) { if (await p.evaluate(() => document.querySelector("[data-p3tool]").classList.contains("is-ready"))) opened++; else bad("깨진 파일 뒤에 정상 파일이 열리지 않음"); }
        if (await p.evaluate(() => document.querySelector("[data-p3tool] [data-msg]")?.classList.contains("is-bad"))) continue; // 안 열린 파일은 화면이 그대로라 단추를 다시 누르지 않는다
        now = n + " → 단추 누르기"; await press(); await calm(200); await look();
      }
      now = "화면이 접힌 채 밀기"; await p.evaluate(() => { const cv = document.querySelector("[data-p3tool] canvas"); if (!cv) return; const v = cv.parentNode; cv.setPointerCapture = () => {};
        for (const button of [0, 1, 2]) { const ev = (t, x) => cv.dispatchEvent(new PointerEvent(t, { pointerId: 1, clientX: x, clientY: x, bubbles: true, cancelable: true, button, buttons: 1 })); ev("pointerdown", 100); v.style.display = "none"; ev("pointermove", 100); ev("pointermove", 140); cv.dispatchEvent(new WheelEvent("wheel", { deltaY: 90, bubbles: true, cancelable: true })); v.style.display = ""; ev("pointerup", 140); } });
      await calm(200); await look();
    }
    const imgs = p.locator("[data-p3tool] input[type=file]:not([multiple]), [data-ai3d] input[type=file], [data-photo] input[type=file]");
    for (let i = 0; i < await imgs.count(); i++) for (const [n, buffer] of [["깨진 사진", txt("사진이 아님")], ["1픽셀 사진", PNG]]) { now = n; await imgs.nth(i).setInputFiles({ name: "p.png", mimeType: "image/png", buffer }); await calm();
      if (await p.evaluate(() => { const cv = document.querySelector("[data-photo].is-on [data-cv]"); if (!cv) return false; cv.setPointerCapture = () => {}; const b = cv.getBoundingClientRect(), ev = (t, x, y) => cv.dispatchEvent(new PointerEvent(t, { pointerId: 1, pointerType: "touch", clientX: b.left + b.width * x, clientY: b.top + b.height * y, bubbles: true, cancelable: true })); // 사진 위에 선 긋기 · 끊긴 손짓
        for (const [x, y, X, Y, end] of [[.1, .1, .9, .5, "pointerup"], [.5, .9, .5, .1, "pointerup"], [.2, .8, .7, .8, "pointercancel"], [.4, .4, .4, .4, "pointerup"]]) { ev("pointerdown", x, y); ev("pointermove", (x + X) / 2, (y + Y) / 2); ev("pointermove", X, Y); ev(end, X, Y); } return true; })) opened++; await press(); await calm(200); await look(); }
    for (const v of ["", "0", "-5", "1e30"]) { now = `숫자 칸에 '${v}'`; await p.evaluate((v) => { for (const e of document.querySelectorAll("main input[type=number], main input[inputmode=decimal], main input[inputmode=numeric], main input[type=range]")) if (!e.closest("[data-lead]")) { e.value = v; e.dispatchEvent(new Event("input", { bubbles: true })); e.dispatchEvent(new Event("change", { bubbles: true })); } }, v); await calm(200); await press(); await calm(200); }
    now = "마지막"; await p.waitForTimeout(2600);
  } catch (e) { bad("검사가 끝나지 못함 " + e.message.split("\n")[0]); } };
  let stop, step = ""; await Promise.race([run(), new Promise((ok) => { stop = setInterval(() => { if (step !== now) { step = now; beat = Date.now(); } if (Date.now() - beat > 60000) { bad("60초 동안 다음으로 넘어가지 못함(화면이 멈춤)"); ok(); } }, 500); })]); clearInterval(stop); over = true; // 느린 컴퓨터와 멈춘 화면을 가른다: 쪽 전체가 아니라 한 단계의 시간을 본다
  await Promise.race([x.close().catch(() => {}), new Promise((ok) => setTimeout(ok, 5000))]);
}
const q = todo.slice(), t0 = Date.now(), n = Math.max(2, Math.min(6, cpus().length));
await Promise.all(Array.from({ length: n }, async () => { for (let u; (u = q.shift());) { const t = Date.now(); await check(u); if (process.argv.includes("--v")) console.log(u, ((Date.now() - t) / 1000).toFixed(1) + "초"); } }));
await Promise.race([b.close(), new Promise((ok) => setTimeout(ok, 5000))]); srv.close(); srv.closeAllConnections?.();
console.log(`3D 도구 ${todo.length}쪽 · 파일 ${tried}번 열어 봄 · ${Math.round((Date.now() - t0) / 1000)}초`);
if (!opened) fails.push("정상 파일이 한 번도 열리지 않았습니다. 검사 자체가 깨졌는지 보세요.");
if (fails.length) { for (const f of fails) console.log("::error::" + f); console.error(`손님 화면 오류 ${fails.length}건`); process.exit(1); }
console.log("오류 없음"); process.exit(0);

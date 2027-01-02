// 손님이 모델링 프로그램의 원본 파일(스케치업 · 라이노 · 3ds Max …)을 문의 칸과 뷰어에서 고를 수 있는지 본다.
// 파일 고르기 창은 accept 에 없는 형식을 숨기므로, 여기서 빠지면 손님은 파일을 못 붙이고 떠난다.
import { test } from "node:test"; import assert from "node:assert/strict"; import { readFileSync } from "node:fs";
const rd = (f) => readFileSync(new URL("../" + f, import.meta.url), "utf8"), RAW = [".skp", ".3dm", ".max", ".blend", ".fbx", ".f3d", ".sldprt"];
test("문의 칸 · 첫 화면 · 뷰어에서 원본 파일을 고를 수 있다", () => {
  for (const [f, n] of [["build.mjs", 2], ["src/pages/3d-printing.html", 2], ["src/en/pages/3d-printing.html", 1], ["src/pages/3d-viewer/index.html", 1], ["src/en/pages/3d-viewer/index.html", 1]]) {
    const a = [...rd(f).matchAll(/accept="(\.stl[^"]*)"/g)].map((m) => m[1].split(",")); assert.ok(a.length >= n, f);
    for (const x of a) for (const e of RAW) assert.ok(x.includes(e), `${f} 에 ${e} 가 없음`); } });

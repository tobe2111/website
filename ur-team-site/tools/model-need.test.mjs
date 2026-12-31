// 3D 의뢰를 '모델링부터'와 '출력만'으로 나누기 (admin/index.html 의 b3Need · b3Stage): 손님이 고른 것 → 보낸 파일 → 글 순서, 모르면 '모델 확인'
import { test } from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
const h = readFileSync(new URL("../static/admin/index.html", import.meta.url), "utf8"), cut = (a, b) => { const i = h.indexOf(a), j = h.indexOf(b, i); assert.ok(i > 0 && j > i, a); return h.slice(i, j); };
const X = vm.createContext({}); vm.runInContext(cut("const b3Paid = (l)", "const B3SUB = ") + "\nthis.need = b3Need; this.stage = b3Stage; this.md = b3Md;", X);
const f = (...n) => n.map((name, i) => ({ n: i + 2, name })), k = (l) => X.need(l)[0];
test("손님이 고른 것과 보낸 파일로 나눈다", () => {
  assert.equal(k({ message: "[필요한 일] 모델링부터", file: { name: "a.jpg" } }), "model"); assert.equal(k({ message: "[필요한 일] 출력만", files: f("a.png") }), "print"); assert.equal(X.need({ message: "[필요한 일] 출력만", files: f("a.png") })[2], false, "3D 파일은 못 받음");
  assert.equal(k({ message: "x", file: { name: "a.STL" } }), "print"); assert.equal(k({ message: "x", mail: { att: f("도면.pdf", "부품.stp") } }), "print"); assert.equal(k({ message: "x", files: f("사진.jpg", "b.webp") }), "model");
  assert.equal(k({ message: "3D 모델링 및 출력 의뢰", files: [] }), "model"); assert.equal(k({ message: "[필요한 일] 출력만, 모델링부터", file: { name: "a.zip" } }), "ask"); assert.equal(k({ message: "트로피 3개" }), "ask"); assert.equal(k({ message: "x", mail: { att: f("도면.pdf") } }), "ask");
  assert.equal(k({ message: "보유 데이터: 100mm STL 2종" }), "print"); assert.equal(k({ message: "3D 모델링부터 비용, 완성된 STL 파일 수령 가능 여부" }), "model", "STL 을 달라는 말은 파일이 있다는 뜻이 아니다");
  assert.equal(k({ message: "x", files: [{ n: 101, name: "내가만든.stl", own: 1 }, ...f("사진.jpg")] }), "model", "우리가 만든 파일은 손님 파일로 치지 않는다"); assert.equal(k({ message: "x", files: f("a.jpg"), funnel: "instant-pay" }), "print"); assert.equal(k({ message: "[필요한 일] 모델링부터", work: "print" }), "print", "사람이 고른 것이 먼저");
});
test("모델링부터 할 일은 결제된 뒤 '모델링' 단계를 거치고, 출력만 할 일은 바로 제작 준비로 간다", () => {
  const m = { message: "[필요한 일] 모델링부터" }; assert.equal(X.stage({ ...m, status: "new" }), "ask"); assert.equal(X.stage({ ...m, status: "accepted" }), "pay", "돈을 받기 전에는 입금이 먼저"); assert.equal(X.stage({ ...m, status: "accepted", md: "todo" }), "pay", "돈을 받기 전에 필요로만 적어 둔 것"); assert.equal(X.stage({ ...m, status: "accepted", md: "doing" }), "model"); assert.equal(X.stage({ ...m, status: "paid" }), "model"); assert.equal(X.md({ ...m, status: "paid" }), "todo");
  assert.equal(X.stage({ ...m, status: "paid", md: "done" }), "ready"); assert.equal(X.stage({ ...m, status: "paid", files: [{ n: 101, name: "a.stl", own: 1 }] }), "ready", "내가 만든 3D 파일을 올리면 끝난 것"); assert.equal(X.stage({ ...m, status: "making" }), "make"); assert.equal(X.stage({ message: "x", file: { name: "a.stl" }, status: "paid" }), "ready");
});

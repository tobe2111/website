// 관리자 문의함의 초안: 작업을 마친 손님께는 후기 부탁, 견적만 받은 손님께는 결제 전 확인. 손님께 가는 글에는 카카오톡 링크가 들어간다.
import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import { readFileSync } from "node:fs";
const html = readFileSync(new URL("../static/admin/index.html", import.meta.url), "utf8");
const a = html.indexOf("const quoteOver = "), z = html.indexOf("async function quoteLoad(l)");
assert.ok(a > 0 && z > a);
const ctx = vm.createContext({ Date, leadMD: () => "1월 4일", leadCat: () => "3d" });
vm.runInContext(html.slice(a, z) + "\nglobalThis.T = { lateDraft, rvAsk };", ctx);
const { lateDraft, rvAsk } = ctx.T, L = { name: "김손님", status: "done", qdoc: "abc", phone: "01000000000" };
test("작업을 마친 손님: 후기 부탁 글, 견적 번호를 알면 주소에 넣는다", () => {
  assert.match(lateDraft(L), /order\/#review/);
  const t = lateDraft({ ...L, status: "shipped", q: { no: "261229-AB12", paidAt: 1 } });
  assert.match(t, /order\/\?no=261229-AB12#review/); assert.match(t, /후기를 부탁/); assert.match(t, /pf\.kakao\.com\/_AITdn\/chat/);
});
test("이미 후기를 썼거나 부탁한 손님께는 다시 권하지 않는다", () => {
  assert.equal(rvAsk({ ...L, p3rv: 1 }), false); assert.equal(rvAsk({ ...L, p3ask: 1 }), false); assert.equal(rvAsk({ ...L, p3ask: 1, p3askFail: 1 }), true);
  assert.equal(rvAsk({ ...L, replies: [{ t: "후기 https://ur-team.com/order/#review" }] }), false);
  assert.equal(rvAsk({ ...L, mails: [{ st: "fail", t: "order/#review" }] }), true);
  assert.equal(rvAsk({ ...L, status: "making" }), false);
});
test("견적만 받은 손님: 결제 전 확인 글 그대로, 카카오톡 링크 포함", () => {
  const t = lateDraft({ ...L, status: "quoted", q: { end: Date.now() + 1e8 } });
  assert.match(t, /\/q\/abc/); assert.match(t, /pf\.kakao\.com\/_AITdn\/chat/); assert.doesNotMatch(t, /후기/);
});

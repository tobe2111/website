// 고객 광고 계정 넘겨받기: 고객에게 보낼 안내문
// 실행: node --experimental-sqlite --test cloudflare/test/metainvite.test.js
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import * as D from "../src/db.js";
import * as M from "../src/metaAds.js";
import * as I from "../src/metaInvite.js";
import { superMeta, superMetaInvite } from "../src/metaPages.js";

const ctx = (env, form = {}) => ({ env, db: env.DB, user: { id: null, name: "운영자", role: "SUPERADMIN" }, csrf: "c", params: {}, query: new URLSearchParams(), url: new URL("http://localhost/super/meta"),
  request: new Request("http://localhost/super/meta"), form: { get: (k) => form[k] ?? null, getAll: () => [] }, fetchImpl: async () => Response.json({ data: [] }) });
const msg = (r) => decodeURIComponent((r.headers.get("location") || "").replace(/\+/g, " "));

test("비즈니스 번호: 광고 계정 번호나 글자는 받지 않음", () => {
  assert.deepEqual(I.bizId(" 1234 5678-9012345 "), { id: "123456789012345" });
  assert.match(I.bizId("act_123456789012345").error, /광고 계정 번호/);
  for (const x of ["", null, "123", "<b>1234567890</b>", "1".repeat(21)]) assert.ok(I.bizId(x).error);
});

test("안내문: 번호 · 카카오 채팅이 들어 있고 비밀번호를 달라고 하지 않음, 긴 줄표 없음", () => {
  const t = I.inviteText("123456789012345");
  assert.match(t, /123456789012345/); assert.match(t, /https:\/\/pf\.kakao\.com\/_AITdn\/chat/); assert.match(t, /비밀번호는 알려 주지 않으셔도/); assert.match(t, /언제든 권한을 끊으실/); assert.doesNotMatch(t, /—|undefined/);
});

test("화면: 번호를 넣으면 안내문이 나오고, 광고 중인 계정이 없으면 펼쳐서 알려 줌", async () => {
  const env = { ...makeEnv(), META_ACCESS_TOKEN: "EAAB" + "x".repeat(60) }, db = env.DB, page = async () => (await superMeta(ctx(env))).text();
  await M.saveFound(db, [{ id: "8880001", name: "쉬는가게", status: 1, active: false }]);
  let h = await page(); assert.match(h, /id="meta-invite"><details open>/); assert.match(h, /지금 광고 중인 계정은 없습니다/); assert.match(h, /안내문 만들기/); assert.doesNotMatch(h, /안내문 복사/);
  assert.match(msg(await superMetaInvite(ctx(env, { biz: "act_1" }))), /err=1/); assert.equal(await I.ourBiz(db), "");
  assert.match(msg(await superMetaInvite(ctx(env, { biz: "123456789012345" }))), /안내문을 만들었습니다/);
  h = await page(); assert.match(h, /안내문 복사/); assert.match(h, /시스템 사용자/);
  await M.saveFound(db, [{ id: "8880001", name: "하는가게", status: 1, active: true }]);
  h = await page(); assert.match(h, /id="meta-invite"><details>/); assert.doesNotMatch(h, /지금 광고 중인 계정은 없습니다/);
  delete env.META_ACCESS_TOKEN; assert.doesNotMatch(await page(), /id="meta-invite"/);
  await D.setSetting(db, I.OUR_BIZ_KEY, "<script>"); assert.equal(await I.ourBiz(db), "");
});

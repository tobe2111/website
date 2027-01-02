// 메타 연결 규격이 낡으면 '연결 확인'에서 알려 주는지 (메타는 답의 머리말로만 알려 줌)
import test from "node:test";
import assert from "node:assert/strict";
import { makeEnv } from "./shim.js";
import * as M from "../src/metaAds.js";

const check = (warn) => M.checkConnection({ ...makeEnv(), META_ACCESS_TOKEN: "EAAB" + "x".repeat(60) }, makeEnv().DB, {
  fetchImpl: async (u) => Response.json(/permissions/.test(u) ? { data: [] } : { id: "1", name: "시스템 사용자" }, { headers: warn ? { "x-ad-api-version-warning": warn } : {} }) });

test("낡은 규격 경고: 메타가 알리면 한 줄로 보이고, 알림이 없으면 보이지 않음", async () => {
  const old = (await check("The call has been auto-upgraded to v99.0")).steps.filter((x) => /연결 규격/.test(x.text));
  assert.equal(old.length, 1);
  assert.equal(old[0].warn, true);
  assert.match(old[0].text, /auto-upgraded to v99\.0/);
  assert.equal((await check("")).steps.filter((x) => /연결 규격/.test(x.text)).length, 0);
});

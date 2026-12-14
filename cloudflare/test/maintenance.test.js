import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";
import { makeEnv } from "./shim.js";

test("점검 모드: 모든 요청에 점검 화면(503)만 주고, 정기 작업도 쉰다", async () => {
  const env = { ...makeEnv(), MAINTENANCE: "1" };
  for (const p of ["/", "/super", "/api/v1/x"]) {
    const r = await worker.fetch(new Request("https://example.kr" + p), env);
    assert.equal(r.status, 503);
    assert.match(await r.text(), /점검 중/);
  }
  let ran = false;
  await worker.scheduled({ cron: "*/5 * * * *" }, env, { waitUntil: () => { ran = true; } });
  assert.equal(ran, false, "점검 중에는 크론을 돌리지 않는다");
  const live = await worker.fetch(new Request("https://example.kr/"), makeEnv());
  assert.notEqual(live.status, 503, "평소에는 그대로");
});

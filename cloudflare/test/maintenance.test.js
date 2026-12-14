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

test("옮겨 간 뒤의 옛 워커: 모든 요청을 새 주소로 넘기고, 개별 도메인은 그 상인회 경로로, 정기 작업은 쉰다", async () => {
  const env = { ...makeEnv(), REDIRECT_TO: "https://app.ur-team.com", REDIRECT_PREFIX: "/t/bangbae" };
  const go = async (u) => (await worker.fetch(new Request(u), env)).headers.get("location");
  assert.equal(await go("https://xn--bb0bw4x46a2a173sv7g.kr/"), "https://app.ur-team.com/t/bangbae");
  assert.equal(await go("https://xn--bb0bw4x46a2a173sv7g.kr/business/x?y=1"), "https://app.ur-team.com/t/bangbae/business/x?y=1");
  assert.equal(await go("https://website.tobe211167.workers.dev/super/powerlink"), "https://app.ur-team.com/super/powerlink");
  let ran = false;
  await worker.scheduled({ cron: "*/5 * * * *" }, env, { waitUntil: () => { ran = true; } });
  assert.equal(ran, false);
});

// 내려서 보관한 AI 3D 만들기: 새 결제 · 만들기가 막히고, 남은 구독은 결제하지 않고 사장님께 한 번만 알리는지.   실행: node --test ur-team-site/tools/ai3d-closed.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "w-")); copyFileSync(new URL("../static/_worker.js", import.meta.url), join(dir, "w.mjs"));
const w = (await import(join(dir, "w.mjs"))).default;
test("AI 3D 를 내린 동안에는 결제도 만들기도 없다", async () => {
  const m = new Map([["aisub:g-1", ""]]), out = [], bg = [];
  const kv = { get: async (k, t) => { const v = m.get(k); return v == null ? null : t === "json" ? JSON.parse(v) : v; }, put: async (k, v) => void m.set(k, String(v)), delete: async (k) => void m.delete(k), list: async ({ prefix = "" } = {}) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name, metadata: name.startsWith("aisub:") ? { d: "2020-01-01" } : null })), list_complete: true }) };
  const env = { ADMIN: kv, ACCOUNTS: kv, SESSION_SECRET: "s".repeat(32), CRON_KEY: "c".repeat(20), TOSS_CLIENT_KEY: "test_ck_x", TOSS_SECRET_KEY: "test_sk_x", TRIPO_API_KEY: "t", TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "1", ASSETS: { fetch: async () => new Response("") } };
  globalThis.fetch = async (u, i = {}) => { out.push(String(u) + " " + (i.body || "")); return new Response("{}"); };
  const go = (p, method = "GET", h = {}) => w.fetch(new Request("https://ur-team.com" + p, { method, headers: { origin: "https://ur-team.com", ...h }, ...(method === "POST" ? { body: "{}" } : {}) }), env, { waitUntil: (x) => bg.push(x), passThroughOnException() {} });
  assert.equal((await (await go("/api/ai3d/status")).json()).on, false);
  for (const p of ["/api/ai3d/start", "/api/ai3d/sub/start", "/api/ai3d/extra/start"]) assert.equal((await (await go(p, "POST")).json()).error, "off", p);
  assert.match((await go("/api/ai3d/sub/success?authKey=a&customerKey=b")).headers.get("location"), /\/3d-printing\/modeling\/$/);
  for (let i = 0; i < 2; i++) { assert.equal((await go("/api/sub/renew", "POST", { "x-cron-key": env.CRON_KEY })).status, 200); await Promise.allSettled(bg.splice(0)); }
  assert.equal(out.filter((x) => /\/v1\/billing\/|payments\/confirm/.test(x)).length, 0); assert.equal(out.filter((x) => /AI 3D/.test(x)).length, 1); assert.ok(m.has("aisub:g-1")); });

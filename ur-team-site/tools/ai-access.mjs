// 모든 AI · 검색 수집기가 라이브 사이트를 읽을 수 있는지 확인한다: node tools/ai-access.mjs
// 이름만 흉내 내어 물으므로 '열림'이어도 진짜 수집기가 Cloudflare 에서 막힐 수 있다. '막힘'은 확실히 고칠 것이다.
// 고치는 곳: Cloudflare → ur-team.com → Security → Settings → Bot traffic → AI Crawler and Agent access policies (Search · Agents · Training 모두 Allow)
const BOTS = ["Googlebot", "Bingbot", "Yeti", "Daumoa", "GPTBot", "OAI-SearchBot", "ChatGPT-User", "ClaudeBot", "Claude-SearchBot", "Claude-User", "PerplexityBot", "Perplexity-User",
  "Applebot", "meta-webindexer", "meta-externalagent", "meta-externalfetcher", "MistralAI-Index", "MistralAI-User", "DuckAssistBot", "Amzn-SearchBot", "Amzn-User", "GrokBot"];
const PAGES = ["/3d-printing/", "/llms.txt"], BASE = "https://ur-team.com";
const rows = await Promise.all(BOTS.map(async (b) => [b, await Promise.all(PAGES.map((p) =>
  fetch(BASE + p, { headers: { "user-agent": `Mozilla/5.0 (compatible; ${b}/1.0)` }, signal: AbortSignal.timeout(20000) }).then((r) => r.status, () => 0)))]));
const shut = rows.filter(([, s]) => s.some((x) => x !== 200));
for (const [b, s] of shut) console.log("막힘:", b, s.join(" "));
console.log(`${rows.length - shut.length} / ${rows.length} 열림`);
process.exitCode = shut.length ? 1 : 0;

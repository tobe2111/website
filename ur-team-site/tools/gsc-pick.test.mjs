import { test } from "node:test";
import assert from "node:assert/strict";
import { pick, divOf, mergePages, report } from "./gsc-pick.mjs";

const U = "https://ur-team.com";
const row = (page, clicks, impressions, position, query) => ({ page: U + page, clicks, impressions, position, ...(query ? { query } : {}) });
const dates = (n) => Array.from({ length: n }, (_, i) => ({ date: String(i) }));
const make = (cur = {}, prev = {}, prevDays = 28) => ({
  current: { from: "2027-02-01", to: "2027-02-28", web: { total: { clicks: 1, impressions: 1, position: 1 }, pages: [], pageQueries: [], dates: dates(28), ...cur.web }, ai: { total: { clicks: 0, impressions: 0 }, pages: [], ...cur.ai } },
  previous: { from: "2027-01-04", to: "2027-01-31", web: { total: { clicks: 1, impressions: 1, position: 1 }, pages: [], dates: dates(prevDays), ...prev.web }, ai: { total: { clicks: 0, impressions: 0 }, pages: [], ...prev.ai } },
});
const rules = (d, c, o) => pick(d, c, { today: "2027-03-01", ...o }).picks;

test("유어팀과 3D프린팅을 나눈다", () => {
  const posts = new Map([["/blog/a/", { category: "3D프린팅" }], ["/blog/b/", { category: "병원 마케팅" }]]);
  assert.equal(divOf("/en/3d-viewer/step/"), "3D프린팅");
  assert.equal(divOf("/blog/a/", posts), "3D프린팅");
  assert.equal(divOf("/blog/b/", posts), "유어팀");
  assert.equal(divOf("/en/"), "유어팀");
});
test("다른 하위 주소는 빼고 #위치는 합친다", () => {
  const m = mergePages([row("/x/", 1, 10, 5), row("/x/#s1", 0, 10, 7), { page: "https://coin.ur-team.com/", clicks: 0, impressions: 99, position: 1 }]);
  assert.equal(m.length, 1); assert.equal(m[0].impressions, 20); assert.equal(m[0].position, 6);
});
test("순위는 좋은데 클릭이 적은 페이지", () => {
  const p = rules(make({ web: { pages: [row("/good/", 20, 200, 5), row("/bad/", 0, 60, 5)] } }));
  assert.ok(p.some((x) => x.rule === "클릭 적음" && x.path === "/bad/")); assert.ok(!p.some((x) => x.path === "/good/" && x.rule === "클릭 적음"));
});
test("1쪽 바로 뒤 · 질문 · 겹침, 브랜드와 한영 짝은 뺀다", () => {
  const pageQueries = [row("/a/", 0, 12, 12, "출력 대행"), row("/b/", 0, 9, 7, "병원 이름이 나오게 하려면"), row("/c/", 0, 10, 9, "stl 뷰어"), row("/d/", 0, 9, 14, "stl 뷰어"), row("/e/", 0, 30, 12, "ur team"), row("/f/", 0, 9, 5, "pla"), row("/en/f/", 0, 9, 5, "pla")];
  const p = rules(make({ web: { pageQueries } })), has = (r, q) => p.some((x) => x.rule === r && x.query === q);
  assert.ok(has("1쪽 바로 뒤", "출력 대행")); assert.ok(has("질문에 답 없음", "병원 이름이 나오게 하려면")); assert.ok(has("우리끼리 겹침", "stl 뷰어"));
  assert.ok(!p.some((x) => x.query === "ur team")); assert.ok(!has("우리끼리 겹침", "pla"));
});
test("앞 기간 자료가 덜 찼으면 떨어졌다고 하지 않는다", () => {
  const cur = { web: { pages: [row("/a/", 1, 20, 12)] } }, prev = { web: { pages: [row("/a/", 9, 90, 6)], dates: undefined } };
  assert.ok(rules(make(cur, { web: { pages: prev.web.pages } })).some((x) => x.rule === "떨어짐"));
  assert.ok(!rules(make(cur, { web: { pages: prev.web.pages } }, 9)).some((x) => x.rule === "떨어짐"));
});
test("최근 고친 페이지는 지켜보고, 28일이 지나면 전후를 판정한다", () => {
  const d = make({ web: { pages: [row("/a/", 20, 200, 5), row("/bad/", 0, 60, 5)] } });
  const c = (date) => [{ date, pages: ["/bad/"], what: "제목", before: { clicks: 0, impressions: 40, position: 7 } }];
  assert.equal(rules(d, c("2027-02-20")).find((x) => x.path === "/bad/").watching, "2027-02-20");
  assert.equal(rules(d, c("2027-01-10")).find((x) => x.path === "/bad/").watching, null);
  const r = pick(d, c("2027-01-10"), { today: "2027-03-01" });
  assert.equal(r.review[0].ready, true); assert.match(report(d, r), /판정할 때 됨/);
});

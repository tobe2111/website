// 메타 광고 첫 주 지킴이: 쉬던 계정이 광고를 켜면 그날 알리고, 첫 주에 돈만 나가고 결과가 안 잡히는지 본다.
// 멈춤 · 급증 감시(metaPulse.js)는 평소 기록이 5일은 있어야 말할 수 있어, 처음 며칠은 이 파일이 맡는다. 읽기만 한다.
export const LOOK = 14;                     // 지난 14일을 보고, 일주일 넘게 광고가 없다가 시작했을 때만 '새로 시작'으로 본다 (주말마다 쉬는 계정은 아님)
const DAY = 86400000, WEEK = 7;
const MIN_CLICKS = 50, MIN_ARRIVE = 0.4, MIN_CLICKS_RESULT = 100;
const num = (v) => Number(v) || 0;
const days = (from, to) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY);

// 일주일 안에 새로 시작했으면 { date, age } (시작한 날 age 0), 아니면 null. rows 는 날짜별 광고비
export function startedOn(rows, today) {
  const spent = [...new Set((rows || []).filter((r) => r && num(r.spend) > 0).map((r) => r.date_start))].filter((d) => days(d, today) >= 0 && days(d, today) <= LOOK).sort();
  if (!spent.length) return null;
  const age = days(spent[0], today);
  return age < WEEK ? { date: spent[0], age } : null;
}

const count = (actions, names) => Math.max(0, ...(Array.isArray(actions) ? actions : []).filter((a) => a && names.test(String(a.action_type))).map((a) => num(a.value)));
const RESULT = /^(omni_purchase|purchase|offsite_conversion\.fb_pixel_purchase|lead|offsite_conversion\.fb_pixel_lead|onsite_conversion\.lead_grouped|onsite_conversion\.messaging_conversation_started_7d|omni_complete_registration|complete_registration|offsite_conversion\.fb_pixel_complete_registration)$/;

// total: 시작한 날부터 지금까지 합친 성과 한 줄 { spend, inline_link_clicks, actions }
export function firstWeek(start, total, money = (n) => String(Math.round(n))) {
  if (!start) return [];
  const t = total || {}, clicks = num(t.inline_link_clicks), views = count(t.actions, /^(omni_landing_page_view|landing_page_view)$/), results = count(t.actions, RESULT), out = [];
  if (start.age <= 1) out.push({ type: "start", since: start.date, text: `쉬던 광고가 ${start.age ? "어제" : "오늘"} 시작됐습니다. 지금까지 ${money(num(t.spend))}을 썼습니다. 일부러 켜신 것이 맞는지, 하루 예산에 0이 하나 더 붙지 않았는지 확인해 주세요. 맞다면 일주일은 예산과 타겟을 바꾸지 않는 편이 좋습니다.` });
  // 집계가 늦을 수 있어 시작한 날에는 말하지 않는다
  if (start.age >= 1 && !results && clicks >= MIN_CLICKS && views < clicks * MIN_ARRIVE)
    out.push({ type: "arrive", since: start.date, text: `새로 시작한 광고를 ${clicks.toLocaleString("ko-KR")}번 눌렀는데 페이지에 도착한 것은 ${views.toLocaleString("ko-KR")}번입니다. ${views ? "홈페이지가 늦게 열리거나 픽셀이 일부 화면에만 있을 수 있습니다." : "픽셀이 없거나 광고 링크가 잘못됐을 수 있습니다."} 휴대폰으로 광고를 눌러 끝까지 가 보세요. 메타 안에서 바로 신청받는 광고나 메시지 광고라면 그대로 두셔도 됩니다.` });
  else if (start.age >= 3 && !results && clicks >= MIN_CLICKS_RESULT)
    out.push({ type: "result", since: start.date, text: `새로 시작한 광고에 ${money(num(t.spend))}을 썼고 ${clicks.toLocaleString("ko-KR")}번 눌렀지만 구매나 신청이 한 건도 잡히지 않았습니다. 직접 주문이나 신청을 한 번 해 보고 메타에 잡히는지 확인해 주세요. 잡히는데도 결과가 없다면 광고에서 한 말과 페이지 첫 화면이 같은지 보세요.` });
  return out;
}

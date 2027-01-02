// 3D프린팅 글 본문의 낱말을 그 낱말을 다룬 글로 이어 준다 (빌드 때 저절로).
// 다른 글에서 들어오는 링크가 2~3개뿐인 글은 구글이 '발견됨'에서 멈추고 읽으러 오지 않는 일이 있어서 만들었다(2026-12-26).
// 규칙: 글마다 최대 2곳 · 문단(p)과 목록(li)의 맨 처음 나온 낱말만 · 이미 이어진 글은 건너뜀 · 들어오는 링크가 적은 글부터 · 한 글이 받는 자동 링크는 최대 8개.
// 다른 낱말의 중간(제습기의 습기, 공차 안의 차 안)에는 걸지 않는다.
// 낱말은 뜻이 하나로 정해지는 것만 넣는다('출력' '소재'처럼 넓은 말은 넣지 않는다).
export const WORDS = [
  ["피규어 (?:제작 )?업체|피규어 (?:제작 )?외주|피규어를 맡", "2026-12-28-figure-making-company-guide"],
  ["피규어 도색|도색을 맡기|도색 의뢰", "2026-12-23-figure-painting-guide"],
  ["STL STEP 변환|STL(?: 파일)?을 STEP(?:으로)?", "2026-12-29-stl-to-step-conversion"],
  ["(?:건물|한옥|교회|우리 집|가게) (?:미니어처|축소 모형)|한옥 모형|집 모형", "2026-12-29-building-miniature-making"],
  ["캘리퍼스", "2026-12-30-how-to-read-vernier-caliper"],
  ["DWG", "2026-12-30-how-to-open-dwg-file"],
  ["1/24", "2026-12-30-model-scale-size-chart"],
  ["RC카", "2026-12-30-rc-car-parts-making"],
  ["다리 캡|서랍 롤러", "2026-12-30-furniture-plastic-parts-making"],
  ["낚시 루어", "2026-12-31-fishing-lure-prototype-making"],
  ["악기 부품|기타 노브", "2026-12-31-musical-instrument-parts-making"],
  ["프라모델", "2026-12-31-plastic-model-kit-replacement-parts"],
  ["설 전에|설 연휴", "2026-12-31-seollal-3d-printing-deadline"],
  ["구체관절인형|인형 소품", "2026-12-31-bjd-doll-props-making"],
  ["졸업 선물", "2026-12-31-graduation-gift-custom-making"],
  ["렌즈 캡|카메라 부품", "2026-12-31-camera-accessory-3d-printing"],
  ["개업 선물", "2026-12-31-opening-gift-custom-making"],
  ["테이블 번호판", "2026-12-31-table-number-sign-making"],
  ["플라스틱 캡", "2026-12-31-plastic-cap-plug-making"],
  ["무료 재제작", "2026-12-31-3d-print-defect-reprint-refund"],
  ["시험 생산", "2026-12-31-pilot-production-before-mold"],
  ["완전한 방수", "2026-12-31-waterproof-3d-print-container"],
  ["객실 키홀더", "2026-12-31-room-key-holder-making"],
  ["역설계 비용", "2027-01-01-reverse-engineering-cost-one-part"],
  ["실험 부품", "2027-01-01-lab-equipment-parts-3d-printing"],
  ["설비 커버", "2027-01-01-machine-cover-custom-making"],
  ["가전제품 부품", "2027-01-02-home-appliance-plastic-part-making"],
  ["컨트롤러 부품", "2027-01-02-game-controller-parts-3d-printing"],
  ["STL 내보내기", "2027-01-02-export-stl-sketchup-rhino-3dsmax"],
  ["센서 브라켓", "2027-01-02-sensor-camera-bracket-making"],
  ["안착 트레이", "2027-01-02-custom-parts-tray-making"],
  ["호스 어댑터", "2027-01-02-hose-adapter-making"],
  ["스탬프", "2026-12-30-custom-stamp-making"],
  ["캠핑용품|유모차|스키 용품", "2026-12-30-leisure-goods-replacement-parts"],
  ["코스터|컵받침", "2026-12-30-custom-coaster-making"],
  ["인체 ?모형|장기 모형|해부 모형", "2026-12-30-custom-anatomical-model-making"],
  ["키링(?:을|이)? (?:대량|수백 개|100개 이상)|대량 키링", "2026-12-30-bulk-keyring-making"],
  ["오르골", "2026-12-30-custom-music-box-making"],
  ["자캐|버튜버|아바타 (?:파일|피규어)", "2026-12-30-original-character-figure-making"],
  ["(?:오토바이|바이크|자전거) (?:피규어|모형)", "2026-12-30-custom-motorcycle-figure-making"],
  ["(?:자동차|내 차) (?:피규어|미니어처|축소 모형)", "2026-12-29-custom-car-model-figure-making"],
  ["전시용 (?:제품 )?모형|박람회 모형|전시회 부스", "2026-12-29-trade-fair-exhibition-model-making"],
  ["급한 (?:3D프린팅|제작|일정)|급하게 (?:필요|맡)", "2026-12-30-urgent-3d-printing"],
  ["아이(?:가 그린)? 그림|아이들 그림", "2026-12-30-kids-drawing-to-figure"],
  ["키보드 (?:하우징|케이스)|커스텀 키보드", "2026-12-30-custom-keyboard-case-making"],
  ["(?:맞춤|태블릿|벽걸이|기기) 거치대|거치대 제작", "2026-12-30-custom-holder-mount-making"],
  ["(?:금속|알루미늄|메탈) (?:케이스|하우징)", "2026-12-29-custom-metal-enclosure-making"],
  ["(?:부러진|서랍|가구|문) 손잡이|노브", "2026-12-29-custom-handle-knob-making"],
  ["인센스 홀더|향꽂이|인센스 스틱", "2026-12-29-custom-incense-holder-making"],
  ["냉장고 자석|입체 마그넷|마그넷 제작", "2026-12-29-custom-3d-magnet-making"],
  ["(?:커스텀|맞춤|웨딩|골프|가족|실사) 피규어", "2026-12-29-custom-figure-making"],
  ["엠블럼", "2026-12-29-custom-emblem-making"],
  ["MC ?나일론|아세탈|POM", "2026-12-29-mc-nylon-vs-acetal"],
  ["(?:플라스틱|부러진|작은) 기어|기어(?=[는를가나] |, )", "2026-12-29-plastic-gear-making"],
  ["모델링 (?:외주 )?(?:비용|견적|단가)", "2026-12-29-3d-modeling-outsourcing-cost"],
  ["로고 키캡|키캡 굿즈", "2026-12-28-logo-keycap-goods-making"],
  ["정부 ?지원 ?사업|창업 ?지원 ?사업|지원 ?사업", "2026-12-28-prototype-support-program-guide"],
  ["워킹 ?목업|기능 시제품|작동 시제품", "2025-04-28-mockup-vs-functional-prototype"],
  ["모형 (?:제작 )?업체|모형 제작(?!에)|전시 모형|전시용 모형", "2026-12-28-model-making-company-guide"],
  ["메달(?! ?리스트)(?= |을|이|은|과|도|,)", "2026-12-28-custom-medal-making-small-quantity"],
  ["로봇 (?:부품|팔|그리퍼)|로봇팔|그리퍼", "2026-12-28-robot-parts-3d-printing"],
  ["드론(?: 부품)?", "2026-12-27-drone-parts-3d-printing"],
  ["자동차 (?:내장 )?부품|차량 부품|차 안(?=은|에 |의 )", "2026-12-27-car-parts-3d-printing"],
  ["보드게임(?: 말| 제작|을 만드)", "2026-12-27-board-game-making-prototype"],
  ["2D 도면|종이 도면|손으로 그린 도면|도면만 있", "2025-05-30-2d-drawing-to-3d-printing"],
  ["부품 복제|복제 부품|복제해", "2025-04-29-discontinued-replacement-parts-3d-printing"],
  ["단종된 부품|단종 부품|부러진 부품|깨진 부품|교체용 부품|교체 부품|고장 난 부품|고장 난 생활용품 부품", "2025-07-16-broken-replacement-part-3d-printing"],
  ["졸업 ?작품", "2025-02-26-graduation-project-3d-printing"],
  ["크라우드 ?펀딩", "2025-04-11-crowdfunding-prototype-3d-printing"],
  ["금속 3D프린팅|금속 출력|금속(?=처럼 (?:국내|공장)| 소재|은 강도|으로 만들|으로 뽑)", "2026-12-08-metal-3d-printing-outsource"],
  ["나사산|열 ?인서트|인서트 너트", "2026-01-08-3d-printing-threads-heat-set-inserts"],
  ["거미줄|스트링잉", "2025-07-17-3d-print-stringing"],
  ["브리징", "2025-06-13-3d-printing-bridging-design"],
  ["SLS|MJF", "2025-08-01-3d-printing-types-sls-mjf"],
  ["투명 레진|일반 레진|레진 종류|강화 레진", "2025-06-18-resin-3d-printing-types"],
  ["TPU", "2025-11-05-tpu-flexible-filament"],
  ["PLA 필라멘트|PLA(?=는|로 )", "2025-02-03-pla-filament-3d-printing"],
  ["출력 방향", "2026-09-17-3d-printing-print-orientation"],
  ["후가공", "2025-03-10-3d-printing-post-processing-types"],
  ["(?:음식|식품)[이에] 닿는(?: 물건| 그릇| 용기)?|(?:음식|식품)이 닿거나", "2025-07-29-3d-printed-food-safe-heat"],
  ["야외|실외", "2026-06-02-outdoor-3d-printing-material"],
  ["자외선|습기", "2026-11-11-3d-print-storage"],
  ["레이저 ?커팅|레이저 ?가공", "2025-10-13-3d-printing-vs-laser-cutting"],
  ["브림|래프트", "2026-12-01-3d-printing-brim-raft-first-layer"],
  ["메시 오류|파일 오류|면이 뒤집|뒤집힌 면", "2025-07-09-stl-error-check-online"],
  ["구멍 난 면|열린 면", "2025-09-03-stl-repair-online"],
  ["(?:3D )?모델링 프로그램|설계 프로그램", "2025-01-17-3d-modeling-software-how-to-choose"],
  ["층 갈라짐|층 분리|층이 갈라진|층이 갈라지는|층이 갈라졌는지|층이 벌어진", "2025-05-09-3d-print-layer-separation"],
  ["아트토이|피규어 (?:소량|여러 개)|캐릭터 굿즈", "2026-12-26-figure-small-batch-production"],
  ["교구", "2025-05-05-3d-printed-educational-teaching-aids"],
  ["포장 용기|화장품 용기|용기 목업", "2025-11-14-packaging-container-mockup-3d-printing"],
  ["아이디어 상품|장난감", "2026-12-08-toy-model-idea-prototype-3d-printing"],
  // 맡기는 법을 다룬 글
  ["3D프린(?:팅|터) (?:출력 ?)?대행(?! ?업체)|출력 ?대행(?! ?(?:비|업체))", "2026-12-07-3d-printing-agency"],
  ["3D프린팅 외주|외주(?= 맡|를 맡|로 맡| 출력| 생산| 제작)", "2026-12-07-3d-printing-outsourcing-guide"],
  ["업체를 고를 때|업체 고르는 (?:법|기준)|업체를 고르는 일|업체 선택|(?:3D프린팅|출력|대행) 업체(?=[를는에와마] ?| )", "2025-06-25-3d-printing-service-how-to-choose"],
  ["몇 개를 뽑|시제품 수량|몇 개가 필요", "2025-04-24-how-many-prototypes-3d-printing"],
  ["기념품", "2025-07-25-festival-souvenir-3d-printing"],
  ["3D프린팅이란|3D프린팅(?=은 [^<]{0,40}쌓)", "2025-01-06-what-is-3d-printing"],
  ["AI(?:로|가) 만든(?: 3D)? 모델|AI 3D 모델", "2026-12-17-ai-3d-model-generator-comparison"],
  ["필라멘트 길이|남은 필라멘트|필라멘트 무게", "2026-07-06-filament-length-weight-calculator"],
  ["견적 사이트|여러 업체에 견적|여러 곳에서 견적|여러 업체의 견적", "2026-12-07-3d-printing-quote-site"],
  ["(?:중개|3D프린팅|외주) 플랫폼", "2026-12-07-3d-printing-platform"],
  ["학교 수업", "2026-04-28-3d-printing-school-workshop"],
  ["다림질|아이로닝", "2026-12-04-3d-printing-ironing-top-surface"],
  ["검사용 게이지|검사 게이지|게이지", "2025-03-24-go-no-go-gauge-3d-printing"],
];
// 글 본문 → 제작 페이지 · 도구 (2026-12-28). 들어오는 링크가 적은 곳만. 글마다 2곳까지, 한 페이지가 받는 자동 링크는 최대 12개.
export const PAGES = {
  ko: [["예제 파일", "/3d-tools/sample-files/"], ["축척", "/3d-tools/scale-calculator/"], ["DXF", "/3d-tools/dxf-to-3d/"], ["부러진 기어|기어 모듈", "/3d-tools/gear-maker/"], ["흉상", "/3d-printing/bust/"], ["키캡", "/3d-printing/keycap/"], ["PCB(?! ?(?:검사|지그))|인쇄 회로 ?기판|회로 기판", "/3d-printing/pcb/"], ["입체 로고|로고 조형물|입체 간판", "/3d-printing/logo/"],
    ["반려동물 피규어|강아지 피규어", "/3d-printing/pet-figure/"], ["축소 모형|미니어처", "/3d-printing/scale-model/"], ["건축 ?모형", "/3d-printing/architecture/"],
    ["전자 ?(?:기기|제품) (?:케이스|하우징)|하우징", "/3d-printing/enclosure/"], ["나눠(?:서)? (?:출력|뽑)|분할 출력", "/3d-tools/stl-split/"], ["폴리곤 수|파일 용량", "/3d-tools/stl-reduce/"], ["출력 시간", "/3d-tools/print-time/"],
    ["소량 (?:출력|제작|생산)|소량으로 (?:출력|제작|만들)", "/3d-printing/small-batch/"], ["(?:디자인|제품|외형) ?목업", "/3d-printing/mockup/"], ["시제품 (?:제작 )?비용|목업 (?:제작 )?비용", "/3d-printing/prototype/"],
    ["키링(?! ?(?:고리|줄))", "/3d-printing/keyring/"], ["트로피", "/3d-printing/trophy/"], ["케이크 ?토퍼", "/3d-printing/cake-topper/"], ["풀컬러(?: 레진| 출력)?", "/3d-printing/full-color/"], ["투명 ?레진", "/3d-printing/clear-resin/"], ["레진 (?:3D ?프린팅|3D ?프린터|출력물?)|SLA (?:레진|출력|방식)", "/3d-printing/resin/"],
    ["(?:PLA|ABS|PETG|TPU|FDM)(?:로| 소재로| 방식으로)? 출력", "/3d-printing/fdm/"], ["3D ?프린팅 외주", "/3d-printing/business/"], ["(?:3D )?모델링(?:을|부터)? ?(?:의뢰|외주|제작|맡[기겨길][가-힣]*)", "/3d-printing/modeling/"], ["금속 (?:3D ?프린팅|출력)|스테인리스 (?:출력|부품)|티타늄", "/3d-printing/metal/"], ["단종(?:된)? 부품|부품 (?:제작|복원)", "/3d-printing/parts/"], ["(?:대형|큰) 조형물|대형 출력물", "/3d-printing/large/"], ["졸업 ?작품", "/3d-printing/student/"]],
  en: [["DXF", "/en/3d-tools/dxf-to-3d/"], ["spur gears?", "/en/3d-tools/gear-maker/"], ["[Ww]all thickness|thin walls?", "/en/3d-tools/wall-thickness/"], ["[Ff]ull[- ]colou?r", "/en/3d-printing/full-color/"], ["figurines?", "/en/3d-printing/figure-goods/"],
    ["enclosures?", "/en/3d-printing/enclosure/"], ["prototypes?", "/en/3d-printing/prototype/"], ["print times?", "/en/3d-tools/print-time/"], ["large (?:parts?|models?)", "/en/3d-printing/large/"]],
};
const inbound = (posts) => { const n = new Map(); for (const p of posts) for (const m of new Set([...p.body.matchAll(/href="\/blog\/([^"\/#?]+)\//g)].map((x) => x[1]))) if (m !== p.slug) n.set(m, (n.get(m) || 0) + 1); return n; };
// 태그 밖 글자에서만 첫 낱말을 링크로. 제목 · 표 · 강조 상자 · 이미 링크인 곳은 건드리지 않는다
function linkOnce(body, re, href) {
  let from = body.search(/<h2[\s>]/); if (from < 0) return null; // 요약 상자 아래(첫 소제목 뒤)부터
  const end = body.search(/<h2[^>]*>\s*(?:자주 묻는 질문|FAQ|Frequently asked)/), stop = end > from ? end : body.length;
  const block = /<(p|li)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/g; block.lastIndex = from; let m;
  while ((m = block.exec(body)) && m.index < stop) {
    if (/<(p|li|table|figure|details|ul|ol|mark)\b|\(\s+\)|: \(/.test(m[2])) continue; // 겹친 상자, 손님이 베껴 쓰는 빈칸 양식은 건너뜀
    const at0 = m.index + m[0].indexOf(">") + 1; let deep = 0, pos = 0;
    for (const t of m[2].split(/(<[^>]+>)/)) {
      if (t[0] === "<") { if (/^<(a|strong|b|code|button)\b/.test(t)) deep++; else if (/^<\/(a|strong|b|code|button)>/.test(t)) deep--; }
      else if (!deep) { const h = re.exec(t); if (h) { const i = at0 + pos + h.index; return body.slice(0, i) + `<a href="${href}">${h[0]}</a>` + body.slice(i + h[0].length); } }
      pos += t.length;
    }
  }
  return null;
}
export function wordLinks(posts, { per = 2, cap = 8 } = {}) { // posts: [{ slug, body }] → Map(slug → 새 body)
  const have = new Set(posts.map((p) => p.slug)), n = inbound(posts), got = new Map(), out = new Map();
  for (const p of posts) {
    let body = p.body, k = 0;
    const todo = /request-template/.test(p.slug) ? [] : WORDS.filter(([, s]) => s !== p.slug && have.has(s) && !body.includes(`/blog/${s}/`)).sort((a, b) => (n.get(a[1]) || 0) - (n.get(b[1]) || 0));
    for (const [w, s] of todo) {
      if (k >= per) break; if ((got.get(s) || 0) >= cap) continue;
      const b = linkOnce(body, new RegExp(`(?<![가-힣])(?:${w})`), `/blog/${s}/`); if (!b) continue;
      body = b; k++; got.set(s, (got.get(s) || 0) + 1); n.set(s, (n.get(s) || 0) + 1);
    }
    if (k) out.set(p.slug, body);
  }
  return out;
}
export function pageLinks(posts, lang, prev = new Map(), { per = 2, cap = 12 } = {}) { // wordLinks 다음에 부른다. 결과는 prev 까지 합친 Map
  const L = PAGES[lang] || [], bodies = posts.map((p) => prev.get(p.slug) || p.body), out = new Map(prev), got = new Map();
  const n = new Map(L.map(([, u]) => [u, bodies.filter((b) => b.includes(`"${u}"`)).length]));
  posts.forEach((p, i) => {
    if (/request-template/.test(p.slug)) return;
    let body = bodies[i], k = 0;
    for (const [w, u] of L.filter(([, u]) => !body.includes(`"${u}`) && (got.get(u) || 0) < cap).sort((a, b) => n.get(a[1]) - n.get(b[1]))) {
      if (k >= per) break;
      const b = linkOnce(body, new RegExp(w), u); if (!b) continue;
      body = b; k++; out.set(p.slug, b); got.set(u, (got.get(u) || 0) + 1); n.set(u, n.get(u) + 1);
    }
  });
  return out;
}

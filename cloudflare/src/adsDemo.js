// 예시 리포트 (/ads/demo), 영업용 샘플. 실제 고객 정보는 하나도 없다: 판단 프로그램의 시험용 가짜 데이터로 만든 리포트다.
// 리포트 모양이 바뀌면 revate 의 시험 데이터(FakeAPI)로 다시 뽑아 이 파일을 덮어쓴다.
export const DEMO_REPORT = {
"plan": [{"id": "stop:kw-bad", "kind": "stop", "title": "'텀블러' (그룹A) 광고 끄기", "why": "28일 광고비 200,000원 · 클릭 300번 · 남은 돈 -200,000원", "how": "auto", "howText": "자동 운영이 켜져 있으면 알아서 합니다 (보고서의 '적용' 버튼으로 바로 할 수도 있습니다)", "confidence": "높음", "saveDay": 7143, "gainDay": 7143, "clicksDay": 0.0, "effect": "한 달 약 214,290원 더 남음 (어림)", "firstSeen": "2026-12-01", "pendingDays": 4}, {"id": "neg", "kind": "neg", "title": "제외 키워드 2개 등록: 텀블러 무료 나눔, 텀블러 도매", "why": "최근 3일 이 검색어들로 20,000원가 나갔고 살 사람이 아닐 가능성이 큽니다", "how": "auto", "howText": "자동 운영이 켜져 있으면 알아서 합니다 (보고서의 '적용' 버튼으로 바로 할 수도 있습니다)", "confidence": "높음", "saveDay": 6667, "gainDay": 0, "clicksDay": 0.0, "terms": ["텀블러 무료 나눔", "텀블러 도매"], "effect": "한 달 약 200,010원 절약 (어림)", "firstSeen": "2026-12-01"}, {"id": "setup:확장소재:확장소재가 하나도 없는 광고그룹 1개", "kind": "setup", "title": "확장소재 붙이기 (광고그룹 1개)", "why": "사진 · 링크 같은 확장소재가 없어 광고가 작게 보입니다", "how": "manual", "howText": "광고비가 큰 그룹인데 이미지 · 서브링크 · 가격 · 홍보문구 같은 확장소재가 없습니다. 붙이면 광고가 크게 보여 같은 순위에서도 더 많이 눌리고, 네이버 품질 점수가 올라 클릭 단가가 내려갑니다. 예) 텀블러 상품 매장형은 전화번호 · 위치(플레이스) · 홍보문구 · 서브링크를 기본으로 붙이세요.", "confidence": "높음", "saveDay": 0, "gainDay": 0, "clicksDay": 0.0, "effect": "", "firstSeen": "2026-12-01"}, {"id": "down:kw-good", "kind": "down", "title": "'유어팀 텀블러' (그룹A) 입찰가 700원 → 490원", "why": "28일 광고비 100,000원 · 클릭 200번 · 평균 4.2위, 이익은 나지만 입찰가를 낮추면 더 남음 · 예상 이익이 가장 큰 입찰가 (네이버 추정 기준 약 11,281원 더 남음, 손익분기 클릭 단가 1,254원)", "how": "auto", "howText": "자동 운영이 켜져 있으면 알아서 합니다 (보고서의 '적용' 버튼으로 바로 할 수도 있습니다)", "confidence": "높음", "saveDay": 643, "gainDay": 0, "clicksDay": 0.0, "effect": "한 달 약 19,290원 절약 (어림)", "firstSeen": "2026-12-01"}, {"id": "qi:kw-bad", "kind": "quality", "title": "'텀블러' 네이버 품질 점수 올리기 (지금 10점 중 2점)", "why": "문구와 클릭률은 괜찮습니다, 광고를 누르면 가는 페이지가 이 키워드 내용과 맞는지 확인하세요, 네이버 품질 점수가 오르면 같은 순위를 더 싸게 삽니다 (28일 광고비 200,000원)", "how": "manual", "howText": "네이버 광고시스템 → 광고그룹 → 광고 문구에 이 키워드를 넣고, 연결 페이지가 그 상품을 바로 보여 주는지 확인합니다", "confidence": "보통", "saveDay": 714, "gainDay": 0, "clicksDay": 0.0, "effect": "한 달 약 21,420원 절약 (어림)", "firstSeen": "2026-12-01"}, {"id": "budget:cmp-1", "kind": "budget", "title": "'파워링크_일반' 입찰가 낮춰 하루 예산 오래 쓰기", "why": "예산이 18시쯤 바닥납니다. 하루 예산 20,000원 중 21,536원 사용 후 18시 이후 광고가 꺼졌습니다. 저녁 시간 손님을 놓치고 있습니다. 이익이 나지 않는 캠페인이라 예산을 늘리기보다 키워드부터 정리하세요.", "how": "manual", "howText": "네이버 광고시스템 → 캠페인 → 하루 예산 수정", "confidence": "보통", "saveDay": 0, "gainDay": 0, "clicksDay": 0.0, "effect": "", "firstSeen": "2026-12-01"}, {"id": "seg:device:기기: PC는 평균보다 효율이 낮음", "kind": "segment", "title": "기기: PC는 평균보다 효율이 낮음", "why": "이 구간 실제 ROAS 50% (계정 평균 300%). 네이버 광고 기기 입찰 가중치를 PC 50% 정도로 낮추는 것을 추천합니다.", "how": "manual", "howText": "네이버 광고시스템 → 캠페인 → 광고그룹 → 기본 설정 → 'PC/모바일 입찰 가중치' · '요일/시간대' 에서 비율을 바꿉니다", "confidence": "보통", "saveDay": 0, "gainDay": 0, "clicksDay": 0.0, "effect": "", "firstSeen": "2026-12-01"}, {"id": "seg:device:기기: 모바일은 평균보다 잘 됨", "kind": "segment", "title": "기기: 모바일은 평균보다 잘 됨", "why": "실제 ROAS 800% (계정 평균 300%, 손익분기 333% 이상). 기기 입찰 가중치를 모바일 150% 정도로 올려볼 만합니다.", "how": "manual", "howText": "네이버 광고시스템 → 캠페인 → 광고그룹 → 기본 설정 → 'PC/모바일 입찰 가중치' · '요일/시간대' 에서 비율을 바꿉니다", "confidence": "보통", "saveDay": 0, "gainDay": 0, "clicksDay": 0.0, "effect": "", "firstSeen": "2026-12-01"}, {"id": "seg:hour:시간대: 0~3시는 평균보다 효율이 낮음", "kind": "segment", "title": "시간대: 0~3시는 평균보다 효율이 낮음", "why": "이 구간 실제 ROAS 0% (계정 평균 360%). 네이버 광고 시간대 입찰 가중치를 0~3시 50% 정도로 낮추는 것을 추천합니다.", "how": "manual", "howText": "네이버 광고시스템 → 캠페인 → 광고그룹 → 기본 설정 → 'PC/모바일 입찰 가중치' · '요일/시간대' 에서 비율을 바꿉니다", "confidence": "보통", "saveDay": 0, "gainDay": 0, "clicksDay": 0.0, "effect": "", "firstSeen": "2026-12-01"}, {"id": "seg:hour:시간대: 20~23시는 평균보다 잘 됨", "kind": "segment", "title": "시간대: 20~23시는 평균보다 잘 됨", "why": "실제 ROAS 600% (계정 평균 360%, 손익분기 333% 이상). 시간대 입찰 가중치를 20~23시 150% 정도로 올려볼 만합니다.", "how": "manual", "howText": "네이버 광고시스템 → 캠페인 → 광고그룹 → 기본 설정 → 'PC/모바일 입찰 가중치' · '요일/시간대' 에서 비율을 바꿉니다", "confidence": "보통", "saveDay": 0, "gainDay": 0, "clicksDay": 0.0, "effect": "", "firstSeen": "2026-12-01"}, {"id": "ab:nad-a2", "kind": "copy", "title": "'그룹A' 덜 눌리는 문구 끄기: '텀블러 판매'", "why": "클릭률 1.0% vs 이긴 문구 5.0% (확실도 100%)", "how": "auto", "howText": "자동 운영이 켜져 있으면 알아서 합니다 (보고서의 '적용' 버튼으로 바로 할 수도 있습니다)", "confidence": "높음", "saveDay": 0, "gainDay": 0, "clicksDay": 0.0, "effect": "", "firstSeen": "2026-12-01"}],
"insights": [
{
"type": "device",
"title": "기기: PC는 평균보다 효율이 낮음",
"detail": "이 구간 실제 ROAS 50% (계정 평균 300%). 네이버 광고 기기 입찰 가중치를 PC 50% 정도로 낮추는 것을 추천합니다."
},
{
"type": "device",
"title": "기기: 모바일은 평균보다 잘 됨",
"detail": "실제 ROAS 800% (계정 평균 300%, 손익분기 333% 이상). 기기 입찰 가중치를 모바일 150% 정도로 올려볼 만합니다."
},
{
"type": "hour",
"title": "시간대: 0~3시는 평균보다 효율이 낮음",
"detail": "이 구간 실제 ROAS 0% (계정 평균 360%). 네이버 광고 시간대 입찰 가중치를 0~3시 50% 정도로 낮추는 것을 추천합니다."
},
{
"type": "hour",
"title": "시간대: 20~23시는 평균보다 잘 됨",
"detail": "실제 ROAS 600% (계정 평균 360%, 손익분기 333% 이상). 시간대 입찰 가중치를 20~23시 150% 정도로 올려볼 만합니다."
},
{
"type": "shopping",
"title": "손해 보는 쇼핑 상품 1개",
"detail": "광고비 60,000원 · 예) 머그컵"
},
{
"type": "adcopy",
"title": "클릭률이 낮은 광고 문구 1개",
"detail": "같은 광고그룹 평균보다 30% 이상 덜 눌립니다. 새 문구 제안을 확인해보세요."
},
{
"type": "negative",
"title": "제외 키워드 후보 2개",
"detail": "살 사람이 아닐 가능성이 큰 검색어로 20,000원가 나갔습니다. 예) 텀블러 무료 나눔, 텀블러 도매"
},
{
"type": "adcopy",
"title": "확실히 덜 눌리는 문구 1개",
"detail": "같은 광고그룹의 다른 문구보다 클릭률이 낮다는 것이 통계적으로 확실합니다(95%). 진 문구를 끄고 새 문구를 시험해보세요."
},
{
"type": "quality",
"title": "네이버 품질 점수가 낮은 키워드 1개",
"detail": "네이버가 검색어와 광고가 덜 맞거나 덜 눌릴 것으로 보는 키워드입니다(10점 중 3점 이하). 텀블러: 문구와 클릭률은 괜찮습니다, 광고를 누르면 가는 페이지가 이 키워드 내용과 맞는지 확인하세요 (낮은 키워드 광고비 합계 200,000원)"
},
{
"type": "budget",
"title": "'파워링크_일반' 예산이 18시쯤 바닥남",
"detail": "하루 예산 20,000원 중 21,536원 사용 후 18시 이후 광고가 꺼졌습니다. 저녁 시간 손님을 놓치고 있습니다. 이익이 나지 않는 캠페인이라 예산을 늘리기보다 키워드부터 정리하세요."
},
{
"type": "structure",
"title": "하루 예산이 없는 캠페인 1개",
"detail": "예산 한도가 없으면 경쟁이 심한 날 광고비가 크게 나갈 수 있습니다. 평소 하루 광고비의 1.5배 정도로 한도를 두는 것을 추천합니다. 예) 쇼핑검색"
},
{
"type": "structure",
"title": "확장소재가 하나도 없는 광고그룹 1개",
"detail": "광고비가 큰 그룹인데 이미지 · 서브링크 · 가격 · 홍보문구 같은 확장소재가 없습니다. 붙이면 광고가 크게 보여 같은 순위에서도 더 많이 눌리고, 네이버 품질 점수가 올라 클릭 단가가 내려갑니다. 예) 텀블러 상품"
},
{
"type": "structure",
"title": "확장소재가 한 종류뿐인 광고그룹 1개",
"detail": "2~3종류(예: 파워링크 이미지 + 서브링크 + 홍보문구)를 함께 쓰면 노출 면적이 커집니다. 예) 그룹A"
},
{
"type": "structure",
"title": "업체명 키워드가 등록돼 있지 않음",
"detail": "'예시 생활용품점' 처럼 업체명을 검색한 손님은 이미 사려는 사람입니다. 업체명 키워드가 없으면 경쟁사가 그 검색에 광고를 띄워 손님을 가져갈 수 있습니다. 업체명 · 상호 · 대표 상품명 키워드를 낮은 입찰가로 등록하는 것을 추천합니다."
}
],
"breakdown": {
"weekday": [
{
"key": "월",
"cost": 60214,
"clk": 128,
"conv": 0.0,
"sales": 0,
"profit": -60214,
"roas": 0.0
},
{
"key": "화",
"cost": 60214,
"clk": 128,
"conv": 0.0,
"sales": 0,
"profit": -60214,
"roas": 0.0
},
{
"key": "수",
"cost": 60214,
"clk": 128,
"conv": 0.0,
"sales": 0,
"profit": -60214,
"roas": 0.0
},
{
"key": "목",
"cost": 60214,
"clk": 128,
"conv": 0.0,
"sales": 0,
"profit": -60214,
"roas": 0.0
},
{
"key": "금",
"cost": 60214,
"clk": 128,
"conv": 0.0,
"sales": 0,
"profit": -60214,
"roas": 0.0
},
{
"key": "토",
"cost": 60214,
"clk": 128,
"conv": 0.0,
"sales": 0,
"profit": -60214,
"roas": 0.0
},
{
"key": "일",
"cost": 60214,
"clk": 128,
"conv": 0.0,
"sales": 0,
"profit": -60214,
"roas": 0.0
}
],
"hour": [
{
"key": "02",
"cost": 100000,
"clk": 100,
"conv": 0.0,
"sales": 0,
"profit": -100000,
"roas": 0.0
},
{
"key": "20",
"cost": 150000,
"clk": 300,
"conv": 20.0,
"sales": 900000,
"profit": 120000,
"roas": 6.0
}
],
"device": [
{
"key": "PC",
"cost": 200000,
"clk": 300,
"conv": 2.0,
"sales": 100000,
"profit": -170000,
"roas": 0.5
},
{
"key": "모바일",
"cost": 100000,
"clk": 200,
"conv": 18.0,
"sales": 800000,
"profit": 140000,
"roas": 8.0
}
]
},
"shoppingProducts": [
{
"id": "nad-p1",
"name": "보온 텀블러 500ml",
"level": "product",
"campaign": "쇼핑검색",
"adgroup": "텀블러 상품",
"imp": 12000,
"clk": 300,
"cost": 60000,
"conv": 6.0,
"sales": 400000,
"real": 400000,
"profit": 60000,
"realRoas": 6.471,
"be": 3.333,
"rank": 0.0,
"bid": 0,
"campaignId": "cmp-2",
"adgroupId": "grp-2",
"useGroupBid": false,
"suggestedBid": 0,
"rawRoas": 6.667,
"verdict": "증액",
"action": "입찰가·예산 +20% 올리기",
"note": ""
},
{
"id": "nad-p2",
"name": "머그컵",
"level": "product",
"campaign": "쇼핑검색",
"adgroup": "텀블러 상품",
"imp": 8000,
"clk": 100,
"cost": 60000,
"conv": 0.0,
"sales": 0,
"real": 0,
"profit": -60000,
"realRoas": 0.476,
"be": 3.333,
"rank": 0.0,
"bid": 0,
"campaignId": "cmp-2",
"adgroupId": "grp-2",
"useGroupBid": false,
"suggestedBid": 0,
"rawRoas": 0.0,
"verdict": "중단 검토",
"action": "광고 끄기(OFF) 검토",
"note": "평소 구매율이면 클릭 100번에 1.5건이 나는 정도라 구매 0 이 우연일 수도 있음, 끄기 전 1주 더 지켜보거나 입찰가를 먼저 낮춰도 됨"
}
],
"adCopy": [
{
"adId": "nad-a2",
"adgroupId": "grp-1",
"campaign": "파워링크_일반",
"adgroup": "그룹A",
"headline": "텀블러 판매",
"description": "텀블러 팝니다",
"ctr": 0.01,
"groupCtr": 0.0322,
"suggestions": [],
"groupAds": 2
}
],
"negativeKeywords": [
{
"term": "텀블러 무료 나눔",
"campaign": "파워링크_일반",
"adgroup": "그룹A",
"adgroupId": "grp-1",
"cost": 12000,
"clk": 24,
"reason": "'무료'(이)가 들어간 검색어, 살 사람이 아닐 가능성이 큼",
"kind": "junk"
},
{
"term": "텀블러 도매",
"campaign": "파워링크_일반",
"adgroup": "그룹A",
"adgroupId": "grp-1",
"cost": 8000,
"clk": 10,
"reason": "성과가 나쁜 광고그룹에서 등록하지 않은 검색어로 클릭이 남 (검색어별 구매 수는 네이버가 주지 않아 사람이 확인)",
"kind": "review"
}
],
"adTests": [
{
"adgroup": "그룹A",
"adgroupId": "grp-1",
"campaign": "파워링크_일반",
"winner": "유어팀 텀블러",
"winnerCtr": 0.05,
"loserAdId": "nad-a2",
"loser": "텀블러 판매",
"loserCtr": 0.01,
"confidence": 0.999,
"action": "진 문구 끄고, 이긴 문구를 바탕으로 새 문구 1개 추가"
}
],
"lowQuality": [
{
"id": "kw-bad",
"name": "텀블러",
"campaign": "파워링크_일반",
"adgroup": "그룹A",
"adgroupId": "grp-1",
"qi": 2,
"relScore": 2,
"clkScore": 5,
"cost": 200000,
"clk": 300,
"cause": "landing",
"fix": "문구와 클릭률은 괜찮습니다, 광고를 누르면 가는 페이지가 이 키워드 내용과 맞는지 확인하세요"
}
],
"budgetLimited": [
{
"campaignId": "cmp-1",
"campaign": "파워링크_일반",
"budget": 20000,
"spent": 21536,
"stopHour": 18,
"verdict": "감액",
"steady": true,
"weekAvg": 43071,
"title": "'파워링크_일반' 예산이 18시쯤 바닥남",
"detail": "하루 예산 20,000원 중 21,536원 사용 후 18시 이후 광고가 꺼졌습니다. 저녁 시간 손님을 놓치고 있습니다. 이익이 나지 않는 캠페인이라 예산을 늘리기보다 키워드부터 정리하세요."
}
],
"structure": [
{
"type": "structure",
"title": "하루 예산이 없는 캠페인 1개",
"detail": "예산 한도가 없으면 경쟁이 심한 날 광고비가 크게 나갈 수 있습니다. 평소 하루 광고비의 1.5배 정도로 한도를 두는 것을 추천합니다. 예) 쇼핑검색"
},
{
"type": "structure",
"title": "확장소재가 하나도 없는 광고그룹 1개",
"detail": "광고비가 큰 그룹인데 이미지 · 서브링크 · 가격 · 홍보문구 같은 확장소재가 없습니다. 붙이면 광고가 크게 보여 같은 순위에서도 더 많이 눌리고, 네이버 품질 점수가 올라 클릭 단가가 내려갑니다. 예) 텀블러 상품"
},
{
"type": "structure",
"title": "확장소재가 한 종류뿐인 광고그룹 1개",
"detail": "2~3종류(예: 파워링크 이미지 + 서브링크 + 홍보문구)를 함께 쓰면 노출 면적이 커집니다. 예) 그룹A"
},
{
"type": "structure",
"title": "업체명 키워드가 등록돼 있지 않음",
"detail": "'예시 생활용품점' 처럼 업체명을 검색한 손님은 이미 사려는 사람입니다. 업체명 키워드가 없으면 경쟁사가 그 검색에 광고를 띄워 손님을 가져갈 수 있습니다. 업체명 · 상호 · 대표 상품명 키워드를 낮은 입찰가로 등록하는 것을 추천합니다."
}
],
"tracking": {
"status": "unknown",
"summary": "광고에 연결된 페이지 주소를 찾지 못해 점검하지 못했습니다.",
"pages": []
},
"naverShown": {
"cost": 421500,
"sales": 1300000,
"clk": 903,
"roas": 3.084
},
"summary": [
"광고비 421,500원, 네이버 표시 전환매출 1,300,000원 (ROAS 308%).",
"마진 30% 기준 광고로 실제 손해 본 돈은 31,500원입니다. (손익분기 ROAS 333%)",
"끄기를 검토할 키워드 1개 (광고비 200,000원) 예) 텀블러",
"입찰가를 낮출 키워드 1개 (광고비 100,000원) 예) 유어팀 텀블러"
],
"client": {
"id": "0",
"name": "예시 생활용품점"
},
"generatedAt": "2026-12-01T23:10+09:00",
"kind": "daily",
"period": {
"since": "2026-11-02",
"until": "2026-11-29",
"days": 28,
"lagDays": 0
},
"convBasis": {
"basis": "purchase",
"name": "구매 전환만"
},
"lagCorrection": {
"factor": 1.0,
"completeness": 0.4,
"recentDays": 2
},
"settings": {
"margin": 30,
"organic": 0.0,
"minClicks": 30,
"vat": false,
"upRatio": 1.3,
"downRatio": 0.7,
"step": 0.2,
"goal": "profit",
"targetRoas": 0.0
},
"mode": "profit",
"totals": {
"cost": 421500,
"sales": 1300000,
"real": 1300000,
"profit": -31500,
"imp": 34100,
"clk": 903,
"conv": 26.0,
"roas": 3.084,
"realRoas": 3.084
},
"byVerdict": {
"중단 검토": {
"count": 1,
"cost": 200000,
"profit": -200000
},
"감액": {
"count": 1,
"cost": 100000,
"profit": 170000
},
"증액": {
"count": 0,
"cost": 0,
"profit": 0
},
"유지": {
"count": 1,
"cost": 120000,
"profit": 0
},
"판단 보류": {
"count": 1,
"cost": 1500,
"profit": -1500
}
},
"lossCost": 201500,
"saving": 220000,
"breakEvenRoas": 3.333,
"itemCount": 4,
"items": [
{
"id": "kw-bad",
"name": "텀블러",
"level": "keyword",
"campaign": "파워링크_일반",
"adgroup": "그룹A",
"imp": 9000,
"clk": 300,
"cost": 200000,
"conv": 0.0,
"sales": 0,
"real": 0,
"profit": -200000,
"realRoas": 0.219,
"be": 3.333,
"rank": 1.5,
"bid": 500,
"campaignId": "cmp-1",
"adgroupId": "grp-1",
"useGroupBid": true,
"suggestedBid": 0,
"rawRoas": 0.0,
"qi": 2,
"verdict": "중단 검토",
"action": "광고 끄기(OFF) 검토",
"note": ""
},
{
"id": "grp-2",
"name": "텀블러 상품",
"level": "adgroup",
"campaign": "쇼핑검색",
"adgroup": "텀블러 상품",
"imp": 20000,
"clk": 400,
"cost": 120000,
"conv": 6.0,
"sales": 400000,
"real": 400000,
"profit": 0,
"realRoas": 3.333,
"be": 3.333,
"rank": 0.0,
"bid": 300,
"campaignId": "cmp-2",
"adgroupId": "grp-2",
"useGroupBid": false,
"suggestedBid": 0,
"rawRoas": 3.333,
"verdict": "유지",
"action": "지금처럼 유지",
"note": ""
},
{
"id": "kw-good",
"name": "유어팀 텀블러",
"level": "keyword",
"campaign": "파워링크_일반",
"adgroup": "그룹A",
"imp": 5000,
"clk": 200,
"cost": 100000,
"conv": 20.0,
"sales": 900000,
"real": 900000,
"profit": 170000,
"realRoas": 8.362,
"be": 3.333,
"rank": 4.2,
"bid": 700,
"campaignId": "cmp-1",
"adgroupId": "grp-1",
"useGroupBid": false,
"suggestedBid": 490,
"rawRoas": 9.0,
"maxCpc": 1254,
"verdict": "감액",
"action": "입찰가 700원 → 490원",
"note": "이익은 나지만 입찰가를 낮추면 더 남음 · 예상 이익이 가장 큰 입찰가 (네이버 추정 기준 약 11,281원 더 남음, 손익분기 클릭 단가 1,254원)"
},
{
"id": "kw-small",
"name": "텀블러 각인",
"level": "keyword",
"campaign": "파워링크_일반",
"adgroup": "그룹A",
"imp": 100,
"clk": 3,
"cost": 1500,
"conv": 0.0,
"sales": 0,
"real": 0,
"profit": -1500,
"realRoas": 3.217,
"be": 3.333,
"rank": 6.0,
"bid": 0,
"campaignId": "cmp-1",
"adgroupId": "grp-1",
"useGroupBid": false,
"suggestedBid": 0,
"rawRoas": 0.0,
"verdict": "판단 보류",
"action": "데이터가 더 쌓이면 판단",
"note": ""
}
],
"campaigns": [
{
"id": "cmp-1",
"name": "파워링크_일반",
"level": "campaign",
"campaign": "파워링크_일반",
"adgroup": "",
"imp": 14100,
"clk": 503,
"cost": 301500,
"conv": 20.0,
"sales": 900000,
"real": 900000,
"profit": -31500,
"realRoas": 2.985,
"be": 3.333,
"rank": 0.0,
"bid": 0,
"campaignId": "",
"adgroupId": "",
"useGroupBid": false,
"suggestedBid": 0,
"verdict": "감액",
"action": "입찰가 −20% 낮추기",
"note": ""
},
{
"id": "cmp-2",
"name": "쇼핑검색",
"level": "campaign",
"campaign": "쇼핑검색",
"adgroup": "",
"imp": 20000,
"clk": 400,
"cost": 120000,
"conv": 6.0,
"sales": 400000,
"real": 400000,
"profit": 0,
"realRoas": 3.333,
"be": 3.333,
"rank": 0.0,
"bid": 0,
"campaignId": "",
"adgroupId": "",
"useGroupBid": false,
"suggestedBid": 0,
"verdict": "유지",
"action": "지금처럼 유지",
"note": ""
}
],
"daily": [
{
"date": "2026-11-16",
"cost": 30107,
"sales": 42000,
"clk": 64,
"conv": 1.0,
"profit": -17507
},
{
"date": "2026-11-17",
"cost": 30107,
"sales": 18000,
"clk": 64,
"conv": 0.0,
"profit": -24707
},
{
"date": "2026-11-18",
"cost": 30107,
"sales": 76000,
"clk": 64,
"conv": 2.0,
"profit": -7307
},
{
"date": "2026-11-19",
"cost": 30107,
"sales": 51000,
"clk": 64,
"conv": 1.0,
"profit": -14807
},
{
"date": "2026-11-20",
"cost": 30107,
"sales": 38000,
"clk": 64,
"conv": 1.0,
"profit": -18707
},
{
"date": "2026-11-21",
"cost": 30107,
"sales": 89000,
"clk": 64,
"conv": 2.0,
"profit": -3407
},
{
"date": "2026-11-22",
"cost": 30107,
"sales": 24000,
"clk": 64,
"conv": 0.0,
"profit": -22907
},
{
"date": "2026-11-23",
"cost": 30107,
"sales": 61000,
"clk": 64,
"conv": 1.0,
"profit": -11807
},
{
"date": "2026-11-24",
"cost": 30107,
"sales": 95000,
"clk": 64,
"conv": 2.0,
"profit": -1607
},
{
"date": "2026-11-25",
"cost": 30107,
"sales": 47000,
"clk": 64,
"conv": 1.0,
"profit": -16007
},
{
"date": "2026-11-26",
"cost": 30107,
"sales": 15000,
"clk": 64,
"conv": 0.0,
"profit": -25607
},
{
"date": "2026-11-27",
"cost": 30107,
"sales": 54000,
"clk": 64,
"conv": 1.0,
"profit": -13907
},
{
"date": "2026-11-28",
"cost": 30107,
"sales": 30000,
"clk": 64,
"conv": 1.0,
"profit": -21107,
"partial": true
},
{
"date": "2026-11-29",
"cost": 30107,
"sales": 20000,
"clk": 64,
"conv": 0.0,
"profit": -24107,
"partial": true
}
],
"yesterday": {
"date": "2026-11-29",
"cost": 30107,
"sales": 20000,
"clk": 64,
"conv": 0.4,
"profit": -24107,
"partial": true
},
"suggestions": [
{
"keyword": "텀블러선물",
"monthly": 5000,
"comp": "중간"
},
{
"keyword": "스텐텀블러",
"monthly": 2005,
"comp": "높음"
}
],
"alerts": [
{
"level": "높음",
"title": "비즈머니 잔액 15,000원 (약 0.5일치)",
"detail": "잔액이 떨어지면 광고가 바로 멈춥니다. 충전이 필요합니다. 가장 많이 변한 캠페인: '파워링크_일반' 어제 21,536원 (평소 하루 43,071원).",
"campaigns": [
{
"캠페인": "파워링크_일반",
"어제 광고비": 21536,
"평소 하루 광고비": 43071,
"어제 클릭": 36,
"평소 하루 클릭": 72
},
{
"캠페인": "쇼핑검색",
"어제 광고비": 8571,
"평소 하루 광고비": 17143,
"어제 클릭": 29,
"평소 하루 클릭": 57
}
]
}
],
"hints": [
"유어팀 텀블러"
],
"weekly": {
"this": {
"cost": 210749,
"sales": 0,
"clk": 448,
"conv": 0.0,
"profit": -210749
},
"prev": {
"cost": 210749,
"sales": 0,
"clk": 448,
"conv": 0.0,
"profit": -210749
}
},
"setupPlan": {
"local": true,
"score": 3,
"total": 9,
"items": [
{
"area": "확장소재",
"status": "todo",
"title": "확장소재가 하나도 없는 광고그룹 1개",
"action": "광고비가 큰 그룹인데 이미지 · 서브링크 · 가격 · 홍보문구 같은 확장소재가 없습니다. 붙이면 광고가 크게 보여 같은 순위에서도 더 많이 눌리고, 네이버 품질 점수가 올라 클릭 단가가 내려갑니다. 예) 텀블러 상품 매장형은 전화번호 · 위치(플레이스) · 홍보문구 · 서브링크를 기본으로 붙이세요.",
"auto": true,
"impact": 4
},
{
"area": "예산",
"status": "todo",
"title": "하루 예산이 없는 캠페인 1개",
"action": "예산 한도가 없으면 경쟁이 심한 날 광고비가 크게 나갈 수 있습니다. 평소 하루 광고비의 1.5배 정도로 한도를 두는 것을 추천합니다. 예) 쇼핑검색",
"auto": true,
"impact": 3
},
{
"area": "광고 문구",
"status": "todo",
"title": "확실히 덜 눌리는 문구 1개",
"action": "같은 광고그룹의 다른 문구보다 클릭률이 낮다는 것이 통계적으로 확실합니다(95%). 진 문구를 끄고 새 문구를 시험해보세요.",
"auto": true,
"impact": 3
},
{
"area": "키워드 구조",
"status": "todo",
"title": "네이버 품질 점수가 낮은 키워드 1개",
"action": "네이버가 검색어와 광고가 덜 맞거나 덜 눌릴 것으로 보는 키워드입니다(10점 중 3점 이하). 텀블러: 문구와 클릭률은 괜찮습니다, 광고를 누르면 가는 페이지가 이 키워드 내용과 맞는지 확인하세요 (낮은 키워드 광고비 합계 200,000원)",
"auto": false,
"impact": 3
},
{
"area": "제외 키워드",
"status": "todo",
"title": "제외 키워드 후보 2개",
"action": "살 사람이 아닐 가능성이 큰 검색어로 20,000원가 나갔습니다. 예) 텀블러 무료 나눔, 텀블러 도매",
"auto": true,
"impact": 3
},
{
"area": "시간대",
"status": "todo",
"title": "새벽(0~5시) 광고비가 40%입니다",
"action": "매장형은 영업시간 밖 클릭이 전화 · 방문으로 이어지기 어렵습니다. 그 시간 입찰을 낮추거나 끄는 노출 시간 설정을 권합니다.",
"auto": true,
"impact": 2
},
{
"area": "지역",
"status": "info",
"title": "매장형 계정입니다, 노출 지역을 매장 반경(구 · 시 단위)으로 묶었는지 확인하세요",
"action": "전국 노출이면 방문할 수 없는 지역의 클릭에도 돈이 나갑니다. 네이버 광고 → 광고그룹 → 노출 지역에서 매장 주변 시 · 구만 고르세요.",
"auto": false,
"impact": 3
},
{
"area": "전환 추적",
"status": "ok",
"title": "구매 · 예약이 잡히고 있어 이익 기준으로 판단합니다",
"action": "",
"auto": false,
"impact": 2
},
{
"area": "기기별 입찰",
"status": "ok",
"title": "PC · 모바일 효율 차이가 크지 않습니다",
"action": "",
"auto": false,
"impact": 2
},
{
"area": "브랜드 키워드",
"status": "ok",
"title": "브랜드 검색이 지켜지고 있습니다",
"action": "",
"auto": false,
"impact": 2
}
]
},
"aiComment": "최근 28일 광고비 421,500원으로 전환매출 1,300,000원(ROAS 308%)이 났습니다. 마진 30% 기준 손익분기 ROAS는 333%라, 광고로 실제 3만 1,500원을 손해 보고 있습니다.\n\n손해의 원인은 한 키워드입니다. '텀블러'에 20만 원이 나갔는데 클릭 300번 동안 구매가 한 건도 없었습니다. 이 키워드를 끄면 바로 흑자로 돌아섭니다.\n반대로 '유어팀 텀블러'는 광고로 17만 원이 남는 키워드입니다.\n\n이번 주 가장 중요한 할 일: '텀블러' 키워드 끄기"
};

// 예시의 날짜별 숫자: 28일 합계에 맞춰 56일치로 편다. 성과 흐름에서 '앞 28일과 견주기'까지 보여 주려고
export function demoDaily(t, until) {
  const N = 56, end = Date.parse(until + "T00:00:00Z"), day = (i) => new Date(end - (N - 1 - i) * 86400000).toISOString().slice(0, 10);
  const wave = Array.from({ length: N }, (_, i) => 1 + 0.16 * Math.sin(i * 2 * Math.PI / 7) + 0.07 * Math.sin(i * 1.9)), sell = Array.from({ length: N }, (_, i) => 1 + 0.3 * Math.sin(i * 2 * Math.PI / 7 + 0.8) + 0.16 * Math.sin(i * 2.6));
  const sum = (a, from) => a.slice(from, from + 28).reduce((s, v) => s + v, 0);
  const out = wave.map((w, i) => {
    const from = i < 28 ? 0 : 28, g = i < 28 ? { cost: 1.07, sales: 0.78, clk: 0.94, conv: 0.77 } : { cost: 1, sales: 1, clk: 1, conv: 1 };
    const a = w / sum(wave, from), b = sell[i] / sum(sell, from), cost = Math.round(t.cost * g.cost * a), sales = Math.round(t.sales * g.sales * b);
    return { date: day(i), cost, sales, clk: Math.round(t.clk * g.clk * a), conv: +(t.conv * g.conv * b).toFixed(2), profit: Math.round(sales * 0.3 - cost) };
  });
  // 반올림으로 생긴 몇 원 · 몇 번 차이는 마지막 날에 얹어 28일 합계와 꼭 맞춘다
  const last = out[N - 1];
  for (const k of ["cost", "sales", "clk", "conv", "profit"]) last[k] = +(last[k] + t[k] - out.slice(28).reduce((s, x) => s + x[k], 0)).toFixed(2);
  return out;
}
const scaleRow = (r, f) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, ["cost", "sales", "real", "profit", "clk", "imp", "conv"].includes(k) && typeof v === "number" ? Math.round(v * f) : v]));
// 요일 표도 날마다 조금씩 다르게(비율은 그대로)
export const demoWeek = (rows) => rows.map((r, i) => scaleRow(r, [1.12, 1.18, 1.06, 0.98, 1.02, 0.84, 0.8][i % 7]));
// 기기 표의 광고비 합이 보고서의 광고비와 맞게
export const demoDevice = (rows, cost) => { const sum = rows.reduce((s, r) => s + r.cost, 0) || 1; const out = rows.map((r) => scaleRow(r, cost / sum));
  if (out.length) out[0].cost += cost - out.reduce((s, r) => s + r.cost, 0); return out; };

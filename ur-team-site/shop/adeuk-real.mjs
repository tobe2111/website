// 아득 상세 페이지의 '진짜 ○○는요' 자료 — 실제 동물 이야기 (키트 코드별).
// 숫자는 널리 알려진 학계 추정치라 모두 '약'을 붙인다. 쇼핑몰 문구에는 가운뎃점을 쓰지 않는다(사장님 규칙).
//   ma: 살던 때(백만 년 전) [처음, 끝] — 시간 여행 막대에 점을 찍는다. lenM: 몸길이(m), '실제의 약 1/N' 계산용 (없으면 생략)
//   note: 추정인 점 안내 · src: 확인한 자료 [이름, 주소] — 이야기 구역 맨 아래에 보인다
//   wiki: [한국어 위키백과 문서, 영어 위키백과 문서] — 검색엔진 구조화 자료(about.sameAs)에만 쓴다
export const REAL = {
  TX: {
    sci: "Tyrannosaurus rex", ko: "티라노사우루스", wiki: ["티라노사우루스", "Tyrannosaurus"],
    intro: "티라노사우루스(Tyrannosaurus rex)는 약 6,800만 년 전부터 6,600만 년 전까지 북아메리카 서부에 살았던 커다란 육식 공룡이에요. 이름은 '폭군 도마뱀 왕'이라는 뜻이에요.",
    when: "약 6,800만~6,600만 년 전", where: "북아메리카 서부", len: "약 12 m", lenM: 12, wt: "약 8톤", food: "고기",
    fun: "이빨 하나가 바나나만 했고, 뼈까지 부술 만큼 무는 힘이 셌어요. 1905년에 이름이 붙었어요.", ma: [68, 66],
  },
  TC: {
    sci: "Triceratops horridus", ko: "트리케라톱스", wiki: ["트리케라톱스", "Triceratops"],
    intro: "트리케라톱스(Triceratops horridus)는 약 6,800만 년 전부터 6,600만 년 전까지 북아메리카에 살았던 초식 공룡이에요. 이름은 '뿔이 셋 달린 얼굴'이라는 뜻이에요.",
    when: "약 6,800만~6,600만 년 전", where: "북아메리카", len: "약 9 m", lenM: 9, wt: "약 6~10톤", food: "식물",
    fun: "티라노사우루스와 같은 때, 같은 곳에 살았어요. 티라노사우루스에게 물린 자국이 남은 화석도 있어요.", ma: [68, 66],
  },
  ST: {
    sci: "Stegosaurus stenops", ko: "스테고사우루스", wiki: ["스테고사우루스", "Stegosaurus"],
    intro: "스테고사우루스(Stegosaurus stenops)는 약 1억 5,500만 년 전부터 1억 5,000만 년 전까지 북아메리카에 살았던 초식 공룡이에요. 이름은 '지붕 도마뱀'이라는 뜻이에요.",
    when: "약 1억 5,500만~1억 5,000만 년 전", where: "북아메리카", len: "약 7~9 m", lenM: 8, wt: "약 3.5~5톤", food: "식물",
    fun: "스테고사우루스와 티라노사우루스 사이의 시간이, 티라노사우루스와 우리 사이의 시간보다 더 길어요. 꼬리 끝 가시는 몸을 지키는 데 썼어요.", ma: [155, 150],
  },
  AK: {
    sci: "Ankylosaurus magniventris", ko: "안킬로사우루스", wiki: ["안킬로사우루스", "Ankylosaurus"],
    intro: "안킬로사우루스(Ankylosaurus magniventris)는 약 6,800만 년 전부터 6,600만 년 전까지 북아메리카에 살았던 초식 공룡이에요. 이름은 '굳은 도마뱀'이라는 뜻이에요.",
    when: "약 6,800만~6,600만 년 전", where: "북아메리카", len: "약 6~8 m", lenM: 7, wt: "약 5~8톤", food: "식물",
    fun: "꼬리 끝에 뼈로 된 곤봉이 있었고, 눈꺼풀까지 뼈 갑옷으로 덮여 있었어요.", ma: [68, 66],
  },
  CA: {
    sci: "Carnotaurus sastrei", ko: "카르노타우루스", wiki: ["카르노타우루스", "Carnotaurus"],
    intro: "카르노타우루스(Carnotaurus sastrei)는 약 7,200만 년 전부터 6,900만 년 전까지 지금의 아르헨티나 파타고니아에 살았던 육식 공룡이에요. 이름은 '고기 먹는 황소'라는 뜻이에요.",
    when: "약 7,200만~6,900만 년 전", where: "남아메리카 아르헨티나", len: "약 8 m", lenM: 8, wt: "약 1.5톤", food: "고기",
    fun: "눈 위에 뿔 두 개가 있었고, 앞발은 티라노사우루스보다도 짧았어요. 피부 자국이 남은 화석도 발견됐어요.", ma: [72, 69],
  },
  GG: {
    sci: "Giganotosaurus carolinii", ko: "기가노토사우루스", wiki: ["기가노토사우루스", "Giganotosaurus"],
    intro: "기가노토사우루스(Giganotosaurus carolinii)는 약 9,900만 년 전부터 9,700만 년 전까지 지금의 아르헨티나에 살았던 거대한 육식 공룡이에요. 이름은 '남쪽의 거대한 도마뱀'이라는 뜻이에요.",
    when: "약 9,900만~9,700만 년 전", where: "남아메리카 아르헨티나", len: "약 12~13 m", lenM: 12.5, wt: "약 6~8톤", food: "고기",
    fun: "티라노사우루스보다 약 3,000만 년 먼저 살아서 둘은 한 번도 만난 적이 없어요. 1995년에 이름이 붙었어요.", ma: [99, 97],
  },
  BQ: {
    sci: "Brachiosaurus altithorax", ko: "브라키오사우루스", wiki: ["브라키오사우루스", "Brachiosaurus"],
    intro: "브라키오사우루스(Brachiosaurus altithorax)는 약 1억 5,400만 년 전부터 1억 5,000만 년 전까지 북아메리카에 살았던 거대한 초식 공룡이에요. 이름은 '팔 도마뱀'이라는 뜻으로, 앞다리가 뒷다리보다 길었어요.",
    when: "약 1억 5,400만~1억 5,000만 년 전", where: "북아메리카", len: "약 18~22 m", lenM: 20, wt: "약 30~50톤", food: "식물",
    fun: "목을 세우면 머리가 4층 건물 높이쯤에 닿았어요.", ma: [154, 150],
  },
  DP: {
    sci: "Diplodocus carnegii", ko: "디플로도쿠스", wiki: ["디플로도쿠스", "Diplodocus"],
    intro: "디플로도쿠스(Diplodocus carnegii)는 약 1억 5,400만 년 전부터 1억 5,200만 년 전까지 북아메리카에 살았던 목이 긴 초식 공룡이에요. 이름은 꼬리뼈 모양에서 온 '두 개의 기둥'이라는 뜻이에요.",
    when: "약 1억 5,400만~1억 5,200만 년 전", where: "북아메리카", len: "약 25 m", lenM: 25, wt: "약 12~15톤", food: "식물",
    fun: "아주 긴 꼬리를 채찍처럼 휘둘러 소리를 냈을지도 몰라요.", ma: [154, 152],
  },
  DN: {
    sci: "Deinonychus antirrhopus", ko: "데이노니쿠스", wiki: ["데이노니쿠스", "Deinonychus"],
    intro: "데이노니쿠스(Deinonychus antirrhopus)는 약 1억 1,500만 년 전부터 1억 800만 년 전까지 북아메리카에 살았던 날렵한 육식 공룡이에요. 이름은 '무서운 발톱'이라는 뜻이에요.",
    when: "약 1억 1,500만~1억 800만 년 전", where: "북아메리카", len: "약 3.4 m", lenM: 3.4, wt: "약 70~100 kg", food: "고기",
    fun: "뒷발에 길이 약 13 cm 의 낫 모양 발톱이 있었어요. 이 공룡 덕분에 새가 공룡에서 나왔다는 생각이 널리 퍼졌어요.", ma: [115, 108],
  },
  QZ: {
    sci: "Quetzalcoatlus northropi", ko: "케찰코아틀루스", wiki: ["케찰코아틀루스", "Quetzalcoatlus"], kind: "공룡이 아니라 익룡이에요",
    intro: "케찰코아틀루스(Quetzalcoatlus northropi)는 공룡이 아니라 익룡이에요. 약 6,800만 년 전부터 6,600만 년 전까지 북아메리카 텍사스 일대에 살았고, 지금까지 알려진 가장 큰 날짐승 가운데 하나예요.",
    when: "약 6,800만~6,600만 년 전", where: "북아메리카 텍사스", len: "날개 편 길이 약 10~11 m", wt: "약 200~250 kg", food: "작은 동물",
    fun: "이름은 아즈텍 신화의 날개 달린 뱀 신 케찰코아틀에서 따왔어요.", ma: [68, 66],
  },
  MM: {
    sci: "Mammuthus primigenius", ko: "털매머드", wiki: ["털매머드", "Woolly mammoth"], kind: "공룡이 아니라 빙하기 포유류예요",
    intro: "털매머드(Mammuthus primigenius)는 공룡이 아니라 빙하기 포유류예요. 약 40만 년 전부터 약 4,000년 전까지 북쪽 유라시아와 북아메리카의 추운 초원에 살았어요.",
    when: "약 40만 년 전부터 약 4,000년 전까지", where: "북쪽 유라시아와 북아메리카", len: "어깨 높이 약 3 m", wt: "약 6톤", food: "풀",
    fun: "이집트에서 피라미드를 쌓던 무렵에도 브란겔섬에는 작은 무리가 살아 있었어요.", ma: [0.4, 0.004],
  },
  SP: {
    sci: "Spinosaurus aegyptiacus", ko: "스피노사우루스", wiki: ["스피노사우루스", "Spinosaurus"],
    intro: "스피노사우루스(Spinosaurus aegyptiacus)는 약 9,900만 년 전부터 9,300만 년 전까지 북아프리카에 살았던 커다란 육식 공룡이에요. 이름은 '가시 도마뱀'이라는 뜻이고, 주로 물고기를 먹었어요.",
    when: "약 9,900만~9,300만 년 전", where: "북아프리카 이집트와 모로코", len: "약 14 m", lenM: 14, wt: "약 7톤", food: "주로 물고기",
    fun: "처음 발견된 화석은 1944년 제2차 세계대전 폭격으로 사라졌어요. 등의 돛은 1.6 m가 넘는 가시뼈로 되어 있었어요.", ma: [99, 93],
    note: "두 발로 선 이 모습은 2022년 연구를 바탕으로 한 추정이에요. 물속에서 얼마나 잘 헤엄쳤는지는 학자마다 의견이 달라요.",
    src: [["Sereno 외, eLife, 2022 (몸길이, 몸무게, 자세)", "https://elifesciences.org/articles/80092"], ["카네기 자연사박물관 (발견과 1944년 폭격)", "https://carnegiemnh.org/the-strange-saga-of-spinosaurus-the-semiaquatic-dinosaurian-superpredator/"]],
  },
  VR: {
    sci: "Velociraptor mongoliensis", ko: "벨로키랍토르", wiki: ["벨로키랍토르", "Velociraptor"],
    intro: "벨로키랍토르(Velociraptor mongoliensis)는 약 7,500만 년 전부터 7,100만 년 전까지 지금의 몽골에 살았던 작은 육식 공룡이에요. 이름은 '빠른 도둑'이라는 뜻이에요.",
    when: "약 7,500만~7,100만 년 전", where: "아시아 몽골", len: "약 2 m", lenM: 2, wt: "약 15~20 kg", food: "고기",
    fun: "영화보다 훨씬 작은 칠면조만 한 크기였고, 몸에 깃털이 있었어요.", ma: [75, 71],
  },
};
REAL.TR = { ...REAL.TX };
REAL.BR = { ...REAL.BQ, pose: "뒷발로 일어선 모습은 학자들이 상상한 자세예요." };
// 고친 상품 이름 (사장님 승인). 주소(slug)는 그대로 둔다.
export const NAME_FIX = { TX: "걷는 티라노사우루스", TR: "포효하는 티라노사우루스", BQ: "네 발로 선 브라키오사우루스", BR: "뒷발로 일어선 브라키오사우루스" };

# 계약서 양식(텍스트) → 전자계약 서식(JSON) 변환기. 입력: 같은 폴더의 forms.json(ur-team-site/data/forms.json) · txt/<드라이브 파일ID>.txt(LibreOffice 로 뽑은 글자). 출력: library.json → public/js/esign-forms/
import json, re, sys, hashlib, os

S = os.path.dirname(os.path.abspath(__file__))
forms = json.load(open(f"{S}/forms.json"))["items"]

CATS = [
  ("근로 · 고용", ["근로", "고용", "파견", "프리랜서", "연봉", "촉탁", "아르바이트", "영업사원", "선수입단"]),
  ("임대차 · 전세", ["임대차", "전세", "임대", "리스", "렌탈", "전대", "대여", "사용대차", "지입", "대부"]),
  ("분양 · 부동산", ["분양", "부동산", "토지", "지상권", "공유물", "교환", "입주", "농업", "농작물"]),
  ("공사 · 하도급", ["공사", "하도급", "하청", "시공", "감리", "설계", "철거", "도장", "인테리어", "하자"]),
  ("가맹 · 대리점 · 지사", ["가맹", "프랜차이즈", "대리점", "총판", "딜러", "판매점", "리셀러", "지점", "지사", "지정점"]),
  ("특허 · 저작권 · 기술", ["특허", "저작", "기술", "라이선스", "상표", "초상권", "판권", "출판", "디자인", "컨텐츠", "콘텐츠", "지적재산", "노하우", "영화화", "극본"]),
  ("동업 · 투자 · 주식", ["동업", "투자", "합작", "주식", "출자", "공동사업", "스톡옵션", "정관", "익명조합", "수익분배", "자금지원"]),
  ("양도 · 합병 · 인수", ["양도", "양수", "합병", "인수", "승계", "M&A", "MnA"]),
  ("금전 · 담보 · 보증", ["금전", "대차", "저당", "질권", "보증", "담보", "채권", "채무", "변제", "증여", "상계"]),
  ("제휴 · 광고 · 마케팅", ["제휴", "광고", "마케터", "마케팅", "협력", "협약", "mou", "MOU", "입점", "에이전트", "후원", "매니지먼트", "매니저", "전속", "방송"]),
  ("매매 · 공급 · 제조", ["매매", "공급", "납품", "구매", "거래", "OEM", "제조", "제작", "주문", "판매", "가공", "금형", "설치"]),
  ("용역 · 위탁 · 대행", ["용역", "위탁", "대행", "컨설팅", "도급", "위임", "경영", "자문", "위촉", "관리", "운영", "유지", "보수", "수리", "정비", "개발", "구축", "운송", "통관", "보관", "청소", "세차", "이사", "여행", "예식", "공연", "중개", "정보제공", "자료제공", "서비스", "업무", "사용계약"]),
  ("각서 · 합의 · 통지", ["각서", "합의", "확약", "약정", "화해", "비밀", "통지", "최고", "해지", "해제", "서약", "청구", "작성방법", "결혼", "부부", "계획서"]),
]
def cat_of(name):
    for n, w in CATS:
        if any(x in name for x in w): return n
    return "그 밖의 계약서 · 서식"

ROLE_WORDS = ["임대인", "임차인", "전대인", "전차인", "매도인", "매수인", "사용자", "근로자", "고용인", "피고용인", "채권자", "채무자", "연대보증인", "보증인",
  "위탁자", "수탁자", "위임인", "수임인", "도급인", "수급인", "발주자", "수급자", "원사업자", "수급사업자", "양도인", "양수인", "증여자", "수증자",
  "통지인", "발신인", "본인", "대리인", "가맹본부", "가맹점사업자", "가맹점", "본사", "대리점", "공급자", "구매자", "판매자", "제조자", "출판권자",
  "저작권자", "저작자", "출판사", "투자자", "회사", "주주", "대여자", "차용인", "차주", "대주", "임치인", "수치인", "운송인", "송하인", "의뢰인", "중개인", "중개업자"]

def clean_name(n):
    n = re.sub(r"\{\{[^}]*\}\}", "", n)                       # 앞서 만든 빈칸이 이름에 섞이지 않게
    n = re.sub(r"(?<![A-Za-z])O+(?![A-Za-z])|O+(?=[가-힣0-9])|(?<=[가-힣0-9])O+", "", n)  # OO 자리 표시 지우기
    n = re.sub(r"[{}\n]", "", n)
    n = re.sub(r"\s+", " ", n).strip(" :·.-,")
    return n[:28]

class Vars:
    def __init__(self): self.seen = {}
    def name(self, label):
        label = clean_name(re.sub(r"[{}()\[\]\"'“”‘’<>]", "", label)) or "빈칸"
        k = self.seen.get(label, 0) + 1
        self.seen[label] = k
        return label if k == 1 else f"{label} {k}"
    def v(self, label): return "{{" + self.name(label) + "}}"

DATE_O = r"(?:20OO|20oo|19OO|OOOO|20\s*)\s*년\s*O{1,2}\s*월\s*O{1,2}\s*일"
DATE_SP = r"(?<![0-9가-힣])(?:20|19)?\s{0,2}(?:\s{2,}|\b)년\s{2,}월\s{2,}일"

PARTICLE = re.compile(r"(은|는|이|가|을|를|의|와|과|에|에게|으로|로|에서)$")
def strip_particle(w):
    return PARTICLE.sub("", w) if len(w) > 2 else w
def label_before(line, pos):
    # 그 자리 앞의 가장 가까운 '항목 이름' (콜론 앞 말, 아니면 바로 앞 한글 낱말)
    head = line[:pos]
    m = re.search(r"([가-힣A-Za-z][가-힣A-Za-z0-9 ·()]{0,20}?)\s*[:：]\s*[^:：]*$", head)
    if m: return strip_particle(re.sub(r"\s+", "", m.group(1)))
    m = re.search(r"([가-힣]{2,10})[^가-힣]*$", head)
    return strip_particle(m.group(1)) if m else ""

def convert_line(line, V):
    # 1) 날짜
    def date_sub(m):
        after = line[m.end():m.end()+4]
        lab = "시작일" if after.lstrip().startswith("부터") else "종료일" if after.lstrip().startswith("까지") else "날짜"
        return V.v(lab)
    line = re.sub(DATE_O, date_sub, line)
    line = re.sub(r"(?:20|19)?\s*년\s{2,}월\s{2,}일|\(\s*년\s+월\s+일\s*\)|\s{2,}년\s{2,}월\s{2,}일", lambda m: " " + V.v("날짜"), line)
    line = re.sub(r"\(?\s{2,}년\s+월(?=\s*(?:부터|분|까지))", lambda m: " " + V.v("년월"), line)
    # 2) 자주 나오는 O 자리
    line = re.sub(r"OO(?:시|도)\s*OO(?:구|군|시)\s*(?:OO(?:동|읍|면|로|길))?\s*(?:OO(?:번지|-OO|호))?", lambda m: V.v("주소"), line)
    line = re.sub(r"OOO-OOOO?-OOOO", lambda m: V.v("전화번호"), line)
    line = re.sub(r"OOOOOO-[O0]{7}", lambda m: V.v("주민등록번호"), line)
    line = re.sub(r"OO\.OO\s*(평방미터|㎡|m2|평)", lambda m: V.v("면적") + " " + m.group(1), line)
    line = re.sub(r"OO은행\s*OO지점", lambda m: V.v("은행·지점"), line)
    line = re.sub(r"(주식회사|㈜|\(주\))\s*O{2,}", lambda m: m.group(1) + " " + V.v("회사명"), line)
    line = re.sub(r"O{2,}\s*(주식회사|㈜|\(주\))", lambda m: V.v("회사명") + " " + m.group(1), line)
    line = re.sub(r"(?<![A-Za-z가-힣])O\s{0,2}O\s{0,2}O(?![A-Za-z가-힣O])", lambda m: V.v(label_before(line, m.start()) or "성명"), line)
    line = re.sub(r"(?<![A-Za-z])O{2,}(?![A-Za-z])", lambda m: V.v(label_before(line, m.start()) or "빈칸"), line)
    line = re.sub(r"(?<![A-Za-z가-힣])O(?=\s*(?:개월|년|월|일|시|분|부|명|회|%|퍼센트|원|층))", lambda m: V.v(label_before(line, m.start()) or "숫자"), line)
    # 3) 공백 빈칸: '금 [빈칸] 원'
    line = re.sub(r"금\s{3,}원", lambda m: "금 " + V.v("금액") + " 원", line)
    line = re.sub(r"(\S)\s{4,}(원|만원|개월|평방미터|㎡|%)", lambda m: m.group(1) + " " + V.v({"원": "금액", "만원": "금액", "개월": "기간", "평방미터": "면적", "㎡": "면적", "%": "비율"}[m.group(2)]) + " " + m.group(2), line)
    # 4) '항목 :' 다음이 비었으면 그 항목 이름으로
    line = re.sub(r"([가-힣A-Za-z][가-힣A-Za-z0-9 ·()]{0,20}?)\s*[:：]\s*$", lambda m: m.group(0).rstrip() + " " + V.v(re.sub(r"\s+", "", m.group(1))), line)
    line = re.sub(r"([가-힣A-Za-z][가-힣A-Za-z0-9 ·()]{0,20}?)\s*[:：]\s{3,}(?=\S)", lambda m: m.group(1).rstrip() + " : " + V.v(re.sub(r"\s+", "", m.group(1))) + "  ", line)
    # 5) 괄호 속 빈칸 ( )
    line = re.sub(r"\(\s{4,}\)", lambda m: "(" + V.v(label_before(line, m.start()) or "빈칸") + ")", line)
    # 6) 남은 긴 공백 덩어리(문장 가운데) → 빈칸
    line = re.sub(r"(?<=[가-힣0-9)])(?<!원)\s{8,}(?=[가-힣(])", lambda m: " " + V.v(label_before(line, m.start()) or "빈칸") + " ", line)
    return line

def tidy(t):
    t = t.replace("﻿", "").replace("\r", "").replace("\t", "    ").replace("　", "  ")
    t = re.sub(r"[  ]+\n", "\n", t)
    t = re.sub(r"^[ \t]*[-=_─━][-=_─━ ]{5,}\s*$", "", t, flags=re.M)
    t = t.translate(str.maketrans({"甲": "갑", "乙": "을", "丙": "병", "丁": "정"}))
    return t

HANJA = {"甲": "갑", "乙": "을", "丙": "병", "丁": "정"}
def find_parties(text, tail, title):
    letters = {}
    for m in re.finditer(r"이하\s*[\"“'‘]?\s*([갑을병정甲乙丙丁])\s*[\"”'’]?\s*(?:이?라|로|으로|라고|이라고)", text):
        ch = HANJA.get(m.group(1), m.group(1))
        if ch in letters: continue
        back = re.sub(r"\s+", "", text[max(0, m.start() - 45):m.start()])
        role = None
        for r in sorted(ROLE_WORDS, key=len, reverse=True):
            if r in back: role = r; break
        letters[ch] = role
    order = [c for c in "갑을병정" if c in letters]
    if order:
        used, out = set(), []
        for c in order:
            r = letters[c]
            out.append(f"{r}({c})" if r and r not in used else c); used.add(r)
        res = out[:4]
    else:
        roles = []
        for line in tail.split("\n"):
            s2 = re.sub(r"[\s\"“”]", "", line)
            for r in sorted(ROLE_WORDS, key=len, reverse=True):
                if s2.startswith(r) or s2[1:].startswith(r):
                    if r not in roles: roles.append(r)
                    break
        res = roles[:4]
    if re.search(r"통지|최고|각서|확약|서약|청구|신청|계획서|작성방법", title):
        return (res or ["작성자"])[:1]
    if not res: res = ["갑", "을"]
    if len(res) == 1: res = res + (["을"] if res[0] == "갑" else ["갑"] if res[0] == "을" else ["상대방"])
    return res

def split_tail(lines):
    # 끝 40% 안에서 마지막 '날짜만 있는 줄' 뒤가 서명 · 당사자 표시 부분
    n = len(lines)
    for i in range(n - 1, int(n * 0.45) - 1, -1):
        s = lines[i].strip()
        if re.fullmatch(r"(서기\s*)?((?:20|19)?[O0-9 ]{0,6}\s*년\s*[O0-9 ]*\s*월\s*[O0-9 ]*\s*일)\.?", s):
            return lines[:i], lines[i + 1:]
    return lines, []

def summary_of(body, title):
    for line in body.split("\n")[1:]:
        s = re.sub(r"\{\{[^}]*\}\}", "○○", line).strip()
        s = re.sub(r"\s+", " ", s)
        if len(s) > 25 and not s.startswith("제"):
            return s[:70] + ("…" if len(s) > 70 else "")
    return title

def fid(name): return "f-" + hashlib.sha1(name.encode()).hexdigest()[:10]

out, warn = [], []
for it in forms:
    f = next((f for f in it["files"] if f["ext"] in ("doc", "docx")), None) or it["files"][0]
    raw = tidy(open(f"{S}/txt/{f['id']}.txt", encoding="utf-8-sig", errors="replace").read())
    lines = raw.split("\n")
    # 같은 문서가 두 번 들어간 경우(앞뒤 반복) 하나만
    half = len(lines) // 2
    if half > 10 and [l.strip() for l in lines[:half] if l.strip()] == [l.strip() for l in lines[half:] if l.strip()]:
        lines = lines[:half]
    body_lines, tail = split_tail(lines)
    tail_text = "\n".join(tail)
    V = Vars()
    first = next((i for i, l in enumerate(body_lines) if l.strip()), 0)
    if body_lines:
        t0 = body_lines[first].strip()
        if re.fullmatch(r"(?:[가-힣()]\s+)+[가-힣()]", t0): t0 = re.sub(r"\s+", "", t0)
        body_lines[first] = re.sub(r"\s{2,}", " ", t0)
    conv = [convert_line(l.rstrip(), V) for l in body_lines]
    body = "\n".join(conv)
    body = re.sub(r"\n{3,}", "\n\n", body).strip("\n")
    body = re.sub(r"[ ]{6,}", "    ", body)
    toks = []
    def keep(m):
        toks.append(m.group(0)); return "\x00" + str(len(toks) - 1) + "\x00"
    body = re.sub(r"\{\{[^{}\n]{1,30}\}\}", keep, body)
    body = body.replace("{", "").replace("}", "")
    body = re.sub(r"\x00(\d+)\x00", lambda m: toks[int(m.group(1))], body)
    title = it["name"]
    parties = find_parties("\n".join(lines), tail_text, title)
    # 맺음말 · 계약일
    if len(body) > 19000:
        body = body[:19000].rsplit("\n", 1)[0] + "\n(…이하 생략 — 원본 양식은 ur-team.com/forms 에서 받을 수 있습니다)"; warn.append(("long", title))
    body += "\n\n계약일: {{계약일}}\n\n위 내용을 증명하기 위하여 당사자는 아래에 전자서명한다."
    vars_ = re.findall(r"\{\{\s*([^}\n]{1,30}?)\s*\}\}", body)
    if len(set(vars_)) > 60: warn.append(("manyvars", title, len(set(vars_))))
    out.append({"id": fid(title), "title": title, "category": cat_of(title), "summary": summary_of(body, title), "parties": parties, "body": body, "source": f["id"]})

json.dump(out, open(f"{S}/library.json", "w"), ensure_ascii=False)
print(len(out), "forms;", round(os.path.getsize(f"{S}/library.json") / 1e6, 2), "MB; warnings", len(warn))
for w in warn[:20]: print(w)
from collections import Counter
print(Counter(len(o["parties"]) for o in out))
print(Counter(tuple(o["parties"]) for o in out).most_common(15))

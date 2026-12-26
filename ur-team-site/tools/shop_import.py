#!/usr/bin/env python3
"""쇼핑몰(shop.ur-team.com) 상품 목록 · 사진 가져오기.

비공개 저장소 dino-kits 의 상품표 · 사진을 읽어, 공개해도 되는 것만 이 사이트로 옮긴다.
  - 상품 정보 → ur-team-site/shop/catalog.json
  - 사진      → ur-team-site/assets/shop/<브랜드>/… (가로 1600 · 640 webp 로 줄임)

옮기지 않는 것: 3D 파일, 구글 드라이브 주소, 업체 주문 메모, 문서 출처 경로.
(이 저장소는 공개라서 손님에게 보여 줄 사진 · 설명만 둔다.)

    python3 ur-team-site/tools/shop_import.py /home/user/dino-kits

가격 · 재고 · 판매 여부는 여기서 정하지 않는다 — 관리자 → 쇼핑몰 탭에서 정한다(배포 없이 바로 바뀜).
"""
import csv, json, os, re, sys
from PIL import Image

KITS = sys.argv[1] if len(sys.argv) > 1 else "/home/user/dino-kits"
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_JSON = os.path.join(ROOT, "shop", "catalog.json")
OUT_IMG = os.path.join(ROOT, "assets", "shop")

CAP = {  # 사진 이름 끝말 → 손님에게 보일 설명
    "museum": "박물관 전시", "대표": "박물관 전시", "studio": "스튜디오", "스튜디오": "스튜디오", "white": "스튜디오",
    "head": "머리 디테일", "tusks": "엄니 디테일", "plinth": "좌대", "클로즈업": "머리 디테일", "legs": "다리 디테일", "tail": "꼬리 디테일",
    "base": "받침판", "rod": "받침봉으로 세운 모습", "봉": "받침봉으로 세운 모습", "pedestal": "좌대", "base_rod": "받침판과 받침봉",
    "console": "콘솔 위", "콘솔": "콘솔 위", "bookshelf": "책장 위", "shelf": "책장 위", "책장": "책장 위",
    "study": "서재", "서재": "서재", "desk": "책상 위", "living": "거실", "spotlight": "조명 아래",
}
# 새 판이 나와 dino-kits 상품 번호가 바뀌어도 쇼핑몰 상품 코드(SKU)는 처음 것을 계속 쓴다 (새 코드 → 처음 코드)
SKU_SAME = {"ADEUK-TX-rev6-8": "ADEUK-TX-rev6-7", "ADEUK-DP-v4-4-3": "ADEUK-DP-v4-4", "ADEUK-BQ-v12-2-1": "ADEUK-BQ-v12", "ADEUK-SP-v4-8": "ADEUK-SP-v4-5",
            "ADEUK-TR-v0-9-5": "ADEUK-TR-v0-9-3", "ADEUK-TR-v0-9-5-140": "ADEUK-TR-v0-9-3-140", "ADEUK-ST-v12-1-140": "ADEUK-ST-v12-140",
            "ADEUK-AK-v1-5r2": "ADEUK-AK-v1-5", "ADEUK-AK-v1-5-140r3": "ADEUK-AK-v1-5-140", "ADEUK-GG-v1-6-1-140": "ADEUK-GG-v1-6-140",
            "ADEUK-ST-v12-1-1": "ADEUK-ST-v12", "ADEUK-VR-v9-5": "ADEUK-VR-v9-3"}
SKIP_PHOTO = ("분해도", "아랫면")
# 상품표의 사진 경로가 옛 판을 가리키지만 쇼핑몰에는 이미 새 판 사진을 넣어 둔 상품: 사진 파일 · 목록을 지금 쇼핑몰 것 그대로 둔다
# (TR 100%: v0.9.5 사진은 dino-kits storage/TR-v0.9.5-shop-viewer 에서 직접 넣음 — 상품표 사진 경로가 v0.9.5 로 바뀌면 이 줄을 지운다)
KEEP_PHOTOS = set()  # 지금 고정할 상품 없음 (TR 은 dino-kits #145 로 상품표가 v0.9.5 사진을 가리킴)
OLD = {}  # 조립 · 출력용 그림은 상세페이지 갤러리에서 뺀다


def photo_key(path):
    """'MM_v5.1_01_museum_spotlight.jpg' → (1, 'museum_spotlight'). 번호가 없으면 맨 뒤로."""
    m = re.search(r"_(\d{2})_([^/]+?)$", os.path.splitext(os.path.basename(path))[0])
    return (int(m.group(1)), m.group(2)) if m else (99, os.path.splitext(os.path.basename(path))[0])


def caption(key):
    """사진 이름 끝말로 설명 찾기 — 통째로, 그다음 '_' 로 나눈 낱말마다(studio_white → 스튜디오)."""
    if key in CAP:
        return CAP[key]
    for w in key.split("_"):
        if w in CAP:
            return CAP[w]
    return ""


def age14(v):
    """아득은 모두 만 14세 이상 (2026-12-27 사장님). 상품표에 빠져 있어도 앞에 붙인다. '도구 없음' 같은 다른 말은 남긴다."""
    v = clean(v)
    return v if "만 14세 이상" in v else ", ".join(x for x in ("만 14세 이상", v) if x)


def clean(s):
    """문서 출처 표시(…md, …txt 등)가 든 괄호를 걷어 낸다."""
    s = str(s or "").strip()
    s = re.sub(r"\s*—\s*\S+\.md\S*.*$", "", s)                      # "— parts_table.md는 …" 꼬리
    s = re.sub(r"^완성 크기 표기 없음 \((.*)\)$", r"\1", s)
    s = re.sub(r"\s*\([^()]*(표기 없음|사장님|채움 \d+%)[^()]*\)", "", s)        # 내부 메모 괄호
    s = re.sub(r",\s*\(?[^,()]*표기 없음\)?", "", s)
    s = re.sub(r",?\s*받침판 이름표", "", s)                               # "(68–66 Ma, 받침판 이름표)" → "(68–66 Ma)"
    s = re.sub(r"\s*\((설명서|대략값)?\)", "", s)
    s = re.sub(r"\s*\([^()]*(zip|줄이지)[^()]*\)", "", s)                  # 공장 주문 · 출력 메모 괄호
    s = re.sub(r"\s+v\d+(\.\d+)+(?=[ ,(]|$)", "", s)                       # '직접 출력 v5.3' 같은 내부 판 번호
    s = re.sub(r"\s*\([^()]*(\.md|\.txt|\.html|STANDARD|요약)[^()]*\)", "", s)
    return s.strip(" ,·")


def slugify(en):
    s = re.sub(r"[^a-z0-9]+", "-", en.lower().replace("%", "")).strip("-")
    return s


def save(src, dst_base, widths=(1600, 640)):
    im = Image.open(src).convert("RGB")
    out = []
    for w in widths:
        r = im if im.width <= w else im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
        p = f"{dst_base}-{w}.webp" if len(widths) > 1 else dst_base + ".webp"
        os.makedirs(os.path.dirname(p), exist_ok=True)
        r.save(p, "WEBP", quality=80 if w > 700 else 76, method=6)
        out.append(r.size)
    return out[0]


def adeuk():
    try:
        OLD.update({r["slug"]: r["photos"] for r in json.load(open(OUT_JSON, encoding="utf-8"))["adeuk"]})
    except (OSError, ValueError, KeyError):
        pass
    P = json.load(open(os.path.join(KITS, "공통/쇼핑몰_상품표/adeuk_products.json"), encoding="utf-8"))
    rows = []
    for p in P:
        if "승인 대기" in p["status"] or not p["photo_paths"]:  # 사장님이 아직 판매를 승인하지 않은 판 · 사진이 없는 판은 싣지 않는다
            continue
        slug = slugify(p["english_name"].replace("(", "").replace(")", ""))
        photos = []
        # 사진 순서는 파일 이름의 두 자리 번호(…_01_museum)로 — 판 번호가 섞인 목록(매머드 v5.0 · v5.1)도 01 박물관 전시가 맨 앞에 오게
        shots = [x for x in p["photo_paths"] if not any(k in x for k in SKIP_PHOTO) and os.path.exists(os.path.join(KITS, x))]
        shots.sort(key=lambda x: (photo_key(x)[0], x))
        if slug in KEEP_PHOTOS and slug in OLD:
            photos, shots = OLD[slug], []
        for i, ph in enumerate(shots):
            src = os.path.join(KITS, ph)
            key = photo_key(ph)[1]
            w, h = save(src, os.path.join(OUT_IMG, "adeuk", slug, f"{i + 1:02d}"))
            photos.append({"f": f"/assets/shop/adeuk/{slug}/{i + 1:02d}", "w": w, "h": h, "cap": caption(key)})
        manual = ""
        if p.get("manual_full_image") and os.path.exists(os.path.join(KITS, p["manual_full_image"])):
            save(os.path.join(KITS, p["manual_full_image"]), os.path.join(OUT_IMG, "adeuk", slug, "manual"), (1600,))
            manual = f"/assets/shop/adeuk/{slug}/manual.webp"
        num = lambda v: float(v) if str(v).replace(".", "", 1).isdigit() else None
        sku = p["product_id"].replace(".", "-").replace("_", "-")
        sku = SKU_SAME.get(sku, sku)  # 판이 바뀌어도 상품 코드는 그대로 — 저장된 판매가 · 주문 · 후기가 끊기지 않게
        rows.append({
            "brand": "adeuk", "sku": sku, "slug": slug,
            "code": p["code"], "ver": p["version"], "big": p["size_variant"] != "기본",
            "name": clean(p["korean_name"]), "en": p["english_name"], "title": p["title"],
            "sci": clean(p["scientific_name_note"]), "scale": clean(p["scale"]).replace(" 예외", ""),
            "dims": [num(p["length_mm"]), num(p["width_mm"]), num(p["height_mm"])], "sizeNote": clean(p["assembled_size_note"]),
            "parts": p["resin_parts_count"], "plate": clean(p["base_plate_size_mm"]), "plateNote": clean(p["base_plate_note"]),
            "pieces": p["total_pieces_incl_plate"], "weight": clean(p["assembled_weight_g"]),
            "pins": p["metal_pins_count"], "pinsDetail": clean(p["metal_pins_detail"]),
            "rods": p["support_rods_count"], "rodsDetail": clean(p["support_rods_detail"]),
            "time": clean(p["assembly_time"]), "age": age14(p["difficulty_or_age"]), "glue": clean(p["glue_needed"]),
            "realLen": clean(p["real_length"]), "era": clean(p["real_era"]),
            "desc": p["description"], "colors": [c.replace("(기본)", "") for c in p["color_options"]],
            "color": p["color_default"].replace("(기본)", ""),
            "ready": p["status"].startswith("판매 중") and bool(photos),  # 판매 가능한 판 (가격은 관리자에서)
            "statusNote": "" if p["status"].startswith("판매 중") else "새 판을 다듬고 있어요",
            "photos": photos, "manual": manual,
        })
    # 기본판 ↔ 140% 판 짝
    by = {(r["code"], r["big"]): r for r in rows}
    for r in rows:
        o = by.get((r["code"], not r["big"]))
        r["pair"] = o["slug"] if o else ""
    return rows


def ondeung_big(src, out, slug):
    """S(1200x1500 사양 카드): 번호 · 이름 · 위에서 본 모양 · 아래 글씨 표(내부 파일 이름)를 바탕색으로 덮고 가운데 조명만 4:5 로.
    H(640x800 불 켠 렌더): 그대로. 결과 <slug>-l.webp(880 폭) · <slug>-m.webp(480 폭) — build-shop.mjs 가 있으면 쓴다."""
    from PIL import Image, ImageDraw
    im = Image.open(src).convert("RGB")
    if im.size == (1200, 1500):
        bg = im.getpixel((20, 700)); dr = ImageDraw.Draw(im)
        dr.rectangle((0, 0, 1200, 175), fill=bg); dr.rectangle((880, 770, 1200, 1100), fill=bg); dr.rectangle((0, 1065, 1200, 1500), fill=bg)
        im = im.crop((210, 110, 990, 1085))
    for suf, w in (("l", 880), ("m", 480)):
        x = im.copy(); x.thumbnail((w, w * 5 // 4))
        x.save(os.path.join(out, f"{slug}-{suf}.webp"), "WEBP", quality=82, method=6)


def ondeung():
    d = os.path.join(KITS, "공통/모델아카이브")
    L = list(csv.DictReader(open(os.path.join(d, "ondeung_ledger.csv"), encoding="utf-8-sig")))
    rows = []
    for x in L:
        if "3D 파일 없음" in x["파일 상태"]:  # 초기 디자인(사진만)은 싣지 않는다
            continue
        code = x["코드"]
        src = os.path.join(d, "사진_온등", code + ".jpg")
        photo = ""
        if os.path.exists(src):
            save(src, os.path.join(OUT_IMG, "ondeung", code.lower()), (600,))
            photo = f"/assets/shop/ondeung/{code.lower()}.webp"
        big = os.path.join(d, "사진_온등_원본", code + ".jpg")  # 드라이브 제품 폴더의 원본 그림 → 4:5 큰 그림 · 카드 그림
        if os.path.exists(big):
            ondeung_big(big, os.path.join(OUT_IMG, "ondeung"), code.lower())
        rows.append({
            "brand": "ondeung", "sku": "ONDEUNG-" + code, "slug": code.lower(), "code": code,
            "series": x["계열"][0], "cat": x["분류"], "name": x["이름"], "desc": x["설명"],
            "size": x["크기 (지름×높이 mm)"], "lid": x["맞는 뚜껑"],
            "ready": False,  # 2026-12 모두 '디자인 완료 · 시험출력 전' — 시험 출력을 마치면 관리자에서 판매를 켠다
            "photo": photo,
        })
    return rows


if __name__ == "__main__":
    a, o = adeuk(), ondeung()
    os.makedirs(os.path.dirname(OUT_JSON), exist_ok=True)
    json.dump({"adeuk": a, "ondeung": o}, open(OUT_JSON, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"아득 {len(a)}개 · 온등 {len(o)}개 → {os.path.relpath(OUT_JSON)}")

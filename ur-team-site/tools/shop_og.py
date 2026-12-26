#!/usr/bin/env python3
"""쇼핑몰 공유용 미리보기 그림 만들기 (카카오톡 · 인스타 · 블로그에 주소를 붙였을 때 뜨는 그림).

상품 사진(assets/shop/…-1600.webp)을 1200 × 630 JPG 로 다시 짠다 → assets/shop/og/<브랜드>-<slug>.jpg
  - 가로 사진: 가운데를 기준으로 꽉 채워 자른다.
  - 세로 · 정사각 사진(일어선 브라키오 · 온등 조명): 자르지 않고, 사진 가장자리 색으로 채운 바탕 가운데에 둔다.
글자는 넣지 않는다(미리보기 아래에 상품 이름 · 설명이 따로 붙는다). WebP 를 못 읽는 앱이 있어 JPG 로 만든다.

    python3 ur-team-site/tools/shop_og.py [상품 주소 …]      (shop_import.py 를 돌린 뒤, 사진이 바뀌었을 때)
"""
import json, os, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "shop", "og")
W, H = 1200, 630
BG = {"adeuk": (21, 19, 15), "ondeung": (243, 237, 226)}


def card(src, dst, brand):
    im = Image.open(src).convert("RGB")
    w, h = im.size
    top = im.convert("L").point(lambda v: 255 * (v > 110)).getbbox()  # 목이 긴 공룡은 꽉 채우면 머리가 잘린다 → 검은 배경이면 통째로
    tall = im.getpixel((3, 3)) < (12, 12, 12) and top and top[1] < h * .115
    if tall:
        im = im.resize((round(w * H / h), H), Image.LANCZOS)
        out = Image.new("RGB", (W, H), im.getpixel((3, 3))); out.paste(im, ((W - im.width) // 2, 0))
    elif w / h >= 1.3:  # 가로 사진 → 꽉 채워 자르기
        s = max(W / w, H / h)
        im = im.resize((round(w * s), round(h * s)), Image.LANCZOS)
        x, y = (im.width - W) // 2, (im.height - H) // 2
        out = im.crop((x, y, x + W, y + H))
    else:  # 세로 · 정사각 → 통째로 가운데
        edge = im.getpixel((3, 3))  # 사진 가장자리 색으로 바탕을 채워 액자 테두리가 안 보이게
        s = min((W - 160) / w, (H - 40) / h)
        im = im.resize((round(w * s), round(h * s)), Image.LANCZOS)
        out = Image.new("RGB", (W, H), edge or BG[brand])
        out.paste(im, ((W - im.width) // 2, (H - im.height) // 2))
    out.save(dst, "JPEG", quality=80, optimize=True, progressive=True)


def main():
    cat = json.load(open(os.path.join(ROOT, "shop", "catalog.json"), encoding="utf-8"))
    os.makedirs(OUT, exist_ok=True)
    n = 0
    for p in cat["adeuk"]:
        if p.get("photos") and (not sys.argv[1:] or p["slug"] in sys.argv[1:]):
            card(os.path.join(ROOT, p["photos"][0]["f"].lstrip("/") + "-1600.webp"), os.path.join(OUT, f"adeuk-{p['slug']}.jpg"), "adeuk"); n += 1
    for p in cat["ondeung"]:
        if p.get("photo") and (not sys.argv[1:] or p["slug"] in sys.argv[1:]):
            card(os.path.join(ROOT, p["photo"].lstrip("/")), os.path.join(OUT, f"ondeung-{p['slug']}.jpg"), "ondeung"); n += 1
    print(f"미리보기 그림 {n}개 → {OUT}")


if __name__ == "__main__":
    main()

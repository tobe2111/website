#!/usr/bin/env python3
"""상자 속 QR 카드용 QR 그림 만들기 → assets/shop/qr/<브랜드>-<slug>.svg

QR 은 https://shop.ur-team.com/k/<브랜드>/<slug>/ (상자 안내 페이지: 조립 그림 · 후기 · 교환 안내)를 연다.
상품이 늘었을 때만 다시 돌린다 (주소는 바뀌지 않으니 이미 인쇄한 카드는 그대로 쓸 수 있다).

    pip install segno   (처음 한 번)
    python3 ur-team-site/tools/shop_qr.py
"""
import json, os
import segno

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "assets", "shop", "qr")
SHOP = "https://shop.ur-team.com"


def main():
    cat = json.load(open(os.path.join(ROOT, "shop", "catalog.json"), encoding="utf-8"))
    os.makedirs(OUT, exist_ok=True)
    n = 0
    for b in ("adeuk", "ondeung"):
        for p in cat[b]:
            q = segno.make(f"{SHOP}/k/{b}/{p['slug']}/", error="m")
            q.save(os.path.join(OUT, f"{b}-{p['slug']}.svg"), kind="svg", scale=1, border=2, xmldecl=False, omitsize=True, svgclass=None, lineclass=None, nl=False, title=f"{p['name']} 상자 안내")
            n += 1
    print(f"QR {n}개 → {OUT}")


if __name__ == "__main__":
    main()

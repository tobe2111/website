#!/usr/bin/env python3
"""아득 목록 카드용 3:2 사진: 첫 사진(어두운 스튜디오)을 잘라 모든 공룡이 칸 안에서 비슷한 크기로 보이게 한다.
혼자 튀는 몇 장은 배경 밝기와 색을 맞춘다(tone). 사진을 새로 그리지 않는다. 세로 사진은 옆 배경만 이어 붙인다. 첫 사진이 바뀌면 다시 돌린다.
  python3 ur-team-site/tools/shop_card.py [상품 주소 …]   →  assets/shop/adeuk/<slug>/card.webp (필요: pillow numpy scipy)"""
import json, os, sys
import numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as nd
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
def tone(im, slug):
    """혼자 튀는 배경만 다른 사진들(검은 배경)과 맞춘다. 뼈는 따뜻한 색, 배경은 차가운 회색이라 색으로 나눈다."""
    a = np.asarray(im).astype(float); lum = a.mean(2); warm = nd.gaussian_filter(a[..., 0] - a[..., 2], .8)
    if slug.startswith("stegosaurus"): lo, hi, k, f = 2, 14, .5, 1.04      # 바닥 전체가 밝은 회색
    elif slug.startswith("brachiosaurus"): lo, hi, k, f = 3, 12, .9, 1.4   # 뼈가 어둡다
    elif slug == "deinonychus": lo, hi, k, f = 0, 1, .55, 1.06             # 갈색 벽
    else: return im
    w = np.clip((warm - lo) / (hi - lo), 0, 1)
    if slug == "deinonychus": w = np.clip((lum - 78) / 62, 0, 1)            # 벽만 어둡게, 그늘진 뼈는 자연스럽게 이어지게
    w = (w * w * (3 - 2 * w))[..., None]
    return Image.fromarray(np.clip((lum[..., None] * .85 + a * .15) * k * np.array([.985, 1, 1.02]) * (1 - w) + a * f * w, 0, 255).astype(np.uint8))
for p in json.load(open(R + "/shop/catalog.json"))["adeuk"]:
    f = p["photos"][0]["f"]
    if sys.argv[1:] and p["slug"] not in sys.argv[1:]: continue
    im = Image.open(R + f + "-1600.webp").convert("RGB"); W, H = im.size
    a = np.asarray(im.resize((640, 640 * H // W))).astype(float); h, w = a.shape[:2]
    lum = a.mean(2); m = (lum > 150) if p["slug"].startswith("spino") else (lum > 150) if f.endswith(("/11", "/31")) else (lum > 95) & (a[..., 0] - a[..., 2] > 4)
    m = nd.binary_opening(m); ys, xs = np.where(m)
    x0, x1 = np.percentile(xs, [.3, 99.7]) / w * W; y0, y1 = np.percentile(ys, [.3, 99.7]) / h * H
    y1 = min(H, y1 + .1 * H)  # 받침판까지
    hh = max((x1 - x0) / .8 * 2 / 3, (y1 - y0) / .84); cx, cy = (x0 + x1) / 2, (y0 + y1) / 2
    if (x1 - x0) / W > .6: hh = H  # 꼬리 끝은 어두워 자로 잘 안 잡힌다: 긴 공룡은 사진 그대로
    if W >= H:
        hh = min(hh, H, W * 2 / 3); ww = hh * 3 / 2
        X = min(max(cx - ww / 2, 0), W - ww); Y = min(max(cy - hh / 2, 0), H - hh)
        out = im.crop((round(X), round(Y), round(X + ww), round(Y + hh)))
    else:  # 세로 사진: 양옆 배경을 이어 붙인다
        hh = min(hh, H); Y = min(max(cy - hh / 2, 0), H - hh); c = im.crop((0, round(Y), W, round(Y + hh))); ww = round(hh * 3 / 2); ox = round(ww / 2 - cx)
        b = np.asarray(c.filter(ImageFilter.GaussianBlur(40))); pad = np.empty((c.height, ww, 3), np.uint8)
        k = np.clip((np.arange(ww) - ox) / W, 0, 1)[None, :, None]; pad[:] = b[:, 30:31] * (1 - k) + b[:, -31:-30] * k  # 왼쪽 끝 색에서 오른쪽 끝 색으로
        pi = Image.fromarray(pad).filter(ImageFilter.GaussianBlur(10)); n = 460  # 이음새를 부드럽게
        mk = np.full((c.height, W), 255, np.uint8); t = np.linspace(0, 1, n); r = (255 * t * t * (3 - 2 * t)).astype(np.uint8); mk[:, :n] = r; mk[:, -n:] = r[::-1]
        pi.paste(c, (ox, 0), Image.fromarray(mk)); out = pi
    out = out.resize((960, 640), Image.LANCZOS)
    (out if f.endswith(("/11", "/31")) else tone(out, p["slug"])).save(f"{R}{os.path.dirname(f)}/card.webp", quality=84, method=6)

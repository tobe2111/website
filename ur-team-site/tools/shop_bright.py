#!/usr/bin/env python3
"""아득 밝은 사진 (2027-01-02 사장님이 고르신 '낮과 밤' 디자인): 이미 있는 밝은 스튜디오 사진(12 또는 32)을 칸 크기에 맞게 자르고,
배경만 따뜻한 돌색으로 가라앉혀 흰 뼈가 또렷하게 보이게 한다. 뼈는 밝기만 조금 올리고 모양은 건드리지 않는다. 새로 그리는 것은 없다. 색을 고르면 전과 같이 색 미리보기 사진(11-c-…)으로 바뀐다.
  python3 ur-team-site/tools/shop_bright.py [상품 주소 …]   →  assets/shop/adeuk/<slug>/day.webp (목록 정사각 900), 상품 화면 첫 사진 day-1600.webp, 큰 사진 day-phone.webp 와 day-wide.webp (필요: pillow numpy scipy)"""
import os, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
B = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets/shop/adeuk/")
SRC = {s: "12" for s in "t-rex-roaring t-rex brachiosaurus-quadruped brachiosaurus-rearing diplodocus stegosaurus spinosaurus ankylosaurus carnotaurus quetzalcoatlus woolly-mammoth triceratops".split()}
SRC |= {s: "32" for s in ("giganotosaurus", "deinonychus", "velociraptor")}
TOP, BOT = np.array([181, 177, 170.]), np.array([206, 202, 195.])  # 배경색: 위, 아래
def sm(x, a, b): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def guided(I, p, r, e):  # 거친 색 지도를 사진의 윤곽에 맞춰 다듬는다 (guided filter)
    f = lambda z: nd.uniform_filter(z, 2 * r + 1); mI, mp = f(I), f(p); a = (f(I * p) - mI * mp) / (f(I * I) - mI * mI + e); return f(a) * I + f(mp - a * mI)
def parts(slug):
    a = np.asarray(Image.open(f"{B}{slug}/{SRC[slug]}-1600.webp").convert("RGB")).astype(float); h, w, _ = a.shape; l = a.mean(2)
    # 배경 추정: 물체를 뺀 자리의 값으로 넓게 흐린 것
    rough = np.median(np.concatenate([l[:, :40], l[:, -40:]], 1), axis=1)[:, None]
    m = nd.binary_dilation(np.abs(nd.gaussian_filter(l, 1) - rough) > 9, iterations=14)
    for _ in range(2):  # 물체 자리는 가까운 배경부터 넓은 배경까지 차례로 메운다. 두 번째는 첫 추정으로 물체를 다시 찾는다
        v = l * ~m; bg = None
        for s in (200, 100, 50, 25):
            k = nd.gaussian_filter((~m).astype(float), s); z = nd.gaussian_filter(v, s) / np.maximum(k, 1e-3)
            t = sm(k, .15, .6); bg = z if bg is None else bg * (1 - t) + z * t
        m = nd.binary_dilation(nd.binary_opening(np.abs(nd.gaussian_filter(l, 1) - bg) > 8), iterations=10)
    # 뼈 지도: 밝은 곳 + 따뜻한 색(배경과 밝기가 같은 다리와 턱은 색으로만 구분된다)
    d = nd.gaussian_filter(l - bg, .6); warm = nd.gaussian_filter(a[..., 0] - a[..., 2], 1.6)
    w = sm(warm, 2.2, 5.5); near = nd.binary_dilation(nd.binary_opening((d > 14) | (warm > 6), iterations=2), iterations=26); w = w * nd.gaussian_filter(near.astype(float), 3) * sm(l, 62, 100)
    g = np.maximum(guided(l, w, 5, 30.), guided(l, w, 14, 60.)); g = sm(g, .3, .72)
    bonem = np.maximum(sm(d, 5, 15) * sm(l, 110, 150), g)
    return a, l, bg, bonem
def bbox(l, bg):
    m = nd.binary_opening(np.abs(l - bg) > 20, iterations=1); ys = np.where(m.sum(1) > 2)[0]; xs = np.where(m.sum(0) > 2)[0]
    return xs.min(), ys.min(), xs.max(), ys.max()
MEM = {}
def make(slug, out, W, H, fw=.9, fh=.82, base=.11, shift=0, q=84):
    if slug not in MEM: MEM.clear(); MEM[slug] = parts(slug)
    a, l, bg, bonem = MEM[slug]; x0, y0, x1, y1 = bbox(l, bg); h, w = l.shape
    d = nd.gaussian_filter(l - bg, .6)
    obj = np.maximum(np.maximum(sm(d, 5, 15), bonem), sm(-d, 26, 60))  # 뼈, 그리고 아주 어두운 받침판과 봉
    shade = np.clip(l / np.maximum(bg, 1), .25, 1.02)           # 그림자는 그대로 살린다
    k = min(W * fw / (x1 - x0), H * fh / (y1 - y0)); sw, sh = W / k, H / k
    X0, Y0 = (x0 + x1) / 2 - shift * sw - sw / 2, y1 + sh * base - sh
    yy = (np.arange(H) + .5) / H
    gx, gy = X0 + (np.arange(W) + .5) / k - .5, Y0 + yy * sh - .5
    pre = max(0, .5 / k - .5) if k < 1 else 0; G = np.meshgrid(gy, gx, indexing="ij")
    def samp(z, cval):
        return nd.map_coordinates(nd.gaussian_filter(z, pre) if pre else z, G, order=1, mode="constant", cval=cval)
    ey = np.minimum(np.arange(h), np.arange(h)[::-1])[:, None]; ex = np.minimum(np.arange(w), np.arange(w)[::-1])[None]
    shade = 1 + (shade - 1) * np.maximum(sm(np.minimum(ey, ex), 0, 90), obj)  # 사진 가장자리에서 그림자가 부드럽게 사라지게
    O, S = samp(obj, 0)[..., None], samp(shade, 1)[..., None]
    S = 1 - (1 - S) * (1 - sm(yy, .88, .985))[:, None, None]                   # 맨 아래 줄은 칸의 바탕색과 똑같이
    bone = np.stack([samp(a[..., i], 0) for i in range(3)], -1)
    bone = np.interp(bone, [0, 60, 120, 190, 235, 255], [0, 54, 120, 213, 250, 255])
    back = (TOP + (BOT - TOP) * sm(yy, .25, .95)[:, None])[:, None, :] * (1 - (1 - S) * 1.1).clip(0, 1.02)
    back = back + np.random.default_rng(1).normal(0, .7, (H, W, 1))            # 띠가 생기지 않게 아주 약한 알갱이
    im = Image.fromarray(np.clip(back * (1 - O) + bone * O, 0, 255).astype(np.uint8))
    im.save(f"{B}{slug}/{out}.webp", quality=q, method=6)
if __name__ == "__main__":
    for s in sys.argv[1:] or SRC:
        make(s, "day", 900, 900, .88, .80, .10)                                # 목록 칸 (정사각)
        P = dict(W=1440, H=1200, fw=.9, fh=.84, base=.09)                      # 상품 화면의 첫 사진
        make(s, "day-1600", **P); Image.open(f"{B}{s}/day-1600.webp").resize((640, 533), Image.LANCZOS).save(f"{B}{s}/day-640.webp", quality=82, method=6)
        if s in ("diplodocus", "spinosaurus", "woolly-mammoth"): make(s, "day-w", 1600, 800, .9, .8, .1)   # 두 칸짜리
        if s == "t-rex-roaring": make(s, "day-lead", 1400, 1400, .9, .8, .1)
        if s in ("t-rex-roaring", "triceratops"):                               # 첫 화면과 아득 화면의 큰 사진
            make(s, "day-phone", 1170, 1230, .93, .84, .1); make(s, "day-wide", 2400, 1080, .5, .8, .12, .2)
        print(s, flush=True)
# 상품 사진 칸의 위아래 빈 곳을 사진 가장자리 색으로 잇는다: shop/photo-edges.json { 사진: [위, 아래] } (build-shop.mjs 가 읽는다)
def edges():
    import json
    R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); E = {}
    L = [x["f"] for p in json.load(open(R + "/shop/catalog.json"))["adeuk"] for x in p["photos"]] + [x["f"] for v in json.load(open(R + "/shop/lifestyle.json")).values() if isinstance(v, list) for x in v if isinstance(x, dict) and "f" in x]
    for f in L:
        q = R + f + "-640.webp"
        if os.path.exists(q):
            a = np.asarray(Image.open(q).convert("RGB")); E[f] = ["#%02x%02x%02x" % tuple(int(v) for v in np.median(z.reshape(-1, 3), 0)) for z in (a[:4], a[-4:])]
    json.dump(E, open(R + "/shop/photo-edges.json", "w"), ensure_ascii=False, indent=0, sort_keys=True); print(len(E), "장")
if __name__ == "__main__" and not sys.argv[1:]: edges()

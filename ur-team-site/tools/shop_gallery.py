#!/usr/bin/env python3
"""아득 갤러리 사진 (2027-01-02 사장님 '더 고급지게'): 사이트의 보기 전용 모형(assets/models/*.bin)을
한 가지 조명으로 찍는다. 모형은 조립한 제품 모양 그대로이고, 여기서 모양을 바꾸지 않는다. 사진 설명은 '스튜디오', 상품 화면의 '실물 촬영이 아니라…' 안내는 그대로 둔다.

    python3 tools/shop_gallery.py 작업폴더 [공룡 이름 …]     사진 만들기 (이미 있는 것은 건너뜀, 한 장 20~90초). bpy 필요
    python3 tools/shop_gallery.py --import 작업폴더          webp 로 줄여 assets/shop/adeuk/<공룡>/lux-* 에 넣기
    python3 tools/shop_gallery.py --edges                    사진 가장자리 색 shop/photo-edges.json 다시 만들기

  lux-hero(첫 화면과 목록의 큰 사진, PC), lux-phone(휴대폰), lux-tile 과 -600(목록 칸 4:5), lux-wide(두 칸), lux-1600 과 -640(상품 첫 사진 6:5), lux-c-<색>-1600(색 고르기), lux-name(이름을 새긴 받침판 가까이), lux-back(반대쪽 모습)
  공룡과 받침판 전체가 box 안에 들어오게 카메라가 저절로 맞추므로 잘리지 않는다."""
import glob, json, math, os, struct, sys, time
import numpy as np
R = os.path.dirname(os.path.dirname(os.path.abspath(__file__))); MODELS = R + "/assets/models"
# 모형: (상품 주소 이름, 돌려 세운 각도)
M = {"tr": ("t-rex-roaring", 24), "trex": ("t-rex", 30), "trice": ("triceratops", 30), "quetzal": ("quetzalcoatlus", 20), "diplo": ("diplodocus", 20), "raptor": ("velociraptor", 26), "gg": ("giganotosaurus", 32),
     "stego": ("stegosaurus", 25), "spino": ("spinosaurus", 22), "mammoth": ("woolly-mammoth", 28), "ankylo": ("ankylosaurus", 30), "carno": ("carnotaurus", 32), "deino": ("deinonychus", 25), "brachiot": ("brachiosaurus-quadruped", 20), "brachiotrear": ("brachiosaurus-rearing", 20)}
HERO, WIDE = ("tr", "trice"), ("diplo", "spino", "mammoth")
# 이름: 너비, 높이, 공룡이 들어갈 자리 [왼, 위, 오른, 아래], 샘플, [저장 이름, 너비, 품질]
SHOT = {"hero": (2400, 1084, [.43, .13, .94, .88], 48, [("lux-hero", 2400, 84)]), "phone": (1170, 1860, [.045, .36, .955, .80], 48, [("lux-phone", 1170, 84)]),
        "tile": (1000, 1250, [.07, .13, .93, .755], 48, [("lux-tile", 1000, 84), ("lux-tile-600", 500, 82)]), "main": (1440, 1200, [.06, .13, .94, .87], 48, [("lux-1600", 1440, 85), ("lux-640", 640, 80)]), "wide": (1440, 900, [.07, .1, .93, .78], 48, [("lux-wide", 1440, 84)]),
        "name": (1200, 1000, [.07, .32, .93, .88], 26, [("lux-name-1600", 1200, 84), ("lux-name-640", 640, 80)]), "back": (1200, 1000, [.06, .13, .94, .87], 26, [("lux-back-1600", 1200, 84), ("lux-back-640", 640, 80)])}
COL = {"white": (.74, .715, .665), "natural": (.74, .66, .53), "ivory": (.78, .60, .29), "grey": (.20, .20, .195), "black": (.016, .016, .017), "fossil": (.115, .064, .034)}

def load(name):
    b = open(f"{MODELS}/{name}.bin", "rb").read(); n, m = struct.unpack("<II", b[:8]); h = np.frombuffer(b, "<f4", 6, 8)
    v = (np.frombuffer(b, "<u2", n * 3, 32).reshape(-1, 3) * h[3:] + h[:3]).astype("f8"); l = np.frombuffer(b, "u1", n, 32 + n * 6)
    f = np.frombuffer(b, "<u2", m * 3, 32 + n * 7 + n % 2).reshape(-1, 3).astype(int)
    zs = lambda k: v[l == k][:, 2].mean() if (l == k).any() else None
    bone = v[l < 4]; mid = (bone[:, 2].min() + bone[:, 2].max()) / 2
    d = (1 if zs(0) >= mid else -1) if zs(0) is not None else ((-1 if zs(3) >= mid else 1) if zs(3) is not None else 1)
    # 파일: y 위, z 앞뒤 (cm) → 블렌더: z 위, 머리는 -x (화면 왼쪽)
    w = np.stack([-d * v[:, 2], d * -v[:, 0], v[:, 1]], 1) * .1; w[:, 2] -= w[:, 2].min()
    return w, l, f

def mat(name, **k):
    m = bpy.data.materials.new(name); m.use_nodes = True; p = m.node_tree.nodes["Principled BSDF"]
    for a, x in k.items(): p.inputs[a.replace("_", " ")].default_value = x
    return m

def obj(name, v, f, m, smooth):
    me = bpy.data.meshes.new(name); me.from_pydata(v.tolist(), [], f.tolist()); me.validate(); me.materials.append(m)
    o = bpy.data.objects.new(name, me); S.collection.objects.link(o)
    me.polygons.foreach_set("use_smooth", [smooth] * len(me.polygons)); return o

def part(v, l, f, ks):
    keep = np.isin(l[f[:, 0]], ks); g = f[keep]; u, inv = np.unique(g, return_inverse=True); return v[u], inv.reshape(-1, 3)

def area(loc, tgt, size, power, col=(1, 1, 1), shape=None, sy=None, spread=180):
    d = bpy.data.lights.new("a", "AREA"); d.energy = power; d.size = size; d.color = col; d.spread = math.radians(spread)
    if sy: d.shape = "RECTANGLE"; d.size_y = sy
    o = bpy.data.objects.new("a", d); S.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); return o

def spot(loc, tgt, deg, power, soft, blend=1, col=(1, 1, 1)):
    d = bpy.data.lights.new("s", "SPOT"); d.energy = power; d.spot_size = math.radians(deg); d.spot_blend = blend; d.shadow_soft_size = soft; d.color = col
    o = bpy.data.objects.new("s", d); S.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat("-Z", "Y").to_euler(); return o

def cyc(m, back, R=3.0):
    pr = [(-60, 0)] + [(back - R, 0)] + [(back - R + R * math.sin(a), R - R * math.cos(a)) for a in np.linspace(0, math.pi / 2, 40)[1:]] + [(back, 60)]
    v = []; f = []
    for i, (y, z) in enumerate(pr): v += [(-90, y, z), (90, y, z)]
    for i in range(len(pr) - 1): f.append((2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2))
    return obj("cyc", np.array(v, float), np.array(f), m, True)

def shot(j):
    for o in list(bpy.data.objects): bpy.data.objects.remove(o)
    for m in list(bpy.data.meshes): bpy.data.meshes.remove(m)
    v, l, f = load(j["model"]); c = j.get("color", "white")
    yaw = math.radians(j.get("yaw", 28)); R = np.array([[math.cos(yaw), -math.sin(yaw), 0], [math.sin(yaw), math.cos(yaw), 0], [0, 0, 1]]); ctr = (v.min(0) + v.max(0)) / 2; ctr[2] = 0
    v = (v - ctr) @ R.T; size = max(np.ptp(v[:, 0]), np.ptp(v[:, 2]) * 1.15); v *= 6.0 / size; top = v[:, 2].max()
    if c == "clear": bm = mat("bone", Base_Color=(.93, .95, .95, 1), Roughness=.12, IOR=1.5, Transmission_Weight=.92)
    else: bm = mat("bone", Base_Color=(*COL[c], 1), Roughness=.46 if c != "black" else .38, Subsurface_Weight=.08 if c in ("white", "natural", "ivory") else 0, Subsurface_Scale=.03, Subsurface_Radius=(1, .86, .7), Specular_IOR_Level=.42)
    obj("bone", *part(v, l, f, [0, 1, 2, 3]), bm, True)
    if (l == 4).any(): obj("rod", *part(v, l, f, [4]), mat("rod", Base_Color=(.62, .62, .62, 1), Metallic=1, Roughness=.24), True)
    pm = mat("plate", Base_Color=(.0125, .012, .0115, 1), Roughness=.5, Specular_IOR_Level=.4); obj("plate", *part(v, l, f, [5]), pm, False)
    bg = j.get("bg", (.36, .335, .295)); cyc(mat("cyc", Base_Color=(*bg, 1), Roughness=.9, Specular_IOR_Level=.1), 9.0)
    # 조명: 왼쪽 위 큰 창 같은 빛(주), 뒤 오른쪽 가장자리 빛, 배경에 번지는 둥근 빛, 아주 약한 채움
    t = (0, 0, top * .45); g = j.get("gain", 1)
    area((-6.5, -1.2, top + 7.5), t, 4.4, 1150 * g, (1, .955, .89), spread=90)
    rim = area((8, 5, top + 4), t, 5, 260 * g, (1, .94, .86), sy=7, spread=120)
    area((.5, 7.5, top + 8), t, 5, 900 * g, (1, .97, .93), spread=110)
    area((3, -14, 2.5), t, 8, 55 * g, (.95, .97, 1))
    spot((j.get("bx", -1.5) - 5, -5, 19), (j.get("bx", -1.5), 9, top * .55), 74, 5200 * g, 4, 1, (1, .95, .88))
    W = bpy.data.worlds.get("w") or bpy.data.worlds.new("w"); S.world = W; W.use_nodes = True; W.node_tree.nodes["Background"].inputs[0].default_value = (.55, .58, .62, 1); W.node_tree.nodes["Background"].inputs[1].default_value = .025
    lc = bpy.data.collections.get('rim') or bpy.data.collections.new('rim')
    for n in ('bone', 'rod', 'plate'):
        if n in bpy.data.objects: lc.objects.link(bpy.data.objects[n])
    rim.light_linking.receiver_collection = lc  # 가장자리 빛은 물건에만 닿는다 (바닥에 떨어진 그림자가 생기지 않게)
    # 카메라: 공룡과 받침판 전체가 box 안에 들어오게 거리와 위치를 맞춘다 (절대 잘리지 않게)
    cd = bpy.data.cameras.new("c"); cam = bpy.data.objects.new("c", cd); S.collection.objects.link(cam); S.camera = cam; cd.lens = j.get("lens", 85); cd.sensor_fit = "HORIZONTAL"; cd.sensor_width = 36; cd.clip_end = 500
    w, h = j["w"], j["h"]; p = math.radians(j.get("pitch", 9)); fw = Vector((0, math.cos(p), -math.sin(p))); rt = Vector((1, 0, 0)); up = rt.cross(fw)
    L, T, Rr, B = j.get("box", [.08, .12, .92, .86]); k = cd.lens / 36; D = 20.0; off = np.zeros(2); V = v; a = np.array
    if j.get("focus"):  # 가까이 찍기: 물건 안의 상자 [왼, 오른, 아래, 위] (0~1) 만 화면에 맞춘다
        x0, x1, z0, z1 = j["focus"]; mn = v.min(0); bb = np.ptp(v, 0); q = (v - mn) / np.where(bb > 0, bb, 1); V = v[(q[:, 0] >= x0) & (q[:, 0] <= x1) & (q[:, 2] >= z0) & (q[:, 2] <= z1)]
    for _ in range(30):
        pos = (V.mean(0) if j.get("focus") else a([0, 0, top * .5])) - a(fw) * D; q = V - pos; z = q @ a(fw); x = q @ a(rt) / z * k; y = q @ a(up) / z * k
        ex, ey = np.ptp(x), np.ptp(y); s = max(ex / (Rr - L), ey / ((B - T) * h / w)); D *= s
    cx = (x.min() + x.max()) / 2; cy = (y.min() + y.max()) / 2
    if j.get("foot"): cy = y.min() + ((B - T) * h / w) / 2  # 받침판 바닥을 box 아래에 맞춘다
    cam.matrix_world = Matrix((( *rt, ), ( *up, ), ( *(-fw), ))).transposed().to_4x4(); cam.location = pos
    cd.shift_x = cx - ((L + Rr) / 2 - .5); cd.shift_y = cy - ((.5 - (T + B) / 2) * h / w)
    if j.get("fstop"): cd.dof.use_dof = True; cd.dof.focus_distance = float((V.mean(0) - pos) @ a(fw)) - .25; cd.dof.aperture_fstop = j["fstop"]
    S.render.resolution_x, S.render.resolution_y = w, h; S.render.resolution_percentage = j.get("pct", 100)
    S.render.engine = "CYCLES"; C = S.cycles; C.device = "CPU"; C.samples = j.get("samples", 96); C.use_adaptive_sampling = True; C.adaptive_threshold = .03; C.use_denoising = True; C.denoiser = "OPENIMAGEDENOISE"
    C.max_bounces = 8 if c != "clear" else 14; C.diffuse_bounces = 4; C.glossy_bounces = 4; C.transmission_bounces = 12; C.caustics_reflective = C.caustics_refractive = False
    S.view_settings.view_transform = "AgX"; S.view_settings.look = j.get("look", "AgX - Medium High Contrast"); S.view_settings.exposure = j.get("expo", 0)
    S.render.image_settings.file_format = "PNG"; S.render.filepath = j["out"]; t0 = time.time(); bpy.ops.render.render(write_still=True); print(j["out"], round(time.time() - t0, 1), "s", flush=True)


# 상품 사진 칸의 위아래 빈 곳을 사진 가장자리 색으로 잇는다: shop/photo-edges.json { 사진: [위, 아래] } (build-shop.mjs 가 읽는다)
def edges():
    from PIL import Image
    E = {}
    L = [x["f"] for p in json.load(open(R + "/shop/catalog.json"))["adeuk"] for x in p["photos"]] + [x["f"] for v in json.load(open(R + "/shop/lifestyle.json")).values() if isinstance(v, list) for x in v if isinstance(x, dict) and "f" in x]
    for f in L:
        q = R + f + "-640.webp"
        if os.path.exists(q):
            a = np.asarray(Image.open(q).convert("RGB")); E[f] = ["#%02x%02x%02x" % tuple(int(v) for v in np.median(z.reshape(-1, 3), 0)) for z in (a[:4], a[-4:])]
    json.dump(E, open(R + "/shop/photo-edges.json", "w"), ensure_ascii=False, indent=0, sort_keys=True); print(len(E), "장")

def jobs(out, only):
    J = []
    for m, (slug, yaw) in M.items():
        if only and slug not in only: continue
        def add(n, k, **x): w, h, box, s, _ = SHOT[k]; J.append({"model": m, "out": f"{os.path.abspath(out)}/{slug}_{n}.png", "w": w, "h": h, "box": box, "samples": s, "yaw": yaw, **x})
        for k in ("hero", "phone") * (m in HERO) + ("wide",) * (m in WIDE) + ("tile", "main"): add(k, k)
        add("name", "name", yaw=165, pitch=24, focus=[0, 1, 0, .001], fstop=1.4); add("back", "back", yaw=180 - yaw, pitch=12)
        for c in ("natural", "ivory", "grey", "black", "clear", "fossil"): add("main_" + c, "main", color=c, w=1000, h=833, samples=32)
    return J

def imp(out):
    from PIL import Image
    for f in sorted(glob.glob(out + "/*.png")):
        slug, _, k = os.path.basename(f)[:-4].partition("_"); im = Image.open(f).convert("RGB")
        for n, w, q in SHOT[k][4] if k in SHOT else [(f"lux-c-{k[5:]}-1600", 1000, 83)]:
            (im if im.width == w else im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)).save(f"{R}/assets/shop/adeuk/{slug}/{n}.webp", "WEBP", quality=q, method=6)
    print("넣음")

if __name__ == "__main__":
    a = sys.argv[1:]
    if a[:1] == ["--edges"]: edges()
    elif a[:1] == ["--import"]: imp(a[1])
    elif a:
        import bpy
        from mathutils import Matrix, Vector
        S = bpy.context.scene; os.makedirs(a[0], exist_ok=True)
        for j in jobs(a[0], a[1:]):
            if not os.path.exists(j["out"]): shot(j)
    else: print(__doc__)

// 무료 3D 만들기 도구들이 같이 쓰는 모양 만들기: 매끈한 윤곽 따기 · 키링 · 로고 · QR · 상자 · 기어 · 도면 세우기.
// 계산은 Manifold(Apache-2.0, /assets/vendor/manifold/)가 한다. 만든 모델은 늘 막혀 있다(구멍 · 겹친 면 없음).
// 화면(document)을 쓰지 않아 node 로도 시험한다: tools/solid.test.mjs
(() => {
  const root = globalThis, S = (root.P3S = {});
  const C = (M) => M.CrossSection, F = (M) => M.Manifold, TAU = Math.PI * 2;
  const seg = (r) => Math.max(24, Math.min(180, Math.ceil(TAU / Math.acos(Math.max(0.5, 1 - 0.01 / Math.max(0.02, r))) / 4) * 4)); // 원이 0.01 mm 안으로 맞게

  // ── 불러오기 · 메모리 정리 ──
  let bag = null, ready = null;
  S.wrap = (M) => { // 계산 중에 생긴 것을 모아 두었다가 한꺼번에 지운다 (안 지우면 값을 바꿀 때마다 메모리가 쌓인다)
    if (M._p3) return M; M._p3 = 1; if (M.setup) M.setup();
    for (const K of [M.CrossSection, M.Manifold]) for (const o of [K, K.prototype]) for (const n of Object.getOwnPropertyNames(o)) {
      const f = Object.getOwnPropertyDescriptor(o, n).value; if (typeof f !== "function" || /^(constructor|delete|deleteLater|clone|isDeleted|isAliasOf|prototype)$/.test(n)) continue;
      o[n] = function (...a) { const r = f.apply(this, a), put = (v) => { if (bag && v && (v instanceof M.CrossSection || v instanceof M.Manifold)) bag.push(v); }; Array.isArray(r) ? r.forEach(put) : put(r); return r; };
    }
    return M;
  };
  S.run = (M, fn) => { const old = bag; bag = []; try { return fn(M); } finally { for (const v of new Set(bag)) try { v.delete(); } catch (e) {} bag = old; } };
  S.load = () => ready || (ready = import("/assets/vendor/manifold/manifold.js").then((m) => m.default({ locateFile: (f) => "/assets/vendor/manifold/" + f })).then(S.wrap).catch((e) => { ready = null; throw e; }));
  S.mesh = (m) => {
    const g = m.simplify(0.0005).getMesh(), n = g.numProp, v = g.vertProperties, pos = new Float32Array((v.length / n) * 3);
    for (let i = 0, k = 0; i < v.length; i += n) { pos[k++] = v[i]; pos[k++] = v[i + 1]; pos[k++] = v[i + 2]; }
    return { pos, idx: new Uint32Array(g.triVerts) };
  };

  // ── 그림(칸마다 0~1) → 매끈한 윤곽 ── f 는 W×H, 한 칸 = c mm. 0.5 를 지나는 자리를 칸 사이에서 찾아 잇는다
  S.trace = (f, W, H, c) => {
    const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : f[y * W + x]), next = new Map(), pt = new Map();
    const key = (x, y, v) => ((y + 1) * (W + 2) + x + 1) * 2 + v; // v: 0 가로 변, 1 세로 변
    const cross = (x, y, v) => { const k = key(x, y, v); if (!pt.has(k)) { const a = at(x, y), b = v ? at(x, y + 1) : at(x + 1, y), t = Math.min(0.98, Math.max(0.02, (0.5 - a) / (b - a || 1))); pt.set(k, v ? [x, y + t] : [x + t, y]); } return k; };
    for (let y = -1; y < H; y++) for (let x = -1; x < W; x++) {
      const a = at(x, y), b = at(x + 1, y), d = at(x + 1, y + 1), e = at(x, y + 1), q = (a >= 0.5 ? 1 : 0) | (b >= 0.5 ? 2 : 0) | (d >= 0.5 ? 4 : 0) | (e >= 0.5 ? 8 : 0); if (q === 0 || q === 15) continue;
      const T = () => cross(x, y, 0), R = () => cross(x + 1, y, 1), B = () => cross(x, y + 1, 0), L = () => cross(x, y, 1), go = (p, r) => next.set(p, r);
      // 한 방향으로만 이어 간다 (맨 끝에서 뒤집어 바깥 윤곽이 반시계가 된다)
      switch (q) { case 1: go(T(), L()); break; case 2: go(R(), T()); break; case 3: go(R(), L()); break; case 4: go(B(), R()); break; case 6: go(B(), T()); break; case 7: go(B(), L()); break; case 8: go(L(), B()); break; case 9: go(T(), B()); break; case 11: go(R(), B()); break; case 12: go(L(), R()); break; case 13: go(T(), R()); break; case 14: go(L(), T()); break;
        case 5: if ((a + b + d + e) / 4 >= 0.5) { go(T(), R()); go(B(), L()); } else { go(T(), L()); go(B(), R()); } break;
        case 10: if ((a + b + d + e) / 4 >= 0.5) { go(L(), T()); go(R(), B()); } else { go(R(), T()); go(L(), B()); } break; }
    }
    const out = [];
    while (next.size) { const s = next.keys().next().value, r = []; let k = s; while (next.has(k)) { const n = next.get(k); next.delete(k); r.push(k); k = n; } if (r.length > 2) out.push(r.map((q) => { const p = pt.get(q); return [(p[0] + 0.5) * c, (H - p[1] - 0.5) * c]; }).reverse()); }
    return out;
  };
  const area = (r) => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += r[j][0] * r[i][1] - r[i][0] * r[j][1]; return s / 2; };
  S.area = area;
  const EMPTY = "모양이 비어 있습니다";
  // 윤곽들 → 단면. 아주 작은 점(얼룩)은 버린다
  S.section = (M, polys, tol = 0.012, speck = 0.04) => { const p = polys.filter((r) => Math.abs(area(r)) > speck); if (!p.length) throw new Error(EMPTY); const s = C(M).evenOdd(p).simplify(tol); if (s.isEmpty()) throw new Error(EMPTY); return s; };
  const box2 = (s) => { const b = s.bounds(); return { x0: b.min[0], y0: b.min[1], x1: b.max[0], y1: b.max[1], w: b.max[0] - b.min[0], h: b.max[1] - b.min[1] }; };
  const rrect = (M, x0, y0, x1, y1, r) => { const w = x1 - x0, h = y1 - y0; r = Math.max(0, Math.min(r, w / 2 - 0.01, h / 2 - 0.01)); const q = C(M).square([w - 2 * r, h - 2 * r]).translate([x0 + r, y0 + r]); return r > 0.01 ? q.offset(r, "Round", 2, seg(r)) : q; };
  const ex = (s, z0, z1) => s.extrude(z1 - z0).translate([0, 0, z0]);
  const fill = (M, s) => { const p = s.toPolygons().filter((r) => area(r) > 0); return C(M).nonZero(p); }; // 안쪽 구멍 메우기
  // 겉 모서리를 살짝 깎아 세운다 (볼록한 모양만). bot · top = 깎는 크기 mm
  const bev = (M, s, z0, z1, bot, top) => { const a = [], th = 0.01; if (bot) a.push(ex(s.offset(-bot, "Miter"), z0, z0 + th)); a.push(ex(s, z0 + bot, z1 - top)); if (top) a.push(ex(s.offset(-top, "Miter"), z1 - th, z1)); return a.length > 1 ? F(M).hull(a) : a[0]; };
  const part = (id, m) => { const st = m.status(); if (st !== "NoError" || m.isEmpty()) throw new Error(EMPTY); return { id, ...S.mesh(m) }; };

  // ── 판 위의 무늬 (키링 · 명판 · 도장이 같이 쓴다) ──
  function onPlate(M, plate, art, o) {
    const { base, raise, down, two } = o;
    if (down) { const d = Math.min(raise, base - 0.6), cut = ex(art, base - d, base + 1), p = ex(plate, 0, base).subtract(cut); return two ? [part("plate", p), part("art", ex(art.intersect(plate), base - d, base))] : [part("one", p)]; }
    const a = art.intersect(plate); return two ? [part("plate", ex(plate, 0, base)), part("art", ex(a, base, base + raise))] : [part("one", ex(plate, 0, base).add(ex(a, base, base + raise)))];
  }
  // 키링 · 명판: polys = 글자 윤곽(mm). shape: key 둥근 네모 + 고리, plate 둥근 네모, out 글자 모양을 따라간 테두리 + 고리
  S.keychain = (M, o) => S.run(M, () => {
    const art = S.section(M, o.polys), b = box2(art), p = o.pad, y = (b.y0 + b.y1) / 2; let plate;
    if (o.shape === "out") { plate = fill(M, art.offset(p, "Round", 2, seg(p))); if (plate.decompose().length > 1) { const j = Math.min(b.h * 0.42, 6); plate = plate.add(rrect(M, b.x0, y - j / 2, b.x1, y + j / 2, j / 2)); plate = fill(M, plate); } } // 떨어진 글자는 가운데 띠로 잇는다
    else plate = rrect(M, b.x0 - p, b.y0 - p, b.x1 + p, b.y1 + p, Math.min(4, (b.h + 2 * p) / 2));
    if (o.shape !== "plate") { const R = 5, h = 2.4, cx = b.x0 - p - R * 0.62; plate = plate.add(C(M).circle(R, seg(R)).translate([cx, y])).add(rrect(M, cx, y - R * 0.8, b.x0 + 0.2, y + R * 0.8, 0)).subtract(C(M).circle(h, seg(h)).translate([cx, y])); }
    return onPlate(M, plate, art, o);
  });
  // 로고: 가로 크기 w(mm)에 맞춘 뒤 명판 · 도장 · 쿠키 틀 · 로고만
  S.logo = (M, o) => S.run(M, () => {
    let art = S.section(M, o.polys, 0.0001, 0), b = box2(art); const k = o.w / b.w; art = art.translate([-b.x0, -b.y0]).scale([o.shape === "stamp" ? -k : k, k]).simplify(0.015); b = box2(art);
    const bits = art.toPolygons().filter((r) => Math.abs(area(r)) > 0.06); if (!bits.length) throw new Error(EMPTY); art = C(M).evenOdd(bits); b = box2(art);
    if (o.shape === "logo") return [part("one", ex(art, 0, o.raise))];
    if (o.shape === "cutter") { const s = fill(M, art).offset(0.4, "Round", 2, 48).offset(-0.4, "Round", 2, 48), q = 96, wall = s.offset(o.wall, "Round", 2, q).subtract(s), wing = s.offset(o.wall + 4, "Round", 2, q).subtract(s); return [part("one", ex(wing, 0, 2).add(ex(wall, 0, o.cutH)))]; }
    const p = o.pad, plate = rrect(M, b.x0 - p, b.y0 - p, b.x1 + p, b.y1 + p, Math.min(4, b.w / 4, b.h / 4));
    return onPlate(M, plate, art, { base: o.shape === "stamp" ? Math.max(o.base, 5) : o.base, raise: o.raise, two: o.two && o.shape === "plate" });
  });
  // QR: Q = 칸 표(참/거짓), size = QR 판 한 변, label = 아래 글자 윤곽(가운데 정렬은 여기서)
  S.qr = (M, o) => S.run(M, () => {
    const Q = o.Q, N = Q.length, quiet = 2, mod = o.size / (N + quiet * 2), g = Math.min(0.02, mod / 50), rects = [], lab = o.label && o.label.length ? Math.max(6, o.size * 0.16) : 0;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (Q[y][x]) { let e = x; while (e + 1 < N && Q[y][e + 1]) e++; const X0 = (x + quiet) * mod - g, X1 = (e + 1 + quiet) * mod + g, Y1 = o.size - (y + quiet) * mod + g, Y0 = o.size - (y + 1 + quiet) * mod - g; rects.push([[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1]]); x = e; }
    let art = C(M).nonZero(rects), plate = rrect(M, 0, -lab, o.size, o.size, 3);
    if (lab) { let t = S.section(M, o.label), b = box2(t); const k = Math.min((lab * 0.5) / b.h, (o.size * 0.86) / b.w); t = t.translate([-(b.x0 + b.x1) / 2, -(b.y0 + b.y1) / 2]).scale([k, k]).translate([o.size / 2, -lab * 0.44 + mod * 0.6]); art = art.add(t); }
    if (o.shape === "key") { const cx = o.size / 2, cy = o.size + 2.6; plate = plate.add(C(M).circle(5.4, seg(5.4)).translate([cx, cy])).add(rrect(M, cx - 5.4, o.size - 3, cx + 5.4, cy, 0)).subtract(C(M).circle(2.4, seg(2.4)).translate([cx, cy])); }
    return onPlate(M, plate, art, o);
  });

  // ── 맞춤 상자 ── 안쪽 치수 x · y · z, wall 벽, floor 바닥, r 안쪽 모서리, lid: snap 끼움 | screw 나사 | none
  // gap 한쪽 틈, nx · ny 칸 수, vent 환기 구멍, cable 전선 구멍 지름(0 이면 없음), text 뚜껑에 새길 글자 윤곽
  S.box = (M, o) => S.run(M, () => {
    const { x, y, z, wall: w, gap } = o, fl = Math.max(1.2, o.floor || w), r = Math.min(o.r, x / 2 - 0.5, y / 2 - 0.5), ro = r > 0.2 ? r + w : Math.min(1, w), H = z + fl, bv = Math.min(0.8, w * 0.4), lip = o.lid === "none" ? 0 : Math.min(5, z * 0.3);
    const out = rrect(M, -w, -w, x + w, y + w, ro), inn = rrect(M, 0, 0, x, y, r);
    let b = bev(M, out, 0, H, bv, 0).subtract(ex(inn, fl, H + 1));
    const t = Math.max(1.2, w * 0.8), dz = H - lip - (lip ? 0.6 : 0); // 칸막이 (뚜껑 턱이 들어갈 자리는 비운다)
    const walls = []; for (let i = 1; i < o.nx; i++) walls.push(rrect(M, (x * i) / o.nx - t / 2, -w / 2, (x * i) / o.nx + t / 2, y + w / 2, 0)); for (let i = 1; i < o.ny; i++) walls.push(rrect(M, -w / 2, (y * i) / o.ny - t / 2, x + w / 2, (y * i) / o.ny + t / 2, 0));
    if (walls.length) b = b.add(ex(walls.reduce((a, s) => a.add(s)), fl - 0.4, dz));
    const PR = 3.6, posts = []; // 나사 기둥: M3 자가 태핑, 밑구멍 2.6
    if (o.lid === "screw") { const c = PR - 0.6, dots = [[c, c], [x - c, c], [x - c, y - c], [c, y - c]]; for (const p of dots) posts.push(p); const body = dots.map((p) => C(M).circle(PR, 48).translate(p)).reduce((a, s) => a.add(s)).add(dots.map((p) => rrect(M, p[0] < x / 2 ? -w / 2 : p[0], p[1] < y / 2 ? -w / 2 : p[1], p[0] < x / 2 ? p[0] : x + w / 2, p[1] < y / 2 ? p[1] : y + w / 2, 0)).reduce((a, s) => a.add(s))).intersect(out.offset(-w / 2, "Round", 2, 64)); b = b.add(ex(body, fl - 0.4, H)); const dp = Math.min(12, z - 1); for (const p of dots) b = b.subtract(ex(C(M).circle(1.3, 32).translate(p), H - dp, H + 1)); }
    const cut = [];
    if (o.vent) { // 앞뒤 긴 벽에 세로 홈. 받침 없이 뽑히게 폭 2 mm
      const hh = Math.min(z * 0.5, 24), z0 = fl + (z - hh) / 2 - lip / 2, n = Math.max(1, Math.min(14, Math.floor((x * 0.55) / 5))), sl = [];
      for (let i = 0; i < n; i++) { const cx = x / 2 + (i - (n - 1) / 2) * 5; if (o.nx > 1 && Array.from({ length: o.nx - 1 }, (_, k) => (x * (k + 1)) / o.nx).some((q) => Math.abs(q - cx) < t / 2 + 1.4)) continue; sl.push(rrect(M, cx - 1, z0, cx + 1, z0 + hh, 0.99)); }
      if (hh > 4 && sl.length) for (const Y of [y + w + 1, 1]) cut.push(sl.reduce((a, s) => a.add(s)).extrude(w + 2).rotate([90, 0, 0]).translate([0, Y, 0]));
    }
    if (o.cable > 0) { const cr = Math.min(o.cable / 2, y / 2 - 2, (z - lip) / 2 - 1); if (cr > 0.4) { let cy = y / 2; if (o.ny > 1 && o.ny % 2 === 0) cy = y / (2 * o.ny); cut.push(F(M).cylinder(w + 2, cr, cr, seg(cr)).rotate([0, 90, 0]).translate([x - 1, cy, fl + cr + 1])); } }
    for (const c of cut) b = b.subtract(c);
    const parts = [part("box", b)];
    if (o.lid !== "none") {
      const lt = Math.max(w, 1.6), gapX = x + 2 * w + 8; let l = bev(M, out, 0, lt, Math.min(bv, Math.max(0.3, lt - 1.55)), 0);
      let ring = rrect(M, gap, gap, x - gap, y - gap, Math.max(0, r - gap)); ring = ring.subtract(ring.offset(-Math.max(1.6, w), "Round", 2, 64));
      if (posts.length) for (const p of posts) ring = ring.subtract(C(M).circle(PR + 0.6, 48).translate(p)).subtract(rrect(M, p[0] < x / 2 ? -1 : p[0], p[1] < y / 2 ? -1 : p[1], p[0] < x / 2 ? p[0] : x + 1, p[1] < y / 2 ? p[1] : y + 1, 0));
      if (!ring.isEmpty()) l = l.add(ex(ring, lt - 0.2, lt + lip));
      for (const p of posts) l = l.subtract(ex(C(M).circle(1.7, 32).translate(p), -1, lt + lip + 1)).subtract(ex(C(M).circle(3.2, 48).translate(p), -1, lt * 0.45));
      if (o.text && o.text.length) { let s = S.section(M, o.text), q = box2(s); const keep = posts.length ? 10 : 6, k = Math.min((x - keep * 2) / q.w, Math.min(y * 0.34, 16) / q.h); if (k > 0) { s = s.translate([-(q.x0 + q.x1) / 2, -(q.y0 + q.y1) / 2]).scale([-k, k]).translate([x / 2, y / 2]); l = l.subtract(ex(s, -1, Math.min(0.8, lt * 0.45))); } } // 뚜껑은 겉면이 바닥을 보게 눕혀 두므로 글자는 뒤집어 새긴다
      parts.push(part("lid", l.translate([gapX, 0, 0])));
    }
    return parts;
  });
  // 상자와 뚜껑을 닫았을 때 서로 파고드는 부피 (시험용)
  S.lidHit = (M, parts, o) => S.run(M, () => { const mk = (p) => new M.Manifold(new M.Mesh({ numProp: 3, vertProperties: p.pos, triVerts: p.idx })); const w = o.wall, fl = Math.max(1.2, o.floor || w), lt = Math.max(w, 1.6); return mk(parts[0]).intersect(mk(parts[1]).translate([-(o.x + 2 * w + 8), 0, 0]).rotate([180, 0, 0]).translate([0, o.y, o.z + fl + lt])).volume(); });

  // ── 기어 ── 랙(이 깎는 칼)을 실제로 굴려 깎은 모양이라 이 수가 적어 파이는 자리(언더컷)까지 맞물린다
  S.gear2d = (M, m, z, pa = 20, back = 0) => {
    const rp = (m * z) / 2, ra = rp + m, a = (pa * Math.PI) / 180, tan = Math.tan(a), half = (Math.PI * m) / 4 + back / 2, hd = 1.25 * m, rr = 0.2 * m;
    // 칼 이 하나: 피치선에서 반폭 half, 끝(안쪽)으로 hd, 바깥으로 여유 있게. 끝을 둥글려 이뿌리에 살이 남게 한다
    const up = 1.3 * m, k = Math.max(0.02 * m, half - hd * tan), tooth = C(M).nonZero([[[-hd, -k], [up, -(half + up * tan)], [up, half + up * tan], [-hd, k]]]).offset(-rr, "Round", 2, 32).offset(rr, "Round", 2, 32);
    const T = tooth.toPolygons()[0], span = Math.min(Math.PI / 2, Math.acos(Math.min(1, (rp - hd) / ra)) + 0.12 + 1.2 / z), n = 72, cuts = [];
    for (let i = 0; i <= n; i++) { const p = -span + (2 * span * i) / n, c = Math.cos(p), s = Math.sin(p), dy = -rp * p; cuts.push(T.map(([u, v]) => { const X = rp + u, Y = v + dy; return [X * c - Y * s, X * s + Y * c]; })); }
    const space = C(M).nonZero(cuts), all = []; for (let i = 0; i < z; i++) all.push(space.rotate((360 * i) / z));
    return C(M).circle(ra, Math.max(120, z * 12)).subtract(C(M).union(all)).simplify(Math.min(0.004, m * 0.002));
  };
  // o: m 모듈, z 이 수, b 두께, pa 압력각, back 이 사이 여유, bore 축 구멍 지름, shaft round|d|key, hub 허브 지름(0 없음), hubH 허브 높이, helix 비틀림 각, z2 짝 기어 이 수(0 없음), bore2
  S.gear = (M, o) => S.run(M, () => {
    const one = (z, bore, dir) => {
      const rp = (o.m * z) / 2, tw = o.helix ? (dir * o.b * Math.tan((o.helix * Math.PI) / 180) * 180) / (Math.PI * rp) : 0, s = S.gear2d(M, o.m, z, o.pa || 20, o.back || 0);
      let g = tw ? F(M).extrude(s, o.b, Math.max(8, Math.ceil(Math.abs(tw) / 2)), tw) : s.extrude(o.b);
      const top = o.hub > 0 && o.hubH > 0 ? o.b + o.hubH : o.b, rf = rp - 1.25 * o.m, hr = Math.min(o.hub / 2, rf - 0.2); if (top > o.b && hr > bore / 2 + 0.6) g = g.add(ex(C(M).circle(hr, seg(hr)), 0, top));
      const r = Math.min(bore / 2, rf - 0.8); // 구멍이 이뿌리보다 크면 줄인다
      if (r > 0.3) { let h = C(M).circle(r, seg(r)); if (o.shaft === "d") h = h.subtract(rrect(M, r * 0.5, -r * 2, r * 3, r * 2, 0)); if (o.shaft === "key") { const kw = Math.max(1, r * 0.5); h = h.add(rrect(M, 0, -kw / 2, r + kw * 0.45, kw / 2, 0)); } g = g.subtract(ex(h, -1, top + 1)); }
      return g;
    };
    const a = one(o.z, o.bore, 1).rotate([0, 0, 180 / o.z]), parts = [part("gear", a)];
    if (o.z2) { const d = (o.m * (o.z + o.z2)) / 2; let b = one(o.z2, o.bore2 || o.bore, -1); b = b.rotate([0, 0, S.phase(o.z, o.z2)]).translate([d, 0, 0]); parts.push(part("pair", b)); }
    return parts;
  });
  // ── 호스 어댑터 ── 지름이 다른 두 관을 잇는 통. 넓은 쪽을 바닥에 두어 받침 없이 선다
  // 한쪽 = { d 잰 지름, how: "in" 호스 안으로 끼움(d = 호스 안지름) | "over" 관 바깥을 감쌈(d = 관 바깥지름), len 끼우는 길이 }
  S.hoseInfo = (o) => {
    const side = (e) => { let ro = e.how === "in" ? e.d / 2 - o.gap / 2 : e.d / 2 + o.gap / 2 + o.wall, ri = ro - o.wall; if (ri < 1) { ri = Math.max(0.5, ro * 0.5); } return { ...e, ro, ri }; };
    let a = side(o.a), b = side(o.b); const flip = b.ro > a.ro; if (flip) [a, b] = [b, a];
    const cone = Math.max(4, o.mid || 0, Math.max(a.ro - b.ro, Math.abs(a.ri - b.ri)) * 1.3); // 벽이 얇아지지 않고 받침 없이 서는 기울기
    return { a, b, flip, cone, len: a.len + cone + b.len, min: 2 * Math.min(a.ri, b.ri) };
  };
  S.hose = (M, o) => S.run(M, () => {
    const { a, b, cone, len } = S.hoseInfo(o), z1 = a.len, z2 = a.len + cone, c = (e) => Math.min(0.8, (e.ro - e.ri) * 0.35), P = [];
    const rib = (e, z, dir) => (!o.rib || e.how !== "in" || e.len < 12 ? [] : [4, 7.2, 10.4].map((v) => z + dir * v).sort((m, n) => m - n).flatMap((y) => [[e.ro, y - 1.1], [e.ro + Math.min(0.5, o.gap / 2 + 0.3), y], [e.ro, y + 1.1]])); // 빠지지 않게 잡는 턱 세 줄
    P.push([a.ri, 0], [a.ro - c(a), 0], [a.ro, c(a)], ...rib(a, 0, 1), [a.ro, z1], [b.ro, z2], ...rib(b, len, -1), [b.ro, len - c(b)], [b.ro - c(b), len], [b.ri, len], [b.ri, z2], [a.ri, z1]);
    return [part("hose", F(M).revolve(new M.CrossSection([P], "NonZero"), Math.max(72, Math.min(240, seg(a.ro)))))];
  });
  // 첫 기어는 0도 자리에 이가 오게(잰 바깥지름과 화면 치수가 같게), 짝 기어는 180도 자리에 골이 오게 돌린다
  S.phase = (z, z2) => 180 % (360 / z2);
  S.gearInfo = (m, z) => ({ pitch: m * z, tip: m * (z + 2), root: m * (z - 2.5) });

  // ── 도면(DXF) 읽기 ── 선 · 원 · 호 · 폴리선 · 타원 · 스플라인 · 블록. 치수 · 글자 · 해칭 · 중심선은 뺀다
  const UN = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 8: 0.0000254, 9: 0.0254, 10: 914.4, 13: 0.001, 14: 100 };
  S.dxf = (txt) => {
    if (/^AutoCAD Binary DXF/.test(txt)) throw Object.assign(new Error("binary"), { code: "binary" });
    const L = txt.split(/\r\n|\r|\n/), P = []; for (let i = 0; i + 1 < L.length; i += 2) { const c = parseInt(L[i], 10); if (Number.isNaN(c)) { if (P.length < 2) throw Object.assign(new Error("not dxf"), { code: "bad" }); break; } P.push([c, L[i + 1]]); if (c === 0 && L[i + 1].trim() === "EOF") break; }
    if (!P.length || !P.some(([c, v]) => c === 0 && v.trim() === "SECTION")) throw Object.assign(new Error("not dxf"), { code: "bad" });
    let i = 0, unit = 0; const layers = new Map(), blocks = new Map(), skip = {}, segs = [];
    const S0 = (v) => v.trim(), num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
    const read = () => { const e = { t: S0(P[i][1]), g: [] }; i++; while (i < P.length && P[i][0] !== 0) e.g.push(P[i++]); return e; }; // 0 번부터 다음 0 번 앞까지
    const get = (e, c, d) => { const q = e.g.find((x) => x[0] === c); return q ? num(q[1]) : d; }, str = (e, c, d = "") => { const q = e.g.find((x) => x[0] === c); return q ? S0(q[1]) : d; };
    const list = (stop) => { const out = []; while (i < P.length) { const t = S0(P[i][1]); if (t === stop) { i++; while (i < P.length && P[i][0] !== 0) i++; break; } if (t === "ENDSEC" || t === "EOF") break; const e = read(); if (e.t === "POLYLINE") { e.v = []; while (i < P.length && S0(P[i][1]) === "VERTEX") e.v.push(read()); if (i < P.length && S0(P[i][1]) === "SEQEND") read(); } out.push(e); } return out; };
    let ents = [];
    while (i < P.length) {
      if (!(P[i][0] === 0 && S0(P[i][1]) === "SECTION")) { i++; continue; }
      i++; const name = P[i] && P[i][0] === 2 ? S0(P[i][1]) : ""; i++;
      if (name === "HEADER") { while (i < P.length && !(P[i][0] === 0)) { if (P[i][0] === 9 && S0(P[i][1]) === "$INSUNITS" && P[i + 1]) unit = parseInt(P[i + 1][1], 10) || 0; i++; } }
      else if (name === "TABLES") { while (i < P.length && !(P[i][0] === 0 && S0(P[i][1]) === "ENDSEC")) { if (P[i][0] === 0) { const e = read(); if (e.t === "LAYER") layers.set(str(e, 2), { off: get(e, 62, 7) < 0 || (get(e, 70, 0) & 1) === 1, lt: str(e, 6) }); } else i++; } }
      else if (name === "BLOCKS") { while (i < P.length && !(P[i][0] === 0 && S0(P[i][1]) === "ENDSEC")) { if (P[i][0] === 0 && S0(P[i][1]) === "BLOCK") { const b = read(); blocks.set(str(b, 2), { x: get(b, 10, 0), y: get(b, 20, 0), e: list("ENDBLK") }); } else i++; } }
      else if (name === "ENTITIES") ents = list("ENDSEC");
    }
    const k = UN[unit] || 1, U = Math.PI / 180, add = (pts, layer, closed, X) => { const q = pts.map(([x, y]) => [(X.a * x + X.c * y + X.e) * k, (X.b * x + X.d * y + X.f) * k]); if (q.length > 1 && q.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]) && Math.abs(p[0]) < 1e7 && Math.abs(p[1]) < 1e7)) segs.push({ p: q, layer, closed: !!closed }); };
    const arc = (cx, cy, r, a0, a1) => { while (a1 <= a0 + 1e-9) a1 += TAU; const n = Math.max(2, Math.ceil(((a1 - a0) / TAU) * seg(r * k))); return Array.from({ length: n + 1 }, (_, j) => [cx + r * Math.cos(a0 + ((a1 - a0) * j) / n), cy + r * Math.sin(a0 + ((a1 - a0) * j) / n)]); };
    const bulge = (p, q, b) => { if (!b) return [q]; const dx = q[0] - p[0], dy = q[1] - p[1], c = Math.hypot(dx, dy); if (!c) return [q]; const th = 4 * Math.atan(b), r = c / 2 / Math.sin(th / 2), h = r * Math.cos(th / 2), ox = (p[0] + q[0]) / 2 - (dy / c) * h, oy = (p[1] + q[1]) / 2 + (dx / c) * h, a0 = Math.atan2(p[1] - oy, p[0] - ox), R = Math.abs(r), n = Math.max(2, Math.ceil((Math.abs(th) / TAU) * seg(R * k))); return Array.from({ length: n }, (_, j) => (j === n - 1 ? q : [ox + R * Math.cos(a0 + (th * (j + 1)) / n), oy + R * Math.sin(a0 + (th * (j + 1)) / n)])); };
    const poly = (v, closed) => { const o = [v[0].slice(0, 2)]; for (let j = 0; j < v.length - (closed ? 0 : 1); j++) o.push(...bulge(v[j], v[(j + 1) % v.length], v[j][2])); if (closed) o.pop(); return o; };
    const spline = (e) => { const deg = get(e, 71, 3), kn = e.g.filter((x) => x[0] === 40).map((x) => num(x[1])), wt = e.g.filter((x) => x[0] === 41).map((x) => num(x[1])), cp = [], fp = []; let q = null; for (const [c, v] of e.g) { if (c === 10) cp.push((q = [num(v), 0])); else if (c === 11) fp.push((q = [num(v), 0])); else if ((c === 20 || c === 21) && q) q[1] = num(v); }
      if (cp.length <= deg || kn.length < cp.length + deg + 1) return fp.length > 1 ? fp : cp; const n = cp.length, lo = kn[deg], hi = kn[n], N = Math.min(400, Math.max(24, (n - deg) * 12)), out = [];
      for (let j = 0; j <= N; j++) { const u = lo + ((hi - lo) * j) / N; let s = deg; while (s < n - 1 && u >= kn[s + 1]) s++; const D = []; for (let m = 0; m <= deg; m++) { const w = wt[s - deg + m] || 1, c = cp[s - deg + m]; D.push([c[0] * w, c[1] * w, w]); }
        for (let r = 1; r <= deg; r++) for (let m = deg; m >= r; m--) { const a = kn[s - deg + m], b = kn[s + 1 + m - r], t = b > a ? (u - a) / (b - a) : 0; for (let c = 0; c < 3; c++) D[m][c] = (1 - t) * D[m - 1][c] + t * D[m][c]; } out.push([D[deg][0] / D[deg][2], D[deg][1] / D[deg][2]]); } return out; };
    const DASH = /CENTER|CENTRE|HIDDEN|DASH|PHANTOM|DOT/i; let count = 0;
    const walk = (es, X, lay, depth) => { for (const e of es) {
      if (++count > 300000) return; let ly = str(e, 8, "0"); if (ly === "0" && lay) ly = lay; const li = layers.get(ly); let lt = str(e, 6); if (!lt || /^BYLAYER$/i.test(lt)) lt = (li && li.lt) || ""; if ((li && li.off) || get(e, 60, 0) === 1 || get(e, 67, 0) === 1) continue;
      const no = (n) => { skip[n] = (skip[n] || 0) + 1; }, draw = /^(LINE|CIRCLE|ARC|LWPOLYLINE|POLYLINE|ELLIPSE|SPLINE)$/.test(e.t); if (draw && DASH.test(lt)) { no("dash"); continue; }
      const fl = get(e, 230, 1) < 0 ? { ...X, a: -X.a, b: -X.b } : X; // 뒤집힌 면에 그린 것
      if (e.t === "LINE") add([[get(e, 10, 0), get(e, 20, 0)], [get(e, 11, 0), get(e, 21, 0)]], ly, 0, X);
      else if (e.t === "CIRCLE") { const r = get(e, 40, 0); if (r > 0) { const q = arc(get(e, 10, 0), get(e, 20, 0), r, 0, TAU); q.pop(); add(q, ly, 1, fl); } }
      else if (e.t === "ARC") { const r = get(e, 40, 0); if (r > 0) add(arc(get(e, 10, 0), get(e, 20, 0), r, get(e, 50, 0) * U, get(e, 51, 360) * U), ly, 0, fl); }
      else if (e.t === "LWPOLYLINE") { const v = []; for (const [c, x] of e.g) { if (c === 10) v.push([num(x), 0, 0]); else if (c === 20 && v.length) v[v.length - 1][1] = num(x); else if (c === 42 && v.length) v[v.length - 1][2] = num(x); } const cl = get(e, 70, 0) & 1; if (v.length > 1) add(poly(v, cl), ly, cl && v.length > 1, fl); }
      else if (e.t === "POLYLINE") { const f = get(e, 70, 0); if (f & (16 | 64)) { no("mesh"); continue; } const v = e.v.filter((q) => !(get(q, 70, 0) & 16)).map((q) => [get(q, 10, 0), get(q, 20, 0), get(q, 42, 0)]); if (v.length > 1) add(poly(v, f & 1), ly, f & 1, fl); }
      else if (e.t === "ELLIPSE") { const cx = get(e, 10, 0), cy = get(e, 20, 0), mx = get(e, 11, 1), my = get(e, 21, 0), rt = get(e, 40, 1); let a0 = get(e, 41, 0), a1 = get(e, 42, TAU); while (a1 <= a0 + 1e-9) a1 += TAU; const full = a1 - a0 > TAU - 1e-6, n = Math.max(8, Math.ceil(((a1 - a0) / TAU) * seg(Math.hypot(mx, my) * k))), q = []; for (let j = 0; j <= n - (full ? 1 : 0); j++) { const t = a0 + ((a1 - a0) * j) / n, c = Math.cos(t), s = Math.sin(t) * rt; q.push([cx + mx * c - my * s, cy + my * c + mx * s]); } add(q, ly, full, X); }
      else if (e.t === "SPLINE") { const q = spline(e); if (q.length > 1) add(q, ly, 0, X); }
      else if (e.t === "INSERT" && depth < 8) { const b = blocks.get(str(e, 2)); if (!b) continue; const sx = get(e, 41, 1) || 1, sy = get(e, 42, 1) || 1, ro = get(e, 50, 0) * U, c = Math.cos(ro), s = Math.sin(ro), nc = Math.min(200, Math.max(1, get(e, 70, 1))), nr = Math.min(200, Math.max(1, get(e, 71, 1))), dc = get(e, 44, 0), dr = get(e, 45, 0);
        for (let R = 0; R < nr; R++) for (let Q = 0; Q < nc; Q++) { const ix = get(e, 10, 0) + c * Q * dc - s * R * dr, iy = get(e, 20, 0) + s * Q * dc + c * R * dr, l = { a: c * sx, b: s * sx, c: -s * sy, d: c * sy }; l.e = ix - l.a * b.x - l.c * b.y; l.f = iy - l.b * b.x - l.d * b.y; walk(b.e, { a: fl.a * l.a + fl.c * l.b, b: fl.b * l.a + fl.d * l.b, c: fl.a * l.c + fl.c * l.d, d: fl.b * l.c + fl.d * l.d, e: fl.a * l.e + fl.c * l.f + fl.e, f: fl.b * l.e + fl.d * l.f + fl.f }, ly, depth + 1); } }
      else no(/TEXT/.test(e.t) ? "text" : /DIMENSION|LEADER|TOLERANCE/.test(e.t) ? "dim" : e.t === "HATCH" ? "hatch" : /3DFACE|3DSOLID|BODY|REGION|SURFACE|MESH/.test(e.t) ? "solid" : "etc");
    } };
    walk(ents, { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }, "", 0);
    return { segs, unit, skip, layers: [...new Set(segs.map((s) => s.layer))] };
  };
  // 선 조각들을 끝점끼리 이어 닫힌 고리로. tol mm 안이면 같은 점으로 본다. 끝내 안 닫힌 것은 open 으로 알려 준다
  S.loops = (segs, tol = 0.02) => {
    const loops = [], open = [], D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), free = [];
    for (const s of segs) { const p = s.p, len = p.reduce((q, v, i) => (i ? q + D(v, p[i - 1]) : 0), 0); if (len < tol) continue; if (s.closed || (p.length > 3 && D(p[0], p[p.length - 1]) <= tol)) loops.push(s.closed ? p : p.slice(0, -1)); else free.push(p); }
    const seen = new Set(), uniq = free.filter((p) => { const r = (q) => q.map((v) => Math.round(v / tol / 2)).join(), a = r(p[0]), b = r(p[p.length - 1]), m = r(p[p.length >> 1]), k = (a < b ? a + "|" + b : b + "|" + a) + "|" + m; if (seen.has(k)) return false; seen.add(k); return true; }); // 똑같이 겹쳐 그린 선은 하나만
    const grid = new Map(), cell = (q) => [Math.floor(q[0] / tol), Math.floor(q[1] / tol)]; uniq.forEach((p, i) => [p[0], p[p.length - 1]].forEach((q, e) => { const [x, y] = cell(q), k = x + "," + y; (grid.get(k) || grid.set(k, []).get(k)).push([i, e, q]); }));
    const used = new Uint8Array(uniq.length), near = (q) => { const [x, y] = cell(q); let best = null, bd = tol * 1.0001; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const [i, e, r] of grid.get(x + a + "," + (y + b)) || []) if (!used[i]) { const d = D(q, r); if (d < bd) { bd = d; best = [i, e]; } } return best; };
    for (let i = 0; i < uniq.length; i++) { if (used[i]) continue; used[i] = 1; let c = uniq[i].slice();
      for (let side = 0; side < 2; side++) { for (;;) { if (c.length > 2 && D(c[0], c[c.length - 1]) <= tol) break; const n = near(c[c.length - 1]); if (!n) break; used[n[0]] = 1; const q = uniq[n[0]]; c = c.concat((n[1] ? q.slice().reverse() : q).slice(1)); } if (c.length > 2 && D(c[0], c[c.length - 1]) <= tol) break; c.reverse(); }
      if (c.length > 3 && D(c[0], c[c.length - 1]) <= tol) loops.push(c.slice(0, -1)); else open.push(c); }
    return { loops: loops.filter((r) => Math.abs(area(r)) > tol * tol), open };
  };
  const inside = (q, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if (yi > q[1] !== yj > q[1] && q[0] < ((xj - xi) * (q[1] - yi)) / (yj - yi) + xi) c = !c; } return c; };
  // 고리들의 안팎: depth 짝수 = 살, 홀수 = 구멍. 도면 테두리(용지 비율의 가장 큰 네모)는 frame 으로 표시해 처음부터 뺀다
  S.nest = (loops) => {
    const L = loops.map((p) => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const [x, y] of p) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } return { p, a: Math.abs(area(p)), x0, y0, x1, y1, on: true }; }).sort((a, b) => b.a - a.a);
    const out = []; for (const l of L) if (!out.some((o) => Math.abs(o.a - l.a) < Math.max(1e-4, o.a * 1e-6) && Math.abs(o.x0 - l.x0) + Math.abs(o.y0 - l.y0) + Math.abs(o.x1 - l.x1) + Math.abs(o.y1 - l.y1) < 0.02)) out.push(l); // 겹쳐 그린 고리는 하나만
    const rect = (l) => l.a > 0.985 * (l.x1 - l.x0) * (l.y1 - l.y0), holds = (o, l) => l.x0 >= o.x0 - 1e-6 && l.x1 <= o.x1 + 1e-6 && l.y0 >= o.y0 - 1e-6 && l.y1 <= o.y1 + 1e-6 && inside(l.p[0], o.p) && inside(l.p[l.p.length >> 1], o.p);
    for (let i = 0; i < Math.min(3, out.length); i++) { const l = out[i]; if (!rect(l)) break; const w = l.x1 - l.x0, h = l.y1 - l.y0, q = Math.max(w, h) / Math.min(w, h), kids = out.filter((o) => o !== l && holds(l, o)); if (kids.length > 1 && Math.max(w, h) > 150 && q > 1.2 && q < 1.6 && kids.every((o) => o.a < l.a * 0.98 || rect(o)) && kids.filter((o) => !rect(o) || o.a < l.a * 0.6).reduce((s, o) => Math.max(s, o.a), 0) < l.a * 0.6 && (i === 0 ? kids.length > 2 || kids.some((o) => rect(o) && o.a > l.a * 0.75) : out[i - 1].frame)) { l.frame = true; l.on = false; } else break; }
    out.forEach((l, i) => { l.depth = 0; l.up = -1; for (let j = 0; j < i; j++) if (!out[j].frame && holds(out[j], l)) { l.depth = out[j].depth + 1; l.up = j; } });
    return out;
  };
  S.plate = (M, nest, t) => S.run(M, () => { // 켜진 고리만으로 세운다
    const top = nest.filter((l) => l.on && !l.frame); if (!top.length) throw new Error(EMPTY); let s = null;
    for (const l of top) { const c = C(M).evenOdd([l.p]); s = l.depth % 2 ? (s ? s.subtract(c) : s) : s ? s.add(c) : c; } // 큰 것부터: 살 → 구멍 → 구멍 속의 살
    if (!s || s.isEmpty()) throw new Error(EMPTY); const b = box2(s); return part("one", s.translate([-b.x0, -b.y0]).simplify(0.003).extrude(t));
  });

  // ── 여기부터 브라우저에서만: 글자 · 그림을 윤곽으로, 파일 고르기 칸 다듬기 ──
  if (typeof document === "undefined") return;
  const d = document, FACE = { jua: ["UT Jua", "jua"], block: ["UT Do Hyeon", "do-hyeon"], heavy: ["UT Black Han", "black-han-sans"], hand: ["UT Gaegu", "gaegu"] }, got = {};
  const BASE = '"Pretendard Variable", Pretendard, "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif';
  const face = async (key, text) => { const f = FACE[key]; if (!f) return BASE; // 고른 글씨체만 그때 받는다
    await (got[key] = got[key] || Promise.all(["korean", "latin"].map((l) => { const x = new FontFace(f[0], `url(/assets/fonts/maker/${f[1]}-${l}.woff2)`, l === "latin" ? { unicodeRange: "U+0000-02FF,U+2000-206F,U+20AC,U+2122" } : { unicodeRange: "U+0300-1FFF,U+2070-20AB,U+20AD-2121,U+2123-FFFF" }); d.fonts.add(x); return x.load(); })).catch((e) => { delete got[key]; throw e; })).catch(() => {});
    return `"${f[0]}", ${BASE}`; };
  // 글자 → 윤곽들 (가장 위에서 가장 아래까지가 mm)
  S.text = async (text, mm, key = "", weight = 800) => {
    const fam = await face(key, text), css = (px) => `${key ? 400 : weight} ${px}px ${fam}`; try { await d.fonts.load(css(100), text); } catch (e) {}
    const m = d.createElement("canvas").getContext("2d"); m.font = css(200); const t = m.measureText(text), asc = t.actualBoundingBoxAscent, des = t.actualBoundingBoxDescent, lf = t.actualBoundingBoxLeft, w = lf + t.actualBoundingBoxRight, h = asc + des; if (!(w > 0 && h > 0)) return [];
    const px = Math.min(260, Math.max(90, mm * 24), (3800 / w) * h), k = px / h, W = Math.ceil(w * k) + 6, H = Math.ceil(px) + 6, c = d.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d", { willReadFrequently: true }); g.font = css(200 * k); g.fillText(text, 3 + lf * k, 3 + asc * k);
    const a = g.getImageData(0, 0, W, H).data, f = new Float32Array(W * H); for (let i = 0; i < f.length; i++) f[i] = a[i * 4 + 3] / 255; return S.trace(f, W, H, mm / px);
  };
  // 그림 → 윤곽들 (1 = 한 칸, 크기는 부르는 쪽에서 맞춘다). thr 밝기 기준 0~1, inv 뒤집기. 투명한 그림은 모양만 본다
  S.image = (img, thr, inv) => {
    const w0 = img.naturalWidth || img.width || 512, h0 = img.naturalHeight || img.height || 512, k = Math.min(1400 / Math.max(w0, h0), 8), W = Math.max(2, Math.round(w0 * k)), H = Math.max(2, Math.round(h0 * k)), c = d.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d", { willReadFrequently: true }); g.imageSmoothingQuality = "high"; g.drawImage(img, 0, 0, W, H); const p = g.getImageData(0, 0, W, H).data, n = W * H; let clear = 0; for (let i = 3; i < p.length; i += 4) if (p[i] < 128) clear++;
    const byA = clear > n * 0.05, f = new Float32Array(n); for (let i = 0; i < n; i++) { const a = p[i * 4 + 3] / 255, L = (0.2126 * p[i * 4] + 0.7152 * p[i * 4 + 1] + 0.0722 * p[i * 4 + 2]) / 255; let v = byA ? a : 0.5 + (thr - (L * a + 1 - a)); if (inv) v = byA ? 1 - a : 1 - v; f[i] = Math.min(1, Math.max(0, v)); }
    const b = new Float32Array(n); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0, q = 0; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const m = (i ? 1 : 2) * (j ? 1 : 2); s += f[Y * W + X] * m; q += m; } b[y * W + x] = s / q; } // 사진 잡티와 계단을 살짝 고른다
    const speck = n * 2e-5, r = S.trace(b, W, H, 1).filter((o) => Math.abs(area(o)) > speck); return { polys: r, busy: r.length > 1500 };
  };
  // "Choose File" 대신 우리말 단추. 진짜 칸은 그 위에 투명하게 남겨 끌어 놓기 · 키보드도 된다
  const EN = d.documentElement.lang === "en";
  S.pick = (inp, word) => { if (!inp || inp._p) return; inp._p = 1; const b = d.createElement("span"), t = d.createElement("b"), n = d.createElement("i"); b.className = "tl__pick"; t.textContent = word || (EN ? "Choose a file" : "파일 고르기"); const show = () => { const l = [...inp.files]; n.textContent = l.length ? l[0].name + (l.length > 1 ? ` +${l.length - 1}` : "") : EN ? "or drop it here" : "끌어 놓아도 됩니다"; }; inp.after(b); b.append(t, n, inp); inp.addEventListener("change", show); show(); };
  d.querySelectorAll(".tl__gen input[type=file]").forEach((x) => S.pick(x, /photo|img/.test(x.name) ? (EN ? "Choose a picture" : x.name === "photo" ? "사진 고르기" : "그림 고르기") : ""));
})();

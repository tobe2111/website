// 삼각형 줄이기 (모양 오차가 가장 작은 모서리부터 접는다). 화면이 멈추지 않게 따로 도는 일꾼(Web Worker)이다.
// 쓰는 곳: p3-more.js '3D 파일 용량 줄이기', p3-tools.js 즉시 견적(30MB 넘는 파일의 견적용 사본). 고치면 두 곳의 ?v= 숫자도 올린다.
"use strict";
function simplify(m, target) {
  const pos = Float64Array.from(m.pos), nV = pos.length / 3, T = Int32Array.from(m.idx), nT = T.length / 3;
  const alive = new Uint8Array(nT).fill(1), vdead = new Uint8Array(nV), ver = new Int32Array(nV), Q = new Float64Array(nV * 10);
  const vt = Array.from({ length: nV }, () => []);
  for (let t = 0; t < nT; t++) for (let k = 0; k < 3; k++) vt[T[t * 3 + k]].push(t);
  const nrm = (a, b, c) => { const ux = pos[b * 3] - pos[a * 3], uy = pos[b * 3 + 1] - pos[a * 3 + 1], uz = pos[b * 3 + 2] - pos[a * 3 + 2], vx = pos[c * 3] - pos[a * 3], vy = pos[c * 3 + 1] - pos[a * 3 + 1], vz = pos[c * 3 + 2] - pos[a * 3 + 2]; return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]; };
  for (let t = 0; t < nT; t++) {
    const a = T[t * 3], [nx, ny, nz] = nrm(a, T[t * 3 + 1], T[t * 3 + 2]), l = Math.hypot(nx, ny, nz); if (!l) continue;
    const A = nx / l, B = ny / l, C = nz / l, D = -(A * pos[a * 3] + B * pos[a * 3 + 1] + C * pos[a * 3 + 2]), w = l / 2; // 넓은 면일수록 무겁게
    const q = [A * A, A * B, A * C, A * D, B * B, B * C, B * D, C * C, C * D, D * D];
    for (let k = 0; k < 3; k++) { const o = T[t * 3 + k] * 10; for (let j = 0; j < 10; j++) Q[o + j] += q[j] * w; }
  }
  // 테두리(열린 모서리) 꼭짓점은 움직이지 않는다
  const edgeN = new Map(); for (let t = 0; t < nT; t++) for (let k = 0; k < 3; k++) { const a = T[t * 3 + k], b = T[t * 3 + ((k + 1) % 3)], key = a < b ? a * nV + b : b * nV + a; edgeN.set(key, (edgeN.get(key) || 0) + 1); }
  const lock = new Uint8Array(nV); for (const [key, c] of edgeN) if (c !== 2) { lock[Math.floor(key / nV)] = 1; lock[key % nV] = 1; }
  const qe = (o, x, y, z) => Q[o] * x * x + 2 * Q[o + 1] * x * y + 2 * Q[o + 2] * x * z + 2 * Q[o + 3] * x + Q[o + 4] * y * y + 2 * Q[o + 5] * y * z + 2 * Q[o + 6] * y + Q[o + 7] * z * z + 2 * Q[o + 8] * z + Q[o + 9];
  const best = (a, b) => {
    const qa = a * 10, qb = b * 10, sum = (x, y, z) => qe(qa, x, y, z) + qe(qb, x, y, z);
    const ch = [[pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2]], [pos[b * 3], pos[b * 3 + 1], pos[b * 3 + 2]]];
    ch.push(ch[0].map((x, i) => (x + ch[1][i]) / 2));
    let bp = null, bc = Infinity; for (const p of ch) { const c = sum(p[0], p[1], p[2]); if (c < bc) { bc = c; bp = p; } }
    return [Math.max(0, bc), bp];
  };
  // 최소 힙
  let hc = new Float64Array(1024), ha = new Int32Array(1024), hb = new Int32Array(1024), hva = new Int32Array(1024), hvb = new Int32Array(1024), hn = 0;
  const grow = () => { const g = (x, C) => { const y = new C(x.length * 2); y.set(x); return y; }; hc = g(hc, Float64Array); ha = g(ha, Int32Array); hb = g(hb, Int32Array); hva = g(hva, Int32Array); hvb = g(hvb, Int32Array); };
  const sw = (i, j) => { [hc[i], hc[j]] = [hc[j], hc[i]]; [ha[i], ha[j]] = [ha[j], ha[i]]; [hb[i], hb[j]] = [hb[j], hb[i]]; [hva[i], hva[j]] = [hva[j], hva[i]]; [hvb[i], hvb[j]] = [hvb[j], hvb[i]]; };
  const push = (a, b) => { if (lock[a] && lock[b]) return; const [c] = best(a, b); if (hn === hc.length) grow(); let i = hn++; hc[i] = c; ha[i] = a; hb[i] = b; hva[i] = ver[a]; hvb[i] = ver[b]; while (i > 0) { const p = (i - 1) >> 1; if (hc[p] <= hc[i]) break; sw(i, p); i = p; } };
  const pop = () => { hn--; sw(0, hn); let i = 0; for (;;) { const l = i * 2 + 1, r = l + 1; let m2 = i; if (l < hn && hc[l] < hc[m2]) m2 = l; if (r < hn && hc[r] < hc[m2]) m2 = r; if (m2 === i) break; sw(i, m2); i = m2; } return hn; };
  for (const key of edgeN.keys()) push(Math.floor(key / nV), key % nV);
  const nb = (a) => { const s = new Set(); for (const t of vt[a]) if (alive[t]) for (let k = 0; k < 3; k++) s.add(T[t * 3 + k]); s.delete(a); return s; };
  let live = nT;
  while (live > target && hn > 0) {
    pop(); let a = ha[hn], b = hb[hn];
    if (vdead[a] || vdead[b] || hva[hn] !== ver[a] || hvb[hn] !== ver[b]) continue;
    if (lock[b] && !lock[a]) [a, b] = [b, a]; // 고정된 꼭짓점 쪽으로 접는다
    const [, p0] = best(a, b), p = lock[a] ? [pos[a * 3], pos[a * 3 + 1], pos[a * 3 + 2]] : p0;
    const na = nb(a), nbb = nb(b); let common = 0; for (const x of na) if (nbb.has(x)) common++;
    if (common !== 2) continue; // 접으면 모양이 꼬이는 곳
    // 둘레 면이 뒤집히지 않는지
    let flip = false;
    for (const [x, y] of [[a, b], [b, a]]) {
      for (const t of vt[x]) {
        if (!alive[t]) continue; const tri = [T[t * 3], T[t * 3 + 1], T[t * 3 + 2]]; if (tri.includes(y)) continue;
        const n0 = nrm(...tri), k = tri.indexOf(x), old = [pos[x * 3], pos[x * 3 + 1], pos[x * 3 + 2]];
        pos[x * 3] = p[0]; pos[x * 3 + 1] = p[1]; pos[x * 3 + 2] = p[2]; const n1 = nrm(...tri); pos[x * 3] = old[0]; pos[x * 3 + 1] = old[1]; pos[x * 3 + 2] = old[2];
        const l0 = Math.hypot(...n0), l1 = Math.hypot(...n1);
        if (k < 0 || !l1 || (n0[0] * n1[0] + n0[1] * n1[1] + n0[2] * n1[2]) / (l0 * l1 || 1) < 0.2) { flip = true; break; }
      }
      if (flip) break;
    }
    if (flip) continue;
    pos[a * 3] = p[0]; pos[a * 3 + 1] = p[1]; pos[a * 3 + 2] = p[2];
    for (const t of vt[b]) {
      if (!alive[t]) continue;
      if (T[t * 3] === a || T[t * 3 + 1] === a || T[t * 3 + 2] === a) { alive[t] = 0; live--; continue; }
      for (let k = 0; k < 3; k++) if (T[t * 3 + k] === b) T[t * 3 + k] = a;
      vt[a].push(t);
    }
    vt[a] = vt[a].filter((t) => alive[t]); vt[b] = []; vdead[b] = 1; ver[a]++;
    for (let j = 0; j < 10; j++) Q[a * 10 + j] += Q[b * 10 + j];
    for (const x of nb(a)) push(a, x); // 바뀐 것은 a 에 닿은 모서리뿐
  }
  const map = new Int32Array(nV).fill(-1), op = [], oi = [];
  for (let t = 0; t < nT; t++) if (alive[t]) for (let k = 0; k < 3; k++) { const x = T[t * 3 + k]; if (map[x] < 0) { map[x] = op.length / 3; op.push(pos[x * 3], pos[x * 3 + 1], pos[x * 3 + 2]); } oi.push(map[x]); }
  return { pos: new Float32Array(op), idx: new Uint32Array(oi) };
}
onmessage = (e) => {
  try { const r = simplify(e.data, e.data.target); postMessage(r, [r.pos.buffer, r.idx.buffer]); }
  catch (er) { postMessage({ error: String(er && er.message || er) }); }
};

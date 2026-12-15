// 유어팀 3D 파일 변환 · 뷰어 (/3d-converter/ · /3d-viewer/). 라이브러리 없이 브라우저 안에서만 처리한다.
// 읽기: STL(문자 · 이진) · OBJ · PLY(문자 · 이진) · OFF · 3MF · GLB · glTF(파일 안에 데이터가 든 것) · AMF
// 쓰기: STL(이진 · 문자) · OBJ · PLY · OFF · 3MF · GLB
// 그 밖에: 크기 · 부피 · 무게 추정 · 열린 면 검사, PNG 저장, ZIP 압축, 반디집 · 7-Zip 식 분할(.001), 출력 견적으로 넘기기
(() => {
  const d = document, root = d.querySelector("[data-p3tool]");
  if (!root) return;
  const $ = (q) => root.querySelector(q), EN = d.documentElement.lang === "en";
  const L = EN ? {
    drop: "Drop 3D files here or click to choose", reading: "Reading…", fail: "Could not read this file: ", unsupported: "This format can't be converted in the browser. Send it to us and we will check it.",
    tris: "Triangles", verts: "Vertices", size: "Size", vol: "Volume", area: "Surface", solid: "Solid PLA", est: "Typical print (3 walls, 15 % infill)", open: "Open edges", closed: "Closed (printable)", notClosed: "open edges, may need repair",
    done: "Ready. Your file was not uploaded anywhere.", files: " files", saved: "Saved", making: "Making the file…", part: "Part", partsUnit: " parts", partsLabel: "Parts", showing: "showing", noneShown: "No part is selected", merged: "parts were merged into one mesh (this format has no parts)",
    manyParts: (n) => `This file has ${n} parts. Untick a part to hide it or leave it out of the download.`, splitN: (n) => `Split into ${n} loose pieces`,
  } : {
    drop: "3D 파일을 여기에 끌어 놓거나 눌러서 고르세요", reading: "읽는 중…", fail: "이 파일을 읽지 못했습니다: ", unsupported: "이 형식은 브라우저에서 바로 변환할 수 없습니다. 파일을 보내 주시면 확인해 드립니다.",
    tris: "삼각형", verts: "꼭짓점", size: "크기", vol: "부피", area: "겉넓이", solid: "꽉 채운 PLA", est: "일반 출력 (외벽 3줄 · 채움 15%)", open: "열린 모서리", closed: "닫힌 형상 (출력 가능)", notClosed: "개의 열린 모서리, 보정이 필요할 수 있음",
    done: "준비됐습니다. 파일은 어디에도 올라가지 않았습니다.", files: "개 파일", saved: "저장했습니다", making: "파일을 만드는 중…", part: "부품", partsUnit: "개", partsLabel: "부품", showing: "보이는 것", noneShown: "고른 부품이 없습니다", merged: "이 형식은 부품 구분이 없어 하나로 합쳐 저장했습니다",
    manyParts: (n) => `이 파일에는 부품이 ${n}개 들어 있습니다. 체크를 끄면 화면과 내려받기에서 빠집니다.`, splitN: (n) => `떨어진 조각 ${n}개로 나누기`,
  };
  const IN = ["stl", "obj", "ply", "off", "3mf", "glb", "gltf", "amf", "step", "stp", "iges", "igs", "brep"];
  const say = (t, bad) => { const m = $("[data-msg]"); m.textContent = t; m.classList.toggle("is-bad", !!bad); };

  // ── zip 읽기 · 쓰기 (3MF는 zip 이다) ─────────────────────────────
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = (u8) => { let c = ~0; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };
  const inflate = async (u8) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
  const deflate = async (u8) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new CompressionStream("deflate-raw"))).arrayBuffer());
  async function unzip(buf) {
    const dv = new DataView(buf), u8 = new Uint8Array(buf), out = {};
    let e = buf.byteLength - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error("zip");
    let p = dv.getUint32(e + 16, true); const n = dv.getUint16(e + 10, true), td = new TextDecoder();
    for (let i = 0; i < n; i++) {
      const method = dv.getUint16(p + 10, true), size = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
      const name = td.decode(u8.subarray(p + 46, p + 46 + nl)), start = lo + 30 + dv.getUint16(lo + 26, true) + dv.getUint16(lo + 28, true), raw = u8.subarray(start, start + size);
      out[name] = method === 8 ? inflate(raw) : Promise.resolve(raw.slice());
      p += 46 + nl + xl + cl;
    }
    return out;
  }
  const now = new Date(), DOSDATE = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  async function zip(files, pack) { // files: [{name, data:Uint8Array}], pack: true 면 압축
    const enc = new TextEncoder(), chunks = [], cent = []; let off = 0;
    for (const f of files) {
      const name = enc.encode(f.name), crc = crc32(f.data), body = pack ? await deflate(f.data) : f.data, m = pack ? 8 : 0;
      const h = new DataView(new ArrayBuffer(30)); h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x800, true); h.setUint16(8, m, true); h.setUint16(12, DOSDATE, true);
      h.setUint32(14, crc, true); h.setUint32(18, body.length, true); h.setUint32(22, f.data.length, true); h.setUint16(26, name.length, true);
      const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint16(10, m, true); c.setUint16(14, DOSDATE, true);
      c.setUint32(16, crc, true); c.setUint32(20, body.length, true); c.setUint32(24, f.data.length, true); c.setUint16(28, name.length, true); c.setUint32(42, off, true);
      chunks.push(h, name, body); cent.push(c, name); off += 30 + name.length + body.length;
    }
    const csz = cent.reduce((s, x) => s + (x.byteLength ?? x.length), 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csz, true); e.setUint32(16, off, true);
    return new Blob([...chunks, ...cent, e]);
  }

  // ── 읽기: 모두 부품 목록 [{ name, pos: Float32Array(xyz…), idx: Uint32Array(삼각형 3개씩) }] 로 ─────
  // 한 파일에 물체가 여럿 든 경우(3MF의 여러 물체, OBJ의 o/g 묶음, glTF 의 여러 노드, 문자 STL의 여러 solid)를 부품으로 나눠 둔다
  const mesh = (pos, idx) => ({ pos: pos instanceof Float32Array ? pos : new Float32Array(pos), idx: idx instanceof Uint32Array ? idx : new Uint32Array(idx) });
  const part = (name, m) => Object.assign(m, { name: String(name || "").trim() });
  // ── 부품 색: 파일에 든 색 > 이름에 적힌 색(검정 · 투명 …) > 구분 색. 사람이 고르면 그 색 ──────────
  // 색은 [r, g, b] (0~1, 화면에 보이는 값), 투명도는 a (1 = 불투명)
  const NAMED = [
    [/투명|clear|transparent|translucent/i, [0.8, 0.88, 0.93], 0.38], [/검정|검은|블랙|black/i, [0.13, 0.13, 0.14]], [/흰|하얀|화이트|white|아이보리|ivory/i, [0.94, 0.94, 0.92]],
    [/회색|그레이|gr[ae]y|실버|silver|메탈|metal/i, [0.62, 0.64, 0.67]], [/빨강|빨간|레드|\bred\b/i, [0.85, 0.16, 0.16]], [/주황|오렌지|orange/i, [0.96, 0.5, 0.12]],
    [/노랑|노란|옐로|yellow/i, [0.97, 0.82, 0.14]], [/초록|녹색|그린|green|민트|mint/i, [0.16, 0.6, 0.32]], [/남색|네이비|navy/i, [0.11, 0.16, 0.42]],
    [/파랑|파란|블루|blue|하늘/i, [0.16, 0.38, 0.88]], [/보라|퍼플|purple|라벤더|lavender/i, [0.52, 0.32, 0.78]], [/분홍|핑크|pink/i, [0.96, 0.52, 0.72]],
    [/갈색|브라운|brown|우드|wood|나무/i, [0.52, 0.34, 0.2]], [/금색|골드|gold/i, [0.84, 0.67, 0.22]],
  ];
  const nameColor = (n) => { for (const [re, c, a] of NAMED) if (re.test(n)) return { c, a: a || 1 }; return null; };
  const fromHex = (h) => { const m = /^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(String(h || "").trim()); if (!m) return null; const v = parseInt(m[1], 16); return { c: [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255], a: m[2] ? parseInt(m[2], 16) / 255 : 1 }; };
  const toHex = (c) => "#" + c.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0")).join("");
  // 삼각형마다 색(키 "#RRGGBB" 또는 "#RRGGBBAA", 없으면 null)이 있으면 색별로 부품을 나눈다.
  // 한 색이면 부품 하나에 그 색. 색이 너무 많으면(스캔 · 꼭짓점 색) 평균 색 하나로.
  const SWN = [["흰색", "White", "#F0F0EB"], ["검정", "Black", "#222224"], ["회색", "Gray", "#9EA3AB"], ["빨강", "Red", "#D92929"], ["주황", "Orange", "#F5801F"], ["노랑", "Yellow", "#F7D124"],
    ["초록", "Green", "#299952"], ["파랑", "Blue", "#2961E0"], ["남색", "Navy", "#1C296B"], ["보라", "Purple", "#8552C7"], ["분홍", "Pink", "#F585B8"], ["갈색", "Brown", "#855733"], ["금색", "Gold", "#D6AB38"]];
  const colorWord = (c) => { let best = null, bd = 1e9; for (const [ko, en, hx] of SWN) { const q = fromHex(hx).c, dd = (q[0] - c[0]) ** 2 + (q[1] - c[1]) ** 2 + (q[2] - c[2]) ** 2; if (dd < bd) { bd = dd; best = EN ? en : ko; } } return best; };
  function byColor(name, m, keys) {
    if (!keys || !keys.some(Boolean)) return [part(name, m)];
    const g = new Map(); for (let t = 0; t < keys.length; t++) { const k = keys[t] || ""; let a = g.get(k); if (!a) g.set(k, (a = [])); a.push(t); }
    if (g.size === 1) { const q = part(name, m), fc = fromHex(keys[0]); if (fc) q.fileCol = fc; return [q]; }
    if (g.size > 24) { // 색이 아주 많으면 평균 색 하나
      const sum = [0, 0, 0]; let n = 0; for (const k of keys) { const f = fromHex(k); if (f) { sum[0] += f.c[0]; sum[1] += f.c[1]; sum[2] += f.c[2]; n++; } }
      const q = part(name, m); if (n) q.fileCol = { c: sum.map((v) => v / n), a: 1 }; return [q];
    }
    const out = [], used = new Map();
    for (const [k, tris] of [...g].sort((a, b) => b[1].length - a[1].length)) {
      const map = new Map(), P = [], I = new Uint32Array(tris.length * 3);
      tris.forEach((t, j) => { for (let v = 0; v < 3; v++) { const o = m.idx[t * 3 + v]; let q = map.get(o); if (q === undefined) { q = P.length / 3; map.set(o, q); P.push(m.pos[o * 3], m.pos[o * 3 + 1], m.pos[o * 3 + 2]); } I[j * 3 + v] = q; } });
      const fc = fromHex(k); let w = fc ? colorWord(fc.c) : (EN ? "no color" : "색 없음"); const c = used.get(w) || 0; used.set(w, c + 1); if (c) w += " " + (c + 1);
      const q = part(`${name || (EN ? "Part" : "부품")} · ${w}`, mesh(P, I)); if (fc) q.fileCol = fc; out.push(q);
    }
    return out;
  }
  const hx2 = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0");
  const rgbKey = (r, g, b, a = 1) => "#" + hx2(r) + hx2(g) + hx2(b) + (a < 1 ? hx2(a) : "");
  const qKey = (r, g, b) => rgbKey(Math.round(r * 31) / 31, Math.round(g * 31) / 31, Math.round(b * 31) / 31); // 비슷한 색은 한 묶음
  const lin2s = (v) => Math.pow(Math.max(0, v), 1 / 2.2), s2lin = (v) => Math.pow(Math.max(0, v), 2.2);
  function weld(pos) { // 같은 자리의 꼭짓점을 하나로 (STL은 삼각형마다 꼭짓점을 따로 적는다)
    const n = pos.length / 3, map = new Map(), out = [], idx = new Uint32Array(n);
    for (let i = 0; i < n; i++) {
      const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2], k = Math.round(x * 1e4) + "," + Math.round(y * 1e4) + "," + Math.round(z * 1e4);
      let j = map.get(k); if (j === undefined) { j = out.length / 3; map.set(k, j); out.push(x, y, z); } idx[i] = j;
    }
    return mesh(out, idx);
  }
  function readSTL(buf) {
    const dv = new DataView(buf);
    if (buf.byteLength >= 84) {
      const n = dv.getUint32(80, true);
      if (84 + n * 50 === buf.byteLength) {
        const pos = new Float32Array(n * 9);
        for (let i = 0; i < n; i++) for (let k = 0; k < 9; k++) pos[i * 9 + k] = dv.getFloat32(84 + i * 50 + 12 + k * 4, true);
        // 컬러 STL: 머리에 'COLOR=' 가 있으면 Materialise 방식(15번째 비트 0 = 면 색), 아니면 VisCAM 방식(15번째 비트 1 = 면 색)
        const head = new TextDecoder("latin1").decode(new Uint8Array(buf, 0, 80)), mat = head.indexOf("COLOR=") >= 0, keys = new Array(n); let any = false;
        for (let i = 0; i < n; i++) { const a = dv.getUint16(84 + i * 50 + 48, true), on = mat ? !(a & 0x8000) : !!(a & 0x8000);
          if (!on || !a) { keys[i] = null; continue; } any = true; const lo = (a & 31) / 31, mid = (a >> 5 & 31) / 31, hi = (a >> 10 & 31) / 31; keys[i] = mat ? rgbKey(lo, mid, hi) : rgbKey(hi, mid, lo); }
        return byColor("", weld(pos), any ? keys : null);
      }
    }
    const t = new TextDecoder().decode(buf), re = /vertex\s+([-+\d.eE]+)\s+([-+\d.eE]+)\s+([-+\d.eE]+)/g, out = [];
    const verts = (s) => { const v = []; let m; re.lastIndex = 0; while ((m = re.exec(s))) v.push(+m[1], +m[2], +m[3]); return v; };
    for (const m of t.matchAll(/solid[ \t]*([^\r\n]*)([\s\S]*?)endsolid/g)) { const v = verts(m[2]); if (v.length) out.push(part(m[1], weld(new Float32Array(v)))); }
    if (!out.length) { const v = verts(t); if (v.length) out.push(part("", weld(new Float32Array(v)))); }
    if (!out.length) throw new Error("STL");
    return out;
  }
  // .mtl (재질 파일): newmtl 이름 → Kd 색 · d(불투명도)
  function readMTL(t, into = {}) {
    let cur = null;
    for (const line of t.split(/\r?\n/)) { const s = line.trim().split(/\s+/);
      if (s[0] === "newmtl") cur = into[s.slice(1).join(" ")] = { c: null, a: 1 };
      else if (cur && s[0] === "Kd") cur.c = [+s[1], +s[2], +s[3]].map((v) => (Number.isFinite(v) ? v : 0.8));
      else if (cur && s[0] === "d" && +s[1] < 1) cur.a = Math.max(0.15, +s[1]);
      else if (cur && s[0] === "Tr" && +s[1] > 0) cur.a = Math.max(0.15, 1 - +s[1]); }
    return into;
  }
  function readOBJ(t, mtl = {}) {
    const pos = [], vc = [], groups = new Map(); let nv = 0, cur = "", oName = "", mat = "";
    const matKey = (n) => { const m = mtl[n]; if (m && m.c) return rgbKey(...m.c, m.a); const g = n && nameColor(n.replace(/[_-]+/g, " ")); return g ? rgbKey(...g.c, g.a) : null; };
    for (const line of t.split(/\r?\n/)) {
      const s = line.trim().split(/\s+/);
      if (s[0] === "v") { pos.push(+s[1], +s[2], +s[3]); vc.push(s.length >= 7 ? [+s[4], +s[5], +s[6]].map((v) => (v > 1 ? v / 255 : v)) : null); nv++; }
      else if (s[0] === "o") { oName = s.slice(1).join(" "); cur = oName; }
      else if (s[0] === "g") cur = s.slice(1).join(" ") || oName;
      else if (s[0] === "usemtl") mat = s.slice(1).join(" ");
      else if (s[0] === "f") {
        const f = s.slice(1).map((x) => { const i = parseInt(x, 10); return i < 0 ? nv + i : i - 1; });
        let g = groups.get(cur); if (!g) groups.set(cur, (g = { i: [], k: [] }));
        const mk = mat ? matKey(mat) : null;
        for (let k = 1; k + 1 < f.length; k++) { g.i.push(f[0], f[k], f[k + 1]); const c = vc[f[0]]; g.k.push(mk || (c ? qKey(...c) : null)); }
      }
    }
    if (!groups.size) throw new Error("OBJ");
    return [...groups].flatMap(([name, { i: gi, k }]) => { // 부품마다 쓰는 꼭짓점만 남기고, 색이 여럿이면 색별로 나눈다
      const map = new Map(), p = [], idx = new Uint32Array(gi.length);
      for (let i = 0; i < gi.length; i++) { let j = map.get(gi[i]); if (j === undefined) { j = p.length / 3; map.set(gi[i], j); p.push(pos[gi[i] * 3], pos[gi[i] * 3 + 1], pos[gi[i] * 3 + 2]); } idx[i] = j; }
      return byColor(name, mesh(p, idx), k);
    });
  }
  function readOFF(t) {
    const w = t.replace(/#.*$/gm, "").trim().split(/\s+/); let p = 0;
    if (/^C?N?OFF$/.test(w[0])) p++;
    const nv = +w[p++], nf = +w[p++]; p++;
    const pos = [], idx = [];
    for (let i = 0; i < nv; i++) { pos.push(+w[p], +w[p + 1], +w[p + 2]); p += 3; while (p < w.length && w[p] !== undefined && i < nv - 1 && false) p++; }
    for (let i = 0; i < nf; i++) { const k = +w[p++], f = []; for (let j = 0; j < k; j++) f.push(+w[p++]); for (let j = 1; j + 1 < k; j++) idx.push(f[0], f[j], f[j + 1]); }
    return mesh(pos, idx);
  }
  function readPLY(buf) {
    const u8 = new Uint8Array(buf), head = new TextDecoder().decode(u8.subarray(0, Math.min(u8.length, 8192))), end = head.indexOf("end_header");
    if (!head.startsWith("ply") || end < 0) throw new Error("PLY");
    const lines = head.slice(0, end).split(/\r?\n/), els = []; let fmt = "ascii";
    for (const l of lines) {
      const s = l.trim().split(/\s+/);
      if (s[0] === "format") fmt = s[1];
      else if (s[0] === "element") els.push({ name: s[1], n: +s[2], props: [] });
      else if (s[0] === "property") els[els.length - 1].props.push(s[1] === "list" ? { name: s[4], list: true, ct: s[2], it: s[3] } : { name: s[2], t: s[1] });
    }
    let off = head.indexOf("\n", end) + 1;
    const pos = [], idx = [], vcol = [], keys = [], cmax = (t) => (/float|double/.test(t) ? 1 : /short/.test(t) ? 65535 : 255);
    const ct = els.flatMap((e) => e.props).find((pr) => pr.name === "red")?.t || "uchar", colKey = (r) => qKey(r.red / cmax(ct), r.green / cmax(ct), r.blue / cmax(ct));
    if (fmt === "ascii") {
      const w = new TextDecoder().decode(u8.subarray(off)).trim().split(/\s+/); let p = 0;
      for (const e of els) for (let i = 0; i < e.n; i++) {
        const row = {};
        for (const pr of e.props) { if (pr.list) { const k = +w[p++]; row[pr.name] = w.slice(p, p + k).map(Number); p += k; } else row[pr.name] = +w[p++]; }
        if (e.name === "vertex") { pos.push(row.x, row.y, row.z); vcol.push(row.red != null ? colKey(row) : null); }
        else if (e.name === "face") { const f = row.vertex_indices || row.vertex_index || [], fk = row.red != null ? colKey(row) : null; for (let j = 1; j + 1 < f.length; j++) { idx.push(f[0], f[j], f[j + 1]); keys.push(fk || vcol[f[0]] || null); } }
      }
    } else {
      const le = fmt === "binary_little_endian", dv = new DataView(buf);
      const SZ = { char: 1, int8: 1, uchar: 1, uint8: 1, short: 2, int16: 2, ushort: 2, uint16: 2, int: 4, int32: 4, uint: 4, uint32: 4, float: 4, float32: 4, double: 8, float64: 8 };
      const rd = (t) => { let v; switch (t) {
        case "char": case "int8": v = dv.getInt8(off); break; case "uchar": case "uint8": v = dv.getUint8(off); break;
        case "short": case "int16": v = dv.getInt16(off, le); break; case "ushort": case "uint16": v = dv.getUint16(off, le); break;
        case "int": case "int32": v = dv.getInt32(off, le); break; case "uint": case "uint32": v = dv.getUint32(off, le); break;
        case "float": case "float32": v = dv.getFloat32(off, le); break; default: v = dv.getFloat64(off, le); }
        off += SZ[t]; return v; };
      for (const e of els) for (let i = 0; i < e.n; i++) {
        const row = {};
        for (const pr of e.props) { if (pr.list) { const k = rd(pr.ct), f = []; for (let j = 0; j < k; j++) f.push(rd(pr.it)); row[pr.name] = f; } else row[pr.name] = rd(pr.t); }
        if (e.name === "vertex") { pos.push(row.x, row.y, row.z); vcol.push(row.red != null ? colKey(row) : null); }
        else if (e.name === "face") { const f = row.vertex_indices || row.vertex_index || [], fk = row.red != null ? colKey(row) : null; for (let j = 1; j + 1 < f.length; j++) { idx.push(f[0], f[j], f[j + 1]); keys.push(fk || vcol[f[0]] || null); } }
      }
    }
    if (!idx.length) throw new Error(EN ? "PLY has no faces (point cloud)" : "면이 없는 PLY(점 데이터)");
    return byColor("", mesh(pos, idx), keys);
  }
  const xmlDoc = (t) => new DOMParser().parseFromString(t, "application/xml");
  // 3MF의 3×4 변환(행 벡터): a 를 먼저, b 를 나중에
  const T3 = (a, b) => [
    a[0] * b[0] + a[1] * b[3] + a[2] * b[6], a[0] * b[1] + a[1] * b[4] + a[2] * b[7], a[0] * b[2] + a[1] * b[5] + a[2] * b[8],
    a[3] * b[0] + a[4] * b[3] + a[5] * b[6], a[3] * b[1] + a[4] * b[4] + a[5] * b[7], a[3] * b[2] + a[4] * b[5] + a[5] * b[8],
    a[6] * b[0] + a[7] * b[3] + a[8] * b[6], a[6] * b[1] + a[7] * b[4] + a[8] * b[7], a[6] * b[2] + a[7] * b[5] + a[8] * b[8],
    a[9] * b[0] + a[10] * b[3] + a[11] * b[6] + b[9], a[9] * b[1] + a[10] * b[4] + a[11] * b[7] + b[10], a[9] * b[2] + a[10] * b[5] + a[11] * b[8] + b[11]];
  const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], tf3 = (s) => (s ? s.trim().split(/\s+/).map(Number) : I3);
  async function read3MF(buf) {
    const files = await unzip(buf), names = Object.keys(files).filter((n) => /\.model$/i.test(n));
    if (!names.length) throw new Error("3MF");
    const main = names.find((n) => /^\/?3D\/3dmodel\.model$/i.test(n)) || names[0], objs = {};
    const txt = async (re) => { const k = Object.keys(files).find((n) => re.test(n)); return k ? new TextDecoder().decode(await files[k]) : ""; };
    // 뱀부 · 프루사 프로젝트: 물체 · 부품마다 쓰는 필라멘트 번호 → 필라멘트 색
    const fil = []; let extr = {};
    { const pj = await txt(/Metadata\/project_settings\.config$/i);
      if (pj) { try { (JSON.parse(pj).filament_colour || []).forEach((c) => fil.push(c)); } catch {} }
      const pc = await txt(/Metadata\/Slic3r_PE\.config$/i), m = pc && /;\s*(?:extruder_colour|filament_colour)\s*=\s*([^\n]+)/.exec(pc);
      if (!fil.length && m) m[1].split(";").forEach((c) => fil.push(c.trim()));
      for (const cfg of [await txt(/Metadata\/model_settings\.config$/i), await txt(/Metadata\/Slic3r_PE_model\.config$/i)]) {
        if (!cfg) continue; const doc = xmlDoc(cfg);
        for (const o of doc.getElementsByTagName("object")) {
          const ex = (el) => [...el.children].find((c) => c.localName === "metadata" && c.getAttribute("key") === "extruder")?.getAttribute("value");
          const oe = ex(o); if (oe) extr["o" + o.getAttribute("id")] = +oe;
          const on = [...o.children].find((c) => c.localName === "metadata" && c.getAttribute("key") === "name")?.getAttribute("value"); if (on) extr["n" + o.getAttribute("id")] = on;
          for (const pt of o.getElementsByTagName("part")) { const pe = ex(pt); if (pe) extr["p" + pt.getAttribute("id")] = +pe; }
          for (const vol of o.getElementsByTagName("volume")) { const ve = ex(vol); if (ve) extr["o" + o.getAttribute("id") + "v" + vol.getAttribute("firstid")] = +ve; }
        }
      }
    }
    const filKey = (n) => { const c = fil[(n || 1) - 1]; return c && /^#?[0-9a-f]{6}/i.test(c) ? "#" + c.replace("#", "").slice(0, 6).toUpperCase() : null; };
    // 칠한 면(paint_color · mmu_segmentation): 나뉘지 않은 면이면 필라멘트 번호를 읽는다
    const paintN = (h) => { if (!h) return 0; const c = parseInt(h[h.length - 1], 16); if (c & 3) return 0; let st = c >> 2; if (st === 3 && h.length > 1) st = 3 + parseInt(h[h.length - 2], 16); return st; };
    let unit = 1;
    for (const n of names) { // 프로젝트 3MF는 물체를 다른 .model 파일에 나눠 두기도 한다
      const doc = xmlDoc(new TextDecoder().decode(await files[n])), mats = {};
      for (const g of doc.getElementsByTagName("*")) {
        const t = g.localName;
        if (t === "basematerials") mats[g.getAttribute("id")] = [...g.children].map((b) => b.getAttribute("displaycolor"));
        else if (t === "colorgroup") mats[g.getAttribute("id")] = [...g.children].map((b) => b.getAttribute("color"));
      }
      const mc = (pid, pi) => { const h = (mats[pid] || [])[+(pi || 0)]; return h && /^#[0-9a-f]{6}/i.test(h) ? h.toUpperCase() : null; };
      if (n === main) unit = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 }[doc.documentElement.getAttribute("unit") || "millimeter"] || 1;
      for (const o of doc.getElementsByTagName("object")) {
        const id = o.getAttribute("id"), key = (n === main ? "" : "/" + n.replace(/^\//, "")) + "#" + id, m = o.getElementsByTagName("mesh")[0], rec = { id, main: n === main, name: o.getAttribute("name") || "", comps: [] };
        const opid = o.getAttribute("pid"), opi = o.getAttribute("pindex");
        if (m) {
          const pos = [], idx = [], keys = [];
          for (const v of m.getElementsByTagName("vertex")) pos.push(+v.getAttribute("x"), +v.getAttribute("y"), +v.getAttribute("z"));
          for (const tr of m.getElementsByTagName("triangle")) {
            idx.push(+tr.getAttribute("v1"), +tr.getAttribute("v2"), +tr.getAttribute("v3"));
            const tp = tr.getAttribute("pid") ?? opid, paint = paintN(tr.getAttribute("paint_color") || tr.getAttribute("slic3rpe:mmu_segmentation"));
            keys.push(paint ? { f: paint } : tp != null ? mc(tp, tr.getAttribute("p1") ?? opi) : null);
          }
          rec.mesh = { pos, idx, keys };
        }
        for (const c of o.getElementsByTagName("component")) { const path = c.getAttribute("p:path") || c.getAttributeNS("*", "path") || ""; rec.comps.push({ id: c.getAttribute("objectid"), key: (path ? "/" + path.replace(/^\//, "") : n === main ? "" : "/" + n.replace(/^\//, "")) + "#" + c.getAttribute("objectid"), m: tf3(c.getAttribute("transform")) }); }
        objs[key] = rec;
      }
    }
    // ex = 위에서 물려받은 필라멘트 번호
    const inst = (key, M, pos, idx, keys, ex, depth = 0) => {
      const o = objs[key]; if (!o || depth > 16) return;
      const myEx = (depth === 0 ? extr["o" + o.id] : extr["p" + o.id]) || ex;
      if (o.mesh) { const base = pos.length / 3, P = o.mesh.pos; for (let i = 0; i < P.length; i += 3) { const x = P[i], y = P[i + 1], z = P[i + 2]; pos.push((x * M[0] + y * M[3] + z * M[6] + M[9]) * unit, (x * M[1] + y * M[4] + z * M[7] + M[10]) * unit, (x * M[2] + y * M[5] + z * M[8] + M[11]) * unit); } for (const v of o.mesh.idx) idx.push(v + base);
        for (const k of o.mesh.keys) keys.push(k && k.f ? filKey(k.f) : k || (fil.length ? filKey(myEx || 1) : null)); }
      for (const c of o.comps) inst(c.key, T3(c.m, M), pos, idx, keys, myEx, depth + 1);
    };
    const doc = xmlDoc(new TextDecoder().decode(await files[main])), items = [...doc.getElementsByTagName("item")];
    const list = items.length ? items.map((it) => ["#" + it.getAttribute("objectid"), tf3(it.getAttribute("transform"))]) : Object.keys(objs).filter((k) => k.startsWith("#")).map((k) => [k, I3]);
    const out = [];
    for (const [key, M] of list) { const pos = [], idx = [], keys = []; inst(key, M, pos, idx, keys, 0); if (idx.length) out.push(...byColor(objs[key]?.name || extr["n" + key.slice(1)] || (EN ? "Object " : "물체 ") + key.slice(1), mesh(pos, idx), keys)); }
    if (!out.length) throw new Error("3MF");
    return out;
  }
  async function readAMF(buf) {
    let u8 = new Uint8Array(buf);
    if (u8[0] === 0x50 && u8[1] === 0x4b) { const f = await unzip(buf); u8 = await Object.values(f)[0]; }
    const doc = xmlDoc(new TextDecoder().decode(u8)), unit = { micron: 0.001, millimeter: 1, inch: 25.4, feet: 304.8, meter: 1000 }[doc.documentElement.getAttribute("unit") || "millimeter"] || 1;
    const out = [], ck = (el) => { const c = el && [...el.children].find((x) => x.localName === "color"); if (!c) return null; const g = (t) => +(c.getElementsByTagName(t)[0]?.textContent || 0); return rgbKey(g("r"), g("g"), g("b"), c.getElementsByTagName("a")[0] ? g("a") : 1); };
    const matC = {}; for (const mt of doc.getElementsByTagName("material")) matC[mt.getAttribute("id")] = ck(mt);
    for (const o of doc.getElementsByTagName("object")) {
      const pos = [], idx = [], keys = [], oc = ck(o);
      for (const m of o.getElementsByTagName("mesh")) {
        const base = pos.length / 3;
        for (const c of m.getElementsByTagName("coordinates")) pos.push(+c.getElementsByTagName("x")[0].textContent * unit, +c.getElementsByTagName("y")[0].textContent * unit, +c.getElementsByTagName("z")[0].textContent * unit);
        for (const vol of m.getElementsByTagName("volume")) { const vk = ck(vol) || matC[vol.getAttribute("materialid")] || oc;
          for (const t of vol.getElementsByTagName("triangle")) { idx.push(base + +t.getElementsByTagName("v1")[0].textContent, base + +t.getElementsByTagName("v2")[0].textContent, base + +t.getElementsByTagName("v3")[0].textContent); keys.push(ck(t) || vk); } }
      }
      const nm = [...o.getElementsByTagName("metadata")].find((x) => x.getAttribute("type") === "name");
      if (idx.length) out.push(...byColor(nm ? nm.textContent : (EN ? "Object " : "물체 ") + (o.getAttribute("id") || out.length + 1), mesh(pos, idx), keys));
    }
    if (!out.length) throw new Error("AMF");
    return out;
  }
  // glTF: 장면의 노드 변환을 모두 곱해서 점을 옮긴다. 단위는 미터라 mm 로 1000배 한다. 메시가 달린 노드 하나가 부품 하나
  const mul = (a, b) => { const o = new Array(16); for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; };
  const trs = (n) => {
    if (n.matrix) return n.matrix;
    const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [sx, sy, sz] = n.scale || [1, 1, 1], [tx, ty, tz] = n.translation || [0, 0, 0];
    return [(1 - 2 * (y * y + z * z)) * sx, (2 * (x * y + z * w)) * sx, (2 * (x * z - y * w)) * sx, 0, (2 * (x * y - z * w)) * sy, (1 - 2 * (x * x + z * z)) * sy, (2 * (y * z + x * w)) * sy, 0, (2 * (x * z + y * w)) * sz, (2 * (y * z - x * w)) * sz, (1 - 2 * (x * x + y * y)) * sz, 0, tx, ty, tz, 1];
  };
  async function readGLTF(buf, isGlb) {
    let json, bin = null;
    if (isGlb) {
      const dv = new DataView(buf); let p = 12;
      while (p < buf.byteLength) { const len = dv.getUint32(p, true), type = dv.getUint32(p + 4, true); if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, p + 8, len))); else if (type === 0x004e4942) bin = new Uint8Array(buf, p + 8, len); p += 8 + len; }
    } else json = JSON.parse(new TextDecoder().decode(buf));
    const buffers = await Promise.all((json.buffers || []).map(async (b) => {
      if (!b.uri) return bin;
      if (b.uri.startsWith("data:")) return new Uint8Array(await (await fetch(b.uri)).arrayBuffer());
      throw new Error(EN ? "glTF uses a separate .bin file. Please convert the .glb version." : "glTF 가 별도 .bin 파일을 씁니다. 하나로 묶인 .glb 로 올려 주세요.");
    }));
    const acc = (i) => {
      const a = json.accessors[i], v = json.bufferViews[a.bufferView], b = buffers[v.buffer], comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
      const C = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType];
      const stride = v.byteStride || comps * C.BYTES_PER_ELEMENT, base = b.byteOffset + (v.byteOffset || 0) + (a.byteOffset || 0), out = new Array(a.count * comps), dv = new DataView(b.buffer);
      const g = { 5120: "getInt8", 5121: "getUint8", 5122: "getInt16", 5123: "getUint16", 5125: "getUint32", 5126: "getFloat32" }[a.componentType];
      for (let i2 = 0; i2 < a.count; i2++) for (let k = 0; k < comps; k++) out[i2 * comps + k] = dv[g](base + i2 * stride + k * C.BYTES_PER_ELEMENT, true);
      return out;
    };
    const out = [], S = 1000;
    const visit = (ni, parent) => {
      const n = json.nodes[ni], m = mul(parent, trs(n));
      if (n.mesh != null) {
        const pos = [], idx = [], keys = [];
        for (const pr of json.meshes[n.mesh].primitives) {
          if ((pr.mode ?? 4) !== 4 || pr.attributes.POSITION == null) continue;
          const f = pr.material != null && json.materials?.[pr.material]?.pbrMetallicRoughness?.baseColorFactor, mk = f && f.length >= 3 ? rgbKey(...f.slice(0, 3).map(lin2s), f[3] ?? 1) : null;
          const vc = pr.attributes.COLOR_0 != null ? acc(pr.attributes.COLOR_0) : null, vn = vc ? json.accessors[pr.attributes.COLOR_0].type === "VEC4" ? 4 : 3 : 0;
          const vcMax = vc ? ({ 5121: 255, 5123: 65535 }[json.accessors[pr.attributes.COLOR_0].componentType] || 1) : 1;
          const p = acc(pr.attributes.POSITION), base = pos.length / 3;
          for (let i = 0; i < p.length; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2]; pos.push((m[0] * x + m[4] * y + m[8] * z + m[12]) * S, -(m[2] * x + m[6] * y + m[10] * z + m[14]) * S, (m[1] * x + m[5] * y + m[9] * z + m[13]) * S); }
          const ix = pr.indices != null ? acc(pr.indices) : [...Array(p.length / 3).keys()];
          for (let i = 0; i < ix.length; i += 3) { idx.push(base + ix[i], base + ix[i + 2], base + ix[i + 1]); const v = ix[i] * vn;
            keys.push(vc && (!mk || mk === "#ffffff") ? qKey(lin2s(vc[v] / vcMax), lin2s(vc[v + 1] / vcMax), lin2s(vc[v + 2] / vcMax)) : mk); }
        }
        if (idx.length) out.push(...byColor(n.name || json.meshes[n.mesh].name || (EN ? "Mesh " : "메시 ") + (out.length + 1), mesh(pos, idx), keys));
      }
      for (const c of n.children || []) visit(c, m);
    };
    const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], sc = json.scenes?.[json.scene ?? 0];
    (sc ? sc.nodes : (json.nodes || []).map((_, i) => i)).forEach((n) => visit(n, I));
    if (!out.length) throw new Error("glTF");
    return out;
  }
  // STEP · IGES · BREP (CAD): 브라우저용 OpenCascade(occt-import-js, 약 7MB)를 처음 열 때 한 번만 받아 면을 삼각형으로 나눈다
  const OCCT = "https://cdn.jsdelivr.net/npm/occt-import-js@0.0.23/dist/";
  let occtP = null;
  const occt = () => occtP || (occtP = new Promise((ok, no) => {
    say(EN ? "Loading the STEP · IGES reader (about 7 MB, first time only)…" : "STEP · IGES 해석 프로그램을 불러오는 중입니다 (약 7MB, 처음 한 번만)…");
    busy(true, EN ? "Loading the STEP · IGES reader…" : "STEP · IGES 해석 프로그램을 받는 중…", EN ? "about 7 MB, first time only" : "약 7MB, 처음 한 번만 받습니다");
    const sc = d.createElement("script"); sc.src = OCCT + "occt-import-js.js"; sc.crossOrigin = "anonymous";
    sc.onload = () => window.occtimportjs({ locateFile: (f) => OCCT + f }).then(ok, no); sc.onerror = () => { occtP = null; no(new Error(EN ? "Could not load the STEP reader. Check your connection." : "STEP 해석 프로그램을 받지 못했습니다. 인터넷 연결을 확인해 주세요.")); };
    d.head.appendChild(sc);
  }));
  async function readCAD(buf, ext) {
    const o = await occt(); say(L.reading); busy(true, EN ? "Turning CAD surfaces into a mesh…" : "CAD 곡면을 삼각형으로 나누는 중…", EN ? "assemblies can take a while" : "조립품은 시간이 조금 걸립니다"); await paint();
    const fn = ext === "brep" ? "ReadBrepFile" : /ig/.test(ext) ? "ReadIgesFile" : "ReadStepFile";
    const r = o[fn](new Uint8Array(buf), { linearUnit: "millimeter", linearDeflectionType: "bounding_box_ratio", linearDeflection: 0.0008, angularDeflection: 0.4 });
    if (!r || !r.success || !r.meshes || !r.meshes.length) throw new Error(EN ? "No solid shape found in this CAD file." : "이 CAD 파일에서 형상을 찾지 못했습니다.");
    // CAD 는 면마다 꼭짓점을 따로 주므로, 같은 자리의 꼭짓점을 이어 닫힌 형상으로 만든다
    return r.meshes.flatMap((m, i) => { const P = m.attributes.position.array, I = m.index.array, flat = new Float32Array(I.length * 3);
      for (let k = 0; k < I.length; k++) { flat[k * 3] = P[I[k] * 3]; flat[k * 3 + 1] = P[I[k] * 3 + 1]; flat[k * 3 + 2] = P[I[k] * 3 + 2]; }
      // 색: 면(brep_faces)마다 정한 색 > 바디 색
      const nt = I.length / 3, body = m.color ? rgbKey(...m.color) : null, keys = new Array(nt).fill(body);
      for (const bf of m.brep_faces || []) if (bf.color) { const k = rgbKey(...bf.color); for (let t = bf.first; t <= bf.last && t < nt; t++) keys[t] = k; }
      return byColor(m.name || (EN ? "Body " : "바디 ") + (i + 1), weld(flat), keys); });
  }
  async function readFile(f, mtl) {
    const ext = f.name.split(".").pop().toLowerCase(), buf = await f.arrayBuffer(), txt = () => new TextDecoder().decode(buf);
    switch (ext) {
      case "stl": return readSTL(buf); case "obj": return readOBJ(txt(), mtl); case "off": return [part("", readOFF(txt()))]; case "ply": return readPLY(buf);
      case "3mf": return read3MF(buf); case "amf": return readAMF(buf); case "glb": return readGLTF(buf, true); case "gltf": return readGLTF(buf, false);
      case "step": case "stp": case "iges": case "igs": case "brep": return readCAD(buf, ext);
      default: throw new Error(L.unsupported);
    }
  }
  const merge = (list) => {
    const n = list.reduce((s, m) => s + m.pos.length, 0), t = list.reduce((s, m) => s + m.idx.length, 0), pos = new Float32Array(n), idx = new Uint32Array(t);
    let p = 0, q = 0; for (const m of list) { pos.set(m.pos, p); for (let i = 0; i < m.idx.length; i++) idx[q + i] = m.idx[i] + p / 3; p += m.pos.length; q += m.idx.length; }
    return mesh(pos, idx);
  };
  // 떨어진 덩어리 찾기: 꼭짓점을 공유하는 삼각형끼리 한 덩어리 (STL 하나에 공룡 여러 마리가 든 경우 등)
  function islands(m) {
    const n = m.pos.length / 3, par = new Int32Array(n).map((_, i) => i), I = m.idx;
    const find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) par[b] = a; };
    for (let t = 0; t < I.length; t += 3) { uni(I[t], I[t + 1]); uni(I[t], I[t + 2]); }
    const groups = new Map();
    for (let t = 0; t < I.length; t += 3) { const r = find(I[t]); let g = groups.get(r); if (!g) groups.set(r, (g = [])); g.push(t); }
    return groups;
  }
  function splitIslands(m, max = 400) {
    const groups = [...islands(m).values()].sort((a, b) => b.length - a.length);
    if (groups.length < 2) return [m];
    const keep = groups.slice(0, max - 1), rest = groups.slice(max - 1).flat(), out = [];
    const build = (tris, name) => {
      const map = new Map(), p = [], idx = new Uint32Array(tris.length * 3); let q = 0;
      for (const t of tris) for (let k = 0; k < 3; k++) { const v = m.idx[t + k]; let j = map.get(v); if (j === undefined) { j = p.length / 3; map.set(v, j); p.push(m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]); } idx[q++] = j; }
      return part(name, mesh(p, idx));
    };
    keep.forEach((g, i) => out.push(build(g, `${m.name || "part"} ${i + 1}`)));
    if (rest.length) out.push(build(rest, `${m.name || "part"} ${EN ? "(small pieces)" : "(작은 조각 모음)"}`));
    return out;
  }

  // ── 분석: 크기 · 부피 · 겉넓이 · 열린 모서리 ─────────────────────────
  function analyze(m, quick) {
    const P = m.pos, I = m.idx, mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { const v = P[i + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
    let vol = 0, area = 0; const edges = new Map();
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      const ax = P[a], ay = P[a + 1], az = P[a + 2], bx = P[b], by = P[b + 1], bz = P[b + 2], cx = P[c], cy = P[c + 1], cz = P[c + 2];
      vol += (ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx)) / 6;
      const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
      area += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
      if (!quick && I.length < 9e6) for (const [p, q] of [[I[t], I[t + 1]], [I[t + 1], I[t + 2]], [I[t + 2], I[t]]]) { const k = p < q ? p * 4294967296 + q : q * 4294967296 + p; edges.set(k, (edges.get(k) || 0) + 1); }
    }
    let open = 0; for (const c of edges.values()) if (c !== 2) open++;
    const signed = vol; vol = Math.abs(vol);
    const solid = vol / 1000 * 1.24, shell = Math.min(vol, area * 1.2), est = (shell + (vol - shell) * 0.15) / 1000 * 1.24;
    return { mn, mx, size: mx.map((v, k) => v - mn[k]), vol, signed, area, open, tris: I.length / 3, verts: P.length / 3, solid, est };
  }

  // ── 쓰기: 부품 목록을 받는다. 3MF · OBJ · GLB · 문자 STL은 부품을 따로 담고, 나머지는 하나로 합친다 ─────
  const enc = new TextEncoder(), f6 = (v) => +v.toFixed(5);
  const xmlEsc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const label = (p, i) => (p.name || `part ${i + 1}`).replace(/[\r\n]+/g, " ");
  const W = {
    stl(ps, name) {
      const m = ps.length > 1 ? merge(ps) : ps[0], n = m.idx.length / 3, b = new ArrayBuffer(84 + n * 50), dv = new DataView(b), P = m.pos, I = m.idx;
      const h = enc.encode("UrTeam 3D converter " + name); new Uint8Array(b).set(h.subarray(0, 80));
      dv.setUint32(80, n, true);
      for (let t = 0; t < n; t++) {
        const o = 84 + t * 50, a = I[t * 3] * 3, bb = I[t * 3 + 1] * 3, c = I[t * 3 + 2] * 3;
        const ux = P[bb] - P[a], uy = P[bb + 1] - P[a + 1], uz = P[bb + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
        let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
        dv.setFloat32(o, nx / l, true); dv.setFloat32(o + 4, ny / l, true); dv.setFloat32(o + 8, nz / l, true);
        for (const [j, v] of [[0, a], [1, bb], [2, c]]) for (let k = 0; k < 3; k++) dv.setFloat32(o + 12 + j * 12 + k * 4, P[v + k], true);
      }
      return new Blob([b]);
    },
    stla(ps) {
      const out = [];
      ps.forEach((m, i) => {
        const P = m.pos, I = m.idx, nm = label(m, i).replace(/\s+/g, "_");
        out.push(`solid ${nm}\n`);
        for (let t = 0; t < I.length; t += 3) { out.push(" facet normal 0 0 0\n  outer loop\n"); for (let j = 0; j < 3; j++) { const v = I[t + j] * 3; out.push(`   vertex ${f6(P[v])} ${f6(P[v + 1])} ${f6(P[v + 2])}\n`); } out.push("  endloop\n endfacet\n"); }
        out.push(`endsolid ${nm}\n`);
      });
      return new Blob(out);
    },
    obj(ps) {
      const out = ["# UrTeam 3D converter (ur-team.com/3d-converter/)\n"]; let base = 1;
      ps.forEach((m, i) => {
        const P = m.pos, I = m.idx; out.push(`o ${label(m, i)}\n`);
        for (let k = 0; k < P.length; k += 3) out.push(`v ${f6(P[k])} ${f6(P[k + 1])} ${f6(P[k + 2])}\n`);
        for (let t = 0; t < I.length; t += 3) out.push(`f ${I[t] + base} ${I[t + 1] + base} ${I[t + 2] + base}\n`);
        base += P.length / 3;
      });
      return new Blob(out);
    },
    off(ps) {
      const m = ps.length > 1 ? merge(ps) : ps[0], P = m.pos, I = m.idx, out = [`OFF\n${P.length / 3} ${I.length / 3} 0\n`];
      for (let i = 0; i < P.length; i += 3) out.push(`${f6(P[i])} ${f6(P[i + 1])} ${f6(P[i + 2])}\n`);
      for (let t = 0; t < I.length; t += 3) out.push(`3 ${I[t]} ${I[t + 1]} ${I[t + 2]}\n`);
      return new Blob(out);
    },
    ply(ps) {
      const m = ps.length > 1 ? merge(ps) : ps[0], nv = m.pos.length / 3, nf = m.idx.length / 3, head = enc.encode(`ply\nformat binary_little_endian 1.0\ncomment UrTeam 3D converter\nelement vertex ${nv}\nproperty float x\nproperty float y\nproperty float z\nelement face ${nf}\nproperty list uchar int vertex_indices\nend_header\n`);
      const b = new ArrayBuffer(nf * 13), dv = new DataView(b);
      for (let t = 0; t < nf; t++) { dv.setUint8(t * 13, 3); for (let j = 0; j < 3; j++) dv.setInt32(t * 13 + 1 + j * 4, m.idx[t * 3 + j], true); }
      return new Blob([head, m.pos.buffer.slice(m.pos.byteOffset, m.pos.byteOffset + m.pos.byteLength), b]);
    },
    async "3mf"(ps) {
      const objs = [], items = [], cols = ps.map((m) => m.col || m.autoCol), MID = ps.length + 1;
      ps.forEach((m, i) => {
        const P = m.pos, I = m.idx, vs = [], ts = [];
        for (let k = 0; k < P.length; k += 3) vs.push(`<vertex x="${f6(P[k])}" y="${f6(P[k + 1])}" z="${f6(P[k + 2])}"/>`);
        for (let t = 0; t < I.length; t += 3) ts.push(`<triangle v1="${I[t]}" v2="${I[t + 1]}" v3="${I[t + 2]}"/>`);
        objs.push(`<object id="${i + 1}" name="${xmlEsc(label(m, i))}" type="model"${cols[i] ? ` pid="${MID}" pindex="${i}"` : ""}><mesh><vertices>${vs.join("")}</vertices><triangles>${ts.join("")}</triangles></mesh></object>`);
        items.push(`<item objectid="${i + 1}"/>`);
      });
      const model = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><metadata name="Application">UrTeam 3D converter</metadata><resources>${cols.some(Boolean) ? `<basematerials id="${MID}">${ps.map((m, i) => `<base name="${xmlEsc(label(m, i))}" displaycolor="${(cols[i] ? toHex(cols[i].c) + (cols[i].a < 1 ? Math.round(cols[i].a * 255).toString(16).padStart(2, "0") : "") : "#D9D9D9").toUpperCase()}"/>`).join("")}</basematerials>` : ""}${objs.join("")}</resources><build>${items.join("")}</build></model>`;
      return zip([
        { name: "[Content_Types].xml", data: enc.encode('<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>') },
        { name: "_rels/.rels", data: enc.encode('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>') },
        { name: "3D/3dmodel.model", data: enc.encode(model) },
      ], true);
    },
    glb(ps) { // mm → m, Z 위 → Y 위. 부품 하나 = 노드 하나
      const chunks = [], views = [], accs = [], meshes = [], nodes = []; let off = 0;
      ps.forEach((m, i) => {
        const P = m.pos, n = P.length / 3, pos = new Float32Array(P.length), mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
        for (let j = 0; j < n; j++) { const v = [P[j * 3] / 1000, P[j * 3 + 2] / 1000, -P[j * 3 + 1] / 1000]; for (let k = 0; k < 3; k++) { pos[j * 3 + k] = v[k]; mn[k] = Math.min(mn[k], v[k]); mx[k] = Math.max(mx[k], v[k]); } }
        const idx = new Uint32Array(m.idx);
        views.push({ buffer: 0, byteOffset: off, byteLength: pos.byteLength, target: 34962 }); off += pos.byteLength;
        views.push({ buffer: 0, byteOffset: off, byteLength: idx.byteLength, target: 34963 }); off += idx.byteLength;
        accs.push({ bufferView: i * 2, componentType: 5126, count: n, type: "VEC3", min: mn, max: mx }, { bufferView: i * 2 + 1, componentType: 5125, count: idx.length, type: "SCALAR" });
        meshes.push({ name: label(m, i), primitives: [{ attributes: { POSITION: i * 2 }, indices: i * 2 + 1, material: i }] });
        nodes.push({ name: label(m, i), mesh: i });
        chunks.push(pos, idx);
      });
      const json = { asset: { version: "2.0", generator: "UrTeam 3D converter" }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes,
        materials: ps.map((m, i) => { const c = m.col || m.autoCol; return { name: label(m, i), ...(c && c.a < 1 ? { alphaMode: "BLEND" } : {}),
          pbrMetallicRoughness: { baseColorFactor: c ? [...c.c.map(s2lin), c.a] : [0.85, 0.85, 0.85, 1], metallicFactor: 0, roughnessFactor: 0.7 } }; }),
        buffers: [{ byteLength: off }], bufferViews: views, accessors: accs };
      let js = enc.encode(JSON.stringify(json)); const jp = (4 - (js.length % 4)) % 4; js = new Uint8Array([...js, ...new Array(jp).fill(32)]);
      const h = new DataView(new ArrayBuffer(20)), total = 12 + 8 + js.length + 8 + off;
      h.setUint32(0, 0x46546c67, true); h.setUint32(4, 2, true); h.setUint32(8, total, true); h.setUint32(12, js.length, true); h.setUint32(16, 0x4e4f534a, true);
      const bh = new DataView(new ArrayBuffer(8)); bh.setUint32(0, off, true); bh.setUint32(4, 0x004e4942, true);
      return new Blob([h, js, bh, ...chunks]);
    },
  };
  const EXT = { stl: "stl", stla: "stl", obj: "obj", off: "off", ply: "ply", "3mf": "3mf", glb: "glb" };
  const KEEPS = { stla: 1, obj: 1, "3mf": 1, glb: 1 }; // 한 파일 안에 부품을 따로 담는 형식

  // ── 화면: WebGL 뷰어 (부품마다 색을 달리해 그린다) ─────────────────────
  const cv = $("canvas[data-view]"), gl = cv.getContext("webgl2", { antialias: true, preserveDrawingBuffer: true });
  let prog, vao, parts = [], ranges = [], info = null, hi = -1, yaw = 0.7, pitch = 0.55, zoom = 1, drag = null, raf = 0;
  const COLORS = [[.15, .36, .96], [.93, .45, .12], [.12, .62, .42], [.78, .2, .5], [.55, .38, .9], [.85, .68, .1], [.1, .6, .75], [.6, .4, .25], [.4, .55, .15], [.9, .3, .3]];
  const colOf = (i) => parts[i].col || parts[i].autoCol || { c: parts.length === 1 ? COLORS[0] : COLORS[i % COLORS.length], a: 1 };
  const colorOf = (i) => colOf(i).c;
  if (gl) {
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
    prog = gl.createProgram();
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, `#version 300 es
      in vec3 aP; uniform vec3 uC; uniform float uS, uYaw, uPitch, uAsp; out vec3 vP;
      void main(){ vec3 p=(aP-uC)*uS; p=vec3(p.x,p.z,-p.y); float c=cos(uYaw),s=sin(uYaw); p=vec3(c*p.x+s*p.z,p.y,c*p.z-s*p.x); c=cos(uPitch); s=sin(uPitch); p=vec3(p.x,c*p.y-s*p.z,s*p.y+c*p.z);
        p.z-=3.0; vP=p; gl_Position=vec4(p.x*2.4/max(uAsp,1.),p.y*2.4*min(uAsp,1.),(p.z*10.5+10.)/-9.5,-p.z); }`));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float; in vec3 vP; uniform vec3 uCol; uniform float uA; out vec4 o;
      void main(){ vec3 n=normalize(cross(dFdx(vP),dFdy(vP))); if(n.z<0.) n=-n; vec3 L=normalize(vec3(.4,.7,.6));
        float k=.32+.62*max(dot(n,L),0.)+.14*max(dot(n,normalize(vec3(-.7,.1,.5))),0.); float sp=pow(max(dot(n,normalize(L+vec3(0,0,1))),0.),40.);
        o=vec4(uCol*k+sp*.25,uA); }`));
    gl.linkProgram(prog);
  }
  const U = (n) => gl.getUniformLocation(prog, n);
  function upload() { // 모든 부품을 한 버퍼에 넣고, 부품마다 그릴 구간만 기억한다
    if (!gl) return;
    const all = merge(parts); ranges = []; let q = 0; for (const p of parts) { ranges.push([q, p.idx.length]); q += p.idx.length; }
    gl.useProgram(prog); vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, all.pos, gl.STATIC_DRAW);
    const a = gl.getAttribLocation(prog, "aP"); gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 3, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, all.idx, gl.STATIC_DRAW);
    zoom = 1; kick();
  }
  function draw() {
    raf = 0; if (!gl || !info) return;
    const r = Math.min(devicePixelRatio || 1, 2), w = Math.round(cv.clientWidth * r), h = Math.round(cv.clientHeight * r);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
    gl.useProgram(prog); gl.bindVertexArray(vao);
    gl.uniform3fv(U("uC"), info.mn.map((v, k) => v + info.size[k] / 2)); gl.uniform1f(U("uS"), 2 / Math.max(1e-6, Math.hypot(...info.size)) * zoom);
    gl.uniform1f(U("uYaw"), yaw); gl.uniform1f(U("uPitch"), pitch); gl.uniform1f(U("uAsp"), w / h);
    const one = (i) => { const { c, a } = colOf(i); gl.uniform3fv(U("uCol"), hi < 0 || hi === i ? c : c.map((v) => v * 0.25 + 0.6)); gl.uniform1f(U("uA"), a); gl.drawElements(gl.TRIANGLES, ranges[i][1], gl.UNSIGNED_INT, ranges[i][0] * 4); };
    // 불투명한 부품을 먼저, 투명한 부품(투명 커버 등)은 나중에 겹쳐 그린다
    parts.forEach((p, i) => { if (p.on && colOf(i).a >= 1) one(i); });
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    parts.forEach((p, i) => { if (p.on && colOf(i).a < 1) one(i); });
    gl.depthMask(true); gl.disable(gl.BLEND);
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(draw); };
  cv.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener("pointermove", (e) => { if (!drag) return; yaw += (e.clientX - drag.x) * 0.01; pitch = Math.max(-1.4, Math.min(1.4, pitch + (e.clientY - drag.y) * 0.008)); drag = { x: e.clientX, y: e.clientY }; kick(); });
  const up = () => { drag = null; }; cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
  cv.addEventListener("wheel", (e) => { if (!info) return; e.preventDefault(); zoom = Math.max(0.3, Math.min(6, zoom * Math.exp(-e.deltaY * 0.0012))); kick(); }, { passive: false });
  addEventListener("resize", kick);

  // ── 화면: 파일 받기 · 부품 목록 · 정보 표시 · 내려받기 ──────────────────
  const fmt = (n, k = 1) => n.toLocaleString(EN ? "en-US" : "ko-KR", { maximumFractionDigits: k });
  const chosen = () => parts.filter((p) => p.on);
  let baseName = "model", srcFile = null;
  // ── 견적 근거: 올린 파일 정보 (파일 이름 · 크기 · 부피 · 겉넓이 · 예상 무게 · 수량). 견적 창과 비교 결과에 함께 보인다 ──
  function basisBox(qty, compact) {
    if (!info) return d.createDocumentFragment();
    const box = d.createElement("details"); box.className = "tl__basis" + (compact ? " is-compact" : ""); if (!compact) box.open = true;
    const sm = d.createElement("summary"); sm.textContent = EN ? "Quote based on your file" : "견적 근거 · 올린 파일"; box.appendChild(sm);
    const s = info.size, rows = [
      [EN ? "File" : "파일", srcFile ? `${srcFile.name} (${srcFile.mb < 1 ? fmt(Math.max(1, srcFile.mb * 1024), 0) + " KB" : fmt(srcFile.mb, 1) + " MB"})` : baseName],
      [EN ? "Size" : "크기 (가로 × 세로 × 높이)", `${fmt(s[0], 1)} × ${fmt(s[1], 1)} × ${fmt(s[2], 1)} mm`],
      [EN ? "Volume" : "부피", `${fmt(info.vol / 1000, 2)} cm³`],
      [EN ? "Surface" : "겉넓이", `${fmt(info.area / 100, 1)} cm²`],
      [EN ? "Est. weight" : "예상 무게", `${EN ? "about " : "약 "}${fmt(info.est, 1)} g`],
      [EN ? "Quantity" : "수량", `${qty}${EN ? " pcs" : "개"}`],
    ];
    if (parts.length > 1) rows.splice(1, 0, [EN ? "Parts" : "부품", `${chosen().length} / ${parts.length}${EN ? "" : "개"}`]);
    if (info.open) rows.push([EN ? "Check" : "확인 필요", EN ? `${fmt(info.open, 0)} open edges — we check before printing` : `열린 면 ${fmt(info.open, 0)}곳 · 출력 전에 확인해 드립니다`]);
    const dl = d.createElement("dl"); for (const [a, b] of rows) { const r = d.createElement("div"), dt = d.createElement("dt"), dd = d.createElement("dd"); dt.textContent = a; dd.textContent = b; r.append(dt, dd); dl.appendChild(r); }
    box.appendChild(dl);
    const p = d.createElement("p"); p.textContent = EN ? "Prices are calculated from this size, volume and quantity, with shipping and duties included." : "이 크기 · 부피 · 수량으로 소재별 가격을 계산했고, 배송비 · 관부가세를 넣었습니다."; box.appendChild(p);
    return box;
  }
  // [tools-sub] 무료 이용 횟수: 모델을 열 때 1번(만들기 도구는 처음 내려받을 때 1번). 막히면 tool-gate.js 가 구독 안내를 띄운다
  let paid = false; const gate = (o) => (window.UTGate ? window.UTGate.use(o) : Promise.resolve(true));
  // ── 읽는 중 표시: 3D 화면 가운데에 크게 (큰 파일은 몇 초 멈춘 것처럼 보이므로) ──────────
  let busyEl = null;
  function busy(on, title, sub) {
    const view = root.querySelector(".tl__view"); if (!view) return;
    if (!busyEl) { busyEl = d.createElement("div"); busyEl.className = "tl__busy"; busyEl.setAttribute("role", "status"); busyEl.setAttribute("aria-live", "polite"); busyEl.innerHTML = '<span class="tl__spin" aria-hidden="true"></span><b></b><small></small>'; view.appendChild(busyEl); }
    busyEl.hidden = !on; view.classList.toggle("is-busy", !!on);
    if (on) { busyEl.querySelector("b").textContent = title || L.reading; busyEl.querySelector("small").textContent = sub || ""; }
  }
  const paint = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30))); // 표시가 먼저 그려지게 한 숨 쉰다
  // 모델이 아주 작으면(가장 긴 변 10 mm 미만) cm · inch · m 로 만든 파일일 수 있다 → 한 번에 키우는 단추
  function unitHint() {
    let el = root.querySelector(".tl__unit"); if (el) el.remove();
    if (!info || scaleNow !== 1) return;
    const mx = Math.max(...info.size); if (!(mx > 0 && (mx < 10 || mx > 1000))) return;
    el = d.createElement("div"); el.className = "tl__unit";
    if (mx > 1000) { // 1 m 넘게 읽힘: 단위가 잘못 저장된 파일이 흔하다 → 한 번에 줄이는 단추
      const t = d.createElement("p"); t.innerHTML = EN ? `This model reads as <b>${fmt(mx, 0)} mm</b> long. If the file was saved in the wrong unit, scale it down:` : `모델이 가장 긴 변 <b>${fmt(mx, 0)} mm (약 ${fmt(mx / 1000, 1)} m)</b>로 아주 크게 읽혔습니다. 파일 단위가 잘못 저장된 경우가 많아요. 실제 크기에 맞게 눌러 주세요.`; el.appendChild(t);
      for (const [lab, f] of [[EN ? "÷10" : "1/10 로", 0.1], [EN ? "inch → mm ÷25.4" : "1/25.4 로 (inch 였어요)", 1 / 25.4], [EN ? "÷100" : "1/100 로", 0.01]]) {
        const b = d.createElement("button"); b.type = "button"; b.className = "btn btn--ghost"; b.textContent = `${lab} · ${fmt(mx * f, 0)} mm`;
        b.addEventListener("click", () => { rescale(f); el.remove(); say(EN ? "Scaled." : "크기를 줄였습니다. 크기 · 무게 · 견적이 다시 계산됩니다."); if (qdlg && qdlg.open) { quickInfo(); fillQuote(); } popNow(); }); el.appendChild(b);
      }
      const no = d.createElement("button"); no.type = "button"; no.className = "tl__x"; no.textContent = EN ? "It really is this big" : "원래 이 크기가 맞아요"; no.addEventListener("click", () => { el.remove(); popNow(); }); el.appendChild(no);
      const m = root.querySelector("[data-msg]"); (m || root.querySelector(".tl__view")).after(el); return;
    }
    const t = d.createElement("p"); t.innerHTML = EN ? `This model is only <b>${fmt(mx, 1)} mm</b> long. If it was made in cm, inches or metres, scale it up:` : `모델이 가장 긴 변 <b>${fmt(mx, 1)} mm</b>로 아주 작게 읽혔습니다. 원래 cm · inch · m 로 만든 파일이라면 눌러서 키워 주세요.`;
    el.appendChild(t);
    for (const [lab, f] of [[EN ? "cm → ×10" : "cm 였어요 (10배)", 10], [EN ? "inch → ×25.4" : "inch 였어요 (25.4배)", 25.4], [EN ? "m → ×1000" : "m 였어요 (1000배)", 1000]]) {
      const b = d.createElement("button"); b.type = "button"; b.className = "btn btn--ghost"; b.textContent = `${lab} · ${fmt(mx * f, 0)} mm`;
      b.addEventListener("click", () => { rescale(f); el.remove(); say(EN ? `Scaled ×${f}.` : `${f}배로 키웠습니다. 크기 · 무게가 다시 계산되었습니다.`); popNow(); }); el.appendChild(b);
    }
    const no = d.createElement("button"); no.type = "button"; no.className = "tl__x"; no.textContent = EN ? "It really is this small" : "원래 이 크기가 맞아요"; no.addEventListener("click", () => { el.remove(); popNow(); }); el.appendChild(no);
    const m = root.querySelector("[data-msg]"); (m || root.querySelector(".tl__view")).after(el);
  }
  // 결과 창(무게 계산 · 출력 검사): 모델이 아주 작게 읽혀 크기를 묻는 중이면, 손님이 크기를 정한 뒤에 띄운다
  // (그 전에 띄우면 몇 mm 짜리로 계산한 '0 g · 최소 금액'이 나와 말이 안 된다)
  let popLater = false;
  const popResult = () => { if ($("[data-check-out]")) resultCheck(); else if ($("[data-calc]")) { if (QS.jlc) openQuote(); else resultCalc(); } }; // 무게 계산 페이지: 즉시 견적이 켜져 있으면 공장 실제 가격 창을 바로 띄운다
  function popNow() { if (!popLater) return; popLater = false; setTimeout(popResult, 350); }
  async function load(files) {
    files = [...files].filter(Boolean); if (!files.length) return;
    say(L.reading); root.classList.remove("is-ready", "is-done"); offer(false);
    const mb = files.reduce((n, f) => n + f.size, 0) / 1048576;
    srcFile = { name: files.filter((f) => !/\.mtl$/i.test(f.name)).map((f) => f.name).join(", ") || files[0].name, mb };
    busy(true, files.length > 1 ? (EN ? `Reading ${files.length} files…` : `파일 ${files.length}개를 읽는 중…`) : (EN ? `Reading ${files[0].name}…` : `${files[0].name} 읽는 중…`),
      (EN ? `${fmt(mb, 1)} MB · ` : `${fmt(mb, 1)} MB · `) + (mb > 20 ? (EN ? "large files can take 10–30 seconds" : "큰 파일은 10~30초 걸릴 수 있습니다") : (EN ? "just a moment" : "잠시만 기다려 주세요")));
    await paint();
    try {
      const list = [], mtl = {};
      for (const f of files) if (/\.mtl$/i.test(f.name)) readMTL(await f.text(), mtl); // OBJ와 같이 고른 재질 파일(색)
      files = files.filter((f) => !/\.mtl$/i.test(f.name)); if (!files.length) throw new Error(EN ? "Please choose the .obj together with the .mtl file." : ".mtl 은 색 정보 파일입니다. .obj 파일과 함께 골라 주세요.");
      for (const f of files) {
        const ext = f.name.split(".").pop().toLowerCase(), stem = f.name.replace(/\.[^.]+$/, "");
        if (!IN.includes(ext)) throw new Error(`.${ext}: ${L.unsupported}`);
        const ps = await readFile(f, mtl);
        ps.forEach((p, i) => { p.name = ps.length === 1 ? (files.length > 1 || !p.name ? stem : p.name) : (files.length > 1 ? `${stem} / ` : "") + (p.name || `${L.part} ${i + 1}`); list.push(p); });
      }
      const s = +$("[data-scale]").value;
      if (s !== 1) for (const p of list) for (let i = 0; i < p.pos.length; i++) p.pos[i] *= s;
      busy(false);
      if (!(await gate({ files }))) return say(""); paid = true; // [tools-sub] 막히면 고른 파일로 출력 견적을 권한다
      busy(true, EN ? "Drawing the model…" : "모델을 화면에 그리는 중…", EN ? "almost done" : "거의 다 됐습니다"); await paint();
      use(list, files[0].name.replace(/\.[^.]+$/, "") + (files.length > 1 ? "_merged" : ""));
      unitHint();
      // 하나로 보이는 부품 안에 떨어진 조각이 여럿이면 나눌지 묻는다
      const loose = parts.length < 400 ? parts.reduce((n, p) => n + (p.idx.length < 6e6 ? Math.max(0, islands(p).size - 1) : 0), 0) : 0;
      $("[data-islands]").hidden = !loose;
      if (loose) $("[data-islands]").textContent = L.splitN(loose + parts.length);
      say(parts.length > 1 ? L.manyParts(parts.length) : L.done);
      busy(false);
      root.dispatchEvent(new CustomEvent("p3:ready"));
      if (!root.hasAttribute("data-compare")) { if (root.querySelector(".tl__unit")) popLater = true; else { popLater = false; setTimeout(popResult, 350); } }
    } catch (e) { busy(false); say(L.fail + (e.message || e), true); }
  }
  function use(list, name, quiet) { // 읽은 부품(또는 만든 모델)을 화면에 올린다
    parts = list; parts.forEach((p) => { p.on = true; if (!p.col) p.autoCol = p.fileCol || nameColor(p.name) || null; }); scaleNow = 1; if ($("[data-resize]")) $("[data-resize]").value = 100;
    baseName = name; upload(); refresh(); root.classList.add("is-ready"); offer(false);
    if (QS.jlc) setTimeout(() => partnerOpts().catch(() => {}), 50); // 모델을 열자마자 공장에 미리 올려 분석을 시작 → 견적 창을 열 때 기다림이 줄어든다
    if (!quiet) { beacon("open"); nudge(0); }
    if (root.hasAttribute("data-compare")) setTimeout(() => { priceReady.then(() => { openQuote(); runCompare(true); }); }, 250); // 견적 비교 페이지: 파일을 열면 팝업으로 바로 소재별 견적, 아래에는 비교 카드
  }
  // ── 모델을 열면 잠시 뒤 "3D 프린팅 예상 견적 받아보시겠어요?" 안내 (페이지마다 한 번, 다른 창이 열려 있으면 기다림) ──
  let nudgeEl = null;
  function nudge(n) {
    if (root.hasAttribute("data-compare") || n > 6) return;
    const key = "p3-nudge:" + location.pathname; try { if (sessionStorage.getItem(key)) return; } catch (e) {}
    setTimeout(() => {
      if (!parts.length || qdlg) return; // 견적 창을 이미 본 손님에게는 다시 권하지 않는다
      if (d.querySelector("dialog[open]")) return nudge(n + 1); // 결과 · 견적 창이 떠 있으면 닫힌 뒤에
      try { sessionStorage.setItem(key, "1"); } catch (e) {}
      if (!nudgeEl) {
        nudgeEl = d.createElement("aside"); nudgeEl.className = "p3-nudge"; nudgeEl.setAttribute("role", "dialog"); nudgeEl.setAttribute("aria-label", EN ? "Printing quote" : "3D 프린팅 예상 견적");
        nudgeEl.innerHTML = `<button type="button" class="p3-nudge__x" aria-label="${EN ? "Close" : "닫기"}">×</button><p class="p3-nudge__k"></p><p class="p3-nudge__h"></p><p class="p3-nudge__s"></p><div class="p3-nudge__b"><button type="button" class="btn btn--blue"></button><button type="button" class="btn btn--ghost"></button></div>`;
        nudgeEl.querySelector(".p3-nudge__h").textContent = EN ? "Want a 3D printing estimate for this model?" : "이 모델, 3D 프린팅 예상 견적 받아보시겠어요?";
        nudgeEl.querySelector(".p3-nudge__k").textContent = EN ? "Challenging the lowest print price in Korea" : "국내 최저가 출력 비용에 도전합니다";
        nudgeEl.querySelector(".p3-nudge__s").textContent = EN ? "Confident in our prices. See prices by material right away — free, no sign-up. Got a cheaper quote elsewhere? Show us and we will review ours." : "출력 비용, 자신 있습니다. 소재별 예상 금액을 바로 보여 드려요(무료 · 가입 없이). 다른 곳 견적서가 있으면 보여 주세요. 다시 검토해 드립니다.";
        const [yes, no] = nudgeEl.querySelectorAll(".p3-nudge__b button"); yes.textContent = EN ? "See estimate" : "예상 견적 받아보기"; no.textContent = EN ? "Not now" : "괜찮아요";
        const close = () => nudgeEl.classList.remove("is-on");
        yes.addEventListener("click", () => { close(); window.gtag && gtag("event", "p3_nudge_yes", { lead_page: location.pathname }); openQuote(); });
        no.addEventListener("click", close); nudgeEl.querySelector(".p3-nudge__x").addEventListener("click", close);
        d.body.appendChild(nudgeEl);
      }
      requestAnimationFrame(() => nudgeEl.classList.add("is-on"));
    }, n ? 3000 : 2500);
  }
  // 키링 · 리토판 만들기(p3-gen.js)가 만든 모델을 받는다
  root.addEventListener("p3:mesh", (e) => { const m = e.detail; paid = false; use([part(m.name, mesh(m.pos, m.idx))], m.file || m.name, true); say(m.msg || L.done); });
  // 새 무료 도구(p3-more.js)가 쓰는 창구: 연 모델 읽기 · 결과 올리기 · 견적 창 열기
  root.p3 = {
    parts: () => parts, chosen: () => chosen(), info: () => info, name: () => baseName, merge, analyze, say,
    mk: (name, pos, idx) => part(name, mesh(pos, idx)),
    put(list, name, msg) { paid = false; use(list, name, true); if (msg) say(msg); },
    quote: () => openQuote(),
  };
  function refresh() { // 보이는 부품만으로 정보를 다시 계산한다
    const on = chosen();
    info = on.length ? analyze(on.length > 1 ? merge(on) : on[0]) : null;
    list(); show(); calc(); check(); kick(); qbtn();
  }
  function list() {
    const box = $("[data-parts]"), wrap = $("[data-parts-wrap]");
    wrap.hidden = !parts.length; box.textContent = "";
    $("[data-parts-count]").textContent = parts.length > 1 ? `${parts.length}${L.partsUnit} · ${L.showing} ${chosen().length}` : "";
    $("[data-each-wrap]").hidden = chosen().length < 2;
    parts.forEach((p, i) => {
      p.st = p.st || analyze(p, true);
      const li = d.createElement("li"), lab = d.createElement("label"), cb = d.createElement("input"), dot = d.createElement("i"), nm = d.createElement("span"), meta = d.createElement("small");
      cb.type = "checkbox"; cb.checked = p.on; cb.addEventListener("change", () => { p.on = cb.checked; refresh(); });
      const sw = d.createElement("button"); sw.type = "button"; sw.className = "tl__sw" + (colOf(i).a < 1 ? " is-clear" : "");
      sw.style.setProperty("--c", `rgb(${colorOf(i).map((v) => Math.round(v * 255)).join(",")})`); sw.title = sw.ariaLabel = `${p.name} ${EN ? "color" : "색 바꾸기"}`;
      sw.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); palette(sw, i); });
      nm.textContent = p.name; meta.textContent = `${p.st.size.map((v) => fmt(v, 0)).join("×")} mm · ${p.st.est < 0.1 ? "" : EN ? "about " : "약 "}${gram(p.st.est)}`;
      lab.append(cb, sw, nm, meta); li.appendChild(lab);
      li.addEventListener("pointerenter", () => { if (parts.length > 1) { hi = i; kick(); } });
      li.addEventListener("pointerleave", () => { hi = -1; kick(); });
      box.appendChild(li);
    });
  }
  // 색 고르기 창: 자주 쓰는 필라멘트 · 레진 색 + 투명 + 직접 고르기 + 원래대로
  const SW = [["흰색", "White", "#F0F0EB"], ["검정", "Black", "#222224"], ["회색", "Gray", "#9EA3AB"], ["빨강", "Red", "#D92929"], ["주황", "Orange", "#F5801F"], ["노랑", "Yellow", "#F7D124"],
    ["초록", "Green", "#299952"], ["파랑", "Blue", "#2961E0"], ["남색", "Navy", "#1C296B"], ["보라", "Purple", "#8552C7"], ["분홍", "Pink", "#F585B8"], ["갈색", "Brown", "#855733"], ["금색", "Gold", "#D6AB38"], ["투명", "Clear", "#CCE0EE61"]];
  let pal = null;
  function palette(btn, i) {
    if (pal) { const same = pal.dataset.i == i; pal.remove(); pal = null; if (same) return; }
    pal = d.createElement("div"); pal.className = "tl__pal"; pal.dataset.i = i; pal.setAttribute("role", "dialog"); pal.setAttribute("aria-label", `${parts[i].name} ${EN ? "color" : "색"}`);
    const set = (c) => { parts[i].col = c; pal?.remove(); pal = null; list(); kick(); btn.focus?.(); };
    for (const [ko, en, hx] of SW) { const b = d.createElement("button"); b.type = "button"; b.title = b.ariaLabel = EN ? en : ko; b.style.setProperty("--c", hx.slice(0, 7)); if (hx.length > 7) b.className = "is-clear"; b.addEventListener("click", () => set(fromHex(hx))); pal.appendChild(b); }
    const row = d.createElement("div"), pick = d.createElement("label"), inp = d.createElement("input"), back = d.createElement("button");
    inp.type = "color"; inp.value = toHex(colorOf(i)); inp.addEventListener("change", () => set({ c: fromHex(inp.value).c, a: 1 }));
    pick.append(inp, d.createTextNode(EN ? "Custom" : "직접 고르기")); back.type = "button"; back.textContent = EN ? "Reset" : "원래대로"; back.addEventListener("click", () => set(null));
    row.append(pick, back); pal.appendChild(row); d.body.appendChild(pal);
    const r = btn.getBoundingClientRect(), w = Math.min(232, innerWidth - 16);
    pal.style.left = Math.max(8, Math.min(r.left, innerWidth - w - 8)) + "px"; pal.style.top = (r.bottom + 6 + scrollY) + "px";
    pal.querySelector("button")?.focus();
  }
  d.addEventListener("click", (e) => { if (pal && !pal.contains(e.target)) { pal.remove(); pal = null; } });
  d.addEventListener("keydown", (e) => { if (e.key === "Escape" && pal) { const i = pal.dataset.i; pal.remove(); pal = null; d.querySelectorAll("[data-parts] .tl__sw")[i]?.focus(); } });
  function show() {
    const dl = $("[data-info]"); dl.textContent = "";
    if (!info) { dl.innerHTML = `<div><dt>${L.size}</dt><dd>${L.noneShown}</dd></div>`; return; }
    const s = info.size, rows = [
      [L.size, `${fmt(s[0])} × ${fmt(s[1])} × ${fmt(s[2])} mm`], [L.tris, fmt(info.tris, 0)], [L.verts, fmt(info.verts, 0)],
      [L.vol, `${fmt(info.vol / 1000, 2)} cm³`], [L.area, `${fmt(info.area / 100, 1)} cm²`],
      [L.solid, `${fmt(info.solid, 1)} g`], [L.est, `${EN ? "about " : "약 "}${fmt(info.est, 1)} g`],
      [L.open, info.open ? `${fmt(info.open, 0)} ${L.notClosed}` : L.closed],
    ];
    if (parts.length > 1) rows.unshift([L.partsLabel, `${chosen().length} / ${parts.length}`]);
    for (const [a, b] of rows) { const r = d.createElement("div"), dt = d.createElement("dt"), dd = d.createElement("dd"); dt.textContent = a; dd.textContent = b; r.append(dt, dd); dl.appendChild(r); }
    $("[data-info-open]").classList.toggle("is-bad", !!info.open);
    const lg = $("[data-longest]"); if (lg && d.activeElement !== lg) lg.value = +Math.max(...info.size).toFixed(2);
    const on = chosen();
    try { sessionStorage.setItem("p3-prefill", JSON.stringify({ src: (d.querySelector("h1")?.textContent || "").trim(), srcPath: location.pathname, size: `${Math.round(s[0])} × ${Math.round(s[1])} × ${Math.round(s[2])} mm`, item: `${baseName}${on.length > 1 ? ` (${L.partsLabel} ${on.length}${L.partsUnit})` : ""} (${fmt(info.vol / 1000, 1)} cm³)` })); } catch (e) {}
  }
  const save = (blob, name) => { const a = d.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; d.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
  const safe = (t) => t.replace(/[\\/:*?"<>|]+/g, "_").replace(/\s+/g, "_").slice(0, 80) || "part";
  async function exportIt() {
    const on = chosen(); if (!on.length) return say(L.noneShown, true);
    if (!paid && !(await gate())) return; paid = true; // [tools-sub]
    const to = $("[data-to]").value, pack = $("[data-pack]").value, part = +$("[data-split]").value * 1024 * 1024, each = on.length > 1 && $("[data-each]").value === "each";
    say(L.making);
    try {
      let blob, name;
      if (each) { // 부품마다 따로 만든 뒤 ZIP 하나로 묶는다
        const used = new Map(), files = [];
        for (const p of on) { let n = safe(p.name); const c = used.get(n) || 0; used.set(n, c + 1); if (c) n += "_" + (c + 1); files.push({ name: `${n}.${EXT[to]}`, data: new Uint8Array(await (await W[to]([p], n)).arrayBuffer()) }); }
        blob = await zip(files, true); name = `${baseName}_${on.length}parts.zip`;
      } else {
        blob = await W[to](on, baseName); name = `${baseName}.${EXT[to]}`;
        if (pack === "zip" || part) { blob = await zip([{ name, data: new Uint8Array(await blob.arrayBuffer()) }], true); name += ".zip"; }
      }
      if (part && blob.size > part) {
        const n = Math.ceil(blob.size / part);
        for (let i = 0; i < n; i++) { save(blob.slice(i * part, (i + 1) * part), `${name}.${String(i + 1).padStart(3, "0")}`); await new Promise((r) => setTimeout(r, 350)); }
        say(`${L.saved}: ${name}.001 ~ .${String(n).padStart(3, "0")} (${n}${L.files})`);
      } else { save(blob, name); say(`${L.saved}: ${name} (${fmt(blob.size / 1048576, 2)} MB)${on.length > 1 && !each && !KEEPS[to] ? " · " + L.merged : ""}`); }
      root.classList.add("is-done"); offer(true); beacon("export");
    } catch (e) { say(L.fail + (e.message || e), true); }
  }
  // 변환이 끝나면 출력 제안을 띄운다
  // 내려받기가 시작된 뒤 잠깐 있다가 팝업으로 띄운다. 파일을 새로 열 때까지 한 번만
  let offered = false, offerT = 0;
  function offer(on) {
    const o = $("[data-offer]"); if (!o || !o.showModal) return;
    clearTimeout(offerT);
    if (!on) { offered = false; if (o.open) o.close(); return; }
    if (offered) return; offered = true;
    offerT = setTimeout(() => { if (offered && !o.open) o.showModal(); }, 600);
  }
  const pick = $("input[type=file]"), zone = $("[data-drop]");
  pick.addEventListener("change", () => load(pick.files));
  zone.addEventListener("dragover", (e) => { e.preventDefault(); zone.classList.add("is-over"); });
  zone.addEventListener("dragleave", () => zone.classList.remove("is-over"));
  zone.addEventListener("drop", (e) => { e.preventDefault(); zone.classList.remove("is-over"); load(e.dataTransfer.files); });
  $("[data-go]").addEventListener("click", exportIt);
  $("[data-png]").addEventListener("click", async () => { if (!info || (!paid && !(await gate()))) return; paid = true; draw(); cv.toBlob((b) => b && save(b, baseName + ".png"), "image/png"); });
  $("[data-all]").addEventListener("click", () => { parts.forEach((p) => { p.on = true; }); refresh(); });
  $("[data-none]").addEventListener("click", () => { parts.forEach((p) => { p.on = false; }); refresh(); });
  $("[data-islands]").addEventListener("click", () => {
    say(L.reading);
    setTimeout(() => {
      const next = parts.flatMap((p) => (p.on ? splitIslands(p) : [p])); next.forEach((p) => { if (p.on === undefined) p.on = true; });
      parts = next; upload(); refresh(); $("[data-islands]").hidden = true; say(L.manyParts(parts.length));
    }, 20);
  });
  root.querySelectorAll("[data-offer-close]").forEach((b) => b.addEventListener("click", () => $("[data-offer]").close()));
  $("[data-offer]")?.addEventListener("click", (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }); // 바깥 어두운 곳을 누르면 닫기

  // ── 크기 조절 (%, 또는 가장 긴 변 mm) ─────────────────────────────
  let scaleNow = 1;
  function rescale(f) {
    if (!parts.length || !(f > 0)) return;
    const r = f / scaleNow; scaleNow = f;
    for (const p of parts) { for (let i = 0; i < p.pos.length; i++) p.pos[i] *= r; p.st = null; }
    upload(); refresh();
    const rz = $("[data-resize]"), lg = $("[data-longest]");
    if (rz) rz.value = +(f * 100).toFixed(2);
    if (lg && info) lg.value = +Math.max(...info.size).toFixed(2);
  }
  $("[data-resize]")?.addEventListener("change", (e) => rescale(+e.target.value / 100));
  $("[data-longest]")?.addEventListener("change", (e) => { if (info) rescale(scaleNow * +e.target.value / Math.max(...info.size)); });

  // ── 무게 · 재료 계산 ([data-calc] 가 있는 페이지) ─────────────────────
  const MAT = { pla: [1.24, "PLA"], petg: [1.27, "PETG"], abs: [1.04, "ABS"], asa: [1.07, "ASA"], tpu: [1.21, "TPU"], resin: [1.12, EN ? "Resin (SLA)" : "레진 (SLA)"] };
  let lastCalc = null, lastCheck = null, PRICE = {};
  const priceReady = fetch("/api/price").then((r) => r.json()).then((j) => { PRICE = j || {}; calc(); qbtn(); }).catch(() => {});
  let QS = { jlc: false }; fetch("/api/quote/status").then((r) => r.json()).then((j) => { QS = j ? { ...j, jlc: !!(j.on ?? j.jlc) } : QS; qbtn(); }).catch(() => {});
  function gram(g) { return g > 0 && g < 0.1 ? (EN ? "under 0.1 g" : "0.1 g 미만") : `${fmt(g, 1)} g`; }
  function calc() {
    const box = $("[data-calc]"); if (!box) return;
    const out = $("[data-calc-out]");
    if (!info) { out.textContent = EN ? "Open a model to see the estimate." : "모델을 열면 계산됩니다."; return; }
    const m = $("[data-mat]").value, fill = +$("[data-fill]").value / 100, walls = +$("[data-walls]").value, qty = Math.max(1, +$("[data-qty]").value || 1);
    const resin = m === "resin", t = resin ? 2 : walls * 0.42;
    const shell = Math.min(info.vol, info.area * t), cm3 = (fill >= 1 ? info.vol : shell + (info.vol - shell) * fill) / 1000, g = cm3 * MAT[m][0];
    const r = $("[data-dia]")?.value === "2.85" ? 0.1425 : 0.0875, len = cm3 / (Math.PI * r * r) / 100;
    const rows = [[EN ? "Material used" : "쓰이는 재료", `${fmt(cm3, 2)} cm³`], [EN ? "Weight (1 pc)" : "무게 (1개)", gram(g)],
      resin ? [EN ? "Resin" : "레진 양", `${fmt(cm3, 1)} ml`] : [EN ? "Filament length" : "필라멘트 길이", `${fmt(len, 2)} m`]];
    if (qty > 1) rows.push([EN ? `Total for ${qty}` : `${qty}개 합계`, `${fmt(g * qty, 1)} g`]);
    const rate = +PRICE[m] || 0, price = rate ? Math.max(+PRICE.min || 0, Math.round(g * qty * rate / 100) * 100) : 0;
    if (price) rows.push([EN ? "Estimated price" : "예상 금액", `${EN ? "about ₩" : "약 "}${fmt(price, 0)}${EN ? "" : "원"}`]);
    lastCalc = { g: g * qty, one: g, mat: MAT[m][1], qty, price, min: price > 0 && price === (+PRICE.min || 0) };
    out.textContent = "";
    for (const [a, b] of rows) { const r2 = d.createElement("div"), dt = d.createElement("dt"), dd = d.createElement("dd"); dt.textContent = a; dd.textContent = b; r2.append(dt, dd); out.appendChild(r2); }
    try { const pf = JSON.parse(sessionStorage.getItem("p3-prefill") || "{}"); pf.item = `${pf.item || baseName} · ${MAT[m][1]} ${EN ? "about" : "약"} ${fmt(g * qty, 0)} g${qty > 1 ? ` (${qty}${EN ? " pcs" : "개"})` : ""}`; sessionStorage.setItem("p3-prefill", JSON.stringify(pf)); } catch (e) {}
  }
  root.querySelectorAll("[data-mat],[data-fill],[data-walls],[data-qty],[data-dia]").forEach((x) => x.addEventListener("input", calc));
  $("[data-mat]")?.addEventListener("change", () => { const r = $("[data-mat]").value === "resin"; $("[data-walls-wrap]").hidden = r; });

  // ── 출력 가능 검사 ([data-check] 가 있는 페이지) ──────────────────────
  function check() {
    const box = $("[data-check-out]"); if (!box) return;
    box.textContent = "";
    if (!info) return;
    const s = info.size, mx = Math.max(...s), mnD = Math.min(...s), on = chosen();
    let loose = 0; if (on.length < 400) for (const p of on) if (p.idx.length < 6e6) loose += islands(p).size; else loose += 1;
    const flipped = on.filter((p) => (p.st || analyze(p, true)).signed < 0).length;
    const K = EN ? {
      ok: "OK", warn: "Check", bad: "Fix needed",
    } : { ok: "통과", warn: "확인", bad: "수정 필요" };
    const items = [
      info.open ? ["bad", EN ? "Holes / open edges" : "구멍 · 열린 모서리", EN ? `${fmt(info.open, 0)} open edges. The slicer may fill or skip these areas.` : `열린 모서리 ${fmt(info.open, 0)}개. 슬라이서가 이 부분을 비우거나 잘못 채울 수 있습니다.`]
        : ["ok", EN ? "Closed shape" : "닫힌 형상", EN ? "No holes found. The model is watertight." : "구멍이 없습니다. 안이 꽉 막힌 형상입니다."],
      flipped ? ["bad", EN ? "Inverted faces" : "뒤집힌 면", EN ? `${flipped} part(s) have faces pointing inward.` : `부품 ${flipped}개의 면이 안쪽을 향합니다. 출력 시 안팎이 바뀔 수 있습니다.`]
        : ["ok", EN ? "Face direction" : "면 방향", EN ? "Faces point outward." : "면이 바깥을 향합니다."],
      mx > 2000 || mx < 3 ? ["warn", EN ? "Unit" : "단위", EN ? `Longest side is ${fmt(mx)} mm. The file may be in m or inch. Change 'Original unit'.` : `가장 긴 변이 ${fmt(mx)} mm 입니다. 원래 m · inch 로 만든 파일일 수 있습니다. '원본 단위'를 바꿔 보세요.`]
        : ["ok", EN ? "Unit" : "단위", EN ? `${fmt(s[0])} × ${fmt(s[1])} × ${fmt(s[2])} mm looks reasonable.` : `${fmt(s[0])} × ${fmt(s[1])} × ${fmt(s[2])} mm, 자연스러운 크기입니다.`],
      mx > 256 ? ["warn", EN ? "Build size" : "출력 크기", EN ? "Larger than a typical 256 mm printer. It will be printed in pieces and joined." : "일반 프린터(256 mm)보다 큽니다. 나눠 출력한 뒤 붙여야 합니다. 분할 설계도 도와드립니다."]
        : ["ok", EN ? "Build size" : "출력 크기", EN ? "Fits a typical printer in one piece." : "일반 프린터에서 한 번에 출력할 수 있는 크기입니다."],
      mnD > 0 && mnD < 1.2 ? ["warn", EN ? "Very thin" : "아주 얇음", EN ? `The thinnest side is ${fmt(mnD, 2)} mm. Below about 1.2 mm may break or not print.` : `가장 얇은 방향이 ${fmt(mnD, 2)} mm 입니다. 1.2 mm 보다 얇으면 부러지거나 출력되지 않을 수 있습니다.`] : null,
      loose > on.length ? ["warn", EN ? "Loose pieces" : "떨어진 조각", EN ? `${loose} separate pieces. Small floating pieces need support or may be lost.` : `서로 떨어진 조각이 ${loose}개입니다. 공중에 뜬 작은 조각은 받침이 필요하거나 떨어져 나갈 수 있습니다.`] : null,
      info.tris > 2e6 ? ["warn", EN ? "File weight" : "용량", EN ? `${fmt(info.tris, 0)} triangles. Slicers get slow; it can be simplified.` : `삼각형이 ${fmt(info.tris, 0)}개로 무겁습니다. 슬라이서가 느려질 수 있어 줄이는 편이 좋습니다.`] : null,
    ].filter(Boolean);
    const bad = items.filter((x) => x[0] === "bad").length, warn = items.filter((x) => x[0] === "warn").length;
    const head = d.createElement("p"); head.className = "tl__ck-sum " + (bad ? "is-bad" : warn ? "is-warn" : "is-ok");
    head.textContent = bad ? (EN ? `${bad} problem(s) to fix before printing.` : `출력 전에 고쳐야 할 문제가 ${bad}개 있습니다.`) : warn ? (EN ? `Printable, ${warn} item(s) to check.` : `출력은 가능하고, 확인할 점이 ${warn}개 있습니다.`) : (EN ? "Ready to print." : "바로 출력할 수 있는 상태입니다.");
    box.appendChild(head);
    const ul = d.createElement("ul"); ul.className = "tl__ck";
    for (const [k, t, msg] of items) { const li = d.createElement("li"), b = d.createElement("b"), sp = d.createElement("span"), em = d.createElement("em"); li.className = "is-" + k; em.textContent = K[k]; b.textContent = t; sp.textContent = msg; li.append(em, b, sp); ul.appendChild(li); }
    box.appendChild(ul);
    if (info.open || flipped) { const fx = d.createElement("button"); fx.type = "button"; fx.className = "btn btn--blue tl__fix"; fx.textContent = EN ? "Repair automatically" : "자동으로 고치기"; fx.addEventListener("click", runRepair); box.appendChild(fx); }
    lastCheck = { head: head.textContent, bad, warn };
  }

  // ── 결과 팝업 (무게 계산 · 출력 검사) ─────────────────────────────
  function showResult(k, h, node, p, cta, fix) {
    const dlg = $("[data-result]"); if (!dlg || !dlg.showModal) return;
    $("[data-result-k]").textContent = k; $("[data-result-h]").textContent = h; $("[data-result-p]").textContent = p; $("[data-result-cta]").textContent = cta;
    const body = $("[data-result-body]"); body.textContent = ""; if (node) body.appendChild(node.cloneNode(true));
    if (fix) { const fx = d.createElement("button"); fx.type = "button"; fx.className = "btn btn--blue tl__fix"; fx.textContent = EN ? "Repair automatically" : "자동으로 고치기"; fx.addEventListener("click", () => { $("[data-result]").close(); runRepair(); }); body.appendChild(fx); }
    if (offerT) clearTimeout(offerT); const off = $("[data-offer]"); if (off?.open) off.close();
    if (!dlg.open) dlg.showModal();
  }
  function resultCalc() {
    if (!info || !lastCalc) return;
    showResult(EN ? "Estimate" : "계산 결과", (EN ? `About ${gram(lastCalc.g)} of ${lastCalc.mat}` : `${lastCalc.mat} ${lastCalc.g < 0.1 ? "" : "약 "}${gram(lastCalc.g)}`) + (lastCalc.price ? (EN ? ` · about ₩${fmt(lastCalc.price, 0)}` : ` · 약 ${fmt(lastCalc.price, 0)}원`) : ""), $("[data-calc-out]"),
      EN ? "Supports and brims are not included; real prints are usually 10–30 % heavier. Send the file and we will review it and quote by the actual material weight." : (lastCalc.min ? "아주 작은 모델이라 최소 금액이 적용되었습니다. " : "") + (lastCalc.price ? "예상 금액은 모델 출력만 계산한 참고 값이며, 크기 · 난이도 · 후처리에 따라 달라집니다. 상세한 견적은 문의 부탁드립니다. " : "") + "받침(서포트)과 바닥판은 빠진 값이라 실제로는 보통 10~30% 더 나옵니다. 파일을 보내 주시면 출력 전에 검토해 피드백을 드리고, 실제로 쓰인 재료 무게로 정확히 견적해 드립니다.",
      EN ? "Get a print quote" : "이 무게로 출력 견적 받기");
  }
  function resultCheck() {
    if (!info || !lastCheck) return;
    showResult(EN ? "Check result" : "검사 결과", lastCheck.head, $("[data-check-out] ul.tl__ck"),
      lastCheck.bad ? (EN ? "We can review and fix the file, then print it." : "문제가 있는 파일도 괜찮습니다. 유어팀이 파일을 검토해 문제점을 피드백 드리고, 바로잡은 모델로 출력까지 진행합니다.")
        : (EN ? "Automatic checks cannot see thin walls or support needs. We review every file by hand before printing." : "자동 검사로는 부분적으로 얇은 벽, 받침이 필요한 기울기까지는 알 수 없습니다. 출력 전에 사람이 직접 한 번 더 검토해 드립니다."),
      lastCheck.bad ? (EN ? "Ask us to review and fix" : "파일 검토 · 수정 요청하기") : (EN ? "Get a print quote" : "이 모델 출력 견적 받기"), !!(info && info.open) || /뒤집힌|Inverted/.test(lastCheck.head + ($("[data-check-out]")?.textContent || "")) && lastCheck.bad > 0);
  }
  root.querySelectorAll("[data-result-close]").forEach((b) => b.addEventListener("click", () => $("[data-result]").close()));
  $("[data-result]")?.addEventListener("click", (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
  $("[data-calc-go]")?.addEventListener("click", resultCalc);
  $("[data-check-go]")?.addEventListener("click", resultCheck);

  // ── 사용 기록 (도구별 파일 연 수 · 내려받기 · 견적 클릭). 같은 페이지에서 같은 일은 한 번만 센다 ──
  // ── A/B 시험 (2026-12-13, 사장님 결정): 견적을 바로 다 보여 주기(open) vs 'OO원부터'만 보여 주고 연락처를 남기면 전체 견적(gate) ──
  // 브라우저마다 반반으로 한 번 정하고 계속 같은 쪽. ?qab=gate · ?qab=open 으로 직접 볼 수 있다. 영문 화면은 늘 open.
  // 센 것: 견적 본 수(view) · 연락처 남김(lead) · 결제 시작(pay) → /api/t?e=ab, 관리자 '무료 도구 통계'의 A/B 카드. 문의에도 ab 가 실린다.
  const AB = (() => { if (EN) return "open"; try { const q = new URLSearchParams(location.search).get("qab"); let v = q === "gate" || q === "open" ? q : localStorage.getItem("ut-qab");
    if (v !== "open" && v !== "gate") v = Math.random() < 0.5 ? "open" : "gate"; localStorage.setItem("ut-qab", v); return v; } catch (e) { return "open"; } })();
  let OWNER = false; // 관리자(사장님 · 직원) 로그인한 기기: 늘 전체 견적이 보이고, A/B 숫자에는 세지 않는다
  if (!EN) fetch("/api/me", { credentials: "same-origin" }).then((r) => r.json()).then((j) => { if (j && j.owner) { OWNER = true; d.dispatchEvent(new Event("ut-qopen")); } }).catch(() => {});
  // B 는 연락처를 남기면 그 자리에서 전체 견적이 열린다 (2026-12-15 사장님: 답을 기다리게 하지 않기). 담당자 연락은 그대로.
  const qSent = () => { try { return typeof baseName !== "undefined" && baseName ? sessionStorage.getItem("ut-qsent:" + baseName) : null; } catch (e) { return null; } };
  const qOpen = () => AB === "open" || OWNER || !!qSent();
  function sentNote() { const via = qSent(); if (!via || AB === "open" || OWNER) return null; const p = d.createElement("p"); p.className = "tl__gate-ok"; p.setAttribute("role", "status");
    p.textContent = `견적 요청을 받았어요. 아래가 소재별 전체 견적입니다. 담당자가 ${via === "email" ? "이메일로" : via === "kakao" ? "카카오톡으로" : "문자나 전화로"} 맞는 소재와 상세 견적을 다시 안내해 드려요.`; return p; }
  function abHit(kind) { if (OWNER) return; try { const k = "ut-ab:" + kind; if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1");
    navigator.sendBeacon?.(`/api/t?e=ab&p=/${kind}/${AB}`); window.gtag && gtag("event", "qab_" + kind, { qab: AB }); } catch (e) {} }
  // 연락처를 남기면 얻는 것 (유어팀이 실제로 하는 일만)
  const GATE_WHY = [["소재별 전체 견적 바로 보기", "연락처를 남기면 이 화면에서 바로 소재마다 금액과 받는 기간이 열려요."],
    ["무료 파일 검사", "출력 전에 담당자가 두께, 구멍, 크기 문제를 확인하고 먼저 알려 드려요."],
    ["쓰임새에 맞는 소재 제안", "전시용인지, 힘을 받는 부품인지 들어 보고 맞는 소재와 더 싼 대안을 골라 드려요."],
    ["수량, 납기 상담", "많이 맡기거나 급할 때 맞는 방법을 함께 찾습니다."]];
  // 공장에서 이 크기로는 못 만든다고 할 때: 이유 + 크기 바꾸기(단위 실수가 흔함) + 그대로 상담
  function tooBig(opts, qty) {
    const mx = info ? Math.max(...info.size) : 0, why = [...new Set(opts.map((o) => o.reason).filter(Boolean))].slice(0, 2).join(" / ");
    const box = d.createElement("div"); box.className = "tl__big";
    const h = d.createElement("p"); h.className = "tl__big-h"; h.textContent = EN ? "The factory cannot make this model at this size" : "이 크기로는 공장에서 만들 수 없다고 나왔어요"; box.appendChild(h);
    const t = d.createElement("p"); t.textContent = (EN ? `Longest side ${fmt(mx, 0)} mm. ` : `지금 모델은 가장 긴 변이 ${fmt(mx, 0)} mm (약 ${fmt(mx / 10, 0)} cm) 입니다. `) + (mx > 400 ? (EN ? "If the file was saved in the wrong unit, shrink it below." : "파일 단위가 잘못 저장되면 실제보다 10배, 25.4배 크게 읽히기도 해요. 실제 크기로 바꿔서 다시 견적을 받아 보세요.") : "");
    box.appendChild(t);
    if (why) { const w = d.createElement("p"); w.className = "tl__small"; w.textContent = (EN ? "Factory says: " : "공장 답변: ") + why; box.appendChild(w); }
    const row = d.createElement("div"); row.className = "tl__big-row";
    const go = (f) => { rescale(scaleNow * f); fillQuote(); quickInfo(); };
    for (const f of [0.1, 1 / 25.4]) if (mx * f >= 5) { const b = d.createElement("button"); b.type = "button"; b.className = "btn btn--ghost"; b.textContent = EN ? `×${fmt(f, 3)} · ${fmt(mx * f, 0)} mm` : `${f === 0.1 ? "1/10 로" : "inch 였어요 (1/25.4)"} · ${fmt(mx * f, 0)} mm`; b.addEventListener("click", () => go(f)); row.appendChild(b); }
    const lab = d.createElement("label"); lab.className = "tl__big-in"; lab.textContent = EN ? "Longest side (mm)" : "가장 긴 변을 직접 (mm)";
    const inp = d.createElement("input"); inp.type = "number"; inp.min = "5"; inp.step = "1"; inp.inputMode = "decimal"; inp.placeholder = "예) 180";
    const ok = d.createElement("button"); ok.type = "button"; ok.className = "btn btn--blue"; ok.textContent = EN ? "Re-quote" : "이 크기로 다시 견적";
    ok.addEventListener("click", () => { const v = +inp.value; if (v >= 5 && mx > 0) go(v / mx); else inp.focus(); });
    lab.appendChild(inp); row.append(lab, ok); box.appendChild(row);
    const ask = d.createElement("button"); ask.type = "button"; ask.className = "btn btn--ghost"; ask.textContent = EN ? "Talk to us at this size" : "이 크기 그대로 상담 (나눠서 출력 등)";
    ask.addEventListener("click", () => { beacon("lead"); choose({ label: EN ? "Large model" : "큰 모델", how: `${fmt(mx, 0)} mm`, ask: true }, qty); }); box.appendChild(ask);
    return box;
  }
  function gateBox(list, qty) {
    const ok = list.filter((r) => r.krw > 0).sort((a, b) => a.krw - b.krw), min = ok[0], max = ok[ok.length - 1];
    const box = d.createElement("div"); box.className = "tl__gate";
    box.innerHTML = `<p class="tl__gate-k">이 모델 예상 견적</p><p class="tl__gate-p"><b></b><span></span></p>
      <div class="tl__gate-cols"><ul class="tl__gate-why"></ul>
      <form class="tl__gate-f" novalidate><p class="tl__gate-h">연락처를 남기면 소재별 전체 견적이 바로 열려요</p>
        <fieldset class="tl__gate-via"><legend>어디로 받을까요?</legend>
          <label><input type="radio" name="via" value="kakao" checked><span>카카오톡</span></label>
          <label><input type="radio" name="via" value="sms"><span>문자, 전화</span></label>
          <label><input type="radio" name="via" value="email"><span>이메일</span></label></fieldset>
        <label class="tl__gate-ph">휴대폰<input name="phone" type="tel" inputmode="tel" autocomplete="tel" maxlength="20" placeholder="010-0000-0000"></label>
        <label class="tl__gate-em" hidden>이메일<input name="email" type="email" inputmode="email" autocomplete="email" maxlength="120" placeholder="name@example.com"></label>
        <details class="tl__gate-more"><summary>이름, 쓰임새 더 적기 (선택)</summary>
        <label>이름<input name="name" maxlength="40" autocomplete="name"></label>
        <label>어디에 쓰실 건가요?<input name="use" maxlength="80" placeholder="예) 전시용 모형, 끼워 맞추는 부품, 야외용"></label></details>
        <label class="tl__gate-ag"><input type="checkbox" name="agree"><span>견적 안내와 상담 연락을 위한 개인정보 수집, 이용에 동의합니다 (<a href="/privacy/" target="_blank">개인정보처리방침</a>)</span></label>
        <p class="tl__gate-msg" role="status" aria-live="polite"></p>
        <button type="submit" class="btn btn--blue btn--lg">무료로 전체 견적 바로 보기</button>
        <a class="btn btn--ghost tl__gate-kakao" href="https://pf.kakao.com/_AITdn/chat" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3C6.5 3 2 6.6 2 11c0 2.8 1.8 5.3 4.6 6.7l-1 3.6c-.1.3.3.6.6.4l4.2-2.8c.5.1 1.1.1 1.6.1 5.5 0 10-3.6 10-8S17.5 3 12 3z"/></svg>카톡 채팅으로 바로 묻기</a>
        <small>연락처는 이 견적 안내와 상담에만 씁니다. 광고 메시지는 보내지 않아요.</small></form></div>`;
    box.querySelector(".tl__gate-p b").textContent = max.krw > min.krw * 1.05 ? `${wonFmt(min.krw)} ~ ${wonFmt(max.krw)}` : `${wonFmt(min.krw)}부터`; // 범위를 숨기지 않는다 (자신 있고 투명하게)
    const nMat = (qcache.opts || []).filter((o) => o.ok).length || new Set(ok.filter((r) => !r.fast).map((r) => r.label)).size; // 견적 창 · 비교 카드가 같은 수를 보이게 (공장이 '만들 수 있다'고 한 소재 수)
    box.querySelector(".tl__gate-p span").textContent = ` · 가능한 소재 ${nMat}가지 확인${qty > 1 ? ` · ${qty}개 기준` : ""}`;
    const thanks = () => { const f0 = box.querySelector("form"); const t = d.createElement("div"); t.className = "tl__gate-f tl__gate-done"; t.setAttribute("role", "status");
      const via = box.dataset.via || "", where = via === "email" ? "이메일로" : via === "kakao" ? "카카오톡으로" : "문자나 전화로";
      t.innerHTML = `<p class="tl__gate-h">상세 견적서 요청을 받았어요</p><p>담당자가 영업일 기준 1일 안에 ${where} 소재별 상세 견적과 맞는 소재를 보내 드립니다. 파일도 함께 받았어요.</p>`;
      const k = d.createElement("a"); k.className = "btn btn--kakao"; k.href = "https://pf.kakao.com/_AITdn/chat"; k.target = "_blank"; k.rel = "noopener"; k.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3C6.5 3 2 6.6 2 11c0 2.8 1.8 5.3 4.6 6.7l-1 3.6c-.1.3.3.6.6.4l4.2-2.8c.5.1 1.1.1 1.6.1 5.5 0 10-3.6 10-8S17.5 3 12 3z"/></svg>카카오톡으로 상담하기'; t.appendChild(k); f0.replaceWith(t); };
    const ul = box.querySelector(".tl__gate-why"); for (const [h, t] of GATE_WHY) { const li = d.createElement("li"), b = d.createElement("b"), sp = d.createElement("span"); b.textContent = h; sp.textContent = t; li.append(b, sp); ul.appendChild(li); }
    box.querySelector(".tl__gate-kakao").addEventListener("click", () => { abHit("kakao"); beacon("lead"); });
    try { if (sessionStorage.getItem("ut-qsent:" + baseName)) { thanks(); return box; } } catch (e) {} // 같은 모델로 이미 요청했으면 감사 안내만
    const f = box.querySelector("form"), say = (t) => { f.querySelector(".tl__gate-msg").textContent = t; };
    const viaNow = () => f.querySelector('[name="via"]:checked').value;
    f.querySelector(".tl__gate-via").addEventListener("change", () => { const em = viaNow() === "email"; f.querySelector(".tl__gate-em").hidden = !em; f.querySelector(".tl__gate-ph").hidden = em; say(""); });
    f.addEventListener("submit", async (e) => {
      e.preventDefault(); const v = (n) => f.querySelector(`[name="${n}"]`).value.trim(), ph = v("phone").replace(/\D/g, ""), via = viaNow();
      if (via === "email") { if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v("email"))) { say("이메일 주소를 확인해 주세요."); f.querySelector('[name="email"]').focus(); return; } }
      else if (!/^0\d{8,10}$/.test(ph)) { say("휴대폰 번호를 확인해 주세요."); f.querySelector('[name="phone"]').focus(); return; }
      if (!f.querySelector('[name="agree"]').checked) { say("개인정보 수집, 이용에 동의해 주세요."); return; }
      const btn = f.querySelector('button[type="submit"]'); btn.disabled = true; btn.textContent = "보내는 중…";
      const fd = new FormData(); if (via === "email") fd.append("email", v("email")); else fd.append("phone", v("phone")); if (v("name")) fd.append("name", v("name"));
      const s3 = info ? info.size.map((x) => Math.round(x)).join(" × ") + " mm" : "";
      fd.append("message", `[즉시 견적 상담 요청 · ${via === "email" ? "이메일로" : via === "kakao" ? "카카오톡으로" : "문자, 전화로"} 받기 원함] ${baseName}${s3 ? " · " + s3 : ""} · ${qty}개${v("use") ? "\n쓰임새: " + v("use") : ""}\n자동 견적 (손님에게는 범위 '${wonFmt(min.krw)} ~ ${wonFmt(max.krw)}'만 보임):\n` + ok.slice(0, 15).map((r) => `- ${r.label} (${r.how}) ${r.days} ${wonFmt(r.krw)}`).join("\n"));
      fd.append("funnel", "quote-gate"); fd.append("page", location.pathname); fd.append("lang", "ko"); fd.append("ab", AB);
      try { const on = chosen(); if (on.length) { const blob = await W["3mf"](on, baseName); if (blob.size <= 5 * 1024 * 1024) fd.append("attachment", blob, safe(baseName) + ".3mf"); } } catch (er) {}
      const r = await fetch("/api/lead", { method: "POST", body: fd }).catch(() => null);
      if (!r || !(r.ok || r.status === 204)) { btn.disabled = false; btn.textContent = "무료로 전체 견적 바로 보기"; say("보내지 못했어요. 잠시 뒤 다시 눌러 주세요."); return; }
      box.dataset.via = via; let kept = false; try { sessionStorage.setItem("ut-qsent:" + baseName, via); kept = !!qSent(); } catch (er) {}
      abHit("lead"); beacon("lead"); try { window.gtag && gtag("event", "lead_submit", { lead_page: location.pathname, qab: AB }); } catch (er) {}
      if (kept) d.dispatchEvent(new Event("ut-qopen")); else thanks(); // 전체 견적을 바로 연다 (저장소가 막힌 브라우저는 감사 안내만)
    });
    return box;
  }
  d.addEventListener("ut-qopen", () => { if (qdlg && qdlg.open) fillQuote(); if (CMP && !CMP.hidden && parts.length) runCompare(true); });
  // 손님 화면에서 견적이 실패하면 사장님께 알린다 (페이지마다 한 번). 이번처럼 '가격 없이 견적 요청만' 뜨는 일을 바로 알기 위해
  function qfail(why) { try { const k = "p3-qf:" + location.pathname; if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1");
    navigator.sendBeacon?.(`/api/t?e=qfail&p=${encodeURIComponent(location.pathname)}&w=${encodeURIComponent(String(why).slice(0, 100))}`); } catch (e) {} }
  function beacon(ev) {
    try {
      const k = "p3-b:" + ev + ":" + location.pathname; if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1");
      navigator.sendBeacon?.(`/api/t?e=${ev}&p=${encodeURIComponent(location.pathname)}`);
      // 구글 애널리틱스: 파일 열기 · 내려받기 · 견적 보기 · 견적 상담 누름 (같은 페이지에서 한 번만)
      window.gtag && gtag("event", "p3_" + ev, { lead_page: location.pathname });
    } catch (e) {}
  }
  // ── 견적 문의로 넘어갈 때 지금 보는 모델을 3MF로 묶어 문의서에 붙인다 (브라우저 안 저장소 IndexedDB 를 거친다) ──
  const idb = () => new Promise((ok, no) => { const r = indexedDB.open("ut-p3", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  async function handoff() {
    const on = chosen(); if (!on.length) return;
    const blob = await W["3mf"](on, baseName), name = safe(baseName) + ".3mf", big = blob.size > 5 * 1024 * 1024;
    const db = await idb();
    await new Promise((ok) => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").put({ name, size: blob.size, big, blob: big ? null : blob, at: Date.now() }, "handoff"); t.oncomplete = ok; t.onerror = ok; });
    beacon("quote");
    return { name, blob, big };
  }
  // 문의서가 이 페이지에 있으면(3D 메인) 다른 페이지로 가지 않고, 창을 닫고 그 자리에서 채워 보여 준다
  // (같은 주소로 이동하면 창이 그대로 열린 채 뒤 페이지만 움직여 손님이 무슨 일이 일어났는지 모른다)
  function formHere(item, h) {
    const home = EN ? "/en/3d-printing/" : "/3d-printing/", f = location.pathname === home && d.querySelector("#quote form[data-lead], form#form[data-lead]");
    if (!f) return false;
    d.querySelectorAll("dialog[open]").forEach((x) => { try { x.close(); } catch (e) {} });
    const it = f.querySelector(`[data-msg-part="${EN ? "Item" : "만들 물건"}"]`); if (it && item) it.value = item;
    const sz = f.querySelector(`[data-msg-part="${EN ? "Size" : "크기"}"]`); if (sz && info && !sz.value) sz.value = info.size.map((v) => Math.round(v)).join(" × ") + " mm";
    const fi = f.querySelector('input[type="file"][name="attachment"]');
    if (fi && h && h.blob && !h.big && window.DataTransfer) try {
      const dt = new DataTransfer(); dt.items.add(new File([h.blob], h.name, { type: "model/3mf" })); fi.files = dt.files;
      fi.closest("label")?.parentNode.querySelector(".p3-attached")?.remove();
      const note = d.createElement("p"); note.className = "p3-attached"; note.textContent = EN ? `Attached the model you were viewing: ${h.name}` : `보시던 모델을 첨부했습니다: ${h.name}`; (fi.closest("label") || fi).after(note);
    } catch (e) {}
    const tgt = d.getElementById("quote") || f; tgt.scrollIntoView({ behavior: "smooth", block: "start" });
    const nm = f.querySelector('[name="name"]'); if (nm) setTimeout(() => nm.focus({ preventScroll: true }), 500);
    return true;
  }
  d.addEventListener("click", (e) => {
    const a = e.target.closest?.('a[href^="/3d-printing/#quote"], a[href^="/en/3d-printing/#quote"]');
    if (!a || !parts.length || e.ctrlKey || e.metaKey) return;
    e.preventDefault(); const go = () => { location.href = a.href; };
    Promise.race([handoff(), new Promise((r) => setTimeout(r, 4000))]).catch(() => {}).finally(go);
  });

  // ── 소재별 즉시 견적 (팝업) ───────────────────────────────────────
  // 유어팀 장비: 관리자가 정한 그램당 단가로 바로 계산. 공장 생산(장비에 없는 소재): 서버가 원가 · 배송 · 관부가세 · 마진을 넣어 원화로 준다.
  const QL = EN ? { btn: "Instant quote by material", h: "Instant quote", k: "Estimated prices", qty: "Quantity", mat: "Material", how: "Made by", days: "Delivery", price: "Price", pick: "Ask with this",
    own: "UrTeam (in-house)", partner: "Partner production", na: "Not possible for this model", wait: "Checking more materials…", none: "No price is available yet. Send the file and we will quote it.",
    note: "Shipping, duties and VAT included. These are automatic estimates; the final price is confirmed after we review your file. For a detailed quote, please send us an inquiry.", won: "₩", d1: "3–7 days" }
    : { btn: "소재별 즉시 견적 보기", h: "소재별 즉시 견적", k: "예상 금액", qty: "수량", mat: "소재", how: "만드는 곳", days: "받는 기간", price: "예상 금액", pick: "이 소재로 문의",
    own: "유어팀 직접 출력", partner: "공장 생산", na: "이 모델로는 불가", wait: "공장에서 소재별 가격을 확인하는 중… (보통 20~60초)", none: "아직 계산할 수 있는 소재가 없습니다. 파일을 보내 주시면 바로 견적해 드립니다.",
    note: "배송비 · 관부가세 포함 금액입니다. 자동 계산한 참고 금액이며, 파일 검토 후 확정해 드립니다. 상세한 견적은 문의 부탁드립니다.", won: "원", d1: "3~7일" };
  // 장비에 없는 소재: 연결 전에는 가격 대신 '견적 요청'으로 보여 주고, 고르면 그 소재로 문의서를 채운다
  const SPECIAL = EN ? [["Nylon PA12 · SLS", "Strong, slightly flexible functional parts"], ["Nylon PA12 · MJF", "Fine detail, dense surface"], ["Stainless steel 316L · metal", "Metal parts, high strength"], ["Aluminium AlSi10Mg · metal", "Light metal parts"], ["Clear resin · SLA", "See-through parts, printed in-house", 1], ["High-detail specialty resin", "Very fine models"]]
    : [["나일론 PA12 · SLS", "튼튼하고 약간 휘는 기능 부품"], ["나일론 PA12 · MJF", "정밀하고 표면이 매끈함"], ["스테인리스 316L · 금속", "금속 부품, 높은 강도"], ["알루미늄 AlSi10Mg · 금속", "가벼운 금속 부품"], ["투명 레진 · SLA", "속이 비치는 부품, 유어팀 직접 출력", 1], ["고정밀 특수 레진", "아주 섬세한 모델"]];
  const specialRows = () => SPECIAL.map(([label, why, own]) => ({ label, how: own ? why : `${QL.partner} · ${why}`, days: own ? QL.d1 : (QS.days || "10~18") + (EN ? " days" : "일"), ok: true, krw: 0, ask: true }));
  const OWN = [["pla", "FDM · PLA"], ["petg", "FDM · PETG"], ["abs", "FDM · ABS"], ["asa", "FDM · ASA"], ["tpu", "FDM · TPU"], ["resin", EN ? "SLA · Resin" : "SLA · 레진"]];
  let qdlg = null, qrun = 0, qcache = { key: "", id: "", opts: null };
  function qbtn() {
    const box = root.querySelector(".tl__next"); if (!box) return;
    const can = true; // 특수 소재 '견적 요청' 줄이 있어 항상 연다
    let b = box.querySelector("[data-qbtn]");
    if (!b) { b = d.createElement("button"); b.type = "button"; b.className = "btn btn--blue"; b.dataset.qbtn = ""; b.textContent = QL.btn; b.addEventListener("click", openQuote); box.querySelector(".btn")?.before(b); box.querySelector("a.btn")?.classList.replace("btn--blue", "btn--ghost"); }
    b.hidden = !can || !parts.length;
  }
  const wonFmt = (n) => (EN ? "₩" + fmt(n, 0) : fmt(n, 0) + "원");
  function ownRows(qty) {
    if (!info || (QS.jlc && !QS.own)) return []; // 모든 견적을 공장 가격으로 (관리자 '즉시 견적'에서 바꿈)
    return OWN.filter(([k]) => +PRICE[k] > 0).map(([k, label]) => {
      const resin = k === "resin", t = resin ? 2 : 3 * 0.42, shell = Math.min(info.vol, info.area * t), cm3 = (resin ? shell : shell + (info.vol - shell) * 0.15) / 1000;
      const g = cm3 * MAT[k][0] * qty, krw = Math.max(+PRICE.min || 0, Math.round(g * PRICE[k] / 100) * 100);
      const ship = Math.max(0, Math.round(+(PRICE.ship ?? 3500) || 0));
      return { label, how: QL.own + (ship ? (EN ? " · shipping incl." : " · 택배비 포함") : ""), days: QL.d1, krw: krw + ship, prod: krw, ship, ok: true, own: true };
    });
  }
  // ── 소재 설명 (카드의 '소재 설명' 단추로 펼침): 특징 · 잘 맞는 곳 · 알아 둘 점. 이름(손님용 일반 이름)으로 찾는다 ──
  const MATINFO = EN ? [] : [
    [/스테인리스/, "녹이 잘 슬지 않는 단단한 금속입니다.", "기계 부품, 공구, 물에 닿는 부품, 금속 소품", "표면이 살짝 거칠어 매끈하게 하려면 연마가 필요합니다. 무겁고 플라스틱보다 비쌉니다."],
    [/티타늄/, "가볍고 아주 튼튼하며 녹슬지 않는 금속입니다.", "가벼우면서 강해야 하는 부품, 고급 시제품", "금속 중에서도 가격이 높은 편입니다."],
    [/알루미늄/, "가벼운 금속이고 열을 잘 전달합니다.", "방열 부품, 가벼운 금속 부품, 브래킷", "스테인리스보다 무르고, 표면이 살짝 거칩니다."],
    [/공구강/, "아주 단단한 금속입니다.", "금형, 공구, 많이 닳는 부품", "가격이 높고 다른 금속보다 받는 데 오래 걸릴 수 있습니다."],
    [/탄소섬유/, "플라스틱에 탄소섬유를 섞어 가볍고 단단합니다.", "지그, 브래킷, 잘 휘면 안 되는 부품", "겉이 무광에 살짝 거칩니다."],
    [/유리섬유/, "나일론에 유리섬유를 섞어 덜 휘고 더 단단합니다.", "케이스, 구조 부품, 힘을 받는 부품", "일반 나일론보다 덜 낭창거려 끼우는 부분은 여유를 두는 게 좋습니다."],
    [/나일론/, "튼튼하고 살짝 탄성이 있어 잘 깨지지 않습니다. 가루를 굳혀 만들어 받침 자국이 없습니다.", "자주 쓰는 기능 부품, 끼워 맞추는 부품, 경첩, 복잡한 모양", "겉이 고운 모래처럼 살짝 거칩니다. 흰색 외의 색은 염색이라 아주 진하지는 않을 수 있습니다."],
    [/TPU/, "고무처럼 말랑하고 잘 휘었다 돌아옵니다.", "패킹, 손잡이, 미끄럼 방지, 보호 케이스", "아주 가는 모양은 출력이 어렵고, 단단한 소재보다 정밀도가 낮습니다."],
    [/PETG/, "질기고 물과 약품에 강한 플라스틱입니다.", "생활용품, 물에 닿는 소품, 야외 소품", "PLA 보다 표면에 실 자국이 조금 더 남을 수 있습니다."],
    [/PLA/, "가장 흔하고 저렴한 플라스틱으로 출력 품질이 좋습니다.", "모형, 형태 확인용 시제품, 소품", "열에 약해 여름 차 안처럼 뜨거운 곳에서는 휘어질 수 있습니다."],
    [/ASA/, "ABS 와 비슷하게 튼튼하고 햇빛(자외선)에 강합니다.", "야외에 두는 부품, 차량용 소품", "녹인 실을 쌓아 만들어 층 결이 보입니다."],
    [/ABS/, "PLA 보다 열과 충격에 강한 플라스틱입니다.", "케이스, 기능 부품, 조금 뜨거운 곳에 쓰는 부품", "녹인 실을 쌓아 만들어 층 결이 보입니다."],
    [/폴리카보네이트|^PC/, "아주 튼튼하고 열에 강한 플라스틱입니다.", "충격을 받는 부품, 열이 나는 곳의 부품", "출력이 까다로워 다른 플라스틱보다 비쌉니다."],
    [/^PP/, "가볍고 약품에 강하며 잘 휘었다 돌아옵니다.", "경첩, 뚜껑, 약품이 닿는 용기", "접착이 잘 안 되는 소재입니다."],
    [/투명 레진/, "빛이 비치는 맑은 레진입니다.", "조명 커버, 렌즈 모형, 속이 보여야 하는 부품", "그대로는 살짝 뿌연 느낌이며, 사포질과 코팅으로 더 맑게 만들 수 있습니다."],
    [/내열 레진/, "높은 온도를 견디는 레진입니다.", "뜨거운 곳에 쓰는 부품, 열 시험용 시제품", "일반 레진보다 조금 잘 깨질 수 있습니다."],
    [/고강도 레진/, "일반 레진보다 덜 깨지고 ABS 와 비슷한 느낌입니다.", "끼워 맞추는 부품, 기능 시제품", "일반 레진보다 세밀함은 조금 덜할 수 있습니다."],
    [/풀컬러/, "여러 색을 한 번에 출력합니다.", "색이 있는 모형, 캐릭터, 전시용 모형", "색 파일(OBJ+MTL, 3MF 등)이 있어야 색이 나옵니다. 충격에는 약한 편입니다."],
    [/레진/, "빛으로 굳혀 만들어 표면이 매끈하고 아주 세밀합니다.", "피규어, 정밀 모형, 디자인 확인용 시제품", "충격에 약해 얇은 부분은 부러질 수 있고, 햇빛에 오래 두면 누렇게 변할 수 있습니다."],
    [/금속/, "금속 가루를 녹이거나 굳혀 만든 금속 부품입니다.", "강도가 필요한 부품, 금속 시제품", "표면이 살짝 거칠고 가격이 높습니다."],
  ];
  const HOWINFO = [[/SLS|MJF/, "가루를 레이저나 열로 한 층씩 굳혀 만듭니다. 받침이 필요 없어 복잡한 모양도 됩니다."], [/SLA/, "액체 레진을 빛으로 한 층씩 굳혀 만듭니다."], [/FDM/, "녹인 플라스틱 실을 한 층씩 쌓아 만듭니다."], [/SLM|바인더/, "금속 가루를 레이저로 녹이거나 굳혀 만듭니다."], [/풀컬러/, "색이 있는 레진을 잉크처럼 뿌려 굳혀 만듭니다."]];
  // ── 색 견본: 손님이 어느 색인지 한눈에 보게 동그라미로 (연 · 진 은 밝게 · 어둡게) ──
  const CHEX = { 흰색: "#f6f6f3", 검정: "#1d1d1f", 회색: "#8a8d91", 진회색: "#4a4d52", 연회색: "#c9ccd0", 은회색: "#a9adb2", 스테인리스: "#b8bcc2", 기본색: "#e8dfcc", 갈색: "#7b5134", 연노랑: "#f3e6a6",
    초록: "#2f9e44", 빨강: "#d63a2f", 파랑: "#2b5fd9", 노랑: "#f2c230", 주황: "#f08a24", 분홍: "#f29bb8", 보라: "#7d4cc2", 베이지: "#d9c7a3", 아이보리: "#f3eedd", 금색: "#c9a227", 은색: "#b0b4b9",
    카키: "#8a8a5c", 하늘색: "#7cc3ef", 남색: "#233a7a", 살구색: "#f3c4a2", 나무색: "#a7774a", 청동색: "#8c6a3d", 구리색: "#b86b3d", 청록: "#1b9a96" };
  const mix = (h, t, a) => "#" + [1, 3, 5].map((i) => Math.round(parseInt(h.slice(i, i + 2), 16) * (1 - a) + t * a).toString(16).padStart(2, "0")).join("");
  function colorCss(n) { n = String(n || "").trim();
    if (/풀컬러|multi/i.test(n)) return "conic-gradient(#e63946, #f4a261, #e9c46a, #2a9d8f, #457b9d, #9b5de5, #e63946)";
    if (/투명|transparent|clear/i.test(n)) return "linear-gradient(135deg, rgba(220,235,245,.9), rgba(255,255,255,.4) 50%, rgba(200,220,235,.9))";
    if (/반투명|translucent/i.test(n)) return "linear-gradient(135deg, rgba(230,230,225,.95), rgba(255,255,255,.6))";
    if (CHEX[n]) return CHEX[n];
    const m = n.match(/^([연진])(.+)$/); if (m && CHEX[m[2]]) return m[1] === "연" ? mix(CHEX[m[2]], 255, .5) : mix(CHEX[m[2]], 0, .35);
    return ""; }
  function matDetails(r) {
    if (EN) return null;
    const name = (r.o && r.o.name) || r.label || "", hit = MATINFO.find(([re]) => re.test(name)), how = HOWINFO.find(([re]) => re.test(r.how || ""));
    if (!hit && !how) return null;
    const dt = d.createElement("details"); dt.className = "tl__mat";
    const sm = d.createElement("summary"); sm.textContent = "소재 설명"; dt.appendChild(sm);
    const dl = d.createElement("dl");
    const add = (k, v) => { if (!v) return; const w = d.createElement("div"), a = d.createElement("dt"), b = d.createElement("dd"); a.textContent = k; b.textContent = v; w.append(a, b); dl.appendChild(w); };
    if (hit) { add("특징", hit[1]); add("잘 맞는 곳", hit[2]); add("알아 둘 점", hit[3]); }
    if (how) add("만드는 방식", how[1]);
    dt.appendChild(dl); return dt;
  }
  function qtable(rows, pending) {
    const wrap = d.createElement("div"); wrap.className = "tl__qt";
    const t = d.createElement("table");
    t.innerHTML = `<thead><tr><th scope="col">${QL.mat}</th><th scope="col">${QL.days}</th><th scope="col" class="n">${QL.price}</th><th></th></tr></thead>`;
    const tb = d.createElement("tbody");
    for (const r of rows) {
      if (pending && !r.ok) continue; // 아직 계산 중일 때는 '불가' 줄을 보이지 않는다 (가격이 안 나온 소재는 끝나면 목록에서 빠짐)
      const tr = d.createElement("tr"); if (!r.ok) tr.className = "is-na"; else if (!r.krw && !r.ask) tr.className = "is-calc";
      const c1 = d.createElement("td"), c2 = d.createElement("td"), c3 = d.createElement("td"), c4 = d.createElement("td"); c3.className = "n";
      const b = d.createElement("b"), cn = r.o && r.o.colorName, cc = cn && colorCss(cn);
      if (cc) { b.append((r.o.name || "") + " · "); const sw = d.createElement("i"); sw.className = "tl__sw-c"; sw.style.background = cc; sw.setAttribute("aria-hidden", "true"); b.append(sw, cn); } else b.textContent = r.label;
      const sm = d.createElement("small"); sm.textContent = r.how; c1.append(b, sm);
      c2.textContent = r.ok ? r.days : "-"; c2.dataset.k = QL.days; c2.className = "d";
      c3.textContent = r.ask ? (EN ? "Quote on request" : "견적 요청") : r.ok ? (r.krw ? wonFmt(r.krw) : (EN ? "Calculating…" : "계산 중…")) : (r.reason ? `${QL.na}: ${r.reason}` : QL.na);
      if (r.ok && (r.krw || r.ask)) { const a = d.createElement("button"); a.type = "button"; a.className = "btn btn--ghost"; a.textContent = QL.pick; a.addEventListener("click", () => { if (!EN && r.krw > 0 && !r.ask && (r.own || r.fid)) { beacon("lead"); payNow(r, Math.max(1, Math.round(+((qdlg && qdlg.open && qdlg.querySelector("input")) || $("[data-cmp-qty]") || {}).value || 1)), "quote"); } else choose(r); }); c4.appendChild(a);
        if (!EN && r.krw > 0 && !r.ask && (r.own || r.fid)) { const pb = d.createElement("button"); pb.type = "button"; pb.className = "btn btn--blue cmp-pay"; pb.textContent = "바로 결제"; pb.addEventListener("click", () => { beacon("pay"); payNow(r, Math.max(1, Math.round(+((qdlg && qdlg.open && qdlg.querySelector("input").value) || ($("[data-cmp-qty]") || {}).value || 1)))); }); c4.appendChild(pb); } }
      tr.append(c1, c2, c3, c4);
      const md = r.ok && matDetails(r); if (md) { const c5 = d.createElement("td"); c5.className = "m"; c5.appendChild(md); tr.appendChild(c5); }
      tb.appendChild(tr);
    }
    t.appendChild(tb);
    const shown = tb.children.length; // 화면에 실제로 그린 줄 수 (계산 중에는 '불가' 줄을 숨기므로)
    if (pending) wrap.appendChild(qloader(shown)); // 기다리는 동안: 움직이는 표시 + '잠시만 기다려 주세요' + 지금 하는 일
    if (!pending && rows.filter((r) => r.ok && r.krw > 0).length > 1) { const f = tb.querySelector("tr:not(.is-na):not(.is-calc)"); if (f) f.classList.add("is-best"); } // 가격이 2개 이상 나왔을 때만 '가장 저렴'
    if (shown) wrap.appendChild(t);
    if (!rows.length && !pending) { const p = d.createElement("p"); p.textContent = QL.none; wrap.appendChild(p); }
    return wrap;
  }
  // ── 즉시 견적 기다리는 화면: 다시 그려도 처음부터 돌지 않게 시작 시각(qwaitAt)으로 단계를 정한다 ──
  let qwaitAt = 0;
  const QW = EN ? { h: "Please wait a moment", s: ["Sending your model to the factory", "Checking which materials can make it", "Pricing each material with shipping and duties", "Almost done — sorting by price"], t: "Usually 20–60 seconds" }
    : { h: "잠시만 기다려 주세요", s: ["모델 파일을 공장에 보내는 중이에요", "만들 수 있는 소재를 확인하는 중이에요", "소재별 가격 · 배송비를 계산하는 중이에요", "거의 다 됐어요 · 싼 순서로 정리 중"], t: "보통 20~60초 걸립니다" };
  // ── 기다리는 동안 유어팀이 어떤 곳인지 한 장씩 넘겨 보여 준다 (사이트에 이미 적힌 사실만) ──
  const PRO = EN ? { k: "While you wait, about UrTeam", s: [
      ["Challenging the lowest print price in Korea", "Confident in our prices. Got a cheaper quote elsewhere? Show us and we will review ours."],
      ["No hidden prices", "Upload a file and see the real price for each material. No sign-up needed."],
      ["A person checks your file", "Before printing we review the file by hand and tell you first if something is off."],
      ["Every material in one place", "FDM, resin, nylon, metal and full colour, compared at once."],
      ["Ask right on the quote", "Leave a question or upload a fixed model on the quote page."],
      ["62 printers of our own", "FDM and SLA machines printing prototypes, parts and goods every day."],
      ["Photos before shipping", "You see the finished part in photos before it ships."]] }
    : { k: "기다리는 동안, 유어팀은요", s: [
      ["국내 최저가 출력 비용에 도전합니다", "출력 비용, 자신 있습니다. 다른 곳 견적서가 있으면 보여 주세요. 다시 검토해 드립니다."],
      ["가격을 숨기지 않아요", "파일만 올리면 소재별 실제 금액을 바로 보여 드려요. 가입도 필요 없어요."],
      ["사람이 한 번 더 봐요", "출력 전에 파일을 직접 검토하고, 문제가 있으면 먼저 알려 드려요."],
      ["소재를 한 곳에서 비교", "FDM, 레진, 나일론, 금속, 풀컬러까지 한 번에 견줘 볼 수 있어요."],
      ["견적서에서 바로 물어보세요", "질문을 남기거나 고친 모델을 올리면, 금액이 바뀔 때 새 견적서를 드려요."],
      ["자체 3D프린터 62대", "FDM, SLA 장비로 시제품, 부품, 굿즈를 직접 출력해 온 팀이에요."],
      ["출고 전 사진으로 확인", "완성품 사진을 먼저 보내 드리고, 확인하신 뒤에 보내 드려요."],
      ["파일이 없어도 괜찮아요", "스케치, 사진, 도면으로 3D 모델링부터 맡길 수 있어요."]] };
  let proLast = -1;
  function proBox(from) {
    const n = PRO.s.length, box = d.createElement("div"); box.className = "tl__qpro"; box.setAttribute("aria-hidden", "true");
    box.innerHTML = `<p class="tl__qpro-k"></p><div class="tl__qpro-c"><b class="tl__qpro-n"></b><div><strong></strong><span></span></div></div><i class="tl__qpro-d">${"<i></i>".repeat(n)}</i>`;
    box.querySelector(".tl__qpro-k").textContent = PRO.k;
    const c = box.querySelector(".tl__qpro-c"), dots = box.querySelectorAll(".tl__qpro-d > i");
    const show = () => {
      if (!box.isConnected && c.dataset.i) return clearInterval(iv);
      const i = Math.floor((Date.now() - (from || Date.now())) / 3600) % n; if (c.dataset.i === String(i)) return;
      c.dataset.i = i; c.querySelector("b").textContent = String(i + 1).padStart(2, "0");
      c.querySelector("strong").textContent = PRO.s[i][0]; c.querySelector("span").textContent = PRO.s[i][1];
      dots.forEach((x, k) => x.classList.toggle("is-on", k === i));
      if (i !== proLast) { c.classList.remove("is-in"); void c.offsetWidth; c.classList.add("is-in"); proLast = i; } // 새 장으로 넘어갈 때만 움직인다 (다시 그려도 깜빡이지 않게)
    };
    const iv = setInterval(show, 400); show(); return box;
  }
  function qloader(has) {
    const box = d.createElement("div"); box.className = "tl__qload" + (has ? " is-more" : ""); box.setAttribute("role", "status");
    box.innerHTML = '<span class="tl__qload-ico" aria-hidden="true"><i class="tl__spin"></i></span><div class="tl__qload-tx"><b></b><span></span><i class="tl__qbar" aria-hidden="true"><i></i></i><small></small></div>';
    box.querySelector("b").textContent = has ? (EN ? "Checking more materials…" : "다른 소재 가격도 확인하는 중…") : QW.h;
    box.querySelector("small").textContent = QW.t;
    const sp = box.querySelector(".tl__qload-tx > span"), tick = () => { if (!box.isConnected && sp.textContent) return clearInterval(iv); const sec = (Date.now() - (qwaitAt || Date.now())) / 1000; sp.textContent = QW.s[Math.min(QW.s.length - 1, sec < 4 ? 0 : sec < 10 ? 1 : sec < 22 ? 2 : 3)]; };
    const iv = setInterval(tick, 1000); tick();
    if (!has) { box.appendChild(proBox(qwaitAt)); for (let i = 0; i < 2; i++) { const sk = d.createElement("div"); sk.className = "tl__qsk"; sk.setAttribute("aria-hidden", "true"); sk.innerHTML = "<i></i><i></i><i></i>"; box.appendChild(sk); } }
    return box;
  }
  function qdialog() {
    if (qdlg) return qdlg;
    qdlg = d.createElement("dialog"); qdlg.className = "tl__pop tl__pop--wide";
    qdlg.innerHTML = `<button type="button" class="tl__pop-x" aria-label="${EN ? "Close" : "닫기"}">×</button><p class="tl__pop-k">${QL.k}</p><h2>${QL.h}</h2>
      <div class="tl__qmodel"><div class="tl__qview"><span class="tl__qhint" aria-hidden="true">${EN ? "Drag to rotate" : "끌어서 돌려 보기"}</span></div><div class="tl__qside"><dl class="tl__qinfo"></dl><label class="tl__qqty">${QL.qty}<input type="number" min="1" max="1000" value="1" inputmode="numeric"></label></div></div><div class="tl__pop-basis"></div><div class="tl__pop-body"></div><p class="tl__small">${QL.note}</p>`;
    qdlg.querySelector(".tl__pop-x").addEventListener("click", () => qdlg.close());
    qdlg.addEventListener("close", viewHome); // 견적 창을 닫으면 3D 화면을 원래 자리로 돌려놓는다
    qdlg.addEventListener("click", (e) => { if (e.target === qdlg) qdlg.close(); });
    let t = 0; qdlg.querySelector("input").addEventListener("input", () => { clearTimeout(t); t = setTimeout(fillQuote, 500); });
    root.appendChild(qdlg); return qdlg;
  }
  async function pool(list, n, fn) { let i = 0; await Promise.all(Array.from({ length: Math.min(n, list.length) }, async () => { while (i < list.length) await fn(list[i++]); })); }
  const PCACHE = new Map();
  function post(u, body) { if (u !== "/api/quote/price") return post0(u, body);
    const k = JSON.stringify([body.id, body.mat, body.color, body.qty, !!body.fast, body.tiers || 0]);
    if (!PCACHE.has(k)) { const pr = post0(u, body); PCACHE.set(k, pr); pr.catch(() => PCACHE.delete(k)); } return PCACHE.get(k); }
  async function post0(u, body) { const ac = new AbortController(), t = setTimeout(() => ac.abort(), 20000); // 한 번에 20초까지만
    try { const r = await fetch(u, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: ac.signal }); if (!r.ok) throw new Error(r.status); return r.json(); } finally { clearTimeout(t); } }
  let qbusy = null;
  function partnerOpts() { // 모델을 한 번만 올리고, 분석이 끝날 때까지 기다린다 (미리 시작한 것이 있으면 그것을 같이 기다림)
    const on = chosen(), key = baseName + ":" + on.map((p) => p.idx.length).join(",") + ":" + scaleNow;
    if (qcache.key === key && qcache.opts) return Promise.resolve(qcache);
    if (qbusy && qbusy.key === key) return qbusy.pr;
    const pr = partnerOpts0(key).finally(() => { if (qbusy && qbusy.pr === pr) qbusy = null; });
    qbusy = { key, pr }; return pr;
  }
  async function partnerOpts0(key) {
    const on = chosen();
    qcache = { key, id: "", opts: null };
    const blob = await W.stl(on, baseName); if (blob.size > 30 * 1024 * 1024) return qcache;
    const fd = new FormData(); fd.append("file", blob, safe(baseName) + ".stl"); fd.append("name", safe(baseName) + ".stl");
    const up = await (await fetch("/api/quote/upload", { method: "POST", body: fd })).json(); if (!up.id) { qcache.why = "업로드 실패"; return qcache; }
    qcache.id = up.id;
    const until = Date.now() + 90000; // 공장 분석은 보통 10~50초 (붐비면 더). 90초까지는 기다리고, 그래도 안 되면 '견적 요청' 줄로 문의를 받는다
    while (Date.now() < until) { const o = await post("/api/quote/options", { id: up.id }).catch(() => ({ failed: true })); if (o.done || o.failed) { qcache.opts = o.options || []; if (o.failed) qcache.why = "공장 분석 실패"; break; } await new Promise((r) => setTimeout(r, 1200)); }
    if (!qcache.opts) { qcache.opts = []; qcache.why = "공장 분석 90초 넘김"; }
    return qcache;
  }
  async function fillQuote() {
    qwaitAt = Date.now();
    const run = ++qrun, body = qdlg.querySelector(".tl__pop-body"), qty = Math.max(1, Math.min(1000, Math.round(+qdlg.querySelector("input").value || 1)));
    const bs = qdlg.querySelector(".tl__pop-basis"); bs.textContent = ""; bs.appendChild(basisBox(qty, true));
    let rows = ownRows(qty); body.textContent = ""; body.appendChild(qtable(QS.jlc ? rows : rows.concat(specialRows()), QS.jlc));
    if (QS.jlc) qdlg.querySelector(".tl__pop-body").closest("dialog").classList.add("is-wait");
    if (!QS.jlc) return;
    try {
      const q = await partnerOpts(); if (run !== qrun) return;
      const opts = (q.opts || []).slice(0, 14);
      const prow = opts.map((o) => ({ label: o.name + (o.colorName ? ` · ${o.colorName}` : ""), how: o.process || QL.partner, days: (QS.days || "10~18") + (EN ? " days" : "일"), ok: o.ok, reason: o.reason, krw: 0, o, fid: q.id }));
      const gated = !qOpen(); // A/B 'gate': 계산 중에도 가격을 보이지 않는다 (기다리는 화면만)
      const draw = (pending) => { if (run !== qrun) return; body.textContent = ""; body.appendChild(qtable(gated ? [] : rows.concat(prow), pending)); };
      draw(true);
      const todo = prow.filter((r) => r.ok);
      await pool(todo, 8, async (r) => { // 여러 소재 가격을 한꺼번에 묻고, 하나 올 때마다 바로 화면에 채운다
        try { const pr = await post("/api/quote/price", { id: q.id, mat: r.o.mat, color: r.o.color, qty, name: baseName, size: typeof info !== "undefined" && info && info.size ? info.size.map((x) => Math.round(x)).join(" × ") + " mm" : "", matName: r.label, page: location.pathname }); r.krw = pr.krw || 0; r.fastOk = !!pr.fastOk; if (pr.days) r.days = pr.days + (EN ? " days" : "일"); if (!r.krw) r.ok = false; } catch (e) { r.ok = false; r.reason = ""; }
        draw(true); // 마지막 정리(빠른 제작 · 싼 순서)까지 끝나야 '확인 중' 글자가 사라진다
      });
      const fr = await fastRows(prow.filter((r) => r.ok && r.krw > 0), q, qty); if (run !== qrun) return;
      for (const f of fr) { const i = prow.indexOf(f.base); if (f.krw <= f.base.krw) prow.splice(i, 1, f); else prow.splice(i + 1, 0, f); } // 빠른 제작이 같은 값이면 보통 줄은 빼고 빠른 줄만
      if (run !== qrun) return;
      const done = rows.concat(prow.filter((r) => r.ok && r.krw > 0)).sort((x, y) => x.krw - y.krw); // 가격이 안 나온 소재는 빼고, 싼 순서로
      const noneMake = opts.length && !opts.some((o) => o.ok); // 공장이 '이 모델은 못 만든다'고 답함 (대개 너무 큼 · 단위 문제) → 시스템 고장이 아니다
      if (!done.length && noneMake) { body.textContent = ""; body.appendChild(tooBig(opts, qty)); qdlg.classList.remove("is-wait"); return; }
      if (!done.length) qfail(q.why || (opts.length ? "소재 가격 모두 실패" : "만들 수 있는 소재 없음"));
      body.textContent = ""; if (done.length) abHit("view");
      { const sn = done.length && sentNote(); if (sn) body.appendChild(sn); } body.appendChild(done.length && !qOpen() ? gateBox(done, qty) : qtable(done.length ? done : specialRows(), false)); qdlg.classList.remove("is-wait");
    } catch (e) { if (run === qrun) { qfail("오류 " + (e && e.message || "")); body.textContent = ""; body.appendChild(qtable(rows.length ? rows : specialRows(), false)); qdlg.classList.remove("is-wait"); } }
  }
  // ── 빠른 제작(급행): 공장 생산 중 싼 소재 3개까지 급행 가격을 한 줄씩 더 보여 준다 (보통보다 며칠 빨리 받는 대신 조금 더) ──
  async function fastRows(list, q, qty) {
    const top = list.filter((r) => r.fastOk && !r.fast).sort((a, b) => a.krw - b.krw).slice(0, 3), out = [];
    await Promise.all(top.map(async (r) => {
      try { const pr = await post("/api/quote/price", { id: q.id, mat: r.o.mat, color: r.o.color, qty, fast: 1, name: baseName, size: typeof info !== "undefined" && info && info.size ? info.size.map((x) => Math.round(x)).join(" × ") + " mm" : "", matName: r.label + " (fast)", page: location.pathname });
        if (pr.krw > 0 && pr.days && firstDay(pr.days) < firstDay(r.days)) out.push({ ...r, base: r, fast: true, krw: pr.krw, how: r.how + (EN ? " · express" : " · 빠른 제작"), days: pr.days + (EN ? " days" : "일") }); } catch (e) {}
    }));
    return out;
  }
  // ── 수량별 개당 가격: 많이 맡길수록 개당 얼마인지 (유어팀 직접 출력은 브라우저 계산, 공장 생산은 서버가 공장 가격으로 계산) ──
  const TIERS = [1, 10, 50];
  async function tierBox(own, partner, q) {
    const wrap = d.createElement("div"); wrap.className = "cmp-tier";
    const h = d.createElement("h3"); h.className = "cmp-h"; h.textContent = EN ? "Price per piece by quantity" : "수량을 늘리면 개당 얼마?"; wrap.appendChild(h);
    const t = d.createElement("table"); t.className = "cmp-tier__t";
    t.innerHTML = `<thead><tr><th scope="col">${EN ? "Option" : "선택지"}</th>${TIERS.map((n) => `<th scope="col" class="n">${n}${EN ? " pcs" : "개"}</th>`).join("")}</tr></thead><tbody></tbody>`;
    const tb = t.querySelector("tbody"), line = (label, cells) => { const tr = d.createElement("tr"), th = d.createElement("th"); th.scope = "row"; th.textContent = label; tr.appendChild(th);
      for (const c of cells) { const td = d.createElement("td"); td.className = "n"; td.textContent = c ? wonFmt(c) : "—"; tr.appendChild(td); } tb.appendChild(tr); return tr; };
    if (own) line(`${own.label} · ${QL.own}`, TIERS.map((n) => { const r = ownRows(n).find((x) => x.label === own.label); return r ? Math.round((r.prod || r.krw) / n / 10) * 10 : 0; }));
    const pr = partner ? line(`${partner.label} · ${partner.how}`, TIERS.map(() => 0)) : null;
    wrap.appendChild(t);
    const p = d.createElement("p"); p.className = "tl__small"; p.textContent = EN ? "Per-piece price incl. shipping and duties. Bigger batches share the shipping." : "개당 가격 (배송 · 관부가세 포함). 많이 맡기면 배송비를 나눠 개당 값이 내려갑니다."; wrap.appendChild(p);
    if (pr && q) post("/api/quote/price", { id: q, mat: partner.o.mat, color: partner.o.color, tiers: TIERS, name: baseName, size: typeof info !== "undefined" && info && info.size ? info.size.map((x) => Math.round(x)).join(" × ") + " mm" : "", matName: partner.label + " (tiers)", page: location.pathname }).then((j) => {
      (j.tiers || []).forEach((x) => { const i = TIERS.indexOf(x.qty); if (i >= 0) pr.children[i + 1].textContent = wonFmt(Math.round(x.unit / 10) * 10); }); }).catch(() => {});
    return wrap;
  }
  // ── 견적 비교 (/3d-printing/price/): 실제로 하는 일을 단계별로 보여 주고, 가장 싼 · 빠른 · 추천 선택을 고른다 ──
  // 비교 대상은 다른 업체가 아니라 유어팀의 선택지(직접 출력 장비 · 공장 소재 · 배송 경로)다 — 화면 문구도 그대로 말한다
  const CMP = $("[data-compare-out]");
  const CL = EN ? { steps: ["Reading your model (size, volume, surface)", "Pricing on our 62 in-house FDM · SLA printers (incl. clear resin)", "Checking partner-factory materials (nylon, metal, full colour, specialty resin)", "Comparing partner prices with shipping and duties", "Picking the cheapest, the fastest and our pick"],
      cheap: "Lowest price", fast: "Fastest", pick: "Our pick", pickWhy: "Made in-house, checked before printing", pickWhy2: "File checked before production · shipping and duties included", ask: "Talk to us about this quote", kakao: "Chat on KakaoTalk", all: "All options", qty: "Quantity", none: "Prices are not set yet — send the file and we will quote it.", days: "days", note: "Estimates including shipping and duties. We confirm the final price after reviewing your file." }
    : { steps: ["모델 분석 (크기 · 부피 · 겉넓이)", "유어팀 장비 62대(FDM · SLA · 투명 레진) 가격 계산", "공장 소재 확인 (나일론 · 금속 · 풀컬러 · 특수 레진)", "공장 생산 가격 · 배송 · 관부가세 비교", "가장 저렴 · 가장 빠름 · 추천 고르기"],
      cheap: "가장 저렴", fast: "가장 빠름", pick: "유어팀 추천", pickWhy: "직접 출력 · 출력 전 파일 검토", pickWhy2: "제작 전 파일 검토 · 배송비 · 관부가세 포함", ask: "이 견적으로 상담 신청", kakao: "카카오톡 상담", all: "모든 선택지", qty: "수량", none: "아직 계산할 수 있는 가격이 없습니다. 파일을 보내 주시면 바로 견적해 드립니다.", days: "일", note: "배송비 · 관부가세 포함 예상 금액입니다. 파일 검토 후 확정 금액을 드립니다." };
  const firstDay = (t) => +((String(t).match(/\d+/) || [99])[0]);
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  let crun = 0;
  async function runCompare(quiet) {
    if (!CMP || !parts.length || !info) return;
    const run = ++crun, qty = Math.max(1, Math.min(1000, Math.round(+($("[data-cmp-qty]") || {}).value || 1)));
    CMP.hidden = false; CMP.textContent = "";
    const stt = d.createElement("p"); stt.className = "cmp-status is-run"; stt.setAttribute("role", "status"); stt.innerHTML = '<i class="tl__spin" aria-hidden="true"></i><span></span>';
    stt.querySelector("span").textContent = EN ? "Comparing quotes…" : "견적 비교 중…"; CMP.appendChild(stt);
    $("[data-cmp-empty]") && ($("[data-cmp-empty]").hidden = true);
    const ol = d.createElement("ol"); ol.className = "cmp-steps"; CMP.appendChild(ol);
    const steps = QS.jlc && !QS.own ? (EN ? ["Reading your model (size, volume, surface)", "Sending the model to the factory", "Checking which materials can make it (FDM, resin, nylon, metal, full colour)", "Pricing each material with shipping and duties", "Picking the cheapest, the fastest and our pick"]
      : ["모델 분석 (크기 · 부피 · 겉넓이)", "공장에 모델 보내기", "만들 수 있는 소재 확인 (FDM · 레진 · 나일론 · 금속 · 풀컬러)", "소재별 가격 · 배송비 · 관부가세 계산", "가장 저렴 · 가장 빠름 · 추천 고르기"]) : CL.steps;
    const li = steps.map((t) => { const x = d.createElement("li"); x.textContent = t; ol.appendChild(x); return x; });
    const pro = proBox(Date.now()); pro.classList.add("is-cmp"); CMP.appendChild(pro);
    const step = async (i, note) => { li.forEach((x, k) => x.classList.toggle("is-on", k === i)); if (i > 0) { li[i - 1].classList.add("is-done"); } if (note != null && i > 0) li[i - 1].dataset.note = note; await pause(450); return run === crun; };
    if (!quiet) CMP.scrollIntoView({ behavior: "smooth", block: "start" });
    if (!(await step(0))) return;
    await priceReady;
    const own = ownRows(qty).map((r) => ({ ...r, own: true, days: r.days }));
    if (!(await step(1, `${fmt(info.vol / 1000, 1)} cm³`))) return;
    if (!(await step(2, own.length ? (EN ? `${own.length} options` : `${own.length}가지`) : ""))) return;
    let partner = [];
    if (QS.jlc) {
      try {
        const q = await partnerOpts(); if (run !== crun) return;
        const opts = (q.opts || []).filter((o) => o.ok).slice(0, 10);
        if (!(await step(3, EN ? `${opts.length} materials` : `소재 ${opts.length}가지`))) return;
        partner = opts.map((o) => ({ label: o.name + (o.colorName ? ` · ${o.colorName}` : ""), how: o.process || QL.partner, days: (QS.days || "10~18") + (EN ? " days" : "일"), ok: true, krw: 0, o, fid: q.id }));
        await pool(partner, 8, async (r) => {
          try { const pr = await post("/api/quote/price", { id: q.id, mat: r.o.mat, color: r.o.color, qty, name: baseName, size: typeof info !== "undefined" && info && info.size ? info.size.map((x) => Math.round(x)).join(" × ") + " mm" : "", matName: r.label, page: location.pathname }); r.krw = pr.krw || 0; r.fastOk = !!pr.fastOk; if (pr.days) r.days = pr.days + (EN ? " days" : "일"); } catch (e) { r.krw = 0; }
        });
        if (run !== crun) return;
        partner = partner.filter((r) => r.krw > 0);
        { const fr = await fastRows(partner, q, qty); if (run !== crun) return; const drop = new Set(fr.filter((f) => f.krw <= f.base.krw).map((f) => f.base)); partner = partner.filter((r) => !drop.has(r)).concat(fr); }
      } catch (e) { partner = []; }
    } else if (!(await step(3, ""))) return;
    if (!(await step(4, partner.length ? (EN ? `${partner.length} prices` : `가격 ${partner.length}개`) : ""))) return;
    li[4].classList.add("is-done"); li[4].classList.remove("is-on"); pro.remove();
    const all = own.concat(partner).filter((r) => r.krw > 0);
    stt.classList.remove("is-run"); stt.querySelector("i").remove();
    stt.querySelector("span").textContent = EN ? `Comparison done · ${all.length} options` : `비교 완료 · ${all.length}가지 선택지`;
    const box = d.createElement("div"); box.className = "cmp-res"; CMP.appendChild(box);
    box.appendChild(basisBox(qty, false));
    if (!all.length) { const p = d.createElement("p"); p.textContent = CL.none; box.appendChild(p); }
    else if (!qOpen()) { abHit("view"); box.appendChild(gateBox(all, qty)); return; }
    else if (sentNote()) box.appendChild(sentNote());
    else {
      const cheap = all.reduce((a, b) => (b.krw < a.krw ? b : a)), fast = all.reduce((a, b) => (firstDay(b.days) < firstDay(a.days) || (firstDay(b.days) === firstDay(a.days) && b.krw < a.krw) ? b : a));
      const pick = own.length ? own.reduce((a, b) => (b.krw < a.krw ? b : a)) : cheap;
      const low = (re) => partner.filter((r) => re.test(r.label + " " + r.how)).reduce((a, b) => (!a || b.krw < a.krw ? b : a), null);
      // 카드는 서로 다른 선택지만: 추천(+최저가면 함께 표시) · 최저가 · 가장 빠름 · 나일론 · 금속 최저가
      const list = [[pick === cheap ? `${CL.pick} · ${CL.cheap}` : CL.pick, pick, pick.own ? CL.pickWhy : CL.pickWhy2]];
      if (cheap !== pick) list.push([CL.cheap, cheap, ""]);
      if (fast !== pick && fast !== cheap) list.push([CL.fast, fast, ""]);
      const ny = low(/나일론|nylon/i), mt = low(/금속|metal/i);
      if (ny) list.push([EN ? "Nylon, lowest" : "나일론 최저가", ny, EN ? "Tough functional parts" : "튼튼한 기능 부품"]);
      if (mt && list.length < 4) list.push([EN ? "Metal, lowest" : "금속 최저가", mt, EN ? "Metal strength" : "금속 강도"]);
      const cards = d.createElement("div"); cards.className = "cmp-cards";
      for (const [k, r, why] of list.slice(0, 4)) {
        const c = d.createElement("article"); c.className = "cmp-card" + (r === pick ? " is-pick" : "");
        c.innerHTML = `<p class="cmp-k"></p><b class="cmp-p"></b><p class="cmp-m"></p><p class="cmp-d"></p>`;
        c.querySelector(".cmp-k").textContent = k; c.querySelector(".cmp-p").textContent = wonFmt(r.krw);
        c.querySelector(".cmp-m").textContent = `${r.label} · ${r.how}`; c.querySelector(".cmp-d").textContent = `${r.days}${why ? " · " + why : ""}`;
        const bt = d.createElement("button"); bt.type = "button"; bt.className = "btn " + (r === pick ? "btn--blue" : "btn--ghost"); bt.textContent = CL.ask; bt.addEventListener("click", () => { beacon("lead"); choose(r, qty); }); c.appendChild(bt);
        if (!EN && r.krw > 0) { const pb = d.createElement("button"); pb.type = "button"; pb.className = "btn " + (r === pick ? "btn--blue" : "btn--ghost") + " cmp-pay"; pb.textContent = "바로 결제"; pb.addEventListener("click", () => { beacon("pay"); payNow(r, qty); }); c.appendChild(pb);
          const qb = d.createElement("button"); qb.type = "button"; qb.className = "btn btn--ghost cmp-pay"; qb.textContent = "견적서 받기"; qb.addEventListener("click", () => { beacon("lead"); payNow(r, qty, "quote"); }); c.appendChild(qb); }
        cards.appendChild(c);
      }
      box.appendChild(cards);
      const cheapP = partner.filter((r) => !r.fast).reduce((a, b) => (!a || b.krw < a.krw ? b : a), null);
      if (own.length || cheapP) box.appendChild(await tierBox(own.length ? pick : null, cheapP, cheapP && cheapP.fid));
      if (run !== crun) return;
      const h = d.createElement("h3"); h.className = "cmp-h"; h.textContent = CL.all; box.appendChild(h);
      box.appendChild(qtable(all.sort((a, b) => a.krw - b.krw), false));
      const tb = box.querySelector(".tl__qt"); if (tb) tb.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => beacon("lead")));
    }
    const ft = d.createElement("div"); ft.className = "cmp-foot";
    ft.innerHTML = `<p class="tl__small"></p><a class="btn btn--ghost" target="_blank" rel="noopener" href="https://pf.kakao.com/_AITdn/chat"></a>`;
    ft.querySelector("p").textContent = CL.note; ft.querySelector("a").textContent = CL.kakao; box.appendChild(ft);
    beacon("quote");
  }
  { const qi = $("[data-cmp-qty]"); if (qi) { let t = 0; qi.addEventListener("input", () => { clearTimeout(t); t = setTimeout(runCompare, 600); }); } }
  // ── 바로 결제 · 견적서 받기 · 견적 바구니 ──
  // 이름 · 휴대폰만 받고 서버가 주문서(견적서)를 만든다 → 주문서 화면에서 카드 결제(견적서만 받으면 결제는 나중에).
  // 바구니: 모델을 바꿔 가며 여러 개를 담고 한 주문서로 (10개까지, 이 페이지를 떠나면 비워짐). 모델 파일은 담을 때 3MF 로 만들어 둔다.
  let pdlg = null, cbar = null; const QCART = [];
  const lineOf = async (r, qty) => {
    let file = null; try { const on = chosen(); if (on.length) file = await W["3mf"](on, baseName); } catch (er) {}
    return { r, qty, name: baseName, file, fname: safe(baseName) + ".3mf", cfid: qcache.id || "" };
  };
  const cartSum = (xs) => { const sh = xs.reduce((m, x) => Math.max(m, x.r.own ? x.r.ship || 0 : 0), 0); return xs.reduce((t, x) => t + (x.r.own ? x.r.prod ?? x.r.krw : x.r.krw || 0), 0) + sh; };
  function cartDraw() {
    if (!cbar) { cbar = d.createElement("div"); cbar.className = "p3-cart"; cbar.setAttribute("role", "status"); root.appendChild(cbar); }
    cbar.hidden = !QCART.length; if (!QCART.length) return;
    cbar.innerHTML = `<span>견적 바구니 <b>${QCART.length}</b>개 · <b>${wonFmt(cartSum(QCART))}</b></span><button type="button" class="btn btn--blue btn--sm">주문서 만들기</button><button type="button" class="p3-cart__x" aria-label="바구니 비우기">비우기</button>`;
    cbar.querySelector(".btn").addEventListener("click", () => payNow(null, 0, "pay"));
    cbar.querySelector(".p3-cart__x").addEventListener("click", () => { if (confirm("바구니를 비울까요?")) { QCART.length = 0; cartDraw(); } });
  }
  function payNow(r, qty, mode) {
    if (!pdlg) {
      pdlg = d.createElement("dialog"); pdlg.className = "tl__pop";
      pdlg.innerHTML = `<button type="button" class="tl__pop-x" aria-label="닫기">×</button><p class="tl__pop-k" data-pk>바로 결제</p><h2 data-pt></h2><ul class="p3-cart__list" data-pl></ul>
        <form class="cmp-payf"><fieldset class="p3-mode"><legend class="tl__small">어떻게 할까요?</legend><label><input type="radio" name="mode" value="pay" checked> 지금 카드 결제</label><label><input type="radio" name="mode" value="quote"> 견적서 받고 문의하기 (결제는 나중에 · 회사 결재용)</label></fieldset>
        <label>이름<input name="name" required maxlength="40" autocomplete="name"></label><label>휴대폰<input name="phone" required inputmode="tel" maxlength="30" autocomplete="tel"></label>
        <label data-co hidden>궁금한 점 · 바꾸고 싶은 점 (선택)<textarea name="msg" maxlength="1000" rows="3" placeholder="예) 구멍을 조금 키우고 싶어요 / 20개면 얼마인가요?"></textarea></label>
        <label data-co hidden>회사 · 기관 이름 (선택, 견적서에 적힘)<input name="company" maxlength="60" autocomplete="organization"></label>
        <label>이메일 (선택)<input name="email" type="email" maxlength="80" autocomplete="email"></label><input name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">
        <label class="cmp-agree"><input type="checkbox" name="agree" value="1" required> <span data-ag></span></label>
        <p class="tl__small">모델을 고치거나 수량 · 소재를 바꿀 수도 있다면 <b>견적서 받고 문의하기</b>를 고르세요. 견적서 화면에서 질문 · 고친 파일을 보낼 수 있고, 결제는 확정된 뒤에 하면 됩니다.</p><button class="btn btn--blue" type="submit"></button><button class="btn btn--ghost" type="button" data-add>다른 모델도 함께 맡기기 (바구니에 담기)</button><p class="tl__small" data-pm role="status"></p></form>`;
      const fm = pdlg.querySelector("form");
      const modeUI = () => { const q = fm.mode.value === "quote";
        pdlg.querySelector("[data-pk]").textContent = q ? "견적서 받고 문의하기" : "바로 결제"; pdlg.querySelectorAll("[data-co]").forEach((x) => { x.hidden = !q; });
        pdlg.querySelector("[data-ag]").textContent = q ? "자동 견적 금액으로 견적서를 받고, 결제 뒤 파일 검토에서 금액이 달라지면 제작 전에 연락받는 데 동의합니다. (견적서는 7일 동안 유효)" : "자동 견적 금액으로 먼저 결제하고, 파일 검토 뒤 금액이 달라지면 제작 전에 연락받는 데 동의합니다. (원치 않으면 전액 환불)";
        fm.querySelector("button[type=submit]").textContent = q ? "견적서 받고 문의 보내기" : "주문서 만들고 결제하기"; };
      fm.querySelectorAll("[name=mode]").forEach((x) => x.addEventListener("change", modeUI)); pdlg._mode = modeUI;
      pdlg.querySelector(".tl__pop-x").addEventListener("click", () => pdlg.close());
      pdlg.querySelector("[data-add]").addEventListener("click", async (e) => { // 지금 고른 줄을 바구니에 넣고, 다른 모델을 열게 한다
        const x = pdlg._r; if (!x || !x.r) { pdlg.close(); return; }
        if (QCART.length >= 9) { pdlg.querySelector("[data-pm]").textContent = "한 번에 10개까지 담을 수 있어요."; return; }
        e.target.disabled = true; QCART.push(await lineOf(x.r, x.qty)); e.target.disabled = false; pdlg._r = null; pdlg.close(); cartDraw();
        say("바구니에 담았어요. 다른 모델 파일을 열어 같은 방법으로 담은 뒤, 아래 '주문서 만들기'를 누르세요."); beacon("cart");
      });
      fm.addEventListener("submit", async (e) => {
        e.preventDefault(); const msg = fm.querySelector("[data-pm]"), btn = fm.querySelector("button[type=submit]"), x = pdlg._r, q = fm.mode.value === "quote";
        btn.disabled = true; msg.textContent = q ? "견적서를 만드는 중…" : "주문서를 만드는 중…";
        try {
          const all = QCART.slice(); if (x && x.r) all.push(await lineOf(x.r, x.qty));
          if (!all.length) { msg.textContent = "담긴 모델이 없어요."; btn.disabled = false; return; }
          const fd = new FormData(fm); fd.set("page", location.pathname); fd.set("ab", AB); abHit("lead");
          fd.set("lines", JSON.stringify(all.map((l) => ({ item: `${l.name} · ${l.r.label} (${l.r.how})`, qty: l.qty, krw: l.r.own ? l.r.prod ?? l.r.krw : l.r.krw, kind: l.r.own ? "own" : "jlc",
            fid: l.r.own ? "" : l.r.fid || "", mat: l.r.o ? l.r.o.mat || "" : "", color: l.r.o ? l.r.o.color || "" : "", fast: !!l.r.fast, cfid: l.cfid }))));
          all.forEach((l, k) => { if (l.file) fd.set(k ? "file" + k : "file", l.file, l.fname); });
          const j = await (await fetch("/api/p3/instant", { method: "POST", body: fd })).json();
          if (j.ok && j.url) { window.gtag && gtag("event", q ? "p3_quote_doc" : "p3_pay_start", { value: cartSum(all), currency: "KRW", qab: AB }); if (!q) abHit("pay"); QCART.length = 0; location.href = j.url; return; }
          msg.textContent = j.message || "주문서를 만들지 못했어요.";
        } catch (er) { msg.textContent = "연결이 끊겼어요. 다시 시도해 주세요."; }
        btn.disabled = false;
      });
      root.appendChild(pdlg);
    }
    pdlg._r = r ? { r, qty } : null;
    const fm = pdlg.querySelector("form"); fm.mode.value = mode === "quote" ? "quote" : "pay"; pdlg._mode();
    const all = QCART.map((l) => [l.name, l.r, l.qty]).concat(r ? [[baseName, r, qty]] : []);
    pdlg.querySelector("[data-pt]").textContent = all.length > 1 ? `모델 ${all.length}개 · 합계 ${wonFmt(cartSum(all.map((a) => ({ r: a[1] }))))}` : r ? `${r.label} · ${qty}개 · ${wonFmt(r.krw)}` : "";
    pdlg.querySelector("[data-pl]").innerHTML = ""; if (all.length > 1) all.forEach(([n, rr, qq]) => { const li = d.createElement("li"); li.textContent = `${n} · ${rr.label} · ${qq}개 · ${wonFmt(rr.krw)}`; pdlg.querySelector("[data-pl]").appendChild(li); });
    pdlg.querySelector("[data-add]").hidden = !r; pdlg.querySelector("[data-pm]").textContent = "";
    if (!pdlg.open) pdlg.showModal();
  }
  // 견적 창 안에서도 모델을 보이게: 페이지의 3D 화면(canvas)을 창이 열려 있는 동안 창 안으로 옮긴다 (같은 화면이라 돌리기 · 확대도 그대로)
  let viewSpot = null;
  function viewInto(dl) { const slot = dl.querySelector(".tl__qview"); if (!cv || !slot || cv.parentNode === slot) return; viewSpot = { p: cv.parentNode, n: cv.nextSibling }; slot.prepend(cv); kick(); }
  function viewHome() { if (!viewSpot) return; viewSpot.p.insertBefore(cv, viewSpot.n); viewSpot = null; kick(); }
  function quickInfo() {
    const dl = qdlg && qdlg.querySelector(".tl__qinfo"); if (!dl || !info) return; const s = info.size;
    const rows = [[EN ? "File" : "파일", srcFile ? srcFile.name : baseName], [EN ? "Size" : "크기", `${fmt(s[0], 1)} × ${fmt(s[1], 1)} × ${fmt(s[2], 1)} mm`], [EN ? "Est. weight" : "예상 무게", `${EN ? "about " : "약 "}${fmt(info.est, 1)} g`]];
    if (parts.length > 1) rows.push([EN ? "Parts" : "부품", `${chosen().length} / ${parts.length}${EN ? "" : "개"}`]);
    qdlg.querySelector(".tl__qbig")?.remove();
    if (Math.max(...s) > 1000 && !EN) { // 1 m 넘게 읽힌 모델: 견적 창 안에서도 단위 확인 (페이지의 안내는 창에 가려진다)
      const mx = Math.max(...s), w = d.createElement("p"); w.className = "tl__qbig"; w.textContent = `크기가 약 ${fmt(mx / 1000, 1)} m 로 아주 커요. 파일 단위가 잘못 저장됐다면 줄여서 다시 견적을 받으세요. `;
      for (const [lab, f] of [["1/10 로", 0.1], ["1/25.4 로", 1 / 25.4]]) { const b = d.createElement("button"); b.type = "button"; b.className = "btn btn--ghost"; b.textContent = `${lab} · ${fmt(mx * f, 0)} mm`;
        b.addEventListener("click", () => { rescale(scaleNow * f); root.querySelector(".tl__unit")?.remove(); quickInfo(); fillQuote(); }); w.appendChild(b); }
      dl.closest(".tl__qmodel").after(w);
    }
    dl.textContent = ""; for (const [a, b] of rows) { const r = d.createElement("div"), dt = d.createElement("dt"), dd = d.createElement("dd"); dt.textContent = a; dd.textContent = b; r.append(dt, dd); dl.appendChild(r); }
  }
  function openQuote() { if (!parts.length) return; const dl = qdialog(); if (!dl.open) dl.showModal(); viewInto(dl); quickInfo(); fillQuote(); beacon("quote"); }
  function choose(r, q) {
    const qty = q || Math.max(1, Math.round(+(qdlg ? qdlg.querySelector("input").value : 1) || 1));
    try { const pf = JSON.parse(sessionStorage.getItem("p3-prefill") || "{}"); pf.item = `${baseName} · ${r.label} (${r.how}) ${qty}${EN ? " pcs" : "개"} · ` + (r.ask ? (EN ? "special material, please quote" : "특수 소재 견적 요청") : `${EN ? "instant quote" : "즉시 견적"} ${wonFmt(r.krw)}`); sessionStorage.setItem("p3-prefill", JSON.stringify(pf)); } catch (e) {}
    const item = (() => { try { return JSON.parse(sessionStorage.getItem("p3-prefill") || "{}").item; } catch (e) { return ""; } })();
    Promise.race([handoff(), new Promise((res) => setTimeout(res, 4000))]).catch(() => null)
      .then((h) => { if (!formHere(item, h)) location.href = EN ? "/en/3d-printing/#quote" : "/3d-printing/#quote"; });
  }
  // 관리자 문의함에서 '3D 뷰어로 보기'로 열면 첨부 파일을 바로 불러온다 (로그인한 관리자만 받을 수 있는 주소)
  { const qs = new URLSearchParams(location.search), src = qs.get("src");
    if (src && /^\/api\/admin\/lead-file\?id=[\w-]{6,40}$/.test(src)) fetch(src, { credentials: "same-origin" }).then((r) => (r.ok ? r.blob() : Promise.reject(r.status)))
      .then((b) => load([new File([b], (qs.get("name") || "model.stl").replace(/[\\/]/g, "_"))])).catch(() => say(EN ? "Could not open the attachment (log in to admin first)." : "첨부 파일을 열지 못했습니다(관리자 로그인이 필요합니다).", true)); }

  // ── 자동 수리: 망가진 삼각형 · 겹친 면 지우기, 뒤집힌 면 바로잡기, 구멍 메우기 ─────────────
  // 구멍은 가장자리 고리를 따라 가운데 점 하나로 부채꼴로 막는다(평평하거나 완만한 구멍에 맞다). 아주 큰 구멍 · 얽힌 오류는 사람이 고쳐야 한다.
  function repairMesh(m) {
    const P = m.pos, I0 = m.idx, seen = new Set(), keep = [];
    let removed = 0;
    for (let t = 0; t < I0.length; t += 3) {
      const a = I0[t], b = I0[t + 1], c = I0[t + 2];
      if (a === b || b === c || a === c) { removed++; continue; }
      const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
      if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 1e-12) { removed++; continue; }
      const k = [a, b, c].sort((x, y) => x - y).join(","); if (seen.has(k)) { removed++; continue; } seen.add(k);
      keep.push(a, b, c);
    }
    let idx = keep, flipped = false;
    let vol = 0; for (let t = 0; t < idx.length; t += 3) { const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3; vol += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]); }
    if (vol < 0) { flipped = true; for (let t = 0; t < idx.length; t += 3) { const x = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = x; } }
    // 가장자리(한 삼각형만 쓰는 모서리) 찾기 → 반대 방향으로 이어 고리 만들기
    const cnt = new Map(), K = (a, b) => (a < b ? a * 4294967296 + b : b * 4294967296 + a);
    for (let t = 0; t < idx.length; t += 3) for (let j = 0; j < 3; j++) { const k = K(idx[t + j], idx[t + (j + 1) % 3]); cnt.set(k, (cnt.get(k) || 0) + 1); }
    const next = new Map();
    for (let t = 0; t < idx.length; t += 3) for (let j = 0; j < 3; j++) { const a = idx[t + j], b = idx[t + (j + 1) % 3]; if (cnt.get(K(a, b)) === 1) { let l = next.get(b); if (!l) next.set(b, (l = [])); l.push(a); } }
    const pos = Array.from(P); let filled = 0, skipped = 0;
    for (const start of [...next.keys()]) {
      while ((next.get(start) || []).length) {
        const loop = [start]; let v = start, ok = false;
        for (let n = 0; n < 5000; n++) { const l = next.get(v); if (!l || !l.length) break; const w = l.pop(); if (w === start) { ok = true; break; } loop.push(w); v = w; }
        if (!ok || loop.length < 3) { skipped++; continue; }
        let cx = 0, cy = 0, cz = 0; for (const q of loop) { cx += P[q * 3]; cy += P[q * 3 + 1]; cz += P[q * 3 + 2]; }
        const ci = pos.length / 3; pos.push(cx / loop.length, cy / loop.length, cz / loop.length);
        for (let i = 0; i < loop.length; i++) idx.push(ci, loop[i], loop[(i + 1) % loop.length]);
        filled++;
      }
    }
    return { mesh: mesh(pos, idx), removed, flipped, filled, skipped };
  }
  function runRepair() {
    const on = chosen(); if (!on.length) return;
    const before = info ? info.open : 0; let filled = 0, removed = 0, flipped = 0, skipped = 0;
    for (const p of on) { const r = repairMesh(p); const nm = p.name; Object.assign(p, r.mesh); p.name = nm; p.st = null; filled += r.filled; removed += r.removed; flipped += r.flipped ? 1 : 0; skipped += r.skipped; }
    upload(); refresh();
    const after = info ? info.open : 0, ul = d.createElement("ul"); ul.className = "tl__ck";
    const li = (k, t, m) => { const x = d.createElement("li"), em = d.createElement("em"), b = d.createElement("b"), sp = d.createElement("span"); x.className = "is-" + k; em.textContent = k === "ok" ? (EN ? "Done" : "완료") : (EN ? "Check" : "확인"); b.textContent = t; sp.textContent = m; x.append(em, b, sp); ul.appendChild(x); };
    li("ok", EN ? "Holes filled" : "메운 구멍", EN ? `${filled} hole(s) closed` : `${filled}개`);
    li("ok", EN ? "Bad triangles removed" : "지운 망가진 · 겹친 삼각형", EN ? `${removed}` : `${removed}개`);
    if (flipped) li("ok", EN ? "Inverted faces" : "뒤집힌 면", EN ? `${flipped} part(s) turned the right way` : `부품 ${flipped}개를 바로잡음`);
    li(after ? "warn" : "ok", EN ? "Open edges" : "열린 모서리", `${before} → ${after}`);
    const h = after ? (EN ? `Partly repaired: ${after} open edges left` : `일부만 고쳤습니다. 열린 모서리 ${after}개가 남았습니다`) : (EN ? "Repaired. The model is now closed" : "고쳤습니다. 이제 닫힌 형상입니다");
    if ($("[data-result]")) showResult(EN ? "Repair result" : "수리 결과", h, ul,
      after ? (EN ? "Some problems are too tangled to fix automatically. Send the file and we will repair it by hand and print it." : "자동으로 고치기 어려운 부분이 남았습니다. 파일을 보내 주시면 사람이 직접 고쳐 출력해 드립니다.")
        : (EN ? "Download the fixed file with “Convert and download”, or have us print it. We check every file again before printing." : "'변환해서 내려받기'로 고친 파일을 받거나, 그대로 출력을 맡기세요. 출력 전에 사람이 한 번 더 확인합니다."),
      after ? (EN ? "Ask us to fix it" : "파일 수리 · 출력 요청하기") : (EN ? "Get a print quote" : "이 모델 출력 견적 받기"));
    else say(h);
    beacon("export");
  }
  const preset = root.dataset.preset; if (preset && W[preset]) $("[data-to]").value = preset;
  if (root.dataset.presetSplit) $("[data-split]").value = root.dataset.presetSplit;
})();

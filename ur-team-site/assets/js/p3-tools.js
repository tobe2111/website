// 유어팀 3D 파일 변환 · 뷰어 (/3d-converter/ · /3d-viewer/). 라이브러리 없이 브라우저 안에서만 처리한다.
// 읽기: STL(문자 · 이진) · OBJ(+MTL · 그림) · PLY(문자 · 이진) · OFF · 3MF · GLB · glTF(+BIN · 그림) · AMF · VRML(WRL) · X3D · DAE · STEP · IGES · ZIP 묶음
// 색: 부품 색 · 면 색 · 꼭짓점 색(풀컬러) · 겉면 그림(텍스처)을 모두 화면에 그대로 보인다
// 쓰기: STL(이진 · 문자) · OBJ · PLY · OFF · 3MF · GLB (3MF · GLB 는 풀컬러 · 그림도 담는다)
// 그 밖에: 크기 · 부피 · 무게 추정 · 열린 면 검사, PNG 저장, ZIP 압축, 반디집 · 7-Zip 식 분할(.001), 출력 견적으로 넘기기
(() => {
  const d = document, root = d.querySelector("[data-p3tool]");
  if (!root) return;
  const AMAX = 24 * 1024 * 1024; // 문의에 붙일 수 있는 파일 크기 (서버 leadPut · site.js 의 data-max-mb 와 같게)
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
  const IN = ["stl", "obj", "ply", "off", "3mf", "glb", "gltf", "amf", "step", "stp", "iges", "igs", "brep", "wrl", "wrz", "vrml", "x3d", "x3dv", "dae", "zip"];
  // 모델에 딸린 파일: 재질(.mtl) · 데이터(.bin) · 겉면 그림. 모델과 함께 고르거나 ZIP으로 묶어 올린다
  const IMGX = ["png", "jpg", "jpeg", "bmp", "gif", "webp", "tga"], SIDEX = ["mtl", "bin", ...IMGX];
  const SIMPLE = root.hasAttribute("data-simple"); // 화면을 줄인 도구: 결과 창은 짧게(무게 · 금액 단추 · 문의 단추) 늘 띄우고, 견적 권유 상자를 겹쳐 띄우지 않는다
  const AUTO = root.hasAttribute("data-auto"); // 자동견적(p3-auto.js): 옵션 · 견적 내역 · 보내기가 옆에 늘 보여서, 견적 창을 띄우지 않고 그 칸으로 데려간다
  // 손님에게 보일 오류 글: 우리가 쓴 안내는 그대로, 브라우저가 낸 영어 오류(깨진 파일)는 쉬운 말로 바꾼다
  const why = window.p3Why = (e) => { const m = String((e && e.message) || e || ""), own = !(e instanceof Error) || e.constructor === Error;
    return m && own && (EN ? !/is not (?:a function|iterable|defined)|cannot read|undefined|^\d+$|^[A-Z0-9]{2,5}$|out of (?:range|bounds)|call stack|array (?:length|buffer)/i.test(m) : /[가-힣]/.test(m)) ? m
      : EN ? "The file seems to be damaged or only partly saved. Export it again, or send it to us and we will check it for free." : "파일이 깨졌거나 끝까지 저장되지 않은 것 같습니다. 다시 내보내 보시거나, 문의로 보내 주시면 무료로 확인해 드립니다."; };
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
  // 한 색이면 부품 하나에 그 색. 색이 아주 많으면(풀컬러 · 스캔) 나누지 않고 꼭짓점마다 색(cc)을 그대로 칠한다.
  const SWN = [["흰색", "White", "#F0F0EB"], ["검정", "Black", "#222224"], ["회색", "Gray", "#9EA3AB"], ["빨강", "Red", "#D92929"], ["주황", "Orange", "#F5801F"], ["노랑", "Yellow", "#F7D124"],
    ["초록", "Green", "#299952"], ["파랑", "Blue", "#2961E0"], ["남색", "Navy", "#1C296B"], ["보라", "Purple", "#8552C7"], ["분홍", "Pink", "#F585B8"], ["갈색", "Brown", "#855733"], ["금색", "Gold", "#D6AB38"]];
  const colorWord = (c) => { let best = null, bd = 1e9; for (const [ko, en, hx] of SWN) { const q = fromHex(hx).c, dd = (q[0] - c[0]) ** 2 + (q[1] - c[1]) ** 2 + (q[2] - c[2]) ** 2; if (dd < bd) { bd = dd; best = EN ? en : ko; } } return best; };
  // 부품에 붙는 색 정보 (모두 있어도 되고 없어도 된다)
  //   cc: 꼭짓점 자리마다 색 Uint8Array(삼각형 수 × 9, 0~255) · cuv: 꼭짓점 자리마다 그림 좌표 Float32Array(× 6) · tex: 그림 · tint: 그림에 곱할 색
  const GREY = [217, 217, 217], KEYB = (k) => { const f = k && fromHex(k); return f ? f.c.map((v) => Math.round(v * 255)) : GREY; };
  const avgCC = (cc) => { const s = [0, 0, 0], n = cc.length / 3, st = Math.max(1, Math.floor(n / 60000)); let c = 0; for (let i = 0; i < n; i += st) { s[0] += cc[i * 3]; s[1] += cc[i * 3 + 1]; s[2] += cc[i * 3 + 2]; c++; } return { c: s.map((v) => v / Math.max(1, c) / 255), a: 1 }; };
  const fancy = (p) => !!(p.cc || (p.tex && p.cuv)); // 파일의 풀컬러 · 그림으로 그리는 부품
  // 삼각형 몇 개(번호 목록)만 떼어 새 부품으로: 쓰는 꼭짓점만 남기고, 꼭짓점 자리마다 색 · 그림 좌표도 같이 옮긴다
  function sub(name, m, tris, cc, uv) {
    const map = new Map(), P = [], I = new Uint32Array(tris.length * 3), C = cc ? new Uint8Array(tris.length * 9) : null, T = uv ? new Float32Array(tris.length * 6) : null;
    tris.forEach((t, j) => { for (let v = 0; v < 3; v++) { const o = m.idx[t * 3 + v]; let q = map.get(o); if (q === undefined) { q = P.length / 3; map.set(o, q); P.push(m.pos[o * 3], m.pos[o * 3 + 1], m.pos[o * 3 + 2]); } I[j * 3 + v] = q; }
      if (C) for (let k = 0; k < 9; k++) C[j * 9 + k] = cc[t * 9 + k];
      if (T) for (let k = 0; k < 6; k++) T[j * 6 + k] = uv[t * 6 + k]; });
    const q = part(name, mesh(P, I)); if (C) q.cc = C; if (T) q.cuv = T; return q;
  }
  function byColor(name, m, keys, cc) {
    const nt = m.idx.length / 3;
    if (cc) { // 꼭짓점마다 색: 한 면 안에서 색이 바뀌면(그러데이션 · 스캔) 그대로 칠하고, 면마다 한 색이면 아래처럼 색별로
      const k2 = new Array(nt); let mix = false;
      for (let t = 0; t < nt; t++) { const o = t * 9; if (cc[o] !== cc[o + 3] || cc[o] !== cc[o + 6] || cc[o + 1] !== cc[o + 4] || cc[o + 1] !== cc[o + 7] || cc[o + 2] !== cc[o + 5] || cc[o + 2] !== cc[o + 8]) { mix = true; break; } k2[t] = rgbKey(cc[o] / 255, cc[o + 1] / 255, cc[o + 2] / 255); }
      if (mix) { const q = part(name, m); q.cc = cc; q.fileCol = avgCC(cc); return [q]; }
      keys = k2;
    }
    if (!keys || !keys.some(Boolean)) return [part(name, m)];
    const g = new Map(); for (let t = 0; t < keys.length; t++) { const k = keys[t] || ""; let a = g.get(k); if (!a) g.set(k, (a = [])); a.push(t); }
    if (g.size === 1) { const q = part(name, m), fc = fromHex(keys[0]); if (fc) q.fileCol = fc; return [q]; }
    if (g.size > 24) { // 색이 아주 많으면 나누지 않고 면마다 그 색으로 칠한다
      const C = new Uint8Array(nt * 9); for (let t = 0; t < nt; t++) { const b = KEYB(keys[t]); for (let v = 0; v < 3; v++) C.set(b, t * 9 + v * 3); }
      const q = part(name, m); q.cc = C; q.fileCol = avgCC(C); return [q];
    }
    const out = [], used = new Map();
    for (const [k, tris] of [...g].sort((a, b) => b[1].length - a[1].length)) {
      const fc = fromHex(k); let w = fc ? colorWord(fc.c) : (EN ? "no color" : "색 없음"); const c = used.get(w) || 0; used.set(w, c + 1); if (c) w += " " + (c + 1);
      const q = sub(`${name || (EN ? "Part" : "부품")} · ${w}`, m, tris, null, null); if (fc) q.fileCol = fc; out.push(q);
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
  // ── 겉면 그림(텍스처) 읽기 ─────────────────────────────────────
  const MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", bmp: "image/bmp", gif: "image/gif", webp: "image/webp" };
  const fileKey = (s) => { s = String(s || "").trim().replace(/^["']|["']$/g, ""); try { s = decodeURIComponent(s); } catch (e) {} return s.replace(/\\/g, "/").split(/[?#]/)[0].split("/").pop().toLowerCase(); };
  function readTGA(u8) { // 브라우저가 못 여는 TGA 그림 (무압축 · RLE, 8 · 24 · 32비트)
    const idl = u8[0], cmt = u8[1], type = u8[2], w = u8[12] | (u8[13] << 8), h = u8[14] | (u8[15] << 8), bpp = u8[16], top = !!(u8[17] & 32);
    if (cmt || ![2, 3, 10, 11].includes(type) || !w || !h || ![8, 24, 32].includes(bpp)) return null;
    const bp = bpp / 8, out = new ImageData(w, h), px = out.data; let p = 18 + idl, n = 0;
    const put = (o) => { const x = n % w, y = Math.floor(n / w), r = top ? y : h - 1 - y, d = (r * w + x) * 4; if (bp === 1) { px[d] = px[d + 1] = px[d + 2] = u8[o]; px[d + 3] = 255; } else { px[d] = u8[o + 2]; px[d + 1] = u8[o + 1]; px[d + 2] = u8[o]; px[d + 3] = bp === 4 ? u8[o + 3] : 255; } n++; };
    if (type === 2 || type === 3) { while (n < w * h && p + bp <= u8.length) { put(p); p += bp; } }
    else while (n < w * h && p < u8.length) { const c = u8[p++], k = (c & 127) + 1; if (c & 128) { for (let i = 0; i < k && n < w * h; i++) put(p); p += bp; } else for (let i = 0; i < k && n < w * h; i++) { put(p); p += bp; } }
    return out;
  }
  async function toImg(blob, name) { // 그림 파일 → 화면에 올릴 수 있는 그림 (너무 크면 4096 으로 줄임). 못 읽으면 null
    const ext = String(name || "").split(".").pop().toLowerCase();
    try {
      let im;
      if (ext === "tga") { const id = readTGA(new Uint8Array(await blob.arrayBuffer())); if (!id) return null; im = await createImageBitmap(id); }
      else im = await createImageBitmap(blob.type ? blob : new Blob([blob], { type: MIME[ext] || "" }));
      const mx = 4096; if (im.width > mx || im.height > mx) { const k = mx / Math.max(im.width, im.height); const r = await createImageBitmap(im, { resizeWidth: Math.max(1, Math.round(im.width * k)), resizeHeight: Math.max(1, Math.round(im.height * k)), resizeQuality: "high" }); im.close?.(); im = r; }
      return im;
    } catch (e) { return null; }
  }
  const imgAvg = (img) => { try { const c = d.createElement("canvas"); c.width = c.height = 16; const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(img, 0, 0, 16, 16); const px = x.getImageData(0, 0, 16, 16).data, s = [0, 0, 0]; for (let i = 0; i < px.length; i += 4) { s[0] += px[i]; s[1] += px[i + 1]; s[2] += px[i + 2]; } return s.map((v) => v / 256 / 255); } catch (e) { return [0.8, 0.8, 0.8]; } };
  // 그림 하나 = 손잡이 하나 (같은 그림을 쓰는 면끼리 한 부품이 된다)
  const texHandle = (img, name, tint, a) => { const av = imgAvg(img); return { img, name: String(name || ""), tint: tint && tint.some((v) => v < 0.995) ? tint : null, a: a ?? 1, avg: tint ? av.map((v, k) => v * tint[k]) : av }; };
  // 함께 고른 딸린 파일(그림 · .mtl · .bin)에서 이름으로 찾는다. 대소문자 · 폴더 · 확장자가 달라도 찾는다
  function texCtx(side) {
    const cache = new Map(), miss = new Set();
    const find = (ref) => { const k = fileKey(ref); if (!k) return null; if (side.has(k)) return side.get(k); const st = k.replace(/\.[^.]+$/, ""); for (const [n, f] of side) if (n.replace(/\.[^.]+$/, "") === st && IMGX.includes(n.split(".").pop())) return f; return null; };
    return { side, miss, mtl: {}, find,
      tex(ref) { const k = fileKey(ref); if (!k) return Promise.resolve(null);
        if (!cache.has(k)) { const f = find(ref), nm = String(ref).replace(/\\/g, "/").split("/").pop(); cache.set(k, f ? toImg(f, f.name).then((im) => im || (miss.add(nm), null)) : (miss.add(nm), Promise.resolve(null))); }
        return cache.get(k); } };
  }
  // 읽은 삼각형 묶음 → 부품: 그림이 있는 면은 그림마다 부품 하나, 나머지는 색으로 나눈다(byColor)
  // keys: 삼각형마다 색 키 · cc: 꼭짓점 자리마다 색(없으면 null) · tx: 삼각형마다 그림 손잡이(없으면 null) · uv: 꼭짓점 자리마다 그림 좌표
  function build(name, pos, idx, keys, cc, tx, uv) {
    const m = mesh(pos, idx), nt = m.idx.length / 3;
    if (!tx || !uv || !tx.some((h) => h && h.img)) return byColor(name, m, keys, cc);
    const g = new Map(), rest = [];
    for (let t = 0; t < nt; t++) { const h = tx[t]; if (h && h.img) { let a = g.get(h); if (!a) g.set(h, (a = [])); a.push(t); } else rest.push(t); }
    const out = [];
    if (rest.length) { const r = sub(name, m, rest, cc, null); out.push(...byColor(name, mesh(r.pos, r.idx), keys && rest.map((t) => keys[t]), r.cc || null)); }
    let n = 0; const many = g.size + (rest.length ? 1 : 0) > 1;
    for (const [h, tris] of g) { n++; const q = sub(many ? `${name || (EN ? "Part" : "부품")} · ${h.name || (EN ? "texture " : "그림 ") + n}` : name, m, tris, cc, uv);
      q.tex = h.img; if (h.tint) q.tint = h.tint; q.fileCol = { c: h.avg, a: h.a }; out.push(q); }
    return out;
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
  // .mtl (재질 파일): newmtl 이름 → Kd 색 · d(불투명도) · map_Kd(겉면 그림 파일 이름)
  function readMTL(t, into = {}) {
    let cur = null;
    for (const line of t.split(/\r?\n/)) { const s = line.trim().split(/\s+/), k0 = (s[0] || "").toLowerCase();
      if (s[0] === "newmtl") cur = into[s.slice(1).join(" ")] = { c: null, a: 1 };
      else if (cur && s[0] === "Kd") cur.c = [+s[1], +s[2], +s[3]].map((v) => (Number.isFinite(v) ? v : 0.8));
      else if (cur && s[0] === "d" && +s[1] < 1) cur.a = Math.max(0.15, +s[1]);
      else if (cur && s[0] === "Tr" && +s[1] > 0) cur.a = Math.max(0.15, 1 - +s[1]);
      else if (cur && (k0 === "map_kd" || (k0 === "map_ka" && !cur.map))) { // 옵션(-s 1 1 1, -bm 0.5 …)을 건너뛰고 남은 것이 파일 이름
        const a = s.slice(1); let i = 0; while (i < a.length - 1 && a[i].startsWith("-")) { i++; while (i < a.length - 1 && /^([-+]?[\d.]+|on|off)$/i.test(a[i])) i++; }
        const f = a.slice(i).join(" "); if (f) cur.map = f; } }
    return into;
  }
  async function readOBJ(t, ctx) {
    const mtl = ctx.mtl || {}, pos = [], vc = [], vt = [], groups = new Map(); let nv = 0, ntc = 0, cur = "", oName = "", mat = "", anyVC = false;
    const matKey = (n) => { const m = mtl[n]; if (m && m.c) return rgbKey(...m.c, m.a); const g = n && nameColor(n.replace(/[_-]+/g, " ")); return g ? rgbKey(...g.c, g.a) : null; };
    for (const line of t.split(/\r?\n/)) {
      const s = line.trim().split(/\s+/);
      if (s[0] === "v") { pos.push(+s[1], +s[2], +s[3]); if (s.length >= 7) { vc.push([+s[4], +s[5], +s[6]].map((v) => (v > 1 ? v / 255 : v))); anyVC = true; } else vc.push(null); nv++; }
      else if (s[0] === "vt") { vt.push(+s[1] || 0, +s[2] || 0); ntc++; }
      else if (s[0] === "o") { oName = s.slice(1).join(" "); cur = oName; }
      else if (s[0] === "g") cur = s.slice(1).join(" ") || oName;
      else if (s[0] === "usemtl") mat = s.slice(1).join(" ");
      else if (s[0] === "f") {
        const f = [], ft = [];
        for (const x of s.slice(1)) { const [a, b] = x.split("/"), i = parseInt(a, 10), j = parseInt(b, 10); f.push(i < 0 ? nv + i : i - 1); ft.push(Number.isFinite(j) ? (j < 0 ? ntc + j : j - 1) : -1); }
        let g = groups.get(cur); if (!g) groups.set(cur, (g = { i: [], t: [], m: [] }));
        for (let k = 1; k + 1 < f.length; k++) { g.i.push(f[0], f[k], f[k + 1]); g.t.push(ft[0], ft[k], ft[k + 1]); g.m.push(mat); }
      }
    }
    if (!groups.size) throw new Error("OBJ");
    const th = new Map(); // 그림이 있는 재질 → 그림 손잡이 (그림 파일이 없으면 Kd 색으로)
    for (const [n, m] of Object.entries(mtl)) if (m.map) { const img = await ctx.tex(m.map); if (img) th.set(n, texHandle(img, n, null, m.a)); }
    const out = [];
    for (const [name, g] of groups) { // 부품마다 쓰는 꼭짓점만 남기고, 색 · 그림별로 나눈다
      const map = new Map(), p = [], gi = g.i, idx = new Uint32Array(gi.length), nt = gi.length / 3;
      for (let i = 0; i < gi.length; i++) { let j = map.get(gi[i]); if (j === undefined) { j = p.length / 3; map.set(gi[i], j); p.push(pos[gi[i] * 3], pos[gi[i] * 3 + 1], pos[gi[i] * 3 + 2]); } idx[i] = j; }
      const keys = new Array(nt), mks = new Array(nt); let tx = null, uv = null, cc = null;
      for (let t = 0; t < nt; t++) { const mk = g.m[t] ? matKey(g.m[t]) : null, c = vc[gi[t * 3]]; mks[t] = mk; keys[t] = mk || (c ? qKey(...c) : null);
        const h = th.get(g.m[t]);
        if (h && g.t[t * 3] >= 0) { if (!tx) { tx = new Array(nt).fill(null); uv = new Float32Array(nt * 6); } tx[t] = h;
          for (let v = 0; v < 3; v++) { const j = g.t[t * 3 + v]; uv[t * 6 + v * 2] = vt[j * 2] || 0; uv[t * 6 + v * 2 + 1] = 1 - (vt[j * 2 + 1] || 0); } } }
      if (anyVC) { // 꼭짓점 색(v x y z r g b): 재질 색이 있는 면은 재질 색, 나머지는 꼭짓점 색 그대로
        cc = new Uint8Array(nt * 9);
        for (let t = 0; t < nt; t++) { const mb = mks[t] && KEYB(mks[t]); for (let v = 0; v < 3; v++) { const c = vc[gi[t * 3 + v]]; cc.set(mb || (c ? c.map((x) => Math.round(Math.max(0, Math.min(1, x)) * 255)) : GREY), t * 9 + v * 3); } }
      }
      out.push(...build(name, p, idx, keys, cc, tx, uv));
    }
    return out;
  }
  function readOFF(t) { // OFF · COFF(꼭짓점 색) · 면 뒤에 붙은 면 색
    const L0 = t.replace(/#.*$/gm, "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const lineWise = () => {
      const h = L0[0].split(/\s+/), kw = /^[A-Z]*OFF$/.test(h[0]) ? h.shift() : "", hasN = /N/.test(kw.replace(/OFF$/, "")), cnt = h.length >= 2 ? h : L0[1].split(/\s+/), nv = +cnt[0], nf = +cnt[1];
      if (!(nv > 0 && nf > 0)) return null;
      let li = h.length >= 2 ? 1 : 2; const pos = [], vcol = [], idx = [], keys = [], fcs = []; let anyV = false, anyF = false, big = false;
      for (let i = 0; i < nv; i++) { const w = (L0[li++] || "").split(/\s+/).map(Number); if (w.length < 3 || w.slice(0, 3).some((x) => !Number.isFinite(x))) return null; pos.push(w[0], w[1], w[2]);
        const c = w.slice(hasN ? 6 : 3, (hasN ? 6 : 3) + 3); if (c.length === 3 && c.every(Number.isFinite)) { vcol.push(c); anyV = true; if (c.some((x) => x > 1)) big = true; } else vcol.push(null); }
      for (let i = 0; i < nf; i++) { const w = (L0[li++] || "").split(/\s+/).map(Number), k = w[0]; if (!(k >= 3) || w.length < k + 1) return null;
        const f = w.slice(1, k + 1), c = w.slice(k + 1, k + 4), fc = c.length === 3 && c.every(Number.isFinite) ? c : null; if (fc) { anyF = true; if (fc.some((x) => x > 1)) big = true; }
        for (let j = 1; j + 1 < k; j++) { idx.push(f[0], f[j], f[j + 1]); fcs.push(fc); } }
      const sc = big ? 255 : 1, b8 = (c) => c.map((x) => Math.round(Math.max(0, Math.min(1, x / sc)) * 255));
      if (anyV) { const cc = new Uint8Array(idx.length * 3); for (let k = 0; k < idx.length; k++) { const fc = fcs[(k / 3) | 0], c = fc || vcol[idx[k]]; cc.set(c ? b8(c) : GREY, k * 3); } return byColor("", mesh(pos, idx), null, cc); }
      if (anyF) { for (const fc of fcs) keys.push(fc ? rgbKey(...b8(fc).map((x) => x / 255)) : null); return byColor("", mesh(pos, idx), keys); }
      return [part("", mesh(pos, idx))];
    };
    try { const r = L0.length > 1 && lineWise(); if (r) return r; } catch (e) {}
    const w = t.replace(/#.*$/gm, "").trim().split(/\s+/); let p = 0; // 줄 구분이 이상한 파일: 예전처럼 낱말 순서로만 읽는다
    if (/^C?N?OFF$/.test(w[0])) p++;
    const nv = +w[p++], nf = +w[p++]; p++;
    const pos = [], idx = [];
    for (let i = 0; i < nv; i++) { pos.push(+w[p], +w[p + 1], +w[p + 2]); p += 3; }
    for (let i = 0; i < nf; i++) { const k = +w[p++], f = []; for (let j = 0; j < k; j++) f.push(+w[p++]); for (let j = 1; j + 1 < k; j++) idx.push(f[0], f[j], f[j + 1]); }
    return [part("", mesh(pos, idx))];
  }
  async function readPLY(buf, ctx) {
    const u8 = new Uint8Array(buf), head = new TextDecoder().decode(u8.subarray(0, Math.min(u8.length, 8192))), end = head.indexOf("end_header");
    if (!head.startsWith("ply") || end < 0) throw new Error("PLY");
    const lines = head.slice(0, end).split(/\r?\n/), els = []; let fmt = "ascii", texFile = "";
    for (const l of lines) {
      const s = l.trim().split(/\s+/);
      if (s[0] === "format") fmt = s[1];
      else if (s[0] === "comment" && /^texturefile$/i.test(s[1] || "")) texFile = s.slice(2).join(" ");
      else if (s[0] === "element") els.push({ name: s[1], n: +s[2], props: [] });
      else if (s[0] === "property") els[els.length - 1].props.push(s[1] === "list" ? { name: s[4], list: true, ct: s[2], it: s[3] } : { name: s[2], t: s[1] });
    }
    let off = head.indexOf("\n", end) + 1;
    const pos = [], idx = [], vcol = [], vb = [], vuv = [], keys = [], fb = [], fuv = [], cmax = (t) => (/float|double/.test(t) ? 1 : /short/.test(t) ? 65535 : 255);
    const ct = els.flatMap((e) => e.props).find((pr) => pr.name === "red")?.t || "uchar", colKey = (r) => qKey(r.red / cmax(ct), r.green / cmax(ct), r.blue / cmax(ct));
    const b8 = (r) => [r.red, r.green, r.blue].map((x) => Math.round(Math.max(0, Math.min(1, x / cmax(ct))) * 255));
    let anyV = false;
    const row1 = (e, row) => {
      if (e.name === "vertex") { pos.push(row.x, row.y, row.z); const has = row.red != null; vcol.push(has ? colKey(row) : null); vb.push(has ? b8(row) : null); if (has) anyV = true;
        const u = row.s ?? row.u ?? row.texture_u, v = row.t ?? row.v ?? row.texture_v; vuv.push(u != null ? [u, v || 0] : null); }
      else if (e.name === "face") { const f = row.vertex_indices || row.vertex_index || [], fk = row.red != null ? colKey(row) : null, fc = row.red != null ? b8(row) : null, tc = row.texcoord;
        for (let j = 1; j + 1 < f.length; j++) { idx.push(f[0], f[j], f[j + 1]); keys.push(fk || vcol[f[0]] || null); fb.push(fc);
          fuv.push(tc && tc.length >= f.length * 2 ? [tc[0], tc[1], tc[j * 2], tc[j * 2 + 1], tc[j * 2 + 2], tc[j * 2 + 3]] : null); } }
    };
    if (fmt === "ascii") {
      const w = new TextDecoder().decode(u8.subarray(off)).trim().split(/\s+/); let p = 0;
      for (const e of els) for (let i = 0; i < e.n; i++) {
        const row = {};
        for (const pr of e.props) { if (pr.list) { const k = +w[p++]; row[pr.name] = w.slice(p, p + k).map(Number); p += k; } else row[pr.name] = +w[p++]; }
        row1(e, row);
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
        row1(e, row);
      }
    }
    if (!idx.length) throw new Error(EN ? `this PLY holds ${(pos.length / 3).toLocaleString("en-US")} scan points and no surfaces (a point cloud). Printing needs surfaces between the points. Send it to us and we will tell you whether it can become a printable model.` : `점만 ${(pos.length / 3).toLocaleString("ko-KR")}개 들어 있고 면이 없는 스캔 파일(점 데이터)입니다. 뽑으려면 점 사이를 면으로 이어야 해요. 보내 주시면 뽑을 수 있는 모델로 만들 수 있는지 봐 드립니다.`);
    const nt = idx.length / 3;
    let cc = null; // 꼭짓점 색(스캔 · 풀컬러): 면 색이 있는 면은 면 색, 나머지는 꼭짓점마다 그 색
    if (anyV) { cc = new Uint8Array(nt * 9); for (let k = 0; k < idx.length; k++) cc.set(fb[(k / 3) | 0] || vb[idx[k]] || GREY, k * 3); }
    let tx = null, uv = null; // 겉면 그림: 머리의 'comment TextureFile 이름' + 꼭짓점(s, t) 또는 면(texcoord) 좌표
    if (texFile && (fuv.some(Boolean) || vuv.some(Boolean))) { const img = await ctx.tex(texFile);
      if (img) { const h = texHandle(img, texFile); tx = new Array(nt).fill(null); uv = new Float32Array(nt * 6);
        for (let t = 0; t < nt; t++) { const fu = fuv[t]; let ok = true;
          for (let v = 0; v < 3; v++) { const q = fu ? [fu[v * 2], fu[v * 2 + 1]] : vuv[idx[t * 3 + v]]; if (!q) { ok = false; break; } uv[t * 6 + v * 2] = q[0]; uv[t * 6 + v * 2 + 1] = 1 - q[1]; }
          if (ok) tx[t] = h; } } }
    return build("", pos, idx, keys, cc, tx, uv);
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
    let unit = 1; const texP = {};
    for (const n of names) { // 프로젝트 3MF는 물체를 다른 .model 파일에 나눠 두기도 한다
      const doc = xmlDoc(new TextDecoder().decode(await files[n])), mats = {}, tgs = {};
      for (const g of doc.getElementsByTagName("*")) {
        const t = g.localName;
        if (t === "basematerials") mats[g.getAttribute("id")] = [...g.children].map((b) => b.getAttribute("displaycolor"));
        else if (t === "colorgroup") mats[g.getAttribute("id")] = [...g.children].map((b) => b.getAttribute("color"));
        else if (t === "texture2d") texP[n + "#" + g.getAttribute("id")] = g.getAttribute("path") || "";
        else if (t === "texture2dgroup") { const uv = []; for (const c of g.children) if (c.localName === "tex2coord") uv.push(+c.getAttribute("u") || 0, +c.getAttribute("v") || 0); tgs[g.getAttribute("id")] = { tex: n + "#" + g.getAttribute("texid"), uv }; }
      }
      const mc = (pid, pi) => { const h = (mats[pid] || [])[+(pi || 0)]; return h && /^#[0-9a-f]{6}/i.test(h) ? h.toUpperCase() : null; };
      if (n === main) unit = { micron: 0.001, millimeter: 1, centimeter: 10, inch: 25.4, foot: 304.8, meter: 1000 }[doc.documentElement.getAttribute("unit") || "millimeter"] || 1;
      for (const o of doc.getElementsByTagName("object")) {
        const id = o.getAttribute("id"), key = (n === main ? "" : "/" + n.replace(/^\//, "")) + "#" + id, m = o.getElementsByTagName("mesh")[0], rec = { id, main: n === main, name: o.getAttribute("name") || "", comps: [] };
        const opid = o.getAttribute("pid"), opi = o.getAttribute("pindex");
        if (m) {
          const pos = [], idx = [], keys = [], cs = [], txs = []; let anyC = false, anyT = false;
          for (const v of m.getElementsByTagName("vertex")) pos.push(+v.getAttribute("x"), +v.getAttribute("y"), +v.getAttribute("z"));
          for (const tr of m.getElementsByTagName("triangle")) {
            idx.push(+tr.getAttribute("v1"), +tr.getAttribute("v2"), +tr.getAttribute("v3"));
            const tp = tr.getAttribute("pid") ?? opid, paint = paintN(tr.getAttribute("paint_color") || tr.getAttribute("slic3rpe:mmu_segmentation")), p1 = tr.getAttribute("p1") ?? opi, p2 = tr.getAttribute("p2"), p3 = tr.getAttribute("p3");
            if (!paint && tp != null && tgs[tp]) { // 겉면 그림: 꼭짓점마다 그림 좌표
              const G = tgs[tp], a = +(p1 ?? 0), b = +(p2 ?? p1 ?? 0), c = +(p3 ?? p1 ?? 0);
              txs.push([G.tex, G.uv[a * 2] || 0, G.uv[a * 2 + 1] || 0, G.uv[b * 2] || 0, G.uv[b * 2 + 1] || 0, G.uv[c * 2] || 0, G.uv[c * 2 + 1] || 0]); keys.push(null); cs.push(null); anyT = true; continue;
            }
            const k = paint ? { f: paint } : tp != null ? mc(tp, p1) : null; keys.push(k); txs.push(null);
            if (!paint && tp != null && p2 != null) { const k2 = mc(tp, p2), k3 = mc(tp, p3 ?? p1); if (k2 !== k || k3 !== k) { cs.push([k, k2, k3]); anyC = true; } else cs.push(null); } else cs.push(null); // 꼭짓점마다 다른 색(그러데이션)
          }
          rec.mesh = { pos, idx, keys, cs: anyC ? cs : null, txs: anyT ? txs : null };
        }
        for (const c of o.getElementsByTagName("component")) { const path = c.getAttribute("p:path") || c.getAttributeNS("*", "path") || ""; rec.comps.push({ id: c.getAttribute("objectid"), key: (path ? "/" + path.replace(/^\//, "") : n === main ? "" : "/" + n.replace(/^\//, "")) + "#" + c.getAttribute("objectid"), m: tf3(c.getAttribute("transform")) }); }
        objs[key] = rec;
      }
    }
    // ex = 위에서 물려받은 필라멘트 번호. cur = 지금 모으는 물체의 꼭짓점 색 · 그림 좌표
    let cur = { cs: [], txs: [] };
    const inst = (key, M, pos, idx, keys, ex, depth = 0) => {
      const o = objs[key]; if (!o || depth > 16) return;
      const myEx = (depth === 0 ? extr["o" + o.id] : extr["p" + o.id]) || ex;
      if (o.mesh) { const base = pos.length / 3, P = o.mesh.pos; for (let i = 0; i < P.length; i += 3) { const x = P[i], y = P[i + 1], z = P[i + 2]; pos.push((x * M[0] + y * M[3] + z * M[6] + M[9]) * unit, (x * M[1] + y * M[4] + z * M[7] + M[10]) * unit, (x * M[2] + y * M[5] + z * M[8] + M[11]) * unit); } for (const v of o.mesh.idx) idx.push(v + base);
        for (const k of o.mesh.keys) keys.push(k && k.f ? filKey(k.f) : k || (fil.length ? filKey(myEx || 1) : null));
        for (let t = 0; t < o.mesh.keys.length; t++) { cur.cs.push(o.mesh.cs ? o.mesh.cs[t] : null); cur.txs.push(o.mesh.txs ? o.mesh.txs[t] : null); } }
      for (const c of o.comps) inst(c.key, T3(c.m, M), pos, idx, keys, myEx, depth + 1);
    };
    const doc = xmlDoc(new TextDecoder().decode(await files[main])), items = [...doc.getElementsByTagName("item")];
    const list = items.length ? items.map((it) => ["#" + it.getAttribute("objectid"), tf3(it.getAttribute("transform"))]) : Object.keys(objs).filter((k) => k.startsWith("#")).map((k) => [k, I3]);
    const out = [], timg = new Map();
    const texOf = (k) => { if (!timg.has(k)) { const path = String(texP[k] || "").replace(/^\//, "").toLowerCase(), z = Object.keys(files).find((f) => f.replace(/^\//, "").toLowerCase() === path);
      timg.set(k, z ? files[z].then((u8) => toImg(new Blob([u8]), path)).then((im) => (im ? texHandle(im, path.split("/").pop()) : null)) : Promise.resolve(null)); } return timg.get(k); };
    for (const [key, M] of list) { const pos = [], idx = [], keys = []; cur = { cs: [], txs: [] }; inst(key, M, pos, idx, keys, 0); if (!idx.length) continue;
      const nt = idx.length / 3; let cc = null, tx = null, uv = null;
      if (cur.cs.some(Boolean)) { cc = new Uint8Array(nt * 9); for (let t = 0; t < nt; t++) { const c = cur.cs[t]; for (let v = 0; v < 3; v++) cc.set(KEYB(c ? c[v] : keys[t]), t * 9 + v * 3); } }
      if (cur.txs.some(Boolean)) { tx = new Array(nt).fill(null); uv = new Float32Array(nt * 6);
        for (let t = 0; t < nt; t++) { const q = cur.txs[t]; if (!q) continue; tx[t] = await texOf(q[0]); for (let v = 0; v < 3; v++) { uv[t * 6 + v * 2] = q[1 + v * 2]; uv[t * 6 + v * 2 + 1] = 1 - q[2 + v * 2]; } } }
      out.push(...build(objs[key]?.name || extr["n" + key.slice(1)] || (EN ? "Object " : "물체 ") + key.slice(1), pos, idx, keys, cc, tx, uv)); }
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
      const pos = [], idx = [], keys = [], tk = [], vk2 = [], oc = ck(o); let anyV = false;
      for (const m of o.getElementsByTagName("mesh")) {
        const base = pos.length / 3;
        for (const c of m.getElementsByTagName("coordinates")) { pos.push(+c.getElementsByTagName("x")[0].textContent * unit, +c.getElementsByTagName("y")[0].textContent * unit, +c.getElementsByTagName("z")[0].textContent * unit);
          const vc = c.parentElement && c.parentElement.localName === "vertex" ? ck(c.parentElement) : null; vk2.push(vc); if (vc) anyV = true; } // 꼭짓점 색
        for (const vol of m.getElementsByTagName("volume")) { const vk = ck(vol) || matC[vol.getAttribute("materialid")] || oc;
          for (const t of vol.getElementsByTagName("triangle")) { idx.push(base + +t.getElementsByTagName("v1")[0].textContent, base + +t.getElementsByTagName("v2")[0].textContent, base + +t.getElementsByTagName("v3")[0].textContent); const tc = ck(t); keys.push(tc || vk); tk.push(tc ? tc : null); } }
      }
      let cc = null; // 색 우선순위: 삼각형 색 > 꼭짓점 색 > 볼륨 · 재질 · 물체 색
      if (anyV) { cc = new Uint8Array(idx.length * 3); for (let k = 0; k < idx.length; k++) { const t = (k / 3) | 0; cc.set(KEYB(tk[t] || vk2[idx[k]] || keys[t]), k * 3); } }
      const nm = [...o.getElementsByTagName("metadata")].find((x) => x.getAttribute("type") === "name");
      if (idx.length) out.push(...byColor(nm ? nm.textContent : (EN ? "Object " : "물체 ") + (o.getAttribute("id") || out.length + 1), mesh(pos, idx), keys, cc));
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
  async function readGLTF(buf, isGlb, ctx) {
    let json, bin = null;
    if (isGlb) {
      const dv = new DataView(buf); let p = 12;
      while (p < buf.byteLength) { const len = dv.getUint32(p, true), type = dv.getUint32(p + 4, true); if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, p + 8, len))); else if (type === 0x004e4942) bin = new Uint8Array(buf, p + 8, len); p += 8 + len; }
    } else json = JSON.parse(new TextDecoder().decode(buf));
    if ((json.extensionsRequired || []).some((e) => /draco|meshopt/i.test(e))) throw new Error(EN ? "This GLB is compressed (Draco / meshopt), which the browser viewer cannot open yet. Export it without mesh compression, or send it to us." : "압축된 GLB(Draco · meshopt)라 아직 브라우저에서 열 수 없습니다. 압축 없이 다시 내보내거나 파일을 보내 주세요.");
    const buffers = await Promise.all((json.buffers || []).map(async (b) => {
      if (!b.uri) return bin;
      if (b.uri.startsWith("data:")) return new Uint8Array(await (await fetch(b.uri)).arrayBuffer());
      const f = ctx && ctx.find(b.uri); if (f) return new Uint8Array(await f.arrayBuffer()); // 함께 고른 .bin
      throw new Error(EN ? `This glTF uses a separate file (${b.uri}). Choose it together with the .gltf, or upload a .zip or the .glb version.` : `glTF 가 별도 파일(${b.uri})을 씁니다. .gltf 와 함께 고르거나 ZIP으로 묶어 올려 주세요(.glb 도 됩니다).`);
    }));
    const acc = (i) => {
      const a = json.accessors[i], comps = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
      if (a.bufferView == null) return new Array(a.count * comps).fill(0);
      const v = json.bufferViews[a.bufferView], b = buffers[v.buffer];
      const C = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType];
      const stride = v.byteStride || comps * C.BYTES_PER_ELEMENT, base = b.byteOffset + (v.byteOffset || 0) + (a.byteOffset || 0), out = new Array(a.count * comps), dv = new DataView(b.buffer);
      const g = { 5120: "getInt8", 5121: "getUint8", 5122: "getInt16", 5123: "getUint16", 5125: "getUint32", 5126: "getFloat32" }[a.componentType];
      for (let i2 = 0; i2 < a.count; i2++) for (let k = 0; k < comps; k++) out[i2 * comps + k] = dv[g](base + i2 * stride + k * C.BYTES_PER_ELEMENT, true);
      return out;
    };
    const norm = (i) => ({ 5121: 255, 5123: 65535, 5120: 127, 5122: 32767 }[json.accessors[i].componentType] || 1); // 정수로 담은 색 · 좌표는 0~1 로
    const imgs = new Map(); // 그림 번호 → 그림 손잡이 (파일 안 · data: 주소 · 함께 고른 그림 파일)
    const texOf = (ti, tint, a) => {
      const tx = json.textures?.[ti]; if (!tx) return Promise.resolve(null);
      const si = tx.source ?? tx.extensions?.EXT_texture_webp?.source ?? tx.extensions?.KHR_texture_basisu?.source, im = json.images?.[si]; if (!im) return Promise.resolve(null);
      const key = si + "|" + (tint || []).join(",") + "|" + a;
      if (!imgs.has(key)) imgs.set(key, (async () => {
        let img = null, nm = im.name || im.uri || "texture";
        if (im.bufferView != null) { const v = json.bufferViews[im.bufferView], b = buffers[v.buffer]; img = await toImg(new Blob([b.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength)], { type: im.mimeType || "" }), nm); }
        else if (im.uri && im.uri.startsWith("data:")) img = await toImg(await (await fetch(im.uri)).blob(), nm);
        else if (im.uri) img = await ctx.tex(im.uri);
        return img ? texHandle(img, String(nm).split("/").pop(), tint, a) : null;
      })());
      return imgs.get(key);
    };
    const out = [], S = 1000;
    const visit = async (ni, parent) => {
      const n = json.nodes[ni], m = mul(parent, trs(n));
      // 면 방향: glTF 도 우리도 바깥에서 볼 때 반시계 방향이고 축 바꾸기는 돌리기일 뿐이라 순서를 그대로 둔다. 거울처럼 뒤집는 변환(행렬식 음수)일 때만 바꾼다
      const mir = m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]) < 0, o1 = mir ? 2 : 1, o2 = mir ? 1 : 2;
      if (n.mesh != null) {
        const pos = [], idx = [], keys = [], txs = []; let ccs = null, uvs = null; // 색 · 그림 좌표는 처음 필요할 때 만든다 (그 앞 삼각형은 채워 넣음)
        for (const pr of json.meshes[n.mesh].primitives) {
          if ((pr.mode ?? 4) !== 4 || pr.attributes.POSITION == null) continue;
          const mat = pr.material != null ? json.materials?.[pr.material] : null, pbr = mat?.pbrMetallicRoughness, sg = mat?.extensions?.KHR_materials_pbrSpecularGlossiness;
          const f = pbr?.baseColorFactor || sg?.diffuseFactor, mk = f && f.length >= 3 ? rgbKey(...f.slice(0, 3).map(lin2s), f[3] ?? 1) : null;
          const fl = f && f.length >= 3 ? f.slice(0, 3) : [1, 1, 1];
          const vc = pr.attributes.COLOR_0 != null ? acc(pr.attributes.COLOR_0) : null, vn = vc ? json.accessors[pr.attributes.COLOR_0].type === "VEC4" ? 4 : 3 : 0;
          const vcMax = vc ? norm(pr.attributes.COLOR_0) : 1;
          const bt = pbr?.baseColorTexture || sg?.diffuseTexture, h = bt ? await texOf(bt.index, fl.map(lin2s), f?.[3] ?? 1) : null;
          const tcA = h ? pr.attributes["TEXCOORD_" + (bt.texCoord || 0)] : null, tc = tcA != null ? acc(tcA) : null, tcMax = tc ? norm(tcA) : 1, xf = bt?.extensions?.KHR_texture_transform;
          const p = acc(pr.attributes.POSITION), base = pos.length / 3;
          for (let i = 0; i < p.length; i += 3) { const x = p[i], y = p[i + 1], z = p[i + 2]; pos.push((m[0] * x + m[4] * y + m[8] * z + m[12]) * S, -(m[2] * x + m[6] * y + m[10] * z + m[14]) * S, (m[1] * x + m[5] * y + m[9] * z + m[13]) * S); }
          const ix = pr.indices != null ? acc(pr.indices) : [...Array(p.length / 3).keys()];
          const uvAt = (j) => { let u = tc[j * 2] / tcMax, v = tc[j * 2 + 1] / tcMax; if (xf) { const sc = xf.scale || [1, 1], r = xf.rotation || 0, o = xf.offset || [0, 0], c = Math.cos(r), s2 = Math.sin(r); u *= sc[0]; v *= sc[1]; [u, v] = [c * u + s2 * v + o[0], -s2 * u + c * v + o[1]]; } return [u, v]; };
          if (vc && !ccs) { ccs = []; for (const k of keys) { const b = KEYB(k); ccs.push(...b, ...b, ...b); } }
          if (h && tc && !uvs) uvs = new Array(keys.length * 6).fill(0);
          const tb = KEYB(mk);
          for (let i = 0; i < ix.length; i += 3) { idx.push(base + ix[i], base + ix[i + o1], base + ix[i + o2]); const v = ix[i] * vn;
            keys.push(vc && (!mk || mk === "#ffffff") ? qKey(lin2s(vc[v] / vcMax), lin2s(vc[v + 1] / vcMax), lin2s(vc[v + 2] / vcMax)) : mk);
            for (const j of [ix[i], ix[i + o1], ix[i + o2]]) { // 꼭짓점 색 = COLOR_0 × 기본 색 (선형 값으로 곱한 뒤 화면 값으로)
              if (vc) for (let k = 0; k < 3; k++) ccs.push(Math.round(Math.max(0, Math.min(1, lin2s((vc[j * vn + k] / vcMax) * (h ? 1 : fl[k])))) * 255)); else if (ccs) ccs.push(tb[0], tb[1], tb[2]);
              if (uvs) { if (h && tc) { const q = uvAt(j); uvs.push(q[0], q[1]); } else uvs.push(0, 0); } }
            txs.push(h && tc ? h : null); }
        }
        if (idx.length) out.push(...build(n.name || json.meshes[n.mesh].name || (EN ? "Mesh " : "메시 ") + (out.length + 1), pos, idx, keys, ccs ? Uint8Array.from(ccs) : null, uvs ? txs : null, uvs ? Float32Array.from(uvs) : null));
      }
      for (const c of n.children || []) await visit(c, m);
    };
    const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], sc = json.scenes?.[json.scene ?? 0];
    for (const n of sc ? sc.nodes : (json.nodes || []).map((_, i) => i)) await visit(n, I);
    if (!out.length) throw new Error("glTF");
    return out;
  }
  // STEP · IGES · BREP (CAD): 브라우저용 OpenCascade(occt-import-js, 약 7MB)를 처음 열 때 한 번만 받아 면을 삼각형으로 나눈다
  const OCCT = "https://cdn.jsdelivr.net/npm/occt-import-js@0.0.23/dist/";
  let occtP = null;
  // 곡면을 얼마나 잘게 나눌지: [전체 크기 대비 오차, 꺾임 각도(rad)]. 작을수록 매끈하고 파일이 커진다
  const CADQ = { low: [0.004, 0.8], std: [0.0008, 0.4], fine: [0.0003, 0.2], max: [0.0001, 0.1] }; let cadQ = "std", cadFiles = null, cadBox = null;
  function cadPick() {
    const sc = $("[data-scale]"), l = sc && sc.closest("label"); if (cadBox || !l) return;
    cadBox = d.createElement("label"); cadBox.append(EN ? "Curve smoothness (STEP · IGES)" : "곡면 매끈함 (STEP · IGES)");
    const s = d.createElement("select"); s.dataset.cadq = "";
    for (const [v, t] of EN ? [["low", "Light (small file)"], ["std", "Standard (3D printing)"], ["fine", "Fine"], ["max", "Very fine (large file)"]] : [["low", "가볍게 (작은 파일)"], ["std", "기본 (3D프린팅용)"], ["fine", "곱게"], ["max", "아주 곱게 (큰 파일)"]]) s.add(new Option(t, v, v === "std", v === "std"));
    s.addEventListener("change", () => { cadQ = s.value; if (cadFiles) load(cadFiles); });
    cadBox.appendChild(s); l.after(cadBox);
  }
  if (/\/3d-converter\/(step|iges)-/.test(location.pathname)) cadPick();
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
    const r = o[fn](new Uint8Array(buf), { linearUnit: "millimeter", linearDeflectionType: "bounding_box_ratio", linearDeflection: CADQ[cadQ][0], angularDeflection: CADQ[cadQ][1] });
    if (!r || !r.success || !r.meshes || !r.meshes.length) throw new Error(EN ? "No solid shape found in this CAD file." : "이 CAD 파일에서 형상을 찾지 못했습니다.");
    // CAD 는 면마다 꼭짓점을 따로 주므로, 같은 자리의 꼭짓점을 이어 닫힌 형상으로 만든다
    return r.meshes.flatMap((m, i) => { const P = m.attributes.position.array, I = m.index.array, flat = new Float32Array(I.length * 3);
      for (let k = 0; k < I.length; k++) { flat[k * 3] = P[I[k] * 3]; flat[k * 3 + 1] = P[I[k] * 3 + 1]; flat[k * 3 + 2] = P[I[k] * 3 + 2]; }
      // 색: 면(brep_faces)마다 정한 색 > 바디 색
      const nt = I.length / 3, srgb = (c) => rgbKey(...[...c].slice(0, 3).map((v) => (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055))), body = m.color ? srgb(m.color) : null, keys = new Array(nt).fill(body);
      for (const bf of m.brep_faces || []) if (bf.color) { const k = srgb(bf.color); for (let t = bf.first; t <= bf.last && t < nt; t++) keys[t] = k; }
      return byColor(m.name || (EN ? "Body " : "바디 ") + (i + 1), weld(flat), keys); });
  }
  // ── VRML(.wrl, 풀컬러 3D 프린터가 많이 쓰는 형식) · X3D: 같은 노드 구조로 읽는다 ─────────────
  // 노드 = { t: 종류, f: { 칸 이름: 값 }, k: [VRML 1.0 식 자식들] }. 값은 숫자 · 낱말 · {s: 글자} · 노드의 배열, 또는 노드 하나
  function vrmlTok(t) {
    const out = [], re = /"((?:[^"\\]|\\.)*)"|#[^\n\r]*|([{}[\]])|([^\s,{}[\]"#]+)/g; let m;
    while ((m = re.exec(t))) { if (m[1] !== undefined) out.push({ s: m[1].replace(/\\(.)/g, "$1") }); else if (m[2]) out.push(m[2]); else if (m[3]) { const x = m[3], n = /^[-+.\d]/.test(x) ? Number(x) : NaN; out.push(Number.isNaN(n) ? x : n); } }
    return out;
  }
  function vrmlParse(tk) {
    let i = 0; const defs = {}, roots = [];
    const isNode = (j) => { const x = tk[j]; return typeof x === "string" && x !== "}" && x !== "]" && x !== "{" && x !== "[" && (x === "DEF" || x === "USE" || x === "NULL" || tk[j + 1] === "{"); };
    const skip = () => { const o = tk[i], c = o === "[" ? "]" : "}"; let dp = 0; do { if (tk[i] === o) dp++; else if (tk[i] === c) dp--; i++; } while (dp > 0 && i < tk.length); };
    const proto = () => { i += 2; if (tk[i] === "[") skip(); if (tk[i] === "{") skip(); else if (tk[i] === "[") skip(); else i++; };
    const node = () => {
      let w = tk[i++];
      if (w === "USE") return defs[tk[i++]] || null;
      if (w === "NULL") return null;
      let def = null; if (w === "DEF") { def = tk[i++]; w = tk[i++]; }
      const n = { t: String(w), f: {}, k: [] }; if (def != null) { defs[def] = n; n.name = String(def); }
      if (tk[i] !== "{") return n; i++;
      while (i < tk.length && tk[i] !== "}") {
        const x = tk[i];
        if (x === "ROUTE") { i += 4; continue; }
        if (x === "PROTO" || x === "EXTERNPROTO") { proto(); continue; }
        if (typeof x !== "string" || x === "{" || x === "[" || x === "]") { if (x === "{" || x === "[") skip(); else i++; continue; }
        if (isNode(i)) { const c = node(); if (c) n.k.push(c); continue; } // VRML 1.0: 노드 안에 바로 자식 노드
        i++; n.f[x] = value();
      }
      i++; return n;
    };
    const value = () => {
      const x = tk[i];
      if (x === "[") { i++; const a = []; while (i < tk.length && tk[i] !== "]") { if (isNode(i)) { const c = node(); if (c) a.push(c); } else if (tk[i] === "{" || tk[i] === "[") skip(); else a.push(tk[i++]); } i++; return a; }
      if (isNode(i)) return node();
      if (typeof x === "string" && /^[A-Z_]+$/.test(x) && x !== "DEF" && x !== "USE") { i++; return [x]; } // 1.0 의 열거값 (PER_VERTEX 등) · TRUE/FALSE
      const a = []; while (i < tk.length && (typeof tk[i] === "number" || (tk[i] && tk[i].s !== undefined))) a.push(tk[i++]); return a;
    };
    while (i < tk.length) { const x = tk[i]; if (x === "ROUTE") i += 4; else if (x === "PROTO" || x === "EXTERNPROTO") proto(); else if (isNode(i)) { const c = node(); if (c) roots.push(c); } else i++; }
    return roots;
  }
  const CFLD = { Coordinate: "coord", CoordinateDouble: "coord", Color: "color", ColorRGBA: "color", TextureCoordinate: "texCoord", MultiTextureCoordinate: "texCoord", Normal: "normal", Appearance: "appearance", Material: "material", TwoSidedMaterial: "material",
    ImageTexture: "texture", PixelTexture: "texture", MultiTexture: "texture", TextureTransform: "textureTransform", IndexedFaceSet: "geometry", IndexedTriangleSet: "geometry", TriangleSet: "geometry", IndexedTriangleFanSet: "geometry", IndexedTriangleStripSet: "geometry" };
  function x3dNode(el, defs) {
    const use = el.getAttribute("USE"); if (use) return defs[use] || null;
    const n = { t: el.localName, f: {}, k: [] }, def = el.getAttribute("DEF"); if (def) { defs[def] = n; n.name = def; }
    for (const a of el.attributes) if (!/^(DEF|USE|containerField|xmlns.*|class|id)$/.test(a.name)) n.f[a.name] = /^(url|string)$/.test(a.name) && !/"/.test(a.value) ? [{ s: a.value.trim() }] : vrmlTok(a.value).map((x) => (x === "true" ? "TRUE" : x === "false" ? "FALSE" : x));
    for (const c of el.children) { const cn = x3dNode(c, defs); if (!cn) continue; const fld = c.getAttribute("containerField") || CFLD[cn.t] || "children"; if (fld === "children" || fld === "choice" || fld === "level" || fld === "texture" && n.t === "MultiTexture") (n.f[fld] = Array.isArray(n.f[fld]) ? n.f[fld] : []).push(cn); else n.f[fld] = cn; }
    return n;
  }
  const vNums = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === "number") : []);
  const vNode = (v) => (Array.isArray(v) ? v.find((x) => x && x.t) || null : v && v.t ? v : null);
  const vBool = (v, dflt) => { const x = Array.isArray(v) ? v[0] : v; return x === undefined ? dflt : x === "TRUE" || x === true; };
  const vStrs = (v) => (Array.isArray(v) ? v : [v]).map((x) => (x && x.s !== undefined ? x.s : typeof x === "string" ? x : "")).filter(Boolean);
  const M4 = { t: (x, y, z) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1], s: (x, y, z) => [x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1],
    r: (x, y, z, a) => { const l = Math.hypot(x, y, z) || 1; x /= l; y /= l; z /= l; const c = Math.cos(a), s = Math.sin(a), t = 1 - c; return [t * x * x + c, t * x * y + s * z, t * x * z - s * y, 0, t * x * y - s * z, t * y * y + c, t * y * z + s * x, 0, t * x * z + s * y, t * y * z - s * x, t * z * z + c, 0, 0, 0, 0, 1]; } };
  const xfP = (m, P, S = 1, zUp) => { const o = new Array(P.length); for (let i = 0; i + 2 < P.length; i += 3) { const x = P[i], y = P[i + 1], z = P[i + 2], X = (m[0] * x + m[4] * y + m[8] * z + m[12]) * S, Y = (m[1] * x + m[5] * y + m[9] * z + m[13]) * S, Z = (m[2] * x + m[6] * y + m[10] * z + m[14]) * S;
    if (zUp) { o[i] = X; o[i + 1] = -Z; o[i + 2] = Y; } else { o[i] = X; o[i + 1] = Y; o[i + 2] = Z; } } return o; };
  async function pixTex(n) { // PixelTexture: image 가로 세로 채널 + 점마다 0xRRGGBB
    const a = vNums(n.f.image), w = a[0], h = a[1], c = a[2]; if (!(w > 0 && h > 0 && c > 0) || a.length < 3 + w * h) return null;
    const im = new ImageData(w, h); for (let k = 0; k < w * h; k++) { const v = a[3 + k], y = h - 1 - Math.floor(k / w), d2 = (y * w + (k % w)) * 4;
      const [r, g, b, al] = c === 1 ? [v, v, v, 255] : c === 2 ? [v >> 8 & 255, v >> 8 & 255, v >> 8 & 255, v & 255] : c === 3 ? [v >> 16 & 255, v >> 8 & 255, v & 255, 255] : [v >>> 24 & 255, v >> 16 & 255, v >> 8 & 255, v & 255];
      im.data[d2] = r; im.data[d2 + 1] = g; im.data[d2 + 2] = b; im.data[d2 + 3] = al; }
    return createImageBitmap(im);
  }
  // 모양(Shape) 하나 → { name, pos, idx, keys, cc, tx, uv }
  async function vrmlShape(shape, M, ctx, name) {
    const app = vNode(shape.f.appearance), mat = vNode(app?.f.material), g = vNode(shape.f.geometry); if (!g) return null;
    let texN = vNode(app?.f.texture); if (texN && texN.t === "MultiTexture") texN = vNode(texN.f.texture);
    const dc = vNums(mat?.f.diffuseColor), tr = vNums(mat?.f.transparency)[0] || 0, dk = rgbKey(...(dc.length >= 3 ? dc.slice(0, 3) : [0.8, 0.8, 0.8]), Math.max(0.15, 1 - tr));
    let h = null;
    if (texN) { let img = null; if (texN.t === "PixelTexture") img = await pixTex(texN).catch(() => null); else for (const u of vStrs(texN.f.url)) { img = await ctx.tex(u); if (img) break; } if (img) h = texHandle(img, vStrs(texN.f.url)[0] || "texture", null, Math.max(0.15, 1 - tr)); }
    const cN = vNode(g.f.coord), P = xfP(M, vNums(cN?.f.point)), colN = vNode(g.f.color), col = vNums(colN?.f.color), cw = colN && colN.t === "ColorRGBA" ? 4 : 3;
    let tcN = vNode(g.f.texCoord); if (tcN && tcN.t === "MultiTextureCoordinate") tcN = vNode(tcN.f.texCoord); const tcp = vNums(tcN?.f.point);
    const ccw = vBool(g.f.ccw, true), cpv = vBool(g.f.colorPerVertex, true), idx = [], keys = [], cc = [], uv = [], tri = []; // tri: 삼각형마다 [꼭짓점 자리 3개]
    const ci = vNums(g.f.coordIndex), coI = vNums(g.f.colorIndex), tci = vNums(g.f.texCoordIndex);
    const corner = []; // 꼭짓점 자리 k → [점 번호, 색 번호, 그림 좌표 번호]
    const add = (a, b, c, fi) => { const q = ccw ? [a, b, c] : [a, c, b]; for (const k of q) idx.push(k[0]);
      keys.push(col.length ? null : dk);
      for (const k of q) { const cid = cpv ? k[1] : fi; cc.push(...(col.length && cid >= 0 && cid * cw + 2 < col.length ? [col[cid * cw], col[cid * cw + 1], col[cid * cw + 2]].map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255)) : KEYB(dk)));
        const t2 = k[2]; uv.push(tcp[t2 * 2] || 0, 1 - (tcp[t2 * 2 + 1] || 0)); } };
    if (g.t === "IndexedFaceSet") {
      let f = [], fi = 0;
      for (let k = 0; k <= ci.length; k++) { const v = ci[k];
        if (v === undefined || v < 0) { for (let j = 1; j + 1 < f.length; j++) add(f[0], f[j], f[j + 1], cpv ? 0 : coI.length ? coI[fi] : fi); f = []; fi++; continue; }
        f.push([v, cpv ? (coI.length ? coI[k] : v) : fi, tci.length ? tci[k] : v]); }
    } else if (g.t === "IndexedTriangleSet" || g.t === "TriangleSet") {
      const ix = g.t === "TriangleSet" ? [...Array(P.length / 3).keys()] : vNums(g.f.index);
      for (let k = 0; k + 2 < ix.length; k += 3) add(...[0, 1, 2].map((j) => [ix[k + j], cpv ? ix[k + j] : k / 3, ix[k + j]]), k / 3);
    } else return null;
    if (!idx.length) return null;
    const nt = idx.length / 3, useTex = !!(h && tcp.length);
    return { name, pos: P, idx, keys, cc: col.length && !useTex ? Uint8Array.from(cc) : null, tx: useTex ? new Array(nt).fill(h) : null, uv: useTex ? Float32Array.from(uv) : null };
  }
  async function vrmlWalk(n, M, ctx, out) { // VRML 2.0 · X3D 장면을 따라가며 변환을 곱한다
    if (!n || out.length > 5000) return;
    if (n.t === "Shape") { const r = await vrmlShape(n, M, ctx, n.name || ""); if (r) out.push(r); return; }
    if (n.t === "Transform" || n.t === "HAnimJoint" || n.t === "HAnimSegment") {
      const T = vNums(n.f.translation), C = vNums(n.f.center), R = vNums(n.f.rotation), S = vNums(n.f.scale), SO = vNums(n.f.scaleOrientation);
      const c = C.length === 3 ? C : [0, 0, 0], so = SO.length === 4 ? SO : [0, 0, 1, 0];
      M = [M4.t(...(T.length === 3 ? T : [0, 0, 0])), M4.t(...c), M4.r(...(R.length === 4 ? R : [0, 0, 1, 0])), M4.r(...so), M4.s(...(S.length === 3 ? S : [1, 1, 1])), M4.r(so[0], so[1], so[2], -so[3]), M4.t(-c[0], -c[1], -c[2])].reduce((a, b) => mul(a, b), M);
    }
    if (n.t === "Switch") { const w = vNums(n.f.whichChoice)[0] ?? -1, ch = n.f.choice || n.f.children || []; return vrmlWalk((Array.isArray(ch) ? ch : [ch])[w], M, ctx, out); }
    if (n.t === "LOD") { const lv = n.f.level || n.f.children || []; return vrmlWalk((Array.isArray(lv) ? lv : [lv])[0], M, ctx, out); }
    for (const k of ["children", "Scene", "scene"]) { const v = n.f[k]; for (const c of Array.isArray(v) ? v : v ? [v] : []) if (c && c.t) await vrmlWalk(c, M, ctx, out); }
    for (const c of n.k) await vrmlWalk(c, M, ctx, out);
  }
  async function vrml1Walk(nodes, st, ctx, out) { // VRML 1.0: 순서대로 상태(점 · 재질 · 변환)를 바꾸며 그린다
    for (const n of nodes) {
      if (out.length > 5000) return;
      const t = n.t;
      if (t === "Separator" || t === "TransformSeparator") { await vrml1Walk(n.k, t === "Separator" ? { ...st } : { ...st, M: st.M }, ctx, out); if (t === "TransformSeparator") {} continue; }
      if (t === "Group" || t === "WWWAnchor") { await vrml1Walk(n.k, st, ctx, out); continue; }
      if (t === "Switch") { const w = vNums(n.f.whichChild)[0] ?? -1; if (w === -3) await vrml1Walk(n.k, st, ctx, out); else if (w >= 0 && n.k[w]) await vrml1Walk([n.k[w]], st, ctx, out); continue; }
      if (t === "Coordinate3") st.P = vNums(n.f.point);
      else if (t === "Material") { st.dc = vNums(n.f.diffuseColor); st.tr = vNums(n.f.transparency)[0] || 0; }
      else if (t === "MaterialBinding") st.bind = vStrs(n.f.value)[0] || "OVERALL";
      else if (t === "ShapeHints") st.cw = vStrs(n.f.vertexOrdering)[0] === "CLOCKWISE";
      else if (t === "Texture2") { const fn = vStrs(n.f.filename)[0]; st.tex = fn ? await ctx.tex(fn) : null; st.texName = fn; }
      else if (t === "TextureCoordinate2") st.tc = vNums(n.f.point);
      else if (t === "Transform") { const T = vNums(n.f.translation), R = vNums(n.f.rotation), S = vNums(n.f.scaleFactor), C = vNums(n.f.center), c = C.length === 3 ? C : [0, 0, 0];
        st.M = [M4.t(...(T.length === 3 ? T : [0, 0, 0])), M4.t(...c), M4.r(...(R.length === 4 ? R : [0, 0, 1, 0])), M4.s(...(S.length === 3 ? S : [1, 1, 1])), M4.t(-c[0], -c[1], -c[2])].reduce((a, b) => mul(a, b), st.M); }
      else if (t === "Translation") st.M = mul(st.M, M4.t(...(vNums(n.f.translation).concat([0, 0, 0]).slice(0, 3))));
      else if (t === "Rotation") { const R = vNums(n.f.rotation); if (R.length === 4) st.M = mul(st.M, M4.r(...R)); }
      else if (t === "Scale") { const S = vNums(n.f.scaleFactor); if (S.length === 3) st.M = mul(st.M, M4.s(...S)); }
      else if (t === "MatrixTransform") { const m = vNums(n.f.matrix); if (m.length === 16) st.M = mul(st.M, m); }
      else if (t === "IndexedFaceSet" && st.P) {
        const ci = vNums(n.f.coordIndex), mi = vNums(n.f.materialIndex), ti = vNums(n.f.textureCoordIndex), P = xfP(st.M, st.P), dc = st.dc || [], b = st.bind || "OVERALL";
        const cOf = (j) => (dc.length >= j * 3 + 3 ? [dc[j * 3], dc[j * 3 + 1], dc[j * 3 + 2]] : dc.length >= 3 ? dc.slice(0, 3) : [0.8, 0.8, 0.8]).map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255));
        const useTex = !!(st.tex && st.tc && st.tc.length), h = useTex ? texHandle(st.tex, st.texName) : null, idx = [], keys = [], cc = [], uv = [];
        let f = [], fi = 0, vk = 0;
        for (let k = 0; k <= ci.length; k++) { const v = ci[k];
          if (v === undefined || v < 0) { for (let j = 1; j + 1 < f.length; j++) { const q = st.cw ? [f[0], f[j + 1], f[j]] : [f[0], f[j], f[j + 1]];
              for (const c of q) { idx.push(c.v); cc.push(...cOf(c.m)); uv.push(st.tc ? st.tc[c.t * 2] || 0 : 0, 1 - (st.tc ? st.tc[c.t * 2 + 1] || 0 : 0)); } keys.push(null); }
            f = []; fi++; continue; }
          const m = /PER_VERTEX_INDEXED/.test(b) ? (mi[k] ?? 0) : /PER_VERTEX/.test(b) ? vk : /PER_FACE_INDEXED|PER_PART_INDEXED/.test(b) ? (mi[fi] ?? 0) : /PER_FACE|PER_PART/.test(b) ? fi : 0;
          f.push({ v, m, t: ti.length ? ti[k] : v }); vk++; }
        if (idx.length) out.push({ name: "", pos: P, idx, keys, cc: Uint8Array.from(cc), tx: useTex ? new Array(idx.length / 3).fill(h) : null, uv: useTex ? Float32Array.from(uv) : null });
      }
      if (n.k.length && !/Separator|Group|Switch|Anchor/.test(t)) await vrml1Walk(n.k, st, ctx, out);
    }
  }
  // 모양이 많으면(수천 개) 부품 목록이 길어지므로 하나로 묶고, 적으면 모양마다 부품 하나
  function shapesToParts(shapes, fallback) {
    if (!shapes.length) throw new Error(fallback);
    const one = (r, nm) => build(nm, r.pos, r.idx, r.keys, r.cc, r.tx, r.uv);
    if (shapes.length <= 64) return shapes.flatMap((r, i) => one(r, r.name || (shapes.length > 1 ? (EN ? "Shape " : "모양 ") + (i + 1) : "")));
    const pos = [], idx = [], keys = [], anyC = shapes.some((r) => r.cc), anyT = shapes.some((r) => r.tx), cc = anyC ? [] : null, tx = anyT ? [] : null, uv = anyT ? [] : null;
    for (const r of shapes) { const base = pos.length / 3, nt = r.idx.length / 3; for (const v of r.pos) pos.push(v); for (const v of r.idx) idx.push(v + base); for (const k of r.keys) keys.push(k);
      if (cc) { if (r.cc) for (const v of r.cc) cc.push(v); else for (let t = 0; t < nt; t++) { const b = KEYB(r.keys[t]); cc.push(...b, ...b, ...b); } }
      if (tx) { for (let t = 0; t < nt; t++) tx.push(r.tx ? r.tx[t] : null); if (r.uv) for (const v of r.uv) uv.push(v); else for (let t = 0; t < nt * 6; t++) uv.push(0); } }
    return build("", pos, idx, keys, cc && Uint8Array.from(cc), tx, uv && Float32Array.from(uv));
  }
  const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
  async function readVRML(buf, ctx) {
    let u8 = new Uint8Array(buf); if (u8[0] === 0x1f && u8[1] === 0x8b) u8 = new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()); // .wrz (gzip)
    const t = new TextDecoder().decode(u8), v1 = /^#VRML V1\.0/.test(t), roots = vrmlParse(vrmlTok(t)), shapes = [];
    if (v1) await vrml1Walk(roots, { M: I4, P: null }, ctx, shapes); else for (const r of roots) await vrmlWalk(r, I4, ctx, shapes);
    return shapesToParts(shapes, EN ? "No mesh (IndexedFaceSet) found in this VRML file." : "이 VRML 파일에서 면(IndexedFaceSet)을 찾지 못했습니다.");
  }
  async function readX3D(buf, ctx) {
    const doc = xmlDoc(new TextDecoder().decode(buf)), defs = {}, sc = doc.getElementsByTagName("Scene")[0] || doc.documentElement, shapes = [];
    await vrmlWalk(x3dNode(sc, defs), I4, ctx, shapes);
    return shapesToParts(shapes, EN ? "No mesh found in this X3D file." : "이 X3D 파일에서 면을 찾지 못했습니다.");
  }
  // ── Collada(.dae, 스케치업 등): 재질 색 · 겉면 그림 · 꼭짓점 색 ─────────────
  async function readDAE(buf, ctx) {
    const doc = xmlDoc(new TextDecoder().decode(buf)), byId = {}; for (const e of doc.getElementsByTagName("*")) { const id = e.getAttribute("id"); if (id) byId[id] = e; }
    const ref = (u) => byId[String(u || "").replace(/^#/, "")], kid = (e, n) => (e ? [...e.children].find((c) => c.localName === n) : null), kids = (e, n) => (e ? [...e.children].filter((c) => c.localName === n) : []);
    const fl = (s) => { const a = String(s || "").trim(); return a ? a.split(/\s+/).map(Number) : []; };
    const asset = kid(doc.documentElement, "asset"), S = (+(kid(asset, "unit")?.getAttribute("meter")) || 1) * 1000, yUp = !/Z_UP/i.test(kid(asset, "up_axis")?.textContent || "Y_UP");
    const src = (id) => { const e = ref(id); if (!e) return null; if (e.localName === "vertices") return null; const fa = kid(e, "float_array"), acc2 = kid(kid(e, "technique_common"), "accessor"); return { a: fl(fa?.textContent), st: +(acc2?.getAttribute("stride")) || 3 }; };
    const sid = (root, s) => [...root.getElementsByTagName("*")].find((x) => x.getAttribute("sid") === s);
    const imgFile = (id) => { const im = ref(id); if (!im) return null; const i0 = kid(im, "init_from"); return (kid(i0, "ref") || i0)?.textContent?.trim() || null; };
    const matCache = new Map();
    const material = async (mid) => { // 재질 → { key, h }
      if (matCache.has(mid)) return matCache.get(mid);
      const r = (async () => {
        const fx = ref(kid(ref(mid), "instance_effect")?.getAttribute("url")); if (!fx) return { key: null, h: null };
        const pc = kid(fx, "profile_COMMON"), tq = kid(pc, "technique"), sh = tq && [...tq.children].find((c) => /phong|lambert|blinn|constant/.test(c.localName)), df = kid(sh, "diffuse") || kid(sh, "emission");
        const tr = +(kid(kid(sh, "transparency"), "float")?.textContent ?? 1), col = fl(kid(df, "color")?.textContent), tex = kid(df, "texture");
        let a = 1; if (Number.isFinite(tr) && tr < 1 && tr > 0) a = Math.max(0.15, tr);
        const key = col.length >= 3 ? rgbKey(col[0], col[1], col[2], a) : null; let h = null;
        if (tex) { let file = imgFile(tex.getAttribute("texture"));
          if (!file && pc) { const sm = sid(pc, tex.getAttribute("texture")), s2 = kid(sm, "sampler2D"), srcSid = kid(s2, "source")?.textContent?.trim(), surf = srcSid ? sid(pc, srcSid) : null;
            file = imgFile(kid(kid(surf, "surface"), "init_from")?.textContent?.trim()) || imgFile(kid(s2, "instance_image")?.getAttribute("url")); }
          const img = file ? await ctx.tex(file) : null; if (img) h = texHandle(img, file, null, a); }
        return { key, h };
      })();
      matCache.set(mid, r); return r;
    };
    const shapes = [];
    const geom = async (gEl, M, binds, name) => {
      const msh = kid(gEl, "mesh"); if (!msh) return;
      const vEl = kid(msh, "vertices"), vin = kids(vEl, "input"), posS = src(vin.find((x) => x.getAttribute("semantic") === "POSITION")?.getAttribute("source")); if (!posS) return;
      const vCol = src(vin.find((x) => x.getAttribute("semantic") === "COLOR")?.getAttribute("source")), vTc = src(vin.find((x) => x.getAttribute("semantic") === "TEXCOORD")?.getAttribute("source"));
      const P = xfP(M, posS.a, S, yUp), pos = P, idx = [], keys = [], cc = [], uv = [], tx = []; let anyC = false, anyT = false;
      for (const pr of [...msh.children].filter((c) => /^(triangles|polylist|polygons)$/.test(c.localName))) {
        const ins = kids(pr, "input"), stride = Math.max(...ins.map((x) => +x.getAttribute("offset") || 0)) + 1, off = (sem) => { const x = ins.find((y) => y.getAttribute("semantic") === sem && (sem !== "TEXCOORD" || !y.getAttribute("set") || +y.getAttribute("set") === 0)) || ins.find((y) => y.getAttribute("semantic") === sem); return x ? { o: +x.getAttribute("offset") || 0, s: src(x.getAttribute("source")) } : null; };
        const oV = off("VERTEX"), oC = off("COLOR"), oT = off("TEXCOORD"), mt = await material(binds[pr.getAttribute("material")] || "#" + pr.getAttribute("material")), cS = oC?.s || vCol, tS = oT?.s || vTc;
        const ps = pr.localName === "polygons" ? kids(pr, "p").map((x) => fl(x.textContent)) : [fl(kid(pr, "p")?.textContent)], vc = pr.localName === "polylist" ? fl(kid(pr, "vcount")?.textContent) : null;
        for (const p of ps) { let at = 0; const counts = vc || (pr.localName === "triangles" ? Array(Math.floor(p.length / stride / 3)).fill(3) : [p.length / stride]);
          for (const n of counts) { const cor = []; for (let j = 0; j < n; j++) { const b = (at + j) * stride, vi = p[b + (oV?.o || 0)]; cor.push({ v: vi, c: oC ? p[b + oC.o] : vi, t: oT ? p[b + oT.o] : vi }); } at += n;
            for (let j = 1; j + 1 < n; j++) { const q = [cor[0], cor[j], cor[j + 1]]; for (const c of q) { idx.push(c.v);
                if (cS) { anyC = true; const st2 = cS.st; cc.push(...[0, 1, 2].map((k) => Math.round(Math.max(0, Math.min(1, cS.a[c.c * st2 + k] ?? 0.8)) * 255))); } else cc.push(...KEYB(mt.key));
                if (tS && mt.h) { uv.push(tS.a[c.t * tS.st] || 0, 1 - (tS.a[c.t * tS.st + 1] || 0)); } else uv.push(0, 0); }
              keys.push(mt.key); tx.push(tS && mt.h ? mt.h : null); if (tS && mt.h) anyT = true; } } }
      }
      if (idx.length) shapes.push({ name, pos, idx, keys, cc: anyC ? Uint8Array.from(cc) : null, tx: anyT ? tx : null, uv: anyT ? Float32Array.from(uv) : null });
    };
    const xform = (n, M) => { for (const c of n.children) { const a = fl(c.textContent);
      if (c.localName === "matrix" && a.length === 16) M = mul(M, [a[0], a[4], a[8], a[12], a[1], a[5], a[9], a[13], a[2], a[6], a[10], a[14], a[3], a[7], a[11], a[15]]);
      else if (c.localName === "translate" && a.length >= 3) M = mul(M, M4.t(a[0], a[1], a[2]));
      else if (c.localName === "rotate" && a.length >= 4) M = mul(M, M4.r(a[0], a[1], a[2], a[3] * Math.PI / 180));
      else if (c.localName === "scale" && a.length >= 3) M = mul(M, M4.s(a[0], a[1], a[2])); } return M; };
    const visit = async (n, M, depth = 0) => {
      if (!n || depth > 32 || shapes.length > 5000) return; M = xform(n, M);
      for (const ig of kids(n, "instance_geometry")) { const binds = {}; for (const im of ig.getElementsByTagName("instance_material")) binds[im.getAttribute("symbol")] = im.getAttribute("target"); const ge = ref(ig.getAttribute("url")); if (ge) await geom(ge, M, binds, n.getAttribute("name") || ge.getAttribute("name") || ""); }
      for (const inn of kids(n, "instance_node")) await visit(ref(inn.getAttribute("url")), M, depth + 1);
      for (const c of kids(n, "node")) await visit(c, M, depth + 1);
    };
    const vs = ref(doc.getElementsByTagName("instance_visual_scene")[0]?.getAttribute("url")) || doc.getElementsByTagName("visual_scene")[0];
    if (vs) for (const c of kids(vs, "node")) await visit(c, I4);
    if (!shapes.length) for (const ge of doc.getElementsByTagName("geometry")) await geom(ge, I4, {}, ge.getAttribute("name") || ""); // 장면이 없는 파일
    return shapesToParts(shapes, EN ? "No mesh found in this Collada file." : "이 DAE 파일에서 면을 찾지 못했습니다.");
  }
  async function readFile(f, ctx) {
    const ext = f.name.split(".").pop().toLowerCase(), buf = await f.arrayBuffer(), txt = () => new TextDecoder().decode(buf);
    switch (ext) {
      case "stl": return readSTL(buf); case "obj": return readOBJ(txt(), ctx); case "off": return readOFF(txt()); case "ply": return readPLY(buf, ctx);
      case "3mf": return read3MF(buf); case "amf": return readAMF(buf); case "glb": return readGLTF(buf, true, ctx); case "gltf": return readGLTF(buf, false, ctx);
      case "wrl": case "wrz": case "vrml": case "x3dv": return readVRML(buf, ctx); case "x3d": return readX3D(buf, ctx); case "dae": return readDAE(buf, ctx);
      case "step": case "stp": case "iges": case "igs": case "brep": return readCAD(buf, ext);
      default: throw new Error(L.unsupported);
    }
  }
  // 좌표가 깨진 면(NaN · 무한 · 말이 안 되게 먼 점)과 점 하나로 뭉친 면을 뺀다. 남는 면이 없으면 '-∞ mm' 를 그리지 않고 까닭을 알린다
  function tidyMesh(list) {
    const out = list.filter((p) => {
      const P = p.pos, I = p.idx, bad = (i) => { for (let k = i * 3; k < i * 3 + 3; k++) if (!(Math.abs(P[k]) < 1e9)) return true; return false; }; let n = 0;
      for (let t = 0; t + 2 < I.length; t += 3) { const a = I[t], b = I[t + 1], c = I[t + 2]; if (a === b || b === c || a === c || bad(a) || bad(b) || bad(c)) continue; I[n++] = a; I[n++] = b; I[n++] = c; }
      if (!n) return false; if (n < I.length) p.idx = I.slice(0, n);
      const g = p.idx[0] * 3; for (let i = 0; i < P.length; i += 3) if (bad(i / 3)) for (let k = 0; k < 3; k++) P[i + k] = P[g + k]; // 아무 면도 쓰지 않는 깨진 점이 크기를 흐리지 않게
      return true;
    });
    if (!out.length) throw new Error(EN ? "This file has no usable 3D surface in it. Please export it again from your 3D program, or send it to us and we will take a look." : "이 파일에는 쓸 수 있는 3D 면이 없습니다. 쓰던 프로그램에서 다시 내보내 주세요. 파일을 문의로 보내 주시면 무료로 확인해 드립니다.");
    return out;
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
    const build = (tris, name) => { // 조각마다 꼭짓점 색 · 겉면 그림도 함께 옮긴다
      const t3 = m.tex && m.cuv, q = sub(name, m, tris.map((t) => t / 3), m.cc || null, t3 ? m.cuv : null);
      if (t3) { q.tex = m.tex; if (m.tint) q.tint = m.tint; } if (fancy(q)) q.fileCol = m.fileCol;
      return q;
    };
    keep.forEach((g, i) => out.push(build(g, `${m.name || "part"} ${i + 1}`)));
    if (rest.length) out.push(build(rest, `${m.name || "part"} ${EN ? "(small pieces)" : "(작은 조각 모음)"}`));
    return out;
  }

  // ── 분석: 크기 · 부피 · 겉넓이 · 열린 모서리 ─────────────────────────
  // 겉껍질 평균 두께(mm): 외벽 w 줄 + 바닥 · 천장. 정식 슬라이서 결과 80건(모델 16개)과 맞춘 값 (시험: tools/estimate.test.mjs)
  function skin(w) { return 0.6 + 0.15 * w; }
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
    const solid = vol / 1000 * 1.24, shell = Math.min(vol, area * skin(3)), est = (shell + (vol - shell) * 0.15) / 1000 * 1.24;
    return { mn, mx, size: mx.map((v, k) => v - mn[k]), vol, signed, area, open, tris: I.length / 3, verts: P.length / 3, solid, est };
  }

  // ── 쓰기: 부품 목록을 받는다. 3MF · OBJ · GLB · 문자 STL은 부품을 따로 담고, 나머지는 하나로 합친다 ─────
  const enc = new TextEncoder(), f6 = (v) => +v.toFixed(5);
  const xmlEsc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const label = (p, i) => (p.name || `part ${i + 1}`).replace(/[\r\n]+/g, " ");
  const imgBytes = async (img, tint) => { // 그림 → JPEG 바이트 (그림에 곱할 색이 있으면 구워 넣는다)
    const c = d.createElement("canvas"); c.width = img.width; c.height = img.height; const x = c.getContext("2d"); x.drawImage(img, 0, 0);
    if (tint) { x.globalCompositeOperation = "multiply"; x.fillStyle = `rgb(${tint.map((v) => Math.round(v * 255)).join(",")})`; x.fillRect(0, 0, c.width, c.height); }
    const b = await new Promise((ok) => c.toBlob(ok, "image/jpeg", 0.9)); return new Uint8Array(await b.arrayBuffer());
  };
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
    async "3mf"(ps, _n, opt = {}) { // 풀컬러(꼭짓점 색) · 겉면 그림도 3MF 재질 확장으로 함께 담는다 (opt.plain 이면 부품 색만)
      const objs = [], items = [], cols = ps.map((m) => m.col || m.autoCol), MID = ps.length + 1, res = [], texs = []; let nid = MID + 1;
      const MNS = "http://schemas.microsoft.com/3dmanufacturing/material/2015/02";
      ps.forEach((m, i) => {
        const P = m.pos, I = m.idx, vs = [], ts = [], rich = !opt.plain && !m.col && fancy(m); let pid = cols[i] ? ` pid="${MID}" pindex="${i}"` : "";
        for (let k = 0; k < P.length; k += 3) vs.push(`<vertex x="${f6(P[k])}" y="${f6(P[k + 1])}" z="${f6(P[k + 2])}"/>`);
        if (rich && m.tex && m.cuv) {
          const tid = nid++, gid = nid++, path = `/3D/Texture/tex${tid}.jpg`, uv = [];
          texs.push({ path, img: m.tex, tint: m.tint });
          for (let k = 0; k < I.length; k++) uv.push(`<m:tex2coord u="${f6(m.cuv[k * 2])}" v="${f6(1 - m.cuv[k * 2 + 1])}"/>`);
          res.push(`<m:texture2d id="${tid}" path="${path}" contenttype="image/jpeg"/><m:texture2dgroup id="${gid}" texid="${tid}">${uv.join("")}</m:texture2dgroup>`);
          for (let t = 0; t < I.length; t += 3) ts.push(`<triangle v1="${I[t]}" v2="${I[t + 1]}" v3="${I[t + 2]}" pid="${gid}" p1="${t}" p2="${t + 1}" p3="${t + 2}"/>`);
          pid = ` pid="${gid}" pindex="0"`;
        } else if (rich && m.cc) {
          const gid = nid++, map = new Map(), list = [], C = m.cc, ci = (k) => { const v = (C[k * 3] << 16) | (C[k * 3 + 1] << 8) | C[k * 3 + 2]; let j = map.get(v); if (j === undefined) { j = list.length; map.set(v, j); list.push(`<m:color color="#${v.toString(16).padStart(6, "0").toUpperCase()}"/>`); } return j; };
          for (let t = 0; t < I.length; t += 3) ts.push(`<triangle v1="${I[t]}" v2="${I[t + 1]}" v3="${I[t + 2]}" pid="${gid}" p1="${ci(t)}" p2="${ci(t + 1)}" p3="${ci(t + 2)}"/>`);
          res.push(`<m:colorgroup id="${gid}">${list.join("")}</m:colorgroup>`);
          pid = ` pid="${gid}" pindex="0"`;
        } else for (let t = 0; t < I.length; t += 3) ts.push(`<triangle v1="${I[t]}" v2="${I[t + 1]}" v3="${I[t + 2]}"/>`);
        objs.push(`<object id="${i + 1}" name="${xmlEsc(label(m, i))}" type="model"${pid}><mesh><vertices>${vs.join("")}</vertices><triangles>${ts.join("")}</triangles></mesh></object>`);
        items.push(`<item objectid="${i + 1}"/>`);
      });
      const model = `<?xml version="1.0" encoding="UTF-8"?>\n<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"${res.length ? ` xmlns:m="${MNS}"` : ""}><metadata name="Application">UrTeam 3D converter</metadata><resources>${cols.some(Boolean) ? `<basematerials id="${MID}">${ps.map((m, i) => `<base name="${xmlEsc(label(m, i))}" displaycolor="${(cols[i] ? toHex(cols[i].c) + (cols[i].a < 1 ? Math.round(cols[i].a * 255).toString(16).padStart(2, "0") : "") : "#D9D9D9").toUpperCase()}"/>`).join("")}</basematerials>` : ""}${res.join("")}${objs.join("")}</resources><build>${items.join("")}</build></model>`;
      const files = [
        { name: "[Content_Types].xml", data: enc.encode(`<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>${texs.length ? '<Default Extension="jpg" ContentType="image/jpeg"/>' : ""}</Types>`) },
        { name: "_rels/.rels", data: enc.encode('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>') },
        { name: "3D/3dmodel.model", data: enc.encode(model) },
      ];
      if (texs.length) {
        files.push({ name: "3D/_rels/3dmodel.model.rels", data: enc.encode(`<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${texs.map((t, k) => `<Relationship Target="${t.path}" Id="tex${k}" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dtexture"/>`).join("")}</Relationships>`) });
        for (const t of texs) files.push({ name: t.path.slice(1), data: await imgBytes(t.img, t.tint) });
      }
      return zip(files, true);
    },
    async glb(ps) { // mm → m, Z 위 → Y 위. 부품 하나 = 노드 하나. 풀컬러는 COLOR_0, 겉면 그림은 baseColorTexture 로 담는다
      const chunks = [], views = [], accs = [], meshes = [], nodes = [], images = [], textures = []; let off = 0;
      const view = (data, target) => { views.push({ buffer: 0, byteOffset: off, byteLength: data.byteLength, ...(target ? { target } : {}) }); chunks.push(data); off += data.byteLength; const pad = (4 - (off % 4)) % 4; if (pad) { chunks.push(new Uint8Array(pad)); off += pad; } return views.length - 1; };
      const mats = [];
      for (let i = 0; i < ps.length; i++) {
        const m = ps[i], rich = !m.col && fancy(m), c = m.col || m.autoCol, mat = { name: label(m, i), ...(c && c.a < 1 ? { alphaMode: "BLEND" } : {}), pbrMetallicRoughness: { baseColorFactor: c ? [...c.c.map(s2lin), c.a] : [0.85, 0.85, 0.85, 1], metallicFactor: 0, roughnessFactor: 0.7 } };
        if (!rich) {
          const P = m.pos, n = P.length / 3, pos = new Float32Array(P.length), mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
          for (let j = 0; j < n; j++) { const v = [P[j * 3] / 1000, P[j * 3 + 2] / 1000, -P[j * 3 + 1] / 1000]; for (let k = 0; k < 3; k++) { pos[j * 3 + k] = v[k]; mn[k] = Math.min(mn[k], v[k]); mx[k] = Math.max(mx[k], v[k]); } }
          const idx = new Uint32Array(m.idx), pv = view(pos, 34962), iv = view(idx, 34963);
          accs.push({ bufferView: pv, componentType: 5126, count: n, type: "VEC3", min: mn, max: mx }, { bufferView: iv, componentType: 5125, count: idx.length, type: "SCALAR" });
          meshes.push({ name: label(m, i), primitives: [{ attributes: { POSITION: accs.length - 2 }, indices: accs.length - 1, material: i }] });
        } else { // 꼭짓점 자리마다 풀어서 담는다
          const I = m.idx, n = I.length, pos = new Float32Array(n * 3), mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity], at = {};
          for (let j = 0; j < n; j++) { const q = I[j] * 3, v = [m.pos[q] / 1000, m.pos[q + 2] / 1000, -m.pos[q + 1] / 1000]; for (let k = 0; k < 3; k++) { pos[j * 3 + k] = v[k]; mn[k] = Math.min(mn[k], v[k]); mx[k] = Math.max(mx[k], v[k]); } }
          accs.push({ bufferView: view(pos, 34962), componentType: 5126, count: n, type: "VEC3", min: mn, max: mx }); at.POSITION = accs.length - 1;
          if (m.cc) { const col = new Uint8Array(n * 4); for (let j = 0; j < n; j++) { for (let k = 0; k < 3; k++) col[j * 4 + k] = Math.round(s2lin(m.cc[j * 3 + k] / 255) * 255); col[j * 4 + 3] = 255; }
            accs.push({ bufferView: view(col, 34962), componentType: 5121, normalized: true, count: n, type: "VEC4" }); at.COLOR_0 = accs.length - 1; }
          if (m.tex && m.cuv) { accs.push({ bufferView: view(new Float32Array(m.cuv), 34962), componentType: 5126, count: n, type: "VEC2" }); at.TEXCOORD_0 = accs.length - 1;
            images.push({ bufferView: view(await imgBytes(m.tex, null)), mimeType: "image/jpeg" }); textures.push({ source: images.length - 1, sampler: 0 });
            mat.pbrMetallicRoughness.baseColorTexture = { index: textures.length - 1 }; mat.pbrMetallicRoughness.baseColorFactor = [...(m.tint || [1, 1, 1]).map(s2lin), c ? c.a : 1]; }
          else mat.pbrMetallicRoughness.baseColorFactor = [1, 1, 1, c ? c.a : 1];
          meshes.push({ name: label(m, i), primitives: [{ attributes: at, material: i }] });
        }
        nodes.push({ name: label(m, i), mesh: i }); mats.push(mat);
      }
      const json = { asset: { version: "2.0", generator: "UrTeam 3D converter" }, scene: 0, scenes: [{ nodes: nodes.map((_, i) => i) }], nodes, meshes, materials: mats,
        buffers: [{ byteLength: off }], bufferViews: views, accessors: accs, ...(images.length ? { images, textures, samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }] } : {}) };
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
  const PICK = !EN && !!root.querySelector("[data-pick]"); // 3D프린팅 첫 화면의 견적: 용도 · 소재를 고르면 금액과 문의 단추가 한 줄로 따라온다 (2026-12-28)
  const TIDY = !!gl && (PICK || (/\/3d-(viewer|converter|tools)\//.test(location.pathname) && !root.hasAttribute("data-compare"))) && !!root.querySelector(".tl__view + .tl__msg, .tl__view ~ .tl__msg"); // 3D 뷰어 페이지: 단추를 네 칸(검사 · 재기 · 보기 · 부품)으로 나눠 한 칸만 보인다 (2026-12-27)
  const LITHO = !!root.querySelector("[data-gen=litho]"), MADE = LITHO || /keychain|logo|qr|box|gear|dxf|hose/.test(root.querySelector("[data-gen]")?.dataset.gen || root.dataset.more || ""); // 만들기 도구: 글자 획은 원래 얇으니 "고칠 곳"이 아니라 "확인할 곳". 사진 조명판은 얇은 것이 정상
  const LITE = TIDY && !/\/3d-viewer\//.test(location.pathname); // 변환기 · 다른 도구: 결과와 할 일(변환 · 내려받기 · 검사표)을 먼저 두고, 네 칸은 "모델 자세히 살펴보기" 한 줄로 접는다
  let prog, vao, parts = [], ranges = [], info = null, hi = -1, yaw = 0.7, pitch = 0.55, zoom = 1, ox = 0, oy = 0, flat = 0, drag = null, raf = 0; // flat: 0 = 원근, 1 = 도면처럼 평평하게 (앞 · 옆 · 위)
  const camL = () => 3 / (1 - .97 * flat); // 카메라까지의 거리. 멀수록 평평하게 보인다
  const COLORS = [[.15, .36, .96], [.93, .45, .12], [.12, .62, .42], [.78, .2, .5], [.55, .38, .9], [.85, .68, .1], [.1, .6, .75], [.6, .4, .25], [.4, .55, .15], [.9, .3, .3]];
  const colOf = (i) => parts[i].col || parts[i].autoCol || { c: parts.length === 1 ? COLORS[0] : COLORS[i % COLORS.length], a: 1 };
  const colorOf = (i) => colOf(i).c;
  // 그래픽 가속(WebGL2)이 꺼진 브라우저에서는 간단한 방식(draw2d)으로 그린다. 빈 화면에 "준비됐습니다"만 뜨지 않게
  const c2 = gl ? null : cv.getContext("2d");
  const vnote = (t) => { let n = d.querySelector("[data-view-note]"); if (!n) { n = d.createElement("p"); n.className = "tl__vnote"; n.dataset.viewNote = ""; n.setAttribute("role", "status"); cv.after(n); } n.textContent = t; n.hidden = !t; };
  let aoP = null, finP = null, rt = null; // 음영 · 모서리 마무리용 (안 되는 기기에서는 예전처럼 바로 그린다)
  function glInit() {
    const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); return o; };
    prog = gl.createProgram();
    // uM: 0 = 부품 한 색, 1 = 꼭짓점마다 색, 2 = 겉면 그림, 3 = 둘 다. uDim: 다른 부품을 가리킬 때 흐리게
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, `#version 300 es
      in vec3 aP; in vec3 aC; in vec2 aT; uniform vec3 uC; uniform float uS, uYaw, uPitch, uAsp, uL, uZm; uniform vec2 uPan; out vec3 vP; out vec3 vO; out vec3 vC; out vec2 vT;
      void main(){ vec3 p=(aP-uC)*uS; p=vec3(p.x,p.z,-p.y); float c=cos(uYaw),s=sin(uYaw); p=vec3(c*p.x+s*p.z,p.y,c*p.z-s*p.x); c=cos(uPitch); s=sin(uPitch); p=vec3(p.x,c*p.y-s*p.z,s*p.y+c*p.z);
        vP=p; p.z-=uL; vO=aP; vC=aC; vT=aT; float q=.8*uL*uZm,n=uL-1.3,f=uL+1.3; gl_Position=vec4(p.x*q/max(uAsp,1.)-uPan.x*p.z,p.y*q*min(uAsp,1.)-uPan.y*p.z,(p.z*(f+n)+2.*f*n)/-2.6,-p.z); }`));
    // uV: 0 = 보통, 1 = 출력 층(uH = 층 높이, uZ0 = 바닥, uFc = 줄 종류 색, uRz = 레진: 줄 없이 층 결만), 2 = 잘린 층의 단면 그림, 3 = 삼각형 선. uZc: 이 높이 위는 그리지 않음
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float; in vec3 vP; in vec3 vO; in vec3 vC; in vec2 vT; uniform vec4 uCut; uniform vec3 uCol; uniform float uA, uDim, uDk, uHz, uH, uZ0, uZc, uYaw, uPitch; uniform int uM, uV, uFc, uRz, uMt; uniform sampler2D uTex; out vec4 o;
      vec3 view(vec3 m){ vec3 p=vec3(m.x,m.z,-m.y); float c=cos(uYaw),s=sin(uYaw); p=vec3(c*p.x+s*p.z,p.y,c*p.z-s*p.x); c=cos(uPitch); s=sin(uPitch); return vec3(p.x,c*p.y-s*p.z,s*p.y+c*p.z); }
      void main(){ vec3 n=normalize(cross(dFdx(vP),dFdy(vP))), m=normalize(cross(dFdx(vO),dFdy(vO))); float lt=(vO.z-uZ0)/uH, lw=fwidth(lt); vec2 xy=vO.xy/.42;
        float ln=mod(floor(lt-.01),2.)<.5?(xy.x+xy.y)*.7071:(xy.x-xy.y)*.7071, tw=fwidth(ln);
        if(dot(uCut.xyz,vO)>uCut.w||vO.z>uZc) discard; if(uV==3){ o=vec4(uCol,uA); return; }
        if(n.z<0.) n=-n; vec3 L=normalize(vec3(.4,.7,.6)); vec3 b=uCol; float seam=0.;
        if((uM&1)!=0) b*=vC; if((uM&2)!=0){ vec4 t=texture(uTex,vT); if(uV==2&&t.a<.5) discard; b*=t.rgb; }
        if(uV==1){ if(dot(view(m),n)<0.) m=-m; bool top=abs(m.z)>.9;
          if(uFc==1) b=m.z>.9?vec3(.92,.25,.24):m.z<-.7&&vO.z>uZ0+uH*1.5?vec3(.13,.78,.25):m.z<-.9?vec3(.42,.38,.8):vec3(.98,.49,.22);
          if(uFc==1&&uRz==1) b=m.z<-.7&&vO.z>uZ0+uH*1.5?vec3(.13,.78,.25):vec3(.74,.78,.83);
          float f=fract(top?ln:lt)*2.-1., a=1.-smoothstep(.24,top?.45:.58,top?tw:lw); if(uRz==1) a*=top?0.:.45; vec3 d=top?vec3(.7071,mod(floor(lt-.01),2.)<.5?.7071:-.7071,0.):vec3(0.,0.,1.);
          vec3 r=normalize(m-d*dot(m,d)+d*f*.95*(top?.6:1.)); n=normalize(mix(n,view(r),a)); seam=a*smoothstep(.55,1.,abs(f))*.5; }
        float k=.38+.56*max(dot(n,L),0.)+.24*max(dot(n,normalize(vec3(-.7,.1,.5))),0.); float sp=pow(max(dot(n,normalize(L+vec3(0,0,1))),0.),40.);
        b=mix(b,b*.25+.6,uDim); if(dot(uCut.xyz,uCut.xyz)>0.&&!gl_FrontFacing&&uV==0) b=mix(b,vec3(.96,.62,.38),.65);
        k*=1.-uDk*clamp(.5-.5*vP.z/uHz,0.,1.); k*=1.-seam; if(uV==2){ k=1.; sp=0.; }
        float al=uA; // uMt: 소재 느낌 (1 = 매끈한 레진, 2 = 투명, 3 = 가루가 굳은 나일론, 4 = 금속)
        if(uMt>0&&uMt!=4) k=k*.62+.4;
        if(uMt==2){ float e=pow(1.-n.z,1.7); al=mix(.16,.8,e); k*=1.-.45*e; sp*=2.2; }
        if(uMt==3){ vec3 q=floor(vO*4.); float g=fract(sin(dot(q,vec3(12.9898,78.233,37.719)))*43758.5453), v=clamp(1.4-2.*length(fwidth(vO*4.)),0.,1.); k*=1.+(g-.5)*.16*v; sp=0.; }
        if(uMt==4){ float y=n.y*3.4+n.x*4.2; k=k*.55+.36+.2*sin(y)+.12*sin(y*2.3+1.); sp*=2.2; }
        o=vec4(b*k+sp*(uV==1?.12:.25),al); }`));
    gl.linkProgram(prog);
    // 마무리: 그린 그림의 깊이를 읽어 오목한 곳은 어둡게(aoP), 모서리는 또렷하게(finP)
    const VS = `#version 300 es
      void main(){ gl_Position=vec4(vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.,0.,1.); }`, mk = (f) => { const q = gl.createProgram(); gl.attachShader(q, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(q, sh(gl.FRAGMENT_SHADER, "#version 300 es\n      precision highp float; uniform sampler2D uD, uC, uO; uniform vec2 uR, uPan; uniform vec4 uP; uniform float uW, uE; out vec4 o; float dist(float r){ return 2.*uP.z*uP.w/(uP.z+uP.w-(r*2.-1.)*(uP.w-uP.z)); }\n" + f)); gl.linkProgram(q); return gl.getProgramParameter(q, gl.LINK_STATUS) ? q : null; };
    aoP = mk(`vec3 at(vec2 u){ float D=dist(texture(uD,u).r); return vec3((u*2.-1.-uPan)*D/uP.xy,-D); }
      void main(){ vec2 u=gl_FragCoord.xy/uR, e=1./uR; float r=texture(uD,u).r; if(r>=1.){ o=vec4(1.); return; }
        vec3 P=at(u), a=at(u+vec2(e.x,0.))-P, b=P-at(u-vec2(e.x,0.)), c=at(u+vec2(0.,e.y))-P, d=P-at(u-vec2(0.,e.y));
        vec3 N=normalize(cross(abs(a.z)<abs(b.z)?a:b,abs(c.z)<abs(d.z)?c:d)); float s=0., g=6.2832*fract(52.9829189*fract(dot(floor(gl_FragCoord.xy),vec2(.06711056,.00583715))));
        for(int i=0;i<20;i++){ float t=(float(i)+.6)/20., A=g+float(i)*2.39996; vec2 q=u+vec2(cos(A),sin(A))*t*t*uW/uR; if(texture(uD,q).r>=1.) continue; vec3 v=at(q)-P; float l=length(v)+1e-6, w=uW*2.*uL0/(uP.y*uR.y); s+=max(dot(v,N)/l-.12,0.)*(1.-smoothstep(.5*w,w,l)); }
        o=vec4(vec3(clamp(1.-s/20.*2.3,0.,1.)),1.); }`.replace("uL0", "(.5*(uP.z+uP.w))"));
    finP = mk(`void main(){ ivec2 p=ivec2(gl_FragCoord.xy), M=ivec2(uR)-1; vec4 c=texelFetch(uC,p,0); float r=texelFetch(uD,p,0).r, D=dist(r), s=0., w=0.;
        for(int y=-2;y<2;y++) for(int x=-2;x<2;x++){ ivec2 q=clamp(p+ivec2(x,y),ivec2(0),M); float k=exp(-abs(dist(texelFetch(uD,q,0).r)-D)*60.); s+=texelFetch(uO,q,0).r*k; w+=k; }
        #define G(X,Y) texelFetch(uD,clamp(p+ivec2(X,Y),ivec2(0),M),0).r
        float l=max(abs(G(1,0)+G(-1,0)-2.*r),abs(G(0,1)+G(0,-1)-2.*r)), e=smoothstep(.25,1.6,l*uE);
        o=vec4(c.rgb*mix(1.,s/max(w,1e-4),r<1.?1.:0.)*(1.-.42*e*step(r,.9999)),c.a); }`);
  }
  if (gl) {
    glInit();
    // 그래픽이 중간에 끊기면(절전 · 그래픽 드라이버 재시작) 되살아났을 때 다시 그린다
    let lostT = 0;
    cv.addEventListener("webglcontextlost", (e) => { e.preventDefault(); lostT = setTimeout(() => vnote(EN ? "The 3D view stopped. Please reload the page and open the file again." : "3D 화면이 멈췄습니다. 페이지를 새로고침한 뒤 파일을 다시 열어 주세요."), 2500); });
    cv.addEventListener("webglcontextrestored", () => { clearTimeout(lostT); vnote(""); glInit(); glGen++; fx = []; glBufs = []; glTex = new Map(); vao = null; rt = null; if (info) { const v = [zoom, ox, oy]; upload(); [zoom, ox, oy] = v; } });
  }
  const U = (n) => gl.getUniformLocation(prog, n);
  // 파일 색 · 그림으로 그리는 부품은 삼각형을 풀어(꼭짓점 자리마다) 따로 올리고, 나머지는 예전처럼 한 버퍼에 모아 그린다
  let fx = [], glBufs = [], glTex = new Map(), glGen = 0, posB = null, wire = null;
  function upload() {
    if (!gl) { zoom = 1; ox = oy = 0; ms.pts = []; ms.cut = 1; if (ms.sync) ms.sync(); vnote(EN ? "Graphics acceleration is off in this browser, so you are seeing a simplified view." : "이 브라우저는 그래픽 가속이 꺼져 있어 간단한 그림으로 보여 드립니다."); kick(); return; }
    for (const b of glBufs) gl.deleteBuffer(b); glBufs = []; for (const f of fx) if (f) gl.deleteVertexArray(f.vao); fx = []; if (vao) gl.deleteVertexArray(vao);
    const buf = (target, data) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, gl.STATIC_DRAW); glBufs.push(b); return b; };
    const aP = gl.getAttribLocation(prog, "aP"), aC = gl.getAttribLocation(prog, "aC"), aT = gl.getAttribLocation(prog, "aT");
    const plain = parts.filter((p) => !fancy(p)), all = merge(plain); ranges = []; let q = 0;
    for (const p of parts) { if (fancy(p)) { ranges.push(null); continue; } ranges.push([q, p.idx.length]); q += p.idx.length; }
    gl.useProgram(prog); vao = gl.createVertexArray(); gl.bindVertexArray(vao);
    wire = null; posB = buf(gl.ARRAY_BUFFER, all.pos); gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 0, 0);
    buf(gl.ELEMENT_ARRAY_BUFFER, all.idx);
    const used = new Set();
    parts.forEach((p, i) => {
      if (!fancy(p)) { fx.push(null); return; }
      const n = p.idx.length, P = new Float32Array(n * 3); for (let k = 0; k < n; k++) { const v = p.idx[k] * 3; P[k * 3] = p.pos[v]; P[k * 3 + 1] = p.pos[v + 1]; P[k * 3 + 2] = p.pos[v + 2]; }
      const v = gl.createVertexArray(); gl.bindVertexArray(v);
      const pb = buf(gl.ARRAY_BUFFER, P); gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 0, 0);
      if (p.cc && aC >= 0) { buf(gl.ARRAY_BUFFER, p.cc); gl.enableVertexAttribArray(aC); gl.vertexAttribPointer(aC, 3, gl.UNSIGNED_BYTE, true, 0, 0); }
      let tex = null;
      if (p.tex && p.cuv && aT >= 0) { buf(gl.ARRAY_BUFFER, p.cuv); gl.enableVertexAttribArray(aT); gl.vertexAttribPointer(aT, 2, gl.FLOAT, false, 0, 0);
        tex = glTex.get(p.tex);
        if (!tex) { tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
          try { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, p.tex); gl.generateMipmap(gl.TEXTURE_2D); } catch (e) {}
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT); glTex.set(p.tex, tex); }
        used.add(p.tex); }
      fx.push({ vao: v, pb, n, tex, m: (p.cc ? 1 : 0) | (tex ? 2 : 0) });
    });
    for (const [img, t] of glTex) if (!used.has(img)) { gl.deleteTexture(t); glTex.delete(img); } // 더 이상 안 쓰는 그림은 지운다
    gl.bindVertexArray(null);
    vm.cur = 0;
    zoom = 1; ox = oy = 0; ms.pts = []; ms.cut = 1; if (ms.sync) ms.sync(); kick();
  }
  // 치수 재기 · 단면 보기 (뷰어 · 변환 페이지에서만 단추가 나온다). pts = 고른 점(모델 좌표 mm), cut = 1 이면 자르지 않음
  const ms = { mode: "", pts: [], nm: [], ax: 0, sg: 1, cut: 1, sync: null, over: null, stop: null };
  // 뷰어에 더한 것: mt = 미리 볼 소재, mk = 표시하는 중, marks = 표시한 곳, was = 고치기 전 모습, res = 그림으로 저장할 때의 해상도
  const xt = { mt: "", mk: false, marks: [], only: null, was: null, old: false, res: 0, over: null, full: null, clear: null };
  const XM = { white: { c: [.93, .93, .905], k: 1 }, black: { c: [.13, .13, .14], k: 1 }, clear: { c: [.8, .89, .95], a: .5, k: 2 }, nylon: { c: [.93, .925, .9], k: 3 }, gray: { c: [.37, .38, .4], k: 3 }, steel: { c: [.74, .74, .75], k: 4 } };
  const cutPlane = () => { if (ms.cut >= 1 || !info) return [0, 0, 0, 1]; const v = [0, 0, 0, ms.sg * (info.mn[ms.ax] + info.size[ms.ax] * ms.cut)]; v[ms.ax] = ms.sg; return v; };
  const shade = () => { // 평평하게 볼 때는 높이 차이가 안 보이므로 먼 곳을 조금 어둡게 [세기, 화면 깊이의 절반]
    const b = scene(), e = [Math.sin(yaw) * Math.cos(pitch), Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch)];
    return [flat * .5, Math.max(1e-6, e.reduce((a, v, k) => a + Math.abs(v) * b.size[k], 0) / Math.max(1e-6, Math.hypot(...b.size)))];
  };
  function draw2d() { // WebGL 없이 그리기: 가까운 면이 앞에 오게 점마다 깊이를 비교한다 (작은 크기로 그려 늘린다)
    const cw = cv.clientWidth, ch = cv.clientHeight; if (!c2 || !cw || !ch) return;
    const r = Math.min(1, 640 / cw), w = Math.round(cw * r), h = Math.round(ch * r); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const im = c2.createImageData(w, h), px = im.data, zb = new Float32Array(w * h), K = { ...camK(), w, h }, P = cutPlane(), [dk, hz] = shade();
    parts.concat(extras()).forEach((p, i) => {
      const ex = i >= parts.length; if (!ex && !p.on) return; const c = ex ? p.col : colOf(i).c, dim = !ex && hi >= 0 && hi !== i, lift = p.thin ? .012 : 0, n = p.pos.length / 3, V = new Float32Array(n * 3), I = p.idx;
      for (let k = 0; k < n; k++) { const q = toScreen(K, p.pos[k * 3], p.pos[k * 3 + 1], p.pos[k * 3 + 2]); V[k * 3] = q[0]; V[k * 3 + 1] = q[1]; V[k * 3 + 2] = 1 / (q[2] - lift); }
      const f = K.f * h / 2 * Math.min(K.asp, 1), vx = (a) => (V[a] - w / 2 * (1 + ox)) / f / V[a + 2], vy = (a) => (h / 2 * (1 - oy) - V[a + 1]) / f / V[a + 2];
      for (let t = 0; t < I.length; t += 3) {
        const a = I[t] * 3, b = I[t + 1] * 3, e = I[t + 2] * 3;
        if (ms.cut < 1 && (!ex || p.thin)) { let s = 0; for (const q of [a, b, e]) s += P[0] * p.pos[q] + P[1] * p.pos[q + 1] + P[2] * p.pos[q + 2]; if (s / 3 > P[3]) continue; }
        const ax = V[a], ay = V[a + 1], bx = V[b], by = V[b + 1], ex = V[e], ey = V[e + 1], ar = (bx - ax) * (ey - ay) - (ex - ax) * (by - ay); if (!ar) continue;
        const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, ex) - .5)), x1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, ex) - .5)), y0 = Math.max(0, Math.ceil(Math.min(ay, by, ey) - .5)), y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, ey) - .5));
        if (x0 > x1 || y0 > y1) continue;
        const X = vx(a), Y = vy(a), Z = -1 / V[a + 2], ux = vx(b) - X, uy = vy(b) - Y, uz = -1 / V[b + 2] - Z, wx = vx(e) - X, wy = vy(e) - Y, wz = -1 / V[e + 2] - Z;
        let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = Math.hypot(nx, ny, nz) || 1, g = nz < 0 ? -1 / l : 1 / l; nx *= g; ny *= g; nz *= g;
        const li = .32 + .62 * Math.max(0, nx * .398 + ny * .697 + nz * .597) + .14 * Math.max(0, nx * -.808 + ny * .115 + nz * .577), R = c.map((v) => Math.min(255, (dim ? v * .25 + .6 : v) * li * 255));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
          const u = ((ex - bx) * (y + .5 - by) - (ey - by) * (x + .5 - bx)) / ar, v = ((ax - ex) * (y + .5 - ey) - (ay - ey) * (x + .5 - ex)) / ar, s = 1 - u - v; if (u < 0 || v < 0 || s < 0) continue;
          const D = u * V[a + 2] + v * V[b + 2] + s * V[e + 2], o = y * w + x; if (D <= zb[o]) continue; zb[o] = D; const m = dk ? 1 - dk * Math.max(0, Math.min(1, .5 - .5 * (K.L - 1 / D) / hz)) : 1; px[o * 4] = R[0] * m; px[o * 4 + 1] = R[1] * m; px[o * 4 + 2] = R[2] * m; px[o * 4 + 3] = 255;
        }
      }
    });
    c2.putImageData(im, 0, 0); if (ms.over) ms.over(); if (dm.over) dm.over(); if (xt.over) xt.over();
  }
  // ── 음영 · 모서리: 화면을 먼저 따로 그린 뒤, 깊이를 보고 오목한 곳과 모서리를 또렷하게 한다. 느린 기기에서는 움직이는 동안 쉰다 ──
  let moved = 0, slow = 0, lastT = 0, still = 0;
  function target(w, h) {
    if (!aoP || !finP || (rt && rt.bad)) return false;
    const now = performance.now(); if (now - moved < 140) { const g = now - lastT; slow = g < 400 ? slow * .8 + g * .2 : slow; if (slow > 45) { clearTimeout(still); still = setTimeout(kick, 160); lastT = now; return false; } } lastT = now;
    if (rt && rt.w === w && rt.h === h) return true;
    if (rt) { rt.tx.forEach((t) => gl.deleteTexture(t)); rt.rb.forEach((t) => gl.deleteRenderbuffer(t)); [rt.ms, rt.fb, rt.ao].forEach((t) => gl.deleteFramebuffer(t)); }
    const n = Math.min(4, gl.getParameter(gl.MAX_SAMPLES)), tex = (f, a, b) => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, f, w, h, 0, a, b, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
    const rb = (f, at) => { const b = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, b); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, f, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, at, gl.RENDERBUFFER, b); return b; }, fb = () => { const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); return f; }, put = (at, t) => gl.framebufferTexture2D(gl.FRAMEBUFFER, at, gl.TEXTURE_2D, t, 0), good = () => gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.activeTexture(gl.TEXTURE0); const c = tex(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE), z = tex(gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT), a = tex(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
    const m = fb(), rbs = [rb(gl.RGBA8, gl.COLOR_ATTACHMENT0), rb(gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT)]; let ok = good();
    const f = fb(); put(gl.COLOR_ATTACHMENT0, c); put(gl.DEPTH_ATTACHMENT, z); ok = good() && ok; const g = fb(); put(gl.COLOR_ATTACHMENT0, a); ok = good() && ok;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, null); rt = { w, h, ms: m, fb: f, ao: g, tx: [c, z, a], rb: rbs, bad: !ok }; return ok;
  }
  function finish(w, h, r) {
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, rt.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, rt.fb); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(null); const L = camL(), q = .8 * L * zoom, A = w / h;
    [[aoP, rt.ao, 0], [finP, null, 1]].forEach(([p, f]) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.useProgram(p); const u = (k) => gl.getUniformLocation(p, k);
      gl.uniform2f(u("uR"), w, h); gl.uniform2f(u("uPan"), ox, oy); gl.uniform4f(u("uP"), q / Math.max(A, 1), q * Math.min(A, 1), L - 1.3, L + 1.3); gl.uniform1f(u("uW"), 64 * r); gl.uniform1f(u("uE"), vm.mode === "layer" ? 260 : 420 * Math.min(4, Math.max(1, zoom)));
      ["uC", "uD", "uO"].forEach((k, i) => { if (f && i === 2) return; gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, rt.tx[i]); gl.uniform1i(u(k), i); }); gl.drawArrays(gl.TRIANGLES, 0, 3);
    });
    for (let i = 2; i >= 0; i--) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, null); } gl.useProgram(prog); gl.enable(gl.DEPTH_TEST);
  }
  // ── 보기 방식: "" = 입체, layer = 출력 층, wire = 삼각형 선 ──
  const LW = .42; // 노즐이 긋는 선 너비 (0.4 mm 노즐 기준)
  const HOW = { fdm: { h: .2, hs: [.08, .12, .16, .2, .28] }, resin: { h: .05, hs: [.025, .05, .1] } }; // 출력 방식마다 층 높이가 다르다
  const QCHECK = self !== top && /[?&](check|size)=1(&|$)/.test(location.search), QBAD = /[?&]bad=1(&|$)/.test(location.search); // 관리자 문의함에서 여는 방식: 뒤에서 검사만 · 하자 찾기를 켠 채로 보기
  const vm = { mode: "", how: "fdm", h: .2, cur: 0, fc: "", drag: false, sync: null, n: () => (info ? Math.max(1, Math.ceil(info.size[2] / vm.h - 1e-4)) : 1),
    z: () => (vm.mode === "layer" && info && vm.cur && vm.cur < vm.n() ? info.mn[2] + vm.cur * vm.h : 1e9),
    kind: () => vm.fc === "kind" || (vm.fc === "" && parts.length < 2 && !fx.some(Boolean)) };
  function drawWire(w) {
    if (!wire) { // 삼각형마다 세 모서리
      const v = gl.createVertexArray(), aP = gl.getAttribLocation(prog, "aP"), eb = (vv, pb, ix) => { gl.bindVertexArray(vv); gl.bindBuffer(gl.ARRAY_BUFFER, pb); gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 0, 0); const b = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, b); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ix, gl.STATIC_DRAW); glBufs.push(b); };
      const pairs = (get, n) => { const o = new Uint32Array(n * 2); for (let i = 0; i < n; i += 3) { const a = get(i), b = get(i + 1), c = get(i + 2), k = i * 2; o[k] = a; o[k + 1] = b; o[k + 2] = b; o[k + 3] = c; o[k + 4] = c; o[k + 5] = a; } return o; };
      const I = merge(parts.filter((p) => !fancy(p))).idx; eb(v, posB, pairs((i) => I[i], I.length));
      wire = { v, f: fx.map((f) => { if (!f) return null; const q = gl.createVertexArray(); eb(q, f.pb, pairs((i) => i, f.n)); return q; }) }; gl.bindVertexArray(null);
    }
    const px = w * .5 * zoom / Math.sqrt(Math.max(1, info.tris) / 4); // 삼각형 하나가 화면에서 차지하는 크기. 촘촘하면 옅게
    gl.uniform1i(U("uV"), 3); gl.uniform3f(U("uCol"), .06, .08, .12); gl.uniform1f(U("uA"), Math.max(.16, Math.min(.85, px / 14))); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE); gl.depthMask(false); gl.depthFunc(gl.LEQUAL);
    parts.forEach((p, i) => { if (!p.on) return; if (fx[i]) { gl.bindVertexArray(wire.f[i]); gl.drawElements(gl.LINES, fx[i].n * 2, gl.UNSIGNED_INT, 0); } else { gl.bindVertexArray(wire.v); gl.drawElements(gl.LINES, ranges[i][1] * 2, gl.UNSIGNED_INT, ranges[i][0] * 8); } });
    gl.depthFunc(gl.LESS); gl.depthMask(true); gl.disable(gl.BLEND);
  }
  // 고른 층에서 모델을 실제로 잘라, 겉벽 · 안쪽 벽 · 속 채움을 그림으로 만든다
  let cap = null;
  function capPaint() {
    const z = Math.min(info.mn[2] + (vm.cur - .5) * vm.h, info.mn[2] + info.size[2] * .99999), mx = Math.max(info.size[0], info.size[1], 1e-3), px = Math.max(64, Math.min(vm.drag ? 900 : 2048, mx / LW * 9)), k = px / mx, m = 3, W = Math.ceil(info.size[0] * k) + m * 2, H = Math.ceil(info.size[1] * k) + m * 2;
    const c = d.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d"), solid = vm.cur <= 4, kind = vm.kind(), css = (v, f) => `rgb(${v.map((x) => Math.round(Math.min(1, x * f) * 255)).join(",")})`;
    parts.forEach((p, i) => {
      if (!p.on) return; const V = p.pos, I = p.idx, seg = [], D = new Int16Array((W + 1) * H); let any = false;
      for (let t = 0; t < I.length; t += 3) {
        const A = I[t] * 3, B = I[t + 1] * 3, C = I[t + 2] * 3, a = V[A + 2] > z, b = V[B + 2] > z, e = V[C + 2] > z; if (a === b && b === e) continue;
        const o = a !== b && a !== e ? [A, B, C] : b !== a && b !== e ? [B, C, A] : [C, A, B], up = V[o[0] + 2] > z, cut = (u, v) => { const f = (z - V[u + 2]) / (V[v + 2] - V[u + 2]); return [(V[u] + (V[v] - V[u]) * f - info.mn[0]) * k + m, (V[u + 1] + (V[v + 1] - V[u + 1]) * f - info.mn[1]) * k + m]; };
        let P = cut(o[0], o[1]), Q = cut(o[0], o[2]); if (up) [P, Q] = [Q, P]; seg.push(P[0], P[1], Q[0], Q[1]);
      }
      for (let q = 0; q < seg.length; q += 4) { // 가로줄마다 안쪽인지 센다 (선이 이어져 있지 않은 파일도 된다)
        const x0 = seg[q], y0 = seg[q + 1], x1 = seg[q + 2], y1 = seg[q + 3], s = y1 > y0 ? 1 : -1, lo = Math.max(0, Math.ceil(Math.min(y0, y1) - .5)), hi2 = Math.min(H - 1, Math.ceil(Math.max(y0, y1) - .5) - 1);
        for (let y = lo; y <= hi2; y++) { const x = x0 + (x1 - x0) * (y + .5 - y0) / (y1 - y0); D[y * (W + 1) + Math.max(0, Math.min(W, Math.ceil(x - .5)))] += s; any = true; }
      }
      if (!any) return;
      const l = d.createElement("canvas"); l.width = W; l.height = H; const e = l.getContext("2d"), im = e.createImageData(W, H), u = new Uint32Array(im.data.buffer); for (let y = 0; y < H; y++) for (let x = 0, n = 0; x < W; x++) { n += D[y * (W + 1) + x]; if (n) u[y * W + x] = 0xffffffff; }
      e.putImageData(im, 0, 0); e.globalCompositeOperation = "source-atop"; let base = colOf(i).c; if (fx[i] && !p.col) { base = [.8, .8, .8]; if (p.cc) { const s = [0, 0, 0], n = p.cc.length / 3, j = Math.max(1, Math.floor(n / 4000)); let q = 0; for (let v = 0; v < n; v += j, q++) for (let w = 0; w < 3; w++) s[w] += p.cc[v * 3 + w]; base = s.map((x) => x / q / 255); } }
      const lw = LW * k, C = kind ? { bg: solid ? [.36, .22, .5] : [.3, .1, .09], in: solid ? [.62, .38, .84] : [.78, .24, .2], w: [.98, .86, .3], o: [.98, .49, .22] } : { bg: base.map((x) => x * .32), in: base.map((x) => x * .72), w: base.map((x) => x * .86), o: base };
      if (vm.how === "resin") { e.fillStyle = css(kind ? [.3, .72, .85] : base, 1); e.fillRect(0, 0, W, H); g.drawImage(l, 0, 0); return; }
      e.fillStyle = css(C.bg, 1); e.fillRect(0, 0, W, H); e.strokeStyle = css(C.in, 1); e.lineWidth = lw * .86; e.beginPath();
      const gap = solid ? lw * Math.SQRT2 : LW * 2 / .15 * k * Math.SQRT2, odd = vm.cur % 2; for (let x = -H; x < W + H; x += gap) { if (!solid || odd) { e.moveTo(x, 0); e.lineTo(x + H, H); } if (!solid || !odd) { e.moveTo(x, 0); e.lineTo(x - H, H); } } e.stroke(); // 속 채움 15% 격자 (바닥 네 층은 꽉 채움)
      const path = new Path2D(); for (let q = 0; q < seg.length; q += 4) { path.moveTo(seg[q], seg[q + 1]); path.lineTo(seg[q + 2], seg[q + 3]); } e.lineCap = "round";
      for (let n = 3; n > 0; n--) { e.lineWidth = lw * 2 * n; e.strokeStyle = css(n === 1 ? C.o : C.w, .5); e.stroke(path); e.lineWidth = lw * 2 * (n - .12); e.strokeStyle = css(n === 1 ? C.o : C.w, 1); e.stroke(path); } // 벽 세 줄
      g.drawImage(l, 0, 0);
    });
    const x0 = info.mn[0] - m / k, y0 = info.mn[1] - m / k, x1 = x0 + W / k, y1 = y0 + H / k, h = info.mn[2] + vm.cur * vm.h; return { c, q: new Float32Array([x0, y0, h, 0, 0, x1, y0, h, 1, 0, x0, y1, h, 0, 1, x1, y1, h, 1, 1]) };
  }
  function drawCap(uV) {
    if (vm.z() > 1e8) return; const key = [vm.how, vm.cur, vm.h, vm.drag, vm.kind(), glGen, info.mn, info.size, parts.map((p, i) => (p.on ? colOf(i).c : 0))].join("|");
    if (!cap || cap.gen !== glGen) { cap = { gen: glGen, t: gl.createTexture(), b: gl.createBuffer(), v: gl.createVertexArray() }; gl.bindVertexArray(cap.v); gl.bindBuffer(gl.ARRAY_BUFFER, cap.b); const aP = gl.getAttribLocation(prog, "aP"), aT = gl.getAttribLocation(prog, "aT"); gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 20, 0); gl.enableVertexAttribArray(aT); gl.vertexAttribPointer(aT, 2, gl.FLOAT, false, 20, 12); }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, cap.t);
    if (cap.key !== key) { cap.key = key; const { c, q } = capPaint(); gl.bindBuffer(gl.ARRAY_BUFFER, cap.b); gl.bufferData(gl.ARRAY_BUFFER, q, gl.DYNAMIC_DRAW); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); }
    gl.uniform1i(uV, 2); gl.uniform1f(U("uZc"), 1e9); gl.uniform1i(U("uM"), 2); gl.uniform1f(U("uDim"), 0); gl.uniform1f(U("uA"), 1); gl.uniform3f(U("uCol"), 1, 1, 1); gl.bindVertexArray(cap.v); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }
  function draw() {
    raf = 0; if (!info) { if (dm.over) dm.over(); return; } if (!gl) return draw2d(); if (gl.isContextLost()) return;
    if (xt.was && !xt.old) xt.was.draw();
    const r = xt.res || Math.min(devicePixelRatio || 1, 2), w = Math.round(cv.clientWidth * r), h = Math.round(cv.clientHeight * r);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const post = target(w, h), layer = vm.mode === "layer", line = vm.mode === "wire"; gl.bindFramebuffer(gl.FRAMEBUFFER, post ? rt.ms : null);
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
    gl.useProgram(prog);
    const box = scene(); gl.uniform3fv(U("uC"), box.mn.map((v, k) => v + box.size[k] / 2)); gl.uniform1f(U("uS"), 2 / Math.max(1e-6, Math.hypot(...box.size))); gl.uniform1f(U("uZm"), zoom); gl.uniform2f(U("uPan"), ox, oy);
    const uV = U("uV"), skin = () => { gl.uniform1i(uV, layer ? 1 : 0); gl.uniform1f(U("uZc"), vm.z()); }; gl.uniform1f(U("uH"), vm.h); gl.uniform1f(U("uZ0"), info.mn[2]); gl.uniform1i(U("uFc"), vm.kind() ? 1 : 0); gl.uniform1i(U("uRz"), vm.how === "resin" ? 1 : 0); skin();
    gl.uniform1f(U("uYaw"), yaw); gl.uniform1f(U("uPitch"), pitch); gl.uniform1f(U("uL"), camL()); const sd = shade(); gl.uniform1f(U("uDk"), sd[0]); gl.uniform1f(U("uHz"), sd[1]); gl.uniform1f(U("uAsp"), w / h); gl.uniform1i(U("uTex"), 0); gl.uniform4fv(U("uCut"), cutPlane());
    const mt = vm.mode === "" ? XM[xt.mt] : null, uMt = U("uMt"), alp = (i) => (mt ? mt.a || 1 : colOf(i).a); gl.uniform1i(uMt, mt ? mt.k : 0);
    const one = (i) => {
      const c = mt ? mt.c : colOf(i).c, a = alp(i), f = fx[i], p = parts[i]; gl.uniform1f(U("uDim"), hi < 0 || hi === i ? 0 : 1); gl.uniform1f(U("uA"), a);
      if (f) { // 파일 색 · 그림 (사람이 색을 고르면 그 한 색으로)
        const mode = p.col || mt ? 0 : f.m; gl.uniform1i(U("uM"), mode); gl.uniform3fv(U("uCol"), p.col || mt ? c : mode & 2 && p.tint ? p.tint : [1, 1, 1]);
        if (mode & 2) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, f.tex); }
        gl.bindVertexArray(f.vao); gl.drawArrays(gl.TRIANGLES, 0, f.n); return; }
      gl.uniform1i(U("uM"), 0); gl.uniform3fv(U("uCol"), c); gl.bindVertexArray(vao); gl.drawElements(gl.TRIANGLES, ranges[i][1], gl.UNSIGNED_INT, ranges[i][0] * 4);
    };
    // 불투명한 부품을 먼저, 투명한 부품(투명 커버 등)은 나중에 겹쳐 그린다
    if (line) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1); }
    parts.forEach((p, i) => { if (p.on && alp(i) >= 1) one(i); }); gl.uniform1i(uMt, 0);
    if (line) { gl.disable(gl.POLYGON_OFFSET_FILL); drawWire(w); }
    if (layer) drawCap(uV);
    if (bad.on && bad.lines) { // 열린 모서리: 가려져 있어도 보이게 맨 앞에
      if (!bad.vao || bad.gen !== glGen) { bad.gen = glGen; bad.vao = gl.createVertexArray(); gl.bindVertexArray(bad.vao); const b = gl.createBuffer(), aP = gl.getAttribLocation(prog, "aP"); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, bad.lines, gl.STATIC_DRAW); gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 0, 0); }
      gl.uniform1i(uV, 3); gl.uniform3f(U("uCol"), 1, .16, .1); gl.uniform1f(U("uA"), 1); gl.depthFunc(gl.ALWAYS); gl.depthMask(false); gl.bindVertexArray(bad.vao); gl.drawArrays(gl.LINES, 0, bad.lines.length / 3); gl.depthMask(true); gl.depthFunc(gl.LESS);
    }
    gl.uniform1i(uV, 0); drawExtras(); gl.uniform4fv(U("uCut"), cutPlane()); skin();
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); // 화면이 비치는 정도도 맞게 쌓아야 투명한 부품이 하얗게 뜨지 않는다
    gl.uniform1i(uMt, mt ? mt.k : 0); parts.forEach((p, i) => { if (p.on && alp(i) < 1) one(i); }); gl.uniform1i(uMt, 0);
    gl.depthMask(true); gl.disable(gl.BLEND); if (post) finish(w, h, r);
    if (xt.was && !xt.old) xt.was.wipe(w, h); if (xt.old) return; // 고치기 전 모습을 옆 그림에 옮기는 중
    if (ms.over) ms.over(); if (dm.over) dm.over(); if (xt.over) xt.over();
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(draw); };
  // 손가락 하나 = 돌리기, 둘 = 벌리고 오므려 확대 · 축소
  // 확대는 60배까지, 가리키는 자리를 기준으로. 오른쪽 단추(또는 Shift)로 끌거나 두 손가락으로 밀면 옆으로 옮긴다
  const seen = () => cv.clientWidth > 0 && cv.clientHeight > 0; // 화면이 접혀 크기가 0 일 때 밀면 보는 자리가 NaN 이 되어 되돌아오지 않는다
  const zoomTo = (z, x, y) => { if (!seen() || !(z > 0)) return; const k = Math.max(.3, Math.min(60, z)) / zoom, b = cv.getBoundingClientRect(), X = x === undefined ? 0 : (x - b.left) / b.width * 2 - 1, Y = y === undefined ? 0 : 1 - (y - b.top) / b.height * 2; ox = X - (X - ox) * k; oy = Y - (Y - oy) * k; zoom *= k; if (zoom <= 1) { ox *= .7; oy *= .7; } moved = performance.now(); kick(); };
  const slide = (dx, dy) => { if (!seen()) return; const m = Math.max(1, zoom) * 1.3; ox = Math.max(-m, Math.min(m, ox + dx / cv.clientWidth * 2)); oy = Math.max(-m, Math.min(m, oy - dy / cv.clientHeight * 2)); moved = performance.now(); kick(); };
  const midOf = () => { const [a, b] = [...pts.values()]; return [(a.x + b.x) / 2, (a.y + b.y) / 2]; }; let mid2 = null;
  cv.addEventListener("contextmenu", (e) => { if (info) e.preventDefault(); });
  const pts = new Map(); let gap = 0;
  const gapOf = () => { const [a, b] = [...pts.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  cv.addEventListener("touchstart", (e) => { if (info && e.touches.length > 1 && e.cancelable) e.preventDefault(); }, { passive: false }); // 두 손가락일 때 화면이 밀리지 않게
  cv.addEventListener("pointerdown", (e) => { pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); drag = pts.size > 1 ? null : { x: e.clientX, y: e.clientY, pan: e.button > 0 || e.shiftKey }; if (e.button === 1) e.preventDefault(); gap = pts.size === 2 ? gapOf() : 0; mid2 = pts.size === 2 ? midOf() : null; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener("pointermove", (e) => {
    if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && gap && info) { const g = gapOf(); if (g > 0) { const c = midOf(); slide(c[0] - mid2[0], c[1] - mid2[1]); zoomTo(zoom * g / gap, c[0], c[1]); mid2 = c; gap = g; } return; }
    if (!drag) return; moved = performance.now(); if (drag.pan) { slide(e.clientX - drag.x, e.clientY - drag.y); drag.x = e.clientX; drag.y = e.clientY; return; } flat = flat > .02 ? flat * .8 : 0; yaw += (e.clientX - drag.x) * 0.01; pitch = Math.max(-1.4, Math.min(1.4, pitch + (e.clientY - drag.y) * 0.008)); drag = { x: e.clientX, y: e.clientY }; kick(); });
  const up = (e) => { pts.delete(e.pointerId); drag = null; gap = 0; }; cv.addEventListener("pointerup", up); cv.addEventListener("pointercancel", up);
  cv.addEventListener("wheel", (e) => { if (!info) return; e.preventDefault(); zoomTo(zoom * Math.exp(-e.deltaY * 0.0012), e.clientX, e.clientY); }, { passive: false });
  addEventListener("resize", kick);
  // 화면 좌표 ↔ 모델 좌표는 위 꼭짓점 셰이더와 똑같이 계산한다 (셰이더를 고치면 여기도 같이)
  const camK = (b = scene()) => ({ c: b.mn.map((v, k) => v + b.size[k] / 2), s: 2 / Math.max(1e-6, Math.hypot(...b.size)), L: camL(), f: .8 * camL() * zoom, cy: Math.cos(yaw), sy: Math.sin(yaw), cp: Math.cos(pitch), sp: Math.sin(pitch), w: cv.clientWidth, h: cv.clientHeight, asp: cv.clientWidth / Math.max(1, cv.clientHeight) });
  const toScreen = (K, x, y, z) => {
    const a = (x - K.c[0]) * K.s, b = (z - K.c[2]) * K.s, e = -(y - K.c[1]) * K.s, X = K.cy * a + K.sy * e, Z1 = K.cy * e - K.sy * a, Y = K.cp * b - K.sp * Z1, D = K.L - (K.sp * b + K.cp * Z1), f = K.f;
    return [(X * f / Math.max(K.asp, 1) / D + ox + 1) * K.w / 2, (1 - oy - Y * f * Math.min(K.asp, 1) / D) * K.h / 2, D];
  };
  function pickAt(px, py, face) { // 누른 자리의 겉면 점. 가까이에 꼭짓점이 있으면 그 꼭짓점에 붙인다 (모서리 · 구멍 가장자리를 정확히 재려고)
    const K = camK(), P = cutPlane(), kept = (x, y, z) => P[0] * x + P[1] * y + P[2] * z <= P[3] + 1e-6 && z <= vm.z() + 1e-6;
    const inv = (X, Y, Z) => { const b = K.cp * Y + K.sp * Z, Z1 = K.cp * Z - K.sp * Y, a = K.cy * X - K.sy * Z1, e = K.sy * X + K.cy * Z1; return [a / K.s, -e / K.s, b / K.s]; };
    const q = inv(0, 0, K.L), f = K.f, o = q.map((v, k) => v + K.c[k]), dir = inv((px / K.w * 2 - 1 - ox) * Math.max(K.asp, 1) / f, (1 - py / K.h * 2 - oy) / f / Math.min(K.asp, 1), -1);
    let best = Infinity, bn = null, bt = null;
    for (const p of parts) if (p.on) {
      const V = p.pos, I = p.idx;
      for (let i = 0; i < I.length; i += 3) {
        const A = I[i] * 3, B = I[i + 1] * 3, C = I[i + 2] * 3, ax = V[A], ay = V[A + 1], az = V[A + 2], e1 = V[B] - ax, e2 = V[B + 1] - ay, e3 = V[B + 2] - az, f1 = V[C] - ax, f2 = V[C + 1] - ay, f3 = V[C + 2] - az;
        const h1 = dir[1] * f3 - dir[2] * f2, h2 = dir[2] * f1 - dir[0] * f3, h3 = dir[0] * f2 - dir[1] * f1, det = e1 * h1 + e2 * h2 + e3 * h3; if (!det) continue;
        const s1 = o[0] - ax, s2 = o[1] - ay, s3 = o[2] - az, u = (s1 * h1 + s2 * h2 + s3 * h3) / det; if (u < 0 || u > 1) continue;
        const q1 = s2 * e3 - s3 * e2, q2 = s3 * e1 - s1 * e3, q3 = s1 * e2 - s2 * e1, v = (dir[0] * q1 + dir[1] * q2 + dir[2] * q3) / det; if (v < 0 || u + v > 1) continue;
        const t = (f1 * q1 + f2 * q2 + f3 * q3) / det; if (t > 1e-6 && t < best && kept(o[0] + dir[0] * t, o[1] + dir[1] * t, o[2] + dir[2] * t)) { best = t; bn = [e2 * f3 - e3 * f2, e3 * f1 - e1 * f3, e1 * f2 - e2 * f1]; bt = [p, i, u, v]; }
      }
    }
    if (face) { if (!bn) return null; const l = Math.hypot(...bn) * (bn[0] * dir[0] + bn[1] * dir[1] + bn[2] * dir[2] > 0 ? -1 : 1) || 1; return { p: o.map((v, k) => v + dir[k] * best), n: bn.map((v) => v / l), q: bt[0], ix: bt[0].idx, i: bt[1], u: bt[2], v: bt[3], s: l < 0 ? -1 : 1 }; } // n = 보는 쪽을 향한 겉면 방향
    let hit = best < Infinity ? o.map((v, k) => v + dir[k] * best) : null, near = 14, snap = null; // best = 카메라에서의 깊이
    for (const p of parts) if (p.on) for (let i = 0, V = p.pos; i < V.length; i += 3) {
      if (!kept(V[i], V[i + 1], V[i + 2])) continue;
      const S = toScreen(K, V[i], V[i + 1], V[i + 2]); const e = Math.hypot(S[0] - px, S[1] - py); if (e >= near || (hit && S[2] > best + 0.01 + e * 8 / K.h / Math.max(1, zoom))) continue; // 겉면이 비스듬할수록 깊이가 달라지므로 화면 거리만큼 봐준다. 뒤에 숨은 점은 빠진다
      const g = e + (hit ? 0 : S[2] * 2); if (g < near) { near = g; snap = [V[i], V[i + 1], V[i + 2]]; }
    }
    return snap || hit;
  }
  function wallAt({ p, n }) { // 그 자리에서 안쪽으로 곧게 들어가 맞은편 면까지의 거리
    const P = cutPlane(), D = n.map((v) => -v), S = Math.hypot(...info.size), o = p.map((v, k) => v + D[k] * S * 1e-6); let best = Infinity;
    for (const q of parts) if (q.on) for (let i = 0, V = q.pos, I = q.idx; i < I.length; i += 3) {
      const A = I[i] * 3, B = I[i + 1] * 3, C = I[i + 2] * 3, ax = V[A], ay = V[A + 1], az = V[A + 2], e1 = V[B] - ax, e2 = V[B + 1] - ay, e3 = V[B + 2] - az, f1 = V[C] - ax, f2 = V[C + 1] - ay, f3 = V[C + 2] - az;
      const h1 = D[1] * f3 - D[2] * f2, h2 = D[2] * f1 - D[0] * f3, h3 = D[0] * f2 - D[1] * f1, det = e1 * h1 + e2 * h2 + e3 * h3; if (Math.abs(det) < 1e-14) continue;
      const s1 = o[0] - ax, s2 = o[1] - ay, s3 = o[2] - az, u = (s1 * h1 + s2 * h2 + s3 * h3) / det; if (u < -1e-7 || u > 1 + 1e-7) continue;
      const q1 = s2 * e3 - s3 * e2, q2 = s3 * e1 - s1 * e3, q3 = s1 * e2 - s2 * e1, v = (D[0] * q1 + D[1] * q2 + D[2] * q3) / det; if (v < -1e-7 || u + v > 1 + 1e-7) continue;
      const t = (f1 * q1 + f2 * q2 + f3 * q3) / det; if (t > S * 1e-5 && t < best) best = t;
    }
    return best < Infinity ? best : null;
  }
  const faces2 = ([a, b], [n, m]) => { // 고른 두 면: 나란하면 간격, 아니면 각도
    const c = n.reduce((s, v, k) => s + v * m[k], 0), turn = Math.acos(Math.max(-1, Math.min(1, c))) * 180 / Math.PI;
    if (turn < 1 || turn > 179) { const g = n.reduce((s, v, k) => s + v * (b[k] - a[k]), 0); return { gap: Math.abs(g), to: a.map((v, k) => v + n[k] * g) }; }
    return { turn, deg: 180 - turn };
  };
  const circle3 = ([a, b, c]) => { // 세 점을 지나는 원
    const u = b.map((v, k) => v - a[k]), v = c.map((x, k) => x - a[k]), X = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], L2 = (p) => p[0] * p[0] + p[1] * p[1] + p[2] * p[2];
    const n = X(u, v), m = 2 * L2(n); if (m < 1e-9 * L2(u) * L2(v) || !m) return null;
    const t1 = X(n, u).map((x) => x * L2(v)), t2 = X(v, n).map((x) => x * L2(u)), o = t1.map((x, k) => (x + t2[k]) / m);
    return { c: o.map((x, k) => x + a[k]), r: Math.sqrt(L2(o)), u: u.map((x) => x / Math.sqrt(L2(u))), n: n.map((x) => x / Math.sqrt(L2(n))) };
  };
  if (TIDY || /\/3d-(viewer|converter)\//.test(location.pathname)) {
    const T = EN ? { bar: "Measure and section", d: "Distance", o: "Hole diameter", w: "Wall thickness", f: "Between two faces", w0: "Click a surface. We measure straight in to the opposite side.", wN: "Could not find an opposite surface here.", wR: "Wall", wT: " Under 1.5 mm may break or not print.", f0: "Click two faces, one after the other.", f1: "Now click the second face.", fG: "Gap between the faces", fS: "Both points are on the same flat level. Pick another face.", fA: (a, b) => `Angle between the faces ${a}° (bend ${b}°)`, s: "Section view", in: "Zoom in", out: "Zoom out", ax: "Cut direction", pos: "Cut position", first: "Open a file first.", d0: "Click two points on the model. Corners and hole edges snap.", d1: "Now click the second point.", o0: "Click three points on the edge of a hole or circle.", more: (n) => `${n} more point${n > 1 ? "s" : ""}.`, line: "Those points are on one line. Click three points spread around the edge.", dist: "Distance", dia: "Diameter", rad: "radius", miss: "Click on the model surface." }
      : { bar: "치수 재기와 단면 보기", d: "거리 재기", o: "구멍 지름", w: "벽 두께", f: "면과 면", w0: "두께가 궁금한 겉면을 눌러 주세요. 안쪽으로 곧게 들어가 맞은편 면까지 잽니다.", wN: "이 자리에서는 맞은편 면을 찾지 못했습니다.", wR: "벽 두께", wT: " 1.5 mm보다 얇으면 부러지거나 출력되지 않을 수 있습니다.", f0: "면 두 곳을 차례로 눌러 주세요. 나란한 면은 간격, 기울어진 면은 각도를 알려 드립니다.", f1: "두 번째 면을 눌러 주세요.", fG: "면 사이 간격", fS: "두 곳이 같은 높이의 면입니다. 다른 면을 눌러 주세요.", fA: (a, b) => `두 면 사이 각도 ${a}° (꺾인 각 ${b}°)`, s: "단면 보기", in: "확대", out: "축소", ax: "자르는 방향", pos: "자르는 위치", first: "파일을 먼저 열어 주세요.", d0: "모델에서 두 점을 눌러 주세요. 모서리와 구멍 가장자리에는 저절로 붙습니다.", d1: "두 번째 점을 눌러 주세요.", o0: "구멍이나 원의 가장자리에서 세 점을 눌러 주세요.", more: (n) => `${n}점 더 눌러 주세요.`, line: "세 점이 한 줄에 있습니다. 가장자리를 따라 떨어진 세 점을 눌러 주세요.", dist: "거리", dia: "지름", rad: "반지름", miss: "모델 겉면을 눌러 주세요." };
    const bar = d.createElement("div"); bar.className = "tl__ms"; bar.setAttribute("role", "group"); bar.setAttribute("aria-label", T.bar);
    bar.innerHTML = `<div class="tl__msb"><button type="button" data-m="d" aria-pressed="false">${T.d}</button><button type="button" data-m="o" aria-pressed="false">${T.o}</button><button type="button" data-m="w" aria-pressed="false">${T.w}</button><button type="button" data-m="f" aria-pressed="false">${T.f}</button><button type="button" data-sec aria-pressed="false">${T.s}</button><button type="button" data-z="1.3" aria-label="${T.in}">+</button><button type="button" data-z="0.77" aria-label="${T.out}">−</button></div>
      <div class="tl__msc" hidden><select aria-label="${T.ax}"><option value="0">X</option><option value="1">Y</option><option value="2">Z</option></select><input type="range" min="1" max="99" value="50" aria-label="${T.pos}"></div>
      <p class="tl__mso" role="status" aria-live="polite" hidden></p>`;
    const view = root.querySelector(".tl__view"), out = bar.querySelector(".tl__mso"), secB = bar.querySelector("[data-sec]"), secC = bar.querySelector(".tl__msc"), sel = secC.querySelector("select"), rng = secC.querySelector("input"), modeB = [...bar.querySelectorAll("[data-m]")];
    view.after(bar);
    const NS = "http://www.w3.org/2000/svg", ov = d.createElementNS(NS, "svg"); ov.setAttribute("class", "tl__ov"); ov.setAttribute("aria-hidden", "true"); view.appendChild(ov);
    const el = (n, a) => { const e = d.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); ov.appendChild(e); return e; }, need = () => (ms.mode === "o" ? 3 : ms.mode === "w" ? 1 : 2), deg = (v) => fmt(v, 1);
    const face = () => { ms.sg = [-Math.sin(yaw) * Math.cos(pitch), -Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch)][ms.ax] < 0 ? -1 : 1; }; // 카메라 쪽 절반을 잘라 낸다
    const hush = () => { if (nudgeEl) nudgeEl.remove(); }; // 견적 안내 카드가 휴대폰에서 3D 화면을 가리지 않게
    const tell = (t) => { out.textContent = t; out.hidden = !t; };
    function report(bad) {
      const n = ms.pts.length, P = ms.pts; if (!ms.mode) return tell("");
      if (!info) return tell(T.first); if (bad) return tell(T.miss);
      if (ms.mode === "d") { if (n < 2) return tell(n ? T.d1 : T.d0); const v = P[1].map((x, k) => Math.abs(x - P[0][k])); return tell(`${T.dist} ${lenX(Math.hypot(...v))} (X ${lenX(v[0])} · Y ${lenX(v[1])} · Z ${lenX(v[2])})`); }
      if (ms.mode === "w") return tell(!n ? T.w0 : ms.wall ? `${T.wR} ${lenX(ms.wall)}.${ms.wall < 1.5 ? T.wT : ""}` : T.wN);
      if (ms.mode === "f") { if (n < 2) return tell(n ? T.f1 : T.f0); const r = faces2(P, ms.nm); return tell(r.to ? (r.gap < .005 ? T.fS : `${T.fG} ${lenX(r.gap)}`) : T.fA(deg(r.deg), deg(r.turn))); }
      if (n < 3) return tell(n ? T.more(3 - n) : T.o0); const c = circle3(P); tell(c ? `${T.dia} ${lenX(c.r * 2)} (${T.rad} ${lenX(c.r)})` : T.line);
    }
    ms.over = () => {
      ov.textContent = ""; if (!ms.pts.length || !info) return;
      const K = camK(), S = (p) => toScreen(K, ...p), Q = ms.pts.map(S); ov.setAttribute("viewBox", `0 0 ${K.w} ${K.h}`); let at = null, txt = "";
      if (ms.mode === "d" && Q.length === 2) { el("line", { x1: Q[0][0], y1: Q[0][1], x2: Q[1][0], y2: Q[1][1] }); at = [(Q[0][0] + Q[1][0]) / 2, (Q[0][1] + Q[1][1]) / 2]; txt = lenX(Math.hypot(...ms.pts[1].map((x, k) => x - ms.pts[0][k]))); }
      const c = ms.mode === "o" && Q.length === 3 && circle3(ms.pts);
      if (c) { const w = [c.n[1] * c.u[2] - c.n[2] * c.u[1], c.n[2] * c.u[0] - c.n[0] * c.u[2], c.n[0] * c.u[1] - c.n[1] * c.u[0]], pt = []; for (let i = 0; i <= 48; i++) { const t = i / 24 * Math.PI, g = S(c.c.map((x, k) => x + c.r * (Math.cos(t) * c.u[k] + Math.sin(t) * w[k]))); pt.push(g[0].toFixed(1) + "," + g[1].toFixed(1)); } el("polyline", { points: pt.join(" ") }); at = S(c.c); txt = `Ø ${lenX(c.r * 2)}`; }
      const cut = (a, b, t) => { const A = S(a), B = S(b); el("line", { x1: A[0], y1: A[1], x2: B[0], y2: B[1] }); if (t) { at = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]; txt = t; } };
      if (ms.mode === "w" && Q.length && ms.wall) { const b = ms.pts[0].map((v, k) => v - ms.nm[0][k] * ms.wall); cut(ms.pts[0], b, lenX(ms.wall)); Q.push(S(b)); }
      if (ms.mode === "f") { // 고른 면이 보이게 그 면 위에 동그라미를 눕혀 그린다
        ms.pts.forEach((p, i) => { const n = ms.nm[i], u = Math.abs(n[2]) < .9 ? [-n[1], n[0], 0] : [0, -n[2], n[1]], l = Math.hypot(...u), U1 = u.map((v) => v / l), W1 = [n[1] * U1[2] - n[2] * U1[1], n[2] * U1[0] - n[0] * U1[2], n[0] * U1[1] - n[1] * U1[0]], R = Math.hypot(...info.size) * .045 / Math.max(1, zoom), pt = [];
          for (let k = 0; k <= 32; k++) { const t = k / 16 * Math.PI, g = S(p.map((v, j) => v + R * (Math.cos(t) * U1[j] + Math.sin(t) * W1[j]))); pt.push(g[0].toFixed(1) + "," + g[1].toFixed(1)); } el("polyline", { points: pt.join(" "), class: "is-face" }); });
        if (Q.length === 2) { const r = faces2(ms.pts, ms.nm); if (r.to) { if (r.gap >= .005) cut(ms.pts[0], r.to, lenX(r.gap)); } else cut(...ms.pts, deg(r.deg) + "°"); }
      }
      for (const g of Q) el("circle", { cx: g[0], cy: g[1], r: 5 });
      if (at) { const t = el("text", { x: Math.max(50, Math.min(K.w - 50, at[0])), y: Math.max(20, at[1] - 12), "text-anchor": "middle" }); t.textContent = txt; }
    };
    ms.sync = () => { const cutting = ms.cut < 1; secB.setAttribute("aria-pressed", cutting); secC.hidden = !cutting; report(); };
    modeB.forEach((b) => b.addEventListener("click", () => { ms.mode = ms.mode === b.dataset.m ? "" : b.dataset.m; if (ms.mode && xt.mk) xt.mkSet(false); hush(); ms.pts = []; modeB.forEach((x) => x.setAttribute("aria-pressed", ms.mode === x.dataset.m)); view.classList.toggle("is-ms", !!ms.mode); report(); kick(); }));
    ms.stop = () => { if (ms.mode) modeB.find((b) => b.dataset.m === ms.mode).click(); };
    secB.addEventListener("click", () => { if (!info) { tell(T.first); return; } ms.cut = ms.cut < 1 ? 1 : rng.value / 100; face(); hush(); ms.pts = []; ms.sync(); kick(); });
    sel.addEventListener("change", () => { ms.ax = +sel.value; face(); ms.pts = []; report(); kick(); });
    rng.addEventListener("input", () => { ms.cut = rng.value / 100; kick(); });
    bar.querySelectorAll("[data-z]").forEach((b) => b.addEventListener("click", () => { zoomTo(zoom * +b.dataset.z); }));
    let dn = null; cv.addEventListener("pointerdown", (e) => { dn = [e.clientX, e.clientY]; });
    cv.addEventListener("pointerup", (e) => {
      if (!ms.mode || !info || !dn || e.button > 0 || Math.hypot(e.clientX - dn[0], e.clientY - dn[1]) > 5) return;
      const b = cv.getBoundingClientRect(), onFace = ms.mode === "w" || ms.mode === "f", hit = pickAt(e.clientX - b.left, e.clientY - b.top, onFace), p = onFace && hit ? hit.p : hit; if (!p) return report(true);
      if (ms.pts.length >= need()) ms.pts = []; if (!ms.pts.length) ms.nm = []; ms.pts.push(p); if (onFace) ms.nm.push(hit.n); if (ms.mode === "w") ms.wall = wallAt(hit); report(); kick();
    });
  }

  // ── 치수선 · 바닥 눈금 · 앞/옆/위 보기 · 실물 크기 비교 · 얇은 벽 표시 (3D 화면이 있는 모든 도구) ──────────
  const dm = { on: true, unit: "mm", ref: "", lim: 1.5, thin: false, job: 0, vx: [], box: null };
  try { if (localStorage.getItem("p3-unit") === "cm") dm.unit = "cm"; } catch (e) {}
  const len = (v) => (dm.unit === "cm" ? `${fmt(v / 10, 2)} cm` : `${fmt(v, 1)} mm`); // 화면에 보이는 길이 (고른 단위로)
  const lenX = (v) => (dm.unit === "cm" ? `${fmt(v / 10, 3)} cm` : `${fmt(v, 2)} mm`); // 직접 잰 값은 한 자리 더
  // 비교할 물건: 기본은 없음. 실제 크기(mm)로 모델 오른쪽에 세워 둔다. 휴대폰은 회사마다 달라 6.1인치 안팎의 보통 크기
  const slab = (w, h, t, r, x, z, y, col, n = 10) => { // 모서리가 둥근 판 (가운데 x, 바닥 z, 앞면 y)
    const e = []; for (const [cx, cz, a0] of [[w / 2 - r, h - r, 0], [r - w / 2, h - r, 1], [r - w / 2, r, 2], [w / 2 - r, r, 3]]) for (let i = 0; i <= n; i++) { const a = (a0 + i / n) * Math.PI / 2; e.push([x + cx + r * Math.cos(a), z + cz + r * Math.sin(a)]); }
    const N = e.length, pos = [x, y, z + h / 2, x, y + t, z + h / 2], idx = []; for (const q of e) pos.push(q[0], y, q[1]); for (const q of e) pos.push(q[0], y + t, q[1]);
    for (let i = 0; i < N; i++) { const j = (i + 1) % N, a = 2 + i, b = 2 + j; idx.push(0, a, b, 1, b + N, a + N, a, a + N, b + N, a, b + N, b); }
    return { pos, idx, col };
  };
  const spin = (prof, x, y, z, col, n = 28, sy = 1) => { // 옆모습을 돌려 만든 모양 (사람)
    const pos = [], idx = []; for (const [r, h] of prof) for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2; pos.push(x + r * Math.cos(a), y + r * sy * Math.sin(a), z + h); }
    for (let k = 0; k < prof.length - 1; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = k * n + i, b = k * n + j; idx.push(a, b, b + n, a, b + n, a + n); }
    return { pos, idx, col };
  };
  const REFS = {
    coin: { n: EN ? "500 won coin" : "500원 동전", s: EN ? "26.5 mm across" : "지름 26.5 mm", w: 26.5, h: 26.5, t: 2, f: (x, z, y) => [slab(26.5, 26.5, 2, 13.25, x, z, y, [.74, .75, .77], 16), slab(23.5, 23.5, .3, 11.75, x, z + 1.5, y - .3, [.82, .83, .85], 16)] },
    card: { n: EN ? "Credit card" : "신용카드", s: "85.6 × 54 mm", w: 85.6, h: 53.98, t: .76, f: (x, z, y) => [slab(85.6, 53.98, .76, 3.2, x, z, y, [.2, .27, .4]), slab(12, 9.5, .3, 1.5, x - 26, z + 24, y - .3, [.85, .7, .35])] },
    phone: { n: EN ? "Smartphone" : "휴대폰", s: EN ? "about 147 × 72 mm" : "약 147 × 72 mm", w: 71.5, h: 146.6, t: 7.8, f: (x, z, y) => [slab(71.5, 146.6, 7.8, 10, x, z, y, [.16, .17, .19]), slab(66.5, 141.6, .4, 8, x, z + 2.5, y - .4, [.55, .63, .74])] },
    a4: { n: EN ? "A4 paper" : "A4 용지", s: "210 × 297 mm", w: 210, h: 297, t: .6, f: (x, z, y) => [slab(210, 297, .6, .5, x, z, y, [.97, .97, .96], 1)] },
    man: { n: EN ? "Person" : "사람", s: EN ? "170 cm tall" : "키 170 cm", w: 440, h: 1700, t: 440, f: (x, z, y) => {
      const c = [.45, .5, .58], ball = (r, h, e = 1) => { const a = []; for (let i = 0; i <= 10; i++) { const t = -Math.PI / 2 + i / 10 * Math.PI; a.push([r * Math.cos(t), h + r * e * Math.sin(t)]); } return a; }, Y = y + 220;
      const leg = (s) => spin([[0, 0], [62, 0], [58, 60], [52, 120], [66, 420], [62, 480], [86, 800], [80, 880], [0, 900]], x + s * 88, Y, z, c), arm = (s) => spin([[0, 700], [34, 715], [38, 780], [34, 900], [46, 1080], [58, 1340], [48, 1395], [0, 1415]], x + s * 235, Y, z, c);
      return [leg(-1), leg(1), arm(-1), arm(1), spin([[0, 800], [165, 810], [172, 900], [145, 1070], [195, 1300], [200, 1370], [150, 1420], [62, 1450], [54, 1520], [0, 1520]], x, Y, z, c, 32, .62), spin(ball(92, 1582, 1.28), x, Y, z, c)];
    } },
  };
  let refBox = null, refParts = [], thinParts = [];
  const scene = () => { // 화면에 맞출 범위: 모델 + 비교하는 물건
    if (!refBox) return info; const mn = info.mn.map((v, k) => Math.min(v, refBox.mn[k])), mx = info.mn.map((v, k) => Math.max(v + info.size[k], refBox.mx[k]));
    return { mn, size: mx.map((v, k) => v - mn[k]) };
  };
  const extras = () => refParts.concat(thinParts, bad.on ? bad.parts : [], xt.was && !xt.old ? xt.was.add : []);
  // 하자 찾기 결과: types = [{ k, at: [{ c, n, r }], … }], lines = 열린 모서리 선, parts = 뒤집힌 면(보라)
  const bad = { on: false, types: [], lines: null, parts: [], cur: null, job: 0 };
  function placeRef() {
    const R = REFS[dm.ref]; refParts = []; refBox = null; if (!R || !info) return;
    const w = info.size[0], x = info.mn[0] + w + Math.max(R.w * .18, w * .1) + R.w / 2, y = info.mn[1] + info.size[1] / 2 - R.t / 2, z = info.mn[2];
    refParts = R.f(x, z, y).map((p) => ({ pos: new Float32Array(p.pos), idx: new Uint32Array(p.idx), col: p.col }));
    refBox = { mn: [x - R.w / 2, y - .5, z], mx: [x + R.w / 2, y + R.t, z + R.h] };
  }
  function drawExtras() { // 비교하는 물건과 얇은 곳(빨강)을 모델과 같은 깊이로 그린다
    for (const p of extras()) {
      if (!p.vao || p.gen !== glGen) {
        p.gen = glGen; p.vao = gl.createVertexArray(); gl.bindVertexArray(p.vao); p.bufs = [gl.createBuffer(), gl.createBuffer()]; const aP = gl.getAttribLocation(prog, "aP");
        gl.bindBuffer(gl.ARRAY_BUFFER, p.bufs[0]); gl.bufferData(gl.ARRAY_BUFFER, p.pos, gl.STATIC_DRAW); gl.enableVertexAttribArray(aP); gl.vertexAttribPointer(aP, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, p.bufs[1]); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, p.idx, gl.STATIC_DRAW);
      }
      gl.uniform1i(U("uM"), 0); gl.uniform1f(U("uDim"), 0); gl.uniform1f(U("uA"), 1); gl.uniform3fv(U("uCol"), p.col); gl.uniform4fv(U("uCut"), p.thin ? cutPlane() : [0, 0, 0, 1]);
      if (p.thin) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -2); gl.depthFunc(gl.LEQUAL); }
      gl.bindVertexArray(p.vao); gl.drawElements(gl.TRIANGLES, p.idx.length, gl.UNSIGNED_INT, 0);
      if (p.thin) { gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthFunc(gl.LESS); }
    }
  }
  const dropGl = (list) => { if (gl) for (const p of list) if (p.vao && p.gen === glGen) { gl.deleteVertexArray(p.vao); p.bufs.forEach((b) => gl.deleteBuffer(b)); p.vao = null; } };

  // 얇은 벽: 겉면을 잘게 나눠 안쪽으로 곧게 들어갔을 때 맞은편 면까지의 거리를 잰다 (lim 보다 두꺼운 곳은 재지 않음)
  async function findThin(lim, live) {
    const out = [], T = lim; let total = 0, tick = performance.now();
    const rest = async (force) => { if (force || performance.now() - tick > 24) { await new Promise((r) => setTimeout(r)); tick = performance.now(); } return live(); };
    for (const p of chosen()) {
      const V = p.pos, I = p.idx, nt = I.length / 3; if (!nt) continue;
      const b = { mn: [Infinity, Infinity, Infinity], mx: [-Infinity, -Infinity, -Infinity] }; let vol = 0;
      for (let i = 0; i < V.length; i++) { const k = i % 3; if (V[i] < b.mn[k]) b.mn[k] = V[i]; if (V[i] > b.mx[k]) b.mx[k] = V[i]; }
      for (let i = 0; i < I.length; i += 3) { const a = I[i] * 3, c = I[i + 1] * 3, e = I[i + 2] * 3; vol += V[a] * (V[c + 1] * V[e + 2] - V[c + 2] * V[e + 1]) - V[a + 1] * (V[c] * V[e + 2] - V[c + 2] * V[e]) + V[a + 2] * (V[c] * V[e + 1] - V[c + 1] * V[e]); }
      if (!(await rest())) return null;
      const side = b.mx.map((v, k) => v - b.mn[k]), mxs = Math.max(...side, 1e-6), flip = vol < 0 ? -1 : 1;
      const edge = (i) => { const a = I[i] * 3, c = I[i + 1] * 3, e = I[i + 2] * 3; return Math.sqrt(Math.max((V[a] - V[c]) ** 2 + (V[a + 1] - V[c + 1]) ** 2 + (V[a + 2] - V[c + 2]) ** 2, (V[e] - V[c]) ** 2 + (V[e + 1] - V[c + 1]) ** 2 + (V[e + 2] - V[c + 2]) ** 2, (V[a] - V[e]) ** 2 + (V[a + 1] - V[e + 1]) ** 2 + (V[a + 2] - V[e + 2]) ** 2)); };
      // 큰 삼각형은 h 보다 작게 나눈다. 조각이 너무 많아지면 h 를 키운다
      const cap = Math.max(4e5, nt * 1.05); let h = Math.max(mxs / 110, Math.min(T, mxs / 40)), cnt = 0;
      for (let k = 0; k < 24; k++) { cnt = 0; for (let i = 0; i < I.length && cnt <= cap; i += 3) { const n = Math.min(160, Math.ceil(edge(i) / h)) || 1; cnt += n * n; } if (cnt <= cap) break; h *= 1.35; if (!(await rest())) return null; }
      const S = new Float32Array(cnt * 9); let q = 0;
      for (let i = 0; i < I.length; i += 3) {
        const a = I[i] * 3, c = I[i + 1] * 3, e = I[i + 2] * 3, n = Math.min(160, Math.ceil(edge(i) / h)) || 1; if (q + n * n * 9 > S.length) break;
        const pt = (u, v) => { for (let k = 0; k < 3; k++) S[q++] = V[a + k] + (V[c + k] - V[a + k]) * u / n + (V[e + k] - V[a + k]) * v / n; };
        for (let u = 0; u < n; u++) for (let v = 0; v < n - u; v++) { pt(u, v); pt(u + 1, v); pt(u, v + 1); if (u + v < n - 1) { pt(u + 1, v); pt(u + 1, v + 1); pt(u, v + 1); } }
        if (!(i % 3000) && !(await rest())) return null;
      }
      const N = q / 9, C = Math.max(mxs / 140, h * .6, T / 4), G = side.map((v) => Math.floor(v / C) + 1), cell = (x, k) => Math.max(0, Math.min(G[k] - 1, Math.floor((x - b.mn[k]) / C)));
      const start = new Uint32Array(G[0] * G[1] * G[2] + 1), rng = (t, f) => {
        const o = t * 9, lo = [0, 0, 0], hi = [0, 0, 0]; for (let k = 0; k < 3; k++) { lo[k] = cell(Math.min(S[o + k], S[o + 3 + k], S[o + 6 + k]), k); hi[k] = cell(Math.max(S[o + k], S[o + 3 + k], S[o + 6 + k]), k); }
        for (let z = lo[2]; z <= hi[2]; z++) for (let y = lo[1]; y <= hi[1]; y++) for (let x = lo[0]; x <= hi[0]; x++) f((z * G[1] + y) * G[0] + x);
      };
      for (let t = 0; t < N; t++) { rng(t, (c) => start[c + 1]++); if (!(t % 4096) && !(await rest())) return null; }
      for (let i = 1; i < start.length; i++) start[i] += start[i - 1];
      const fill = start.slice(0, -1), items = new Uint32Array(start[start.length - 1]);
      for (let t = 0; t < N; t++) { rng(t, (c) => { items[fill[c]++] = t; }); if (!(t % 4096) && !(await rest())) return null; }
      const seen = new Uint32Array(N), nrm = (o, r) => {
        const ux = S[o + 3] - S[o], uy = S[o + 4] - S[o + 1], uz = S[o + 5] - S[o + 2], wx = S[o + 6] - S[o], wy = S[o + 7] - S[o + 1], wz = S[o + 8] - S[o + 2];
        r[0] = (uy * wz - uz * wy) * flip; r[1] = (uz * wx - ux * wz) * flip; r[2] = (ux * wy - uy * wx) * flip; const l = Math.hypot(r[0], r[1], r[2]); if (l) { r[0] /= l; r[1] /= l; r[2] /= l; } return l;
      };
      const nA = [0, 0, 0], nB = [0, 0, 0], pos = [], th = [], ars = [];
      for (let t = 0; t < N; t++) {
        const o = t * 9, ar = nrm(o, nA); if (!ar) continue; total += ar;
        const ox = (S[o] + S[o + 3] + S[o + 6]) / 3, oy = (S[o + 1] + S[o + 4] + S[o + 7]) / 3, oz = (S[o + 2] + S[o + 5] + S[o + 8]) / 3, dx = -nA[0], dy = -nA[1], dz = -nA[2]; let hit = Infinity, last = -1;
        for (let s = 0, n = Math.ceil(T / C * 3); s <= n; s++) {
          const l = T * s / n; if (l > hit + C) break; const c = (cell(oz + dz * l, 2) * G[1] + cell(oy + dy * l, 1)) * G[0] + cell(ox + dx * l, 0); if (c === last) continue; last = c;
          for (let j = start[c]; j < start[c + 1]; j++) {
            const g = items[j]; if (g === t || seen[g] === t + 1) continue; seen[g] = t + 1; const w = g * 9;
            const e1 = S[w + 3] - S[w], e2 = S[w + 4] - S[w + 1], e3 = S[w + 5] - S[w + 2], f1 = S[w + 6] - S[w], f2 = S[w + 7] - S[w + 1], f3 = S[w + 8] - S[w + 2];
            const h1 = dy * f3 - dz * f2, h2 = dz * f1 - dx * f3, h3 = dx * f2 - dy * f1, det = e1 * h1 + e2 * h2 + e3 * h3; if (!det) continue;
            const s1 = ox - S[w], s2 = oy - S[w + 1], s3 = oz - S[w + 2], u = (s1 * h1 + s2 * h2 + s3 * h3) / det; if (u < -1e-5 || u > 1.00001) continue;
            const q1 = s2 * e3 - s3 * e2, q2 = s3 * e1 - s1 * e3, q3 = s1 * e2 - s2 * e1, v = (dx * q1 + dy * q2 + dz * q3) / det; if (v < -1e-5 || u + v > 1.00001) continue;
            const m = (f1 * q1 + f2 * q2 + f3 * q3) / det; if (m < 1e-4 || m >= Math.min(hit, T - 1e-3)) continue;
            nrm(w, nB); if (nB[0] * dx + nB[1] * dy + nB[2] * dz > .5) hit = m; // 맞은편 면이 대체로 마주 볼 때만 벽으로 본다
          }
        }
        if (hit < T) { th.push(hit); ars.push(ar); for (let k = 0; k < 9; k++) pos.push(S[o + k]); }
        if (!(t % 512) && !(await rest())) return null;
      }
      if (pos.length) out.push({ pos: new Float32Array(pos), th, ars });
      if (!(await rest(true))) return null;
    }
    { // 다른 덩어리 속에 묻힌 면은 벽이 아니다: 면 바로 바깥이 아직 재료 속인지 위로 선을 그어 센다
      const m = merge(chosen()), V = m.pos, I = m.idx, n = 96, [sx, sy] = info.size, [x0, y0] = info.mn, gx = (x) => Math.max(0, Math.min(n - 1, Math.floor((x - x0) / (sx || 1) * n))), gy = (y) => Math.max(0, Math.min(n - 1, Math.floor((y - y0) / (sy || 1) * n))), G = Array.from({ length: n * n }, () => []);
      for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, u0 = gx(Math.min(V[a], V[b], V[c])), u1 = gx(Math.max(V[a], V[b], V[c])), v0 = gy(Math.min(V[a + 1], V[b + 1], V[c + 1])), v1 = gy(Math.max(V[a + 1], V[b + 1], V[c + 1])); for (let v = v0; v <= v1; v++) for (let u = u0; u <= u1; u++) G[v * n + u].push(t); }
      if (!(await rest(true))) return null;
      for (const p of out) { const S = p.pos, kp = [], kt = [], ka = [];
        for (let q = 0; q < p.th.length; q++) {
          const o = q * 9, e1 = S[o + 3] - S[o], e2 = S[o + 4] - S[o + 1], e3 = S[o + 5] - S[o + 2], f1 = S[o + 6] - S[o], f2 = S[o + 7] - S[o + 1], f3 = S[o + 8] - S[o + 2], N = [e2 * f3 - e3 * f2, e3 * f1 - e1 * f3, e1 * f2 - e2 * f1], l = Math.hypot(...N) || 1;
          const x = (S[o] + S[o + 3] + S[o + 6]) / 3 + N[0] / l * .02 + 1.1e-5, y = (S[o + 1] + S[o + 4] + S[o + 7]) / 3 + N[1] / l * .02 + 1.7e-5, z = (S[o + 2] + S[o + 5] + S[o + 8]) / 3 + N[2] / l * .02; let w = 0;
          for (const t of G[gy(y) * n + gx(x)]) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3, ax = V[a] - x, ay = V[a + 1] - y, bx = V[b] - x, by = V[b + 1] - y, cx = V[c] - x, cy = V[c + 1] - y, u = bx * cy - by * cx, v = cx * ay - cy * ax, k = ax * by - ay * bx; if (!((u >= 0 && v >= 0 && k >= 0) || (u <= 0 && v <= 0 && k <= 0))) continue; const s = u + v + k; if (s && (u * V[a + 2] + v * V[b + 2] + k * V[c + 2]) / s > z) w += s > 0 ? 1 : -1; }
          if (w <= 0) { for (let k = 0; k < 9; k++) kp.push(S[o + k]); kt.push(p.th[q]); ka.push(p.ars[q]); } if (!(q % 4096) && !(await rest())) return null;
        }
        p.pos = new Float32Array(kp); p.th = kt; p.ars = ka; }
    }
    const under = (v) => out.reduce((a, p) => a + p.th.reduce((b, t, i) => b + (t < v - 1e-3 ? p.ars[i] : 0), 0), 0) / (total || 1); // v 보다 얇은 겉면의 비율
    const parts3 = (v) => out.map((p) => { const ix = []; p.th.forEach((t, i) => { if (t < v - 1e-3) ix.push(i * 3, i * 3 + 1, i * 3 + 2); }); return { pos: p.pos, idx: Uint32Array.from(ix), col: [1.4, .24, .2], thin: true }; }).filter((p) => p.idx.length);
    return { under, parts3 };
  }

  // 하자 찾기: 열린 곳(구멍) · 겹친 모서리 · 뒤집힌 면 · 허공에서 시작하는 곳 · 받침이 많이 필요한 곳
  async function findBad(live) {
    const rest = async () => { await new Promise((r) => setTimeout(r)); return live(); }, list = chosen(), z0 = info.mn[2], big = Math.hypot(...info.size);
    const open = [], multi = [], flips = [], air = [], trap = [], lines = [], fp = [], shells = []; let nOpen = 0, nMulti = 0, nFlip = 0, over = 0, total = 0;
    const find = (P, x) => { while (P[x] !== x) { P[x] = P[P[x]]; x = P[x]; } return x; };
    for (const p of list) {
      const V = p.pos, I = p.idx, F = I.length / 3, N = V.length / 3; if (!F) continue; if (!(await rest())) return null;
      const nz = new Float32Array(F * 3); // 면 방향 × 넓이
      for (let f = 0; f < F; f++) { const a = I[f * 3] * 3, b = I[f * 3 + 1] * 3, c = I[f * 3 + 2] * 3, ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2], vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2]; nz[f * 3] = (uy * vz - uz * vy) / 2; nz[f * 3 + 1] = (uz * vx - ux * vz) / 2; nz[f * 3 + 2] = (ux * vy - uy * vx) / 2; }
      let cap = 1024; while (cap < F * 3) cap *= 2; const A = new Int32Array(cap).fill(-1), B = new Int32Array(cap), f0 = new Int32Array(cap), f1 = new Int32Array(cap).fill(-1), cnt = new Uint8Array(cap), same = new Uint8Array(cap);
      const at = (a, b) => { let h = (Math.imul(a, 73856093) ^ Math.imul(b, 19349663)) >>> 0 & (cap - 1); while (A[h] >= 0 && (A[h] !== a || B[h] !== b)) h = (h + 1) & (cap - 1); return h; };
      for (let f = 0; f < F; f++) for (let e = 0; e < 3; e++) { const a = I[f * 3 + e], b = I[f * 3 + (e + 1) % 3]; if (a === b) continue; const lo = Math.min(a, b), h = at(lo, Math.max(a, b)), dir = a === lo ? 1 : 0; if (A[h] < 0) { A[h] = lo; B[h] = Math.max(a, b); f0[h] = f; cnt[h] = 1; same[h] = dir; } else { if (cnt[h] === 1) { f1[h] = f; same[h] = same[h] === dir ? 2 : 3; } if (cnt[h] < 255) cnt[h]++; } } // same: 2 = 이웃한 두 면의 방향이 서로 어긋남
      if (!(await rest())) return null;
      // 열린 모서리 · 세 면 이상이 겹친 모서리를 이어진 것끼리 묶는다
      const par = new Int32Array(N).map((_, i) => i), grp = (test, out) => {
        const hs = []; for (let h = 0; h < cap; h++) if (A[h] >= 0 && test(cnt[h])) { hs.push(h); const a = find(par, A[h]), b = find(par, B[h]); if (a !== b) par[b] = a; }
        const G = new Map(); for (const h of hs) { const r = find(par, A[h]); let g = G.get(r); if (!g) G.set(r, (g = { mn: [1e9, 1e9, 1e9], mx: [-1e9, -1e9, -1e9], n: [0, 0, 0], e: 0 })); g.e++; for (const v of [A[h], B[h]]) for (let k = 0; k < 3; k++) { const x = V[v * 3 + k]; if (x < g.mn[k]) g.mn[k] = x; if (x > g.mx[k]) g.mx[k] = x; } for (let k = 0; k < 3; k++) g.n[k] += nz[f0[h] * 3 + k]; for (const v of [A[h], B[h]]) lines.push(V[v * 3], V[v * 3 + 1], V[v * 3 + 2]); }
        for (const g of G.values()) out.push({ c: g.mn.map((v, k) => (v + g.mx[k]) / 2), n: g.n, r: Math.hypot(...g.mx.map((v, k) => v - g.mn[k])) / 2, e: g.e }); par.forEach((_, i) => { par[i] = i; }); return hs.length;
      };
      nOpen += grp((c) => c === 1, open); nMulti += grp((c) => c > 2, multi); if (!(await rest())) return null;
      // 면의 방향: 이웃끼리 맞춰 보고, 덩어리마다 바깥을 향하는지 부피로 확인한다
      const nb = new Int32Array(F * 3).fill(-1), sl = new Uint8Array(F), odd = new Uint8Array(F * 3);
      for (let h = 0; h < cap; h++) if (A[h] >= 0 && cnt[h] === 2) { const a = f0[h], b = f1[h], o = same[h] === 2 ? 1 : 0; if (sl[a] < 3 && sl[b] < 3) { odd[a * 3 + sl[a]] = o; nb[a * 3 + sl[a]++] = b; odd[b * 3 + sl[b]] = o; nb[b * 3 + sl[b]++] = a; } }
      const seen = new Uint8Array(F), turn = new Uint8Array(F), st = [];
      for (let s0 = 0; s0 < F; s0++) {
        if (seen[s0]) continue; const fs = [s0]; seen[s0] = 1; st.push(s0); let vol = 0, edge = false; const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9];
        while (st.length) { const f = st.pop(); if (sl[f] < 3) edge = true; for (let k = 0; k < sl[f]; k++) { const g = nb[f * 3 + k]; if (!seen[g]) { seen[g] = 1; turn[g] = turn[f] ^ odd[f * 3 + k]; fs.push(g); st.push(g); } } }
        const o = I[s0 * 3] * 3; for (const f of fs) { const a = I[f * 3] * 3; vol += ((V[a] - V[o]) * nz[f * 3] + (V[a + 1] - V[o + 1]) * nz[f * 3 + 1] + (V[a + 2] - V[o + 2]) * nz[f * 3 + 2]) * (turn[f] ? -1 : 1); for (let e = 0; e < 3; e++) for (let k = 0; k < 3; k++) { const x = V[I[f * 3 + e] * 3 + k]; if (x < mn[k]) mn[k] = x; if (x > mx[k]) mx[k] = x; } }
        shells.push({ p, fs, turn, nz, mn, mx, inv: vol < 0, edge, vol: Math.abs(vol) / 3 });
      }
      for (let f = 0; f < F; f++) total += Math.hypot(nz[f * 3], nz[f * 3 + 1], nz[f * 3 + 2]);
      if (!(await rest())) return null;
    }
    const within = (a, b) => a !== b && a.mn.every((v, k) => v > b.mn[k]) && a.mx.every((v, k) => v < b.mx[k]);
    for (const h of shells) {
      if (h.fs.length < 4) continue; let few = 0; for (const f of h.fs) few += h.turn[f]; // 속이 빈 모형의 안쪽 면은 원래 안쪽을 향하므로 하자가 아니다
      const hollow = h.inv && (few === 0 || few === h.fs.length) && shells.some((o) => within(h, o)); if (hollow && !h.edge && h.vol > 1) trap.push({ c: h.mn.map((v, k) => (v + h.mx[k]) / 2), n: [0, -.6, .8], r: Math.hypot(...h.mx.map((v, k) => v - h.mn[k])) / 2, e: 1, cut: true }); h.out = (f) => (h.turn[f] ? -1 : 1) * (h.inv && !hollow ? -1 : 1);
      const V = h.p.pos, I = h.p.idx, mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9], n = [0, 0, 0]; let c = 0;
      for (const f of h.fs) { const o = h.out(f), z = h.nz[f * 3 + 2] * o, ar = Math.hypot(h.nz[f * 3], h.nz[f * 3 + 1], h.nz[f * 3 + 2]); if (z < -.72 * ar && Math.min(V[I[f * 3] * 3 + 2], V[I[f * 3 + 1] * 3 + 2], V[I[f * 3 + 2] * 3 + 2]) > z0 + .3) over += ar; if (hollow || o > 0) continue; c++; for (let e = 0; e < 3; e++) for (let k = 0; k < 3; k++) { const x = V[I[f * 3 + e] * 3 + k]; fp.push(x); if (x < mn[k]) mn[k] = x; if (x > mx[k]) mx[k] = x; } for (let k = 0; k < 3; k++) n[k] -= h.nz[f * 3 + k]; }
      if (c) { nFlip += c; flips.push({ c: mn.map((v, k) => (v + mx[k]) / 2), n, r: Math.hypot(...mx.map((v, k) => v - mn[k])) / 2, e: c }); }
    }
    if (!(await rest())) return null;
    // 허공에서 시작: 아래에서 위로 올라가며, 아무것도 없는 데서 새로 시작해 0.5 mm 넘게 자라는 덩어리를 찾는다
    for (const p of list) {
      const V = p.pos, I = p.idx, N = V.length / 3, ord = new Uint32Array(N).map((_, i) => i).sort((a, b) => V[a * 3 + 2] - V[b * 3 + 2]), rk = new Uint32Array(N); for (let i = 0; i < N; i++) rk[ord[i]] = i;
      const deg = new Uint32Array(N + 1); for (let i = 0; i < I.length; i++) deg[I[i] + 1] += 2; for (let i = 1; i <= N; i++) deg[i] += deg[i - 1]; const w = deg.slice(), adj = new Uint32Array(I.length * 2); for (let i = 0; i < I.length; i += 3) for (let e = 0; e < 3; e++) { const a = I[i + e]; adj[w[a]++] = I[i + (e + 1) % 3]; adj[w[a]++] = I[i + (e + 2) % 3]; }
      if (!(await rest())) return null; const P = new Int32Array(N).map((_, i) => i), top = new Float32Array(N).fill(Infinity), birth = [];
      for (let i = 0; i < N; i++) { const v = ord[i], z = V[v * 3 + 2]; let low = false; for (let j = deg[v]; j < deg[v + 1]; j++) { const u = adj[j]; if (rk[u] >= i) continue; let a = find(P, u), b = find(P, v); if (!low) { P[v] = a; low = true; continue; } if (a === b) continue; if (rk[a] > rk[b]) [a, b] = [b, a]; P[b] = a; top[b] = z; } if (!low && deg[v] < deg[v + 1]) birth.push(v); }
      const cand = birth.filter((v) => V[v * 3 + 2] > z0 + .3 && top[v] - V[v * 3 + 2] > .5).map((v) => ({ v, h: top[v] - V[v * 3 + 2], z: 0 })), mine = new Map(cand.map((c) => [c.v, c]));
      if (cand.length) for (const h of shells) if (h.p === p && h.out) for (const f of h.fs) for (let e = 0; e < 3; e++) { const c = mine.get(I[f * 3 + e]); if (c) c.z += h.nz[f * 3 + 2] * h.out(f); }
      cand.filter((c) => c.z < 0).sort((a, b) => b.h - a.h).slice(0, 80).forEach((c) => {
        const z = V[c.v * 3 + 2], set = new Set([c.v]), q = [c.v], pt = [[V[c.v * 3], V[c.v * 3 + 1]]]; while (q.length && set.size < 4000) { const v = q.pop(); for (let j = deg[v]; j < deg[v + 1]; j++) { const u = adj[j]; if (!set.has(u) && Math.abs(V[u * 3 + 2] - z) < .05) { set.add(u); q.push(u); } } }
        if (set.size > 2) for (const v of set) { if (pt.length >= 60) break; for (let j = deg[v]; j < deg[v + 1] && pt.length < 60; j += 2) if (v < adj[j] && v < adj[j + 1] && set.has(adj[j]) && set.has(adj[j + 1])) { // 평평한 바닥이면 바닥 여러 곳을 함께 살핀다 (다리 위에 얹힌 판 등)
          const [a, b, e] = [v * 3, adj[j] * 3, adj[j + 1] * 3], n = Math.max(1, Math.min(8, Math.ceil(Math.max(Math.hypot(V[a] - V[b], V[a + 1] - V[b + 1]), Math.hypot(V[a] - V[e], V[a + 1] - V[e + 1])) / 2))); for (let x = 0; x < n; x++) for (let y = 0; y < n - x; y++) { const f = (x + .33) / n, g = (y + .33) / n; pt.push([V[a] + (V[b] - V[a]) * f + (V[e] - V[a]) * g, V[a + 1] + (V[b + 1] - V[a + 1]) * f + (V[e + 1] - V[a + 1]) * g]); } } }
        air.push({ c: [V[c.v * 3], V[c.v * 3 + 1], z], pt, n: null, r: Math.min(big * .06, 6), h: c.h });
      });
    }
    if (!(await rest())) return null; const floats = []; // 다른 덩어리 속에 들어가 있거나 바로 위에 얹힌 곳은 뺀다
    let t0 = performance.now(); for (const a of air) { let held = false; if (performance.now() - t0 > 40) { if (!(await rest())) return null; t0 = performance.now(); }
      // 살필 자리의 위아래에 걸치는 삼각형만 먼저 추린다 (자리마다 모든 삼각형을 다시 보지 않게)
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const [x, y] of a.pt) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } x1 += 2e-4; y1 += 2e-4; const nf = new Map();
      for (const h of shells) { if (!h.out || x1 < h.mn[0] || x0 > h.mx[0] || y1 < h.mn[1] || y0 > h.mx[1] || h.mn[2] > a.c[2]) continue; const V = h.p.pos, I = h.p.idx, l = []; for (const f of h.fs) { const i = I[f * 3] * 3, j = I[f * 3 + 1] * 3, k = I[f * 3 + 2] * 3, ax = V[i], bx = V[j], cx = V[k]; if ((ax < x0 && bx < x0 && cx < x0) || (ax > x1 && bx > x1 && cx > x1)) continue; const ay = V[i + 1], by = V[j + 1], cy = V[k + 1]; if ((ay < y0 && by < y0 && cy < y0) || (ay > y1 && by > y1 && cy > y1)) continue; l.push(f); } nf.set(h, l); }
      for (const [px, py] of a.pt) { const x = px + 1.3e-4, y = py + 1.7e-4, z = a.c[2]; let ins = 0, on = false;
      for (const h of shells) { if (!h.out || x < h.mn[0] || x > h.mx[0] || y < h.mn[1] || y > h.mx[1] || h.mn[2] > z) continue; const V = h.p.pos, I = h.p.idx;
        for (const f of nf.get(h) || []) { const i = I[f * 3] * 3, j = I[f * 3 + 1] * 3, k = I[f * 3 + 2] * 3, ax = V[i] - x, ay = V[i + 1] - y, bx = V[j] - x, by = V[j + 1] - y, cx = V[k] - x, cy = V[k + 1] - y, u = bx * cy - by * cx, v = cx * ay - cy * ax, w = ax * by - ay * bx; if (!((u >= 0 && v >= 0 && w >= 0) || (u <= 0 && v <= 0 && w <= 0))) continue; const t = u + v + w; if (!t) continue; const zz = (u * V[i + 2] + v * V[j + 2] + w * V[k + 2]) / t; const up = h.nz[f * 3 + 2] * h.out(f) > 0; if (up && Math.abs(z - zz) < .25) on = true; if (zz > z - 1e-3) continue; ins += up ? -1 : 1; } }
      if (ins > 0 || on) { held = true; break; } }
      if (!held) floats.push(a); if (floats.length % 8 === 7 && !(await rest())) return null; }
    const by = (l) => l.sort((a, b) => (b.e || b.h) - (a.e || a.h));
    return { types: [["trap", by(trap), trap.length], ["open", by(open), nOpen], ["air", by(floats), floats.length], ["flip", by(flips), nFlip], ["multi", by(multi), nMulti]].filter((t) => t[1].length).map(([k, at, n]) => ({ k, at, n, i: -1 })), lines: lines.length ? new Float32Array(lines) : null, parts: fp.length ? [{ pos: new Float32Array(fp), idx: Uint32Array.from({ length: fp.length / 3 }, (_, i) => i), col: [.72, .25, .95], thin: true }] : [], over: over / (total || 1) };
  }

  // 레진 컵 모양: 아래에서부터 층마다 속을 살펴, 밖과 통하지 않은 채 넓게 자라다가 위에서 열리는 공간을 찾는다
  async function findCups(live, m = merge(chosen()), nf = info, fine = 250) {
    const V = m.pos, I = m.idx, F = I.length / 3, [sx, sy, sz] = nf.size, [mx, my, mz] = nf.mn, cell = Math.max(sx, sy, 1e-3) / fine, W = Math.ceil(sx / cell) + 3, H = Math.ceil(sy / cell) + 3, N = Math.max(8, Math.min(fine, Math.ceil(sz / Math.max(cell, .1)))), dz = sz / N, zAt = (k) => mz + (k + .5) * dz;
    const head = new Int32Array(N).fill(-1), next = new Int32Array(F), last = new Int32Array(F);
    for (let f = 0; f < F; f++) { const a = V[I[f * 3] * 3 + 2], b = V[I[f * 3 + 1] * 3 + 2], c = V[I[f * 3 + 2] * 3 + 2], lo = Math.max(0, Math.ceil((Math.min(a, b, c) - mz) / dz - .5)), hi2 = Math.min(N - 1, Math.floor((Math.max(a, b, c) - mz) / dz - .5)); if (lo > hi2) continue; last[f] = hi2; next[f] = head[lo]; head[lo] = f; }
    const P = [0], G = [{ open: true }], cups = [], root2 = (x) => { while (P[x] !== x) { P[x] = P[P[x]]; x = P[x]; } return x; };
    const join = (a, b) => { a = root2(a); b = root2(b); if (a === b) return; if (G[b].open) [a, b] = [b, a]; const x = G[a], y = G[b]; P[b] = a;
      if (x.open) { if (!y.open && y.area >= 50 && y.z1 - y.z0 >= 3) cups.push(y); return; } // 막힌 채 자라던 공간이 여기서 밖과 통했다
      x.vol += y.vol; x.area = Math.max(x.area, y.area); x.z0 = Math.min(x.z0, y.z0); x.z1 = Math.max(x.z1, y.z1); for (let k = 0; k < 2; k++) { x.mn[k] = Math.min(x.mn[k], y.mn[k]); x.mx[k] = Math.max(x.mx[k], y.mx[k]); } };
    let act = [], prev = new Int32Array(W * H), cur = new Int32Array(W * H); const D = new Int16Array((W + 1) * H), st = [];
    for (let k = 0; k < N; k++) {
      if (!(k % 16)) { await new Promise((r) => setTimeout(r)); if (!live()) return null; }
      act = act.filter((f) => last[f] >= k); for (let f = head[k]; f >= 0; f = next[f]) act.push(f); D.fill(0); const z = zAt(k) + dz * 1e-4;
      for (const f of act) {
        const A = I[f * 3] * 3, B = I[f * 3 + 1] * 3, C = I[f * 3 + 2] * 3, a = V[A + 2] > z, b = V[B + 2] > z, c = V[C + 2] > z; if (a === b && b === c) continue;
        const o = a !== b && a !== c ? [A, B, C] : b !== a && b !== c ? [B, C, A] : [C, A, B], cut = (u, v) => { const t = (z - V[u + 2]) / (V[v + 2] - V[u + 2]); return [(V[u] + (V[v] - V[u]) * t - mx) / cell + 1, (V[u + 1] + (V[v + 1] - V[u + 1]) * t - my) / cell + 1]; };
        let p = cut(o[0], o[1]), q = cut(o[0], o[2]); if (V[o[0] + 2] > z) [p, q] = [q, p]; const d2 = q[1] > p[1] ? 1 : -1, y0 = Math.max(0, Math.ceil(Math.min(p[1], q[1]) - .5)), y1 = Math.min(H - 1, Math.ceil(Math.max(p[1], q[1]) - .5) - 1);
        for (let y = y0; y <= y1; y++) D[y * (W + 1) + Math.max(0, Math.min(W, Math.ceil(p[0] + (q[0] - p[0]) * (y + .5 - p[1]) / (q[1] - p[1]) - .5)))] += d2;
      }
      for (let y = 0; y < H; y++) for (let x = 0, n = 0; x < W; x++) { n += D[y * (W + 1) + x]; cur[y * W + x] = n ? -1 : -2; } // -1 = 재료, -2 = 아직 안 본 빈칸
      const fill = (s0, id, g) => { let n = 0; st.push(s0); cur[s0] = id; while (st.length) { const c = st.pop(), x = c % W, y = (c - x) / W; n++; if (g) { if (x < g.mn[0]) g.mn[0] = x; if (x > g.mx[0]) g.mx[0] = x; if (y < g.mn[1]) g.mn[1] = y; if (y > g.mx[1]) g.mx[1] = y; } if (x > 0 && cur[c - 1] === -2) { cur[c - 1] = id; st.push(c - 1); } if (x < W - 1 && cur[c + 1] === -2) { cur[c + 1] = id; st.push(c + 1); } if (y > 0 && cur[c - W] === -2) { cur[c - W] = id; st.push(c - W); } if (y < H - 1 && cur[c + W] === -2) { cur[c + W] = id; st.push(c + W); } } return n; };
      fill(0, 0, null); for (let c = 0; c < W * H; c++) if (cur[c] === -2) { const g = { open: false, mn: [1e9, 1e9], mx: [-1, -1], z0: zAt(k), z1: zAt(k) }, id = P.length; P.push(id); G.push(g); g.area = fill(c, id, g) * cell * cell; g.vol = g.area * dz; }
      for (let c = 0, pa = -1, pb = -1; c < W * H; c++) { const a = cur[c], b = prev[c]; if (a < 0 || b < 0 || (a === pa && b === pb)) continue; pa = a; pb = b; join(a, b); }
      [prev, cur] = [cur, prev];
    }
    for (const a of new Set(prev)) if (a > 0) join(0, a); // 맨 위 층 위쪽은 바깥
    return cups.map((g) => ({ c: [mx + ((g.mn[0] + g.mx[0]) / 2 - .5) * cell, my + ((g.mn[1] + g.mx[1]) / 2 - .5) * cell, (g.z0 + g.z1) / 2], n: [0, -.6, .8], r: Math.hypot((g.mx[0] - g.mn[0]) * cell, (g.mx[1] - g.mn[1]) * cell, g.z1 - g.z0) / 2, e: g.area })).sort((a, b) => b.e - a.e);
  }

  // 방향 찾기: 여러 방향으로 세워 보고 받침이 필요한 겉면이 가장 적은 쪽을 고른다
  async function findDir(live, resin) {
    const m = merge(chosen()), V = m.pos, I = m.idx, F = I.length / 3, nr = new Float32Array(F * 4), bins = new Map(), flat2 = new Map(); let total = 0;
    for (let f = 0; f < F; f++) {
      const a = I[f * 3] * 3, b = I[f * 3 + 1] * 3, c = I[f * 3 + 2] * 3, ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2], vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2], x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z); if (!l) continue;
      const n = [x / l, y / l, z / l], ar = l / 2; nr.set([...n, ar], f * 4); total += ar; const key = n.map((v) => Math.round(v * 16)).join(); let g = bins.get(key); if (!g) bins.set(key, (g = [0, 0, 0, 0])); g[0] += n[0] * ar; g[1] += n[1] * ar; g[2] += n[2] * ar; g[3] += ar;
      const fk = n.map((v) => Math.round(v * 200)).join() + "|" + Math.round((n[0] * V[a] + n[1] * V[a + 1] + n[2] * V[a + 2]) * 5); const h = flat2.get(fk); if (h) h[1] += ar; else flat2.set(fk, [n, ar]);
    }
    await new Promise((r) => setTimeout(r)); if (!live()) return null;
    const B = [...bins.values()].map((g) => { const l = Math.hypot(g[0], g[1], g[2]) || 1; return [g[0] / l, g[1] / l, g[2] / l, g[3]]; }), dirs = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]]; // dirs = 위가 될 쪽
    for (let i = 0; i < 500; i++) { const z = 1 - (i + .5) / 250, r = Math.sqrt(1 - z * z), a = i * 2.39996323; dirs.push([r * Math.cos(a), r * Math.sin(a), z]); }
    const fl = [...flat2.values()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([n, ar]) => ({ d: n.map((v) => -v), ar }));
    const rough = (d2, ar) => ({ d: d2, s: B.reduce((q, b) => q + (b[0] * d2[0] + b[1] * d2[1] + b[2] * d2[2] < -.7 ? b[3] : 0), 0) - (resin ? 0 : ar) }), top = dirs.map((d2) => rough(d2, 0)).concat(fl.map((x) => rough(x.d, x.ar))).sort((a, b) => a.s - b.s).slice(0, 26); top.push(...fl.slice(0, 6).map((x) => ({ d: x.d })));
    const exact = (d2) => { // 실제 면으로 다시 잰다
      let lo = Infinity, hi2 = -Infinity; for (let i = 0; i < V.length; i += 3) { const h = V[i] * d2[0] + V[i + 1] * d2[1] + V[i + 2] * d2[2]; if (h < lo) lo = h; if (h > hi2) hi2 = h; }
      let over = 0, base = 0; for (let f = 0; f < F; f++) { const o = f * 4, c = nr[o] * d2[0] + nr[o + 1] * d2[1] + nr[o + 2] * d2[2]; if (c > -.7) continue; const a = I[f * 3] * 3, b = I[f * 3 + 1] * 3, e = I[f * 3 + 2] * 3, h = Math.min(V[a] * d2[0] + V[a + 1] * d2[1] + V[a + 2] * d2[2], V[b] * d2[0] + V[b + 1] * d2[1] + V[b + 2] * d2[2], V[e] * d2[0] + V[e + 1] * d2[1] + V[e + 2] * d2[2]); if (h < lo + .3 && c < -.99) base += nr[o + 3]; else over += nr[o + 3]; }
      const need = resin ? over + base : over; return { d: d2, over: need / total, base, high: hi2 - lo, s: need + (resin ? 0 : .5 * Math.max(0, total * .03 - base)) + (hi2 - lo) * Math.sqrt(total) * .01 };
    };
    const now = exact([0, 0, 1]), all = [now]; let best = now;
    for (const t of top) { const e = exact(t.d); all.push(e); if (e.s < best.s) best = e; await new Promise((r) => setTimeout(r)); if (!live()) return null; }
    if (resin) { // 레진은 받침이 적어도 컵처럼 막히는 방향이면 뒤로 미룬다
      const few = [now, ...all.slice(1).sort((a, b) => a.s - b.s).filter((e, i, l) => !l.slice(0, i).some((o) => o.d[0] * e.d[0] + o.d[1] * e.d[1] + o.d[2] * e.d[2] > .97)).slice(0, 10)];
      for (const e of few) { const M = dirTo(e.d), o = new Float32Array(V.length), mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < V.length; i += 3) for (let k = 0; k < 3; k++) { const v = o[i + k] = M[k * 3] * V[i] + M[k * 3 + 1] * V[i + 1] + M[k * 3 + 2] * V[i + 2]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
        const c = await findCups(live, { pos: o, idx: I }, { mn, size: mx.map((v, k) => v - mn[k]) }, 100); if (!c) return null; e.cup = c.reduce((a, g) => a + g.e, 0); e.s += e.cup * 2; }
      best = few.reduce((a, b) => (b.s < a.s ? b : a)); return { now, best, same: best === now || (now.over - best.over < .01 && now.cup <= best.cup) };
    }
    return { now, best, same: best === now || now.over - best.over < .01 };
  }
  const dirTo = (d2) => { // d2 쪽이 위로 오게 돌리는 행렬
    const [x, y, z] = d2; if (z > .99999) return [1, 0, 0, 0, 1, 0, 0, 0, 1]; if (z < -.99999) return [1, 0, 0, 0, -1, 0, 0, 0, -1]; const k = 1 / (1 + z); return [1 - x * x * k, -x * y * k, -x, -x * y * k, 1 - y * y * k, -y, x, y, z];
  };
  function turnAll(R) { // 모든 부품을 함께 돌리고 원래 바닥 높이에 내려놓는다
    const z0 = info.mn[2]; let lo = Infinity;
    const out = parts.map((p) => { const a = p.pos, o = new Float32Array(a.length); for (let i = 0; i < a.length; i += 3) for (let k = 0; k < 3; k++) o[i + k] = R[k * 3] * a[i] + R[k * 3 + 1] * a[i + 1] + R[k * 3 + 2] * a[i + 2]; if (p.on) for (let i = 2; i < o.length; i += 3) if (o[i] < lo) lo = o[i]; return o; });
    parts.forEach((p, n) => { const o = out[n]; for (let i = 2; i < o.length; i += 3) o[i] += z0 - lo; p.pos = p.turned = o; p.st = null; }); upload(); refresh();
  }

  if (root.querySelector(".tl__view")) {
    const T = EN ? { size: "Dimensions", three: "3D", front: "Front", side: "Side", top: "Top", dir: "View direction", unit: "Unit", cmp: "Compare size", none: "None", thin: "Show thin walls", lim: "Limit", run: "Looking for thin walls…", no: (v) => `No walls thinner than ${v} mm were found.`, yes: (v, p) => `Red areas are walls thinner than ${v} mm (about ${p}% of the surface).${v > 1.5 ? "" : " They may break or not print."}`, note: " This is a rough automatic check. We review files again before printing.", rows: [[.8, "Under 0.8 mm"], [1.2, "0.8 to 1.2 mm"], [1.5, "1.2 to 1.5 mm"], [2, "1.5 to 2 mm"], [3, "2 to 3 mm"]], rest: "3 mm or more, or not measured", fix: "Ask us to thicken and print it", ask: (v, p) => `Thicken walls under ${v} mm (about ${p}% of the surface), then print`, big: "This model has too many triangles to check here. Reduce it first, or send it to us.", cell: "1 grid square = ", off: "Tick at least one part to check." }
      : { size: "치수 표시", three: "입체", front: "앞", side: "옆", top: "위", dir: "보는 방향", unit: "단위", cmp: "크기 비교", none: "선택 안 함", thin: "얇은 벽 보기", lim: "기준", run: "얇은 벽을 찾는 중…", no: (v) => `${v} mm보다 얇은 벽을 찾지 못했습니다.`, yes: (v, p) => `빨간 곳은 벽이 ${v} mm보다 얇습니다(겉면의 약 ${p}%).${v > 1.5 ? "" : " 부러지거나 출력되지 않을 수 있습니다."}`, note: " 자동으로 대략 살펴본 결과이며, 맡기시면 출력 전에 사람이 다시 확인합니다.", rows: [[.8, "0.8 mm 미만"], [1.2, "0.8~1.2 mm"], [1.5, "1.2~1.5 mm"], [2, "1.5~2 mm"], [3, "2~3 mm"]], rest: "3 mm 이상 · 재지 못한 곳", fix: "얇은 곳 고쳐서 출력 문의", ask: (v, p) => `${v} mm보다 얇은 벽(겉면의 약 ${p}%)을 두껍게 고쳐서 출력`, big: "삼각형이 너무 많아 여기서는 확인하기 어렵습니다. 용량을 줄인 뒤 다시 열거나 파일을 보내 주세요.", cell: "바닥 한 칸 = ", off: "부품을 하나 이상 켜 주세요." };
    const view = root.querySelector(".tl__view"), NS = "http://www.w3.org/2000/svg", svg = (c) => { const s = d.createElementNS(NS, "svg"); s.setAttribute("class", c); s.setAttribute("aria-hidden", "true"); return s; }, floor = svg("tl__floor"), ov = svg("tl__dims");
    cv.before(floor); cv.after(ov);
    const top = d.createElement("div"); top.className = "tl__dm"; top.hidden = true;
    top.innerHTML = `<div role="group" aria-label="${T.dir}">${[["three", .7, .55], ["front", 0, 0], ["side", -Math.PI / 2, 0], ["top", 0, Math.PI / 2]].map(([k, y, p]) => `<button type="button" data-y="${y}" data-p="${p}" aria-pressed="false">${T[k]}</button>`).join("")}</div><div role="group" aria-label="${T.unit}"><button type="button" data-u="mm">mm</button><button type="button" data-u="cm">cm</button><button type="button" data-dim>${T.size}</button></div>`;
    view.before(top);
    const row = d.createElement("div"); row.className = "tl__dx"; row.hidden = true;
    row.innerHTML = `<label>${T.cmp} <select data-ref><option value="">${T.none}</option>${Object.entries(REFS).map(([k, r]) => `<option value="${k}">${r.n} (${r.s})</option>`).join("")}</select></label><button type="button" data-thin aria-pressed="false">${T.thin}</button><label data-lim-w hidden>${T.lim} <select data-lim>${[0.8, 1, 1.2, 1.5, 2, 3].map((v) => `<option${v === 1.5 ? " selected" : ""} value="${v}">${v} mm</option>`).join("")}</select></label><p class="tl__mso" role="status" aria-live="polite" hidden></p><button type="button" class="tl__dxfix" data-thin-fix hidden>${T.fix}</button>`;
    view.after(row);
    row.querySelector("[data-thin-fix]").addEventListener("click", () => dm.fix && dm.fix());
    const dirB = [...top.querySelectorAll("[data-y]")], uB = [...top.querySelectorAll("[data-u]")], dimB = top.querySelector("[data-dim]"), thinB = row.querySelector("[data-thin]"), limW = row.querySelector("[data-lim-w]"), o2 = row.querySelector(".tl__mso"), limS = row.querySelector("[data-lim]"), say2 = (t) => { const o = o2; o.textContent = t; o.hidden = !t; dm.fix = null; row.querySelector("[data-thin-fix]").hidden = true; };
    const paint = () => { uB.forEach((b) => b.setAttribute("aria-pressed", b.dataset.u === dm.unit && (dm.on || !TIDY))); dimB.setAttribute("aria-pressed", TIDY ? !dm.on : dm.on); }; paint();
    let glide = 0;
    dirB.forEach((b) => b.addEventListener("click", () => { // 고른 방향으로 짧게 돌려 보여 준다
      const y1 = +b.dataset.y, p1 = +b.dataset.p, y0 = Math.atan2(Math.sin(yaw - y1), Math.cos(yaw - y1)) + y1, p0 = pitch, f0 = flat, f1 = b.dataset.p === "0.55" ? 0 : 1, x0 = ox, v0 = oy, z0 = zoom, t0 = performance.now(), D = matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : 260, me = ++glide;
      const step = (t) => { if (me !== glide) return; const k = Math.min(1, Math.max(0, (t - t0) / D)), e = 1 - (1 - k) ** 3; yaw = y0 + (y1 - y0) * e; pitch = p0 + (p1 - p0) * e; flat = f0 + (f1 - f0) * e; ox = x0 * (1 - e); oy = v0 * (1 - e); zoom = z0 + (1 - z0) * e; if (k === 1) { yaw = y1; pitch = p1; } kick(); if (k < 1) requestAnimationFrame(step); }; requestAnimationFrame(step);
    }));
    cv.addEventListener("pointerdown", () => { glide++; });
    uB.forEach((b) => b.addEventListener("click", () => { dm.unit = b.dataset.u; if (TIDY) dm.on = true; try { localStorage.setItem("p3-unit", dm.unit); } catch (e) {} paint(); show(); if (ms.sync) ms.sync(); kick(); }));
    dimB.addEventListener("click", () => { dm.on = TIDY ? false : !dm.on; paint(); kick(); });
    row.querySelector("[data-ref]").addEventListener("change", (e) => { dm.ref = e.target.value; dropGl(refParts); placeRef(); zoom = 1; ox = oy = 0; if (nudgeEl) nudgeEl.remove(); kick(); });
    const thinOff = dm.thinOff = () => { dm.job++; dm.thin = false; dropGl(thinParts); thinParts = []; thinB.setAttribute("aria-pressed", "false"); limW.hidden = true; say2(""); kick(); };
    const tOut = $("[data-thin-out]"), pct = (v) => (v < .02 ? "0%" : v < 1 ? `${fmt(Math.max(.1, v), 1)}%` : `${fmt(v, 0)}%`); // 벽 두께 검사 페이지: 두께별로 겉면이 얼마나 되는지 표로
    function table(r) {
      if (!tOut) return; tOut.textContent = ""; const dl = d.createElement("dl"); dl.className = "tl__info"; let was = 0;
      for (const [v, k] of T.rows) { const now = r.under(v) * 100, w = d.createElement("div"), a = d.createElement("dt"), b = d.createElement("dd"); a.textContent = k; b.textContent = pct(now - was); was = now; w.append(a, b); dl.appendChild(w); }
      const w = d.createElement("div"), a = d.createElement("dt"), b = d.createElement("dd"); a.textContent = T.rest; b.textContent = pct(100 - was); w.append(a, b); dl.appendChild(w); tOut.appendChild(dl);
    }
    async function thinOn() {
      const me = ++dm.job; dm.thin = true; dropGl(thinParts); thinParts = []; thinB.setAttribute("aria-pressed", "true"); limW.hidden = false; kick();
      if (!chosen().length) return say2(T.off); if (info.tris > 2.5e6) { if (tOut) tOut.textContent = T.big; return say2(T.big); }
      if (nudgeEl) nudgeEl.remove(); let r = dm.found; // 한 번 재 두면 기준을 바꿔도 다시 재지 않는다
      if (!r) { say2(T.run); if (tOut) tOut.textContent = T.run; try { r = await findThin(3, () => me === dm.job); } catch (e) { r = me === dm.job ? { fail: 1 } : null; } }
      if (!r || me !== dm.job) return; if (r.fail) { if (tOut) tOut.textContent = T.big; return say2(T.big); } dm.found = r; table(r);
      const pc = r.under(dm.lim) * 100; if (pc < .02) return say2(T.no(dm.lim) + T.note);
      thinParts = r.parts3(dm.lim); const pt = pc < 1 ? fmt(Math.max(.1, pc), 1) : fmt(pc, 0); say2(T.yes(dm.lim, pt) + T.note); kick();
      if (dm.lim <= 1.5) { // 고칠 곳이 있으면 모델과 검사 결과를 담아 바로 문의하게
        dm.fix = () => { if (nudgeEl) nudgeEl.classList.remove("is-on"); window.gtag && gtag("event", "p3_thin_fix", { lead_page: location.pathname }); handoff().catch(() => null).then((h) => { if (!formHere(T.ask(dm.lim, pt), h)) location.href = EN ? "/en/3d-printing/#quote" : "/3d-printing/#quote"; }); };
        row.querySelector("[data-thin-fix]").hidden = false;
      }
    }
    thinB.addEventListener("click", () => (dm.thin ? thinOff() : thinOn()));
    row.querySelector("[data-lim]").addEventListener("change", (e) => { dm.lim = +e.target.value; thinOn(); });
    dm.reset = () => { top.hidden = row.hidden = !info; view.classList.toggle("is-on", !!info); dm.found = null; thinOff(); dropGl(refParts); placeRef(); if (tOut && info) thinOn(); };

    // 보기 방식: 입체 · 출력 층 · 삼각형 선 · 어두운 배경
    if (gl) {
      const Q = EN ? { dir: "Find best direction", dirR: "Trying different directions…", dirS: (v) => `The current direction already needs close to the least support we found (about ${v}% of the surface).`, dirC: " The cup shape that could stick is gone too.", dirY: (a, b) => a === b ? "Turned so the resin print releases more easily." : `Turned to a better direction. Surface that needs support: about ${a}% → ${b}%.`, dirB: (v) => (v < 50 ? " Almost nothing touches the bed flat, so it needs supports to hold it upright." : ` Flat area on the bed: ${fmt(v / 100, 1)} cm².`), dirN: " Downloads are saved in this direction. This looks only at support, so check the strength and the visible side too.", dirU: "Undo", thinF: (p) => ` About ${p}% is under 0.42 mm, thinner than one line, and may be missing from an FDM print.`, m: "Print method", mt: ["FDM", "Resin"], kR: [["Surface", "#bdc7d4"], ["Cured in this layer", "#4db8d9"], ["Needs support", "#21c740"]], nR: "Resin has no walls or infill lines: each layer cures as one piece. An approximate preview. The tilt and supports are set when we prepare your file.", thinN: (v, p) => `Walls thinner than ${v} mm: about ${p}% of the surface`, thinW: "Thin walls can warp or break.", thinR: "Measuring wall thickness…", g: "View mode", s: "Solid", l: "Print layers", w: "Mesh lines", dk: "Dark background", h: "Layer height", c: "Color", kind: "Line type", part: "Model color", at: (a, b, z) => `Layer ${a} of ${b}, ${z}`, sl: "Layer to view", k: [["Outer wall", "#fa7d38"], ["Inner wall", "#fadb4d"], ["Top surface", "#eb403d"], ["Infill", "#c73d33"], ["Needs support", "#21c740"]], n: "An approximate preview for a 0.4 mm nozzle (3 walls, 15% infill). The real print path is set when we prepare your file.", hint: "Drag to rotate · Scroll to zoom · Right-drag to move", bad: "Find defects", run: "Checking the model…", big: "This model has too many triangles to check here. Reduce it first, or send it to us.", no: "No defects found in this check.", see: "Show", next: "Next", ov: (v) => `About ${v}% of the surface needs support.`, ovB: "See where", bn: "This is an automatic check, so it can miss things. We review files again before printing.", ask: "Ask us to fix and print it", rep: "Repair the file for free", sup: (v) => `Needs support ${v}%`, sup0: "Almost no support needed", supW: "Another direction may need less", supW0: "In the current direction", limB: "Change limit", thinS: (p) => `Thin walls ${p}%`, thinSW: "Under 1.5 mm, can warp or break.", thin0: "No thin walls found", thin0W: "Limit: 1.5 mm", ok0: "No holes, flipped or overlapping faces", ok0W: "None found in this automatic check", why: { cup: "Can stick like a suction cup and tear", trap: "Needs at least two drain holes", open: "The surface is not closed here", air: "Falls without support", flip: "Inside and outside are swapped", multi: "The slicer may read it wrong" },
          t: { cup: ["Cup shape that can stick", (n) => `${n} place${n > 1 ? "s" : ""}`, "In this direction the hollow seals against the resin tank and pulls like a suction cup, which can tear layers. Add a small hole near the closed end, or change the direction."], trap: ["Hollow with no drain hole", (n) => `${n} place${n > 1 ? "s" : ""}`, "Uncured resin stays trapped inside. Add at least two holes, apart from each other. Show cuts the model open there."], open: ["Holes / open edges", (n, e) => `${n} place${n > 1 ? "s" : ""}, ${e} edges`, "The surface is not closed here. It may print with a gap or not at all."], air: ["Starts in mid-air", (n) => `${n} place${n > 1 ? "s" : ""}`, "Nothing is under this part. It needs support, or it will fall."], flip: ["Flipped faces", (n, e) => `${e} faces`, "Shown in purple. Inside and outside are swapped here."], multi: ["Overlapping edges", (n, e) => `${n} place${n > 1 ? "s" : ""}, ${e} edges`, "Three or more faces share one edge. The slicer may read it wrong."] } }
        : { dir: "방향 찾기", dirR: "여러 방향으로 세워 보는 중…", dirS: (v) => `지금 방향이 받침이 가장 적은 편입니다(겉면의 약 ${v}%).`, dirC: " 빨판처럼 달라붙는 컵 모양도 없앴습니다.", dirY: (a, b) => a === b ? "레진이 잘 떨어지는 방향으로 세웠습니다." : `더 나은 방향으로 세웠습니다. 받침이 필요한 겉면은 약 ${a}%에서 ${b}%로 바뀝니다.`, dirB: (v) => (v < 50 ? " 바닥에 닿는 면이 거의 없으니 넘어지지 않게 붙잡아 줄 받침이 필요합니다." : ` 바닥에 닿는 면은 ${fmt(v / 100, 1)} cm²입니다.`), dirN: " 받는 파일도 이 방향으로 저장됩니다. 받침만 따진 결과라 힘을 받는 방향과 잘 보여야 하는 면은 따로 확인하세요.", dirU: "원래 방향으로", thinF: (p) => ` 그중 약 ${p}%는 0.42 mm보다 얇아 FDM으로는 한 줄도 못 그려 빠질 수 있습니다.`, m: "출력 방식", mt: ["FDM", "레진"], kR: [["겉면", "#bdc7d4"], ["이 층에서 굳는 부분", "#4db8d9"], ["받침 필요", "#21c740"]], nR: "레진은 벽이나 속 채움 선 없이 한 층이 통째로 굳습니다. 대략의 미리보기이며, 기울이는 각도와 받침은 출력 준비 때 정합니다.", thinN: (v, p) => `${v} mm보다 얇은 벽 · 겉면의 약 ${p}%`, thinW: "휘거나 깨지기 쉽습니다.", thinR: "벽 두께를 재는 중…", g: "보기 방식", s: "입체", l: "출력 층", w: "삼각형 선", dk: "어두운 배경", h: "층 높이", c: "색", kind: "줄 종류별", part: "모델 색", at: (a, b, z) => `${b}층 중 ${a}층 · 높이 ${z}`, sl: "볼 층", k: [["겉벽", "#fa7d38"], ["안쪽 벽", "#fadb4d"], ["윗면", "#eb403d"], ["속 채움", "#c73d33"], ["받침 필요", "#21c740"]], n: "0.4 mm 노즐, 벽 3줄, 속 채움 15% 기준으로 그린 대략의 미리보기입니다. 실제 출력 경로는 출력 준비 때 정합니다.", hint: "끌어서 돌리기 · 휠로 확대 · 오른쪽 단추로 끌어 옮기기", bad: "하자 찾기", run: "모델을 살펴보는 중…", big: "삼각형이 너무 많아 여기서는 확인하기 어렵습니다. 용량을 줄인 뒤 다시 열거나 파일을 보내 주세요.", no: "이 검사에서는 하자를 찾지 못했습니다.", see: "위치 보기", next: "다음 위치", ov: (v) => `겉면의 약 ${v}%는 받침이 필요합니다.`, ovB: "어디인지 보기", bn: "자동 검사라 놓치는 곳이 있을 수 있습니다. 맡기시면 출력 전에 사람이 다시 확인합니다.", ask: "고쳐서 출력 문의", rep: "무료로 파일 고치기", sup: (v) => `받침이 필요한 곳 ${v}%`, sup0: "받침이 거의 필요 없어요", supW: "방향을 바꾸면 줄어들 수 있어요", supW0: "지금 세운 방향 기준이에요", limB: "기준 바꾸기", thinS: (p) => `얇은 벽 ${p}%`, thinSW: "1.5 mm보다 얇아 휘거나 깨지기 쉬워요.", thin0: "얇은 벽을 찾지 못했어요", thin0W: "1.5 mm 기준이에요", ok0: "구멍, 뒤집힌 면, 겹친 모서리 없음", ok0W: "자동 검사에서 찾지 못했어요", why: { cup: "빨판처럼 달라붙어 찢어질 수 있어요", trap: "배수 구멍이 두 개 이상 필요해요", open: "겉면이 닫혀 있지 않아요", air: "받침이 없으면 떨어져요", flip: "안팎이 뒤바뀌어 있어요", multi: "출력 프로그램이 잘못 읽을 수 있어요" },
          t: { cup: ["빨판처럼 달라붙는 컵 모양", (n) => `${n}군데`, "지금 방향으로 뽑으면 오목한 속이 레진 수조 바닥에 막혀 당겨지면서 층이 찢어질 수 있습니다. 막힌 쪽 가까이에 작은 구멍을 내거나 방향을 바꾸세요."], trap: ["레진이 갇히는 빈 속", (n) => `${n}군데`, "굳지 않은 레진이 빠질 길이 없습니다. 서로 떨어진 곳에 배수 구멍을 두 개 이상 뚫어야 합니다. 누르면 그 높이에서 잘라 보여 줍니다."], open: ["구멍 · 열린 곳", (n, e) => `${n}군데 (모서리 ${e}개)`, "겉면이 닫혀 있지 않습니다. 틈이 생기거나 그 부분이 출력되지 않을 수 있습니다."], air: ["허공에서 시작하는 곳", (n) => `${n}군데`, "아래에 받쳐 주는 것이 없습니다. 받침이 없으면 떨어지거나 뭉칩니다."], flip: ["뒤집힌 면", (n, e) => `${e}개`, "보라색으로 표시한 곳은 안팎이 뒤바뀌어 있습니다."], multi: ["겹친 모서리", (n, e) => `${n}군데 (모서리 ${e}개)`, "한 모서리에 면이 셋 이상 붙어 있어 출력 프로그램이 잘못 읽을 수 있습니다."] } };
      const bx = d.createElement("div"); bx.className = "tl__vm"; bx.hidden = true;
      bx.innerHTML = `<div class="tl__vmb"><span>${Q.m}</span><div role="group" aria-label="${Q.m}">${["fdm", "resin"].map((k, i) => `<button type="button" data-how="${k}" aria-pressed="false">${Q.mt[i]}</button>`).join("")}</div></div><div class="tl__vmb"><div role="group" aria-label="${Q.g}">${[["", Q.s], ["layer", Q.l], ["wire", Q.w]].map(([k, t]) => `<button type="button" data-vm="${k}" aria-pressed="${!k}">${t}</button>`).join("")}</div><button type="button" data-dark aria-pressed="false">${Q.dk}</button><button type="button" class="is-key" data-bad aria-pressed="false">${Q.bad}</button><button type="button" data-dir>${Q.dir}</button></div><div class="tl__dir" role="status" aria-live="polite" hidden><p></p><button type="button" hidden>${Q.dirU}</button></div><div class="tl__bad" role="status" aria-live="polite" hidden></div><div class="tl__vml" hidden><label class="tl__vmr"><output></output><input type="range" min="1" max="1" value="1" aria-label="${Q.sl}"></label><label>${Q.h} <select data-lh></select></label><label>${Q.c} <select data-lc><option value="kind">${Q.kind}</option><option value="part">${Q.part}</option></select></label><ul></ul><p></p></div>`;
      view.after(bx); const mb = [...bx.querySelectorAll("[data-vm]")], dk = bx.querySelector("[data-dark]"), lay = bx.querySelector(".tl__vml"), rg = lay.querySelector("input"), ot = lay.querySelector("output"), lc = lay.querySelector("[data-lc]"), key = lay.querySelector("ul"); let dark = null, sT = 0;
      const hn = view.querySelector(".tl__hint"); if (hn) hn.textContent = Q.hint;
      const lh = lay.querySelector("[data-lh]"), hb = [...bx.querySelectorAll("[data-how]")], part = () => (vm.cur || vm.n()) / vm.n(), keep = (f) => { vm.cur = f >= 1 ? 0 : Math.max(1, Math.round(f * vm.n())); };
      const howSet = (k) => { const f = part(), H = HOW[k]; vm.how = k; vm.h = H.h; keep(f); hb.forEach((b) => b.setAttribute("aria-pressed", b.dataset.how === k)); lh.innerHTML = H.hs.map((v) => `<option value="${v}">${v} mm</option>`).join(""); lh.value = H.h; lc.options[0].textContent = k === "resin" ? (EN ? "By area" : "부분별") : Q.kind; key.innerHTML = (k === "resin" ? Q.kR : Q.k).map(([t, c]) => `<li><i style="background:${c}"></i>${t}</li>`).join(""); lay.querySelector("p").textContent = k === "resin" ? Q.nR : Q.n; };
      let how0 = ""; try { how0 = localStorage.getItem("p3-how"); } catch (e) {} howSet(how0 === "resin" ? "resin" : "fdm");
      hb.forEach((b) => b.addEventListener("click", () => { if (b.dataset.how === vm.how) return; howSet(b.dataset.how); vm.mark(); try { localStorage.setItem("p3-how", vm.how); } catch (e) {} if (nudgeEl) nudgeEl.remove(); see(); if (bB.getAttribute("aria-pressed") === "true") badOn(); else if (TIDY && vm.pk) badOn(true); window.gtag && gtag("event", "p3_print_method", { method: vm.how }); }));
      const see = () => { mb.forEach((b) => b.setAttribute("aria-pressed", vm.mode === b.dataset.vm)); const on = dark === null ? vm.mode === "layer" : dark; dk.setAttribute("aria-pressed", on); view.classList.toggle("is-dark", on && !!info); lay.hidden = vm.mode !== "layer"; if (info) { const n = vm.n(), a = vm.cur || n; rg.max = n; rg.value = a; const t = Q.at(fmt(a, 0), fmt(n, 0), len(Math.min(info.size[2], a * vm.h))); ot.textContent = t; rg.setAttribute("aria-valuetext", t); lc.value = vm.kind() ? "kind" : "part"; key.hidden = !vm.kind(); } kick(); };
      mb.forEach((b) => b.addEventListener("click", () => { vm.mode = b.dataset.vm; if (nudgeEl) nudgeEl.remove(); see(); window.gtag && vm.mode && gtag("event", "p3_view_mode", { mode: vm.mode }); }));
      dk.addEventListener("click", () => { dark = dk.getAttribute("aria-pressed") !== "true"; see(); });
      rg.addEventListener("input", () => { vm.cur = +rg.value; vm.drag = true; clearTimeout(sT); sT = setTimeout(() => { vm.drag = false; kick(); }, 180); see(); });
      lay.querySelector("[data-lh]").addEventListener("change", (e) => { const f = part(); vm.h = +e.target.value; keep(f); see(); });
      lc.addEventListener("change", () => { vm.fc = lc.value; see(); });
      const bB = bx.querySelector("[data-bad]"), bO = bx.querySelector(".tl__bad"), mkE = (n, t, c) => { const e = d.createElement(n); if (t) e.textContent = t; if (c) e.className = c; if (n === "button") e.type = "button"; return e; };
      const badOff = () => { bad.job++; bad.on = false; bad.cur = null; bad.types = []; bad.lines = null; bad.vao = null; dropGl(bad.parts); bad.parts = []; bB.setAttribute("aria-pressed", "false"); bO.hidden = true; bO.textContent = ""; kick(); };
      const showView = () => { const b = view.getBoundingClientRect(); if (b.top < 60 || b.bottom > innerHeight) scrollTo({ top: scrollY + b.top - 90, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }; // 휴대폰에서는 단추가 화면 아래에 있어 3D 화면까지 올려 준다
      const goTo = (a) => { showView(); // 하자가 있는 자리가 화면 가운데 크게 오도록 돌리고 확대한다
        const b = scene(), k0 = 2 / Math.max(1e-6, Math.hypot(...b.size)), l = a.n ? Math.hypot(...a.n) || 1 : 1, y1 = a.n && Math.hypot(a.n[0], a.n[1]) > l * .1 ? Math.atan2(-a.n[0], -a.n[1]) + .25 : yaw, p1 = a.n ? Math.max(-1.1, Math.min(1.2, Math.asin(Math.max(-1, Math.min(1, a.n[2] / l))) + .15)) : -.3, z1 = Math.max(1, Math.min(30, .34 / Math.max(a.r * k0, .008)));
        const s0 = [Math.atan2(Math.sin(yaw - y1), Math.cos(yaw - y1)) + y1, pitch, zoom, ox, oy, flat]; yaw = y1; pitch = p1; zoom = z1; ox = oy = flat = 0; const K = camK(), q = toScreen(K, ...a.c), e1 = [y1, p1, z1, 1 - q[0] / K.w * 2, q[1] / K.h * 2 - 1, 0], me = ++glide, t0 = performance.now(), D = matchMedia("(prefers-reduced-motion: reduce)").matches ? 1 : 420;
        const step = (t) => { if (me !== glide) return; const k = Math.min(1, Math.max(0, (t - t0) / D)), e = 1 - (1 - k) ** 3, m = s0.map((v, i) => (k === 1 ? e1[i] : v + (e1[i] - v) * e)); [yaw, pitch, zoom, ox, oy, flat] = m; moved = performance.now(); kick(); if (k < 1) requestAnimationFrame(step); }; [yaw, pitch, zoom, ox, oy, flat] = s0; requestAnimationFrame(step);
      };
      const badOn = async (auto) => { // auto: 뷰어에서 자동 검사가 끝난 뒤 목록만 채운다. 모델 위 표시는 '위치 보기'를 눌렀을 때
        auto = auto === true; badOff(); const me = ++bad.job; if (!auto) { bB.setAttribute("aria-pressed", "true"); if (nudgeEl) nudgeEl.remove(); } bO.hidden = false; if (!chosen().length) { bO.textContent = T.off; return; } if (info.tris > 1.2e6) { bO.textContent = Q.big; return; }
        bO.textContent = Q.run; let r; try { r = vm.raw ? { ...vm.raw.r, types: vm.raw.r.types.map((t) => ({ ...t, i: -1 })), parts: vm.raw.r.parts.map((p) => ({ ...p, vao: null })) } : await findBad(() => me === bad.job && !!info); } catch (e) { r = { fail: 1 }; } if (!r || me !== bad.job) return; if (r.fail) { bO.textContent = Q.big; return; }
        const resin = vm.how === "resin"; r.types = r.types.filter((t) => t.k !== "trap" || resin); if (resin) { let c = null; try { c = vm.raw ? vm.raw.cups : await findCups(() => me === bad.job && !!info); } catch (e) {} if (me !== bad.job) return; if (c && c.length) r.types.splice(r.types[0] && r.types[0].k === "trap" ? 1 : 0, 0, { k: "cup", at: c, n: c.length, i: -1 }); } bad.on = !auto; bad.types = r.types; bad.lines = r.lines; bad.parts = r.parts; bO.textContent = "";
        const ul = mkE("ul"); for (const t of r.types) { const [name, count, why] = Q.t[t.k], li = mkE("li"), tx = mkE("div"), b = mkE("button", Q.see); tx.append(mkE("b", `${name} ${count(fmt(t.at.length, 0), fmt(t.n, 0))}`), mkE("span", TIDY ? Q.why[t.k] : why)); if (TIDY) tx.title = why; li.append(tx, b); ul.appendChild(li);
          b.addEventListener("click", () => { bad.on = true; bad.cur = t; t.i = (t.i + 1) % t.at.length; b.textContent = t.at.length > 1 ? `${Q.next} (${t.i + 1}/${t.at.length})` : Q.see; if (t.at[t.i].cut) { vm.mode = "layer"; vm.cur = Math.max(1, Math.min(vm.n() - 1, Math.round((t.at[t.i].c[2] - info.mn[2]) / vm.h))); see(); } else if (vm.mode === "layer" && vm.cur) { vm.cur = 0; see(); } goTo(t.at[t.i]); }); }
        if (TIDY) { const o = r.over > .005, li = mkE("li"), tx = mkE("div"), a = mkE("div", "", "tl__two2"), b = mkE("button", Q.see), c = mkE("button", Q.dir); tx.append(mkE("b", o ? Q.sup(fmt(r.over * 100, r.over < .1 ? 1 : 0)) : Q.sup0), mkE("span", o ? Q.supW : Q.supW0)); if (o) a.append(b); a.append(c); li.append(tx, a); ul.append(li); b.addEventListener("click", () => { bad.cur = null; vm.mode = "layer"; vm.fc = "kind"; vm.cur = 0; glide++; pitch = -.35; zoom = 1; ox = oy = flat = 0; showView(); see(); }); c.addEventListener("click", () => bx.dirGo()); }
        else if (r.over > .005) { const li = mkE("li"), tx = mkE("div"), b = mkE("button", Q.ovB); tx.appendChild(mkE("b", Q.ov(fmt(r.over * 100, r.over < .1 ? 1 : 0)))); li.append(tx, b); ul.appendChild(li); b.addEventListener("click", () => { vm.mode = "layer"; vm.fc = "kind"; vm.cur = 0; glide++; pitch = -.35; zoom = 1; ox = oy = flat = 0; showView(); see(); }); }
        // 얇은 벽도 함께 잰다. 위 목록을 먼저 보여 주고 이어서 채운다
        bO.appendChild(ul); const wt = mkE("p", Q.thinR); bO.appendChild(wt); kick(); let th = dm.found; if (!th) { try { th = await findThin(3, () => me === bad.job && !!info); } catch (e) { th = null; } if (me !== bad.job) return; if (th && !th.fail) dm.found = th; }
        wt.remove(); const tp = th && !th.fail ? th.under(1.5) * 100 : 0, tt = tp >= .1 ? Q.thinN(1.5, fmt(tp, tp < 1 ? 1 : 0)) : "";
        if (!LITHO && (tt || (TIDY && th && !th.fail))) { const li = mkE("li"), tx = mkE("div"), b = mkE("button", TIDY ? (tt ? Q.see : Q.limB) : Q.ovB); if (TIDY) tx.append(mkE("b", tt ? Q.thinS(fmt(tp, tp < 1 ? 1 : 0)) : Q.thin0), mkE("span", tt ? Q.thinSW + (!resin && th.under(.42) >= .001 ? Q.thinF(fmt(th.under(.42) * 100, th.under(.42) < .01 ? 1 : 0)) : "") : Q.thin0W)); else tx.append(mkE("b", tt), mkE("span", Q.thinW + (!resin && th.under(.42) >= .001 ? Q.thinF(fmt(th.under(.42) * 100, th.under(.42) < .01 ? 1 : 0)) : ""))); li.append(tx, b); ul.insertBefore(li, ul.children[r.types.length] || null); b.addEventListener("click", () => { bad.cur = null; vm.mode = ""; glide++; zoom = 1; ox = oy = flat = 0; dm.lim = 1.5; limS.value = "1.5"; showView(); see(); thinOn(); }); }
        if (TIDY && !r.types.some((t) => ["open", "flip", "multi"].includes(t.k))) { const li = mkE("li"), tx = mkE("div"); tx.append(mkE("b", Q.ok0), mkE("span", Q.ok0W)); li.append(tx); ul.append(li); }
        if (!ul.children.length) ul.remove(); if (!TIDY && !r.types.length && !tt) bO.insertBefore(mkE("p", Q.no, "is-ok"), bO.firstChild); bO.appendChild(mkE("p", Q.bn));
        if (r.types.length || tt) { const w = mkE("div", "", "tl__badb"), b = mkE("button", Q.ask, "is-fix"); if (!TIDY) w.appendChild(b); if (r.types.some((t) => !["air", "trap", "cup"].includes(t.k)) && !/stl-repair/.test(location.pathname)) { const a = mkE("a", Q.rep); a.href = (EN ? "/en" : "") + "/3d-tools/stl-repair/"; w.appendChild(a); } if (w.children.length) bO.appendChild(w);
          const say3 = r.types.map((t) => `${Q.t[t.k][0]} ${Q.t[t.k][1](fmt(t.at.length, 0), fmt(t.n, 0))}`).concat(tt || []).concat(`${Q.m} ${Q.mt[resin ? 1 : 0]}`).join(", "); b.addEventListener("click", () => { window.gtag && gtag("event", "p3_defect_fix", { lead_page: location.pathname }); handoff().catch(() => null).then((h) => { if (!formHere(`${Q.ask}: ${say3}`, h)) location.href = EN ? "/en/3d-printing/#quote" : "/3d-printing/#quote"; }); }); }
        window.gtag && gtag("event", "p3_defects", { found: r.types.length }); kick();
      };
      bB.addEventListener("click", () => (TIDY ? auto() : bB.getAttribute("aria-pressed") === "true" ? badOff() : badOn()));
      vm.badOn = !TIDY ? badOn : async () => { if (xt.tf) xt.tf.open = true; if (vm.go) vm.go("chk"); if (!vm.pk) await auto(); bad.on = !!vm.pk; bO.querySelector("li button")?.click(); kick(); };
      // 단추를 누르지 않아도 되는 자동 검사: 같은 검사를 화면을 바꾸지 않고 돌려 글로만 돌려준다 (파일을 열었을 때 · 관리자 문의함)
      vm.scan = async (live) => {
        if (!info || !chosen().length) return null; if (info.tris > 1.2e6) return { big: 1 };
        const r = await findBad(live); if (!r) return null; if (r.fail) return { big: 1 };
        const cups = (await findCups(live)) || []; if (!live()) return null; vm.raw = { r, cups }; let th = dm.found; if (!th) { th = await findThin(3, live); if (!live()) return null; if (th && !th.fail) dm.found = th; }
        const tp = th && !th.fail ? th.under(1.5) * 100 : 0, one = (resin) => {
          const ty = r.types.filter((t) => t.k !== "trap" || resin).concat(resin && cups.length ? [{ k: "cup", at: cups, n: cups.length }] : []), nm = (t) => `${Q.t[t.k][0]} ${Q.t[t.k][1](fmt(t.at.length, 0), fmt(t.n, 0))}`, tt = tp >= .1 ? [Q.thinN(1.5, fmt(tp, tp < 1 ? 1 : 0))] : [];
          return { all: ty.map(nm).concat(LITHO ? [] : tt), fix: ty.filter((t) => t.k !== "air").map(nm).concat(tp >= 1 && !MADE ? tt : []) }; }; // fix = 받침만으로는 해결되지 않아 파일을 고쳐야 하는 것
        return { fdm: one(false), resin: one(true), over: Math.round(r.over * 1000) / 10, size: info.size.map((v) => Math.round(v * 10) / 10) };
      };
      let pT = 0, pJ = 0; vm.peek = () => {
        clearTimeout(pT); ++pJ; vm.pk = vm.raw = null; vm.busy = vm.big = false; bB.textContent = Q.bad; vm.note(); if (!info || QCHECK || info.tris > (innerWidth > 760 ? 1e6 : 3e5)) return vm.verdict?.(); vm.busy = true; vm.verdict?.();
        pT = setTimeout(auto, 700);
      };
      const auto = async () => {
        clearTimeout(pT); const me = ++pJ; let r = null; vm.busy = true; vm.verdict?.(); await new Promise((ok) => setTimeout(ok, 30)); try { r = await vm.scan(() => me === pJ && !!info); } catch (e) {} if (me !== pJ) return; vm.busy = false; vm.big = !r || !!r.big;
        if (!vm.big) { vm.pk = r; vm.mark(); vm.note(); if (TIDY && !bad.on) await badOn(true); } vm.verdict?.();
      };
      vm.mark = () => { const n = vm.pk ? vm.pk[vm.how].all.length : 0; bB.textContent = Q.bad; if (n) { const e = mkE("em", fmt(n, 0)); e.setAttribute("aria-label", EN ? `${n} found` : `${n}가지 발견`); bB.append(" ", e); } vm.verdict?.(); };
      // 견적 창: 가격 위에 '고칠 곳' 한 줄. 가격은 그대로 볼 수 있고, 고쳐서 뽑고 싶으면 바로 문의로 간다
      vm.note = () => {
        if (!qdlg) return; qdlg.querySelector(".tl__qfix")?.remove(); const k = vm.pk; if (!k) return; const F = k.fdm.fix, S = k.resin.fix.filter((t) => !F.includes(t)); if (!F.length && !S.length) return;
        const w = mkE("div", "", "tl__qfix"), b = mkE("button", Q.ask), l = [F.join(", "), S.length ? (EN ? "for resin: " : "레진으로 뽑을 때 ") + S.join(", ") : ""].filter(Boolean).join(EN ? "; " : ", ");
        const p = mkE("p"); p.append(mkE("b", EN ? "Fix needed before printing" : "출력 전에 고칠 곳이 있습니다"), mkE("span", EN ? `${l}. You can still see the prices, and we can fix the file for you.` : `${l}. 가격은 그대로 보실 수 있고, 파일은 저희가 고쳐 드릴 수 있습니다.`)); w.append(p, b);
        b.addEventListener("click", () => { asked = true; vm.ask(F.concat(S.map((t) => (EN ? "Resin: " : "레진일 때 ") + t)), true); }); qdlg.querySelector(".tl__pop-basis").before(w);
      };
      vm.ask = (l, any) => { window.gtag && gtag("event", "p3_defect_fix", { lead_page: location.pathname, from: "auto" }); handoff().catch(() => null).then((h) => { if (!formHere(`${Q.ask}: ${l.concat(any ? [] : `${Q.m} ${Q.mt[vm.how === "resin" ? 1 : 0]}`).join(", ")}`, h)) location.href = EN ? "/en/3d-printing/#quote" : "/3d-printing/#quote"; }); };
      const dB = bx.querySelector("[data-dir]"), dO = bx.querySelector(".tl__dir"), dT = dO.querySelector("p"), dU = dO.querySelector("button"); let dJ = 0, dM = null, dK = false; // dM = 지금까지 돌린 만큼
      const tell = (t, u) => { dO.hidden = !t; dT.textContent = t; dU.hidden = !u; }, turn = (R) => { const was = bB.getAttribute("aria-pressed") === "true"; dK = true; turnAll(R); dK = false; showView(); if (was) badOn(); }, canUndo = () => !!dM && parts.every((p) => p.turned && p.turned === p.pos);
      bx.dirGo = async () => {
        const me = ++dJ; if (nudgeEl) nudgeEl.remove(); if (!chosen().length) return tell(T.off); if (info.tris > 1.2e6) return tell(Q.big); tell(Q.dirR); let r; try { r = await findDir(() => me === dJ && !!info, vm.how === "resin"); } catch (e) { r = me === dJ ? { fail: 1 } : null; } if (!r || me !== dJ) return; if (r.fail) return tell(Q.big);
        const pc = (v) => fmt(v * 100, v < .1 ? 1 : 0); window.gtag && gtag("event", "p3_orient", { method: vm.how, same: r.same ? 1 : 0 }); if (r.same) return tell(Q.dirS(pc(r.now.over)), canUndo());
        const R = dirTo(r.best.d), U = canUndo() ? dM : [1, 0, 0, 0, 1, 0, 0, 0, 1]; turn(R); dM = [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => R[i * 3] * U[j] + R[i * 3 + 1] * U[3 + j] + R[i * 3 + 2] * U[6 + j]));
        tell(Q.dirY(pc(r.now.over), pc(r.best.over)) + (vm.how === "resin" ? (r.now.cup && !r.best.cup ? Q.dirC : "") : Q.dirB(r.best.base)) + Q.dirN, true);
      }; dB.addEventListener("click", bx.dirGo); vm.turn = turn; // 자동견적 화면의 방향 단추도 같은 계산을 쓴다
      dU.addEventListener("click", () => { if (canUndo()) turn([0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => dM[j * 3 + i]))); dM = null; tell(""); });
      vm.sync = () => { if (!dK) { dJ++; if (!canUndo()) { dM = null; tell(""); } else if (dU.hidden) tell(""); } badOff();  vm.cur = Math.min(vm.cur, vm.n()); if (vm.cur === vm.n()) vm.cur = 0; bx.hidden = !info; see(); vm.peek(); }; uB.forEach((b) => b.addEventListener("click", see));
    }

    // 화면 위 그림: 바닥 눈금은 모델 뒤(canvas 아래), 치수선은 모델 앞에
    dm.stop = () => { glide++; }; dm.floor = floor; dm.ov = ov;
    dm.over = () => {
      floor.textContent = ov.textContent = ""; if (!info || cv.parentNode !== view || !seen() || !info.size.every(Number.isFinite)) return;
      const K = camK(), S = (p) => toScreen(K, ...p), sc = scene(), put = (g, n, a, t) => { const e = d.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (t) e.textContent = t; g.appendChild(e); return e; };
      floor.setAttribute("viewBox", `0 0 ${K.w} ${K.h}`); ov.setAttribute("viewBox", `0 0 ${K.w} ${K.h}`);
      if (bad.on && bad.cur) bad.cur.at.slice(0, 60).forEach((a, i) => { const q = S(a.c); if (q[2] < .3) return; put(ov, "circle", { cx: q[0], cy: q[1], r: i === bad.cur.i ? Math.max(14, Math.min(K.h * .3, a.r * K.s * K.f / q[2] * K.h / 2 * Math.min(K.asp, 1) + 8)) : 6, class: i === bad.cur.i ? "is-bad is-now" : "is-bad" }); });
      const near = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) < .01; dirB.forEach((b) => b.setAttribute("aria-pressed", near(yaw, +b.dataset.y) && near(pitch, +b.dataset.p)));
      if (!dm.on) return;
      const z = info.mn[2];
      if (pitch > .06) { // 바닥 아래에서 올려다볼 때는 눈금을 숨긴다
        const big = Math.max(sc.size[0], sc.size[1], sc.size[2] * .5, 1e-3); let g = 1; for (const k of [1, 5, 10, 50, 100, 500, 1e3, 5e3, 1e4, 5e4, 1e5]) { g = k; if (big / k <= 16) break; } if (big / g > 16) g = 10 ** Math.ceil(Math.log10(big / 16)); // 아주 큰 모델에서 눈금 줄이 끝없이 늘지 않게
        const pad = Math.max(3, Math.ceil(big * .35 / g)), x0 = info.mn[0] - pad * g, y0 = info.mn[1] - pad * g, nx = Math.ceil((sc.mn[0] + sc.size[0] - info.mn[0]) / g) + pad * 2, ny = Math.ceil((sc.mn[1] + sc.size[1] - info.mn[1]) / g) + pad * 2, path = ["", ""];
        const line = (a, b, m) => { // 카메라 뒤로 넘어가는 부분은 잘라 낸다
          let A = S(a), B = S(b); const lim = .5; if (A[2] < lim && B[2] < lim) return; const cut = (p, q, P, Q) => { const t = (lim - P[2]) / (Q[2] - P[2]); return S(p.map((v, k) => v + (q[k] - v) * t)); };
          if (A[2] < lim) A = cut(a, b, A, B); else if (B[2] < lim) B = cut(b, a, B, A); path[m] += `M${A[0].toFixed(1)} ${A[1].toFixed(1)}L${B[0].toFixed(1)} ${B[1].toFixed(1)}`; };
        for (let i = 0; i <= nx; i++) line([x0 + i * g, y0, z], [x0 + i * g, y0 + ny * g, z], (i - pad) % 5 ? 0 : 1); for (let i = 0; i <= ny; i++) line([x0, y0 + i * g, z], [x0 + nx * g, y0 + i * g, z], (i - pad) % 5 ? 0 : 1);
        put(floor, "path", { d: path[0] }); put(floor, "path", { d: path[1], class: "is-5" });
        put(ov, "text", { x: 12, y: K.w < 480 && !TIDY ? 20 : K.h - 12, class: "is-note" }, T.cell + (g >= 1000 ? `${g / 1000} m` : dm.unit === "cm" ? `${fmt(g / 10, 1)} cm` : g >= 10 ? `${g} mm (${g / 10} cm)` : `${g} mm`));
      }
      const mid = S(info.mn.map((v, k) => v + info.size[k] / 2)), a = info.mn, b = a.map((v, k) => v + info.size[k]);
      if (refBox) { const R = REFS[dm.ref], p = S([(refBox.mn[0] + refBox.mx[0]) / 2, refBox.mn[1], refBox.mx[2]]); for (const x of [refBox.mn[0], refBox.mx[0]]) for (const y of [refBox.mn[1], refBox.mx[1]]) p[1] = Math.min(p[1], S([x, y, refBox.mx[2]])[1]); if (p[2] > .3) { const t = `${R.n} · ${R.s}`, half = t.length * 4.4; put(ov, "text", { x: Math.max(half, Math.min(K.w - half, p[0])), y: Math.max(K.w < 480 && !TIDY ? 36 : 72, p[1] - 9), class: "is-ref" }, t); } }
      if (ms.mode || (xt.mk && !xt.res) || xt.only || (bad.on && bad.cur && bad.cur.i >= 0)) return; // 직접 재는 동안에는 치수선을 잠시 숨긴다
      const dim = (p, q, v) => { // 모서리에서 화면 바깥쪽으로 조금 띄워 긋는다
        const P = S(p), Q = S(q); if (P[2] < .3 || Q[2] < .3) return; const dx = Q[0] - P[0], dy = Q[1] - P[1], L = Math.hypot(dx, dy); if (L < 26) return;
        let nx = -dy / L, ny = dx / L; if ((P[0] + dx / 2 - mid[0]) * nx + (P[1] + dy / 2 - mid[1]) * ny < 0) { nx = -nx; ny = -ny; }
        const o = K.w < 480 ? 16 : 24, A = [P[0] + nx * o, P[1] + ny * o], B = [Q[0] + nx * o, Q[1] + ny * o], ux = dx / L, uy = dy / L, ar = (C, s) => `M${C[0]} ${C[1]}l${(ux * 9 - uy * 4) * s} ${(uy * 9 + ux * 4) * s}l${uy * 8 * s} ${-ux * 8 * s}z`;
        put(ov, "path", { d: `M${P[0]} ${P[1]}L${A[0] + nx * 4} ${A[1] + ny * 4}M${Q[0]} ${Q[1]}L${B[0] + nx * 4} ${B[1] + ny * 4}`, class: "is-ext" }); put(ov, "path", { d: `M${A[0]} ${A[1]}L${B[0]} ${B[1]}`, class: "is-line" }); put(ov, "path", { d: ar(A, 1) + ar(B, -1), class: "is-tip" });
        if (Math.abs(A[0] + B[0] - K.w) > K.w || Math.abs(A[1] + B[1] - K.h) > K.h) return; const t = len(v), w = t.length * (K.w < 480 ? 7 : 7.8) + 14, H = K.w < 480 ? 21 : 24, x = Math.max(w / 2 + 4, Math.min(K.w - w / 2 - 4, (A[0] + B[0]) / 2)), y0 = TIDY && !xt.res && x - w / 2 < 16 + top.firstChild.offsetWidth ? 14 + top.firstChild.offsetHeight : 0, y = Math.max(y0 + H / 2 + 4, Math.min(K.h - H / 2 - 4, (A[1] + B[1]) / 2)); // 왼쪽 위 방향 단추에 치수가 가리지 않게
        put(ov, "rect", { x: x - w / 2, y: y - H / 2, width: w, height: H, rx: 4 }); put(ov, "text", { x, y: y + 4.5, class: "is-num" }, t);
      };
      const eye = [-Math.sin(yaw) * Math.cos(pitch), -Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch)], fx0 = eye[0] > .02 ? b[0] : eye[0] < -.02 ? a[0] : a[0], fy0 = eye[1] > .02 ? b[1] : a[1], bz = pitch < -.06 ? b[2] : a[2]; // 카메라에 가까운 쪽 모서리
      if (Math.abs(eye[0]) < .96) dim([a[0], fy0, bz], [b[0], fy0, bz], info.size[0]);
      if (Math.abs(eye[1]) < .96) dim([fx0, a[1], bz], [fx0, b[1], bz], info.size[1]);
      if (Math.abs(eye[2]) < .96) { let best = null, far = -1; for (const x of [a[0], b[0]]) for (const y of [a[1], b[1]]) { const s = S([x, y, (a[2] + b[2]) / 2]), g = s[0] - mid[0], v = Math.abs(g) + (refBox ? (g < 0 ? K.w : 0) : g > 0 ? 1 : 0); if (v > far) { far = v; best = [x, y]; } } if (best) dim([...best, a[2]], [...best, b[2]], info.size[2]); }
    };
  }

  // ── 뷰어 더하기: 전체 화면 · 표시하고 문의 · 치수가 적힌 그림 · 소재 미리보기 · 고치기 전후 비교 ──────────
  if (root.querySelector(".tl__view")) {
    const T = EN ? { full: "Full screen", shut: "Close", mk: "Mark the model and ask", mkOff: "Finish marking", mkT: "Mark and ask", mk0: "Tap the spot you want changed or want to ask about, then write a note. You can turn the model and mark up to 8 spots.", ph: "e.g. make this hole 5 mm", del: "Remove", go: "Send marked picture and ask", save: "Save picture only", miss: "Tap the model surface.", max: "You can mark up to 8 spots.", memo: "Note", none: "(no note)", ask: "Marked on the model", sheet: "Save picture with dimensions (front, side, top)", making: "Drawing the picture…", saved: "Picture saved.", v: ["Front", "Side", "Top", "3D"], size: "Size (W × D × H)", vol: "Volume", wt: "Est. weight", foot: "Measured from the 3D file. For reference, not a manufacturing drawing.", mat: "Preview material", m0: "File color", mats: { white: "White resin", black: "Black resin", clear: "Clear resin", nylon: "White nylon", gray: "Gray nylon", steel: "Stainless steel" }, matN: "This is only an on-screen impression. Real color and texture differ a little.", matQ: "See prices by material", was: "Before", now: "After", wasT: "Before and after repair", wasN: "Red lines are open edges, green areas are the filled holes. Drag the bar to compare.", wasX: "Stop comparing" }
      : { full: "전체 화면", shut: "닫기", mk: "모델에 표시하고 문의하기", mkOff: "표시 끝내기", mkT: "표시하고 문의", mk0: "고치고 싶거나 궁금한 곳을 모델에서 누르고 메모를 적어 주세요. 돌려 가며 8곳까지 표시할 수 있습니다.", ph: "예: 이 구멍을 5mm로", del: "지우기", go: "표시한 그림과 함께 문의", save: "그림만 저장", miss: "모델 겉면을 눌러 주세요.", max: "8곳까지 표시할 수 있습니다.", memo: "메모", none: "(메모 없음)", ask: "모델에 표시한 곳", sheet: "치수가 적힌 그림으로 저장", making: "그림을 만드는 중…", saved: "그림을 저장했습니다.", v: ["앞", "옆", "위", "입체"], size: "크기 (가로 × 세로 × 높이)", vol: "부피", wt: "예상 무게", foot: "3D 파일에서 잰 값입니다. 참고용 그림이며 제작 도면은 아닙니다.", mat: "소재 미리보기", m0: "파일 색 그대로", mats: { white: "흰색 레진", black: "검정 레진", clear: "투명 레진", nylon: "흰색 나일론", gray: "회색 나일론", steel: "스테인리스" }, matN: "화면으로 보는 느낌이며 실제 색과 결은 조금 다릅니다.", matQ: "소재별 금액 보기", was: "고치기 전", now: "고친 뒤", wasT: "고치기 전후 비교", wasN: "빨간 선은 열려 있던 곳, 초록색은 메운 곳입니다. 막대를 밀어 비교해 보세요.", wasX: "비교 끝내기" };
    const view = root.querySelector(".tl__view"), NS = "http://www.w3.org/2000/svg", mkE = (n, c, t) => { const e = d.createElement(n); if (c) e.className = c; if (t) e.textContent = t; if (n === "button") e.type = "button"; return e; }, ga = (n) => window.gtag && gtag("event", n, { lead_page: location.pathname });
    // 화면과 단추들을 한 덩어리로 묶는다 (전체 화면일 때 함께 커지게)
    const stage = mkE("div", "tl__stage"), side = mkE("div", "tl__side"), top = root.querySelector(".tl__dm"); top.before(stage); stage.append(top, view, side); root.querySelectorAll(".tl__vm, .tl__dx, .tl__ms").forEach((e) => side.append(e));
    const fold = SIMPLE && !TIDY && mkE("details", "tl__fold"); if (fold) { fold.append(mkE("summary", "", EN ? "Inspect the model: layers, cross-section, defects" : "모델 자세히 살펴보기 (출력 층 · 하자 · 크기 비교)"), ...side.children); side.append(fold); }
    const hush = () => { if (nudgeEl) nudgeEl.remove(); }; cv.addEventListener("pointerdown", () => view.classList.add("is-used")); // 한 번 만져 봤으면 사용법 글을 지운다

    // 전체 화면: 화면을 꽉 채우고, 되는 기기에서는 브라우저 테두리도 숨긴다. 뒤로 가기 · Esc 로도 닫힌다
    const fs = mkE("button", "tl__fs"), IC = (p) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${p}"/></svg>`; view.append(fs);
    const fsUI = (on) => { fs.innerHTML = IC(on ? "M6 6l12 12M18 6 6 18" : "M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5") + `<span>${on ? T.shut : T.full}</span>`; fs.setAttribute("aria-label", on ? T.shut : T.full); }; fsUI(false);
    xt.full = (on, stay) => { // stay: 닫고 바로 다른 곳으로 옮겨 갈 때 (뒤로 가면 스크롤이 되돌아간다)
      if (on === stage.classList.contains("is-full")) return; stage.classList.toggle("is-full", on); if (fold && on) fold.open = true; if (xt.tf && on) xt.tf.open = true; d.documentElement.classList.toggle("is-tlfull", on); fsUI(on); xt.place?.(); hush(); kick();
      if (on) { ga("p3_fullscreen"); history.pushState({ tlfull: 1 }, ""); d.documentElement.requestFullscreen?.().catch(() => {}); }
      else { if (d.fullscreenElement) d.exitFullscreen().catch(() => {}); if (history.state && history.state.tlfull) { if (stay) history.replaceState(null, ""); else history.back(); } }
    };
    fs.addEventListener("click", () => xt.full(!stage.classList.contains("is-full")));
    addEventListener("popstate", () => { if (!(history.state && history.state.tlfull)) xt.full(false); });
    d.addEventListener("fullscreenchange", () => { if (!d.fullscreenElement) xt.full(false); else kick(); });
    d.addEventListener("keydown", (e) => { if (e.key === "Escape" && !d.querySelector("dialog[open]")) xt.full(false); });

    // 화면에 보이는 것(바닥 눈금 · 모델 · 치수선 · 표시)을 그림판에 옮긴다
    const pins = d.createElementNS(NS, "svg"); pins.setAttribute("class", "tl__pins"); pins.setAttribute("aria-hidden", "true"); view.append(pins);
    const ink = (g, s) => { if (s) for (const e of s.children) {
      const c = getComputedStyle(e), a = (n) => +e.getAttribute(n) || 0, k = e.tagName; g.globalAlpha = +c.opacity; g.lineJoin = "round"; g.fillStyle = c.fill === "none" ? "transparent" : c.fill; g.strokeStyle = c.stroke === "none" ? "transparent" : c.stroke; g.lineWidth = parseFloat(c.strokeWidth) || 1;
      if (k === "text") { g.font = `${c.fontWeight} ${c.fontSize} ${c.fontFamily}`; g.textAlign = c.textAnchor === "middle" ? "center" : "left"; if (c.stroke !== "none") g.strokeText(e.textContent, a("x"), a("y")); g.fillText(e.textContent, a("x"), a("y")); continue; }
      const p = k === "path" ? new Path2D(e.getAttribute("d")) : k === "polyline" ? new Path2D("M" + e.getAttribute("points").replace(/ /g, "L")) : new Path2D();
      if (k === "circle") p.arc(a("cx"), a("cy"), a("r"), 0, 7); if (k === "line") { p.moveTo(a("x1"), a("y1")); p.lineTo(a("x2"), a("y2")); } if (k === "rect") p.rect(a("x"), a("y"), a("width"), a("height"));
      if (c.fill !== "none") g.fill(p); if (c.stroke !== "none") g.stroke(p);
    } g.globalAlpha = 1; };
    const copy = (g, x, y, w, h) => {
      const W = cv.clientWidth, H = cv.clientHeight, k = Math.min(w / W, h / H); g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = view.classList.contains("is-dark") ? "#3a3c43" : "#f1f4f8"; g.fillRect(x, y, w, h);
      g.translate(x + (w - W * k) / 2, y + (h - H * k) / 2); g.scale(k, k); ink(g, dm.floor); if (xt.was) xt.was.copy(g, W, H); if (cv.width && cv.height) g.drawImage(cv, 0, 0, W, H); for (const s of [dm.ov, view.querySelector(".tl__ov"), pins]) ink(g, s); g.restore();
    };
    const cam = () => [yaw, pitch, zoom, ox, oy, flat], aim = (c) => { [yaw, pitch, zoom, ox, oy, flat] = c; };
    // 정해진 방향마다 한 번씩 그려서 옮기고, 끝나면 보던 화면으로 되돌린다
    function studio(cams, w, f) {
      const was = { c: cam(), mode: vm.mode, on: dm.on, hi, dark: view.classList.contains("is-dark") }; dm.stop(); hi = -1; vm.mode = ""; view.classList.remove("is-dark"); xt.res = Math.max(1, Math.min(3, w / Math.max(1, cv.clientWidth)));
      try { cams.forEach((c, i) => { aim(c); moved = lastT = slow = 0; draw(); f(i); }); }
      finally { aim(was.c); vm.mode = was.mode; dm.on = was.on; hi = was.hi; xt.res = 0; xt.only = null; view.classList.toggle("is-dark", was.dark); draw(); }
    }
    const paper = (w, h) => { const c = d.createElement("canvas"); c.width = w; c.height = h; const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); return [c, g]; };
    const type = (g, t, x, y, px, o = {}) => { g.font = `${o.b ? 700 : 400} ${px}px ${getComputedStyle(root).fontFamily}`; g.fillStyle = o.c || "#0f1216"; g.textAlign = o.r ? "right" : "left"; let s = String(t); if (o.w) while (s.length > 2 && g.measureText(s).width > o.w) s = s.slice(0, -2) + "…"; g.fillText(s, x, y); };
    const wrap = (g, t, w, n) => { const out = []; let l = ""; for (const ch of t) { if (g.measureText(l + ch).width > w) { out.push(l); l = ""; if (out.length === n) return out; } l += ch; } if (l) out.push(l); return out; };
    const blobOf = (c, t, q) => new Promise((ok) => c.toBlob(ok, t, q));
    const facts = () => `${T.size} ${info.size.map((v) => fmt(v, 1)).join(" × ")} mm`;

    // 보던 화면 그대로 저장할 때도 치수선을 함께 담는다
    xt.png = async () => { if (!cv.clientWidth || !cv.clientHeight) return; const r = Math.max(2, Math.min(devicePixelRatio || 1, 3)), [c, g] = paper(Math.round(cv.clientWidth * r), Math.round(cv.clientHeight * r)); xt.res = r; moved = lastT = slow = 0; draw(); copy(g, 0, 0, c.width, c.height); xt.res = 0; draw(); save(await blobOf(c, "image/png"), baseName + ".png"); };
    // 치수 그림: 앞 · 옆 · 위 · 입체를 한 장에
    const pngB = $("[data-png]");
    if (pngB) { const b = mkE("button", "btn btn--ghost", T.sheet); b.dataset.sheet = ""; pngB.after(b); b.addEventListener("click", async () => {
      if (!info || (!paid && !(await gate()))) return; paid = true; say(T.making); await paint(); if (!info) return; ms.stop?.(); xt.mkSet(false); bad.cur = null;
      const [c, g] = paper(2480, 1754), m = 70, gp = 36, cw = (2480 - m * 2 - gp) / 2, ch = 700, y0 = 190; dm.on = true;
      type(g, baseName, m, 100, 46, { b: 1, w: 1300 }); type(g, facts(), m, 152, 28, { c: "#4b5563" }); type(g, `${T.vol} ${fmt(info.vol / 1000, 1)} cm³   ${T.wt} ${gram(info.est)}`, 2480 - m, 152, 28, { c: "#4b5563", r: 1 });
      const b = scene().size, dg = Math.hypot(...b), as = cv.clientWidth / cv.clientHeight, z = Math.min(1.7, .74 / (.8 * Math.max(Math.max(b[1], b[2]) * Math.min(as, 1), Math.max(b[0], b[1]) / Math.max(as, 1)) / dg)); // 앞 · 옆 · 위는 같은 배율로, 칸에 맞게 크게
      studio([[0, 0, z, 0, 0, 1], [-Math.PI / 2, 0, z, 0, 0, 1], [0, Math.PI / 2, z, 0, 0, 1], [.7, .55, 1, 0, 0, 0]], cw, (i) => { const x = m + (i % 2) * (cw + gp), y = y0 + (i >> 1) * (ch + gp); copy(g, x, y, cw, ch); type(g, T.v[i], x + 24, y + 48, 32, { b: 1 }); });
      type(g, T.foot, m, 1754 - 42, 26, { c: "#4b5563" }); type(g, EN ? "UrTeam  ur-team.com" : "유어팀  ur-team.com", 2480 - m, 1754 - 42, 28, { b: 1, r: 1 });
      save(await blobOf(c, "image/png"), baseName + (EN ? "_dimensions.png" : "_치수.png")); say(T.saved); beacon("export"); ga("p3_dim_sheet");
    }); }

    // 표시하고 문의: 누른 자리에 번호를 꽂고 메모를 받는다. 번호는 삼각형에 붙어 있어 크기를 바꾸거나 돌려도 따라온다
    const box = mkE("div", "tl__mk"), mB = mkE("button", "tl__mkb"), body = mkE("div", "tl__mkp"), tip = mkE("p", "tl__mso", T.mk0), ol = mkE("ol"), acts = mkE("div", "tl__mka"), goB = mkE("button", "is-go", T.go), svB = mkE("button", "", T.save);
    mB.innerHTML = IC("M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21zM12 12.2a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6z") + `<span>${T.mk}</span>`; mB.setAttribute("aria-pressed", "false"); tip.setAttribute("role", "status"); acts.append(goB, svB); body.append(tip, ol, acts); box.append(mB, body); box.hidden = true; side.prepend(box);
    const spot = (m) => { const { q, ix, i, u, v } = m; if (parts.includes(q) && q.idx === ix) { const V = q.pos, A = ix[i] * 3, B = ix[i + 1] * 3, C = ix[i + 2] * 3, e = [0, 1, 2].map((k) => V[B + k] - V[A + k]), f = [0, 1, 2].map((k) => V[C + k] - V[A + k]), n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]], l = Math.hypot(...n) * m.s || 1; m.p = e.map((x, k) => V[A + k] + x * u + f[k] * v); m.n = n.map((x) => x / l); } return m; };
    const facing = (m, y = yaw, t = pitch) => -m.n[0] * Math.sin(y) * Math.cos(t) - m.n[1] * Math.cos(y) * Math.cos(t) + m.n[2] * Math.sin(t);
    const mkUI = () => { body.hidden = !xt.mk && !xt.marks.length; acts.hidden = !xt.marks.length; mB.setAttribute("aria-pressed", xt.mk); mB.querySelector("span").textContent = xt.mk ? T.mkOff : TIDY ? T.mkT : T.mk; view.classList.toggle("is-mk", xt.mk); };
    xt.mkSet = (on) => { if (on === xt.mk) return; xt.mk = on; if (on) { ms.stop?.(); hush(); tip.textContent = T.mk0; ga("p3_mark"); } mkUI(); kick(); };
    xt.clear = (all) => { if (xt.was) xt.was.off(); if (all) { xt.marks = []; xt.mk = false; ol.textContent = ""; } box.hidden = !info; mkUI(); };
    const list = () => { ol.textContent = ""; xt.marks.forEach((m, i) => {
      const li = mkE("li"), nb = mkE("button", "", String(i + 1)), inp = mkE("input"), x = mkE("button", "", "×"); nb.setAttribute("aria-label", `${i + 1}`); inp.maxLength = 120; inp.placeholder = T.ph; inp.value = m.t; inp.setAttribute("aria-label", `${T.memo} ${i + 1}`); x.setAttribute("aria-label", `${T.del} ${i + 1}`);
      inp.addEventListener("input", () => { m.t = inp.value; }); nb.addEventListener("click", () => { dm.stop(); aim(look(m)); kick(); }); x.addEventListener("click", () => { xt.marks.splice(i, 1); list(); kick(); }); li.append(nb, inp, x); ol.append(li); }); mkUI(); };
    const look = (m) => { spot(m); return facing(m, m.cam[0], m.cam[1]) > .05 ? m.cam : [Math.atan2(-m.n[0], -m.n[1]) + .3, Math.max(-1.1, Math.min(1.1, Math.asin(Math.max(-1, Math.min(1, m.n[2]))) + .15)), 1, 0, 0, 0]; }; // 표시한 뒤 모델을 돌려 세웠으면 그 면이 보이는 쪽에서 다시 본다
    mB.addEventListener("click", () => xt.mkSet(!xt.mk));
    let dn = null; cv.addEventListener("pointerdown", (e) => { dn = [e.clientX, e.clientY]; });
    cv.addEventListener("pointerup", (e) => {
      if (!xt.mk || !info || !dn || e.button > 0 || Math.hypot(e.clientX - dn[0], e.clientY - dn[1]) > 6) return;
      const b = cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, K = camK(), at = xt.marks.findIndex((m) => { const q = toScreen(K, ...spot(m).p); return facing(m) > 0 && Math.hypot(q[0] - x, q[1] - y) < 16; });
      if (at >= 0) return ol.children[at].querySelector("input").focus(); if (xt.marks.length >= 8) { tip.textContent = T.max; return; }
      const h = pickAt(x, y, true); if (!h) { tip.textContent = T.miss; return; } tip.textContent = T.mk0;
      xt.marks.push({ ...h, t: "", cam: cam() }); list(); kick(); if (matchMedia("(hover: hover)").matches) ol.lastChild.querySelector("input").focus({ preventScroll: true });
    });
    xt.over = () => { pins.textContent = ""; if (!info || cv.parentNode !== view || !(xt.only || xt.marks.length)) return;
      const K = camK(); pins.setAttribute("viewBox", `0 0 ${K.w} ${K.h}`); const put = (n, a, t) => { const e = d.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (t) e.textContent = t; pins.append(e); };
      xt.marks.forEach((m, i) => { if (xt.only && !xt.only.includes(m)) return; const q = toScreen(K, ...spot(m).p), c = facing(m) > -.02 ? "" : "is-back"; if (q[2] < .3) return; put("circle", { cx: q[0], cy: q[1], r: 13, class: c }); put("text", { x: q[0], y: q[1] + 5, class: c }, String(i + 1)); }); };
    async function marked() { // 같은 방향에서 표시한 것끼리 한 칸에 담고, 아래에 메모를 적는다
      const G = []; for (const m of xt.marks) { const c = look(m), g = G.find((x) => x.c.every((v, k) => Math.abs(v - c[k]) < 1e-3)); if (g) g.m.push(m); else G.push({ c, m: [m] }); }
      const cols = G.length > 1 ? 2 : 1, cw = cols > 1 ? 820 : 1200, ph = Math.round(cw * .72), gp = 24, m0 = 36, lh = 38, meas = paper(1, 1)[1]; type(meas, "", 0, 0, 26);
      for (const g of G) g.l = g.m.flatMap((m) => wrap(meas, `${xt.marks.indexOf(m) + 1}. ${m.t.trim() || T.none}`, cw - 16, 5));
      const rows = []; for (let i = 0; i < G.length; i += cols) rows.push(ph + 24 + lh * Math.max(...G.slice(i, i + cols).map((g) => g.l.length))); const [c, g] = paper(m0 * 2 + cw * cols + gp * (cols - 1), 110 + rows.reduce((a, b) => a + b + gp, 0) + 20);
      type(g, baseName, m0, 54, 32, { b: 1, w: c.width - m0 * 2 }); type(g, facts(), m0, 90, 22, { c: "#4b5563" });
      studio(G.map((x) => x.c), cw, (i) => { xt.only = G[i].m; const v = dm.on; dm.on = false; if (dm.over) dm.over(); xt.over(); dm.on = v; const x = m0 + (i % cols) * (cw + gp), y = 110 + rows.slice(0, Math.floor(i / cols)).reduce((a, b) => a + b + gp, 0); copy(g, x, y, cw, ph); G[i].l.forEach((t, k) => type(g, t, x + 4, y + ph + 34 + k * lh, 26)); });
      return blobOf(c, "image/jpeg", .88);
    }
    xt.shot = () => (info && xt.marks.length ? marked().catch(() => null) : Promise.resolve(null));
    svB.addEventListener("click", async () => { const b = await xt.shot(); if (b) { save(b, baseName + (EN ? "_marked.jpg" : "_표시.jpg")); say(T.saved); } });
    goB.addEventListener("click", async () => { goB.disabled = true; ga("p3_mark_ask"); const list = xt.marks.map((m, i) => `${i + 1}) ${m.t.trim() || T.none}`).join(" / ");
      try { const s = await xt.shot(), h = await handoff(s).catch(() => ({ shot: s })), item = `${T.ask}: ${list}`; xt.mkSet(false);
        if (!formHere(item, h)) { try { const pf = JSON.parse(sessionStorage.getItem("p3-prefill") || "{}"); pf.item = `${pf.item || baseName} · ${item}`; sessionStorage.setItem("p3-prefill", JSON.stringify(pf)); } catch (e) {} location.href = EN ? "/en/3d-printing/#quote" : "/3d-printing/#quote"; } } finally { goB.disabled = false; } });

    // 소재 미리보기: 색과 반짝임만 흉내 낸다 (그래픽 가속이 되는 기기에서만)
    const row = root.querySelector(".tl__dx");
    if (gl && row) { const lb = mkE("label", "", T.mat + " "), se = mkE("select"), nt = mkE("p", "tl__matn"), q = mkE("button", "", T.matQ); se.dataset.look = ""; se.innerHTML = `<option value="">${T.m0}</option>${Object.keys(XM).map((k) => `<option value="${k}">${T.mats[k]}</option>`).join("")}`; lb.append(se); row.querySelector("[data-ref]").closest("label").after(lb);
      nt.append(T.matN + " ", q); nt.hidden = true; row.append(nt); if (root.hasAttribute("data-compare")) q.remove(); q.addEventListener("click", () => openQuote());
      se.addEventListener("change", () => { xt.mt = se.value; nt.hidden = !xt.mt; if (xt.mt && vm.mode) root.querySelector('[data-vm=""]')?.click(); hush(); if (xt.mt) window.gtag && gtag("event", "p3_material", { material: xt.mt }); kick(); }); }

    // 고치기 전후 비교: 고치기 전 모델을 따로 들고 있다가 막대 왼쪽에 그린다
    xt.keep = (old, now) => {
      if (xt.was) xt.was.off(); const take = () => ({ parts, ranges, fx, glBufs, vao, posB, wire }), put = (o) => { ({ parts, ranges, fx, glBufs, vao, posB, wire } = o); }, cur = take(), gen = glGen, on = now.map((x) => x[0]), lines = [];
      for (const p of old) { const E = new Map(), I = p.idx, V = p.pos; for (let t = 0; t < I.length; t += 3) for (let j = 0; j < 3; j++) { const a = I[t + j], b = I[t + (j + 1) % 3], k = a < b ? a * 4294967296 + b : b * 4294967296 + a; E.set(k, E.has(k) ? 0 : [a, b]); } for (const e of E.values()) if (e) for (const v of e) lines.push(V[v * 3], V[v * 3 + 1], V[v * 3 + 2]); }
      glBufs = []; fx = []; vao = wire = null; parts = cur.parts.map((p) => (on.includes(p) ? old[on.indexOf(p)] : p)); upload(); let was = take(); put(cur);
      const L = { on: true, lines: new Float32Array(lines), parts: [], cur: null, vao: null, gen: -1 }, add = now.filter((x) => x[1] && x[1][1] > x[1][0]).map(([p, r]) => ({ pos: p.pos, idx: p.idx.slice(r[0], r[1]), col: [.13, .7, .36], thin: 1 }));
      const pic = mkE("canvas", "tl__wasc"), g = pic.getContext("2d"), bar = mkE("div", "tl__was"), rg = mkE("input"), xB = mkE("button", "", T.wasX), lab = mkE("div", "tl__wasb"), edge = mkE("i", "tl__wasl"); let x = .5;
      rg.type = "range"; rg.min = 0; rg.max = 100; rg.value = 50; rg.setAttribute("aria-label", T.wasT); lab.append(mkE("span", "", T.was), rg, mkE("span", "", T.now)); bar.append(mkE("b", "", T.wasT), lab, mkE("p", "", T.wasN), xB); cv.after(pic); view.append(edge); side.prepend(bar);
      const set = () => { x = rg.value / 100; pic.style.clipPath = `inset(0 ${(1 - x) * 100}% 0 0)`; edge.style.left = x * 100 + "%"; }; set(); rg.addEventListener("input", () => { set(); kick(); }); xB.addEventListener("click", () => { xt.was?.off(); kick(); });
      xt.was = { add, draw() { if (glGen !== gen) return xt.was.off(); const c = take(), b = { ...bad }; put(was); Object.assign(bad, L); xt.old = true; try { draw(); if (pic.width !== cv.width || pic.height !== cv.height) { pic.width = cv.width; pic.height = cv.height; } g.clearRect(0, 0, pic.width, pic.height); if (cv.width && cv.height) g.drawImage(cv, 0, 0); } finally { was = take(); L.vao = bad.vao; L.gen = bad.gen; Object.assign(bad, { vao: null, gen: -1 }, b); put(c); xt.old = false; } },
        wipe(w, h) { gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, Math.round(w * x), h); gl.clear(gl.COLOR_BUFFER_BIT); gl.disable(gl.SCISSOR_TEST); }, copy(g2, W, H) { g2.drawImage(pic, 0, 0, pic.width * x, pic.height, 0, 0, W * x, H); },
        off() { xt.was = null; pic.remove(); bar.remove(); edge.remove(); dropGl(add); if (glGen === gen) { was.glBufs.forEach((b) => gl.deleteBuffer(b)); was.fx.forEach((f) => f && gl.deleteVertexArray(f.vao)); gl.deleteVertexArray(was.vao); } } };
      vm.mode = ""; kick();
    };
    mkUI();
    if (TIDY) tidy();

    // 뷰어 화면 정리: 위에서 만든 단추를 그대로 옮겨 담는다(기능 · 연결은 같다). 결과 한 줄 → 네 칸 → 표시하고 문의 → 늘 보이는 문의 단추
    function tidy() {
      const W = EN ? { tabs: "Viewer tools", chk: "Check", ms: "Measure", vw: "View", pt: "Parts", how: "Print method", sec: "Section view", secS: "Cut the model to see inside", shape: "Shape", dim: "Dimensions", off: "Off", dark: "Dark background", ptS: "Hidden parts are left out of the download", mkH: "Mark on the model", mkS: "Tap a spot and leave a note", pr: "Starting price for printing", prS: "Calculated from this file", prB: "See prices", inf: "Model info", infS: "Volume, weight, triangles", more: "Look closer", moreS: "Check, measure, view, parts", see: "Show me where", opt: "Size, unit, split", dlH: "Download", dl: "Save as another format", dlS: "STL, 3MF, OBJ", busy: "Checking the model…", big: "This model is large, so the check has not run yet", bigS: "Triangles", bigB: "Run the check", far: "Too many triangles to check here", none: "No part is showing", fix: (n) => `${n} thing${n > 1 ? "s" : ""} to fix before printing`, look: (n) => `${n} thing${n > 1 ? "s" : ""} worth a look`, ok: "No defects found in the automatic check", parts: (n) => `${n} parts`, ask: "Ask us to fix and print", quote: "Get a quote as it is", talk: "KakaoTalk", d: "Distance", o: "Hole", w: "Wall", f: "Faces", thinX: "Clear marks" }
        : { tabs: "뷰어 도구", chk: "검사", ms: "재기", vw: "보기", pt: "부품", how: "출력 방식", sec: "단면 보기", secS: "모델을 잘라 속을 봅니다", shape: "모양", dim: "치수 표시", off: "끄기", dark: "어두운 배경", ptS: "끄면 화면과 내려받기에서 빠져요", mkH: "모델에 직접 표시하기", mkS: "고칠 곳을 누르고 메모를 남겨요", pr: "출력 시작 금액", prS: "지금 연 파일로 바로 계산해요", prB: "금액 보기", inf: "모델 정보", infS: "부피, 무게, 삼각형 수", more: "모델 자세히 살펴보기", moreS: "검사, 재기, 보기, 부품", see: "어디인지 보기", opt: "크기, 단위, 나눠 받기", dlH: "내려받기", dl: "다른 형식으로 받기", dlS: "STL, 3MF, OBJ", busy: "모델을 살펴보는 중이에요", big: "모델이 커서 아직 검사하지 않았어요", bigS: "삼각형", bigB: "검사하기", far: "삼각형이 너무 많아 여기서는 검사하기 어려워요", none: "켜져 있는 부품이 없어요", fix: (n) => `출력 전에 고칠 곳이 ${n}가지 있어요`, look: (n) => `확인해 볼 곳이 ${n}가지 있어요`, ok: "자동 검사로 찾은 하자가 없어요", parts: (n) => `부품 ${n}개`, ask: "고쳐서 출력 문의", quote: "이대로 출력 견적 받기", talk: "카톡 문의", d: "거리", o: "구멍 지름", w: "벽 두께", f: "면과 면", thinX: "표시 지우기" };
      root.classList.add("tl--tidy"); const q = (s) => root.querySelector(s), right = q(".tl__right"), line = (t, s, ...e) => { const w = mkE("div", "tl__ln"), n = mkE("div", "tl__ln-t", t); if (s) n.append(mkE("small", "", s)); w.append(n, ...e); return w; };
      const sw = (b, t) => { b.textContent = ""; b.className = "tl__sw2"; b.setAttribute("aria-label", t); return b; }, group = (sel) => q(sel).closest("[role=group]");
      const wall = !!q("[data-thin-out]"), sum = mkE("div", "tl__vd"), vT = mkE("p", "tl__vd-t"), vS = mkE("p", "tl__vd-s"); vT.setAttribute("role", "status"); sum.append(vT, vS);
      const bar = mkE("div", "tl__tabs"), P = {}, go = (k, by) => { const was = Object.keys(P).find((x) => !P[x].p.hidden); for (const x in P) { const on = x === k; P[x].b.setAttribute("aria-selected", on); P[x].b.tabIndex = on ? 0 : -1; P[x].p.hidden = !on; } if (by) P[k].b.focus();
        if (was === k) return; if (k !== "ms") ms.stop?.(); else if (!ms.mode && info) q('[data-m="d"]').click(); if (was === "chk") clear(); kick(); }, clear = () => { bad.cur = null; bad.on = false; if (!wall) dm.thinOff(); };
      bar.setAttribute("role", "tablist"); bar.setAttribute("aria-label", W.tabs);
      for (const k of ["chk", "ms", "vw", "pt"]) { const b = mkE("button", "", W[k]), p = mkE("div", "tl__pn"), em = mkE("em"); b.id = "tl-t-" + k; p.id = "tl-p-" + k; b.setAttribute("role", "tab"); b.setAttribute("aria-controls", p.id); p.setAttribute("role", "tabpanel"); p.setAttribute("aria-labelledby", b.id); b.append(em); bar.append(b); P[k] = { b, p, em }; b.addEventListener("click", () => { go(k); ga("p3_tab_" + k); }); }
      bar.addEventListener("keydown", (e) => { const K = Object.keys(P), i = K.indexOf(e.target.id.slice(5)), j = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: K.length - 1 }[e.key]; if (i < 0 || j === undefined) return; e.preventDefault(); go(K[(j + K.length) % K.length], true); });
      // 검사
      const wrapT = mkE("div", "tl__tool"); wrapT.append(bar, ...Object.values(P).map((x) => x.p)); side.append(sum, wrapT); let where = null;
      const bad0 = q("[data-bad]"), run = line(W.big, "", bad0), thin = mkE("div", "tl__thin"), tx = q("[data-thin]"); bad0.className = "tl__lk"; tx.className = "tl__lk"; tx.textContent = W.thinX; thin.append(q("[data-lim-w]"), tx, q(".tl__dx .tl__mso"));
      P.chk.p.append(run, q(".tl__bad"), thin, q(".tl__dir"), line(W.how, "", group("[data-how]")));
      // 재기
      const mg = mkE("div", "tl__seg4"); P.ms.p.append(mg); mg.append(...root.querySelectorAll("[data-m]")); mg.querySelectorAll("button").forEach((b) => { b.textContent = W[b.dataset.m]; }); const sB = sw(q("[data-sec]"), W.sec); P.ms.p.append(q(".tl__ms .tl__mso"), line(W.sec, W.secS, sB), q(".tl__msc"));
      const zm = mkE("div", "tl__zm"); zm.append(...root.querySelectorAll("[data-z]")); view.append(zm);
      // 보기
      const dim = group("[data-dim]"); q("[data-dim]").textContent = W.off; const rf = q("[data-ref]"), lk = q("[data-look]"), sel = (e) => { const l = e.closest("label"); l.className = "tl__ln"; return l; };
      P.vw.p.append(line(W.shape, "", group("[data-vm]")), q(".tl__vml"), line(W.dim, "", dim), sel(rf), ...(lk ? [sel(lk), q(".tl__matn")] : []), line(W.dark, "", sw(q("[data-dark]"), W.dark)));
      // 부품
      const pw = q("[data-parts-wrap]"), pb = q(".tl__pbar"); if (pw) { q(".tl__parts > .tl__h").classList.add("sr-only"); q("[data-all]").className = q("[data-none]").className = "tl__lk"; const l = line(W.ptS, "", q("[data-all]"), q("[data-none]")); l.classList.add("is-soft"); pw.prepend(l); P.pt.p.append(pw); }
      // 표시하고 문의 · 금액 · 늘 보이는 문의 단추
      mB.className = "tl__lk"; mB.textContent = ""; mB.append(mkE("span")); box.prepend(line(W.mkH, W.mkS, mB)); mkUI();
      const pB = mkE("button", "tl__lk", W.prB), price = line(W.pr, W.prS, pB); pB.addEventListener("click", () => openQuote());
      const cta = mkE("div", "tl__cta"), a = mkE("button", "btn btn--blue"), kk = mkE("a", "btn btn--kakao", W.talk); kk.href = "https://pf.kakao.com/_AITdn/chat"; kk.target = "_blank"; kk.rel = "noopener"; cta.append(a, kk);
      const need = () => vm.pk && vm.pk[vm.how].fix.length; a.addEventListener("click", () => { window.gtag && gtag("event", "p3_bar", { fix: need() ? 1 : 0, lead_page: location.pathname }); hush(); if (need() && !AUTO) vm.ask(vm.pk[vm.how].all); else openQuote(); });
      side.append(box, price, cta); side.querySelectorAll(":scope > .tl__vm, :scope > .tl__dx, :scope > .tl__ms").forEach((e) => { e.classList.add("is-spare"); });
      // 변환기 · 다른 도구: 결과 한 줄 → 이 도구의 할 일 → 살펴보기(접힘) → 표시하고 문의
      if (PICK) { // 견적 화면: 모델 아래에는 이름과 '모델 살펴보기'만. 누르면 네 칸 · 표시하기 · 모델 정보가 열린다
        const tf = xt.tf = mkE("details", "tl__fold tl__tf"), more = q(".cmp-more"); wrapT.before(tf); tf.append(mkE("summary", "", W.more), wrapT, box); if (more) tf.append(more); price.remove(); cta.remove();
        where = mkE("button", "tl__lk", "모델 살펴보기"); where.setAttribute("aria-expanded", "false"); where.addEventListener("click", () => { tf.open = !tf.open; }); sum.append(where); sum.classList.add("is-pick");
        tf.addEventListener("toggle", () => { where.setAttribute("aria-expanded", tf.open); where.textContent = tf.open ? "접기" : "모델 살펴보기"; if (!tf.open) { go("chk"); clear(); kick(); } });
      } else if (LITE) {
        const job = mkE("div", "tl__job"), inf = q("[data-info]").previousElementSibling, form = q("[data-go]").closest(".tl__form"), lab = (s) => { const e = q(s); return e && form.contains(e) ? e.closest(".tl__two") || e.closest("label") : null; };
        const mo = q("[data-more-out]"), tf = xt.tf = mkE("details", "tl__fold tl__tf"), sm = mkE("summary", "", W.more); sm.append(mkE("small", "", W.moreS)); wrapT.before(job, tf); tf.append(sm, wrapT); if (mo) job.append(mo);
        if (AUTO) price.remove(); else if /* 자동견적의 할 일은 옆 칸(p3-auto.js)에 있다 */ (SIMPLE) { const s = q(".tl__sum"); job.append(s, s.parentNode === right ? right.querySelector(":scope > .tl__fold") : ""); }
        else for (const e of [...right.children]) { if (e === inf) break; job.append(e); } // 검사표 · 벽 두께 표
        if (wall) job.append(thin);
        job.prepend(q("[data-msg]")); // 읽는 중 · 오류 · 끝났다는 말은 할 일 바로 위에
        if (!SIMPLE && !wall && !q("[data-check-out]") && !/time|fit/.test(root.dataset.more || "")) { // 파일을 받는 것이 목적인 도구: 형식과 내려받기는 늘 보이게, 나머지 설정만 접는다
          const get = mkE("div", "tl__form tl__get"), op = mkE("details", "tl__fold"), os = mkE("summary", "", W.opt), note = form.nextElementSibling, P2 = location.pathname, go = q("[data-go]"); op.append(os, form); job.append(get, op);
          get.append(...[lab("[data-to]"), lab("[data-each]"), /stl-resize/.test(P2) && lab("[data-resize]"), /split-zip/.test(P2) && lab("[data-split]"), cadBox, go].filter(Boolean)); if (note && note.matches(".tl__small")) form.append(note);
          const h = form.closest(".tl__fold") === op && right.querySelectorAll(":scope > .tl__h")[1]; if (h) h.remove(); root.classList.add("tl--get");
        }
        where = mkE("button", "tl__lk", W.see); where.addEventListener("click", () => vm.badOn()); sum.append(where);
        tf.addEventListener("toggle", () => { if (!tf.open) { go("chk"); clear(); kick(); } });
      }
      // 모델 정보 · 다른 형식으로 받기는 한 줄로 접어 둔다
      const foldUp = (h, t, s, els) => { const o = mkE("details", "tl__fold"), m = mkE("summary", "", t); m.append(mkE("small", "", s)); o.append(m); h.before(o); h.remove(); o.append(...els); }; const hs = [...right.querySelectorAll(":scope > .tl__h")];
      if (hs[0]) foldUp(hs[0], W.inf, W.infS, [q("[data-info]")]); if (hs[1]) foldUp(hs[1], LITE ? W.dlH : W.dl, W.dlS, [right.querySelector(":scope > .tl__form"), right.querySelector(":scope > .tl__small")].filter(Boolean));
      // 컴퓨터에서는 도구를 모델 옆(오른쪽)에, 휴대폰 · 전체 화면에서는 모델 바로 아래(옆)에 둔다
      const mq = matchMedia("(min-width: 861px)"); xt.place = () => { if (mq.matches && !PICK && !AUTO && !stage.classList.contains("is-full")) { if (side.parentNode !== right) right.prepend(side); } else if (side.parentNode !== stage) stage.append(side); }; mq.addEventListener("change", xt.place); xt.place();
      vm.go = go; vm.verdict = () => {
        const k = vm.pk && vm.pk[vm.how], n = k ? k.all.length : 0, f = k ? k.fix.length : 0; if (!PICK) d.body.classList.toggle("is-tlbar", parts.length > 0);
        const t = !parts.length ? "" : !info ? W.none : vm.busy ? W.busy : k ? (f ? W.fix(f) : n ? W.look(n) : W.ok) : vm.big ? W.far : W.big; if (vT.textContent !== t) vT.textContent = t;
        vS.textContent = info ? [info.size.map((v) => fmt(dm.unit === "cm" ? v / 10 : v, dm.unit === "cm" ? 2 : 1)).join(" × ") + " " + dm.unit, (info.est < .1 ? "" : EN ? "about " : "약 ") + gram(info.est), parts.length > 1 && !PICK ? W.parts(parts.length) : ""].filter(Boolean).join(" · ") : "";
        P.chk.em.textContent = n || ""; P.pt.em.textContent = parts.length > 1 ? fmt(parts.length, 0) : ""; run.hidden = !info || vm.busy || !!k || vm.big; run.firstChild.textContent = `${W.bigS} ${info ? fmt(info.tris, 0) : ""}`; bad0.textContent = W.bigB;
        if (PICK) { vT.textContent = parts.length ? (srcFile ? srcFile.name : baseName) : ""; if (n) vS.textContent += ` · ${f ? "고칠" : "확인할"} 곳 ${f || n}`; } else if (where) where.hidden = !n || !info; a.textContent = f && !AUTO ? W.ask : W.quote; const all = parts.every((p) => p.on); q("[data-all]").hidden = all; q("[data-none]").hidden = !all || parts.length < 2;
      };
      side.querySelectorAll("[data-u]").forEach((b) => b.addEventListener("click", vm.verdict)); go("chk");
      const f0 = d.querySelector("#inq form[data-lead]"); if (f0 && "IntersectionObserver" in window) new IntersectionObserver((es) => cta.classList.toggle("is-off", es[es.length - 1].isIntersecting), { rootMargin: "-35% 0px -20% 0px" }).observe(f0); if ("IntersectionObserver" in window) new IntersectionObserver((es) => d.body.classList.toggle("is-tlnear", es[es.length - 1].isIntersecting)).observe(side); // 문의를 적는 동안에는 보내기 단추를 가리지 않게 내린다
    }
  }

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
    if (qcache.slim) rows.push([EN ? "Large file" : "큰 파일", EN ? "Priced with a lighter copy; your original stays as it is" : "용량을 줄인 사본으로 가격을 계산했습니다. 원본은 그대로입니다"]);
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
      const m = root.querySelector("[data-msg]"); if (TIDY) root.querySelector(".tl__side").prepend(el); else (m || root.querySelector(".tl__view")).after(el); return;
    }
    const t = d.createElement("p"); t.innerHTML = EN ? `This model is only <b>${fmt(mx, 1)} mm</b> long. If it was made in cm, inches or metres, scale it up:` : `모델이 가장 긴 변 <b>${fmt(mx, 1)} mm</b>로 아주 작게 읽혔습니다. 원래 cm · inch · m 로 만든 파일이라면 눌러서 키워 주세요.`;
    el.appendChild(t);
    for (const [lab, f] of [[EN ? "cm → ×10" : "cm 였어요 (10배)", 10], [EN ? "inch → ×25.4" : "inch 였어요 (25.4배)", 25.4], [EN ? "m → ×1000" : "m 였어요 (1000배)", 1000]]) {
      const b = d.createElement("button"); b.type = "button"; b.className = "btn btn--ghost"; b.textContent = `${lab} · ${fmt(mx * f, 0)} mm`;
      b.addEventListener("click", () => { rescale(f); el.remove(); say(EN ? `Scaled ×${f}.` : `${f}배로 키웠습니다. 크기 · 무게가 다시 계산되었습니다.`); popNow(); }); el.appendChild(b);
    }
    const no = d.createElement("button"); no.type = "button"; no.className = "tl__x"; no.textContent = EN ? "It really is this small" : "원래 이 크기가 맞아요"; no.addEventListener("click", () => { el.remove(); popNow(); }); el.appendChild(no);
    const m = root.querySelector("[data-msg]"); if (TIDY) root.querySelector(".tl__side").prepend(el); else (m || root.querySelector(".tl__view")).after(el);
  }
  // 결과 창(무게 계산 · 출력 검사): 모델이 아주 작게 읽혀 크기를 묻는 중이면, 손님이 크기를 정한 뒤에 띄운다
  // (그 전에 띄우면 몇 mm 짜리로 계산한 '0 g · 최소 금액'이 나와 말이 안 된다)
  let popLater = false;
  const popResult = () => { if ($("[data-check-out]")) resultCheck(); else if ($("[data-calc]")) resultCalc(); }; // 무게 계산 페이지: 무게를 먼저 보여 주고, 금액은 그 창의 단추를 누를 때 (그때 파일을 보낸다)
  function popNow() { if (!popLater) return; popLater = false; setTimeout(popResult, 350); }
  async function load(files, opt) {
    files = [...files].filter(Boolean); if (!files.length) return; const was = demo; demo = !!(opt && opt.demo);
    cadFiles = files.some((f) => /\.(step|stp|iges|igs|brep)$/i.test(f.name)) ? files : null; if (cadFiles) cadPick(); if (cadBox) cadBox.style.display = cadFiles || /\/3d-converter\/(step|iges)-/.test(location.pathname) ? "" : "none";
    say(L.reading); root.classList.remove("is-ready", "is-done"); offer(false);
    const mb = files.reduce((n, f) => n + f.size, 0) / 1048576;
    const isSide = (f) => SIDEX.includes(f.name.split(".").pop().toLowerCase());
    srcFile = { name: files.filter((f) => !isSide(f)).map((f) => f.name).join(", ") || files[0].name, mb };
    busy(true, files.length > 1 ? (EN ? `Reading ${files.length} files…` : `파일 ${files.length}개를 읽는 중…`) : (EN ? `Reading ${files[0].name}…` : `${files[0].name} 읽는 중…`),
      (EN ? `${fmt(mb, 1)} MB · ` : `${fmt(mb, 1)} MB · `) + (mb > 20 ? (EN ? "large files can take 10–30 seconds" : "큰 파일은 10~30초 걸릴 수 있습니다") : (EN ? "just a moment" : "잠시만 기다려 주세요")));
    await paint();
    try {
      let list = []; const all = [], skip = []; // skip = ZIP 안의 모델이 아닌 파일(설명서 .txt · .pdf 등). 이것 때문에 ZIP 전체를 거부하지 않고 건너뛴다
      for (const f of files) { // ZIP 은 풀어서 안의 모델 · 그림 · 재질 파일을 함께 쓴다 (풀컬러 OBJ · glTF 를 묶어 올리는 경우)
        if (!/\.zip$/i.test(f.name)) { all.push(f); continue; }
        const z = await unzip(await f.arrayBuffer());
        for (const [n, pr] of Object.entries(z)) { if (/\/$/.test(n) || /(^|\/)(__MACOSX|\.)/.test(n)) continue; const nm = n.split("/").pop(), x = nm.split(".").pop().toLowerCase(); if (!IN.includes(x) && !SIDEX.includes(x)) { skip.push(nm); pr.catch(() => {}); continue; } all.push(new File([await pr], nm)); }
      }
      const side = new Map(); for (const f of all) if (isSide(f)) side.set(fileKey(f.name), f);
      const ctx = texCtx(side);
      for (const f of all) if (/\.mtl$/i.test(f.name)) readMTL(await f.text(), ctx.mtl); // OBJ와 같이 고른 재질 파일(색 · 그림 이름)
      files = all.filter((f) => !isSide(f));
      if (!all.length) throw new Error(EN ? "There is no 3D model file in this ZIP." : "ZIP 안에 3D 모델 파일이 없습니다.");
      if (!files.length) throw new Error(all.every((f) => /\.mtl$/i.test(f.name)) ? (EN ? "Please choose the .obj together with the .mtl file." : ".mtl 은 색 정보 파일입니다. .obj 파일과 함께 골라 주세요.")
        : (EN ? "Images, .mtl and .bin files belong to a model. Choose them together with the 3D model file (.obj, .gltf, .wrl …), or upload one .zip." : "그림 · .mtl · .bin 은 모델에 딸린 파일입니다. 3D 모델 파일(.obj · .gltf · .wrl 등)과 함께 고르거나 ZIP 하나로 묶어 올려 주세요."));
      for (const f of files) {
        const ext = f.name.split(".").pop().toLowerCase(), stem = f.name.replace(/\.[^.]+$/, "");
        if (!IN.includes(ext)) throw new Error(`.${ext}: ${L.unsupported}`);
        const ps = await readFile(f, ctx);
        ps.forEach((p, i) => { p.name = ps.length === 1 ? (files.length > 1 || !p.name ? stem : p.name) : (files.length > 1 ? `${stem} / ` : "") + (p.name || `${L.part} ${i + 1}`); list.push(p); });
      }
      const s = +$("[data-scale]").value;
      if (s !== 1) for (const p of list) for (let i = 0; i < p.pos.length; i++) p.pos[i] *= s;
      list = tidyMesh(list);
      if (opt && opt.fit > 0) { // AI 가 만든 모델은 실제 크기가 없다(대개 가장 긴 변 1 m) → 정한 크기(mm)로 맞춘다
        const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
        for (const p of list) for (let i = 0; i < p.pos.length; i++) { const k = i % 3, v = p.pos[i]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
        const mx = Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]), f = mx > 0 ? opt.fit / mx : 1;
        if (f !== 1) for (const p of list) for (let i = 0; i < p.pos.length; i++) p.pos[i] *= f;
        for (const p of list) { // AI 모델은 면이 안쪽을 향해(부피가 음수) 오는 일이 있다 → 슬라이서에서 안팎이 바뀌지 않게 바로잡는다
          const P = p.pos, I = p.idx; let v = 0;
          for (let t = 0; t + 2 < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3; v += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]); }
          if (v < 0) for (let t = 0; t + 2 < I.length; t += 3) { const x = I[t + 1]; I[t + 1] = I[t + 2]; I[t + 2] = x; }
        }
      }
      busy(false);
      if (!demo && !(await gate({ files }))) return say(""); paid = true; // [tools-sub] 막히면 고른 파일로 출력 견적을 권한다
      busy(true, EN ? "Drawing the model…" : "모델을 화면에 그리는 중…", EN ? "almost done" : "거의 다 됐습니다"); await paint();
      use(list, files[0].name.replace(/\.[^.]+$/, "") + (files.length > 1 ? "_merged" : ""));
      unitHint();
      // 하나로 보이는 부품 안에 떨어진 조각이 여럿이면 나눌지 묻는다
      const loose = parts.length < 400 ? parts.reduce((n, p) => n + (p.idx.length < 6e6 ? Math.max(0, islands(p).size - 1) : 0), 0) : 0;
      $("[data-islands]").hidden = !loose;
      if (loose) $("[data-islands]").textContent = L.splitN(loose + parts.length);
      say(TIDY && !PICK ? "" : QS.jlc && root.hasAttribute("data-compare") ? (EN ? "Ready. Sending your file to calculate the quote." : "준비됐습니다. 견적을 계산하려고 파일을 보냅니다.") : parts.length > 1 ? L.manyParts(parts.length) : L.done);
      if (skip.length) { const sk = [...new Set(skip)], ks = sk.slice(0, 3).join(", ") + (sk.length > 3 ? ` +${sk.length - 3}` : ""); say(EN ? `Opened the models. Files in the ZIP that are not 3D models were skipped (${ks}).` : `모델을 열었습니다. ZIP 안의 3D 모델이 아닌 파일(${ks})은 건너뛰었습니다.`); }
      if (ctx.miss.size) { const ms = [...ctx.miss].slice(0, 3).join(", ") + (ctx.miss.size > 3 ? ` +${ctx.miss.size - 3}` : "");
        say(EN ? `Some texture images were not included (${ms}), so those surfaces show the base color. Choose the images together with the model, or upload everything as one .zip.` : `겉면 그림 파일(${ms})이 없어 그 부분은 기본 색으로 보입니다. 그림 파일을 모델과 함께 고르거나 ZIP 하나로 묶어 올려 주세요.`); }
      busy(false); showView();
      root.dispatchEvent(new CustomEvent("p3:ready"));
      if (!root.hasAttribute("data-compare")) { if (QCHECK || QBAD) popLater = false; else if (root.querySelector(".tl__unit")) { popLater = true; if (SIMPLE) setTimeout(popNow, 8000); } else { popLater = false; setTimeout(popResult, 350); } }
    } catch (e) { busy(false); say("", true);
      const f = files[0], big = f.size > AMAX; demo = was && !!parts.length; // 못 연 파일도 그대로 받아 사람이 봐 준다
      noteBox(L.fail + why(e), [[EN ? "Send this file to us" : "이 파일 보내고 물어보기", () => { window.gtag && gtag("event", "p3_fail_ask", { lead_page: location.pathname }); demo = false; if (!formHere(EN ? `This file does not open: ${f.name}` : `열리지 않는 파일: ${f.name}`, { name: f.name, blob: f, big, raw: 1 })) location.href = EN ? "/en/3d-printing/#quote" : "/3d-printing/#quote"; }], [EN ? "Open another file" : "다른 파일 열기", () => pick.click()]], true); }
  }
  function showView() { // 파일을 열면 3D 화면이 보이게 올린다 (휴대폰에서 모델이 화면 아래에 걸리고 안내 카드에 가리던 것)
    const v = root.querySelector(".tl__view"), m = root.querySelector(".tl__dm"); if (!v || !m || !/\/3d-(viewer|converter|tools)\//.test(location.pathname)) return;
    const small = innerWidth <= 760, a = (small ? m : v).getBoundingClientRect().top, z = v.getBoundingClientRect().bottom, bar = d.querySelector("header")?.getBoundingClientRect().bottom || 0;
    if (z <= innerHeight - (small ? 330 : 0) && a >= bar) return;
    scrollTo({ top: scrollY + a - Math.max(64, Math.min(90, bar)) - 10, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  // ── 예시로 해 보기 · 못 연 파일 보내기 (2026-12-30) ──────────────
  // 예시를 보는 동안에는 견적 · 문의에 예시를 붙이지 않는다. 금액 · 문의 단추를 누르면 '내 파일 열기'로 안내한다
  let demo = false, noteEl = null;
  function noteBox(text, btns, bad) {
    if (noteEl) noteEl.remove(); noteEl = d.createElement("div"); noteEl.className = "tl__note" + (bad ? " is-bad" : ""); noteEl.setAttribute("role", "status");
    const p = d.createElement("p"); p.textContent = text; noteEl.append(p);
    btns.forEach(([t, fn], i) => { const b = d.createElement("button"); b.type = "button"; b.className = "btn " + (i ? "btn--ghost" : "btn--blue"); b.textContent = t; b.addEventListener("click", fn); noteEl.append(b); });
    root.querySelector(".tl__view")[bad ? "before" : "after"](noteEl);
  }
  const askEmpty = () => { const w = demo; demo = false; const ok = formHere("", { none: 1 }); demo = w; if (!ok) location.href = EN ? "/en/3d-printing/#quote" : "/3d-printing/#quote"; };
  function demoNote(pull) {
    const file = root.querySelector("[data-gen] input[type=file], [data-more-form] input[type=file]") || pick, pic = file !== pick;
    if (!noteEl || !noteEl.isConnected || noteEl.classList.contains("is-bad")) noteBox(pic ? (EN ? "This is a sample. Choose your own image to get a price." : "지금은 예시입니다. 내 그림을 고르면 금액을 볼 수 있어요.") : EN ? "This is a sample model. Open your own file to see a price." : "지금은 예시 모델입니다. 내 파일을 열면 금액을 볼 수 있어요.",
      [[pic ? (EN ? "Choose my image" : "내 그림 고르기") : EN ? "Open my file" : "내 파일 열기", () => file.click()], [EN ? "Ask without a file" : "파일 없이 문의하기", askEmpty]]);
    if (pull) { d.querySelectorAll("dialog[open]").forEach((x) => { try { x.close(); } catch (e) {} }); if (xt.full) xt.full(false, true); noteEl.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); noteEl.querySelector("button").focus({ preventScroll: true }); }
    return true;
  }
  function tryIt(text, fn) { // 빈 3D 화면 가운데의 '예시로 해 보기'
    const v = root.querySelector(".tl__view"); if (!v || root.hasAttribute("data-compare") || QCHECK) return;
    const b = d.createElement("button"); b.type = "button"; b.className = "tl__try"; b.innerHTML = "<b></b><span></span>"; b.firstChild.textContent = text; b.lastChild.textContent = EN ? "No file needed" : "파일이 없어도 볼 수 있어요";
    b.addEventListener("click", async () => { b.disabled = true; window.gtag && gtag("event", "p3_demo", { lead_page: location.pathname }); try { await fn(); } catch (e) { say(L.fail + why(e), true); } b.disabled = false; }); v.append(b);
  }
  const DEMO = (() => { const P = location.pathname, f = (n) => "/assets/samples/ur-team-sample-" + n; // 도구마다 할 일이 보이는 예시
    if (/stl-(check|repair)/.test(P)) return f("broken.stl"); if (/stl-split/.test(P)) return f("large.stl"); if (/wall-/.test(P)) return f("thin.stl"); if (/stl-reduce|split-zip/.test(P)) return f("dense.3mf");
    const x = (P.match(/3d-(?:viewer|converter)\/([a-z0-9]+)/) || [])[1]; return f("bracket." + ({ iges: "igs" }[x] || (/^(step|obj|3mf|glb|gltf|ply|off|amf)$/.test(x) ? x : "stl"))); })();
  async function openDemo(u) { const r = await fetch(u || DEMO); if (!r.ok) throw new Error(EN ? "Could not load the sample. Please try again." : "예시를 받지 못했습니다. 다시 눌러 주세요."); await load([new File([await r.blob()], (u || DEMO).split("/").pop())], { demo: true }); }
  function use(list, name, quiet) { // 읽은 부품(또는 만든 모델)을 화면에 올린다
    parts = list; parts.forEach((p) => { p.on = true; if (!p.col) p.autoCol = p.fileCol || nameColor(p.name) || null; }); scaleNow = 1; unitNow = +$("[data-scale]")?.value || 1; if ($("[data-resize]")) $("[data-resize]").value = 100;
    baseName = name; if (xt.clear) xt.clear(true); upload(); refresh(); root.classList.add("is-ready"); offer(false);
    if (QS.jlc && root.hasAttribute("data-compare")) setTimeout(() => partnerOpts().catch(() => {}), 50); // 견적 화면에서만 미리 보낸다. 도구(뷰어 · 변환 · 계산)는 '파일이 서버로 올라가지 않는다'고 약속하므로, 손님이 견적을 누르기 전에는 절대 보내지 않는다 (2026-12-24)
    if (demo) demoNote(); else if (noteEl) { noteEl.remove(); noteEl = null; }
    if (!quiet && !demo) { beacon("open"); nudge(0); }
    if (root.hasAttribute("data-compare")) setTimeout(() => { priceReady.then(() => { if (PICK) return pickRun(); if (QS.from && CMP) return runCompare(false); openQuote(); runCompare(true); }); }, 250); // 견적 비교 페이지: 파일을 열면 팝업으로 바로 소재별 견적, 아래에는 비교 카드
  }
  // ── 모델을 열면 잠시 뒤 "3D 프린팅 예상 견적 받아보시겠어요?" 안내 (페이지마다 한 번, 다른 창이 열려 있으면 기다림) ──
  let nudgeEl = null;
  function askModel(t) { // 보던 모델을 담아 문의 칸으로 (결과 창 · 안내 상자 공용)
    window.gtag && gtag("event", "p3_model_ask", { lead_page: location.pathname });
    handoff().catch(() => null).then((h) => { if (!formHere(t, h)) location.href = EN ? "/en/3d-printing/#quote" : "/3d-printing/#quote"; });
  }
  function nudge(n) {
    if (root.hasAttribute("data-compare") || QCHECK || QBAD || n > 6) return;
    const key = "p3-nudge:" + location.pathname; try { if (sessionStorage.getItem(key)) return; } catch (e) {}
    setTimeout(() => {
      if (!parts.length || qdlg) return; // 견적 창을 이미 본 손님에게는 다시 권하지 않는다
      { const q = d.querySelector("#inq form[data-lead], #quote form[data-lead]"), r = q && q.getBoundingClientRect(); if (r && r.top < innerHeight && r.bottom > 0) return; } // 문의를 적는 중이면 가리지 않는다
      if (vm.busy && n < 4) return nudge(n + 1); // 자동 검사가 끝나면 그 결과에 맞는 안내를 띄운다
      if (SIMPLE && !(vm.pk && vm.pk[vm.how].fix.length)) return; // 결과 창에서 이미 금액 · 문의를 권했다. 고칠 곳이 있을 때만 한 번 더 알린다
      if (d.querySelector("dialog[open]")) return nudge(n + 1); // 결과 · 견적 창이 떠 있으면 닫힌 뒤에
      try { sessionStorage.setItem(key, "1"); } catch (e) {}
      if (!nudgeEl) {
        nudgeEl = d.createElement("aside"); nudgeEl.className = "p3-nudge"; nudgeEl.setAttribute("role", "dialog"); nudgeEl.setAttribute("aria-label", EN ? "Printing quote" : "3D 프린팅 예상 견적");
        nudgeEl.innerHTML = `<button type="button" class="p3-nudge__x" aria-label="${EN ? "Close" : "닫기"}">×</button><p class="p3-nudge__k"></p><p class="p3-nudge__h"></p><p class="p3-nudge__s"></p><div class="p3-nudge__b"><button type="button" class="btn btn--blue"></button><button type="button" class="btn btn--ghost"></button></div>`;
        nudgeEl.querySelector(".p3-nudge__h").textContent = EN ? "Want a 3D printing estimate for this model?" : "이 모델, 3D 프린팅 예상 견적 받아보시겠어요?";
        nudgeEl.querySelector(".p3-nudge__k").textContent = EN ? "Challenging the lowest print price in Korea" : "국내 최저가 출력 비용에 도전합니다";
        nudgeEl.querySelector(".p3-nudge__s").textContent = EN ? "Confident in our prices. See an estimate right away, free, no sign-up. Got a cheaper quote elsewhere? Show us and we will review ours." : "출력 비용, 자신 있습니다. 시작 금액을 바로 보여 드려요(무료 · 가입 없이). 다른 곳 견적서가 있으면 보여 주세요. 다시 검토해 드립니다.";
        const [yes, no] = nudgeEl.querySelectorAll(".p3-nudge__b button"); yes.textContent = EN ? "See estimate" : "예상 견적 받아보기"; no.textContent = EN ? "Ask about this model" : "이 모델로 문의하기"; // 닫기는 오른쪽 위 ×
        if (parts.some((p) => p.on && (p.cc || (p.tex && p.cuv))) || new Set(parts.filter((p) => p.on && p.fileCol).map((p) => String(p.fileCol.c))).size > 2) { // 색이 든 파일이면 풀컬러 출력이 된다는 이야기를 먼저 한다
          const t = EN ? ["Your file has colors", "Want this model printed in full color?", "Full-color resin prints the shape and colors together, no painting. We check your file and send a free quote."] : ["색이 들어 있는 파일이에요", "색까지 넣어서 뽑아 드릴까요?", "풀컬러 레진은 칠하지 않아도 색까지 한 번에 나옵니다. 화면 색과는 조금 다를 수 있어요. 파일을 보고 무료로 견적해 드려요."];
          [".p3-nudge__k", ".p3-nudge__h", ".p3-nudge__s"].forEach((q, i) => { nudgeEl.querySelector(q).textContent = t[i]; }); yes.textContent = EN ? "Get a full-colour quote" : "풀컬러 견적 받기"; yes.addEventListener("click", () => { wantMat = 5; }); window.gtag && gtag("event", "p3_nudge_color", { lead_page: location.pathname });
        }
        const fix = dm.fix; // 얇은 벽이 나온 모델이면 견적보다 고치는 이야기를 먼저
        if (fix) { const t = EN ? ["Wall thickness result", "This model has thin walls. Shall we fix and print it?", "Send it with one click. We tell you which spots need to be thicker before printing.", "Ask to fix and print"] : ["벽 두께 검사 결과", "얇은 벽이 있습니다. 고쳐서 출력해 드릴까요?", "보시던 모델과 검사 결과를 그대로 담아 문의합니다. 어디를 두껍게 해야 하는지 출력 전에 알려 드려요.", "고쳐서 출력 문의"]; [".p3-nudge__k", ".p3-nudge__h", ".p3-nudge__s"].forEach((q, i) => { nudgeEl.querySelector(q).textContent = t[i]; }); yes.textContent = t[3]; }
        const pk = vm.pk && vm.pk[vm.how].fix.length ? vm.pk[vm.how] : null; // 파일을 고쳐야 하는 하자가 나왔으면 그 이야기를 먼저 하고 바로 문의로 잇는다
        if (pk) { const l = pk.fix.slice(0, 3).join(", "), t = EN ? ["Automatic file check", "This model needs a fix before printing. Shall we fix and print it?", `Found: ${l}. We send your model and this result together, and tell you how we would fix it before printing.`, "Ask to fix and print", "Show me where"] : ["파일 자동 검사 결과", "출력 전에 고칠 곳이 있습니다. 고쳐서 출력해 드릴까요?", `찾은 곳: ${l}. 보시던 모델과 검사 결과를 그대로 담아 문의합니다. 어떻게 고칠지 출력 전에 알려 드려요.`, "고쳐서 출력 문의", "어디인지 보기"]; [".p3-nudge__k", ".p3-nudge__h", ".p3-nudge__s"].forEach((q, i) => { nudgeEl.querySelector(q).textContent = t[i]; }); yes.textContent = t[3]; no.textContent = t[4]; window.gtag && gtag("event", "p3_nudge_defect", { lead_page: location.pathname }); }
        const close = () => nudgeEl.classList.remove("is-on");
        yes.addEventListener("click", () => { close(); window.gtag && gtag("event", "p3_nudge_yes", { lead_page: location.pathname }); if (pk) vm.ask(pk.all); else if (fix && dm.fix) dm.fix(); else openQuote(); });
        no.addEventListener("click", () => { close(); if (pk) { const f = root.querySelector(".tl__side > details"); if (f) f.open = true; showView(); vm.badOn(); } else askModel(EN ? `Question about this model (${baseName})` : `이 모델 문의 (${baseName})`); }); nudgeEl.querySelector(".p3-nudge__x").addEventListener("click", close);
        d.body.appendChild(nudgeEl);
      }
      requestAnimationFrame(() => nudgeEl.classList.add("is-on"));
    }, n ? 3000 : 2500);
  }
  // 키링 · 리토판 만들기(p3-gen.js)가 만든 모델을 받는다
  root.addEventListener("p3:mesh", (e) => { const m = e.detail; paid = false; use([part(m.name, mesh(m.pos, m.idx))], m.file || m.name, true); say(m.msg || L.done); });
  // 새 무료 도구(p3-more.js)가 쓰는 창구: 연 모델 읽기 · 결과 올리기 · 견적 창 열기
  root.p3 = {
    parts: () => parts, chosen: () => chosen(), info: () => info, skin, name: () => baseName, merge, analyze, say,
    mk: (name, pos, idx) => part(name, mesh(pos, idx)),
    put(list, name, msg) { paid = false; use(list, name, true); if (msg) say(msg); },
    quote: () => openQuote(), tryIt, demo: (v) => { demo = v; }, // 리토판 · 로고 도구의 예시 그림
    // 자동견적(p3-auto.js)이 쓰는 것: 예시인지 · 자동 검사에서 나온 곳 · 문의에 붙일 파일 · 레진 시작 금액(이때만 파일을 보낸다)
    isDemo: () => demo, bad: () => (vm.pk && vm.pk[vm.how] ? vm.pk[vm.how].all : []), beacon, abHit,
    only(p, on) { p.on = on; refresh(); }, turn: (R) => vm.turn && vm.turn(R),
    pack: async () => { const b = await pack3mf(chosen()); return { blob: b, big: b.size > AMAX, name: safe(baseName) + ".3mf" }; },
    start: async (qty) => { await statusReady; if (!QS.jlc) return {}; const q = await partnerOpts(); if (!q.id || !(q.opts || []).length) return {}; beacon("quote"); return post("/api/quote/from", { id: q.id, qty, name: baseName, size: info ? info.size.map((x) => Math.round(x)).join(" × ") + " mm" : "", page: location.pathname }); },
    autoSend, open: (files, opt) => load(files, opt), // AI 3D 만들기(p3-ai3d.js)가 받은 GLB 를 연다 (opt.fit = 가장 긴 변 mm)
  };
  function refresh() { // 보이는 부품만으로 정보를 다시 계산한다
    const on = chosen();
    info = on.some((p) => p.idx.length) ? analyze(on.length > 1 ? merge(on) : on[0]) : null;
    if (xt.clear) xt.clear(); if (dm.reset) dm.reset(); if (vm.sync) vm.sync(); list(); show(); calc(); check(); kick(); qbtn(); if (PICK) pickStale(); if (AUTO) root.dispatchEvent(new CustomEvent("p3:change"));
  }
  function list() {
    const box = $("[data-parts]"), wrap = $("[data-parts-wrap]");
    wrap.hidden = !parts.length; wrap.classList.toggle("is-one", parts.length < 2); box.textContent = "";
    $("[data-parts-count]").textContent = parts.length > 1 ? `${parts.length}${L.partsUnit} · ${L.showing} ${chosen().length}` : "";
    $("[data-each-wrap]").hidden = chosen().length < 2;
    parts.forEach((p, i) => {
      p.st = p.st || analyze(p, true);
      const li = d.createElement("li"), lab = d.createElement("label"), cb = d.createElement("input"), dot = d.createElement("i"), nm = d.createElement("span"), meta = d.createElement("small");
      cb.type = "checkbox"; cb.checked = p.on; cb.addEventListener("change", () => { p.on = cb.checked; refresh(); });
      const sw = d.createElement("button"); sw.type = "button"; sw.className = "tl__sw" + (colOf(i).a < 1 ? " is-clear" : "") + (fancy(p) && !p.col ? " is-multi" : "");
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
      [L.size, dm.unit === "cm" ? `${fmt(s[0] / 10, 2)} × ${fmt(s[1] / 10, 2)} × ${fmt(s[2] / 10, 2)} cm` : `${fmt(s[0])} × ${fmt(s[1])} × ${fmt(s[2])} mm`], [L.tris, fmt(info.tris, 0)], [L.verts, fmt(info.verts, 0)],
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
        say(`${L.saved}: ${name}.001 ~ .${String(n).padStart(3, "0")} (${n}${L.files})`); savedTick();
      } else { save(blob, name); say(`${L.saved}: ${name} (${fmt(blob.size / 1048576, 2)} MB)${on.length > 1 && !each && !KEEPS[to] ? " · " + L.merged : ""}`); savedTick(); }
      root.classList.add("is-done"); offer(true); beacon("export");
    } catch (e) { say(L.fail + why(e), true); }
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
  if (!zone.hidden) { tryIt(EN ? "Try it with a sample model" : "예시 모델로 해 보기", () => openDemo()); // ?sample=step 처럼 형식을 주면 그 예시를 바로 연다 (예시 파일 페이지에서 옴)
    const q = new URLSearchParams(location.search).get("sample"); if (q && /^[a-z0-9]{2,8}$/.test(q)) setTimeout(() => openDemo("/assets/samples/ur-team-sample-" + ({ assembly: "assembly.step", color: "color.glb" }[q] || "bracket." + q)).catch(() => {}), 50); }
  zone.addEventListener("dragover", (e) => { e.preventDefault(); zone.classList.add("is-over"); });
  zone.addEventListener("dragleave", () => zone.classList.remove("is-over"));
  zone.addEventListener("drop", (e) => { e.preventDefault(); zone.classList.remove("is-over"); load(e.dataTransfer.files); });
  pick.addEventListener("click", () => { pick.value = ""; }); // 같은 파일을 다시 골라도 열리게
  cv.addEventListener("click", () => { if (!info) pick.click(); }); // 아직 빈 3D 화면을 눌러도 파일 고르기가 열리게
  // 점선 칸이 아닌 곳(큰 3D 화면, 제목 옆)에 놓아도 연다. 문의서 · 창 안은 그쪽이 받는다
  const stray = (e) => !e.defaultPrevented && [...(e.dataTransfer?.types || [])].includes("Files") && !e.target.closest?.("form, dialog, input");
  addEventListener("dragover", (e) => { if (stray(e)) { e.preventDefault(); zone.classList.add("is-over"); } });
  addEventListener("dragleave", (e) => { if (!e.relatedTarget) zone.classList.remove("is-over"); });
  addEventListener("drop", (e) => {
    if (!stray(e)) return; e.preventDefault(); zone.classList.remove("is-over"); const fs = e.dataTransfer.files; if (!fs.length) return;
    try { const dt = new DataTransfer(); [...fs].forEach((f) => dt.items.add(f)); pick.files = dt.files; pick.dispatchEvent(new Event("change", { bubbles: true })); } catch { load(fs); }
  });
  // 뷰어를 앱으로 설치하면(크롬 · 엣지, app.webmanifest 의 file_handlers) 파일을 두 번 눌러 연다
  if (window.launchQueue) launchQueue.setConsumer(async (p) => {
    if (!p.files || !p.files.length) return;
    try { load(await Promise.all(p.files.map((h) => h.getFile()))); } catch (e) { say(L.fail + why(e), true); }
  });
  addEventListener("beforeinstallprompt", (e) => { // 설치할 수 있는 브라우저에서만 단추를 보인다
    const box = d.querySelector("[data-app]"); if (!box) return;
    e.preventDefault(); box.hidden = false;
    box.querySelector("button").onclick = async () => { e.prompt(); await e.userChoice; box.hidden = true; };
  });
  $("[data-go]").addEventListener("click", exportIt);
  // 저장이 끝나면 내려받기 단추가 잠깐 '저장했어요 ✓'로 바뀐다 (누른 것이 됐는지 단추에서 바로 보이게)
  const savedTick = () => { const b = $("[data-go]"); if (!b || b.dataset.t) return; const t = b.dataset.t = b.textContent; b.classList.add("is-saved"); b.textContent = EN ? "Saved" : "저장했어요";
    setTimeout(() => { b.classList.remove("is-saved"); if (/^(Saved|저장했어요)$/.test(b.textContent)) b.textContent = t; delete b.dataset.t; }, 1900); };
  $("[data-png]").addEventListener("click", async () => { if (!info || (!paid && !(await gate()))) return; paid = true; if (dm.on && xt.png) return xt.png(); draw(); cv.toBlob((b) => b && save(b, baseName + ".png"), "image/png"); });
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
  let scaleNow = 1, unitNow = 1;
  function rescale(f) {
    if (!parts.length || !(f > 0)) return;
    const r = f / scaleNow; scaleNow = f;
    for (const p of parts) { for (let i = 0; i < p.pos.length; i++) p.pos[i] *= r; p.st = null; }
    upload(); refresh();
    const rz = $("[data-resize]"), lg = $("[data-longest]");
    if (rz) rz.value = +(f * 100).toFixed(2);
    if (lg && info) lg.value = +Math.max(...info.size).toFixed(2);
  }
  // 원본 단위를 파일을 연 뒤에 바꿔도 크기 · 무게 · 견적이 바로 따라오게 한다 (예전에는 열기 전에 골라야만 적용됐다)
  $("[data-scale]")?.addEventListener("change", (e) => {
    const u = +e.target.value; if (!parts.length || !(u > 0) || u === unitNow) return;
    const r = u / unitNow; unitNow = u;
    for (const p of parts) { for (let i = 0; i < p.pos.length; i++) p.pos[i] *= r; p.st = null; }
    upload(); refresh(); root.querySelector(".tl__unit")?.remove(); popNow();
    if (info) say(EN ? `Read as ${e.target.selectedOptions[0].textContent.split(" ")[0]}. The longest side is now ${fmt(Math.max(...info.size), 1)} mm.` : `${e.target.selectedOptions[0].textContent.split(" ")[0]} 파일로 읽었습니다. 가장 긴 변이 ${fmt(Math.max(...info.size), 1)} mm 입니다.`);
  });
  $("[data-resize]")?.addEventListener("change", (e) => rescale(+e.target.value / 100));
  $("[data-longest]")?.addEventListener("change", (e) => { if (info) rescale(scaleNow * +e.target.value / Math.max(...info.size)); });

  // ── 무게 · 재료 계산 ([data-calc] 가 있는 페이지) ─────────────────────
  const MAT = { pla: [1.24, "PLA"], petg: [1.27, "PETG"], abs: [1.04, "ABS"], asa: [1.07, "ASA"], tpu: [1.21, "TPU"], resin: [1.12, EN ? "Resin (SLA)" : "레진 (SLA)"] };
  let lastCalc = null, lastCheck = null, PRICE = {};
  // from = 손님에게 레진 시작 금액만 보이기 (2026-12-30 사장님). 상태를 받기 전 · 못 받았을 때도 소재별 금액이 새지 않게 처음 값은 from
  let QS = { jlc: false, from: true }; const statusReady = fetch("/api/quote/status").then((r) => r.json()).then((j) => { QS = j ? { ...j, jlc: !!(j.on ?? j.jlc), from: j.from !== false } : QS; calc(); qbtn(); }).catch(() => {});
  const priceReady = Promise.all([statusReady, fetch("/api/price").then((r) => r.json()).then((j) => { PRICE = j || {}; calc(); qbtn(); }).catch(() => {})]);
  const SEEP = () => (QS.from ? (EN ? "See the starting price" : "시작 금액 보기") : EN ? "See prices by material" : "소재별 금액 바로 보기");
  function gram(g) { return g > 0 && g < 0.1 ? (EN ? "under 0.1 g" : "0.1 g 미만") : `${fmt(g, 1)} g`; }
  function calc() {
    const box = $("[data-calc]"); if (!box) return;
    const out = $("[data-calc-out]");
    const big = $("[data-calc-big]"), pb = $("[data-calc-price]"); if (pb) pb.hidden = !info;
    if (!info && big) return;
    if (!info) { out.textContent = EN ? "Open a model to see the estimate." : "모델을 열면 계산됩니다."; return; }
    const m = $("[data-mat]").value, fill = +$("[data-fill]").value / 100, walls = +$("[data-walls]").value, qty = Math.max(1, +$("[data-qty]").value || 1);
    const resin = m === "resin", t = resin ? 2 : skin(walls);
    const shell = Math.min(info.vol, info.area * t), cm3 = (fill >= 1 ? info.vol : shell + (info.vol - shell) * fill) / 1000, g = cm3 * MAT[m][0];
    const r = $("[data-dia]")?.value === "2.85" ? 0.1425 : 0.0875, len = cm3 / (Math.PI * r * r) / 100;
    const rows = [[EN ? "Material used" : "쓰이는 재료", `${fmt(cm3, 2)} cm³`], [EN ? "Weight (1 pc)" : "무게 (1개)", gram(g)],
      resin ? [EN ? "Resin" : "레진 양", `${fmt(cm3, 1)} ml`] : [EN ? "Filament length" : "필라멘트 길이", `${fmt(len, 2)} m`]];
    if (qty > 1) rows.push([EN ? `Total for ${qty}` : `${qty}개 합계`, `${fmt(g * qty, 1)} g`]);
    const off = QS.from || (QS.jlc && !QS.own); // 유어팀 장비 가격을 꺼 두면 그 단가로 금액을 어림하지 않는다 (즉시 견적과 어긋난다)
    const rate = off ? 0 : +PRICE[m] || 0, price = rate ? Math.max(+PRICE.min || 0, Math.round(g * qty * rate / 100) * 100) : 0;
    if (price) rows.push([EN ? "Estimated price" : "예상 금액", `${EN ? "about ₩" : "약 "}${fmt(price, 0)}${EN ? "" : "원"}`]);
    else if (off) rows.push([EN ? "Price" : "금액", SEEP(), 1]);
    lastCalc = { g: g * qty, one: g, mat: MAT[m][1], qty, price, min: price > 0 && price === (+PRICE.min || 0) };
    out.textContent = "";
    if (big) { big.textContent = `${g * qty < 0.1 ? "" : EN ? "about " : "약 "}${gram(g * qty)}`; out.textContent = [qty > 1 ? `${rows[1][0]} ${rows[1][1]}` : "", `${rows[2][0]} ${rows[2][1]}${qty > 1 && !resin ? (EN ? " each" : " (1개)") : ""}`, price ? rows[rows.length - 1].join(" ") : ""].filter(Boolean).join(" · "); }
    else for (const [a, b, go] of rows) {
      const r2 = d.createElement("div"), dt = d.createElement("dt"), dd = d.createElement("dd"); dt.textContent = a;
      if (go) { r2.dataset.go = ""; const bt = d.createElement("button"); bt.type = "button"; bt.className = "tl__golink"; bt.textContent = b; bt.addEventListener("click", () => openQuote()); dd.appendChild(bt); } else dd.textContent = b; // 금액은 누르면 바로 견적 창
      r2.append(dt, dd); out.appendChild(r2);
    }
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
    head.textContent = bad ? (EN ? `${bad} problem(s) to fix before printing.` : `출력 전에 고쳐야 할 문제가 ${bad}개 있습니다.`) : warn ? (EN ? `Printable, ${warn} item(s) to check.` : `출력은 가능하고, 확인할 점이 ${warn}개 있습니다.`) : (EN ? "Passed every basic check." : "기본 검사를 모두 통과했습니다.");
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
    const body = $("[data-result-body]"); body.textContent = ""; if (node) { const cp = node.cloneNode(true); cp.removeAttribute("data-calc-out"); body.appendChild(cp); } // 표시를 떼지 않으면 그 뒤 계산이 화면 대신 이 창에 적힌다
    if (fix) { const fx = d.createElement("button"); fx.type = "button"; fx.className = "btn btn--blue tl__fix"; fx.textContent = EN ? "Repair automatically" : "자동으로 고치기"; fx.addEventListener("click", () => { $("[data-result]").close(); runRepair(); }); body.appendChild(fx); }
    if (offerT) clearTimeout(offerT); const off = $("[data-offer]"); if (off?.open) off.close();
    if (!dlg.open) dlg.showModal();
  }
  function resultCalc() {
    if (!info || !lastCalc) return;
    if (SIMPLE) return showResult(EN ? "Estimate" : "계산 결과", EN ? `About ${gram(lastCalc.g)} of ${lastCalc.mat}` : `${lastCalc.mat} ${lastCalc.g < 0.1 ? "" : "약 "}${gram(lastCalc.g)}`, null,
      EN ? "See what this file costs, or ask us anything about it." : "이 파일 그대로 금액을 보거나, 궁금한 점을 바로 물어보세요.",
      QS.jlc || QS.from ? SEEP() : EN ? "Get a print quote" : "이 무게로 출력 견적 받기");
    const list = $("[data-calc-out]").cloneNode(true); list.querySelector("[data-go]")?.remove(); // 창에는 아래 큰 단추가 있어 금액 줄을 겹쳐 두지 않는다
    showResult(EN ? "Estimate" : "계산 결과", (EN ? `About ${gram(lastCalc.g)} of ${lastCalc.mat}` : `${lastCalc.mat} ${lastCalc.g < 0.1 ? "" : "약 "}${gram(lastCalc.g)}`) + (lastCalc.price ? (EN ? ` · about ₩${fmt(lastCalc.price, 0)}` : ` · 약 ${fmt(lastCalc.price, 0)}원`) : ""), list,
      EN ? "Supports and brims are not included; real prints are usually 10–30 % heavier. " + (QS.jlc ? (QS.from ? "The button below shows the starting price for this model, shipping included." : "The button below shows what this model costs in each material, shipping included.") : "Send the file and we will review it before quoting.") : (lastCalc.min ? "아주 작은 모델이라 최소 금액이 적용되었습니다. " : "") + (lastCalc.price ? "예상 금액은 모델 출력만 계산한 참고 값이며, 크기 · 난이도 · 후처리에 따라 달라집니다. 상세한 견적은 문의 부탁드립니다. " : "") + "받침(서포트)과 바닥판은 빠진 값이라 실제로는 보통 10~30% 더 나옵니다. " + (QS.jlc ? (QS.from ? "아래 단추를 누르면 이 모델의 시작 금액이 배송비까지 넣어 바로 나옵니다." : "아래 단추를 누르면 이 모델을 맡겼을 때의 금액이 소재별로 바로 나옵니다. 배송비까지 넣은 금액입니다.") : "파일을 보내 주시면 출력 전에 검토하고 견적을 드립니다."),
      QS.jlc || QS.from ? SEEP() : EN ? "Get a print quote" : "이 무게로 출력 견적 받기");
  }
  if ($("[data-calc]")) $("[data-result-cta]")?.addEventListener("click", (e) => { if (!QS.jlc && !QS.from) return; e.preventDefault(); e.stopImmediatePropagation(); $("[data-result]").close(); openQuote(); }, true);
  function resultCheck() {
    if (!info || !lastCheck) return;
    showResult(EN ? "Check result" : "검사 결과", lastCheck.head, $("[data-check-out] ul.tl__ck"),
      lastCheck.bad ? (EN ? "We can review and fix the file, then print it." : "문제가 있는 파일도 괜찮습니다. 유어팀이 파일을 검토해 문제점을 피드백 드리고, 바로잡은 모델로 출력까지 진행합니다.")
        : (EN ? "Open 'Look closer' to look for thin areas. Support needs are not checked automatically, so we review every file by hand before printing." : "부분적으로 얇은 벽은 '모델 자세히 살펴보기'의 검사 칸에서 살펴보세요. 받침이 필요한 기울기는 자동으로 알 수 없어, 출력 전에 사람이 직접 한 번 더 검토해 드립니다."),
      lastCheck.bad ? (EN ? "Ask us to review and fix" : "파일 검토 · 수정 요청하기") : (EN ? "Get a print quote" : "이 모델 출력 견적 받기"), !!(info && info.open) || /뒤집힌|Inverted/.test(lastCheck.head + ($("[data-check-out]")?.textContent || "")) && lastCheck.bad > 0);
  }
  root.querySelectorAll("[data-result-close]").forEach((b) => b.addEventListener("click", () => $("[data-result]").close()));
  $("[data-result]")?.addEventListener("click", (e) => { if (e.target === e.currentTarget) e.currentTarget.close(); });
  $("[data-calc-go]")?.addEventListener("click", resultCalc);
  $("[data-calc-price]")?.addEventListener("click", () => openQuote());
  $("[data-result-ask]")?.addEventListener("click", () => { // 보던 모델과 무게를 그대로 담아 문의 칸으로
    $("[data-result]").close();
    const t = EN ? `Question about this model (${lastCalc.mat}, about ${gram(lastCalc.g)})` : `이 모델 문의 (${lastCalc.mat} 약 ${gram(lastCalc.g)})`;
    askModel(t);
  });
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
    const v = QS.from ? "from" : AB; navigator.sendBeacon?.(`/api/t?e=ab&p=/${kind}/${v}`); window.gtag && gtag("event", "qab_" + kind, { qab: v }); } catch (e) {} }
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
    const go = (f) => { rescale(scaleNow * f); if (PICK) return; fillQuote(); quickInfo(); };
    for (const f of [0.1, 1 / 25.4]) if (mx * f >= 5) { const b = d.createElement("button"); b.type = "button"; b.className = "btn btn--ghost"; b.textContent = EN ? `×${fmt(f, 3)} · ${fmt(mx * f, 0)} mm` : `${f === 0.1 ? "1/10 로" : "inch 였어요 (1/25.4)"} · ${fmt(mx * f, 0)} mm`; b.addEventListener("click", () => go(f)); row.appendChild(b); }
    const lab = d.createElement("label"); lab.className = "tl__big-in"; lab.textContent = EN ? "Longest side (mm)" : "가장 긴 변을 직접 (mm)";
    const inp = d.createElement("input"); inp.type = "number"; inp.min = "5"; inp.step = "1"; inp.inputMode = "decimal"; inp.placeholder = EN ? "e.g. 180" : "예) 180";
    const ok = d.createElement("button"); ok.type = "button"; ok.className = "btn btn--blue"; ok.textContent = EN ? "Re-quote" : "이 크기로 다시 견적";
    ok.addEventListener("click", () => { const v = +inp.value; if (v >= 5 && mx > 0) go(v / mx); else inp.focus(); });
    lab.appendChild(inp); row.append(lab, ok); box.appendChild(row);
    const ask = d.createElement("button"); ask.type = "button"; ask.className = "btn btn--ghost"; ask.textContent = EN ? "Talk to us at this size" : "이 크기 그대로 상담 (나눠서 출력 등)";
    ask.addEventListener("click", () => { beacon("lead"); choose({ label: EN ? "Large model" : "큰 모델", how: `${fmt(mx, 0)} mm`, ask: true }, qty); }); box.appendChild(ask);
    return box;
  }
  // ── 시작 금액만 보이기 (2026-12-30 사장님 "시작 금액만 보이기"): 레진 'OO원부터' 하나와 견적 요청 칸. FDM · 나일론 · 금속은 금액 없이 견적 요청으로 받는다 ──
  // 칸은 바로 나오고 금액은 계산되는 대로 채운다(기다리는 동안 적을 수 있게). 연락처는 휴대폰이나 이메일 하나만. 상자 하나를 화면마다 옮겨 쓴다.
  const FL = EN ? { k: "Starting price for this model", kr: "For reference: starting price in resin", wait: "Calculating the starting price…", none: "We will quote this one for you", from: (w) => `From ${w}`, sub: (q) => ` in resin, shipping included${q > 1 ? `, for ${q} pcs` : ""}`, noneSub: "Leave one contact and we will send you the price.",
      rest: "FDM, nylon, metal and full colour are quoted by a person after checking your file.", pick: (m) => `You chose ${m}. We will check your file and send that quote within one business day.`, h: "Get your exact quote", mat: "Material", mats: ["Recommend one for me", "Resin", "FDM (PLA, ABS, PETG)", "Nylon", "Metal", "Full colour", "Clear resin", "Flexible (TPU)"], con: "Email or phone", conP: "name@example.com", use: "Anything we should know? (optional)", useP: "e.g. a part that clips on, used outdoors",
      ag: 'I agree to the collection and use of my contact details for this quote (<a href="/privacy/" target="_blank">Privacy policy</a>)', go: "Request a quote", busy: "Sending…", bad: "Please enter an email address or a phone number.", agree: "Please tick the consent box.", err: "Could not send it. Please try again in a moment.", okH: "We received your request", ok: "We will check your file and send an exact quote within one business day.", small: "Used only for this quote. Your model is sent with the request." }
    : { k: "이 모델 시작 금액", kr: "참고: 레진 시작 금액", wait: "시작 금액을 계산하고 있어요", none: "견적으로 알려 드릴게요", from: (w) => `레진 ${w}부터`, sub: (q) => ` 배송비 포함${q > 1 ? `, ${q}개 기준` : ""}`, noneSub: "연락처를 남기시면 이 모델 금액을 보내 드려요.",
      rest: "FDM, 나일론, 금속, 풀컬러는 파일을 보고 견적으로 알려 드려요.", pick: (m) => `${m} 견적은 파일을 확인하고 영업일 1일 안에 보내 드려요.`, h: "정확한 견적을 보내 드릴게요", mat: "원하는 소재", mats: ["추천해 주세요", "레진", "FDM (PLA, ABS, PETG)", "나일론", "금속", "풀컬러", "투명 레진", "말랑한 소재 (TPU)"], con: "휴대폰이나 이메일", conP: "010-0000-0000", use: "더 알려 주실 점 (선택)", useP: "예) 끼워 맞추는 부품, 야외용",
      ag: '견적 안내와 상담 연락을 위한 개인정보 수집, 이용에 동의합니다 (<a href="/privacy/" target="_blank">개인정보처리방침</a>)', go: "무료 견적 받기", busy: "보내는 중…", bad: "휴대폰 번호나 이메일 주소를 확인해 주세요.", agree: "개인정보 수집, 이용에 동의해 주세요.", err: "보내지 못했어요. 잠시 뒤 다시 눌러 주세요.", okH: "견적 요청을 받았어요", ok: "담당자가 파일을 확인하고 영업일 1일 안에 정확한 견적을 보내 드릴게요.", small: "연락처는 이 견적 안내에만 쓰고, 보시던 모델을 함께 보냅니다." };
  let fbox = null, frun = 0, wantMat = 0; // wantMat = 색이 든 파일 안내에서 온 손님에게 미리 골라 둘 소재(풀컬러)
  function fromBox(qty) {
    if (!fbox) {
      fbox = d.createElement("div"); fbox.className = "tl__gate tl__from";
      fbox.innerHTML = `<div class="tl__from-p" role="status" aria-live="polite"><p class="tl__gate-k">${FL.k}</p><p class="tl__gate-p"><b></b><span></span></p><p class="tl__from-r">${FL.rest}</p></div>
        <form class="tl__gate-f" novalidate><p class="tl__gate-h">${FL.h}</p>
          <label>${FL.con}<input name="con" type="text" maxlength="120" autocomplete="${EN ? "email" : "tel"}" placeholder="${FL.conP}"></label>
          <label>${FL.mat}<select name="mat"></select></label>
          <label>${FL.use}<input name="use" maxlength="200" placeholder="${FL.useP}"></label>
          <label class="tl__gate-ag"><input type="checkbox" name="agree"><span>${FL.ag}</span></label>
          <p class="tl__gate-msg" role="status" aria-live="polite"></p><button type="submit" class="btn btn--blue btn--lg">${FL.go}</button><small>${FL.small}</small></form>
        <div class="tl__gate-f tl__gate-done" role="status" hidden><p class="tl__gate-h">${FL.okH}</p><p>${FL.ok}</p><div class="aq-res" data-aq-res role="status" hidden></div></div>${EN ? "" : '<div class="tl__big" hidden></div><p class="tl__from-k"><a href="https://pf.kakao.com/_AITdn/chat" target="_blank" rel="noopener">카톡으로 바로 묻기</a></p>'}`;
      const f = fbox.querySelector("form"), msg = f.querySelector(".tl__gate-msg"), btn = f.querySelector("button"); f.mat.append(...FL.mats.map((t) => new Option(t, t)));
      // 소재 페이지(FDM · 나일론 · 금속 · 풀컬러 · 투명 레진)에서 넘어온 손님은 그 소재를 미리 골라 둔다. 레진이 아닌 소재를 고르면 안내 줄이 그 소재 이야기로 바뀐다
      const rest = fbox.querySelector(".tl__from-r"), note = () => { const i = f.mat.selectedIndex; fbox.querySelector(".tl__gate-k").textContent = i > 1 ? FL.kr : FL.k; rest.textContent = i > 1 ? FL.pick(FL.mats[i].replace(/ \(.*/, "")) : FL.rest; };
      try { const r = new URL(d.referrer), m = r.origin === location.origin && r.pathname.match(/\/3d-printing\/(resin|fdm|nylon|metal|full-color|clear-resin)\/$/); if (m) f.mat.selectedIndex = ["resin", "fdm", "nylon", "metal", "full-color", "clear-resin"].indexOf(m[1]) + 1; } catch (er) {}
      f.mat.addEventListener("change", note); note();
      // 휴대폰: 연락처 칸이 화면에 있는 동안 아래 고정 띠(파일 올리고 견적 …)를 내려 칸과 '무료 견적 받기'를 가리지 않게
      { const bar = PICK && d.querySelector(".rf-mbar"); if (bar && "IntersectionObserver" in window) new IntersectionObserver((es) => bar.classList.toggle("is-off", es[es.length - 1].isIntersecting), { rootMargin: "-20% 0px -12% 0px" }).observe(f); }
      fbox.querySelector(".tl__from-k a")?.addEventListener("click", () => { abHit("kakao"); beacon("lead"); });
      f.addEventListener("submit", async (e) => {
        e.preventDefault(); const con = f.con.value.trim(), num = con.replace(/\D/g, ""), mail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(con), tel = !con.includes("@") && (EN ? num.length >= 8 && num.length <= 15 : /^(82|0)\d{8,11}$/.test(num));
        if (!mail && !tel) { msg.textContent = FL.bad; f.con.focus(); return; } if (!f.agree.checked) { msg.textContent = FL.agree; f.agree.focus(); return; }
        msg.textContent = ""; btn.disabled = true; btn.textContent = FL.busy; const q = fbox._qty, name = baseName, s3 = info ? info.size.map((x) => Math.round(x)).join(" × ") + " mm" : "";
        const fd = new FormData(); fd.append(mail ? "email" : "phone", con); let big = false, blob = null;
        try { const on = chosen(); if (on.length) { blob = await pack3mf(on); big = blob.size > AMAX; } } catch (er) {}
        fd.append("message", `[견적 요청] ${name}${s3 ? " · " + s3 : ""} · ${q}개\n원하는 소재: ${EN ? f.mat.value : f.mat.value === FL.mats[0] ? "추천 요청" : f.mat.value}\n손님이 본 금액: ${fbox._krw ? `레진 ${fmt(fbox._krw, 0)}원부터 (시작 금액만 보임)` : "없음 (금액이 안 나온 모델)"}${f.use.value.trim() ? `\n남긴 말: ${f.use.value.trim()}` : ""}${big ? "\n모델 파일이 커서 붙지 않았습니다. 파일을 따로 받아야 합니다." : ""}`);
        fd.append("funnel", "quote-gate"); fd.append("page", location.pathname); { const src = window.utSrc ? window.utSrc() : {}; for (const k of ["referrer", "utm_source", "utm_medium", "utm_campaign"]) if (src[k]) fd.append(k, src[k]); } fd.append("lang", EN ? "en" : "ko"); fd.append("ab", "from");
        if (blob && !big) fd.append("attachment", blob, safe(name) + ".3mf");
        const r = await fetch("/api/lead", { method: "POST", body: fd, signal: late(120000) }).catch(() => null); btn.disabled = false; btn.textContent = FL.go;
        if (!r || !r.ok) { msg.textContent = FL.err; return; }
        try { localStorage.removeItem("ut-lastq"); sessionStorage.setItem("ut-qsent:" + name, mail ? "email" : "sms"); } catch (er) {} asked = true; fbox._sent = name; fromDone();
        { const kind = ["", "resin", "", "nylon", "metal", "color"][f.mat.selectedIndex], res = fbox.querySelector("[data-aq-res]"); if (kind && qcache.id && (qcache.opts || []).length && qcache.key.startsWith(name + ":")) autoSend(r, [{ fid: qcache.id, kind, color: "", qty: q, name }], res, !blob || big); else res.hidden = true; }
        abHit("lead"); beacon("lead"); try { window.gtag && gtag("event", "lead_submit", { lead_page: location.pathname, qab: "from" }); } catch (er) {}
      });
    }
    if (wantMat) { const s = fbox.querySelector("select"); s.selectedIndex = wantMat; s.dispatchEvent(new Event("change")); wantMat = 0; }
    fbox._qty = qty; fromDone(); return fbox;
  }
  function fromDone() { const ok = !!qSent() || (fbox._sent && fbox._sent === baseName); fbox.querySelector("form").hidden = ok; fbox.querySelector(".tl__gate-done").hidden = !ok; }
  async function fromPrice(qty, step) { // 시작 금액을 채운다. step(%, 글) = 소재 고르기 화면의 진행 줄
    const run = ++frun, b = fbox.querySelector(".tl__gate-p b"), sp = fbox.querySelector(".tl__gate-p span"), big = fbox.querySelector(".tl__big"), live = () => run === frun; fbox._krw = 0; if (big) big.hidden = true;
    b.classList.add("is-calc"); b.textContent = FL.wait; sp.textContent = ""; step && step(12, "보통 20~60초 걸려요. 기다리는 동안 연락처를 남기셔도 돼요");
    let krw = 0, why = "", none = false;
    try { await statusReady; if (!live()) return; if (QS.jlc) { const q = await partnerOpts(); if (!live()) return; step && step(60); why = q.why || ""; none = !why && !(q.opts || []).length;
      if (q.id && (q.opts || []).length) { const pr = await post("/api/quote/from", { id: q.id, qty, name: baseName, size: info ? info.size.map((x) => Math.round(x)).join(" × ") + " mm" : "", page: location.pathname }); krw = pr.krw || 0; if (!krw) why = "레진 가격 없음"; } } } catch (e) { why = "오류 " + (e && e.message || ""); }
    if (!live()) return; b.classList.remove("is-calc"); fbox._krw = krw; step && step(100, krw ? "금액은 파일을 확인한 뒤 확정해 드려요" : "");
    if (krw) { b.textContent = FL.from(wonFmt(krw)); sp.textContent = FL.sub(qty); abHit("view"); seenQ = FL.from(wonFmt(krw)); if (!fbox.querySelector("form").hidden) lastQ(qty); }
    else { b.textContent = FL.none; sp.textContent = " " + FL.noneSub; if (QS.jlc && why) qfail(why); if (none && big && info && Math.max(...info.size) > 400) { big.replaceWith(tooBig([], qty)); } }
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
        <label class="tl__gate-em">이메일<input name="email" type="email" inputmode="email" autocomplete="email" maxlength="120" placeholder="name@example.com"></label>
        <details class="tl__gate-more"><summary>이름, 쓰임새 더 적기 (선택)</summary>
        <label>이름<input name="name" maxlength="40" autocomplete="name"></label>
        <label>어디에 쓰실 건가요?<input name="use" maxlength="80" placeholder="예) 전시용 모형, 끼워 맞추는 부품, 야외용"></label></details>
        <label class="tl__gate-ag"><input type="checkbox" name="agree"><span>견적 안내와 상담 연락을 위한 개인정보 수집, 이용에 동의합니다 (<a href="/privacy/" target="_blank">개인정보처리방침</a>)</span></label>
        <p class="tl__gate-msg" role="status" aria-live="polite"></p>
        <button type="submit" class="btn btn--blue btn--lg">무료로 전체 견적 바로 보기</button>
        <a class="btn btn--ghost tl__gate-kakao" href="https://pf.kakao.com/_AITdn/chat" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3C6.5 3 2 6.6 2 11c0 2.8 1.8 5.3 4.6 6.7l-1 3.6c-.1.3.3.6.6.4l4.2-2.8c.5.1 1.1.1 1.6.1 5.5 0 10-3.6 10-8S17.5 3 12 3z"/></svg>카톡 채팅으로 바로 묻기</a>
        <small>연락처는 이 견적 안내와 상담에만 씁니다. 광고 메시지는 보내지 않아요.</small></form></div>`;
    box.querySelector(".tl__gate-p b").textContent = `${wonFmt(min.krw)}부터`; // 범위를 숨기지 않는다 (자신 있고 투명하게)
    const nMat = (qcache.opts || []).filter((o) => o.ok).length || new Set(ok.filter((r) => !r.fast).map((r) => r.label)).size; // 견적 창 · 비교 카드가 같은 수를 보이게 (공장이 '만들 수 있다'고 한 소재 수)
    box.querySelector(".tl__gate-p span").textContent = ` 가능한 소재 ${nMat}가지${qty > 1 ? `, ${qty}개 기준` : ""}${max.krw > min.krw * 1.05 ? `. 가장 비싼 소재는 ${wonFmt(max.krw)}` : ""}`;
    const thanks = () => { const f0 = box.querySelector("form"); const t = d.createElement("div"); t.className = "tl__gate-f tl__gate-done"; t.setAttribute("role", "status");
      const via = box.dataset.via || "", where = via === "email" ? "이메일로" : via === "kakao" ? "카카오톡으로" : "문자나 전화로";
      t.innerHTML = `<p class="tl__gate-h">상세 견적서 요청을 받았어요</p><p>담당자가 영업일 기준 1일 안에 ${where} 소재별 상세 견적과 맞는 소재를 보내 드립니다. 파일도 함께 받았어요.</p>`;
      const k = d.createElement("a"); k.className = "btn btn--kakao"; k.href = "https://pf.kakao.com/_AITdn/chat"; k.target = "_blank"; k.rel = "noopener"; k.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 3C6.5 3 2 6.6 2 11c0 2.8 1.8 5.3 4.6 6.7l-1 3.6c-.1.3.3.6.6.4l4.2-2.8c.5.1 1.1.1 1.6.1 5.5 0 10-3.6 10-8S17.5 3 12 3z"/></svg>카카오톡으로 상담하기'; t.appendChild(k); f0.replaceWith(t); };
    const ul = box.querySelector(".tl__gate-why"); for (const [h, t] of GATE_WHY) { const li = d.createElement("li"), b = d.createElement("b"), sp = d.createElement("span"); b.textContent = h; sp.textContent = t; li.append(b, sp); ul.appendChild(li); }
    box.querySelector(".tl__gate-kakao").addEventListener("click", () => { abHit("kakao"); beacon("lead"); });
    try { if (sessionStorage.getItem("ut-qsent:" + baseName)) { thanks(); return box; } } catch (e) {} // 같은 모델로 이미 요청했으면 감사 안내만
    const f = box.querySelector("form"), say = (t) => { f.querySelector(".tl__gate-msg").textContent = t; };
    const viaNow = () => f.querySelector('[name="via"]:checked').value;
    f.querySelector(".tl__gate-via").addEventListener("change", () => say("")); // 휴대폰 · 이메일은 둘 다 받는다 (받는 곳 고르기는 연락 방법만 정함)
    f.addEventListener("submit", async (e) => {
      e.preventDefault(); const v = (n) => f.querySelector(`[name="${n}"]`).value.trim(), ph = v("phone").replace(/\D/g, ""), via = viaNow();
      if (!/^0\d{8,10}$/.test(ph)) { say("휴대폰 번호를 확인해 주세요."); f.querySelector('[name="phone"]').focus(); return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v("email"))) { say("이메일 주소를 확인해 주세요."); f.querySelector('[name="email"]').focus(); return; }
      if (!f.querySelector('[name="agree"]').checked) { say("개인정보 수집, 이용에 동의해 주세요."); return; }
      const btn = f.querySelector('button[type="submit"]'); btn.disabled = true; btn.textContent = "보내는 중…";
      const fd = new FormData(); fd.append("phone", v("phone")); fd.append("email", v("email")); if (v("name")) fd.append("name", v("name"));
      const s3 = info ? info.size.map((x) => Math.round(x)).join(" × ") + " mm" : "";
      fd.append("message", `[즉시 견적 상담 요청 · ${via === "email" ? "이메일로" : via === "kakao" ? "카카오톡으로" : "문자, 전화로"} 받기 원함] ${baseName}${s3 ? " · " + s3 : ""} · ${qty}개${v("use") ? "\n쓰임새: " + v("use") : ""}\n자동 견적 (손님에게는 범위 '${wonFmt(min.krw)} ~ ${wonFmt(max.krw)}'만 보임):\n` + ok.slice(0, 15).map((r) => `- ${r.label} (${r.how}) ${r.days} ${wonFmt(r.krw)}`).join("\n"));
      fd.append("funnel", "quote-gate"); fd.append("page", location.pathname); { const src = window.utSrc ? window.utSrc() : {}; for (const k of ["referrer", "utm_source", "utm_medium", "utm_campaign"]) if (src[k]) fd.append(k, src[k]); } fd.append("lang", "ko"); fd.append("ab", AB);
      try { const on = chosen(); if (on.length) { const blob = await pack3mf(on); if (blob.size <= AMAX) fd.append("attachment", blob, safe(baseName) + ".3mf"); } } catch (er) {}
      const r = await fetch("/api/lead", { method: "POST", body: fd }).catch(() => null);
      if (!r || !(r.ok || r.status === 204)) { btn.disabled = false; btn.textContent = "무료로 전체 견적 바로 보기"; say("보내지 못했어요. 잠시 뒤 다시 눌러 주세요."); return; }
      box.dataset.via = via; let kept = false; try { localStorage.removeItem("ut-lastq"); sessionStorage.setItem("ut-qsent:" + baseName, via); kept = !!qSent(); } catch (er) {}
      abHit("lead"); beacon("lead"); try { window.gtag && gtag("event", "lead_submit", { lead_page: location.pathname, qab: AB }); } catch (er) {}
      if (kept) d.dispatchEvent(new Event("ut-qopen")); else thanks(); // 전체 견적을 바로 연다 (저장소가 막힌 브라우저는 감사 안내만)
    });
    const cta = PICK && d.querySelector('.rf-mbar a[href$="#compare"]'); // 연락처 칸이 떠 있는 동안 휴대폰 아래 띠의 첫 단추는 '파일 올리기'가 아니라 이 칸으로
    if (cta) { cta.dataset.t = cta.dataset.t || cta.textContent; cta.textContent = "전체 견적 보기"; cta.onclick = (e) => { e.preventDefault(); const g = f.querySelector('[name="phone"]'); f.scrollIntoView({ behavior: pkStill ? "auto" : "smooth", block: "start" }); g.focus({ preventScroll: true }); }; d.addEventListener("ut-qopen", () => { cta.textContent = cta.dataset.t; cta.onclick = null; }, { once: true }); }
    return box;
  }
  d.addEventListener("ut-qopen", () => { if (qdlg && qdlg.open) fillQuote(); if (CMP && !CMP.hidden && parts.length) runCompare(true); if (PICK && pk.on) pickRun(); });
  // 손님 화면에서 견적이 실패하면 사장님께 알린다 (페이지마다 한 번). 이번처럼 '가격 없이 견적 요청만' 뜨는 일을 바로 알기 위해
  function qfail(why) { try { const k = "p3-qf:" + location.pathname; if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1");
    navigator.sendBeacon?.(`/api/t?e=qfail&p=${encodeURIComponent(location.pathname)}&w=${encodeURIComponent(String(why).slice(0, 100))}`); } catch (e) {} }
  function beacon(ev) {
    if (QCHECK) return; // 관리자 문의함이 뒤에서 여는 검사는 방문 기록에 넣지 않는다
    try {
      const k = "p3-b:" + ev + ":" + location.pathname; if (sessionStorage.getItem(k)) return; sessionStorage.setItem(k, "1");
      navigator.sendBeacon?.(`/api/t?e=${ev}&p=${encodeURIComponent(location.pathname)}`);
      // 구글 애널리틱스: 파일 열기 · 내려받기 · 견적 보기 · 견적 상담 누름 (같은 페이지에서 한 번만)
      window.gtag && gtag("event", "p3_" + ev, { lead_page: location.pathname });
    } catch (e) {}
  }
  // ── 견적 문의로 넘어갈 때 지금 보는 모델을 3MF로 묶어 문의서에 붙인다 (브라우저 안 저장소 IndexedDB 를 거친다) ──
  const idb = () => new Promise((ok, no) => { const r = indexedDB.open("ut-p3", 1); r.onupgradeneeded = () => r.result.createObjectStore("kv"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  // 견적에 붙이는 3MF: 풀컬러 · 그림을 담되, 붙일 수 있는 크기를 넘으면(그림이 큰 경우) 부품 색만 담아 꼭 붙게 한다
  async function pack3mf(on, lim = AMAX) { let b = await W["3mf"](on, baseName); if (b.size > lim && on.some(fancy)) b = await W["3mf"](on, baseName, { plain: true }); return b; }
  async function handoff(shot) { // shot = 표시한 곳을 담은 그림 (있을 때만)
    const on = chosen(); if (!on.length || demo) return;
    const blob = await pack3mf(on), name = safe(baseName) + ".3mf", big = blob.size > AMAX;
    const db = await idb();
    await new Promise((ok) => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").put({ name, size: blob.size, big, blob: big ? null : blob, at: Date.now(), shot: shot || null }, "handoff"); t.oncomplete = ok; t.onerror = ok; });
    beacon("quote");
    return { name, blob, big, shot };
  }
  // 문의서가 이 페이지에 있으면(3D 메인) 다른 페이지로 가지 않고, 창을 닫고 그 자리에서 채워 보여 준다
  // (같은 주소로 이동하면 창이 그대로 열린 채 뒤 페이지만 움직여 손님이 무슨 일이 일어났는지 모른다)
  function formHere(item, h) {
    if (demo) return demoNote(true);
    const home = EN ? "/en/3d-printing/" : "/3d-printing/", f = location.pathname === home ? d.querySelector("#quote form[data-lead], form#form[data-lead]") : d.querySelector("#inq form[data-lead]"); // 도구 페이지는 끝의 짧은 문의 칸
    if (!f) return false;
    if (xt.full) xt.full(false, true); if (window.utShot) window.utShot(f, h && h.shot);
    d.querySelectorAll("dialog[open]").forEach((x) => { try { x.close(); } catch (e) {} });
    const it = f.querySelector(`[data-msg-part="${EN ? "Item" : "만들 물건"}"]`); if (it && item) it.value = item;
    const sz = f.querySelector(`[data-msg-part="${EN ? "Size" : "크기"}"]`); if (sz && info && !(h && (h.raw || h.none)) && !sz.value) sz.value = info.size.map((v) => Math.round(v)).join(" × ") + " mm";
    const more = f.querySelector(".fmore"); if (more && sz && sz.value) more.open = true;
    const fi = f.querySelector('input[type="file"][name="attachment"]');
    if (fi && h && h.blob && !h.big && window.DataTransfer) try {
      const dt = new DataTransfer(); dt.items.add(new File([h.blob], h.name, { type: h.raw ? h.blob.type : "model/3mf" })); fi.files = dt.files;
      fi.closest("label")?.parentNode.querySelector(".p3-attached")?.remove();
      const note = d.createElement("p"); note.className = "p3-attached"; note.textContent = h.raw ? (EN ? `Attached your file: ${h.name}` : `이 파일을 첨부했습니다: ${h.name}`) : EN ? `Attached the model you were viewing: ${h.name}` : `보시던 모델을 첨부했습니다: ${h.name}`; (fi.closest("label") || fi).after(note);
    } catch (e) {}
    if (h && h.big) { const old = f.querySelector(".p3-attached"); if (old) old.remove(); const n = d.createElement("p"); n.className = "p3-attached"; n.textContent = EN ? `${h.name} is over 24 MB, so it is not attached. Send this form first, then send the file by KakaoTalk or email.` : `${h.name} 은 24MB가 넘어 붙지 않았습니다. 문의를 먼저 보내고, 파일은 카카오톡이나 이메일로 보내 주세요.`; const u = fi && fi.closest("label"); if (u) u.after(n); }
    const tgt = location.pathname === home ? d.getElementById("quote") || f : d.getElementById("inq"); tgt.scrollIntoView({ behavior: "smooth", block: "start" });
    const nm = item && /: $/.test(item) && it ? it : f.querySelector('[name="name"]'); // 소재 추천 요청이면 '쓰는 곳:' 바로 뒤에서 이어 적게
    if (nm) setTimeout(() => { nm.focus({ preventScroll: true }); if (nm === it) it.setSelectionRange(it.value.length, it.value.length); }, 500);
    return true;
  }
  // 도구 페이지 끝의 짧은 문의 칸: 적기 시작하면 지금 열어 둔 모델을 붙여 준다 (무엇이 붙었는지 보이고, '빼기'로 뺄 수 있다. 보내기 전에는 어디에도 올라가지 않는다)
  (() => { const f = d.querySelector("#inq form[data-lead]"), fi = f && f.querySelector('input[type="file"][name="attachment"]'); if (!fi || !window.DataTransfer) return;
    let busy = false, off = false, used = !MADE; if (MADE) for (const t of ["input", "drop", "click"]) root.addEventListener(t, (e) => { if (t !== "click" || e.target.closest?.("[data-set]")) used = true; }); // 만들기 도구가 처음에 보여 주는 예시는 붙이지 않는다
    fi.addEventListener("change", () => { off = true; }); // 손님이 직접 고른 파일이 먼저
    f.addEventListener("focusin", async (e) => {
      d.querySelector(".p3-nudge")?.classList.remove("is-on"); // 떠 있던 견적 안내 카드가 문의 칸을 가리지 않게
      if (busy || off || demo || !used || e.target === fi || !parts.length || fi.files.length) return; busy = true;
      try { const on = chosen(); if (!on.length) return; const blob = await pack3mf(on), name = safe(baseName) + ".3mf"; if (off || fi.files.length || blob.size > AMAX) return;
        const dt = new DataTransfer(); dt.items.add(new File([blob], name, { type: "model/3mf" })); fi.files = dt.files;
        f.querySelector(".p3-attached")?.remove();
        const note = d.createElement("p"), x = d.createElement("button"); note.className = "p3-attached"; note.setAttribute("role", "status"); note.textContent = EN ? `Sending the model you were viewing: ${name} ` : `보시던 모델을 함께 보냅니다: ${name} `;
        x.type = "button"; x.textContent = EN ? "Remove" : "빼기"; x.addEventListener("click", () => { fi.value = ""; off = true; note.remove(); }); note.appendChild(x); fi.closest("label").after(note);
      } catch (er) {} finally { busy = false; }
    }); })();
  d.addEventListener("click", (e) => {
    const a = e.target.closest?.('a[href^="/3d-printing/#quote"], a[href^="/en/3d-printing/#quote"]');
    if (!a || !parts.length || e.ctrlKey || e.metaKey) return;
    if (demo && root.contains(a)) { e.preventDefault(); return void demoNote(true); } if (demo) return;
    e.preventDefault(); const go = () => { location.href = a.href; };
    Promise.race([handoff(), new Promise((r) => setTimeout(r, 12000))]).catch(() => {}).finally(go);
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
  // 풀컬러 모델이면 '견적 요청' 줄 맨 앞에 풀컬러 줄
  const FULLC = EN ? ["Full color", "Prints the colors and textures of your file"] : ["풀컬러 (색 그대로)", "파일의 색 · 겉면 그림 그대로 출력"];
  const specialRows = () => (parts.some((p) => p.on && fancy(p)) ? [FULLC, ...SPECIAL] : SPECIAL).map(([label, why, own]) => ({ label, how: own ? why : `${QL.partner} · ${why}`, days: own && !(QS.jlc && !QS.own) ? QL.d1 : (QS.days || "10~18") + (EN ? " days" : "일"), ok: true, krw: 0, ask: true }));
  const OWN = [["pla", "FDM · PLA"], ["petg", "FDM · PETG"], ["abs", "FDM · ABS"], ["asa", "FDM · ASA"], ["tpu", "FDM · TPU"], ["resin", EN ? "SLA · Resin" : "SLA · 레진"]];
  let qdlg = null, qrun = 0, qcache = { key: "", id: "", opts: null };
  function qbtn() {
    const box = root.querySelector(".tl__next"); if (!box) return;
    const can = true; // 특수 소재 '견적 요청' 줄이 있어 항상 연다
    let b = box.querySelector("[data-qbtn]");
    if (!b) { b = d.createElement("button"); b.type = "button"; b.className = "btn btn--blue"; b.dataset.qbtn = ""; b.textContent = QL.btn; b.addEventListener("click", openQuote); box.querySelector(".btn")?.before(b); box.querySelector("a.btn")?.classList.replace("btn--blue", "btn--ghost"); }
    b.textContent = QS.from ? SEEP() : QL.btn; b.hidden = !can || !parts.length;
  }
  const wonFmt = (n) => (EN ? "₩" + fmt(n, 0) : fmt(n, 0) + "원");
  function ownRows(qty) {
    if (!info || QS.from || (QS.jlc && !QS.own)) return []; // 모든 견적을 공장 가격으로 (관리자 '즉시 견적'에서 바꿈)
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
    if (shown && !pending && !EN) wrap.appendChild(trustBox()); // 이미 하고 있는 약속을 한곳에 (새 약속은 넣지 않는다)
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
  function trustBox() {
    const b = d.createElement("ul"); b.className = "qtrust";
    b.style.cssText = "list-style:none;margin:14px 0 0;padding:12px 14px;border:1px solid var(--line,#dfe3e8);border-radius:12px;background:var(--bg-2,#f6f8fa);display:grid;gap:6px;font-size:14px;line-height:1.5";
    for (const [k, v] of [["파일 점검", "결제 전에 견적서에서 크기 · 구멍 · 출력 가능 여부를 보여 드리고, 결제 뒤 담당자가 한 번 더 확인합니다"],
      ["금액이 바뀌면", "제작 전에 먼저 연락드리고, 원치 않으시면 전액 환불해 드립니다"],
      ["결제 전 문의", "견적서에서 질문 · 고친 파일을 보내고 답을 받은 뒤 결제하셔도 됩니다"],
      ["출고 전 확인", "완성품 사진을 보내 드린 뒤 택배로 보냅니다"],
      ["회사 · 기관", "견적서에 사업자 정보를 넣어 PDF 로 저장하고, 계좌이체 주문은 세금계산서를 발행해 드립니다"]]) {
      const li = d.createElement("li"), bb = d.createElement("b"); bb.textContent = "✓ " + k + " "; bb.style.color = "var(--ink,#111)"; li.append(bb, v); b.appendChild(li); }
    return b;
  }
  function qloader(has) {
    const box = d.createElement("div"); box.className = "tl__qload" + (has ? " is-more" : ""); box.setAttribute("role", "status");
    box.innerHTML = '<span class="tl__qload-ico" aria-hidden="true"><i class="tl__spin"></i></span><div class="tl__qload-tx"><b></b><span></span><i class="tl__qbar" aria-hidden="true"><i></i></i><small></small></div>';
    box.querySelector("b").textContent = has ? (EN ? "Checking more materials…" : "다른 소재 가격도 확인하는 중…") : QW.h;
    box.querySelector("small").textContent = QW.t;
    const sp = box.querySelector(".tl__qload-tx > span"), tick = () => { if (!box.isConnected && sp.textContent) return clearInterval(iv); const sec = (Date.now() - (qwaitAt || Date.now())) / 1000; sp.textContent = sec > 40 ? (EN ? "Taking longer than usual" : "평소보다 오래 걸리고 있어요") : QW.s[Math.min(QW.s.length - 1, sec < 4 ? 0 : sec < 10 ? 1 : sec < 22 ? 2 : 3)]; };
    if (!has && parts.length) { // 오래 걸리면 기다리지 않고 문의할 길을 한 줄로 보여 준다
      const w = d.createElement("button"); w.type = "button"; w.className = "tl__golink"; w.hidden = true; w.style.cssText = "margin:4px 0 -6px;font-size:14px;text-align:left"; w.textContent = EN ? "Send a request instead" : "기다리지 않고 문의하기";
      w.addEventListener("click", () => { w.disabled = true; beacon("lead"); choose({ adv: 1 }); }); box.querySelector(".tl__qload-tx").appendChild(w);
      const wt = setInterval(() => { if ((Date.now() - (qwaitAt || Date.now())) > 40000) { w.hidden = false; clearInterval(wt); } else if (qwaitAt && !box.isConnected && Date.now() - born > 2000) clearInterval(wt); }, 1000), born = Date.now();
    }
    const iv = setInterval(tick, 1000); tick();
    if (!has) { box.appendChild(proBox(qwaitAt)); for (let i = 0; i < 2; i++) { const sk = d.createElement("div"); sk.className = "tl__qsk"; sk.setAttribute("aria-hidden", "true"); sk.innerHTML = "<i></i><i></i><i></i>"; box.appendChild(sk); } }
    return box;
  }
  function qdialog() {
    if (qdlg) return qdlg;
    qdlg = d.createElement("dialog"); qdlg.className = "tl__pop tl__pop--wide";
    qdlg.innerHTML = `<button type="button" class="tl__pop-x" aria-label="${EN ? "Close" : "닫기"}">×</button><p class="tl__pop-k">${QL.k}</p><h2>${QL.h}</h2>
      <div class="tl__qmodel"><div class="tl__qview"><span class="tl__qhint" aria-hidden="true">${EN ? "Drag to rotate" : "끌어서 돌려 보기"}</span></div><div class="tl__qside"><dl class="tl__qinfo"></dl><label class="tl__qqty">${QL.qty}<input type="number" min="1" max="1000" value="1" inputmode="numeric"></label></div></div><div class="tl__pop-basis"></div><p class="tl__qadv">${EN ? "Not sure which material?" : "소재를 모르겠다면"} <button type="button">${EN ? "Get a recommendation" : "용도 알려 주고 추천받기"}</button></p><div class="tl__pop-body"></div><p class="tl__small">${QL.note}</p>`;
    qdlg.querySelector(".tl__pop-x").addEventListener("click", () => qdlg.close());
    qdlg.querySelector(".tl__qadv button").addEventListener("click", (e) => { e.target.disabled = true; if (!EN && !OWNER) try { sessionStorage.setItem("ut-ab-adv", AB); } catch (er) {} choose({ adv: 1 }); setTimeout(() => { e.target.disabled = false; }, 6000); });
    qdlg.addEventListener("close", viewHome); qdlg.addEventListener("close", afterQuote); // 견적 창을 닫으면 3D 화면을 원래 자리로 돌려놓는다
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
  // ── 견적 자동 보내기 (2026-12-31): 견적 요청이 접수된 뒤, 레진 · 나일론 · 금속 · 풀컬러면 견적서를 만들어 이 화면과 연락처로 보낸다. FDM 이나 안 되는 모델은 지금처럼 담당자가 보낸다 ──
  // rs = /api/lead 의 답, lines = [{p 또는 fid, kind, color, qty, name}], out = 결과를 적을 칸. 요청은 이미 접수됐으니 여기서 실패해도 잃는 것이 없다
  async function autoSend(rs, lines, out, lost) {
    const say1 = (t) => { if (out) { out.hidden = !t; out.textContent = t; } }; say1("");
    try { await statusReady; if (EN || !QS.auto || lost || !out || !lines.length || lines.length > 5 || lines.some((l) => !l.kind)) return; const j = await rs.json(); if (!j.lead || !j.key) return;
      const fix = !!(vm.pk && vm.pk[vm.how] && vm.pk[vm.how].fix.length); say1("이 모델의 견적서를 만들고 있어요. 보통 20~60초 걸려요. 화면을 닫으셔도 담당자가 견적을 보내 드려요."); out.classList.add("is-wait");
      if (!fix) await Promise.all(lines.map(async (l) => { if (l.fid) return; const blob = await W.stl([l.p], "model"); if (blob.size > QMAX) throw 0; const fd = new FormData(); fd.append("file", blob, "model.stl"); fd.append("name", "model.stl");
        const up = await fetch("/api/quote/upload", { method: "POST", body: fd, signal: late(120000) }).then((r) => r.json()); if (!up.id) throw 0; l.fid = up.id;
        for (const end = Date.now() + 90000; ;) { const o = await post("/api/quote/options", { id: up.id }); if (o.done) break; if (o.failed || Date.now() > end) throw 0; await new Promise((r) => setTimeout(r, 1500)); } }));
      const a = await fetch("/api/quote/auto", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ lead: j.lead, key: j.key, fix, lines: lines.map(({ fid, kind, color, qty, name }) => ({ fid: fid || "", kind, color, qty, name })) }), signal: late(60000) }).then((r) => r.json());
      if (!a.ok) throw 0; const b = d.createElement("b"), s = d.createElement("span"), l = d.createElement("a"); b.textContent = `총 ${wonFmt(a.total)}`; s.textContent = `부가세와 배송비 포함, 결제 뒤 보통 ${a.days}일. ${a.via === "mail" ? "이메일로도 곧 도착해요." : a.via === "sms" ? "문자로도 보내 드렸어요." : "아래 주소를 저장해 두시면 7일 동안 다시 볼 수 있어요."}`; l.className = "btn btn--blue"; l.href = a.url; l.target = "_blank"; l.rel = "noopener"; l.textContent = "견적서 보기";
      out.replaceChildren(b, s, l); try { window.gtag && gtag("event", "p3_auto_quote", { lead_page: location.pathname }); } catch (e) {}
    } catch (e) { if (out && !out.hidden) say1("이 모델은 담당자가 직접 확인하고 견적을 보내 드릴게요."); } finally { out && out.classList.remove("is-wait"); }
  }
  const late = (ms) => { const a = new AbortController(); setTimeout(() => a.abort(), ms); return a.signal; };
  const QMAX = 30 * 1024 * 1024; // 공장이 받는 파일 크기
  const lighten = (m, target) => new Promise((ok, no) => {
    const w = new Worker("/assets/js/p3-simplify.js?v=1"), end = (f, v) => { clearTimeout(t); w.terminate(); f(v); }, t = setTimeout(() => end(no, new Error("time")), 60000);
    w.onmessage = (e) => (e.data.error ? end(no, new Error(e.data.error)) : end(ok, e.data)); w.onerror = () => end(no, new Error("worker"));
    w.postMessage({ pos: m.pos, idx: m.idx, target });
  });
  function partnerOpts() { // 모델을 한 번만 올리고, 분석이 끝날 때까지 기다린다 (미리 시작한 것이 있으면 그것을 같이 기다림)
    const on = chosen(), key = baseName + ":" + on.map((p) => p.idx.length).join(",") + ":" + scaleNow;
    if (qcache.key === key && qcache.opts) return Promise.resolve(qcache);
    if (qbusy && qbusy.key === key) return qbusy.pr;
    const pr = partnerOpts0(key).finally(() => { if (qbusy && qbusy.pr === pr) qbusy = null; });
    qbusy = { key, pr }; return pr;
  }
  async function partnerOpts0(key) {
    const on = chosen();
    const qc = qcache = { key, id: "", opts: null }; // 기다리는 동안 다른 모델을 열어도 결과가 섞이지 않게 이 모델 것에만 적는다
    let blob = await W.stl(on, baseName), slim = 0;
    if (blob.size > QMAX) { // 큰 모델(3D 스캔 · 조각 등): 견적용 사본만 삼각형을 줄여 보낸다. 화면 · 내려받기 · 문의에 붙는 파일은 원본 그대로
      const m = on.length > 1 ? merge(on) : on[0], n = m.idx.length / 3, r = n > 4e6 ? null : await lighten(m, 5e5).catch(() => null);
      if (r) { blob = await W.stl([part(baseName, mesh(r.pos, r.idx))], baseName); slim = r.idx.length / 3; }
      if (!r || blob.size > QMAX) { qc.opts = []; qc.why = "파일 30MB 넘음"; return qc; } // 그래도 크면 '견적 요청'으로
      qc.slim = slim; if (qdlg && qc === qcache) { const o = qdlg.querySelector(".tl__basis"); if (o) o.replaceWith(basisBox(Math.max(1, Math.round(+qdlg.querySelector("input").value || 1)), true)); }
    }
    const fd = new FormData(); fd.append("file", blob, safe(baseName) + ".stl"); fd.append("name", safe(baseName) + ".stl");
    const up = await fetch("/api/quote/upload", { method: "POST", body: fd, signal: late(120000) }).then((r) => r.json()).catch(() => ({})); // 2분 안에 못 올리면 '견적 요청'으로 (예전에는 끝없이 기다렸다)
    if (!up.id) { qc.why = "업로드 실패"; return qc; }
    qc.id = up.id;
    say(EN ? "Ready. Your file was sent only to calculate the quote." : PICK ? "" : "준비됐습니다. 파일은 견적을 계산하려고만 보냈습니다."); // '어디에도 올라가지 않았습니다'가 견적 뒤에도 남아 있던 것
    const until = Date.now() + 90000; // 공장 분석은 보통 10~50초 (붐비면 더). 90초까지는 기다리고, 그래도 안 되면 '견적 요청' 줄로 문의를 받는다
    while (Date.now() < until) { const o = await post("/api/quote/options", { id: up.id }).catch(() => ({ failed: true })); if (o.done || o.failed) { qc.opts = o.options || []; if (o.failed) qc.why = "공장 분석 실패"; break; } await new Promise((r) => setTimeout(r, 1200)); }
    if (!qc.opts) { qc.opts = []; qc.why = "공장 분석 90초 넘김"; }
    return qc;
  }
  async function fillQuote() {
    if (QS.from) { ++qrun; const n = Math.max(1, Math.min(1000, Math.round(+qdlg.querySelector("input").value || 1))), b = fromBox(n), w = qdlg.querySelector(".tl__pop-body"); qdlg.classList.remove("is-wait");
      qdlg.querySelector("h2").textContent = EN ? "Get a quote" : "견적 받기"; qdlg.querySelector(".tl__qadv").hidden = true; qdlg.querySelector(".tl__pop-basis").textContent = ""; qdlg.lastElementChild.textContent = EN ? "The starting price is an automatic estimate. We confirm the final price after checking your file." : "시작 금액은 자동으로 계산한 참고 금액이고, 파일을 확인한 뒤 확정해 드립니다.";
      if (w.firstChild !== b || w.childNodes.length > 1) w.replaceChildren(b); return fromPrice(n); }
    qwaitAt = Date.now();
    const run = ++qrun, body = qdlg.querySelector(".tl__pop-body"), qty = Math.max(1, Math.min(1000, Math.round(+qdlg.querySelector("input").value || 1)));
    qdlg.querySelector(".tl__qadv").hidden = !qOpen(); // A/B 'gate' 화면에는 연락처 칸이 이미 있으니 보이지 않는다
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
      body.textContent = ""; if (done.length) { abHit("view"); const lo = done[0].krw, hi = done[done.length - 1].krw; seenQ = hi > lo ? `${wonFmt(lo)} ~ ${wonFmt(hi)}` : wonFmt(lo); lastQ(qty); }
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
    CMP.hidden = false;
    if (QS.from) { $("[data-cmp-empty]") && ($("[data-cmp-empty]").hidden = true); const b = fromBox(qty); if (CMP.firstChild !== b) CMP.replaceChildren(b); if (!quiet) CMP.scrollIntoView({ behavior: "smooth", block: "start" }); beacon("quote"); return fromPrice(qty); }
    CMP.textContent = "";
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
    let partner = [], why = "", noneMake = null;
    if (QS.jlc) {
      try {
        const q = await partnerOpts(); if (run !== crun) return; why = q.why || "";
        if ((q.opts || []).length && !q.opts.some((o) => o.ok)) noneMake = q.opts; // 공장이 '이 모델은 못 만든다'고 답함 (대개 너무 큼 · 단위 문제)
        const opts = (q.opts || []).filter((o) => o.ok).slice(0, 10);
        if (!(await step(3, EN ? `${opts.length} materials` : `소재 ${opts.length}가지`))) return;
        partner = opts.map((o) => ({ label: o.name + (o.colorName ? ` · ${o.colorName}` : ""), how: o.process || QL.partner, days: (QS.days || "10~18") + (EN ? " days" : "일"), ok: true, krw: 0, o, fid: q.id }));
        await pool(partner, 8, async (r) => {
          try { const pr = await post("/api/quote/price", { id: q.id, mat: r.o.mat, color: r.o.color, qty, name: baseName, size: typeof info !== "undefined" && info && info.size ? info.size.map((x) => Math.round(x)).join(" × ") + " mm" : "", matName: r.label, page: location.pathname }); r.krw = pr.krw || 0; r.fastOk = !!pr.fastOk; if (pr.days) r.days = pr.days + (EN ? " days" : "일"); } catch (e) { r.krw = 0; }
        });
        if (run !== crun) return;
        partner = partner.filter((r) => r.krw > 0);
        { const fr = await fastRows(partner, q, qty); if (run !== crun) return; const drop = new Set(fr.filter((f) => f.krw <= f.base.krw).map((f) => f.base)); partner = partner.filter((r) => !drop.has(r)).concat(fr); }
      } catch (e) { partner = []; why = "오류 " + (e && e.message || ""); }
    } else if (!(await step(3, ""))) return;
    if (!(await step(4, partner.length ? (EN ? `${partner.length} prices` : `가격 ${partner.length}개`) : ""))) return;
    li[4].classList.add("is-done"); li[4].classList.remove("is-on"); pro.remove();
    const all = own.concat(partner).filter((r) => r.krw > 0);
    stt.classList.remove("is-run"); stt.querySelector("i").remove();
    stt.querySelector("span").textContent = EN ? `Comparison done · ${all.length} options` : `비교 완료 · ${all.length}가지 선택지`;
    const box = d.createElement("div"); box.className = "cmp-res"; CMP.appendChild(box);
    box.appendChild(basisBox(qty, false));
    if (!all.length) { // 자동 가격이 안 나오면: 못 만드는 크기면 그 안내, 아니면 파일을 붙여 바로 견적을 요청하는 줄 (견적 창과 같게)
      if (noneMake) box.appendChild(tooBig(noneMake, qty));
      else { if (QS.jlc) qfail(why || "비교 결과 없음"); const p = d.createElement("p"); p.textContent = CL.none; box.appendChild(p); box.appendChild(qtable(specialRows(), false)); } }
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
  // ── 소재 고르기 (3D프린팅 첫 화면, 2026-12-28 사장님이 시안에서 고름): 용도 단추 → 소재 한 줄씩 → 고른 소재의 금액과 문의 단추 ──
  // 금액은 계산되는 대로 한 줄씩 채워지고, 끝나면 싼 순서로 자리를 바꾼다. 움직임은 손님이 누르거나 값이 바뀔 때만.
  const PK = PICK ? $("[data-pick]") : null, pkStill = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pk = { on: false, run: 0, qty: 1, rows: [], sel: "", mine: false, use: "", all: false, key: "", won: 0, el: new Map() };
  const PK_USE = [["모양 확인", (n) => /레진|PLA/.test(n) && !/투명|내열|풀컬러/.test(n)], ["튼튼한 부품", (n) => /나일론|고강도|ABS|ASA|PETG|탄소|유리섬유|PC|^PP/.test(n)], ["말랑한 부품", (n) => /TPU/.test(n)],
    ["투명하게", (n) => /투명/.test(n)], ["색이 있는 모델", (n) => /풀컬러/.test(n)], ["금속 부품", (n) => /스테인리스|티타늄|알루미늄|공구강|금속/.test(n)]];
  const PK_SHORT = [[/스테인리스/, "단단하고 녹이 잘 슬지 않는 금속"], [/티타늄/, "가볍고 아주 튼튼한 금속"], [/알루미늄/, "가벼운 금속"], [/공구강/, "아주 단단한 금속"], [/탄소섬유/, "가볍고 잘 휘지 않는 소재"], [/유리섬유/, "덜 휘는 단단한 나일론"], [/나일론/, "질기고 가벼운 기능 부품용"],
    [/TPU/, "고무처럼 휘는 소재"], [/PETG/, "질기고 물에 강한 플라스틱"], [/PLA/, "가장 흔한 기본 플라스틱"], [/ASA/, "햇빛에 강한 플라스틱"], [/ABS/, "열과 충격에 강한 플라스틱"], [/PC/, "충격에 아주 강한 플라스틱"], [/^PP/, "잘 휘었다 돌아오는 플라스틱"],
    [/투명 레진/, "빛이 비치는 소재"], [/내열 레진/, "높은 온도를 견디는 레진"], [/고강도 레진/, "덜 깨지는 레진"], [/풀컬러/, "색을 입힌 채로 나오는 소재"], [/레진/, "표면이 매끈하고 세밀한 소재"]];
  const pkName = (r) => (r.o && r.o.name) || r.label || "", pkId = (r) => r.o ? `${r.o.mat}|${r.o.color || ""}${r.fast ? "|f" : ""}` : r.label, pkSel = () => pk.rows.find((r) => pkId(r) === pk.sel);
  const qkey = () => baseName + ":" + chosen().map((p) => p.idx.length).join(",") + ":" + scaleNow;
  function tween(el, a, b) { // 금액이 바뀌면 숫자가 부드럽게 넘어간다
    const n = (el._t = (el._t || 0) + 1); if (pkStill || !a || a === b) { el.textContent = wonFmt(b); return; }
    const t0 = performance.now(), f = (t) => { if (el._t !== n) return; const x = Math.min(1, (t - t0) / 320), e = 1 - Math.pow(1 - x, 3); el.textContent = wonFmt(x < 1 ? Math.round((a + (b - a) * e) / 10) * 10 : b); if (x < 1) requestAnimationFrame(f); }; requestAnimationFrame(f);
  }
  let pkUI = null, pkT = 0, pkS = 0, pkSeen = true;
  function pickUI() {
    if (pkUI) return pkUI;
    PK.innerHTML = `<div class="pk__top"><h2 class="pk__h">소재를 골라 주세요</h2><div class="pk__q" role="group" aria-label="수량"><button type="button" data-n="-1" aria-label="수량 줄이기">−</button><input type="number" min="1" max="1000" value="1" inputmode="numeric" aria-label="수량"><button type="button" data-n="1" aria-label="수량 늘리기">+</button></div></div>
      <div class="pk__pg" aria-hidden="true"><i></i></div><p class="pk__st" role="status"></p>
      <div class="pk__use" role="group" aria-label="용도로 소재 고르기" hidden></div><div class="pk__wait"></div><div class="pk__list" role="radiogroup" aria-label="소재"></div>
      <button type="button" class="pk__more" hidden></button>
      <div class="pk__bar" hidden><div class="pk__s"><span></span><b></b></div><div class="pk__bt"><button type="button" class="btn btn--blue" data-ask>이 소재로 문의하기</button><button type="button" class="btn btn--ghost" data-pay>바로 결제</button></div></div>
      <div class="pk__end" hidden><p class="pk__lk">소재를 모르겠다면 <button type="button" data-adv>용도 알려 주고 추천받기</button> <a href="https://pf.kakao.com/_AITdn/chat" target="_blank" rel="noopener">카톡으로 묻기</a></p>
        <details class="tl__fold" data-tier><summary>많이 맡기면 개당 얼마인가요?</summary><div></div></details><details class="tl__fold" data-trust><summary>파일 점검, 환불, 세금계산서 안내</summary><div></div></details>
        <p class="tl__small">배송비와 관부가세를 넣은 예상 금액입니다. 파일을 검토한 뒤 확정해 드립니다. 올리신 파일은 견적을 계산하는 데만 씁니다.</p></div>`;
    const g = (q) => PK.querySelector(q), u = pkUI = { q: g("input"), pg: g(".pk__pg"), st: g(".pk__st"), use: g(".pk__use"), wait: g(".pk__wait"), list: g(".pk__list"), more: g(".pk__more"), bar: g(".pk__bar"), end: g(".pk__end"), tier: g("[data-tier]") };
    const setQ = (n, now) => { n = Math.max(1, Math.min(1000, Math.round(+n || 1))); if (n === pk.qty) return; pk.qty = n; clearTimeout(pkT); pkT = setTimeout(pickRun, now ? 0 : 500); };
    PK.querySelectorAll("[data-n]").forEach((b) => b.addEventListener("click", () => { const n = Math.max(1, Math.min(1000, pk.qty + +b.dataset.n)); u.q.value = n; setQ(n); }));
    u.q.addEventListener("input", () => { if (+u.q.value >= 1) setQ(u.q.value); }); u.q.addEventListener("change", () => { u.q.value = Math.max(1, Math.min(1000, Math.round(+u.q.value || 1))); setQ(u.q.value, true); });
    u.list.addEventListener("change", (e) => { pk.mine = true; pickSel(e.target.value); window.gtag && gtag("event", "p3_pick_mat", { lead_page: location.pathname }); });
    u.use.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; pk.use = b.dataset.use === pk.use ? "" : b.dataset.use; pk.all = false; pickDraw(); const v = pickVis(); if (v.length && !v.some((r) => pkId(r) === pk.sel)) { pk.mine = !!pk.use; pickSel(pkId(v[0])); } window.gtag && gtag("event", "p3_pick_use", { use: pk.use || "전체", lead_page: location.pathname }); });
    u.more.addEventListener("click", () => { pk.all = !pk.all; pickDraw(); });
    g("[data-ask]").addEventListener("click", () => { const r = pkSel(); if (!r) return; beacon("lead"); if (r.krw > 0 && (r.own || r.fid)) payNow(r, pk.qty, "quote"); else choose(r, pk.qty); });
    g("[data-pay]").addEventListener("click", () => { const r = pkSel(); if (!r || !(r.krw > 0)) return; beacon("pay"); payNow(r, pk.qty); });
    g("[data-adv]").addEventListener("click", (e) => { const b = e.target; b.disabled = true; if (!OWNER) try { sessionStorage.setItem("ut-ab-adv", AB); } catch (er) {} choose({ adv: 1 }, pk.qty); setTimeout(() => { b.disabled = false; }, 6000); });
    g("[data-trust] > div").append(trustBox());
    u.tier.addEventListener("toggle", async () => { const box = u.tier.lastElementChild; if (!u.tier.open || box.dataset.k === pk.sel + pk.key) return; const r = pkSel(); if (!r) return; box.dataset.k = pk.sel + pk.key; const own = r.own ? r : null; box.replaceChildren(await tierBox(own, own ? null : r, r.fid)); });
    if ("IntersectionObserver" in window) new IntersectionObserver((es) => { pkSeen = es[es.length - 1].isIntersecting; pickBarOn(); }, { rootMargin: "-30% 0px -25% 0px" }).observe(root);
    return u;
  }
  const pickBarOn = () => d.body.classList.toggle("is-pick", !!pkUI && !pkUI.bar.hidden && pkSeen);
  const pickVis = () => { const f = PK_USE.find(([n]) => n === pk.use); return f ? pk.rows.filter((r) => f[1](pkName(r))) : pk.rows; };
  function pickRow(r) {
    const el = d.createElement("div"), nm = pkName(r), cn = r.o && r.o.colorName, cc = cn && colorCss(cn), hit = MATINFO.find(([re]) => re.test(nm)), sh = PK_SHORT.find(([re]) => re.test(nm)); el.className = "pk__r";
    el.innerHTML = '<label><input type="radio" name="pk-mat" class="sr-only"><i class="pk__d" aria-hidden="true"></i><span class="pk__n"><b></b><small></small></span><span class="pk__p"></span></label><div class="pk__x"><div><p></p></div></div>';
    const b = el.querySelector("b"); b.textContent = nm; if (cn && !nm.includes(cn)) { if (cc) { const sw = d.createElement("i"); sw.className = "tl__sw-c"; sw.style.background = cc; sw.setAttribute("aria-hidden", "true"); b.append(" ", sw); } b.append(cc ? cn : " " + cn); }
    if (r.fast) { const em = d.createElement("em"); em.textContent = "빠른 제작"; b.append(em); }
    el.querySelector("input").value = pkId(r); el._how = sh ? sh[1] : r.ask ? r.how.split(" · ").pop() : r.how;
    el.querySelector("p").textContent = hit ? `${hit[1]} ${hit[2]}에 잘 맞습니다. ${hit[3]}` : r.how; return el;
  }
  function pickDraw() {
    const u = pickUI(), f = u.list, old = new Map(); for (const [k, e] of pk.el) if (e.isConnected) old.set(k, e.getBoundingClientRect().top);
    const has = pk.rows.length > 3 ? PK_USE.filter(([, t]) => pk.rows.some((r) => t(pkName(r)))) : []; if (pk.use && !has.some(([n]) => n === pk.use)) pk.use = "";
    u.use.hidden = has.length < 2; if (u.use.dataset.k !== has.map(([n]) => n).join()) { u.use.dataset.k = has.map(([n]) => n).join(); u.use.replaceChildren(...[["전체", ""], ...has.map(([n]) => [n, n])].map(([t, v]) => { const b = d.createElement("button"); b.type = "button"; b.textContent = t; b.dataset.use = v; return b; })); }
    u.use.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.use === pk.use));
    let v = pickVis(); const n = v.length; if (!pk.all && n > 7) { const s = v.findIndex((r) => pkId(r) === pk.sel); v = v.slice(0, 6); if (s > 5) v.push(pickVis()[s]); }
    u.more.hidden = n <= 7; u.more.textContent = pk.all ? "간단히 보기" : `소재 ${n - 6}가지 더 보기`;
    const priced = pk.rows.filter((r) => r.krw > 0), low = !pk.busy && priced.length > 1 ? priced.reduce((a, b) => (b.krw < a.krw ? b : a)) : null, seen = new Set();
    v.forEach((r, i) => {
      const k = pkId(r); seen.add(k); let e = pk.el.get(k); if (!e) pk.el.set(k, (e = pickRow(r)));
      e.querySelector("small").textContent = `${e._how}, ${r.days}`; const p = e.querySelector(".pk__p"); p.classList.toggle("is-wait", !r.krw && !r.ask); e.classList.toggle("is-low", r === low);
      if (r.ask) p.textContent = "견적 요청"; else if (r.krw) { if (e._w !== r.krw) tween(p, e._w, r.krw); e._w = r.krw; } else p.textContent = "계산 중";
      const on = k === pk.sel; e.classList.toggle("is-on", on); e.querySelector("input").checked = on; if (f.children[i] !== e) f.insertBefore(e, f.children[i] || null);
    });
    [...f.children].forEach((e) => { if (!seen.has(e.querySelector("input").value)) e.remove(); });
    if (!pkStill) for (const e of f.children) { const a = old.get(e.querySelector("input").value), z = e.getBoundingClientRect().top; if (a === undefined) { if (old.size) e.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out" }); } else if (Math.abs(a - z) > 2 && Math.abs(a - z) < 1500) e.animate([{ transform: `translateY(${a - z}px)` }, { transform: "none" }], { duration: 300, easing: "cubic-bezier(.2, .7, .2, 1)" }); }
    pickBar();
  }
  function pickBar() {
    const u = pkUI, r = pkSel(), ok = !!r && (r.krw > 0 || r.ask); u.bar.hidden = !ok && !(r && pk.won); pickBarOn(); if (!r) return;
    const [sn, sp] = [u.bar.querySelector("span"), u.bar.querySelector("b")]; sn.textContent = `${pkName(r)}${r.fast ? " 빠른 제작" : ""}${pk.qty > 1 ? ` ${pk.qty}개` : ""}, ${r.days}${pk.qty > 1 && r.krw ? ` (개당 ${wonFmt(Math.round(r.krw / pk.qty / 10) * 10)})` : ""}`;
    sp.classList.toggle("is-wait", !ok); if (r.ask) { sp.textContent = "견적 요청"; pk.won = 0; } else if (r.krw) { tween(sp, pk.won, r.krw); pk.won = r.krw; }
    const pay = u.bar.querySelector("[data-pay]"); pay.hidden = !!r.ask; u.bar.querySelectorAll("button").forEach((b) => { b.disabled = !ok; });
  }
  function pickSel(k) { pk.sel = k; for (const [i, e] of pk.el) { const on = i === k; e.classList.toggle("is-on", on); e.querySelector("input").checked = on; } if (pkUI.tier.open) pkUI.tier.open = false; pickBar(); }
  const pickStep = (w, t) => { pkUI.pg.classList.toggle("is-done", w >= 100); pkUI.pg.firstElementChild.style.width = w + "%"; if (t != null && pkUI.st.textContent !== t) pkUI.st.textContent = t; };
  function pickStale() { if (!pk.on) return; clearTimeout(pkS); pkS = setTimeout(() => { if (qkey() !== pk.key) pickRun(); }, 600); } // 부품을 끄거나 크기를 바꾸면 금액도 다시
  async function pickRun() {
    if (!parts.length) return; const u = pickUI(), run = ++pk.run, qty = pk.qty, key = qkey(), again = pk.on && pk.key === key && pk.rows.length > 0;
    PK.hidden = false; pk.on = true; pk.key = key; pk.busy = true; qwaitAt = Date.now(); u.q.value = qty; u.tier.open = false;
    if (QS.from) { // 시작 금액만: 소재 목록 · 결제 띠 없이 금액 하나와 견적 요청 칸
      pk.busy = false; pk.rows = []; pk.el.clear(); u.list.textContent = ""; for (const x of [u.use, u.more, u.bar, u.end]) x.hidden = true; pickBarOn(); PK.querySelector(".pk__h").textContent = "견적 받기"; beacon("quote");
      if (!info) { u.wait.textContent = ""; pickStep(100, "고른 부품이 없어요. 모델 살펴보기에서 부품을 켜 주세요."); return; }
      const b = fromBox(qty); if (u.wait.firstChild !== b) u.wait.replaceChildren(b); return fromPrice(qty, pickStep); }
    if (!info) { pk.rows = []; pickDraw(); u.wait.textContent = ""; u.end.hidden = true; pickStep(100, "고른 부품이 없어요. 모델 살펴보기에서 부품을 켜 주세요."); return; }
    const gated = !qOpen(), live = () => run === pk.run; beacon("quote");
    const wait = (n) => { PK.querySelector(".pk__h").textContent = n && /tl__(gate|big)/.test(n.className) ? "예상 견적" : "소재를 골라 주세요"; u.wait.replaceChildren(...(n ? [n] : [])); };
    if (!again) { pk.rows = ownRows(qty); pk.el.clear(); u.list.textContent = ""; pk.sel = ""; pk.mine = false; pk.use = ""; pk.all = false; pk.won = 0; u.end.hidden = true; wait(qloader(false)); }
    else { const own = ownRows(qty), w = new Map(own.map((r) => [r.label, r])); pk.rows = pk.rows.filter((r) => !r.fast).map((r) => (r.own ? w.get(r.label) || r : r.ask ? r : { ...r, krw: 0 })); if (!pkSel()) { pk.sel = ""; pk.mine = false; } }
    if (gated) { pk.rows = []; wait(qloader(false)); u.end.hidden = true; } pickDraw(); pickStep(again ? 20 : 4, again ? `${qty}개 금액을 계산하고 있어요` : "모델 크기와 부피를 재고 있어요");
    const end = (rows, t) => { pk.busy = false; pk.rows = rows; wait(null); if (!pk.mine || !pkSel()) pk.sel = rows.length ? pkId(rows[0]) : ""; pickDraw(); u.end.hidden = !rows.length; pickStep(100, t); };
    const asks = () => end(ownRows(qty).concat(specialRows()), "소재를 고르고 문의해 주시면 금액을 알려 드려요");
    if (!QS.jlc) return asks();
    try {
      if (!again) pickStep(16, "만들 수 있는 소재를 찾고 있어요. 보통 20~60초 걸려요");
      const q = await partnerOpts(); if (!live()) return; const opts = (q.opts || []).slice(0, 14);
      if (opts.length && !opts.some((o) => o.ok)) { end([], ""); wait(tooBig(opts, qty)); return; }
      const prow = opts.filter((o) => o.ok).map((o) => ({ label: o.name + (o.colorName ? ` · ${o.colorName}` : ""), how: o.process || QL.partner, days: (QS.days || "10~18") + "일", ok: true, krw: 0, o, fid: q.id }));
      if (!again) { const o0 = (r) => { const t = pkName(r); return /스테인리스|티타늄|알루미늄|공구강/.test(t) ? 3 : /레진/.test(t) ? 0 : /나일론|풀컬러/.test(t) ? 2 : 1; }; prow.sort((a, b) => o0(a) - o0(b)); } // 계산하는 동안에도 부담 없는 소재부터 (끝나면 싼 순서)
      if (!gated && prow.length) { wait(null); const own = pk.rows.filter((r) => r.own), was = new Map(pk.rows.map((r) => [pkId(r), r.days])); prow.forEach((r) => { r.days = was.get(pkId(r)) || r.days; }); if (again) { const at = new Map(pk.rows.map((r, i) => [pkId(r), i])); prow.sort((a, b) => (at.get(pkId(a)) ?? 99) - (at.get(pkId(b)) ?? 99)); } pk.rows = own.concat(prow); pickDraw(); }
      let n = 0; const size = info.size.map((x) => Math.round(x)).join(" × ") + " mm";
      await pool(prow.slice(), 8, async (r) => {
        try { const pr = await post("/api/quote/price", { id: q.id, mat: r.o.mat, color: r.o.color, qty, name: baseName, size, matName: r.label, page: location.pathname }); r.krw = pr.krw || 0; r.fastOk = !!pr.fastOk; if (pr.days) r.days = pr.days + "일"; } catch (e) {}
        if (!live()) return; if (!r.krw) r.ok = false; n++;
        if (gated) return pickStep(30 + 60 * n / prow.length, `소재 ${prow.length}가지 중 ${n}가지 계산했어요`);
        pk.rows = pk.rows.filter((x) => x.ok); if (!pk.mine) { const c = pk.rows.filter((x) => x.krw > 0).reduce((a, b) => (!a || b.krw < a.krw ? b : a), null); if (c) pk.sel = pkId(c); } pickDraw(); pickStep(30 + 60 * n / prow.length, `소재 ${prow.length}가지 중 ${n}가지 계산했어요`);
      });
      if (!live()) return; let list = prow.filter((r) => r.krw > 0);
      const fr = await fastRows(list, q, qty); if (!live()) return; const drop = new Set(fr.filter((f) => f.krw <= f.base.krw).map((f) => f.base)), swap = fr.find((f) => drop.has(f.base) && pkId(f.base) === pk.sel); if (swap && pk.mine) pk.sel = pkId(swap);
      list = ownRows(qty).concat(list.filter((r) => !drop.has(r)), fr).sort((a, b) => a.krw - b.krw);
      if (!list.length) { qfail(q.why || (opts.length ? "소재 가격 모두 실패" : "만들 수 있는 소재 없음")); return asks(); }
      abHit("view"); const lo = list[0].krw, hi = list[list.length - 1].krw; seenQ = hi > lo ? `${wonFmt(lo)} ~ ${wonFmt(hi)}` : wonFmt(lo); lastQ(qty);
      const mats = new Set(list.map((r) => pkName(r) + ((r.o && r.o.colorName) || ""))).size;
      if (gated && !qOpen()) { end([], ""); wait(gateBox(list, qty)); return; }
      end(list, `소재 ${mats}가지를 계산했어요. 금액에 배송비가 들어 있어요.`); const sn = sentNote(); if (sn) wait(sn);
    } catch (e) { if (live()) { qfail("오류 " + (e && e.message || "")); asks(); } }
  }
  // ── 바로 결제 · 견적서 받기 · 견적 바구니 ──
  // 이름 · 휴대폰만 받고 서버가 주문서(견적서)를 만든다 → 주문서 화면에서 카드 결제(견적서만 받으면 결제는 나중에).
  // 바구니: 모델을 바꿔 가며 여러 개를 담고 한 주문서로 (10개까지, 이 페이지를 떠나면 비워짐). 모델 파일은 담을 때 3MF 로 만들어 둔다.
  let pdlg = null, cbar = null; const QCART = [];
  const lineOf = async (r, qty) => {
    let file = null; try { const on = chosen(); if (on.length) file = await pack3mf(on, Math.max(5 * 1048576, AMAX - QCART.reduce((a, l) => a + (l.file ? l.file.size : 0), 0))); } catch (er) {}
    const r1 = (v) => Math.round((+v || 0) * 10) / 10; // 견적서의 '출력 전 파일 점검'에 쓸 모양 정보 (이 모델을 담을 때의 값)
    const geo = info ? { s: info.size.map(r1), v: r1(info.vol / 1000), g: r1(info.est), open: Math.round(info.open || 0) } : null;
    return { r, qty, name: baseName, file, fname: safe(baseName) + ".3mf", cfid: qcache.id || "", slim: qcache.slim || 0, geo };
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
        <label>이메일<input name="email" type="email" required maxlength="80" autocomplete="email"></label>
        <label data-co hidden>궁금한 점 · 바꾸고 싶은 점 (선택)<textarea name="msg" maxlength="1000" rows="3" placeholder="예) 구멍을 조금 키우고 싶어요 / 20개면 얼마인가요?"></textarea></label>
        <label data-co hidden>회사 · 기관 이름 (선택, 견적서에 적힘)<input name="company" maxlength="60" autocomplete="organization"></label>
        <input name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">
        <label class="cmp-agree"><input type="checkbox" name="agree" value="1" required> <span data-ag></span></label>
        <p class="tl__small" data-ph>모델을 고치거나 수량 · 소재를 바꿀 수도 있다면 <b>견적서 받고 문의하기</b>를 고르세요. 견적서 화면에서 질문 · 고친 파일을 보낼 수 있고, 결제는 확정된 뒤에 하면 됩니다.</p><button class="btn btn--blue" type="submit"></button><button class="btn btn--ghost" type="button" data-add>다른 모델도 함께 맡기기 (바구니에 담기)</button><p class="tl__small" data-pm role="status"></p></form>`;
      const fm = pdlg.querySelector("form");
      const modeUI = () => { const q = fm.mode.value === "quote";
        pdlg.querySelector("[data-pk]").textContent = q ? "견적서 받고 문의하기" : "바로 결제"; pdlg.querySelectorAll("[data-co]").forEach((x) => { x.hidden = !q; });
        pdlg.querySelector("[data-ph]").hidden = q; // 이미 문의를 고른 손님에게는 같은 안내를 되풀이하지 않는다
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
          const fd = new FormData(fm); fd.set("page", location.pathname); { const src = window.utSrc ? window.utSrc() : {}; for (const k of ["referrer", "utm_source", "utm_medium", "utm_campaign"]) if (src[k]) fd.set(k, src[k]); } fd.set("ab", AB); abHit("lead");
          fd.set("lines", JSON.stringify(all.map((l) => ({ item: `${l.name} · ${l.r.label} (${l.r.how})`, qty: l.qty, krw: l.r.own ? l.r.prod ?? l.r.krw : l.r.krw, kind: l.r.own ? "own" : "jlc",
            fid: l.r.own ? "" : l.r.fid || "", mat: l.r.o ? l.r.o.mat || "" : "", color: l.r.o ? l.r.o.color || "" : "", fast: !!l.r.fast, cfid: l.cfid, slim: l.slim, geo: l.geo }))));
          all.forEach((l, k) => { if (l.file) fd.set(k ? "file" + k : "file", l.file, l.fname); });
          const j = await fetch("/api/p3/instant", { method: "POST", body: fd, signal: late(all.some((l) => l.file && l.file.size > 5 * 1048576) ? 180000 : 75000) }).then((r) => r.json()).catch(() => ({}));
          if (j.ok && j.url) { window.gtag && gtag("event", q ? "p3_quote_doc" : "p3_pay_start", { value: cartSum(all), currency: "KRW", qab: AB }); if (!q) abHit("pay"); try { localStorage.removeItem("ut-lastq"); } catch (er) {} QCART.length = 0; location.href = j.url; return; }
          if (/(넣어 주세요|동의해 주세요)\.$/.test(j.message || "")) { msg.textContent = j.message; btn.disabled = false; return; }
          // 견적서 · 주문서를 만들지 못했을 때: 적은 내용과 모델로 일반 문의를 남긴다 (연락처까지 적은 손님을 놓치지 않게)
          const plain = async () => {
            msg.textContent = "문의로 보내는 중…"; const g = new FormData(), v = (n) => String(fd.get(n) || "").trim();
            for (const n of ["name", "phone", "email", "page", "referrer", "utm_source", "utm_medium", "utm_campaign", "ab"]) if (v(n)) g.append(n, v(n));
            g.append("funnel", "instant-quote"); g.append("lang", "ko");
            g.append("message", `[견적서 자동 만들기 실패 → 문의로 접수]${v("company") ? " " + v("company") : ""}\n` + all.map((l) => `- ${l.name} · ${l.r.label} (${l.r.how}) · ${l.qty}개 · 화면에서 본 금액 ${wonFmt(l.r.krw)}`).join("\n") + (v("msg") ? `\n\n[손님 질문]\n${v("msg")}` : "") + (all.length > 1 ? "\n\n첨부는 첫 번째 모델만 있습니다." : ""));
            if (all[0].file) g.append("attachment", all[0].file, all[0].fname);
            const a = await fetch("/api/lead", { method: "POST", body: g, signal: late(60000) }).catch(() => null);
            if (!a || !a.ok || a.status === 204) { msg.textContent = "지금은 보내지 못했어요. 잠시 뒤 다시 누르거나 카카오톡 채널 '유어팀'으로 보내 주세요."; btn.disabled = false; return; }
            const no = ((await a.json().catch(() => ({}))) || {}).no; QCART.length = 0; cartDraw(); btn.textContent = "문의를 받았어요";
            msg.textContent = `견적서 대신 문의로 받았어요${no ? ` (문의 번호 ${no})` : ""}. 모델을 보고 영업일 1일 안에 연락드릴게요.`;
            try { window.gtag && gtag("event", "lead_submit", { lead_page: location.pathname, qab: AB }); } catch (er) {}
          };
          if (q) { await plain(); return; }
          msg.textContent = (j.message || "주문서를 만들지 못했어요.") + " "; const pb = d.createElement("button"); pb.type = "button"; pb.className = "tl__golink"; pb.textContent = "이 내용으로 문의 남기기";
          pb.addEventListener("click", () => { btn.disabled = true; plain(); }); msg.appendChild(pb);
        } catch (er) { msg.textContent = "연결이 끊겼어요. 다시 시도해 주세요."; }
        btn.disabled = false;
      });
      root.appendChild(pdlg);
    }
    pdlg._r = r ? { r, qty } : null; pdlg.querySelector("button[type=submit]").disabled = false;
    const fm = pdlg.querySelector("form"); fm.mode.value = mode === "quote" ? "quote" : "pay"; pdlg.querySelector(".p3-mode").hidden = mode === "quote"; pdlg._mode(); // '이 소재로 문의'로 들어오면 결제 방법을 다시 묻지 않는다
    const all = QCART.map((l) => [l.name, l.r, l.qty]).concat(r ? [[baseName, r, qty]] : []);
    pdlg.querySelector("[data-pt]").textContent = all.length > 1 ? `모델 ${all.length}개 · 합계 ${wonFmt(cartSum(all.map((a) => ({ r: a[1] }))))}` : r ? `${r.label} · ${qty}개 · ${wonFmt(r.krw)}` : "";
    pdlg.querySelector("[data-pl]").innerHTML = ""; if (all.length > 1) all.forEach(([n, rr, qq]) => { const li = d.createElement("li"); li.textContent = `${n} · ${rr.label} · ${qq}개 · ${wonFmt(rr.krw)}`; pdlg.querySelector("[data-pl]").appendChild(li); });
    pdlg.querySelector("[data-add]").hidden = !r; pdlg.querySelector("[data-pm]").textContent = "";
    if (!pdlg.open) pdlg.showModal();
  }
  // 견적 창 안에서도 모델을 보이게: 페이지의 3D 화면(canvas)을 창이 열려 있는 동안 창 안으로 옮긴다 (같은 화면이라 돌리기 · 확대도 그대로)
  let viewSpot = null;
  function viewInto(dl) { const slot = dl.querySelector(".tl__qview"); if (!cv || !slot || cv.parentNode === slot) return; viewSpot = { p: cv.parentNode, n: [...cv.parentNode.children].slice([...cv.parentNode.children].indexOf(cv) + 1) }; slot.prepend(cv); kick(); }
  function viewHome() { if (!viewSpot) return; const n = viewSpot.n.find((e) => e.parentNode === viewSpot.p) || null; viewSpot.p.insertBefore(cv, n); viewSpot = null; kick(); }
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
  function openQuote() { if (!parts.length) return; if (demo) return void demoNote(true); if (AUTO) return void root.dispatchEvent(new CustomEvent("p3:quote")); if (PICK) { if (!pk.on) pickRun(); PK.scrollIntoView({ behavior: pkStill ? "auto" : "smooth", block: "start" }); return; } if (QS.from && CMP) return void runCompare(false); const dl = qdialog(); if (!dl.open) dl.showModal(); viewInto(dl); quickInfo(); if (vm.note) vm.note(); fillQuote(); beacon("quote"); }
  // ── 금액을 보고 창을 닫은 손님에게 한 줄: 파일 · 수량 · 본 금액이 적힌 문의서로 (2026-12-24)
  // 이미 문의했거나 닫기를 누르면 다시 띄우지 않는다. A/B 두 화면에 똑같이 나온다.
  let seenQ = "", afterBar = null, asked = false;
  // 문의 없이 다른 페이지로 갔거나 며칠 뒤 다시 온 손님에게 site.js 가 '앞서 본 견적, 이어서 문의' 띠를 띄운다. 이 기기에만 적고(서버로 보내지 않음) 문의하면 지운다
  function lastQ(qty) {
    d.querySelector(".ask-bar--last")?.remove();
    if (OWNER || qSent()) return;
    try { localStorage.setItem("ut-lastq", JSON.stringify({ n: String(baseName).slice(0, 80), q: seenQ, qty, at: Date.now() })); } catch (e) {}
  }
  function afterQuote() {
    if (!seenQ || asked || OWNER || qSent() || !parts.length) return;
    try { if (sessionStorage.getItem("ut-aq")) return; } catch (e) {}
    setTimeout(() => {
      if (asked || d.querySelector("dialog[open]")) return;
      if (!afterBar) {
        afterBar = d.createElement("div"); afterBar.className = "ask-bar ask-bar--aq"; afterBar.hidden = true; afterBar.setAttribute("role", "status");
        afterBar.innerHTML = `<p><b>${EN ? "Questions about this quote?" : "방금 본 견적, 궁금한 점이 있으세요?"}</b><small>${EN ? "We attach your file for you" : "올리신 파일은 저절로 붙어요"}</small></p><button type="button" class="btn btn--blue">${EN ? "Ask us" : "문의하기"}</button><button type="button" class="ask-bar__x" aria-label="${EN ? "Close" : "닫기"}">×</button>`;
        const off = () => { afterBar.hidden = true; d.querySelector(".float")?.classList.remove("is-ask"); try { sessionStorage.setItem("ut-aq", "1"); } catch (e) {} };
        afterBar.querySelector(".ask-bar__x").addEventListener("click", off);
        afterBar.querySelector(".btn").addEventListener("click", () => { off(); if (!EN) try { sessionStorage.setItem("ut-ab-adv", AB); } catch (e) {} window.gtag && gtag("event", "p3_after_quote", { lead_page: location.pathname }); choose({ after: seenQ }); });
        d.querySelector("[data-ask-bar]")?.remove(); // 도구 페이지의 같은 띠와 겹치지 않게
        d.body.appendChild(afterBar);
      }
      d.querySelector(".float")?.classList.add("is-ask"); requestAnimationFrame(() => { afterBar.hidden = false; });
    }, 500);
  }
  function choose(r, q) {
    asked = true;
    const qty = q || Math.max(1, Math.round(+(qdlg ? qdlg.querySelector("input").value : 1) || 1));
    try { const pf = JSON.parse(sessionStorage.getItem("p3-prefill") || "{}"); pf.item = r.after ? (EN ? `${baseName} · ${qty} pcs · asking about the instant quote I just saw (${r.after}). Use: ` : `${baseName} · ${qty}개 · 방금 본 즉시 견적(${r.after})으로 문의. 쓰는 곳: `) : r.adv ? (EN ? `${baseName} · ${qty} pcs · please recommend a material. Use: ` : `${baseName} · ${qty}개 · 소재 추천 요청. 쓰는 곳: `) : `${baseName} · ${r.label} (${r.how}) ${qty}${EN ? " pcs" : "개"} · ` + (r.ask ? (EN ? "special material, please quote" : "특수 소재 견적 요청") : `${EN ? "instant quote" : "즉시 견적"} ${wonFmt(r.krw)}`); sessionStorage.setItem("p3-prefill", JSON.stringify(pf)); } catch (e) {}
    const item = (() => { try { return JSON.parse(sessionStorage.getItem("p3-prefill") || "{}").item; } catch (e) { return ""; } })();
    Promise.race([handoff(), new Promise((res) => setTimeout(res, 4000))]).catch(() => null)
      .then((h) => { if (!formHere(item, h)) location.href = EN ? "/en/3d-printing/#quote" : "/3d-printing/#quote"; });
  }
  // 관리자 문의함에서 '3D 뷰어로 보기'로 열면 첨부 파일을 바로 불러온다 (로그인한 관리자만 받을 수 있는 주소)
  { const qs = new URLSearchParams(location.search), src = qs.get("src");
    if (src && /^\/api\/admin\/lead-file\?id=[\w-]{6,40}(&n=\d{1,2})?(&e=\d{1,2})?$/.test(src)) fetch(src, { credentials: "same-origin" }).then((r) => (r.ok ? r.blob() : Promise.reject(r.status)))
      .then((b) => load([new File([b], (qs.get("name") || "model.stl").replace(/[\\/]/g, "_"))]))
      .then(async () => { if (QBAD && parts.length) vm.badOn?.(); if (!QCHECK) return;
        if (qs.get("size") === "1") return parent.postMessage({ p3check: info ? { size: info.size.map((v) => Math.round(v * 10) / 10), vol: Math.round(info.vol) / 1000, unit: root.querySelector(".tl__unit") ? 1 : 0 } : { fail: 1 } }, location.origin); // 견적서 채우기: 크기(mm) · 부피(cm³)만
        let r = null; try { r = parts.length && vm.scan ? await vm.scan(() => true) : null; } catch (e) {} parent.postMessage({ p3check: r ? { ...r, unit: root.querySelector(".tl__unit") ? 1 : 0 } : { fail: 1 } }, location.origin); }) // 관리자 문의함의 '접수 파일 자동 검사'에 결과를 돌려준다
      .catch(() => QCHECK ? parent.postMessage({ p3check: { fail: 1 } }, location.origin) : say(EN ? "Could not open the attachment (log in to admin first)." : "첨부 파일을 열지 못했습니다(관리자 로그인이 필요합니다).", true)); }

  // 이웃한 삼각형끼리 면 방향을 맞춘다. 한 덩어리 안에서 적은 쪽을 뒤집고, 뒤집은 삼각형 번호를 돌려준다 (안팎 전체가 뒤집혔는지는 부피로 따로 본다)
  function unifyFaces(I) {
    const nT = I.length / 3; if (nT > 1e6) return []; const E = new Map(), K = (a, b) => (a < b ? a * 4294967296 + b : b * 4294967296 + a), done = new Uint8Array(nT), flip = new Uint8Array(nT), out = [];
    for (let t = 0; t < nT; t++) for (let j = 0; j < 3; j++) { const k = K(I[t * 3 + j], I[t * 3 + (j + 1) % 3]), l = E.get(k); if (l) l.push(t); else E.set(k, [t]); }
    const dir = (t, a, b) => { for (let j = 0; j < 3; j++) if (I[t * 3 + j] === a && I[t * 3 + (j + 1) % 3] === b) return 1; return 0; };
    for (let s = 0; s < nT; s++) { if (done[s]) continue; const q = [s]; done[s] = 1; let n = 0;
      for (let h = 0; h < q.length; h++) { const t = q[h]; if (flip[t]) n++;
        for (let j = 0; j < 3; j++) { const a = I[t * 3 + j], b = I[t * 3 + (j + 1) % 3], l = E.get(K(a, b)); if (l.length !== 2) continue; const u = l[0] === t ? l[1] : l[0]; if (done[u]) continue; done[u] = 1; flip[u] = flip[t] ^ dir(u, a, b); q.push(u); } }
      const less = n * 2 <= q.length ? 1 : 0; for (const t of q) if (flip[t] === less) { const x = I[t * 3 + 1]; I[t * 3 + 1] = I[t * 3 + 2]; I[t * 3 + 2] = x; out.push(t); } }
    return out;
  }
  // 구멍 고리를 새 점 없이 삼각형으로 채운다(귀 자르기). 오목한 구멍도 밖으로 넘치지 않는다. 안 되면 null
  function fillEars(loop, P, cnt, K) {
    if (loop.length > 600) return null; let nx = 0, ny = 0, nz = 0; const L = loop.length, g = (i, k) => P[loop[i] * 3 + k];
    for (let i = 0; i < L; i++) { const j = (i + 1) % L; nx += (g(i, 1) - g(j, 1)) * (g(i, 2) + g(j, 2)); ny += (g(i, 2) - g(j, 2)) * (g(i, 0) + g(j, 0)); nz += (g(i, 0) - g(j, 0)) * (g(i, 1) + g(j, 1)); }
    const m = Math.hypot(nx, ny, nz); if (!(m > 1e-12)) return null; nx /= m; ny /= m; nz /= m;
    const ax = Math.abs(nx) < .9 ? [1, 0, 0] : [0, 1, 0], u = [ny * ax[2] - nz * ax[1], nz * ax[0] - nx * ax[2], nx * ax[1] - ny * ax[0]], ul = Math.hypot(...u); u.forEach((_, i) => { u[i] /= ul; });
    const v = [ny * u[2] - nz * u[1], nz * u[0] - nx * u[2], nx * u[1] - ny * u[0]], Q = loop.map((q) => [P[q * 3] * u[0] + P[q * 3 + 1] * u[1] + P[q * 3 + 2] * u[2], P[q * 3] * v[0] + P[q * 3 + 1] * v[1] + P[q * 3 + 2] * v[2]]);
    const X = (a, b, c) => (Q[b][0] - Q[a][0]) * (Q[c][1] - Q[a][1]) - (Q[b][1] - Q[a][1]) * (Q[c][0] - Q[a][0]), r = loop.map((_, i) => i), out = [], eps = m * 1e-7;
    while (r.length > 3) { let best = -1, bq = -1;
      for (let i = 0; i < r.length; i++) { const a = r[(i + r.length - 1) % r.length], b = r[i], c = r[(i + 1) % r.length], s = X(a, b, c); if (s <= eps || cnt.has(K(loop[a], loop[c]))) continue;
        if (r.some((q) => q !== a && q !== b && q !== c && X(a, b, q) >= -eps && X(b, c, q) >= -eps && X(c, a, q) >= -eps)) continue;
        const d2 = (p, q) => (Q[p][0] - Q[q][0]) ** 2 + (Q[p][1] - Q[q][1]) ** 2, w = s / (d2(a, b) + d2(b, c) + d2(c, a)); if (w > bq) { bq = w; best = i; } }
      if (best < 0) return null; const a = r[(best + r.length - 1) % r.length], c = r[(best + 1) % r.length]; out.push(loop[a], loop[r[best]], loop[c]); r.splice(best, 1); }
    if (X(r[0], r[1], r[2]) <= 0) return null; out.push(loop[r[0]], loop[r[1]], loop[r[2]]); return out;
  }
  // ── 자동 수리: 망가진 삼각형 · 겹친 면 지우기, 뒤집힌 면 바로잡기, 구멍 메우기 ─────────────
  // 구멍은 가장자리 고리를 삼각형으로 채우고, 안 되면 가운데 점 하나로 부채꼴로 막는다. 아주 큰 구멍 · 얽힌 오류는 사람이 고쳐야 한다.
  function repairMesh(m) {
    const P = m.pos, I0 = m.idx, seen = new Set(), keep = [], from = []; // from: 남긴 삼각형이 원래 몇 번째였는지 (꼭짓점 색 · 그림 좌표를 옮기려고)
    let removed = 0;
    for (let t = 0; t < I0.length; t += 3) {
      const a = I0[t], b = I0[t + 1], c = I0[t + 2];
      if (a === b || b === c || a === c) { removed++; continue; }
      const ux = P[b * 3] - P[a * 3], uy = P[b * 3 + 1] - P[a * 3 + 1], uz = P[b * 3 + 2] - P[a * 3 + 2], vx = P[c * 3] - P[a * 3], vy = P[c * 3 + 1] - P[a * 3 + 1], vz = P[c * 3 + 2] - P[a * 3 + 2];
      if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 1e-12) { removed++; continue; }
      const k = [a, b, c].sort((x, y) => x - y).join(","); if (seen.has(k)) { removed++; continue; } seen.add(k);
      keep.push(a, b, c); from.push(t / 3);
    }
    let idx = keep, flipped = false; const turned = unifyFaces(idx); // 일부만 뒤집힌 면을 이웃과 같은 방향으로
    let vol = 0; for (let t = 0; t < idx.length; t += 3) { const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3; vol += P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c]); }
    if (vol < 0) { flipped = true; for (let t = 0; t < idx.length; t += 3) { const x = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = x; } }
    // 가장자리(한 삼각형만 쓰는 모서리) 찾기 → 반대 방향으로 이어 고리 만들기
    const cnt = new Map(), K = (a, b) => (a < b ? a * 4294967296 + b : b * 4294967296 + a);
    for (let t = 0; t < idx.length; t += 3) for (let j = 0; j < 3; j++) { const k = K(idx[t + j], idx[t + (j + 1) % 3]); cnt.set(k, (cnt.get(k) || 0) + 1); }
    const next = new Map();
    for (let t = 0; t < idx.length; t += 3) for (let j = 0; j < 3; j++) { const a = idx[t + j], b = idx[t + (j + 1) % 3]; if (cnt.get(K(a, b)) === 1) { let l = next.get(b); if (!l) next.set(b, (l = [])); l.push(a); } }
    const patch = idx.length, pos = Array.from(P); let filled = 0, skipped = 0;
    const fan = (loop) => { let cx = 0, cy = 0, cz = 0; for (const q of loop) { cx += P[q * 3]; cy += P[q * 3 + 1]; cz += P[q * 3 + 2]; }
      const ci = pos.length / 3, out = []; pos.push(cx / loop.length, cy / loop.length, cz / loop.length); for (let i = 0; i < loop.length; i++) out.push(ci, loop[i], loop[(i + 1) % loop.length]); return out; };
    for (const start of [...next.keys()]) {
      while ((next.get(start) || []).length) {
        const loop = [start], at = new Map([[start, 0]]), small = []; let v = start, ok = false; // 한 점을 두 번 지나는 고리(구멍 둘이 한 점에서 맞닿음)는 그 점에서 나눠 따로 막는다
        for (let n = 0; n < 2e5; n++) { const l = next.get(v); if (!l || !l.length) break; const w = l.pop(); if (w === start) { ok = true; break; }
          if (at.has(w)) { const i = at.get(w), cut = loop.splice(i + 1); cut.forEach((q) => at.delete(q)); small.push([w, ...cut]); } else { at.set(w, loop.length); loop.push(w); } v = w; }
        for (const L of small) if (L.length > 2) { idx.push(...(fillEars(L, P, cnt, K) || fan(L))); filled++; }
        if (!ok || loop.length < 3) { if (!ok) skipped++; continue; }
        const ears = fillEars(loop, P, cnt, K); if (ears) { idx.push(...ears); filled++; continue; }
        for (const q of fan(loop)) idx.push(q); filled++;
      }
    }
    const out = mesh(pos, idx), C0 = m.cc, T0 = m.tex && m.cuv ? m.cuv : null;
    if (C0 || T0) { // 꼭짓점 색 · 그림 좌표: 남긴 면은 원래 값(뒤집었으면 순서도), 메운 면은 같은 점의 원래 값을 빌린다
      const nT = idx.length / 3, C = C0 && new Uint8Array(nT * 9), T = T0 && new Float32Array(nT * 6), first = new Map(), tset = new Set(turned);
      for (let k = 0; k < I0.length; k++) if (!first.has(I0[k])) first.set(I0[k], k);
      const cp = (dst, src) => { if (C) for (let j = 0; j < 3; j++) C[dst * 3 + j] = C0[src * 3 + j]; if (T) for (let j = 0; j < 2; j++) T[dst * 2 + j] = T0[src * 2 + j]; };
      for (let t = 0; t < from.length; t++) for (let v = 0; v < 3; v++) cp(t * 3 + v, from[t] * 3 + (flipped !== tset.has(t) && v ? 3 - v : v));
      for (let t = from.length; t < nT; t++) for (let v = 0; v < 3; v++) { const k = first.get(idx[t * 3 + v]) ?? first.get(idx[t * 3 + 1]); if (k !== undefined) cp(t * 3 + v, k); }
      if (C) out.cc = C; if (T) out.cuv = T;
    }
    return { mesh: out, removed, flipped, turned: turned.length, filled, skipped, patch: [patch, idx.length] }; // patch = 새로 메운 삼각형이 있는 자리
  }
  function runRepair() {
    const on = chosen(); if (!on.length) return;
    const old = gl && xt.keep ? on.map((p) => ({ ...p, vao: null })) : null, cuts = new Map(on.map((p) => [p, 0])), before = info ? info.open : 0; let filled = 0, removed = 0, flipped = 0, skipped = 0, turned = 0;
    for (const p of on) { const r = repairMesh(p); cuts.set(p, r.patch); const nm = p.name; Object.assign(p, r.mesh); p.name = nm; p.st = null; filled += r.filled; removed += r.removed; flipped += r.flipped ? 1 : 0; turned += r.turned; skipped += r.skipped; }
    upload(); refresh(); if (old && filled) xt.keep(old, on.map((p) => [p, cuts.get(p)]));
    const after = info ? info.open : 0, ul = d.createElement("ul"); ul.className = "tl__ck";
    const li = (k, t, m) => { const x = d.createElement("li"), em = d.createElement("em"), b = d.createElement("b"), sp = d.createElement("span"); x.className = "is-" + k; em.textContent = k === "ok" ? (EN ? "Done" : "완료") : (EN ? "Check" : "확인"); b.textContent = t; sp.textContent = m; x.append(em, b, sp); ul.appendChild(x); };
    li("ok", EN ? "Holes filled" : "메운 구멍", EN ? `${filled} hole(s) closed` : `${filled}개`);
    li("ok", EN ? "Bad triangles removed" : "지운 망가진 · 겹친 삼각형", EN ? `${removed}` : `${removed}개`);
    if (flipped) li("ok", EN ? "Inverted faces" : "뒤집힌 면", EN ? `${flipped} part(s) turned the right way` : `부품 ${flipped}개를 바로잡음`);
    if (turned) li("ok", EN ? "Faces turned to match" : "방향이 어긋난 면", EN ? `${turned} face(s) turned to match their neighbours` : `${turned}개를 이웃과 같은 방향으로`);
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

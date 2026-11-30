// 엑셀(.xlsx) · CSV 를 브라우저 안에서 표(2차원 배열)로 푼다 — 외부 라이브러리 없음.
//
// .xlsx 는 XML 몇 장을 zip 으로 묶은 것이다. zip 을 풀고(압축 해제는 브라우저 내장 DecompressionStream,
// 없는 옛 브라우저는 아래 inflateRaw 가 대신) 시트 XML 에서 칸 값만 읽는다. 서식 · 수식 · 차트는 보지 않는다.
// 옛 엑셀 형식(.xls)은 열지 못한다 — 화면이 '.xlsx 나 CSV 로 다시 저장' 을 안내한다.
//
// 파일은 어디에도 보내지 않는다. 이 스크립트에는 네트워크 요청이 한 줄도 없다.
(function (root) {
  "use strict";

  // ---------- inflate (RFC 1951) — DecompressionStream 이 없는 브라우저용 ----------
  var LBASE = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  var LEXT = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  var DBASE = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  var DEXT = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  var CLORD = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];

  function huff(lengths, off, num) {
    var counts = new Uint16Array(16), offs = new Uint16Array(16), syms = new Uint16Array(num), i, sum = 0;
    for (i = 0; i < num; i++) counts[lengths[off + i]]++;
    counts[0] = 0;
    for (i = 0; i < 16; i++) { offs[i] = sum; sum += counts[i]; }
    for (i = 0; i < num; i++) if (lengths[off + i]) syms[offs[lengths[off + i]]++] = i;
    return { counts: counts, syms: syms };
  }
  var FIXED_L, FIXED_D;
  function fixed() {
    if (FIXED_L) return;
    var l = new Uint8Array(288), i;
    for (i = 0; i < 144; i++) l[i] = 8;
    for (; i < 256; i++) l[i] = 9;
    for (; i < 280; i++) l[i] = 7;
    for (; i < 288; i++) l[i] = 8;
    FIXED_L = huff(l, 0, 288);
    var d = new Uint8Array(30); for (i = 0; i < 30; i++) d[i] = 5;
    FIXED_D = huff(d, 0, 30);
  }

  function inflateRaw(src) {
    var pos = 0, bitbuf = 0, bitcnt = 0, out = new Uint8Array(Math.max(1024, src.length * 4)), op = 0;
    function grow(k) { if (op + k > out.length) { var nb = new Uint8Array(Math.max(out.length * 2, op + k)); nb.set(out.subarray(0, op)); out = nb; } }
    function bits(k) {
      while (bitcnt < k) { if (pos >= src.length) throw new Error("압축이 깨졌습니다"); bitbuf |= src[pos++] << bitcnt; bitcnt += 8; }
      var v = bitbuf & ((1 << k) - 1); bitbuf >>>= k; bitcnt -= k; return v;
    }
    function decode(t) {
      var code = 0, first = 0, index = 0, len, count;
      for (len = 1; len < 16; len++) {
        code |= bits(1);
        count = t.counts[len];
        if (code - count < first) return t.syms[index + (code - first)];
        index += count; first += count; first <<= 1; code <<= 1;
      }
      throw new Error("압축이 깨졌습니다");
    }
    var final, type;
    do {
      final = bits(1); type = bits(2);
      if (type === 0) {
        bitbuf = 0; bitcnt = 0;
        if (pos + 4 > src.length) throw new Error("압축이 깨졌습니다");
        var len = src[pos] | (src[pos + 1] << 8); pos += 4;
        if (pos + len > src.length) throw new Error("압축이 깨졌습니다");
        grow(len); out.set(src.subarray(pos, pos + len), op); op += len; pos += len;
        continue;
      }
      var lt, dt;
      if (type === 1) { fixed(); lt = FIXED_L; dt = FIXED_D; }
      else if (type === 2) {
        var hlit = bits(5) + 257, hdist = bits(5) + 1, hclen = bits(4) + 4, i;
        var cl = new Uint8Array(19);
        for (i = 0; i < hclen; i++) cl[CLORD[i]] = bits(3);
        var ct = huff(cl, 0, 19), lens = new Uint8Array(hlit + hdist);
        for (i = 0; i < hlit + hdist;) {
          var sym = decode(ct), rep, val;
          if (sym < 16) { lens[i++] = sym; continue; }
          if (sym === 16) { if (!i) throw new Error("압축이 깨졌습니다"); val = lens[i - 1]; rep = 3 + bits(2); }
          else if (sym === 17) { val = 0; rep = 3 + bits(3); }
          else { val = 0; rep = 11 + bits(7); }
          while (rep-- && i < hlit + hdist) lens[i++] = val;
        }
        lt = huff(lens, 0, hlit); dt = huff(lens, hlit, hdist);
      } else throw new Error("압축이 깨졌습니다");
      for (;;) {
        var s = decode(lt);
        if (s < 256) { grow(1); out[op++] = s; continue; }
        if (s === 256) break;
        s -= 257;
        if (s >= 29) throw new Error("압축이 깨졌습니다");
        var L = LBASE[s] + bits(LEXT[s]), ds = decode(dt);
        if (ds >= 30) throw new Error("압축이 깨졌습니다");
        var dist = DBASE[ds] + bits(DEXT[ds]);
        if (dist > op) throw new Error("압축이 깨졌습니다");
        grow(L);
        for (var k = 0; k < L; k++, op++) out[op] = out[op - dist];
      }
    } while (!final);
    return out.subarray(0, op);
  }

  function inflate(bytes) {
    if (typeof DecompressionStream === "function") {
      try {
        var ds = new DecompressionStream("deflate-raw");
        return new Response(new Blob([bytes]).stream().pipeThrough(ds)).arrayBuffer()
          .then(function (b) { return new Uint8Array(b); }, function () { return inflateRaw(bytes); });
      } catch (e) { /* deflate-raw 를 모르는 브라우저 — 아래로 */ }
    }
    return Promise.resolve().then(function () { return inflateRaw(bytes); });
  }

  // ---------- zip ----------
  function u16(b, i) { return b[i] | (b[i + 1] << 8); }
  function u32(b, i) { return (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0; }
  function unzip(b) {
    var eocd = -1;
    for (var i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (u32(b, i) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error("엑셀 파일 구조를 읽지 못했습니다");
    var count = u16(b, eocd + 10), p = u32(b, eocd + 16), files = {}, dec = new TextDecoder("utf-8");
    for (var n = 0; n < count; n++) {
      if (u32(b, p) !== 0x02014b50) throw new Error("엑셀 파일 구조를 읽지 못했습니다");
      var method = u16(b, p + 10), csize = u32(b, p + 20), nlen = u16(b, p + 28), elen = u16(b, p + 30), clen = u16(b, p + 32), lho = u32(b, p + 42);
      var name = dec.decode(b.subarray(p + 46, p + 46 + nlen));
      var start = lho + 30 + u16(b, lho + 26) + u16(b, lho + 28);
      files[name] = { method: method, data: b.subarray(start, start + csize) };
      p += 46 + nlen + elen + clen;
    }
    return files;
  }
  function readEntry(files, name) {
    var f = files[name];
    if (!f) return Promise.resolve(null);
    var dec = new TextDecoder("utf-8");
    if (f.method === 0) return Promise.resolve(dec.decode(f.data));
    if (f.method !== 8) return Promise.reject(new Error("지원하지 않는 압축 방식입니다"));
    return inflate(f.data).then(function (u) { return dec.decode(u); });
  }

  // ---------- XML 조각 읽기 ----------
  function unxml(s) {
    return String(s).replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/gi, function (m, e) {
      var l = e.toLowerCase();
      if (l === "lt") return "<"; if (l === "gt") return ">"; if (l === "amp") return "&"; if (l === "quot") return '"'; if (l === "apos") return "'";
      var cp = l.charAt(1) === "x" ? parseInt(l.slice(2), 16) : parseInt(l.slice(1), 10);
      return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    }).replace(/_x000[dD]_/g, "\r");
  }
  function attr(tag, name) { var m = new RegExp("\\s" + name + '="([^"]*)"').exec(tag); return m ? unxml(m[1]) : null; }
  function texts(xml) { // <t> 들을 이어 붙인다. 읽는 법 보조(rPh)는 뺀다
    var s = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, ""), out = "", re = /<t\b[^>]*>([\s\S]*?)<\/t>/g, m;
    while ((m = re.exec(s))) out += unxml(m[1]);
    return out;
  }
  function colIndex(ref) {
    var m = /^([A-Z]+)/.exec(ref || ""); if (!m) return -1;
    var n = 0; for (var i = 0; i < m[1].length; i++) n = n * 26 + (m[1].charCodeAt(i) - 64);
    return n - 1;
  }
  function parseSheet(xml, shared) {
    var rows = [], rre = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g, rm, next = 0;
    while ((rm = rre.exec(xml))) {
      var rAttr = attr(rm[1], "r"), ri = rAttr ? parseInt(rAttr, 10) - 1 : next;
      next = ri + 1;
      var row = [], cre = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g, cm, ci = 0;
      var inner = rm[2] || "";
      while ((cm = cre.exec(inner))) {
        var ref = attr(cm[1], "r"), idx = ref ? colIndex(ref) : ci;
        ci = idx + 1;
        var t = attr(cm[1], "t") || "n", body = cm[2] || "", vm = /<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body), v = vm ? unxml(vm[1]) : "";
        var val;
        if (t === "s") val = shared[parseInt(v, 10)] || "";
        else if (t === "inlineStr") val = texts(body);
        else if (t === "str" || t === "e") val = v;
        else if (t === "b") val = v === "1";
        else val = v === "" ? "" : (isFinite(Number(v)) ? Number(v) : v);
        while (row.length < idx) row.push("");
        row[idx] = val;
      }
      while (rows.length < ri) rows.push([]);
      rows[ri] = row;
    }
    return rows;
  }

  function readXlsx(bytes) {
    var files = unzip(bytes);
    return Promise.all([readEntry(files, "xl/workbook.xml"), readEntry(files, "xl/_rels/workbook.xml.rels"), readEntry(files, "xl/sharedStrings.xml")])
      .then(function (r) {
        var wb = r[0] || "", rels = r[1] || "", ss = r[2] || "";
        var shared = [], sre = /<si\b[^>]*>([\s\S]*?)<\/si>/g, m;
        while ((m = sre.exec(ss))) shared.push(texts(m[1]));
        var target = {}, relre = /<Relationship\b[^>]*>/g;
        while ((m = relre.exec(rels))) {
          var id = attr(m[0], "Id"), tg = attr(m[0], "Target") || "";
          tg = tg.charAt(0) === "/" ? tg.slice(1) : "xl/" + tg.replace(/^\.\//, "");
          if (id) target[id] = tg;
        }
        var sheets = [], shre = /<sheet\b[^>]*>/g;
        while ((m = shre.exec(wb))) sheets.push({ name: attr(m[0], "name") || "", path: target[attr(m[0], "r:id") || ""] || "" });
        if (!sheets.length) Object.keys(files).filter(function (k) { return /^xl\/worksheets\/sheet\d+\.xml$/.test(k); }).sort()
          .forEach(function (k) { sheets.push({ name: k.replace(/^.*\//, ""), path: k }); });
        return Promise.all(sheets.map(function (s) {
          return readEntry(files, s.path).then(function (x) { return { name: s.name, rows: x ? parseSheet(x, shared) : [] }; });
        }));
      });
  }

  // ---------- CSV ----------
  function parseCsv(text) {
    var rows = [], row = [], cell = "", q = false, i = 0, c, delim = ",";
    var firstLine = text.slice(0, text.indexOf("\n") >= 0 ? text.indexOf("\n") : text.length);
    if (firstLine.split("\t").length > firstLine.split(",").length) delim = "\t";
    for (; i < text.length; i++) {
      c = text.charAt(i);
      if (q) {
        if (c === '"') { if (text.charAt(i + 1) === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === delim) { row.push(cell); cell = ""; }
      else if (c === "\n" || c === "\r") {
        if (c === "\r" && text.charAt(i + 1) === "\n") i++;
        row.push(cell); rows.push(row); row = []; cell = "";
      } else cell += c;
    }
    if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
    return rows;
  }
  function decodeText(bytes) {
    var t;
    try { t = new TextDecoder("utf-8", { fatal: true }).decode(bytes); }
    catch (e) { t = new TextDecoder("euc-kr").decode(bytes); } // 네이버 CSV 는 EUC-KR 인 경우가 많다
    return t.replace(/^﻿/, "");
  }

  // 엑셀 날짜 숫자(1900 체계) → 'YYYY-MM-DD'
  function serialToDate(v) {
    var d = new Date(Math.round((v - 25569) * 86400000));
    return d.getUTCFullYear() + "-" + String(d.getUTCMonth() + 1).padStart(2, "0") + "-" + String(d.getUTCDate()).padStart(2, "0");
  }

  // bytes(Uint8Array) + 파일 이름 → Promise<[{name, rows}]>
  function read(bytes, fileName) {
    var b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    if (b[0] === 0xd0 && b[1] === 0xcf && b[2] === 0x11 && b[3] === 0xe0)
      return Promise.reject(new Error("옛 엑셀 형식(.xls)은 열 수 없습니다. 엑셀에서 '다른 이름으로 저장 → Excel 통합 문서(.xlsx)' 나 CSV 로 저장해 다시 올려 주세요."));
    if (b[0] === 0x50 && b[1] === 0x4b) return readXlsx(b);
    if (/\.xlsx$/i.test(fileName || "")) return Promise.reject(new Error("엑셀 파일이 깨졌거나 암호가 걸려 있습니다. 암호를 풀고 다시 저장해 주세요."));
    return Promise.resolve([{ name: "CSV", rows: parseCsv(decodeText(b)) }]);
  }

  root.AdsXlsx = { read: read, parseCsv: parseCsv, serialToDate: serialToDate, inflateRaw: inflateRaw, unzip: unzip };
})(typeof window !== "undefined" ? window : globalThis);

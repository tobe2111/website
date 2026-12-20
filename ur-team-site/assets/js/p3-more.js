// 유어팀 무료 3D 도구 (2026-12-08): 큰 모델 나눠 자르기 · 3D 파일 용량 줄이기 · 로고 3D 변환 · 끼워맞춤 공차 · QR코드 키링 · 출력 시간 계산
// 모두 브라우저 안에서만 처리한다. 모델 열기 · 화면 · 내려받기는 p3-tools.js(root.p3), 높이 지도 → 메시는 p3-gen.js(window.P3Terraced).
// 결과가 나오면 '이 결과물 그대로 무료 출력 견적 받기'(root.p3.quote) 카드를 보여 준다.
/* earcut 2.2.4 — Copyright (c) 2016, Mapbox — ISC License (https://github.com/mapbox/earcut) */
!function(e){"object"==typeof exports&&"undefined"!=typeof module?module.exports=e():"function"==typeof define&&define.amd?define([],e):("undefined"!=typeof window?window:"undefined"!=typeof global?global:"undefined"!=typeof self?self:this).earcut=e()}(function(){return function r(x,i,u){function f(n,e){if(!i[n]){if(!x[n]){var t="function"==typeof require&&require;if(!e&&t)return t(n,!0);if(o)return o(n,!0);throw(e=new Error("Cannot find module '"+n+"'")).code="MODULE_NOT_FOUND",e}t=i[n]={exports:{}},x[n][0].call(t.exports,function(e){return f(x[n][1][e]||e)},t,t.exports,r,x,i,u)}return i[n].exports}for(var o="function"==typeof require&&require,e=0;e<u.length;e++)f(u[e]);return f}({1:[function(e,n,t){"use strict";function r(e,n,t){t=t||2;var r,x,i,u,f,o=n&&n.length,v=o?n[0]*t:e.length,p=s(e,0,v,t,!0),y=[];if(p&&p.next!==p.prev){if(o&&(p=function(e,n,t,r){var x,i,u,f,o=[];for(x=0,i=n.length;x<i;x++)f=n[x]*r,u=x<i-1?n[x+1]*r:e.length,(f=s(e,f,u,r,!1))===f.next&&(f.steiner=!0),o.push(function(e){var n=e,t=e;for(;(n.x<t.x||n.x===t.x&&n.y<t.y)&&(t=n),n=n.next,n!==e;);return t}(f));for(o.sort(c),x=0;x<o.length;x++)t=function(e,n){var t=function(e,n){var t,r=n,x=e.x,i=e.y,u=-1/0;do{if(i<=r.y&&i>=r.next.y&&r.next.y!==r.y){var f=r.x+(i-r.y)*(r.next.x-r.x)/(r.next.y-r.y);if(f<=x&&u<f&&(u=f,t=r.x<r.next.x?r:r.next,f===x))return t}}while(r=r.next,r!==n);if(!t)return null;var o,v=t,p=t.x,y=t.y,a=1/0;r=t;for(;x>=r.x&&r.x>=p&&x!==r.x&&D(i<y?x:u,i,p,y,i<y?u:x,i,r.x,r.y)&&(o=Math.abs(i-r.y)/(x-r.x),_(r,e)&&(o<a||o===a&&(r.x>t.x||r.x===t.x&&function(e,n){return E(e.prev,e,n.prev)<0&&E(n.next,e,e.next)<0}(t,r)))&&(t=r,a=o)),r=r.next,r!==v;);return t}(e,n);if(!t)return n;n=j(t,e);return q(n,n.next),q(t,t.next)}(o[x],t);return t}(e,n,p,t)),e.length>80*t){for(var a=r=e[0],l=x=e[1],h=t;h<v;h+=t)(i=e[h])<a&&(a=i),(u=e[h+1])<l&&(l=u),r<i&&(r=i),x<u&&(x=u);f=0!==(f=Math.max(r-a,x-l))?32767/f:0}O(p,y,t,a,l,f,0)}return y}function s(e,n,t,r,x){var i,u;if(x===0<d(e,n,t,r))for(i=n;i<t;i+=r)u=f(i,e[i],e[i+1],u);else for(i=t-r;n<=i;i-=r)u=f(i,e[i],e[i+1],u);return u&&N(u,u.next)&&(C(u),u=u.next),u}function q(e,n){if(!e)return e;n=n||e;var t,r=e;do{if(t=!1,r.steiner||!N(r,r.next)&&0!==E(r.prev,r,r.next))r=r.next;else{if(C(r),(r=n=r.prev)===r.next)break;t=!0}}while(t||r!==n);return n}function O(e,n,t,r,x,i,u){if(e){if(!u&&i){for(var f=e,o=r,v=x,p=i,y=f;0===y.z&&(y.z=k(y.x,y.y,o,v,p)),y.prevZ=y.prev,y.nextZ=y.next,(y=y.next)!==f;);y.prevZ.nextZ=null,y.prevZ=null;var a,l,h,s,c,d,Z,g,w=y,M=1;do{for(l=w,c=w=null,d=0;l;){for(d++,h=l,a=Z=0;a<M&&(Z++,h=h.nextZ);a++);for(g=M;0<Z||0<g&&h;)0!==Z&&(0===g||!h||l.z<=h.z)?(l=(s=l).nextZ,Z--):(h=(s=h).nextZ,g--),c?c.nextZ=s:w=s,s.prevZ=c,c=s;l=h}}while(c.nextZ=null,M*=2,1<d)}for(var b,m,z=e;e.prev!==e.next;)if(b=e.prev,m=e.next,i?function(e,n,t,r){var x=e.prev,i=e,u=e.next;if(0<=E(x,i,u))return;var f=x.x,o=i.x,v=u.x,p=x.y,y=i.y,a=u.y,l=f<o?f<v?f:v:o<v?o:v,h=p<y?p<a?p:a:y<a?y:a,s=o<f?v<f?f:v:v<o?o:v,c=y<p?a<p?p:a:a<y?y:a,d=k(l,h,n,t,r),Z=k(s,c,n,t,r),g=e.prevZ,w=e.nextZ;for(;g&&g.z>=d&&w&&w.z<=Z;){if(g.x>=l&&g.x<=s&&g.y>=h&&g.y<=c&&g!==x&&g!==u&&D(f,p,o,y,v,a,g.x,g.y)&&0<=E(g.prev,g,g.next))return;if(g=g.prevZ,w.x>=l&&w.x<=s&&w.y>=h&&w.y<=c&&w!==x&&w!==u&&D(f,p,o,y,v,a,w.x,w.y)&&0<=E(w.prev,w,w.next))return;w=w.nextZ}for(;g&&g.z>=d;){if(g.x>=l&&g.x<=s&&g.y>=h&&g.y<=c&&g!==x&&g!==u&&D(f,p,o,y,v,a,g.x,g.y)&&0<=E(g.prev,g,g.next))return;g=g.prevZ}for(;w&&w.z<=Z;){if(w.x>=l&&w.x<=s&&w.y>=h&&w.y<=c&&w!==x&&w!==u&&D(f,p,o,y,v,a,w.x,w.y)&&0<=E(w.prev,w,w.next))return;w=w.nextZ}return 1}(e,r,x,i):function(e){var n=e.prev,t=e,e=e.next;if(0<=E(n,t,e))return;var r=n.x,x=t.x,i=e.x,u=n.y,f=t.y,o=e.y,v=r<x?r<i?r:i:x<i?x:i,p=u<f?u<o?u:o:f<o?f:o,y=x<r?i<r?r:i:i<x?x:i,a=f<u?o<u?u:o:o<f?f:o,l=e.next;for(;l!==n;){if(l.x>=v&&l.x<=y&&l.y>=p&&l.y<=a&&D(r,u,x,f,i,o,l.x,l.y)&&0<=E(l.prev,l,l.next))return;l=l.next}return 1}(e))n.push(b.i/t|0),n.push(e.i/t|0),n.push(m.i/t|0),C(e),e=m.next,z=m.next;else if((e=m)===z){u?1===u?O(e=function(e,n,t){var r=e;do{var x=r.prev,i=r.next.next}while(!N(x,i)&&U(x,r,r.next,i)&&_(x,i)&&_(i,x)&&(n.push(x.i/t|0),n.push(r.i/t|0),n.push(i.i/t|0),C(r),C(r.next),r=e=i),r=r.next,r!==e);return q(r)}(q(e),n,t),n,t,r,x,i,2):2===u&&function(e,n,t,r,x,i){var u=e;do{for(var f,o=u.next.next;o!==u.prev;){if(u.i!==o.i&&function(e,n){return e.next.i!==n.i&&e.prev.i!==n.i&&!function(e,n){var t=e;do{if(t.i!==e.i&&t.next.i!==e.i&&t.i!==n.i&&t.next.i!==n.i&&U(t,t.next,e,n))return 1}while(t=t.next,t!==e);return}(e,n)&&(_(e,n)&&_(n,e)&&function(e,n){var t=e,r=!1,x=(e.x+n.x)/2,i=(e.y+n.y)/2;for(;t.y>i!=t.next.y>i&&t.next.y!==t.y&&x<(t.next.x-t.x)*(i-t.y)/(t.next.y-t.y)+t.x&&(r=!r),t=t.next,t!==e;);return r}(e,n)&&(E(e.prev,e,n.prev)||E(e,n.prev,n))||N(e,n)&&0<E(e.prev,e,e.next)&&0<E(n.prev,n,n.next))}(u,o))return f=j(u,o),u=q(u,u.next),f=q(f,f.next),O(u,n,t,r,x,i,0),O(f,n,t,r,x,i,0);o=o.next}}while(u=u.next,u!==e)}(e,n,t,r,x,i):O(q(e),n,t,r,x,i,1);break}}}function c(e,n){return e.x-n.x}function k(e,n,t,r,x){return(e=1431655765&((e=858993459&((e=252645135&((e=16711935&((e=(e-t)*x|0)|e<<8))|e<<4))|e<<2))|e<<1))|(n=1431655765&((n=858993459&((n=252645135&((n=16711935&((n=(n-r)*x|0)|n<<8))|n<<4))|n<<2))|n<<1))<<1}function D(e,n,t,r,x,i,u,f){return(e-u)*(i-f)<=(x-u)*(n-f)&&(t-u)*(n-f)<=(e-u)*(r-f)&&(x-u)*(r-f)<=(t-u)*(i-f)}function E(e,n,t){return(n.y-e.y)*(t.x-n.x)-(n.x-e.x)*(t.y-n.y)}function N(e,n){return e.x===n.x&&e.y===n.y}function U(e,n,t,r){var x=v(E(e,n,t)),i=v(E(e,n,r)),u=v(E(t,r,e)),f=v(E(t,r,n));return x!==i&&u!==f||(0===x&&o(e,t,n)||(0===i&&o(e,r,n)||(0===u&&o(t,e,r)||!(0!==f||!o(t,n,r)))))}function o(e,n,t){return n.x<=Math.max(e.x,t.x)&&n.x>=Math.min(e.x,t.x)&&n.y<=Math.max(e.y,t.y)&&n.y>=Math.min(e.y,t.y)}function v(e){return 0<e?1:e<0?-1:0}function _(e,n){return E(e.prev,e,e.next)<0?0<=E(e,n,e.next)&&0<=E(e,e.prev,n):E(e,n,e.prev)<0||E(e,e.next,n)<0}function j(e,n){var t=new u(e.i,e.x,e.y),r=new u(n.i,n.x,n.y),x=e.next,i=n.prev;return(e.next=n).prev=e,(t.next=x).prev=t,(r.next=t).prev=r,(i.next=r).prev=i,r}function f(e,n,t,r){e=new u(e,n,t);return r?(e.next=r.next,(e.prev=r).next.prev=e,r.next=e):(e.prev=e).next=e,e}function C(e){e.next.prev=e.prev,e.prev.next=e.next,e.prevZ&&(e.prevZ.nextZ=e.nextZ),e.nextZ&&(e.nextZ.prevZ=e.prevZ)}function u(e,n,t){this.i=e,this.x=n,this.y=t,this.prev=null,this.next=null,this.z=0,this.prevZ=null,this.nextZ=null,this.steiner=!1}function d(e,n,t,r){for(var x=0,i=n,u=t-r;i<t;i+=r)x+=(e[u]-e[i])*(e[i+1]+e[u+1]),u=i;return x}n.exports=r,(n.exports.default=r).deviation=function(e,n,t,r){var x=n&&n.length,i=x?n[0]*t:e.length,u=Math.abs(d(e,0,i,t));if(x)for(var f=0,o=n.length;f<o;f++){var v=n[f]*t,p=f<o-1?n[f+1]*t:e.length;u-=Math.abs(d(e,v,p,t))}for(var y=0,f=0;f<r.length;f+=3){var a=r[f]*t,l=r[f+1]*t,h=r[f+2]*t;y+=Math.abs((e[a]-e[h])*(e[1+l]-e[1+a])-(e[a]-e[l])*(e[1+h]-e[1+a]))}return 0===u&&0===y?0:Math.abs((y-u)/u)},r.flatten=function(e){for(var n=e[0][0].length,t={vertices:[],holes:[],dimensions:n},r=0,x=0;x<e.length;x++){for(var i=0;i<e[x].length;i++)for(var u=0;u<n;u++)t.vertices.push(e[x][i][u]);0<x&&(r+=e[x-1].length,t.holes.push(r))}return t}},{}]},{},[1])(1)});

(() => {
  const d = document, root = d.querySelector("[data-p3tool]"), kind = root && root.dataset.more;
  const EN = d.documentElement.lang === "en", t2 = (ko, en) => (EN ? en : ko); // 영문 페이지(/en/…)는 영어 문구
  if (!root || !kind || !root.p3) return;
  const P = root.p3, form = root.querySelector("[data-more-form]"), $ = (q) => root.querySelector(q);
  const fmt = (n, k = 1) => (+n).toLocaleString(EN ? "en-US" : "ko-KR", { maximumFractionDigits: k });
  const say = (t, bad) => P.say(t, bad);
  const val = (n) => form.elements[n].value;
  const num = (n, lo, hi) => Math.min(hi, Math.max(lo, +val(n) || lo));
  const track = (ev) => { try { window.gtag && gtag("event", ev, { lead_page: location.pathname }); } catch (e) {} };

  // ── 결과 카드: 무엇이 만들어졌는지 + 출력 견적으로 ─────────────────────
  const res = $("[data-more-out]");
  function result(title, rows, note) {
    if (!res) return;
    res.hidden = false; res.textContent = "";
    const h = d.createElement("p"); h.className = "tl__res-h"; h.textContent = title; res.appendChild(h);
    if (rows && rows.length) {
      const dl = d.createElement("dl"); dl.className = "tl__info";
      for (const [a, b] of rows) { const r = d.createElement("div"), dt = d.createElement("dt"), dd = d.createElement("dd"); dt.textContent = a; dd.textContent = b; r.append(dt, dd); dl.appendChild(r); }
      res.appendChild(dl);
    }
    if (note) { const p = d.createElement("p"); p.className = "tl__res-n"; p.textContent = note; res.appendChild(p); }
    const box = d.createElement("div"); box.className = "tl__res-b";
    const go = d.createElement("button"); go.type = "button"; go.className = "btn btn--blue"; go.textContent = t2("이 결과물 그대로 무료 출력 견적 받기", "Get a free print quote for this result");
    go.addEventListener("click", () => { track("p3_more_quote"); P.quote(); });
    const dl = d.createElement("button"); dl.type = "button"; dl.className = "btn btn--ghost"; dl.textContent = t2("파일로 내려받기", "Download the file");
    dl.addEventListener("click", () => { const b = $("[data-go]"); if (b) { b.scrollIntoView({ behavior: "smooth", block: "center" }); b.focus(); } });
    box.append(go, dl); res.appendChild(box);
    const s = d.createElement("p"); s.className = "tl__res-s"; s.textContent = t2("견적 문의는 무료입니다. 만든 모델이 문의서에 자동으로 붙고, 출력 전에 파일을 먼저 검토해 알려 드립니다.", "Quotes are free. The model you made is attached to the quote form automatically, and we review the file before printing."); res.appendChild(s);
  }
  const hm = (s) => { const m = Math.round(s / 60), h = Math.floor(m / 60); if (EN) return h ? `${h} h${m % 60 ? ` ${m % 60} min` : ""}` : `${Math.max(1, m)} min`; return h ? `${h}시간${m % 60 ? ` ${m % 60}분` : ""}` : `${Math.max(1, m)}분`; };

  // ── 공용: 꼭짓점 합치기 (같은 자리 꼭짓점을 하나로 → 자르기 · 줄이기가 이음매를 알 수 있게) ──
  function weld(m) {
    const P3 = m.pos, I = m.idx, map = new Map(), pos = [], remap = new Uint32Array(P3.length / 3);
    for (let i = 0; i < P3.length / 3; i++) {
      const k = Math.round(P3[i * 3] * 1e4) + "," + Math.round(P3[i * 3 + 1] * 1e4) + "," + Math.round(P3[i * 3 + 2] * 1e4);
      let j = map.get(k); if (j === undefined) { j = pos.length / 3; map.set(k, j); pos.push(P3[i * 3], P3[i * 3 + 1], P3[i * 3 + 2]); } remap[i] = j;
    }
    const idx = []; for (let t = 0; t < I.length; t += 3) { const a = remap[I[t]], b = remap[I[t + 1]], c = remap[I[t + 2]]; if (a !== b && b !== c && a !== c) idx.push(a, b, c); }
    return { pos: new Float64Array(pos), idx: new Uint32Array(idx) };
  }
  const bbox = (pos) => { const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { const v = pos[i + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; } return { mn, mx, size: mx.map((v, k) => v - mn[k]) }; };
  // 조각을 만들면서 꼭짓점을 열쇠로 모은다
  const Piece = () => ({ pos: [], idx: [], map: new Map() });
  const pv = (pc, key, x, y, z) => { let i = pc.map.get(key); if (i === undefined) { i = pc.pos.length / 3; pc.map.set(key, i); pc.pos.push(x, y, z); } return i; };
  // 삼각형 추가: 원하는 바깥 방향(want)과 반대면 뒤집는다
  function triW(pc, a, b, c, want) {
    const p = pc.pos, ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2], vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * want[0] + ny * want[1] + nz * want[2] < 0) pc.idx.push(a, c, b); else pc.idx.push(a, b, c);
  }
  // 점이 다각형 안에 있는가 (짝홀 규칙)
  function inPoly(x, y, ring) { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; }
  const segDist = (x, y, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy, t = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / l)) : 0; return Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy); };
  const ringArea = (r) => { let s = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) s += (r[j][0] - r[i][0]) * (r[j][1] + r[i][1]); return s / 2; };
  // 다각형(구멍 포함)을 z0~z1 로 세운 닫힌 메시 (공차 시험 조각 · 핀)
  function extrude(outer, holes, z0, z1, into) {
    const pc = into || Piece(), rings = [outer, ...holes], flat = [], hi = [], base = pc.pos.length / 3;
    rings.forEach((r, k) => { if (k) hi.push(flat.length / 2); for (const [x, y] of r) flat.push(x, y); });
    const n = flat.length / 2; for (let i = 0; i < n; i++) pc.pos.push(flat[i * 2], flat[i * 2 + 1], z0); for (let i = 0; i < n; i++) pc.pos.push(flat[i * 2], flat[i * 2 + 1], z1);
    const tr = earcut(flat, hi);
    for (let t = 0; t < tr.length; t += 3) { triW(pc, base + n + tr[t], base + n + tr[t + 1], base + n + tr[t + 2], [0, 0, 1]); triW(pc, base + tr[t], base + tr[t + 1], base + tr[t + 2], [0, 0, -1]); }
    let off = 0;
    rings.forEach((r) => {
      const cx = r.reduce((s, p) => s + p[0], 0) / r.length, cy = r.reduce((s, p) => s + p[1], 0) / r.length, hole = r !== outer;
      for (let i = 0; i < r.length; i++) {
        const j = (i + 1) % r.length, a = base + off + i, b = base + off + j, a1 = a + n, b1 = b + n;
        const mx = (r[i][0] + r[j][0]) / 2, my = (r[i][1] + r[j][1]) / 2, ex = r[j][0] - r[i][0], ey = r[j][1] - r[i][1];
        let nx = ey, ny = -ex; if ((nx * (mx - cx) + ny * (my - cy) < 0) !== hole) { nx = -nx; ny = -ny; } // 바깥 테두리는 밖으로, 구멍은 구멍 가운데로
        triW(pc, a, b, b1, [nx, ny, 0]); triW(pc, a, b1, a1, [nx, ny, 0]);
      }
      off += r.length;
    });
    return pc;
  }
  const circle = (cx, cy, r, n = 64) => Array.from({ length: n }, (_, i) => [cx + r / Math.cos(Math.PI / n) * Math.cos((i / n) * 2 * Math.PI), cy + r / Math.cos(Math.PI / n) * Math.sin((i / n) * 2 * Math.PI)]); // 다각형 변의 가운데가 지름에 닿게(끼워맞춤 치수 정확)
  const done = (pc) => ({ pos: new Float32Array(pc.pos), idx: new Uint32Array(pc.idx) });
  const firstModel = () => { const on = P.chosen(); return on.length ? (on.length > 1 ? P.merge(on) : on[0]) : null; };

  // ══ 1. 큰 모델 나눠 자르기 ═══════════════════════════════════════
  // 평면으로 자르고 잘린 면을 메운다(earcut). 맞춤 핀 구멍을 양쪽에 같은 자리로 파고, 끼울 핀도 따로 만든다.
  function cutMesh(m, ax, c, pin) {
    const u = (ax + 1) % 3, v = (ax + 2) % 3, Pp = m.pos, I = m.idx, nV = Pp.length / 3;
    const dist = new Float64Array(nV); for (let i = 0; i < nV; i++) dist[i] = Pp[i * 3 + ax] - c;
    const lo = Piece(), hi = Piece(), seg = new Map(), xpt = new Map();
    const vk = (pc, i) => pv(pc, i, Pp[i * 3], Pp[i * 3 + 1], Pp[i * 3 + 2]);
    const ek = (a, b) => { const k = a < b ? a * nV + b : b * nV + a; if (!xpt.has(k)) { const t = dist[a] / (dist[a] - dist[b]), q = [0, 0, 0]; for (let j = 0; j < 3; j++) q[j] = Pp[a * 3 + j] + t * (Pp[b * 3 + j] - Pp[a * 3 + j]); q[ax] = c; xpt.set(k, q); } return -1 - k; };
    const xk = (pc, key) => { const q = xpt.get(-1 - key); return pv(pc, key, q[0], q[1], q[2]); };
    const put = (pc, keys) => { const ids = keys.map((k) => (k >= 0 ? vk(pc, k) : xk(pc, k))); pc.idx.push(ids[0], ids[1], ids[2]); };
    for (let t = 0; t < I.length; t += 3) {
      const tv = [I[t], I[t + 1], I[t + 2]], s = tv.map((i) => (dist[i] < 0 ? 0 : 1)), sum = s[0] + s[1] + s[2];
      if (sum === 0) { put(lo, tv); continue; } if (sum === 3) { put(hi, tv); continue; }
      const loneSide = sum === 1 ? 1 : 0, j = s.indexOf(loneSide), A = tv[j], B = tv[(j + 1) % 3], C = tv[(j + 2) % 3];
      const Pk = ek(A, B), Qk = ek(A, C), lone = loneSide ? hi : lo, other = loneSide ? lo : hi;
      put(lone, [A, Pk, Qk]); put(other, [Pk, B, C]); put(other, [Pk, C, Qk]);
      if (loneSide) seg.set(Qk, Pk); else seg.set(Pk, Qk); // 아래 조각의 잘린 테두리 방향
    }
    // 잘린 테두리를 고리로 잇는다
    const loops = []; let open = 0; const used = new Set();
    for (const s0 of seg.keys()) {
      if (used.has(s0)) continue; const loop = []; let k = s0, ok = false;
      for (let g = 0; g < 1e6; g++) { if (used.has(k)) { ok = k === s0; break; } used.add(k); loop.push(k); const nx = seg.get(k); if (nx === undefined) break; k = nx; }
      if (ok && loop.length >= 3) loops.push(loop); else open++;
    }
    const pins = [];
    if (loops.length) {
      const P2 = (k) => { const q = xpt.get(-1 - k); return [q[u], q[v]]; }, rings = loops.map((l) => l.map(P2));
      const depth = rings.map((r, i) => rings.reduce((n, o, j) => n + (j !== i && inPoly(r[0][0], r[0][1], o) ? 1 : 0), 0));
      const regions = rings.map((r, i) => ({ i, outer: r, holes: [] })).filter((g) => depth[g.i] % 2 === 0);
      rings.forEach((r, i) => { if (depth[i] % 2 === 1) { let best = null; for (const g of regions) if (depth[g.i] === depth[i] - 1 && inPoly(r[0][0], r[0][1], g.outer) && (!best || Math.abs(ringArea(g.outer)) < Math.abs(ringArea(best.outer)))) best = g; if (best) best.holes.push(i); } });
      let hk = -1e15;
      for (const g of regions) {
        const ringIdx = [g.i, ...g.holes], extra = [];
        if (pin) for (const p of pinSpots(g.outer, g.holes.map((h) => rings[h]), pin)) {
          const dLo = rayDepth(m, ax, u, v, c, p, -1), dHi = rayDepth(m, ax, u, v, c, p, 1), dep = Math.min(pin.depth, dLo - 1, dHi - 1);
          if (dep < 2.5) continue;
          const ring = circle(p[0], p[1], pin.d / 2 + pin.gap / 2, 24), keys = ring.map(() => hk--);
          extra.push({ ring, keys, dep, p }); pins.push({ p, dep });
        }
        const flat = [], hi2 = [], keyOf = [];
        ringIdx.forEach((ri, n) => { if (n) hi2.push(flat.length / 2); rings[ri].forEach((q, j) => { flat.push(q[0], q[1]); keyOf.push(loops[ri][j]); }); });
        for (const e of extra) { hi2.push(flat.length / 2); e.ring.forEach((q, j) => { flat.push(q[0], q[1]); keyOf.push(e.keys[j]); }); }
        const tr = earcut(flat, hi2), want = [0, 0, 0]; want[ax] = 1; const wantN = want.map((x) => -x);
        const at3 = (x2, y2, z) => { const q = [0, 0, 0]; q[u] = x2; q[v] = y2; q[ax] = z; return q; };
        const capV = (pc, n) => { const key = keyOf[n]; if (key > -1e14) return xk(pc, key); const q = at3(flat[n * 2], flat[n * 2 + 1], c); return pv(pc, key, q[0], q[1], q[2]); };
        for (let t = 0; t < tr.length; t += 3) { triW(lo, capV(lo, tr[t]), capV(lo, tr[t + 1]), capV(lo, tr[t + 2]), want); triW(hi, capV(hi, tr[t]), capV(hi, tr[t + 1]), capV(hi, tr[t + 2]), wantN); }
        // 핀 구멍: 벽 + 바닥 (양쪽 조각에)
        for (const e of extra) for (const [pc, dir] of [[lo, -1], [hi, 1]]) {
          const z = c + dir * e.dep, top = e.keys.map((k, j) => { const q = at3(e.ring[j][0], e.ring[j][1], c); return pv(pc, k, q[0], q[1], q[2]); });
          const bot = e.ring.map((r) => { const q = at3(r[0], r[1], z); return pv(pc, hk--, q[0], q[1], q[2]); });
          const cq = at3(e.p[0], e.p[1], z), ctr = pv(pc, hk--, cq[0], cq[1], cq[2]), floor = [0, 0, 0]; floor[ax] = -dir;
          for (let j = 0; j < top.length; j++) {
            const k = (j + 1) % top.length, w = at3(e.p[0] - (e.ring[j][0] + e.ring[k][0]) / 2, e.p[1] - (e.ring[j][1] + e.ring[k][1]) / 2, 0);
            triW(pc, top[j], top[k], bot[k], w); triW(pc, top[j], bot[k], bot[j], w); triW(pc, ctr, bot[j], bot[k], floor);
          }
        }
      }
    }
    return { lo: lo.idx.length ? lo : null, hi: hi.idx.length ? hi : null, open, pins };
  }
  // 잘린 면 안에서 핀 자리 고르기: 테두리에서 충분히 떨어진 곳, 넓으면 2개
  function pinSpots(outer, holes, pin) {
    let mnx = Infinity, mny = Infinity, mxx = -Infinity, mxy = -Infinity;
    for (const [x, y] of outer) { mnx = Math.min(mnx, x); mny = Math.min(mny, y); mxx = Math.max(mxx, x); mxy = Math.max(mxy, y); }
    const need = pin.d / 2 + 2.5, segs = [];
    for (const r of [outer, ...holes]) for (let i = 0; i < r.length; i++) segs.push([r[i], r[(i + 1) % r.length]]);
    if (Math.min(mxx - mnx, mxy - mny) < need * 2) return [];
    const st = Math.max((mxx - mnx) / 24, (mxy - mny) / 24, 0.5), cand = [];
    for (let x = mnx + st / 2; x < mxx; x += st) for (let y = mny + st / 2; y < mxy; y += st) {
      if (!inPoly(x, y, outer) || holes.some((h) => inPoly(x, y, h))) continue;
      let cl = Infinity; for (const [a, b] of segs) { cl = Math.min(cl, segDist(x, y, a, b)); if (cl < need) break; }
      if (cl >= need) cand.push([x, y, cl]);
    }
    if (!cand.length) return [];
    cand.sort((a, b) => b[2] - a[2]); const out = [cand[0]];
    let far = null, fd = pin.d * 4; for (const c of cand) { const dd = Math.hypot(c[0] - out[0][0], c[1] - out[0][1]); if (dd > fd) { fd = dd; far = c; } }
    if (far) { out.length = 0; let a = null, ad = 0; for (const c of cand) { const dd = Math.hypot(c[0] - far[0], c[1] - far[1]); if (dd > ad) { ad = dd; a = c; } } out.push(a, far); } // 두 핀은 서로 멀리 (돌아가지 않게)
    return out;
  }
  // 핀 자리에서 축 방향으로 재료가 얼마나 깊은지 (구멍이 반대편으로 뚫리지 않게)
  function rayDepth(m, ax, u, v, c, p, dir) {
    const Pp = m.pos, I = m.idx; let best = Infinity;
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, e = I[t + 2] * 3;
      const au = Pp[a + u] - p[0], av = Pp[a + v] - p[1], bu = Pp[b + u] - p[0], bv = Pp[b + v] - p[1], eu = Pp[e + u] - p[0], ev = Pp[e + v] - p[1];
      const w0 = bu * ev - bv * eu, w1 = eu * av - ev * au, w2 = au * bv - av * bu;
      if (!((w0 >= 0 && w1 >= 0 && w2 >= 0) || (w0 <= 0 && w1 <= 0 && w2 <= 0))) continue;
      const s = w0 + w1 + w2; if (!s) continue;
      const z = (w0 * Pp[a + ax] + w1 * Pp[b + ax] + w2 * Pp[e + ax]) / s, dz = (z - c) * dir;
      if (dz > 0.05 && dz < best) best = dz;
    }
    return best;
  }
  // 자르는 면이 꼭짓점에 거의 닿으면(0.02 mm 안) 겹친 점이 생겨 메우기가 빠진다 → 조금씩 비켜 본다
  function safeC(list, ax, c0) {
    for (let k = 0; k < 40; k++) {
      const c = c0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.037 + 1.234e-4; let ok = true;
      for (const it of list) { const Pp = it.m.pos; for (let i = ax; i < Pp.length; i += 3) if (Math.abs(Pp[i] - c) < 0.02) { ok = false; break; } if (!ok) break; }
      if (ok) return c;
    }
    return c0 + 1.234e-4;
  }
  const BEDS = { a1mini: [180, 180, 180], bambu: [256, 256, 256], h2d: [325, 320, 325], ender3: [220, 220, 250], k1: [220, 220, 250], prusa: [250, 210, 220], saturn: [218, 123, 250], mars: [153, 77, 165] };
  let src = null, srcName = "model";
  function split() {
    if (!src) return say(t2("먼저 나눌 3D 파일을 여세요.", "First open the 3D file you want to split."));
    const bed = val("bed") === "custom" ? [num("bx", 50, 1000), num("by", 50, 1000), num("bz", 50, 1000)] : BEDS[val("bed")];
    const marg = num("marg", 0, 30), gap = num("gap", 0, 100), want = +val("long") || 0, usePin = val("pin") !== "none";
    const pin = usePin ? { d: num("pind", 2, 10), gap: 0.3, depth: num("pindep", 3, 20) } : null;
    let m = { pos: Float64Array.from(src.pos), idx: src.idx };
    const b0 = bbox(m.pos), long = Math.max(...b0.size), k = want > 0 ? want / long : 1;
    if (k !== 1) for (let i = 0; i < m.pos.length; i++) m.pos[i] *= k;
    const b = bbox(m.pos), fit = bed.map((x) => Math.max(10, x - marg * 2));
    // 판이 가로 · 세로가 다르면 모델 긴 쪽을 판 긴 쪽에 맞춘다
    if ((b.size[0] > b.size[1]) !== (fit[0] > fit[1])) fit.splice(0, 2, fit[1], fit[0]);
    const n = b.size.map((s, a) => Math.max(1, Math.ceil(s / fit[a] - 1e-9)));
    const total = n[0] * n[1] * n[2];
    if (total > 64) return say(t2(`조각이 ${total}개나 됩니다(64개까지). 완성 크기를 줄이거나 더 큰 프린터를 골라 주세요. 큰 출력물은 유어팀에 맡기셔도 됩니다.`, `That makes ${total} pieces (the limit is 64). Make the finished size smaller or choose a bigger printer. You can also send large prints to UrTeam.`), true);
    say(t2("나누는 중…", "Splitting…"));
    setTimeout(() => {
      try {
        let list = [{ m, g: [0, 0, 0] }], open = 0; const pins = [];
        for (let ax = 0; ax < 3; ax++) for (let i = 1; i < n[ax]; i++) {
          const c = safeC(list, ax, b.mn[ax] + (b.size[ax] * i) / n[ax]), next = [];
          for (const it of list) {
            const bb = bbox(it.m.pos);
            if (bb.mx[ax] <= c || bb.mn[ax] >= c) { next.push(it); continue; }
            const r = cutMesh(it.m, ax, c, pin); open += r.open; pins.push(...r.pins.map((p) => ({ ...p, ax, c })));
            if (r.lo) next.push({ m: { pos: Float64Array.from(r.lo.pos), idx: Uint32Array.from(r.lo.idx) }, g: it.g.slice() });
            if (r.hi) { const g = it.g.slice(); g[ax] = i; next.push({ m: { pos: Float64Array.from(r.hi.pos), idx: Uint32Array.from(r.hi.idx) }, g }); }
          }
          list = next;
        }
        const label = (g) => (total > 1 ? t2("조각 ", "Piece ") + [0, 1, 2].filter((a) => n[a] > 1).map((a) => [t2("가로", "X"), t2("세로", "Y"), t2("높이", "Z")][a] + (g[a] + 1)).join(" · ") : t2("모델", "Model"));
        const out = list.map((it) => { const p = new Float32Array(it.m.pos.length); for (let i = 0; i < p.length; i++) p[i] = it.m.pos[i] + gap * it.g[i % 3]; return P.mk(label(it.g), p, it.m.idx); });
        // 끼울 핀: 모델 옆에 세워서 한 줄로
        const pinLen = (p) => Math.max(4, p.dep * 2 - 0.6);
        pins.forEach((p, i) => { const r = pin.d / 2 - 0.05, pc = extrude(circle(0, 0, r, 32), [], 0, pinLen(p)); const q = new Float32Array(pc.pos); for (let j = 0; j < q.length; j += 3) { q[j] += b.mx[0] + gap * (n[0] - 1) + 10 + i * (pin.d + 4); q[j + 1] += b.mn[1]; q[j + 2] += b.mn[2]; } out.push(P.mk(t2(`맞춤 핀 ${i + 1}`, `Alignment pin ${i + 1}`), q, pc.idx)); });
        P.put(out, `${srcName}_split`, total > 1 ? t2(`${total}조각으로 나눴습니다. 내려받기에서 '부품마다 따로'를 고르면 조각마다 파일이 됩니다.`, `Split into ${total} pieces. Choose 'One file per part' when downloading to get one file per piece.`) : t2("이 프린터에 한 번에 들어갑니다. 나눌 필요가 없습니다.", "It fits this printer in one go. No need to split."));
        const each = $("[data-each]"); if (each && out.length > 1) each.value = "each";
        const sz = b.size.map((s) => fmt(s, 0)).join(" × ");
        result(total > 1 ? t2(`${total}조각으로 나눴습니다`, `Split into ${total} pieces`) : t2("나눌 필요가 없습니다", "No need to split"), [
          [t2("완성 크기", "Finished size"), `${sz} mm`],
          [t2("프린터 출력 판", "Printer build plate"), `${bed.join(" × ")} mm`],
          [t2("나눈 수", "Pieces"), t2(`가로 ${n[0]} × 세로 ${n[1]} × 높이 ${n[2]} = ${total}조각`, `X ${n[0]} × Y ${n[1]} × Z ${n[2]} = ${total} piece${total > 1 ? "s" : ""}`)],
          [t2("맞춤 핀", "Alignment pins"), pin ? (pins.length ? t2(`${pins.length}개 (지름 ${fmt(pin.d)} mm, 구멍은 ${fmt(pin.d + pin.gap)} mm)`, `${pins.length} (${fmt(pin.d)} mm diameter, holes ${fmt(pin.d + pin.gap)} mm)`) : t2("넣을 자리가 좁아 넣지 않음", "Not added: not enough room")) : t2("넣지 않음", "None")],
          ...(open ? [[t2("확인 필요", "Check"), t2(`잘린 면 ${open}곳을 메우지 못했습니다 (모델에 구멍이 있음)`, `${open} cut faces could not be closed (the model has holes)`)]] : []),
        ], total > 1 ? t2("조각을 출력한 뒤 핀을 끼우고 순간접착제 · 에폭시로 붙이면 됩니다. 이음매 메우기 · 도색 같은 후가공은 따로 문의해 주세요. 큰 출력물을 한 번에 맡기시면 유어팀이 나누고 출력까지 합니다.", "Print the pieces, push in the pins and glue them with super glue or epoxy. Ask us separately about finishing such as filling seams or painting. If you send us the whole large print, UrTeam will split and print it for you.") : t2("그대로 출력하시면 됩니다.", "You can print it as it is."));
        if (open) say(t2(`잘린 면 ${open}곳은 모델에 구멍이 있어 메우지 못했습니다. 먼저 'STL 자동 수리'로 고친 뒤 나누면 깔끔합니다.`, `${open} cut faces could not be closed because the model has holes. Repair the model first, then split it for clean results.`), true);
        track("p3_split");
      } catch (e) { say(t2("나누지 못했습니다: ", "Could not split the model: ") + (e.message || e), true); }
    }, 30);
  }

  // ══ 2. 3D 파일 용량 줄이기 (삼각형 줄이기: 모양 오차가 가장 작은 모서리부터 접는다) ══════════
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
  function slim() {
    if (!src) return say(t2("먼저 용량을 줄일 3D 파일을 여세요.", "First open the 3D file you want to reduce."));
    const pct = num("pct", 1, 95) / 100, nT = src.idx.length / 3, target = Math.max(20, Math.round(nT * pct));
    say(t2("삼각형을 줄이는 중… 큰 파일은 몇십 초 걸릴 수 있습니다.", "Reducing triangles… Large files can take a few tens of seconds."));
    setTimeout(() => {
      try {
        const t0 = performance.now(), out = simplify(src, target), n2 = out.idx.length / 3, mb = (x) => (84 + x * 50) / 1048576;
        P.put([P.mk(srcName, out.pos, out.idx)], `${srcName}_${Math.round(pct * 100)}pct`, t2(`삼각형 ${fmt(nT, 0)}개 → ${fmt(n2, 0)}개로 줄였습니다 (${fmt((performance.now() - t0) / 1000, 1)}초).`, `Reduced from ${fmt(nT, 0)} to ${fmt(n2, 0)} triangles (${fmt((performance.now() - t0) / 1000, 1)} s).`));
        const i = P.info();
        result(t2(`용량을 ${fmt(100 - (n2 / nT) * 100, 0)}% 줄였습니다`, `File size reduced by ${fmt(100 - (n2 / nT) * 100, 0)}%`), [
          [t2("삼각형", "Triangles"), t2(`${fmt(nT, 0)}개 → ${fmt(n2, 0)}개`, `${fmt(nT, 0)} → ${fmt(n2, 0)}`)],
          [t2("STL 파일 크기", "STL file size"), `${fmt(mb(nT), 1)} MB → ${fmt(mb(n2), 1)} MB`],
          [t2("3MF로 받으면", "As 3MF"), t2(`보통 그 절반 이하`, `usually half that or less`)],
          [t2("모양 확인", "Shape check"), i && i.open ? t2(`열린 모서리 ${fmt(i.open, 0)}곳 (원본에도 있었는지 확인)`, `${fmt(i.open, 0)} open edges (check whether the original had them too)`) : t2("닫힌 형상 (출력 가능)", "Closed shape (printable)")],
        ], t2("줄인 뒤 화면에서 돌려 보며 글자 · 얇은 곳이 뭉개지지 않았는지 보세요. 지나치게 줄였다면 퍼센트를 올려 다시 누르면 됩니다(원본은 그대로 남아 있습니다).", "Rotate the reduced model and check that text and thin areas are still sharp. If it went too far, choose a higher percentage and press again (the original is kept)."));
        track("p3_slim");
      } catch (e) { say(t2("줄이지 못했습니다: ", "Could not reduce the model: ") + (e.message || e), true); }
    }, 30);
  }

  // ══ 3. 로고(SVG · PNG · JPG) → 3D 명판 · 도장 · 쿠키 틀 ═══════════════════
  let logo = null;
  function logo3d() {
    if (!logo) return say(t2("먼저 로고 그림(SVG · PNG · JPG)을 고르세요.", "First choose a logo image (SVG · PNG · JPG)."));
    const T = window.P3Terraced; if (!T) return;
    const shape = val("shape"), wmm = num("w", 15, 250), thr = num("thr", 5, 95) / 100, inv = form.elements.inv.checked;
    const base = num("base", 1, 20), raise = num("raise", 0.4, 10), pad = num("pad", 0, 30), cutH = num("cuth", 6, 40), wall = num("wall", 0.8, 4);
    const lw = logo.naturalWidth || logo.width || 512, lh = logo.naturalHeight || logo.height || 512;
    let c = 0.2; const lgW = Math.round(wmm / c), lgH = Math.max(2, Math.round(lgW * lh / lw));
    const margin = Math.ceil((shape === "cutter" ? wall + 4 : pad + 1) / c) + 2, W = lgW + margin * 2, H = lgH + margin * 2;
    if (W * H > 4e6) return say(t2("너무 큽니다. 가로 크기를 줄여 주세요.", "This is too large. Please reduce the width."), true);
    const cv = d.createElement("canvas"); cv.width = W; cv.height = H; const g = cv.getContext("2d", { willReadFrequently: true });
    if (shape === "stamp") { g.translate(W, 0); g.scale(-1, 1); } // 도장은 좌우를 뒤집어야 찍었을 때 바로 보인다
    g.drawImage(logo, margin, margin, lgW, lgH);
    const px = g.getImageData(0, 0, W, H).data;
    let clear = 0; for (let i = 3; i < px.length; i += 4) if (px[i] < 128) clear++;
    const byAlpha = clear > (lgW * lgH) * 0.05 + (W * H - lgW * lgH) * 0.9; // 배경이 투명한 그림이면 모양(불투명)만 본다
    const mask = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) { const a = px[i * 4 + 3]; if (a < 128) continue; const L = (0.2126 * px[i * 4] + 0.7152 * px[i * 4 + 1] + 0.0722 * px[i * 4 + 2]) / 255; let on = byAlpha ? true : L < thr; if (inv) on = !on; mask[i] = on ? 1 : 0; }
    if (inv && !byAlpha) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (x < margin || y < margin || x >= margin + lgW || y >= margin + lgH) mask[y * W + x] = 0;
    let cnt = 0, mnx = W, mny = H, mxx = 0, mxy = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (mask[y * W + x]) { cnt++; mnx = Math.min(mnx, x); mny = Math.min(mny, y); mxx = Math.max(mxx, x); mxy = Math.max(mxy, y); }
    if (cnt < 20) return say(t2("그림에서 로고 모양을 찾지 못했습니다. '밝기 기준'을 바꾸거나 '흑백 뒤집기'를 눌러 보세요.", "Could not find a logo shape in the image. Try changing the brightness threshold or tick Invert."), true);
    const h = new Float32Array(W * H);
    if (shape === "cutter") {
      // 바깥 윤곽(안쪽 빈 곳은 채운 모양)에서 벽 두께만큼 띠를 두르고, 아래에 손 받침 날개
      const out = new Uint8Array(W * H), st = []; for (let x = 0; x < W; x++) st.push(x, (H - 1) * W + x); for (let y = 0; y < H; y++) st.push(y * W, y * W + W - 1);
      while (st.length) { const i = st.pop(); if (out[i] || mask[i]) continue; out[i] = 1; const x = i % W, y = (i / W) | 0; if (x > 0) st.push(i - 1); if (x < W - 1) st.push(i + 1); if (y > 0) st.push(i - W); if (y < H - 1) st.push(i + W); }
      const dist = new Float32Array(W * H); for (let i = 0; i < W * H; i++) dist[i] = out[i] ? 1e9 : 0;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; let v = dist[i]; if (x) v = Math.min(v, dist[i - 1] + 1); if (y) v = Math.min(v, dist[i - W] + 1); if (x && y) v = Math.min(v, dist[i - W - 1] + 1.414); if (y && x < W - 1) v = Math.min(v, dist[i - W + 1] + 1.414); dist[i] = v; }
      for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) { const i = y * W + x; let v = dist[i]; if (x < W - 1) v = Math.min(v, dist[i + 1] + 1); if (y < H - 1) v = Math.min(v, dist[i + W] + 1); if (x < W - 1 && y < H - 1) v = Math.min(v, dist[i + W + 1] + 1.414); if (y < H - 1 && x) v = Math.min(v, dist[i + W - 1] + 1.414); dist[i] = v; }
      const wc = wall / c, fc = (wall + 3) / c;
      for (let i = 0; i < W * H; i++) { const dd = dist[i]; h[i] = dd > 0 && dd <= wc ? cutH : dd > wc && dd <= fc ? 1.6 : 0; }
    } else if (shape === "logo") {
      for (let i = 0; i < W * H; i++) h[i] = mask[i] ? raise : 0;
    } else {
      const P0 = Math.round(pad / c), x0 = mnx - P0, y0 = mny - P0, x1 = mxx + P0, y1 = mxy + P0, r = Math.min(4 / c, (x1 - x0) / 4, (y1 - y0) / 4);
      const bh = shape === "stamp" ? Math.max(base, 5) : base, top = +(bh + raise).toFixed(2);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (x < x0 || y < y0 || x > x1 || y > y1) continue;
        const cx = Math.min(Math.max(x, x0 + r), x1 - r), cy = Math.min(Math.max(y, y0 + r), y1 - r); if (Math.hypot(x - cx, y - cy) > r) continue; // 둥근 모서리
        h[y * W + x] = mask[y * W + x] ? top : bh;
      }
    }
    const mesh = T(h, W, H, c), names = { plate: t2("명판", "Name plate"), stamp: t2("도장", "Stamp"), cutter: t2("쿠키 틀", "Cookie cutter"), logo: t2("로고", "Logo") };
    P.put([P.mk(`${names[shape]} (${logoName})`, mesh.pos, mesh.idx)], `${logoName}_${shape}`, t2(`${names[shape]} 모델을 만들었습니다. 돌려 보고 내려받거나 바로 출력 견적을 받으세요.`, `${names[shape]} model created. Rotate it to check, then download it or get a print quote.`));
    const i = P.info(), s = i ? i.size.map((x) => fmt(x, 0)).join(" × ") : "";
    result(t2(`로고로 ${names[shape]}을(를) 만들었습니다`, `Your logo is now a 3D ${names[shape].toLowerCase()}`), [
      [t2("크기", "Size"), `${s} mm`],
      [t2("예상 무게", "Estimated weight"), i ? t2(`약 ${fmt(i.est, 1)} g (PLA, 일반 출력)`, `about ${fmt(i.est, 1)} g (PLA, standard print)`) : "-"],
      [t2("모양", "Shape"), shape === "cutter" ? t2(`벽 ${fmt(wall)} mm · 높이 ${fmt(cutH)} mm`, `wall ${fmt(wall)} mm · height ${fmt(cutH)} mm`) : shape === "stamp" ? t2("찍었을 때 바로 보이게 좌우를 뒤집음", "mirrored so the print reads correctly") : shape === "plate" ? t2(`판 ${fmt(base)} mm + 로고 ${fmt(raise)} mm`, `plate ${fmt(base)} mm + logo ${fmt(raise)} mm`) : t2(`로고 두께 ${fmt(raise)} mm`, `logo thickness ${fmt(raise)} mm`)],
    ], shape === "cutter" ? t2("쿠키 틀은 식품에 닿는 물건이니 PLA 로 뽑더라도 한두 번 쓰고 바꾸는 것을 권합니다. 가는 선이 많은 로고는 단순한 모양이 더 잘 찍힙니다.", "A cookie cutter touches food, so even in PLA we suggest replacing it after one or two uses. Simple shapes cut better than logos with many thin lines.") : shape === "stamp" ? t2("도장은 레진(SLA)으로 뽑으면 가는 선까지 또렷합니다. 고무 도장처럼 쓰려면 스탬프 잉크를 얇게 묻혀 주세요.", "Printed in resin (SLA), a stamp keeps even thin lines sharp. To use it like a rubber stamp, apply a thin layer of stamp ink.") : t2("판과 로고 색을 다르게 하는 2색 출력도 문의해 주세요.", "Ask us about two-color printing with a different color for the plate and the logo."));
    track("p3_logo");
  }
  let logoName = "logo";

  // ══ 4. 끼워맞춤 공차 계산기 + 시험 조각 ═══════════════════════════════
  // 지름 차이(구멍 − 축), mm. 업계에서 흔히 쓰는 출발점 값 — 장비 · 재료마다 다르니 시험 조각으로 맞춘다
  const FIT = {
    fdm: { press: [0.05, 0.15], slide: [0.2, 0.3], turn: [0.3, 0.5], loose: [0.5, 0.8], name: t2("FDM (필라멘트)", "FDM (filament)"), step: 0.1 },
    sla: { press: [0.0, 0.05], slide: [0.1, 0.15], turn: [0.15, 0.25], loose: [0.3, 0.5], name: t2("SLA (레진)", "SLA (resin)"), step: 0.05 },
    sls: { press: [0.05, 0.1], slide: [0.2, 0.3], turn: [0.3, 0.45], loose: [0.5, 0.7], name: t2("SLS · MJF (나일론)", "SLS · MJF (nylon)"), step: 0.1 },
  };
  const FITN = { press: t2("꽉 끼움 (압입)", "Press fit (tight)"), slide: t2("미끄럼 (빼고 끼우기)", "Slide fit (removable)"), turn: t2("돌아감 (회전 축)", "Running fit (rotating shaft)"), loose: t2("헐거움 (쉽게 빠짐)", "Loose fit (comes out easily)") };
  function fitCalc(make) {
    const pr = FIT[val("proc")], kind2 = val("fit"), D = num("dia", 1, 200), [a, b] = pr[kind2], cl = (a + b) / 2 + (pr === FIT.fdm ? Math.min(0.1, D * 0.004) : 0);
    const holeD = D + cl, out = $("[data-fit-out]");
    out.innerHTML = "";
    const rows = [
      [t2("축(핀) 지름", "Shaft (pin) diameter"), t2(`${fmt(D, 2)} mm (그대로)`, `${fmt(D, 2)} mm (unchanged)`)],
      [t2("구멍 지름으로 모델링", "Model the hole at"), `${fmt(holeD, 2)} mm`],
      [t2("지름 차이 (틈)", "Diameter difference (clearance)"), t2(`${fmt(cl, 2)} mm (한쪽 ${fmt(cl / 2, 3)} mm)`, `${fmt(cl, 2)} mm (${fmt(cl / 2, 3)} mm per side)`)],
      [t2("권장 범위", "Recommended range"), `${fmt(D + a, 2)} ~ ${fmt(D + b + (pr === FIT.fdm ? Math.min(0.1, D * 0.004) : 0), 2)} mm`],
    ];
    const dl = d.createElement("dl"); dl.className = "tl__info";
    for (const [x, y] of rows) { const r = d.createElement("div"), dt = d.createElement("dt"), dd = d.createElement("dd"); dt.textContent = x; dd.textContent = y; r.append(dt, dd); dl.appendChild(r); }
    const p = d.createElement("p"); p.className = "tl__small"; p.textContent = t2(`${pr.name} · ${FITN[kind2]} 기준의 출발점 값입니다. 장비 · 재료 · 노즐 상태마다 달라지니, 아래 '시험 조각 만들기'로 한 번 뽑아 가장 맞는 구멍을 고르면 정확합니다.`, `A starting value for ${pr.name} · ${FITN[kind2]}. It varies with the printer, material and nozzle, so print the test piece below once and pick the hole that fits best.`);
    out.append(dl, p);
    if (!make) return;
    // 시험 조각: 구멍 지름을 단계별로 키운 판 + 기준 지름 핀. 왼쪽 위 모서리를 잘라 가장 작은 구멍 쪽을 표시
    const steps = [], st = pr.step; for (let k = -1; k <= 6; k++) steps.push(+(D + a + k * st).toFixed(3));
    const hs = steps.filter((x) => x > D - 0.05).slice(0, 7), gapX = Math.max(D * 0.6, 4), cw = D + gapX, Wd = cw * hs.length + gapX, Hd = D + gapX * 2, ch = Math.min(4, gapX);
    const outer = [[ch, 0], [Wd, 0], [Wd, Hd], [0, Hd], [0, ch]].map(([x, y]) => [x, Hd - y]).reverse();
    const holes = hs.map((hd, i) => circle(gapX + D / 2 + i * cw, Hd / 2, hd / 2, 72).reverse());
    const plate = done(extrude(outer, holes, 0, Math.max(3, Math.min(8, D * 0.6))));
    const pinH = Math.max(6, D * 1.2), pin = extrude(circle(0, 0, D / 2, 72), [], 0, pinH), pp = new Float32Array(pin.pos);
    for (let j = 0; j < pp.length; j += 3) { pp[j] += Wd / 2; pp[j + 1] += -D / 2 - 6; }
    P.put([P.mk(t2(`공차 시험판 (${hs.map((x) => fmt(x, 2)).join(" / ")} mm)`, `Tolerance test plate (${hs.map((x) => fmt(x, 2)).join(" / ")} mm)`), plate.pos, plate.idx), P.mk(t2(`기준 핀 ${fmt(D, 2)} mm`, `Reference pin ${fmt(D, 2)} mm`), pp, pin.idx)], `fit-test_${D}mm`, t2("시험 조각을 만들었습니다. 잘린 모서리 쪽부터 구멍이 커집니다.", "Test piece created. The holes get bigger starting from the cut corner."));
    result(t2("공차 시험 조각을 만들었습니다", "Tolerance test piece created"), [
      [t2("구멍 지름 (왼쪽부터)", "Hole diameters (from the left)"), hs.map((x) => fmt(x, 2)).join(", ") + " mm"],
      [t2("기준 핀", "Reference pin"), t2(`지름 ${fmt(D, 2)} mm · 높이 ${fmt(pinH, 1)} mm`, `${fmt(D, 2)} mm diameter · ${fmt(pinH, 1)} mm tall`)],
      [t2("방식", "Process"), `${pr.name} · ${FITN[kind2]}`],
    ], t2("핀을 구멍마다 끼워 보고, 원하는 느낌(꽉 · 부드럽게 · 헐겁게)이 나는 구멍 지름을 실제 모델에 쓰세요. 잘린 모서리 바로 옆이 가장 작은 구멍입니다.", "Try the pin in each hole and use the hole diameter that gives the feel you want (tight, smooth or loose) in your real model. The smallest hole is right next to the cut corner."));
    track("p3_fit");
  }

  // ══ 5. QR코드 키링 (QR 만들기는 표준 그대로 직접 구현: 바이트 모드 · 오류 정정 M) ═════════════
  const ECC = { L: [7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22], M: [10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24], Q: [13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30], H: [17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24] };
  const BLK = { L: [1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6], M: [1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10], Q: [1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12], H: [1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18] };
  const FB = { L: 1, M: 0, Q: 3, H: 2 };
  function qr(text, ecl = "M") {
    const bytes = [...new TextEncoder().encode(text)];
    const raw = (v) => { let r = (16 * v + 128) * v + 64; if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; } return r; };
    const cap = (v) => Math.floor(raw(v) / 8) - ECC[ecl][v - 1] * BLK[ecl][v - 1];
    let ver = 1; for (; ver <= 15; ver++) if (4 + (ver < 10 ? 8 : 16) + bytes.length * 8 <= cap(ver) * 8) break;
    if (ver > 15) throw new Error(t2("글자가 너무 깁니다. 주소를 짧게 줄여 주세요.", "The text is too long. Please use a shorter link."));
    const bits = [], add = (v, n) => { for (let i = n - 1; i >= 0; i--) bits.push((v >>> i) & 1); };
    add(4, 4); add(bytes.length, ver < 10 ? 8 : 16); bytes.forEach((b) => add(b, 8));
    const cw = cap(ver); add(0, Math.min(4, cw * 8 - bits.length)); while (bits.length % 8) bits.push(0);
    for (let p = 0xec; bits.length < cw * 8; p ^= 0xec ^ 0x11) add(p, 8);
    const data = []; for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((s, b) => (s << 1) | b, 0));
    // 리드-솔로몬 오류 정정
    const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z & 255; };
    const nb = BLK[ecl][ver - 1], ecLen = ECC[ecl][ver - 1], rawCw = Math.floor(raw(ver) / 8), nShort = nb - (rawCw % nb), shortLen = Math.floor(rawCw / nb);
    const div = new Array(ecLen).fill(0); div[ecLen - 1] = 1; let rt = 1;
    for (let i = 0; i < ecLen; i++) { for (let j = 0; j < ecLen; j++) { div[j] = mul(div[j], rt); if (j + 1 < ecLen) div[j] ^= div[j + 1]; } rt = mul(rt, 2); }
    const blocks = []; let k = 0;
    for (let i = 0; i < nb; i++) {
      const dat = data.slice(k, k + shortLen - ecLen + (i < nShort ? 0 : 1)); k += dat.length;
      const r = new Array(ecLen).fill(0); for (const b of dat) { const f = b ^ r.shift(); r.push(0); div.forEach((c, j) => { r[j] ^= mul(c, f); }); }
      if (i < nShort) dat.push(0); blocks.push(dat.concat(r));
    }
    const all = []; for (let i = 0; i < blocks[0].length; i++) blocks.forEach((b, j) => { if (i !== shortLen - ecLen || j >= nShort) all.push(b[i]); });
    // 그리기
    const N = ver * 4 + 17, M = Array.from({ length: N }, () => new Array(N).fill(0)), F = Array.from({ length: N }, () => new Array(N).fill(false));
    const set = (x, y, on) => { M[y][x] = on ? 1 : 0; F[y][x] = true; };
    for (let i = 0; i < N; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
    const finder = (x, y) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const xx = x + dx, yy = y + dy, dd = Math.max(Math.abs(dx), Math.abs(dy)); if (xx >= 0 && xx < N && yy >= 0 && yy < N) set(xx, yy, dd !== 2 && dd !== 4); } };
    finder(3, 3); finder(N - 4, 3); finder(3, N - 4);
    if (ver > 1) { const n = Math.floor(ver / 7) + 2, step = Math.ceil((ver * 4 + 4) / (n * 2 - 2)) * 2, ps = [6]; for (let p = N - 7; ps.length < n; p -= step) ps.splice(1, 0, p);
      ps.forEach((x, i) => ps.forEach((y, j) => { if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) return; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); })); }
    const fmtBits = (mask) => { const dt = (FB[ecl] << 3) | mask; let r = dt; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537); const b = ((dt << 10) | r) ^ 0x5412;
      for (let i = 0; i <= 5; i++) set(8, i, (b >>> i) & 1); set(8, 7, (b >>> 6) & 1); set(8, 8, (b >>> 7) & 1); set(7, 8, (b >>> 8) & 1); for (let i = 9; i < 15; i++) set(14 - i, 8, (b >>> i) & 1);
      for (let i = 0; i < 8; i++) set(N - 1 - i, 8, (b >>> i) & 1); for (let i = 8; i < 15; i++) set(8, N - 15 + i, (b >>> i) & 1); set(8, N - 8, 1); };
    fmtBits(0);
    if (ver >= 7) { let r = ver; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25); const b = (ver << 12) | r; for (let i = 0; i < 18; i++) { const on = (b >>> i) & 1, a = N - 11 + (i % 3), c2 = Math.floor(i / 3); set(a, c2, on); set(c2, a, on); } }
    let bi = 0;
    for (let right = N - 1; right >= 1; right -= 2) { if (right === 6) right = 5;
      for (let vert = 0; vert < N; vert++) for (let j = 0; j < 2; j++) { const x = right - j, up = ((right + 1) & 2) === 0, y = up ? N - 1 - vert : vert; if (!F[y][x] && bi < all.length * 8) { M[y][x] = (all[bi >>> 3] >>> (7 - (bi & 7))) & 1; bi++; } } }
    const MASKS = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0];
    const apply = (m) => { for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!F[y][x] && MASKS[m](x, y)) M[y][x] ^= 1; };
    const penalty = () => { let p = 0, dark = 0;
      for (let y = 0; y < N; y++) for (const dir of [0, 1]) { let run = 1; for (let i = 1; i < N; i++) { const a = dir ? M[i][y] : M[y][i], b = dir ? M[i - 1][y] : M[y][i - 1]; if (a === b) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1; } }
      for (let y = 0; y < N - 1; y++) for (let x = 0; x < N - 1; x++) { const c = M[y][x]; if (c === M[y][x + 1] && c === M[y + 1][x] && c === M[y + 1][x + 1]) p += 3; }
      for (const r of M) for (const c of r) dark += c; return p + Math.floor(Math.abs(dark * 20 - N * N * 10) / (N * N)) * 10; };
    let bestM = 0, bestP = Infinity;
    for (let m = 0; m < 8; m++) { apply(m); fmtBits(m); const p = penalty(); if (p < bestP) { bestP = p; bestM = m; } apply(m); }
    apply(bestM); fmtBits(bestM);
    return M;
  }
  window.P3QR = qr; // 확인용
  function qrKey() {
    const T = window.P3Terraced; if (!T) return;
    const text = val("text").trim(); if (!text) return say(t2("QR에 담을 주소나 글자를 넣으세요.", "Enter the link or text for the QR code."));
    let M; try { M = qr(text); } catch (e) { return say(e.message, true); }
    const N = M.length, size = num("size", 20, 120), base = num("base", 1.2, 6), raise = num("raise", 0.4, 3), shape = val("shape"), label = val("label").trim().slice(0, 20);
    const quiet = 2, mod = size / (N + quiet * 2), sub = Math.max(2, Math.ceil(mod / 0.2)), c = mod / sub;
    const S = (N + quiet * 2) * sub, ring = shape === "key" ? Math.round(7 / c) : 0, lab = label ? Math.round(Math.max(6, size * 0.16) / c) : 0;
    const W = S + 4, H = S + ring + lab + 4, h = new Float32Array(W * H), cv = d.createElement("canvas"); cv.width = W; cv.height = H;
    const g = cv.getContext("2d", { willReadFrequently: true }), r = Math.round(3 / c);
    g.fillStyle = "#000"; g.beginPath(); g.roundRect(2, 2 + ring, S, S + lab, r); g.fill();
    if (ring) { g.beginPath(); g.roundRect(2 + S / 2 - ring, 2, ring * 2, ring + r * 2, ring); g.fill(); g.globalCompositeOperation = "destination-out"; g.beginPath(); g.arc(2 + S / 2, 2 + ring * 0.85, ring * 0.45, 0, Math.PI * 2); g.fill(); g.globalCompositeOperation = "source-over"; }
    const plate = g.getImageData(0, 0, W, H).data; let tx = null;
    if (lab) { g.clearRect(0, 0, W, H); g.font = `800 ${lab * 0.62}px Pretendard, "Noto Sans KR", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(label, 2 + S / 2, 2 + ring + S + lab * 0.42, S * 0.9); tx = g.getImageData(0, 0, W, H).data; }
    const top = +(base + raise).toFixed(2);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x; if (plate[i * 4 + 3] < 128) continue; h[i] = base;
      const qx = Math.floor((x - 2) / sub) - quiet, qy = Math.floor((y - 2 - ring) / sub) - quiet;
      if (qx >= 0 && qy >= 0 && qx < N && qy < N && M[qy][qx]) h[i] = top;
      if (tx && tx[i * 4 + 3] > 127) h[i] = top;
    }
    const mesh = T(h, W, H, c);
    P.put([P.mk(t2("QR 키링", "QR keychain"), mesh.pos, mesh.idx)], "qr-keyring", t2("QR 키링을 만들었습니다. 휴대폰 카메라로 화면의 QR이 읽히는지 먼저 확인해 보세요.", "QR keychain created. Check first that your phone camera can read the QR code on screen."));
    const i = P.info();
    result(t2("QR코드 키링을 만들었습니다", "QR code keychain created"), [
      [t2("담은 내용", "Content"), text.length > 40 ? text.slice(0, 40) + "…" : text],
      [t2("크기", "Size"), i ? `${i.size.map((x) => fmt(x, 0)).join(" × ")} mm` : "-"],
      [t2("QR 칸 수 · 칸 크기", "QR modules · module size"), t2(`${N} × ${N}칸 · ${fmt(mod, 2)} mm`, `${N} × ${N} · ${fmt(mod, 2)} mm`)],
      [t2("예상 무게", "Estimated weight"), i ? t2(`약 ${fmt(i.est, 1)} g (PLA)`, `about ${fmt(i.est, 1)} g (PLA)`) : "-"],
    ], mod < 0.8 ? t2("칸이 0.8 mm 보다 작아 출력하면 잘 안 읽힐 수 있습니다. 주소를 짧게(단축 주소) 하거나 크기를 키우세요.", "The modules are smaller than 0.8 mm, so the printed code may not scan well. Use a shorter link (a URL shortener) or make it bigger.") : t2("QR 칸과 판의 색을 다르게(예: 흰 판 + 검은 QR) 2색으로 뽑아야 카메라가 잘 읽습니다. 유어팀은 2색 출력이 됩니다.", "Print the QR code and the plate in two different colors (for example a white plate and a black code) so cameras can read it. UrTeam can print in two colors."));
    track("p3_qr");
  }

  // ══ 6. 3D프린팅 출력 시간 계산 ═══════════════════════════════════
  const PR = {
    slow: { name: t2("일반 FDM 프린터 (엔더 · 프루사 등)", "Standard FDM printer (Ender, Prusa, etc.)"), flow: 5, layer: 4 },
    fast: { name: t2("고속 FDM 프린터 (뱀부랩 · 크리얼리티 K1 등)", "High-speed FDM printer (Bambu Lab, Creality K1, etc.)"), flow: 13, layer: 2 },
  };
  function ptime() {
    const i = P.info(); if (!i) return say(t2("먼저 출력 시간을 알고 싶은 3D 파일을 여세요.", "First open the 3D file you want to time."));
    const lh = num("lh", 0.08, 0.4), fill = num("fill", 0, 100) / 100, walls = num("walls", 1, 8), qty = Math.round(num("qty", 1, 1000)), z = i.size[2];
    const shell = Math.min(i.vol, i.area * walls * 0.42), mat = shell + (i.vol - shell) * fill, layers = Math.ceil(z / lh), rows = [];
    for (const k of ["fast", "slow"]) {
      const p = PR[k], s = ((mat / p.flow) * (0.2 / lh) ** 0.15 * 1.15 + layers * p.layer) * qty; // 층이 얇을수록 조금 느려진다
      rows.push([p.name, `${hm(s * 0.85)} ~ ${hm(s * 1.3)}`]);
    }
    const slaL = Math.ceil(z / 0.05), sla = slaL * 7.5;
    rows.push([t2("SLA 레진 프린터 (0.05 mm 층)", "SLA resin printer (0.05 mm layers)"), t2(`${hm(sla * 0.85)} ~ ${hm(sla * 1.2)}${qty > 1 ? " (판에 다 들어가면 개수와 거의 무관)" : ""}`, `${hm(sla * 0.85)} ~ ${hm(sla * 1.2)}${qty > 1 ? " (barely depends on quantity if all fit on the plate)" : ""}`)]);
    result(t2(`출력 시간은 대략 ${rows[0][1]} (고속 FDM 기준)`, `Print time is roughly ${rows[0][1]} (high-speed FDM)`), [
      [t2("모델 높이", "Model height"), t2(`${fmt(z, 1)} mm · ${fmt(layers, 0)}층 (${fmt(lh, 2)} mm 층)`, `${fmt(z, 1)} mm · ${fmt(layers, 0)} layers (${fmt(lh, 2)} mm)`)],
      [t2("실제로 쓰이는 재료", "Material actually used"), t2(`약 ${fmt(mat / 1000, 1)} cm³ · ${fmt((mat / 1000) * 1.24, 0)} g (PLA)${qty > 1 ? ` × ${qty}개` : ""}`, `about ${fmt(mat / 1000, 1)} cm³ · ${fmt((mat / 1000) * 1.24, 0)} g (PLA)${qty > 1 ? ` × ${qty}` : ""}`)],
      [t2("설정", "Settings"), t2(`채움 ${fmt(fill * 100, 0)}% · 외벽 ${walls}줄${qty > 1 ? ` · ${qty}개` : ""}`, `infill ${fmt(fill * 100, 0)}% · ${walls} walls${qty > 1 ? ` · ${qty} pcs` : ""}`)],
      ...rows,
    ], t2("받침(서포트)이 많이 필요한 모양이면 위 범위의 긴 쪽에 가깝습니다. 가장 정확한 시간은 슬라이서(뱀부 스튜디오 · 큐라 등)에서 실제 설정으로 나옵니다. 급한 일정이나 여러 개는 유어팀에 맡기시면 여러 장비에 나눠 출력합니다.", "Shapes that need a lot of support are closer to the long end of the range. The most accurate time comes from a slicer (Bambu Studio, Cura, etc.) with your real settings. For tight deadlines or many copies, UrTeam can split the job across several printers."));
    track("p3_time");
  }

  // ── 연결 ───────────────────────────────────────────────────
  const runs = { split, slim, logo: logo3d, fit: () => fitCalc(true), qr: qrKey, time: ptime };
  let t = 0;
  const run = () => { clearTimeout(t); t = setTimeout(() => { try { runs[kind](); } catch (e) { say(t2("만들지 못했습니다: ", "Could not create the model: ") + (e.message || e), true); } }, 200); };
  if (form) {
    form.addEventListener("submit", (e) => { e.preventDefault(); run(); });
    if (kind === "qr") form.addEventListener("input", (e) => { if (e.target.type !== "file") run(); });
    if (kind === "logo") form.addEventListener("input", (e) => { if (e.target.type !== "file" && logo) run(); });
    if (kind === "fit") { form.addEventListener("input", () => fitCalc(false)); fitCalc(false); }
    if (kind === "time") form.addEventListener("input", () => { if (P.info()) ptime(); });
    if (kind === "split") { const bed = form.elements.bed, cus = form.querySelectorAll("[data-custom]"); const sync = () => cus.forEach((x) => { x.hidden = bed.value !== "custom"; }); bed.addEventListener("change", sync); sync(); }
    if (kind === "logo") form.elements.img.addEventListener("change", () => {
      const f = form.elements.img.files[0]; if (!f) return; logoName = f.name.replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|\s]+/g, "_") || "logo";
      const im = new Image(); im.onload = () => { logo = im; if (!im.naturalWidth) { im.width = 512; im.height = 512; } run(); }; im.onerror = () => say(t2("이 그림을 읽지 못했습니다. PNG · JPG · SVG 를 골라 주세요.", "Could not read this image. Please choose a PNG, JPG or SVG."), true); im.src = URL.createObjectURL(f);
    });
  }
  // 파일을 열면: 나누기 · 줄이기 · 시간은 원본을 기억하고 바로 한 번 돌린다
  root.addEventListener("p3:ready", () => {
    if (kind === "split" || kind === "slim") {
      const m = firstModel(); if (!m) return; src = weld(m); srcName = (P.name() || "model").replace(/_merged$/, "");
      if (kind === "split") { const l = form.elements.long; if (l) l.placeholder = t2(`지금 ${fmt(Math.max(...bbox(src.pos).size), 0)} mm`, `now ${fmt(Math.max(...bbox(src.pos).size), 0)} mm`); }
      if (kind === "slim") { const c = $("[data-slim-n]"); if (c) c.textContent = t2(`지금 삼각형 ${fmt(src.idx.length / 3, 0)}개 · STL 약 ${fmt((84 + (src.idx.length / 3) * 50) / 1048576, 1)} MB`, `now ${fmt(src.idx.length / 3, 0)} triangles · STL about ${fmt((84 + (src.idx.length / 3) * 50) / 1048576, 1)} MB`); }
      run();
    }
    if (kind === "time") run();
  });
  if (kind === "qr") (d.fonts?.ready || Promise.resolve()).then(run);
  if (kind === "fit") { const b = form.querySelector("[data-fit-make]"); if (b) b.addEventListener("click", () => fitCalc(true)); }
})();

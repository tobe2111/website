// SPDX-License-Identifier: AGPL-3.0-or-later
// 출력 경로 계산을 화면과 따로 돌린다. 받는 것: {pos, idx, o}, 보내는 것: 층마다 {z, paths(8개씩: x1 y1 z 구분 x2 y2 z 폭)}
import create from "./slicer_core.js";
let core;
onmessage = async ({ data: { pos, idx, o } }) => {
  try {
    core ||= await create();
    // 엔진은 모델이 가운데(0,0)에 바닥을 대고 있다고 본다
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (let i = 0; i < idx.length; i++) for (let k = 0; k < 3; k++) { const v = pos[idx[i] * 3 + k]; if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
    const c = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]], n = idx.length / 3, b = new DataView(new ArrayBuffer(84 + n * 50)); b.setUint32(80, n, true);
    for (let t = 0; t < n; t++) for (let v = 0; v < 3; v++) for (let k = 0; k < 3; k++) b.setFloat32(96 + t * 50 + v * 12 + k * 4, pos[idx[t * 3 + v] * 3 + k] - c[k], true);
    const flat = o.h * (1 - Math.PI / 4), bed = Math.ceil(Math.max(300, hi[0] - lo[0] + 40, hi[1] - lo[1] + 40));
    const P = { layer_height: o.h, first_layer_height: Math.max(o.h, .2), line_width: .42 - flat, // 줄과 줄 사이의 실제 간격. 폭 그대로 주면 재료가 10%쯤 적게 나온다
      wall_loops: o.walls, top_shell_layers: Math.max(3, Math.round(1 / o.h)), bottom_shell_layers: Math.max(3, Math.round(.8 / o.h)), infill_density: o.fill / 100,
      nozzle_diameter: .4, filament_diameter: 1.75, wall_generator: "arachne", bed_width: bed, bed_depth: bed, enable_support: o.sup !== "no", support_style: o.sup === "tree" ? "tree_lite" : "grid", support_threshold_angle: 30 };
    let step = 0;
    core.set_layer_sink((z, i, g, paths, w) => { const p = new Float32Array(paths); for (let j = 0, k = 7; k < p.length; j++, k += 8) p[k] = w[j] + flat; postMessage({ z, paths: p }, [p.buffer]); });
    let r; try { r = core.slice(new Uint8Array(b.buffer), JSON.stringify(P), (a, m) => { const q = Math.floor(a / m * 20); if (q !== step) { step = q; postMessage({ part: a / m }); } }); } finally { core.clear_layer_sink(); }
    postMessage(r.error ? { error: String(r.error) } : { done: 1 });
  } catch (e) { core = null; postMessage({ error: String((e && e.message) || e) }); }
};

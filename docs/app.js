/* 數位分身示範。所有人物、出發時間、目的地與水的範圍都是虛構的，由下面的亂數和滑桿即時產生。
   參數是方便展示的整數，沒有用任何觀測資料校正。 */
'use strict';
const { Deck, MapView, SimpleMeshLayer, SolidPolygonLayer, PathLayer, ScatterplotLayer, ColumnLayer, TextLayer, COORDINATE_SYSTEM, LightingEffect, AmbientLight, DirectionalLight } = deck;
const ONE = [0], $ = (s) => document.querySelector(s), T_END = 240, SPEED = 3 * 60; // 示範移動速度：每分鐘 180 m
const hhmm = (t) => `${String(12 + ((t / 60) | 0)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; // 虛構時間，固定從 12:00 開始，和真實事件無關
const TX = {
  zh: { warn: '示範用，資料是虛構的。', warn2: '不是研究結果，也不是淹水預報或避難指引。', title: 'Digital Twin Demo', bridge: '橋可以通行', intro: '真實的公開地形與道路，加上電腦隨機產生的人和水。拉動滑桿，看看會怎麼變。', road: '人在路上', wet: '在有水的路上', done: '已到集合點', n: '虛構人數', dep: '平均出發時間', sd: '出發時間的分散', water: '水擴散完成的時間', lDry: '路上的人', lWet: '碰到水', lDst: '虛構集合點', lBr: '橋封閉', again: '換一批隨機的人', min: ' 分', clock: (t) => `${hhmm(t)}　第 ${t} 分鐘`, load: '載入中…', fail: '載入失敗，請重新整理。', nogl: '這個瀏覽器不支援 3D 顯示（WebGL2），請更新系統或換瀏覽器。', panel: '設定' },
  en: { warn: 'Demo with made-up data.', warn2: 'Not research results, a flood forecast or evacuation advice.', title: 'Digital Twin Demo', bridge: 'Bridge open', intro: 'Real public terrain and roads, with randomly generated people and water. Move the sliders to see what changes.', road: 'on the road', wet: 'on wet roads', done: 'arrived', n: 'Made-up people', dep: 'Mean departure', sd: 'Departure spread', water: 'Water fully spread at', lDry: 'On the road', lWet: 'In water', lDst: 'Made-up meeting point', lBr: 'Bridge closed', again: 'New random people', min: ' min', clock: (t) => `${hhmm(t)} · min ${t}`, load: 'Loading…', fail: 'Could not load. Please refresh.', nogl: 'This browser cannot show 3D (WebGL2). Please update it or try another one.', panel: 'Settings' } };
let lang = navigator.language.startsWith('zh') ? 'zh' : 'en', seed = 1, t = 0, play = false, M, order, water, agents = [], trees, dk, V, wetStep = -1, wetMesh;
const MATTE = { ambient: 0.6, diffuse: 0.3, shininess: 1, specularColor: [0, 0, 0] };
const rng = (a) => () => { a = (a + 0x6d2b79f5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };

async function get(url) { const r = await fetch(url); if (!r.ok) throw new Error(`${url} ${r.status}`); return r; }
async function picture(url) { const i = new Image(); i.src = url; await i.decode(); return i; }
function tree(dest, open) { // 從集合點反向找最短路（Dijkstra，二元堆積）
  const n = M.nodes.length, dist = new Float64Array(n).fill(Infinity), next = new Int32Array(n).fill(-1), h = [[0, dest]]; dist[dest] = 0;
  const push = (x) => { let i = h.push(x) - 1; while (i) { const p = (i - 1) >> 1; if (h[p][0] <= h[i][0]) break; [h[p], h[i]] = [h[i], h[p]]; i = p; } };
  const pop = () => { const r = h[0], l = h.pop(); if (h.length) { h[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= h.length) break; if (c + 1 < h.length && h[c + 1][0] < h[c][0]) c++; if (h[i][0] <= h[c][0]) break; [h[i], h[c]] = [h[c], h[i]]; i = c; } } return r; };
  while (h.length) { const [d, u] = pop(); if (d > dist[u]) continue; for (const [v, m, k] of M.adj[u]) if ((open || !k) && d + m < dist[v]) { dist[v] = d + m; next[v] = u; push([d + m, v]); } }
  return { dist, next };
}
const cell = (lo, la) => { const [W, S, E, N] = M.bounds, [w, h] = M.grid; return Math.min(h - 1, Math.max(0, ((N - la) / (N - S) * h) | 0)) * w + Math.min(w - 1, Math.max(0, ((lo - W) / (E - W) * w) | 0)); };
function people() {
  const r = rng(seed * 7919), gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()), low = M.low, n = +$('#iN').value, mu = +$('#iD').value, sd = +$('#iS').value; agents = [];
  for (let i = 0; i < n; i++) {
    const home = low[(r() * low.length) | 0], k = (r() * M.dest.length) | 0, z = gauss(), path = [], cum = [], free = $('#iB').checked, ok = (j) => free || trees[0][j].dist[home] < trees[1][j].dist[home] + 1; // 橋封閉時，要過橋的人改去同一岸的集合點
    let j = k; for (let q = 0; q < M.dest.length && !ok(j); q++) j = (j + 1) % M.dest.length;
    const tr = trees[+free][j];
    if (!isFinite(tr.dist[home])) continue;
    for (let u = home; u >= 0; u = tr.next[u]) { path.push(M.nodes[u]); cum.push(tr.dist[home] - tr.dist[u]); }
    const t0 = Math.max(0, mu + sd * z); agents.push({ path, cum, t0, t1: t0 + tr.dist[home] / SPEED });
  }
}
function where(a) {
  const d = (t - a.t0) * SPEED; let lo = 0, hi = a.cum.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a.cum[m] <= d) lo = m; else hi = m; }
  const p = a.path[lo], q = a.path[hi], f = hi === lo ? 0 : (d - a.cum[lo]) / (a.cum[hi] - a.cum[lo] || 1); return [p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f + 16];
}
const front = () => Math.min(250, Math.round(t / +$('#iW').value * 125) * 2);
function waterMesh(f) { // 依先後順序，把已經有水的格子連成一張面
  const [w, h] = M.grid, idx = []; for (let r = 0; r < h - 1; r++) for (let c = 0; c < w - 1; c++) { const a = r * w + c; if (order[a] <= f && order[a + 1] <= f && order[a + w] <= f && order[a + w + 1] <= f) idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
  return idx.length ? { topology: 'triangle-list', attributes: water, indices: { value: new Uint32Array(idx), size: 1 } } : null;
}
function render() {
  const f = front(); if (f !== wetStep) { wetStep = f; wetMesh = t > 0 ? waterMesh(f) : null; }
  const pts = []; let wet = 0, done = 0;
  for (const a of agents) { if (t >= a.t1) done++; else if (t >= a.t0) { const p = where(a), w = t > 0 && order[cell(p[0], p[1])] <= f; wet += w; pts.push({ p, w }); } }
  $('#sRoad').textContent = pts.length; $('#sWet').textContent = wet; $('#sDone').textContent = done; $('#clock').textContent = TX[lang].clock(Math.floor(t)); $('#time').value = t;
  dk.setProps({ layers: [
    new SimpleMeshLayer({ id: 'terrain', data: ONE, mesh: M.ground, texture: M.tex, coordinateSystem: COORDINATE_SYSTEM.METER_OFFSETS, coordinateOrigin: M.origin, getPosition: [0, 0, 0], getColor: [255, 255, 255], material: MATTE }),
    new PathLayer({ id: 'roads', data: M.edges, getPath: (e) => [M.nodes[e[0]], M.nodes[e[1]]].map((p) => [p[0], p[1], p[2] + 14]), getColor: (e) => (e[4] && !$('#iB').checked ? [200, 30, 30, 255] : [255, 253, 244, 235]), updateTriggers: { getColor: $('#iB').checked, getWidth: $('#iB').checked }, getWidth: (e) => (e[4] ? 34 : 5 + e[3] * 5), widthMinPixels: 0.8 }),
    wetMesh && new SimpleMeshLayer({ id: 'water', data: ONE, mesh: wetMesh, coordinateSystem: COORDINATE_SYSTEM.METER_OFFSETS, coordinateOrigin: M.origin, getPosition: [0, 0, 0], getColor: [38, 120, 205], opacity: 0.6, material: { ambient: 1, diffuse: 0.1, shininess: 1, specularColor: [0, 0, 0] } }),
    new SolidPolygonLayer({ id: 'bld', data: M.buildings, extruded: true, getPolygon: (b) => b[0].map((p) => [p[0], p[1], b[1]]), getElevation: (b) => b[2] + 2, getFillColor: [236, 230, 218] }),
    new ColumnLayer({ id: 'dest', data: M.dest, getPosition: (d) => M.nodes[d[1]], radius: 70, getElevation: 260, extruded: true, getFillColor: [21, 127, 61] }),
    new ScatterplotLayer({ id: 'people', data: pts, getPosition: (d) => d.p, getFillColor: (d) => (d.w ? [214, 0, 108] : [232, 89, 12]), getRadius: 22, radiusMinPixels: 3, radiusMaxPixels: 7, stroked: true, getLineColor: [255, 255, 255], lineWidthMinPixels: 0.7, billboard: true, parameters: { depthCompare: 'always' }, updateTriggers: { getPosition: t, getFillColor: t } }),
    new TextLayer({ id: 'names', data: M.labels, characterSet: 'auto', getText: (d) => d[0], getPosition: (d) => d[1], getSize: 15, getColor: [20, 32, 38], fontFamily: '"Noto Sans TC","Microsoft JhengHei","PingFang TC",sans-serif', fontWeight: 700, background: true, getBackgroundColor: [255, 255, 255, 205], backgroundPadding: [5, 2], parameters: { depthCompare: 'always' } }),
  ] });
}
function text() {
  document.documentElement.lang = lang === 'zh' ? 'zh-Hant' : 'en'; document.querySelectorAll('[data-i]').forEach((e) => { e.textContent = TX[lang][e.dataset.i]; }); $('#lang').textContent = lang === 'zh' ? 'EN' : '中文';
  for (const [i, o] of [['#iN', '#oN'], ['#iD', '#oD'], ['#iS', '#oS'], ['#iW', '#oW']]) $(o).textContent = $(i).value + (i === '#iN' ? '' : TX[lang].min);
}
const setPlay = (v) => { play = v; $('#play').textContent = v ? '❚❚' : '▶'; };
async function main() {
  $('#load').textContent = TX[lang].load; text(); if (innerWidth < 700 || innerHeight < 480) $('#set').open = false;
  if (!document.createElement('canvas').getContext('webgl2')) { $('#load').textContent = TX[lang].nogl; return; }
  const [m, ord, dem, tex] = await Promise.all([get('data/map.json').then((r) => r.json()), get('data/demo_water.bin').then((r) => r.arrayBuffer()), get('data/terrain.bin').then((r) => r.arrayBuffer()), picture('data/terrain.jpg')]); M = m; M.tex = tex;
  const [W, S, E, N] = M.bounds, [w, h] = M.grid, n = w * h, kx = Math.cos((S + N) / 2 * Math.PI / 180) * 111320; order = new Uint8Array(ord); const z10 = new Int16Array(dem), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2); M.origin = [(W + E) / 2, (S + N) / 2, 0];
  for (let i = 0; i < n; i++) { const c = i % w, r = (i / w) | 0; pos[i * 3] = ((c + 0.5) / w - 0.5) * (E - W) * kx; pos[i * 3 + 1] = (0.5 - (r + 0.5) / h) * (N - S) * 110850; pos[i * 3 + 2] = z10[i] / 10; uv[i * 2] = (c + 0.5) / w; uv[i * 2 + 1] = (r + 0.5) / h; }
  const dx = (E - W) * kx / w, up = new Float32Array(n * 3), lift = pos.slice(), tri = new Uint32Array((w - 1) * (h - 1) * 6); let k = 0;
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { // 法線與三角面
    const i = r * w + c, z = (a, b) => pos[(Math.min(h - 1, Math.max(0, a)) * w + Math.min(w - 1, Math.max(0, b))) * 3 + 2], gx = (z(r, c - 1) - z(r, c + 1)) / (2 * dx), gy = (z(r + 1, c) - z(r - 1, c)) / (2 * dx), l = Math.hypot(gx, gy, 1);
    nor[i * 3] = gx / l; nor[i * 3 + 1] = gy / l; nor[i * 3 + 2] = 1 / l; up[i * 3 + 2] = 1; lift[i * 3 + 2] += 5;
    if (r < h - 1 && c < w - 1) { tri.set([i, i + w, i + 1, i + 1, i + w, i + w + 1], k); k += 6; }
  }
  M.ground = { topology: 'triangle-list', attributes: { POSITION: { value: pos, size: 3 }, NORMAL: { value: nor, size: 3 }, TEXCOORD_0: { value: uv, size: 2 } }, indices: { value: tri, size: 1 } };
  water = { POSITION: { value: lift, size: 3 }, NORMAL: { value: up, size: 3 }, TEXCOORD_0: { value: uv, size: 2 } };
  M.adj = M.nodes.map(() => []); for (const [a, b, d, , k] of M.edges) { M.adj[a].push([b, d, k]); M.adj[b].push([a, d, k]); }
  M.low = M.nodes.map((p, i) => i).filter((i) => M.nodes[i][2] < 200); trees = [false, true].map((o) => M.dest.map((d) => tree(d[1], o)));
  M.labels = [...M.places.map((p) => [p[0], [p[1], p[2], p[3] + 90]]), ...M.dest.map((d) => [d[0], [...M.nodes[d[1]].slice(0, 2), M.nodes[d[1]][2] + 330]])];
  const small = innerWidth < 700 || innerHeight < 480; dk = new Deck({ parent: $('#map'), useDevicePixels: Math.min(devicePixelRatio || 1, 2), views: new MapView({ farZMultiplier: 3 }), initialViewState: { longitude: 121.437, latitude: 23.652, zoom: small ? 11.3 : 12.45, pitch: 50, bearing: -12, maxPitch: 75, minZoom: 10.5, maxZoom: 17 }, controller: true, layers: [], effects: [new LightingEffect({ a: new AmbientLight({ color: [255, 255, 255], intensity: 1.1 }), d: new DirectionalLight({ color: [255, 245, 230], intensity: 1.0, direction: [1, -2, -3] }) })] });
  $('#map').addEventListener('webglcontextlost', () => { play = false; $('#load').hidden = false; $('#load').textContent = TX[lang].fail; }, true);
  people(); render(); $('#load').hidden = true; setPlay(!matchMedia('(prefers-reduced-motion: reduce)').matches);
  let last = performance.now(); const tick = (now) => { const dt = Math.min(0.1, (now - last) / 1000); last = now; if (play) { t += dt * 4; if (t >= T_END) { t = T_END; setPlay(false); } render(); } requestAnimationFrame(tick); }; requestAnimationFrame(tick);
}
$('#play').onclick = () => { if (!play && t >= T_END) t = 0; setPlay(!play); }; $('#time').oninput = (e) => { t = +e.target.value; setPlay(false); render(); };
for (const i of ['#iN', '#iD', '#iS']) $(i).oninput = () => { text(); people(); render(); }; $('#iB').onchange = () => { people(); render(); }; $('#iW').oninput = () => { text(); render(); };
$('#again').onclick = () => { seed++; people(); render(); }; $('#lang').onclick = () => { lang = lang === 'zh' ? 'en' : 'zh'; text(); render(); };
main().catch((e) => { console.error(e); $('#load').hidden = false; $('#load').textContent = TX[lang].fail; });

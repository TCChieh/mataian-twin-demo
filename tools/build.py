"""把公開地圖資料整理成網頁要用的檔案。只讀 ../source 和公開高程圖磚，不讀這個 repo 以外的任何檔案。
python tools/build.py        需要 numpy、pillow"""
import json, math, heapq, io, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw
R = Path(__file__).resolve().parent.parent; SRC, OUT = R / 'source', R / 'docs/data'
W, S, E, N = 121.36, 23.61, 121.50, 23.72                      # 場景範圍
MX = math.cos(math.radians((S + N) / 2)) * 111320; MY = 110850
GW, GH = int((E - W) * MX / 25), int((N - S) * MY / 25)        # 25 m 網格

# ---- 高程：Terrain Tiles（terrarium），z13
Z = 13; n = 2 ** Z; T = SRC / 'tiles'; T.mkdir(exist_ok=True)
def txy(lon, lat): return (lon + 180) / 360 * n, (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
x0, y0 = (int(v) for v in txy(W, N)); x1, y1 = (int(v) for v in txy(E, S))
def tile(k):
    f = T / f'{Z}_{k[0]}_{k[1]}.png'
    if not f.exists(): f.write_bytes(urllib.request.urlopen(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{k[0]}/{k[1]}.png', timeout=40).read())
    return k, np.array(Image.open(f).convert('RGB'), float)
big = np.zeros(((y1 - y0 + 1) * 256, (x1 - x0 + 1) * 256))
with ThreadPoolExecutor(6) as ex:
    for (x, y), a in ex.map(tile, [(x, y) for x in range(x0, x1 + 1) for y in range(y0, y1 + 1)]):
        big[(y - y0) * 256:(y - y0 + 1) * 256, (x - x0) * 256:(x - x0 + 1) * 256] = a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
lon = W + (np.arange(GW) + .5) / GW * (E - W); lat = N - (np.arange(GH) + .5) / GH * (N - S)
px = ((lon + 180) / 360 * n - x0) * 256 - .5; py = np.array([(txy(0, v)[1] - y0) * 256 - .5 for v in lat])
c0, r0 = np.floor(px).astype(int), np.floor(py).astype(int); fc, fr = px - c0, (py - r0)[:, None]
g = lambda a, b: big[np.ix_(r0 + a, c0 + b)]
H = (g(0, 0) * (1 - fc) + g(0, 1) * fc) * (1 - fr) + (g(1, 0) * (1 - fc) + g(1, 1) * fc) * fr
(OUT / 'terrain.bin').write_bytes(np.round(H * 10).astype('<i2').tobytes())   # 高程 ×10；用原始數值檔，因為部分瀏覽器會在讀取圖片像素時加雜訊
def cell(lo, la): return min(GH - 1, max(0, int((N - la) / (N - S) * GH))), min(GW - 1, max(0, int((lo - W) / (E - W) * GW)))
def z(lo, la): return round(float(H[cell(lo, la)]), 1)
inside = lambda lo, la: W < lo < E and S < la < N

A = json.loads((SRC / 'osm_a.json').read_text('utf-8'))['elements']; B = json.loads((SRC / 'osm_b.json').read_text('utf-8'))['elements']
line = lambda e: [(p['lon'], p['lat']) for p in e.get('geometry', []) if p]

# ---- 貼圖：陰影＋河道
TW = 2048; TH = int(TW * GH / GW); gy, gx = np.gradient(H, 25); sl = np.arctan(np.hypot(gx, gy)); asp = np.arctan2(-gx, gy)
sh = sum(w * (math.sin(.7) * np.cos(sl) + math.cos(.7) * np.sin(sl) * np.cos(math.radians(az) - asp)) for az, w in ((315, .6), (0, .2), (225, .2)))
sh = np.array(Image.fromarray(np.clip(sh, 0, 1).astype('f4')).resize((TW, TH), Image.BICUBIC)); hh = np.array(Image.fromarray(H.astype('f4')).resize((TW, TH), Image.BICUBIC))
col = np.stack([np.interp(hh, [100, 250, 800, 2000], v) for v in ([176, 160, 128, 170], [190, 178, 150, 172], [160, 146, 118, 164])], -1) * (.45 + .8 * sh[..., None])
im = Image.fromarray(np.clip(col, 0, 255).astype(np.uint8)); d = ImageDraw.Draw(im); P = lambda c: [((a - W) / (E - W) * TW, (N - b) / (N - S) * TH) for a, b in c]
for e in B:
    t = e.get('tags', {}); c = line(e)
    if t.get('natural') == 'water' and len(c) > 3: d.polygon(P(c), fill=(108, 158, 184))
    elif t.get('waterway') in ('river', 'stream', 'canal') and len(c) > 1: d.line(P(c), fill=(108, 158, 184), width=7 if t['waterway'] == 'river' else 2)
im.save(OUT / 'terrain.jpg', quality=84)

# ---- 道路圖（最大連通的一塊）與建物
BRIDGE = {1464267788}   # 馬太鞍溪上的橋（OSM 編號），網頁上可以切換封閉或開放
cls = {'primary': 2, 'secondary': 2, 'tertiary': 1, 'residential': 0, 'unclassified': 0, 'service': 0, 'track': 0}
idx, xy, ed = {}, [], []
def node(p):
    k = (round(p[0], 6), round(p[1], 6))
    if k not in idx: idx[k] = len(xy); xy.append(k)
    return idx[k]
for e in A:
    t = e.get('tags', {})
    if t.get('highway') in cls:
        c = [p for p in line(e) if inside(*p)]
        for a, b in zip(c, c[1:]):
            m = math.hypot((a[0] - b[0]) * MX, (a[1] - b[1]) * MY)
            if 0 < m < 1500: ed.append((node(a), node(b), round(m, 1), cls[t['highway']], int(e['id'] in BRIDGE)))
adj = [[] for _ in xy]
for a, b, *_ in ed: adj[a].append(b); adj[b].append(a)
comp = [-1] * len(xy); best = []
for s in range(len(xy)):
    if comp[s] < 0:
        comp[s] = s; st = [s]; got = []
        while st:
            u = st.pop(); got.append(u)
            for v in adj[u]:
                if comp[v] < 0: comp[v] = s; st.append(v)
        if len(got) > len(best): best = got
new = {o: i for i, o in enumerate(sorted(best))}
nodes = [[*xy[o], z(*xy[o])] for o in sorted(best)]; edges = [[new[a], new[b], m, c, k] for a, b, m, c, k in ed if a in new]; assert any(e[4] for e in edges)
bl = []
for e in A:
    if 'building' in e.get('tags', {}) and len(line(e)) > 3 and all(inside(*p) for p in line(e)):
        c = line(e); lv = e['tags'].get('building:levels', '')
        bl.append([[[round(a, 6), round(b, 6)] for a, b in c], z(*c[0]), 3.2 * (int(lv) if lv.isdigit() else 2)])

# ---- 示意淹水：從河道往外、往下坡擴散的先後順序（0–1）。沒有水量、流速，也沒有對照任何實際淹水資料
river = np.zeros((GH, GW), bool); ri = Image.new('1', (GW, GH)); rd = ImageDraw.Draw(ri)
for e in B:
    if e.get('tags', {}).get('waterway') == 'river' and '馬太鞍' in e['tags'].get('name', ''): rd.line([((a - W) / (E - W) * GW, (N - b) / (N - S) * GH) for a, b in line(e)], fill=1, width=3)
river = np.array(ri); assert river.any()
cost = np.full((GH, GW), 1e9); pq = []
for r, c in zip(*np.where(river)): v = c * 25 * .25; cost[r, c] = v; pq.append((v, r, c, H[r, c]))
heapq.heapify(pq)
while pq:
    v, r, c, h0 = heapq.heappop(pq)
    if v > cost[r, c]: continue
    for dr in (-1, 0, 1):
        for dc in (-1, 0, 1):
            a, b = r + dr, c + dc
            if 0 <= a < GH and 0 <= b < GW and (dr or dc):
                up = max(0, H[a, b] - h0); w = v + 25 * math.hypot(dr, dc) * 1.5 + 160 * up
                if w < cost[a, b] - 1e-6: cost[a, b] = w; heapq.heappush(pq, (w, a, b, max(h0 - .02, min(h0, H[a, b] + .5))))
order = np.clip(cost / 4200, 0, 1); order = np.where(order >= 1, 255, order * 250).astype(np.uint8)
(OUT / 'demo_water.bin').write_bytes(order.tobytes())

pl = [[e['tags']['name'].split(' ')[0], e['lon'], e['lat'], z(e['lon'], e['lat'])] for e in B if e['type'] == 'node' and e.get('tags', {}).get('place') in ('town', 'village') and inside(e['lon'], e['lat'])]
# 示範集合點：純粹取道路網最靠近畫面四個方位的點，和真實避難所無關
mid = np.mean([p[:2] for p in nodes], 0); dest = []
for name, dx, dy in (('A', -1, -1), ('B', 1, -1), ('C', 1, 1), ('D', -1, 1)):
    sc = [dx * (p[0] - mid[0]) * MX + dy * (p[1] - mid[1]) * MY - (1e6 if order[cell(p[0], p[1])] < 255 or p[2] > 200 else 0) for p in nodes]; dest.append([name, int(np.argmax(sc))])
keep = []
for p in pl:  # 太近的地名只留一個
    if all(math.hypot((p[1] - k[1]) * MX, (p[2] - k[2]) * MY) > 1300 for k in keep): keep.append(p)
pl = keep
json.dump(dict(bounds=[W, S, E, N], grid=[GW, GH], nodes=nodes, edges=edges, buildings=bl, places=pl, dest=dest), open(OUT / 'map.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('nodes', len(nodes), 'edges', len(edges), 'bld', len(bl), 'dest', [nodes[i] for _, i in dest], 'wet %.2f' % (order < 255).mean(), 'z', H.min().round(), H.max().round(), 'tiles', len(list(T.iterdir())))

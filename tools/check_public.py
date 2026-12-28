"""上傳前的外洩檢查。只要有不在清單上的檔案、金鑰、個人資訊、外部連線，就失敗（結束碼 1）。
python tools/check_public.py"""
import re, sys, subprocess
from pathlib import Path
R = Path(__file__).resolve().parent.parent
ALLOW = [r'README\.md', r'\.gitignore', r'\.github/workflows/check\.yml', r'tools/(build|check_public)\.py', r'source/osm_[ab]\.json', r'source/tiles/13_\d+_\d+\.png',
         r'docs/(index\.html|app\.js|style\.css|\.nojekyll)', r'docs/data/(map\.json|terrain\.bin|terrain\.jpg|demo_water\.bin)', r'docs/vendor/deck\.gl-(9\.1\.14\.min\.js|LICENSE\.txt)']
BAD = {'金鑰': r'eyJ[A-Za-z0-9_-]{20,}|gh[pousr]_[A-Za-z0-9]{30,}|AKIA[0-9A-Z]{16}|sk-[A-Za-z0-9_-]{20,}|-----BEGIN|(?i:api[_-]?key|access[_-]?token|password)\s*[:=]\s*["\'][^"\']+',
       '電子郵件': r'[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z]{2,}', '本機路徑': r'[A-Za-z]:[\\/]+Users|/home/[a-z]|/Users/[a-z]',
       '電信資料欄位': r'(?i)\bgrid_?id\b|\bstaying\b|遠傳|中華電信|\bFET\b|\bCHT\b'}
import json
GW, GH = json.loads((R / 'docs/data/map.json').read_text('utf-8'))['grid']; BINARY = {'docs/data/terrain.bin': GW * GH * 2, 'docs/data/demo_water.bin': GW * GH}
files = [f for f in R.rglob('*') if f.is_file() and '.git' not in f.relative_to(R).parts and '__pycache__' not in f.parts]; bad = []
try:   # 已被 git 追蹤的檔案也要在清單上，就算本機已刪
    tr = subprocess.run(['git', '-C', str(R), 'ls-files', '-z'], capture_output=True, text=True, encoding='utf-8').stdout.split('\0')
except FileNotFoundError: tr = []
for n in {f.relative_to(R).as_posix() for f in files} | set(filter(None, tr)):
    if not any(re.fullmatch(a, n) for a in ALLOW): bad.append(f'不在允許清單：{n}')
for f in files:
    n = f.relative_to(R).as_posix()
    if f.suffix in ('.png', '.jpg'):
        b = f.read_bytes()
        if b'Exif' in b[:4096] or b'tEXt' in b or b'iTXt' in b: 
            if not n.startswith('source/tiles/'): bad.append(f'圖片帶有附加資訊：{n}')
        continue
    if n in BINARY:
        if len(f.read_bytes()) != BINARY[n]: bad.append(f'大小不對：{n}')
        continue
    if n in ('tools/check_public.py',) or n.startswith('docs/vendor/'): continue
    s = f.read_text('utf-8')
    for k, p in BAD.items():
        m = re.search(p, s)
        if m: bad.append(f'{k}：{n}：{m.group(0)[:40]!r}')
    if n in ('docs/app.js', 'docs/style.css') and re.search(r'https?://', s): bad.append(f'外部連線：{n}')
h = (R / 'docs/index.html').read_text('utf-8')
if "default-src 'self'" not in h: bad.append('index.html 缺少只准連自己網站的規則（CSP）')
if '虛構' not in (R / 'docs/app.js').read_text('utf-8') or 'id="warn"' not in h: bad.append('缺少「資料是虛構的」標示')
print('\n'.join(bad) if bad else f'通過：{len(files)} 個檔案'); sys.exit(bool(bad))

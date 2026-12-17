#!/usr/bin/env python3
"""
Tải toàn bộ logo kênh về máy (public/logos/<id>.webp) để web + app không phụ thuộc CDN bên ngoài.

Nguồn ảnh: iptv-org/api/logos.json (mỗi kênh có thể có nhiều logo, script thử lần lượt).
Cách dùng:
    curl -o /tmp/logos.json https://iptv-org.github.io/api/logos.json
    python3 scripts/fetch-logos.py /tmp/logos.json

Kết quả:
    public/logos/<id>.webp          ảnh đã thu nhỏ (max 200px) và nén webp
    public/catalog/logos.json       bảng tra id -> đường dẫn nội bộ (kênh lỗi giữ URL gốc)

Chạy lại nhiều lần được: ảnh nào có rồi thì bỏ qua.
"""
import io
import json
import os
import sys
import time
import glob
import urllib.request
import concurrent.futures as cf
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CAT = os.path.join(ROOT, 'public', 'catalog')
OUT = os.path.join(ROOT, 'public', 'logos')
UA = ('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
      '(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36')

os.makedirs(OUT, exist_ok=True)


def channel_ids():
    ids = []
    for f in glob.glob(os.path.join(CAT, 'c', '*.json')):
        for ch in json.load(open(f)):
            ids.append(ch['id'])
    return list(dict.fromkeys(ids))


def candidates_from_catalog():
    """Fallback: dùng luôn URL đang có trong catalog."""
    cand = {}
    for f in glob.glob(os.path.join(CAT, 'c', '*.json')):
        for ch in json.load(open(f)):
            if ch.get('l'):
                cand.setdefault(ch['id'], [ch['l']])
    return cand


def candidates_from_api(path):
    rows = json.load(open(path))
    grouped = {}
    for x in rows:
        cid = x.get('channel')
        url = (x.get('url') or '').strip()
        if not cid or not url.startswith('https://'):
            continue
        area = (x.get('width') or 0) * (x.get('height') or 0)
        if x.get('in_use') is False:
            area //= 5
        grouped.setdefault(cid, []).append((area, url))
    out = {}
    for cid, lst in grouped.items():
        seen = []
        for _, url in sorted(lst, key=lambda t: -t[0]):
            if url not in seen:
                seen.append(url)
        out[cid] = seen[:3]
    return out


def safe(cid):
    return cid.replace('/', '_').replace('\\', '_')


def fetch(item):
    cid, urls = item
    dest = os.path.join(OUT, safe(cid) + '.webp')
    if os.path.exists(dest) and os.path.getsize(dest) > 200:
        return cid, 'skip'
    for url in urls:
        for attempt in range(2):
            try:
                req = urllib.request.Request(url, headers={'User-Agent': UA})
                with urllib.request.urlopen(req, timeout=10) as r:
                    data = r.read()
                if len(data) < 200:
                    raise ValueError('too small')
                im = Image.open(io.BytesIO(data)).convert('RGBA')
                w, h = im.size
                if w < 1 or h < 1:
                    raise ValueError('bad size')
                scale = min(1.0, 200.0 / max(w, h))
                if scale < 1.0:
                    im = im.resize((max(1, int(w * scale)), max(1, int(h * scale))), Image.LANCZOS)
                im.save(dest, 'WEBP', quality=82, method=5)
                if os.path.getsize(dest) < 150:
                    os.remove(dest)
                    raise ValueError('empty webp')
                return cid, 'ok'
            except Exception:  # noqa: BLE001
                if attempt == 1:
                    break
                time.sleep(0.4)
    return cid, 'fail'


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else ''
    ids = channel_ids()
    if src and os.path.exists(src):
        cand = candidates_from_api(src)
        print('logo candidates from API:', len(cand), flush=True)
    else:
        cand = candidates_from_catalog()
        print('logo candidates from catalog:', len(cand), flush=True)

    todo = [(cid, cand.get(cid) or []) for cid in ids if cand.get(cid)]
    print('channels:', len(ids), 'can download:', len(todo), flush=True)

    ok = skip = fail = 0
    fails = []
    t0 = time.time()
    with cf.ThreadPoolExecutor(int(os.environ.get('LOGO_WORKERS', '10'))) as ex:
        for i, (cid, st) in enumerate(ex.map(fetch, todo), 1):
            if st == 'ok':
                ok += 1
            elif st == 'skip':
                skip += 1
            else:
                fail += 1
                fails.append(cid)
            if i % 500 == 0:
                print('  %d/%d ok=%d skip=%d fail=%d %.0fs' % (i, len(todo), ok, skip, fail, time.time() - t0), flush=True)

    local = {}
    for cid in ids:
        p = os.path.join(OUT, safe(cid) + '.webp')
        if os.path.exists(p) and os.path.getsize(p) > 200:
            local[cid] = 'logos/' + safe(cid) + '.webp'
        elif cand.get(cid):
            local[cid] = cand[cid][0]
    json.dump(local, open(os.path.join(CAT, 'logos.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    print('done ok=%d skip=%d fail=%d total=%d in %.0fs' % (ok, skip, fail, len(todo), time.time() - t0), flush=True)


if __name__ == '__main__':
    sys.exit(main())

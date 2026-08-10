import os
import re
import imagehash
from PIL import Image
from datetime import datetime
from services import state as state_svc

# ── Thresholds ────────────────────────────────────────────────────────────────
PHASH_HARD   = 15   # pHash ≤ 15  → definitely same series
PHASH_SOFT   = 21   # pHash 16–21 → borderline, needs confirming signal
CHASH_CONF   = 5    # colorhash ≤ 5  → similar background/scene (confirming)
EXIF_CLOSE   = 60   # EXIF time diff ≤ 60 s + same dims → same series
EXIF_MEDIUM  = 300  # EXIF time diff ≤ 300 s → confirming signal


# ── Per-image feature extraction ──────────────────────────────────────────────

def _features(path):
    """Return (phash, colorhash, dims, exif_ts) for one image path."""
    try:
        pil  = Image.open(path)
        ph   = imagehash.phash(pil)
        ch   = imagehash.colorhash(pil)      # colour-distribution hash
        dims = pil.size                      # (width, height)
        ts   = _exif_time(pil)
        return ph, ch, dims, ts
    except Exception:
        return None, None, None, None


def _exif_time(pil_image):
    """Return EXIF DateTimeOriginal as a float timestamp, or None."""
    try:
        exif = pil_image.getexif()
        for tag_id in (36867, 36868, 306):   # DateTimeOriginal, Digitized, DateTime
            val = exif.get(tag_id)
            if val:
                return datetime.strptime(val, '%Y:%m:%d %H:%M:%S').timestamp()
    except Exception:
        pass
    try:
        exif = pil_image._getexif()          # older PIL fallback
        if exif:
            for tag_id in (36867, 36868, 306):
                val = exif.get(tag_id)
                if val:
                    return datetime.strptime(val, '%Y:%m:%d %H:%M:%S').timestamp()
    except Exception:
        pass
    return None


def _filename_base(filename):
    """
    Extract the non-numeric base prefix.
    'IMG_0042.jpg' → 'img'   'product_red_03.jpg' → 'product_red'
    Returns lowercase string, or None if no trailing number found.
    """
    name = os.path.splitext(filename)[0]
    m = re.match(r'^(.*?)(\d+)$', name)
    if m and m.group(1):
        return re.sub(r'[\s_\-]+$', '', m.group(1)).lower()
    return None


# ── Same-series decision ───────────────────────────────────────────────────────

def _same_series(i, j, hashes, chashes, times, dims, filenames):
    h_i, h_j   = hashes[i],  hashes[j]
    c_i, c_j   = chashes[i], chashes[j]
    t_i, t_j   = times[i],   times[j]
    d_i, d_j   = dims[i],    dims[j]

    color_close = (c_i is not None and c_j is not None
                   and (c_i - c_j) <= CHASH_CONF)

    # 1. pHash hard match
    if h_i is not None and h_j is not None:
        dist = h_i - h_j
        if dist <= PHASH_HARD:
            return True

        # 2. pHash borderline → need ≥ 1 confirming signal
        if dist <= PHASH_SOFT:
            if color_close:                                      # ← same background/scene
                return True
            if t_i and t_j and abs(t_i - t_j) <= EXIF_MEDIUM:
                return True
            if d_i and d_i == d_j:
                b_i = _filename_base(filenames[i])
                b_j = _filename_base(filenames[j])
                if b_i and b_i == b_j:
                    return True

    # 3. EXIF very close + same dimensions (covers different-angle shots)
    if t_i and t_j and abs(t_i - t_j) <= EXIF_CLOSE:
        if d_i and d_i == d_j:
            return True

    # 4. colour hash close + pHash not too far (catches same background, diff subject pos)
    if color_close and h_i is not None and h_j is not None:
        if (h_i - h_j) <= 28:
            return True

    return False


# ── Union-Find helpers ────────────────────────────────────────────────────────

def _make_uf(n):
    return list(range(n))

def _find(parent, x):
    root = x
    while parent[root] != root:
        root = parent[root]
    while parent[x] != root:   # path compression
        parent[x], x = root, parent[x]
    return root

def _union(parent, x, y):
    px, py = _find(parent, x), _find(parent, y)
    if px != py:
        parent[px] = py


# ── Public API ────────────────────────────────────────────────────────────────

def analyze(session_id, upload_dir):
    st     = state_svc.get(session_id, upload_dir)
    images = st['images']
    if not images:
        return {'series': [], 'images': []}

    n         = len(images)
    filenames = [img['filename'] for img in images]
    hashes, chashes, dims, times = [], [], [], []

    for img in images:
        path = os.path.join(upload_dir, session_id, img['original'])
        ph, ch, d, ts = _features(path)
        hashes.append(ph)
        chashes.append(ch)
        dims.append(d)
        times.append(ts)

    # Build connected components with union-find (proper single-linkage)
    parent = _make_uf(n)
    for i in range(n):
        for j in range(i + 1, n):
            if _same_series(i, j, hashes, chashes, times, dims, filenames):
                _union(parent, i, j)

    # Group indices by root
    groups: dict[int, list[int]] = {}
    for i in range(n):
        groups.setdefault(_find(parent, i), []).append(i)

    series_list = []
    for gid, (_, indices) in enumerate(sorted(groups.items()), start=1):
        indices.sort(key=lambda i: filenames[i])
        img_ids = [images[idx]['id'] for idx in indices]
        name    = f'系列 {gid}' if len(img_ids) > 1 else '未配對圖片'
        series_list.append({
            'id':        f's{gid}',
            'name':      name,
            'crop':      {'top': 0, 'bottom': 0, 'left': 0, 'right': 0},
            'image_ids': img_ids,
        })

    id_to_series = {
        iid: s['id']
        for s in series_list
        for iid in s['image_ids']
    }
    for img in images:
        img['series_id'] = id_to_series.get(img['id'])

    st['series'] = series_list
    st['images'] = images
    state_svc.save(session_id, upload_dir, st)
    return {'series': series_list, 'images': images}


def update_assignment(session_id, series_data, upload_dir):
    st        = state_svc.get(session_id, upload_dir)
    old_crops = {s['id']: s.get('crop', {}) for s in st['series']}
    for s in series_data:
        if 'crop' not in s or s['crop'] is None:
            s['crop'] = old_crops.get(s['id'], {'top': 0, 'bottom': 0, 'left': 0, 'right': 0})

    st['series'] = series_data

    id_to_series = {
        iid: s['id']
        for s in series_data
        for iid in s.get('image_ids', [])
    }
    for img in st['images']:
        img['series_id'] = id_to_series.get(img['id'])

    state_svc.save(session_id, upload_dir, st)
    return {'ok': True, 'series': st['series']}

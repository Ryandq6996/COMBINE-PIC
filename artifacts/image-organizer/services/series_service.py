import os
import imagehash
from PIL import Image
from services import state as state_svc

THRESHOLD = 18  # pHash distance ≤ this → same series


def analyze(session_id, upload_dir):
    st = state_svc.get(session_id, upload_dir)
    images = st['images']
    if not images:
        return {'series': [], 'images': []}

    hashes = []
    for img in images:
        path = os.path.join(upload_dir, session_id, img['original'])
        try:
            h = imagehash.phash(Image.open(path))
        except Exception:
            h = None
        hashes.append(h)

    n = len(images)
    assigned = [-1] * n
    gid_counter = 1

    for i in range(n):
        if assigned[i] != -1:
            continue
        assigned[i] = gid_counter
        if hashes[i] is not None:
            for j in range(i + 1, n):
                if assigned[j] == -1 and hashes[j] is not None:
                    if hashes[i] - hashes[j] <= THRESHOLD:
                        assigned[j] = gid_counter
        gid_counter += 1

    groups = {}
    for i, gid in enumerate(assigned):
        groups.setdefault(gid, []).append(i)

    series_list = []
    for gid, indices in sorted(groups.items()):
        indices.sort(key=lambda i: images[i]['filename'])
        img_ids = [images[idx]['id'] for idx in indices]
        name = f'系列 {gid}' if len(img_ids) > 1 else '未配對圖片'
        series_list.append({
            'id': f's{gid}',
            'name': name,
            'crop': {'top': 0, 'bottom': 0, 'left': 0, 'right': 0},
            'image_ids': img_ids,
        })

    id_to_series = {}
    for s in series_list:
        for iid in s['image_ids']:
            id_to_series[iid] = s['id']

    for img in images:
        img['series_id'] = id_to_series.get(img['id'])

    st['series'] = series_list
    st['images'] = images
    state_svc.save(session_id, upload_dir, st)
    return {'series': series_list, 'images': images}


def update_assignment(session_id, series_data, upload_dir):
    st = state_svc.get(session_id, upload_dir)
    old_crops = {s['id']: s.get('crop', {}) for s in st['series']}
    for s in series_data:
        if 'crop' not in s or s['crop'] is None:
            s['crop'] = old_crops.get(s['id'], {'top': 0, 'bottom': 0, 'left': 0, 'right': 0})

    st['series'] = series_data

    id_to_series = {}
    for s in series_data:
        for iid in s.get('image_ids', []):
            id_to_series[iid] = s['id']
    for img in st['images']:
        img['series_id'] = id_to_series.get(img['id'])

    state_svc.save(session_id, upload_dir, st)
    return {'ok': True, 'series': st['series']}

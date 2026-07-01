import os
from PIL import Image
from services import state as state_svc


def set_crop(session_id, series_id, crop, upload_dir):
    st = state_svc.get(session_id, upload_dir)
    for s in st['series']:
        if s['id'] == series_id:
            s['crop'] = crop
            break
    state_svc.save(session_id, upload_dir, st)
    return {'ok': True}


def apply_all(session_id, upload_dir):
    st = state_svc.get(session_id, upload_dir)
    cropped_dir = os.path.join(upload_dir, session_id, 'cropped')
    os.makedirs(cropped_dir, exist_ok=True)

    series_crop = {s['id']: s.get('crop', {}) for s in st['series']}
    zero_crop = {'top': 0, 'bottom': 0, 'left': 0, 'right': 0}

    updated = []
    for img in st['images']:
        crop = series_crop.get(img.get('series_id'), zero_crop) or zero_crop
        src = os.path.join(upload_dir, session_id, img['original'])
        dst_name = os.path.basename(img['original'])
        dst = os.path.join(cropped_dir, dst_name)
        try:
            with Image.open(src) as pil:
                pil = pil.convert('RGB')
                w, h = pil.size
                t = max(0, int(crop.get('top', 0)))
                b = max(0, int(crop.get('bottom', 0)))
                l = max(0, int(crop.get('left', 0)))
                r = max(0, int(crop.get('right', 0)))
                box = (l, t, max(l + 1, w - r), max(t + 1, h - b))
                pil.crop(box).save(dst, 'JPEG', quality=92)
            img['cropped'] = f'cropped/{dst_name}'
        except Exception:
            img['cropped'] = img['original']
        updated.append({'id': img['id'], 'cropped': img['cropped']})

    state_svc.save(session_id, upload_dir, st)
    return {'updated': len(updated), 'images': updated}

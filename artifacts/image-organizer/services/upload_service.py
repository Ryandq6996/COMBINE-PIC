import os
import uuid
from PIL import Image
from services import state as state_svc

ALLOWED = {'.png', '.jpg', '.jpeg'}


def save_uploads(session_id, files, upload_dir):
    orig_dir = os.path.join(upload_dir, session_id, 'originals')
    thumb_dir = os.path.join(upload_dir, session_id, 'thumbs')
    os.makedirs(orig_dir, exist_ok=True)
    os.makedirs(thumb_dir, exist_ok=True)

    st = state_svc.get(session_id, upload_dir)
    saved = []

    for f in files:
        ext = os.path.splitext(f.filename)[1].lower()
        if ext not in ALLOWED:
            continue
        img_id = uuid.uuid4().hex[:12]
        safe_name = f'{img_id}{ext}'
        orig_path = os.path.join(orig_dir, safe_name)
        f.save(orig_path)

        thumb_path = os.path.join(thumb_dir, safe_name)
        _make_thumb(orig_path, thumb_path)

        try:
            with Image.open(orig_path) as img:
                w, h = img.size
        except Exception:
            w, h = 0, 0

        record = {
            'id': img_id,
            'original': f'originals/{safe_name}',
            'thumb': f'thumbs/{safe_name}',
            'cropped': None,
            'series_id': None,
            'order': len(st['images']) + len(saved),
            'filename': f.filename,
            'width': w,
            'height': h,
        }
        saved.append(record)

    st['images'].extend(saved)
    state_svc.save(session_id, upload_dir, st)

    return {
        'saved': len(saved),
        'total': len(st['images']),
        'images': saved,
    }


def _make_thumb(src, dst, max_w=280):
    try:
        with Image.open(src) as img:
            img = img.convert('RGB')
            ratio = max_w / img.width
            h = max(1, int(img.height * ratio))
            img = img.resize((max_w, h), Image.LANCZOS)
            img.save(dst, 'JPEG', quality=75)
    except Exception:
        pass

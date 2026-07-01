import os
import json

_TEMPLATE = {
    'stage': 1,
    'images': [],
    'series': [],
    'sort_order': [],
    'layout_pages': [],
    'images_per_page': 4,
}


def init_state(session_id, upload_dir):
    for sub in ('originals', 'thumbs', 'cropped', 'layout', 'export'):
        os.makedirs(os.path.join(upload_dir, session_id, sub), exist_ok=True)
    _write(session_id, upload_dir, dict(_TEMPLATE))
    return get(session_id, upload_dir)


def get(session_id, upload_dir):
    p = _path(session_id, upload_dir)
    with open(p, encoding='utf-8') as f:
        return json.load(f)


def save(session_id, upload_dir, state):
    _write(session_id, upload_dir, state)


def _path(session_id, upload_dir):
    return os.path.join(upload_dir, session_id, 'state.json')


def _write(session_id, upload_dir, state):
    with open(_path(session_id, upload_dir), 'w', encoding='utf-8') as f:
        json.dump(state, f, ensure_ascii=False, indent=2)

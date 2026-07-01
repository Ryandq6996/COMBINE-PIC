import os
from PIL import Image
from services import state as state_svc

PAGE_W = 2400
PADDING = 48
GAP = 24
BG = (248, 248, 248)

_GRID = {1: (1, 1), 2: (2, 1), 3: (3, 1), 4: (2, 2), 5: (5, 1), 6: (3, 2), 7: (7, 1), 8: (4, 2), 9: (3, 3), 10: (5, 2)}


def generate(session_id, images_per_page, upload_dir, image_ids=None):
    st = state_svc.get(session_id, upload_dir)
    layout_dir = os.path.join(upload_dir, session_id, 'layout')
    os.makedirs(layout_dir, exist_ok=True)

    if image_ids:
        id_to_check = {img['id'] for img in st['images']}
        order = [iid for iid in image_ids if iid in id_to_check]
    else:
        order = st.get('sort_order') or [img['id'] for img in st['images']]
    id_to_img = {img['id']: img for img in st['images']}

    def src_path(img):
        rel = img.get('cropped') or img['original']
        return os.path.join(upload_dir, session_id, rel)

    ordered = [id_to_img[iid] for iid in order if iid in id_to_img]
    cols, rows = _GRID.get(images_per_page, (2, 2))
    pages_raw = [ordered[i:i + images_per_page]
                 for i in range(0, len(ordered), images_per_page)]

    page_rels = []
    for idx, page_imgs in enumerate(pages_raw):
        srcs = [src_path(img) for img in page_imgs]
        out = os.path.join(layout_dir, f'page_{idx + 1:03d}.jpg')
        _render_page(srcs, cols, rows, out)
        page_rels.append(f'layout/page_{idx + 1:03d}.jpg')

    st['layout_pages'] = page_rels
    st['images_per_page'] = images_per_page
    state_svc.save(session_id, upload_dir, st)

    return {
        'total_pages': len(page_rels),
        'pages': page_rels,
        'images_per_page': images_per_page,
    }


def _render_page(src_paths, cols, rows, out_path):
    cell_w = (PAGE_W - 2 * PADDING - (cols - 1) * GAP) // cols

    pils = []
    for p in src_paths:
        try:
            pils.append(Image.open(p).convert('RGB'))
        except Exception:
            pils.append(None)

    max_ratio = max(
        (pil.height / pil.width for pil in pils if pil),
        default=4 / 3
    )
    cell_h = max(1, int(cell_w * max_ratio))
    page_h = 2 * PADDING + rows * cell_h + (rows - 1) * GAP

    canvas = Image.new('RGB', (PAGE_W, page_h), BG)

    for i, pil in enumerate(pils):
        if pil is None:
            continue
        col = i % cols
        row = i // cols
        x = PADDING + col * (cell_w + GAP)
        y = PADDING + row * (cell_h + GAP)

        ir = pil.width / pil.height
        cr = cell_w / cell_h
        if ir > cr:
            nw, nh = cell_w, max(1, int(cell_w / ir))
        else:
            nh, nw = cell_h, max(1, int(cell_h * ir))

        resized = pil.resize((nw, nh), Image.LANCZOS)
        ox = (cell_w - nw) // 2
        oy = (cell_h - nh) // 2
        canvas.paste(resized, (x + ox, y + oy))

    canvas.save(out_path, 'JPEG', quality=90)

import os
from PIL import Image
from services import state as state_svc

PAGE_W = 2400
PADDING = 48
GAP = 24
BG = (248, 248, 248)

# Each value is a list of per-row column counts (irregular grids supported)
_LAYOUTS = {
    1:  [1],
    2:  [2],
    3:  [3],
    4:  [2, 2],
    5:  [2, 3],
    6:  [3, 3],
    7:  [3, 4],
    8:  [4, 4],
    9:  [3, 3, 3],
    10: [3, 3, 4],
    11: [3, 4, 4],
    12: [4, 4, 4],
}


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
    row_layout = _LAYOUTS.get(images_per_page, [2, 2])
    pages_raw = [ordered[i:i + images_per_page]
                 for i in range(0, len(ordered), images_per_page)]

    page_rels = []
    for idx, page_imgs in enumerate(pages_raw):
        srcs = [src_path(img) for img in page_imgs]
        out = os.path.join(layout_dir, f'page_{idx + 1:03d}.jpg')
        _render_page(srcs, row_layout, out)
        page_rels.append(f'layout/page_{idx + 1:03d}.jpg')

    st['layout_pages'] = page_rels
    st['images_per_page'] = images_per_page
    state_svc.save(session_id, upload_dir, st)

    return {
        'total_pages': len(page_rels),
        'pages': page_rels,
        'images_per_page': images_per_page,
    }


def _render_page(src_paths, row_layout, out_path):
    # Cell width derived from the widest row
    max_cols = max(row_layout)
    cell_w = (PAGE_W - 2 * PADDING - (max_cols - 1) * GAP) // max_cols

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
    num_rows = len(row_layout)
    page_h = 2 * PADDING + num_rows * cell_h + (num_rows - 1) * GAP

    canvas = Image.new('RGB', (PAGE_W, page_h), BG)

    img_idx = 0
    for row_i, num_in_row in enumerate(row_layout):
        y = PADDING + row_i * (cell_h + GAP)
        # Center rows that have fewer columns than max_cols
        row_w = num_in_row * cell_w + (num_in_row - 1) * GAP
        x_start = (PAGE_W - row_w) // 2
        for col_i in range(num_in_row):
            if img_idx >= len(pils):
                break
            pil = pils[img_idx]
            img_idx += 1
            if pil is None:
                continue
            x = x_start + col_i * (cell_w + GAP)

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

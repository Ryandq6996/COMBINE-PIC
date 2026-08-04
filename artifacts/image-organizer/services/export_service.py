import os
import zipfile
from PIL import Image
from services import state as state_svc


def export_png_zip(session_id, upload_dir):
    st = state_svc.get(session_id, upload_dir)
    export_dir = os.path.join(upload_dir, session_id, 'export')
    os.makedirs(export_dir, exist_ok=True)

    # 取第一個非空系列名作為檔名
    series_list = st.get('series', [])
    raw_name = ''
    for s in series_list:
        raw_name = (s.get('name') or '').strip()
        if raw_name:
            break
    safe_name = ''.join(c for c in raw_name if c.isalnum() or c in '-_')[:40]
    zip_name = f'併-{safe_name}' if safe_name else '併圖縮排'

    zip_path = os.path.join(export_dir, 'pages.zip')
    with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as zf:
        for rel in st.get('layout_pages', []):
            full = os.path.join(upload_dir, session_id, rel)
            if os.path.isfile(full):
                zf.write(full, os.path.basename(full))
    return {'zip_path': zip_path, 'zip_name': zip_name}


def export_pdf(session_id, upload_dir):
    st = state_svc.get(session_id, upload_dir)
    export_dir = os.path.join(upload_dir, session_id, 'export')
    os.makedirs(export_dir, exist_ok=True)

    pdf_path = os.path.join(export_dir, 'export.pdf')
    rels = st.get('layout_pages', [])
    if not rels:
        raise ValueError('尚未產生排版頁面')

    pages = []
    for rel in rels:
        full = os.path.join(upload_dir, session_id, rel)
        if os.path.isfile(full):
            pages.append(Image.open(full).convert('RGB'))

    if not pages:
        raise ValueError('找不到排版頁面')

    pages[0].save(
        pdf_path,
        save_all=True,
        append_images=pages[1:],
        resolution=150,
    )
    return {'pdf_path': pdf_path}


def export_series_zip(session_id, series_id, upload_dir):
    """Zip the cropped (or original) images for a single series."""
    st = state_svc.get(session_id, upload_dir)
    export_dir = os.path.join(upload_dir, session_id, 'export')
    os.makedirs(export_dir, exist_ok=True)

    series = next((s for s in st.get('series', []) if s['id'] == series_id), None)
    if not series:
        raise ValueError('找不到系列')

    id_to_img = {img['id']: img for img in st['images']}
    series_name = series.get('name', '系列').strip() or '系列'
    # safe name for the zip file on disk (keep unicode letters/digits, strip problematic chars)
    safe_name = ''.join(c for c in series_name if c.isalnum() or c in '-_')[:40] or series_id
    zip_path = os.path.join(export_dir, f'{safe_name}.zip')

    written = 0
    with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as zf:
        for img_id in series.get('image_ids', []):
            img = id_to_img.get(img_id)
            if not img:
                continue
            rel = img.get('cropped') or img.get('original')
            if not rel:
                continue
            full = os.path.join(upload_dir, session_id, rel)
            if os.path.isfile(full):
                ext = os.path.splitext(rel)[1].lower() or '.png'
                # Name each file: 人體01.png, 人體02.png, …
                arc_name = f'{series_name}{written + 1:02d}{ext}'
                zf.write(full, arc_name)
                written += 1

    return {'zip_path': zip_path, 'count': written, 'name': safe_name}

import os
import zipfile
from services import state as state_svc
from services import layout_service


def quickmerge(session_id, series_list, upload_dir):
    """
    series_list: [{'series_id': str, 'ipp': int}, ...]
    Generates layout pages per series and packages them into one ZIP.
    """
    st = state_svc.get(session_id, upload_dir)
    id_to_series = {s['id']: s for s in st.get('series', [])}
    id_to_img    = {img['id']: img for img in st.get('images', [])}

    export_dir = os.path.join(upload_dir, session_id, 'export')
    qm_dir     = os.path.join(upload_dir, session_id, 'quicklayout')
    os.makedirs(export_dir, exist_ok=True)
    os.makedirs(qm_dir, exist_ok=True)

    # Build ZIP filename from series names
    active = [item for item in series_list
              if int(item.get('ipp', 0)) > 0 and item.get('series_id')]
    names = []
    for item in active:
        s = id_to_series.get(item['series_id'], {})
        n = (s.get('name') or '').strip()
        if n:
            names.append(n)

    if len(names) == 1:
        safe = ''.join(c for c in names[0] if c.isalnum() or c in '-_')[:40]
        zip_name = f'併-{safe}' if safe else '快速併圖'
    elif names:
        joined = '、'.join(names)
        safe = ''.join(c for c in joined if c.isalnum() or c in '-_、')[:60]
        zip_name = f'併-{safe}' if safe else '快速併圖'
    else:
        zip_name = '快速併圖'

    zip_path = os.path.join(export_dir, 'quickmerge.zip')

    all_pages = []  # [{series_name, files:[rel_path, ...]}]

    with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as zf:
        for item in active:
            sid = item['series_id']
            ipp = max(1, min(12, int(item.get('ipp', 4))))
            series = id_to_series.get(sid)
            if not series:
                continue

            series_name = (series.get('name') or '系列').strip() or '系列'
            # Prefer image_ids from request (reflects client-side reorder)
            img_ids = item.get('image_ids') or series.get('image_ids', [])
            imgs = [id_to_img[i] for i in img_ids if i in id_to_img]
            if not imgs:
                continue

            s_dir = os.path.join(qm_dir, sid)
            os.makedirs(s_dir, exist_ok=True)

            row_layout = layout_service._LAYOUTS.get(ipp, [2, 2])
            chunks = [imgs[i:i + ipp] for i in range(0, len(imgs), ipp)]

            series_files = []
            for p_idx, chunk in enumerate(chunks):
                srcs = []
                for img in chunk:
                    rel = img.get('cropped') or img.get('original')
                    if rel:
                        srcs.append(os.path.join(upload_dir, session_id, rel))
                if not srcs:
                    continue

                fname = (f'{series_name}.jpg' if len(chunks) == 1
                         else f'{series_name}_{p_idx + 1}.jpg')
                out   = os.path.join(s_dir, fname)
                layout_service._render_page(srcs, row_layout, out)
                zf.write(out, fname)
                series_files.append(f'quicklayout/{sid}/{fname}')

            if series_files:
                all_pages.append({'series_name': series_name, 'files': series_files})

    return {'zip_path': zip_path, 'zip_name': zip_name, 'pages': all_pages}

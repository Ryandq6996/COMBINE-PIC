import os
import zipfile
from PIL import Image
from services import state as state_svc


def export_png_zip(session_id, upload_dir):
    st = state_svc.get(session_id, upload_dir)
    export_dir = os.path.join(upload_dir, session_id, 'export')
    os.makedirs(export_dir, exist_ok=True)

    zip_path = os.path.join(export_dir, 'pages.zip')
    with zipfile.ZipFile(zip_path, 'w', zipfile.ZIP_DEFLATED) as zf:
        for rel in st.get('layout_pages', []):
            full = os.path.join(upload_dir, session_id, rel)
            if os.path.isfile(full):
                zf.write(full, os.path.basename(full))
    return {'zip_path': zip_path}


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

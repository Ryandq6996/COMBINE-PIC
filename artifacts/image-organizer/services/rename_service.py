import os
import re
import shutil
import zipfile
from config import OUTPUT_FOLDER, UPLOAD_FOLDER


ILLEGAL_CHARS = r'[\\/:*?"<>|]'
MAX_NAME_LENGTH = 60


def _safe_src(path, session_id):
    allowed_dir = os.path.realpath(os.path.join(UPLOAD_FOLDER, session_id))
    real_path = os.path.realpath(path)
    if not real_path.startswith(allowed_dir + os.sep) and real_path != allowed_dir:
        raise ValueError(f"Path traversal attempt rejected: {path}")
    return real_path


def sanitize_filename(text):
    name = re.sub(ILLEGAL_CHARS, "", text)
    name = re.sub(r"\s+", "_", name.strip())
    name = name.strip("._")
    if len(name) > MAX_NAME_LENGTH:
        name = name[:MAX_NAME_LENGTH]
    return name or "unnamed"


def generate_new_name(ocr_text, original_ext):
    if not ocr_text or ocr_text.startswith("OCR錯誤"):
        return None
    clean = sanitize_filename(ocr_text)
    return f"{clean}{original_ext}"


def rename_files(ocr_results, session_id):
    out_dir = os.path.join(OUTPUT_FOLDER, session_id, "renamed")
    os.makedirs(out_dir, exist_ok=True)

    used_names = {}
    renamed = []

    for item in ocr_results:
        try:
            src = _safe_src(item["path"], session_id)
        except ValueError:
            continue
        _, ext = os.path.splitext(src)
        ext = ext.lower()

        new_name = generate_new_name(item.get("ocr_text", ""), ext)
        if not new_name:
            new_name = os.path.basename(src)

        if new_name in used_names:
            used_names[new_name] += 1
            base, file_ext = os.path.splitext(new_name)
            new_name = f"{base}_{used_names[new_name]}{file_ext}"
        else:
            used_names[new_name] = 1

        dst = os.path.join(out_dir, new_name)
        shutil.copy2(src, dst)
        renamed.append({
            "original": os.path.basename(src),
            "renamed": new_name,
            "path": dst,
        })

    return renamed


def create_zip(renamed_files, session_id):
    zip_path = os.path.join(OUTPUT_FOLDER, session_id, "renamed_images.zip")
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for item in renamed_files:
            zf.write(item["path"], item["renamed"])
    return zip_path

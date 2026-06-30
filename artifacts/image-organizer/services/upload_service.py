import os
import uuid
from werkzeug.utils import secure_filename
from config import UPLOAD_FOLDER, ALLOWED_EXTENSIONS


def allowed_file(filename):
    return "." in filename and filename.rsplit(".", 1)[1].lower() in ALLOWED_EXTENSIONS


def save_uploaded_files(files, session_id):
    session_dir = os.path.join(UPLOAD_FOLDER, session_id)
    os.makedirs(session_dir, exist_ok=True)

    saved = []
    errors = []

    for file in files:
        if file.filename == "":
            continue
        if not allowed_file(file.filename):
            errors.append(f"{file.filename}: 不支援的格式（僅 PNG/JPG/JPEG）")
            continue

        original_name = secure_filename(file.filename)
        save_path = os.path.join(session_dir, original_name)

        if os.path.exists(save_path):
            base, ext = os.path.splitext(original_name)
            original_name = f"{base}_{uuid.uuid4().hex[:6]}{ext}"
            save_path = os.path.join(session_dir, original_name)

        file.save(save_path)
        saved.append({
            "original_name": original_name,
            "path": save_path,
        })

    return {"session_id": session_id, "files": saved, "errors": errors}


def new_session_id():
    return uuid.uuid4().hex


def list_session_files(session_id, folder=None):
    base = folder or UPLOAD_FOLDER
    session_dir = os.path.join(base, session_id)
    if not os.path.exists(session_dir):
        return []
    return sorted([
        os.path.join(session_dir, f)
        for f in os.listdir(session_dir)
        if f.lower().endswith(tuple(ALLOWED_EXTENSIONS))
    ])

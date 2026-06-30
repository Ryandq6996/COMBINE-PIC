import os
import zipfile


def create_zip_from_paths(paths, session_id, output_folder, zip_name="export.zip"):
    zip_path = os.path.join(output_folder, session_id, zip_name)
    os.makedirs(os.path.dirname(zip_path), exist_ok=True)
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for path in paths:
            zf.write(path, os.path.basename(path))
    return zip_path


def cleanup_session(session_id, upload_folder, output_folder):
    import shutil
    for folder in [upload_folder, output_folder]:
        session_dir = os.path.join(folder, session_id)
        if os.path.exists(session_dir):
            shutil.rmtree(session_dir)

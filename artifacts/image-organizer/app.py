import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from flask import Flask, request, jsonify, send_file, render_template
import config
from services.upload_service import save_uploaded_files, new_session_id, list_session_files
from services.ocr_service import ocr_batch, check_ocr_available
from services.rename_service import rename_files, create_zip
from services.image_similarity import analyze_and_package
from services.image_merge import merge_and_save

app = Flask(__name__)
app.config["MAX_CONTENT_LENGTH"] = config.MAX_CONTENT_LENGTH
app.config["UPLOAD_FOLDER"] = config.UPLOAD_FOLDER


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/health")
def health():
    ocr_status = check_ocr_available()
    ok = ocr_status["tesseract_ok"]
    return jsonify({
        "status": "ok" if ok else "degraded",
        "ocr": ocr_status,
    }), 200 if ok else 503


@app.route("/api/upload", methods=["POST"])
def upload():
    files = request.files.getlist("images")
    if not files or all(f.filename == "" for f in files):
        return jsonify({"error": "請選擇至少一張圖片"}), 400

    session_id = new_session_id()
    result = save_uploaded_files(files, session_id)
    return jsonify({
        "session_id": session_id,
        "count": len(result["files"]),
        "files": [f["original_name"] for f in result["files"]],
        "errors": result["errors"],
    })


@app.route("/api/ocr", methods=["POST"])
def ocr():
    data = request.get_json()
    session_id = data.get("session_id")
    if not session_id:
        return jsonify({"error": "缺少 session_id"}), 400

    file_paths = list_session_files(session_id)
    if not file_paths:
        return jsonify({"error": "找不到上傳的圖片，請重新上傳"}), 404

    ocr_results = ocr_batch(file_paths)
    safe_results = [
        {"filename": item["filename"], "ocr_text": item["ocr_text"]}
        for item in ocr_results
    ]
    return jsonify({"results": safe_results})


@app.route("/api/rename", methods=["POST"])
def rename():
    data = request.get_json()
    session_id = data.get("session_id")
    client_results = data.get("ocr_results")
    if not session_id or not client_results:
        return jsonify({"error": "缺少必要參數"}), 400

    server_paths = list_session_files(session_id)
    if not server_paths:
        return jsonify({"error": "找不到上傳的圖片，請重新上傳"}), 404

    path_map = {os.path.basename(p): p for p in server_paths}

    safe_results = []
    for item in client_results:
        fname = os.path.basename(str(item.get("filename", "")))
        if fname not in path_map:
            continue
        safe_results.append({
            "path": path_map[fname],
            "filename": fname,
            "ocr_text": str(item.get("ocr_text", "")),
        })

    renamed = rename_files(safe_results, session_id)
    zip_path = create_zip(renamed, session_id)

    return jsonify({
        "renamed_files": renamed,
        "download_token": session_id,
    })


@app.route("/api/download/renamed/<session_id>")
def download_renamed(session_id):
    zip_path = os.path.join(config.OUTPUT_FOLDER, session_id, "renamed_images.zip")
    if not os.path.exists(zip_path):
        return jsonify({"error": "檔案不存在，請重新執行"}), 404
    return send_file(zip_path, as_attachment=True, download_name="重新命名圖片.zip")


@app.route("/api/upload-stage2", methods=["POST"])
def upload_stage2():
    files = request.files.getlist("images")
    if not files or all(f.filename == "" for f in files):
        return jsonify({"error": "請選擇至少一張圖片"}), 400

    session_id = new_session_id()
    result = save_uploaded_files(files, session_id)
    return jsonify({
        "session_id": session_id,
        "count": len(result["files"]),
        "files": [f["original_name"] for f in result["files"]],
        "errors": result["errors"],
    })


@app.route("/api/analyze", methods=["POST"])
def analyze():
    data = request.get_json()
    session_id = data.get("session_id")
    if not session_id:
        return jsonify({"error": "缺少 session_id"}), 400

    file_paths = list_session_files(session_id)
    if not file_paths:
        return jsonify({"error": "找不到上傳的圖片，請重新上傳"}), 404

    result = analyze_and_package(file_paths, session_id)
    return jsonify({
        "groups": result["groups"],
        "download_token": session_id,
    })


@app.route("/api/download/grouped/<session_id>")
def download_grouped(session_id):
    zip_path = os.path.join(config.OUTPUT_FOLDER, session_id, "grouped_images.zip")
    if not os.path.exists(zip_path):
        return jsonify({"error": "檔案不存在，請重新執行"}), 404
    return send_file(zip_path, as_attachment=True, download_name="分組圖片.zip")


@app.route("/api/upload-stage3", methods=["POST"])
def upload_stage3():
    files = request.files.getlist("images")
    if not files or all(f.filename == "" for f in files):
        return jsonify({"error": "請選擇至少一張圖片"}), 400

    session_id = new_session_id()
    result = save_uploaded_files(files, session_id)
    return jsonify({
        "session_id": session_id,
        "count": len(result["files"]),
        "files": [f["original_name"] for f in result["files"]],
        "errors": result["errors"],
    })


@app.route("/api/merge", methods=["POST"])
def merge():
    data = request.get_json()
    session_id = data.get("session_id")
    if not session_id:
        return jsonify({"error": "缺少 session_id"}), 400

    file_paths = list_session_files(session_id)
    if not file_paths:
        return jsonify({"error": "找不到上傳的圖片，請重新上傳"}), 404

    layout = data.get("layout", "vertical")
    png_path, pdf_path, order = merge_and_save(file_paths, session_id, config.OUTPUT_FOLDER, layout=layout)
    if not png_path:
        return jsonify({"error": "合併失敗，請確認圖片格式"}), 500

    return jsonify({
        "order": order,
        "download_token": session_id,
    })


@app.route("/api/download/merged/<session_id>/<format>")
def download_merged(session_id, format):
    if format not in ("png", "pdf"):
        return jsonify({"error": "格式錯誤"}), 400

    filename = "merged.png" if format == "png" else "merged.pdf"
    file_path = os.path.join(config.OUTPUT_FOLDER, session_id, "merged", filename)
    if not os.path.exists(file_path):
        return jsonify({"error": "檔案不存在，請重新執行合併"}), 404

    download_name = "合併長圖.png" if format == "png" else "合併文件.pdf"
    return send_file(file_path, as_attachment=True, download_name=download_name)


@app.errorhandler(413)
def too_large(e):
    return jsonify({"error": "檔案總大小超過限制（最大 200MB）"}), 413


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=config.PORT, debug=config.DEBUG, threaded=True)

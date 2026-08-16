import os
import uuid
from flask import Flask, request, jsonify, send_file, render_template

from services import state as state_svc
from services import upload_service, series_service, crop_service, sort_service, layout_service, export_service, quickmerge_service

app = Flask(__name__)
app.config['MAX_CONTENT_LENGTH'] = 500 * 1024 * 1024

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
UPLOAD_DIR = os.path.join(BASE_DIR, 'uploads')
os.makedirs(UPLOAD_DIR, exist_ok=True)


@app.route('/')
def index():
    from flask import make_response
    resp = make_response(render_template('index.html'))
    resp.headers['Cache-Control'] = 'no-store, no-cache, must-revalidate'
    resp.headers['Pragma'] = 'no-cache'
    return resp


@app.route('/api/session/clear', methods=['POST'])
def clear_session():
    import shutil
    data = request.get_json() or {}
    sid = data.get('session_id', '')
    if sid:
        session_dir = os.path.join(UPLOAD_DIR, sid)
        if os.path.isdir(session_dir):
            shutil.rmtree(session_dir, ignore_errors=True)
    return jsonify({'ok': True})


@app.route('/api/session/new', methods=['POST'])
def new_session():
    sid = uuid.uuid4().hex
    os.makedirs(os.path.join(UPLOAD_DIR, sid), exist_ok=True)
    state_svc.init_state(sid, UPLOAD_DIR)
    return jsonify({'session_id': sid})


@app.route('/api/upload', methods=['POST'])
def upload():
    sid = request.form.get('session_id')
    files = request.files.getlist('images')
    if not sid or not files:
        return jsonify({'error': 'missing session_id or files'}), 400
    result = upload_service.save_uploads(sid, files, UPLOAD_DIR)
    return jsonify(result)


@app.route('/api/series/analyze', methods=['POST'])
def analyze_series():
    data = request.get_json()
    result = series_service.analyze(data['session_id'], UPLOAD_DIR)
    return jsonify(result)


@app.route('/api/series/update', methods=['POST'])
def update_series():
    data = request.get_json()
    result = series_service.update_assignment(
        data['session_id'], data['series'], UPLOAD_DIR)
    return jsonify(result)


@app.route('/api/crop/set', methods=['POST'])
def set_crop():
    data = request.get_json()
    result = crop_service.set_crop(
        data['session_id'], data['series_id'], data['crop'], UPLOAD_DIR)
    return jsonify(result)


@app.route('/api/crop/apply', methods=['POST'])
def apply_crop():
    data = request.get_json()
    result = crop_service.apply_all(data['session_id'], UPLOAD_DIR)
    return jsonify(result)


@app.route('/api/sort/suggest', methods=['POST'])
def suggest_sort():
    data = request.get_json()
    result = sort_service.suggest_order(data['session_id'], UPLOAD_DIR)
    return jsonify(result)


@app.route('/api/sort/save', methods=['POST'])
def save_sort():
    data = request.get_json()
    result = sort_service.save_order(
        data['session_id'], data['order'], UPLOAD_DIR)
    return jsonify(result)


@app.route('/api/layout/generate', methods=['POST'])
def generate_layout():
    data = request.get_json()
    result = layout_service.generate(
        data['session_id'],
        int(data.get('images_per_page', 4)),
        UPLOAD_DIR,
        image_ids=data.get('image_ids'))
    return jsonify(result)


@app.route('/api/quickmerge', methods=['POST'])
def quickmerge():
    data = request.get_json()
    try:
        result = quickmerge_service.quickmerge(
            data['session_id'], data['series'], UPLOAD_DIR)
        return jsonify({
            'zip_name': result['zip_name'],
            'pages':    result['pages'],
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 400


@app.route('/api/quickmerge/download')
def quickmerge_download():
    sid      = request.args.get('session_id', '')
    zip_name = request.args.get('name', '快速併圖').strip()
    zip_path = os.path.join(UPLOAD_DIR, sid, 'export', 'quickmerge.zip')
    if not os.path.isfile(zip_path):
        return jsonify({'error': 'not found'}), 404
    return send_file(zip_path, as_attachment=True,
                     download_name=f'{zip_name}.zip',
                     mimetype='application/zip')


@app.route('/api/export/png')
def export_png():
    sid = request.args.get('session_id')
    name = request.args.get('name', '').strip()
    result = export_service.export_png_zip(sid, UPLOAD_DIR)
    zip_name = f'併-{name}' if name else result['zip_name']
    return send_file(result['zip_path'], as_attachment=True, download_name=f"{zip_name}.zip")


@app.route('/api/export/series_zip')
def export_series_zip():
    session_id = request.args.get('session_id')
    series_id  = request.args.get('series_id')
    if not session_id or not series_id:
        return jsonify({'error': 'missing params'}), 400
    try:
        result = export_service.export_series_zip(session_id, series_id, UPLOAD_DIR)
        return send_file(
            result['zip_path'],
            as_attachment=True,
            download_name=f"{result['name']}.zip",
            mimetype='application/zip'
        )
    except Exception as e:
        return jsonify({'error': str(e)}), 400


@app.route('/api/export/pdf')
def export_pdf():
    sid = request.args.get('session_id')
    result = export_service.export_pdf(sid, UPLOAD_DIR)
    return send_file(result['pdf_path'], as_attachment=True, download_name='export.pdf')


@app.route('/api/image/<session_id>/<path:rel_path>')
def serve_image(session_id, rel_path):
    full = os.path.join(UPLOAD_DIR, session_id, rel_path)
    if not os.path.isfile(full):
        return '', 404
    if request.args.get('dl'):
        return send_file(full, as_attachment=True,
                         download_name=os.path.basename(full))
    return send_file(full)


if __name__ == '__main__':
    port = int(os.environ.get('PORT', 8000))
    app.run(host='0.0.0.0', port=port, debug=False, threaded=True)

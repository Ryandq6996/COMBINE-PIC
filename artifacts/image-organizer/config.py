import os

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

UPLOAD_FOLDER = os.path.join(BASE_DIR, "uploads")
OUTPUT_FOLDER = os.path.join(BASE_DIR, "outputs")

ALLOWED_EXTENSIONS = {"png", "jpg", "jpeg"}

MAX_CONTENT_LENGTH = 200 * 1024 * 1024

PORT = int(os.environ.get("PORT", 8000))
DEBUG = os.environ.get("FLASK_DEBUG", "false").lower() == "true"

for folder in [UPLOAD_FOLDER, OUTPUT_FOLDER]:
    os.makedirs(folder, exist_ok=True)

# AI 圖片整理平台

一個以 Python Flask 開發的網頁應用，協助使用者批次整理大量圖片。

## Run & Operate

- `cd artifacts/image-organizer && python app.py` — 本地啟動 Flask（port 8000）
- Workflow "Start application" 使用上方指令自動啟動
- `pnpm --filter @workspace/api-server run dev` — 啟動 Node.js API server（port 5000，原始基礎架構）

## Stack

- **Flask 3.x** — Python 後端
- **Tesseract + pytesseract** — OCR 文字辨識（支援繁體中文 chi_tra + eng）
- **OpenCV (opencv-python-headless)** — 圖片相似度分析
- **Pillow** — 圖片處理與合併
- **fpdf2** — PDF 輸出
- **Gunicorn** — Production WSGI 伺服器（Render 部署用）

## Where things live

- `artifacts/image-organizer/app.py` — Flask 主程式（所有路由）
- `artifacts/image-organizer/config.py` — 設定（路徑、PORT 環境變數）
- `artifacts/image-organizer/services/` — 各功能 service 模組
- `artifacts/image-organizer/templates/index.html` — 前端頁面
- `artifacts/image-organizer/static/` — CSS / JS
- `artifacts/image-organizer/future/` — 未來擴充保留架構

## Architecture decisions

- **模組化 services**：每個功能（上傳、OCR、命名、相似分析、合併、匯出）獨立在 services/ 目錄，不寫在 app.py
- **Tesseract 取代 EasyOCR**：EasyOCR 在 Replit/Render 環境安裝困難（依賴衝突），改用已有系統支援的 Tesseract，同樣支援繁體中文
- **Session-based 暫存**：每次操作產生 UUID session，檔案存在 uploads/<session_id>/ 與 outputs/<session_id>/，互不干擾
- **Port 8000**：Flask 預設 port 8000（可透過 PORT 環境變數覆寫），避免與既有 Node.js API server（5000）衝突

## Product

三階段獨立操作的圖片整理平台：
1. **OCR 命名**：批次上傳圖片 → Tesseract OCR → 自動產生中文檔名 → ZIP 下載
2. **相似度分析**：OpenCV perceptual hash + histogram 分析 → 自動分組 → ZIP 下載
3. **合併輸出**：自動排序 → 垂直合併成長圖 → 下載 PNG 或 PDF

## User preferences

- 逐步開發，每完成一個功能先確認可運作再繼續
- 模組化架構，不把所有程式寫在 app.py
- 適合 GitHub 維護與 Render 部署

## Gotchas

- Tesseract 是 Nix 系統依賴，Render 部署需要在 Build Command 加 `apt-get install tesseract-ocr tesseract-ocr-chi-tra -y` 或使用 Render 的 Nix 支援
- 上傳大量圖片時 OCR 較慢（tesseract 是 CPU 密集作業），建議 Render 使用 Standard 以上方案
- uploads/ 與 outputs/ 目錄不進 git（.gitignore 已設定），部署後由 app 自動建立

## Pointers

- 部署至 Render：Procfile 已設定 `gunicorn app:app --bind 0.0.0.0:$PORT --workers 1 --timeout 120`
- 未來擴充：`artifacts/image-organizer/future/ai_classifier.py` 與 `future/google_drive.py` 保留介面

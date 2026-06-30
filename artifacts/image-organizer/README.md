# AI 圖片整理平台

一個以 Python Flask 開發的網頁應用，協助使用者整理大量圖片。

## 功能

- **階段一：OCR 命名** — 自動辨識圖片文字，產生有意義的檔名，打包下載
- **階段二：相似度分析** — 分析圖片相似度，自動分組（連續截圖、重複圖片等）
- **階段三：合併輸出** — 依順序排列圖片，合併成長圖 PNG 或 PDF

## 本地開發

```bash
pip install -r requirements.txt
python app.py
```

## 部署至 Render

**方法一：使用 render.yaml（推薦）**

`render.yaml` 已設定好，Push 至 GitHub 後 Render 會自動讀取設定，包含繁體中文 OCR 語言包安裝。

**方法二：手動設定**

1. Push 至 GitHub
2. Render 建立新 Web Service，連結 GitHub repo
3. Build Command（必須安裝繁體中文語言包）：
   ```
   apt-get update -y && apt-get install -y tesseract-ocr tesseract-ocr-chi-tra tesseract-ocr-eng && pip install -r requirements.txt
   ```
4. Start Command: `gunicorn app:app --bind 0.0.0.0:$PORT --workers 1 --timeout 120`

**注意**：若不安裝 `tesseract-ocr-chi-tra`，OCR 將自動降級為英文模式（不會崩潰，但中文辨識效果較差）。可訪問 `/health` 確認 OCR 狀態。

## 架構

```
image-organizer/
├── app.py              # Flask 主程式（路由）
├── config.py           # 設定（路徑、環境變數）
├── requirements.txt
├── Procfile
├── services/
│   ├── upload_service.py      # 圖片上傳與驗證
│   ├── ocr_service.py         # OCR 文字辨識
│   ├── rename_service.py      # 自動產生檔名
│   ├── image_similarity.py    # 相似度分析與分組
│   ├── image_merge.py         # 圖片排序與合併
│   └── export_service.py      # PDF / ZIP 輸出
├── templates/
│   └── index.html
├── static/
│   ├── css/style.css
│   └── js/app.js
├── uploads/            # 暫存上傳圖片
├── outputs/            # 輸出結果
└── future/             # 未來功能保留架構
    ├── ai_classifier.py
    └── google_drive.py
```

import os
import re
import pytesseract
from PIL import Image


def ocr_image(image_path):
    try:
        img = Image.open(image_path)
        text_chi = pytesseract.image_to_string(img, lang="chi_tra+eng", config="--psm 6")
        text_eng = pytesseract.image_to_string(img, lang="eng", config="--psm 6")

        lines = []
        for line in text_chi.splitlines():
            line = line.strip()
            if line and len(line) > 1:
                lines.append(line)

        if not lines:
            for line in text_eng.splitlines():
                line = line.strip()
                if line and len(line) > 1:
                    lines.append(line)

        if not lines:
            return ""

        combined = "、".join(lines[:8])
        return combined

    except Exception as e:
        return f"OCR錯誤: {str(e)}"


def ocr_batch(file_paths):
    results = []
    for path in file_paths:
        filename = os.path.basename(path)
        text = ocr_image(path)
        results.append({
            "path": path,
            "filename": filename,
            "ocr_text": text,
        })
    return results

import os
import subprocess
import pytesseract
from PIL import Image

_AVAILABLE_LANGS = None


def _get_available_langs():
    global _AVAILABLE_LANGS
    if _AVAILABLE_LANGS is None:
        try:
            out = subprocess.check_output(
                ["tesseract", "--list-langs"], stderr=subprocess.STDOUT, text=True
            )
            lines = [l.strip() for l in out.splitlines()]
            _AVAILABLE_LANGS = {l for l in lines if l and not l.startswith("List of")}
        except Exception:
            _AVAILABLE_LANGS = {"eng"}
    return _AVAILABLE_LANGS


def _best_lang_string():
    available = _get_available_langs()
    langs = []
    if "chi_tra" in available:
        langs.append("chi_tra")
    if "chi_sim" in available:
        langs.append("chi_sim")
    if "eng" in available:
        langs.append("eng")
    return "+".join(langs) if langs else "eng"


def ocr_image(image_path):
    try:
        img = Image.open(image_path)
        lang = _best_lang_string()
        text_raw = pytesseract.image_to_string(img, lang=lang, config="--psm 6")

        lines = [line.strip() for line in text_raw.splitlines() if len(line.strip()) > 1]

        if not lines and "chi_tra" in lang:
            try:
                text_en = pytesseract.image_to_string(img, lang="eng", config="--psm 6")
                lines = [line.strip() for line in text_en.splitlines() if len(line.strip()) > 1]
            except Exception:
                pass

        if not lines:
            return ""

        combined = "、".join(lines[:8])
        return combined

    except Exception as e:
        return f"OCR錯誤: {str(e)}"


def _ocr_one(path):
    return {
        "path": path,
        "filename": os.path.basename(path),
        "ocr_text": ocr_image(path),
    }


def ocr_batch(file_paths):
    from concurrent.futures import ThreadPoolExecutor
    workers = min(4, len(file_paths)) if file_paths else 1
    with ThreadPoolExecutor(max_workers=workers) as ex:
        results = list(ex.map(_ocr_one, file_paths))
    return results


def check_ocr_available():
    available = _get_available_langs()
    has_chi = "chi_tra" in available
    has_eng = "eng" in available
    return {
        "tesseract_ok": has_eng,
        "chi_tra_available": has_chi,
        "lang_string": _best_lang_string(),
        "available_langs": sorted(available),
    }

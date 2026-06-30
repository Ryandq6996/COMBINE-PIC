import os
import re
import subprocess
import pytesseract
from PIL import Image

CJK_RE = re.compile(r'[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff\u3000-\u303f]')


def _clean_ocr_text(raw):
    """Remove spaces Tesseract inserts between CJK characters."""
    lines = []
    for line in raw.splitlines():
        line = line.strip()
        if not line:
            continue
        # Remove spaces between consecutive non-ASCII characters (CJK chars)
        line = re.sub(r'(?<=[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]) +(?=[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff])', '', line)
        lines.append(line)
    return lines


def _score_line(line):
    """Higher = more CJK content, lower = mostly noise."""
    return len(CJK_RE.findall(line))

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
        text_raw = pytesseract.image_to_string(img, lang=lang, config="--psm 3")
        lines = _clean_ocr_text(text_raw)

        # Keep lines that have meaningful CJK content (≥2 CJK chars)
        cjk_lines = [l for l in lines if _score_line(l) >= 2]
        if not cjk_lines:
            # Fallback: any non-trivial line
            cjk_lines = [l for l in lines if len(l) > 2]

        if not cjk_lines:
            return ""

        # Sort by CJK richness, take top lines up to ~20 chars total
        cjk_lines.sort(key=_score_line, reverse=True)
        result = ""
        for l in cjk_lines[:3]:
            candidate = (result + l) if not result else (result + "、" + l)
            if len(candidate) > 30:
                break
            result = candidate
        return result or cjk_lines[0][:30]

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

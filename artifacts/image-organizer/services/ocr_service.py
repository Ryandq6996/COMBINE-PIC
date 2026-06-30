import os
import re
import subprocess
import numpy as np
import cv2
import pytesseract
from PIL import Image

CJK_RE = re.compile(r'[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]')

_AVAILABLE_LANGS = None


# ── language helpers ──────────────────────────────────────────────────────────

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


# ── image pre-processing ──────────────────────────────────────────────────────

def _preprocess(image_path):
    """
    Return a list of preprocessed PIL Images to try for OCR.
    Multiple variants increase the chance of a clean reading.
    """
    bgr = cv2.imread(image_path)
    if bgr is None:
        # Fallback: just open with PIL
        return [Image.open(image_path).convert("RGB")]

    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)

    # 1. Upscale if image is small — Tesseract works best at ~300 DPI
    h, w = gray.shape
    if w < 1000:
        scale = max(2.0, 1000 / w)
        gray = cv2.resize(gray, None, fx=scale, fy=scale,
                          interpolation=cv2.INTER_CUBIC)

    # 2. Denoise
    denoised = cv2.fastNlMeansDenoising(gray, h=15)

    # 3. CLAHE — adaptive contrast to bring out faint text
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    enhanced = clahe.apply(denoised)

    # Variant A: adaptive threshold (good for uneven lighting)
    binary_adapt = cv2.adaptiveThreshold(
        enhanced, 255,
        cv2.ADAPTIVE_THRESH_GAUSSIAN_C,
        cv2.THRESH_BINARY, 31, 10
    )

    # Variant B: Otsu binarization (good for clean scans)
    _, binary_otsu = cv2.threshold(
        enhanced, 0, 255,
        cv2.THRESH_BINARY + cv2.THRESH_OTSU
    )

    return [
        Image.fromarray(binary_adapt),
        Image.fromarray(binary_otsu),
        Image.fromarray(enhanced),
    ]


# ── text cleaning ─────────────────────────────────────────────────────────────

def _clean_lines(raw_text):
    """Strip Tesseract noise and collapse spaces between CJK characters."""
    result = []
    for line in raw_text.splitlines():
        line = line.strip()
        if not line:
            continue
        # Remove spaces wedged between CJK characters
        line = re.sub(
            r'(?<=[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff])'
            r' +'
            r'(?=[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff])',
            '', line
        )
        result.append(line)
    return result


def _cjk_count(text):
    return len(CJK_RE.findall(text))


def _best_text(raw_text):
    """
    From raw Tesseract output pick lines with the most CJK content,
    assemble a clean filename-safe string ≤ 40 chars.
    """
    lines = _clean_lines(raw_text)

    # Filter to lines with ≥ 2 CJK chars
    cjk_lines = [l for l in lines if _cjk_count(l) >= 2]
    if not cjk_lines:
        # Fallback: any line longer than 2 chars
        cjk_lines = [l for l in lines if len(l) > 2]
    if not cjk_lines:
        return ""

    # Sort richest CJK content first
    cjk_lines.sort(key=_cjk_count, reverse=True)

    # Build result by appending lines with separator until ~40 chars
    result = ""
    for line in cjk_lines[:4]:
        chunk = line if not result else f"、{line}"
        if len(result) + len(chunk) > 40:
            break
        result += chunk

    return result or cjk_lines[0][:40]


# ── public API ────────────────────────────────────────────────────────────────

def ocr_image(image_path):
    try:
        lang = _best_lang_string()
        # Use LSTM engine (--oem 1) for better accuracy
        configs = [
            f"--oem 1 --psm 6",   # uniform text block
            f"--oem 1 --psm 3",   # fully automatic layout
            f"--oem 1 --psm 11",  # sparse text (good for overlays/watermarks)
        ]

        variants = _preprocess(image_path)
        best_result = ""
        best_score = -1

        for img_variant in variants:
            for cfg in configs:
                try:
                    raw = pytesseract.image_to_string(img_variant, lang=lang, config=cfg)
                    candidate = _best_text(raw)
                    score = _cjk_count(candidate)
                    if score > best_score:
                        best_score = score
                        best_result = candidate
                    if best_score >= 8:   # good enough — stop early
                        break
                except Exception:
                    continue
            if best_score >= 8:
                break

        return best_result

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
    return {
        "tesseract_ok": "eng" in available,
        "chi_tra_available": "chi_tra" in available,
        "lang_string": _best_lang_string(),
        "available_langs": sorted(available),
    }

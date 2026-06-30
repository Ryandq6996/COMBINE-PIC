import os
import cv2
import numpy as np
from PIL import Image


def sort_images_by_content(file_paths):
    def score(path):
        img = cv2.imread(path, cv2.IMREAD_GRAYSCALE)
        if img is None:
            return 0
        return float(np.mean(img))

    return sorted(file_paths, key=lambda p: (score(p), os.path.basename(p)))


def merge_images_vertically(file_paths, max_width=1200):
    images = []
    for path in file_paths:
        img = Image.open(path).convert("RGB")
        if img.width > max_width:
            ratio = max_width / img.width
            img = img.resize((max_width, int(img.height * ratio)), Image.LANCZOS)
        images.append(img)

    if not images:
        return None

    total_width = max(img.width for img in images)
    total_height = sum(img.height for img in images)

    merged = Image.new("RGB", (total_width, total_height), (255, 255, 255))
    y_offset = 0
    for img in images:
        x_offset = (total_width - img.width) // 2
        merged.paste(img, (x_offset, y_offset))
        y_offset += img.height

    return merged


def merge_and_save(file_paths, session_id, output_folder):
    sorted_paths = sort_images_by_content(file_paths)
    merged_img = merge_images_vertically(sorted_paths)

    if merged_img is None:
        return None, None, []

    out_dir = os.path.join(output_folder, session_id, "merged")
    os.makedirs(out_dir, exist_ok=True)

    png_path = os.path.join(out_dir, "merged.png")
    merged_img.save(png_path, "PNG", optimize=True)

    pdf_path = os.path.join(out_dir, "merged.pdf")
    merged_img.save(pdf_path, "PDF", resolution=150)

    preview_names = [os.path.basename(p) for p in sorted_paths]
    return png_path, pdf_path, preview_names

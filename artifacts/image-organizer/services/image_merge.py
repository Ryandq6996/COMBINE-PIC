import math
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


def merge_images_vertically(images):
    if not images:
        return None
    max_width = max(img.width for img in images)
    total_height = sum(img.height for img in images)
    merged = Image.new("RGB", (max_width, total_height), (255, 255, 255))
    y_offset = 0
    for img in images:
        x_offset = (max_width - img.width) // 2
        merged.paste(img, (x_offset, y_offset))
        y_offset += img.height
    return merged


def merge_images_grid(images, cols=2):
    """Arrange images in a cols-column grid; each cell is the same size."""
    if not images:
        return None
    rows = math.ceil(len(images) / cols)
    cell_w = max(img.width for img in images)
    cell_h = max(img.height for img in images)
    canvas = Image.new("RGB", (cell_w * cols, cell_h * rows), (255, 255, 255))
    for idx, img in enumerate(images):
        row, col = divmod(idx, cols)
        # Centre image within its cell
        x = col * cell_w + (cell_w - img.width) // 2
        y = row * cell_h + (cell_h - img.height) // 2
        canvas.paste(img, (x, y))
    return canvas


def _load_images(file_paths, cell_size=None):
    """Open and optionally resize images to fit within cell_size."""
    imgs = []
    for path in file_paths:
        img = Image.open(path).convert("RGB")
        if cell_size:
            img.thumbnail((cell_size, cell_size), Image.LANCZOS)
        elif img.width > 1200:
            img.thumbnail((1200, 9999), Image.LANCZOS)
        imgs.append(img)
    return imgs


def merge_and_save(file_paths, session_id, output_folder, layout="vertical"):
    sorted_paths = sort_images_by_content(file_paths)

    if layout == "grid2x2":
        cols = 2
        imgs = _load_images(sorted_paths, cell_size=800)
        merged_img = merge_images_grid(imgs, cols=cols)
    elif layout == "grid3x3":
        cols = 3
        imgs = _load_images(sorted_paths, cell_size=600)
        merged_img = merge_images_grid(imgs, cols=cols)
    else:
        imgs = _load_images(sorted_paths)
        merged_img = merge_images_vertically(imgs)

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

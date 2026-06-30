import os
import cv2
import numpy as np
import zipfile
import shutil
from config import OUTPUT_FOLDER, ALLOWED_EXTENSIONS


SIMILARITY_THRESHOLD = 0.75


def compute_hash(image_path):
    img = cv2.imread(image_path, cv2.IMREAD_GRAYSCALE)
    if img is None:
        return None
    img = cv2.resize(img, (16, 16), interpolation=cv2.INTER_AREA)
    mean = img.mean()
    return (img > mean).flatten()


def hash_similarity(h1, h2):
    if h1 is None or h2 is None:
        return 0.0
    diff = np.sum(h1 != h2)
    return 1.0 - diff / len(h1)


def compute_histogram(image_path):
    img = cv2.imread(image_path)
    if img is None:
        return None
    hsv = cv2.cvtColor(img, cv2.COLOR_BGR2HSV)
    hist = cv2.calcHist([hsv], [0, 1], None, [50, 60], [0, 180, 0, 256])
    cv2.normalize(hist, hist)
    return hist


def histogram_similarity(h1, h2):
    if h1 is None or h2 is None:
        return 0.0
    return cv2.compareHist(h1, h2, cv2.HISTCMP_CORREL)


def image_similarity(path1, path2):
    hash_sim = hash_similarity(compute_hash(path1), compute_hash(path2))
    hist_sim = histogram_similarity(compute_histogram(path1), compute_histogram(path2))
    return 0.5 * hash_sim + 0.5 * hist_sim


def group_similar_images(file_paths, threshold=SIMILARITY_THRESHOLD):
    n = len(file_paths)
    groups = list(range(n))

    def find(x):
        while groups[x] != x:
            groups[x] = groups[groups[x]]
            x = groups[x]
        return x

    def union(x, y):
        rx, ry = find(x), find(y)
        if rx != ry:
            groups[rx] = ry

    for i in range(n):
        for j in range(i + 1, n):
            sim = image_similarity(file_paths[i], file_paths[j])
            if sim >= threshold:
                union(i, j)

    result = {}
    for i in range(n):
        root = find(i)
        result.setdefault(root, []).append(i)

    grouped = []
    for indices in result.values():
        grouped.append([file_paths[i] for i in sorted(indices)])

    grouped.sort(key=lambda g: -len(g))
    return grouped


def analyze_and_package(file_paths, session_id):
    groups = group_similar_images(file_paths)

    out_dir = os.path.join(OUTPUT_FOLDER, session_id, "grouped")
    if os.path.exists(out_dir):
        shutil.rmtree(out_dir)
    os.makedirs(out_dir)

    summary = []
    for idx, group in enumerate(groups, 1):
        group_name = f"群組{idx:02d}"
        group_dir = os.path.join(out_dir, group_name)
        os.makedirs(group_dir)
        files_in_group = []
        for fpath in group:
            fname = os.path.basename(fpath)
            dst = os.path.join(group_dir, fname)
            shutil.copy2(fpath, dst)
            files_in_group.append(fname)
        summary.append({"group": group_name, "count": len(group), "files": files_in_group})

    zip_path = os.path.join(OUTPUT_FOLDER, session_id, "grouped_images.zip")
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for group in summary:
            for fname in group["files"]:
                src = os.path.join(out_dir, group["group"], fname)
                zf.write(src, f"{group['group']}/{fname}")

    return {"groups": summary, "zip_path": zip_path}

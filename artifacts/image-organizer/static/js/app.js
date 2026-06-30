/* ===== Utility ===== */
function setStatus(el, msg, type = "") {
  el.textContent = msg;
  el.className = "status-msg" + (type ? " " + type : "");
}

function showProgress(wrap) {
  wrap.style.display = "block";
}

function hideProgress(wrap) {
  wrap.style.display = "none";
}

function showPanel(panel) {
  panel.style.display = "block";
}

function setupDragDrop(zone) {
  zone.addEventListener("dragover", (e) => { e.preventDefault(); zone.classList.add("dragover"); });
  zone.addEventListener("dragleave", () => zone.classList.remove("dragover"));
  zone.addEventListener("drop", (e) => {
    e.preventDefault();
    zone.classList.remove("dragover");
    const input = zone.querySelector("input[type=file]");
    if (input && e.dataTransfer.files.length) {
      input.files = e.dataTransfer.files;
      input.dispatchEvent(new Event("change"));
    }
  });
}

function formatFileCount(n) {
  return `已選擇 ${n} 張圖片`;
}

/* ===== STAGE 1: OCR 命名 ===== */
(function() {
  const zone = document.getElementById("s1-zone");
  const input = document.getElementById("s1-input");
  const fileCount = document.getElementById("s1-filecount");
  const btnOcr = document.getElementById("s1-btn-ocr");
  const btnDownload = document.getElementById("s1-btn-download");
  const progressWrap = document.getElementById("s1-progress");
  const statusEl = document.getElementById("s1-status");
  const resultsPanel = document.getElementById("s1-results");
  const resultBody = document.getElementById("s1-result-body");

  let sessionId = null;
  let ocrResults = null;

  setupDragDrop(zone);

  input.addEventListener("change", () => {
    const n = input.files.length;
    if (n > 0) {
      fileCount.textContent = formatFileCount(n);
      fileCount.style.display = "block";
      btnOcr.disabled = false;
      setStatus(statusEl, "");
    }
  });

  btnOcr.addEventListener("click", async () => {
    if (!input.files.length) return;
    btnOcr.disabled = true;
    btnDownload.disabled = true;
    showProgress(progressWrap);
    setStatus(statusEl, "上傳中...");

    try {
      const formData = new FormData();
      for (const file of input.files) formData.append("images", file);

      const uploadRes = await fetch("/api/upload", { method: "POST", body: formData });
      const uploadData = await uploadRes.json();
      if (!uploadRes.ok) throw new Error(uploadData.error || "上傳失敗");
      sessionId = uploadData.session_id;
      setStatus(statusEl, `已上傳 ${uploadData.count} 張，OCR 辨識中（請稍候，首次載入模型較慢）...`);

      const ocrRes = await fetch("/api/ocr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId }),
      });
      const ocrData = await ocrRes.json();
      if (!ocrRes.ok) throw new Error(ocrData.error || "OCR 失敗");
      ocrResults = ocrData.results;

      setStatus(statusEl, "自動命名中...");
      const renameRes = await fetch("/api/rename", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, ocr_results: ocrResults }),
      });
      const renameData = await renameRes.json();
      if (!renameRes.ok) throw new Error(renameData.error || "命名失敗");

      resultBody.innerHTML = "";
      renameData.renamed_files.forEach(item => {
        const tr = document.createElement("tr");
        tr.innerHTML = `<td>${item.original}</td><td><span class="tag">→</span></td><td><strong>${item.renamed}</strong></td>`;
        resultBody.appendChild(tr);
      });
      showPanel(resultsPanel);
      hideProgress(progressWrap);
      setStatus(statusEl, `✓ 完成！共處理 ${renameData.renamed_files.length} 張圖片`, "success");
      btnDownload.disabled = false;
    } catch (err) {
      hideProgress(progressWrap);
      setStatus(statusEl, `❌ 錯誤：${err.message}`, "error");
      btnOcr.disabled = false;
    }
  });

  btnDownload.addEventListener("click", () => {
    if (!sessionId) return;
    window.location.href = `/api/download/renamed/${sessionId}`;
  });
})();

/* ===== STAGE 2: 相似度分析 ===== */
(function() {
  const zone = document.getElementById("s2-zone");
  const input = document.getElementById("s2-input");
  const fileCount = document.getElementById("s2-filecount");
  const btnAnalyze = document.getElementById("s2-btn-analyze");
  const btnDownload = document.getElementById("s2-btn-download");
  const progressWrap = document.getElementById("s2-progress");
  const statusEl = document.getElementById("s2-status");
  const resultsPanel = document.getElementById("s2-results");
  const groupList = document.getElementById("s2-group-list");

  let sessionId = null;

  setupDragDrop(zone);

  input.addEventListener("change", () => {
    const n = input.files.length;
    if (n > 0) {
      fileCount.textContent = formatFileCount(n);
      fileCount.style.display = "block";
      btnAnalyze.disabled = false;
      setStatus(statusEl, "");
    }
  });

  btnAnalyze.addEventListener("click", async () => {
    if (!input.files.length) return;
    btnAnalyze.disabled = true;
    btnDownload.disabled = true;
    showProgress(progressWrap);
    setStatus(statusEl, "上傳中...");

    try {
      const formData = new FormData();
      for (const file of input.files) formData.append("images", file);

      const uploadRes = await fetch("/api/upload-stage2", { method: "POST", body: formData });
      const uploadData = await uploadRes.json();
      if (!uploadRes.ok) throw new Error(uploadData.error || "上傳失敗");
      sessionId = uploadData.session_id;
      setStatus(statusEl, `已上傳 ${uploadData.count} 張，分析相似度中（圖片越多越慢）...`);

      const analyzeRes = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId }),
      });
      const analyzeData = await analyzeRes.json();
      if (!analyzeRes.ok) throw new Error(analyzeData.error || "分析失敗");

      groupList.innerHTML = "";
      analyzeData.groups.forEach(group => {
        const div = document.createElement("div");
        div.className = "group-item";
        div.innerHTML = `
          <span class="group-badge">${group.group}</span>
          <div class="group-files">
            ${group.files.map(f => `<div>📄 ${f}</div>`).join("")}
          </div>`;
        groupList.appendChild(div);
      });
      showPanel(resultsPanel);
      hideProgress(progressWrap);
      setStatus(statusEl, `✓ 完成！共分成 ${analyzeData.groups.length} 個群組`, "success");
      btnDownload.disabled = false;
    } catch (err) {
      hideProgress(progressWrap);
      setStatus(statusEl, `❌ 錯誤：${err.message}`, "error");
      btnAnalyze.disabled = false;
    }
  });

  btnDownload.addEventListener("click", () => {
    if (!sessionId) return;
    window.location.href = `/api/download/grouped/${sessionId}`;
  });
})();

/* ===== STAGE 3: 合併輸出 ===== */
(function() {
  const zone = document.getElementById("s3-zone");
  const input = document.getElementById("s3-input");
  const fileCount = document.getElementById("s3-filecount");
  const btnMerge = document.getElementById("s3-btn-merge");
  const btnDlPng = document.getElementById("s3-btn-dl-png");
  const btnDlPdf = document.getElementById("s3-btn-dl-pdf");
  const progressWrap = document.getElementById("s3-progress");
  const statusEl = document.getElementById("s3-status");
  const resultsPanel = document.getElementById("s3-results");
  const orderList = document.getElementById("s3-order-list");

  let sessionId = null;

  setupDragDrop(zone);

  input.addEventListener("change", () => {
    const n = input.files.length;
    if (n > 0) {
      fileCount.textContent = formatFileCount(n);
      fileCount.style.display = "block";
      btnMerge.disabled = false;
      setStatus(statusEl, "");
    }
  });

  btnMerge.addEventListener("click", async () => {
    if (!input.files.length) return;
    btnMerge.disabled = true;
    btnDlPng.disabled = true;
    btnDlPdf.disabled = true;
    showProgress(progressWrap);
    setStatus(statusEl, "上傳中...");

    try {
      const formData = new FormData();
      for (const file of input.files) formData.append("images", file);

      const uploadRes = await fetch("/api/upload-stage3", { method: "POST", body: formData });
      const uploadData = await uploadRes.json();
      if (!uploadRes.ok) throw new Error(uploadData.error || "上傳失敗");
      sessionId = uploadData.session_id;
      setStatus(statusEl, `已上傳 ${uploadData.count} 張，合併中...`);

      const layout = document.querySelector('input[name="s3-layout"]:checked')?.value || "vertical";
      const mergeRes = await fetch("/api/merge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ session_id: sessionId, layout }),
      });
      const mergeData = await mergeRes.json();
      if (!mergeRes.ok) throw new Error(mergeData.error || "合併失敗");

      orderList.innerHTML = "";
      mergeData.order.forEach((fname, i) => {
        const div = document.createElement("div");
        div.className = "order-item";
        div.innerHTML = `<span class="order-num">${i + 1}</span><span>${fname}</span>`;
        orderList.appendChild(div);
      });
      showPanel(resultsPanel);
      hideProgress(progressWrap);
      setStatus(statusEl, `✓ 合併完成！共 ${mergeData.order.length} 張圖片`, "success");
      btnDlPng.disabled = false;
      btnDlPdf.disabled = false;
    } catch (err) {
      hideProgress(progressWrap);
      setStatus(statusEl, `❌ 錯誤：${err.message}`, "error");
      btnMerge.disabled = false;
    }
  });

  btnDlPng.addEventListener("click", () => {
    if (!sessionId) return;
    window.location.href = `/api/download/merged/${sessionId}/png`;
  });

  btnDlPdf.addEventListener("click", () => {
    if (!sessionId) return;
    window.location.href = `/api/download/merged/${sessionId}/pdf`;
  });
})();

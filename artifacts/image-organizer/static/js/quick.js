/* ══════════════════════════════════════════════════════════════════════════
   快速併圖 — Quick Merge Tab
   ══════════════════════════════════════════════════════════════════════════ */

const QK = {
  sid: null,
  series: [],
  images: [],
};

// Drag state
const qkDrag = { imgId: null, fromSid: null };

/* ── API helper (mirrors app.js api()) ─────────────────────────────────── */
async function qkApi(url, body, isForm) {
  const opts = { method: 'POST' };
  if (isForm) {
    opts.body = body;
  } else {
    opts.headers = { 'Content-Type': 'application/json' };
    opts.body = JSON.stringify(body);
  }
  const r = await fetch(url, opts);
  if (!r.ok) { const t = await r.text(); throw new Error(t || r.statusText); }
  return r.json();
}

function qkImgUrl(rel) { return `/api/image/${QK.sid}/${rel}`; }

/* ── Auto images-per-page heuristic ───────────────────────────────────── */
function autoIpp(count) {
  if (count <= 12) return Math.max(1, count);
  return 12;
}

/* ── Layout label, e.g. ippLabel(7) → "7張(3+4)" ──────────────────────── */
const _LAYOUT_ROWS = {
  1:[1], 2:[2], 3:[3], 4:[2,2], 5:[2,3], 6:[3,3],
  7:[3,4], 8:[4,4], 9:[3,3,3], 10:[3,3,4], 11:[3,4,4], 12:[4,4,4],
};
function ippLabel(ipp) {
  const rows = _LAYOUT_ROWS[ipp];
  if (!rows) return `${ipp}張`;
  return rows.length === 1 ? `${ipp}張` : `${ipp}張(${rows.join('+')})`;
}

/* ── Status text ───────────────────────────────────────────────────────── */
function setQKStatus(msg) {
  const el = document.getElementById('qk-status');
  if (el) el.textContent = msg;
}

/* ── Initialise (lazy, called on first tab switch) ─────────────────────── */
async function initQuickMerge() {
  if (QK.sid) return;
  try {
    const d = await qkApi('/api/session/new', {});
    QK.sid = d.session_id;
    setupQKDropzone();
    const _bind = (id, fn) => { const el = document.getElementById(id); if (el) el.addEventListener('click', fn); };
    _bind('qk-btn-export',  qkShowExportPanel);
    _bind('qk-btn-confirm', () => qkExport('zip'));
    _bind('qk-btn-dl-imgs', () => qkExport('imgs'));
    _bind('qk-btn-cancel',  () => { document.getElementById('qk-export-panel').style.display = 'none'; });
    _bind('qk-btn-add-series', () => {
      const id = `qs_${Date.now()}`;
      QK.series.push({ id, name: `新系列 ${QK.series.length + 1}`, image_ids: [] });
      qkApi('/api/series/update', { session_id: QK.sid, series: QK.series }).catch(() => {});
      renderQKSeries();
    });
  } catch (e) {
    setQKStatus('初始化失敗：' + e.message);
  }
}

/* ── Dropzone setup ────────────────────────────────────────────────────── */
function setupQKDropzone() {
  const dz  = document.getElementById('qk-dropzone');
  const inp = document.getElementById('qk-file-input');
  if (!dz || !inp) return;

  dz.addEventListener('click', () => inp.click());
  inp.addEventListener('change', () => { handleQKFiles([...inp.files]); inp.value = ''; });
  dz.addEventListener('dragover',  e => { e.preventDefault(); dz.classList.add('dragover'); });
  dz.addEventListener('dragleave', ()  => dz.classList.remove('dragover'));
  dz.addEventListener('drop', e => {
    e.preventDefault();
    dz.classList.remove('dragover');
    handleQKFiles([...e.dataTransfer.files].filter(f => f.type.startsWith('image/')));
  });
}

/* ── Upload + Analyze ──────────────────────────────────────────────────── */
async function handleQKFiles(files) {
  if (!files.length) return;

  const dz = document.getElementById('qk-dropzone');
  dz.classList.add('uploading');

  try {
    // Upload files
    setQKStatus(`上傳中 0 / ${files.length}…`);
    for (let i = 0; i < files.length; i++) {
      const fd = new FormData();
      fd.append('session_id', QK.sid);
      fd.append('images', files[i]);
      const res = await fetch('/api/upload', { method: 'POST', body: fd }).then(r => r.json());
      if (res.images) QK.images.push(...res.images);
      setQKStatus(`上傳中 ${i + 1} / ${files.length}…`);
    }

    // Update dropzone display
    dz.classList.remove('uploading');
    const countEl = document.getElementById('qk-upload-count');
    if (countEl) countEl.textContent = `已上傳 ${QK.images.length} 張圖片`;
    document.getElementById('qk-dz-hint').style.display  = 'none';
    document.getElementById('qk-dz-added').style.display = '';

    // Series analysis
    setQKStatus('分析系列中…');
    const res = await qkApi('/api/series/analyze', { session_id: QK.sid });
    QK.series = res.series;

    // Stamp series_id onto QK.images
    QK.series.forEach(s => {
      s.image_ids.forEach(id => {
        const img = QK.images.find(i => i.id === id);
        if (img) img.series_id = s.id;
      });
    });

    setQKStatus('');
    renderQKSeries();

    // Unlock series section & export bar
    document.getElementById('qk-s2').style.display = '';
    document.getElementById('qk-export-bar').style.display = '';

  } catch (e) {
    dz.classList.remove('uploading');
    setQKStatus('錯誤：' + e.message);
  }
}

/* ── Render series cards ───────────────────────────────────────────────── */
function renderQKSeries() {
  const wrap = document.getElementById('qk-series-list');
  if (!wrap) return;
  wrap.innerHTML = '';

  QK.series.forEach(s => {
    const card = document.createElement('div');
    card.className = 'qk-series-card';
    card.dataset.sid = s.id;

    const ipp   = autoIpp(s.image_ids.length);
    const pages = Math.ceil(s.image_ids.length / ipp);

    /* ─ Header ─ */
    const hdr = document.createElement('div');
    hdr.className = 'qk-series-hdr';

    const nameInp = document.createElement('input');
    nameInp.className = 'series-name-input';
    nameInp.value = s.name;
    nameInp.title = '點擊編輯系列名稱';
    nameInp.addEventListener('change', async () => {
      s.name = nameInp.value.trim() || s.name;
      nameInp.value = s.name;
      try { await qkApi('/api/series/update', { session_id: QK.sid, series: QK.series }); } catch (_) {}
    });

    const meta = document.createElement('span');
    meta.className = 'qk-series-meta' + (s.image_ids.length === 0 ? ' qk-series-empty' : '');
    meta.textContent = s.image_ids.length === 0
      ? '無圖片'
      : `${ippLabel(ipp)} · ${pages} 頁`;

    hdr.appendChild(nameInp);
    hdr.appendChild(meta);

    if (s.image_ids.length === 0) {
      // Delete button — only for empty series
      const del = document.createElement('button');
      del.className = 'qk-del-btn';
      del.title = '刪除此系列';
      del.textContent = '✕ 刪除';
      del.addEventListener('click', async () => {
        QK.series = QK.series.filter(x => x.id !== s.id);
        try { await qkApi('/api/series/update', { session_id: QK.sid, series: QK.series }); } catch (_) {}
        renderQKSeries();
      });
      hdr.appendChild(del);
    } else {
      // Download single series button
      const dlBtn = document.createElement('button');
      dlBtn.className = 'qk-dl-series-btn';
      dlBtn.title = '下載此系列';
      dlBtn.textContent = '⬇ 下載';
      dlBtn.addEventListener('click', () => qkDownloadSeries(s, dlBtn));
      hdr.appendChild(dlBtn);
    }

    card.appendChild(hdr);

    /* ─ Thumbnails ─ */
    const thumbRow = document.createElement('div');
    thumbRow.className = 'qk-thumbs';

    s.image_ids.forEach(id => {
      const img = QK.images.find(i => i.id === id);
      if (!img) return;

      const wrap2 = document.createElement('div');
      wrap2.className = 'qk-thumb-wrap';
      wrap2.dataset.imgId = id;

      const el = document.createElement('img');
      el.src = qkImgUrl(img.thumb);
      el.className = 'qk-thumb';
      el.loading = 'lazy';

      wrap2.appendChild(el);

      // Move button fallback (touch / non-drag)
      if (QK.series.length > 1) {
        const mv = document.createElement('button');
        mv.className = 'qk-move-btn';
        mv.title = '移到其他系列';
        mv.textContent = '⇄';
        mv.addEventListener('click', e => { e.stopPropagation(); showQKMoveMenu(mv, id, s.id); });
        wrap2.appendChild(mv);
      }

      // Delete image button
      const delImg = document.createElement('button');
      delImg.className = 'qk-del-img-btn';
      delImg.title = '刪除此圖片';
      delImg.textContent = '×';
      delImg.addEventListener('click', e => {
        e.stopPropagation();
        s.image_ids = s.image_ids.filter(i => i !== id);
        QK.images = QK.images.filter(i => i.id !== id);
        qkApi('/api/series/update', { session_id: QK.sid, series: QK.series }).catch(() => {});
        renderQKSeries();
      });
      wrap2.appendChild(delImg);

      bindQKDrag(wrap2, id, s.id, thumbRow);
      thumbRow.appendChild(wrap2);
    });

    card.appendChild(thumbRow);

    // Card-level drop target (catch drops on empty space / between thumbs)
    card.addEventListener('dragover', e => {
      if (qkDrag.fromSid === s.id) return; // same series handled by thumb
      e.preventDefault();
      card.classList.add('qk-drop-target');
    });
    card.addEventListener('dragleave', e => {
      if (!card.contains(e.relatedTarget)) card.classList.remove('qk-drop-target');
    });
    card.addEventListener('drop', e => {
      e.preventDefault();
      card.classList.remove('qk-drop-target');
      if (!qkDrag.imgId || qkDrag.fromSid === s.id) return;
      const fromS = QK.series.find(x => x.id === qkDrag.fromSid);
      if (fromS) fromS.image_ids = fromS.image_ids.filter(i => i !== qkDrag.imgId);
      s.image_ids.push(qkDrag.imgId);
      const movedImg = QK.images.find(i => i.id === qkDrag.imgId);
      if (movedImg) movedImg.series_id = s.id;
      qkApi('/api/series/update', { session_id: QK.sid, series: QK.series }).catch(() => {});
      renderQKSeries();
    });

    wrap.appendChild(card);
  });
}

/* ── Move-image menu ───────────────────────────────────────────────────── */
function showQKMoveMenu(btn, imgId, fromSid) {
  document.querySelectorAll('.qk-move-menu').forEach(m => m.remove());

  const menu = document.createElement('div');
  menu.className = 'qk-move-menu';

  QK.series.filter(s => s.id !== fromSid).forEach(target => {
    const item = document.createElement('button');
    item.className = 'qk-move-item';
    item.textContent = `移到「${target.name}」`;
    item.addEventListener('click', async () => {
      menu.remove();
      const fromS = QK.series.find(s => s.id === fromSid);
      if (fromS) fromS.image_ids = fromS.image_ids.filter(i => i !== imgId);
      target.image_ids.push(imgId);
      const img = QK.images.find(i => i.id === imgId);
      if (img) img.series_id = target.id;
      try { await qkApi('/api/series/update', { session_id: QK.sid, series: QK.series }); } catch (_) {}
      renderQKSeries();
    });
    menu.appendChild(item);
  });

  document.body.appendChild(menu);
  const rect = btn.getBoundingClientRect();
  menu.style.left = `${rect.left + window.scrollX}px`;
  menu.style.top  = `${rect.bottom + window.scrollY + 4}px`;

  setTimeout(() => {
    document.addEventListener('click', () => menu.remove(), { once: true });
  }, 0);
}

/* ── Drag-and-drop binding for a thumbnail ─────────────────────────────── */
function bindQKDrag(wrap, imgId, seriesId, thumbRow) {
  wrap.draggable = true;

  wrap.addEventListener('dragstart', e => {
    qkDrag.imgId   = imgId;
    qkDrag.fromSid = seriesId;
    wrap.classList.add('dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', imgId);
  });

  wrap.addEventListener('dragend', () => {
    wrap.classList.remove('dragging');
    document.querySelectorAll('.qk-thumb-wrap.drag-over').forEach(el => el.classList.remove('drag-over'));
    document.querySelectorAll('.qk-series-card.qk-drop-target').forEach(el => el.classList.remove('qk-drop-target'));
    qkDrag.imgId   = null;
    qkDrag.fromSid = null;
  });

  wrap.addEventListener('dragover', e => {
    e.preventDefault();
    e.stopPropagation(); // don't bubble to card-level handler
    if (qkDrag.imgId === imgId) return;
    document.querySelectorAll('.qk-thumb-wrap.drag-over').forEach(el => el.classList.remove('drag-over'));
    wrap.classList.add('drag-over');

    // Within same series: reorder in DOM live
    if (qkDrag.fromSid === seriesId) {
      const draggingWrap = thumbRow.querySelector('.dragging');
      if (draggingWrap && draggingWrap !== wrap) {
        const rect = wrap.getBoundingClientRect();
        if (e.clientX < rect.left + rect.width / 2) thumbRow.insertBefore(draggingWrap, wrap);
        else thumbRow.insertBefore(draggingWrap, wrap.nextSibling);
      }
    }
  });

  wrap.addEventListener('dragleave', () => wrap.classList.remove('drag-over'));

  wrap.addEventListener('drop', e => {
    e.preventDefault();
    e.stopPropagation();
    wrap.classList.remove('drag-over');
    if (!qkDrag.imgId || qkDrag.imgId === imgId) return;

    const fromS = QK.series.find(x => x.id === qkDrag.fromSid);
    const toS   = QK.series.find(x => x.id === seriesId);
    if (!fromS || !toS) return;

    if (qkDrag.fromSid === seriesId) {
      // Reorder within same series — read final DOM order
      toS.image_ids = [...thumbRow.querySelectorAll('.qk-thumb-wrap')].map(el => el.dataset.imgId);
    } else {
      // Move between series — insert before/after drop target
      fromS.image_ids = fromS.image_ids.filter(i => i !== qkDrag.imgId);
      const rect = wrap.getBoundingClientRect();
      const insertIdx = toS.image_ids.indexOf(imgId);
      if (e.clientX < rect.left + rect.width / 2) toS.image_ids.splice(insertIdx, 0, qkDrag.imgId);
      else toS.image_ids.splice(insertIdx + 1, 0, qkDrag.imgId);
      const movedImg = QK.images.find(i => i.id === qkDrag.imgId);
      if (movedImg) movedImg.series_id = seriesId;
    }

    qkApi('/api/series/update', { session_id: QK.sid, series: QK.series }).catch(() => {});
    renderQKSeries();
  });
}

/* ── Download a single series directly from the card ───────────────────── */
async function qkDownloadSeries(s, btn) {
  const orig = btn.textContent;
  btn.disabled = true;
  btn.textContent = '排版中…';
  try {
    // Download original/cropped images for this series (same as ② series panel)
    const seriesName = (s.name || '系列').trim();
    const a = document.createElement('a');
    a.href = `/api/export/series_zip?session_id=${QK.sid}&series_id=${s.id}`;
    a.download = `${seriesName}.zip`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    btn.textContent = '✓';
    setTimeout(() => { btn.disabled = false; btn.textContent = orig; }, 2000);
  } catch (e) {
    alert('下載失敗：' + e.message);
    btn.disabled = false; btn.textContent = orig;
  }
}

/* ── Show series selection panel ───────────────────────────────────────── */
function qkShowExportPanel() {
  const panel  = document.getElementById('qk-export-panel');
  const checks = document.getElementById('qk-series-checks');
  checks.innerHTML = '';

  QK.series.filter(s => s.image_ids.length > 0).forEach(s => {
    const ipp   = autoIpp(s.image_ids.length);
    const pages = Math.ceil(s.image_ids.length / ipp);

    const label = document.createElement('label');
    label.className = 'qk-check-item';

    const cb = document.createElement('input');
    cb.type    = 'checkbox';
    cb.name    = 'qk-series-sel';
    cb.value   = s.id;
    cb.checked = true;

    const text = document.createElement('span');
    text.className = 'qk-check-label';
    text.textContent = s.name || '未命名系列';

    const meta = document.createElement('span');
    meta.className = 'qk-check-meta';
    meta.textContent = `${ippLabel(ipp)} · ${pages} 頁`;

    label.appendChild(cb);
    label.appendChild(text);
    label.appendChild(meta);
    checks.appendChild(label);
  });

  panel.style.display = '';
  panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

/* ── Generate pages + download (mode: 'zip' | 'imgs') ──────────────────── */
async function qkExport(mode) {
  const checked = [...document.querySelectorAll('input[name="qk-series-sel"]:checked')]
    .map(cb => cb.value);
  if (!checked.length) { alert('請至少勾選一個系列'); return; }

  const panel   = document.getElementById('qk-export-panel');
  const zipBtn  = document.getElementById('qk-btn-confirm');
  const imgsBtn = document.getElementById('qk-btn-dl-imgs');
  const activeBtn = mode === 'zip' ? zipBtn : (imgsBtn || zipBtn);
  const origText  = activeBtn ? activeBtn.textContent : '';

  if (zipBtn)  zipBtn.disabled  = true;
  if (imgsBtn) imgsBtn.disabled = true;
  if (activeBtn) activeBtn.textContent = '排版中…';

  try {
    // Sync DOM order → QK.series (catches any drag that didn't fire drop on a thumb)
    document.querySelectorAll('.qk-series-card').forEach(card => {
      const sid = card.dataset.sid;
      const s   = QK.series.find(x => x.id === sid);
      if (!s) return;
      const domIds = [...card.querySelectorAll('.qk-thumb-wrap')].map(t => t.dataset.imgId);
      if (domIds.length > 0) s.image_ids = domIds;
    });

    const selectedSeries = QK.series.filter(s => checked.includes(s.id) && s.image_ids.length > 0);
    // Pass image_ids directly so server doesn't rely on stored state
    const seriesParam = selectedSeries.map(s => ({
      series_id: s.id,
      ipp: autoIpp(s.image_ids.length),
      image_ids: [...s.image_ids],
    }));

    // Generate pages on server
    const r = await fetch('/api/quickmerge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: QK.sid, series: seriesParam }),
    });
    if (!r.ok) throw new Error(await r.text());
    const data = await r.json();

    const names   = selectedSeries.map(s => s.name.trim()).filter(Boolean);
    const baseName = names.length === 1
      ? `併-${names[0]}`
      : names.length > 1 ? `併-${names.join('、')}` : '快速併圖';

    activeBtn.textContent = '下載中…';

    if (mode === 'zip') {
      // Trigger ZIP download
      const a = document.createElement('a');
      a.href = `/api/quickmerge/download?session_id=${QK.sid}&name=${encodeURIComponent(baseName)}`;
      a.download = `${baseName}.zip`;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
    } else {
      // Download each page individually
      const allFiles = (data.pages || []).flatMap(p => p.files || []);
      for (let i = 0; i < allFiles.length; i++) {
        const rel   = allFiles[i];
        const fname = rel.split('/').pop();
        const a     = document.createElement('a');
        a.href     = `/api/image/${QK.sid}/${rel}?dl=1`;
        a.download = fname;
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        if (i < allFiles.length - 1) await new Promise(r => setTimeout(r, 300));
      }
    }

    // Always render page previews
    qkRenderExportPages(data.pages);

    if (activeBtn) activeBtn.textContent = '✓ 完成';
    setTimeout(() => {
      if (zipBtn)  { zipBtn.disabled  = false; zipBtn.textContent  = '↓ 下載 ZIP'; }
      if (imgsBtn) { imgsBtn.disabled = false; imgsBtn.textContent = '↓ 下載圖片'; }
      panel.style.display = 'none';
    }, 2000);

  } catch (e) {
    alert('匯出失敗：' + e.message);
    if (zipBtn)    zipBtn.disabled    = false;
    if (imgsBtn)   imgsBtn.disabled   = false;
    if (activeBtn) activeBtn.textContent = origText;
  }
}

/* ── Render quick merge page previews with individual download buttons ──── */
function qkRenderExportPages(pages) {
  const wrap = document.getElementById('qk-pages-preview');
  if (!wrap || !pages || !pages.length) return;
  wrap.innerHTML = '';

  // Global toolbar
  const toolbar = document.createElement('div');
  toolbar.className = 'qk-pages-toolbar';
  toolbar.innerHTML = `
    <button class="btn btn-secondary btn-sm" id="qk-pages-toggle-all">全選／取消</button>
    <button class="btn btn-success btn-sm"   id="qk-pages-dl-sel">↓ 下載已選</button>`;
  wrap.appendChild(toolbar);

  const bust = Date.now();

  pages.forEach(({ series_name, files }) => {
    if (!files || !files.length) return;

    const section = document.createElement('div');
    section.className = 'qk-pages-section';

    const title = document.createElement('div');
    title.className = 'qk-pages-title';
    title.textContent = series_name || '系列';
    section.appendChild(title);

    const row = document.createElement('div');
    row.className = 'qk-pages-row';

    files.forEach((rel, idx) => {
      const n     = idx + 1;
      const src   = `/api/image/${QK.sid}/${rel}?t=${bust}`;
      const dlSrc = `/api/image/${QK.sid}/${rel}?dl=1`;
      const fname = rel.split('/').pop();

      const card = document.createElement('div');
      card.className = 'page-card';
      card.innerHTML = `
        <label class="page-check-wrap">
          <input type="checkbox" class="page-check qk-page-check" checked
                 data-rel="${rel}" data-fname="${fname}">
          <img src="${src}" alt="第${n}頁" loading="lazy">
          <span class="page-check-badge">✓</span>
        </label>
        <div class="page-footer">
          <span class="page-label">第 ${n} 頁</span>
          <a class="page-dl-btn" href="${dlSrc}" download="${fname}" title="下載第 ${n} 頁">⬇</a>
        </div>`;
      row.appendChild(card);
    });

    section.appendChild(row);
    wrap.appendChild(section);
  });

  // Toggle all
  wrap.querySelector('#qk-pages-toggle-all').addEventListener('click', () => {
    const checks = [...wrap.querySelectorAll('.qk-page-check')];
    const allChecked = checks.every(c => c.checked);
    checks.forEach(c => { c.checked = !allChecked; });
  });

  // Download selected
  wrap.querySelector('#qk-pages-dl-sel').addEventListener('click', async (e) => {
    const checks = [...wrap.querySelectorAll('.qk-page-check:checked')];
    if (!checks.length) { alert('請先勾選要下載的頁面'); return; }
    const btn = e.currentTarget;
    btn.disabled = true; btn.textContent = '下載中…';
    for (let i = 0; i < checks.length; i++) {
      const a = document.createElement('a');
      a.href = `/api/image/${QK.sid}/${checks[i].dataset.rel}?dl=1`;
      a.download = checks[i].dataset.fname;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      if (i < checks.length - 1) await new Promise(r => setTimeout(r, 300));
    }
    btn.disabled = false; btn.textContent = '↓ 下載已選';
  });

  wrap.style.display = '';
  wrap.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

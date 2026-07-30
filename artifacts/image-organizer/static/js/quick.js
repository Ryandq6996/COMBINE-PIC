/* ══════════════════════════════════════════════════════════════════════════
   快速併圖 — Quick Merge Tab
   ══════════════════════════════════════════════════════════════════════════ */

const QK = {
  sid: null,
  series: [],
  images: [],
};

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
  if (count <= 1) return 1;
  if (count <= 2) return 2;
  if (count <= 3) return 3;
  if (count <= 4) return 4;
  if (count <= 6) return 6;
  if (count <= 9) return 9;
  return 12;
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
    document.getElementById('qk-btn-export').addEventListener('click', qkExportAll);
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
    meta.className = 'qk-series-meta';
    meta.textContent = `${s.image_ids.length} 張 · 自動 ${ipp} 張/頁 · ${pages} 頁`;

    hdr.appendChild(nameInp);
    hdr.appendChild(meta);
    card.appendChild(hdr);

    /* ─ Thumbnails ─ */
    const thumbRow = document.createElement('div');
    thumbRow.className = 'qk-thumbs';

    s.image_ids.forEach(id => {
      const img = QK.images.find(i => i.id === id);
      if (!img) return;

      const wrap2 = document.createElement('div');
      wrap2.className = 'qk-thumb-wrap';

      const el = document.createElement('img');
      el.src = qkImgUrl(img.thumb);
      el.className = 'qk-thumb';
      el.loading = 'lazy';

      wrap2.appendChild(el);

      // Move button (only when multiple series)
      if (QK.series.length > 1) {
        const mv = document.createElement('button');
        mv.className = 'qk-move-btn';
        mv.title = '移到其他系列';
        mv.textContent = '⇄';
        mv.addEventListener('click', e => { e.stopPropagation(); showQKMoveMenu(mv, id, s.id); });
        wrap2.appendChild(mv);
      }

      thumbRow.appendChild(wrap2);
    });

    card.appendChild(thumbRow);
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

/* ── Export all series ─────────────────────────────────────────────────── */
async function qkExportAll() {
  const btn = document.getElementById('qk-btn-export');
  btn.disabled = true;
  btn.textContent = '排版中…';

  try {
    const seriesParam = QK.series
      .filter(s => s.image_ids.length > 0)
      .map(s => ({ series_id: s.id, ipp: autoIpp(s.image_ids.length) }));

    if (!seriesParam.length) { alert('沒有可匯出的系列'); return; }

    btn.textContent = '下載中…';

    const r = await fetch('/api/quickmerge', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session_id: QK.sid, series: seriesParam }),
    });
    if (!r.ok) throw new Error(await r.text());

    // Build filename client-side from series names
    const names = QK.series
      .filter(s => s.image_ids.length > 0)
      .map(s => s.name.trim())
      .filter(Boolean);
    const fname = names.length === 1
      ? `併-${names[0]}.zip`
      : names.length > 1 ? `併-${names.join('、')}.zip` : '快速併圖.zip';

    const blob = await r.blob();
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href     = url;
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    btn.textContent = '✓ 下載完成';
    setTimeout(() => { btn.disabled = false; btn.textContent = '⬇ 合併匯出'; }, 3000);

  } catch (e) {
    alert('匯出失敗：' + e.message);
    btn.disabled  = false;
    btn.textContent = '⬇ 合併匯出';
  }
}

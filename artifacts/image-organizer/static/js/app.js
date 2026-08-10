/* ── State ──────────────────────────────────────────────────────────────── */
const ST = {
  sid: null,
  stage: 1,
  images: [],
  series: [],
  imagesPerPage: 4,
  layoutPages: [],
};

/* ── API helpers ─────────────────────────────────────────────────────────── */
async function api(url, body, isForm) {
  const opts = { method: 'POST' };
  if (isForm) {
    opts.body = body;
  } else {
    opts.headers = { 'Content-Type': 'application/json' };
    opts.body = JSON.stringify(body);
  }
  const r = await fetch(url, opts);
  if (!r.ok) {
    const t = await r.text();
    throw new Error(t || r.statusText);
  }
  return r.json();
}

function imgUrl(rel) {
  return `/api/image/${ST.sid}/${rel}`;
}

/* ── Shared: editable series name input ─────────────────────────────────── */
function makeSeriesNameInput(s, extraClass = '') {
  const inp = document.createElement('input');
  inp.className = 'series-name-input' + (extraClass ? ' ' + extraClass : '');
  inp.value = s.name;
  inp.title = '點擊編輯系列名稱';
  inp.addEventListener('change', async () => {
    s.name = inp.value.trim() || s.name;
    inp.value = s.name;
    // Update all other name inputs for this series across stages
    document.querySelectorAll(`[data-rename-sid="${s.id}"]`).forEach(el => {
      if (el !== inp) el.value = s.name;
    });
    try { await api('/api/series/update', { session_id: ST.sid, series: ST.series }); }
    catch (_) {}
  });
  inp.dataset.renameSid = s.id;
  return inp;
}

function makeSeriesDownloadBtn(s) {
  const a = document.createElement('a');
  a.className = 'btn btn-secondary btn-sm src-dl';
  a.href = `/api/export/series_zip?session_id=${ST.sid}&series_id=${s.id}`;
  a.download = '';
  a.textContent = '⬇ 下載此系列';
  return a;
}

/* ── Stage navigation ────────────────────────────────────────────────────── */
function unlockStage(n) {
  const sec = document.getElementById(`s${n}`);
  if (sec) { sec.classList.remove('locked'); sec.classList.add('active'); }
  document.querySelectorAll('.step-item').forEach(el => {
    const s = +el.dataset.stage;
    if (s < n) el.classList.add('done');
    if (s === n) { el.classList.add('active'); el.classList.remove('done'); }
    if (s > n) el.classList.remove('active');
  });
}

function setBadge(stageId, text, cls) {
  const b = document.getElementById(`s${stageId}-badge`);
  if (!b) return;
  b.textContent = text;
  b.className = 'badge' + (cls ? ` ${cls}` : '');
}

function scrollTo(id) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* ════════════════════════════════════════════════════════════════════════════
   STAGE 1 – Upload
════════════════════════════════════════════════════════════════════════════ */
function initStage1() {
  const dz = document.getElementById('dropzone');
  const fi = document.getElementById('file-input');
  const btnAnalyze = document.getElementById('btn-analyze');

  dz.addEventListener('click', () => fi.click());
  dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('dragover'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
  dz.addEventListener('drop', e => {
    e.preventDefault();
    dz.classList.remove('dragover');
    handleFiles([...e.dataTransfer.files]);
  });
  fi.addEventListener('change', () => handleFiles([...fi.files]));

  btnAnalyze.addEventListener('click', async () => {
    setBadge(1, '執行中', 'running');
    btnAnalyze.disabled = true;
    btnAnalyze.textContent = '分析中...';
    try {
      const res = await api('/api/series/analyze', { session_id: ST.sid });
      ST.series = res.series;
      ST.images = res.images.length ? res.images : ST.images;
      setBadge(1, '完成', 'done');
      unlockStage(2);
      renderSeries();
      scrollTo('s2');
    } catch (e) {
      setBadge(1, '錯誤', '');
      alert('分析失敗：' + e.message);
      btnAnalyze.disabled = false;
      btnAnalyze.textContent = '開始分析圖片系列 →';
    }
  });
}

async function handleFiles(files) {
  const allowed = files.filter(f => /\.(png|jpe?g)$/i.test(f.name));
  if (!allowed.length) return;

  const fd = new FormData();
  fd.append('session_id', ST.sid);
  allowed.forEach(f => fd.append('images', f));

  setBadge(1, '上傳中', 'running');
  try {
    const res = await api('/api/upload', fd, true);
    ST.images.push(...res.images);
    renderThumbs();
    document.getElementById('upload-info').style.display = '';
    document.getElementById('upload-count').textContent = `${ST.images.length} 張圖片`;
    document.getElementById('btn-analyze').disabled = ST.images.length === 0;
    setBadge(1, `${ST.images.length} 張`, '');
  } catch (e) {
    alert('上傳失敗：' + e.message);
    setBadge(1, '上傳失敗', '');
  }
}

function renderThumbs() {
  const grid = document.getElementById('thumb-grid');
  grid.innerHTML = '';
  ST.images.slice(-60).forEach(img => {
    const card = document.createElement('div');
    card.className = 'thumb-card';
    card.innerHTML = `<img src="${imgUrl(img.thumb)}" alt="" loading="lazy">`;
    grid.appendChild(card);
  });
}

/* ════════════════════════════════════════════════════════════════════════════
   STAGE 2 – Series
════════════════════════════════════════════════════════════════════════════ */
const _stDrag = { imgId: null, fromSid: null };

function bindMainDrag(el, imgId, sid, thumbsEl) {
  el.draggable = true;

  el.addEventListener('dragstart', e => {
    _stDrag.imgId   = imgId;
    _stDrag.fromSid = sid;
    el.classList.add('st-dragging');
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', imgId);
  });

  el.addEventListener('dragend', () => {
    el.classList.remove('st-dragging');
    document.querySelectorAll('.series-thumb.drag-over').forEach(x => x.classList.remove('drag-over'));
    _stDrag.imgId = null;
    _stDrag.fromSid = null;
  });

  el.addEventListener('dragover', e => {
    if (_stDrag.fromSid !== sid) return; // only same-series
    e.preventDefault();
    e.stopPropagation();
    if (_stDrag.imgId === imgId) return;
    document.querySelectorAll('.series-thumb.drag-over').forEach(x => x.classList.remove('drag-over'));
    el.classList.add('drag-over');
    const dragging = thumbsEl.querySelector('.st-dragging');
    if (dragging && dragging !== el) {
      const rect = el.getBoundingClientRect();
      if (e.clientX < rect.left + rect.width / 2) thumbsEl.insertBefore(dragging, el);
      else thumbsEl.insertBefore(dragging, el.nextSibling);
    }
  });

  el.addEventListener('dragleave', () => el.classList.remove('drag-over'));

  el.addEventListener('drop', e => {
    e.preventDefault();
    e.stopPropagation();
    el.classList.remove('drag-over');
    if (!_stDrag.imgId || _stDrag.imgId === imgId || _stDrag.fromSid !== sid) return;
    const s = ST.series.find(x => x.id === sid);
    if (s) s.image_ids = [...thumbsEl.querySelectorAll('.series-thumb')].map(x => x.dataset.imgId);
    syncSeriesState();
  });
}

function batchMoveImages(imgIds, fromSid, toSid) {
  const from = ST.series.find(s => s.id === fromSid);
  const to   = ST.series.find(s => s.id === toSid);
  if (!from || !to) return;
  const set = new Set(imgIds);
  from.image_ids = from.image_ids.filter(id => !set.has(id));
  to.image_ids.push(...imgIds);
  syncSeriesState();
  renderSeries();
}

function showBatchMoveMenu(btn, imgIds, fromSid, onDone) {
  const menu  = document.getElementById('move-menu');
  const items = document.getElementById('move-menu-items');
  items.innerHTML = `<div class="move-menu-title">移至系列（${imgIds.length} 張）</div>`;
  ST.series.forEach(s => {
    if (s.id === fromSid) return;
    const b = document.createElement('button');
    b.className = 'move-menu-item';
    b.textContent = s.name;
    b.addEventListener('click', () => {
      batchMoveImages(imgIds, fromSid, s.id);
      menu.style.display = 'none';
      onDone();
    });
    items.appendChild(b);
  });
  if (ST.series.filter(s => s.id !== fromSid).length === 0) {
    items.innerHTML += '<div class="move-menu-empty">目前只有一個系列</div>';
  }
  const r = btn.getBoundingClientRect();
  menu.style.top  = (r.bottom + 4) + 'px';
  menu.style.left = Math.min(r.left, window.innerWidth - 180) + 'px';
  menu.style.display = '';
  if (_moveCleanup) _moveCleanup();
  const close = e => { if (!menu.contains(e.target)) { menu.style.display = 'none'; document.removeEventListener('click', close); } };
  setTimeout(() => document.addEventListener('click', close), 10);
  _moveCleanup = () => document.removeEventListener('click', close);
}
function renderSeries() {
  const wrap = document.getElementById('series-container');
  wrap.innerHTML = '';
  const container = document.createElement('div');
  container.className = 'series-container';
  wrap.appendChild(container);

  ST.series.forEach(s => container.appendChild(makeSeriesCard(s)));

  const hasImages = ST.series.some(s => s.image_ids.length > 0);
  document.getElementById('btn-to-crop').disabled = !hasImages;
  const nonEmpty = ST.series.filter(s => s.image_ids.length > 0).length;
  setBadge(2, nonEmpty ? `${nonEmpty} 個系列` : '系列為空', nonEmpty ? '' : 'warn');
}

function makeSeriesCard(s) {
  const card = document.createElement('div');
  card.className = 'series-card open';
  card.dataset.sid = s.id;

  const header = document.createElement('div');
  header.className = 'series-card-header';
  header.innerHTML = `
    <span class="series-chevron">›</span>
    <input class="series-name-input" value="${escHtml(s.name)}" data-sid="${s.id}">
    <span class="series-count">${s.image_ids.length} 張</span>
    <button class="btn btn-danger btn-sm" data-del="${s.id}">刪除</button>
  `;
  header.querySelector('.series-chevron').addEventListener('click', () => {
    card.classList.toggle('open');
  });
  header.querySelector('[data-del]').addEventListener('click', e => {
    e.stopPropagation();
    deleteSeries(s.id);
  });
  header.querySelector('.series-name-input').addEventListener('change', e => {
    s.name = e.target.value;
    syncSeriesState();
  });

  // Batch-move button (shown when checkboxes selected)
  const batchBtn = document.createElement('button');
  batchBtn.className = 'btn btn-secondary btn-sm batch-move-btn';
  batchBtn.style.display = 'none';
  header.appendChild(batchBtn);

  const selected = new Set();
  function updateBatchBtn() {
    if (selected.size > 0) {
      batchBtn.style.display = '';
      batchBtn.textContent = `移至… (${selected.size})`;
    } else {
      batchBtn.style.display = 'none';
    }
  }
  batchBtn.addEventListener('click', () =>
    showBatchMoveMenu(batchBtn, [...selected], s.id, () => { selected.clear(); updateBatchBtn(); })
  );

  const body = document.createElement('div');
  body.className = 'series-body';
  const thumbs = document.createElement('div');
  thumbs.className = 'series-thumbs';

  s.image_ids.forEach(id => {
    const img = ST.images.find(i => i.id === id);
    if (!img) return;
    const t = document.createElement('div');
    t.className = 'series-thumb';
    t.dataset.imgId = id;

    const imgEl = document.createElement('img');
    imgEl.src = imgUrl(img.thumb);
    imgEl.alt = '';
    imgEl.loading = 'lazy';
    t.appendChild(imgEl);

    // Overlay: checkbox (left) + delete (right)
    const ov = document.createElement('div');
    ov.className = 'st-overlay';

    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.className = 'thumb-check';
    cb.addEventListener('change', e => {
      e.stopPropagation();
      if (cb.checked) selected.add(id); else selected.delete(id);
      t.classList.toggle('thumb-selected', cb.checked);
      updateBatchBtn();
    });
    ov.appendChild(cb);

    const delBtn = document.createElement('button');
    delBtn.className = 'tc-del-btn';
    delBtn.title = '刪除此圖片';
    delBtn.textContent = '×';
    delBtn.addEventListener('click', e => { e.stopPropagation(); deleteImage(id, s.id); });
    ov.appendChild(delBtn);

    t.appendChild(ov);

    bindMainDrag(t, id, s.id, thumbs);
    thumbs.appendChild(t);
  });

  body.appendChild(thumbs);
  card.appendChild(header);
  card.appendChild(body);
  return card;
}

function deleteSeries(sid) {
  const s = ST.series.find(x => x.id === sid);
  if (!s) return;
  // Move images to first other series or create unassigned
  const others = ST.series.filter(x => x.id !== sid);
  if (others.length === 0) {
    // Can't delete last series
    return;
  }
  const target = others[0];
  target.image_ids.push(...s.image_ids);
  ST.series = others;
  syncSeriesState();
  renderSeries();
}

function addNewSeries() {
  const id = `s_${Date.now()}`;
  ST.series.push({ id, name: `新系列 ${ST.series.length + 1}`, crop: { top: 0, bottom: 0, left: 0, right: 0 }, image_ids: [] });
  syncSeriesState();
  renderSeries();
}

function syncSeriesState() {
  const idToSeries = {};
  ST.series.forEach(s => s.image_ids.forEach(id => { idToSeries[id] = s.id; }));
  ST.images.forEach(img => { img.series_id = idToSeries[img.id] || null; });
  // Auto-update count badges in cards
  document.querySelectorAll('.series-card').forEach(card => {
    const sid = card.dataset.sid;
    const s = ST.series.find(x => x.id === sid);
    if (s) {
      const badge = card.querySelector('.series-count');
      if (badge) badge.textContent = `${s.image_ids.length} 張`;
    }
  });
}

async function saveSeriesAndContinue() {
  try {
    await api('/api/series/update', { session_id: ST.sid, series: ST.series });
  } catch (e) { /* non-fatal */ }
  setBadge(2, '完成', 'done');
  unlockStage(3);
  renderCropEditors();
  scrollTo('s3');
}

/* ── Move menu ───────────────────────────────────────────────────────────── */
let _moveCleanup = null;
function showMoveMenu(btn, imgId, currentSid) {
  const menu = document.getElementById('move-menu');
  const items = document.getElementById('move-menu-items');
  items.innerHTML = `<div class="move-menu-title">移至系列</div>`;
  ST.series.forEach(s => {
    if (s.id === currentSid) return;
    const b = document.createElement('button');
    b.className = 'move-menu-item';
    b.textContent = s.name;
    b.addEventListener('click', () => {
      moveImage(imgId, currentSid, s.id);
      menu.style.display = 'none';
    });
    items.appendChild(b);
  });

  // Guard: no other series to move to
  if (ST.series.filter(s => s.id !== currentSid).length === 0) {
    items.innerHTML += '<div class="move-menu-empty">目前只有一個系列<br>請先新增其他系列</div>';
  }

  // position: fixed → use viewport coords only (no scrollY)
  const r = btn.getBoundingClientRect();
  const top = r.bottom + 4;
  const left = Math.min(r.left, window.innerWidth - 180);
  menu.style.top = top + 'px';
  menu.style.left = left + 'px';
  menu.style.display = '';

  if (_moveCleanup) _moveCleanup();
  const close = e => {
    if (!menu.contains(e.target)) {
      menu.style.display = 'none';
      document.removeEventListener('click', close);
    }
  };
  setTimeout(() => document.addEventListener('click', close), 10);
  _moveCleanup = () => document.removeEventListener('click', close);
}

function deleteImage(imgId, sid) {
  const s = ST.series.find(x => x.id === sid);
  if (!s) return;
  s.image_ids = s.image_ids.filter(id => id !== imgId);
  ST.images = ST.images.filter(i => i.id !== imgId);
  syncSeriesState();
  renderSeries();
}

function moveImage(imgId, fromSid, toSid) {
  const from = ST.series.find(s => s.id === fromSid);
  const to = ST.series.find(s => s.id === toSid);
  if (!from || !to) return;
  from.image_ids = from.image_ids.filter(id => id !== imgId);
  to.image_ids.push(imgId);
  syncSeriesState();
  renderSeries();
}

/* ════════════════════════════════════════════════════════════════════════════
   STAGE 3 – Crop settings
════════════════════════════════════════════════════════════════════════════ */
function renderCropEditors() {
  const wrap = document.getElementById('crop-editors');
  wrap.innerHTML = '';
  setBadge(3, '設定中', 'running');

  ST.series.forEach(s => {
    if (!s.image_ids.length) return;
    const repImg = ST.images.find(img => img.id === s.image_ids[0]);
    if (!repImg) return;
    wrap.appendChild(makeCropEditor(s, repImg));
  });

  const hasCropTargets = ST.series.some(s => s.image_ids.length > 0);
  document.getElementById('btn-apply-crop').disabled = !hasCropTargets;
}

function makeCropEditor(s, repImg) {
  const crop = s.crop || { top: 0, bottom: 0, left: 0, right: 0 };
  const iw = repImg.width || 1000;
  const ih = repImg.height || 1000;
  const maxH = Math.floor(ih / 2);
  const maxW = Math.floor(iw / 2);

  const div = document.createElement('div');
  div.className = 'crop-editor';
  div.dataset.sid = s.id;
  const titleRow = document.createElement('div');
  titleRow.className = 'crop-editor-title';
  titleRow.appendChild(makeSeriesNameInput(s));
  const countBadge = document.createElement('span');
  countBadge.className = 'series-count';
  countBadge.textContent = `${s.image_ids.length} 張`;
  titleRow.appendChild(countBadge);
  titleRow.appendChild(makeSeriesDownloadBtn(s));

  div.appendChild(titleRow);
  const cropHtml = document.createElement('div');
  cropHtml.innerHTML = `
    <div class="crop-layout">
      <div class="crop-preview-wrap" id="cpw-${s.id}">
        <img id="cimg-${s.id}" src="${imgUrl(repImg.thumb)}" alt="" crossorigin>
        <div class="crop-shade top"  id="cst-${s.id}"></div>
        <div class="crop-shade bottom" id="csb-${s.id}"></div>
        <div class="crop-shade left"   id="csl-${s.id}"></div>
        <div class="crop-shade right"  id="csr-${s.id}"></div>
      </div>
      <div class="crop-controls">
        ${makeCropRow('top', '上方', crop.top, maxH, s.id)}
        ${makeCropRow('bottom', '下方', crop.bottom, maxH, s.id)}
        ${makeCropRow('left', '左側', crop.left, maxW, s.id)}
        ${makeCropRow('right', '右側', crop.right, maxW, s.id)}
        <div class="hint-text" style="margin-top:.5rem">單位：像素（圖片尺寸 ${iw}×${ih}）</div>
        <button class="btn btn-secondary btn-sm crop-apply-btn" data-sid="${s.id}">✓ 套用到此系列</button>
      </div>
    </div>`;
  div.appendChild(cropHtml.firstElementChild);

  // Wire sliders
  ['top', 'bottom', 'left', 'right'].forEach(side => {
    const slider = div.querySelector(`#cr-${s.id}-${side}`);
    const valInput = div.querySelector(`#cv-${s.id}-${side}`);
    const sync = () => {
      const v = +slider.value;
      valInput.value = v;
      crop[side] = v;
      updateCropOverlay(s.id, crop, repImg);
    };
    slider.addEventListener('input', sync);
    valInput.addEventListener('change', () => {
      slider.value = valInput.value;
      sync();
    });
  });

  div.querySelector('.crop-apply-btn').addEventListener('click', async () => {
    const btn = div.querySelector('.crop-apply-btn');
    btn.disabled = true;
    btn.textContent = '儲存中...';
    try {
      await api('/api/crop/set', { session_id: ST.sid, series_id: s.id, crop: { ...crop } });
      btn.textContent = '✓ 已儲存';
      setTimeout(() => { btn.textContent = '✓ 套用到此系列'; btn.disabled = false; }, 1500);
    } catch {
      btn.disabled = false;
      btn.textContent = '✓ 套用到此系列';
    }
  });

  // Initial overlay
  const img = div.querySelector(`#cimg-${s.id}`);
  img.addEventListener('load', () => updateCropOverlay(s.id, crop, repImg));
  if (img.complete) updateCropOverlay(s.id, crop, repImg);

  return div;
}

function makeCropRow(side, label, val, max, sid) {
  return `<div class="crop-row">
    <label>${label}</label>
    <input type="range" id="cr-${sid}-${side}" min="0" max="${max}" value="${val}" step="1">
    <input type="number" class="crop-val" id="cv-${sid}-${side}" min="0" max="${max}" value="${val}">
  </div>`;
}

function updateCropOverlay(sid, crop, repImg) {
  const imgEl = document.getElementById(`cimg-${sid}`);
  if (!imgEl) return;
  const rw = imgEl.offsetWidth || imgEl.naturalWidth || 240;
  const rh = imgEl.offsetHeight || imgEl.naturalHeight || 320;
  const iw = repImg.width || 1;
  const ih = repImg.height || 1;
  const scaleX = rw / iw;
  const scaleY = rh / ih;

  const tp = crop.top * scaleY;
  const bp = crop.bottom * scaleY;
  const lp = crop.left * scaleX;
  const rp = crop.right * scaleX;

  const st = document.getElementById(`cst-${sid}`);
  const sb = document.getElementById(`csb-${sid}`);
  const sl = document.getElementById(`csl-${sid}`);
  const sr = document.getElementById(`csr-${sid}`);
  if (!st) return;

  st.style.height = tp + 'px';
  sb.style.height = bp + 'px';
  sl.style.top = tp + 'px';
  sl.style.bottom = bp + 'px';
  sl.style.width = lp + 'px';
  sr.style.top = tp + 'px';
  sr.style.bottom = bp + 'px';
  sr.style.width = rp + 'px';
}

async function applyCrop() {
  setBadge(4, '裁切中', 'running');
  document.getElementById('crop-fill').style.width = '30%';
  document.getElementById('crop-status').textContent = '套用裁切設定中...';

  try {
    const res = await api('/api/crop/apply', { session_id: ST.sid });
    // Update local state
    res.images.forEach(u => {
      const img = ST.images.find(i => i.id === u.id);
      if (img) img.cropped = u.cropped;
    });

    document.getElementById('crop-fill').style.width = '100%';
    document.getElementById('crop-status').textContent = `完成，已裁切 ${res.updated} 張圖片`;
    setBadge(3, '完成', 'done');
    setBadge(4, '完成', 'done');

    // Show per-series result cards with download buttons
    const grid = document.getElementById('crop-result-grid');
    grid.innerHTML = '';
    grid.style.display = '';
    ST.series.forEach(s => {
      if (!s.image_ids.length) return;
      const card = document.createElement('div');
      card.className = 'series-result-card';

      const thumbsHtml = s.image_ids.slice(0, 8).map(id => {
        const img = ST.images.find(i => i.id === id);
        if (!img) return '';
        const rel = img.cropped || img.thumb;
        return `<img src="${imgUrl(rel)}" alt="" loading="lazy">`;
      }).join('');

      const srcHeader = document.createElement('div');
      srcHeader.className = 'src-header';
      srcHeader.appendChild(makeSeriesNameInput(s));
      const cntSpan = document.createElement('span');
      cntSpan.className = 'src-count';
      cntSpan.textContent = `${s.image_ids.length} 張`;
      srcHeader.appendChild(cntSpan);
      srcHeader.appendChild(makeSeriesDownloadBtn(s));

      const thumbsDiv = document.createElement('div');
      thumbsDiv.className = 'src-thumbs';
      thumbsDiv.innerHTML = thumbsHtml;

      card.appendChild(srcHeader);
      card.appendChild(thumbsDiv);
      grid.appendChild(card);
    });

    document.getElementById('btn-to-sort').disabled = false;
  } catch (e) {
    document.getElementById('crop-status').textContent = '裁切失敗：' + e.message;
    setBadge(4, '錯誤', '');
  }
}

/* ════════════════════════════════════════════════════════════════════════════
   STAGE 5 – Sort
════════════════════════════════════════════════════════════════════════════ */
async function initSort() {
  setBadge(5, '排序中', 'running');
  try {
    const res = await api('/api/sort/suggest', { session_id: ST.sid });
    ST.series = res.series || ST.series;
    renderSortArea();
    setBadge(5, '拖曳排序', '');
  } catch {
    renderSortArea();
    setBadge(5, '拖曳排序', '');
  }
}

function renderSortArea() {
  const area = document.getElementById('sort-area');
  area.innerHTML = '';

  ST.series.forEach(s => {
    if (!s.image_ids.length) return;
    const wrap = document.createElement('div');
    wrap.className = 'sort-series';
    const sortTitle = document.createElement('div');
    sortTitle.className = 'sort-series-title';
    sortTitle.appendChild(makeSeriesNameInput(s));
    sortTitle.appendChild(makeSeriesDownloadBtn(s));
    wrap.appendChild(sortTitle);
    const list = document.createElement('div');
    list.className = 'sort-list';
    list.dataset.sid = s.id;

    s.image_ids.forEach(id => {
      const img = ST.images.find(i => i.id === id);
      if (!img) return;
      const item = document.createElement('div');
      item.className = 'sort-item';
      item.draggable = true;
      item.dataset.id = id;
      const rel = img.cropped || img.thumb;
      item.innerHTML = `<img src="${imgUrl(rel)}" alt="" loading="lazy">`;
      bindDrag(item, list);
      list.appendChild(item);
    });

    wrap.appendChild(list);
    area.appendChild(wrap);
  });
}

function bindDrag(item, list) {
  item.addEventListener('dragstart', e => {
    e.dataTransfer.setData('text/plain', item.dataset.id);
    item.classList.add('dragging');
    list.dataset.draggingSid = list.dataset.sid;
  });
  item.addEventListener('dragend', () => {
    item.classList.remove('dragging');
    document.querySelectorAll('.sort-item.drag-over').forEach(el => el.classList.remove('drag-over'));
    saveSortOrder();
  });
  item.addEventListener('dragover', e => {
    e.preventDefault();
    document.querySelectorAll('.sort-item.drag-over').forEach(el => el.classList.remove('drag-over'));
    item.classList.add('drag-over');
    const dragging = list.querySelector('.dragging');
    if (dragging && dragging !== item) {
      const rect = item.getBoundingClientRect();
      const midX = rect.left + rect.width / 2;
      if (e.clientX < midX) list.insertBefore(dragging, item);
      else list.insertBefore(dragging, item.nextSibling);
    }
  });
}

function saveSortOrder() {
  const order = {};
  document.querySelectorAll('.sort-list').forEach(list => {
    const sid = list.dataset.sid;
    order[sid] = [...list.querySelectorAll('.sort-item')].map(el => el.dataset.id);
    const s = ST.series.find(x => x.id === sid);
    if (s) s.image_ids = order[sid];
  });
  api('/api/sort/save', { session_id: ST.sid, order }).catch(() => {});
}

/* ════════════════════════════════════════════════════════════════════════════
   STAGE 6 – Layout
════════════════════════════════════════════════════════════════════════════ */
function initLayout() {
  updateLayoutCalc();
  document.querySelectorAll('input[name=ipp]').forEach(r => {
    r.addEventListener('change', updateLayoutCalc);
  });
}

function renderSeriesSelector() {
  const sel = document.getElementById('series-selector');
  if (!sel) return;
  if (ST.series.length <= 1) { sel.style.display = 'none'; return; }
  sel.style.display = '';
  sel.innerHTML = '<p class="config-label" style="margin-bottom:.5rem">選擇要排版的系列：</p>';
  const list = document.createElement('div');
  list.className = 'series-check-list';
  ST.series.forEach(s => {
    const lbl = document.createElement('label');
    lbl.className = 'series-check-item';
    lbl.innerHTML = `<input type="checkbox" name="series_sel" value="${s.id}" checked>`;
    lbl.appendChild(makeSeriesNameInput(s, 'sc-name'));
    const scCount = document.createElement('span');
    scCount.className = 'sc-count';
    scCount.textContent = `${s.image_ids.length} 張`;
    lbl.appendChild(scCount);
    lbl.appendChild(makeSeriesDownloadBtn(s));
    lbl.querySelector('input').addEventListener('change', updateLayoutCalc);
    list.appendChild(lbl);
  });
  sel.appendChild(list);
}

function getSelectedSeriesIds() {
  const boxes = document.querySelectorAll('input[name=series_sel]');
  if (!boxes.length) return ST.series.map(s => s.id);
  const checked = [...boxes].filter(b => b.checked).map(b => b.value);
  return checked.length ? checked : ST.series.map(s => s.id);
}

function updateLayoutCalc() {
  const ipp = +getIpp();
  const selSids = getSelectedSeriesIds();
  const total = ST.images.filter(img => selSids.includes(img.series_id)).length || ST.images.length;
  const pages = Math.ceil(total / ipp);
  const sTag = selSids.length < ST.series.length ? `${selSids.length}/${ST.series.length} 個系列，` : '';
  document.getElementById('layout-calc').textContent =
    `共 ${total} 張（${sTag}每頁 ${ipp} 張）→ 預計 ${pages} 頁`;
}

function getIpp() {
  const checked = document.querySelector('input[name=ipp]:checked');
  return checked ? +checked.value : 4;
}

async function generateLayout() {
  const ipp = getIpp();
  setBadge(6, '排版中', 'running');
  document.getElementById('btn-generate').disabled = true;
  document.getElementById('btn-generate').textContent = '排版中...';
  try {
    const selSids = getSelectedSeriesIds();
    const imageIds = [];
    for (const s of ST.series) {
      if (selSids.includes(s.id)) imageIds.push(...(s.image_ids || []));
    }
    const res = await api('/api/layout/generate', {
      session_id: ST.sid,
      images_per_page: ipp,
      image_ids: imageIds.length ? imageIds : null,
    });
    ST.layoutPages = res.pages;
    ST.imagesPerPage = ipp;
    ST.layoutSeriesIds = selSids;
    renderLayoutPreview(res.pages, 'layout-preview-grid');
    setBadge(6, `${res.total_pages} 頁`, 'done');
    unlockStage(7);
    renderLayoutPreview(res.pages, 'export-preview');
    setBadge(7, `${res.total_pages} 頁`, '');
    scrollTo('s7');
  } catch (e) {
    alert('排版失敗：' + e.message);
    setBadge(6, '錯誤', '');
  } finally {
    document.getElementById('btn-generate').disabled = false;
    document.getElementById('btn-generate').textContent = '開始排版 →';
  }
}

function renderLayoutPreview(pages, containerId) {
  const wrap = document.getElementById(containerId);
  wrap.innerHTML = '';
  const bust = Date.now();
  pages.forEach((rel, i) => {
    const n = i + 1;
    const card = document.createElement('div');
    card.className = 'page-card';
    const fname = `page_${String(n).padStart(3, '0')}.jpg`;
    const src   = `${imgUrl(rel)}?t=${bust}`;
    const dlSrc = `${imgUrl(rel)}?dl=1`;
    card.innerHTML = `
      <label class="page-check-wrap">
        <input type="checkbox" class="page-check" checked data-rel="${rel}" data-fname="${fname}">
        <img src="${src}" alt="第${n}頁" loading="lazy">
        <span class="page-check-badge">✓</span>
      </label>
      <div class="page-footer">
        <span class="page-label">第 ${n} 頁</span>
        <a class="page-dl-btn" href="${dlSrc}" download="${fname}" title="下載第 ${n} 頁">⬇</a>
      </div>`;
    wrap.appendChild(card);
  });
}

/* ════════════════════════════════════════════════════════════════════════════
   STAGE 7 – Export
════════════════════════════════════════════════════════════════════════════ */
function initExport() {
  document.getElementById('btn-dl-png').addEventListener('click', () => {
    setBadge(7, '下載中', 'running');
    const name = getLayoutName();
    window.location.href = `/api/export/png?session_id=${ST.sid}&name=${encodeURIComponent(name)}`;
    setTimeout(() => setBadge(7, '完成', 'done'), 2000);
  });
  document.getElementById('btn-dl-pdf').addEventListener('click', () => {
    setBadge(7, '下載中', 'running');
    window.location.href = `/api/export/pdf?session_id=${ST.sid}`;
    setTimeout(() => setBadge(7, '完成', 'done'), 3000);
  });
  const dlImgsBtn = document.getElementById('btn-dl-imgs');
  if (dlImgsBtn) dlImgsBtn.addEventListener('click', async () => {
    const checks = [...document.querySelectorAll('#export-preview .page-check:checked')];
    if (!checks.length) { alert('請先勾選要下載的頁面'); return; }
    setBadge(7, '下載中', 'running');
    const layoutName = getLayoutName();
    for (let i = 0; i < checks.length; i++) {
      const rel   = checks[i].dataset.rel;
      const fname = checks[i].dataset.fname.replace(/\.jpg$/, '') || `page_${String(i+1).padStart(3,'0')}`;
      const a     = document.createElement('a');
      a.href     = `${imgUrl(rel)}?dl=1`;
      a.download = `併-${layoutName}_${fname}`;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      if (i < checks.length - 1) await new Promise(r => setTimeout(r, 300));
    }
    setBadge(7, '完成', 'done');
  });

  const toggleAllBtn = document.getElementById('btn-toggle-all');
  if (toggleAllBtn) toggleAllBtn.addEventListener('click', () => {
    const checks = [...document.querySelectorAll('#export-preview .page-check')];
    const allChecked = checks.every(c => c.checked);
    checks.forEach(c => { c.checked = !allChecked; });
  });
}

function getLayoutName() {
  const ids = ST.layoutSeriesIds || ST.series.map(s => s.id);
  const names = ST.series
    .filter(s => ids.includes(s.id))
    .map(s => (s.name || '').trim())
    .filter(Boolean);
  return names.join('、') || '併圖縮排';
}

/* ── Utils ────────────────────────────────────────────────────────────────── */
function escHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/* ── Reset session ───────────────────────────────────────────────────────── */
async function resetSession() {
  try { await api('/api/session/clear', { session_id: ST.sid }); } catch {}
  // Remember current tab so reload lands on the same one
  const activeTab = document.querySelector('.main-tab.active');
  if (activeTab) sessionStorage.setItem('activeTab', activeTab.dataset.tab);
  location.reload();
}

/* ════════════════════════════════════════════════════════════════════════════
   Boot
════════════════════════════════════════════════════════════════════════════ */
(async () => {
  const res = await fetch('/api/session/new', { method: 'POST' });
  const { session_id } = await res.json();
  ST.sid = session_id;

  initStage1();
  initLayout();
  initExport();

  document.getElementById('btn-reset').addEventListener('click', resetSession);
  document.getElementById('btn-add-series').addEventListener('click', addNewSeries);
  document.getElementById('btn-to-crop').addEventListener('click', saveSeriesAndContinue);

  document.getElementById('btn-apply-crop').addEventListener('click', async () => {
    // Auto-save all series crop settings before applying (in case user skipped the per-series save button)
    await Promise.all(ST.series.map(s =>
      api('/api/crop/set', { session_id: ST.sid, series_id: s.id, crop: { ...(s.crop || {top:0,bottom:0,left:0,right:0}) } })
        .catch(() => {})
    ));
    setBadge(3, '完成', 'done');
    unlockStage(4);
    scrollTo('s4');
    await applyCrop();
  });

  document.getElementById('btn-to-sort').addEventListener('click', async () => {
    setBadge(4, '完成', 'done');
    unlockStage(5);
    scrollTo('s5');
    await initSort();
  });

  document.getElementById('btn-to-layout').addEventListener('click', () => {
    saveSortOrder();
    setBadge(5, '完成', 'done');
    unlockStage(6);
    scrollTo('s6');
    renderSeriesSelector();
    updateLayoutCalc();
  });

  document.getElementById('btn-generate').addEventListener('click', generateLayout);
})();

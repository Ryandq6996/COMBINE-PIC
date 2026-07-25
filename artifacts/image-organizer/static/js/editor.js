/* ══════════════════════════════════════════════════════════════════════════
   增文上圖 — Canvas Frame Editor
   ══════════════════════════════════════════════════════════════════════════ */

/* ── Tab switching ─────────────────────────────────────────────────────── */
(function initTabs() {
  const tabs = document.querySelectorAll('.main-tab');
  const stepNav = document.getElementById('step-nav');
  const btnReset = document.getElementById('btn-reset');
  const mergeTab = document.getElementById('tab-merge');
  const annotateTab = document.getElementById('tab-annotate');

  tabs.forEach(btn => {
    btn.addEventListener('click', () => {
      tabs.forEach(t => t.classList.remove('active'));
      btn.classList.add('active');
      const tab = btn.dataset.tab;
      if (tab === 'merge') {
        mergeTab.style.display = '';
        annotateTab.style.display = 'none';
        stepNav.style.display = '';
        btnReset.style.display = '';
      } else {
        mergeTab.style.display = 'none';
        annotateTab.style.display = '';
        stepNav.style.display = 'none';
        btnReset.style.display = 'none';
      }
    });
  });
})();

/* ── Editor state ──────────────────────────────────────────────────────── */
const ED = {
  image: null,      // HTMLImageElement
  imgW: 0, imgH: 0,
  canvasW: 0, canvasH: 0,
  scale: 1,         // canvas display px / image px
  frames: [],
  nextId: 1,
  selected: null,   // frame id or null
  // interaction
  dragging: false,
  resizing: false,
  resizeHandle: null,  // 'tl','tc','tr','ml','mr','bl','bc','br'
  dragStart: null,     // { mx, my, fx, fy, fw, fh }
  // color wheel state
  textHue: 0, textSat: 100, textLight: 50,
  borderHue: 210, borderSat: 80, borderLight: 70,
};

const HANDLE_R = 7;  // resize handle radius px

/* ── DOM refs ──────────────────────────────────────────────────────────── */
let canvas, ctx;

function edEl(id) { return document.getElementById(id); }

/* ── Init ──────────────────────────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
  canvas = edEl('ed-canvas');
  ctx = canvas.getContext('2d');

  // Upload
  const dz = edEl('ed-dropzone');
  const fi = edEl('ed-file-input');
  dz.addEventListener('click', () => fi.click());
  dz.addEventListener('dragover', e => { e.preventDefault(); dz.classList.add('dragover'); });
  dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
  dz.addEventListener('drop', e => { e.preventDefault(); dz.classList.remove('dragover'); loadImageFile(e.dataTransfer.files[0]); });
  fi.addEventListener('change', () => { if (fi.files[0]) loadImageFile(fi.files[0]); fi.value = ''; });

  edEl('ed-change-img').addEventListener('click', () => fi.click());
  edEl('ed-add-rect').addEventListener('click', () => addFrame('rect'));
  edEl('ed-add-circle').addEventListener('click', () => addFrame('circle'));
  edEl('ed-delete-frame').addEventListener('click', deleteSelected);
  edEl('ed-download').addEventListener('click', downloadImage);

  // Props
  edEl('ed-text-input').addEventListener('input', () => { updateSelected('text', edEl('ed-text-input').value); render(); });
  edEl('ed-font-size').addEventListener('input', () => {
    const v = +edEl('ed-font-size').value;
    edEl('ed-font-size-val').textContent = v;
    updateSelected('fontSize', v); render();
  });
  edEl('ed-border-width').addEventListener('input', () => {
    const v = +edEl('ed-border-width').value;
    edEl('ed-border-width-val').textContent = v;
    updateSelected('borderWidth', v); render();
  });
  edEl('ed-lightness').addEventListener('input', () => {
    ED.textLight = +edEl('ed-lightness').value;
    applyTextColor(); render();
  });
  edEl('ed-border-lightness').addEventListener('input', () => {
    ED.borderLight = +edEl('ed-border-lightness').value;
    applyBorderColor(); render();
  });

  // Canvas interaction
  canvas.addEventListener('mousedown', onMouseDown);
  canvas.addEventListener('mousemove', onMouseMove);
  canvas.addEventListener('mouseup', onMouseUp);
  canvas.addEventListener('mouseleave', onMouseUp);

  // Touch support
  canvas.addEventListener('touchstart', e => { e.preventDefault(); onMouseDown(touchToMouse(e)); }, { passive: false });
  canvas.addEventListener('touchmove', e => { e.preventDefault(); onMouseMove(touchToMouse(e)); }, { passive: false });
  canvas.addEventListener('touchend', e => { e.preventDefault(); onMouseUp(); }, { passive: false });

  // Build color wheels
  buildColorWheel('ed-color-wheel', (h, s) => { ED.textHue = h; ED.textSat = s; applyTextColor(); render(); });
  buildColorWheel('ed-border-wheel', (h, s) => { ED.borderHue = h; ED.borderSat = s; applyBorderColor(); render(); });

  // Set initial previews
  updateColorPreview('ed-color-preview', 'ed-color-hex', ED.textHue, ED.textSat, ED.textLight);
  updateColorPreview('ed-border-preview', 'ed-border-hex', ED.borderHue, ED.borderSat, ED.borderLight);
});

/* ── Image loading ─────────────────────────────────────────────────────── */
function loadImageFile(file) {
  if (!file || !file.type.startsWith('image/')) return;
  edEl('ed-badge').textContent = '載入中...';
  const reader = new FileReader();
  reader.onload = e => {
    const img = new Image();
    img.onload = () => {
      ED.image = img;
      ED.imgW = img.naturalWidth;
      ED.imgH = img.naturalHeight;
      ED.frames = [];
      ED.selected = null;
      edEl('ed-dropzone').style.display = 'none';
      edEl('ed-workspace').style.display = '';
      edEl('ed-badge').textContent = `${ED.imgW}×${ED.imgH}`;
      resizeCanvas();
      render();
      selectFrame(null);
    };
    img.src = e.target.result;
  };
  reader.readAsDataURL(file);
}

function resizeCanvas() {
  const wrap = edEl('ed-canvas-wrap');
  const maxW = wrap.clientWidth - 4;
  const maxH = Math.min(window.innerHeight * 0.65, 700);
  const scaleW = maxW / ED.imgW;
  const scaleH = maxH / ED.imgH;
  ED.scale = Math.min(scaleW, scaleH, 1);
  ED.canvasW = Math.round(ED.imgW * ED.scale);
  ED.canvasH = Math.round(ED.imgH * ED.scale);
  canvas.width = ED.canvasW;
  canvas.height = ED.canvasH;
  canvas.style.width = ED.canvasW + 'px';
  canvas.style.height = ED.canvasH + 'px';
}

window.addEventListener('resize', () => { if (ED.image) { resizeCanvas(); render(); } });

/* ── Frame management ──────────────────────────────────────────────────── */
function addFrame(type) {
  if (!ED.image) return;
  const cx = ED.imgW / 2, cy = ED.imgH / 2;
  const w = Math.round(ED.imgW * 0.3), h = Math.round(ED.imgH * 0.2);
  const f = {
    id: ED.nextId++,
    type,
    x: Math.round(cx - w / 2),
    y: Math.round(cy - h / 2),
    w, h,
    text: '',
    fontSize: 36,
    textColor: hsl(ED.textHue, ED.textSat, ED.textLight),
    borderColor: hsl(ED.borderHue, ED.borderSat, ED.borderLight),
    borderWidth: 3,
  };
  ED.frames.push(f);
  selectFrame(f.id);
  render();
}

function deleteSelected() {
  if (ED.selected === null) return;
  ED.frames = ED.frames.filter(f => f.id !== ED.selected);
  selectFrame(null);
  render();
}

function updateSelected(key, value) {
  const f = getSelected();
  if (f) f[key] = value;
}

function getSelected() {
  return ED.frames.find(f => f.id === ED.selected) || null;
}

function selectFrame(id) {
  ED.selected = id;
  const f = getSelected();
  edEl('ed-delete-frame').disabled = !f;
  const body = edEl('ed-props-body');
  const empty = edEl('ed-props-empty');
  if (f) {
    body.style.display = '';
    empty.style.display = 'none';
    edEl('ed-text-input').value = f.text;
    edEl('ed-font-size').value = f.fontSize;
    edEl('ed-font-size-val').textContent = f.fontSize;
    edEl('ed-border-width').value = f.borderWidth;
    edEl('ed-border-width-val').textContent = f.borderWidth;
    // Sync colors from frame
    const tc = parseHsl(f.textColor);
    if (tc) { ED.textHue = tc.h; ED.textSat = tc.s; ED.textLight = tc.l; edEl('ed-lightness').value = tc.l; }
    const bc = parseHsl(f.borderColor);
    if (bc) { ED.borderHue = bc.h; ED.borderSat = bc.s; ED.borderLight = bc.l; edEl('ed-border-lightness').value = bc.l; }
    updateColorPreview('ed-color-preview', 'ed-color-hex', ED.textHue, ED.textSat, ED.textLight);
    updateColorPreview('ed-border-preview', 'ed-border-hex', ED.borderHue, ED.borderSat, ED.borderLight);
  } else {
    body.style.display = 'none';
    empty.style.display = '';
  }
}

function applyTextColor() {
  const color = hsl(ED.textHue, ED.textSat, ED.textLight);
  updateColorPreview('ed-color-preview', 'ed-color-hex', ED.textHue, ED.textSat, ED.textLight);
  updateSelected('textColor', color);
}

function applyBorderColor() {
  const color = hsl(ED.borderHue, ED.borderSat, ED.borderLight);
  updateColorPreview('ed-border-preview', 'ed-border-hex', ED.borderHue, ED.borderSat, ED.borderLight);
  updateSelected('borderColor', color);
}

/* ── Rendering ─────────────────────────────────────────────────────────── */
function render() {
  if (!ED.image) return;
  ctx.clearRect(0, 0, ED.canvasW, ED.canvasH);
  ctx.drawImage(ED.image, 0, 0, ED.canvasW, ED.canvasH);

  for (const f of ED.frames) {
    const sx = f.x * ED.scale, sy = f.y * ED.scale;
    const sw = f.w * ED.scale, sh = f.h * ED.scale;
    const sel = f.id === ED.selected;

    ctx.save();
    // Border
    ctx.strokeStyle = f.borderColor;
    ctx.lineWidth = f.borderWidth * ED.scale;
    if (f.type === 'rect') {
      ctx.strokeRect(sx, sy, sw, sh);
    } else {
      ctx.beginPath();
      ctx.ellipse(sx + sw / 2, sy + sh / 2, sw / 2, sh / 2, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Text
    if (f.text) {
      ctx.clip(); // don't let text overflow frame
      if (f.type === 'circle') {
        ctx.beginPath();
        ctx.ellipse(sx + sw / 2, sy + sh / 2, sw / 2, sh / 2, 0, 0, Math.PI * 2);
        ctx.clip();
      } else {
        ctx.beginPath();
        ctx.rect(sx, sy, sw, sh);
        ctx.clip();
      }
      const fs = f.fontSize * ED.scale;
      ctx.font = `bold ${fs}px -apple-system, "PingFang TC", sans-serif`;
      ctx.fillStyle = f.textColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      // Word wrap
      const lines = wrapText(ctx, f.text, sw - 8 * ED.scale);
      const lineH = fs * 1.3;
      const totalH = lines.length * lineH;
      const startY = sy + sh / 2 - totalH / 2 + lineH / 2;
      lines.forEach((line, i) => ctx.fillText(line, sx + sw / 2, startY + i * lineH));
    }
    ctx.restore();

    // Resize handles (selected only)
    if (sel) {
      drawHandles(sx, sy, sw, sh);
    }
  }
}

function drawHandles(sx, sy, sw, sh) {
  const pts = getHandlePoints(sx, sy, sw, sh);
  for (const [, hx, hy] of pts) {
    ctx.beginPath();
    ctx.arc(hx, hy, HANDLE_R, 0, Math.PI * 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.strokeStyle = '#5b8dee';
    ctx.lineWidth = 2;
    ctx.stroke();
  }
}

function getHandlePoints(sx, sy, sw, sh) {
  const mx = sx + sw / 2, my = sy + sh / 2;
  const ex = sx + sw, ey = sy + sh;
  return [
    ['tl', sx, sy], ['tc', mx, sy], ['tr', ex, sy],
    ['ml', sx, my],               ['mr', ex, my],
    ['bl', sx, ey], ['bc', mx, ey], ['br', ex, ey],
  ];
}

function wrapText(ctx, text, maxW) {
  const lines = [];
  const paras = text.split('\n');
  for (const para of paras) {
    const words = para.split('');
    let line = '';
    for (const ch of words) {
      const test = line + ch;
      if (ctx.measureText(test).width > maxW && line.length > 0) {
        lines.push(line);
        line = ch;
      } else {
        line = test;
      }
    }
    if (line) lines.push(line);
  }
  return lines.length ? lines : [''];
}

/* ── Mouse / touch interaction ─────────────────────────────────────────── */
function getMouse(e) {
  const rect = canvas.getBoundingClientRect();
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

function touchToMouse(e) {
  const t = e.touches[0] || e.changedTouches[0];
  return { clientX: t.clientX, clientY: t.clientY };
}

function onMouseDown(e) {
  if (!ED.image) return;
  const { x, y } = getMouse(e);

  // Check resize handles on selected frame first
  const sel = getSelected();
  if (sel) {
    const sx = sel.x * ED.scale, sy = sel.y * ED.scale;
    const sw = sel.w * ED.scale, sh = sel.h * ED.scale;
    const handles = getHandlePoints(sx, sy, sw, sh);
    for (const [name, hx, hy] of handles) {
      if (Math.hypot(x - hx, y - hy) <= HANDLE_R + 3) {
        ED.resizing = true;
        ED.resizeHandle = name;
        ED.dragStart = { mx: x, my: y, fx: sel.x, fy: sel.y, fw: sel.w, fh: sel.h };
        return;
      }
    }
  }

  // Check if clicking inside a frame (top frame first)
  for (let i = ED.frames.length - 1; i >= 0; i--) {
    const f = ED.frames[i];
    if (hitTest(f, x, y)) {
      selectFrame(f.id);
      render();
      ED.dragging = true;
      ED.dragStart = { mx: x, my: y, fx: f.x, fy: f.y, fw: f.w, fh: f.h };
      return;
    }
  }

  // Clicked empty area — deselect
  selectFrame(null);
  render();
}

function onMouseMove(e) {
  if (!ED.image) return;
  const { x, y } = getMouse(e);

  if (ED.resizing && ED.selected !== null) {
    const f = getSelected();
    const { mx, my, fx, fy, fw, fh } = ED.dragStart;
    const dx = (x - mx) / ED.scale, dy = (y - my) / ED.scale;
    const h = ED.resizeHandle;
    let nx = fx, ny = fy, nw = fw, nh = fh;
    if (h.includes('l')) { nx = fx + dx; nw = fw - dx; }
    if (h.includes('r')) { nw = fw + dx; }
    if (h.includes('t')) { ny = fy + dy; nh = fh - dy; }
    if (h.includes('b')) { nh = fh + dy; }
    if (nw < 20) nw = 20;
    if (nh < 20) nh = 20;
    f.x = Math.round(nx); f.y = Math.round(ny);
    f.w = Math.round(nw); f.h = Math.round(nh);
    render();
    return;
  }

  if (ED.dragging && ED.selected !== null) {
    const f = getSelected();
    const { mx, my, fx, fy } = ED.dragStart;
    const dx = (x - mx) / ED.scale, dy = (y - my) / ED.scale;
    f.x = Math.round(fx + dx);
    f.y = Math.round(fy + dy);
    render();
    return;
  }

  // Cursor feedback
  if (getSelected()) {
    const sel = getSelected();
    const sx = sel.x * ED.scale, sy = sel.y * ED.scale;
    const sw = sel.w * ED.scale, sh = sel.h * ED.scale;
    for (const [, hx, hy] of getHandlePoints(sx, sy, sw, sh)) {
      if (Math.hypot(x - hx, y - hy) <= HANDLE_R + 3) {
        canvas.style.cursor = 'crosshair';
        return;
      }
    }
  }
  for (let i = ED.frames.length - 1; i >= 0; i--) {
    if (hitTest(ED.frames[i], x, y)) { canvas.style.cursor = 'move'; return; }
  }
  canvas.style.cursor = 'default';
}

function onMouseUp() {
  ED.dragging = false;
  ED.resizing = false;
  ED.resizeHandle = null;
  ED.dragStart = null;
}

function hitTest(f, px, py) {
  const sx = f.x * ED.scale, sy = f.y * ED.scale;
  const sw = f.w * ED.scale, sh = f.h * ED.scale;
  if (f.type === 'rect') {
    return px >= sx && px <= sx + sw && py >= sy && py <= sy + sh;
  } else {
    const cx = sx + sw / 2, cy = sy + sh / 2;
    return ((px - cx) / (sw / 2)) ** 2 + ((py - cy) / (sh / 2)) ** 2 <= 1;
  }
}

/* ── Download ──────────────────────────────────────────────────────────── */
function downloadImage() {
  if (!ED.image) return;
  // Render at full image resolution
  const offCanvas = document.createElement('canvas');
  offCanvas.width = ED.imgW;
  offCanvas.height = ED.imgH;
  const offCtx = offCanvas.getContext('2d');
  const savedScale = ED.scale;
  const savedCW = ED.canvasW, savedCH = ED.canvasH;
  const savedCtx = ctx;
  const savedCanvas = canvas;

  // Temporarily override globals for render()
  ED.scale = 1;
  ED.canvasW = ED.imgW;
  ED.canvasH = ED.imgH;
  // eslint-disable-next-line no-global-assign
  ctx = offCtx;
  canvas = offCanvas;
  render();
  ctx = savedCtx;
  canvas = savedCanvas;
  ED.scale = savedScale;
  ED.canvasW = savedCW;
  ED.canvasH = savedCH;

  const a = document.createElement('a');
  a.href = offCanvas.toDataURL('image/png');
  a.download = 'annotated_image.png';
  a.click();
}

/* ── Color wheel ───────────────────────────────────────────────────────── */
function buildColorWheel(canvasId, onPick) {
  const wc = document.getElementById(canvasId);
  const wctx = wc.getContext('2d');
  const W = wc.width, H = wc.height;
  const cx = W / 2, cy = H / 2, r = Math.min(cx, cy) - 4;

  // Draw HSL wheel: hue = angle, saturation = radius
  const imgData = wctx.createImageData(W, H);
  for (let py = 0; py < H; py++) {
    for (let px = 0; px < W; px++) {
      const dx = px - cx, dy = py - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist <= r) {
        const angle = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
        const sat = (dist / r) * 100;
        const [rr, gg, bb] = hslToRgb(angle, sat, 50);
        const idx = (py * W + px) * 4;
        imgData.data[idx] = rr;
        imgData.data[idx + 1] = gg;
        imgData.data[idx + 2] = bb;
        imgData.data[idx + 3] = 255;
      }
    }
  }
  wctx.putImageData(imgData, 0, 0);

  // Draw border
  wctx.beginPath();
  wctx.arc(cx, cy, r, 0, Math.PI * 2);
  wctx.strokeStyle = 'rgba(255,255,255,.15)';
  wctx.lineWidth = 1.5;
  wctx.stroke();

  let picking = false;
  function pick(e) {
    const rect = wc.getBoundingClientRect();
    const ex = (e.clientX ?? e.touches[0].clientX) - rect.left;
    const ey = (e.clientY ?? e.touches[0].clientY) - rect.top;
    const dx = ex - cx, dy = ey - cy;
    const dist = Math.min(Math.sqrt(dx * dx + dy * dy), r);
    const angle = (Math.atan2(dy, dx) * 180 / Math.PI + 360) % 360;
    const sat = (dist / r) * 100;
    onPick(Math.round(angle), Math.round(sat));
  }
  wc.addEventListener('mousedown', e => { picking = true; pick(e); });
  wc.addEventListener('mousemove', e => { if (picking) pick(e); });
  wc.addEventListener('mouseup', () => { picking = false; });
  wc.addEventListener('touchstart', e => { e.preventDefault(); pick(e); }, { passive: false });
  wc.addEventListener('touchmove', e => { e.preventDefault(); pick(e); }, { passive: false });
}

function updateColorPreview(previewId, hexId, h, s, l) {
  const color = hsl(h, s, l);
  document.getElementById(previewId).style.background = color;
  document.getElementById(hexId).textContent = hslToHex(h, s, l);
}

/* ── Color helpers ─────────────────────────────────────────────────────── */
function hsl(h, s, l) { return `hsl(${Math.round(h)},${Math.round(s)}%,${Math.round(l)}%)`; }

function hslToRgb(h, s, l) {
  s /= 100; l /= 100;
  const k = n => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255)];
}

function hslToHex(h, s, l) {
  const [r, g, b] = hslToRgb(h, s, l);
  return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('');
}

function parseHsl(str) {
  const m = str.match(/hsl\((\d+),(\d+)%,(\d+)%\)/);
  if (!m) return null;
  return { h: +m[1], s: +m[2], l: +m[3] };
}

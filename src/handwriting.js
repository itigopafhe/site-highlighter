import { PEN_ONLY_HINT_COOLDOWN_MS, SVG_NS } from './constants.js';
import { getOpenAnnotation } from './state.js';
import { deepClone, genId } from './utils.js';

// =========================================================
// SVG手書きパッド（500x500仮想座標・間引き・消しゴム・Undo/Redo）
// v0.1.1: 指描き初期ON・Apple Pencil自動検知・表記改善・案内トースト
// =========================================================
export function createHandwritingController({
  state,
  hwSvg,
  hwToolbar,
  onSave,
  onBadgesDirty,
  onListDirty,
  showToast
}) {
  let activePathEl = null;

  function pointsToSvgPath(points) {
    if (!points || points.length < 2) return '';
    if (points.length === 2) {
      return 'M ' + points[0] + ' ' + points[1] + ' L ' + (points[0] + 0.5) + ' ' + points[1];
    }
    let d = 'M ' + points[0] + ' ' + points[1];
    for (let i = 2; i < points.length - 2; i += 2) {
      const mx = (points[i] + points[i + 2]) / 2;
      const my = (points[i + 1] + points[i + 3]) / 2;
      d += ' Q ' + points[i] + ' ' + points[i + 1] + ' ' + mx + ' ' + my;
    }
    d += ' L ' + points[points.length - 2] + ' ' + points[points.length - 1];
    return d;
  }

  function createStrokePathEl(stroke) {
    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('data-stroke-id', stroke.id);
    path.setAttribute('d', pointsToSvgPath(stroke.points));
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', stroke.color);
    path.setAttribute('stroke-width', String(stroke.width));
    path.setAttribute('stroke-opacity', String(stroke.opacity));
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    return path;
  }

  function renderHwStrokes(ann) {
    hwSvg.textContent = '';
    if (!ann) return;
    for (const st of ann.note.handwriting.strokes) {
      hwSvg.appendChild(createStrokePathEl(st));
    }
  }

  function clientToSvgPoint(clientX, clientY) {
    const ctm = typeof hwSvg.getScreenCTM === 'function' ? hwSvg.getScreenCTM() : null;
    if (ctm && typeof hwSvg.createSVGPoint === 'function') {
      try {
        const pt = hwSvg.createSVGPoint();
        pt.x = clientX;
        pt.y = clientY;
        const svgPt = pt.matrixTransform(ctm.inverse());
        return {
          x: Math.max(0, Math.min(500, Math.round(svgPt.x * 10) / 10)),
          y: Math.max(0, Math.min(500, Math.round(svgPt.y * 10) / 10))
        };
      } catch {
        // fallback below
      }
    }
    const rect = hwSvg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const scale = Math.min(rect.width / 500, rect.height / 500);
    const offsetX = (rect.width - 500 * scale) / 2;
    const offsetY = (rect.height - 500 * scale) / 2;
    const x = Math.round(((clientX - rect.left - offsetX) / scale) * 10) / 10;
    const y = Math.round(((clientY - rect.top - offsetY) / scale) * 10) / 10;
    return {
      x: Math.max(0, Math.min(500, x)),
      y: Math.max(0, Math.min(500, y))
    };
  }

  function isPointNearStroke(px, py, stroke, radius) {
    const pts = stroke.points;
    if (!pts || pts.length < 2) return false;
    if (pts.length === 2) {
      return Math.hypot(px - pts[0], py - pts[1]) <= radius;
    }
    for (let i = 0; i < pts.length - 2; i += 2) {
      const x1 = pts[i];
      const y1 = pts[i + 1];
      const x2 = pts[i + 2];
      const y2 = pts[i + 3];
      const segLen = Math.hypot(x2 - x1, y2 - y1);
      const steps = Math.max(1, Math.ceil(segLen / 8));
      const dxStep = (x2 - x1) / steps;
      const dyStep = (y2 - y1) / steps;
      let cx = x1;
      let cy = y1;
      for (let s = 0; s <= steps; s++) {
        if (Math.hypot(px - cx, py - cy) <= radius) return true;
        cx += dxStep;
        cy += dyStep;
      }
    }
    return false;
  }

  function pushHwUndo(ann) {
    state.hwUndoStack.push(deepClone(ann.note.handwriting.strokes));
    if (state.hwUndoStack.length > 30) state.hwUndoStack.shift();
    state.hwRedoStack = [];
  }

  async function hwUndo() {
    const ann = getOpenAnnotation(state);
    if (!ann || state.hwUndoStack.length === 0) return;
    state.hwRedoStack.push(deepClone(ann.note.handwriting.strokes));
    ann.note.handwriting.strokes = state.hwUndoStack.pop();
    ann.note.hasContent =
      ann.note.text.body.trim().length > 0 || ann.note.handwriting.strokes.length > 0;
    ann.updatedAt = new Date().toISOString();
    await onSave();
    renderHwStrokes(ann);
    onBadgesDirty();
    if (state.isListOpen) onListDirty();
  }

  async function hwRedo() {
    const ann = getOpenAnnotation(state);
    if (!ann || state.hwRedoStack.length === 0) return;
    state.hwUndoStack.push(deepClone(ann.note.handwriting.strokes));
    ann.note.handwriting.strokes = state.hwRedoStack.pop();
    ann.note.hasContent =
      ann.note.text.body.trim().length > 0 || ann.note.handwriting.strokes.length > 0;
    ann.updatedAt = new Date().toISOString();
    await onSave();
    renderHwStrokes(ann);
    onBadgesDirty();
    if (state.isListOpen) onListDirty();
  }

  function eraseStrokesAt(ann, x, y) {
    const before = ann.note.handwriting.strokes.length;
    const hitExists = ann.note.handwriting.strokes.some((st) => isPointNearStroke(x, y, st, 14));
    if (!hitExists) return;
    pushHwUndo(ann);
    ann.note.handwriting.strokes = ann.note.handwriting.strokes.filter(
      (st) => !isPointNearStroke(x, y, st, 14)
    );
    if (ann.note.handwriting.strokes.length !== before) {
      renderHwStrokes(ann);
    }
  }

  function renderHwToolbar() {
    hwToolbar.textContent = '';

    const leftGrp = document.createElement('div');
    leftGrp.className = 'gn-hw-group';

    const tools = [
      { id: 'pen', label: 'ペン' },
      { id: 'marker', label: '蛍光' },
      { id: 'eraser', label: '消す' }
    ];
    for (const t of tools) {
      const b = document.createElement('button');
      b.className = 'gn-hw-btn' + (state.hwTool === t.id ? ' active' : '');
      b.textContent = t.label;
      b.addEventListener('click', () => {
        state.hwTool = t.id;
        if (t.id === 'marker') {
          state.hwColor = '#FFEB3B';
          state.hwWidth = 14;
        } else if (t.id === 'pen' && state.hwColor === '#FFEB3B') {
          state.hwColor = '#222222';
          state.hwWidth = 3;
        }
        renderHwToolbar();
      });
      leftGrp.appendChild(b);
    }

    const swatches = ['#222222', '#DC2626', '#2563EB'];
    for (const hex of swatches) {
      const sw = document.createElement('button');
      sw.className =
        'gn-hw-swatch' + (state.hwTool === 'pen' && state.hwColor === hex ? ' active' : '');
      sw.style.backgroundColor = hex;
      sw.addEventListener('click', () => {
        state.hwTool = 'pen';
        state.hwColor = hex;
        if (state.hwWidth > 8) state.hwWidth = 3;
        renderHwToolbar();
      });
      leftGrp.appendChild(sw);
    }
    hwToolbar.appendChild(leftGrp);

    const rightGrp = document.createElement('div');
    rightGrp.className = 'gn-hw-group';

    const widths = [
      { w: 2, label: '細' },
      { w: 4, label: '中' },
      { w: 7, label: '太' }
    ];
    for (const item of widths) {
      const b = document.createElement('button');
      b.className =
        'gn-hw-btn' + (state.hwTool === 'pen' && state.hwWidth === item.w ? ' active' : '');
      b.textContent = item.label;
      b.addEventListener('click', () => {
        state.hwTool = 'pen';
        state.hwWidth = item.w;
        renderHwToolbar();
      });
      rightGrp.appendChild(b);
    }

    const undoBtn = document.createElement('button');
    undoBtn.className = 'gn-hw-btn';
    undoBtn.textContent = '戻す';
    undoBtn.addEventListener('click', () => hwUndo());
    rightGrp.appendChild(undoBtn);

    const redoBtn = document.createElement('button');
    redoBtn.className = 'gn-hw-btn';
    redoBtn.textContent = '進む';
    redoBtn.addEventListener('click', () => hwRedo());
    rightGrp.appendChild(redoBtn);

    const fingerBtn = document.createElement('button');
    fingerBtn.className = 'gn-hw-btn' + (state.hwFingerDraw ? ' active' : '');
    fingerBtn.textContent = state.hwFingerDraw ? '指描き：可' : 'ペン専用';
    fingerBtn.addEventListener('click', () => {
      state.hwFingerDraw = !state.hwFingerDraw;
      renderHwToolbar();
      showToast(state.hwFingerDraw ? '指描き：可 に切り替えました' : 'ペン専用 に切り替えました');
    });
    rightGrp.appendChild(fingerBtn);

    hwToolbar.appendChild(rightGrp);
  }

  // SVG手書きエリア限定のスクロール抑止
  function preventSvgTouchScroll(e) {
    const hasStylus =
      e.touches && Array.from(e.touches).some((t) => t.touchType === 'stylus');
    if (hasStylus || state.hwFingerDraw) {
      e.preventDefault();
    }
  }
  hwSvg.addEventListener('touchstart', preventSvgTouchScroll, { passive: false });
  hwSvg.addEventListener('touchmove', preventSvgTouchScroll, { passive: false });

  hwSvg.addEventListener('pointerdown', (e) => {
    const ann = getOpenAnnotation(state);
    if (!ann) return;

    // Apple Pencil（pen）を検知したら自動で「ペン専用」へ切り替え
    if (e.pointerType === 'pen' && state.hwFingerDraw) {
      state.hwFingerDraw = false;
      renderHwToolbar();
      showToast('Apple Pencilを検知：ペン専用に切り替えました');
    }

    // ペン専用状態で指タッチされた場合は案内トーストを表示して描画をスキップ
    if (e.pointerType === 'touch' && !state.hwFingerDraw) {
      const now = Date.now();
      if (now - state.hwLastPenOnlyHintAt >= PEN_ONLY_HINT_COOLDOWN_MS) {
        state.hwLastPenOnlyHintAt = now;
        showToast('ペン専用です。指で描くには「ペン専用」ボタンをタップしてください');
      }
      return;
    }

    e.preventDefault();
    const pt = clientToSvgPoint(e.clientX, e.clientY);
    if (!pt) return;

    hwSvg.setPointerCapture(e.pointerId);
    state.hwIsPointerDown = true;

    if (state.hwTool === 'eraser') {
      eraseStrokesAt(ann, pt.x, pt.y);
      return;
    }

    pushHwUndo(ann);
    const stroke = {
      id: genId('st'),
      tool: state.hwTool,
      color: state.hwTool === 'marker' ? '#FFEB3B' : state.hwColor,
      width: state.hwTool === 'marker' ? 16 : state.hwWidth,
      opacity: state.hwTool === 'marker' ? 0.42 : 1.0,
      points: [pt.x, pt.y]
    };
    state.hwActiveStroke = stroke;
    ann.note.handwriting.strokes.push(stroke);
    activePathEl = createStrokePathEl(stroke);
    hwSvg.appendChild(activePathEl);
  });

  hwSvg.addEventListener('pointermove', (e) => {
    if (!state.hwIsPointerDown) return;
    e.preventDefault();
    const ann = getOpenAnnotation(state);
    if (!ann) return;
    const pt = clientToSvgPoint(e.clientX, e.clientY);
    if (!pt) return;

    if (state.hwTool === 'eraser') {
      eraseStrokesAt(ann, pt.x, pt.y);
      return;
    }

    if (!state.hwActiveStroke || !activePathEl) return;
    const pts = state.hwActiveStroke.points;
    const lx = pts[pts.length - 2];
    const ly = pts[pts.length - 1];
    // 座標の間引き（仮想距離3未満は記録しない）
    if (Math.hypot(pt.x - lx, pt.y - ly) < 3) return;
    pts.push(pt.x, pt.y);
    activePathEl.setAttribute('d', pointsToSvgPath(pts));
  });

  async function finishHwStroke(e) {
    if (!state.hwIsPointerDown) return;
    state.hwIsPointerDown = false;
    if (hwSvg.hasPointerCapture(e.pointerId)) {
      hwSvg.releasePointerCapture(e.pointerId);
    }
    state.hwActiveStroke = null;
    activePathEl = null;

    const ann = getOpenAnnotation(state);
    if (ann) {
      ann.note.hasContent =
        ann.note.text.body.trim().length > 0 || ann.note.handwriting.strokes.length > 0;
      ann.updatedAt = new Date().toISOString();
      await onSave();
      onBadgesDirty();
      if (state.isListOpen) onListDirty();
    }
  }
  hwSvg.addEventListener('pointerup', finishHwStroke);
  hwSvg.addEventListener('pointercancel', finishHwStroke);

  return {
    renderHwToolbar,
    renderHwStrokes
  };
}

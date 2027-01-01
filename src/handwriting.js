import {
  createChevronSvg,
  renderColorCustomOverlay,
  renderColorPresetsOverlay
} from './color-picker.js';
import {
  DEFAULT_PEN_QUICK_COLORS,
  DEFAULT_TEXT_COLOR_PRESETS,
  PEN_ONLY_HINT_COOLDOWN_MS,
  SVG_NS
} from './constants.js';
import { getOpenAnnotation } from './state.js';
import { saveMeta } from './storage.js';
import { deepClone, genId, isDarkHexColor, normalizeHexColor } from './utils.js';

function createHwIconSvg(kind) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.6');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');

  const addPath = (d) => {
    const p = document.createElementNS(SVG_NS, 'path');
    p.setAttribute('d', d);
    svg.appendChild(p);
  };

  if (kind === 'pen') {
    addPath('M11.6 2.4a1.4 1.4 0 0 1 2 2L5.4 12.6 2.5 13.5l.9-2.9L11.6 2.4z');
    addPath('M10 4l2 2');
  } else if (kind === 'marker') {
    addPath('M9.6 2.6l3.8 3.8-6.4 6.4H3.2V9l6.4-6.4z');
    addPath('M2.5 14h11');
  } else if (kind === 'eraser') {
    addPath('M8.5 3.2l4.3 4.3-4.6 4.6a1.4 1.4 0 0 1-2 0L3.3 9.2a1.4 1.4 0 0 1 0-2l5.2-4z');
    addPath('M6 12.5h7');
  } else if (kind === 'undo') {
    addPath('M5.5 4.5L2.5 7.5l3 3');
    addPath('M3 7.5h6.5a3.5 3.5 0 0 1 0 7H7');
  } else if (kind === 'redo') {
    addPath('M10.5 4.5l3 3-3 3');
    addPath('M13 7.5H6.5a3.5 3.5 0 0 0 0 7H9');
  }
  return svg;
}

function createThicknessBarSvg(strokeWidth) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 12 16');
  svg.setAttribute('width', '12');
  svg.setAttribute('height', '14');
  const line = document.createElementNS(SVG_NS, 'line');
  line.setAttribute('x1', '6');
  line.setAttribute('y1', '3');
  line.setAttribute('x2', '6');
  line.setAttribute('y2', '13');
  line.setAttribute('stroke', 'currentColor');
  line.setAttribute('stroke-width', String(strokeWidth));
  line.setAttribute('stroke-linecap', 'round');
  svg.appendChild(line);
  return svg;
}

// =========================================================
// SVG手書きパッド（500x500仮想座標・間引き・消しゴム・Undo/Redo）
// GoodNotes風アイコンバー＋3段階カラーUI対応
// =========================================================
export function createHandwritingController({
  state,
  hwSvg,
  hwToolbar,
  hwInlinePanel,
  onSave,
  onBadgesDirty,
  onListDirty,
  showToast
}) {
  let activePathEl = null;
  let activeColorSlot = 0;
  let colorPanelMode = null; // null | 'presets' | 'custom'

  function getPenQuickColors() {
    const arr = state.meta && state.meta.settings && state.meta.settings.penQuickColors;
    return Array.isArray(arr) && arr.length > 0 ? arr : [...DEFAULT_PEN_QUICK_COLORS];
  }

  function getPenColorPresets() {
    const arr = state.meta && state.meta.settings && state.meta.settings.penColorPresets;
    return Array.isArray(arr) && arr.length > 0 ? arr : [...DEFAULT_TEXT_COLOR_PRESETS];
  }

  function syncActiveSlotToHwColor() {
    const quick = getPenQuickColors();
    const cur = normalizeHexColor(state.hwColor, quick[0]);
    const idx = quick.findIndex((c) => normalizeHexColor(c) === cur);
    if (idx >= 0) {
      activeColorSlot = idx;
    } else if (activeColorSlot >= quick.length) {
      activeColorSlot = 0;
    }
  }

  function closeColorPanel() {
    colorPanelMode = null;
    if (hwInlinePanel) {
      hwInlinePanel.classList.remove('open');
      hwInlinePanel.textContent = '';
    }
  }

  function openColorPresetsPanel() {
    if (!hwInlinePanel) return;
    colorPanelMode = 'presets';
    const quick = getPenQuickColors();
    const presets = getPenColorPresets();
    const activeHex = normalizeHexColor(quick[activeColorSlot], '#1F2937');

    renderColorPresetsOverlay({
      panelEl: hwInlinePanel,
      title: 'ペンのカラー',
      activeHex,
      presets,
      onSelect: async (normHex) => {
        const nextQuick = [...getPenQuickColors()];
        nextQuick[activeColorSlot] = normHex;
        state.meta.settings.penQuickColors = nextQuick;
        state.meta = await saveMeta(state.meta);
        state.hwTool = 'pen';
        state.hwColor = normHex;
        if (state.hwWidth > 8) state.hwWidth = 4;
        closeColorPanel();
        renderHwToolbar();
      },
      onOpenCustom: () => openColorCustomPanel(),
      onClose: closeColorPanel
    });
  }

  function openColorCustomPanel() {
    if (!hwInlinePanel) return;
    colorPanelMode = 'custom';
    const quick = getPenQuickColors();
    const initialHex = normalizeHexColor(quick[activeColorSlot], '#1F2937');

    renderColorCustomOverlay({
      panelEl: hwInlinePanel,
      initialHex,
      onPickColor: async (nextHex) => {
        const nextQuick = [...getPenQuickColors()];
        nextQuick[activeColorSlot] = nextHex;
        state.meta.settings.penQuickColors = nextQuick;
        state.meta = await saveMeta(state.meta);
        state.hwTool = 'pen';
        state.hwColor = nextHex;
        if (state.hwWidth > 8) state.hwWidth = 4;
        renderHwToolbar();
      },
      onAddPreset: async (hex) => {
        const nextPresets = [...getPenColorPresets()];
        if (!nextPresets.includes(hex)) {
          nextPresets.push(hex);
          state.meta.settings.penColorPresets = nextPresets;
          state.meta = await saveMeta(state.meta);
          showToast('ペンのプリセットに追加しました');
        } else {
          showToast('すでにプリセットに登録されています');
        }
        openColorPresetsPanel();
      },
      onDeleteColor: async (hex) => {
        const currentPresets = [...getPenColorPresets()];
        const idx = currentPresets.indexOf(hex);
        if (idx >= 0 && currentPresets.length > 1) {
          currentPresets.splice(idx, 1);
          state.meta.settings.penColorPresets = currentPresets;
          showToast('プリセットから削除しました');
        }
        const fallbackHex = DEFAULT_PEN_QUICK_COLORS[activeColorSlot] || '#1F2937';
        const nextQuick = [...getPenQuickColors()];
        nextQuick[activeColorSlot] = fallbackHex;
        state.meta.settings.penQuickColors = nextQuick;
        state.meta = await saveMeta(state.meta);
        state.hwTool = 'pen';
        state.hwColor = fallbackHex;
        renderHwToolbar();
        openColorPresetsPanel();
      },
      onBack: () => openColorPresetsPanel(),
      onDone: closeColorPanel
    });
  }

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
    renderHwToolbar();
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
    renderHwToolbar();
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
    syncActiveSlotToHwColor();
    const quick = getPenQuickColors();

    // 左側：ペン・マーカー・消しゴム（モノクロSVGアイコン）＋ 太さ3枠
    const leftGrp = document.createElement('div');
    leftGrp.className = 'gn-hw-group';

    const tools = [
      { id: 'pen', label: 'ペン' },
      { id: 'marker', label: 'マーカー' },
      { id: 'eraser', label: '消しゴム' }
    ];
    for (const t of tools) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'gn-hw-icon-btn' + (state.hwTool === t.id ? ' active' : '');
      b.title = t.label;
      b.setAttribute('aria-label', t.label);
      b.appendChild(createHwIconSvg(t.id));
      b.addEventListener('click', () => {
        state.hwTool = t.id;
        if (t.id === 'marker') {
          state.hwColor = '#FFEB3B';
          state.hwWidth = 14;
          closeColorPanel();
        } else if (t.id === 'pen') {
          state.hwColor = normalizeHexColor(quick[activeColorSlot], '#1F2937');
          if (state.hwWidth > 8) state.hwWidth = 4;
        } else {
          closeColorPanel();
        }
        renderHwToolbar();
      });
      leftGrp.appendChild(b);
    }

    const widthGroup = document.createElement('div');
    widthGroup.className = 'gn-tb-size-group';
    const widths = [
      { w: 2, bar: 1.5, label: '細' },
      { w: 4, bar: 3, label: '中' },
      { w: 7, bar: 4.8, label: '太' }
    ];
    for (const item of widths) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className =
        'gn-tb-size-btn' + (state.hwTool === 'pen' && state.hwWidth === item.w ? ' active' : '');
      b.title = '太さ：' + item.label;
      b.setAttribute('aria-label', '太さ：' + item.label);
      b.appendChild(createThicknessBarSvg(item.bar));
      b.addEventListener('click', () => {
        state.hwTool = 'pen';
        state.hwWidth = item.w;
        renderHwToolbar();
      });
      widthGroup.appendChild(b);
    }
    leftGrp.appendChild(widthGroup);

    // 3段階カラーUIのクイック色枠
    const colorWrap = document.createElement('div');
    colorWrap.className = 'gn-tb-colors';

    quick.forEach((hex, idx) => {
      const norm = normalizeHexColor(hex);
      const isAct = state.hwTool === 'pen' && idx === activeColorSlot;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gn-tb-color-btn' + (isAct ? ' active' : '');
      btn.style.backgroundColor = norm;
      btn.title = isAct ? 'クリック／タップしてペンのカラープリセットを開く' : 'ペンの色を変更';
      if (isAct) {
        btn.appendChild(createChevronSvg(isDarkHexColor(norm) ? '#FFFFFF' : '#111827', 'right'));
      }
      btn.addEventListener('click', () => {
        if (state.hwTool === 'pen' && idx === activeColorSlot) {
          if (colorPanelMode === 'presets') {
            closeColorPanel();
          } else {
            openColorPresetsPanel();
          }
        } else {
          activeColorSlot = idx;
          state.hwTool = 'pen';
          state.hwColor = norm;
          if (state.hwWidth > 8) state.hwWidth = 4;
          closeColorPanel();
          renderHwToolbar();
        }
      });
      colorWrap.appendChild(btn);
    });

    const addColorBtn = document.createElement('button');
    addColorBtn.type = 'button';
    addColorBtn.className = 'gn-tb-add-btn';
    addColorBtn.textContent = '+';
    addColorBtn.title = 'カスタムカラーを選ぶ';
    addColorBtn.addEventListener('click', () => {
      if (colorPanelMode === 'custom') {
        closeColorPanel();
      } else {
        state.hwTool = 'pen';
        openColorCustomPanel();
        renderHwToolbar();
      }
    });
    colorWrap.appendChild(addColorBtn);

    leftGrp.appendChild(colorWrap);
    hwToolbar.appendChild(leftGrp);

    // 右側：戻す・進む矢印アイコン ＋ 指描き/ペン専用切替
    const rightGrp = document.createElement('div');
    rightGrp.className = 'gn-hw-group';

    const undoBtn = document.createElement('button');
    undoBtn.type = 'button';
    undoBtn.className = 'gn-hw-icon-btn';
    undoBtn.title = '戻す';
    undoBtn.setAttribute('aria-label', '戻す');
    undoBtn.disabled = state.hwUndoStack.length === 0;
    undoBtn.appendChild(createHwIconSvg('undo'));
    undoBtn.addEventListener('click', () => hwUndo());
    rightGrp.appendChild(undoBtn);

    const redoBtn = document.createElement('button');
    redoBtn.type = 'button';
    redoBtn.className = 'gn-hw-icon-btn';
    redoBtn.title = '進む';
    redoBtn.setAttribute('aria-label', '進む');
    redoBtn.disabled = state.hwRedoStack.length === 0;
    redoBtn.appendChild(createHwIconSvg('redo'));
    redoBtn.addEventListener('click', () => hwRedo());
    rightGrp.appendChild(redoBtn);

    const fingerBtn = document.createElement('button');
    fingerBtn.type = 'button';
    fingerBtn.className = 'gn-hw-btn' + (state.hwFingerDraw ? ' active' : '');
    fingerBtn.textContent = state.hwFingerDraw ? '指描き' : 'ペン専用';
    fingerBtn.addEventListener('click', () => {
      state.hwFingerDraw = !state.hwFingerDraw;
      renderHwToolbar();
      showToast(state.hwFingerDraw ? '指描き：可 に切り替えました' : 'ペン専用 に切り替えました');
    });
    rightGrp.appendChild(fingerBtn);

    hwToolbar.appendChild(rightGrp);
  }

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

    if (e.pointerType === 'pen' && state.hwFingerDraw) {
      state.hwFingerDraw = false;
      renderHwToolbar();
      showToast('Apple Pencilを検知：ペン専用に切り替えました');
    }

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
      renderHwToolbar();
      onBadgesDirty();
      if (state.isListOpen) onListDirty();
    }
  }
  hwSvg.addEventListener('pointerup', finishHwStroke);
  hwSvg.addEventListener('pointercancel', finishHwStroke);

  return {
    renderHwToolbar,
    renderHwStrokes,
    closeColorPanel,
    hwUndo,
    hwRedo
  };
}

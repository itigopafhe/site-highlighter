import { buildTextIndex, resolveAnchorToRange, resolveBlockAnchorToElement } from './anchor.js';
import { getHighlightColor, getPaperColor } from './state.js';
import { hexToRgba, noteHasHandwriting, noteHasText } from './utils.js';

// =========================================================
// CSS Custom Highlight API 描画・ヒットテスト・付箋バッジ配置
// =========================================================
export function supportsCustomHighlights() {
  return (
    typeof CSS !== 'undefined' &&
    typeof CSS.highlights !== 'undefined' &&
    typeof Highlight !== 'undefined'
  );
}

export function hitTestAnnotations(state, clientX, clientY) {
  const hits = [];
  for (const [annId, range] of state.resolvedRanges.entries()) {
    const rects = range.getClientRects();
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      if (
        clientX >= r.left - 3 &&
        clientX <= r.right + 3 &&
        clientY >= r.top - 3 &&
        clientY <= r.bottom + 3
      ) {
        const ann = state.pageData.annotations.find((a) => a.id === annId);
        if (ann) hits.push(ann);
        break;
      }
    }
  }
  // 短い範囲を前面にする順でソート（shorterFirst）
  hits.sort((a, b) => {
    const la = (a.anchor && a.anchor.textLength) || 0;
    const lb = (b.anchor && b.anchor.textLength) || 0;
    return la - lb;
  });
  return hits.map((a) => a.id);
}

export function caretFromPoint(x, y) {
  if (typeof document.caretPositionFromPoint === 'function') {
    const pos = document.caretPositionFromPoint(x, y);
    if (pos && pos.offsetNode && pos.offsetNode.nodeType === Node.TEXT_NODE) {
      return { node: pos.offsetNode, offset: pos.offset };
    }
  }
  if (typeof document.caretRangeFromPoint === 'function') {
    const r = document.caretRangeFromPoint(x, y);
    if (r && r.startContainer && r.startContainer.nodeType === Node.TEXT_NODE) {
      return { node: r.startContainer, offset: r.startOffset };
    }
  }
  return null;
}

export function buildRangeBetweenCarets(a, b) {
  try {
    const r1 = document.createRange();
    r1.setStart(a.node, a.offset);
    r1.collapse(true);
    const r2 = document.createRange();
    r2.setStart(b.node, b.offset);
    r2.collapse(true);
    const cmp = r1.compareBoundaryPoints(Range.START_TO_START, r2);
    const out = document.createRange();
    if (cmp <= 0) {
      out.setStart(a.node, a.offset);
      out.setEnd(b.node, b.offset);
    } else {
      out.setStart(b.node, b.offset);
      out.setEnd(a.node, a.offset);
    }
    return out;
  } catch {
    return null;
  }
}

export function createHighlightRenderer({ state, badgeLayer, onOpenCard }) {
  function renderStickyBadges() {
    badgeLayer.textContent = '';
    if (!state.pageData) return;

    const placed = [];
    const maxViewportX = Math.max(8, window.innerWidth - 34);

    for (const ann of state.pageData.annotations) {
      // 付箋（note）が存在する注釈のみバッジを表示する
      if (!ann.note) continue;

      let rawViewportX = null;
      let rawViewportY = null;

      if (ann.targetType === 'range') {
        const range = state.resolvedRanges.get(ann.id);
        if (!range) continue;
        const rects = range.getClientRects();
        if (rects.length === 0) continue;
        const lastRect = rects[rects.length - 1];
        rawViewportX = lastRect.right + 4;
        rawViewportY = lastRect.top - 4;
      } else if (ann.targetType === 'block') {
        const blockEl = state.resolvedBlocks.get(ann.id);
        if (!blockEl) continue;
        const rect = blockEl.getBoundingClientRect();
        if (rect.width === 0 && rect.height === 0) continue;
        rawViewportX = rect.right + 4;
        rawViewportY = rect.top + 2;
      } else {
        continue;
      }

      // ビューポート右端へクランプして横はみ出しを防止
      const clampedViewportX = Math.max(4, Math.min(maxViewportX, rawViewportX));
      const docLeft = Math.round(clampedViewportX + window.scrollX);
      let docTop = Math.round(rawViewportY + window.scrollY);

      // 同一段落または近接座標に複数バッジがある場合は縦方向へ24pxずつずらす
      let guard = 0;
      while (
        guard < 20 &&
        placed.some((p) => Math.abs(p.left - docLeft) < 30 && Math.abs(p.top - docTop) < 22)
      ) {
        docTop += 24;
        guard++;
      }
      placed.push({ left: docLeft, top: docTop });

      const hasText = noteHasText(ann.note);
      const hasHw = noteHasHandwriting(ann.note);

      const badge = document.createElement('button');
      badge.className = 'gn-badge' + (ann.colorId ? '' : ' gn-badge-block');
      if (ann.colorId) {
        const col = getHighlightColor(state, ann.colorId);
        badge.style.backgroundColor = col.hex;
      } else {
        const paper = getPaperColor(state, ann.note.paperColorId);
        badge.style.backgroundColor = paper.bgHex;
      }
      badge.style.left = docLeft + 'px';
      badge.style.top = docTop + 'px';
      badge.textContent = hasText && hasHw ? '文+筆' : hasHw ? '筆' : hasText ? '文' : '付箋';
      badge.title = ann.colorId ? 'マーカー付箋を開く' : '箇所指定付箋を開く';
      badge.addEventListener('click', (e) => {
        e.stopPropagation();
        onOpenCard(ann.id, [ann.id]);
      });
      badgeLayer.appendChild(badge);
    }
  }

  function renderHighlightsAndBadges() {
    if (!state.pageData) return;
    const textIndex = buildTextIndex();
    state.resolvedRanges.clear();
    state.resolvedBlocks.clear();
    state.unresolvedIds.clear();

    const styleLines = [];
    const activeCol = getHighlightColor(state, state.activeColorId);
    styleLines.push(
      '::highlight(gn-hl-preview){background-color:' +
        hexToRgba(activeCol.hex, activeCol.alpha) +
        ';}'
    );

    if (supportsCustomHighlights()) {
      for (const key of Array.from(CSS.highlights.keys())) {
        if (key.startsWith('gn-ann-')) {
          CSS.highlights.delete(key);
        }
      }
    }

    for (const ann of state.pageData.annotations) {
      if (ann.targetType === 'range') {
        const range = resolveAnchorToRange(ann.anchor, textIndex);
        if (!range) {
          state.unresolvedIds.add(ann.id);
          continue;
        }
        state.resolvedRanges.set(ann.id, range);

        if (supportsCustomHighlights() && ann.colorId) {
          const hlName = 'gn-' + ann.id;
          const hl = new Highlight(range);
          const len = (ann.anchor && ann.anchor.textLength) || 1;
          // 短い範囲ほど高い優先度を与え、赤が黄色の下に埋もれないようにする
          hl.priority = 100000 - Math.min(len, 99999);
          CSS.highlights.set(hlName, hl);
          const col = getHighlightColor(state, ann.colorId);
          styleLines.push(
            '::highlight(' + hlName + '){background-color:' + hexToRgba(col.hex, col.alpha) + ';}'
          );
        }
      } else if (ann.targetType === 'block') {
        const blockEl = resolveBlockAnchorToElement(ann.anchor, textIndex);
        if (!blockEl) {
          state.unresolvedIds.add(ann.id);
          continue;
        }
        state.resolvedBlocks.set(ann.id, blockEl);
      }
    }

    let styleEl = document.getElementById('gn-highlight-palette-style');
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = 'gn-highlight-palette-style';
      document.head.appendChild(styleEl);
    }
    styleEl.textContent = styleLines.join('\n');

    renderStickyBadges();
  }

  return {
    renderStickyBadges,
    renderHighlightsAndBadges
  };
}

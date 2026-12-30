import { SKIP_TAGS } from './constants.js';
import { getHighlightColor } from './state.js';
import { hexToRgba } from './utils.js';

// =========================================================
// DOM無破壊アンカー＆CSS Custom Highlight API描画
// =========================================================
export function buildTextIndex() {
  const nodes = [];
  let fullText = '';
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || node.nodeValue.length === 0) return NodeFilter.FILTER_REJECT;
      const p = node.parentElement;
      if (!p) return NodeFilter.FILTER_REJECT;
      if (p.closest('#gn-sticky-host')) return NodeFilter.FILTER_REJECT;
      if (SKIP_TAGS.has(p.tagName)) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  let current = walker.nextNode();
  while (current) {
    const start = fullText.length;
    const text = current.nodeValue;
    fullText += text;
    nodes.push({ node: current, start, end: fullText.length });
    current = walker.nextNode();
  }
  return { nodes, fullText };
}

export function findGlobalOffset(textIndex, targetNode, targetOffset) {
  for (const item of textIndex.nodes) {
    if (item.node === targetNode) {
      return item.start + targetOffset;
    }
  }
  return -1;
}

export function offsetToNodePos(textIndex, globalOffset, isEnd) {
  for (const item of textIndex.nodes) {
    if (isEnd ? globalOffset <= item.end : globalOffset < item.end) {
      const local = Math.max(0, Math.min(item.node.nodeValue.length, globalOffset - item.start));
      return { node: item.node, offset: local };
    }
  }
  if (textIndex.nodes.length > 0) {
    const last = textIndex.nodes[textIndex.nodes.length - 1];
    return { node: last.node, offset: last.node.nodeValue.length };
  }
  return null;
}

export function createAnchorFromRange(range) {
  const exact = range.toString();
  if (!exact || exact.trim().length === 0) return null;
  const textIndex = buildTextIndex();
  let startOffset = findGlobalOffset(textIndex, range.startContainer, range.startOffset);
  if (startOffset < 0) {
    startOffset = textIndex.fullText.indexOf(exact);
  }
  if (startOffset < 0) startOffset = 0;
  const prefixStart = Math.max(0, startOffset - 32);
  const suffixEnd = Math.min(textIndex.fullText.length, startOffset + exact.length + 32);
  return {
    exact,
    prefix: textIndex.fullText.slice(prefixStart, startOffset),
    suffix: textIndex.fullText.slice(startOffset + exact.length, suffixEnd),
    textOffset: startOffset,
    textLength: exact.length
  };
}

export function resolveAnchorToRange(anchor, textIndex) {
  if (!anchor || !anchor.exact) return null;
  const full = textIndex.fullText;
  const exact = anchor.exact;
  const candidates = [];
  let pos = full.indexOf(exact, 0);
  while (pos !== -1) {
    candidates.push(pos);
    pos = full.indexOf(exact, pos + 1);
  }
  if (candidates.length === 0) return null;

  let bestPos = candidates[0];
  let bestScore = -1e9;
  const targetOffset = typeof anchor.textOffset === 'number' ? anchor.textOffset : 0;

  for (const cPos of candidates) {
    let score = 0;
    if (anchor.prefix) {
      const actualPre = full.slice(Math.max(0, cPos - anchor.prefix.length), cPos);
      if (actualPre === anchor.prefix) {
        score += 100;
      } else {
        let matchLen = 0;
        for (let i = 1; i <= Math.min(actualPre.length, anchor.prefix.length); i++) {
          if (actualPre[actualPre.length - i] === anchor.prefix[anchor.prefix.length - i]) {
            matchLen++;
          } else {
            break;
          }
        }
        score += matchLen;
      }
    }
    if (anchor.suffix) {
      const actualSuf = full.slice(cPos + exact.length, cPos + exact.length + anchor.suffix.length);
      if (actualSuf === anchor.suffix) {
        score += 100;
      } else {
        let matchLen = 0;
        for (let i = 0; i < Math.min(actualSuf.length, anchor.suffix.length); i++) {
          if (actualSuf[i] === anchor.suffix[i]) {
            matchLen++;
          } else {
            break;
          }
        }
        score += matchLen;
      }
    }
    score -= Math.abs(cPos - targetOffset) / 500;
    if (score > bestScore) {
      bestScore = score;
      bestPos = cPos;
    }
  }

  const startPos = offsetToNodePos(textIndex, bestPos, false);
  const endPos = offsetToNodePos(textIndex, bestPos + exact.length, true);
  if (!startPos || !endPos) return null;

  try {
    const r = document.createRange();
    r.setStart(startPos.node, startPos.offset);
    r.setEnd(endPos.node, endPos.offset);
    return r;
  } catch {
    return null;
  }
}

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
    for (const ann of state.pageData.annotations) {
      if (ann.targetType !== 'range') continue;
      const hasText = Boolean(ann.note && ann.note.text && ann.note.text.body.trim().length > 0);
      const hasHw = Boolean(
        ann.note && ann.note.handwriting && ann.note.handwriting.strokes.length > 0
      );
      if (!hasText && !hasHw) continue;

      const range = state.resolvedRanges.get(ann.id);
      if (!range) continue;
      const rects = range.getClientRects();
      if (rects.length === 0) continue;

      const lastRect = rects[rects.length - 1];
      const col = getHighlightColor(state, ann.colorId);
      const badge = document.createElement('button');
      badge.className = 'gn-badge';
      badge.style.backgroundColor = col.hex;
      badge.style.left = Math.round(lastRect.right + window.scrollX + 2) + 'px';
      badge.style.top = Math.round(lastRect.top + window.scrollY - 6) + 'px';
      badge.textContent = hasText && hasHw ? '文+筆' : hasHw ? '筆' : '文';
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
      if (ann.targetType !== 'range') continue;
      const range = resolveAnchorToRange(ann.anchor, textIndex);
      if (!range) {
        state.unresolvedIds.add(ann.id);
        continue;
      }
      state.resolvedRanges.set(ann.id, range);

      if (supportsCustomHighlights()) {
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

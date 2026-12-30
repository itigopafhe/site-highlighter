import { BLOCK_ANCHOR_SELECTOR, HEADING_SELECTOR, SKIP_TAGS } from './constants.js';

// =========================================================
// DOM無破壊アンカー（テキスト範囲 ＋ 段落ブロック）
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

function normalizeBlockText(el) {
  return ((el && el.textContent) || '').replace(/\s+/g, ' ').trim();
}

export function findClosestBlockElement(target) {
  if (!target) return null;
  const el = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
  if (!el || !el.closest) return null;
  if (el.closest('#gn-sticky-host')) return null;
  const block = el.closest(BLOCK_ANCHOR_SELECTOR);
  if (!block || block.closest('#gn-sticky-host')) return null;
  return block;
}

export function findPreviousHeadingText(blockEl) {
  if (!blockEl) return '';
  const headings = Array.from(document.querySelectorAll(HEADING_SELECTOR)).filter(
    (h) => !h.closest('#gn-sticky-host')
  );
  let lastHeading = '';
  for (const h of headings) {
    if (h === blockEl) {
      return normalizeBlockText(h).slice(0, 48);
    }
    const rel = h.compareDocumentPosition(blockEl);
    if (rel & Node.DOCUMENT_POSITION_FOLLOWING) {
      lastHeading = normalizeBlockText(h).slice(0, 48);
    } else {
      break;
    }
  }
  return lastHeading;
}

function findBlockGlobalOffset(blockEl, textIndex) {
  for (const item of textIndex.nodes) {
    if (blockEl.contains(item.node)) {
      return item.start;
    }
  }
  const head = normalizeBlockText(blockEl).slice(0, 20);
  if (head) {
    const idx = textIndex.fullText.indexOf(head);
    if (idx >= 0) return idx;
  }
  return 0;
}

export function createBlockAnchor(blockEl) {
  if (!blockEl) return null;
  const norm = normalizeBlockText(blockEl);
  const textIndex = buildTextIndex();
  const headText = norm.slice(0, 48);
  const tailText = norm.length > 24 ? norm.slice(-24) : norm;
  const textOffset = findBlockGlobalOffset(blockEl, textIndex);
  const headingText = findPreviousHeadingText(blockEl);

  return {
    blockTag: blockEl.tagName.toLowerCase(),
    headText,
    tailText,
    textOffset,
    headingText
  };
}

export function resolveBlockAnchorToElement(anchor, textIndex) {
  if (!anchor) return null;
  const candidates = Array.from(document.querySelectorAll(BLOCK_ANCHOR_SELECTOR)).filter(
    (el) => !el.closest('#gn-sticky-host')
  );
  if (candidates.length === 0) return null;

  const targetHead = anchor.headText || '';
  const targetTail = anchor.tailText || '';
  const targetTag = (anchor.blockTag || '').toLowerCase();
  const targetHeading = anchor.headingText || '';
  const targetOffset = typeof anchor.textOffset === 'number' ? anchor.textOffset : 0;

  let bestEl = null;
  let bestScore = -1e9;

  for (const el of candidates) {
    const norm = normalizeBlockText(el);
    if (!norm) continue;
    const candHead = norm.slice(0, 48);
    const candTail = norm.length > 24 ? norm.slice(-24) : norm;

    let score = 0;
    if (targetHead) {
      if (candHead === targetHead) {
        score += 120;
      } else if (norm.startsWith(targetHead.slice(0, 16))) {
        score += 70;
      } else if (norm.includes(targetHead.slice(0, 16))) {
        score += 40;
      }
    }
    if (targetTail) {
      if (candTail === targetTail) {
        score += 80;
      } else if (norm.endsWith(targetTail.slice(-12))) {
        score += 45;
      }
    }
    if (targetTag && el.tagName.toLowerCase() === targetTag) {
      score += 25;
    }
    if (targetHeading) {
      const candHeading = findPreviousHeadingText(el);
      if (candHeading === targetHeading) {
        score += 30;
      }
    }
    const candOffset = findBlockGlobalOffset(el, textIndex);
    score -= Math.abs(candOffset - targetOffset) / 800;

    if (score > bestScore) {
      bestScore = score;
      bestEl = el;
    }
  }

  return bestScore >= 40 ? bestEl : null;
}

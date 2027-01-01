import { TEXT_FONTS, TEXT_SIZES, TRACKING_PARAMS } from './constants.js';

// =========================================================
// ユーティリティ（URL正規化・ハッシュ・ID・色変換・ノート生成・文字装飾）
// =========================================================
export function normalizeUrl(rawUrl) {
  try {
    const u = new URL(rawUrl);
    u.hash = '';
    for (const key of Array.from(u.searchParams.keys())) {
      if (TRACKING_PARAMS.has(key.toLowerCase())) {
        u.searchParams.delete(key);
      }
    }
    u.searchParams.sort();
    return u.toString();
  } catch {
    return rawUrl.split('#')[0];
  }
}

export function hashUrl(str) {
  let h1 = 5381;
  let h2 = 2166136261;
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i);
    h1 = (((h1 << 5) + h1) ^ c) >>> 0;
    h2 = (((h2 << 6) + (h2 << 16) - h2) + c) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

export function genId(prefix) {
  const t = Date.now().toString(36);
  const r = Math.random().toString(36).slice(2, 8);
  return prefix + '-' + t + r;
}

export function hexToRgba(hex, alpha) {
  const clean = (hex || '#FFF176').replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) || 255;
  const g = parseInt(clean.slice(2, 4), 16) || 241;
  const b = parseInt(clean.slice(4, 6), 16) || 118;
  return 'rgba(' + r + ',' + g + ',' + b + ',' + alpha + ')';
}

export function isValidHexColor(val) {
  return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim());
}

export function normalizeHexColor(val, fallback = '#1F2937') {
  if (typeof val !== 'string') return fallback;
  const trimmed = val.trim();
  const withHash = trimmed.startsWith('#') ? trimmed : '#' + trimmed;
  if (/^#[0-9a-fA-F]{6}$/.test(withHash)) {
    return withHash.toUpperCase();
  }
  return fallback;
}

export function isDarkHexColor(hex) {
  const clean = normalizeHexColor(hex, '#1F2937').slice(1);
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.299 * r + 0.587 * g + 0.114 * b < 150;
}

export function getTextSizePx(sizeId) {
  const found = TEXT_SIZES.find((s) => s.id === sizeId);
  if (found) return found.px;
  const num = Number(sizeId);
  if (Number.isFinite(num) && num >= 11 && num <= 24) return num;
  return 14;
}

export function getTextFontCss(fontId) {
  const found = TEXT_FONTS.find((f) => f.id === fontId);
  return found ? found.css : TEXT_FONTS[0].css;
}

export function parseInlineStyleAttrs(attrStr) {
  const result = {};
  const parts = String(attrStr || '').split(',');
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const k = part.slice(0, eqIdx).trim();
    const v = part.slice(eqIdx + 1).trim();
    if (k === 'c' && isValidHexColor(v)) {
      result.c = v.toUpperCase();
    } else if (k === 's' && TEXT_SIZES.some((sz) => sz.id === v)) {
      result.s = v;
    } else if (k === 'f' && TEXT_FONTS.some((fn) => fn.id === v)) {
      result.f = v;
    }
  }
  return result;
}

export function formatInlineStyleToken(attrs, innerText) {
  const pairs = [];
  if (attrs.c && isValidHexColor(attrs.c)) pairs.push('c=' + attrs.c.toUpperCase());
  if (attrs.s && TEXT_SIZES.some((sz) => sz.id === attrs.s)) pairs.push('s=' + attrs.s);
  if (attrs.f && TEXT_FONTS.some((fn) => fn.id === attrs.f)) pairs.push('f=' + attrs.f);
  if (pairs.length === 0) return innerText;
  return '{style:' + pairs.join(',') + '|' + innerText + '}';
}

export function applyInlineStyleToSelection(fullText, start, end, patch) {
  const safeStart = Math.max(0, Math.min(fullText.length, start));
  const safeEnd = Math.max(safeStart, Math.min(fullText.length, end));
  if (safeStart >= safeEnd) {
    return { text: fullText, start: safeStart, end: safeEnd };
  }
  const selected = fullText.slice(safeStart, safeEnd);
  const existingMatch = selected.match(/^\{style:([a-zA-Z0-9#,=_-]+)\|([^{}]+)\}$/);
  let nextAttrs = {};
  let inner = selected;
  if (existingMatch) {
    nextAttrs = parseInlineStyleAttrs(existingMatch[1]);
    inner = existingMatch[2];
  } else {
    inner = selected.replace(/\{style:[a-zA-Z0-9#,=_-]+\|([^{}]+)\}/g, '$1');
  }
  if (patch.c) nextAttrs.c = normalizeHexColor(patch.c, '#1F2937');
  if (patch.s) nextAttrs.s = patch.s;
  if (patch.f) nextAttrs.f = patch.f;

  const replacement = formatInlineStyleToken(nextAttrs, inner);
  const nextText = fullText.slice(0, safeStart) + replacement + fullText.slice(safeEnd);
  return {
    text: nextText,
    start: safeStart,
    end: safeStart + replacement.length
  };
}

export function stripInlineStyleSyntax(bodyText) {
  if (!bodyText || typeof bodyText !== 'string') return '';
  return bodyText.replace(/\{style:[a-zA-Z0-9#,=_-]+\|([^{}]+)\}/g, '$1');
}

export function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function createEmptyNote(meta, initialSide) {
  const settings = (meta && meta.settings) || {};
  return {
    hasContent: false,
    paperColorId: settings.defaultPaperColorId || 'paper-cream',
    template: settings.defaultPaperTemplate || 'grid',
    lastActiveSide: initialSide || 'text',
    text: {
      body: '',
      fontSize: TEXT_SIZES.some((s) => s.id === settings.defaultTextSize)
        ? settings.defaultTextSize
        : 'md',
      fontFamily: TEXT_FONTS.some((f) => f.id === settings.defaultTextFont)
        ? settings.defaultTextFont
        : 'sans',
      color: normalizeHexColor(settings.defaultTextColor, '#1F2937')
    },
    handwriting: { viewBox: [0, 0, 500, 500], strokes: [] }
  };
}

export function noteHasText(note) {
  return Boolean(note && note.text && typeof note.text.body === 'string' && note.text.body.trim().length > 0);
}

export function noteHasHandwriting(note) {
  return Boolean(
    note && note.handwriting && Array.isArray(note.handwriting.strokes) && note.handwriting.strokes.length > 0
  );
}

export function noteHasContent(note) {
  return noteHasText(note) || noteHasHandwriting(note);
}

export function normalizeInputUrl(rawInput) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    return { ok: false, error: 'URLを入力してください' };
  }

  // https://https://... などの二重スキームを1つへ正規化
  let candidate = trimmed.replace(/^(https?:\/\/){2,}/i, (match) => {
    const schemes = match.match(/https?:\/\//ig);
    return schemes ? schemes[schemes.length - 1] : 'https://';
  });

  // スキーム省略時（他の危険スキーム javascript: / data: 等は除外）に https:// を補完
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(candidate)) {
    candidate = 'https://' + candidate;
  }

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: '有効なURLの形式ではありません' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'http:// または https:// のURLのみ挿入できます' };
  }

  // Markdownリンク記法 [表示名](URL) 崩れ防止のため ( ) をエスケープ
  const safeUrl = candidate.replace(/\(/g, '%28').replace(/\)/g, '%29');
  return { ok: true, url: safeUrl };
}

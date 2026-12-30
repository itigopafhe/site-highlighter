import { TRACKING_PARAMS } from './constants.js';

// =========================================================
// ユーティリティ（URL正規化・ハッシュ・ID・色変換・ノート生成）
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
    text: { body: '' },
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

// =========================================================
// 定数・デフォルト定義
// =========================================================
export const SCHEMA_VERSION = 1;
export const META_KEY = 'gn_meta_v1';
export const JUMP_KEY = 'gn_jump_intent';
export const SVG_NS = 'http://www.w3.org/2000/svg';

export const SELECTION_CACHE_TTL_MS = 8000;
export const PEN_ONLY_HINT_COOLDOWN_MS = 2200;

export const BLOCK_ANCHOR_SELECTOR = 'p, li, h1, h2, h3, h4, h5, h6, blockquote, pre, td, dd';
export const HEADING_SELECTOR = 'h1, h2, h3, h4, h5, h6';

export const TRACKING_PARAMS = new Set([
  'utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content',
  'fbclid', 'gclid', 'yclid', 'mc_cid', 'mc_eid'
]);

export const SKIP_TAGS = new Set([
  'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION'
]);

export const DEFAULT_META = {
  schemaVersion: SCHEMA_VERSION,
  updatedAt: new Date().toISOString(),
  settings: {
    defaultHighlightColorId: 'hl-yellow',
    defaultPaperColorId: 'paper-cream',
    defaultPaperTemplate: 'grid',
    penAutoHighlight: true,
    overlapPriority: 'shorterFirst'
  },
  highlightPalette: [
    { id: 'hl-yellow', label: '黄', hex: '#FFF176', alpha: 0.48, order: 1 },
    { id: 'hl-red', label: '赤', hex: '#FF8A80', alpha: 0.52, order: 2 },
    { id: 'hl-blue', label: '青', hex: '#80D8FF', alpha: 0.45, order: 3 },
    { id: 'hl-green', label: '緑', hex: '#B9F6CA', alpha: 0.48, order: 4 }
  ],
  paperPalette: [
    { id: 'paper-cream', label: 'クリーム', bgHex: '#FFFDF0', lineHex: '#E6E0C8', order: 1 },
    { id: 'paper-blue', label: 'ペールブルー', bgHex: '#F0F7FF', lineHex: '#D2E3F5', order: 2 },
    { id: 'paper-pink', label: 'ペールピンク', bgHex: '#FFF2F5', lineHex: '#F2D5DC', order: 3 },
    { id: 'paper-white', label: 'ホワイト', bgHex: '#FFFFFF', lineHex: '#E2E8F0', order: 4 }
  ],
  pages: {}
};

export const PAPER_TEMPLATES = [
  { id: 'grid', label: '方眼' },
  { id: 'dot', label: 'ドット' },
  { id: 'ruled', label: '横罫' },
  { id: 'plain', label: '無地' }
];

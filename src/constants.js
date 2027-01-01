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

export const TEXT_SIZES = [
  { id: 'sm', label: '小', px: 12 },
  { id: 'md', label: '中', px: 14 },
  { id: 'lg', label: '大', px: 18 }
];

export const TEXT_FONTS = [
  {
    id: 'sans',
    label: 'ゴシック',
    css: '-apple-system, BlinkMacSystemFont, "Hiragino Sans", "Yu Gothic", sans-serif'
  },
  {
    id: 'serif',
    label: '明朝',
    css: '"Hiragino Mincho ProN", "Yu Mincho", "Noto Serif JP", serif'
  },
  {
    id: 'round',
    label: '丸ゴシック',
    css: '"Hiragino Maru Gothic ProN", "Yu Gothic", "Rounded Mplus 1c", sans-serif'
  },
  {
    id: 'mono',
    label: '等幅',
    css: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
  }
];

export const DEFAULT_TEXT_QUICK_COLORS = ['#DC2626', '#2563EB', '#1F2937'];
export const DEFAULT_PEN_QUICK_COLORS = ['#1F2937', '#DC2626', '#2563EB'];

export const DEFAULT_TEXT_COLOR_PRESETS = [
  '#1F2937', '#5F6368', '#9AA0A6', '#C6C9CE', '#7B1FA2',
  '#DC2626', '#F25C54', '#F4978E', '#F29900', '#2563EB',
  '#0D47A1', '#0B8043', '#7CB342', '#CA8A04', '#795548'
];

export const DEFAULT_META = {
  schemaVersion: SCHEMA_VERSION,
  updatedAt: new Date().toISOString(),
  settings: {
    defaultHighlightColorId: 'hl-yellow',
    defaultPaperColorId: 'paper-cream',
    defaultPaperTemplate: 'grid',
    penAutoHighlight: true,
    overlapPriority: 'shorterFirst',
    defaultTextSize: 'md',
    defaultTextFont: 'sans',
    defaultTextColor: '#1F2937',
    textQuickColors: [...DEFAULT_TEXT_QUICK_COLORS],
    textColorPresets: [...DEFAULT_TEXT_COLOR_PRESETS],
    penQuickColors: [...DEFAULT_PEN_QUICK_COLORS],
    penColorPresets: [...DEFAULT_TEXT_COLOR_PRESETS]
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

import { DEFAULT_META } from './constants.js';
import { deepClone, hashUrl, normalizeUrl } from './utils.js';

// =========================================================
// 状態管理
// =========================================================
export function createAppState() {
  const currentNormUrl = normalizeUrl(location.href);
  const currentUrlHash = hashUrl(currentNormUrl);

  return {
    currentNormUrl,
    currentUrlHash,
    meta: deepClone(DEFAULT_META),
    pageData: null,
    resolvedRanges: new Map(),
    resolvedBlocks: new Map(),
    unresolvedIds: new Set(),
    activeColorId: 'hl-yellow',
    isBarOpen: false,
    isTraceMode: false,
    isStickyPlaceMode: false,
    isTracing: false,
    traceStartCaret: null,
    tracePreviewRange: null,
    suppressNextClick: false,
    // 選択範囲キャッシュ（iOS Safariフォーカス移動対策）
    cachedSelectionRange: null,
    cachedSelectionAt: 0,
    // ミニポップオーバー状態
    popoverOpen: false,
    popoverAnnId: null,
    popoverOverlapIds: [],
    popoverAnchorPoint: { x: 0, y: 0 },
    popoverConfirmDelete: false,
    // 付箋カード状態
    openAnnId: null,
    overlapIds: [],
    activeTab: 'text',
    isTextEditing: false,
    isCardExpanded: false,
    isCardPinned: false,
    cardPos: { x: null, y: null },
    // 手書き状態（指描き：可を初期値）
    hwTool: 'pen',
    hwColor: '#222222',
    hwWidth: 3,
    hwFingerDraw: true,
    hwLastPenOnlyHintAt: 0,
    hwUndoStack: [],
    hwRedoStack: [],
    hwActiveStroke: null,
    hwIsPointerDown: false,
    // 一覧モーダル状態
    isListOpen: false,
    listFilterType: 'all',
    listSearchQuery: ''
  };
}

export function getHighlightColor(state, colorId) {
  return (
    state.meta.highlightPalette.find((c) => c.id === colorId) ||
    state.meta.highlightPalette[0]
  );
}

export function getPaperColor(state, paperId) {
  return (
    state.meta.paperPalette.find((p) => p.id === paperId) ||
    state.meta.paperPalette[0]
  );
}

export function getOpenAnnotation(state) {
  if (!state.openAnnId || !state.pageData) return null;
  return state.pageData.annotations.find((a) => a.id === state.openAnnId) || null;
}

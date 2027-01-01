import {
  DEFAULT_TEXT_COLOR_PRESETS,
  DEFAULT_TEXT_QUICK_COLORS,
  PAPER_TEMPLATES,
  SVG_NS,
  TEXT_FONTS,
  TEXT_SIZES
} from './constants.js';
import {
  createChevronSvg,
  renderColorCustomOverlay,
  renderColorPresetsOverlay
} from './color-picker.js';
import { createHandwritingController } from './handwriting.js';
import { getHighlightColor, getOpenAnnotation, getPaperColor } from './state.js';
import { loadPageDataByHash, saveMeta } from './storage.js';
import {
  applyInlineStyleToSelection,
  createEmptyNote,
  getTextFontCss,
  getTextSizePx,
  isDarkHexColor,
  normalizeHexColor,
  normalizeInputUrl,
  noteHasContent,
  noteHasHandwriting,
  noteHasText,
  parseInlineStyleAttrs,
  stripInlineStyleSyntax
} from './utils.js';

const LINK_PICKER_FILTERS = [
  { id: 'all', label: 'すべて' },
  { id: 'marker', label: 'マーカー' },
  { id: 'sticky', label: '付箋' },
  { id: 'handwriting', label: '手書き' }
];



function createLinkIconSvg() {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 16 16');
  svg.setAttribute('width', '14');
  svg.setAttribute('height', '14');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.7');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');

  const p1 = document.createElementNS(SVG_NS, 'path');
  p1.setAttribute('d', 'M6.8 9.2a3.1 3.1 0 0 0 4.4 0l1.8-1.8a3.1 3.1 0 0 0-4.4-4.4L7.6 4');
  const p2 = document.createElementNS(SVG_NS, 'path');
  p2.setAttribute('d', 'M9.2 6.8a3.1 3.1 0 0 0-4.4 0L3 8.6A3.1 3.1 0 0 0 7.4 13l1-1');
  svg.appendChild(p1);
  svg.appendChild(p2);
  return svg;
}



// [[note:annId|表示名]] および [[note:urlHash/annId|表示名]] を分解
export function parseNoteLinkTarget(rawTarget) {
  const cleaned = String(rawTarget || '').trim();
  const slashIdx = cleaned.indexOf('/');
  if (slashIdx > 0 && slashIdx < cleaned.length - 1) {
    return {
      urlHash: cleaned.slice(0, slashIdx),
      annId: cleaned.slice(slashIdx + 1)
    };
  }
  return {
    urlHash: null,
    annId: cleaned
  };
}

// =========================================================
// フローティング付箋カード
// ヘッダー右側：[ 削除 ] [ ⋯ ] [ × ] ＋ ヘッダー直下インライン削除確認バー
// テキスト面：1行クイック装飾バー（サイズ・フォント・色3枠+追加・リンクアイコン）
// =========================================================
export function createCardController({
  state,
  shadow,
  onSave,
  onHighlightsDirty,
  onBadgesDirty,
  onBottomBarDirty,
  onListDirty,
  onJumpToAnnotation,
  onCrossPageJump,
  showToast
}) {
  let textSaveTimer = null;
  let isDeleteBarOpen = false;
  let savedSelection = { start: 0, end: 0, text: '' };
  let activePanelMode = null; // null | 'url' | 'note' | 'color-presets' | 'color-custom'
  let activeColorSlot = 2;
  let pickerFilterTypes = [];
  let pickerScope = 'current';
  let pickerSelectedAnnId = null;
  let pickerSelectedUrlHash = null;
  let otherPageCandidates = null;
  let otherPageLoading = false;

  const card = document.createElement('div');
  card.className = 'gn-card';
  shadow.appendChild(card);

  // ヘッダー
  const cardHeader = document.createElement('div');
  cardHeader.className = 'gn-card-header';
  card.appendChild(cardHeader);

  const headerLeft = document.createElement('div');
  headerLeft.className = 'gn-header-left';
  cardHeader.appendChild(headerLeft);

  const overlapBox = document.createElement('div');
  overlapBox.style.display = 'flex';
  overlapBox.style.gap = '4px';
  headerLeft.appendChild(overlapBox);

  const segBox = document.createElement('div');
  segBox.className = 'gn-seg';
  headerLeft.appendChild(segBox);

  const segTextBtn = document.createElement('button');
  segTextBtn.className = 'gn-seg-btn';
  segTextBtn.textContent = 'テキスト';
  const segTextDot = document.createElement('span');
  segTextDot.className = 'gn-seg-dot';
  segTextBtn.appendChild(segTextDot);
  segBox.appendChild(segTextBtn);

  const segHwBtn = document.createElement('button');
  segHwBtn.className = 'gn-seg-btn';
  segHwBtn.textContent = '手書き';
  const segHwDot = document.createElement('span');
  segHwDot.className = 'gn-seg-dot';
  segHwBtn.appendChild(segHwDot);
  segBox.appendChild(segHwBtn);

  // ヘッダー右側：[ 削除 ] [ ⋯ ] [ × ]
  const headerActions = document.createElement('div');
  headerActions.className = 'gn-header-actions';
  cardHeader.appendChild(headerActions);

  const deleteHeaderBtn = document.createElement('button');
  deleteHeaderBtn.className = 'gn-icon-btn danger';
  deleteHeaderBtn.textContent = '削除';
  deleteHeaderBtn.title = 'この付箋を削除';
  headerActions.appendChild(deleteHeaderBtn);

  const menuBtn = document.createElement('button');
  menuBtn.className = 'gn-icon-btn';
  menuBtn.textContent = '⋯';
  menuBtn.title = '設定・表示オプション';
  menuBtn.setAttribute('aria-label', '設定メニュー');
  headerActions.appendChild(menuBtn);

  const closeCardBtn = document.createElement('button');
  closeCardBtn.className = 'gn-icon-btn';
  closeCardBtn.textContent = '×';
  closeCardBtn.title = '閉じる';
  closeCardBtn.setAttribute('aria-label', '閉じる');
  headerActions.appendChild(closeCardBtn);

  // ヘッダー直下のインライン削除確認バー
  const deleteBar = document.createElement('div');
  deleteBar.className = 'gn-delete-bar';
  card.appendChild(deleteBar);

  // 設定ドロップダウン
  const cardMenu = document.createElement('div');
  cardMenu.className = 'gn-card-menu';
  card.appendChild(cardMenu);

  // 紙面エリア
  const paperBody = document.createElement('div');
  paperBody.className = 'gn-paper-body';
  card.appendChild(paperBody);

  // --- テキスト面 ---
  const textPane = document.createElement('div');
  textPane.className = 'gn-pane gn-pane-overlay gn-text-pane';
  paperBody.appendChild(textPane);

  // 1行クイック装飾バー（サイズ3枠・フォント・文字色3枠+追加・モノクロSVGリンクボタン）
  const textToolbar = document.createElement('div');
  textToolbar.className = 'gn-text-toolbar';
  textPane.appendChild(textToolbar);

  const sizeGroup = document.createElement('div');
  sizeGroup.className = 'gn-tb-size-group';
  textToolbar.appendChild(sizeGroup);

  const fontToggleBtn = document.createElement('button');
  fontToggleBtn.type = 'button';
  fontToggleBtn.className = 'gn-tb-font-btn';
  fontToggleBtn.title = 'フォントを切り替え';
  textToolbar.appendChild(fontToggleBtn);

  const tbDiv1 = document.createElement('div');
  tbDiv1.className = 'gn-tb-div';
  textToolbar.appendChild(tbDiv1);

  const quickColorGroup = document.createElement('div');
  quickColorGroup.className = 'gn-tb-colors';
  textToolbar.appendChild(quickColorGroup);

  const tbDiv2 = document.createElement('div');
  tbDiv2.className = 'gn-tb-div';
  textToolbar.appendChild(tbDiv2);

  const linkToggleBtn = document.createElement('button');
  linkToggleBtn.type = 'button';
  linkToggleBtn.className = 'gn-tb-link-btn';
  linkToggleBtn.title = 'URL・メモリンクを挿入';
  linkToggleBtn.setAttribute('aria-label', 'リンクを挿入');
  linkToggleBtn.appendChild(createLinkIconSvg());
  textToolbar.appendChild(linkToggleBtn);

  const textView = document.createElement('div');
  textView.className = 'gn-text-view';
  textPane.appendChild(textView);

  const textEdit = document.createElement('textarea');
  textEdit.className = 'gn-text-edit';
  textEdit.placeholder = 'メモを入力（文字選択で部分装飾・リンク挿入に対応）';
  textPane.appendChild(textEdit);

  // 右下FAB：閲覧時は「編集」、編集時は「完了」
  const editFab = document.createElement('button');
  editFab.type = 'button';
  editFab.className = 'gn-edit-fab';
  editFab.textContent = '編集';
  textPane.appendChild(editFab);

  // テキスト面内インラインパネル（リンク挿入 / カラープリセット / カスタムカラー）
  const inlinePanel = document.createElement('div');
  inlinePanel.className = 'gn-inline-panel';
  textPane.appendChild(inlinePanel);

  // --- 手書き面（500x500 SVGパッド） ---
  const hwPane = document.createElement('div');
  hwPane.className = 'gn-pane gn-pane-overlay';
  paperBody.appendChild(hwPane);

  const svgWrap = document.createElement('div');
  svgWrap.className = 'gn-svg-wrap';
  hwPane.appendChild(svgWrap);

  const hwSvg = document.createElementNS(SVG_NS, 'svg');
  hwSvg.setAttribute('viewBox', '0 0 500 500');
  hwSvg.setAttribute('class', 'gn-hw-svg');
  svgWrap.appendChild(hwSvg);

  const hwToolbar = document.createElement('div');
  hwToolbar.className = 'gn-hw-toolbar';
  hwPane.appendChild(hwToolbar);

  const hwInlinePanel = document.createElement('div');
  hwInlinePanel.className = 'gn-inline-panel';
  hwPane.appendChild(hwInlinePanel);

  const hwController = createHandwritingController({
    state,
    hwSvg,
    hwToolbar,
    hwInlinePanel,
    onSave,
    onBadgesDirty,
    onListDirty,
    showToast
  });

  // 右下コーナーのドラッグリサイズハンドル（モノクロSVG）
  const resizeHandle = document.createElement('div');
  resizeHandle.className = 'gn-card-resize-handle';
  resizeHandle.title = 'ドラッグして付箋サイズを変更';
  resizeHandle.setAttribute('aria-label', '付箋サイズを変更');
  const gripSvg = document.createElementNS(SVG_NS, 'svg');
  gripSvg.setAttribute('viewBox', '0 0 12 12');
  gripSvg.setAttribute('width', '12');
  gripSvg.setAttribute('height', '12');
  gripSvg.setAttribute('fill', 'none');
  gripSvg.setAttribute('stroke', 'currentColor');
  gripSvg.setAttribute('stroke-width', '1.5');
  gripSvg.setAttribute('stroke-linecap', 'round');
  const gLine1 = document.createElementNS(SVG_NS, 'line');
  gLine1.setAttribute('x1', '10'); gLine1.setAttribute('y1', '3');
  gLine1.setAttribute('x2', '3');  gLine1.setAttribute('y2', '10');
  const gLine2 = document.createElementNS(SVG_NS, 'line');
  gLine2.setAttribute('x1', '10'); gLine2.setAttribute('y1', '7');
  gLine2.setAttribute('x2', '7');  gLine2.setAttribute('y2', '10');
  gripSvg.append(gLine1, gLine2);
  resizeHandle.appendChild(gripSvg);
  card.appendChild(resizeHandle);

  let resizeActive = false;
  let resizeStartX = 0;
  let resizeStartW = 340;
  resizeHandle.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    resizeHandle.setPointerCapture(e.pointerId);
    resizeActive = true;
    resizeStartX = e.clientX;
    resizeStartW = card.getBoundingClientRect().width || 340;
  });
  resizeHandle.addEventListener('pointermove', (e) => {
    if (!resizeActive) return;
    e.preventDefault();
    const maxW = Math.max(280, Math.min(680, window.innerWidth - 16));
    const nextW = Math.round(Math.max(280, Math.min(maxW, resizeStartW + (e.clientX - resizeStartX))));
    state.cardWidth = nextW;
    card.style.width = nextW + 'px';
    const rect = card.getBoundingClientRect();
    if (rect.right > window.innerWidth - 8) {
      const clampedX = Math.max(8, window.innerWidth - nextW - 8);
      state.cardPos.x = clampedX;
      card.style.left = clampedX + 'px';
    }
  });
  const endResize = (e) => {
    if (!resizeActive) return;
    resizeActive = false;
    if (resizeHandle.hasPointerCapture && resizeHandle.hasPointerCapture(e.pointerId)) {
      resizeHandle.releasePointerCapture(e.pointerId);
    }
  };
  resizeHandle.addEventListener('pointerup', endResize);
  resizeHandle.addEventListener('pointercancel', endResize);

  // テキスト設定ヘルパー
  function getQuickColors() {
    const arr = state.meta && state.meta.settings && state.meta.settings.textQuickColors;
    return Array.isArray(arr) && arr.length > 0 ? arr : [...DEFAULT_TEXT_QUICK_COLORS];
  }

  function getColorPresets() {
    const arr = state.meta && state.meta.settings && state.meta.settings.textColorPresets;
    return Array.isArray(arr) && arr.length > 0 ? arr : [...DEFAULT_TEXT_COLOR_PRESETS];
  }

  function getNoteTextStyle(ann) {
    const settings = (state.meta && state.meta.settings) || {};
    const t = (ann && ann.note && ann.note.text) || {};
    return {
      fontSize: t.fontSize || settings.defaultTextSize || 'md',
      fontFamily: t.fontFamily || settings.defaultTextFont || 'sans',
      color: normalizeHexColor(t.color || settings.defaultTextColor, '#1F2937')
    };
  }

  function syncActiveColorSlotToNote(ann) {
    const quick = getQuickColors();
    const noteColor = getNoteTextStyle(ann).color.toUpperCase();
    const foundIdx = quick.findIndex((c) => normalizeHexColor(c) === noteColor);
    if (foundIdx >= 0) {
      activeColorSlot = foundIdx;
    } else if (activeColorSlot >= quick.length) {
      activeColorSlot = quick.length - 1;
    }
  }

  function applyTextareaBaseStyle(ann) {
    const style = getNoteTextStyle(ann);
    textEdit.style.fontSize = getTextSizePx(style.fontSize) + 'px';
    textEdit.style.fontFamily = getTextFontCss(style.fontFamily);
    textEdit.style.color = style.color;
  }

  async function applyTextStylePatch(patch, useSavedSelection = false) {
    const ann = getOpenAnnotation(state);
    if (!ann || !ann.note) return;
    if (!ann.note.text) ann.note.text = { body: '' };

    const selStart = useSavedSelection
      ? savedSelection.start
      : typeof textEdit.selectionStart === 'number'
      ? textEdit.selectionStart
      : 0;
    const selEnd = useSavedSelection
      ? savedSelection.end
      : typeof textEdit.selectionEnd === 'number'
      ? textEdit.selectionEnd
      : selStart;

    if (selEnd > selStart) {
      // 選択範囲へインライン記法を適用
      const updated = applyInlineStyleToSelection(textEdit.value, selStart, selEnd, patch);
      textEdit.value = updated.text;
      ann.note.text.body = updated.text;
      ann.note.hasContent = noteHasContent(ann.note);
      ann.updatedAt = new Date().toISOString();
      savedSelection = {
        start: updated.start,
        end: updated.end,
        text: updated.text.slice(updated.start, updated.end)
      };
      if (!activePanelMode) {
        textEdit.focus();
        textEdit.setSelectionRange(updated.start, updated.end);
      }
      await onSave();
      onBadgesDirty();
      renderTextToolbar(ann);
      return;
    }

    // 未選択時は付箋全体へ適用
    if (patch.s) ann.note.text.fontSize = patch.s;
    if (patch.f) ann.note.text.fontFamily = patch.f;
    if (patch.c) ann.note.text.color = normalizeHexColor(patch.c, '#1F2937');
    ann.updatedAt = new Date().toISOString();
    applyTextareaBaseStyle(ann);
    renderTextToolbar(ann);
    await onSave();
  }

  function renderTextToolbar(ann) {
    const style = getNoteTextStyle(ann);
    const quick = getQuickColors();
    if (activeColorSlot >= quick.length) activeColorSlot = quick.length - 1;

    // サイズ3枠（小・中・大）
    sizeGroup.textContent = '';
    const previewPx = [11, 13.5, 16];
    TEXT_SIZES.forEach((sz, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gn-tb-size-btn' + (style.fontSize === sz.id ? ' active' : '');
      btn.style.fontSize = previewPx[idx] + 'px';
      btn.textContent = 'A';
      btn.title = '文字サイズ：' + sz.label + '（' + sz.px + 'px）';
      btn.addEventListener('pointerdown', (e) => e.preventDefault());
      btn.addEventListener('click', () => applyTextStylePatch({ s: sz.id }));
      sizeGroup.appendChild(btn);
    });

    // フォント切替ボタン
    const currentFont = TEXT_FONTS.find((f) => f.id === style.fontFamily) || TEXT_FONTS[0];
    fontToggleBtn.textContent = currentFont.label;

    // クイックカラー枠 + 追加ボタン
    quickColorGroup.textContent = '';
    quick.forEach((hex, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      const isAct = idx === activeColorSlot;
      btn.className = 'gn-tb-color-btn' + (isAct ? ' active' : '');
      btn.style.backgroundColor = hex;
      btn.title = isAct ? 'クリック／タップしてプリセット一覧を開く' : '文字色を変更';
      if (isAct) {
        btn.appendChild(createChevronSvg(isDarkHexColor(hex) ? '#FFFFFF' : '#111827', 'right'));
      }
      btn.addEventListener('pointerdown', (e) => e.preventDefault());
      btn.addEventListener('click', () => {
        if (idx === activeColorSlot) {
          if (activePanelMode === 'color-presets') {
            closeInlinePanel();
          } else {
            openInlinePanel('color-presets');
          }
        } else {
          activeColorSlot = idx;
          applyTextStylePatch({ c: hex });
        }
      });
      quickColorGroup.appendChild(btn);
    });

    const addColorBtn = document.createElement('button');
    addColorBtn.type = 'button';
    addColorBtn.className = 'gn-tb-add-btn';
    addColorBtn.textContent = '+';
    addColorBtn.title = 'カスタム色を選ぶ';
    addColorBtn.addEventListener('pointerdown', (e) => e.preventDefault());
    addColorBtn.addEventListener('click', () => {
      if (activePanelMode === 'color-custom') {
        closeInlinePanel();
      } else {
        openInlinePanel('color-custom');
      }
    });
    quickColorGroup.appendChild(addColorBtn);

    linkToggleBtn.classList.toggle(
      'active',
      activePanelMode === 'url' || activePanelMode === 'note'
    );
  }

  // カードドラッグ移動（ヘッダー余白）
  let cardDragActive = false;
  let cardDragOffsetX = 0;
  let cardDragOffsetY = 0;
  cardHeader.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    cardHeader.setPointerCapture(e.pointerId);
    cardDragActive = true;
    const rect = card.getBoundingClientRect();
    cardDragOffsetX = e.clientX - rect.left;
    cardDragOffsetY = e.clientY - rect.top;
  });
  cardHeader.addEventListener('pointermove', (e) => {
    if (!cardDragActive) return;
    const maxX = Math.max(8, window.innerWidth - card.offsetWidth - 8);
    const maxY = Math.max(8, window.innerHeight - 60);
    const nx = Math.max(8, Math.min(maxX, e.clientX - cardDragOffsetX));
    const ny = Math.max(8, Math.min(maxY, e.clientY - cardDragOffsetY));
    state.cardPos = { x: nx, y: ny };
    card.style.left = nx + 'px';
    card.style.top = ny + 'px';
  });
  cardHeader.addEventListener('pointerup', (e) => {
    if (cardDragActive) {
      cardDragActive = false;
      if (cardHeader.hasPointerCapture(e.pointerId)) {
        cardHeader.releasePointerCapture(e.pointerId);
      }
    }
  });

  // キーボード出現時のカード自動退避（visualViewport対応）
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', () => {
      if (!state.openAnnId || !state.isTextEditing || activePanelMode) return;
      const vvHeight = window.visualViewport.height;
      const rect = card.getBoundingClientRect();
      if (rect.bottom > vvHeight - 8) {
        const nextTop = Math.max(8, vvHeight - rect.height - 8);
        card.style.top = nextTop + 'px';
      }
    });
  }

  function closeInlinePanel() {
    activePanelMode = null;
    pickerSelectedAnnId = null;
    inlinePanel.classList.remove('open');
    inlinePanel.textContent = '';
    const ann = getOpenAnnotation(state);
    if (ann && ann.note) renderTextToolbar(ann);
  }

  function captureTextareaSelection() {
    const start = typeof textEdit.selectionStart === 'number' ? textEdit.selectionStart : textEdit.value.length;
    const end = typeof textEdit.selectionEnd === 'number' ? textEdit.selectionEnd : start;
    savedSelection = {
      start,
      end,
      text: textEdit.value.slice(start, end)
    };
  }

  function insertSnippetAtSavedSelection(snippet) {
    const value = textEdit.value;
    const start = Math.max(0, Math.min(value.length, savedSelection.start));
    const end = Math.max(start, Math.min(value.length, savedSelection.end));
    textEdit.value = value.slice(0, start) + snippet + value.slice(end);
    const nextPos = start + snippet.length;
    closeInlinePanel();
    textEdit.focus();
    textEdit.setSelectionRange(nextPos, nextPos);
    textEdit.dispatchEvent(new Event('input'));
  }

  function getAnnotationShortTitle(ann) {
    if (ann.targetType === 'range' && ann.anchor && ann.anchor.exact) {
      return ann.anchor.exact.slice(0, 16);
    }
    if (ann.targetType === 'block' && ann.anchor) {
      return (ann.anchor.headingText || ann.anchor.headText || '付箋').slice(0, 16);
    }
    return 'メモ';
  }

  function buildLinkPanelTabs(activeTab) {
    const tabs = document.createElement('div');
    tabs.className = 'gn-link-tabs';
    for (const item of [
      { id: 'url', label: 'URLリンク' },
      { id: 'note', label: 'メモリンク' }
    ]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gn-list-filter-btn' + (activeTab === item.id ? ' active' : '');
      btn.textContent = item.label;
      btn.addEventListener('click', () => {
        if (activePanelMode === item.id) return;
        activePanelMode = item.id;
        if (item.id === 'url') {
          renderUrlInsertPanel();
        } else {
          pickerFilterTypes = [];
          pickerScope = 'current';
          pickerSelectedAnnId = null;
          pickerSelectedUrlHash = null;
          otherPageCandidates = null;
          otherPageLoading = false;
          renderNoteLinkPickerPanel();
        }
      });
      tabs.appendChild(btn);
    }
    return tabs;
  }

  function renderUrlInsertPanel() {
    inlinePanel.textContent = '';

    const head = document.createElement('div');
    head.className = 'gn-panel-head';
    const title = document.createElement('span');
    title.textContent = 'リンクを挿入';
    head.appendChild(title);
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'gn-icon-btn';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', closeInlinePanel);
    head.appendChild(closeBtn);
    inlinePanel.appendChild(head);

    const body = document.createElement('div');
    body.className = 'gn-panel-body';
    body.appendChild(buildLinkPanelTabs('url'));

    const urlField = document.createElement('div');
    urlField.className = 'gn-panel-field';
    const urlLabel = document.createElement('label');
    urlLabel.className = 'gn-panel-label';
    urlLabel.textContent = 'URL（https:// または http://）';
    const urlInput = document.createElement('input');
    urlInput.type = 'url';
    urlInput.className = 'gn-panel-input';
    urlInput.placeholder = 'https://example.com';
    urlInput.value = /^https?:\/\//i.test(savedSelection.text.trim())
      ? savedSelection.text.trim()
      : '';
    urlField.appendChild(urlLabel);
    urlField.appendChild(urlInput);
    body.appendChild(urlField);

    const labelField = document.createElement('div');
    labelField.className = 'gn-panel-field';
    const labelLbl = document.createElement('label');
    labelLbl.className = 'gn-panel-label';
    labelLbl.textContent = '表示名';
    const labelInput = document.createElement('input');
    labelInput.type = 'text';
    labelInput.className = 'gn-panel-input';
    labelInput.placeholder = '参考リンク';
    labelInput.value = savedSelection.text.trim() || '';
    labelField.appendChild(labelLbl);
    labelField.appendChild(labelInput);
    body.appendChild(labelField);

    const errEl = document.createElement('div');
    errEl.className = 'gn-panel-error';
    body.appendChild(errEl);

    inlinePanel.appendChild(body);

    const actions = document.createElement('div');
    actions.className = 'gn-panel-actions';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'gn-chip-btn';
    cancelBtn.textContent = 'キャンセル';
    cancelBtn.addEventListener('click', closeInlinePanel);
    actions.appendChild(cancelBtn);

    const okBtn = document.createElement('button');
    okBtn.type = 'button';
    okBtn.className = 'gn-chip-btn active';
    okBtn.textContent = '挿入';
    okBtn.addEventListener('click', () => {
      const normalized = normalizeInputUrl(urlInput.value);
      if (!normalized.ok) {
        errEl.textContent = normalized.error;
        return;
      }
      errEl.textContent = '';
      const disp = labelInput.value.trim() || '参考リンク';
      insertSnippetAtSavedSelection('[' + disp + '](' + normalized.url + ')');
    });
    actions.appendChild(okBtn);
    inlinePanel.appendChild(actions);

    inlinePanel.classList.add('open');
  }

  function renderNoteLinkPickerPanel() {
    inlinePanel.textContent = '';

    const head = document.createElement('div');
    head.className = 'gn-panel-head';
    const title = document.createElement('span');
    title.textContent = 'リンクを挿入';
    head.appendChild(title);
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'gn-icon-btn';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', closeInlinePanel);
    head.appendChild(closeBtn);
    inlinePanel.appendChild(head);

    const body = document.createElement('div');
    body.className = 'gn-panel-body';
    body.appendChild(buildLinkPanelTabs('note'));

    // 対象範囲切替（このページ / 他の記事）
    const scopeSeg = document.createElement('div');
    scopeSeg.className = 'gn-picker-scope-seg';
    for (const sc of [
      { id: 'current', label: 'このページ' },
      { id: 'other', label: '他の記事' }
    ]) {
      const sb = document.createElement('button');
      sb.type = 'button';
      sb.className = 'gn-list-filter-btn' + (pickerScope === sc.id ? ' active' : '');
      sb.textContent = sc.label;
      sb.addEventListener('click', async () => {
        pickerScope = sc.id;
        pickerSelectedAnnId = null;
        pickerSelectedUrlHash = null;
        if (sc.id === 'other' && otherPageCandidates === null && !otherPageLoading) {
          otherPageLoading = true;
          renderNoteLinkPickerPanel();
          const pages = (state.meta && state.meta.pages) || {};
          const collected = [];
          for (const [hash, entry] of Object.entries(pages)) {
            if (hash === state.currentUrlHash) continue;
            const pd = await loadPageDataByHash(hash);
            if (!pd || !Array.isArray(pd.annotations)) continue;
            const pageTitle = pd.title || (entry && entry.title) || pd.url || hash;
            for (const ann of pd.annotations) {
              collected.push({ urlHash: hash, pageTitle, ann });
            }
          }
          otherPageCandidates = collected;
          otherPageLoading = false;
        }
        renderNoteLinkPickerPanel();
      });
      scopeSeg.appendChild(sb);
    }
    body.appendChild(scopeSeg);

    // 4択フィルタ（OR複数選択対応）
    const filterSeg = document.createElement('div');
    filterSeg.className = 'gn-list-filter-seg';
    for (const f of LINK_PICKER_FILTERS) {
      const isAct = f.id === 'all' ? pickerFilterTypes.length === 0 : pickerFilterTypes.includes(f.id);
      const fb = document.createElement('button');
      fb.type = 'button';
      fb.className = 'gn-list-filter-btn' + (isAct ? ' active' : '');
      fb.textContent = f.label;
      fb.setAttribute('aria-pressed', isAct ? 'true' : 'false');
      fb.addEventListener('click', () => {
        if (f.id === 'all') {
          pickerFilterTypes = [];
        } else {
          const next = new Set(pickerFilterTypes);
          if (next.has(f.id)) next.delete(f.id);
          else next.add(f.id);
          pickerFilterTypes = Array.from(next);
        }
        renderNoteLinkPickerPanel();
      });
      filterSeg.appendChild(fb);
    }
    body.appendChild(filterSeg);

    const labelInput = document.createElement('input');
    labelInput.type = 'text';
    labelInput.className = 'gn-panel-input';
    labelInput.placeholder = '表示名（候補を選ぶと自動入力）';
    labelInput.value =
      inlinePanel._draftLabel !== undefined ? inlinePanel._draftLabel : savedSelection.text.trim();
    labelInput.addEventListener('input', () => {
      inlinePanel._draftLabel = labelInput.value;
    });
    body.appendChild(labelInput);

    const listEl = document.createElement('div');
    listEl.className = 'gn-picker-list';

    const baseCandidates =
      pickerScope === 'other'
        ? otherPageCandidates || []
        : (state.pageData ? state.pageData.annotations : [])
            .filter((ann) => ann.id !== state.openAnnId)
            .map((ann) => ({ urlHash: state.currentUrlHash, pageTitle: '', ann }));

    const candidates = baseCandidates.filter(({ ann }) => {
      if (pickerFilterTypes.length === 0) return true;
      return pickerFilterTypes.some((id) => {
        if (id === 'marker') return ann.targetType === 'range' && Boolean(ann.colorId);
        if (id === 'sticky') return Boolean(ann.note);
        if (id === 'handwriting') return noteHasHandwriting(ann.note);
        return true;
      });
    });

    if (pickerScope === 'other' && otherPageLoading) {
      const loading = document.createElement('div');
      loading.style.fontSize = '12px';
      loading.style.color = '#64748b';
      loading.style.padding = '10px 4px';
      loading.textContent = '他の記事を読み込み中...';
      listEl.appendChild(loading);
    } else if (candidates.length === 0) {
      const empty = document.createElement('div');
      empty.style.fontSize = '12px';
      empty.style.color = '#64748b';
      empty.style.padding = '10px 4px';
      empty.textContent =
        pickerScope === 'other'
          ? '他の記事に該当する候補がありません。'
          : '該当するリンク先の候補がありません。';
      listEl.appendChild(empty);
    } else {
      for (const entry of candidates) {
        const { urlHash: candHash, pageTitle: candTitle, ann } = entry;
        const item = document.createElement('button');
        item.type = 'button';
        const isSelected =
          pickerSelectedAnnId === ann.id && pickerSelectedUrlHash === candHash;
        item.className = 'gn-picker-item' + (isSelected ? ' selected' : '');
        if (pickerScope === 'other' && candTitle) {
          const artTag = document.createElement('div');
          artTag.className = 'gn-picker-article-tag';
          artTag.textContent = candTitle;
          item.appendChild(artTag);
        }

        const metaRow = document.createElement('div');
        metaRow.className = 'gn-list-item-meta';

        const isMarker = ann.targetType === 'range' && Boolean(ann.colorId);
        const hasNote = Boolean(ann.note);
        const hasHw = noteHasHandwriting(ann.note);

        if (isMarker) {
          const col = getHighlightColor(state, ann.colorId);
          const dot = document.createElement('span');
          dot.style.width = '10px';
          dot.style.height = '10px';
          dot.style.borderRadius = '50%';
          dot.style.backgroundColor = col.hex;
          dot.style.display = 'inline-block';
          dot.style.flexShrink = '0';
          metaRow.appendChild(dot);

          const mPill = document.createElement('span');
          mPill.className = 'gn-type-pill marker';
          mPill.textContent = 'マーカー';
          metaRow.appendChild(mPill);

          if (hasNote) {
            const sPill = document.createElement('span');
            sPill.className = 'gn-type-pill sticky';
            sPill.textContent = '付箋';
            metaRow.appendChild(sPill);
          }
        } else {
          const bPill = document.createElement('span');
          bPill.className = 'gn-type-pill block';
          bPill.textContent = '付箋のみ';
          metaRow.appendChild(bPill);
        }

        if (hasHw) {
          const hwPill = document.createElement('span');
          hwPill.className = 'gn-type-pill hw';
          hwPill.textContent = '手書き';
          metaRow.appendChild(hwPill);
        }
        item.appendChild(metaRow);

        const quote = document.createElement('div');
        quote.className = 'gn-list-item-quote';
        if (ann.targetType === 'range' && ann.anchor && ann.anchor.exact) {
          quote.textContent = ann.anchor.exact;
        } else if (ann.targetType === 'block' && ann.anchor) {
          const prefix = ann.anchor.headingText ? '§ ' + ann.anchor.headingText + ' / ' : '';
          quote.textContent = prefix + (ann.anchor.headText || '（段落）');
        } else {
          quote.textContent = '（注釈）';
        }
        item.appendChild(quote);

        if (ann.note && ann.note.text && ann.note.text.body) {
          const notePreview = document.createElement('div');
          notePreview.className = 'gn-list-item-body';
          notePreview.textContent = stripInlineStyleSyntax(ann.note.text.body);
          item.appendChild(notePreview);
        }

        item.addEventListener('click', () => {
          pickerSelectedAnnId = ann.id;
          pickerSelectedUrlHash = candHash;
          if (!labelInput.value.trim()) {
            const autoLabel = getAnnotationShortTitle(ann);
            labelInput.value = autoLabel;
            inlinePanel._draftLabel = autoLabel;
          }
          renderNoteLinkPickerPanel();
        });
        listEl.appendChild(item);
      }
    }
    body.appendChild(listEl);
    inlinePanel.appendChild(body);

    const actions = document.createElement('div');
    actions.className = 'gn-panel-actions';
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'gn-chip-btn';
    cancelBtn.textContent = 'キャンセル';
    cancelBtn.addEventListener('click', closeInlinePanel);
    actions.appendChild(cancelBtn);

    const insertBtn = document.createElement('button');
    insertBtn.type = 'button';
    insertBtn.className = 'gn-chip-btn active';
    insertBtn.textContent = '挿入';
    insertBtn.disabled = !pickerSelectedAnnId;
    insertBtn.style.opacity = pickerSelectedAnnId ? '1' : '0.45';
    insertBtn.addEventListener('click', () => {
      if (!pickerSelectedAnnId) return;
      const isOther =
        pickerSelectedUrlHash && pickerSelectedUrlHash !== state.currentUrlHash;
      const targetEntry = isOther
        ? (otherPageCandidates || []).find(
            (c) => c.urlHash === pickerSelectedUrlHash && c.ann.id === pickerSelectedAnnId
          )
        : null;
      const target = isOther
        ? targetEntry && targetEntry.ann
        : state.pageData.annotations.find((a) => a.id === pickerSelectedAnnId);
      if (!target) {
        showToast('選択したメモが見つかりません');
        return;
      }
      const disp =
        (inlinePanel._draftLabel || labelInput.value || '').trim() ||
        getAnnotationShortTitle(target);
      const tokenTarget = isOther ? pickerSelectedUrlHash + '/' + target.id : target.id;
      insertSnippetAtSavedSelection('[[note:' + tokenTarget + '|' + disp + ']]');
    });
    actions.appendChild(insertBtn);
    inlinePanel.appendChild(actions);

    inlinePanel.classList.add('open');
  }

  // --- ステップ2：カラープリセット一覧パネル ---
  function renderColorPresetsPanel() {
    const quick = getQuickColors();
    const presets = getColorPresets();
    const activeHex = normalizeHexColor(quick[activeColorSlot], '#1F2937');
    renderColorPresetsOverlay({
      panelEl: inlinePanel,
      title: '文字のカラー',
      activeHex,
      presets,
      onSelect: async (norm) => {
        const nextQuick = [...getQuickColors()];
        nextQuick[activeColorSlot] = norm;
        state.meta.settings.textQuickColors = nextQuick;
        state.meta = await saveMeta(state.meta);
        await applyTextStylePatch({ c: norm }, true);
        closeInlinePanel();
      },
      onOpenCustom: () => {
        activePanelMode = 'color-custom';
        renderColorCustomPanel();
      },
      onClose: closeInlinePanel
    });
  }

  // --- ステップ3：カスタムカラー（2Dグリッド・HEX・カラーホイール） ---
  function renderColorCustomPanel() {
    const quick = getQuickColors();
    const initialHex = normalizeHexColor(quick[activeColorSlot], '#1F2937');
    renderColorCustomOverlay({
      panelEl: inlinePanel,
      initialHex,
      onPickColor: async (nextHex) => {
        const nextQuick = [...getQuickColors()];
        nextQuick[activeColorSlot] = nextHex;
        state.meta.settings.textQuickColors = nextQuick;
        state.meta = await saveMeta(state.meta);
        await applyTextStylePatch({ c: nextHex }, true);
      },
      onAddPreset: async (hex) => {
        const nextPresets = [...getColorPresets()];
        if (!nextPresets.includes(hex)) {
          nextPresets.push(hex);
          state.meta.settings.textColorPresets = nextPresets;
          state.meta = await saveMeta(state.meta);
          showToast('プリセットに追加しました');
        } else {
          showToast('すでにプリセットに登録されています');
        }
        activePanelMode = 'color-presets';
        renderColorPresetsPanel();
      },
      onDeleteColor: async (hex) => {
        const currentPresets = [...getColorPresets()];
        const idx = currentPresets.indexOf(hex);
        if (idx >= 0 && currentPresets.length > 1) {
          currentPresets.splice(idx, 1);
          state.meta.settings.textColorPresets = currentPresets;
          showToast('プリセットから削除しました');
        }
        const fallbackHex = DEFAULT_TEXT_QUICK_COLORS[activeColorSlot] || '#1F2937';
        const nextQuick = [...getQuickColors()];
        nextQuick[activeColorSlot] = fallbackHex;
        state.meta.settings.textQuickColors = nextQuick;
        state.meta = await saveMeta(state.meta);
        await applyTextStylePatch({ c: fallbackHex }, true);
        activePanelMode = 'color-presets';
        renderColorPresetsPanel();
      },
      onBack: () => {
        activePanelMode = 'color-presets';
        renderColorPresetsPanel();
      },
      onDone: closeInlinePanel
    });
  }

  function openInlinePanel(mode) {
    captureTextareaSelection();
    textEdit.blur();
    activePanelMode = mode;
    inlinePanel._draftLabel = undefined;
    if (mode === 'url') {
      renderUrlInsertPanel();
    } else if (mode === 'note') {
      pickerFilterTypes = [];
      pickerScope = 'current';
      pickerSelectedAnnId = null;
      pickerSelectedUrlHash = null;
      otherPageCandidates = null;
      otherPageLoading = false;
      renderNoteLinkPickerPanel();
    } else if (mode === 'color-presets') {
      renderColorPresetsPanel();
    } else if (mode === 'color-custom') {
      renderColorCustomPanel();
    }
    const ann = getOpenAnnotation(state);
    if (ann && ann.note) renderTextToolbar(ann);
  }

  function stopTextEditForDeletion() {
    clearTimeout(textSaveTimer);
    textSaveTimer = null;
    closeInlinePanel();
    if (state.isTextEditing) {
      textEdit.blur();
      state.isTextEditing = false;
    }
  }

  function setDeleteBarOpen(open) {
    isDeleteBarOpen = Boolean(open);
    if (isDeleteBarOpen) {
      cardMenu.classList.remove('open');
    }
    deleteHeaderBtn.classList.toggle('active', isDeleteBarOpen);
    deleteBar.classList.toggle('open', isDeleteBarOpen);
  }

  function hideCardImmediate() {
    closeInlinePanel();
    hwController.closeColorPanel();
    isDeleteBarOpen = false;
    deleteHeaderBtn.classList.remove('active');
    deleteBar.classList.remove('open');
    state.openAnnId = null;
    state.overlapIds = [];
    cardMenu.classList.remove('open');
    card.classList.remove('open');
  }

  function applyPaperStyle(ann) {
    const paper = getPaperColor(state, ann.note.paperColorId);
    const tpl = ann.note.template || 'grid';
    card.style.backgroundColor = paper.bgHex;
    paperBody.style.backgroundColor = paper.bgHex;
    const line = paper.lineHex;

    if (ann.targetType === 'range' && ann.colorId) {
      const hlCol = getHighlightColor(state, ann.colorId);
      card.classList.remove('no-hl-band');
      card.style.borderTopColor = hlCol.hex;
    } else {
      card.classList.add('no-hl-band');
      card.style.borderTopColor = '';
    }

    if (tpl === 'plain') {
      paperBody.style.backgroundImage = 'none';
      paperBody.style.backgroundSize = 'auto';
    } else if (tpl === 'grid') {
      paperBody.style.backgroundImage =
        'linear-gradient(to right, ' +
        line +
        ' 1px, transparent 1px), ' +
        'linear-gradient(to bottom, ' +
        line +
        ' 1px, transparent 1px)';
      paperBody.style.backgroundSize = '24px 24px';
    } else if (tpl === 'dot') {
      paperBody.style.backgroundImage = 'radial-gradient(' + line + ' 1.4px, transparent 1.4px)';
      paperBody.style.backgroundSize = '20px 20px';
    } else if (tpl === 'ruled') {
      paperBody.style.backgroundImage =
        'linear-gradient(to bottom, transparent 27px, ' + line + ' 28px)';
      paperBody.style.backgroundSize = '100% 28px';
    }
  }

  function appendLinksAndPlainText(parentEl, textChunk) {
    const tokenRegex = /(\[\[note:([^|\]]+)\|([^\]]+)\]\]|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g;
    let lastIndex = 0;
    let match = tokenRegex.exec(textChunk);

    while (match !== null) {
      if (match.index > lastIndex) {
        parentEl.appendChild(document.createTextNode(textChunk.slice(lastIndex, match.index)));
      }
      if (match[2] && match[3]) {
        const parsed = parseNoteLinkTarget(match[2]);
        const label = match[3];
        const isCrossPage = Boolean(parsed.urlHash && parsed.urlHash !== state.currentUrlHash);
        const crossExists =
          isCrossPage &&
          Boolean(state.meta && state.meta.pages && state.meta.pages[parsed.urlHash]);
        const localExists =
          !isCrossPage &&
          Boolean(state.pageData && state.pageData.annotations.some((a) => a.id === parsed.annId));

        const a = document.createElement('a');
        a.className =
          'gn-int-link' + ((isCrossPage ? !crossExists : !localExists) ? ' broken' : '');
        a.textContent = (isCrossPage ? '⇄ ' : '↗ ') + label;
        a.addEventListener('click', (e) => {
          e.preventDefault();
          if (isCrossPage) {
            if (onCrossPageJump) {
              onCrossPageJump(parsed.urlHash, parsed.annId);
            }
            return;
          }
          if (!state.pageData.annotations.some((item) => item.id === parsed.annId)) {
            showToast('リンク先のメモは削除されています');
            return;
          }
          onJumpToAnnotation(parsed.annId);
        });
        parentEl.appendChild(a);
      } else if (match[4] && match[5]) {
        const a = document.createElement('a');
        a.className = 'gn-ext-link';
        a.textContent = match[4];
        a.href = match[5];
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        parentEl.appendChild(a);
      }
      lastIndex = tokenRegex.lastIndex;
      match = tokenRegex.exec(textChunk);
    }

    if (lastIndex < textChunk.length) {
      parentEl.appendChild(document.createTextNode(textChunk.slice(lastIndex)));
    }
  }

  // 安全なDOM生成による閲覧レンダリング（innerHTML不使用・インライン装飾＆リンク対応）
  function renderSafeMarkdownText(ann) {
    const bodyText = (ann && ann.note && ann.note.text && ann.note.text.body) || '';
    const baseStyle = getNoteTextStyle(ann);
    textView.style.fontSize = getTextSizePx(baseStyle.fontSize) + 'px';
    textView.style.fontFamily = getTextFontCss(baseStyle.fontFamily);
    textView.style.color = baseStyle.color;
    textView.textContent = '';

    if (!bodyText || bodyText.trim().length === 0) {
      const ph = document.createElement('span');
      ph.className = 'gn-placeholder';
      ph.textContent = '右下の「編集」ボタンからメモやリンクを入力できます';
      textView.appendChild(ph);
      return;
    }

    const styleRegex = /\{style:([a-zA-Z0-9#,=_-]+)\|([^{}]+)\}/g;
    let lastIndex = 0;
    let match = styleRegex.exec(bodyText);

    while (match !== null) {
      if (match.index > lastIndex) {
        appendLinksAndPlainText(textView, bodyText.slice(lastIndex, match.index));
      }
      const attrs = parseInlineStyleAttrs(match[1]);
      const span = document.createElement('span');
      if (attrs.c) span.style.color = attrs.c;
      if (attrs.s) span.style.fontSize = getTextSizePx(attrs.s) + 'px';
      if (attrs.f) span.style.fontFamily = getTextFontCss(attrs.f);
      appendLinksAndPlainText(span, match[2]);
      textView.appendChild(span);

      lastIndex = styleRegex.lastIndex;
      match = styleRegex.exec(bodyText);
    }

    if (lastIndex < bodyText.length) {
      appendLinksAndPlainText(textView, bodyText.slice(lastIndex));
    }
  }

  // ヘッダー直下のインライン削除確認バー描画
  function renderDeleteBar(ann) {
    deleteBar.textContent = '';
    const isRangeWithMarker = ann.targetType === 'range' && Boolean(ann.colorId);

    if (isRangeWithMarker) {
      const delNoteOnlyBtn = document.createElement('button');
      delNoteOnlyBtn.className = 'gn-del-bar-btn warn';
      delNoteOnlyBtn.textContent = '付箋だけ削除（マーカー残す）';
      delNoteOnlyBtn.addEventListener('click', async () => {
        stopTextEditForDeletion();
        ann.note = null;
        ann.updatedAt = new Date().toISOString();
        await onSave();
        onHighlightsDirty();
        onBottomBarDirty();
        if (state.isListOpen) onListDirty();
        hideCardImmediate();
        showToast('付箋だけを削除しました（マーカーは保持）');
      });
      deleteBar.appendChild(delNoteOnlyBtn);

      const delAllBtn = document.createElement('button');
      delAllBtn.className = 'gn-del-bar-btn danger';
      delAllBtn.textContent = 'マーカーごと削除';
      delAllBtn.addEventListener('click', async () => {
        stopTextEditForDeletion();
        const targetId = ann.id;
        state.pageData.annotations = state.pageData.annotations.filter((a) => a.id !== targetId);
        await onSave();
        state.overlapIds = state.overlapIds.filter((id) => id !== targetId);
        onHighlightsDirty();
        onBottomBarDirty();
        if (state.isListOpen) onListDirty();

        const nextStickyId = state.overlapIds.find((id) => {
          const found = state.pageData.annotations.find((a) => a.id === id);
          return found && found.note;
        });
        if (nextStickyId) {
          openCardForAnnotation(nextStickyId, state.overlapIds);
          showToast('選択レイヤーを削除しました（下の層は保持）');
        } else {
          hideCardImmediate();
          showToast('マーカーごと削除しました');
        }
      });
      deleteBar.appendChild(delAllBtn);
    } else {
      const delBlockBtn = document.createElement('button');
      delBlockBtn.className = 'gn-del-bar-btn danger';
      delBlockBtn.textContent = '付箋を削除';
      delBlockBtn.addEventListener('click', async () => {
        stopTextEditForDeletion();
        const targetId = ann.id;
        state.pageData.annotations = state.pageData.annotations.filter((a) => a.id !== targetId);
        await onSave();
        onHighlightsDirty();
        onBottomBarDirty();
        if (state.isListOpen) onListDirty();
        hideCardImmediate();
        showToast('付箋を削除しました');
      });
      deleteBar.appendChild(delBlockBtn);
    }

    const cancelBtn = document.createElement('button');
    cancelBtn.className = 'gn-del-bar-btn';
    cancelBtn.textContent = 'キャンセル';
    cancelBtn.addEventListener('click', () => {
      setDeleteBarOpen(false);
    });
    deleteBar.appendChild(cancelBtn);

    deleteHeaderBtn.classList.toggle('active', isDeleteBarOpen);
    deleteBar.classList.toggle('open', isDeleteBarOpen);
  }

  function renderCardMenu(ann) {
    cardMenu.textContent = '';

    if (ann.targetType === 'range' && ann.colorId) {
      const rowHl = document.createElement('div');
      rowHl.className = 'gn-menu-row';
      const lbl = document.createElement('span');
      lbl.className = 'gn-menu-label';
      lbl.textContent = '本文色';
      rowHl.appendChild(lbl);
      for (const col of state.meta.highlightPalette) {
        const b = document.createElement('button');
        b.className = 'gn-menu-color-dot' + (ann.colorId === col.id ? ' active' : '');
        b.style.backgroundColor = col.hex;
        b.title = col.label;
        b.setAttribute('aria-label', '本文色：' + col.label);
        b.addEventListener('click', async () => {
          ann.colorId = col.id;
          ann.updatedAt = new Date().toISOString();
          await onSave();
          onHighlightsDirty();
          renderCard();
        });
        rowHl.appendChild(b);
      }
      cardMenu.appendChild(rowHl);

      const divider = document.createElement('div');
      divider.className = 'gn-menu-divider';
      cardMenu.appendChild(divider);
    }

    const rowPaper = document.createElement('div');
    rowPaper.className = 'gn-menu-row gn-menu-row-paper';
    const lblP = document.createElement('span');
    lblP.className = 'gn-menu-label';
    lblP.textContent = '紙色';
    rowPaper.appendChild(lblP);

    const paperGrid = document.createElement('div');
    paperGrid.className = 'gn-menu-paper-grid';
    for (const p of state.meta.paperPalette) {
      const b = document.createElement('button');
      b.className = 'gn-chip-btn' + (ann.note.paperColorId === p.id ? ' active' : '');
      b.style.backgroundColor = p.bgHex;
      b.textContent = p.label;
      b.title = p.label;
      b.addEventListener('click', async () => {
        ann.note.paperColorId = p.id;
        ann.updatedAt = new Date().toISOString();
        await onSave();
        applyPaperStyle(ann);
        onBadgesDirty();
        renderCardMenu(ann);
      });
      paperGrid.appendChild(b);
    }
    rowPaper.appendChild(paperGrid);
    cardMenu.appendChild(rowPaper);

    const rowTpl = document.createElement('div');
    rowTpl.className = 'gn-menu-row';
    const lblT = document.createElement('span');
    lblT.className = 'gn-menu-label';
    lblT.textContent = '罫線';
    rowTpl.appendChild(lblT);
    for (const t of PAPER_TEMPLATES) {
      const b = document.createElement('button');
      b.className = 'gn-chip-btn' + (ann.note.template === t.id ? ' active' : '');
      b.textContent = t.label;
      b.addEventListener('click', async () => {
        ann.note.template = t.id;
        ann.updatedAt = new Date().toISOString();
        await onSave();
        applyPaperStyle(ann);
        renderCardMenu(ann);
      });
      rowTpl.appendChild(b);
    }
    cardMenu.appendChild(rowTpl);


  }

  function renderCard() {
    const ann = getOpenAnnotation(state);
    if (!ann || !ann.note) {
      card.classList.remove('open');
      return;
    }
    card.classList.add('open');
    if (typeof state.cardWidth === 'number') {
      const maxW = Math.max(280, Math.min(680, window.innerWidth - 16));
      card.style.width = Math.max(280, Math.min(maxW, state.cardWidth)) + 'px';
    }
    applyPaperStyle(ann);

    overlapBox.textContent = '';
    const stickyOverlaps = state.overlapIds.filter((oid) => {
      const oAnn = state.pageData.annotations.find((a) => a.id === oid);
      return oAnn && oAnn.note && oAnn.colorId;
    });
    if (stickyOverlaps.length > 1) {
      for (const oid of stickyOverlaps) {
        const oAnn = state.pageData.annotations.find((a) => a.id === oid);
        if (!oAnn) continue;
        const col = getHighlightColor(state, oAnn.colorId);
        const chip = document.createElement('button');
        chip.className = 'gn-overlap-chip' + (oid === ann.id ? ' active' : '');
        chip.style.backgroundColor = col.hex;
        chip.title = col.label;
        chip.addEventListener('click', async () => {
          await commitTextEditIfNeeded();
          openCardForAnnotation(oid, state.overlapIds);
        });
        overlapBox.appendChild(chip);
      }
    }

    const hasText = noteHasText(ann.note);
    const hasHw = noteHasHandwriting(ann.note);
    segTextBtn.classList.toggle('active', state.activeTab === 'text');
    segHwBtn.classList.toggle('active', state.activeTab === 'handwriting');
    segTextDot.classList.toggle('show', state.activeTab === 'handwriting' && hasText);
    segHwDot.classList.toggle('show', state.activeTab === 'text' && hasHw);

    textPane.classList.toggle('active', state.activeTab === 'text');
    hwPane.classList.toggle('active', state.activeTab === 'handwriting');

    // テキスト面
    textToolbar.classList.toggle('open', state.isTextEditing);
    textEdit.classList.toggle('open', state.isTextEditing);
    textView.style.display = state.isTextEditing ? 'none' : 'block';
    editFab.style.display = 'block';
    editFab.textContent = state.isTextEditing ? '完了' : '編集';
    editFab.classList.toggle('done', state.isTextEditing);

    if (state.isTextEditing) {
      textEdit.value = ann.note.text.body || '';
      applyTextareaBaseStyle(ann);
      renderTextToolbar(ann);
    } else {
      closeInlinePanel();
      renderSafeMarkdownText(ann);
    }

    // 手書き面
    hwController.renderHwToolbar();
    hwController.renderHwStrokes(ann);
    renderDeleteBar(ann);
    renderCardMenu(ann);
  }

  async function commitTextEditIfNeeded() {
    clearTimeout(textSaveTimer);
    textSaveTimer = null;
    closeInlinePanel();
    if (!state.isTextEditing) return;
    const ann = getOpenAnnotation(state);
    textEdit.blur();
    state.isTextEditing = false;
    if (ann && ann.note) {
      ann.note.text.body = textEdit.value;
      ann.note.hasContent = noteHasContent(ann.note);
      ann.updatedAt = new Date().toISOString();
      await onSave();
      onBadgesDirty();
      if (state.isListOpen) onListDirty();
    }
  }

  function openCardForAnnotation(annId, overlapIds, forcedTab) {
    const ann = state.pageData.annotations.find((a) => a.id === annId);
    if (!ann) return;
    if (!ann.note) {
      ann.note = createEmptyNote(state.meta, forcedTab || 'text');
    }

    state.openAnnId = annId;
    state.overlapIds = Array.isArray(overlapIds) && overlapIds.length > 0 ? overlapIds : [annId];
    state.isTextEditing = false;
    state.hwUndoStack = [];
    state.hwRedoStack = [];
    closeInlinePanel();
    hwController.closeColorPanel();
    setDeleteBarOpen(false);
    cardMenu.classList.remove('open');
    syncActiveColorSlotToNote(ann);

    if (forcedTab) {
      state.activeTab = forcedTab;
    } else {
      const hasText = noteHasText(ann.note);
      const hasHw = noteHasHandwriting(ann.note);
      if (!hasText && hasHw) {
        state.activeTab = 'handwriting';
      } else {
        state.activeTab = ann.note.lastActiveSide || 'text';
      }
    }

    if (state.cardPos.x === null || state.cardPos.y === null) {
      const isNarrow = window.innerWidth < 768;
      const cardW = isNarrow ? Math.min(340, window.innerWidth - 16) : 340;
      const initX = isNarrow
        ? Math.round((window.innerWidth - cardW) / 2)
        : window.innerWidth - cardW - 20;
      const initY = isNarrow ? Math.max(24, Math.round((window.innerHeight - cardW - 40) / 2)) : 72;
      state.cardPos = { x: initX, y: initY };
    }
    card.style.left = state.cardPos.x + 'px';
    card.style.top = state.cardPos.y + 'px';
    renderCard();
  }

  async function closeCard() {
    const closingAnn = getOpenAnnotation(state);
    await commitTextEditIfNeeded();

    if (closingAnn && closingAnn.targetType === 'block' && !noteHasContent(closingAnn.note)) {
      state.pageData.annotations = state.pageData.annotations.filter((a) => a.id !== closingAnn.id);
      await onSave();
      onHighlightsDirty();
      onBottomBarDirty();
      if (state.isListOpen) onListDirty();
      showToast('空の箇所指定付箋を破棄しました');
    }

    hideCardImmediate();
  }

  segTextBtn.addEventListener('click', async () => {
    if (state.activeTab === 'text') return;
    hwController.closeColorPanel();
    const ann = getOpenAnnotation(state);
    state.activeTab = 'text';
    if (ann && ann.note) {
      ann.note.lastActiveSide = 'text';
      await onSave();
    }
    renderCard();
  });

  segHwBtn.addEventListener('click', async () => {
    if (state.activeTab === 'handwriting') return;
    await commitTextEditIfNeeded();
    const ann = getOpenAnnotation(state);
    state.activeTab = 'handwriting';
    if (ann && ann.note) {
      ann.note.lastActiveSide = 'handwriting';
      await onSave();
    }
    renderCard();
  });

  deleteHeaderBtn.addEventListener('click', () => {
    setDeleteBarOpen(!isDeleteBarOpen);
  });

  menuBtn.addEventListener('click', () => {
    const nextOpen = !cardMenu.classList.contains('open');
    if (nextOpen) setDeleteBarOpen(false);
    cardMenu.classList.toggle('open', nextOpen);
  });

  closeCardBtn.addEventListener('click', () => closeCard());

  editFab.addEventListener('click', async () => {
    if (state.isTextEditing) {
      await commitTextEditIfNeeded();
      renderCard();
    } else {
      state.isTextEditing = true;
      renderCard();
      textEdit.focus();
    }
  });

  fontToggleBtn.addEventListener('pointerdown', (e) => e.preventDefault());
  fontToggleBtn.addEventListener('click', () => {
    const ann = getOpenAnnotation(state);
    if (!ann || !ann.note) return;
    const curFont = getNoteTextStyle(ann).fontFamily;
    const idx = TEXT_FONTS.findIndex((f) => f.id === curFont);
    const nextFont = TEXT_FONTS[(idx + 1) % TEXT_FONTS.length];
    applyTextStylePatch({ f: nextFont.id });
  });

  linkToggleBtn.addEventListener('pointerdown', (e) => e.preventDefault());
  linkToggleBtn.addEventListener('click', () => {
    if (activePanelMode === 'url' || activePanelMode === 'note') {
      closeInlinePanel();
    } else {
      openInlinePanel('url');
    }
  });

  async function finishTextEditing() {
    if (!state.isTextEditing) return;
    clearTimeout(textSaveTimer);
    const ann = getOpenAnnotation(state);
    if (ann && ann.note) {
      ann.note.text.body = textEdit.value;
      ann.note.hasContent = noteHasContent(ann.note);
      ann.updatedAt = new Date().toISOString();
      await onSave();
      onBadgesDirty();
      if (state.isListOpen) onListDirty();
    }
    state.isTextEditing = false;
    closeInlinePanel();
    renderCard();
  }

  textEdit.addEventListener('keydown', (e) => {
    if (e.isComposing) return;
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      finishTextEditing();
    }
  });

  textEdit.addEventListener('input', () => {
    clearTimeout(textSaveTimer);
    textSaveTimer = setTimeout(async () => {
      const ann = getOpenAnnotation(state);
      if (!ann || !ann.note) return;
      ann.note.text.body = textEdit.value;
      ann.note.hasContent = noteHasContent(ann.note);
      ann.updatedAt = new Date().toISOString();
      await onSave();
      onBadgesDirty();
    }, 500);
  });

  return {
    openCardForAnnotation,
    closeCard,
    renderCard,
    finishTextEditing,
    hwUndo: () => hwController.hwUndo(),
    hwRedo: () => hwController.hwRedo()
  };
}

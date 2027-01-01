import { PAPER_TEMPLATES, SVG_NS } from './constants.js';
import { createHandwritingController } from './handwriting.js';
import { getHighlightColor, getOpenAnnotation, getPaperColor } from './state.js';
import { loadPageDataByHash } from './storage.js';
import { createEmptyNote, normalizeInputUrl, noteHasContent, noteHasHandwriting, noteHasText } from './utils.js';

const LINK_PICKER_FILTERS = [
  { id: 'all', label: 'すべて' },
  { id: 'marker', label: 'マーカー' },
  { id: 'sticky', label: '付箋' },
  { id: 'handwriting', label: '手書き' }
];

// [[note:annId|表示名]] および将来の [[note:urlHash/annId|表示名]] を分解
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
// 正方形フローティング付箋カード（回転なし即時切替・パターンB）
// ヘッダー右側：[ 削除 ] [ ⋯ ] [ × ] ＋ ヘッダー直下インライン削除確認バー
// テキスト面：「URL挿入」「メモリンク」インラインパネル（window.prompt廃止）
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
  let activePanelMode = null; // null | 'url' | 'note'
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

  // ヘッダー右側：[ 削除 ] [ ⋯ ] [ × ] の順（誤タップ防止）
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

  // 設定ドロップダウン（「拡大」「固定」トグルを内包）
  const cardMenu = document.createElement('div');
  cardMenu.className = 'gn-card-menu';
  card.appendChild(cardMenu);

  // 正方形の紙面エリア
  const paperBody = document.createElement('div');
  paperBody.className = 'gn-paper-body';
  card.appendChild(paperBody);

  // --- テキスト面（パターンB） ---
  const textPane = document.createElement('div');
  textPane.className = 'gn-pane gn-pane-overlay gn-text-pane';
  paperBody.appendChild(textPane);

  const textToolbar = document.createElement('div');
  textToolbar.className = 'gn-text-toolbar';
  textPane.appendChild(textToolbar);

  const insertUrlBtn = document.createElement('button');
  insertUrlBtn.className = 'gn-chip-btn';
  insertUrlBtn.textContent = 'URL挿入';
  textToolbar.appendChild(insertUrlBtn);

  const insertNoteBtn = document.createElement('button');
  insertNoteBtn.className = 'gn-chip-btn';
  insertNoteBtn.textContent = 'メモリンク';
  textToolbar.appendChild(insertNoteBtn);

  const doneEditBtn = document.createElement('button');
  doneEditBtn.className = 'gn-chip-btn active';
  doneEditBtn.style.marginLeft = 'auto';
  doneEditBtn.textContent = '完了';
  textToolbar.appendChild(doneEditBtn);

  const textView = document.createElement('div');
  textView.className = 'gn-text-view';
  textPane.appendChild(textView);

  const textEdit = document.createElement('textarea');
  textEdit.className = 'gn-text-edit';
  textEdit.placeholder = 'メモを入力（[表示名](https://...) や メモリンクに対応）';
  textPane.appendChild(textEdit);

  const editFab = document.createElement('button');
  editFab.className = 'gn-edit-fab';
  editFab.textContent = '編集';
  textPane.appendChild(editFab);

  // テキスト面内インラインパネル（URL挿入 / メモリンク）
  const inlinePanel = document.createElement('div');
  inlinePanel.className = 'gn-inline-panel';
  textPane.appendChild(inlinePanel);

  // --- 手書き面（500x500 SVGパッド） ---
  const hwPane = document.createElement('div');
  hwPane.className = 'gn-pane';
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

  const hwController = createHandwritingController({
    state,
    hwSvg,
    hwToolbar,
    onSave,
    onBadgesDirty,
    onListDirty,
    showToast
  });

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

  function renderUrlInsertPanel() {
    inlinePanel.textContent = '';

    const head = document.createElement('div');
    head.className = 'gn-panel-head';
    const title = document.createElement('span');
    title.textContent = 'URLリンクを挿入';
    head.appendChild(title);
    const closeBtn = document.createElement('button');
    closeBtn.className = 'gn-icon-btn';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', closeInlinePanel);
    head.appendChild(closeBtn);
    inlinePanel.appendChild(head);

    const body = document.createElement('div');
    body.className = 'gn-panel-body';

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
    cancelBtn.className = 'gn-chip-btn';
    cancelBtn.textContent = 'キャンセル';
    cancelBtn.addEventListener('click', closeInlinePanel);
    actions.appendChild(cancelBtn);

    const okBtn = document.createElement('button');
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
    title.textContent = 'メモリンクを挿入';
    head.appendChild(title);
    const closeBtn = document.createElement('button');
    closeBtn.className = 'gn-icon-btn';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', closeInlinePanel);
    head.appendChild(closeBtn);
    inlinePanel.appendChild(head);

    const body = document.createElement('div');
    body.className = 'gn-panel-body';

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

    // 一覧モーダルと同じ4択フィルタ（OR複数選択対応）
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

    // 表示名入力欄（選択中文字列があれば初期値に自動入力）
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

    // 候補リスト（自分自身は除外）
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
          notePreview.textContent = ann.note.text.body;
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
    cancelBtn.className = 'gn-chip-btn';
    cancelBtn.textContent = 'キャンセル';
    cancelBtn.addEventListener('click', closeInlinePanel);
    actions.appendChild(cancelBtn);

    const insertBtn = document.createElement('button');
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
    }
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

    // マーカー付き付箋は上端5pxカラー帯を連動表示、色なし箇所指定付箋は標準枠線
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

  // 安全なDOM生成によるパターンB閲覧レンダリング（innerHTML不使用・リンク切れ・横断互換対応）
  function renderSafeMarkdownText(bodyText) {
    textView.textContent = '';
    if (!bodyText || bodyText.trim().length === 0) {
      const ph = document.createElement('span');
      ph.className = 'gn-placeholder';
      ph.textContent = '右下の「編集」ボタンからメモやリンクを入力できます';
      textView.appendChild(ph);
      return;
    }

    const tokenRegex = /(\[\[note:([^|\]]+)\|([^\]]+)\]\]|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g;
    let lastIndex = 0;
    let match = tokenRegex.exec(bodyText);

    while (match !== null) {
      if (match.index > lastIndex) {
        textView.appendChild(document.createTextNode(bodyText.slice(lastIndex, match.index)));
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
        textView.appendChild(a);
      } else if (match[4] && match[5]) {
        const a = document.createElement('a');
        a.className = 'gn-ext-link';
        a.textContent = match[4];
        a.href = match[5];
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        textView.appendChild(a);
      }
      lastIndex = tokenRegex.lastIndex;
      match = tokenRegex.exec(bodyText);
    }

    if (lastIndex < bodyText.length) {
      textView.appendChild(document.createTextNode(bodyText.slice(lastIndex)));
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

    // マーカーに紐づく付箋（range かつ colorId あり）のみ「本文色」行と区切り線を表示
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

    // 紙色（4色を1行に綺麗に収めるグリッドレイアウト）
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

    // 罫線テンプレート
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

    // 表示オプション（ヘッダーから移動した「拡大」「固定」トグル）
    const viewDivider = document.createElement('div');
    viewDivider.className = 'gn-menu-divider';
    cardMenu.appendChild(viewDivider);

    const rowView = document.createElement('div');
    rowView.className = 'gn-menu-row';
    const lblV = document.createElement('span');
    lblV.className = 'gn-menu-label';
    lblV.textContent = '表示';
    rowView.appendChild(lblV);

    const expandToggleBtn = document.createElement('button');
    expandToggleBtn.className = 'gn-chip-btn' + (state.isCardExpanded ? ' active' : '');
    expandToggleBtn.textContent = state.isCardExpanded ? '標準サイズに戻す' : 'カードを拡大';
    expandToggleBtn.addEventListener('click', () => {
      state.isCardExpanded = !state.isCardExpanded;
      renderCard();
    });
    rowView.appendChild(expandToggleBtn);

    const pinToggleBtn = document.createElement('button');
    pinToggleBtn.className = 'gn-chip-btn' + (state.isCardPinned ? ' active' : '');
    pinToggleBtn.textContent = state.isCardPinned ? '固定中（解除）' : '画面に固定';
    pinToggleBtn.addEventListener('click', () => {
      state.isCardPinned = !state.isCardPinned;
      renderCard();
      showToast(state.isCardPinned ? '付箋を画面に固定' : '固定を解除');
    });
    rowView.appendChild(pinToggleBtn);

    cardMenu.appendChild(rowView);
  }

  function renderCard() {
    const ann = getOpenAnnotation(state);
    if (!ann || !ann.note) {
      card.classList.remove('open');
      return;
    }
    card.classList.add('open');
    card.classList.toggle('expanded', state.isCardExpanded);
    applyPaperStyle(ann);

    // 重なり切替チップ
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

    // タブ状態＆反対側の中身ドット
    const hasText = noteHasText(ann.note);
    const hasHw = noteHasHandwriting(ann.note);
    segTextBtn.classList.toggle('active', state.activeTab === 'text');
    segHwBtn.classList.toggle('active', state.activeTab === 'handwriting');
    segTextDot.classList.toggle('show', state.activeTab === 'handwriting' && hasText);
    segHwDot.classList.toggle('show', state.activeTab === 'text' && hasHw);

    textPane.classList.toggle('active', state.activeTab === 'text');
    hwPane.classList.toggle('active', state.activeTab === 'handwriting');

    // テキスト面（パターンB）
    textToolbar.classList.toggle('open', state.isTextEditing);
    textEdit.classList.toggle('open', state.isTextEditing);
    textView.style.display = state.isTextEditing ? 'none' : 'block';
    editFab.style.display = state.isTextEditing ? 'none' : 'block';
    if (state.isTextEditing) {
      textEdit.value = ann.note.text.body || '';
    } else {
      closeInlinePanel();
      renderSafeMarkdownText(ann.note.text.body || '');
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
    setDeleteBarOpen(false);
    cardMenu.classList.remove('open');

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

    // 初回位置決め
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

    // 箇所指定付箋（block）が空のまま閉じられた場合は自動破棄し、空バッジを残さない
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

  // タブ切替（回転なし即時切替 ＋ キーボード解除＆保存確定）
  segTextBtn.addEventListener('click', async () => {
    if (state.activeTab === 'text') return;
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

  // パターンB テキスト編集操作
  editFab.addEventListener('click', () => {
    state.isTextEditing = true;
    renderCard();
    textEdit.focus();
  });

  doneEditBtn.addEventListener('click', async () => {
    await commitTextEditIfNeeded();
    renderCard();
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

  // URL挿入・メモリンクはインラインパネルで処理（pointerdownで選択解除を防止）
  insertUrlBtn.addEventListener('pointerdown', (e) => e.preventDefault());
  insertUrlBtn.addEventListener('click', () => openInlinePanel('url'));

  insertNoteBtn.addEventListener('pointerdown', (e) => e.preventDefault());
  insertNoteBtn.addEventListener('click', () => openInlinePanel('note'));

  return {
    openCardForAnnotation,
    closeCard,
    renderCard
  };
}

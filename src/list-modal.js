import { getHighlightColor } from './state.js';
import { noteHasHandwriting, stripInlineStyleSyntax } from './utils.js';

const LIST_FILTERS = [
  { id: 'all', label: 'すべて' },
  { id: 'marker', label: 'マーカー' },
  { id: 'sticky', label: '付箋' },
  { id: 'handwriting', label: '手書き' }
];

export function normalizeSearchText(text) {
  return String(text || '').normalize('NFKC').toLowerCase();
}

export function splitSearchTerms(query) {
  return normalizeSearchText(query)
    .split(/[\s\u3000]+/)
    .filter(Boolean);
}

function matchesSingleListFilter(ann, filterId) {
  if (filterId === 'marker') return ann.targetType === 'range' && Boolean(ann.colorId);
  if (filterId === 'sticky') return Boolean(ann.note);
  if (filterId === 'handwriting') return noteHasHandwriting(ann.note);
  return true;
}

export function matchesListFilters(ann, filterIds) {
  if (!Array.isArray(filterIds) || filterIds.length === 0) return true;
  return filterIds.some((id) => matchesSingleListFilter(ann, id));
}

function toggleListFilter(currentIds, clickedId) {
  if (clickedId === 'all') return [];
  const next = new Set(Array.isArray(currentIds) ? currentIds : []);
  if (next.has(clickedId)) {
    next.delete(clickedId);
  } else {
    next.add(clickedId);
  }
  return Array.from(next);
}

export function matchesAnnotationSearch(ann, terms) {
  if (!terms || terms.length === 0) return true;
  const noteBody = stripInlineStyleSyntax((ann && ann.note && ann.note.text && ann.note.text.body) || '');
  const anchorExact = (ann && ann.anchor && (ann.anchor.exact || ann.anchor.headText)) || '';
  const headingText = (ann && ann.anchor && ann.anchor.headingText) || '';
  const haystack = normalizeSearchText(noteBody + ' ' + anchorExact + ' ' + headingText);
  return terms.every((term) => haystack.includes(term));
}

// =========================================================
// 記事側軽量一覧モーダル（キーワード検索 ＋ 排他4択フィルタ）
// =========================================================
export function createListModalController({
  state,
  shadow,
  buildInfo,
  onJumpToAnnotation,
  onDeleteAnnotation
}) {
  let confirmDeleteAnnId = null;
  const listModal = document.createElement('div');
  listModal.className = 'gn-list-modal';
  shadow.appendChild(listModal);

  // 入力フォーカス・IME変換を維持するため、骨格DOMは再利用して一覧・件数のみ差し替える
  const head = document.createElement('div');
  head.className = 'gn-list-head';

  const titleWrap = document.createElement('div');
  titleWrap.className = 'gn-list-head-title';

  const titleSpan = document.createElement('span');
  titleWrap.appendChild(titleSpan);

  const buildMeta = document.createElement('span');
  buildMeta.className = 'gn-build-meta';
  buildMeta.textContent = 'v' + buildInfo.version + ' · ' + buildInfo.buildTime;
  titleWrap.appendChild(buildMeta);

  head.appendChild(titleWrap);

  const headActions = document.createElement('div');
  headActions.className = 'gn-list-head-actions';

  const managerLink = document.createElement('a');
  managerLink.className = 'gn-manager-link';
  managerLink.href = 'https://itigopafhe.github.io/site-highlighter/manager.html';
  managerLink.target = '_blank';
  managerLink.rel = 'noopener noreferrer';
  managerLink.textContent = '管理サイトを開く';
  headActions.appendChild(managerLink);

  const closeBtn = document.createElement('button');
  closeBtn.className = 'gn-icon-btn';
  closeBtn.textContent = '×';
  closeBtn.setAttribute('aria-label', '閉じる');
  closeBtn.addEventListener('click', () => {
    state.isListOpen = false;
    listModal.classList.remove('open');
  });
  headActions.appendChild(closeBtn);

  head.appendChild(headActions);
  listModal.appendChild(head);

  const controls = document.createElement('div');
  controls.className = 'gn-list-controls';

  // キーワード検索欄（4択フィルタ直上・16px以上でiOS自動ズーム防止）
  const searchWrap = document.createElement('div');
  searchWrap.className = 'gn-list-search-wrap';

  const searchInput = document.createElement('input');
  searchInput.type = 'search';
  searchInput.className = 'gn-list-search-input';
  searchInput.placeholder = 'このページの注釈を検索';
  searchInput.setAttribute('aria-label', 'このページの注釈を検索');

  const clearSearchBtn = document.createElement('button');
  clearSearchBtn.type = 'button';
  clearSearchBtn.className = 'gn-list-search-clear';
  clearSearchBtn.textContent = '×';
  clearSearchBtn.setAttribute('aria-label', '検索語をクリア');

  searchInput.addEventListener('input', () => {
    state.listSearchQuery = searchInput.value;
    renderListResults();
  });
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      searchInput.blur();
    }
  });
  clearSearchBtn.addEventListener('click', () => {
    state.listSearchQuery = '';
    searchInput.value = '';
    renderListResults();
  });

  searchWrap.appendChild(searchInput);
  searchWrap.appendChild(clearSearchBtn);
  controls.appendChild(searchWrap);

  // 4択フィルタ（1行セグメント配置・OR複数選択対応）
  const filterSeg = document.createElement('div');
  filterSeg.className = 'gn-list-filter-seg';
  const filterBtns = new Map();

  for (const f of LIST_FILTERS) {
    const fb = document.createElement('button');
    fb.type = 'button';
    fb.className = 'gn-list-filter-btn';
    fb.textContent = f.label;
    fb.addEventListener('click', () => {
      state.listFilterTypes = toggleListFilter(state.listFilterTypes, f.id);
      renderListResults();
    });
    filterSeg.appendChild(fb);
    filterBtns.set(f.id, fb);
  }
  controls.appendChild(filterSeg);
  listModal.appendChild(controls);

  const itemsWrap = document.createElement('div');
  itemsWrap.className = 'gn-list-items';
  listModal.appendChild(itemsWrap);

  function renderListResults() {
    if (!state.pageData) return;

    const query = state.listSearchQuery || '';
    const terms = splitSearchTerms(query);
    const hasQuery = terms.length > 0;

    if (searchInput.value !== query) {
      searchInput.value = query;
    }
    clearSearchBtn.classList.toggle('show', query.length > 0);
    buildMeta.textContent = 'v' + buildInfo.version + ' · ' + buildInfo.buildTime;

    const selectedFilters = Array.isArray(state.listFilterTypes) ? state.listFilterTypes : [];
    for (const [id, btn] of filterBtns.entries()) {
      const isActive = id === 'all' ? selectedFilters.length === 0 : selectedFilters.includes(id);
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    }

    const totalCount = state.pageData.annotations.length;
    const filtered = state.pageData.annotations.filter((ann) => {
      if (!matchesListFilters(ann, selectedFilters)) return false;
      return matchesAnnotationSearch(ann, terms);
    });

    titleSpan.textContent = hasQuery
      ? 'このページの注釈 (' + filtered.length + ' / ' + totalCount + ')'
      : 'このページの注釈 (' + totalCount + ')';

    itemsWrap.textContent = '';

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.style.fontSize = '12px';
      empty.style.color = '#6b7280';
      empty.style.padding = '12px';
      if (totalCount === 0) {
        empty.textContent =
          '注釈はまだありません。下のツールバーの『マーカー』や『付箋』から追加できます。';
      } else if (hasQuery) {
        empty.textContent = '一致する注釈はありません';
      } else {
        empty.textContent = '選択中のフィルタに該当する注釈はありません。';
      }
      itemsWrap.appendChild(empty);
      return;
    }

    for (const ann of filtered) {
      const item = document.createElement('div');
      item.className = 'gn-list-item';
      item.setAttribute('role', 'button');
      item.tabIndex = 0;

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

        const markerPill = document.createElement('span');
        markerPill.className = 'gn-type-pill marker';
        markerPill.textContent = 'マーカー';
        metaRow.appendChild(markerPill);

        if (hasNote) {
          const stickyPill = document.createElement('span');
          stickyPill.className = 'gn-type-pill sticky';
          stickyPill.textContent = '付箋';
          metaRow.appendChild(stickyPill);
        }
      } else {
        const stickyOnlyPill = document.createElement('span');
        stickyOnlyPill.className = 'gn-type-pill block';
        stickyOnlyPill.textContent = '付箋のみ';
        metaRow.appendChild(stickyOnlyPill);
      }

      if (hasHw) {
        const hwPill = document.createElement('span');
        hwPill.className = 'gn-type-pill hw';
        hwPill.textContent = '手書き';
        metaRow.appendChild(hwPill);
      }

      if (state.unresolvedIds.has(ann.id)) {
        const warn = document.createElement('span');
        warn.className = 'gn-warn-pill';
        warn.textContent = '位置未検出';
        metaRow.appendChild(warn);
      }

      if (onDeleteAnnotation) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'gn-list-del-btn';
        delBtn.textContent = '削除';
        delBtn.setAttribute('aria-label', 'この注釈を削除');
        delBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          confirmDeleteAnnId = confirmDeleteAnnId === ann.id ? null : ann.id;
          renderListResults();
        });
        metaRow.appendChild(delBtn);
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
        const body = document.createElement('div');
        body.className = 'gn-list-item-body';
        body.textContent = stripInlineStyleSyntax(ann.note.text.body);
        item.appendChild(body);
      }

      if (confirmDeleteAnnId === ann.id && onDeleteAnnotation) {
        const confirmBar = document.createElement('div');
        confirmBar.className = 'gn-list-confirm-bar';
        confirmBar.addEventListener('click', (e) => e.stopPropagation());

        const msg = document.createElement('span');
        msg.textContent = '削除しますか？';
        confirmBar.appendChild(msg);

        const actions = document.createElement('div');
        actions.className = 'gn-list-confirm-actions';

        const yesBtn = document.createElement('button');
        yesBtn.type = 'button';
        yesBtn.className = 'gn-list-confirm-yes';
        yesBtn.textContent = '削除する';
        yesBtn.addEventListener('click', async (e) => {
          e.stopPropagation();
          confirmDeleteAnnId = null;
          await onDeleteAnnotation(ann.id);
        });

        const noBtn = document.createElement('button');
        noBtn.type = 'button';
        noBtn.className = 'gn-list-confirm-no';
        noBtn.textContent = 'キャンセル';
        noBtn.addEventListener('click', (e) => {
          e.stopPropagation();
          confirmDeleteAnnId = null;
          renderListResults();
        });

        actions.appendChild(yesBtn);
        actions.appendChild(noBtn);
        confirmBar.appendChild(actions);
        item.appendChild(confirmBar);
      }

      item.addEventListener('click', () => {
        onJumpToAnnotation(ann.id);
      });
      item.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onJumpToAnnotation(ann.id);
        }
      });
      itemsWrap.appendChild(item);
    }
  }

  function renderListModal() {
    renderListResults();
  }

  function toggleListModal() {
    state.isListOpen = !state.isListOpen;
    listModal.classList.toggle('open', state.isListOpen);
    if (state.isListOpen) renderListResults();
  }

  return {
    renderListModal,
    toggleListModal
  };
}

import { getHighlightColor } from './state.js';

// =========================================================
// 記事側軽量一覧モーダル（ヘッダーにバージョン・ビルド時刻を表示）
// =========================================================
export function createListModalController({
  state,
  shadow,
  buildInfo,
  onCreatePageSticky,
  onJumpToAnnotation
}) {
  const listModal = document.createElement('div');
  listModal.className = 'gn-list-modal';
  shadow.appendChild(listModal);

  function renderListModal() {
    if (!state.pageData) return;
    listModal.textContent = '';

    const head = document.createElement('div');
    head.className = 'gn-list-head';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'gn-list-head-title';

    const titleSpan = document.createElement('span');
    titleSpan.textContent = 'このページの注釈 (' + state.pageData.annotations.length + ')';
    titleWrap.appendChild(titleSpan);

    const buildMeta = document.createElement('span');
    buildMeta.className = 'gn-build-meta';
    buildMeta.textContent = 'v' + buildInfo.version + ' · ' + buildInfo.buildTime;
    titleWrap.appendChild(buildMeta);

    head.appendChild(titleWrap);

    const closeBtn = document.createElement('button');
    closeBtn.className = 'gn-icon-btn';
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', () => {
      state.isListOpen = false;
      listModal.classList.remove('open');
    });
    head.appendChild(closeBtn);
    listModal.appendChild(head);

    const controls = document.createElement('div');
    controls.className = 'gn-list-controls';

    const addTextPageBtn = document.createElement('button');
    addTextPageBtn.className = 'gn-chip-btn active';
    addTextPageBtn.textContent = '＋テキスト付箋';
    addTextPageBtn.addEventListener('click', () => onCreatePageSticky('text'));
    controls.appendChild(addTextPageBtn);

    const addHwPageBtn = document.createElement('button');
    addHwPageBtn.className = 'gn-chip-btn active';
    addHwPageBtn.textContent = '＋手書き付箋';
    addHwPageBtn.addEventListener('click', () => onCreatePageSticky('handwriting'));
    controls.appendChild(addHwPageBtn);

    const hwFilterBtn = document.createElement('button');
    hwFilterBtn.className = 'gn-chip-btn' + (state.listOnlyHw ? ' active' : '');
    hwFilterBtn.textContent = '手書きあり';
    hwFilterBtn.addEventListener('click', () => {
      state.listOnlyHw = !state.listOnlyHw;
      renderListModal();
    });
    controls.appendChild(hwFilterBtn);

    listModal.appendChild(controls);

    const itemsWrap = document.createElement('div');
    itemsWrap.className = 'gn-list-items';

    const filtered = state.pageData.annotations.filter((ann) => {
      if (state.listOnlyHw && ann.note.handwriting.strokes.length === 0) return false;
      return true;
    });

    if (filtered.length === 0) {
      const empty = document.createElement('div');
      empty.style.fontSize = '12px';
      empty.style.color = '#6b7280';
      empty.style.padding = '12px';
      empty.textContent =
        '注釈はまだありません。ペンで本文をなぞるか、上のボタンから独立付箋を追加できます。';
      itemsWrap.appendChild(empty);
    }

    for (const ann of filtered) {
      const item = document.createElement('button');
      item.className = 'gn-list-item';

      const metaRow = document.createElement('div');
      metaRow.className = 'gn-list-item-meta';

      const col = getHighlightColor(state, ann.colorId);
      const dot = document.createElement('span');
      dot.style.width = '10px';
      dot.style.height = '10px';
      dot.style.borderRadius = '50%';
      dot.style.backgroundColor = col.hex;
      dot.style.display = 'inline-block';
      metaRow.appendChild(dot);

      const typeLbl = document.createElement('span');
      typeLbl.textContent = ann.targetType === 'page' ? '独立付箋' : col.label;
      metaRow.appendChild(typeLbl);

      if (ann.note.handwriting.strokes.length > 0) {
        const hwLbl = document.createElement('span');
        hwLbl.textContent = '[手書きあり]';
        metaRow.appendChild(hwLbl);
      }

      if (state.unresolvedIds.has(ann.id)) {
        const warn = document.createElement('span');
        warn.className = 'gn-warn-pill';
        warn.textContent = '位置未検出';
        metaRow.appendChild(warn);
      }
      item.appendChild(metaRow);

      const quote = document.createElement('div');
      quote.className = 'gn-list-item-quote';
      quote.textContent = ann.anchor ? ann.anchor.exact : '（ページ全体への独立付箋）';
      item.appendChild(quote);

      if (ann.note.text.body) {
        const body = document.createElement('div');
        body.className = 'gn-list-item-body';
        body.textContent = ann.note.text.body;
        item.appendChild(body);
      }

      item.addEventListener('click', () => {
        onJumpToAnnotation(ann.id);
      });
      itemsWrap.appendChild(item);
    }

    listModal.appendChild(itemsWrap);
  }

  function toggleListModal() {
    state.isListOpen = !state.isListOpen;
    listModal.classList.toggle('open', state.isListOpen);
    if (state.isListOpen) renderListModal();
  }

  return {
    renderListModal,
    toggleListModal
  };
}

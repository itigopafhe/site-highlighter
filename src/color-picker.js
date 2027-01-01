import { SVG_NS } from './constants.js';
import { normalizeHexColor } from './utils.js';

const MATRIX_HUES = [null, 0, 22, 42, 60, 105, 145, 185, 212, 240, 275, 320];
const MATRIX_LIGHTS = [18, 30, 42, 52, 62, 74, 85];

function hslToHex(h, s, l) {
  const sn = s / 100;
  const ln = l / 100;
  const k = (n) => (n + h / 30) % 12;
  const a = sn * Math.min(ln, 1 - ln);
  const f = (n) => ln - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return (
    '#' +
    [f(0), f(8), f(4)]
      .map((x) => Math.round(x * 255).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

export function createChevronSvg(color, dir = 'right') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 10 10');
  svg.setAttribute('width', '10');
  svg.setAttribute('height', '10');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', color);
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');

  const p = document.createElementNS(SVG_NS, 'path');
  p.setAttribute('d', dir === 'left' ? 'M6.5 2 L3.5 5 L6.5 8' : 'M3.5 2 L6.5 5 L3.5 8');
  svg.appendChild(p);
  return svg;
}

// ステップ2：カラープリセット一覧パネル（テキスト・手書き共通）
export function renderColorPresetsOverlay({
  panelEl,
  title,
  activeHex,
  presets,
  onSelect,
  onOpenCustom,
  onClose
}) {
  panelEl.textContent = '';
  const normActive = normalizeHexColor(activeHex, '#1F2937');

  const head = document.createElement('div');
  head.className = 'gn-color-head';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'gn-color-nav-btn';
  closeBtn.textContent = '×';
  closeBtn.setAttribute('aria-label', '閉じる');
  closeBtn.addEventListener('click', onClose);

  const titleEl = document.createElement('span');
  titleEl.textContent = title || 'カラー';

  const spacer = document.createElement('div');
  spacer.style.width = '26px';
  head.append(closeBtn, titleEl, spacer);
  panelEl.appendChild(head);

  const body = document.createElement('div');
  body.className = 'gn-panel-body';

  const grid = document.createElement('div');
  grid.className = 'gn-preset-grid';

  presets.forEach((hex) => {
    const norm = normalizeHexColor(hex);
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.className = 'gn-preset-dot' + (norm === normActive ? ' active' : '');
    dot.style.backgroundColor = norm;
    dot.title = norm;
    dot.addEventListener('click', () => onSelect(norm));
    grid.appendChild(dot);
  });

  const addBtn = document.createElement('button');
  addBtn.type = 'button';
  addBtn.className = 'gn-preset-add';
  addBtn.textContent = '+';
  addBtn.title = 'カスタムカラーを作成';
  addBtn.addEventListener('click', onOpenCustom);
  grid.appendChild(addBtn);

  body.appendChild(grid);
  panelEl.appendChild(body);
  panelEl.classList.add('open');
}

// ステップ3：カスタムカラー（2Dグリッド・HEX・カラーホイール・追加/削除）
export function renderColorCustomOverlay({
  panelEl,
  initialHex,
  onPickColor,
  onAddPreset,
  onDeleteColor,
  onBack,
  onDone
}) {
  panelEl.textContent = '';
  let workingHex = normalizeHexColor(initialHex, '#1F2937');

  const head = document.createElement('div');
  head.className = 'gn-color-head';

  const backBtn = document.createElement('button');
  backBtn.type = 'button';
  backBtn.className = 'gn-color-nav-btn';
  backBtn.setAttribute('aria-label', 'プリセット一覧に戻る');
  backBtn.appendChild(createChevronSvg('#1f2937', 'left'));
  backBtn.addEventListener('click', onBack);

  const titleEl = document.createElement('span');
  titleEl.textContent = 'カスタムカラー';

  const doneBtn = document.createElement('button');
  doneBtn.type = 'button';
  doneBtn.className = 'gn-chip-btn active';
  doneBtn.textContent = '完了';
  doneBtn.addEventListener('click', onDone);

  head.append(backBtn, titleEl, doneBtn);
  panelEl.appendChild(head);

  const body = document.createElement('div');
  body.className = 'gn-panel-body';

  const matrix = document.createElement('div');
  matrix.className = 'gn-matrix-grid';

  const controls = document.createElement('div');
  controls.className = 'gn-custom-row';

  const addPresetBtn = document.createElement('button');
  addPresetBtn.type = 'button';
  addPresetBtn.className = 'gn-chip-btn';
  addPresetBtn.textContent = '＋ プリセットに追加';

  const hexPill = document.createElement('div');
  hexPill.className = 'gn-hex-pill';
  const hexLbl = document.createElement('span');
  hexLbl.textContent = 'HEX';
  const hexInput = document.createElement('input');
  hexInput.type = 'text';
  hexInput.className = 'gn-hex-input';
  hexInput.maxLength = 6;
  hexInput.value = workingHex.slice(1);
  hexPill.append(hexLbl, hexInput);

  const wheel = document.createElement('input');
  wheel.type = 'color';
  wheel.className = 'gn-wheel-input';
  wheel.value = workingHex;
  wheel.title = 'カラーホイールで選択';

  async function commitColor(nextHex) {
    workingHex = normalizeHexColor(nextHex, workingHex);
    hexInput.value = workingHex.slice(1);
    wheel.value = workingHex;
    matrix.querySelectorAll('.gn-matrix-cell').forEach((c) => {
      c.classList.toggle('picked', c.dataset.hex === workingHex);
    });
    await onPickColor(workingHex);
  }

  MATRIX_LIGHTS.forEach((light) => {
    MATRIX_HUES.forEach((hue) => {
      const hex =
        hue === null
          ? hslToHex(0, 0, Math.round((light - 18) * 1.45))
          : hslToHex(hue, 82, light);
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'gn-matrix-cell' + (hex === workingHex ? ' picked' : '');
      cell.dataset.hex = hex;
      cell.style.backgroundColor = hex;
      cell.setAttribute('aria-label', hex);
      cell.addEventListener('click', () => commitColor(hex));
      matrix.appendChild(cell);
    });
  });

  addPresetBtn.addEventListener('click', () => onAddPreset(workingHex));

  hexInput.addEventListener('change', () => {
    const clean = hexInput.value.trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{6}$/.test(clean)) {
      commitColor('#' + clean);
    } else {
      hexInput.value = workingHex.slice(1);
    }
  });

  wheel.addEventListener('input', () => {
    commitColor(wheel.value);
  });

  controls.append(addPresetBtn, hexPill, wheel);

  const delBtn = document.createElement('button');
  delBtn.type = 'button';
  delBtn.className = 'gn-color-delete-btn';
  delBtn.textContent = 'カラーを削除';
  delBtn.addEventListener('click', () => onDeleteColor(workingHex));

  body.append(matrix, controls, delBtn);
  panelEl.appendChild(body);
  panelEl.classList.add('open');
}

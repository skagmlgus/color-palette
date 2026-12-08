// 화면 동작

const $ = (sel) => document.querySelector(sel);

const state = {
  base: '#3B82F6',
  rule: 'triadic',
  palette: [], // { hex, locked }
  fg: '#0F172A',
  bg: '#F1F5F9',
};

// ---------- 공통 ----------
let toastTimer;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 1500);
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    // 클립보드 API를 못 쓰는 환경(일부 file:// 등) 대비
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  toast(`복사됨: ${text}`);
}

const rgbString = (hex) => `rgb(${hexToRgb(hex).join(', ')})`;

// 컬러 피커 + 텍스트 입력 한 쌍을 연결
function bindColorInput(picker, text, onChange, errorEl) {
  picker.addEventListener('input', () => onChange(picker.value.toUpperCase()));
  text.addEventListener('change', () => {
    const hex = parseColor(text.value);
    if (hex) {
      if (errorEl) errorEl.textContent = '';
      onChange(hex);
    } else {
      if (errorEl) errorEl.textContent = '올바른 색 코드가 아니에요. 예: #3B82F6, 3B82F6, #38F, rgb(59,130,246)';
      else toast('올바른 색 코드가 아니에요');
    }
  });
}

function setInputPair(picker, text, hex) {
  picker.value = hex.toLowerCase();
  if (document.activeElement !== text) text.value = hex;
}

// ---------- 팔레트 ----------
function regenerate() {
  const fresh = generatePalette(state.base, state.rule);
  state.palette = fresh.map((hex, i) => (state.palette[i]?.locked ? state.palette[i] : { hex, locked: false }));
  renderAll();
}

function randomBase() {
  const h = Math.random() * 360;
  const s = 55 + Math.random() * 30;
  const l = 42 + Math.random() * 18;
  state.base = hslToHex([h, s, l]);
  regenerate();
}

function renderPalette() {
  const wrap = $('#palette');
  wrap.innerHTML = '';
  state.palette.forEach((c, i) => {
    const ink = readableOn(c.hex);
    const card = document.createElement('div');
    card.className = 'card';
    card.style.background = c.hex;
    card.style.color = ink;
    card.innerHTML = `
      <button type="button" class="lock" aria-pressed="${c.locked}" aria-label="${i + 1}번 색 ${c.locked ? '잠금 해제' : '잠금'}">${c.locked ? '🔒' : '🔓'}</button>
      <div class="codes">
        <button type="button" class="code hex" aria-label="${c.hex} 복사">${c.hex}</button>
        <button type="button" class="code rgb" aria-label="${rgbString(c.hex)} 복사">${rgbString(c.hex)}</button>
      </div>
      <div class="use">
        <button type="button" class="mini as-fg">글자로</button>
        <button type="button" class="mini as-bg">배경으로</button>
      </div>`;
    card.style.setProperty('--ink', ink);
    card.querySelector('.lock').onclick = () => { c.locked = !c.locked; renderPalette(); };
    card.querySelector('.hex').onclick = () => copy(c.hex);
    card.querySelector('.rgb').onclick = () => copy(rgbString(c.hex));
    card.querySelector('.as-fg').onclick = () => { state.fg = c.hex; renderContrast(); toast(`글자색: ${c.hex}`); };
    card.querySelector('.as-bg').onclick = () => { state.bg = c.hex; renderContrast(); toast(`배경색: ${c.hex}`); };
    wrap.appendChild(card);
  });
}

// ---------- 명도 대비 ----------
const mark = (ok) => (ok ? '<span class="pass">✅ 통과</span>' : '<span class="fail">❌ 미달</span>');

function renderContrast() {
  const { fg, bg } = state;
  setInputPair($('#fgPicker'), $('#fgText'), fg);
  setInputPair($('#bgPicker'), $('#bgText'), bg);

  const ratio = contrast(fg, bg);
  const r = wcag(ratio);
  $('#ratioValue').textContent = `${formatRatio(ratio)} : 1`;

  const preview = $('#preview');
  preview.style.background = bg;
  preview.style.color = fg;
  preview.querySelector('.preview-btn').style.cssText = `background:${fg};color:${bg};border-color:${fg}`;

  $('#resultsBody').innerHTML = `
    <tr><th scope="row">일반 글자 <small>(4.5 / 7)</small></th><td>${mark(r.normalAA)}</td><td>${mark(r.normalAAA)}</td></tr>
    <tr><th scope="row">큰 글자 <small>(3 / 4.5)</small></th><td>${mark(r.largeAA)}</td><td>${mark(r.largeAAA)}</td></tr>
    <tr><th scope="row">UI 요소 <small>(3)</small></th><td>${mark(r.uiAA)}</td><td>해당 없음</td></tr>`;

  renderSuggestion(ratio);
}

function renderSuggestion(ratio) {
  const box = $('#suggestion');
  box.innerHTML = '';
  if (ratio >= 7) {
    box.innerHTML = '<p>👍 모든 글자 기준(AAA)을 통과해요.</p>';
    return;
  }
  const targets = [];
  if (ratio < 4.5) targets.push({ label: 'AA (4.5:1)', value: 4.5 });
  targets.push({ label: 'AAA (7:1)', value: 7 });

  const title = document.createElement('p');
  title.textContent = '💡 글자색의 명도만 바꾼 제안:';
  box.appendChild(title);

  targets.forEach((t) => {
    const hex = suggestColor(state.fg, state.bg, t.value);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'suggest-btn';
    if (hex) {
      btn.innerHTML = `<span class="swatch" style="background:${hex}"></span>${t.label} → ${hex} <small>(${formatRatio(contrast(hex, state.bg))}:1)</small>`;
      btn.setAttribute('aria-label', `${t.label} 기준 제안 색 ${hex} 적용`);
      btn.onclick = () => { state.fg = hex; renderContrast(); };
    } else {
      btn.disabled = true;
      btn.textContent = `${t.label}: 이 배경에서는 명도만으로 만들 수 없어요`;
    }
    box.appendChild(btn);
  });
}

// ---------- 매트릭스 ----------
function grade(ratio) {
  if (ratio >= 7) return 'AAA';
  if (ratio >= 4.5) return 'AA';
  if (ratio >= 3) return 'AA 큰 글자';
  return '미달';
}

function renderMatrix() {
  const colors = state.palette.map((c) => c.hex);
  const head = `<tr><th scope="col"><span class="sr-only">글자색 / 배경색</span></th>${colors
    .map((c) => `<th scope="col"><span class="swatch" style="background:${c}"></span>${c}</th>`)
    .join('')}</tr>`;
  const rows = colors
    .map((fg) => {
      const cells = colors
        .map((bg) => {
          if (fg === bg) return '<td class="same">—</td>';
          const ratio = contrast(fg, bg);
          const g = grade(ratio);
          return `<td><button type="button" class="cell ${g === '미달' ? 'bad' : ''}" data-fg="${fg}" data-bg="${bg}"
              style="background:${bg};color:${fg}" aria-label="글자 ${fg}, 배경 ${bg}, ${formatRatio(ratio)} 대 1, ${g}">
              <strong>Aa</strong><span>${formatRatio(ratio)}</span><em>${g}</em></button></td>`;
        })
        .join('');
      return `<tr><th scope="row"><span class="swatch" style="background:${fg}"></span>${fg}</th>${cells}</tr>`;
    })
    .join('');
  const table = $('#matrix');
  table.innerHTML = `<thead>${head}</thead><tbody>${rows}</tbody>`;
  table.querySelectorAll('.cell').forEach((btn) => {
    btn.onclick = () => {
      state.fg = btn.dataset.fg;
      state.bg = btn.dataset.bg;
      renderContrast();
      $('#contrast-title').scrollIntoView({ behavior: 'smooth' });
    };
  });
}

// ---------- 내보내기 ----------
function exportText() {
  const colors = state.palette.map((c) => c.hex);
  switch ($('#exportFormat').value) {
    case 'tailwind':
      return `// tailwind.config.js\nmodule.exports = {\n  theme: {\n    extend: {\n      colors: {\n        palette: {\n${colors
        .map((c, i) => `          ${(i + 1) * 100}: '${c}',`)
        .join('\n')}\n        },\n      },\n    },\n  },\n};`;
    case 'json':
      return JSON.stringify(colors.map((hex) => ({ hex, rgb: rgbString(hex) })), null, 2);
    default:
      return `:root {\n${colors.map((c, i) => `  --color-${i + 1}: ${c};`).join('\n')}\n}`;
  }
}

function renderExport() {
  $('#exportText').value = exportText();
}

// ---------- 전체 ----------
function renderAll() {
  setInputPair($('#basePicker'), $('#baseText'), state.base);
  renderPalette();
  renderContrast();
  renderMatrix();
  renderExport();
}

function init() {
  const select = $('#ruleSelect');
  select.innerHTML = Object.entries(RULES).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join('');
  select.value = state.rule;
  select.onchange = () => { state.rule = select.value; regenerate(); };

  bindColorInput($('#basePicker'), $('#baseText'), (hex) => { state.base = hex; regenerate(); }, $('#baseError'));
  bindColorInput($('#fgPicker'), $('#fgText'), (hex) => { state.fg = hex; renderContrast(); });
  bindColorInput($('#bgPicker'), $('#bgText'), (hex) => { state.bg = hex; renderContrast(); });

  $('#randomBtn').onclick = randomBase;
  $('#swapBtn').onclick = () => { [state.fg, state.bg] = [state.bg, state.fg]; renderContrast(); };
  $('#exportFormat').onchange = renderExport;
  $('#exportCopyBtn').onclick = () => copy(exportText());

  // 스페이스바 = 랜덤 (입력창·버튼에 포커스가 있을 땐 무시)
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'Space') return;
    if (e.target.closest('input, textarea, select, button')) return;
    e.preventDefault();
    randomBase();
  });

  regenerate();
}

init();

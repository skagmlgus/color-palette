// 색 변환 · 명도 대비 계산 함수 (WCAG 2.x 공식)

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const normHue = (h) => ((h % 360) + 360) % 360;

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
}

function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}

function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0, s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  return [h, s * 100, l * 100];
}

function hslToRgb([h, s, l]) {
  h = normHue(h); s = clamp(s, 0, 100) / 100; l = clamp(l, 0, 100) / 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

const hexToHsl = (hex) => rgbToHsl(hexToRgb(hex));
const hslToHex = (hsl) => rgbToHex(hslToRgb(hsl));

// "#38F", "3B82F6", "rgb(59,130,246)", "59 130 246" 모두 허용. 잘못된 값이면 null
function parseColor(str) {
  str = String(str).trim();
  let m = str.match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (m) {
    let h = m[1];
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    return '#' + h.toUpperCase();
  }
  m = str.match(/^(?:rgb\s*\()?\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*\)?$/i);
  if (m) {
    const v = m.slice(1, 4).map(Number);
    if (v.every((x) => x <= 255)) return rgbToHex(v);
  }
  return null;
}

function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(hexA, hexB) {
  const a = luminance(hexA), b = luminance(hexB);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

// 판정은 반올림 전 값으로 한다
function wcag(ratio) {
  return {
    normalAA: ratio >= 4.5,
    normalAAA: ratio >= 7,
    largeAA: ratio >= 3,
    largeAAA: ratio >= 4.5,
    uiAA: ratio >= 3,
  };
}

// 화면 표시용: WebAIM처럼 소수점 둘째 자리까지 반올림.
// 단, 기준 바로 아래 값(예: 4.499)은 버림해서 통과한 것처럼 보이지 않게 한다.
function formatRatio(r) {
  const rounded = Math.round(r * 100) / 100;
  const misleading = [3, 4.5, 7].some((t) => r < t && rounded >= t);
  return (misleading ? Math.floor(r * 100) / 100 : rounded).toFixed(2);
}

// 배경색 위에서 더 잘 보이는 글자색 (검정/흰색)
const readableOn = (hex) => (contrast(hex, '#000000') >= contrast(hex, '#FFFFFF') ? '#000000' : '#FFFFFF');

// 색상·채도는 유지하고 명도만 바꿔서, target 대비를 만족하는 가장 가까운 색을 찾는다
function suggestColor(hex, against, target) {
  const [h, s, l] = hexToHsl(hex);
  for (let d = 0; d <= 100; d += 0.5) {
    for (const nl of [l - d, l + d]) {
      if (nl < 0 || nl > 100) continue;
      const candidate = hslToHex([h, s, nl]);
      if (contrast(candidate, against) >= target) return candidate;
    }
  }
  return null;
}

// 조화 규칙별 색상 각도
const RULES = {
  complementary: { name: '보색', hues: [0, 180] },
  analogous: { name: '유사색', hues: [-30, 0, 30] },
  triadic: { name: '삼각', hues: [0, 120, 240] },
  split: { name: '분할 보색', hues: [0, 150, 210] },
  tetradic: { name: '사각', hues: [0, 90, 180, 270] },
  monochromatic: { name: '단색', hues: [0] },
};

// 기준 색과 규칙으로 5색 팔레트 생성
function generatePalette(baseHex, rule, count = 5) {
  const [h, s, l] = hexToHsl(baseHex);

  if (rule === 'monochromatic') {
    const ls = [12, 30, 50, 72, 92];
    let closest = 0;
    ls.forEach((v, i) => { if (Math.abs(v - l) < Math.abs(ls[closest] - l)) closest = i; });
    ls[closest] = l;
    return ls.map((nl, i) => (i === closest ? baseHex : hslToHex([h, s, nl])));
  }

  const colors = RULES[rule].hues.map((off) => (off === 0 ? baseHex : hslToHex([h + off, s, l])));
  // 남는 자리는 글자·배경으로 쓰기 좋은 어두운 색/밝은 색, 그다음 밝은 변형으로 채운다
  const extras = [
    [h, Math.min(s, 40), 15],
    [h, Math.min(s, 30), 95],
    [h + (RULES[rule].hues[1] ?? 0), s, clamp(l + 22, 0, 90)],
  ];
  for (let i = 0; colors.length < count; i++) colors.push(hslToHex(extras[i]));
  return colors.slice(0, count);
}

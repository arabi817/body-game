// =============================================================
//  util.js — 여러 곳에서 쓰는 작은 계산 도구
// =============================================================

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = arr => arr[Math.floor(Math.random() * arr.length)];
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// 부드럽게 움직이는 애니메이션 곡선
export const ease = {
  outBack: t => { const c = 1.70158; return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2); },
  outCubic: t => 1 - Math.pow(1 - t, 3),
  inOut: t => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
};

/**
 * 영상을 화면에 '꽉 차게(cover)' 그릴 때 영상이 놓이는 위치.
 * 화면 비율과 영상 비율이 다르면 넘치는 부분은 잘려요.
 */
export function coverRect(vw, vh, cw, ch) {
  const s = Math.max(cw / vw, ch / vh);
  const w = vw * s, h = vh * s;
  return { x: (cw - w) / 2, y: (ch - h) / 2, w, h, s };
}

// 둥근 사각형 경로
export function roundRectPath(ctx, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// 캔버스에 굵은 외곽선 글씨 (예능 자막 느낌)
export function strokeText(ctx, text, x, y, { size = 40, font = "'Black Han Sans'", fill = '#fff', stroke = '#17131F',
  line = 0.18, align = 'center', baseline = 'middle', shadow = true } = {}) {
  ctx.save();
  ctx.font = `${size}px ${font}, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  if (shadow) {
    ctx.fillStyle = stroke;
    ctx.lineWidth = size * line;
    ctx.strokeStyle = stroke;
    ctx.strokeText(text, x + size * 0.06, y + size * 0.08);
    ctx.fillText(text, x + size * 0.06, y + size * 0.08);
  }
  ctx.lineWidth = size * line;
  ctx.strokeStyle = stroke;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
  ctx.restore();
}

// 랜드마크 여러 개를 감싸는 상자
export function bbox(points, minVis = 0) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, n = 0;
  for (const p of points) {
    if (!p || (p.v !== undefined && p.v < minVis)) continue;
    if (p.x < x0) x0 = p.x;
    if (p.y < y0) y0 = p.y;
    if (p.x > x1) x1 = p.x;
    if (p.y > y1) y1 = p.y;
    n++;
  }
  if (!n) return null;
  return { x0, y0, x1, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, w: x1 - x0, h: y1 - y0 };
}

// 기기 정보: 아이폰/아이패드인지, 성능이 낮아 보이는지
export function deviceInfo() {
  const ua = navigator.userAgent;
  const iOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 8;
  const iPhone = /iPhone|iPod/.test(ua);
  // 처음부터 '느린 기기'로 볼 조건 (나머지는 실행 중에 속도를 재서 자동으로 판단)
  const lowPower = iPhone || cores <= 2 || mem <= 2;
  return { iOS, iPhone, cores, mem, lowPower, touch: navigator.maxTouchPoints > 0 };
}

export const sleep = ms => new Promise(r => setTimeout(r, ms));

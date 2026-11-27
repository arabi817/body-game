// =============================================================
//  draw.js — 캔버스 그리기 도구 (카메라 화면, 얼굴 와이프 캠, 관절 점)
// =============================================================
import { coverRect, roundRectPath, strokeText, clamp } from './util.js';
import { POSE_BONES } from './detectors.js';

const INK = '#17131F';

/** 카메라 영상을 화면 가득 그리기. 영상이 놓인 위치(rect)를 돌려줌 */
export function drawCover(ctx, video, mirror, w, h) {
  if (!video || !video.videoWidth) return null;
  const r = coverRect(video.videoWidth, video.videoHeight, w, h);
  ctx.save();
  if (mirror) {
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, r.x, r.y, r.w, r.h);
  ctx.restore();
  return r;
}

/** 카메라가 없을 때(디버그) 배경 */
export function drawNoCamera(ctx, w, h) {
  ctx.fillStyle = '#26213A';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = 'rgba(255,255,255,.07)';
  ctx.lineWidth = 1;
  const step = Math.round(h / 12);
  ctx.beginPath();
  for (let x = 0; x < w; x += step) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); }
  for (let y = 0; y < h; y += step) { ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); }
  ctx.stroke();
  strokeText(ctx, '디버그 모드, 카메라 없음', w / 2, h * 0.93, { size: h * 0.03, fill: 'rgba(255,255,255,.5)', stroke: 'rgba(0,0,0,0)', shadow: false });
}

/** 정규화 좌표(0~1) → 화면 픽셀 */
export const toScreen = (rect, p) => ({ x: rect.x + p.x * rect.w, y: rect.y + p.y * rect.h });

/** 관절 점과 뼈대 그리기 (디버그용) */
export function drawLandmarks(ctx, results, rect) {
  if (!results || !rect) return;
  ctx.save();
  ctx.lineCap = 'round';
  const colors = ['#5BE7FF', '#FFD400'];
  results.pose.forEach((pose, i) => {
    ctx.strokeStyle = colors[i % 2];
    ctx.lineWidth = Math.max(2, rect.h * 0.006);
    ctx.beginPath();
    for (const [a, b] of POSE_BONES) {
      const pa = pose.lm[a], pb = pose.lm[b];
      if (pa.v < 0.4 || pb.v < 0.4) continue;
      const A = toScreen(rect, pa), B = toScreen(rect, pb);
      ctx.moveTo(A.x, A.y);
      ctx.lineTo(B.x, B.y);
    }
    ctx.stroke();
    ctx.fillStyle = '#fff';
    for (const p of pose.lm) {
      if (p.v < 0.4) continue;
      const s = toScreen(rect, p);
      ctx.beginPath();
      ctx.arc(s.x, s.y, Math.max(3, rect.h * 0.006), 0, Math.PI * 2);
      ctx.fill();
    }
  });
  // 얼굴 확대 인식: 잘라서 본 곳 (초록 = 얼굴 찾음)
  for (const c of results.crops || []) {
    const a = toScreen(rect, { x: c.x0, y: c.y0 }), b = toScreen(rect, { x: c.x1, y: c.y1 });
    ctx.strokeStyle = c.found ? '#2BE38A' : 'rgba(255,255,255,.6)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 6]);
    ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y);
    ctx.setLineDash([]);
  }
  ctx.fillStyle = '#5BE7FF';
  for (const face of results.face) {
    for (let k = 0; k < face.lm.length; k += 3) {
      const s = toScreen(rect, face.lm[k]);
      ctx.fillRect(s.x - 1.5, s.y - 1.5, 3, 3);
    }
  }
  ctx.fillStyle = '#FFD400';
  for (const hand of results.hands) {
    for (const p of hand.lm) {
      const s = toScreen(rect, p);
      ctx.beginPath();
      ctx.arc(s.x, s.y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
    if (hand.box) {
      const s = toScreen(rect, { x: hand.box.cx, y: hand.box.y0 });
      strokeText(ctx, hand.gesture, s.x, s.y - 18, { size: 20, font: "'Jua'", shadow: false });
    }
  }
  ctx.restore();
}

/**
 * 얼굴 '와이프 캠' (예능 화면 구석의 작은 얼굴 화면)
 * @param state  흔들림을 줄이려고 지난 위치를 기억하는 객체 (게임에서 하나씩 만들어 넘김)
 */
export function drawFaceCam(ctx, { video, mirror, face, x, y, w, h, color = '#FFD400', label = '', state = {}, jaw = 0, debug = false,
  region = [0, 1], blend = null, labelSize = null }) {
  const r = Math.min(w, h) * 0.16;
  ctx.save();
  // 그림자
  ctx.fillStyle = INK;
  roundRectPath(ctx, x + h * 0.035, y + h * 0.045, w, h, r);
  ctx.fill();
  roundRectPath(ctx, x, y, w, h, r);
  ctx.save();
  ctx.clip();
  ctx.fillStyle = '#2B2540';
  ctx.fillRect(x, y, w, h);

  const ready = video && video.videoWidth > 0 && !debug;
  if (ready && face?.box) {
    const vw = video.videoWidth, vh = video.videoHeight;
    // 얼굴 가운데(화면 기준) → 원래 영상 기준
    const cxView = face.box.cx;
    const cx = (mirror ? 1 - cxView : cxView) * vw;
    const cy = face.box.cy * vh;
    const size = Math.max(face.box.w * vw, face.box.h * vh) * 1.75;
    // 부드럽게 따라가기
    const k = state.cx == null ? 1 : 0.25;
    state.cx = state.cx == null ? cx : state.cx + (cx - state.cx) * k;
    state.cy = state.cy == null ? cy : state.cy + (cy - state.cy) * k;
    state.size = state.size == null ? size : state.size + (size - state.size) * k;
    const sw = Math.min(vw, state.size);
    const sh = Math.min(vh, sw * (h / w));
    const sx = clamp(state.cx - sw / 2, 0, vw - sw);
    const sy = clamp(state.cy - sh / 2, 0, vh - sh);
    if (mirror) {
      ctx.translate(x + w, y);
      ctx.scale(-1, 1);
      ctx.drawImage(video, sx, sy, sw, sh, 0, 0, w, h);
    } else {
      ctx.drawImage(video, sx, sy, sw, sh, x, y, w, h);
    }
  } else if (ready) {
    // 카메라는 켜져 있는데 얼굴을 아직 못 찾음: 내 자리 쪽 영상을 흐리게 보여 주기
    // (카메라가 잘 켜졌는지, 어디에 서 있는지 학생이 바로 알 수 있게)
    state.cx = state.cy = state.size = null;
    const vw = video.videoWidth, vh = video.videoHeight;
    const rx0 = mirror ? 1 - region[1] : region[0], rx1 = mirror ? 1 - region[0] : region[1];
    const rw = (rx1 - rx0) * vw;
    const sw = Math.min(rw, vh * (w / h));
    const sh = sw * (h / w);
    const sx = rx0 * vw + (rw - sw) / 2;
    const sy = clamp(vh * 0.42 - sh / 2, 0, vh - sh);
    ctx.save();
    if (mirror) {
      ctx.translate(x + w, y);
      ctx.scale(-1, 1);
      ctx.drawImage(video, sx, sy, sw, sh, 0, 0, w, h);
    } else {
      ctx.drawImage(video, sx, sy, sw, sh, x, y, w, h);
    }
    ctx.restore();
    ctx.fillStyle = 'rgba(23,19,31,.5)';
    ctx.fillRect(x, y, w, h);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff';
    ctx.font = `${h * 0.3}px 'Black Han Sans', sans-serif`;
    ctx.fillText('?', x + w / 2, y + h * 0.42);
    ctx.font = `${Math.max(12, h * 0.085)}px 'Jua', sans-serif`;
    ctx.fillText('얼굴을 찾고 있어요', x + w / 2, y + h * 0.78);
  } else if (face) {
    // 디버그 모드: 그림 얼굴 (표정 값대로 움직임)
    drawExprFace(ctx, x + w / 2, y + h * 0.53, h * 0.34, blend ? exprFromBlend(blend, mirror) : { jaw });
  } else {
    ctx.fillStyle = 'rgba(255,255,255,.75)';
    ctx.font = `${h * 0.36}px 'Black Han Sans', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('?', x + w / 2, y + h * 0.42);
    ctx.font = `${Math.max(12, h * 0.085)}px 'Jua', sans-serif`;
    ctx.fillText(debug ? '안 보여요' : '카메라가 꺼져 있어요', x + w / 2, y + h * 0.78);
  }
  ctx.restore();
  // 테두리
  roundRectPath(ctx, x, y, w, h, r);
  ctx.lineWidth = Math.max(4, h * 0.05);
  ctx.strokeStyle = INK;
  ctx.stroke();
  roundRectPath(ctx, x + h * 0.035, y + h * 0.035, w - h * 0.07, h - h * 0.07, r * 0.7);
  ctx.lineWidth = Math.max(3, h * 0.03);
  ctx.strokeStyle = color;
  ctx.stroke();
  if (label) {
    const fs = labelSize || h * 0.17;
    ctx.font = `${fs}px 'Black Han Sans', sans-serif`;
    const tw = ctx.measureText(label).width + fs * 0.8;
    const lx = x - h * 0.04, ly = y - fs * 0.55;
    roundRectPath(ctx, lx, ly, tw, fs * 1.25, fs * 0.3);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = Math.max(3, fs * 0.14);
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, lx + tw / 2, ly + fs * 0.66);
  }
  ctx.restore();
}

// 블렌드셰이프(표정 값) → 그림 얼굴 값
// 그림의 왼쪽 눈 = 화면 왼쪽에 보이는 눈 (거울 모드면 학생의 왼쪽 눈)
export function exprFromBlend(b, mirror = true) {
  const avg = (a, c) => ((b[a] || 0) + (b[c] || 0)) / 2;
  const L = b.eyeBlinkLeft || 0, R = b.eyeBlinkRight || 0;
  return {
    jaw: b.jawOpen || 0,
    smile: avg('mouthSmileLeft', 'mouthSmileRight'),
    blinkL: mirror ? L : R,
    blinkR: mirror ? R : L,
    brow: Math.max(b.browInnerUp || 0, avg('browOuterUpLeft', 'browOuterUpRight')) - avg('browDownLeft', 'browDownRight'),
    puff: b.cheekPuff || 0,
    pucker: b.mouthPucker || 0,
    sneer: avg('noseSneerLeft', 'noseSneerRight'),
    tongue: b.tongueOut || 0,
  };
}

/**
 * 표정을 짓는 그림 얼굴 (게임 안내 그림, 디버그 얼굴)
 * p = { jaw, smile, blinkL, blinkR, brow(-1 찡그림 ~ 1 올림), puff, pucker, sneer }  값은 0~1
 */
export function drawExprFace(ctx, cx, cy, r, p = {}, { skin = '#FFE2C4' } = {}) {
  const c01 = v => clamp(v || 0, 0, 1);
  const jaw = c01(p.jaw), smile = c01(p.smile), puff = c01(p.puff), pucker = c01(p.pucker), sneer = c01(p.sneer);
  const brow = clamp(p.brow || 0, -1, 1);
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = INK;
  // 얼굴 (볼을 부풀리면 아래쪽이 넓어짐)
  ctx.fillStyle = skin;
  ctx.lineWidth = r * 0.08;
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.04 * puff, r * (1 + puff * 0.14), r * (1 + puff * 0.04), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // 볼터치
  ctx.fillStyle = `rgba(255,120,140,${0.35 + smile * 0.35 + puff * 0.3})`;
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cx + s * r * (0.56 + puff * 0.08), cy + r * 0.24, r * (0.15 + puff * 0.1), r * (0.09 + puff * 0.06), 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // 눈
  for (const [s, blink] of [[-1, p.blinkL || 0], [1, p.blinkR || 0]]) {
    const ex = cx + s * 0.36 * r, ey = cy - 0.12 * r;
    const open = 1 - clamp(Math.max(blink, smile * 0.35, sneer * 0.5), 0, 1);
    ctx.lineWidth = r * 0.075;
    if (open < 0.3) {
      ctx.beginPath();
      if (smile > 0.4) {               // 웃는 눈 ^
        ctx.moveTo(ex - 0.13 * r, ey + 0.03 * r);
        ctx.quadraticCurveTo(ex, ey - 0.12 * r, ex + 0.13 * r, ey + 0.03 * r);
      } else {                          // 감은 눈 ‿
        ctx.moveTo(ex - 0.13 * r, ey - 0.01 * r);
        ctx.quadraticCurveTo(ex, ey + 0.09 * r, ex + 0.13 * r, ey - 0.01 * r);
      }
      ctx.stroke();
    } else {
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.ellipse(ex, ey, 0.1 * r, 0.13 * r * open, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(ex + 0.03 * r, ey - 0.04 * r * open, 0.035 * r, 0, Math.PI * 2);
      ctx.fill();
    }
    // 눈썹: 올리면 위로, 찡그리면 안쪽 끝이 내려감
    const by = ey - (0.27 + Math.max(0, brow) * 0.13) * r;
    const inner = brow < 0 ? -brow * 0.12 * r : -brow * 0.03 * r;
    ctx.lineWidth = r * 0.07;
    ctx.beginPath();
    const xo = ex + s * 0.15 * r, xi = ex - s * 0.13 * r;
    ctx.moveTo(xo, by);
    ctx.lineTo(xi, by + inner);
    ctx.stroke();
  }
  // 코 (찡그리면 주름)
  ctx.lineWidth = r * 0.05;
  ctx.beginPath();
  ctx.moveTo(cx - 0.05 * r, cy + 0.16 * r);
  ctx.quadraticCurveTo(cx, cy + 0.2 * r, cx + 0.05 * r, cy + 0.16 * r);
  ctx.stroke();
  if (sneer > 0.2) {
    ctx.lineWidth = r * 0.035;
    for (const dy of [-0.02, 0.05]) {
      ctx.beginPath();
      ctx.moveTo(cx - 0.07 * r, cy + dy * r);
      ctx.lineTo(cx + 0.07 * r, cy + dy * r);
      ctx.stroke();
    }
  }
  // 입
  const my = cy + 0.46 * r;
  ctx.lineWidth = r * 0.07;
  if (c01(p.tongue) > 0.3) {
    // 메롱: 살짝 벌린 입 + 아래로 나온 혀
    ctx.fillStyle = '#7A1C2E';
    ctx.beginPath();
    ctx.ellipse(cx, my, 0.17 * r, 0.07 * r, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FF6F8E';
    ctx.beginPath();
    ctx.moveTo(cx - 0.11 * r, my);
    ctx.lineTo(cx - 0.11 * r, my + 0.16 * r);
    ctx.arc(cx, my + 0.16 * r, 0.11 * r, Math.PI, 0, true);
    ctx.lineTo(cx + 0.11 * r, my);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = r * 0.03;
    ctx.beginPath();
    ctx.moveTo(cx, my + 0.04 * r);
    ctx.lineTo(cx, my + 0.17 * r);
    ctx.stroke();
  } else if (pucker > 0.35 && jaw < 0.45) {
    // 입술 쭉: 작고 동그란 입
    ctx.fillStyle = '#FF6F8E';
    ctx.beginPath();
    ctx.ellipse(cx, my, 0.1 * r, 0.12 * r, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#9C1F3A';
    ctx.beginPath();
    ctx.ellipse(cx, my, 0.035 * r, 0.045 * r, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (puff > 0.35 && jaw < 0.3) {
    // 볼 빵빵: 꾹 다문 작은 입
    ctx.beginPath();
    ctx.moveTo(cx - 0.08 * r, my);
    ctx.lineTo(cx + 0.08 * r, my);
    ctx.stroke();
  } else if (jaw > 0.12) {
    // 벌린 입 (웃으면 위쪽이 둥글게 올라감)
    const mw = (0.2 + smile * 0.14 + jaw * 0.06) * r;
    const mh = (0.08 + jaw * 0.36) * r;
    ctx.fillStyle = '#7A1C2E';
    ctx.beginPath();
    ctx.moveTo(cx - mw, my - 0.02 * r);
    ctx.quadraticCurveTo(cx, my - (0.02 + smile * 0.08) * r, cx + mw, my - 0.02 * r);
    ctx.quadraticCurveTo(cx + mw * 0.9, my + mh, cx, my + mh);
    ctx.quadraticCurveTo(cx - mw * 0.9, my + mh, cx - mw, my - 0.02 * r);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FF7A95';
    ctx.beginPath();
    ctx.ellipse(cx, my + mh * 0.72, mw * 0.45, mh * 0.25, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // 다문 입: 웃으면 아래로 휘고, 찡그리면 위로 휨
    const mw = (0.16 + smile * 0.16) * r;
    const bend = smile > 0.08 ? (0.05 + smile * 0.18) * r : brow < -0.3 ? -0.08 * r : 0.02 * r;
    ctx.beginPath();
    ctx.moveTo(cx - mw, my);
    ctx.quadraticCurveTo(cx, my + bend * 2, cx + mw, my);
    ctx.stroke();
  }
  ctx.restore();
}

/** 0~1 값 막대 (입 벌림 게이지 등). threshold 위치에 선 */
export function drawMeter(ctx, { x, y, w, h, value, threshold, color = '#FFD400', active = false }) {
  ctx.save();
  const r = w / 2;
  roundRectPath(ctx, x, y, w, h, r);
  ctx.fillStyle = 'rgba(23,19,31,.55)';
  ctx.fill();
  const v = clamp(value, 0, 1);
  if (v > 0.01) {
    ctx.save();
    roundRectPath(ctx, x, y, w, h, r);
    ctx.clip();
    ctx.fillStyle = active ? '#FFFFFF' : color;
    ctx.fillRect(x, y + h * (1 - v), w, h * v);
    ctx.restore();
  }
  // 기준선
  const ty = y + h * (1 - clamp(threshold, 0, 1));
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = Math.max(2, w * 0.14);
  ctx.setLineDash([w * 0.3, w * 0.25]);
  ctx.beginPath();
  ctx.moveTo(x - w * 0.25, ty);
  ctx.lineTo(x + w * 1.25, ty);
  ctx.stroke();
  ctx.setLineDash([]);
  roundRectPath(ctx, x, y, w, h, r);
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(3, w * 0.18);
  ctx.stroke();
  ctx.restore();
}

/**
 * 카메라 영상을 작은 창(와이프)에 꽉 차게 그리기 + 몸 관절 막대
 * 디버그 모드(영상 없음)에서는 가짜 관절만 그려요.
 * @returns 화면 좌표 → 창 좌표로 바꾸는 정보
 */
export function drawCamWindow(ctx, { video, mirror, x, y, w, h, poses = [], colors = ['#FFD400', '#5BE7FF'], debug = false, label = '' }) {
  const r = Math.min(w, h) * 0.12;
  ctx.save();
  ctx.fillStyle = INK;
  roundRectPath(ctx, x + h * 0.03, y + h * 0.04, w, h, r);
  ctx.fill();
  roundRectPath(ctx, x, y, w, h, r);
  ctx.save();
  ctx.clip();
  ctx.fillStyle = '#2B2540';
  ctx.fillRect(x, y, w, h);
  // 보이는 영역(화면 기준 0~1)
  let view = { x0: 0, y0: 0, w: 1, h: 1 };
  if (video && video.videoWidth && !debug) {
    const vw = video.videoWidth, vh = video.videoHeight;
    const s = Math.max(w / vw, h / vh);
    const sw = w / s, sh = h / s;
    const sx = (vw - sw) / 2, sy = (vh - sh) / 2;
    if (mirror) {
      ctx.translate(x + w, y);
      ctx.scale(-1, 1);
      ctx.drawImage(video, sx, sy, sw, sh, 0, 0, w, h);
    } else {
      ctx.drawImage(video, sx, sy, sw, sh, x, y, w, h);
    }
    view = { x0: sx / vw, y0: sy / vh, w: sw / vw, h: sh / vh };
  } else {
    // 디버그: 16:9 화면을 창에 맞춤
    const s = Math.max(w / 16, h / 9);
    view = { x0: (1 - w / s / 16) / 2, y0: (1 - h / s / 9) / 2, w: w / s / 16, h: h / s / 9 };
  }
  ctx.restore();
  ctx.save();
  roundRectPath(ctx, x, y, w, h, r);
  ctx.clip();
  const to = p => ({ x: x + ((p.x - view.x0) / view.w) * w, y: y + ((p.y - view.y0) / view.h) * h });
  poses.forEach((pose, i) => {
    if (!pose) return;
    ctx.strokeStyle = colors[i % colors.length];
    ctx.lineWidth = Math.max(2, h * 0.02);
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const [a, b] of POSE_BONES) {
      const pa = pose.lm[a], pb = pose.lm[b];
      if (pa.v < 0.4 || pb.v < 0.4) continue;
      const A = to(pa), B = to(pb);
      ctx.moveTo(A.x, A.y);
      ctx.lineTo(B.x, B.y);
    }
    ctx.stroke();
    ctx.fillStyle = '#fff';
    for (const k of [15, 16]) {
      const p = pose.lm[k];
      if (p.v < 0.4) continue;
      const s = to(p);
      ctx.beginPath();
      ctx.arc(s.x, s.y, Math.max(3, h * 0.025), 0, Math.PI * 2);
      ctx.fill();
    }
  });
  ctx.restore();
  roundRectPath(ctx, x, y, w, h, r);
  ctx.lineWidth = Math.max(3, h * 0.03);
  ctx.strokeStyle = INK;
  ctx.stroke();
  if (label) {
    const fs = Math.max(12, h * 0.11);
    ctx.font = `${fs}px 'Jua', sans-serif`;
    ctx.fillStyle = 'rgba(23,19,31,.7)';
    const tw = ctx.measureText(label).width + fs;
    roundRectPath(ctx, x + h * 0.05, y + h * 0.05, tw, fs * 1.4, fs * 0.7);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, x + h * 0.05 + fs * 0.5, y + h * 0.05 + fs * 0.72);
  }
  ctx.restore();
  return view;
}

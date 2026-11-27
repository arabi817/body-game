// =============================================================
//  댄스 그림: 귀여운 막대 인형 아바타, 무대, 카메라 창, 판정 글씨
//  (캔버스로 직접 그림. 나중에 그림 파일로 바꾸기 쉽게 따로 모아 둠)
// =============================================================
import { roundRectPath, clamp, strokeText } from '../core/util.js';
import { J, NJ, BONES } from './dance-data.js';
import { POSE_BONES } from '../core/detectors.js';
import * as sprites from '../core/sprites.js';

const INK = '#17131F';
export const AVATAR = { skin: '#FFD9B0', shirt: '#FF3D8B', pants: '#2F7BFF', shoe: '#FFFFFF', hair: '#3A2A4A' };

// 다리가 안 보이는 안무(가까이서 녹화)도 서 있는 다리로 채워 그려요
const DEFAULT_LEGS = {
  [J.leftKnee]: [J.leftHip, [0.04, 0.82]], [J.rightKnee]: [J.rightHip, [-0.04, 0.82]],
  [J.leftAnkle]: [J.leftKnee, [0.02, 0.8]], [J.rightAnkle]: [J.rightKnee, [-0.02, 0.8]],
};

/**
 * 안무 자세 → 화면 좌표
 * @param pose  { pts, root } (dance-data poseAt)
 * @param o     { x, y: 골반 가운데 화면 위치, s: 몸통 길이(px), mirror, rootScale }
 */
export function placePose(pose, { x, y, s, mirror = true, rootScale = 1 }) {
  const fx = mirror ? -1 : 1;
  const rx = clamp(pose.root[0], -1.4, 1.4) * rootScale, ry = clamp(pose.root[1], -0.6, 0.6) * rootScale;
  const pts = pose.pts.map(p => (p ? [x + (p[0] + rx) * fx * s, y + (p[1] + ry) * s] : null));
  if (!pts[J.leftHip]) pts[J.leftHip] = [x + (0.2 + rx) * fx * s, y + ry * s];
  if (!pts[J.rightHip]) pts[J.rightHip] = [x + (-0.2 + rx) * fx * s, y + ry * s];
  for (const k of [J.leftKnee, J.rightKnee, J.leftAnkle, J.rightAnkle]) {
    if (pts[k]) continue;
    const [from, [dx, dy]] = DEFAULT_LEGS[k];
    pts[k] = [pts[from][0] + dx * fx * s, pts[from][1] + dy * s];
  }
  return pts;
}

function limb(ctx, a, b, w, color) {
  if (!a || !b) return;
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = w + Math.max(3, w * 0.35);
  ctx.beginPath();
  ctx.moveTo(a[0], a[1]);
  ctx.lineTo(b[0], b[1]);
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = w;
  ctx.stroke();
}
function dot(ctx, p, r, color) {
  if (!p) return;
  ctx.beginPath();
  ctx.arc(p[0], p[1], r, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = Math.max(2.5, r * 0.32);
  ctx.strokeStyle = INK;
  ctx.stroke();
}

/**
 * 귀여운 아바타 그리기
 * @param pts  placePose 결과 (화면 좌표)
 * @param s    몸통 길이(px)
 * @param o    { alpha, t(시간, 눈 깜빡임), happy(0~1) }
 */
export function drawAvatar(ctx, pts, s, { alpha = 1, t = 0, happy = 0, colors = AVATAR } = {}) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineJoin = 'round';
  const W = s * 0.2;
  // 다리 (바지 + 운동화)
  for (const [h, k, a] of [[J.leftHip, J.leftKnee, J.leftAnkle], [J.rightHip, J.rightKnee, J.rightAnkle]]) {
    limb(ctx, pts[h], pts[k], W * 1.1, colors.pants);
    limb(ctx, pts[k], pts[a], W, colors.pants);
  }
  for (const a of [J.leftAnkle, J.rightAnkle]) {
    const p = pts[a];
    if (!p) continue;
    ctx.beginPath();
    ctx.ellipse(p[0], p[1] + s * 0.03, s * 0.14, s * 0.08, 0, 0, Math.PI * 2);
    ctx.fillStyle = colors.shoe;
    ctx.fill();
    ctx.lineWidth = Math.max(2.5, s * 0.035);
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
  // 몸통 (티셔츠)
  const ls = pts[J.leftShoulder], rs = pts[J.rightShoulder], lh = pts[J.leftHip], rh = pts[J.rightHip];
  if (ls && rs && lh && rh) {
    ctx.beginPath();
    ctx.moveTo(ls[0], ls[1]);
    ctx.lineTo(rs[0], rs[1]);
    ctx.lineTo(rh[0], rh[1]);
    ctx.lineTo(lh[0], lh[1]);
    ctx.closePath();
    ctx.lineWidth = W * 1.3 + Math.max(3, W * 0.45);
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.lineWidth = W * 1.3;
    ctx.strokeStyle = colors.shirt;
    ctx.stroke();
    ctx.fillStyle = colors.shirt;
    ctx.fill();
    // 가슴의 별
    const cx = (ls[0] + rs[0] + lh[0] + rh[0]) / 4, cy = (ls[1] + rs[1]) / 2 * 0.55 + (lh[1] + rh[1]) / 2 * 0.45;
    star(ctx, cx, cy, s * 0.14, '#FFD400');
  }
  // 팔 (소매 + 팔)
  for (const [sh, el, wr] of [[J.leftShoulder, J.leftElbow, J.leftWrist], [J.rightShoulder, J.rightElbow, J.rightWrist]]) {
    limb(ctx, pts[sh], pts[el], W, colors.shirt);
    limb(ctx, pts[el], pts[wr], W * 0.85, colors.skin);
    dot(ctx, pts[wr], W * 0.62, colors.skin);
  }
  // 머리
  if (ls && rs) {
    const neck = [(ls[0] + rs[0]) / 2, (ls[1] + rs[1]) / 2];
    const nose = pts[J.nose] || [neck[0], neck[1] - s * 0.42];
    let dx = nose[0] - neck[0], dy = nose[1] - neck[1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    const r = s * 0.36;
    const hc = [neck[0] + dx * r * 1.1, neck[1] + dy * r * 1.1];
    const tilt = Math.atan2(dx, -dy);
    ctx.save();
    ctx.translate(hc[0], hc[1]);
    ctx.rotate(clamp(tilt, -0.6, 0.6));
    // 얼굴 그림 파일(img/dance-avatar-head.png)이 있으면 그걸로
    if (sprites.draw(ctx, 'dance-avatar-head', 0, -r * 0.12, r * 2.7, r * 2.7)) {
      ctx.restore();
      ctx.restore();
      return;
    }
    // 목
    ctx.fillStyle = colors.skin;
    // 얼굴
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = colors.skin;
    ctx.fill();
    ctx.lineWidth = Math.max(3, r * 0.12);
    ctx.strokeStyle = INK;
    ctx.stroke();
    // 머리카락 (위쪽 반달 + 앞머리 한 가닥)
    ctx.beginPath();
    ctx.arc(0, 0, r, Math.PI * 1.02, Math.PI * 1.98);
    ctx.quadraticCurveTo(r * 0.4, -r * 0.35, -r * 0.1, -r * 0.42);
    ctx.quadraticCurveTo(-r * 0.6, -r * 0.3, -r * 0.99, -r * 0.08);
    ctx.closePath();
    ctx.fillStyle = colors.hair;
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(r * 0.1, -r * 0.98);
    ctx.quadraticCurveTo(r * 0.35, -r * 1.45, r * 0.62, -r * 1.2);
    ctx.lineWidth = Math.max(3, r * 0.14);
    ctx.stroke();
    // 눈 (가끔 깜빡)
    const blink = (t % 3.2) < 0.12;
    ctx.fillStyle = INK;
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(2, r * 0.1);
    for (const sx of [-1, 1]) {
      const ex = sx * r * 0.36, ey = r * 0.05;
      ctx.beginPath();
      if (blink || happy > 0.5) {
        ctx.moveTo(ex - r * 0.13, ey + r * 0.03);
        ctx.quadraticCurveTo(ex, ey - r * 0.12, ex + r * 0.13, ey + r * 0.03);
        ctx.stroke();
      } else {
        ctx.ellipse(ex, ey, r * 0.09, r * 0.13, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(ex + r * 0.03, ey - r * 0.05, r * 0.035, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = INK;
      }
    }
    // 볼터치와 입
    ctx.fillStyle = 'rgba(255,90,138,.45)';
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(sx * r * 0.6, r * 0.32, r * 0.16, r * 0.1, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(-r * 0.2, r * 0.36);
    ctx.quadraticCurveTo(0, r * (0.56 + happy * 0.12), r * 0.2, r * 0.36);
    ctx.lineWidth = Math.max(2, r * 0.09);
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/** 다음 동작 미리보기처럼 흐릿한 선 인형 */
export function drawGhost(ctx, pts, s, color = '#fff', alpha = 0.55) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineWidth = Math.max(3, s * 0.16);
  ctx.beginPath();
  for (const [a, b] of BONES) {
    if (!pts[a] || !pts[b]) continue;
    ctx.moveTo(pts[a][0], pts[a][1]);
    ctx.lineTo(pts[b][0], pts[b][1]);
  }
  ctx.stroke();
  const ls = pts[J.leftShoulder], rs = pts[J.rightShoulder];
  if (ls && rs) {
    const neck = [(ls[0] + rs[0]) / 2, (ls[1] + rs[1]) / 2];
    const nose = pts[J.nose] || [neck[0], neck[1] - s * 0.4];
    const d = Math.hypot(nose[0] - neck[0], nose[1] - neck[1]) || 1;
    ctx.beginPath();
    ctx.arc(neck[0] + ((nose[0] - neck[0]) / d) * s * 0.36, neck[1] + ((nose[1] - neck[1]) / d) * s * 0.36, s * 0.3, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
  }
  ctx.restore();
}

function star(ctx, x, y, r, color) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = Math.max(2, r * 0.18);
  ctx.strokeStyle = INK;
  ctx.stroke();
}

/** 무대 배경 (조명 + 박자에 맞춰 빛나는 바닥) */
export function drawStage(ctx, w, h, now, beat = 0) {
  if (sprites.drawBg(ctx, 'bg-dance', w, h)) return;
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#1B1238');
  g.addColorStop(1, '#3A1E5C');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  // 조명
  ctx.save();
  const cols = ['#FF3D8B', '#5BE7FF', '#FFD400', '#9B5DE5'];
  for (let k = 0; k < 4; k++) {
    const x = w * (0.12 + k * 0.25) + Math.sin(now * 0.7 + k * 1.7) * w * 0.05;
    const grad = ctx.createLinearGradient(x, 0, x, h * 0.8);
    grad.addColorStop(0, cols[k] + '55');
    grad.addColorStop(1, cols[k] + '00');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(x - w * 0.015, 0);
    ctx.lineTo(x + w * 0.015, 0);
    ctx.lineTo(x + w * 0.13 + Math.sin(now + k) * w * 0.04, h * 0.8);
    ctx.lineTo(x - w * 0.13 + Math.sin(now + k) * w * 0.04, h * 0.8);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  // 바닥 타일
  const top = h * 0.74;
  ctx.fillStyle = '#241640';
  ctx.fillRect(0, top, w, h - top);
  const n = 10, rows = 3;
  for (let r = 0; r < rows; r++) {
    const y0 = top + ((h - top) * r) / rows, y1 = top + ((h - top) * (r + 1)) / rows;
    for (let c = 0; c < n; c++) {
      const on = (c + r + Math.floor(beat)) % 3 === 0;
      const k = on ? 1 - (beat % 1) * 0.7 : 0.15;
      ctx.fillStyle = `rgba(${on ? '255,61,139' : '91,231,255'},${0.12 + k * 0.35})`;
      const x0 = (w * c) / n, x1 = (w * (c + 1)) / n;
      ctx.fillRect(x0 + 2, y0 + 2, x1 - x0 - 4, y1 - y0 - 4);
    }
  }
}

/**
 * 카메라 영상의 일부(내 자리 둘레)를 창에 그리고 관절도 그림
 * @param region  화면 기준 0~1 영역 { cx: 가운데 x }
 */
export function drawCamPanel(ctx, { video, mirror, debug, cx = 0.5, x, y, w, h, pose = null, color = '#FFD400', label = '', glow = null }) {
  const r = Math.min(w, h) * 0.06;
  const vw = video && !debug ? video.videoWidth : 16, vh = video && !debug ? video.videoHeight : 9;
  const A = w / h;
  let rw = (A * vh) / vw, rh = 1;
  if (rw > 1) { rw = 1; rh = vw / (A * vh); }
  const x0 = clamp(cx - rw / 2, 0, 1 - rw), y0 = (1 - rh) / 2;
  ctx.save();
  // 그림자 + 틀
  ctx.fillStyle = INK;
  roundRectPath(ctx, x + h * 0.012, y + h * 0.016, w, h, r);
  ctx.fill();
  roundRectPath(ctx, x, y, w, h, r);
  ctx.save();
  ctx.clip();
  ctx.fillStyle = '#2B2540';
  ctx.fillRect(x, y, w, h);
  if (video && video.videoWidth && !debug) {
    const sx = (mirror ? 1 - x0 - rw : x0) * vw, sy = y0 * vh;
    if (mirror) {
      ctx.translate(x + w, y);
      ctx.scale(-1, 1);
      ctx.drawImage(video, sx, sy, rw * vw, rh * vh, 0, 0, w, h);
    } else {
      ctx.drawImage(video, sx, sy, rw * vw, rh * vh, x, y, w, h);
    }
  }
  ctx.restore();
  // 관절
  if (pose) {
    ctx.save();
    roundRectPath(ctx, x, y, w, h, r);
    ctx.clip();
    const to = p => [x + ((p.x - x0) / rw) * w, y + ((p.y - y0) / rh) * h];
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(3, h * 0.012);
    ctx.beginPath();
    for (const [a, b] of POSE_BONES) {
      const pa = pose.lm[a], pb = pose.lm[b];
      if (pa.v < 0.4 || pb.v < 0.4) continue;
      const A2 = to(pa), B2 = to(pb);
      ctx.moveTo(A2[0], A2[1]);
      ctx.lineTo(B2[0], B2[1]);
    }
    ctx.stroke();
    ctx.restore();
  }
  // 판정 빛
  if (glow) {
    ctx.save();
    roundRectPath(ctx, x, y, w, h, r);
    ctx.lineWidth = Math.max(6, h * 0.03);
    ctx.strokeStyle = glow;
    ctx.stroke();
    ctx.restore();
  }
  roundRectPath(ctx, x, y, w, h, r);
  ctx.lineWidth = Math.max(4, h * 0.012);
  ctx.strokeStyle = INK;
  ctx.stroke();
  if (label) {
    const fs = Math.max(14, h * 0.05);
    ctx.font = `${fs}px 'Black Han Sans', sans-serif`;
    const tw = ctx.measureText(label).width + fs * 1.1;
    roundRectPath(ctx, x + fs * 0.5, y + fs * 0.5, tw, fs * 1.5, fs * 0.4);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillText(label, x + fs * 1.05, y + fs * 1.28);
  }
  ctx.restore();
  return { x0, y0, rw, rh };
}

export const JUDGE_STYLE = {
  perfect: { text: 'PERFECT', color: '#FFD400' },
  great: { text: 'GREAT', color: '#5BE7FF' },
  good: { text: 'GOOD', color: '#1FCB7B' },
  miss: { text: 'MISS', color: '#B8B5C9' },
};

/** 판정 글씨 (튀어나왔다가 사라짐) */
export function drawJudge(ctx, x, y, size, j, age) {
  const st = JUDGE_STYLE[j];
  if (!st || age > 0.6) return;
  const pop = age < 0.08 ? 0.6 + (age / 0.08) * 0.6 : 1.2 - Math.min(0.2, (age - 0.08) * 1.5);
  ctx.save();
  ctx.globalAlpha = clamp(1 - (age - 0.4) / 0.2, 0, 1);
  strokeText(ctx, st.text, x, y - age * size * 0.6, { size: size * pop, fill: st.color });
  ctx.restore();
}

/** 진행 막대 + 노래 이름 */
export function drawProgress(ctx, x, y, w, h, k, title) {
  roundRectPath(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = 'rgba(255,255,255,.18)';
  ctx.fill();
  roundRectPath(ctx, x, y, Math.max(h, w * clamp(k, 0, 1)), h, h / 2);
  ctx.fillStyle = '#FFD400';
  ctx.fill();
  if (title) strokeText(ctx, title, x, y - h * 1.6, { size: h * 2.2, fill: '#fff', font: "'Jua'", align: 'left', line: 0.2 });
}

export { NJ };

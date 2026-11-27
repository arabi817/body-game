// =============================================================
//  가위바위보 그림: 손 모양, 로봇 (모두 캔버스로 직접 그림)
// =============================================================
import { roundRectPath } from '../core/util.js';
import * as sprites from '../core/sprites.js';

const INK = '#17131F';

// 둥근 막대 하나 (손가락, 팔)
function capsule(ctx, x, y, w, len, angle, fill, lw) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  roundRectPath(ctx, -w / 2, -len, w, len + w / 2, w / 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = lw;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.restore();
}

/**
 * 손 모양 그리기
 * @param type 'rock' | 'scissors' | 'paper' | null(빈 손, 물음표)
 * @param s    손 전체 높이(픽셀)
 * @param opt  { color: 손 색, cuff: 소매 색, flip: 좌우 뒤집기, rot: 기울기 }
 */
export function drawHandSign(ctx, x, y, s, type, { color = '#FFF1DE', cuff = '#2EC4FF', flip = false, rot = 0 } = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  if (flip) ctx.scale(-1, 1);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const u = s;
  const lw = u * 0.045;
  const fw = u * 0.14;
  if (!type) {
    // 손이 안 보일 때: 점선 손 테두리 + 물음표
    ctx.setLineDash([u * 0.06, u * 0.05]);
    ctx.strokeStyle = 'rgba(255,255,255,.7)';
    ctx.lineWidth = lw;
    roundRectPath(ctx, -u * 0.3, -u * 0.35, u * 0.6, u * 0.8, u * 0.2);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.font = `${u * 0.45}px 'Black Han Sans', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (flip) ctx.scale(-1, 1);
    ctx.fillText('?', 0, u * 0.06);
    ctx.restore();
    return;
  }
  const xs = [-0.22, -0.075, 0.075, 0.22].map(v => v * u);
  const lens = [0.44, 0.48, 0.44, 0.35].map(v => v * u);
  const ext = type === 'paper' ? [1, 1, 1, 1] : type === 'scissors' ? [1, 1, 0, 0] : [0, 0, 0, 0];
  const spread = type === 'paper' ? [-0.24, -0.08, 0.08, 0.24] : type === 'scissors' ? [-0.2, 0.16, 0, 0] : [0, 0, 0, 0];
  // 펼친 손가락 (손바닥 뒤)
  for (let i = 0; i < 4; i++) {
    if (ext[i]) capsule(ctx, xs[i], u * 0.02, fw, lens[i], spread[i], color, lw);
  }
  // 펼친 엄지 (보)
  if (type === 'paper') capsule(ctx, -u * 0.26, u * 0.2, fw * 1.05, u * 0.3, -1.05, color, lw);
  // 소매
  roundRectPath(ctx, -u * 0.25, u * 0.38, u * 0.5, u * 0.2, u * 0.05);
  ctx.fillStyle = cuff;
  ctx.fill();
  ctx.lineWidth = lw;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // 손바닥
  roundRectPath(ctx, -u * 0.31, -u * 0.06, u * 0.62, u * 0.5, u * 0.16);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.stroke();
  // 접은 손가락 마디
  for (let i = 0; i < 4; i++) {
    if (ext[i]) continue;
    roundRectPath(ctx, xs[i] - fw / 2, -u * 0.1, fw, u * 0.17, fw / 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.stroke();
  }
  // 접은 엄지 (주먹, 가위)
  if (type !== 'paper') {
    roundRectPath(ctx, -u * 0.3, u * 0.07, u * (type === 'scissors' ? 0.5 : 0.4), u * 0.13, u * 0.065);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.stroke();
  }
  // 손바닥 주름 하나 (손 느낌)
  ctx.lineWidth = lw * 0.6;
  ctx.beginPath();
  ctx.moveTo(u * 0.05, u * 0.3);
  ctx.quadraticCurveTo(u * 0.16, u * 0.26, u * 0.2, u * 0.16);
  ctx.stroke();
  ctx.restore();
}

export const HAND_NAME = { rock: '바위', scissors: '가위', paper: '보' };

/**
 * 로봇 그리기
 * @param x, y  로봇 발밑 가운데
 * @param s     로봇 키(픽셀)
 * @param st    { mood, t(초), hand, handUp(0~1), shake(0~1), flags: null | { up: 'red'|'blue'|null } , face: 1|-1 바라보는 쪽 }
 *   mood: idle | think | happy | sad | dizzy | surprise | smug
 */
export function drawRobot(ctx, x, y, s, st = {}) {
  const { mood = 'idle', t = 0, hand = null, handUp = 0, shake = 0, flags = null, face = -1 } = st;
  ctx.save();
  const bob = Math.sin(t * 2.4) * s * 0.012 + (mood === 'happy' ? Math.abs(Math.sin(t * 9)) * -s * 0.03 : 0);
  const tilt = mood === 'sad' ? 0.06 * face * -1 : mood === 'dizzy' ? Math.sin(t * 6) * 0.08 : 0;
  ctx.translate(x, y + bob);
  ctx.rotate(tilt);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const lw = s * 0.016;
  ctx.strokeStyle = INK;
  ctx.lineWidth = lw;

  // 떠 있는 받침
  ctx.fillStyle = 'rgba(46,196,255,.35)';
  ctx.beginPath();
  ctx.ellipse(0, -s * 0.02, s * 0.22, s * 0.035, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#C9D6E2';
  roundRectPath(ctx, -s * 0.13, -s * 0.09, s * 0.26, s * 0.06, s * 0.03);
  ctx.fill();
  ctx.stroke();

  // 팔 (어깨에서)
  const shoulderY = -s * 0.34;
  const armColor = '#DDE6EE';
  const arms = [-1, 1];
  for (const side of arms) {
    const isHandArm = side === face; // 바라보는 쪽 팔이 손을 냄
    // 팔 각도: 0 = 위, PI = 아래 (side 쪽으로 벌어짐)
    const DOWN = Math.PI - 0.45;
    let ang;
    if (flags) {
      const up = (flags.up === 'red' && side === -1) || (flags.up === 'blue' && side === 1);
      ang = side * (up ? 0.35 : DOWN);
    } else if (isHandArm) {
      const pump = shake ? Math.sin(t * 22) * 0.28 * shake : 0;   // 가위바위보 할 때 주먹 흔들기
      const raised = Math.PI * 0.5;                                // 손을 앞으로 내밈
      ang = side * (DOWN + (raised - DOWN) * Math.max(handUp, shake ? 0.7 : 0)) + pump;
    } else {
      ang = side * (mood === 'happy' ? 0.5 + Math.sin(t * 9) * 0.3 : mood === 'sad' ? Math.PI - 0.15 : DOWN);
    }
    const len = s * 0.26;
    const sx = side * s * 0.24;
    capsule(ctx, sx, shoulderY, s * 0.075, len, ang, armColor, lw);
    // 팔 끝
    const hx = sx + Math.sin(ang) * len, hy = shoulderY - Math.cos(ang) * len;
    if (flags) {
      const color = side === -1 ? '#FF4747' : '#2F7BFF';
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(ang);
      ctx.strokeStyle = INK;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(0, s * 0.03);
      ctx.lineTo(0, -s * 0.2);
      ctx.stroke();
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.2);
      ctx.lineTo(side * s * 0.14, -s * 0.16);
      ctx.lineTo(0, -s * 0.11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (isHandArm && hand) {
      drawHandSign(ctx, hx, hy - s * 0.02, s * 0.3, hand, { color: '#EEF3F8', cuff: '#FFD400', flip: side === 1, rot: ang * 0.3 });
    } else {
      ctx.fillStyle = '#EEF3F8';
      ctx.beginPath();
      ctx.arc(hx, hy, s * 0.055, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // 몸통
  roundRectPath(ctx, -s * 0.25, -s * 0.42, s * 0.5, s * 0.34, s * 0.08);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.stroke();
  roundRectPath(ctx, -s * 0.14, -s * 0.34, s * 0.28, s * 0.14, s * 0.035);
  ctx.fillStyle = '#2B2540';
  ctx.fill();
  ctx.stroke();
  // 가슴 불빛 (기분 따라 색)
  const light = mood === 'happy' || mood === 'smug' ? '#2BE38A' : mood === 'sad' || mood === 'dizzy' ? '#FF5A7A' : '#5BE7FF';
  for (let i = 0; i < 3; i++) {
    const on = Math.floor(t * 4 + i) % 3 === 0;
    ctx.fillStyle = on ? light : 'rgba(255,255,255,.2)';
    ctx.beginPath();
    ctx.arc(-s * 0.07 + i * s * 0.07, -s * 0.27, s * 0.02, 0, Math.PI * 2);
    ctx.fill();
  }

  // 머리
  const hy0 = -s * 0.86, hh = s * 0.42, hw = s * 0.62;
  // 머리 그림 파일이 있으면 (기분에 따라 -happy, -sad)
  const headPic = sprites.first(mood === 'happy' ? 'rps-robot-head-happy' : mood === 'sad' || mood === 'dizzy' ? 'rps-robot-head-sad' : '', 'rps-robot-head');
  if (headPic) {
    sprites.draw(ctx, headPic, 0, hy0 + hh / 2 - s * 0.03, hw * 1.3, hh * 1.5);
    ctx.restore();
    return;
  }
  // 안테나
  ctx.beginPath();
  ctx.moveTo(0, hy0);
  ctx.lineTo(0, hy0 - s * 0.09);
  ctx.stroke();
  ctx.fillStyle = Math.floor(t * 2) % 2 ? '#FF3D8B' : '#FF8FB8';
  ctx.beginPath();
  ctx.arc(0, hy0 - s * 0.11, s * 0.035, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // 귀
  for (const side of [-1, 1]) {
    roundRectPath(ctx, side * hw / 2 - (side > 0 ? 0 : s * 0.05), hy0 + hh * 0.32, s * 0.05, hh * 0.36, s * 0.02);
    ctx.fillStyle = '#FFD400';
    ctx.fill();
    ctx.stroke();
  }
  roundRectPath(ctx, -hw / 2, hy0, hw, hh, s * 0.1);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.stroke();
  // 얼굴 화면
  const fx = -hw / 2 + s * 0.06, fy = hy0 + s * 0.06, fw2 = hw - s * 0.12, fh = hh - s * 0.12;
  roundRectPath(ctx, fx, fy, fw2, fh, s * 0.06);
  ctx.fillStyle = '#1D1830';
  ctx.fill();
  drawRobotFace(ctx, 0, fy + fh / 2, s, mood, t, face);
  ctx.restore();
}

function drawRobotFace(ctx, cx, cy, s, mood, t, face) {
  ctx.save();
  ctx.strokeStyle = '#5BE7FF';
  ctx.fillStyle = '#5BE7FF';
  ctx.lineWidth = s * 0.022;
  ctx.lineCap = 'round';
  ctx.shadowColor = 'rgba(91,231,255,.7)';
  ctx.shadowBlur = s * 0.03;
  const ex = s * 0.11, ey = cy - s * 0.02, look = face * s * 0.015;
  const blink = mood === 'idle' && (t % 3.2) < 0.12;
  const eye = side => {
    const x = side * ex + look, y = ey;
    ctx.beginPath();
    if (mood === 'happy' || mood === 'smug') {
      if (mood === 'smug' && side === face) { ctx.moveTo(x - s * 0.04, y); ctx.lineTo(x + s * 0.04, y); }
      else { ctx.moveTo(x - s * 0.045, y + s * 0.015); ctx.quadraticCurveTo(x, y - s * 0.05, x + s * 0.045, y + s * 0.015); }
      ctx.stroke();
    } else if (mood === 'sad') {
      ctx.moveTo(x - s * 0.045, y - s * 0.01);
      ctx.lineTo(x + s * 0.045, y - s * 0.01);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x + side * -s * 0.02, y + s * 0.01);
      ctx.lineTo(x + side * -s * 0.02, y + s * 0.05 + Math.sin(t * 8) * s * 0.01);
      ctx.stroke();
    } else if (mood === 'dizzy') {
      for (let a = 0; a < Math.PI * 4; a += 0.3) {
        const r = s * 0.004 * a;
        const px = x + Math.cos(a + t * 8) * r, py = y + Math.sin(a + t * 8) * r;
        if (a === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.stroke();
    } else if (mood === 'surprise') {
      ctx.arc(x, y, s * 0.04, 0, Math.PI * 2);
      ctx.stroke();
    } else if (blink) {
      ctx.moveTo(x - s * 0.035, y);
      ctx.lineTo(x + s * 0.035, y);
      ctx.stroke();
    } else {
      const lookUp = mood === 'think' ? -s * 0.025 : 0;
      roundRectPath(ctx, x - s * 0.028, y - s * 0.04 + lookUp, s * 0.056, s * 0.08, s * 0.028);
      ctx.fill();
    }
  };
  eye(-1);
  eye(1);
  // 입
  const my = cy + s * 0.07;
  ctx.beginPath();
  if (mood === 'happy' || mood === 'smug') {
    ctx.moveTo(-s * 0.07, my - s * 0.01);
    ctx.quadraticCurveTo(0, my + s * 0.06, s * 0.07, my - s * 0.01);
    ctx.stroke();
  } else if (mood === 'sad') {
    ctx.moveTo(-s * 0.05, my + s * 0.025);
    ctx.quadraticCurveTo(0, my - s * 0.02, s * 0.05, my + s * 0.025);
    ctx.stroke();
  } else if (mood === 'surprise') {
    ctx.arc(0, my + s * 0.01, s * 0.022, 0, Math.PI * 2);
    ctx.stroke();
  } else if (mood === 'think') {
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(-s * 0.04 + i * s * 0.04, my, s * 0.008 + (Math.floor(t * 3) % 3 === i ? s * 0.006 : 0), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (mood === 'dizzy') {
    ctx.moveTo(-s * 0.05, my);
    for (let i = 1; i <= 4; i++) ctx.lineTo(-s * 0.05 + i * s * 0.025, my + (i % 2 ? s * 0.015 : -s * 0.015));
    ctx.stroke();
  } else {
    ctx.moveTo(-s * 0.04, my);
    ctx.lineTo(s * 0.04, my);
    ctx.stroke();
  }
  ctx.restore();
}

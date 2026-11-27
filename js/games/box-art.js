// =============================================================
//  권투 그림: 링, 권투 장갑, 곰 복서(정면, 옆모습), 효과
//  (모두 캔버스로 직접 그림. 나중에 그림 파일로 바꾸기 쉽게 따로 모아 둠)
// =============================================================
import { roundRectPath, clamp } from '../core/util.js';
import * as sprites from '../core/sprites.js';

const INK = '#17131F';
const FUR = '#B07A45';
const FUR_DARK = '#8A5A2E';
const MUZZLE = '#F2D7B0';

/** 경기장 바닥, 조명, 링 줄 */
export function drawRingBg(ctx, w, h, now, divider = false) {
  if (sprites.drawBg(ctx, 'bg-box', w, h)) {
    if (divider) {
      ctx.strokeStyle = 'rgba(255,255,255,.3)';
      ctx.setLineDash([h * 0.03, h * 0.025]);
      ctx.lineWidth = h * 0.006;
      ctx.beginPath();
      ctx.moveTo(w / 2, h * 0.12);
      ctx.lineTo(w / 2, h);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    return;
  }
  ctx.save();
  // 남색 벽
  ctx.fillStyle = '#141B45';
  ctx.fillRect(-20, -20, w + 40, h + 40);
  // 천장 조명 3개와 아래로 비추는 빛 (빛은 천천히 흔들려요)
  const lamps = [0.18, 0.5, 0.82].map(f => w * f);
  ctx.save();
  ctx.globalAlpha = 0.08;
  ctx.fillStyle = '#FFFFFF';
  lamps.forEach((x, k) => {
    const sway = Math.sin(now * 0.6 + k) * w * 0.03;
    ctx.beginPath();
    ctx.moveTo(x - h * 0.05, h * 0.125);
    ctx.lineTo(x + h * 0.05, h * 0.125);
    ctx.lineTo(x + sway + w * 0.11, h * 0.72);
    ctx.lineTo(x + sway - w * 0.11, h * 0.72);
    ctx.closePath();
    ctx.fill();
  });
  ctx.restore();
  // 관객 (머리가 살짝 들썩여요)
  ctx.fillStyle = '#222A5C';
  ctx.fillRect(-20, h * 0.34, w + 40, h * 0.4);
  const heads = Math.ceil(w / (h * 0.12)) + 1;
  for (let i = 0; i < heads; i++) {
    const x = (i + 0.3) * (w / (heads - 1)) - w * 0.02;
    const r = h * (0.055 + ((i * 7) % 5) * 0.006);
    const y = h * (0.33 + ((i * 3) % 4) * 0.008) + Math.sin(now * 2.2 + i * 1.7) * h * 0.004;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // 조명 갓 (관객 앞에 그려도 위쪽이라 안 겹쳐요)
  ctx.lineJoin = 'round';
  for (const x of lamps) {
    ctx.strokeStyle = INK;
    ctx.lineWidth = h * 0.008;
    ctx.beginPath();
    ctx.moveTo(x, -h * 0.01);
    ctx.lineTo(x, h * 0.05);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, h * 0.125, h * 0.08, Math.PI, 0);
    ctx.closePath();
    ctx.fillStyle = '#2A3166';
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, h * 0.125, h * 0.052, Math.PI, 0);
    ctx.closePath();
    ctx.fillStyle = '#FFD54A';
    ctx.fill();
  }
  // 링 바닥
  ctx.fillStyle = '#1FA6FF';
  ctx.fillRect(-20, h * 0.72, w + 40, h * 0.3);
  ctx.strokeStyle = INK;
  ctx.lineWidth = h * 0.008;
  ctx.beginPath();
  ctx.moveTo(-20, h * 0.72);
  ctx.lineTo(w + 20, h * 0.72);
  ctx.stroke();
  // 링 줄 (빨강, 하양, 파랑)과 양 끝 기둥
  const pw = h * 0.07, posts = [w * 0.012 + pw / 2, w * 0.988 - pw / 2];
  ['#FF4747', '#FFFFFF', '#2F7BFF'].forEach((c, k) => {
    const y = h * (0.445 + k * 0.095);
    ctx.lineCap = 'butt';
    ctx.strokeStyle = INK;
    ctx.lineWidth = h * 0.028;
    ctx.beginPath();
    ctx.moveTo(posts[0], y);
    ctx.lineTo(posts[1], y);
    ctx.stroke();
    ctx.strokeStyle = c;
    ctx.lineWidth = h * 0.016;
    ctx.stroke();
  });
  for (const x of posts) {
    roundRectPath(ctx, x - pw / 2, h * 0.37, pw, h * 0.355, h * 0.016);
    ctx.fillStyle = '#FF4747';
    ctx.fill();
    ctx.lineWidth = h * 0.008;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
  ctx.restore();
  if (divider) {
    ctx.strokeStyle = 'rgba(255,255,255,.3)';
    ctx.setLineDash([h * 0.03, h * 0.025]);
    ctx.lineWidth = h * 0.006;
    ctx.beginPath();
    ctx.moveTo(w / 2, h * 0.12);
    ctx.lineTo(w / 2, h);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

/** 권투 장갑 (left = 좌우 뒤집기, front = 정면으로 날아오는 모습) */
export function drawGlove(ctx, x, y, s, color, left = false, front = false) {
  // 장갑 그림 파일: 파랑(2P, 곰)은 box-glove-blue, 없으면 빨강 그림
  const blue = /^#2f7bff$/i.test(color) || /^rgb\(35,92,191\)$/.test(color);
  const pic = sprites.first(blue ? 'box-glove-blue' : 'box-glove', 'box-glove');
  if (pic && sprites.draw(ctx, pic, x, y + s * 0.1, s * 1.75, s * 1.75, { flip: left })) return;
  ctx.save();
  ctx.translate(x, y);
  if (left) ctx.scale(-1, 1);
  ctx.lineJoin = 'round';
  ctx.lineWidth = s * 0.12;
  ctx.strokeStyle = INK;
  roundRectPath(ctx, -s * 0.45, s * 0.45, s * 0.9, s * 0.45, s * 0.12);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(0, 0, s * 0.7, s * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(s * 0.52, s * 0.18, s * 0.22, s * 0.3, -0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.4)';
  ctx.beginPath();
  ctx.ellipse(-s * 0.25, -s * 0.28, s * 0.22, s * 0.12, -0.5, 0, Math.PI * 2);
  ctx.fill();
  if (front) {
    ctx.strokeStyle = 'rgba(23,19,31,.5)';
    ctx.lineWidth = s * 0.06;
    ctx.beginPath();
    for (const dx of [-0.25, 0.05]) { ctx.moveTo(dx * s, -s * 0.45); ctx.quadraticCurveTo(dx * s + s * 0.08, -s * 0.1, dx * s, s * 0.2); }
    ctx.stroke();
  }
  ctx.restore();
}

/** 팡! 별 모양 */
export function drawBurst(ctx, x, y, r, color) {
  ctx.beginPath();
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2, rr = i % 2 ? r * 0.5 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = r * 0.06;
  ctx.stroke();
}

/** 하트 (맷집) */
export function drawHeart(ctx, x, y, s, full) {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(0, s * 0.9);
  ctx.bezierCurveTo(-s * 1.4, -s * 0.1, -s * 0.7, -s * 1.1, 0, -s * 0.4);
  ctx.bezierCurveTo(s * 0.7, -s * 1.1, s * 1.4, -s * 0.1, 0, s * 0.9);
  ctx.closePath();
  ctx.fillStyle = full ? '#FF3D8B' : 'rgba(255,255,255,.25)';
  ctx.fill();
  ctx.lineWidth = s * 0.18;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.restore();
}

/** 체력 막대 */
export function drawHpBar(ctx, x, y, w, h, k, color, label, alignRight = false) {
  ctx.save();
  roundRectPath(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = 'rgba(23,19,31,.7)';
  ctx.fill();
  const f = clamp(k, 0, 1);
  if (f > 0) {
    ctx.save();
    roundRectPath(ctx, x, y, w, h, h / 2);
    ctx.clip();
    ctx.fillStyle = f > 0.3 ? color : '#FFD400';
    if (alignRight) ctx.fillRect(x + w * (1 - f), y, w * f, h);
    else ctx.fillRect(x, y, w * f, h);
    ctx.restore();
  }
  roundRectPath(ctx, x, y, w, h, h / 2);
  ctx.lineWidth = Math.max(3, h * 0.16);
  ctx.strokeStyle = INK;
  ctx.stroke();
  if (label) {
    ctx.font = `${h * 0.72}px 'Black Han Sans', sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = alignRight ? 'right' : 'left';
    ctx.lineWidth = h * 0.18;
    ctx.strokeStyle = INK;
    ctx.fillStyle = '#fff';
    const tx = alignRight ? x + w - h * 0.5 : x + h * 0.5;
    ctx.strokeText(label, tx, y + h * 0.55);
    ctx.fillText(label, tx, y + h * 0.55);
  }
  ctx.restore();
}

// 곰 얼굴 (정면) — mood: idle | angry | hurt | ko | happy
function bearHead(ctx, s, mood, t) {
  ctx.lineWidth = s * 0.018;
  ctx.strokeStyle = INK;
  // 귀
  for (const sx of [-1, 1]) {
    ctx.fillStyle = FUR;
    ctx.beginPath();
    ctx.arc(sx * s * 0.15, -s * 0.17, s * 0.075, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#E8A0A0';
    ctx.beginPath();
    ctx.arc(sx * s * 0.15, -s * 0.17, s * 0.035, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = FUR;
  ctx.beginPath();
  ctx.arc(0, 0, s * 0.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // 머리띠
  ctx.fillStyle = '#FF4747';
  ctx.beginPath();
  ctx.ellipse(0, -s * 0.1, s * 0.2, s * 0.05, 0, Math.PI, Math.PI * 2);
  ctx.lineTo(s * 0.2, -s * 0.07);
  ctx.ellipse(0, -s * 0.07, s * 0.2, s * 0.04, 0, 0, Math.PI, true);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // 주둥이
  ctx.fillStyle = MUZZLE;
  ctx.beginPath();
  ctx.ellipse(0, s * 0.07, s * 0.1, s * 0.075, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.ellipse(0, s * 0.04, s * 0.035, s * 0.024, 0, 0, Math.PI * 2);
  ctx.fill();
  // 눈과 눈썹
  ctx.lineWidth = s * 0.016;
  ctx.lineCap = 'round';
  for (const sx of [-1, 1]) {
    const ex = sx * s * 0.075, ey = -s * 0.02;
    ctx.beginPath();
    if (mood === 'ko') {
      ctx.moveTo(ex - s * 0.025, ey - s * 0.025); ctx.lineTo(ex + s * 0.025, ey + s * 0.025);
      ctx.moveTo(ex + s * 0.025, ey - s * 0.025); ctx.lineTo(ex - s * 0.025, ey + s * 0.025);
      ctx.stroke();
    } else if (mood === 'hurt') {
      ctx.moveTo(ex - sx * s * 0.025, ey - s * 0.02); ctx.lineTo(ex + sx * s * 0.02, ey); ctx.lineTo(ex - sx * s * 0.025, ey + s * 0.02);
      ctx.stroke();
    } else if (mood === 'happy') {
      ctx.moveTo(ex - s * 0.025, ey + s * 0.01); ctx.quadraticCurveTo(ex, ey - s * 0.03, ex + s * 0.025, ey + s * 0.01);
      ctx.stroke();
    } else {
      ctx.fillStyle = INK;
      ctx.arc(ex, ey, s * 0.02, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(ex + s * 0.007, ey - s * 0.007, s * 0.007, 0, Math.PI * 2);
      ctx.fill();
    }
    if (mood === 'angry' || mood === 'idle') {
      // 눈썹: 화나면 안쪽(가운데 쪽) 끝이 내려가요
      const inner = mood === 'angry' ? -0.03 : -0.05, outer = mood === 'angry' ? -0.062 : -0.054;
      ctx.beginPath();
      ctx.moveTo(ex - sx * s * 0.032, ey + inner * s);
      ctx.lineTo(ex + sx * s * 0.034, ey + outer * s);
      ctx.stroke();
    }
  }
  // 입
  ctx.beginPath();
  if (mood === 'happy' || mood === 'idle') { ctx.moveTo(-s * 0.03, s * 0.1); ctx.quadraticCurveTo(0, s * 0.13, s * 0.03, s * 0.1); }
  else if (mood === 'hurt' || mood === 'ko') { ctx.ellipse(0, s * 0.11, s * 0.02, s * 0.015 + (mood === 'hurt' ? Math.abs(Math.sin(t * 20)) * s * 0.01 : 0), 0, 0, Math.PI * 2); }
  else { ctx.moveTo(-s * 0.03, s * 0.115); ctx.lineTo(s * 0.03, s * 0.115); }
  ctx.stroke();
}

/**
 * 곰 복서 (정면, 상대 선수). cx, by = 허리 가운데, s = 크기
 * st: { mood, guard(0~1: 장갑으로 얼굴 가림), windup(-1|0|1: 그쪽 주먹을 뒤로), strike({side,k}), hurt(0~1), ko(0~1), t }
 */
export function drawBearFront(ctx, cx, by, s, st = {}) {
  const { mood = 'idle', guard = 1, windup = 0, strike = null, hurt = 0, ko = 0, t = 0, glove = '#2F7BFF', trunks = '#2F7BFF' } = st;
  ctx.save();
  const bob = Math.sin(t * 4) * s * 0.008;
  ctx.translate(cx + Math.sin(t * 40) * hurt * s * 0.02, by + bob + ko * s * 0.25);
  ctx.rotate(ko * 0.35 + hurt * 0.05);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = s * 0.018;
  // 몸
  ctx.fillStyle = FUR;
  ctx.beginPath();
  ctx.moveTo(-s * 0.3, -s * 0.52);
  ctx.quadraticCurveTo(0, -s * 0.6, s * 0.3, -s * 0.52);
  ctx.lineTo(s * 0.26, 0);
  ctx.lineTo(-s * 0.26, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = MUZZLE;
  ctx.beginPath();
  ctx.ellipse(0, -s * 0.25, s * 0.15, s * 0.18, 0, 0, Math.PI * 2);
  ctx.fill();
  // 반바지 띠
  ctx.fillStyle = trunks;
  ctx.fillRect(-s * 0.26, -s * 0.06, s * 0.52, s * 0.06);
  ctx.strokeRect(-s * 0.26, -s * 0.06, s * 0.52, s * 0.06);
  // 장갑 위치
  const G = side => {
    const guardPos = [side * s * 0.11, -s * 0.66];
    const downPos = [side * s * 0.33, -s * 0.28 + Math.sin(t * 5 + side) * s * 0.015];
    let p = [guardPos[0] * guard + downPos[0] * (1 - guard), guardPos[1] * guard + downPos[1] * (1 - guard)];
    let size = s * 0.12;
    if (windup === side) { p = [side * s * 0.4, -s * 0.62]; size *= 0.85; }
    return { p, size };
  };
  // 팔과 장갑 (치는 주먹은 맨 앞에 따로)
  for (const side of [-1, 1]) {
    if (strike && strike.side === side) continue;
    const { p, size } = G(side);
    ctx.strokeStyle = INK;
    ctx.lineWidth = s * 0.09;
    ctx.beginPath();
    ctx.moveTo(side * s * 0.26, -s * 0.5);
    ctx.lineTo(p[0], p[1]);
    ctx.stroke();
    ctx.strokeStyle = FUR_DARK;
    ctx.lineWidth = s * 0.06;
    ctx.stroke();
    if (guard < 0.5 || windup === side) drawGlove(ctx, p[0], p[1], size, glove, side < 0);
  }
  // 머리
  ctx.save();
  ctx.translate(0, -s * 0.78);
  const facePic = sprites.first(ko > 0 || hurt > 0.3 ? 'box-bear-face-hurt' : '', 'box-bear-face');
  if (!facePic || !sprites.draw(ctx, facePic, 0, -s * 0.04, s * 0.56, s * 0.56)) bearHead(ctx, s, ko > 0 ? 'ko' : hurt > 0.3 ? 'hurt' : mood, t);
  ctx.restore();
  // 가드 중이면 장갑이 얼굴 앞
  if (guard >= 0.5) {
    for (const side of [-1, 1]) {
      if (windup === side || (strike && strike.side === side)) continue;
      const { p, size } = G(side);
      drawGlove(ctx, p[0], p[1], size * 1.1, glove, side < 0);
    }
  }
  // 날아오는 주먹 (화면 쪽으로 커짐)
  if (strike) {
    const k = clamp(strike.k, 0, 1);
    drawGlove(ctx, strike.side * s * 0.1 * (1 - k), -s * 0.6 + k * s * 0.15, s * 0.12 * (1 + k * 3.2), glove, strike.side < 0, true);
  }
  ctx.restore();
}

/**
 * 곰 복서 (옆모습, 2인 대결). x, by = 발밑 가운데, facing: 1 = 오른쪽 보기, -1 = 왼쪽 보기
 * st: { punch(0~1, 뻗은 정도), hand(0|1: 앞손/뒷손), hurt(0~1), ko(0~1), t, color }
 */
export function drawBearSide(ctx, x, by, s, facing, st = {}) {
  const { punch = 0, hand = 0, hurt = 0, ko = 0, t = 0, color = '#FF4747' } = st;
  ctx.save();
  ctx.translate(x, by);
  ctx.scale(facing, 1);
  ctx.rotate(-hurt * 0.18 - ko * 1.1);
  ctx.translate(-hurt * s * 0.05, Math.abs(Math.sin(t * 6)) * -s * 0.015);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = s * 0.02;
  const reach = s * 0.42 * punch;
  const shoulder = [s * 0.04, -s * 0.6];
  const glovePos = h => (h === hand ? [s * (h ? 0.18 : 0.3) + reach, -s * 0.66] : [s * (h ? 0.16 : 0.28), -s * (h ? 0.64 : 0.7)]);
  // 뒷손 (몸 뒤)
  const back = glovePos(1);
  ctx.strokeStyle = INK;
  ctx.lineWidth = s * 0.08;
  ctx.beginPath(); ctx.moveTo(shoulder[0] - s * 0.04, shoulder[1]); ctx.lineTo(back[0], back[1]); ctx.stroke();
  ctx.strokeStyle = FUR_DARK; ctx.lineWidth = s * 0.055; ctx.stroke();
  drawGlove(ctx, back[0], back[1], s * 0.11, shade(color));
  // 다리
  ctx.strokeStyle = INK;
  ctx.lineWidth = s * 0.1;
  ctx.beginPath();
  ctx.moveTo(-s * 0.05, -s * 0.12); ctx.lineTo(-s * 0.14, 0);
  ctx.moveTo(s * 0.06, -s * 0.12); ctx.lineTo(s * 0.16, 0);
  ctx.stroke();
  ctx.strokeStyle = FUR; ctx.lineWidth = s * 0.07; ctx.stroke();
  // 몸통
  ctx.strokeStyle = INK;
  ctx.lineWidth = s * 0.02;
  ctx.fillStyle = FUR;
  roundRectPath(ctx, -s * 0.15, -s * 0.66, s * 0.3, s * 0.56, s * 0.12);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = color;
  roundRectPath(ctx, -s * 0.155, -s * 0.24, s * 0.31, s * 0.14, s * 0.04);
  ctx.fill();
  ctx.stroke();
  // 머리 (옆모습)
  const hy = -s * 0.8;
  ctx.fillStyle = FUR;
  ctx.beginPath(); ctx.arc(-s * 0.05, hy - s * 0.15, s * 0.06, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(0, hy, s * 0.17, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = MUZZLE;
  ctx.beginPath(); ctx.ellipse(s * 0.14, hy + s * 0.055, s * 0.085, s * 0.062, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = INK;
  ctx.beginPath(); ctx.ellipse(s * 0.218, hy + s * 0.03, s * 0.022, s * 0.018, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = color;
  ctx.fillRect(-s * 0.17, hy - s * 0.11, s * 0.31, s * 0.045);
  ctx.strokeRect(-s * 0.17, hy - s * 0.11, s * 0.31, s * 0.045);
  // 눈
  const ex = s * 0.08, ey = hy - s * 0.02;
  ctx.lineWidth = s * 0.02;
  if (ko > 0) {
    ctx.beginPath(); ctx.moveTo(ex - s * 0.025, ey - s * 0.025); ctx.lineTo(ex + s * 0.025, ey + s * 0.025); ctx.moveTo(ex + s * 0.025, ey - s * 0.025); ctx.lineTo(ex - s * 0.025, ey + s * 0.025); ctx.stroke();
  } else if (hurt > 0.3) {
    ctx.beginPath(); ctx.moveTo(ex - s * 0.02, ey - s * 0.025); ctx.lineTo(ex + s * 0.02, ey); ctx.lineTo(ex - s * 0.02, ey + s * 0.025); ctx.stroke();
  } else {
    ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(ex, ey, s * 0.024, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(ex + s * 0.008, ey - s * 0.008, s * 0.008, 0, Math.PI * 2); ctx.fill();
    // 화난 눈썹
    ctx.beginPath(); ctx.moveTo(ex - s * 0.035, ey - s * 0.05); ctx.lineTo(ex + s * 0.035, ey - s * 0.03); ctx.stroke();
  }
  // 앞손 (몸 앞)
  const front = glovePos(0);
  ctx.strokeStyle = INK;
  ctx.lineWidth = s * 0.08;
  ctx.beginPath(); ctx.moveTo(shoulder[0], shoulder[1]); ctx.lineTo(front[0], front[1]); ctx.stroke();
  ctx.strokeStyle = FUR_DARK; ctx.lineWidth = s * 0.055; ctx.stroke();
  drawGlove(ctx, front[0], front[1], s * 0.12, color);
  ctx.restore();
}

function shade(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * 0.75), g = Math.round(((n >> 8) & 255) * 0.75), b = Math.round((n & 255) * 0.75);
  return `rgb(${r},${g},${b})`;
}

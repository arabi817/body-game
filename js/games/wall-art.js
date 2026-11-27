// =============================================================
//  벽 통과 그림: 포즈 구멍 모양, 벽 그리기
// -------------------------------------------------------------
//  포즈 좌표 단위: 키 = 1, 발바닥 가운데 = (0, 0), 위쪽이 음수, 화면 왼쪽이 음수
//  관절: head(머리 가운데) neck, sL sR(어깨) eL eR(팔꿈치) wL wR(손목)
//        hL hR(엉덩이) kL kR(무릎) aL aR(발목)   L = 화면 왼쪽
//  새 포즈를 넣으려면 POSES에 한 줄 추가하면 돼요. (교실에서 위험한 동작은 넣지 않아요)
// =============================================================
import { roundRectPath } from '../core/util.js';

const INK = '#17131F';

// 똑바로 선 자세 (다른 포즈는 이것을 바꿔서 만듦)
export const STAND = {
  head: [0, -0.915], neck: [0, -0.835],
  sL: [-0.115, -0.81], sR: [0.115, -0.81],
  eL: [-0.14, -0.63], eR: [0.14, -0.63],
  wL: [-0.15, -0.47], wR: [0.15, -0.47],
  hL: [-0.075, -0.5], hR: [0.075, -0.5],
  kL: [-0.075, -0.27], kR: [0.075, -0.27],
  aL: [-0.075, -0.035], aR: [0.075, -0.035],
};
const pose = (id, name, o) => ({ id, name, j: { ...STAND, ...o } });
// 좌우 뒤집기 (왼쪽 포즈 → 오른쪽 포즈)
const flip = (id, name, p) => {
  const j = {};
  for (const [k, [x, y]] of Object.entries(p.j)) {
    const kk = k.endsWith('L') ? k.slice(0, -1) + 'R' : k.endsWith('R') ? k.slice(0, -1) + 'L' : k;
    j[kk] = [-x, y];
  }
  return { id, name, j };
};

const leanL = pose('leanL', '왼쪽으로 기울이기', {
  head: [-0.13, -0.89], neck: [-0.1, -0.81], sL: [-0.2, -0.76], sR: [0.02, -0.82],
  eL: [-0.27, -0.6], wL: [-0.3, -0.45], eR: [0.06, -0.99], wR: [-0.1, -1.08],
  hL: [-0.07, -0.5], hR: [0.08, -0.5], kL: [-0.09, -0.27], aL: [-0.1, -0.035], kR: [0.09, -0.27], aR: [0.11, -0.035],
});
const flamingoL = pose('flamingoL', '한 발 들기', {
  eL: [-0.24, -0.75], wL: [-0.36, -0.7], eR: [0.24, -0.75], wR: [0.36, -0.7],
  kL: [-0.12, -0.4], aL: [-0.1, -0.24],
});
const lungeL = pose('lungeL', '옆으로 런지', {
  head: [-0.06, -0.85], neck: [-0.05, -0.77], sL: [-0.16, -0.74], sR: [0.06, -0.75],
  eL: [-0.21, -0.58], wL: [-0.23, -0.43], eR: [0.1, -0.58], wR: [0.12, -0.43],
  hL: [-0.09, -0.44], hR: [0.05, -0.44], kL: [-0.25, -0.26], aL: [-0.31, -0.035], kR: [0.13, -0.24], aR: [0.21, -0.035],
});

export const POSES = [
  pose('hurray', '만세', { eL: [-0.2, -0.98], wL: [-0.25, -1.13], eR: [0.2, -0.98], wR: [0.25, -1.13] }),
  pose('oneArm', '한 팔 번쩍', { eR: [0.15, -0.98], wR: [0.16, -1.14] }),
  pose('tpose', '양팔 벌리기', { eL: [-0.28, -0.8], wL: [-0.44, -0.8], eR: [0.28, -0.8], wR: [0.44, -0.8] }),
  leanL,
  flip('leanR', '오른쪽으로 기울이기', leanL),
  flamingoL,
  flip('flamingoR', '반대쪽 한 발 들기', flamingoL),
  pose('horse', '기마 자세', {
    head: [0, -0.84], neck: [0, -0.76], sL: [-0.12, -0.73], sR: [0.12, -0.73],
    eL: [-0.22, -0.6], wL: [-0.09, -0.57], eR: [0.22, -0.6], wR: [0.09, -0.57],
    hL: [-0.09, -0.42], hR: [0.09, -0.42], kL: [-0.22, -0.25], kR: [0.22, -0.25], aL: [-0.21, -0.035], aR: [0.21, -0.035],
  }),
  pose('hips', '허리에 손', { eL: [-0.24, -0.63], wL: [-0.1, -0.52], eR: [0.24, -0.63], wR: [0.1, -0.52] }),
  pose('star', '별 모양', {
    eL: [-0.24, -0.94], wL: [-0.36, -1.06], eR: [0.24, -0.94], wR: [0.36, -1.06],
    kL: [-0.15, -0.27], aL: [-0.22, -0.035], kR: [0.15, -0.27], aR: [0.22, -0.035],
  }),
  pose('heart', '머리 위 하트', { eL: [-0.23, -0.96], wL: [-0.03, -1.08], eR: [0.23, -0.96], wR: [0.03, -1.08] }),
  pose('muscle', '근육 자랑', { eL: [-0.28, -0.8], wL: [-0.27, -0.98], eR: [0.28, -0.8], wR: [0.27, -0.98] }),
  pose('crane', '학 다리', { eL: [-0.2, -0.98], wL: [-0.25, -1.13], eR: [0.2, -0.98], wR: [0.25, -1.13], kL: [-0.12, -0.4], aL: [-0.1, -0.24] }),
  lungeL,
  pose('squat', '반쯤 앉기', {
    head: [0, -0.79], neck: [0, -0.71], sL: [-0.115, -0.68], sR: [0.115, -0.68],
    eL: [-0.25, -0.66], wL: [-0.37, -0.68], eR: [0.25, -0.66], wR: [0.37, -0.68],
    hL: [-0.08, -0.38], hR: [0.08, -0.38], kL: [-0.15, -0.21], kR: [0.15, -0.21], aL: [-0.1, -0.035], aR: [0.1, -0.035],
  }),
  pose('clock', '시계 바늘', { eL: [-0.14, -0.98], wL: [-0.16, -1.14], eR: [0.28, -0.8], wR: [0.44, -0.8] }),
  pose('robot', '로봇 춤', { eL: [-0.28, -0.8], wL: [-0.28, -0.98], eR: [0.28, -0.8], wR: [0.28, -0.62] }),
];

/**
 * 포즈 모양(사람 모양 막대 인형)을 칠하기. 칠할 색과 굵기는 미리 ctx에 정해 두지 않아도 됨.
 * @param map  포즈 좌표 [x, y] → 캔버스 픽셀 [px, py]
 * @param Hpx  키를 캔버스 픽셀로 (팔다리 굵기 계산용)
 * @param grow 굵기 배율 (구멍을 넉넉하게 하려면 크게)
 * @param extra 모든 선에 더할 굵기(픽셀, 구멍 테두리 그릴 때)
 */
export function fillPose(ctx, J, map, Hpx, color, grow = 1, extra = 0) {
  const P = k => map(J[k]);
  ctx.save();
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const W = { arm: 0.085, leg: 0.11, torso: 0.09, head: 0.078 };
  const seg = (a, b, wid) => {
    const A = P(a), B = P(b);
    ctx.lineWidth = wid * Hpx * grow + extra;
    ctx.beginPath();
    ctx.moveTo(A[0], A[1]);
    ctx.lineTo(B[0], B[1]);
    ctx.stroke();
  };
  const dot = (a, r) => {
    const A = P(a);
    ctx.beginPath();
    ctx.arc(A[0], A[1], r * Hpx * grow + extra / 2, 0, Math.PI * 2);
    ctx.fill();
  };
  // 몸통
  const [sL, sR, hR, hL] = ['sL', 'sR', 'hR', 'hL'].map(P);
  ctx.beginPath();
  ctx.moveTo(sL[0], sL[1]);
  ctx.lineTo(sR[0], sR[1]);
  ctx.lineTo(hR[0], hR[1]);
  ctx.lineTo(hL[0], hL[1]);
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = W.torso * Hpx * grow + extra;
  ctx.stroke();
  // 목과 머리
  const nk = P('neck'), sm = [(sL[0] + sR[0]) / 2, (sL[1] + sR[1]) / 2];
  ctx.lineWidth = 0.08 * Hpx * grow + extra;
  ctx.beginPath();
  ctx.moveTo(nk[0], nk[1]);
  ctx.lineTo(sm[0], sm[1]);
  ctx.stroke();
  dot('head', W.head);
  // 팔
  for (const s of ['L', 'R']) {
    seg('s' + s, 'e' + s, W.arm);
    seg('e' + s, 'w' + s, W.arm);
    dot('w' + s, W.arm * 0.7);
  }
  // 다리
  for (const s of ['L', 'R']) {
    seg('h' + s, 'k' + s, W.leg);
    seg('k' + s, 'a' + s, W.leg * 0.92);
    dot('a' + s, W.leg * 0.55);
  }
  ctx.restore();
}

/**
 * 구멍 뚫린 벽 한 장 (캔버스). holes: [{ J, map, Hpx }]
 * 벽을 칠하고 → 구멍 둘레를 진하게 → 구멍을 투명하게 뚫음
 */
export function makeWallCanvas(w, h, holes, { grow = 1.3, palette = 0 } = {}) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const g = c.getContext('2d');
  const palettes = [
    ['#7FD6FF', '#A8E6FF', '#FFD400', '#FF8FB8'],
    ['#FFB86B', '#FFD29A', '#2EC4FF', '#FF6F91'],
    ['#9BE38A', '#C4F0B8', '#FF8A00', '#2F7BFF'],
    ['#C6A6FF', '#E2D2FF', '#FFD400', '#1FCB7B'],
  ];
  const [a, b, frame, accent] = palettes[palette % palettes.length];
  // 스펀지 블록 무늬
  g.fillStyle = a;
  g.fillRect(0, 0, w, h);
  const bs = h / 7;
  for (let y = 0; y < h + bs; y += bs) {
    const off = (Math.round(y / bs) % 2) * bs * 0.5;
    for (let x = -bs + off; x < w + bs; x += bs) {
      roundRectPath(g, x + bs * 0.06, y + bs * 0.06, bs * 0.88, bs * 0.88, bs * 0.18);
      g.fillStyle = (Math.round(x / bs) + Math.round(y / bs)) % 5 === 0 ? accent : b;
      g.globalAlpha = 0.55;
      g.fill();
      g.globalAlpha = 1;
    }
  }
  // 테두리
  g.lineWidth = h * 0.035;
  g.strokeStyle = frame;
  g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth);
  g.lineWidth = h * 0.008;
  g.strokeStyle = INK;
  g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth);
  // 구멍 둘레 (진한 테두리)
  for (const ho of holes) fillPose(g, ho.J, ho.map, ho.Hpx, INK, grow, h * 0.018);
  // 구멍 뚫기
  g.globalCompositeOperation = 'destination-out';
  for (const ho of holes) fillPose(g, ho.J, ho.map, ho.Hpx, '#000', grow);
  g.globalCompositeOperation = 'source-over';
  return c;
}

/** 구멍 안내선 (화면에 흐리게 겹쳐 보이는 '여기에 맞춰요' 모양) */
export function makeGuideCanvas(w, h, holes, grow = 1.3) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const g = c.getContext('2d');
  for (const ho of holes) fillPose(g, ho.J, ho.map, ho.Hpx, INK, grow, h * 0.012);
  for (const ho of holes) fillPose(g, ho.J, ho.map, ho.Hpx, '#FFFFFF', grow);
  return c;
}

/** 작은 막대 인형 (벽 만들기 미리보기, 포즈 이름 옆 아이콘) */
export function drawMiniPose(ctx, J, x, y, size, color = '#fff') {
  const map = p => [x + p[0] * size, y + p[1] * size];
  fillPose(ctx, J, map, size, INK, 1, size * 0.04);
  fillPose(ctx, J, map, size, color, 1);
}

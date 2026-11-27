// =============================================================
//  메롱(혀 내밀기) 찾기 — 얼굴 모델에는 혀 값이 없어서 색으로 봐요
// -------------------------------------------------------------
//  입 가운데에서 턱 쪽으로 좁은 띠를 따라 내려가며, 줄마다 '입술·혀 색'(볼 피부보다 붉은 색)인지 봐요.
//  붉은 색이 어디까지 이어지는지(아래 끝)와 턱 사이의 거리를 눈 사이 거리로 나눠서 재요.
//   - 평소: 붉은 끝 = 아랫입술 끝, 턱까지 꽤 남음
//   - 메롱: 혀가 아랫입술 아래로 나와서 붉은 끝이 턱 쪽으로 내려감 → 값이 커짐
//   - 입만 크게 벌림: 아랫입술과 턱이 같이 내려가서 값이 거의 그대로
//  얼굴 모델이 혀를 아랫입술로 착각해 입술 점이 내려가도, 입술 점 대신 색을 따라가니 괜찮아요.
//  영상은 이 계산에만 잠깐 쓰고 저장하지 않아요.
// =============================================================

const ROWS = 48, COLS = 6;
let strip = null, sg = null, patch = null, pg = null;

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })];
}

// 붉은 정도: (R - G) / 밝기 합. 너무 어두운 곳(입안, 그림자)은 null
function redOf(r, g, b) {
  const sum = r + g + b;
  if (sum < 120) return null;
  return (r - g) / sum;
}

/**
 * @param src   영상(또는 캔버스). 원본 좌표
 * @param sw,sh 원본 크기 (픽셀)
 * @param lm    얼굴 관절 (화면 기준 0~1, 거울 모드면 좌우가 뒤집혀 있음)
 * @param mirror lm이 거울로 뒤집혀 있는지
 * @returns { reach, skin, bottom, chin, s } 또는 null (색을 못 읽음)
 *   reach = (붉은 끝 - 턱) / 눈 사이 거리  (평소 약 -0.45, 혀를 내밀면 0에 가까워짐)
 */
export function tongueReach(src, sw, sh, lm, mirror, margin = 0.05) {
  const need = [13, 14, 152, 33, 263, 50, 280];
  if (!src || !sw || !sh || need.some(k => !lm[k])) return null;
  const P = k => [(mirror ? 1 - lm[k].x : lm[k].x) * sw, lm[k].y * sh];
  const e1 = P(33), e2 = P(263), chin = P(152);
  const ex = e2[0] - e1[0], ey = e2[1] - e1[1];
  const s = Math.hypot(ex, ey);
  if (s < 8) return null;
  // 아래 방향 = 눈을 잇는 선에 수직, 턱 쪽
  let ux = -ey / s, uy = ex / s;
  const em = [(e1[0] + e2[0]) / 2, (e1[1] + e2[1]) / 2];
  if ((chin[0] - em[0]) * ux + (chin[1] - em[1]) * uy < 0) { ux = -ux; uy = -uy; }
  const vx = -uy, vy = ux; // 옆 방향
  const a = P(13), b = P(14);
  const S = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const chinT = (chin[0] - S[0]) * ux + (chin[1] - S[1]) * uy;
  if (chinT < s * 0.15) return null;
  const L = chinT + s * 0.2;
  const W = s * 0.28;

  if (!strip) {
    [strip, sg] = canvas(COLS, ROWS);
    [patch, pg] = canvas(4, 4);
  }
  try {
    // 볼 피부 색 (같은 조명에서 비교하려고 매번 잼)
    let skinSum = 0, skinN = 0;
    for (const k of [50, 280]) {
      const c = P(k), r = s * 0.08;
      pg.setTransform(1, 0, 0, 1, 0, 0);
      pg.clearRect(0, 0, 4, 4);
      pg.drawImage(src, c[0] - r, c[1] - r, r * 2, r * 2, 0, 0, 4, 4);
      const d = pg.getImageData(0, 0, 4, 4).data;
      for (let i = 0; i < d.length; i += 4) {
        const v = redOf(d[i], d[i + 1], d[i + 2]);
        if (v != null) { skinSum += v; skinN++; }
      }
    }
    if (!skinN) return null;
    const skin = skinSum / skinN;

    // 띠 그리기: 띠 좌표(x: 옆, y: 아래) → 원본 좌표 = S + (x/COLS - 0.5)*W*v + (y/ROWS)*L*u
    // 캔버스에는 그 반대 변환을 걸고 원본을 통째로 그려요
    const ax = (W / COLS) * vx, ay = (W / COLS) * vy, bx = (L / ROWS) * ux, by = (L / ROWS) * uy;
    const ox = S[0] - 0.5 * W * vx, oy = S[1] - 0.5 * W * vy;
    const det = ax * by - bx * ay;
    if (!det) return null;
    const ia = by / det, ib = -ay / det, ic = -bx / det, id = ax / det;
    sg.setTransform(1, 0, 0, 1, 0, 0);
    sg.clearRect(0, 0, COLS, ROWS);
    sg.setTransform(ia, ib, ic, id, -(ia * ox + ic * oy), -(ib * ox + id * oy));
    sg.imageSmoothingEnabled = true;
    sg.drawImage(src, 0, 0, sw, sh);
    const d = sg.getImageData(0, 0, COLS, ROWS).data;

    // 줄마다 붉은지
    const red = [];
    for (let y = 0; y < ROWS; y++) {
      let n = 0, hit = 0;
      for (let x = 0; x < COLS; x++) {
        const i = (y * COLS + x) * 4;
        if (d[i + 3] < 200) continue;
        const v = redOf(d[i], d[i + 1], d[i + 2]);
        if (v == null) continue;
        n++;
        if (v > skin + margin) hit++;
      }
      red.push(n > 0 && hit / COLS >= 0.5);
    }
    // 입 쪽에서 시작한 붉은 덩어리의 아래 끝 (사이에 3줄까지는 끊겨도 이어진 것으로)
    let first = -1, last = -1, gap = 0;
    for (let y = 0; y < ROWS; y++) {
      if (red[y]) {
        if (first < 0) { if (y > ROWS * 0.4) break; first = y; }
        last = y;
        gap = 0;
      } else if (first >= 0 && ++gap > 3) break;
    }
    if (first < 0) return null; // 입술을 못 찾음 (조명이 어둡거나 얼굴이 가려짐)
    const bottom = ((last + 1) / ROWS) * L;
    return { reach: (bottom - chinT) / s, skin, bottom: bottom / s, chin: chinT / s, s };
  } catch {
    return null;
  }
}

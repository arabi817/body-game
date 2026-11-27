// =============================================================
//  debug.js — 카메라 없이 키보드·마우스로 테스트하는 모드
//  주소 끝에 ?debug=1 을 붙이면 켜집니다.  예) http://localhost:8000/?debug=1
// -------------------------------------------------------------
//  [공통]  마우스 = 손 커서 (카드 위에 올려두면 게이지가 차요)
//          O = 1P 숨기기/보이기,  P = 2P 숨기기/보이기 ("안 보여요!" 시험)
//  [입 벌려 날아라]  스페이스 = 1P 입 벌리기(점프),  엔터 = 2P 입 벌리기
//  [표정 따라하기]  1~8 = 1P 표정, Shift + 1~8 = 2P 표정 (누르고 있는 동안)
//      1 입 벌리기, 2 웃기, 3 왼쪽 윙크, 4 오른쪽 윙크, 5 눈썹, 6 볼 빵빵, 7 입술 쭉, 8 찡그리기
//  [AI 가위바위보]  1 / 2 / 3 = 1P 가위 / 바위 / 보,  8 / 9 / 0 = 2P 가위 / 바위 / 보 (누르고 있는 동안)
//  [50m 달리기]  방향키 연타 = 1P 팔 흔들기,  W A S D 연타 = 2P 팔 흔들기
//  [과일 베기]  마우스 누르고 끌기 = 베기 (2인용은 화면 왼쪽 반 = 1P, 오른쪽 반 = 2P)
//  [벽 통과]  스페이스 = 1P 실루엣을 구멍 모양으로(통과), 엔터 = 2P, 안 누르면 그냥 서 있기(대부분 꽝)
// =============================================================
import { P } from './detectors.js';
import { bbox } from './util.js';
import { CONFIG } from '../config.js';

// 표정 키 → 가짜 표정 값 (학생 기준 왼쪽 = Left)
const FACE_KEYS = {
  Digit1: { jawOpen: 0.9 },
  Digit2: { mouthSmileLeft: 0.9, mouthSmileRight: 0.9, jawOpen: 0.2 },
  Digit3: { eyeBlinkLeft: 0.9 },
  Digit4: { eyeBlinkRight: 0.9 },
  Digit5: { browInnerUp: 0.85, browOuterUpLeft: 0.8, browOuterUpRight: 0.8 },
  Digit6: { cheekPuff: 0.7 },
  Digit7: { mouthPucker: 0.9 },
  Digit8: { browDownLeft: 0.7, browDownRight: 0.7, noseSneerLeft: 0.6, noseSneerRight: 0.6 },
  Digit9: { tongueOut: 0.9, jawOpen: 0.25 },
};
const HAND_KEYS = [
  { Digit1: 'Victory', Digit2: 'Closed_Fist', Digit3: 'Open_Palm' },
  { Digit8: 'Victory', Digit9: 'Closed_Fist', Digit0: 'Open_Palm' },
];
const BLEND_NAMES = ['jawOpen', 'mouthSmileLeft', 'mouthSmileRight', 'eyeBlinkLeft', 'eyeBlinkRight', 'browInnerUp',
  'browOuterUpLeft', 'browOuterUpRight', 'cheekPuff', 'mouthPucker', 'browDownLeft', 'browDownRight', 'noseSneerLeft', 'noseSneerRight', 'tongueOut'];

// 게임마다 디버그 키 안내
export function debugLegend(kind, gameId = '') {
  if (gameId === 'run') return [['방향키 연타', '1P 팔 흔들기'], ['WASD 연타', '2P 팔 흔들기'], ['O/P', '1P/2P 숨기기']];
  if (gameId === 'dance') return [['스페이스 누르고 있기', '1P가 아바타를 따라 춤'], ['엔터 누르고 있기', '2P가 아바타를 따라 춤'], ['O/P', '1P/2P 숨기기']];
  if (gameId === 'dance-setup') return [['마우스', '안무 고르기, 녹화'], ['마우스 누르고 끌기', '녹화할 때 오른팔 움직이기']];
  if (gameId === 'box') return [['마우스 누르고 끌기', '미트 치기 펀치'], ['스페이스', '1P 주먹 뻗기 (Shift: 강펀치)'], ['엔터', '2P 주먹 뻗기'], ['← →', '1P 머리 기울이기'], ['A D', '2P 머리 기울이기']];
  if (gameId === 'wall') return [['스페이스', '1P 구멍에 맞추기'], ['엔터', '2P 구멍에 맞추기'], ['마우스 누르기', '1P 오른팔 움직이기'], ['O/P', '1P/2P 숨기기']];
  if (gameId === 'fruit') return [['마우스 끌기', '베기 (2인: 왼쪽 1P, 오른쪽 2P)'], ['O/P', '1P/2P 숨기기']];
  if (kind === 'face') return [['1~9', '1P 표정 (9 = 메롱)'], ['Shift+1~9', '2P 표정'], ['O/P', '1P/2P 숨기기']];
  if (kind === 'gesture') return [['1/2/3', '1P 가위/바위/보'], ['8/9/0', '2P 가위/바위/보']];
  return [['마우스', '손 커서'], ['스페이스', '1P 입 벌리기'], ['엔터', '2P 입 벌리기'], ['O/P', '1P/2P 숨기기']];
}

export const DEBUG = new URLSearchParams(location.search).get('debug') === '1';

// 서 있는 사람 모양 (엉덩이 가운데 기준, 단위 = 키 비율). 화면 왼쪽 = 음수
const BODY = {
  [P.nose]: [0, -0.5], 1: [-0.02, -0.52], [P.leftEye]: [-0.03, -0.52], 3: [-0.04, -0.52], 4: [0.02, -0.52],
  [P.rightEye]: [0.03, -0.52], 6: [0.04, -0.52], [P.leftEar]: [-0.06, -0.5], [P.rightEar]: [0.06, -0.5],
  9: [-0.015, -0.47], 10: [0.015, -0.47],
  [P.leftShoulder]: [-0.11, -0.36], [P.rightShoulder]: [0.11, -0.36],
  [P.leftElbow]: [-0.16, -0.2], [P.rightElbow]: [0.16, -0.2],
  [P.leftWrist]: [-0.18, -0.05], [P.rightWrist]: [0.18, -0.05],
  [P.leftPinky]: [-0.19, -0.02], [P.rightPinky]: [0.19, -0.02],
  [P.leftIndex]: [-0.185, -0.01], [P.rightIndex]: [0.185, -0.01],
  [P.leftThumb]: [-0.17, -0.02], [P.rightThumb]: [0.17, -0.02],
  [P.leftHip]: [-0.07, 0], [P.rightHip]: [0.07, 0],
  [P.leftKnee]: [-0.08, 0.22], [P.rightKnee]: [0.08, 0.22],
  [P.leftAnkle]: [-0.08, 0.44], [P.rightAnkle]: [0.08, 0.44],
  [P.leftHeel]: [-0.085, 0.46], [P.rightHeel]: [0.085, 0.46],
  [P.leftFoot]: [-0.11, 0.47], [P.rightFoot]: [0.11, 0.47],
};

export class DebugInput {
  constructor() {
    this.keys = new Set();
    this.mouse = { x: innerWidth / 2, y: innerHeight / 2, down: false, inside: false };
    this.visible = [true, true];
    this.jaw = [0.03, 0.03];
    this.blend = [{}, {}];   // 부드럽게 바뀌는 가짜 표정 값
    this.arm = [{ t: 1, p: 1 }, { t: 1, p: 1 }]; // 팔 흔들기 (키를 누를 때마다 위아래가 바뀜)
    this.screenToNorm = (x, y) => ({ x: x / innerWidth, y: y / innerHeight }); // main.js가 바꿔 끼움
    if (!DEBUG) return;
    addEventListener('keydown', e => {
      if (e.target.closest?.('input, select, textarea')) return;
      this.keys.add(e.code);
      if (e.code === 'KeyO') this.visible[0] = !this.visible[0];
      if (e.code === 'KeyP') this.visible[1] = !this.visible[1];
      if (!e.repeat && e.code.startsWith('Arrow')) { this.arm[0].t *= -1; e.preventDefault(); }
      if (!e.repeat && ['KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(e.code)) this.arm[1].t *= -1;
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
    addEventListener('pointermove', e => {
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      this.mouse.inside = true;
    });
    addEventListener('pointerdown', () => (this.mouse.down = true));
    addEventListener('pointerup', () => (this.mouse.down = false));
    document.addEventListener('pointerleave', () => (this.mouse.inside = false));
  }

  // 진짜 인식 결과와 똑같은 모양의 가짜 결과
  results(kind, mode, dt, aspect = 16 / 9) {
    const out = { kind, ms: 0, aspect, pose: [], face: [], hands: [], masks: null, fake: true };
    const centers = mode === 2 ? [0.28, 0.72] : [0.5];
    // 입 벌리기 값은 부드럽게 변하게 (진짜 입처럼)
    const jawKeys = [this.keys.has('Space'), this.keys.has('Enter') || this.keys.has('NumpadEnter')];
    for (let i = 0; i < 2; i++) {
      const target = jawKeys[i] ? 0.85 : 0.03;
      this.jaw[i] += (target - this.jaw[i]) * Math.min(1, dt * 22);
    }
    for (const a of this.arm) a.p += (a.t - a.p) * Math.min(1, dt * 18);
    // 표정 키 (Shift를 누르면 2P)
    const shift = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
    for (let i = 0; i < 2; i++) {
      const target = {};
      for (const [code, vals] of Object.entries(FACE_KEYS)) {
        if (this.keys.has(code) && (i === 1) === shift) Object.assign(target, vals);
      }
      const b = this.blend[i];
      for (const n of BLEND_NAMES) {
        const tv = target[n] ?? 0.03;
        b[n] = (b[n] ?? 0.03) + (tv - (b[n] ?? 0.03)) * Math.min(1, dt * 18);
      }
    }
    centers.forEach((cx, i) => {
      if (!this.visible[i]) return;
      if (kind === 'pose') out.pose.push(this.#pose(cx, aspect, i));
      if (kind === 'face') out.face.push(this.#face(cx, aspect, i));
      if (kind === 'gesture') {
        const h = this.#hand(cx, aspect, i);
        if (h) out.hands.push(h);
      }
    });
    return out;
  }

  #pose(cx, aspect, i) {
    const s = 0.78, hipY = 0.6;
    const lm = [];
    for (let k = 0; k < 33; k++) {
      const [tx, ty] = BODY[k] || [0, 0];
      lm.push({ x: cx + (tx * s) / aspect, y: hipY + ty * s, z: 0, v: 0.99 });
    }
    // 팔 흔들기: 왼손과 오른손이 번갈아 위아래로
    const a = this.arm[i].p * 0.14 * s;
    for (const [k, sign] of [[P.leftWrist, 1], [P.leftIndex, 1], [P.leftPinky, 1], [P.leftThumb, 1], [P.rightWrist, -1], [P.rightIndex, -1], [P.rightPinky, -1], [P.rightThumb, -1]]) lm[k].y += a * sign;
    lm[P.leftElbow].y += a * 0.5;
    lm[P.rightElbow].y -= a * 0.5;
    // 1P: 마우스 버튼을 누르고 있으면 오른손(화면 오른쪽 손)이 마우스를 따라감
    if (i === 0 && this.mouse.down && this.mouse.inside) {
      const n = this.screenToNorm(this.mouse.x, this.mouse.y);
      for (const k of [P.rightWrist, P.rightIndex, P.rightPinky, P.rightThumb]) {
        lm[k].x = n.x;
        lm[k].y = n.y;
      }
      lm[P.rightElbow].x = (lm[P.rightShoulder].x + n.x) / 2;
      lm[P.rightElbow].y = (lm[P.rightShoulder].y + n.y) / 2 + 0.03;
    }
    return { lm, box: bbox(lm, 0.5) };
  }

  #face(cx, aspect, i) {
    // 얼굴 테두리처럼 점을 타원 모양으로 478개 배치
    const cy = 0.36, rx = 0.075 / aspect * 1.6, ry = 0.12;
    const lm = [];
    for (let k = 0; k < 478; k++) {
      const a = (k / 478) * Math.PI * 2;
      const r = 1;
      lm.push({ x: cx + Math.cos(a) * rx * r, y: cy + Math.sin(a) * ry * r, z: 0 });
    }
    const blend = { ...this.blend[i] };
    blend.jawOpen = Math.max(this.jaw[i], blend.jawOpen || 0);
    // 눈 점(랜드마크): 학생의 왼쪽 눈은 거울 모드일 때 화면 왼쪽에 보여요
    const mirror = CONFIG.camera.mirror;
    const eye = (sideSign, blink, up, lo, c1, c2) => {
      const ex = cx + sideSign * rx * 0.4, ey = cy - ry * 0.25, ew = rx * 0.18;
      const open = (1 - blink) * ry * 0.08 + ry * 0.005;
      lm[c1] = { x: ex - ew, y: ey, z: 0 };
      lm[c2] = { x: ex + ew, y: ey, z: 0 };
      lm[up] = { x: ex, y: ey - open, z: 0 };
      lm[lo] = { x: ex, y: ey + open, z: 0 };
    };
    eye(mirror ? -1 : 1, blend.eyeBlinkLeft || 0, 386, 374, 362, 263);   // 학생의 왼쪽 눈
    eye(mirror ? 1 : -1, blend.eyeBlinkRight || 0, 159, 145, 33, 133);   // 학생의 오른쪽 눈
    return { lm, blend, box: bbox(lm) };
  }

  // 가짜 손: 키를 누르고 있는 동안만 보임
  #hand(cx, aspect, i) {
    let gesture = null;
    for (const [code, g] of Object.entries(HAND_KEYS[i])) if (this.keys.has(code)) gesture = g;
    if (!gesture) return null;
    const hx = cx + (i ? -0.05 : 0.05), hy = 0.45, s = 0.12;
    const lm = [];
    for (let k = 0; k < 21; k++) {
      const a = (k / 21) * Math.PI * 2;
      lm.push({ x: hx + Math.cos(a) * s * 0.5 / aspect, y: hy + Math.sin(a) * s * 0.6, z: 0 });
    }
    return { lm, gesture, score: 0.92, handed: i ? 'Left' : 'Right', box: bbox(lm) };
  }
}

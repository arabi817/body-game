// =============================================================
//  표정 따라하기 — 화면에 나온 표정을 똑같이 짓기
// -------------------------------------------------------------
//  인식: FaceLandmarker 블렌드셰이프(표정 값)
//  판정: 표정 값이 기준을 넘긴 채로 holdSec(0.5초) 버티면 성공
//  윙크는 '학생 기준' 왼쪽, 오른쪽 눈입니다. 어느 눈을 감았는지는 눈 모양 점(랜드마크)으로
//  한 번 더 확인해서, 거울 모드를 켜든 끄든 학생의 진짜 왼쪽 눈으로 판정해요.
//  1인: timeSec(60초) 동안 몇 개 성공하는지. 성공할수록 표정 하나에 주는 시간이 줄어요.
//  2인: 같은 표정을 동시에 보여 주고 먼저 성공한 사람이 1점, rounds2P(10)라운드
//  기준값은 js/config.js 의 games.face.thresholds 에서 바꿀 수 있어요.
// =============================================================
import { CONFIG } from '../config.js';
import { tongueReach } from './face-tongue.js';
import { sfx } from '../core/sound.js';
import { clamp, pick, roundRectPath, strokeText } from '../core/util.js';
import { drawFaceCam, drawExprFace } from '../core/draw.js';
import * as sprites from '../core/sprites.js';

const INK = '#17131F';
const COLORS = ['#FF4747', '#2F7BFF'];
const avg = (b, a, c) => ((b[a] || 0) + (b[c] || 0)) / 2;

// 눈이 얼마나 떠 있는지 (세로 길이 ÷ 가로 길이). which: 'left' = 학생의 왼쪽 눈
function eyeOpen(lm, which, aspect) {
  const [up, lo, c1, c2] = which === 'left' ? [386, 374, 362, 263] : [159, 145, 33, 133];
  if (!lm[up] || !lm[c2]) return 1;
  const d = (a, b) => Math.hypot((lm[a].x - lm[b].x) * aspect, lm[a].y - lm[b].y);
  return d(up, lo) / Math.max(1e-6, d(c1, c2));
}

// 볼 너비: 입꼬리 높이의 얼굴 옆선 사이 거리 ÷ 두 눈 바깥 끝 사이 거리
// (볼을 부풀리면 커지고, 눈 사이 거리는 그대로라 자로 쓸 수 있어요)
export function cheekRatio(lm, aspect) {
  if (!lm[58] || !lm[288] || !lm[33] || !lm[263]) return 0;
  const d = (a, b) => Math.hypot((lm[a].x - lm[b].x) * aspect, lm[a].y - lm[b].y);
  return d(58, 288) / Math.max(1e-6, d(33, 263));
}

// 눈썹 높이: 눈썹 가운데와 윗눈꺼풀 사이 거리 ÷ 두 눈 바깥 끝 사이 거리
// (찡그리면 작아지고, 눈썹을 올리면 커져요)
export function browGap(lm, aspect) {
  if (!lm[105] || !lm[334] || !lm[159] || !lm[386] || !lm[33] || !lm[263]) return 0;
  const d = (a, b) => Math.hypot((lm[a].x - lm[b].x) * aspect, lm[a].y - lm[b].y);
  return (d(105, 159) + d(334, 386)) / 2 / Math.max(1e-6, d(33, 263));
}

// 입 너비: 입꼬리 사이 거리 ÷ 두 눈 바깥 끝 사이 거리 (입술을 쭉 내밀면 작아져요)
export function mouthRatio(lm, aspect) {
  if (!lm[61] || !lm[291] || !lm[33] || !lm[263]) return 0;
  const d = (a, b) => Math.hypot((lm[a].x - lm[b].x) * aspect, lm[a].y - lm[b].y);
  return d(61, 291) / Math.max(1e-6, d(33, 263));
}

// ------------------------------------------------------------
//  '평소 내 얼굴' 기준으로 재는 값들
//  사람마다 무표정일 때 값이 달라요(어떤 사람은 가만히 있어도 '입술 쭉' 값이 높음).
//  그래서 아래 값들은 '평소보다 얼마나 변했는지'로 판정해요.
//  평소 값은 문제 사이사이 쉬는 동안(그리고 다른 표정 문제 동안 천천히) 저절로 배워요.
// ------------------------------------------------------------
function metrics(b, lm, aspect) {
  return {
    browUp: Math.max(b.browInnerUp || 0, avg(b, 'browOuterUpLeft', 'browOuterUpRight')),
    browDown: avg(b, 'browDownLeft', 'browDownRight'),
    scrunch: Math.max(avg(b, 'noseSneerLeft', 'noseSneerRight'), avg(b, 'eyeSquintLeft', 'eyeSquintRight') * 0.6),
    cheekPuff: b.cheekPuff || 0,
    pucker: b.mouthPucker || 0,
    cheekW: cheekRatio(lm, aspect),
    browGap: browGap(lm, aspect),
    mouthW: mouthRatio(lm, aspect),
    eyeL: eyeOpen(lm, 'left', aspect),
    eyeR: eyeOpen(lm, 'right', aspect),
  };
}
// 아직 평소 값을 못 배웠을 때 쓰는 값 (모양 값은 배우기 전엔 안 씀)
const DEFAULT_BASE = { browUp: 0.12, browDown: 0.05, scrunch: 0.05, cheekPuff: 0.03, pucker: 0.2 };
// 그 표정 문제를 내는 동안에는 평소 값으로 배우지 않을 값
const RELATED = {
  open: ['mouthW', 'cheekW', 'pucker'],
  smile: ['mouthW', 'cheekW', 'scrunch', 'eyeL', 'eyeR'],
  winkL: ['scrunch', 'eyeL', 'eyeR'], winkR: ['scrunch', 'eyeL', 'eyeR'],
  brow: ['browUp', 'browGap', 'browDown'],
  frown: ['browDown', 'scrunch', 'browGap', 'browUp', 'eyeL', 'eyeR'],
  tongue: ['tongue'],
  puff: ['cheekPuff', 'cheekW', 'pucker', 'mouthW'],
  pucker: ['pucker', 'mouthW', 'cheekPuff', 'cheekW'],
};
const rise = (m, B, k) => m[k] - (B[k] ?? DEFAULT_BASE[k] ?? 0);
const geo = (m, B, k) => (B[k] ? m[k] / B[k] - 1 : 0); // 평소보다 몇 % 커졌는지 (작아지면 음수)

// 볼 빵빵: 입을 다문 채로 볼 값이 오르거나, 볼 너비가 평소보다 넓어지거나,
// 입술이 앞으로 밀려 나오면 (볼에 바람을 넣으면 입술도 조금 나와요. 얼굴 모델이 볼을 잘 못 봐서 함께 봄)
function puff(m, B, T, b) {
  const closed = (b.jawOpen || 0) < 0.3 && avg(b, 'mouthSmileLeft', 'mouthSmileRight') < 0.4;
  if (!closed) return 0;
  return Math.max(rise(m, B, 'cheekPuff') / T.puff, geo(m, B, 'cheekW') / T.puffWidth, rise(m, B, 'pucker') / T.puffLips);
}

// 메롱: 얼굴 모델은 혀를 못 봐요. 그래서 입술·혀 색(볼보다 붉은 색)이 입에서 턱 쪽으로
// 어디까지 이어지는지를 재요 (face-tongue.js). 평소보다 턱 쪽으로 많이 내려오면 혀를 내민 것
function tongue(m, B, T) {
  if (B.tongue == null || m.tongue == null) return 0;
  return (m.tongue - B.tongue) / T.tongue;
}

// 판정 값 자세히 (설정 '관절 점 보기'를 켰을 때 게이지 아래에 보여 줌. 기준을 고칠 때 참고)
function detail(id, m, B) {
  if (!m) return '';
  const r = k => { const v = rise(m, B, k); return (v >= 0 ? '+' : '') + v.toFixed(2); };
  const g = k => (B[k] ? `${geo(m, B, k) >= 0 ? '+' : ''}${(geo(m, B, k) * 100).toFixed(1)}%` : '배우는 중');
  if (id === 'puff') return `볼 ${r('cheekPuff')}, 너비 ${g('cheekW')}, 입술 ${r('pucker')}`;
  if (id === 'pucker') return `입술 ${r('pucker')}, 입 너비 ${g('mouthW')}`;
  if (id === 'brow') return `눈썹 ${r('browUp')}, 눈썹 높이 ${g('browGap')}`;
  if (id === 'tongue') return m.tongue == null ? '입술 색을 못 찾아요 (얼굴을 밝게)' : `혀 길이 ${B.tongue == null ? '배우는 중' : r('tongue')}`;
  if (id === 'frown') return `눈썹 내림 ${r('browDown')}, 찡긋 ${r('scrunch')}, 눈썹 높이 ${g('browGap')}`;
  if (id === 'winkL' || id === 'winkR') {
    const open = k => (B[k] ? `${Math.round((m[k] / B[k]) * 100)}%` : '배우는 중');
    return `눈 뜬 정도 (평소 대비) 왼 ${open('eyeL')}, 오 ${open('eyeR')}`;
  }
  return '';
}
// 입술 쭉: 입술 값이 평소보다 오르거나, 입 너비가 평소보다 좁아지면
function pucker(m, B, T, b) {
  if ((b.jawOpen || 0) > 0.35) return 0;
  return Math.max(rise(m, B, 'pucker') / T.pucker, -geo(m, B, 'mouthW') / T.puckerNarrow);
}
// 눈썹 올리기: 눈썹 값이 평소보다 오르거나, 눈썹과 눈 사이가 평소보다 넓어지면
function browUp(m, B, T) {
  return Math.max(rise(m, B, 'browUp') / T.brow, geo(m, B, 'browGap') / T.browGap);
}
// 찡그리기: 눈썹 내리기(+코나 눈 찡그림)가 평소보다 늘거나, 눈썹과 눈 사이가 좁아지면
function frown(m, B, T) {
  const down = rise(m, B, 'browDown') / T.frownBrow;
  const scrunch = rise(m, B, 'scrunch') / T.frownSneer;
  return Math.max(down, 0.6 * down + 0.4 * scrunch, -geo(m, B, 'browGap') / T.frownGap);
}

// 윙크: 한쪽 눈만 감았는지 + 그 눈이 학생의 어느 쪽 눈인지
//  ① 표정 값(eyeBlink): 눈을 꼭 감아도 0.5~0.6 정도라, 덜 감기거나 다른 눈도 찡그리면 놓쳐요
//  ② 눈 모양: 평소 내 눈보다 얼마나 작아졌는지. 감은 눈은 평소의 20~30%, 뜬 눈은 70~80%로 차이가 커요
//  둘 중 하나만 넘어도 성공. 두 눈을 다 감거나 웃으며 둘 다 찡그리면 ②는 두 눈 차이가 없어서 안 넘어요
function wink(b, face, T, side, aspect, m, B) {
  const bl = b.eyeBlinkLeft || 0, br = b.eyeBlinkRight || 0;
  const hi = Math.max(bl, br), lo = Math.min(bl, br);
  let ratio = hi / T.wink;
  if (lo > T.winkOther) ratio = Math.min(ratio, 0.6); // 두 눈을 다 감으면 윙크가 아님
  const closed = eyeOpen(face.lm, 'left', aspect) < eyeOpen(face.lm, 'right', aspect) ? 'left' : 'right';
  const byBlink = closed === side ? ratio : Math.min(ratio, 0.3);
  return Math.max(byBlink, winkShape(m, B, T, side));
}
// ② 눈 모양 점수: 감을 눈이 평소보다 winkGeo만큼 작아지고, 다른 눈이 winkGeoGap만큼 더 떠 있어야 1
function winkShape(m, B, T, side) {
  if (!m || !B?.eyeL || !B?.eyeR) return 0;
  const rL = m.eyeL / B.eyeL, rR = m.eyeR / B.eyeR;
  const [shut, open] = side === 'left' ? [rL, rR] : [rR, rL];
  return Math.max(0, Math.min((1 - shut) / T.winkGeo, (open - shut) / T.winkGeoGap));
}

// 표정 목록: 이름, 도움말, 안내 그림 값, 점수(1 이상이면 통과)
// score(b: 표정 값, f: 얼굴, T: 기준값, a: 화면 비율, c: { m: 지금 값, B: 평소 값 })
export const EXPRS = [
  { id: 'open', name: '입 크게 벌리기', sub: '아~ 하고 크게', pic: () => ({ jaw: 0.95 }), score: (b, f, T) => (b.jawOpen || 0) / T.open },
  { id: 'smile', name: '활짝 웃기', sub: '이가 보이게 활짝', pic: () => ({ smile: 1, jaw: 0.25 }), score: (b, f, T) => avg(b, 'mouthSmileLeft', 'mouthSmileRight') / T.smile },
  { id: 'winkL', name: '왼쪽 눈 윙크', sub: '내 왼쪽 눈만 감기', pic: m => (m ? { blinkL: 1, smile: 0.4 } : { blinkR: 1, smile: 0.4 }), score: (b, f, T, a, c) => wink(b, f, T, 'left', a, c?.m, c?.B) },
  { id: 'winkR', name: '오른쪽 눈 윙크', sub: '내 오른쪽 눈만 감기', pic: m => (m ? { blinkR: 1, smile: 0.4 } : { blinkL: 1, smile: 0.4 }), score: (b, f, T, a, c) => wink(b, f, T, 'right', a, c?.m, c?.B) },
  { id: 'brow', name: '눈썹 올리기', sub: '깜짝 놀란 것처럼', pic: () => ({ brow: 1, jaw: 0.15 }), score: (b, f, T, a, c) => browUp(c.m, c.B, T) },
  { id: 'puff', name: '볼 빵빵', sub: '볼에 바람 가득', pic: () => ({ puff: 1 }), score: (b, f, T, a, c) => puff(c.m, c.B, T, b) },
  { id: 'pucker', name: '입술 쭉', sub: '뽀뽀하듯 내밀기', pic: () => ({ pucker: 1 }), score: (b, f, T, a, c) => pucker(c.m, c.B, T, b) },
  { id: 'frown', name: '찡그리기', sub: '눈썹 내리고 코 찡긋', pic: () => ({ brow: -1, sneer: 1 }), score: (b, f, T, a, c) => frown(c.m, c.B, T) },
  { id: 'tongue', name: '메롱', sub: '혀를 아래로 쭉 내밀기', pic: () => ({ tongue: 1, jaw: 0.3 }), score: (b, f, T, a, c) => tongue(c.m, c.B, T) },
];
// 표정 보기 그림: img/face-ex-표정.png 가 있으면 그걸로
//  윙크 그림은 '거울 모드에서 화면에 보이는 쪽' 기준. 거울 모드를 끄면 좌우를 뒤집어요
function drawExprPic(ctx, cx, cy, r, e, mirror) {
  const flip = !mirror && (e.id === 'winkL' || e.id === 'winkR');
  if (sprites.draw(ctx, sprites.facePic(e.id), cx, cy, r * 2.15, r * 2.15, { flip })) return;
  drawExprFace(ctx, cx, cy, r, e.pic(mirror));
}

const CHEERS = ['똑같아요!', '표정 장인!', '완벽해요!', '그거예요!', '오~ 좋아요!'];

export default class FaceGame {
  init(host) {
    this.host = host;
  }

  start(players) {
    const cfg = CONFIG.games.face;
    this.cfg = cfg;
    const k = cfg.difficultyScale[cfg.difficulty] ?? 1;
    this.T = {};
    for (const [key, v] of Object.entries(cfg.thresholds)) this.T[key] = key === 'winkOther' ? v : Math.min(0.95, v * k);
    this.players = players;
    this.mode = players.length;
    this.t = 0;
    this.timeLeft = cfg.timeSec;
    this.score = [0, 0];
    this.round = 0;
    this.hold = [0, 0];
    this.ratio = [0, 0];
    this.prompt = null;
    this.promptLimit = cfg.promptStartSec;
    this.photo = null;
    this.cams = [{}, {}];
    this.base = [{}, {}];   // 평소 내 얼굴 값 (볼 빵빵, 입술 쭉, 눈썹, 찡그리기 판정의 기준)
    this.metric = [null, null];
    this.finished = false;
    this.#go('intro');
  }

  // 메롱 값: 입술·혀 색이 턱 쪽으로 어디까지 내려왔는지 (눈 사이 거리 단위, 평소 약 -0.45). 못 읽으면 undefined
  #tongueValue(f) {
    const v = this.host.video;
    if (!v || !v.videoWidth) return undefined;
    const r = tongueReach(v, v.videoWidth, v.videoHeight, f.lm, this.host.mirror, this.cfg.tongueColorMargin ?? 0.05);
    return r ? r.reach : undefined;
  }

  #go(phase) {
    this.phase = phase;
    this.phaseT = 0;
    if (phase === 'intro') {
      this.host.ui.caption(this.mode === 1 ? `${this.cfg.timeSec}초 표정 챌린지` : '먼저 따라 하면 1점', {
        color: 'pink', y: 30, size: 8, hold: 1.1, sub: this.mode === 1 ? '갈수록 빨라져요' : `${this.cfg.rounds2P}라운드 대결`,
      });
    } else if (phase === 'prompt') {
      let e;
      do { e = pick(EXPRS); } while (this.prompt && e.id === this.prompt.id);
      this.prompt = e;
      this.round++;
      this.hold = [0, 0];
      this.promptAt = this.t;
      sfx.pop(1.1);
    }
  }

  update(frame, dt) {
    if (this.finished) return;
    this.t += dt;
    this.phaseT += dt;
    const cfg = this.cfg;
    const aspect = frame.results?.aspect || 16 / 9;

    // 각자 지금 표정이 얼마나 맞는지
    this.players.forEach((p, i) => {
      const f = p.face;
      // 평소 내 얼굴 배우기 (쉬는 동안 빠르게, 다른 표정 문제 동안 천천히, 같은 표정 문제 동안은 안 배움)
      let m = null;
      if (f) {
        const b = f.blend;
        m = metrics(b, f.lm, aspect);
        m.tongue = this.host.debug ? -0.45 + (b.tongueOut || 0) * 0.35 : this.#tongueValue(f);
        const resting = this.phase === 'intro' || ((this.phase === 'success' || this.phase === 'miss') && this.phaseT > 0.4);
        const rate = resting ? 1.2 : this.phase === 'prompt' ? 0.25 : 0;
        const skip = resting ? [] : RELATED[this.prompt?.id] || [];
        const mouthBusy = (b.jawOpen || 0) > 0.25 || avg(b, 'mouthSmileLeft', 'mouthSmileRight') > 0.45;
        const B = this.base[i];
        for (const [k, v] of Object.entries(m)) {
          if (!rate || skip.includes(k) || typeof v !== 'number' || !Number.isFinite(v)) continue;
          if (mouthBusy && (k === 'mouthW' || k === 'cheekW' || k === 'pucker' || k === 'cheekPuff' || k === 'tongue')) continue;
          if (v === 0 && (k === 'mouthW' || k === 'cheekW' || k === 'browGap')) continue;
          if ((k === 'eyeL' || k === 'eyeR') && B[k] && v < B[k] * 0.75) continue; // 눈 깜빡임, 찡그림은 평소 눈으로 안 배움
          B[k] = B[k] == null ? v : B[k] + (v - B[k]) * Math.min(1, dt * rate);
        }
      }
      this.ratio[i] = f && this.prompt ? Math.max(0, this.prompt.score(f.blend, f, this.T, aspect, { m, B: this.base[i] })) : 0;
      this.metric[i] = m;
    });

    if (this.mode === 1 && this.phase !== 'intro') {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0 && this.phase !== 'success') return this.#finish();
    }

    switch (this.phase) {
      case 'intro':
        if (this.phaseT > 1.6) this.#go('prompt');
        break;
      case 'prompt': {
        const limit = this.mode === 1 ? this.promptLimit : cfg.roundSec2P;
        const done = [];
        this.players.forEach((p, i) => {
          if (this.ratio[i] >= 1) this.hold[i] += dt;
          else this.hold[i] = Math.max(0, this.hold[i] - dt * 1.5);
          if (this.hold[i] >= cfg.holdSec) done.push(i);
        });
        if (done.length) this.#success(done);
        else if (this.phaseT >= limit) this.#miss();
        break;
      }
      case 'success':
      case 'miss':
        if (this.phaseT > 1.0) {
          if (this.mode === 1 && this.timeLeft <= 0) return this.#finish();
          if (this.mode === 2 && this.round >= cfg.rounds2P) return this.#finish();
          this.#go('prompt');
        }
        break;
    }
  }

  #success(who) {
    const ui = this.host.ui;
    who.forEach(i => this.score[i]++);
    this.#go('success');
    this.winners = who;
    if (this.mode === 1) {
      this.promptLimit = Math.max(this.cfg.promptMinSec, this.promptLimit - this.cfg.promptSpeedUp);
      ui.caption(pick(CHEERS), { color: 'yellow', x: 72, y: 30, size: 8, hold: 0.6 });
      sfx.ding();
      if (this.score[0] % 5 === 0) setTimeout(() => sfx.cheer(1.2), 150);
    } else if (who.length === 2) {
      ui.caption('동시 성공! 둘 다 1점', { color: 'white', y: 30, size: 7, hold: 0.7 });
      sfx.ding();
    } else {
      const i = who[0];
      ui.caption(`${i + 1}P 득점!`, { color: i ? 'blue' : 'red', x: i ? 78 : 22, y: 22, size: 8, hold: 0.7 });
      sfx.ding();
    }
    if (CONFIG.view.bestFacePhoto) this.#takePhoto(who[0]);
  }

  #miss() {
    this.#go('miss');
    this.winners = [];
    if (this.mode === 1) {
      this.host.ui.caption('패스~', { color: 'sky', x: 72, y: 30, size: 8, hold: 0.5 });
    } else {
      this.host.ui.caption('아무도 못 했어요', { color: 'white', y: 30, size: 7, hold: 0.6 });
    }
    sfx.pop(0.7);
  }

  // 베스트 표정 사진: 메모리(캔버스)에만 잠깐 두고, 저장하거나 내려받지 않아요
  #takePhoto(i) {
    const f = this.players[i].face;
    const c = this.photo?.canvas || document.createElement('canvas');
    c.width = 240;
    c.height = 240;
    const g = c.getContext('2d');
    const { video, mirror, debug } = this.host;
    if (video && video.videoWidth && !debug && f?.box) {
      const vw = video.videoWidth, vh = video.videoHeight;
      const size = Math.min(vh, Math.max(f.box.w * vw, f.box.h * vh) * 1.8);
      const cx = (mirror ? 1 - f.box.cx : f.box.cx) * vw;
      const sx = clamp(cx - size / 2, 0, vw - size), sy = clamp(f.box.cy * vh - size / 2, 0, vh - size);
      g.save();
      if (mirror) { g.translate(240, 0); g.scale(-1, 1); }
      g.drawImage(video, sx, sy, size, size, 0, 0, 240, 240);
      g.restore();
    } else {
      g.fillStyle = '#FFE9F1';
      g.fillRect(0, 0, 240, 240);
      drawExprPic(g, 120, 125, 85, this.prompt, this.host.mirror);
    }
    this.photo = { canvas: c, at: this.t, who: i, label: this.prompt.name, rot: (Math.random() * 2 - 1) * 0.12 };
    sfx.shutter();
  }

  #finish() {
    if (this.finished) return;
    this.finished = true;
    const cfg = this.cfg;
    const byScore = (list, n) => list.reduce((t, [min, name]) => (n >= min ? name : t), list[0][1]);
    let data;
    if (this.mode === 1) {
      data = {
        recordKey: 'face', recordTitle: '표정 따라하기, 1인', unit: '개 성공',
        players: [{ score: this.score[0], title: byScore(cfg.titles, this.score[0]) }],
      };
    } else {
      const [a, b] = this.score;
      data = {
        recordKey: 'face.duel', recordTitle: '표정 따라하기, 2인', unit: '점',
        players: [a, b].map(s => ({ score: s, title: byScore(cfg.titles2P, s) })),
        winner: a === b ? -1 : a > b ? 0 : 1,
      };
    }
    data.higherIsBetter = true;
    setTimeout(() => this.host.finish(data), 400);
  }

  // ---------------------------------------------------------
  //  그리기
  // ---------------------------------------------------------
  render(ctx) {
    const { w, h } = this.host.size();
    const now = performance.now() / 1000;
    this.#drawBg(ctx, w, h, now);
    if (this.mode === 1) {
      const camH = h * 0.66, camW = camH * 0.95;
      const cx = w * 0.05, cy = h * 0.19;
      this.#cam(ctx, 0, cx, cy, camW, camH, '나', '#FFD400', [0, 1]);
      this.#meter(ctx, 0, cx, cy + camH + h * 0.03, camW, h);
      const card = { x: w * 0.53, y: h * 0.17, w: w * 0.42, h: h * 0.72 };
      this.#card(ctx, card, h, now);
      this.#topPill(ctx, w, h, `성공 ${this.score[0]}`, `남은 시간 ${Math.ceil(this.timeLeft)}초`, this.timeLeft <= 10);
    } else {
      const camH = h * 0.48, camW = camH * 0.95, cy = h * 0.22;
      this.#cam(ctx, 0, w * 0.025, cy, camW, camH, '1P', COLORS[0], [0, 0.5]);
      this.#cam(ctx, 1, w - w * 0.025 - camW, cy, camW, camH, '2P', COLORS[1], [0.5, 1]);
      this.#meter(ctx, 0, w * 0.025, cy + camH + h * 0.03, camW, h);
      this.#meter(ctx, 1, w - w * 0.025 - camW, cy + camH + h * 0.03, camW, h);
      const cardW = w * 0.34;
      this.#card(ctx, { x: (w - cardW) / 2, y: h * 0.2, w: cardW, h: h * 0.7 }, h, now);
      this.#topPill(ctx, w, h, `1P ${this.score[0]} : ${this.score[1]} 2P`, `라운드 ${Math.max(1, this.round)} / ${this.cfg.rounds2P}`, false);
    }
    this.#drawPhoto(ctx, w, h);
  }

  #drawBg(ctx, w, h, now) {
    if (sprites.drawBg(ctx, 'bg-face', w, h)) return;
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, '#FF5C9A');
    g.addColorStop(1, '#FF9DC4');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // 물방울 무늬
    if (!this.dots || this.dots.h !== h) {
      const c = document.createElement('canvas');
      const s = Math.max(8, Math.round(h * 0.03));
      c.width = c.height = s;
      const d = c.getContext('2d');
      d.fillStyle = 'rgba(255,255,255,.16)';
      d.beginPath();
      d.arc(s / 2, s / 2, s * 0.16, 0, Math.PI * 2);
      d.fill();
      this.dots = { h, pat: ctx.createPattern(c, 'repeat') };
    }
    ctx.fillStyle = this.dots.pat;
    ctx.fillRect(0, 0, w, h);
    // 비스듬한 조명 빛
    ctx.save();
    ctx.globalAlpha = 0.12 + 0.04 * Math.sin(now * 1.5);
    ctx.fillStyle = '#fff';
    for (let i = 0; i < 3; i++) {
      const x = w * (0.15 + i * 0.35);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + w * 0.08, 0);
      ctx.lineTo(x + w * 0.22, h);
      ctx.lineTo(x + w * 0.1, h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  #cam(ctx, i, x, y, cw, ch, label, color, region) {
    const p = this.players[i];
    drawFaceCam(ctx, {
      video: this.host.video, mirror: this.host.mirror, face: p.face, x, y, w: cw, h: ch, color, label,
      state: this.cams[i], debug: this.host.debug, region, blend: p.face?.blend, labelSize: this.host.size().h * 0.045,
    });
    // 성공한 사람 칸 반짝
    if (this.phase === 'success' && this.winners?.includes(i)) {
      const k = 1 - clamp(this.phaseT / 1.0, 0, 1);
      ctx.save();
      ctx.globalAlpha = k * 0.45;
      roundRectPath(ctx, x, y, cw, ch, Math.min(cw, ch) * 0.16);
      ctx.fillStyle = '#FFD400';
      ctx.fill();
      ctx.restore();
      strokeText(ctx, '성공!', x + cw / 2, y + ch * 0.88, { size: ch * 0.12, fill: '#FFD400' });
    }
  }

  // 표정이 얼마나 맞는지 막대 (+ 버티는 시간)
  #meter(ctx, i, x, y, mw, h) {
    const bh = h * 0.045;
    const r = clamp(this.ratio[i] / 1.3, 0, 1);
    const ok = this.ratio[i] >= 1;
    ctx.save();
    roundRectPath(ctx, x, y, mw, bh, bh / 2);
    ctx.fillStyle = 'rgba(23,19,31,.55)';
    ctx.fill();
    if (r > 0.01) {
      ctx.save();
      roundRectPath(ctx, x, y, mw, bh, bh / 2);
      ctx.clip();
      ctx.fillStyle = ok ? '#FFD400' : '#FFFFFF';
      ctx.fillRect(x, y, mw * r, bh);
      ctx.restore();
    }
    // 기준선
    const tx = x + mw / 1.3;
    ctx.strokeStyle = INK;
    ctx.lineWidth = Math.max(3, bh * 0.14);
    ctx.beginPath();
    ctx.moveTo(tx, y - bh * 0.25);
    ctx.lineTo(tx, y + bh * 1.25);
    ctx.stroke();
    roundRectPath(ctx, x, y, mw, bh, bh / 2);
    ctx.lineWidth = Math.max(3, bh * 0.12);
    ctx.stroke();
    // 판정 값 보기 (설정의 '관절 점 보기'를 켰을 때): 100%가 되면 기준 통과
    if ((CONFIG.view.showLandmarks || this.host.debug) && this.prompt && this.phase === 'prompt') {
      strokeText(ctx, `맞은 정도 ${Math.round(this.ratio[i] * 100)}%`, x + mw / 2, y - bh * 0.9, { size: bh * 0.7, fill: '#fff', font: "'Jua'", line: 0.2 });
      const more = detail(this.prompt.id, this.metric[i], this.base[i]);
      if (more) strokeText(ctx, more, x + mw / 2, y + bh * 2.9, { size: bh * 0.55, fill: '#fff', font: "'Jua'", line: 0.2 });
    }
    // 버티기 (기준을 넘으면 차오름)
    if (this.phase === 'prompt' && this.hold[i] > 0) {
      const k = clamp(this.hold[i] / this.cfg.holdSec, 0, 1);
      strokeText(ctx, `버티기 ${Math.round(k * 100)}%`, x + mw / 2, y + bh * 2, { size: bh * 0.75, fill: '#fff', font: "'Jua'" });
    }
    ctx.restore();
  }

  // 따라 할 표정 카드
  #card(ctx, C, h, now) {
    const r = h * 0.04;
    ctx.save();
    ctx.fillStyle = INK;
    roundRectPath(ctx, C.x + h * 0.012, C.y + h * 0.015, C.w, C.h, r);
    ctx.fill();
    roundRectPath(ctx, C.x, C.y, C.w, C.h, r);
    ctx.fillStyle = '#FFFDF6';
    ctx.fill();
    ctx.lineWidth = h * 0.007;
    ctx.strokeStyle = INK;
    ctx.stroke();
    // 위쪽 이름표
    const fs = h * 0.035;
    ctx.font = `${fs}px 'Black Han Sans', sans-serif`;
    const label = this.mode === 1 ? '이 표정!' : '먼저 따라 해요!';
    const tw = ctx.measureText(label).width + fs;
    roundRectPath(ctx, C.x + h * 0.025, C.y - fs * 0.6, tw, fs * 1.4, fs * 0.3);
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.fillStyle = '#FFD400';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, C.x + h * 0.025 + tw / 2, C.y + fs * 0.1);

    const e = this.prompt;
    if (!e || this.phase === 'intro') {
      strokeText(ctx, '준비~', C.x + C.w / 2, C.y + C.h * 0.45, { size: h * 0.08, fill: '#FF3D8B' });
      ctx.restore();
      return;
    }
    const pop = clamp((this.t - this.promptAt) / 0.3, 0, 1);
    const scale = 0.6 + 0.4 * (1 - Math.pow(1 - pop, 3)) + (pop < 1 ? 0 : Math.sin(now * 3) * 0.015);
    const faceR = Math.min(C.w * 0.26, h * 0.15) * scale;
    const fx = C.x + C.w / 2, fy = C.y + C.h * 0.36;
    // 버티기 고리 (가장 많이 버틴 사람 기준)
    const best = Math.max(...this.hold.slice(0, this.mode));
    const k = clamp(best / this.cfg.holdSec, 0, 1);
    ctx.lineWidth = h * 0.018;
    ctx.strokeStyle = 'rgba(23,19,31,.12)';
    ctx.beginPath();
    ctx.arc(fx, fy, faceR * 1.22, 0, Math.PI * 2);
    ctx.stroke();
    if (k > 0 && this.phase === 'prompt') {
      ctx.strokeStyle = '#FFB800';
      ctx.beginPath();
      ctx.arc(fx, fy, faceR * 1.22, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
      ctx.stroke();
    }
    drawExprPic(ctx, fx, fy, faceR, e, this.host.mirror);
    // 이름과 도움말
    strokeText(ctx, e.name, fx, C.y + C.h * 0.7, { size: Math.min(h * 0.07, C.w * 0.11), fill: '#FFD400' });
    ctx.fillStyle = '#5D566E';
    ctx.font = `${h * 0.034}px 'Jua', sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(e.sub, fx, C.y + C.h * 0.81);
    // 남은 시간 막대
    if (this.phase === 'prompt') {
      const limit = this.mode === 1 ? this.promptLimit : this.cfg.roundSec2P;
      const left = clamp(1 - this.phaseT / limit, 0, 1);
      const bx = C.x + C.w * 0.1, bw = C.w * 0.8, by = C.y + C.h * 0.89, bh = h * 0.018;
      roundRectPath(ctx, bx, by, bw, bh, bh / 2);
      ctx.fillStyle = 'rgba(23,19,31,.12)';
      ctx.fill();
      roundRectPath(ctx, bx, by, bw * left, bh, bh / 2);
      ctx.fillStyle = left > 0.3 ? '#2EC4FF' : '#FF4747';
      ctx.fill();
    }
    ctx.restore();
  }

  #topPill(ctx, w, h, text, sub, warn) {
    const fs = h * 0.05;
    ctx.save();
    ctx.font = `${fs}px 'Black Han Sans', sans-serif`;
    const tw = Math.max(ctx.measureText(text).width + fs * 1.6, h * 0.3);
    const bx = w / 2 - tw / 2, by = h * 0.025, bh = fs * 1.5;
    roundRectPath(ctx, bx + h * 0.006, by + h * 0.008, tw, bh, bh / 2);
    ctx.fillStyle = INK;
    ctx.fill();
    roundRectPath(ctx, bx, by, tw, bh, bh / 2);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.lineWidth = h * 0.006;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, w / 2, by + bh * 0.54);
    ctx.restore();
    strokeText(ctx, sub, w / 2, by + bh + h * 0.035, { size: h * 0.032, fill: warn ? '#FFD400' : '#fff', font: "'Jua'", line: 0.22 });
  }

  // 베스트 표정 사진 (폴라로이드처럼 잠깐)
  #drawPhoto(ctx, w, h) {
    const P = this.photo;
    if (!P) return;
    const age = this.t - P.at;
    if (age > 2.2) return;
    const inK = clamp(age / 0.25, 0, 1), outK = clamp((age - 1.8) / 0.4, 0, 1);
    const pw = h * 0.3, ph = h * 0.36;
    const x = this.mode === 1 ? w * 0.05 + h * 0.66 * 0.95 - pw * 0.55 : P.who ? w * 0.6 : w * 0.4 - pw;
    const y = h * 0.12;
    ctx.save();
    ctx.globalAlpha = 1 - outK;
    ctx.translate(x + pw / 2, y + ph / 2 - outK * h * 0.05);
    ctx.rotate(P.rot);
    ctx.scale(1.3 - 0.3 * inK, 1.3 - 0.3 * inK);
    ctx.fillStyle = 'rgba(23,19,31,.35)';
    ctx.fillRect(-pw / 2 + h * 0.01, -ph / 2 + h * 0.012, pw, ph);
    ctx.fillStyle = '#fff';
    ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
    ctx.strokeStyle = INK;
    ctx.lineWidth = h * 0.004;
    ctx.strokeRect(-pw / 2, -ph / 2, pw, ph);
    const m = pw * 0.07, s = pw - m * 2;
    ctx.drawImage(P.canvas, -pw / 2 + m, -ph / 2 + m, s, s);
    ctx.fillStyle = INK;
    ctx.font = `${h * 0.03}px 'Jua', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`베스트 ${P.label}`, 0, ph / 2 - (ph - pw) / 2);
    ctx.restore();
  }

  end() {
    // 사진은 게임이 끝나면 바로 지움
    if (this.photo) {
      this.photo.canvas.width = 0;
      this.photo = null;
    }
  }
}

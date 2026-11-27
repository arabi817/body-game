// =============================================================
//  벽 통과 — 다가오는 벽의 구멍 모양대로 몸을 맞춰요
// -------------------------------------------------------------
//  인식: Pose의 실루엣(분할 마스크). 몸 실루엣 중 구멍 밖(벽)에 걸친 비율이
//        passRatio(10%) 이하면 통과.
//  구멍: 관절 좌표로 굵은 막대 인형을 그려서 만들어요(wall-art.js의 POSES).
//        시작할 때 똑바로 선 모습으로 키와 어깨 너비를 재서 구멍 크기를 학생에게 맞춰요.
//  방식: 1인 solo(벽 10개, 갈수록 빨라짐), make(벽 만들기: 포즈로 벽을 만들고 친구가 도전)
//        2인 versus(각자 자기 벽), coop(두 사람 구멍이 붙은 큰 벽)
//  화면: 설정의 '벽 통과 화면'으로 카메라 원본 / 실루엣만 고를 수 있어요.
//  만든 벽은 사진이 아니라 관절 숫자만 이 브라우저에 저장해요.
//  수치는 js/config.js 의 games.wall 에서 바꿀 수 있어요.
// =============================================================
import { CONFIG } from '../config.js';
import { sfx } from '../core/sound.js';
import { clamp, lerp, roundRectPath, strokeText } from '../core/util.js';
import { getPref, setPref } from '../core/store.js';
import { P, MASK_W } from '../core/detectors.js';
import { POSES, STAND, fillPose, makeWallCanvas, makeGuideCanvas, drawMiniPose } from './wall-art.js';
import * as sprites from '../core/sprites.js';

const INK = '#17131F';
const COLORS = ['#FF4747', '#2F7BFF'];
const SOLO = '#FFD400';
const S0 = 0.12; // 벽이 처음 보일 때 크기

// 똑바로 서 있는지 (키 재기용)
function upright(lm) {
  const need = [P.nose, P.leftShoulder, P.rightShoulder, P.leftHip, P.rightHip, P.leftAnkle, P.rightAnkle];
  if (need.some(k => lm[k].v < 0.5)) return false;
  const sy = (lm[P.leftShoulder].y + lm[P.rightShoulder].y) / 2;
  for (const k of [P.leftWrist, P.rightWrist]) if (lm[k].v > 0.5 && lm[k].y < sy) return false; // 팔은 내려야 함
  return true;
}
function measure(lm, aspect) {
  const sy = (lm[P.leftShoulder].y + lm[P.rightShoulder].y) / 2;
  const top = lm[P.nose].y - (sy - lm[P.nose].y) * 0.85;
  const ankle = Math.max(lm[P.leftAnkle].y, lm[P.rightAnkle].y);
  return {
    H: ankle - top + 0.03,
    floor: ankle + 0.02,
    cx: (lm[P.leftHip].x + lm[P.rightHip].x) / 2,
    sw: Math.abs(lm[P.leftShoulder].x - lm[P.rightShoulder].x) * aspect,
  };
}
function shuffle(a) {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}

export default class WallGame {
  init(host) {
    this.host = host;
  }

  start(players) {
    const cfg = CONFIG.games.wall;
    this.cfg = cfg;
    this.players = players;
    this.mode = players.length;
    this.variant = this.host.options?.variant || (this.mode === 2 ? 'versus' : 'solo');
    this.t = 0;
    this.aspect = 16 / 9;
    this.calib = players.map(() => null);
    this.calAcc = players.map(() => ({ hold: 0, n: 0, H: 0, sw: 0, cx: 0, floor: 0 }));
    this.score = [0, 0];
    this.idx = 0;
    this.total = this.variant === 'coop' ? cfg.wallsCoop : this.variant === 'make' ? 1 : this.mode === 2 ? cfg.walls2P : cfg.walls1P;
    this.queue = this.#makeQueue();
    this.wall = null;
    this.res = null;          // 마지막 판정 결과 연출
    this.lastRes = null;
    this.finished = false;
    this.makeStage = 'maker'; // 벽 만들기: maker → challenger
    this.sil = [{}, {}];      // 실루엣 그림 캐시
    this.#go('calib');
  }

  // 벽 순서 (만든 벽이 있으면 몇 개 섞기)
  #makeQueue() {
    const cfg = this.cfg;
    const custom = shuffle((getPref('customWalls', []) || []).filter(c => c && c.j));
    const out = [];
    let pool = [];
    for (let i = 0; i < this.total; i++) {
      if (!pool.length) pool = shuffle(POSES);
      const a = pool.pop();
      if (this.variant === 'coop') {
        if (!pool.length) pool = shuffle(POSES);
        out.push({ poses: [a, pool.pop()] });
      } else {
        out.push({ poses: [a, a] });
      }
    }
    // 친구가 만든 벽 섞기 (1인, 대결)
    if (this.variant !== 'coop' && this.variant !== 'make' && custom.length) {
      const n = Math.min(cfg.customMix, custom.length, this.total);
      const slots = shuffle([...Array(this.total).keys()]).slice(0, n);
      slots.forEach((s, k) => { out[s] = { poses: [custom[k], custom[k]] }; });
    }
    return out;
  }

  #go(phase) {
    this.phase = phase;
    this.phaseT = 0;
    const ui = this.host.ui;
    if (phase === 'calib') {
      this.calAcc.forEach(a => Object.assign(a, { hold: 0, n: 0 }));
      this.calib = this.players.map(() => null);
      ui.caption('키를 잴게요', { color: 'sky', y: 18, size: 6, hold: 1.2, sub: '똑바로 서서 팔을 내려 주세요' });
    } else if (phase === 'make-count') {
      ui.caption('멋진 포즈를 잡아요!', { color: 'pink', y: 18, size: 6, hold: 1, sub: `${this.cfg.makeCountdownSec}초 뒤에 찰칵` });
    } else if (phase === 'swap') {
      ui.caption('이제 친구 차례!', { color: 'yellow', y: 30, size: 8, hold: 1.4, sub: '만든 사람은 비켜 주고, 친구가 그 자리에 서요' });
    }
  }

  // 템플릿 좌표 → 화면 기준(0~1) 좌표
  #toView(i) {
    const c = this.calib[i];
    const kx = clamp(c.sw / c.H / 0.23, 0.85, 1.2);
    const a = this.aspect;
    return p => [c.cx + (p[0] * c.H * kx) / a, c.floor + p[1] * c.H];
  }

  // 새 벽 만들기
  #startWall() {
    const cfg = this.cfg;
    const spec = this.queue[this.idx];
    const T = this.variant === 'make' ? cfg.approachStartSec : lerp(cfg.approachStartSec, cfg.approachEndSec, this.idx / Math.max(1, this.total - 1));
    this.wall = { spec, T, t: 0, best: [1, 1], body: [0, 0], beeps: 0, parts: null, guide: null, grids: {} };
    this.res = null;
    this.#buildCanvases();
    const ui = this.host.ui;
    const names = this.variant === 'coop' ? `${spec.poses[0].name} + ${spec.poses[1].name}` : spec.poses[0].name;
    ui.caption(names + '!', { color: 'white', y: 16, size: 6, hold: 1.2, rot: -2 });
    sfx.whoosh();
    this.phase = 'approach';
    this.phaseT = 0;
  }

  // 벽 그림, 안내 모양 (화면 크기에 맞춰)
  #buildCanvases() {
    const rect = this.host.camRect();
    const { w, h } = this.host.size();
    const sc = Math.min(1, 1280 / rect.w);
    const holesFor = (players, ox, oy) => players.map(i => {
      const map = this.#toView(i);
      return { J: this.wall.spec.poses[i].j, map: p => { const v = map(p); return [(rect.x + v[0] * rect.w - ox) * sc, (rect.y + v[1] * rect.h - oy) * sc]; }, Hpx: this.calib[i].H * rect.h * sc };
    });
    // 보이는 화면 영역에 맞춘 벽 (영상이 화면보다 크면 넘치는 부분은 잘림)
    const area = { x: Math.max(0, rect.x), y: Math.max(0, rect.y), w: Math.min(w, rect.w), h: Math.min(h, rect.h) };
    const grow = this.cfg.holeMargin;
    let parts;
    if (this.variant === 'versus') {
      parts = [0, 1].map(i => {
        const R = { x: area.x + (i * area.w) / 2, y: area.y, w: area.w / 2, h: area.h };
        return { R, c: makeWallCanvas(R.w * sc, R.h * sc, holesFor([i], R.x, R.y), { grow, palette: this.idx + i }) };
      });
    } else {
      const who = this.mode === 2 ? [0, 1] : [0];
      parts = [{ R: area, c: makeWallCanvas(area.w * sc, area.h * sc, holesFor(who, area.x, area.y), { grow, palette: this.idx }) }];
    }
    const who = this.mode === 2 ? [0, 1] : [0];
    this.wall.parts = parts;
    this.wall.guide = { R: area, c: makeGuideCanvas(area.w * sc, area.h * sc, holesFor(who, area.x, area.y), grow) };
    this.wall.sc = sc;
  }

  // 판정용 구멍 격자 (마스크와 같은 크기)
  #holeGrid(i, gw, gh) {
    const key = `${i}:${gw}x${gh}`;
    if (this.wall.grids[key]) return this.wall.grids[key];
    const c = document.createElement('canvas');
    c.width = gw;
    c.height = gh;
    const g = c.getContext('2d');
    // 대결은 내 구멍만, 협동은 두 구멍 모두 통과 가능
    const holes = this.variant === 'coop' ? [0, 1] : [i];
    for (const k of holes) {
      const map = this.#toView(k);
      fillPose(g, this.wall.spec.poses[k].j, p => { const v = map(p); return [v[0] * gw, v[1] * gh]; }, this.calib[k].H * gh, '#000', this.cfg.holeMargin);
    }
    const d = g.getImageData(0, 0, gw, gh).data;
    const grid = new Uint8Array(gw * gh);
    for (let k = 0; k < grid.length; k++) grid[k] = d[k * 4 + 3] > 100 ? 1 : 0;
    this.wall.grids[key] = grid;
    return grid;
  }

  // 지금 실루엣이 벽에 얼마나 걸쳤는지
  #outside(i) {
    const m = this.#mask(i);
    if (!m) return { body: 0, ratio: 1 };
    const hole = this.#holeGrid(i, m.w, m.h);
    let body = 0, out = 0;
    for (let k = 0; k < m.data.length; k++) {
      if (m.data[k] > 127) {
        body++;
        if (!hole[k]) out++;
      }
    }
    return { body, ratio: body ? out / body : 1 };
  }

  // 실루엣 (디버그 모드에서는 가짜: 스페이스·엔터를 누르면 구멍 모양대로)
  #mask(i) {
    if (!this.host.debug) return this.players[i].pose?.mask || null;
    if (!this.players[i].pose) return null;
    const gw = MASK_W, gh = Math.round(MASK_W / this.aspect);
    const c = this.dbgC || (this.dbgC = document.createElement('canvas'));
    c.width = gw;
    c.height = gh;
    const g = c.getContext('2d');
    const keys = this.host.debugKeys?.() || new Set();
    const fit = i === 0 ? keys.has('Space') : keys.has('Enter') || keys.has('NumpadEnter');
    const cal = this.calib[i] || { H: 0.75, sw: 0.17, cx: this.mode === 2 ? (i ? 0.72 : 0.28) : 0.5, floor: 0.97 };
    const J = fit && this.wall ? this.wall.spec.poses[i].j : this.phase === 'make-count' && this.makeJ ? this.makeJ : STAND;
    const kx = clamp(cal.sw / cal.H / 0.23, 0.85, 1.2);
    fillPose(g, J, p => [(cal.cx + (p[0] * cal.H * kx) / this.aspect) * gw, (cal.floor + p[1] * cal.H) * gh], cal.H * gh, '#000', fit ? 0.8 : 1);
    const d = g.getImageData(0, 0, gw, gh).data;
    const data = new Uint8Array(gw * gh);
    for (let k = 0; k < data.length; k++) data[k] = d[k * 4 + 3];
    return { w: gw, h: gh, data };
  }

  update(frame, dt) {
    this.t += dt;
    if (this.finished) return;
    this.phaseT += dt;
    const cfg = this.cfg;
    const res = frame.results;
    if (res?.aspect) this.aspect = res.aspect;
    const fresh = this.host.debug || (res && res !== this.lastRes);
    if (res) this.lastRes = res;

    switch (this.phase) {
      case 'calib': {
        let all = true;
        this.players.forEach((p, i) => {
          if (this.calib[i]) return;
          all = false;
          const acc = this.calAcc[i];
          if (p.pose && upright(p.pose.lm)) {
            const m = measure(p.pose.lm, this.aspect);
            acc.n++;
            const k = acc.n === 1 ? 1 : 0.15;
            for (const key of ['H', 'sw', 'cx', 'floor']) acc[key] += (m[key] - acc[key]) * k;
            acc.hold += dt;
            if (acc.hold >= cfg.calibSec) {
              this.calib[i] = { H: acc.H, sw: acc.sw, cx: acc.cx, floor: acc.floor };
              sfx.ding();
            }
          } else {
            acc.hold = Math.max(0, acc.hold - dt * 2);
          }
        });
        if (all) {
          this.host.ui.caption('측정 완료!', { color: 'mint', y: 22, size: 6, hold: 0.6 });
          if (this.variant === 'make' && this.makeStage === 'maker') this.#go('make-count');
          else this.#go('gap');
        }
        break;
      }
      case 'gap':
        if (this.phaseT > 1.0) this.#startWall();
        break;
      case 'make-count': {
        const n = cfg.makeCountdownSec;
        const left = Math.ceil(n - this.phaseT);
        if (left !== this.lastCount && left > 0) { this.lastCount = left; sfx.beep(); this.host.ui.caption(String(left), { color: 'white', y: 40, size: 14, hold: 0.4, rot: 0 }); }
        if (this.phaseT >= n) this.#capture();
        break;
      }
      case 'make-show':
        if (this.phaseT > 2.6) {
          this.makeStage = 'challenger';
          this.#go('swap');
        }
        break;
      case 'swap':
        if (this.phaseT > 2.5) this.#go('calib');
        break;
      case 'approach': {
        const W = this.wall;
        W.t += dt;
        const left = W.T - W.t;
        // 마지막 3초 삑삑
        const beep = Math.ceil(left);
        if (beep <= 3 && beep >= 1 && beep !== W.lastBeep) { W.lastBeep = beep; sfx.beep(); }
        // 닿기 직전에는 가장 잘 맞은 순간을 기억
        if (fresh && left <= cfg.judgeWindowSec) {
          this.players.forEach((p, i) => {
            const o = this.#outside(i);
            if (o.body >= cfg.minBodyCells && o.ratio < W.best[i]) { W.best[i] = o.ratio; W.body[i] = o.body; }
          });
        }
        if (W.t >= W.T) this.#judge();
        break;
      }
      case 'result':
        if (this.phaseT > 1.9) {
          this.idx++;
          if (this.idx >= this.total) this.#finish();
          else this.#go('gap');
        }
        break;
    }
  }

  // 벽 만들기: 지금 포즈를 구멍 모양으로 저장
  #capture() {
    const p = this.players[0].pose;
    const c = this.calib[0];
    let J = { ...STAND };
    if (p && c) {
      const lm = p.lm;
      const a = this.aspect;
      const toT = q => [((q.x - c.cx) * a) / c.H, (q.y - c.floor) / c.H];
      // 화면 왼쪽에 있는 팔다리를 L로
      const subjLeftOnLeft = lm[P.leftShoulder].x < lm[P.rightShoulder].x;
      const L = subjLeftOnLeft ? { s: 11, e: 13, w: 15, h: 23, k: 25, a: 27 } : { s: 12, e: 14, w: 16, h: 24, k: 26, a: 28 };
      const R = subjLeftOnLeft ? { s: 12, e: 14, w: 16, h: 24, k: 26, a: 28 } : { s: 11, e: 13, w: 15, h: 23, k: 25, a: 27 };
      const put = (key, idx) => { if (lm[idx].v > 0.4) J[key] = toT(lm[idx]); };
      for (const part of ['s', 'e', 'w', 'h', 'k', 'a']) { put(part + 'L', L[part]); put(part + 'R', R[part]); }
      if (lm[P.nose].v > 0.4) {
        const n = toT(lm[P.nose]);
        J.head = [n[0], n[1] - 0.02];
      }
      J.neck = [(J.sL[0] + J.sR[0]) / 2, (J.sL[1] + J.sR[1]) / 2 - 0.025];
    }
    // 저장 (관절 숫자만)
    const wall = { id: 'c' + Date.now().toString(36), name: '친구가 만든 벽', j: J, at: Date.now() };
    const list = [wall, ...(getPref('customWalls', []) || [])].slice(0, this.cfg.customWallsMax);
    setPref('customWalls', list);
    this.makeJ = J;
    this.queue = [{ poses: [wall, wall] }];
    sfx.shutter();
    this.flash = 1;
    this.host.ui.caption('찰칵! 벽 완성', { color: 'yellow', y: 22, size: 7, hold: 1.4, sub: '모양만 저장하고 사진은 남기지 않아요' });
    this.#go('make-show');
    this.phase = 'make-show';
  }

  #judge() {
    const cfg = this.cfg;
    const W = this.wall;
    const ui = this.host.ui;
    const pass = this.players.map((p, i) => W.body[i] >= cfg.minBodyCells && W.best[i] <= cfg.passRatio);
    const perfect = this.players.map((p, i) => pass[i] && W.best[i] <= cfg.perfectRatio);
    this.res = { pass, perfect, at: this.t };
    this.phase = 'result';
    this.phaseT = 0;
    const loud = ok => {
      if (ok) { sfx.ding(); setTimeout(() => sfx.cheer(1.6), 120); }
      else { sfx.crash(); setTimeout(() => sfx.aww(), 180); }
    };
    if (this.variant === 'coop') {
      const both = pass[0] && pass[1];
      if (both) this.score[0]++;
      ui.caption(both ? (perfect[0] && perfect[1] ? '완벽하게 통과~!' : '둘 다 통과!') : pass[0] || pass[1] ? `${pass[0] ? '2P' : '1P'}가 걸렸어요!` : '둘 다 꽝!', {
        color: both ? 'yellow' : 'pink', y: 30, size: 8, hold: 1.1,
      });
      loud(both);
    } else if (this.mode === 2) {
      pass.forEach((ok, i) => {
        if (ok) this.score[i]++;
        ui.caption(ok ? (perfect[i] ? '완벽!' : '통과!') : '꽝!', { color: ok ? (i ? 'blue' : 'red') : 'white', x: i ? 75 : 25, y: 30, size: 8, hold: 1 });
      });
      loud(pass[0] || pass[1]);
    } else {
      if (pass[0]) this.score[0]++;
      const noBody = W.body[0] < cfg.minBodyCells;
      ui.caption(pass[0] ? (perfect[0] ? '완벽하게 통과~!' : '통과!') : noBody ? '몸이 안 보였어요' : '꽝!', {
        color: pass[0] ? 'yellow' : 'pink', y: 30, size: pass[0] && perfect[0] ? 8 : 10, hold: 1.1,
      });
      loud(pass[0]);
    }
  }

  #finish() {
    if (this.finished) return;
    this.finished = true;
    const cfg = this.cfg;
    const byScore = (list, n) => list.reduce((t, [min, name]) => (n >= min ? name : t), list[0][1]);
    let data;
    if (this.variant === 'make') {
      const ok = this.res?.pass[0];
      data = { noRecord: true, forceMode: 1, unit: '', players: [{ score: ok ? 1 : 0, text: ok ? '도전 성공' : '도전 실패', title: ok ? '벽 통과 장인' : '벽이 이겼다' }] };
    } else if (this.variant === 'coop') {
      data = { recordKey: 'wall.coop', forceMode: 1, unit: `개 / ${this.total}개 함께 통과`, players: [{ score: this.score[0], title: byScore(cfg.titlesCoop, this.score[0]) }] };
    } else if (this.mode === 2) {
      const [a, b] = this.score;
      data = { recordKey: 'wall.duel', unit: '개 통과', players: [a, b].map(s => ({ score: s, title: byScore(cfg.titles, s) })), winner: a === b ? -1 : a > b ? 0 : 1 };
    } else {
      data = { recordKey: 'wall', unit: `개 / ${this.total}개 통과`, players: [{ score: this.score[0], title: byScore(cfg.titles, this.score[0]) }] };
    }
    data.higherIsBetter = true;
    setTimeout(() => this.host.finish(data), 300);
  }

  // ---------------------------------------------------------
  //  그리기
  // ---------------------------------------------------------
  render(ctx) {
    const { w, h } = this.host.size();
    const now = performance.now() / 1000;
    const rect = this.host.camRect();
    const view = CONFIG.view.wallView;
    // 1) 바탕: 카메라 원본 또는 무대
    if (view === 'camera' && !this.host.debug) this.host.drawCamera(ctx, 0.2);
    else this.#drawStage(ctx, w, h);
    // 2) 다가오는 동안 벽은 학생 '뒤'에 있어요 (멀리서 오니까)
    if (this.wall && this.phase === 'approach') this.#drawWall(ctx, h);
    // 3) 학생 실루엣
    this.players.forEach((p, i) => this.#drawSil(ctx, i, rect, view));
    // 4) 안내 모양 (이 모양에 몸을 맞춰요) — 실루엣 위에 흐리게
    if (this.wall && this.phase === 'approach' && this.wall.guide) {
      const G = this.wall.guide;
      ctx.globalAlpha = 0.3;
      ctx.drawImage(G.c, G.R.x, G.R.y, G.R.w, G.R.h);
      ctx.globalAlpha = 1;
    }
    // 5) 닿은 뒤에는 벽이 학생 '앞'으로 지나가요
    if (this.wall && this.phase === 'result') this.#drawWall(ctx, h);
    // 5) 글자와 안내
    this.#drawHud(ctx, w, h, now);
    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${this.flash})`;
      ctx.fillRect(0, 0, w, h);
      this.flash = Math.max(0, this.flash - 0.05);
    }
  }

  #drawStage(ctx, w, h) {
    if (sprites.drawBg(ctx, 'bg-wall', w, h)) return;
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#1E1A33');
    g.addColorStop(1, '#3B3561');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // 바닥 원근선
    const vx = w / 2, vy = h * 0.42;
    ctx.fillStyle = '#2B2650';
    ctx.fillRect(0, h * 0.62, w, h * 0.38);
    ctx.strokeStyle = 'rgba(91,231,255,.18)';
    ctx.lineWidth = Math.max(1, h * 0.003);
    ctx.beginPath();
    for (let k = -8; k <= 8; k++) { ctx.moveTo(vx + (k / 8) * w * 1.6, h); ctx.lineTo(vx + (k / 8) * w * 0.15, h * 0.62); }
    for (let y = h * 0.62, dy = h * 0.02; y < h; y += dy, dy *= 1.35) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
    ctx.stroke();
  }

  // 실루엣: 작은 격자를 크게 늘려서 부드럽게
  #drawSil(ctx, i, rect, view) {
    const m = this.#mask(i);
    if (!m) return;
    const S = this.sil[i];
    if (!S.c || S.c.width !== m.w || S.c.height !== m.h) {
      S.c = document.createElement('canvas');
      S.c.width = m.w;
      S.c.height = m.h;
      S.img = S.c.getContext('2d').createImageData(m.w, m.h);
    }
    const color = this.mode === 2 ? COLORS[i] : SOLO;
    const n = parseInt(color.slice(1), 16);
    const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255;
    const px = S.img.data;
    for (let k = 0; k < m.data.length; k++) {
      px[k * 4] = r; px[k * 4 + 1] = g; px[k * 4 + 2] = b;
      px[k * 4 + 3] = m.data[k] > 90 ? Math.min(255, (m.data[k] - 90) * 2) : 0;
    }
    S.c.getContext('2d').putImageData(S.img, 0, 0);
    ctx.save();
    ctx.globalAlpha = view === 'camera' && !this.host.debug ? 0.55 : 0.95;
    ctx.imageSmoothingEnabled = true;
    // 실패하면 튕겨 나가는 연출
    if (this.res && this.phase === 'result' && !this.res.pass[i]) {
      const k = clamp((this.t - this.res.at) / 0.7, 0, 1);
      const e = 1 - Math.pow(1 - k, 3);
      const c = this.calib[i];
      const cx = rect.x + (c ? c.cx : 0.5) * rect.w, cy = rect.y + (c ? c.floor - c.H / 2 : 0.5) * rect.h;
      ctx.translate(cx, cy - e * rect.h * 0.15);
      ctx.rotate(e * (i ? 1 : -1) * 0.9);
      ctx.scale(1 - e * 0.55, 1 - e * 0.55);
      ctx.translate(-cx, -cy);
      ctx.globalAlpha *= 1 - e * 0.6;
    }
    ctx.drawImage(S.c, rect.x, rect.y, rect.w, rect.h);
    ctx.restore();
  }

  #drawWall(ctx, h) {
    const W = this.wall;
    let s, alpha = 1, shakeX = 0;
    if (this.phase === 'approach') {
      const k = clamp(W.t / W.T, 0, 1);
      s = S0 + (1 - S0) * k * k;
      alpha = lerp(0.55, 0.95, k);
    } else {
      const rt = this.t - this.res.at;
      const anyFail = this.res.pass.some(p => !p);
      const allFail = this.res.pass.every(p => !p);
      if (allFail || (this.variant === 'coop' && anyFail)) {
        s = 1;
        alpha = Math.max(0, 0.95 - Math.max(0, rt - 1.2));
        shakeX = Math.sin(rt * 60) * h * 0.012 * Math.max(0, 1 - rt / 0.6);
      } else {
        s = 1 + rt * 1.6;
        alpha = Math.max(0, 0.95 - rt * 1.4);
      }
    }
    W.parts.forEach((part, pi) => {
      const R = part.R;
      // 대결: 통과한 쪽 벽만 지나가고, 걸린 쪽 벽은 멈춰서 흔들림
      let ps = s, pa = alpha, px = shakeX;
      if (this.phase === 'result' && this.variant === 'versus') {
        const rt = this.t - this.res.at;
        if (this.res.pass[pi]) { ps = 1 + rt * 1.6; pa = Math.max(0, 0.95 - rt * 1.4); px = 0; }
        else { ps = 1; pa = Math.max(0, 0.95 - Math.max(0, rt - 1.2)); px = Math.sin(rt * 60) * h * 0.012 * Math.max(0, 1 - rt / 0.6); }
      }
      const vx = R.x + R.w / 2, vy = R.y + R.h * 0.42;
      ctx.globalAlpha = pa;
      ctx.drawImage(part.c, vx + (R.x - vx) * ps + px, vy + (R.y - vy) * ps, R.w * ps, R.h * ps);
    });
    ctx.globalAlpha = 1;
  }

  #drawHud(ctx, w, h, now) {
    const cfg = this.cfg;
    const rect = this.host.camRect();
    // 위쪽: 몇 번째 벽, 점수
    if (this.variant !== 'make') {
      strokeText(ctx, `벽 ${Math.min(this.idx + 1, this.total)} / ${this.total}`, h * 0.04, h * 0.06, { size: h * 0.045, fill: '#fff', align: 'left' });
      const sc = this.variant === 'coop' ? `함께 통과 ${this.score[0]}` : this.mode === 2 ? `1P ${this.score[0]} : ${this.score[1]} 2P` : `통과 ${this.score[0]}`;
      strokeText(ctx, sc, w - h * 0.04, h * 0.06, { size: h * 0.05, fill: '#FFD400', align: 'right' });
    }
    // 포즈 이름 + 작은 그림
    if (this.wall && this.phase === 'approach') {
      const names = this.variant === 'coop' ? [this.wall.spec.poses[0], this.wall.spec.poses[1]] : [this.wall.spec.poses[0]];
      const label = names.map(p => p.name).join(' + ');
      const fs = h * 0.04;
      ctx.save();
      ctx.font = `${fs}px 'Black Han Sans', sans-serif`;
      const tw = ctx.measureText(label).width + fs * 1.4 + names.length * fs * 1.4;
      const bx = w / 2 - tw / 2, by = h * 0.025, bh = fs * 1.8;
      roundRectPath(ctx, bx, by, tw, bh, bh / 2);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.lineWidth = h * 0.005;
      ctx.strokeStyle = INK;
      ctx.stroke();
      names.forEach((p, k) => drawMiniPose(ctx, p.j, bx + fs * 1.1 + k * fs * 1.4, by + bh * 0.92, fs * 1.4, this.mode === 2 ? COLORS[k] : SOLO));
      ctx.fillStyle = INK;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, bx + fs * 0.7 + names.length * fs * 1.4, by + bh * 0.54);
      ctx.restore();
      // 마지막 3초 숫자
      const left = this.wall.T - this.wall.t;
      if (left <= 3 && left > 0) strokeText(ctx, String(Math.ceil(left)), w / 2, h * 0.2, { size: h * 0.12, fill: '#FFD400' });
      else strokeText(ctx, '구멍 모양에 몸을 맞춰요', w / 2, h * 0.92, { size: h * 0.04, fill: '#fff', font: "'Jua'" });
    }
    // 키 재기
    if (this.phase === 'calib') {
      this.players.forEach((p, i) => {
        const cx = this.mode === 2 ? (i ? 0.72 : 0.28) : 0.5;
        const x = rect.x + cx * rect.w;
        const done = !!this.calib[i];
        const k = done ? 1 : clamp(this.calAcc[i].hold / cfg.calibSec, 0, 1);
        // 서 있을 자리 안내 (점선 사람)
        ctx.save();
        ctx.globalAlpha = 0.5;
        ctx.setLineDash([h * 0.015, h * 0.012]);
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = h * 0.005;
        const H = h * 0.62, fy = h * 0.93;
        ctx.beginPath();
        ctx.arc(x, fy - H * 0.92, H * 0.08, 0, Math.PI * 2);
        ctx.moveTo(x, fy - H * 0.83); ctx.lineTo(x, fy - H * 0.5);
        ctx.moveTo(x - H * 0.12, fy - H * 0.8); ctx.lineTo(x - H * 0.15, fy - H * 0.47);
        ctx.moveTo(x + H * 0.12, fy - H * 0.8); ctx.lineTo(x + H * 0.15, fy - H * 0.47);
        ctx.moveTo(x, fy - H * 0.5); ctx.lineTo(x - H * 0.08, fy);
        ctx.moveTo(x, fy - H * 0.5); ctx.lineTo(x + H * 0.08, fy);
        ctx.stroke();
        ctx.restore();
        // 진행 고리
        const ry = h * 0.2;
        ctx.lineWidth = h * 0.014;
        ctx.strokeStyle = 'rgba(255,255,255,.25)';
        ctx.beginPath();
        ctx.arc(x, ry, h * 0.05, 0, Math.PI * 2);
        ctx.stroke();
        ctx.strokeStyle = done ? '#2BE38A' : this.mode === 2 ? COLORS[i] : SOLO;
        ctx.beginPath();
        ctx.arc(x, ry, h * 0.05, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k);
        ctx.stroke();
        strokeText(ctx, done ? '완료' : this.mode === 2 ? `${i + 1}P` : '키 재는 중', x, ry, { size: h * 0.026, fill: '#fff', font: "'Jua'", line: 0.2 });
      });
      strokeText(ctx, '머리부터 발끝까지 보이게, 똑바로 서서 팔을 내려요', w / 2, h * 0.92, { size: h * 0.038, fill: '#fff', font: "'Jua'" });
    }
    if (this.phase === 'make-count') {
      strokeText(ctx, '포즈를 잡고 멈춰요!', w / 2, h * 0.92, { size: h * 0.045, fill: '#FFD400' });
    }
    // 벽 만들기: 만든 구멍 미리보기
    if (this.phase === 'make-show' && this.makeJ) {
      const s = h * 0.5;
      ctx.save();
      roundRectPath(ctx, w / 2 - s * 0.5, h * 0.3, s, s * 0.95, s * 0.06);
      ctx.fillStyle = 'rgba(255,253,246,.95)';
      ctx.fill();
      ctx.lineWidth = h * 0.006;
      ctx.strokeStyle = INK;
      ctx.stroke();
      drawMiniPose(ctx, this.makeJ, w / 2, h * 0.3 + s * 0.88, s * 0.72, '#FF3D8B');
      ctx.restore();
    }
  }

  end() {
    this.wall = null;
    this.sil = [{}, {}];
  }
}

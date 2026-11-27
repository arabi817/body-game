// =============================================================
//  댄스 (베타) — 아바타를 따라 춤추고 점수 받기
// -------------------------------------------------------------
//  안무 = 시간별 관절 좌표 (dance-data.js). 음악은 선생님 컴퓨터의 파일을 그때그때 골라요.
//  채점: judgeEverySec(0.5초)마다 팔다리 마디의 '방향 각도'를 기준 안무와 비교해요.
//   - 몸 크기, 서 있는 자리와 상관없이 같은 기준
//   - 학생은 보고 따라 하니까 조금 늦어요. 그 박자 앞뒤(lagSec)에서 가장 잘 맞은 순간으로 채점
//   - 평균 각도 차이가 perfectDeg 이하면 PERFECT, greatDeg 이하 GREAT, goodDeg 이하 GOOD, 그보다 크면 MISS
//  수치는 js/config.js 의 games.dance 에서 바꿀 수 있어요.
// =============================================================
import { CONFIG } from '../config.js';
import { sfx } from '../core/sound.js';
import { clamp, strokeText, roundRectPath } from '../core/util.js';
import { P } from '../core/detectors.js';
import { builtinChoreos, poseAt, segAngles, poseError, fromLandmarks, JOINTS, SEGMENTS } from './dance-data.js';
import { makeMusic } from './dance-music.js';
import { drawStage, placePose, drawAvatar, drawGhost, drawCamPanel, drawJudge, drawProgress, JUDGE_STYLE } from './dance-art.js';

const COLORS = ['#FF4747', '#2F7BFF'];
const POINTS = { perfect: 100, great: 70, good: 40, miss: 0 };
const INK = '#17131F';

export default class DanceGame {
  init(host) {
    this.host = host;
  }

  start(players) {
    const cfg = CONFIG.games.dance;
    const opt = this.host.options?.dance || {};
    this.cfg = cfg;
    this.players = players;
    this.mode = players.length;
    this.ch = opt.choreo || builtinChoreos()[0];
    this.offset = Number(opt.offset ?? this.ch.offset ?? 0) || 0;
    this.mirror = opt.mirror ?? true;
    this.music = makeMusic(this.ch, opt.music || (this.ch.builtin ? { kind: 'synth' } : { kind: 'none' }));
    this.musicAt = -this.offset;            // 안무 시간이 여기에 오면 음악 0초를 틀어요
    this.c = Math.min(0, -this.offset);     // 안무 시간 (초)
    this.musicOn = false;
    this.musicFail = false;
    this.nextT = cfg.judgeEverySec;         // 다음에 채점할 안무 시간
    this.refCache = new Map();
    this.p = players.map((pl, i) => ({
      score: 0, combo: 0, maxCombo: 0, judged: 0, counts: { perfect: 0, great: 0, good: 0, miss: 0 },
      last: null, lastAt: -9, hist: [], cx: this.mode === 2 ? (i ? 0.75 : 0.25) : 0.5,
    }));
    this.dbgFollow = [false, false];
    this.dbgPose = [null, null];
    this.t = 0;
    this.finished = false;
    this.endIn = -1;
    this.lastRes = null;
    const tol = cfg.difficultyScale[cfg.difficulty] || 1;
    this.th = { perfect: cfg.perfectDeg * tol, great: cfg.greatDeg * tol, good: cfg.goodDeg * tol };
    this.host.ui.caption(this.ch.title, { color: 'pink', y: 30, size: 7, hold: 1.2, sub: '아바타를 거울처럼 따라 춰요' });
  }

  // ---------------------------------------------------------
  update(frame, dt) {
    this.t += dt;
    if (this.finished) return;
    const cfg = this.cfg;
    const res = frame.results;
    const aspect = res?.aspect || 16 / 9;
    const fresh = this.host.debug || (res && res !== this.lastRes);
    if (res) this.lastRes = res;

    // ---------- 시계 (음악이 돌면 음악 시간에 맞춤) ----------
    this.c += dt;
    if (!this.musicOn && !this.musicFail && this.c >= this.musicAt && this.endIn < 0) {
      this.musicOn = true;
      Promise.resolve(this.music.start(Math.max(0, this.c - this.musicAt))).then(ok => {
        if (ok === false) {
          this.musicFail = true;
          this.host.ui.toast('음악을 틀지 못했어요. 음악 없이 계속해요', 'error', 4);
        }
      });
    }
    if (this.musicOn && this.music.playing) {
      const target = this.music.time - this.offset;
      const d = target - this.c;
      if (Math.abs(d) > 0.3) this.c = target;
      else this.c += d * 0.3;
    }

    // ---------- 학생 자세 기록 ----------
    if (fresh) {
      this.players.forEach((pl, i) => {
        const P1 = this.p[i];
        let pose = pl.pose;
        if (this.host.debug) pose = this.#debugPose(i, pose, aspect);
        if (!pose) return;
        const f = fromLandmarks(pose.lm, aspect, this.host.mirror);
        if (!f) return;
        P1.hist.push({ c: this.c, ang: segAngles(f.pts) });
        const ls = pose.lm[P.leftShoulder], rs = pose.lm[P.rightShoulder];
        P1.cx += ((ls.x + rs.x) / 2 - P1.cx) * 0.1;
        while (P1.hist.length && P1.hist[0].c < this.c - 2) P1.hist.shift();
      });
    }

    // ---------- 채점 (박자가 지나고 lagSec 뒤에) ----------
    while (this.endIn < 0 && this.nextT <= this.ch.duration && this.c >= this.nextT + cfg.lagSec) {
      const T = this.nextT;
      this.nextT += cfg.judgeEverySec;
      const refs = this.#refs(T);
      if (!refs) continue;
      this.p.forEach((P1, i) => this.#judge(i, T, refs));
    }

    // ---------- 끝 ----------
    if (this.endIn < 0 && this.c >= this.ch.duration + cfg.lagSec + 0.3) {
      this.endIn = 1.6;
      this.host.ui.caption('끝!', { color: 'yellow', y: 34, size: 12, hold: 1.2 });
      sfx.cheer();
    } else if (this.endIn >= 0) {
      this.endIn -= dt;
      if (this.endIn <= 0.6) this.music.stop();
      if (this.endIn <= 0) this.#finish();
    }
  }

  // 그 박자 앞뒤 기준 자세 3개 (각도로 미리 계산)
  #refs(T) {
    const key = Math.round(T * 100);
    if (this.refCache.has(key)) return this.refCache.get(key);
    const D = this.ch.duration;
    const list = [T - 0.15, T, T + 0.15].map(t => segAngles(poseAt(this.ch, clamp(t, 0, D)).pts));
    // 기준 안무의 팔이 안 보이는 구간은 채점하지 않아요
    const ok = list.some(a => a.slice(0, 4).filter(v => v != null).length >= 3);
    const out = ok ? list : null;
    this.refCache.set(key, out);
    return out;
  }

  #judge(i, T, refs) {
    const cfg = this.cfg;
    const P1 = this.p[i];
    let best = 180;
    for (const h of P1.hist) {
      if (h.c < T - 0.12 || h.c > T + cfg.lagSec) continue;
      for (const r of refs) {
        const e = poseError(r, h.ang);
        if (e.judge && e.err != null && e.err < best) best = e.err;
      }
    }
    const j = best <= this.th.perfect ? 'perfect' : best <= this.th.great ? 'great' : best <= this.th.good ? 'good' : 'miss';
    P1.counts[j]++;
    P1.judged++;
    P1.score += POINTS[j];
    P1.last = j;
    P1.lastAt = this.t;
    P1.lastErr = best;
    if (j === 'miss') P1.combo = 0;
    else {
      P1.combo++;
      P1.maxCombo = Math.max(P1.maxCombo, P1.combo);
      if (P1.combo % 10 === 0) {
        sfx.combo(P1.combo / 10 + 1);
        const x = this.mode === 2 ? (i ? 85 : 15) : 76;
        this.host.ui.caption(`${P1.combo} 콤보!`, { color: this.mode === 2 ? (i ? 'blue' : 'red') : 'yellow', x, y: 22, size: 6, hold: 0.7 });
      }
    }
  }

  // 디버그: 스페이스(1P)/엔터(2P)를 누르고 있으면 기준 안무를 조금 늦게 따라 춰요
  #debugPose(i, pose, aspect) {
    const keys = this.host.debugKeys?.() || new Set();
    const follow = keys.has(i === 0 ? 'Space' : 'Enter');
    this.dbgFollow[i] = follow;
    this.dbgPose[i] = null;
    if (!follow || !pose) return pose;
    const ref = poseAt(this.ch, clamp(this.c - 0.2, 0, this.ch.duration));
    const mirror = this.host.mirror;
    const cxView = this.mode === 2 ? (i ? 0.75 : 0.25) : 0.5;
    const hipRawX = (mirror ? 1 - cxView : cxView) * aspect;
    const s = 0.19, hipY = 0.6;
    const lm = pose.lm.map(p => ({ ...p }));
    JOINTS.forEach((name, n) => {
      const q = ref.pts[n];
      if (!q) return;
      const rawX = (hipRawX + q[0] * s) / aspect;
      lm[P[name]] = { x: mirror ? 1 - rawX : rawX, y: hipY + q[1] * s, z: 0, v: 0.99 };
    });
    this.dbgPose[i] = { ...pose, lm };
    return this.dbgPose[i];
  }

  #finish() {
    if (this.finished) return;
    this.finished = true;
    const G = this.cfg.grades;
    const players = this.p.map(P1 => {
      const pct = P1.judged ? Math.round((P1.score / (P1.judged * 100)) * 100) : 0;
      const grade = (G.find(([min]) => pct >= min) || G[G.length - 1])[1];
      const c = P1.counts;
      return {
        score: pct, text: `${grade} ${pct}%`, title: this.cfg.titles[grade] || '',
        note: `퍼펙트 ${c.perfect}, 그레이트 ${c.great}, 굿 ${c.good}, 미스 ${c.miss}, 최대 콤보 ${P1.maxCombo}`,
      };
    });
    const winner = this.mode === 2 ? (players[0].score === players[1].score ? -1 : players[0].score > players[1].score ? 0 : 1) : undefined;
    this.host.finish({ recordKey: 'dance', unit: '', higherIsBetter: true, players, winner, subtitle: this.ch.title });
  }

  // ---------------------------------------------------------
  //  그리기
  // ---------------------------------------------------------
  render(ctx) {
    const { w, h } = this.host.size();
    const now = performance.now() / 1000;
    const cfg = this.cfg;
    const bpm = this.ch.bpm || 120;
    const beat = Math.max(0, this.c) / (60 / bpm);
    drawStage(ctx, w, h, now, beat);
    const two = this.mode === 2;
    const ref = poseAt(this.ch, clamp(this.c, 0, this.ch.duration));
    const happy = this.p.some(P1 => P1.last === 'perfect' && this.t - P1.lastAt < 0.6) ? 1 : 0;

    // 기준 아바타
    const ax = two ? w * 0.5 : w * 0.3, ay = two ? h * 0.66 : h * 0.62, as = two ? h * 0.16 : h * 0.2;
    // 그림자
    ctx.fillStyle = 'rgba(0,0,0,.3)';
    ctx.beginPath();
    ctx.ellipse(ax, ay + as * 1.68, as * 1.1, as * 0.16, 0, 0, Math.PI * 2);
    ctx.fill();
    drawAvatar(ctx, placePose(ref, { x: ax, y: ay, s: as, mirror: this.mirror, rootScale: 0.6 }), as, { t: this.t, happy });

    // 다음 동작 미리보기
    const gs = two ? h * 0.2 : h * 0.26;
    const gx = two ? w / 2 - gs / 2 : w * 0.035, gy = two ? h * 0.1 : h * 0.17;
    roundRectPath(ctx, gx, gy, gs, gs * 1.12, gs * 0.1);
    ctx.fillStyle = 'rgba(23,19,31,.55)';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(255,255,255,.35)';
    ctx.stroke();
    const nextPose = poseAt(this.ch, clamp(this.c + cfg.previewSec, 0, this.ch.duration));
    const ns = gs * 0.2;
    drawGhost(ctx, placePose(nextPose, { x: gx + gs / 2, y: gy + gs * 0.62, s: ns, mirror: this.mirror, rootScale: 0 }), ns, '#5BE7FF', 0.85);
    strokeText(ctx, '다음 동작', gx + gs / 2, gy + gs * 1.02, { size: gs * 0.1, fill: '#fff', font: "'Jua'", line: 0.2 });

    // 진행 막대 + 지금 동작 이름
    const pw = two ? w * 0.4 : w * 0.5, px = two ? w * 0.3 : w * 0.035, py = two ? h * 0.955 : h * 0.09;
    const cue = this.#cue();
    drawProgress(ctx, px, py, pw, h * 0.014, this.c / this.ch.duration, two ? '' : `${this.ch.title}${cue ? `  |  ${cue}` : ''}`);

    // 학생 카메라 창 + 판정
    if (!two) {
      const P1 = this.p[0];
      const cw = w * 0.4, ch = h * 0.78, cx = w * 0.57, cy = h * 0.16;
      this.#panel(ctx, 0, cx, cy, cw, ch, '나', '#FFD400');
      strokeText(ctx, `${P1.score.toLocaleString()}점`, w - h * 0.04, h * 0.08, { size: h * 0.06, fill: '#FFD400', align: 'right' });
    } else {
      [0, 1].forEach(i => {
        const cw = w * 0.27, ch = h * 0.7, cx = i ? w * 0.71 : w * 0.02, cy = h * 0.2;
        this.#panel(ctx, i, cx, cy, cw, ch, `${i + 1}P`, COLORS[i]);
        strokeText(ctx, `${this.p[i].score.toLocaleString()}`, i ? w - h * 0.04 : h * 0.04, h * 0.09, { size: h * 0.065, fill: COLORS[i], align: i ? 'right' : 'left' });
      });
      if (cue) strokeText(ctx, cue, w / 2, h * 0.36, { size: h * 0.04, fill: '#fff', font: "'Jua'", line: 0.2 });
    }

    // 시작 전 안내
    if (this.c < 0) {
      strokeText(ctx, `${Math.ceil(-this.c)}`, ax, h * 0.45, { size: h * 0.14, fill: '#FFD400' });
    }
    if (this.musicFail && this.t < 6) strokeText(ctx, '음악 없이 진행 중', w / 2, h * 0.97, { size: h * 0.028, fill: '#fff', font: "'Jua'", line: 0.2 });
  }

  #panel(ctx, i, x, y, w, h, label, color) {
    const P1 = this.p[i];
    const pl = this.players[i];
    const age = this.t - P1.lastAt;
    const glow = P1.last && age < 0.35 ? JUDGE_STYLE[P1.last].color : null;
    drawCamPanel(ctx, {
      video: this.host.video, mirror: this.host.mirror, debug: this.host.debug, cx: P1.cx, x, y, w, h,
      pose: (this.host.debug && this.dbgPose[i]) || pl.pose, color, label, glow,
    });
    if (P1.last) drawJudge(ctx, x + w / 2, y + h * 0.16, h * 0.11, P1.last, age);
    if (P1.combo >= 2) {
      strokeText(ctx, `${P1.combo}`, x + w / 2, y + h * 0.88, { size: h * 0.09, fill: '#fff' });
      strokeText(ctx, '콤보', x + w / 2, y + h * 0.95, { size: h * 0.035, fill: '#fff', font: "'Jua'", line: 0.2 });
    }
    if (CONFIG.view.showLandmarks && P1.lastErr != null) {
      strokeText(ctx, `각도 차이 ${Math.round(P1.lastErr)}도 (PERFECT ${Math.round(this.th.perfect)}도 이하)`, x + w / 2, y + h + h * 0.04, { size: h * 0.032, fill: '#fff', font: "'Jua'", line: 0.2 });
    }
  }

  #cue() {
    const cues = this.ch.cues;
    if (!cues?.length) return '';
    let cur = '';
    for (const [t, name] of cues) if (this.c >= t - 0.3) cur = name;
    return cur;
  }

  // 휴대폰 카메라가 끊겨 게임이 멈출 때 음악도 같이 멈췄다가 이어서
  pause(on) {
    if (on) {
      if (this.musicOn && this.music.playing) { this.music.stop(); this.musicPaused = true; }
    } else if (this.musicPaused) {
      this.musicPaused = false;
      Promise.resolve(this.music.start(Math.max(0, this.c + this.offset)));
    }
  }

  end() {
    this.music?.dispose();
  }
}

export { SEGMENTS };

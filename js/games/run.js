// =============================================================
//  제자리 50m 달리기 — 팔을 빨리 흔들수록 빨리 달려요
// -------------------------------------------------------------
//  인식: Pose의 양 손목(15, 16번)이 위아래로 움직이는 빠르기
//        ÷ 어깨 너비 → 카메라와 가깝든 멀든 공정하게
//        너무 느린 흔들기(minArmSpeed 아래)는 무시, 한 번에 크게 튀는 값(maxStep)은 잘라냄
//  1인: 50m 기록 도전 + 내 최고 기록 '고스트'와 함께 달리기 (고스트는 이 브라우저에만 저장)
//  2인: 위아래 두 레인에서 경주, 결승선 사진 판정
//  수치는 js/config.js 의 games.run 에서 바꿀 수 있어요.
// =============================================================
import { CONFIG } from '../config.js';
import { sfx } from '../core/sound.js';
import { clamp, roundRectPath, strokeText } from '../core/util.js';
import { getPref, setPref } from '../core/store.js';
import { P } from '../core/detectors.js';
import { drawCamWindow } from '../core/draw.js';

const INK = '#17131F';
const COLORS = ['#FF4747', '#2F7BFF'];
const SOLO = '#FFB800';

// 팔 흔들기 세기 재기 (어깨 너비/초)
class ArmMeter {
  constructor() {
    this.prev = null;
    this.v = 0;
  }
  update(pose, dt, aspect) {
    const cfg = CONFIG.games.run;
    const decay = () => { this.v *= Math.pow(0.05, dt); this.prev = null; };
    if (!pose || dt <= 0) return decay();
    const lm = pose.lm;
    const ls = lm[P.leftShoulder], rs = lm[P.rightShoulder];
    if (ls.v < 0.5 || rs.v < 0.5) return decay();
    const sw = Math.hypot((ls.x - rs.x) * aspect, ls.y - rs.y);
    if (sw < 0.02) return decay();
    const sy = (ls.y + rs.y) / 2; // 어깨 높이를 빼서 몸이 들썩이는 건 무시
    const cur = [lm[P.leftWrist], lm[P.rightWrist]].map(w => (w.v > 0.4 ? (w.y - sy) / sw : null));
    if (this.prev) {
      let sum = 0, n = 0;
      cur.forEach((c, i) => {
        if (c == null || this.prev[i] == null) return;
        sum += Math.min(Math.abs(c - this.prev[i]), cfg.maxStep) / dt;
        n++;
      });
      const inst = n ? sum / n : 0;
      this.v += (inst - this.v) * Math.min(1, dt * 6);
    }
    this.prev = cur;
  }
}

export default class RunGame {
  init(host) {
    this.host = host;
  }

  start(players) {
    const cfg = CONFIG.games.run;
    this.cfg = cfg;
    this.k = cfg.difficultyScale[cfg.difficulty] ?? 1;
    this.players = players;
    this.mode = players.length;
    this.D = cfg.distance;
    this.runners = players.map((p, i) => ({
      id: i, x: 0, v: 0, effort: 0, shown: 0, finished: false, time: null, phase: i * 1.3, stepAcc: 0,
      meter: new ArmMeter(), color: this.mode === 2 ? COLORS[i] : SOLO, label: this.mode === 2 ? `${i + 1}P` : '나',
      lowFor: 0,
    }));
    this.t = 0;              // 실제 시간
    this.clock = 0;          // 경주 시간 (슬로모션이어도 정확)
    this.timeScale = 1;
    this.started = false;
    this.gunAt = 2.5 + Math.random() * 0.6;
    this.said = {};
    this.capCool = 0;
    this.leader = -1;
    this.samples = [];
    this.lastRes = null;
    this.lastResT = 0;
    this.finished = false;
    this.endIn = -1;
    this.firstFinishClock = null;
    this.photo = null;
    this.photoPending = false;
    // 고스트 (1인, 내 최고 기록)
    const g = this.mode === 1 ? getPref('runGhost', null) : null;
    this.ghost = g && Array.isArray(g.samples) && g.samples.length > 2 && g.distance === this.D ? { ...g, x: 0, phase: 0, v: 0 } : null;
    this.ghostSide = 0; // 고스트보다 앞(1) / 뒤(-1)
  }

  // 중계 자막 (자막끼리 겹치지 않게 잠깐 쉬기)
  #say(text, opt = {}) {
    if (this.capCool > 0 && !opt.force) return;
    this.capCool = 2.2;
    this.host.ui.caption(text, { style: 'bar', color: 'yellow', y: 84, size: 4.2, hold: 1.3, rot: -2, ...opt });
  }

  update(frame, dt) {
    this.t += dt; // 경주가 끝나도 사진 판정 연출은 계속 움직이게
    if (this.finished) return;
    const cfg = this.cfg;
    this.capCool -= dt;
    const res = frame.results;
    const aspect = res?.aspect || 16 / 9;
    // 새 인식 결과가 왔을 때만 팔 속도 계산 (인식은 1초에 약 30번)
    if (res && res !== this.lastRes) {
      const detDt = Math.min(0.2, this.t - this.lastResT);
      this.lastRes = res;
      this.lastResT = this.t;
      this.runners.forEach((r, i) => r.meter.update(this.players[i].pose, detDt, aspect));
    }
    const lo = cfg.minArmSpeed * this.k, hi = cfg.maxArmSpeed * this.k;
    for (const r of this.runners) {
      r.effort = clamp((r.meter.v - lo) / (hi - lo), 0, 1);
      r.shown += (r.effort - r.shown) * Math.min(1, dt * 10);
    }

    // ---------- 출발 전: 제자리에, 차렷, 탕! ----------
    if (!this.started) {
      const ui = this.host.ui;
      if (!this.said.mark && this.t > 0.2) { this.said.mark = 1; ui.caption('제자리에~', { color: 'white', y: 36, size: 8, hold: 0.7, rot: 0 }); sfx.beep(); }
      if (!this.said.set && this.t > 1.3) { this.said.set = 1; ui.caption('차렷!', { color: 'white', y: 36, size: 9, hold: 0.5, rot: 0 }); sfx.beep(); }
      if (this.t >= this.gunAt) {
        this.started = true;
        sfx.gun();
        ui.caption('탕!', { color: 'yellow', y: 36, size: 14, hold: 0.4, rot: -6 });
        setTimeout(() => sfx.cheer(1.2), 150);
      }
      return;
    }

    // ---------- 경주 ----------
    const D = this.D;
    const slow = this.runners.some(r => !r.finished && r.x > D - cfg.slowMoMeters && r.x < D);
    this.timeScale += ((slow ? cfg.slowMoScale : 1) - this.timeScale) * Math.min(1, dt * 8);
    const sdt = dt * this.timeScale;
    this.clock += sdt;

    for (const r of this.runners) {
      const target = r.finished ? 0 : cfg.topSpeed * Math.pow(r.effort, 0.85);
      const rate = target > r.v ? cfg.accel : r.finished ? 1.2 : cfg.decel;
      r.v += (target - r.v) * Math.min(1, rate * sdt);
      const before = r.x;
      r.x += r.v * sdt;
      r.phase += (r.v * sdt) / 1.0 * Math.PI;
      // 발소리
      r.stepAcc += r.v * sdt;
      if (r.stepAcc > 1.0 && r.v > 1) { r.stepAcc = 0; if (this.timeScale > 0.8) sfx.step(this.mode === 2 ? (r.id ? 0.4 : -0.4) : 0, 0.9 + r.id * 0.15); }
      if (!r.finished && r.x >= D) {
        r.finished = true;
        r.time = this.clock - (r.x - D) / Math.max(r.v, 0.01);
        this.#onFinish(r, before);
      }
      // 1인: 팔이 멈췄으면 응원
      if (this.mode === 1 && !r.finished) {
        r.lowFor = r.effort < 0.08 ? r.lowFor + dt : 0;
        if (r.lowFor > 2.2 && this.clock > 1.5) { r.lowFor = 0; this.#say('팔을 더 힘차게!', { color: 'pink' }); }
      }
    }

    // 고스트 위치 (최고 기록을 그대로 재생)
    if (this.ghost) {
      const s = this.ghost.samples;
      let gx = s[s.length - 1][1];
      for (let i = 1; i < s.length; i++) {
        if (s[i][0] >= this.clock) {
          const [t0, x0] = s[i - 1], [t1, x1] = s[i];
          gx = x0 + (x1 - x0) * ((this.clock - t0) / Math.max(1e-6, t1 - t0));
          break;
        }
      }
      const gv = (gx - this.ghost.x) / Math.max(1e-6, sdt);
      this.ghost.v = sdt > 0 ? gv : this.ghost.v;
      this.ghost.phase += (gx - this.ghost.x) * Math.PI;
      this.ghost.x = gx;
      const me = this.runners[0];
      const side = me.x > gx + 0.3 ? 1 : me.x < gx - 0.3 ? -1 : this.ghostSide;
      if (side !== this.ghostSide && this.clock > 2 && !me.finished) {
        this.#say(side === 1 ? '고스트를 앞질렀어요!' : '고스트가 앞서가요!', { color: side === 1 ? 'yellow' : 'sky' });
      }
      this.ghostSide = side;
    }
    // 1인 기록 남기기 (0.1초마다)
    if (this.mode === 1 && (!this.samples.length || this.clock - this.samples[this.samples.length - 1][0] >= 0.1)) {
      this.samples.push([+this.clock.toFixed(2), +this.runners[0].x.toFixed(2)]);
    }

    // ---------- 중계 ----------
    const lead = this.runners.reduce((a, b) => (b.x > a.x ? b : a));
    if (!this.said.dash && lead.v > 5) { this.said.dash = 1; this.#say(this.mode === 2 ? `${lead.label} 치고 나갑니다!` : '치고 나갑니다!'); }
    if (!this.said.half && lead.x > D / 2) { this.said.half = 1; this.#say('반환점 통과!'); }
    if (!this.said.last && lead.x > D * 0.8) { this.said.last = 1; this.#say('마지막 스퍼트!', { force: true, color: 'pink' }); }
    if (this.mode === 2) {
      const [a, b] = this.runners;
      const now = Math.abs(a.x - b.x) > 0.6 ? (a.x > b.x ? 0 : 1) : this.leader;
      if (now !== this.leader && this.leader !== -1 && this.clock > 2 && !a.finished && !b.finished) this.#say(`${now + 1}P 역전!`, { color: now ? 'sky' : 'pink' });
      this.leader = now;
    }

    // ---------- 끝 ----------
    const all = this.runners.every(r => r.finished);
    if (this.endIn < 0) {
      if (all) this.endIn = this.mode === 2 ? 1.2 : 1.6;
      else if (this.firstFinishClock != null && this.clock - this.firstFinishClock > 8) this.endIn = 1.0;
      else if (this.clock >= cfg.timeLimitSec) {
        this.#say('시간 끝!', { force: true, color: 'white' });
        sfx.whistle();
        this.endIn = 1.4;
      }
    } else {
      this.endIn -= dt;
      if (this.endIn <= 0) this.#finish();
    }
  }

  #onFinish(r) {
    const ui = this.host.ui;
    if (this.firstFinishClock == null) {
      this.firstFinishClock = this.clock;
      sfx.whistle();
      setTimeout(() => sfx.cheer(2), 120);
      if (this.mode === 2) {
        this.photoPending = true; // 다음 그리기에서 결승선 사진 찍기
        ui.caption(`${r.label} 골인!`, { color: r.id ? 'blue' : 'red', y: 30, size: 9, hold: 1 });
      } else {
        ui.caption('골인!', { color: 'yellow', y: 30, size: 11, hold: 1 });
      }
    } else {
      ui.caption(`${r.label} 골인!`, { color: r.id ? 'blue' : 'red', y: 30, size: 7, hold: 0.8 });
      sfx.ding();
    }
  }

  #finish() {
    if (this.finished) return;
    this.finished = true;
    const cfg = this.cfg;
    const title = r => (r.finished ? cfg.titles.find(([max]) => r.time < max)?.[1] || cfg.titles[cfg.titles.length - 1][1] : cfg.titleDnf);
    const entry = r => (r.finished
      ? { score: +r.time.toFixed(2), text: `${r.time.toFixed(2)}초`, title: title(r) }
      : { score: +(1000 + this.D - r.x).toFixed(1), text: `완주 못 함 (${Math.floor(r.x)}m)`, title: title(r) });
    const data = { recordKey: this.D === 100 ? 'run' : `run.${this.D}m`, unit: '', higherIsBetter: false, players: this.runners.map(entry) };
    if (this.mode === 2) {
      const [a, b] = this.runners;
      let w;
      if (a.finished && b.finished) w = Math.abs(a.time - b.time) < 0.005 ? -1 : a.time < b.time ? 0 : 1;
      else if (a.finished !== b.finished) w = a.finished ? 0 : 1;
      else w = Math.abs(a.x - b.x) < 0.05 ? -1 : a.x > b.x ? 0 : 1;
      data.winner = w;
      if (this.photo) {
        // 사진 판정 보여 주고 결과로
        this.photo.show = this.t;
        this.photo.text = w === -1 ? '똑같이 들어왔어요!' : a.finished && b.finished ? `${w + 1}P가 ${Math.abs(a.time - b.time).toFixed(2)}초 앞섰어요` : `${w + 1}P 승리!`;
        sfx.shutter();
        this.host.ui.caption('사진 판정!', { color: 'white', y: 18, size: 7, hold: 1.6, rot: -3 });
        setTimeout(() => this.host.finish(data), 2400);
        return;
      }
    } else {
      const me = this.runners[0];
      if (me.finished && (!this.ghost || me.time < this.ghost.time)) {
        setPref('runGhost', { time: me.time, distance: this.D, samples: this.samples });
        if (this.ghost) this.host.ui.caption('새 최고 기록!', { color: 'pink', y: 30, size: 9, hold: 1 });
      }
    }
    setTimeout(() => this.host.finish(data), 500);
  }

  // ---------------------------------------------------------
  //  그리기
  // ---------------------------------------------------------
  render(ctx) {
    const { w, h } = this.host.size();
    const now = performance.now() / 1000;
    const D = this.D;
    const viewM = 18;
    const ppm = w / viewM;
    const lead = Math.max(...this.runners.map(r => r.x));
    const camX = clamp(lead - viewM * 0.6, -4, D + 6 - viewM);
    const sx = m => (m - camX) * ppm;
    const trackTop = h * 0.46, laneH = h * 0.22;
    const lanes = this.mode === 2 ? [trackTop + laneH * 0.5, trackTop + laneH * 1.5] : [trackTop + laneH * 0.5, trackTop + laneH * 1.5];

    this.#drawStadium(ctx, w, h, camX, ppm, now, trackTop);
    this.#drawTrack(ctx, w, h, sx, trackTop, laneH, now);

    // 고스트 (1인 위 레인)
    if (this.mode === 1) {
      if (this.ghost) {
        drawRunner(ctx, sx(this.ghost.x), lanes[0] + laneH * 0.38, laneH * 0.95, this.ghost.phase, this.started ? this.ghost.v : 0, '#FFFFFF', 0.45);
        strokeText(ctx, `고스트 ${this.ghost.time.toFixed(2)}초`, sx(this.ghost.x), lanes[0] - laneH * 0.62, { size: h * 0.028, fill: '#fff', font: "'Jua'", line: 0.2 });
      } else {
        strokeText(ctx, '첫 기록이 고스트가 돼요', w * 0.5, lanes[0], { size: h * 0.035, fill: 'rgba(255,255,255,.85)', font: "'Jua'", line: 0.18 });
      }
    }
    // 선수
    this.runners.forEach((r, i) => {
      const lane = this.mode === 2 ? lanes[i] : lanes[1];
      const x = sx(r.x);
      if (x < -laneH * 0.3) {
        // 화면 밖(뒤처짐) 알림
        strokeText(ctx, `◀ ${r.label} ${Math.ceil(lead - r.x)}m 뒤`, w * 0.09, lane, { size: h * 0.035, fill: r.color, line: 0.2 });
        return;
      }
      drawRunner(ctx, x, lane + laneH * 0.38, laneH * 0.95, r.phase, r.v, r.color, 1, this.mode === 2 ? `${i + 1}` : '');
      // 머리 위 이름표
      strokeText(ctx, r.label, x, lane - laneH * 0.62, { size: h * 0.034, fill: r.color, line: 0.22 });
    });

    // 결승선 사진 (2인, 처음 들어온 순간)
    if (this.photoPending) {
      this.photoPending = false;
      const fx = sx(D);
      const c = document.createElement('canvas');
      const scale = ctx.canvas.width / w;
      const cw = w * 0.34, ch = laneH * 2.2;
      c.width = Math.round(cw * scale);
      c.height = Math.round(ch * scale);
      c.getContext('2d').drawImage(ctx.canvas, (fx - cw * 0.5) * scale, (trackTop - laneH * 0.1) * scale, cw * scale, ch * scale, 0, 0, c.width, c.height);
      this.photo = { canvas: c, show: null };
    }

    this.#drawHud(ctx, w, h, now);
    // 슬로모션: 위아래 검은 띠
    const k = clamp((1 - this.timeScale) / (1 - this.cfg.slowMoScale), 0, 1);
    if (k > 0.02) {
      ctx.fillStyle = `rgba(23,19,31,${0.9 * k})`;
      ctx.fillRect(0, 0, w, h * 0.07 * k);
      ctx.fillRect(0, h - h * 0.07 * k, w, h * 0.07 * k);
      strokeText(ctx, '슬로모션', w - h * 0.12, h * 0.035, { size: h * 0.03 * k + 1, fill: '#FFD400', font: "'Jua'", line: 0.15 });
    }
    this.#drawPhoto(ctx, w, h);
  }

  #drawStadium(ctx, w, h, camX, ppm, now, trackTop) {
    const g = ctx.createLinearGradient(0, 0, 0, trackTop);
    g.addColorStop(0, '#5EC8FF');
    g.addColorStop(1, '#BDEBFF');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, trackTop);
    // 관중석 (조금 느리게 움직여서 깊이감)
    const standTop = h * 0.15, standBot = trackTop - h * 0.06;
    ctx.fillStyle = '#3B3561';
    ctx.fillRect(0, standTop, w, standBot - standTop);
    const rows = 5, rowH = (standBot - standTop) / rows;
    const par = camX * ppm * 0.45;
    const cheer = !this.started || this.runners.some(r => r.x > this.D - 15);
    const colors = ['#FF4747', '#FFD400', '#2EC4FF', '#1FCB7B', '#FF8A00', '#FFFFFF', '#FF3D8B', '#9B5DE5'];
    const step = h * 0.035;
    for (let rI = 0; rI < rows; rI++) {
      const y = standTop + rowH * (rI + 0.55);
      ctx.fillStyle = rI % 2 ? '#463F72' : '#504880';
      ctx.fillRect(0, standTop + rowH * rI + rowH * 0.62, w, rowH * 0.38);
      const off = ((par * (0.8 + rI * 0.05)) % step + step) % step;
      for (let x = -off, n = Math.floor((par * (0.8 + rI * 0.05)) / step); x < w + step; x += step, n++) {
        const seed = Math.abs((n * 73856093) ^ (rI * 19349663)) % 997;
        const jump = cheer ? Math.max(0, Math.sin(now * 9 + seed)) * rowH * 0.18 : 0;
        ctx.fillStyle = colors[seed % colors.length];
        ctx.beginPath();
        ctx.arc(x, y - jump, step * 0.32, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // 광고판 띠
    ctx.fillStyle = '#FFD400';
    ctx.fillRect(0, standBot, w, h * 0.06);
    ctx.strokeStyle = INK;
    ctx.lineWidth = h * 0.005;
    ctx.strokeRect(-5, standBot, w + 10, h * 0.06);
    const boardM = 9;
    ctx.fillStyle = INK;
    ctx.font = `${h * 0.032}px 'Black Han Sans', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let m = Math.floor(camX / boardM) * boardM; m < camX + w / ppm + boardM; m += boardM) {
      const x = (m - camX) * ppm;
      ctx.fillText((m / boardM) % 2 ? '팔을 힘차게!' : '들썩들썩 챌린지', x, standBot + h * 0.031);
    }
  }

  #drawTrack(ctx, w, h, sx, trackTop, laneH, now) {
    const D = this.D;
    ctx.fillStyle = '#E4683F';
    ctx.fillRect(0, trackTop, w, h - trackTop);
    // 레인 선
    ctx.strokeStyle = 'rgba(255,255,255,.9)';
    ctx.lineWidth = h * 0.006;
    ctx.beginPath();
    for (let i = 0; i <= 2; i++) {
      const y = trackTop + laneH * i + (i === 0 ? h * 0.004 : 0);
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
    }
    ctx.stroke();
    // 10m마다 표시
    ctx.font = `${h * 0.03}px 'Black Han Sans', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let m = 0; m <= D; m += 10) {
      const x = sx(m);
      if (x < -50 || x > w + 50) continue;
      ctx.strokeStyle = m === 0 ? '#fff' : 'rgba(255,255,255,.55)';
      ctx.lineWidth = m === 0 ? h * 0.012 : h * 0.004;
      ctx.beginPath();
      ctx.moveTo(x, trackTop);
      ctx.lineTo(x, trackTop + laneH * 2);
      ctx.stroke();
      if (m > 0 && m < D) {
        ctx.fillStyle = 'rgba(255,255,255,.8)';
        ctx.fillText(`${m}m`, x, trackTop + laneH * 2 + h * 0.04);
      }
    }
    // 출발선 글자
    const s0 = sx(0);
    if (s0 > -100 && s0 < w + 100) strokeText(ctx, '출발', s0, trackTop + laneH * 2 + h * 0.04, { size: h * 0.032, fill: '#fff', line: 0.2 });
    // 결승선 (체크 무늬 + 기둥 + 테이프)
    const fx = sx(D);
    if (fx > -200 && fx < w + 200) {
      const cell = laneH * 0.12;
      for (let yy = 0; yy < laneH * 2; yy += cell) {
        for (let c = 0; c < 2; c++) {
          ctx.fillStyle = (Math.floor(yy / cell) + c) % 2 ? '#fff' : INK;
          ctx.fillRect(fx - cell + c * cell, trackTop + yy, cell, cell);
        }
      }
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = INK;
      ctx.lineWidth = h * 0.005;
      for (const yy of [trackTop - h * 0.2, trackTop + laneH * 2]) {
        ctx.fillRect(fx - h * 0.008, yy - h * 0.02, h * 0.016, h * 0.25);
        ctx.strokeRect(fx - h * 0.008, yy - h * 0.02, h * 0.016, h * 0.25);
      }
      // 현수막
      const bw = h * 0.3, bh = h * 0.07, by = trackTop - h * 0.24;
      roundRectPath(ctx, fx - bw / 2, by, bw, bh, bh * 0.2);
      ctx.fillStyle = '#FF3D8B';
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.font = `${bh * 0.62}px 'Black Han Sans', sans-serif`;
      ctx.fillText('결승', fx, by + bh * 0.54);
      // 테이프 (먼저 들어오면 끊어짐)
      if (this.firstFinishClock == null) {
        ctx.strokeStyle = '#FFD400';
        ctx.lineWidth = h * 0.008;
        ctx.beginPath();
        ctx.moveTo(fx, trackTop - h * 0.02);
        ctx.lineTo(fx, trackTop + laneH * 2);
        ctx.stroke();
      }
    }
  }

  #drawHud(ctx, w, h, now) {
    const D = this.D;
    // 위쪽: 진행 막대
    const bx = w * 0.2, bw = w * 0.42, by = h * 0.045, bh = h * 0.022;
    roundRectPath(ctx, bx, by, bw, bh, bh / 2);
    ctx.fillStyle = 'rgba(23,19,31,.55)';
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillRect(bx + bw - bh * 0.2, by - bh * 0.6, bh * 0.4, bh * 2.2);
    const dot = (x, color, alpha = 1) => {
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.strokeStyle = INK;
      ctx.lineWidth = h * 0.004;
      ctx.beginPath();
      ctx.arc(bx + bw * clamp(x / D, 0, 1), by + bh / 2, bh * 0.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.globalAlpha = 1;
    };
    if (this.ghost) dot(this.ghost.x, '#fff', 0.6);
    this.runners.forEach(r => dot(r.x, r.color));
    strokeText(ctx, '0m', bx - h * 0.04, by + bh / 2, { size: h * 0.026, fill: '#fff', font: "'Jua'", line: 0.2 });
    strokeText(ctx, `${D}m`, bx + bw + h * 0.05, by + bh / 2, { size: h * 0.026, fill: '#fff', font: "'Jua'", line: 0.2 });
    // 경주 시간
    strokeText(ctx, `${this.clock.toFixed(2)}초`, w * 0.1, h * 0.055, { size: h * 0.06, fill: '#fff' });
    // 팔 흔들기 막대 (레인 왼쪽)
    const trackTop = h * 0.46, laneH = h * 0.22;
    this.runners.forEach((r, i) => {
      const lane = this.mode === 2 ? i : 1;
      const mx = w * 0.015, my = trackTop + laneH * lane + laneH * 0.12, mw = h * 0.035, mh = laneH * 0.76;
      roundRectPath(ctx, mx, my, mw, mh, mw / 2);
      ctx.fillStyle = 'rgba(23,19,31,.6)';
      ctx.fill();
      const f = clamp(r.shown, 0, 1);
      if (f > 0.01) {
        ctx.save();
        roundRectPath(ctx, mx, my, mw, mh, mw / 2);
        ctx.clip();
        ctx.fillStyle = f > 0.85 ? '#FFD400' : r.color;
        ctx.fillRect(mx, my + mh * (1 - f), mw, mh * f);
        ctx.restore();
      }
      roundRectPath(ctx, mx, my, mw, mh, mw / 2);
      ctx.strokeStyle = INK;
      ctx.lineWidth = h * 0.005;
      ctx.stroke();
    });
    // 카메라 창 (오른쪽 위)
    const camH = h * 0.2, camW = camH * 16 / 9;
    drawCamWindow(ctx, {
      video: this.host.video, mirror: this.host.mirror, x: w - camW - h * 0.03, y: h * 0.02, w: camW, h: camH,
      poses: this.players.map(p => p.pose), colors: this.mode === 2 ? COLORS : [SOLO], debug: this.host.debug,
      label: this.started ? '' : '팔 흔들어 보기',
    });
    if (!this.started) {
      const a = 0.65 + 0.35 * Math.sin(now * 6);
      ctx.globalAlpha = a;
      strokeText(ctx, '총소리가 나면 팔을 힘차게 흔들어요!', w / 2, h * 0.36, { size: h * 0.045, fill: '#fff', font: "'Jua'" });
      ctx.globalAlpha = 1;
    }
  }

  #drawPhoto(ctx, w, h) {
    const P = this.photo;
    if (!P || P.show == null) return;
    const age = this.t - P.show;
    const k = clamp(age / 0.25, 0, 1);
    // 번쩍
    if (age < 0.25) {
      ctx.fillStyle = `rgba(255,255,255,${1 - age / 0.25})`;
      ctx.fillRect(0, 0, w, h);
    }
    const pw = w * 0.42, ph = pw * (P.canvas.height / P.canvas.width) + h * 0.1;
    ctx.save();
    ctx.translate(w / 2, h * 0.55);
    ctx.rotate(-0.03);
    ctx.scale(0.8 + 0.2 * k, 0.8 + 0.2 * k);
    ctx.fillStyle = 'rgba(23,19,31,.4)';
    ctx.fillRect(-pw / 2 + h * 0.012, -ph / 2 + h * 0.015, pw, ph);
    ctx.fillStyle = '#fff';
    ctx.fillRect(-pw / 2, -ph / 2, pw, ph);
    ctx.strokeStyle = INK;
    ctx.lineWidth = h * 0.005;
    ctx.strokeRect(-pw / 2, -ph / 2, pw, ph);
    const m = pw * 0.04;
    ctx.drawImage(P.canvas, -pw / 2 + m, -ph / 2 + m, pw - m * 2, (pw - m * 2) * (P.canvas.height / P.canvas.width));
    ctx.fillStyle = INK;
    ctx.font = `${h * 0.04}px 'Black Han Sans', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(P.text || '', 0, ph / 2 - h * 0.05);
    ctx.restore();
  }

  end() {
    if (this.photo) this.photo.canvas.width = 0;
    this.photo = null;
  }
}

// ---------------------------------------------------------
//  달리는 사람 (직접 그린 그림)
//  x, y = 발밑, s = 키, phase = 달리기 동작 단계, speed = 빠르기(m/초)
// ---------------------------------------------------------
function drawRunner(ctx, x, y, s, phase, speed, color, alpha = 1, number = '') {
  const amp = clamp(speed / 7, 0.12, 1);
  const idle = speed < 0.3;
  const bob = idle ? Math.sin(performance.now() / 300) * s * 0.01 : Math.abs(Math.sin(phase)) * s * 0.035 * amp;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y - bob);
  ctx.rotate(0.14 * amp);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const skin = alpha < 1 ? '#EDEFF5' : '#FFD9B8';
  const shorts = alpha < 1 ? '#C9CEDA' : '#2B2540';
  const lw = s * 0.085;
  const hip = { x: 0, y: -s * 0.43 };
  const sh = { x: s * 0.02, y: -s * 0.72 };
  const limb = (pts, col, width = lw) => {
    ctx.strokeStyle = INK;
    ctx.lineWidth = width + s * 0.03;
    ctx.beginPath();
    pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
    ctx.stroke();
    ctx.strokeStyle = col;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  const leg = ph => {
    const a1 = idle ? 0.08 * Math.sign(Math.sin(ph)) : Math.sin(ph) * 0.95 * amp;
    const bend = idle ? 0.1 : (0.25 + Math.max(0, -Math.cos(ph)) * 1.4) * amp;
    const L = s * 0.22;
    const knee = { x: hip.x + Math.sin(a1) * L, y: hip.y + Math.cos(a1) * L };
    const a2 = a1 - bend;
    const foot = { x: knee.x + Math.sin(a2) * L, y: knee.y + Math.cos(a2) * L };
    return [hip, knee, foot];
  };
  const arm = ph => {
    // 위팔은 앞뒤로 흔들고(아래가 0), 아래팔은 앞으로 접힘
    const a1 = idle ? 0.15 : -Math.sin(ph) * 1.0 * amp;
    const L = s * 0.16;
    const el = { x: sh.x + Math.sin(a1) * L, y: sh.y + Math.cos(a1) * L };
    const a2 = a1 + 1.5;
    const hand = { x: el.x + Math.sin(a2) * L * 0.9, y: el.y + Math.cos(a2) * L * 0.9 };
    return [sh, el, hand];
  };
  // 뒤쪽 팔다리
  limb(leg(phase + Math.PI), shade(skin));
  limb(arm(phase), shade(skin), lw * 0.85);
  // 몸통 (운동복)
  roundRectPath(ctx, -s * 0.11, -s * 0.76, s * 0.24, s * 0.36, s * 0.07);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = s * 0.025;
  ctx.stroke();
  roundRectPath(ctx, -s * 0.11, -s * 0.47, s * 0.24, s * 0.1, s * 0.04);
  ctx.fillStyle = shorts;
  ctx.fill();
  ctx.stroke();
  if (number) {
    ctx.fillStyle = '#fff';
    ctx.font = `${s * 0.13}px 'Black Han Sans', sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(number, s * 0.01, -s * 0.6);
  }
  // 앞쪽 팔다리
  limb(leg(phase), skin);
  limb(arm(phase + Math.PI), skin, lw * 0.85);
  // 머리와 머리띠
  ctx.fillStyle = skin;
  ctx.strokeStyle = INK;
  ctx.lineWidth = s * 0.025;
  ctx.beginPath();
  ctx.arc(s * 0.05, -s * 0.88, s * 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = color;
  ctx.fillRect(-s * 0.065, -s * 0.95, s * 0.23, s * 0.045);
  ctx.strokeRect(-s * 0.065, -s * 0.95, s * 0.23, s * 0.045);
  ctx.fillStyle = INK;
  ctx.beginPath();
  ctx.arc(s * 0.11, -s * 0.87, s * 0.016, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function shade(hex) {
  // 뒤쪽 팔다리는 조금 어둡게
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * 0.82), g = Math.round(((n >> 8) & 255) * 0.82), b = Math.round((n & 255) * 0.82);
  return `rgb(${r},${g},${b})`;
}

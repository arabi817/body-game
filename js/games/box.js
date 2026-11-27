// =============================================================
//  권투 — 방식 4가지 (기획서 밖에서 선생님 요청으로 추가한 게임)
//   1인 mitt: 미트 치기 / 1인 fight: 곰 복서와 대결 (box-fight.js)
//   2인 mitt2: 미트 치기 대결 / 2인 duel: 펀치 많이 하기 대결 (box-fight.js)
//  아래 MittGame은 '미트 치기'예요. 맨 아래 BoxGame이 고른 방식에 맞는 게임을 골라 돌려요.
// -------------------------------------------------------------
//  인식: Pose의 손목·손가락(15~20번)과 코(0번), 어깨(11, 12번)
//   - 펀치: 손이 punchSpeed보다 빠르게 미트를 지나가면 맞음 (powerSpeed보다 빠르면 강펀치)
//   - 피하기: 코가 어깨 가운데에서 어깨 너비의 leanAmount만큼 옆으로 가면 피한 것
//  손 위치는 과일 베기처럼 '어깨 주변 손 닿는 범위'를 화면(2인은 내 반쪽)으로 늘려 써요.
//  1인: timeSec초, 맷집 hearts개 / 2인: timeSec초 점수 대결
//  수치는 js/config.js 의 games.box 에서 바꿀 수 있어요.
// =============================================================
import { CONFIG } from '../config.js';
import { sfx } from '../core/sound.js';
import { clamp, rand, lerp, roundRectPath, strokeText } from '../core/util.js';
import { P } from '../core/detectors.js';
import { drawCamWindow } from '../core/draw.js';
import * as sprites from '../core/sprites.js';
import { drawRingBg, drawGlove, drawBurst, drawHeart } from './box-art.js';
import { FightGame, DuelGame } from './box-fight.js';

const INK = '#17131F';
const COLORS = ['#FF4747', '#2F7BFF'];
const PAD_COLORS = ['#FFD400', '#FF8A00', '#2EC4FF', '#1FCB7B'];

export class MittGame {
  init(host) {
    this.host = host;
  }

  start(players) {
    const cfg = CONFIG.games.box;
    this.cfg = cfg;
    this.players = players;
    this.mode = players.length;
    this.t = 0;
    this.score = [0, 0];
    this.hearts = cfg.hearts;
    this.pads = [];
    this.fx = [];
    this.hands = players.map(() => ({ L: { trail: [], speed: 0 }, R: { trail: [], speed: 0 } }));
    this.lean = [0, 0];
    this.combo = [0, 0];
    this.nextPad = [0.6, 0.6];
    this.attack = null;
    this.nextAttack = cfg.attackEverySec * 0.8;
    this.shake = 0;
    this.flash = [0, 0];
    this.lastRes = null;
    this.finished = false;
    this.endIn = -1;
    sfx.bell(2);
    this.host.ui.caption('경기 시작!', { color: 'yellow', y: 30, size: 9, hold: 0.8, sub: '미트를 펀치! 큰 주먹은 머리를 기울여 피해요' });
  }

  #region(i) {
    const { w } = this.host.size();
    if (this.mode === 1) return [0, w];
    return i === 0 ? [0, w / 2] : [w / 2, w];
  }

  // 손 위치 (어깨 주변 범위 → 내 화면 영역) + 머리 기울기
  #read(i, aspect) {
    const { w, h } = this.host.size();
    const cfg = this.cfg;
    const out = { hands: {}, lean: 0 };
    if (this.host.debug) {
      const m = this.host.debugMouse?.();
      const keys = this.host.debugKeys?.() || new Set();
      const [l, r] = i === 0 ? ['ArrowLeft', 'ArrowRight'] : ['KeyA', 'KeyD'];
      out.lean = keys.has(l) ? -1 : keys.has(r) ? 1 : 0;
      if (m && m.down && (this.mode === 1 || (m.x < w / 2 ? 0 : 1) === i)) out.hands.R = { x: m.x, y: m.y };
      return out;
    }
    const pose = this.players[i].pose;
    if (!pose) return out;
    const lm = pose.lm;
    const ls = lm[P.leftShoulder], rs = lm[P.rightShoulder];
    if (ls.v < 0.5 || rs.v < 0.5) return out;
    const sw = Math.hypot((ls.x - rs.x) * aspect, ls.y - rs.y);
    if (sw < 0.03) return out;
    const mx = (ls.x + rs.x) / 2, my = (ls.y + rs.y) / 2;
    if (lm[P.nose].v > 0.5) out.lean = ((lm[P.nose].x - mx) * aspect) / sw / cfg.leanAmount;
    const W = (cfg.reachWidth * sw) / aspect, H = cfg.reachHeight * sw;
    const bx = mx - W / 2, by = my - cfg.reachLift * sw - H / 2;
    const [x0, x1] = this.#region(i);
    for (const [key, wr, ix, pk] of [['L', P.leftWrist, P.leftIndex, P.leftPinky], ['R', P.rightWrist, P.rightIndex, P.rightPinky]]) {
      const pts = [lm[ix], lm[pk]].filter(p => p.v > 0.4);
      const p = pts.length ? { x: pts.reduce((s, q) => s + q.x, 0) / pts.length, y: pts.reduce((s, q) => s + q.y, 0) / pts.length } : lm[wr].v > 0.4 ? lm[wr] : null;
      if (!p) continue;
      const u = clamp((p.x - bx) / W, -0.05, 1.05), v = clamp((p.y - by) / H, -0.05, 1.05);
      out.hands[key] = { x: clamp(x0 + u * (x1 - x0), 0, w), y: v * h };
    }
    return out;
  }

  update(frame, dt) {
    this.t += dt;
    if (this.finished) return;
    const cfg = this.cfg;
    const { w, h } = this.host.size();
    const res = frame.results;
    const aspect = res?.aspect || 16 / 9;
    const fresh = this.host.debug || (res && res !== this.lastRes);
    if (res) this.lastRes = res;
    const prog = clamp(this.t / cfg.timeSec, 0, 1);

    // ---------- 손 움직임 → 펀치 ----------
    if (fresh) {
      this.players.forEach((p, i) => {
        const r = this.#read(i, aspect);
        this.lean[i] += (r.lean - this.lean[i]) * 0.5;
        for (const key of ['L', 'R']) {
          const hd = this.hands[i][key];
          const pt = r.hands[key];
          if (!pt) { hd.trail = []; hd.speed = 0; continue; }
          const prev = hd.trail[hd.trail.length - 1];
          const cur = prev && this.t - prev.t < 0.2 ? { x: prev.x + (pt.x - prev.x) * 0.75, y: prev.y + (pt.y - prev.y) * 0.75, t: this.t } : { x: pt.x, y: pt.y, t: this.t };
          if (prev && cur.t - prev.t > 0.001) {
            const d = Math.hypot(cur.x - prev.x, cur.y - prev.y);
            hd.speed += (d / h / (cur.t - prev.t) - hd.speed) * 0.6;
            if (hd.speed >= cfg.punchSpeed && d < h * 0.5) this.#hitPads(i, prev, cur, hd.speed);
          }
          hd.trail.push(cur);
          while (hd.trail.length && this.t - hd.trail[0].t > 0.15) hd.trail.shift();
        }
      });
    }

    // ---------- 미트 나오기 ----------
    for (let i = 0; i < this.mode; i++) {
      this.nextPad[i] -= dt;
      const alive = this.pads.filter(p => p.owner === i && !p.hit).length;
      if (this.nextPad[i] <= 0 && alive < 3 && !this.attack) {
        this.nextPad[i] = lerp(cfg.padEverySec, cfg.padEveryMinSec, prog) * rand(0.8, 1.2);
        this.#spawnPad(i, prog);
      }
    }
    for (const p of this.pads) p.age += dt;
    const before = this.pads.length;
    this.pads = this.pads.filter(p => (p.hit ? this.t - p.hitAt < 0.35 : p.age < p.life));
    if (this.pads.length < before) this.combo = this.combo.map((c, i) => (this.pads.some(p => p.owner === i) ? c : c)); // (놓친 미트는 감점 없음)

    // ---------- 큰 주먹 (피하기) ----------
    if (!this.attack) {
      this.nextAttack -= dt;
      if (this.nextAttack <= 0 && this.t < cfg.timeSec - 3) {
        this.nextAttack = cfg.attackEverySec * rand(0.8, 1.2);
        const dir = Math.random() < 0.5 ? -1 : 1; // 피해야 하는 쪽 (화면 기준)
        this.attack = { at: this.t, dir, done: false };
        this.pads = this.pads.filter(p => p.hit); // 화면 정리
        sfx.warn();
        this.host.ui.caption(dir < 0 ? '← 왼쪽으로 피해요!' : '오른쪽으로 피해요! →', { color: 'pink', y: 18, size: 7, hold: cfg.attackWarnSec - 0.3, rot: 0 });
      }
    } else if (!this.attack.done && this.t - this.attack.at >= cfg.attackWarnSec) {
      this.attack.done = true;
      this.attack.hitAt = this.t;
      this.attack.result = this.players.map((p, i) => Math.sign(this.lean[i]) === this.attack.dir && Math.abs(this.lean[i]) >= 1);
      this.attack.result.forEach((ok, i) => {
        const x = this.mode === 2 ? (i ? 75 : 25) : 50;
        if (ok) {
          this.score[i] += cfg.dodgeBonus;
          this.host.ui.caption(`피했다! +${cfg.dodgeBonus}`, { color: 'mint', x, y: 40, size: 7, hold: 0.7 });
          sfx.whoosh();
        } else {
          this.flash[i] = 1;
          this.shake = 0.35;
          if (this.mode === 1) {
            this.hearts = Math.max(0, this.hearts - 1);
            this.host.ui.caption('퍽!', { color: 'pink', x, y: 40, size: 12, hold: 0.6 });
          } else {
            this.score[i] = Math.max(0, this.score[i] - cfg.hitPenalty2P);
            this.host.ui.caption(`퍽! -${cfg.hitPenalty2P}`, { color: i ? 'blue' : 'red', x, y: 40, size: 8, hold: 0.6 });
          }
          sfx.punch((x / 50) - 1, true);
          this.combo[i] = 0;
        }
      });
    } else if (this.attack.done && this.t - this.attack.hitAt > 0.6) {
      this.attack = null;
    }

    for (const f of this.fx) f.life -= dt;
    this.fx = this.fx.filter(f => f.life > 0);
    this.shake = Math.max(0, this.shake - dt);
    this.flash = this.flash.map(v => Math.max(0, v - dt * 2.5));

    // ---------- 끝 ----------
    if (this.endIn < 0) {
      if ((this.mode === 1 && this.hearts <= 0) || this.t >= cfg.timeSec) {
        this.endIn = 1.4;
        sfx.bell(3);
        this.host.ui.caption(this.mode === 1 && this.hearts <= 0 ? 'KO!' : '경기 끝!', { color: 'white', y: 30, size: 10, hold: 1 });
      }
    } else {
      this.endIn -= dt;
      if (this.endIn <= 0) this.#finish();
    }
  }

  #spawnPad(i, prog) {
    const { h } = this.host.size();
    const [x0, x1] = this.#region(i);
    const rw = x1 - x0;
    const r = h * lerp(0.075, 0.06, prog);
    // 다른 미트와 겹치지 않는 자리
    for (let k = 0; k < 12; k++) {
      const x = x0 + rw * rand(0.16, 0.84), y = h * rand(0.2, 0.62);
      if (this.pads.every(p => Math.hypot(p.x - x, p.y - y) > r * 2.6)) {
        this.pads.push({ x, y, r, owner: i, age: 0, life: lerp(this.cfg.padLifeSec, this.cfg.padLifeMinSec, prog), color: PAD_COLORS[Math.floor(Math.random() * PAD_COLORS.length)], hit: false });
        return;
      }
    }
  }

  #hitPads(i, a, b, speed) {
    const cfg = this.cfg;
    const { w } = this.host.size();
    for (const p of this.pads) {
      if (p.hit || p.owner !== i) continue;
      // 손이 지나간 선이 미트에 닿았는지
      const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
      const t = L ? clamp(((p.x - a.x) * dx + (p.y - a.y) * dy) / L, 0, 1) : 0;
      if (Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t)) > p.r * 1.15) continue;
      p.hit = true;
      p.hitAt = this.t;
      const power = speed >= cfg.powerSpeed;
      this.combo[i]++;
      const pts = (power ? 2 : 1) + (this.combo[i] >= 5 ? 1 : 0);
      this.score[i] += pts;
      p.power = power;
      this.fx.push({ x: p.x, y: p.y, life: 0.4, max: 0.4, power, text: power ? '강펀치!' : '팡!' });
      sfx.punch((p.x / w) * 2 - 1, power);
      if (this.combo[i] > 0 && this.combo[i] % 5 === 0) {
        this.host.ui.caption(`${this.combo[i]} 연타!`, { color: this.mode === 2 ? (i ? 'blue' : 'red') : 'yellow', x: (p.x / w) * 100, y: 25, size: 6, hold: 0.5 });
        sfx.combo(this.combo[i] / 5 + 1);
      }
    }
  }

  #finish() {
    if (this.finished) return;
    this.finished = true;
    const T = this.cfg.titles;
    const title = n => T.reduce((t, [min, name]) => (n >= min ? name : t), T[0][1]);
    const data = this.mode === 1
      ? { recordKey: 'box', unit: '점', players: [{ score: this.score[0], title: title(this.score[0]) }] }
      : { recordKey: 'box.duel', unit: '점', players: this.score.map(s => ({ score: s, title: title(s) })), winner: this.score[0] === this.score[1] ? -1 : this.score[0] > this.score[1] ? 0 : 1 };
    data.higherIsBetter = true;
    setTimeout(() => this.host.finish(data), 300);
  }

  // ---------------------------------------------------------
  //  그리기
  // ---------------------------------------------------------
  render(ctx) {
    const { w, h } = this.host.size();
    const now = performance.now() / 1000;
    ctx.save();
    if (this.shake > 0) ctx.translate(rand(-1, 1) * h * 0.02 * this.shake / 0.35, rand(-1, 1) * h * 0.015 * this.shake / 0.35);
    drawRingBg(ctx, w, h, now, this.mode === 2);
    // 미트
    for (const p of this.pads) drawPad(ctx, p, this.t);
    // 펀치 효과
    for (const f of this.fx) {
      const k = 1 - f.life / f.max;
      ctx.globalAlpha = 1 - k;
      drawBurst(ctx, f.x, f.y, h * (f.power ? 0.11 : 0.08) * (0.7 + k * 0.6), f.power ? '#FF3D8B' : '#FFD400');
      strokeText(ctx, f.text, f.x, f.y - h * 0.11 - k * h * 0.05, { size: h * (f.power ? 0.06 : 0.05), fill: '#fff' });
      ctx.globalAlpha = 1;
    }
    // 큰 주먹
    if (this.attack) this.#drawAttack(ctx, w, h, now);
    // 내 손 = 권투 장갑
    this.hands.forEach((hs, i) => {
      for (const key of ['L', 'R']) {
        const tr = hs[key].trail;
        if (!tr.length) continue;
        const p = tr[tr.length - 1];
        if (tr.length > 1 && hs[key].speed >= this.cfg.punchSpeed) {
          ctx.strokeStyle = 'rgba(255,255,255,.5)';
          ctx.lineWidth = h * 0.03;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(tr[0].x, tr[0].y);
          for (const q of tr) ctx.lineTo(q.x, q.y);
          ctx.stroke();
        }
        drawGlove(ctx, p.x, p.y, h * 0.06, this.mode === 2 ? COLORS[i] : '#FF4747', key === 'L');
      }
    });
    ctx.restore();
    // 맞았을 때 빨갛게
    this.flash.forEach((f, i) => {
      if (f <= 0) return;
      const [x0, x1] = this.#region(i);
      ctx.fillStyle = `rgba(255,40,60,${f * 0.35})`;
      ctx.fillRect(x0, 0, x1 - x0, h);
    });
    this.#drawHud(ctx, w, h, now);
  }

  #drawAttack(ctx, w, h, now) {
    const cfg = this.cfg;
    const A = this.attack;
    const k = clamp((this.t - A.at) / cfg.attackWarnSec, 0, 1);
    // 피할 쪽 화살표
    if (!A.done) {
      const ax = A.dir < 0 ? w * 0.12 : w * 0.88;
      ctx.globalAlpha = 0.5 + 0.5 * Math.abs(Math.sin(now * 10));
      strokeText(ctx, A.dir < 0 ? '◀' : '▶', ax, h * 0.45, { size: h * 0.16, fill: '#FF3D8B' });
      ctx.globalAlpha = 1;
    }
    // 화면 가운데로 커지며 날아오는 큰 주먹
    const regions = this.mode === 2 ? [0, 1] : [0];
    regions.forEach(i => {
      const [x0, x1] = this.#region(i);
      const cx = (x0 + x1) / 2;
      let s = lerp(0.15, 1.2, k * k), x = cx, y = h * 0.38, alpha = 1;
      if (A.done) {
        const rt = this.t - A.hitAt;
        if (A.result[i]) { x = cx - A.dir * w * 0.4 * (rt / 0.6); alpha = Math.max(0, 1 - rt / 0.6); } // 피하면 옆으로 지나감
        else { s = 1.2 + rt * 0.5; alpha = Math.max(0, 1 - rt / 0.5); }
      }
      ctx.globalAlpha = alpha;
      drawGlove(ctx, x, y, h * 0.16 * s, '#E63946', A.dir > 0, true);
      ctx.globalAlpha = 1;
    });
  }

  #drawHud(ctx, w, h, now) {
    const cfg = this.cfg;
    const left = Math.max(0, cfg.timeSec - this.t);
    if (this.mode === 1) {
      strokeText(ctx, `${this.score[0]}점`, h * 0.05, h * 0.08, { size: h * 0.08, fill: '#FFD400', align: 'left' });
      for (let k = 0; k < cfg.hearts; k++) drawHeart(ctx, w - h * 0.08 - k * h * 0.085, h * 0.08, h * 0.035, k < this.hearts);
      strokeText(ctx, `${Math.ceil(left)}초`, w / 2, h * 0.07, { size: h * 0.05, fill: left <= 10 ? '#FFD400' : '#fff' });
    } else {
      strokeText(ctx, `1P ${this.score[0]}`, h * 0.05, h * 0.08, { size: h * 0.075, fill: COLORS[0], align: 'left' });
      strokeText(ctx, `${this.score[1]} 2P`, w - h * 0.05, h * 0.08, { size: h * 0.075, fill: COLORS[1], align: 'right' });
      strokeText(ctx, `${Math.ceil(left)}`, w / 2, h * 0.08, { size: h * 0.075, fill: left <= 10 ? '#FFD400' : '#fff' });
    }
    // 머리 기울기 표시 (피하기 연습용)
    this.lean.forEach((v, i) => {
      const [x0, x1] = this.#region(i);
      const cx = (x0 + x1) / 2, bw = (x1 - x0) * 0.3, by = h * 0.94;
      roundRectPath(ctx, cx - bw / 2, by - h * 0.012, bw, h * 0.024, h * 0.012);
      ctx.fillStyle = 'rgba(255,255,255,.2)';
      ctx.fill();
      for (const s of [-1, 1]) {
        ctx.fillStyle = 'rgba(255,61,139,.5)';
        ctx.fillRect(cx + s * bw * 0.25 - (s < 0 ? bw * 0.25 : 0), by - h * 0.012, bw * 0.25, h * 0.024);
      }
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(cx + clamp(v, -2, 2) * bw * 0.25, by, h * 0.018, 0, Math.PI * 2);
      ctx.fill();
      strokeText(ctx, '머리 기울기', cx, by - h * 0.035, { size: h * 0.022, fill: '#fff', font: "'Jua'", line: 0.2 });
    });
    // 카메라 창
    const camH = h * 0.16, camW = camH * 16 / 9;
    drawCamWindow(ctx, {
      video: this.host.video, mirror: this.host.mirror, x: w - camW - h * 0.03, y: h * 0.14, w: camW, h: camH,
      poses: this.players.map(p => p.pose), colors: this.mode === 2 ? COLORS : ['#FFD400'], debug: this.host.debug,
    });
    if (this.t < 3) {
      ctx.globalAlpha = 0.6 + 0.4 * Math.sin(now * 6);
      strokeText(ctx, '주먹을 빠르게 뻗어 미트를 쳐요!', w / 2, h * 0.68, { size: h * 0.045, fill: '#fff', font: "'Jua'" });
      ctx.globalAlpha = 1;
    }
  }

  end() {
    this.pads = [];
    this.fx = [];
  }
}

// ---------------------------------------------------------
//  그림 도구
// ---------------------------------------------------------
export function drawPad(ctx, p, t) {
  const k = p.hit ? clamp((t - p.hitAt) / 0.35, 0, 1) : 0;
  const r = p.r * (p.hit ? 1 + k * 0.4 : Math.min(1, p.age / 0.15));
  ctx.save();
  ctx.globalAlpha = p.hit ? 1 - k : 1;
  ctx.translate(p.x, p.y);
  // 미트 그림 파일(img/box-pad.png)이 있으면 그걸로
  if (!sprites.draw(ctx, 'box-pad', 0, 0, r * 2.25, r * 2.25)) {
    // 미트 (둥근 쿠션 + 과녁)
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(r * 0.08, r * 0.1, r * 1.05, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = r * 0.1;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#FF4747';
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }
  // 남은 시간 고리
  if (!p.hit) {
    const left = clamp(1 - p.age / p.life, 0, 1);
    ctx.strokeStyle = left > 0.3 ? '#fff' : '#FF4747';
    ctx.lineWidth = r * 0.12;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.25, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * left);
    ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------
//  고른 방식에 맞는 게임 돌리기
// ---------------------------------------------------------
export default class BoxGame {
  init(host) {
    this.host = host;
  }

  start(players) {
    const v = this.host.options?.variant || (players.length === 2 ? 'mitt2' : 'mitt');
    this.impl = v === 'fight' ? new FightGame() : v === 'duel' ? new DuelGame() : new MittGame();
    this.impl.init(this.host);
    this.impl.start(players);
  }

  update(frame, dt) {
    this.impl.update(frame, dt);
  }

  render(ctx) {
    this.impl.render(ctx);
  }

  end() {
    this.impl?.end();
  }
}

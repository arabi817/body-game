// =============================================================
//  과일 베기 — 손을 휘둘러 날아오는 과일을 반으로!
// -------------------------------------------------------------
//  인식: Pose의 손목·손가락 끝(15~20번). 서서 하는 게임이라 먼 거리에서도 잘 잡혀요.
//        어깨 주변 '손이 닿는 범위'를 화면 전체(2인은 내 반쪽)로 늘려서 써요.
//        → 카메라에서 멀리 서도, 키가 작아도 화면 끝까지 닿아요.
//  손이 sliceSpeed보다 빠르게 움직일 때만 잘려요. 양손 모두 써요.
//  1인: 목숨 lives개(폭탄을 베면 -1), 콤보 점수
//  2인: 각자 화면 반쪽에서 내 과일만, timeSec2P초 점수 대결. 가운데 황금 과일은 먼저 벤 사람 것
//  수치는 js/config.js 의 games.fruit 에서 바꿀 수 있어요.
// =============================================================
import { CONFIG } from '../config.js';
import { sfx } from '../core/sound.js';
import { clamp, rand, pick, lerp, roundRectPath, strokeText } from '../core/util.js';
import { P } from '../core/detectors.js';
import { drawCamWindow } from '../core/draw.js';
import * as sprites from '../core/sprites.js';

const INK = '#17131F';
const COLORS = ['#FF4747', '#2F7BFF'];
const TRAIL = ['#FFF3A6', '#FFB3B3', '#B8D4FF'];
export const FRUITS = [
  { id: 'watermelon', r: 1.25, skin: '#2BA84A', flesh: '#FF4D5E', juice: '#FF4D5E', seeds: true },
  { id: 'orange', r: 0.95, skin: '#FF9F1C', flesh: '#FFC562', juice: '#FFA62B' },
  { id: 'apple', r: 0.95, skin: '#E83A3A', flesh: '#FFF1C9', juice: '#FFE89A', seeds: true },
  { id: 'lemon', r: 0.85, skin: '#FFE135', flesh: '#FFF59D', juice: '#FFF176' },
  { id: 'kiwi', r: 0.85, skin: '#8D6E3F', flesh: '#8BD13F', juice: '#9BE15D', seeds: true },
];
export const GOLD = { id: 'gold', r: 1.05, skin: '#FFD400', flesh: '#FFF3B0', juice: '#FFE45C' };

// 점과 선분 사이 거리
function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const L = dx * dx + dy * dy;
  const t = L ? clamp(((px - ax) * dx + (py - ay) * dy) / L, 0, 1) : 0;
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

export default class FruitGame {
  init(host) {
    this.host = host;
  }

  start(players) {
    const cfg = CONFIG.games.fruit;
    this.cfg = cfg;
    this.players = players;
    this.mode = players.length;
    this.t = 0;
    this.objs = [];       // 날아다니는 과일, 폭탄
    this.halves = [];     // 잘린 반쪽
    this.drops = [];      // 과즙 방울
    this.splats = [];     // 바닥에 남은 과즙 자국
    this.score = [0, 0];
    this.lives = cfg.lives;
    this.combo = [{ n: 0, last: -9, x: 0, y: 0 }, { n: 0, last: -9, x: 0, y: 0 }];
    this.hands = players.map(() => ({ L: { trail: [], speed: 0 }, R: { trail: [], speed: 0 } }));
    this.nextSpawn = 1.0;
    this.nextGold = cfg.goldEverySec;
    this.shake = 0;
    this.flash = 0;
    this.lastRes = null;
    this.finished = false;
    this.endIn = -1;
    this.host.ui.caption(this.mode === 1 ? '과일을 베어라!' : `${cfg.timeSec2P}초 대결!`, {
      color: 'mint', y: 30, size: 8, hold: 0.9, sub: this.mode === 1 ? '폭탄은 피해요' : '가운데 황금 과일은 먼저 벤 사람 것',
    });
  }

  // 플레이어 영역 (화면 픽셀, 가로)
  #region(i) {
    const { w } = this.host.size();
    if (this.mode === 1) return [0, w];
    return i === 0 ? [0, w / 2] : [w / 2, w];
  }

  // ---------------------------------------------------------
  //  손 위치: 어깨 주변 범위 → 내 화면 영역
  // ---------------------------------------------------------
  #handPoints(i, aspect) {
    const { w, h } = this.host.size();
    const cfg = this.cfg;
    // 디버그: 마우스로 베기 (2인은 마우스가 있는 쪽 반의 사람)
    if (this.host.debug) {
      const m = this.host.debugMouse?.();
      if (!m || !m.down) return {};
      const who = this.mode === 2 ? (m.x < w / 2 ? 0 : 1) : 0;
      return who === i ? { R: { x: m.x, y: m.y } } : {};
    }
    const pose = this.players[i].pose;
    if (!pose) return {};
    const lm = pose.lm;
    const ls = lm[P.leftShoulder], rs = lm[P.rightShoulder];
    if (ls.v < 0.5 || rs.v < 0.5) return {};
    const sw = Math.hypot((ls.x - rs.x) * aspect, ls.y - rs.y);
    if (sw < 0.03) return {};
    const W = (cfg.reachWidth * sw) / aspect, H = cfg.reachHeight * sw;
    const bx = (ls.x + rs.x) / 2 - W / 2;
    const by = (ls.y + rs.y) / 2 - cfg.reachLift * sw - H / 2;
    const [x0, x1] = this.#region(i);
    const pad = (x1 - x0) * 0.06; // 2인: 가운데 황금 과일에 손이 닿게 조금 넓게
    const out = {};
    for (const [key, wr, ix, pk] of [['L', P.leftWrist, P.leftIndex, P.leftPinky], ['R', P.rightWrist, P.rightIndex, P.rightPinky]]) {
      const pts = [lm[ix], lm[pk]].filter(p => p.v > 0.4);
      const p = pts.length ? { x: pts.reduce((s, q) => s + q.x, 0) / pts.length, y: pts.reduce((s, q) => s + q.y, 0) / pts.length } : lm[wr].v > 0.4 ? lm[wr] : null;
      if (!p) continue;
      const u = clamp((p.x - bx) / W, -0.05, 1.05), v = clamp((p.y - by) / H, -0.05, 1.05);
      out[key] = { x: clamp(x0 - pad + u * (x1 - x0 + pad * 2), 0, w), y: v * h };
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

    // ---------- 손 움직임 → 베기 ----------
    if (fresh) {
      this.players.forEach((p, i) => {
        const pts = this.#handPoints(i, aspect);
        for (const key of ['L', 'R']) {
          const hd = this.hands[i][key];
          const pt = pts[key];
          if (!pt) { hd.trail = []; hd.speed = 0; continue; }
          const prev = hd.trail[hd.trail.length - 1];
          // 살짝 부드럽게 (떨림 줄이기)
          const cur = prev && this.t - prev.t < 0.2 ? { x: prev.x + (pt.x - prev.x) * 0.75, y: prev.y + (pt.y - prev.y) * 0.75, t: this.t } : { x: pt.x, y: pt.y, t: this.t };
          if (prev && cur.t - prev.t > 0.001) {
            const d = Math.hypot(cur.x - prev.x, cur.y - prev.y);
            const sp = d / h / (cur.t - prev.t);
            hd.speed += (sp - hd.speed) * 0.6;
            // 한 번에 크게 튄 값(인식 오류)은 무시
            if (hd.speed >= cfg.sliceSpeed && d < h * 0.5) this.#cutAlong(i, prev, cur);
          }
          hd.trail.push(cur);
          while (hd.trail.length && this.t - hd.trail[0].t > 0.22) hd.trail.shift();
        }
      });
    }

    // ---------- 과일 던지기 ----------
    const prog = clamp(this.t / 60, 0, 1);
    this.nextSpawn -= dt;
    if (this.nextSpawn <= 0) {
      this.nextSpawn = lerp(cfg.spawnStartSec, cfg.spawnFastestSec, prog) * rand(0.8, 1.2);
      const regions = this.mode === 2 ? [0, 1] : [0];
      for (const i of regions) {
        let n = 1 + (Math.random() < 0.3 + prog * 0.3 ? 1 : 0) + (Math.random() < prog * 0.25 ? 1 : 0);
        while (n--) this.#launch(i, Math.random() < lerp(cfg.bombStart, cfg.bombMax, prog));
      }
    }
    if (this.mode === 2) {
      this.nextGold -= dt;
      if (this.nextGold <= 0) {
        this.nextGold = cfg.goldEverySec;
        this.#launchGold();
      }
    }

    // ---------- 움직이기 ----------
    const g = h * 1.55;
    for (const o of this.objs) {
      o.vy += g * dt;
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.rot += o.vr * dt;
    }
    this.objs = this.objs.filter(o => !o.cut && o.y < h + o.r * 2 + 10);
    for (const q of this.halves) {
      q.vy += g * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      q.rot += q.vr * dt;
    }
    this.halves = this.halves.filter(q => q.y < h + q.r * 2);
    for (const d of this.drops) {
      d.vy += g * 0.8 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.life -= dt;
    }
    this.drops = this.drops.filter(d => d.life > 0);
    for (const s of this.splats) s.life -= dt;
    this.splats = this.splats.filter(s => s.life > 0);
    this.shake = Math.max(0, this.shake - dt);
    this.flash = Math.max(0, this.flash - dt * 2.5);

    // 콤보가 끝났는지
    this.combo.forEach((c, i) => {
      if (c.n && this.t - c.last > cfg.comboWindowSec) {
        if (c.n >= 3) {
          this.score[i] += c.n;
          this.host.ui.caption(`${c.n} 콤보! +${c.n}`, { color: this.mode === 2 ? (i ? 'blue' : 'red') : 'yellow', x: (c.x / w) * 100, y: clamp((c.y / h) * 100 - 8, 15, 80), size: 6, hold: 0.6 });
          sfx.combo(c.n);
        }
        c.n = 0;
      }
    });

    // ---------- 끝 ----------
    if (this.endIn < 0) {
      if (this.mode === 1 && this.lives <= 0) this.endIn = 1.4;
      if (this.mode === 1 && cfg.timeLimit1P > 0 && this.t >= cfg.timeLimit1P) { this.endIn = 1.0; sfx.whistle(); this.host.ui.caption('시간 끝!', { color: 'white', y: 30, size: 8, hold: 0.8 }); }
      if (this.mode === 2 && this.t >= cfg.timeSec2P) { this.endIn = 1.0; sfx.whistle(); this.host.ui.caption('경기 끝!', { color: 'white', y: 30, size: 8, hold: 0.8 }); }
    } else {
      this.endIn -= dt;
      if (this.endIn <= 0) this.#finish();
    }
  }

  #launch(i, bomb) {
    const { w, h } = this.host.size();
    const [x0, x1] = this.#region(i);
    const rw = x1 - x0;
    const type = bomb ? null : pick(FRUITS);
    const r = h * 0.055 * (bomb ? 0.95 : type.r);
    const x = x0 + rw * rand(0.15, 0.85);
    const apex = h * rand(0.18, 0.45);
    const g = h * 1.55;
    const y = h + r;
    const vy = -Math.sqrt(2 * g * (y - apex));
    const tx = x0 + rw * rand(0.2, 0.8);
    const flight = (-vy / g) * 2;
    this.objs.push({ kind: bomb ? 'bomb' : 'fruit', type, x, y, vx: (tx - x) / flight, vy, r, rot: rand(0, 6), vr: rand(-3, 3), owner: this.mode === 2 ? i : 0 });
  }

  #launchGold() {
    const { w, h } = this.host.size();
    const r = h * 0.055 * GOLD.r;
    const g = h * 1.55, y = h + r;
    const vy = -Math.sqrt(2 * g * (y - h * 0.22));
    this.objs.push({ kind: 'gold', type: GOLD, x: w / 2, y, vx: rand(-0.02, 0.02) * w, vy, r, rot: 0, vr: 2, owner: -1 });
    sfx.sparkle();
    this.host.ui.caption('황금 과일!', { color: 'yellow', y: 72, size: 5, hold: 0.7 });
  }

  // 손이 지나간 선분에 걸린 것 베기
  #cutAlong(i, a, b) {
    for (const o of this.objs) {
      if (o.cut) continue;
      if (this.mode === 2 && o.owner !== -1 && o.owner !== i) continue;
      if (segDist(o.x, o.y, a.x, a.y, b.x, b.y) > o.r * 1.05) continue;
      o.cut = true;
      const ang = Math.atan2(b.y - a.y, b.x - a.x);
      this.#onCut(o, i, ang);
    }
  }

  #onCut(o, i, ang) {
    const { w, h } = this.host.size();
    const pan = (o.x / w) * 2 - 1;
    const ui = this.host.ui;
    if (o.kind === 'bomb') {
      sfx.boom();
      this.shake = 0.45;
      this.flash = 1;
      for (let k = 0; k < 22; k++) {
        const a = rand(0, Math.PI * 2), sp = rand(0.3, 1.1) * h;
        this.drops.push({ x: o.x, y: o.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, r: rand(0.006, 0.016) * h, color: pick(['#FFD400', '#FF8A00', '#FF4747', '#555']), life: rand(0.4, 0.8) });
      }
      if (this.mode === 1) {
        this.lives = Math.max(0, this.lives - 1);
        ui.caption(this.lives ? '펑! 목숨 -1' : '펑!', { color: 'pink', x: (o.x / w) * 100, y: clamp((o.y / h) * 100, 20, 75), size: 7, hold: 0.7 });
      } else {
        this.score[i] = Math.max(0, this.score[i] - this.cfg.bombPenalty2P);
        ui.caption(`${i + 1}P 펑! -${this.cfg.bombPenalty2P}`, { color: i ? 'blue' : 'red', x: (o.x / w) * 100, y: clamp((o.y / h) * 100, 20, 75), size: 6, hold: 0.7 });
      }
      this.combo[i].n = 0;
      return;
    }
    const type = o.type;
    // 반쪽 두 개 (자른 방향과 수직으로 벌어짐)
    const nx = -Math.sin(ang), ny = Math.cos(ang);
    for (const side of [-1, 1]) {
      this.halves.push({ type, x: o.x, y: o.y, r: o.r, ang, side, rot: 0, vr: side * rand(1.5, 3.5),
        vx: o.vx * 0.6 + nx * side * h * 0.25, vy: Math.min(o.vy * 0.5, 0) + ny * side * h * 0.25 - h * 0.15 });
    }
    for (let k = 0; k < 14; k++) {
      const a = ang + rand(-0.6, 0.6) + (Math.random() < 0.5 ? Math.PI : 0), sp = rand(0.2, 0.9) * h;
      this.drops.push({ x: o.x, y: o.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - h * 0.1, r: rand(0.005, 0.013) * h, color: type.juice, life: rand(0.35, 0.7) });
    }
    this.splats.push({ x: o.x, y: o.y, r: o.r * rand(1.3, 1.8), color: type.juice, life: 4, seed: Math.random() * 1000 });
    sfx.slice(pan, o.kind === 'gold' ? 1.3 : 1);
    if (o.kind === 'gold') {
      this.score[i] += this.cfg.goldPoints;
      sfx.sparkle();
      ui.caption(`${this.mode === 2 ? `${i + 1}P ` : ''}황금 과일 +${this.cfg.goldPoints}`, { color: 'yellow', x: (o.x / w) * 100, y: clamp((o.y / h) * 100 - 6, 15, 80), size: 6, hold: 0.7 });
    } else {
      this.score[i] += 1;
    }
    const c = this.combo[i];
    if (this.t - c.last <= this.cfg.comboWindowSec) c.n++;
    else c.n = 1;
    c.last = this.t;
    c.x = o.x;
    c.y = o.y;
  }

  #finish() {
    if (this.finished) return;
    this.finished = true;
    const titles = this.cfg.titles;
    const title = n => titles.reduce((t, [min, name]) => (n >= min ? name : t), titles[0][1]);
    const data = this.mode === 1
      ? { recordKey: 'fruit', unit: '점', players: [{ score: this.score[0], title: title(this.score[0]) }] }
      : {
        recordKey: 'fruit.duel', unit: '점', players: this.score.map(s => ({ score: s, title: title(s) })),
        winner: this.score[0] === this.score[1] ? -1 : this.score[0] > this.score[1] ? 0 : 1,
      };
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
    if (this.shake > 0) ctx.translate(rand(-1, 1) * h * 0.02 * this.shake, rand(-1, 1) * h * 0.02 * this.shake);
    this.#drawBg(ctx, w, h);
    for (const s of this.splats) {
      ctx.globalAlpha = clamp(s.life / 4, 0, 1) * 0.55;
      drawSplat(ctx, s.x, s.y, s.r, s.color, s.seed);
    }
    ctx.globalAlpha = 1;
    for (const q of this.halves) drawHalf(ctx, q);
    for (const o of this.objs) {
      if (o.kind === 'bomb') drawBomb(ctx, o.x, o.y, o.r, o.rot, now);
      else drawFruit(ctx, o.x, o.y, o.r, o.type, o.rot, now);
    }
    for (const d of this.drops) {
      ctx.globalAlpha = clamp(d.life * 2, 0, 1);
      ctx.fillStyle = d.color;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    this.#drawHands(ctx, h);
    ctx.restore();
    this.#drawHud(ctx, w, h, now);
    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${this.flash * 0.7})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  #drawBg(ctx, w, h) {
    if (sprites.drawBg(ctx, 'bg-fruit', w, h)) return;
    // 나무 도마 (과일 색이 잘 보이게 따뜻한 나무색)
    const plank = h * 0.16;
    for (let y = -20, k = 0; y < h + 20; y += plank, k++) {
      ctx.fillStyle = k % 2 ? '#EFC88F' : '#F4D29E';
      ctx.fillRect(-20, y, w + 40, plank);
      ctx.fillStyle = 'rgba(150,95,40,.18)';
      ctx.fillRect(-20, y + plank - h * 0.006, w + 40, h * 0.006);
      // 나뭇결
      ctx.strokeStyle = 'rgba(150,95,40,.12)';
      ctx.lineWidth = h * 0.003;
      for (let g = 0; g < 3; g++) {
        const gy = y + plank * (0.25 + g * 0.25);
        ctx.beginPath();
        ctx.moveTo(-20, gy);
        for (let x = 0; x <= w + 40; x += w / 8) ctx.lineTo(x, gy + Math.sin((x / w) * 6 + k * 1.7 + g) * plank * 0.06);
        ctx.stroke();
      }
    }
    // 2인: 가운데 나눔선
    if (this.mode === 2) {
      ctx.strokeStyle = 'rgba(23,19,31,.35)';
      ctx.lineWidth = h * 0.006;
      ctx.setLineDash([h * 0.03, h * 0.025]);
      ctx.beginPath();
      ctx.moveTo(w / 2, h * 0.12);
      ctx.lineTo(w / 2, h);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  // 손 빛 꼬리 + 손 위치 동그라미
  #drawHands(ctx, h) {
    this.hands.forEach((hs, i) => {
      const col = this.mode === 2 ? TRAIL[i + 1] : TRAIL[0];
      for (const key of ['L', 'R']) {
        const hd = hs[key];
        const tr = hd.trail;
        if (!tr.length) continue;
        const fast = hd.speed >= this.cfg.sliceSpeed;
        if (tr.length > 1) {
          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.shadowColor = col;
          ctx.shadowBlur = fast ? h * 0.03 : 0;
          for (let k = 1; k < tr.length; k++) {
            const a = k / tr.length;
            ctx.strokeStyle = fast ? col : 'rgba(255,255,255,.35)';
            ctx.globalAlpha = a;
            ctx.lineWidth = h * (fast ? 0.022 : 0.01) * a;
            ctx.beginPath();
            ctx.moveTo(tr[k - 1].x, tr[k - 1].y);
            ctx.lineTo(tr[k].x, tr[k].y);
            ctx.stroke();
          }
          ctx.restore();
        }
        const p = tr[tr.length - 1];
        ctx.fillStyle = this.mode === 2 ? COLORS[i] : '#FFD400';
        ctx.strokeStyle = INK;
        ctx.lineWidth = h * 0.006;
        ctx.beginPath();
        ctx.arc(p.x, p.y, h * 0.022, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    });
  }

  #drawHud(ctx, w, h, now) {
    const cfg = this.cfg;
    if (this.mode === 1) {
      strokeText(ctx, String(this.score[0]), h * 0.1, h * 0.09, { size: h * 0.1, fill: '#FFD400', align: 'left' });
      strokeText(ctx, '점', h * 0.1 + h * 0.07 * String(this.score[0]).length + h * 0.04, h * 0.11, { size: h * 0.04, fill: '#fff', align: 'left', font: "'Jua'" });
      // 목숨 (하트)
      for (let k = 0; k < cfg.lives; k++) {
        drawHeart(ctx, w - h * 0.08 - k * h * 0.085, h * 0.08, h * 0.035, k < this.lives);
      }
      if (cfg.timeLimit1P > 0) {
        const left = Math.max(0, cfg.timeLimit1P - this.t);
        strokeText(ctx, `${Math.ceil(left)}초`, w / 2, h * 0.07, { size: h * 0.045, fill: left <= 10 ? '#FFD400' : '#fff', font: "'Jua'" });
      }
    } else {
      strokeText(ctx, `1P ${this.score[0]}`, h * 0.06, h * 0.08, { size: h * 0.08, fill: COLORS[0], align: 'left' });
      strokeText(ctx, `${this.score[1]} 2P`, w - h * 0.06, h * 0.08, { size: h * 0.08, fill: COLORS[1], align: 'right' });
      const left = Math.max(0, cfg.timeSec2P - this.t);
      strokeText(ctx, `${Math.ceil(left)}`, w / 2, h * 0.08, { size: h * 0.08, fill: left <= 10 ? '#FFD400' : '#fff' });
    }
    // 콤보 진행 중
    this.combo.forEach((c, i) => {
      if (c.n >= 2 && this.t - c.last < this.cfg.comboWindowSec) {
        strokeText(ctx, `${c.n} 콤보`, c.x, c.y - h * 0.08, { size: h * 0.045, fill: '#FFD400' });
      }
    });
    // 카메라 창 (아래 가운데)
    const camH = h * 0.18, camW = camH * 16 / 9;
    drawCamWindow(ctx, {
      video: this.host.video, mirror: this.host.mirror, x: (w - camW) / 2, y: h - camH - h * 0.03, w: camW, h: camH,
      poses: this.players.map(p => p.pose), colors: this.mode === 2 ? COLORS : ['#FFD400'], debug: this.host.debug,
    });
    if (this.t < 3) {
      ctx.globalAlpha = 0.6 + 0.4 * Math.sin(now * 6);
      strokeText(ctx, '손을 크게 휘둘러 과일을 베어요', w / 2, h * 0.5, { size: h * 0.045, fill: '#fff', font: "'Jua'" });
      ctx.globalAlpha = 1;
    }
  }

  end() {
    this.objs = this.halves = this.drops = this.splats = [];
  }
}

// ---------------------------------------------------------
//  그림 도구 (과일, 반쪽, 폭탄, 과즙 자국, 하트)
// ---------------------------------------------------------
export function drawFruit(ctx, x, y, r, type, rot, now) {
  if (sprites.draw(ctx, `fruit-${type.id}`, x, y, r * 2.3, r * 2.3, { rot })) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.lineWidth = r * 0.1;
  ctx.strokeStyle = INK;
  if (type.id === 'lemon') {
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.05, r * 0.8, 0, 0, Math.PI * 2);
    ctx.fillStyle = type.skin;
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(r * 1.08, 0, r * 0.14, r * 0.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = type.skin;
    ctx.fill();
    if (type.id === 'watermelon') {
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = '#1E7A35';
      ctx.lineWidth = r * 0.16;
      for (let k = -2; k <= 2; k++) {
        ctx.beginPath();
        ctx.ellipse(k * r * 0.42, 0, r * 0.12, r * 1.1, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
    if (type.id === 'kiwi') {
      ctx.fillStyle = 'rgba(0,0,0,.15)';
      for (let k = 0; k < 14; k++) {
        const a = k * 2.4, d = (k % 4) * r * 0.22;
        ctx.fillRect(Math.cos(a) * d, Math.sin(a) * d, r * 0.06, r * 0.06);
      }
    }
    if (type.id === 'orange') {
      ctx.fillStyle = 'rgba(255,255,255,.25)';
      for (let k = 0; k < 10; k++) {
        const a = k * 1.7, d = ((k * 3) % 5) * r * 0.17;
        ctx.beginPath();
        ctx.arc(Math.cos(a) * d, Math.sin(a) * d, r * 0.04, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.strokeStyle = INK;
    ctx.stroke();
    if (type.id === 'apple' || type.id === 'gold' || type.id === 'orange') {
      // 꼭지와 잎
      ctx.lineWidth = r * 0.09;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.9);
      ctx.lineTo(r * 0.06, -r * 1.25);
      ctx.stroke();
      ctx.fillStyle = '#3FBF5A';
      ctx.beginPath();
      ctx.ellipse(r * 0.3, -r * 1.12, r * 0.28, r * 0.13, -0.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }
  // 반짝 하이라이트
  ctx.fillStyle = 'rgba(255,255,255,.45)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.38, -r * 0.4, r * 0.22, r * 0.13, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  if (type.id === 'gold') {
    // 반짝이는 별
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#fff';
    for (let k = 0; k < 4; k++) {
      const a = now * 2 + k * Math.PI / 2, d = r * 1.45;
      drawSpark(ctx, Math.cos(a) * d, Math.sin(a) * d, r * 0.22 * (0.7 + 0.3 * Math.sin(now * 8 + k)));
    }
    ctx.restore();
  }
}

function drawSpark(ctx, x, y, s) {
  ctx.beginPath();
  ctx.moveTo(x, y - s);
  ctx.lineTo(x + s * 0.3, y - s * 0.3);
  ctx.lineTo(x + s, y);
  ctx.lineTo(x + s * 0.3, y + s * 0.3);
  ctx.lineTo(x, y + s);
  ctx.lineTo(x - s * 0.3, y + s * 0.3);
  ctx.lineTo(x - s, y);
  ctx.lineTo(x - s * 0.3, y - s * 0.3);
  ctx.closePath();
  ctx.fill();
}

// 잘린 반쪽: 단면(과육)이 보이게
function drawHalf(ctx, q) {
  const { type, r } = q;
  // 과일 그림 파일이 있으면 그 그림을 반으로 잘라서
  if (sprites.has(`fruit-${type.id}`)) {
    ctx.save();
    ctx.translate(q.x, q.y);
    ctx.rotate(q.ang + q.rot);
    ctx.beginPath();
    if (q.side > 0) ctx.rect(-r * 1.3, 0, r * 2.6, r * 1.3);
    else ctx.rect(-r * 1.3, -r * 1.3, r * 2.6, r * 1.3);
    ctx.clip();
    ctx.rotate(-q.ang);
    sprites.draw(ctx, `fruit-${type.id}`, 0, 0, r * 2.3, r * 2.3);
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.translate(q.x, q.y);
  ctx.rotate(q.ang + q.rot);
  ctx.beginPath();
  if (q.side > 0) ctx.arc(0, 0, r, 0, Math.PI);
  else ctx.arc(0, 0, r, Math.PI, Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = type.skin;
  ctx.fill();
  ctx.lineWidth = r * 0.1;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.beginPath();
  if (q.side > 0) ctx.arc(0, 0, r * 0.8, 0, Math.PI);
  else ctx.arc(0, 0, r * 0.8, Math.PI, Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = type.flesh;
  ctx.fill();
  if (type.seeds) {
    ctx.fillStyle = type.id === 'apple' ? '#6B3A1E' : INK;
    for (const fx of [-0.4, 0, 0.4]) {
      ctx.beginPath();
      ctx.ellipse(fx * r, q.side * r * 0.35, r * 0.05, r * 0.09, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawBomb(ctx, x, y, r, rot, now) {
  if (sprites.draw(ctx, 'fruit-bomb', x, y, r * 2.4, r * 2.4, { rot: rot * 0.3 })) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot * 0.3);
  ctx.fillStyle = '#2B2540';
  ctx.strokeStyle = INK;
  ctx.lineWidth = r * 0.1;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#4A4466';
  ctx.fillRect(-r * 0.22, -r * 1.12, r * 0.44, r * 0.25);
  ctx.strokeRect(-r * 0.22, -r * 1.12, r * 0.44, r * 0.25);
  // 심지와 불꽃
  ctx.strokeStyle = '#C9A26B';
  ctx.lineWidth = r * 0.08;
  ctx.beginPath();
  ctx.moveTo(0, -r * 1.12);
  ctx.quadraticCurveTo(r * 0.3, -r * 1.5, r * 0.5, -r * 1.4);
  ctx.stroke();
  ctx.fillStyle = Math.floor(now * 12) % 2 ? '#FFD400' : '#FF8A00';
  drawSpark(ctx, r * 0.52, -r * 1.42, r * 0.28);
  // 경고 표시 (X)
  ctx.strokeStyle = '#FF4747';
  ctx.lineWidth = r * 0.14;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-r * 0.3, -r * 0.3);
  ctx.lineTo(r * 0.3, r * 0.3);
  ctx.moveTo(r * 0.3, -r * 0.3);
  ctx.lineTo(-r * 0.3, r * 0.3);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,.3)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.4, -r * 0.45, r * 0.2, r * 0.12, -0.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSplat(ctx, x, y, r, color, seed) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    const rr = r * (0.7 + 0.3 * Math.abs(Math.sin(seed + k * 1.7)));
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

function drawHeart(ctx, x, y, s, full) {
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

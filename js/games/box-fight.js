// =============================================================
//  권투 (주먹싸움) — 1인: 곰 복서와 대결 / 2인: 펀치 많이 하기 대결
// -------------------------------------------------------------
//  펀치 세기: Pose의 손목(15, 16번)이 '같은 쪽 어깨'에서 멀어지는 빠르기
//   - 거리는 어깨 너비로 나눠서 재요 (멀리 서도, 가까이 서도 같게)
//   - 앞(카메라 쪽)으로 뻗는 것도 세려고 깊이(z) 값을 zWeight만큼 섞어요
//   - 빠르기가 punchRadial보다 빠르고, 짧은 시간에 punchGain만큼 뻗으면 펀치 1번
//   - 주먹을 punchRearm만큼 다시 당겨야 그 손의 다음 펀치를 세요 (흔들기만 하면 안 세짐)
//  피하기: 코가 어깨 가운데에서 어깨 너비의 leanAmount만큼 옆으로 가면 피한 것
//  수치는 js/config.js 의 games.box 에서 바꿀 수 있어요.
// =============================================================
import { CONFIG } from '../config.js';
import { sfx } from '../core/sound.js';
import { clamp, rand, lerp, strokeText, roundRectPath } from '../core/util.js';
import { P } from '../core/detectors.js';
import { drawCamWindow } from '../core/draw.js';
import { drawRingBg, drawGlove, drawBurst, drawHeart, drawHpBar, drawBearFront, drawBearSide } from './box-art.js';

const COLORS = ['#FF4747', '#2F7BFF'];

// ---------------------------------------------------------
//  펀치 세기 (한 사람)
// ---------------------------------------------------------
export class PunchMeter {
  constructor(cfg) {
    this.cfg = cfg;
    this.arms = { L: newArm(), R: newArm() };
    this.lean = 0;
    this.found = false;
  }

  /** pose 한 번 읽기 → 이번에 나온 펀치 목록 [{ left: 화면 왼쪽 손인지, power }] */
  read(pose, aspect, t) {
    const c = this.cfg;
    const out = [];
    this.found = false;
    if (!pose) { this.#resetArms(); return out; }
    const lm = pose.lm;
    const ls = lm[P.leftShoulder], rs = lm[P.rightShoulder];
    if (ls.v < 0.5 || rs.v < 0.5) { this.#resetArms(); return out; }
    const sw = Math.hypot((ls.x - rs.x) * aspect, ls.y - rs.y);
    if (sw < 0.03) return out;
    this.found = true;
    const mx = (ls.x + rs.x) / 2, my = (ls.y + rs.y) / 2;
    const nose = lm[P.nose];
    if (nose.v > 0.5) this.lean += (((nose.x - mx) * aspect) / sw / c.leanAmount - this.lean) * 0.5;
    const lh = lm[P.leftHip], rh = lm[P.rightHip];
    const hipY = lh.v > 0.3 && rh.v > 0.3 ? (lh.y + rh.y) / 2 : my + 1.5 * sw;
    for (const [key, S, W] of [['L', ls, lm[P.leftWrist]], ['R', rs, lm[P.rightWrist]]]) {
      const a = this.arms[key];
      if (W.v < 0.4) { Object.assign(a, newArm()); continue; }
      const dx = ((W.x - S.x) * aspect) / sw, dy = (W.y - S.y) / sw, dz = (((W.z || 0) - (S.z || 0)) * aspect) / sw * c.zWeight;
      const raw = Math.hypot(dx, dy, dz);
      const prevD = a.d, prevT = a.t;
      a.d = prevD == null ? raw : prevD + (raw - prevD) * 0.65;
      a.t = t;
      a.hist.push({ t, d: a.d });
      while (a.hist.length && t - a.hist[0].t > 0.3) a.hist.shift();
      if (prevD == null || t - prevT <= 0.001 || t - prevT > 0.25) { a.v = 0; continue; }
      const inst = (a.d - prevD) / (t - prevT);
      a.v += (inst - a.v) * 0.6;
      const lowD = Math.min(...a.hist.map(q => q.d));
      // 다시 당기면 장전
      if (!a.armed && !a.pend && (a.d <= a.peak - c.punchRearm || t - a.last > 1.2)) a.armed = true;
      if (!a.armed) a.peak = Math.max(a.peak, a.d);
      // 뻗기 시작 → 가장 빠른 순간에 펀치로 셈 (그때 빠르기로 강펀치 판단)
      if (a.pend) {
        a.pend.maxV = Math.max(a.pend.maxV, a.v);
        if (a.v < a.pend.maxV * 0.85 || t - a.pend.t > 0.12) {
          out.push({ left: W.x < mx, power: a.pend.maxV >= c.powerRadial });
          a.pend = null;
          a.peak = a.d;
        }
      } else if (a.armed && t - a.last > c.punchCooldown && a.v > c.punchRadial && a.d - lowD >= c.punchGain && W.y < hipY) {
        a.armed = false;
        a.last = t;
        a.pend = { t, maxV: a.v };
      }
    }
    // 화면 확인용: 최근 팔 빠르기 (천천히 줄어듦)
    this.peakV = Math.max(this.arms.L.v || 0, this.arms.R.v || 0, (this.peakV || 0) * 0.92);
    return out;
  }

  #resetArms() {
    this.arms.L = newArm();
    this.arms.R = newArm();
  }
}
function newArm() {
  return { d: null, t: 0, v: 0, hist: [], armed: true, peak: 0, last: -9, pend: null };
}

// '관절 점 보기'를 켜면 카메라 창 밑에 팔 빠르기와 기준을 보여 줘요 (선생님이 기준을 맞출 때)
function drawSpeedReadout(ctx, x, y, h, meter, cfg, color = '#fff') {
  if (!CONFIG.view.showLandmarks || !meter) return;
  const v = meter.peakV || 0;
  strokeText(ctx, `팔 빠르기 ${v.toFixed(1)} / 기준 ${cfg.punchRadial}`, x, y, { size: h * 0.026, fill: v >= cfg.punchRadial ? '#1FCB7B' : color, font: "'Jua'", line: 0.2, align: 'left' });
}

// 디버그: 키를 누르는 순간 펀치 (Shift를 같이 누르면 강펀치)
function debugPunches(host, st, code) {
  const keys = host.debugKeys?.() || new Set();
  const down = keys.has(code);
  const out = [];
  if (down && !st[code]) {
    st.alt = !st.alt;
    out.push({ left: st.alt, power: keys.has('ShiftLeft') || keys.has('ShiftRight') });
  }
  st[code] = down;
  return out;
}
function debugLean(host, i) {
  const keys = host.debugKeys?.() || new Set();
  const [l, r] = i === 0 ? ['ArrowLeft', 'ArrowRight'] : ['KeyA', 'KeyD'];
  return keys.has(l) ? -1.4 : keys.has(r) ? 1.4 : 0;
}

// ---------------------------------------------------------
//  1인: 곰 복서와 대결
// ---------------------------------------------------------
//  곰의 차례: guard(가드, 펀치가 막힘) → open(가드 내림, 펀치가 들어감)
//            → windup(주먹을 뒤로, 화살표 쪽으로 피할 준비) → strike(날아옴, 이때 피했는지 판정)
//            → 피했으면 dizzy(비틀, 펀치 2배) / 맞았으면 gloat(곰이 좋아함) → 다시 guard
export class FightGame {
  init(host) {
    this.host = host;
  }

  start(players) {
    const cfg = CONFIG.games.box;
    this.cfg = cfg;
    this.players = players;
    this.meter = new PunchMeter(cfg);
    this.dbg = {};
    this.t = 0;
    this.botMax = cfg.fightBotHp;
    this.botHp = this.botMax;
    this.hearts = cfg.fightHearts;
    this.stats = { thrown: 0, landed: 0, blocked: 0, dodged: 0, hitBy: 0 };
    this.bear = { st: 'guard', at: 0, dur: 2.2, dir: 0, hurt: 0, ko: 0, opens: 0 };
    this.guardK = 1;
    this.gloves = { L: { at: -9, power: false, land: 'none' }, R: { at: -9, power: false, land: 'none' } };
    this.fx = [];
    this.lean = 0;
    this.view = 0;
    this.shake = 0;
    this.flash = 0;
    this.lastRes = null;
    this.finished = false;
    this.endIn = -1;
    this.outcome = null;
    sfx.bell(2);
    this.host.ui.caption('곰 복서 등장!', { color: 'yellow', y: 26, size: 9, hold: 1, sub: '가드를 내리면 펀치! 주먹이 오면 피해요' });
  }

  get rage() {
    return 1 - this.botHp / this.botMax; // 곰이 맞을수록 빨라져요
  }

  #setBear(st, dur) {
    this.bear.st = st;
    this.bear.at = this.t;
    this.bear.dur = dur;
  }

  #nextBear() {
    const cfg = this.cfg;
    const B = this.bear;
    const fast = lerp(1, 0.7, this.rage);
    switch (B.st) {
      case 'guard': {
        // 처음 한 번은 꼭 가드를 내려서 칠 기회를 줘요
        const attack = B.opens > 0 && (B.lastWasOpen || Math.random() < 0.45);
        if (attack) {
          B.dir = Math.random() < 0.5 ? -1 : 1; // 피해야 하는 쪽 (화면 기준)
          B.lastWasOpen = false;
          this.#setBear('windup', cfg.fightWarnSec * fast);
          sfx.warn();
          this.host.ui.caption(B.dir < 0 ? '← 왼쪽으로 피해요!' : '오른쪽으로 피해요! →', { color: 'pink', y: 64, size: 7, hold: cfg.fightWarnSec * fast - 0.2, rot: 0 });
        } else {
          B.opens++;
          B.lastWasOpen = true;
          this.#setBear('open', cfg.fightOpenSec * fast);
          if (B.opens <= 2) this.host.ui.caption('지금! 펀치!', { color: 'yellow', y: 64, size: 7, hold: 0.7, rot: 0 });
        }
        break;
      }
      case 'open':
        this.#setBear('guard', rand(0.9, 1.8) * fast);
        break;
      case 'windup':
        this.#setBear('strike', 0.26);
        sfx.whoosh();
        break;
      case 'strike': {
        const ok = Math.sign(this.lean) === B.dir && Math.abs(this.lean) >= 1;
        if (ok) {
          this.stats.dodged++;
          this.#setBear('dizzy', cfg.fightCounterSec);
          this.host.ui.caption('피했다! 반격 기회!', { color: 'mint', y: 64, size: 8, hold: 0.9 });
          sfx.ding();
        } else {
          this.stats.hitBy++;
          this.hearts = Math.max(0, this.hearts - 1);
          this.flash = 1;
          this.shake = 0.4;
          sfx.punch(0, true);
          this.host.ui.caption('퍽!', { color: 'pink', y: 40, size: 12, hold: 0.6 });
          this.#setBear('gloat', 1.0);
        }
        break;
      }
      case 'dizzy':
      case 'gloat':
        this.#setBear('guard', rand(1.0, 1.8) * fast);
        break;
    }
  }

  update(frame, dt) {
    this.t += dt;
    const B = this.bear;
    B.hurt = Math.max(0, B.hurt - dt * 3);
    if (this.outcome === 'ko-win') B.ko = Math.min(1, B.ko + dt * 1.5);
    for (const f of this.fx) f.life -= dt;
    this.fx = this.fx.filter(f => f.life > 0);
    this.shake = Math.max(0, this.shake - dt);
    this.flash = Math.max(0, this.flash - dt * 2.5);
    const guardTarget = { guard: 1, gloat: 1, open: 0, dizzy: 0, windup: 0.35, strike: 0.2 }[B.st] ?? 1;
    this.guardK += (guardTarget - this.guardK) * Math.min(1, dt * 14);
    if (this.finished) return;
    const cfg = this.cfg;
    const res = frame.results;
    const aspect = res?.aspect || 16 / 9;
    const fresh = this.host.debug || (res && res !== this.lastRes);
    if (res) this.lastRes = res;

    // ---------- 내 펀치와 머리 기울기 ----------
    let punches = [];
    if (this.host.debug) {
      punches = debugPunches(this.host, this.dbg, 'Space');
      this.lean += (debugLean(this.host, 0) - this.lean) * 0.5;
    } else if (fresh) {
      punches = this.meter.read(this.players[0].pose, aspect, this.t);
      this.lean = this.meter.lean;
    }
    this.view += (clamp(this.lean, -1.5, 1.5) - this.view) * Math.min(1, dt * 10);
    if (this.endIn < 0) for (const p of punches) this.#punch(p);

    // ---------- 곰 ----------
    if (this.endIn < 0 && this.t - B.at >= B.dur) this.#nextBear();

    // ---------- 끝 ----------
    if (this.endIn < 0) {
      let msg = null;
      if (this.botHp <= 0) { this.outcome = 'ko-win'; msg = 'KO 승리!'; }
      else if (this.hearts <= 0) { this.outcome = 'ko-lose'; msg = 'KO 당했다!'; }
      else if (this.t >= cfg.fightTimeSec) {
        const mine = 1 - this.botHp / this.botMax, theirs = 1 - this.hearts / cfg.fightHearts;
        this.outcome = mine > theirs ? 'win' : mine < theirs ? 'lose' : 'draw';
        msg = { win: '판정승!', lose: '판정패', draw: '무승부' }[this.outcome];
      }
      if (msg) {
        this.endIn = 1.8;
        sfx.bell(3);
        if (this.outcome === 'ko-win' || this.outcome === 'win') setTimeout(() => sfx.cheer(), 300);
        this.host.ui.caption(msg, { color: this.outcome.includes('lose') ? 'pink' : 'yellow', y: 34, size: 12, hold: 1.4 });
      }
    } else {
      this.endIn -= dt;
      if (this.endIn <= 0) this.#finish();
    }
  }

  #punch(p) {
    const { w, h } = this.host.size();
    const B = this.bear;
    const key = p.left ? 'L' : 'R';
    const g = this.gloves[key];
    g.at = this.t;
    g.power = p.power;
    this.stats.thrown++;
    const fx = { x: w / 2 + (p.left ? -1 : 1) * w * 0.05 - this.view * w * 0.06, y: h * 0.36, life: 0.4, max: 0.4 };
    if (B.st === 'open' || B.st === 'dizzy' || B.st === 'windup') {
      const counter = B.st === 'dizzy';
      const dmg = (p.power ? 2 : 1) * (counter ? 2 : 1);
      this.botHp = Math.max(0, this.botHp - dmg);
      this.stats.landed++;
      B.hurt = 1;
      g.land = 'hit';
      this.fx.push({ ...fx, kind: 'hit', power: p.power || counter, text: counter ? '반격 2배!' : p.power ? '강펀치!' : '팡!' });
      sfx.punch(p.left ? -0.3 : 0.3, p.power || counter);
    } else if (B.st === 'guard' || B.st === 'gloat') {
      this.stats.blocked++;
      g.land = 'block';
      this.fx.push({ ...fx, y: h * 0.3, kind: 'block', text: '막혔다' });
      sfx.step(p.left ? -0.3 : 0.3, 1.8);
    } else {
      g.land = 'none';
    }
  }

  #finish() {
    if (this.finished) return;
    this.finished = true;
    const cfg = this.cfg;
    const damage = this.botMax - this.botHp;
    const left = Math.max(0, Math.ceil(cfg.fightTimeSec - this.t));
    const score = damage + (this.outcome === 'ko-win' ? left : 0);
    const titles = { 'ko-win': '곰 잡는 챔피언', win: '판정승의 달인', draw: '팽팽한 맞수', lose: '아까운 도전자', 'ko-lose': '곰의 샌드백' };
    const word = { 'ko-win': 'KO 승리', win: '판정승', draw: '무승부', lose: '판정패', 'ko-lose': 'KO 패' }[this.outcome];
    const s = this.stats;
    this.host.finish({
      recordKey: 'box.fight', unit: '점', higherIsBetter: true,
      players: [{ score, title: titles[this.outcome], note: `${word}! 펀치 ${s.landed}번 맞힘, ${s.dodged}번 피함${this.outcome === 'ko-win' ? `, 남은 ${left}초 보너스` : ''}` }],
    });
  }

  // ---------------------------------------------------------
  //  그리기
  // ---------------------------------------------------------
  render(ctx) {
    const { w, h } = this.host.size();
    const now = performance.now() / 1000;
    const cfg = this.cfg;
    const B = this.bear;
    ctx.save();
    if (this.shake > 0) ctx.translate(rand(-1, 1) * h * 0.03 * this.shake, rand(-1, 1) * h * 0.02 * this.shake);
    drawRingBg(ctx, w, h, now, false);
    // 내가 머리를 기울이면 곰이 반대로 (내 눈이 움직이는 느낌)
    const bx = w / 2 - this.view * w * 0.06;
    let strike = null;
    if (B.st === 'strike') strike = { side: -B.dir, k: (this.t - B.at) / B.dur };
    if (B.st === 'gloat' && this.t - B.at < 0.25) strike = { side: -B.dir, k: 1 - (this.t - B.at) / 0.25 };
    const mood = B.st === 'gloat' ? 'happy' : B.st === 'dizzy' ? 'hurt' : B.st === 'windup' || B.st === 'strike' ? 'angry' : B.st === 'open' ? 'happy' : 'idle';
    drawBearFront(ctx, bx, h * 0.98, h * 0.78, {
      mood, guard: this.guardK, windup: B.st === 'windup' ? -B.dir : 0, strike, hurt: B.hurt, ko: B.ko, t: this.t,
    });
    // 비틀비틀 별
    if (B.st === 'dizzy') {
      for (let k = 0; k < 3; k++) {
        const a = now * 4 + (k * Math.PI * 2) / 3;
        strokeText(ctx, '★', bx + Math.cos(a) * h * 0.13, h * 0.2 + Math.sin(a) * h * 0.03, { size: h * 0.05, fill: '#FFD400', line: 0.12 });
      }
    }
    // 피했으면 주먹이 옆으로 지나감
    if (B.st === 'dizzy' && this.t - B.at < 0.35) {
      const k = (this.t - B.at) / 0.35;
      ctx.globalAlpha = 1 - k;
      drawGlove(ctx, w / 2 - B.dir * w * (0.1 + k * 0.4), h * 0.5, h * 0.3, '#2F7BFF', B.dir > 0, true);
      ctx.globalAlpha = 1;
    }
    // 효과
    for (const f of this.fx) {
      const k = 1 - f.life / f.max;
      ctx.globalAlpha = 1 - k;
      if (f.kind === 'hit') drawBurst(ctx, f.x, f.y, h * (f.power ? 0.11 : 0.08) * (0.7 + k * 0.6), f.power ? '#FF3D8B' : '#FFD400');
      strokeText(ctx, f.text, f.x, f.y - h * 0.1 - k * h * 0.05, { size: h * (f.kind === 'block' ? 0.04 : f.power ? 0.06 : 0.05), fill: f.kind === 'block' ? '#C9CED9' : '#fff' });
      ctx.globalAlpha = 1;
    }
    // 내 장갑 (1인칭)
    for (const key of ['L', 'R']) {
      const g = this.gloves[key];
      const side = key === 'L' ? -1 : 1;
      const k = clamp((this.t - g.at) / 0.22, 0, 1);
      const ext = k < 0.4 ? k / 0.4 : 1 - (k - 0.4) / 0.6; // 뻗었다가 돌아오기
      const restX = w / 2 + side * w * 0.26, restY = h * 0.9;
      const hitX = w / 2 + side * w * 0.05, hitY = h * 0.42;
      const bobY = Math.sin(now * 5 + side) * h * 0.008;
      const x = lerp(restX, hitX, ext) - this.view * w * 0.02, y = lerp(restY, hitY, ext) + bobY;
      drawGlove(ctx, x, y, h * lerp(0.13, 0.08, ext), '#FF4747', side < 0, ext > 0.2);
    }
    ctx.restore();
    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255,40,60,${this.flash * 0.4})`;
      ctx.fillRect(0, 0, w, h);
    }
    // 피할 쪽 화살표
    if (B.st === 'windup') {
      const ax = B.dir < 0 ? w * 0.1 : w * 0.9;
      ctx.globalAlpha = 0.5 + 0.5 * Math.abs(Math.sin(now * 10));
      strokeText(ctx, B.dir < 0 ? '◀' : '▶', ax, h * 0.5, { size: h * 0.18, fill: '#FF3D8B' });
      ctx.globalAlpha = 1;
    }
    this.#drawHud(ctx, w, h, now);
  }

  #drawHud(ctx, w, h, now) {
    const cfg = this.cfg;
    const left = Math.max(0, cfg.fightTimeSec - this.t);
    // 내 맷집
    strokeText(ctx, '나', h * 0.05, h * 0.075, { size: h * 0.045, fill: '#fff', align: 'left' });
    for (let k = 0; k < cfg.fightHearts; k++) drawHeart(ctx, h * 0.15 + k * h * 0.075, h * 0.075, h * 0.03, k < this.hearts);
    // 곰 체력
    const bw = w * 0.32;
    drawHpBar(ctx, w - bw - h * 0.04, h * 0.045, bw, h * 0.06, this.botHp / this.botMax, '#1FCB7B', '곰 복서', true);
    strokeText(ctx, `${Math.ceil(left)}초`, w / 2, h * 0.075, { size: h * 0.05, fill: left <= 10 ? '#FFD400' : '#fff' });
    // 머리 기울기 (피하기 연습용)
    const cx = w / 2, mw = w * 0.22, by = h * 0.965;
    roundRectPath(ctx, cx - mw / 2, by - h * 0.012, mw, h * 0.024, h * 0.012);
    ctx.fillStyle = 'rgba(255,255,255,.2)';
    ctx.fill();
    ctx.fillStyle = 'rgba(255,61,139,.5)';
    ctx.fillRect(cx - mw / 2, by - h * 0.012, mw * 0.25, h * 0.024);
    ctx.fillRect(cx + mw / 4, by - h * 0.012, mw * 0.25, h * 0.024);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(cx + clamp(this.lean, -2, 2) * mw * 0.25, by, h * 0.018, 0, Math.PI * 2);
    ctx.fill();
    // 카메라 창
    const camH = h * 0.15, camW = camH * 16 / 9;
    drawCamWindow(ctx, {
      video: this.host.video, mirror: this.host.mirror, x: h * 0.04, y: h * 0.13, w: camW, h: camH,
      poses: this.players.map(p => p.pose), colors: ['#FFD400'], debug: this.host.debug,
    });
    drawSpeedReadout(ctx, h * 0.04, h * 0.13 + camH + h * 0.03, h, this.meter, cfg);
    if (this.t < 3.5) {
      ctx.globalAlpha = 0.6 + 0.4 * Math.sin(now * 6);
      strokeText(ctx, '곰이 가드를 내리면 주먹을 빠르게 뻗어요!', w / 2, h * 0.66, { size: h * 0.042, fill: '#fff', font: "'Jua'" });
      ctx.globalAlpha = 1;
    }
  }

  end() {
    this.fx = [];
  }
}

// ---------------------------------------------------------
//  2인: 펀치 대결 (내가 주먹을 뻗을 때마다 내 곰이 상대 곰을 때려요)
// ---------------------------------------------------------
export class DuelGame {
  init(host) {
    this.host = host;
  }

  start(players) {
    const cfg = CONFIG.games.box;
    this.cfg = cfg;
    this.players = players;
    this.meters = players.map(() => new PunchMeter(cfg));
    this.dbg = [{}, {}];
    this.t = 0;
    this.count = [0, 0];
    this.hp = [cfg.duelHp, cfg.duelHp];
    this.bears = [0, 1].map(() => ({ at: -9, hand: 0, power: false, hurt: 0, ko: 0 }));
    this.fx = [];
    this.lastRes = null;
    this.finished = false;
    this.endIn = -1;
    this.ko = -1;
    this.said5 = false;
    this.lastLead = 0;
    sfx.bell(2);
    this.host.ui.caption('펀치 대결 시작!', { color: 'yellow', y: 24, size: 9, hold: 1, sub: '주먹을 뻗을 때마다 내 곰이 때려요' });
  }

  update(frame, dt) {
    this.t += dt;
    for (const b of this.bears) b.hurt = Math.max(0, b.hurt - dt * 4);
    if (this.ko >= 0) this.bears[this.ko].ko = Math.min(1, this.bears[this.ko].ko + dt * 1.6);
    for (const f of this.fx) f.life -= dt;
    this.fx = this.fx.filter(f => f.life > 0);
    if (this.finished) return;
    const cfg = this.cfg;
    const res = frame.results;
    const aspect = res?.aspect || 16 / 9;
    const fresh = this.host.debug || (res && res !== this.lastRes);
    if (res) this.lastRes = res;

    if (this.endIn < 0) {
      this.players.forEach((pl, i) => {
        let punches = [];
        if (this.host.debug) punches = debugPunches(this.host, this.dbg[i], i === 0 ? 'Space' : 'Enter');
        else if (fresh) punches = this.meters[i].read(pl.pose, aspect, this.t);
        for (const p of punches) this.#punch(i, p);
      });
      // 앞서는 사람 응원
      const lead = this.count[0] - this.count[1];
      if (Math.abs(lead) >= 10 && Math.sign(lead) !== Math.sign(this.lastLead)) {
        const who = lead > 0 ? 0 : 1;
        this.host.ui.caption(`${who + 1}P 몰아붙여요!`, { color: who ? 'blue' : 'red', x: who ? 72 : 28, y: 30, size: 6, hold: 0.8 });
      }
      if (Math.abs(lead) >= 10 || lead === 0) this.lastLead = Math.abs(lead) >= 10 ? lead : 0;
      if (!this.said5 && cfg.duelTimeSec - this.t <= 5) {
        this.said5 = true;
        this.host.ui.caption('마지막 5초!', { color: 'pink', y: 30, size: 8, hold: 0.8 });
        sfx.warn();
      }
    }

    // ---------- 끝 ----------
    if (this.endIn < 0) {
      const koIdx = this.hp[0] <= 0 ? 0 : this.hp[1] <= 0 ? 1 : -1;
      if (koIdx >= 0 || this.t >= cfg.duelTimeSec) {
        this.ko = koIdx;
        this.endIn = 1.8;
        sfx.bell(3);
        setTimeout(() => sfx.cheer(), 300);
        this.host.ui.caption(koIdx >= 0 ? 'KO!' : '경기 끝!', { color: 'white', y: 30, size: 12, hold: 1.4 });
      }
    } else {
      this.endIn -= dt;
      if (this.endIn <= 0) this.#finish();
    }
  }

  #punch(i, p) {
    const { w, h } = this.host.size();
    const me = this.bears[i], foe = this.bears[1 - i];
    this.count[i]++;
    this.hp[1 - i] = Math.max(0, this.hp[1 - i] - 1);
    me.at = this.t;
    me.hand = me.hand ? 0 : 1;
    me.power = p.power;
    foe.hurt = 1;
    const x = w / 2 + (i === 0 ? 1 : -1) * w * 0.06;
    this.fx.push({ x, y: h * (0.4 + rand(-0.04, 0.04)), life: 0.35, max: 0.35, power: p.power, color: COLORS[i] });
    sfx.punch(i === 0 ? 0.3 : -0.3, p.power);
    if (this.count[i] % 10 === 0) sfx.combo(this.count[i] / 10 + 1);
  }

  #finish() {
    if (this.finished) return;
    this.finished = true;
    const T = this.cfg.duelTitles;
    const title = n => T.reduce((t, [min, name]) => (n >= min ? name : t), T[0][1]);
    const c = this.count;
    const winner = this.ko >= 0 ? 1 - this.ko : c[0] === c[1] ? -1 : c[0] > c[1] ? 0 : 1;
    this.host.finish({
      recordKey: 'box.punch', unit: '번', higherIsBetter: true,
      players: c.map((n, i) => ({ score: n, title: title(n), note: this.ko >= 0 && i === winner ? 'KO 승리!' : '' })), winner,
    });
  }

  render(ctx) {
    const { w, h } = this.host.size();
    const now = performance.now() / 1000;
    const cfg = this.cfg;
    drawRingBg(ctx, w, h, now, false);
    const s = h * 0.62, by = h * 0.9;
    // 그림자
    ctx.fillStyle = 'rgba(0,0,0,.25)';
    for (const x of [w * 0.38, w * 0.62]) {
      ctx.beginPath();
      ctx.ellipse(x, by, s * 0.25, s * 0.04, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    this.bears.forEach((b, i) => {
      const k = clamp((this.t - b.at) / 0.2, 0, 1);
      const punch = k < 0.35 ? k / 0.35 : 1 - (k - 0.35) / 0.65;
      drawBearSide(ctx, i === 0 ? w * 0.38 : w * 0.62, by, s, i === 0 ? 1 : -1, { punch, hand: b.hand, hurt: b.hurt, ko: b.ko, t: this.t + i * 0.5, color: COLORS[i] });
    });
    for (const f of this.fx) {
      const k = 1 - f.life / f.max;
      ctx.globalAlpha = 1 - k;
      drawBurst(ctx, f.x, f.y, h * (f.power ? 0.08 : 0.06) * (0.7 + k * 0.6), f.power ? '#FF3D8B' : '#FFD400');
      ctx.globalAlpha = 1;
    }
    // 체력과 펀치 수
    const bw = w * 0.34, bh = h * 0.055, top = h * 0.045;
    drawHpBar(ctx, h * 0.04, top, bw, bh, this.hp[0] / cfg.duelHp, COLORS[0], '1P', false);
    drawHpBar(ctx, w - bw - h * 0.04, top, bw, bh, this.hp[1] / cfg.duelHp, COLORS[1], '2P', true);
    const left = Math.max(0, cfg.duelTimeSec - this.t);
    strokeText(ctx, `${Math.ceil(left)}`, w / 2, h * 0.075, { size: h * 0.075, fill: left <= 5 ? '#FFD400' : '#fff' });
    [0, 1].forEach(i => {
      const x = i === 0 ? w * 0.2 : w * 0.8;
      const pop = clamp(1 - (this.t - this.bears[i].at) / 0.15, 0, 1);
      strokeText(ctx, `${this.count[i]}`, x, h * 0.25, { size: h * (0.11 + pop * 0.02), fill: COLORS[i] });
      strokeText(ctx, '번 펀치', x, h * 0.34, { size: h * 0.035, fill: '#fff', font: "'Jua'", line: 0.2 });
    });
    // 카메라 창
    const camH = h * 0.13, camW = camH * 16 / 9;
    drawCamWindow(ctx, {
      video: this.host.video, mirror: this.host.mirror, x: w / 2 - camW / 2, y: h * 0.13, w: camW, h: camH,
      poses: this.players.map(p => p.pose), colors: COLORS, debug: this.host.debug,
    });
    this.meters.forEach((m, i) => drawSpeedReadout(ctx, i === 0 ? h * 0.04 : w - h * 0.42, h * 0.13, h, m, cfg, COLORS[i]));
    if (this.t < 3.5) {
      ctx.globalAlpha = 0.6 + 0.4 * Math.sin(now * 6);
      strokeText(ctx, '주먹을 빠르게 뻗었다 당겼다! 많이 할수록 이겨요', w / 2, h * 0.97, { size: h * 0.038, fill: '#fff', font: "'Jua'" });
      ctx.globalAlpha = 1;
    }
  }

  end() {
    this.fx = [];
  }
}

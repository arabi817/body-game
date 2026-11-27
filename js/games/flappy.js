// =============================================================
//  입 벌려 날아라 — 얼굴(입 벌리기)로 새를 날리는 게임
// -------------------------------------------------------------
//  인식: FaceLandmarker의 jawOpen(입 벌림) 값
//   - jawOpen이 기준(jawOpenThreshold)을 넘는 순간 1번 점프
//   - 입을 다물어(jawCloseThreshold 아래) 다시 벌려야 다음 점프
//  1인: 통과한 책 기둥 개수
//  2인: 같은 코스에 새 두 마리. 끝까지 살아남은 사람이 승리
//  수치는 js/config.js 의 games.flappy 에서 바꿀 수 있어요.
// =============================================================
import { CONFIG } from '../config.js';
import { sfx } from '../core/sound.js';
import { clamp, rand, roundRectPath, strokeText } from '../core/util.js';
import { drawFaceCam, drawMeter } from '../core/draw.js';
import * as sprites from '../core/sprites.js';

const INK = '#17131F';
const GROUND = 0.86;   // 땅 높이 (화면 위에서부터 비율)
export const R = 0.043;       // 새 크기 (반지름)
const OB_W = 0.17;     // 책 기둥 폭
const BOOK_COLORS = ['#FF3D8B', '#2EC4FF', '#FFD400', '#1FCB7B', '#FF8A00', '#FFFFFF', '#9B5DE5', '#FF5A3C'];
export const SKINS = [
  { body: '#FF5C7A', wing: '#E8395C', belly: '#FFE1E8' }, // 1P 빨강
  { body: '#3D8BFF', wing: '#1F63D6', belly: '#DCEBFF' }, // 2P 파랑
];
const MILESTONES = { 5: '오~', 10: '대박!', 15: '미쳤다!', 20: '입 근육 폭발!', 30: '전설이 된다!' };

// 원과 사각형이 겹치는지
function circleRect(cx, cy, r, x, y, w, h) {
  const nx = clamp(cx, x, x + w), ny = clamp(cy, y, y + h);
  return (cx - nx) ** 2 + (cy - ny) ** 2 < r * r;
}
const mod = (a, n) => ((a % n) + n) % n;
const SKY = '#5DC8FC';
// 언덕 두 겹: f = 움직이는 속도, base = 평균 높이, amp = 높낮이, k = 언덕 폭 (작을수록 완만)
const HILLS = [
  { f: 0.18, base: 0.65, amp: 0.06, k: 2.6, color: '#8FD65E' },
  { f: 0.35, base: 0.755, amp: 0.04, k: 3.4, color: '#66BB4A' },
];
const hillY = (L, u) => L.base - L.amp * (Math.sin(u * L.k) * 0.7 + Math.sin(u * L.k * 0.53 + 2) * 0.3);

export function titleFor(score) {
  let t = '';
  for (const [min, name] of CONFIG.games.flappy.titles) if (score >= min) t = name;
  return t;
}

export default class FlappyGame {
  init(host) {
    this.host = host;   // 화면 크기, 자막, 끝내기 등 main.js가 주는 도구
  }

  start(players) {
    const cfg = CONFIG.games.flappy;
    this.cfg = cfg;
    this.players = players;
    this.mode = players.length;
    this.phys = { ...(cfg.presets[cfg.difficulty] || cfg.presets.normal) };
    this.W = 16 / 9;          // 화면 가로/세로 비율 (render에서 갱신)
    this.t = 0;               // 게임 시간(초)
    this.scroll = 0;          // 지금까지 지나온 거리 (배경 움직임용)
    this.obstacles = [];
    this.lastGap = 0.46;
    this.particles = [];
    this.deaths = [];
    this.endIn = -1;
    this.finished = false;
    this.practiceDone = cfg.practiceSec <= 0;
    this.lastPracticeSec = -1;
    this.birds = players.map((p, i) => ({
      id: i,
      xf: this.mode === 2 ? (i ? 0.33 : 0.25) : 0.28, // 화면 가로에서 새 위치
      y: 0.4 + i * 0.08, vy: 0, rot: 0,
      alive: true, landed: false, score: 0,
      open: false,      // 지금 입을 벌린 상태인지 (다물어야 다음 점프)
      jaw: 0,           // 그림용 입 벌림 값
      flap: 0, deadT: 0, dx: 0,
      skin: SKINS[i],
      cam: {},          // 얼굴 캠 위치 기억
    }));
    this.clouds = Array.from({ length: 8 }, (_, i) => ({ x: i * 0.42 + rand(0, 0.2), y: rand(0.06, 0.4), s: rand(0.7, 1.25) }));
  }

  // ---------------------------------------------------------
  //  매 장면마다: 입 모양 → 점프, 물리, 충돌, 점수
  // ---------------------------------------------------------
  update(frame, dt) {
    if (this.finished) return;
    const cfg = this.cfg, ph = this.phys, W = this.W;
    this.t += dt;
    const practice = this.t < cfg.practiceSec;
    this.floorGrace = Math.max(0, (this.floorGrace || 0) - dt);

    // 연습 끝 알림
    if (!practice && !this.practiceDone) {
      this.practiceDone = true;
      this.floorGrace = 0.8; // 바닥에 앉아 있던 새가 바로 떨어지지 않게
      for (const b of this.birds) if (b.alive && b.y > 0.6) this.#flap(b);
      this.host.ui.caption('이제 진짜!', { color: 'pink', y: 30, size: 8, hold: 0.7 });
      sfx.go();
    }

    const best = Math.max(...this.birds.map(b => b.score));
    const speed = ph.speed * (1 + Math.min(cfg.maxSpeedUp, best * cfg.speedUpPerPass));
    const anyAlive = this.birds.some(b => b.alive);
    const move = anyAlive ? speed * dt : 0;
    this.scroll += move;

    // 책 기둥 움직이기 / 새로 만들기
    for (const o of this.obstacles) o.x -= move;
    this.obstacles = this.obstacles.filter(o => o.x + OB_W > -0.2);
    if (anyAlive) {
      let lastX = this.obstacles.length ? this.obstacles[this.obstacles.length - 1].x : null;
      if (lastX == null) this.#spawn(W + 0.25);
      else while (lastX + ph.spacing < W + 0.3) { lastX += ph.spacing; this.#spawn(lastX); }
    }

    // 새
    for (const b of this.birds) {
      const p = this.players[b.id];
      const jaw = p.face?.blend?.jawOpen ?? 0;
      b.jaw += (jaw - b.jaw) * Math.min(1, dt * 20);
      const bx = b.xf * W + b.dx;

      if (b.alive) {
        // 입 벌림 판정 (다물었다가 다시 벌려야 점프)
        if (cfg.control === 'lift') {
          // 입을 벌린 만큼 올라가기: 다물면 내려가고, 크게 벌릴수록 빨리 올라가요
          const f = clamp((jaw - cfg.liftMin) / Math.max(0.01, cfg.liftMax - cfg.liftMin), 0, 1);
          const target = cfg.fallSpeed + (-cfg.riseSpeed - cfg.fallSpeed) * f;
          b.vy += (target - b.vy) * Math.min(1, dt * cfg.liftEase);
          b.lift = f;
          if (!b.open && f > 0.55) { b.open = true; sfx.flap(this.#pan(b)); }
          else if (b.open && f < 0.35) b.open = false;
          if (f > 0.45) b.flap = Math.max(b.flap, 0.2); // 올라가는 동안 날갯짓
        } else
        // 다시 뛸 준비: 거의 다물거나(jawCloseThreshold), 가장 크게 벌렸을 때의 절반쯤까지만 다물어도 OK
        if (!b.open && jaw >= cfg.jawOpenThreshold) {
          b.open = true;
          b.peak = jaw;
          b.openFor = 0;
          this.#flap(b);
        } else if (b.open) {
          b.peak = Math.max(b.peak || 0, jaw);
          b.openFor = (b.openFor || 0) + dt;
          if (jaw <= cfg.jawCloseThreshold || (jaw < cfg.jawOpenThreshold && jaw <= b.peak * cfg.rearmRatio)) b.open = false;
        }
        if (cfg.control !== 'lift') b.vy = Math.min(b.vy + ph.gravity * dt, 1.15);
        b.y += b.vy * dt;
        b.flap = Math.max(0, b.flap - dt);
        b.rot += (clamp(b.vy * 0.9, -0.45, 1.1) - b.rot) * Math.min(1, dt * 10);

        if (b.y < R) { b.y = R; b.vy = Math.max(0, b.vy); }
        if (b.y > GROUND - R) {
          if (practice || this.floorGrace > 0) { b.y = GROUND - R; b.vy = Math.min(0, b.vy); } // 연습 중엔 바닥에 앉기
          else this.#die(b);
        }
        if (b.alive && !practice) {
          for (const o of this.obstacles) {
            const r = R * 0.82; // 살짝 너그럽게
            if (circleRect(bx, b.y, r, o.x, -1, OB_W, o.gapTop + 1) || circleRect(bx, b.y, r, o.x, o.gapBot, OB_W, GROUND - o.gapBot)) {
              this.#die(b);
              break;
            }
          }
        }
        // 점수: 책 기둥을 완전히 지나가면 +1 (연습 중엔 점수 없음)
        if (b.alive) {
          for (const o of this.obstacles) {
            if (!o.passed[b.id] && o.x + OB_W < bx - R) {
              o.passed[b.id] = true;
              if (!practice) this.#score(b, bx);
            }
          }
        }
      } else {
        // 떨어지는 새
        b.deadT += dt;
        if (!b.landed) {
          b.vy = Math.min(b.vy + ph.gravity * 1.2 * dt, 1.6);
          b.y += b.vy * dt;
          b.rot += dt * 9;
          if (b.y > GROUND - R * 0.7) { b.y = GROUND - R * 0.7; b.landed = true; b.rot = Math.PI * 0.9; }
        }
        b.dx -= move;
      }
    }

    // 끝났는지 확인
    const alive = this.birds.filter(b => b.alive);
    if (this.endIn < 0) {
      if (this.mode === 1 && !alive.length) this.endIn = 1.7;
      if (this.mode === 2 && this.deaths.length && alive.length <= 1) this.endIn = 1.7;
    } else {
      this.endIn -= dt;
      if (this.endIn <= 0) this.#finish();
    }

    // 효과 조각들
    for (const q of this.particles) {
      q.life -= dt;
      q.x += (q.vx || 0) * dt;
      q.y += (q.vy || 0) * dt;
      if (q.type === 'puff') q.r += dt * 0.03;
    }
    this.particles = this.particles.filter(q => q.life > 0);
  }

  #spawn(x) {
    const gap = this.phys.gap;
    const minC = 0.1 + gap / 2, maxC = GROUND - 0.08 - gap / 2;
    const c = clamp(this.lastGap + rand(-0.26, 0.26), minC, maxC);
    this.lastGap = c;
    const top = c - gap / 2, bot = c + gap / 2;
    this.obstacles.push({ x, gapTop: top, gapBot: bot, passed: [false, false], top: makeStack(top, -0.05, -1), bot: makeStack(bot, GROUND + 0.02, 1) });
  }

  #pan(b) { return this.mode === 2 ? (b.id ? 0.45 : -0.45) : 0; }

  #flap(b) {
    b.vy = -this.phys.jump;
    b.flap = 0.3;
    sfx.flap(this.#pan(b));
    const bx = b.xf * this.W + b.dx;
    for (let i = 0; i < 4; i++) {
      this.particles.push({ type: 'puff', x: bx - R * 0.6, y: b.y + R * 0.4, vx: rand(-0.35, -0.15), vy: rand(0.02, 0.18), r: rand(0.008, 0.016), life: 0.45, max: 0.45 });
    }
  }

  #score(b, bx) {
    b.score++;
    sfx.score(this.#pan(b));
    this.particles.push({ type: 'text', text: '+1', x: bx, y: b.y - R * 1.6, vy: -0.18, life: 0.8, max: 0.8, color: b.skin.body });
    const msg = MILESTONES[b.score];
    if (msg) {
      const two = this.mode === 2;
      this.host.ui.caption(two ? `${b.id + 1}P ${msg}` : msg, {
        color: two ? (b.id ? 'blue' : 'red') : 'yellow', x: two ? (b.id ? 70 : 30) : 50, y: 34, size: 8, hold: 0.8,
      });
      if (b.score >= 10) sfx.cheer(1.4);
      else sfx.ding();
    }
  }

  #die(b) {
    b.alive = false;
    b.vy = -0.5;
    this.deaths.push({ id: b.id, t: this.t });
    sfx.crash(this.#pan(b));
    const bx = b.xf * this.W + b.dx;
    this.particles.push({ type: 'star', x: bx + R, y: b.y, life: 0.5, max: 0.5, r: R * 1.6 });
    if (this.mode === 1) {
      this.host.ui.caption('아이고~', { color: 'pink', y: 36, size: 9, hold: 1 });
      setTimeout(() => sfx.aww(), 200);
    } else {
      this.host.ui.caption(`${b.id + 1}P 탈락!`, { color: b.id ? 'blue' : 'red', x: b.id ? 70 : 30, y: 36, size: 8, hold: 1 });
      if (this.deaths.length === 1) setTimeout(() => sfx.aww(), 200);
    }
  }

  #finish() {
    if (this.finished) return;
    this.finished = true;
    let winner;
    if (this.mode === 2) {
      const [d1, d2] = this.deaths;
      if (!d2) winner = d1.id === 0 ? 1 : 0;                       // 한 명만 떨어짐 → 남은 사람 승리
      else if (d2.t - d1.t < 0.15) {                                // 거의 동시에 떨어짐 → 점수 비교
        const [a, b] = this.birds;
        winner = a.score === b.score ? -1 : a.score > b.score ? 0 : 1;
      } else winner = d2.id;                                        // 나중에 떨어진 사람 승리
    }
    this.host.finish({
      unit: '개 통과',
      higherIsBetter: true,
      players: this.birds.map(b => ({ score: b.score, title: titleFor(b.score) })),
      winner,
    });
  }

  // ---------------------------------------------------------
  //  그리기
  // ---------------------------------------------------------
  render(ctx) {
    const { w, h } = this.host.size();
    const H = h;
    this.W = w / h;
    const W = this.W;
    const now = performance.now() / 1000;

    ctx.save();
    ctx.scale(H, H); // 이제부터 단위: 화면 높이 = 1
    // 배경 그림 파일(img/bg-flappy.png)이 있으면 하늘, 언덕, 학교 대신
    if (!sprites.drawBg(ctx, 'bg-flappy', W, 1)) {
      this.#drawSky(ctx, W);
      this.#drawHills(ctx, W);
    }
    for (const o of this.obstacles) this.#drawColumn(ctx, o);
    this.#drawGround(ctx, W);

    // 부딪힘 별은 새 뒤에
    for (const q of this.particles) {
      if (q.type !== 'star') continue;
      const a = q.life / q.max;
      ctx.globalAlpha = a;
      drawStar(ctx, q.x, q.y, q.r * (1.4 - a * 0.4), '#FFD400');
    }
    ctx.globalAlpha = 1;
    // 새 (살아 있는 새가 위에 보이게 떨어진 새 먼저)
    const order = [...this.birds].sort((a, b) => Number(a.alive) - Number(b.alive));
    for (const b of order) {
      const bx = b.xf * W + b.dx;
      const bob = this.t === 0 ? Math.sin(now * 3 + b.id) * 0.012 : 0;
      const ghost = b.alive && this.t < this.cfg.practiceSec && this.t > 0;
      drawBird(ctx, bx, b.y + bob, b.rot, b, ghost ? 0.75 + 0.25 * Math.sin(now * 12) : 1, now);
      if (this.mode === 2 && b.alive) drawTag(ctx, bx, b.y + bob - R * 1.9, `${b.id + 1}P`, b.skin.body);
    }
    // 효과
    for (const q of this.particles) {
      const a = q.life / q.max;
      if (q.type === 'puff') {
        ctx.globalAlpha = a * 0.9;
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    ctx.restore();

    // 글자는 픽셀 단위로 (선명하게)
    for (const q of this.particles) {
      if (q.type !== 'text') continue;
      ctx.globalAlpha = Math.min(1, (q.life / q.max) * 2);
      strokeText(ctx, q.text, q.x * H, q.y * H, { size: H * 0.06, fill: q.color });
    }
    ctx.globalAlpha = 1;
    this.#drawHud(ctx, w, h, now);
  }

  #drawSky(ctx, W) {
    ctx.fillStyle = SKY;
    ctx.fillRect(0, 0, W, 1);
    // 구름 (천천히 움직임)
    const span = 3.4;
    for (const c of this.clouds) {
      const x = mod(c.x - this.scroll * 0.12, span) - 0.4;
      drawCloud(ctx, x, c.y, c.s * 0.1);
    }
  }

  #drawHills(ctx, W) {
    // 먼 언덕(학교가 올라앉음) + 가까운 언덕. 조금씩 다른 속도로 움직여 깊이감
    ctx.save();
    HILLS.forEach((L, li) => {
      if (li === 0) this.#drawSchool(ctx, W, L);
      ctx.beginPath();
      ctx.moveTo(-0.02, GROUND);
      for (let x = -0.02; x <= W + 0.02; x += 0.01) ctx.lineTo(x, hillY(L, x + this.scroll * L.f));
      ctx.lineTo(W + 0.02, GROUND);
      ctx.closePath();
      ctx.fillStyle = L.color;
      ctx.fill();
      // 위쪽 능선에만 외곽선
      ctx.beginPath();
      for (let x = -0.02; x <= W + 0.02; x += 0.01) ctx.lineTo(x, hillY(L, x + this.scroll * L.f));
      ctx.strokeStyle = INK;
      ctx.lineWidth = 0.007;
      ctx.lineJoin = 'round';
      ctx.stroke();
    });
    ctx.restore();
  }

  // 학교: 가운데 세모 지붕 건물과 양옆 날개, 깃발 (먼 언덕 능선에 바닥이 묻히게 먼저 그림)
  #drawSchool(ctx, W, L) {
    const span = 3.1, bw = 0.2;
    const x = mod(1.3 - this.scroll * L.f, span) - 0.4;
    if (x > W + 0.1 || x < -bw - 0.1) return;
    const yb = Math.max(hillY(L, x + this.scroll * L.f), hillY(L, x + bw + this.scroll * L.f)) + 0.012;
    ctx.save();
    ctx.lineWidth = 0.005;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = INK;
    const box = (x0, y0, w0, h0, fill) => { ctx.fillStyle = fill; ctx.fillRect(x0, y0, w0, h0); ctx.strokeRect(x0, y0, w0, h0); };
    box(x, yb - 0.055, bw, 0.055, '#FFFFFF');                      // 양옆 날개
    const cx = x + bw / 2, tw = bw * 0.3;
    box(cx - tw / 2, yb - 0.085, tw, 0.085, '#FFFFFF');            // 가운데 건물
    ctx.beginPath();                                               // 세모 지붕
    ctx.moveTo(cx - tw / 2 - 0.006, yb - 0.085);
    ctx.lineTo(cx, yb - 0.115);
    ctx.lineTo(cx + tw / 2 + 0.006, yb - 0.085);
    ctx.closePath();
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();                                               // 동그란 창
    ctx.arc(cx, yb - 0.066, 0.008, 0, Math.PI * 2);
    ctx.fillStyle = SKY;
    ctx.fill();
    ctx.stroke();
    box(cx - 0.009, yb - 0.034, 0.018, 0.034, SKY);                // 문
    for (const k of [0.07, 0.19, 0.75, 0.87]) box(x + bw * k - 0.009, yb - 0.04, 0.018, 0.018, SKY); // 창문
    ctx.beginPath();                                               // 깃대와 깃발
    ctx.moveTo(cx, yb - 0.115);
    ctx.lineTo(cx, yb - 0.152);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, yb - 0.152);
    ctx.lineTo(cx + 0.03, yb - 0.143);
    ctx.lineTo(cx, yb - 0.134);
    ctx.closePath();
    ctx.fillStyle = '#FF3D8B';
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  #drawGround(ctx, W) {
    // 운동장 트랙
    ctx.fillStyle = '#5BC85A';
    ctx.fillRect(0, GROUND - 0.012, W, 0.03);
    ctx.fillStyle = '#E4683F';
    ctx.fillRect(0, GROUND + 0.015, W, 1 - GROUND);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 0.006;
    ctx.beginPath();
    ctx.moveTo(0, GROUND - 0.012);
    ctx.lineTo(W, GROUND - 0.012);
    ctx.moveTo(0, GROUND + 0.015);
    ctx.lineTo(W, GROUND + 0.015);
    ctx.stroke();
    // 흰 레인 선
    ctx.strokeStyle = 'rgba(255,255,255,.85)';
    ctx.lineWidth = 0.006;
    ctx.beginPath();
    for (const y of [GROUND + 0.06, GROUND + 0.11]) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
    ctx.stroke();
    // 움직이는 거리 표시 (속도감)
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    const step = 0.36;
    for (let x = -mod(this.scroll, step); x < W + step; x += step) {
      ctx.fillRect(x, GROUND + 0.075, 0.05, 0.012);
    }
  }

  #drawColumn(ctx, o) {
    for (const part of [o.top, o.bot]) {
      for (const bk of part) {
        const bw = OB_W * bk.wr;
        const x = o.x + (OB_W - bw) / 2 + bk.dx;
        ctx.fillStyle = bk.color;
        roundRectPath(ctx, x, bk.y, bw, bk.h, 0.006);
        ctx.fill();
        // 책등 무늬
        ctx.fillStyle = 'rgba(23,19,31,.18)';
        ctx.fillRect(x + bw * 0.08, bk.y, bw * 0.035, bk.h);
        ctx.fillRect(x + bw * 0.885, bk.y, bw * 0.035, bk.h);
        ctx.fillStyle = bk.cap ? '#FFD400' : 'rgba(255,255,255,.85)';
        ctx.fillRect(x + bw * 0.3, bk.y + bk.h * 0.3, bw * 0.4, bk.h * 0.4);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 0.005;
        roundRectPath(ctx, x, bk.y, bw, bk.h, 0.006);
        ctx.stroke();
      }
    }
  }

  #drawHud(ctx, w, h, now) {
    const cfg = this.cfg;
    const camH = h * 0.2, camW = camH * 1.1, pad = h * 0.045;
    const meterW = h * 0.034;
    this.birds.forEach((b, i) => {
      const p = this.players[b.id];
      const right = this.mode === 2 && i === 1;
      const camX = right ? w - pad - camW : pad;
      const camY = pad;
      drawFaceCam(ctx, {
        video: this.host.video, mirror: this.host.mirror, face: p.face, x: camX, y: camY, w: camW, h: camH,
        color: b.skin.body, label: `${b.id + 1}P`, state: b.cam, jaw: b.jaw, debug: this.host.debug,
        region: this.mode === 2 ? (b.id ? [0.5, 1] : [0, 0.5]) : [0, 1], blend: p.face?.blend,
      });
      const mx = right ? camX - meterW - h * 0.025 : camX + camW + h * 0.03;
      const lift = cfg.control === 'lift';
      // lift: 선 = 제자리에 떠 있는 입 크기 / flap: 선 = 점프하는 입 크기
      const hover = cfg.liftMin + (cfg.liftMax - cfg.liftMin) * (cfg.fallSpeed / (cfg.fallSpeed + cfg.riseSpeed));
      drawMeter(ctx, { x: mx, y: camY, w: meterW, h: camH, value: b.jaw, threshold: lift ? hover : cfg.jawOpenThreshold, color: b.skin.body, active: !lift && b.open && b.alive });
      // 지금 상태 글자
      if (b.alive && this.t > 0) {
        const txt = lift ? ((b.lift || 0) > 0.45 ? '올라가요' : '내려가요') : b.open ? '다물기!' : '벌리기!';
        strokeText(ctx, txt, mx + meterW / 2, camY + camH + h * 0.03, { size: h * 0.028, fill: lift ? '#fff' : b.open ? '#FFD400' : '#fff', font: "'Jua'", line: 0.22 });
      }
      // flap 방식에서 입을 계속 벌리고만 있으면 안내
      if (!lift && b.alive && b.open && (b.openFor || 0) > 0.7) {
        const bxp = (b.xf * this.W + b.dx) * h;
        strokeText(ctx, '다물었다가 다시 벌려요! 뻐끔뻐끔', clamp(bxp, w * 0.2, w * 0.8), b.y * h - h * 0.1, { size: h * 0.038, fill: '#FFD400', font: "'Jua'" });
      }
      // 점수
      if (this.mode === 2) {
        const sx = right ? mx - h * 0.03 : mx + meterW + h * 0.03;
        strokeText(ctx, String(b.score), sx, camY + camH * 0.42, { size: h * 0.12, fill: b.skin.body, align: right ? 'right' : 'left' });
        strokeText(ctx, b.alive ? '개 통과' : '탈락', sx, camY + camH * 0.9, { size: h * 0.035, fill: '#fff', align: right ? 'right' : 'left', font: "'Jua'" });
      }
    });
    if (this.mode === 1) {
      const b = this.birds[0];
      strokeText(ctx, String(b.score), w / 2, h * 0.11, { size: h * 0.13, fill: '#fff' });
    }
    // 연습 구간 표시
    const left = cfg.practiceSec - this.t;
    if (left > 0 && this.t > 0) {
      const sec = Math.ceil(left);
      if (sec !== this.lastPracticeSec) { this.lastPracticeSec = sec; sfx.tick(); }
      const bw = h * 0.62, bh = h * 0.075;
      const bx = w / 2 - bw / 2, by = this.mode === 1 ? h * 0.2 : h * 0.06;
      ctx.save();
      roundRectPath(ctx, bx + h * 0.006, by + h * 0.008, bw, bh, bh / 2);
      ctx.fillStyle = INK;
      ctx.fill();
      roundRectPath(ctx, bx, by, bw, bh, bh / 2);
      ctx.fillStyle = '#FFD400';
      ctx.fill();
      ctx.lineWidth = h * 0.006;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.font = `${h * 0.038}px 'Black Han Sans', sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`연습 중! 부딪혀도 괜찮아요  ${sec}`, w / 2, by + bh * 0.54);
      ctx.restore();
    }
    // 시작 전 안내
    if (this.t === 0) {
      strokeText(ctx, cfg.control === 'lift' ? '입을 벌린 만큼 올라가요!' : '입을 벌리면 날아요!', w / 2, h * 0.58, { size: h * 0.05, fill: '#fff', font: "'Jua'" });
    }
  }

  end() {
    this.particles = [];
    this.obstacles = [];
  }
}

// ---------------------------------------------------------
//  그림 도구
// ---------------------------------------------------------
function makeStack(edge, far, dir) {
  // edge(구멍 쪽)에서 far(화면 끝) 쪽으로 책을 쌓음. dir: -1 = 위로, 1 = 아래로
  const books = [];
  let y = edge;
  let last = -1;
  let first = true;
  while (dir < 0 ? y > far : y < far) {
    const h = first ? 0.058 : rand(0.036, 0.062);
    let c;
    do { c = Math.floor(Math.random() * BOOK_COLORS.length); } while (c === last);
    last = c;
    books.push({
      y: dir < 0 ? y - h : y, h,
      color: BOOK_COLORS[c],
      wr: first ? 1.08 : rand(0.84, 1.0),
      dx: first ? 0 : rand(-0.012, 0.012),
      cap: first,
    });
    y += dir * h;
    first = false;
  }
  return books;
}

function drawCloud(ctx, x, y, s) {
  const y0 = y + s * 0.35; // 평평한 바닥
  ctx.save();
  ctx.beginPath();
  ctx.arc(x + s * 0.35, y0 - s * 0.35, s * 0.35, Math.PI * 0.5, Math.PI * 1.5);
  ctx.arc(x + s * 1.05, y0 - s * 0.55, s * 0.55, Math.PI * 1.05, Math.PI * 1.95);
  ctx.arc(x + s * 1.75, y0 - s * 0.35, s * 0.35, Math.PI * 1.5, Math.PI * 0.5);
  ctx.closePath();
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.007;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawStar(ctx, x, y, r, color) {
  ctx.beginPath();
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.005;
  ctx.stroke();
}

function drawTag(ctx, x, y, text, color) {
  const w = 0.07, h = 0.036;
  ctx.fillStyle = color;
  roundRectPath(ctx, x - w / 2, y - h / 2, w, h, h / 2);
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 0.004;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 0.01, y + h / 2);
  ctx.lineTo(x, y + h / 2 + 0.012);
  ctx.lineTo(x + 0.01, y + h / 2);
  ctx.fill();
  // 글자는 작아서 확대된 좌표계에서 그려도 됨 (크기 1/1000 이하만 피함)
  ctx.save();
  ctx.translate(x, y + 0.002);
  ctx.scale(0.001, 0.001);
  ctx.fillStyle = '#fff';
  ctx.font = "26px 'Black Han Sans', sans-serif";
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

// 우리 게임의 새: 입 벌림 값(b.jaw)만큼 부리가 벌어짐
export function drawBird(ctx, x, y, rot, b, alpha, now) {
  // 새 그림 파일이 있으면 그걸로 (2P는 flappy-bird-2, 없으면 1P 그림)
  const pic = sprites.first(b.id === 1 ? 'flappy-bird-2' : 'flappy-bird', 'flappy-bird');
  if (pic && sprites.draw(ctx, pic, x, y, R * 2.7, R * 2.7, { rot, alpha })) return;
  const r = R;
  const s = b.skin;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = r * 0.13;
  // 머리 깃털
  ctx.beginPath();
  ctx.moveTo(-r * 0.25, -r * 0.92);
  ctx.quadraticCurveTo(-r * 0.2, -r * 1.45, r * 0.15, -r * 1.35);
  ctx.moveTo(-r * 0.05, -r * 0.95);
  ctx.quadraticCurveTo(r * 0.05, -r * 1.3, r * 0.4, -r * 1.12);
  ctx.stroke();
  // 몸
  ctx.fillStyle = s.body;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.12, r, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = s.belly;
  ctx.beginPath();
  ctx.ellipse(-r * 0.08, r * 0.38, r * 0.66, r * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  // 볼
  ctx.fillStyle = 'rgba(255,140,170,.8)';
  ctx.beginPath();
  ctx.ellipse(r * 0.42, r * 0.18, r * 0.16, r * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
  // 부리 (입 벌림에 따라)
  const open = clamp(b.jaw, 0, 1) * 0.75;
  ctx.save();
  ctx.translate(r * 0.95, r * 0.02);
  ctx.fillStyle = '#B3262F';
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(r * 0.62 * Math.cos(-open), r * 0.62 * Math.sin(-open));
  ctx.lineTo(r * 0.62 * Math.cos(open), r * 0.62 * Math.sin(open));
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = r * 0.11;
  ctx.save();
  ctx.rotate(-open);
  ctx.fillStyle = '#FFB020';
  ctx.beginPath();
  ctx.moveTo(-r * 0.05, -r * 0.26);
  ctx.lineTo(r * 0.72, 0);
  ctx.lineTo(-r * 0.05, r * 0.08);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.rotate(open);
  ctx.fillStyle = '#FF8A00';
  ctx.beginPath();
  ctx.moveTo(-r * 0.05, -r * 0.04);
  ctx.lineTo(r * 0.58, 0);
  ctx.lineTo(-r * 0.05, r * 0.24);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.restore();
  // 눈
  ctx.lineWidth = r * 0.11;
  if (b.alive) {
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(r * 0.36, -r * 0.3, r * 0.33, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(r * 0.46, -r * 0.28, r * 0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(r * 0.5, -r * 0.33, r * 0.05, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(r * 0.2, -r * 0.45); ctx.lineTo(r * 0.52, -r * 0.13);
    ctx.moveTo(r * 0.52, -r * 0.45); ctx.lineTo(r * 0.2, -r * 0.13);
    ctx.stroke();
  }
  // 날개 (점프하면 파닥파닥)
  const flapA = b.flap > 0 ? Math.sin(b.flap * 40) * 0.9 : Math.sin(now * 5 + b.id) * 0.15;
  ctx.save();
  ctx.translate(-r * 0.3, r * 0.05);
  ctx.rotate(-0.3 + flapA);
  ctx.fillStyle = s.wing;
  ctx.lineWidth = r * 0.11;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-r * 0.9, -r * 0.6, -r * 0.75, r * 0.25);
  ctx.quadraticCurveTo(-r * 0.4, r * 0.45, 0, r * 0.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

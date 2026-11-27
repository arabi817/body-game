// =============================================================
//  AI 가위바위보 — 손 모양으로 로봇(또는 친구)과 가위바위보
// -------------------------------------------------------------
//  인식: GestureRecognizer (Closed_Fist = 바위, Open_Palm = 보, Victory = 가위)
//        + 손가락 관절로 한 번 더 판단 (엄지와 검지로 하는 가위도 인정)
//  진행: "가위! 바위! 보!" 박자에 맞춰, '보' 직후(lockDelay 초 뒤)의 손 모양으로 판정
//        '보' 뒤 lateSec 안에 처음 손을 내면 '늦게 냄(반칙)'
//  로봇은 완전히 무작위로 냅니다. (학생 손을 보고 내지 않아요)
//  방식(1인): versus = AI와 대결(5판 3선승), streak = 연승 챌린지,
//             lose = AI한테 져라, mjp = 묵찌빠 / 2인: duel = 사람 대 사람, 로봇은 심판
//  수치는 js/config.js 의 games.rps 에서 바꿀 수 있어요.
// =============================================================
import { CONFIG } from '../config.js';
import { sfx } from '../core/sound.js';
import { clamp, pick, roundRectPath, strokeText } from '../core/util.js';
import { drawHandSign, drawRobot, HAND_NAME } from './rps-art.js';

const INK = '#17131F';
const HANDS = ['rock', 'scissors', 'paper'];
const LOSES_TO = { rock: 'scissors', scissors: 'paper', paper: 'rock' }; // LOSES_TO[x] = x에게 지는 손
const COLORS = ['#FF4747', '#2F7BFF'];

// a가 b를 이기면 1, 지면 -1, 비기면 0
export function judge(a, b) {
  if (a === b) return 0;
  return LOSES_TO[a] === b ? 1 : -1;
}

/** 인식된 손 하나 → 'rock' | 'scissors' | 'paper' | null */
export function classifyHand(hand, aspect = 16 / 9) {
  const cfg = CONFIG.games.rps;
  const map = { Closed_Fist: 'rock', Open_Palm: 'paper', Victory: 'scissors' };
  if (map[hand.gesture] && hand.score >= cfg.minScore) return map[hand.gesture];
  // 손가락 관절로 직접 판단 (손목 0, 엄지 1~4, 검지 5~8, 중지 9~12, 약지 13~16, 새끼 17~20)
  const lm = hand.lm;
  if (!lm || lm.length < 21) return null;
  const d = (a, b) => Math.hypot((lm[a].x - lm[b].x) * aspect, lm[a].y - lm[b].y);
  const ext = (tip, pip) => d(tip, 0) > d(pip, 0) * 1.12;
  const idx = ext(8, 6), mid = ext(12, 10), ring = ext(16, 14), pinky = ext(20, 18);
  const thumb = d(4, 17) > d(5, 17) * 1.3;
  const n = idx + mid + ring + pinky;
  if (n >= 4 || (n === 3 && thumb)) return 'paper';
  if (n === 0) return 'rock';
  if (idx && mid && !ring && !pinky) return 'scissors';
  if (cfg.thumbScissors && idx && thumb && !mid && !ring && !pinky) return 'scissors';
  return null;
}

// 한 사람의 손 모양을 시간에 따라 기억 (잠깐 흔들린 값은 무시)
class HandTrack {
  constructor() {
    this.cls = null;       // 지금 보이는 모양
    this.since = 0;        // 그 모양이 이어진 시간
    this.changedAt = 0;    // 모양이 바뀐 게임 시각
    this.stable = null;    // 충분히 이어져서 인정된 모양
    this.visible = false;  // 손이 보이기는 하는지
    this.lastSeen = -9;    // 손이 마지막으로 보인 게임 시각
  }
  update(hands, dt, now, aspect) {
    let best = null, bestScore = -1;
    for (const h of hands) {
      const c = classifyHand(h, aspect);
      const sc = c ? h.score + 1 : h.score;
      if (sc > bestScore) { bestScore = sc; best = c; }
    }
    this.visible = hands.length > 0;
    if (this.visible) this.lastSeen = now;
    if (best !== this.cls) {
      this.cls = best;
      this.since = 0;
      this.changedAt = now;
    } else {
      this.since += dt;
    }
    if (this.since >= CONFIG.games.rps.stableSec) this.stable = this.cls;
  }
}

const VARIANT_INFO = {
  versus: { title: 'AI와 대결', intro: cfg => `${cfg.winsNeeded}판 먼저 이기면 승리` },
  streak: { title: '연승 챌린지', intro: () => '몇 번 연속 이길 수 있을까?' },
  lose: { title: 'AI한테 져라', intro: () => '로봇이 먼저 내면 지는 손을 내요' },
  mjp: { title: '묵찌빠', intro: () => '가위바위보로 공격을 정해요' },
  duel: { title: '1P 대 2P', intro: cfg => `${cfg.winsNeeded}판 먼저 이기면 승리` },
};

export default class RpsGame {
  init(host) {
    this.host = host;
  }

  start(players) {
    this.cfg = CONFIG.games.rps;
    this.players = players;
    this.mode = players.length;
    this.variant = this.mode === 2 ? 'duel' : this.host.options?.variant || 'versus';
    this.tracks = players.map(() => new HandTrack());
    this.t = 0;
    this.score = [0, 0];      // 내(1P) 점수, 상대(로봇 또는 2P) 점수
    this.streak = 0;
    this.loseOk = 0;          // AI한테 져라 성공 수
    this.round = 0;
    this.attacker = null;     // 묵찌빠 공격: 'me' | 'robot'
    this.robot = { mood: 'idle', hand: null, handUp: 0, shake: 0, flags: this.mode === 2 ? { up: null } : null };
    this.reveal = null;       // 공개하는 손 { hands: [내 손, 상대 손], at, result }
    this.finished = false;
    this.started = false;
    this.hint = '';
    this.#go('intro');
  }

  // ---------------------------------------------------------
  //  진행 단계
  // ---------------------------------------------------------
  #go(phase) {
    this.phase = phase;
    this.phaseT = 0;
    this.beatDone = -1;
    const ui = this.host.ui;
    if (phase === 'intro') {
      const info = VARIANT_INFO[this.variant];
      ui.caption(info.title, { color: 'sky', y: 30, size: 9, hold: 1.2, sub: info.intro(this.cfg) });
      this.robot.mood = 'happy';
    } else if (phase === 'ready') {
      this.reveal = null;
      this.robot.hand = null;
      this.robot.handUp = 0;
      this.robot.mood = 'think';
      if (this.robot.flags) this.robot.flags.up = null;
      this.hint = this.variant === 'lose' ? '로봇이 낸 손에 지는 손을 내요' : '주먹을 흔들며 준비!';
    } else if (phase === 'chant') {
      this.hint = '';
      this.robot.mood = 'idle';
    } else if (phase === 'ai-show') {
      // AI한테 져라: 로봇이 먼저 냄
      this.aiHand = pick(HANDS);
      this.robot.hand = this.aiHand;
      this.robot.handUp = 1;
      this.robot.mood = 'smug';
      this.showAt = this.t;
      sfx.beat(2);
      ui.caption(`로봇: ${HAND_NAME[this.aiHand]}!`, { color: 'white', y: 30, size: 9, hold: 0.6, rot: -3 });
    }
  }

  // 지금 박자 단어들 (묵찌빠 공격 중이면 묵, 찌, 빠)
  #words() {
    return this.variant === 'mjp' && this.attacker ? ['묵!', '찌!', '빠!'] : ['가위!', '바위!', '보!'];
  }
  #beat() {
    return this.variant === 'mjp' && this.attacker ? this.cfg.mjpBeatSec : this.cfg.beatSec;
  }

  update(frame, dt) {
    if (this.finished) return;
    this.started = true;
    this.t += dt;
    this.phaseT += dt;
    const aspect = frame.results?.aspect || 16 / 9;
    this.players.forEach((p, i) => this.tracks[i].update(p.hands, dt, this.t, aspect));
    const cfg = this.cfg;

    switch (this.phase) {
      case 'intro':
        if (this.phaseT > 1.8) this.#go('ready');
        break;
      case 'ready':
        if (this.phaseT > 1.0) this.#go(this.variant === 'lose' ? 'ai-show' : 'chant');
        break;
      case 'chant': {
        const B = this.#beat();
        const words = this.#words();
        const i = Math.floor(this.phaseT / B);
        if (i <= 2 && i > this.beatDone) {
          this.beatDone = i;
          sfx.beat(i);
          this.host.ui.caption(words[i], { color: i === 2 ? 'yellow' : 'white', y: 30, size: i === 2 ? 13 : 10, hold: Math.max(0.15, B - 0.3), rot: i === 2 ? -4 : 0 });
        }
        this.robot.shake = i < 2 ? 1 : 0;
        if (this.phaseT >= 2 * B + cfg.lockDelay) this.#lock();
        break;
      }
      case 'late-wait': {
        // '보' 뒤에 손이 늦게 나오는지 지켜보기
        if (this.mode === 1 && this.tracks[0].stable) this.#settleLate(); // 1인: 손 모양이 잡히면 바로 정리
        else if (this.phaseT >= cfg.lateSec - cfg.lockDelay) this.#settleLate();
        break;
      }
      case 'ai-show': {
        const target = LOSES_TO[this.aiHand];
        const tr = this.tracks[0];
        // 로봇이 낸 뒤에 새로 낸 손만 인정 (미리 들고 있던 손은 안 됨)
        if (tr.cls === target && tr.since >= cfg.stableSec && tr.changedAt >= this.showAt - 0.05) {
          this.#loseResult(true, target);
        } else if (this.phaseT >= cfg.loseLimitSec) {
          this.#loseResult(false, tr.stable);
        }
        break;
      }
      case 'reveal':
        if (this.phaseT > 2.0) this.#next();
        break;
      case 'nohand':
        if (this.phaseT > 1.5) this.#go('ready');
        break;
    }
    // 로봇 손 들기 애니메이션
    const targetUp = this.robot.hand ? 1 : 0;
    this.robot.handUp += (targetUp - this.robot.handUp) * Math.min(1, dt * 12);
  }

  // '보' 직후 손 모양 확정
  #lock() {
    this.robot.shake = 0;
    this.locked = this.tracks.map(tr => tr.stable);
    // '보' 때 손이 화면에 있었는지 (모양을 아직 못 알아봤을 뿐이면 반칙이 아님)
    this.seenAtLock = this.tracks.map(tr => this.t - tr.lastSeen < 0.35);
    const missing = this.locked.map(h => !h);
    if (missing.some(Boolean)) {
      this.#go('late-wait');
      this.lockedMissing = missing;
      return;
    }
    this.#resolve(this.locked, [false, false]);
  }

  // 늦게 냈는지, 아예 안 냈는지 정리
  #settleLate() {
    // 늦게 냄 = '보' 때 손이 아예 안 보였다가 나중에 나온 경우만
    const late = this.lockedMissing.map((m, i) => m && !!this.tracks[i].stable && !this.seenAtLock[i]);
    const none = this.lockedMissing.map((m, i) => m && !this.tracks[i].stable);
    if (this.mode === 1) {
      if (this.tracks[0].stable) return this.#resolve([this.tracks[0].stable], [late[0]]);
      return this.#noHand(0);
    }
    // 2인: 한 명만 늦었으면 그 사람 반칙, 둘 다 문제면 다시
    const bad = [late[0] || none[0], late[1] || none[1]];
    if (bad[0] && bad[1]) return this.#noHand(-1);
    if (none[0] || none[1]) return this.#noHand(none[0] ? 0 : 1);
    return this.#resolve(this.tracks.map((tr, i) => this.locked[i] || tr.stable), late);
  }

  #noHand(who) {
    this.#go('nohand');
    sfx.warn();
    const msg = who === -1 ? '두 사람 손이 안 보여요' : this.mode === 2 ? `${who + 1}P 손이 안 보여요` : '손이 안 보여요';
    this.host.ui.caption(msg, { color: 'sky', y: 34, size: 7, hold: 1, sub: '다시 할게요' });
  }

  // 판정
  #resolve(hands, fouls) {
    const ui = this.host.ui;
    this.round++;
    if (this.mode === 2) {
      const [a, b] = hands;
      let r = fouls[0] && !fouls[1] ? -1 : fouls[1] && !fouls[0] ? 1 : judge(a, b);
      this.reveal = { hands: [a, b], at: this.t, result: r, fouls };
      this.#go('reveal');
      this.robot.flags.up = r === 1 ? 'red' : r === -1 ? 'blue' : null;
      sfx.whistle();
      if (r === 0) {
        ui.caption('비겼다!', { color: 'sky', y: 34, size: 9, hold: 1.1 });
        this.robot.mood = 'surprise';
      } else {
        const w = r === 1 ? 0 : 1;
        this.score[w]++;
        const why = fouls[1 - w] ? `${2 - w}P 늦게 냄` : '';
        ui.caption(`${w + 1}P 승!`, { color: w ? 'blue' : 'red', y: 34, size: 10, hold: 1.1, sub: why });
        this.robot.mood = 'happy';
        setTimeout(() => sfx.ding(), 200);
      }
      return;
    }
    // 1인: 로봇과
    const me = hands[0];
    const ai = pick(HANDS); // 완전 무작위
    this.robot.hand = ai;
    const foul = fouls[0];
    const r = foul ? -1 : judge(me, ai);
    this.reveal = { hands: [me, ai], at: this.t, result: r, fouls };
    this.#go('reveal');

    if (this.variant === 'mjp' && this.attacker) return this.#mjpResolve(me, ai, foul);
    if (this.variant === 'mjp') {
      // 공격권 정하기
      if (r === 0) {
        ui.caption('비겼다! 다시', { color: 'sky', y: 34, size: 9, hold: 0.9 });
        this.robot.mood = 'surprise';
        sfx.pop();
        this.reveal.next = 'decide';
        return;
      }
      this.attacker = r === 1 ? 'me' : 'robot';
      ui.caption(r === 1 ? '공격: 나!' : '공격: 로봇!', { color: r === 1 ? 'yellow' : 'pink', y: 34, size: 9, hold: 1, sub: foul ? '늦게 내서 공격권을 놓쳤어요' : '' });
      this.robot.mood = r === 1 ? 'surprise' : 'smug';
      r === 1 ? sfx.ding() : sfx.robotHappy();
      return;
    }

    if (r === 1) {
      this.score[0]++;
      this.streak++;
      ui.caption(this.variant === 'streak' ? `${this.streak}연승!` : '이겼다!', { color: 'yellow', y: 34, size: 10, hold: 1.1 });
      this.robot.mood = this.score[0] >= 2 ? 'dizzy' : 'sad';
      sfx.ding();
      setTimeout(() => { sfx.cheer(1.2); sfx.robotSad(); }, 150);
    } else if (r === -1) {
      this.score[1]++;
      ui.caption(foul ? '늦게 냈어요!' : '졌다~', { color: 'pink', y: 34, size: 10, hold: 1.1, sub: foul ? "'보'에 맞춰 내야 해요" : '' });
      this.robot.mood = 'smug';
      if (foul) sfx.buzzer(); else sfx.aww();
      setTimeout(() => sfx.robotHappy(), 300);
    } else {
      ui.caption('비겼다!', { color: 'sky', y: 34, size: 9, hold: 1 });
      this.robot.mood = 'surprise';
      sfx.pop();
    }
  }

  // 묵찌빠: 같은 손이면 공격한 쪽이 이김, 다르면 이긴 쪽이 공격
  #mjpResolve(me, ai, foul) {
    const ui = this.host.ui;
    const same = !foul && me === ai;
    if (same) {
      const meWin = this.attacker === 'me';
      this.score[meWin ? 0 : 1]++;
      ui.caption(meWin ? '묵찌빠 승리!' : '로봇 승리!', { color: meWin ? 'yellow' : 'pink', y: 34, size: 10, hold: 1.2 });
      this.robot.mood = meWin ? 'dizzy' : 'smug';
      if (meWin) { sfx.ding(); setTimeout(() => sfx.cheer(1.4), 150); } else { sfx.aww(); setTimeout(() => sfx.robotHappy(), 300); }
      this.attacker = null; // 다음 판은 공격권부터
      this.reveal.next = 'game';
      return;
    }
    const r = foul ? -1 : judge(me, ai);
    const prev = this.attacker;
    this.attacker = r === 1 ? 'me' : 'robot';
    const changed = prev !== this.attacker;
    ui.caption(this.attacker === 'me' ? (changed ? '공격 뺏었다!' : '계속 공격!') : changed ? '공격 뺏겼다!' : '로봇 계속 공격', {
      color: this.attacker === 'me' ? 'yellow' : 'pink', y: 34, size: 8, hold: 0.9, sub: foul ? '늦게 냈어요' : '',
    });
    this.robot.mood = this.attacker === 'robot' ? 'smug' : 'surprise';
    if (foul) sfx.buzzer(); else sfx.pop(this.attacker === 'me' ? 1.2 : 0.8);
    this.reveal.next = 'attack';
  }

  // AI한테 져라 결과
  #loseResult(ok, myHand) {
    this.round++;
    if (ok) this.loseOk++;
    this.reveal = { hands: [myHand, this.aiHand], at: this.t, result: ok ? 1 : -1, fouls: [false] };
    this.#go('reveal');
    if (ok) {
      this.host.ui.caption('잘 졌다!', { color: 'yellow', y: 34, size: 10, hold: 1 });
      this.robot.mood = 'dizzy';
      sfx.ding();
    } else {
      const why = !myHand ? '시간 초과!' : judge(myHand, this.aiHand) === 0 ? '비기면 안 돼요!' : '이겨 버렸다!';
      this.host.ui.caption(why, { color: 'pink', y: 34, size: 9, hold: 1 });
      this.robot.mood = 'smug';
      sfx.buzzer();
    }
  }

  // 다음 라운드 또는 끝
  #next() {
    const cfg = this.cfg;
    const v = this.variant;
    if (v === 'versus' || v === 'duel') {
      if (this.score[0] >= cfg.winsNeeded || this.score[1] >= cfg.winsNeeded) return this.#finish();
    } else if (v === 'streak') {
      if (this.reveal?.result === -1) return this.#finish();
    } else if (v === 'lose') {
      if (this.round >= cfg.loseRounds) return this.#finish();
    } else if (v === 'mjp') {
      if (this.score[0] >= cfg.mjpWinsNeeded || this.score[1] >= cfg.mjpWinsNeeded) return this.#finish();
    }
    this.#go('ready');
  }

  #finish() {
    if (this.finished) return;
    this.finished = true;
    const cfg = this.cfg;
    const T = cfg.titles;
    const byScore = (list, n) => list.reduce((t, [min, name]) => (n >= min ? name : t), list[0][1]);
    const [a, b] = this.score;
    let data;
    if (this.variant === 'duel') {
      const winner = a === b ? -1 : a > b ? 0 : 1;
      data = {
        recordKey: 'rps.duel', recordTitle: 'AI 가위바위보, 2인 대결',
        players: [0, 1].map(i => ({ score: this.score[i], text: `${this.score[i]}승`, title: winner === i ? T.duelWin : T.duelLose })),
        winner,
      };
    } else if (this.variant === 'versus') {
      data = { recordKey: 'rps.versus', recordTitle: 'AI 가위바위보, AI와 대결', players: [{ score: a - b, text: `${a}승 ${b}패`, title: a > b ? T.versusWin : T.versusLose }] };
    } else if (this.variant === 'streak') {
      data = { recordKey: 'rps.streak', recordTitle: 'AI 가위바위보, 연승 챌린지', players: [{ score: this.streak, text: `${this.streak}연승`, title: byScore(T.streak, this.streak) }] };
    } else if (this.variant === 'lose') {
      data = { recordKey: 'rps.lose', recordTitle: 'AI 가위바위보, AI한테 져라', players: [{ score: this.loseOk, text: `${this.loseOk} / ${cfg.loseRounds}`, title: byScore(T.lose, this.loseOk) }] };
    } else {
      data = { recordKey: 'rps.mjp', recordTitle: 'AI 가위바위보, 묵찌빠', players: [{ score: a - b, text: `${a}승 ${b}패`, title: a > b ? T.mjpWin : T.mjpLose }] };
    }
    data.unit = '';
    data.higherIsBetter = true;
    setTimeout(() => this.host.finish(data), 300);
  }

  // ---------------------------------------------------------
  //  그리기
  // ---------------------------------------------------------
  render(ctx) {
    const { w, h } = this.host.size();
    const now = performance.now() / 1000;
    this.#drawStage(ctx, w, h, now);

    if (this.mode === 1) {
      const panel = { x: w * 0.04, y: h * 0.17, w: w * 0.46, h: h * 0.66 };
      this.#drawPanel(ctx, panel, [0, 1], this.tracks[0], this.players[0], '나', '#FFD400', 0);
      drawRobot(ctx, w * 0.77, h * 0.93, h * 0.68, { ...this.robot, t: now, face: -1 });
      if (this.variant === 'mjp' && this.attacker) this.#attackTag(ctx, this.attacker === 'me' ? panel.x + panel.w / 2 : w * 0.77, this.attacker === 'me' ? panel.y - h * 0.035 : h * 0.18, h);
    } else {
      const pw = w * 0.36, ph = h * 0.64;
      const p1 = { x: w * 0.03, y: h * 0.19, w: pw, h: ph };
      const p2 = { x: w * 0.61, y: h * 0.19, w: pw, h: ph };
      this.#drawPanel(ctx, p1, [0, 0.5], this.tracks[0], this.players[0], '1P', COLORS[0], 0);
      this.#drawPanel(ctx, p2, [0.5, 1], this.tracks[1], this.players[1], '2P', COLORS[1], 1);
      drawRobot(ctx, w * 0.5, h * 0.95, h * 0.46, { ...this.robot, t: now, face: 1 });
    }
    this.#drawScore(ctx, w, h);
    // 준비 안내
    if (this.hint && this.phase === 'ready') {
      const a = 0.6 + 0.4 * Math.sin(now * 6);
      ctx.globalAlpha = a;
      strokeText(ctx, this.hint, w / 2, h * 0.9, { size: h * 0.045, fill: '#fff', font: "'Jua'" });
      ctx.globalAlpha = 1;
    }
    // AI한테 져라: 남은 시간 막대
    if (this.phase === 'ai-show') {
      const k = clamp(1 - this.phaseT / this.cfg.loseLimitSec, 0, 1);
      const bw = w * 0.3, bh = h * 0.025, bx = w * 0.35, by = h * 0.86;
      roundRectPath(ctx, bx, by, bw, bh, bh / 2);
      ctx.fillStyle = 'rgba(23,19,31,.6)';
      ctx.fill();
      roundRectPath(ctx, bx, by, bw * k, bh, bh / 2);
      ctx.fillStyle = k > 0.35 ? '#FFD400' : '#FF4747';
      ctx.fill();
    }
  }

  #drawStage(ctx, w, h, now) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, '#1A9BE0');
    g.addColorStop(1, '#7FD6FF');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    // 무대 뒤 빛줄기
    ctx.save();
    ctx.translate(w / 2, h * 0.95);
    ctx.rotate(Math.sin(now * 0.3) * 0.05);
    ctx.fillStyle = 'rgba(255,255,255,.1)';
    for (let i = 0; i < 14; i++) {
      ctx.rotate(Math.PI / 14);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(-w * 0.06, -h * 1.4);
      ctx.lineTo(w * 0.06, -h * 1.4);
      ctx.closePath();
      if (i % 2) ctx.fill();
    }
    ctx.restore();
    // 바닥
    ctx.fillStyle = '#FFD400';
    ctx.fillRect(0, h * 0.88, w, h * 0.12);
    ctx.fillStyle = 'rgba(23,19,31,.12)';
    const step = h * 0.06;
    for (let x = -step; x < w + step; x += step * 2) {
      ctx.beginPath();
      ctx.moveTo(x, h);
      ctx.lineTo(x + step, h * 0.88);
      ctx.lineTo(x + step * 2, h * 0.88);
      ctx.lineTo(x + step, h);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = INK;
    ctx.lineWidth = h * 0.006;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.88);
    ctx.lineTo(w, h * 0.88);
    ctx.stroke();
  }

  // 카메라 화면 칸 (학생과 손이 보임) + 지금 손 모양
  #drawPanel(ctx, P, region, track, player, label, color, idx) {
    const { video, mirror, debug } = this.host;
    const r = P.h * 0.06;
    ctx.save();
    ctx.fillStyle = INK;
    roundRectPath(ctx, P.x + P.h * 0.02, P.y + P.h * 0.025, P.w, P.h, r);
    ctx.fill();
    roundRectPath(ctx, P.x, P.y, P.w, P.h, r);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = '#2B2540';
    ctx.fillRect(P.x, P.y, P.w, P.h);
    let map = null;
    if (video && video.videoWidth && !debug) {
      const vw = video.videoWidth, vh = video.videoHeight;
      const regW = (region[1] - region[0]) * vw;
      const pa = P.w / P.h;
      let sw = regW, sh = regW / pa;
      if (sh > vh) { sh = vh; sw = vh * pa; }
      const viewX0 = region[0] + (regW - sw) / 2 / vw;
      const rawX0 = mirror ? 1 - (viewX0 + sw / vw) : viewX0;
      const sy = (vh - sh) / 2;
      if (mirror) {
        ctx.translate(P.x + P.w, P.y);
        ctx.scale(-1, 1);
        ctx.drawImage(video, rawX0 * vw, sy, sw, sh, 0, 0, P.w, P.h);
      } else {
        ctx.drawImage(video, rawX0 * vw, sy, sw, sh, P.x, P.y, P.w, P.h);
      }
      map = { x0: viewX0, w: sw / vw, y0: sy / vh, h: sh / vh };
    } else {
      // 디버그: 지금 손을 그림으로 (손을 공개하는 동안은 공개된 손만)
      if (this.phase !== 'reveal') drawHandSign(ctx, P.x + P.w / 2, P.y + P.h * 0.45, P.h * 0.5, track.cls, { cuff: color, flip: idx === 1 });
    }
    ctx.restore();
    // 손 관절 점 (관절 점 보기를 켰을 때)
    if (map && (CONFIG.view.showLandmarks || debug)) {
      ctx.fillStyle = '#FFD400';
      for (const hand of player.hands) {
        for (const p of hand.lm) {
          const x = P.x + ((p.x - map.x0) / map.w) * P.w, y = P.y + ((p.y - map.y0) / map.h) * P.h;
          if (x < P.x || x > P.x + P.w || y < P.y || y > P.y + P.h) continue;
          ctx.beginPath();
          ctx.arc(x, y, Math.max(2.5, P.h * 0.008), 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    // 테두리와 이름표
    roundRectPath(ctx, P.x, P.y, P.w, P.h, r);
    ctx.lineWidth = Math.max(4, P.h * 0.012);
    ctx.strokeStyle = INK;
    ctx.stroke();
    roundRectPath(ctx, P.x + P.h * 0.012, P.y + P.h * 0.012, P.w - P.h * 0.024, P.h - P.h * 0.024, r * 0.8);
    ctx.lineWidth = Math.max(3, P.h * 0.01);
    ctx.strokeStyle = color;
    ctx.stroke();
    this.#tag(ctx, P.x - P.h * 0.01, P.y - P.h * 0.045, label, color, P.h * 0.055);
    // 지금 손 모양 (학생이 인식이 되는지 바로 볼 수 있게)
    const pillH = P.h * 0.1, pillW = P.w * 0.62;
    const px = P.x + (P.w - pillW) / 2, py = P.y + P.h - pillH - P.h * 0.035;
    roundRectPath(ctx, px, py, pillW, pillH, pillH / 2);
    ctx.fillStyle = 'rgba(23,19,31,.78)';
    ctx.fill();
    drawHandSign(ctx, px + pillH * 0.62, py + pillH * 0.42, pillH * 0.72, track.cls, { cuff: color });
    ctx.fillStyle = '#fff';
    ctx.font = `${pillH * 0.42}px 'Jua', sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(track.cls ? `지금 손: ${HAND_NAME[track.cls]}` : track.visible ? '손 모양을 보는 중' : '손을 보여 주세요', px + pillH * 1.15, py + pillH * 0.53);
    // 공개된 손 (크게)
    if (this.reveal && (this.phase === 'reveal')) {
      const hand = this.reveal.hands[idx];
      const k = clamp((this.t - this.reveal.at) / 0.25, 0, 1);
      const s = P.h * 0.5 * (0.6 + 0.4 * k);
      const win = this.mode === 2 ? (this.reveal.result === (idx ? -1 : 1)) : this.reveal.result === 1;
      ctx.save();
      ctx.globalAlpha = 0.92;
      ctx.fillStyle = win ? 'rgba(255,212,0,.35)' : 'rgba(23,19,31,.35)';
      roundRectPath(ctx, P.x, P.y, P.w, P.h, r);
      ctx.fill();
      ctx.restore();
      drawHandSign(ctx, P.x + P.w / 2, P.y + P.h * 0.42, s, hand, { cuff: color, flip: idx === 1 });
      if (this.reveal.fouls?.[idx]) strokeText(ctx, '늦게 냄', P.x + P.w / 2, P.y + P.h * 0.12, { size: P.h * 0.08, fill: '#FF4747' });
    }
    ctx.restore();
  }

  #tag(ctx, x, y, text, color, fs) {
    ctx.save();
    ctx.font = `${fs}px 'Black Han Sans', sans-serif`;
    const tw = ctx.measureText(text).width + fs * 0.9;
    roundRectPath(ctx, x, y, tw, fs * 1.3, fs * 0.3);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = Math.max(3, fs * 0.12);
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.fillStyle = color === '#FFD400' ? INK : '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + tw / 2, y + fs * 0.7);
    ctx.restore();
  }

  #attackTag(ctx, x, y, h) {
    const fs = h * 0.04;
    ctx.save();
    ctx.font = `${fs}px 'Black Han Sans', sans-serif`;
    const tw = ctx.measureText('공격').width + fs;
    this.#tag(ctx, x - tw / 2, y - fs * 0.65, '공격', '#FF3D8B', fs);
    ctx.restore();
  }

  #drawScore(ctx, w, h) {
    const v = this.variant;
    let text, sub = '';
    if (v === 'versus') { text = `나 ${this.score[0]} : ${this.score[1]} 로봇`; sub = `${this.cfg.winsNeeded}판 먼저 이기면 승리`; }
    else if (v === 'duel') { text = `1P ${this.score[0]} : ${this.score[1]} 2P`; sub = `${this.cfg.winsNeeded}판 먼저 이기면 승리`; }
    else if (v === 'streak') { text = `${this.streak}연승`; sub = '지면 끝나요'; }
    else if (v === 'lose') { text = `성공 ${this.loseOk}`; sub = `라운드 ${Math.min(this.round + (this.phase === 'reveal' ? 0 : 1), this.cfg.loseRounds)} / ${this.cfg.loseRounds}`; }
    else { text = `나 ${this.score[0]} : ${this.score[1]} 로봇`; sub = this.attacker ? (this.attacker === 'me' ? '내가 공격 중' : '로봇이 공격 중') : '공격 정하는 중'; }
    const fs = h * 0.055;
    ctx.save();
    ctx.font = `${fs}px 'Black Han Sans', sans-serif`;
    const tw = Math.max(ctx.measureText(text).width + fs * 1.6, h * 0.36);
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
    if (sub) strokeText(ctx, sub, w / 2, by + bh + h * 0.035, { size: h * 0.03, fill: '#fff', font: "'Jua'", line: 0.22 });
  }

  end() {
    this.reveal = null;
  }
}

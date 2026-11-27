// =============================================================
//  댄스 음악 — 세 가지 '음악 시계'를 같은 모양으로 다뤄요
//   SynthSong  : 기본 안무용 반주. Web Audio로 직접 만든 소리(120 BPM), 파일 없음
//   FileMusic  : 선생님 컴퓨터의 음악(또는 영상) 파일. 저장하거나 올리지 않고 그 자리에서만 재생
//   SilentClock: 음악 없이 시간만 재기
//  공통: start(at초) / stop() / dispose() / time(지금 몇 초) / duration / playing
// =============================================================
import { CONFIG } from '../config.js';
import { audioGraph } from '../core/sound.js';

const musicVolume = () => Math.max(0, Math.min(1, CONFIG.sound.volume * (CONFIG.games.dance.musicVolume ?? 1)));

// ---------------------------------------------------------
//  기본 반주 (직접 지은 4마디 코드 진행과 짧은 멜로디)
// ---------------------------------------------------------
const PROG = [  // 마디마다 [베이스 음, 화음]  (C, Am, F, G)
  [48, [60, 64, 67]], [45, [57, 60, 64]], [41, [60, 65, 69]], [43, [59, 62, 67]],
];
const MELODY = [  // 16분음표 16칸, -1은 쉼
  [72, -1, 76, -1, 79, -1, 76, -1, 81, -1, 79, -1, 76, -1, -1, -1],
  [76, -1, 72, -1, 69, -1, 72, -1, 76, -1, -1, 74, 72, -1, -1, -1],
  [69, -1, 72, -1, 77, -1, 76, -1, 74, -1, 72, -1, 69, -1, -1, -1],
  [71, -1, 74, -1, 79, -1, 77, -1, 74, -1, 71, -1, 74, -1, 79, -1],
];
const hz = m => 440 * Math.pow(2, (m - 69) / 12);

export class SynthSong {
  constructor({ bpm = 120, bars = 24 } = {}) {
    this.bpm = bpm;
    this.bars = bars;
    this.step = 60 / bpm / 4;
    this.duration = bars * 16 * this.step;
    this.g = null;
    this.t0 = 0;
    this.next = 0;
    this.timer = null;
    this.playing = false;
  }

  start(at = 0) {
    const g = audioGraph();
    if (!g) return false;
    this.stop();
    this.g = g;
    const { ac, master } = g;
    this.bus = ac.createGain();
    this.bus.gain.value = musicVolume() / Math.max(0.05, CONFIG.sound.volume); // master에 이미 전체 볼륨이 있어요
    this.bus.connect(master);
    if (!this.noise) {
      const len = ac.sampleRate;
      this.noise = ac.createBuffer(1, len, ac.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    this.t0 = ac.currentTime + 0.08 - at;
    this.next = Math.max(0, Math.ceil(at / this.step));
    this.playing = true;
    this.timer = setInterval(() => this.#schedule(), 25);
    this.#schedule();
    return true;
  }

  get time() {
    if (!this.g) return 0;
    const lat = (this.g.ac.outputLatency || 0) + (this.g.ac.baseLatency || 0);
    return this.g.ac.currentTime - this.t0 - lat;
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.playing = false;
    if (this.bus && this.g) {
      const bus = this.bus, ac = this.g.ac;
      bus.gain.setTargetAtTime(0, ac.currentTime, 0.04);
      setTimeout(() => { try { bus.disconnect(); } catch { /* 이미 끊김 */ } }, 400);
      this.bus = null;
    }
  }

  dispose() {
    this.stop();
  }

  #schedule() {
    const ac = this.g.ac;
    const total = this.bars * 16;
    while (this.next < total && this.t0 + this.next * this.step < ac.currentTime + 0.2) {
      this.#playStep(this.next, this.t0 + this.next * this.step);
      this.next++;
    }
    if (this.next >= total && ac.currentTime > this.t0 + this.duration + 2) this.stop();
    if (this.time >= this.duration) this.playing = false;
  }

  #playStep(n, t) {
    const bar = Math.floor(n / 16), s = n % 16;
    const last = this.bars - 1;
    const [bass, chord] = PROG[bar % 4];
    if (bar === last) {
      // 마지막 마디: 화음 한 번 크게 + 심벌
      if (s === 0) {
        this.#kick(t);
        this.#crash(t);
        for (const m of PROG[0][1]) this.#tone(t, hz(m), 1.4, 'triangle', 0.11);
        this.#tone(t, hz(PROG[0][0]), 1.4, 'sawtooth', 0.22, 500);
      }
      return;
    }
    const intro = bar < 2;
    const build = bar === last - 1;
    // 쿵 (한 박마다)
    if (s % 4 === 0 && !(build && s >= 8)) this.#kick(t);
    // 짝 (2, 4박)
    if (!intro && (s === 4 || s === 12)) this.#clap(t);
    // 칙 (8분음표), 박 사이는 열린 소리
    if (s % 2 === 0) this.#hat(t, s % 4 === 2 && !intro);
    if (intro) return;
    // 마지막 앞 마디: 점점 빨라지는 북소리
    if (build) {
      if (s >= 8) this.#snare(t, (s - 8) / 8);
      if (s === 0) this.#stab(t, chord);
      return;
    }
    // 베이스 (8분음표, 옥타브 오르락내리락)
    if (s % 2 === 0) this.#tone(t, hz(bass + (s % 8 === 6 ? 12 : 0)), this.step * 1.6, 'sawtooth', 0.2, 650);
    // 화음 (뒷박)
    if (s % 4 === 2) this.#stab(t, chord);
    // 멜로디 (가운데 부분)
    const melodyOn = (bar >= 6 && bar < 14) || (bar >= 16 && bar < last - 1);
    const note = MELODY[bar % 4][s];
    if (melodyOn && note > 0) this.#tone(t, hz(note), this.step * 1.7, 'square', 0.07, 2600);
  }

  #env(t, peak, dur, attack = 0.004) {
    const gn = this.g.ac.createGain();
    gn.gain.setValueAtTime(0.0001, t);
    gn.gain.exponentialRampToValueAtTime(peak, t + attack);
    gn.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    gn.connect(this.bus);
    return gn;
  }
  #tone(t, f, dur, type, peak, lp = 0) {
    if (!this.bus) return;
    const ac = this.g.ac;
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.value = f;
    const gn = this.#env(t, peak, dur);
    if (lp) {
      const fl = ac.createBiquadFilter();
      fl.type = 'lowpass';
      fl.frequency.value = lp;
      o.connect(fl).connect(gn);
    } else o.connect(gn);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  #stab(t, notes) {
    for (const m of notes) this.#tone(t, hz(m), 0.16, 'triangle', 0.08);
  }
  #kick(t) {
    if (!this.bus) return;
    const ac = this.g.ac;
    const o = ac.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    o.connect(this.#env(t, 0.9, 0.3, 0.002));
    o.start(t);
    o.stop(t + 0.35);
  }
  #noise(t, dur, peak, type, freq, q = 0.8) {
    if (!this.bus) return;
    const ac = this.g.ac;
    const src = ac.createBufferSource();
    src.buffer = this.noise;
    const fl = ac.createBiquadFilter();
    fl.type = type;
    fl.frequency.value = freq;
    fl.Q.value = q;
    src.connect(fl).connect(this.#env(t, peak, dur, 0.002));
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.05);
  }
  #clap(t) { this.#noise(t, 0.16, 0.45, 'bandpass', 1500); }
  #hat(t, open) { this.#noise(t, open ? 0.16 : 0.045, open ? 0.1 : 0.14, 'highpass', 7500); }
  #snare(t, k) { this.#noise(t, 0.09, 0.15 + k * 0.35, 'bandpass', 1800 + k * 1200); }
  #crash(t) { this.#noise(t, 1.6, 0.3, 'highpass', 4500); }
}

// ---------------------------------------------------------
//  선생님 컴퓨터의 음악 파일 (mp3, m4a, wav, mp4 영상의 소리도 됨)
// ---------------------------------------------------------
export class FileMusic {
  constructor(file) {
    this.name = file.name;
    this.url = URL.createObjectURL(file);
    this.el = new Audio();
    this.el.preload = 'auto';
    this.el.src = this.url;
  }

  ready() {
    if (this.el.readyState >= 1) return Promise.resolve(true);
    return new Promise(res => {
      const done = ok => { clearTimeout(tm); res(ok); };
      const tm = setTimeout(() => done(this.el.readyState >= 1), 5000);
      this.el.addEventListener('loadedmetadata', () => done(true), { once: true });
      this.el.addEventListener('error', () => done(false), { once: true });
    });
  }

  get duration() { return Number.isFinite(this.el.duration) ? this.el.duration : 0; }
  get time() { return this.el.currentTime; }
  get playing() { return !this.el.paused && !this.el.ended; }

  async start(at = 0) {
    this.el.volume = musicVolume();
    try { this.el.currentTime = Math.max(0, at); } catch { /* 아직 못 감음 */ }
    try { await this.el.play(); return true; } catch { return false; }
  }

  stop() { this.el.pause(); }

  dispose() {
    this.stop();
    this.el.removeAttribute('src');
    try { this.el.load(); } catch { /* 무시 */ }
    URL.revokeObjectURL(this.url);
  }
}

// ---------------------------------------------------------
//  음악 없이 시간만
// ---------------------------------------------------------
export class SilentClock {
  constructor(duration = 0) {
    this.duration = duration;
    this.t0 = 0;
    this.playing = false;
  }
  start(at = 0) { this.t0 = performance.now() / 1000 - at; this.playing = true; return true; }
  get time() { return this.playing ? performance.now() / 1000 - this.t0 : 0; }
  stop() { this.playing = false; }
  dispose() { this.stop(); }
}

/** 안무와 고른 음악으로 시계 만들기. music: { kind: 'synth' } | { kind: 'file', file } | { kind: 'none' } */
export function makeMusic(choreo, music) {
  if (music?.kind === 'file' && music.file) return new FileMusic(music.file);
  if (music?.kind === 'synth' || (!music && choreo?.builtin)) return new SynthSong({ bpm: choreo?.bpm || 120, bars: Math.round((choreo?.duration || 48) / (240 / (choreo?.bpm || 120))) });
  return new SilentClock(choreo?.duration || 0);
}

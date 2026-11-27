// =============================================================
//  sound.js — 효과음 (Web Audio API로 직접 합성)
//  녹음된 소리 파일을 쓰지 않으므로 저작권 걱정이 없어요.
//  브라우저는 첫 클릭 전에는 소리를 막기 때문에, 첫 클릭 때 unlock()을 불러야 합니다.
// =============================================================
import { CONFIG } from '../config.js';

let ac = null;        // AudioContext (소리 엔진)
let master = null;    // 전체 볼륨
let reverbIn = null;  // 울림(리버브) 입력
let noiseBuf = null;  // 잡음(치익-) 재료

export function unlock() {
  if (!ac) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain();
    master.gain.value = CONFIG.sound.volume;
    // 너무 큰 소리가 겹쳐도 찢어지지 않게 압축기 사용
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.ratio.value = 6;
    master.connect(comp).connect(ac.destination);
    buildReverb();
    buildNoise();
  }
  if (ac.state === 'suspended') ac.resume();
}

// 댄스 배경 음악처럼 효과음 밖에서 소리를 만들 때 쓰는 소리 엔진과 전체 볼륨
export function audioGraph() {
  unlock();
  return ac ? { ac, master } : null;
}

export function setVolume(v) {
  if (master) master.gain.setTargetAtTime(v, ac.currentTime, 0.05);
}

function buildReverb() {
  // 하얀 잡음이 점점 줄어드는 소리를 '울림'으로 사용 (체육관·스튜디오 느낌)
  const len = Math.floor(ac.sampleRate * 1.8);
  const buf = ac.createBuffer(2, len, ac.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
  }
  const conv = ac.createConvolver();
  conv.buffer = buf;
  reverbIn = ac.createGain();
  reverbIn.gain.value = 0.5;
  reverbIn.connect(conv).connect(master);
}

function buildNoise() {
  const len = ac.sampleRate * 2;
  noiseBuf = ac.createBuffer(1, len, ac.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
}

// 소리를 출력(+울림)에 연결
function out(node, wet = 0.15, pan = 0) {
  let n = node;
  if (pan && ac.createStereoPanner) {
    const p = ac.createStereoPanner();
    p.pan.value = pan;
    n.connect(p);
    n = p;
  }
  n.connect(master);
  if (wet > 0) {
    const g = ac.createGain();
    g.gain.value = wet;
    n.connect(g).connect(reverbIn);
  }
}

// 기본 음 하나: 높이(freq)가 freqEnd로 미끄러지며 소리가 줄어듦
function tone({ type = 'sine', freq = 440, freqEnd = null, t = 0, dur = 0.2, gain = 0.3,
  attack = 0.005, wet = 0.15, pan = 0, curve = 'exp' }) {
  const t0 = ac.currentTime + t;
  const o = ac.createOscillator();
  const g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (freqEnd) {
    if (curve === 'exp') o.frequency.exponentialRampToValueAtTime(Math.max(1, freqEnd), t0 + dur);
    else o.frequency.linearRampToValueAtTime(freqEnd, t0 + dur);
  }
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g);
  out(g, wet, pan);
  o.start(t0);
  o.stop(t0 + dur + 0.05);
  return o;
}

// 잡음: 필터를 거쳐 '치익', '휙', '짝' 같은 소리
function noise({ t = 0, dur = 0.2, gain = 0.3, type = 'bandpass', freq = 1000, freqEnd = null, Q = 1,
  attack = 0.004, wet = 0.15, pan = 0 }) {
  const t0 = ac.currentTime + t;
  const src = ac.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = ac.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t0);
  if (freqEnd) f.frequency.exponentialRampToValueAtTime(freqEnd, t0 + dur);
  f.Q.value = Q;
  const g = ac.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain, t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  src.connect(f).connect(g);
  out(g, wet, pan);
  src.start(t0, Math.random() * 1.5);
  src.stop(t0 + dur + 0.05);
}

const ok = () => ac && ac.state !== 'closed';

// ------------------------------------------------------------
//  효과음 목록
// ------------------------------------------------------------
export const sfx = {
  // 뿅
  pop(pitch = 1) {
    if (!ok()) return;
    tone({ type: 'sine', freq: 380 * pitch, freqEnd: 1400 * pitch, dur: 0.12, gain: 0.35, wet: 0.1 });
    tone({ type: 'triangle', freq: 760 * pitch, freqEnd: 2200 * pitch, dur: 0.08, gain: 0.08, wet: 0 });
  },

  // 띠링 (성공)
  ding() {
    if (!ok()) return;
    [[1568, 0], [2093, 0.09]].forEach(([f, t]) => {
      tone({ type: 'sine', freq: f, t, dur: 0.55, gain: 0.25, wet: 0.3 });
      tone({ type: 'triangle', freq: f * 2, t, dur: 0.25, gain: 0.05, wet: 0.2 });
    });
  },

  // 두둥
  dun() {
    if (!ok()) return;
    [[0, 0.7, 0.35], [0.24, 0.95, 0.6]].forEach(([t, g, d]) => {
      tone({ type: 'sine', freq: 120, freqEnd: 42, t, dur: d, gain: g, attack: 0.003, wet: 0.35 });
      tone({ type: 'triangle', freq: 240, freqEnd: 60, t, dur: d * 0.5, gain: g * 0.3, wet: 0.2 });
      noise({ t, dur: 0.08, gain: g * 0.4, type: 'lowpass', freq: 900, wet: 0.2 });
    });
  },

  // 환호 (관객 함성 + 박수)
  cheer(len = 2.2) {
    if (!ok()) return;
    // 웅성웅성 함성: 잡음을 사람 목소리 높이대로 걸러서
    noise({ dur: len, gain: 0.32, type: 'bandpass', freq: 900, freqEnd: 1300, Q: 0.6, attack: 0.25, wet: 0.4 });
    noise({ dur: len * 0.9, gain: 0.18, type: 'bandpass', freq: 2400, Q: 1.2, attack: 0.3, wet: 0.4 });
    // "우와~" 하는 목소리 몇 개
    for (let i = 0; i < 7; i++) {
      const base = 260 + Math.random() * 260;
      const t = Math.random() * 0.4;
      const o = tone({ type: 'sawtooth', freq: base, freqEnd: base * (1.25 + Math.random() * 0.3), t,
        dur: 0.9 + Math.random() * 0.8, gain: 0.03, attack: 0.15, wet: 0.5, pan: Math.random() * 1.6 - 0.8, curve: 'lin' });
      o.detune.value = Math.random() * 40 - 20;
    }
    // 짝짝짝 박수
    for (let i = 0; i < 38; i++) {
      noise({ t: 0.1 + Math.random() * (len - 0.3), dur: 0.035, gain: 0.25 + Math.random() * 0.2, type: 'bandpass',
        freq: 1300 + Math.random() * 1200, Q: 1.5, attack: 0.001, wet: 0.3, pan: Math.random() * 1.6 - 0.8 });
    }
  },

  // 아~ (아쉬움): 여러 사람이 "아~" 하며 음이 내려감
  aww() {
    if (!ok()) return;
    const t0 = ac.currentTime;
    const f1 = ac.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 820; f1.Q.value = 5;
    const f2 = ac.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1220; f2.Q.value = 6;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.9, t0 + 0.12);
    g.gain.setValueAtTime(0.9, t0 + 0.5);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.5);
    f1.connect(g); f2.connect(g);
    out(g, 0.4);
    for (let i = 0; i < 8; i++) {
      const o = ac.createOscillator();
      o.type = 'sawtooth';
      const base = 170 + Math.random() * 170;
      o.frequency.setValueAtTime(base * 1.08, t0);
      o.frequency.linearRampToValueAtTime(base, t0 + 0.25);
      o.frequency.exponentialRampToValueAtTime(base * 0.62, t0 + 1.5);
      const vg = ac.createGain(); vg.gain.value = 0.12;
      o.connect(vg); vg.connect(f1); vg.connect(f2);
      o.start(t0 + Math.random() * 0.06);
      o.stop(t0 + 1.6);
    }
  },

  // 카운트다운 삑
  beep() {
    if (!ok()) return;
    tone({ type: 'square', freq: 880, dur: 0.16, gain: 0.12, wet: 0.15 });
    tone({ type: 'sine', freq: 880, dur: 0.3, gain: 0.2, wet: 0.2 });
  },

  // 시작! (빠밤)
  go() {
    if (!ok()) return;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      tone({ type: 'sawtooth', freq: f, dur: 0.7, gain: 0.07, attack: 0.02, wet: 0.3 });
      tone({ type: 'square', freq: f / 2, dur: 0.12, gain: 0.04, wet: 0.1, t: 0 });
      if (i === 3) tone({ type: 'sine', freq: f * 2, dur: 0.6, gain: 0.12, wet: 0.3 });
    });
  },

  // 날갯짓 (점프)
  flap(pan = 0) {
    if (!ok()) return;
    noise({ dur: 0.13, gain: 0.22, type: 'bandpass', freq: 700, freqEnd: 2600, Q: 1.2, wet: 0.05, pan });
    tone({ type: 'sine', freq: 520, freqEnd: 980, dur: 0.1, gain: 0.12, wet: 0.05, pan });
  },

  // 점수 +1
  score(pan = 0) {
    if (!ok()) return;
    tone({ type: 'triangle', freq: 1046.5, dur: 0.12, gain: 0.18, wet: 0.15, pan });
    tone({ type: 'triangle', freq: 1567.98, t: 0.07, dur: 0.25, gain: 0.18, wet: 0.2, pan });
  },

  // 쾅 (부딪힘)
  crash(pan = 0) {
    if (!ok()) return;
    tone({ type: 'square', freq: 180, freqEnd: 50, dur: 0.35, gain: 0.25, wet: 0.2, pan });
    tone({ type: 'sine', freq: 90, freqEnd: 35, dur: 0.5, gain: 0.6, wet: 0.2, pan });
    noise({ dur: 0.3, gain: 0.45, type: 'lowpass', freq: 2400, freqEnd: 300, wet: 0.25, pan });
  },

  // 두구두구 (결과 발표 전)
  drumroll(len = 1.3) {
    if (!ok()) return;
    let t = 0, step = 0.075;
    while (t < len) {
      noise({ t, dur: 0.05, gain: 0.12 + 0.25 * (t / len), type: 'bandpass', freq: 1800, Q: 0.8, wet: 0.15 });
      tone({ type: 'sine', freq: 180, freqEnd: 120, t, dur: 0.05, gain: 0.08 + 0.15 * (t / len), wet: 0.1 });
      t += step;
      step = Math.max(0.038, step * 0.97);
    }
    // 마지막 심벌 '챙'
    noise({ t: len, dur: 1.4, gain: 0.3, type: 'highpass', freq: 5000, wet: 0.4 });
    tone({ type: 'sine', freq: 100, freqEnd: 45, t: len, dur: 0.5, gain: 0.7, wet: 0.3 });
  },

  // 오프닝 팡파르 (빰 빰 빰 빠밤~)
  fanfare() {
    if (!ok()) return;
    const notes = [[392, 0, 0.12], [392, 0.14, 0.12], [392, 0.28, 0.12], [523.25, 0.42, 0.9]];
    notes.forEach(([f, t, d]) => {
      [1, 1.26, 1.5].forEach((m, k) => {
        tone({ type: 'sawtooth', freq: f * m, t, dur: d, gain: k ? 0.04 : 0.08, attack: 0.015, wet: 0.35 });
      });
      tone({ type: 'square', freq: f / 2, t, dur: d * 0.8, gain: 0.05, wet: 0.2 });
    });
    noise({ t: 0.42, dur: 1.1, gain: 0.18, type: 'highpass', freq: 6000, wet: 0.4 });
  },

  // 선택 완료 (띠로링)
  select() {
    if (!ok()) return;
    [987.77, 1318.5, 1975.5].forEach((f, i) => tone({ type: 'sine', freq: f, t: i * 0.06, dur: 0.3, gain: 0.2, wet: 0.25 }));
  },

  // 살짝 '톡' (손이 카드 위에 올라감)
  tick() {
    if (!ok()) return;
    tone({ type: 'sine', freq: 1800, freqEnd: 1200, dur: 0.04, gain: 0.08, wet: 0 });
  },

  // 휙 (화면 전환)
  whoosh() {
    if (!ok()) return;
    noise({ dur: 0.35, gain: 0.25, type: 'bandpass', freq: 400, freqEnd: 3200, Q: 0.9, attack: 0.12, wet: 0.2 });
  },

  // 경고 (안 보여요!)
  warn() {
    if (!ok()) return;
    tone({ type: 'square', freq: 660, dur: 0.12, gain: 0.08, wet: 0.1 });
    tone({ type: 'square', freq: 440, t: 0.15, dur: 0.2, gain: 0.08, wet: 0.1 });
  },

  // "가위! 바위! 보!" 박자 (i: 0, 1, 2. 마지막은 더 세게)
  beat(i = 0) {
    if (!ok()) return;
    const last = i >= 2;
    tone({ type: 'sine', freq: last ? 150 : 120, freqEnd: 45, dur: last ? 0.45 : 0.25, gain: last ? 0.9 : 0.65, attack: 0.002, wet: 0.25 });
    noise({ dur: last ? 0.2 : 0.1, gain: last ? 0.45 : 0.3, type: 'bandpass', freq: 1800 + i * 500, Q: 0.8, wet: 0.25 });
    tone({ type: 'triangle', freq: [660, 784, 1046.5][Math.min(i, 2)], dur: 0.14, gain: 0.12, wet: 0.2 });
    if (last) noise({ t: 0.02, dur: 0.9, gain: 0.16, type: 'highpass', freq: 6000, wet: 0.4 });
  },

  // 로봇이 신남 (삐빅삐빅)
  robotHappy() {
    if (!ok()) return;
    [880, 1175, 1568, 1175, 1760].forEach((f, i) => tone({ type: 'square', freq: f, t: i * 0.07, dur: 0.09, gain: 0.07, wet: 0.1 }));
  },

  // 로봇이 시무룩 (뿌우우)
  robotSad() {
    if (!ok()) return;
    tone({ type: 'square', freq: 420, freqEnd: 150, dur: 0.7, gain: 0.08, attack: 0.02, wet: 0.2, curve: 'lin' });
    tone({ type: 'sine', freq: 300, freqEnd: 110, t: 0.05, dur: 0.7, gain: 0.15, wet: 0.2, curve: 'lin' });
  },

  // 반칙, 시간 초과 (삐-)
  buzzer() {
    if (!ok()) return;
    tone({ type: 'square', freq: 150, dur: 0.5, gain: 0.12, attack: 0.01, wet: 0.1 });
    tone({ type: 'square', freq: 153, dur: 0.5, gain: 0.1, attack: 0.01, wet: 0.1 });
  },

  // 심판 호루라기
  whistle() {
    if (!ok()) return;
    const t0 = ac.currentTime;
    const o = ac.createOscillator();
    const lfo = ac.createOscillator();
    const lg = ac.createGain();
    const g = ac.createGain();
    o.type = 'sine';
    o.frequency.value = 2600;
    lfo.frequency.value = 28;
    lg.gain.value = 120;
    lfo.connect(lg).connect(o.frequency);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(0.18, t0 + 0.02);
    g.gain.setValueAtTime(0.18, t0 + 0.32);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.45);
    o.connect(g);
    out(g, 0.2);
    o.start(t0); lfo.start(t0);
    o.stop(t0 + 0.5); lfo.stop(t0 + 0.5);
    noise({ dur: 0.4, gain: 0.05, type: 'highpass', freq: 3000, wet: 0.1 });
  },

  // 찰칵 (베스트 표정 사진. 실제로 저장하지는 않음)
  shutter() {
    if (!ok()) return;
    noise({ dur: 0.05, gain: 0.35, type: 'highpass', freq: 2500, attack: 0.001, wet: 0.05 });
    noise({ t: 0.07, dur: 0.06, gain: 0.25, type: 'bandpass', freq: 1500, attack: 0.001, wet: 0.05 });
  },

  // 휙 (칼질)
  swish(pan = 0) {
    if (!ok()) return;
    noise({ dur: 0.16, gain: 0.2, type: 'bandpass', freq: 1200, freqEnd: 5000, Q: 1.6, attack: 0.02, wet: 0.05, pan });
  },

  // 싹둑 + 촵 (과일이 잘림)
  slice(pan = 0, pitch = 1) {
    if (!ok()) return;
    noise({ dur: 0.12, gain: 0.3, type: 'highpass', freq: 3000 * pitch, freqEnd: 7000, attack: 0.002, wet: 0.05, pan });
    noise({ t: 0.03, dur: 0.18, gain: 0.35, type: 'lowpass', freq: 900 * pitch, freqEnd: 250, attack: 0.004, wet: 0.15, pan });
    tone({ type: 'sine', freq: 420 * pitch, freqEnd: 160, t: 0.02, dur: 0.12, gain: 0.15, wet: 0.1, pan });
  },

  // 콤보 (n이 클수록 높게)
  combo(n = 2) {
    if (!ok()) return;
    const base = 660 * Math.pow(1.12, Math.min(n, 8));
    [0, 0.07, 0.14].forEach((t, i) => tone({ type: 'triangle', freq: base * [1, 1.26, 1.5][i], t, dur: 0.2, gain: 0.15, wet: 0.25 }));
  },

  // 반짝 (황금 과일)
  sparkle() {
    if (!ok()) return;
    for (let i = 0; i < 6; i++) tone({ type: 'sine', freq: 1800 + i * 260, t: i * 0.045, dur: 0.25, gain: 0.08, wet: 0.4 });
  },

  // 펑 (폭탄)
  boom() {
    if (!ok()) return;
    tone({ type: 'sine', freq: 110, freqEnd: 28, dur: 0.9, gain: 0.95, attack: 0.002, wet: 0.35 });
    noise({ dur: 1.0, gain: 0.6, type: 'lowpass', freq: 3000, freqEnd: 120, attack: 0.002, wet: 0.4 });
    noise({ t: 0.05, dur: 0.6, gain: 0.25, type: 'highpass', freq: 2500, wet: 0.3 });
  },

  // 발소리 (달리기)
  step(pan = 0, pitch = 1) {
    if (!ok()) return;
    noise({ dur: 0.06, gain: 0.18, type: 'lowpass', freq: 700 * pitch, attack: 0.002, wet: 0.05, pan });
    tone({ type: 'sine', freq: 90 * pitch, freqEnd: 50, dur: 0.07, gain: 0.2, wet: 0, pan });
  },

  // 팡! (펀치가 미트에 맞음). power면 더 묵직하게
  punch(pan = 0, power = false) {
    if (!ok()) return;
    tone({ type: 'sine', freq: power ? 160 : 210, freqEnd: 55, dur: power ? 0.28 : 0.18, gain: power ? 0.9 : 0.65, attack: 0.002, wet: 0.12, pan });
    noise({ dur: 0.07, gain: power ? 0.55 : 0.4, type: 'bandpass', freq: 1800, Q: 0.7, attack: 0.001, wet: 0.08, pan });
    noise({ t: 0.01, dur: 0.12, gain: 0.25, type: 'lowpass', freq: 600, attack: 0.002, wet: 0.1, pan });
  },

  // 땡! (권투 종)
  bell(times = 1) {
    if (!ok()) return;
    for (let k = 0; k < times; k++) {
      const t = k * 0.35;
      [1, 2.76, 5.4].forEach((m, i) => tone({ type: 'sine', freq: 620 * m, t, dur: 1.4 - i * 0.35, gain: [0.3, 0.12, 0.06][i], attack: 0.002, wet: 0.35 }));
    }
  },

  // 출발 총소리 (3단계 달리기에서 사용)
  gun() {
    if (!ok()) return;
    noise({ dur: 0.5, gain: 0.8, type: 'lowpass', freq: 4000, freqEnd: 200, attack: 0.001, wet: 0.5 });
    tone({ type: 'sine', freq: 150, freqEnd: 40, dur: 0.2, gain: 0.6, attack: 0.001, wet: 0.3 });
  },
};

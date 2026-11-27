// =============================================================
//  phonecam.js — 휴대폰(아이폰)을 무선 카메라로 쓰기 (7단계)
// -------------------------------------------------------------
//  - 휴대폰 영상을 받아서 게임 카메라(<video id="cam">)에 넣어요. 저장하지 않아요.
//  - 연결 번호를 이 브라우저에 기억해서, 새로 고쳐도 휴대폰이 저절로 다시 붙어요.
//  - 지연 시간을 1초마다 재요 (브라우저가 알려 주면 '측정', 아니면 망 상태로 '추정').
//  이벤트: state {state, text}, stream {stream}, lost, back, blocked, latency
// =============================================================
import { getPref, setPref } from './store.js';
import { PhoneReceiver, phoneUrl } from '../phone/link.js';

export class PhoneCam extends EventTarget {
  constructor(video) {
    super();
    this.video = video;        // 게임 카메라 <video>
    this.rx = null;
    this.state = 'off';        // off | loading | waiting | connecting | live | lost | error
    this.text = '';
    this.latency = null;       // ms
    this.latencyHow = '';      // 측정 | 추정
    this.samples = [];
    this.timer = null;
    this.watching = false;
  }

  get on() { return !!this.rx; }
  get id() { return this.rx?.id || null; }
  get url() { return this.rx ? phoneUrl(this.rx.id) : ''; }
  get lost() { return this.state === 'lost'; }
  get live() { return this.state === 'live'; }

  /** 기다리기 시작 (이미 켜져 있으면 그대로). renew = 새 번호로 */
  start({ renew = false } = {}) {
    if (this.rx && !renew) return;
    this.#closeRx();
    const id = renew ? null : getPref('phoneRoom', null);
    const rx = new PhoneReceiver({ id });
    this.rx = rx;
    setPref('phoneRoom', rx.id);
    rx.addEventListener('newid', () => { setPref('phoneRoom', rx.id); this.#emit('newid'); });
    rx.addEventListener('state', e => {
      this.state = e.detail.state;
      this.text = e.detail.text;
      this.#emit('state', e.detail);
    });
    rx.addEventListener('stream', e => this.#emit('stream', e.detail));
    rx.addEventListener('lost', () => this.#emit('lost'));
    rx.addEventListener('back', () => this.#emit('back'));
    rx.addEventListener('blocked', () => this.#emit('blocked'));
    this.state = 'loading';
    rx.start();
    clearInterval(this.timer);
    this.timer = setInterval(() => this.#measure(), 1000);
  }

  /** 휴대폰 카메라 그만 쓰기 */
  stop() {
    this.#closeRx();
    clearInterval(this.timer);
    this.timer = null;
    this.state = 'off';
    this.latency = null;
    this.#emit('state', { state: 'off', text: '' });
  }

  #closeRx() {
    if (this.rx) this.rx.close();
    this.rx = null;
    this.samples = [];
  }

  /** 게임 카메라에 휴대폰 영상이 들어간 뒤 부르기: 장면마다 멈춤 감지 + 지연 재기 */
  watchVideo() {
    if (this.watching || !this.video.requestVideoFrameCallback) return;
    this.watching = true;
    const cb = (now, meta) => {
      if (!this.rx || this.video.srcObject !== this.rx.stream) { this.watching = false; return; }
      this.rx.frameTick();
      if (meta.captureTime && meta.expectedDisplayTime) {
        const ms = meta.expectedDisplayTime - meta.captureTime;
        if (ms > 0 && ms < 5000) {
          this.samples.push(ms);
          if (this.samples.length > 60) this.samples.shift();
        }
      }
      this.video.requestVideoFrameCallback(cb);
    };
    this.video.requestVideoFrameCallback(cb);
  }

  async #measure() {
    const rx = this.rx;
    if (!rx) return;
    if (!this.video.requestVideoFrameCallback && this.video.srcObject === rx.stream && this.video.readyState >= 2) rx.frameTick();
    rx.checkStall();
    if (rx.state !== 'live') return;
    const s = await rx.stats();
    if (this.samples.length >= 10) {
      const sorted = [...this.samples].sort((a, b) => a - b);
      this.latency = sorted[Math.floor(sorted.length / 2)];
      this.latencyHow = '측정';
    } else if (s.rtt != null || s.pingRtt != null) {
      this.latency = 50 + (s.rtt ?? s.pingRtt) / 2 + (s.jitterMs || 0) + (s.decodeMs || 0) + 16;
      this.latencyHow = '추정';
    }
    this.stats = s;
    this.#emit('latency');
  }

  #emit(type, detail) {
    this.dispatchEvent(detail ? new CustomEvent(type, { detail }) : new Event(type));
  }
}

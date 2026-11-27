// =============================================================
//  camera.js — 카메라 켜기, 카메라 고르기, 거울 모드
//  영상은 <video> 태그에만 흘러가고, 어디에도 저장·전송하지 않습니다.
// =============================================================
import { CONFIG } from '../config.js';

export class Camera {
  constructor(video) {
    this.video = video;
    this.stream = null;
    this.deviceId = null;
    this.onLost = null;     // 카메라가 갑자기 끊기면 부를 함수
    // 아이폰 Safari에서 전체 화면으로 튀어나가지 않게
    video.setAttribute('playsinline', '');
    video.setAttribute('webkit-playsinline', '');
    video.muted = true;
  }

  get supported() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }

  // 영상이 실제로 나오고 있는지
  get ready() {
    return this.video.readyState >= 2 && this.video.videoWidth > 0;
  }
  get width() { return this.video.videoWidth || 1280; }
  get height() { return this.video.videoHeight || 720; }
  get mirror() { return CONFIG.camera.mirror; }

  // 연결된 카메라 목록 (권한을 받은 뒤에야 이름이 보여요)
  async listDevices() {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    const all = await navigator.mediaDevices.enumerateDevices();
    return all
      .filter(d => d.kind === 'videoinput')
      .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `카메라 ${i + 1}` }));
  }

  /**
   * 카메라 켜기. 실패하면 { ok:false, reason, message }를 돌려줌.
   */
  async start(deviceId = null) {
    if (!window.isSecureContext) {
      return { ok: false, reason: 'insecure', message: '카메라는 https 주소나 localhost에서만 켜져요.' };
    }
    if (!this.supported) {
      return { ok: false, reason: 'unsupported', message: '이 브라우저는 카메라를 쓸 수 없어요. Chrome이나 Edge로 열어 주세요.' };
    }
    this.stop();
    const base = {
      width: { ideal: CONFIG.camera.width },
      height: { ideal: CONFIG.camera.height },
      frameRate: { ideal: 30, max: 30 },
    };
    const video = deviceId ? { ...base, deviceId: { exact: deviceId } } : { ...base, facingMode: 'user' };
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
    } catch (err) {
      // 조건이 너무 까다로우면 아무 카메라나 다시 시도
      if (err.name === 'OverconstrainedError' || err.name === 'ConstraintNotSatisfiedError') {
        try {
          this.stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } catch (err2) {
          return this.#fail(err2);
        }
      } else {
        return this.#fail(err);
      }
    }
    const track = this.stream.getVideoTracks()[0];
    this.deviceId = track?.getSettings?.().deviceId || deviceId;
    track?.addEventListener('ended', () => this.onLost?.());
    this.video.srcObject = this.stream;
    try {
      await this.video.play();
    } catch {
      /* 자동 재생이 막혀도 첫 클릭 뒤 다시 play() 됨 */
    }
    await this.#waitReady(4000);
    return { ok: true };
  }

  // 휴대폰 카메라 등 다른 영상 흐름을 카메라처럼 쓰기 (7단계에서 사용)
  async useStream(stream) {
    this.stop();
    this.stream = stream;
    this.video.srcObject = stream;
    try { await this.video.play(); } catch { /* 무시 */ }
    await this.#waitReady(4000);
  }

  stop() {
    if (this.stream) this.stream.getTracks().forEach(t => t.stop());
    this.stream = null;
    this.video.srcObject = null;
  }

  #waitReady(ms) {
    return new Promise(resolve => {
      if (this.ready) return resolve(true);
      const t0 = performance.now();
      const check = () => {
        if (this.ready) return resolve(true);
        if (performance.now() - t0 > ms) return resolve(false);
        requestAnimationFrame(check);
      };
      check();
    });
  }

  #fail(err) {
    const name = err?.name || '';
    let message = '카메라를 켜지 못했어요.';
    let reason = 'error';
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      reason = 'denied';
      message = '카메라 사용이 막혀 있어요. 주소창 왼쪽의 자물쇠(또는 카메라) 아이콘을 눌러 "허용"으로 바꾼 뒤 새로고침해 주세요.';
    } else if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      reason = 'notfound';
      message = '연결된 카메라가 없어요. USB 웹캠이 꽂혀 있는지 확인해 주세요.';
    } else if (name === 'NotReadableError' || name === 'TrackStartError') {
      reason = 'busy';
      message = '다른 프로그램(줌, 팀즈, 카메라 앱 등)이 카메라를 쓰고 있어요. 그 프로그램을 닫고 다시 시도해 주세요.';
    }
    return { ok: false, reason, message, detail: name };
  }
}

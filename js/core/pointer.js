// =============================================================
//  pointer.js — 손으로 카드 고르기 (손 커서 + 원형 게이지)
// -------------------------------------------------------------
//  - 몸(pose) 모델의 검지 끝(없으면 손목)을 화면 커서로 바꿉니다.
//  - 손을 '들어 올렸을 때'만 커서가 나타나요 (손이 엉덩이보다 위).
//  - 카메라에서 멀리 서 있어도 편하게 고를 수 있도록,
//    화면 전체가 아니라 '어깨 주변의 손이 닿는 범위'를 화면 전체로 늘려서 씁니다.
//  - data-hover 속성이 붙은 버튼 위에 손을 2초 올려두면 클릭한 것과 같아요.
// =============================================================
import { CONFIG } from '../config.js';
import { P } from './detectors.js';
import { clamp } from './util.js';
import { sfx } from './sound.js';

const RING_LEN = 2 * Math.PI * 44; // 원 둘레 (SVG 반지름 44)

export class HandPointer {
  constructor(el) {
    this.el = el;
    this.ring = el.querySelector('.ring');
    this.x = innerWidth / 2;
    this.y = innerHeight / 2;
    this.visible = false;
    this.hideTimer = 0;
    this.target = null;
    this.dwell = 0;
    this.cooldown = 0;
    this.enabled = false;
    this.ring.style.strokeDasharray = RING_LEN;
    this.ring.style.strokeDashoffset = RING_LEN;
  }

  setEnabled(on) {
    this.enabled = on;
    if (!on) this.#hide();
  }

  // 선택 직후 바로 또 선택되지 않게 잠깐 쉬기 (화면이 바뀔 때 부름)
  pause(sec = CONFIG.menu.cooldownSec) {
    this.cooldown = sec;
    this.#setTarget(null);
  }

  /**
   * @param {number} dt
   * @param {object|null} pose  가장 가까운 사람의 pose (lm, box)
   * @param {number} aspect      영상 가로/세로 비율
   * @param {{x:number,y:number}|null} mouse  디버그 모드에서 손 대신 쓸 마우스 위치(화면 픽셀)
   */
  update(dt, pose, aspect, mouse = null) {
    if (!this.enabled) return;
    this.cooldown = Math.max(0, this.cooldown - dt);
    let pt = null;
    if (mouse) pt = mouse;
    else if (pose) pt = this.#fromPose(pose, aspect);

    if (!pt) {
      this.hideTimer += dt;
      if (this.hideTimer > 0.3) this.#hide();
      return;
    }
    this.hideTimer = 0;
    if (mouse) {
      this.x = pt.x;
      this.y = pt.y;
    } else {
      const a = CONFIG.menu.smoothing;
      this.x += (pt.x - this.x) * a;
      this.y += (pt.y - this.y) * a;
    }
    this.#show();
    this.el.style.transform = `translate(${this.x}px, ${this.y}px)`;

    // 커서 아래에 있는 고를 수 있는 버튼 찾기
    const under = document.elementFromPoint(this.x, this.y);
    let t = under?.closest?.('[data-hover]') || null;
    if (t && (t.disabled || t.closest('[hidden]') || t.closest('.screen:not(.on)'))) t = null;
    if (this.cooldown > 0) t = null;
    if (t !== this.target) {
      this.#setTarget(t);
      if (t) sfx.tick();
    }
    if (this.target) {
      this.dwell += dt;
      const p = clamp(this.dwell / CONFIG.menu.dwellSec, 0, 1);
      this.ring.style.strokeDashoffset = RING_LEN * (1 - p);
      this.target.style.setProperty('--dwell', p.toFixed(3));
      if (p >= 1) {
        const target = this.target;
        this.#setTarget(null);
        this.cooldown = CONFIG.menu.cooldownSec;
        sfx.select();
        this.el.classList.add('picked');
        setTimeout(() => this.el.classList.remove('picked'), 350);
        target.click();
      }
    }
  }

  #setTarget(t) {
    if (this.target) {
      this.target.classList.remove('hovering');
      this.target.style.removeProperty('--dwell');
    }
    this.target = t;
    this.dwell = 0;
    this.ring.style.strokeDashoffset = RING_LEN;
    if (t) t.classList.add('hovering');
  }

  #show() {
    if (!this.visible) {
      this.visible = true;
      this.el.classList.add('on');
    }
  }
  #hide() {
    if (this.visible) {
      this.visible = false;
      this.el.classList.remove('on');
    }
    this.#setTarget(null);
  }

  // 몸 관절 → 화면 좌표
  #fromPose(pose, aspect) {
    const lm = pose.lm;
    const ls = lm[P.leftShoulder], rs = lm[P.rightShoulder];
    if (ls.v < 0.5 || rs.v < 0.5) return null;
    // 어깨 너비 (세로 길이 단위로 맞춤)
    const sw = Math.hypot((ls.x - rs.x) * aspect, ls.y - rs.y);
    if (sw < 0.03) return null;
    const cx = (ls.x + rs.x) / 2, cy = (ls.y + rs.y) / 2;
    const lh = lm[P.leftHip], rh = lm[P.rightHip];
    const hipY = lh.v > 0.4 && rh.v > 0.4 ? (lh.y + rh.y) / 2 : cy + sw * 1.4;

    // 든 손 고르기 (검지 끝 → 없으면 손목). 더 높이 든 손.
    let best = null;
    for (const [tip, wrist] of [[P.leftIndex, P.leftWrist], [P.rightIndex, P.rightWrist]]) {
      const h = lm[tip].v > 0.5 ? lm[tip] : lm[wrist].v > 0.5 ? lm[wrist] : null;
      if (!h) continue;
      if (h.y > hipY - sw * 0.15) continue; // 손을 내리고 있으면 무시
      if (!best || h.y < best.y) best = h;
    }
    if (!best) return null;

    const m = CONFIG.menu;
    const W = (m.reachWidth * sw) / aspect;
    const H = m.reachHeight * sw;
    const boxX = cx - W / 2;
    const boxY = cy - m.reachLift * sw - H / 2;
    const u = clamp((best.x - boxX) / W, 0, 1);
    const v = clamp((best.y - boxY) / H, 0, 1);
    return { x: u * innerWidth, y: v * innerHeight };
  }
}
